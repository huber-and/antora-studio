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

import { useState } from 'react'
import type { PageInfo, Problem } from '../../../shared/api'

type Props = { page: PageInfo | null; problems: Problem[]; projectProblems: Problem[]; timings?: Record<string, number> }

export function ProblemsPanel ({ page, problems, projectProblems, timings }: Props) {
  const [open, setOpen] = useState(true)
  const relevant = problems.filter((p) => p.level !== 'info')
  const total = relevant.length + projectProblems.length
  const openMs = timings ? Object.values(timings).reduce((a, b) => a + b, 0) : undefined
  // Without problems the panel stays collapsed; with problems it follows the toggle.
  const shown = open && total > 0

  return (
    <footer className={`problems${shown ? ' open' : ''}`}>
      <div className="problems-bar">
        <button onClick={() => setOpen(!open)} disabled={total === 0}>
          {shown ? '▾' : '▸'} Problems ({total})
        </button>
        <span className="status">
          {page?.path && <span title={page.path}>{page.path.split('/').slice(-3).join('/')}</span>}
          {page && <span>render {page.renderMs} ms</span>}
          {openMs != null && <span>project open {openMs} ms</span>}
        </span>
      </div>
      {shown && (
        <ul className="problem-list">
          {relevant.map((p, i) => (
            <li key={`p${i}`} className={p.level}>
              <span className="level">{p.level}</span> {p.msg}
              {p.line ? <span className="loc"> line {p.line}</span> : null}
            </li>
          ))}
          {projectProblems.map((p, i) => (
            <li key={`o${i}`} className={p.level}>
              <span className="level">{p.level}</span> {p.msg} <span className="loc">(project)</span>
            </li>
          ))}
        </ul>
      )}
    </footer>
  )
}
