/* owner.js: converts the private customer Excel sheet into per-customer profiles in the browser. */
(function () {
  'use strict';
  var C = window.SITE_CONFIG, L = window.KDL, el = L.el, D = document;
  var KEY_RE = /^[a-z0-9][a-z0-9-]{3,47}$/, HEX = /^#[0-9a-fA-F]{6}$/;
  var BIZ = { business_name: 'name', tagline: 'tagline', designer_name: 'designer', phone: 'phone', whatsapp: 'whatsapp', email: 'email', address: 'address', city: 'city', state: 'state', areas_served: 'areas', map_query: 'map_query', maps_url: 'maps_url', facebook: 'facebook', instagram: 'instagram', youtube: 'youtube', pinterest: 'pinterest', linkedin: 'linkedin', hours: 'hours', price_1bhk: 'price_1', price_2bhk: 'price_2', price_3bhk: 'price_3', stat_projects: 'stat_projects', stat_years: 'stat_years', stat_cities: 'stat_cities', stat_designers: 'stat_designers' };
  var COLORS = { color_bg: 'bg', color_bg2: 'bg2', color_surface: 'surface', color_text: 'ink', color_text_muted: 'ink2', color_accent: 'accent', color_accent_text: 'accentInk', color_line: 'line' };
  var base = D.getElementById('base'); base.value = localStorage.getItem('kd.owner.base') || (location.origin + location.pathname.replace(/admin\/owner\.html$/, ''));
  base.addEventListener('change', function () { localStorage.setItem('kd.owner.base', base.value.trim()); });
  var drop = D.getElementById('drop'), file = D.getElementById('file'), out = D.getElementById('out');
  drop.addEventListener('click', function () { file.click(); });
  drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
  drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
  drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) run(e.dataTransfer.files[0]); });
  file.addEventListener('change', function () { if (file.files[0]) run(file.files[0]); });
  function rand() { var a = crypto.getRandomValues(new Uint8Array(4)); return Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  function slug(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'site'; }
  function run(f) {
    out.textContent = 'Reading…';
    f.arrayBuffer().then(function (buf) { return L.readXlsx(buf, 'Customers'); }).then(function (rows) {
      rows = rows.filter(function (r) { return r.business_name; });
      return Promise.all(rows.map(function (r) {
        var key = String(r.demo_key || '').toLowerCase(), generated = false;
        if (!KEY_RE.test(key)) { key = slug(r.tenant_id || r.business_name) + '-' + rand(); generated = true; }
        return fetch('../' + C.tenants.path + key + '.json', { cache: 'no-store' }).then(function (x) { return x.ok ? x.json() : {}; }).catch(function () { return {}; }).then(function (old) {
          var biz = {}; Object.keys(BIZ).forEach(function (k) { if (r[k]) biz[BIZ[k]] = r[k]; });
          if (biz.whatsapp) biz.whatsapp = biz.whatsapp.replace(/\D/g, '');
          if (biz.areas) biz.areas = biz.areas.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
          var theme = Object.assign({}, C.themePresets[r.theme_preset] || {});
          Object.keys(COLORS).forEach(function (k) { if (HEX.test(r[k] || '')) theme[COLORS[k]] = r[k]; });
          if (r.font_heading) theme.fontHead = r.font_heading; if (r.font_body) theme.fontBody = r.font_body;
          var num = function (v, d) { var n = parseInt(v, 10); return isNaN(n) ? d : n; };
          var authP = r.admin_password ? L.hash(r.admin_password) : Promise.resolve(old.auth || null);
          return authP.then(function (auth) {
            return { generated: generated, data: {
              key: key, id: r.tenant_id || slug(r.business_name), active: !/^(no|false|0|n)$/i.test(r.active || ''),
              business: biz, theme: Object.assign(theme, (old.theme && JSON.stringify(old._sheet_theme) === JSON.stringify(theme)) ? old.theme : {}), _sheet_theme: theme,
              pages: { visible: String(r.visible_pages || '').split(/[,\n]/).map(function (s) { return s.trim(); }).filter(Boolean) },
              limits: { images: num(r.max_images, 200), videos: num(r.max_videos, 30), storageMB: num(r.max_storage_mb, 1024) },
              auth: auth, content: old.content || {}, media: old.media || {}, sections: old.sections || {},
              usage: old.usage || { images: 0, videos: 0, bytes: 0 }, updated: new Date().toISOString(), rev: (old.rev || 0) + 1 } };
          });
        });
      }));
    }).then(function (res) {
      out.textContent = '';
      var b = base.value.trim().replace(/\/?$/, '/'), csv = [['tenant_id', 'business_name', 'demo_key', 'demo_url', 'admin_url', 'active']];
      var t = el('table', { class: 'tbl' }, [el('tr', {}, ['Business', 'Demo link', 'Dashboard', 'Pages', 'Status'].map(function (h) { return el('th', { text: h }); }))]);
      res.forEach(function (x) {
        var d = x.data, url = b + '?demo=' + d.key, adm = b + 'admin/?demo=' + d.key;
        csv.push([d.id, d.business.name, d.key, url, adm, d.active ? 'yes' : 'no']);
        t.appendChild(el('tr', {}, [el('td', { text: d.business.name }), el('td', {}, [el('code', { text: url })]), el('td', {}, [el('code', { text: adm })]),
          el('td', { text: d.pages.visible.length ? d.pages.visible.length + ' selected' : 'All' }), el('td', { text: (d.active ? 'Active' : 'Hidden') + (x.generated ? ' · new key: copy it into the Excel demo_key column' : '') + (d.auth ? '' : ' · no password set') })]));
      });
      var enc = new TextEncoder(), files = res.map(function (x) { return { name: 'data/t/' + x.data.key + '.json', data: enc.encode(JSON.stringify(x.data, null, 1)) }; });
      var csvText = csv.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
      files.push({ name: 'demo-links.csv', data: enc.encode(csvText) });
      out.appendChild(el('p', { class: 'hint', text: res.length + ' customers converted. Dashboard edits already published by customers are kept.' }));
      out.appendChild(t);
      out.appendChild(el('p', {}, [el('button', { class: 'b primary', text: 'Download profiles ZIP', onclick: function () { L.download(L.zip(files), 'customer-profiles.zip'); } })]));
      out.appendChild(el('p', { class: 'hint', text: 'Do not upload demo-links.csv or tenants.xlsx to the public repository.' }));
    }).catch(function (e) { out.textContent = 'Could not read the file: ' + e.message; });
  }
})();
