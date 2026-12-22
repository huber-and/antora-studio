/*
 * Copyright 2026 Andreas Huber
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * @author Andreas Huber
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SITE_ORIGIN, type PageEntry, type PageInfo, type Problem, type ProjectModel, type RecentProject, type SearchResult, type Settings, type SourceFile } from '../../shared/api'
import { NavTree } from './components/NavTree'
import { Preview, type PreviewEvent } from './components/Preview'
import { ProblemsPanel } from './components/ProblemsPanel'
import { ProjectBar } from './components/ProjectBar'
import { SearchDialog } from './components/SearchPanel'
import { SettingsDialog } from './components/SettingsDialog'
import { DocTabs } from './components/DocTabs'
import { Editor } from './editor/Editor'
import { VisualEditor } from './editor/VisualEditor'
import { replaceParagraph } from './editor/paragraph'

/** An open source file: what is on disk (`saved`) and what is in the editor (`text`). */
export type Doc = { file: SourceFile; text: string; saved: string }

const DRAFT_DELAY_MS = 300

declare global {
  interface Window {
    __studioTest?: {
      edit (append: string): Promise<void>
      save (): Promise<string | undefined>
      setEditing (on: boolean): void
      setVisual (on: boolean): void
      activeText (): string | undefined
    }
  }
}

export function App () {
  const [project, setProject] = useState<ProjectModel | null>(null)
  const [cvKey, setCvKey] = useState<string>('')
  const [pageUrl, setPageUrl] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [page, setPage] = useState<PageInfo | null>(null)
  const [diagramProblems, setDiagramProblems] = useState<Problem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [visual, setVisual] = useState(false)
  const [docs, setDocs] = useState<Record<string, Doc>>({})
  const [active, setActive] = useState<string | null>(null)
  const [pages, setPages] = useState<PageEntry[]>([])
  const scrollY = useRef(0)
  const [gotoLine, setGotoLine] = useState<{ line: number; n: number }>()
  const [reveal, setReveal] = useState<{ line: number; n: number }>()
  const revealTimer = useRef<number | null>(null)
  const docsRef = useRef(docs)
  docsRef.current = docs
  const draftTimer = useRef<number | null>(null)
  const pageUrlRef = useRef(pageUrl)
  pageUrlRef.current = pageUrl

  const reloadPreview = useCallback(() => setReloadToken((n) => n + 1), [])

  const show = useCallback((model: ProjectModel, preferredUrl?: string | null, scroll = 0) => {
    setProject(model)
    const start = preferredUrl ?? model.startUrl ?? null
    const cv = model.componentVersions.find((c) => start && start.startsWith(`/${c.component}/${c.version}/`)) ?? model.componentVersions[0]
    setCvKey(cv ? `${cv.version}@${cv.component}` : '')
    setPageUrl(start)
    scrollY.current = preferredUrl ? scroll : 0
    setReloadToken((n) => n + 1)
    window.studio.pages().then(setPages)
  }, [])

  useEffect(() => {
    ;(async () => {
      const [initial, smokePage] = await Promise.all([window.studio.initialProject(), window.studio.smokePage()])
      if (initial) show(initial, smokePage)
    })()
  }, [show])

  // ---- documents -------------------------------------------------------------------------------
  const openDoc = useCallback(async (path: string) => {
    if (!docsRef.current[path]) {
      const file = await window.studio.readSource(path)
      setDocs((d) => (d[path] ? d : { ...d, [path]: { file, text: file.contents, saved: file.contents } }))
    }
    setActive(path)
  }, [])

  const isDirty = (d: Doc | undefined) => !!d && d.text !== d.saved
  const anyDirty = Object.values(docs).some(isDirty)
  useEffect(() => window.studio.setDirty(anyDirty), [anyDirty])

  const onEdit = useCallback(
    (path: string, text: string) => {
      setDocs((d) => ({ ...d, [path]: { ...d[path], text } }))
      if (draftTimer.current) window.clearTimeout(draftTimer.current)
      draftTimer.current = window.setTimeout(async () => {
        const doc = docsRef.current[path]
        await window.studio.setDraft(path, doc && doc.text !== doc.saved ? doc.text : null)
        if (doc?.file.url && doc.file.url === pageUrl) reloadPreview()
      }, DRAFT_DELAY_MS)
    },
    [pageUrl, reloadPreview]
  )

  const save = useCallback(
    async (path: string): Promise<boolean> => {
      const doc = docsRef.current[path]
      if (!doc) return true
      try {
        const model = await window.studio.saveSource(path, doc.text)
        setDocs((d) => ({ ...d, [path]: { ...d[path], saved: doc.text } }))
        if (model) setProject(model)
        window.studio.pages().then(setPages)
        reloadPreview()
        return true
      } catch (err) {
        setError(cleanError(err))
        return false
      }
    },
    [reloadPreview]
  )

  const closeDoc = useCallback((path: string) => {
    const doc = docsRef.current[path]
    if (isDirty(doc) && !window.confirm(`Discard unsaved changes in ${doc!.file.label}?`)) return
    window.studio.setDraft(path, null)
    setDocs((d) => {
      const { [path]: _, ...rest } = d
      return rest
    })
    setActive((a) => (a === path ? null : a))
  }, [])

  // Quit with unsaved changes: main asked to save everything first.
  useEffect(
    () =>
      window.studio.onSaveAllRequest(async () => {
        const dirty = Object.keys(docsRef.current).filter((p) => isDirty(docsRef.current[p]))
        const results = await Promise.all(dirty.map(save))
        window.studio.quitAfterSave(results.every(Boolean))
      }),
    [save]
  )

  // Project changed on disk or after a save: new navigation, same position.
  useEffect(() => window.studio.onProjectUpdated((model) => {
    setProject(model)
    window.studio.pages().then(setPages)
    reloadPreview()
  }), [reloadPreview])

  // A file changed on disk (git checkout, another editor): quality scenario W2.
  useEffect(
    () =>
      window.studio.onFileChanged(async (path) => {
        const doc = docsRef.current[path]
        if (doc) {
          const file = await window.studio.readSource(path)
          if (file.contents !== doc.saved) {
            const keepMine =
              isDirty(doc) &&
              !window.confirm(`${doc.file.label} changed on disk.\n\nOK: load the version from disk and discard your changes.\nCancel: keep your changes.`)
            setDocs((d) => ({ ...d, [path]: keepMine ? { ...d[path], saved: file.contents } : { file, text: file.contents, saved: file.contents } }))
          }
        }
        reloadPreview()
      }),
    [reloadPreview]
  )

  // ---- preview ---------------------------------------------------------------------------------
  const onPreviewEvent = useCallback(
    async (ev: PreviewEvent) => {
      if (ev.type === 'external') return window.studio.openExternal(ev.href)
      if (ev.type === 'scroll') {
        scrollY.current = ev.y
        return
      }
      if (ev.type === 'source' || ev.type === 'replace-paragraph') {
        const path = page?.path
        if (!path) return
        setEditing(true)
        await openDoc(path)
        if (ev.type === 'source') {
          setGotoLine((g) => ({ line: ev.line, n: (g?.n ?? 0) + 1 }))
        } else {
          const doc = docsRef.current[path] ?? { text: (await window.studio.readSource(path)).contents }
          onEdit(path, replaceParagraph(doc.text, ev.line, ev.text))
        }
        return
      }
      const path = decodeURIComponent(new URL(ev.url).pathname)
      if (ev.type === 'loaded') {
        setPageUrl(path)
        setDiagramProblems([])
        const info = await window.studio.pageInfo(path)
        setPage(info)
        setCvKey((current) => {
          const m = path.match(/^\/([^/]+)\/([^/]+)\//)
          return m && project?.componentVersions.some((c) => c.component === m[1] && c.version === m[2]) ? `${m[2]}@${m[1]}` : current
        })
        if (editing && info?.path) openDoc(info.path)
      } else if (ev.type === 'rendered') {
        setDiagramProblems(ev.problems ?? [])
        window.studio.smokeReady(ev.url)
      }
    },
    [project, editing, openDoc, page, onEdit]
  )

  // Test hooks for the smoke mode (--smoke-edit): edit the current page and save it.
  useEffect(() => {
    const currentPath = async () => (pageUrlRef.current ? (await window.studio.pageInfo(pageUrlRef.current))?.path : undefined)
    window.__studioTest = {
      edit: async (append) => {
        setEditing(true)
        const path = await currentPath()
        if (!path) throw new Error('no page')
        await openDoc(path)
        const doc = docsRef.current[path] ?? { text: (await window.studio.readSource(path)).contents }
        onEdit(path, doc.text + append)
      },
      save: async () => {
        const path = await currentPath()
        if (path) await save(path)
        return path
      },
      setEditing: (on) => setEditing(on),
      setVisual: (on) => setVisual(on),
      activeText: () => {
        const a = Object.values(docsRef.current).find((d) => d.file.url === pageUrlRef.current)
        return a?.text
      },
    }
  }, [openDoc, onEdit, save])

  const cv = useMemo(() => project?.componentVersions.find((c) => `${c.version}@${c.component}` === cvKey), [project, cvKey])
  const problems = useMemo(() => [...(page?.problems ?? []), ...diagramProblems], [page, diagramProblems])
  const activeDoc = active ? docs[active] : undefined
  const activeContext = useMemo(() => {
    const m = activeDoc?.file.label.match(/^([^:]+):([^:]+):/)
    const c = activeDoc && project?.componentVersions.find((x) => x.component === m?.[1])
    return m && c ? { component: m[1], version: c.version, module: m[2] } : undefined
  }, [activeDoc, project])

  const navigate = (url: string) => {
    setPageUrl(url)
    scrollY.current = 0
    reloadPreview()
  }

  /** Opens a playbook. `keep` is the page (and scroll position) to show again, if it still exists. */
  const open = useCallback(
    async (path?: string, keep?: { url: string | null; scroll: number }) => {
      if (Object.values(docsRef.current).some(isDirty) && !window.confirm('Discard all unsaved changes and open another project?')) return
      setBusy(true)
      setError(null)
      try {
        const model = await window.studio.openProject(path)
        if (model) {
          setDocs({})
          setActive(null)
          const still = keep?.url && (await window.studio.pages()).some((p) => p.url === keep.url) ? keep.url : null
          show(model, still, keep?.scroll)
        }
      } catch (err) {
        setError(cleanError(err))
      } finally {
        setBusy(false)
      }
    },
    [show]
  )

  // Reload keeps the page shown, as far as it still exists.
  const projectRef = useRef(project)
  projectRef.current = project
  const reload = useCallback(() => {
    const model = projectRef.current
    if (model) open(model.playbook, { url: pageUrlRef.current, scroll: scrollY.current })
  }, [open])

  // Commands from the application menu (File → Open, Open Recent, Reload, Save, Save All).
  const activeRef = useRef(active)
  activeRef.current = active
  useEffect(
    () =>
      window.studio.onMenuCommand((command) => {
        if (command.type === 'open') open(command.path)
        else if (command.type === 'find') projectRef.current && setSearching(true)
        else if (command.type === 'settings') setShowSettings(true)
        else if (command.type === 'reload') reload()
        else if (command.type === 'save') activeRef.current && save(activeRef.current)
        else Object.keys(docsRef.current).filter((p) => isDirty(docsRef.current[p])).forEach(save)
      }),
    [open, reload, save]
  )

  // Settings: loaded once, then kept current by the main process.
  const [settings, setSettings] = useState<Settings | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  useEffect(() => {
    window.studio.getSettings().then((s) => {
      setSettings(s)
      setVisual(s.defaultEditor === 'visual')
    })
    return window.studio.onSettingsChanged(setSettings)
  }, [])
  useEffect(() => {
    if (settings) document.documentElement.style.setProperty('--editor-font-size', `${settings.editorFontSize}px`)
  }, [settings?.editorFontSize])

  // Full-text search in a dialog (Edit → Find in Project, or the search button).
  const [searching, setSearching] = useState(false)
  const openHit = async (r: SearchResult, line?: number) => {
    if (r.url !== pageUrlRef.current) navigate(r.url)
    // Shows the page. Only if the editor is already open, it also moves to the line.
    if (line && r.path && editing) {
      await openDoc(r.path)
      setGotoLine((g) => ({ line, n: (g?.n ?? 0) + 1 }))
    }
  }

  // Recently opened playbooks, offered on the start screen; the menu has the same list.
  const [recent, setRecent] = useState<RecentProject[]>([])
  useEffect(() => {
    if (!project) window.studio.recentProjects().then(setRecent)
  }, [project])

  const toggleEditing = async () => {
    const next = !editing
    setEditing(next)
    if (next && page?.path) await openDoc(page.path)
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <ProjectBar
          project={project}
          busy={busy}
          cvKey={cvKey}
          editing={editing}
          readOnly={!!page && !page.path}
          onOpen={() => open()}
          onReload={reload}
          onSearch={() => setSearching(true)}
          onToggleEditing={toggleEditing}
          onSelectCv={(key) => {
            setCvKey(key)
            const next = project?.componentVersions.find((c) => `${c.version}@${c.component}` === key)
            if (next?.startUrl) navigate(next.startUrl)
          }}
        />
        {error && (
          <div className="error" onClick={() => setError(null)} title="Click to dismiss">
            {error}
          </div>
        )}
        {showSettings && settings && <SettingsDialog settings={settings} onClose={() => setShowSettings(false)} />}
        {searching && project && (
          <SearchDialog showVersion={project.componentVersions.length > 1} onOpen={openHit} onClose={() => setSearching(false)} />
        )}
        {cv ? (
          <NavTree tree={cv.tree} activeUrl={pageUrl} onSelect={navigate} />
        ) : (
          !project && (
            <>
              <p className="hint">Open an Antora playbook to start.</p>
              {recent.length > 0 && (
                <div className="recent">
                  <div className="nav-heading">Recent</div>
                  {recent.map((r) => (
                    <a key={r.playbook} href="#" title={r.playbook} onClick={(e) => (e.preventDefault(), open(r.playbook))}>
                      <span className="recent-title">{r.title ?? r.playbook.split('/').pop()}</span>
                      {/* The path is cut at its start (direction: rtl); the marks keep its slashes in place. */}
                      <span className="recent-path">{`\u200e${r.playbook}\u200e`}</span>
                    </a>
                  ))}
                </div>
              )}
            </>
          )
        )}
        {cv && editing && cv.navFiles.length > 0 && (
          <div className="nav-files">
            <div className="nav-heading">Navigation files</div>
            {cv.navFiles.map((f) => (
              <a key={f.path} href="#" onClick={(e) => (e.preventDefault(), openDoc(f.path))}>
                {f.label}
              </a>
            ))}
          </div>
        )}
        {project && project.bundledExtensions.length > 0 && (
          <div className="sidebar-note" title="Not installed in the repository (npm install); Antora Studio's bundled copy is used (ADR-7).">
            Bundled: {project.bundledExtensions.join(', ')}
          </div>
        )}
        {project && project.skippedGeneratorExtensions.length > 0 && (
          <div className="sidebar-note" title="Antora generator extensions extend the site build and are not run here (ADR-7).">
            Not run: {project.skippedGeneratorExtensions.join(', ')}
          </div>
        )}
        {project && project.generatorExtensions.length > 0 && (
          <div className="sidebar-note" title="Run for the events up to navigationBuilt (File → Run Generator Extensions, ADR-7).">
            Extensions run: {project.generatorExtensions.join(', ')}
          </div>
        )}
        {project && project.remoteSources.length > 0 && (
          <div className="sidebar-note" title="Cloned into Antora's cache in the application data directory. Pages from these sources are read only (R8).">
            Remote, read only: {project.remoteSources.join(', ')}
          </div>
        )}
      </aside>
      <section className="main">
        <div className={`workspace${editing ? ' split' : ''}`}>
          {editing && (
            <div className="editor-pane">
              <DocTabs
                docs={docs}
                active={active}
                onSelect={setActive}
                onClose={closeDoc}
                onSave={save}
                onSaveAll={() => Object.keys(docsRef.current).filter((p) => isDirty(docsRef.current[p])).forEach(save)}
              />
              {activeDoc && activeDoc.file.kind === 'page' && (
                <div className="mode-switch" role="tablist" aria-label="Editor mode">
                  <button className={visual ? '' : 'pressed'} aria-pressed={!visual} onClick={() => setVisual(false)}>
                    Source
                  </button>
                  <button className={visual ? 'pressed' : ''} aria-pressed={visual} onClick={() => setVisual(true)}>
                    Visual
                  </button>
                </div>
              )}
              {activeDoc && visual && activeDoc.file.kind === 'page' ? (
                <VisualEditor docKey={active!} path={active!} text={activeDoc.text} onChange={(text) => onEdit(active!, text)} />
              ) : activeDoc ? (
                <Editor
                  docKey={active!}
                  text={activeDoc.text}
                  onChange={(text) => onEdit(active!, text)}
                  onSave={() => save(active!)}
                  context={activeContext}
                  pages={pages}
                  gotoLine={gotoLine}
                  lineWrapping={settings?.lineWrapping ?? true}
                  onCursorLine={(line) => {
                    if (activeDoc.file.url !== pageUrl) return
                    if (revealTimer.current) window.clearTimeout(revealTimer.current)
                    revealTimer.current = window.setTimeout(() => setReveal((r) => ({ line, n: (r?.n ?? 0) + 1 })), 150)
                  }}
                />
              ) : (
                <div className="empty">Select a page to edit it.</div>
              )}
            </div>
          )}
          <div className="preview-pane">
            {pageUrl ? (
              <Preview
                src={`${SITE_ORIGIN}${pageUrl}`}
                reloadToken={reloadToken}
                scrollY={scrollY}
                sourceLines={editing}
                reveal={reveal}
                onEvent={onPreviewEvent}
              />
            ) : (
              <div className="empty">{project ? 'Select a page.' : 'No project open.'}</div>
            )}
          </div>
        </div>
        <ProblemsPanel page={page} problems={problems} projectProblems={project?.problems ?? []} timings={project?.timings} />
      </section>
    </div>
  )
}

function cleanError (err: unknown): string {
  return String((err as Error)?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}
