// Built UI; deterministic records and socket signals, no production access.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startFixtureServer, fixture } from './mobile-fixture.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const output = path.join(root, '.qa/live-sales')
await mkdir(output, { recursive: true })
const server = await startFixtureServer()
const origin = `http://127.0.0.1:${server.address().port}`
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Colombo' })
  const page = await context.newPage(), errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin + '/esafe-report/mobile?tab=sales')
  await page.locator('.m-live-total').getByText('LKR 284,650', { exact: true }).waitFor()
  const yesterdayResponse = page.waitForResponse(r => r.url().includes('mobile_sales.get_summary') && r.url().includes('from_date='))
  await page.getByRole('button', { name: 'Yesterday', exact: true }).click()
  const yesterdayRequest = await yesterdayResponse
  assert.equal(yesterdayRequest.status(), 200)
  const range = await page.evaluate(() => {
    const day = new Date(); day.setDate(day.getDate() - 1)
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
  })
  assert.ok(fixture.requests.some(r => r.method.endsWith('mobile_sales.get_summary') && r.data.from_date === range && r.data.to_date === range))
  assert.equal(await page.getByRole('button', { name: 'Yesterday', exact: true }).getAttribute('aria-pressed'), 'true')
  await page.getByRole('button', { name: 'Today', exact: true }).click()
  await page.getByRole('button', { name: 'Card LKR 99,627.5', exact: true }).click()
  await page.locator('.m-payment-detail').getByText('Visa Card', { exact: true }).waitFor()
  assert.equal(await page.locator('.m-payment-detail > div').count(), 1)
  await page.getByRole('button', { name: 'Card LKR 99,627.5', exact: true }).click()
  assert.equal(await page.locator('.m-payment-detail > div').count(), 4)
  await page.getByRole('button', { name: 'All outlets', exact: true }).click()
  await page.getByRole('button', { name: 'SHOWROOM · Esafe', exact: true }).click()
  await page.locator('.m-live-total').getByText('LKR 142,325', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'SHOWROOM · Esafe', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'All outlets', exact: true }).click()
  await page.locator('.m-live-total').getByText('LKR 284,650', { exact: true }).waitFor()

  // ERP invalidation works even when the saved dashboard has no ERP widgets.
  fixture.liveSalesAmount = 300000
  await page.evaluate(() => window.__lumen_socket.onevent({ data: ['lumen_reports:invalidate', { doctype: 'Sales Invoice', dashboards: [] }] }))
  await page.locator('.m-live-total').getByText('LKR 300,000', { exact: true }).waitFor()
  await page.locator('.m-live-shift').getByText('Open · 78 invoices', { exact: true }).waitFor()
  fixture.shiftStatus = 'Closed'
  await page.evaluate(() => window.__lumen_socket.onevent({ data: ['lumen_reports:invalidate', { doctype: 'POS Register Session', dashboards: [] }] }))
  await page.locator('.m-live-shift').getByText('Closed · 78 invoices', { exact: true }).waitFor()
  await page.locator('.m-live-total').getByText('LKR 300,000', { exact: true }).waitFor()
  await page.evaluate(() => { window.EsafeNative = { shareCsv: (filename, content) => { window.capturedShare = { filename, content } } } })
  await page.getByRole('button', { name: 'Export shifts', exact: true }).click()
  assert.match((await page.evaluate(() => window.capturedShare)).content, /REG-0012/)

  fixture.paymentsDenied = true
  await page.getByRole('button', { name: 'Refresh sales', exact: true }).click()
  await page.getByText('Payment totals are unavailable with your current permissions.', { exact: true }).waitFor()
  assert.equal(await page.locator('.m-payment-cards button').first().innerText(), 'Cash\n—')
  fixture.paymentsDenied = false
  fixture.shiftStatus = 'Open'
  await page.getByRole('button', { name: 'Refresh sales', exact: true }).click()
  await page.getByRole('button', { name: 'Cash LKR 142,325', exact: true }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Overflow at ${width}`)
    await page.screenshot({ path: path.join(output, `sales-${width}.png`), fullPage: true })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Appearance Light' }).click()
  await page.getByRole('button', { name: 'Language English' }).click()
  await page.getByRole('button', { name: 'المبيعات', exact: true }).click()
  await page.locator('.m-live-total strong').waitFor()
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.screenshot({ path: path.join(output, 'sales-arabic-dark.png'), fullPage: true })
  await context.setOffline(true)
  await page.locator('.m-live-sales .m-error').waitFor()
  assert.equal(await page.locator('.m-live-total').count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS: Yesterday, payments, outlets, live ERP and shift invalidation, no close duplication, export, denied payments, offline clearing, 320/390/1440px and Arabic/dark.')
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
}
