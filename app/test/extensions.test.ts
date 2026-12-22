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

// Fallback extensions (ADR-7): a playbook names asciidoctor-kroki, the repository has no
// node_modules. Antora's resolution finds the copy bundled with the app; the model reports it.
import { afterAll, describe, expect, it } from 'vitest'
import { cpSync, mkdtempSync, realpathSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openProject, projectModel } from '../src/main/project'
import { renderFile } from '../src/main/render'

const root = realpathSync(mkdtempSync(join(tmpdir(), 'antora-studio-ext-')))
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('bundled extensions', () => {
  it('uses the bundled asciidoctor-kroki when the repository has none', async () => {
    cpSync(resolve(__dirname, '../../architecture-docs'), join(root, 'architecture-docs'), { recursive: true, filter: (p) => !/node_modules|target/.test(p) })
    execFileSync('git', ['init', '-q'], { cwd: root })
    const playbook = join(root, 'architecture-docs', 'local-playbook.yml')
    writeFileSync(playbook, readFileSync(playbook, 'utf8').replace('asciidoc:\n  attributes:', 'asciidoc:\n  extensions:\n    - asciidoctor-kroki\n  attributes:'))
    const page = join(root, 'architecture-docs/src/main/docs/modules/ROOT/pages/12_glossary.adoc')
    writeFileSync(page, readFileSync(page, 'utf8') + '\n[graphviz]\n----\ndigraph { a -> b }\n----\n')
    const project = await openProject(playbook, { localPlantUml: false })
    expect(projectModel(project, playbook, []).bundledExtensions).toEqual(['asciidoctor-kroki 0.19.0'])
    const html = renderFile(project, project.catalog.resolvePage('docs::12_glossary.adoc')!).html
    expect(html).toMatch(/kroki\.io\/graphviz\/svg\//)
  })
})
