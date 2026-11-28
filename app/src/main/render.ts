import loadAsciiDoc from '@antora/asciidoc-loader'
import type { Project } from './project'
import { collect, type Problem } from './log'

export type Rendered = { html: string; title?: string; problems: Problem[]; ms: number }

/**
 * Converts one page to embedded HTML against the project's catalog (ADR-4). `contents` is unsaved
 * editor text; the catalog entry itself stays untouched, a shallow copy carries the new text.
 */
export function renderFile (project: Project, page: VirtualFile, contents?: string): Rendered {
  const file: VirtualFile =
    contents == null
      ? page
      : Object.assign(Object.create(Object.getPrototypeOf(page)), page, { contents: Buffer.from(contents) })
  const cv = project.catalog.getComponentVersion(page.src.component, page.src.version)
  const config = cv?.asciidoc ?? project.siteAsciiDocConfig
  const start = performance.now()
  const { result, problems } = collect(() => {
    const doc = loadAsciiDoc(file, project.catalog, config)
    // Without a level-0 heading, getDocumentTitle() falls back to the first section title.
    return { html: doc.convert(), title: doc.hasHeader() ? doc.getDocumentTitle() : undefined }
  })
  return { ...result, problems, ms: Math.round(performance.now() - start) }
}

export function renderPage (project: Project, pageSpec: string, contents?: string): Rendered {
  const page = project.catalog.resolvePage(pageSpec)
  if (!page) throw new Error(`Page not found: ${pageSpec}`)
  return renderFile(project, page, contents)
}
