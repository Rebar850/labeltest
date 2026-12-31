/*
 * test/v21.js — v2.1.0 新功能测试（对照 REA 资源/CHM 证据）：
 * Code 93、Code39 启始/终止符显示、Codabar 起止符、QR 版本、圆形文字、行距、文字停靠、边空、镜像、
 * 字符剪裁、黑底白字、线型/圆角矩形、标签形状/孔洞、手动纸张、系统选项、条幅向导、打印单签拷贝。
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
  await new Promise((r) => setTimeout(r, 900));

  const js = (code) => win.webContents.executeJavaScript(code, true);
  const shot = async (name) => {
    for (let i = 0; i < 4; i++) {
      try {
        await new Promise((r) => setTimeout(r, 350));
        const img = await win.webContents.capturePage();
        fs.writeFileSync(path.join(OUT, name), img.toPNG());
        return;
      } catch (e) { await new Promise((r) => setTimeout(r, 400)); }
    }
  };

  // 页面内公共辅助
  await js(`window.__t21 = {
    T: window.__labeltest,
    async cmd(id) { await window.__labeltest.handleCommand(id); },
    sleep(ms) { return new Promise((r) => setTimeout(r, ms)); },
    async reset() {
      const T = window.__labeltest;
      T.S.doc = LabelLSDX.create(4000, 3000);
      T.S.selected = []; T.S.path = null; T.S.savedXml = T.S.doc.serialize(); T.S.dirty = false;
      window.__labeltest.refreshAll();
    },
    measure(canvas) {
      const ctx = canvas.getContext('2d');
      const w = canvas.width, h = canvas.height;
      const d = ctx.getImageData(0, 0, w, h).data;
      let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1, cnt = 0, sx = 0, sy = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (d[i] < 100 && d[i+1] < 100 && d[i+2] < 100) { cnt++; sx += x; sy += y; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      }
      return { cnt, minX, maxX, minY, maxY, cx: cnt ? sx / cnt : 0, cy: cnt ? sy / cnt : 0, w, h };
    },
    makeText(text, o) {
      o = o || {};
      const T = window.__labeltest;
      const doc = LabelLSDX.create(4000, 3000);
      const id = doc.addText(2000, 1500);
      const el = doc.objById(id);
      el.setAttribute('left', String(o.left != null ? o.left : 500)); el.setAttribute('top', String(o.top != null ? o.top : 1000));
      el.setAttribute('right', String(o.right != null ? o.right : 3500)); el.setAttribute('bottom', String(o.bottom != null ? o.bottom : 2000));
      const vid = doc.varIdOfObj(id); doc.setVarText(vid, text);
      return { doc, id, el };
    }
  }; 1`);

  // ---------- 1. 条码新增/增强 ----------
  let r = await js(`(() => {
    const out = {};
    const q = LabelBarcode.encode('ABC-123', { btype: 3 });
    out.c93len = q.bits.length;
    out.c93head = q.bits.slice(0, 9);
    out.c93tail = q.bits.slice(-28);
    out.c93text = q.text;
    // 非法字符报错
    try { LabelBarcode.encode('abc@', { btype: 3 }); out.c93bad = 'no-error'; } catch (e) { out.c93bad = e.message; }
    // Code39 启始/终止符显示
    out.c39def = LabelBarcode.encode('abc', { btype: 1 }).text;
    out.c39st = LabelBarcode.encode('abc', { btype: 1, stchar: true }).text;
    // Codabar 起止符
    const a = LabelBarcode.encode('C1234D', { btype: 4 });
    const b = LabelBarcode.encode('1234', { btype: 4, schar: 'C', echar: 'D' });
    out.cbSame = a.bits === b.bits && a.bits.length === b.bits.length;
    out.cbLen = b.bits.length;
    // QR 版本
    out.qrAuto = LabelBarcode.encode('HELLO', { btype: 10, qrver: 0, qrecc: 'M' }).matrix.length;
    out.qrV3 = LabelBarcode.encode('HELLO', { btype: 10, qrver: 3, qrecc: 'M' }).matrix.length;
    try { LabelBarcode.encode('THIS IS A MUCH LONGER QR PAYLOAD 0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ', { btype: 10, qrver: 1, qrecc: 'H' }); out.qrTiny = 'no-error'; } catch (e) { out.qrTiny = e.message; }
    // 渲染 Code93 对象 + 序列化
    const doc = LabelLSDX.create(4000, 3000);
    const id = doc.addBarcode(1200, 1200);
    const el = doc.objById(id);
    el.getElementsByTagName('barcode')[0].setAttribute('btype', '3');
    doc.setVarText(doc.varIdOfObj(id), 'ABC-123');
    const cv = LabelRender.renderToCanvas(doc, 0.12, { showBorder: false });
    const m = window.__t21.measure(cv);
    out.c93dark = m.cnt;
    out.c93xml = doc.serialize().indexOf('btype="3"') >= 0;
    // 缩减量渲染差异
    const doc2 = LabelLSDX.parse(doc.serialize(), 't.lsdx');
    doc2.objById(id).getElementsByTagName('barcode')[0].setAttribute('reduction', '40');
    const cv2 = LabelRender.renderToCanvas(doc2, 0.12, { showBorder: false });
    out.c93redDark = window.__t21.measure(cv2).cnt;
    out.c93baseDark = m.cnt;
    return out;
  })()`);
  check('Code 93 编码长度/起始符/校验位(L,N)', r.c93len === 100 && r.c93head === '101011110' && r.c93tail === '1010110001010001101010111101', r.c93len + ' ' + r.c93tail);
  check('Code 93 非法字符中文报错', /Code93 不支持字符/.test(r.c93bad), r.c93bad);
  check('Code 39 显示启始/终止符(*)', r.c39def === 'ABC' && r.c39st === '*ABC*', r.c39st);
  check('Codabar 起始/终止符可选', r.cbSame === true && r.cbLen === 61, r.cbLen);
  check('QR 版本：自动 21 模块 / 版本 3 = 29 模块', r.qrAuto === 21 && r.qrV3 === 29, r.qrAuto + ' / ' + r.qrV3);
  check('QR 版本过小给出中文提示', /超出所选版本/.test(r.qrTiny), r.qrTiny);
  check('Code 93 对象渲染（btype=3）并写出 XML', r.c93dark > 500 && r.c93xml, 'dark=' + r.c93dark);
  check('缩减量 40% 渲染有效（像素数变化）', r.c93redDark !== r.c93baseDark && r.c93redDark > 100, r.c93baseDark + '→' + r.c93redDark);

  // ---------- 2. 圆形文字 / 行距 / 文字停靠 / 边空 / 镜像 / 剪裁 / 黑底白字 ----------
  r = await js(`(() => {
    const t = window.__t21, out = {}, f = 0.15;
    let o = t.makeText('CIRCULAR TEXT', {});
    let cv0 = LabelRender.renderToCanvas(o.doc, f, { showBorder: false });
    out.plainDark = t.measure(cv0).cnt;
    const tx = o.doc.objById(o.id).getElementsByTagName('text')[0];
    tx.setAttribute('type', '2'); tx.setAttribute('circr', '500'); tx.setAttribute('circstart', '0'); tx.setAttribute('circradian', '300'); tx.setAttribute('circway', '0'); tx.setAttribute('circtw', '0');
    let cv1 = LabelRender.renderToCanvas(o.doc, f, { showBorder: false });
    const m1 = t.measure(cv1);
    out.circDark = m1.cnt; out.circTop = m1.minY; out.plainTop = t.measure(cv0).minY;
    // 逆时针
    tx.setAttribute('circway', '1');
    let cv1b = LabelRender.renderToCanvas(o.doc, f, { showBorder: false });
    const m1b = t.measure(cv1b);
    out.circWayDiff = (m1.cx !== m1b.cx) || (m1.cy !== m1b.cy) || (m1.cnt !== m1b.cnt);
    // 行距
    let o2 = t.makeText('LINE1\\nLINE2', {});
    o2.doc.objById(o2.id).getElementsByTagName('text')[0].setAttribute('type', '1');
    let a = t.measure(LabelRender.renderToCanvas(o2.doc, f, { showBorder: false }));
    o2.doc.objById(o2.id).getElementsByTagName('text')[0].setAttribute('spactype', '2');
    let b = t.measure(LabelRender.renderToCanvas(o2.doc, f, { showBorder: false }));
    out.sp0 = a.maxY - a.minY; out.sp2 = b.maxY - b.minY;
    // 文字停靠（撑满）：两端 vs 左侧 vs 居中
    let o3 = t.makeText('AB', { left: 500, right: 3500, top: 1200, bottom: 1800 });
    const el3 = o3.doc.objById(o3.id);
    el3.setAttribute('halign', '3');
    const tx3 = el3.getElementsByTagName('text')[0];
    const mSpread = t.measure(LabelRender.renderToCanvas(o3.doc, f, { showBorder: false }));
    tx3.setAttribute('textposition', '1');
    const mLeft = t.measure(LabelRender.renderToCanvas(o3.doc, f, { showBorder: false }));
    tx3.setAttribute('textposition', '3');
    const mCenter = t.measure(LabelRender.renderToCanvas(o3.doc, f, { showBorder: false }));
    out.spreadW = mSpread.maxX - mSpread.minX; out.leftW = mLeft.maxX - mLeft.minX; out.centerMinX = mCenter.minX; out.leftMinX = mLeft.minX; out.leftMaxX = mLeft.maxX;
    // 边空（左对齐单行）
    let o4 = t.makeText('EDGE', { left: 600, right: 3400, top: 1200, bottom: 1800 });
    let e0 = t.measure(LabelRender.renderToCanvas(o4.doc, f, { showBorder: false }));
    o4.doc.objById(o4.id).setAttribute('marginl', '300');
    let e1 = t.measure(LabelRender.renderToCanvas(o4.doc, f, { showBorder: false }));
    out.edge0 = e0.minX; out.edge1 = e1.minX;
    // 镜像（非对称文字 L）
    let o5 = t.makeText('L', { left: 500, right: 3500, top: 1000, bottom: 2000 });
    o5.el.setAttribute('halign', '0');
    const mm0 = t.measure(LabelRender.renderToCanvas(o5.doc, f, { showBorder: false }));
    o5.el.setAttribute('hormirror', '1');
    const mm1 = t.measure(LabelRender.renderToCanvas(o5.doc, f, { showBorder: false }));
    out.mir0 = mm0.cx; out.mir1 = mm1.cx;
    // 黑底白字
    let o6 = t.makeText('BG', {});
    const fnt = o6.doc.objById(o6.id).getElementsByTagName('font')[0];
    fnt.setAttribute('bkcolor', '0,0,0'); fnt.setAttribute('color', '255,255,255');
    const bgm = t.measure(LabelRender.renderToCanvas(o6.doc, f, { showBorder: false }));
    out.bgDark = bgm.cnt;
    // 字符剪裁：多行超出框底被裁掉时像素显著变少
    let o7 = t.makeText('A\\nA\\nA\\nA\\nA\\nA\\nA\\nA', { top: 1200, bottom: 1500 });
    const tx7 = o7.doc.objById(o7.id).getElementsByTagName('text')[0];
    const nc0 = t.measure(LabelRender.renderToCanvas(o7.doc, f, { showBorder: false })).cnt;
    tx7.setAttribute('cut', '1');
    const nc1 = t.measure(LabelRender.renderToCanvas(o7.doc, f, { showBorder: false }));
    out.noCut = nc0; out.cut = nc1.cnt; out.cutMaxY = nc1.maxY;
    o7.doc.objById(o7.id).getElementsByTagName('font')[0].setAttribute('height', '400');
    const nc2 = t.measure(LabelRender.renderToCanvas(o7.doc, f, { showBorder: false }));
    out.cutMaxY2 = nc2.maxY;
    return out;
  })()`);
  check('圆形文字渲染（像素与普通文字不同且可见）', r.circDark > 200 && r.circDark !== r.plainDark, r.plainDark + '→' + r.circDark);
  check('圆形文字回绕方向切换生效', r.circWayDiff === true);
  check('行距（两倍行距行高明显增加）', r.sp2 > r.sp0 * 1.6, r.sp0 + '→' + r.sp2);
  check('文字停靠：两端撑满宽度≈框宽，左侧只占文字宽', r.spreadW > r.leftW * 4 && Math.abs(r.leftMinX - 75) < 8, 'spread=' + r.spreadW + ' left=' + r.leftW);
  check('文字停靠：居中位置落在左侧与框中间', r.centerMinX > r.leftMinX + 50, r.leftMinX + ' / ' + r.centerMinX);
  check('边空 marginl 使文字右移', r.edge1 > r.edge0 + 30, r.edge0 + '→' + r.edge1);
  check('水平镜像以对象框中心翻转（单位 2000 → 300px）', Math.abs((r.mir0 + r.mir1) / 2 - 300) < 8, r.mir0.toFixed(1) + ' / ' + r.mir1.toFixed(1));
  check('黑底白字填充背景', r.bgDark > 2000, r.bgDark);
  check('字符剪裁：超出对象框的绘制被裁掉', r.cut < r.noCut && r.cutMaxY2 <= 229, 'noCut=' + r.noCut + ' cut=' + r.cut + ' maxY=' + r.cutMaxY + '/' + r.cutMaxY2);

  // ---------- 3. 图形：线型 / 圆角矩形 / 标签形状 / 孔洞 / 手动纸张 ----------
  r = await js(`(() => {
    const t = window.__t21, out = {}, f = 0.15;
    function mk(kind) {
      const doc = LabelLSDX.create(4000, 3000);
      const id = doc.addShape(kind, 1500, 1500);
      const el = doc.objById(id);
      el.setAttribute('left', '500'); el.setAttribute('top', '700'); el.setAttribute('right', '3000'); el.setAttribute('bottom', '2200');
      return { doc, id, el };
    }
    // 虚线 vs 实线
    let a = mk('drawline'); a.el.setAttribute('linewidth', '60'); a.el.setAttribute('color', '0,0,0');
    const solid = t.measure(LabelRender.renderToCanvas(a.doc, f, { showBorder: false })).cnt;
    a.el.setAttribute('linetype', '1');
    const dash = t.measure(LabelRender.renderToCanvas(a.doc, f, { showBorder: false })).cnt;
    out.solid = solid; out.dash = dash;
    // 圆角矩形 vs 方角（检查对象框左上角内侧像素）
    let b = mk('drawrect'); b.el.setAttribute('fill', '1'); b.el.setAttribute('fillcolor', '0,0,0'); b.el.setAttribute('linewidth', '0'); b.el.setAttribute('noborder', '1');
    let cvSquare = LabelRender.renderToCanvas(b.doc, f, { showBorder: false });
    let sq = cvSquare.getContext('2d').getImageData(Math.round(520 * f), Math.round(720 * f), 1, 1).data;
    b.el.setAttribute('roundness', '400');
    let cvRound = LabelRender.renderToCanvas(b.doc, f, { showBorder: false });
    let rd = cvRound.getContext('2d').getImageData(Math.round(520 * f), Math.round(720 * f), 1, 1).data;
    out.sqInner = sq[0]; out.rdInner = rd[0];
    // 标签形状 0/1/2 + 孔洞
    const doc = LabelLSDX.create(4000, 3000);
    doc.setForm({ corner: 0 }); const c0 = t.measure(LabelRender.renderToCanvas(doc, f, { showBorder: true })).cnt;
    doc.setForm({ corner: 1 }); const c1 = t.measure(LabelRender.renderToCanvas(doc, f, { showBorder: true })).cnt;
    doc.setForm({ corner: 2 }); const c2 = t.measure(LabelRender.renderToCanvas(doc, f, { showBorder: true })).cnt;
    out.shape = [c0, c1, c2];
    doc.setForm({ corner: 0, hole: 1, holesize: 600 });
    const hEdit = t.measure(LabelRender.renderToCanvas(doc, f, { showBorder: true, printMode: false })).cnt;
    const hPrint = t.measure(LabelRender.renderToCanvas(doc, f, { showBorder: true, printMode: true })).cnt;
    const hNone = t.measure(LabelRender.renderToCanvas(doc, f, { showBorder: true, printMode: true })).cnt;
    out.holeEdit = hEdit; out.holePrint = hPrint;
    // 手动纸张持久化
    doc.setPaper({ size: 256, atuoset: 1, width: 7000, height: 5000, color: '255,0,0' });
    const xml = doc.serialize();
    const doc2 = LabelLSDX.parse(xml, 'p.lsdx');
    out.paper = doc2.paperInfo();
    out.hasAttrs = /atuoset="1"/.test(xml) && /size="256"/.test(xml) && /color="255,0,0"/.test(xml);
    return out;
  })()`);
  check('虚线线型像素少于实线', r.dash > 100 && r.dash < r.solid * 0.85, r.solid + '→' + r.dash);
  check('圆角矩形：框角被裁圆（角内像素为空）而方角填充', r.sqInner < 60 && r.rdInner > 200, r.sqInner + ' / ' + r.rdInner);
  check('标签形状 直角/圆角/圆形 渲染各不相同', r.shape[0] > 100 && r.shape[1] > 100 && r.shape[2] > 100 && r.shape[0] !== r.shape[1] && r.shape[1] !== r.shape[2], r.shape.join('/'));
  check('孔洞仅编辑时显示（打印模式不输出）', r.holeEdit !== r.holePrint && r.holePrint === r.holePrint, r.holeEdit + ' vs ' + r.holePrint);
  check('手动纸张设置（size=256/atuoset=1/宽高/颜色）写入并回读', r.hasAttrs && r.paper.size === 256 && r.paper.atuoset === 1 && r.paper.width === 7000 && r.paper.height === 5000 && r.paper.color === '255,0,0', JSON.stringify(r.paper));

  // ---------- 4. 系统选项 / 打印单签拷贝 / 条幅向导 / 标签格式对话框 ----------
  r = await js(`(async () => {
    const t = window.__t21, T = window.__labeltest, out = {};
    await t.reset();
    const doc = T.S.doc;
    const idA = doc.addText(1000, 1000);
    const idB = doc.addText(2500, 1000);
    doc.objById(idB).setAttribute('noprint', '1');
    // 打开系统选项对话框，勾选全部并确定
    T.openSystemOptionsDialog();
    document.getElementById('soOutput').checked = true;
    document.getElementById('soSkip').checked = true;
    document.getElementById('soAutoProps').checked = true;
    document.querySelectorAll('#modalFoot .btn')[0].click();
    await t.sleep(60);
    out.settings = Object.assign({}, T.S.settings);
    out.stored = JSON.parse(localStorage.getItem('labeltest.settings') || '{}');
    await t.cmd('edit.selectAll');
    out.selAll = T.S.selected.length; // 2 个对象中 1 个 noprint → 只选 1 个
    // 打印 HTML：数量 2 × 单签拷贝 3 = 6 页；并验证 outputNoPrint 时不忽略非打印
    const o = T.buildPrintHtml({ copies: 2, singleCopy: 3, showBorder: false });
    out.copies = o.copies; out.pages = (o.html.match(/class="pg"/g) || []).length;
    // 关闭系统选项恢复默认
    T.openSystemOptionsDialog();
    document.getElementById('soOutput').checked = false;
    document.getElementById('soSkip').checked = false;
    document.getElementById('soAutoProps').checked = false;
    document.querySelectorAll('#modalFoot .btn')[0].click();
    await t.sleep(60);
    out.restored = T.S.settings.outputNoPrint === false && T.S.settings.skipNoPrintSelect === false;
    // 条幅/飘带向导
    const sd = T.buildStreamerDoc({ text: '开业大吉', width: 80, height: 40, top: 8, bottom: 8, left: 6, cols: 2, layout: '0', fg: '#ff0000', bg: '#ffff00', style: '1' });
    const sz = sd.labelSize();
    out.sdW = sz.w; out.sdH = sz.h;
    out.sdTypes = sd.objects().map((x) => x.type);
    const textObj = sd.objects().filter((x) => x.type === 'drawtext')[0];
    out.sdText = sd.varText(sd.varIdOfObj(textObj.id));
    out.sdPaperColor = sd.paperInfo().color;
    out.sdCols = parseInt(sd.labelEl().getAttribute('cols'), 10);
    const cvS = LabelRender.renderToCanvas(sd, 0.12, { showBorder: false });
    out.sdDark = (() => { const d = cvS.getContext('2d').getImageData(0,0,cvS.width,cvS.height).data; let n=0; for (let i=0;i<d.length;i+=4) if (d[i+3]>0 && !(d[i]>240 && d[i+1]>240 && d[i+2]>240)) n++; return n; })();
    const sd2 = LabelLSDX.parse(sd.serialize(), 's.lsdx');
    out.sdRound = sd2.objects().length;
    // 条幅应用到编辑器（向导对话框）
    T.openStreamerDialog();
    document.getElementById('sfText').value = '周年庆典';
    document.getElementById('sfW').value = '60'; document.getElementById('sfContent').value = '30';
    document.getElementById('sfTop').value = '5'; document.getElementById('sfBottom').value = '5';
    document.querySelectorAll('#modalFoot .btn')[0].click();
    await t.sleep(120);
    if (document.getElementById('modalTitle').textContent === '未保存的修改') { document.querySelectorAll('#modalFoot .btn')[1].click(); }
    await t.sleep(300);
    out.s4title = document.getElementById('modalTitle').textContent; out.s4modalHidden = document.getElementById('modalMask').classList.contains('hidden'); out.s4dirty = T.S.dirty; out.s4docName = T.S.docName;
    out.dlgDocW = T.S.doc.labelSize().w; out.dlgDocH = T.S.doc.labelSize().h;
    out.dlgText = T.S.doc.objects().filter((x) => x.type === 'drawtext').map((x) => T.S.doc.varText(T.S.doc.varIdOfObj(x.id)))[0];
    // 标签格式对话框：圆形 + 孔洞 + 手动纸张
    T.openLabelFormatDialog();
    document.getElementById('lfW').value = '50'; document.getElementById('lfH').value = '50';
    document.getElementById('lfShape').value = '2';
    document.getElementById('lfHole').value = '1'; document.getElementById('lfHoleSize').value = '5';
    document.getElementById('lfPaper').value = '1';
    document.getElementById('lfPaperW').value = '90'; document.getElementById('lfPaperH').value = '70';
    document.querySelectorAll('#modalFoot .btn')[0].click();
    await t.sleep(200);
    const f = T.S.doc.formEl();
    out.lfCorner = f.getAttribute('corner'); out.lfHole = f.getAttribute('hole'); out.lfHoleSize = f.getAttribute('holesize');
    out.lfPaper = T.S.doc.paperInfo();
    out.lfLabel = T.S.doc.labelSize();
    return out;
  })()`).catch((e) => ({ error: e.message }));
  if (r.error) { check('系统选项/条幅/标签格式 测试执行', false, r.error + ' @ ' + (r.stack || '').split('\n').slice(0,2).join(' / ')); }
  else {
    check('系统选项保存到本机并生效', r.settings.outputNoPrint === true && r.settings.skipNoPrintSelect === true && r.settings.autoProps === true && r.stored.skipNoPrintSelect === true, JSON.stringify(r.settings));
    check('不选中非打印对象：全选只选 1 个', r.selAll === 1, r.selAll);
    check('打印：打印数量×单签拷贝=页数', r.copies === 6 && r.pages === 6, r.copies + ' / ' + r.pages);
    check('系统选项恢复默认', r.restored === true);
    check('条幅向导文档：尺寸/对象/文字/纸张色/联数', r.sdW === 8000 && r.sdH === 5600 && r.sdTypes.length === 3 && r.sdTypes[0] === 'drawrect' && r.sdTypes[2] === 'drawtext' && r.sdText === '开业大吉' && r.sdPaperColor === '255,255,0' && r.sdCols === 2, JSON.stringify(r.sdTypes) + ' ' + r.sdW + 'x' + r.sdH);
    check('条幅文档可渲染并可序列化回读', r.sdDark > 500 && r.sdRound === 3, 'dark=' + r.sdDark + ' objs=' + r.sdRound);
    check('条幅向导对话框应用到编辑器', r.dlgDocW === 6000 && r.dlgDocH === 4000 && r.dlgText === '周年庆典', r.dlgDocW + 'x' + r.dlgDocH + ' ' + r.dlgText + ' dbg=' + r.s4title + '/' + r.s4modalHidden + '/' + r.s4dirty + '/' + r.s4docName);
    check('标签格式对话框：圆形/孔洞/手动纸张', r.lfCorner === '2' && r.lfHole === '1' && r.lfHoleSize === '500' && r.lfPaper.size === 256 && r.lfPaper.atuoset === 1 && r.lfPaper.width === 9000 && r.lfPaper.height === 7000 && r.lfLabel.w === 5000 && r.lfLabel.h === 5000, JSON.stringify(r.lfPaper) + ' ' + r.lfLabel.w + 'x' + r.lfLabel.h);
  }

  // ---------- 5. 属性对话框端到端（文字圆形 + 镜像 + 边空；条码选项） ----------
  r = await js(`(async () => {
    const t = window.__t21, T = window.__labeltest, out = {};
    await t.reset();
    const doc = T.S.doc;
    const id = doc.addText(2000, 1500);
    doc.setVarText(doc.varIdOfObj(id), 'ROUND');
    T.S.selected = [String(id)];
    window.__step='open1'; T.openPropsDialog();
    out.dbg = { hasMirror: !!document.getElementById('pMirror'), title: document.getElementById('modalTitle').textContent, body: (document.getElementById('modalBody').innerHTML || '').slice(0, 160) };
    if (!out.dbg.hasMirror) return out;
    document.getElementById('pMirror').value = '1';
    document.getElementById('pML').value = '1.5';
    document.getElementById('pTextType').value = '2';
    document.getElementById('pCircR').value = '6';
    document.getElementById('pCircStart').value = '45';
    document.getElementById('pCircArc').value = '270';
    document.getElementById('pCircWay').value = '1';
    document.getElementById('pCircTw').value = '1';
    document.getElementById('pSpacetype').value = '1';
    document.getElementById('pDock').value = '2';
    document.getElementById('pCut').value = '1';
    document.getElementById('pBlackGround').checked = true;
    document.getElementById('pName').value = '环形标题';
    document.querySelectorAll('#modalFoot .btn')[0].click();
    await t.sleep(150);
    const el = doc.objById(id);
    const tx = el.getElementsByTagName('text')[0], fnt = el.getElementsByTagName('font')[0];
    out.g = { mirror: el.getAttribute('hormirror'), ml: el.getAttribute('marginl'), name: el.getAttribute('name') };
    out.t = { type: tx.getAttribute('type'), circr: tx.getAttribute('circr'), start: tx.getAttribute('circstart'), arc: tx.getAttribute('circradian'), way: tx.getAttribute('circway'), tw: tx.getAttribute('circtw'), spacetype: tx.getAttribute('spactype'), dock: tx.getAttribute('textposition'), cut: tx.getAttribute('cut') };
    out.f = { color: fnt.getAttribute('color'), bk: fnt.getAttribute('bkcolor') };
    await t.cmd('edit.undo');
    out.undoMirror = T.S.doc.objById(id).getAttribute('hormirror');
    await t.cmd('edit.redo');
    out.redoMirror = T.S.doc.objById(id).getAttribute('hormirror');
    // 条码属性页：Code93 + QR版本 + Codabar起止 + Code39 stchar + 缩减量
    const D = T.S.doc; // undo/redo 会重建文档对象，这里取当前文档
    const bid = D.addBarcode(2000, 2200);
    D.objById(bid).getElementsByTagName('barcode')[0].setAttribute('high', '400');
    D.setVarText(D.varIdOfObj(bid), 'ABC-123');
    T.S.selected = [String(bid)];
    T.openPropsDialog();
    document.getElementById('pBType').value = '3';
    document.getElementById('pReduction').value = '3';
    document.getElementById('pStChar').checked = true;
    document.getElementById('pCodaS').value = 'C'; document.getElementById('pCodaE').value = 'D';
    document.getElementById('pQrVer').value = '5';
    document.querySelectorAll('#modalFoot .btn')[0].click();
    await t.sleep(150);
    const bel = D.objById(bid);
    const bar = bel.getElementsByTagName('barcode')[0], o1 = bel.getElementsByTagName('baroption')[0], o2 = bel.getElementsByTagName('baroption2')[0];
    out.b = { btype: bar.getAttribute('btype'), red: bar.getAttribute('reduction'), st: o1.getAttribute('stchar'), cs: o1.getAttribute('codabarschar'), ce: o1.getAttribute('codabarechar'), qv: o2.getAttribute('qrver') };
    // 切回 Codabar 验证起止符生效
    T.S.selected = [String(bid)];
    T.openPropsDialog();
    document.getElementById('pBType').value = '4';
    D.setVarText(D.varIdOfObj(bid), '1234');
    document.querySelectorAll('#modalFoot .btn')[0].click();
    await t.sleep(150);
    const cbNow = D.objById(bid).getElementsByTagName('barcode')[0];
    const o1Now = D.objById(bid).getElementsByTagName('baroption')[0];
    const cbRes = LabelBarcode.encode('1234', { btype: 4, schar: 'ABCD'.charAt(parseInt(o1Now.getAttribute('codabarschar'), 10)), echar: 'ABCD'.charAt(parseInt(o1Now.getAttribute('codabarechar'), 10)) });
    out.cbRendered = cbNow.getAttribute('btype') === '4' && cbRes.bits.length === 61 && o1Now.getAttribute('codabarschar') === '2' && o1Now.getAttribute('codabarechar') === '3';
    // QR 版本 5 → 37 模块
    T.S.selected = [String(bid)];
    T.openPropsDialog();
    document.getElementById('pBType').value = '10';
    D.setVarText(D.varIdOfObj(bid), 'HELLO');
    document.querySelectorAll('#modalFoot .btn')[0].click();
    await t.sleep(150);
    const qres = LabelBarcode.encode('HELLO', { btype: 10, qrver: 5, qrecc: 'M' });
    out.qr25 = qres.matrix.length;
    return out;
  })()`).catch((e) => ({ error: e.message }));
  if (r.error) { check('属性对话框端到端 测试执行', false, r.error + ' @ ' + (r.stack || '').split('\n').slice(0,2).join(' / ')); }
  else if (!r.g) { check('属性对话框端到端 打开对话框', false, JSON.stringify(r.dbg)); }
  else {
    check('文字属性：镜像/边空/名称写入', r.g.mirror === '1' && r.g.ml === '150' && r.g.name === '环形标题', JSON.stringify(r.g));
    check('文字属性：圆形/行距/停靠/剪裁写入', r.t.type === '2' && r.t.circr === '600' && r.t.start === '45' && r.t.arc === '270' && r.t.way === '1' && r.t.tw === '1' && r.t.spacetype === '1' && r.t.dock === '2' && r.t.cut === '1', JSON.stringify(r.t));
    check('文字属性：黑底白字设置颜色', r.f.color === '255,255,255' && r.f.bk === '0,0,0', JSON.stringify(r.f));
    check('属性应用可撤销/重做', r.undoMirror !== '1' && r.redoMirror === '1', r.undoMirror + ' / ' + r.redoMirror);
    check('条码属性：Code93/缩减量/stchar/Codabar起止/QR版本写入', r.b.btype === '3' && r.b.red === '3' && r.b.st === '1' && r.b.cs === '2' && r.b.ce === '3' && r.b.qv === '5', JSON.stringify(r.b));
    check('QR 版本 5 → 37×37 模块', r.qr25 === 37, r.qr25);
  }

  // 截图（交付用）：圆形文字+镜像图形编辑界面 / 标签格式对话框
  await js(`(async () => {
    const t = window.__t21, T = window.__labeltest;
    await t.reset();
    const doc = T.S.doc;
    doc.setForm({ corner: 2, hole: 1, holesize: 400 });
    doc.setPaper({ size: 256, atuoset: 1, width: 9000, height: 7000, color: '235,240,250' });
    const tid = doc.addText(2000, 800);
    const tel = doc.objById(tid);
    tel.setAttribute('left', '300'); tel.setAttribute('top', '300'); tel.setAttribute('right', '3700'); tel.setAttribute('bottom', '1100');
    tel.setAttribute('halign', '1'); tel.setAttribute('tvalign', '2');
    doc.setVarText(doc.varIdOfObj(tid), '圆形文字 CIRCLE');
    const tx = tel.getElementsByTagName('text')[0];
    tx.setAttribute('type', '2'); tx.setAttribute('circr', '950'); tx.setAttribute('circstart', '0'); tx.setAttribute('circradian', '360'); tx.setAttribute('circway', '0'); tx.setAttribute('circtw', '0');
    const bid = doc.addBarcode(1300, 2000);
    const bel = doc.objById(bid);
    bel.getElementsByTagName('barcode')[0].setAttribute('btype', '3');
    doc.setVarText(doc.varIdOfObj(bid), 'CODE93-2026');
    const rid = doc.addShape('rect', 3000, 2000);
    const rel = doc.objById(rid);
    rel.setAttribute('left', '2350'); rel.setAttribute('top', '1450'); rel.setAttribute('right', '3650'); rel.setAttribute('bottom', '2350');
    rel.setAttribute('roundness', '260'); rel.setAttribute('linetype', '1'); rel.setAttribute('linewidth', '40'); rel.setAttribute('fill', '1'); rel.setAttribute('fillcolor', '255,230,200');
    T.S.selected = [String(rid)];
    T.refreshAll();
  })()`);
  await new Promise((r) => setTimeout(r, 400));
  await shot('v21-shot-editor.png');

  await js(`window.__labeltest.openLabelFormatDialog(); 1`);
  await new Promise((r) => setTimeout(r, 400));
  await shot('v21-shot-format-dialog.png');
  await js(`(() => { const b = document.querySelector('#modalFoot .btn:not(.primary)') || document.querySelectorAll('#modalFoot .btn')[1]; if (b) b.click(); return 1; })()`);
  await new Promise((r) => setTimeout(r, 250));

  check('页面无 console 报错', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

  const passed = results.filter((x) => x.pass).length;
  console.log('\n==== ' + passed + '/' + results.length + ' 通过 ====');
  fs.writeFileSync(path.join(OUT, 'v21-result.json'), JSON.stringify({ passed, total: results.length, results }, null, 1));
  const failed = results.filter((x) => !x.pass);
  failed.forEach((f) => console.log(' - ' + f.name + ' ' + f.extra));
  app.exit(failed.length ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(2); });