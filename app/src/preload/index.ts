import { contextBridge, ipcRenderer } from 'electron'
import type { StudioApi } from '../shared/api'

// The only bridge between UI and main process (contextIsolation, sandbox). No Node.js API leaks.
const api: StudioApi = {
  openProject: (playbookPath) => ipcRenderer.invoke('project:open', playbookPath),
  initialProject: () => ipcRenderer.invoke('project:initial'),
  pageInfo: (url) => ipcRenderer.invoke('page:info', url),
  openExternal: (href) => ipcRenderer.invoke('shell:openExternal', href),
  smokeReady: (url) => ipcRenderer.send('smoke:ready', url),
  smokePage: () => ipcRenderer.invoke('smoke:page'),
}

contextBridge.exposeInMainWorld('studio', api)
