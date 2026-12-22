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

/**
 * Replaces the paragraph that starts at the 1-based `line` (up to the next blank line) with
 * `text`, wrapped to the paragraph's original line width so the diff stays readable.
 */
export function replaceParagraph (source: string, line: number, text: string): string {
  const lines = source.split('\n')
  const start = line - 1
  let end = start
  while (end < lines.length && lines[end].trim() !== '') end++
  if (start < 0 || start >= lines.length || end === start) return source
  const width = Math.max(40, ...lines.slice(start, end).map((l) => l.length))
  const wrapped: string[] = []
  let current = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (current && current.length + 1 + word.length > width) {
      wrapped.push(current)
      current = word
    } else current = current ? `${current} ${word}` : word
  }
  if (current) wrapped.push(current)
  return [...lines.slice(0, start), ...wrapped, ...lines.slice(end)].join('\n')
}
