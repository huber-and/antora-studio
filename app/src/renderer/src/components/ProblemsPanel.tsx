import { useState } from 'react'
import type { PageInfo, Problem } from '../../../shared/api'

type Props = { page: PageInfo | null; problems: Problem[]; projectProblems: Problem[]; timings?: Record<string, number> }

export function ProblemsPanel ({ page, problems, projectProblems, timings }: Props) {
  const [open, setOpen] = useState(true)
  const relevant = problems.filter((p) => p.level !== 'info')
  const total = relevant.length + projectProblems.length
  const openMs = timings ? Object.values(timings).reduce((a, b) => a + b, 0) : undefined

  return (
    <footer className={`problems${open ? ' open' : ''}`}>
      <div className="problems-bar">
        <button onClick={() => setOpen(!open)}>
          {open ? '▾' : '▸'} Problems ({total})
        </button>
        <span className="status">
          {page?.path && <span title={page.path}>{page.path.split('/').slice(-3).join('/')}</span>}
          {page && <span>render {page.renderMs} ms</span>}
          {openMs != null && <span>project open {openMs} ms</span>}
        </span>
      </div>
      {open && (
        <ul className="problem-list">
          {total === 0 && <li className="none">No problems on this page.</li>}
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
