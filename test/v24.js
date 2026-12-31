/*
 * test/v24.js — 属性对话框“内容输入框加大、备注框缩小”布局测试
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
function fixtureXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<labelshopdocument version="1.5" tag="Basic" build="2506" date="2026-08-01 14:23:27" sign="aad471caf771b01cf3f3452c16b8b5cf" docid="79b6bed0-e772-4fbb-9c0d-b325ba175682" fnc="0">
\t<labelform version="1.1">
\t\t<paper name="100mm×100mm" code="604022" brand="1" cate="21" syslabel="1" otype="0" ltype="0" type="0" maxid="34">
\t\t\t<paper size="256" atuoset="0" width="10200" height="10000" orientation="1" color="255,255,255" leftoffect="0" topoffect="0"/>
\t\t\t<printer ver="2.0" name="Gprinter GP-1324D" dev="Gprinter GP-1324D" dpix="203" dpiy="203" lang="0" set="0" total="1" repeat="1" copy="1" startrecord="1" startlabel="1" npdbr="0" amount="1" dmtype="7" script="" jscript=""/>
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
\t\t\t\t\t<font facename="Verdana" style="0" charset="0" height="900" width="10000" italic="0" steikeout="0" underline="0" family="34" color="0,0,0" bkcolor="255,255,255"/>
\t\t\t\t\t<tfri en="false"/>
\t\t\t\t</drawobj>
\t\t\t</labelobjects>
\t\t\t<objvarlink link=":31,30"/>
\t\t</labellayer>
\t\t<variables>
\t\t\t<variable type="constant" id="30" name="" shareid="" stid="" data="${b64('Tanque De Dirección Hidráulica Para Jetta Golf A3 1993-1999')}">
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
  const consoleErrors = [];
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, backgroundColor: '#eef2f7', webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false } });
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') consoleErrors.push(String(e.message || '')); });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 900));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => { for (let i = 0; i < 3; i++) { try { await sleep(300); fs.writeFileSync(path.join(OUT, name), (await win.webContents.capturePage()).toPNG()); return; } catch (e) { await sleep(300); } } };

  let r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    T.S.doc = LabelLSDX.parse(${JSON.stringify(fixtureXml())}, 'label.lsdx');
    T.S.docName = 'label.lsdx'; T.S.path = null; T.S.selected = ['31']; T.S.viewRotate = 0;
    T.S.savedXml = T.S.doc.serialize(); T.S.lastSnap = { xml: T.S.savedXml, sel: ['31'] }; T.S.dirty = false;
    T.refreshAll(); T.fitView(); T.openPropsDialog();
    await new Promise(r => setTimeout(r, 100));
    const inp = document.getElementById('pVar'), memo = document.getElementById('pMemo');
    const ri = inp.getBoundingClientRect(), rm = memo.getBoundingClientRect();
    const box = document.getElementById('modalBox').getBoundingClientRect();
    out.inputH = Math.round(ri.height); out.memoH = Math.round(rm.height); out.modalW = Math.round(box.width);
    out.focused = document.activeElement === inp;
    out.noScroll = inp.scrollHeight <= inp.clientHeight + 1;
    out.value = inp.value;
    return out;
  })()`);
  check('文字内容输入框加大（≥120px 高）', r.inputH >= 120, r.inputH);
  check('备注框缩小（≤36px 高）', r.memoH <= 36, r.memoH);
  check('对话框加宽（≥600px）以容纳更多字符', r.modalW >= 600, r.modalW);
  check('长文本无需滚动即可完整显示', r.noScroll && r.value.indexOf('Tanque De Dirección') === 0, JSON.stringify({ noScroll: r.noScroll, len: r.value.length }));
  check('内容框仍自动聚焦', r.focused, r.focused);
  await shot('v24-shot-text-dialog.png');
  check('页面无 console 报错', consoleErrors.length === 0, consoleErrors.join(' | '));
  const passed = results.filter((x) => x.pass).length;
  console.log('\n==== ' + passed + '/' + results.length + ' 通过 ====');
  fs.writeFileSync(path.join(OUT, 'v24-result.json'), JSON.stringify(results, null, 2));
  app.exit(passed === results.length ? 0 : 1);
});