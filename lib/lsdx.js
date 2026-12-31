/*
 * labeltest · lib/lsdx.js
 * .lsdx（签赋 LabelShop 6.x 模板，UTF-8 XML）的解析、编辑与回写。
 * 设计原则：尽量保留原始 XML 不变，只在原 DOM 上改属性后序列化，
 * 这样保存出来的 .lsdx 仍保持原结构（最大程度兼容原格式）。
 *
 * 依赖：浏览器 DOMParser / XMLSerializer；Node 端测试可注入 global.DOMParser（见 dev 测试）。
 */
(function (global) {
  'use strict';

  // ---------- 文本 <-> base64(UTF-8) ----------
  function b64encode(str) {
    var bytes = new TextEncoder().encode(String(str == null ? '' : str));
    var bin = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }
  function b64decode(b64) {
    if (!b64) return '';
    var bin;
    try { bin = atob(b64); } catch (e) { return ''; }
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    try { return new TextDecoder('utf-8').decode(bytes); } catch (e) { return bin; }
  }

  function num(el, name, dflt) {
    if (!el) return dflt;
    var v = parseFloat(el.getAttribute(name));
    return isNaN(v) ? dflt : v;
  }
  function first(parent, tag) {
    var list = parent.getElementsByTagName(tag);
    return list && list.length ? list[0] : null;
  }

  // ---------- Doc 模型 ----------
  function Doc(xmlDoc, fileName) {
    this.xmlDoc = xmlDoc;
    this.fileName = fileName || '未命名.lsdx';
    this._sel = null;
  }

  Doc.prototype.el = function (tag) { return first(this.xmlDoc, tag); };
  Doc.prototype.labelEl = function () { return this.el('label'); };
  Doc.prototype.pageEl = function () { return first(this.xmlDoc, 'page'); };
  Doc.prototype.formEl = function () { return first(this.xmlDoc, 'form'); };
  Doc.prototype.objectEls = function () {
    var lo = this.el('labelobjects');
    if (!lo) return [];
    var out = [];
    for (var i = 0; i < lo.children.length; i++) {
      var c = lo.children[i];
      if (c.nodeType === 1 && c.tagName === 'drawobj') out.push(c);
    }
    return out;
  };
  Doc.prototype.objects = function () {
    var self = this;
    return this.objectEls().map(function (el) {
      return {
        el: el,
        id: el.getAttribute('id'),
        type: el.getAttribute('type'),
        get: function (k, d) { return self.attrNum(el, k, d); },
        set: function (k, v) { el.setAttribute(k, String(v)); }
      };
    });
  };
  Doc.prototype.attrNum = function (el, k, d) { return num(el, k, d); };
  Doc.prototype.objById = function (id) {
    var list = this.objectEls();
    for (var i = 0; i < list.length; i++) if (String(list[i].getAttribute('id')) === String(id)) return list[i];
    return null;
  };
  Doc.prototype.labelSize = function () {
    var l = this.labelEl();
    if (!l) return { w: 4000, h: 3000 };
    return { w: num(l, 'width', 4000), h: num(l, 'height', 3000) };
  };
  Doc.prototype.setLabelSize = function (w, h) {
    var l = this.labelEl(); if (!l) return;
    l.setAttribute('width', String(Math.round(w)));
    l.setAttribute('height', String(Math.round(h)));
    // 注意：纸张（<paper>）尺寸是卷筒/衬底纸张的宽度，通常比标签大（如 100mm 标签配 102mm 衬纸），
    // 二者相互独立，修改标签尺寸时绝不能覆盖纸张尺寸。
  };

  // ---------- 变量 ----------
  Doc.prototype.varEls = function () {
    var vs = this.el('variables');
    if (!vs) return [];
    var out = [];
    for (var i = 0; i < vs.children.length; i++) if (vs.children[i].tagName === 'variable') out.push(vs.children[i]);
    return out;
  };
  Doc.prototype.varEl = function (id) {
    var vs = this.varEls();
    for (var i = 0; i < vs.length; i++) if (String(vs[i].getAttribute('id')) === String(id)) return vs[i];
    return null;
  };
  Doc.prototype.varText = function (id) {
    var el = this.varEl(id);
    if (!el) return '';
    return b64decode(el.getAttribute('data') || '');
  };
  Doc.prototype.setVarText = function (id, text) {
    var el = this.varEl(id);
    if (!el) return false;
    el.setAttribute('data', b64encode(text));
    return true;
  };

  // ---------- objvarlink ----------
  Doc.prototype.linkMap = function () {
    var map = {};
    var linkEl = this.el('objvarlink');
    var s = linkEl ? (linkEl.getAttribute('link') || '') : '';
    var parts = s.split(':');
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i]) continue;
      var kv = parts[i].split(',');
      if (kv.length >= 2) map[String(kv[0])] = String(kv[1]);
    }
    return map;
  };
  Doc.prototype.setLinkMap = function (map) {
    var linkEl = this.el('objvarlink');
    if (!linkEl) return;
    var parts = [];
    for (var k in map) if (Object.prototype.hasOwnProperty.call(map, k) && map[k] != null && map[k] !== '') parts.push(k + ',' + map[k]);
    linkEl.setAttribute('link', parts.length ? ':' + parts.join(':') : '');
  };
  Doc.prototype.varIdOfObj = function (objId) {
    var m = this.linkMap();
    return m[String(objId)] || null;
  };
  Doc.prototype.setObjVar = function (objId, varId) {
    var m = this.linkMap();
    if (varId == null) delete m[String(objId)]; else m[String(objId)] = String(varId);
    this.setLinkMap(m);
  };

  // ---------- 新增 / 删除对象 ----------
  Doc.prototype._nextId = function () {
    var max = 0;
    var os = this.objectEls();
    for (var i = 0; i < os.length; i++) max = Math.max(max, parseInt(os[i].getAttribute('id'), 10) || 0);
    // 已知样本里对象 id 与变量 id 共用同一编号空间（互不重号），新 id 取全局最大值 + 1
    var vs = this.varEls();
    for (var j = 0; j < vs.length; j++) max = Math.max(max, parseInt(vs[j].getAttribute('id'), 10) || 0);
    return max + 1;
  };
  Doc.prototype._maxIds = function () {
    var n = this._nextId();
    return { maxObj: n - 1, maxVar: n - 1, next: n };
  };

  var VAR_TEMPLATE = '<variable type="constant" id="0" name="" shareid="" data="" serialtype="0" serialstep="1" serialrepeat="1" serealreptype="0" serealreset="0" serealchars="" serealupper="" sereallower="" serealfield="" serealforder="0" serealsrc="0" databasefield="" databasegrindex="0" keyboardprompt="" keyboardsrc="0" weighttype="1" datatimetype="0" datatimeoffect="0" datatimeformat="" datatimelocate="" usertc="0" rtctype="0" scripttext="" scriptpriv="RnVuY3Rpb24gT25HZXREYXRhKCkNCiAgICBPbkdldERhdGEgPSAiMTIzNDU2NzgiDQpFbmQgRnVuY3Rpb24=" scripttype="0" scriptjs="ZnVuY3Rpb24gT25HZXREYXRhKCl7DQogICAgcmV0dXJuICIxMjM0NTY3OCI7DQp9"><limit filled="left" fillchar="0" cutout="right"/><cut/></variable>';

  var TEXT_TEMPLATE = '<drawobj type="drawtext" id="0" name="" left="0" top="0" right="0" bottom="0" rotation="none" style="0" halign="0" valign="0" tpalign="0" tvalign="1"><color type="0" mode="1" table="0" change="0" varname="" index="123" colors="#FF0000,#00FF00,#0000FF" col="2" row="2"/><text type="0" width="0" align="0" cut="0" spactype="0" spacing="0" charextra="0" template="0" templtestr="" circr="0" circradian="0" circstart="0" circtw="0" circway="0"/><font facename="Verdana" style="0" charset="0" height="900" width="3700" italic="0" steikeout="0" underline="0" family="34" color="0,0,0" bkcolor="255,255,255"/><tfri en="false"/></drawobj>';

  var BARCODE_TEMPLATE = '<drawobj type="drawbarcode" id="0" name="" left="0" top="0" right="0" bottom="0" rotation="none" style="0" halign="0" valign="0" tpalign="0" tvalign="0"><color type="0" mode="1" table="0" change="0" varname="" index="123" colors="#FF0000,#00FF00,#0000FF" col="2" row="2"/><barcode btype="2" barwidth="985" charextra="0" gapwidth="0" radio="300" wide="300" reduction="0" high="500" width="0" fwidth="0" readable="3" ralign="2" rcolgap="0" readx="0" ready="100" templet="0" templtestr=""/><font facename="Verdana" style="0" charset="0" height="900" width="10000" italic="0" steikeout="0" underline="0" family="34" color="0,0,0" bkcolor="255,255,255"/><baroption check="0" stchar="0" fullascii="0" c128codeset="0" c128ean="0" codabarschar="0" codabarechar="0" c25schar="0" c25echar="0" eanaddon="0" eanbbar="0" eanufnt="0" ranuface="Arial" itf14bar="1" itf14barwidth="5" itf14barspace="10" itf14check="1" rsstype="0" rssseph="1" rsssegr="11" rsshold="0"/><baroption2 p417cols="0" p4172rows="0" p417ecc="0" p417t="0" qrecc="0" qrver="0" gmbw="0" gmver="0" dmbw="0" dmver="0" mxsize="0" mxmode="0" hsecc="0" hsencrypt="0" hskey="" hsver="0" codepage="0" hollow="0" stdisx="4" stdisy="4" stdot="1" width2d="2000" height2d="2000"/></drawobj>';

  Doc.prototype._cloneOrTemplate = function (tag, templates) {
    var existing = first(this.xmlDoc, tag);
    if ((tag === 'drawtext' || tag === 'drawbarcode') && !existing) {
      var os = this.objectEls();
      for (var i = 0; i < os.length; i++) if (os[i].getAttribute('type') === tag) { existing = os[i]; break; }
    }
    var src = existing ? existing : null;
    if (src) return src.cloneNode(true);
    var p = new DOMParser();
    var d = p.parseFromString(templates, 'text/xml');
    return this.xmlDoc.importNode(d.documentElement, true);
  };

  Doc.prototype._newVar = function (text, forcedId) {
    var id = forcedId != null ? forcedId : this._nextId();
    // 尽量复用同文档已有 variable 的完整属性（不同版本可能字段更多）
    var v = this._cloneOrTemplate('variable', VAR_TEMPLATE);
    // 去掉可能存在的子节点（保留 limit/cut 模板）
    while (v.firstChild) v.removeChild(v.firstChild);
    var p = new DOMParser();
    var tpl = p.parseFromString(VAR_TEMPLATE, 'text/xml').documentElement;
    for (var i = 0; i < tpl.childNodes.length; i++) v.appendChild(this.xmlDoc.importNode(tpl.childNodes[i], true));
    v.setAttribute('id', String(id));
    v.setAttribute('data', b64encode(text));
    var vs = this.el('variables');
    if (!vs) {
      vs = this.xmlDoc.createElement('variables');
      var lf = this.el('labelform'); (lf || this.xmlDoc.documentElement).appendChild(vs);
    }
    vs.appendChild(v);
    return id;
  };

  Doc.prototype.addText = function (cx, cy) {
    var size = this.labelSize();
    var id = this._nextId();
    var varId = id + 1;
    var node = this._cloneOrTemplate('drawtext', TEXT_TEMPLATE);
    node.setAttribute('id', String(id));
    // 默认位置：居中偏下
    var w = Math.round(size.w * 0.78), h = Math.round(size.h * 0.22);
    var left = Math.round((size.w - w) / 2), top = Math.round(size.h * 0.56);
    if (cx != null) { left = Math.round(cx - w / 2); top = Math.round(cy - h / 2); }
    node.setAttribute('left', String(left)); node.setAttribute('top', String(top));
    node.setAttribute('right', String(left + w)); node.setAttribute('bottom', String(top + h));
    node.setAttribute('halign', '0'); node.setAttribute('tvalign', '1');
    var font = first(node, 'font');
    if (font) {
      font.setAttribute('facename', 'Verdana'); font.setAttribute('style', '0'); font.setAttribute('charset', '0');
      font.setAttribute('height', '900'); font.setAttribute('width', '10000');
      font.setAttribute('italic', '0'); font.setAttribute('steikeout', '0'); font.setAttribute('underline', '0');
      font.setAttribute('family', '34'); font.setAttribute('color', '0,0,0'); font.setAttribute('bkcolor', '255,255,255');
    }
    var lo = this.el('labelobjects'); lo.appendChild(node);
    var newVarId = this._newVar('文本内容', varId);
    this.setObjVar(id, newVarId);
    return id;
  };

  Doc.prototype.addBarcode = function (cx, cy) {
    var size = this.labelSize();
    var id = this._nextId();
    var varId = id + 1;
    var node = this._cloneOrTemplate('drawbarcode', BARCODE_TEMPLATE);
    node.setAttribute('id', String(id));
    var w = Math.round(size.w * 0.70);
    var high = Math.max(200, Math.round(size.h * 0.26));   // 条高
    var h = high + 490;                                      // 条高 + 下方文字区（ready100 + 9pt 行高≈390）
    var left = Math.round((size.w - w) / 2), top = Math.round(size.h * 0.10);
    if (cx != null) { left = Math.round(cx - w / 2); top = Math.round(cy - h / 2); }
    node.setAttribute('left', String(left)); node.setAttribute('top', String(top));
    node.setAttribute('right', String(left + w)); node.setAttribute('bottom', String(top + h));
    var bar = first(node, 'barcode');
    if (bar) {
      bar.setAttribute('btype', '2');
      bar.setAttribute('barwidth', '985');
      bar.setAttribute('high', String(high));
      bar.setAttribute('readable', '3');
      bar.setAttribute('ready', '100');
    }
    var font = first(node, 'font');
    if (font) { font.setAttribute('height', '900'); font.setAttribute('width', '10000'); font.setAttribute('facename', 'Verdana'); }
    var lo = this.el('labelobjects'); lo.appendChild(node);
    var newVarId = this._newVar('12345678', varId);
    this.setObjVar(id, newVarId);
    return id;
  };

  Doc.prototype.removeObj = function (id) {
    var el = this.objById(id);
    if (!el) return false;
    el.parentNode.removeChild(el);
    this.setObjVar(id, null);
    return true;
  };

  // 更新条码/文本对象属性（直接写 DOM，保留原结构）
  Doc.prototype.setObjAttr = function (objId, k, v) {
    var el = this.objById(objId); if (!el) return;
    el.setAttribute(k, String(v));
  };
  Doc.prototype.setChildAttr = function (objId, childTag, k, v) {
    var el = this.objById(objId); if (!el) return;
    var c = first(el, childTag); if (c) c.setAttribute(k, String(v));
  };

  // ---------- 扩展：图形对象（直线/矩形/椭圆/图片） ----------
  function parseXmlFrag(xmlStr) {
    var p = new DOMParser();
    var d = p.parseFromString(xmlStr, 'text/xml');
    return d.documentElement;
  }
  Doc.prototype._appendObj = function (node) {
    var lo = this.el('labelobjects');
    if (!lo) { // 理论上不会发生
      var lf = this.el('labelform');
      lo = this.xmlDoc.createElement('labelobjects');
      lf.appendChild(lo);
    }
    lo.appendChild(node);
    return node;
  };
  Doc.prototype.addShape = function (kind, cx, cy) {
    // kind: 'line' | 'rect' | 'ellipse'
    var size = this.labelSize();
    var id = this._nextId();
    var w, h;
    if (kind === 'line') { w = Math.round(size.w * 0.5); h = Math.round(size.h * 0.2); }
    else if (kind === 'rect') { w = Math.round(size.w * 0.4); h = Math.round(size.h * 0.25); }
    else { w = Math.round(size.w * 0.3); h = Math.round(size.h * 0.3); }
    var left = Math.round((cx != null ? cx : size.w / 2) - w / 2);
    var top = Math.round((cy != null ? cy : size.h / 2) - h / 2);
    var type = kind === 'line' ? 'drawline' : (kind === 'ellipse' ? 'drawellipse' : 'drawrect');
    var xml = '<drawobj type="' + type + '" id="' + id + '" name="" left="' + left + '" top="' + top + '" right="' + (left + w) + '" bottom="' + (top + h) + '" rotation="none" style="0" color="0,0,0" linewidth="20" fill="0" fillcolor="0,0,0" lock="0" noprint="0" memo=""/>';
    var node = parseXmlFrag(xml);
    this._appendObj(this.xmlDoc.importNode(node, true));
    return String(id);
  };
  Doc.prototype.addPicture = function (dataUrl, left, top, right, bottom) {
    var id = this._nextId();
    var node = parseXmlFrag('<drawobj type="drawpicture" id="' + id + '" name="" left="' + Math.round(left) + '" top="' + Math.round(top) + '" right="' + Math.round(right) + '" bottom="' + Math.round(bottom) + '" rotation="none" style="0" lock="0" noprint="0" memo=""><image data=""/></drawobj>');
    var img = first(node, 'image');
    if (img) img.setAttribute('data', dataUrl);
    this._appendObj(this.xmlDoc.importNode(node, true));
    return String(id);
  };

  // ---------- 扩展：剪贴板对象克隆（复制/粘贴） ----------
  Doc.prototype.exportObj = function (objId) {
    var el = this.objById(objId);
    if (!el) return null;
    var vid = this.varIdOfObj(objId);
    var data = vid != null ? this.varText(vid) : null;
    var ser = new XMLSerializer().serializeToString(el);
    return { xml: ser, varText: data };
  };
  Doc.prototype.pasteObj = function (spec) {
    // spec: { xml, varText }
    var frag = parseXmlFrag(spec.xml);
    var node = this.xmlDoc.importNode(frag, true);
    var id = this._nextId();
    node.setAttribute('id', String(id));
    this._appendObj(node);
    var vid = null;
    if (spec.varText != null) {
      vid = this._newVar(spec.varText);
      this.setObjVar(id, vid);
    }
    return String(id);
  };

  // ---------- 扩展：标签格式 / 页面设置 ----------
  Doc.prototype.setLabelFormat = function (o) {
    var l = this.labelEl(); if (!l) return;
    if (o.w != null) l.setAttribute('width', String(Math.round(o.w)));
    if (o.h != null) l.setAttribute('height', String(Math.round(o.h)));
    if (o.rows != null) l.setAttribute('rows', String(Math.max(1, Math.round(o.rows))));
    if (o.cols != null) l.setAttribute('cols', String(Math.max(1, Math.round(o.cols))));
    if (o.rowgap != null) l.setAttribute('rowgap', String(Math.round(o.rowgap)));
    if (o.colgap != null) l.setAttribute('colgap', String(Math.round(o.colgap)));
    if (o.rotation != null) l.setAttribute('rotation', String(o.rotation));
    // 纸张尺寸只在“页面设置”里由用户显式修改；修改标签宽高不联动纸张（衬纸/卷筒宽度保持不变）。
  };
  Doc.prototype.setPage = function (o) {
    var p = this.pageEl(); if (!p) return;
    if (o.left != null) p.setAttribute('left', String(Math.round(o.left)));
    if (o.top != null) p.setAttribute('top', String(Math.round(o.top)));
    if (o.right != null) p.setAttribute('right', String(Math.round(o.right)));
    if (o.bottom != null) p.setAttribute('bottom', String(Math.round(o.bottom)));
    if (o.viewrotate != null) p.setAttribute('viewrotate', String(o.viewrotate));
    if (o.direction != null) p.setAttribute('direction', String(o.direction));
  };
  Doc.prototype.setForm = function (o) {
    var f = this.formEl(); if (!f) return;
    if (o.corner != null) f.setAttribute('corner', String(o.corner));
    if (o.hole != null) f.setAttribute('hole', String(o.hole));
    if (o.holesize != null) f.setAttribute('holesize', String(Math.round(o.holesize)));
  };
  Doc.prototype._paperSizeEl = function () {
    // 内层带 width/height 属性的 paper 元素（纸张页面设置）
    var papers = this.xmlDoc.getElementsByTagName('paper');
    for (var i = 0; i < papers.length; i++) if (papers[i].hasAttribute('width')) return papers[i];
    return null;
  };
  Doc.prototype.paperInfo = function () {
    var p = this._paperSizeEl();
    if (!p) return { size: 9, atuoset: 0, width: 0, height: 0, color: '255,255,255', leftoffect: 0, topoffect: 0 };
    return {
      size: parseInt(p.getAttribute('size') || '9', 10) || 0,
      atuoset: parseInt(p.getAttribute('atuoset') || '0', 10) || 0,
      width: num(p, 'width', 0), height: num(p, 'height', 0),
      color: p.getAttribute('color') || '255,255,255',
      leftoffect: num(p, 'leftoffect', 0), topoffect: num(p, 'topoffect', 0)
    };
  };
  // 页面设置：纸张尺寸/手动设置/纸张宽高/纸张颜色（REA 标签格式设置·页面属性页）
  Doc.prototype.setPaper = function (o) {
    var p = this._paperSizeEl(); if (!p) return;
    if (o.size != null) p.setAttribute('size', String(o.size));
    if (o.atuoset != null) p.setAttribute('atuoset', String(o.atuoset ? 1 : 0));
    if (o.width != null) p.setAttribute('width', String(Math.round(o.width)));
    if (o.height != null) p.setAttribute('height', String(Math.round(o.height)));
    if (o.color != null) p.setAttribute('color', String(o.color));
    if (o.leftoffect != null) p.setAttribute('leftoffect', String(Math.round(o.leftoffect)));
    if (o.topoffect != null) p.setAttribute('topoffect', String(Math.round(o.topoffect)));
  };
  Doc.prototype.printerInfo = function () {
    var pr = this.el('printer');
    if (!pr) return { name: '', dpi: 203 };
    return { name: pr.getAttribute('name') || '', dev: pr.getAttribute('dev') || '', dpi: parseInt(pr.getAttribute('dpix') || '203', 10) || 203 };
  };
  Doc.prototype.labelFormatInfo = function () {
    var l = this.labelEl();
    var size = this.labelSize();
    var rows = l ? (parseInt(l.getAttribute('rows') || '1', 10) || 1) : 1;
    var cols = l ? (parseInt(l.getAttribute('cols') || '1', 10) || 1) : 1;
    var name = '自定义';
    var lf = this.el('labelformat');
    if (lf && lf.getAttribute('name')) name = lf.getAttribute('name');
    return { name: name, w: size.w, h: size.h, rows: rows, cols: cols };
  };

  // ---------- 序列化 ----------
  Doc.prototype.serialize = function () {
    // 保存前移除旧的缩略图（否则重新打开时原软件会显示旧预览）
    var thumbs = this.xmlDoc.getElementsByTagName('thumb');
    while (thumbs.length) {
      var t = thumbs[0];
      var nx = t.nextSibling;
      if (nx && nx.nodeType === 3 && !nx.data.trim()) nx.parentNode.removeChild(nx);
      t.parentNode.removeChild(t);
    }
    var s = new XMLSerializer().serializeToString(this.xmlDoc);
    // 统一为 Windows 风格换行（与原 .lsdx 文件一致），并保证声明后恰好一个换行
    s = s.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, '\r\n');
    var decl = '<?xml version="1.0" encoding="utf-8"?>';
    if (s.indexOf('<?xml') === 0) {
      var end = s.indexOf('?>');
      decl = s.slice(0, end + 2);
      s = s.slice(end + 2).replace(/^(\r\n)+/, '');
    }
    var res = decl + '\r\n' + s;
    if (!/\r\n$/.test(res)) res += '\r\n';
    return res;
  };

  // ---------- 解析 / 新建 ----------
  function parse(xmlText, fileName) {
    if (xmlText.charCodeAt(0) === 0xFEFF) xmlText = xmlText.slice(1);
    var p = new DOMParser();
    var doc = p.parseFromString(xmlText, 'text/xml');
    var err = doc.getElementsByTagName('parsererror');
    if (err && err.length) throw new Error('不是有效的 .lsdx/XML 文件：' + err[0].textContent.slice(0, 120));
    var root = doc.documentElement;
    if (!root || root.tagName !== 'labelshopdocument') throw new Error('文件内容不是 LabelShop 文档（根节点：' + (root ? root.tagName : '空') + '）');
    return new Doc(doc, fileName);
  }

  function newXmlString(w, h) {
    w = Math.round(w || 4000); h = Math.round(h || 3000);
    var now = new Date();
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    var date = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate()) + ' ' + p2(now.getHours()) + ':' + p2(now.getMinutes()) + ':' + p2(now.getSeconds());
    var uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
    return '<?xml version="1.0" encoding="utf-8"?>\n' +
      '<labelshopdocument version="1.5" tag="Professional" date="' + date + '" sign="" docid="' + uuid + '" fnc="0">\n' +
      '\t<labelform version="1.1">\n' +
      '\t\t<paper name="未命名" code="0" brand="0" cate="0" syslabel="0" otype="0" ltype="0" type="0" maxid="0">\n' +
      '\t\t\t<paper size="256" atuoset="0" width="' + w + '" height="' + h + '" orientation="1" color="255,255,255" leftoffect="0" topoffect="0" rfidttpe="0" rfidttop="0"/>\n' +
      '\t\t\t<printer ver="2.0" name="" dev="" dpix="203" dpiy="203" lang="20" set="0" total="1" repeat="1" copy="1" startrecord="1" startlabel="1" npdbr="0" amount="1" dmtype="7" script="" jscript=""/>\n' +
      '\t\t</paper>\n' +
      '\t\t<labellayer>\n' +
      '\t\t\t<labelformat name="未命名" uint="0">\n' +
      '\t\t\t\t<page left="100" top="0" right="100" bottom="0" viewrotate="0"/>\n' +
      '\t\t\t\t<label width="' + w + '" height="' + h + '" rows="1" cols="1" rowgap="200" colgap="300" rotation="0"/>\n' +
      '\t\t\t\t<form corner="1" hole="0" holesize="0" order="LTH"/>\n' +
      '\t\t\t</labelformat>\n' +
      '\t\t\t<labelobjects>\n\t\t\t</labelobjects>\n' +
      '\t\t\t<objvarlink link=""/>\n' +
      '\t\t</labellayer>\n' +
      '\t\t<variables>\n\t\t</variables>\n' +
      '\t</labelform>\n' +
      '\t<database version="2.0" samcol="" search=""/>\n' +
      '\t<pictures/>\n' +
      '\t<printform qty="0" copy="0" enter="0" lbtn="0" mark="0" all="0" srarch="0" goto="0" title="">\n\t\t<items/>\n\t</printform>\n' +
      '</labelshopdocument>\n';
  }

  function create(w, h) {
    var doc = parse(newXmlString(w, h), '新建标签.lsdx');
    return doc;
  }

  var api = {
    Doc: Doc,
    parse: parse,
    create: create,
    b64encode: b64encode,
    b64decode: b64decode,
    newXmlString: newXmlString
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.LabelLSDX = api;
})(typeof window !== 'undefined' ? window : globalThis);