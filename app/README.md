# Antora Studio app

Milestones 1 and 2: open a playbook, browse the navigation tree, see pages rendered live
by Antora's own pipeline (no site build), PlantUML rendered locally, problems per page; edit pages and nav files with a live
preview of unsaved text, save atomically, follow changes on disk. *File → Open Recent* (and the
start screen) lists the last ten playbooks; the list is kept in `recent-projects.json` in the
application data directory. *Reload Project* keeps the page shown (and its scroll position) if it
still exists after the reload.

Since 0.2: *File → Open* also takes a single `antora.yml` (a playbook for it is generated in the
application data directory); playbooks with remote Git content sources open, their pages read
only; *File → Run Generator Extensions* runs the playbook's Antora extensions up to
`navigationBuilt` (off by default, ADR-7); *Edit → Find in Project* (⇧⌘F) searches the text of all
pages (without AsciiDoc markup) in a dialog and shows the page of a hit (with the editor open, at its line).

Settings (*Antora Studio → Settings…*, ⌘, on macOS; *File → Settings…* elsewhere): reopen the last
project, appearance, editor font size, line wrapping and default editor, a Kroki server override,
generator extensions, and the update check (asked once at the first start; *Check for Updates…*
in the app or Help menu). Updates are installed only after consent (ADR-12).

```bash
npm install
npm run dev -- -- --playbook=/path/to/local-playbook.yml   # development, hot reload
npm run build && npx electron . --playbook=/path/to/playbook.yml
npm test          # golden test against Antora (GOLDEN_PLAYBOOKS=/a.yml:/b.yml for more projects)
npm run typecheck
```

Smoke mode (headless end-to-end check, writes a screenshot, prints page info as JSON):

```bash
npx electron . --smoke --playbook=<playbook> --smoke-page=/docs/main/index.html --smoke-out=/tmp/shot.png [--smoke-click-xref] [--smoke-edit=<scratch-root>] [--smoke-inplace] [--smoke-visual] [--smoke-reload] [--smoke-search=<query>] [--smoke-settings] [--generator-extensions]
# menu check: opens File → Open Recent's first entry; keeps the list in a scratch data directory
npx electron . --user-data-dir=/tmp/studio-data --smoke --smoke-menu --playbook=<playbook>
# start screen (no playbook): screenshot only
npx electron . --user-data-dir=/tmp/studio-data --smoke --smoke-menu --smoke-out=/tmp/start.png
```

Layout: `src/main` (Antora pipeline, `studio-site` protocol, IPC), `src/preload` (typed
`window.studio` API), `src/renderer` (React UI), `resources/preview` (stylesheet and script of the
preview frame). See the architecture documentation, chapters 5, 6 and 8.

## Installers

`npm run dist` builds installers into `dist/` for the current platform: macOS `.dmg`/`.zip`,
Windows NSIS installer and portable `.exe`, Linux `AppImage`/`.deb`. CI builds all three on every
push; a tag `v*` publishes them as a GitHub release.

The macOS build has an **ad-hoc signature only** (no Apple Developer ID, not notarised). macOS
therefore refuses the first start ("cannot be opened because Apple cannot check it"). Either allow
it once under *System Settings → Privacy & Security → Open Anyway*, or remove the quarantine flag:

```bash
xattr -dr com.apple.quarantine "/Applications/Antora Studio.app"
```

Version 0.1.0 had no valid signature at all and is reported as "damaged" on Apple Silicon; use
0.1.1 or later.
