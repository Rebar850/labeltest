/*
 * labeltest · lib/barcode.js
 * 纯本地条码编码器（无外部依赖；二维码矩阵使用内置 vendor/qrcode.js）。
 * 支持：Code 128（btype=2，官方码集规则）、Code 39、Codabar、EAN-13、EAN-8、UPC-A、
 *       ITF-25、ITF-14、QR Code（btype=10）。
 * 其余码制（Code93/PDF417/DataMatrix/汉信码/RSS）会抛出“暂不支持”的明确错误。
 *
 * 对外接口（window.LabelBarcode / module.exports）：
 *   LabelBarcode.TYPES               — 支持的码制表 [{ btype, id, name }]
 *   LabelBarcode.typeName(btype)     — 码制中文名
 *   LabelBarcode.encode(text, opts)  — 返回 { kind:'1d', bits } 或 { kind:'2d', matrix, quiet }
 *   LabelBarcode.encodeCode128(text) — 兼容旧接口 { bits, text }
 *   LabelBarcode.formatTemplate(pattern, data) — 字符模板 '?' 占位格式化
 */
(function (global) {
  'use strict';

  // ================= Code 128 =================
  var PATTERNS = [
    '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
    '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
    '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
    '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
    '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
    '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
    '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
    '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
    '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
    '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
    '114131', '311141', '411131', '211412', '211214', '211232', '2331112'
  ];
  var START_A = 103, START_B = 104, START_C = 105, STOP = 106, CODE_C = 99, CODE_B = 100;

  function patternToBits(p) {
    var out = '';
    for (var i = 0; i < p.length; i++) {
      var w = p.charCodeAt(i) - 48;
      out += (i % 2 === 0 ? '1' : '0').repeat(w);
    }
    return out;
  }
  function isDigit(ch) { return ch >= '0' && ch <= '9'; }
  function digitRun(text, start) {
    var j = start;
    while (j < text.length && isDigit(text.charAt(j))) j++;
    return j - start;
  }

  /** Code 128（码集选择已用官方缩略图校准，见 v1.1 PROGRESS） */
  function encodeCode128(text) {
    text = String(text == null ? '' : text);
    if (text.length === 0) throw new Error('条码内容为空');
    for (var k = 0; k < text.length; k++) {
      var cc = text.charCodeAt(k);
      if (cc < 32 || cc > 127) throw new Error('Code128 只支持 ASCII 32~127 的可打印字符（当前含不支持的字符：' + text.charAt(k) + '）');
    }
    var values = [];
    var mode = 'init';
    var i = 0, n = text.length;
    while (i < n) {
      var run = digitRun(text, i);
      if (mode === 'init') {
        if (run >= 4 && run % 2 === 0) { values.push({ v: START_C, start: true }); mode = 'C'; }
        else { values.push({ v: START_B, start: true }); mode = 'B'; }
      }
      if (mode === 'B') {
        if (run >= 4) {
          if (run % 2 === 1) { values.push({ v: text.charCodeAt(i) - 32 }); i++; run--; }
          if (run >= 2) { values.push({ v: CODE_C }); mode = 'C'; }
          continue;
        }
        values.push({ v: text.charCodeAt(i) - 32 }); i++;
        continue;
      }
      if (run >= 2) {
        var pairs = Math.floor(run / 2);
        for (var p = 0; p < pairs; p++) { values.push({ v: parseInt(text.substr(i, 2), 10) }); i += 2; }
        if (i < n) { values.push({ v: CODE_B }); mode = 'B'; }
        continue;
      }
      values.push({ v: CODE_B }); mode = 'B';
    }
    var sum = 0, pos = 0;
    for (var t = 0; t < values.length; t++) {
      var val = values[t].v;
      if (values[t].start) { sum += val; pos = 1; }
      else { sum += val * pos; pos++; }
    }
    var bits = '';
    for (var a = 0; a < values.length; a++) bits += patternToBits(PATTERNS[values[a].v]);
    bits += patternToBits(PATTERNS[sum % 103]);
    bits += patternToBits(PATTERNS[STOP]);
    return { bits: bits, text: text };
  }

  // ================= Code 39 =================
  var C39_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%';
  var C39_ENCODINGS = [
    0x034, 0x121, 0x061, 0x160, 0x031, 0x130, 0x070, 0x025, 0x124, 0x064,
    0x109, 0x049, 0x148, 0x019, 0x118, 0x058, 0x00D, 0x10C, 0x04C, 0x01C,
    0x103, 0x043, 0x142, 0x013, 0x112, 0x052, 0x007, 0x106, 0x046, 0x016,
    0x181, 0x0C1, 0x1C0, 0x091, 0x190, 0x0D0, 0x085, 0x184, 0x0C4, 0x0A8, 0x0A2, 0x08A, 0x02A
  ];
  var C39_ASTERISK = 0x094;

  function c39CharBits(code, wide) {
    var out = '';
    for (var i = 0; i < 9; i++) {
      var w = ((code >> (8 - i)) & 1) ? wide : 1;
      out += (i % 2 === 0 ? '1' : '0').repeat(w);
    }
    return out;
  }
  function encodeCode39(text, opts) {
    var raw = String(text == null ? '' : text);
    var up = raw.toUpperCase();
    if (!up.length) throw new Error('条码内容为空');
    var wide = Math.max(2, Math.min(3, Math.round((opts && opts.radio ? opts.radio : 300) / 100)));
    var full = '*' + up + '*';
    var bits = '';
    for (var i = 0; i < full.length; i++) {
      var ch = full.charAt(i);
      var code;
      if (ch === '*') code = C39_ASTERISK;
      else {
        var idx = C39_ALPHABET.indexOf(ch);
        if (idx < 0) throw new Error('Code39 不支持字符：' + ch + '（支持 0-9 A-Z 及 - . 空格 $ / + %）');
        code = C39_ENCODINGS[idx];
      }
      bits += c39CharBits(code, wide);
      if (i < full.length - 1) bits += '0';
    }
    // baroption@stchar=1：供人识读字符中显示启始符/终止符“*”（CHM Code39 特殊选项）
    var showStartStop = !!(opts && opts.stchar);
    return { bits: bits, text: showStartStop ? ('*' + up + '*') : up };
  }

  // ================= Code 93（btype=3） =================
  // 9 模块字符表（1=条，0=空），顺序：0-9 A-Z - . 空格 $ / + %（$、%、/、+ 及 4 个移位符）
  var C93_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%';
  var C93_ENCODINGS = [
    0x114, 0x148, 0x144, 0x142, 0x128, 0x124, 0x122, 0x150, 0x112, 0x10A,
    0x1A8, 0x1A4, 0x1A2, 0x194, 0x192, 0x18A, 0x168, 0x164, 0x162, 0x134,
    0x11A, 0x158, 0x14C, 0x146, 0x12C, 0x116, 0x1B4, 0x1B2, 0x1AC, 0x1A6,
    0x196, 0x19A, 0x16C, 0x166, 0x136, 0x13A, 0x12E, 0x1D4, 0x1D2, 0x1CA,
    0x16E, 0x176, 0x1AE
  ];
  var C93_START_STOP = 0x15E; // 101011110（起始/终止符）
  function c93Check(vals) {
    var w = 1, sum = 0;
    for (var i = vals.length - 1; i >= 0; i--) {
      sum += vals[i] * w;
      w++;
      if (w > 20) w = 1;
    }
    return sum % 47;
  }
  function encodeCode93(text) {
    var s = String(text == null ? '' : text).toUpperCase();
    if (!s.length) throw new Error('条码内容为空');
    var vals = [];
    for (var k = 0; k < s.length; k++) {
      var ch = s.charAt(k);
      var idx = C93_CHARS.indexOf(ch);
      if (idx < 0) throw new Error('Code93 不支持字符：' + ch + '（支持 0-9 A-Z 及 - . 空格 $ / + %）');
      vals.push(idx);
    }
    var c = c93Check(vals);
    var kk = c93Check(vals.concat([c]));
    var all = [C93_START_STOP].concat(vals.map((v) => C93_ENCODINGS[v]), [C93_ENCODINGS[c], C93_ENCODINGS[kk], C93_START_STOP]);
    var bits = '';
    for (var i = 0; i < all.length; i++) {
      var pat = all[i];
      for (var b = 8; b >= 0; b--) bits += ((pat >> b) & 1) ? '1' : '0';
    }
    bits += '1'; // 终止条（termination bar）
    return { bits: bits, text: s };
  }

  // ================= Codabar =================
  var CB_ALPHABET = '0123456789-$:/.+ABCD';
  var CB_ENCODINGS = [0x003, 0x006, 0x009, 0x060, 0x012, 0x042, 0x021, 0x024, 0x030, 0x048,
    0x00c, 0x018, 0x045, 0x051, 0x054, 0x015, 0x01A, 0x029, 0x00B, 0x00E];
  function encodeCodabar(text, opts) {
    var raw = String(text == null ? '' : text).toUpperCase();
    if (!raw.length) throw new Error('条码内容为空');
    for (var k = 0; k < raw.length; k++) if (CB_ALPHABET.indexOf(raw.charAt(k)) < 0) throw new Error('Codabar 不支持字符：' + raw.charAt(k));
    var sChar = 'A', eChar = 'A';
    if (opts && opts.schar != null) { var sc = String(opts.schar).toUpperCase(); if ('ABCD'.indexOf(sc) >= 0) sChar = sc; }
    if (opts && opts.echar != null) { var ec = String(opts.echar).toUpperCase(); if ('ABCD'.indexOf(ec) >= 0) eChar = ec; }
    var body = raw;
    if ('ABCD'.indexOf(body.charAt(0)) >= 0) { sChar = body.charAt(0); body = body.slice(1); }
    if (body.length && 'ABCD'.indexOf(body.charAt(body.length - 1)) >= 0) { eChar = body.charAt(body.length - 1); body = body.slice(0, -1); }
    var enc = sChar + body + eChar;
    var bits = '';
    for (var i = 0; i < enc.length; i++) {
      var code = CB_ENCODINGS[CB_ALPHABET.indexOf(enc.charAt(i))];
      for (var j = 0; j < 7; j++) {
        var w = ((code >> (6 - j)) & 1) ? 2 : 1;
        bits += (j % 2 === 0 ? '1' : '0').repeat(w);
      }
      if (i < enc.length - 1) bits += '0';
    }
    return { bits: bits, text: raw };
  }

  // ================= EAN / UPC =================
  var EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
  var EAN_R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
  var EAN_G = EAN_R.map(function (s) { return s.split('').reverse().join(''); });
  var EAN13_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

  function gs1Check(digits) {
    var sum = 0, n = digits.length;
    for (var i = 0; i < n; i++) {
      var d = digits.charCodeAt(n - 1 - i) - 48;
      sum += (i % 2 === 0) ? d * 3 : d;
    }
    return String((10 - (sum % 10)) % 10);
  }
  function requireDigits(s, name) {
    if (!/^\d+$/.test(s)) throw new Error(name + ' 只能包含数字');
  }
  function encodeEAN13(text) {
    text = String(text == null ? '' : text).trim();
    requireDigits(text, 'EAN-13');
    if (text.length === 12) text += gs1Check(text);
    else if (text.length === 13) { if (gs1Check(text.slice(0, 12)) !== text.charAt(12)) throw new Error('EAN-13 校验位不正确'); }
    else throw new Error('EAN-13 需要 12 位（自动补校验位）或 13 位数字');
    var parity = EAN13_PARITY[text.charCodeAt(0) - 48];
    var bits = '101';
    for (var i = 0; i < 6; i++) { var d = text.charCodeAt(1 + i) - 48; bits += (parity.charAt(i) === 'L' ? EAN_L[d] : EAN_G[d]); }
    bits += '01010';
    for (var j = 0; j < 6; j++) bits += EAN_R[text.charCodeAt(7 + j) - 48];
    bits += '101';
    return { bits: bits, text: text };
  }
  function encodeEAN8(text) {
    text = String(text == null ? '' : text).trim();
    requireDigits(text, 'EAN-8');
    if (text.length === 7) text += gs1Check(text);
    else if (text.length === 8) { if (gs1Check(text.slice(0, 7)) !== text.charAt(7)) throw new Error('EAN-8 校验位不正确'); }
    else throw new Error('EAN-8 需要 7 位（自动补校验位）或 8 位数字');
    var bits = '101';
    for (var i = 0; i < 4; i++) bits += EAN_L[text.charCodeAt(i) - 48];
    bits += '01010';
    for (var j = 0; j < 4; j++) bits += EAN_R[text.charCodeAt(4 + j) - 48];
    bits += '101';
    return { bits: bits, text: text };
  }
  function encodeUPCA(text) {
    text = String(text == null ? '' : text).trim();
    requireDigits(text, 'UPC-A');
    if (text.length === 11) text += gs1Check(text);
    else if (text.length === 12) { if (gs1Check(text.slice(0, 11)) !== text.charAt(11)) throw new Error('UPC-A 校验位不正确'); }
    else throw new Error('UPC-A 需要 11 位（自动补校验位）或 12 位数字');
    var bits = '101';
    for (var i = 0; i < 6; i++) bits += EAN_L[text.charCodeAt(i) - 48];
    bits += '01010';
    for (var j = 0; j < 6; j++) bits += EAN_R[text.charCodeAt(6 + j) - 48];
    bits += '101';
    return { bits: bits, text: text };
  }

  // ================= ITF / ITF-14 =================
  var ITF_PATTERNS = [0x06, 0x11, 0x09, 0x18, 0x05, 0x14, 0x0D, 0x03, 0x12, 0x0A];
  function itfDigitBits(d, wide) {
    var out = [];
    for (var i = 0; i < 5; i++) out.push(((ITF_PATTERNS[d] >> (4 - i)) & 1) ? wide : 1);
    return out;
  }
  function encodeITF(text, opts) {
    text = String(text == null ? '' : text).trim();
    requireDigits(text, 'ITF-25');
    if (text.length % 2 === 1) text = '0' + text;
    var wide = Math.max(2, Math.min(3, Math.round((opts && opts.radio ? opts.radio : 300) / 100)));
    var bits = '1010';
    for (var i = 0; i < text.length; i += 2) {
      var bars = itfDigitBits(text.charCodeAt(i) - 48, wide);
      var spaces = itfDigitBits(text.charCodeAt(i + 1) - 48, wide);
      for (var j = 0; j < 5; j++) {
        bits += '1'.repeat(bars[j]);
        bits += '0'.repeat(spaces[j]);
      }
    }
    bits += '11101';
    return { bits: bits, text: text };
  }
  function encodeITF14(text, opts) {
    text = String(text == null ? '' : text).trim();
    requireDigits(text, 'ITF-14');
    if (text.length === 13) text += gs1Check(text);
    else if (text.length !== 14) throw new Error('ITF-14 需要 13 位（自动补校验位）或 14 位数字');
    else if (gs1Check(text.slice(0, 13)) !== text.charAt(13)) throw new Error('ITF-14 校验位不正确');
    return encodeITF(text, opts);
  }

  // ================= QR Code =================
  function encodeQR(text, opts) {
    text = String(text == null ? '' : text);
    if (!text.length) throw new Error('条码内容为空');
    var qlib = null;
    if (typeof qrcode !== 'undefined') qlib = qrcode;
    else if (global.qrcode) qlib = global.qrcode;
    else if (typeof require === 'function') { try { qlib = require('./vendor/qrcode.js'); } catch (e) {} }
    if (!qlib) throw new Error('二维码编码库未加载');
    var lv = String((opts && opts.qrecc != null) ? opts.qrecc : 'M').toUpperCase();
    if ('LMQH'.indexOf(lv) < 0) lv = 'M';
    var ver = parseInt(opts && opts.qrver != null ? opts.qrver : 0, 10);
    if (isNaN(ver) || ver < 0 || ver > 40) ver = 0; // 0 = 自动选择最小版本
    var qr = qlib(ver, lv);
    qr.addData(text, 'Byte');
    try { qr.make(); }
    catch (e) {
      if (ver > 0) throw new Error('QR Code 内容超出所选版本（版本 ' + ver + '，纠错 ' + lv + '）的容量，请减小内容或提高版本/降低纠错等级');
      throw new Error('QR Code 内容过长，无法生成');
    }
    var n = qr.getModuleCount();
    var matrix = [];
    for (var r = 0; r < n; r++) {
      var row = [];
      for (var c = 0; c < n; c++) row.push(qr.isDark(r, c) ? 1 : 0);
      matrix.push(row);
    }
    return { kind: '2d', matrix: matrix, quiet: 4 };
  }

  // ================= bwip-js 扩展码制（UPC-E / GS1-128 / Data Matrix / PDF417） =================
  function getBwip() {
    var lib = global.bwipjs || (global.window && global.window.bwipjs) || null;
    if (!lib && typeof require === 'function') {
      try {
        var m = require('./vendor/bwip-js-min.js');
        lib = (m && typeof m.raw === 'function') ? m : (m && m.bwipjs) || m;
      } catch (e) {}
    }
    if (!lib || typeof lib.raw !== 'function') throw new Error('扩展条码编码库（bwip-js）未加载');
    return lib;
  }
  function encodeBwipLinear(bcid, text, label) {
    text = String(text == null ? '' : text).trim();
    if (!text.length) throw new Error('条码内容为空');
    var lib = getBwip();
    var r;
    try { r = lib.raw({ bcid: bcid, text: text, includetext: false, scale: 1, height: 10 }); }
    catch (e) { throw new Error((label || bcid) + ' 内容无效：' + String(e && e.message || e).replace(/^bwipp\.[^#]+#\d+:\s*/, '')); }
    var entry = Array.isArray(r) ? r[0] : r;
    var sbs = entry && entry.sbs;
    if (!sbs || !sbs.length) throw new Error((label || bcid) + ' 编码失败');
    var bits = '';
    for (var i = 0; i < sbs.length; i++) bits += (i % 2 === 0 ? '1' : '0').repeat(Math.max(1, Math.round(sbs[i])));
    return { kind: '1d', bits: bits, text: text };
  }
  function encodeBwip2D(bcid, text, label) {
    text = String(text == null ? '' : text).trim();
    if (!text.length) throw new Error('条码内容为空');
    var lib = getBwip();
    var r;
    try { r = lib.raw({ bcid: bcid, text: text, scale: 1 }); }
    catch (e) { throw new Error((label || bcid) + ' 内容无效：' + String(e && e.message || e).replace(/^bwipp\.[^#]+#\d+:\s*/, '')); }
    var m = Array.isArray(r) ? r[0] : r;
    if (!m || !m.pixs || !m.pixx || !m.pixy) throw new Error((label || bcid) + ' 编码失败');
    var matrix = [];
    for (var y = 0; y < m.pixy; y++) {
      var row = [];
      for (var x = 0; x < m.pixx; x++) row.push(m.pixs[y * m.pixx + x] ? 1 : 0);
      matrix.push(row);
    }
    return { kind: '2d', matrix: matrix, quiet: 0 };
  }
  function encodeUPCE(text) { return encodeBwipLinear('upce', text, 'UPC-E'); }
  function encodeGS1128(text) { return encodeBwipLinear('gs1-128', text, 'GS1-128'); }
  function encodeDataMatrix(text) { return encodeBwip2D('datamatrix', text, 'Data Matrix'); }
  function encodePDF417(text) { return encodeBwip2D('pdf417', text, 'PDF417'); }

  // ================= 字符模板 =================
  function formatTemplate(pattern, data) {
    if (!pattern) return data;
    data = String(data == null ? '' : data);
    var out = '', di = 0;
    for (var i = 0; i < pattern.length; i++) {
      var ch = pattern.charAt(i);
      if (ch === '?') out += (di < data.length ? data.charAt(di++) : '');
      else out += ch;
    }
    if (di < data.length) out += data.slice(di);
    return out;
  }

  // ================= 类型表 =================
  // 说明：btype=2 (Code128) 为官方 .lsdx 实测值；1/4/5/6/7/8/9/10 沿用官方连续枚举，
  //       3 = Code 93 由官方枚举空缺位与码制列表推定（REA 资源分析）。
  var TYPES = [
    { btype: 2, id: 'code128', name: 'Code 128' },
    { btype: 1, id: 'code39', name: 'Code 39' },
    { btype: 3, id: 'code93', name: 'Code 93' },
    { btype: 4, id: 'codabar', name: 'Codabar' },
    { btype: 5, id: 'ean13', name: 'EAN-13' },
    { btype: 6, id: 'ean8', name: 'EAN-8' },
    { btype: 7, id: 'upca', name: 'UPC-A' },
    { btype: 8, id: 'itf', name: 'ITF-25（交叉二五码）' },
    { btype: 9, id: 'itf14', name: 'ITF-14' },
    { btype: 10, id: 'qr', name: 'QR Code' },
    { btype: 11, id: 'pdf417', name: 'PDF417' },
    { btype: 12, id: 'datamatrix', name: 'Data Matrix' },
    { btype: 15, id: 'upce', name: 'UPC-E' },
    { btype: 16, id: 'gs1128', name: 'GS1-128' }
  ];
  function findType(btype) {
    var s = String(btype);
    for (var i = 0; i < TYPES.length; i++) if (String(TYPES[i].btype) === s) return TYPES[i];
    return null;
  }
  function typeName(btype) { var t = findType(btype); return t ? t.name : ('未知码制(' + btype + ')'); }

  function encode(text, opts) {
    opts = opts || {};
    var btype = opts.btype == null ? 2 : opts.btype;
    var t = findType(btype);
    if (!t) {
      var known = { 13: '汉信码', 14: 'RSS' };
      throw new Error('暂不支持的条码类型：' + (known[String(btype)] || ('btype=' + btype)));
    }
    var r;
    switch (t.id) {
      case 'code128': r = encodeCode128(text); return { kind: '1d', bits: r.bits };
      case 'code39': r = encodeCode39(text, opts); return { kind: '1d', bits: r.bits, text: r.text };
      case 'code93': r = encodeCode93(text); return { kind: '1d', bits: r.bits, text: r.text };
      case 'codabar': r = encodeCodabar(text, opts); return { kind: '1d', bits: r.bits, text: r.text };
      case 'ean13': r = encodeEAN13(text); return { kind: '1d', bits: r.bits, text: r.text };
      case 'ean8': r = encodeEAN8(text); return { kind: '1d', bits: r.bits, text: r.text };
      case 'upca': r = encodeUPCA(text); return { kind: '1d', bits: r.bits, text: r.text };
      case 'itf': r = encodeITF(text, opts); return { kind: '1d', bits: r.bits, text: r.text };
      case 'itf14': r = encodeITF14(text, opts); return { kind: '1d', bits: r.bits, text: r.text };
      case 'qr': return encodeQR(text, opts);
      case 'pdf417': return encodePDF417(text);
      case 'datamatrix': return encodeDataMatrix(text);
      case 'upce': return encodeUPCE(text);
      case 'gs1128': return encodeGS1128(text);
    }
    throw new Error('不支持的条码类型');
  }

  function barcodeModuleCount(bits) { return bits ? bits.length : 0; }

  var api = {
    TYPES: TYPES, findType: findType, typeName: typeName, encode: encode,
    encodeCode128: encodeCode128, encodeCode39: encodeCode39, encodeCode93: encodeCode93,
    encodeCodabar: encodeCodabar,
    encodeEAN13: encodeEAN13, encodeEAN8: encodeEAN8, encodeUPCA: encodeUPCA,
    encodeITF: encodeITF, encodeITF14: encodeITF14, encodeQR: encodeQR,
    encodeUPCE: encodeUPCE, encodeGS1128: encodeGS1128, encodeDataMatrix: encodeDataMatrix, encodePDF417: encodePDF417,
    formatTemplate: formatTemplate, barcodeModuleCount: barcodeModuleCount, PATTERNS: PATTERNS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.LabelBarcode = api;
})(typeof window !== 'undefined' ? window : globalThis);