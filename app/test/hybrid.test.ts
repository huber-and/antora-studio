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

// Hybrid editing (ADR-6): source lines in the preview, and in-place paragraph edits.
import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { openProject } from '../src/main/project'
import { renderFile } from '../src/main/render'
import { replaceParagraph } from '../src/renderer/src/editor/paragraph'

describe('source lines', () => {
  it('marks blocks with their line, plain paragraphs as editable, and leaves plain rendering unchanged', async () => {
    const project = await openProject(resolve(__dirname, '../../architecture-docs/local-playbook.yml'))
    const page = project.catalog.resolvePage('docs::01_introduction_and_goals.adoc')!
    const lines = page.contents.toString().split('\n')
    const marked = renderFile(project, page, undefined, true).html
    for (const m of marked.matchAll(/class="([^"]*)studio-line-(\d+)/g)) {
      const src = lines[Number(m[2]) - 1]
      expect(src, `line ${m[2]}`).toBeTruthy()
      if (m[1].includes('sect1')) expect(src).toMatch(/^== /)
    }
    expect(marked).toContain('studio-plain')
    expect(renderFile(project, page).html).not.toContain('studio-')
  })
})

describe('replaceParagraph', () => {
  const src = '= T\n\nFirst line of a\nparagraph here.\n\nNext.\n'
  it('replaces exactly the paragraph and keeps the rest', () => {
    expect(replaceParagraph(src, 3, 'A new text.')).toBe('= T\n\nA new text.\n\nNext.\n')
  })
  it('wraps long text to the original width', () => {
    const out = replaceParagraph(src, 3, 'word '.repeat(30).trim())
    expect(out.split('\n').slice(2, -3).every((l) => l.length <= 40)).toBe(true)
  })
  it('ignores lines outside the document', () => {
    expect(replaceParagraph(src, 99, 'x')).toBe(src)
  })
})
