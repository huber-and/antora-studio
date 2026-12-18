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
