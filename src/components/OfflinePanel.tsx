import { CloudDownload } from 'lucide-react'
import { useDisclosure } from '../hooks/useDisclosure'
import { artworkStyles } from '../lib/artworkStore'
import { cacheDownloads } from '../lib/cacheDownloads'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { checkDownloads, featureManifest, installPlugin, PLUGIN_IDS, PLUGIN_CACHE, pluginSnapshot, subscribePlugins, type FeatureManifest } from '../lib/featurePlugins'
import { useI18n } from '../i18n'
import type { ResourceLibrary } from '../hooks/useResourceLibrary'

type AppManifest = FeatureManifest
export function OfflinePanel({ library }: { library: ResourceLibrary }) {
  const { t } = useI18n()
  const { open, toggle, id } = useDisclosure()
  const [online, setOnline] = useState(navigator.onLine)
  const [manifest, setManifest] = useState<AppManifest | null>(null), [ready, setReady] = useState(false), [update, setUpdate] = useState(false), [error, setError] = useState(false)
  const [progress, setProgress] = useState<number | null>(null), registration = useRef<ServiceWorkerRegistration | null>(null)
  const states = useSyncExternalStore(subscribePlugins, pluginSnapshot)
  const selectedFiles = (data: AppManifest) => [...new Set([...data.core, ...PLUGIN_IDS.filter((id) => states[id].enabled).flatMap((id) => data.plugins[id].files)])]
  const selected = manifest ? selectedFiles(manifest) : []
  const scope = PLUGIN_IDS.filter((id) => states[id].enabled).join(',')
  const latestScope = useRef(scope); latestScope.current = scope
  useEffect(() => { setReady(false) }, [scope])
  const supported = 'serviceWorker' in navigator && window.isSecureContext && import.meta.env.PROD
  useEffect(() => {
    const status = () => setOnline(navigator.onLine)
    window.addEventListener('online', status); window.addEventListener('offline', status)
    if (supported) void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(async (value) => {
      registration.current = value
      setUpdate(!!value.waiting)
      value.addEventListener('updatefound', () => { const worker = value.installing; worker?.addEventListener('statechange', () => { if (worker.state === 'installed' && navigator.serviceWorker.controller) setUpdate(true) }) })
      const data = await featureManifest()
      setManifest(data)
      const cache = await caches.open('momentss-' + data.build)
      if (await cache.match('/__offline_ready__')) {
        await checkDownloads(data)
        const core = await Promise.all(data.core.map((url) => cache.match(url, { ignoreVary: true })))
        setReady(core.every(Boolean) && PLUGIN_IDS.every((id) => !pluginSnapshot()[id].enabled || pluginSnapshot()[id].downloaded))
      }
    }).catch(() => setError(true))
    return () => { window.removeEventListener('online', status); window.removeEventListener('offline', status) }
  }, [])
  const prepare = async () => {
    if (!manifest || progress !== null) return
    setProgress(0); setError(false)
    try {
      await Promise.race([navigator.serviceWorker.ready, new Promise((_, reject) => setTimeout(() => reject(new Error('offline-worker-timeout')), 45000))])
      await navigator.storage?.persist()
      const cache = await caches.open('momentss-' + manifest.build)
      const pluginCache = await caches.open(PLUGIN_CACHE)
      const optional = new Set(Object.values(manifest.plugins).flatMap((pack) => pack.files))
      const local = PLUGIN_IDS.filter((id) => (artworkStyles[id] || id === 'emoji-catalog') && states[id].enabled)
      const storedFiles = new Set(local.flatMap((id) => manifest.plugins[id].files))
      const regular = selected.filter((url) => !storedFiles.has(url))
      await cacheDownloads(regular, (url) => optional.has(url) ? pluginCache : cache, setProgress)
      let completed = regular.length
      for (const id of local) {
        if (!pluginSnapshot()[id].enabled) continue
        await installPlugin(id)
        completed += manifest.plugins[id].files.length
        setProgress(completed)
      }
      await checkDownloads(manifest)
      await cache.put('/__offline_ready__', new Response(manifest.build)); setReady(latestScope.current === scope)
    } catch { setError(true); setReady(false) } finally { setProgress(null) }
  }
  const refresh = async () => {
    try {
      await library.flushWorkspace()
      const waiting = registration.current?.waiting
      if (waiting) { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); waiting.postMessage('ACTIVATE') }
      else location.reload()
    } catch { setError(true) }
  }
  return <div className="offline-control"><button className="text-button" {...toggle}><CloudDownload size={16} aria-hidden="true" />{t('offline.open')}</button>{open && <section id={id} className="offline-panel" aria-label={t('offline.open')}><p>{t(online ? 'offline.online' : 'offline.offline')}</p>{manifest && <p>{t('offline.version', { version: manifest.version.slice(0, 8) })}</p>}<p role="status">{!supported ? t('offline.unsupported') : error ? t('offline.error') : progress !== null ? t('offline.progress', { current: progress, total: selected.length }) : t(ready ? 'offline.ready' : 'offline.partial')}</p>{supported && <button className="secondary-button" disabled={!manifest || progress !== null || !online} onClick={() => void prepare()}>{t('offline.prepare')}</button>}{update && <><p>{t('offline.update')}</p><button className="primary-button" onClick={() => void refresh()}>{t('offline.reload')}</button></>}<p className="section-copy">{t('plugins.scope')}</p><p className="section-copy"><a href="/emoji/sources.json" target="_blank" rel="noreferrer">Twemoji · CC BY 4.0 / Fluent · MIT</a></p></section>}</div>
}
