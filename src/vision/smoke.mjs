// Opt-in integration test. No webcam access. The official MediaPipe image
// fixtures are downloaded to memory for the test, never shipped to players.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build, preview } from 'vite'
import { chromium } from 'playwright'

const fixtures = await Promise.all(
  ['thumb_up', 'fist', 'pose'].map(async (key) => {
    const response = await fetch(`https://storage.googleapis.com/mediapipe-assets/${key}.jpg`)
    assert.equal(response.ok, true, key)
    return 'data:image/jpeg;base64,' + Buffer.from(await response.arrayBuffer()).toString('base64')
  }),
)
const outDir = await mkdtemp(join(tmpdir(), 'the-podium-camera-'))
const config = {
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
      output: { entryFileNames: 'camera.js' },
    },
  },
}
let server, browser
try {
  await build(config)
  await symlink(resolve('public/vision'), join(outDir, 'vision'), 'dir')
  await writeFile(join(outDir, 'index.html'), '<!doctype html><title>Camera test</title><video></video>')
  server = await preview({ ...config, preview: { host: '127.0.0.1', port: 0 } })
  browser = await chromium.launch({
    channel: existsSync(chromium.executablePath()) ? undefined : 'chrome',
    args: ['--enable-unsafe-swiftshader'],
  })
  for (const mode of ['worker', 'bitmap', 'fallback']) {
    const page = await browser.newPage()
    let workers = 0
    page.on('worker', () => workers++)
    await page.goto(server.resolvedUrls.local[0])
    const result = await page.evaluate(
      async ({ mode, fixtures }) => {
        if (mode === 'fallback') window.Worker = undefined
        if (mode === 'bitmap') window.MediaStreamTrackProcessor = undefined
        const { CameraConductor, prewarmCamera } = await import('/camera.js')
        const video = document.querySelector('video')
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        canvas.width = 640
        canvas.height = 480
        const [thumb, fist, pose] = await Promise.all(
          fixtures.map(async (src) => {
            const img = new Image()
            img.src = src
            await img.decode()
            return img
          }),
        )
        const results = { palms: 0, pairs: 0, fists: 0, arms: 0, beats: [], errors: [], ms: [] }
        const camera = new CameraConductor({
          onFrame(frame) {
            if (frame.landmarks.length) results.palms++
            if (frame.other && frame.dynamics !== null) results.pairs++
            if (frame.hold) results.fists++
            if (frame.arm.length && frame.source === 'arm') results.arms++
            results.ms.push(frame.latency)
          },
          onBeat(_, direction) {
            results.beats.push(direction)
          },
          onError(message) {
            results.errors.push(message)
          },
        })
        navigator.mediaDevices.getUserMedia = async () => {
          throw new DOMException('', 'NotAllowedError')
        }
        results.denied = await camera.start(video).then(
          () => false,
          (e) => e.message.includes('blocked'),
        )
        const late = canvas.captureStream(30)
        navigator.mediaDevices.getUserMedia = async () => late
        const pending = camera.start(video)
        camera.stop()
        results.cancelled = await pending.then(
          () => false,
          (e) => e.name === 'AbortError',
        )
        results.lateStreamStopped = !late.active

        const feed = canvas.captureStream(30)
        let requests = 0
        navigator.mediaDevices.getUserMedia = async () => {
          requests++
          return feed
        }
        const release = prewarmCamera()
        await new Promise((resolve) => setTimeout(resolve, 80))
        results.prewarmPrivate = requests === 0
        let start = Infinity
        function draw() {
          const elapsed = Math.max(0, performance.now() - start)
          const img = elapsed > 4400 ? pose : elapsed > 3300 ? fist : thumb
          const h = img === pose ? 415 : 260
          const w = (img.width * h) / img.height
          const motion = img === thumb ? -Math.cos((elapsed * Math.PI) / 520) * 97 : 0
          ctx.fillStyle = 'gray'
          ctx.fillRect(0, 0, 640, 480)
          if (elapsed > 5800) {
            const width = (thumb.width * 235) / thumb.height
            ctx.drawImage(thumb, 160 - width / 2, 125, width, 235)
            ctx.save()
            ctx.translate(640, 0)
            ctx.scale(-1, 1)
            ctx.drawImage(thumb, 160 - width / 2, 200, width, 235)
            ctx.restore()
          } else ctx.drawImage(img, (640 - w) / 2, (480 - h) / 2 + motion, w, h)
          requestAnimationFrame(draw)
        }
        draw()
        const starting = camera.start(video)
        release()
        await starting
        start = performance.now()
        await new Promise((resolve) => setTimeout(resolve, 7000))
        camera.stop()
        results.stopped = !feed.active && video.srcObject === null
        return results
      },
      { mode, fixtures },
    )
    await page.close()
    const { ms, ...summary } = result
    console.log(mode, {
      ...summary,
      workers,
      frames: ms.length,
      medianMs: ms.sort((a, b) => a - b)[Math.floor(ms.length / 2)],
    })
    assert.equal(workers, mode === 'worker' ? 2 : mode === 'bitmap' ? 1 : 0)
    assert.ok(
      result.prewarmPrivate &&
        result.denied &&
        result.cancelled &&
        result.lateStreamStopped &&
        result.stopped,
    )
    assert.deepEqual(result.errors, [])
    assert.ok(result.pairs && result.fists && result.arms && result.palms)
    assert.ok(result.beats.length >= 4 && result.beats.includes('up') && result.beats.includes('down'))
  }
} finally {
  await browser?.close()
  await server?.close()
  await rm(outDir, { recursive: true, force: true })
}
