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

import type { ProjectModel } from '../../../shared/api'

type Props = {
  project: ProjectModel | null
  busy: boolean
  cvKey: string
  editing: boolean
  /** The page shown has no file in a worktree (remote content source): nothing to edit. */
  readOnly: boolean
  onOpen (): void
  onToggleEditing (): void
  onReload (): void
  onSearch (): void
  onSelectCv (key: string): void
}

export function ProjectBar ({ project, busy, cvKey, editing, readOnly, onOpen, onReload, onSearch, onToggleEditing, onSelectCv }: Props) {
  return (
    <header className="project-bar">
      <div className="project-title" title={project?.playbook}>
        {project?.siteTitle ?? 'Antora Studio'}
      </div>
      <div className="project-actions">
        <button onClick={onOpen} disabled={busy}>
          {busy ? 'Opening…' : 'Open…'}
        </button>
        {project && (
          <button onClick={onReload} disabled={busy} title="Reload the playbook and all content">
            Reload
          </button>
        )}
        {project && (
          <button onClick={onSearch} title="Search all pages (⇧⌘F)">
            Search
          </button>
        )}
        {project && (
          <button
            className={editing ? 'pressed' : ''}
            aria-pressed={editing}
            onClick={onToggleEditing}
            disabled={readOnly && !editing}
            title={readOnly ? 'This page comes from a remote content source and is read only' : 'Show the source editor next to the preview'}
          >
            Edit
          </button>
        )}
      </div>
      {project && project.componentVersions.length > 0 && (
        <select value={cvKey} onChange={(e) => onSelectCv(e.target.value)} aria-label="Component version">
          {project.componentVersions.map((c) => (
            <option key={`${c.version}@${c.component}`} value={`${c.version}@${c.component}`}>
              {c.title} {c.displayVersion}
            </option>
          ))}
        </select>
      )}
    </header>
  )
}
