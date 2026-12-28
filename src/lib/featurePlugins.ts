import { artworkStyles, catalogData, hasCatalog, installArtwork, readArtwork, removeArtwork, storeCatalog } from './artworkStore'
import { cacheDownloads } from './cacheDownloads'

import { PLUGIN_IDS, type PluginId } from './featureCatalog'
export { PLUGIN_IDS, type PluginId } from './featureCatalog'
export interface PluginPack { files: string[]; bytes: number }
export interface FeatureManifest { build: string; version: string; core: string[]; files: string[]; plugins: Record<PluginId, PluginPack> }
export interface PluginState { phase: 'idle' | 'loading' | 'ready' | 'error'; enabled: boolean; downloaded?: boolean; quota?: boolean; retry?: number; completed: number; total: number }
export const PLUGIN_CACHE = 'momentss-plugins-v1'
const SETTINGS = 'momentss-feature-plugins-v1'
const preferences: Partial<Record<PluginId, boolean>> = (() => { try { const value = typeof localStorage === 'undefined' ? {} : JSON.parse(localStorage.getItem(SETTINGS) ?? '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : {} } catch { return {} } })()
const initial = (id: PluginId): PluginState => ({ phase: 'idle', enabled: typeof preferences[id] === 'boolean' ? preferences[id]! : id !== 'heic', completed: 0, total: 0 })
let states = Object.fromEntries(PLUGIN_IDS.map((id) => [id, initial(id)])) as Record<PluginId, PluginState>
const listeners = new Set<() => void>()
const modules = new Map<string, Promise<unknown>>(), installs = new Map<PluginId, Promise<void>>()
let manifestPromise: Promise<FeatureManifest> | undefined
const publish = (id: PluginId, patch: Partial<PluginState>) => { states = { ...states, [id]: { ...states[id], ...patch } }; listeners.forEach((listener) => listener()) }
export const subscribePlugins = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const pluginSnapshot = () => states
export const isPluginEnabled = (id: PluginId) => states[id].enabled
export function setPluginEnabled(id: PluginId, enabled: boolean) {
  preferences[id] = enabled
  try { localStorage.setItem(SETTINGS, JSON.stringify(preferences)) } catch { /* Keep the current session usable. */ }
  publish(id, { enabled })
}
export class PluginRequiredError extends Error { constructor(public pluginId: PluginId) { super(`plugin-required:${pluginId}`) } }
export function pluginErrorId(error: unknown): PluginId | undefined { return error instanceof PluginRequiredError ? error.pluginId : undefined }
/** Module and asset loaders share opt-in, deduplication, failure state and retry semantics. */
export async function loadFeature<T>(id: PluginId, loader: () => Promise<T>, key = 'module'): Promise<T> {
  if (!isPluginEnabled(id)) throw new PluginRequiredError(id)
  const token = `${id}:${key}`
  if (!modules.has(token)) {
    if (!installs.has(id)) publish(id, { phase: 'loading' })
    const loading = new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new PluginRequiredError(id)), 20000)
      Promise.resolve().then(loader).then(resolve, reject).finally(() => clearTimeout(timer))
    })
    modules.set(token, loading.then((value) => { if (!installs.has(id)) publish(id, { phase: 'ready' }); return value }).catch(() => { modules.delete(token); if (!installs.has(id)) publish(id, { phase: 'error' }); throw new PluginRequiredError(id) }))
  }
  return modules.get(token) as Promise<T>
}
const developmentPacks = (): Record<PluginId, PluginPack> => Object.fromEntries(PLUGIN_IDS.map((id) => [id, { files: id === 'font-rounded' ? ['/fonts/MomentRounded-v1.woff2'] : id === 'font-sans' ? ['/fonts/MomentSans-v1.woff2'] : artworkStyles[id] ? ['/emoji/' + artworkStyles[id] + '.pack'] : [], bytes: 0 }])) as Record<PluginId, PluginPack>
export function featureManifest(): Promise<FeatureManifest> {
  if (!import.meta.env.PROD) return Promise.resolve({ build: 'development', version: 'development', core: [], files: [], plugins: developmentPacks() })
  // Older workers cache this path indefinitely. Bind requests to the running entry
  // so an old worker cannot return a previous schema to newly deployed code.
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? location.href
  if (!manifestPromise) manifestPromise = fetch('/app-manifest.json?app=' + encodeURIComponent(new URL(entry).pathname), { cache: 'no-cache', signal: AbortSignal.timeout(20000) }).then(async (response) => {
    if (!response.ok) throw new Error('plugin-manifest-unavailable')
    const manifest = await response.json()
    if (manifest.schema !== 2 || !Array.isArray(manifest.core) || !PLUGIN_IDS.every((id) => Array.isArray(manifest.plugins?.[id]?.files))) throw new Error('plugin-manifest-version')
    return manifest as FeatureManifest
  }).catch((error) => { manifestPromise = undefined; throw error })
  return manifestPromise
}
/** Check actual storage on reopen. Loading one emoji does not install the whole style. */
export async function checkDownloads(manifest: FeatureManifest) {
  const before = states
  const keys = typeof caches === 'undefined' ? [] : await (await caches.open(PLUGIN_CACHE)).keys()
  const cached = new Set(keys.map((key) => new URL(key.url).pathname))
  await Promise.all(PLUGIN_IDS.map(async (id) => {
    const { files } = manifest.plugins[id], style = artworkStyles[id]
    const downloaded = id === 'emoji-catalog' ? await hasCatalog() : files.length > 0 && (style ? await readArtwork(style) === files[0] : files.every((path) => cached.has(path)))
    if (states[id].downloaded === before[id].downloaded && !installs.has(id) && downloaded !== states[id].downloaded) publish(id, { downloaded })
  }))
}

export function retryArtwork(id: PluginId) {
  publish(id, { retry: (states[id].retry ?? 0) + 1, phase: 'idle' })
}
export function installPlugin(id: PluginId): Promise<void> {
  if (!installs.has(id)) installs.set(id, (async () => {
    publish(id, { phase: 'loading', completed: 0, quota: false })
    const { files } = (await featureManifest()).plugins[id]
    const style = artworkStyles[id]
    publish(id, { total: files.length })
    if (id === 'emoji-catalog') {
      await catalogData(true)
    } else if (style) {
      if (!files[0]?.endsWith('.pack')) throw new Error('artwork-manifest-version')
      await installArtwork(style, files[0])
    } else if (files.length) {
      const cache = await caches.open(PLUGIN_CACHE)
      await cacheDownloads(files, () => cache, (completed) => publish(id, { completed }))
    }
    setPluginEnabled(id, true)
    publish(id, { phase: 'ready', completed: files.length, downloaded: id === 'emoji-catalog' || files.length > 0 })
  })().catch((error) => { publish(id, { phase: 'error', quota: error?.name === 'QuotaExceededError' }); throw error }).finally(() => installs.delete(id)))
  return installs.get(id)!
}
export async function removePluginDownload(id: PluginId): Promise<void> {
  const manifest = await featureManifest()
  const pack = manifest.plugins[id]
  const shared = new Set(PLUGIN_IDS.filter((other) => other !== id && states[other].downloaded).flatMap((other) => manifest.plugins[other].files))
  const style = artworkStyles[id]
  if (id === 'emoji-catalog') await storeCatalog()
  if (style) await removeArtwork(style)
  if (typeof caches !== 'undefined') {
    for (const name of await caches.keys()) if (name === PLUGIN_CACHE || /^momentss-[a-f0-9]{16}$/.test(name)) {
      const cache = await caches.open(name)
      const urls = style ? (await cache.keys()).map((key) => new URL(key.url).pathname).filter((url) => url.startsWith('/emoji/' + style + '/')) : pack.files.filter((url) => !shared.has(url))
      for (const url of urls) await cache.delete(url, { ignoreVary: true })
      await cache.delete('/__offline_ready__')
    }
  }
  for (const token of modules.keys()) if (token.startsWith(id + ':')) modules.delete(token)
  setPluginEnabled(id, false); publish(id, { phase: 'idle', completed: 0, downloaded: false })
}
