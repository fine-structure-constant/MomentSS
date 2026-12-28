import { CopyPlus, FolderOpen, Save, SquareDashed, Type } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { CoverRecipe, CropState, PhotoBlock, PhotoOverlay, CoverEdit } from '../types'
import type { ResourceLibrary } from '../hooks/useResourceLibrary'
import { PhotoTextEditorModal } from '../components/PhotoTextEditorModal'
import { usePreviewFocus } from '../hooks/usePreviewFocus'
import { readOverlayStylePreset } from '../lib/preferences'
import { createPhotoOverlay, DEFAULT_CROP } from '../lib/defaults'
import { buildStitchLayout, createTextMeasurer } from '../lib/stitchLayout'
import { buildCoverLayout, suggestCoverBoundary } from '../lib/coverLayout'
import { createComposition } from '../lib/resourceExport'
import { LazyBlobImage } from '../components/LazyBlobImage'
import { turnPhoto } from '../lib/orientation'
import { CropEditor, RotateButton } from '../components/CropEditor'
import { PhotoPlacementPreview, StitchPreview } from '../components/StitchPreview'
import { FieldGroup, RangeField } from '../components/Fields'
import type { ToastMessage } from '../components/StatusToast'
import { useI18n } from '../i18n'
import { textStyles } from '../lib/fonts'
import { useTextFonts } from '../hooks/useTextFonts'

interface CoverToolProps {
  library: ResourceLibrary
  initialCompositionId: string | null
  onResources: () => void
  onToast: (message: ToastMessage) => void
}

export function CoverTool({ library, initialCompositionId, onResources, onToast }: CoverToolProps) {
  const { t, locale } = useI18n()
  const { cover, updateCover, compositions } = library
  const [compositionId, setCompositionId] = useState(() => {
    const requested = [initialCompositionId, cover.activeId].find((id) => compositions.some((item) => item.id === id))
    return requested || compositions[0]?.id || ''
  })
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { stage, focusedId, focus, reset } = usePreviewFocus<HTMLElement>()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const composition = compositions.find((item) => item.id === compositionId)
  const original = composition?.cover
  const archivedPhotoId = '@saved'
  const saved = cover.edits[compositionId]
  const assets = library.assets.filter((item): item is PhotoBlock => item.type === 'photo')
  const sources = new Map(assets.map((item) => [item.id, item]))
  if (original) sources.set(archivedPhotoId, { ...original.photo, cropZoom: original.crop.zoom, cropX: original.crop.x, cropY: original.crop.y })
  for (const [id, candidate] of Object.entries(saved?.candidates ?? {})) sources.set(id, candidate)
  const photoId = saved?.photoId ?? (original ? archivedPhotoId : assets[0]?.id ?? '')
  const photo = sources.get(photoId)
  const crop = useMemo(() => photo ? { zoom: photo.cropZoom ?? 1, x: photo.cropX ?? 0, y: photo.cropY ?? 0 } : DEFAULT_CROP, [photo])
  const fontState = useTextFonts(textStyles([...(composition?.blocks ?? []), ...(photo ? [photo] : [])]))
  const measure = useMemo(() => createTextMeasurer(), [fontState.revision])
  const baseLayout = useMemo(() => composition ? buildStitchLayout(composition.blocks, composition.settings, measure) : null, [composition, measure])
  const insertAt = Math.min(saved?.insertAt ?? original?.insertAt ?? (baseLayout ? suggestCoverBoundary(baseLayout) : 0), composition?.blocks.length ?? 0)
  const spacing = saved?.spacing ?? original?.spacing ?? 0
  const background = saved?.background ?? original?.background ?? composition?.settings.background ?? '#ffffff'
  useEffect(() => {
    if (compositionId && cover.activeId !== compositionId) updateCover((state) => ({ ...state, activeId: compositionId }))
  }, [compositionId, cover.activeId, updateCover])
  const patch = (change: Partial<CoverEdit>, candidate?: PhotoBlock) => {
    if (!composition) return
    updateCover((state) => {
      const previous = state.edits[compositionId]
      const candidates = { ...previous?.candidates }
      if (candidate) candidates[change.photoId ?? photoId] = candidate
      else if (photo && !candidates[photoId]) candidates[photoId] = photo
      const edit = { ...(previous ?? { insertAt, spacing, background, photoId }), ...change, candidates }
      return { activeId: compositionId, edits: { ...state.edits, [compositionId]: edit } }
    })
  }
  const setCrop = (value: CropState) => photo && patch({}, { ...photo, cropZoom: value.zoom, cropX: value.x, cropY: value.y })
  const setInsertAt = (value: number) => patch({ insertAt: value })
  const commitText = (overlay: PhotoOverlay, edited: PhotoBlock) => {
    patch({}, { ...edited, overlay })
    setEditing(false)
  }
  const removeText = () => {
    if (!photo) return
    const overlay = photo.overlay
    patch({}, { ...photo, overlay: undefined })
    setEditing(false)
    onToast({ text: t('stitch.overlayRemoved'), tone: 'info', action: { label: t('common.undo'), onAction: () => {
      updateCover((state) => {
        const edit = state.edits[compositionId], item = edit?.candidates[photoId]
        if (!item || item.overlay) return state
        return { ...state, edits: { ...state.edits, [compositionId]: { ...edit, candidates: { ...edit.candidates, [photoId]: { ...item, overlay } } } } }
      })
    } } })
  }
  const switchBase = (id: string, discard = false) => {
    if (discard) updateCover((state) => {
      const edits = { ...state.edits }
      delete edits[compositionId]
      return { activeId: id, edits }
    })
    reset()
    setSelectedId(null)
    setCompositionId(id)
    setPendingId(null)
  }
  const chooseBase = (id: string) => {
    if (compositionId !== id) saved ? setPendingId(id) : switchBase(id)
  }
  const photoLabel = (item: PhotoBlock, key: string) => {
    const name = item.displayName || item.name
    const date = item.capturedAt ?? item.fileModifiedAt ?? item.importedAt
    return [name, key === archivedPhotoId ? t('cover.savedPhotoVersion') : '', date ? new Date(date).toLocaleDateString(locale) : ''].filter(Boolean).join(' · ')
  }
  const recipe = useMemo<CoverRecipe | null>(() => photo ? { photo, crop, insertAt, spacing, background } : null, [photo, crop, insertAt, spacing, background])
  const result = useMemo(() => composition && recipe ? buildCoverLayout(composition.blocks, composition.settings, recipe, measure) : null, [composition, recipe, measure])
  const coverPlacement = result?.layout.items.find((item) => item.block.id === result.coverId)?.photos[0]
  const choosePhoto = (id: string) => {
    reset()
    setSelectedId(null)
    patch({ photoId: id }, sources.get(id))
  }
  const saveCover = async (mode: 'copy' | 'update') => {
    if (!composition || !recipe || busy) return
    setBusy(true)
    try {
      const saved = await createComposition(t('resource.coverName', { number: library.compositions.length + 1 }), composition.blocks, composition.settings, recipe)
      const target = mode === 'update' && composition.kind === 'cover' ? composition : null
      await library.addComposition(target ? { ...saved, id: target.id, name: target.name, createdAt: target.createdAt, updatedAt: Date.now() } : { ...saved, updatedAt: saved.createdAt })
      updateCover((state) => {
        const edits = { ...state.edits }
        if (target) delete edits[target.id]
        return { activeId: target?.id ?? saved.id, edits }
      })
      onToast({ text: t('flow.stored', { name: target?.name ?? saved.name }), tone: 'success' })
      onResources()
    } catch { onToast({ text: t('resource.saveError'), tone: 'warning' }) }
    finally { setBusy(false) }
  }

  return <div className="cover-composer">
    <div className="cover-controls">
    <section className="cover-composer__sources">
      <FieldGroup title={t('cover.chooseResources')}>
        <label className="field"><span className="field__label">{t('cover.savedLongImage')}</span><select value={compositionId} onChange={(event) => chooseBase(event.currentTarget.value)}>
          <option value="">{t('cover.chooseLongImage')}</option>{library.compositions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <div className="cover-options">{compositions.map((item) => <button type="button" key={item.id} aria-pressed={compositionId === item.id} onClick={() => chooseBase(item.id)} title={item.name}>
          <LazyBlobImage blob={item.thumbnail} /><span>{item.name}</span>
        </button>)}</div>
        <label className="field"><span className="field__label">{t('cover.coverPhoto')}</span><select disabled={!composition} value={photoId} onChange={(event) => choosePhoto(event.currentTarget.value)}>
          <option value="">{t('cover.choosePhoto')}</option>
          {[...sources].map(([id, item]) => <option key={id} value={id}>{photoLabel(item, id)}</option>)}
        </select></label>
        <div className="cover-options">{[...sources].map(([id, item]) => <button type="button" key={id} disabled={!composition} aria-pressed={photoId === id} onClick={() => choosePhoto(id)} title={photoLabel(item, id)}>
          <LazyBlobImage turns={item.turns} blob={item.thumbnail ?? item.blob} /><span>{photoLabel(item, id)}</span>
        </button>)}</div>
        <button type="button" className="text-button" onClick={onResources}><FolderOpen size={15} />{t('resource.open')}</button>
      </FieldGroup>
    </section>
    <aside className="cover-composer__settings">
      {composition && photo && <RotateButton disabled={busy} turns={photo.turns} onRotate={() => patch({}, turnPhoto(photo))} />}
      {coverPlacement && <button type="button" className="secondary-button cover-text-action" onClick={() => setEditing(true)}>
        <Type size={17} />{t(photo?.overlay ? 'stitch.editPhotoText' : 'stitch.addPhotoText')}
      </button>}
      {composition && <FieldGroup title={t('cover.placement')}>
        <label className="field"><span className="field__label">{t('cover.insertPosition')}</span><select value={insertAt} onChange={(event) => setInsertAt(Number(event.currentTarget.value))}>
          <option value={0}>{t('cover.beforeFirst')}</option>{composition.blocks.map((block, index) => <option key={block.id} value={index + 1}>{t('cover.afterLayer', { number: index + 1 })} · {block.type === 'photo' ? block.name : block.type === 'photo-row' ? t('stitch.photoRow') : block.text.slice(0, 20) || t('stitch.blankText')}</option>)}
        </select></label>
        <RangeField label={t('cover.spacing')} value={spacing} min={0} max={Math.round(composition.settings.width / 2)} suffix="px" onChange={(value) => patch({ spacing: value })} />
        <label className="field color-field"><span className="field__label">{t('cover.blankColor')}</span><input type="color" value={background} onChange={(event) => patch({ background: event.currentTarget.value })} /></label>
        {result && <dl className="cover-whitespace"><div><dt>{t('cover.topBlank')}</dt><dd>{Math.round(result.topBlank)} px</dd></div><div><dt>{t('cover.bottomBlank')}</dt><dd>{Math.round(result.bottomBlank)} px</dd></div></dl>}
        <p className="asset-library-hint">{t('cover.autoBalanceHint')}</p>
      </FieldGroup>}
      {composition && photo && <FieldGroup title={t('cover.cropTitle')}><CropEditor source={photo} crop={crop} onChange={setCrop} aspect={1} title={t('cover.cropTitle')} hint={t('cover.cropHint')} /></FieldGroup>}
      {coverPlacement && <FieldGroup title={t('cover.previewTitle')}><PhotoPlacementPreview placement={coverPlacement} measure={measure} /><p className="honest-note">{t('cover.caveat')}</p></FieldGroup>}
      <div className="cover-save-actions">
        <p role="status">{t(library.coverStatus === 'saving' ? 'stitch.saving' : library.coverStatus === 'error' ? 'flow.draftError' : 'flow.coverSaved')}</p>
        {composition?.kind === 'cover' && <p className="save-target">{t('resource.editingNamed', { name: composition.name })}</p>}
        <div className="save-actions">{composition?.kind === 'cover' && <button type="button" className="secondary-button" disabled={!result || busy} onClick={() => void saveCover('copy')}><CopyPlus size={17} />{t('cover.saveAsNew')}</button>}
          <button type="button" className="primary-button" disabled={!result || busy} onClick={() => void saveCover(composition?.kind === 'cover' ? 'update' : 'copy')}><Save size={17} />{t(busy ? 'resource.saving' : composition?.kind === 'cover' ? 'cover.updateResource' : 'cover.saveResource')}</button></div>
        <p>{t('cover.exportFromResources')}</p>
      </div>
    </aside>
    </div>
    <main ref={stage} className="cover-composer__stage">
      <div className="panel-heading"><div><h2>{composition?.name || t('cover.composeTitle')}</h2><p>{t('cover.composeHint')}</p></div>{result && <button type="button" className="secondary-button" onClick={() => { setSelectedId(result.coverId); focus(result.coverId) }}>{t('cover.inspectCover')}</button>}</div>
      {(fontState.loading || fontState.error) && <p role="status" className="font-status">{t(fontState.error ? 'font.error' : 'font.loading')}</p>}
      {result ? <StitchPreview layout={result.layout} background={background} measure={measure} selectedId={selectedId} focusedId={focusedId}
        onSelect={(id, layer) => { setSelectedId(id); focus(layer) }} onFocus={focus} cover={{ id: result.coverId, index: insertAt, onInsert: setInsertAt }} />
        : <div className="cover-composer__empty"><SquareDashed size={34} /><h2>{t('cover.resourceEmptyTitle')}</h2><p>{t('cover.resourceEmptyBody')}</p><button type="button" className="primary-button" onClick={onResources}><FolderOpen size={17} />{t('resource.open')}</button></div>}
    </main>
    {pendingId !== null && <div className="modal-backdrop modal-backdrop--confirm" onMouseDown={(e) => { if (e.target === e.currentTarget) setPendingId(null) }}>
      <section className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="change-cover" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setPendingId(null) } }}>
        <h2 id="change-cover">{t('flow.change')}</h2>
        <p>{t('flow.changeHint', { name: composition?.name ?? '' })}</p>
        <div className="confirm-dialog__actions">
          <button className="text-button" onClick={() => setPendingId(null)}>{t('common.cancel')}</button>
          <button className="danger-button" onClick={() => switchBase(pendingId, true)}>{t('flow.discard')}</button>
          <button autoFocus className="primary-button" onClick={() => switchBase(pendingId)}>{t('flow.keep')}</button>
        </div>
      </section>
    </div>}
    {editing && photo && coverPlacement && <PhotoTextEditorModal
      photo={photo} aspect={1} frameWidth={coverPlacement.width} overlay={photo.overlay ?? null}
      fallbackOverlay={createPhotoOverlay(t('text.defaultOverlay'), readOverlayStylePreset() ?? {})}
      onCommit={commitText} onRemove={removeText} onClose={() => setEditing(false)}
    />}
  </div>
}
