import { createHash, randomBytes } from 'node:crypto'
import { pool, cloud } from '../utils/local'
import { isOwner } from '../utils/owner'

const sessionName = '__Host-rail'
const cookie = { secure:true, httpOnly:true, sameSite:'lax' as const, path:'/' }
const random = ()=>randomBytes(32).toString('base64url')
const digest = (value:string)=>createHash('sha256').update(value).digest('base64url')
const page = `<!doctype html><html lang="en"><meta charset="utf-8">
<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="icon" href="/favicon.svg"><meta name="theme-color" content="#161522">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in · RAIL</title>
<style>body{background:#12121e;color:#faf7ff;font:16px system-ui;display:grid;place-items:center;min-height:90vh}
main{max-width:360px;padding:32px;background:#202032;border-radius:18px}h1{letter-spacing:.12em}
a{display:block;text-decoration:none;text-align:center;background:#ffb68f;color:#311d22;padding:14px;border-radius:10px;font-weight:700}</style>
<main><h1>RAIL</h1><p>This workspace is private. Sign in with the authorized GitHub account.</p>
<a href="/auth/github">Sign in with GitHub</a></main></html>`

export default defineEventHandler(async event=>{
  if (!cloud) return
  function deny(status:number, message='Access denied') {
    setResponseStatus(event,status)
    return send(event,message,'text/plain; charset=utf-8')
  }
  setResponseHeaders(event,{'Cache-Control':'private, no-store','Referrer-Policy':'same-origin','X-Frame-Options':'DENY'})
  const {RAIL_ORIGIN:origin,GITHUB_CLIENT_ID:client,GITHUB_CLIENT_SECRET:secret,RAIL_SESSION_SECRET:password,DATABASE_URL} = process.env
  if (!origin || !client || !secret || !password || password.length<32 || !DATABASE_URL)
    return deny(503, 'Private workspace is not configured')
  if (origin!=='https://'+getHeader(event,'host') ||
      ((!['GET','HEAD'].includes(event.method) || getHeader(event,'origin')) && getHeader(event,'origin')!==origin))
    return deny(403)
  const path = getRequestURL(event).pathname
  if (['GET','HEAD'].includes(event.method) &&
      ['/manifest.webmanifest','/apple-touch-icon.png','/rail-192.png','/rail-512.png','/favicon.svg'].includes(path)) return
  const redirect = origin+'/auth/callback'
  const sid = getCookie(event,sessionName)
  if (path==='/login') {
    setResponseHeader(event,'Content-Type','text/html; charset=utf-8')
    return send(event,page)
  }
  if (path==='/auth/github' || path==='/auth/callback') {
    assertMethod(event,'GET')
    const flow = await useSession<{state:string, verifier:string}>(event,{
      name:'__Host-rail-flow',password,cookie,maxAge:600,sessionHeader:false
    })
    if (path==='/auth/github') {
      const state=random(), verifier=random()
      await flow.update({state,verifier})
      const query = new URLSearchParams({client_id:client,redirect_uri:redirect,state,
        code_challenge:digest(verifier),code_challenge_method:'S256'})
      return sendRedirect(event,'https://github.com/login/oauth/authorize?'+query)
    }
    const {code,state} = getQuery(event)
    const {state:expected,verifier} = flow.data
    await flow.clear()
    if (!expected || !verifier || state!==expected || typeof code!=='string' || !code)
      return deny(400, 'Sign-in expired. Start again at /login.')
    let profile:unknown
    try {
      const response = await fetch('https://github.com/login/oauth/access_token',{
        method:'POST',headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000),
        body:new URLSearchParams({client_id:client,client_secret:secret,redirect_uri:redirect,code,code_verifier:verifier})
      })
      const token = (await response.json()).access_token
      if (!response.ok || !token) throw new Error()
      const user = await fetch('https://api.github.com/user',{redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{Authorization:'Bearer '+token,'User-Agent':'RAIL'}})
      if (!user.ok) throw new Error()
      profile = await user.json()
    } catch {return deny(403, 'GitHub sign-in failed')}
    if (!isOwner(profile)) return deny(403, 'Private workspace')
    const key=random()
    await pool.query('DELETE FROM rail_sessions WHERE expires_at<=now()')
    await pool.query("INSERT INTO rail_sessions VALUES ($1, now()+interval '7 days')",[digest(key)])
    setCookie(event,sessionName,key,{...cookie,maxAge:604800})
    return sendRedirect(event,'/#today',303)
  }
  if (path==='/auth/logout') {
    assertMethod(event,'POST')
    if (sid) await pool.query('DELETE FROM rail_sessions WHERE token_hash=$1',[digest(sid)])
    deleteCookie(event,sessionName,cookie)
    return sendRedirect(event,'/login',303)
  }
  if (sid && (await pool.query('SELECT 1 FROM rail_sessions WHERE token_hash=$1 AND expires_at>now()',[digest(sid)])).rowCount) {
    event.context.railOwner=true
    return
  }
  if (path==='/' && event.method==='GET') return sendRedirect(event,'/login')
  return deny(401)
})
