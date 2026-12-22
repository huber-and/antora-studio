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

// Editing in the main process (quality scenarios S1, S2, W2, W3), always on a scratch copy of this
// repository's architecture docs: the tests never write into a real working tree.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openProject, type Project } from '../src/main/project'
import { Workspace, type Change } from '../src/main/workspace'

const SOURCE = resolve(__dirname, '../../architecture-docs')
let root: string
let project: Project
let ws: Workspace
let pages: string

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'antora-studio-ws-')))
  cpSync(SOURCE, join(root, 'architecture-docs'), { recursive: true, filter: (p) => !/node_modules|target/.test(p) })
  execFileSync('git', ['init', '-q'], { cwd: root })
  project = await openProject(join(root, 'architecture-docs', 'local-playbook.yml'))
  ws = new Workspace(project)
  pages = join(root, 'architecture-docs/src/main/docs/modules/ROOT/pages')
})

afterEach(async () => {
  await ws.close()
  rmSync(root, { recursive: true, force: true })
})

describe('Workspace', () => {
  it('reads from the scratch copy, not from the real repository', () => {
    expect(project.catalog.getPages()[0].src.abspath!.startsWith(root)).toBe(true)
  })

  it('S1: opening and reading changes nothing on disk', async () => {
    const before = readFileSync(join(pages, '12_glossary.adoc'))
    await ws.read(join(pages, '12_glossary.adoc'))
    expect(readFileSync(join(pages, '12_glossary.adoc')).equals(before)).toBe(true)
    expect(readdirSync(join(root, 'architecture-docs')).includes('target')).toBe(false)
  })

  it('S2: saves exactly the file, keeps CRLF and BOM, leaves no temporary file', async () => {
    const path = join(pages, '12_glossary.adoc')
    writeFileSync(path, '﻿= Glossary\r\n\r\nOld.\r\n')
    const src = await ws.read(path)
    expect(src.contents).toBe('= Glossary\n\nOld.\n')
    await ws.save(path, src.contents.replace('Old.', 'New.'))
    expect(readFileSync(path, 'utf8')).toBe('﻿= Glossary\r\n\r\nNew.\r\n')
    expect(readdirSync(pages).filter((f) => f.includes('.tmp'))).toEqual([])
  })

  it('refuses to write outside the project', async () => {
    await expect(ws.save(join(root, '..', 'elsewhere.adoc'), 'x')).rejects.toThrow(/outside the project/)
  })

  it('a changed page title updates the catalog and the navigation', async () => {
    const path = join(pages, '12_glossary.adoc')
    const src = await ws.read(path)
    const change = await ws.save(path, src.contents.replace('= 12. Glossary', '= 12. Terms'))
    expect(change).toMatchObject({ kind: 'content', navChanged: true })
    const titles = JSON.stringify(project.navigation.getNavigation('docs', 'main'))
    expect(titles).toContain('12. Terms')
  })

  it('W2: the watcher applies external edits and ignores its own writes', async () => {
    const changes: Change[] = []
    ws.watch((c) => changes.push(c))
    await new Promise((r) => setTimeout(r, 300))
    const path = join(pages, '11_technical_risks.adoc')
    const src = await ws.read(path)
    await ws.save(path, src.contents + '\nOwn write.\n')
    await new Promise((r) => setTimeout(r, 800))
    expect(changes).toEqual([])
    writeFileSync(path, src.contents + '\nExternal write.\n')
    await new Promise((r) => setTimeout(r, 1000))
    expect(changes).toEqual([{ kind: 'content', path, navChanged: false }])
    expect(ws.fileAt(path)!.contents.toString()).toContain('External write.')
  })
})
