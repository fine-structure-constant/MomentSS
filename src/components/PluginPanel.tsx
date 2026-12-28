import { useDisclosure } from '../hooks/useDisclosure'
import { Download, Puzzle, Trash2, X } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useI18n } from '../i18n'
import { checkDownloads, featureManifest, installPlugin, PLUGIN_IDS, pluginSnapshot, removePluginDownload, setPluginEnabled, subscribePlugins, type FeatureManifest } from '../lib/featurePlugins'

export function PluginPanel() {
  const { t } = useI18n()
  const { open, toggle, setOpen, id: panelId } = useDisclosure()
  const [manifest, setManifest] = useState<FeatureManifest | null>(null)
  const states = useSyncExternalStore(subscribePlugins, pluginSnapshot)
  useEffect(() => {
    if (!open) return
    void featureManifest().then((data) => { setManifest(data); return checkDownloads(data) }).catch(() => {})
  }, [open])
  return <div className="plugin-control">
    <button type="button" className="utility-button" {...toggle}><Puzzle size={16} aria-hidden="true" />{t('plugins.open')}</button>
    {open && <section id={panelId} className="plugin-panel" aria-label={t('plugins.open')}><div className="panel-heading"><strong>{t('plugins.open')}</strong><button className="icon-button" aria-label={t('common.close')} onClick={() => { setOpen(false); toggle.ref.current?.focus() }}><X size={16} /></button></div><p className="section-copy">{t('plugins.hint')}</p><ul>{PLUGIN_IDS.map((id) => {
      const state = states[id], pack = manifest?.plugins[id]
      const loading = state.phase === 'loading'
      const status = state.quota ? 'flow.storage' : state.phase === 'error' ? 'plugins.error' : !state.enabled ? 'plugins.disable' : state.downloaded ? 'plugins.ready' : 'plugins.enabled'
      return <li key={id}>
        <div><strong>{t(`plugins.${id}`)}</strong>
          <span className="plugin-size">{pack?.bytes ? `${(pack.bytes / 1048576).toFixed(1)} MB` : '—'}</span>
          <p role="status">{loading ? `${t('editor.loading')} ${state.total ? `${state.completed}/${state.total}` : ''}` : t(status)}</p>
        </div>
        <div className="plugin-actions">
          {!state.downloaded && <button className="secondary-button" disabled={loading} onClick={() => void installPlugin(id).catch(() => {})}>
            <Download size={14} />{t('plugins.enable')}
          </button>}
          {(state.enabled || state.downloaded) && <button className="text-button" disabled={loading} onClick={() => setPluginEnabled(id, !state.enabled)}>
            {t(state.enabled ? 'plugins.disable' : 'plugins.reenable')}
          </button>}
          <button className="icon-button" aria-label={`${t('plugins.remove')} · ${t(`plugins.${id}`)}`} disabled={loading} onClick={() => void removePluginDownload(id).catch(() => {})}><Trash2 size={14} /></button>
        </div>
      </li>
    })}</ul></section>}
  </div>
}
