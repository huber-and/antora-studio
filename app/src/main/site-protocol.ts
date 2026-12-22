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

import { readFile, mkdir, writeFile, realpath } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { createRequire } from 'node:module'
import type { PageInfo } from '../shared/api'
import type { Project } from './project'
import { renderFile } from './render'
import type { IncludeContext } from './plantuml-extension'

// The preview is served from a custom scheme, so relative links, images and xrefs in Antora's HTML
// resolve the way they do on the generated site, without a site build and without files on disk:
//   studio-site://site/<publication URL>   pages (rendered on request), images, attachments
//   studio-site://app/...                  Antora Studio's own preview assets (the only script source)
//   studio-site://include?...              PlantUML includes: project content, never script-allowed

const require = createRequire(__filename)
const PLANTUML_DIR = dirname(require.resolve('@plantuml/core/package.json'))
const PLANTUML_FILES = new Set(['plantuml.js', 'viz-global.js', 'themes.js', 'emoji.js', 'openiconic.js'])
const STDLIB_REMOTE = 'https://plantuml.github.io/plantuml/js-plantuml/'

// Content of the project can never run scripts: only Antora Studio's own assets may (host `app`).
// 'unsafe-eval' is required by the TeaVM-compiled PlantUML engine (ADR-9).
const PAGE_CSP = [
  "default-src 'none'",
  "script-src studio-site://app 'unsafe-eval' 'wasm-unsafe-eval'",
  "style-src studio-site: 'unsafe-inline'",
  'img-src studio-site: data: blob:',
  'font-src studio-site: data:',
  'connect-src studio-site://app studio-site://include',
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

// For project files that are not pages (images, attachments) when loaded as a document.
const DATA_CSP = "default-src 'none'; img-src studio-site: data:; style-src 'unsafe-inline'; sandbox"

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

export type SiteServerOptions = {
  getProject (): Project | null
  /** Unsaved editor text for a file, rendered instead of the file's contents. */
  getDraft? (abspath: string): string | undefined
  previewAssetsDir: string
  stdlibCacheDir: string
  /** Bundles shipped with the application, checked before the cache. */
  stdlibBundledDir?: string
  onRequest? (url: string, status: number): void
  /** Network fetch for the stdlib cache. Electron's net.fetch: Chromium's stack, system proxy. */
  fetchRemote? (url: string): Promise<Response>
}

export function createSiteHandler (opts: SiteServerOptions) {
  const pageInfos = new Map<string, PageInfo>()

  async function handle (request: Request): Promise<Response> {
    const url = new URL(request.url)
    let res: Response
    try {
      if (url.host === 'app') res = await serveApp(url)
      else if (url.host === 'include') res = await serveInclude(url)
      else if (url.host === 'site') res = await serveSite(url)
      else res = text(404, 'not found')
    } catch (err) {
      res = text(500, String((err as Error)?.stack ?? err))
    }
    opts.onRequest?.(request.url, res.status)
    if (res.status >= 500) opts.onRequest?.(await res.clone().text(), res.status)
    // The preview frame is sandboxed without allow-same-origin, so its origin is opaque ("null"):
    // its own fetches and module imports are cross-origin and need CORS.
    if (url.host === 'app' || url.host === 'include') res.headers.set('access-control-allow-origin', '*')
    // Never let a response be sniffed into a script or stylesheet.
    res.headers.set('x-content-type-options', 'nosniff')
    return res
  }

  async function serveSite (url: URL): Promise<Response> {
    const project = opts.getProject()
    if (!project) return text(404, 'no project open')
    const path = decodeURIComponent(url.pathname)
    const file = lookup(project, path)
    if (!file) return text(404, `not in the content catalog: ${path}`)
    if (file.src.family === 'page' && (file.mediaType === 'text/asciidoc' || file.src.relative.endsWith('.adoc'))) {
      const draft = file.src.abspath ? opts.getDraft?.(file.src.abspath) : undefined
      const out = renderFile(project, file, draft, url.searchParams.get('lines') === '1')
      const pubUrl = file.pub!.url
      pageInfos.set(pubUrl, { url: pubUrl, title: out.title, problems: out.problems, renderMs: out.ms, path: file.src.abspath })
      return new Response(pageDocument(out.title, out.html, file), {
        headers: { 'content-type': MIME['.html'], 'content-security-policy': PAGE_CSP, 'cache-control': 'no-store' },
      })
    }
    // Everything else is served as data. An attachment opened directly in the frame (HTML, SVG)
    // gets its own locked-down policy: no scripts at all, and HTML is shown as text.
    let type = MIME[extname(path).toLowerCase()] ?? 'application/octet-stream'
    if (type.startsWith('text/html')) type = 'text/plain; charset=utf-8'
    return new Response(new Uint8Array(file.contents), {
      headers: { 'content-type': type, 'cache-control': 'no-store', 'content-security-policy': DATA_CSP },
    })
  }

  async function serveApp (url: URL): Promise<Response> {
    const path = url.pathname
    if (path === '/diagram.html') {
      // Draws diagrams for the visual editor, under the same policy as a page.
      return new Response('<!doctype html><meta charset="utf-8"><script src="studio-site://app/plantuml-frame.js"></script>', {
        headers: { 'content-type': MIME['.html'], 'content-security-policy': PAGE_CSP },
      })
    }
    if (path === '/preview.css' || path === '/preview.js' || path === '/plantuml-frame.js') {
      return file200(await readFile(join(opts.previewAssetsDir, path.slice(1))), path)
    }
    if (path.startsWith('/plantuml/')) {
      const name = path.slice('/plantuml/'.length)
      if (!PLANTUML_FILES.has(name)) return text(404, 'not found')
      return file200(await readFile(join(PLANTUML_DIR, name)), name)
    }
    if (path.startsWith('/stdlib/')) return await serveStdlib(path.slice('/stdlib/'.length))
    return text(404, 'not found')
  }

  /**
   * PlantUML standard library bundles (C4 and others) are not part of @plantuml/core. They are
   * fetched once from PlantUML's site and cached in the application data directory. Only the
   * library name leaves the machine, never diagram content.
   */
  async function serveStdlib (rel: string): Promise<Response> {
    if (!/^[\w.-]+(\/[\w.-]+)*$/.test(rel) || rel.includes('..')) return text(400, 'bad path')
    if (opts.stdlibBundledDir) {
      const bundled = join(opts.stdlibBundledDir, rel)
      if (existsSync(bundled)) return file200(await readFile(bundled), rel)
    }
    const cached = join(opts.stdlibCacheDir, rel)
    if (!existsSync(cached)) {
      const res = await (opts.fetchRemote ?? fetch)(STDLIB_REMOTE + rel)
      if (!res.ok) return text(res.status, `stdlib ${rel}: HTTP ${res.status}`)
      await mkdir(dirname(cached), { recursive: true })
      await writeFile(cached, Buffer.from(await res.arrayBuffer()))
    }
    return file200(await readFile(cached), rel)
  }

  /** PLANTUML_FILE_LOADER backend: Antora resource IDs, or paths relative to the page's file. */
  async function serveInclude (url: URL): Promise<Response> {
    const project = opts.getProject()
    if (!project) return text(404, 'no project open')
    const target = url.searchParams.get('path') ?? ''
    const ctx = JSON.parse(Buffer.from(url.searchParams.get('ctx') ?? '', 'base64').toString()) as IncludeContext
    if (target.includes('$')) {
      const { component, version, module } = ctx
      const res = project.catalog.resolveResource(target, { component, version, module }, 'example', ['example', 'partial', 'attachment'])
      return res ? text(200, res.contents.toString()) : text(404, `include not found: ${target}`)
    }
    if (!ctx.dir) return text(404, `include not found: ${target}`)
    const abs = await insideProject(project, resolve(ctx.dir, target))
    if (!abs) return text(403, `not a file inside the project: ${target}`)
    return text(200, await readFile(abs, 'utf8'))
  }

  return { handle, pageInfo: (url: string) => pageInfos.get(url) ?? null, reset: () => pageInfos.clear() }
}

function lookup (project: Project, path: string): VirtualFile | undefined {
  const direct = project.filesByUrl.get(path)
  if (direct) return direct
  // Files extensions add while a page is converted (e.g. diagrams asciidoctor-kroki fetched).
  const added = project.catalog.getFiles((f) => f.pub?.url === path)[0]
  if (added) {
    project.filesByUrl.set(path, added)
    return added
  }
  if (path.endsWith('/')) {
    const index = project.filesByUrl.get(path + 'index.html')
    if (index) return index
    // Root of a component version: its start page.
    for (const { versions } of project.catalog.getComponents()) {
      for (const cv of versions) {
        if (cv.url && dirname(cv.url) + '/' === path) return project.filesByUrl.get(cv.url)
      }
    }
  }
  return undefined
}

/** Real path of `abs` if it exists and lies inside a content source worktree, symlinks resolved. */
export async function insideProject (project: Project, abs: string): Promise<string | undefined> {
  let real: string
  try {
    real = await realpath(abs)
  } catch {
    return undefined
  }
  const roots = await Promise.all(worktreeRoots(project).map((r) => realpath(r).catch(() => r)))
  return roots.some((root) => real.startsWith(root + sep)) ? real : undefined
}

export function worktreeRoots (project: Project): string[] {
  const roots = new Set<string>()
  for (const f of project.catalog.getFiles()) {
    const wt = (f.src as any).origin?.worktree
    if (typeof wt === 'string') roots.add(resolve(wt))
  }
  return [...roots]
}

function pageDocument (title: string | undefined, body: string, file: VirtualFile): string {
  const h1 = title ? `<h1 class="page">${title}</h1>\n` : ''
  const { component, version, module, relative } = file.src
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${(title ?? relative).replace(/<[^>]+>/g, '')}</title>
<meta name="antora-resource" content="${version}@${component}:${module}:${relative}">
<link rel="stylesheet" href="studio-site://app/preview.css">
</head>
<body class="article">
<main class="doc">
${h1}${body}
</main>
<script src="studio-site://app/plantuml-frame.js"></script>
<script src="studio-site://app/preview.js"></script>
</body>
</html>`
}

function file200 (data: Buffer, name: string): Response {
  const type = MIME[extname(name).toLowerCase()] ?? 'application/octet-stream'
  return new Response(new Uint8Array(data), { headers: { 'content-type': type } })
}

function text (status: number, body: string): Response {
  return new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } })
}
