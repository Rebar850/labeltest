/*
 * test/v38.js — v3.8.0 模板库 / 新条码码制 / 打印历史与重打
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');
const TPL_DIR = path.join(OUT, 'v38-templates');
const results = [];
function check(name, cond, extra) {
  results.push({ name, pass: !!cond, extra: extra === undefined ? '' : String(extra) });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  → ' + extra : ''));
}
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  try { fs.rmSync(TPL_DIR, { recursive: true, force: true }); } catch (_) {}
  fs.mkdirSync(TPL_DIR, { recursive: true });
  const consoleErrors = [];
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, backgroundColor: '#eef2f7', webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') { consoleErrors.push(String(e.message || '')); console.log('CONSOLE_ERR ' + String(e.message || '')); } });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null, onLanguage: () => {}, templateDir: TPL_DIR });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 700));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await js(`(() => { try { ['labeltest.theme','labeltest.settings','labeltest.recent','labeltest.lastDir','labeltest.printHistory'].forEach(k => localStorage.removeItem(k)); } catch(e) {} })()`);
  await win.webContents.reload();
  await sleep(900);

  // ---------- 1. 新条码码制编码 ----------
  const codeRes = await js(`(() => {
    const B = window.LabelBarcode;
    const out = { types: B.TYPES.map(t => [t.btype, t.id, t.name]) };
    function enc(id, btype, text) { try { const r = B.encode(text, { btype }); return { kind: r.kind, len: r.bits ? r.bits.length : null, rows: r.matrix ? r.matrix.length : null, cols: r.matrix ? r.matrix[0].length : null }; } catch (e) { return { error: e.message }; } }
    out.upce = enc('upce', 15, '01234565');
    out.gs1128 = enc('gs1128', 16, '(01)12345678901231');
    out.dm = enc('dm', 12, 'HELLO-123');
    out.pdf = enc('pdf', 11, 'HELLO-123');
    out.upceBad = enc('upce', 15, '123');
    out.gsBad = enc('gs1128', 16, 'ABC');
    return out;
  })()`);
  check('新码制类型表（PDF417 / Data Matrix / UPC-E / GS1-128）', ['pdf417', 'datamatrix', 'upce', 'gs1128'].every((id) => codeRes.types.some((t) => t[1] === id)), JSON.stringify(codeRes.types));
  check('UPC-E 编码（1D bits）', codeRes.upce.kind === '1d' && codeRes.upce.len > 30, JSON.stringify(codeRes.upce));
  check('GS1-128 编码（1D bits）', codeRes.gs1128.kind === '1d' && codeRes.gs1128.len > 50, JSON.stringify(codeRes.gs1128));
  check('Data Matrix 编码（2D 方阵）', codeRes.dm.kind === '2d' && codeRes.dm.rows === codeRes.dm.cols && codeRes.dm.rows >= 10, JSON.stringify(codeRes.dm));
  check('PDF417 编码（2D 横向矩阵）', codeRes.pdf.kind === '2d' && codeRes.pdf.cols > codeRes.pdf.rows * 2, JSON.stringify(codeRes.pdf));
  check('无效内容给出明确错误', /UPC-E/.test(codeRes.upceBad.error || '') && /GS1-128/.test(codeRes.gsBad.error || ''), JSON.stringify({ upce: codeRes.upceBad, gs: codeRes.gsBad }));

  // 渲染每个新码制
  const renderRes = await js(`(() => {
    const out = {};
    const cases = [ [15, '01234565'], [16, '(01)12345678901231'], [12, 'HELLO-123'], [11, 'HELLO-123'] ];
    for (const [btype, text] of cases) {
      try {
        const doc = window.LabelLSDX.create(5000, 3000);
        const id = doc.addBarcode(2500, 1400);
        doc.setChildAttr(id, 'barcode', 'btype', String(btype));
        doc.setChildAttr(id, 'barcode', 'high', '700');
        doc.setObjAttr(id, 'left', '300'); doc.setObjAttr(id, 'right', '4700');
        doc.setObjAttr(id, 'top', '300'); doc.setObjAttr(id, 'bottom', '1500');
        const vid = doc.varIdOfObj(id); doc.setVarText(vid, text);
        const c = window.LabelRender.renderToCanvas(doc, 0.12, { sheet: true, showBorder: false });
        const x = c.getContext('2d'); const d = x.getImageData(0, 0, c.width, c.height).data;
        let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 80 && d[i + 1] < 80 && d[i + 2] < 80) dark++;
        out[btype] = { w: c.width, h: c.height, dark };
      } catch (e) { out[btype] = { error: e.message }; }
    }
    return out;
  })()`);
  check('新码制实际渲染出黑色条码模块', [15, 16, 12, 11].every((b) => renderRes[b] && renderRes[b].dark > 100), JSON.stringify(renderRes));

  // ---------- 2. 内置模板 ----------
  const tplRes = await js(`(() => {
    const T = window.__labeltest;
    const list = T.BUILTIN_TEMPLATES.map(t => {
      const b = T.buildBuiltinTemplate(t.key);
      const si = b ? window.LabelRender.sheetInfo(b.doc) : null;
      let dark = -1;
      try { const c = window.LabelRender.renderToCanvas(b.doc, 0.04, { sheet: true }); dark = c.width; } catch (e) {}
      return { key: t.key, name: t.name, objs: b && b.doc.objects().length, w: si && si.cellW, h: si && si.cellH, dark };
    });
    return list;
  })()`);
  check('6 个内置模板均可生成且含对象、可渲染', tplRes.length === 6 && tplRes.every((t) => t.objs >= 2 && t.w > 0 && t.h > 0 && t.dark > 0), JSON.stringify(tplRes));

  // ---------- 3. 模板库界面：打开内置模板 ----------
  await js(`(async () => {
    const T = window.__labeltest;
    T.applyLanguage('zh');
    T.openTemplateLibraryDialog();
    await new Promise(r => setTimeout(r, 800));
  })()`);
  await sleep(300);
  const libZh = await js(`(() => {
    const box = document.getElementById('modalBox');
    return { title: document.getElementById('modalTitle').textContent, cards: box.querySelectorAll('.tpl-card').length,
      categories: Array.from(box.querySelectorAll('.tpl-cat')).map(x => x.textContent),
      saveBtn: !!document.getElementById('tplSaveCurrent'), search: !!document.getElementById('tplSearch'),
      thumbs: box.querySelectorAll('.tpl-card .tpl-thumb img').length };
  })()`);
  check('模板库中文弹窗（6 个内置卡片 + 分类 + 搜索 + 保存按钮）', libZh.title === '模板库' && libZh.cards === 6 && libZh.categories.includes('我的模板') && libZh.saveBtn && libZh.search, JSON.stringify(libZh));

  const openTpl = await js(`(async () => {
    const before = document.querySelectorAll('.tab-item').length;
    const b = document.querySelector('.tpl-open');
    if (b) b.click();
    await new Promise(r => setTimeout(r, 500));
    const T = window.__labeltest;
    return { before, after: document.querySelectorAll('.tab-item').length, closed: document.getElementById('modalMask').classList.contains('hidden'), docName: T.S.docName, objs: T.S.doc.objects().length, dirty: T.S.dirty };
  })()`);
  check('从模板库打开内置模板为新标签页', openTpl.after === openTpl.before + 1 && openTpl.closed && openTpl.objs >= 2 && openTpl.dirty, JSON.stringify(openTpl));

  // 保存当前为模板（直接调用 preload API + 界面确认）
  const saveRes = await js(`(async () => {
    const T = window.__labeltest;
    const r = await lt.saveTemplate({ xml: T.S.doc.serialize(), name: '测试模板 A' });
    const list = await lt.listTemplates();
    return { r, count: list.ok ? list.list.length : -1, first: list.ok && list.list[0] };
  })()`);
  check('保存自定义模板到本机“我的模板”', saveRes.r && saveRes.r.ok && saveRes.count === 1 && /测试模板/.test(saveRes.r.fileName), JSON.stringify(saveRes));

  const libUser = await js(`(async () => {
    const T = window.__labeltest;
    T.openTemplateLibraryDialog();
    await new Promise(r => setTimeout(r, 700));
    const box = document.getElementById('modalBox');
    const cards = box.querySelectorAll('.tpl-card').length;
    const cat = Array.from(box.querySelectorAll('.tpl-cat')).find(x => x.dataset.cat === '我的模板');
    if (cat) cat.click();
    await new Promise(r => setTimeout(r, 150));
    return { cards, myCards: box.querySelectorAll('.tpl-card').length, delBtn: !!box.querySelector('.tpl-del'), txt: box.innerText.slice(0, 300) };
  })()`);
  check('模板库显示“我的模板”并可按分类筛选', libUser.cards === 7 && libUser.myCards === 1 && libUser.delBtn, JSON.stringify({ cards: libUser.cards, my: libUser.myCards, del: libUser.delBtn }));

  // 删除我的模板（确认后）
  await js(`(async () => { const d = document.querySelector('.tpl-del'); if (d) d.click(); await new Promise(r => setTimeout(r, 200)); })()`);
  await sleep(150);
  const delConfirm = await js(`(() => ({ title: document.getElementById('modalTitle').textContent, text: document.getElementById('modalBox').innerText.replace(/\\s+/g,' ').slice(0,200) }))()`);
  check('删除模板弹出确认', /删除模板/.test(delConfirm.title), JSON.stringify(delConfirm));
  const delRes = await js(`(async () => {
    const btn = document.querySelector('#modalFoot .btn.primary'); if (btn) btn.click();
    await new Promise(r => setTimeout(r, 800));
    const list = await lt.listTemplates();
    const box = document.getElementById('modalBox');
    return { count: list.ok ? list.list.length : -1, cards: box.querySelectorAll('.tpl-card').length };
  })()`);
  check('确认删除后本机模板与卡片移除', delRes.count === 0 && delRes.cards === 6, JSON.stringify(delRes));

  // 英文模板库无残留中文
  const libEn = await js(`(async () => {
    const T = window.__labeltest;
    T.applyLanguage('en');
    T.openTemplateLibraryDialog();
    await new Promise(r => setTimeout(r, 900));
    const SKIP = /^(SCRIPT|STYLE|CANVAS|TEXTAREA|INPUT|NOSCRIPT)$/;
    function visible(el) { if (!el || !el.isConnected) return false; if (el.closest && el.closest('.hidden')) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden'; }
    const bad = [];
    (function walk(n) {
      if (!n) return;
      if (n.nodeType === 3) {
        const p = n.parentElement;
        if (!p || p.closest('[data-no-i18n]') || SKIP.test(p.tagName || '') || !visible(p)) return;
        const s = String(n.nodeValue || '').trim();
        if (/[\\u4e00-\\u9fff]/.test(s) && bad.length < 40) bad.push('text:' + s.slice(0, 80));
        return;
      }
      if (n.nodeType !== 1) return;
      if (n.hasAttribute && n.hasAttribute('data-no-i18n')) return;
      if (visible(n)) ['title','placeholder','aria-label'].forEach(a => { if (n.hasAttribute(a)) { const s = n.getAttribute(a) || ''; if (/[\\u4e00-\\u9fff]/.test(s) && bad.length < 40) bad.push('@' + a + ':' + s.slice(0, 80)); } });
      if (SKIP.test(n.tagName || '')) return;
      for (const c of n.childNodes) walk(c);
    })(document.getElementById('modalBox'));
    const out = { title: document.getElementById('modalTitle').textContent, cards: document.querySelectorAll('.tpl-card').length, bad, sample: document.getElementById('modalBox').innerText.replace(/\\s+/g,' ').slice(0,260) };
    document.getElementById('modalClose').click();
    return out;
  })()`);
  check('英文模板库无残留中文', libEn.title === 'Template Library' && libEn.cards === 6 && libEn.bad.length === 0, JSON.stringify(libEn));

  // ---------- 4. 打印历史与重打计划 ----------
  const histSetup = await js(`(async () => {
    const T = window.__labeltest;
    T.applyLanguage('zh');
    const doc = window.LabelLSDX.create(4000, 3000);
    const tid = doc.addText(2000, 1900);
    const bid = doc.addBarcode(2000, 780);
    const tv = doc.varIdOfObj(tid), bv = doc.varIdOfObj(bid);
    T.S.doc = doc; T.S.docName = 'hist-test.lsdx';
    const batch = window.LabelBatch.normalizeBatch({
      fileName: 'demo.csv', headers: ['sku', 'name', 'qty'],
      rows: [['A-001', 'Uno', '1'], ['A-002', 'Dos', '2']],
      mapping: Object.fromEntries([[String(tv), 'name'], [String(bv), 'sku']]),
      copiesCol: 'qty', copiesPerRow: 1
    });
    T.clearPrintHistory();
    const r1 = await T.recordPrintHistory('label', { pages: 2, widthMm: 42, heightMm: 30, thumbUrl: '', copies: 2, singleCopy: 1, showBorder: true });
    const r2 = await T.recordPrintHistory('batch', { pages: 3, widthMm: 42, heightMm: 30, thumbUrl: '', batch });
    const list = T.loadPrintHistory();
    const p1 = await T.buildHistoryReprint(r1.id);
    const p2 = await T.buildHistoryReprint(r2.id);
    return {
      count: list.length, kinds: list.map(x => x.kind),
      singlePages: p1.o.copies, singlePg: (p1.o.html.match(/class="pg"/g) || []).length,
      batchPages: p2.o.copies, batchPg: (p2.o.html.match(/class="pg"/g) || []).length,
      singleCopies: p1.rec.copies, batchReprintable: p2.rec.reprintable
    };
  })()`);
  check('打印历史记录单张与批量（各保留模板/数据）', histSetup.count === 2 && histSetup.kinds.join(',') === 'batch,label', JSON.stringify({ count: histSetup.count, kinds: histSetup.kinds }));
  check('重打生成计划：单张 2 页 / 批量 3 页', histSetup.singlePages === 2 && histSetup.singlePg === 2 && histSetup.batchPages === 3 && histSetup.batchPg === 3, JSON.stringify(histSetup));

  const histDlg = await js(`(async () => {
    const T = window.__labeltest;
    T.openPrintHistoryDialog();
    await new Promise(r => setTimeout(r, 250));
    const box = document.getElementById('modalBox');
    const out = { title: document.getElementById('modalTitle').textContent, items: box.querySelectorAll('.hist-item').length,
      text: box.innerText.replace(/\\s+/g,' ').slice(0, 320), buttons: Array.from(box.querySelectorAll('.hist-reprint')).map(b => [b.textContent, b.disabled]) };
    document.getElementById('modalClose').click();
    return out;
  })()`);
  check('打印历史弹窗显示 2 条记录与重打按钮', histDlg.title === '打印历史' && histDlg.items === 2 && histDlg.buttons.length === 2 && histDlg.buttons.every(b => !b[1]), JSON.stringify(histDlg));

  const histEn = await js(`(async () => {
    const T = window.__labeltest;
    T.applyLanguage('en');
    T.openPrintHistoryDialog();
    await new Promise(r => setTimeout(r, 300));
    const SKIP = /^(SCRIPT|STYLE|CANVAS|TEXTAREA|INPUT|NOSCRIPT)$/;
    function visible(el) { if (!el || !el.isConnected) return false; if (el.closest && el.closest('.hidden')) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden'; }
    const bad = [];
    (function walk(n) {
      if (!n) return;
      if (n.nodeType === 3) {
        const p = n.parentElement;
        if (!p || p.closest('[data-no-i18n]') || SKIP.test(p.tagName || '') || !visible(p)) return;
        const s = String(n.nodeValue || '').trim();
        if (/[\\u4e00-\\u9fff]/.test(s) && bad.length < 40) bad.push('text:' + s.slice(0, 80));
        return;
      }
      if (n.nodeType !== 1) return;
      if (n.hasAttribute && n.hasAttribute('data-no-i18n')) return;
      if (visible(n)) ['title','placeholder','aria-label'].forEach(a => { if (n.hasAttribute(a)) { const s = n.getAttribute(a) || ''; if (/[\\u4e00-\\u9fff]/.test(s) && bad.length < 40) bad.push('@' + a + ':' + s.slice(0, 80)); } });
      if (SKIP.test(n.tagName || '')) return;
      for (const c of n.childNodes) walk(c);
    })(document.getElementById('modalBox'));
    const out = { title: document.getElementById('modalTitle').textContent, items: document.querySelectorAll('.hist-item').length, bad, text: document.getElementById('modalBox').innerText.replace(/\\s+/g,' ').slice(0,260) };
    document.getElementById('modalClose').click();
    return out;
  })()`);
  check('英文打印历史弹窗无残留中文', histEn.title === 'Print History' && histEn.items === 2 && histEn.bad.length === 0, JSON.stringify(histEn));

  // 清空历史
  const cleared = await js(`(() => { const T = window.__labeltest; T.clearPrintHistory(); return T.loadPrintHistory().length; })()`);
  check('清空打印历史', cleared === 0, String(cleared));

  check('无 console 报错', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));

  fs.writeFileSync(path.join(OUT, 'v38-results.json'), JSON.stringify(results, null, 2));
  const pass = results.filter(r => r.pass).length;
  console.log('\n==== v38 ' + pass + '/' + results.length + ' passed ====');
  win.destroy();
  app.exit(pass === results.length ? 0 : 1);
}).catch((err) => { console.error(err); app.exit(2); });
