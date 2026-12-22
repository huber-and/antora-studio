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

import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { StudioApi } from '../shared/api'

// The only bridge between UI and main process (contextIsolation, sandbox). No Node.js API leaks.
function subscribe<T extends unknown[]> (channel: string, cb: (...args: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, ...args: unknown[]) => cb(...(args as T))
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: StudioApi = {
  openProject: (playbookPath) => ipcRenderer.invoke('project:open', playbookPath),
  initialProject: () => ipcRenderer.invoke('project:initial'),
  pageInfo: (url) => ipcRenderer.invoke('page:info', url),
  openExternal: (href) => ipcRenderer.invoke('shell:openExternal', href),
  readSource: (path) => ipcRenderer.invoke('source:read', path),
  saveSource: (path, contents) => ipcRenderer.invoke('source:save', path, contents),
  setDraft: (path, contents) => ipcRenderer.invoke('source:draft', path, contents),
  pages: () => ipcRenderer.invoke('catalog:pages'),
  search: (query) => ipcRenderer.invoke('catalog:search', query),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (changes) => ipcRenderer.invoke('settings:set', changes),
  onSettingsChanged: (cb) => subscribe('settings:changed', cb),
  appVersion: () => ipcRenderer.invoke('app:version'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  updateStatus: () => ipcRenderer.invoke('update:status'),
  onUpdateStatus: (cb) => subscribe('update:status', cb),
  visualDocument: (path, text) => ipcRenderer.invoke('visual:document', path, text),
  visualRender: (path, attributes, source) => ipcRenderer.invoke('visual:render', path, attributes, source),
  setDirty: (dirty) => ipcRenderer.send('app:dirty', dirty),
  onProjectUpdated: (cb) => subscribe('project:updated', cb),
  onFileChanged: (cb) => subscribe('file:changed', cb),
  onSaveAllRequest: (cb) => subscribe('app:save-all', cb),
  quitAfterSave: (ok) => ipcRenderer.send('app:saved-all', ok),
  recentProjects: () => ipcRenderer.invoke('recent:list'),
  onMenuCommand: (cb) => subscribe('menu:command', cb),
  smokeReady: (url) => ipcRenderer.send('smoke:ready', url),
  smokePage: () => ipcRenderer.invoke('smoke:page'),
}

contextBridge.exposeInMainWorld('studio', api)
