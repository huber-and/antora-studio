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

// Application settings, kept in settings.json in the application data directory. Unknown or
// invalid values fall back to the defaults, so an old or hand-edited file never breaks the start.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Settings } from '../shared/api'

export const DEFAULT_SETTINGS: Settings = {
  updateCheck: 'ask',
  reopenLastProject: true,
  theme: 'system',
  editorFontSize: 13,
  lineWrapping: true,
  defaultEditor: 'source',
  krokiServerUrl: '',
  generatorExtensions: false,
}

const oneOf = <T extends string>(v: unknown, values: readonly T[], fallback: T): T => (values.includes(v as T) ? (v as T) : fallback)
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)

/** Keeps known keys with valid values; everything else gets its default (or the current value). */
export function normalise (input: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const s = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const size = Number(s.editorFontSize)
  const url = typeof s.krokiServerUrl === 'string' ? s.krokiServerUrl.trim().replace(/\/+$/, '') : base.krokiServerUrl
  return {
    updateCheck: oneOf(s.updateCheck, ['ask', 'on', 'off'] as const, base.updateCheck),
    reopenLastProject: bool(s.reopenLastProject, base.reopenLastProject),
    theme: oneOf(s.theme, ['system', 'light', 'dark'] as const, base.theme),
    editorFontSize: Number.isFinite(size) && size >= 9 && size <= 32 ? Math.round(size) : base.editorFontSize,
    lineWrapping: bool(s.lineWrapping, base.lineWrapping),
    defaultEditor: oneOf(s.defaultEditor, ['source', 'visual'] as const, base.defaultEditor),
    krokiServerUrl: url === '' || /^https?:\/\/[^\s]+$/.test(url) ? url : base.krokiServerUrl,
    generatorExtensions: bool(s.generatorExtensions, base.generatorExtensions),
  }
}

export function readSettings (file: string): Settings {
  try {
    return normalise(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function writeSettings (file: string, settings: Settings): void {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(settings, null, 2))
  renameSync(tmp, file)
}

/** Antora attributes that settings add to every project (like the antora CLI's --attribute). */
export function projectAttributes (settings: Settings): string[] {
  return settings.krokiServerUrl ? [`kroki-server-url=${settings.krokiServerUrl}`] : []
}
