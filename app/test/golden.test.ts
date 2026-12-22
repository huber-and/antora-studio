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

// Golden test (quality scenarios F1–F3): Antora's own site generator, stopped at navigationBuilt,
// against Antora Studio's project and render modules, on this repository's architecture docs.
// More projects: GOLDEN_PLAYBOOKS=/abs/a.yml:/abs/b.yml npm test
import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import generateSite from '@antora/site-generator'
import { openProject, simplify } from '../src/main/project'
import { renderFile } from '../src/main/render'
import { captureLogs, drain } from '../src/main/log'

const OWN = resolve(__dirname, '../../architecture-docs/local-playbook.yml')
const playbooks = [OWN, ...(process.env.GOLDEN_PLAYBOOKS?.split(':').filter(Boolean) ?? [])]
// Markup that generator extensions add after conversion; they are not run by design (ADR-7).
const STRIP = [/<span class="jira">([^<]+)<\/span>/g]

type Golden = { pages: Map<string, string>; navigation: Array<{ component: string; version: string; tree: NavItem[] }> }

async function antora (playbook: string): Promise<{ golden: Golden; warnings: string[] }> {
  const ext = resolve(__dirname, 'golden-ext.cjs')
  const logFile = join(mkdtempSync(join(tmpdir(), 'antora-golden-')), 'antora.log')
  const cwd = process.cwd()
  process.chdir(resolve(playbook, '..')) // some playbooks resolve ui.bundle.url against the cwd
  try {
    await generateSite(
      ['--playbook', playbook, '--extension', ext, '--log-format', 'json', '--log-file', logFile, '--attribute', 'kroki-fetch-diagram!'],
      process.env
    )
  } finally {
    process.chdir(cwd)
  }
  const golden = (globalThis as any).__antoraGolden as Golden
  const warnings = readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    .filter((r) => ['warn', 'error', 'fatal'].includes(r.level)).map((r) => `${r.level} ${r.msg}`).sort()
  return { golden, warnings }
}

describe.each(playbooks)('golden %s', (playbook) => {
  it('navigation, pages and warnings match Antora', async () => {
    const { golden, warnings } = await antora(playbook)
    captureLogs()
    // Without the local PlantUML extension: Antora renders PlantUML through its own extensions.
    const project = await openProject(playbook, { attributes: ['kroki-fetch-diagram!'], localPlantUml: false })
    const ours: string[] = drain().filter((p) => p.level !== 'info').map((p) => `${p.level} ${p.msg}`)

    for (const g of golden.navigation) {
      expect(simplify(project.navigation.getNavigation(g.component, g.version) ?? []), `${g.version}@${g.component}`)
        .toEqual(simplify(g.tree))
    }
    let diffs = 0
    for (const [id, raw] of golden.pages) {
      const html = STRIP.reduce((h, rx) => h.replace(rx, '$1'), raw)
      const page = project.catalog.resolvePage(id)!
      const out = renderFile(project, page)
      ours.push(...out.problems.filter((p) => p.level !== 'info').map((p) => `${p.level} ${p.msg}`))
      if (out.html !== html) diffs++
    }
    expect(diffs).toBe(0)
    expect(ours.sort()).toEqual(warnings)
  })
})
