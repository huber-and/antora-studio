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

import asciidoctorFactory from '@asciidoctor/core'
import { parse } from 'tiptap-asciidoc/model'
import type { VisualDocument } from '../shared/api'
import type { Project } from './project'
import { renderFile } from './render'

// Visual editing (ADR-11): tiptap-asciidoc cuts the page into editable blocks and islands. Islands
// are rendered here with Antora's pipeline, so their xrefs, includes and images resolve like in
// the preview. The renderer process only runs the Tiptap editor.

const asciidoctor = asciidoctorFactory()

export function visualDocument (project: Project, file: VirtualFile, text: string): VisualDocument {
  const doc = parse(asciidoctor as any, text)
  const islands: Record<string, string> = {}
  for (const node of doc.content ?? []) {
    if (node.type !== 'asciidocRaw') continue
    const source = String(node.attrs?.source ?? '')
    if (source in islands) continue
    try {
      islands[source] = renderFile(project, file, source).html
    } catch {
      islands[source] = ''
    }
  }
  const total = doc.content?.length ?? 0
  const editable = (doc.content ?? []).filter((n) => n.type !== 'asciidocRaw').length
  return { doc, islands, pageUrl: file.pub?.url, editable, total }
}
