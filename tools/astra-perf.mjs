// Explicit opt-in. Each trial sends one game-generated take to the configured coach.
import { chromium } from 'playwright'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
const [base, path, runs, confirm] = process.argv.slice(2)
if (confirm !== '--send-to-coach' || !path || !(+runs >= 1 && +runs <= 3))
  throw Error('Usage: node tools/astra-perf.mjs URL GAME_EXPORTED_JOY_WAV 1|2|3 --send-to-coach')
const take = await readFile(path)
assert.equal(take.toString('ascii', 0, 4), 'RIFF')
assert.equal(take.readUInt32LE(24), 24000)
const browser = await chromium.launch({
  channel: existsSync(chromium.executablePath()) ? undefined : 'chrome',
})
try {
  const results = []
  for (let i = 0; i < +runs; i++) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
    const dev = await page.context().newCDPSession(page)
    await dev.send('Network.enable')
    let status, serverTiming, bytes
    dev.on('Network.responseReceived', ({ response: r }) => {
      if (r.url.includes('/api/listen?')) {
        status = r.status
        serverTiming = r.headers['server-timing'] ?? r.headers['Server-Timing']
      }
    })
    page.on('request', async (r) => {
      if (r.url().includes('/api/listen?')) bytes = Number(await r.headerValue('content-length'))
    })
    await page.addInitScript((encoded) => {
      const bytes = Uint8Array.from(atob(encoded), (x) => x.charCodeAt(0))
      const NativeBlob = Blob
      // Fix the WAV before any compression. The rest of the results UI is unmodified.
      window.Blob = class extends NativeBlob {
        constructor(parts, opts) {
          super(opts?.type === 'audio/wav' ? [bytes] : parts, opts)
        }
      }
    }, take.toString('base64'))
    await page.goto(new URL('#academy', base).href)
    const click = (t) => page.getByText(t, { exact: true }).first().click()
    await click('Find the pulse')
    await page.locator('.setup').waitFor()
    await page.getByRole('button', { name: 'Manual', exact: true }).click()
    await page.selectOption('select', '1.15')
    await click('Start lesson')
    await page.waitForSelector('.countdown')
    await page.waitForFunction(() => !document.querySelector('.countdown'))
    const t = Date.now()
    for (let j = 0; j < 16; j++) {
      await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(Math.max(0, t + ((j + 1) * 60000) / (66 * 1.15) - Date.now()))
    }
    await page.getByText('Ask Astra to listen', { exact: true }).waitFor()
    await page.evaluate(() => {
      const pane = document.querySelector('.listening')
      pane.addEventListener('click', () => (window.askStart = performance.now()), {
        once: true,
        capture: true,
      })
      new MutationObserver(() => {
        const text = pane.querySelector('p')?.innerText || ''
        const elapsed = Math.round(performance.now() - window.askStart)
        if (text.trim().split(/\s+/).length >= 3) window.first ??= elapsed
        if (text && !pane.querySelector('[aria-busy="true"]') && pane.getAttribute('aria-busy') !== 'true')
          window.end ??= elapsed
      }).observe(pane, { attributes: true, characterData: true, childList: true, subtree: true })
    })
    await click('Ask Astra to listen')
    await page.waitForFunction(
      () => window.end || document.querySelector('.listening')?.innerText.includes('unavailable'),
      null,
      { timeout: 62000 },
    )
    const data = await page.evaluate(() => ({
      first: window.first,
      end: window.end,
      text: document.querySelector('.listening p')?.innerText,
      accuracy: document.querySelector('.result-numbers')?.innerText.split('\n')[1],
    }))
    const result = { ...data, status, bytes, serverTiming }
    console.log(JSON.stringify(result))
    assert.equal(status, 200)
    assert.ok(result.text?.length > 20)
    results.push(result)
    await page.close()
  }
  const median = (k) => results.map((x) => x[k]).sort((a, b) => a - b)[Math.floor(results.length / 2)]
  console.log('median ms and bytes', median('first'), median('end'), median('bytes'))
} finally {
  await browser.close()
}
