// The application menu. File holds the usual document commands; they are carried out by the UI,
// which knows about unsaved changes, so the menu only sends commands to the window.
import { app, Menu, type MenuItemConstructorOptions } from 'electron'
import { homedir } from 'node:os'
import type { MenuCommand, RecentProject } from '../shared/api'

type Options = {
  recent: RecentProject[]
  hasProject: boolean
  send (command: MenuCommand): void
  clearRecent (): void
}

/** "Site title — ~/path/to/playbook.yml" */
export function recentLabel (r: RecentProject): string {
  const home = homedir()
  const path = r.playbook.startsWith(home + '/') ? '~' + r.playbook.slice(home.length) : r.playbook
  // `&` would mark a mnemonic on Windows and Linux.
  return (r.title ? `${r.title} — ${path}` : path).replace(/&/g, '&&')
}

export function buildMenu ({ recent, hasProject, send, clearRecent }: Options): Menu {
  const mac = process.platform === 'darwin'
  const openRecent: MenuItemConstructorOptions[] = recent.length
    ? [
        ...recent.map((r): MenuItemConstructorOptions => ({ label: recentLabel(r), click: () => send({ type: 'open', path: r.playbook }) })),
        { type: 'separator' },
        { label: 'Clear Menu', click: clearRecent },
      ]
    : [{ label: 'No Recent Playbooks', enabled: false }]

  const file: MenuItemConstructorOptions = {
    label: 'File',
    submenu: [
      { label: 'Open Playbook…', accelerator: 'CmdOrCtrl+O', click: () => send({ type: 'open' }) },
      { label: 'Open Recent', submenu: openRecent },
      { label: 'Reload Project', accelerator: 'CmdOrCtrl+Shift+R', enabled: hasProject, click: () => send({ type: 'reload' }) },
      { type: 'separator' },
      { label: 'Save', accelerator: 'CmdOrCtrl+S', enabled: hasProject, click: () => send({ type: 'save' }) },
      { label: 'Save All', accelerator: 'CmdOrCtrl+Alt+S', enabled: hasProject, click: () => send({ type: 'save-all' }) },
      { type: 'separator' },
      mac ? { role: 'close' } : { role: 'quit' },
    ],
  }

  const template: MenuItemConstructorOptions[] = [
    ...(mac ? [{ role: 'appMenu' } as MenuItemConstructorOptions] : []),
    file,
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        ...(app.isPackaged ? [] : [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }] as MenuItemConstructorOptions[]),
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ]
  return Menu.buildFromTemplate(template)
}
