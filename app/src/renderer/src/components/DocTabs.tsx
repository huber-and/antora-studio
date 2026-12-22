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

import type { Doc } from '../App'

type Props = {
  docs: Record<string, Doc>
  active: string | null
  onSelect (path: string): void
  onClose (path: string): void
  onSave (path: string): void
  onSaveAll (): void
}

export function DocTabs ({ docs, active, onSelect, onClose, onSave, onSaveAll }: Props) {
  const entries = Object.entries(docs)
  if (!entries.length) return null
  const activeDirty = !!active && docs[active] && docs[active].text !== docs[active].saved
  const dirtyCount = entries.filter(([, d]) => d.text !== d.saved).length
  return (
    <div className="doc-bar">
    <div className="doc-tabs" role="tablist">
      {entries.map(([path, doc]) => {
        const dirty = doc.text !== doc.saved
        const name = doc.file.label.split(':').pop()
        return (
          <div key={path} role="tab" aria-selected={path === active} className={`doc-tab${path === active ? ' active' : ''}`} title={path}>
            <button className="doc-tab-name" onClick={() => onSelect(path)}>
              {dirty && <span className="dirty" aria-label="unsaved">●</span>} {name}
            </button>
            <button className="doc-tab-close" aria-label={`Close ${name}`} onClick={() => onClose(path)}>
              ×
            </button>
          </div>
        )
      })}
    </div>
    <div className="doc-actions">
      <button disabled={!activeDirty} onClick={() => active && onSave(active)} title="Save (⌘S / Ctrl+S)">
        Save
      </button>
      {dirtyCount > 1 && (
        <button onClick={onSaveAll} title="Save all changed files">
          Save all ({dirtyCount})
        </button>
      )}
    </div>
    </div>
  )
}
