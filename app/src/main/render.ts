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

import loadAsciiDoc from '@antora/asciidoc-loader'
import type { Project } from './project'
import { collect, type Problem } from './log'
import { sourcemapExtension } from './sourcemap-extension'

export type Rendered = { html: string; title?: string; problems: Problem[]; ms: number }

/**
 * Converts one page to embedded HTML against the project's catalog (ADR-4). `contents` is unsaved
 * editor text; the catalog entry itself stays untouched, a shallow copy carries the new text.
 */
/**
 * `sourceLines`: mark blocks with their source line for preview ↔ editor navigation (ADR-6). Off
 * by default, so plain rendering stays byte-identical to Antora's.
 */
export function renderFile (project: Project, page: VirtualFile, contents?: string, sourceLines = false): Rendered {
  const file: VirtualFile =
    contents == null
      ? page
      : Object.assign(Object.create(Object.getPrototypeOf(page)), page, { contents: Buffer.from(contents) })
  const cv = project.catalog.getComponentVersion(page.src.component, page.src.version)
  const base = cv?.asciidoc ?? project.siteAsciiDocConfig
  const config = sourceLines
    ? { ...base, sourcemap: true, extensions: [...(base.extensions ?? []), sourcemapExtension] }
    : base
  const start = performance.now()
  const { result, problems } = collect(() => {
    const doc = loadAsciiDoc(file, project.catalog, config)
    // Without a level-0 heading, getDocumentTitle() falls back to the first section title.
    return { html: doc.convert(), title: doc.hasHeader() ? doc.getDocumentTitle() : undefined }
  })
  return { ...result, problems, ms: Math.round(performance.now() - start) }
}

export function renderPage (project: Project, pageSpec: string, contents?: string): Rendered {
  const page = project.catalog.resolvePage(pageSpec)
  if (!page) throw new Error(`Page not found: ${pageSpec}`)
  return renderFile(project, page, contents)
}
