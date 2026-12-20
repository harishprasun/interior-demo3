/* editor.js: loaded only inside the admin dashboard's preview frame (?edit=1,
   same-origin parent). Gives Elementor-style editing: click any text to type,
   click any image or video to replace it, click a section to manage it.
   Talks to the dashboard with postMessage restricted to this origin. */
(function () {
  'use strict';
  var D = document, KD = window.KD, ORIGIN = location.origin;
  if (!KD || window.parent === window) return;
  var $$ = function (s, c) { return Array.prototype.slice.call((c || D).querySelectorAll(s)); };
  D.documentElement.classList.add('editing');
  function post(m) { window.parent.postMessage(m, ORIGIN); }
  var PE = (function () { try { var t = D.createElement('div'); t.contentEditable = 'plaintext-only'; return t.contentEditable === 'plaintext-only'; } catch (e) { return false; } })();

  // serialise an element back to the editor text format: *em* and {tokens}
  function serial(el) {
    var out = '';
    el.childNodes.forEach(function (n) {
      if (n.nodeType === 3) out += n.textContent;
      else if (n.nodeType === 1) {
        if (n.hasAttribute('data-b')) out += '{' + ({ whatsapp_display: 'phone' }[n.getAttribute('data-b')] || n.getAttribute('data-b')) + '}';
        else if (n.tagName === 'EM') out += '*' + n.textContent + '*';
        else if (n.tagName === 'BR') out += ' ';
        else if (n.tagName !== 'svg' && n.tagName !== 'SVG') out += serial(n);
      }
    });
    return out.replace(/\s+/g, ' ');
  }
  function sectionOf(el) { var s = el.closest('[data-section]'); return s ? s.getAttribute('data-section') : 'global'; }
  function labelOf(s) {
    var h = s.querySelector('h1,h2,h3'), id = s.getAttribute('data-section');
    var tail = id.split('.').pop();
    return (tail.charAt(0).toUpperCase() + tail.slice(1)).replace(/-/g, ' ') + (h ? ' · ' + h.textContent.trim().slice(0, 40) : '');
  }
  function sections() {
    var hid = (KD.data && KD.data.sections) || {};
    return $$('[data-section]').map(function (s) { var id = s.getAttribute('data-section'); return { id: id, label: labelOf(s), hidden: hid[id] === false }; });
  }

  var current = null;
  function stopEdit() {
    if (!current) return;
    current.removeAttribute('contenteditable');
    post({ type: 'kd:commit', key: current.getAttribute('data-k'), section: sectionOf(current) });
    current = null;
  }
  function startEdit(el) {
    if (current === el) return;
    stopEdit(); current = el;
    // un-split animated headings so typing works naturally
    if (el.getAttribute('data-split')) { var txt = serial(el); KD.setRich(el, txt, KD.business || {}); el.removeAttribute('data-split'); }
    el.contentEditable = PE ? 'plaintext-only' : 'true';
    el.focus();
  }

  D.addEventListener('click', function (e) {
    var t = e.target;
    var sec = t.closest('[data-section]');
    $$('[data-section].sel').forEach(function (s) { s.classList.remove('sel'); });
    if (sec) sec.classList.add('sel');
    var media = t.closest('[data-img],[data-vid],[data-img-avatar]') || (t.closest('.media,.reel,.hero-media') && (t.closest('.media,.reel,.hero-media').querySelector('[data-img],[data-vid]')));
    var text = t.closest('[data-k]');
    if (t.closest('a,button,summary,label,form') || media || text) e.preventDefault();
    if (text) {
      startEdit(text);
      var link = text.closest('[data-kl]') || (text.hasAttribute('data-kl') ? text : null);
      post({ type: 'kd:select', kind: 'text', key: text.getAttribute('data-k'), section: sectionOf(text), value: serial(text),
        tag: text.tagName.toLowerCase(), link: link ? { key: link.getAttribute('data-kl') + '@href', href: link.getAttribute('href') } : null });
      return;
    }
    stopEdit();
    if (media) {
      var isVid = media.hasAttribute('data-vid'), slot = media.getAttribute('data-img') || media.getAttribute('data-vid') || media.getAttribute('data-img-avatar');
      var info = { type: 'kd:select', kind: isVid ? 'video' : 'image', key: slot, section: sectionOf(media), variant: media.getAttribute('data-variant') || (media.hasAttribute('data-img-avatar') ? 'avatar' : 'full') };
      if (isVid) { info.current = { m: media.getAttribute('data-m'), t: media.getAttribute('data-t'), d: media.getAttribute('data-d'), embed: media.getAttribute('data-embed') }; info.variant = media.tagName === 'VIDEO' ? 'hero-video' : 'reel-video'; }
      else { var img = media.querySelector('img'); info.current = { src: img ? img.currentSrc || img.src : '', alt: img ? img.alt : '' }; }
      post(info); return;
    }
    if (sec) post({ type: 'kd:select', kind: 'section', section: sec.getAttribute('data-section'), label: labelOf(sec) });
  }, true);

  D.addEventListener('input', function (e) {
    var el = e.target.closest && e.target.closest('[data-k]'); if (!el) return;
    post({ type: 'kd:edit', key: el.getAttribute('data-k'), section: sectionOf(el), value: serial(el) });
  });
  D.addEventListener('keydown', function (e) {
    if (current && e.key === 'Enter') { e.preventDefault(); current.blur(); stopEdit(); }
    if (current && e.key === 'Escape') { current.blur(); stopEdit(); }
    // forward undo/redo shortcuts to the dashboard
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'y' || e.key === 'Z')) { e.preventDefault(); post({ type: 'kd:key', key: (e.key === 'y' || e.shiftKey) ? 'redo' : 'undo' }); }
  });
  D.addEventListener('focusout', function (e) { if (current && e.target === current) setTimeout(function () { if (D.activeElement !== current) stopEdit(); }, 0); });
  D.addEventListener('submit', function (e) { e.preventDefault(); }, true);

  window.addEventListener('message', function (e) {
    if (e.origin !== ORIGIN || !e.data) return;
    var m = e.data;
    if (m.type === 'kd:apply') {
      var active = current;
      if (active) active.removeAttribute('data-k-lock');
      var keep = active ? serial(active) : null;
      KD.apply(m.data);
      if (active && keep !== null && m.keepFocus) { KD.setRich(active, keep, KD.business || {}); }
      post({ type: 'kd:sections', sections: sections() });
    }
    if (m.type === 'kd:goto') {
      var s = D.querySelector('[data-section="' + CSS.escape(m.section) + '"]');
      if (s) { s.scrollIntoView({ behavior: 'smooth', block: 'start' }); $$('[data-section].sel').forEach(function (x) { x.classList.remove('sel'); }); s.classList.add('sel'); }
    }
  });
  // reveal every animated element so nothing is hidden while editing
  $$('.split,.fade-up').forEach(function (el) { el.classList.add('in'); });
  post({ type: 'kd:ready', page: KD.page, title: D.title, sections: sections(), editable: $$('[data-k]').length });
})();
