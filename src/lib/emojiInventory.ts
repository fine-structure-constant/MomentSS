import raw from './emojiAssets.json'

const styles: Record<string, string[]> = raw.styles
const lookup = Object.fromEntries(Object.entries(styles).map(([style, keys]) => [style, new Map<string, string>(keys.flatMap((key): [string, string][] => [[key, key], [key.replace(/-fe0f/g, ''), key]]))]))
export function emojiArtwork(value: string, style?: string): string | undefined {
  if (!style || style === 'native') return undefined
  const key = Array.from(value).map((char) => char.codePointAt(0)!.toString(16)).join('-')
  const canonical = lookup[style]?.get(key) ?? lookup[style]?.get(key.replace(/-fe0f/g, ''))
  return canonical ? `/emoji/${style}/${canonical}.svg` : undefined
}
export const emojiAssetPaths = (style: string): string[] => (styles[style] ?? []).map((key) => `/emoji/${style}/${key}.svg`)
