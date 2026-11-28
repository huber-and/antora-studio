'use strict'

// Antora generator extension used only by golden.ts. At navigationBuilt every page has been
// converted by Antora itself and the navigation is built; capture both and stop the generator, so
// no UI composition happens and nothing is published.
module.exports.register = function () {
  this.once('navigationBuilt', ({ contentCatalog, navigationCatalog }) => {
    const pages = new Map()
    for (const page of contentCatalog.getPages((p) => p.out && p.mediaType === 'text/html')) {
      const { component, version, module, relative } = page.src
      pages.set(`${version}@${component}:${module}:${relative}`, page.contents.toString())
    }
    const navigation = []
    for (const { name, versions } of contentCatalog.getComponents()) {
      for (const cv of versions) navigation.push({ component: name, version: cv.version, tree: navigationCatalog.getNavigation(name, cv.version) ?? [] })
    }
    globalThis.__antoraGolden = { pages, navigation }
    this.stop()
  })
}
