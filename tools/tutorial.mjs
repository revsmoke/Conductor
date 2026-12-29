// Run against an existing build. The camera permission and video stream are simulated.
import assert from 'node:assert/strict'
import { launchBrowser } from './test-browser.mjs'

const base = process.argv[2] || 'http://localhost:3000/'
const browser = await launchBrowser()
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 850 } })
  page.setDefaultTimeout(9000)
  const errors = []
  const uploads = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/api/listen')) uploads.push(r.url())
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const heading = (name) => page.getByRole('heading', { name, exact: true }).waitFor()
  const chapter = async (name, title) => {
    await page.locator('.tutorial aside').getByText(name, { exact: true }).click()
    await heading(title)
  }
  await page.goto(base + '#academy')
  await page.getByText('Open tutorial', { exact: true }).click()
  await heading('Give your first downbeat')
  await click('Give a downbeat')
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(270)
    await page.keyboard.press('ArrowDown')
  }
  assert.equal(await page.locator('.learn-pulses .now').innerText(), '4')
  assert.equal(await page.locator('.learn-check').count(), 1)
  await page.keyboard.press('w')
  assert.equal(await page.locator('.learn-level input').inputValue(), '43')
  await page.keyboard.press('s')
  assert.equal(await page.locator('.learn-level input').inputValue(), '36')
  await click('Next · Manual controls')
  await heading('Trace the beat pattern')
  for (const k of ['Down', 'Left', 'Right', 'Up']) await page.keyboard.press('Arrow' + k)
  await page.getByText(/You matched a full pattern/).waitFor()
  await click('3/4 · Waltz')
  const pad = await page.locator('.learn-pad').boundingBox()
  const x = pad.x + 0.5 * pad.width
  await page.mouse.move(x, pad.y + pad.height * 0.25)
  await page.mouse.down()
  await page.mouse.move(x, pad.y + pad.height * 0.75, { steps: 12 })
  await page.mouse.up()
  await page.getByText(/Matched down/).waitFor()
  await click('Beat 2 right')
  await page.keyboard.press('ArrowUp')
  await page.getByText(/You matched a full pattern/).waitFor()
  await page.locator('.learn-level input').press('ArrowUp')
  assert.equal(await page.locator('.learn-level input').inputValue(), '66')
  await page.getByText(/You matched a full pattern/).waitFor()
  console.log('Passed beat practice, keyboard, mouse swipes, slider focus, and both meters.')
  await chapter('Webcam', 'Conduct with both hands')
  await page.evaluate(() => {
    window.requests = 0
    Object.getPrototypeOf(navigator.mediaDevices).getUserMedia = async () => {
      window.requests++
      throw new DOMException('blocked', 'NotAllowedError')
    }
  })
  await click('Play demo')
  await page.getByText(/Demo · Growing louder/).waitFor()
  await page.getByText(/Demo · Hold the beat/).waitFor()
  await button('Play demo').waitFor()
  assert.equal(await page.evaluate(() => window.requests), 0)
  await click('Enable webcam')
  await page.getByText(/Camera access is blocked/).waitFor()
  assert.equal(await page.evaluate(() => window.requests), 1)
  await page.evaluate(() => {
    Object.getPrototypeOf(navigator.mediaDevices).getUserMedia = async (options) => {
      if (options.audio !== false) throw Error('Unexpected microphone request')
      const video = document.createElement('canvas')
      video.width = 640
      video.height = 480
      // WebKit only delivers frames when the source changes after capture starts.
      const feed = (window.testVideo = video.captureStream(20))
      const ctx = video.getContext('2d')
      function draw(time) {
        if (!feed.active) return
        ctx.fillStyle = Math.floor(time / 100) % 2 ? '#444' : '#454545'
        ctx.fillRect(0, 0, 640, 480)
        requestAnimationFrame(draw)
      }
      requestAnimationFrame(draw)
      return feed
    }
  })
  await click('Enable webcam')
  await button('Stop webcam').waitFor({ timeout: 40000 })
  assert.equal(await page.evaluate(() => window.testVideo.active), true)
  await chapter('Game modes', 'Lead a short rehearsal')
  await page.waitForFunction(() => !window.testVideo.active)
  console.log('Passed demo without permission, blocked camera message, simulated stream, and cleanup.')
  await click('Tour the controls')
  const topic = () => page.locator('.learn-rehearsal').getAttribute('data-tip')
  assert.equal(await topic(), 'tempo')
  for (const t of ['path', 'cue', 'level', 'numbers']) {
    await click('Next control')
    assert.equal(await topic(), t)
  }
  await click('Close tour')
  await click('Concert mode')
  await page.locator('.learn-config select').selectOption('1.15')
  await click('Start rehearsal')
  await page.getByText('Waiting for your cue', { exact: true }).waitFor()
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(() => document.querySelector('.learn-numbers b')?.textContent === '100')
  await page.waitForTimeout(1050)
  assert.equal(await page.locator('.learn-mix progress').getAttribute('value'), '1')
  await page.keyboard.press('p')
  await click('Resume')
  await click('Reset')
  await click('Guided practice')
  await click('Start rehearsal')
  await button('Beat 1 down').waitFor()
  await page.waitForFunction(() => !document.querySelector('.learn-cues button').disabled)
  const t0 = Date.now()
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Arrow' + ['Down', 'Left', 'Right', 'Up'][i % 4])
    await page.waitForTimeout(Math.max(0, t0 + ((i + 1) * 60000) / (84 * 1.15) - Date.now()))
  }
  await button('Try again').waitFor()
  assert.match(await page.locator('.learn-call').innerText(), /8 of 8 cued/)
  console.log('Passed control tour, waiting for cues, pause/reset, and two bars with guided timing.')
  await chapter('Scoring', 'Read your score')
  await click('0 ms')
  const totals = () => page.locator('.study-totals').innerText()
  assert.match(await totals(), /100%/)
  assert.match(await totals(), /900/)
  await click('Space')
  await click('Apply cue and timing to all 8')
  assert.match(await totals(), /56%/)
  await page.selectOption('[aria-label="Example lesson"]', 'swell')
  await click('0 ms')
  await page.locator('[aria-label="Example dynamics"]').press('Home')
  assert.doesNotMatch(await totals(), /100%/)
  assert.equal(await page.evaluate(() => localStorage.getItem('maestro.history')), null)
  await page.reload()
  await heading('Read your score')
  assert.equal(await page.locator('.learn-check').count(), 5)
  await click('Start first lesson')
  await heading('Find the pulse')
  await click('Manual')
  await page.locator('.setup-help').click()
  await heading('Trace the beat pattern')
  await page.keyboard.press('Escape')
  await button('Start lesson').waitFor()
  assert.equal(await page.locator('dialog[open]').count(), 0)
  await click('Back')
  await heading('Read your score')
  console.log('Passed scoring examples, chapter persistence, opening from setup and no score changes.')
  await page.setViewportSize({ width: 360, height: 760 })
  for (const [name, title] of [
    ['First beats', 'Give your first downbeat'],
    ['Manual controls', 'Trace the beat pattern'],
    ['Webcam', 'Conduct with both hands'],
    ['Game modes', 'Lead a short rehearsal'],
    ['Scoring', 'Read your score'],
  ]) {
    await chapter(name, title)
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      name + ' overflow',
    )
  }
  assert.deepEqual(uploads, [])
  assert.deepEqual(errors, [])
  console.log('Passed all phone chapters without any listening uploads or browser errors.')
} finally {
  await browser.close()
}
