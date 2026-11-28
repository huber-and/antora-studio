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
