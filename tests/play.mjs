import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
mkdirSync('.artifacts', { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const server = await createServer({
  server: { port: 5178, host: '127.0.0.1', hmr: false },
  cacheDir: 'node_modules/.vite-tests',
})
await server.listen()
const base = server.resolvedUrls.local[0]
const errors = []
async function open(mobile = false) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 844, height: 390 } : { width: 1000, height: 650 },
    hasTouch: mobile,
    isMobile: mobile,
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.log('console', m.text().slice(0, 500))
    }
  })
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log('error', e.stack)
  })
  await page.goto(base + '?test&manual' + (mobile ? '&fallback' : ''))
  await page.waitForFunction(() => window.testGame || document.querySelector('#loading button'), null, {
    timeout: 60000,
  })
  await page.waitForTimeout(800)
  return page
}
try {
  const page = await open()
  console.log(
    await page.evaluate(() => [
      testGame.game.time,
      !!testGame.game.bridges.physics,
      !!testGame.game.bridges.nav,
    ]),
  )
  const test = await page.evaluate(() => {
    const g = testGame.game,
      i = g.input,
      report = {}
    function check(yes, text) {
      if (!yes)
        throw new Error(
          text +
            ' ' +
            JSON.stringify([g.pos, g.a.mount, g.step, g.train.m, g.train.roof, g.hp, g.foe?.hp]),
        )
      report[text] = true
    }
    function ticks(n) {
      for (let j = 0; j < n; j++) g.tick(1 / 60)
    }
    function drive(stop) {
      i.keys.add('KeyW')
      i.keys.add('ShiftLeft')
      for (let j = 0; j < 1200 && g.pos.z > stop; j++) ticks(1)
      i.clear()
    }
    const action = (k) => g.action(k)
    action('Space')
    ticks(20)
    check(g.pos.y > 1, 'jump')
    ticks(60)
    action('KeyR')
    ticks(30)
    check(!g.a.dodge, 'dodge')
    drive(53)
    action('KeyF')
    check(g.a.mount === 'horse' && g.step === 1, 'horse')
    drive(-62)
    action('KeyF')
    ticks(1)
    action('KeyF')
    check(['car', 'bike'].includes(g.a.mount) && g.step === 2, 'garage')
    drive(-201)
    action('KeyF')
    ticks(12)
    check(g.aboard && g.step === 3, 'train')
    i.keys.add('KeyW')
    ticks(950)
    i.clear()
    check(g.train.parked && g.train.roof < 6, 'rooftop')
    action('KeyF')
    ticks(12)
    check(!g.aboard, 'leave train')
    g.teleport('Boss Arena')
    ticks(180)
    check(g.foe?.phase === 'wind' || g.foe?.phase === 'strike', 'boss engages')
    for (let n = 0; n < 720 && g.step === 3; n++) {
      if (g.foe?.phase === 'wind' && g.foe.timer < 0.4 && !g.a.guard) action('KeyQ')
      if (n % 18 === 0) action('Attack')
      ticks(1)
    }
    check(g.core === 1 && g.step === 4, 'boss defeated')
    g.teleport('Outpost')
    ticks(1)
    for (let k of ['KeyC', 'KeyP', 'KeyM', 'KeyI', 'KeyB', 'Escape']) {
      action(k)
      ticks(1)
      action(k)
      ticks(1)
    }
    check(!g.panel && g.view === 'play', 'menus')
    g.pos.set(-39, 0, -12)
    ticks(3)
    action('KeyF')
    for (let it of g.fx.items.filter((a) => a.quest)) {
      g.pos.copy(it.p.position)
      ticks(25)
      action('Attack')
    }
    ticks(30)
    check(g.done.includes('smash'), 'demolition')
    g.pos.set(40, 0, 24)
    ticks(180)
    for (let n = 0; n < 400 && !g.done.includes('bounty'); n++) {
      if (n % 18 === 0) action('Attack')
      ticks(1)
    }
    check(g.done.includes('bounty'), 'bounty')
    action('KeyC')
    g.cam.free.set(-45, 25, -269)
    ticks(2)
    action('KeyC')
    check(g.done.includes('vista'), 'vista')
    for (const id of ['horse', 'car', 'bike']) {
      g.teleport('Outpost')
      const ride = g.rides.find((o) => o.id === id)
      const start = { horse: [-2, 34], car: [0, -79], bike: [18, -67] }[id]
      g.pos.set(start[0], 0, start[1])
      ride.root.position.copy(g.pos)
      ticks(2)
      action('KeyF')
      ticks(2)
      action('KeyF')
      ticks(2)
      check(g.race?.id === id, id + ' race begins')
      for (let k = 0; k < 8 && g.race; k++) {
        g.pos.copy(g.race.target)
        ticks(2)
      }
      check(g.done.includes(id), id + ' rings')
    }
    g.teleport('Outpost')
    g.save()
    check(JSON.parse(localStorage.getItem('skylance:ironrail:v1')).core === 1, 'saved')
    return report
  })
  console.log(test)
  await page.keyboard.press('m')
  await page.evaluate(() => testGame.render(0, 0, performance.now()))
  await page.waitForTimeout(500)
  await page.screenshot({ path: '.artifacts/map.png', timeout: 60000 })
  await page.mouse.click(346, 300)
  assert.ok(await page.evaluate(() => testGame.game.waypoint !== null))
  await page.keyboard.press('m')
  await page.reload()
  await page.waitForFunction(() => window.testGame?.game.step === 4, null, { timeout: 60000 })
  console.log('Restored checkpoint 4')
  await page.evaluate(() => {
    let { game: g, render } = testGame
    g.settings.quality = 3
    g.settings.rain = 0.4
    const q = document.querySelector('select')
    q.value = '3'
    q.dispatchEvent(new Event('input'))
    g.teleport('Train')
    g.tick(1 / 60)
    g.cam.update(1, g)
    render(0, 0.016, performance.now())
  })
  await page.waitForTimeout(800)
  await page.screenshot({ path: '.artifacts/high.png', timeout: 60000 })
  await page.close()
  const mobile = await open(true)
  await mobile.screenshot({ path: '.artifacts/touch.png', timeout: 60000 })
  await mobile.locator('.foot [data-key=Space]').tap()
  assert.ok(await mobile.evaluate(() => testGame.game.a.air && !testGame.game.bridges.physics))
  await mobile.locator('#radar').tap()
  assert.equal(await mobile.evaluate(() => testGame.game.panel), 'map')
  await mobile.evaluate(() => {
    const { game: g, render } = testGame
    g.action('KeyM')
    g.teleport('Highway')
    g.action('KeyF')
    g.tick(1 / 60)
    g.cam.update(1, g)
    render(0, 0.016, performance.now())
  })
  await mobile.screenshot({ path: '.artifacts/mounted.png', timeout: 60000 })
  await mobile.locator('.rightRide [data-key=KeyF]').tap()
  assert.equal(await mobile.evaluate(() => testGame.game.a.mount), null)
  console.log('Touch and JavaScript fallback passed')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
