// Production UI with local accounting fixtures; no live financial records are used.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startFixtureServer, fixture } from './mobile-fixture.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const output = path.join(root, '.qa/accounting')
await mkdir(output, { recursive: true })
const server = await startFixtureServer()
const origin = `http://127.0.0.1:${server.address().port}`
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Colombo' })
  const page = await context.newPage(), errors = []
  page.on('pageerror', error => errors.push(error.message))
  fixture.connected = false
  await page.goto(origin + '/esafe-report/mobile')
  await page.getByRole('heading', { name: 'Accounting dashboard' }).waitFor()
  await page.locator('.m-profit-panel').getByText('LKR 85,395', { exact: true }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.getByRole('button', { name: 'Home', exact: true }).getAttribute('aria-current'), 'page')
  assert.equal(await page.locator('.m-inventory-value strong').textContent(), 'LKR 1,248,500')
  await page.screenshot({ path: path.join(output, 'home.png'), fullPage: true })
  await page.screenshot({ path: path.join(output, 'home-viewport.png') })
  await page.getByRole('button', { name: 'Month', exact: true }).click()
  await page.locator('.m-profit-panel').waitFor()
  assert.ok(fixture.requests.some(r => r.method.endsWith('mobile_accounting.get_summary') && r.data.from_date.endsWith('-01')))
  await page.getByRole('button', { name: 'Custom', exact: true }).click()
  await page.getByLabel('Start date', { exact: true }).fill('2026-10-01')
  await page.getByLabel('End date', { exact: true }).fill('2026-10-31')
  await page.getByRole('button', { name: 'Apply dates' }).click()
  await page.locator('.m-profit-panel').waitFor()
  assert.ok(fixture.requests.some(r => r.method.endsWith('mobile_accounting.get_summary') && r.data.from_date === '2026-10-01' && r.data.to_date === '2026-10-31'))
  assert.equal(await page.locator('.m-inventory-value strong').textContent(), 'LKR 1,248,500')
  await page.getByRole('combobox', { name: 'Company' }).selectOption('Esafe US')
  await page.locator('.m-profit-panel').getByText('USD 85,395', { exact: true }).waitFor()
  const downloadEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export summary' }).click()
  const download = await downloadEvent
  const csv = await readFile(await download.path(), 'utf8')
  assert.ok(csv.includes('Esafe US') && csv.includes('USD') && csv.includes('2026-10-31') && csv.includes('Current stock valuation'))
  fixture.accountingMode = 'loss'
  await page.getByRole('button', { name: 'Refresh accounting' }).click()
  await page.getByRole('heading', { name: 'Net loss', exact: true }).waitFor()
  assert.ok((await page.locator('.m-profit-panel').textContent()).includes('-16,140'))
  fixture.accountingMode = 'restricted'
  await page.getByRole('button', { name: 'Refresh accounting' }).click()
  await page.getByText('Unavailable with your current permissions.', { exact: true }).first().waitFor()
  assert.equal(await page.locator('.m-profit-panel .m-sales-value').textContent(), '—')
  assert.equal(await page.locator('.m-inventory-value strong').textContent(), 'USD 1,248,500')
  fixture.accountingMode = 'ready'
  fixture.connected = true
  await page.getByRole('button', { name: 'Sales overview', exact: true }).click()
  await page.getByRole('heading', { name: 'Sales overview', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Refresh sales' }).click()
  await page.getByText('LKR 284,650', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Home', exact: true }).click()
  await page.locator('.m-profit-panel').waitFor()
  fixture.denied = true
  await page.getByRole('button', { name: 'Refresh accounting' }).click()
  await page.getByRole('alert').filter({ hasText: 'session or permissions' }).waitFor()
  assert.equal(await page.locator('.m-profit-panel').count(), 0)
  fixture.denied = false
  await page.getByRole('button', { name: 'Try again', exact: true }).click()
  await page.locator('.m-profit-panel').waitFor()
  await context.setOffline(true)
  await page.getByRole('alert').filter({ hasText: 'Connect to the internet' }).waitFor()
  assert.equal(await page.locator('.m-profit-panel').count(), 0)
  await context.setOffline(false)
  await page.locator('.m-profit-panel').waitFor()
  await page.setViewportSize({ width: 320, height: 740 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.screenshot({ path: path.join(output, 'home-320.png'), fullPage: true })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Appearance Light' }).click()
  await page.getByRole('button', { name: 'Language English' }).click()
  await page.getByRole('button', { name: 'الرئيسية', exact: true }).click()
  await page.getByRole('heading', { name: 'لوحة المحاسبة' }).waitFor()
  await page.locator('.m-profit-panel').waitFor()
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl')
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.screenshot({ path: path.join(output, 'home-arabic-dark.png'), fullPage: true })
  const empty = await browser.newPage()
  fixture.accountingMode = 'empty'
  await empty.goto(origin + '/esafe-report/mobile')
  await empty.getByRole('heading', { name: 'No companies available' }).waitFor()
  assert.equal(await empty.locator('.m-profit-panel').count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS: accounting home without POS setup, date/company filters, CSV, losses, permission revocation, offline recovery, 320px, Arabic/dark, and empty companies.')
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
}
