import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron'
import { join, resolve } from 'node:path'
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { SITE_SCHEME, type PageEntry, type ProjectModel } from '../shared/api'
import { openProject, projectModel, type Project } from './project'
import { createSiteHandler } from './site-protocol'
import { captureLogs, drain } from './log'
import { Workspace, type Change } from './workspace'
import { visualDocument } from './visual'

// Command line:
//   --playbook=<path>     open this playbook at startup
//   --smoke               open, render one page, capture a screenshot, print problems, quit
//   --smoke-page=<url>    publication URL to render in smoke mode (default: start page)
//   --smoke-out=<png>     screenshot path in smoke mode
//   --smoke-click-xref    in smoke mode, click the first xref in the preview and capture the target
//   --smoke-edit=<root>   in smoke mode, edit the page, check the live preview, save, check the file;
//                         refuses unless the page's file lies below <root> (use a scratch copy)
//   --smoke-inplace       in smoke mode, edit the first plain paragraph directly in the preview
//   --smoke-visual        in smoke mode, open the visual editor and bold a word through Tiptap
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const smoke = process.argv.includes('--smoke')

protocol.registerSchemesAsPrivileged([
  { scheme: SITE_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
])

let project: Project | null = null
let workspace: Workspace | null = null
let model: ProjectModel | null = null
let initial: ProjectModel | null = null
let mainWindow: BrowserWindow | null = null
let dirty = false
let quitting = false

const site = createSiteHandler({
  getProject: () => project,
  getDraft: (path) => workspace?.drafts.get(path),
  previewAssetsDir: join(app.getAppPath(), 'resources', 'preview'),
  stdlibCacheDir: join(app.getPath('userData'), 'plantuml-stdlib'),
  stdlibBundledDir: join(app.getAppPath(), 'resources', 'plantuml-stdlib'),
  fetchRemote: (url) => net.fetch(url),
  onRequest: smoke ? (url, status) => console.error(`[${status}] ${url.slice(0, 160)}`) : undefined,
})

async function load (playbookPath: string): Promise<ProjectModel> {
  const abs = resolve(playbookPath)
  drain()
  const opened = await openProject(abs, { cacheDir: join(app.getPath('userData'), 'antora-cache') })
  await workspace?.close()
  project = opened
  workspace = new Workspace(opened)
  workspace.watch(onDiskChange)
  site.reset()
  model = projectModel(opened, abs, drain())
  return model
}

function refreshModel (): ProjectModel | null {
  if (!project || !model) return model
  model = projectModel(project, model.playbook, model.problems)
  return model
}

async function onDiskChange (change: Change): Promise<void> {
  if (!model || !mainWindow) return
  if (change.kind === 'structure') {
    try {
      const reloaded = await load(model.playbook)
      mainWindow.webContents.send('project:updated', reloaded)
    } catch (err) {
      console.error('reload failed', err)
    }
    return
  }
  if (change.navChanged) mainWindow.webContents.send('project:updated', refreshModel())
  mainWindow.webContents.send('file:changed', change.path)
}

function createWindow (): BrowserWindow {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    show: !smoke,
    title: 'Antora Studio',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  mainWindow = win
  // Never navigate the application window itself, and never open new windows from content.
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // The preview frame may only navigate within the project's site.
  win.webContents.on('will-frame-navigate', (e) => {
    if (!e.isMainFrame && !e.url.startsWith(`${SITE_SCHEME}://`)) e.preventDefault()
  })
  // Unsaved changes are never lost silently (quality scenario W1).
  win.on('close', (e) => {
    if (!dirty || quitting || smoke) return
    e.preventDefault()
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['Save All', "Don't Save", 'Cancel'],
      defaultId: 0,
      cancelId: 2,
      message: 'You have unsaved changes.',
      detail: 'Save them before closing Antora Studio?',
    })
    if (choice === 0) win.webContents.send('app:save-all')
    else if (choice === 1) {
      quitting = true
      win.close()
    }
  })
  if (smoke) {
    win.webContents.on('console-message', (e) => console.error(`[renderer:${e.level}] ${e.message}`))
    win.webContents.on('did-fail-load', (_e, code, desc, url) => console.error(`[load failed] ${code} ${desc} ${url}`))
  }
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
  return win
}

ipcMain.handle('project:open', async (e, playbookPath?: string) => {
  let path = playbookPath
  if (!path) {
    const win = BrowserWindow.fromWebContents(e.sender) ?? undefined
    const res = await dialog.showOpenDialog(win!, {
      title: 'Open Antora playbook',
      properties: ['openFile'],
      filters: [{ name: 'Antora playbook', extensions: ['yml', 'yaml'] }],
    })
    if (res.canceled || !res.filePaths[0]) return null
    path = res.filePaths[0]
  }
  return load(path)
})
ipcMain.handle('project:initial', () => initial)
ipcMain.handle('page:info', (_e, url: string) => site.pageInfo(url))
ipcMain.handle('shell:openExternal', (_e, href: string) => {
  if (/^(https?|mailto):/.test(href)) return shell.openExternal(href)
})
ipcMain.handle('source:read', (_e, path: string) => {
  if (!workspace) throw new Error('No project open')
  return workspace.read(path)
})
ipcMain.handle('source:save', async (_e, path: string, contents: string) => {
  if (!workspace) throw new Error('No project open')
  const change = await workspace.save(path, contents)
  if (change.kind === 'structure') return (await load(model!.playbook))
  return refreshModel()
})
ipcMain.handle('source:draft', (_e, path: string, contents: string | null) => {
  if (!workspace) return
  if (contents == null) workspace.drafts.delete(path)
  else workspace.drafts.set(path, contents)
})
ipcMain.handle('catalog:pages', (): PageEntry[] =>
  (project?.catalog.getPages((p) => p.out) ?? []).map((p) => ({
    component: p.src.component,
    version: p.src.version,
    module: p.src.module,
    relative: p.src.relative,
    title: p.asciidoc?.doctitle,
  }))
)
ipcMain.handle('visual:document', (_e, path: string, text: string) => {
  const file = workspace?.fileAt(path)
  if (!project || !file) throw new Error(`Not a page of the open project: ${path}`)
  return visualDocument(project, file, text)
})
ipcMain.on('app:dirty', (_e, value: boolean) => {
  dirty = value
})
ipcMain.on('app:saved-all', (_e, ok: boolean) => {
  if (!ok || !mainWindow) return
  quitting = true
  mainWindow.close()
})

// ---- smoke mode (automated end-to-end checks) ----------------------------------------------------
ipcMain.handle('smoke:page', () => (smoke ? arg('smoke-page') ?? null : null))
let smokeStep = 0
let smokeFinishing = false
const MARKER = `Smoke marker ${process.pid}`
ipcMain.on('smoke:ready', async (e, url: string) => {
  if (!smoke || smokeFinishing) return
  const win = BrowserWindow.fromWebContents(e.sender)!
  const frame = win.webContents.mainFrame.frames[0]
  const report: Record<string, unknown> = {}
  if (process.argv.includes('--smoke-click-xref') && smokeStep === 0) {
    smokeStep++
    console.error(`[smoke] clicking first xref on ${url}`)
    await frame?.executeJavaScript("document.querySelector('a.xref')?.click()")
    return // the target page reports smoke:ready again
  }
  if (process.argv.includes('--smoke-inplace')) {
    if (smokeStep === 0) {
      smokeStep++
      console.error('[smoke] switching to editing mode')
      await win.webContents.executeJavaScript('window.__studioTest.setEditing(true)')
      return // reload with source lines reports smoke:ready again
    }
    if (smokeStep === 1) {
      smokeStep++
      const ok = await frame?.executeJavaScript(`(() => {
        const p = document.querySelector('.studio-plain > p')
        if (!p) return false
        p.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
        p.innerText = ${JSON.stringify(MARKER)} + ' edited in place.'
        p.dispatchEvent(new FocusEvent('blur'))
        return true
      })()`)
      console.error(`[smoke] in-place edit dispatched: ${ok}`)
      return // the draft render reports smoke:ready again
    }
    if (smokeStep === 2) {
      smokeStep++
      report.inplacePreview = await frame?.executeJavaScript(`document.body.innerText.includes(${JSON.stringify(MARKER)})`)
      const text: string | undefined = await win.webContents.executeJavaScript('window.__studioTest.activeText()')
      report.inplaceEditorHasText = !!text?.includes(`${MARKER} edited in place.`)
      report.sourceLinesInPreview = await frame?.executeJavaScript(`document.querySelectorAll('[class*="studio-line-"]').length`)
    }
  }
  if (process.argv.includes('--smoke-visual')) {
    if (smokeStep === 0) {
      smokeStep++
      await win.webContents.executeJavaScript('window.__studioTest.setEditing(true); window.__studioTest.setVisual(true)')
      return // the reload with source lines reports smoke:ready again
    }
    if (smokeStep === 1) {
      smokeStep++
      smokeFinishing = true // the edit reloads the preview; that report is not awaited
      await new Promise((r) => setTimeout(r, 1500)) // parse in main, mount Tiptap
      report.visual = await win.webContents.executeJavaScript(`(() => {
        const stats = document.querySelector('.visual-stats')?.textContent
        const islands = document.querySelectorAll('.visual-doc .asciidoc-raw').length
        const p = [...document.querySelectorAll('.visual-doc .ProseMirror > p')].find((x) => x.textContent.trim().length > 20)
        if (!p) return { stats, islands, edited: false }
        const range = document.createRange()
        const text = p.firstChild
        range.setStart(text, 0); range.setEnd(text, Math.min(6, text.textContent.length))
        const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range)
        p.closest('.ProseMirror').focus()
        document.execCommand('bold')
        return { stats, islands, edited: true }
      })()`)
      await new Promise((r) => setTimeout(r, 800))
      const text: string | undefined = await win.webContents.executeJavaScript('window.__studioTest.activeText()')
      report.visualBoldInSource = !!text && /\*\*?[^*]{1,6}\*\*?/.test(text)
    }
  }
  const editRoot = arg('smoke-edit')
  if (editRoot) {
    if (smokeStep === 0) {
      smokeStep++
      const target = site.pageInfo(new URL(url).pathname)?.path ?? ''
      if (!target.startsWith(realpathSync(editRoot) + '/') && !target.startsWith(resolve(editRoot) + '/')) {
        console.error(`[smoke] refusing to edit ${target}: not below ${editRoot}`)
        app.exit(3)
        return
      }
      console.error('[smoke] editing the page')
      await win.webContents.executeJavaScript(`window.__studioTest.edit(${JSON.stringify(`\n\n== Smoke\n\n${MARKER}.\n`)})`)
      return // the debounced draft render reports smoke:ready again
    }
    if (smokeStep === 1) {
      smokeStep++
      smokeFinishing = true // the save reloads the preview; that report is not awaited
      report.previewShowsDraft = await frame?.executeJavaScript(`document.body.innerText.includes(${JSON.stringify(MARKER)})`)
      const path = await win.webContents.executeJavaScript('window.__studioTest.save()')
      report.savedPath = path
      report.fileHasMarker = readFileSync(path, 'utf8').includes(MARKER)
      await new Promise((r) => setTimeout(r, 300))
      report.dirtyAfterSave = dirty
    }
  }
  smokeFinishing = true
  const out = arg('smoke-out')
  await new Promise((r) => setTimeout(r, 800)) // let the UI apply page info and paint the frame
  if (out) writeFileSync(out, (await win.webContents.capturePage()).toPNG())
  const info = site.pageInfo(new URL(url).pathname)
  console.log(
    JSON.stringify(
      { smoke: 'ok', url, screenshot: out, timings: model?.timings, page: info, openProblems: model?.problems.length, ...report },
      null,
      2
    )
  )
  app.exit(0)
})

app.whenReady().then(async () => {
  captureLogs()
  protocol.handle(SITE_SCHEME, (req) => site.handle(req))
  const playbook = arg('playbook')
  if (playbook) {
    try {
      initial = await load(playbook)
    } catch (err) {
      console.error(err)
      if (smoke) app.exit(1)
    }
  }
  createWindow()
  if (smoke) setTimeout(() => (console.error('smoke: timeout'), app.exit(2)), 60_000)
})

app.on('before-quit', () => {
  workspace?.close()
})
app.on('window-all-closed', () => app.quit())
