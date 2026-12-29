// Run against a production build. Only the home rotation uses a synthetic clock.
// The score follows the real Web Audio clock in manual play with no coaching call.
import assert from 'node:assert/strict'
import { launchBrowser } from './test-browser.mjs'

const url = process.argv[2] ?? 'http://localhost:3000/'
const desktop = { width: 1366, height: 820 }
const phone = { width: 375, height: 812 }
const browser = await launchBrowser(['--enable-gpu'])
const failures = []
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const text = async (el) => (await el.textContent()).replace(/\s+/g, ' ').trim()
const save = async (page, name) => {
  if (process.env.PODIUM_SHOTS) await page.screenshot({ path: '.tmp/repertoire-' + name + '.png' })
}
async function open(reducedMotion) {
  const page = await browser.newPage({ viewport: desktop, reducedMotion })
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => failures.push(e.message))
  await page.route('**/api/listen*', (route) => {
    failures.push('Unexpected coaching request')
    return route.abort()
  })
  return page
}

async function rotation(beginners) {
  const page = await open('no-preference')
  await page.clock.install()
  await page.goto(url, { waitUntil: 'networkidle' })
  const title = page.locator('.hero h1')
  const original = await text(title)
  await button(page, 'Preview').click()
  await button(page, 'Stop').waitFor()
  await page.clock.fastForward(15000)
  assert.equal(await text(title), original, 'Preview must pin its piece')
  await button(page, 'Stop').click()
  await button(page, 'Settings').click()
  const pinned = await text(title)
  await page.clock.fastForward(15000)
  assert.equal(await text(title), pinned, 'Dialogs must pause rotation')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
  await page.clock.fastForward(15000)
  await page.waitForFunction(
    (before) => document.querySelector('.hero h1').textContent.replace(/\s+/g, ' ').trim() !== before,
    pinned,
  )
  const next = await text(title)
  assert.ok(beginners.includes(next) && pinned !== next)
  await button(page, 'Start conducting').click()
  assert.equal(await text(page.locator('.setup h1')), next, 'Launch the currently featured piece')
  await page.close()
  console.log('Passed idle rotation, preview and settings holds, and featured launch.')
}

async function inspectSheet(page, title, toggle = false, excerpt = false) {
  await button(page, 'Sheet music').click()
  const sheet = page.getByRole('dialog', { name: 'Sheet music' })
  const systems = sheet.locator('.sheet-page svg.staff-system')
  await systems.first().waitFor()
  await sheet.getByText(title, { exact: true }).first().waitFor()
  const count = Number((await text(sheet.locator('.sheet-meta'))).match(/(\d+) bars/)[1])
  const bars = await systems
    .locator('g[data-bar]')
    .evaluateAll((nodes) => nodes.map((el) => Number(el.dataset.bar)))
  assert.deepEqual(
    bars,
    Array.from({ length: count }, (_, i) => i + 1),
    title + ' bar order',
  )
  assert.equal(await sheet.locator('.sheet-mark').count(), Math.ceil(count / 4), title + ' Astra cues')
  assert.equal(await systems.locator('g[data-at]').first().getAttribute('data-at'), '0', title)
  if (excerpt) {
    const last = Number(await systems.locator('g[data-at]').last().getAttribute('data-at'))
    assert.ok(last >= 12 && last < 16, 'The lesson should only show its first four bars')
  }
  if (toggle) {
    const labels = systems.locator('text.staff-name')
    const hadNames = (await labels.count()) > 0
    await sheet.getByText('Note names', { exact: true }).click()
    await labels.first().waitFor({ state: hadNames ? 'detached' : 'visible' })
  }
  assert.ok(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), title + ' sheet overflow')
  await save(page, title.replace(/[^a-z]/gi, '') + '-' + page.viewportSize().width)
  await page.keyboard.press('Escape')
  await sheet.waitFor({ state: 'detached' })
}

async function listen(page) {
  await button(page, 'Sheet music').click()
  const sheet = page.getByRole('dialog', { name: 'Sheet music' })
  await sheet.getByLabel('Astra cues').uncheck()
  await sheet.locator('.sheet-mark').first().waitFor({ state: 'detached' })
  await sheet.getByLabel('Listening speed').selectOption('0.65')
  await button(sheet, 'Listen').click()
  await sheet.locator('svg[data-active="1"] rect.staff-cursor').waitFor()
  await sheet.getByLabel('Go to bar').selectOption('8')
  await sheet.locator('svg[data-active="32"] rect.staff-cursor').waitFor()
  await button(sheet, 'Pause').click()
  await button(sheet, 'Rewind').click()
  await sheet.locator('rect.staff-cursor').waitFor({ state: 'detached' })
  await button(sheet, 'Close').click()
}

async function catalog(page) {
  const hero = page.locator('.hero h1')
  const features = []
  for (let i = 0; i < 5; i++) {
    if (i) await page.reload()
    else await page.goto(url)
    features.push(await text(hero))
    await page.setViewportSize(i % 2 ? phone : desktop)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await save(page, 'hero-' + i)
  }
  assert.equal(features[0], 'Ode to Joy')
  assert.equal(features[4], features[0])
  await button(page, 'Next beginner piece').click()
  assert.equal(await text(hero), features[1])
  await listen(page)
  await button(page, 'Previous beginner piece').click()
  assert.equal(await text(hero), features[0])
  await page.getByRole('link', { name: 'Repertoire' }).click()
  await page.locator('.inner-page .score-card').first().waitFor()
  const titles = page.locator('.score-card .card-title')
  const pieces = await titles.allTextContents()
  assert.equal(pieces.length, 8)
  await page
    .locator('.score-card img')
    .evaluateAll((images) => Promise.all(images.map((img) => img.decode())))
  await button(page, 'Beginner').click()
  const beginners = await titles.allTextContents()
  assert.equal(beginners.length, 4)
  assert.deepEqual(features.slice(0, 4).sort(), beginners.sort())
  await button(page, 'All pieces').click()
  for (const [i, title] of pieces.entries()) {
    await page.setViewportSize(i % 2 ? phone : desktop)
    await button(page, 'Open ' + title).click()
    await inspectSheet(page, title, i === 0)
    await button(page, 'Close').click()
  }
  console.log('Passed four featured beginners, library artwork, eight scores and note-name toggle.')
  return beginners
}

async function start(page, name) {
  await button(page, 'Manual').click()
  await page.getByLabel('Follow score').check()
  await button(page, name).click()
  await page.locator('.countdown').waitFor()
  await page.locator('.countdown').waitFor({ state: 'detached' })
}

async function follow(page) {
  const title = 'Minuet in G'
  await button(page, 'Open ' + title).click()
  await button(page, 'Conduct').click()
  await inspectSheet(page, title, true)
  await button(page, 'Concert mode').click()
  await start(page, 'Start concert')
  const live = page.locator('.live-score')
  for (const [i, direction] of ['Down', 'Right', 'Up', 'Down'].entries()) {
    await page.keyboard.press('Arrow' + direction)
    await live.locator('svg[data-active="' + i + '"] rect.staff-cursor').waitFor()
    assert.equal(Number(await live.getAttribute('data-beat')), i)
    assert.equal(await page.locator('.song-progress').evaluate((el) => el.value), i + 1)
    await page.waitForTimeout(700)
  }
  assert.match(await page.locator('.cue-panel').innerText(), /Bar 2 of 16/i)
  await save(page, 'concert-phone')
  await button(page, 'Hide score').click()
  await live.waitFor({ state: 'hidden' })
  await page.setViewportSize(desktop)
  await button(page, 'Show score').click()
  await live.locator('svg[data-active="3"] rect.staff-cursor').waitFor()
  await save(page, 'concert-desktop')
  await page.keyboard.press('Escape')
  await button(page, 'Exit').click()
  console.log('Passed setup sheet, manual three-beat concert, bar change, live toggle and held cue.')

  await page.getByRole('link', { name: 'Academy' }).click()
  await page.getByText('Find the pulse', { exact: true }).first().click()
  await inspectSheet(page, 'Ode to Joy', false, true)
  await start(page, 'Start lesson')
  await live.locator('svg[data-active="1"] rect.staff-cursor').waitFor()
  await live.locator('svg[data-active="4"] rect.staff-cursor').waitFor()
  assert.match(await page.locator('.cue-panel').innerText(), /Bar 2 of 4/i)
  await save(page, 'lesson')
  console.log('Passed a 16-beat lesson excerpt and automatic score following across the barline.')
}

try {
  const page = await open('reduce')
  const beginners = await catalog(page)
  await follow(page)
  await page.close()
  await rotation(beginners)
  assert.deepEqual(failures, [])
} finally {
  await browser.close()
}
