import { useEffect, useSyncExternalStore } from 'react'
import { Artwork } from './EmojiPicker'
import { checkDownloads, featureManifest, installPlugin, retryArtwork, pluginSnapshot, setPluginEnabled, subscribePlugins } from '../lib/featurePlugins'
import { TextEditor } from './TextEditor'
import type { TextAppearance } from '../types'
import { RangeField } from './Fields'
import { useI18n } from '../i18n'
import { splitGraphemes } from '../lib/textInput'
import { failedArtwork, artworkPlugin, emojiArtwork, EMOJI_STYLES, missingEmoji } from '../lib/emojiArt'

export function TextControls({ value, onChange }: { value: TextAppearance; onChange: (patch: Partial<TextAppearance>) => void }) {
  const { t } = useI18n()
  const sample = emojiArtwork('😀', value.emojiStyle)
  const plugin = sample ? artworkPlugin(sample) : null
  const state = useSyncExternalStore(subscribePlugins, () => plugin ? pluginSnapshot()[plugin] : null)
  useEffect(() => {
    if (plugin) void featureManifest().then(checkDownloads).catch(() => {})
  }, [plugin])
  const missing = missingEmoji([value])
  const failed = plugin ? [...new Set(splitGraphemes(value.text).filter((char) => failedArtwork(emojiArtwork(char, value.emojiStyle) ?? '')))] : []
  const unavailable = [...missing, ...failed]
  const problem = !!failed.length || state?.phase === 'error'
  return <>
    <TextEditor value={value} onChange={onChange} />
    <div className="art-style">
      <label className="field"><span className="field__label">{t('art.style')}</span><select value={value.emojiStyle ?? 'native'} onChange={(event) => onChange({ emojiStyle: event.currentTarget.value as TextAppearance['emojiStyle'] })}>{EMOJI_STYLES.map((style) => <option key={style} value={style}>{t(`art.${style}`)}</option>)}</select></label>
      <span className="art-sample" aria-hidden="true"><Artwork value="😀" src={sample} /></span>
    </div>
    {plugin && state && <div className="art-state">
      <p role="status">{t(!state.enabled ? 'flow.disabled' : state.quota ? 'flow.storage' : problem ? 'flow.failed' : state.phase === 'loading' ? 'editor.loading' : state.downloaded ? 'flow.offline' : 'plugins.enabled')}</p>
      {unavailable.length > 0 && <p>{t('flow.missing', { emoji: unavailable.join(' ') })}</p>}
      {!state.enabled ? <button type="button" className="secondary-button" onClick={() => setPluginEnabled(plugin, true)}>{t('plugins.reenable')}</button>
        : !state.downloaded && <button type="button" className="text-button" disabled={state.phase === 'loading'} onClick={() => void installPlugin(plugin).catch(() => {})}>{t('plugins.enable')}</button>}
      {state.enabled && (problem || missing.length > 0) && <button type="button" className="text-button" onClick={() => retryArtwork(plugin)}>{t('flow.retry')}</button>}
      {(!state.enabled || problem || unavailable.length > 0 || state.quota) && <button type="button" className="text-button" onClick={() => onChange({ emojiStyle: 'native' })}>{t('flow.native')}</button>}
    </div>}
    <p className="section-copy">{t('art.note')}</p>
    {value.emojiStyle && value.emojiStyle !== 'native' && <p className="section-copy"><a href="/emoji/sources.json" target="_blank" rel="noreferrer">{value.emojiStyle === 'twemoji-v17' ? 'Twemoji © Twitter / jdecked contributors · CC BY 4.0' : 'Fluent Emoji © Microsoft · MIT'}</a></p>}
    <div className="color-row"><label><span>{t('text.background')}</span><input type="color" value={/^#[0-9a-f]{6}$/i.test(value.background) ? value.background : '#ffffff'} onChange={(event) => onChange({ background: event.currentTarget.value })} /></label></div>
    <RangeField label={t('rich.baseSize')} value={value.fontSize} min={24} max={128} suffix="px" onChange={(fontSize) => onChange({ fontSize })} />
    <details className="text-advanced"><summary>{t('flow.more')}</summary>
    <RangeField label={t('text.rotation')} value={value.rotation} min={-12} max={12} suffix="°" onChange={(rotation) => onChange({ rotation })} />
    <RangeField label={t('text.lineHeight')} value={value.lineHeight} min={1} max={2} step={0.05} suffix="×" onChange={(lineHeight) => onChange({ lineHeight })} />
    </details>
  </>
}
