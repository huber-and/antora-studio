import buildPlaybook from '@antora/playbook-builder'
import aggregateContent from '@antora/content-aggregator'
import classifyContent from '@antora/content-classifier'
import buildNavigation from '@antora/navigation-builder'
import loadAsciiDoc from '@antora/asciidoc-loader'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import type { ComponentVersionModel, NavNode, ProjectModel, Problem } from '../shared/api'
import { plantumlExtension } from './plantuml-extension'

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
  /** Publication URL → file, for everything Antora would publish (pages, images, attachments). */
  filesByUrl: Map<string, VirtualFile>
  timings: Record<string, number>
}

export type OpenOptions = {
  /** Extra `name=value` attributes, applied like the antora CLI's --attribute. */
  attributes?: string[]
  /**
   * Antora's cache directory. Overrides the playbook's runtime.cache_dir, which Antora creates
   * even for local sources: opening a project must not create files in the author's repository.
   */
  cacheDir?: string
  /** Register Antora Studio's local PlantUML extension (ADR-9). Default true. */
  localPlantUml?: boolean
}

export async function openProject (playbookPath: string, opts: OpenOptions = {}): Promise<Project> {
  const timings: Record<string, number> = {}
  const t = (name: string, start: number) => (timings[name] = Math.round(performance.now() - start))

  let s = performance.now()
  // Antora resolves relative paths that do not start with ./ (e.g. a content source `url: ../`)
  // against the working directory, not the playbook. Authors run `antora` from the playbook's
  // directory (npm scripts), so the project is opened as if from there.
  playbookPath = resolve(playbookPath)
  process.chdir(dirname(playbookPath))
  const args = ['--playbook', playbookPath, '--cache-dir', opts.cacheDir ?? join(tmpdir(), 'antora-studio-cache')]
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

  // Registered after the playbook's extensions, so its `plantuml` block wins over asciidoctor-kroki's.
  if (opts.localPlantUml !== false) {
    const add = (config: AsciiDocConfig) => ({ ...config, extensions: [...(config.extensions ?? []), plantumlExtension] })
    Object.assign(siteAsciiDocConfig, add(siteAsciiDocConfig))
    for (const { versions } of catalog.getComponents()) {
      for (const cv of versions) if (cv.asciidoc) cv.asciidoc = add(cv.asciidoc)
    }
  }

  s = performance.now()
  loadHeaders(catalog, siteAsciiDocConfig)
  t('headers', s)

  s = performance.now()
  const navigation = buildNavigation(catalog, siteAsciiDocConfig)
  t('navigation', s)

  const filesByUrl = new Map<string, VirtualFile>()
  for (const file of catalog.getFiles((f) => f.out && f.pub)) filesByUrl.set(file.pub!.url, file)

  return { playbook, siteAsciiDocConfig, catalog, navigation, filesByUrl, timings }
}

/**
 * The first pass of @antora/document-converter's convertDocuments(), mirrored (ADR-8): load every
 * publishable page header-only, store its metadata, register page aliases. This is what gives
 * nav items without link text their titles.
 */
function loadHeaders (catalog: ContentCatalog, siteAsciiDocConfig: AsciiDocConfig): void {
  for (const page of catalog.getPages((p) => p.out && p.mediaType === 'text/asciidoc')) {
    loadPageHeader(catalog, siteAsciiDocConfig, page)
  }
}

/** Header-only load of one page: title, navigation title, attributes, page aliases (ADR-8). */
export function loadPageHeader (catalog: ContentCatalog, siteAsciiDocConfig: AsciiDocConfig, page: VirtualFile): PageAsciiDoc {
  const cv = catalog.getComponentVersion(page.src.component, page.src.version)
  const config = Object.assign({}, cv?.asciidoc ?? siteAsciiDocConfig, { extensions: [], headerOnly: true })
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
  return asciidoc
}

/** Rebuilds the navigation after a page title or a nav file changed. */
export function rebuildNavigation (project: Project): void {
  project.navigation = buildNavigation(project.catalog, project.siteAsciiDocConfig)
}

/** Catalog files by absolute path in the worktree: what the editor and the watcher address. */
export function filesByPath (project: Project): Map<string, VirtualFile> {
  const map = new Map<string, VirtualFile>()
  for (const f of project.catalog.getFiles()) if (f.src.abspath) map.set(f.src.abspath, f)
  return map
}

/** Remote sources are out of scope for the first version (R8, ADR-2). */
function rejectRemoteSources (playbook: Playbook): void {
  const remote = playbook.content.sources.filter((src) => /^(https?|git|ssh):|^[^/.~][^:]*@[^:]+:/.test(src.url))
  if (remote.length) {
    throw new Error(`Remote content sources are not supported yet: ${remote.map((r) => r.url).join(', ')}`)
  }
}

/** Serialisable summary of the project for the renderer. */
export function projectModel (project: Project, playbookPath: string, problems: Problem[]): ProjectModel {
  const componentVersions: ComponentVersionModel[] = project.catalog.getComponents().flatMap(({ name, title, versions }) =>
    versions.map((cv) => ({
      component: name,
      title: cv.title ?? title,
      version: cv.version,
      displayVersion: cv.displayVersion ?? cv.version,
      startUrl: cv.url,
      navFiles: project.catalog
        .findBy({ component: name, version: cv.version, family: 'nav' })
        .sort((a, b) => ((a as any).nav?.index ?? 0) - ((b as any).nav?.index ?? 0))
        .filter((f) => f.src.abspath)
        .map((f) => ({ path: f.src.abspath!, label: `${f.src.module}/${f.src.relative}` })),
      tree: simplify(project.navigation.getNavigation(name, cv.version) ?? []),
    }))
  )
  const siteStart = project.catalog.getSiteStartPage?.()
  return {
    playbook: playbookPath,
    siteTitle: project.playbook.site.title,
    startUrl: siteStart?.pub?.url ?? componentVersions[0]?.startUrl,
    componentVersions,
    skippedGeneratorExtensions: (project.playbook.antora?.extensions ?? []).map((e) => (typeof e === 'string' ? e : e.require)),
    bundledExtensions: bundledExtensions(project.playbook),
    problems,
    timings: project.timings,
  }
}

/**
 * Asciidoctor extensions named in the playbook that the repository's own node_modules does not
 * provide. Antora's resolution (playbook directory first, then the loader's location) then finds
 * the copy bundled with Antora Studio, as fallback (ADR-7).
 */
export function bundledExtensions (playbook: Playbook): string[] {
  const requests = (playbook.asciidoc.extensions ?? []).filter((e): e is string => typeof e === 'string')
  return requests
    .filter((r) => !r.startsWith('.') && !r.startsWith('/'))
    .filter((r) => {
      try {
        createRequire(join(playbook.dir, 'package.json')).resolve(r)
        return false
      } catch {
        return true
      }
    })
    .map((r) => {
      try {
        // package.json may not be exported; find it above the resolved entry point.
        let dir = dirname(createRequire(__filename).resolve(r))
        while (!existsSync(join(dir, 'package.json')) && dirname(dir) !== dir) dir = dirname(dir)
        const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version?: string }
        return `${r} ${pkg.version ?? ''}`.trim()
      } catch {
        return r
      }
    })
}

export function simplify (items: NavItem[]): NavNode[] {
  return items.map((it) => {
    const node: NavNode = {}
    if (it.content) node.title = decodeEntities(stripTags(it.content))
    if (it.url) node.url = it.url
    if (it.urlType) node.type = it.urlType
    if (it.items?.length) node.items = simplify(it.items)
    return node
  })
}

function stripTags (s: string): string {
  return s.replace(/<[^>]+>/g, '')
}

export function decodeEntities (s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
}
