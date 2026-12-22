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

/** Draws PlantUML in a hidden, sandboxed frame of the site scheme: the UI itself runs no engine. */
let frame: Promise<HTMLIFrameElement> | undefined
let next = 0

function diagramFrame (): Promise<HTMLIFrameElement> {
  frame ??= new Promise((resolve) => {
    const el = document.createElement('iframe')
    el.setAttribute('sandbox', 'allow-scripts')
    el.title = 'PlantUML'
    el.hidden = true
    el.addEventListener('load', () => resolve(el), { once: true })
    el.src = 'studio-site://app/diagram.html'
    document.body.append(el)
  })
  return frame
}

/** `data` and `context` as the PlantUML extension writes them. Rejects for an invalid diagram. */
export async function drawPlantuml (data: string, context: string): Promise<string> {
  const el = await diagramFrame()
  const id = ++next
  return await new Promise((resolve, reject) => {
    const finish = (svg?: string) => {
      clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      if (svg) resolve(svg)
      else reject(new Error('PlantUML cannot draw this diagram'))
    }
    const onMessage = (e: MessageEvent) => {
      if (e.source !== el.contentWindow || e.data?.source !== 'antora-studio-diagram' || e.data.id !== id) return
      finish(e.data.failed ? undefined : String(e.data.svg))
    }
    const timer = setTimeout(finish, 60_000)
    window.addEventListener('message', onMessage)
    el.contentWindow!.postMessage({ type: 'plantuml', id, data, context }, '*')
  })
}

/** An SVG as an image: as such it can neither run scripts nor load anything. */
export const svgImage = (svg: string) => `<img alt="" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}">`
