import { useArtworkUrl } from '../hooks/useArtworkUrl'
import { useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useI18n } from '../i18n'
import { emojiArtwork } from '../lib/emojiArt'
import { installPlugin } from '../lib/featurePlugins'
import { EMOJI_CATEGORIES, EMOJI_ENTRIES, loadEmojiCatalog, readRecentEmoji, rememberEmoji, searchEmoji, type EmojiCategory, type EmojiEntry } from '../lib/emoji'

export function Artwork({ value, src: path }: { value: string; src?: string }) {
  const src = useArtworkUrl(path)
  const [state, setState] = useState({ src, phase: 'loading' })
  const phase = state.src === src ? state.phase : 'loading'
  return src && phase !== 'failed' ? <span className={`emoji-artwork${phase === 'ready' ? ' is-ready' : ''}`}><span aria-hidden="true">{value}</span><img key={src} src={src} alt={value} loading="lazy" decoding="async" width={26} height={26} onLoad={() => setState({ src, phase: 'ready' })} onError={() => setState({ src, phase: 'failed' })} /></span> : <>{value}</>
}
const PAGE = 72
export function EmojiPicker({ id, onInsert, onClose, style }: { id: string; onInsert: (emoji: string) => void; onClose: () => void; style?: string }) {
  const { t, locale } = useI18n()
  const [query, setQuery] = useState(''), [category, setCategory] = useState<EmojiCategory>('faces')
  const [entries, setEntries] = useState(EMOJI_ENTRIES), [loading, setLoading] = useState(true), [error, setError] = useState(false)
  const [recent] = useState(readRecentEmoji), [limit, setLimit] = useState(PAGE), [fallback, setFallback] = useState(false)
  const search = useRef<HTMLInputElement>(null), resultsPanel = useRef<HTMLDivElement>(null), active = useRef(true)
  const graphic = !!style && style !== 'native'
  const results = useMemo(() => searchEmoji(query, category, entries).filter((entry) => !graphic || fallback || emojiArtwork(entry.value, style)), [query, category, entries, graphic, fallback, style])
  const load = async (install = false) => {
    setLoading(true); setError(false)
    try { if (install) await installPlugin('emoji-catalog'); const catalog = await loadEmojiCatalog(); if (active.current) setEntries(catalog) }
    catch { if (active.current) setError(true) } finally { if (active.current) setLoading(false) }
  }
  useEffect(() => { active.current = true; search.current?.focus({ preventScroll: true }); void load(); return () => { active.current = false } }, [])
  useEffect(() => { setLimit(PAGE); if (resultsPanel.current) resultsPanel.current.scrollTop = 0 }, [query, category, style, fallback])
  const grid = (items: EmojiEntry[]) => <div className="emoji-picker__grid">{items.map((entry) => {
    const src = emojiArtwork(entry.value, style), nativeFallback = graphic && !src
    return <button key={entry.value} type="button" title={entry.names[locale] + (nativeFallback ? ` · ${t('emoji.fallbackHint')}` : '')} data-native-fallback={nativeFallback || undefined} aria-label={t('emoji.insert', { emoji: entry.value, name: entry.names[locale] })} onClick={() => { rememberEmoji(entry.value); onInsert(entry.value) }}><Artwork value={entry.value} src={src} /></button>
  })}</div>
  return <section id={id} className="emoji-picker" aria-label={t('emoji.title')} onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose() } }}>
    <div className="emoji-picker__header"><label className="field"><span className="visually-hidden">{t('emoji.search')}</span><input ref={search} type="search" value={query} placeholder={t('emoji.searchPlaceholder')} onChange={(event) => setQuery(event.currentTarget.value)} /></label><button type="button" className="icon-button" onClick={onClose} aria-label={t('emoji.close')}><X size={16} /></button></div>
    <div className="emoji-picker__categories" aria-label={t('emoji.categories')}>{EMOJI_CATEGORIES.map((value) => <button key={value} type="button" aria-pressed={!query.trim() && category === value} onClick={() => { setCategory(value); setQuery('') }}>{t(`emoji.${value}`)}</button>)}</div>
    <div className="emoji-picker__status"><span role="status">{t(loading ? 'emoji.catalogLoading' : 'emoji.count', { count: results.length })}</span>{graphic && <label><input type="checkbox" checked={fallback} onChange={(event) => setFallback(event.currentTarget.checked)} />{t('emoji.fallback')}</label>}</div>
    {error && <p className="emoji-picker__error">{t('emoji.catalogFailed')} <button className="text-button" onClick={() => void load(true)}>{t('emoji.catalogRetry')}</button></p>}
    {!query.trim() && recent.length > 0 && <div className="emoji-picker__recent"><p>{t('emoji.recent')}</p>{grid(recent.map((value) => entries.find((entry) => entry.value === value)).filter((entry): entry is EmojiEntry => !!entry))}</div>}
    <div ref={resultsPanel} className="emoji-picker__results">{results.length ? <>{grid(results.slice(0, limit))}{limit < results.length && <button className="emoji-picker__more" onClick={() => setLimit((value) => value + PAGE)}>{t('emoji.more', { count: Math.min(PAGE, results.length - limit) })}</button>}</> : <p className="emoji-picker__empty">{t(loading ? 'emoji.catalogLoading' : 'emoji.empty')}</p>}</div>
  </section>
}
