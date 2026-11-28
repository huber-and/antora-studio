// Live-edit scenario (06 Runtime View "Edit with Live Preview", quality scenario F4):
// render a page from unsaved editor text and check that the text shows up, that a broken xref is
// reported, that a cross-component xref resolves, and that the catalog itself stays unchanged.
// Usage: tsx src/edit-smoke.ts <playbook> <page-spec> <xref-to-other-component>
import { openProject } from './project.ts'
import { renderPage } from './render.ts'
import { captureLogs, drain } from './log.ts'
import assert from 'node:assert/strict'

const [playbookPath, spec, crossRef] = process.argv.slice(2)
if (!playbookPath || !spec || !crossRef) throw new Error('usage: edit-smoke.ts <playbook> <page-spec> <xref>')

captureLogs()
const project = await openProject(playbookPath, { attributes: ['kroki-fetch-diagram!'] })
drain()
const page = project.catalog.resolvePage(spec)!
const original = page.contents.toString()

const edited =
  original +
  `\n\n== Spike edit\n\nUnsaved text marker 7f3a.\n\nBroken: xref:does-not-exist.adoc[]\n\nCross: xref:${crossRef}[]\n`
const out = renderPage(project, spec, edited)

assert.ok(out.html.includes('Unsaved text marker 7f3a.'), 'unsaved text is rendered')
assert.ok(
  out.problems.some((p) => /target of xref not found: does-not-exist\.adoc/.test(p.msg)),
  'broken xref is reported: ' + JSON.stringify(out.problems)
)
const target = project.catalog.resolvePage(crossRef, page.src)!
assert.ok(target, `cross-component target exists: ${crossRef}`)
const m = out.html.match(/<p>Cross: <a href="([^"]+)" class="xref page">([^<]+)<\/a><\/p>/)
assert.ok(m, 'cross-component xref rendered as a link')
assert.equal(page.contents.toString(), original, 'catalog entry unchanged')

const again = renderPage(project, spec)
assert.ok(!again.html.includes('Unsaved text marker'), 'saved state renders without the edit')

console.log(
  JSON.stringify(
    { ok: true, renderMs: out.ms, crossLink: { href: m![1], text: m![2], targetUrl: target.pub?.url }, problems: out.problems },
    null,
    2
  )
)
