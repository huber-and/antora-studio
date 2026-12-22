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
import type { NavNode } from '../../../shared/api'

type Props = { tree: NavNode[]; activeUrl: string | null; onSelect (url: string): void }

export function NavTree ({ tree, activeUrl, onSelect }: Props) {
  return (
    <nav className="nav-tree">
      {tree.map((root, i) => (
        <div key={i} className="nav-root">
          {root.title && <div className="nav-heading">{root.title}</div>}
          <NavList items={root.items ?? (root.url ? [root] : [])} activeUrl={activeUrl} onSelect={onSelect} depth={0} />
        </div>
      ))}
    </nav>
  )
}

function NavList ({ items, activeUrl, onSelect, depth }: { items: NavNode[]; activeUrl: string | null; onSelect (url: string): void; depth: number }) {
  return (
    <ul className="nav-list">
      {items.map((item, i) => (
        <NavItem key={i} item={item} activeUrl={activeUrl} onSelect={onSelect} depth={depth} />
      ))}
    </ul>
  )
}

function contains (item: NavNode, url: string | null): boolean {
  if (!url) return false
  return item.url === url || (item.items ?? []).some((child) => contains(child, url))
}

function NavItem ({ item, activeUrl, onSelect, depth }: { item: NavNode; activeUrl: string | null; onSelect (url: string): void; depth: number }) {
  const hasChildren = !!item.items?.length
  const [open, setOpen] = useState(depth < 1 || contains(item, activeUrl))
  const expanded = open || contains(item, activeUrl)
  const active = item.url === activeUrl
  const label = item.title ?? item.url ?? '(untitled)'

  return (
    <li className={`nav-item${active ? ' active' : ''}`}>
      <div className="nav-row" style={{ paddingLeft: `${depth * 0.9 + 0.25}rem` }}>
        {hasChildren ? (
          <button className="toggle" aria-label={expanded ? 'Collapse' : 'Expand'} onClick={() => setOpen(!expanded)}>
            {expanded ? '▾' : '▸'}
          </button>
        ) : (
          <span className="toggle-spacer" />
        )}
        {item.type === 'internal' && item.url ? (
          <a href="#" onClick={(e) => (e.preventDefault(), onSelect(item.url!))}>
            {label}
          </a>
        ) : item.type === 'external' && item.url ? (
          <a href="#" className="external" onClick={(e) => (e.preventDefault(), window.studio.openExternal(item.url!))}>
            {label} ↗
          </a>
        ) : (
          <span className="nav-text">{label}</span>
        )}
      </div>
      {hasChildren && expanded && <NavList items={item.items!} activeUrl={activeUrl} onSelect={onSelect} depth={depth + 1} />}
    </li>
  )
}
