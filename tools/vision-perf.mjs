// Synthetic, reproducible test of the real production MediaPipe worker. No physical camera.
// node tools/vision-perf.mjs [runs] [setup dwell ms] [turns per run]
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, cp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright'
import { createServer, get } from 'node:http'
import { createApp } from '../server.mjs'

const runs = Number(process.argv[2] ?? 5)
const dwell = Number(process.argv[3] ?? 0)
const turns = Number(process.argv[4] ?? 10)
const response = await fetch('https://storage.googleapis.com/mediapipe-assets/thumb_up.jpg')
assert.ok(response.ok)
const fixture = 'data:image/jpeg;base64,' + Buffer.from(await response.arrayBuffer()).toString('base64')
const outDir = await mkdtemp(join(tmpdir(), 'vision-perf-'))
const percentile = (a, p) => Math.round(a.toSorted((x, y) => x - y)[Math.ceil(p * a.length) - 1] * 10) / 10
// Apply one link limit across all targets, including module worker requests.
// Chrome's per-page CDP throttling alone misses worker-initiated requests.
function throttle(upstream) {
  let freeAt = 0
  return createServer((req, res) => {
    get(upstream + req.url, { headers: req.headers }, async (incoming) => {
      res.writeHead(incoming.statusCode, incoming.headers)
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      await sleep(40)
      for await (const buffer of incoming) {
        for (let start = 0; start < buffer.length; start += 65536) {
          if (res.destroyed) return incoming.destroy()
          const chunk = buffer.subarray(start, start + 65536)
          freeAt = Math.max(performance.now(), freeAt) + chunk.length / 12500
          await sleep(freeAt - performance.now())
          res.write(chunk)
        }
      }
      res.end()
    }).on('error', () => res.destroy())
  })
}
let server, browser, origin
try {
  await build({
    configFile: false,
    worker: { format: 'es' },
    logLevel: 'warn',
    build: {
      copyPublicDir: false,
      outDir,
      emptyOutDir: false,
      rolldownOptions: {
        input: 'src/vision/index.ts',
        preserveEntrySignatures: 'strict',
        output: { entryFileNames: 'assets/camera.js' },
      },
    },
  })
  await cp(resolve('public/vision'), join(outDir, 'vision'), { recursive: true })
  await writeFile(join(outDir, 'index.html'), '<!doctype html><title>Camera test</title><video></video>')
  if (existsSync(new URL('./compress.mjs', import.meta.url))) {
    const { compress } = await import('./compress.mjs')
    await compress(outDir)
  }
  origin = await createApp(() => {}, outDir)
  await new Promise((r) => origin.listen(0, '127.0.0.1', r))
  server = throttle('http://127.0.0.1:' + origin.address().port)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  browser = await chromium.launch({ channel: existsSync(chromium.executablePath()) ? undefined : 'chrome' })
  console.log({ chrome: browser.version(), runs, dwell, turns })
  const cold = [],
    lag = [],
    sample = [],
    timing = [],
    fps = []
  for (let run = 0; run < runs; run++) {
    const page = await browser.newPage()
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Network.enable')

    await cdp.send('Performance.enable')
    let workers = 0
    page.on('worker', () => workers++)
    page.on('pageerror', (e) => console.error(e))
    await page.goto('http://127.0.0.1:' + server.address().port + '/')
    const result = await page.evaluate(
      async ({ fixture, dwell, turns }) => {
        const { CameraConductor, prewarmCamera } = await import('/assets/camera.js')
        const image = new Image()
        image.src = fixture
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 480
        const ctx = canvas.getContext('2d')
        const feed = canvas.captureStream(30)
        const video = document.querySelector('video')
        let requested = 0
        navigator.mediaDevices.getUserMedia = async () => {
          requested++
          return feed
        }
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
        let t0 = Infinity,
          open = 0,
          first = 0,
          raf
        const period = 520
        const elapsed = () => performance.now() - t0
        function draw() {
          const h = 260,
            w = (image.width * h) / image.height
          const y = 110 - Math.cos((Math.max(0, elapsed()) * Math.PI) / period) * 97
          ctx.fillStyle = '#777'
          ctx.fillRect(0, 0, 640, 480)
          ctx.drawImage(image, (640 - w) / 2, y, w, h)
          raf = requestAnimationFrame(draw)
        }
        draw()
        const samples = [],
          beats = [],
          errors = []
        const camera = new CameraConductor({
          onFrame(f) {
            if (!first && f.landmarks.length) first = performance.now() - open
            if (elapsed() >= 0) samples.push(f.latency)
          },
          onBeat(time, dir) {
            if (elapsed() >= 0) beats.push({ dir, t: time - t0, receipt: elapsed() })
          },
          onError(e) {
            errors.push(e)
          },
        })
        let cleanup
        if (dwell) {
          cleanup = prewarmCamera?.()
          await sleep(dwell)
        }
        if (requested) throw Error('Unexpected camera request')
        open = performance.now()
        await camera.start(video)
        for (let i = 0; !first && i < 250; i++) await sleep(20)
        if (!first) throw Error('No palm')
        await sleep(500)
        t0 = performance.now()
        await sleep(period * turns + 250)
        camera.stop()
        cleanup?.()
        cancelAnimationFrame(raf)
        return { first, errors, samples, beats, period, stopped: !feed.active && video.srcObject === null }
      },
      { fixture, dwell, turns },
    )
    const { metrics } = await cdp.send('Performance.getMetrics')
    await page.close()
    assert.ok(workers === 1 || workers === 2)
    assert.deepEqual(result.errors, [])
    assert.equal(result.stopped, true)
    assert.deepEqual(
      result.beats.map((b) => b.dir),
      Array.from({ length: turns }, (_, i) => (i % 2 ? 'up' : 'down')),
    )
    cold.push(result.first)
    lag.push(...result.beats.map(({ receipt }, i) => receipt - (i + 1) * result.period))
    timing.push(...result.beats.map(({ t }, i) => Math.abs(t - (i + 1) * result.period)))
    sample.push(...result.samples)
    fps.push((result.samples.length * 1000) / (turns * result.period + 250))
    console.log(
      JSON.stringify({
        coldMs: Math.round(result.first),
        sampleP95: percentile(result.samples, 0.95),
        lagMs: lag.slice(-turns).map(Math.round),
        fps: fps.at(-1).toFixed(1),
        mainTaskMs: Math.round(1000 * metrics.find((m) => m.name === 'TaskDuration').value),
      }),
    )
  }
  console.log(
    JSON.stringify({
      firstPalmP50: percentile(cold, 0.5),
      sampleToOverlayP95: percentile(sample, 0.95),
      turnToCueP95: percentile(lag, 0.95),
      turnToCueP50: percentile(lag, 0.5),
      absoluteTimestampErrorP95: percentile(timing, 0.95),
      fpsP50: percentile(fps, 0.5),
      cues: lag.length,
      frames: sample.length,
    }),
  )
} finally {
  await browser?.close()
  await server?.close()
  await origin?.close()
  await rm(outDir, { recursive: true, force: true })
}
