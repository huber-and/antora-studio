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

// Libraries that start process.execPath as Node.js (unxhr for synchronous requests) must get
// plain Node.js, not a second application instance, when running inside Electron.
import { describe, expect, it } from 'vitest'
import childProcess from 'node:child_process'
import { runSelfAsNode } from '../src/main/node-children'

runSelfAsNode()
const probe = 'console.log(process.env.ELECTRON_RUN_AS_NODE ?? "unset")'

describe('children that start process.execPath', () => {
  it('get ELECTRON_RUN_AS_NODE, in the form unxhr uses (execSync with a quoted path)', () => {
    const out = childProcess.execSync(`"${process.execPath}" -e '${probe}'`, { stdio: ['pipe', 'pipe', 'pipe'] })
    expect(out.toString().trim()).toBe('1')
    expect(childProcess.execFileSync(process.execPath, ['-e', probe]).toString().trim()).toBe('1')
    expect(childProcess.spawnSync(process.execPath, ['-e', probe]).stdout.toString().trim()).toBe('1')
  })

  it('leaves other commands and their environment alone', () => {
    expect(childProcess.execSync('printenv ELECTRON_RUN_AS_NODE || echo unset').toString().trim()).toBe('unset')
    expect(childProcess.execFileSync('/bin/sh', ['-c', 'echo ${ELECTRON_RUN_AS_NODE:-unset}']).toString().trim()).toBe('unset')
  })
})
