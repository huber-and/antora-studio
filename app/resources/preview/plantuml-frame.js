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

// PlantUML in a frame of the site scheme (ADR-9). Used by the preview (preview.js) and by the
// hidden frame that draws diagrams for the visual editor (studio-site://app/diagram.html).
;(function () {
  'use strict'
  var APP = 'studio-site://app/'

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

  var engine = null

  function load () {
    engine = engine || loadScript(APP + 'plantuml/viz-global.js').then(function () { return import(APP + 'plantuml/plantuml.js') })
    return engine
  }

  // One diagram at a time: the engine and the include context are shared.
  var last = Promise.resolve()

  /** Draws a diagram given as in the placeholder of the PlantUML extension (both Base64). */
  window.studioPlantuml = function (data, context) {
    var run = last.then(load).then(function (plantuml) {
      var source = decode(data)
      // The same text can include other files on another page, and an included file can change.
      var key = /^\s*!include/m.test(source) ? null : source
      var hit = key && cache.get(key)
      if (hit) return hit
      currentContext = context
      return new Promise(function (resolve) {
        plantuml.renderToString(source.split('\n'), function (svg) { resolve({ svg: svg }) }, function (msg) { resolve({ error: msg }) })
      }).then(function (r) {
        var result = { source: source, svg: r.svg, error: r.error, failed: !r.svg || ERROR_RX.test(r.svg) }
        if (key && !result.failed) cache.set(key, result)
        return result
      })
    })
    last = run.catch(function () {})
    return run
  }

  // Requests of the visual editor; the preview's parent sends none.
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || !e.data || e.data.type !== 'plantuml') return
    window.studioPlantuml(e.data.data, e.data.context).then(
      function (r) { return { svg: r.svg, failed: r.failed } },
      function () { return { failed: true } }
    ).then(function (r) {
      window.parent.postMessage({ source: 'antora-studio-diagram', id: e.data.id, svg: r.svg, failed: r.failed }, '*')
    })
  })
})()
