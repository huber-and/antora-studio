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

// Ways into a project beyond a local playbook: a single antora.yml (ADR-2) and the playbook's
// generator extensions, run on request for the events up to navigationBuilt (ADR-7).
import { afterAll, describe, expect, it } from 'vitest'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { GENERATOR_EVENTS, openProject, projectModel } from '../src/main/project'

const root = realpathSync(mkdtempSync(join(tmpdir(), 'antora-studio-open-')))
afterAll(() => rmSync(root, { recursive: true, force: true }))
const docs = join(root, 'repo', 'architecture-docs')
cpSync(resolve(__dirname, '../../architecture-docs'), docs, { recursive: true, filter: (p) => !/node_modules|target/.test(p) })
execFileSync('git', ['init', '-q', '-b', 'feature-x'], { cwd: join(root, 'repo') })
const descriptor = join(docs, 'src/main/docs/antora.yml')
const cacheDir = join(root, 'data', 'antora-cache')
const files = () => execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: join(root, 'repo') }).toString()

describe('opening an antora.yml', () => {
  it('builds the component through a generated playbook outside the repository', async () => {
    const before = files()
    const project = await openProject(descriptor, { cacheDir })
    const model = projectModel(project, descriptor, [])
    // No version in antora.yml: the checked-out branch becomes the version.
    expect(model.componentVersions.map((c) => `${c.component}@${c.version}`)).toEqual(['docs@feature-x'])
    expect(project.catalog.resolvePage('docs::index.adoc')).toBeTruthy()
    const count = (ns: any[]): number => ns.reduce((n, x) => n + 1 + count(x.items ?? []), 0)
    expect(count(model.componentVersions[0].tree)).toBeGreaterThan(10)
    expect(files()).toBe(before)
    expect(readdirSync(join(root, 'data', 'generated-playbooks'))).toHaveLength(1)
  })

  it('refuses a directory that is not in a Git repository', async () => {
    const loose = join(root, 'loose')
    cpSync(join(docs, 'src/main/docs'), loose, { recursive: true })
    await expect(openProject(join(loose, 'antora.yml'), { cacheDir })).rejects.toThrow(/not inside a Git repository/)
  })
})

describe('generator extensions', () => {
  const ext = join(root, 'repo', 'record-ext.js')
  const log = join(root, 'events.json')
  writeFileSync(ext, `module.exports.register = function () {
    const seen = []
    const save = () => require('node:fs').writeFileSync(${JSON.stringify(log)}, JSON.stringify(seen))
    for (const e of ${JSON.stringify(GENERATOR_EVENTS.filter((e) => e !== 'contextStarted'))}.concat(['documentsConverted', 'beforePublish'])) this.on(e, () => { seen.push(e); save() })
    this.once('contentClassified', ({ contentCatalog }) => {
      contentCatalog.addFile({
        contents: Buffer.from('= Added by an extension\\n\\nGenerated.\\n'),
        src: { component: 'docs', version: 'main', module: 'ROOT', family: 'page', relative: 'generated.adoc' },
      })
    })
  }\n`)
  const playbook = join(docs, 'local-playbook.yml')
  // The scratch copy has no node_modules: the playbook's lunr extension is replaced by the test's.
  writeFileSync(playbook, readFileSync(playbook, 'utf8').replace(/antora:\n  extensions:\n[\s\S]*$/, `antora:\n  extensions:\n    - ${JSON.stringify(ext)}\n`))

  it('are not run by default and are listed as skipped', async () => {
    rmSync(log, { force: true })
    const project = await openProject(playbook, { cacheDir })
    expect(existsSync(log)).toBe(false)
    expect(project.catalog.resolvePage('docs::generated.adoc')).toBeUndefined()
    expect(projectModel(project, playbook, []).skippedGeneratorExtensions).toContain(ext)
  })

  it('run through Antora\'s GeneratorContext for the events up to navigationBuilt when enabled', async () => {
    rmSync(log, { force: true })
    const project = await openProject(playbook, { cacheDir, generatorExtensions: true })
    expect(JSON.parse(readFileSync(log, 'utf8'))).toEqual(['playbookBuilt', 'beforeProcess', 'contentAggregated', 'componentsRegistered', 'contentClassified', 'navigationBuilt', 'contextClosed'])
    expect(project.catalog.resolvePage('docs::generated.adoc')).toBeTruthy()
    const model = projectModel(project, playbook, [])
    expect(model.generatorExtensions).toContain(ext)
    expect(model.skippedGeneratorExtensions).toEqual([])
  })
})
