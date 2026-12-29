// Use Chromium's virtual device so the browser applies its real permission policy
// without accessing physical hardware. This never replaces getUserMedia.
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'

const base = new URL(process.argv[2] ?? 'http://localhost:3000/')
const browser = await chromium.launch({
  channel: existsSync(chromium.executablePath()) ? 'chromium' : 'chrome',
  args: ['--use-fake-device-for-media-stream', '--enable-gpu'],
})
try {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.method() === 'POST') errors.push('Unexpected upload to ' + new URL(r.url()).pathname)
  })
  const choose = (name) => page.getByRole('button', { name, exact: true }).click()
  const cdp = await context.newCDPSession(page)
  const { targetInfo } = await cdp.send('Target.getTargetInfo')
  const cameraPermission = (setting) =>
    cdp.send('Browser.setPermission', {
      browserContextId: targetInfo.browserContextId,
      permission: { name: 'camera' },
      origin: base.origin,
      setting,
    })
  await cameraPermission('denied')
  await page.goto(base.href)
  await choose('Start conducting')
  await choose('Enable webcam')
  await page.getByText(/Camera access is blocked/).waitFor()
  await cameraPermission('granted')
  await choose('Enable webcam')
  await page.getByRole('button', { name: 'Switch to manual' }).waitFor()
  const settings = await page.evaluate(() => {
    const feed = document.querySelector('.camera-box video').srcObject
    const track = (window.testDevice = feed.getVideoTracks()[0])
    const { width, height, frameRate } = track.getSettings()
    return {
      allowed: document.featurePolicy.allowsFeature('camera'),
      mic: document.featurePolicy.allowsFeature('microphone'),
      audio: feed.getAudioTracks().length,
      active: feed.active && track.readyState === 'live',
      width,
      height,
      frameRate,
    }
  })
  assert.ok(settings.allowed && settings.active && !settings.mic && !settings.audio)
  await choose('Switch to manual')
  await page.waitForFunction(() => window.testDevice.readyState === 'ended')
  assert.deepEqual(errors, [])
  console.log('Passed Chromium denial, grant, video-only policy and device shutdown.', settings)
} finally {
  await browser.close()
}
