// Runs inside the preview frame (studio-site://site/...). The page CSP allows scripts only from
// studio-site://app, so this is the only code that can run here; project content cannot.
;(function () {
  'use strict'
  var APP = 'studio-site://app/'

  function post (msg) {
    window.parent.postMessage(Object.assign({ source: 'antora-studio-preview' }, msg), '*')
  }

  // External links open in the system browser; links inside the site navigate this frame.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null
    if (!a) return
    var href = a.href
    if (/^(https?|mailto):/i.test(href)) {
      e.preventDefault()
      post({ type: 'external', href: href })
    }
  })

  // ---- PlantUML (ADR-9) ----------------------------------------------------------------------
  var blocks = Array.prototype.slice.call(document.querySelectorAll('.studio-plantuml'))

  function decode (b64) {
    var bin = atob(b64)
    var bytes = new Uint8Array(bin.length)
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new TextDecoder().decode(bytes)
  }

  function loadScript (src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script')
      s.src = src
      s.onload = resolve
      s.onerror = function () { reject(new Error('cannot load ' + src)) }
      document.head.appendChild(s)
    })
  }

  // Errors come back as an SVG too; success is decided from the content.
  var ERROR_RX = /cannot include|Syntax Error|An error has occured|Cannot find/i
  var cache = new Map()
  var currentContext = null

  window.PLANTUML_STDLIB_BASE = APP + 'stdlib/'
  window.PLANTUML_FILE_LOADER = function (path, from, ok, err) {
    var url = 'studio-site://include/?path=' + encodeURIComponent(path) + '&ctx=' + encodeURIComponent(currentContext || '')
    fetch(url)
      .then(function (r) { return r.text().then(function (t) { if (!r.ok) throw new Error(t); return t }) })
      .then(function (t) { ok(path, t) }, function (e) { err(String(e.message || e)) })
  }

  function renderAll () {
    if (!blocks.length) return Promise.resolve([])
    return loadScript(APP + 'plantuml/viz-global.js')
      .then(function () { return import(APP + 'plantuml/plantuml.js') })
      .then(function (engine) {
        var problems = []
        return blocks.reduce(function (chain, el) {
          return chain.then(function () {
            var source = decode(el.getAttribute('data-source'))
            currentContext = el.getAttribute('data-context')
            var target = el.querySelector('.content')
            var hit = cache.get(source)
            var done = hit
              ? Promise.resolve(hit)
              : new Promise(function (resolve) {
                engine.renderToString(source.split('\n'), function (svg) { resolve({ svg: svg }) }, function (msg) { resolve({ error: msg }) })
              })
            return done.then(function (r) {
              var failed = !r.svg || ERROR_RX.test(r.svg)
              if (!failed) cache.set(source, r)
              target.innerHTML = r.svg || ''
              if (failed) {
                el.classList.add('studio-plantuml-error')
                if (!r.svg) target.textContent = 'PlantUML: ' + r.error
                problems.push({ level: 'error', msg: 'PlantUML: ' + (r.error || firstLine(source) + ' failed to render') })
              }
            })
          })
        }, Promise.resolve()).then(function () { return problems })
      })
      .catch(function (e) {
        return [{ level: 'error', msg: 'PlantUML engine: ' + (e.message || e) }]
      })
  }

  function firstLine (s) {
    return (s.split('\n').filter(function (l) { return l.trim() })[0] || 'diagram').slice(0, 80)
  }

  post({ type: 'loaded', url: location.href, title: document.title })
  renderAll().then(function (problems) {
    post({ type: 'rendered', url: location.href, diagrams: blocks.length, problems: problems })
  })
})()
