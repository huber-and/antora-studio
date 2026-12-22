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

// Golden comparison (quality scenarios F1–F3): run Antora's real site generator up to
// navigationBuilt, then compare its navigation and converted pages with what the spike produces.
// Usage: tsx src/golden.ts <playbook> [-a name=value ...]
import { fileURLToPath } from 'node:url'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import generateSite from '@antora/site-generator'
import { openProject, navigationModel, type NavNode, decodeEntities } from './project.ts'
import { renderPage } from './render.ts'
import { captureLogs, drain } from './log.ts'

const [playbookPath, ...rest] = process.argv.slice(2)
const attributes: string[] = []
// -x <regex>: markup a generator extension adds after conversion (ADR-7: generator extensions are not
// run), stripped from Antora's HTML before comparing; capture group 1 is kept.
const strip: RegExp[] = []
for (let i = 0; i < rest.length; i++) {
  if (rest[i] === '-a') attributes.push(rest[++i])
  else if (rest[i] === '-x') strip.push(new RegExp(rest[++i], 'g'))
}
if (!playbookPath) throw new Error('usage: golden.ts <playbook> [-a name=value]')

// 1. Antora's own pipeline, with the capture extension.
const ext = fileURLToPath(new URL('./golden-ext.cjs', import.meta.url))
// generateSite configures Antora's logger from the playbook, so its messages go to a JSON log file.
const logFile = join(mkdtempSync(join(tmpdir(), 'antora-golden-')), 'antora.log')
const args = ['--playbook', playbookPath, '--extension', ext, '--log-format', 'json', '--log-file', logFile]
for (const a of attributes) args.push('--attribute', a)
let s = performance.now()
await generateSite(args, process.env)
const antoraMs = Math.round(performance.now() - s)
const golden = (globalThis as any).__antoraGolden as {
  pages: Map<string, string>
  navigation: Array<{ component: string; version: string; tree: NavItem[] }>
}
if (!golden) throw new Error('capture extension did not run')
// Antora's JSON log writes the level as a label ("warn"), not pino's number.
const antoraProblems = readFileSync(logFile, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l))
  .filter((r) => ['warn', 'error', 'fatal'].includes(r.level))
  .map((r) => ({ level: r.level as string, msg: r.msg as string }))

// 2. The spike's pipeline.
captureLogs()
s = performance.now()
const project = await openProject(playbookPath, { attributes })
const openMs = Math.round(performance.now() - s)
const openProblems = drain()

// 3. Navigation.
const ours = navigationModel(project)
let navDiffs = 0
for (const g of golden.navigation) {
  const o = ours.find((x) => x.component === g.component && x.version === g.version)
  const a = JSON.stringify(simplify(g.tree))
  const b = JSON.stringify(o?.tree ?? null)
  if (a !== b) {
    navDiffs++
    console.log(`NAV DIFF ${g.version}@${g.component}\n  antora: ${a.slice(0, 400)}\n  spike:  ${b.slice(0, 400)}`)
  }
}

// 4. Every page.
let pageDiffs = 0
let renderTotal = 0
let renderMax = 0
const ourProblems: string[] = openProblems.map((p) => `${p.level} ${p.msg}`)
let strippedDiffs = 0
for (const [id, rawHtml] of golden.pages) {
  const html = strip.reduce((h, rx) => h.replace(rx, '$1'), rawHtml)
  if (html !== rawHtml) strippedDiffs++
  const out = renderPage(project, id)
  renderTotal += out.ms
  renderMax = Math.max(renderMax, out.ms)
  for (const p of out.problems.filter((p) => ['warn', 'error', 'fatal'].includes(p.level))) ourProblems.push(`${p.level} ${p.msg} (${p.file ?? id}${p.line ? ':' + p.line : ''})`)
  if (out.html !== html) {
    pageDiffs++
    const i = firstDiff(out.html, html)
    console.log(`PAGE DIFF ${id} at ${i}\n  antora: ${JSON.stringify(html.slice(i - 60, i + 120))}\n  spike:  ${JSON.stringify(out.html.slice(i - 60, i + 120))}`)
  }
}

const antoraMsgs = antoraProblems.map((p) => `${p.level} ${p.msg}`).sort()
const ourMsgs = ourProblems.map((p) => p.replace(/ \(.*\)$/, '')).sort()

console.log(
  JSON.stringify(
    {
      playbook: playbookPath,
      componentVersions: golden.navigation.length,
      pages: golden.pages.size,
      navDiffs,
      pageDiffs,
      pagesChangedByGeneratorExtensions: strippedDiffs,
      antoraUntilNavigationMs: antoraMs,
      spikeOpenMs: openMs,
      spikeOpenTimings: project.timings,
      spikeRenderAvgMs: Math.round(renderTotal / Math.max(1, golden.pages.size)),
      spikeRenderMaxMs: renderMax,
      problems: { antora: antoraMsgs.length, spike: ourMsgs.length, same: JSON.stringify(antoraMsgs) === JSON.stringify(ourMsgs) },
    },
    null,
    2
  )
)
const count = (xs: string[]) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())
const a = count(antoraMsgs)
const b = count(ourMsgs)
for (const k of new Set([...a.keys(), ...b.keys()])) {
  if (a.get(k) !== b.get(k)) console.log(`PROBLEM DIFF antora=${a.get(k) ?? 0} spike=${b.get(k) ?? 0}: ${k}`)
}
process.exitCode = navDiffs || pageDiffs ? 1 : 0

function simplify (items: NavItem[]): NavNode[] {
  return items.map((it) => {
    const node: NavNode = {}
    if (it.content) node.title = decodeEntities(it.content)
    if (it.url) node.url = it.url
    if (it.urlType) node.type = it.urlType
    if (it.items?.length) node.items = simplify(it.items)
    return node
  })
}

function firstDiff (a: string, b: string): number {
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return i
}
