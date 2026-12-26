import { chromium } from 'playwright-core'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { statSync, mkdirSync } from 'node:fs'
import express from 'express'
import { Store } from '../server/store.ts'
import { createApp } from '../server/app.ts'

const store = new Store(':memory:')
const { app, server, hub } = createApp(store)
app.use(express.static('dist'))
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const address = server.address()
assert.ok(address && typeof address === 'object')
const url = 'http://127.0.0.1:' + address.port
const browser = await chromium.launch({
  channel: process.env.BROWSER || 'msedge',
  headless: true,
  // Keep Chromium's simulated capture clock running even with an occluded headless window.
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--disable-gpu',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
  ],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } })
const errors: string[] = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') console.log(m.text().slice(0, 200))
})
page.setDefaultTimeout(18000)
const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
mkdirSync('tmp', { recursive: true })
try {
  await page.goto(url + '/?studio')
  await page.waitForSelector('.studio')
  for (const width of [320, 390, 810, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1080 })
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth), 'Overflow at ' + width)
  }
  await click('Camera')
  await click('Start recording')
  await page.locator('.recording').waitFor()
  await page.waitForTimeout(8000)
  await click('Stop recording')
  await click('Disconnect')
  await page.locator('.clip').first().waitFor({ timeout: 5000 })
  const [download] = await Promise.all([page.waitForEvent('download'), click('Download')])
  const file = await download.path()
  assert.ok(file && statSync(file).size > 1000)
  await page.locator('input[type=file]').setInputFiles(file)
  await page.getByText('Local video', { exact: true }).waitFor()
  await page.waitForFunction(() => document.querySelector('video')!.currentTime > 0)
  await click('Disconnect')
  console.log('Camera, local recording, download and playback passed')
  await click('Test feed')
  await page.getByLabel(/Auto-apply/).check()
  await click('Start reading')
  await page.waitForTimeout(5000)
  console.log('OCR:', await page.locator('.readerStatus').innerText())
  await page.screenshot({ path: 'tmp/studio.png', fullPage: true })
  await page.waitForFunction(() => document.querySelector('.bug b')?.textContent === '1/0')
  console.log('Score updated by OCR')
  await page.screenshot({ path: 'tmp/studio-scored.png', fullPage: true })
  await click('Stop reading')
  await click('Full frame')
  await click('Umpire signals')
  await click('Start reading')
  await page.getByText(/Frame one umpire with both arms/).waitFor()
  await click('Stop reading')
  await click('Disconnect')
  await click('Match settings')
  await page.getByLabel('Batting team').fill('East')
  await click('Save score')
  await click('Ask the match')
  await click('What’s the score?')
  await page.locator('.answer').filter({ hasText: 'East 1/0' }).waitFor()
  await click('Close')
  await click('Log in to publish')
  await click('New here? Sign up')
  await page.getByLabel('Name', { exact: true }).fill('Producer')
  await page.getByLabel('Email').fill('producer@example.org')
  await page.getByLabel('Password').fill('local-demo')
  await click('Create account')
  await click('Publish score')
  const link = await page.getByLabel('Overlay link', { exact: true }).inputValue()
  const viewer = await browser.newPage()
  await viewer.goto(link)
  await viewer.getByText('East').waitFor()
  await click('+6')
  await viewer.getByText('7/0').waitFor()
  await click('Undo')
  await viewer.getByText('1/0').waitFor()
  await click('Stop overlay')
  await viewer.locator('.bug').waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
  console.log('Pose model, score changes, OBS view, undo and link revocation passed')
} catch (e) {
  console.log((await page.locator('body').innerText()).slice(0, 1200), errors)
  await page.screenshot({ path: 'tmp/studio-error.png', fullPage: true })
  throw e
} finally {
  await browser.close()
  hub.close()
  server.close()
  store.db.close()
}
