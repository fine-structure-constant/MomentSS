import { usePreviewFocus } from '../hooks/usePreviewFocus'
import { Download, Eye, Frame, Image as ImageIcon, CheckSquare, Pencil, Plus, Search, Trash2, Type } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { ComposerBlock, ImportedAsset, SavedComposition } from '../types'
import type { ResourceLibrary } from '../hooks/useResourceLibrary'
import type { ToastMessage } from './StatusToast'
import type { ConfirmOptions } from './ConfirmDialog'
import { useObjectUrl } from '../hooks/useObjectUrl'
import { LazyBlobImage } from './LazyBlobImage'
import { useI18n, type MessageKey } from '../i18n'
import { UploadDropzone } from './UploadDropzone'
import { StitchPreview } from './StitchPreview'
import { FieldGroup } from './Fields'
import { createTextMeasurer } from '../lib/stitchLayout'
import { compositionLayout, exportResource, resourceFileName } from '../lib/resourceExport'
import { downloadBlob } from '../lib/canvas'
import { DEFAULT_SETTINGS } from '../lib/defaults'
import { DATE_GROUPS, RESOURCE_SORTS, dateGroup, resourceDate, resourceLabel, sortResources, type DateGrouping, type ResourceSort } from '../lib/resourceCatalog'
import { readResourceView, rememberResourceView, RESOURCE_COLUMNS, RESOURCE_KINDS, type ResourceKind } from '../lib/preferences'
import { textStyles } from '../lib/fonts'
import { useTextFonts } from '../hooks/useTextFonts'

function BlobImage({ blob }: { blob: Blob }) {
  const url = useObjectUrl(blob)
  return url ? <img src={url} alt="" /> : <ImageIcon size={21} />
}

type Resource = ImportedAsset | SavedComposition

/** Saved compositions carry their own name; text cards are named by their text. */
function resourceName(resource: Resource, blankText: string): string {
  return resourceLabel(resource, blankText)
}

function resourceKindLabel(resource: Resource, t: (key: MessageKey) => string): string {
  if ('blocks' in resource) return t(resource.kind === 'cover' ? 'resource.coverKind' : 'resource.collageKind')
  return t(resource.type === 'photo' ? 'resource.photoKind' : 'resource.textKind')
}

/** Every piece of text the resource actually renders, for the detail card. */
function resourceText(resource: Resource): string {
  if ('blocks' in resource) {
    const blocks = resource.cover ? [resource.cover.photo, ...resource.blocks] : resource.blocks
    return blocks.flatMap((block) => {
      if (block.type === 'text') return [block.text]
      if (block.type === 'photo') return block.overlay?.text ? [block.overlay.text] : []
      return block.photos.flatMap((photo) => photo.overlay?.text ? [photo.overlay.text] : [])
    }).filter(Boolean).join(' / ')
  }
  if (resource.type === 'text') return resource.text
  return resource.overlay?.text ?? ''
}

function ColumnIcon({ count }: { count: number }) {
  const width = (24 - (count - 1) * 2) / count
  return <svg width="19" height="16" viewBox="0 0 24 20" fill="currentColor" aria-hidden="true">
    {Array.from({ length: count }, (_, i) => <rect key={i} x={i * (width + 2)} y="1" width={width} height="18" rx="1.2" />)}
  </svg>
}

const KIND_LABELS: Record<ResourceKind, MessageKey> = {
  all: 'resource.filterAll',
  photo: 'resource.filterPhoto',
  text: 'resource.filterText',
  collage: 'resource.filterCollage',
}

interface ResourcePanelProps {
  library: ResourceLibrary
  selectedSourceId: string | null
  locate: string | null
  onLocated: () => void
  importing: boolean
  query: string
  setQuery: (query: string) => void
  onFiles: (files: File[]) => Promise<void>
  onText: () => void
  onAdd: (asset: ImportedAsset) => void
  onOpen: (composition: SavedComposition) => void
  onCover: (id: string) => void
  onRenameAsset: (asset: ImportedAsset, name: string) => void
  onToast: (message: ToastMessage) => void
  confirm: (options: ConfirmOptions) => Promise<boolean>
}

export function ResourcePanel({
  library, selectedSourceId, locate, onLocated, importing, query, setQuery, onFiles, onText, onAdd, onOpen, onCover, onRenameAsset, onToast, confirm,
}: ResourcePanelProps) {
  const { t, locale } = useI18n()
  const [busy, setBusy] = useState(false)
  const [exportProgress, setExportProgress] = useState('')
  const [detailId, setDetailId] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [view, setView] = useState(() => ({ kind: 'all' as ResourceKind, columns: 3, sort: 'imported-desc' as ResourceSort, group: 'imported' as DateGrouping, ...readResourceView() }))
  const [managing, setManaging] = useState(false)
  const [checked, setChecked] = useState<string[]>([])
  const [now, setNow] = useState(Date.now)
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null)
  const panel = useRef<HTMLElement>(null)

  useEffect(() => { rememberResourceView(view) }, [view])
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    const timer = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])

  const name = (resource: Resource) => resourceName(resource, t('stitch.blankText'))
  // Derived from the library so renaming or editing keeps the open card in sync; a deleted
  // resource closes the card by itself.
  const detail = useMemo(
    () => detailId ? library.assets.find((asset) => asset.id === detailId) ?? library.compositions.find((composition) => composition.id === detailId) ?? null : null,
    [detailId, library.assets, library.compositions],
  )
  const normalized = query.trim().toLocaleLowerCase()
  const matches = (text: string) => !normalized || text.toLocaleLowerCase().includes(normalized)
  // Text content is searchable too, so a card can be found by what it says.
  const visibleAssets = useMemo(
    () => library.assets.filter((asset) => {
      const kind = asset.type === 'photo' ? 'photo' : 'text'
      return (view.kind === 'all' || view.kind === kind) && (matches(resourceName(asset, '')) || matches(asset.type === 'photo' ? asset.overlay?.text ?? '' : asset.text))
    }),
    // `matches` closes over the normalized query only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [library.assets, view.kind, normalized],
  )
  const visibleSaved = useMemo(
    () => view.kind === 'all' || view.kind === 'collage'
      ? library.compositions.filter((composition) => matches(composition.name) || matches(resourceText(composition)))
      : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [library.compositions, view.kind, normalized],
  )
  const sortedItems = sortResources([...visibleAssets, ...visibleSaved], view.sort, locale)
  const groupOf = (resource: Resource) => dateGroup(resourceDate(resource, view.group === 'captured' ? 'captured' : 'imported'), now)
  const items = view.group === 'none' ? sortedItems : DATE_GROUPS.flatMap((group) => sortedItems.filter((item) => groupOf(item) === group))
  const target = library.lastSavedId ?? locate
  const hiddenTarget = !!target && !items.some((item) => item.id === target)
  const reveal = () => { setQuery(''); setView((current) => ({ ...current, kind: 'all' })) }
  useEffect(() => {
    if (!target) return
    if (hiddenTarget) {
      if (library.lastSavedId) reveal()
      else panel.current?.querySelector('.locate-note')?.scrollIntoView({ block: 'center' })
      return
    }
    const card = [...(panel.current?.querySelectorAll<HTMLElement>('[data-resource-id]') ?? [])].find((item) => item.dataset.resourceId === target)
    if (!card) return
    card.scrollIntoView({ block: 'center' })
    card.querySelector<HTMLElement>('.resource-tile__open')?.focus({ preventScroll: true })
    card.animate([{ outline: '3px solid #168695', outlineOffset: '2px' }, { outline: '3px solid transparent', outlineOffset: '2px' }], { duration: 2000 })
    if (library.lastSavedId) library.clearSavedFocus()
    onLocated()
  }, [target, hiddenTarget, library.lastSavedId])
  const filtered = items.length
  const searching = !!normalized || view.kind !== 'all'
  const toggleChecked = (id: string) => setChecked((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
  const selectedIds = checked.filter((id) => items.some((item) => item.id === id))
  const selectedAssets = items.filter((item): item is ImportedAsset => !('blocks' in item) && selectedIds.includes(item.id))
  const bulkRemove = async (ids: string[], clear = false) => {
    if (!ids.length || busy) return
    const ok = await confirm({ title: t(clear ? 'bulk.clearTitle' : 'bulk.deleteTitle'), body: t('bulk.deleteBody', { count: ids.length }), confirmLabel: t('resource.removeConfirm'), tone: 'danger' })
    if (!ok) return
    setBusy(true)
    try {
      const restore = await library.deleteResources(ids)
      setChecked([])
      onToast({ text: t('bulk.deleted', { count: ids.length }), tone: 'info', action: { label: t('common.undo'), onAction: () => { void restore().catch(() => onToast({ text: t('resource.saveError'), tone: 'warning' })) } } })
    } catch { onToast({ text: t('resource.saveError'), tone: 'warning' }) }
    finally { setBusy(false) }
  }
  const bulkExport = async (format: 'image/png' | 'image/jpeg') => {
    if (busy || !selectedIds.length) return
    setBusy(true)
    try {
      const entries: Record<string, Uint8Array> = {}
      let size = 0
      const selected = items.filter((item) => selectedIds.includes(item.id))
      for (const [index, resource] of selected.entries()) {
        setExportProgress(t('bulk.exporting', { current: index + 1, total: selected.length }))
        const { blob } = await exportResource(resource, format)
        size += blob.size
        if (size > 200 * 1024 * 1024) throw new Error('export-budget')
        entries[`${String(index + 1).padStart(3, '0')}-${resourceFileName(name(resource), format)}`] = new Uint8Array(await blob.arrayBuffer())
      }
      const { zipSync } = await import('fflate')
      const archive = zipSync(entries, { level: 0 })
      downloadBlob(new Blob([new Uint8Array(archive)], { type: 'application/zip' }), `MomentSS-${new Date().toISOString().slice(0, 10)}.zip`)
      onToast({ text: t('flow.download'), tone: 'success' })
    } catch (error) { onToast({ text: t(error instanceof Error && error.message === 'export-budget' ? 'bulk.limit' : 'resource.exportError'), tone: 'warning' }) }
    finally { setBusy(false); setExportProgress('') }
  }

  const download = async (resource: Resource, format: 'image/png' | 'image/jpeg') => {
    if (busy) return
    setBusy(true)
    try {
      const { blob, report } = await exportResource(resource, format)
      downloadBlob(blob, resourceFileName(resourceName(resource, ''), format))
      onToast({ text: t(report.reduced ? 'stitch.downloadReduced' : 'resource.exported', { width: report.width, height: report.height }), tone: report.reduced ? 'warning' : 'success' })
    } catch { onToast({ text: t('resource.exportError'), tone: 'warning' }) }
    finally { setBusy(false) }
  }

  const exportRow = (resource: Resource) => <div className="resource-export-actions">
    {(['image/png', 'image/jpeg'] as const).map((format) => <button key={format} type="button" disabled={busy}
      aria-label={t('resource.exportAs', { format: format === 'image/png' ? 'PNG' : 'JPG', name: name(resource) })}
      onClick={() => void download(resource, format)}><Download size={14} />{format === 'image/png' ? 'PNG' : 'JPG'}</button>)}
  </div>

  const removeAsset = async (asset: ImportedAsset) => {
    const ok = await confirm({
      title: t('resource.removeAssetTitle'),
      body: t('resource.removeAssetBody', { name: name(asset) }),
      confirmLabel: t('resource.removeConfirm'),
      tone: 'danger',
    })
    if (!ok) return
    let restore: () => Promise<void>
    try { restore = await library.deleteResources([asset.id]) }
    catch { onToast({ text: t('resource.saveError'), tone: 'warning' }); return }
    onToast({
      text: t('resource.assetRemoved', { name: name(asset) }),
      tone: 'info',
      action: { label: t('common.undo'), onAction: () => { void restore().catch(() => onToast({ text: t('resource.saveError'), tone: 'warning' })) } },
    })
  }

  const removeSaved = async (composition: SavedComposition) => {
    const ok = await confirm({
      title: t('resource.removeCompositionTitle'),
      body: t('resource.removeCompositionBody', { name: composition.name }),
      confirmLabel: t('resource.removeConfirm'),
      tone: 'danger',
    })
    if (!ok) return
    try {
      const restore = await library.deleteResources([composition.id])
      onToast({
        text: t('resource.compositionRemoved', { name: composition.name }),
        tone: 'info',
        action: { label: t('common.undo'), onAction: () => { void restore().catch(() => onToast({ text: t('resource.saveError'), tone: 'warning' })) } },
      })
    } catch { onToast({ text: t('resource.saveError'), tone: 'warning' }) }
  }

  const commitRename = () => {
    if (!renaming) return
    const next = renaming.value.trim().slice(0, 80)
    const asset = library.assets.find((item) => item.id === renaming.id)
    const composition = library.compositions.find((item) => item.id === renaming.id)
    if (next && asset) onRenameAsset(asset, next)
    else if (next && composition) {
      void library.addComposition({ ...composition, name: next })
        .then(() => onToast({ text: t('resource.renamed', { name: next }), tone: 'success' }))
        .catch(() => onToast({ text: t('resource.saveError'), tone: 'warning' }))
    }
    setRenaming(null)
  }

  /** Renaming lives in the detail card, so the tile stays a plain name plus a view button. */
  const nameRow = (resource: Resource) => {
    const current = name(resource)
    if (renaming?.id !== resource.id) return <span className="resource-detail__name" title={current}>{current}</span>
    return <span className="rename-field">
      <input
        className="rename-field__input"
        value={renaming.value}
        autoFocus
        maxLength={80}
        aria-label={t('resource.renameAssetLabel', { name: current })}
        onChange={(event) => setRenaming({ id: resource.id, value: event.currentTarget.value })}
        onKeyDown={(event) => {
          if (event.key === 'Enter') { event.preventDefault(); commitRename() }
          if (event.key === 'Escape') { event.preventDefault(); setRenaming(null) }
        }}
      />
      <button type="button" className="rename-field__save" onClick={commitRename}>{t('resource.renameSave')}</button>
    </span>
  }

  const thumbnail = (resource: Resource) => {
    if ('blocks' in resource) return <LazyBlobImage blob={resource.thumbnail} />
    if (resource.type === 'photo') return <LazyBlobImage turns={resource.turns} blob={resource.thumbnail ?? resource.blob} />
    // The text itself sits under the thumbnail, so the tile only needs the card glyph.
    return <Type size={24} />
  }

  /**
   * One primary action per resource: put it on the canvas, keep working on a collage, or go
   * straight to the cover of an existing cover composition. Collages keep the cover action
   * as a secondary, so nothing that used to be reachable is lost.
   */
  const actions = (resource: Resource) => {
    if (!('blocks' in resource)) {
      return { primary: { label: t('stitch.addToCanvas'), run: () => onAdd(resource) }, cover: null }
    }
    if (resource.kind === 'collage') {
      return {
        primary: { label: t('resource.edit'), run: () => onOpen(resource) },
        cover: { label: t('resource.makeCover'), run: () => onCover(resource.id) },
      }
    }
    return { primary: { label: t('resource.adjustCover'), run: () => onCover(resource.id) }, cover: null }
  }

  /** Compositions have no layer to adjust, so a click there opens the card instead. */
  const openResource = (resource: Resource) => {
    if (managing) toggleChecked(resource.id)
    else setDetailId(resource.id)
  }

  const removeFrom = (resource: Resource) => {
    setDetailId(null)
    if ('blocks' in resource) void removeSaved(resource)
    else void removeAsset(resource)
  }

  const renameTrigger = (resource: Resource) => <button
    type="button"
    className="icon-button icon-button--tiny"
    aria-label={t('resource.renameAsset', { name: name(resource) })}
    title={t('resource.rename')}
    onClick={() => setRenaming({ id: resource.id, value: name(resource) })}
  ><Pencil size={13} /></button>

  return <section ref={panel} className={`studio-pane studio-pane--import${dragging ? ' is-dragging' : ''}`} role="tabpanel"
    onDragOver={(event) => {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      if (!importing) setDragging(true)
    }}
    onDragLeave={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
    }}
    onDrop={(event) => {
      setDragging(false)
      if (event.defaultPrevented || !event.dataTransfer.files.length) return
      event.preventDefault()
      if (!importing) void onFiles(Array.from(event.dataTransfer.files))
    }}>
    <div className="panel-heading"><div><h2>{t('stitch.addContent')}</h2><p>{t('upload.private')}</p></div></div>
    <div className="import-actions">
      <UploadDropzone compact multiple busy={importing} onFiles={onFiles} label={t('stitch.addPhotos')} />
      <button type="button" className="secondary-button compact-action" onClick={onText}><Type size={17} />{t('stitch.textCard')}</button>
    </div>

    <div className="resource-toolbar">
      {hiddenTarget && <div className="locate-note" role="status">{t('flow.filtered')}
        <button type="button" className="text-button" onClick={reveal}>{t('flow.reveal')}</button>
        <button className="icon-button" aria-label={t('common.close')} onClick={onLocated}>×</button>
      </div>}
      <label className="search-field">
        <Search size={15} aria-hidden="true" />
        <span className="visually-hidden">{t('resource.searchLabel')}</span>
        <input
          type="search"
          value={query}
          placeholder={t('resource.searchPlaceholder')}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        {query && <button type="button" className="search-field__clear" aria-label={t('resource.searchClear')} onClick={() => setQuery('')}>{t('common.clear')}</button>}
      </label>
      <div className="resource-filters">
        <div className="segmented resource-kind" role="group" aria-label={t('resource.filterLabel')}>
          {RESOURCE_KINDS.map((value) => (
            <button key={value} type="button" className={view.kind === value ? 'is-active' : ''} aria-pressed={view.kind === value}
              onClick={() => setView((current) => ({ ...current, kind: value }))}>{t(KIND_LABELS[value])}</button>
          ))}
        </div>
        <div className="segmented resource-columns" role="group" aria-label={t('resource.columnsLabel')}>
          {RESOURCE_COLUMNS.map((value) => (
            <button key={value} type="button" className={view.columns === value ? 'is-active' : ''} aria-pressed={view.columns === value}
              aria-label={t('resource.columnsValue', { count: value })} title={t('resource.columnsValue', { count: value })}
              onClick={() => setView((current) => ({ ...current, columns: value }))}><ColumnIcon count={value} /></button>
          ))}
        </div>
      </div>
      <div className="resource-sort-controls">
        <label className="field"><span className="field__label">{t('sort.label')}</span><select value={view.sort} onChange={(event) => { const sort = event.currentTarget.value as ResourceSort; setView((current) => ({ ...current, sort })) }}>{RESOURCE_SORTS.map((sort) => <option key={sort} value={sort}>{t(`sort.${sort}`)}</option>)}</select></label>
        <label className="field"><span className="field__label">{t('dates.basis')}</span><select value={view.group} onChange={(event) => { const group = event.currentTarget.value as DateGrouping; setView((current) => ({ ...current, group })) }}>{(['none', 'imported', 'captured'] as const).map((group) => <option key={group} value={group}>{t(`dates.${group}`)}</option>)}</select></label>
      </div>
      <div className="resource-manage-actions">
        <span className="resource-toolbar__count">{t('resource.matchCount', { count: filtered })}</span>
        <button type="button" className="secondary-button" aria-pressed={managing} onClick={() => { setManaging((value) => !value); setChecked([]) }}><CheckSquare size={15} />{t(managing ? 'common.done' : 'bulk.manage')}</button>
        <button type="button" className="icon-button clear-assets" title={t('bulk.clear')} aria-label={t('bulk.clear')}
          disabled={busy || !library.assets.length} onClick={() => void bulkRemove(library.assets.map((item) => item.id), true)}><Trash2 size={16} /></button>
      </div>
      {managing && <div className="resource-bulk-bar"><label><input type="checkbox" checked={!!items.length && items.every((item) => checked.includes(item.id))} onChange={(event) => setChecked(event.currentTarget.checked ? items.map((item) => item.id) : [])} />{t('bulk.selectFiltered', { count: items.length })}</label><span role="status">{exportProgress || t('bulk.selected', { count: selectedIds.length })}</span><div>{(['image/png', 'image/jpeg'] as const).map((format) => <button key={format} type="button" className="secondary-button" disabled={busy || !selectedIds.length} onClick={() => void bulkExport(format)}>{t('bulk.export', { format: format === 'image/png' ? 'PNG' : 'JPG' })}</button>)}<button type="button" className="danger-button" disabled={busy || !selectedIds.length} onClick={() => void bulkRemove(selectedIds)}>{t('bulk.delete')}</button></div></div>}
      {managing && <button type="button" className="secondary-button" disabled={busy || !selectedAssets.length} onClick={() => selectedAssets.forEach(onAdd)}>{t('bulk.addOrdered', { count: selectedAssets.length })}</button>}
    </div>

    {items.length ? (
      <div className="asset-grid" style={{ gridTemplateColumns: `repeat(${view.columns}, minmax(0, 1fr))` }}>
        {items.map((resource, index) => {
          const isComposition = 'blocks' in resource
          const isText = !('blocks' in resource) && resource.type === 'text'
          const text = resourceText(resource)
          const primary = actions(resource).primary
          const ActionIcon = isComposition ? Pencil : Plus
          return <Fragment key={resource.id}>
          {view.group !== 'none' && (index === 0 || groupOf(items[index - 1]) !== groupOf(resource)) && <h3 className="resource-date-heading">{t(`dates.${groupOf(resource)}`)}<span>{items.filter((item) => groupOf(item) === groupOf(resource)).length}</span></h3>}
          <div
            className={`resource-tile ${managing ? 'is-managing' : ''} ${isText ? 'resource-tile--text' : ''} ${isComposition ? 'resource-tile--collage' : ''} ${!isComposition && selectedSourceId === resource.id ? 'is-selected' : ''}`}
            data-resource-id={resource.id}
            data-checked={managing && checked.includes(resource.id) || undefined}
            data-composition-id={isComposition ? resource.id : undefined}
          >
            {managing && <input className="resource-tile__check" type="checkbox" aria-label={t('bulk.selectNamed', { name: name(resource) })} checked={checked.includes(resource.id)} onChange={() => toggleChecked(resource.id)} />}
            <button type="button" className="resource-tile__open" aria-label={t('resource.selectForAdjust', { name: name(resource) })} title={name(resource)} onClick={() => openResource(resource)}>
              <span className="resource-tile__thumb">{thumbnail(resource)}</span>
              <span className="resource-tile__name" title={name(resource)}>{name(resource)}</span>
              <span className="resource-tile__date" title={resource.capturedLocalTime && resource.capturedOffsetMinutes === undefined ? t('dates.noZone') : undefined}>{resourceDate(resource, view.group === 'captured' ? 'captured' : 'imported') ? new Date(resourceDate(resource, view.group === 'captured' ? 'captured' : 'imported')!).toLocaleDateString(locale, { month: 'short', day: 'numeric' }) : t('dates.unknown')}</span>
              {text && <span className="resource-tile__text" title={text}>{text}</span>}
            </button>
            <span className="resource-tile__caption">
              <button type="button" className="resource-tile__add" onClick={primary.run} title={primary.label} aria-label={primary.label}><ActionIcon size={14} /><span>{primary.label}</span></button>
              <button type="button" className="resource-tile__eye" aria-label={t('resource.viewDetails', { name: name(resource) })} title={t('resource.view')} onClick={() => setDetailId(resource.id)}><Eye size={14} /></button>
            </span>
          </div></Fragment>
        })}
      </div>
    ) : <div className="mini-empty"><ImageIcon size={26} /><p>{searching ? t('resource.noMatch') : t('stitch.assetLibraryEmpty')}</p></div>}
    <p className="asset-library-hint">{t('stitch.assetLibraryHint')}</p>

    {detail && <ResourceDetail
      resource={detail}
      busy={busy}
      locale={locale}
      primaryLabel={actions(detail).primary.label}
      onPrimary={() => { const resource = detail; setDetailId(null); actions(resource).primary.run() }}
      coverLabel={actions(detail).cover?.label}
      onCoverAction={() => { const resource = detail; setDetailId(null); actions(resource).cover?.run() }}
      onClose={() => setDetailId(null)}
      onRemove={() => removeFrom(detail)}
      onRename={() => setRenaming({ id: detail.id, value: name(detail) })}
      nameRow={nameRow(detail)}
      renameTrigger={renameTrigger(detail)}
      exports={exportRow(detail)}
    />}
  </section>
}

interface ResourceDetailProps {
  resource: Resource
  busy: boolean
  locale: string
  primaryLabel: string
  onPrimary: () => void
  coverLabel?: string
  onCoverAction: () => void
  onClose: () => void
  onRemove: () => void
  onRename: () => void
  nameRow: ReactNode
  renameTrigger: ReactNode
  exports: ReactNode
}

/**
 * The detail card is the only place that shows the full picture: a large structured preview,
 * the text the resource actually renders, its metadata and every action that used to be
 * crammed into the grid tile.
 */
function ResourceDetail({ resource, busy, locale, primaryLabel, onPrimary, coverLabel, onCoverAction, onClose, onRemove, onRename, nameRow, renameTrigger, exports }: ResourceDetailProps) {
  const { t } = useI18n()
  const { stage, focusedId, focus: setFocusedId } = usePreviewFocus<HTMLDivElement>()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const dialog = useRef<HTMLElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const fontState = useTextFonts(textStyles('blocks' in resource ? [...resource.blocks, ...(resource.cover ? [resource.cover.photo] : [])] : [resource]))
  const measure = useMemo(() => createTextMeasurer(), [fontState.revision])

  const composition = useMemo(() => 'blocks' in resource ? resource : {
    name: resourceName(resource, ''),
    blocks: [resource] as ComposerBlock[],
    settings: { ...DEFAULT_SETTINGS, width: resource.type === 'photo' ? resource.width : DEFAULT_SETTINGS.width },
    cover: undefined,
  }, [resource])
  const layout = useMemo(() => compositionLayout(composition, measure), [composition, measure])
  const text = resourceText(resource)
  const kindLabel = resourceKindLabel(resource, t)
  const size = `${layout.width} × ${Math.round(layout.height)}`
  const textLabel: MessageKey = !('blocks' in resource) && resource.type === 'photo' ? 'resource.overlayLabel' : 'resource.textLabel'

  useEffect(() => {
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    close.current?.focus()
    return () => { document.body.style.overflow = previousOverflow; if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true }) }
  }, [])

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section ref={dialog} className="resource-detail" role="dialog" aria-modal="true" aria-labelledby="resource-detail-title" onKeyDown={(event) => {
      if (event.key === 'Escape') { event.stopPropagation(); if (focusedId) { setFocusedId(null); close.current?.focus() } else onClose() }
      if (event.key !== 'Tab') return
      const controls = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, textarea, [tabindex="0"]') ?? [])].filter((element) => element.offsetParent !== null)
      const first = controls[0], last = controls.at(-1)
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }}>
      <header>
        <div>
          <h2 id="resource-detail-title">{resourceName(resource, t('stitch.blankText'))}</h2>
          <p><span className="resource-detail__badge">{kindLabel}</span>{size}</p>
        </div>
        <button ref={close} type="button" className="secondary-button" onClick={onClose}>{t('common.close')}</button>
      </header>

      <div className="resource-detail__body">
        <div ref={stage} className="resource-detail__stage">
          <StitchPreview layout={layout} background={composition.cover?.background ?? composition.settings.background} measure={measure} selectedId={selectedId} focusedId={focusedId} onSelect={(id, focus) => { setSelectedId(id); setFocusedId(focus) }} onFocus={(id) => { setFocusedId(id); if (!id) close.current?.focus() }} />
        </div>

        <aside className="resource-detail__side">
          <FieldGroup title={t('resource.metaHeading')}>
            <dl className="resource-meta">
              <div><dt>{t('resource.nameLabel')}</dt><dd>{nameRow}{renameTrigger}</dd></div>
              <div><dt>{t('resource.typeLabel')}</dt><dd>{kindLabel}</dd></div>
              <div><dt>{t('resource.sizeLabel')}</dt><dd>{size}</dd></div>
              {text && <div><dt>{t(textLabel)}</dt><dd className="resource-meta__text">{text}</dd></div>}
              {'blocks' in resource && <div><dt>{t('resource.layersLabel')}</dt><dd>{t('resource.layerCount', { count: resource.blocks.length })}</dd></div>}
              {'blocks' in resource && <div><dt>{t('resource.createdLabel')}</dt><dd>{new Date(resource.createdAt).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' })}</dd></div>}
            </dl>
          </FieldGroup>

          <FieldGroup title={t('resource.actionsHeading')}>
            <div className="resource-detail__actions">
              <button type="button" className="primary-button" onClick={onPrimary}><Plus size={16} />{primaryLabel}</button>
              <div className="resource-detail__actions-row">
                <button type="button" className="secondary-button" onClick={onRename}><Pencil size={15} />{t('resource.rename')}</button>
                {coverLabel && <button type="button" className="secondary-button" onClick={onCoverAction}><Frame size={15} />{coverLabel}</button>}
                <button type="button" className="secondary-button secondary-button--danger" onClick={onRemove} disabled={busy}><Trash2 size={15} />{t('resource.removeConfirm')}</button>
              </div>
            </div>
          </FieldGroup>

          <FieldGroup title={t('resource.exportHeading')}>{exports}</FieldGroup>
        </aside>
      </div>
    </section>
  </div>
}
