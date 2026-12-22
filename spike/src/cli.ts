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

// Usage:
//   tsx src/cli.ts nav    <playbook> [-a name=value ...]
//   tsx src/cli.ts render <playbook> <page-spec> [-a name=value ...]
import { openProject, navigationModel } from './project.ts'
import { renderPage } from './render.ts'
import { captureLogs, drain } from './log.ts'

const [cmd, playbookPath, ...rest] = process.argv.slice(2)
const attributes: string[] = []
const positional: string[] = []
for (let i = 0; i < rest.length; i++) {
  if (rest[i] === '-a') attributes.push(rest[++i])
  else positional.push(rest[i])
}
if (!cmd || !playbookPath) {
  console.error('usage: cli.ts nav|render <playbook> [page-spec] [-a name=value]')
  process.exit(2)
}

captureLogs()
const project = await openProject(playbookPath, { attributes })
const openProblems = drain()

if (cmd === 'nav') {
  console.log(JSON.stringify({ timings: project.timings, problems: openProblems, navigation: navigationModel(project) }, null, 2))
} else if (cmd === 'render') {
  const spec = positional[0]
  if (!spec) throw new Error('render needs a page spec, e.g. docs::index.adoc')
  const out = renderPage(project, spec)
  console.log(JSON.stringify({ timings: project.timings, title: out.title, ms: out.ms, problems: out.problems }, null, 2))
  console.log(out.html)
} else {
  throw new Error(`unknown command ${cmd}`)
}
