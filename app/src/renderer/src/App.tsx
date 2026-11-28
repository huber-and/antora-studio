import { useCallback, useEffect, useMemo, useState } from 'react'
import { SITE_ORIGIN, type PageInfo, type Problem, type ProjectModel } from '../../shared/api'
import { NavTree } from './components/NavTree'
import { Preview, type PreviewEvent } from './components/Preview'
import { ProblemsPanel } from './components/ProblemsPanel'
import { ProjectBar } from './components/ProjectBar'

export function App () {
  const [project, setProject] = useState<ProjectModel | null>(null)
  const [cvKey, setCvKey] = useState<string>('')
  const [pageUrl, setPageUrl] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [page, setPage] = useState<PageInfo | null>(null)
  const [diagramProblems, setDiagramProblems] = useState<Problem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const show = useCallback((model: ProjectModel, preferredUrl?: string | null) => {
    setProject(model)
    const start = preferredUrl ?? model.startUrl ?? null
    const cv = model.componentVersions.find((c) => start && start.startsWith(`/${c.component}/${c.version}/`)) ?? model.componentVersions[0]
    setCvKey(cv ? `${cv.version}@${cv.component}` : '')
    setPageUrl(start)
    setReloadToken((n) => n + 1)
  }, [])

  useEffect(() => {
    ;(async () => {
      const [initial, smokePage] = await Promise.all([window.studio.initialProject(), window.studio.smokePage()])
      if (initial) show(initial, smokePage)
    })()
  }, [show])

  const open = useCallback(
    async (path?: string) => {
      setBusy(true)
      setError(null)
      try {
        const model = await window.studio.openProject(path)
        if (model) show(model)
      } catch (err) {
        setError(String((err as Error).message ?? err).replace(/^Error invoking remote method '[^']+': /, ''))
      } finally {
        setBusy(false)
      }
    },
    [show]
  )

  const onPreviewEvent = useCallback(async (ev: PreviewEvent) => {
    if (ev.type === 'external') return window.studio.openExternal(ev.href)
    const path = decodeURIComponent(new URL(ev.url).pathname)
    if (ev.type === 'loaded') {
      setPageUrl(path)
      setDiagramProblems([])
      setPage(await window.studio.pageInfo(path))
      setCvKey((current) => {
        const m = path.match(/^\/([^/]+)\/([^/]+)\//)
        return m && project?.componentVersions.some((c) => c.component === m[1] && c.version === m[2]) ? `${m[2]}@${m[1]}` : current
      })
    } else if (ev.type === 'rendered') {
      setDiagramProblems(ev.problems ?? [])
      window.studio.smokeReady(ev.url)
    }
  }, [project])

  const cv = useMemo(() => project?.componentVersions.find((c) => `${c.version}@${c.component}` === cvKey), [project, cvKey])
  const problems = useMemo(() => [...(page?.problems ?? []), ...diagramProblems], [page, diagramProblems])

  const navigate = (url: string) => {
    setPageUrl(url)
    setReloadToken((n) => n + 1)
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <ProjectBar
          project={project}
          busy={busy}
          cvKey={cvKey}
          onOpen={() => open()}
          onReload={() => project && open(project.playbook)}
          onSelectCv={(key) => {
            setCvKey(key)
            const next = project?.componentVersions.find((c) => `${c.version}@${c.component}` === key)
            if (next?.startUrl) navigate(next.startUrl)
          }}
        />
        {error && <div className="error">{error}</div>}
        {cv ? (
          <NavTree tree={cv.tree} activeUrl={pageUrl} onSelect={navigate} />
        ) : (
          !project && <p className="hint">Open an Antora playbook to start.</p>
        )}
        {project && project.skippedGeneratorExtensions.length > 0 && (
          <div className="footnote" title="Antora generator extensions extend the site build and are not run here (ADR-7).">
            Not run: {project.skippedGeneratorExtensions.join(', ')}
          </div>
        )}
      </aside>
      <section className="main">
        {pageUrl ? (
          <Preview src={`${SITE_ORIGIN}${pageUrl}`} reloadToken={reloadToken} onEvent={onPreviewEvent} />
        ) : (
          <div className="empty">{project ? 'Select a page.' : 'No project open.'}</div>
        )}
        <ProblemsPanel page={page} problems={problems} projectProblems={project?.problems ?? []} timings={project?.timings} />
      </section>
    </div>
  )
}
