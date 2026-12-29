import { chromium, firefox, webkit } from 'playwright'
import { existsSync } from 'node:fs'

// Pick the engine for the end-to-end checks. The CDP benchmarks pin their own browser.
export function launchBrowser(args = []) {
  const engine = process.env.PODIUM_BROWSER ?? 'chromium'
  if (engine === 'webkit') return webkit.launch()
  if (engine === 'firefox') return firefox.launch()
  if (engine !== 'chromium') throw Error('PODIUM_BROWSER must be chromium, webkit or firefox')
  return chromium.launch({
    channel: existsSync(chromium.executablePath()) ? undefined : 'chrome',
    args,
  })
}
