import { chromium } from 'playwright'

const TARGET = process.argv[2] || 'http://127.0.0.1:4173/#planet'
const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

const browser = await chromium.launch({
  headless: true,
  executablePath: chrome,
  args: ['--use-gl=swiftshader', '--ignore-gpu-blocklist'],
})

const page = await browser.newPage()
const glb = []
const errors = []
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text())
})
page.on('pageerror', (err) => errors.push(String(err)))
page.on('response', (res) => {
  const url = res.url()
  if (/models\/houses\/.*\.glb/.test(url)) {
    glb.push({ url, status: res.status(), type: res.headers()['content-type'] })
  }
})

await page.goto(TARGET.replace(/#.*$/, ''), { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForTimeout(800)

const guest = page.getByRole('button', { name: /Look around as a guest/i })
if (await guest.count()) {
  await guest.first().click()
  await page.waitForTimeout(800)
}

await page.evaluate(() => {
  location.hash = 'planet'
})
await page.waitForTimeout(6000)

const town = await page.evaluate(() => window.__pwbTown ?? null)
const body = await page.evaluate(() => document.body?.innerText?.slice(0, 1200) || '')

console.log(
  JSON.stringify(
    {
      target: TARGET,
      glb,
      town,
      errors: errors.slice(0, 25),
      bodyHasHouses: /houses/i.test(body),
      bodyHouseLine: body
        .split('\n')
        .map((l) => l.trim())
        .find((l) => /\d+\s+houses/i.test(l)),
    },
    null,
    2,
  ),
)

await page.screenshot({ path: 'scripts/houses-verify.png', fullPage: false })
await browser.close()

const okGlb = glb.length >= 3 && glb.every((g) => g.status === 200)
const okTown =
  town &&
  town.modelStatus === 'ready' &&
  town.placeholderHouses === 0 &&
  town.landHouses > 0 &&
  town.waterHouses > 0 &&
  town.mountainHouses > 0
if (!okGlb || !okTown) process.exitCode = 1
