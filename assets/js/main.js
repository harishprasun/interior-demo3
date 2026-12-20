/* main.js: loads the customer profile, applies business details, theme,
   content edits, media, section and page visibility, then runs the
   page behaviours (animations, video, enquiry form, map, protection).
   Every value from data files is written with textContent or validated
   attributes. innerHTML is never used with data. */
(function () {
  'use strict';
  if (window.__KD_LOCKED) return;
  var C = window.SITE_CONFIG, D = document, html = D.documentElement;
  var ROOT = D.body.getAttribute('data-root') || './';
  var PAGE = D.body.getAttribute('data-page') || 'home';
  var KEY = window.__KD_KEY || '';
  var qs = new URLSearchParams(location.search);
  var EDIT = qs.get('edit') === '1' && window.parent !== window;
  var PREVIEW = qs.get('preview') === '1';
  var KD = window.KD = { root: ROOT, page: PAGE, key: KEY, data: null };
  var $ = function (s, c) { return (c || D).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || D).querySelectorAll(s)); };

  /* ---------------- validation helpers ---------------- */
  var HEX = /^#[0-9a-fA-F]{3,8}$/;
  function str(v, max) { return (typeof v === 'string' || typeof v === 'number') ? String(v).slice(0, max || 2000) : ''; }
  function safeUrl(u, kinds) {
    u = str(u, 600).trim(); if (!u) return '';
    try {
      var x = new URL(u, location.href);
      if ((kinds || ['https:']).indexOf(x.protocol) < 0) return '';
      return x.href;
    } catch (e) { return ''; }
  }
  // media URLs: only files inside this site, blob: previews, or the repo's raw files
  function safeMedia(u) {
    u = str(u, 600).trim(); if (!u) return '';
    if (/^blob:/.test(u) && u.indexOf('blob:' + location.origin) === 0) return u;
    if (/^assets\/[a-zA-Z0-9_\-\/\.]+\.(webp|jpe?g|png|avif|mp4|webm)$/.test(u) && u.indexOf('..') < 0) return ROOT + u;
    if (/^https:\/\/raw\.githubusercontent\.com\/[\w\-\.\/]+\.(webp|jpe?g|png|avif|mp4|webm)$/.test(u)) return u;
    return '';
  }
  KD.safeMedia = safeMedia;
  function digits(v) { return str(v, 30).replace(/[^0-9]/g, ''); }
  function merge(a, b) {
    var o = {}; var k;
    for (k in a) o[k] = a[k];
    for (k in b) if (b[k] !== undefined && b[k] !== null && b[k] !== '') o[k] = b[k];
    return o;
  }

  /* ---------------- load profile ---------------- */
  function loadTenant() {
    if (EDIT) return new Promise(function (res) {
      var done = false;
      window.addEventListener('message', function onMsg(e) {
        if (e.origin !== location.origin || !e.data || e.data.type !== 'kd:data') return;
        if (!done) { done = true; res(e.data.data); }
      });
      window.parent.postMessage({ type: 'kd:hello', page: PAGE }, location.origin);
      setTimeout(function () { if (!done) { done = true; res(null); } }, 3000);
    });
    if (!KEY) return Promise.resolve(null);
    if (PREVIEW) {
      try { var dr = JSON.parse(localStorage.getItem('kd.draft.' + KEY) || 'null'); if (dr) return Promise.resolve(dr); } catch (e) {}
    }
    var cached = null;
    try { cached = JSON.parse(sessionStorage.getItem('kd.t.' + KEY) || 'null'); } catch (e) {}
    if (cached) return Promise.resolve(cached);
    return fetch(ROOT + (C.tenants.path || 'data/t/') + encodeURIComponent(KEY) + '.json', { cache: 'no-cache', credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('profile not found'); return r.json(); })
      .then(function (j) { try { sessionStorage.setItem('kd.t.' + KEY, JSON.stringify(j)); } catch (e) {} return j; })
      .catch(function () { try { localStorage.removeItem('kd.key'); } catch (e) {} return null; });
  }

  /* ---------------- apply profile ---------------- */
  function apply(t) {
    t = t || {};
    KD.data = t;
    if (t.active === false && !EDIT) {
      var mn = $('#main'); while (mn.firstChild) mn.removeChild(mn.firstChild);
      var h = D.createElement('h1'); h.className = 'section wrap'; h.textContent = 'This demo is not available.'; mn.appendChild(h);
      html.classList.add('ok'); return;
    }
    var B = merge(C.business, t.business || {});
    if (typeof B.areas === 'string') B.areas = B.areas.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    KD.business = B;
    applyTheme(merge(C.theme, t.theme || {}));
    applyBusiness(B);
    applyContent(t.content || {}, B);
    applyMedia(t.media || {});
    applySections(t.sections || {});
    applyPages((t.pages && t.pages.visible) || []);
    applySchema(B);
    html.classList.add('ok');
  }
  KD.apply = apply;

  var THEME_MAP = { bg: '--bg', bg2: '--bg-2', surface: '--surface', ink: '--ink', ink2: '--ink-2', accent: '--accent', accentInk: '--accent-ink', line: '--line' };
  function applyTheme(th) {
    for (var k in THEME_MAP) if (HEX.test(th[k] || '')) html.style.setProperty(THEME_MAP[k], th[k]);
    var fh = C.fonts.heading.indexOf(th.fontHead) >= 0 ? th.fontHead : C.theme.fontHead;
    var fb = C.fonts.body.indexOf(th.fontBody) >= 0 ? th.fontBody : C.theme.fontBody;
    html.style.setProperty('--font-head', '"' + fh + '", Georgia, serif');
    html.style.setProperty('--font-body', '"' + fb + '", system-ui, sans-serif');
    if (fh !== 'Cormorant Garamond' || fb !== 'Manrope') {
      var fam = [fh, fb].map(function (f) { return 'family=' + encodeURIComponent(f).replace(/%20/g, '+') + ':wght@400;500;600;700'; }).join('&');
      var link = $('#font-css-2') || D.createElement('link');
      link.id = 'font-css-2'; link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?' + fam + '&display=swap';
      if (!link.parentNode) D.head.appendChild(link);
    }
    var meta = $('meta[name="theme-color"]'); if (meta && HEX.test(th.bg || '')) meta.setAttribute('content', th.bg);
  }

  function applyBusiness(B) {
    var vals = {
      name: B.name, tagline: B.tagline, designer: B.designer, phone: B.phone, email: B.email, address: B.address,
      city: B.city, state: B.state, hours: B.hours, whatsapp_display: B.whatsapp_display || ('+' + digits(B.whatsapp)),
      price_1: B.price_1, price_2: B.price_2, price_3: B.price_3
    };
    $$('[data-b]').forEach(function (el) { var v = vals[el.getAttribute('data-b')]; if (v) el.textContent = str(v, 300); });
    var mapsUrl = safeUrl(B.maps_url) || ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(str(B.map_query || B.address, 200)));
    var hrefs = {
      tel: digits(B.phone) ? 'tel:+' + digits(B.phone).replace(/^0+/, '') : '',
      wa: digits(B.whatsapp).length >= 10 ? 'https://wa.me/' + digits(B.whatsapp) : '',
      mail: /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(str(B.email, 120)) ? 'mailto:' + B.email : '',
      map: mapsUrl,
      fb: safeUrl(B.facebook), ig: safeUrl(B.instagram), yt: safeUrl(B.youtube), pin: safeUrl(B.pinterest), li: safeUrl(B.linkedin)
    };
    $$('[data-bh]').forEach(function (a) {
      var h = hrefs[a.getAttribute('data-bh')];
      if (h) { a.setAttribute('href', h); a.hidden = false; }
      else if (/^(fb|ig|yt|pin|li)$/.test(a.getAttribute('data-bh'))) a.hidden = true;
    });
    // areas
    var ul = $('[data-areas]');
    if (ul && B.areas && B.areas.length) {
      while (ul.firstChild) ul.removeChild(ul.firstChild);
      B.areas.slice(0, 30).forEach(function (a) {
        var li = D.createElement('li'); li.appendChild(icon('pin'));
        var s = D.createElement('span'); s.textContent = str(a, 60); li.appendChild(s); ul.appendChild(li);
      });
    }
    // stat counters (hidden unless configured)
    var st = $('[data-stats]');
    if (st) {
      var any = false;
      $$('[data-count]', st).forEach(function (b) {
        var v = str(B[b.getAttribute('data-count')], 12);
        b.parentNode.hidden = !v; if (v) { any = true; b.setAttribute('data-target', v); b.textContent = v; }
      });
      st.hidden = !any;
    }
    // titles
    var def = C.business.name;
    if (B.name !== def) {
      D.title = D.title.split(def).join(B.name);
      $$('meta[property="og:title"],meta[name="twitter:title"],meta[property="og:site_name"]').forEach(function (m) { m.setAttribute('content', m.getAttribute('content').split(def).join(B.name)); });
    }
    if (B.city !== C.business.city) D.title = D.title.split(C.business.city).join(B.city);
    // map
    $$('[data-map] iframe').forEach(function (f) {
      f.src = 'https://www.google.com/maps?q=' + encodeURIComponent(str(B.map_query || B.address, 200)) + '&output=embed';
    });
    $$('[data-year]').forEach(function (y) { y.textContent = new Date().getFullYear(); });
  }

  function icon(name) {
    var NS = 'http://www.w3.org/2000/svg', s = D.createElementNS(NS, 'svg'), u = D.createElementNS(NS, 'use');
    s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
    u.setAttribute('href', ROOT + 'assets/icons/sprite.svg#i-' + name); s.appendChild(u); return s;
  }
  KD.icon = icon;

  // Content text: plain text with {tokens} and *emphasis*. Built with DOM nodes only.
  function setRich(el, text, B) {
    text = str(text, 4000).replace(/\{(name|city|state|phone|email|tagline|designer)\}/g, function (_, k) { return str(B[k], 200); });
    while (el.firstChild) el.removeChild(el.firstChild);
    text.split(/(\*[^*\n]{1,200}\*)/).forEach(function (part) {
      if (/^\*[^*]+\*$/.test(part)) { var em = D.createElement('em'); em.textContent = part.slice(1, -1); el.appendChild(em); }
      else if (part) el.appendChild(D.createTextNode(part));
    });
  }
  KD.setRich = setRich;
  function applyContent(content, B) {
    $$('[data-k]').forEach(function (el) {
      var k = el.getAttribute('data-k');
      if (el.isContentEditable) return;   // being typed in the dashboard
      if (!el.__orig) el.__orig = Array.prototype.map.call(el.childNodes, function (n) { return n.cloneNode(true); });
      if (Object.prototype.hasOwnProperty.call(content, k)) { setRich(el, content[k], B); el.__edited = true; }
      else if (el.__edited) { while (el.firstChild) el.removeChild(el.firstChild); el.__orig.forEach(function (n) { el.appendChild(n.cloneNode(true)); }); el.__edited = false; el.removeAttribute('data-split'); }
    });
    $$('[data-kl]').forEach(function (a) {
      var v = content[a.getAttribute('data-kl') + '@href'];
      if (v) { var u = /^(#|[a-z0-9\-\/]+\/?(#[\w-]+)?$)/i.test(v) && v.indexOf('..') < 0 ? (v[0] === '#' ? v : ROOT + v) : safeUrl(v, ['https:', 'tel:', 'mailto:']); if (u) a.setAttribute('href', u); }
    });
  }

  function applyMedia(media) {
    $$('picture[data-img]').forEach(function (p) {
      var srcs = p.querySelectorAll('source'), img = p.querySelector('img');
      if (!p.__orig) p.__orig = { s: Array.prototype.map.call(srcs, function (x) { return x.getAttribute('srcset'); }), i: img && img.getAttribute('src'), a: img && img.getAttribute('alt') };
      var m = media[p.getAttribute('data-img')];
      if (!m) { Array.prototype.forEach.call(srcs, function (x, i) { x.setAttribute('srcset', p.__orig.s[i]); }); if (img) { img.setAttribute('src', p.__orig.i); img.setAttribute('alt', p.__orig.a); } return; }
      var mm = safeMedia(m.m), tt = safeMedia(m.t), dd = safeMedia(m.d);
      if (srcs[0] && (mm || tt)) srcs[0].setAttribute('srcset', mm || tt);
      if (srcs[1] && (tt || dd)) srcs[1].setAttribute('srcset', tt || dd);
      var main = p.getAttribute('data-variant') === 'grid' ? (tt || dd || mm) : (dd || tt || mm);
      if (img && main) img.setAttribute('src', main);
      if (img && m.alt) img.setAttribute('alt', str(m.alt, 200));
      var a = p.closest('[data-lb]'); if (a && (dd || tt)) a.setAttribute('href', dd || tt);
    });
    $$('[data-vid]').forEach(function (v) {
      if (!v.__orig) v.__orig = { m: v.getAttribute('data-m'), t: v.getAttribute('data-t'), d: v.getAttribute('data-d'), e: v.getAttribute('data-embed') };
      var m = media[v.getAttribute('data-vid')];
      if (!m) { ['m', 't', 'd'].forEach(function (s) { if (v.__orig[s] !== null) v.setAttribute('data-' + s, v.__orig[s]); }); if (v.__orig.e !== null) v.setAttribute('data-embed', v.__orig.e); return; }
      ['m', 't', 'd'].forEach(function (s) { var u = safeMedia(m[s]); if (u) v.setAttribute('data-' + s, u); });
      if (m.embed) v.setAttribute('data-embed', str(m.embed, 300));
      if (v.tagName === 'VIDEO' && v.getAttribute('src')) { v.removeAttribute('src'); startHeroVideo(); }
    });
    $$('[data-img-avatar]').forEach(function (s) {
      var m = media[s.getAttribute('data-img-avatar')]; var u = m && safeMedia(m.m || m.d);
      if (u) { while (s.firstChild) s.removeChild(s.firstChild); var i = D.createElement('img'); i.src = u; i.alt = ''; i.width = 52; i.height = 52; i.loading = 'eager'; s.appendChild(i); }
    });
    // sample-tag disappears once a real name is entered
    $$('[data-sample-tag]').forEach(function (t) {
      var card = t.parentNode, n = card.querySelector('[data-k$=".n0"],[data-k*=".n"]');
      var key = n && n.getAttribute('data-k');
      t.hidden = !!(key && KD.data && KD.data.content && KD.data.content[key] && KD.data.content[key] !== 'Client name');
    });
  }

  function applySections(sec) {
    $$('[data-section]').forEach(function (s) {
      var off = sec[s.getAttribute('data-section')] === false;
      if (EDIT) { s.classList.toggle('sec-hidden', off); s.hidden = false; }
      else s.hidden = off;
    });
  }

  function pageAllowed(path, list) {
    if (!list || !list.length || path === 'home' || path === '404') return true;
    return list.some(function (p) {
      p = String(p).trim().replace(/^\/+|\/+$/g, '');
      if (p === path) return true;
      if (p.slice(-2) === '/*') return path.indexOf(p.slice(0, -2) + '/') === 0 || path === p.slice(0, -2);
      return false;
    });
  }
  KD.pageAllowed = pageAllowed;
  function applyPages(list) {
    KD.visiblePages = list;
    $$('[data-page-link]').forEach(function (el) {
      var p = el.getAttribute('data-page-link');
      var okp = pageAllowed(p, list) || (list.length && list.some(function (x) { return String(x).indexOf(p + '/') === 0; }));
      el.hidden = !okp;
    });
    if (!EDIT && !pageAllowed(PAGE, list)) {
      var main = $('#main'); while (main.firstChild) main.removeChild(main.firstChild);
      var s = D.createElement('section'); s.className = 'section cta-band';
      var w = D.createElement('div'); w.className = 'wrap';
      var h = D.createElement('h1'); h.textContent = 'This page is not part of this demo.';
      var a = D.createElement('a'); a.className = 'btn btn-primary'; a.href = ROOT; a.textContent = 'Go to home page';
      w.appendChild(D.createElement('br')); w.insertBefore(h, w.firstChild); w.appendChild(a); s.appendChild(w); main.appendChild(s);
    }
  }

  function applySchema(B) {
    var el = $('script[data-ld="0"]'); if (!el) return;
    try {
      var j = JSON.parse(el.textContent);
      j.name = B.name; j.telephone = B.phone; j.email = B.email;
      j.address.streetAddress = B.address; j.address.addressLocality = B.city; j.address.addressRegion = B.state;
      j.areaServed = [B.city].concat(B.areas || []).map(function (a) { return { '@type': 'City', name: a }; });
      var same = [B.facebook, B.instagram, B.youtube, B.pinterest, B.linkedin].map(function (u) { return safeUrl(u); }).filter(function (u) { return u && !/\.com\/?$/.test(u); });
      if (same.length) j.sameAs = same;
      el.textContent = JSON.stringify(j);
    } catch (e) {}
  }

  /* ---------------- behaviours ---------------- */
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function splitText() {
    $$('.split').forEach(function (el) {
      if (el.getAttribute('data-split')) return;
      el.setAttribute('data-split', '1');
      var i = 0;
      (function walk(node) {
        Array.prototype.slice.call(node.childNodes).forEach(function (n) {
          if (n.nodeType === 3) {
            var frag = D.createDocumentFragment();
            n.textContent.split(/(\s+)/).forEach(function (w) {
              if (!w) return;
              if (/^\s+$/.test(w)) { frag.appendChild(D.createTextNode(' ')); return; }
              var o = D.createElement('span'); o.className = 'w';
              var inn = D.createElement('span'); inn.textContent = w; inn.style.setProperty('--i', i++);
              o.appendChild(inn); frag.appendChild(o);
            });
            node.replaceChild(frag, n);
          } else if (n.nodeType === 1 && !n.classList.contains('w')) walk(n);
        });
      })(el);
    });
  }
  KD.splitText = splitText;
  // scroll-reveal without IntersectionObserver (rAF + getBoundingClientRect)
  var pending = [];
  function collect() { pending = $$('.split:not(.in),.fade-up:not(.in)'); }
  function reveal() {
    var vh = innerHeight;
    pending = pending.filter(function (el) {
      var r = el.getBoundingClientRect();
      if (r.top < vh * 0.92) { el.classList.add('in'); return false; }
      return true;
    });
  }
  var ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () {
      ticking = false; reveal();
      var y = scrollY, hdr = $('.site-header');
      if (hdr) {
        hdr.classList.toggle('solid', y > 40);
      }
      onScroll.last = y;
      var show = y > Math.min(500, innerHeight * 0.6);
      var ab = $('.actionbar'), fab = $('.fab');
      if (ab) ab.classList.toggle('show', show || PAGE !== 'home');
      if (fab) fab.classList.toggle('show', show);
    });
  }
  function counters() {
    $$('[data-target]').forEach(function (b) {
      var raw = b.getAttribute('data-target'), m = raw.match(/^(\d+)(.*)$/); if (!m || reduce) return;
      var end = +m[1], suf = m[2], t0 = 0;
      function step(ts) { t0 = t0 || ts; var p = Math.min(1, (ts - t0) / 1600); b.textContent = Math.round(end * (1 - Math.pow(1 - p, 3))) + suf; if (p < 1) requestAnimationFrame(step); }
      requestAnimationFrame(step);
    });
  }

  function pickSrc(el) {
    var w = innerWidth;
    return w < 600 ? (el.getAttribute('data-m') || el.getAttribute('data-t') || el.getAttribute('data-d'))
      : w < 1024 ? (el.getAttribute('data-t') || el.getAttribute('data-d') || el.getAttribute('data-m'))
      : (el.getAttribute('data-d') || el.getAttribute('data-t') || el.getAttribute('data-m'));
  }
  function startHeroVideo() {
    var v = $('.hero video'); if (!v || reduce) return;
    var c = navigator.connection; if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
    var src = pickSrc(v); if (!src) return;
    v.classList.remove('on');
    v.src = src; v.muted = true;
    v.addEventListener('playing', function () { v.classList.add('on'); }, { once: true });
    var p = v.play(); if (p && p.catch) p.catch(function () {});
  }
  function ytId(s) { var m = String(s).match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/) || String(s).match(/^([\w-]{11})$/); return m ? m[1] : ''; }
  function vimeoId(s) { var m = String(s).match(/vimeo\.com\/(?:video\/)?(\d{5,12})/); return m ? m[1] : ''; }
  function reels() {
    $$('[data-reel]').forEach(function (r) {
      var btn = $('.reel-play', r); if (!btn) return;
      var hasSrc = r.getAttribute('data-embed') || r.getAttribute('data-m') || r.getAttribute('data-d');
      if (!hasSrc && r.closest('[data-section="testimonials.videos"]')) { r.closest('[data-section]').hidden = !EDIT; }
      btn.addEventListener('click', function () {
        if (EDIT) return;
        var e = r.getAttribute('data-embed') || '', node;
        var yt = ytId(e), vm = vimeoId(e);
        if (yt || vm) {
          node = D.createElement('iframe');
          node.src = yt ? 'https://www.youtube-nocookie.com/embed/' + yt + '?autoplay=1&rel=0&modestbranding=1' : 'https://player.vimeo.com/video/' + vm + '?autoplay=1&dnt=1';
          node.allow = 'autoplay; fullscreen; picture-in-picture'; node.title = 'Video'; node.setAttribute('allowfullscreen', '');
        } else {
          var src = pickSrc(r); if (!src) return;
          node = D.createElement('video'); node.src = src; node.controls = true; node.autoplay = true; node.playsInline = true;
          node.setAttribute('controlslist', 'nodownload noremoteplayback'); node.disablePictureInPicture = true;
          node.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
        }
        r.appendChild(node); r.classList.add('playing');
      });
    });
  }

  function waForm() {
    $$('form[data-wa-form]').forEach(function (f) {
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var get = function (n) { return str((f.elements[n] || {}).value, 1000).trim(); };
        var status = $('[data-form-status]', f);
        if (!get('name') || !/^[0-9+ ()-]{8,18}$/.test(get('phone'))) {
          status.textContent = 'Please enter your name and a valid phone number.'; (get('name') ? f.elements.phone : f.elements.name).focus(); return;
        }
        var B = KD.business || C.business;
        var msg = 'Hello ' + B.name + ', I would like a consultation.\n\nName: ' + get('name') + '\nPhone: ' + get('phone') +
          '\nService: ' + get('service') + (get('date') ? '\nPreferred visit date: ' + get('date') : '') +
          (get('location') ? '\nLocation: ' + get('location') : '') + (get('message') ? '\nMessage: ' + get('message') : '');
        if (C.form && C.form.endpoint && safeUrl(C.form.endpoint)) {
          fetch(C.form.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ name: get('name'), phone: get('phone'), service: get('service'), date: get('date'), location: get('location'), message: get('message') }) }).catch(function () {});
        }
        status.textContent = 'Opening WhatsApp with your message…';
        window.open('https://wa.me/' + digits(B.whatsapp) + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
      });
      var dt = f.elements.date; if (dt) dt.min = new Date().toISOString().slice(0, 10);
    });
  }

  /* ---------------- copy protection (deterrence) ---------------- */
  function protect() {
    var S = C.security || {};
    if (EDIT) return;
    if (S.blockContextMenu) D.addEventListener('contextmenu', function (e) {
      if (!e.target.closest('input,textarea')) e.preventDefault();
    });
    D.addEventListener('dragstart', function (e) { if (e.target.closest('img,video,picture,.media')) e.preventDefault(); });
    if (S.blockShortcuts) D.addEventListener('keydown', function (e) {
      var k = (e.key || '').toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if ((mod && (k === 's' || k === 'u' || k === 'p')) || (mod && e.shiftKey && (k === 'i' || k === 'j' || k === 'c')) || k === 'f12') { e.preventDefault(); }
    });
    D.addEventListener('copy', function (e) {
      var sel = String(window.getSelection() || '');
      if (sel.length > 200 && e.clipboardData) { e.clipboardData.setData('text/plain', sel.slice(0, 200) + '…\n© ' + (KD.business || C.business).name + ' ' + location.href); e.preventDefault(); }
    });
  }

  function loadEditor() {
    var s = D.createElement('script'); s.src = ROOT + 'assets/js/editor.js?v=' + C.version; s.defer = true; D.head.appendChild(s);
  }

  /* ---------------- start ---------------- */
  loadTenant().then(function (t) {
    try { apply(t); } catch (e) { html.classList.add('ok'); }
    splitText(); collect();
    requestAnimationFrame(function () { reveal(); counters(); });
    startHeroVideo();
    if (EDIT) loadEditor();
  });
  reels(); waForm(); protect();
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', function () { reveal(); }, { passive: true });
  onScroll();
})();
