// Exercise every score's actual sample bank on a throttled main thread.
import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createApp } from '../server.mjs'
const dir = await mkdtemp(join(tmpdir(), 'podium-sound-'))
let server, browser
try {
  await build({
    configFile: false,
    build: {
      outDir: dir,
      copyPublicDir: false,
      emptyOutDir: false,
      rolldownOptions: {
        input: 'src/audio/index.ts',
        preserveEntrySignatures: 'strict',
        output: { entryFileNames: 'assets/sound.js' },
      },
    },
    logLevel: 'warn',
  })
  const { cp } = await import('node:fs/promises')
  await cp(resolve('public/audio'), join(dir, 'audio'), { recursive: true })
  await writeFile(join(dir, 'index.html'), '<button>Start</button>')
  server = await createApp(() => {}, dir)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  browser = await chromium.launch({ channel: existsSync(chromium.executablePath()) ? undefined : 'chrome' })
  const page = await browser.newPage()
  const cdp = await page.context().newCDPSession(page)
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.click('button')
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  const report = await page.evaluate(async () => {
    const { Orchestra, pieces, concertLead } = await import('/assets/sound.js')
    const mix = new Orchestra()
    await mix.preload()
    await mix.start()
    mix.setVolume(0)
    const original = AudioBufferSourceNode.prototype.start
    const margins = []
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.context === mix.output().context) margins.push((args[0] - this.context.currentTime) * 1000)
      return original.apply(this, args)
    }
    let beats = 0
    for (const p of pieces) {
      for (let i = 0; i < p.notes.length; i++) {
        mix.playBeat(p, i, mix.now() + concertLead, p.bpm * 1.15, 0.85)
        beats++
        await new Promise((r) => setTimeout(r, 32))
        mix.stop()
      }
    }
    const rate = mix.output().context.sampleRate
    await mix.close()
    return {
      rate,
      beats,
      voices: margins.length,
      late: margins.filter((m) => m < 0).length,
      minMs: Math.min(...margins),
      p01Ms: margins.sort((a, b) => a - b)[Math.floor(margins.length * 0.01)],
    }
  })
  console.log(report)
  assert.ok(report.voices > report.beats)
  assert.ok(report.late <= report.voices * 0.01)
} finally {
  await browser?.close()
  server?.close()
  await rm(dir, { force: true, recursive: true })
}
