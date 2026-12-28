import { expect, test } from '@playwright/test'
import { assets, image, tab } from './helpers'

test('import accepts a click on the padding and a file dropped inside the resource pane', async ({ page }) => {
  await page.goto('/')
  const chooser = page.waitForEvent('filechooser')
  await page.locator('.dropzone').click({ position: { x: 6, y: 7 } })
  await (await chooser).setFiles(image())
  await expect(page.locator('.resource-tile')).toHaveCount(1)
  const dataTransfer = await page.evaluateHandle((svg) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([svg], 'dropped.svg', { type: 'image/svg+xml' }))
    return transfer
  }, image().buffer.toString())
  for (const target of ['.studio-pane--import .panel-heading', '.dropzone']) {
    await page.locator(target).dispatchEvent('dragover', { dataTransfer })
    await page.locator(target).dispatchEvent('drop', { dataTransfer })
    await expect(page.locator('.resource-tile')).toHaveCount(target === '.dropzone' ? 3 : 2)
  }
})

test('batch import decodes each photo once and preserves input order', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    window.createImageBitmap = new Proxy(window.createImageBitmap, {
      apply(target, receiver, args) {
        performance.mark('decode-photo')
        return Reflect.apply(target, receiver, args)
      },
    })
  })
  const files = Array.from({ length: 8 }, (_, i) => image('photo-' + i + '.svg'))
  await page.locator('input[type=file]').setInputFiles(files)
  await expect(page.locator('.resource-tile__name')).toHaveText(files.map((file) => file.name))
  expect(await page.evaluate(() => performance.getEntriesByName('decode-photo').length)).toBe(files.length)
  await tab(page, '图层')
  await expect(page.locator('.layer-row__label strong')).toHaveText(files.map((file) => file.name))
})

for (const panel of ['图层', '资源']) test('return to the long image restores ' + panel + ' and both scroll positions', async ({ page, isMobile }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(Array.from({ length: 24 }, (_, i) => image('item-' + i + '.svg')))
  await expect(page.locator('.resource-tile')).toHaveCount(24)
  await tab(page, panel)
  const positions = () => page.evaluate(() => [
    document.querySelector('.canvas-stage')!.scrollTop,
    document.querySelector('.studio-sidebar__content')!.scrollTop,
    window.scrollY,
  ])
  const photo = page.locator('.structured-hit').nth(9)
  await photo.evaluate((element) => {
    element.scrollIntoView({ block: 'center' })
    document.querySelector('.studio-sidebar__content')!.scrollTop = 430
  })
  await expect.poll(async () => (await positions())[isMobile ? 2 : 0]).toBeGreaterThan(1000)
  if (!isMobile) await expect.poll(async () => (await positions())[1]).toBeGreaterThan(300)
  const before = await positions()
  await photo.click()
  await page.getByRole('button', { name: '下一个图层' }).click()
  await page.getByRole('button', { name: '添加图片文字' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: '文字内容', exact: true }).fill('第十一张')
  await dialog.getByRole('button', { name: '完成' }).click()
  if (panel === '图层') await page.getByRole('button', { name: '返回长图' }).click()
  else await page.keyboard.press('Escape')
  await expect(page.getByRole('tab', { name: panel, exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect.poll(positions).toEqual(before)
})

test('cover text survives reload, can be removed, and leaves the original untouched', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(image())
  await page.getByRole('button', { name: '保存长图', exact: true }).click()
  await expect(page.locator('[data-composition-id]')).toHaveCount(1)
  await page.locator('.tool-tabs button').nth(1).click()
  await page.getByRole('button', { name: '添加图片文字' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: '文字内容', exact: true }).fill('封面标题')
  await dialog.getByRole('button', { name: '完成' }).click()
  const preview = page.locator('.photo-placement-preview')
  await expect(preview).toContainText('封面标题')
  await page.getByRole('button', { name: '保存封面长图', exact: true }).click()
  await expect(page.locator('[data-composition-id]')).toHaveCount(2)
  await page.reload()
  expect((await assets(page))[0]).not.toHaveProperty('overlay', expect.anything())
  await page.getByRole('button', { name: /调整封面/ }).first().click()
  await expect(preview).toContainText('封面标题')
  await page.getByRole('button', { name: '编辑画面文字' }).click()
  await dialog.getByRole('button', { name: '移除图片文字' }).click()
  await expect(preview.locator('.structured-overlay')).toHaveCount(0)
})

test('a stalled EXIF module does not block JPEG editing and dates are merged later', async ({ page }) => {
  let resume!: () => void
  const stalled = new Promise<void>((resolve) => { resume = resolve })
  let requested = false
  await page.route(/exifr[^/]*\.js/, async (route) => { requested = true; await stalled; await route.continue() })
  await page.goto('/')
  try {
    await page.locator('input[type=file]').setInputFiles('tests/fixtures/capture-with-offset.jpg')
    await expect(page.locator('.resource-tile')).toHaveCount(1)
    expect(requested).toBe(true)
    await page.locator('.structured-hit').click()
    await page.getByRole('button', { name: '添加图片文字' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox', { name: '文字内容', exact: true }).fill('先编辑')
    await dialog.getByRole('button', { name: '完成' }).click()
  } finally { resume() }
  await expect.poll(async () => (await assets(page))[0]).toMatchObject({
    capturedAt: Date.UTC(2020, 0, 2, 2, 30), overlay: { text: '先编辑' },
  })
})
