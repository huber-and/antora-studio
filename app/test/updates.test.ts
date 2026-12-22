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

// The update check's pure parts: version order, the macOS package in latest-mac.yml, and the
// script that swaps the app bundle after the app has quit (run on scratch directories).
import { describe, expect, it, vi } from 'vitest'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { macZip, newer, SWAP_SCRIPT } from '../src/main/updates'

// vi.mock is hoisted above the imports: the module under test gets no real Electron.
vi.mock('electron', () => ({ app: {}, net: {} }))

describe('versions', () => {
  it('orders a.b.c numerically, a pre-release before its release', () => {
    expect(newer('0.2.0', '0.1.1')).toBe(true)
    expect(newer('v0.10.0', '0.9.9')).toBe(true)
    expect(newer('0.2.0', '0.2.0')).toBe(false)
    expect(newer('0.1.9', '0.2.0')).toBe(false)
    expect(newer('0.2.0', '0.2.0-beta.1')).toBe(true)
    expect(newer('0.2.0-beta.1', '0.2.0')).toBe(false)
  })
})

describe('latest-mac.yml', () => {
  const yml = `version: 0.2.0
files:
  - url: Antora-Studio-0.2.0-arm64-mac.zip
    sha512: AAA==
    size: 1
  - url: Antora-Studio-0.2.0-arm64-mac.dmg
    sha512: BBB==
    size: 2
path: Antora-Studio-0.2.0-arm64-mac.zip
`
  it('finds the zip for the architecture', () => {
    expect(macZip(yml, 'arm64')).toEqual({ url: 'Antora-Studio-0.2.0-arm64-mac.zip', sha512: 'AAA==' })
    expect(macZip(yml, 'x64')).toBeNull()
  })
})

// The script uses macOS tools (ditto); CI runs the tests on Linux.
describe.runIf(process.platform === 'darwin')('bundle swap', () => {
  const run = (env: Record<string, string>) => new Promise<number>((done) => spawn('/bin/sh', ['-c', SWAP_SCRIPT], { env: { ...env, PATH: '/usr/bin:/bin' } }).on('exit', (code) => done(code ?? -1)))

  it('replaces the bundle once the process has exited, and cleans up', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'antora-studio-swap-'))
    const target = join(dir, 'Applications', 'Antora Studio.app')
    const work = join(dir, 'work')
    const fresh = join(work, 'new', 'Antora Studio.app')
    mkdirSync(join(target, 'Contents'), { recursive: true })
    mkdirSync(join(fresh, 'Contents'), { recursive: true })
    writeFileSync(join(target, 'Contents', 'version'), 'old')
    writeFileSync(join(fresh, 'Contents', 'version'), 'new')
    // A process that is still running for a moment: the script waits for it.
    const waiting = spawn('/bin/sleep', ['0.5'])
    const code = await run({ PID: String(waiting.pid), TARGET: target, NEW: fresh, WORK: work, RELAUNCH: '0' })
    expect(code).toBe(0)
    expect(readFileSync(join(target, 'Contents', 'version'), 'utf8')).toBe('new')
    expect(existsSync(`${target}.previous`)).toBe(false)
    expect(existsSync(work)).toBe(false)
  })

  it('keeps the old bundle when the new one cannot be copied', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'antora-studio-swap-'))
    const target = join(dir, 'Antora Studio.app')
    mkdirSync(join(target, 'Contents'), { recursive: true })
    writeFileSync(join(target, 'Contents', 'version'), 'old')
    await run({ PID: '999999', TARGET: target, NEW: join(dir, 'missing.app'), WORK: join(dir, 'work'), RELAUNCH: '0' })
    expect(readFileSync(join(target, 'Contents', 'version'), 'utf8')).toBe('old')
    expect(execFileSync('/bin/ls', [dir]).toString().trim()).toBe('Antora Studio.app')
  })
})
