/* gallery.js: category filters and an accessible lightbox (no libraries). */
(function () {
  'use strict';
  if (window.__KD_LOCKED) return;
  var D = document;
  var $$ = function (s, c) { return Array.prototype.slice.call((c || D).querySelectorAll(s)); };

  // ---------- filters ----------
  $$('.chips').forEach(function (bar) {
    var grid = bar.parentNode.querySelector('[data-filter-grid]'); if (!grid) return;
    var feat = grid.classList.contains('feature');
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-filter]'); if (!b) return;
      var f = b.getAttribute('data-filter');
      $$('[data-filter]', bar).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      $$('.pitem', grid).forEach(function (it) { it.classList.toggle('is-hidden', f !== 'all' && it.getAttribute('data-cat') !== f); });
      if (feat) grid.classList.toggle('feature', f === 'all');
    });
  });

  // ---------- lightbox ----------
  var lb = D.getElementById('lb'); if (!lb) return;
  var img = lb.querySelector('img'), cap = lb.querySelector('figcaption'), list = [], idx = 0, opener = null;
  function visible() { return $$('[data-lb]').filter(function (a) { return a.offsetParent !== null && !a.closest('[hidden]'); }); }
  function show(i) {
    idx = (i + list.length) % list.length; var a = list[idx];
    img.src = a.getAttribute('href'); img.removeAttribute('width'); img.removeAttribute('height');
    var alt = (a.querySelector('img') || {}).alt || a.getAttribute('data-caption') || '';
    img.alt = alt; cap.textContent = a.getAttribute('data-caption') || alt;
  }
  function open(a) {
    if (document.documentElement.classList.contains('editing')) return;
    list = visible(); opener = a; show(list.indexOf(a)); lb.classList.add('open');
    D.body.classList.add('no-scroll'); lb.querySelector('.lb-close').focus();
  }
  function close() { lb.classList.remove('open'); D.body.classList.remove('no-scroll'); img.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='; if (opener) opener.focus(); }
  D.addEventListener('click', function (e) {
    var a = e.target.closest('[data-lb]'); if (!a) return;
    e.preventDefault(); open(a);
  });
  lb.querySelector('.lb-close').addEventListener('click', close);
  lb.querySelector('.lb-prev').addEventListener('click', function () { show(idx - 1); });
  lb.querySelector('.lb-next').addEventListener('click', function () { show(idx + 1); });
  lb.addEventListener('click', function (e) { if (e.target === lb) close(); });
  lb.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') show(idx + 1);
    if (e.key === 'ArrowLeft') show(idx - 1);
    if (e.key === 'Tab') { var f = $$('button', lb); var i = f.indexOf(D.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
  });
  var x0 = null;
  lb.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', function (e) { if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) show(idx + (dx < 0 ? 1 : -1)); x0 = null; });
})();
