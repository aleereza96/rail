import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import { planningTransaction } from '../server/utils/planning.ts'
import { recordOutcome, getHistory, correctOutcome, InvalidOutcome, OutcomeConflict } from '../server/utils/outcomes.ts'
import { correction } from '../shared/history.ts'

test('AC-21,31 · same-outcome edits, late reports, historical misses and correction audit', async () => {
  const schema = 'test_' + crypto.randomUUID().replaceAll('-','')
  const pool = new pg.Pool({host:'127.0.0.1',port:55432,user:'rail',database:'rail',
    password:readFileSync('.local/password','utf8')})
  const db = await pool.connect()
  try {
    await db.query('CREATE SCHEMA '+schema)
    await db.query('SET search_path TO '+schema)
    const sql = readFileSync('scripts/schema.sql','utf8')
    await db.query(sql)
    // Exercise upgrade from the initial Stage 3 source constraint.
    await db.query("ALTER TABLE outcome_events ADD CHECK ((action='Missed') = (source='System'))")
    await db.query(sql)
    const first = '2026-03-06'
    const now = new Date('2026-03-06T20:29Z')
    const obligations = ['Run','Read'].map(name=>({id:crypto.randomUUID(),minutes:45,name,weekdays:[5]}))
    const plan = {zone:'Asia/Tehran',start:6,departments:[{id:crypto.randomUUID(),name:'Health',obligations}]}
    await planningTransaction(db,{revision:0,plan},()=>now)
    const {active} = await planningTransaction(db,{revision:1,action:'commit',first,confirmed:true},()=>now)
    const initial = await getHistory(db,active,now)
    assert.equal(initial.first,first)
    assert.equal(initial.zone,'Asia/Tehran')
    const id = initial.sessions[0]!.id
    const late = initial.sessions[1]!.id
    await recordOutcome(db,active,now,{action:'Completed',revision:0,id,actual:50})
    const edit = {action:'Completed',id,revision:1,actual:55,reason:'  wrong duration  '} as const
    await assert.rejects(correctOutcome(db,active,now,first,{...edit,reason:' '}),InvalidOutcome)
    await assert.rejects(correctOutcome(db,active,now,first,{...edit,action:'Missed',actual:0}),InvalidOutcome)
    assert(!correction.safeParse({...edit,minutes:99}).success)
    await correctOutcome(db,active,now,first,edit)
    await assert.rejects(correctOutcome(db,active,now,first,edit),OutcomeConflict)
    const edited = (await getHistory(db,active,now)).sessions[0]!
    assert.deepEqual(edited.history.map(e=>[e.actual,e.correctionReason]),[[50,null],[55,'wrong duration']])
    assert.equal(edited.minutes,45)
    await planningTransaction(db,{revision:2,action:'clone'},()=>now)
    await planningTransaction(db,{revision:3,action:'commit',first:'2026-03-07',confirmed:true},()=>now)
    const later = new Date('2026-03-06T20:30Z')
    const {active:next} = await planningTransaction(db,undefined,()=>later)
    assert.notEqual(next!.id,active!.id)
    await assert.rejects(getHistory(db,next,later,'2026-03-05'),InvalidOutcome)
    await assert.rejects(getHistory(db,next,later,'2026-03-08'),InvalidOutcome)
    const excuse = {id:late,action:'Excused',revision:1,actual:0,reason:'Forgot to log'} as const
    await assert.rejects(correctOutcome(db,next,later,first,excuse),InvalidOutcome)
    await correctOutcome(db,next,later,first,{...excuse,exceptionReason:'Rest'})
    await correctOutcome(db,next,later,first,{...edit,id:late,revision:2})
    await correctOutcome(db,next,later,first,{...edit,id:late,revision:3,action:'Missed',actual:0})
    await planningTransaction(db,undefined,()=>later)
    const history = (await getHistory(db,next,later,first)).sessions[1]!
    assert.deepEqual(history.history.map(e=>[e.action,e.source]),[
      ['Missed','System'],['Excused','User'],['Completed','User'],['Missed','User']
    ])
    assert.equal(history.history[1]!.reason,'Rest')
    assert.equal(history.history[1]!.correctionReason,'Forgot to log')
    assert.equal(new Date(history.history[1]!.recordedAt).toISOString(),later.toISOString())
    assert.equal(history.revision,4)
    await assert.rejects(recordOutcome(db,next,later,{id:late,action:'Undo',revision:4,reason:'late'}),OutcomeConflict)
  } finally {
    await db.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE')
    db.release()
    await pool.end()
  }
})
