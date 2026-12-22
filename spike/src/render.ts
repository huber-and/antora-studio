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
import type { Project } from './project.ts'
import { collect, type Problem } from './log.ts'

export type Rendered = { html: string; title?: string; problems: Problem[]; ms: number }

/**
 * Converts one page to embedded HTML against the project's catalog (ADR-4). `contents` is unsaved
 * editor text; the catalog entry itself stays untouched, a shallow copy carries the new text.
 */
export function renderPage (project: Project, pageSpec: string, contents?: string): Rendered {
  const page = project.catalog.resolvePage(pageSpec)
  if (!page) throw new Error(`Page not found: ${pageSpec}`)
  const file: VirtualFile = contents == null ? page : Object.assign(Object.create(Object.getPrototypeOf(page)), page, {
    contents: Buffer.from(contents),
  })
  const cv = project.catalog.getComponentVersion(page.src.component, page.src.version)
  const config = cv?.asciidoc ?? project.siteAsciiDocConfig
  const start = performance.now()
  const { result, problems } = collect(() => {
    const doc = loadAsciiDoc(file, project.catalog, config)
    return { html: doc.convert(), title: doc.getDocumentTitle() }
  })
  return { ...result, problems, ms: Math.round(performance.now() - start) }
}
