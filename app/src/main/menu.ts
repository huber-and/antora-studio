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

// The application menu. File holds the usual document commands; they are carried out by the UI,
// which knows about unsaved changes, so the menu only sends commands to the window.
import { app, Menu, type MenuItemConstructorOptions } from 'electron'
import { homedir } from 'node:os'
import type { MenuCommand, RecentProject } from '../shared/api'

type Options = {
  recent: RecentProject[]
  hasProject: boolean
  generatorExtensions: boolean
  toggleGeneratorExtensions (): void
  checkForUpdates (): void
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

export function buildMenu ({ recent, hasProject, generatorExtensions, toggleGeneratorExtensions, checkForUpdates, send, clearRecent }: Options): Menu {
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
      { label: 'Open Playbook or antora.yml…', accelerator: 'CmdOrCtrl+O', click: () => send({ type: 'open' }) },
      { label: 'Open Recent', submenu: openRecent },
      { label: 'Reload Project', accelerator: 'CmdOrCtrl+Shift+R', enabled: hasProject, click: () => send({ type: 'reload' }) },
      // ADR-7: the playbook's Antora extensions, for the events up to navigationBuilt.
      { label: 'Run Generator Extensions', type: 'checkbox', checked: generatorExtensions, click: toggleGeneratorExtensions },
      { type: 'separator' },
      { label: 'Save', accelerator: 'CmdOrCtrl+S', enabled: hasProject, click: () => send({ type: 'save' }) },
      { label: 'Save All', accelerator: 'CmdOrCtrl+Alt+S', enabled: hasProject, click: () => send({ type: 'save-all' }) },
      ...(mac ? [] : [{ type: 'separator' }, { label: 'Settings…', accelerator: 'Ctrl+,', click: () => send({ type: 'settings' }) }] as MenuItemConstructorOptions[]),
      { type: 'separator' },
      mac ? { role: 'close' } : { role: 'quit' },
    ],
  }

  const template: MenuItemConstructorOptions[] = [
    ...(mac
      ? [{
          label: app.name,
          submenu: [
            { role: 'about' },
            { label: 'Check for Updates…', click: checkForUpdates },
            { type: 'separator' },
            { label: 'Settings…', accelerator: 'Cmd+,', click: () => send({ type: 'settings' }) },
            { type: 'separator' },
            { role: 'services' },
            { type: 'separator' },
            { role: 'hide' },
            { role: 'hideOthers' },
            { role: 'unhide' },
            { type: 'separator' },
            { role: 'quit' },
          ],
        } as MenuItemConstructorOptions]
      : []),
    file,
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        { label: 'Find in Project…', accelerator: 'CmdOrCtrl+Shift+F', enabled: hasProject, click: () => send({ type: 'find' }) },
      ],
    },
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
    ...(mac ? [] : [{ label: 'Help', submenu: [{ label: 'Check for Updates…', click: checkForUpdates }, { role: 'about' }] } as MenuItemConstructorOptions]),
  ]
  return Menu.buildFromTemplate(template)
}
