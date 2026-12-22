# Antora Studio

A cross-platform desktop application for reading and editing [Antora](https://antora.org)
documentation projects. It opens an Antora playbook, shows the navigation tree, renders AsciiDoc
pages live without a site build, and lets you edit the source, as text or visually.

![Antora Studio: navigation tree, AsciiDoc source editor and live preview](docs/images/source-editor.png)

**[Download](https://github.com/huber-and/antora-studio/releases/latest)** for macOS (Apple Silicon), Windows and Linux.

<details>
<summary>Visual editor</summary>

![Antora Studio: visual editor next to the live preview; blocks it cannot edit visually stay as AsciiDoc source](docs/images/visual-editor.png)

</details>

**Status:** 0.2 in [`app/`](app/): viewer, source and visual editor, search over all pages. The headless validation spike is in [`spike/`](spike/).

## Why

Much documentation is now drafted with AI, and a person still has to read and correct it. Running
a full Antora build for every review round is slow. Antora Studio renders each page the way the
site will show it, cross-references, includes and diagrams included, as soon as you open it, and
you fix what you find right there.

## Workflow: from AsciiDoc to the team wiki

Antora Studio grew out of [Atlassian Tools](https://github.com/huber-and/atlassian-tools), whose
publisher now lives on as [Docs Publisher](https://github.com/huber-and/docs-publisher): the
architecture documentation is written once in AsciiDoc but should end up in the team's wiki, where
the wiki search finds it together with the manually written pages.

1. **Write and review** the Antora project in Antora Studio, without a site build.
2. **Publish** it to the wiki with the
   [Docs Publisher](https://github.com/huber-and/docs-publisher) Maven plugin or CLI: the
   navigation becomes the page tree, and unchanged pages are left untouched. Today the target is
   Confluence Cloud; XWiki, a European alternative to Confluence, is the next output.

## Architecture documentation

**[Read the site](https://huber-and.github.io/antora-studio/)**. The arc42 documentation lives in [`architecture-docs/`](architecture-docs/) as an Antora
project and is deployed to GitHub Pages on every change on `main`. Build it locally:

```bash
cd architecture-docs
npm install
npm run build
```

Then open `architecture-docs/target/docs/index.html`.

## License

Apache License 2.0. The licences of the software it contains are listed in
[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).
