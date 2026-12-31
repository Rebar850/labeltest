/*
 * test/v32.js — 回归：v3.5.0 工作区扩展后条码（1D/QR）仍与对象框对齐
 * 原因：无旋转条码走像素吸附时把 canvas 变换重置为单位阵，只乘了 scale，
 * 漏掉了工作区 pad 与拼版 page 偏移，导致条码整体向左上错位 10mm。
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
function barcodeObj(id, linkVar, left, top, right, bottom, btype, high) {
  return `
\t\t\t\t<drawobj type="drawbarcode" id="${id}" lid="0" name="" tid="" left="${left}" top="${top}" right="${right}" bottom="${bottom}" rotation="none" style="0" halign="0" valign="0" tpalign="0" tvalign="0" marginl="0" margint="0" marginr="0" marginb="0">
\t\t\t\t\t<color type="0" mode="1" table="0" change="0" varname="" index="123" colors="#FF0000,#00FF00,#0000FF" col="2" row="2"/>
\t\t\t\t\t<barcode btype="${btype}" barwidth="985" charextra="0" gapwidth="0" radio="300" wide="300" reduction="0" high="${high}" width="0" fwidth="0" readable="${btype === '10' ? '0' : '3'}" ralign="2" rcolgap="0" readx="0" ready="100" templet="0" templtestr=""/>
\t\t\t\t\t<font facename="Verdana" style="0" charset="0" height="900" width="10000" italic="0" steikeout="0" underline="0" family="34" color="0,0,0" bkcolor="255,255,255"/>
\t\t\t\t\t<baroption check="0" stchar="0" fullascii="0" c128codeset="0" c128ean="0" codabarschar="0" codabarechar="0" c25schar="0" c25echar="0" eanaddon="0" eanbbar="0" eanufnt="0" ranuface="Arial" itf14bar="1" itf14barwidth="5" itf14barspace="10" itf14check="1" rsstype="0" rssseph="1" rsssegr="11" rsshold="0"/>
\t\t\t\t\t<baroption2 p417cols="0" p4172rows="0" p417ecc="0" p417t="0" qrecc="1" qrver="0" gmecc="0" gmver="0" dmbw="0" dmver="0" mxsize="0" mxmode="0" hsecc="0" hsencrypt="0" hskey="" hsver="0" opmo="0" codepage="0" hollow="0" stdisx="4" stdisy="4" stdot="1" width2d="2000" height2d="2000"/>
\t\t\t\t</drawobj>`;
}
function fixtureXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<labelshopdocument version="1.5" tag="Basic" build="2506" date="2026-12-23 10:00:00" sign="00000000000000000000000000000000" docid="79b6bed0-e772-4fbb-9c0d-b325ba175682" fnc="0">
\t<labelform version="1.1">
\t\t<paper name="50mm×30mm" code="606043" brand="1" cate="3" syslabel="1" otype="0" ltype="0" type="0" maxid="35">
\t\t\t<paper size="256" atuoset="0" width="5400" height="3200" orientation="1" color="255,255,255" leftoffect="0" topoffect="0"/>
\t\t\t<printer ver="2.0" name="Gprinter GP-1324D" dev="Gprinter GP-1324D" dpix="203" dpiy="203" lang="20" set="0" total="1" repeat="1" copy="1" startrecord="1" startlabel="1" npdbr="0" amount="1" dmtype="7" script="" jscript=""/>
\t\t</paper>
\t\t<labellayer>
\t\t\t<labelformat name="50mm×30mm" uint="0">
\t\t\t\t<page left="200" top="100" right="200" bottom="100" viewrotate="0"/>
\t\t\t\t<label width="5000" height="3000" rows="1" cols="1" rowgap="200" colgap="300" rotation="0"/>
\t\t\t\t<form corner="1" hole="0" holesize="0" order="LTH"/>
\t\t\t</labelformat>
\t\t\t<labelobjects>${barcodeObj(33, 32, 961, 250, 4039, 1899, '2', 1161)}${barcodeObj(34, 35, 3200, 300, 4500, 1600, '10', 1400)}
\t\t\t</labelobjects>
\t\t\t<objvarlink link=":33,32:34,35"/>
\t\t</labellayer>
\t\t<variables>
\t\t\t<variable type="constant" id="32" name="" shareid="" stid="" data="${b64('TEST-CODE-128')}"><limit filled="left" fillchar="0" cutout="right"/><cut/></variable>
\t\t\t<variable type="constant" id="35" name="" shareid="" stid="" data="${b64('TEST-QR-123')}"><limit filled="left" fillchar="0" cutout="right"/><cut/></variable>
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
  const fileA = path.join(OUT, 'barcode-align-v32.lsdx');
  fs.writeFileSync(fileA, fixtureXml(), 'utf8');
  const consoleErrors = [];
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, backgroundColor: '#eef2f7', webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') { consoleErrors.push(String(e.message || '')); console.log('CONSOLE_ERR ' + String(e.message || '')); } });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise(r => setTimeout(r, 700));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  await js(`(() => { try { ['labeltest.theme','labeltest.settings','labeltest.recent','labeltest.lastDir'].forEach(k => localStorage.removeItem(k)); } catch(e) {} })()`);
  await win.webContents.reload();
  await sleep(900);
  await js(`(async () => { await window.__labeltest.openFileByPath(${JSON.stringify(fileA)}); })()`);
  await sleep(500);
  await js(`window.__labeltest.fitView()`);
  await sleep(300);

  const r = await js(`(() => {
    const T = window.__labeltest, cv = document.getElementById('cv'), g = cv.getContext('2d');
    const si = T.sheetDims(), ppm = 8 * T.S.zoomPct / 100, dpr = devicePixelRatio, padMm = T.WORK_PAD / 100;
    const ox = padMm + si.pageLeft / 100, oy = padMm + si.pageTop / 100;
    function darkCount(x0, y0, x1, y1) {
      const dx0 = Math.max(0, Math.floor((ox + x0) * ppm * dpr)), dy0 = Math.max(0, Math.floor((oy + y0) * ppm * dpr));
      const dx1 = Math.min(cv.width, Math.ceil((ox + x1) * ppm * dpr)), dy1 = Math.min(cv.height, Math.ceil((oy + y1) * ppm * dpr));
      if (dx1 <= dx0 || dy1 <= dy0) return 0;
      const d = g.getImageData(dx0, dy0, dx1 - dx0, dy1 - dy0).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && d[i] < 80 && d[i + 1] < 80 && d[i + 2] < 80) n++;
      return n;
    }
    const barsInBox = darkCount(9.61 + 0.1, 2.5 + 0.3, 40.39 - 0.1, 2.5 + 11.61 - 0.2);
    const qrInBox = darkCount(32 + 0.1, 3 + 0.1, 45 - 0.1, 16 - 0.1);
    // 旧 bug 会把条码画到标签左上角工作区（约 -9mm,-9.75mm），这里必须保持透明
    const strayAbove = darkCount(-9.5, -9.5, 45, -0.5);
    return { zoom: T.S.zoomPct, barsInBox, qrInBox, strayAbove, canvasW: cv.width, canvasH: cv.height };
  })()`);
  check('1D 条码（Code128）条空绘制在对象框内，不再错位到左上工作区', r.barsInBox > 500, JSON.stringify(r));
  check('2D 条码（QR）模块绘制在对象框内，不再错位到左上工作区', r.qrInBox > 200, JSON.stringify(r));
  check('标签左上工作区保持透明，无条码残影', r.strayAbove === 0, JSON.stringify({ strayAbove: r.strayAbove }));

  // 保存后重新解析并渲染打印画布：条码仍在对象框内
  const r2 = await js(`(() => {
    const T = window.__labeltest;
    const xml = T.S.doc.serialize();
    const doc2 = window.LabelLSDX.parse(xml, 'roundtrip.lsdx');
    const c = window.LabelRender.renderToCanvas(doc2, 0.1, { sheet: true, printMode: true, showBorder: false, paperAlpha: 1 });
    const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    // 0.1 px/unit = 10 px/mm；条码框 x=(200+961..200+4039)*0.1≈116..424px，y=(100+250..100+1411)*0.1≈35..151px
    const x0 = 120, y0 = 40, x1 = 420, y1 = 148;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * c.width + x) * 4;
      if (d[i] < 80 && d[i + 1] < 80 && d[i + 2] < 80) n++;
    }
    return { n, w: c.width, h: c.height };
  })()`);
  check('另存/重新打开后的打印导出画布中条码位置正确', r2.n > 200, JSON.stringify(r2));

  check('全程无控制台错误', consoleErrors.length === 0, consoleErrors.join(' | '));
  const passed = results.filter(x => x.pass).length;
  fs.writeFileSync(path.join(OUT, 'v32-result.json'), JSON.stringify({ version: 'v3.5.1', total: results.length, passed, results }, null, 2));
  console.log('RESULT ' + passed + '/' + results.length + ' passed');
  app.exit(passed === results.length ? 0 : 1);
}).catch((e) => { console.error(e && e.stack || e); app.exit(2); });