// Startup script for the app's hidden browser view. It runs after SystemJS's small loader (s.min.js) and loads the
// engine in pieces: each piece (and each font) is asked of the app by name the first time a tool needs it, so the
// view starts fast and only what a tool uses is ever read. Everything comes from the app's own files.
;(function () {
  var BASE = 'https://stackit.local/e/', waits = {}, n = 0
  function post(m) { var s = JSON.stringify(m); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else window.parent.postMessage(s, '*') }
  function un(b64) { var bin = atob(b64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u }
  /** Asks the app for one of its files: kind is 'chunk' (a piece of the engine) or 'font'. Resolves to the bytes. */
  window.__stackitAsk = function (kind, name) {
    return new Promise(function (ok, fail) { var id = ++n; waits[id] = { ok: ok, fail: fail }; post({ need: kind, name: name, req: id }) })
  }
  function onMsg(raw) {
    if (typeof raw !== 'string' || raw.indexOf('{"give":') !== 0) return
    var m = JSON.parse(raw), w = waits[m.give]; if (!w) return
    delete waits[m.give]
    if (typeof m.b64 === 'string') w.ok(un(m.b64)); else w.fail(new Error(m.error || 'A file the tools need is missing'))
  }
  window.addEventListener('message', function (e) { onMsg(e.data) })
  document.addEventListener('message', function (e) { onMsg(e.data) }) // Android's WebView delivers here
  var proto = System.constructor.prototype
  proto.instantiate = function (url) {
    var loader = this
    return window.__stackitAsk('chunk', url.slice(BASE.length)).then(function (u) {
      (0, eval)(new TextDecoder().decode(u) + '\n//# sourceURL=' + url)
      return loader.getRegister(url)
    })
  }
  System.import(BASE + 'engine.js').catch(function (e) { post({ bootError: String((e && e.message) || e) }) })
})()
