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

import { afterAll, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_SETTINGS, normalise, projectAttributes, readSettings, writeSettings } from '../src/main/settings'

const dir = mkdtempSync(join(tmpdir(), 'antora-studio-settings-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('settings', () => {
  it('falls back to the defaults for a missing, broken or foreign file', () => {
    expect(readSettings(join(dir, 'missing.json'))).toEqual(DEFAULT_SETTINGS)
    writeFileSync(join(dir, 'broken.json'), '{ nope')
    expect(readSettings(join(dir, 'broken.json'))).toEqual(DEFAULT_SETTINGS)
    // 0.1 kept only generatorExtensions: it survives, the rest are defaults.
    writeFileSync(join(dir, 'old.json'), '{"generatorExtensions": true, "other": 1}')
    expect(readSettings(join(dir, 'old.json'))).toEqual({ ...DEFAULT_SETTINGS, generatorExtensions: true })
  })

  it('rejects invalid values and keeps the current ones', () => {
    const current = { ...DEFAULT_SETTINGS, theme: 'dark' as const, editorFontSize: 15 }
    const next = normalise({ ...current, theme: 'pink', editorFontSize: 200, updateCheck: 'sometimes', krokiServerUrl: 'ftp://x' }, current)
    expect(next).toEqual(current)
    expect(normalise({ ...current, editorFontSize: '16', krokiServerUrl: ' http://localhost:8000/ ' }, current)).toMatchObject({ editorFontSize: 16, krokiServerUrl: 'http://localhost:8000' })
  })

  it('writes atomically and reads back', () => {
    const file = join(dir, 'sub', 'settings.json')
    const s = { ...DEFAULT_SETTINGS, updateCheck: 'on' as const, lineWrapping: false }
    writeSettings(file, s)
    expect(readSettings(file)).toEqual(s)
    expect(JSON.parse(readFileSync(file, 'utf8')).updateCheck).toBe('on')
  })

  it('adds a Kroki server override as a project attribute', () => {
    expect(projectAttributes(DEFAULT_SETTINGS)).toEqual([])
    expect(projectAttributes({ ...DEFAULT_SETTINGS, krokiServerUrl: 'http://localhost:8000' })).toEqual(['kroki-server-url=http://localhost:8000'])
  })
})
