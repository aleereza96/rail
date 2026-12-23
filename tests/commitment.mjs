// Exercise a production build on loopback, with no browser API mocks.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { randomInt, randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import pg from 'pg'
import { chromium } from 'playwright-core'

const schema = 'browser_' + randomUUID().replaceAll('-', '')
const port = String(randomInt(36000, 46000))
const base = 'http://127.0.0.1:' + port
const db = new pg.Client({
  host:'127.0.0.1', port:55432, user:'rail', database:'rail',
  password:readFileSync('.local/password','utf8')
})
await db.connect()
let server, browser
try {
  await db.query('CREATE SCHEMA '+schema)
  await db.query('SET search_path TO '+schema)
  await db.query(readFileSync('scripts/schema.sql','utf8'))
  const marker = randomInt(10000000,20000000)
  await db.query('UPDATE planning SET revision=$1',[marker])
  server = spawn(process.execPath,['.output/server/index.mjs'],{
    stdio:'inherit',
    env:{...process.env,NITRO_HOST:'127.0.0.1',NITRO_PORT:port,PGOPTIONS:'-c search_path='+schema}
  })
  for (let i=0;i<100;i++) {
    assert.equal(server.exitCode,null)
    if (await fetch(base).catch(()=>null)) break
    await wait(100)
  }
  const api = base+'/api/draft'
  const initial = await fetch(api)
  assert.equal(initial.status,200)
  assert.equal((await initial.json()).revision,marker,'Refusing to write outside isolated test schema')
  browser = await chromium.launch({channel:'chrome'})
  const page = await browser.newPage({viewport:{width:390,height:844}})
  page.setDefaultTimeout(6000)
  const click = name => page.getByRole('button',{name}).click()
  await page.goto(base)
  const review = () => page.getByRole('link',{name:'Review'}).click()
  await review()
  await click('Open Constitution')
  await page.getByRole('link',{name:'Today'}).click()
  await click('Open Constitution')
  await page.getByLabel('Time zone').selectOption('UTC')
  await click(/Confirm and create/)
  await click(/Add department/)
  await page.getByLabel('Name',{exact:true}).fill('Music')
  await click('Save')
  await click(/Add obligation/)
  await page.getByLabel('Name',{exact:true}).fill('Practice')
  for (const day of ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'])
    await page.getByLabel(day,{exact:true}).check()
  await click('Save')
  await page.getByText('Full recurring week').waitFor()
  const draftId = async () => (await db.query('SELECT draft_id FROM planning')).rows[0].draft_id
  const initialId = await draftId()
  assert.ok(initialId)
  page.once('dialog',dialog=>dialog.dismiss())
  await click(/Commit for/)
  assert.equal((await db.query('SELECT id FROM constitutions')).rowCount,0)
  page.on('dialog',dialog=>dialog.accept())
  await click(/Commit for/)
  await page.getByRole('button',{name:'Create next draft'}).waitFor()
  await page.reload()
  await click('Create next draft')
  await page.getByText('Next draft',{exact:true}).waitFor()
  const response = await fetch(api)
  const state = await response.json()
  assert.equal(state.active.id,initialId)
  const clonedId = await draftId()
  assert.ok(clonedId && clonedId !== initialId)
  const mutation = await fetch(api,{
    method:'PUT',headers:{origin:base,'content-type':'application/json'},
    body:JSON.stringify({revision:state.revision,action:'editSession',minutes:12})
  })
  assert.equal(mutation.status,422)
  assert.match(await mutation.text(),/read-only/)
  await click(/Commit for/)
  await click('Withdraw commitment')
  await page.getByText('Next draft',{exact:true}).waitFor()
  const withdrawnDraft = await draftId()
  assert.ok(withdrawnDraft && withdrawnDraft!==clonedId && withdrawnDraft!==initialId)
  assert.equal((await db.query('SELECT id FROM constitutions WHERE withdrawn_at IS NOT NULL')).rows[0].id,clonedId)
  assert.deepEqual((await db.query('SELECT status FROM constitutions ORDER BY status')).rows,
    [{status:'active'},{status:'withdrawn'}])
  assert.deepEqual((await db.query('SELECT planned_minutes FROM sessions')).rows,[{planned_minutes:30}])
  await page.getByRole('link',{name:'Today'}).click()
  await page.getByText('30 min pending',{exact:true}).waitFor()
  const undo = async () => {
    await click('Undo Practice')
    await page.getByLabel('Reason').fill('Wrong row')
    await click('Confirm undo')
    await page.getByText('30 min pending',{exact:true}).waitFor()
  }
  await click('Complete Practice')
  await click('Save outcome')
  await page.getByText('Completed 1').waitFor()
  await page.reload()
  await undo()
  await click('Partial Practice')
  await page.getByLabel('Actual minutes').fill('15')
  await click('Save outcome')
  await page.getByText('Partial 1').waitFor()
  await undo()
  await click('Excuse Practice')
  await page.getByLabel('Reason').fill('Travel')
  await click('Confirm excuse')
  await page.getByText('Excused 1').waitFor()
  await undo()
  assert.deepEqual((await db.query('SELECT action FROM outcome_events ORDER BY revision')).rows.map(r=>r.action),
    ['Completed','Undo','Partial','Undo','Excused','Undo'])
  await click('Complete Practice')
  await click('Save outcome')
  await page.getByText('Completed 1').waitFor()
  await page.getByText('Session history',{exact:true}).click()
  await click('Correct Practice')
  const modal = page.getByRole('dialog')
  await modal.getByLabel('Corrected outcome').selectOption('Partial')
  await modal.getByLabel('Actual minutes').fill('12')
  await modal.getByLabel('Correction reason').fill('Recorded the wrong duration')
  await click('Save correction')
  await page.getByText('Partial 1',{exact:true}).waitFor()
  await page.reload()
  await page.getByText('Partial 1',{exact:true}).waitFor()
  assert.equal((await db.query('SELECT count(*)::int AS n FROM outcome_events')).rows[0].n,8)
  const history = await (await fetch(base+'/api/history')).json()
  const [session] = history.sessions
  assert.equal(session.history.at(-1).correctionReason,'Recorded the wrong duration')
  const retry = await fetch(base+'/api/history',{
    method:'POST', headers:{origin:base,'content-type':'application/json'},
    body:JSON.stringify({id:session.id, revision:7, action:'Partial',actual:20,reason:'Stale revision'})
  })
  assert.equal(retry.status,409)
  assert.equal((await db.query('SELECT actual_minutes FROM session_state')).rows[0].actual_minutes,12)
  await review()
  const overall = page.locator('article').filter({has:page.getByRole('heading',{name:'Overall',exact:true})})
  await overall.getByText('0 / 1 = 0%').waitFor()
  await page.getByText('Provisional',{exact:true}).waitFor()
  await page.getByText('Session history',{exact:true}).click()
  await click('Correct Practice')
  await modal.getByLabel('Corrected outcome').selectOption('Completed')
  await modal.getByLabel('Actual minutes').fill('35')
  await modal.getByLabel('Correction reason').fill('Confirmed duration')
  await click('Save correction')
  await overall.getByText('1 / 1 = 100%').waitFor()
  const music = page.locator('article').filter({has:page.getByRole('heading',{name:'Music',exact:true})})
  await music.getByText('1 / 1 = 100%').waitFor()
  await page.reload()
  await overall.getByText('1 / 1 = 100%').waitFor()
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.getByRole('link',{name:'Constitution'}).click()
  await click('Rename')
  await page.getByLabel('Name',{exact:true}).fill('Concert preparation')
  await click('Save')
  await page.getByText('Concert preparation',{exact:true}).waitFor()
  await click(/Commit for/)
  await page.getByRole('button',{name:'Withdraw commitment'}).waitFor()
  await review()
  await music.getByText('1 / 1 = 100%').waitFor()
  assert.equal(await page.getByText('Concert preparation').count(),0)
  console.log('Passed: Review, corrected adherence, reload and next-cycle revision')
  console.log('Passed: agenda, completion, partial, excuse, undo and retained event history')
  console.log('Passed: real browser → Nitro → PostgreSQL commitment, reload, protection, clone, queue and withdrawal')
} finally {
  await browser?.close()
  if (server && server.exitCode===null) {
    const stopped = once(server,'exit')
    server.kill()
    await stopped
  }
  await db.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE')
  await db.end()
}
