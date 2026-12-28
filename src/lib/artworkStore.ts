import type { EmojiEntry } from './emoji'
import { emojiAssetPaths } from './emojiInventory'
import type { PluginId } from './featureCatalog'

export const artworkStyles: Partial<Record<PluginId, string>> = {
  'emoji-twemoji': 'twemoji-v17', 'emoji-fluent': 'fluent-v1',
}

let connection: Promise<IDBDatabase> | undefined
function open() {
  if (!connection) connection = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('momentss-artwork', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('svg')
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => { db.close(); connection = undefined }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch((error) => { connection = undefined; throw error })
  return connection
}

export async function readArtwork(key: string): Promise<string | undefined> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const request = db.transaction('svg').objectStore('svg').get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// The version marker and SVGs commit together. Interrupted updates leave the old pack intact.
async function replacePack(style: string, pack?: { url: string; files: Record<string, string> }) {
  const db = await open()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('svg', 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    const store = tx.objectStore('svg'), prefix = '/emoji/' + style + '/'
    store.delete(IDBKeyRange.bound(prefix, prefix + '\uffff'))
    if (pack) {
      for (const [path, svg] of Object.entries(pack.files)) store.put(svg, path)
      store.put(pack.url, style)
    } else store.delete(style)
  })
}
export const removeArtwork = (style: string) => replacePack(style)
export async function installArtwork(style: string, url: string) {
  if (await readArtwork(style) === url) return
  const response = await fetch(url, { signal: AbortSignal.timeout(90000) })
  if (!response.ok || !response.body) throw new Error('artwork-unavailable')
  const files = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json() as Record<string, string>
  const paths = emojiAssetPaths(style)
  if (Object.keys(files).length !== paths.length || paths.some((path) => typeof files[path] !== 'string' || !files[path].includes('<svg'))) {
    throw new Error('artwork-incomplete')
  }
  await replacePack(style, { url, files })
}

// Reuse the catalog even without a controlling service worker.
const catalogRevision = import.meta.env.EMOJI_CATALOG_REVISION
export const hasCatalog = async () => !!catalogRevision && await readArtwork('catalog-revision') === catalogRevision
export async function storeCatalog(entries?: EmojiEntry[]) {
  const db = await open()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('svg', 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    const store = tx.objectStore('svg')
    if (entries) {
      store.put(JSON.stringify(entries), 'catalog')
      store.put(catalogRevision, 'catalog-revision')
    } else {
      store.delete('catalog')
      store.delete('catalog-revision')
    }
  })
}

export async function catalogData(requireStorage = false): Promise<EmojiEntry[]> {
  if (await hasCatalog().catch(() => false)) {
    const data = await readArtwork('catalog')
    if (data) return JSON.parse(data) as EmojiEntry[]
  }
  const { catalog } = await import('./emojiCatalog')
  try { await storeCatalog(catalog) }
  catch (error) { if (requireStorage) throw error }
  return catalog
}
