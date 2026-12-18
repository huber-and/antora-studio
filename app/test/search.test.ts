// Full-text search over the pages' AsciiDoc source, unsaved text included.
import { beforeAll, describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { openProject, type Project } from '../src/main/project'
import { searchProject } from '../src/main/search'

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
    for (const m of hit.matches) expect(lines[m.line - 1].trim()).toBe(m.text)
    const drafts = new Map([[page.src.abspath!, lines.join('\n') + '\nZebracorn only in the draft.\n']])
    expect(searchProject(project, 'zebracorn')).toEqual([])
    expect(searchProject(project, 'zebracorn', drafts).map((r) => r.matches[0].text)).toEqual(['Zebracorn only in the draft.'])
  })

  it('returns nothing for an empty query', () => {
    expect(searchProject(project, '   ')).toEqual([])
  })
})
