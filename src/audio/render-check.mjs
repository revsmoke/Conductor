// Run with: node src/audio/render-check.mjs
// This browser test needs Playwright Chromium. It never opens a camera or plays through speakers.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 5692, watch: null, hmr: false },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch()
  for (const fallback of [false, true]) {
    const page = await browser.newPage()
    await page.route('**/audio-test.html', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<html lang="en"></html>',
      }),
    )
    if (fallback) await page.route('**/audio/desks.flac', (route) => route.abort())
    await page.goto(server.resolvedUrls.local[0] + 'audio-test.html')
    const results = await page.evaluate(async () => {
      const { Orchestra, pieces } = await import('/src/audio/index.ts')
      const sampleRate = 24000
      let context
      let duration
      // Substitute a rendering clock exclusively in this test page.
      window.AudioContext = function () {
        context = new OfflineAudioContext(2, Math.ceil(sampleRate * duration), sampleRate)
        context.resume = async () => {}
        return context
      }
      const measurements = []
      for (const piece of pieces) {
        const instrument = new Orchestra()
        await instrument.preload()
        duration = (60 * piece.beats) / piece.bpm + 1
        instrument.setVolume(1)
        instrument.setReverb(0.46)
        await instrument.start()
        for (let i = 0; i < piece.beats; i++) {
          instrument.playBeat(piece, i, 0.02 + (60 * i) / piece.bpm, piece.bpm, 1)
        }
        const output = await context.startRendering()
        let power = 0
        let peak = 0
        let stereo = 0
        const left = output.getChannelData(0)
        const right = output.getChannelData(1)
        for (let i = 0; i < output.length; i++) {
          power += left[i] ** 2 + right[i] ** 2
          peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
          stereo += (left[i] - right[i]) ** 2
        }
        measurements.push({
          id: piece.id,
          instruments: instrument.bank?.size ?? 0,
          rms: 10 * Math.log10(power / (output.length * 2)),
          peak,
          stereo: stereo / power,
        })
      }
      return measurements
    })
    await page.close()
    console.table(results)
    for (const { id, instruments, peak, rms, stereo } of results) {
      assert.equal(instruments, fallback ? 0 : 11)
      assert.ok(peak < 1, id + ' has clipped samples')
      assert.ok(rms > -30, id + ' is too quiet')
      assert.ok(stereo > 0.001, id + ' is missing stereo placement')
    }
  }
} finally {
  await browser?.close()
  await server.close()
}
