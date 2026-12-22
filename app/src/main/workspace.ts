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

import { readFile, rename, writeFile, unlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import type { SourceFile } from '../shared/api'
import { filesByPath, loadPageHeader, rebuildNavigation, type Project } from './project'
import { insideProject, worktreeRoots } from './site-protocol'

// Editing support in the main process (milestone 2): reading and saving source files, unsaved
// drafts for the preview, and keeping the catalog in step with the disk. Only files inside the
// project's worktrees are ever written (chapter 8).

const BOM = '﻿'

type Format = { crlf: boolean; bom: boolean }

export type Change = { kind: 'content'; path: string; navChanged: boolean } | { kind: 'structure' }

export class Workspace {
  readonly drafts = new Map<string, string>()
  private byPath: Map<string, VirtualFile>
  private formats = new Map<string, Format>()
  /** Hashes of what we wrote ourselves, so the watcher can ignore the echo. */
  private ownWrites = new Map<string, string>()
  private watcher: FSWatcher | null = null

  constructor (readonly project: Project) {
    this.byPath = filesByPath(project)
  }

  fileAt (path: string): VirtualFile | undefined {
    return this.byPath.get(path)
  }

  async read (path: string): Promise<SourceFile> {
    const real = await insideProject(this.project, path)
    if (!real) throw new Error(`Not a file inside the project: ${path}`)
    let text = await readFile(real, 'utf8')
    const format = { bom: text.startsWith(BOM), crlf: text.includes('\r\n') }
    this.formats.set(path, format)
    if (format.bom) text = text.slice(1)
    const file = this.byPath.get(path)
    return {
      path,
      contents: text.replace(/\r\n/g, '\n'),
      kind: kindOf(file),
      url: file?.src.family === 'page' ? file.pub?.url : undefined,
      label: file ? `${file.src.component}:${file.src.module}:${file.src.relative}` : basename(path),
    }
  }

  /**
   * Writes atomically (temporary file in the same directory, then rename), restoring the file's
   * line endings and BOM, then updates the catalog. Returns what changed.
   */
  async save (path: string, contents: string): Promise<Change> {
    const real = await insideProject(this.project, path)
    if (!real) throw new Error(`Refusing to write outside the project: ${path}`)
    const format = this.formats.get(path) ?? { crlf: false, bom: false }
    let text = format.crlf ? contents.replace(/\r?\n/g, '\r\n') : contents
    if (format.bom) text = BOM + text
    const data = Buffer.from(text, 'utf8')
    const tmp = join(dirname(real), `.${basename(real)}.antora-studio-${process.pid}.tmp`)
    try {
      await writeFile(tmp, data)
      await rename(tmp, real)
    } catch (err) {
      await unlink(tmp).catch(() => undefined)
      throw err
    }
    this.ownWrites.set(path, hash(data))
    this.drafts.delete(path)
    return this.applyToCatalog(path, data)
  }

  /** Puts new file contents into the catalog and refreshes what depends on them. */
  applyToCatalog (path: string, data: Buffer): Change {
    const file = this.byPath.get(path)
    if (!file) return { kind: 'structure' }
    file.contents = data
    let navChanged = file.src.family === 'nav'
    if (file.src.family === 'page' && file.mediaType === 'text/asciidoc') {
      const before = file.asciidoc?.navtitle
      const after = loadPageHeader(this.project.catalog, this.project.siteAsciiDocConfig, file).navtitle
      navChanged ||= before !== after
    }
    if (navChanged) rebuildNavigation(this.project)
    return { kind: 'content', path, navChanged }
  }

  /**
   * Watches the content source worktrees and the playbook. Content changes of known files update
   * the catalog in place; anything structural (antora.yml, the playbook, files added or removed)
   * asks for a full reload.
   */
  watch (onChange: (change: Change) => void): void {
    const roots = worktreeRoots(this.project)
    const playbook = this.project.playbook.file
    this.watcher = chokidar.watch([...roots, playbook], {
      ignoreInitial: true,
      ignored: (p: string) => /(^|[/\\])(\.git|node_modules|target|build|\.cache)([/\\]|$)/.test(p) || /\.antora-studio-\d+\.tmp$/.test(p),
      awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 },
    })
    let structuralTimer: NodeJS.Timeout | null = null
    const structural = () => {
      if (structuralTimer) clearTimeout(structuralTimer)
      structuralTimer = setTimeout(() => onChange({ kind: 'structure' }), 300)
    }
    this.watcher.on('change', async (path) => {
      if (path === playbook || basename(path) === 'antora.yml') return structural()
      if (!this.byPath.has(path)) return
      const data = await readFile(path).catch(() => null)
      if (!data) return
      if (this.ownWrites.get(path) === hash(data)) return
      onChange(this.applyToCatalog(path, data))
    })
    const addOrRemove = (path: string) => {
      if (/[/\\]modules[/\\]/.test(path) || basename(path) === 'antora.yml') structural()
    }
    this.watcher.on('add', addOrRemove)
    this.watcher.on('unlink', addOrRemove)
  }

  async close (): Promise<void> {
    await this.watcher?.close()
    this.watcher = null
  }
}

function kindOf (file: VirtualFile | undefined): SourceFile['kind'] {
  switch (file?.src.family) {
    case 'page':
      return 'page'
    case 'nav':
      return 'nav'
    case 'partial':
      return 'partial'
    case 'example':
      return 'example'
    default:
      return 'other'
  }
}

function hash (data: Buffer): string {
  return createHash('sha1').update(data).digest('hex')
}
