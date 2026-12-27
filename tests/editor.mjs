import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width:390, height:844 } })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  // Keep synthetic browser interactions out of the owner's database.
  let state = {agenda:{date:null,sessions:[],extraSessions:[]},revision:0,plan:null,active:null,queued:null,now:'2026-03-03T08:00:00Z'}
  await page.route('**/api/draft', async route => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON()
      if (body.revision !== state.revision) return route.fulfill({status:409,json:{statusMessage:'Draft changed'}})
      state.revision++
      if (body.action === 'commit') {
        const version = {id:crypto.randomUUID(),snapshot:state.plan,first:body.first}
        state[body.first==='2026-03-03'?'active':'queued'] = version
        state.plan = null
      } else if (body.action === 'withdraw') {
        state.plan = state.queued.snapshot
        state.queued = null
      } else if (body.action === 'clone') state.plan = structuredClone(state.active.snapshot)
      else state.plan = body.plan
    }
    await route.fulfill({json:state})
  })
  const click = name => page.getByRole('button',{name}).click()
  const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await page.goto('http://127.0.0.1:3210')
  await page.getByText('Set your week').waitFor()
  await fits()
  await page.getByLabel('Time zone').selectOption('Asia/Tehran')
  await click(/Confirm and create/)
  await click(/Add department/)
  await page.getByLabel('Name',{exact:true}).fill('Music')
  await click('Save')
  await click(/Add obligation/)
  await page.getByLabel('Name',{exact:true}).fill('Practice')
  await click('Save')
  await page.getByText('Select at least one weekday.').waitFor()
  await page.getByLabel('Sat',{exact:true}).check()
  await click('Save')
  await page.getByText('30 min · Sat').waitFor()
  await fits()
  await page.getByText('First cycle',{exact:true}).waitFor()
  await page.getByText('Full recurring week').waitFor()
  assert.equal(await page.locator('section b').allTextContents().then(a=>a.join('/')), '0 sessions · 0 min/1 session · 30 min')
  await page.reload()
  await page.getByText('30 min · Sat').waitFor()
  await page.setViewportSize({width:1280,height:800})
  await click(/^Edit$/)
  await page.getByLabel('Minutes per session').fill('45')
  await click('Save')
  await page.getByText('45 min · Sat').waitFor()
  await fits()
  await click(/Add obligation/)
  await page.getByLabel('Name',{exact:true}).fill('Second')
  await page.getByLabel('Minutes per session').fill('1396')
  await page.getByLabel('Sat',{exact:true}).check()
  await click('Save')
  await page.getByText('2 sessions · 1441 min',{exact:true}).first().waitFor()
  assert(await page.getByRole('button',{name:/Commit for/}).isDisabled())
  page.once('dialog',d=>d.accept())
  await page.getByRole('button',{name:'Remove',exact:true}).last().click()
  await page.getByText('1 session · 45 min',{exact:true}).first().waitFor()
  page.once('dialog',d=>d.dismiss())
  await click('Commit for 2026-03-03')
  assert.equal(state.active,null)
  page.on('dialog',d=>d.accept())
  await page.getByLabel('Activation date').selectOption({index:1})
  await click('Commit for 2026-03-07')
  await page.getByText('Queued · from 2026-03-07').waitFor()
  assert.equal(await page.getByText('Edit settings').count(),0)
  await click('Withdraw commitment')
  await page.getByText('Edit settings').waitFor()
  await click('Commit for 2026-03-03')
  await page.getByText('Current cycle · 2026-03-03 – 2026-03-06').waitFor()
  await click('Create next draft')
  await page.getByText('Next draft',{exact:true}).waitFor()
  await page.getByText('Commit for 2026-03-07').waitFor()
  assert.equal(await page.getByText('Edit settings').count(),0)
  await click('Rename')
  await page.getByLabel('Name',{exact:true}).fill('Stale edit')
  state.revision++
  state.plan.departments[0].name = 'Newer edit'
  await click('Save')
  await page.getByText(/Your request was rejected/).waitFor()
  await page.getByText('Newer edit').waitFor()
  await page.getByText('Music',{exact:true}).waitFor()
  state.now = '2026-03-06T20:30:00Z'
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await page.getByText('Current cycle · 2026-03-07 – 2026-03-13').waitFor()
  await page.getByText('Commit for 2026-03-14').waitFor()
  state.agenda = {date:'2026-03-07',sessions:[],extraSessions:[]}
  await page.setViewportSize({width:390,height:844})
  await page.getByRole('link',{name:'Today'}).click()
  await page.getByText('No obligations scheduled for today.').waitFor()
  await page.getByText('0 min pending',{exact:true}).waitFor()
  const counts = page.locator('.metrics li')
  assert.equal(await counts.count(),6)
  assert((await counts.allTextContents()).every(text=>text.trim().endsWith('0')))
  await fits()
  assert.deepEqual(errors,[])
  console.log('Editor smoke test passed at 390 and 1280 px')
} finally {
  await browser.close()
}
