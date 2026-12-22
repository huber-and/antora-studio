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

// Minimal typings for the Antora 3.2 packages the spike uses. Antora ships no TypeScript types.
// Only what is accessed is declared; the objects themselves are Antora's own.

declare module '@antora/playbook-builder' {
  export default function buildPlaybook (args?: string[], env?: NodeJS.ProcessEnv): Playbook
}

declare module '@antora/content-aggregator' {
  export default function aggregateContent (playbook: Playbook): Promise<unknown[]>
}

declare module '@antora/content-classifier' {
  export default function classifyContent (
    playbook: Playbook,
    aggregate: unknown[],
    siteAsciiDocConfig?: AsciiDocConfig
  ): ContentCatalog
}

declare module '@antora/navigation-builder' {
  export default function buildNavigation (catalog: ContentCatalog, siteAsciiDocConfig?: AsciiDocConfig): NavigationCatalog
}

declare module '@antora/asciidoc-loader' {
  interface AsciidoctorDocument {
    convert (): string
    getDocumentTitle (): string | undefined
    hasHeader (): boolean
  }
  interface Loader {
    (file: VirtualFile, catalog?: ContentCatalog, config?: AsciiDocConfig): AsciidoctorDocument
    extractAsciiDocMetadata (doc: AsciidoctorDocument): PageAsciiDoc
    resolveAsciiDocConfig (playbook: Playbook): AsciiDocConfig
  }
  const loadAsciiDoc: Loader
  export default loadAsciiDoc
}

declare module '@antora/logger' {
  interface LoggerModule {
    configure (opts: Record<string, unknown>, baseDir?: string): LoggerModule
  }
  const logger: LoggerModule
  export default logger
}

type Playbook = {
  dir: string
  file: string
  site: { title?: string; startPage?: string }
  content: { sources: Array<{ url: string }> }
  asciidoc: { attributes?: Record<string, unknown>; extensions?: unknown[] }
  antora?: { extensions?: Array<string | { require: string }> }
}

type AsciiDocConfig = {
  attributes?: Record<string, unknown>
  extensions?: unknown[]
  headerOnly?: boolean
  [key: string]: unknown
}

type PageAsciiDoc = {
  id?: string
  doctitle?: string
  xreftext?: string
  navtitle?: string
  attributes: Record<string, string>
}

type VirtualFile = {
  contents: Buffer
  mediaType?: string
  src: {
    component: string
    version: string
    module: string
    family: string
    relative: string
    abspath?: string
    path: string
  }
  out?: unknown
  pub?: { url: string; moduleRootPath?: string }
  path?: string
  dirname?: string
  asciidoc?: PageAsciiDoc
}

type ComponentVersion = {
  name: string
  version: string
  title: string
  displayVersion?: string
  url?: string
  asciidoc?: AsciiDocConfig
  navigation?: NavItem[]
}

type ContentCatalog = {
  getComponents (): Array<{ name: string; title: string; versions: ComponentVersion[] }>
  getComponentVersion (component: string, version: string): ComponentVersion | undefined
  getPages (filter?: (page: VirtualFile) => unknown): VirtualFile[]
  getFiles (filter?: (file: VirtualFile) => unknown): VirtualFile[]
  getSiteStartPage? (): VirtualFile | undefined
  resolveResource (spec: string, context?: Record<string, string>, defaultFamily?: string, permittedFamilies?: string[]): VirtualFile | undefined
  findBy (criteria: Record<string, string>): VirtualFile[]
  getById (id: Record<string, string>): VirtualFile | undefined
  resolvePage (spec: string, context?: Record<string, string>): VirtualFile | undefined
  registerPageAlias (spec: string, target: VirtualFile): unknown
}

type NavItem = {
  content?: string
  url?: string
  urlType?: 'internal' | 'external' | 'fragment'
  items?: NavItem[]
}

type NavigationCatalog = {
  getNavigation (component: string, version: string): NavItem[] | undefined
}

declare module '@antora/site-generator/generator-context' {
  type Fxns = Record<string, any>
  export default class GeneratorContext {
    constructor (module_: { filename: string; path?: string; require: NodeJS.Require })
    notify (event: string, updates?: Record<string, unknown>): Promise<void>
    static start (instance: GeneratorContext, playbook: any): Promise<{ fxns: Fxns; vars: any }>
    static close (instance: GeneratorContext): Promise<void>
    static isStopSignal (err: unknown): boolean
  }
}

declare module '@antora/site-generator' {
  export default function generateSite (args: string[], env?: NodeJS.ProcessEnv): Promise<unknown>
}
