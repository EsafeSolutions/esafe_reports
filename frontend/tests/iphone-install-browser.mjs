// Chromium emulates iOS detection/app-mode signals; actual Apple installation is manual.
import assert from 'node:assert/strict'
import { mkdir, copyFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startFixtureServer, fixture } from './mobile-fixture.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const output = path.join(root, '.qa/iphone-install')
await mkdir(output, { recursive: true })
const server = await startFixtureServer()
const origin = `http://127.0.0.1:${server.address().port}`
const safariUA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'
const chromeUA = safariUA.replace('Version/26.0', 'CriOS/140.0.0.0')
const businessRead = request => /lumen_reports\.(mobile\.|mobile_catalog\.|mobile_accounting\.|mobile_sales\.|api\.(get_dashboard|run_widget))/.test(request.method)
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  async function phone(userAgent, standalone = false, clipboardFailure = false) {
    const context = await browser.newContext({ userAgent, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    await context.addInitScript(({ standalone, clipboardFailure }) => {
      window.testStandalone = standalone
      Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => window.testStandalone })
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async value => {
        if (clipboardFailure) throw new Error('Denied for test')
        window.copiedAppLink = value
      } } })
    }, { standalone, clipboardFailure })
    return { context, page: await context.newPage() }
  }
  const errors = []
  const { page, context } = await phone(safariUA)
  page.on('pageerror', error => errors.push(error.message))
  fixture.requests.length = 0
  await page.goto(origin + '/esafe-report/mobile?tab=products')
  await page.getByRole('heading', { name: 'Open ESAFE as an app', exact: true }).waitFor()
  assert.equal(await page.locator('.m-bottom-nav').count(), 0)
  assert.equal(await page.locator('.m-product-row').count(), 0)
  assert.equal(fixture.requests.filter(businessRead).length, 0)
  await page.getByText('Turn on Open as Web App', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('App link', { exact: true }).evaluate(element => getComputedStyle(element).fontSize), '16px')
  assert.equal(await page.locator('.m-iphone-browser-note').count(), 0)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: path.join(output, 'safari.png'), fullPage: true })
  await page.getByRole('button', { name: 'Copy app link', exact: true }).click()
  assert.equal(await page.evaluate(() => window.copiedAppLink), origin + '/esafe-report/mobile')
  await page.getByRole('status').getByText('App link copied. Paste it into Safari to add ESAFE.').waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')))
  await page.getByRole('button', { name: 'Check app mode', exact: true }).click()
  await page.getByRole('heading', { name: 'Open ESAFE as an app', exact: true }).waitFor()
  assert.equal(fixture.requests.filter(businessRead).length, 0)
  for (const width of [320, 390, 510]) {
    await page.setViewportSize({ width, height: 844 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  }

  // A real standalone signal, not a remembered "installed" flag, unlocks the app.
  await page.evaluate(() => { window.testStandalone = true; window.dispatchEvent(new Event('pageshow')) })
  await page.getByRole('heading', { name: 'Products', exact: true }).waitFor()
  await page.getByRole('button', { name: /Tea 100g/ }).waitFor()
  assert.ok(fixture.requests.some(businessRead))
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByText('Esafe BLABS is installed', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Appearance Light' }).click()
  await page.getByRole('button', { name: 'Language English' }).click()
  await page.evaluate(() => { window.testStandalone = false; window.dispatchEvent(new Event('pageshow')) })
  await page.getByRole('heading', { name: 'افتح ESAFE كتطبيق', exact: true }).waitFor()
  assert.equal(await page.locator('.m-bottom-nav').count(), 0)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.screenshot({ path: path.join(output, 'arabic-dark.png'), fullPage: true })

  const { page: chrome, context: chromeContext } = await phone(chromeUA, false, true)
  chrome.on('pageerror', error => errors.push(error.message))
  await chrome.goto(origin + '/lumen/mobile?tab=sales')
  await chrome.locator('.m-iphone-browser-note').waitFor()
  await chrome.getByRole('button', { name: 'Copy app link', exact: true }).click()
  await chrome.getByText('Touch and hold the app link above to copy it, then open it in Safari.').waitFor()
  assert.equal(await chrome.getByLabel('App link', { exact: true }).inputValue(), origin + '/esafe-report/mobile')
  await chrome.screenshot({ path: path.join(output, 'chrome.png'), fullPage: true })

  const { page: homeScreen, context: homeContext } = await phone(safariUA, true)
  await homeScreen.goto(origin + '/esafe-report/mobile?tab=products')
  await homeScreen.getByRole('button', { name: /Tea 100g/ }).waitFor()
  assert.equal(await homeScreen.locator('.m-iphone-install').count(), 0)

  const android = await browser.newPage({ userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36', viewport: { width: 390, height: 844 } })
  await android.goto(origin + '/esafe-report/mobile?tab=products')
  await android.getByRole('button', { name: /Tea 100g/ }).waitFor()
  assert.equal(await android.locator('.m-iphone-install').count(), 0)
  const { page: native, context: nativeContext } = await phone(safariUA + ' EsafeNative/1.0 iOS')
  await native.goto(origin + '/esafe-report/mobile?tab=products')
  await native.getByRole('button', { name: /Tea 100g/ }).waitFor()
  assert.equal(await native.locator('.m-iphone-install').count(), 0)
  assert.deepEqual(errors, [])
  for (const name of ['safari', 'chrome', 'arabic-dark']) await copyFile(path.join(output, `${name}.png`), path.join(root, 'docs/design', `iphone-install-${name}.png`))
  await Promise.all([context.close(), chromeContext.close(), homeContext.close(), nativeContext.close()])
  console.log('PASS: iPhone app-mode requirement, no business queries before app launch, Safari/Chrome guidance, copy/fallback, real mode signal, installed/native/Android access, alias route, 320/390/510px and Arabic/dark. Actual iOS install requires device confirmation.')
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
}
