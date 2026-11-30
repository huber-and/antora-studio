// Recently opened playbooks, newest first, kept in the application data directory (chapter 7).
// Only paths and site titles are stored, no content.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { RecentProject } from '../shared/api'

export const MAX_RECENT = 10

/** Moves `entry` to the front, without duplicates, at most MAX_RECENT entries. */
export function remember (list: RecentProject[], entry: RecentProject): RecentProject[] {
  return [entry, ...list.filter((r) => r.playbook !== entry.playbook)].slice(0, MAX_RECENT)
}

export function forget (list: RecentProject[], playbook: string): RecentProject[] {
  return list.filter((r) => r.playbook !== playbook)
}

/** Reads the list; a missing or broken file is an empty list. */
export function readRecent (file: string): RecentProject[] {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    if (!Array.isArray(data)) return []
    return data
      .filter((r) => r && typeof r.playbook === 'string')
      .map((r) => ({ playbook: r.playbook, ...(typeof r.title === 'string' ? { title: r.title } : {}) }))
      .slice(0, MAX_RECENT)
  } catch {
    return []
  }
}

export function writeRecent (file: string, list: RecentProject[]): void {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(list, null, 2))
  renameSync(tmp, file)
}

/** Entries whose playbook still exists. */
export function existing (list: RecentProject[]): RecentProject[] {
  return list.filter((r) => existsSync(r.playbook))
}
