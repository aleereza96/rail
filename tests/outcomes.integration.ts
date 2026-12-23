import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import { planningTransaction, reconcilePlanning } from '../server/utils/planning.ts'
import { getAgenda, recordOutcome, InvalidOutcome, OutcomeConflict } from '../server/utils/outcomes.ts'
import type { OutcomeCommand } from '../shared/agenda.ts'

test('AC-12–21,31 · agenda, declarations, audited undo and idempotent midnight closure', async () => {
  const schema = 'test_' + crypto.randomUUID().replaceAll('-','')
  const pool = new pg.Pool({host:'127.0.0.1',port:55432,user:'rail',database:'rail',
    password:readFileSync('.local/password','utf8')})
  const db = await pool.connect()
  try {
    await db.query('CREATE SCHEMA ' + schema)
    await db.query('SET search_path TO ' + schema)
    await db.query(readFileSync('scripts/schema.sql','utf8'))
    let instant = new Date('2026-03-03T20:29Z')
    const clock = () => instant
    const request = async (cmd?:OutcomeCommand) => {
      await db.query('BEGIN')
      try {
        const {active,now} = await reconcilePlanning(db,clock)
        if (cmd) await recordOutcome(db,active,now,cmd)
        const result = await getAgenda(db,active,now)
        await db.query('COMMIT')
        return result
      } catch (err) {
        await db.query(err instanceof OutcomeConflict || err instanceof InvalidOutcome ? 'COMMIT' : 'ROLLBACK')
        throw err
      }
    }
    assert.deepEqual(await request(),{date:null,sessions:[]})
    const obligations = ['Walk','Read','Run'].map(name=>({name,id:crypto.randomUUID(),minutes:30,weekdays:[2,4]}))
    const plan = {zone:'Asia/Tehran',start:6,departments:[{id:crypto.randomUUID(),name:'Health',obligations}]}
    await planningTransaction(db,{revision:0,plan},clock)
    await planningTransaction(db,{revision:1,action:'commit',first:'2026-03-03',confirmed:true},clock)
    const agenda = await request()
    assert.deepEqual(agenda.sessions.map(s=>s.name),['Walk','Read','Run'])
    const [walk,read,run] = agenda.sessions.map(s=>s.id) as [string,string,string]
    await assert.rejects(request({id:walk,revision:0,action:'Completed',actual:29}),InvalidOutcome)
    await assert.rejects(request({id:read,revision:0,action:'Partial',actual:30}),InvalidOutcome)
    await assert.rejects(request({id:run,revision:0,action:'Excused',confirmed:true,reason:'  '}),InvalidOutcome)
    await request({id:read,revision:0,action:'Partial',actual:29})
    await request({id:walk,revision:0,action:'Completed',actual:30})
    await request({id:run,revision:0,action:'Excused',confirmed:true,reason:'  resting '})
    await assert.rejects(request({id:read,revision:1,action:'Undo',reason:' '}),InvalidOutcome)
    for (const id of [walk,read,run]) await request({id,revision:1,action:'Undo',reason:'mistake'})
    const undone = await request()
    assert(undone.sessions.every(s=>s.outcome==='Pending' && s.actual===null && s.revision===2))
    await assert.rejects(request({id:walk,revision:0,action:'Completed',actual:30}),OutcomeConflict)
    await request({id:walk,revision:2,action:'Completed',actual:45})
    await request({id:read,revision:2,action:'Partial',actual:20})
    instant = new Date('2026-03-03T20:30Z')
    await assert.rejects(request({id:run,revision:2,action:'Completed',actual:30}),OutcomeConflict)
    await assert.rejects(request({id:walk,revision:3,action:'Undo',reason:'late'}),OutcomeConflict)
    assert.deepEqual(await request(),{date:'2026-03-04',sessions:[]})
    const {rows} = await db.query('SELECT action,source,reason FROM outcome_events WHERE session_id=$1 ORDER BY revision',[run])
    assert.deepEqual(rows,[
      {action:'Excused',source:'User',reason:'resting'},
      {action:'Undo',source:'User',reason:'mistake'},
      {action:'Missed',source:'System',reason:null}
    ])
    instant = new Date('2026-03-10T12:00Z')
    assert.equal((await request()).sessions.length,3)
    await request()
    assert.equal((await db.query("SELECT * FROM outcome_events WHERE action='Missed'")).rowCount,4)
    await assert.rejects(db.query('UPDATE outcome_events SET reason=NULL'),/append-only/)
    await assert.rejects(db.query('DELETE FROM outcome_events'),/append-only/)
  } finally {
    await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
    db.release()
    await pool.end()
  }
})
