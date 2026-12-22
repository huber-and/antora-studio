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

import { readFileSync, realpathSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'

// Antora Studio's own PlantUML extension (ADR-9). Asciidoctor converts synchronously, PlantUML in the
// browser renders asynchronously, so the extension only emits a placeholder carrying the diagram
// source. The preview frame renders it with @plantuml/core.

/** C4-PlantUML included by URL never reaches PlantUML JS's file loader; the stdlib form does. */
const C4_URL_INCLUDE = /^(\s*!include(?:_once)?\s+)https:\/\/raw\.githubusercontent\.com\/plantuml-stdlib\/C4-PlantUML\/[^/\s]+\/(C4(?:_\w+)?)\.puml\s*$/gm

export function rewriteIncludes (source: string): string {
  return source.replace(C4_URL_INCLUDE, '$1<C4/$2>')
}

type Context = { file: VirtualFile; contentCatalog?: ContentCatalog }

export type IncludeContext = { component: string; version: string; module: string; dir?: string }

function placeholder (source: string, attrs: Record<string, any>, ctx: IncludeContext): string {
  const data = Buffer.from(rewriteIncludes(source)).toString('base64')
  const context = Buffer.from(JSON.stringify(ctx)).toString('base64')
  const id = attrs.id ? ` id="${escapeAttr(String(attrs.id))}"` : ''
  const role = attrs.role ? ` ${escapeAttr(String(attrs.role))}` : ''
  const title = attrs.title ? `\n<div class="title">${attrs.title}</div>` : ''
  return (
    `<div${id} class="imageblock studio-plantuml${role}" data-source="${data}" data-context="${context}">` +
    `\n<div class="content"><span class="studio-plantuml-pending">PlantUML diagram</span></div>${title}\n</div>`
  )
}

function escapeAttr (s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

function includeContext (file: VirtualFile): IncludeContext {
  const { component, version, module, abspath } = file.src
  return { component, version, module, dir: abspath ? dirname(abspath) : undefined }
}

/** Shaped like a scoped Asciidoctor extension as Antora's resolveAsciiDocConfig produces them. */
export const plantumlExtension = {
  register (registry: any, { file, contentCatalog }: Context) {
    const ctx = includeContext(file)
    // Antora's per-document registry takes block processors directly (no groups), like
    // asciidoctor-kroki does it there. Registered later, ours replaces kroki's `plantuml`.
    registry.block('plantuml', function (this: any) {
      this.onContext(['listing', 'literal', 'open'])
      this.positionalAttributes(['target', 'format'])
      this.process(function (this: any, parent: any, reader: any, attrs: Record<string, any>) {
        return this.createBlock(parent, 'pass', placeholder(reader.$read(), attrs, ctx), {})
      })
    })
    registry.blockMacro('plantuml', function (this: any) {
      this.positionalAttributes(['format'])
      this.process(function (this: any, parent: any, target: string, attrs: Record<string, any>) {
        const source = readMacroTarget(target, file, contentCatalog)
        if (source == null) {
          parent.getDocument().getLogger().warn(`plantuml: target not found: ${target}`)
          return this.createBlock(parent, 'paragraph', `Diagram not found: plantuml::${target}[]`, {})
        }
        return this.createBlock(parent, 'pass', placeholder(source, attrs, ctx), {})
      })
    })
  },
}

/**
 * `plantuml::example$x.puml[]` (Antora resource ID) or a path relative to the page's file. A path
 * must stay inside the worktree of the page's content source, symlinks resolved.
 */
function readMacroTarget (target: string, file: VirtualFile, catalog?: ContentCatalog): string | undefined {
  if (catalog && target.includes('$')) {
    const resource = catalog.resolveResource(target, file.src, 'example', ['example', 'partial', 'attachment', 'image'])
    return resource?.contents.toString()
  }
  const worktree = (file.src as any).origin?.worktree
  if (file.src.abspath && typeof worktree === 'string') {
    try {
      const real = realpathSync(resolve(dirname(file.src.abspath), target))
      if (!real.startsWith(realpathSync(worktree) + sep)) return undefined
      return readFileSync(real, 'utf8')
    } catch {
      return undefined
    }
  }
  return undefined
}
