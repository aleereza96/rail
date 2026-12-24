import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import pg from 'pg'
import { configuration, migrate } from '../scripts/neon.mjs'

test('Neon URL validation requires matching endpoints and a restricted pooled user',()=>{
  const env = {
    NEON_ADMIN_URL:'postgresql://owner:synthetic@ep-example.region.aws.neon.tech/rail',
    DATABASE_URL:'postgresql://rail_runtime:synthetic-credential-123456@ep-example-pooler.region.aws.neon.tech/rail?sslmode=require'
  }
  const {runtime} = configuration(env)
  assert.equal(runtime.ssl.rejectUnauthorized,true)
  assert.equal(runtime.ssl.servername,runtime.host)
  for (const [from,to] of [['-pooler',''],['rail_runtime','owner'],['.tech','.tech.fake'],['example','other'],['require','disable']])
    assert.throws(()=>configuration({...env,DATABASE_URL:env.DATABASE_URL.replace(from,to)}))
})

test('Neon migration rehearsal uses disposable Postgres and a non-superuser owner',async()=>{
  const secret = ()=>randomBytes(32).toString('hex')
  const password = secret()
  const docker = (...args)=>execFileSync('docker',args,{
    env:{...process.env,POSTGRES_PASSWORD:password},encoding:'utf8',stdio:'pipe'
  }).trim()
  const container = docker('run','--rm','--detach','--pull=never',
    '--tmpfs','/var/lib/postgresql/data','-p','127.0.0.1::5432','-e','POSTGRES_PASSWORD','postgres:17-alpine')
  const port = Number(docker('port',container,'5432/tcp').split(':').at(-1))
  assert(port>0 && port!==55432)
  const config = {host:'127.0.0.1',port,user:'postgres',database:'postgres',password}
  const runtime = secret()
  try {
    for (let i=0;i<100;i++) {
      const client = new pg.Client(config)
      try {
        await client.connect()
        await client.query("CREATE ROLE owner LOGIN CREATEROLE")
        await client.query("CREATE DATABASE rail OWNER owner")
        break
      } catch (err) {
        if (i===99 || !['ECONNREFUSED','ECONNRESET','57P03',undefined].includes(err.code)) throw err
        await wait(150)
      } finally { await client.end() }
    }
    const db = new pg.Client({...config,database:'rail'})
    try {
      await db.connect()
      await db.query('SET SESSION AUTHORIZATION owner')
      await migrate(db,runtime)
      await migrate(db,secret()) // Must preserve the original credentials.
    } finally {await db.end()}
    const app = new pg.Client({...config,database:'rail',user:'rail_runtime',password:runtime})
    try {
      await app.connect()
      await app.query('SELECT revision FROM planning')
      await app.query("INSERT INTO rail_sessions VALUES ('test',now())")
      assert.equal((await app.query('SELECT * FROM rail_sessions')).rowCount,1)
      await app.query('DELETE FROM rail_sessions')
      for (const sql of ['DELETE FROM sessions','UPDATE rail_sessions SET expires_at=now()',
        'CREATE SCHEMA unexpected','UPDATE constitutions SET snapshot=NULL','TRUNCATE outcome_events'])
        await assert.rejects(app.query(sql),{code:'42501'})
    } finally { await app.end() }
  } finally {docker('rm','-f',container)}
})
