/* admin.js: customer dashboard.
   - login (PBKDF2 hash from the customer profile; publishing is re-checked server-side in worker mode)
   - live visual editor in an iframe (editor.js inside the frame)
   - per-section undo / redo, 3 steps each
   - business details, colours and fonts
   - media upload with phone / tablet / laptop size checks, auto-crop, quota (images, videos, storage)
   - publish (download package, GitHub API, or Cloudflare Worker) */
(function () {
  'use strict';
  var C = window.SITE_CONFIG, L = window.KDL, el = L.el, D = document;
  var $ = function (s, c) { return (c || D).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || D).querySelectorAll(s)); };
  var KEY_RE = /^[a-z0-9][a-z0-9-]{3,47}$/, HEX = /^#[0-9a-fA-F]{6}$/;
  var ROOT = '../';
  var S = { key: '', pub: null, draft: null, hist: {}, page: 'home', dev: 'm', sel: null, blobUrls: {}, pending: null, password: null, sections: [] };

  /* ---------------- media size rules ---------------- */
  var SPEC = {
    full:   { m: [720, 900], t: [1200, 900], d: [1920, 1080] },
    grid:   { m: [720, 900], t: [1200, 900] },
    hero:   { m: [720, 1280], t: [960, 1280], d: [1600, 900] },
    reel:   { m: [720, 900], d: [1280, 720] },
    avatar: { m: [400, 400] },
    'hero-video': { m: [720, 1280], t: [960, 1280], d: [1600, 900] },
    'reel-video': { m: [720, 900], d: [1280, 720] }
  };
  var DEV = { m: 'Phone', t: 'Tablet', d: 'Laptop / desktop' };
  var MAX_IMG = 8 * 1024 * 1024, MAX_VID = 50 * 1024 * 1024, MAX_HERO_SECONDS = 12;
  function ratioName(w, h) { var g = function (a, b) { return b ? g(b, a % b) : a; }, x = g(w, h); return (w / x) + ':' + (h / x); }

  /* ---------------- storage ---------------- */
  function save() {
    try {
      localStorage.setItem('kd.draft.' + S.key, JSON.stringify(S.draft));
      localStorage.setItem('kd.hist.' + S.key, JSON.stringify(S.hist));
    } catch (e) { status('Could not save draft: browser storage is full', true); return; }
    status('Draft saved on this device · not yet published', true);
  }
  function status(t, dirty) { var s = $('#status'); s.textContent = t; s.classList.toggle('dirty', !!dirty); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------------- login ---------------- */
  function lockState() { try { return JSON.parse(localStorage.getItem('kd.lock') || '{"n":0,"until":0}'); } catch (e) { return { n: 0, until: 0 }; } }
  function setLock(s) { localStorage.setItem('kd.lock', JSON.stringify(s)); }
  function fetchProfile(key) {
    return fetch(ROOT + C.tenants.path + encodeURIComponent(key) + '.json', { cache: 'no-store', credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('not found'); return r.json(); });
  }
  function initLogin() {
    var q = new URLSearchParams(location.search).get('demo') || localStorage.getItem('kd.key') || '';
    if (KEY_RE.test(q)) $('#l-key').value = q;
    // resume a session started in this tab within the last 2 hours
    var k = $('#l-key').value, exp = +sessionStorage.getItem('kd.sess.' + k) || 0;
    if (k && exp > Date.now()) { fetchProfile(k).then(function (p) { start(k, p); }).catch(function () {}); }
    $('#login-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var key = $('#l-key').value.trim().toLowerCase(), pw = $('#l-pw').value, msg = $('#login-msg');
      var lk = lockState();
      if (lk.until > Date.now()) { msg.textContent = 'Too many attempts. Try again in ' + Math.ceil((lk.until - Date.now()) / 1000) + ' seconds.'; return; }
      if (!KEY_RE.test(key)) { msg.textContent = 'Please check your website ID.'; return; }
      msg.textContent = 'Checking…';
      fetchProfile(key).then(function (p) {
        return L.verify(pw, p.auth).then(function (ok) {
          if (!ok) throw new Error('bad');
          setLock({ n: 0, until: 0 });
          sessionStorage.setItem('kd.sess.' + key, String(Date.now() + 2 * 3600 * 1000));
          S.password = pw; $('#l-pw').value = '';
          start(key, p);
        });
      }).catch(function () {
        var n = lk.n + 1; setLock({ n: n, until: n >= 5 ? Date.now() + Math.min(3600, 30 * Math.pow(2, n - 5)) * 1000 : 0 });
        msg.textContent = 'Website ID or password is incorrect.';
      });
    });
  }

  /* ---------------- start ---------------- */
  function start(key, pub) {
    S.key = key; S.pub = pub;
    var d = null; try { d = JSON.parse(localStorage.getItem('kd.draft.' + key) || 'null'); } catch (e) {}
    if (d && (d.rev || 0) < (pub.rev || 0) && d._base !== pub.rev) d = null;   // newer publish from elsewhere
    S.draft = d || clone(pub); S.draft._base = pub.rev || 0;
    ['content', 'media', 'sections', 'business', 'theme'].forEach(function (k) { if (!S.draft[k]) S.draft[k] = {}; });
    try { S.hist = JSON.parse(localStorage.getItem('kd.hist.' + key) || '{}'); } catch (e) { S.hist = {}; }
    $('#login').hidden = true; $('#app').hidden = false;
    $('#t-name').textContent = (S.draft.business.name || C.business.name);
    D.title = 'Dashboard · ' + (S.draft.business.name || C.business.name);
    buildPages(); buildBusiness(); buildTheme(); refreshMedia(); bindUI();
    loadPage('home'); status(d ? 'Unpublished draft restored' : 'Up to date with the live website', !!d);
  }

  /* ---------------- iframe bridge ---------------- */
  function resolved() {
    var out = clone(S.draft), media = out.media || {};
    Object.keys(media).forEach(function (slot) {
      ['m', 't', 'd'].forEach(function (v) { var u = media[slot][v]; if (typeof u === 'string' && u.indexOf('idb:') === 0) media[slot][v] = S.blobUrls[u] || ''; });
    });
    return out;
  }
  function ensureBlobs() {
    var ids = [];
    Object.keys(S.draft.media).forEach(function (slot) { ['m', 't', 'd'].forEach(function (v) { var u = S.draft.media[slot][v]; if (typeof u === 'string' && u.indexOf('idb:') === 0 && !S.blobUrls[u]) ids.push(u); }); });
    return Promise.all(ids.map(function (u) { return L.idbGet(u.slice(4)).then(function (r) { if (r) S.blobUrls[u] = URL.createObjectURL(r.blob); }); }));
  }
  var applyT = null;
  function pushPreview(keepFocus) {
    clearTimeout(applyT);
    applyT = setTimeout(function () {
      ensureBlobs().then(function () { var f = $('#frame').contentWindow; if (f) f.postMessage({ type: 'kd:apply', data: resolved(), keepFocus: keepFocus }, location.origin); });
    }, 80);
  }
  function loadPage(path) {
    S.page = path; S.sel = null; showInspector();
    $('#page-sel').value = path;
    $('#frame').src = ROOT + (path === 'home' ? '' : path + '/') + '?demo=' + encodeURIComponent(S.key) + '&edit=1';
    sizeFrame();
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || e.source !== $('#frame').contentWindow) return;
    var m = e.data;
    if (m.type === 'kd:hello') ensureBlobs().then(function () { e.source.postMessage({ type: 'kd:data', data: resolved() }, location.origin); });
    if (m.type === 'kd:ready' || m.type === 'kd:sections') { S.sections = m.sections || []; renderSections(); }
    if (m.type === 'kd:select') { flushPending(); S.sel = m; showInspector(); highlightSection(m.section); }
    if (m.type === 'kd:edit') typed(m.key, m.section, m.value);
    if (m.type === 'kd:commit') flushPending();
    if (m.type === 'kd:key') { var sec = (S.sel && S.sel.section) || null; if (sec) (m.key === 'undo' ? undo : redo)(sec); }
  });

  /* ---------------- history: 3 steps per section ---------------- */
  function H(sec) { return S.hist[sec] || (S.hist[sec] = { past: [], future: [] }); }
  function getVal(kind, key) {
    if (kind === 'content') return S.draft.content[key];
    if (kind === 'media') return S.draft.media[key] ? clone(S.draft.media[key]) : undefined;
    if (kind === 'section') return S.draft.sections[key];
    if (kind === 'business') return S.draft.business[key];
    if (kind === 'theme') return S.draft.theme[key];
  }
  function setVal(kind, key, v) {
    var tgt = { content: S.draft.content, media: S.draft.media, section: S.draft.sections, business: S.draft.business, theme: S.draft.theme }[kind];
    if (v === undefined) delete tgt[key]; else tgt[key] = v;
  }
  function change(sec, kind, key, after, opts) {
    var before = getVal(kind, key);
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    var h = H(sec);
    h.past.push({ kind: kind, key: key, before: before, after: after });
    if (h.past.length > 3) h.past.shift();
    h.future = [];
    setVal(kind, key, after);
    save(); renderSections(); refreshUndoButtons();
    if (!opts || !opts.silent) pushPreview();
    if (kind === 'media') refreshMedia();
  }
  // typing in the preview: one history step per edit session
  function typed(key, sec, value) {
    if (!S.pending || S.pending.key !== key) { flushPending(); S.pending = { key: key, sec: sec, before: getVal('content', key) }; }
    setVal('content', key, value); S.pending.after = value;
    var ta = $('#insp-text'); if (ta && S.sel && S.sel.key === key && D.activeElement !== ta) ta.value = value;
    status('Typing…', true);
  }
  function flushPending() {
    var p = S.pending; S.pending = null;
    if (!p || JSON.stringify(p.before) === JSON.stringify(p.after)) return;
    setVal('content', p.key, p.before);
    change(p.sec, 'content', p.key, p.after, { silent: true });
  }
  function undo(sec) {
    flushPending();
    var h = H(sec), e = h.past.pop(); if (!e) return;
    setVal(e.kind, e.key, e.before); h.future.push(e); if (h.future.length > 3) h.future.shift();
    afterHistory(e);
  }
  function redo(sec) {
    var h = H(sec), e = h.future.pop(); if (!e) return;
    setVal(e.kind, e.key, e.after); h.past.push(e); if (h.past.length > 3) h.past.shift();
    afterHistory(e);
  }
  function afterHistory(e) {
    save(); pushPreview(); renderSections(); refreshUndoButtons();
    if (e.kind === 'business') buildBusiness();
    if (e.kind === 'theme') buildTheme();
    if (e.kind === 'media') refreshMedia();
    if (S.sel) showInspector();
  }
  function refreshUndoButtons() {
    $$('[data-undo]').forEach(function (b) { b.disabled = !H(b.getAttribute('data-undo')).past.length; });
    $$('[data-redo]').forEach(function (b) { b.disabled = !H(b.getAttribute('data-redo')).future.length; });
  }

  /* ---------------- sections panel ---------------- */
  function renderSections() {
    var ul = $('#sec-list'); ul.textContent = '';
    S.sections.forEach(function (s) {
      var off = S.draft.sections[s.id] === false, h = H(s.id);
      var li = el('li', { class: (off ? 'off' : '') + (S.sel && S.sel.section === s.id ? ' sel' : ''), 'data-id': s.id }, [
        el('button', { class: 'nm', text: s.label, title: s.id, onclick: function () { $('#frame').contentWindow.postMessage({ type: 'kd:goto', section: s.id }, location.origin); S.sel = { kind: 'section', section: s.id, label: s.label }; showInspector(); renderSections(); } }),
        el('button', { class: 'icon-b', title: off ? 'Show section' : 'Hide section', 'aria-label': (off ? 'Show ' : 'Hide ') + s.label, text: off ? '◌' : '◉', onclick: function () { change(s.id, 'section', s.id, off ? undefined : false); } }),
        el('button', { class: 'icon-b', title: 'Undo (' + h.past.length + ' of 3)', 'aria-label': 'Undo in ' + s.label, text: '↶', disabled: !h.past.length, onclick: function () { undo(s.id); } }),
        el('button', { class: 'icon-b', title: 'Redo (' + h.future.length + ')', 'aria-label': 'Redo in ' + s.label, text: '↷', disabled: !h.future.length, onclick: function () { redo(s.id); } })
      ]);
      ul.appendChild(li);
    });
  }
  function highlightSection(id) { $$('#sec-list li').forEach(function (li) { li.classList.toggle('sel', li.getAttribute('data-id') === id); }); }

  /* ---------------- inspector ---------------- */
  function showInspector() {
    var box = $('#insp'), m = S.sel; box.textContent = '';
    $('#insp-empty').hidden = !!m; box.hidden = !m; if (!m) return;
    var sec = m.section || 'global', h = H(sec);
    box.appendChild(el('div', { class: 'insp-head' }, [el('h2', { text: { text: 'Text', image: 'Image', video: 'Video', section: 'Section' }[m.kind] }),
      el('div', { class: 'row-undo' }, [el('button', { class: 'b sm', text: '↶ Undo', disabled: !h.past.length, onclick: function () { undo(sec); } }), el('button', { class: 'b sm', text: '↷ Redo', disabled: !h.future.length, onclick: function () { redo(sec); } })])]));
    box.appendChild(el('div', { class: 'tagk', text: 'Section: ' + sec + (m.key ? '  ·  ' + m.key : '') }));
    if (m.kind === 'text') textInspector(box, m);
    if (m.kind === 'image') imageInspector(box, m);
    if (m.kind === 'video') videoInspector(box, m);
    if (m.kind === 'section') {
      var off = S.draft.sections[sec] === false;
      box.appendChild(el('p', { class: 'hint', text: (m.label || sec) + ' is ' + (off ? 'hidden from visitors.' : 'visible to visitors.') }));
      box.appendChild(el('button', { class: 'b', text: off ? 'Show this section' : 'Hide this section', onclick: function () { change(sec, 'section', sec, off ? undefined : false); showInspector(); } }));
    }
  }
  function textInspector(box, m) {
    var cur = S.draft.content[m.key] !== undefined ? S.draft.content[m.key] : m.value;
    var ta = el('textarea', { id: 'insp-text', maxlength: '4000' }); ta.value = cur;
    var t = null;
    ta.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { change(m.section, 'content', m.key, ta.value.replace(/\s+/g, ' ')); }, 350); });
    box.appendChild(el('div', { class: 'f' }, [el('label', { for: 'insp-text', text: 'Text' }), ta]));
    box.appendChild(el('p', { class: 'hint', text: 'Tip: *word* shows in accent italics. {name}, {city}, {phone} fill in automatically.' }));
    if (m.link) {
      var li = el('input', { id: 'insp-link', type: 'text', maxlength: '300', placeholder: 'contact/  or  https://…' }); li.value = S.draft.content[m.link.key] || '';
      li.addEventListener('change', function () {
        var v = li.value.trim();
        if (v && !/^(#[\w-]+|[a-z0-9\-\/]+\/?(#[\w-]+)?|https:\/\/[^\s<>"]+|tel:\+?[0-9]+|mailto:[^\s<>"]+)$/i.test(v)) { alert('Use a page path like contact/ or a full https:// link.'); return; }
        change(m.section, 'content', m.link.key, v || undefined);
      });
      box.appendChild(el('div', { class: 'f' }, [el('label', { for: 'insp-link', text: 'Button link' }), li]));
    }
    box.appendChild(el('button', { class: 'b sm', text: 'Reset to original text', onclick: function () { change(m.section, 'content', m.key, undefined); loadPage(S.page); } }));
  }

  function slotOf(m) { return S.draft.media[m.key] || {}; }
  function imageInspector(box, m) {
    var spec = SPEC[m.variant] || SPEC.full, cur = slotOf(m);
    box.appendChild(el('p', { class: 'hint', text: 'Each screen gets its own crop so the photo never looks squashed. Upload one photo for all sizes, or a separate photo per device.' }));
    var all = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
    all.addEventListener('change', function () { if (all.files[0]) uploadImageAll(m, all.files[0]); all.value = ''; });
    box.appendChild(el('div', { class: 'acts' }, [el('button', { class: 'b primary', text: 'Upload one photo for all sizes', onclick: function () { all.click(); } }), all]));
    box.appendChild(el('div', { id: 'img-msg' }));
    Object.keys(spec).forEach(function (v) {
      var w = spec[v][0], hh = spec[v][1], url = cur[v] ? (S.blobUrls[cur[v]] || (cur[v].indexOf('assets/') === 0 ? ROOT + cur[v] : '')) : '';
      var inp = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
      inp.addEventListener('change', function () { if (inp.files[0]) uploadImage(m, v, inp.files[0]); inp.value = ''; });
      var card = el('div', { class: 'var' }, [
        el('div', { class: 'var-h' }, [el('span', { text: DEV[v] }), el('small', { text: w + ' × ' + hh + ' px · ' + ratioName(w, hh) })]),
        url ? el('img', { src: url, alt: '' }) : el('p', { class: 'hint', text: cur[v] ? 'Custom image set' : 'Using the original website photo' }),
        el('div', { class: 'acts' }, [el('button', { class: 'b sm', text: 'Upload ' + DEV[v].toLowerCase() + ' version', onclick: function () { inp.click(); } }), inp,
          cur[v] ? el('button', { class: 'b sm', text: 'Remove', onclick: function () { var n = clone(cur); delete n[v]; setMedia(m, n); } }) : null]),
        el('div', { 'data-msg': v })
      ]);
      box.appendChild(card);
    });
    var alt = el('input', { id: 'insp-alt', maxlength: '160', placeholder: 'Describe the photo for screen readers and Google' }); alt.value = cur.alt || (m.current && m.current.alt) || '';
    alt.addEventListener('change', function () { var n = clone(slotOf(m)); n.alt = alt.value.trim(); setMedia(m, n); });
    box.appendChild(el('div', { class: 'f' }, [el('label', { for: 'insp-alt', text: 'Alternative text' }), alt]));
    if (Object.keys(cur).length) box.appendChild(el('button', { class: 'b sm', text: 'Restore original photo', onclick: function () { setMedia(m, undefined); } }));
  }
  function setMedia(m, val) { change(m.section, 'media', m.key, val); showInspector(); }
  function msg(target, kind, title, lines, actions) {
    target.textContent = '';
    var box = el('div', { class: 'alert ' + kind }, [el('b', { text: title })]);
    if (lines && lines.length) { var ol = el('ol'); lines.forEach(function (l) { ol.appendChild(typeof l === 'string' ? el('li', { text: l }) : l); }); box.appendChild(ol); }
    if (actions) box.appendChild(el('div', { class: 'acts' }, actions));
    target.appendChild(box);
  }

  // quota check before adding a new media item
  function usage() {
    var u = { images: 0, videos: 0, bytes: 0 };
    Object.keys(S.draft.media).forEach(function (slot) {
      var e = S.draft.media[slot], custom = ['m', 't', 'd'].some(function (v) { return e[v] && (String(e[v]).indexOf('idb:') === 0 || String(e[v]).indexOf('assets/uploads/') === 0); });
      if (!custom) return;
      if (e._kind === 'video') u.videos++; else u.images++;
      Object.keys(e._bytes || {}).forEach(function (v) { if (e[v]) u.bytes += e._bytes[v] || 0; });
    });
    return u;
  }
  function limits() { var l = S.pub.limits || {}; return { images: l.images || C.limits.images, videos: l.videos || C.limits.videos, storageMB: l.storageMB || C.limits.storageMB }; }
  function quotaOk(kind, addBytes, slot, target) {
    var u = usage(), l = limits(), isNew = !(S.draft.media[slot] && S.draft.media[slot]._kind);
    var over = (kind === 'image' && isNew && u.images + 1 > l.images) || (kind === 'video' && isNew && u.videos + 1 > l.videos) || (u.bytes + addBytes > l.storageMB * 1048576);
    if (over) msg(target, 'err', 'Your plan limit is reached', ['Plan: ' + l.images + ' images, ' + l.videos + ' videos, ' + (l.storageMB >= 1024 ? (l.storageMB / 1024) + ' GB' : l.storageMB + ' MB') + ' storage.',
      'You are using ' + u.images + ' images, ' + u.videos + ' videos and ' + (u.bytes / 1048576).toFixed(1) + ' MB.',
      'Replace an existing image instead, or contact your website provider to add more. Extra images and videos are billed separately.']);
    return !over;
  }

  function readImage(file) {
    return createImageBitmap(file).then(function (bmp) { return { bmp: bmp, w: bmp.width, h: bmp.height }; });
  }
  function fitTo(bmp, W, Hh, focus) {   // cover-crop + resize with a focal point
    var c = D.createElement('canvas'); c.width = W; c.height = Hh;
    var s = Math.max(W / bmp.width, Hh / bmp.height), sw = W / s, sh = Hh / s;
    var fx = focus === 'left' ? 0 : focus === 'right' ? 1 : 0.5, fy = focus === 'top' ? 0 : focus === 'bottom' ? 1 : 0.5;
    var sx = (bmp.width - sw) * fx, sy = (bmp.height - sh) * fy;
    var ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, W, Hh);
    return new Promise(function (res) { c.toBlob(function (b) { res(b); }, 'image/webp', 0.82); });
  }
  function storeBlob(slot, v, blob, kind, w, h) {
    var id = S.key + ':' + slot.replace(/[^\w.-]/g, '_') + ':' + v + ':' + Date.now().toString(36);
    return L.idbPut({ id: id, blob: blob, type: blob.type, size: blob.size, w: w, h: h, kind: kind }).then(function () { S.blobUrls['idb:' + id] = URL.createObjectURL(blob); return 'idb:' + id; });
  }
  function commitVariant(m, v, ref, bytes, kind) {
    var n = clone(slotOf(m)); n[v] = ref; n._kind = kind; n._bytes = n._bytes || {}; n._bytes[v] = bytes; setMedia(m, n);
  }
  function uploadImage(m, v, file) {
    var target = $('[data-msg="' + v + '"]') || $('#img-msg');
    var spec = (SPEC[m.variant] || SPEC.full)[v], W = spec[0], Hh = spec[1];
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { msg(target, 'err', 'Unsupported file type', ['Please upload a JPG, PNG or WebP photo. SVG, GIF, HEIC and other formats are not accepted for safety and speed.', 'On iPhone, set Camera > Formats > Most Compatible, or share the photo as JPG.']); return; }
    if (file.size > MAX_IMG) { msg(target, 'err', 'Photo is too large (' + (file.size / 1048576).toFixed(1) + ' MB)', ['Maximum 8 MB per photo.', 'Compress it free at squoosh.app (WebP, quality 80) and upload again.']); return; }
    readImage(file).then(function (r) {
      var want = W / Hh, got = r.w / r.h, ratioOk = Math.abs(got - want) / want < 0.02, bigEnough = r.w >= W * 0.95 && r.h >= Hh * 0.95;
      if (ratioOk && bigEnough) {
        return fitTo(r.bmp, W, Hh, 'center').then(function (blob) {
          if (!quotaOk('image', blob.size, m.key, target)) return;
          return storeBlob(m.key, v, blob, 'image', W, Hh).then(function (ref) { commitVariant(m, v, ref, blob.size, 'image'); msg($('#img-msg'), 'ok', DEV[v] + ' photo added (' + W + ' × ' + Hh + ').', r.w > W ? ['It was resized from ' + r.w + ' × ' + r.h + ' to load faster.'] : []); });
        });
      }
      var why = !ratioOk ? 'Its shape is ' + ratioName(r.w, r.h) + ' (' + r.w + ' × ' + r.h + ' px), but the ' + DEV[v].toLowerCase() + ' slot is ' + ratioName(W, Hh) + ' (' + W + ' × ' + Hh + ' px).'
        : 'It is ' + r.w + ' × ' + r.h + ' px, smaller than the ' + W + ' × ' + Hh + ' px needed, so it would look blurry.';
      var focus = el('select', { 'aria-label': 'Keep which part' }, ['center', 'top', 'bottom', 'left', 'right'].map(function (f) { return el('option', { value: f, text: 'Keep ' + f }); }));
      var fix = el('button', { class: 'b sm warn', text: 'Auto-crop to ' + W + ' × ' + Hh, onclick: function () {
        fitTo(r.bmp, W, Hh, focus.value).then(function (blob) {
          if (!quotaOk('image', blob.size, m.key, target)) return;
          storeBlob(m.key, v, blob, 'image', W, Hh).then(function (ref) { commitVariant(m, v, ref, blob.size, 'image'); msg($('#img-msg'), bigEnough ? 'ok' : 'warn', 'Cropped and added.', bigEnough ? [] : ['The photo was enlarged and may look soft. A larger original is better.']); });
        });
      } });
      msg(target, 'err', 'This photo does not fit the ' + DEV[v].toLowerCase() + ' layout', [why,
        'Quick fix: choose which part to keep and press Auto-crop. It crops and resizes the photo here in your browser.',
        'Or resize it yourself to exactly ' + W + ' × ' + Hh + ' px: in Canva use Resize > Custom size; in Photopea use Image > Canvas/Crop with ratio ' + ratioName(W, Hh) + '; then export as JPG or WebP under 8 MB.',
        bigEnough ? 'Tip: take phone photos in portrait for the phone slot and landscape for laptop.' : 'Use the original camera photo instead of a WhatsApp-forwarded copy, which is compressed.'], [focus, fix]);
    }).catch(function () { msg(target, 'err', 'Could not read this image', ['The file may be damaged. Try exporting it again as JPG.']); });
  }
  function uploadImageAll(m, file) {
    var spec = SPEC[m.variant] || SPEC.full, target = $('#img-msg');
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > MAX_IMG) { msg(target, 'err', 'Please upload a JPG, PNG or WebP photo under 8 MB.'); return; }
    readImage(file).then(function (r) {
      var small = Object.keys(spec).filter(function (v) { var s = spec[v], sc = Math.max(s[0] / r.w, s[1] / r.h); return sc > 1.15; });
      var jobs = Object.keys(spec).map(function (v) { return fitTo(r.bmp, spec[v][0], spec[v][1], 'center').then(function (b) { return { v: v, b: b }; }); });
      return Promise.all(jobs).then(function (outs) {
        var total = outs.reduce(function (a, o) { return a + o.b.size; }, 0);
        if (!quotaOk('image', total, m.key, target)) return;
        return Promise.all(outs.map(function (o) { return storeBlob(m.key, o.v, o.b, 'image', spec[o.v][0], spec[o.v][1]).then(function (ref) { return { v: o.v, ref: ref, size: o.b.size }; }); })).then(function (res) {
          var n = clone(slotOf(m)); n._kind = 'image'; n._bytes = n._bytes || {};
          res.forEach(function (x) { n[x.v] = x.ref; n._bytes[x.v] = x.size; });
          setMedia(m, n);
          msg($('#img-msg'), small.length ? 'warn' : 'ok', 'Photo cropped for ' + Object.keys(spec).map(function (v) { return DEV[v].toLowerCase(); }).join(', ') + '.',
            (small.length ? ['The photo is ' + r.w + ' × ' + r.h + ' px, smaller than ideal for: ' + small.map(function (v) { return DEV[v]; }).join(', ') + '. It may look soft. Upload a larger original for best results.'] : []).concat(['Check each crop below. If the subject is cut off, upload a separate photo for that device.']));
        });
      });
    });
  }

  function videoInspector(box, m) {
    var spec = SPEC[m.variant] || SPEC['reel-video'], cur = slotOf(m), isHero = m.variant === 'hero-video';
    box.appendChild(el('p', { class: 'hint', text: isHero ? 'Hero video: silent, loops, ' + MAX_HERO_SECONDS + ' seconds or less. Upload a portrait clip for phones and a landscape clip for laptops.' : 'Upload MP4 files for phone and laptop, or paste a YouTube / Vimeo link.' }));
    box.appendChild(el('div', { id: 'img-msg' }));
    if (!isHero) {
      var em = el('input', { id: 'insp-embed', placeholder: 'https://youtu.be/…  or  https://vimeo.com/…', maxlength: '200' }); em.value = cur.embed || '';
      em.addEventListener('change', function () {
        var v = em.value.trim();
        if (v && !/^https:\/\/(www\.)?(youtube\.com\/(watch\?v=|shorts\/|embed\/)|youtu\.be\/|vimeo\.com\/(video\/)?)[\w-]{5,}/.test(v)) { msg($('#img-msg'), 'err', 'Please paste a YouTube or Vimeo link.'); return; }
        var n = clone(cur); if (v) n.embed = v; else delete n.embed; n._kind = n._kind || 'embed'; setMedia(m, n);
      });
      box.appendChild(el('div', { class: 'f' }, [el('label', { for: 'insp-embed', text: 'YouTube or Vimeo link' }), em]));
    }
    Object.keys(spec).forEach(function (v) {
      var W = spec[v][0], Hh = spec[v][1], url = cur[v] ? (S.blobUrls[cur[v]] || (String(cur[v]).indexOf('assets/') === 0 ? ROOT + cur[v] : '')) : '';
      var inp = el('input', { type: 'file', accept: 'video/mp4,video/webm', hidden: true });
      inp.addEventListener('change', function () { if (inp.files[0]) uploadVideo(m, v, inp.files[0], isHero); inp.value = ''; });
      box.appendChild(el('div', { class: 'var' }, [
        el('div', { class: 'var-h' }, [el('span', { text: DEV[v] }), el('small', { text: W + ' × ' + Hh + ' · ' + ratioName(W, Hh) })]),
        url ? el('video', { src: url, muted: true, playsinline: true, controls: true }) : el('p', { class: 'hint', text: 'Using the original video' }),
        el('div', { class: 'acts' }, [el('button', { class: 'b sm', text: 'Upload ' + DEV[v].toLowerCase() + ' video', onclick: function () { inp.click(); } }), inp]),
        el('div', { 'data-msg': v })]));
    });
    if (Object.keys(cur).length) box.appendChild(el('button', { class: 'b sm', text: 'Restore original video', onclick: function () { setMedia(m, undefined); } }));
  }
  function uploadVideo(m, v, file, isHero) {
    var target = $('[data-msg="' + v + '"]'), spec = (SPEC[m.variant] || SPEC['reel-video'])[v], W = spec[0], Hh = spec[1];
    var ff = 'ffmpeg -i input.mp4 -vf "scale=' + W + ':' + Hh + ':force_original_aspect_ratio=increase,crop=' + W + ':' + Hh + '"' + (isHero ? ' -t 10 -an' : '') + ' -c:v libx264 -crf 26 -preset slow -movflags +faststart output.mp4';
    var howto = ['Free fix with HandBrake: Dimensions > set ' + W + ' × ' + Hh + ' with cropping on, Video > H.264, Quality RF 26' + (isHero ? ', and trim to under ' + MAX_HERO_SECONDS + ' seconds with no audio.' : '.'),
      'In Canva or CapCut: create a custom ' + W + ' × ' + Hh + ' video, place your clip, export as MP4.',
      el('li', {}, ['Command line: ', el('code', { text: ff })])];
    if (!/^video\/(mp4|webm)$/.test(file.type)) { msg(target, 'err', 'Please upload an MP4 or WebM video.', ['iPhone .mov files: export as MP4 first.'].concat(howto)); return; }
    if (file.size > MAX_VID) { msg(target, 'err', 'Video is too large (' + (file.size / 1048576).toFixed(0) + ' MB). Maximum 50 MB.', howto); return; }
    var url = URL.createObjectURL(file), vid = D.createElement('video'); vid.preload = 'metadata'; vid.muted = true;
    vid.onloadedmetadata = function () {
      var w = vid.videoWidth, h = vid.videoHeight, dur = vid.duration, want = W / Hh, got = w / h, problems = [];
      if (Math.abs(got - want) / want > 0.02) problems.push('Its shape is ' + ratioName(w, h) + ' (' + w + ' × ' + h + '), but the ' + DEV[v].toLowerCase() + ' slot needs ' + ratioName(W, Hh) + ' (' + W + ' × ' + Hh + ').');
      else if (w < W * 0.9) problems.push('It is ' + w + ' × ' + h + ', smaller than the ' + W + ' × ' + Hh + ' needed.');
      if (isHero && dur > MAX_HERO_SECONDS + 0.5) problems.push('It is ' + Math.round(dur) + ' seconds long. Hero videos must be ' + MAX_HERO_SECONDS + ' seconds or less so the page loads fast.');
      URL.revokeObjectURL(url);
      if (problems.length) { msg(target, 'err', 'This video does not fit the ' + DEV[v].toLowerCase() + ' layout', problems.concat(howto)); return; }
      if (!quotaOk('video', file.size, m.key, target)) return;
      storeBlob(m.key, v, file, 'video', w, h).then(function (ref) { commitVariant(m, v, ref, file.size, 'video'); msg($('#img-msg'), 'ok', DEV[v] + ' video added.'); });
    };
    vid.onerror = function () { URL.revokeObjectURL(url); msg(target, 'err', 'This video could not be read by the browser.', howto); };
    vid.src = url;
  }

  /* ---------------- business panel ---------------- */
  var BIZ_FIELDS = [['name', 'Business name'], ['tagline', 'Tagline'], ['designer', 'Lead designer name'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp number (with country code, digits only)'], ['email', 'Email'],
    ['address', 'Full address'], ['city', 'City'], ['state', 'State'], ['areas', 'Areas served (comma separated)'], ['map_query', 'Google Map search text'], ['maps_url', 'Google Maps link'], ['hours', 'Opening hours'],
    ['facebook', 'Facebook URL'], ['instagram', 'Instagram URL'], ['youtube', 'YouTube URL'], ['pinterest', 'Pinterest URL'], ['linkedin', 'LinkedIn URL'],
    ['price_1', 'Starting price: package 1'], ['price_2', 'Starting price: package 2'], ['price_3', 'Starting price: package 3'],
    ['stat_projects', 'Projects completed (real number or blank)'], ['stat_years', 'Years of practice (or blank)'], ['stat_cities', 'Cities served (or blank)'], ['stat_designers', 'Designers (or blank)']];
  function validBiz(k, v) {
    if (!v) return true;
    if (/^(facebook|instagram|youtube|pinterest|linkedin|maps_url)$/.test(k)) return /^https:\/\/[^\s<>"]+$/.test(v);
    if (k === 'whatsapp') return /^[0-9]{10,15}$/.test(v);
    if (k === 'phone') return /^[0-9+ ()-]{8,20}$/.test(v);
    if (k === 'email') return /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(v);
    if (/^stat_/.test(k)) return /^[0-9]{1,6}\+?$/.test(v);
    return v.length <= 300;
  }
  function buildBusiness() {
    var f = $('#biz-form'); f.textContent = '';
    BIZ_FIELDS.forEach(function (x) {
      var k = x[0], cur = S.draft.business[k] !== undefined ? S.draft.business[k] : C.business[k];
      var inp = el(k === 'address' ? 'textarea' : 'input', { id: 'b-' + k, maxlength: '300' });
      inp.value = Array.isArray(cur) ? cur.join(', ') : (cur || '');
      inp.addEventListener('change', function () {
        var v = inp.value.trim();
        if (!validBiz(k, v)) { inp.setCustomValidity('Please check this value'); inp.reportValidity(); return; }
        inp.setCustomValidity('');
        change('business', 'business', k, k === 'areas' ? v.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : v);
        if (k === 'name') $('#t-name').textContent = v;
      });
      f.appendChild(el('div', { class: 'f' }, [el('label', { for: 'b-' + k, text: x[1] }), inp]));
    });
  }

  /* ---------------- theme panel ---------------- */
  var COLS = [['bg', 'Background'], ['bg2', 'Alternate background'], ['surface', 'Cards'], ['ink', 'Text'], ['ink2', 'Muted text'], ['accent', 'Accent'], ['accentInk', 'Text on accent'], ['line', 'Lines']];
  function lum(hex) { var c = [1, 3, 5].map(function (i) { var v = parseInt(hex.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function th(k) { return S.draft.theme[k] || C.theme[k]; }
  function buildTheme() {
    var pr = $('#presets'); pr.textContent = '';
    Object.keys(C.themePresets).forEach(function (name) {
      var p = C.themePresets[name];
      pr.appendChild(el('button', { onclick: function () {
        var h = H('theme'); var before = {}; Object.keys(p).forEach(function (k) { before[k] = S.draft.theme[k]; });
        // record the whole preset as one undo step
        h.past.push({ kind: 'themeset', key: name, before: before, after: p }); if (h.past.length > 3) h.past.shift(); h.future = [];
        Object.keys(p).forEach(function (k) { S.draft.theme[k] = p[k]; });
        save(); pushPreview(); buildTheme(); refreshUndoButtons();
      } }, [name, el('span', { class: 'sw' }, ['bg', 'surface', 'ink', 'accent'].map(function (k) { var i = el('i'); i.style.background = p[k]; return i; }))]));
    });
    var c = $('#colors'); c.textContent = '';
    COLS.forEach(function (x) {
      var pick = el('input', { type: 'color', id: 'c-' + x[0], 'aria-label': x[1] }), txt = el('input', { maxlength: '7', 'aria-label': x[1] + ' hex' });
      pick.value = th(x[0]); txt.value = th(x[0]);
      var set = function (v) { if (HEX.test(v)) { pick.value = v; txt.value = v; change('theme', 'theme', x[0], v.toLowerCase()); checkContrast(); } };
      pick.addEventListener('input', function () { txt.value = pick.value; });
      pick.addEventListener('change', function () { set(pick.value); });
      txt.addEventListener('change', function () { set(txt.value.trim()); });
      c.appendChild(el('div', { class: 'f' }, [el('label', { for: 'c-' + x[0], text: x[1] }), el('div', { class: 'row' }, [pick, txt])]));
    });
    var fo = $('#fonts'); fo.textContent = '';
    [['fontHead', 'Heading font', C.fonts.heading], ['fontBody', 'Body font', C.fonts.body]].forEach(function (x) {
      var s = el('select', { id: 'f-' + x[0] }, x[2].map(function (n) { return el('option', { value: n, text: n }); }));
      s.value = th(x[0]); s.addEventListener('change', function () { change('theme', 'theme', x[0], s.value); });
      fo.appendChild(el('div', { class: 'f' }, [el('label', { for: 'f-' + x[0], text: x[1] }), s]));
    });
    checkContrast();
  }
  function checkContrast() {
    var a = contrast(th('ink'), th('bg')), b = contrast(th('accentInk'), th('accent')), c = contrast(th('ink2'), th('bg'));
    var p = $('#contrast'), bad = [];
    if (a < 4.5) bad.push('text on background ' + a.toFixed(1) + ':1'); if (b < 4.5) bad.push('button text ' + b.toFixed(1) + ':1'); if (c < 4.5) bad.push('muted text ' + c.toFixed(1) + ':1');
    p.textContent = bad.length ? '⚠ Low contrast: ' + bad.join(', ') + '. Aim for 4.5:1 or more so everyone can read it.' : '✓ Colour contrast is readable (4.5:1 or better).';
    p.style.color = bad.length ? '#b7791f' : '#1f8a4c';
  }

  /* ---------------- media panel + quota ---------------- */
  function refreshMedia() {
    var u = usage(), l = limits(), q = $('#quota'); q.textContent = '';
    [['Images', u.images, l.images, ''], ['Videos', u.videos, l.videos, ''], ['Storage', +(u.bytes / 1048576).toFixed(1), l.storageMB, ' MB']].forEach(function (x) {
      var pct = Math.min(100, x[1] / x[2] * 100), mt = el('div', { class: 'meter' + (pct >= 100 ? ' full' : pct > 80 ? ' hi' : '') }), bar = el('i'); bar.style.width = pct + '%'; mt.appendChild(bar);
      q.appendChild(el('div', {}, [el('div', { class: 'q-row' }, [el('span', { text: x[0] }), el('span', { text: x[1] + x[3] + ' of ' + x[2] + x[3] })]), mt]));
    });
    q.appendChild(el('p', { class: 'hint', text: 'Plan includes ' + l.images + ' images, ' + l.videos + ' videos and ' + (l.storageMB / 1024).toFixed(0) + ' GB. Extra images and videos are billed separately.' }));
    var ul = $('#media-list'); ul.textContent = '';
    Object.keys(S.draft.media).forEach(function (slot) {
      var e = S.draft.media[slot], first = e.m || e.t || e.d; if (!first && !e.embed) return;
      var src = S.blobUrls[first] || (String(first || '').indexOf('assets/') === 0 ? ROOT + first : '');
      ul.appendChild(el('li', {}, [e._kind === 'video' || e.embed ? el('span', { text: '▶' }) : el('img', { src: src || '../assets/images/favicon.svg', alt: '' }), el('span', { text: slot })]));
    });
    if (!ul.children.length) ul.appendChild(el('li', {}, [el('span', { text: '—' }), el('span', { text: 'No custom media yet. The website uses its original photos.' })]));
  }

  /* ---------------- pages ---------------- */
  var PAGES = [];
  function buildPages() {
    fetch(ROOT + 'data/pages.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (list) {
      PAGES = list.map(function (p) { return { path: p.path || 'home', title: p.title }; });
      var vis = (S.pub.pages && S.pub.pages.visible) || [];
      var ok = function (p) { if (!vis.length || p === 'home') return true; return vis.some(function (x) { x = x.trim(); return x === p || (x.slice(-2) === '/*' && p.indexOf(x.slice(0, -2) + '/') === 0) || (x.slice(-2) === '/*' && p === x.slice(0, -2)); }); };
      var sel = $('#page-sel'); sel.textContent = '';
      PAGES.filter(function (p) { return ok(p.path); }).forEach(function (p) { sel.appendChild(el('option', { value: p.path, text: p.title + (p.path === 'home' ? '' : '  (/' + p.path + ')') })); });
      sel.value = S.page;
      $('#pages-note').textContent = vis.length ? 'Your demo shows ' + PAGES.filter(function (p) { return ok(p.path); }).length + ' of ' + PAGES.length + ' pages. Your website provider controls which pages are included.' : 'All ' + PAGES.length + ' pages are live. Click one to edit it.';
      var render = function () {
        var f = $('#page-filter').value.toLowerCase(), ul = $('#page-list'); ul.textContent = '';
        PAGES.filter(function (p) { return !f || (p.title + p.path).toLowerCase().indexOf(f) >= 0; }).forEach(function (p) {
          var on = ok(p.path);
          ul.appendChild(el('li', {}, [el('button', { class: on ? '' : 'off', text: p.title + (on ? '' : ' (not in your plan)'), disabled: !on, onclick: function () { loadPage(p.path); } })]));
        });
      };
      $('#page-filter').addEventListener('input', render); render();
    });
  }

  /* ---------------- layout + UI ---------------- */
  var DEVW = { m: [390, 844], t: [820, 1180], d: [1366, 860] };
  function sizeFrame() {
    var w = DEVW[S.dev][0], h = DEVW[S.dev][1], st = $('#stage'), avail = st.clientWidth - 36, sc = Math.min(1, avail / w);
    var fw = $('#frame-wrap'); fw.style.width = w + 'px'; fw.style.height = h + 'px'; fw.style.transform = 'scale(' + sc + ')';
    fw.style.marginBottom = (-(1 - sc) * h) + 'px';
  }
  function bindUI() {
    $$('.tabs [data-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        $$('.tabs [data-tab]').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
        $$('.panel').forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== b.getAttribute('data-tab'); });
        if (b.getAttribute('data-tab') === 'media') refreshMedia();
      });
    });
    $$('.seg [data-dev]').forEach(function (b) { b.addEventListener('click', function () { S.dev = b.getAttribute('data-dev'); $$('.seg [data-dev]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); sizeFrame(); }); });
    $('#page-sel').addEventListener('change', function () { loadPage($('#page-sel').value); });
    $$('[data-undo]').forEach(function (b) { b.addEventListener('click', function () { var sec = b.getAttribute('data-undo'); themeAware(sec, 'undo'); }); });
    $$('[data-redo]').forEach(function (b) { b.addEventListener('click', function () { var sec = b.getAttribute('data-redo'); themeAware(sec, 'redo'); }); });
    addEventListener('resize', sizeFrame);
    $('#btn-preview').addEventListener('click', function () { flushPending(); save(); window.open(ROOT + (S.page === 'home' ? '' : S.page + '/') + '?demo=' + encodeURIComponent(S.key) + '&preview=1', '_blank', 'noopener'); });
    $('#btn-logout').addEventListener('click', function () { sessionStorage.removeItem('kd.sess.' + S.key); S.password = null; location.reload(); });
    $('#btn-publish').addEventListener('click', publish);
    D.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && !/INPUT|TEXTAREA/.test(D.activeElement.tagName)) { e.preventDefault(); var sec = S.sel && S.sel.section; if (sec) ((e.key.toLowerCase() === 'y' || e.shiftKey) ? redo : undo)(sec); } });
    refreshUndoButtons();
  }
  // preset changes are stored as one step containing several colours
  function themeAware(sec, dir) {
    var h = H(sec), stack = dir === 'undo' ? h.past : h.future, e = stack[stack.length - 1];
    if (e && e.kind === 'themeset') {
      stack.pop(); var vals = dir === 'undo' ? e.before : e.after;
      Object.keys(vals).forEach(function (k) { if (vals[k] === undefined) delete S.draft.theme[k]; else S.draft.theme[k] = vals[k]; });
      (dir === 'undo' ? h.future : h.past).push(e);
      save(); pushPreview(); buildTheme(); refreshUndoButtons(); return;
    }
    (dir === 'undo' ? undo : redo)(sec);
  }

  /* ---------------- publish ---------------- */
  function dialog(title, bodyNodes, actions) {
    var d = $('#dlg'), f = $('#dlg-body'); f.textContent = '';
    f.appendChild(el('h2', { text: title })); bodyNodes.forEach(function (n) { f.appendChild(n); });
    f.appendChild(el('div', { class: 'acts' }, actions || [el('button', { class: 'b', value: 'close', text: 'Close' })]));
    if (!d.open) d.showModal(); return f;
  }
  function collect() {
    // replace local (idb:) media with repository paths, return files to upload
    var out = clone(S.draft), files = [], jobs = [];
    delete out._base;
    Object.keys(out.media).forEach(function (slot) {
      ['m', 't', 'd'].forEach(function (v) {
        var u = out.media[slot][v]; if (typeof u !== 'string' || u.indexOf('idb:') !== 0) return;
        jobs.push(L.idbGet(u.slice(4)).then(function (r) {
          if (!r) { delete out.media[slot][v]; return; }
          return r.blob.arrayBuffer().then(function (buf) {
            return L.sha256hex(buf).then(function (hx) {
              var ext = r.type === 'video/webm' ? 'webm' : r.type === 'video/mp4' ? 'mp4' : 'webp';
              var path = 'assets/uploads/' + S.key + '/' + slot.replace(/[^\w.-]/g, '_').slice(0, 60) + '-' + v + '-' + hx.slice(0, 10) + '.' + ext;
              out.media[slot][v] = path; files.push({ path: path, data: new Uint8Array(buf) });
            });
          });
        }));
      });
    });
    return Promise.all(jobs).then(function () {
      var u = usage(); out.usage = u; out.rev = (S.pub.rev || 0) + 1; out.updated = new Date().toISOString();
      out.auth = S.pub.auth; out.limits = S.pub.limits; out.pages = S.pub.pages; out.active = S.pub.active; // owner-controlled fields never change here
      return { json: out, files: files };
    });
  }
  function finish(out) {
    S.pub = clone(out.json); S.draft = clone(out.json); S.draft._base = S.pub.rev;
    try { sessionStorage.removeItem('kd.t.' + S.key); } catch (e) {}
    save(); status('Published · live in about a minute', false); refreshMedia(); pushPreview();
  }
  function publish() {
    flushPending();
    var u = usage(), l = limits();
    if (u.images > l.images || u.videos > l.videos || u.bytes > l.storageMB * 1048576) { dialog('Plan limit exceeded', [el('p', { text: 'Remove some media or contact your website provider to extend your plan. Extra images and videos are billed.' })]); return; }
    var mode = C.publish.mode, bar = el('div', { class: 'progress' }, [el('i')]), note = el('p', { class: 'hint', text: 'Preparing files…' });
    var go = function (fn) { dialog('Publishing', [note, bar], []); return collect().then(fn).catch(function (err) { dialog('Publishing failed', [el('p', { text: String(err && err.message || err) }), el('p', { class: 'hint', text: 'Your draft is safe on this device. Try again, or contact your website provider.' })]); }); };
    var prog = function (i, n, t) { $('i', bar).style.width = Math.round(i / n * 100) + '%'; note.textContent = t; };
    if (mode === 'worker' && C.publish.endpoint) {
      var pw = el('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Your dashboard password', required: true });
      dialog('Publish to your live website', [el('p', { class: 'hint', text: 'Confirm your password to publish.' }), pw], [el('button', { class: 'b', value: 'cancel', text: 'Cancel' }), el('button', { class: 'b primary', text: 'Publish now', onclick: function (e) { e.preventDefault(); var p = pw.value; go(function (out) {
        prog(1, 3, 'Uploading ' + out.files.length + ' file(s)…');
        var body = JSON.stringify({ key: S.key, password: p, data: out.json, files: out.files.map(function (f) { return { path: f.path, b64: L.b64(f.data) }; }) });
        return fetch(C.publish.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, credentials: 'omit' }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Server refused the publish'); prog(3, 3, 'Done'); finish(out); dialog('Published', [el('p', { text: 'Your website will update in about a minute.' })]); }); });
      }); } })]);
      return;
    }
    if (mode === 'github' && C.publish.repo) {
      var tok = el('input', { type: 'password', placeholder: 'GitHub fine-grained token (contents: read and write)', autocomplete: 'off' }); tok.value = sessionStorage.getItem('kd.gh') || '';
      dialog('Publish with GitHub', [el('p', { class: 'hint', text: 'For the website owner. The token is kept only in this browser tab.' }), tok], [el('button', { class: 'b', value: 'cancel', text: 'Cancel' }), el('button', { class: 'b primary', text: 'Publish now', onclick: function (e) { e.preventDefault(); var t = tok.value.trim(); sessionStorage.setItem('kd.gh', t); go(function (out) { return ghPublish(t, out, prog).then(function () { finish(out); dialog('Published', [el('p', { text: 'Committed to GitHub. GitHub Pages updates in about a minute.' })]); }); }); } })]);
      return;
    }
    // default: download a package for the website owner to upload
    go(function (out) {
      var files = out.files.map(function (f) { return { name: f.path, data: f.data }; });
      files.push({ name: C.tenants.path + S.key + '.json', data: new TextEncoder().encode(JSON.stringify(out.json, null, 1)) });
      L.download(L.zip(files), 'publish-' + S.key + '-rev' + out.json.rev + '.zip');
      finish(out);
      dialog('Package ready', [el('p', { text: 'A ZIP with your changes was downloaded. Send it to your website provider, or upload its folders to the GitHub repository (same folder structure). The site updates about a minute after upload.' }),
        el('p', { class: 'hint', text: 'Ask your provider to switch on one-click publishing (worker mode) to skip this step.' })]);
    });
  }
  function ghPublish(token, out, prog) {
    var api = 'https://api.github.com/repos/' + C.publish.repo + '/contents/', br = C.publish.branch || 'main';
    var hdr = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    var all = out.files.concat([{ path: C.tenants.path + S.key + '.json', data: new TextEncoder().encode(JSON.stringify(out.json, null, 1)) }]);
    var i = 0;
    return all.reduce(function (p, f) {
      return p.then(function () {
        prog(++i, all.length, 'Uploading ' + f.path);
        return fetch(api + f.path + '?ref=' + br, { headers: hdr }).then(function (r) { return r.ok ? r.json() : {}; }).then(function (ex) {
          return fetch(api + f.path, { method: 'PUT', headers: hdr, body: JSON.stringify({ message: 'Dashboard publish: ' + S.key, content: L.b64(f.data), branch: br, sha: ex.sha }) })
            .then(function (r) { if (!r.ok) return r.json().then(function (j) { throw new Error('GitHub: ' + (j.message || r.status)); }); });
        });
      });
    }, Promise.resolve());
  }

  initLogin();
})();
