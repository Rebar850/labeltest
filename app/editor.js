/*
 * labeltest 桌面版 — 编辑器主逻辑（渲染壳，运行在 Electron 主窗口内）
 * 依赖：lib/vendor/qrcode.js、lib/barcode.js、lib/lsdx.js、lib/render.js、preload 暴露的 window.lt
 */
(function () {
  'use strict';
  if (!window.lt) {
    document.body.innerHTML = '<div style="padding:40px;font:14px sans-serif">请通过 labeltest.exe 或 <code>npm start</code> 启动本软件。</div>';
    return;
  }
  const lt = window.lt;
  const $ = (id) => document.getElementById(id);

  // ============================================================
  // 0. 工具函数
  // ============================================================
  const U = 100; // 1 mm = 100 units（.lsdx 内部单位 0.01mm）
  const MM2U = (mm) => Math.round(mm * U);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const attr = (el, k, d) => { if (!el) return d; const v = el.getAttribute(k); return v == null ? d : v; };
  const dpr = window.devicePixelRatio || 1;
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
    if (!m) return '0,0,0';
    return parseInt(m[1], 16) + ',' + parseInt(m[2], 16) + ',' + parseInt(m[3], 16);
  }
  function rgbToHex(str) {
    const p = String(str || '').split(',');
    if (p.length < 3) return '#000000';
    const h = (n) => { const v = clamp(parseInt(n, 10) || 0, 0, 255).toString(16); return v.length < 2 ? '0' + v : v; };
    return '#' + h(p[0]) + h(p[1]) + h(p[2]);
  }
  const baseName = (p) => String(p || '').split(/[\\/]/).pop();
  const dirOf = (p) => String(p || '').replace(/[\\/][^\\/]*$/, '');
  const joinPath = (dir, name) => String(dir).replace(/[\\/]+$/, '') + '\\' + name;
  const TYPE_NAMES = { drawtext: '文字', drawbarcode: '条码', drawline: '直线', drawrect: '矩形', drawellipse: '椭圆', drawpicture: '图片' };
  const FONTS = ['Verdana', 'Arial', 'Times New Roman', 'Courier New', '宋体', '黑体', '微软雅黑', '等线', 'SimHei', 'SimSun', 'Tahoma', 'Georgia'];
  const THEMES = { blue: '蓝色', dark: '黑色', silver: '银色', teal: '水绿色', anime: '二次元·花火' };
  const THEME_SWATCH = { blue: ['#2563eb', '#eef2f7'], dark: ['#3b82f6', '#1b1d22'], silver: ['#64748b', '#e9ebee'], teal: ['#0d9488', '#e8f3f1'], anime: ['#d6336c', '#1a1022'] };
  const UNSUPPORTED_TYPES = { 11: 'PDF417', 12: 'DataMatrix', 13: '汉信码', 14: 'RSS' };
  // 系统选项（对标 LabelShop 标签格式设置·常规：输出非打印对象 / 不选中非打印对象 / 新建对象后自动打开属性页）
  const DEFAULT_PRINT_OFFSET = () => ({ active: '__default__', schemes: [{ name: '__default__', x: 0, y: 0 }] });
  const DEFAULT_SETTINGS = { outputNoPrint: false, skipNoPrintSelect: false, autoProps: false, lang: 'zh', printOffset: DEFAULT_PRINT_OFFSET() };
  function printSchemeLabel(name) {
    if (name === '__default__') return tr('默认');
    return String(name == null ? '' : name);
  }
  function normalizePrintOffset(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const schemes = [];
    const seen = {};
    (Array.isArray(src.schemes) ? src.schemes : []).forEach((it) => {
      if (!it || typeof it !== 'object') return;
      let name = String(it.name == null ? '' : it.name).trim().slice(0, 40);
      if (!name || name === '默认') name = '__default__'; // 兼容早期默认名
      let uniq = name, n = 2;
      while (seen[uniq]) uniq = name + ' (' + (n++) + ')';
      seen[uniq] = true;
      let x = Number(it.x), y = Number(it.y);
      if (!isFinite(x)) x = 0; if (!isFinite(y)) y = 0;
      schemes.push({ name: uniq, x: clamp(Math.round(x * 10) / 10, -30, 30), y: clamp(Math.round(y * 10) / 10, -30, 30) });
    });
    if (!schemes.length) schemes.push({ name: '__default__', x: 0, y: 0 });
    let active = String(src.active || '').trim();
    if (active === '默认') active = '__default__';
    if (!seen[active]) active = schemes[0].name;
    return { active: active, schemes: schemes };
  }
  function activePrintOffset() {
    const p = normalizePrintOffset(APP && APP.settings ? APP.settings.printOffset : null);
    for (let i = 0; i < p.schemes.length; i++) if (p.schemes[i].name === p.active) return { x: p.schemes[i].x, y: p.schemes[i].y, name: p.active, label: printSchemeLabel(p.active) };
    return { x: 0, y: 0, name: p.active, label: printSchemeLabel(p.active) };
  }
  // 外观设置（壁纸轮播 / 单张背景 / 自定义图片 / 不透明度 / 模糊）。背景图只在“二次元·花火”主题显示，不进入画布/打印/导出。
  const BG_HANABI = 'assets/bg-hanabi.jpg';
  const BG_BUILTINS = [
    { id: 'hanabi', name: '花火·祭典', file: BG_HANABI },
    { id: 'moon', name: '夜樱绯月', file: 'assets/bg-hanabi-moon.jpg' },
    { id: 'stage', name: '剧场烟花', file: 'assets/bg-hanabi-stage.jpg' },
    { id: 'goldfish', name: '金鱼灯夜', file: 'assets/bg-hanabi-goldfish.jpg' },
    { id: 'park', name: '梦境乐园', file: 'assets/bg-hanabi-park.jpg' }
  ];
  const BG_ALL_IDS = ['hanabi', 'moon', 'stage', 'goldfish', 'park'];
  const DEFAULT_THEME = 'anime'; // 默认主题：二次元·花火（壁纸默认方案与用户当前设置一致）
  const DEFAULT_APPEARANCE = {
    background: 'carousel', opacity: 46, blur: 1,
    interval: 45, transition: 1.6, effect: 'zoom',
    paperTransparency: 50,
    carouselIds: BG_ALL_IDS.slice()
  };
  let _apNow = null; // 当前屏幕预览使用的外观（含外观对话框的实时预览值）
  function loadSettings() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem('labeltest.settings') || '{}') || {}; } catch (_) { raw = {}; }
    const out = Object.assign({}, DEFAULT_SETTINGS, raw);
    const saved = raw.appearance && typeof raw.appearance === 'object' ? raw.appearance : {};
    const ap = Object.assign({}, DEFAULT_APPEARANCE, saved);
    const validIds = BG_ALL_IDS.concat(['custom']);
    ap.carouselIds = Array.isArray(saved.carouselIds) ? saved.carouselIds.filter((id) => validIds.indexOf(id) >= 0) : BG_ALL_IDS.slice();
    if (!ap.carouselIds.length) ap.carouselIds = BG_ALL_IDS.slice();
    ap.interval = clamp(Number(ap.interval) || DEFAULT_APPEARANCE.interval, 3, 120);
    ap.transition = clamp(Number(ap.transition) || DEFAULT_APPEARANCE.transition, 0.3, 3);
    ap.effect = ap.effect === 'fade' ? 'fade' : 'zoom';
    ap.opacity = clamp(Number(ap.opacity) || 0, 0, 60);
    ap.blur = clamp(Number(ap.blur) || 0, 0, 16);
    ap.paperTransparency = clamp(Number.isFinite(Number(ap.paperTransparency)) ? Number(ap.paperTransparency) : 50, 0, 100);
    // 兼容 v3.0 旧配置：没有 carouselIds 字段、背景为单张花火或未设置 → 升级为默认“花火轮播”
    if (saved.carouselIds == null && (!saved.background || saved.background === 'hanabi')) ap.background = 'carousel';
    if (['carousel', 'hanabi', 'custom', 'none'].indexOf(ap.background) < 0) ap.background = 'carousel';
    out.appearance = ap;
    out.lang = raw.lang === 'en' ? 'en' : 'zh'; // 默认中文
    out.printOffset = normalizePrintOffset(raw.printOffset);
    return out;
  }
  function saveSettings() { try { localStorage.setItem('labeltest.settings', JSON.stringify(S.settings)); } catch (_) {} }
  function currentLang() { return (APP && APP.settings && APP.settings.lang === 'en') ? 'en' : 'zh'; }
  function tr(s) { return (window.LabelI18N && window.LabelI18N.translate) ? window.LabelI18N.translate(s) : s; }
  function displayDocName(name) {
    const n = name || '未命名.lsdx';
    return (n === '未命名.lsdx' && currentLang() === 'en') ? 'Untitled.lsdx' : n;
  }
  function applyLanguage(lang) {
    const next = lang === 'en' ? 'en' : 'zh';
    if (!APP.settings) APP.settings = Object.assign({}, DEFAULT_SETTINGS);
    APP.settings.lang = next;
    if (window.LabelI18N) window.LabelI18N.setLang(next);
    try { if (lt.setLanguage) lt.setLanguage(next); } catch (_) {}
    if (S && S.doc) {
      refreshAll();
      renderTabBar();
      if (window.LabelI18N) window.LabelI18N.apply(document.body);
    }
    return next;
  }
  function loadCustomBg() { try { return localStorage.getItem('labeltest.bgCustom') || ''; } catch (_) { return ''; } }
  function saveCustomBg(data) {
    try { if (data) localStorage.setItem('labeltest.bgCustom', data); else localStorage.removeItem('labeltest.bgCustom'); }
    catch (_) { toast('自定义背景图片过大，无法保存到本机设置', true); }
  }
  function bgFileForId(id) {
    for (let i = 0; i < BG_BUILTINS.length; i++) if (BG_BUILTINS[i].id === id) return BG_BUILTINS[i].file;
    return '';
  }
  function bgImageFor(kind, customOverride) {
    if (kind === 'none') return '';
    if (kind === 'custom') return customOverride != null ? customOverride : loadCustomBg();
    return BG_HANABI;
  }
  function bgUrlsFor(ap, customOverride) {
    if (ap.background === 'hanabi') return [BG_HANABI];
    if (ap.background === 'custom') {
      const u = customOverride != null ? customOverride : loadCustomBg();
      return u ? [u] : [];
    }
    if (ap.background === 'carousel') {
      const custom = customOverride != null ? customOverride : loadCustomBg();
      const ids = Array.isArray(ap.carouselIds) && ap.carouselIds.length ? ap.carouselIds : BG_ALL_IDS;
      const urls = [];
      ids.forEach((id) => {
        if (id === 'custom') { if (custom) urls.push(custom); }
        else { const u = bgFileForId(id); if (u) urls.push(u); }
      });
      return urls;
    }
    return [];
  }
  const _bg = { timer: null, transitionTimer: null, key: '', slides: [], idx: 0, layer: 'A', currentUrl: '', interval: 10, transition: 1.6 };
  function _bgStopTimers() {
    if (_bg.timer) { clearInterval(_bg.timer); _bg.timer = null; }
    if (_bg.transitionTimer) { clearTimeout(_bg.transitionTimer); _bg.transitionTimer = null; }
  }
  function _bgCssUrl(url) { return url ? 'url("' + String(url).replace(/"/g, '%22') + '")' : 'none'; }
  function _bgSetVarImage(url) { document.documentElement.style.setProperty('--app-bg-image', _bgCssUrl(url)); }
  function _bgSetLayerImmediate(url) {
    const A = $('bgLayerA'), B = $('bgLayerB');
    if (!A || !B) { _bg.currentUrl = url || ''; _bgSetVarImage(url); return; }
    _bg.transitionTimer && clearTimeout(_bg.transitionTimer); _bg.transitionTimer = null;
    A.style.transition = 'none'; B.style.transition = 'none';
    A.classList.remove('on'); B.classList.remove('on');
    A.style.backgroundImage = _bgCssUrl(url); A.style.zIndex = '2';
    B.style.backgroundImage = ''; B.style.zIndex = '';
    void A.offsetWidth;
    A.classList.add('on');
    A.style.transition = ''; B.style.transition = '';
    _bg.layer = 'A'; _bg.currentUrl = url || '';
    _bgSetVarImage(url);
  }
  // 壁纸引擎式过渡：新图从 1.06 倍缩放淡入，旧图留在下方，过渡完成后移除旧图
  function _bgShowNext(url, animate) {
    const A = $('bgLayerA'), B = $('bgLayerB');
    if (!A || !B) { _bg.currentUrl = url || ''; _bgSetVarImage(url); return; }
    if (!animate) { _bgSetLayerImmediate(url); return; }
    const cur = _bg.layer === 'A' ? A : B;
    const nxt = _bg.layer === 'A' ? B : A;
    _bg.transitionTimer && clearTimeout(_bg.transitionTimer);
    nxt.classList.remove('on');
    nxt.style.transition = 'none';
    nxt.style.backgroundImage = _bgCssUrl(url);
    nxt.style.zIndex = '3';
    void nxt.offsetWidth;
    nxt.style.transition = '';
    nxt.classList.add('on');
    cur.style.zIndex = '2';
    _bg.layer = _bg.layer === 'A' ? 'B' : 'A';
    _bg.currentUrl = url || '';
    _bgSetVarImage(url);
    const ms = Math.round(clamp(Number(_bg.transition) || 1.6, 0.3, 3) * 1000) + 100;
    _bg.transitionTimer = setTimeout(() => {
      _bg.transitionTimer = null;
      cur.classList.remove('on');
      cur.style.backgroundImage = '';
      cur.style.zIndex = '';
      nxt.style.zIndex = '2';
    }, ms);
  }
  function _bgStartCarousel(urls, interval, transition) {
    _bgStopTimers();
    _bg.slides = urls.slice(); _bg.idx = 0;
    _bg.interval = interval; _bg.transition = transition;
    if (!urls.length) { _bgSetLayerImmediate(''); return; }
    _bgSetLayerImmediate(urls[0]);
    if (urls.length > 1) {
      _bg.timer = setInterval(() => { bgCarouselNext(false); }, Math.max(1000, interval * 1000));
    }
  }
  function bgCarouselNext(resetTimer) {
    if (!_bg.slides || !_bg.slides.length) return _bg.currentUrl;
    if (_bg.slides.length > 1) {
      _bg.idx = (_bg.idx + 1) % _bg.slides.length;
      _bgShowNext(_bg.slides[_bg.idx], true);
    }
    if (resetTimer) {
      if (_bg.timer) { clearInterval(_bg.timer); _bg.timer = null; }
      if (document.body.dataset.theme === 'anime' && _bg.slides.length > 1) {
        _bg.timer = setInterval(() => { bgCarouselNext(false); }, Math.max(1000, _bg.interval * 1000));
      }
    }
    return _bg.currentUrl;
  }
  function applyAppearance(override) {
    const ap = Object.assign({}, DEFAULT_APPEARANCE, S.settings.appearance || {}, override || {});
    ap.paperTransparency = clamp(Number.isFinite(Number(ap.paperTransparency)) ? Number(ap.paperTransparency) : 50, 0, 100);
    _apNow = ap;
    const custom = override && override.customImage != null ? override.customImage : undefined;
    const root = document.documentElement.style;
    const urls = bgUrlsFor(ap, custom);
    const rep = urls.length ? urls[0] : '';
    _bgSetVarImage(rep);
    root.setProperty('--app-bg-opacity', String(clamp(Number(ap.opacity) || 0, 0, 60) / 100));
    root.setProperty('--app-bg-blur', String(clamp(Number(ap.blur) || 0, 0, 16)) + 'px');
    const trans = clamp(Number(ap.transition) || 1.6, 0.3, 3);
    const interval = clamp(Number(ap.interval) || 10, 3, 120);
    root.setProperty('--app-bg-transition', trans.toFixed(2) + 's');
    document.body.classList.toggle('bg-effect-fade', ap.effect === 'fade');
    document.body.classList.toggle('bg-effect-zoom', ap.effect !== 'fade');
    const themeAnime = document.body.dataset.theme === 'anime';
    _bg.interval = interval; _bg.transition = trans;
    if (ap.background !== 'carousel' || !themeAnime) {
      _bgStopTimers();
      _bg.slides = []; _bg.key = '';
      _bgSetLayerImmediate(urls.length ? urls[0] : '');
      if (S.doc) render();
      return;
    }
    const key = urls.join('|') + '|' + interval + '|' + trans + '|' + (ap.effect || 'zoom');
    if (_bg.key === key && (_bg.timer || urls.length <= 1)) { if (S.doc) render(); return; } // 仅改不透明度/模糊/纸张透明度时保留轮播进度
    _bg.key = key;
    _bgStartCarousel(urls, interval, trans);
    if (S.doc) render();
  }
  const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

  let toastTimer = null;
  function toast(msg, isErr) {
    const t = $('toast');
    t.textContent = tr(msg);
    t.className = isErr ? 'err' : '';
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), isErr ? 3200 : 1800);
  }

  // ============================================================
  // 1. 全局状态（多标签页：每个标签独立保存文档 / 历史 / 选区 / 视图）
  // ============================================================
  const APP = { settings: loadSettings(), theme: DEFAULT_THEME, clipboard: [] };
  function makeState() {
    const st = {
      doc: null, docName: '未命名.lsdx', path: null, savedXml: '', selected: [], dirty: false,
      zoomPct: 100, showBorder: true, showGrid: false, showObjInfo: false, showRulers: true,
      viewRotate: 0, mode: 'select', drag: null, marquee: null, lastSnap: null,
      batch: window.LabelBatch ? window.LabelBatch.defaultBatch() : { fileName: '', headers: [], rows: [], mapping: {}, serialStart: 1, serialStep: 1, serialPad: 4, copiesCol: '', copiesPerRow: 1, previewRow: 0 },
      batchSidecarLoaded: false
    };
    Object.defineProperties(st, {
      settings: { get() { return APP.settings; }, set(v) { APP.settings = v; }, enumerable: true },
      theme: { get() { return APP.theme; }, set(v) { APP.theme = v; }, enumerable: true },
      clipboard: { get() { return APP.clipboard; }, set(v) { APP.clipboard = v; }, enumerable: true }
    });
    return st;
  }
  function newHist() { return { undo: [], redo: [], chars: 0 }; }
  function makeTab(doc, name, filePath, opts) {
    opts = opts || {};
    const state = makeState();
    state.doc = doc || LabelLSDX.create(4000, 3000);
    state.docName = name || '未命名.lsdx';
    state.path = filePath || null;
    const curXml = state.doc.serialize();
    state.savedXml = opts.savedXml != null ? opts.savedXml : curXml;
    state.dirty = state.savedXml !== curXml;
    state.lastSnap = { xml: curXml, sel: [] };
    state.zoomPct = opts.zoomPct != null ? opts.zoomPct : 100;
    const pv = state.doc.pageEl() ? parseInt(attr(state.doc.pageEl(), 'viewrotate', '0'), 10) : 0;
    state.viewRotate = (pv === 90 || pv === 180 || pv === 270) ? pv : 0;
    if (opts.viewRotate != null) state.viewRotate = opts.viewRotate;
    return { id: nextTabId++, state, hist: newHist(), scrollLeft: opts.scrollLeft || 0, scrollTop: opts.scrollTop || 0 };
  }
  const tabs = [];
  let activeTabId = 0;
  let nextTabId = 1;
  let S = null;
  let hist = null;
  const _initTab = makeTab(LabelLSDX.create(4000, 3000), '未命名.lsdx', null);
  tabs.push(_initTab);
  activeTabId = _initTab.id;
  S = _initTab.state;
  hist = _initTab.hist;
  const MAX_HIST = 120;
  const MAX_HIST_CHARS = 24 * 1024 * 1024;

  // ============================================================
  // 2. 历史（撤销 / 重做）—— 快照 = 序列化 XML + 选区
  // ============================================================
  function snapshot() {
    return { xml: S.doc.serialize(), sel: S.selected.slice() };
  }
  function pushUndo(snap) {
    hist.undo.push(snap);
    hist.chars += snap.xml.length;
    while (hist.undo.length > MAX_HIST || (hist.chars > MAX_HIST_CHARS && hist.undo.length > 1)) {
      const old = hist.undo.shift();
      hist.chars -= old.xml.length;
    }
  }
  function updateDirty() {
    const xml = S.doc ? S.doc.serialize() : '';
    S.dirty = xml !== S.savedXml;
    lt.setDirty(S.dirty);
    document.title = (S.dirty ? '● ' : '') + displayDocName(S.docName) + ' - labeltest';
    const st = $('stDirty');
    st.textContent = tr(S.dirty ? '● 已修改' : '已保存');
    st.classList.toggle('dirty', S.dirty);
    renderTabBar();
    scheduleAutosave();
  }
  function commit() {
    const cur = snapshot();
    if (cur.xml === S.lastSnap.xml) {
      S.lastSnap = cur;
      refreshAll();
      return false;
    }
    // 撤销快照记录“修改前文档 + 当前选区”，这样撤消后对象仍保持选中，方便连续调整位置
    pushUndo({ xml: S.lastSnap.xml, sel: S.selected.slice() });
    hist.redo = [];
    S.lastSnap = cur;
    refreshAll();
    return true;
  }
  function restoreSnap(snap) {
    S.doc = LabelLSDX.parse(snap.xml, S.docName);
    S.selected = snap.sel.filter((id) => S.doc.objById(id));
    S.lastSnap = snapshot();
    refreshAll();
  }
  function undo() {
    if (!hist.undo.length) return toast('没有可撤消的操作');
    const cur = snapshot();
    hist.redo.push(cur);
    const snap = hist.undo.pop();
    hist.chars -= snap.xml.length;
    restoreSnap(snap);
    toast('已撤消');
  }
  function redo() {
    if (!hist.redo.length) return toast('没有可恢复的操作');
    const cur = snapshot();
    pushUndo(cur);
    const snap = hist.redo.pop();
    restoreSnap(snap);
    toast('已恢复');
  }

  // ============================================================
  // 3. 渲染（含 视图旋转 / 网格 / 选区 / 手柄 / 框选）
  // ============================================================
  const cv = $('cv');
  const ctx = cv.getContext('2d');
  let offCanvas = document.createElement('canvas');

  function pxPerMm() { return 8 * S.zoomPct / 100; }
  function k() { return pxPerMm() / 100; } // 每 unit 对应的 css 像素
  // 画布四周预留的可编辑工作区（单位 0.01mm）：10mm。
  // 对象可拖出/放到标签和纸张之外，X/Y 可为负数，超出标签边缘的部分仍可见可编辑。
  const WORK_PAD = 1000;
  function sheetDims() { return LabelRender.sheetInfo(S.doc); }
  function viewMatrix() {
    const kk = k() * dpr, si = sheetDims(), pad = WORK_PAD;
    const padDev = pad * kk;
    const sw = si.w * kk, sh = si.h * kk;
    const wPad = si.w + pad * 2, hPad = si.h + pad * 2;
    switch (S.viewRotate) {
      case 90: return { a: 0, b: kk, c: -kk, d: 0, e: sh + padDev, f: padDev, w: hPad, h: wPad };
      case 180: return { a: -kk, b: 0, c: 0, d: -kk, e: sw + padDev, f: sh + padDev, w: wPad, h: hPad };
      case 270: return { a: 0, b: -kk, c: kk, d: 0, e: padDev, f: sw + padDev, w: hPad, h: wPad };
      default: return { a: kk, b: 0, c: 0, d: kk, e: padDev, f: padDev, w: wPad, h: hPad };
    }
  }
  function screenToUnits(cssX, cssY) {
    const m = viewMatrix();
    const X = cssX * dpr, Y = cssY * dpr;
    const det = m.a * m.d - m.b * m.c;
    const dx = X - m.e, dy = Y - m.f;
    return { x: (m.d * dx - m.c * dy) / det, y: (-m.b * dx + m.a * dy) / det };
  }
  function eventToLabel(e) {
    const r = cv.getBoundingClientRect();
    const su = screenToUnits(e.clientX - r.left, e.clientY - r.top);
    const si = sheetDims();
    return { x: su.x - si.pageLeft, y: su.y - si.pageTop, sx: su.x, sy: su.y };
  }
  function objVisualBox(el) {
    const rot = LabelRender.parseRotation(el);
    const b = LabelRender.boxOf(el);
    if (!rot) return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, w: b.w, h: b.h, rot: 0 };
    const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
    const rad = rot * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
    const pts = [[b.left, b.top], [b.right, b.top], [b.right, b.bottom], [b.left, b.bottom]].map(([x, y]) => ({
      x: cx + (x - cx) * cos - (y - cy) * sin, y: cy + (x - cx) * sin + (y - cy) * cos
    }));
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const l = Math.min.apply(null, xs), r = Math.max.apply(null, xs), t = Math.min.apply(null, ys), bt = Math.max.apply(null, ys);
    return { left: l, top: t, right: r, bottom: bt, w: r - l, h: bt - t, rot };
  }
  function handlePoint(b, h) {
    const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
    switch (h) {
      case 'nw': return { x: b.left, y: b.top };
      case 'n': return { x: cx, y: b.top };
      case 'ne': return { x: b.right, y: b.top };
      case 'e': return { x: b.right, y: cy };
      case 'se': return { x: b.right, y: b.bottom };
      case 's': return { x: cx, y: b.bottom };
      case 'sw': return { x: b.left, y: b.bottom };
      case 'w': return { x: b.left, y: cy };
    }
    return { x: b.left, y: b.top };
  }

  let renderScheduled = false;
  let _offKey = ''; // 离屏渲染缓存键：只改选区/框选/悬停时不重绘整张拼版
  const _renderStats = { full: 0, cache: 0, scheduled: 0 };
  function getRenderStats() { return { full: _renderStats.full, cache: _renderStats.cache, scheduled: _renderStats.scheduled }; }
  function scheduleRender() {
    if (renderScheduled) return;
    renderScheduled = true;
    _renderStats.scheduled++;
    requestAnimationFrame(() => { renderScheduled = false; render(); });
  }
  function render() {
    if (!S || !S.doc) return;
    const si = sheetDims(), m = viewMatrix(), kk = k();
    const cssW = Math.max(1, Math.round(m.w * kk)), cssH = Math.max(1, Math.round(m.h * kk));
    const W = Math.max(1, Math.round(m.w * kk * dpr)), H = Math.max(1, Math.round(m.h * kk * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    cv.style.width = cssW + 'px';
    cv.style.height = cssH + 'px';

    // 离屏按正常方向渲染整张拼版 + 四周工作区（带缓存：文档/缩放/纸张/外观不变时直接复用）
    const padU = WORK_PAD * 2;
    const ow = Math.max(1, Math.round((si.w + padU) * kk * dpr)), oh = Math.max(1, Math.round((si.h + padU) * kk * dpr));
    const apNow = _apNow || (S.settings && S.settings.appearance) || {};
    const paperTrans = clamp(Number.isFinite(Number(apNow.paperTransparency)) ? Number(apNow.paperTransparency) : 50, 0, 100);
    const paperAlpha = 1 - paperTrans / 100;
    const accent = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#2563eb';
    const offKey = [kk, dpr, si.w, si.h, WORK_PAD, S.showBorder ? 1 : 0, S.showObjInfo ? 1 : 0, paperAlpha, accent, (LabelRender.imageRev ? LabelRender.imageRev() : 0), S.doc.serialize()].join('|');
    if (offCanvas.width !== ow || offCanvas.height !== oh) { offCanvas.width = ow; offCanvas.height = oh; _offKey = ''; }
    if (_offKey !== offKey) {
      const octx = offCanvas.getContext('2d');
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, ow, oh);
      LabelRender.renderSheet(octx, S.doc, {
        scale: kk * dpr, pad: WORK_PAD, showBorder: S.showBorder, printMode: false, showObjInfo: S.showObjInfo,
        editorMode: true, paperAlpha: paperAlpha, borderColor: accent
      });
      _offKey = offKey;
      _renderStats.full++;
    } else {
      _renderStats.cache++;
    }

    // 主画布（透明底，让 50% 半透明纸张能透出二次元背景；四周工作区透明）
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(offCanvas, -WORK_PAD, -WORK_PAD, si.w + padU, si.h + padU);
    ctx.imageSmoothingEnabled = true;

    if (S.showGrid) drawGrid(si, kk * dpr);
    drawOverlays(si, kk * dpr);

    updateZoomUI();
    syncRulers();
  }

  function drawGrid(si, devK) {
    ctx.save();
    ctx.lineWidth = 1 / devK;
    ctx.strokeStyle = 'rgba(37,99,235,0.16)';
    ctx.beginPath();
    for (let x = 0; x <= si.w; x += 100) { ctx.moveTo(x, 0); ctx.lineTo(x, si.h); }
    for (let y = 0; y <= si.h; y += 100) { ctx.moveTo(0, y); ctx.lineTo(si.w, y); }
    ctx.stroke();
    ctx.restore();
  }

  function drawOverlays(si, devK) {
    const ox = si.pageLeft, oy = si.pageTop;
    ctx.save();
    ctx.lineWidth = 1.5 / devK;
    // 选中框
    S.selected.forEach((id) => {
      const el = S.doc.objById(id);
      if (!el) return;
      const vb = objVisualBox(el);
      ctx.strokeStyle = '#2563eb';
      ctx.setLineDash(S.selected.length > 1 ? [4 / devK, 3 / devK] : []);
      ctx.strokeRect(ox + vb.left, oy + vb.top, vb.w, vb.h);
    });
    ctx.setLineDash([]);
    // 单选手柄
    if (S.selected.length === 1) {
      const el = S.doc.objById(S.selected[0]);
      if (el && el.getAttribute('lock') !== '1' && LabelRender.parseRotation(el) === 0) {
        const vb = LabelRender.boxOf(el);
        const hs = 3.5 / devK;
        HANDLES.forEach((h) => {
          const p = handlePoint(vb, h);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#2563eb';
          ctx.lineWidth = 1.2 / devK;
          ctx.fillRect(ox + p.x - hs, oy + p.y - hs, hs * 2, hs * 2);
          ctx.strokeRect(ox + p.x - hs, oy + p.y - hs, hs * 2, hs * 2);
        });
      }
    }
    // 框选
    if (S.marquee) {
      const m = S.marquee;
      const x = Math.min(m.x0, m.x1), y = Math.min(m.y0, m.y1), w = Math.abs(m.x1 - m.x0), h = Math.abs(m.y1 - m.y0);
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 1 / devK;
      ctx.setLineDash([4 / devK, 3 / devK]);
      ctx.fillStyle = 'rgba(37,99,235,0.10)';
      ctx.fillRect(ox + x, oy + y, w, h);
      ctx.strokeRect(ox + x, oy + y, w, h);
    }
    ctx.restore();
  }

  // ---------- 标尺 ----------
  function pickStep(ppm) {
    const cands = [1, 2, 5, 10, 20, 50, 100];
    for (let i = 0; i < cands.length; i++) if (cands[i] * ppm >= 42) return cands[i];
    return 100;
  }
  function syncRulers() {
    const center = $('center'), rh = $('rulerH'), rv = $('rulerV'), corner = $('corner');
    if (!S.showRulers) {
      center.style.gridTemplateColumns = '0 minmax(0,1fr)';
      center.style.gridTemplateRows = '0 minmax(0,1fr)';
      rh.style.display = 'none'; rv.style.display = 'none'; corner.style.display = 'none';
      return;
    }
    rh.style.display = 'block'; rv.style.display = 'block'; corner.style.display = 'block';
    center.style.gridTemplateColumns = '20px minmax(0,1fr)';
    center.style.gridTemplateRows = '20px minmax(0,1fr)';

    const sc = $('canvasScroll'), scRect = sc.getBoundingClientRect(), cvRect = cv.getBoundingClientRect();
    const si = sheetDims(), ppm = pxPerMm();
    const padMm = WORK_PAD / 100, padPx = padMm * ppm;
    const dim = getComputedStyle(document.body).getPropertyValue('--text-dim').trim() || '#6b7280';
    const lineCol = 'rgba(128,140,160,.75)';

    // 水平标尺
    const wCss = Math.max(1, rh.clientWidth), hCss = 20;
    if (rh.width !== Math.round(wCss * dpr) || rh.height !== Math.round(hCss * dpr)) {
      rh.width = Math.round(wCss * dpr); rh.height = Math.round(hCss * dpr);
    }
    let g = rh.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, wCss, hCss);
    g.strokeStyle = lineCol; g.fillStyle = dim; g.font = '9px Arial'; g.textBaseline = 'top';
    const offsetX = cvRect.left - scRect.left + padPx;
    const horizMM = (S.viewRotate === 90 || S.viewRotate === 270) ? si.h / 100 : si.w / 100;
    const labelStep = pickStep(ppm);
    const minor = labelStep >= 5 ? labelStep / 5 : (labelStep === 2 ? 1 : 0.5);
    const startMM = -Math.ceil(padMm / minor) * minor;
    g.beginPath();
    for (let mm = startMM; mm <= horizMM + padMm + 1e-6; mm += minor) {
      if (Math.abs(mm) < 1e-6) mm = 0;
      const x = Math.round(offsetX + mm * ppm) + 0.5;
      if (x < -2 || x > wCss + 2) continue;
      const isMajor = Math.abs(mm / labelStep - Math.round(mm / labelStep)) < 1e-6;
      const isHalf = Math.abs(mm / labelStep * 2 - Math.round(mm / labelStep * 2)) < 1e-6;
      g.moveTo(x, isMajor ? 4 : (isHalf ? 10 : 14));
      g.lineTo(x, 20);
      if (isMajor) g.fillText(String(Math.round(mm)), x + 2, 2);
    }
    g.stroke();

    // 垂直标尺
    const vW = 20, vH = Math.max(1, rv.clientHeight);
    if (rv.width !== Math.round(vW * dpr) || rv.height !== Math.round(vH * dpr)) {
      rv.width = Math.round(vW * dpr); rv.height = Math.round(vH * dpr);
    }
    g = rv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, vW, vH);
    g.strokeStyle = lineCol; g.fillStyle = dim; g.font = '9px Arial';
    const offsetY = cvRect.top - scRect.top + padPx;
    const vertMM = (S.viewRotate === 90 || S.viewRotate === 270) ? si.w / 100 : si.h / 100;
    g.beginPath();
    for (let mm = startMM; mm <= vertMM + padMm + 1e-6; mm += minor) {
      if (Math.abs(mm) < 1e-6) mm = 0;
      const y = Math.round(offsetY + mm * ppm) + 0.5;
      if (y < -2 || y > vH + 2) continue;
      const isMajor = Math.abs(mm / labelStep - Math.round(mm / labelStep)) < 1e-6;
      const isHalf = Math.abs(mm / labelStep * 2 - Math.round(mm / labelStep * 2)) < 1e-6;
      g.moveTo(isMajor ? 4 : (isHalf ? 10 : 14), y);
      g.lineTo(20, y);
      if (isMajor) {
        g.save();
        g.translate(2, y - 2);
        g.rotate(-Math.PI / 2);
        g.textBaseline = 'top';
        g.fillText(String(Math.round(mm)), 0, 0);
        g.restore();
      }
    }
    g.stroke();
  }

  // ============================================================
  // 4. 命中测试
  // ============================================================
  function hitTest(lx, ly) {
    const objs = S.doc.objects();
    const tol = 4 + 2 / Math.max(0.05, k());
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i], b = LabelRender.boxOf(o.el), rot = LabelRender.parseRotation(o.el);
      if (S.settings.skipNoPrintSelect && o.el.getAttribute('noprint') === '1') continue;
      let x = lx, y = ly;
      if (rot) {
        const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
        const rad = -rot * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
        x = cx + (lx - cx) * cos - (ly - cy) * sin;
        y = cy + (lx - cx) * sin + (ly - cy) * cos;
      }
      if (x >= b.left - tol && x <= b.right + tol && y >= b.top - tol && y <= b.bottom + tol) return o.id;
    }
    return null;
  }
  function expandGroup(id) {
    const el = S.doc.objById(id);
    if (!el) return [id];
    const g = el.getAttribute('grp');
    if (!g) return [id];
    const ids = S.doc.objects().filter((o) => o.el.getAttribute('grp') === g).map((o) => o.id);
    return ids.length ? ids : [id];
  }
  function handleAt(lx, ly) {
    if (S.selected.length !== 1) return null;
    const el = S.doc.objById(S.selected[0]);
    if (!el) return null;
    if (el.getAttribute('lock') === '1') return null;
    if (LabelRender.parseRotation(el) !== 0) return null;
    const b = LabelRender.boxOf(el);
    const tol = 7 / Math.max(0.05, k());
    for (let i = 0; i < HANDLES.length; i++) {
      const p = handlePoint(b, HANDLES[i]);
      if (Math.abs(lx - p.x) <= tol && Math.abs(ly - p.y) <= tol) return HANDLES[i];
    }
    return null;
  }
  function applyResize(orig, handle, dx, dy) {
    let l = orig.left, t = orig.top, r = orig.right, b = orig.bottom;
    if (handle.indexOf('w') >= 0) l = Math.min(orig.left + dx, r - 10);
    if (handle.indexOf('e') >= 0) r = Math.max(orig.right + dx, l + 10);
    if (handle.indexOf('n') >= 0) t = Math.min(orig.top + dy, b - 10);
    if (handle.indexOf('s') >= 0) b = Math.max(orig.bottom + dy, t + 10);
    return { left: l, top: t, right: r, bottom: b };
  }

  // ============================================================
  // 5. 画布交互（放置 / 选择 / 拖动 / 缩放 / 框选）
  // ============================================================
  const MODE_HINTS = {
    text: '在标签上单击以放置文字对象（Esc 取消）',
    barcode: '在标签上单击以放置条码对象（Esc 取消）',
    line: '在标签上单击以放置直线对象（Esc 取消）',
    rect: '在标签上单击以放置矩形对象（Esc 取消）',
    ellipse: '在标签上单击以放置椭圆对象（Esc 取消）',
    picture: '在标签上单击以放置图片对象，随后选择图片文件（Esc 取消）'
  };
  function setMode(mode) {
    S.mode = mode || 'select';
    document.querySelectorAll('#tbMain .tbtn[data-cmd^="tools."]').forEach((b) => {
      b.classList.toggle('active', b.dataset.cmd === 'tools.' + S.mode);
    });
    cv.classList.toggle('tool-place', S.mode !== 'select');
    if (S.mode !== 'select' && MODE_HINTS[S.mode]) toast(MODE_HINTS[S.mode]);
  }
  function clampBoxIntoLabel(el) {
    const size = S.doc.labelSize();
    const b = LabelRender.boxOf(el);
    let dx = 0, dy = 0;
    if (b.w <= size.w) {
      if (b.left < 0) dx = -b.left;
      else if (b.right > size.w) dx = size.w - b.right;
    } else dx = -b.left;
    if (b.h <= size.h) {
      if (b.top < 0) dy = -b.top;
      else if (b.bottom > size.h) dy = size.h - b.bottom;
    } else dy = -b.top;
    if (dx || dy) moveEl(el, dx, dy);
  }
  function placeAt(p) {
    const mode = S.mode;
    if (mode === 'select') return;
    if (mode === 'picture') { insertPictureAt(p.x, p.y); return; }
    let id = null;
    if (mode === 'text') id = S.doc.addText(p.x, p.y);
    else if (mode === 'barcode') id = S.doc.addBarcode(p.x, p.y);
    else if (mode === 'line' || mode === 'rect' || mode === 'ellipse') id = S.doc.addShape(mode, p.x, p.y);
    setMode('select');
    if (id != null) {
      const el = S.doc.objById(id);
      // 在标签内部点击新建：沿用旧行为自动收进标签边界；在四周工作区点击：允许放在标签外（X/Y 可为负或超出底部）
      const size = S.doc.labelSize();
      if (el && p.x >= 0 && p.y >= 0 && p.x <= size.w && p.y <= size.h) clampBoxIntoLabel(el);
      S.selected = [String(id)];
      commit();
      if (S.settings.autoProps) openPropsDialog();
    }
  }
  function insertPictureAt(cx, cy) {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/png,image/jpeg,image/gif,image/webp,image/bmp';
    inp.onchange = () => {
      const f = inp.files && inp.files[0];
      if (!f) { setMode('select'); return; }
      const fr = new FileReader();
      fr.onload = () => {
        const img = new Image();
        img.onload = () => {
          const size = S.doc.labelSize();
          let w = img.naturalWidth || 1, h = img.naturalHeight || 1;
          const maxW = Math.max(200, size.w * 0.4), maxH = Math.max(200, size.h * 0.4);
          const sc = Math.min(maxW / w, maxH / h);
          const rw = Math.max(100, Math.round(w * sc)), rh = Math.max(100, Math.round(h * sc));
          const mx = cx != null ? cx : size.w / 2, my = cy != null ? cy : size.h / 2;
          const left = Math.round(mx - rw / 2), top = Math.round(my - rh / 2);
          const id = S.doc.addPicture(fr.result, left, top, left + rw, top + rh);
          LabelRender.loadImages(S.doc).then(() => {
            setMode('select');
            S.selected = [String(id)];
            commit();
            toast('已插入图片对象');
          });
        };
        img.onerror = () => { setMode('select'); toast('无法读取该图片文件', true); };
        img.src = fr.result;
      };
      fr.onerror = () => { setMode('select'); toast('读取图片文件失败', true); };
      fr.readAsDataURL(f);
    };
    inp.click();
  }

  cv.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || modalOpen) return;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    e.preventDefault();
    const p = eventToLabel(e);
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    if (S.mode !== 'select') { placeAt(p); return; }
    const h = handleAt(p.x, p.y);
    if (h) {
      const el = S.doc.objById(S.selected[0]);
      S.drag = { type: 'resize', handle: h, id: S.selected[0], orig: LabelRender.boxOf(el), startX: p.x, startY: p.y, moved: false };
      return;
    }
    const hit = hitTest(p.x, p.y);
    if (hit) {
      const ids = expandGroup(hit);
      if (e.shiftKey) {
        const allIn = ids.every((id) => S.selected.includes(id));
        if (allIn) S.selected = S.selected.filter((id) => !ids.includes(id));
        else ids.forEach((id) => { if (!S.selected.includes(id)) S.selected.push(id); });
        S.drag = null;
        refreshAll();
        return;
      }
      if (!ids.every((id) => S.selected.includes(id))) S.selected = ids.slice();
      const origs = {};
      S.selected.forEach((id) => {
        const el = S.doc.objById(id);
        if (el && el.getAttribute('lock') !== '1') origs[id] = LabelRender.boxOf(el);
      });
      S.drag = { type: 'move', startX: p.x, startY: p.y, origs, moved: false, clicked: hit };
      refreshAll();
      return;
    }
    const additive = e.shiftKey || e.ctrlKey;
    if (!additive) S.selected = [];
    S.marquee = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, additive, base: additive ? S.selected.slice() : [] };
    S.drag = { type: 'marquee' };
    refreshAll();
  });

  function updateCursorStatus(p) {
    $('stCursor').textContent = 'X: ' + (p.x / 100).toFixed(2) + '  Y: ' + (p.y / 100).toFixed(2) + ' mm';
  }
  cv.addEventListener('pointermove', (e) => {
    const p = eventToLabel(e);
    updateCursorStatus(p);
    const d = S.drag;
    if (!d) return;
    if (d.type === 'move') {
      let dx = p.x - d.startX, dy = p.y - d.startY;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      dx = Math.round(dx / 10) * 10; dy = Math.round(dy / 10) * 10;
      if (!dx && !dy && !d.moved) return;
      for (const id in d.origs) {
        const el = S.doc.objById(id);
        if (!el) continue;
        const o = d.origs[id];
        el.setAttribute('left', String(o.left + dx)); el.setAttribute('top', String(o.top + dy));
        el.setAttribute('right', String(o.right + dx)); el.setAttribute('bottom', String(o.bottom + dy));
      }
      d.moved = true;
      scheduleRender(); updateStatus();
    } else if (d.type === 'resize') {
      const dx = Math.round((p.x - d.startX) / 10) * 10, dy = Math.round((p.y - d.startY) / 10) * 10;
      const el = S.doc.objById(d.id);
      if (!el) return;
      const nb = applyResize(d.orig, d.handle, dx, dy);
      if (nb.left === d.orig.left && nb.top === d.orig.top && nb.right === d.orig.right && nb.bottom === d.orig.bottom && !d.moved) return;
      el.setAttribute('left', String(nb.left)); el.setAttribute('top', String(nb.top));
      el.setAttribute('right', String(nb.right)); el.setAttribute('bottom', String(nb.bottom));
      d.moved = true;
      scheduleRender(); updateStatus();
    } else if (d.type === 'marquee') {
      S.marquee.x1 = p.x; S.marquee.y1 = p.y;
      scheduleRender();
    }
  });

  function endPointer(e) {
    const d = S.drag;
    S.drag = null;
    if (!d) return;
    try { cv.releasePointerCapture(e.pointerId); } catch (_) {}
    if (d.type === 'move') {
      if (d.moved) commit();
      else if (d.clicked && S.selected.length > 1) { S.selected = expandGroup(d.clicked); refreshAll(); }
    } else if (d.type === 'resize') {
      if (d.moved) commit();
    } else if (d.type === 'marquee') {
      const m = S.marquee;
      S.marquee = null;
      const picked = [];
      if (m) {
        const x1 = Math.min(m.x0, m.x1), x2 = Math.max(m.x0, m.x1), y1 = Math.min(m.y0, m.y1), y2 = Math.max(m.y0, m.y1);
        if (x2 - x1 > 6 || y2 - y1 > 6) {
          S.doc.objects().forEach((o) => {
            if (o.el.getAttribute('lock') === '1') return;
            if (S.settings.skipNoPrintSelect && o.el.getAttribute('noprint') === '1') return;
            const b = objVisualBox(o.el);
            if (b.right >= x1 && b.left <= x2 && b.bottom >= y1 && b.top <= y2) picked.push(o.id);
          });
        }
      }
      if (m && m.additive) picked.forEach((id) => { if (!S.selected.includes(id)) S.selected.push(id); });
      else S.selected = picked;
      refreshAll();
    }
  }
  cv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (modalOpen) return;
    if (S.mode !== 'select') setMode('select');
    const p = eventToLabel(e);
    const hit = hitTest(p.x, p.y);
    if (hit) {
      const grp = expandGroup(hit);
      if (!S.selected.some((id) => grp.includes(id))) S.selected = grp;
      refreshAll();
    } else if (S.selected.length) {
      S.selected = [];
      refreshAll();
    }
    openContextMenu(e.clientX, e.clientY, !!hit);
  });
  cv.addEventListener('pointerup', endPointer);
  cv.addEventListener('pointercancel', (e) => {
    const d = S.drag;
    endPointer(e);
    if (d && d.moved) commit();
  });
  cv.addEventListener('pointerleave', () => { $('stCursor').textContent = 'X: —  Y: — mm'; });
  cv.addEventListener('dblclick', (e) => {
    if (S.mode !== 'select' || modalOpen) return;
    const p = eventToLabel(e);
    const hit = hitTest(p.x, p.y);
    if (hit) {
      S.selected = expandGroup(hit).slice(0, 1);
      refreshAll();
      handleCommand('edit.props');
    } else {
      handleCommand('file.labelFormat');
    }
  });

  // 滚轮：Ctrl + 滚轮 = 缩放
  $('canvasScroll').addEventListener('wheel', (e) => {
    if (e.ctrlKey) {
      e.preventDefault();
      setZoom(S.zoomPct + (e.deltaY < 0 ? 10 : -10));
    }
  }, { passive: false });
  $('canvasScroll').addEventListener('scroll', syncRulers);
  window.addEventListener('resize', () => { syncRulers(); });

  // ============================================================
  // 6. 缩放 / 视图
  // ============================================================
  function setZoom(pct) {
    const sc = $('canvasScroll');
    const cvRect = cv.getBoundingClientRect(), scRect = sc.getBoundingClientRect();
    const fx = (scRect.left + sc.clientWidth / 2 - cvRect.left) / Math.max(1, cvRect.width);
    const fy = (scRect.top + sc.clientHeight / 2 - cvRect.top) / Math.max(1, cvRect.height);
    S.zoomPct = clamp(Math.round(pct), 25, 400);
    render();
    const r2 = cv.getBoundingClientRect();
    sc.scrollLeft += (r2.left + fx * r2.width) - (scRect.left + sc.clientWidth / 2);
    sc.scrollTop += (r2.top + fy * r2.height) - (scRect.top + sc.clientHeight / 2);
    syncRulers();
  }
  function updateZoomUI() {
    $('tbZoom').textContent = S.zoomPct + '%';
    $('zoomLabel').textContent = S.zoomPct + '%';
    const zr = $('zoomRange');
    if (document.activeElement !== zr) zr.value = String(clamp(S.zoomPct, 25, 400));
  }
  function fitView() {
    const sc = $('canvasScroll');
    const si = sheetDims();
    const padMm = WORK_PAD * 2 / 100;
    const dispW = ((S.viewRotate === 90 || S.viewRotate === 270) ? si.h : si.w) / 100 + padMm;
    const dispH = ((S.viewRotate === 90 || S.viewRotate === 270) ? si.w : si.h) / 100 + padMm;
    const availW = Math.max(120, sc.clientWidth - 70), availH = Math.max(120, sc.clientHeight - 70);
    const zW = availW / (dispW * 8) * 100, zH = availH / (dispH * 8) * 100;
    S.zoomPct = clamp(Math.floor(Math.min(zW, zH)), 25, 400);
    render();
    sc.scrollLeft = 0; sc.scrollTop = 0;
    syncRulers();
  }
  function fitWidth() {
    const sc = $('canvasScroll'); const si = sheetDims();
    const padMm = WORK_PAD * 2 / 100;
    const dispW = ((S.viewRotate === 90 || S.viewRotate === 270) ? si.h : si.w) / 100 + padMm;
    S.zoomPct = clamp(Math.floor((sc.clientWidth - 70) / (dispW * 8) * 100), 25, 400);
    render(); sc.scrollLeft = 0; syncRulers();
  }
  function fitHeight() {
    const sc = $('canvasScroll'); const si = sheetDims();
    const padMm = WORK_PAD * 2 / 100;
    const dispH = ((S.viewRotate === 90 || S.viewRotate === 270) ? si.w : si.h) / 100 + padMm;
    S.zoomPct = clamp(Math.floor((sc.clientHeight - 70) / (dispH * 8) * 100), 25, 400);
    render(); sc.scrollTop = 0; syncRulers();
  }
  function setViewRotate(deg) {
    S.viewRotate = ((deg % 360) + 360) % 360;
    S.doc.setPage({ viewrotate: S.viewRotate });
    render();
    updateStatus();
    toast('标签视图旋转：' + S.viewRotate + '°');
  }

  // ============================================================
  // 7. 选择辅助 & 编辑操作
  // ============================================================
  function selObjs() {
    // 按选取顺序返回（第一个选取的对象即“参考对象”，与签赋 LabelShop 对齐栏一致）
    const map = new Map();
    S.doc.objects().forEach((o) => map.set(o.id, o));
    return S.selected.map((id) => map.get(id)).filter(Boolean);
  }
  function selEditableObjs() { return selObjs().filter((o) => o.el.getAttribute('lock') !== '1'); }
  function moveEl(el, dx, dy) {
    dx = Math.round(dx || 0); dy = Math.round(dy || 0);
    if (!dx && !dy) return;
    const l = parseFloat(el.getAttribute('left')) || 0, t = parseFloat(el.getAttribute('top')) || 0;
    const r = parseFloat(el.getAttribute('right')) || 0, b = parseFloat(el.getAttribute('bottom')) || 0;
    el.setAttribute('left', String(l + dx)); el.setAttribute('top', String(t + dy));
    el.setAttribute('right', String(r + dx)); el.setAttribute('bottom', String(b + dy));
  }
  function unionBox(boxes) {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    boxes.forEach((x) => { l = Math.min(l, x.left); t = Math.min(t, x.top); r = Math.max(r, x.right); b = Math.max(b, x.bottom); });
    return { left: l, top: t, right: r, bottom: b, w: r - l, h: b - t };
  }
  function validateBarcodes() {
    const objs = S.doc.objects();
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      if (o.type !== 'drawbarcode') continue;
      const bar = o.el.getElementsByTagName('barcode')[0];
      if (!bar) continue;
      const vid = S.doc.varIdOfObj(o.id);
      let text = vid != null ? S.doc.varText(vid) : '';
      text = String(text || '').replace(/[\r\n]+/g, '');
      if (attr(bar, 'templet', '0') === '1' && attr(bar, 'templtestr', '')) text = LabelBarcode.formatTemplate(attr(bar, 'templtestr', ''), text);
      if (!text.length) throw new Error('条码 #' + o.id + ' 内容为空');
      let qrecc = attr(bar, 'qrecc', '');
      if (!qrecc) {
        const opt2 = o.el.getElementsByTagName('baroption2')[0];
        const qn = opt2 ? parseInt(attr(opt2, 'qrecc', '1'), 10) : 1;
        qrecc = ['L', 'M', 'Q', 'H'][isNaN(qn) ? 1 : clamp(qn, 0, 3)];
      }
      try {
        LabelBarcode.encode(text, { btype: attr(bar, 'btype', '2'), radio: parseFloat(attr(bar, 'radio', '300')) || 300, qrecc });
      } catch (err) {
        throw new Error('条码 #' + o.id + '：' + (err.message || String(err)));
      }
    }
  }
  function restoreFromXml(xml) {
    S.doc = LabelLSDX.parse(xml, S.docName);
    S.selected = S.selected.filter((id) => S.doc.objById(id));
    S.lastSnap = { xml: S.doc.serialize(), sel: S.selected.slice() };
    refreshAll();
  }

  function cmdDelete() {
    const objs = selObjs();
    if (!objs.length) return toast('未选中对象', true);
    const unlocked = objs.filter((o) => o.el.getAttribute('lock') !== '1');
    const lockedCount = objs.length - unlocked.length;
    unlocked.forEach((o) => S.doc.removeObj(o.id));
    S.selected = objs.filter((o) => o.el.getAttribute('lock') === '1').map((o) => o.id);
    commit();
    if (lockedCount) toast('已删除 ' + unlocked.length + ' 个对象；' + lockedCount + ' 个已锁定对象未删除（Ctrl+L 解锁）', true);
  }
  function cmdCut() {
    const objs = selEditableObjs();
    if (!objs.length) return toast('未选中可剪切的对象（已锁定对象请先解锁）', true);
    S.clipboard = objs.map((o) => S.doc.exportObj(o.id)).filter(Boolean);
    objs.forEach((o) => S.doc.removeObj(o.id));
    S.selected = [];
    commit();
    toast('已剪切 ' + S.clipboard.length + ' 个对象');
  }
  function cmdCopy() {
    const objs = selObjs();
    if (!objs.length) return toast('未选中对象', true);
    S.clipboard = objs.map((o) => S.doc.exportObj(o.id)).filter(Boolean);
    toast('已复制 ' + S.clipboard.length + ' 个对象（Ctrl+V 粘贴）');
  }
  function clipToLabel(lx, ly) {
    const size = S.doc.labelSize();
    return { x: lx >= 0 && lx <= size.w - 100, y: ly >= 0 && ly <= size.h - 100 };
  }
  function cmdPaste() {
    if (!S.clipboard.length) return toast('剪贴板为空', true);
    const newIds = [];
    S.clipboard.forEach((spec) => {
      const id = S.doc.pasteObj(spec);
      const el = S.doc.objById(id);
      if (el) {
        moveEl(el, 100, 100);
        el.removeAttribute('grp');
        // 若粘贴后超出标签范围，则回退到原位
        const b = LabelRender.boxOf(el), size = S.doc.labelSize();
        if (b.left < 0 || b.top < 0 || b.right > size.w || b.bottom > size.h) {
          const bb = LabelRender.boxOf(el);
          // 多偏移后仍越界则贴回左上角
          if (bb.left > size.w - 100 || bb.top > size.h - 100) moveEl(el, -(bb.left + bb.right - size.w >= 0 ? bb.left : 0) || 0, 0);
        }
      }
      newIds.push(String(id));
    });
    S.selected = newIds;
    commit();
    toast('已粘贴 ' + newIds.length + ' 个对象');
  }
  function cmdDuplicate() {
    const objs = selObjs();
    if (!objs.length) return toast('未选中对象', true);
    const specs = objs.map((o) => S.doc.exportObj(o.id)).filter(Boolean);
    const newIds = [];
    specs.forEach((spec) => {
      const id = S.doc.pasteObj(spec);
      const el = S.doc.objById(id);
      if (el) { moveEl(el, 100, 100); el.removeAttribute('grp'); }
      newIds.push(String(id));
    });
    S.selected = newIds;
    commit();
    toast('已复制所选对象（Ctrl+D）');
  }
  function cmdSelectAll() {
    const ids = S.doc.objects().filter((o) => !(S.settings.skipNoPrintSelect && o.el.getAttribute('noprint') === '1')).map((o) => o.id);
    if (!ids.length) return toast('当前标签没有对象');
    S.selected = ids;
    refreshAll();
  }
  function nudgeSelected(dx, dy) {
    const objs = selEditableObjs();
    if (!objs.length) return;
    objs.forEach((o) => moveEl(o.el, dx, dy));
    commit();
  }
  function cycleSelection(dir) {
    const objs = S.doc.objects().filter((o) => !(S.settings.skipNoPrintSelect && o.el.getAttribute('noprint') === '1'));
    if (!objs.length) return;
    let idx = -1;
    for (let i = 0; i < objs.length; i++) if (S.selected.includes(objs[i].id)) { idx = i; break; }
    const next = ((idx < 0 ? (dir > 0 ? 0 : objs.length - 1) : idx + dir) % objs.length + objs.length) % objs.length;
    S.selected = [objs[next].id];
    refreshAll();
  }
  function groupSel() {
    const objs = selObjs();
    if (objs.length < 2) return toast('请至少选择两个对象再组合', true);
    const gid = 'g' + String(Date.now()).slice(-7);
    objs.forEach((o) => o.el.setAttribute('grp', gid));
    commit();
    toast('已组合（点击任一成员即选中整组）');
  }
  function ungroupSel() {
    const objs = selObjs();
    let n = 0;
    const seen = new Set();
    const targets = [];
    objs.forEach((o) => {
      const g = o.el.getAttribute('grp');
      if (g) {
        S.doc.objects().forEach((x) => { if (x.el.getAttribute('grp') === g && !seen.has(x.id)) { seen.add(x.id); targets.push(x.el); } });
      }
    });
    targets.forEach((el) => { el.removeAttribute('grp'); n++; });
    if (!n) return toast('所选对象未组合');
    commit();
    toast('已取消组合');
  }
  function lockSel() {
    const objs = selObjs();
    if (!objs.length) return toast('请先选择对象', true);
    const allLocked = objs.every((o) => o.el.getAttribute('lock') === '1');
    objs.forEach((o) => o.el.setAttribute('lock', allLocked ? '0' : '1'));
    commit();
    toast(allLocked ? '已解锁所选对象' : '已锁定所选对象（不可拖动/缩放/删除）');
  }

  // ---------- 对齐 / 居中 / 靠边 / 尺寸 / 间距 / 旋转 / 层次 ----------
  function alignSel(kind) {
    const objs = selObjs();
    if (objs.length < 2) return toast('对齐至少需要选择两个对象', true);
    // 对标签赋 LabelShop：以第一个选取的对象为参考对象（蓝色实心句柄），其余对象对齐到它
    const ref = objVisualBox(objs[0].el);
    objs.slice(1).forEach((o) => {
      if (o.el.getAttribute('lock') === '1') return;
      const el = o.el;
      const b = objVisualBox(el);
      let dx = 0, dy = 0;
      if (kind === 'left') dx = ref.left - b.left;
      else if (kind === 'right') dx = ref.right - b.right;
      else if (kind === 'top') dy = ref.top - b.top;
      else if (kind === 'bottom') dy = ref.bottom - b.bottom;
      else if (kind === 'middleY') dy = (ref.top + ref.bottom) / 2 - (b.top + b.bottom) / 2;
      else if (kind === 'centerX') dx = (ref.left + ref.right) / 2 - (b.left + b.right) / 2;
      moveEl(el, dx, dy);
    });
    commit();
    toast('已对齐到参考对象');
  }
  function centerSel(kind) {
    const objs = selEditableObjs();
    if (!objs.length) return toast(S.selected.length ? '所选对象已锁定' : '请先选择对象', true);
    const els = objs.map((o) => o.el);
    // 用视觉外框（含旋转）计算，选区作为整体相对“打印纸张（整页）”定位：
    // 对象坐标以单个标签左上角为原点，纸张原点在 (pageLeft, pageTop)，
    // 所以纸张在对象坐标中的范围是 x: -pageLeft .. si.w-pageLeft，y: -pageTop .. si.h-pageTop。
    // 居中 = 放到纸张中间；顶部/左侧/右侧/底部 = 贴纸张四边（不是单个标签单元格的边）。
    const u = unionBox(els.map((el) => objVisualBox(el)));
    const si = sheetDims();
    const pi = S.doc.paperInfo ? S.doc.paperInfo() : null;
    // 优先使用 <paper width/height> 的实际打印纸张尺寸；缺失时才回退到拼版推算尺寸。
    // 注意：个别 .lsdx 的 page 右边空会让拼版推算宽度略大于纸张（如纸张 50mm、标签 50mm、右边空 1mm），
    // 对齐/居中必须以纸张实际长宽为准，不能被多余边空带偏。
    const paperW = (pi && pi.width > 0) ? pi.width : si.w;
    const paperH = (pi && pi.height > 0) ? pi.height : si.h;
    const ox = si.pageLeft, oy = si.pageTop;
    let dx = 0, dy = 0;
    if (kind === 'centerH') dx = Math.round(paperW / 2 - ox - (u.left + u.right) / 2);
    else if (kind === 'centerV') dy = Math.round(paperH / 2 - oy - (u.top + u.bottom) / 2);
    else if (kind === 'dockTop') dy = Math.round(-oy - u.top);
    else if (kind === 'dockBottom') dy = Math.round(paperH - oy - u.bottom);
    else if (kind === 'dockLeft') dx = Math.round(-ox - u.left);
    else if (kind === 'dockRight') dx = Math.round(paperW - ox - u.right);
    els.forEach((el) => moveEl(el, dx, dy));
    commit();
    const names = { centerH: '已水平居中到纸张', centerV: '已垂直居中到纸张', dockTop: '已对齐纸张顶部', dockBottom: '已对齐纸张底部', dockLeft: '已对齐纸张左侧', dockRight: '已对齐纸张右侧' };
    toast(names[kind] || '已调整位置');
  }
  function sameSizeSel(kind) {
    const objs = selObjs();
    if (objs.length < 2) return toast('请至少选择两个对象', true);
    const ab = LabelRender.boxOf(objs[0].el);
    objs.slice(1).forEach((o) => {
      const el = o.el;
      if (el.getAttribute('lock') === '1') return;
      const b = LabelRender.boxOf(el);
      if (kind === 'w' || kind === 'both') el.setAttribute('right', String(Math.round(b.left + ab.w)));
      if (kind === 'h' || kind === 'both') el.setAttribute('bottom', String(Math.round(b.top + ab.h)));
    });
    commit();
    toast('已统一尺寸');
  }
  function spaceSel(kind) {
    const objs = selEditableObjs();
    if (objs.length < 3) return toast('均匀分布至少需要 3 个未锁定对象', true);
    const horiz = kind === 'h';
    const items = objs.map((o) => ({ el: o.el, b: LabelRender.boxOf(o.el) }));
    items.sort((a, b) => horiz ? (a.b.left - b.b.left) : (a.b.top - b.b.top));
    const first = items[0].b, last = items[items.length - 1].b;
    const total = horiz ? (last.right - first.left) : (last.bottom - first.top);
    const sum = items.reduce((s, it) => s + (horiz ? it.b.w : it.b.h), 0);
    const gap = (total - sum) / (items.length - 1);
    let pos = horiz ? first.left : first.top;
    items.forEach((it, idx) => {
      if (idx > 0) {
        const cur = horiz ? it.b.left : it.b.top;
        const delta = Math.round(pos - cur);
        if (horiz) moveEl(it.el, delta, 0); else moveEl(it.el, 0, delta);
      }
      pos += (horiz ? it.b.w : it.b.h) + gap;
    });
    commit();
    toast(horiz ? '已水平均匀分布' : '已垂直均匀分布');
  }
  function rotateSel(delta) {
    const objs = selObjs();
    if (!objs.length) return toast('请先选择对象', true);
    objs.forEach((o) => {
      if (o.el.getAttribute('lock') === '1') return;
      const cur = LabelRender.parseRotation(o.el) || 0;
      const nr = ((cur + delta) % 360 + 360) % 360;
      o.el.setAttribute('rotation', nr ? String(nr) : 'none');
    });
    commit();
    toast('已旋转 ' + (delta > 0 ? '+' : '') + delta + '°');
  }
  function zOrderSel(kind) {
    const lo = S.doc.el('labelobjects');
    if (!lo) return;
    const els = selObjs().map((o) => o.el);
    if (!els.length) return toast('请先选择对象', true);
    if (kind === 'front') els.forEach((el) => lo.appendChild(el));
    else if (kind === 'backmost') for (let i = els.length - 1; i >= 0; i--) lo.insertBefore(els[i], lo.firstChild);
    else if (kind === 'forward') {
      for (let i = els.length - 1; i >= 0; i--) {
        const el = els[i], nx = el.nextElementSibling;
        if (nx && !els.includes(nx)) lo.insertBefore(nx, el);
      }
    } else if (kind === 'backward') {
      for (let i = 0; i < els.length; i++) {
        const el = els[i], pv = el.previousElementSibling;
        if (pv && !els.includes(pv)) lo.insertBefore(el, pv);
      }
    }
    commit();
    toast('已调整层次');
  }

  // ============================================================
  // 8. 模态框基础设施
  // ============================================================
  let modalOpen = false;
  let modalOnClose = null;
  function openModal(opt) {
    modalOpen = true;
    modalOnClose = typeof opt.onClose === 'function' ? opt.onClose : null;
    $('modalTitle').textContent = opt.title || '';
    $('modalBody').innerHTML = opt.bodyHtml || '';
    $('modalBox').style.width = opt.width ? opt.width + 'px' : 'auto';
    const foot = $('modalFoot');
    foot.innerHTML = '';
    (opt.buttons || []).forEach((b) => {
      const btn = document.createElement('button');
      btn.className = 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : '');
      btn.textContent = b.label;
      btn.addEventListener('click', async () => {
        let r;
        try { if (b.onClick) r = await b.onClick(); }
        catch (err) { console.error(err); toast('操作失败：' + (err.message || err), true); return; }
        if (r === false) return;
        if (!b.keepOpen) closeModal();
      });
      foot.appendChild(btn);
    });
    $('modalMask').classList.remove('hidden');
    if (window.LabelI18N) window.LabelI18N.apply($('modalBox'));
    if (opt.onReady) opt.onReady();
  }
  function closeModal() {
    if (!modalOpen) return;
    modalOpen = false;
    const cb = modalOnClose; modalOnClose = null;
    $('modalMask').classList.add('hidden');
    $('modalBody').innerHTML = '';
    $('modalFoot').innerHTML = '';
    if (cb) { try { cb(); } catch (err) { console.error(err); } }
  }
  $('modalClose').addEventListener('click', closeModal);
  $('modalMask').addEventListener('mousedown', (e) => { if (e.target === $('modalMask')) closeModal(); });

  function confirmDialog(title, messageHtml, buttons) {
    return new Promise((resolve) => {
      openModal({
        title,
        bodyHtml: '<div style="max-width:420px;line-height:1.7">' + messageHtml + '</div>',
        buttons: buttons.map((b, i) => ({
          label: b.label, primary: b.primary, danger: b.danger,
          onClick: () => { resolve(i); return true; }
        })),
        // 点右上角 / 遮罩关闭时按“取消”处理，避免调用方一直等待
        onClose: () => { resolve(-1); }
      });
    });
  }

  // ============================================================
  // 9. 剪贴板 / 系统菜单命令分发
  // ============================================================
  const COMMANDS = {};
  COMMANDS['edit.undo'] = undo;
  COMMANDS['edit.redo'] = redo;
  COMMANDS['edit.cut'] = cmdCut;
  COMMANDS['edit.copy'] = cmdCopy;
  COMMANDS['edit.paste'] = cmdPaste;
  COMMANDS['edit.delete'] = cmdDelete;
  COMMANDS['edit.selectAll'] = cmdSelectAll;
  COMMANDS['edit.props'] = () => openPropsDialog();

  COMMANDS['view.zoomIn'] = () => setZoom(S.zoomPct + 10);
  COMMANDS['view.zoomOut'] = () => setZoom(S.zoomPct - 10);
  COMMANDS['view.fit'] = fitView;
  COMMANDS['view.fitWidth'] = fitWidth;
  COMMANDS['view.fitHeight'] = fitHeight;
  COMMANDS['view.toggleBorder'] = () => { S.showBorder = !S.showBorder; render(); toast('圆角外框：' + (S.showBorder ? '显示' : '隐藏')); };
  COMMANDS['view.toggleGrid'] = () => { S.showGrid = !S.showGrid; render(); toast('网格：' + (S.showGrid ? '显示' : '隐藏')); };
  COMMANDS['view.toggleObjInfo'] = () => { S.showObjInfo = !S.showObjInfo; render(); toast('对象附加说明：' + (S.showObjInfo ? '显示' : '隐藏')); };
  COMMANDS['view.toggleRulers'] = () => { S.showRulers = !S.showRulers; render(); syncRulers(); toast('标尺：' + (S.showRulers ? '显示' : '隐藏')); };
  COMMANDS['view.rotate0'] = () => setViewRotate(0);
  COMMANDS['view.rotate90'] = () => setViewRotate(90);
  COMMANDS['view.rotate180'] = () => setViewRotate(180);
  COMMANDS['view.rotate270'] = () => setViewRotate(270);

  COMMANDS['arrange.group'] = groupSel;
  COMMANDS['arrange.ungroup'] = ungroupSel;
  COMMANDS['arrange.lock'] = lockSel;
  COMMANDS['arrange.alignLeft'] = () => alignSel('left');
  COMMANDS['arrange.alignRight'] = () => alignSel('right');
  COMMANDS['arrange.alignTop'] = () => alignSel('top');
  COMMANDS['arrange.alignBottom'] = () => alignSel('bottom');
  COMMANDS['arrange.alignMiddleY'] = () => alignSel('middleY');
  COMMANDS['arrange.alignCenterX'] = () => alignSel('centerX');
  COMMANDS['arrange.centerH'] = () => centerSel('centerH');
  COMMANDS['arrange.centerV'] = () => centerSel('centerV');
  COMMANDS['arrange.dockTop'] = () => centerSel('dockTop');
  COMMANDS['arrange.dockBottom'] = () => centerSel('dockBottom');
  COMMANDS['arrange.dockLeft'] = () => centerSel('dockLeft');
  COMMANDS['arrange.dockRight'] = () => centerSel('dockRight');
  COMMANDS['arrange.sameW'] = () => sameSizeSel('w');
  COMMANDS['arrange.sameH'] = () => sameSizeSel('h');
  COMMANDS['arrange.sameSize'] = () => sameSizeSel('both');
  COMMANDS['arrange.spaceH'] = () => spaceSel('h');
  COMMANDS['arrange.spaceV'] = () => spaceSel('v');
  COMMANDS['arrange.rotLeft'] = () => rotateSel(-90);
  COMMANDS['arrange.rot180'] = () => rotateSel(180);
  COMMANDS['arrange.rotRight'] = () => rotateSel(90);
  COMMANDS['arrange.front'] = () => zOrderSel('front');
  COMMANDS['arrange.forward'] = () => zOrderSel('forward');
  COMMANDS['arrange.backward'] = () => zOrderSel('backward');
  COMMANDS['arrange.backmost'] = () => zOrderSel('backmost');

  COMMANDS['tools.select'] = () => setMode('select');
  COMMANDS['tools.text'] = () => setMode('text');
  COMMANDS['tools.barcode'] = () => setMode('barcode');
  COMMANDS['tools.line'] = () => setMode('line');
  COMMANDS['tools.rect'] = () => setMode('rect');
  COMMANDS['tools.ellipse'] = () => setMode('ellipse');
  COMMANDS['tools.picture'] = () => setMode('picture');

  COMMANDS['options.theme.blue'] = () => setTheme('blue');
  COMMANDS['options.theme.dark'] = () => setTheme('dark');
  COMMANDS['options.theme.silver'] = () => setTheme('silver');
  COMMANDS['options.theme.teal'] = () => setTheme('teal');
  COMMANDS['options.theme.anime'] = () => setTheme('anime');
  COMMANDS['options.appearance'] = openAppearanceDialog;
  function setTheme(t) {
    if (!THEMES[t]) return;
    S.theme = t;
    document.body.dataset.theme = t;
    try { localStorage.setItem('labeltest.theme', t); } catch (_) {}
    applyAppearance();
    toast('界面样式：' + THEMES[t]);
  }

  COMMANDS['help.help'] = openHelpDialog;
  COMMANDS['help.about'] = openAboutDialog;

  async function handleCommand(id) {
    if (id === 'app.confirmClose') {
      if (modalOpen) closeModal();
      const ok = await confirmCloseAll();
      if (ok) {
        clearAutosaveNow();
        lt.confirmClose();
      }
      return;
    }
    if (modalOpen) return;
    const fn = COMMANDS[id];
    if (fn) {
      try { await fn(); }
      catch (err) { console.error(err); toast('操作失败：' + (err && err.message || err), true); }
    } else {
      toast('未实现的命令：' + id, true);
    }
  }

  // ============================================================
  // 9.5 批量数据 / 打印前检查 / 打印校准（v3.7.0）
  // ============================================================
  function ensureBatch() {
    if (!S.batch || typeof S.batch !== 'object') S.batch = window.LabelBatch ? window.LabelBatch.defaultBatch() : { fileName: '', headers: [], rows: [], mapping: {}, serialStart: 1, serialStep: 1, serialPad: 4, copiesCol: '', copiesPerRow: 1, previewRow: 0 };
    else if (window.LabelBatch) S.batch = window.LabelBatch.normalizeBatch(S.batch);
    return S.batch;
  }
  function objTypeName(type) {
    return ({ drawtext: '文字', drawbarcode: '条码', drawline: '直线', drawrect: '矩形', drawellipse: '椭圆', drawpicture: '图片' })[type] || '对象';
  }
  function batchDocVars(doc) {
    doc = doc || S.doc;
    const link = doc.linkMap();
    const byVar = {};
    doc.objects().forEach((o) => {
      const vid = link[String(o.id)];
      if (vid != null) { if (!byVar[vid]) byVar[vid] = []; byVar[vid].push(o); }
    });
    return doc.varEls().map((v) => {
      const id = String(v.getAttribute('id'));
      const objs = byVar[id] || [];
      let name = String(v.getAttribute('name') || '').trim();
      if (!name && objs.length) {
        const o = objs[0];
        name = String(o.el.getAttribute('name') || '').trim() || (objTypeName(o.type) + ' #' + o.id);
      }
      if (!name) name = '变量 #' + id;
      return { id: id, name: name, linked: objs.length > 0, objects: objs.map((o) => o.id), type: objs.length ? objs[0].type : '' };
    });
  }
  function batchVarLabel(doc, vid) {
    const vs = batchDocVars(doc);
    for (let i = 0; i < vs.length; i++) if (String(vs[i].id) === String(vid)) {
      const v = vs[i];
      return '变量 #' + v.id + (v.linked ? ' · ' + objTypeName(v.type) + ' #' + v.objects[0] : '') + ' · ' + v.name;
    }
    return '变量 #' + vid;
  }
  function batchColumns() {
    const b = ensureBatch();
    const out = b.headers.map((h) => ({ key: h, label: h, virtual: false }));
    window.LabelBatch.VIRTUAL_FIELDS.forEach((f) => out.push({ key: f.key, label: f.label + '（虚拟列）', virtual: true }));
    return out;
  }
  function sidecarPathOf(p) {
    return String(p || '').replace(/\.(lsdx|xml)$/i, '') + '.lsdx.data.json';
  }
  async function loadBatchSidecarForState(p, st) {
    if (!p || !st || !window.LabelBatch) return;
    let res = null;
    try { res = await lt.readFile(sidecarPathOf(p)); } catch (_) { res = null; }
    if (!res || !res.ok) return;
    try {
      const bind = JSON.parse(res.data);
      if (!bind || typeof bind !== 'object') return;
      if ((!st.batch || !st.batch.headers || !st.batch.headers.length) && Array.isArray(bind.headers)) {
        st.batch = window.LabelBatch.normalizeBatch(st.batch || {});
        st.batch.headers = bind.headers.map(String);
        st.batch.fileName = String(bind.dataFile || '');
      }
      st.batch = window.LabelBatch.applyBinding(st.batch, bind);
      st.batchSidecarLoaded = true;
    } catch (err) { console.warn('批量数据映射文件解析失败', err); }
  }
  function batchDecodeBase64(b64) {
    const bin = atob(String(b64 || ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  async function importBatchFileDialog() {
    const paths = await lt.openDialog({
      title: '导入批量数据',
      multi: false,
      filters: [
        { name: 'CSV / TSV 数据文件 (*.csv, *.tsv, *.txt)', extensions: ['csv', 'tsv', 'txt'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    });
    if (!paths || !paths.length) return false;
    const p = paths[0];
    let res = null;
    try { res = await lt.readFileBase64(p); } catch (err) { res = { ok: false, error: err && err.message || String(err) }; }
    if (!res || !res.ok) { toast('读取数据文件失败：' + ((res && res.error) || '未知错误'), true); return false; }
    let parsed;
    try {
      const text = window.LabelBatch.decodeBytes(batchDecodeBase64(res.data));
      parsed = window.LabelBatch.parseDelimited(text);
    } catch (err) { toast('CSV 解析失败：' + (err.message || err), true); return false; }
    if (!parsed.headers.length) { toast('数据文件为空或没有表头', true); return false; }
    if (!parsed.rows.length) { toast('数据文件只有表头，没有数据行', true); return false; }
    if (parsed.rows.length > 5000) { toast('数据行过多（当前 ' + parsed.rows.length + ' 行，上限 5000 行）', true); return false; }
    const old = ensureBatch();
    const headersChanged = old.headers.length !== parsed.headers.length || old.headers.some((h, i) => h !== parsed.headers[i]);
    const next = window.LabelBatch.defaultBatch();
    next.fileName = baseName(p);
    next.headers = parsed.headers;
    next.rows = parsed.rows;
    next.serialStart = old.serialStart; next.serialStep = old.serialStep; next.serialPad = old.serialPad;
    next.copiesPerRow = old.copiesPerRow; next.copiesCol = headersChanged ? '' : old.copiesCol;
    next.mapping = headersChanged ? {} : Object.assign({}, old.mapping || {});
    next.previewRow = 0;
    S.batch = window.LabelBatch.normalizeBatch(next);
    toast('已导入 ' + parsed.headers.length + ' 列 / ' + parsed.rows.length + ' 行：' + baseName(p));
    return true;
  }
  async function saveBatchSidecar() {
    const b = ensureBatch();
    if (!S.path) { toast('请先保存模板文件，再保存数据映射', true); return false; }
    const hasMap = Object.keys(b.mapping || {}).some((k) => !!b.mapping[k]);
    if (!hasMap) { toast('尚未映射任何字段，没有可保存的映射', true); return false; }
    if (!window.LabelBatch) return false;
    const binding = window.LabelBatch.exportBinding(b, S.doc);
    const p = sidecarPathOf(S.path);
    const res = await lt.writeFile(p, JSON.stringify(binding, null, 2));
    if (!res || !res.ok) { toast('保存映射失败：' + ((res && res.error) || '未知错误'), true); return false; }
    toast('数据映射已保存：' + p);
    return true;
  }
  function collectDocIssues(doc, opts) {
    opts = opts || {};
    const geometry = opts.geometry !== false;
    const values = opts.values !== false;
    const errors = [], warnings = [];
    doc = doc || S.doc;
    const size = doc.labelSize ? doc.labelSize() : { w: 0, h: 0 };
    const printMode = !S.settings.outputNoPrint;
    if (geometry && (!size || !(size.w > 0) || !(size.h > 0))) {
      errors.push({ level: 'error', text: '标签尺寸无效' });
      return { errors: errors, warnings: warnings };
    }
    const objs = doc.objects();
    objs.forEach((o) => {
      const noprint = o.el.getAttribute('noprint') === '1';
      if (geometry && (!noprint || printMode)) {
        const b = LabelRender.boxOf(o.el);
        const rot = LabelRender.parseRotation(o.el) || 0;
        let l = b.left, t = b.top, r = b.right, bt = b.bottom;
        if (rot) {
          const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
          const rad = rot * Math.PI / 180, ac = Math.abs(Math.cos(rad)), as = Math.abs(Math.sin(rad));
          const rw = b.w * ac + b.h * as, rh = b.w * as + b.h * ac;
          l = cx - rw / 2; r = cx + rw / 2; t = cy - rh / 2; bt = cy + rh / 2;
        }
        const eps = 1;
        if (l < -eps || t < -eps || r > size.w + eps || bt > size.h + eps) {
          const where = [];
          if (l < -eps) where.push('左');
          if (t < -eps) where.push('上');
          if (r > size.w + eps) where.push('右');
          if (bt > size.h + eps) where.push('下');
          warnings.push({ level: 'warning', code: 'bounds', text: '对象 #' + o.id + ' 超出标签范围（' + where.join('/') + '），标签 ' + (size.w / 100).toFixed(1) + ' × ' + (size.h / 100).toFixed(1) + ' mm' });
        }
      }
      if (!values) return;
      const vid = doc.varIdOfObj(o.id);
      if (vid == null) return;
      const rawText = String(doc.varText(vid) || '');
      if (o.type === 'drawtext') {
        if (!rawText.trim()) warnings.push({ level: 'warning', code: 'empty-text', text: '对象 #' + o.id + ' 文字内容为空（变量 #' + vid + '）' });
      } else if (o.type === 'drawbarcode') {
        const bar = o.el.getElementsByTagName('barcode')[0];
        if (!bar) return;
        let text = rawText.replace(/[\r\n]+/g, '');
        if (attr(bar, 'templet', '0') === '1' && attr(bar, 'templtestr', '')) text = LabelBarcode.formatTemplate(attr(bar, 'templtestr', ''), text);
        if (!text.length) { errors.push({ level: 'error', code: 'empty-barcode', text: '条码 #' + o.id + ' 内容为空（变量 #' + vid + '）' }); return; }
        let qrecc = attr(bar, 'qrecc', '');
        if (!qrecc) {
          const opt2 = o.el.getElementsByTagName('baroption2')[0];
          const qn = opt2 ? parseInt(attr(opt2, 'qrecc', '1'), 10) : 1;
          qrecc = ['L', 'M', 'Q', 'H'][isNaN(qn) ? 1 : clamp(qn, 0, 3)];
        }
        try {
          LabelBarcode.encode(text, { btype: attr(bar, 'btype', '2'), radio: parseFloat(attr(bar, 'radio', '300')) || 300, qrecc });
        } catch (err) {
          errors.push({ level: 'error', code: 'bad-barcode', text: '条码 #' + o.id + '：' + (err.message || String(err)) });
        }
      }
    });
    return { errors: errors, warnings: warnings };
  }
  function collectBatchIssues(doc, batch) {
    const errors = [], warnings = [];
    doc = doc || S.doc;
    const b = window.LabelBatch ? window.LabelBatch.normalizeBatch(batch) : batch;
    if (!b || !b.rows || !b.rows.length) {
      errors.push({ level: 'error', code: 'no-data', text: '尚未导入批量数据' });
      return { errors: errors, warnings: warnings };
    }
    const vars = batchDocVars(doc);
    const linkedVars = vars.filter((v) => v.linked);
    const mappedKeys = Object.keys(b.mapping || {}).filter((vid) => !!b.mapping[vid]).map((vid) => b.mapping[vid]);
    if (!mappedKeys.length) errors.push({ level: 'error', code: 'no-map', text: '尚未映射任何字段' });
    linkedVars.forEach((v) => {
      if (!b.mapping || !b.mapping[v.id]) errors.push({ level: 'error', code: 'unmapped', text: '变量 #' + v.id + '（对象 #' + v.objects[0] + '）尚未映射数据列' });
    });
    linkedVars.forEach((v) => {
      const key = b.mapping ? b.mapping[v.id] : '';
      if (!key) return;
      if (!window.LabelBatch.VIRTUAL_FIELDS.some((f) => f.key === key) && b.headers.indexOf(key) < 0) {
        errors.push({ level: 'error', code: 'missing-col', text: '数据列 “' + key + '” 不存在' });
      }
    });
    if (b.copiesCol && b.headers.indexOf(b.copiesCol) < 0) {
      errors.push({ level: 'error', code: 'missing-copies-col', text: '份数列 “' + b.copiesCol + '” 不存在' });
    }
    // 对象越界与标签尺寸：与数据行无关，只检查一次
    const geo = collectDocIssues(doc, { geometry: true, values: false });
    geo.errors.forEach((it) => errors.push(it));
    geo.warnings.forEach((it) => warnings.push(it));
    const templateXml = doc.serialize();
    const showBorder = S.showBorder;
    for (let i = 0; i < b.rows.length; i++) {
      if (errors.length >= 80) break;
      if (b.copiesCol) {
        const n = window.LabelBatch.rowCopies(b, i);
        if (n == null) errors.push({ level: 'error', code: 'bad-copies', row: i, text: '份数 “' + window.LabelBatch.sourceValue(b, i, b.copiesCol, window.LabelBatch.formatDate()) + '” 不是 1–999 的整数' });
      }
      let rowDoc = null;
      try {
        rowDoc = LabelLSDX.parse(templateXml, S.docName);
        window.LabelBatch.applyRow(rowDoc, b, i, window.LabelBatch.formatDate());
      } catch (err) {
        errors.push({ level: 'error', code: 'row-parse', row: i, text: '生成数据行失败：' + (err.message || err) });
        continue;
      }
      const chk = collectDocIssues(rowDoc, { geometry: false, values: true });
      chk.errors.forEach((it) => { if (errors.length < 80) { it.row = i; errors.push(it); } });
      chk.warnings.forEach((it) => { if (warnings.length < 80) { it.row = i; warnings.push(it); } });
    }
    if (errors.length >= 80) errors.push({ level: 'error', code: 'too-many', text: '问题过多，仅显示前 80 条，请先修正后重新检查' });
    if (warnings.length >= 80) warnings.push({ level: 'warning', code: 'too-many', text: '问题过多，仅显示前 80 条' });
    return { errors: errors, warnings: warnings };
  }
  function formatIssue(it) {
    const text = tr(it && it.text || '');
    if (it && it.row != null) return (currentLang() === 'en' ? ('Row ' + (it.row + 1) + ': ') : ('第 ' + (it.row + 1) + ' 行：')) + text;
    return text;
  }
  function issueListHtml(list) {
    return '<ul class="check-list">' + (list || []).map((it) => '<li>' + esc(formatIssue(it)) + '</li>').join('') + '</ul>';
  }
  function openCheckDialog(opt) {
    opt = opt || {};
    const errors = opt.errors || [], warnings = opt.warnings || [];
    if (!errors.length && !warnings.length && typeof opt.onContinue === 'function') { opt.onContinue(); return; }
    let body = '<div class="check-summary ' + (errors.length ? 'has-error' : (warnings.length ? 'has-warn' : 'ok')) + '">'
      + (errors.length || warnings.length
        ? '发现 ' + errors.length + ' 个错误，' + warnings.length + ' 个警告'
        : '检查通过，未发现问题') + '</div>';
    if (errors.length) body += '<div class="check-h">错误（必须先修复）</div>' + issueListHtml(errors);
    if (warnings.length) body += '<div class="check-h">警告（可继续）</div>' + issueListHtml(warnings);
    if (opt.note) body += '<div class="dlg-tip">' + esc(opt.note) + '</div>';
    const buttons = [];
    if (errors.length) {
      buttons.push({ label: '返回修改', primary: true });
    } else if (typeof opt.onContinue === 'function') {
      buttons.push({ label: opt.continueLabel || '仍然继续', primary: true, onClick: async () => {
        closeModal();
        await opt.onContinue();
        return false;
      } });
      buttons.push({ label: '返回修改' });
    } else {
      buttons.push({ label: '关闭', primary: true });
    }
    openModal({ title: opt.title || '打印前检查', bodyHtml: body, width: 640, buttons: buttons });
  }

  async function refreshBatchPreview() {
    const img = $('batchPreviewImg');
    const b = ensureBatch();
    if (!img) return;
    if (!b.rows.length) {
      img.removeAttribute('src');
      img.style.display = 'none';
      return;
    }
    let idx = clamp(parseInt(b.previewRow, 10) || 0, 0, b.rows.length - 1);
    b.previewRow = idx;
    const seq = (batchPreviewSeq = (batchPreviewSeq || 0) + 1);
    try {
      const rowDoc = LabelLSDX.parse(S.doc.serialize(), S.docName);
      window.LabelBatch.applyRow(rowDoc, b, idx, window.LabelBatch.formatDate());
      await LabelRender.loadImages(rowDoc);
      if (seq !== batchPreviewSeq || !img.isConnected) return;
      const c = LabelRender.renderToCanvas(rowDoc, 0.1, { sheet: true, printMode: !S.settings.outputNoPrint, showBorder: S.showBorder });
      img.src = c.toDataURL('image/png');
      img.style.display = 'block';
    } catch (err) {
      if (seq === batchPreviewSeq && img.isConnected) { img.style.display = 'none'; }
      console.warn('批量数据行预览失败', err);
    }
  }
  let batchPreviewSeq = 0;

  function openBatchDataDialog() {
    const b = ensureBatch();
    const vars = batchDocVars(S.doc).filter((v) => v.linked);
    const cols = batchColumns();
    const hasData = b.rows.length > 0;
    const mappingRows = vars.length ? vars.map((v) => {
      const cur = (b.mapping && b.mapping[v.id]) || '';
      const optHtml = ['<option value="">（不映射）</option>'].concat(cols.map((c) => {
        const sel = String(c.key) === String(cur) ? ' selected' : '';
        const noI18n = c.virtual ? '' : ' data-no-i18n';
        return '<option value="' + esc(c.key) + '"' + sel + noI18n + '>' + esc(c.label) + '</option>';
      })).join('');
      return '<tr><td>' + esc(tr('变量')) + ' #' + v.id + ' · ' + esc(tr(objTypeName(v.type))) + ' #' + v.objects[0] + ' · <span data-no-i18n>' + esc(v.name) + '</span></td>'
        + '<td><select class="batch-map-sel" data-vid="' + esc(v.id) + '">' + optHtml + '</select></td></tr>';
    }).join('') : '<tr><td colspan="2" class="dlg-tip">当前模板没有已关联对象的变量。请先添加文字或条码对象。</td></tr>';
    const previewHead = b.headers.map((h) => '<th data-no-i18n>' + esc(h) + '</th>').join('');
    const previewRows = b.rows.slice(0, 8).map((r, i) => '<tr><td>' + (i + 1) + '</td>' + r.map((cell) => '<td data-no-i18n>' + esc(cell) + '</td>').join('') + '</tr>').join('');
    const copiesColOpts = ['<option value="">（不按列，使用每行份数）</option>'].concat(b.headers.map((h) => '<option value="' + esc(h) + '"' + (b.copiesCol === h ? ' selected' : '') + ' data-no-i18n>' + esc(h) + '</option>')).join('');
    const totalPages = window.LabelBatch.totalPages(b);
    const sourceInfo = b.fileName
      ? '数据文件：<span data-no-i18n>' + esc(b.fileName) + '</span>' + (hasData ? ' · ' + b.rows.length + ' 行 × ' + b.headers.length + ' 列' : ' · 已载入映射，等待重新导入数据')
      : '尚未导入批量数据';
    const previewTip = hasData ? '预览仅用于查看当前数据行的效果，不会修改模板内容。' : '导入 CSV/TSV 后，将第一行作为表头；支持 UTF-8 与 GBK/GB18030 编码。';
    const body = '<div class="batch-toolbar">'
      + '<button class="btn primary" id="batchImport" type="button">导入 CSV/TSV…</button>'
      + '<button class="btn" id="batchSaveMap" type="button">保存映射</button>'
      + '<button class="btn danger" id="batchClear" type="button">清除数据</button>'
      + '<span class="batch-source">' + sourceInfo + '</span></div>'
      + '<div class="batch-sec">字段映射</div>'
      + '<div class="batch-map-wrap"><table class="batch-map"><thead><tr><th>模板变量 / 对象</th><th>对应数据列</th></tr></thead><tbody>' + mappingRows + '</tbody></table></div>'
      + '<div class="batch-sec">批量选项</div>'
      + '<div class="batch-opts">'
      + '<label>序列号起始</label><input type="number" id="batchSerialStart" step="1" value="' + Number(b.serialStart) + '">'
      + '<label>序列号步长</label><input type="number" id="batchSerialStep" step="1" value="' + Number(b.serialStep) + '">'
      + '<label>序列号补零位数</label><input type="number" id="batchSerialPad" min="0" max="12" step="1" value="' + Number(b.serialPad) + '">'
      + '<label>每行份数</label><input type="number" id="batchCopies" min="1" max="999" step="1" value="' + Number(b.copiesPerRow) + '">'
      + '<label>份数列（可选）</label><select id="batchCopiesCol">' + copiesColOpts + '</select>'
      + '</div>'
      + '<div class="dlg-tip">虚拟列：行号（从 1 开始）、日期（今天 YYYY-MM-DD）、序列号（按上方起始/步长/补零生成）。份数列优先于“每行份数”。</div>'
      + (hasData ? '<div class="batch-sec">数据预览（前 8 行）</div><div class="batch-table-wrap"><table class="batch-table"><thead><tr><th>行</th>' + previewHead + '</tr></thead><tbody>' + previewRows + '</tbody></table></div>' : '')
      + '<div class="batch-sec">当前行效果预览</div>'
      + '<div class="batch-preview"><div class="batch-preview-img-wrap"><img id="batchPreviewImg" alt="预览"></div>'
      + '<div class="batch-preview-side"><label>预览行号（1–' + Math.max(1, b.rows.length) + '）</label><input type="number" id="batchPreviewRow" min="1" max="' + Math.max(1, b.rows.length) + '" step="1" value="' + (hasData ? (b.previewRow + 1) : 1) + '"' + (hasData ? '' : ' disabled') + '>'
      + '<div class="dlg-tip">' + previewTip + '</div>'
      + '<div class="batch-total" id="batchTotal">' + (hasData ? (totalPages == null ? '份数存在非法值，请检查份数列' : ('预计总页数：' + totalPages)) : '预计总页数：0') + '</div></div></div>';
    openModal({
      title: '批量数据与打印', bodyHtml: body, width: 860,
      onReady: () => {
        const refreshTotal = () => {
          const el = $('batchTotal');
          if (!el) return;
          const cur = ensureBatch();
          if (!cur.rows.length) { el.textContent = '预计总页数：0'; return; }
          const n = window.LabelBatch.totalPages(cur);
          el.textContent = n == null ? '份数存在非法值，请检查份数列' : ('预计总页数：' + n);
        };
        const imp = $('batchImport');
        if (imp) imp.addEventListener('click', async () => {
          const ok = await importBatchFileDialog();
          if (ok) openBatchDataDialog();
        });
        const sv = $('batchSaveMap');
        if (sv) sv.addEventListener('click', () => { saveBatchSidecar(); });
        const cl = $('batchClear');
        if (cl) cl.addEventListener('click', () => {
          S.batch = window.LabelBatch.defaultBatch();
          toast('已清除批量数据');
          openBatchDataDialog();
        });
        document.querySelectorAll('.batch-map-sel').forEach((sel) => {
          sel.addEventListener('change', () => {
            const cur = ensureBatch();
            const vid = sel.getAttribute('data-vid');
            if (sel.value) cur.mapping[vid] = sel.value; else delete cur.mapping[vid];
            refreshBatchPreview();
          });
        });
        const bindNum = (id, key, min, max) => {
          const el = $(id);
          if (!el) return;
          el.addEventListener('change', () => {
            const cur = ensureBatch();
            let v = parseInt(el.value, 10);
            if (!isFinite(v)) v = key === 'serialStep' ? 1 : (key === 'serialStart' ? 1 : 0);
            cur[key] = clamp(v, min, max);
            el.value = cur[key];
            refreshBatchPreview();
          });
        };
        bindNum('batchSerialStart', 'serialStart', -999999999, 999999999);
        bindNum('batchSerialStep', 'serialStep', -999999, 999999);
        bindNum('batchSerialPad', 'serialPad', 0, 12);
        bindNum('batchCopies', 'copiesPerRow', 1, 999);
        const cc = $('batchCopiesCol');
        if (cc) cc.addEventListener('change', () => { ensureBatch().copiesCol = cc.value || ''; refreshTotal(); refreshBatchPreview(); });
        const rowIn = $('batchPreviewRow');
        if (rowIn) rowIn.addEventListener('change', () => {
          const cur = ensureBatch();
          if (!cur.rows.length) return;
          let v = parseInt(rowIn.value, 10);
          if (!isFinite(v)) v = 1;
          v = clamp(v, 1, cur.rows.length);
          rowIn.value = v;
          cur.previewRow = v - 1;
          refreshBatchPreview();
        });
        refreshBatchPreview();
      },
      buttons: [
        { label: '打印前检查', keepOpen: true, onClick: () => { closeModal(); cmdBatchCheck(); return false; } },
        { label: '批量打印…', primary: true, keepOpen: true, onClick: () => { closeModal(); cmdBatchPrint(); return false; } },
        { label: '关闭' }
      ]
    });
  }
  function cmdBatchCheck() {
    const chk = collectBatchIssues(S.doc, S.batch);
    openCheckDialog({ title: '打印前检查', errors: chk.errors, warnings: chk.warnings });
  }
  function cmdPrintCheck() {
    const b = ensureBatch();
    if (b.rows.length && Object.keys(b.mapping || {}).some((k) => !!b.mapping[k])) {
      const chk = collectBatchIssues(S.doc, b);
      openCheckDialog({ title: '打印前检查', errors: chk.errors, warnings: chk.warnings, note: '当前标签页已载入批量数据，以上为全部数据行的检查结果。' });
    } else {
      const chk = collectDocIssues(S.doc, { geometry: true, values: true });
      openCheckDialog({ title: '打印前检查', errors: chk.errors, warnings: chk.warnings });
    }
  }
  async function openBatchPrintConfirm() {
    const b = ensureBatch();
    if (!b.rows || !b.rows.length) { toast('尚未导入批量数据', true); return; }
    const total = window.LabelBatch.totalPages(b);
    if (total == null || total < 1) { toast('份数存在非法值，请检查份数列', true); return; }
    if (total > 2000) { toast('总页数 ' + total + ' 超过上限 2000，请减少数据行或份数', true); return; }
    const offset = activePrintOffset();
    const en = currentLang() === 'en';
    const l1 = en
      ? ('Generates one label per row for all ' + b.rows.length + ' rows using the current template, merged into a single print job.')
      : ('将按当前模板为 ' + b.rows.length + ' 行数据分别生成标签，并合并为一个打印任务。');
    const l2 = (en ? 'Estimated total pages: ' : '预计总页数：') + total;
    const l3 = (en ? 'Print calibration offset: ' : '打印校准偏移：') + 'X ' + offset.x.toFixed(1) + ' mm / Y ' + offset.y.toFixed(1) + ' mm' + (en ? ' (profile: ' : '（方案：') + (offset.label || offset.name) + (en ? ')' : '）');
    const l4 = en ? 'Applies to system printing only; does not change the template or affect PNG / PDF export.' : '只影响系统打印，不会写入模板，也不影响 PNG / PDF 导出。';
    const body = '<div class="dlg-tip" style="line-height:1.9">' + esc(l1) + '<br>' + esc(l2) + '<br>' + esc(l3) + '<br>' + esc(l4) + '</div>';
    openModal({
      title: '批量打印', bodyHtml: body, width: 520,
      buttons: [
        { label: '开始打印', primary: true, keepOpen: true, onClick: async () => { closeModal(); await doBatchPrintNow(); return false; } },
        { label: '取消' }
      ]
    });
  }
  function cmdBatchPrint() {
    const chk = collectBatchIssues(S.doc, S.batch);
    if (chk.errors.length || chk.warnings.length) {
      openCheckDialog({ title: '打印前检查', errors: chk.errors, warnings: chk.warnings, continueLabel: '仍然打印', onContinue: openBatchPrintConfirm });
      return;
    }
    openBatchPrintConfirm();
  }
  async function buildBatchPagesFor(doc, b, opts) {
    opts = opts || {};
    const rows = b.rows.length;
    const templateXml = doc.serialize();
    const si = LabelRender.sheetInfo(doc);
    const wMm = si.w / 100, hMm = si.h / 100;
    const printMode = opts.printMode != null ? !!opts.printMode : !S.settings.outputNoPrint;
    const showBorder = opts.showBorder != null ? !!opts.showBorder : S.showBorder;
    const pages = [];
    const dateText = window.LabelBatch.formatDate();
    for (let i = 0; i < rows; i++) {
      const rowDoc = LabelLSDX.parse(templateXml, doc.fileName || S.docName);
      window.LabelBatch.applyRow(rowDoc, b, i, dateText);
      await LabelRender.loadImages(rowDoc);
      const c = LabelRender.renderToCanvas(rowDoc, 0.11811, { sheet: true, printMode: printMode, showBorder: showBorder });
      const url = c.toDataURL('image/png');
      const n = window.LabelBatch.rowCopies(b, i) || 1;
      for (let k = 0; k < n; k++) pages.push(url);
      if (pages.length > 2000) break;
    }
    return { pages: pages, widthMm: wMm, heightMm: hMm };
  }
  async function buildBatchPages(b) { return buildBatchPagesFor(S.doc, b); }
  async function doBatchPrintNow() {
    const b = ensureBatch();
    const rows = b.rows.length;
    const total = window.LabelBatch.totalPages(b);
    if (!rows || total == null || total < 1) { toast('批量数据无效，无法打印', true); return; }
    toast('正在生成批量打印页面…');
    try {
      const plan = await buildBatchPages(b);
      if (plan.pages.length > 2000) { toast('总页数超过上限 2000，已取消打印', true); return; }
      const o = buildPrintHtml({ pages: plan.pages, widthMm: plan.widthMm, heightMm: plan.heightMm });
      const res = await lt.printHtml({ html: o.html, widthMm: o.widthMm, heightMm: o.heightMm });
      if (res.ok) {
        toast('批量打印任务已提交（共 ' + plan.pages.length + ' 页）');
        try { await recordPrintHistory('batch', { pages: plan.pages.length, widthMm: plan.widthMm, heightMm: plan.heightMm, thumbUrl: plan.pages[0], batch: b }); } catch (_) {}
      }
      else toast('打印未完成：' + (res.error || '已取消或无可用打印机'), true);
    } catch (err) {
      console.error(err);
      toast('批量打印失败：' + (err && err.message || err), true);
    }
  }
  COMMANDS['tools.batch'] = openBatchDataDialog;
  COMMANDS['tools.printCheck'] = cmdPrintCheck;
  COMMANDS['tools.templates'] = function () { openTemplateLibraryDialog(); };
  COMMANDS['tools.history'] = function () { openPrintHistoryDialog(); };

  // ============================================================
  // 9.6 模板库 / 打印历史与重打（v3.8.0）
  // ============================================================
  function tplPlace(doc, id, l, t, r, b) {
    doc.setObjAttr(id, 'left', String(l)); doc.setObjAttr(id, 'top', String(t));
    doc.setObjAttr(id, 'right', String(r)); doc.setObjAttr(id, 'bottom', String(b));
    return id;
  }
  function tplText(doc, l, t, r, b, text, ptHeight, color) {
    const id = doc.addText(0, 0);
    tplPlace(doc, id, l, t, r, b);
    if (ptHeight) doc.setChildAttr(id, 'font', 'height', String(ptHeight));
    if (color) doc.setChildAttr(id, 'font', 'color', color);
    const vid = doc.varIdOfObj(id);
    if (vid) doc.setVarText(vid, text);
    return id;
  }
  function tplBarcode(doc, l, t, r, b, text, high, btype) {
    const id = doc.addBarcode(0, 0);
    tplPlace(doc, id, l, t, r, b);
    doc.setChildAttr(id, 'barcode', 'btype', String(btype || 2));
    doc.setChildAttr(id, 'barcode', 'high', String(high || Math.max(250, (b - t) - 490)));
    doc.setChildAttr(id, 'barcode', 'barwidth', '985');
    doc.setChildAttr(id, 'barcode', 'readable', '3');
    doc.setChildAttr(id, 'barcode', 'ready', '100');
    const vid = doc.varIdOfObj(id);
    if (vid) doc.setVarText(vid, text);
    return id;
  }
  const BUILTIN_TEMPLATES = [
    { key: 'product-50x30', name: '产品标签 50×30', nameEn: 'Product Label 50×30', category: '产品', categoryEn: 'Product', desc: '产品名称 + 规格批次 + Code 128 条码', descEn: 'Product name, spec/batch and a Code 128 barcode', w: 5000, h: 3000,
      build(doc) {
        tplBarcode(doc, 260, 220, 4740, 1440, 'SKU-001', 650, 2);
        tplText(doc, 260, 1660, 4740, 2280, '产品名称', 1150);
        tplText(doc, 260, 2350, 4740, 2820, '规格 / 批次', 720, '90,90,90');
      } },
    { key: 'logistics-100x100', name: '物流发货标签 100×100', nameEn: 'Shipping Label 100×100', category: '物流', categoryEn: 'Logistics', desc: '收发信息 + 运单条码 + 订单二维码', descEn: 'Recipient info, tracking barcode and order QR code', w: 10000, h: 10000,
      build(doc) {
        tplText(doc, 500, 350, 9500, 1050, '物流发货标签', 1250);
        tplBarcode(doc, 600, 1350, 9400, 3350, 'SF1234567890', 1500, 2);
        tplText(doc, 600, 3650, 9400, 4450, '收件人：张三  电话：13800000000', 900);
        tplText(doc, 600, 4550, 9400, 5350, '地址：上海市浦东新区示例路 88 号', 820);
        tplBarcode(doc, 700, 6200, 3300, 8800, 'HELLO-001', 0, 10);
        tplText(doc, 3700, 6500, 9400, 7300, '订单号：SO-2026-0001', 800);
        tplText(doc, 3700, 7550, 9400, 8300, '件数：1 / 1', 760, '90,90,90');
      } },
    { key: 'price-40x20', name: '价格标签 40×20', nameEn: 'Price Label 40×20', category: '零售', categoryEn: 'Retail', desc: '特价大字价格标签', descEn: 'Large-price retail shelf label', w: 4000, h: 2000,
      build(doc) {
        tplText(doc, 250, 220, 1800, 820, '特价', 1050);
        tplText(doc, 220, 760, 3550, 1700, '9.90', 2350);
        tplText(doc, 2650, 300, 3800, 780, '元 / 件', 720, '90,90,90');
      } },
    { key: 'shelf-70x30', name: '货位库位标签 70×30', nameEn: 'Shelf Location 70×30', category: '仓储', categoryEn: 'Warehouse', desc: '库位大字编号 + 条码', descEn: 'Large location code and barcode', w: 7000, h: 3000,
      build(doc) {
        tplText(doc, 300, 220, 6700, 1100, 'A-01-02', 1700);
        tplBarcode(doc, 400, 1220, 6600, 2240, 'A-01-02', 520, 2);
        tplText(doc, 400, 2320, 6600, 2780, '货位 / 库位', 700, '90,90,90');
      } },
    { key: 'name-60x20', name: '姓名贴 60×20', nameEn: 'Name Badge 60×20', category: '办公', categoryEn: 'Office', desc: '姓名 + 部门工位 + 二维码', descEn: 'Name, department/desk and QR code', w: 6000, h: 2000,
      build(doc) {
        tplText(doc, 300, 230, 4300, 1120, '张三', 1450);
        tplText(doc, 300, 1180, 4450, 1700, '市场部 · 工位 A12', 780, '90,90,90');
        tplBarcode(doc, 4650, 280, 5750, 1720, 'HELLO-001', 0, 10);
      } },
    { key: 'qr-40x40', name: '二维码标签 40×40', nameEn: 'QR Code Label 40×40', category: '通用', categoryEn: 'General', desc: '二维码 + 说明与序列号', descEn: 'QR code with caption and serial number', w: 4000, h: 4000,
      build(doc) {
        tplBarcode(doc, 1250, 250, 2750, 2350, 'HELLO-001', 0, 10);
        tplText(doc, 300, 2500, 3700, 3150, '扫码查看详情', 950);
        tplText(doc, 300, 3200, 3700, 3720, '序列号 SN-0001', 650, '90,90,90');
      } }
  ];
  function buildBuiltinTemplate(key) {
    const def = BUILTIN_TEMPLATES.find((t) => t.key === key);
    if (!def) return null;
    const doc = LabelLSDX.create(def.w, def.h);
    try { def.build(doc); } catch (err) { console.error('builtin template build failed', key, err); }
    const nm = currentLang() === 'en' ? (def.nameEn || def.name) : def.name;
    return { doc: doc, name: nm + '.lsdx' };
  }
  function templateThumb(doc) {
    try {
      const si = LabelRender.sheetInfo(doc);
      const sc = Math.min(0.12, 240 / Math.max(si.w, si.h, 1));
      const c = LabelRender.renderToCanvas(doc, sc, { sheet: true, printMode: true, showBorder: true });
      return c.toDataURL('image/png');
    } catch (err) { return ''; }
  }
  async function openTemplateLibraryDialog() {
    let userList = [];
    try { const r = await lt.listTemplates(); if (r && r.ok) userList = r.list || []; } catch (_) {}
    let activeCat = '全部';
    let query = '';
    let entries = [];
    const thumbs = {};
    const en = currentLang() === 'en';
    const cats = [
      { k: '全部', l: en ? 'All' : '全部' }, { k: '产品', l: en ? 'Product' : '产品' }, { k: '物流', l: en ? 'Logistics' : '物流' },
      { k: '零售', l: en ? 'Retail' : '零售' }, { k: '仓储', l: en ? 'Warehouse' : '仓储' }, { k: '办公', l: en ? 'Office' : '办公' },
      { k: '通用', l: en ? 'General' : '通用' }, { k: '我的模板', l: en ? 'My Templates' : '我的模板' }
    ];
    const body = '<div class="tpl-top">'
      + '<button class="btn" id="tplSaveCurrent">' + (en ? 'Save Current Label as Template' : '保存当前标签为模板') + '</button>'
      + '<input id="tplSearch" class="tpl-search" placeholder="' + (en ? 'Search template name / category / description' : '搜索模板名称 / 分类 / 说明') + '">'
      + '</div>'
      + '<div class="tpl-cats" id="tplCats">' + cats.map((c) => '<button class="tpl-cat' + (c.k === activeCat ? ' active' : '') + '" data-cat="' + esc(c.k) + '">' + esc(c.l) + '</button>').join('') + '</div>'
      + '<div class="tpl-grid" id="tplGrid"><div class="tpl-empty">' + (en ? 'Loading templates…' : '正在加载模板…') + '</div></div>'
      + '<div class="dlg-tip" style="margin-top:10px">' + (en ? 'Built-in templates open as a new label tab; My Templates are stored in the local user data folder and can be deleted at any time.' : '内置模板直接打开为新标签页；我的模板保存在本机用户数据目录，可随时删除。') + '</div>';
    openModal({
      title: '模板库', bodyHtml: body, width: 900,
      buttons: [{ label: '关闭', primary: true }],
      onReady: () => {
        const search = $('tplSearch');
        if (search) search.addEventListener('input', () => { query = String(search.value || '').trim().toLowerCase(); renderCards(); });
        const box = $('tplCats');
        if (box) box.addEventListener('click', (e) => {
          const b = e.target && e.target.closest ? e.target.closest('.tpl-cat') : null;
          if (!b) return;
          activeCat = b.dataset.cat || '全部';
          box.querySelectorAll('.tpl-cat').forEach((x) => x.classList.toggle('active', x.dataset.cat === activeCat));
          renderCards();
        });
        const saveBtn = $('tplSaveCurrent');
        if (saveBtn) saveBtn.addEventListener('click', openSaveTemplatePrompt);
        renderCards();
      }
    });
    function collectEntries() {
      const list = [];
      const isEn = currentLang() === 'en';
      BUILTIN_TEMPLATES.forEach((t) => list.push({
        type: 'builtin', key: t.key,
        name: isEn ? (t.nameEn || t.name) : t.name,
        category: isEn ? (t.categoryEn || t.category) : t.category,
        rawCategory: t.category,
        desc: isEn ? (t.descEn || t.desc) : t.desc,
        dims: (t.w / 100).toFixed(0) + ' × ' + (t.h / 100).toFixed(0) + ' mm'
      }));
      userList.forEach((u) => list.push({
        type: 'user', fileName: u.fileName, name: u.name, category: isEn ? 'My Templates' : '我的模板', rawCategory: '我的模板',
        desc: (isEn ? 'Saved ' : '保存于 ') + new Date(u.updatedAt || Date.now()).toLocaleString(), dims: '', updatedAt: u.updatedAt || 0
      }));
      return list;
    }
    async function ensureThumb(entry) {
      const key = entry.type + ':' + (entry.key || entry.fileName);
      if (thumbs[key] != null) return thumbs[key];
      let doc = null;
      if (entry.type === 'builtin') {
        const b = buildBuiltinTemplate(entry.key); doc = b && b.doc;
      } else {
        try { const r = await lt.readTemplate(entry.fileName); if (r && r.ok) doc = LabelLSDX.parse(r.data, entry.name + '.lsdx'); } catch (_) {}
      }
      if (doc) {
        const si = LabelRender.sheetInfo(doc);
        entry.dims = (si.cellW / 100).toFixed(0) + ' × ' + (si.cellH / 100).toFixed(0) + ' mm';
        thumbs[key] = templateThumb(doc);
      } else thumbs[key] = '';
      return thumbs[key];
    }
    async function renderCards() {
      const grid = $('tplGrid');
      if (!grid) return;
      let all = collectEntries();
      entries = all.filter((e) => {
        if (activeCat === '我的模板') { if (e.type !== 'user') return false; }
        else if (activeCat !== '全部' && e.rawCategory !== activeCat) return false;
        if (!query) return true;
        return (e.name + ' ' + e.category + ' ' + (e.desc || '')).toLowerCase().indexOf(query) >= 0;
      });
      if (!entries.length) { const en2 = currentLang() === 'en'; grid.innerHTML = '<div class="tpl-empty">' + (en2 ? 'No matching templates' : '没有匹配的模板') + '</div>'; return; }
      grid.innerHTML = entries.map((e, i) => {
        const key = e.type + ':' + (e.key || e.fileName);
        const th = thumbs[key] != null ? thumbs[key] : '';
        return '<div class="tpl-card" data-idx="' + i + '">'
          + '<div class="tpl-thumb">' + (th ? '<img src="' + th + '" alt="">' : '<span>加载中…</span>') + '</div>'
          + '<div class="tpl-name" title="' + esc(e.name) + '">' + esc(e.name) + '</div>'
          + '<div class="tpl-meta"><span class="tpl-tag">' + esc(e.category) + '</span><span>' + esc(e.dims || '') + '</span></div>'
          + '<div class="tpl-desc" title="' + esc(e.desc || '') + '">' + esc(e.desc || '') + '</div>'
          + '<div class="tpl-actions"><button class="btn tpl-open" data-idx="' + i + '">打开</button>'
          + (e.type === 'user' ? '<button class="btn tpl-del" data-idx="' + i + '">删除</button>' : '')
          + '</div></div>';
      }).join('');
      grid.querySelectorAll('.tpl-open').forEach((b) => b.addEventListener('click', () => openEntry(entries[Number(b.dataset.idx)])));
      grid.querySelectorAll('.tpl-del').forEach((b) => b.addEventListener('click', () => deleteEntry(entries[Number(b.dataset.idx)])));
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const key = e.type + ':' + (e.key || e.fileName);
        if (thumbs[key] == null) {
          ensureThumb(e).then((url) => {
            const card = grid.querySelector('.tpl-card[data-idx="' + i + '"] .tpl-thumb');
            const meta = grid.querySelector('.tpl-card[data-idx="' + i + '"] .tpl-meta span:last-child');
            if (card && url) card.innerHTML = '<img src="' + url + '" alt="">';
            else if (card) card.innerHTML = '<span>无预览</span>';
            if (meta && e.dims) meta.textContent = e.dims;
          });
        }
      }
    }
    async function openEntry(entry) {
      if (!entry) return;
      let doc = null, name = entry.name + '.lsdx';
      if (entry.type === 'builtin') {
        const b = buildBuiltinTemplate(entry.key); if (b) { doc = b.doc; name = b.name; }
      } else {
        try {
          const r = await lt.readTemplate(entry.fileName);
          if (r && r.ok) doc = LabelLSDX.parse(r.data, name);
          else { toast('打开模板失败：' + ((r && r.error) || ''), true); return; }
        } catch (err) { toast('打开模板失败：' + (err.message || err), true); return; }
      }
      if (!doc) return;
      closeModal();
      addTab(doc, name, null, { fit: true, savedXml: '' });
      toast('已从模板库打开：' + entry.name);
    }
    async function deleteEntry(entry) {
      if (!entry || entry.type !== 'user') return;
      const r = await confirmDialog('删除模板', '确定删除我的模板“' + esc(entry.name) + '”吗？此操作不可撤销。', [{ label: '删除', primary: true, danger: true }, { label: '取消' }]);
      if (r !== 0) return;
      try { await lt.deleteTemplate(entry.fileName); } catch (_) {}
      try { const res = await lt.listTemplates(); userList = res && res.ok ? res.list || [] : []; } catch (_) {}
      openTemplateLibraryDialog();
      toast('已删除模板：' + entry.name);
    }
    function openSaveTemplatePrompt() {
      const defName = (S.docName || '我的模板').replace(/\.lsdx$/i, '');
      openModal({
        title: '保存为模板', width: 460,
        bodyHtml: '<div class="dlg-grid"><label>模板名称</label><input id="tplSaveName" maxlength="60" value="' + esc(defName) + '"></div><div class="dlg-tip">将把当前标签页的模板（不含批量数据）保存到本机“我的模板”。同名模板会自动追加编号，不会覆盖已有模板。</div>',
        buttons: [
          { label: '保存', primary: true, keepOpen: true, onClick: async () => {
              const name = String(($('tplSaveName') && $('tplSaveName').value) || '').trim();
              if (!name) { toast('模板名称不能为空', true); return false; }
              try {
                const r = await lt.saveTemplate({ xml: S.doc.serialize(), name: name });
                if (!r || !r.ok) { toast('保存模板失败：' + ((r && r.error) || ''), true); return false; }
                closeModal();
                openTemplateLibraryDialog();
                toast('已保存到我的模板：' + (r.name || name));
              } catch (err) { toast('保存模板失败：' + (err.message || err), true); return false; }
              return false;
            } },
          { label: '取消' }
        ]
      });
      setTimeout(() => { const inp = $('tplSaveName'); if (inp) { inp.focus(); inp.select(); } }, 30);
    }
  }

  // ---------- 打印历史 / 重打 ----------
  const PRINT_HISTORY_KEY = 'labeltest.printHistory';
  const PRINT_HISTORY_MAX = 20;
  function loadPrintHistory() {
    try {
      const raw = localStorage.getItem(PRINT_HISTORY_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter((x) => x && x.id && x.xml) : [];
    } catch (_) { return []; }
  }
  function savePrintHistory(list) {
    let arr = (list || []).slice(0, PRINT_HISTORY_MAX);
    while (arr.length) {
      try { localStorage.setItem(PRINT_HISTORY_KEY, JSON.stringify(arr)); return true; }
      catch (_) { arr.pop(); }
    }
    try { localStorage.removeItem(PRINT_HISTORY_KEY); } catch (_) {}
    return false;
  }
  function clearPrintHistory() { try { localStorage.removeItem(PRINT_HISTORY_KEY); } catch (_) {} }
  function shrinkDataUrl(url, maxW) {
    return new Promise((resolve) => {
      if (!url) { resolve(''); return; }
      try {
        const img = new Image();
        img.onload = () => {
          try {
            const ratio = Math.min(1, (maxW || 180) / Math.max(1, img.naturalWidth || img.width));
            const w = Math.max(1, Math.round((img.naturalWidth || img.width) * ratio));
            const h = Math.max(1, Math.round((img.naturalHeight || img.height) * ratio));
            const c = document.createElement('canvas'); c.width = w; c.height = h;
            const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
            resolve(c.toDataURL('image/jpeg', 0.72));
          } catch (_) { resolve(''); }
        };
        img.onerror = () => resolve('');
        img.src = url;
      } catch (_) { resolve(''); }
    });
  }
  async function currentDocThumb() {
    try {
      const si = LabelRender.sheetInfo(S.doc);
      const sc = Math.min(0.11811, 220 / Math.max(si.w, si.h, 1));
      const c = LabelRender.renderToCanvas(S.doc, sc, { sheet: true, printMode: true, showBorder: S.showBorder });
      return await shrinkDataUrl(c.toDataURL('image/png'), 180);
    } catch (_) { return ''; }
  }
  async function recordPrintHistory(kind, info) {
    info = info || {};
    const thumb = await shrinkDataUrl(info.thumbUrl || '', 180);
    const batch = kind === 'batch' && info.batch ? window.LabelBatch.normalizeBatch(info.batch) : null;
    const canBatch = !!(batch && batch.rows.length <= 500);
    const rec = {
      id: 'h' + Date.now() + Math.random().toString(36).slice(2, 7),
      time: Date.now(),
      kind: kind === 'batch' ? 'batch' : 'label',
      name: S.docName || '未命名.lsdx',
      pages: Math.max(1, parseInt(info.pages, 10) || 1),
      widthMm: Number(info.widthMm) || 0,
      heightMm: Number(info.heightMm) || 0,
      thumb: thumb || '',
      xml: S.doc.serialize(),
      copies: Math.max(1, parseInt(info.copies, 10) || 1),
      singleCopy: Math.max(1, parseInt(info.singleCopy, 10) || 1),
      showBorder: !!info.showBorder,
      batch: canBatch ? batch : null,
      reprintable: kind === 'batch' ? canBatch : true
    };
    const list = loadPrintHistory();
    list.unshift(rec);
    savePrintHistory(list);
    return rec;
  }
  async function buildHistoryReprint(id) {
    const rec = loadPrintHistory().find((r) => r.id === id);
    if (!rec) throw new Error('历史记录不存在');
    if (rec.kind === 'batch' && !rec.batch) throw new Error('该批量记录未保存完整数据，无法重打');
    let doc;
    try { doc = LabelLSDX.parse(rec.xml, rec.name); } catch (err) { throw new Error('模板解析失败：' + (err.message || err)); }
    await LabelRender.loadImages(doc);
    if (rec.kind === 'batch') {
      const b = window.LabelBatch.normalizeBatch(rec.batch);
      const chk = collectBatchIssues(doc, b);
      if (chk.errors.length) throw new Error('数据检查未通过：' + formatIssue(chk.errors[0]));
      const plan = await buildBatchPagesFor(doc, b, { printMode: true, showBorder: rec.showBorder });
      if (plan.pages.length > 2000) throw new Error('总页数超过上限 2000');
      const o = buildPrintHtml({ pages: plan.pages, widthMm: plan.widthMm, heightMm: plan.heightMm });
      return { rec: rec, o: o };
    }
    const chk = collectDocIssues(doc, { geometry: true, values: true });
    if (chk.errors.length) throw new Error('检查未通过：' + formatIssue(chk.errors[0]));
    const o = buildPrintHtml({ doc: doc, copies: rec.copies || 1, singleCopy: rec.singleCopy || 1, showBorder: rec.showBorder, printMode: true });
    return { rec: rec, o: o };
  }
  async function reprintHistory(id) {
    try {
      toast('正在准备重打…');
      const out = await buildHistoryReprint(id);
      const res = await lt.printHtml({ html: out.o.html, widthMm: out.o.widthMm, heightMm: out.o.heightMm });
      if (res && res.ok) toast('重打任务已提交（共 ' + out.o.copies + ' 页）');
      else toast('重打未完成：' + ((res && res.error) || '已取消或无可用打印机'), true);
    } catch (err) {
      toast('重打失败：' + (err.message || err), true);
    }
  }
  function openPrintHistoryDialog() {
    const body = '<div class="hist-head"><span id="histCount"></span><span class="hist-hint">本机仅保留最近 20 次打印记录；重打会复用当时的模板与批量数据，并按当前校准偏移发送到系统打印。</span></div><div id="histList" class="hist-list"></div>';
    openModal({
      title: '打印历史', bodyHtml: body, width: 760,
      buttons: [
        { label: '清空历史', keepOpen: true, onClick: () => { clearPrintHistory(); renderHistory(); toast('已清空打印历史'); return false; } },
        { label: '关闭', primary: true }
      ],
      onReady: () => renderHistory()
    });
    function renderHistory() {
      const list = loadPrintHistory();
      const cnt = $('histCount'), box = $('histList');
      if (cnt) cnt.textContent = '共 ' + list.length + ' 条记录';
      if (!box) return;
      if (!list.length) { box.innerHTML = '<div class="hist-empty">暂无打印记录</div>'; return; }
      box.innerHTML = list.map((rec) => {
        const en = currentLang() === 'en';
        const d = new Date(rec.time || Date.now());
        const ts = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        const kindTxt = en ? (rec.kind === 'batch' ? 'Batch print' : 'Label print') : (rec.kind === 'batch' ? '批量打印' : '标签打印');
        const size = (rec.widthMm ? Number(rec.widthMm).toFixed(1) : '') + (rec.heightMm ? ' × ' + Number(rec.heightMm).toFixed(1) + ' mm' : '');
        const pagesTxt = en ? (rec.pages + (Number(rec.pages) === 1 ? ' page' : ' pages')) : (rec.pages + ' 页');
        return '<div class="hist-item" data-id="' + esc(rec.id) + '">'
          + '<div class="hist-thumb">' + (rec.thumb ? '<img src="' + rec.thumb + '" alt="">' : '<span>' + (en ? 'No preview' : '无预览') + '</span>') + '</div>'
          + '<div class="hist-info"><div class="hist-name">' + esc(rec.name || '') + ' <span class="hist-badge">' + kindTxt + '</span></div>'
          + '<div class="hist-meta">' + esc(ts) + ' · ' + esc(pagesTxt) + (size ? ' · ' + esc(size) : '') + '</div></div>'
          + '<div class="hist-actions"><button class="btn hist-reprint" data-id="' + esc(rec.id) + '"' + (rec.reprintable === false ? ' disabled title="' + (en ? 'Data was not saved; cannot reprint' : '数据未保存，无法重打') + '"' : '') + '>' + (en ? 'Reprint' : '重打') + '</button></div>'
          + '</div>';
      }).join('');
      box.querySelectorAll('.hist-reprint').forEach((b) => b.addEventListener('click', async () => {
        const id = b.dataset.id;
        if (b.disabled) return;
        closeModal();
        await reprintHistory(id);
      }));
    }
  }

  // ============================================================
  // 10. 文件操作 / 多标签页 / 最近文件 / 自动保存
  // ============================================================
  const RECENT_KEY = 'labeltest.recent';
  const LAST_DIR_KEY = 'labeltest.lastDir';
  let autosaveTimer = null;

  function samePath(a, b) {
    return String(a || '').replace(/\//g, '\\').toLowerCase() === String(b || '').replace(/\//g, '\\').toLowerCase();
  }
  function folderOfPath(p) { return dirOf(String(p || '')); }
  function lastDir() {
    try { return localStorage.getItem(LAST_DIR_KEY) || ''; } catch (_) { return ''; }
  }
  function rememberLastDir(p) {
    if (!p) return;
    try { localStorage.setItem(LAST_DIR_KEY, folderOfPath(p)); } catch (_) {}
  }
  function loadRecent() {
    try {
      const arr = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (!Array.isArray(arr)) return [];
      return arr.filter((x) => x && x.path).slice(0, 10);
    } catch (_) { return []; }
  }
  function saveRecentList(list) {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 10))); } catch (_) {}
    renderRecentMenu();
  }
  function rememberRecent(p) {
    if (!p) return;
    const list = loadRecent().filter((x) => !samePath(x.path, p));
    list.unshift({ path: p, name: baseName(p), time: Date.now() });
    saveRecentList(list);
  }
  function clearRecentList() { saveRecentList([]); toast('已清除最近打开记录'); }
  function closeRecentMenu() { const m = $('recentMenu'); if (m) m.classList.add('hidden'); }
  function renderRecentMenu() {
    const m = $('recentMenu');
    if (!m) return;
    const list = loadRecent();
    if (!list.length) { m.innerHTML = '<div class="recent-empty">暂无最近打开的文件</div>'; return; }
    m.innerHTML = list.map((it, i) => '<button class="recent-item" data-idx="' + i + '" title="' + esc(it.path) + '">'
      + '<span class="recent-name" data-no-i18n>' + esc(it.name || baseName(it.path)) + '</span>'
      + '<span class="recent-path" data-no-i18n>' + esc(it.path) + '</span></button>').join('')
      + '<div class="recent-sep"></div><button class="recent-item recent-clear" data-clear="1">清除最近记录</button>';
    if (window.LabelI18N) window.LabelI18N.apply(m);
    m.querySelectorAll('.recent-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.clear) { clearRecentList(); closeRecentMenu(); return; }
        const it = list[Number(btn.dataset.idx)];
        closeRecentMenu();
        if (it) openFilesAsTabs([it.path]);
      });
    });
  }
  function toggleRecentMenu() {
    const m = $('recentMenu'), btn = $('btnRecent');
    if (!m || !btn) return;
    if (!m.classList.contains('hidden')) { closeRecentMenu(); return; }
    renderRecentMenu();
    const r = btn.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(window.innerWidth - 320, Math.round(r.left))) + 'px';
    m.style.top = Math.round(r.bottom + 4) + 'px';
    m.classList.remove('hidden');
  }

  // ---------- 多标签页基础 ----------
  function activeTabObj() {
    for (let i = 0; i < tabs.length; i++) if (tabs[i].id === activeTabId) return tabs[i];
    return tabs[0] || null;
  }
  function saveActiveView() {
    const cur = activeTabObj();
    if (!cur) return;
    const sc = $('canvasScroll');
    cur.scrollLeft = sc.scrollLeft;
    cur.scrollTop = sc.scrollTop;
    cur.state.zoomPct = S.zoomPct;
  }
  function restoreTabScroll(tab) {
    const sc = $('canvasScroll');
    sc.scrollLeft = tab.scrollLeft || 0;
    sc.scrollTop = tab.scrollTop || 0;
    syncRulers();
  }
  function renderTabBar() {
    const list = $('tabList');
    if (!list) return;
    list.innerHTML = tabs.map((t) => {
      const st = t.state;
      const active = t.id === activeTabId;
      const mark = st.dirty ? '●' : '';
      return '<div class="tab-item' + (active ? ' active' : '') + (st.dirty ? ' dirty' : '') + '" data-tab="' + t.id + '" title="' + esc(st.path || displayDocName(st.docName)) + '">'
        + '<span class="tab-dirty">' + mark + '</span>'
        + '<span class="tab-name" data-no-i18n>' + esc(displayDocName(st.docName)) + '</span>'
        + '<button class="tab-close" data-close="' + t.id + '" title="关闭标签页 (Ctrl+W)">×</button></div>';
    }).join('');
    list.querySelectorAll('.tab-item').forEach((item) => {
      const id = Number(item.dataset.tab);
      item.addEventListener('click', (e) => {
        if (e.target && e.target.closest && e.target.closest('.tab-close')) return;
        if (id !== activeTabId) activateTab(id);
      });
      item.addEventListener('auxclick', (e) => {
        if (e.button === 1) { e.preventDefault(); closeTabById(id); }
      });
    });
    list.querySelectorAll('.tab-close').forEach((btn) => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); closeTabById(Number(btn.dataset.close)); });
    });
    const act = list.querySelector('.tab-item.active');
    if (act && act.scrollIntoView) { try { act.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (_) {} }
    if (window.LabelI18N) window.LabelI18N.apply(list);
  }
  function isPristineBlankTab(t) {
    return !!(t && !t.state.path && !t.state.dirty && t.state.docName === '未命名.lsdx'
      && t.hist.undo.length === 0 && t.hist.redo.length === 0
      && t.state.doc && t.state.doc.objects().length === 0);
  }
  function activateTab(id, opts) {
    opts = opts || {};
    let t = null;
    for (let i = 0; i < tabs.length; i++) if (tabs[i].id === id) t = tabs[i];
    if (!t) return false;
    if (t.id === activeTabId && S === t.state) { renderTabBar(); return true; }
    saveActiveView();
    const prevId = activeTabId;
    S = t.state; hist = t.hist; activeTabId = t.id;
    S.drag = null; S.marquee = null; S.mode = 'select';
    _offKey = '';
    refreshAll();
    renderTabBar();
    const tid = t.id;
    LabelRender.loadImages(S.doc).then(() => { if (activeTabId === tid) { render(); restoreTabScroll(t); } });
    requestAnimationFrame(() => { if (activeTabId === tid) restoreTabScroll(t); });
    if (opts.toast) toast('已切换到：' + displayDocName(t.state.docName));
    return true;
  }
  function addTab(doc, name, filePath, opts) {
    opts = opts || {};
    saveActiveView();
    const tab = makeTab(doc, name, filePath, opts);
    tabs.push(tab);
    activeTabId = tab.id; S = tab.state; hist = tab.hist;
    S.mode = 'select'; S.drag = null; S.marquee = null;
    _offKey = '';
    refreshAll();
    renderTabBar();
    const tid = tab.id;
    LabelRender.loadImages(S.doc).then(() => { if (activeTabId === tid) render(); });
    if (opts.fit !== false) fitView();
    scheduleAutosave();
    return tab;
  }
  async function closeTabById(id) {
    if (id !== activeTabId) {
      if (!activateTab(id)) return;
      await new Promise((r) => setTimeout(r, 0));
    }
    await cmdClose();
  }
  function switchTabRelative(delta) {
    if (tabs.length < 2) return;
    let idx = tabs.findIndex((t) => t.id === activeTabId);
    if (idx < 0) idx = 0;
    const nid = tabs[(idx + delta + tabs.length) % tabs.length].id;
    activateTab(nid, { toast: true });
  }

  function resetDoc(doc, name, filePath) {
    const cur = activeTabObj();
    if (cur) { hist = cur.hist; }
    S.doc = doc;
    S.docName = name || '未命名.lsdx';
    S.path = filePath || null;
    S.selected = [];
    S.drag = null; S.marquee = null;
    S.savedXml = S.doc.serialize();
    hist.undo.length = 0; hist.redo.length = 0; hist.chars = 0;
    S.lastSnap = { xml: S.savedXml, sel: [] };
    const pv = S.doc.pageEl() ? parseInt(attr(S.doc.pageEl(), 'viewrotate', '0'), 10) : 0;
    S.viewRotate = (pv === 90 || pv === 180 || pv === 270) ? pv : 0;
    _offKey = '';
    refreshAll();
    renderTabBar();
    scheduleAutosave();
  }
  async function confirmDiscard() {
    if (!S.dirty) return true;
    const r = await confirmDialog('未保存的修改', '“' + esc(displayDocName(S.docName)) + '”有未保存的修改，是否保存？', [
      { label: '保存', primary: true },
      { label: '不保存' },
      { label: '取消' }
    ]);
    if (r === 0) return await cmdSave();
    if (r === 1) return true;
    return false;
  }
  async function confirmCloseAll() {
    const list = tabs.slice();
    for (let i = 0; i < list.length; i++) {
      const tab = list[i];
      if (!tab.state.dirty) continue;
      if (activeTabId !== tab.id) activateTab(tab.id);
      const ok = await confirmDiscard();
      if (!ok) return false;
    }
    return true;
  }
  function cmdNew() {
    const doc = LabelLSDX.create(4000, 3000);
    addTab(doc, '未命名.lsdx', null, { fit: true });
    toast('已新建空白标签页（40 × 30 mm）');
  }
  async function openFileByPath(p, opts) {
    opts = opts || {};
    p = String(p || '');
    const existing = tabs.find((t) => t.state.path && samePath(t.state.path, p));
    if (existing && !opts.forceNew) {
      if (existing.id !== activeTabId) activateTab(existing.id);
      rememberRecent(existing.state.path); rememberLastDir(existing.state.path);
      if (!opts.silent) toast('已切换到已打开的文件：' + existing.state.docName);
      return { ok: true, tabId: existing.id, existing: true };
    }
    let res;
    try { res = await lt.readFile(p); }
    catch (err) { res = { ok: false, error: err && err.message || String(err) }; }
    if (!res.ok) {
      if (!opts.silent) toast('打开失败：' + res.error, true);
      return { ok: false, error: res.error };
    }
    try {
      const doc = LabelLSDX.parse(res.data, baseName(p));
      if (!doc.labelSize || !doc.labelSize().w) throw new Error('模板缺少标签尺寸信息');
      const cur = activeTabObj();
      if (!opts.forceNew && isPristineBlankTab(cur)) {
        resetDoc(doc, baseName(p), p);
        setMode('select');
        const tid = cur.id;
        LabelRender.loadImages(S.doc).then(() => { if (activeTabId === tid) render(); });
        fitView();
        rememberRecent(p); rememberLastDir(p);
        scheduleAutosave();
        await loadBatchSidecarForState(p, S);
        if (!opts.silent) toast('已打开：' + baseName(p));
        return { ok: true, tabId: tid };
      }
      const tab = addTab(doc, baseName(p), p, { fit: true });
      setMode('select');
      rememberRecent(p); rememberLastDir(p);
      scheduleAutosave();
      await loadBatchSidecarForState(p, tab.state);
      if (!opts.silent) toast('已打开：' + baseName(p));
      return { ok: true, tabId: tab.id };
    } catch (err) {
      console.error(err);
      if (!opts.silent) toast('打开失败：' + (err.message || err), true);
      return { ok: false, error: err.message || String(err) };
    }
  }
  async function openFilesAsTabs(paths) {
    const list = (paths || []).map((p) => String(p || '')).filter(isLabelFilePath);
    if (!list.length) { toast('仅支持打开 .lsdx / .xml 标签文件', true); return false; }
    let okCount = 0, lastTabId = null;
    const failed = [];
    for (let i = 0; i < list.length; i++) {
      const r = await openFileByPath(list[i], { silent: list.length > 1 });
      if (r && r.ok) { okCount++; lastTabId = r.tabId; }
      else failed.push(baseName(list[i]));
    }
    if (lastTabId) activateTab(lastTabId);
    renderTabBar();
    if (okCount === 1 && list.length === 1) {
      toast('已打开：' + baseName(list[0]));
    } else if (okCount > 0) {
      toast(failed.length ? ('已打开 ' + okCount + ' 个标签页，' + failed.length + ' 个失败：' + failed[0]) : ('已打开 ' + okCount + ' 个文件到标签页'));
    } else if (failed.length) {
      toast('打开失败：' + failed[0], true);
    }
    scheduleAutosave();
    return okCount > 0;
  }
  async function cmdOpen() {
    let opts = {};
    const ld = lastDir();
    if (ld) opts.defaultPath = ld;
    const paths = await lt.openDialog(opts);
    if (!paths || !paths.length) return;
    await openFilesAsTabs(paths);
  }

  // ---------- 拖拽标签文件 / 图片到窗口 ----------
  let dropOpenBusy = false;
  function isLabelFilePath(p) {
    return /\.(lsdx|xml)$/i.test(String(p || ''));
  }
  function isImageDropFile(f) {
    if (!f) return false;
    const t = String(f.type || '').toLowerCase();
    if (t.indexOf('image/') === 0) return true;
    const isBlob = typeof Blob !== 'undefined' && f instanceof Blob;
    return isBlob && /\.(png|jpe?g|gif|bmp|webp)$/i.test(String(f.name || ''));
  }
  function filePathOfDropFile(f) {
    if (!f) return '';
    let p = '';
    try {
      if (window.lt && typeof lt.getFilePath === 'function') p = lt.getFilePath(f) || '';
    } catch (_) { /* 非真实磁盘文件时走 file.path 兼容分支 */ }
    if (!p) p = f.path || '';
    return String(p || '');
  }
  async function openDroppedPaths(paths) {
    const supported = (paths || []).map((p) => String(p || '')).filter(isLabelFilePath);
    if (!supported.length) {
      toast('仅支持打开 .lsdx / .xml 标签文件', true);
      return false;
    }
    if (dropOpenBusy) return false;
    dropOpenBusy = true;
    try {
      return await openFilesAsTabs(supported);
    } finally {
      dropOpenBusy = false;
    }
  }
  function pointInsideCanvas(pt) {
    if (!pt || pt.clientX == null || pt.clientY == null) return false;
    const r = cv.getBoundingClientRect();
    return pt.clientX >= r.left && pt.clientX <= r.right && pt.clientY >= r.top && pt.clientY <= r.bottom;
  }
  function insertImageFileAt(f, cx, cy) {
    return new Promise((resolve) => {
      const fr = new FileReader();
      fr.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            const size = S.doc.labelSize();
            let w = img.naturalWidth || 1, h = img.naturalHeight || 1;
            const maxW = Math.max(200, size.w * 0.4), maxH = Math.max(200, size.h * 0.4);
            const sc = Math.min(maxW / w, maxH / h);
            const rw = Math.max(100, Math.round(w * sc)), rh = Math.max(100, Math.round(h * sc));
            const mx = cx != null ? cx : size.w / 2, my = cy != null ? cy : size.h / 2;
            const left = Math.round(mx - rw / 2), top = Math.round(my - rh / 2);
            const id = S.doc.addPicture(fr.result, left, top, left + rw, top + rh);
            LabelRender.loadImages(S.doc).then(() => {
              S.selected = [String(id)];
              commit();
              resolve(String(id));
            });
          } catch (err) { console.error(err); resolve(null); }
        };
        img.onerror = () => resolve(null);
        img.src = fr.result;
      };
      fr.onerror = () => resolve(null);
      fr.readAsDataURL(f);
    });
  }
  async function insertDroppedImages(files, p) {
    let count = 0;
    for (let i = 0; i < files.length; i++) {
      const cx = p ? p.x + i * 150 : null, cy = p ? p.y + i * 150 : null;
      const id = await insertImageFileAt(files[i], cx, cy);
      if (id != null) count++;
    }
    if (!count) { toast('无法读取拖入的图片文件', true); return false; }
    setMode('select');
    toast(count > 1 ? ('已插入 ' + count + ' 个图片对象') : '已插入图片对象');
    return true;
  }
  async function handleDropFiles(fileList, point) {
    const files = Array.from(fileList || []);
    if (!files.length) return false;
    const paths = files.map(filePathOfDropFile).filter(Boolean);
    const tplPaths = paths.filter(isLabelFilePath);
    const imgFiles = files.filter(isImageDropFile);
    if (pointInsideCanvas(point) && imgFiles.length) {
      let p = null;
      try { p = eventToLabel({ clientX: point.clientX, clientY: point.clientY }); } catch (_) {}
      const ok = await insertDroppedImages(imgFiles, p);
      if (tplPaths.length) await openDroppedPaths(tplPaths);
      return ok;
    }
    if (tplPaths.length) return await openDroppedPaths(tplPaths);
    if (imgFiles.length) { toast('把图片拖到画布内即可插入图片对象', true); return false; }
    if (!paths.length) {
      toast('未识别到本地文件，请从资源管理器直接拖入标签文件', true);
      return false;
    }
    toast('仅支持拖动 .lsdx / .xml 标签文件（图片请拖到画布内）', true);
    return false;
  }
  function bindDropOpen() {
    let dragDepth = 0;
    const overlay = $('dropOverlay');
    const showOverlay = (show) => {
      if (!overlay) return;
      overlay.classList.toggle('show', !!show);
      overlay.setAttribute('aria-hidden', show ? 'false' : 'true');
    };
    const hasFiles = (e) => {
      const dt = e && e.dataTransfer;
      if (!dt) return false;
      try {
        if (Array.from(dt.types || []).indexOf('Files') >= 0) return true;
        if (dt.files && dt.files.length) return true;
      } catch (_) {}
      return false;
    };
    window.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth++;
      showOverlay(true);
    });
    window.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      try { e.dataTransfer.dropEffect = 'copy'; } catch (_) {}
      showOverlay(true);
    });
    window.addEventListener('dragleave', (e) => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) showOverlay(false);
    });
    window.addEventListener('dragend', () => {
      dragDepth = 0;
      showOverlay(false);
    });
    window.addEventListener('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      dragDepth = 0;
      showOverlay(false);
      const files = e.dataTransfer && e.dataTransfer.files;
      handleDropFiles(files, { clientX: e.clientX, clientY: e.clientY });
    });
  }
  async function cmdClose() {
    if (!(await confirmDiscard())) return;
    if (tabs.length <= 1) {
      resetDoc(LabelLSDX.create(4000, 3000), '未命名.lsdx', null);
      setMode('select');
      fitView();
      renderTabBar();
      scheduleAutosave(0);
      toast('已关闭当前模板');
      return;
    }
    const idx = tabs.findIndex((t) => t.id === activeTabId);
    const removed = tabs.splice(idx >= 0 ? idx : 0, 1)[0];
    const next = tabs[Math.min(idx >= 0 ? idx : 0, tabs.length - 1)];
    activeTabId = 0;
    activateTab(next.id);
    fitView();
    renderTabBar();
    scheduleAutosave(0);
    if (removed) toast('已关闭：' + displayDocName(removed.state.docName));
  }
  async function cmdSave() {
    if (!S.path) return await cmdSaveAs();
    try { validateBarcodes(); } catch (err) { toast(err.message, true); return false; }
    const xml = S.doc.serialize();
    const res = await lt.writeFile(S.path, xml);
    if (!res.ok) { toast('保存失败：' + res.error, true); return false; }
    S.savedXml = xml;
    updateDirty();
    refreshAll();
    renderTabBar();
    rememberRecent(S.path); rememberLastDir(S.path);
    scheduleAutosave(0);
    toast('已保存：' + S.path);
    return true;
  }
  async function cmdSaveAs() {
    try { validateBarcodes(); } catch (err) { toast(err.message, true); return false; }
    const defaultName = displayDocName(S.docName);
    const defaultPath = S.path ? joinPath(dirOf(S.path), defaultName) : (lastDir() ? joinPath(lastDir(), defaultName) : defaultName);
    let p = await lt.saveDialog({
      title: '另存为',
      defaultPath,
      filters: [{ name: 'LabelShop 模板 (*.lsdx)', extensions: ['lsdx'] }]
    });
    if (!p) return false;
    if (!/\.lsdx$/i.test(p)) p += '.lsdx';
    const xml = S.doc.serialize();
    const res = await lt.writeFile(p, xml);
    if (!res.ok) { toast('保存失败：' + res.error, true); return false; }
    S.path = p;
    S.docName = baseName(p);
    S.savedXml = xml;
    updateDirty();
    refreshAll();
    renderTabBar();
    rememberRecent(p); rememberLastDir(p);
    scheduleAutosave(0);
    toast('已保存：' + p);
    return true;
  }

  // ---------- 自动保存 / 崩溃恢复 ----------
  async function writeAutosaveNow() {
    if (!lt.autosaveWrite) return;
    const dirtyTabs = tabs.filter((t) => t.state.dirty);
    if (!dirtyTabs.length) { try { await lt.autosaveClear(); } catch (_) {} return; }
    const payload = {
      version: 1, time: Date.now(),
      tabs: dirtyTabs.map((t) => ({
        docName: t.state.docName, path: t.state.path,
        xml: t.state.doc.serialize(), savedXml: t.state.savedXml,
        viewRotate: t.state.viewRotate, zoomPct: t.state.zoomPct
      }))
    };
    try { await lt.autosaveWrite(payload); } catch (_) {}
  }
  function scheduleAutosave(delay) {
    if (!lt.autosaveWrite) return;
    if (autosaveTimer) { clearTimeout(autosaveTimer); autosaveTimer = null; }
    autosaveTimer = setTimeout(() => { autosaveTimer = null; writeAutosaveNow(); }, delay == null ? 1000 : Math.max(0, delay));
  }
  function clearAutosaveNow() {
    if (autosaveTimer) { clearTimeout(autosaveTimer); autosaveTimer = null; }
    try { if (lt.autosaveClear) lt.autosaveClear(); } catch (_) {}
  }
  async function initRecovery() {
    let data = null;
    try { data = await lt.autosaveRead(); } catch (_) { data = null; }
    if (!data || data.version !== 1 || !Array.isArray(data.tabs) || !data.tabs.length) return;
    const items = data.tabs.filter((it) => it && typeof it.xml === 'string');
    if (!items.length) return;
    const names = items.map((it) => displayDocName(it.docName || '未命名.lsdx')).join('、');
    const r = await confirmDialog('恢复未保存的文档', '检测到上次关闭前有未保存的修改：<b>' + esc(names) + '</b><br>是否恢复这些标签页？', [
      { label: '恢复', primary: true },
      { label: '放弃' }
    ]);
    if (r !== 0) { clearAutosaveNow(); toast('已放弃上次未保存的恢复内容'); return; }
    const restored = [];
    items.forEach((it) => {
      try {
        const name = it.docName || '未命名.lsdx';
        const doc = LabelLSDX.parse(it.xml, name);
        const tab = makeTab(doc, name, it.path || null, {
          savedXml: it.savedXml != null ? it.savedXml : doc.serialize(),
          zoomPct: Number(it.zoomPct) || 100,
          viewRotate: Number(it.viewRotate) || 0
        });
        restored.push(tab);
      } catch (err) { console.error(err); }
    });
    if (!restored.length) { clearAutosaveNow(); toast('恢复失败：自动保存内容无法解析', true); return; }
    if (tabs.length === 1 && isPristineBlankTab(tabs[0])) tabs.length = 0;
    restored.forEach((tab) => tabs.push(tab));
    const last = restored[restored.length - 1];
    activeTabId = last.id; S = last.state; hist = last.hist; S.mode = 'select'; S.drag = null; S.marquee = null;
    _offKey = '';
    refreshAll(); renderTabBar();
    const tid = last.id;
    LabelRender.loadImages(S.doc).then(() => { if (activeTabId === tid) { render(); restoreTabScroll(last); } });
    fitView(); restoreTabScroll(last);
    toast('已恢复 ' + restored.length + ' 个未保存标签页');
    scheduleAutosave(500);
  }

  // ---------- 导出 / 打印 ----------
  function buildPrintHtml(opts) {
    opts = opts || {};
    const doc = opts.doc || S.doc;
    const copies = clamp(parseInt(opts.copies || 1, 10) || 1, 1, 999);
    const singleCopy = clamp(parseInt(opts.singleCopy || 1, 10) || 1, 1, 99); // 单签拷贝
    const showBorder = opts.showBorder != null ? !!opts.showBorder : S.showBorder;
    const printMode = opts.printMode != null ? !!opts.printMode : !S.settings.outputNoPrint; // 系统选项·输出非打印对象
    const si = LabelRender.sheetInfo(doc);
    const wMm = opts.widthMm != null ? Number(opts.widthMm) : si.w / 100;
    const hMm = opts.heightMm != null ? Number(opts.heightMm) : si.h / 100;
    let pageList;
    if (Array.isArray(opts.pages)) {
      pageList = opts.pages.slice();
    } else {
      const c = LabelRender.renderToCanvas(doc, 0.11811, { sheet: true, printMode: printMode, showBorder: showBorder });
      const dataUrl = c.toDataURL('image/png');
      const total = copies * singleCopy;
      pageList = [];
      for (let i = 0; i < total; i++) pageList.push(dataUrl);
    }
    // 打印校准偏移：只作用于系统打印（默认），PDF 导出传 offset:false 不应用
    const off = opts.offset === false ? { x: 0, y: 0 } : activePrintOffset();
    const offCss = (off.x || off.y) ? ('left:' + off.x.toFixed(2) + 'mm;top:' + off.y.toFixed(2) + 'mm;') : 'left:0;top:0;';
    let pages = '';
    for (let i = 0; i < pageList.length; i++) pages += '<div class="pg"><img style="' + offCss + '" src="' + pageList[i] + '"></div>';
    const html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>labeltest print</title><style>'
      + '@page{size:' + wMm.toFixed(2) + 'mm ' + hMm.toFixed(2) + 'mm;margin:0}'
      + 'html,body{margin:0;padding:0;background:#fff}'
      + '.pg{position:relative;page-break-after:always;width:' + wMm.toFixed(2) + 'mm;height:' + hMm.toFixed(2) + 'mm;overflow:hidden}'
      + '.pg:last-child{page-break-after:auto}'
      + '.pg img{position:absolute;display:block;width:' + wMm.toFixed(2) + 'mm;height:' + hMm.toFixed(2) + 'mm}'
      + '</style></head><body>' + pages + '</body></html>';
    return { html, widthMm: wMm, heightMm: hMm, copies: pageList.length, singleCopy };
  }
  async function cmdExportPng() {
    await LabelRender.loadImages(S.doc);
    const si = LabelRender.sheetInfo(S.doc);
    const c = LabelRender.renderToCanvas(S.doc, 0.11811, { sheet: true, printMode: !S.settings.outputNoPrint, showBorder: S.showBorder });
    const b64 = c.toDataURL('image/png').split(',')[1];
    const def = joinPath(S.path ? dirOf(S.path) : lastDir(), S.docName.replace(/\.[^.]+$/, '') + '.png');
    const p = await lt.saveDialog({ title: '导出 PNG 图片', defaultPath: def, filters: [{ name: 'PNG 图片', extensions: ['png'] }] });
    if (!p) return;
    const res = await lt.writeBuffer(p, b64);
    if (!res.ok) return toast('导出失败：' + res.error, true);
    toast('已导出 PNG：' + p + '（' + (si.w / 100).toFixed(1) + ' × ' + (si.h / 100).toFixed(1) + ' mm @300dpi）');
  }
  async function cmdExportPdf() {
    const doExport = async () => {
      await LabelRender.loadImages(S.doc);
      const o = buildPrintHtml({ copies: 1, offset: false });
      const def = joinPath(S.path ? dirOf(S.path) : lastDir(), S.docName.replace(/\.[^.]+$/, '') + '.pdf');
      const p = await lt.saveDialog({ title: '导出 PDF', defaultPath: def, filters: [{ name: 'PDF 文档', extensions: ['pdf'] }] });
      if (!p) return;
      const res = await lt.exportPdf({ html: o.html, widthMm: o.widthMm, heightMm: o.heightMm, filePath: /\.pdf$/i.test(p) ? p : p + '.pdf' });
      if (!res.ok) return toast('导出失败：' + res.error, true);
      toast('已导出 PDF：' + res.filePath);
    };
    const chk = collectDocIssues(S.doc, { geometry: true, values: true });
    if (chk.errors.length || chk.warnings.length) {
      openCheckDialog({ title: '打印前检查', errors: chk.errors, warnings: chk.warnings, continueLabel: '仍然导出', onContinue: doExport });
      return;
    }
    await doExport();
  }
  async function cmdPrint() {
    await LabelRender.loadImages(S.doc);
    const doPrint = async () => {
      const o = buildPrintHtml({ copies: 1 });
      toast('正在打开打印对话框…');
      const res = await lt.printHtml({ html: o.html, widthMm: o.widthMm, heightMm: o.heightMm });
      if (res.ok) {
        toast('打印任务已提交');
        try {
          const th = await currentDocThumb();
          await recordPrintHistory('label', { pages: o.copies, widthMm: o.widthMm, heightMm: o.heightMm, thumbUrl: th, copies: 1, singleCopy: 1, showBorder: S.showBorder });
        } catch (_) {}
      }
      else toast('打印未完成：' + (res.error || '已取消或无可用打印机'), true);
    };
    const chk = collectDocIssues(S.doc, { geometry: true, values: true });
    if (chk.errors.length || chk.warnings.length) {
      openCheckDialog({ title: '打印前检查', errors: chk.errors, warnings: chk.warnings, continueLabel: '仍然打印', onContinue: doPrint });
      return;
    }
    await doPrint();
  }
  async function cmdPrintPreview() {
    await LabelRender.loadImages(S.doc);
    const si = LabelRender.sheetInfo(S.doc);
    const c = LabelRender.renderToCanvas(S.doc, 0.11811, { sheet: true, printMode: !S.settings.outputNoPrint, showBorder: S.showBorder });
    const dataUrl = c.toDataURL('image/png');
    const body = '<div style="display:flex;gap:16px;align-items:flex-start">'
      + '<div class="print-preview-wrap"><img src="' + dataUrl + '" alt="预览"></div>'
      + '<div style="min-width:180px">'
      + '<div class="doc-line"><b>页面尺寸</b><span>' + (si.w / 100).toFixed(2) + ' × ' + (si.h / 100).toFixed(2) + ' mm</span></div>'
      + '<div class="doc-line"><b>拼版</b><span>' + si.cols + ' 列 × ' + si.rows + ' 行</span></div>'
      + '<div class="doc-line"><b>标签</b><span>' + (si.cellW / 100).toFixed(1) + ' × ' + (si.cellH / 100).toFixed(1) + ' mm</span></div>'
      + '<div class="dlg-grid" style="margin-top:10px"><label>打印数量</label><input type="number" id="pvCopies" min="1" max="999" value="1">'
      + '<label>单签拷贝</label><input type="number" id="pvSingle" min="1" max="99" value="1"></div>'
      + '<div class="inline" style="margin-top:8px"><label><input type="checkbox" id="pvBorder"' + (S.showBorder ? ' checked' : '') + '> 打印标签边框</label></div>'
      + '<div class="dlg-tip">打印数量 × 单签拷贝 = 总输出页数。预览按 300dpi 输出；打印时会调起系统打印对话框。</div>'
      + '</div></div>';
    openModal({
      title: '打印预览', bodyHtml: body, width: 820,
      buttons: [
        { label: '打印…', primary: true, keepOpen: true, onClick: async () => {
            const copies = clamp(parseInt($('pvCopies').value, 10) || 1, 1, 999);
            const singleCopy = clamp(parseInt($('pvSingle').value, 10) || 1, 1, 99);
            const showBorder = $('pvBorder').checked;
            const doPrint = async () => {
              const o = buildPrintHtml({ copies, singleCopy, showBorder });
              const res = await lt.printHtml({ html: o.html, widthMm: o.widthMm, heightMm: o.heightMm });
              if (res.ok) {
                toast('打印任务已提交（共 ' + o.copies + ' 页）');
                try {
                  const th = await currentDocThumb();
                  await recordPrintHistory('label', { pages: o.copies, widthMm: o.widthMm, heightMm: o.heightMm, thumbUrl: th, copies: copies, singleCopy: singleCopy, showBorder: showBorder });
                } catch (_) {}
              }
              else toast('打印未完成：' + (res.error || '已取消或无可用打印机'), true);
            };
            closeModal();
            const chk = collectDocIssues(S.doc, { geometry: true, values: true });
            if (chk.errors.length || chk.warnings.length) {
              openCheckDialog({ title: '打印前检查', errors: chk.errors, warnings: chk.warnings, continueLabel: '仍然打印', onContinue: doPrint });
              return false;
            }
            await doPrint();
            return false;
          } },
        { label: '关闭' }
      ]
    });
  }

  function barcodeToPng(res, readable, dispText) {
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    if (res.kind === '1d') {
      const bits = res.bits, n = bits.length, mod = 4, quiet = 10 * mod;
      const barH = 110, textH = readable ? 36 : 0;
      c.width = n * mod + quiet * 2; c.height = barH + textH + 12;
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#000000';
      for (let i = 0; i < n; i++) if (bits.charAt(i) === '1') g.fillRect(quiet + i * mod, 6, mod, barH);
      if (readable) {
        g.font = 'bold 20px Verdana, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
        g.fillText(dispText, c.width / 2, barH + 12);
      }
    } else {
      const mat = res.matrix, nr = mat.length, nc = mat[0].length, quiet = (res.quiet != null ? res.quiet : 4);
      const cell = 6, tot = nc + quiet * 2;
      c.width = tot * cell; c.height = tot * cell;
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#000000';
      for (let r = 0; r < nr; r++) for (let cc = 0; cc < nc; cc++) if (mat[r][cc]) g.fillRect((quiet + cc) * cell, (quiet + r) * cell, cell, cell);
    }
    return c;
  }
  async function cmdExportBarcode() {
    let targets = selObjs().filter((o) => o.type === 'drawbarcode');
    if (!targets.length) targets = S.doc.objects().filter((o) => o.type === 'drawbarcode');
    if (!targets.length) return toast('当前模板没有条码对象', true);
    const dir = await lt.openDirDialog({ title: '选择条码图片保存目录' });
    if (!dir) return;
    let ok = 0, fail = 0, lastErr = '';
    for (const o of targets) {
      const bar = o.el.getElementsByTagName('barcode')[0];
      if (!bar) { fail++; continue; }
      const vid = S.doc.varIdOfObj(o.id);
      let text = vid != null ? S.doc.varText(vid) : '';
      text = String(text || '').replace(/[\r\n]+/g, '');
      if (attr(bar, 'templet', '0') === '1' && attr(bar, 'templtestr', '')) text = LabelBarcode.formatTemplate(attr(bar, 'templtestr', ''), text);
      try {
        let qrecc = attr(bar, 'qrecc', '');
        if (!qrecc) {
          const opt2 = o.el.getElementsByTagName('baroption2')[0];
          const qn = opt2 ? parseInt(attr(opt2, 'qrecc', '1'), 10) : 1;
          qrecc = ['L', 'M', 'Q', 'H'][isNaN(qn) ? 1 : clamp(qn, 0, 3)];
        }
        const res = LabelBarcode.encode(text, { btype: attr(bar, 'btype', '2'), radio: parseFloat(attr(bar, 'radio', '300')) || 300, qrecc });
        const dispText = res.text != null ? res.text : text;
        const readable = parseInt(attr(bar, 'readable', '3'), 10) !== 0;
        const c = barcodeToPng(res, readable, dispText);
        const b64 = c.toDataURL('image/png').split(',')[1];
        const fname = (String(text || '').replace(/[\\/:*?"<>|\r\n\t ]+/g, '_').slice(0, 40) || ('barcode_' + o.id)) + '_' + o.id + '.png';
        const wr = await lt.writeBuffer(joinPath(dir, fname), b64);
        if (wr.ok) ok++; else { fail++; lastErr = wr.error; }
      } catch (err) { fail++; lastErr = err.message || String(err); }
    }
    toast('导出条码图片：成功 ' + ok + ' 个' + (fail ? ('，失败 ' + fail + ' 个' + (lastErr ? '（' + lastErr + '）' : '')) : ''), fail > 0);
  }

  // ============================================================
  // 11. 属性 / 标签格式 / 图片 等对话框
  // ============================================================
  function optList(items, current) {
    return items.map((it) => '<option value="' + esc(it[0]) + '"' + (String(it[0]) === String(current) ? ' selected' : '') + '>' + esc(it[1]) + '</option>').join('');
  }

  function openPropsDialog() {
    if (S.selected.length !== 1) {
      toast(S.selected.length > 1 ? '请只选中一个对象再打开属性' : '请先选中一个对象', true);
      return;
    }
    const id = S.selected[0];
    const el = S.doc.objById(id);
    if (!el) return;
    const type = el.getAttribute('type');
    const box = LabelRender.boxOf(el);
    const rot = LabelRender.parseRotation(el) || 0;
    const lock = el.getAttribute('lock') === '1';
    const noprint = el.getAttribute('noprint') === '1';
    const memo = el.getAttribute('memo') || '';
    const objName = el.getAttribute('name') || '';
    const hormirror = attr(el, 'hormirror', '0');
    const mg = (k) => ((parseFloat(attr(el, k, '0')) || 0) / 100).toFixed(2);
    const vid = S.doc.varIdOfObj(id);
    const vtext = vid != null ? S.doc.varText(vid) : null;

    const tabs = [{ id: 'general', name: '常规' }];
    if (type === 'drawtext') tabs.push({ id: 'text', name: '文字' });
    if (type === 'drawbarcode') tabs.push({ id: 'barcode', name: '条码' });
    if (type === 'drawline' || type === 'drawrect' || type === 'drawellipse') tabs.push({ id: 'shape', name: '图形' });

    let body = '<div class="dlg-tabs">' + tabs.map((t, i) => '<div class="dlg-tab' + (i === 0 ? ' active' : '') + '" data-tab="' + t.id + '">' + t.name + '</div>').join('') + '</div>';

    // ---- 常规 ----
    // 双击文字/条码打开属性时，把“内容/字符”直接放在最前面的常规页顶部并自动聚焦，方便直接改字，无需切换选项卡
    let contentTop = '';
    if (type === 'drawtext' || type === 'drawbarcode') {
      const cid = type === 'drawtext' ? 'pVar' : 'pBarVar';
      const isText = type === 'drawtext';
      const cLabel = isText ? '文字内容' : '条码字符';
      const cTip = isText ? '直接在这里修改标签上显示的文字，无需切换选项卡。' : '直接在这里修改条码内容（字符/数字），无需切换选项卡。';
      contentTop = '<div class="dlg-content">'
        + '<label>' + cLabel + (vid != null ? '（变量 #' + vid + '）' : '') + '</label>'
        + (vid != null ? '<textarea id="' + cid + '" rows="6" placeholder="' + (isText ? '该对象的显示文本' : '条码数据') + '">' + esc(vtext) + '</textarea>'
          : '<div class="dlg-tip" style="margin:0">此对象未绑定数据变量（无需填写内容）。</div>')
        + '<div class="dlg-content-tip">' + cTip + ' 按 Ctrl+Enter 或点“确定”保存。</div>'
        + '</div>';
    }
    body += '<div class="dlg-pane" data-pane="general">' + contentTop + '<div class="dlg-grid">'
      + '<label>水平位置 X (mm)</label><input type="number" id="pX" step="0.1" title="支持负数，可拖到标签/纸张左侧工作区" value="' + (box.left / 100).toFixed(2) + '">'
      + '<label>垂直位置 Y (mm)</label><input type="number" id="pY" step="0.1" title="可超过标签高度，拖到标签/纸张底部外侧仍可见" value="' + (box.top / 100).toFixed(2) + '">'
      + '<label>宽度 W (mm)</label><input type="number" id="pW" step="0.1" min="0.1" value="' + (box.w / 100).toFixed(2) + '">'
      + '<label>高度 H (mm)</label><input type="number" id="pH" step="0.1" min="0.1" value="' + (box.h / 100).toFixed(2) + '">'
      + '<label>旋转</label><div class="inline"><select id="pRot">'
      + optList([[0, '0° 不旋转'], [90, '90°'], [180, '180°'], [270, '270°']], rot)
      + '</select></div>'
      + '<label>位置锁定</label><div class="inline"><input type="checkbox" id="pLock"' + (lock ? ' checked' : '') + '> 锁定后不可拖动 / 缩放 / 删除</div>'
      + '<label>不打印输出</label><div class="inline"><input type="checkbox" id="pNoPrint"' + (noprint ? ' checked' : '') + '> 打印与导出时忽略此对象</div>'
      + '<label>镜像输出</label><select id="pMirror">' + optList([[0, '无'], [1, '水平镜像'], [2, '垂直镜像'], [3, '水平 + 垂直镜像']], hormirror) + '</select>'
      + '<label>边空 左 / 右 (mm)</label><div class="inline"><input type="number" id="pML" step="0.1" min="0" value="' + mg('marginl') + '"> 左 <input type="number" id="pMR" step="0.1" min="0" value="' + mg('marginr') + '"> 右</div>'
      + '<label>边空 上 / 下 (mm)</label><div class="inline"><input type="number" id="pMT" step="0.1" min="0" value="' + mg('margint') + '"> 上 <input type="number" id="pMB" step="0.1" min="0" value="' + mg('marginb') + '"> 下</div>'
      + '<label>对象名称标识</label><input type="text" id="pName" placeholder="可选，用于区分对象" value="' + esc(objName) + '">'
      + '<label>对象附加说明</label><textarea id="pMemo" rows="1" placeholder="仅作备注，可在“查看 → 显示对象说明”中叠加显示">' + esc(memo) + '</textarea>'
      + '</div></div>';

    // ---- 文字 ----
    if (type === 'drawtext') {
      const font = el.getElementsByTagName('font')[0];
      const textEl = el.getElementsByTagName('text')[0];
      const facename = attr(font, 'facename', 'Verdana');
      const fontList = FONTS.slice();
      if (facename && fontList.indexOf(facename) < 0) fontList.push(facename);
      const pt = (parseFloat(attr(font, 'height', '900')) || 900) / 100;
      const wpct = (parseFloat(attr(font, 'width', '10000')) || 10000) / 100;
      const style = parseInt(attr(font, 'style', '0'), 10) || 0;
      const bold = (style & 1) === 1;
      const italic = attr(font, 'italic', '0') === '1' || (style & 2) === 2;
      const underline = attr(font, 'underline', '0') === '1';
      const strike = attr(font, 'steikeout', '0') === '1';
      const colorHex = rgbToHex(attr(font, 'color', '0,0,0'));
      const textType = attr(textEl, 'type', '0');
      const align = attr(el, 'halign', '0');
      const tvalign = attr(el, 'tvalign', '0');
      const tpl = attr(textEl, 'template', '0') === '1';
      const tplStr = attr(textEl, 'templtestr', '');
      const spactype = attr(textEl, 'spactype', '0');
      const dockPos = attr(textEl, 'textposition', '0');
      const cutVal = attr(textEl, 'cut', '0');
      const circR = ((parseFloat(attr(textEl, 'circr', '0')) || 0) / 100).toFixed(2);
      const circStart = attr(textEl, 'circstart', '0');
      const circArc = attr(textEl, 'circradian', '0');
      const circWay = attr(textEl, 'circway', '0');
      const circTw = attr(textEl, 'circtw', '0');
      const bgRaw = String(attr(font, 'bkcolor', '255,255,255')).replace(/\s+/g, '');
      const bgOn = bgRaw !== '255,255,255';
      body += '<div class="dlg-pane" data-pane="text" style="display:none"><div class="dlg-grid">'
        + '<label>字体</label><select id="pFacename">' + optList(fontList.map((f) => [f, f]), facename) + '</select>'
        + '<label>字号 / 水平缩放</label><div class="inline"><input type="number" id="pSize" step="0.5" min="2" max="300" value="' + pt + '"> pt × <input type="number" id="pWidthScale" step="1" min="5" max="500" value="' + wpct + '"> %</div>'
        + '<label>字形</label><div class="inline">'
        + '<label><input type="checkbox" id="pBold"' + (bold ? ' checked' : '') + '> 粗体</label>'
        + '<label><input type="checkbox" id="pItalic"' + (italic ? ' checked' : '') + '> 斜体</label>'
        + '<label><input type="checkbox" id="pUnderline"' + (underline ? ' checked' : '') + '> 下划线</label>'
        + '<label><input type="checkbox" id="pStrike"' + (strike ? ' checked' : '') + '> 删除线</label>'
        + '<label><input type="checkbox" id="pBlackGround"' + (bgOn ? ' checked' : '') + '> 黑底白字</label>'
        + '</div>'
        + '<label>文字颜色</label><div class="inline"><input type="color" id="pColor" value="' + colorHex + '"><span class="dlg-tip" style="margin:0">勾选“黑底白字”时自动改为白字黑底</span></div>'
        + '<label>文字类型</label><select id="pTextType">' + optList([[0, '单行文字'], [1, '多行文字（按框宽自动折行）'], [2, '圆形文字（沿圆弧排列）']], textType) + '</select>'
        + '<label>水平对齐</label><select id="pHAlign">' + optList([[0, '左对齐'], [1, '居中'], [2, '右对齐'], [3, '撑满（按文字停靠铺满框宽）']], align) + '</select>'
        + '<label>垂直对齐</label><select id="pVAlign">' + optList([[0, '顶部'], [1, '底部'], [2, '居中']], tvalign) + '</select>'
        + '<label>行距</label><select id="pSpacetype">' + optList([[0, '单倍行距'], [1, '一倍半行距'], [2, '两倍行距']], spactype) + '</select>'
        + '<label>文字停靠（撑满时）</label><select id="pDock">' + optList([[0, '两端'], [1, '左侧'], [2, '右侧'], [3, '居中']], dockPos) + '</select>'
        + '<label>字符剪裁</label><select id="pCut">' + optList([[0, '不剪裁'], [1, '超出文字区域时剪裁']], cutVal) + '</select>'
        + '<label>圆形·半径 (mm)</label><input type="number" id="pCircR" step="0.1" min="0" value="' + circR + '">'
        + '<label>圆形·角度 / 弧度 (°)</label><div class="inline"><input type="number" id="pCircStart" step="1" min="0" max="360" value="' + circStart + '"> 起始 <input type="number" id="pCircArc" step="1" min="1" max="360" value="' + (parseFloat(circArc) > 0 ? circArc : 360) + '"> 弧度</div>'
        + '<label>圆形·回绕 / 文字方向</label><div class="inline"><select id="pCircWay">' + optList([[0, '顺时针'], [1, '逆时针']], circWay) + '</select><select id="pCircTw">' + optList([[0, '文字上方朝外'], [1, '文字上方朝内']], circTw) + '</select></div>'
        + '<label>字符模板</label><div class="inline"><label><input type="checkbox" id="pTpl"' + (tpl ? ' checked' : '') + '> 启用</label><input type="text" id="pTplStr" style="flex:1" placeholder="用 ? 作数据占位，如：(12) ?" value="' + esc(tplStr) + '"></div>'
        + '</div><div class="dlg-tip">字号单位 pt（1pt ≈ 0.353mm）；水平缩放 100% 为正常宽度。“圆形文字”时使用半径/角度/弧度/回绕方向/文字方向；半径填 0 时自动按对象框宽推算。</div></div>';
    }

    // ---- 条码 ----
    if (type === 'drawbarcode') {
      const bar = el.getElementsByTagName('barcode')[0];
      const opt1 = el.getElementsByTagName('baroption')[0];
      const opt2 = el.getElementsByTagName('baroption2')[0];
      const btype = attr(bar, 'btype', '2');
      const reduction = parseInt(attr(bar, 'reduction', '0'), 10) || 0;
      const codaS = opt1 ? (parseInt(attr(opt1, 'codabarschar', '0'), 10) || 0) : 0;
      const codaE = opt1 ? (parseInt(attr(opt1, 'codabarechar', '0'), 10) || 0) : 0;
      const stChar = opt1 ? attr(opt1, 'stchar', '0') === '1' : false;
      const qrVer = opt2 ? (parseInt(attr(opt2, 'qrver', '0'), 10) || 0) : 0;
      const barwidth = parseFloat(attr(bar, 'barwidth', '1000')) || 1000;
      const xmm = barwidth * 0.000254; // barwidth×0.0254 units = mm
      const radio = (parseFloat(attr(bar, 'radio', '300')) || 300) / 100;
      const highMm = (parseFloat(attr(bar, 'high', '500')) || 500) / 100;
      const readable = attr(bar, 'readable', '3') !== '0';
      const ralign = attr(bar, 'ralign', '2');
      const readyMm = (parseFloat(attr(bar, 'ready', '100')) || 0) / 100;
      const btpl = attr(bar, 'templet', '0') === '1';
      const btplStr = attr(bar, 'templtestr', '');
      let qrLetter = attr(bar, 'qrecc', '');
      if (!qrLetter) {
        const qn = opt2 ? parseInt(attr(opt2, 'qrecc', '1'), 10) : 1;
        qrLetter = ['L', 'M', 'Q', 'H'][isNaN(qn) ? 1 : clamp(qn, 0, 3)];
      }
      let typeOpts = LabelBarcode.TYPES.map((t) => [t.btype, t.name]);
      Object.keys(UNSUPPORTED_TYPES).forEach((bt) => {
        if (String(bt) === String(btype)) typeOpts.push([bt, UNSUPPORTED_TYPES[bt] + '（本版本暂不支持生成）']);
      });
      const radioVals = [2.0, 2.25, 2.5, 2.75, 3.0];
      if (radioVals.indexOf(Math.round(radio * 100) / 100) < 0) radioVals.push(Math.round(radio * 100) / 100);
      const redVals = [0, 1, 2, 3, 4, 5];
      if (redVals.indexOf(reduction) < 0) redVals.push(reduction);
      const qrVerOpts = [[0, '自动']];
      for (let v = 1; v <= 40; v++) qrVerOpts.push([v, '版本 ' + v]);
      body += '<div class="dlg-pane" data-pane="barcode" style="display:none"><div class="dlg-grid">'
        + '<label>码制</label><select id="pBType">' + optList(typeOpts, btype) + '</select>'
        + '<label>X 尺寸 (mm)</label><div class="inline"><input type="number" id="pBarWidth" step="0.001" min="0.01" value="' + xmm.toFixed(3) + '"> 单模块宽度</div>'
        + '<label>条宽比</label><select id="pRadio">' + optList(radioVals.map((r) => [r, r.toFixed(2)]), Math.round(radio * 100) / 100) + '</select>'
        + '<label>码高 (mm)</label><input type="number" id="pBarHigh" step="0.1" min="0.5" value="' + highMm.toFixed(2) + '">'
        + '<label>缩减量</label><select id="pReduction">' + optList(redVals.map((r) => [r, r + '%']), reduction) + '</select>'
        + '<label>可读字符</label><div class="inline"><label><input type="checkbox" id="pReadable"' + (readable ? ' checked' : '') + '> 显示可读字符</label>'
        + '<select id="pRAlign">' + optList([[0, '左对齐'], [1, '右对齐'], [2, '居中']], ralign) + '</select></div>'
        + '<label>可读字符偏移 (mm)</label><input type="number" id="pReady" step="0.1" value="' + readyMm.toFixed(2) + '">'
        + '<label>Code 39 显示 * 号</label><div class="inline"><label><input type="checkbox" id="pStChar"' + (stChar ? ' checked' : '') + '> 供人识读字符包含启始/终止符 “*”</label></div>'
        + '<label>Codabar 起始 / 终止符</label><div class="inline"><select id="pCodaS">' + optList(['A', 'B', 'C', 'D'].map((c) => [c, c]), 'ABCD'.charAt(clamp(codaS, 0, 3))) + '</select><select id="pCodaE">' + optList(['A', 'B', 'C', 'D'].map((c) => [c, c]), 'ABCD'.charAt(clamp(codaE, 0, 3))) + '</select></div>'
        + '<label>QR 版本 / 纠错</label><div class="inline"><select id="pQrVer">' + optList(qrVerOpts, qrVer) + '</select>'
        + '<select id="pQrEcc">' + optList([['L', 'L（7%）'], ['M', 'M（15%）'], ['Q', 'Q（25%）'], ['H', 'H（30%）']], qrLetter) + '</select></div>'
        + '<label>字符模板</label><div class="inline"><label><input type="checkbox" id="pBarTpl"' + (btpl ? ' checked' : '') + '> 启用</label><input type="text" id="pBarTplStr" style="flex:1" placeholder="用 ? 作数据占位" value="' + esc(btplStr) + '"></div>'
        + '</div><div class="dlg-tip">支持：Code 128 / Code 39 / Code 93 / Codabar / EAN-13 / EAN-8 / UPC-A / ITF-25 / ITF-14 / QR Code。EAN/UPC/ITF 自动补校验位；缩减量按百分比缩窄条的打印宽度；QR 版本选“自动”按内容选最小版本。</div></div>';
    }

    // ---- 图形 ----
    if (type === 'drawline' || type === 'drawrect' || type === 'drawellipse') {
      const colHex = rgbToHex(attr(el, 'color', '0,0,0'));
      const fill = attr(el, 'fill', '0') === '1';
      const fillHex = rgbToHex(attr(el, 'fillcolor', attr(el, 'color', '0,0,0')));
      const lwMm = (parseFloat(attr(el, 'linewidth', '20')) || 20) / 100;
      const linetype = parseInt(attr(el, 'linetype', '0'), 10) || 0;
      const roundnessMm = (parseFloat(attr(el, 'roundness', '0')) || 0) / 100;
      body += '<div class="dlg-pane" data-pane="shape" style="display:none"><div class="dlg-grid">'
        + '<label>线条 / 边框颜色</label><div class="inline"><input type="color" id="pShapeColor" value="' + colHex + '"></div>'
        + '<label>线宽 (mm)</label><input type="number" id="pLineWidth" step="0.05" min="0" value="' + lwMm.toFixed(2) + '">'
        + '<label>线型</label><select id="pLineType">' + optList([[0, '实线'], [1, '虚线'], [2, '点线'], [3, '点划线'], [4, '双点划线']], linetype) + '</select>'
        + (type === 'drawrect' ? '<label>方框形状</label><select id="pRectShape">' + optList([[0, '方角矩形'], [1, '圆角矩形']], roundnessMm > 0 ? 1 : 0) + '</select>'
          + '<label>圆角半径 (mm)</label><input type="number" id="pRoundness" step="0.1" min="0" value="' + roundnessMm.toFixed(2) + '">' : '')
        + (type !== 'drawline' ? '<label>填充</label><div class="inline"><label><input type="checkbox" id="pFill"' + (fill ? ' checked' : '') + '> 填充内部</label><input type="color" id="pFillColor" value="' + fillHex + '"></div>' : '')
        + '</div><div class="dlg-tip">直线从对象的左上角连到右下角；矩形/椭圆按对象框绘制；圆角矩形设置圆角半径后生效。</div></div>';
    }

    openModal({
      title: '对象属性 — ' + (TYPE_NAMES[type] || type) + ' #' + id,
      bodyHtml: body, width: (type === 'drawtext' || type === 'drawbarcode') ? 620 : 560,
      buttons: [
        { label: '确定', primary: true, onClick: () => applyProps(id, type) },
        { label: '取消' }
      ],
      onReady: () => {
        const bodyEl = $('modalBody');
        bodyEl.querySelectorAll('.dlg-tab').forEach((tab) => {
          tab.addEventListener('click', () => {
            bodyEl.querySelectorAll('.dlg-tab').forEach((t) => t.classList.toggle('active', t === tab));
            bodyEl.querySelectorAll('.dlg-pane').forEach((p) => { p.style.display = (p.dataset.pane === tab.dataset.tab) ? '' : 'none'; });
          });
        });
        const rotSel = $('pRot');
        if (rotSel && rotSel.value !== String(rot)) {
          const op = document.createElement('option'); op.value = String(rot); op.textContent = rot + '°'; rotSel.appendChild(op); rotSel.value = String(rot);
        }
        // 内容输入框自动聚焦并全选：双击对象后可直接输入覆盖
        const cf = $('pVar') || $('pBarVar');
        if (cf) { cf.focus(); cf.select(); }
      }
    });
  }

  function numVal(id, dflt) {
    const el = $(id);
    if (!el) return dflt;
    const v = parseFloat(el.value);
    return isFinite(v) ? v : dflt;
  }

  function writeProps(id, type) {
    const el = S.doc.objById(id);
    if (!el) throw new Error('对象已不存在');
    const X = numVal('pX', NaN), Y = numVal('pY', NaN), W = numVal('pW', NaN), H = numVal('pH', NaN);
    if (!isFinite(X) || !isFinite(Y) || !isFinite(W) || !isFinite(H) || W <= 0 || H <= 0) throw new Error('位置 / 尺寸输入无效（宽高必须大于 0）');
    const left = MM2U(X), top = MM2U(Y);
    el.setAttribute('left', String(left)); el.setAttribute('top', String(top));
    el.setAttribute('right', String(left + Math.max(10, MM2U(W)))); el.setAttribute('bottom', String(top + Math.max(10, MM2U(H))));
    const rot = parseInt($('pRot').value, 10) || 0;
    el.setAttribute('rotation', rot ? String(rot) : 'none');
    el.setAttribute('lock', $('pLock').checked ? '1' : '0');
    el.setAttribute('noprint', $('pNoPrint').checked ? '1' : '0');
    const memo = $('pMemo').value;
    if (memo) el.setAttribute('memo', memo); else el.removeAttribute('memo');
    const nm = ($('pName') ? $('pName').value : '').trim();
    if (nm) el.setAttribute('name', nm); else el.removeAttribute('name');
    el.setAttribute('hormirror', ($('pMirror') ? $('pMirror').value : '0') || '0');
    el.setAttribute('marginl', String(Math.round(MM2U(Math.max(0, numVal('pML', 0))))));
    el.setAttribute('marginr', String(Math.round(MM2U(Math.max(0, numVal('pMR', 0))))));
    el.setAttribute('margint', String(Math.round(MM2U(Math.max(0, numVal('pMT', 0))))));
    el.setAttribute('marginb', String(Math.round(MM2U(Math.max(0, numVal('pMB', 0))))));
    const vid = S.doc.varIdOfObj(id);

    if (type === 'drawtext') {
      const font = el.getElementsByTagName('font')[0];
      const textEl = el.getElementsByTagName('text')[0];
      if ($('pVar') && vid != null) S.doc.setVarText(vid, $('pVar').value);
      if (font) {
        font.setAttribute('facename', $('pFacename').value || 'Verdana');
        font.setAttribute('height', String(Math.round(clamp(numVal('pSize', 9), 2, 300) * 100)));
        font.setAttribute('width', String(Math.round(clamp(numVal('pWidthScale', 100), 5, 500) * 100)));
        let st = 0;
        if ($('pBold').checked) st |= 1;
        if ($('pItalic').checked) st |= 2;
        font.setAttribute('style', String(st));
        font.setAttribute('italic', $('pItalic').checked ? '1' : '0');
        font.setAttribute('underline', $('pUnderline').checked ? '1' : '0');
        font.setAttribute('steikeout', $('pStrike').checked ? '1' : '0');
        if ($('pBlackGround') && $('pBlackGround').checked) {
          // 黑底白字
          font.setAttribute('color', '255,255,255');
          font.setAttribute('bkcolor', '0,0,0');
        } else {
          font.setAttribute('color', hexToRgb($('pColor').value));
          font.setAttribute('bkcolor', '255,255,255');
        }
      }
      const hAlign = $('pHAlign').value;
      if (textEl) {
        textEl.setAttribute('type', $('pTextType').value);
        textEl.setAttribute('align', hAlign);
        textEl.setAttribute('spactype', $('pSpacetype') ? $('pSpacetype').value : '0');
        textEl.setAttribute('textposition', $('pDock') ? $('pDock').value : '0');
        textEl.setAttribute('cut', $('pCut') ? $('pCut').value : '0');
        textEl.setAttribute('circr', String(Math.round(MM2U(Math.max(0, numVal('pCircR', 0))))));
        textEl.setAttribute('circstart', String(Math.round(clamp(numVal('pCircStart', 0), 0, 360))));
        textEl.setAttribute('circradian', String(Math.round(clamp(numVal('pCircArc', 360), 1, 360))));
        textEl.setAttribute('circway', $('pCircWay') ? $('pCircWay').value : '0');
        textEl.setAttribute('circtw', $('pCircTw') ? $('pCircTw').value : '0');
        textEl.setAttribute('template', $('pTpl').checked ? '1' : '0');
        textEl.setAttribute('templtestr', $('pTplStr').value);
      }
      el.setAttribute('halign', hAlign);
      el.setAttribute('tvalign', $('pVAlign').value);
    } else if (type === 'drawbarcode') {
      const bar = el.getElementsByTagName('barcode')[0];
      const opt1 = el.getElementsByTagName('baroption')[0];
      const opt2 = el.getElementsByTagName('baroption2')[0];
      if ($('pBarVar') && vid != null) S.doc.setVarText(vid, $('pBarVar').value);
      if (bar) {
        const btypeNew = $('pBType').value;
        bar.setAttribute('btype', btypeNew);
        const xmm = clamp(numVal('pBarWidth', 0.25), 0.01, 2.5);
        bar.setAttribute('barwidth', String(Math.max(20, Math.round(xmm / 0.000254))));
        bar.setAttribute('radio', String(Math.round(clamp(numVal('pRadio', 3), 1.5, 5) * 100)));
        bar.setAttribute('high', String(Math.max(50, MM2U(clamp(numVal('pBarHigh', 5), 0.5, 300)))));
        // 二维条码（QR）不显示可读字符
        bar.setAttribute('readable', (btypeNew === '10' || !$('pReadable').checked) ? '0' : '3');
        bar.setAttribute('ralign', $('pRAlign').value);
        bar.setAttribute('ready', String(MM2U(numVal('pReady', 1))));
        bar.setAttribute('templet', $('pBarTpl').checked ? '1' : '0');
        bar.setAttribute('templtestr', $('pBarTplStr').value);
        bar.setAttribute('qrecc', '');
        bar.setAttribute('reduction', String(clamp(parseInt($('pReduction') ? $('pReduction').value : '0', 10) || 0, 0, 50)));
      }
      if (opt1) {
        opt1.setAttribute('stchar', ($('pStChar') && $('pStChar').checked) ? '1' : '0');
        opt1.setAttribute('codabarschar', String(Math.max(0, 'ABCD'.indexOf($('pCodaS') ? $('pCodaS').value : 'A'))));
        opt1.setAttribute('codabarechar', String(Math.max(0, 'ABCD'.indexOf($('pCodaE') ? $('pCodaE').value : 'A'))));
      }
      if (opt2) {
        const idx = ['L', 'M', 'Q', 'H'].indexOf($('pQrEcc').value);
        opt2.setAttribute('qrecc', String(idx < 0 ? 1 : idx));
        opt2.setAttribute('qrver', String(clamp(parseInt($('pQrVer') ? $('pQrVer').value : '0', 10) || 0, 0, 40)));
      }
    } else if (type === 'drawline' || type === 'drawrect' || type === 'drawellipse') {
      el.setAttribute('color', hexToRgb($('pShapeColor').value));
      el.setAttribute('linewidth', String(Math.max(0, MM2U(clamp(numVal('pLineWidth', 0.2), 0, 10)))));
      el.setAttribute('linetype', String(clamp(parseInt($('pLineType') ? $('pLineType').value : '0', 10) || 0, 0, 4)));
      if (type === 'drawrect') {
        const isRound = $('pRectShape') && $('pRectShape').value === '1';
        el.setAttribute('roundness', isRound ? String(Math.round(MM2U(Math.max(0, numVal('pRoundness', 0))))) : '0');
      }
      if (type !== 'drawline') {
        el.setAttribute('fill', $('pFill').checked ? '1' : '0');
        el.setAttribute('fillcolor', hexToRgb($('pFillColor').value));
      }
    }
  }
  function applyProps(id, type) {
    const xmlBefore = S.doc.serialize();
    try {
      writeProps(id, type);
      validateBarcodes();
    } catch (err) {
      restoreFromXml(xmlBefore);
      toast(err.message || String(err), true);
      return false;
    }
    commit();
    toast('属性已应用');
    return true;
  }

  // ---------- 标签格式对话框 ----------
  function openLabelFormatDialog() {
    const size = S.doc.labelSize(), l = S.doc.labelEl(), p = S.doc.pageEl(), f = S.doc.formEl();
    const v = (el, k, d) => parseFloat(attr(el, k, d)) || 0;
    const rows = l ? parseInt(attr(l, 'rows', '1'), 10) || 1 : 1;
    const cols = l ? parseInt(attr(l, 'cols', '1'), 10) || 1 : 1;
    const corner = f ? (parseInt(attr(f, 'corner', '1'), 10) || 0) : 1;
    const hole = f ? (parseInt(attr(f, 'hole', '0'), 10) || 0) : 0;
    const holeSizeU = f ? v(f, 'holesize', 0) : 0;
    const pi = S.doc.paperInfo ? S.doc.paperInfo() : { size: 9, atuoset: 0, width: 0, height: 0, color: '255,255,255' };
    const manual = pi.atuoset === 1 || pi.size === 256;
    const colGapU = l ? v(l, 'colgap', 300) : 300, rowGapU = l ? v(l, 'rowgap', 200) : 200;
    const plU = p ? v(p, 'left', 100) : 100, ptU = p ? v(p, 'top', 0) : 0;
    const prU = p ? v(p, 'right', 100) : 100, pbU = p ? v(p, 'bottom', 0) : 0;
    const dirVal = p ? (parseInt(attr(p, 'direction', '0'), 10) || 0) : 0;
    const hasDir = !!(p && p.hasAttribute('direction'));
    const paperW = (pi.width > 0 ? pi.width : size.w) / 100, paperH = (pi.height > 0 ? pi.height : size.h) / 100;
    const paperColorHex = rgbToHex(pi.color || '255,255,255');
    const orig = { w: size.w, h: size.h, cols, rows, colgap: colGapU, rowgap: rowGapU, corner, hole, holesize: holeSizeU, pl: plU, pt: ptU, pr: prU, pb: pbU, vr: S.viewRotate, dir: dirVal, hasDir, manual, pi };
    const body = '<div class="dlg-grid">'
      + '<label>标签宽 (mm)</label><input type="number" id="lfW" step="0.1" min="1" value="' + (size.w / 100).toFixed(2) + '">'
      + '<label>标签高 (mm)</label><input type="number" id="lfH" step="0.1" min="1" value="' + (size.h / 100).toFixed(2) + '">'
      + '<label>列数 / 行数</label><div class="inline"><input type="number" id="lfCols" step="1" min="1" max="30" value="' + cols + '"> 列 × <input type="number" id="lfRows" step="1" min="1" max="30" value="' + rows + '"> 行</div>'
      + '<label>水平间距 (mm)</label><input type="number" id="lfColGap" step="0.1" min="0" value="' + (colGapU / 100).toFixed(2) + '">'
      + '<label>垂直间距 (mm)</label><input type="number" id="lfRowGap" step="0.1" min="0" value="' + (rowGapU / 100).toFixed(2) + '">'
      + '<label>标签形状</label><select id="lfShape">' + optList([[0, '直角矩形'], [1, '圆角矩形'], [2, '圆形（宽高为直径）']], clamp(corner, 0, 2)) + '</select>'
      + '<label>孔洞</label><div class="inline"><select id="lfHole">' + optList([[0, '无'], [1, '圆洞']], hole > 0 ? 1 : 0) + '</select><input type="number" id="lfHoleSize" step="0.1" min="0" step="0.5" value="' + (holeSizeU / 100).toFixed(2) + '" title="孔洞大小"> mm</div>'
      + '<label>边空 左 / 上</label><div class="inline"><input type="number" id="lfPL" step="0.1" min="0" value="' + (plU / 100).toFixed(2) + '"> 左 <input type="number" id="lfPT" step="0.1" min="0" value="' + (ptU / 100).toFixed(2) + '"> 上 (mm)</div>'
      + '<label>边空 右 / 下</label><div class="inline"><input type="number" id="lfPR" step="0.1" min="0" value="' + (prU / 100).toFixed(2) + '"> 右 <input type="number" id="lfPB" step="0.1" min="0" value="' + (pbU / 100).toFixed(2) + '"> 下 (mm)</div>'
      + '<label>纸张（标签纸）</label><select id="lfPaper">' + optList([[0, 'A4（自动）'], [1, '自定义（手动设置）']], manual ? 1 : 0) + '</select>'
      + '<label>纸张宽 / 高 (mm)</label><div class="inline"><input type="number" id="lfPaperW" step="0.1" min="1" value="' + paperW.toFixed(2) + '"> × <input type="number" id="lfPaperH" step="0.1" min="1" value="' + paperH.toFixed(2) + '"></div>'
      + '<label>纸张颜色 / 方向</label><div class="inline"><input type="color" id="lfPaperColor" value="' + paperColorHex + '"><select id="lfPaperDir">' + optList([[0, '纵向'], [1, '横向']], dirVal) + '</select></div>'
      + '<label>标签视图旋转</label><select id="lfRot">' + optList([[0, '0°（正常）'], [90, '90°'], [180, '180°'], [270, '270°']], S.viewRotate) + '</select>'
      + '</div><div class="dlg-tip">纸张（标签纸）是卷筒/衬底的尺寸，通常比标签宽（例如 100mm 标签配 102mm 衬纸）；<b>修改标签宽高不会改动纸张尺寸</b>，只有在这里明确修改“纸张宽 / 高”才会写入。未改动的项目不会重写原文件属性，方便“打开原标签 → 只改字符 → 另存为”。</div>';
    openModal({
      title: '标签格式设置（标签 / 页面）', bodyHtml: body, width: 580,
      buttons: [
        { label: '确定', primary: true, onClick: () => {
            const W = numVal('lfW', NaN), H = numVal('lfH', NaN);
            if (!isFinite(W) || !isFinite(H) || W <= 0 || H <= 0) { toast('标签宽高必须大于 0', true); return false; }
            const near = (a, b) => Math.abs(a - b) < 1; // 显示保留两位小数，<0.01mm 误差视为未改动
            const colsN = clamp(parseInt($('lfCols').value, 10) || 1, 1, 30), rowsN = clamp(parseInt($('lfRows').value, 10) || 1, 1, 30);
            let changed = false;
            // 1) 标签：只写发生变化的字段
            const lf = {};
            const wU = MM2U(W), hU = MM2U(H);
            if (!near(wU, orig.w)) lf.w = wU;
            if (!near(hU, orig.h)) lf.h = hU;
            if (colsN !== orig.cols) lf.cols = colsN;
            if (rowsN !== orig.rows) lf.rows = rowsN;
            const cgU = MM2U(Math.max(0, numVal('lfColGap', 0))), rgU = MM2U(Math.max(0, numVal('lfRowGap', 0)));
            if (!near(cgU, orig.colgap)) lf.colgap = cgU;
            if (!near(rgU, orig.rowgap)) lf.rowgap = rgU;
            if (Object.keys(lf).length) { S.doc.setLabelFormat(lf); changed = true; }
            // 2) 页面边空/旋转/方向：只写变化的字段
            const pg = {};
            const nl = MM2U(Math.max(0, numVal('lfPL', 0))), nt = MM2U(Math.max(0, numVal('lfPT', 0)));
            const nr = MM2U(Math.max(0, numVal('lfPR', 0))), nb = MM2U(Math.max(0, numVal('lfPB', 0)));
            if (!near(nl, orig.pl)) pg.left = nl;
            if (!near(nt, orig.pt)) pg.top = nt;
            if (!near(nr, orig.pr)) pg.right = nr;
            if (!near(nb, orig.pb)) pg.bottom = nb;
            const newRot = parseInt($('lfRot').value, 10) || 0;
            if (newRot !== orig.vr) pg.viewrotate = newRot;
            const newDir = parseInt($('lfPaperDir').value, 10) || 0;
            if (newDir !== orig.dir || (!orig.hasDir && newDir !== 0)) pg.direction = newDir;
            if (Object.keys(pg).length) { S.doc.setPage(pg); changed = true; }
            // 3) 标签形状/孔洞
            const fm = {};
            const newCorner = parseInt($('lfShape').value, 10) || 0;
            if (newCorner !== orig.corner) fm.corner = newCorner;
            const newHole = parseInt($('lfHole').value, 10) || 0;
            if (newHole !== orig.hole) fm.hole = newHole;
            const hsU = MM2U(Math.max(0, numVal('lfHoleSize', 0)));
            if (!near(hsU, orig.holesize)) fm.holesize = hsU;
            if (Object.keys(fm).length) { S.doc.setForm(fm); changed = true; }
            // 4) 纸张：只有切换了“自动/手动”或明确改了纸张宽高/颜色才写
            const manualNow = $('lfPaper').value === '1';
            const newColor = hexToRgb($('lfPaperColor').value);
            const pp = {};
            if (orig.manual !== manualNow) {
              if (manualNow) {
                pp.size = 256; pp.atuoset = 1;
                pp.width = MM2U(numVal('lfPaperW', paperW) > 0 ? numVal('lfPaperW', paperW) : paperW);
                pp.height = MM2U(numVal('lfPaperH', paperH) > 0 ? numVal('lfPaperH', paperH) : paperH);
              } else { pp.size = 9; pp.atuoset = 0; }
            } else if (manualNow) {
              const pwU = MM2U(numVal('lfPaperW', 0)), phU = MM2U(numVal('lfPaperH', 0));
              if (pwU > 0 && !near(pwU, orig.pi.width)) pp.width = pwU;
              if (phU > 0 && !near(phU, orig.pi.height)) pp.height = phU;
            }
            if ((newColor || '') !== (orig.pi.color || '255,255,255')) pp.color = newColor;
            if (Object.keys(pp).length) { S.doc.setPaper(pp); changed = true; }
            if (!changed) { toast('标签格式未修改'); return; }
            const prevVr = S.viewRotate;
            S.viewRotate = newRot;
            if (prevVr !== newRot) render();
            commit();
            toast('标签格式已更新');
          } },
        { label: '取消' }
      ]
    });
  }

  // ---------- 外观设置（主题 / 二次元背景） ----------
  function openAppearanceDialog() {
    const custom0 = loadCustomBg();
    const origTheme = S.theme;
    const origAp = Object.assign({}, DEFAULT_APPEARANCE, S.settings.appearance || {});
    origAp.carouselIds = Array.isArray(origAp.carouselIds) ? origAp.carouselIds.slice() : BG_ALL_IDS.slice();
    const ap = Object.assign({}, origAp, { carouselIds: origAp.carouselIds.slice() });
    let previewTheme = origTheme;
    let tempCustom = custom0;
    let committed = false;

    const themeCards = Object.keys(THEMES).map((t) => {
      const sw = THEME_SWATCH[t] || ['#2563eb', '#eef2f7'];
      const swStyle = 'background: linear-gradient(135deg, ' + sw[0] + ' 0 50%, ' + sw[1] + ' 50% 100%)';
      return '<label class="ap-theme-card' + (t === origTheme ? ' active' : '') + '" data-theme="' + t + '">'
        + '<input type="radio" name="apTheme" value="' + t + '"' + (t === origTheme ? ' checked' : '') + '>'
        + '<span class="ap-swatch" style="' + swStyle + '"></span>' + THEMES[t] + '</label>';
    }).join('');

    const slideCards = BG_BUILTINS.map((b) => {
      const checked = ap.carouselIds.indexOf(b.id) >= 0;
      return '<label class="ap-slide' + (checked ? ' active' : '') + '" data-id="' + b.id + '" title="' + b.name + '">'
        + '<input type="checkbox" data-id="' + b.id + '"' + (checked ? ' checked' : '') + '>'
        + '<span class="ap-thumb" style="background-image:url(\'' + b.file + '\')"></span>'
        + '<span class="ap-sname">' + b.name + '</span></label>';
    }).join('');
    const customChecked = !!(tempCustom && ap.carouselIds.indexOf('custom') >= 0);
    const customCard = '<label class="ap-slide' + (customChecked ? ' active' : '') + (tempCustom ? '' : ' disabled') + '" data-id="custom" id="apSlideCustom" title="自定义本地图片">'
      + '<input type="checkbox" data-id="custom" id="apCustomChk"' + (customChecked ? ' checked' : '') + (tempCustom ? '' : ' disabled') + '>'
      + '<span class="ap-thumb" id="apCustomThumb" style="background-image:none"></span>'
      + '<span class="ap-sname">自定义图片</span></label>';

    const origLang = currentLang();
    const body = '<div class="ap-section" id="apLangSection">'
      + '<div class="ap-h">界面语言<span class="ap-note">默认中文；切换后整个界面（菜单、工具栏、对话框、提示）使用所选语言</span></div>'
      + '<div class="ap-row"><label>语言</label><select id="apLang">'
      + optList([['zh', '中文（默认）'], ['en', 'English']], origLang)
      + '</select></div>'
      + '<div class="dlg-tip" style="margin-top:2px">当前版本内置简体中文与 English；设置保存在本机，不上传网络。</div>'
      + '</div>'
      + '<div class="ap-section">'
      + '<div class="ap-h">界面主题</div>'
      + '<div class="ap-themes" id="apThemes">' + themeCards + '</div>'
      + '</div>'
      + '<div class="ap-section" id="apBgSection">'
      + '<div class="ap-h">二次元主题背景<span class="ap-note">仅在“二次元·花火”主题显示，不会进入标签画布、打印或导出</span></div>'
      + '<div class="ap-row"><label>背景图</label><select id="apBg">'
      + optList([['carousel', '轮播（壁纸模式 · 默认花火方案）'], ['hanabi', '花火·祭典（单张）'], ['custom', '自定义本地图片'], ['none', '无背景（纯色）']], ap.background)
      + '</select></div>'
      + '<div class="ap-row"><label>预览</label><div class="ap-preview" id="apPreview"></div></div>'
      + '<div class="ap-carousel-box" id="apCarouselBox">'
      + '<div class="ap-subh">轮播图片选择 <span class="ap-note">勾选要轮播的背景（默认花火五张全选）</span></div>'
      + '<div class="ap-slides" id="apSlides">' + slideCards + customCard + '</div>'
      + '<div class="ap-row"><label>每张停留</label><div class="ap-range"><input type="range" id="apInterval" min="3" max="120" step="1" value="' + clamp(Math.round(ap.interval), 3, 120) + '"><span class="ap-val" id="apIntervalVal">' + clamp(Math.round(ap.interval), 3, 120) + ' 秒</span></div></div>'
      + '<div class="ap-row"><label>过渡时间</label><div class="ap-range"><input type="range" id="apTransition" min="0.3" max="3" step="0.1" value="' + clamp(Number(ap.transition) || 1.6, 0.3, 3).toFixed(1) + '"><span class="ap-val" id="apTransitionVal">' + clamp(Number(ap.transition) || 1.6, 0.3, 3).toFixed(1) + ' 秒</span></div></div>'
      + '<div class="ap-row"><label>过渡效果</label><select id="apEffect">' + optList([['zoom', '沉浸式缩放淡入（壁纸引擎风格）'], ['fade', '柔和淡入淡出']], ap.effect) + '</select></div>'
      + '<div class="ap-btn-row"><button class="btn" id="apNext" type="button">立即切换下一张</button><span class="ap-note" id="apCarouselInfo"></span></div>'
      + '</div>'
      + '<div class="ap-row"><label>不透明度</label><div class="ap-range"><input type="range" id="apOpacity" min="0" max="60" step="1" value="' + clamp(Math.round(ap.opacity), 0, 60) + '"><span class="ap-val" id="apOpacityVal">' + clamp(Math.round(ap.opacity), 0, 60) + '%</span></div></div>'
      + '<div class="ap-row"><label>模糊</label><div class="ap-range"><input type="range" id="apBlur" min="0" max="12" step="1" value="' + clamp(Math.round(ap.blur), 0, 12) + '"><span class="ap-val" id="apBlurVal">' + clamp(Math.round(ap.blur), 0, 12) + ' px</span></div></div>'
      + '<div class="ap-btn-row"><button class="btn" id="apPick" type="button">选择本地图片…</button><button class="btn" id="apClearCustom" type="button">清除自定义图片</button><input type="file" id="apFile" accept="image/*" hidden></div>'
      + '<div class="dlg-tip" style="margin-top:2px">默认方案为 5 张原创花火插画自动轮播（每张停留 45 秒、过渡 1.6 秒，沉浸式缩放淡入，与当前默认主题设置一致）。也可以只勾选喜欢的几张，或导入本地图片一起轮播；保存时会自动压缩后仅存本机，不上传网络。</div>'
      + '</div>'
      + '<div class="ap-section" id="apPaperSection">'
      + '<div class="ap-h">画布纸张<span class="ap-note">仅编辑界面预览透明效果，打印 / 导出仍为不透明白纸</span></div>'
      + '<div class="ap-row"><label>纸张透明度</label><div class="ap-range"><input type="range" id="apPaper" min="0" max="100" step="1" value="' + clamp(Math.round(Number.isFinite(Number(ap.paperTransparency)) ? Number(ap.paperTransparency) : 50), 0, 100) + '"><span class="ap-val" id="apPaperVal">' + clamp(Math.round(Number.isFinite(Number(ap.paperTransparency)) ? Number(ap.paperTransparency) : 50), 0, 100) + '%</span></div></div>'
      + '<div class="dlg-tip" style="margin-top:2px">默认 50% 半透明：中间的标签纸张能透出界面背景（花火壁纸更通透），文字与条码仍保持清晰；0% 完全不透明，100% 完全透明。</div>'
      + '</div>';

    openModal({
      title: currentLang() === 'en' ? 'Settings' : '设置/Settings', bodyHtml: body, width: 620,
      onClose: () => {
        if (!committed) { document.body.dataset.theme = origTheme; applyAppearance(origAp); }
      },
      buttons: [
        { label: '确定', primary: true, onClick: () => {
            if (ap.background === 'custom' && !tempCustom) ap.background = 'hanabi';
            let ids = (ap.carouselIds || []).filter((id) => id === 'custom' ? !!tempCustom : BG_ALL_IDS.indexOf(id) >= 0);
            if (!ids.length) ids = BG_ALL_IDS.slice();
            const chosenLang = ($('apLang') && $('apLang').value === 'en') ? 'en' : 'zh';
            S.settings.appearance = {
              background: ap.background, opacity: Number(ap.opacity) || 0, blur: Number(ap.blur) || 0,
              interval: clamp(Number(ap.interval) || 10, 3, 120),
              transition: clamp(Number(ap.transition) || 1.6, 0.3, 3),
              effect: ap.effect === 'fade' ? 'fade' : 'zoom',
              paperTransparency: clamp(Math.round(Number.isFinite(Number(ap.paperTransparency)) ? Number(ap.paperTransparency) : 50), 0, 100),
              carouselIds: ids
            };
            S.settings.lang = chosenLang;
            if (tempCustom !== custom0) saveCustomBg(tempCustom);
            S.theme = previewTheme;
            document.body.dataset.theme = S.theme;
            try { localStorage.setItem('labeltest.theme', S.theme); } catch (_) {}
            committed = true;
            applyAppearance();
            applyLanguage(chosenLang);
            saveSettings();
            toast('外观设置已保存');
            return true;
          } },
        { label: '取消' }
      ],
      onReady: () => {
        const bgSel = $('apBg'), previewEl = $('apPreview'), opInp = $('apOpacity'), blInp = $('apBlur');
        const clearBtn = $('apClearCustom'), pickBtn = $('apPick'), fileInp = $('apFile');
        const carouselBox = $('apCarouselBox'), slidesEl = $('apSlides');
        const intInp = $('apInterval'), trInp = $('apTransition'), effSel = $('apEffect'), nextBtn = $('apNext'), infoEl = $('apCarouselInfo');
        const paperInp = $('apPaper');
        const bgOptCustom = bgSel.querySelector('option[value="custom"]');
        let previewStep = 0;
        if (bgOptCustom) bgOptCustom.textContent = tempCustom ? '自定义本地图片（已保存）' : '自定义本地图片（未选择）';
        const refreshBtns = () => { if (clearBtn) clearBtn.disabled = !tempCustom; };
        const checkedIds = () => {
          const ids = [];
          slidesEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => { if (cb.checked && !cb.disabled) ids.push(cb.dataset.id); });
          return ids;
        };
        const refreshSlideCards = () => {
          slidesEl.querySelectorAll('.ap-slide').forEach((card) => {
            const cb = card.querySelector('input[type="checkbox"]'); if (!cb) return;
            if (card.dataset.id === 'custom') { cb.disabled = !tempCustom; card.classList.toggle('disabled', !tempCustom); }
            card.classList.toggle('active', cb.checked && !cb.disabled);
          });
          const thumb = $('apCustomThumb');
          if (thumb) thumb.style.backgroundImage = tempCustom ? _bgCssUrl(tempCustom) : 'none';
        };
        const refreshMode = () => {
          const isCarousel = bgSel.value === 'carousel';
          if (carouselBox) carouselBox.classList.toggle('ap-hide', !isCarousel);
          if (nextBtn) nextBtn.disabled = !(isCarousel && previewTheme === 'anime');
          if (infoEl) {
            const n = checkedIds().length;
            infoEl.textContent = isCarousel ? ('已选 ' + n + ' 张 · 每张停留 ' + ap.interval + ' 秒 · 过渡 ' + Number(ap.transition).toFixed(1) + ' 秒' + (n <= 1 ? '（仅 1 张时不轮换）' : '')) : '';
          }
        };
        const refreshPreview = (overrideUrl) => {
          let url = overrideUrl != null ? overrideUrl : '';
          if (overrideUrl == null) {
            if (bgSel.value === 'carousel') {
              const urls = bgUrlsFor(Object.assign({}, ap, { carouselIds: checkedIds() }), tempCustom);
              url = urls.length ? urls[0] : '';
            } else {
              url = bgImageFor(bgSel.value, tempCustom);
            }
          }
          previewEl.style.backgroundImage = url ? _bgCssUrl(url) : 'linear-gradient(135deg, #2a1633, #4a1c3a)';
        };
        const syncApFromUi = () => {
          ap.background = bgSel.value;
          ap.opacity = clamp(parseInt(opInp.value, 10) || 0, 0, 60);
          ap.blur = clamp(parseInt(blInp.value, 10) || 0, 0, 12);
          ap.interval = clamp(parseFloat(intInp.value) || 10, 3, 120);
          ap.transition = clamp(parseFloat(trInp.value) || 1.6, 0.3, 3);
          ap.effect = effSel.value === 'fade' ? 'fade' : 'zoom';
          ap.paperTransparency = clamp(parseInt(paperInp.value, 10) || 0, 0, 100);
          ap.carouselIds = checkedIds();
        };
        const doPreview = () => {
          syncApFromUi();
          document.body.dataset.theme = previewTheme;
          applyAppearance(Object.assign({}, ap, { carouselIds: ap.carouselIds.slice(), customImage: tempCustom }));
          refreshSlideCards();
          refreshMode();
          refreshPreview();
        };
        // 主题卡片
        document.querySelectorAll('#apThemes .ap-theme-card').forEach((card) => {
          card.addEventListener('click', () => {
            previewTheme = card.dataset.theme;
            document.querySelectorAll('#apThemes .ap-theme-card').forEach((c) => c.classList.toggle('active', c === card));
            const radio = card.querySelector('input'); if (radio) radio.checked = true;
            doPreview();
          });
        });
        bgSel.addEventListener('change', () => { previewStep = 0; doPreview(); });
        const onOpacity = () => { ap.opacity = clamp(parseInt(opInp.value, 10) || 0, 0, 60); $('apOpacityVal').textContent = ap.opacity + '%'; doPreview(); };
        opInp.addEventListener('input', onOpacity);
        const onBlur = () => { ap.blur = clamp(parseInt(blInp.value, 10) || 0, 0, 12); $('apBlurVal').textContent = ap.blur + ' px'; doPreview(); };
        blInp.addEventListener('input', onBlur);
        paperInp.addEventListener('input', () => {
          ap.paperTransparency = clamp(parseInt(paperInp.value, 10) || 0, 0, 100);
          $('apPaperVal').textContent = ap.paperTransparency + '%';
          doPreview();
        });
        intInp.addEventListener('input', () => {
          ap.interval = clamp(parseInt(intInp.value, 10) || 10, 3, 120);
          $('apIntervalVal').textContent = ap.interval + ' 秒';
          doPreview();
        });
        trInp.addEventListener('input', () => {
          ap.transition = clamp(parseFloat(trInp.value) || 1.6, 0.3, 3);
          $('apTransitionVal').textContent = ap.transition.toFixed(1) + ' 秒';
          doPreview();
        });
        effSel.addEventListener('change', () => { doPreview(); });
        slidesEl.addEventListener('change', (e) => {
          const cb = e.target;
          if (!cb || cb.type !== 'checkbox') return;
          if (!cb.checked) {
            const any = Array.from(slidesEl.querySelectorAll('input[type="checkbox"]')).some((x) => x.checked && !x.disabled);
            if (!any) { cb.checked = true; toast('轮播至少保留一张图片', true); }
          }
          previewStep = 0;
          doPreview();
        });
        nextBtn.addEventListener('click', () => {
          if (bgSel.value !== 'carousel') return;
          syncApFromUi();
          refreshMode();
          const urls = bgUrlsFor(Object.assign({}, ap, { carouselIds: ap.carouselIds }), tempCustom);
          if (!urls.length) return;
          if (previewTheme === 'anime' && _bg.slides.length > 1) {
            const cur = bgCarouselNext(true);
            refreshPreview(cur || urls[0]);
          } else {
            previewStep = (previewStep + 1) % urls.length;
            refreshPreview(urls[previewStep]);
          }
        });
        pickBtn.addEventListener('click', () => fileInp.click());
        clearBtn.addEventListener('click', () => {
          tempCustom = '';
          const customChk = $('apCustomChk');
          if (customChk) { customChk.checked = false; customChk.disabled = true; }
          if (bgSel.value === 'custom') { bgSel.value = 'hanabi'; ap.background = 'hanabi'; }
          if (bgOptCustom) bgOptCustom.textContent = '自定义本地图片（未选择）';
          previewStep = 0;
          refreshBtns(); doPreview();
        });
        fileInp.addEventListener('change', () => {
          const f = fileInp.files && fileInp.files[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = () => {
            const img = new Image();
            img.onload = () => {
              const maxSide = 1920;
              const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
              const cw = Math.max(1, Math.round((img.naturalWidth || maxSide) * scale));
              const ch = Math.max(1, Math.round((img.naturalHeight || 1080) * scale));
              const c = document.createElement('canvas'); c.width = cw; c.height = ch;
              const g = c.getContext('2d'); g.drawImage(img, 0, 0, cw, ch);
              let data = '';
              try { data = c.toDataURL('image/jpeg', 0.86); } catch (_) { data = ''; }
              if (!data) { toast('无法读取该图片', true); return; }
              tempCustom = data;
              const customChk = $('apCustomChk');
              if (customChk) customChk.disabled = false;
              if (bgSel.value === 'carousel') { if (customChk) customChk.checked = true; }
              else { bgSel.value = 'custom'; ap.background = 'custom'; }
              if (bgOptCustom) bgOptCustom.textContent = '自定义本地图片（已保存）';
              previewStep = 0;
              refreshBtns(); doPreview();
            };
            img.onerror = () => toast('图片格式不支持或文件已损坏', true);
            img.src = String(reader.result || '');
          };
          reader.onerror = () => toast('读取图片失败', true);
          reader.readAsDataURL(f);
          fileInp.value = '';
        });
        refreshBtns(); refreshSlideCards(); refreshMode(); refreshPreview();
      }
    });
  }

  // ---------- 系统选项 ----------
  function openSystemOptionsDialog() {
    const st = S.settings;
    let po = normalizePrintOffset(JSON.parse(JSON.stringify(st.printOffset || DEFAULT_PRINT_OFFSET())));
    const schemeOpts = () => po.schemes.map((s) => {
      const noI18n = s.name === '__default__' ? '' : ' data-no-i18n';
      return '<option value="' + esc(s.name) + '"' + (s.name === po.active ? ' selected' : '') + noI18n + '>' + esc(printSchemeLabel(s.name)) + '</option>';
    }).join('');
    const body = '<div class="dlg-grid">'
      + '<label>非打印对象·输出</label><div class="inline"><label><input type="checkbox" id="soOutput"' + (st.outputNoPrint ? ' checked' : '') + '> 输出非打印对象（打印 / 导出时包含勾选了“不打印输出”的对象）</label></div>'
      + '<label>非打印对象·选择</label><div class="inline"><label><input type="checkbox" id="soSkip"' + (st.skipNoPrintSelect ? ' checked' : '') + '> 不选中非打印对象（单击、框选、全选与 Tab 循环均跳过）</label></div>'
      + '<label>新建对象</label><div class="inline"><label><input type="checkbox" id="soAutoProps"' + (st.autoProps ? ' checked' : '') + '> 新建对象后自动打开属性页</label></div>'
      + '</div><div class="ap-h" style="margin-top:14px">打印校准偏移（仅系统打印）</div>'
      + '<div class="cal-grid">'
      + '<label>校准方案</label><select id="soOffsetScheme">' + schemeOpts() + '</select>'
      + '<label>方案名称</label><input type="text" id="soOffsetName" maxlength="40">'
      + '<label>X 偏移 (mm)</label><input type="number" id="soOffsetX" step="0.1" min="-30" max="30">'
      + '<label>Y 偏移 (mm)</label><input type="number" id="soOffsetY" step="0.1" min="-30" max="30">'
      + '</div>'
      + '<div class="inline" style="gap:8px;margin-top:8px"><button class="btn" id="soOffsetAdd" type="button">新建方案</button><button class="btn" id="soOffsetSave" type="button">保存当前方案</button><button class="btn danger" id="soOffsetDel" type="button">删除方案</button></div>'
      + '<div class="dlg-tip">正数向右/向下偏移，负数向左/向上偏移。偏移只作用于“打印 / 批量打印”，不改变模板，也不影响 PNG / PDF 导出。</div>'
      + '<div class="ap-h" style="margin-top:14px">Windows 文件关联（.lsdx）</div>'
      + '<div class="inline" style="gap:10px;align-items:center"><button class="btn" id="assocBtn" type="button">将 .lsdx 关联到 labeltest</button><span id="assocStatus" class="dlg-tip" style="margin:0">正在检测…</span></div>'
      + '<div class="dlg-tip">仅写入当前用户注册表 HKCU，双击 .lsdx 用本软件打开；不修改系统级关联，也不抢占 .xml 默认程序。</div>'
      + '<div class="dlg-tip">对标 LabelShop 标签格式设置·常规中的“输出非打印对象 / 不选中非打印对象 / 新建对象后自动打开属性页”。选项保存在本机，不写入模板文件。</div>';
    openModal({
      title: '系统选项', bodyHtml: body, width: 620,
      onReady: () => {
        const schemeSel = $('soOffsetScheme'), nameIn = $('soOffsetName'), xIn = $('soOffsetX'), yIn = $('soOffsetY');
        if (schemeSel && nameIn && xIn && yIn) {
          const findScheme = (name) => po.schemes.find((s) => s.name === name) || po.schemes[0];
          const loadSchemeInputs = (name) => {
            const s = findScheme(name);
            nameIn.value = printSchemeLabel(s.name); xIn.value = s.x; yIn.value = s.y;
          };
          const readInputs = () => {
            const rawName = String(nameIn.value || '').trim().slice(0, 40);
            const isDefaultLabel = rawName === '默认' || rawName === 'Default';
            return {
              name: rawName,
              internalName: (po.active === '__default__' && isDefaultLabel) ? '__default__' : rawName,
              x: clamp(Number(xIn.value) || 0, -30, 30),
              y: clamp(Number(yIn.value) || 0, -30, 30)
            };
          };
          const rerenderSchemes = (activeName) => {
            po.active = activeName;
            schemeSel.innerHTML = schemeOpts();
            loadSchemeInputs(activeName);
          };
          loadSchemeInputs(po.active);
          schemeSel.addEventListener('change', () => { po.active = schemeSel.value; loadSchemeInputs(po.active); });
          const addBtn = $('soOffsetAdd');
          if (addBtn) addBtn.addEventListener('click', () => {
            const cur = readInputs();
            let base = cur.internalName && cur.internalName !== '__default__' ? cur.internalName : (currentLang() === 'en' ? 'Calibration' : '校准方案');
            let name = base, n = 2;
            while (po.schemes.some((s) => s.name === name)) name = base + ' (' + (n++) + ')';
            po.schemes.push({ name: name, x: cur.x, y: cur.y });
            po.active = name;
            rerenderSchemes(name);
            toast('已新建打印校准方案：' + printSchemeLabel(name));
          });
          const saveBtn = $('soOffsetSave');
          if (saveBtn) saveBtn.addEventListener('click', () => {
            const cur = readInputs();
            if (!cur.internalName) { toast('方案名称不能为空', true); return; }
            const oldName = po.active;
            if (cur.internalName !== oldName && po.schemes.some((s) => s.name === cur.internalName)) { toast('方案名称已存在', true); return; }
            const s = findScheme(oldName);
            s.name = cur.internalName; s.x = cur.x; s.y = cur.y;
            po.active = s.name;
            rerenderSchemes(s.name);
            toast('已保存打印校准方案：' + printSchemeLabel(s.name));
          });
          const delBtn = $('soOffsetDel');
          if (delBtn) delBtn.addEventListener('click', () => {
            if (po.schemes.length <= 1) { toast('至少保留一个校准方案', true); return; }
            const idx = po.schemes.findIndex((s) => s.name === po.active);
            if (idx >= 0) po.schemes.splice(idx, 1);
            const next = po.schemes[Math.max(0, idx - 1)] || po.schemes[0];
            rerenderSchemes(next.name);
            toast('已删除当前校准方案');
          });
          // “确定”时把当前输入写回当前方案，避免改了偏移但忘记点“保存当前方案”
          po._capture = () => {
            const cur = readInputs();
            const s = findScheme(po.active);
            if (cur.internalName && (cur.internalName === s.name || !po.schemes.some((it) => it.name === cur.internalName))) {
              s.name = cur.internalName; s.x = cur.x; s.y = cur.y; po.active = cur.name ? cur.internalName : po.active;
            } else { s.x = cur.x; s.y = cur.y; }
          };
        }
        const statusEl = $('assocStatus'), btn = $('assocBtn');
        if (!statusEl || !btn) return;
        const refreshAssoc = async () => {
          if (!statusEl.isConnected) return;
          let st = null;
          try { st = lt.assocStatus ? await lt.assocStatus() : null; } catch (_) { st = null; }
          if (!statusEl.isConnected) return;
          if (st && st.supported) {
            statusEl.innerHTML = st.registered
              ? '当前已关联：<b>' + esc(st.exe) + '</b>'
              : '当前未关联（点击左侧按钮写入当前用户注册表）';
          } else {
            statusEl.textContent = '仅打包版 labeltest 可用（当前为开发/测试环境）';
          }
        };
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            const r = await lt.assocRegister();
            if (r && r.ok) toast('已关联 .lsdx 到 labeltest');
            else toast('关联失败：' + ((r && r.error) || '未知错误'), true);
          } catch (err) { toast('关联失败：' + (err && err.message || err), true); }
          btn.disabled = false;
          await refreshAssoc();
        });
        refreshAssoc();
      },
      buttons: [
        { label: '确定', primary: true, onClick: () => {
            S.settings.outputNoPrint = $('soOutput').checked;
            S.settings.skipNoPrintSelect = $('soSkip').checked;
            S.settings.autoProps = $('soAutoProps').checked;
            if (typeof po._capture === 'function') po._capture();
            delete po._capture;
            S.settings.printOffset = normalizePrintOffset(po);
            saveSettings();
            if (S.settings.skipNoPrintSelect) {
              S.selected = S.selected.filter((id) => { const el = S.doc.objById(id); return el && el.getAttribute('noprint') !== '1'; });
            }
            refreshAll();
            toast('系统选项已保存');
          } },
        { label: '取消' }
      ]
    });
  }

  // ---------- 新建条幅 / 飘带 ----------
  function buildStreamerDoc(spec) {
    spec = spec || {};
    const width = Math.max(5, spec.width || 80), content = Math.max(5, spec.height || 40);
    const top = Math.max(0, spec.top || 0), bottom = Math.max(0, spec.bottom || 0);
    const left = Math.max(0, spec.left || 0);
    const cols = clamp(parseInt(spec.cols || 1, 10) || 1, 1, 30);
    const W = MM2U(width), H = MM2U(top + content + bottom);
    const topU = MM2U(top), chU = MM2U(content), botU = MM2U(bottom), leftU = MM2U(left);
    const bg = /^#[0-9a-fA-F]{6}$/.test(spec.bg || '') ? spec.bg : '#ffffff';
    const fg = /^#[0-9a-fA-F]{6}$/.test(spec.fg || '') ? spec.fg : '#000000';
    const doc = LabelLSDX.create(W, H);
    doc.setLabelFormat({ w: W, h: H, cols: cols, rows: 1, colgap: 0, rowgap: 0 });
    doc.setPaper({ size: 256, atuoset: 1, width: W, height: H, color: hexToRgb(bg) });
    // 背景（非白色时铺设整幅底色）
    if (bg.toLowerCase() !== '#ffffff') {
      const id = doc.addShape('rect', W / 2, H / 2);
      const el = doc.objById(id);
      el.setAttribute('left', '0'); el.setAttribute('top', '0'); el.setAttribute('right', String(Math.round(W))); el.setAttribute('bottom', String(Math.round(H)));
      el.setAttribute('fill', '1'); el.setAttribute('fillcolor', hexToRgb(bg)); el.setAttribute('color', hexToRgb(bg));
      el.setAttribute('linewidth', '0'); el.setAttribute('noborder', '1'); el.setAttribute('name', '条幅背景');
    }
    // 花边
    if (String(spec.style || '0') === '1') {
      const inset = 25;
      const id = doc.addShape('rect', W / 2, H / 2);
      const el = doc.objById(id);
      el.setAttribute('left', String(inset)); el.setAttribute('top', String(inset)); el.setAttribute('right', String(Math.round(W - inset))); el.setAttribute('bottom', String(Math.round(H - inset)));
      el.setAttribute('fill', '0'); el.setAttribute('linewidth', '25'); el.setAttribute('color', hexToRgb(fg)); el.setAttribute('name', '花边');
    }
    // 文字
    const tid = doc.addText(W / 2, topU + chU / 2);
    const tel = doc.objById(tid);
    tel.setAttribute('left', String(Math.round(leftU))); tel.setAttribute('top', String(Math.round(topU)));
    tel.setAttribute('right', String(Math.round(W - leftU))); tel.setAttribute('bottom', String(Math.round(topU + chU)));
    tel.setAttribute('halign', '1'); tel.setAttribute('tvalign', '2');
    const font = tel.getElementsByTagName('font')[0];
    if (font) {
      font.setAttribute('color', hexToRgb(fg));
      font.setAttribute('height', String(Math.round(clamp(chU * 0.72 / 35.2778 * 100, 200, 7200))));
    }
    const textEl = tel.getElementsByTagName('text')[0];
    if (textEl) { textEl.setAttribute('type', '0'); textEl.setAttribute('align', '1'); }
    if (String(spec.layout || '0') === '1') tel.setAttribute('rotation', '90');
    const vid = doc.varIdOfObj(tid);
    if (vid != null) doc.setVarText(vid, spec.text || '条幅文字');
    return doc;
  }
  function openStreamerDialog() {
    const body = '<div class="dlg-grid">'
      + '<label>条幅文字</label><input type="text" id="sfText" value="条幅文字">'
      + '<label>条幅宽度 (mm)</label><input type="number" id="sfW" step="1" min="5" value="80">'
      + '<label>内容高度 (mm)</label><input type="number" id="sfContent" step="1" min="5" value="40">'
      + '<label>顶部 / 底部留空 (mm)</label><div class="inline"><input type="number" id="sfTop" step="0.5" min="0" value="8"> 上 <input type="number" id="sfBottom" step="0.5" min="0" value="8"> 下</div>'
      + '<label>左右空白 (mm)</label><input type="number" id="sfLeft" step="0.5" min="0" value="6">'
      + '<label>联数（并排份数）</label><input type="number" id="sfCols" step="1" min="1" max="20" value="1">'
      + '<label>文字排列</label><select id="sfLayout">' + optList([[0, '水平排列'], [1, '垂直排列（旋转 90°）']], 0) + '</select>'
      + '<label>文字颜色 / 背景色</label><div class="inline"><input type="color" id="sfFg" value="#000000"><input type="color" id="sfBg" value="#ffffff"></div>'
      + '<label>花边样式</label><select id="sfStyle">' + optList([[0, '无花边'], [1, '矩形花边']], 0) + '</select>'
      + '</div><div class="dlg-tip">对标 LabelShop“新建条幅/飘带”：按“宽度 × (顶部留空 + 内容高度 + 底部留空)”创建长条标签，并生成居中文字对象（可再在属性页中调整字体/字号/颜色等）。</div>';
    openModal({
      title: '新建条幅 / 飘带', bodyHtml: body, width: 540,
      buttons: [
        { label: '确定', primary: true, onClick: async () => {
            // 先读取表单值：await confirmDiscard() 后模态框内容会被确认框替换
            const spec = {
              text: $('sfText').value || '条幅文字',
              width: numVal('sfW', 80), height: numVal('sfContent', 40),
              top: numVal('sfTop', 0), bottom: numVal('sfBottom', 0), left: numVal('sfLeft', 0),
              cols: parseInt($('sfCols').value, 10) || 1,
              layout: $('sfLayout').value, fg: $('sfFg').value, bg: $('sfBg').value, style: $('sfStyle').value
            };
            if (!(await confirmDiscard())) return false;
            const doc = buildStreamerDoc(spec);
            resetDoc(doc, '条幅.lsdx', null);
            setMode('select');
            fitView();
            toast('已新建条幅 / 飘带模板');
          } },
        { label: '取消' }
      ]
    });
  }

  // ---------- 帮助 / 关于 ----------
  function openHelpDialog() {
    const en = currentLang() === 'en';
    const rows = en ? [
      ['Ctrl+N / Ctrl+T / Ctrl+O / Ctrl+W', 'New tab / New tab / Open / Close current tab'],
      ['Ctrl+Tab / Ctrl+Shift+Tab', 'Switch to next / previous tab'],
      ['Ctrl+S / Ctrl+Shift+S', 'Save / Save As (.lsdx)'],
      ['Drag in label files', 'Drag .lsdx / .xml label files from File Explorer into the window; each opens as a tab (an already open file switches back to its tab)'],
      ['Drag images onto canvas', 'Drag PNG / JPG / GIF / BMP / WEBP images onto the canvas to insert a picture object; Undo can revert it'],
      ['Autosave / crash recovery', 'Unsaved changes are written to a local autosave after about 1 second; reopening after an abnormal exit offers recovery, and a normal save/discard clears it'],
      ['Ctrl+Z / Ctrl+Y', 'Undo / Redo (up to 120 steps)'],
      ['Ctrl+X / Ctrl+C / Ctrl+V / Del', 'Cut / Copy / Paste / Delete selected objects'],
      ['Ctrl+D', 'Duplicate selected objects in place (offset 1 mm)'],
      ['Ctrl+A', 'Select all objects'],
      ['Alt+Enter / Double-click object', 'Open the Object Properties dialog'],
      ['Arrow keys / Shift+Arrow keys', 'Move 0.1 mm / 1 mm'],
      ['Drag / Drag handles', 'Move objects / resize object box (hold Shift to lock horizontal or vertical movement)'],
      ['Shift+Click / Drag empty area', 'Multi-select / marquee select'],
      ['Tab / Shift+Tab', 'Cycle through objects'],
      ['Ctrl+G / Ctrl+U / Ctrl+L', 'Group / Ungroup / Lock or unlock'],
      ['Ctrl+B', 'Send to back (bottom layer)'],
      ['Ctrl+E', 'Export barcode images (PNG)'],
      ['Ctrl+ + / Ctrl+ - / Ctrl+Alt+0', 'Zoom in / Zoom out / Fit window'],
      ['Ctrl+Wheel', 'Zoom centered on the cursor'],
      ['F1', 'This help'],
      ['Esc', 'Cancel placement tool / Close dialog / Clear selection']
    ] : [
      ['Ctrl+N / Ctrl+T / Ctrl+O / Ctrl+W', '新建标签页 / 新建标签页 / 打开 / 关闭当前标签页'],
      ['Ctrl+Tab / Ctrl+Shift+Tab', '切换到下一个 / 上一个标签页'],
      ['Ctrl+S / Ctrl+Shift+S', '保存 / 另存为（.lsdx）'],
      ['拖入标签文件', '把 .lsdx / .xml 标签文件从资源管理器直接拖进窗口，每个文件打开为一个标签页（已打开的文件直接切回）'],
      ['拖入图片到画布', '把 PNG / JPG / GIF / BMP / WEBP 图片拖到画布内即可插入图片对象；撤销可恢复'],
      ['自动保存 / 崩溃恢复', '有未保存修改时约 1 秒自动写入本机自动保存，异常退出后再次打开会提示恢复；正常关闭并保存/放弃后自动清除'],
      ['Ctrl+Z / Ctrl+Y', '撤消 / 恢复（最多 120 步）'],
      ['Ctrl+X / Ctrl+C / Ctrl+V / Del', '剪切 / 复制 / 粘贴 / 删除选中对象'],
      ['Ctrl+D', '原地复制选中对象（偏移 1mm）'],
      ['Ctrl+A', '全选对象'],
      ['Alt+Enter / 双击对象', '打开对象属性对话框'],
      ['方向键 / Shift+方向键', '移动 0.1mm / 1mm'],
      ['拖拽 / 拖动手柄', '移动对象 / 调整对象框大小（Shift 拖拽可锁定水平或垂直）'],
      ['Shift+单击 / 空白处拖框', '多选 / 框选'],
      ['Tab / Shift+Tab', '依次循环选中对象'],
      ['Ctrl+G / Ctrl+U / Ctrl+L', '组合 / 取消组合 / 锁定或解锁'],
      ['Ctrl+B', '移到最后（最底层）'],
      ['Ctrl+E', '导出条码图片（PNG）'],
      ['Ctrl+ + / Ctrl+ - / Ctrl+Alt+0', '放大 / 缩小 / 撑满窗口'],
      ['Ctrl+滚轮', '以窗口中点为中心缩放'],
      ['F1', '本帮助'],
      ['Esc', '取消放置工具 / 关闭对话框 / 取消选择']
    ];
    const body = '<table class="dlg-table"><tr><th style="width:220px">' + (en ? 'Shortcut / Action' : '快捷键 / 操作') + '</th><th>' + (en ? 'Function' : '功能') + '</th></tr>'
      + rows.map((r) => '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>').join('')
      + '</table><div class="dlg-tip">' + (en
        ? 'labeltest Desktop is a clean-room rewrite: no account, licensing or network modules, fully offline.<br>Its .lsdx (XML) file format is compatible with LabelShop 6.x and can be opened and edited in both applications.'
        : 'labeltest 桌面版为 clean-room 重写实现：不包含账号、授权或联网模块，完全离线使用。<br>文件格式与 LabelShop 6.x 的 .lsdx（XML）兼容，可互相打开编辑。') + '</div>';
    openModal({ title: en ? 'Help — Shortcuts & Actions' : '帮助 — 快捷键与操作', bodyHtml: body, width: 620, buttons: [{ label: en ? 'Close' : '关闭', primary: true }] });
  }
  function openAboutDialog() {
    const en = currentLang() === 'en';
    const body = en ? '<div style="line-height:1.9;min-width:340px">'
      + '<div style="font-size:20px;font-weight:700">labeltest <span style="font-size:12px;font-weight:400;color:var(--text-dim)">Desktop v3.8.0</span></div>'
      + '<div>Label design and layout software (modeled on LabelShop 6.37 features)</div>'
      + '<div class="dlg-tip">· Standalone and offline: no account / no licensing / no network<br>'
      + '· Opens and saves LabelShop .lsdx templates (text, barcode, line, rectangle, ellipse, picture, multi-up imposition, rounded border)<br>'
      + '· Built-in barcode engine: Code 128, Code 39, Code 93, Codabar, EAN-13, EAN-8, UPC-A, UPC-E, GS1-128, ITF-25, ITF-14, QR Code, Data Matrix, PDF417<br>'
      + '· v3.8.0: Template library with 6 built-in templates and local My Templates (save / open / delete / search / category filter); new barcode symbologies UPC-E, GS1-128, Data Matrix and PDF417; print history (latest 20 jobs) with one-click reprint reusing the original template and batch data<br>'
      + '· v3.7.0: Data-driven batch printing (CSV/TSV, field mapping, row/date/serial virtual columns, per-row copies, per-row preview), preflight checks (empty values, invalid barcodes, unmapped fields, out-of-bounds objects), named print calibration offsets (system print only), and .lsdx.data.json mapping files<br>'
      + '· v3.6.1: Top menu bar and the Settings button/dialog title now show bilingual captions (Chinese plus English, e.g. Settings/Settings and Tools/Tools) in Chinese mode; English mode remains all English<br>'
      + '· v3.6.0: Added Interface Language in Settings — Simplified Chinese (default) or English. Switching applies immediately to menus, toolbar, panels, dialogs, context menus, prompts and native file dialogs, and is saved locally; defaults to Chinese on a fresh install<br>'
      + '· v3.5.2: Object centering (Center H / Center V) and Paper Position (Top / Left / Right / Bottom) now use the actual printed paper width and height: centering places objects at the paper center, docking aligns to paper edges, automatically accounting for page margins; supports multi-selection, rotated objects, undo/redo<br>'
      + '· v3.5.1: Fixed 1D barcodes and QR codes shifting 10 mm toward the top-left in the editor after the workspace extension; barcode modules now align with their object box and selection frame<br>'
      + '· v3.5.0: Added a 10 mm editable workspace around the canvas; objects can be dragged below and to the left of the label / paper with negative X/Y coordinates and remain visible and selectable<br>'
      + '· v3.4.0: Multi-tab editing, recent files, drag-in images, autosave / crash recovery, .lsdx file association, offscreen render cache, default Anime · Hanabi carousel theme<br>'
      + '· v3.3.0: Drag label files into the window to open them; frosted drop overlay; unsaved-change confirmation; single-instance handling<br>'
      + '· v3.2.0: Canvas paper transparency (default 50%), softer themed borders replacing heavy black frames<br>'
      + '· v3.1.0: Wallpaper-engine-style carousel for the Anime · Hanabi theme (five original Hanabi backgrounds, configurable images / duration / transition / effect)<br>'
      + '· v3.0.0: Interface refresh and themes (Blue / Dark / Silver / Teal / Anime · Hanabi) with background opacity, blur and custom image support<br>'
      + '· v2.x: Content box on the General tab, larger text input, single-line note, circular text, line spacing, docking, clipping, white-on-black, margins, mirroring, dashed lines, rounded rectangles, manual paper, system options, banner wizard<br>'
      + '· Undo / Redo, align / distribute, group / lock, z-order, print preview, print, export PNG / PDF / barcode images<br>'
      + '· Built with Electron; all interface and rendering code is an original rewrite</div></div>'
      : '<div style="line-height:1.9;min-width:340px">'
      + '<div style="font-size:20px;font-weight:700">labeltest <span style="font-size:12px;font-weight:400;color:var(--text-dim)">桌面版 v3.8.0</span></div>'
      + '<div>标签设计排版软件（对标 LabelShop 6.37 功能）</div>'
      + '<div class="dlg-tip">· 单机离线运行，无账号 / 无授权 / 无联网<br>'
      + '· 支持打开 / 保存 LabelShop .lsdx 模板（文字、条码、直线、矩形、椭圆、图片、多联拼版、圆角外框）<br>'
      + '· 内置条码引擎：Code 128、Code 39、Code 93、Codabar、EAN-13、EAN-8、UPC-A、UPC-E、GS1-128、ITF-25、ITF-14、QR Code、Data Matrix、PDF417<br>'
      + '· v3.8.0：新增模板库（6 个内置模板 + 本机“我的模板”，支持保存/打开/删除/搜索/分类筛选）；新增条码码制 UPC-E、GS1-128、Data Matrix、PDF417；新增打印历史（最近 20 次）与一键重打（复用原模板与批量数据）<br>'
      + '· v3.7.0：新增数据驱动批量打印（CSV/TSV、字段映射、行号/日期/序列号虚拟列、每行份数、单行效果预览）；新增打印前检查（空值、非法条码、未映射字段、对象越界；错误阻断、警告可继续）；系统选项新增命名打印校准偏移（只影响系统打印，不影响 PNG/PDF）；支持 .lsdx.data.json 数据映射文件<br>'
      + '· v3.6.1：中文模式下顶部菜单栏与“设置”按钮/对话框标题改为中英双语显示（如 设置/Settings、工具/Tools）；英文模式保持全英文<br>'
      + '· v3.6.0：新增“界面语言”（设置 → 界面语言）——简体中文（默认）/ English。切换后菜单、工具栏、面板、对话框、右键菜单、提示与系统文件对话框立即切换为所选语言，并保存到本机；全新安装默认中文<br>'
      + '· v3.5.2：“对象居中（水平居中/垂直居中）”与“标签位置（顶部/左侧/右侧/底部）”改为以打印纸张实际宽高（paper width/height）为基准：居中=放到纸张中间，靠边=贴纸张四边；自动扣除 page 左右/上下边空，即使纸张与 page 推算尺寸不一致也不会偏；多选整体、旋转对象、撤销重做均支持；文件格式与打印导出不变<br>'
      + '· v3.5.1：修复工作区扩展后无旋转条码（1D 条码与 QR 二维码）在编辑画布中向左上错位 10mm 的问题，绘制条码时正确叠加工作区与拼版偏移，条码条空与对象框/选中框重新对齐；打印与导出行为不变<br>'
      + '· v3.5.0：画布四周新增 10mm 可编辑工作区，对象可拖到标签/纸张下方和左侧之外并保持可见可选中；X/Y 坐标支持负数与超出标签边界（属性面板、快速属性、状态栏光标、标尺负刻度同步）；画布外工作区透明不遮挡花火背景<br>'
      + '· v3.4.0：新增多标签页（标签栏、＋新建、关闭按钮、快捷键 Ctrl+T / Ctrl+Tab / Ctrl+Shift+Tab / Ctrl+W，每个标签独立文档/撤销栈/选区/缩放/旋转）；拖入多个标签文件全部打开为标签页，已打开文件切回原标签不重复；工具栏“最近 ▾”记录最近 10 个文件并支持重新打开/清除；打开/保存/导出默认定位上次文件夹；图片拖到画布内直接插入图片对象（画布外提示）；未保存文档自动保存并在崩溃后提示恢复；离屏渲染缓存 + requestAnimationFrame 合并重绘；系统选项新增 .lsdx 当前用户文件关联按钮（仅写 HKCU）；默认主题与轮播对齐用户设置（二次元·花火 / 5 张轮播 / 45 秒 / 1.6 秒 / 46% 不透明度 / 1px 模糊 / 50% 纸张透明）<br>'
      + '· v3.3.0：新增“拖拽标签文件到窗口直接打开”——把 .lsdx / .xml 从资源管理器拖进窗口，出现磨砂拖放提示层，松手即打开；非标签文件会拒绝并提示；多文件打开第一个；当前模板有未保存修改时先弹“保存 / 不保存 / 取消”确认，取消或关闭确认框绝不吃掉修改；同时修复确认框点 × 后 Promise 悬挂的问题；增加单实例支持，软件已打开时再次双击 .lsdx 会复用现有窗口并走未保存确认；支持系统“打开方式”/第二实例打开同一套保护逻辑<br>'
      + '· v3.2.0：新增“画布纸张透明度”（设置 → 画布纸张，默认 50% 半透明，标签纸张可透出花火壁纸；0% 不透明、100% 全透明，实时预览、取消还原、保存到本机）；编辑界面标签外框改为主题强调色细线 + 柔和光晕、画布外描边改为柔和阴影，去掉生硬黑粗框；打印 / 导出仍保持不透明白纸与原黑色边框<br>'
      + '· v3.1.0：二次元·花火主题新增“壁纸引擎式轮播”——双图层交叉淡入 + 沉浸式缩放过渡，默认 5 张原创花火背景（祭典 / 夜樱绯月 / 剧场烟花 / 金鱼灯夜 / 梦境乐园）每张停留 10 秒、过渡 1.6 秒；设置可勾选参与轮播的背景、调每张停留（3–120 秒）、过渡时间（0.3–3 秒）与效果（沉浸式缩放淡入 / 柔和淡入淡出），可“立即切换下一张”，也支持本地自定义图片一起轮播；旧版单张花火设置自动升级为默认花火轮播<br>'
      + '· v3.0.0：全新界面美化（圆角卡片 / 面板标题 / 控件与弹窗统一风格 / 状态栏徽章 / 滚动条）；新增“设置”，支持 蓝/黑/银/水绿/二次元·花火 五种主题；二次元主题内置默认花火背景插画，可调不透明度/模糊或导入本地图片（背景不会进入画布与打印导出）<br>'
      + '· v2.4.0：属性对话框加宽，文字/条码内容输入框加大（140px 高，可拖动调更高），备注框缩小为单行，长文本无需滚动即可看全<br>'
      + '· v2.3.0：双击条码/文字打开属性时，“条码字符 / 文字内容”直接显示在常规页顶部并自动聚焦全选，无需切换选项卡；Ctrl+Enter 快速确定，Esc 取消<br>'
      + '· v2.2.0：标签格式“只写改动字段”，改标签宽高不再联动修改纸张（标签纸）尺寸；打开原有 .lsdx 只改字符另存为时，标签/纸张/边空保持原样；对齐栏按签赋分组，“对象居中（水平居中/垂直居中）+ 标签位置（顶部/左侧/右侧/底部）”按视觉外框整体定位并支持右键菜单；撤消后保留选中<br>'
      + '· v2.1.0 新增：圆形文字 / 行距 / 文字停靠 / 字符剪裁 / 黑底白字 / 边空 / 镜像 / 虚线线型 / 圆角矩形 / 圆形标签 / 手动纸张 / 系统选项 / 条幅向导 / 单签拷贝打印预览<br>'
      + '· 支持撤销 / 重做、对齐分布、组合锁定、层次调整、打印预览、打印、导出 PNG / PDF / 条码图片<br>'
      + '· 基于 Electron 构建，全部界面与渲染代码为原创重写</div></div>';
    openModal({ title: en ? 'About labeltest' : '关于 labeltest', bodyHtml: body, width: 480, buttons: [{ label: en ? 'OK' : '确定', primary: true }] });
  }

  // ============================================================
  // 12. 右键菜单
  // ============================================================
  let ctxMenuEl = null;
  function closeCtxMenu() {
    if (ctxMenuEl) { ctxMenuEl.remove(); ctxMenuEl = null; }
  }
  function openContextMenu(x, y, hasObj) {
    closeCtxMenu();
    const hasSel = S.selected.length > 0;
    const items = [
      { label: '属性…', cmd: 'edit.props', disabled: !hasObj },
      { sep: true },
      { label: '剪切', cmd: 'edit.cut', disabled: !hasSel },
      { label: '复制', cmd: 'edit.copy', disabled: !hasSel },
      { label: '粘贴', cmd: 'edit.paste', disabled: !S.clipboard.length },
      { label: '删除', cmd: 'edit.delete', disabled: !hasSel },
      { label: '全选', cmd: 'edit.selectAll' },
      { sep: true },
      { label: '组合', cmd: 'arrange.group', disabled: S.selected.length < 2 },
      { label: '取消组合', cmd: 'arrange.ungroup', disabled: !hasSel },
      { label: '锁定 / 解锁', cmd: 'arrange.lock', disabled: !hasSel },
      { sep: true },
      { label: '左齐', cmd: 'arrange.alignLeft', disabled: S.selected.length < 2 },
      { label: '右齐', cmd: 'arrange.alignRight', disabled: S.selected.length < 2 },
      { label: '顶齐', cmd: 'arrange.alignTop', disabled: S.selected.length < 2 },
      { label: '底齐', cmd: 'arrange.alignBottom', disabled: S.selected.length < 2 },
      { label: '垂直中齐', cmd: 'arrange.alignMiddleY', disabled: S.selected.length < 2 },
      { label: '水平中齐', cmd: 'arrange.alignCenterX', disabled: S.selected.length < 2 },
      { sep: true },
      { label: '水平居中', cmd: 'arrange.centerH', disabled: !hasSel },
      { label: '垂直居中', cmd: 'arrange.centerV', disabled: !hasSel },
      { label: '标签顶部', cmd: 'arrange.dockTop', disabled: !hasSel },
      { label: '标签左侧', cmd: 'arrange.dockLeft', disabled: !hasSel },
      { label: '标签右侧', cmd: 'arrange.dockRight', disabled: !hasSel },
      { label: '标签底部', cmd: 'arrange.dockBottom', disabled: !hasSel },
      { sep: true },
      { label: '左旋 90°', cmd: 'arrange.rotLeft', disabled: !hasSel },
      { label: '旋转 180°', cmd: 'arrange.rot180', disabled: !hasSel },
      { label: '右旋 90°', cmd: 'arrange.rotRight', disabled: !hasSel },
      { label: '移到最前', cmd: 'arrange.front', disabled: !hasSel },
      { label: '前移一层', cmd: 'arrange.forward', disabled: !hasSel },
      { label: '后移一层', cmd: 'arrange.backward', disabled: !hasSel },
      { label: '移到最后', cmd: 'arrange.backmost', disabled: !hasSel },
      { sep: true },
      { label: '导出条码图片…', cmd: 'file.exportBarcode' },
      { label: '标签格式设置…', cmd: 'file.labelFormat' },
      { sep: true },
      { label: '放大', cmd: 'view.zoomIn' },
      { label: '缩小', cmd: 'view.zoomOut' },
      { label: '撑满窗口', cmd: 'view.fit' }
    ];
    ctxMenuEl = document.createElement('div');
    ctxMenuEl.className = 'ctx-menu';
    ctxMenuEl.innerHTML = items.map((it) => {
      if (it.sep) return '<div class="ctx-sep"></div>';
      return '<div class="ctx-item' + (it.disabled ? ' disabled' : '') + '" data-cmd="' + it.cmd + '">' + esc(it.label) + '</div>';
    }).join('');
    document.body.appendChild(ctxMenuEl);
    if (window.LabelI18N) window.LabelI18N.apply(ctxMenuEl);
    const mw = ctxMenuEl.offsetWidth, mh = ctxMenuEl.offsetHeight;
    ctxMenuEl.style.left = Math.min(x, window.innerWidth - mw - 6) + 'px';
    ctxMenuEl.style.top = Math.min(y, window.innerHeight - mh - 6) + 'px';
    ctxMenuEl.addEventListener('mousedown', (e) => e.stopPropagation());
    ctxMenuEl.addEventListener('click', (e) => {
      const item = e.target.closest('.ctx-item');
      if (!item || item.classList.contains('disabled')) return;
      const cmd = item.dataset.cmd;
      closeCtxMenu();
      handleCommand(cmd);
    });
  }
  window.addEventListener('mousedown', (e) => { if (ctxMenuEl && !ctxMenuEl.contains(e.target)) closeCtxMenu(); }, true);
  window.addEventListener('blur', closeCtxMenu);

  // ============================================================
  // 13. 界面刷新（列表 / 面板 / 状态栏 / 工具栏状态）
  // ============================================================
  function refreshAll() {
    if (!S.doc) return;
    updateDirty();
    render();
    renderVarList();
    renderObjList();
    fillFormatPanel();
    renderPropPanel();
    renderDocInfo();
    updateStatus();
    updateToolbarState();
    syncFormatBar();
    if (window.LabelI18N) window.LabelI18N.apply(document.body);
  }
  function updateToolbarState() {
    const bu = $('btnUndo'), br = $('btnRedo');
    if (bu) bu.disabled = hist.undo.length === 0;
    if (br) br.disabled = hist.redo.length === 0;
    document.querySelectorAll('#tbMain .tbtn[data-cmd^="tools."]').forEach((b) => {
      b.classList.toggle('active', b.dataset.cmd === 'tools.' + S.mode);
    });
    cv.classList.toggle('tool-place', S.mode !== 'select');
  }
  function updateStatus() {
    if (!S.doc) return;
    const si = sheetDims(), ls = S.doc.labelSize();
    let t = '标签: ' + (ls.w / 100).toFixed(1) + ' × ' + (ls.h / 100).toFixed(1) + ' mm';
    if (S.doc.paperInfo) {
      const pi = S.doc.paperInfo();
      const pw = pi.width > 0 ? pi.width : ls.w, ph = pi.height > 0 ? pi.height : ls.h;
      if (Math.round(pw) !== Math.round(ls.w) || Math.round(ph) !== Math.round(ls.h)) t += ' ｜ 纸张: ' + (pw / 100).toFixed(1) + ' × ' + (ph / 100).toFixed(1) + ' mm';
    }
    if (si.rows > 1 || si.cols > 1) t += '（' + si.cols + ' 列 × ' + si.rows + ' 行拼版 ' + (si.w / 100).toFixed(1) + ' × ' + (si.h / 100).toFixed(1) + ' mm）';
    if (S.viewRotate) t += '  [视图旋转 ' + S.viewRotate + '°]';
    $('stLabel').textContent = t;
    const stSel = $('stSel');
    if (!S.selected.length) stSel.textContent = '未选中对象';
    else if (S.selected.length > 1) stSel.textContent = '已选 ' + S.selected.length + ' 个对象';
    else {
      const id = S.selected[0], el = S.doc.objById(id);
      if (!el) { stSel.textContent = '未选中对象'; return; }
      const b = LabelRender.boxOf(el);
      stSel.textContent = '选中: ' + (TYPE_NAMES[el.getAttribute('type')] || el.getAttribute('type')) + ' #' + id
        + '  X=' + (b.left / 100).toFixed(2) + ' Y=' + (b.top / 100).toFixed(2)
        + ' W=' + (b.w / 100).toFixed(2) + ' H=' + (b.h / 100).toFixed(2) + ' mm';
    }
  }
  function renderVarList() {
    const host = $('varList');
    const vars = S.doc.varEls();
    if (!vars.length) {
      host.innerHTML = '<div class="empty-hint">此模板没有数据变量。用「＋文字」「＋条码」创建对象会自动生成变量；在此处可直接修改每个变量的内容，标签实时刷新。</div>';
      return;
    }
    const selVars = new Set();
    S.selected.forEach((id) => { const v = S.doc.varIdOfObj(id); if (v != null) selVars.add(String(v)); });
    host.innerHTML = vars.map((v) => {
      const vid = String(attr(v, 'id', ''));
      const txt = S.doc.varText(vid);
      const act = selVars.has(vid) ? ' active' : '';
      return '<div class="var-row' + act + '" data-vid="' + esc(vid) + '"><span class="vid" title="变量 #' + esc(vid) + '">#' + esc(vid) + '</span>'
        + '<input type="text" data-vid="' + esc(vid) + '" value="' + esc(txt) + '" title="修改变量内容后回车生效"></div>';
    }).join('');
    host.querySelectorAll('.var-row').forEach((row) => {
      row.addEventListener('mousedown', (e) => {
        if (e.target.tagName === 'INPUT') return;
        const vid = row.dataset.vid;
        const ids = S.doc.objects().filter((o) => String(S.doc.varIdOfObj(o.id)) === String(vid)).map((o) => o.id);
        if (ids.length) { S.selected = ids; refreshAll(); }
      });
    });
    host.querySelectorAll('input[data-vid]').forEach((inp) => {
      inp.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') inp.blur();
        if (e.key === 'Escape') { inp.value = S.doc.varText(inp.dataset.vid); inp.blur(); }
      });
      inp.addEventListener('change', () => {
        const vid = inp.dataset.vid;
        const xmlBefore = S.doc.serialize();
        S.doc.setVarText(vid, inp.value);
        try { validateBarcodes(); }
        catch (err) {
          S.doc = LabelLSDX.parse(xmlBefore, S.docName);
          S.lastSnap = { xml: S.doc.serialize(), sel: S.selected.slice() };
          refreshAll();
          toast(err.message || String(err), true);
          return;
        }
        commit();
      });
    });
  }
  function renderObjList() {
    const host = $('objList');
    const objs = S.doc.objects().slice().reverse();
    if (!objs.length) {
      host.innerHTML = '<div class="empty-hint">暂无对象。用上方「＋文字」「＋条码」「＋矩形」等按钮创建对象。</div>';
      return;
    }
    host.innerHTML = objs.map((o) => {
      const act = S.selected.includes(o.id) ? ' active' : '';
      const locked = o.el.getAttribute('lock') === '1';
      const noprint = o.el.getAttribute('noprint') === '1';
      let icon = '对象', summary = '';
      const vid = S.doc.varIdOfObj(o.id);
      const vtxt = vid != null ? String(S.doc.varText(vid) || '').replace(/\s+/g, ' ') : '';
      if (o.type === 'drawtext') { icon = '文字'; summary = vtxt.slice(0, 14); }
      else if (o.type === 'drawbarcode') {
        const bar = o.el.getElementsByTagName('barcode')[0];
        icon = '条码'; summary = LabelBarcode.typeName(attr(bar, 'btype', '2')) + ' ' + vtxt.slice(0, 10);
      }
      else if (o.type === 'drawline') icon = '直线';
      else if (o.type === 'drawrect') icon = '矩形';
      else if (o.type === 'drawellipse') icon = '椭圆';
      else if (o.type === 'drawpicture') icon = '图片';
      return '<div class="obj-row' + act + '" data-id="' + esc(o.id) + '" title="' + esc((TYPE_NAMES[o.type] || o.type) + ' #' + o.id + '（双击打开属性）') + '">'
        + '<span class="oicon">' + icon + '</span><span class="oname" data-no-i18n>#' + esc(o.id) + (summary ? ' ' + esc(summary) : '') + '</span>'
        + '<span class="olock">' + (locked ? '锁定' : '') + (noprint ? ' 不打印' : '') + '</span></div>';
    }).join('');
    host.querySelectorAll('.obj-row').forEach((row) => {
      row.addEventListener('mousedown', (e) => {
        const id = row.dataset.id;
        if (e.shiftKey) {
          S.selected = S.selected.includes(id) ? S.selected.filter((x) => x !== id) : S.selected.concat([id]);
        } else S.selected = [id];
        refreshAll();
      });
      row.addEventListener('dblclick', () => { S.selected = [row.dataset.id]; refreshAll(); handleCommand('edit.props'); });
    });
  }
  function fillFormatPanel() {
    const size = S.doc.labelSize(), l = S.doc.labelEl(), p = S.doc.pageEl(), f = S.doc.formEl();
    const setv = (id, v) => { const el = $(id); if (el && document.activeElement !== el) el.value = v; };
    setv('fpW', +(size.w / 100).toFixed(2)); setv('fpH', +(size.h / 100).toFixed(2));
    setv('fpCols', l ? attr(l, 'cols', '1') : 1); setv('fpRows', l ? attr(l, 'rows', '1') : 1);
    setv('fpColGap', l ? +((parseFloat(attr(l, 'colgap', '300')) || 0) / 100).toFixed(2) : 3);
    setv('fpRowGap', l ? +((parseFloat(attr(l, 'rowgap', '200')) || 0) / 100).toFixed(2) : 2);
    const corner = $('fpCorner');
    if (corner && document.activeElement !== corner) corner.checked = !f || parseInt(attr(f, 'corner', '1'), 10) !== 0;
    setv('fpPL', p ? +((parseFloat(attr(p, 'left', '100')) || 0) / 100).toFixed(2) : 1);
    setv('fpPT', p ? +((parseFloat(attr(p, 'top', '0')) || 0) / 100).toFixed(2) : 0);
    setv('fpPR', p ? +((parseFloat(attr(p, 'right', '100')) || 0) / 100).toFixed(2) : 1);
    setv('fpPB', p ? +((parseFloat(attr(p, 'bottom', '0')) || 0) / 100).toFixed(2) : 0);
    const fpInfo = $('fpPaperInfo');
    if (fpInfo && S.doc.paperInfo) {
      const pi = S.doc.paperInfo();
      const manual = pi.atuoset === 1 || pi.size === 256;
      const pw = pi.width > 0 ? pi.width : size.w, ph = pi.height > 0 ? pi.height : size.h;
      fpInfo.textContent = '纸张（标签纸）：' + (pw / 100).toFixed(2) + ' × ' + (ph / 100).toFixed(2) + ' mm · ' + (manual ? '自定义' : 'A4 自动')
        + ((Math.round(pw) !== Math.round(size.w) || Math.round(ph) !== Math.round(size.h)) ? ' · 独立于标签' : '');
    }
  }
  function renderPropPanel() {
    const host = $('propPanel');
    if (!S.selected.length) {
      host.innerHTML = '<div class="empty-hint">未选中对象。单击画布对象可选中；Shift 多选或拖框多选；Alt+Enter 打开完整属性。</div>';
      return;
    }
    if (S.selected.length > 1) {
      host.innerHTML = '<div class="prop-head">已选 ' + S.selected.length + ' 个对象</div>'
        + '<div class="btn-row"><button class="btn" id="qpGroup">组合</button><button class="btn" id="qpUngroup">取消组合</button><button class="btn" id="qpProps">属性…</button></div>';
      const a = $('qpGroup'), b = $('qpUngroup'), c = $('qpProps');
      if (a) a.onclick = () => handleCommand('arrange.group');
      if (b) b.onclick = () => handleCommand('arrange.ungroup');
      if (c) c.onclick = () => handleCommand('edit.props');
      return;
    }
    const id = S.selected[0], el = S.doc.objById(id);
    if (!el) { host.innerHTML = ''; return; }
    const type = el.getAttribute('type'), b = LabelRender.boxOf(el);
    const vid = S.doc.varIdOfObj(id);
    const vtext = vid != null ? S.doc.varText(vid) : null;
    let html = '<div class="prop-head">' + (TYPE_NAMES[type] || type) + ' #' + id + (vid != null ? ' → 变量 #' + vid : '') + '</div><div class="prop-grid">'
      + '<label>X (mm)</label><input type="number" id="qX" step="0.1" title="支持负数" value="' + (b.left / 100).toFixed(2) + '">'
      + '<label>Y (mm)</label><input type="number" id="qY" step="0.1" title="可大于标签高度（下方工作区）" value="' + (b.top / 100).toFixed(2) + '">'
      + '<label>宽 W (mm)</label><input type="number" id="qW" step="0.1" min="0.1" value="' + (b.w / 100).toFixed(2) + '">'
      + '<label>高 H (mm)</label><input type="number" id="qH" step="0.1" min="0.1" value="' + (b.h / 100).toFixed(2) + '">';
    if (vtext != null) html += '<label>内容</label><input type="text" id="qText" value="' + esc(vtext) + '">';
    html += '</div><div class="btn-row"><button class="btn primary" id="qApply">应用</button><button class="btn" id="qProps">完整属性…</button></div>';
    if (type === 'drawbarcode') {
      const bar = el.getElementsByTagName('barcode')[0];
      html += '<div class="dlg-tip">码制：' + esc(LabelBarcode.typeName(attr(bar, 'btype', '2'))) + '</div>';
    }
    host.innerHTML = html;
    const apply = $('qApply');
    if (apply) apply.onclick = () => applyQuickProps(id);
    const pf = $('qProps');
    if (pf) pf.onclick = () => handleCommand('edit.props');
  }
  function applyQuickProps(id) {
    const el = S.doc.objById(id);
    if (!el) return;
    const X = numVal('qX', NaN), Y = numVal('qY', NaN), W = numVal('qW', NaN), H = numVal('qH', NaN);
    if (!isFinite(X) || !isFinite(Y) || !isFinite(W) || !isFinite(H) || W <= 0 || H <= 0) { toast('位置 / 尺寸输入无效', true); return; }
    const xmlBefore = S.doc.serialize();
    const left = MM2U(X), top = MM2U(Y);
    el.setAttribute('left', String(left)); el.setAttribute('top', String(top));
    el.setAttribute('right', String(left + MM2U(W))); el.setAttribute('bottom', String(top + MM2U(H)));
    const qt = $('qText');
    if (qt) { const vid = S.doc.varIdOfObj(id); if (vid != null) S.doc.setVarText(vid, qt.value); }
    try { validateBarcodes(); }
    catch (err) {
      restoreFromXml(xmlBefore);
      toast(err.message || String(err), true);
      return;
    }
    commit();
    toast('对象属性已更新');
  }
  function renderDocInfo() {
    const pathTxt = S.path || tr('（尚未保存到磁盘）');
    const pr = S.doc.printerInfo();
    const ls = S.doc.labelSize();
    let paperLine = '';
    if (S.doc.paperInfo) {
      const pi = S.doc.paperInfo();
      const manual = pi.atuoset === 1 || pi.size === 256;
      const pw = pi.width > 0 ? pi.width : ls.w, ph = pi.height > 0 ? pi.height : ls.h;
      paperLine = '<div class="doc-line"><b>标签</b><span>' + (ls.w / 100).toFixed(2) + ' × ' + (ls.h / 100).toFixed(2) + ' mm</span></div>'
        + '<div class="doc-line"><b>纸张</b><span>' + (pw / 100).toFixed(2) + ' × ' + (ph / 100).toFixed(2) + ' mm · ' + (manual ? '自定义' : 'A4 自动') + '</span></div>';
    }
    $('docInfo').innerHTML = '<div class="doc-line"><b>文件</b><span data-no-i18n title="' + esc(pathTxt) + '">' + esc(displayDocName(S.docName)) + '</span></div>'
      + '<div class="doc-line"><b>路径</b><span data-no-i18n title="' + esc(pathTxt) + '">' + esc(pathTxt) + '</span></div>'
      + paperLine
      + '<div class="doc-line"><b>对象</b><span>' + S.doc.objects().length + ' 个对象 / ' + S.doc.varEls().length + ' 个变量</span></div>'
      + '<div class="doc-line"><b>打印机</b><span data-no-i18n>' + esc(pr.name || tr('未指定（打印时选择系统打印机）')) + '</span></div>'
      + '<div class="doc-line"><b>支持码制</b><span>' + LabelBarcode.TYPES.map((t) => t.name).join('、') + '</span></div>';
  }

  // ---------- 格式栏（字体、字号、粗体、斜体、下划线、删除线、颜色） ----------
  function textTargets() {
    return selObjs().filter((o) => o.type === 'drawtext' || o.type === 'drawbarcode');
  }
  function syncFormatBar() {
    const targets = textTargets();
    const el = targets.length ? targets[0].el : null;
    const font = el ? el.getElementsByTagName('font')[0] : null;
    const ctrls = ['fmtFont', 'fmtSize', 'fmtBold', 'fmtItalic', 'fmtUnderline', 'fmtStrike', 'fmtColor'];
    ctrls.forEach((cid) => { const c = $(cid); if (c) c.disabled = !font; });
    if (!font) return;
    const face = attr(font, 'facename', 'Verdana');
    const fsel = $('fmtFont');
    if (!Array.prototype.some.call(fsel.options, (o) => o.value === face)) {
      const op = document.createElement('option'); op.textContent = face; op.value = face; fsel.appendChild(op);
    }
    fsel.value = face;
    $('fmtSize').value = String((parseFloat(attr(font, 'height', '900')) || 900) / 100);
    const style = parseInt(attr(font, 'style', '0'), 10) || 0;
    $('fmtBold').classList.toggle('on', (style & 1) === 1);
    $('fmtItalic').classList.toggle('on', attr(font, 'italic', '0') === '1' || (style & 2) === 2);
    $('fmtUnderline').classList.toggle('on', attr(font, 'underline', '0') === '1');
    $('fmtStrike').classList.toggle('on', attr(font, 'steikeout', '0') === '1');
    $('fmtColor').value = rgbToHex(attr(font, 'color', '0,0,0'));
  }
  function applyFontChange(fn) {
    const targets = textTargets();
    if (!targets.length) { toast('请先选中文字或条码对象', true); syncFormatBar(); return; }
    targets.forEach((o) => {
      if (o.el.getAttribute('lock') === '1') return;
      const font = o.el.getElementsByTagName('font')[0];
      if (font) fn(font);
    });
    commit();
  }
  function applyStyleBits() {
    const bold = $('fmtBold').classList.contains('on'), italic = $('fmtItalic').classList.contains('on');
    applyFontChange((font) => {
      const st = (bold ? 1 : 0) | (italic ? 2 : 0);
      font.setAttribute('style', String(st));
      font.setAttribute('italic', italic ? '1' : '0');
      if (font.parentNode && font.parentNode.getAttribute && font.parentNode.getAttribute('type') === 'drawbarcode') {
        // 条码可读字符字体不支持下划线/删除线，这里只保留粗斜体
      }
    });
  }
  $('fmtFont').addEventListener('change', () => applyFontChange((font) => font.setAttribute('facename', $('fmtFont').value)));
  $('fmtSize').addEventListener('change', () => {
    const pt = clamp(numVal('fmtSize', 9), 2, 300);
    applyFontChange((font) => font.setAttribute('height', String(Math.round(pt * 100))));
  });
  $('fmtBold').addEventListener('click', () => { $('fmtBold').classList.toggle('on'); applyStyleBits(); });
  $('fmtItalic').addEventListener('click', () => { $('fmtItalic').classList.toggle('on'); applyStyleBits(); });
  $('fmtUnderline').addEventListener('click', () => {
    const on = !$('fmtUnderline').classList.contains('on');
    $('fmtUnderline').classList.toggle('on', on);
    applyFontChange((font) => font.setAttribute('underline', on ? '1' : '0'));
  });
  $('fmtStrike').addEventListener('click', () => {
    const on = !$('fmtStrike').classList.contains('on');
    $('fmtStrike').classList.toggle('on', on);
    applyFontChange((font) => font.setAttribute('steikeout', on ? '1' : '0'));
  });
  $('fmtColor').addEventListener('change', () => applyFontChange((font) => font.setAttribute('color', hexToRgb($('fmtColor').value))));

  // ============================================================
  // 14. 键盘 / 工具栏 / 菜单 绑定
  // ============================================================
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    const tag = (t.tagName || '').toLowerCase();
    const isEditable = tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
    if (modalOpen) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        const pbtn = document.querySelector('#modalFoot .btn.primary');
        if (pbtn) pbtn.click();
        return;
      }
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key.toLowerCase() === 't' || e.key.toLowerCase() === 'n')) {
      e.preventDefault(); cmdNew(); return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Tab') {
      e.preventDefault(); switchTabRelative(e.shiftKey ? -1 : 1); return;
    }
    if (isEditable) {
      if (e.key === 'Escape') { t.blur(); }
      return;
    }
    if (ctxMenuEl && e.key === 'Escape') { e.preventDefault(); closeCtxMenu(); return; }
    if (S.mode !== 'select' && e.key === 'Escape') { e.preventDefault(); setMode('select'); return; }
    if (e.key === 'Escape') {
      if (S.selected.length) { S.selected = []; refreshAll(); }
      return;
    }
    const step = e.shiftKey ? 100 : 10;
    if (e.key === 'ArrowLeft') { e.preventDefault(); nudgeSelected(-step, 0); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); nudgeSelected(step, 0); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); nudgeSelected(0, -step); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); nudgeSelected(0, step); return; }
    if (e.key === 'Backspace') { e.preventDefault(); cmdDelete(); return; }
    if (e.key === 'Tab') { e.preventDefault(); cycleSelection(e.shiftKey ? -1 : 1); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'd') { e.preventDefault(); cmdDuplicate(); return; }
  });

  // 工具栏按钮
  document.querySelectorAll('[data-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => handleCommand(btn.dataset.cmd));
  });
  $('zoomRange').addEventListener('input', () => setZoom(Number($('zoomRange').value) || 100));
  $('zoomRange').addEventListener('change', () => $('zoomRange').blur());
  $('btnRecent').addEventListener('click', (e) => { e.stopPropagation(); toggleRecentMenu(); });
  $('tabAdd').addEventListener('click', () => { handleCommand('file.newTab'); });
  document.addEventListener('mousedown', (e) => {
    const m = $('recentMenu');
    if (!m || m.classList.contains('hidden')) return;
    if (m.contains(e.target) || (e.target.closest && e.target.closest('#btnRecent'))) return;
    closeRecentMenu();
  });
  $('fpApply').addEventListener('click', () => {
    const W = numVal('fpW', NaN), H = numVal('fpH', NaN);
    if (!isFinite(W) || !isFinite(H) || W <= 0 || H <= 0) { toast('标签宽高必须大于 0', true); return; }
    // “应用标签格式”只写入发生变化的字段，未改动时不产生任何修改、不弄脏原文件尺寸
    const doc = S.doc, size = doc.labelSize(), l = doc.labelEl(), p = doc.pageEl(), f = doc.formEl();
    const near = (a, b) => Math.abs(a - b) < 1;
    const pn = (el, k, d) => el ? (parseFloat(attr(el, k, d)) || 0) : d;
    let changed = false;
    const lf = {};
    const wU = MM2U(W), hU = MM2U(H);
    if (!near(wU, size.w)) lf.w = wU;
    if (!near(hU, size.h)) lf.h = hU;
    const colsN = clamp(parseInt($('fpCols').value, 10) || 1, 1, 30), rowsN = clamp(parseInt($('fpRows').value, 10) || 1, 1, 30);
    if (l) {
      if (colsN !== (parseInt(attr(l, 'cols', '1'), 10) || 1)) lf.cols = colsN;
      if (rowsN !== (parseInt(attr(l, 'rows', '1'), 10) || 1)) lf.rows = rowsN;
      const cgU = MM2U(Math.max(0, numVal('fpColGap', 0))), rgU = MM2U(Math.max(0, numVal('fpRowGap', 0)));
      if (!near(cgU, pn(l, 'colgap', 300))) lf.colgap = cgU;
      if (!near(rgU, pn(l, 'rowgap', 200))) lf.rowgap = rgU;
    }
    if (Object.keys(lf).length) { doc.setLabelFormat(lf); changed = true; }
    // 页面边空（不会写 paper 纸张尺寸）
    if (p) {
      const pg = {};
      const nl = MM2U(Math.max(0, numVal('fpPL', 0))), nt = MM2U(Math.max(0, numVal('fpPT', 0)));
      const nr = MM2U(Math.max(0, numVal('fpPR', 0))), nb = MM2U(Math.max(0, numVal('fpPB', 0)));
      if (!near(nl, pn(p, 'left', 100))) pg.left = nl;
      if (!near(nt, pn(p, 'top', 0))) pg.top = nt;
      if (!near(nr, pn(p, 'right', 100))) pg.right = nr;
      if (!near(nb, pn(p, 'bottom', 0))) pg.bottom = nb;
      if (Object.keys(pg).length) { doc.setPage(pg); changed = true; }
    }
    // 圆角外框：只有勾选状态真的变化才写，且不破坏原有“圆形标签”(corner=2)
    const curCorner = f ? (parseInt(attr(f, 'corner', '1'), 10) || 0) : 1;
    const wantChecked = $('fpCorner').checked;
    if ((curCorner !== 0) !== wantChecked) { doc.setForm({ corner: wantChecked ? 1 : 0 }); changed = true; }
    if (!changed) { toast('标签格式未修改'); return; }
    commit();
    toast('标签格式已应用');
  });
  $('fpOpen').addEventListener('click', () => handleCommand('file.labelFormat'));

  // 文件命令
  COMMANDS['file.new'] = cmdNew;
  COMMANDS['file.newTab'] = cmdNew;
  COMMANDS['file.open'] = cmdOpen;
  COMMANDS['file.close'] = cmdClose;
  COMMANDS['file.closeTab'] = cmdClose;
  COMMANDS['file.nextTab'] = () => switchTabRelative(1);
  COMMANDS['file.prevTab'] = () => switchTabRelative(-1);
  COMMANDS['file.save'] = cmdSave;
  COMMANDS['file.saveAs'] = cmdSaveAs;
  COMMANDS['file.exportPng'] = cmdExportPng;
  COMMANDS['file.exportPdf'] = cmdExportPdf;
  COMMANDS['file.exportBarcode'] = cmdExportBarcode;
  COMMANDS['file.printPreview'] = cmdPrintPreview;
  COMMANDS['file.print'] = cmdPrint;
  COMMANDS['file.labelFormat'] = openLabelFormatDialog;
  COMMANDS['file.newStreamer'] = openStreamerDialog;
  COMMANDS['options.system'] = openSystemOptionsDialog;

  // 焦点状态同步（让主进程的菜单快捷键在输入框里走原生文本编辑）
  function updateEditingState() {
    const t = document.activeElement;
    const tag = t ? (t.tagName || '').toLowerCase() : '';
    const ed = tag === 'input' || tag === 'textarea' || tag === 'select' || (t && t.isContentEditable);
    lt.setEditing(!!ed);
  }
  document.addEventListener('focusin', updateEditingState);
  document.addEventListener('focusout', () => setTimeout(updateEditingState, 0));

  // ============================================================
  // 15. 启动
  // ============================================================
  lt.onMenu((id) => { handleCommand(id); });
  // 系统“打开方式”/第二实例打开时直接作为新标签页打开（不再覆盖当前文档）
  lt.onOpenFile((p) => { openDroppedPaths([p]); });
  bindDropOpen();
  window.addEventListener('error', (e) => { console.error(e.error || e.message); });

  try { const th = localStorage.getItem('labeltest.theme'); if (th && THEMES[th]) S.theme = th; } catch (_) {}
  const initLang = currentLang();
  try { if (lt.setLanguage) lt.setLanguage(initLang); } catch (_) {}
  if (window.LabelI18N) window.LabelI18N.setLang(initLang);
  document.body.dataset.theme = S.theme;
  applyAppearance();

  resetDoc(S.doc, S.docName, null);
  requestAnimationFrame(() => {
    fitView();
    renderTabBar();
    let launchPromise = Promise.resolve();
    try { launchPromise = lt.getLaunchFile().then((p) => { if (p) return openFileByPath(p); }).catch(() => {}); } catch (_) {}
    launchPromise.then(() => { setTimeout(() => { initRecovery(); }, 120); });
  });

  // 调试/自动化测试钩子（不影响正常使用）；S / hist / tabs 通过 getter 始终指向当前活动标签页
  window.__labeltest = {
    get S() { return S; }, get hist() { return hist; }, get tabs() { return tabs; }, get activeTabId() { return activeTabId; },
    COMMANDS, handleCommand, render, renderTabBar, scheduleRender, getRenderStats, refreshAll, fitView, setZoom, snapshot, commit, openPropsDialog, buildPrintHtml,
    eventToLabel, screenToUnits, sheetDims, WORK_PAD,
    openLabelFormatDialog, openSystemOptionsDialog, openAppearanceDialog, openStreamerDialog, buildStreamerDoc, saveSettings, applyAppearance,
    openBatchDataDialog, collectDocIssues, collectBatchIssues, buildBatchPages, loadBatchSidecarForState, activePrintOffset, openCheckDialog, cmdPrintCheck,
    openTemplateLibraryDialog, buildBuiltinTemplate, BUILTIN_TEMPLATES, buildBatchPagesFor,
    recordPrintHistory, loadPrintHistory, clearPrintHistory, openPrintHistoryDialog, buildHistoryReprint, reprintHistory, currentDocThumb,
    applyLanguage, currentLang, displayDocName, openHelpDialog, openAboutDialog,
    setTheme, bgCarouselNext, handleDropFiles, openDroppedPaths, openFileByPath, openFilesAsTabs, activateTab, addTab, cmdNew, cmdClose,
    switchTabRelative, renderRecentMenu, toggleRecentMenu, loadRecent, rememberRecent, clearRecentList, lastDir, rememberLastDir,
    writeAutosaveNow, scheduleAutosave, clearAutosaveNow, initRecovery, closeTabById, confirmCloseAll, isPristineBlankTab
  };

})();