# Antora Studio

A cross-platform desktop application for reading and editing [Antora](https://antora.org)
documentation projects. It opens an Antora playbook, shows the navigation tree, renders AsciiDoc
pages live without a site build, and lets you edit the source, as text or visually.

**Status:** 0.2 in [`app/`](app/): viewer, source and visual editor, search over all pages. The headless validation spike is in [`spike/`](spike/).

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

Apache License 2.0
