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

import { useEffect, useRef } from 'react'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search'
import { autocompletion, completionKeymap, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'
import type { PageEntry } from '../../../shared/api'
import { asciidoc } from './asciidoc-mode'

type Props = {
  /** Identity of the document; a change replaces the editor state (and its undo history). */
  docKey: string
  text: string
  onChange (text: string): void
  onSave (): void
  /** Where the edited file lives, for shortest xref targets in completion. */
  context?: { component: string; version: string; module: string }
  pages: PageEntry[]
  /** Move the cursor to this 1-based line and focus; `n` changes per request. */
  gotoLine?: { line: number; n: number }
  onCursorLine? (line: number): void
  /** Settings: soft-wrap long lines. */
  lineWrapping?: boolean
}

const wrapping = new Compartment()

const highlight = HighlightStyle.define([
  { tag: t.heading1, fontWeight: '700', fontSize: '1.25em' },
  { tag: [t.heading2, t.heading3, t.heading4, t.heading5, t.heading6], fontWeight: '700' },
  { tag: t.comment, color: 'var(--muted)', fontStyle: 'italic' },
  { tag: t.meta, color: '#8250df' },
  { tag: t.keyword, color: '#cf222e', fontWeight: '600' },
  { tag: [t.link, t.url], color: 'var(--accent)' },
  { tag: t.monospace, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#0a3069' },
  { tag: t.attributeName, color: '#953800' },
  { tag: t.variableName, color: '#953800' },
  { tag: t.labelName, fontStyle: 'italic' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.list, color: '#8250df' },
  { tag: t.special(t.string), backgroundColor: 'rgba(255, 220, 0, 0.25)' },
])

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: 'var(--editor-font-size, 13px)', backgroundColor: 'var(--bg)', color: 'var(--text)' },
  '.cm-scroller': { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', lineHeight: '1.55' },
  '.cm-gutters': { backgroundColor: 'var(--panel)', color: 'var(--muted)', borderRight: '1px solid var(--line)' },
  '.cm-activeLine': { backgroundColor: 'rgba(127, 127, 127, 0.08)' },
  '&.cm-focused': { outline: 'none' },
})

/** xref: completion from the content catalog, shortest valid resource ID first. */
function xrefCompletion (getPages: () => PageEntry[], getContext: () => Props['context']) {
  return (ctx: CompletionContext): CompletionResult | null => {
    const m = ctx.matchBefore(/xref:[^\s\[]*/)
    if (!m) return null
    const here = getContext()
    const options = getPages().map((p) => {
      let id = p.relative
      if (!here || p.component !== here.component || p.version !== here.version) id = `${p.version}@${p.component}:${p.module}:${p.relative}`
      else if (p.module !== here.module) id = `${p.module}:${p.relative}`
      return { label: `xref:${id}[]`, apply: `xref:${id}[]`, detail: p.title, type: 'text' }
    })
    return { from: m.from, options, validFor: /^xref:[^\s\[]*$/ }
  }
}

export function Editor ({ docKey, text, onChange, onSave, context, pages, gotoLine, onCursorLine, lineWrapping = true }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef({ onChange, onSave, pages, context, onCursorLine })
  latest.current = { onChange, onSave, pages, context, onCursorLine }

  useEffect(() => {
    const state = EditorState.create({
      doc: text,
      extensions: [
        lineNumbers(),
        history(),
        drawSelection(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        wrapping.of(lineWrapping ? EditorView.lineWrapping : []),
        asciidoc,
        syntaxHighlighting(highlight),
        theme,
        autocompletion({ override: [xrefCompletion(() => latest.current.pages, () => latest.current.context)] }),
        keymap.of([
          { key: 'Mod-s', preventDefault: true, run: () => (latest.current.onSave(), true) },
          ...completionKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...defaultKeymap,
          indentWithTab,
        ]),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) latest.current.onChange(u.state.doc.toString())
          if (u.selectionSet && u.view.hasFocus) {
            latest.current.onCursorLine?.(u.state.doc.lineAt(u.state.selection.main.head).number)
          }
        }),
      ],
    })
    view.current = new EditorView({ state, parent: host.current! })
    return () => view.current?.destroy()
    // A new document gets a fresh editor; `text` changes from typing must not recreate it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey])

  useEffect(() => {
    view.current?.dispatch({ effects: wrapping.reconfigure(lineWrapping ? EditorView.lineWrapping : []) })
  }, [lineWrapping, docKey])

  // External replacement of the text (reload from disk) without recreating the editor.
  useEffect(() => {
    const v = view.current
    if (v && v.state.doc.toString() !== text) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text } })
    }
  }, [text])

  useEffect(() => {
    const v = view.current
    if (!v || !gotoLine) return
    const line = v.state.doc.line(Math.min(Math.max(gotoLine.line, 1), v.state.doc.lines))
    v.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: 'center' }) })
    v.focus()
  }, [gotoLine])

  return <div className="editor" ref={host} />
}
