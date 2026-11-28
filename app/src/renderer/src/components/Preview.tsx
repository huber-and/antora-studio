import { useEffect, useRef } from 'react'
import type { Problem } from '../../../shared/api'

export type PreviewEvent =
  | { type: 'loaded'; url: string; title?: string }
  | { type: 'rendered'; url: string; diagrams: number; problems?: Problem[] }
  | { type: 'external'; href: string }

type Props = {
  src: string
  /** Changes when the app (not a link inside the frame) asks for a page. */
  reloadToken: number
  onEvent (ev: PreviewEvent): void
}

/**
 * The page preview: a frame on the project's site scheme. Links inside it navigate the frame
 * itself, so `src` is only pushed when the app asks for a page (reloadToken), not on every
 * navigation the frame reports back.
 */
export function Preview ({ src, reloadToken, onEvent }: Props) {
  const frame = useRef<HTMLIFrameElement>(null)
  const latestSrc = useRef(src)
  latestSrc.current = src

  useEffect(() => {
    if (frame.current) frame.current.src = latestSrc.current
  }, [reloadToken])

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
