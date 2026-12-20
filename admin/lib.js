/* lib.js: small dependency-free helpers for the dashboard:
   password hashing (WebCrypto PBKDF2), IndexedDB media store, ZIP read/write,
   Excel (.xlsx) reader. */
(function () {
  'use strict';
  var L = window.KDL = {};

  /* ---------- base64 ---------- */
  L.b64 = function (buf) { var s = '', b = new Uint8Array(buf); for (var i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  L.unb64 = function (s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

  /* ---------- PBKDF2-SHA256 ---------- */
  L.pbkdf2 = function (password, saltBytes, iter) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
      .then(function (k) { return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations: iter }, k, 256); });
  };
  L.verify = function (password, auth) {
    if (!auth || !auth.salt || !auth.hash) return Promise.resolve(false);
    return L.pbkdf2(password, L.unb64(auth.salt), auth.iter || 100000).then(function (bits) {
      var a = new Uint8Array(bits), b = L.unb64(auth.hash), diff = a.length ^ b.length;
      for (var i = 0; i < a.length && i < b.length; i++) diff |= a[i] ^ b[i];   // constant-time compare
      return diff === 0;
    });
  };
  L.hash = function (password) {
    var salt = crypto.getRandomValues(new Uint8Array(16));
    return L.pbkdf2(password, salt, 100000).then(function (bits) { return { salt: L.b64(salt), hash: L.b64(bits), iter: 100000 }; });
  };
  L.sha256hex = function (buf) {
    return crypto.subtle.digest('SHA-256', buf).then(function (h) { return Array.prototype.map.call(new Uint8Array(h), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); });
  };

  /* ---------- IndexedDB media store (drafts survive reloads) ---------- */
  var dbp = null;
  function db() {
    return dbp || (dbp = new Promise(function (res, rej) {
      var r = indexedDB.open('kd-media', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('files', { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    }));
  }
  function tx(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction('files', mode), s = t.objectStore('files'), out = fn(s); t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); }; t.onerror = function () { rej(t.error); }; }); }); }
  L.idbPut = function (rec) { return tx('readwrite', function (s) { s.put(rec); }); };
  L.idbGet = function (id) { return tx('readonly', function (s) { return s.get(id); }); };
  L.idbDel = function (id) { return tx('readwrite', function (s) { s.delete(id); }); };

  /* ---------- CRC32 + ZIP writer (stored, no compression; media is already compressed) ---------- */
  var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { var c = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  L.zip = function (files) {   // files: [{name, data: Uint8Array}]
    var parts = [], central = [], offset = 0, enc = new TextEncoder();
    files.forEach(function (f) {
      var name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true); h.setUint16(26, name.length, true);
      parts.push(new Uint8Array(h.buffer), name, f.data);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
      central.push(new Uint8Array(c.buffer), name);
      offset += 30 + name.length + size;
    });
    var cs = central.reduce(function (a, b) { return a + b.length; }, 0);
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [new Uint8Array(e.buffer)]), { type: 'application/zip' });
  };

  /* ---------- ZIP reader (for .xlsx) using the browser's built-in inflate ---------- */
  L.unzip = function (buf) {
    var dv = new DataView(buf), u8 = new Uint8Array(buf), i = buf.byteLength - 22;
    while (i >= 0 && dv.getUint32(i, true) !== 0x06054b50) i--;
    if (i < 0) return Promise.reject(new Error('Not a ZIP/XLSX file'));
    var n = dv.getUint16(i + 10, true), p = dv.getUint32(i + 16, true), out = {}, jobs = [], dec = new TextDecoder();
    for (var k = 0; k < n; k++) {
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      var name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      var start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = u8.subarray(start, start + csize);
      jobs.push((function (name, method, data) {
        if (method === 0) { out[name] = data; return Promise.resolve(); }
        var ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new Response(ds).arrayBuffer().then(function (b) { out[name] = new Uint8Array(b); });
      })(name, method, data));
      p += 46 + nl + xl + cl;
    }
    return Promise.all(jobs).then(function () { return out; });
  };

  /* ---------- XLSX -> rows of objects (first row = headers) ---------- */
  L.readXlsx = function (buf, sheetName) {
    return L.unzip(buf).then(function (files) {
      var dec = new TextDecoder(), parse = function (n) { return files[n] ? new DOMParser().parseFromString(dec.decode(files[n]), 'application/xml') : null; };
      var shared = [], ss = parse('xl/sharedStrings.xml');
      if (ss) Array.prototype.forEach.call(ss.getElementsByTagName('si'), function (si) { shared.push(Array.prototype.map.call(si.getElementsByTagName('t'), function (t) { return t.textContent; }).join('')); });
      var wb = parse('xl/workbook.xml'), rels = parse('xl/_rels/workbook.xml.rels'), target = 'xl/worksheets/sheet1.xml';
      if (wb && rels) {
        var sh = Array.prototype.find.call(wb.getElementsByTagName('sheet'), function (s) { return s.getAttribute('name') === sheetName; }) || wb.getElementsByTagName('sheet')[0];
        var rid = sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
        var rel = Array.prototype.find.call(rels.getElementsByTagName('Relationship'), function (r) { return r.getAttribute('Id') === rid; });
        if (rel) target = 'xl/' + rel.getAttribute('Target').replace(/^\/?xl\//, '');
      }
      var doc = parse(target); if (!doc) throw new Error('Sheet not found');
      var colIdx = function (ref) { var m = ref.match(/^[A-Z]+/)[0], n = 0; for (var i = 0; i < m.length; i++) n = n * 26 + m.charCodeAt(i) - 64; return n - 1; };
      var rows = Array.prototype.map.call(doc.getElementsByTagName('row'), function (r) {
        var arr = [];
        Array.prototype.forEach.call(r.getElementsByTagName('c'), function (c) {
          var t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], val = '';
          if (t === 's' && v) val = shared[+v.textContent] || '';
          else if (t === 'inlineStr') val = Array.prototype.map.call(c.getElementsByTagName('t'), function (x) { return x.textContent; }).join('');
          else if (v) val = v.textContent;
          arr[colIdx(c.getAttribute('r'))] = val;
        });
        return arr;
      });
      var head = (rows.shift() || []).map(function (h) { return String(h || '').trim(); });
      return rows.map(function (r) { var o = {}; head.forEach(function (h, i) { if (h) o[h] = r[i] === undefined ? '' : String(r[i]).trim(); }); return o; });
    });
  };

  L.download = function (blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000); };
  L.el = function (tag, attrs, kids) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) { if (k === 'text') e.textContent = attrs[k]; else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]); }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  };
})();
