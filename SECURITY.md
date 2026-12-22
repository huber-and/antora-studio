# Security Policy

## Supported Versions

Security fixes go into the next release. There are no backports to earlier versions: with a
single maintainer, a backport branch would be a promise that could not be kept reliably.

| Version | Supported |
| :--- | :--- |
| latest release on [GitHub](https://github.com/huber-and/antora-studio/releases) | ✅ |
| any earlier version | ❌ upgrade to the latest |

## Reporting a Vulnerability

Please report security issues **privately**, not as a public issue:

> **[Report a vulnerability](https://github.com/huber-and/antora-studio/security/advisories/new)**

This uses GitHub's private vulnerability reporting. Only the maintainer sees the report, and it
can be turned into a published advisory once a fix is available.

What helps in a report: the affected version, the operating system, a minimal project if one is needed, and what an attacker would gain. A proof of concept is welcome but
not required.

What to expect: an acknowledgement within 14 days at the latest, and an honest assessment of when
a fix can happen. This is a single-maintainer project without a paid support commitment. If
something is urgent for you, say so in the report.

Please do not disclose the issue publicly until a fixed version is released, or until we agree
that no fix is needed.

## Threat Model

Antora Studio is a desktop application that opens documentation repositories. It runs no server
and needs no account. What matters is what a repository can do once it is opened.

**Opening a project can run its code.** Playbooks name Asciidoctor extensions
(`asciidoc.extensions`). Antora Studio loads them when it opens the project, as Antora does for a
site build, and they run with the rights of the user. **Only open projects you would also build
with Antora.** Antora generator extensions (`antora.extensions`) run only after the user turns on
*File → Run Generator Extensions*. A way to run project code that neither the playbook's
Asciidoctor extensions nor this setting explains is a security issue.

**Page content must never run scripts.** AsciiDoc allows raw HTML, so rendered pages are treated
as untrusted. The preview is a sandboxed frame with an opaque origin, its Content Security Policy
allows scripts only from Antora Studio's own assets, and the renderer has no Node.js access
(`contextIsolation` and `sandbox` on, `nodeIntegration` off). The visual editor reduces the HTML
it shows for blocks it cannot edit. Content that runs a script, leaves the frame or reaches the
preload API is a security issue.

**File access stays inside the project.** Saving is limited to files in the project's content
sources, and PlantUML includes are resolved to their real path, symbolic links included, before
they are read. Page content that makes Antora Studio read or write outside them is a security
issue.

**Data leaving the machine.** PlantUML is rendered locally. Other diagram types go to the Kroki
server when the playbook enables `asciidoctor-kroki`; the settings can point it to a different
server. PlantUML standard libraries that are not bundled are downloaded once from PlantUML's site,
which sees the library name but no diagram content. Any other way for document content to leave the
machine is a security issue.

**Updates.** Nothing is downloaded or installed without consent. Downloads are checked against
the SHA-512 in the release metadata. The macOS builds carry an ad-hoc signature only and the
Windows builds are unsigned, so this check is only as trustworthy as the GitHub release itself. A
way to install something other than the published release is a security issue.

### Out of scope

* Code that a project's own extensions run after the project was opened, as described above.
* The missing Developer ID signature and notarisation. This is known and documented.
* Vulnerabilities in Antora, Asciidoctor, PlantUML or Electron themselves. Please report those
  upstream. A report here is welcome if Antora Studio makes them reachable.
* Outdated dependencies without a demonstrated impact on this application.
