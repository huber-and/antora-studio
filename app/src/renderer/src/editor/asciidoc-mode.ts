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

import { StreamLanguage, type StreamParser } from '@codemirror/language'

// A small AsciiDoc mode for CodeMirror 6 (ADR-6): the constructs authors scan for, not a full
// parser. Rendering fidelity comes from the preview, which runs Antora's own pipeline.

type State = {
  /** Delimiter of the open delimited block (----, ...., ++++, ////, |===, ====, ****, ____), if any. */
  block: string | null
  /** The block's content is verbatim (listing, literal, passthrough, comment). */
  verbatim: boolean
  /** Inside the document header (title line seen, no blank line yet). */
  header: boolean
  lineStart: boolean
}

const VERBATIM = /^(-{4,}|\.{4,}|\+{4,}|\/{4,})\s*$/
const COMPOUND = /^(={4,}|\*{4,}|_{4,}|[|!,:]={3,})\s*$/

const parser: StreamParser<State> = {
  name: 'asciidoc',
  startState: () => ({ block: null, verbatim: false, header: false, lineStart: true }),
  copyState: (s) => ({ ...s }),
  blankLine: (s) => {
    s.header = false
  },

  token (stream, state) {
    const sol = stream.sol()

    // Inside a verbatim block everything is literal until the matching delimiter.
    if (state.block && state.verbatim) {
      if (sol && stream.string.trimEnd() === state.block) {
        stream.skipToEnd()
        state.block = null
        state.verbatim = false
        return 'meta'
      }
      stream.skipToEnd()
      return state.block.startsWith('/') ? 'comment' : 'monospace'
    }

    if (sol) {
      const line = stream.string
      const verbatim = line.match(VERBATIM)
      if (verbatim) {
        stream.skipToEnd()
        state.block = verbatim[1]
        state.verbatim = true
        return 'meta'
      }
      const compound = line.match(COMPOUND)
      if (compound) {
        stream.skipToEnd()
        state.block = state.block === compound[1] ? null : compound[1]
        return 'meta'
      }
      if (stream.match(/^\/\/(?!\/).*$/)) return 'comment'
      if (stream.match(/^=\s+\S.*$/)) {
        state.header = true
        return 'heading1'
      }
      const heading = stream.match(/^(={2,6})\s+\S.*$/) as RegExpMatchArray | null
      if (heading) return `heading${Math.min(heading[1].length, 6)}`
      if (stream.match(/^:[\w-]+!?:/)) {
        return 'attributeName'
      }
      if (stream.match(/^\[[^\]]*\]\s*$/)) return 'meta' // block attribute line
      if (stream.match(/^\.(?=[^.\s])/)) {
        stream.skipToEnd()
        return 'labelName' // block title
      }
      if (stream.match(/^(NOTE|TIP|IMPORTANT|WARNING|CAUTION):\s/)) return 'keyword'
      if (stream.match(/^\s*(\*+|-|\.+|\d+\.)\s/)) return 'list'
      if (stream.match(/^(include|image|video|audio|toc|ifdef|ifndef|ifeval|endif|plantuml)::[^\[]*\[[^\]]*\]\s*$/)) return 'keyword'
    }

    // Inline constructs.
    if (stream.match(/^(xref|link|mailto|image|footnote|kbd|btn|menu|pass|stem|latexmath|asciimath):[^\s\[]*\[/)) {
      stream.skipTo(']') ? stream.next() : stream.skipToEnd()
      return 'link'
    }
    if (stream.match(/^<<[^>]+>>/)) return 'link'
    if (stream.match(/^https?:\/\/[^\s\[<]+/)) return 'url'
    if (stream.match(/^\{[\w-]+\}/)) return 'variableName'
    if (stream.match(/^`[^`]+`/)) return 'monospace'
    if (stream.match(/^\*\*[^*]+\*\*/) || stream.match(/^\*[^*\s][^*]*\*(?!\w)/)) return 'strong'
    if (stream.match(/^__[^_]+__/) || stream.match(/^_[^_\s][^_]*_(?!\w)/)) return 'emphasis'
    if (stream.match(/^#[^#\s][^#]*#/)) return 'special'

    stream.next()
    // Fast-forward over plain text.
    while (!stream.eol() && !/[`*_#<{xlmifhkbpsa]/.test(stream.peek()!)) stream.next()
    return state.header ? 'meta' : null
  },
}

export const asciidoc = StreamLanguage.define(parser)
