import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { backup, restore, runTool, connect } from '../scripts/backup.mjs'

const source = 'rail_test_'+randomBytes(12).toString('hex')
const dir = mkdtempSync('.local/rehearsal-')
const owned = []
async function snapshot(database) {
  const db = await connect(database)
  try {
    return (await db.query(`
      SELECT (SELECT jsonb_agg(c ORDER BY id) FROM constitutions c) AS versions,
             (SELECT jsonb_agg(s ORDER BY id) FROM session_state s) AS sessions,
             (SELECT jsonb_agg(e ORDER BY session_id,revision) FROM outcome_events e) AS events
    `)).rows[0]
  } finally {
    await db.end()
  }
}

try {
  runTool(['createdb','-U','rail','-T','template0',source])
  owned.push(source)
  const db = await connect(source)
  try {
    await db.query(readFileSync('scripts/schema.sql','utf8'))
    const obligations = ['Run','Read','Music','Study','Rest','Practice'].map((name,index)=>({
      name,id:crypto.randomUUID(),minutes:30,weekdays:[index===5 ? 0 : 6]
    }))
    const plan = {zone:'UTC',start:6,departments:[{name:'Sample',id:crypto.randomUUID(),obligations}]}
    const {rows:[version]} = await db.query(`
      INSERT INTO constitutions(snapshot,effective_from,committed_at,status)
      VALUES ($1,'2026-03-07','2026-03-07T00:00Z','active') RETURNING id`,[plan])
    for (const item of obligations) {
      await db.query("INSERT INTO sessions(constitution_id,obligation_id,scheduled_date) VALUES ($1,$2,$3)",
        [version.id,item.id,item.weekdays[0]===0 ? '2026-03-08' : '2026-03-07'])
    }
    await db.query(`
      UPDATE planning SET generated_through='2026-03-08';
      INSERT INTO outcome_events(session_id,revision,action,actual_minutes,source,reason,recorded_at)
        SELECT id,1,'Completed',30,'User',NULL,(scheduled_date+time '11:00') AT TIME ZONE 'UTC' FROM sessions WHERE obligation_order IN (1,6);
      INSERT INTO outcome_events(session_id,revision,action,actual_minutes,source,reason,recorded_at)
        SELECT id,1,'Excused',0,'User','private fixture','2026-03-07T11:00Z' FROM sessions WHERE obligation_order=3;
      INSERT INTO outcome_events(session_id,revision,action,actual_minutes,source,reason,recorded_at)
        SELECT id,2,'Undo',NULL,'User','mistake','2026-03-08T12:00Z' FROM sessions WHERE obligation_order=6;
      INSERT INTO outcome_events(session_id,revision,action,actual_minutes,source,correction_reason,recorded_at)
        SELECT id,2,'Partial',15,'User','recount','2026-03-07T12:00Z' FROM sessions WHERE obligation_order=1;
      INSERT INTO outcome_events(session_id,revision,action,actual_minutes,source,recorded_at)
        SELECT id,1,'Missed',0,'System','2026-03-08T00:00Z' FROM sessions WHERE obligation_order IN (2,4,5);
      INSERT INTO outcome_events(session_id,revision,action,actual_minutes,source,correction_reason,recorded_at)
        SELECT id,2,'Completed',35,'User','late report','2026-03-08T12:00Z' FROM sessions WHERE obligation_order=4;
    `)
  } finally {
    await db.end()
  }
  const original = await snapshot(source)
  const filename = await backup(source,dir)
  const path = dir+'/backups/'+filename
  assert.equal(statSync(dir+'/backup.key').mode & 0o777,0o600)
  assert.equal(statSync(path).mode & 0o777,0o600)
  const ciphertext = readFileSync(path)
  assert(!ciphertext.includes('private fixture'))
  const restored = await restore(filename,dir)
  owned.push(restored)
  assert.notEqual(restored,source)
  const verified = await snapshot(restored)
  assert.deepEqual(verified,original)
  assert.deepEqual(verified.sessions.map(s=>s.outcome).sort(),['Completed','Excused','Missed','Missed','Partial','Pending'])
  assert.equal(verified.events.length,9)
  ciphertext[Math.floor(ciphertext.length/2)] ^= 1
  writeFileSync(path,ciphertext)
  await assert.rejects(restore(filename,dir),/authenticat/i)
  assert.deepEqual(await snapshot(source),original)
  assert.deepEqual(await snapshot(restored),original)
  console.log('AC-33 passed: six sessions, nine events, corrected records, encrypted restore and corrupt archive rejection.')
} finally {
  for (const name of owned) runTool(['dropdb','-U','rail',name])
  rmSync(dir,{recursive:true,force:true})
}
