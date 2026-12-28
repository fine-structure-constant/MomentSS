import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react'
import type { GridState, CoverDraft, ImportedAsset, Project, SavedComposition, StitchDraft } from '../types'
import type { ToastMessage } from '../components/StatusToast'
import { loadToolState, saveToolState, LEGACY_PROJECT_ID, loadProjects, loadSavedCompositions, loadStitchWorkspace, saveActiveProject, saveComposition, saveImportedAssets, saveProject, saveResourceSelection, saveStitchDraft, saveStitchWorkspace } from '../lib/storage'
import { downloadBlob } from '../lib/canvas'
import { restoreRemoved } from '../lib/operations'
import { useI18n } from '../i18n'

export function useResourceLibrary(onToast: (message: ToastMessage) => void) {
  const { t } = useI18n()
  const [assets, setAssetState] = useState<ImportedAsset[]>([])
  const [compositions, setCompositionState] = useState<SavedComposition[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [projectId, setProjectId] = useState(LEGACY_PROJECT_ID)
  const [ready, setReady] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [lastSavedId, setLastSavedId] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<'saving' | 'saved' | 'error'>('saved')
  const [cover, setCover] = useState<CoverDraft>({ activeId: '', edits: {} })
  const coverRef = useRef(cover)
  const [coverStatus, setCoverStatus] = useState<'saving' | 'saved' | 'error'>('saved')
  const [saveProblem, setSaveProblem] = useState<'quota' | 'error' | null>(null)
  const reportSaveError = useCallback((error: unknown) => setSaveProblem(error instanceof Error && error.name === 'QuotaExceededError' ? 'quota' : 'error'), [])
  const latest = useRef(assets)
  const savedRef = useRef(compositions)
  const projectRef = useRef(projectId)
  const gridRef = useRef<GridState | undefined>(undefined)
  const stageGrid = useCallback((grid: GridState, id: string) => {
    if (id === projectRef.current) gridRef.current = grid
  }, [])
  const draftRef = useRef<StitchDraft | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const toolSaves = useRef(new Set<() => Promise<unknown>>())
  const registerToolSave = useCallback((save: () => Promise<unknown>) => { toolSaves.current.add(save); return () => { toolSaves.current.delete(save) } }, [])
  const enqueue = useCallback(<T,>(operation: () => Promise<T>): Promise<T> => {
    const next = queue.current.catch(() => {}).then(operation)
    queue.current = next
    return next
  }, [])
  const applyAssets = useCallback((next: ImportedAsset[]) => { latest.current = next; setAssetState(next) }, [])
  const applySaved = useCallback((next: SavedComposition[]) => { savedRef.current = next; setCompositionState(next) }, [])
  const setAssets = useCallback((action: SetStateAction<ImportedAsset[]>) => {
    if (projectRef.current !== projectId) return
    applyAssets(typeof action === 'function' ? action(latest.current) : action)
  }, [projectId, applyAssets])
  const readProject = useCallback(async (id: string) => {
    const [workspace, saved, draft] = await Promise.all([loadStitchWorkspace(id), loadSavedCompositions(id), loadToolState<CoverDraft>('cover', id)])
    coverRef.current = draft ?? { activeId: '', edits: {} }
    setCover(coverRef.current)
    setCoverStatus('saved')
    setSaveProblem(null)
    projectRef.current = id
    gridRef.current = undefined
    draftRef.current = workspace.draft
    setProjectId(id)
    applyAssets(workspace.assets)
    applySaved(saved)
    setLastSavedId(null)
    setSaveState('saved')
  }, [applyAssets, applySaved])
  useEffect(() => {
    let disposed = false
    void loadProjects().then(async (index) => {
      if (disposed) return
      setProjects(index.projects)
      const active = index.projects.find((item) => item.id === index.activeId && !item.archivedAt) ?? index.projects.find((item) => !item.archivedAt)
      if (!active) throw new Error('missing-project')
      await readProject(active.id)
      setReady(true)
    }).catch(() => { setLoadError(true); onToast({ text: t('resource.readError'), tone: 'warning' }) })
    return () => { disposed = true }
    // Locale changes must not replace edits in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readProject, onToast])
  const updateCover = useCallback((change: (current: CoverDraft) => CoverDraft) => {
    if (projectRef.current !== projectId) return
    const next = change(coverRef.current)
    coverRef.current = next
    setCover(next)
    setCoverStatus('saving')
    // Coalesce slider input while an earlier transaction is still queued.
    void enqueue(async () => {
      if (coverRef.current !== next) return
      await saveToolState('cover', projectId, next)
      if (coverRef.current === next) setCoverStatus('saved')
    }).catch((error) => {
      if (coverRef.current === next) { setCoverStatus('error'); reportSaveError(error) }
    })
  }, [projectId, enqueue, reportSaveError])
  const downloadProject = async () => {
    const project = projects.find((item) => item.id === projectId)
    if (!project) return
    const { createProjectPackage } = await import('../lib/projectBackup')
    const state = { draft: draftRef.current, assets: latest.current, compositions: savedRef.current, cover: coverRef.current, grid: gridRef.current }
    const blob = await createProjectPackage(project, state)
    downloadBlob(blob, `${project.name || 'MomentSS'}.momentss.zip`)
    onToast({ text: t('flow.download'), tone: 'success' })
  }
  const flushAssets = useCallback(async () => {
    const id = projectRef.current, current = latest.current
    try { await enqueue(() => saveImportedAssets(current, id)); if (current === latest.current) setSaveState('saved') }
    catch (error) { setSaveState('error'); reportSaveError(error); throw error }
  }, [enqueue, reportSaveError])
  useEffect(() => {
    if (!ready) return
    setSaveState('saving')
    const timer = window.setTimeout(() => { void flushAssets().catch(() => {}) }, 650)
    return () => window.clearTimeout(timer)
  }, [assets, ready, flushAssets])
  const stageDraft = useCallback((draft: StitchDraft, id: string) => { if (projectRef.current === id) draftRef.current = draft }, [])
  const persistDraft = useCallback((draft: StitchDraft, id: string) => enqueue(() => saveStitchDraft(draft, id)).catch((error) => { reportSaveError(error); throw error }), [enqueue, reportSaveError])
  const flushWorkspace = useCallback(async () => {
    const id = projectRef.current, draft = draftRef.current, current = latest.current
    await Promise.all([...toolSaves.current].map((save) => save()))
    if (coverStatus !== 'saved') {
      await enqueue(() => saveToolState('cover', id, coverRef.current))
      setCoverStatus('saved')
    }
    await enqueue(() => draft ? saveStitchWorkspace(draft, current, id) : saveImportedAssets(current, id))
  }, [enqueue, coverStatus])
  const switchProject = useCallback(async (id: string) => {
    if (id === projectRef.current) return
    setSwitching(true)
    try {
      await flushWorkspace()
      setReady(false)
      await readProject(id)
      await saveActiveProject(id)
    } catch (error) { onToast({ text: t('project.switchError'), tone: 'warning' }); throw error }
    finally { setReady(true); setSwitching(false) }
  }, [flushWorkspace, readProject, onToast, t])
  const createProject = useCallback(async (name: string) => {
    const project: Project = { id: crypto.randomUUID(), name: name.trim().slice(0, 80), createdAt: Date.now(), updatedAt: Date.now() }
    await saveProject(project)
    setProjects((current) => [...current, project])
    await switchProject(project.id)
  }, [switchProject])
  const updateProject = useCallback(async (project: Project) => {
    await saveProject(project)
    setProjects((current) => current.map((item) => item.id === project.id ? project : item))
  }, [])
  const addComposition = useCallback(async (composition: SavedComposition) => {
    const target = { ...composition, taskId: composition.taskId ?? projectId }
    await enqueue(() => saveComposition(target)).catch((error) => { reportSaveError(error); throw error })
    if (projectRef.current === target.taskId) {
      applySaved([target, ...savedRef.current.filter((item) => item.id !== target.id)])
      setLastSavedId(target.id)
    }
  }, [projectId, enqueue, applySaved])
  const deleteResources = useCallback(async (ids: string[]) => {
    const id = projectId, before = latest.current, savedBefore = savedRef.current
    const removed = new Set(ids)
    const savedIds = savedBefore.filter((item) => removed.has(item.id)).map((item) => item.id)
    const after = before.filter((item) => !removed.has(item.id))
    applyAssets(after)
    applySaved(savedBefore.filter((item) => !removed.has(item.id)))
    try { await enqueue(() => saveResourceSelection(after, savedIds, id)) }
    catch (error) {
      if (projectRef.current === id) { applyAssets(restoreRemoved(latest.current, before, ids)); applySaved(restoreRemoved(savedRef.current, savedBefore, ids)) }
      throw error
    }
    return async () => {
      // Apply the inverse before yielding, so later user actions see the restored state.
      if (projectRef.current === id) {
        const currentSaved = savedRef.current
        const restored = restoreRemoved(latest.current, before, ids)
        const restoredSaved = restoreRemoved(currentSaved, savedBefore, ids)
        const targets = restoredSaved.filter((item) => savedIds.includes(item.id) && !currentSaved.some((record) => record.id === item.id))
        applyAssets(restored)
        applySaved(restoredSaved)
        try { await enqueue(() => saveResourceSelection(restored, [], id, targets)) }
        catch (error) { setSaveState('error'); throw error }
        return
      }
      await enqueue(async () => {
        const current = (await loadStitchWorkspace(id)).assets
        const restored = restoreRemoved(current, before, ids)
        const existing = await loadSavedCompositions(id)
        const restoredSaved = restoreRemoved(existing, savedBefore, ids)
        await saveResourceSelection(restored, [], id, restoredSaved.filter((item) => savedIds.includes(item.id) && !existing.some((record) => record.id === item.id)))
      })
    }
  }, [projectId, applyAssets, applySaved, enqueue])
  const removeComposition = useCallback(async (id: string) => { await deleteResources([id]) }, [deleteResources])
  const clearSavedFocus = useCallback(() => setLastSavedId(null), [])
  const copyProjectAssets = useCallback(async (sourceId: string) => {
    const targetId = projectId
    const imported = (await loadStitchWorkspace(sourceId)).assets.map((asset, index) => ({ ...asset, id: crypto.randomUUID(), sourceId: undefined, taskId: targetId, importedAt: Date.now(), importOrder: index }))
    if (projectRef.current === targetId) setAssets((current) => [...current, ...imported])
  }, [projectId, setAssets])
  const refreshProjects = useCallback(async () => { setProjects((await loadProjects()).projects) }, [])
  return { getGrid: () => gridRef.current, stageGrid, getDraft: () => draftRef.current, cover, updateCover, coverStatus, saveProblem, downloadProject, clearProblem: () => setSaveProblem(null), reportSaveError, assets, setAssets, compositions, ready, loadError, lastSavedId, clearSavedFocus, saveState, flushAssets, addComposition, removeComposition, deleteResources,
    projects, projectId, switching, switchProject, createProject, updateProject, stageDraft, persistDraft, flushWorkspace, copyProjectAssets, refreshProjects, registerToolSave }
}
export type ResourceLibrary = ReturnType<typeof useResourceLibrary>
