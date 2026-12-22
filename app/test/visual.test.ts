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

// Visual editing (ADR-11): the parts the editor shows rendered come from Antora's pipeline.
import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import { openProject } from '../src/main/project'
import { render, visualDocument } from '../src/main/visual'

const open = async (text: string) => {
  const project = await openProject(resolve(__dirname, '../../architecture-docs/local-playbook.yml'))
  const page = project.catalog.resolvePage('docs::01_introduction_and_goals.adoc')!
  return { project, page, visual: visualDocument(project, page, text) }
}

describe('visualDocument', () => {
  it('renders islands, inline atoms and includes at every level, with the header attributes', async () => {
    const { visual } = await open(
      '= T\n:who: World\n\n* item footnote:[Hello {who}]\n+\n[verse]\nHello {who}\n\ninclude::missing$x.adoc[]\n'
    )
    expect(visual.attributes).toBe(':who: World\n\n')
    expect(Object.keys(visual.html)).toContain('footnote:[Hello {who}]')
    expect(Object.keys(visual.html)).toContain('include::missing$x.adoc[]')
    expect(Object.values(visual.html).join()).toContain('Hello World')
  })

  it('resolves block images like Antora', async () => {
    const { visual } = await open('= T\n\nimage::a.png[]\n\nimage::https://example.org/b.png?x=1&y=2[]\n')
    expect(Object.keys(visual.images)).toEqual(['a.png', 'https://example.org/b.png?x=1&y=2'])
    expect(visual.images['https://example.org/b.png?x=1&y=2']).toBe('https://example.org/b.png?x=1&y=2')
  })

  it('gives an edited diagram as a placeholder for the PlantUML engine', async () => {
    const { project, page, visual } = await open('= T\n\n[plantuml]\n----\na -> b\n----\n')
    expect(visual.doc.content).toHaveLength(2)
    expect(visual.editable).toBe(2)
    expect(render(project, page, '', '[plantuml]\n----\na -> c\n----')).toContain(`data-source="${Buffer.from('a -> c').toString('base64')}"`)
  })
})
