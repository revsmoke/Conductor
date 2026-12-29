/** Standalone browser checks. Run from the repository root with node tools/stage/check.mjs. */
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  logLevel: 'error',
  cacheDir: 'node_modules/.stage-check',
  server: { host: '127.0.0.1', port: 0 },
})
let browser
try {
  await server.listen()
  const base = server.resolvedUrls.local[0]
  browser = await chromium.launch({
    channel: process.env.STAGE_BROWSER || 'chrome',
    args: ['--enable-webgl', '--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1430, height: 892 } })
  const failures = []
  page.on('pageerror', (error) => failures.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(message.text())
  })
  await page.route('**/stage-check', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><link rel="icon" href="data:,"><body style="margin:0"><canvas style="width:100vw;height:100vh"></canvas>',
    }),
  )
  await page.goto(base + 'stage-check')
  await page.evaluate(async () => {
    const { createStage } = await import('/src/stage/index.ts')
    const draw = WebGL2RenderingContext.prototype.drawElementsInstanced
    window.frames = new Set()
    WebGL2RenderingContext.prototype.drawElementsInstanced = function (...args) {
      window.frames.add(document.timeline.currentTime)
      return draw.apply(this, args)
    }
    window.openHall = (n) => {
      const canvas = document.querySelector('canvas')
      const stage = createStage(canvas, n)
      const pulse = () => stage.beat(0.86, { strings: 0.77, woodwinds: 0.1, brass: 0.3, percussion: 0.16 })
      const timer = setInterval(pulse, 480)
      window.frames.clear()
      stage.setPlaying(true)
      stage.setDynamics(0.79)
      pulse()
      window.closeHall = () => {
        clearInterval(timer)
        stage.dispose()
        window.frames.clear()
      }
    }
  })
  if (process.argv.includes('--capture')) await page.setViewportSize({ width: 1920, height: 1080 })
  for (const venue of [0, 1, 2, 3]) {
    await page.evaluate((n) => window.openHall(n), venue)
    await page.waitForFunction(() => window.frames.size > 5)
    if (venue === 0 && process.argv.includes('--capture')) {
      // Capture synchronously inside the drawing frame to avoid a cleared GPU buffer.
      const uri = await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            let tries = 0
            const shot = () => {
              const canvas = document.querySelector('canvas')
              const image = canvas.toDataURL('image/webp', 0.87)
              if (image.length > 120000) resolve(image)
              else if (++tries > 60) reject(new Error('Could not read stage frame'))
              else requestAnimationFrame(shot)
            }
            requestAnimationFrame(shot)
          }),
      )
      await writeFile('public/stage/house.webp', Buffer.from(uri.split(',')[1], 'base64'))
    }
    if (venue === 0) {
      const fps = await page.evaluate(async () => {
        window.frames.clear()
        const start = performance.now()
        await new Promise((r) => setTimeout(r, 2200))
        return (1000 * window.frames.size) / (performance.now() - start)
      })
      console.log('Stage-only frame rate', fps.toFixed(1))
      await page.setViewportSize({ width: 375, height: 812 })
      await page.waitForFunction(() => document.querySelector('canvas').width <= 375)
      await page.evaluate(async () => {
        const canvas = document.querySelector('canvas')
        const context = canvas.getContext('webgl2')
        const ext = context.getExtension('WEBGL_lose_context')
        if (!ext) throw new Error('This browser cannot emulate context loss')
        ext.loseContext()
        await new Promise((r) => canvas.addEventListener('webglcontextlost', r, { once: true }))
        window.frames.clear()
        await new Promise((r) => setTimeout(r, 250))
        if (window.frames.size) throw new Error('Still drawing while context lost')
        ext.restoreContext()
      })
      await page.waitForFunction(() => window.frames.size > 2)
      await page.setViewportSize({ width: 1430, height: 892 })
    }
    await page.evaluate(() => window.closeHall())
    await page.waitForTimeout(140)
    assert.equal(await page.evaluate(() => window.frames.size), 0)
  }
  await page.evaluate(() => {
    document.querySelector('canvas').getContext = () => null
    window.openHall(0)
  })
  await page.waitForFunction(() =>
    document.querySelector('canvas').style.background.includes('/stage/house.webp'),
  )
  assert((await page.request.get(base + 'stage/house.webp')).ok())
  await page.evaluate(() => window.closeHall())
  assert.deepEqual(failures, [])
  console.log('All halls, portrait resize, context recovery, cleanup and WebGL fallback passed')
} finally {
  await browser?.close()
  await server.close()
}
