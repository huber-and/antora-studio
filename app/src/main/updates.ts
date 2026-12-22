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

// Update check (settings: updateCheck). Asks GitHub for the latest release; nothing is
// downloaded or installed without the user's consent.
//
// How a new version gets installed depends on the package:
// * macOS (zip): Squirrel.Mac, which electron-updater uses, only accepts Developer ID signed apps.
//   The builds are ad-hoc signed, so the app downloads the zip itself, checks its SHA-512 against
//   latest-mac.yml and the bundle's signature, identifier and version, and replaces itself when
//   it quits.
// * Windows installer (NSIS) and Linux AppImage: electron-updater, which checks the SHA-512 from
//   latest.yml / latest-linux.yml and installs when the app quits.
// * Anything else (portable exe, deb, an unpacked development build): the release page is opened.
import { app, net } from 'electron'
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { UpdateStatus } from '../shared/api'

export const REPOSITORY = 'huber-and/antora-studio'
const RELEASES = `https://github.com/${REPOSITORY}/releases`

/** a.b.c comparison; pre-release suffixes count as older than the release. */
export function newer (candidate: string, current: string): boolean {
  const parse = (v: string) => {
    const [main, pre] = v.replace(/^v/, '').split('-', 2)
    return { nums: main.split('.').map((n) => parseInt(n, 10) || 0), pre: pre ?? null }
  }
  const a = parse(candidate)
  const b = parse(current)
  for (let i = 0; i < 3; i++) {
    if ((a.nums[i] ?? 0) !== (b.nums[i] ?? 0)) return (a.nums[i] ?? 0) > (b.nums[i] ?? 0)
  }
  if (a.pre === b.pre) return false
  return b.pre !== null && (a.pre === null || a.pre > b.pre)
}

/** The zip entry of latest-mac.yml for this architecture: file name and base64 SHA-512. */
export function macZip (yml: string, arch: string): { url: string; sha512: string } | null {
  const entries = [...yml.matchAll(/-\s+url:\s*(\S+)\s*\n\s+sha512:\s*(\S+)/g)].map((m) => ({ url: m[1], sha512: m[2] }))
  const zips = entries.filter((e) => e.url.endsWith('.zip'))
  return zips.find((e) => e.url.includes(`-${arch}-`)) ?? (arch === 'x64' ? zips.find((e) => !/arm64/.test(e.url)) ?? null : null)
}

type Kind = 'mac' | 'updater' | 'manual'

function installKind (): Kind {
  if (!app.isPackaged) return 'manual'
  if (process.platform === 'darwin') return /\.app\/Contents\/MacOS\//.test(process.execPath) && !process.execPath.includes('/AppTranslocation/') ? 'mac' : 'manual'
  if (process.platform === 'win32') return process.env.PORTABLE_EXECUTABLE_FILE ? 'manual' : 'updater'
  if (process.platform === 'linux') return process.env.APPIMAGE ? 'updater' : 'manual'
  return 'manual'
}

type Hooks = {
  status (s: UpdateStatus): void
  progress (fraction: number | null): void
  /** Asks the user; resolves to the chosen button index. */
  ask (message: string, detail: string, buttons: string[]): Promise<number>
  openExternal (url: string): void
  /** Quits the app (asking about unsaved changes); returns false when the user cancelled. */
  quit (): void
}

/**
 * Replaces the bundle $TARGET with $NEW once process $PID has exited; on failure the old bundle
 * is put back. Then removes $WORK and, with RELAUNCH=1, opens the app again.
 */
export const SWAP_SCRIPT = [
  'while kill -0 "$PID" 2>/dev/null; do sleep 0.2; done',
  'rm -rf "$TARGET.previous"',
  'if mv "$TARGET" "$TARGET.previous" && /usr/bin/ditto "$NEW" "$TARGET"; then rm -rf "$TARGET.previous"; else rm -rf "$TARGET"; mv "$TARGET.previous" "$TARGET"; fi',
  'rm -rf "$WORK"',
  'if [ "$RELAUNCH" = 1 ]; then /usr/bin/open "$TARGET"; fi',
].join('\n')

export class Updater {
  private latest: { version: string; url: string } | null = null
  private macPending: { app: string; relaunch: boolean } | null = null
  private electronUpdater: any = null
  private busy = false
  private status: UpdateStatus = { state: 'idle' }

  constructor (private readonly hooks: Hooks) {}

  current (): UpdateStatus {
    return this.status
  }

  private set (s: UpdateStatus): void {
    this.status = s
    this.hooks.status(s)
  }

  /** Looks for a new version. `interactive`: also tells the user when there is none. */
  async check (interactive: boolean): Promise<void> {
    if (this.busy) return
    if (this.status.state === 'ready') return this.offerRestart()
    this.busy = true
    this.set({ state: 'checking' })
    try {
      const res = await net.fetch(`https://api.github.com/repos/${REPOSITORY}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
      const release = (await res.json()) as { tag_name: string; html_url: string }
      const version = release.tag_name.replace(/^v/, '')
      if (!newer(version, app.getVersion())) {
        this.set({ state: 'current' })
        if (interactive) await this.hooks.ask(`Antora Studio ${app.getVersion()} is up to date.`, '', ['OK'])
        return
      }
      this.latest = { version, url: release.html_url }
      await this.offer()
    } catch (err) {
      this.set({ state: 'error', message: (err as Error).message })
      if (interactive) await this.hooks.ask('Checking for updates failed.', (err as Error).message, ['OK'])
    } finally {
      this.busy = false
    }
  }

  private async offer (): Promise<void> {
    const { version, url } = this.latest!
    const kind = installKind()
    if (kind === 'manual') {
      this.set({ state: 'manual', version, url })
      const choice = await this.hooks.ask(`Antora Studio ${version} is available.`, `Installed: ${app.getVersion()}. This copy cannot update itself; the release page has the installers.`, ['Open Release Page', 'Later'])
      if (choice === 0) this.hooks.openExternal(url)
      return
    }
    this.set({ state: 'available', version })
    const choice = await this.hooks.ask(
      `Antora Studio ${version} is available.`,
      `Installed: ${app.getVersion()}. It is downloaded now and installed when Antora Studio restarts. Unsaved changes are asked for first.`,
      ['Download and Install', 'Release Notes', 'Later']
    )
    if (choice === 1) this.hooks.openExternal(url)
    if (choice !== 0) return
    this.set({ state: 'downloading', version, progress: 0 })
    try {
      if (kind === 'mac') await this.downloadMac(version)
      else await this.downloadWithElectronUpdater(version)
    } catch (err) {
      this.hooks.progress(null)
      this.set({ state: 'error', message: (err as Error).message })
      await this.hooks.ask('The update could not be downloaded.', (err as Error).message, ['OK'])
      return
    }
    this.hooks.progress(null)
    this.set({ state: 'ready', version })
    await this.offerRestart()
  }

  private async offerRestart (): Promise<void> {
    if (this.status.state !== 'ready') return
    const choice = await this.hooks.ask(`Antora Studio ${this.status.version} is ready.`, 'Restart now to install it, or later: it is installed when you quit.', ['Restart Now', 'Later'])
    if (choice !== 0) return
    if (this.macPending) {
      this.macPending.relaunch = true
      this.hooks.quit()
    } else this.electronUpdater?.quitAndInstall(false, true)
  }

  // ---- macOS ------------------------------------------------------------------------------------
  private async downloadMac (version: string): Promise<void> {
    const base = `${RELEASES}/download/v${version}`
    const yml = await (await net.fetch(`${base}/latest-mac.yml`)).text()
    const entry = macZip(yml, process.arch)
    if (!entry) throw new Error(`No macOS ${process.arch} package in release ${version}.`)
    const res = await net.fetch(`${base}/${entry.url}`)
    if (!res.ok || !res.body) throw new Error(`Download failed: ${res.status}`)
    const total = Number(res.headers.get('content-length')) || 0
    const chunks: Buffer[] = []
    let received = 0
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(Buffer.from(value))
      received += value.length
      if (total) {
        this.hooks.progress(received / total)
        this.set({ state: 'downloading', version, progress: received / total })
      }
    }
    const zip = Buffer.concat(chunks)
    if (createHash('sha512').update(zip).digest('base64') !== entry.sha512) throw new Error('The download does not match its SHA-512 checksum.')
    const dir = mkdtempSync(join(tmpdir(), 'antora-studio-update-'))
    writeFileSync(join(dir, 'update.zip'), zip)
    execFileSync('/usr/bin/ditto', ['-x', '-k', join(dir, 'update.zip'), join(dir, 'new')])
    const bundle = readdirSync(join(dir, 'new')).find((n) => n.endsWith('.app'))
    if (!bundle) throw new Error('The package contains no application.')
    const fresh = join(dir, 'new', bundle)
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', fresh])
    const plist = (key: string) => execFileSync('/usr/bin/defaults', ['read', join(fresh, 'Contents', 'Info.plist'), key]).toString().trim()
    const current = (key: string) => execFileSync('/usr/bin/defaults', ['read', join(this.bundlePath(), 'Contents', 'Info.plist'), key]).toString().trim()
    if (plist('CFBundleIdentifier') !== current('CFBundleIdentifier')) throw new Error('The package is a different application.')
    if (plist('CFBundleShortVersionString') !== version) throw new Error(`The package has version ${plist('CFBundleShortVersionString')}, expected ${version}.`)
    this.macPending = { app: fresh, relaunch: false }
  }

  private bundlePath (): string {
    return dirname(dirname(dirname(process.execPath)))
  }

  /** Called on will-quit: replaces the bundle once this process has exited. */
  installOnQuit (): void {
    if (!this.macPending || !existsSync(this.macPending.app)) return
    const target = this.bundlePath()
    spawn('/bin/sh', ['-c', SWAP_SCRIPT], {
      detached: true,
      stdio: 'ignore',
      env: { PID: String(process.pid), TARGET: target, NEW: this.macPending.app, WORK: dirname(dirname(this.macPending.app)), RELAUNCH: this.macPending.relaunch ? '1' : '0', PATH: '/usr/bin:/bin' },
    }).unref()
    this.macPending = null
  }

  // ---- Windows installer, AppImage --------------------------------------------------------------
  private async downloadWithElectronUpdater (version: string): Promise<void> {
    const { autoUpdater } = await import('electron-updater')
    this.electronUpdater = autoUpdater
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('download-progress', (p: { percent: number }) => {
      this.hooks.progress(p.percent / 100)
      this.set({ state: 'downloading', version, progress: p.percent / 100 })
    })
    const result = await autoUpdater.checkForUpdates()
    if (!result?.isUpdateAvailable) throw new Error('The update server offers no newer version.')
    await autoUpdater.downloadUpdate()
  }

}
