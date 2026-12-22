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

import logger from '@antora/logger'

/** One message Antora or Asciidoctor logged, reduced to what a problems panel needs. */
export type Problem = {
  level: string
  msg: string
  file?: string
  line?: number
}

const LEVELS: Record<number, string> = { 10: 'trace', 20: 'debug', 30: 'info', 40: 'warn', 50: 'error', 60: 'fatal' }

let sink: Problem[] = []

/**
 * Routes Antora's logger into memory instead of stdout. Antora logs through pino; a destination
 * object with a write() method receives each record as one JSON line.
 */
export function captureLogs (): void {
  logger.configure({
    level: 'info',
    format: 'json',
    destination: {
      write (line: string) {
        const rec = JSON.parse(line)
        sink.push({
          level: LEVELS[rec.level] ?? String(rec.level),
          msg: rec.msg,
          file: rec.file?.path,
          line: rec.file?.line,
        })
      },
    },
  })
}

/** Runs fn and returns the problems logged while it ran. */
export function collect<T> (fn: () => T): { result: T; problems: Problem[] } {
  const outer = sink
  sink = []
  try {
    const result = fn()
    return { result, problems: sink }
  } finally {
    outer.push(...sink)
    sink = outer
  }
}

export function drain (): Problem[] {
  const all = sink
  sink = []
  return all
}
