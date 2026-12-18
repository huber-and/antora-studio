import { forwardRef, useEffect, useState } from 'react'
import type { SearchResult } from '../../../shared/api'

type Props = {
  query: string
  /** Several component versions in the project: label each hit with its version. */
  showVersion: boolean
  onOpen (result: SearchResult, line?: number): void
}

/** Search field and results; while there is a query, the results take the navigation's place. */
export const SearchField = forwardRef<HTMLInputElement, { query: string; onQuery (q: string): void }>(function SearchField ({ query, onQuery }, ref) {
  return (
    <div className="search-field">
      <input
        ref={ref}
        type="search"
        placeholder="Search pages (⇧⌘F)"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onQuery('')}
        aria-label="Search all pages"
      />
    </div>
  )
})

export function SearchResults ({ query, showVersion, onOpen }: Props) {
  const [results, setResults] = useState<SearchResult[] | null>(null)
  useEffect(() => {
    let current = true
    const timer = window.setTimeout(() => {
      window.studio.search(query).then((r) => current && setResults(r))
    }, 150)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [query])

  if (!results) return <div className="search-results hint">Searching…</div>
  if (!results.length) return <div className="search-results hint">No page contains “{query}”.</div>
  const hits = results.reduce((n, r) => n + r.matches.length, 0)
  return (
    <div className="search-results">
      <div className="nav-heading">
        {results.length} page{results.length === 1 ? '' : 's'}, {hits} line{hits === 1 ? '' : 's'}
      </div>
      {results.map((r) => (
        <div key={r.url} className="search-page">
          <a href="#" className="search-title" onClick={(e) => (e.preventDefault(), onOpen(r))}>
            {r.title}
            {showVersion && <span className="search-version"> {r.component} {r.version}</span>}
          </a>
          {r.matches.map((m) => (
            <a key={m.line} href="#" className="search-line" title={`Line ${m.line}`} onClick={(e) => (e.preventDefault(), onOpen(r, m.line))}>
              <span className="search-lineno">{m.line}</span>
              <Highlight text={m.text} query={query} />
            </a>
          ))}
        </div>
      ))}
    </div>
  )
}

function Highlight ({ text, query }: { text: string; query: string }) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return <>{text}</>
  const rx = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return <span className="search-text">{text.split(rx).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</span>
}
