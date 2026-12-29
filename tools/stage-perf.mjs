// Local production diagnostic. WebGL readback forces completion to measure combined
// CPU submission and GPU time. Never run this probe in the app itself.
import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
const base = process.argv[2] ?? 'http://127.0.0.1:4321/'
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(base).hostname))
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu'] })
const stats = (arr) => {
  arr.sort((a, b) => a - b)
  const q = (p) => +arr[Math.ceil(p * arr.length) - 1].toFixed(2)
  return { median: q(0.5), p95: q(0.95) }
}
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Page.enable')
  await cdp.send('Performance.enable')
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + instrument.toString() + ')()' })
  const failures = []
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') failures.push(m.text())
  })
  await page.goto(base)
  await page.getByText('Start conducting', { exact: true }).first().click()
  await page.waitForFunction(() => window.stageMetrics.first)
  const manual = page.getByRole('button', { name: 'Manual', exact: true })
  if (await manual.isVisible()) await manual.click()
  await page.getByRole('button', { name: 'Begin practice', exact: true }).click()
  await page.waitForFunction(
    () => document.querySelector('.room.playing') && !document.querySelector('.countdown'),
  )
  await page.evaluate(() => {
    window.stageMetrics.collect = true
  })
  await page.waitForFunction(() => window.stageMetrics.frames.length >= 100, undefined, { timeout: 30000 })
  const { frames, first, renderer } = await page.evaluate(() => window.stageMetrics)
  const active = frames.slice(20, 100)
  assert.deepEqual(failures, [])
  assert.equal(active.length, 80)
  for (const frame of active) {
    assert.equal(frame.size, 1280 * 800)
    assert(frame.calls >= 1 && frame.tris > 0)
    assert.equal(frame.calls, active[0].calls)
    assert.equal(frame.tris, active[0].tris)
  }
  const gpuSamples = active.map((f) => f.gpu).filter(Number.isFinite)
  const cpu = await cdp.send('Performance.getMetrics')
  console.log(
    JSON.stringify({
      version: browser.version(),
      renderer,
      first,
      samples: active.length,
      calls: active[0].calls,
      tris: active[0].tris,
      ms: stats(active.map((f) => f.ms)),
      gpu: gpuSamples.length ? stats(gpuSamples) : null,
      gpuSamples: gpuSamples.length,
      heapMB: +(cpu.metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1e6).toFixed(2),
    }),
  )
} finally {
  await browser.close()
}

function instrument() {
  const metrics = (window.stageMetrics = { frames: [] })
  const original = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (...args) {
    const start = performance.now()
    const gl = original.apply(this, args)
    if (args[0] !== 'webgl2' || !this.classList.contains('stage') || !gl || metrics.renderer) return gl
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    metrics.renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    metrics.start = start
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const items = []
    let query = null
    const clear = gl.clear
    gl.clear = function (...args) {
      if (!query && timer && metrics.collect) {
        query = gl.createQuery()
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
      }
      return clear.apply(this, args)
    }
    const p = new Uint8Array(4)
    let tris = 0,
      calls = 0
    for (const [name, idx, instances] of [
      ['drawArrays', 2],
      ['drawElements', 1],
      ['drawArraysInstanced', 2, 3],
      ['drawElementsInstanced', 1, 4],
    ]) {
      const draw = gl[name]
      gl[name] = function (...params) {
        calls++
        if (params[0] === gl.TRIANGLES) tris += ((params[instances] ?? 1) * params[idx]) / 3
        return draw.apply(this, params)
      }
    }
    metrics.endFrame = (t) => {
      if (!calls) return
      if (query) gl.endQuery(timer.TIME_ELAPSED_EXT)
      if (!metrics.first || metrics.collect) {
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p)
        const end = performance.now()
        if (!metrics.first) metrics.first = +(end - start).toFixed(2)
        if (metrics.collect) {
          const frame = { ms: end - t, calls, tris, size: gl.drawingBufferWidth * gl.drawingBufferHeight }
          metrics.frames.push(frame)
          if (query) {
            if (gl.getParameter(timer.GPU_DISJOINT_EXT))
              items.splice(0).forEach((i) => gl.deleteQuery(i.query))
            while (items.length && gl.getQueryParameter(items[0].query, gl.QUERY_RESULT_AVAILABLE)) {
              const done = items.shift()
              done.frame.gpu = gl.getQueryParameter(done.query, gl.QUERY_RESULT) / 1e6
              gl.deleteQuery(done.query)
            }
            items.push({ query, frame })
            query = null
          }
        }
      }
      tris = calls = 0
    }
    return gl
  }
  const raf = window.requestAnimationFrame
  window.requestAnimationFrame = (f) =>
    raf((t) => {
      const start = performance.now()
      f(t)
      metrics.endFrame?.(start)
    })
}
