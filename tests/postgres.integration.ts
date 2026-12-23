import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { readFileSync } from 'node:fs'
import { planningTransaction, DraftConflict, RemovalRequired } from '../server/utils/planning.ts'

test('AC-01–06 · concurrent draft saves, order, reload and confirmed removal', async () => {
  const schema = 'test_' + crypto.randomUUID().replaceAll('-','')
  const pool = new pg.Pool({host:'127.0.0.1', port:55432, user:'rail', database:'rail',
    password: readFileSync('.local/password','utf8')})
  const a = await pool.connect()
  const b = await pool.connect()
  try {
    await a.query('CREATE SCHEMA ' + schema)
    for (const client of [a,b]) await client.query('SET search_path TO ' + schema)
    await a.query(readFileSync('scripts/schema.sql','utf8'))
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
    assert.deepEqual(await planningTransaction(b),{revision:2,plan})
    const removal = {revision:2, plan:{...plan, departments:[]}}
    await assert.rejects(planningTransaction(a,removal),RemovalRequired)
    assert.deepEqual(await planningTransaction(b),{revision:2,plan})
    await planningTransaction(a,{...removal,confirmedRemoval:dep.id})
    assert.deepEqual(await planningTransaction(b),{revision:3,plan:removal.plan})
  } finally {
    await a.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
    a.release()
    b.release()
    await pool.end()
  }
})
