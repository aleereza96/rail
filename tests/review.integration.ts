import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import { planningTransaction, reconcilePlanning } from '../server/utils/planning.ts'
import { correctOutcome, getAgenda, recordOutcome } from '../server/utils/outcomes.ts'
import { getReview, InvalidCycle } from '../server/utils/review.ts'
import { recordExtraSession, ExtraSessionConflict, InvalidExtraSession } from '../server/utils/extra-sessions.ts'

test('AC-23–27,34 · cycle counts, extra sessions, midnight expiry, immutable labels and corrections', async()=>{
  const schema = 'test_' + crypto.randomUUID().replaceAll('-','')
  const pool = new pg.Pool({host:'127.0.0.1',port:55432,user:'rail',database:'rail',
    password:readFileSync('.local/password','utf8')})
  const db = await pool.connect()
  try {
    await db.query('CREATE SCHEMA '+schema)
    await db.query('SET search_path TO '+schema)
    await db.query(readFileSync('scripts/schema.sql','utf8'))
    let now = new Date('2026-03-06T12:00Z') // Friday
    const clock = ()=>now
    const review = async (cycle?:string)=>{
      await db.query('BEGIN')
      try {
        const {active} = await reconcilePlanning(db,clock)
        const result = await getReview(db,active,now,cycle)
        await db.query('COMMIT')
        return result
      } catch (err) {
        await db.query('ROLLBACK')
        throw err
      }
    }
    assert.equal((await review()).selected,null)
    const item = (day:number)=>({id:crypto.randomUUID(),name:'Practice',minutes:10,weekdays:[day]})
    const plan = {zone:'Asia/Tehran',start:6,departments:[
      {id:'A112BEEF-0123-4123-A123-123456789ABC',name:'Art',obligations:Array.from({length:6},()=>item(0))},
      {id:crypto.randomUUID(),name:'Study',obligations:[item(6),item(0),item(0),item(0)]},
      {id:crypto.randomUUID(),name:'Rest',obligations:[item(4)]}
    ]}
    const commit = {action:'commit',confirmed:true} as const
    await planningTransaction(db,{plan,revision:0},clock)
    const {active} = await planningTransaction(db,{...commit,revision:1,first:'2026-03-06'},clock)
    const empty = await review()
    assert.equal(empty.overall.percent,null)
    assert.equal(empty.overall.planned,0)
    const extra = {action:'LogExtra',id:crypto.randomUUID(),date:'2026-03-06',
      departmentId:plan.departments[0]!.id,minutes:45} as const
    await assert.rejects(recordExtraSession(db,active,now,{...extra,departmentId:crypto.randomUUID()}),InvalidExtraSession)
    await recordExtraSession(db,active,now,extra)
    await recordExtraSession(db,active,now,extra)
    await assert.rejects(recordExtraSession(db,active,now,{...extra,minutes:10}),ExtraSessionConflict)
    const extraRow = {id:extra.id,date:extra.date,department:'Art',minutes:45}
    const emptyAgenda = await getAgenda(db,active,now)
    assert.deepEqual(emptyAgenda.sessions,[])
    assert.deepEqual(emptyAgenda.extraSessions,[extraRow])
    assert.deepEqual(await review(),{...empty,extraSessions:[extraRow]})
    await assert.rejects(db.query('DELETE FROM extra_sessions'),/append-only/)
    await assert.rejects(db.query(`
      INSERT INTO extra_sessions(id,constitution_id,department_id,local_date,actual_minutes,recorded_at)
      VALUES (gen_random_uuid(),$1,$2,'2026-03-05',45,$3)
    `,[active!.id,extra.departmentId,now]),/recording date/)
    now = new Date('2026-03-08T12:00Z') // Sunday, Saturday's session already missed
    await review()
    const {sessions} = await getAgenda(db,active,now)
    for (const {id} of sessions.slice(0,6)) {
      await recordOutcome(db,active,now,{id,revision:0,action:'Completed',actual:10})
    }
    await recordOutcome(db,active,now,{id:sessions[6]!.id,revision:0,action:'Partial',actual:5})
    await recordOutcome(db,active,now,{id:sessions[7]!.id,revision:0,action:'Excused',reason:'private text',confirmed:true})
    const current = await review()
    assert.deepEqual(current.cycles,[
      {start:'2026-03-07',first:'2026-03-07',end:'2026-03-13',provisional:true},
      {start:'2026-02-28',first:'2026-03-06',end:'2026-03-06',provisional:false}
    ])
    assert.deepEqual(current.selected,current.cycles[0])
    assert.deepEqual(current.overall,{planned:10,completed:6,partial:1,missed:1,excused:1,pending:1,denominator:8,percent:75})
    assert.deepEqual(current.departments.map(d=>d.percent),[100,0,null])
    assert(!JSON.stringify(current).includes('private text'))
    assert.deepEqual(current.extraSessions,[])
    assert.deepEqual((await review('2026-02-28')).extraSessions,[extraRow])
    const sunday = {...extra,id:crypto.randomUUID(),date:'2026-03-08',minutes:17}
    await recordExtraSession(db,active,now,sunday)
    const sundayRow = {id:sunday.id,date:sunday.date,department:'Art',minutes:17}
    assert.deepEqual(await review(),{...current,extraSessions:[sundayRow]})
    await assert.rejects(review('2026-03-06'),InvalidCycle)
    await assert.rejects(review('2026-03-14'),InvalidCycle)
    now = new Date('2026-03-08T20:30Z') // local Monday midnight
    await assert.rejects(recordExtraSession(db,active,now,{...sunday,id:crypto.randomUUID()}),ExtraSessionConflict)
    assert.deepEqual((await getAgenda(db,active,now)).extraSessions,[])
    const expired = await review()
    assert.deepEqual(expired.overall,{...current.overall,missed:2,pending:0,denominator:9,percent:67})
    await planningTransaction(db,{action:'clone',revision:2},clock)
    plan.departments[0]!.name='Music'
    await planningTransaction(db,{plan,revision:3},clock)
    await planningTransaction(db,{...commit,first:'2026-03-14',revision:4},clock)
    now = new Date('2026-03-14T12:00Z')
    assert.equal((await review()).departments[0]!.name,'Music')
    const settled = await review('2026-03-07')
    assert.deepEqual(settled.extraSessions,[sundayRow])
    assert.equal(settled.departments[0]!.name,'Art')
    assert.equal(settled.selected!.provisional,false)
    assert.equal(settled.overall.planned,11) // Thursday's missed obligation
    assert.deepEqual(await review('2026-03-07'),settled)
    const {active:next} = await planningTransaction(db,undefined,clock)
    await correctOutcome(db,next,now,'2026-03-08',{id:sessions[8]!.id,revision:1,
      action:'Completed',actual:12,reason:'private correction'})
    const revised = await review('2026-03-07')
    assert.equal(revised.overall.percent,70)
    assert.equal(revised.overall.completed,7)
    assert(!JSON.stringify(revised).includes('private correction'))
    assert.equal((await db.query('SELECT * FROM outcome_events WHERE session_id=$1',[sessions[8]!.id])).rowCount,2)
  } finally {
    await db.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE')
    db.release()
    await pool.end()
  }
})
