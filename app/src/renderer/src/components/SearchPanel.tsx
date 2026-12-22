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

import { useEffect, useMemo, useRef, useState } from 'react'
import type { SearchResult } from '../../../shared/api'

type Props = {
  /** Several component versions in the project: label each page with its version. */
  showVersion: boolean
  onOpen (result: SearchResult, line?: number): void
  onClose (): void
}

type Item = { result: SearchResult; line?: number; text?: string }

let lastQuery = ''

/**
 * Search over all pages in a dialog: type, move with ↑/↓, open with ↵ (or a click), close with
 * Esc. Hits are shown as plain text, the way the reader sees it.
 */
export function SearchDialog ({ showVersion, onOpen, onClose }: Props) {
  const [query, setQuery] = useState(lastQuery)
  const [results, setResults] = useState<SearchResult[] | null>(null)
  const [selected, setSelected] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])

  useEffect(() => {
    lastQuery = query
    const q = query.trim()
    if (!q) {
      setResults(null)
      return
    }
    let current = true
    const timer = window.setTimeout(() => {
      window.studio.search(q).then((r) => {
        if (!current) return
        setResults(r)
        setSelected(0)
      })
    }, 120)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [query])

  // One row per page and per matching line, in display order, for the keyboard.
  const items = useMemo<Item[]>(
    () => (results ?? []).flatMap((r) => [{ result: r }, ...r.matches.map((m) => ({ result: r, line: m.line, text: m.text }))]),
    [results]
  )

  useEffect(() => {
    list.current?.querySelector('.selected')?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  const choose = (item: Item | undefined) => {
    if (!item) return
    onClose()
    onOpen(item.result, item.line)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    else if (e.key === 'ArrowDown') setSelected((i) => Math.min(i + 1, items.length - 1))
    else if (e.key === 'ArrowUp') setSelected((i) => Math.max(i - 1, 0))
    else if (e.key === 'Enter') choose(items[selected])
    else return
    e.preventDefault()
  }

  const q = query.trim()
  const hits = (results ?? []).reduce((n, r) => n + r.matches.length, 0)
  let index = -1
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="search-dialog" role="dialog" aria-label="Search all pages" onKeyDown={onKeyDown}>
        <input ref={input} type="search" placeholder="Search all pages" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search all pages" />
        <div className="search-summary">
          {!q ? 'Words in any order, in titles and text.' : !results ? 'Searching…' : results.length ? `${results.length} page${results.length === 1 ? '' : 's'}, ${hits} line${hits === 1 ? '' : 's'} · ↑↓ ↵` : `No page contains “${q}”.`}
        </div>
        <div className="search-list" ref={list}>
          {(results ?? []).map((r) => {
            const pageIndex = ++index
            return (
              <div key={r.url} className="search-page">
                <div
                  className={`search-title${selected === pageIndex ? ' selected' : ''}`}
                  onMouseEnter={() => setSelected(pageIndex)}
                  onClick={() => choose(items[pageIndex])}
                >
                  <Highlight text={r.title} query={q} />
                  {showVersion && <span className="search-version">{r.component} {r.version}</span>}
                </div>
                {r.matches.map((m) => {
                  const i = ++index
                  return (
                    <div
                      key={m.line}
                      className={`search-line${selected === i ? ' selected' : ''}`}
                      onMouseEnter={() => setSelected(i)}
                      onClick={() => choose(items[i])}
                      title={`Line ${m.line}`}
                    >
                      <Highlight text={m.text} query={q} />
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function Highlight ({ text, query }: { text: string; query: string }) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return <>{text}</>
  const rx = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return <span className="search-text">{text.split(rx).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</span>
}
