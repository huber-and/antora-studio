# Antora Studio app

Milestones 1 and 2: open a playbook, browse the navigation tree, see pages rendered live
by Antora's own pipeline (no site build), PlantUML rendered locally, problems per page; edit pages and nav files with a live
preview of unsaved text, save atomically, follow changes on disk.

```bash
npm install
npm run dev -- -- --playbook=/path/to/local-playbook.yml   # development, hot reload
npm run build && npx electron . --playbook=/path/to/playbook.yml
npm test          # golden test against Antora (GOLDEN_PLAYBOOKS=/a.yml:/b.yml for more projects)
npm run typecheck
```

Smoke mode (headless end-to-end check, writes a screenshot, prints page info as JSON):

```bash
npx electron . --smoke --playbook=<playbook> --smoke-page=/docs/main/index.html --smoke-out=/tmp/shot.png [--smoke-click-xref] [--smoke-edit=<scratch-root>]
```

Layout: `src/main` (Antora pipeline, `studio-site` protocol, IPC), `src/preload` (typed
`window.studio` API), `src/renderer` (React UI), `resources/preview` (stylesheet and script of the
preview frame). See the architecture documentation, chapters 5, 6 and 8.

## Installers

`npm run dist` builds installers into `dist/` for the current platform: macOS `.dmg`/`.zip`,
Windows NSIS installer and portable `.exe`, Linux `AppImage`/`.deb`. CI builds all three on every
push; a tag `v*` publishes them as a GitHub release.

The macOS build is **not signed** yet. On first start macOS refuses it. Open it with right click →
*Open*, or remove the quarantine flag:

```bash
xattr -dr com.apple.quarantine "/Applications/Antora Studio.app"
```

