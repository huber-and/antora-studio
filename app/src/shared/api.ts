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

// The IPC contract between main process and renderer. Plain data only: everything here crosses the
// process boundary through structured clone.

/** Custom scheme the preview is served from. Host `site` = project files, host `app` = our assets. */
export const SITE_SCHEME = 'studio-site'
export const SITE_ORIGIN = `${SITE_SCHEME}://site`

export type Problem = { level: string; msg: string; file?: string; line?: number }

export type NavNode = {
  title?: string
  /** Antora's publication URL, e.g. /docs/main/index.html. Internal targets only. */
  url?: string
  type?: 'internal' | 'external' | 'fragment'
  items?: NavNode[]
}

export type ComponentVersionModel = {
  component: string
  title: string
  version: string
  displayVersion: string
  startUrl?: string
  navFiles: Array<{ path: string; label: string }>
  tree: NavNode[]
}

export type ProjectModel = {
  playbook: string
  siteTitle?: string
  startUrl?: string
  componentVersions: ComponentVersionModel[]
  /** Antora generator extensions in the playbook that are deliberately not run (ADR-7). */
  skippedGeneratorExtensions: string[]
  /** Generator extensions that were run for the events up to navigationBuilt (opt-in, ADR-7). */
  generatorExtensions: string[]
  /** Remote Git content sources, read from Antora's cache; their pages are read only (R8). */
  remoteSources: string[]
  /** Asciidoctor extensions the repository does not provide, taken from the application (ADR-7). */
  bundledExtensions: string[]
  problems: Problem[]
  timings: Record<string, number>
}

export type PageInfo = { url: string; title?: string; problems: Problem[]; renderMs: number; path?: string }

export type SourceFile = {
  path: string
  /** Text with line endings normalised to \n; the original style is restored on save. */
  contents: string
  kind: 'page' | 'nav' | 'partial' | 'example' | 'other'
  /** Publication URL, for pages. */
  url?: string
  label: string
}

/** A page prepared for the visual editor (tiptap-asciidoc): ProseMirror JSON and rendered parts. */
export type VisualDocument = {
  doc: { type: string; content?: unknown[] }
  /** Source of an island, inline atom or include → HTML rendered with Antora's pipeline. */
  html: Record<string, string>
  /** Target of a block image → its URL, relative to the page. */
  images: Record<string, string>
  /** The attribute entries of the page's header, for `visualRender`. */
  attributes: string
  pageUrl?: string
  editable: number
  total: number
}

/** A recently opened playbook (File → Open Recent). */
export type RecentProject = { playbook: string; title?: string }

/** Commands from the application menu, carried out by the UI. */
/** Application settings (File → Settings / Antora Studio → Settings), kept in settings.json. */
export type Settings = {
  /** Look for a new version at start: ask once, then on or off. */
  updateCheck: 'ask' | 'on' | 'off'
  /** Open the most recent project again at start. */
  reopenLastProject: boolean
  theme: 'system' | 'light' | 'dark'
  /** Source editor font size in pixels. */
  editorFontSize: number
  /** Soft-wrap long lines in the source editor. */
  lineWrapping: boolean
  /** Editor shown first when a page is opened for editing. */
  defaultEditor: 'source' | 'visual'
  /** Overrides the playbook's kroki-server-url (for example a local Kroki container); empty: the playbook's. */
  krokiServerUrl: string
  /** Run the playbook's generator extensions up to navigationBuilt (ADR-7). */
  generatorExtensions: boolean
}

/** State of the update check, shown in the settings dialog. */
export type UpdateStatus =
  | { state: 'idle' | 'checking' | 'current' }
  | { state: 'available' | 'downloading' | 'ready'; version: string; progress?: number }
  | { state: 'manual'; version: string; url: string }
  | { state: 'error'; message: string }

/** One page with search hits; `matches` are source lines (1-based). */
export type SearchResult = {
  url: string
  title: string
  component: string
  version: string
  path?: string
  matches: Array<{ line: number; text: string }>
}

export type MenuCommand =
  | { type: 'open'; path?: string }
  | { type: 'reload' }
  | { type: 'find' }
  | { type: 'settings' }
  | { type: 'save' }
  | { type: 'save-all' }

export type PageEntry = { component: string; version: string; module: string; relative: string; title?: string; url?: string }

export interface StudioApi {
  /** Opens a playbook. Without a path, asks with a file dialog. Resolves to null when cancelled. */
  openProject (playbookPath?: string): Promise<ProjectModel | null>
  /** The project opened at startup (command line), if any. */
  initialProject (): Promise<ProjectModel | null>
  /** Problems and metadata of the page last rendered for this publication URL. */
  pageInfo (url: string): Promise<PageInfo | null>
  openExternal (href: string): Promise<void>
  readSource (path: string): Promise<SourceFile>
  /** Saves atomically inside the project. Resolves to the updated project model. */
  saveSource (path: string, contents: string): Promise<ProjectModel | null>
  /** Unsaved editor text the preview renders instead of the file (null clears it). */
  setDraft (path: string, contents: string | null): Promise<void>
  /** Prepares unsaved or saved page text for the visual editor. */
  visualDocument (path: string, text: string): Promise<VisualDocument>
  /** Renders one block of a page with Antora's pipeline, for the preview of an edited diagram. */
  visualRender (path: string, attributes: string, source: string): Promise<string>
  /** All pages, for xref completion. */
  pages (): Promise<PageEntry[]>
  /** Full-text search over all pages' AsciiDoc source, unsaved text included. */
  search (query: string): Promise<SearchResult[]>
  getSettings (): Promise<Settings>
  /** Changes settings; resolves to the settings now in effect. */
  setSettings (changes: Partial<Settings>): Promise<Settings>
  onSettingsChanged (cb: (settings: Settings) => void): () => void
  appVersion (): Promise<string>
  /** Looks for a new version now and offers it. */
  checkForUpdates (): Promise<void>
  updateStatus (): Promise<UpdateStatus>
  onUpdateStatus (cb: (status: UpdateStatus) => void): () => void
  /** Tells the main process whether there are unsaved changes (asked on quit). */
  setDirty (dirty: boolean): void
  onProjectUpdated (cb: (model: ProjectModel) => void): () => void
  onFileChanged (cb: (path: string) => void): () => void
  /** Main asks the UI to save everything before quitting; reply with quitAfterSave(). */
  onSaveAllRequest (cb: () => void): () => void
  quitAfterSave (ok: boolean): void
  /** Recently opened playbooks, newest first, only those that still exist. */
  recentProjects (): Promise<RecentProject[]>
  /** Commands from the application menu (File → Open, Open Recent, Save, ...). */
  onMenuCommand (cb: (command: MenuCommand) => void): () => void
  /** Smoke mode only: tells the main process the preview has finished rendering. */
  smokeReady (url: string): void
  /** Smoke mode only: page the renderer should open first, if any. */
  smokePage (): Promise<string | null>
}
