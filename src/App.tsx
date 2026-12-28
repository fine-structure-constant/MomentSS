import { GalleryVerticalEnd, Grid2X2, Languages, Palette, ShieldCheck, SquareDashed } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { StatusToast, type ToastMessage } from './components/StatusToast'
import { CoverTool } from './tools/CoverTool'
import { GridTool } from './tools/GridTool'
import { StitchTool } from './tools/StitchTool'
import type { ToolId } from './types'
import { useI18n, type MessageKey } from './i18n'
import { useResourceLibrary } from './hooks/useResourceLibrary'
import { ProjectManager } from './components/ProjectManager'
import { useWorkspaceLease } from './hooks/useWorkspaceLease'
import { applyUiTheme, readUiTheme, rememberUiTheme, type UiTheme } from './lib/uiTheme'

const TOOLS: Array<{ id: ToolId; label: MessageKey; short: MessageKey; icon: typeof GalleryVerticalEnd }> = [
  { id: 'stitch', label: 'tool.stitch', short: 'tool.stitchShort', icon: GalleryVerticalEnd },
  { id: 'cover', label: 'tool.cover', short: 'tool.coverShort', icon: SquareDashed },
  { id: 'grid', label: 'tool.grid', short: 'tool.gridShort', icon: Grid2X2 },
]

function App() {
  const { locale, setLocale, t } = useI18n()
  const [theme, setTheme] = useState(readUiTheme)
  const [activeTool, setActiveTool] = useState<ToolId>('stitch')
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const [coverCompositionId, setCoverCompositionId] = useState<string | null>(null)
  const activeToolCopy = TOOLS.find((tool) => tool.id === activeTool) ?? TOOLS[0]

  const showToast = useCallback((message: ToastMessage) => setToast(message), [])
  const library = useResourceLibrary(showToast)

  function changeTheme(next: UiTheme) {
    setTheme(next)
    applyUiTheme(next)
    rememberUiTheme(next)
  }

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), toast.action ? 9000 : 4200)
    return () => window.clearTimeout(timer)
  }, [toast])

  return (
    <div className="app-shell">
      <aside className="app-rail">
        <a className="brand" href="#main" aria-label={t('app.home')}>
          <span className="brand__mark" aria-hidden="true"><i /><i /><i /><i /></span>
          <strong>{t('app.brand')}</strong>
        </a>

        <nav className="tool-tabs" aria-label={t('app.tools')}>
          {TOOLS.map(({ id, label, short, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={activeTool === id ? 'is-active' : ''}
              aria-current={activeTool === id ? 'page' : undefined}
              onClick={() => { setCoverCompositionId(null); setActiveTool(id) }}
            >
              <Icon aria-hidden="true" size={19} strokeWidth={1.9} />
              <span className="tool-label-long">{t(label)}</span><span className="tool-label-short">{t(short)}</span>
            </button>
          ))}
        </nav>
      </aside>

      <header className="app-header">
        <div className="project-heading">
          <strong>{t(activeToolCopy.label)}</strong>
          <span>{t('app.draftLocal')}</span>
        </div>

        <div className="header-actions">
          <div className="local-badge"><ShieldCheck aria-hidden="true" size={17} /><span>{t('app.localOnly')}</span></div>
          <label className="theme-select">
            <Palette aria-hidden="true" size={17} />
            <span className="visually-hidden">{t('theme.label')}</span>
            <select value={theme} onChange={(event) => changeTheme(event.currentTarget.value as UiTheme)}>
              <option value="classic">{t('theme.classic')}</option>
              <option value="meridian">Meridian</option>
            </select>
          </label>
          <label className="language-select">
            <Languages aria-hidden="true" size={17} />
            <span className="visually-hidden">{t('language.label')}</span>
            <select value={locale} aria-label={t('language.label')} onChange={(event) => setLocale(event.currentTarget.value as typeof locale)}>
              <option value="zh-CN">简中</option>
              <option value="zh-TW">繁中</option>
              <option value="en">EN</option>
            </select>
          </label>
        </div>
      </header>

      <div className="privacy-ribbon"><span /><strong>{t('app.noUpload')}</strong><span>{t('app.draftLocal')}</span></div>

      <div id="main" className="tool-surface">
        {library.projects.length > 0 && <ProjectManager library={library} onToast={showToast} />}
        <div id="project-workspace" className="project-workspace" role="tabpanel" aria-labelledby={`project-tab-${library.projectId}`}>
        {!library.ready ? <div className="resource-loading" role={library.loadError ? 'alert' : 'status'}><div>{t(library.loadError ? 'resource.readError' : 'resource.loading')}{library.loadError && <button type="button" className="secondary-button" onClick={() => window.location.reload()}>{t('resource.refresh')}</button>}</div></div> : <>
          {activeTool === 'stitch' && <StitchTool key={library.projectId} library={library} onToast={showToast} onCover={(id) => { setCoverCompositionId(id); setActiveTool('cover') }} />}
          {activeTool === 'cover' && <CoverTool key={library.projectId} library={library} initialCompositionId={coverCompositionId} onResources={() => setActiveTool('stitch')} onToast={showToast} />}
          {activeTool === 'grid' && <GridTool key={library.projectId} onToast={showToast} library={library} />}
        </>}
        </div>
      </div>

      {library.saveProblem && <div className="save-problem" role="alert">
        <span>{t(library.saveProblem === 'quota' ? 'flow.storage' : 'flow.draftError')}</span>
        <button className="secondary-button" onClick={() => void library.downloadProject().catch(() => showToast({ text: t('backup.failed'), tone: 'warning' }))}>{t('flow.backing')}</button>
        <button className="icon-button" aria-label={t('common.close')} onClick={library.clearProblem}>×</button>
      </div>}
      <StatusToast message={toast} onDismiss={() => setToast(null)} />
    </div>
  )
}

export default function WorkspaceGate() {
  const state = useWorkspaceLease()
  const { t } = useI18n()
  return state === 'owned' ? <App /> : <div className="resource-loading" role="status"><div><p>{t(state === 'waiting' ? 'lease.wait' : state === 'unsupported' ? 'lease.unsupported' : 'lease.busy')}</p>{state === 'busy' && <button className="primary-button" onClick={() => location.reload()}>{t('lease.retry')}</button>}</div></div>
}
