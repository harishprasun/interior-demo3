/* navigation.js: desktop mega menu + dropdown, mobile drawer with accordions,
   active-page state. Keyboard: Enter/Space opens, Escape closes, arrows move. */
(function () {
  'use strict';
  if (window.__KD_LOCKED) return;
  var D = document;
  var $$ = function (s, c) { return Array.prototype.slice.call((c || D).querySelectorAll(s)); };
  var PAGE = D.body.getAttribute('data-page') || 'home';

  // ---------- active state ----------
  $$('[data-nav]').forEach(function (a) {
    var n = a.getAttribute('data-nav');
    if (PAGE === n || (n !== 'home' && PAGE.indexOf(n + '/') === 0) || (n === 'contact' && /^(privacy-policy|terms-and-conditions|sitemap)$/.test(PAGE))) a.setAttribute('aria-current', 'page');
  });

  // ---------- desktop menus ----------
  var openBtn = null;
  function panelOf(btn) { return D.getElementById(btn.getAttribute('aria-controls')); }
  function close(btn, focus) {
    if (!btn) return;
    btn.setAttribute('aria-expanded', 'false'); var p = panelOf(btn); if (p) p.classList.remove('open');
    if (focus) btn.focus();
    if (openBtn === btn) openBtn = null;
  }
  function open(btn) {
    if (openBtn && openBtn !== btn) close(openBtn);
    btn.setAttribute('aria-expanded', 'true'); var p = panelOf(btn); if (p) p.classList.add('open'); openBtn = btn;
  }
  $$('.nav-desk button.nav-top').forEach(function (btn) {
    var li = btn.parentNode, timer;
    btn.addEventListener('click', function () { btn.getAttribute('aria-expanded') === 'true' ? close(btn) : open(btn); });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); open(btn); var f = panelOf(btn).querySelector('a'); if (f) f.focus(); }
    });
    // hover intent for mouse users
    li.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { clearTimeout(timer); timer = setTimeout(function () { open(btn); }, 90); } });
    li.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { clearTimeout(timer); timer = setTimeout(function () { close(btn); }, 180); } });
    var panel = panelOf(btn);
    panel.addEventListener('keydown', function (e) {
      var links = $$('a', panel), i = links.indexOf(D.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); links[(i + 1) % links.length].focus(); }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); links[(i - 1 + links.length) % links.length].focus(); }
      if (e.key === 'Home') { e.preventDefault(); links[0].focus(); }
      if (e.key === 'End') { e.preventDefault(); links[links.length - 1].focus(); }
    });
    panel.addEventListener('focusout', function (e) { if (!li.contains(e.relatedTarget)) close(btn); });
  });
  D.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (openBtn) close(openBtn, true); if (drawer.classList.contains('open')) closeDrawer(); } });
  D.addEventListener('click', function (e) { if (openBtn && !openBtn.parentNode.contains(e.target)) close(openBtn); });

  // ---------- mobile drawer ----------
  var drawer = D.getElementById('drawer'), burger = D.querySelector('.hdr .burger'), lastY = 0;
  function trap(e) {
    if (e.key !== 'Tab') return;
    var f = $$('a[href]:not([hidden]),button:not([hidden])', drawer).filter(function (x) { return x.offsetParent !== null; });
    if (!f.length) return;
    if (e.shiftKey && D.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && D.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }
  function openDrawer() {
    lastY = scrollY; drawer.classList.add('open'); burger.setAttribute('aria-expanded', 'true');
    D.body.classList.add('no-scroll'); D.body.style.setProperty('top', -lastY + 'px'); D.body.style.setProperty('position', 'fixed'); D.body.style.setProperty('width', '100%');
    drawer.addEventListener('keydown', trap);
    setTimeout(function () { var c = drawer.querySelector('[data-close].burger'); if (c) c.focus(); }, 50);
  }
  function closeDrawer() {
    drawer.classList.remove('open'); burger.setAttribute('aria-expanded', 'false');
    D.body.classList.remove('no-scroll'); D.body.style.removeProperty('top'); D.body.style.removeProperty('position'); D.body.style.removeProperty('width');
    window.scrollTo(0, lastY); drawer.removeEventListener('keydown', trap); burger.focus({ preventScroll: true });
  }
  if (burger && drawer) {
    burger.addEventListener('click', openDrawer);
    $$('[data-close]', drawer).forEach(function (b) { b.addEventListener('click', closeDrawer); });
    $$('a', drawer).forEach(function (a) { a.addEventListener('click', function () { if (a.getAttribute('href').indexOf('#') !== 0) closeDrawer(); }); });
    $$('.m-acc', drawer).forEach(function (b) {
      b.addEventListener('click', function () {
        var open = b.getAttribute('aria-expanded') === 'true';
        $$('.m-acc', drawer).forEach(function (o) { if (o !== b) { o.setAttribute('aria-expanded', 'false'); D.getElementById(o.getAttribute('aria-controls')).classList.remove('open'); } });
        b.setAttribute('aria-expanded', String(!open)); D.getElementById(b.getAttribute('aria-controls')).classList.toggle('open', !open);
      });
    });
    matchMedia('(min-width: 1100px)').addEventListener('change', function (m) { if (m.matches && drawer.classList.contains('open')) closeDrawer(); });
  }
})();
