import { describe, expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import { catalog } from './emojiCatalog'
import { EMOJI_CATEGORIES, searchEmoji } from './emoji'
import { emojiArtwork, emojiAssetPaths } from './emojiInventory'
import { splitGraphemes } from './textInput'

describe('expanded official emoji catalog', () => {
  it('has unique complete graphemes, all nine categories and three searchable languages', () => {
    expect(catalog.length).toBeGreaterThanOrEqual(1900)
    expect(new Set(catalog.map((entry) => entry.value)).size).toBe(catalog.length)
    expect(new Set(catalog.map((entry) => entry.category))).toEqual(new Set(EMOJI_CATEGORIES))
    for (const entry of catalog) {
      expect(splitGraphemes(entry.value)).toEqual([entry.value])
      expect(Object.values(entry.names).every(Boolean)).toBe(true)
    }
    for (const query of ['水母', 'jellyfish']) expect(searchEmoji(query, 'faces', catalog).some((entry) => entry.value === '🪼')).toBe(true)
    expect(searchEmoji('海浪', 'faces', catalog).some((entry) => entry.value === '🌊')).toBe(true)
  })
  it('keeps the expanded art index honest and every advertised asset available locally', async () => {
    expect(emojiAssetPaths('twemoji-v17').length).toBeGreaterThanOrEqual(1900)
    expect(emojiAssetPaths('fluent-v1').length).toBeGreaterThanOrEqual(1500)
    const invalid: string[] = []
    for (const style of ['twemoji-v17', 'fluent-v1']) {
      expect(emojiArtwork('🪼', style)).toBeTruthy()
      const paths = emojiAssetPaths(style)
      for (let i = 0; i < paths.length; i += 32) {
        await Promise.all(paths.slice(i, i + 32).map(async (path) => {
          try { if (!(await readFile('public' + path, 'utf8')).includes('<svg')) invalid.push(path) }
          catch { invalid.push(path) }
        }))
      }
    }
    expect(invalid).toEqual([])
    expect(emojiArtwork('🌊', 'native')).toBeUndefined()
    expect(emojiArtwork('☀', 'twemoji-v17')).toBe(emojiArtwork('☀️', 'twemoji-v17'))
    expect(emojiArtwork('not-an-emoji', 'twemoji-v17')).toBeUndefined()
  }, 60000)
})
