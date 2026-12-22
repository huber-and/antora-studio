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

import { useEffect, useRef, useState } from 'react'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { TableKit } from '@tiptap/extension-table'
import { AsciidocExtensions, AsciidocRaw, serialize } from 'tiptap-asciidoc'
import { SITE_ORIGIN, type VisualDocument } from '../../../shared/api'

type Props = {
  docKey: string
  path: string
  text: string
  onChange (text: string): void
}

/**
 * Visual editing with tiptap-asciidoc (ADR-11). The page is parsed in the main process; editable
 * blocks become Tiptap nodes, everything else is an island rendered by Antora. Every change is
 * serialised back to AsciiDoc, which keeps all untouched blocks byte for byte.
 */
export function VisualEditor ({ docKey, path, text, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<Editor | null>(null)
  const emitted = useRef<string | null>(null)
  const latest = useRef(onChange)
  latest.current = onChange
  const [stats, setStats] = useState<{ editable: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Our own serialisation coming back as `text` needs no re-parse.
    if (editor.current && text === emitted.current) return
    let cancelled = false
    window.studio.visualDocument(path, text).then(
      (visual) => {
        if (cancelled || !host.current) return
        editor.current?.destroy()
        emitted.current = text
        setStats({ editable: visual.editable, total: visual.total })
        setError(null)
        editor.current = new Editor({
          element: host.current,
          extensions: [
            StarterKit.configure({ link: { openOnClick: false } }),
            TableKit,
            ...AsciidocExtensions.filter((e) => e !== AsciidocRaw),
            AsciidocRaw.configure({ render: (source: string) => islandHtml(visual, source) }),
          ],
          content: visual.doc as any,
          // A node type missing from the schema would otherwise leave an empty editor without a word.
          enableContentCheck: true,
          onContentError: ({ error: e }) => setError(`Visual editor cannot show this page: ${e.message}`),
          onUpdate: ({ editor: e }) => {
            const out = serialize(e.getJSON() as any)
            emitted.current = out
            latest.current(out)
          },
        })
      },
      (err) => !cancelled && setError(String(err?.message ?? err))
    )
    return () => {
      cancelled = true
    }
  }, [docKey, path, text])

  useEffect(() => () => editor.current?.destroy(), [])

  return (
    <div className="visual-editor">
      {stats && (
        <div className="visual-stats" title="Blocks outside the visual subset are shown as islands; double click one to edit its source.">
          {stats.editable} of {stats.total} blocks editable visually
        </div>
      )}
      {error && <div className="error">{error}</div>}
      <div className="visual-doc doc" ref={host} />
    </div>
  )
}

/** Island HTML from Antora, made safe for the UI and with links and images pointed at the site. */
function islandHtml (visual: VisualDocument, source: string): string {
  const html = visual.islands[source]
  if (!html || !html.replace(/<[^>]+>/g, '').trim()) {
    return `<pre class="island-source">${source.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)}</pre>`
  }
  const tpl = document.createElement('template')
  tpl.innerHTML = html
  tpl.content.querySelectorAll('script, iframe, object, embed, style, link, meta, base, form').forEach((el) => el.remove())
  const base = `${SITE_ORIGIN}${visual.pageUrl ?? '/'}`
  tpl.content.querySelectorAll('*').forEach((el) => {
    for (const attr of [...el.attributes]) {
      if (/^on/i.test(attr.name)) el.removeAttribute(attr.name)
      else if (/^(src|href|xlink:href)$/i.test(attr.name)) {
        if (/^\s*javascript:/i.test(attr.value)) el.removeAttribute(attr.name)
        else if (attr.name === 'src' && !/^(data:|[a-z]+:)/i.test(attr.value)) el.setAttribute('src', new URL(attr.value, base).href)
      }
    }
  })
  tpl.content.querySelectorAll('a[href]').forEach((a) => a.setAttribute('tabindex', '-1'))
  return tpl.innerHTML
}
