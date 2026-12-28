import { emojiArtwork } from './emojiInventory'
export { emojiArtwork } from './emojiInventory'
import { splitGraphemes } from './textInput'
import type { TextAppearance } from '../types'
import { readArtwork } from './artworkStore'
import { loadFeature } from './featurePlugins'

export const EMOJI_STYLES = ['native', 'twemoji-v17', 'fluent-v1'] as const
const images = new Map<string, HTMLImageElement>()
export const artworkPlugin = (url: string) => url.includes('/fluent') ? 'emoji-fluent' : 'emoji-twemoji'
export async function artworkSource(path: string) {
  const svg = await readArtwork(path).catch(() => undefined)
  if (!svg) return { url: path, release: () => {} }
  const blob = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  return { url: blob + '#' + path, release: () => URL.revokeObjectURL(blob) }
}
const failed = new Set<string>()
export const failedArtwork = (path: string) => failed.has(path)
export function loadedEmoji(url: string) { return images.get(url) }
export function emojiUrls(styles: TextAppearance[]): string[] {
  return [...new Set(styles.flatMap((style) => splitGraphemes(style.text).map((value) => emojiArtwork(value, style.emojiStyle)).filter((url): url is string => !!url)))]
}
export async function ensureEmojiArt(styles: TextAppearance[]): Promise<void> {
  if (typeof Image === 'undefined') return
  await Promise.all(emojiUrls(styles).map((url) => loadFeature(artworkPlugin(url), async () => {
    const source = await artworkSource(url)
    try {
      const image = new Image()
      image.src = source.url
      await image.decode()
      images.set(url, image)
      failed.delete(url)
    } catch (error) {
      failed.add(url)
      throw error
    } finally { source.release() }
  }, url)))
}
export function missingEmoji(styles: TextAppearance[]): string[] {
  return [...new Set(styles.flatMap((style) => style.emojiStyle && style.emojiStyle !== 'native' ? splitGraphemes(style.text).filter((value) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(value) && !emojiArtwork(value, style.emojiStyle)) : []))]
}
