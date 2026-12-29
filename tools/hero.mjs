// Run against a server with built assets. Advance idle timers, keeping real image loads and CSS fades.
import assert from 'node:assert/strict'
import { launchBrowser } from './test-browser.mjs'

const url = process.argv[2] ?? 'http://localhost:3000/'
const browser = await launchBrowser()
const errors = []
const original = '/art/joy.webp'
const desktop = { width: 1440, height: 900 }
const phone = { width: 390, height: 844 }

async function open(reducedMotion) {
  const page = await browser.newPage({ viewport: desktop, reducedMotion })
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.clock.install()
  return page
}

function portrait() {
  const layers = [...document.querySelectorAll('.hero-image')].map((e) => getComputedStyle(e))
  const visible = layers.filter((s) => Number(s.opacity) > 0 && s.backgroundImage !== 'none')
  if (visible.some((s) => Number(s.opacity) < 1)) return 'fading'
  const src = visible.at(-1)?.backgroundImage.match(/url\("([^"]+)"\)/)?.[1]
  return src && new URL(src, location.href).pathname
}

try {
  const still = await open('reduce')
  const visits = []
  for (let i = 0; i <= 6; i++) {
    if (i) await still.reload()
    else await still.goto(url)
    await still.locator('.hero-image').first().waitFor()
    const src = await still.evaluate(portrait)
    assert.ok(src?.endsWith('.webp'), 'Expected a static portrait on visit ' + (i + 1))
    visits.push(src)
    await still.evaluate(async (src) => {
      const image = new Image()
      image.src = src
      await image.decode()
    }, src)
    if (i === 0) {
      await still.clock.fastForward(30000)
      assert.equal(await still.evaluate(portrait), original, 'Reduced motion should disable automatic fades')
    }
    for (const size of [desktop, phone]) {
      await still.setViewportSize(size)
      assert.ok(await still.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      if (process.env.PODIUM_SHOTS)
        await still.locator('.hero').screenshot({ path: `.tmp/hero-${i}-${size.width}.png` })
    }
  }
  assert.equal(visits[0], original)
  assert.equal(new Set(visits.slice(0, 6)).size, 6, 'Cycle through all six portraits before repeating')
  assert.equal(visits[6], original)
  assert.equal(await still.locator('.portraits button').count(), 6, 'Hide autoplay under reduced motion')
  await still.close()
  console.log('Passed six distinct portraits, wraparound, reduced motion and phone layouts.', visits)

  const live = await open('no-preference')
  const requests = []
  live.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (visits.includes(path)) requests.push(path)
  })
  // Let the first painting decode and the viewport observer arm the visible-time
  // timer before advancing the synthetic clock.
  await live.goto(url, { waitUntil: 'networkidle' })
  await live.locator('.hero-image').first().waitFor()
  await live.clock.fastForward(3000)
  assert.deepEqual(requests, [original], 'Only the original should load at startup')
  await live.clock.fastForward(11000)
  await live.waitForFunction(() =>
    [...document.querySelectorAll('.hero-image')].some((el) => {
      const opacity = Number(getComputedStyle(el).opacity)
      return opacity > 0 && opacity < 1
    }),
  )
  await live.waitForFunction(
    () => document.querySelector('.hero').getAnimations({ subtree: true }).length === 0,
  )
  assert.equal(await live.evaluate(portrait), visits[1])

  const blocked = Promise.withResolvers()
  await live.route('**' + visits[2], (route) => blocked.resolve(route), { times: 1 })
  const next = live.waitForRequest('**' + visits[2])
  await live.clock.fastForward(15000)
  await next
  assert.equal(await live.evaluate(portrait), visits[1], 'Keep the last portrait while loading')
  await (await blocked.promise).abort()
  await live.waitForTimeout(150)
  assert.equal(await live.evaluate(portrait), visits[1], 'Keep the last portrait on failure')

  const controls = live.getByRole('group', { name: 'Concert portraits' })
  const pause = controls.getByRole('button', { name: 'Pause portrait rotation' })
  const resume = controls.getByRole('button', { name: 'Resume portrait rotation' })
  await pause.click()
  await live.clock.fastForward(30000)
  assert.equal(await live.evaluate(portrait), visits[1])
  for (const width of [1440, 1024, 741, 390, 320]) {
    await live.setViewportSize({ width, height: 844 })
    const reachable = await controls.locator('button').evaluateAll((buttons) =>
      buttons.every((btn) => {
        const { x, y, width, height } = btn.getBoundingClientRect()
        return btn.contains(document.elementFromPoint(x + width / 2, y + height / 2))
      }),
    )
    assert.ok(reachable, 'Portrait controls obstructed at width ' + width)
    if (process.env.PODIUM_SHOTS)
      await live.locator('.hero').screenshot({ path: `.tmp/hero-controls-${width}.png` })
  }
  const choice = controls.locator('button[aria-pressed]').nth(4)
  await choice.click()
  await controls.locator('button:nth-child(5)[aria-pressed="true"]').waitFor()
  await live.locator('.hero-image.entering').waitFor({ state: 'detached' })
  assert.equal(await live.evaluate(portrait), visits[4], 'Allow manual selection while paused')
  await live.reload()
  await resume.waitFor()
  await live.clock.fastForward(30000)
  assert.equal(await live.evaluate(portrait), visits[5], 'Pause should persist across visits')
  await resume.click()
  await pause.waitFor()
  await live.getByRole('link', { name: 'Academy' }).click()
  await live.locator('.hero').waitFor({ state: 'detached' })
  const count = requests.length
  await live.clock.fastForward(30000)
  assert.equal(requests.length, count, 'Stop fetching when the player leaves the home page')
  assert.deepEqual(errors, [])
  console.log('Passed initial transfer, crossfade, failed image, pause, manual selection and navigation.')
} finally {
  await browser.close()
}
