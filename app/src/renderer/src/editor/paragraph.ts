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
