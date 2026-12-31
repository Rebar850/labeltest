/*
 * test/features.js — 进阶功能测试：剪贴板、锁定、键盘微调、手柄缩放、属性对话框（含校验回滚）、
 *                     标签格式对话框、打印预览、旋转、缩放、主题、帮助、快捷键。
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
  const win = new BrowserWindow({
    width: 1440, height: 900, show: true, backgroundColor: '#eef2f7',
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.webContents.on('console-message', (e) => {
    const lvl = e && e.level; const msg = e && e.message;
    if (lvl === 'error') consoleErrors.push(String(msg));
  });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 800));

  const js = (code) => win.webContents.executeJavaScript(code, true);
  const shot = async (name) => {
    for (let i = 0; i < 4; i++) {
      try {
        await new Promise((r) => setTimeout(r, 350));
        const img = await win.webContents.capturePage();
        fs.writeFileSync(path.join(OUT, name), img.toPNG());
        return;
      } catch (e) { console.log('capture retry ' + i + ': ' + e.message); await new Promise((r) => setTimeout(r, 400)); }
    }
  };

  // 公共辅助注入到页面
  await js(`window.__t = {
    cv: document.getElementById('cv'),
    fire(type, x, y, extra) { this.cv.dispatchEvent(new PointerEvent(type, Object.assign({ clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, bubbles: true, cancelable: true }, extra || {}))); },
    toClient(lx, ly) { const T = window.__labeltest; const r = this.cv.getBoundingClientRect(); const s = LabelRender.sheetInfo(T.S.doc); const ppm = 8 * T.S.zoomPct / 100, pad = T.WORK_PAD / 100; return { x: r.left + (pad + (s.pageLeft + lx) / 100) * ppm, y: r.top + (pad + (s.pageTop + ly) / 100) * ppm }; },
    key(key, opts) { document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key, bubbles: true, cancelable: true }, opts || {}))); },
    async cmd(id) { await window.__labeltest.handleCommand(id); },
    btn(id) { const b = document.getElementById(id); if (b) b.click(); },
    modalBtn(i) { const bs = document.querySelectorAll('#modalFoot .btn'); if (bs[i]) bs[i].click(); },
    sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
  }; 1`);

  // ---------- 1. 剪贴板：复制 / 粘贴 / 剪切 ----------
  let r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t; const out = {};
    await t.cmd('tools.text'); let p = t.toClient(700, 600); t.fire('pointerdown', p.x, p.y); t.fire('pointerup', p.x, p.y, { buttons: 0 });
    out.n1 = T.S.doc.objects().length;
    await t.cmd('edit.copy'); await t.cmd('edit.paste');
    out.n2 = T.S.doc.objects().length;
    out.pastedSelected = T.S.selected.length;
    out.pasteOffset = (() => { const os = T.S.doc.objects(); const b0 = LabelRender.boxOf(os[0].el), b1 = LabelRender.boxOf(os[1].el); return [b1.left - b0.left, b1.top - b0.top]; })();
    await t.cmd('edit.undo'); out.afterUndoPaste = T.S.doc.objects().length;
    await t.cmd('edit.redo'); out.afterRedoPaste = T.S.doc.objects().length;
    await t.cmd('edit.selectAll'); await t.cmd('edit.cut');
    out.afterCut = T.S.doc.objects().length;
    out.clipLen = T.S.clipboard.length;
    await t.cmd('edit.paste'); out.afterPaste2 = T.S.doc.objects().length;
    await t.cmd('edit.undo'); out.afterUndoPaste2 = T.S.doc.objects().length;
    return out;
  })()`);
  check('复制 + 粘贴（+1 对象，偏移 1mm）', r.n1 === 1 && r.n2 === 2 && r.pastedSelected === 1 && r.pasteOffset[0] === 100 && r.pasteOffset[1] === 100, JSON.stringify(r.pasteOffset));
  check('撤销/重做粘贴', r.afterUndoPaste === 1 && r.afterRedoPaste === 2);
  check('全选 + 剪切 + 粘贴', r.afterCut === 0 && r.clipLen === 2 && r.afterPaste2 === 2, JSON.stringify([r.afterCut, r.clipLen, r.afterPaste2]));
  check('撤销（粘贴后）', r.afterUndoPaste2 === 0, r.afterUndoPaste2);

  // ---------- 2. 键盘微调 / Ctrl+D / 锁定 ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t; const out = {};
    await t.cmd('edit.redo');           // 恢复上一步撤销的 2 个对象
    await t.cmd('edit.selectAll');
    const o0 = T.S.doc.objects()[0]; const b0 = LabelRender.boxOf(o0.el);
    t.key('ArrowRight'); out.d1 = LabelRender.boxOf(T.S.doc.objects()[0].el).left - b0.left;
    t.key('ArrowRight', { shiftKey: true }); out.d2 = LabelRender.boxOf(T.S.doc.objects()[0].el).left - b0.left;
    t.key('ArrowDown'); out.d3 = LabelRender.boxOf(T.S.doc.objects()[0].el).top - b0.top;
    t.key('d', { ctrlKey: true }); out.afterDup = T.S.doc.objects().length;
    await t.cmd('edit.undo'); out.afterUndoDup = T.S.doc.objects().length;
    // 锁定后删除无效
    await t.cmd('edit.selectAll'); await t.cmd('arrange.lock');
    out.locked = T.S.doc.objects().every(o => o.el.getAttribute('lock') === '1');
    await t.cmd('edit.delete'); out.afterDelLocked = T.S.doc.objects().length;
    await t.cmd('arrange.lock'); await t.cmd('edit.delete'); out.afterUnlockDel = T.S.doc.objects().length;
    await t.cmd('edit.undo');
    return out;
  })()`);
  check('方向键微调 0.1mm / Shift 1mm', r.d1 === 10 && r.d2 === 110 && r.d3 === 10, JSON.stringify([r.d1, r.d2, r.d3]));
  check('Ctrl+D 原地复制并偏移', r.afterDup === 4 && r.afterUndoDup === 2, JSON.stringify([r.afterDup, r.afterUndoDup]));
  check('锁定后不可删除，解锁后可删除', r.locked && r.afterDelLocked === 2 && r.afterUnlockDel === 0, JSON.stringify([r.afterDelLocked, r.afterUnlockDel]));

  // ---------- 3. 手柄缩放 ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t; const out = {};
    await t.cmd('edit.selectAll'); await t.cmd('edit.delete');
    await t.cmd('tools.text'); let p = t.toClient(800, 700); t.fire('pointerdown', p.x, p.y); t.fire('pointerup', p.x, p.y, { buttons: 0 });
    await t.cmd('edit.selectAll');
    const el = T.S.doc.objects()[0].el; const b = LabelRender.boxOf(el);
    out.before = [b.left, b.top, b.right, b.bottom];
    const h = t.toClient(b.right, b.bottom);
    t.fire('pointerdown', h.x, h.y);
    const h2 = t.toClient(b.right + 150, b.bottom + 100);
    t.fire('pointermove', h2.x, h2.y);
    t.fire('pointerup', h2.x, h2.y, { buttons: 0 });
    const b2 = LabelRender.boxOf(T.S.doc.objects()[0].el);
    out.after = [b2.left, b2.top, b2.right, b2.bottom];
    await t.cmd('edit.undo');
    const b3 = LabelRender.boxOf(T.S.doc.objects()[0].el);
    out.undo = [b3.left, b3.top, b3.right, b3.bottom];
    return out;
  })()`);
  check('拖动手柄缩放对象框 (+1.5mm,+1.0mm)', r.after[2] === r.before[2] + 150 && r.after[3] === r.before[3] + 100 && r.after[0] === r.before[0], JSON.stringify([r.before, r.after]));
  check('撤销（缩放）', r.undo[2] === r.before[2] && r.undo[3] === r.before[3]);

  // ---------- 4. 属性对话框：文字 ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t; const out = {};
    await t.cmd('edit.selectAll');
    await t.cmd('edit.props');
    out.modalOpen = !document.getElementById('modalMask').classList.contains('hidden');
    out.tabs = Array.from(document.querySelectorAll('.dlg-tab')).map(x => x.textContent).join(',');
    window.__propsShot = true;
    return out;
  })()`);
  check('打开属性对话框（文字 Tab）', r.modalOpen && r.tabs === '常规,文字', r.tabs);
  await shot('shot-dialog-props.png');

  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t; const out = {};
    document.getElementById('pX').value = '5';
    document.getElementById('pW').value = '20';
    document.getElementById('pBold').checked = true;
    document.getElementById('pColor').value = '#ff0000';
    document.querySelector('.dlg-tab[data-tab="text"]').click();
    document.getElementById('pVar').value = 'PROP-EDIT';
    document.getElementById('pHAlign').value = '1';
    t.modalBtn(0); await t.sleep(80);
    const el = T.S.doc.objects()[0].el; const b = LabelRender.boxOf(el); const font = el.getElementsByTagName('font')[0];
    out.left = b.left; out.right = b.right; out.varText = T.S.doc.varText(T.S.doc.varIdOfObj(T.S.doc.objects()[0].id));
    out.bold = (parseInt(font.getAttribute('style'), 10) & 1) === 1; out.color = font.getAttribute('color'); out.halign = el.getAttribute('halign');
    out.closed = document.getElementById('modalMask').classList.contains('hidden');
    await t.cmd('edit.undo');
    const el2 = T.S.doc.objects()[0].el; out.undoLeft = LabelRender.boxOf(el2).left; out.undoText = T.S.doc.varText(T.S.doc.varIdOfObj(T.S.doc.objects()[0].id));
    await t.cmd('edit.redo');
    return out;
  })()`);
  check('属性（文字）：位置/宽度/粗体/颜色/内容/对齐写入', r.left === 500 && r.right === 2500 && r.varText === 'PROP-EDIT' && r.bold && r.color === '255,0,0' && r.halign === '1' && r.closed, JSON.stringify(r));
  check('属性（文字）可撤销/重做', r.undoLeft === 0 && r.undoText === '文本内容');

  // ---------- 5. 新建条码：属性校验 + EAN-13 + QR ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t; const out = {};
    await t.cmd('edit.selectAll'); await t.cmd('edit.delete');
    await t.cmd('tools.barcode'); let p = t.toClient(1500, 800); t.fire('pointerdown', p.x, p.y); t.fire('pointerup', p.x, p.y, { buttons: 0 });
    out.createdType = T.S.doc.objects()[0].type;
    await t.cmd('edit.props');
    out.tabs = Array.from(document.querySelectorAll('.dlg-tab')).map(x => x.textContent).join(',');
    // 非法 EAN-13 应被拦截
    document.getElementById('pBType').value = '5';
    document.getElementById('pBarVar').value = '123';
    t.modalBtn(0); await t.sleep(80);
    out.stillOpen = !document.getElementById('modalMask').classList.contains('hidden');
    out.btypeAfterInvalid = T.S.doc.objects()[0].el.getElementsByTagName('barcode')[0].getAttribute('btype');
    out.toastErr = document.getElementById('toast').textContent;
    // 合法 EAN-13
    document.getElementById('pBarVar').value = '690123456789';
    document.getElementById('pBarHigh').value = '12';
    t.modalBtn(0); await t.sleep(80);
    out.closed = document.getElementById('modalMask').classList.contains('hidden');
    const bar = T.S.doc.objects()[0].el.getElementsByTagName('barcode')[0];
    out.btype = bar.getAttribute('btype'); out.high = bar.getAttribute('high');
    out.varText = T.S.doc.varText(T.S.doc.varIdOfObj(T.S.doc.objects()[0].id));
    // QR
    await t.cmd('edit.props');
    document.getElementById('pBType').value = '10';
    document.getElementById('pBarVar').value = 'https://labeltest.local/QR-OK';
    document.getElementById('pQrEcc').value = 'Q';
    t.modalBtn(0); await t.sleep(80);
    const opt2 = T.S.doc.objects()[0].el.getElementsByTagName('baroption2')[0];
    out.qrEcc = opt2.getAttribute('qrecc');
    out.qrClosed = document.getElementById('modalMask').classList.contains('hidden');
    LabelRender.loadImages(T.S.doc);
    const c = LabelRender.renderToCanvas(T.S.doc, 0.15, { showBorder: false });
    out.qrB64 = c.toDataURL('image/png').split(',')[1];
    window.__labeltest.fitView();
    return out;
  })()`);
  check('新建条码对象（→ 变量自动创建）', r.createdType === 'drawbarcode');
  check('条码属性 Tab', r.tabs === '常规,条码', r.tabs);
  check('非法 EAN-13（123）被拦截，数据回滚', r.stillOpen && r.btypeAfterInvalid === '2' && /条码 #\d+/.test(r.toastErr || ''), r.toastErr);
  check('合法 EAN-13 应用成功（码高 12mm）', r.closed && r.btype === '5' && r.high === '1200' && r.varText === '690123456789', JSON.stringify({ b: r.btype, h: r.high }));
  check('切换 QR + 纠错 Q 应用成功', r.qrClosed && r.qrEcc === '2', r.qrEcc);
  const jsQR = require('jsqr'); const { PNG } = require('pngjs');
  let qrText = 'ERR';
  try { const png = PNG.sync.read(Buffer.from(r.qrB64, 'base64')); const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height); qrText = code ? code.data : 'null'; } catch (e) { qrText = 'ERR:' + e.message; }
  check('QR 属性修改后渲染可被 jsQR 解码', qrText === 'https://labeltest.local/QR-OK', qrText);
  await shot('shot-barcode-qr.png');

  // ---------- 6. 标签格式对话框 ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t; const out = {};
    await t.cmd('file.labelFormat');
    out.modalOpen = !document.getElementById('modalMask').classList.contains('hidden');
    return out;
  })()`);
  check('打开标签格式对话框', r.modalOpen);
  await shot('shot-dialog-format.png');
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t; const out = {};
    document.getElementById('lfW').value = '50'; document.getElementById('lfH').value = '30';
    document.getElementById('lfCols').value = '2'; document.getElementById('lfRows').value = '2';
    document.getElementById('lfColGap').value = '3'; document.getElementById('lfRowGap').value = '2';
    t.modalBtn(0); await t.sleep(80);
    const si = LabelRender.sheetInfo(T.S.doc);
    out.size = T.S.doc.labelSize();
    out.sheet = si;
    await t.cmd('edit.undo');
    out.undoSize = T.S.doc.labelSize();
    return out;
  })()`);
  check('标签格式：50×30mm、2列×2行 → 页面 105×62mm（边空 1/0/1/0）', r.size.w === 5000 && r.size.h === 3000 && r.sheet.cols === 2 && r.sheet.rows === 2 && r.sheet.w === 10500 && r.sheet.h === 6200, JSON.stringify({ w: r.sheet.w, h: r.sheet.h }));
  check('标签格式修改可撤销', r.undoSize.w === 4000 && r.undoSize.h === 3000);

  // ---------- 7. 旋转 / 层次 / 对齐 / 分布 ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t; const out = {};
    await t.cmd('edit.selectAll');
    await t.cmd('arrange.rotRight');
    out.rot90 = T.S.doc.objects()[0].el.getAttribute('rotation');
    await t.cmd('arrange.rot180');
    out.rot270 = T.S.doc.objects()[0].el.getAttribute('rotation');
    await t.cmd('arrange.rotRight');
    out.rot0 = T.S.doc.objects()[0].el.getAttribute('rotation');
    // 再加两个矩形测分布
    await t.cmd('tools.rect'); let p = t.toClient(600, 600); t.fire('pointerdown', p.x, p.y); t.fire('pointerup', p.x, p.y, { buttons: 0 });
    await t.cmd('tools.rect'); p = t.toClient(2500, 2500); t.fire('pointerdown', p.x, p.y); t.fire('pointerup', p.x, p.y, { buttons: 0 });
    await t.cmd('edit.selectAll');
    out.count = T.S.doc.objects().length;
    await t.cmd('arrange.sameW'); await t.cmd('arrange.alignTop'); await t.cmd('arrange.spaceH');
    out.rects = T.S.doc.objects().filter(o => o.type === 'drawrect').map(o => { const b = LabelRender.boxOf(o.el); return [b.left, b.right, b.top]; });
    await t.cmd('arrange.centerH'); await t.cmd('arrange.centerV');
    out.centered = (() => { const objs = T.S.doc.objects(); let l = 1e9, r = -1e9; objs.forEach(o => { const b = LabelRender.boxOf(o.el); l = Math.min(l, b.left); r = Math.max(r, b.right); }); return Math.round((l + r) / 2); })();
    const si = LabelRender.sheetInfo(T.S.doc);
    out.centeredSheet = si.pageLeft + out.centered;
    out.paperW = T.S.doc.paperInfo().width;
    return out;
  })()`);
  check('旋转 90° → 270° → 0°', r.rot90 === '90' && r.rot270 === '270' && r.rot0 === 'none', JSON.stringify([r.rot90, r.rot270, r.rot0]));
  check('同宽 + 顶齐 + 水平均匀分布', r.count === 3 && r.rects.length === 2 && r.rects[0][1] - r.rects[0][0] === r.rects[1][1] - r.rects[1][0] && r.rects[0][2] === r.rects[1][2], JSON.stringify(r.rects));
  check('水平居中（选区中心 = 打印纸张水平中心 2000，标签坐标 1900）', r.centered === 1900 && r.centeredSheet === 2000 && r.paperW === 4000, JSON.stringify({ centered: r.centered, sheet: r.centeredSheet, paperW: r.paperW }));

  // ---------- 8. 打印预览 / 帮助 / 主题 / 缩放 ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t; const out = {};
    await t.cmd('file.printPreview');
    await t.sleep(200);
    out.previewImg = !!document.querySelector('#modalBody img');
    out.previewCopies = !!document.getElementById('pvCopies');
    window.__printShot = true;
    return out;
  })()`);
  check('打印预览弹窗（含预览图与份数）', r.previewImg && r.previewCopies);
  await shot('shot-print-preview.png');
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t; const out = {};
    t.key('Escape'); await t.sleep(30);
    out.closedByEsc = document.getElementById('modalMask').classList.contains('hidden');
    await t.cmd('help.help');
    out.helpTitle = document.getElementById('modalTitle').textContent;
    out.helpRows = document.querySelectorAll('#modalBody table tr').length;
    t.key('Escape'); await t.sleep(30);
    await t.cmd('help.about');
    out.aboutTitle = document.getElementById('modalTitle').textContent;
    document.getElementById('modalClose').click(); await t.sleep(30);
    await t.cmd('options.theme.dark'); out.theme = document.body.dataset.theme;
    await t.cmd('options.theme.teal'); out.theme2 = document.body.dataset.theme;
    await t.cmd('options.theme.blue');
    const z0 = T.S.zoomPct; await t.cmd('view.zoomIn'); out.zoomIn = T.S.zoomPct - z0;
    await t.cmd('view.zoomOut');
    await t.cmd('view.toggleBorder'); out.border = T.S.showBorder; await t.cmd('view.toggleBorder');
    await t.cmd('view.rotate90'); out.viewRot = T.S.viewRotate; await t.cmd('view.rotate0'); out.viewRot0 = T.S.viewRotate;
    T.handleCommand('file.close'); // 有未保存修改：弹出确认框（Promise 挂起等待点击）
    await t.sleep(120);
    return out;
  })()`);
  // file.close 的有未保存修改确认框 → 点“不保存”
  const closePending = await js(`(async () => { const t = window.__t; const open = !document.getElementById('modalMask').classList.contains('hidden'); if (open) { t.modalBtn(1); await t.sleep(120); } const T = window.__labeltest; return { open, objs: T.S.doc.objects().length, dirty: T.S.dirty }; })()`);
  check('Esc 关闭打印预览', r.closedByEsc === true);
  check('帮助 / 关于对话框', /帮助/.test(r.helpTitle || '') && r.helpRows > 10 && /关于/.test(r.aboutTitle || ''), r.helpTitle + ' / ' + r.aboutTitle);
  check('四套主题切换', r.theme === 'dark' && r.theme2 === 'teal');
  check('缩放/外框/视图旋转切换', r.zoomIn === 10 && r.border === false && r.viewRot === 90 && r.viewRot0 === 0, JSON.stringify([r.zoomIn, r.border, r.viewRot]));
  check('关闭当前模板（未保存确认 → 不保存 → 空白文档）', closePending.open && closePending.objs === 0 && closePending.dirty === false, JSON.stringify(closePending));
  check('页面无 console error', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

  const failed = results.filter((x) => !x.pass);
  console.log('\n==== ' + (results.length - failed.length) + '/' + results.length + ' 通过 ====');
  if (failed.length) console.log('失败项：\n' + failed.map((f) => ' - ' + f.name + ' ' + f.extra).join('\n'));
  fs.writeFileSync(path.join(OUT, 'features-result.json'), JSON.stringify({ results }, null, 2));
  app.exit(failed.length ? 1 : 0);
}).catch((err) => { console.error(err); app.exit(3); });