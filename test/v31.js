/*
 * test/v31.js — 工作区扩展：可拖到标签/纸张下方与左侧，X/Y 支持负数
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
function fixtureXml(text, labelText) {
  return `<?xml version="1.0" encoding="utf-8"?>
<labelshopdocument version="1.5" tag="Basic" build="2506" date="2026-12-02 15:32:22" sign="a78da2ef21f21b970526cd9ebfad21db" docid="79b6bed0-e772-4fbb-9c0d-b325ba175682" fnc="0">
\t<labelform version="1.1">
\t\t<paper name="100mm×100mm 单列" code="606043" brand="1" cate="3" syslabel="1" otype="0" ltype="0" type="0" maxid="34">
\t\t\t<paper size="256" atuoset="0" width="10200" height="10000" orientation="1" color="255,255,255" leftoffect="0" topoffect="0"/>
\t\t\t<printer ver="2.0" name="Gprinter GP-1324D" dev="Gprinter GP-1324D" dpix="203" dpiy="203" lang="20" set="0" total="1" repeat="1" copy="1" startrecord="1" startlabel="1" npdbr="0" amount="1" dmtype="7" script="" jscript=""/>
\t\t</paper>
\t\t<labellayer>
\t\t\t<labelformat name="100mm×100mm" uint="0">
\t\t\t\t<page left="100" top="0" right="100" bottom="0" viewrotate="0"/>
\t\t\t\t<label width="10000" height="10000" rows="1" cols="1" rowgap="300" colgap="300" rotation="0"/>
\t\t\t\t<form corner="1" hole="0" holesize="0" order="LTH"/>
\t\t\t</labelformat>
\t\t\t<labelobjects>
\t\t\t\t<drawobj type="drawtext" id="31" lid="0" name="" tid="" left="1165" top="5917" right="9379" bottom="8981" rotation="none" style="0" halign="0" valign="0" tpalign="0" tvalign="1" marginl="0" margint="0" marginr="0" marginb="0">
\t\t\t\t\t<color type="0" mode="1" table="0" change="0" varname="" index="123" colors="#FF0000,#00FF00,#0000FF" col="2" row="2"/>
\t\t\t\t\t<text type="0" width="0" align="0" cut="0" spactype="0" spacing="0" charextra="0" template="0" templtestr="" circr="0" circradian="0" circstart="0" circtw="0" circway="0"/>
\t\t\t\t\t<font facename="Verdana" style="0" charset="0" height="2400" width="8000" italic="0" steikeout="0" underline="0" family="34" color="0,0,0" bkcolor="255,255,255"/>
\t\t\t\t\t<tfri en="false"/>
\t\t\t\t</drawobj>
\t\t\t</labelobjects>
\t\t\t<objvarlink link=":31,30"/>
\t\t</labellayer>
\t\t<variables>
\t\t\t<variable type="constant" id="30" name="" shareid="" stid="" data="${b64(text)}">
\t\t\t\t<limit filled="left" fillchar="0" cutout="right"/><cut/>
\t\t\t</variable>
\t\t</variables>
\t</labelform>
\t<database version="2.0" samcol="" search=""/>
\t<pictures/>
\t<printform qty="0" copy="0" enter="0" lbtn="0" mark="0" all="0" srarch="0" goto="0" title=""><items/></printform>
</labelshopdocument>
`;
}
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const fileA = path.join(OUT, 'workspace-v31.lsdx');
  fs.writeFileSync(fileA, fixtureXml('Workspace test label'), 'utf8');
  const consoleErrors = [];
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, backgroundColor: '#eef2f7', webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') { consoleErrors.push(String(e.message || '')); console.log('CONSOLE_ERR ' + String(e.message || '')); } });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise(r => setTimeout(r, 700));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const shot = async (name) => { for (let i = 0; i < 3; i++) { try { await sleep(300); fs.writeFileSync(path.join(OUT, name), (await win.webContents.capturePage()).toPNG()); return; } catch (e) { await sleep(250); } } };
  await js(`(() => { try { ['labeltest.theme','labeltest.settings','labeltest.recent','labeltest.lastDir'].forEach(k => localStorage.removeItem(k)); } catch(e) {} })()`);
  await win.webContents.reload();
  await sleep(900);
  await js(`(async () => { await window.__labeltest.openFileByPath(${JSON.stringify(fileA)}); })()`);
  await sleep(500);
  await js(`window.__labeltest.fitView()`);
  await sleep(250);

  // 1) 画布包含四周 10mm 工作区
  let r = await js(`(() => {
    const T = window.__labeltest, cv = document.getElementById('cv'), si = T.sheetDims();
    const ppm = 8 * T.S.zoomPct / 100;
    const expW = (si.w + 2 * T.WORK_PAD) / 100 * ppm, expH = (si.h + 2 * T.WORK_PAD) / 100 * ppm;
    const rect = cv.getBoundingClientRect();
    return { pad: T.WORK_PAD, zoom: T.S.zoomPct, w: rect.width, h: rect.height, expW, expH };
  })()`);
  check('画布尺寸 = 标签纸/拼版 + 四周各 10mm 工作区', r.pad === 1000 && Math.abs(r.w - r.expW) <= 2.5 && Math.abs(r.h - r.expH) <= 2.5, JSON.stringify(r));

  // 2) 鼠标坐标：纸张左侧/标签外为负 X，底部以外为更大的 Y
  r = await js(`(() => {
    const T = window.__labeltest, cv = document.getElementById('cv'), rect = cv.getBoundingClientRect();
    const ppm = 8 * T.S.zoomPct / 100, padMm = T.WORK_PAD / 100, si = T.sheetDims();
    const left = rect.left + (padMm + si.pageLeft / 100 - 4) * ppm;
    const top = rect.top + (padMm + si.pageTop / 100 + 103) * ppm;
    const p = T.eventToLabel({ clientX: left, clientY: top });
    return { x: p.x, y: p.y, rectLeft: rect.left, rectTop: rect.top };
  })()`);
  check('标签左侧 4mm / 底部以外 3mm 的坐标换算：X≈-400、Y≈10300', Math.abs(r.x + 400) <= 25 && Math.abs(r.y - 10300) <= 25, JSON.stringify(r));

  // 3) 属性输入负数 X、超出底部 Y：写入 XML 且不被拉回标签内
  r = await js(`(async () => {
    const T = window.__labeltest;
    T.S.selected = ['31']; T.refreshAll(); T.openPropsDialog();
    await new Promise(x => setTimeout(x, 150));
    document.getElementById('pX').value = '-4.5';
    document.getElementById('pY').value = '104';
    document.querySelector('#modalFoot .btn.primary').click();
    await new Promise(x => setTimeout(x, 150));
    const el = T.S.doc.objById('31'), b = el ? { l: el.getAttribute('left'), t: el.getAttribute('top'), r: el.getAttribute('right'), b: el.getAttribute('bottom') } : null;
    return { b, modalHidden: document.getElementById('modalMask').classList.contains('hidden'), xml: T.S.doc.serialize().indexOf('left="-450"') >= 0 };
  })()`);
  check('属性对话框支持负 X（-4.5mm）和超出标签底部 Y（104mm）且不回弹', r.b && r.b.l === '-450' && r.b.t === '10400' && r.b.r === '7764' && r.b.b === '13464' && r.modalHidden === true && r.xml === true, JSON.stringify(r));
  await sleep(350);
  await shot('v31-shot-negative-x.png');

  // 4) 撤销恢复原坐标
  r = await js(`(() => {
    const T = window.__labeltest; T.handleCommand('edit.undo');
    const el = T.S.doc.objById('31');
    return { l: el && el.getAttribute('left'), t: el && el.getAttribute('top') };
  })()`);
  check('移动/负数坐标可正常撤销还原', r.l === '1165' && r.t === '5917', JSON.stringify(r));

  // 5) 纸张外对象仍然渲染：负 X 矩形 & 纸张底部外矩形
  r = await js(`(async () => {
    const T = window.__labeltest;
    const id1 = T.S.doc.addShape('rect', 0, 0, 0, 0);
    const e1 = T.S.doc.objById(id1);
    e1.setAttribute('left', '-500'); e1.setAttribute('top', '2000'); e1.setAttribute('right', '-100'); e1.setAttribute('bottom', '4000');
    e1.setAttribute('fill', '1'); e1.setAttribute('fillcolor', '0,0,0'); e1.setAttribute('color', '0,0,0'); e1.setAttribute('linewidth', '0');
    const id2 = T.S.doc.addShape('rect', 0, 0, 0, 0);
    const e2 = T.S.doc.objById(id2);
    e2.setAttribute('left', '2000'); e2.setAttribute('top', '10200'); e2.setAttribute('right', '4000'); e2.setAttribute('bottom', '10800');
    e2.setAttribute('fill', '1'); e2.setAttribute('fillcolor', '0,0,0'); e2.setAttribute('color', '0,0,0'); e2.setAttribute('linewidth', '0');
    T.S.selected = []; T.commit(); T.render();
    await new Promise(x => setTimeout(x, 120));
    const si = T.sheetDims(), cv = document.getElementById('cv'), g = cv.getContext('2d');
    const ppm = 8 * T.S.zoomPct / 100, padMm = T.WORK_PAD / 100;
    const px = (sxMm, syMm) => {
      const x = Math.round((padMm + (si.pageLeft / 100) + sxMm) * ppm * devicePixelRatio);
      const y = Math.round((padMm + (si.pageTop / 100) + syMm) * ppm * devicePixelRatio);
      return Array.from(g.getImageData(x, y, 1, 1).data);
    };
    return { left: px(-3, 30), bottom: px(28, 105), outside: px(-8, 30), label: px(60, 45), ids: [id1, id2] };
  })()`);
  check('负 X 区域对象可见（画布左侧工作区像素为黑色填充）', r.left[3] > 180 && r.left[0] < 60 && r.left[1] < 60 && r.left[2] < 60, JSON.stringify(r.left));
  check('标签底部以外对象可见（画布下方工作区像素为黑色填充）', r.bottom[3] > 180 && r.bottom[0] < 60 && r.bottom[1] < 60 && r.bottom[2] < 60, JSON.stringify(r.bottom));
  check('工作区空白处保持透明（不遮挡二次元背景）', r.outside[3] === 0, JSON.stringify(r.outside));
  await shot('v31-shot-workspace-objects.png');

  // 6) 拖动对象越过标签左边界与下边界（先清理矩形，拖动文字到左下方）
  r = await js(`(async () => {
    const T = window.__labeltest;
    T.S.doc.objects().slice().forEach(o => { if (o.type === 'drawrect') T.S.doc.removeObj(o.id); });
    T.S.selected = ['31']; T.commit(); T.render();
    await new Promise(x => setTimeout(x, 140));
    const cv = document.getElementById('cv'), rect = cv.getBoundingClientRect();
    const ppm = 8 * T.S.zoomPct / 100, padMm = T.WORK_PAD / 100, si = T.sheetDims();
    const client = (lxMm, lyMm) => ({ clientX: rect.left + (padMm + si.pageLeft / 100 + lxMm) * ppm, clientY: rect.top + (padMm + si.pageTop / 100 + lyMm) * ppm });
    const el = T.S.doc.objById('31'), b0 = { left: +el.getAttribute('left'), top: +el.getAttribute('top') };
    // 文字对象中心：label x 52.72mm, y 74.49mm；拖到 label x=39mm, y=108mm（左移出边界，且下半部分伸到标签底部以外的工作区）
    const p0 = client((b0.left + 9379) / 200, (b0.top + 8981) / 200);
    const p1 = client(39, 108);
    const mk = (type, p) => new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerId: 7, clientX: p.clientX, clientY: p.clientY });
    cv.dispatchEvent(mk('pointerdown', p0));
    cv.dispatchEvent(mk('pointermove', p1));
    await new Promise(x => setTimeout(x, 120));
    cv.dispatchEvent(mk('pointerup', p1));
    await new Promise(x => setTimeout(x, 120));
    const b1 = { left: +el.getAttribute('left'), top: +el.getAttribute('top'), right: +el.getAttribute('right'), bottom: +el.getAttribute('bottom') };
    return { b0, b1, sel: T.S.selected.slice(), status: document.getElementById('stCursor').textContent };
  })()`);
  check('鼠标拖动可越过标签左边界和底部边界（X 为负、底部超出标签）', r.b1.left < 0 && r.b1.bottom > 10000 && r.sel.includes('31'), JSON.stringify(r));

  // 7) 拖动后右侧快捷属性显示负数 X
  r = await js(`(() => {
    const T = window.__labeltest; T.refreshAll();
    const qx = document.getElementById('qX');
    return { qx: qx && qx.value, panel: (document.getElementById('propPanel') || {}).textContent || '' };
  })()`);
  check('选中属性面板的 X 显示负数 mm', r.qx && parseFloat(r.qx) < 0, JSON.stringify({ qx: r.qx }));
  await shot('v31-shot-dragged-outside.png');

  // 8) 负 X 对象保存再打开坐标不丢失
  r = await js(`(async () => {
    const T = window.__labeltest;
    const xml = T.S.doc.serialize();
    const doc2 = window.LabelLSDX.parse(xml, 'roundtrip.lsdx');
    const el = doc2.objById('31');
    return { left: el && el.getAttribute('left'), top: el && el.getAttribute('top'), bottom: el && el.getAttribute('bottom'), hasNeg: xml.indexOf('left="-') >= 0 };
  })()`);
  check('序列化 / 重新解析保留负坐标与超底部坐标', r.hasNeg === true && parseFloat(r.left) < 0 && parseFloat(r.bottom) > 10000, JSON.stringify(r));

  // 9) 视图旋转 0/90/180/270 下，负坐标对象仍映射在扩展画布内
  r = await js(`(() => {
    const T = window.__labeltest, cv = document.getElementById('cv');
    const out = [];
    const si = T.sheetDims();
    for (const deg of [0, 90, 180, 270]) {
      T.S.viewRotate = deg; T.render();
      const rect = cv.getBoundingClientRect(), ppm = 8 * T.S.zoomPct / 100, padMm = T.WORK_PAD / 100;
      const sw = si.w / 100, sh = si.h / 100;
      // 按视图旋转矩阵手工推算 sheet(0,0) 与 sheet(w,h) 在画布上的 CSS 位置
      const origin = deg === 0 ? [padMm, padMm] : deg === 90 ? [padMm + sh, padMm] : deg === 180 ? [padMm + sw, padMm + sh] : [padMm, padMm + sw];
      const far = deg === 0 ? [padMm + sw, padMm + sh] : deg === 90 ? [padMm, padMm + sw] : deg === 180 ? [padMm, padMm] : [padMm + sh, padMm];
      const toLabel = (pt) => T.eventToLabel({ clientX: rect.left + pt[0] * ppm, clientY: rect.top + pt[1] * ppm });
      const a = toLabel(origin), b = toLabel(far);
      const inside = origin[0] > 0 && origin[1] > 0 && origin[0] < rect.width / ppm && origin[1] < rect.height / ppm && far[0] > 0 && far[1] > 0 && far[0] < rect.width / ppm && far[1] < rect.height / ppm;
      out.push({ deg, ax: Math.round(a.x), ay: Math.round(a.y), bx: Math.round(b.x), by: Math.round(b.y), inside, w: Math.round(rect.width), h: Math.round(rect.height) });
    }
    T.S.viewRotate = 0; T.render();
    return out;
  })()`);
  check('视图旋转 0/90/180/270 时画布尺寸交换、纸张四角都在画布内且坐标映射正确',
    r.length === 4 && r.every(x => x.inside && Math.abs(x.ax + 100) <= 2 && Math.abs(x.ay) <= 2 && Math.abs(x.bx - 10100) <= 2 && Math.abs(x.by - 10000) <= 2) && r[1].w === r[0].h && r[1].h === r[0].w && r[2].w === r[0].w && r[3].w === r[0].h,
    JSON.stringify(r));

  check('全程无控制台错误', consoleErrors.length === 0, consoleErrors.join(' | '));
  const passed = results.filter(x => x.pass).length;
  fs.writeFileSync(path.join(OUT, 'v31-result.json'), JSON.stringify({ version: 'v3.5.0', total: results.length, passed, results }, null, 2));
  console.log('RESULT ' + passed + '/' + results.length + ' passed');
  app.exit(passed === results.length ? 0 : 1);
}).catch((e) => { console.error(e && e.stack || e); app.exit(2); });