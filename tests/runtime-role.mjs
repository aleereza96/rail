// Never reuse the development cluster. PostgreSQL roles are cluster-wide.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import pg from 'pg'
import { provisionRuntime } from '../scripts/runtime-role.mjs'
import { planningTransaction } from '../server/utils/planning.ts'
import { recordOutcome, correctOutcome, getHistory } from '../server/utils/outcomes.ts'
import { getReview } from '../server/utils/review.ts'
import { recordExtraSession } from '../server/utils/extra-sessions.ts'

const dir = mkdtempSync(join(tmpdir(),'rail-runtime-'))
const name = 'rail-runtime-' + randomUUID()
const password = randomBytes(32).toString('hex')
const docker = (...args) => execFileSync('docker',args,{
  env:{...process.env,POSTGRES_PASSWORD:password},encoding:'utf8'
}).trim()
let container
try {
  writeFileSync(join(dir,'password'),password,{mode:0o600})
  container = docker('run','--rm','--detach','--pull=never','--name',name,
    '--tmpfs','/var/lib/postgresql/data','-p','127.0.0.1::5432',
    '-e','POSTGRES_USER=rail','-e','POSTGRES_DB=rail','-e','POSTGRES_PASSWORD','postgres:17-alpine')
  const port = Number(docker('port',container,'5432/tcp').split(':').at(-1))
  assert(Number.isInteger(port) && port > 0 && port !== 55432)
  const config = {host:'127.0.0.1',port,user:'rail',database:'rail',password}
  const restore = 'rail_restore_' + randomBytes(12).toString('hex')
  const schema = readFileSync('scripts/schema.sql','utf8')
  for (let i=0;i<100;i++) {
    const client = new pg.Client(config)
    try {
      await client.connect()
      await client.query('CREATE DATABASE '+restore)
      await client.query(schema)
      break
    } catch (err) {
      if (i===99 || !['ECONNREFUSED','ECONNRESET','57P03',undefined].includes(err.code)) throw err
      await wait(150)
    } finally { await client.end() }
  }
  const copy = new pg.Client({...config,database:restore})
  await copy.connect()
  try { await copy.query(schema) } finally { await copy.end() }
  await assert.rejects(provisionRuntime('postgres',port,dir),/Invalid RAIL database/)
  await provisionRuntime('rail',port,dir)
  const file = join(dir,'runtime-password')
  const initial = readFileSync(file,'utf8')
  assert.equal(statSync(file).mode & 0o777,0o600)
  await provisionRuntime('rail',port,dir)
  await provisionRuntime(restore,port,dir)
  assert.equal(initial===readFileSync(file,'utf8'),true)
  const db = new pg.Client({...config,user:'rail_runtime',password:initial})
  await db.connect()
  try {
    const instant = new Date('2026-03-06T12:00:00Z')
    const clock = () => instant
    const item = {id:randomUUID(),name:'Walk',minutes:20,weekdays:[5,6]}
    const plan = {start:6,zone:'UTC',departments:[{id:randomUUID(),name:'Movement',obligations:[item]}]}
    await planningTransaction(db,{revision:0,plan},clock)
    const committed = await planningTransaction(db,{revision:1,action:'commit',first:'2026-03-06',confirmed:true},clock)
    const {id} = committed.agenda.sessions[0]
    await recordOutcome(db,committed.active,instant,{id,revision:0,action:'Completed',actual:20})
    await correctOutcome(db,committed.active,instant,'2026-03-06',{id,revision:1,action:'Partial',actual:10,reason:'Test'})
    await recordExtraSession(db,committed.active,instant,{action:'LogExtra',id:randomUUID(),
      date:'2026-03-06',departmentId:plan.departments[0].id,minutes:15})
    assert.equal((await getHistory(db,committed.active,instant)).sessions[0].history.length,2)
    const review = await getReview(db,committed.active,instant)
    assert.equal(review.overall.partial,1)
    assert.equal(review.extraSessions[0].minutes,15)
    await planningTransaction(db,{revision:2,action:'clone'},clock)
    await planningTransaction(db,{revision:3,action:'commit',first:'2026-03-07',confirmed:true},clock)
    const later = new Date('2026-03-08T09:00:00Z')
    const next = await planningTransaction(db,undefined,()=>later)
    assert.equal((await getReview(db,next.active,later)).overall.missed,1)
    for (const sql of [
      'CREATE SCHEMA other','CREATE TABLE other(id int)','CREATE TEMP TABLE temp_other(id int)',
      'ALTER TABLE sessions DISABLE TRIGGER ALL','DELETE FROM planning','DELETE FROM constitutions',
      'UPDATE constitutions SET snapshot=NULL','UPDATE sessions SET planned_minutes=10',
      'DELETE FROM sessions','UPDATE outcome_events SET reason=NULL','DELETE FROM outcome_events',
      'UPDATE extra_sessions SET actual_minutes=1','DELETE FROM extra_sessions','TRUNCATE sessions CASCADE'
    ]) await assert.rejects(db.query(sql),{code:'42501'})
    console.log('Passed restricted runtime provisioning, restoration grants, planning, session generation, correction, review and denied writes')
  } finally { await db.end() }
} finally {
  if (container) docker('rm','-f',container)
  rmSync(dir,{recursive:true,force:true})
}
