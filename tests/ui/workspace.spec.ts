import { expect, test, type Locator } from '@playwright/test'
import { image, tab } from './helpers'

const highlight = (button: Locator) => button.evaluate(node => getComputedStyle(node, '::before').backgroundColor)

test('task utilities open one at a time and dismiss by Escape or outside click', async ({ page }) => {
  await page.goto('/')
  const tools = page.locator('.project-manager__tools button[aria-expanded]')
  const panels = page.locator('.project-manager__panel, .offline-panel, .plugin-panel')
  await expect(tools).toHaveCount(3)
  for (const button of await tools.all()) {
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(panels).toHaveCount(1)
    await expect(panels).toHaveId((await button.getAttribute('aria-controls'))!)
  }
  await page.keyboard.press('Escape')
  await expect(panels).toHaveCount(0)
  await expect(tools.last()).toBeFocused()
  await tools.first().click()
  await page.locator('.project-heading').click()
  await expect(panels).toHaveCount(0)
})

test('layer menus distinguish hover from open and stay clear of the save bar', async ({ page, isMobile }) => {
  await page.goto('/')
  await page.locator('input[type=file]').setInputFiles([image('one.svg'), image('two.svg'), image('three.svg')])
  await tab(page, '图层')
  const buttons = page.locator('.layer-row__more')
  const close = page.locator('.project-tab__close').first()
  const menu = page.locator('.layer-row__menu')
  for (const theme of ['classic', 'meridian']) {
    await page.locator('.theme-select select').selectOption(theme)
    if (!isMobile) {
      await close.hover()
      await expect.poll(() => highlight(close)).not.toBe('rgba(0, 0, 0, 0)')
      await buttons.first().hover()
      await expect.poll(() => highlight(buttons.first())).not.toBe('rgba(0, 0, 0, 0)')
    }
    const before = await highlight(buttons.first())
    await buttons.first().click()
    await expect.poll(() => highlight(buttons.first())).not.toBe(before)
    await buttons.nth(1).click()
    await expect(menu).toHaveCount(1)
    await expect(buttons.first()).toHaveAttribute('aria-expanded', 'false')
    await expect(menu).toHaveId((await buttons.nth(1).getAttribute('aria-controls'))!)
    const box = (await menu.boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual((await page.locator('.studio-sidebar__footer').boundingBox())!.y)
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(buttons.nth(1)).toBeFocused()
  }
})

test('four-column cards keep both actions accessible with long names', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: isMobile ? 320 : 935, height: 820 })
  await page.goto('/')
  await page.locator('.language-select select').selectOption('en')
  await page.locator('input[type=file]').setInputFiles(Array.from({ length: 4 }, (_, i) => image('long-name-'.repeat(7) + i + '.svg')))
  await page.locator('.resource-columns button').last().click()
  const tiles = page.locator('.resource-tile')
  await expect(tiles).toHaveCount(4)
  expect(await tiles.evaluateAll(nodes => new Set(nodes.map(node => node.getBoundingClientRect().top)).size)).toBe(1)
  for (const button of await page.locator('.resource-tile__caption button, .resource-columns button').all()) {
    await expect(button).toHaveAccessibleName(/.+/)
    const box = (await button.boundingBox())!
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(isMobile ? 44 : 34)
  }
  expect(await page.locator('.studio-sidebar__content').evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0)
})
