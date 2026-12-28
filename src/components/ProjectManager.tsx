import { useDisclosure } from '../hooks/useDisclosure'
import { PluginPanel } from './PluginPanel'
import { Archive, Copy, Folders, Pencil, Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ResourceLibrary } from '../hooks/useResourceLibrary'
import type { ToastMessage } from './StatusToast'
import { useI18n } from '../i18n'
import { useConfirmDialog } from './ConfirmDialog'
import { ProjectStorage } from './ProjectStorage'
import { OfflinePanel } from './OfflinePanel'
import { ProjectTabs } from './ProjectTabs'
import { adjacentProject, visibleProjects } from '../lib/projectTabs'
import type { Project } from '../types'

export function ProjectManager({ library, onToast }: { library: ResourceLibrary; onToast: (toast: ToastMessage) => void }) {
  const { t } = useI18n()
  const { confirm, dialog } = useConfirmDialog()
  const { open, setOpen, toggle, id: panelId } = useDisclosure()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { setOpen(false); setRenaming(false); setName('') }, [library.projectId])
  const active = library.projects.find((project) => project.id === library.projectId)
  const label = (project: NonNullable<typeof active>) => project.name || t('project.legacy')
  const perform = async (operation: () => Promise<void>) => {
    setBusy(true)
    try { await operation() } catch { onToast({ text: t('project.switchError'), tone: 'warning' }) }
    finally { setBusy(false) }
  }
  const closeTab = (project: Project) => void perform(async () => {
    if (project.id === library.projectId) {
      const next = adjacentProject(library.projects, project.id)
      if (next) await library.switchProject(next.id)
      else await library.createProject(t('project.newName', { number: library.projects.length + 1 }))
    }
    await library.updateProject({ ...project, archivedAt: Date.now() })
    onToast({ text: t('project.tabClosed', { name: label(project) }), tone: 'info', action: { label: t('common.undo'), onAction: () => void perform(async () => { await library.updateProject({ ...project, archivedAt: undefined }); await library.switchProject(project.id) }) } })
  })
  return <div className="project-manager">
    <ProjectTabs projects={visibleProjects(library.projects)} activeId={library.projectId} disabled={busy || library.switching || !library.ready} onSelect={(id) => void perform(() => library.switchProject(id))} onClose={closeTab} />
    <button type="button" className="icon-button" aria-label={t('project.create')} title={t('project.create')} disabled={busy || library.switching || !library.ready} onClick={() => void perform(() => library.createProject(t('project.newName', { number: library.projects.length + 1 })))}><Plus size={18} /></button>
    <div className="project-manager__tools"><button type="button" className="text-button" {...toggle}><Folders size={16} aria-hidden="true" />{t('project.manage')}</button>
    <OfflinePanel library={library} /><PluginPanel /></div>
    {open && active && <div id={panelId} className="project-manager__panel">
      <div className="panel-heading"><strong>{t('project.manage')}</strong><button type="button" className="icon-button" aria-label={t('common.close')} onClick={() => { setOpen(false); toggle.ref.current?.focus() }}><X size={16} /></button></div>
      {renaming ? <form className="project-rename" onSubmit={(event) => { event.preventDefault(); if (name.trim()) void perform(async () => { await library.updateProject({ ...active, name: name.trim().slice(0, 80), updatedAt: Date.now() }); setRenaming(false) }) }}><input autoFocus aria-label={t('project.name')} value={name} maxLength={80} onChange={(event) => setName(event.currentTarget.value)} /><button className="secondary-button" type="submit" disabled={busy || !name.trim()}>{t('common.done')}</button></form>
        : <button type="button" className="secondary-button" onClick={() => { setRenaming(true); setName(label(active)) }}><Pencil size={16} />{t('project.rename')}</button>}
      <button type="button" className="secondary-button" disabled={busy} onClick={() => void perform(async () => {
        const ok = await confirm({ title: t('project.archiveTitle'), body: t('project.archiveBody'), confirmLabel: t('project.archive') })
        if (!ok) return
        const next = library.projects.find((project) => project.id !== active.id && !project.archivedAt)
        if (next) await library.switchProject(next.id)
        else await library.createProject(t('project.newName', { number: library.projects.length + 1 }))
        await library.updateProject({ ...active, archivedAt: Date.now() })
      })}><Archive size={16} />{t('project.archive')}</button>
      {library.projects.filter((project) => project.id !== active.id).map((project) => <div className="project-manager__entry" key={project.id}><span>{label(project)}{project.archivedAt ? ` · ${t('project.archived')}` : ''}</span>{project.archivedAt ? <button type="button" className="text-button" disabled={busy} onClick={() => void perform(async () => { await library.updateProject({ ...project, archivedAt: undefined }); await library.switchProject(project.id) })}>{t('project.restore')}</button> : <button type="button" className="text-button" disabled={busy} onClick={() => void perform(async () => { await library.copyProjectAssets(project.id); onToast({ text: t('project.copied'), tone: 'success' }) })}><Copy size={13} />{t('project.copyAssets')}</button>}</div>)}
      <p className="section-copy">{t('project.hint')}</p>
      <ProjectStorage library={library} onToast={onToast} />
    </div>}
    {dialog}
  </div>
}
