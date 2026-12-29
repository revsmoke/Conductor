// Run against an existing production server. This uses a clean browser profile.
import { chromium, webkit } from 'playwright'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser =
  process.env.PODIUM_BROWSER === 'webkit'
    ? await webkit.launch()
    : await chromium.launch({
        channel: existsSync(chromium.executablePath()) ? undefined : 'chrome',
      })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 820 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const click = async (t) => page.getByText(t, { exact: true }).first().click()
  await page.goto(process.argv[2] || 'http://localhost:3000/')
  assert.match(await page.title(), /^The Podium/)
  await page.getByRole('button', { name: 'The Podium', exact: true }).waitFor()
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://thepodium.fun/')
  await click('Preview')
  await page.waitForTimeout(700)
  await click('Stop')
  await click('Start conducting')
  await click('Concert mode')
  await click('Manual')
  await click('Start concert')
  await page.waitForSelector('.countdown', { state: 'visible' })
  await page.waitForFunction(() => !document.querySelector('.countdown'))
  for (const key of ['Down', 'Left', 'Right', 'Up']) {
    await page.keyboard.press('Arrow' + key)
    await page.waitForTimeout(680)
  }
  assert.equal(await page.locator('.scoreboard b').last().innerText(), '4')
  await page.keyboard.press('Escape')
  await click('Resume')
  await page.waitForSelector('.countdown', { state: 'visible' })
  await page.keyboard.press('Escape')
  await click('Exit')
  await click('Academy')
  await click('Find the pulse')
  await click('Manual')
  await page.getByText('Start lesson').waitFor()
  for (const speed of ['0.65', '0.85', '1', '1.15']) {
    await page.selectOption('select', speed)
    assert.equal(await page.locator('select').inputValue(), speed)
  }
  await click('Start lesson')
  await page.waitForSelector('.countdown', { state: 'visible' })
  await page.waitForFunction(() => !document.querySelector('.countdown'))
  const t0 = Date.now()
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('ArrowDown')
    const next = t0 + ((i + 1) * 60000) / (66 * 1.15)
    await page.waitForTimeout(Math.max(0, next - Date.now()))
  }
  await page.waitForSelector('.results audio')
  assert.match(await page.locator('.results').innerText(), /16 \/ 16 beats/)
  const take = await page.locator('.results audio').getAttribute('src')
  await click('How scoring works')
  await page.getByRole('heading', { name: 'Read your score' }).waitFor()
  await click('0 ms')
  await click('Return to game')
  assert.equal(await page.locator('.results audio').getAttribute('src'), take)
  for (const [label, header] of [
    ['MIDI', 'MThd'],
    ['Audio', 'RIFF'],
  ]) {
    const [dl] = await Promise.all([page.waitForEvent('download'), click(label)])
    assert.equal(dl.suggestedFilename(), 'the-podium-joy.' + (label === 'MIDI' ? 'mid' : 'wav'))
    const bytes = await readFile(await dl.path())
    assert.equal(bytes.toString('ascii', 0, 4), header)
  }
  await click('Next lesson')
  await page.getByText('Conduct in four', { exact: true }).waitFor()
  await click('Back')
  await click('Progress')
  await page.reload()
  await page.getByText('Find the pulse', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Passed concert cues, pause and resume, tempo selection, 16 lesson beats, audio and MIDI downloads, and saved progress.',
  )
} finally {
  await browser.close()
}
