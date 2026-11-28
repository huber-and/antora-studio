# Headless spike

Validates the riskiest assumptions of the architecture documentation before any UI work:
ADR-2 (playbook as entry point), ADR-3 (Antora packages as libraries), ADR-4 (Antora's loader for
rendering), ADR-8 (header-only loading) and ADR-9 (local PlantUML).

```bash
npm install
npm run nav -- <playbook>                     # navigation tree as JSON
npm run render -- <playbook> <page-spec>      # one page as HTML plus problems
npm run golden -- <playbook> [-a attr] [-x regex]
npm run edit -- <playbook> <page-spec> <xref-to-other-component>
npm run typecheck
```

`golden` runs Antora's real site generator up to `navigationBuilt`, stops it there (nothing is
composed or published), and compares navigation, every converted page and every warning with the
spike's output. Run it from the documentation repository's directory, because some playbooks
resolve `ui.bundle.url` against the working directory. `-x` strips markup that an Antora generator
extension adds after conversion (ADR-7: those are not run).

The PlantUML test runs in Chromium, not Node: open `browser/plantuml.html` through a local static
server rooted at this directory.

## Results (2026-11-28, Antora 3.2.3, Node 26.13)

| Project | Component versions | Pages | Nav diffs | Page diffs | Problems Antora / spike | Antora until nav | Spike open | Render avg / max |
|---|---|---|---|---|---|---|---|---|
| `antora-studio/architecture-docs` | 1 | 22 | 0 | 0 | 0 / 0 | 1.1 s | 24 ms | 2 / 5 ms |
| project A architecture | 2 | 106 | 0 | 0 ¹ | 34 / 34 | 2.5 s | 85 ms | 11 / 27 ms |
| project B architecture (4 local repositories) | 4 | 202 | 0 | 0 ¹ | 213 / 213 | 7.1 s | 154 ms | 20 / 615 ms |

¹ After stripping `<span class="jira">KEY</span>`, which an issue-key generator extension adds
at `documentsConverted` (61 and 50 pages). Without `-x`, exactly those pages differ.

Golden runs used `-a 'kroki-fetch-diagram!'`, so Kroki diagrams are compared as URLs and no
diagram source was sent anywhere.

Edit scenario (`edit-smoke.ts`, a page of project A): unsaved text renders, a broken xref is
reported (`target of xref not found`, file but no line number), a cross-component xref resolves to
`../../../server-architecture/4.0/05/overall_system.html` with the target's title, and the
catalog entry is unchanged. 54 ms.

PlantUML (`browser/plantuml.html`, `@plantuml/core` 1.2026.10 in Chromium):

| Case | Result |
|---|---|
| Sequence, class (Graphviz layout), component | OK, 48 ms cold, 3–23 ms warm |
| C4 system context (same include pattern as project B) with `!include https://raw.githubusercontent.com/...C4_Context.puml` | **Fails**: "cannot include". URL includes do not reach `PLANTUML_FILE_LOADER`. |
| Same diagram, include rewritten to `!include <C4/C4_Context>` | OK, 208–477 ms (stdlib fetched from plantuml.github.io) |
| Local `!include inc/common.puml` via `PLANTUML_FILE_LOADER` | OK |

The engine needs a DOM. It fails under plain Node (`window`/`document is not defined`) and, per
PlantUML's own documentation, in a Web Worker. Errors are rendered as an SVG as well, so success
must be detected from the SVG content, not from the callback.
