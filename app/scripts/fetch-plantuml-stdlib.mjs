// Fetches the PlantUML standard library bundles Antora Studio ships (ADR-9) into
// resources/plantuml-stdlib/, so diagrams that include them render offline. Run before packaging.
// The bundles are MIT licensed (C4-PlantUML); the notice is written next to them.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const BASE = 'https://plantuml.github.io/plantuml/js-plantuml/'
const BUNDLES = ['c4.min.js']
const out = join(import.meta.dirname, '..', 'resources', 'plantuml-stdlib')

await mkdir(out, { recursive: true })
for (const name of BUNDLES) {
  const res = await fetch(BASE + name)
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`)
  const data = Buffer.from(await res.arrayBuffer())
  await writeFile(join(out, name), data)
  console.log(`${name}: ${data.length} bytes`)
}
await writeFile(
  join(out, 'NOTICE.txt'),
  'C4-PlantUML, https://github.com/plantuml-stdlib/C4-PlantUML, MIT License,\n' +
    '(c) 2018-2020 Ricardo Niepel, 2021-2026 Ricardo Niepel, kirchsth and contributors.\n' +
    `Bundled from ${BASE} as compiled for the PlantUML JavaScript engine.\n`
)
