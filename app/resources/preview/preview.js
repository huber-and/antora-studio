/*
 * Copyright 2026 Andreas Huber
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * @author Andreas Huber
 */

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

  // ---- Preview <-> source (ADR-6, hybrid editing) ---------------------------------------------
  // Present only when the app asks for source lines (?lines=1): blocks carry `studio-line-<n>`.
  var LINE_RX = /(?:^|\s)studio-line-(\d+)(?:\s|$)/

  function lineOf (el) {
    for (var e = el; e && e !== document.body; e = e.parentElement) {
      var m = typeof e.className === 'string' && e.className.match(LINE_RX)
      if (m) return { line: Number(m[1]), el: e }
    }
    return null
  }

  // Click on text (not a link, not a selection): show that place in the editor.
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.detail > 1) return
    if (e.target.closest && e.target.closest('a[href], [contenteditable="true"]')) return
    if (String(window.getSelection() || '')) return
    var hit = lineOf(e.target)
    if (hit) post({ type: 'source', line: hit.line })
  })

  // Double click on a plain paragraph: edit it right here; Enter or leaving it applies the text.
  document.addEventListener('dblclick', function (e) {
    var hit = lineOf(e.target)
    if (!hit || !/(?:^|\s)studio-plain(?:\s|$)/.test(hit.el.className)) return
    var p = hit.el.querySelector('p')
    if (!p || p.isContentEditable) return
    var original = p.innerText
    p.contentEditable = 'true'
    p.classList.add('studio-editing')
    p.focus()
    var done = false
    function finish (apply) {
      if (done) return
      done = true
      p.contentEditable = 'false'
      p.classList.remove('studio-editing')
      var text = p.innerText.replace(/\s+/g, ' ').trim()
      if (apply && text && text !== original.replace(/\s+/g, ' ').trim()) {
        post({ type: 'replace-paragraph', line: hit.line, text: text })
      } else {
        p.innerText = original
      }
    }
    p.addEventListener('keydown', function (k) {
      if (k.key === 'Enter' && !k.shiftKey) { k.preventDefault(); finish(true) }
      if (k.key === 'Escape') { k.preventDefault(); finish(false) }
    })
    p.addEventListener('blur', function () { finish(true) }, { once: true })
  })

  // The editor's cursor moved: bring the matching block into view.
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || !e.data || e.data.type !== 'reveal') return
    var best = null
    var bestLine = -1
    var all = document.querySelectorAll('[class*="studio-line-"]')
    for (var i = 0; i < all.length; i++) {
      var m = all[i].className.match(LINE_RX)
      var n = m ? Number(m[1]) : -1
      if (n <= e.data.line && n >= bestLine) { best = all[i]; bestLine = n }
    }
    if (!best) return
    var r = best.getBoundingClientRect()
    if (r.top < 0 || r.top > window.innerHeight * 0.8) best.scrollIntoView({ block: 'center' })
    var prev = document.querySelector('.studio-reveal')
    if (prev) prev.classList.remove('studio-reveal')
    best.classList.add('studio-reveal')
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

  // Keep the reading position across reloads while the author types (the app passes ?y=).
  var y = Number(new URLSearchParams(location.search).get('y') || 0)
  var scrollTimer = null
  window.addEventListener('scroll', function () {
    if (scrollTimer) return
    scrollTimer = setTimeout(function () {
      scrollTimer = null
      post({ type: 'scroll', y: window.scrollY })
    }, 100)
  })
  if (y) window.scrollTo(0, y)

  post({ type: 'loaded', url: location.origin + location.pathname, title: document.title })
  renderAll().then(function (problems) {
    if (y && blocks.length) window.scrollTo(0, y) // diagrams changed the layout
    post({ type: 'rendered', url: location.origin + location.pathname, diagrams: blocks.length, problems: problems })
  })
})()
