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

import { useEffect, useState } from 'react'
import type { Settings, UpdateStatus } from '../../../shared/api'

type Props = { settings: Settings; onClose (): void }

const TABS = ['General', 'Editor', 'Rendering', 'Updates'] as const
type Tab = (typeof TABS)[number]
let lastTab: Tab = 'General'

/** File → Settings (Antora Studio → Settings on macOS). Every change applies at once. */
export function SettingsDialog ({ settings, onClose }: Props) {
  const [version, setVersion] = useState('')
  const [update, setUpdate] = useState<UpdateStatus>({ state: 'idle' })
  const [kroki, setKroki] = useState(settings.krokiServerUrl)
  const [tab, setTab] = useState<Tab>(lastTab)
  useEffect(() => {
    lastTab = tab
  }, [tab])
  useEffect(() => {
    window.studio.appVersion().then(setVersion)
    window.studio.updateStatus().then(setUpdate)
    return window.studio.onUpdateStatus(setUpdate)
  }, [])
  const set = (changes: Partial<Settings>) => void window.studio.setSettings(changes)
  const krokiValid = kroki.trim() === '' || /^https?:\/\/\S+$/.test(kroki.trim())

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="settings-dialog" role="dialog" aria-label="Settings" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <nav className="settings-tabs" role="tablist" aria-orientation="vertical">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'selected' : ''} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </nav>
        <div className="settings-pane">
        <header>
          <h2>{tab}</h2>
          <button onClick={onClose} aria-label="Close">Done</button>
        </header>

        {tab === 'General' && <section>
          <label className="row">
            <input type="checkbox" checked={settings.reopenLastProject} onChange={(e) => set({ reopenLastProject: e.target.checked })} />
            Open the last project at start
          </label>
          <label className="row">
            Appearance
            <select value={settings.theme} onChange={(e) => set({ theme: e.target.value as Settings['theme'] })}>
              <option value="system">Like the system</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
        </section>}

        {tab === 'Editor' && <section>
          <label className="row">
            Open pages in
            <select value={settings.defaultEditor} onChange={(e) => set({ defaultEditor: e.target.value as Settings['defaultEditor'] })}>
              <option value="source">Source</option>
              <option value="visual">Visual</option>
            </select>
          </label>
          <label className="row">
            Font size
            <input type="number" min={9} max={32} value={settings.editorFontSize} onChange={(e) => set({ editorFontSize: Number(e.target.value) })} />
          </label>
          <label className="row">
            <input type="checkbox" checked={settings.lineWrapping} onChange={(e) => set({ lineWrapping: e.target.checked })} />
            Wrap long lines
          </label>
        </section>}

        {tab === 'Rendering' && <section>
          <label className="row stacked">
            Kroki server
            <input
              type="url"
              placeholder="As in the playbook (kroki-server-url)"
              value={kroki}
              className={krokiValid ? '' : 'invalid'}
              onChange={(e) => setKroki(e.target.value)}
              onBlur={() => krokiValid && kroki.trim() !== settings.krokiServerUrl && set({ krokiServerUrl: kroki.trim() })}
            />
            <span className="hint">For example a local container, http://localhost:8000. Diagram sources go to this server.</span>
          </label>
          <label className="row">
            <input type="checkbox" checked={settings.generatorExtensions} onChange={(e) => set({ generatorExtensions: e.target.checked })} />
            Run the playbook's generator extensions (up to navigationBuilt)
          </label>
          <span className="hint">Extensions run with your rights. Only for repositories you trust. Changes reload the project.</span>
        </section>}

        {tab === 'Updates' && <section>
          <label className="row">
            <input type="checkbox" checked={settings.updateCheck === 'on'} onChange={(e) => set({ updateCheck: e.target.checked ? 'on' : 'off' })} />
            Look for a new version at start
          </label>
          <div className="row">
            <span>Antora Studio {version}</span>
            <button onClick={() => void window.studio.checkForUpdates()} disabled={update.state === 'checking' || update.state === 'downloading'}>
              Check Now
            </button>
          </div>
          <span className="hint">{describe(update)}</span>
        </section>}
        </div>
      </div>
    </div>
  )
}

function describe (u: UpdateStatus): string {
  switch (u.state) {
    case 'checking': return 'Asking GitHub for the latest release …'
    case 'current': return 'This is the latest version.'
    case 'available': return `Version ${u.version} is available.`
    case 'downloading': return `Downloading ${u.version} … ${u.progress != null ? Math.round(u.progress * 100) + ' %' : ''}`
    case 'ready': return `Version ${u.version} is installed when Antora Studio quits.`
    case 'manual': return `Version ${u.version} is available on the release page.`
    case 'error': return `Update check failed: ${u.message}`
    default: return 'The app asks GitHub for the latest release. Nothing is installed without your consent.'
  }
}
