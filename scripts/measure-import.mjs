// Run with npm run bench:import. Each case starts with an empty browser profile.
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import { mkdir, writeFile, readFile } from 'node:fs/promises'

const server = await createServer({ configFile: 'vite.config.ts', server: { host: '127.0.0.1', port: 5298, strictPort: false } })
const results = []
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? (process.platform === 'win32' ? 'chrome' : undefined) })
  const heic = (await readFile('tests/fixtures/codec.heic')).toString('base64')
  for (const scenario of ['jpeg8', 'mixed50', 'offline50', 'memory2GB', 'heic']) {
    const page = await browser.newPage()
    if (scenario === 'memory2GB') await page.addInitScript(() => Object.defineProperty(navigator, 'deviceMemory', { value: 2 }))
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForSelector('.dropzone')
    await page.evaluate(async ({ scenario, heic }) => {
      const input = document.querySelector('input[type=file]')
      const transfer = new DataTransfer()
      const storage = await import('/src/lib/storage.ts')
      if (scenario === 'heic') {
        const plugins = await import('/src/lib/featurePlugins.ts')
        plugins.setPluginEnabled('heic', true)
        transfer.items.add(new File([Uint8Array.from(atob(heic), c => c.charCodeAt(0))], 'sample.heic', { type: 'image/heic' }))
      } else {
        const large = scenario === 'jpeg8' || scenario === 'memory2GB'
        const canvas = document.createElement('canvas')
        canvas.width = large ? 4000 : 800
        canvas.height = large ? 3000 : 600
        const ctx = canvas.getContext('2d')
        const pixels = ctx.createImageData(canvas.width, canvas.height)
        let seed = 5
        for (let i = 0; i < pixels.data.length; i += 4) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
          pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = seed >>> 24
          pixels.data[i + 3] = 255
        }
        ctx.putImageData(pixels, 0, 0)
        const formats = large ? ['jpeg'] : ['jpeg','png','webp']
        const blobs = await Promise.all(formats.map(ext => new Promise(resolve => canvas.toBlob(resolve, 'image/' + ext, .87))))
        for (let i = 0; i < (large ? 8 : 50); ++i) {
          const blob = blobs[i % blobs.length]
          transfer.items.add(new File([blob, String(i)], i + '.' + formats[i % formats.length], { type: blob.type }))
        }
        canvas.width = canvas.height = 1
      }
      input.files = transfer.files
      window.runSample = async () => {
        const count = transfer.files.length
        const result = { scenario, count, MiB: Math.round([...transfer.files].reduce((n,f) => n + f.size, 0) / 1048576 * 100) / 100 }
        const start = performance.now()
        const elapsed = () => Math.round(performance.now() - start)
        input.dispatchEvent(new Event('change', { bubbles: true }))
        while (!result.firstMs || !result.editableMs) {
          await new Promise(requestAnimationFrame)
          const img = document.querySelector('.structured-photo')
          if (img?.complete && img.naturalWidth) result.firstMs ??= elapsed()
          if (result.firstMs && document.querySelectorAll('.structured-hit').length === count && !document.querySelector('.import-status')) result.editableMs ??= elapsed()
          if (elapsed() > 90000 || document.querySelector('.import-status details')) throw Error(scenario + ': ' + document.querySelector('.import-status')?.innerText)
        }
        for (;;) {
          const state = await storage.loadStitchWorkspace('legacy')
          if (state.assets.length === count && state.draft?.blocks.length === count) break
          if (elapsed() > 120000) throw Error('Storage timeout ' + scenario)
          await new Promise(resolve => setTimeout(resolve, 80))
        }
        return { ...result, persistedMs: elapsed() }
      }
    }, { scenario, heic })
    if (scenario === 'offline50') await page.context().setOffline(true)
    const result = await page.evaluate(() => window.runSample())
    results.push(result)
    console.log(result)
    await page.close()
  }
  await mkdir('test-results', { recursive: true })
  await writeFile('test-results/import-times.json', JSON.stringify({ browser: browser.version(), results }, null, 2))
} finally {
  await browser?.close()
  await server.close()
}
