import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
mkdirSync('.artifacts', { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
  ],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('console', (m) => console.log(m.type(), m.text().slice(0, 1000)))
page.on('pageerror', (e) => console.log('ERROR', e.stack))
try {
  await page.goto('http://localhost:5173/?test&manual')
  await page.waitForFunction(() => window.testGame || document.querySelector('#loading button'), null, {
    timeout: 45000,
  })
  await page.waitForTimeout(1800)
  console.log(
    await page.evaluate(() => {
      const t = window.testGame
      return [
        document.querySelector('#status').innerText,
        t?.game.time,
        t?.renderer.info.render,
        !!t?.game.bridges.physics,
        !!t?.game.bridges.nav,
      ]
    }),
  )
  await page.screenshot({ path: '.artifacts/start.png', timeout: 60000 })
} finally {
  await browser.close()
}
