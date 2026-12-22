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

// Preview ↔ source mapping (ADR-6, hybrid editing). With Asciidoctor's `sourcemap` option every
// block knows its source line. The HTML converter does not emit arbitrary attributes, so the line
// travels as a role, which the converter renders as a class: `studio-line-<n>` (and
// `studio-plain` for a paragraph whose rendered text equals its source, which the preview may
// let the author edit in place). Only blocks from the page file itself are marked, not blocks
// from includes. Used for the editor's preview only, never in fidelity tests.

export const LINE_ROLE_PREFIX = 'studio-line-'
export const PLAIN_ROLE = 'studio-plain'

/** Inline markup in a paragraph's source: then in-place editing would lose information. */
const INLINE_MARKUP = /[*_`#^~+\\<>{}\[\]]|:[a-z]+:|link:|https?:|xref:|image:|footnote:|kbd:|btn:|menu:|pass:|\(\(/i

export const sourcemapExtension = {
  register (registry: any, { file }: { file: VirtualFile }) {
    const pagePath = file.src.abspath ?? file.path
    registry.treeProcessor(function (this: any) {
      this.process(function (doc: any) {
        for (const block of doc.findBy()) {
          if (block === doc) continue
          const loc = block.getSourceLocation?.()
          const lineno = loc?.getLineNumber?.()
          if (!lineno) continue
          const from = loc.getPath?.() ?? loc.getFile?.()
          if (pagePath && from && !String(pagePath).endsWith(String(from)) && from !== file.path && from !== '<stdin>') continue
          block.addRole(`${LINE_ROLE_PREFIX}${lineno}`)
          if (block.getContext() === 'paragraph' && !block.getTitle?.()) {
            const lines: string[] = block.lines ?? []
            if (lines.length && !lines.some((l: string) => INLINE_MARKUP.test(l))) block.addRole(PLAIN_ROLE)
          }
        }
        return doc
      })
    })
  },
}
