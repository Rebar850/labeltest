/*
 * test/v37.js — v3.7.0 批量数据 / 打印前检查 / 打印校准
 * 运行：electron test/v37.js
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');
const results = [];
function check(name, cond, extra) {
  results.push({ name, pass: !!cond, extra: extra === undefined ? '' : String(extra) });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  → ' + extra : ''));
}
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const consoleErrors = [];
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, backgroundColor: '#eef2f7', webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') { consoleErrors.push(String(e.message || '')); console.log('CONSOLE_ERR ' + String(e.message || '')); } });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null, onLanguage: () => {} });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 700));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  await js(`(() => { try { ['labeltest.theme','labeltest.settings','labeltest.recent','labeltest.lastDir'].forEach(k => localStorage.removeItem(k)); } catch(e) {} })()`);
  await win.webContents.reload();
  await new Promise((r) => setTimeout(r, 900));

  // ---------- 纯逻辑：CSV/TSV 解析 ----------
  const parseRes = await js(`(() => {
    const B = window.LabelBatch;
    const out = {};
    const csv = 'sku,name,qty\\r\\n"A-1,Red","He said ""Hi""",2\\r\\n\\r\\nA-2,Blue,1\\r\\n';
    const r1 = B.parseDelimited(B.decodeBytes(new TextEncoder().encode(csv)));
    out.csv = { headers: r1.headers, rows: r1.rows, delim: r1.delimiter };
    const tsv = 'a\\tb\\n1\\t2\\n3\\t4';
    const r2 = B.parseDelimited(tsv);
    out.tsv = { headers: r2.headers, rows: r2.rows, delim: r2.delimiter };
    const semi = 'a;b\\n1;2';
    const r3 = B.parseDelimited(semi);
    out.semi = { headers: r3.headers, rows: r3.rows, delim: r3.delimiter };
    const gbk = new Uint8Array([0xD5,0xC5,0xC8,0xFD]); // 张三 GBK
    out.gbk = B.decodeBytes(gbk);
    const b = B.defaultBatch();
    b.headers = ['a']; b.rows = [['x']]; b.mapping = { '5': 'a' };
    out.binding = B.exportBinding(b, null);
    out.applySame = B.applyBinding(Object.assign(B.defaultBatch(), { headers: ['a'], rows: [['x']] }), out.binding).mapping;
    out.applyDiff = B.applyBinding(Object.assign(B.defaultBatch(), { headers: ['b'], rows: [['x']] }), out.binding).mapping;
    return out;
  })()`);
  check('CSV 解析（引号、逗号、空行）', parseRes.csv.delim === ',' && parseRes.csv.headers.join('|') === 'sku|name|qty' && parseRes.csv.rows.length === 2 && parseRes.csv.rows[0][0] === 'A-1,Red' && parseRes.csv.rows[0][1] === 'He said "Hi"', JSON.stringify(parseRes.csv));
  check('TSV / 分号分隔自动识别', parseRes.tsv.delim === '\t' && parseRes.tsv.rows.length === 2 && parseRes.semi.delim === ';' && parseRes.semi.rows[0][1] === '2', JSON.stringify({ tsv: parseRes.tsv, semi: parseRes.semi }));
  check('GBK 回退解码', parseRes.gbk === '张三', parseRes.gbk);
  check('映射绑定导出/同表头复用/异表头不复用', parseRes.binding.mapping['5'] === 'a' && parseRes.applySame['5'] === 'a' && !parseRes.applyDiff['5'], JSON.stringify({ same: parseRes.applySame, diff: parseRes.applyDiff }));

  // ---------- 文档 + 批量状态 ----------
  const setup = await js(`(() => {
    const T = window.__labeltest;
    const doc = window.LabelLSDX.create(4000, 3000);
    const tid = doc.addText(2000, 1900);
    const bid = doc.addBarcode(2000, 780);
    const tv = doc.varIdOfObj(tid);
    const bv = doc.varIdOfObj(bid);
    T.S.doc = doc;
    T.S.docName = 'v37-test.lsdx';
    T.S.sel = [];
    const b = window.LabelBatch.normalizeBatch({
      fileName: 'demo.csv',
      headers: ['sku', 'name', 'qty'],
      rows: [['A-001', 'Uno', '2'], ['A-002', 'Dos', '1'], ['A-003', 'Tres', '3']],
      mapping: Object.fromEntries([[String(tv), 'name'], [String(bv), 'sku']]),
      serialStart: 10, serialStep: 5, serialPad: 3,
      copiesCol: 'qty', copiesPerRow: 1, previewRow: 0
    });
    T.S.batch = b;
    if (T.render) T.render();
    return { tv, bv, tid, bid, mapping: b.mapping, total: window.LabelBatch.totalPages(b) };
  })()`);
  check('批量状态与预计页数（份数列 2+1+3=6）', setup.total === 6 && setup.mapping[setup.tv] === 'name' && setup.mapping[setup.bv] === 'sku', JSON.stringify(setup));

  const issueRes = await js(`(() => {
    const T = window.__labeltest;
    const doc = T.S.doc, b = T.S.batch;
    const out = {};
    const clean = T.collectBatchIssues(doc, b);
    out.clean = { errors: clean.errors.length, warnings: clean.warnings.length, firstE: clean.errors[0] || null, firstW: clean.warnings[0] || null };
    const unmapped = Object.assign({}, b, { mapping: { [String(Object.keys(b.mapping)[0])]: 'name' } });
    const u = T.collectBatchIssues(doc, unmapped);
    out.unmapped = { errors: u.errors.map(e => e.code || e.msg || String(e)).slice(0, 6), warnings: u.warnings.length };
    const badCopies = Object.assign({}, b, { rows: [['A-001', 'Uno', '0']] });
    const bc = T.collectBatchIssues(doc, badCopies);
    out.badCopies = bc.errors.map(e => e.code || e.msg || String(e)).slice(0, 6);
    const badBar = Object.assign({}, b, { rows: [['', '', '1']] });
    const bb = T.collectBatchIssues(doc, badBar);
    out.badBar = { errors: bb.errors.map(e => e.code || e.msg || String(e)).slice(0, 8), warnings: bb.warnings.map(w => w.code || w.msg || String(w)).slice(0, 4) };
    const edit = window.LabelLSDX.parse(doc.serialize(), doc.fileName);
    const tv = Object.keys(b.mapping).find(k => b.mapping[k] === 'name');
    const bv = Object.keys(b.mapping).find(k => b.mapping[k] === 'sku');
    edit.setVarText(tv, '');
    edit.setVarText(bv, '');
    const dIssues = T.collectDocIssues(edit, { geometry: true, values: true });
    out.doc = { errors: dIssues.errors.map(e => e.code || e.msg || String(e)), warnings: dIssues.warnings.map(w => w.code || w.msg || String(w)) };
    const objs = edit.objects();
    edit.setObjAttr(objs[0].id, 'left', '9000'); edit.setObjAttr(objs[0].id, 'top', '9000');
    edit.setObjAttr(objs[0].id, 'right', '9500'); edit.setObjAttr(objs[0].id, 'bottom', '9500');
    const geo = T.collectDocIssues(edit, { geometry: true, values: false });
    out.geo = { errors: geo.errors.length, warnings: geo.warnings.map(w => w.code || w.msg || String(w)).slice(0, 4) };
    return out;
  })()`);
  check('批量数据无错误（3 行映射完整）', issueRes.clean.errors === 0 && issueRes.clean.firstE === null, JSON.stringify(issueRes.clean));
  check('未映射关联变量报错', issueRes.unmapped.errors.length >= 1, JSON.stringify(issueRes.unmapped));
  check('非法份数（0）报错', issueRes.badCopies.some(s => /份数|copies/i.test(s)), JSON.stringify(issueRes.badCopies));
  check('空条码报错 / 空文字为警告', issueRes.badBar.errors.length >= 1 && issueRes.badBar.warnings.length >= 1, JSON.stringify(issueRes.badBar));
  check('空文字 / 空条码检查（单独文档）', issueRes.doc.errors.length >= 1 && issueRes.doc.warnings.length >= 1, JSON.stringify(issueRes.doc));
  check('对象越界检查', issueRes.geo.warnings.length >= 1 || issueRes.geo.errors.length >= 1, JSON.stringify(issueRes.geo));

  // 非法条码：条码值填非数字到 EAN-13 条码
  const badBarCode = await js(`(() => {
    const T = window.__labeltest;
    const doc = window.LabelLSDX.parse(T.S.doc.serialize(), T.S.doc.fileName);
    const objs = doc.objects();
    const bar = objs.find(o => o.kind === 'barcode');
    // 把条码类型改成 EAN-13 再填非法字符（通过 XML 修改最稳妥）
    const xml = doc.serialize().replace('btype="2"', 'btype="5"');
    const d2 = window.LabelLSDX.parse(xml, doc.fileName);
    const vid = Object.keys(T.S.batch.mapping).find(k => T.S.batch.mapping[k] === 'sku');
    d2.setVarText(vid, 'ABC-123');
    T.S.batch.rows[0][0] = 'ABC-123';
    const iss = T.collectBatchIssues(d2, T.S.batch);
    T.S.batch.rows[0][0] = 'A-001';
    return { exists: !!bar, errors: iss.errors.map(e => e.code || e.msg || String(e)).slice(0, 8), warnings: iss.warnings.map(w => w.code || w.msg || String(w)).slice(0, 4) };
  })()`);
  check('非法条码值（EAN-13 填字母）报错', badBarCode.errors.length >= 1, JSON.stringify(badBarCode));

  // ---------- 批量预览页面生成（不调用系统打印） ----------
  const pageRes = await js(`(async () => {
    const T = window.__labeltest;
    const plan = await T.buildBatchPages(T.S.batch);
    return { count: plan.pages.length, wMm: plan.widthMm, hMm: plan.heightMm, allPng: plan.pages.every(u => /^data:image\\/png;base64,/.test(u)), distinct: new Set(plan.pages).size };
  })()`);
  check('批量页面生成（3 行按份数 2+1+3=6 页，纸张 42×30mm PNG）', pageRes.count === 6 && Math.abs(pageRes.wMm - 42) < 0.01 && Math.abs(pageRes.hMm - 30) < 0.01 && pageRes.allPng && pageRes.distinct >= 3, JSON.stringify({ count: pageRes.count, wMm: pageRes.wMm, hMm: pageRes.hMm, allPng: pageRes.allPng, distinct: pageRes.distinct }));

  // ---------- 页面渲染差异检查 ----------
  const rowChange = await js(`(() => {
    const T = window.__labeltest;
    const xml = T.S.doc.serialize();
    const a = window.LabelLSDX.parse(xml, 't.lsdx');
    const b = window.LabelLSDX.parse(xml, 't.lsdx');
    const dateText = window.LabelBatch.formatDate();
    const b0 = window.LabelBatch.normalizeBatch(Object.assign({}, T.S.batch, { rows: [['A-001', 'Uno', '1']] }));
    const b1 = window.LabelBatch.normalizeBatch(Object.assign({}, T.S.batch, { rows: [['A-002', 'Dos', '1']] }));
    window.LabelBatch.applyRow(a, b0, 0, dateText);
    window.LabelBatch.applyRow(b, b1, 0, dateText);
    const va = a.varText(T.S.batch.mapping ? Object.keys(T.S.batch.mapping).find(k => T.S.batch.mapping[k] === 'name') : '');
    const vb = b.varText(Object.keys(T.S.batch.mapping).find(k => T.S.batch.mapping[k] === 'name'));
    return { va, vb, orig: T.S.doc.varText(Object.keys(T.S.batch.mapping).find(k => T.S.batch.mapping[k] === 'name')) };
  })()`);
  check('applyRow 逐行替换变量且不修改原模板', rowChange.va === 'Uno' && rowChange.vb === 'Dos' && rowChange.orig === '文本内容', JSON.stringify(rowChange));

  // ---------- 打印校准偏移 ----------
  const offsetRes = await js(`(() => {
    const T = window.__labeltest;
    const saved = JSON.parse(JSON.stringify(T.S.settings.printOffset || {}));
    T.S.settings.printOffset = { active: 'Shift', schemes: [{ name: '__default__', x: 0, y: 0 }, { name: 'Shift', x: 1.5, y: -0.5 }] };
    const act = T.activePrintOffset();
    const htmlOn = T.buildPrintHtml({ copies: 1 });
    const htmlOff = T.buildPrintHtml({ copies: 1, offset: false });
    const htmlBatch = T.buildPrintHtml({ pages: ['data:image/png;base64,AA==', 'data:image/png;base64,AA=='], widthMm: 40, heightMm: 30 });
    T.S.settings.printOffset = saved;
    return {
      active: act,
      onHas: htmlOn.html.includes('left:1.5mm;top:-0.5mm') || htmlOn.html.includes('left:1.50mm;top:-0.50mm'),
      offZero: htmlOff.html.includes('left:0mm;top:0mm') || htmlOff.html.includes('left:0;top:0') || !htmlOff.html.includes('1.5mm'),
      batchHas: htmlBatch.html.includes('left:1.5mm;top:-0.5mm') || htmlBatch.html.includes('left:1.50mm;top:-0.50mm'),
      batchPages: (htmlBatch.html.match(/class="pg"/g) || []).length,
      offsetSnippetOn: (htmlOn.html.match(/left:[^;]+;top:[^"]+/) || [''])[0],
      offsetSnippetOff: (htmlOff.html.match(/left:[^;]+;top:[^"]+/) || [''])[0]
    };
  })()`);
  check('打印校准方案激活（X 1.5 / Y -0.5 mm）', offsetRes.active.x === 1.5 && offsetRes.active.y === -0.5 && offsetRes.active.label === 'Shift', JSON.stringify(offsetRes.active));
  check('系统打印默认应用校准偏移', offsetRes.onHas, offsetRes.offsetSnippetOn);
  check('导出/关闭偏移时不应用校准', offsetRes.offZero, offsetRes.offsetSnippetOff);
  check('批量打印页面带校准偏移且页数正确', offsetRes.batchHas && offsetRes.batchPages === 2, JSON.stringify({ batchHas: offsetRes.batchHas, pages: offsetRes.batchPages }));

  // ---------- 界面：中文批量弹窗 ----------
  const zhDialog = await js(`(async () => {
    const T = window.__labeltest;
    T.applyLanguage('zh');
    T.openBatchDataDialog();
    await new Promise(r => setTimeout(r, 600));
    const box = document.getElementById('modalBox');
    const out = {
      title: document.getElementById('modalTitle').textContent,
      text: box.innerText.replace(/\\s+/g, ' ').slice(0, 500),
      hasTable: !!box.querySelector('table'),
      hasPreview: !!box.querySelector('img, canvas'),
      buttons: Array.from(document.querySelectorAll('#modalFoot .btn')).map(b => b.textContent),
      rows: box.querySelectorAll('tbody tr').length
    };
    document.getElementById('modalClose').click();
    await new Promise(r => setTimeout(r, 100));
    return out;
  })()`);
  check('中文批量数据弹窗（标题/表格/预览/按钮）', zhDialog.title.includes('批量数据') && zhDialog.hasTable && zhDialog.hasPreview && zhDialog.rows >= 3 && zhDialog.text.includes('A-001') && zhDialog.buttons.some(b => b.includes('批量打印')), JSON.stringify(zhDialog));

  // ---------- 界面：英文批量弹窗无残留中文 ----------
  const enDialog = await js(`(async () => {
    const T = window.__labeltest;
    T.applyLanguage('en');
    T.openBatchDataDialog();
    await new Promise(r => setTimeout(r, 700));
    const SKIP = /^(SCRIPT|STYLE|CANVAS|TEXTAREA|INPUT|NOSCRIPT)$/;
    function visible(el) { if (!el || !el.isConnected) return false; if (el.closest && el.closest('.hidden')) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0'; }
    const bad = [];
    (function walk(root) {
      const n = root;
      if (!n) return;
      if (n.nodeType === 3) {
        const p = n.parentElement;
        if (!p || p.closest('[data-no-i18n]') || SKIP.test(p.tagName || '') || !visible(p)) return;
        const s = String(n.nodeValue || '').trim();
        if (/[\\u4e00-\\u9fff]/.test(s) && bad.length < 60) bad.push('text:' + s.slice(0, 80));
        return;
      }
      if (n.nodeType !== 1) return;
      if (n.hasAttribute && n.hasAttribute('data-no-i18n')) return;
      if (visible(n)) ['title','placeholder','aria-label'].forEach(a => { if (n.hasAttribute(a)) { const s = n.getAttribute(a) || ''; if (/[\\u4e00-\\u9fff]/.test(s) && bad.length < 60) bad.push('@' + a + ':' + s.slice(0, 80)); } });
      if (SKIP.test(n.tagName || '')) return;
      for (const c of n.childNodes) walk(c);
    })(document.getElementById('modalBox'));
    const out = {
      title: document.getElementById('modalTitle').textContent,
      bad,
      text: document.getElementById('modalBox').innerText.replace(/\\s+/g, ' ').slice(0, 500),
      buttons: Array.from(document.querySelectorAll('#modalFoot .btn')).map(b => b.textContent)
    };
    document.getElementById('modalClose').click();
    await new Promise(r => setTimeout(r, 120));
    return out;
  })()`);
  check('英文批量数据弹窗无残留中文', enDialog.title === 'Batch Data & Print' && enDialog.bad.length === 0 && enDialog.buttons.every(b => !/[\u4e00-\u9fff]/.test(b)), JSON.stringify({ title: enDialog.title, bad: enDialog.bad.slice(0, 12), buttons: enDialog.buttons }));

  // 英文系统选项：打印校准默认方案显示 Default，无中文
  const enSys = await js(`(async () => {
    const T = window.__labeltest;
    T.openSystemOptionsDialog();
    await new Promise(r => setTimeout(r, 350));
    const box = document.getElementById('modalBox');
    const sel = document.getElementById('soOffsetScheme');
    const out = {
      title: document.getElementById('modalTitle').textContent,
      schemeText: sel ? sel.options[sel.selectedIndex].textContent : '',
      inputVal: document.querySelector('#modalBody input[data-i18n]') ? null : null,
      textHasCal: box.innerText.includes('Print Calibration Offset'),
      bad: Array.from(box.querySelectorAll('*')).filter(el => !el.closest('[data-no-i18n]') && /^(OPTION|LABEL|DIV|SPAN|BUTTON|TD|TH)$/.test(el.tagName)).map(el => (el.children.length === 0 ? el.textContent : '')).filter(s => /[\\u4e00-\\u9fff]/.test(s)).slice(0, 20)
    };
    document.getElementById('modalClose').click();
    await new Promise(r => setTimeout(r, 100));
    return out;
  })()`);
  check('英文系统选项：校准默认显示 Default 且无中文', enSys.schemeText === 'Default' && enSys.textHasCal && enSys.bad.length === 0, JSON.stringify(enSys));

  // 切回中文并测试打开“打印前检查”弹窗
  const checkDialog = await js(`(async () => {
    const T = window.__labeltest;
    T.applyLanguage('zh');
    T.openBatchDataDialog();
    await new Promise(r => setTimeout(r, 500));
    T.cmdPrintCheck();
    await new Promise(r => setTimeout(r, 500));
    const out = { title: document.getElementById('modalTitle').textContent, text: document.getElementById('modalBox').innerText.replace(/\\s+/g, ' ').slice(0, 400), open: !document.getElementById('modalMask').classList.contains('hidden') };
    document.getElementById('modalClose').click();
    return out;
  })()`);
  check('打印前检查（批量有映射时检查全部数据）', checkDialog.open, JSON.stringify(checkDialog));

  check('无 console 报错', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));
  await js(`(() => { const T = window.__labeltest; T.applyLanguage && T.applyLanguage('zh'); return 1; })()`).catch(() => {});

  fs.writeFileSync(path.join(OUT, 'v37-results.json'), JSON.stringify(results, null, 2));
  const pass = results.filter(r => r.pass).length;
  console.log('\n==== v37 ' + pass + '/' + results.length + ' passed ====');
  win.destroy();
  app.exit(pass === results.length ? 0 : 1);
}).catch((err) => { console.error(err); app.exit(2); });
