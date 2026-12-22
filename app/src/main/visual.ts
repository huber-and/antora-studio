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
import { parse, type PMNode } from 'tiptap-asciidoc/model'
import type { VisualDocument } from '../shared/api'
import type { Project } from './project'
import { renderFile } from './render'

// Visual editing (ADR-11): tiptap-asciidoc cuts the page into editable blocks and islands. What it
// does not model is rendered here with Antora's pipeline, so xrefs, includes and images resolve
// like in the preview. The renderer process only runs the Tiptap editor.

const asciidoctor = asciidoctorFactory()

export function visualDocument (project: Project, file: VirtualFile, text: string): VisualDocument {
  const doc = parse(asciidoctor as any, text)
  const attributes = headerAttributes(doc)
  const html: Record<string, string> = {}
  const images: Record<string, string> = {}
  const add = (source: string) => {
    if (!(source in html)) html[source] = render(project, file, attributes, source)
  }
  const visit = (node: PMNode) => {
    const a = node.attrs ?? {}
    if (node.type === 'asciidocRaw' || node.type === 'asciidocInline') add(String(a.source ?? ''))
    else if (node.type === 'asciidocInclude') add(`include::${a.target}[${a.options}]`)
    else if (node.type === 'asciidocImage' && !(a.target in images)) {
      const src = render(project, file, attributes, `image::${a.target}[]`).match(/<img src="([^"]*)"/)?.[1]
      if (src) images[a.target] = src.replace(/&amp;/g, '&')
    }
    node.content?.forEach(visit)
  }
  doc.content?.forEach(visit)
  const total = doc.content?.length ?? 0
  const editable = (doc.content ?? []).filter((n) => n.type !== 'asciidocRaw').length
  return { doc, html, images, attributes, pageUrl: file.pub?.url, editable, total }
}

/** Renders one block, such as a diagram that is being edited, with the page's header attributes. */
export function render (project: Project, file: VirtualFile, attributes: string, source: string): string {
  try {
    return renderFile(project, file, attributes + source).html
  } catch {
    return ''
  }
}

/** The attribute entries of the page's header: a block is rendered alone and may refer to them. */
function headerAttributes (doc: PMNode): string {
  const src = doc.content?.[0]?.type === 'asciidocHeader' ? doc.content[0].attrs?.src : undefined
  const entries = `${src?.prefix ?? ''}\n${src?.gap ?? ''}`
    .split('\n')
    .filter((l) => /^:!?[\w-]+!?:/.test(l) && !/^:(toc|doctype)\b/.test(l) && !l.endsWith('\\'))
  return entries.length ? entries.join('\n') + '\n\n' : ''
}
