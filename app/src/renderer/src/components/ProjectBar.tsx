import type { ProjectModel } from '../../../shared/api'

type Props = {
  project: ProjectModel | null
  busy: boolean
  cvKey: string
  onOpen (): void
  onReload (): void
  onSelectCv (key: string): void
}

export function ProjectBar ({ project, busy, cvKey, onOpen, onReload, onSelectCv }: Props) {
  return (
    <header className="project-bar">
      <div className="project-title" title={project?.playbook}>
        {project?.siteTitle ?? 'Antora Studio'}
      </div>
      <div className="project-actions">
        <button onClick={onOpen} disabled={busy}>
          {busy ? 'Opening…' : 'Open playbook…'}
        </button>
        {project && (
          <button onClick={onReload} disabled={busy} title="Reload the playbook and all content">
            Reload
          </button>
        )}
      </div>
      {project && project.componentVersions.length > 0 && (
        <select value={cvKey} onChange={(e) => onSelectCv(e.target.value)} aria-label="Component version">
          {project.componentVersions.map((c) => (
            <option key={`${c.version}@${c.component}`} value={`${c.version}@${c.component}`}>
              {c.title} {c.displayVersion}
            </option>
          ))}
        </select>
      )}
    </header>
  )
}
