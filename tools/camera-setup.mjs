// Real browser permissions flow in isolation. No physical camera, mic or paid service.
import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
const browser =
  process.env.PODIUM_BROWSER === 'webkit'
    ? await webkit.launch()
    : await chromium.launch({
        channel: existsSync(chromium.executablePath()) ? undefined : 'chrome',
        args: ['--enable-gpu'],
      })
const url = process.argv[2] || 'http://localhost:3000/'
const image = await fetch('https://storage.googleapis.com/mediapipe-assets/thumb_up.jpg')
assert.ok(image.ok)
const data = 'data:image/jpeg;base64,' + Buffer.from(await image.arrayBuffer()).toString('base64')
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 850 } })
  page.setDefaultTimeout(18000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.method() === 'POST') errors.push('unexpected upload')
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = async (text) => button(text).click()
  const expectOff = async () => assert.equal(await page.evaluate(() => window.feed?.active || false), false)
  const snap = async (name) => {
    if (process.env.PODIUM_SHOTS) await page.screenshot({ path: '.tmp/' + name + '.png', fullPage: true })
  }
  const sizes = async (name) => {
    for (const width of [1366, 1024, 820, 741, 740, 390, 320]) {
      await page.setViewportSize({ width, height: 850 })
      await page.waitForTimeout(130)
      const check = await page.evaluate(() => ({
        narrow: innerWidth <= 740 && document.querySelector('.input-choice').clientWidth < innerWidth * 0.8,
        x: document.documentElement.scrollWidth - innerWidth,
        clipped: [...document.querySelectorAll('.setup-copy button')].some(
          (b) => b.scrollWidth > b.clientWidth + 2,
        ),
      }))
      assert.ok(check.x <= 0 && !check.clipped && !check.narrow, JSON.stringify({ name, width, check }))
      if ([1366, 741, 390, 320].includes(width)) await snap(name + '-' + width)
    }
    await page.setViewportSize({ width: 1366, height: 850 })
  }
  await page.goto(url)
  await page.evaluate(async (src) => {
    const img = new Image()
    img.src = src
    await img.decode()
    window.calls = []
    window.mode = 'deny'
    Object.getPrototypeOf(navigator.mediaDevices).getUserMedia = async (options) => {
      window.calls.push(options)
      if (window.mode === 'deny') throw new DOMException('denied', 'NotAllowedError')
      const c = document.createElement('canvas')
      c.width = 640
      c.height = 480
      const ctx = c.getContext('2d')
      const w = (img.width * 260) / img.height
      const feed = c.captureStream(30)
      function draw(t) {
        if (!feed.active) return
        ctx.fillStyle = '#777'
        ctx.fillRect(0, 0, 640, 480)
        const y = 110 - Math.cos((t * Math.PI) / 680) * 92
        ctx.drawImage(img, (640 - w) / 2, y, w, 260)
        requestAnimationFrame(draw)
      }
      requestAnimationFrame(draw)
      window.feed = feed
      if (window.mode === 'late') await new Promise((resolve) => (window.grant = resolve))
      return feed
    }
  }, data)
  await click('Start conducting')
  await button('Enable webcam').waitFor()
  await sizes('choose')
  assert.equal(await page.evaluate(() => window.calls.length), 0)
  await click('See the gestures')
  await page.getByRole('heading', { name: 'Conduct with both hands' }).waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(() => window.calls.length), 0)
  await click('Enable webcam')
  await page.getByText(/Camera access is blocked/).waitFor()
  await button('Begin practice').waitFor()
  await page.evaluate(() => (window.mode = 'late'))
  await click('Enable webcam')
  await click('Cancel')
  await page.evaluate(() => window.grant())
  await page.waitForFunction(() => !window.feed.active)
  await click('Back')
  await page.getByRole('link', { name: 'Academy' }).click()
  await page.getByText('Find the pulse', { exact: true }).first().click()
  await button('Enable webcam').waitFor()
  await page.evaluate(() => (window.mode = 'allow'))
  await click('Enable webcam')
  await page
    .getByText(/Hand tracked/)
    .first()
    .waitFor({ timeout: 45000 })
  await sizes('mirror')
  await click('Switch to manual')
  await expectOff()
  await button('Start lesson').waitFor()
  await click('Back')
  await page.getByRole('link', { name: 'Conduct', exact: true }).click()
  await click('Start conducting')
  await click('Concert mode')
  await click('Enable webcam')
  await page
    .getByText(/Hand tracked/)
    .first()
    .waitFor({ timeout: 45000 })
  await click('Start concert')
  await page.waitForSelector('.countdown')
  await page.waitForFunction(() => !document.querySelector('.countdown'))
  await page.waitForTimeout(4400)
  const points = Number((await page.locator('.scoreboard b').first().innerText()).replaceAll(',', ''))
  assert.ok(points > 0, 'Expected live gesture points')
  const timing = await page.evaluate(() =>
    performance
      .getEntriesByType('measure')
      .filter((e) => e.name.startsWith('podium.'))
      .map((e) => [e.name, Math.round(e.duration)]),
  )
  assert.ok(timing.some(([name]) => name === 'podium.concert.turn-to-scheduled-beat'))
  console.log('Browser timings in ms', timing)
  await snap('webcam-play')
  await page.keyboard.press('Escape')
  await click('Exit')
  await expectOff()
  const calls = await page.evaluate(() => window.calls)
  assert.equal(calls.length, 4)
  assert.ok(calls.every((call) => call.audio === false))
  assert.deepEqual(errors, [])
  console.log(
    'Passed setup, permission denial and cancellation, 7 viewport widths, simulated webcam lesson and concert, resource release, no uploads, score',
    points,
  )
} finally {
  await browser.close()
}
