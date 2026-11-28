# Antora Studio

A cross-platform desktop application for reading and editing [Antora](https://antora.org)
documentation projects. It opens an Antora playbook, shows the navigation tree, renders AsciiDoc
pages live without a site build, and lets you edit the source.

**Status:** design phase. The architecture documentation comes first. No application code yet.

## Architecture documentation

The arc42 documentation lives in [`architecture-docs/`](architecture-docs/) as an Antora
project. Build it locally:

```bash
cd architecture-docs
npm install
npm run build
```

Then open `architecture-docs/target/docs/index.html`.

## License

Apache License 2.0
