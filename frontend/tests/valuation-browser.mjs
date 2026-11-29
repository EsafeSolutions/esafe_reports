// Focused valuation UI checks against the production build and isolated fixtures.
import assert from 'node:assert/strict'
import { mkdir, copyFile, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startFixtureServer, fixture } from './mobile-fixture.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const output = path.join(root, '.qa/valuation')
await mkdir(output, { recursive: true })
const server = await startFixtureServer()
const origin = `http://127.0.0.1:${server.address().port}`
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 510, height: 908 }, timezoneId: 'Asia/Colombo' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin + '/esafe-report/mobile?tab=products')
  const tea = () => page.getByRole('button', { name: /Tea 100g/ })
  await tea().getByText('LKR 780', { exact: true }).waitFor()
  await page.getByRole('button', { name: /Basmati rice 1kg/ }).getByText('LKR 400–420', { exact: true }).waitFor()
  await page.getByRole('button', { name: /Milk powder 400g/ }).getByText('LKR 0', { exact: true }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(0, 0)
  await page.screenshot({ path: path.join(output, 'products.png') })
  await tea().click()
  await page.getByRole('dialog').waitFor()
  assert.equal(await page.locator('.m-detail-valuation > strong').innerText(), 'LKR 780')
  assert.equal(await page.locator('.m-warehouse-valuation strong').innerText(), 'LKR 780')
  await page.screenshot({ path: path.join(output, 'details.png') })
  await page.getByRole('button', { name: 'Close', exact: true }).click()

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export this page', exact: true }).click()
  const csv = await readFile(await (await downloadPromise).path(), 'utf8')
  assert.match(csv, /Valuation minimum/)
  assert.match(csv, /"LKR","780","780","Nos"/)
  assert.match(csv, /"LKR","400","420","Nos"/)

  fixture.valuationDenied = true
  await page.getByRole('button', { name: 'Refresh products', exact: true }).click()
  await tea().locator('.m-product-valuation strong').getByText('—', { exact: true }).waitFor()
  assert.match(await tea().innerText(), /24 Nos/)
  assert.match(await tea().innerText(), /LKR 1,250/)
  assert.equal(await page.locator('.m-product-valuation').filter({ hasText: 'LKR' }).count(), 0)
  fixture.valuationDenied = false
  await page.getByRole('button', { name: 'Refresh products', exact: true }).click()
  await tea().getByText('LKR 780', { exact: true }).waitFor()

  await page.getByRole('button', { name: 'Inventory', exact: true }).click()
  await tea().getByText('LKR 780', { exact: true }).waitFor()
  await page.getByLabel('Warehouse', { exact: true }).selectOption('Showroom')
  await tea().getByText('LKR 820', { exact: true }).waitFor()
  assert.match(await tea().innerText(), /0 Nos/)
  await page.getByLabel('Warehouse', { exact: true }).selectOption('')
  await tea().getByText('LKR 780', { exact: true }).waitFor()
  await page.mouse.move(0, 0)
  await page.screenshot({ path: path.join(output, 'inventory.png') })

  for (const viewport of [{ width: 320, height: 740 }, { width: 390, height: 844 }, { width: 510, height: 908 }, { width: 1440, height: 1000 }]) {
    await page.setViewportSize(viewport)
    for (const name of ['Products', 'Inventory']) {
      await page.getByRole('button', { name, exact: true }).click()
      await tea().getByText('LKR 780', { exact: true }).waitFor()
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Appearance Light' }).click()
  await page.getByRole('button', { name: 'Language English' }).click()
  await page.getByRole('button', { name: 'المنتجات', exact: true }).click()
  await tea().getByText('LKR 780', { exact: true }).waitFor()
  await page.getByText('معدل التقييم', { exact: true }).first().waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  assert.deepEqual(errors, [])
  for (const name of ['products', 'details', 'inventory']) await copyFile(path.join(output, `${name}.png`), path.join(root, 'docs/design', `item-valuation-${name}.png`))
  console.log('PASS: recorded valuation, zero/range, warehouse detail/filter, denied costs with readable stock, numeric CSV, Arabic/dark, 320/390/510/1440px; no live ERP data.')
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
}
