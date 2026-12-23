import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import { planningTransaction, DraftConflict } from '../server/utils/planning.ts'

test('AC-04,08–12,18,30 · immutable sessions across a shortened week, DST and a delayed rollover',async () => {
  const schema = 'test_' + crypto.randomUUID().replaceAll('-','')
  const pool = new pg.Pool({host:'127.0.0.1', port:55432, user:'rail', database:'rail',
    password:readFileSync('.local/password','utf8')})
  const a = await pool.connect()
  const b = await pool.connect()
  try {
    await a.query('CREATE SCHEMA ' + schema)
    for (const db of [a,b]) await db.query('SET search_path TO ' + schema)
    await a.query(readFileSync('scripts/schema.sql','utf8'))
    const sessions = async () => (await a.query(`SELECT id, constitution_id, scheduled_date::text AS day,
      cycle_start::text AS cycle, department_name, obligation_name, planned_minutes
      FROM sessions ORDER BY scheduled_date, department_order, obligation_order`)).rows
    const item = {id:crypto.randomUUID(),name:'Run',weekdays:[2,5],minutes:20}
    const dep = {id:crypto.randomUUID(),name:'Sport',obligations:[item]}
    const plan = {start:6,zone:'America/New_York',departments:[dep]}
    const t = () => new Date('2026-03-04T04:59Z') // Tuesday, one minute before midnight
    const commit = {action:'commit',confirmed:true,first:'2026-03-07'} as const
    await planningTransaction(a,{revision:0,plan},t)
    const withdrawn = await planningTransaction(a,{revision:1,...commit},t)
    assert.deepEqual(await sessions(),[])
    await assert.rejects(planningTransaction(a,{revision:2,plan},t),DraftConflict)
    await planningTransaction(a,{revision:2,action:'withdraw',confirmed:true},t)
    const first = await planningTransaction(a,{revision:3,...commit,first:'2026-03-03'},t)
    const initial = await sessions()
    assert.equal(initial.length,1)
    assert.equal(initial[0].day,'2026-03-03')
    assert.equal(initial[0].cycle,'2026-02-28')
    assert.equal(initial[0].constitution_id,first.active!.id)
    await planningTransaction(a,{revision:4,action:'clone'},t)
    dep.name = 'Running'
    item.minutes = 30
    item.weekdays = [0,1]
    dep.obligations.unshift({...item,id:crypto.randomUUID(),minutes:10})
    await planningTransaction(a,{revision:5,plan},t)
    const next = await planningTransaction(a,{revision:6,...commit},t)
    assert.deepEqual(await sessions(),initial)
    const later = () => new Date('2026-03-16T04:00Z') // Monday midnight after DST
    await Promise.all([a,b].map(db=>planningTransaction(db,undefined,later)))
    const rows = await sessions()
    assert.deepEqual(rows[0],initial[0])
    assert.equal(rows[1].day,'2026-03-06')
    assert.equal(rows[1].department_name,'Sport')
    assert.equal(rows[1].planned_minutes,20)
    assert.equal(rows[1].constitution_id,first.active!.id)
    assert.deepEqual(rows.slice(2).map(row=>row.day),['08','08','09','09','15','15','16','16'].map(d=>'2026-03-'+d))
    assert.deepEqual(rows.slice(2).map(row=>row.planned_minutes),[10,30,10,30,10,30,10,30])
    assert(rows.slice(2).every(row=>row.department_name==='Running' && row.constitution_id===next.queued!.id))
    assert.equal(rows.at(-1).cycle,'2026-03-14')
    assert(!rows.some(row=>row.constitution_id===withdrawn.queued!.id))
    await a.query('UPDATE planning SET generated_through = NULL')
    await planningTransaction(a,undefined,later)
    assert.deepEqual(await sessions(),rows)
    const states = await a.query('SELECT outcome, revision FROM session_state ORDER BY scheduled_date')
    assert.deepEqual(states.rows.slice(0,8),Array(8).fill({outcome:'Missed',revision:1}))
    assert.deepEqual(states.rows.slice(8),Array(2).fill({outcome:'Pending',revision:0}))
    await assert.rejects(a.query('UPDATE sessions SET planned_minutes=42'),/protected/)
    await assert.rejects(a.query('DELETE FROM sessions'),/protected/)
    await assert.rejects(a.query(`INSERT INTO sessions (constitution_id,obligation_id,scheduled_date)
      VALUES ($1,$2,'2026-03-10')`,[first.active!.id,item.id]),/outside committed schedule/)
  } finally {
    await a.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
    a.release()
    b.release()
    await pool.end()
  }
})
