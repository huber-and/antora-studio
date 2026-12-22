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

import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, shell } from 'electron'
import { runSelfAsNode } from './node-children'
import { join, resolve } from 'node:path'
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { SITE_SCHEME, type MenuCommand, type PageEntry, type ProjectModel, type RecentProject, type Settings, type UpdateStatus } from '../shared/api'
import { normalise, projectAttributes, readSettings, writeSettings, DEFAULT_SETTINGS } from './settings'
import { Updater } from './updates'
import { openProject, plainTitle, projectModel, type Project } from './project'
import { createSiteHandler } from './site-protocol'
import { captureLogs, drain } from './log'
import { Workspace, type Change } from './workspace'
import { render as renderBlock, visualDocument } from './visual'
import { searchProject } from './search'
import { buildMenu } from './menu'
import { existing, forget, readRecent, remember, writeRecent } from './recent'

// Command line:
//   --playbook=<path>     open this playbook at startup (in smoke mode without it: capture the start screen)
//   --smoke               open, render one page, capture a screenshot, print problems, quit
//   --smoke-page=<url>    publication URL to render in smoke mode (default: start page)
//   --smoke-out=<png>     screenshot path in smoke mode
//   --smoke-click-xref    in smoke mode, click the first xref in the preview and capture the target
//   --smoke-edit=<root>   in smoke mode, edit the page, check the live preview, save, check the file;
//                         refuses unless the page's file lies below <root> (use a scratch copy)
//   --smoke-inplace       in smoke mode, edit the first plain paragraph directly in the preview
//   --smoke-visual        in smoke mode, open the visual editor and bold a word through Tiptap
//   --smoke-search=<q>    in smoke mode, search all pages and open the first hit at its line
//   --smoke-settings      in smoke mode, check for updates (no dialog), open the settings, change the font size
//   --smoke-reload        in smoke mode, click File → Reload Project and report the page shown after it
//   --generator-extensions  run the playbook's generator extensions up to navigationBuilt (ADR-7);
//                         without it the saved menu setting applies (smoke runs: off)
//   --smoke-menu          in smoke mode, keep the recent list (use --user-data-dir=<scratch>), then
//                         open the first File → Open Recent entry through the menu
runSelfAsNode() // before any extension can start process.execPath (see node-children.ts)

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

// ---- recently opened playbooks and the application menu -------------------------------------------
// Smoke runs neither read nor write the author's list, except the menu check (own --user-data-dir).
const keepRecent = !smoke || process.argv.includes('--smoke-menu')
const recentFile = join(app.getPath('userData'), 'recent-projects.json')
let recent: RecentProject[] = []

// Application settings (settings dialog, menu checkboxes), kept next to the recent list. Smoke
// runs use the defaults and never write them.
const settingsFile = join(app.getPath('userData'), 'settings.json')
let settings: Settings = smoke ? { ...DEFAULT_SETTINGS, updateCheck: 'off', reopenLastProject: false } : readSettings(settingsFile)
if (process.argv.includes('--generator-extensions')) settings.generatorExtensions = true

/** Applies changed settings: saves them, updates theme and menu, reloads the project if needed. */
function changeSettings (changes: Partial<Settings>): Settings {
  const before = settings
  settings = normalise({ ...settings, ...changes }, settings)
  if (!smoke) writeSettings(settingsFile, settings)
  nativeTheme.themeSource = settings.theme
  updateMenu()
  mainWindow?.webContents.send('settings:changed', settings)
  const affectsProject = before.krokiServerUrl !== settings.krokiServerUrl || before.generatorExtensions !== settings.generatorExtensions
  if (affectsProject && model) sendMenuCommand({ type: 'reload' })
  return settings
}

// ---- updates ----------------------------------------------------------------------------------------
const updater = new Updater({
  status: (s: UpdateStatus) => mainWindow?.webContents.send('update:status', s),
  progress: (fraction) => mainWindow?.setProgressBar(fraction ?? -1),
  ask: async (message, detail, buttons) => {
    const opts = { type: 'info' as const, message, detail, buttons, defaultId: 0, cancelId: buttons.length - 1 }
    return (mainWindow ? await dialog.showMessageBox(mainWindow, opts) : await dialog.showMessageBox(opts)).response
  },
  openExternal: (url) => void shell.openExternal(url),
  quit: () => app.quit(),
})

/** At start, as NabuEdit does: ask once whether to look for updates, then follow the setting. */
async function updatesAtStart (): Promise<void> {
  if (smoke || !app.isPackaged) return
  if (settings.updateCheck === 'ask') {
    const { response } = await dialog.showMessageBox(mainWindow!, {
      type: 'question',
      message: 'Look for a new version of Antora Studio at every start?',
      detail: 'The app asks GitHub for the latest release. Nothing is downloaded or installed without your consent. You can change this in the settings.',
      buttons: ['Yes', 'No'],
      defaultId: 0,
      cancelId: 1,
    })
    changeSettings({ updateCheck: response === 0 ? 'on' : 'off' })
  }
  if (settings.updateCheck === 'on') await updater.check(false)
}

function sendMenuCommand (command: MenuCommand): void {
  if (!mainWindow) createWindow()
  mainWindow?.webContents.send('menu:command', command)
}

function updateMenu (): void {
  Menu.setApplicationMenu(
    buildMenu({
      recent: existing(recent),
      hasProject: !!project,
      generatorExtensions: settings.generatorExtensions,
      toggleGeneratorExtensions: () => changeSettings({ generatorExtensions: !settings.generatorExtensions }),
      checkForUpdates: () => void updater.check(true),
      send: sendMenuCommand,
      clearRecent: () => {
        recent = []
        if (keepRecent) writeRecent(recentFile, recent)
        app.clearRecentDocuments()
        updateMenu()
      },
    })
  )
}

let loads = 0
function rememberProject (opened: ProjectModel): void {
  loads++
  if (!keepRecent) return
  recent = remember(recent, { playbook: opened.playbook, ...(opened.siteTitle ? { title: opened.siteTitle } : {}) })
  writeRecent(recentFile, recent)
  app.addRecentDocument(opened.playbook) // Dock menu (macOS), jump list (Windows)
  updateMenu()
}

function forgetProject (playbook: string): void {
  if (!keepRecent || !recent.some((r) => r.playbook === playbook)) return
  recent = forget(recent, playbook)
  writeRecent(recentFile, recent)
  updateMenu()
}

async function load (playbookPath: string): Promise<ProjectModel> {
  const abs = resolve(playbookPath)
  drain()
  let opened: Project
  try {
    opened = await openProject(abs, {
      cacheDir: join(app.getPath('userData'), 'antora-cache'),
      generatorExtensions: settings.generatorExtensions,
      attributes: projectAttributes(settings),
    })
  } catch (err) {
    if (!existsSync(abs)) forgetProject(abs)
    throw err
  }
  await workspace?.close()
  project = opened
  workspace = new Workspace(opened)
  workspace.watch(onDiskChange)
  site.reset()
  model = projectModel(opened, abs, drain())
  rememberProject(model)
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
      title: 'Open an Antora playbook or a component (antora.yml)',
      properties: ['openFile'],
      filters: [{ name: 'Antora playbook or antora.yml', extensions: ['yml', 'yaml'] }],
    })
    if (res.canceled || !res.filePaths[0]) return null
    path = res.filePaths[0]
  }
  return load(path)
})
ipcMain.handle('project:initial', () => initial)
ipcMain.handle('settings:get', () => settings)
ipcMain.handle('settings:set', (_e, changes: Partial<Settings>) => changeSettings(changes ?? {}))
ipcMain.handle('app:version', () => app.getVersion())
ipcMain.handle('update:check', () => updater.check(true))
ipcMain.handle('update:status', () => updater.current())
ipcMain.handle('recent:list', () => existing(recent))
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
ipcMain.handle('catalog:search', (_e, query: string) => (project ? searchProject(project, String(query ?? ''), workspace?.drafts) : []))
ipcMain.handle('catalog:pages', (): PageEntry[] =>
  (project?.catalog.getPages((p) => p.out) ?? []).map((p) => ({
    component: p.src.component,
    version: p.src.version,
    module: p.src.module,
    relative: p.src.relative,
    title: p.asciidoc?.doctitle && plainTitle(p.asciidoc.doctitle),
    url: p.pub?.url,
  }))
)
ipcMain.handle('visual:document', (_e, path: string, text: string) => {
  const file = workspace?.fileAt(path)
  if (!project || !file) throw new Error(`Not a page of the open project: ${path}`)
  return visualDocument(project, file, text)
})
ipcMain.handle('visual:render', (_e, path: string, attributes: string, source: string) => {
  const file = workspace?.fileAt(path)
  if (!project || !file) throw new Error(`Not a page of the open project: ${path}`)
  return renderBlock(project, file, String(attributes), String(source))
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
let smokeBusy = false // a step is still running; ready events of the reloads it causes wait for it
const MARKER = `Smoke marker ${process.pid}`
ipcMain.on('smoke:ready', async (e, url: string) => {
  if (!smoke || smokeFinishing || smokeBusy) return
  const win = BrowserWindow.fromWebContents(e.sender)!
  const frame = win.webContents.mainFrame.frames[0]
  const report: Record<string, unknown> = {}
  if (process.argv.includes('--smoke-menu')) {
    const fileMenu = Menu.getApplicationMenu()?.items.find((i) => i.label === 'File')?.submenu
    const recentItems = fileMenu?.items.find((i) => i.label === 'Open Recent')?.submenu?.items ?? []
    if (smokeStep === 0) {
      smokeStep++
      report.loadsBefore = loads
      const first = recentItems[0]
      console.error(`[smoke] menu: clicking Open Recent → ${first?.label}`)
      if (first?.enabled && first.label !== 'No Recent Playbooks') {
        first.click()
        return // the reopened project reports smoke:ready again
      }
    }
    report.fileMenu = fileMenu?.items.map((i) => (i.type === 'separator' ? '—' : `${i.label}${i.accelerator ? ` (${i.accelerator})` : ''}${i.enabled ? '' : ' [disabled]'}`))
    report.openRecent = recentItems.map((i) => i.label)
    report.loads = loads
  }
  if (process.argv.includes('--smoke-settings') && smokeStep === 0) {
    smokeStep++
    smokeBusy = true
    await updater.check(false)
    report.updateStatus = updater.current()
    report.generatorEvents = project?.generatorExtensions
    Menu.getApplicationMenu()?.items[0]?.submenu?.items.find((i) => i.label === 'Settings…')?.click()
    await new Promise((r) => setTimeout(r, 400))
    await win.webContents.executeJavaScript(`[...document.querySelectorAll('.settings-tabs button')].find((b) => b.textContent === 'Editor').click()`)
    await new Promise((r) => setTimeout(r, 200))
    await win.webContents.executeJavaScript(`(() => {
      const font = document.querySelector('.settings-dialog input[type=number]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(font, '16')
      font.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await new Promise((r) => setTimeout(r, 300))
    report.settingsDialog = await win.webContents.executeJavaScript(`({
      tabs: [...document.querySelectorAll('.settings-tabs button')].map((b) => b.textContent),
      fontVariable: getComputedStyle(document.documentElement).getPropertyValue('--editor-font-size'),
    })`)
    report.settings = settings
    const shot = arg('smoke-out')
    if (shot) writeFileSync(shot.replace(/\.png$/, '-settings.png'), (await win.webContents.capturePage()).toPNG())
    smokeBusy = false
  }
  const searchQuery = arg('smoke-search')
  if (searchQuery && smokeStep === 0) {
    smokeStep++
    smokeBusy = true
    // Types into the search field like a user (React listens to the native input event).
    // Opens the dialog with the Search button.
    await win.webContents.executeJavaScript(`[...document.querySelectorAll('.project-actions button')].find((b) => b.textContent === 'Search')?.click()`)
    await new Promise((r) => setTimeout(r, 300))
    await win.webContents.executeJavaScript(`(async () => {
      const input = document.querySelector('.search-dialog input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(searchQuery)})
      input.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((r) => setTimeout(r, 600))
    })()`)
    report.search = await win.webContents.executeJavaScript(`({
      heading: document.querySelector('.search-summary')?.textContent,
      firstPage: document.querySelector('.search-title')?.textContent,
      firstLine: document.querySelector('.search-line')?.textContent,
    })`)
    const shot = arg('smoke-out')
    if (shot) writeFileSync(shot.replace(/\.png$/, '-dialog.png'), (await win.webContents.capturePage()).toPNG())
    // ↓ to the first line hit, then ↵ (separately: React applies the selection in between).
    const key = (k: string) => win.webContents.executeJavaScript(`document.querySelector('.search-dialog').dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true }))`)
    await key('ArrowDown')
    await new Promise((r) => setTimeout(r, 100))
    await key('Enter')
    await new Promise((r) => setTimeout(r, 1500))
    report.searchOpened = await win.webContents.executeJavaScript(`({ dialogClosed: !document.querySelector('.search-dialog'), page: document.querySelector('.nav-item.active')?.textContent ?? null, editor: !!document.querySelector('.cm-editor'), cursorLine: document.querySelector('.cm-activeLine')?.textContent ?? null })`)
    smokeBusy = false
  }
  if (process.argv.includes('--smoke-reload')) {
    if (smokeStep === 0) {
      smokeStep++
      report.urlBefore = url
      const item = Menu.getApplicationMenu()?.items.find((i) => i.label === 'File')?.submenu?.items.find((i) => i.label === 'Reload Project')
      console.error(`[smoke] reload: clicking Reload Project on ${url}`)
      item?.click()
      return // the reloaded project reports smoke:ready again
    }
    report.urlAfterReload = url
  }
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
      // The first diagram waits for the PlantUML engine to load.
      for (let i = 0; i < 40; i++) {
        const pending = await win.webContents.executeJavaScript(`[...document.querySelectorAll('.visual-doc .asciidoc-diagram')]
          .some((d) => /plantuml/.test(d.querySelector('.asciidoc-diagram-label')?.textContent) && !d.querySelector('.asciidoc-diagram-preview img')?.naturalWidth)`)
        if (!pending) break
        await new Promise((r) => setTimeout(r, 500))
      }
      report.visual = await win.webContents.executeJavaScript(`(() => {
        const stats = document.querySelector('.visual-stats')?.textContent
        const islands = document.querySelectorAll('.visual-doc .asciidoc-raw').length
        const p = [...document.querySelectorAll('.visual-doc .ProseMirror > p')].find((x) => x.textContent.trim().length > 20)
        const images = [...document.querySelectorAll('.visual-doc .asciidoc-image img')].map((i) => [i.getAttribute('src'), i.naturalWidth])
        const diagrams = [...document.querySelectorAll('.visual-doc .asciidoc-diagram')].map((d) => d.querySelector('.asciidoc-diagram-preview img')?.naturalWidth ?? 0)
        const error = document.querySelector('.visual-editor .error')?.textContent
        if (!p) return { stats, islands, images, diagrams, error, edited: false }
        const range = document.createRange()
        const text = p.firstChild
        range.setStart(text, 0); range.setEnd(text, Math.min(6, text.textContent.length))
        const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range)
        p.closest('.ProseMirror').focus()
        document.execCommand('bold')
        return { stats, islands, images, diagrams, error, edited: true }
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

// macOS: a playbook chosen in the Dock's recent list or dropped on the app icon.
let pendingOpen: string | null = null
app.on('open-file', (e, path) => {
  e.preventDefault()
  if (app.isReady() && mainWindow) sendMenuCommand({ type: 'open', path })
  else pendingOpen = path
})

app.whenReady().then(async () => {
  captureLogs()
  nativeTheme.themeSource = settings.theme
  if (keepRecent) recent = readRecent(recentFile)
  updateMenu()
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
  mainWindow?.webContents.once('did-finish-load', () => void updatesAtStart().catch((err) => console.error('update check', err)))
  // Setting "reopen last project": the most recent playbook that still exists, unless the command
  // line or a file opened from the Finder names one. Opened like File → Open Recent, so the window
  // shows at once and the UI reports progress and errors.
  const lastProject = !smoke && !playbook && settings.reopenLastProject ? existing(recent)[0]?.playbook : undefined
  if (pendingOpen ?? lastProject) {
    const path = (pendingOpen ?? lastProject)!
    mainWindow?.webContents.once('did-finish-load', () => sendMenuCommand({ type: 'open', path }))
  }
  if (smoke && !playbook) {
    // Start screen without a project: capture it and quit.
    mainWindow?.webContents.once('did-finish-load', () =>
      setTimeout(async () => {
        const out = arg('smoke-out')
        if (out && mainWindow) writeFileSync(out, (await mainWindow.webContents.capturePage()).toPNG())
        console.log(JSON.stringify({ smoke: 'ok', startScreen: true, screenshot: out, recent: existing(recent).length }))
        app.exit(0)
      }, 1500)
    )
  }
  if (smoke) setTimeout(() => (console.error('smoke: timeout'), app.exit(2)), 60_000)
})

app.on('before-quit', () => {
  workspace?.close()
})
app.on('will-quit', () => updater.installOnQuit())
app.on('window-all-closed', () => app.quit())
