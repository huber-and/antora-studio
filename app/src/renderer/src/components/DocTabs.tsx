import type { Doc } from '../App'

type Props = {
  docs: Record<string, Doc>
  active: string | null
  onSelect (path: string): void
  onClose (path: string): void
  onSave (path: string): void
  onSaveAll (): void
}

export function DocTabs ({ docs, active, onSelect, onClose, onSave, onSaveAll }: Props) {
  const entries = Object.entries(docs)
  if (!entries.length) return null
  const activeDirty = !!active && docs[active] && docs[active].text !== docs[active].saved
  const dirtyCount = entries.filter(([, d]) => d.text !== d.saved).length
  return (
    <div className="doc-bar">
    <div className="doc-tabs" role="tablist">
      {entries.map(([path, doc]) => {
        const dirty = doc.text !== doc.saved
        const name = doc.file.label.split(':').pop()
        return (
          <div key={path} role="tab" aria-selected={path === active} className={`doc-tab${path === active ? ' active' : ''}`} title={path}>
            <button className="doc-tab-name" onClick={() => onSelect(path)}>
              {dirty && <span className="dirty" aria-label="unsaved">●</span>} {name}
            </button>
            <button className="doc-tab-close" aria-label={`Close ${name}`} onClick={() => onClose(path)}>
              ×
            </button>
          </div>
        )
      })}
    </div>
    <div className="doc-actions">
      <button disabled={!activeDirty} onClick={() => active && onSave(active)} title="Save (⌘S / Ctrl+S)">
        Save
      </button>
      {dirtyCount > 1 && (
        <button onClick={onSaveAll} title="Save all changed files">
          Save all ({dirtyCount})
        </button>
      )}
    </div>
    </div>
  )
}
