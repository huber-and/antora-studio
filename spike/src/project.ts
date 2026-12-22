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

import buildPlaybook from '@antora/playbook-builder'
import aggregateContent from '@antora/content-aggregator'
import classifyContent from '@antora/content-classifier'
import buildNavigation from '@antora/navigation-builder'
import loadAsciiDoc from '@antora/asciidoc-loader'

/**
 * An opened Antora project: Antora's own models, held in memory. Nothing is written to disk.
 * Mirrors @antora/site-generator's generateSite() up to navigationBuilt (ADR-3), minus UI loading,
 * full document conversion, page composition and publishing.
 */
export type Project = {
  playbook: Playbook
  siteAsciiDocConfig: AsciiDocConfig
  catalog: ContentCatalog
  navigation: NavigationCatalog
  timings: Record<string, number>
}

export type OpenOptions = {
  /** Extra `-a name=value` attributes, applied like the antora CLI's --attribute. */
  attributes?: string[]
}

export async function openProject (playbookPath: string, opts: OpenOptions = {}): Promise<Project> {
  const timings: Record<string, number> = {}
  const t = (name: string, start: number) => (timings[name] = Math.round(performance.now() - start))

  let s = performance.now()
  const args = ['--playbook', playbookPath]
  for (const a of opts.attributes ?? []) args.push('--attribute', a)
  const playbook = buildPlaybook(args, process.env)
  rejectRemoteSources(playbook)
  const siteAsciiDocConfig = loadAsciiDoc.resolveAsciiDocConfig(playbook)
  t('playbook', s)

  s = performance.now()
  const aggregate = await aggregateContent(playbook)
  t('aggregate', s)

  s = performance.now()
  const catalog = classifyContent(playbook, aggregate, siteAsciiDocConfig)
  t('classify', s)

  s = performance.now()
  loadHeaders(catalog, siteAsciiDocConfig)
  t('headers', s)

  s = performance.now()
  const navigation = buildNavigation(catalog, siteAsciiDocConfig)
  t('navigation', s)

  return { playbook, siteAsciiDocConfig, catalog, navigation, timings }
}

/**
 * The first pass of @antora/document-converter's convertDocuments(), mirrored (ADR-8): load every
 * publishable page header-only, store its metadata, register page aliases. This is what gives
 * nav items without link text their titles.
 */
function loadHeaders (catalog: ContentCatalog, siteAsciiDocConfig: AsciiDocConfig): void {
  const headerOverrides = { extensions: [], headerOnly: true }
  const configs = new Map<string, AsciiDocConfig>()
  for (const { name, versions } of catalog.getComponents()) {
    for (const cv of versions) {
      configs.set(`${cv.version}@${name}`, Object.assign({}, cv.asciidoc ?? siteAsciiDocConfig, headerOverrides))
    }
  }
  const fallback = Object.assign({}, siteAsciiDocConfig, headerOverrides)
  for (const page of catalog.getPages((p) => p.out && p.mediaType === 'text/asciidoc')) {
    const config = configs.get(`${page.src.version}@${page.src.component}`) ?? fallback
    const asciidoc = (page.asciidoc = loadAsciiDoc.extractAsciiDocMetadata(loadAsciiDoc(page, catalog, config)))
    Object.defineProperty(page, 'title', {
      configurable: true,
      get () {
        return this.asciidoc.doctitle
      },
    })
    const aliases = asciidoc.attributes['page-aliases']
    if (aliases) {
      for (const spec of aliases.split(',')) if (spec.trim()) catalog.registerPageAlias(spec.trim(), page)
    }
  }
}

/** Remote sources are out of scope for the first version (R8, ADR-2). */
function rejectRemoteSources (playbook: Playbook): void {
  const remote = playbook.content.sources.filter((src) => /^(https?|git|ssh):|^[^/.~][^:]*@[^:]+:/.test(src.url))
  if (remote.length) {
    throw new Error(`Remote content sources are not supported yet: ${remote.map((r) => r.url).join(', ')}`)
  }
}

/** Serialisable navigation per component version, as the UI would receive it. */
export function navigationModel (project: Project) {
  return project.catalog.getComponents().flatMap(({ name, title, versions }) =>
    versions.map((cv) => ({
      component: name,
      title,
      version: cv.version,
      tree: simplify(project.navigation.getNavigation(name, cv.version) ?? []),
    }))
  )
}

export type NavNode = { title?: string; url?: string; type?: string; items?: NavNode[] }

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

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"' }

/** One pass, so `&amp;lt;` becomes the text `&lt;` and is not decoded a second time. */
export function decodeEntities (s: string): string {
  return s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot));/gi, (all, dec, hex, name) =>
    name ? NAMED[name] ?? all : String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16))
  )
}
