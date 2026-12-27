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
const api = base+'/api/draft'
const excuseNote = 'excuse-' + randomUUID()
const correctionNote = 'correction-' + randomUUID()
let logs = ''
async function stopServer() {
  if (server && server.exitCode===null && server.signalCode===null) {
    const stopped = once(server,'close')
    server.kill()
    await stopped
  }
}
async function startServer(expectedRevision) {
  server = spawn(process.execPath,['.output/server/index.mjs'],{
    stdio:['ignore','pipe','pipe'],
    env:{...process.env,NITRO_HOST:'127.0.0.1',NITRO_PORT:port,PGOPTIONS:'-c search_path='+schema}
  })
  for (const channel of [server.stdout,server.stderr]) {
    channel.setEncoding('utf8')
    channel.on('data',text=>{ logs += text })
  }
  for (let i=0;i<100;i++) {
    assert.equal(server.exitCode,null)
    if (await fetch(base).catch(()=>null)) break
    await wait(100)
  }
  const initial = await fetch(api)
  assert.equal(initial.status,200)
  assert.equal((await initial.json()).revision,expectedRevision,'Refusing to write outside isolated test schema')
}
try {
  await db.query('CREATE SCHEMA '+schema)
  await db.query('SET search_path TO '+schema)
  await db.query(readFileSync('scripts/schema.sql','utf8'))
  const marker = randomInt(10000000,20000000)
  await db.query('UPDATE planning SET revision=$1',[marker])
  await startServer(marker)
  browser = await chromium.launch({channel:'chrome'})
  const page = await browser.newPage({viewport:{width:390,height:844}})
  page.setDefaultTimeout(6000)
  page.on('console',message=>{ logs += message.text() })
  const pageErrors = []
  page.on('pageerror',error=>pageErrors.push(error.message))
  const fits = async view => {
    for (const width of [320,390,1280]) {
      await page.setViewportSize({width,height:844})
      const overflow = await page.evaluate(() => {
        const elements = [document.documentElement,...document.querySelectorAll('dialog[open]')]
        return elements.some(el=>el.scrollWidth>el.clientWidth)
      })
      assert.equal(overflow,false,view+' overflows at '+width+'px')
    }
    await page.setViewportSize({width:390,height:844})
  }
  const click = name => page.getByRole('button',{name}).click()
  await page.goto(base)
  const review = () => page.getByRole('link',{name:'Review'}).click()
  await review()
  await click('Open Constitution')
  await page.getByRole('link',{name:'Today'}).click()
  await click('Open Constitution')
  await page.getByLabel('Time zone').selectOption('UTC')
  await click(/Confirm and create/)
  const add = page.getByRole('button',{name:/Add department/})
  await add.waitFor()
  await add.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').waitFor()
  await fits('Department editor')
  await page.keyboard.press('Escape')
  assert(await add.evaluate(button=>document.activeElement===button))
  await page.keyboard.press('Enter')
  const nameField = page.getByLabel('Name',{exact:true})
  await nameField.waitFor()
  await page.keyboard.press('Enter')
  assert(await nameField.evaluate(input=>input.validity.valueMissing))
  await page.keyboard.type('Music')
  await page.keyboard.press('Enter')
  await click(/Add obligation/)
  await page.getByLabel('Name',{exact:true}).fill('Practice')
  for (const day of ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'])
    await page.getByLabel(day,{exact:true}).check()
  await click('Save')
  await page.getByText('Full recurring week').waitFor()
  await fits('Constitution preview')
  const draftId = async () => (await db.query('SELECT draft_id FROM planning')).rows[0].draft_id
  const initialId = await draftId()
  assert.ok(initialId)
  page.once('dialog',dialog=>dialog.dismiss())
  await click(/Commit for/)
  assert.equal((await db.query('SELECT id FROM constitutions')).rowCount,0)
  page.on('dialog',dialog=>dialog.accept())
  // Simulate persistence failures inside the disposable schema, keeping the
  // browser, API, transaction and refresh path identical to normal operation.
  await db.query(`CREATE FUNCTION fail_write() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Simulated test failure'; END;
  $$`)
  await db.query('CREATE TRIGGER fail_commit BEFORE INSERT ON constitutions FOR EACH ROW EXECUTE FUNCTION fail_write()')
  await click(/Commit for/)
  await page.getByRole('alert').filter({hasText:/Save could not be confirmed/}).waitFor()
  assert.equal((await db.query('SELECT id FROM constitutions')).rowCount,0)
  assert.equal(await draftId(),initialId)
  assert.equal(await page.getByRole('button',{name:'Create next draft'}).count(),0)
  await db.query('DROP TRIGGER fail_commit ON constitutions')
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
  await fits('Today')
  await click('Log extra session')
  const extraForm = page.getByRole('dialog',{name:'Log extra session'})
  await extraForm.getByLabel('Department').selectOption({label:'Music'})
  await extraForm.getByLabel('Minutes worked').fill('25')
  await fits('Extra session form')
  await click('Save extra session')
  await page.getByRole('list',{name:'Extra sessions logged today'}).getByText('25 min',{exact:true}).waitFor()
  await page.getByText('30 min pending',{exact:true}).waitFor()
  await page.getByText('Planned 1',{exact:true}).waitFor()
  await db.query('CREATE TRIGGER fail_record BEFORE INSERT ON outcome_events FOR EACH ROW EXECUTE FUNCTION fail_write()')
  await page.getByRole('button',{name:'Complete Practice',disabled:false}).press('Enter')
  await page.getByLabel('Actual minutes').waitFor()
  await fits('Record outcome')
  await page.keyboard.press('Enter')
  await page.getByRole('alert').filter({hasText:/Could not confirm the outcome/}).waitFor()
  await page.getByText('30 min pending',{exact:true}).waitFor()
  await page.getByText('Completed 0',{exact:true}).waitFor()
  assert.equal((await db.query('SELECT session_id FROM outcome_events')).rowCount,0)
  await db.query('DROP TRIGGER fail_record ON outcome_events')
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
  await page.getByLabel('Reason').fill(excuseNote)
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
  await fits('Correction form')
  await modal.getByLabel('Corrected outcome').selectOption('Partial')
  await modal.getByLabel('Actual minutes').fill('12')
  await modal.getByLabel('Correction reason').fill(correctionNote)
  await click('Save correction')
  await page.getByText('Partial 1',{exact:true}).waitFor()
  await page.reload()
  await page.getByText('Partial 1',{exact:true}).waitFor()
  assert.equal((await db.query('SELECT count(*)::int AS n FROM outcome_events')).rows[0].n,8)
  const history = await (await fetch(base+'/api/history')).json()
  const [session] = history.sessions
  assert.equal(session.history.at(-1).correctionReason,correctionNote)
  const retry = await fetch(base+'/api/history',{
    method:'POST', headers:{origin:base,'content-type':'application/json'},
    body:JSON.stringify({id:session.id, revision:7, action:'Partial',actual:20,reason:'Stale revision'})
  })
  assert.equal(retry.status,409)
  assert.equal((await db.query('SELECT actual_minutes FROM session_state')).rows[0].actual_minutes,12)
  await review()
  const overall = page.locator('article').filter({has:page.getByRole('heading',{name:'Overall',exact:true})})
  await overall.getByText('0 / 1 = 0%').waitFor()
  await page.getByText('25 min total',{exact:true}).waitFor()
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
  await page.getByText('25 min total',{exact:true}).waitFor()
  await fits('Review')
  await page.locator('summary').press('Enter')
  await page.getByText('Exception reason · '+excuseNote,{exact:true}).waitFor()
  await fits('Review history')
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
  await stopServer()
  const lastRevision = (await db.query('SELECT revision FROM planning')).rows[0].revision
  await startServer(lastRevision)
  await page.reload()
  await music.getByText('1 / 1 = 100%').waitFor()
  const persisted = await (await fetch(base+'/api/history')).json()
  assert.equal(persisted.sessions[0].actual,35)
  assert.equal(persisted.sessions[0].history.length,9)
  assert.equal(persisted.sessions[0].history[4].reason,excuseNote)
  assert.equal(persisted.sessions[0].history[7].correctionReason,correctionNote)
  await page.getByRole('link',{name:'Constitution'}).press('Enter')
  await page.getByRole('button',{name:'Withdraw commitment'}).waitFor()
  await page.getByText('Concert preparation',{exact:true}).waitFor()
  await fits('Active and queued constitutions')
  await stopServer()
  assert.equal(logs.includes(excuseNote),false,'Exception note reached a server or browser log')
  assert.equal(logs.includes(correctionNote),false,'Correction reason reached a server or browser log')
  assert.deepEqual(pageErrors,[])
  console.log('Passed: narrow and desktop layout, keyboard forms, failed writes, server restart and log privacy')
  console.log('Passed: Review, corrected adherence, reload and next-cycle revision')
  console.log('Passed: agenda, completion, partial, excuse, undo and retained event history')
  console.log('Passed: real browser → Nitro → PostgreSQL commitment, reload, protection, clone, queue and withdrawal')
} finally {
  await browser?.close()
  await stopServer()
  await db.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE')
  await db.end()
}
