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

// Collects the licence texts of everything the installers contain in ../THIRD-PARTY-NOTICES.txt:
// `npm run licenses`. `npm run dist` runs it too, so an installer always carries current notices.
// Electron and Chromium are not listed: electron-builder ships their own licence files.
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const app = join(import.meta.dirname, '..')
const read = (...path) => readFileSync(join(app, ...path), 'utf8').replace(/\r\n/g, '\n').trim()
const lock = JSON.parse(read('package-lock.json')).packages

// devDependencies that only build or test the application. All others are bundled into out/, so a
// new library is included unless it is listed here.
const TOOLS = new Set(['@types/node', '@types/react', '@types/react-dom', '@vitejs/plugin-react',
  'electron', 'electron-builder', 'electron-vite', 'typescript', 'vite', 'vitest'])

/** Finds a dependency the way Node.js does: next to the package first, then further up. */
function locate (from, name) {
  for (let base = from; ; base = base.slice(0, Math.max(0, base.lastIndexOf('/node_modules/')))) {
    const path = `${base ? `${base}/` : ''}node_modules/${name}`
    if (lock[path]) return path
    if (!base) return undefined
  }
}

const shipped = new Set()
function collect (path) {
  if (!path || shipped.has(path)) return
  shipped.add(path)
  const { dependencies, optionalDependencies, peerDependencies } = lock[path]
  for (const name of Object.keys({ ...dependencies, ...optionalDependencies, ...peerDependencies })) {
    if (!name.startsWith('@types/')) collect(locate(path, name))
  }
}
const root = lock['']
for (const name of Object.keys(root.dependencies)) collect(locate('', name))
for (const name of Object.keys(root.devDependencies)) if (!TOOLS.has(name)) collect(locate('', name))

const packages = [...shipped].map((path) => {
  const name = path.replace(/^.*node_modules\//, '')
  if (!existsSync(join(app, path))) throw new Error(`${path} is not installed, run npm ci first`)
  const { version, license, licenses, author } = JSON.parse(read(path, 'package.json'))
  const texts = readdirSync(join(app, path), { withFileTypes: true })
    .filter((e) => e.isFile() && /^(licen[cs]e|copying|notice|copyright|unlicense|third-?party-?notices)/i.test(e.name))
    .map((e) => e.name)
    .sort()
    .map((file) => read(path, file))
  const licence = license?.type ?? license ?? licenses?.map((l) => l.type).join(' OR ') ?? 'unknown'
  return { name, version, licence, texts, author: author?.name ?? author, url: `https://www.npmjs.com/package/${name}` }
})

// Software inside other packages, which do not carry its licence text. Versions: viz-global.js
// names Viz.js, whose changelog names Graphviz. Check them when @plantuml/core is updated.
const VIZ = '3.24.0'
if (!read('node_modules/@plantuml/core/viz-global.js').slice(0, 200).includes(`Viz.js ${VIZ}`)) {
  throw new Error(`@plantuml/core no longer contains Viz.js ${VIZ}: update the versions in ${import.meta.filename}`)
}
const embedded = (name, version, licence, url, file) => packages.push({ name, version, licence, url, texts: [read(file)] })
embedded('Viz.js', `${VIZ}, in @plantuml/core`, 'MIT', 'https://github.com/mdaines/viz-js', 'licenses/viz-js.txt')
embedded('Graphviz', '14.1.1, in Viz.js', 'EPL-1.0', 'https://gitlab.com/graphviz/graphviz', 'licenses/graphviz.txt')
embedded('Expat', 'in Viz.js', 'MIT', 'https://github.com/libexpat/libexpat', 'licenses/expat.txt')
embedded('fflate', '0.8.2, in @plantuml/core', 'MIT', 'https://github.com/101arrowz/fflate', 'node_modules/@plantuml/core/vendor/fflate-LICENSE.txt')
embedded('Twemoji graphics', 'in @plantuml/core, (c) Twitter, Inc and other contributors, converted to JavaScript', 'CC-BY-4.0', 'https://github.com/twitter/twemoji', 'licenses/twemoji.txt')
embedded('Open Iconic', 'in @plantuml/core', 'MIT', 'https://github.com/iconic/open-iconic', 'licenses/open-iconic.txt')
embedded('PlantUML themes', 'in @plantuml/core', 'MIT', 'https://github.com/bschwarz/puml-themes', 'licenses/puml-themes.txt')
embedded('C4-PlantUML', 'bundled PlantUML library', 'MIT', 'https://github.com/plantuml-stdlib/C4-PlantUML', 'licenses/c4-plantuml.txt')

packages.sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0))

// Some packages name their licence but leave its text out.
const MIT = read('licenses/viz-js.txt').match(/Permission is hereby granted[\s\S]*/)[0]
const APACHE = read('..', 'LICENSE')
for (const item of packages.filter(({ texts }) => !texts.length)) {
  if (item.licence === 'MPL-2.0') item.texts = [read('licenses/MPL-2.0.txt')]
  else if (item.licence === 'Apache-2.0') item.texts = [APACHE]
  else if (item.licence === 'MIT') item.texts = [`Copyright (c) ${item.author?.replace(/\s*[<(].*/, '') || `the ${item.name} authors`}\n\n${MIT}`]
  else throw new Error(`${item.name} ${item.version} (${item.licence}) has no licence text`)
}

const byText = new Map()
for (const { name, version, texts } of packages) {
  for (const text of new Set(texts)) byText.set(text, [...(byText.get(text) ?? []), `${name} ${version}`])
}

const line = '='.repeat(80)
writeFileSync(
  join(app, '..', 'THIRD-PARTY-NOTICES.txt'),
  [
    'Antora Studio contains the following third-party software, unmodified unless noted. The source',
    'code of each package is available at the address next to it. The licence texts follow below.',
    'The licences of Electron and Chromium are in LICENSE.electron.txt and LICENSES.chromium.html,',
    'which are installed with the application.',
    '',
    ...packages.map(({ name, version, licence, url }) => `${name} ${version} (${licence}) ${url}`),
    ...[...byText].flatMap(([text, names]) => ['', line, [...new Set(names)].join(', '), line, '', text]),
    '',
  ].join('\n')
)
console.log(`THIRD-PARTY-NOTICES.txt: ${packages.length} packages, ${byText.size} texts`)
