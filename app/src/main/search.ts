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
    const lines = plainLines(text)
    for (let i = 0; i < lines.length && matches.length < MAX_MATCHES_PER_PAGE; i++) {
      const plain = lines[i]
      if (plain && words.every((w) => plain.toLowerCase().includes(w))) matches.push({ line: i + 1, text: plain.slice(0, 200) })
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

const DELIMITER = /^(-{4,}|\.{4,}|={4,}|\*{4,}|_{4,}|\+{4,}|\/{4,}|--|\|===|,===|:===|!===)\s*$/
const VERBATIM = /^(-{4,}|\.{4,}|\+{4,})\s*$/

/**
 * The readable text of each source line, as the reader sees it: markup, macros and attribute
 * syntax removed. Lines that carry no text (attribute and block attribute lines, comments,
 * delimiters, directives, block macros) are empty. Source and listing block contents are kept
 * as they are, since they are shown verbatim. Line numbers stay those of the source.
 */
export function plainLines (source: string): string[] {
  const out: string[] = []
  let verbatim: string | null = null
  let comment = false
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim()
    if (comment) {
      if (/^\/{4,}$/.test(line)) comment = false
      out.push('')
      continue
    }
    if (verbatim) {
      if (line === verbatim) {
        verbatim = null
        out.push('')
      } else out.push(raw.trimEnd())
      continue
    }
    if (/^\/{4,}$/.test(line)) {
      comment = true
      out.push('')
      continue
    }
    if (VERBATIM.test(line)) {
      verbatim = line
      out.push('')
      continue
    }
    if (
      !line || DELIMITER.test(line) || line.startsWith('//') ||
      /^\[.*\]$/.test(line) || /^:!?[\w-]+!?:/.test(line) ||
      /^(ifn?def|ifeval|endif|include|image|video|audio|toc|plantuml|ditaa|graphviz)::/.test(line)
    ) {
      out.push('')
      continue
    }
    out.push(plainInline(line))
  }
  return out
}

/** One line of inline AsciiDoc as text. */
export function plainInline (line: string): string {
  let s = line
    .replace(/^={1,6}\s+/, '') // section and document titles
    .replace(/^\.(?=[^.\s])/, '') // block titles
    .replace(/^(\*{1,5}|-|\.{1,5}|\d+\.)\s+/, '') // list markers
    .replace(/^(NOTE|TIP|IMPORTANT|WARNING|CAUTION):\s+/, '')
    .replace(/^\|\s*/, '')
    .replace(/\s*\|\s*/g, ' · ') // table cells
    .replace(/\s+\+$/, '') // hard line break
  s = s
    .replace(/<<([^,>]+),\s*([^>]+)>>/g, '$2')
    .replace(/<<([^>]+)>>/g, (_, id) => readableTarget(id))
    .replace(/xref:([^\[\s]+)\[([^\]]*)\]/g, (_, target, text) => text || readableTarget(target))
    .replace(/(?:link:)?((?:https?|mailto|ftp):[^\s\[]+)\[([^\]]*)\]/g, (_, url, text) => text || url)
    .replace(/\b(?:link|kbd|btn|menu|footnote|pass|stem|latexmath|asciimath|image|icon|anchor):[^\[\s]*\[([^\]]*)\]/g, '$1')
    .replace(/\[\[[^\]]*\]\]/g, '') // inline anchors
    .replace(/\[[^\]]*\]#([^#]*)#/g, '$1') // [role]#text#
    .replace(/(\*\*|__|``|##)(.+?)\1/g, '$2')
    .replace(/(^|[^\w*])\*(?!\s)([^*]*?\S)\*(?![\w*])/g, '$1$2')
    .replace(/(^|[^\w_])_(?!\s)([^_]*?\S)_(?![\w_])/g, '$1$2')
    .replace(/(^|[^\w`])`(?!\s)([^`]*?\S)`(?![\w`])/g, '$1$2')
    .replace(/(^|[^\w#])#(?!\s)([^#]*?\S)#(?![\w#])/g, '$1$2')
    .replace(/\+\+\+(.*?)\+\+\+/g, '$1')
  return s.replace(/\s+/g, ' ').trim()
}

/** `09_02_playbook_as_entry_point.adoc#anchor` → `09 02 playbook as entry point`. */
function readableTarget (target: string): string {
  const page = target.split('#')[0].split(':').pop()!.replace(/\.adoc$/, '')
  return (page || target.split('#')[1] || target).replace(/[_-]+/g, ' ').trim()
}
