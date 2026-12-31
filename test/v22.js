/*
 * test/v22.js — v2.2.0 测试：
 * 1) 打开“电脑上原有标签文件”结构（纸张 102mm > 标签 100mm），只改字符另存为，纸张尺寸/标签尺寸/页面边空保持不变
 * 2) 标签格式对话框/右侧快捷面板：未改动时不写 XML、不改脏文件；改标签宽高不动纸张尺寸；仅明确改纸张宽高才写 paper
 * 3) “对象居中 / 标签位置”按钮（水平居中/垂直居中/标签顶部/左侧/右侧/底部）相对标签定位正确，撤销可恢复
 * 4) 对齐对象以第一个选中对象为参考对象（与签赋 LabelShop 对齐栏一致）
 * 5) 工具栏分组顺序与右键菜单项齐全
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
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');

function fixtureXml(opts) {
  opts = opts || {};
  const corner = opts.corner != null ? opts.corner : 1;
  return `<?xml version="1.0" encoding="utf-8"?>
<labelshopdocument version="1.5" tag="Basic" build="2506" date="2026-08-01 14:23:27" sign="aad471caf771b01cf3f3452c16b8b5cf" docid="79b6bed0-e772-4fbb-9c0d-b325ba175682" fnc="0">
\t<labelform version="1.1">
\t\t<paper name="100mm×100mm 单列  500签/卷 " code="604022" brand="1" cate="21" syslabel="1" otype="0" ltype="0" type="0" maxid="34">
\t\t\t<paper size="256" atuoset="0" width="10200" height="10000" orientation="1" color="255,255,255" leftoffect="0" topoffect="0"/>
\t\t\t<printer ver="2.0" name="Gprinter GP-1324D" dev="Gprinter GP-1324D" dpix="203" dpiy="203" lang="0" set="0" total="1" repeat="1" copy="1" startrecord="1" startlabel="1" npdbr="0" amount="1" dmtype="7" script="" jscript=""/>
\t\t</paper>
\t\t<labellayer>
\t\t\t<labelformat name="100mm×100mm 单列  500签/卷 " uint="0">
\t\t\t\t<page left="100" top="0" right="100" bottom="0" viewrotate="0"/>
\t\t\t\t<label width="10000" height="10000" rows="1" cols="1" rowgap="300" colgap="300" rotation="0"/>
\t\t\t\t<form corner="${corner}" hole="0" holesize="0" order="LTH"/>
\t\t\t</labelformat>
\t\t\t<labelobjects>
\t\t\t\t<drawobj type="drawtext" id="31" lid="0" name="" tid="" left="1165" top="5917" right="9379" bottom="8981" rotation="none" style="0" halign="0" valign="0" tpalign="0" tvalign="1" marginl="0" margint="0" marginr="0" marginb="0">
\t\t\t\t\t<color type="0" mode="1" table="0" change="0" varname="" index="123" colors="#FF0000,#00FF00,#0000FF" col="2" row="2"/>
\t\t\t\t\t<text type="0" width="0" align="0" cut="0" spactype="0" spacing="0" charextra="0" template="0" templtestr="" circr="0" circradian="0" circstart="0" circtw="0" circway="0"/>
\t\t\t\t\t<font facename="Verdana" style="0" charset="0" height="900" width="10000" italic="0" steikeout="0" underline="0" family="34" color="0,0,0" bkcolor="255,255,255"/>
\t\t\t\t\t<tfri en="false"/>
\t\t\t\t</drawobj>
\t\t\t\t<drawobj type="drawtext" id="33" lid="0" name="" tid="" left="1013" top="767" right="8903" bottom="5363" rotation="none" style="0" halign="0" valign="0" tpalign="0" tvalign="1" marginl="0" margint="0" marginr="0" marginb="0">
\t\t\t\t\t<color type="0" mode="1" table="0" change="0" varname="" index="123" colors="#FF0000,#00FF00,#0000FF" col="2" row="2"/>
\t\t\t\t\t<text type="0" width="0" align="0" cut="0" spactype="0" spacing="0" charextra="0" template="0" templtestr="" circr="0" circradian="0" circstart="0" circtw="0" circway="0"/>
\t\t\t\t\t<font facename="Verdana" style="0" charset="0" height="900" width="10000" italic="0" steikeout="0" underline="0" family="34" color="0,0,0" bkcolor="255,255,255"/>
\t\t\t\t\t<tfri en="false"/>
\t\t\t\t</drawobj>
\t\t\t</labelobjects>
\t\t\t<objvarlink link=":31,30:33,32"/>
\t\t</labellayer>
\t\t<variables>
\t\t\t<variable type="constant" id="30" name="" shareid="" stid="" data="${b64('PACKING NOTE 原始内容')}">
\t\t\t\t<limit filled="left" fillchar="0" cutout="right"/><cut/>
\t\t\t</variable>
\t\t\t<variable type="constant" id="32" name="" shareid="" stid="" data="${b64('SECOND LINE 不变')}">
\t\t\t\t<limit filled="left" fillchar="0" cutout="right"/><cut/>
\t\t\t</variable>
\t\t</variables>
\t</labelform>
\t<database version="2.0" samcol="" search=""/>
\t<pictures/>
\t<printform qty="0" copy="0" enter="0" lbtn="0" mark="0" all="0" srarch="0" goto="0" title=""><items/></printform>
\t<thumb>iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==</thumb>
</labelshopdocument>
`;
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
    if (e && e.level === 'error') consoleErrors.push(String(e.message || ''));
  });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 900));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => {
    for (let i = 0; i < 3; i++) {
      try { await sleep(300); const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(OUT, name), img.toPNG()); return; } catch (e) { await sleep(300); }
    }
  };

  const FIX = fixtureXml();
  const FIX_CIRCLE = fixtureXml({ corner: 2 });

  await js(`window.__t22 = {
    T: window.__labeltest,
    sleep(ms) { return new Promise((r) => setTimeout(r, ms)); },
    load(xml, name) {
      const T = window.__labeltest;
      T.S.doc = LabelLSDX.parse(xml, name || 'original-label.lsdx');
      T.S.docName = name || 'original-label.lsdx';
      T.S.path = null; T.S.selected = []; T.S.viewRotate = 0;
      T.S.savedXml = T.S.doc.serialize();
      T.S.lastSnap = { xml: T.S.savedXml, sel: [] };
      T.S.dirty = false;
      T.hist.undo.length = 0; T.hist.redo.length = 0; T.hist.chars = 0;
      T.refreshAll(); T.fitView();
      return T.S.doc.serialize();
    },
    clickModal(i) { const bs = document.querySelectorAll('#modalFoot .btn'); (bs[i] || bs[0]).click(); },
    box(id) { const el = window.__labeltest.S.doc.objById(id); const b = LabelRender.boxOf(el); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, w: b.w, h: b.h }; },
    vbox(id) {
      const el = window.__labeltest.S.doc.objById(id); const b = LabelRender.boxOf(el);
      const rot = LabelRender.parseRotation(el) || 0;
      if (!rot) return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, w: b.w, h: b.h };
      const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2, rad = rot * Math.PI / 180, cs = Math.cos(rad), sn = Math.sin(rad);
      const pts = [[b.left, b.top], [b.right, b.top], [b.right, b.bottom], [b.left, b.bottom]].map(([x, y]) => [cx + (x - cx) * cs - (y - cy) * sn, cy + (x - cx) * sn + (y - cy) * cs]);
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), bt = Math.max(...ys);
      return { left: l, top: t, right: r, bottom: bt, w: r - l, h: bt - t };
    }
  }; true`);

  // ===== 1. 打开原有结构文件：尺寸解析 =====
  let r = await js(`(() => {
    const t = window.__t22, T = t.T;
    const xml = t.load(${JSON.stringify(FIX)});
    const d = T.S.doc;
    return { size: d.labelSize(), paper: d.paperInfo(), fmt: d.labelFormatInfo(), hasThumb: /<thumb>/.test(xml), paperTag: d._paperSizeEl().outerHTML, labelTag: d.labelEl().outerHTML, pageTag: d.pageEl().outerHTML };
  })()`);
  check('打开原有文件：标签 100×100mm，纸张（标签纸）102×100mm 独立解析', r.size.w === 10000 && r.size.h === 10000 && r.paper.width === 10200 && r.paper.height === 10000 && r.paper.size === 256 && r.paper.atuoset === 0, JSON.stringify(r.paper));
  check('打开后保存的 XML 保留 paper 10200×10000 / label 10000×10000 / page 边空 100', /width="10200" height="10000"/.test(r.paperTag) && /width="10000" height="10000"/.test(r.labelTag) && /left="100" top="0" right="100" bottom="0"/.test(r.pageTag), r.paperTag);

  // ===== 2. 只改字符 → 另存为：标签/纸张/页面尺寸不变 =====
  r = await js(`(async () => {
    const t = window.__t22, T = t.T;
    t.load(${JSON.stringify(FIX)});
    const inp = document.querySelector('#varList input[data-vid="30"]');
    const found = !!inp;
    inp.value = 'PACKING NOTE 已修改字符';
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    await t.sleep(60);
    const xml = T.S.doc.serialize();
    const d = LabelLSDX.parse(xml, 'saved.lsdx');
    return {
      found, dirty: T.S.dirty,
      var30: d.varText('30'), var32: d.varText('32'),
      size: d.labelSize(), paper: d.paperInfo(),
      page: { l: d.pageEl().getAttribute('left'), t: d.pageEl().getAttribute('top'), r: d.pageEl().getAttribute('right'), b: d.pageEl().getAttribute('bottom') },
      form: d.formEl().getAttribute('corner'),
      hasThumb: /<thumb>/.test(xml),
      samePaperRaw: /<paper size="256" atuoset="0" width="10200" height="10000" orientation="1" color="255,255,255"/.test(xml),
      keepsSign: /sign="aad471caf771b01cf3f3452c16b8b5cf"/.test(xml)
    };
  })()`);
  check('变量面板修改字符并写入 XML（base64 UTF-8）', r.found && r.dirty && r.var30 === 'PACKING NOTE 已修改字符' && r.var32 === 'SECOND LINE 不变', JSON.stringify({ v30: r.var30, v32: r.var32 }));
  check('改字符后另存为：标签 100×100、纸张 102×100、边空/圆角/原始字段全部不变', r.size.w === 10000 && r.size.h === 10000 && r.paper.width === 10200 && r.paper.height === 10000 && r.page.l === '100' && r.page.r === '100' && r.form === '1' && r.samePaperRaw && r.keepsSign && !r.hasThumb, JSON.stringify({ paper: r.paper, page: r.page, samePaperRaw: r.samePaperRaw }));

  // ===== 3. 标签格式对话框：不改任何值点确定 → 零修改 =====
  r = await js(`(async () => {
    const t = window.__t22, T = t.T;
    const before = t.load(${JSON.stringify(FIX)});
    T.openLabelFormatDialog();
    await t.sleep(40);
    const dlgW = document.getElementById('lfW').value, dlgPaperW = document.getElementById('lfPaperW').value;
    t.clickModal(0);
    await t.sleep(60);
    return { dlgW, dlgPaperW, same: T.S.doc.serialize() === before, dirty: T.S.dirty, undo: T.hist.undo.length, modalClosed: document.getElementById('modalMask').classList.contains('hidden') };
  })()`);
  check('标签格式对话框：不改值确定 → XML 零改动、不变脏、无历史', r.dlgW === '100.00' && r.dlgPaperW === '102.00' && r.same && !r.dirty && r.undo === 0 && r.modalClosed, JSON.stringify(r));

  // ===== 4. 对话框只改标签宽 110 → 纸张保持 102×100 =====
  r = await js(`(async () => {
    const t = window.__t22, T = t.T;
    const before = t.load(${JSON.stringify(FIX)});
    T.openLabelFormatDialog();
    await t.sleep(40);
    document.getElementById('lfW').value = '110';
    t.clickModal(0);
    await t.sleep(60);
    const d = T.S.doc;
    const out = { size: d.labelSize(), paper: d.paperInfo(), pageL: d.pageEl().getAttribute('left'), form: d.formEl().getAttribute('corner'), dirty: T.S.dirty, undo: T.hist.undo.length };
    await t.sleep(30);
    T.handleCommand('edit.undo');
    await t.sleep(40);
    out.undoSize = T.S.doc.labelSize(); out.undoPaper = T.S.doc.paperInfo();
    return out;
  })()`);
  check('对话框改标签宽 110：label=110×100，纸张仍为 102×100、边空/形状不变，可撤销', r.size.w === 11000 && r.size.h === 10000 && r.paper.width === 10200 && r.paper.height === 10000 && r.paper.atuoset === 0 && r.pageL === '100' && r.form === '1' && r.dirty && r.undo === 1 && r.undoSize.w === 10000 && r.undoPaper.width === 10200, JSON.stringify({ size: r.size, paper: r.paper, undoSize: r.undoSize }));

  // ===== 5. 对话框明确改纸张宽 110 → 只改纸张，标签不变 =====
  r = await js(`(async () => {
    const t = window.__t22, T = t.T;
    t.load(${JSON.stringify(FIX)});
    T.openLabelFormatDialog();
    await t.sleep(40);
    document.getElementById('lfPaperW').value = '110';
    t.clickModal(0);
    await t.sleep(60);
    const d = T.S.doc;
    return { size: d.labelSize(), paper: d.paperInfo(), raw: d._paperSizeEl().outerHTML };
  })()`);
  check('对话框明确改纸张宽 110：paper.width=11000，标签仍 100×100，其它纸张属性保持', r.size.w === 10000 && r.paper.width === 11000 && r.paper.height === 10000 && r.paper.size === 256 && r.paper.atuoset === 0, r.raw);

  // ===== 6. 快捷面板：无改动不写 XML；改标签宽不动纸张；圆形标签 corner=2 不被覆盖 =====
  r = await js(`(async () => {
    const t = window.__t22, T = t.T;
    const before = t.load(${JSON.stringify(FIX)});
    document.getElementById('fpApply').click();
    await t.sleep(60);
    const noop = { same: T.S.doc.serialize() === before, dirty: T.S.dirty, undo: T.hist.undo.length };
    document.getElementById('fpW').value = '90';
    document.getElementById('fpApply').click();
    await t.sleep(60);
    const d = T.S.doc;
    const changed = { size: d.labelSize(), paper: d.paperInfo(), pageL: d.pageEl().getAttribute('left') };
    return { noop, changed };
  })()`);
  check('快捷面板“应用标签格式”：无改动 → 零修改、不变脏', r.noop.same && !r.noop.dirty && r.noop.undo === 0, JSON.stringify(r.noop));
  check('快捷面板改标签宽 90：label=90×100，纸张仍 102×100，边空不变', r.changed.size.w === 9000 && r.changed.size.h === 10000 && r.changed.paper.width === 10200 && r.changed.paper.height === 10000 && r.changed.pageL === '100', JSON.stringify(r.changed));

  r = await js(`(async () => {
    const t = window.__t22, T = t.T;
    const before = t.load(${JSON.stringify(FIX_CIRCLE)});
    const checked = document.getElementById('fpCorner').checked;
    document.getElementById('fpApply').click();
    await t.sleep(60);
    return { checked, same: T.S.doc.serialize() === before, corner: T.S.doc.formEl().getAttribute('corner'), dirty: T.S.dirty };
  })()`);
  check('圆形标签（corner=2）在快捷面板点“应用”不被改成圆角矩形(1)', r.checked === true && r.same && r.corner === '2' && !r.dirty, JSON.stringify(r));

  // ===== 7. 标签位置按钮：单对象水平/垂直居中、靠边 =====
  r = await js(`(async () => {
    const t = window.__t22, T = t.T;
    t.load(${JSON.stringify(FIX)});
    T.S.selected = ['31']; T.refreshAll();
    const orig = t.box('31');
    await T.handleCommand('arrange.centerH');
    const h = t.vbox('31');
    await T.handleCommand('arrange.centerV');
    const v = t.vbox('31');
    await T.handleCommand('edit.undo'); await T.handleCommand('edit.undo');
    const undo = t.box('31');
    T.S.selected = ['31']; T.refreshAll();
    await T.handleCommand('arrange.dockTop'); const top = t.vbox('31');
    await T.handleCommand('edit.undo'); T.S.selected = ['31']; T.refreshAll();
    await T.handleCommand('arrange.dockBottom'); const bot = t.vbox('31');
    await T.handleCommand('edit.undo'); T.S.selected = ['31']; T.refreshAll();
    await T.handleCommand('arrange.dockLeft'); const lef = t.vbox('31');
    await T.handleCommand('edit.undo'); T.S.selected = ['31']; T.refreshAll();
    await T.handleCommand('arrange.dockRight'); const rig = t.vbox('31');
    await T.handleCommand('edit.undo');
    const si = LabelRender.sheetInfo(T.S.doc);
    return { orig, h, v, undo, top, bot, lef, rig, si };
  })()`);
  const hCenterSheet = r.si.pageLeft + (r.h.left + r.h.right) / 2, vCenterSheet = r.si.pageTop + (r.v.top + r.v.bottom) / 2;
  check('水平居中 + 垂直居中：对象整体中心 = 打印纸张中心 (51mm,50mm)', Math.abs(hCenterSheet - r.si.w / 2) <= 1 && Math.abs(vCenterSheet - r.si.h / 2) <= 1 && Math.abs((r.v.right - r.v.left) - (r.orig.right - r.orig.left)) === 0, JSON.stringify({ hCenterSheet, vCenterSheet, paperW: r.si.w, paperH: r.si.h }));
  const sheetTop = r.si.pageTop + r.top.top, sheetBottom = r.si.pageTop + r.bot.bottom, sheetLeft = r.si.pageLeft + r.lef.left, sheetRight = r.si.pageLeft + r.rig.right;
  check('纸张顶部/底部/左侧/右侧：对象贴合整张打印纸张四边 (0/102mm, 0/100mm)，尺寸不变', Math.abs(sheetTop) <= 1 && Math.abs(sheetBottom - r.si.h) <= 1 && Math.abs(sheetLeft) <= 1 && Math.abs(sheetRight - r.si.w) <= 1 && (r.top.bottom - r.top.top) === (r.orig.bottom - r.orig.top), JSON.stringify({ sheetTop, sheetBottom, sheetLeft, sheetRight, w: r.si.w, h: r.si.h }));
  check('居中/靠边操作可撤销回原位', r.undo.left === r.orig.left && r.undo.top === r.orig.top, JSON.stringify(r.undo));

  // ===== 8. 多对象作为整体居中/靠边 =====
  r = await js(`(async () => {
    const t = window.__t22, T = t.T;
    t.load(${JSON.stringify(FIX)});
    T.S.selected = ['31', '33']; T.refreshAll();
    const b1 = t.vbox('31'), b2 = t.vbox('33');
    const u = { left: Math.min(b1.left, b2.left), right: Math.max(b1.right, b2.right), top: Math.min(b1.top, b2.top), bottom: Math.max(b1.bottom, b2.bottom) };
    await T.handleCommand('arrange.centerH');
    const a1 = t.vbox('31'), a2 = t.vbox('33');
    const uc = { left: Math.min(a1.left, a2.left), right: Math.max(a1.right, a2.right) };
    await T.handleCommand('arrange.centerV');
    const c1 = t.vbox('31'), c2 = t.vbox('33');
    const ucv = { top: Math.min(c1.top, c2.top), bottom: Math.max(c1.bottom, c2.bottom) };
    await T.handleCommand('arrange.dockTop');
    const d1 = t.vbox('31'), d2 = t.vbox('33');
    const ud = Math.min(d1.top, d2.top);
    return { u, hc: (uc.left + uc.right) / 2, vc: (ucv.top + ucv.bottom) / 2, dt: ud, gapKeep: Math.abs((c1.left - b1.left) - (c2.left - b2.left)) < 2 };
  })()`);
  check('多选整体水平居中/垂直居中：选区外框中心 = 标签中心，相对位置保持', Math.abs(r.hc - 5000) <= 1 && Math.abs(r.vc - 5000) <= 1 && r.gapKeep, JSON.stringify({ hc: r.hc, vc: r.vc }));
  check('多选整体“标签顶部”：选区外框顶 = 0', Math.abs(r.dt) <= 1, r.dt);

  // ===== 9. 对齐对象：以第一个选中对象为参考对象 =====
  r = await js(`(async () => {
    const t = window.__t22, T = t.T;
    t.load(${JSON.stringify(FIX)});
    T.S.selected = ['33', '31']; T.refreshAll();
    const ref0 = t.box('33'), o0 = t.box('31');
    await T.handleCommand('arrange.alignCenterX');
    const ref1 = t.box('33'), o1 = t.box('31');
    await T.handleCommand('arrange.alignLeft');
    const ref2 = t.box('33'), o2 = t.box('31');
    return { ref0, o0, ref1, o1, ref2, o2 };
  })()`);
  check('水平中齐对齐到“参考对象”（第一个选中的 #33）而非最左/并集中心', r.ref1.left === r.ref0.left && r.ref1.right === r.ref0.right && Math.abs((r.o1.left + r.o1.right) / 2 - (r.ref1.left + r.ref1.right) / 2) <= 1, JSON.stringify({ refC: (r.ref1.left + r.ref1.right) / 2, oC: (r.o1.left + r.o1.right) / 2 }));
  check('左齐对齐到参考对象左边界', r.o2.left === r.ref2.left && r.ref2.left === r.ref0.left, JSON.stringify({ refL: r.ref2.left, objL: r.o2.left }));

  // ===== 10. 旋转对象的标签位置（视觉外框）=====
  r = await js(`(async () => {
    const t = window.__t22, T = t.T;
    t.load(${JSON.stringify(FIX)});
    const el = T.S.doc.objById('31'); el.setAttribute('rotation', '90');
    T.S.selected = ['31']; T.refreshAll();
    const v0 = t.vbox('31');
    await T.handleCommand('arrange.dockTop');
    const v1 = t.vbox('31');
    await T.handleCommand('arrange.centerV');
    const v2 = t.vbox('31');
    return { v0, v1, v2 };
  })()`);
  check('旋转 90° 对象“标签顶部”按视觉外框贴顶（top=0）', Math.abs(r.v0.top) > 100 && Math.abs(r.v1.top) <= 1, JSON.stringify({ before: r.v0.top, after: r.v1.top }));
  check('旋转 90° 对象“垂直居中”视觉外框中心 = 5000', Math.abs((r.v2.top + r.v2.bottom) / 2 - 5000) <= 1, JSON.stringify([r.v2.top, r.v2.bottom]));

  // ===== 11. 工具栏分组顺序/提示 + 右键菜单项 =====
  r = await js(`(async () => {
    const t = window.__t22, T = t.T;
    t.load(${JSON.stringify(FIX)});
    const groups = Array.from(document.querySelectorAll('#tbArrange .tb-lbl')).map((e) => e.textContent);
    const cmds = Array.from(document.querySelectorAll('#tbArrange button[data-cmd]')).map((b) => b.dataset.cmd);
    const titles = {};
    document.querySelectorAll('#tbArrange button[data-cmd]').forEach((b) => { titles[b.dataset.cmd] = b.title; });
    T.S.selected = ['31']; T.refreshAll();
    const cv = document.getElementById('cv');
    const rect = cv.getBoundingClientRect(), si = LabelRender.sheetInfo(T.S.doc);
    const bb = t.vbox('31');
    const sx = si.pageLeft + (bb.left + bb.right) / 2, sy = si.pageTop + (bb.top + bb.bottom) / 2;
    const clientX = rect.left + sx / si.w * rect.width, clientY = rect.top + sy / si.h * rect.height;
    cv.dispatchEvent(new MouseEvent('contextmenu', { clientX, clientY, bubbles: true, cancelable: true }));
    await t.sleep(40);
    const items = Array.from(document.querySelectorAll('.ctx-menu .ctx-item')).map((e) => ({ label: e.textContent, cmd: e.dataset.cmd, disabled: e.classList.contains('disabled') }));
    const labels = items.map((x) => x.label);
    const vItem = items.find((x) => x.label === '垂直居中');
    let ctxOk = false;
    if (vItem) { vItem.el = null; const node = Array.from(document.querySelectorAll('.ctx-menu .ctx-item')).find((e) => e.textContent === '垂直居中'); node.click(); await t.sleep(50); const b = t.vbox('31'); ctxOk = Math.abs((b.top + b.bottom) / 2 - 5000) <= 1; }
    return { groups, cmds, titleCV: titles['arrange.centerV'], titleTop: titles['arrange.dockTop'], labels, ctxOk };
  })()`);
  check('工具栏按签赋对齐栏分组：对齐对象/旋转/对象尺寸/对象居中/对象间距/对象顺序/标签位置', JSON.stringify(r.groups) === JSON.stringify(['对齐对象', '旋转', '对象尺寸', '对象居中', '对象间距', '对象顺序', '标签位置']), JSON.stringify(r.groups));
  check('工具栏“垂直居中/对齐纸张顶部”提示与纸张定位一致', /垂直居中：将选取的对象垂直方向置于打印纸张中间/.test(r.titleCV) && /对齐纸张顶部/.test(r.titleTop), r.titleCV + ' | ' + r.titleTop);
  check('右键菜单包含 水平居中/垂直居中/标签顶部/标签左侧/标签右侧/标签底部，点击“垂直居中”生效', ['水平居中', '垂直居中', '标签顶部', '标签左侧', '标签右侧', '标签底部'].every((x) => r.labels.includes(x)) && r.ctxOk, JSON.stringify(r.labels));

  // ===== 12. 纸张信息显示 =====
  r = await js(`(() => {
    const t = window.__t22, T = t.T;
    t.load(${JSON.stringify(FIX)});
    return { status: document.getElementById('stLabel').textContent, info: document.getElementById('docInfo').textContent, panel: document.getElementById('fpPaperInfo').textContent };
  })()`);
  check('状态栏/文档信息/标签格式面板显示纸张（标签纸）102×100mm 与标签 100×100mm', /纸张: 102\.0 × 100\.0 mm/.test(r.status) && /102\.00 × 100\.00 mm/.test(r.info) && /102\.00 × 100\.00 mm/.test(r.panel) && /标签: 100\.0 × 100\.0 mm/.test(r.status), JSON.stringify({ status: r.status, panel: r.panel }));

  // 截图（标签格式对话框 + 真实结构文件打开界面）
  await js(`(async () => { const t = window.__t22, T = t.T; t.load(${JSON.stringify(FIX)}); T.S.selected = ['31']; T.refreshAll(); await T.handleCommand('file.labelFormat'); })()`);
  await sleep(200);
  await shot('v22-shot-format-dialog.png');
  await js(`document.getElementById('modalClose').click(); true`);
  await sleep(150);
  await shot('v22-shot-editor.png');

  check('页面无 console 报错', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 200));
  // 清理测试留档
  fs.writeFileSync(path.join(OUT, 'v22-result.json'), JSON.stringify(results, null, 2), 'utf8');
  const passed = results.filter((x) => x.pass).length;
  console.log('\n==== ' + passed + '/' + results.length + ' 通过 ====');
  results.filter((x) => !x.pass).forEach((x) => console.log(' - ' + x.name + ' ' + x.extra));
  app.exit(passed === results.length ? 0 : 1);
}).catch((e) => { console.error(e); app.exit(2); });