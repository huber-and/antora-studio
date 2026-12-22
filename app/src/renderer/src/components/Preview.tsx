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

import { useEffect, useRef, type MutableRefObject } from 'react'
import type { Problem } from '../../../shared/api'

export type PreviewEvent =
  | { type: 'loaded'; url: string; title?: string }
  | { type: 'rendered'; url: string; diagrams: number; problems?: Problem[] }
  | { type: 'external'; href: string }
  | { type: 'scroll'; y: number }
  | { type: 'source'; line: number }
  | { type: 'replace-paragraph'; line: number; text: string }

type Props = {
  src: string
  /** Changes when the app (not a link inside the frame) asks for a page. */
  reloadToken: number
  /** Scroll position to restore after a reload, e.g. while the author types. */
  scrollY: MutableRefObject<number>
  /** Ask the page to mark blocks with source lines (editing mode). */
  sourceLines: boolean
  /** Bring the block for this source line into view; `n` changes per request. */
  reveal?: { line: number; n: number }
  onEvent (ev: PreviewEvent): void
}

/**
 * The page preview: a frame on the project's site scheme. Links inside it navigate the frame
 * itself, so `src` is only pushed when the app asks for a page (reloadToken), not on every
 * navigation the frame reports back.
 */
export function Preview ({ src, reloadToken, scrollY, sourceLines, reveal, onEvent }: Props) {
  const frame = useRef<HTMLIFrameElement>(null)
  const latestSrc = useRef(src)
  latestSrc.current = src

  useEffect(() => {
    // The query is ignored by the site handler; it forces a reload and carries the scroll position.
    if (frame.current) {
      frame.current.src = `${latestSrc.current}?r=${reloadToken}&y=${Math.round(scrollY.current)}${sourceLines ? '&lines=1' : ''}`
    }
  }, [reloadToken, scrollY, sourceLines])

  useEffect(() => {
    if (reveal) frame.current?.contentWindow?.postMessage({ type: 'reveal', line: reveal.line }, '*')
  }, [reveal])

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      const data = e.data
      if (!data || data.source !== 'antora-studio-preview') return
      onEvent(data as PreviewEvent)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [onEvent])

  // allow-scripts runs only what the page CSP permits: Antora Studio's own preview script. No
  // allow-same-origin: the frame gets an opaque origin and cannot reach the UI or its storage.
  return <iframe ref={frame} className="preview" title="Page preview" sandbox="allow-scripts" />
}
