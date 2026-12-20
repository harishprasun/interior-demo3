/* boot.js: runs synchronously in <head>.
   1) host lock (stops copies served from other domains or opened offline)
   2) frame-busting (no clickjacking; only our own admin may frame the site)
   3) resolves the customer demo key and applies the cached theme before first paint */
(function () {
  'use strict';
  var C = window.SITE_CONFIG || {}, S = C.security || {}, d = document.documentElement;
  d.className = d.className.replace('no-js', 'js');

  function hostAllowed() {
    var p = location.protocol, h = location.hostname.toLowerCase();
    if (p === 'file:') return !!S.allowFileProtocol;
    if (p !== 'https:' && p !== 'http:') return false;
    return (S.allowedHosts || []).some(function (a) {
      a = String(a).toLowerCase();
      if (a.indexOf('*.') === 0) { var base = a.slice(2); return h === base || h.slice(-(base.length + 1)) === '.' + base; }
      return h === a;
    });
  }
  var ok = hostAllowed();
  var framed = false;
  try { framed = window.top !== window.self; } catch (e) { framed = true; }
  if (framed) {
    var sameOrigin = false;
    try { sameOrigin = window.top.location.origin === location.origin; } catch (e) { sameOrigin = false; }
    if (!sameOrigin) { ok = false; try { window.top.location = location.href; } catch (e) {} }
  }
  window.__KD_LOCKED = !ok;
  if (!ok) {
    d.className += ' locked';
    // Wipe the page: an unlicensed copy shows nothing useful.
    document.addEventListener('DOMContentLoaded', function () {
      var b = document.body; while (b.firstChild) b.removeChild(b.firstChild);
      var box = document.createElement('div'); box.className = 'lockscreen';
      var inner = document.createElement('div');
      var h = document.createElement('h1'); h.textContent = 'This copy of the website is not licensed.';
      var p = document.createElement('p'); p.textContent = 'The design, code and photographs are protected. Please visit the official website.';
      inner.appendChild(h); inner.appendChild(p); box.appendChild(inner); b.appendChild(box);
      Array.prototype.forEach.call(document.querySelectorAll('link[rel=stylesheet]:not([href*="styles.css"])'), function (l) { l.remove(); });
    });
    return;
  }

  // ---- demo key: validated, then remembered on this device ----
  var KEY_RE = /^[a-z0-9][a-z0-9-]{3,47}$/;
  var key = '';
  try {
    var q = new URLSearchParams(location.search).get((C.tenants || {}).param || 'demo');
    if (q !== null) {
      q = q.trim().toLowerCase();
      if (KEY_RE.test(q)) { key = q; localStorage.setItem('kd.key', q); }
      else if (q === '' || q === 'reset') { localStorage.removeItem('kd.key'); }
    }
    if (!key) { var s = localStorage.getItem('kd.key') || ''; if (KEY_RE.test(s)) key = s; }
  } catch (e) {}
  window.__KD_KEY = key;

  // ---- paint cached theme immediately (prevents colour flash) ----
  try {
    var cached = key ? JSON.parse(sessionStorage.getItem('kd.t.' + key) || 'null') : null;
    var th = (cached && cached.theme) || null;
    if (th) {
      var map = { bg: '--bg', bg2: '--bg-2', surface: '--surface', ink: '--ink', ink2: '--ink-2', accent: '--accent', accentInk: '--accent-ink', line: '--line' };
      for (var k in map) if (/^#[0-9a-fA-F]{3,8}$/.test(th[k] || '')) d.style.setProperty(map[k], th[k]);
    }
    if (!key || cached) d.className += ' ok';
  } catch (e) { d.className += ' ok'; }
  // never stay hidden: reveal after 1.5 s even if data is slow
  setTimeout(function () { if (d.className.indexOf(' ok') < 0) d.className += ' ok'; }, 1500);
})();
