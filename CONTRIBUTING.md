# Contributing

Thanks for looking. Issues, questions and pull requests are all welcome, including "this page looks
different on my Antora site", which is the most useful kind of report for this project.

## Building

Requirements: **Node.js 24** (the version CI uses) and npm.

```bash
cd app
npm ci
npm run dev -- -- --playbook=/path/to/local-playbook.yml
```

`npm run dist` builds the installers for the current platform. [`app/README.md`](app/README.md)
describes all commands, the smoke mode and the source layout.

| Directory | What it holds |
| :--- | :--- |
| `app` | the application: `src/main` (Antora pipeline, protocol, IPC), `src/preload`, `src/renderer` (React UI) |
| `architecture-docs` | the arc42 documentation, an Antora project and also the test project |
| `spike` | the early experiments behind the architecture decisions; not part of the application |

The visual editor's AsciiDoc round trip lives in its own repository,
[tiptap-asciidoc](https://github.com/huber-and/tiptap-asciidoc).

## Tests

```bash
(cd architecture-docs && npm ci)   # once: the golden test runs Antora on this project
cd app
npm run typecheck
npm test
```

The golden test compares Antora Studio's navigation and pages with those of Antora's own site
generator. To check more projects, set `GOLDEN_PLAYBOOKS=/a.yml:/b.yml`. New behaviour gets a test
in the same pull request.

## Code style

* TypeScript without semicolons, two spaces, single quotes, matching the surrounding code.
* Comments explain *why*, and name the architecture decision (ADR) or quality scenario they follow.
* Apache 2.0 licence header in every new source file; copy it from a neighbouring file.

## Two things to keep in mind

**The preview must match the site.** Pages go through Antora's own packages. Please do not
reimplement something Antora already does.

**Project content is untrusted in the preview.** Do not loosen the frame's sandbox, the Content
Security Policy or the `webPreferences`. [SECURITY.md](SECURITY.md) explains the model.

If a change affects the architecture, please update the matching chapter in `architecture-docs` in
the same pull request.

## Pull requests

* one topic per pull request, so it can be reviewed and reverted on its own,
* `npm run typecheck` and `npm test` green before you open it,
* commit messages in the imperative mood, first line under about 72 characters, and a body that
  explains the reasoning when the change is not obvious.

CI runs the same checks and CodeQL on every pull request.
Changes that touch only documentation skip the build.

By contributing you agree that your contribution is licensed under the Apache License 2.0. Please report
security issues privately, see [SECURITY.md](SECURITY.md).
