// Local production-bundle QA only. AI replies are fixtures; no provider/POS calls.
import assert from 'node:assert/strict'
import { mkdir, copyFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startFixtureServer, fixture } from './mobile-fixture.mjs'
import { MOBILE_AI_EXAMPLES } from '../src/lib/mobileAi.js'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const output = path.join(root, '.qa/mobile-ai')
await mkdir(output, { recursive: true })
const server = await startFixtureServer()
const origin = `http://127.0.0.1:${server.address().port}`
const discussions = () => fixture.requests.filter(r => r.method === 'lumen_reports.insights.discuss')
let browser
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Colombo' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(origin + '/esafe-report/mobile?tab=products')
  await page.getByRole('heading', { name: 'Products', exact: true }).waitFor()
  assert.equal(fixture.requests.filter(r => r.method === 'lumen_reports.ai.get_ai_status').length, 0, 'AI is lazy until its tab opens')
  await page.getByRole('button', { name: 'Ask AI', exact: true }).click()
  await page.getByRole('heading', { name: 'Sample questions', exact: true }).waitFor()
  assert.equal(await page.locator('.mobile-insights .examples button').count(), 7)
  assert.equal(await page.locator('.m-bottom-nav button').count(), 6)
  assert.equal(await page.getByRole('button', { name: 'Ask AI', exact: true }).getAttribute('aria-current'), 'page')
  assert.equal(await page.getByRole('link', { name: 'AI settings', exact: true }).getAttribute('href'), '/esafe-report/ask?mode=chat')
  for (const width of [320, 390, 510]) {
    await page.setViewportSize({ width, height: 844 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    const tabs = await page.locator('.m-bottom-nav button').evaluateAll(elements => elements.map(e => ({ width: e.clientWidth, scroll: e.scrollWidth })))
    assert.ok(tabs.every(tab => tab.width >= 44 && tab.scroll <= tab.width), `Navigation fits ${width}px`)
    const send = await page.getByRole('button', { name: 'Send', exact: true }).boundingBox()
    const nav = await page.locator('.m-bottom-nav').boundingBox()
    assert.ok(send.y + send.height <= nav.y, `Question composer clears navigation at ${width}px`)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: path.join(output, 'samples.png'), fullPage: true })
  for (const example of MOBILE_AI_EXAMPLES) {
    await page.getByRole('button', { name: example, exact: true }).click()
    assert.equal(await page.getByLabel('Business question', { exact: true }).inputValue(), example)
  }
  assert.equal(discussions().length, 0, 'Choosing examples only prepares the editable draft')
  assert.equal(await page.getByLabel('Business question', { exact: true }).evaluate(e => getComputedStyle(e).fontSize), '16px')
  const question = "What are today's total POS sales?"
  await page.getByLabel('Business question', { exact: true }).fill(question)
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByText('Today’s submitted POS net sales are LKR 284,650, after returns and before tax.', { exact: true }).waitFor()
  const first = discussions()[0]
  assert.equal(first.verb, 'POST')
  assert.equal(first.csrf, 'fixture-csrf')
  assert.equal(first.data.prompt, question)
  assert.deepEqual(first.data.history, [])
  await page.getByText('Data used (2)', { exact: true }).click()
  await page.getByText('Showing the first 1 groups.', { exact: true }).waitFor()
  await page.getByText('Main Warehouse', { exact: true }).waitFor()
  await page.screenshot({ path: path.join(output, 'answer.png'), fullPage: true })
  await page.getByRole('button', { name: 'Products', exact: true }).click()
  await page.getByRole('heading', { name: 'Products', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Ask AI', exact: true }).click()
  await page.getByText('Today’s submitted POS net sales are LKR 284,650, after returns and before tax.', { exact: true }).waitFor()
  fixture.aiMode = 'clarify'
  await page.getByLabel('Business question', { exact: true }).fill('What is the price?')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await page.getByText('Which item code and price list should I check?', { exact: true }).waitFor()
  assert.equal(discussions().at(-1).data.history.length, 2)
  assert.equal(discussions().at(-1).data.history[0].text, question)
  const storage = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }))
  assert.equal(storage.includes(question), false, 'Conversation never persisted in browser storage')

  for (const [mode, message] of [['denied', 'You need reporting access to use Insights chat.'], ['quota', 'AI quota reached. Try again later.'], ['malformed', 'Could not send your question. Try again.']]) {
    fixture.aiMode = mode
    await page.getByLabel('Business question', { exact: true }).fill('Keep this failed question')
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    await page.getByRole('alert').getByText(message, { exact: true }).waitFor()
    assert.equal(await page.getByLabel('Business question', { exact: true }).inputValue(), 'Keep this failed question')
    assert.equal(await page.locator('.message').count(), 4, 'Failure keeps only completed turns')
  }
  await context.setOffline(true)
  await page.getByText("You're offline. Connect to refresh your data.", { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: 'Send', exact: true }).isDisabled(), true)
  assert.equal(await page.getByLabel('Business question', { exact: true }).isDisabled(), true)
  await context.setOffline(false)
  fixture.aiMode = 'ready'
  await page.getByRole('button', { name: 'New chat', exact: true }).click()
  assert.equal(await page.locator('.message').count(), 0)
  await page.getByRole('heading', { name: 'Sample questions', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Appearance Light' }).click()
  await page.getByRole('button', { name: 'Language English' }).click()
  await page.locator('.m-bottom-nav button').nth(4).click()
  await page.getByRole('heading', { name: 'أسئلة نموذجية', exact: true }).waitFor()
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl')
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: path.join(output, 'arabic-dark.png'), fullPage: true })

  const clean = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const setup = await clean.newPage()
  setup.on('pageerror', e => errors.push(e.message))
  fixture.aiConfigured = false
  await setup.goto(origin + '/esafe-report/mobile?tab=ai')
  await setup.getByRole('heading', { name: 'Connect AI to ask questions', exact: true }).waitFor()
  assert.equal(await setup.locator('.m-ai-sample-preview li').count(), 7)
  assert.equal(await setup.getByRole('link', { name: 'Open AI settings', exact: true }).getAttribute('href'), '/esafe-report/ask?mode=chat')
  assert.equal(await setup.getByRole('button', { name: 'Send', exact: true }).count(), 0)
  fixture.aiStatusFailure = true
  await setup.reload()
  await setup.getByRole('heading', { name: 'Could not load AI settings.', exact: true }).waitFor()
  fixture.aiStatusFailure = false
  fixture.aiConfigured = true
  await setup.getByRole('button', { name: 'Try again', exact: true }).click()
  await setup.getByRole('heading', { name: 'Sample questions', exact: true }).waitFor()

  // Shared desktop chat still loads and uses its original examples.
  await setup.goto(origin + '/esafe-report/ask?mode=chat')
  await setup.getByRole('heading', { name: 'Insights chat', exact: true }).waitFor()
  await setup.getByRole('button', { name: 'Show sales by month this year', exact: true }).waitFor()
  assert.equal(await setup.locator('.mobile-insights').count(), 0)
  assert.deepEqual(errors, [])
  await mkdir(path.join(root, 'docs/design'), { recursive: true })
  for (const file of ['samples', 'answer', 'arabic-dark'])
    await copyFile(path.join(output, file + '.png'), path.join(root, `docs/design/mobile-ai-${file}.png`))
  console.log('PASS: lazy Ask AI tab; seven editable samples; CSRF POST; answer/evidence/follow-up; tab persistence; no chat storage; setup/retry/permission/quota/malformed/offline; 320/390/510px; Arabic/dark; desktop chat unchanged. Provider replies are fixtures.')
} finally {
  if (browser) await browser.close()
  await new Promise(resolve => server.close(resolve))
}
