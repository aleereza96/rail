import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { readFileSync } from 'node:fs'
import { change, planningTransaction, InvalidPlan, DraftConflict, RemovalRequired } from '../server/utils/planning.ts'

async function isolated(run:(a:pg.PoolClient,b:pg.PoolClient)=>Promise<void>) {
  const schema = 'test_' + crypto.randomUUID().replaceAll('-','')
  const pool = new pg.Pool({host:'127.0.0.1', port:55432, user:'rail', database:'rail',
    password: readFileSync('.local/password','utf8')})
  const a = await pool.connect()
  const b = await pool.connect()
  try {
    await a.query('CREATE SCHEMA ' + schema)
    for (const client of [a,b]) await client.query('SET search_path TO ' + schema)
    await a.query(readFileSync('scripts/schema.sql','utf8'))
    await run(a,b)
  } finally {
    await a.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
    a.release()
    b.release()
    await pool.end()
  }
}

test('AC-01–11 · draft persistence, concurrent commits, immutable versions and rollover', () =>
  isolated(async (a,b) => {
    const item = {id:crypto.randomUUID(),name:'Practice',minutes:30,weekdays:[1,3]}
    const dep = {id:crypto.randomUUID(),name:'Music',obligations:[item,{...item,id:crypto.randomUUID(),minutes:20}]}
    const plan = {start:6,zone:'Asia/Tehran',departments:[dep,{id:crypto.randomUUID(),name:'Rest',obligations:[]}]}
    const results = await Promise.allSettled([a,b].map(db=>planningTransaction(db,{revision:0,plan})))
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
    assert(results.some(r=>r.status==='rejected' && r.reason instanceof DraftConflict))
    dep.name='Art'
    dep.obligations.reverse()
    plan.departments.reverse()
    await planningTransaction(a,{revision:1,plan})
    assert.deepEqual((await planningTransaction(b)).plan,plan)
    const removal = {revision:2, plan:{...plan, departments:[]}}
    await assert.rejects(planningTransaction(a,removal),RemovalRequired)
    assert.deepEqual((await planningTransaction(b)).plan,plan)
    await planningTransaction(a,{...removal,confirmedRemoval:dep.id})
    assert.deepEqual((await planningTransaction(b)).plan,removal.plan)
    const t = () => new Date('2026-03-03T12:00:00Z')
    const commit = {action:'commit', confirmed:true, first:'2026-03-03'} as const
    await assert.rejects(planningTransaction(a,{revision:3,...commit},t),InvalidPlan)
    await planningTransaction(a,{revision:3,plan},t)
    const race = await Promise.allSettled([a,b].map(db=>planningTransaction(db,{revision:4,...commit},t)))
    assert.equal(race.filter(x=>x.status==='fulfilled').length,1)
    const original = (await planningTransaction(a,undefined,t)).active!
    await assert.rejects(a.query("UPDATE constitutions SET snapshot='{}'"),/protected/)
    await assert.rejects(a.query('DELETE FROM constitutions'),/protected/)
    await assert.rejects(planningTransaction(a,{revision:5,plan},t),DraftConflict)
    await planningTransaction(a,{revision:5,action:'clone'},t)
    await assert.rejects(planningTransaction(a,{revision:6,plan:{...plan,start:1}},t),DraftConflict)
    await assert.rejects(planningTransaction(a,{revision:6,plan:{...plan,zone:'UTC'}},t),DraftConflict)
    dep.name='Painting'
    await planningTransaction(a,{revision:6,plan},t)
    const queue = {...commit,first:'2026-03-07'}
    await assert.rejects(planningTransaction(a,{revision:7,...commit},t),DraftConflict)
    const pending = await planningTransaction(a,{revision:7,...queue},t)
    assert.equal(pending.active!.snapshot.departments[1].name,'Art')
    await assert.rejects(planningTransaction(a,{revision:8,plan},t),DraftConflict)
    await assert.rejects(planningTransaction(a,{revision:8,action:'clone'},t),DraftConflict)
    await planningTransaction(a,{revision:8,action:'withdraw',confirmed:true},t)
    await assert.rejects(planningTransaction(a,{revision:9,plan:{...plan,start:1}},t),DraftConflict)
    const second = await planningTransaction(a,{revision:9,...queue},t)
    assert.notEqual(pending.queued!.id,second.queued!.id)
    const later = () => new Date('2026-03-06T20:30:00Z')
    await assert.rejects(planningTransaction(b,{revision:10,action:'withdraw',confirmed:true},later),DraftConflict)
    const next = await planningTransaction(a,undefined,later)
    assert.equal(next.active!.id,second.queued!.id)
    assert.notEqual(next.active!.id,original.id)
    assert.equal(next.queued,null)
    await planningTransaction(a,{revision:11,action:'clone'},later)
    const reused = await planningTransaction(a,undefined,()=>new Date('2026-04-01T00:00Z'))
    assert.deepEqual(reused.active,next.active)
    assert.deepEqual(reused.plan,plan)
    const audit = await a.query("SELECT snapshot,withdrawn_at FROM constitutions WHERE status='withdrawn'")
    assert.equal(audit.rowCount,1)
    assert.deepEqual(audit.rows[0].snapshot,pending.queued!.snapshot)
    assert.equal(audit.rows[0].withdrawn_at.toISOString(),t().toISOString())
  }))

test('AC-07,08,10,11,30 · workload cap, first queued withdrawal and calendar lock', () =>
  isolated(async (a,b) => {
    const now = () => new Date('2026-03-03T12:00Z')
    const monday = {id:crypto.randomUUID(),name:'Long',minutes:1440,weekdays:[1]}
    const dep = {id:crypto.randomUUID(),name:'Practice',obligations:[monday,{...monday,id:crypto.randomUUID(),minutes:1}]}
    const plan = {zone:'Asia/Tehran', start:6, departments:[dep]}
    const queue = {action:'commit',confirmed:true,first:'2026-03-07'} as const
    assert(!change.safeParse({...queue,revision:1,confirmed:false}).success)
    assert(!change.safeParse({action:'withdraw',revision:1}).success)
    assert(!change.safeParse({action:'clone',revision:1,snapshot:plan}).success)
    await planningTransaction(a,{revision:0,plan},now)
    // The first Tuesday–Friday period contains no Monday. The recurring cap still applies.
    await assert.rejects(planningTransaction(a,{...queue,revision:1,first:'2026-03-03'},now),InvalidPlan)
    dep.obligations.pop()
    await planningTransaction(a,{revision:1,plan},now)
    await assert.rejects(planningTransaction(a,{...queue,revision:2,first:'2026-03-04'},now),DraftConflict)
    const race = await Promise.allSettled([a,b].map(db=>planningTransaction(db,{...queue,revision:2},now)))
    assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
    assert(race.some(r=>r.status==='rejected' && r.reason instanceof DraftConflict))
    const queued = await planningTransaction(b,undefined,now)
    assert.equal(queued.plan,null)
    assert.equal(queued.active,null)
    assert.deepEqual(queued.queued!.snapshot,plan)
    const edited = {...plan,start:1,zone:'UTC'}
    await assert.rejects(planningTransaction(a,{revision:3,plan:edited},now),DraftConflict)
    const withdrawn = await planningTransaction(a,{revision:3,action:'withdraw',confirmed:true},now)
    assert.deepEqual(withdrawn.plan,plan)
    await planningTransaction(a,{revision:4,plan:edited},now)
    const requeued = await planningTransaction(a,{...queue,revision:5,first:'2026-03-09'},now)
    assert.notEqual(requeued.queued!.id,queued.queued!.id)
    assert.equal((await planningTransaction(b,undefined,()=>new Date('2026-03-08T23:59:59Z'))).active,null)
    const activated = await planningTransaction(b,undefined,()=>new Date('2026-03-09T00:00Z'))
    assert.equal(activated.queued,null)
    assert.deepEqual(activated.active!.snapshot,edited)
  }))
