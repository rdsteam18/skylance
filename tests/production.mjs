import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
mkdirSync('.artifacts', { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.setDefaultTimeout(90000)
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text())
  console.log(msg.type(), msg.text().slice(0, 220))
})
page.on('pageerror', (e) => {
  errors.push(e.message)
  console.log(e.stack)
})
try {
  const base = process.env.GAME_URL || 'http://127.0.0.1:4173/'
  page.on('request', (r) =>
    assert.ok(r.url().startsWith(base) || r.url().startsWith('data:') || r.url().startsWith('blob:')),
  )
  await page.goto(base)
  await page.waitForFunction(
    () => document.querySelector('#loading').hidden || document.querySelector('#loading button'),
  )
  assert.equal(await page.locator('#loading button').count(), 0)
  console.log('Entered', await page.locator('#region').innerText())
  await page.screenshot({ path: '.artifacts/release.png' })
  await page.keyboard.down('w')
  const result = await page.evaluate(async () => {
    const gl = document.querySelector('#game').getContext('webgl2')
    const t = performance.now(),
      before = document.querySelector('#guide span').textContent
    for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame)
    return {
      before,
      after: document.querySelector('#guide span').textContent,
      fps: 8000 / (performance.now() - t),
      gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
    }
  })
  await page.keyboard.up('w')
  console.log(result)
  await page.keyboard.press('p')
  await page.locator('#photo').waitFor({ state: 'visible' })
  await page.keyboard.press('h')
  await page.locator('#ui.clean').waitFor({ state: 'hidden' })
  await page.keyboard.press('h')
  await page.keyboard.press('p')
  await page.keyboard.press('Escape')
  await page.locator('#settings').waitFor({ state: 'visible' })
  console.log(await page.locator('#profile').innerText())
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
