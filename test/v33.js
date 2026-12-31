/*
 * test/v33.js — 对象居中 / 标签位置 以“打印纸张（整页）”为基准
 * 纸张 60×40mm，标签 40×30mm，页边空 左5 上3 右15 下7（故意不对称，区分纸张 vs 标签坐标）。
 * 验证：居中 = 纸张中心 (30,20)mm；顶部/左侧/右侧/底部 = 纸张四边 0/60、0/40mm；
 * 对象坐标以单个标签左上角为原点，允许落到标签外（负坐标/超出标签）。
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
function textObj(id, left, top, right, bottom) {
  return `
\t\t\t\t<drawobj type="drawtext" id="${id}" lid="0" name="" tid="" left="${left}" top="${top}" right="${right}" bottom="${bottom}" rotation="none" style="0" halign="0" valign="0" tpalign="0" tvalign="1" marginl="0" margint="0" marginr="0" marginb="0">
\t\t\t\t\t<color type="0" mode="1" table="0" change="0" varname="" index="123" colors="#FF0000,#00FF00,#0000FF" col="2" row="2"/>
\t\t\t\t\t<text type="0" width="0" align="0" cut="0" spactype="0" spacing="0" charextra="0" template="0" templtestr="" circr="0" circradian="0" circstart="0" circtw="0" circway="0"/>
\t\t\t\t\t<font facename="Verdana" style="0" charset="0" height="900" width="10000" italic="0" steikeout="0" underline="0" family="34" color="0,0,0" bkcolor="255,255,255"/>
\t\t\t\t\t<tfri en="false"/>
\t\t\t\t</drawobj>`;
}
function fixtureXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<labelshopdocument version="1.5" tag="Basic" build="2506" date="2026-12-23 10:00:00" sign="00000000000000000000000000000000" docid="79b6bed0-e772-4fbb-9c0d-b325ba175682" fnc="0">
\t<labelform version="1.1">
\t\t<paper name="60mm×40mm 自定义" code="0" brand="0" cate="0" syslabel="0" otype="0" ltype="0" type="0" maxid="34">
\t\t\t<paper size="256" atuoset="1" width="6000" height="4000" orientation="1" color="255,255,255" leftoffect="0" topoffect="0"/>
\t\t\t<printer ver="2.0" name="Gprinter GP-1324D" dev="Gprinter GP-1324D" dpix="203" dpiy="203" lang="20" set="0" total="1" repeat="1" copy="1" startrecord="1" startlabel="1" npdbr="0" amount="1" dmtype="7" script="" jscript=""/>
\t\t</paper>
\t\t<labellayer>
\t\t\t<labelformat name="40mm×30mm" uint="0">
\t\t\t\t<page left="500" top="300" right="1500" bottom="700" viewrotate="0"/>
\t\t\t\t<label width="4000" height="3000" rows="1" cols="1" rowgap="200" colgap="300" rotation="0"/>
\t\t\t\t<form corner="0" hole="0" holesize="0" order="LTH"/>
\t\t\t</labelformat>
\t\t\t<labelobjects>${textObj(31, 1000, 500, 3000, 2000)}${textObj(32, 500, 200, 1500, 1200)}
\t\t\t</labelobjects>
\t\t\t<objvarlink link=":31,30:32,33"/>
\t\t</labellayer>
\t\t<variables>
\t\t\t<variable type="constant" id="30" name="" shareid="" stid="" data="${b64('PAPER ALIGN A')}"><limit filled="left" fillchar="0" cutout="right"/><cut/></variable>
\t\t\t<variable type="constant" id="33" name="" shareid="" stid="" data="${b64('PAPER ALIGN B')}"><limit filled="left" fillchar="0" cutout="right"/><cut/></variable>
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
  const fileA = path.join(OUT, 'paper-align-v33.lsdx');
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

  const r = await js(`(async () => {
    const T = window.__labeltest, R = window.LabelRender;
    const si = R.sheetInfo(T.S.doc);
    const load = (ids) => { T.S.doc = window.LabelLSDX.parse(${JSON.stringify(fixtureXml())}, 'paper-align-v33.lsdx'); T.S.selected = (ids || []).slice(); T.S.lastSnap = { xml: T.S.doc.serialize(), sel: T.S.selected.slice() }; };
    const vbox = (id) => { const b = R.boxOf(T.S.doc.objById(id)); const rot = R.parseRotation(T.S.doc.objById(id)); return b; };
    async function run(kind, ids) {
      load(ids); T.refreshAll();
      await T.handleCommand('arrange.' + kind);
      const toast = document.getElementById('toast').textContent;
      const out = {};
      ids.forEach(id => { const b = vbox(id); out[id] = { l: b.left, t: b.top, r: b.right, b: b.bottom, sl: si.pageLeft + b.left, st: si.pageTop + b.top, sr: si.pageLeft + b.right, sb: si.pageTop + b.bottom }; });
      return { kind, toast, out };
    }
    const res = { si };
    res.centerH = await run('centerH', ['31']);
    res.centerV = await run('centerV', ['31']);
    res.dockTop = await run('dockTop', ['31']);
    res.dockBottom = await run('dockBottom', ['31']);
    res.dockLeft = await run('dockLeft', ['31']);
    res.dockRight = await run('dockRight', ['31']);
    // 多选整体居中：相对位置保持，并集中心 = 纸张中心
    load(['31', '32']); T.refreshAll();
    await T.handleCommand('arrange.centerH'); await T.handleCommand('arrange.centerV');
    const b1 = vbox('31'), b2 = vbox('32');
    res.multi = { gapX: b2.left - b1.left, gapY: b2.top - b1.top, uL: si.pageLeft + Math.min(b1.left, b2.left), uR: si.pageLeft + Math.max(b1.right, b2.right), uT: si.pageTop + Math.min(b1.top, b2.top), uB: si.pageTop + Math.max(b1.bottom, b2.bottom) };
    // 撤销还原
    await T.handleCommand('edit.undo'); await T.handleCommand('edit.undo');
    const u = vbox('31');
    res.undo = { l: u.left, t: u.top };
    // 纸张实际宽高优先于 page 边空推算（模拟真实文件：纸张 50×30，标签 50×30，page right=1mm）
    const d2 = window.LabelLSDX.parse(${JSON.stringify(fixtureXml())}, 'paper-mismatch.lsdx');
    d2.setPaper({ width: 5000, height: 3000 });
    d2.setPage({ left: 0, top: 0, right: 100, bottom: 0 });
    d2.setLabelFormat({ w: 5000, h: 3000 });
    const e2 = d2.objById('31'); e2.setAttribute('left', '961'); e2.setAttribute('top', '250'); e2.setAttribute('right', '4039'); e2.setAttribute('bottom', '1899');
    T.S.doc = d2; T.S.selected = ['31']; T.S.lastSnap = { xml: d2.serialize(), sel: ['31'] }; T.refreshAll();
    await T.handleCommand('arrange.centerH');
    const mh = vbox('31');
    await T.handleCommand('arrange.centerV');
    const mv = vbox('31');
    await T.handleCommand('arrange.dockRight');
    const mr = vbox('31');
    res.mismatch = { paper: d2.paperInfo(), sheetW: R.sheetInfo(d2).w, hLeft: mh.left, vTop: mv.top, vBottom: mv.bottom, right: mr.right };
    // 工具栏提示
    const titles = {};
    document.querySelectorAll('#tbArrange button[data-cmd]').forEach(b => { titles[b.dataset.cmd] = b.title; });
    res.titles = { h: titles['arrange.centerH'], v: titles['arrange.centerV'], top: titles['arrange.dockTop'], left: titles['arrange.dockLeft'] };
    return res;
  })()`);

  const si = r.si;
  check('纸张与标签尺寸独立：纸张 60×40mm、标签 40×30mm，对象坐标相对标签', si.w === 6000 && si.h === 4000 && si.pageLeft === 500 && si.pageTop === 300, JSON.stringify(si));
  const c = r.centerH.out['31'];
  check('水平居中：对象中心 = 纸张水平中心 30mm（不是标签中心 25mm）', Math.abs((c.sl + c.sr) / 2 - 3000) <= 1 && Math.abs(c.l - 1500) <= 1 && r.centerH.toast === '已水平居中到纸张', JSON.stringify({ l: c.l, sheetCenter: (c.sl + c.sr) / 2, toast: r.centerH.toast }));
  const cv = r.centerV.out['31'];
  check('垂直居中：对象中心 = 纸张垂直中心 20mm（不是标签中心 18mm）', Math.abs((cv.st + cv.sb) / 2 - 2000) <= 1 && Math.abs(cv.t - 950) <= 1 && r.centerV.toast === '已垂直居中到纸张', JSON.stringify({ t: cv.t, sheetCenter: (cv.st + cv.sb) / 2, toast: r.centerV.toast }));
  const dt = r.dockTop.out['31'], db = r.dockBottom.out['31'], dl = r.dockLeft.out['31'], dr = r.dockRight.out['31'];
  check('顶部/底部：贴合纸张上下边（sheet y=0 / 40mm）', Math.abs(dt.st) <= 1 && Math.abs(db.sb - si.h) <= 1 && r.dockTop.toast === '已对齐纸张顶部' && r.dockBottom.toast === '已对齐纸张底部', JSON.stringify({ top: dt.st, bottom: db.sb }));
  check('左侧/右侧：贴合纸张左右边（sheet x=0 / 60mm），允许标签外负坐标/超标签', Math.abs(dl.sl) <= 1 && Math.abs(dr.sr - si.w) <= 1 && dl.l === -500 && dr.r === 5500 && r.dockLeft.toast === '已对齐纸张左侧' && r.dockRight.toast === '已对齐纸张右侧', JSON.stringify({ left: dl, right: dr }));
  check('多选整体居中到纸张中心，对象相对位置保持不变', Math.abs((r.multi.uL + r.multi.uR) / 2 - si.w / 2) <= 1 && Math.abs((r.multi.uT + r.multi.uB) / 2 - si.h / 2) <= 1 && r.multi.gapX === -500 && r.multi.gapY === -300, JSON.stringify(r.multi));
  check('居中/靠边可撤销回原位；工具栏提示说明按打印纸张定位', r.undo.l === 1000 && r.undo.t === 500 && /打印纸张中间/.test(r.titles.h) && /打印纸张中间/.test(r.titles.v) && /打印纸张顶部/.test(r.titles.top) && /打印纸张左侧/.test(r.titles.left), JSON.stringify({ undo: r.undo, titles: r.titles }));
  check('真实文件边界：纸张 50×30 但 page 右边空多 1mm 时仍按纸张 50mm 居中/靠边', r.mismatch.paper.width === 5000 && r.mismatch.sheetW === 5100 && r.mismatch.hLeft === 961 && Math.abs((r.mismatch.vTop + r.mismatch.vBottom) / 2 - 1500) <= 1 && r.mismatch.right === 5000, JSON.stringify(r.mismatch));
  check('全程无控制台错误', consoleErrors.length === 0, consoleErrors.join(' | '));
  const passed = results.filter(x => x.pass).length;
  fs.writeFileSync(path.join(OUT, 'v33-result.json'), JSON.stringify({ version: 'v3.5.2', total: results.length, passed, results }, null, 2));
  console.log('RESULT ' + passed + '/' + results.length + ' passed');
  app.exit(passed === results.length ? 0 : 1);
}).catch((e) => { console.error(e && e.stack || e); app.exit(2); });