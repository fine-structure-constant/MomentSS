import { ChevronLeft, ChevronRight, FolderOpen, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { Project } from '../types'
import { useI18n } from '../i18n'

export function ProjectTabs({ projects, activeId, disabled, onSelect, onClose }: { projects: Project[]; activeId: string; disabled: boolean; onSelect: (id: string) => void; onClose: (project: Project) => void }) {
  const { t } = useI18n(), strip = useRef<HTMLDivElement>(null), buttons = useRef(new Map<string, HTMLButtonElement>())
  const [focusId, setFocusId] = useState(activeId), [edges, setEdges] = useState({ overflow: false, start: true, end: true })
  const restoreFocus = useRef(false)
  const order = projects.map((project) => project.id).join(',')
  const reveal = (id: string) => {
    const node = strip.current, tab = buttons.current.get(id)?.parentElement
    if (!node || !tab) return
    const a = node.getBoundingClientRect(), b = tab.getBoundingClientRect()
    if (b.left < a.left) node.scrollLeft += b.left - a.left - 4
    else if (b.right > a.right) node.scrollLeft += b.right - a.right + 4
  }
  useLayoutEffect(() => { setFocusId(activeId); reveal(activeId); if (!disabled && restoreFocus.current) { buttons.current.get(activeId)?.focus({ preventScroll: true }); restoreFocus.current = false } }, [activeId, order, disabled])
  useLayoutEffect(() => {
    const node = strip.current
    if (!node) return
    const update = () => setEdges({ overflow: node.scrollWidth > node.clientWidth + 2, start: node.scrollLeft <= 1, end: node.scrollLeft + node.clientWidth >= node.scrollWidth - 2 })
    const observer = new ResizeObserver(update)
    observer.observe(node); Array.from(node.children).forEach((child) => observer.observe(child))
    node.addEventListener('scroll', update, { passive: true }); update()
    return () => { observer.disconnect(); node.removeEventListener('scroll', update) }
  }, [order])
  const scroll = (direction: number) => strip.current?.scrollBy({ left: direction * strip.current.clientWidth * .7, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  return <div className="project-tabs">
    {edges.overflow && <button type="button" className="project-tabs__scroll" aria-label={t('project.scrollPrevious')} disabled={edges.start} onClick={() => scroll(-1)}><ChevronLeft size={16} /></button>}
    <div className="project-tabs__strip" ref={strip} role="tablist" aria-label={t('project.current')} aria-busy={disabled}>
      {projects.map((project) => {
        const name = project.name || t('project.legacy'), selected = project.id === activeId
        return <div key={project.id} className={`project-tab${selected ? ' is-active' : ''}`} role="presentation">
          <button type="button" role="tab" id={`project-tab-${project.id}`} aria-controls="project-workspace" aria-selected={selected} aria-label={name} title={name} data-project-id={project.id} tabIndex={focusId === project.id ? 0 : -1} disabled={disabled} ref={(node) => { if (node) buttons.current.set(project.id, node); else buttons.current.delete(project.id) }} onFocus={() => setFocusId(project.id)} onClick={() => { restoreFocus.current = true; onSelect(project.id) }} onKeyDown={(event) => {
            const index = projects.findIndex((item) => item.id === project.id)
            const next = event.key === 'ArrowRight' ? (index + 1) % projects.length : event.key === 'ArrowLeft' ? (index - 1 + projects.length) % projects.length : event.key === 'Home' ? 0 : event.key === 'End' ? projects.length - 1 : -1
            if (next >= 0) { event.preventDefault(); const id = projects[next].id; setFocusId(id); buttons.current.get(id)?.focus({ preventScroll: true }); reveal(id) }
            if (event.key === 'Delete') { event.preventDefault(); restoreFocus.current = true; onClose(project) }
          }}><FolderOpen size={15} aria-hidden="true" /><span>{name}</span></button>
          <button type="button" className="project-tab__close" tabIndex={focusId === project.id ? 0 : -1} aria-label={t('project.closeTab', { name })} title={t('project.closeHint')} disabled={disabled} onClick={() => { restoreFocus.current = true; onClose(project) }}><X size={16} aria-hidden="true" /></button>
        </div>
      })}
    </div>
    {edges.overflow && <button type="button" className="project-tabs__scroll" aria-label={t('project.scrollNext')} disabled={edges.end} onClick={() => scroll(1)}><ChevronRight size={16} /></button>}
  </div>
}
