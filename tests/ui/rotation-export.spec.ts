import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { image } from './helpers'

test('rotated four-tile ZIP preserves quadrant order and transparency', async ({ page }) => {
  await page.goto('/')
  await page.locator('.tool-tabs button').nth(2).click()
  await page.locator('.grid-actions input[type=file]').setInputFiles('tests/fixtures/rotation.svg')
  await page.locator('.rotate-photo').click()
  await page.locator('.count-picker button').first().click()
  await page.locator('.grid-actions select').last().selectOption('image/png')
  await page.locator('.tool-tabs button').first().click()
  await page.locator('.tool-tabs button').nth(2).click()
  await expect(page.locator('.rotate-photo span')).toHaveText('90°')
  const download = page.waitForEvent('download')
  await page.locator('.grid-actions .primary-button').click()
  const tiles = unzipSync(await readFile(await (await download).path()))
  expect(Object.keys(tiles)).toHaveLength(4)
  const colors = await page.evaluate(async files => {
    return Promise.all(files.map(async png => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))]))
      const ctx = document.createElement('canvas').getContext('2d')!
      ctx.drawImage(image, 0, 0, 100, 100)
      return [...ctx.getImageData(50, 50, 1, 1).data]
    }))
  }, Object.keys(tiles).sort().map(key => Buffer.from(tiles[key]).toString('base64')))
  expect(colors).toEqual([[56,34,85,255], [157,42,86,255], [0,0,0,0], [20,96,94,255]])
})

test('inline artwork failures identify a combined emoji, retry it or switch to system style', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles(image())
  await page.locator('.structured-hit').click()
  await page.locator('.photo-quick button').last().click()
  const dialog = page.getByRole('dialog')
  const style = dialog.locator('.art-style select')
  const block = /1f44d-1f3fd\.svg/
  await page.route(block, route => route.abort())
  await dialog.getByRole('textbox', { name: '文字内容', exact: true }).fill('👍🏽')
  await style.selectOption('twemoji-v17')
  const notice = dialog.locator('.art-state')
  await expect(notice).toContainText('👍🏽')
  await page.unroute(block)
  await notice.getByText('重试加载').click()
  await expect(notice).not.toContainText('👍🏽')
  await expect(dialog.locator('.photo-text-box image')).toHaveAttribute('href', /1f44d-1f3fd/)
  await page.route(/1f680\.svg/, route => route.abort())
  await dialog.getByRole('textbox', { name: '文字内容', exact: true }).fill('🚀')
  await expect(notice).toContainText('🚀')
  await notice.getByText('改用系统表情').click()
  await expect(style).toHaveValue('native')
  await expect(dialog.getByRole('textbox', { name: '文字内容', exact: true })).toHaveValue('🚀')
})
