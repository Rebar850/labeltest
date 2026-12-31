/*
 * test/smoke.js — Electron 端到端冒烟测试（node_modules/.bin/electron test/smoke.js）
 * 验证：界面加载、放置对象、撤销/重做（新增 / 改文字 / 拖动）、对齐、保存往返、
 *       读取内置示例渲染、QR 生成→渲染→jsQR 解码、打印 HTML、导出 PDF、截图。
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const jsQR = require('jsqr');
const { PNG } = require('pngjs');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');
const TMP = path.join(os.tmpdir(), 'labeltest-smoke');
const SAMPLE_DIR = path.join(__dirname, 'fixtures');

const results = [];
function check(name, cond, extra) {
  results.push({ name, pass: !!cond, extra: extra === undefined ? '' : String(extra) });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  → ' + extra : ''));
}

function decodeQRFromPngBuffer(buf) {
  const png = PNG.sync.read(buf);
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  return code ? code.data : null;
}

app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(TMP, { recursive: true });
  const consoleErrors = [];
  const win = new BrowserWindow({
    width: 1440, height: 900, show: true, backgroundColor: '#eef2f7',
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true, nodeIntegration: false
    }
  });
  win.webContents.on('console-message', (e, level, message) => {
    const lvl = (e && e.level !== undefined) ? e.level : level;
    const msg = (e && e.message !== undefined) ? e.message : message;
    if (lvl === 'error' || lvl === 'warning' || lvl >= 2 || /error/i.test(String(msg))) consoleErrors.push(String(lvl) + ': ' + String(msg));
  });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  win.webContents.on('render-process-gone', (e, d) => { console.log('RENDER GONE', JSON.stringify(d)); app.exit(2); });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 900));

  const tmpFile = path.join(TMP, 'smoke-save.lsdx');
  const pdfFile = path.join(TMP, 'smoke.pdf');
  const pngFile = path.join(TMP, 'smoke.png');

  const script = `(async () => {
    const T = window.__labeltest; const out = {};
    const cv = document.getElementById('cv');
    const fire = (type, clientX, clientY, extra) => cv.dispatchEvent(new PointerEvent(type, Object.assign({ clientX, clientY, button: 0, buttons: 1, pointerId: 1, bubbles: true, cancelable: true }, extra || {})));
    const si = () => LabelRender.sheetInfo(T.S.doc);
    const toClient = (lx, ly) => { const r = cv.getBoundingClientRect(); const s = si(); const ppm = 8 * T.S.zoomPct / 100, pad = T.WORK_PAD / 100; return { x: r.left + (pad + (s.pageLeft + lx) / 100) * ppm, y: r.top + (pad + (s.pageTop + ly) / 100) * ppm }; };

    out.docCreated = !!T.S.doc;
    out.initialObjects = T.S.doc.objects().length;

    // ---- 1. 放置文字（工具栏工具 + 画布点击） ----
    await T.handleCommand('tools.text');
    out.modeAfterTool = T.S.mode;
    let p = toClient(600, 500);
    fire('pointerdown', p.x, p.y); fire('pointerup', p.x, p.y, { buttons: 0 });
    out.afterAddText = T.S.doc.objects().length;
    out.textType = T.S.doc.objects()[0] && T.S.doc.objects()[0].type;
    out.modeAfterPlace = T.S.mode;

    // ---- 2. 撤销 / 重做（新增） ----
    await T.handleCommand('edit.undo');
    out.afterUndoAdd = T.S.doc.objects().length;
    await T.handleCommand('edit.redo');
    out.afterRedoAdd = T.S.doc.objects().length;

    // ---- 3. 修改变量内容 → 撤销 / 重做 ----
    const obj0 = T.S.doc.objects()[0];
    const vid = T.S.doc.varIdOfObj(obj0.id);
    let vin = document.querySelector('#varList input');
    vin.value = 'HELLO-UNDO-123';
    vin.dispatchEvent(new Event('change', { bubbles: true }));
    out.varAfterEdit = T.S.doc.varText(T.S.doc.varIdOfObj(T.S.doc.objects()[0].id));
    await T.handleCommand('edit.undo');
    out.varAfterUndo = T.S.doc.varText(T.S.doc.varIdOfObj(T.S.doc.objects()[0].id));
    await T.handleCommand('edit.redo');
    out.varAfterRedo = T.S.doc.varText(T.S.doc.varIdOfObj(T.S.doc.objects()[0].id));

    // ---- 4. 拖动对象 → 撤销 / 重做 ----
    const b0 = LabelRender.boxOf(T.S.doc.objects()[0].el);
    const c0 = toClient((b0.left + b0.right) / 2, (b0.top + b0.bottom) / 2);
    fire('pointerdown', c0.x, c0.y);
    const c1 = toClient((b0.left + b0.right) / 2 + 80, (b0.top + b0.bottom) / 2 + 40);
    fire('pointermove', c1.x, c1.y);
    fire('pointerup', c1.x, c1.y, { buttons: 0 });
    out.afterDragLeft = LabelRender.boxOf(T.S.doc.objects()[0].el).left;
    out.beforeDragLeft = b0.left;
    await T.handleCommand('edit.undo');
    out.leftAfterUndoDrag = LabelRender.boxOf(T.S.doc.objects()[0].el).left;
    await T.handleCommand('edit.redo');
    out.leftAfterRedoDrag = LabelRender.boxOf(T.S.doc.objects()[0].el).left;

    // ---- 5. 多选 + 对齐 + 撤销 ----
    await T.handleCommand('tools.rect');
    p = toClient(1200, 1500); fire('pointerdown', p.x, p.y); fire('pointerup', p.x, p.y, { buttons: 0 });
    await T.handleCommand('tools.rect');
    p = toClient(2200, 2100); fire('pointerdown', p.x, p.y); fire('pointerup', p.x, p.y, { buttons: 0 });
    out.afterTwoRects = T.S.doc.objects().length;
    await T.handleCommand('edit.selectAll');
    out.selectedCount = T.S.selected.length;
    const rectLeftsBefore = T.S.doc.objects().filter(o => o.type === 'drawrect').map(o => LabelRender.boxOf(o.el).left);
    await T.handleCommand('arrange.alignLeft');
    const rectLeftsAfter = T.S.doc.objects().filter(o => o.type === 'drawrect').map(o => LabelRender.boxOf(o.el).left);
    out.aligned = rectLeftsBefore[0] !== rectLeftsBefore[1] && rectLeftsAfter[0] === rectLeftsAfter[1];
    await T.handleCommand('edit.undo');
    const rectLeftsUndo = T.S.doc.objects().filter(o => o.type === 'drawrect').map(o => LabelRender.boxOf(o.el).left);
    out.alignUndo = rectLeftsUndo[0] !== rectLeftsUndo[1];

    // ---- 6. 分组 / 锁定 / 层次 ----
    await T.handleCommand('edit.selectAll');
    await T.handleCommand('arrange.group');
    out.grouped = T.S.doc.objects().filter(o => o.el.getAttribute('grp')).length;
    await T.handleCommand('arrange.ungroup');
    out.ungrouped = T.S.doc.objects().filter(o => o.el.getAttribute('grp')).length;
    await T.handleCommand('arrange.front');
    out.frontObj = T.S.doc.objects()[T.S.doc.objects().length - 1].type;

    // ---- 7. 保存往返 ----
    const xml = T.S.doc.serialize();
    out.xmlHasDeclaration = xml.startsWith('<?xml');
    const wr = await lt.writeFile(${JSON.stringify(tmpFile)}, xml);
    out.saveOk = wr.ok;
    const rd = await lt.readFile(${JSON.stringify(tmpFile)});
    const doc2 = LabelLSDX.parse(rd.data, 'smoke-save.lsdx');
    out.reloadObjects = doc2.objects().length;
    out.reloadTypes = doc2.objects().map(o => o.type).join(',');

    // ---- 8. 导出 PNG ----
    LabelRender.loadImages(T.S.doc);
    const pngCanvas = LabelRender.renderToCanvas(T.S.doc, 0.08, { sheet: true, printMode: true, showBorder: true });
    const pngB64 = pngCanvas.toDataURL('image/png').split(',')[1];
    const pwr = await lt.writeBuffer(${JSON.stringify(pngFile)}, pngB64);
    out.pngExportOk = pwr.ok; out.pngSize = pngCanvas.width + 'x' + pngCanvas.height;

    // ---- 9. 打印 HTML ----
    const ph = T.buildPrintHtml({ copies: 2 });
    out.printHtmlOk = ph.html.indexOf('@page') >= 0 && (ph.html.match(/class="pg"/g) || []).length === 2 && ph.html.indexOf('data:image/png;base64,') >= 0;
    out.printSize = ph.widthMm.toFixed(1) + 'x' + ph.heightMm.toFixed(1);

    // ---- 10. 导出 PDF ----
    const pdfRes = await lt.exportPdf({ html: T.buildPrintHtml({ copies: 1 }).html, widthMm: ph.widthMm, heightMm: ph.heightMm, filePath: ${JSON.stringify(pdfFile)} });
    out.pdfOk = pdfRes.ok; out.pdfErr = pdfRes.error || '';
    out.pdfPath = ${JSON.stringify(pdfFile)};
    out.pngPath = ${JSON.stringify(pngFile)};

    // ---- 11. QR：创建 → 渲染 → 导出像素 ----
    const qd = LabelLSDX.create(3000, 3000);
    const qid = qd.addBarcode(1500, 1300);
    const qel = qd.objById(qid);
    qd.setChildAttr(qid, 'barcode', 'btype', '10');
    const qvid = qd.varIdOfObj(qid);
    qd.setVarText(qvid, 'QR-TEST-123');
    const qc = LabelRender.renderToCanvas(qd, 0.12, { showBorder: false });
    out.qrCanvas = qc.width + 'x' + qc.height;
    out.qrPngB64 = qc.toDataURL('image/png').split(',')[1];
    // 也验证其它 1D 码制可编码
    const codes = {};
    for (const t of LabelBarcode.TYPES) {
      try {
        const sample = { code128: '12345678', code39: 'ABC-123', code93: 'ABC-123', codabar: '1234', ean13: '690123456789', ean8: '1234567', upca: '03600029145', itf: '12345678', itf14: '1234567890123', qr: 'HELLO', pdf417: 'HELLO-123', datamatrix: 'HELLO-123', upce: '01234565', gs1128: '(01)12345678901231' }[t.id];
        const r = LabelBarcode.encode(sample, { btype: t.btype, qrecc: 'M' });
        codes[t.id] = r.kind === '1d' ? r.bits.length : (r.matrix.length + 'x' + r.matrix[0].length);
      } catch (e) { codes[t.id] = 'ERR:' + e.message; }
    }
    out.codes = codes;

    // ---- 12. 内置示例解析+渲染 ----
    out.samples = [];
    const sampleNames = ['sample-1.lsdx', 'sample-2.lsdx', 'sample-3.lsdx'];
    for (const sn of sampleNames) {
      try {
        const rr = await lt.readFile(${JSON.stringify(SAMPLE_DIR)} + '\\\\' + sn);
        if (!rr.ok) { out.samples.push({ name: sn, error: rr.error }); continue; }
        const sd = LabelLSDX.parse(rr.data, sn);
        const sz = sd.labelSize();
        const sc = LabelRender.renderToCanvas(sd, 0.05, { sheet: true, showBorder: true });
        const g = sc.getContext('2d');
        const im = g.getImageData(0, 0, sc.width, sc.height).data;
        let dark = 0;
        for (let i = 0; i < im.length; i += 4) if (im[i] < 160) dark++;
        out.samples.push({ name: sn, w: sz.w, h: sz.h, objects: sd.objects().length, vars: sd.varEls().length, canvas: sc.width + 'x' + sc.height, darkPixels: dark });
      } catch (e) { out.samples.push({ name: sn, error: e.message }); }
    }

    // ---- 13. 新建空文档截图前复位：重新加载示例做界面截图由主进程完成 ----
    out.title = document.title;
    out.statusLabel = document.getElementById('stLabel').textContent;
    out.statusSel = document.getElementById('stSel').textContent;
    out.varRows = document.querySelectorAll('#varList .var-row').length;
    out.objRows = document.querySelectorAll('#objList .obj-row').length;
    out.undoBtnDisabled = document.getElementById('btnUndo').disabled;
    return out;
  })()`;

  let r = null;
  try {
    r = await win.webContents.executeJavaScript(script, true);
  } catch (err) {
    console.log('EXECUTE ERROR:', err && err.message || err);
    check('executeJavaScript', false, err && err.message);
  }
  if (r) {
    check('界面初始化 / 文档创建', r.docCreated === true && r.initialObjects === 0);
    check('工具模式：新建文字', r.modeAfterTool === 'text' && r.modeAfterPlace === 'select');
    check('画布点击放置文字对象', r.afterAddText === 1 && r.textType === 'drawtext', r.textType);
    check('撤销（新增）', r.afterUndoAdd === 0, r.afterUndoAdd);
    check('重做（新增）', r.afterRedoAdd === 1, r.afterRedoAdd);
    check('修改变量内容', r.varAfterEdit === 'HELLO-UNDO-123', r.varAfterEdit);
    check('撤销（变量修改）', r.varAfterUndo === '文本内容', r.varAfterUndo);
    check('重做（变量修改）', r.varAfterRedo === 'HELLO-UNDO-123', r.varAfterRedo);
    check('拖动对象（+0.8mm,+0.4mm）', r.afterDragLeft === r.beforeDragLeft + 80, r.beforeDragLeft + ' → ' + r.afterDragLeft);
    check('撤销（拖动）', r.leftAfterUndoDrag === r.beforeDragLeft, r.leftAfterUndoDrag);
    check('重做（拖动）', r.leftAfterRedoDrag === r.beforeDragLeft + 80, r.leftAfterRedoDrag);
    check('放置两个矩形', r.afterTwoRects === 3, r.afterTwoRects);
    check('全选', r.selectedCount === 3, r.selectedCount);
    check('左齐对齐', r.aligned === true);
    check('撤销（对齐）', r.alignUndo === true);
    check('组合', r.grouped === 3, r.grouped);
    check('取消组合', r.ungrouped === 0, r.ungrouped);
    check('移到最前', r.frontObj === 'drawrect', r.frontObj);
    check('保存 .lsdx', r.saveOk && r.xmlHasDeclaration && r.reloadObjects === 3, r.reloadTypes);
    check('导出 PNG（渲染画布）', r.pngExportOk && /^\d+x\d+$/.test(r.pngSize || ''), r.pngSize);
    check('打印 HTML 结构', r.printHtmlOk === true, r.printSize + ' mm');
    check('导出 PDF 文件', r.pdfOk && fs.existsSync(pdfFile) && fs.statSync(pdfFile).size > 800, r.pdfErr || (fs.existsSync(pdfFile) ? fs.statSync(pdfFile).size + ' bytes' : 'missing'));
    check('条码编码（全部码制）', r.codes && Object.keys(r.codes).every(k => !String(r.codes[k]).startsWith('ERR')), JSON.stringify(r.codes));
    // QR 解码
    let qrText = null;
    try { qrText = decodeQRFromPngBuffer(Buffer.from(r.qrPngB64, 'base64')); } catch (e) { qrText = 'ERR:' + e.message; }
    check('QR 端到端（生成→渲染→jsQR 解码）', qrText === 'QR-TEST-123', qrText);
    if (Array.isArray(r.samples)) {
      r.samples.forEach((s) => {
        check('内置示例解析+渲染 ' + s.name, !s.error && s.objects >= 0 && s.darkPixels > 200, s.error || (s.w + 'x' + s.h + ' units, ' + s.objects + ' objs, ' + s.canvas + 'px, dark=' + s.darkPixels));
      });
    }
    check('状态栏/列表', /^标签: 40\.0 × 30\.0 mm/.test(r.statusLabel || '') && (r.objRows === 3), JSON.stringify({ label: r.statusLabel, sel: r.statusSel, varRows: r.varRows, objRows: r.objRows }));
    check('页面无 console 报错', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
  }

  // ---- 截图 1：测试后当前界面 ----
  try {
    await new Promise((res) => setTimeout(res, 250));
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, 'shot-editor.png'), img.toPNG());
  } catch (e) { console.log('screenshot failed', e.message); }

  // ---- 截图 2：在编辑器中打开内置示例 sample-1 的实际界面 ----
  try {
    await win.webContents.executeJavaScript(`(async () => {
      const rd = await lt.readFile(${JSON.stringify(SAMPLE_DIR + '\\sample-1.lsdx')});
      const doc = LabelLSDX.parse(rd.data, 'sample-1.lsdx');
      const T = window.__labeltest;
      T.S.doc = doc; T.S.docName = 'sample-1.lsdx'; T.S.savedXml = doc.serialize(); T.S.selected = []; T.S.lastSnap = { xml: T.S.savedXml, sel: [] }; T.hist.undo = []; T.hist.redo = [];
      T.fitView();
      return doc.objects().length;
    })()`, true);
    await new Promise((res) => setTimeout(res, 400));
    // 选择第一个对象以展示选中框与属性面板
    await win.webContents.executeJavaScript(`(() => { const T = window.__labeltest; const o = T.S.doc.objects()[0]; if (o) { T.S.selected = [o.id]; } T.refreshAll(); return 1; })()`, true).catch(() => {});
    await new Promise((res) => setTimeout(res, 300));
    const img2 = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, 'shot-sample.png'), img2.toPNG());
  } catch (e) { console.log('sample screenshot failed', e.message); }

  const failed = results.filter((x) => !x.pass);
  console.log('\n==== ' + (results.length - failed.length) + '/' + results.length + ' 通过 ====');
  if (failed.length) console.log('失败项：\n' + failed.map((f) => ' - ' + f.name + ' ' + f.extra).join('\n'));
  fs.writeFileSync(path.join(OUT, 'smoke-result.json'), JSON.stringify({ results, raw: r }, null, 2));
  app.exit(failed.length ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(3); });