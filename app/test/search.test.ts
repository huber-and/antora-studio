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

// Full-text search over the pages' AsciiDoc source, unsaved text included.
import { beforeAll, describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { openProject, plainTitle, type Project } from '../src/main/project'
import { plainInline, plainLines, searchProject } from '../src/main/search'

let project: Project
beforeAll(async () => {
  project = await openProject(resolve(__dirname, '../../architecture-docs/local-playbook.yml'), { localPlantUml: false })
})

describe('search', () => {
  it('finds source lines with all words, case-insensitive, title hits first', () => {
    const results = searchProject(project, 'resolveAsciiDocConfig')
    expect(results.length).toBeGreaterThan(0)
    for (const r of results) for (const m of r.matches) expect(m.text.toLowerCase()).toContain('resolveasciidocconfig')
    const glossary = searchProject(project, 'glossary')
    expect(glossary[0].title).toMatch(/Glossary/)
    expect(searchProject(project, 'playbook ENTRY point').some((r) => r.url.endsWith('09_02_playbook_as_entry_point.html'))).toBe(true)
  })

  it('gives line numbers of the source file and searches unsaved text instead of the file', () => {
    const page = project.catalog.resolvePage('docs::12_glossary.adoc')!
    const lines = page.contents!.toString().split('\n')
    const [hit] = searchProject(project, 'Playbook').filter((r) => r.path === page.src.abspath)
    for (const m of hit.matches) expect(plainInline(lines[m.line - 1].trim())).toBe(m.text)
    const drafts = new Map([[page.src.abspath!, lines.join('\n') + '\nZebracorn only in the draft.\n']])
    expect(searchProject(project, 'zebracorn')).toEqual([])
    expect(searchProject(project, 'zebracorn', drafts).map((r) => r.matches[0].text)).toEqual(['Zebracorn only in the draft.'])
  })

  it('shows and searches the text without AsciiDoc markup', () => {
    expect(plainInline('== The *main* process')).toBe('The main process')
    expect(plainInline('* See xref:09_02_playbook_as_entry_point.adoc[ADR-2] and <<adr-7,ADR-7>>.')).toBe('See ADR-2 and ADR-7.')
    expect(plainInline('NOTE: Uses `@antora/logger` and **never** _writes_ https://antora.org[Antora].')).toBe('Uses @antora/logger and never writes Antora.')
    expect(plainInline('| `project` | Owns the catalog')).toBe('project · Owns the catalog')
    expect(plainInline('xref:09_07_extension_handling.adoc[]')).toBe('09 07 extension handling')
    expect(plainLines('[[adr-2]]\n:toc:\n[source,yaml]\n----\nkey: *value*\n----\n// note\n.Title\ntext')).toEqual(['', '', '', '', 'key: *value*', '', '', 'Title', 'text'])
    // Control lines are not hits: `[[adr-2]]` and `xref:` targets do not match their syntax.
    expect(searchProject(project, 'adoc[').length).toBe(0)
    expect(searchProject(project, 'imagesdir').length).toBe(0)
  })

  it('shows titles as text, decoding entities once', () => {
    expect(plainTitle('Import &amp; <em>Export</em>')).toBe('Import & Export')
    expect(plainTitle('The &amp;lt; entity, Author&#8217;s &#x41;')).toBe('The &lt; entity, Author\u2019s A')
    const page = project.catalog.resolvePage('docs::12_glossary.adoc')! as any
    const before = page.asciidoc.doctitle
    page.asciidoc.doctitle = 'Terms &amp; Names'
    try {
      expect(searchProject(project, 'terms & names')[0].title).toBe('Terms & Names')
    } finally {
      page.asciidoc.doctitle = before
    }
  })

  it('returns nothing for an empty query', () => {
    expect(searchProject(project, '   ')).toEqual([])
  })
})
