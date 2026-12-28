import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('switches the interface theme and remembers it on reload', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 780 })
  await page.goto('/')
  const root = page.locator('html')
  const theme = page.getByRole('combobox', { name: '界面主题' })
  const stage = page.locator('.canvas-stage')
  await expect(theme).toHaveValue('classic')
  await expect(stage).toHaveCSS('background-color', 'rgb(245, 243, 240)')

  await theme.selectOption('meridian')
  await expect(root).toHaveAttribute('data-theme', 'meridian')
  await expect(stage).toHaveCSS('background-color', 'rgb(17, 31, 35)')
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#eae7de')
  if (isMobile) {
    expect((await theme.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect(await root.evaluate((element) => element.scrollWidth)).toBe(320)
  }

  await page.reload()
  await expect(theme).toHaveValue('meridian')
  await expect(stage).toHaveCSS('background-color', 'rgb(17, 31, 35)')
  await page.getByRole('combobox', { name: '界面语言' }).selectOption('en')
  const englishTheme = page.getByRole('combobox', { name: 'Interface theme' })
  await expect(englishTheme).toHaveValue('meridian')
  await englishTheme.selectOption('classic')
  await expect(stage).toHaveCSS('background-color', 'rgb(245, 243, 240)')
  await page.reload()
  await expect(englishTheme).toHaveValue('classic')
})

test('the theme applies across tools without changing a tile export', async ({ page }) => {
  await page.goto('/')
  const tools = page.locator('.tool-tabs button')
  await tools.nth(2).click()
  await page.locator('.grid-actions input[type=file]').setInputFiles('test-fixtures/coast.svg')
  await page.getByRole('combobox', { name: '切图格式' }).selectOption('image/png')

  async function downloadTile() {
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: '下载第 1 张', exact: true }).click()
    return readFile(await (await download).path())
  }

  const classic = await downloadTile()
  await page.getByRole('combobox', { name: '界面主题' }).selectOption('meridian')
  await expect(page.locator('.grid-main')).toHaveCSS('background-color', 'rgb(17, 31, 35)')
  expect(await downloadTile()).toEqual(classic)

  await tools.nth(1).click()
  await expect(page.locator('.cover-composer__stage')).toHaveCSS('background-color', 'rgb(17, 31, 35)')
})
