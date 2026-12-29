import { expect, test } from '@playwright/test'
import { image, saved, tab } from './helpers'

const fixture = 'tests/fixtures/rotation.svg'
const turn = '.rotate-photo'
const choose = '.tool-tabs button'

test('quarter turns persist in the draft and modal changes are atomic', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(fixture)
  await page.locator('.structured-hit').click()
  const rotate = page.locator('.photo-quick ' + turn)
  const dialog = page.getByRole('dialog')
  await rotate.click()
  await expect(rotate.locator('span')).toHaveText('90°')
  await page.getByRole('button', { name: '添加图片文字' }).click()
  await dialog.locator(turn).click()
  await dialog.getByRole('textbox', { name: '文字内容', exact: true }).fill('不要保存')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(rotate.locator('span')).toHaveText('90°')
  await expect(page.locator('.structured-overlay')).toHaveCount(0)
  await saved(page)
  await page.reload()
  await expect(page.locator('.structured-photo')).toHaveAttribute('style', /rotate\(90deg\)/)
  await page.locator('.structured-hit').click()
  for (const angle of [180, 270, 0]) {
    await rotate.click()
    await expect(rotate.locator('span')).toHaveText(angle + '°')
  }
  await expect(page.locator('.structured-photo')).toHaveAttribute('style', /rotate\(0deg\)/)
})

test('cover drafts keep candidate edits and insertion across reload, switch, discard and undo', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles([image('one.svg'), image('two.svg')])
  await page.getByRole('button', { name: '保存长图', exact: true }).click()
  await expect(page.locator('[data-composition-id]')).toHaveCount(1)
  await page.locator('.studio-sidebar__footer .secondary-button').click()
  await expect(page.locator('[data-composition-id]')).toHaveCount(2)
  await page.locator(choose).nth(1).click()
  const bases = page.locator('.cover-options').first().getByRole('button')
  const photos = page.locator('.cover-options').last().getByRole('button')
  await bases.first().click()
  await photos.nth(1).click()
  await page.locator(turn).click()
  await page.locator('.cover-text-action').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: '文字内容', exact: true }).fill('封面草稿')
  await dialog.getByRole('button', { name: '完成' }).click()
  await photos.first().click()
  await photos.nth(1).click()
  const preview = page.locator('.photo-placement-preview')
  await expect(preview).toContainText('封面草稿')
  await page.locator('.cover-insert span').last().click()
  await expect(page.locator('.cover-insert').last()).toHaveAttribute('aria-pressed', 'true')
  await bases.last().click()
  await page.getByText('保留草稿并切换').click()
  await bases.first().click()
  await expect(page.getByText('本地封面草稿已保存')).toBeVisible()
  await page.reload()
  await page.locator(choose).nth(1).click()
  await expect(preview).toContainText('封面草稿')
  await expect(page.locator(turn + ' span')).toHaveText('90°')
  await expect(page.locator('.cover-insert').last()).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.cover-text-action').click()
  await dialog.locator('.danger-button').click()
  await expect(preview.locator('svg')).toHaveCount(0)
  await page.locator('.status-toast__action').click()
  await expect(preview).toContainText('封面草稿')
  await bases.last().click()
  await page.getByText('放弃修改并切换').click()
  await bases.first().click()
  await expect(preview.locator('svg')).toHaveCount(0)
})

test('locate explains hidden resources and clears the filter on request', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles([image('first.svg'), image('other.svg')])
  await page.locator('.search-field input').fill('other')
  await page.locator('.structured-hit').first().click()
  await page.getByText('定位到资源').click()
  await page.getByText('清除筛选并定位').click()
  await expect(page.locator('.resource-tile')).toHaveCount(2)
  await expect(page.locator('.search-field input')).toHaveValue('')
  await tab(page, '图层')
  await tab(page, '资源')
  await expect(page.locator('.resource-tile')).toHaveCount(2)
})

test('photo editor fits landscape and a reduced keyboard viewport with large type', async ({ page, isMobile }) => {
  test.skip(!isMobile)
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(image('LongName'.repeat(25) + '.svg'))
  await page.locator('.structured-hit').click()
  await page.locator('.photo-quick button').last().click()
  await page.addStyleTag({ content: '.photo-text-modal button, .photo-text-controls input { font-size: 19px }' })
  for (const [width, height] of [[390,844], [844,390], [390,440]]) {
    await page.setViewportSize({ width, height })
    await page.getByRole('dialog').getByRole('textbox', { name: '文字内容', exact: true }).focus()
    for (const selector of ['.photo-text-preview', '.photo-text-modal__footer .primary-button']) {
      const target = page.locator(selector)
      await expect(target).toBeInViewport({ ratio: 0.99 })
      // Account for subpixel rounding when Chromium reports the layout box.
      expect((await target.boundingBox())!.height, selector).toBeGreaterThanOrEqual(44 - 0.01)
    }
  }
})

test('transparent rotated preview, thumbnail and PNG match with light multiline text and a combined emoji', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(fixture)
  await page.locator('.structured-hit').click()
  await page.locator('.photo-quick button').last().click()
  const dialog = page.getByRole('dialog')
  await dialog.locator(turn).click()
  await dialog.getByRole('textbox', { name: '文字内容', exact: true }).fill('LIGHT 👍🏽\nSECOND')
  await dialog.locator('.art-style select').selectOption('twemoji-v17')
  await dialog.getByRole('button', { name: '完成' }).click()
  await page.getByRole('button', { name: '返回长图' }).click()
  await expect(page.locator('.structured-overlay image')).toHaveAttribute('href', /twemoji-v17\/1f44d-1f3fd/)
  await page.locator('.studio-sidebar__footer .primary-button').click()
  await expect(page.locator('[data-composition-id]')).toHaveCount(1)
  await page.addStyleTag({ content: '.structured-sheet { width:300px } .structured-hit::after {display:none}' })
  const shot = await page.locator('.structured-hit').screenshot()
  const samples = await page.evaluate(async (png) => {
    const storage = '/src/lib/storage.ts', exporter = '/src/lib/resourceExport.ts'
    const [item] = await (await import(storage)).loadSavedCompositions('legacy')
    const { blob } = await (await import(exporter)).exportResource(item, 'image/png')
    const measure = async (image: Blob) => {
      const bitmap = await createImageBitmap(image)
      const ctx = document.createElement('canvas').getContext('2d')!
      ctx.canvas.width = 180
      ctx.canvas.height = 240
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, 0, 0, 180, 240)
      const corners = [[20,20],[160,20],[20,220],[160,220]].map(([x,y]) => [...ctx.getImageData(x,y,1,1).data.slice(0,3)])
      const rows: number[] = [], pixels: number[] = []
      for (let y = 145; y < 221; y++) {
        const data = ctx.getImageData(34, y, 112, 1).data
        pixels.push(...data)
        if (y >= 174 && y <= 200 && data.some((v, i) => i % 4 === 0 && v > 195 && data[i+1] > 195 && data[i+2] > 195)) rows.push(y)
      }
      const lines = rows.filter((y,i) => !i || y - rows[i-1] > 2)
      return { corners, pixels, lines, ratio: bitmap.width / bitmap.height }
    }
    const output = await measure(blob)
    return Promise.all([new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))]), item.thumbnail, blob].map(async image => {
      const { pixels, ...metrics } = await measure(image)
      return { ...metrics, error: pixels.reduce((n,v,i) => n + Math.abs(v - output.pixels[i]), 0) / pixels.length }
    }))
  }, shot.toString('base64'))
  for (const sample of samples) {
    expect(sample.ratio).toBeCloseTo(0.75, 2)
    expect(sample.corners).toEqual([[56,34,85],[157,42,86],[255,255,255],[20,96,94]])
    expect(sample.lines).toHaveLength(2)
    sample.lines.forEach((y,i) => expect(Math.abs(y - samples[2].lines[i])).toBeLessThanOrEqual(2))
    expect(sample.error).toBeLessThan(6)
  }
})

test('touch targets and keyboard focus survive long names in every locale', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(image('Landscape'.repeat(22) + '.svg'))
  await expect(page.locator('.resource-tile')).toHaveCount(1)
  for (const locale of ['zh-CN','en','zh-TW']) {
    await page.locator('.language-select select').selectOption(locale)
    for (const selector of ['.dropzone','.studio-tabs button','.resource-tile__open','.resource-tile__eye','.resource-tile__add','.language-select select','.resource-sort-controls select']) {
      const button = page.locator(selector).first()
      await button.evaluate(el => el.scrollIntoView({ block: 'center' }))
      const measured = await button.evaluate(el => {
        const { left, right, top, bottom, width, height } = el.getBoundingClientRect()
        return { width, height, corners: [left+6, right-6].every(x => [top+6, bottom-6].every(y => el.contains(document.elementFromPoint(x,y)))) }
      })
      expect(measured.corners, selector + ' ' + locale).toBe(true)
      if (test.info().project.name === 'mobile') {
        expect(measured.width, selector).toBeGreaterThanOrEqual(44)
        expect(measured.height, selector).toBeGreaterThanOrEqual(44)
      }
    }
    await page.locator('.studio-tabs button').first().focus()
    await page.keyboard.press('Tab')
    await expect(page.locator('.studio-tabs button').nth(1)).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})

test('quota warning exports the current rotated canvas even when writes fail', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(fixture)
  await expect(page.locator('.resource-tile')).toHaveCount(1)
  await saved(page)
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction
    IDBDatabase.prototype.transaction = function (...args) {
      if (args[1] === 'readwrite') throw new DOMException('full', 'QuotaExceededError')
      return original.apply(this, args)
    }
  })
  await page.locator('.structured-hit').click()
  await page.locator('.photo-quick ' + turn).click()
  await expect(page.locator('.save-problem')).toContainText('本地空间不足')
  const downloaded = page.waitForEvent('download')
  await page.locator('.save-problem .secondary-button').click()
  const { unzipSync, strFromU8 } = await import('fflate')
  const { readFile } = await import('node:fs/promises')
  const files = unzipSync(await readFile(await (await downloaded).path()))
  expect(JSON.parse(strFromU8(files['project.json'])).draft.blocks[0].turns).toBe(1)
})

test('anchor survives rotation of an earlier layer and deletion falls forward', async ({ page, isMobile }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(Array.from({ length: 14 }, (_, i) => image(i + '.svg')))
  const layers = page.locator('[data-preview-layer]')
  await expect(layers).toHaveCount(14)
  const anchor = layers.nth(6)
  const offset = () => anchor.evaluate(node => node.getBoundingClientRect().top)
  await anchor.evaluate((node, mobile) => {
    const stage = document.querySelector('.canvas-stage')!
    if (mobile) window.scrollBy(0, node.getBoundingClientRect().top + 16)
    else stage.scrollTop += node.getBoundingClientRect().top - stage.getBoundingClientRect().top + 16
  }, isMobile)
  const top = await offset()
  const next = await layers.nth(7).getAttribute('data-preview-layer')
  await anchor.locator('button').click({ position: { x: 75, y: 150 } })
  await page.locator('.preview-navigation button').first().click()
  await page.locator('.photo-quick .rotate-photo').click()
  await page.keyboard.press('Escape')
  await expect.poll(async () => Math.abs(await offset() - top)).toBeLessThan(2)
  await anchor.locator('button').click({ position: { x: 75, y: 150 } })
  await page.locator('.studio-pane:visible .danger-text').first().click()
  await page.locator('[role=alertdialog] .danger-button').click()
  await expect(anchor).toHaveAttribute('data-preview-layer', next!)
  await expect.poll(async () => Math.abs(await offset() - top)).toBeLessThan(2)
})

test('streaming leaves early layers editable until all ordered slots finish', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const original = window.createImageBitmap
    let calls = 0
    window.createImageBitmap = new Proxy(original, {
      async apply(target, receiver, args) {
        if ([3, 4].includes(++calls)) await new Promise(resolve => window.addEventListener('finish-batch', resolve, { once: true }))
        return Reflect.apply(target, receiver, args)
      },
    })
  })
  await page.locator('input[type=file]').setInputFiles(Array.from({ length: 50 }, (_, i) => image(i + '.svg')))
  await expect(page.locator('.import-slots > span')).toHaveCount(50)
  await expect(page.locator('.structured-hit').first()).toBeVisible()
  await page.locator('.structured-hit').first().click()
  await page.locator('.photo-quick .rotate-photo').click()
  await page.evaluate(() => { window.dispatchEvent(new Event('finish-batch')) })
  await expect(page.locator('.import-status')).toHaveCount(0, { timeout: 25000 })
  await page.keyboard.press('Escape')
  await expect(page.locator('.structured-hit')).toHaveCount(50)
  await expect(page.locator('.structured-photo').first()).toHaveAttribute('style', /rotate\(90deg\)/)
})
