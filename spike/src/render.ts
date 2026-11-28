import loadAsciiDoc from '@antora/asciidoc-loader'
import type { Project } from './project.ts'
import { collect, type Problem } from './log.ts'

export type Rendered = { html: string; title?: string; problems: Problem[]; ms: number }

/**
 * Converts one page to embedded HTML against the project's catalog (ADR-4). `contents` is unsaved
 * editor text; the catalog entry itself stays untouched, a shallow copy carries the new text.
 */
export function renderPage (project: Project, pageSpec: string, contents?: string): Rendered {
  const page = project.catalog.resolvePage(pageSpec)
  if (!page) throw new Error(`Page not found: ${pageSpec}`)
  const file: VirtualFile = contents == null ? page : Object.assign(Object.create(Object.getPrototypeOf(page)), page, {
    contents: Buffer.from(contents),
  })
  const cv = project.catalog.getComponentVersion(page.src.component, page.src.version)
  const config = cv?.asciidoc ?? project.siteAsciiDocConfig
  const start = performance.now()
  const { result, problems } = collect(() => {
    const doc = loadAsciiDoc(file, project.catalog, config)
    return { html: doc.convert(), title: doc.getDocumentTitle() }
  })
  return { ...result, problems, ms: Math.round(performance.now() - start) }
}
