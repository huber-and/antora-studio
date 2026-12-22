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

  function renderAll () {
    if (!blocks.length) return Promise.resolve([])
    var problems = []
    return blocks.reduce(function (chain, el) {
      return chain.then(function () {
        return window.studioPlantuml(el.getAttribute('data-source'), el.getAttribute('data-context'))
      }).then(function (r) {
        var target = el.querySelector('.content')
        target.innerHTML = r.svg || ''
        if (!r.failed) return
        el.classList.add('studio-plantuml-error')
        if (!r.svg) target.textContent = 'PlantUML: ' + r.error
        problems.push({ level: 'error', msg: 'PlantUML: ' + (r.error || firstLine(r.source) + ' failed to render') })
      })
    }, Promise.resolve())
      .then(function () { return problems }, function (e) {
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
