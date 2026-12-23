import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width:390, height:844 } })
  page.setDefaultTimeout(6000)
  page.on('pageerror', err => console.error(err.message))
  // Keep synthetic browser interactions out of the owner's database.
  let state = {revision:0,plan:null}
  await page.route('**/api/draft', async route => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON()
      state = {revision:state.revision+1,plan:body.plan}
    }
    await route.fulfill({json:state})
  })
  const click = name => page.getByRole('button',{name}).click()
  const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
  await page.goto('http://127.0.0.1:3210')
  await page.getByText('Set your week').waitFor()
  await fits()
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
  await page.reload()
  await page.getByText('30 min · Sat').waitFor()
  await page.setViewportSize({width:1280,height:800})
  await click(/^Edit$/)
  await page.getByLabel('Minutes per session').fill('45')
  await click('Save')
  await page.getByText('45 min · Sat').waitFor()
  await fits()
  console.log('Editor smoke test passed at 390 and 1280 px')
} finally {
  await browser.close()
}
