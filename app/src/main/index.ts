import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron'
import { join, resolve } from 'node:path'
import { writeFileSync } from 'node:fs'
import { SITE_SCHEME, type ProjectModel } from '../shared/api'
import { openProject, projectModel, type Project } from './project'
import { createSiteHandler } from './site-protocol'
import { captureLogs, drain } from './log'

// Command line:
//   --playbook=<path>     open this playbook at startup
//   --smoke               open, render one page, capture a screenshot, print problems, quit
//   --smoke-page=<url>    publication URL to render in smoke mode (default: start page)
//   --smoke-out=<png>     screenshot path in smoke mode
//   --smoke-click-xref    in smoke mode, click the first xref in the preview and capture the target
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const smoke = process.argv.includes('--smoke')

protocol.registerSchemesAsPrivileged([
  { scheme: SITE_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
])

let project: Project | null = null
let model: ProjectModel | null = null
let initial: ProjectModel | null = null

const site = createSiteHandler({
  getProject: () => project,
  previewAssetsDir: join(app.getAppPath(), 'resources', 'preview'),
  stdlibCacheDir: join(app.getPath('userData'), 'plantuml-stdlib'),
  fetchRemote: (url) => net.fetch(url),
  onRequest: smoke ? (url, status) => console.error(`[${status}] ${url.slice(0, 160)}`) : undefined,
})

async function load (playbookPath: string): Promise<ProjectModel> {
  const abs = resolve(playbookPath)
  drain()
  project = await openProject(abs)
  site.reset()
  model = projectModel(project, abs, drain())
  return model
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
  // Never navigate the application window itself, and never open new windows from content.
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // The preview frame may only navigate within the project's site.
  win.webContents.on('will-frame-navigate', (e) => {
    if (!e.isMainFrame && !e.url.startsWith(`${SITE_SCHEME}://`)) e.preventDefault()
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
ipcMain.handle('smoke:page', () => (smoke ? arg('smoke-page') ?? null : null))
let smokeClicked = false
ipcMain.on('smoke:ready', async (e, url: string) => {
  if (!smoke) return
  const win = BrowserWindow.fromWebContents(e.sender)!
  if (process.argv.includes('--smoke-click-xref') && !smokeClicked) {
    smokeClicked = true
    const frame = win.webContents.mainFrame.frames[0]
    console.error(`[smoke] clicking first xref on ${url}`)
    await frame?.executeJavaScript("document.querySelector('a.xref')?.click()")
    return // the target page reports smoke:ready again
  }
  const out = arg('smoke-out')
  await new Promise((r) => setTimeout(r, 800)) // let the UI apply page info and paint the frame
  if (out) writeFileSync(out, (await win.webContents.capturePage()).toPNG())
  const info = site.pageInfo(new URL(url).pathname)
  console.log(
    JSON.stringify(
      { smoke: 'ok', url, screenshot: out, timings: model?.timings, page: info, openProblems: model?.problems.length },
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

app.on('window-all-closed', () => app.quit())
