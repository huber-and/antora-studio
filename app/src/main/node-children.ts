// Some libraries start `process.execPath` as a Node.js child process. unxhr does it for every
// synchronous HTTP request (asciidoctor-kroki fetching a diagram, for example). In Electron,
// process.execPath is the application itself: each such call started a second Antora Studio
// instance in its initial state and blocked the first one waiting for it. These calls get
// ELECTRON_RUN_AS_NODE=1, so the binary runs as plain Node.js. Only commands that start
// process.execPath are touched; Chromium's own helper processes are not started this way.
import childProcess from 'node:child_process'

type Options = { env?: NodeJS.ProcessEnv } | undefined

const asNode = <T extends Options>(options: T): T => ({ ...(options ?? {}), env: { ...(options?.env ?? process.env), ELECTRON_RUN_AS_NODE: '1' } }) as unknown as T

const startsSelf = (command: unknown) => {
  if (typeof command !== 'string') return false
  const c = command.trimStart()
  return c === process.execPath || c.startsWith(`"${process.execPath}"`) || c.startsWith(`'${process.execPath}'`) || c.startsWith(`${process.execPath} `)
}

export function runSelfAsNode (): void {
  const cp = childProcess as any
  if (cp.__antoraStudioPatched) return
  cp.__antoraStudioPatched = true
  for (const name of ['exec', 'execSync'] as const) {
    const original = cp[name]
    cp[name] = function (command: string, ...rest: any[]) {
      if (!startsSelf(command)) return original.call(this, command, ...rest)
      // exec(command[, options][, callback]), execSync(command[, options])
      if (typeof rest[0] === 'function') return original.call(this, command, asNode(undefined), ...rest)
      return original.call(this, command, asNode(rest[0]), ...rest.slice(1))
    }
  }
  for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync'] as const) {
    const original = cp[name]
    cp[name] = function (file: string, ...rest: any[]) {
      if (file !== process.execPath) return original.call(this, file, ...rest)
      const args = Array.isArray(rest[0]) ? [rest.shift()] : []
      const options = rest[0] && typeof rest[0] === 'object' ? rest.shift() : undefined
      return original.call(this, file, ...args, asNode(options), ...rest)
    }
  }
}
