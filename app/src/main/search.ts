// Full-text search over the project's pages, in their AsciiDoc source. Unsaved editor text
// (drafts) is searched instead of the file on disk, so results match what the author sees.
import type { SearchResult } from '../shared/api'
import type { Project } from './project'

export const MAX_MATCHES_PER_PAGE = 20
export const MAX_PAGES = 200

/** Case-insensitive search for `query` (all words, in any order, on the same line). */
export function searchProject (project: Project, query: string, drafts: Map<string, string> = new Map()): SearchResult[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const results: SearchResult[] = []
  const pages = project.catalog
    .getPages((p) => p.out && p.pub && p.mediaType === 'text/asciidoc')
    .sort((a, b) => a.pub!.url.localeCompare(b.pub!.url))
  for (const page of pages) {
    const path = page.src.abspath
    const text = (path && drafts.get(path)) ?? page.contents?.toString('utf8') ?? ''
    const title: string = page.asciidoc?.doctitle ?? page.src.relative
    const titleHit = words.every((w) => stripTags(title).toLowerCase().includes(w))
    const matches: SearchResult['matches'] = []
    const lines = text.split(/\r?\n/)
    for (let i = 0; i < lines.length && matches.length < MAX_MATCHES_PER_PAGE; i++) {
      const lower = lines[i].toLowerCase()
      if (words.every((w) => lower.includes(w))) matches.push({ line: i + 1, text: lines[i].trim().slice(0, 200) })
    }
    if (!titleHit && !matches.length) continue
    results.push({
      url: page.pub!.url,
      title: stripTags(title),
      component: page.src.component,
      version: page.src.version,
      ...(path ? { path } : {}),
      matches,
    })
    if (results.length >= MAX_PAGES) break
  }
  // Pages whose title matches come first.
  return results.sort((a, b) => Number(words.every((w) => b.title.toLowerCase().includes(w))) - Number(words.every((w) => a.title.toLowerCase().includes(w))))
}

function stripTags (s: string): string {
  return s.replace(/<[^>]+>/g, '')
}
