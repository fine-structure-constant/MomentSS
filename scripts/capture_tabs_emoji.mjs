import { chromium, expect } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
const output = 'design/src/previews/project-tabs-emoji'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, headless: true, args: ['--no-proxy-server'] })
const evidence = []
try {
  for (const [name, viewport] of [['desktop', { width: 1440, height: 960 }], ['mobile', { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ locale: 'zh-CN', viewport, isMobile: name === 'mobile', hasTouch: name === 'mobile' })
    const page = await context.newPage(), errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(process.argv[2] || 'http://127.0.0.1:4185')
    await page.locator('input[type=file]').setInputFiles('test-fixtures/coast.svg')
    await expect(page.locator('.resource-tile')).toHaveCount(1)
    await expect(page.getByText('本地草稿已保存', { exact: true })).toBeVisible()
    await page.evaluate(async () => {
      const path = '/src/lib/storage.ts', { saveProject } = await import(path)
      for (let i = 0; i < 7; i++) await saveProject({ id: `capture-task-${i}`, name: ['秋日旅行', '周末散步', '十一月记录', '山海之间 · 长名称任务示例', '日常碎片', '照片备份', '新的旅程'][i], createdAt: Date.now() + i, updatedAt: Date.now() })
    })
    await page.reload()
    await expect(page.getByRole('tablist', { name: '当前排版任务', exact: true }).getByRole('tab')).toHaveCount(8)
    await expect.poll(() => page.locator('.structured-photo').first().evaluate((image) => image.complete && image.naturalWidth > 0)).toBe(true)
    await page.screenshot({ path: `${output}/tabs-${name}.png`, animations: 'disabled' })
    await page.getByRole('button', { name: '文字卡片', exact: true }).click()
    await page.getByRole('tab', { name: '调整', exact: true }).click()
    await page.getByRole('textbox', { name: '文字内容', exact: true }).fill('给日常添一点色彩 🪼')
    await page.getByRole('combobox', { name: 'Emoji 风格', exact: true }).selectOption('fluent-v1')
    await page.getByRole('button', { name: 'Emoji', exact: true }).click()
    const picker = page.locator('.emoji-popover')
    await picker.getByRole('button', { name: '物品', exact: true }).click()
    await expect(picker.locator('.emoji-picker__results .emoji-picker__grid button')).toHaveCount(72)
    await expect.poll(() => picker.locator('img').evaluateAll((images) => images.every((image) => { const r = image.getBoundingClientRect(), parent = image.closest('.emoji-picker__results').getBoundingClientRect(); return r.bottom < parent.top || r.top > parent.bottom || image.complete && image.naturalWidth > 0 }))).toBe(true)
    await page.screenshot({ path: `${output}/emoji-${name}.png`, animations: 'disabled' })
    const rect = await picker.boundingBox()
    expect(rect.x).toBeGreaterThanOrEqual(0); expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.width + 1)
    expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height + 1)
    await picker.getByRole('searchbox').press('Escape')
    await page.getByRole('combobox', { name: '界面语言', exact: true }).selectOption('en')
    await page.getByRole('button', { name: 'Emoji', exact: true }).click()
    await expect.poll(() => picker.locator('img').evaluateAll((images) => images.every((image) => { const r = image.getBoundingClientRect(), parent = image.closest('.emoji-picker__results').getBoundingClientRect(); return r.bottom < parent.top || r.top > parent.bottom || image.complete && image.naturalWidth > 0 }))).toBe(true)
    await page.screenshot({ path: `${output}/emoji-en-${name}.png`, animations: 'disabled' })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    expect(errors).toEqual([]); expect(overflow).toBe(false)
    evidence.push({ name, errors, overflow, picker: rect })
    await context.close()
  }
  await writeFile(`${output}/verification.json`, JSON.stringify(evidence, null, 2))
  console.log(JSON.stringify(evidence))
} finally { await browser.close() }
