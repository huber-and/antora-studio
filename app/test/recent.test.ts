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

import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAX_RECENT, existing, forget, readRecent, remember, writeRecent } from '../src/main/recent'

describe('recent playbooks', () => {
  it('puts the latest first, without duplicates, at most MAX_RECENT', () => {
    let list = remember([], { playbook: '/a.yml', title: 'A' })
    list = remember(list, { playbook: '/b.yml' })
    list = remember(list, { playbook: '/a.yml', title: 'A2' })
    expect(list).toEqual([{ playbook: '/a.yml', title: 'A2' }, { playbook: '/b.yml' }])
    for (let i = 0; i < 20; i++) list = remember(list, { playbook: `/p${i}.yml` })
    expect(list).toHaveLength(MAX_RECENT)
    expect(list[0].playbook).toBe('/p19.yml')
    expect(forget(list, '/p19.yml')[0].playbook).toBe('/p18.yml')
  })

  it('survives a round trip through the file and ignores broken files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'recent-'))
    const file = join(dir, 'sub', 'recent.json')
    expect(readRecent(file)).toEqual([])
    writeRecent(file, [{ playbook: '/x.yml', title: 'X' }])
    expect(readRecent(file)).toEqual([{ playbook: '/x.yml', title: 'X' }])
    writeFileSync(file, '{ not json')
    expect(readRecent(file)).toEqual([])
    writeFileSync(file, JSON.stringify([{ playbook: 1 }, { playbook: '/y.yml', title: 2 }]))
    expect(readRecent(file)).toEqual([{ playbook: '/y.yml' }])
  })

  it('lists only playbooks that still exist', () => {
    const dir = mkdtempSync(join(tmpdir(), 'recent-'))
    const there = join(dir, 'antora-playbook.yml')
    writeFileSync(there, 'site: {}\n')
    expect(existing([{ playbook: there }, { playbook: join(dir, 'gone.yml') }])).toEqual([{ playbook: there }])
  })
})
