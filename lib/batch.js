/*
 * labeltest — 批量数据（CSV/TSV）解析、虚拟列与字段绑定
 * 纯逻辑模块，同时支持浏览器 (window.LabelBatch) 与 Node.js (module.exports)。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LabelBatch = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var VIRTUAL_FIELDS = [
    { key: '__row', label: '行号', desc: '从 1 开始的数据行序号' },
    { key: '__date', label: '日期', desc: '今天的日期（YYYY-MM-DD）' },
    { key: '__serial', label: '序列号', desc: '按起始值/步长/补零位数生成' }
  ];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function formatDate(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  // 解码 CSV 字节：优先 UTF-8（严格），失败回退 GB18030（兼容中文 Excel 导出的 CSV）
  function decodeBytes(input) {
    var bytes;
    if (input instanceof Uint8Array) bytes = input;
    else if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
    else if (Array.isArray(input)) bytes = new Uint8Array(input);
    else bytes = new Uint8Array(input || []);
    if (typeof TextDecoder === 'undefined') return String.fromCharCode.apply(null, bytes);
    var text = '';
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch (e) {
      try { text = new TextDecoder('gb18030').decode(bytes); }
      catch (e2) { text = new TextDecoder('utf-8').decode(bytes); }
    }
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    return text;
  }

  // 自动判断分隔符：在带引号的字段之外统计 Tab / 逗号 / 分号
  function detectDelimiter(text) {
    var lines = String(text || '').split(/\r\n|\n|\r/).filter(function (l) { return l.trim().length; }).slice(0, 8);
    var best = ',', bestScore = -1;
    [['\t', 0], [',', 0], [';', 0]].forEach(function (pair) {
      var d = pair[0], score = 0;
      lines.forEach(function (line) {
        var inQ = false;
        for (var i = 0; i < line.length; i++) {
          var ch = line.charAt(i);
          if (ch === '"') { inQ = !inQ; continue; }
          if (!inQ && ch === d) score++;
        }
      });
      if (score > bestScore) { bestScore = score; best = d; }
    });
    return best;
  }

  function parseRows(text, delimiter) {
    var src = String(text || '');
    var rows = [], row = [], cell = '', inQ = false;
    for (var i = 0; i < src.length; i++) {
      var ch = src.charAt(i);
      if (inQ) {
        if (ch === '"') {
          if (src.charAt(i + 1) === '"') { cell += '"'; i++; }
          else inQ = false;
        } else cell += ch;
        continue;
      }
      if (ch === '"' && cell.length === 0) { inQ = true; continue; }
      if (ch === delimiter) { row.push(cell); cell = ''; continue; }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && src.charAt(i + 1) === '\n') i++;
        row.push(cell); cell = '';
        if (row.some(function (c) { return String(c).trim().length; })) rows.push(row);
        row = [];
        continue;
      }
      cell += ch;
    }
    // 文件末尾没有换行时的最后一行
    if (cell.length || row.length) {
      row.push(cell);
      if (row.some(function (c) { return String(c).trim().length; })) rows.push(row);
    }
    return rows;
  }

  function uniqueHeaders(rawHeaders, width) {
    var used = {};
    var out = [];
    for (var i = 0; i < width; i++) {
      var name = String(rawHeaders[i] == null ? '' : rawHeaders[i]).replace(/^\s+|\s+$/g, '');
      if (!name) name = '列 ' + (i + 1);
      var base = name, n = 2;
      while (used[name]) { name = base + ' (' + (n++) + ')'; }
      used[name] = true;
      out.push(name);
    }
    return out;
  }

  // 解析 CSV/TSV 文本 → { headers, rows, delimiter }；第一行作为表头
  function parseDelimited(text, delimiter) {
    var src = String(text || '');
    if (src.charCodeAt(0) === 0xFEFF) src = src.slice(1);
    var delim = delimiter || detectDelimiter(src);
    var raw = parseRows(src, delim);
    if (!raw.length) return { headers: [], rows: [], delimiter: delim };
    var width = raw[0].length;
    raw.slice(1).forEach(function (r) { width = Math.max(width, r.length); });
    var headers = uniqueHeaders(raw[0], width);
    var rows = raw.slice(1).map(function (r) {
      var out = [];
      for (var i = 0; i < width; i++) out.push(String(r[i] == null ? '' : r[i]).replace(/^\s+|\s+$/g, ''));
      return out;
    }).filter(function (r) { return r.some(function (c) { return c.length > 0; }); });
    return { headers: headers, rows: rows, delimiter: delim };
  }

  function formatSerial(batch, index) {
    var start = parseInt(batch && batch.serialStart, 10);
    if (!isFinite(start)) start = 1;
    var step = parseInt(batch && batch.serialStep, 10);
    if (!isFinite(step)) step = 1;
    var pad = parseInt(batch && batch.serialPad, 10);
    if (!isFinite(pad)) pad = 4;
    pad = Math.max(0, Math.min(12, pad));
    var val = String(start + index * step);
    while (val.length < pad) val = '0' + val;
    return val;
  }

  function virtualValue(key, rowIndex, batch, dateText) {
    if (key === '__row') return String(rowIndex + 1);
    if (key === '__date') return dateText || formatDate();
    if (key === '__serial') return formatSerial(batch, rowIndex);
    return '';
  }

  function isVirtual(key) { return String(key || '').indexOf('__') === 0; }

  function sourceValue(batch, rowIndex, key, dateText) {
    if (!key) return '';
    if (isVirtual(key)) return virtualValue(key, rowIndex, batch, dateText);
    var headers = (batch && batch.headers) || [];
    var idx = headers.indexOf(key);
    if (idx < 0) return null;
    var row = batch.rows && batch.rows[rowIndex];
    return row && row[idx] != null ? String(row[idx]) : '';
  }

  // 把某一行映射写入指定文档（临时文档，不改动当前编辑文档）
  function applyRow(doc, batch, rowIndex, dateText) {
    if (!doc || !batch) return 0;
    var map = batch.mapping || {};
    var applied = 0;
    Object.keys(map).forEach(function (vid) {
      var key = map[vid];
      if (!key) return;
      var val = sourceValue(batch, rowIndex, key, dateText);
      if (val == null) val = '';
      if (doc.setVarText(vid, val)) applied++;
    });
    return applied;
  }

  // 每行份数：未指定份数列 → copiesPerRow；指定份数列 → 该行单元格值（非法返回 null）
  function rowCopies(batch, rowIndex) {
    var b = batch || {};
    if (b.copiesCol) {
      var val = sourceValue(b, rowIndex, b.copiesCol, formatDate());
      var n = parseInt(val, 10);
      if (!isFinite(n) || n < 1 || String(n) !== String(val).trim()) return null;
      return Math.min(999, n);
    }
    var base = parseInt(b.copiesPerRow, 10);
    if (!isFinite(base) || base < 1) base = 1;
    return Math.min(999, base);
  }

  function totalPages(batch) {
    var rows = (batch && batch.rows) || [];
    var total = 0;
    for (var i = 0; i < rows.length; i++) {
      var n = rowCopies(batch, i);
      if (n == null) return null;
      total += n;
    }
    return total;
  }

  function defaultBatch() {
    return {
      fileName: '', headers: [], rows: [], mapping: {},
      serialStart: 1, serialStep: 1, serialPad: 4,
      copiesCol: '', copiesPerRow: 1, previewRow: 0
    };
  }

  function normalizeBatch(b) {
    var out = defaultBatch();
    if (!b || typeof b !== 'object') return out;
    out.fileName = String(b.fileName || '');
    out.headers = Array.isArray(b.headers) ? b.headers.map(function (x) { return String(x); }) : [];
    out.rows = Array.isArray(b.rows) ? b.rows.map(function (r) { return Array.isArray(r) ? r.map(function (c) { return String(c == null ? '' : c); }) : []; }) : [];
    out.mapping = (b.mapping && typeof b.mapping === 'object') ? Object.assign({}, b.mapping) : {};
    var s = parseInt(b.serialStart, 10); out.serialStart = isFinite(s) ? s : 1;
    var st = parseInt(b.serialStep, 10); out.serialStep = isFinite(st) ? st : 1;
    var pd = parseInt(b.serialPad, 10); out.serialPad = isFinite(pd) ? Math.max(0, Math.min(12, pd)) : 4;
    out.copiesCol = out.headers.indexOf(String(b.copiesCol || '')) >= 0 ? String(b.copiesCol) : '';
    var cp = parseInt(b.copiesPerRow, 10); out.copiesPerRow = isFinite(cp) && cp >= 1 ? Math.min(999, cp) : 1;
    var pr = parseInt(b.previewRow, 10); out.previewRow = isFinite(pr) && pr >= 0 ? pr : 0;
    if (out.rows.length && out.previewRow >= out.rows.length) out.previewRow = out.rows.length - 1;
    // 清理不存在的列映射
    var valid = {};
    out.headers.forEach(function (h) { valid[h] = true; });
    VIRTUAL_FIELDS.forEach(function (f) { valid[f.key] = true; });
    Object.keys(out.mapping).forEach(function (vid) {
      if (!valid[out.mapping[vid]]) delete out.mapping[vid];
    });
    return out;
  }

  // 生成可保存到 .lsdx.data.json 的绑定（不含数据行本体）
  function exportBinding(batch, doc) {
    var b = normalizeBatch(batch);
    var varNames = {};
    if (doc && doc.varEls) {
      doc.varEls().forEach(function (v) {
        var id = String(v.getAttribute('id'));
        var nm = v.getAttribute('name') || '';
        if (!nm && doc.varText) nm = String(doc.varText(id) || '').slice(0, 40);
        varNames[id] = nm;
      });
    }
    return {
      version: 1,
      dataFile: b.fileName,
      headers: b.headers,
      mapping: b.mapping,
      varNames: varNames,
      serialStart: b.serialStart, serialStep: b.serialStep, serialPad: b.serialPad,
      copiesCol: b.copiesCol, copiesPerRow: b.copiesPerRow
    };
  }

  // 把绑定应用到批量状态；headers 相同才复用 mapping，否则只复用序列号/份数设置
  function applyBinding(batch, binding) {
    var b = normalizeBatch(batch);
    if (!binding || typeof binding !== 'object') return b;
    var headers = Array.isArray(binding.headers) ? binding.headers.map(String) : [];
    var same = headers.length === b.headers.length && headers.every(function (h, i) { return h === b.headers[i]; });
    if (same && binding.mapping && typeof binding.mapping === 'object') {
      b.mapping = Object.assign({}, binding.mapping);
    }
    if (binding.serialStart != null) b.serialStart = parseInt(binding.serialStart, 10) || 1;
    if (binding.serialStep != null) { var st = parseInt(binding.serialStep, 10); b.serialStep = isFinite(st) ? st : 1; }
    if (binding.serialPad != null) { var pd = parseInt(binding.serialPad, 10); b.serialPad = isFinite(pd) ? Math.max(0, Math.min(12, pd)) : 4; }
    if (binding.copiesCol != null && b.headers.indexOf(String(binding.copiesCol)) >= 0) b.copiesCol = String(binding.copiesCol);
    if (binding.copiesPerRow != null) { var cp = parseInt(binding.copiesPerRow, 10); if (isFinite(cp) && cp >= 1) b.copiesPerRow = Math.min(999, cp); }
    return normalizeBatch(b);
  }

  return {
    VIRTUAL_FIELDS: VIRTUAL_FIELDS,
    decodeBytes: decodeBytes,
    detectDelimiter: detectDelimiter,
    parseDelimited: parseDelimited,
    formatDate: formatDate,
    formatSerial: formatSerial,
    virtualValue: virtualValue,
    sourceValue: sourceValue,
    applyRow: applyRow,
    rowCopies: rowCopies,
    totalPages: totalPages,
    defaultBatch: defaultBatch,
    normalizeBatch: normalizeBatch,
    exportBinding: exportBinding,
    applyBinding: applyBinding
  };
});
