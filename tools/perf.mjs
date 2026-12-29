// Independent browser probes. Run against a production build served on loopback.
// node tools/perf.mjs http://127.0.0.1:4311/ 5 .tmp/before.json
import assert from 'node:assert/strict'
import { existsSync, writeFileSync } from 'node:fs'
import { cpus, arch, platform } from 'node:os'
import { chromium } from 'playwright'
import { median, round, summarize } from './perf-summary.mjs'

const [url = 'http://127.0.0.1:4311/', count = '5', file] = process.argv.slice(2)
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname))
const iterations = Number(count)
assert.ok(Number.isInteger(iterations) && iterations > 0)
const viewport = { width: 1366, height: 820 }
const network = {
  offline: false,
  latency: 40,
  downloadThroughput: 20_000_000 / 8,
  uploadThroughput: 10_000_000 / 8,
}
const browser = await chromium.launch({
  args: ['--enable-gpu'],
  channel: existsSync(chromium.executablePath()) ? undefined : 'chrome',
})
const metadata = {
  browser: browser.version(),
  cpu: cpus()[0].model,
  platform: platform(),
  arch: arch(),
  viewport,
  network,
}
const runs = []
function probe() {
  const state = (window.podiumBench = { cues: [], frames: [] })
  let ctx
  window.AudioContext = new Proxy(AudioContext, {
    construct(target, args) {
      ctx = Reflect.construct(target, args)
      state.rate = ctx.sampleRate
      state.baseMs = ctx.baseLatency * 1000
      state.outputMs = ctx.outputLatency * 1000
      return ctx
    },
  })
  window.addEventListener(
    'keydown',
    (e) => {
      if (!e.key.startsWith('Arrow')) return
      state.cues.push({ at: ctx.currentTime, starts: [] })
    },
    true,
  )
  const originalStart = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (...args) {
    const last = state.cues.at(-1)
    if (last && this.context === ctx) last.starts.push((args[0] - last.at) * 1000)
    return originalStart.apply(this, args)
  }
  const marks = {}
  window.addEventListener(
    'click',
    (e) => {
      const text = e.target.closest('button')?.textContent.trim()
      if (text === 'Start conducting') marks.setup = performance.now()
      if (text === 'Start concert') marks.count = performance.now()
    },
    true,
  )
  const observer = new MutationObserver(() => {
    if (
      marks.setup &&
      !state.setupMs &&
      document.querySelector('.room.setup button:not(:disabled)') &&
      [...document.querySelectorAll('.room.setup button')].some(
        (b) => b.textContent.trim() === 'Concert mode' && !b.disabled,
      )
    ) {
      state.setupMs = performance.now() - marks.setup
    }
    if (marks.count && document.querySelector('.countdown')) {
      state.countInMs = performance.now() - marks.count
      observer.disconnect()
    }
  })
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['disabled'],
  })
  // Count actual WebGL submissions per animation frame, including instanced draws.
  let frame
  const raf = window.requestAnimationFrame
  window.requestAnimationFrame = (callback) =>
    raf.call(window, (t) => {
      if (!frame || frame.t !== t) frame = { t, calls: 0 }
      callback(t)
    })
  const proto = WebGL2RenderingContext.prototype
  for (const fn of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const draw = proto[fn]
    proto[fn] = function (...args) {
      if (frame) {
        if (!state.gpu) {
          const ext = this.getExtension('WEBGL_debug_renderer_info')
          state.gpu = ext ? this.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'Unknown'
        }
        if (state.cues.length && ++frame.calls === 1) state.frames.push(frame)
      }
      return draw.apply(this, args)
    }
  }
}
async function run() {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 })
  try {
    const page = await ctx.newPage()
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', network)
    await cdp.send('Performance.enable')
    const requests = new Map()
    let zero
    cdp.on('Network.requestWillBeSent', (e) => {
      if (!e.request.url.startsWith('http')) return
      zero ??= e.timestamp
      requests.set(e.requestId, { path: new URL(e.request.url).pathname, bytes: 0 })
    })
    cdp.on('Network.dataReceived', (e) => {
      const r = requests.get(e.requestId)
      if (r && e.timestamp - zero <= 3) r.bytes += e.encodedDataLength
    })
    cdp.on('Network.loadingFinished', (e) => {
      const r = requests.get(e.requestId)
      if (r && e.timestamp - zero <= 3) r.bytes = e.encodedDataLength
    })
    await page.addInitScript(probe)
    await page.goto(url)
    const button = (name) => page.getByRole('button', { name, exact: true })
    await button('Start conducting').waitFor()
    await page.waitForFunction(() => performance.now() >= 3050)
    const homeResources = [...requests.values()].filter((r) => r.bytes)
    const homeBytes = homeResources.reduce((s, r) => s + r.bytes, 0)
    const fcpMs = await page.evaluate(
      () => performance.getEntriesByName('first-contentful-paint')[0].startTime,
    )
    await button('Start conducting').click()
    await button('Concert mode').click()
    await button('Manual').click()
    await button('Start concert').click()
    await page.locator('.countdown').waitFor()
    await page.locator('.countdown').waitFor({ state: 'detached' })
    const taskTime = async () =>
      (await cdp.send('Performance.getMetrics')).metrics.find((x) => x.name === 'TaskDuration').value
    const taskStart = await taskTime()
    const time = performance.now()
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press(['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp'][i % 4])
      await page.waitForTimeout(Math.max(0, time + ((i + 1) * 60000) / 84 - performance.now()))
    }
    const busyPct = round((((await taskTime()) - taskStart) * 100_000) / (performance.now() - time))
    const state = await page.evaluate(() => window.podiumBench)
    const { setupMs, countInMs, frames, cues, gpu, rate, baseMs, outputMs } = state
    assert.deepEqual(errors, [])
    assert.ok(setupMs > 0 && countInMs > 0, 'Missing setup or count-in DOM timing')
    assert.ok(frames.length > 2, 'No animated WebGL stage')
    assert.equal(cues.length, 8)
    assert.ok(
      cues.every((c) => c.starts.length),
      'Missing sampled instrument cue (fallback or missed beat)',
    )
    const cueMs = cues.map((c) => round(Math.min(...c.starts)))
    const drawCalls = median(frames.map((f) => f.calls))
    const fps = round((1000 * (frames.length - 1)) / (frames.at(-1).t - frames[0].t))
    const streak = Number(await page.locator('.scoreboard b').last().innerText())
    return {
      homeBytes,
      setupMs: round(setupMs),
      countInMs: round(countInMs),
      drawCalls,
      cueMs,
      streak,
      fps,
      busyPct,
      fcpMs,
      gpu,
      rate,
      baseMs,
      outputMs,
      homeResources,
    }
  } finally {
    await ctx.close()
  }
}
try {
  console.log(metadata)
  for (let i = 0; i < iterations; i++) {
    const row = await run()
    runs.push(row)
    const { homeResources, ...numbers } = row
    console.log(i + 1, numbers)
  }
  const summary = summarize(runs)
  console.table(summary)
  if (file) writeFileSync(file, JSON.stringify({ metadata, runs, summary }, null, 2) + '\n')
} finally {
  await browser.close()
}
