# Antora Studio app

Milestone 1: read-only viewer. Open a playbook, browse the navigation tree, see pages rendered live
by Antora's own pipeline (no site build), PlantUML rendered locally, problems per page.

```bash
npm install
npm run dev -- -- --playbook=/path/to/local-playbook.yml   # development, hot reload
npm run build && npx electron . --playbook=/path/to/playbook.yml
npm test          # golden test against Antora (GOLDEN_PLAYBOOKS=/a.yml:/b.yml for more projects)
npm run typecheck
```

Smoke mode (headless end-to-end check, writes a screenshot, prints page info as JSON):

```bash
npx electron . --smoke --playbook=<playbook> --smoke-page=/docs/main/index.html --smoke-out=/tmp/shot.png [--smoke-click-xref]
```

Layout: `src/main` (Antora pipeline, `studio-site` protocol, IPC), `src/preload` (typed
`window.studio` API), `src/renderer` (React UI), `resources/preview` (stylesheet and script of the
preview frame). See the architecture documentation, chapters 5, 6 and 8.
