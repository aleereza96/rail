// Exercise the production Nitro middleware with synthetic credentials only.
// No redirect is followed. The child cannot connect to GitHub or a database.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes, randomInt } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { once } from 'node:events'
import { request } from 'node:http'
import { setTimeout as wait } from 'node:timers/promises'

const origin = 'https://rail.example.test'
const host = new URL(origin).host
const secret = () => randomBytes(32).toString('hex')
const cloud = {
  DATABASE_URL:'postgresql://rail_runtime:synthetic-password-fixture-only@ep-test-pooler.us-east-2.aws.neon.tech/rail?sslmode=require',
  RAIL_CLOUD:'1', RAIL_ORIGIN:origin, RAIL_SESSION_SECRET:secret(),
  GITHUB_CLIENT_ID:'synthetic-client', GITHUB_CLIENT_SECRET:secret()
}
const offline = 'data:text/javascript,' + encodeURIComponent(`
  import { Socket } from 'node:net'
  Socket.prototype.connect = function () {
    throw new Error('Unexpected outbound connection in cloud gate test')
  }
`)

async function withServer(env, run) {
  const port = randomInt(36000,46000)
  const server = spawn(process.execPath,['--import',offline,'.output/server/index.mjs'],{
    env:{ NODE_ENV:'production', NITRO_HOST:'127.0.0.1', NITRO_PORT:String(port), ...env },
    stdio:['ignore','pipe','pipe']
  })
  let logs = ''
  for (const stream of [server.stdout,server.stderr]) stream.on('data',chunk=>{logs += chunk})
  const closed = once(server,'close')
  function send(path,method='GET',headers={}) {
    return new Promise((resolve,reject)=>{
      const req = request({hostname:'127.0.0.1',port,path,method,agent:false,
        headers:{host,'x-forwarded-proto':'https',...headers}},res=>{
        const chunks = []
        res.on('data',chunk=>chunks.push(chunk))
        res.on('end',()=>resolve({status:res.statusCode, ...res.headers, body:Buffer.concat(chunks)}))
        res.on('error',reject)
      })
      req.on('error',reject)
      req.setTimeout(5000,()=>req.destroy(new Error('Timed out: '+path)))
      req.end()
    })
  }
  try {
    for (let i=0;i<100;i++) {
      assert.equal(server.exitCode,null,'Production server exited before the authentication checks')
      try {
        await send('/')
        break
      } catch (err) {
        if (err.code!=='ECONNREFUSED') throw err
        await wait(100)
      }
    }
    await run(send)
  } finally {
    if (server.exitCode===null) server.kill()
    await closed
    for (const key of ['GITHUB_CLIENT_SECRET','RAIL_SESSION_SECRET'])
      if (env[key]) assert(!logs.includes(env[key]),key+' reached the server log')
    assert(!logs.includes('Unexpected outbound connection'),'The gate attempted a network call')
  }
}

function redirect(response) {
  assert([301,302,303,307,308].includes(response.status),'Expected redirect, received '+response.status)
  assert(response.location)
  return new URL(response.location,origin)
}

await withServer(cloud,async send=>{
  for (const [method,path] of [
    ['GET','/api/draft'], ['PUT','/api/draft'], ['GET','/api/history'],
    ['POST','/api/history'], ['GET','/api/review'], ['POST','/api/today']
  ]) {
    const result = await send(path,method,{origin})
    assert.equal(result.status,401,method+' '+path+' must reject anonymous access')
  }
  const login = redirect(await send('/'))
  assert.equal(login.origin,origin)
  assert.equal(login.pathname,'/login')
  const loginPage = await send('/login')
  assert.equal(loginPage.status,200)
  // Suppressing all referrers also strips the Origin on native logout form posts.
  assert.equal(loginPage['referrer-policy'],'same-origin')
  const links = loginPage.body.toString().match(/<link\b[^>]*>/gi) ?? []
  for (const [rel,path] of [['manifest','/manifest.webmanifest'],['apple-touch-icon','/apple-touch-icon.png']]) {
    assert(links.some(tag=>tag.includes('rel="'+rel+'"') && tag.includes('href="'+path+'"')),
      'Missing '+rel+' link on login page')
  }
  // Signed-out clients should receive exactly the checked-in public files.
  async function asset(path, mime) {
    const result = await send(path)
    assert.equal(result.status,200,path)
    assert.equal(result['content-type']?.split(';')[0],mime,path)
    assert.equal(result['set-cookie'],undefined)
    assert(result.body.equals(readFileSync('public'+path)),'Unexpected response body for '+path)
    return result.body
  }
  const manifest = JSON.parse((await asset('/manifest.webmanifest','application/manifest+json')).toString())
  assert.equal(manifest.display,'standalone')
  assert.equal(manifest.scope,'/')
  assert.equal(manifest.start_url,'/#today')
  for (const size of [180,192,512]) {
    const path = size===180 ? '/apple-touch-icon.png' : '/rail-'+size+'.png'
    if (size!==180) assert(manifest.icons.some(icon=>icon.src===path && icon.sizes===size+'x'+size))
    const png = await asset(path,'image/png')
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
    assert.equal(png.readUInt32BE(16),size)
    assert.equal(png.readUInt32BE(20),size)
  }
  console.log('Passed: signed-out install links, static manifest and icon sizes')
  const begin = await send('/auth/github')
  const github = redirect(begin)
  assert.equal(github.origin,'https://github.com')
  assert.equal(github.pathname,'/login/oauth/authorize')
  const params = github.searchParams
  assert.equal(params.get('client_id'),cloud.GITHUB_CLIENT_ID)
  assert.equal(params.get('redirect_uri'),origin+'/auth/callback')
  assert.equal(params.get('code_challenge_method'),'S256')
  assert.match(params.get('code_challenge') ?? '',/^[A-Za-z0-9_-]{43}$/)
  assert((params.get('state') ?? '').length >= 22)
  assert(!params.has('code_verifier') && !params.has('client_secret'))
  const fresh = redirect(await send('/auth/github')).searchParams
  assert.notEqual(fresh.get('state'),params.get('state'))
  assert.notEqual(fresh.get('code_challenge'),params.get('code_challenge'))
  const cookies = begin['set-cookie']
  assert(cookies?.length,'OAuth flow requires a browser-bound cookie')
  for (const cookie of cookies) {
    assert(/;\s*secure\b/i.test(cookie) && /;\s*httponly\b/i.test(cookie))
  }
  const cookie = cookies.map(c=>c.split(';')[0]).join('; ')
  const denied = await send('/auth/callback?code=synthetic&state=invalid','GET',{cookie})
  assert.equal(denied.status,400)
  for (const headers of [{},{origin:'null'},{origin:'https://other.example.test'}])
    assert.equal((await send('/auth/logout','POST',headers)).status,403)
  const logout = await send('/auth/logout','POST',{origin})
  assert.equal(redirect(logout).href,origin+'/login')
  console.log('Passed: anonymous API gate, login redirect, GitHub PKCE, invalid state and logout origin')
})

await withServer({VERCEL:'1'},async send=>{
  for (const path of ['/','/api/draft','/auth/github']) {
    const result = await send(path)
    assert.equal(result.status,503,'Missing Vercel configuration must fail closed on '+path)
  }
  console.log('Passed: Vercel without configuration fails closed')
})
