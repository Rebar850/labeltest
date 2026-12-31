/* test/shot-v27.js — 截图：50% 半透明画布纸张 + 柔和主题色边框 + 纸张透明度设置 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');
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
\t\t\t<variable type="constant" id="30" name="" shareid="" stid="" data="${b64('PACKING NOTE 测试文字')}">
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
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, backgroundColor: '#eef2f7', webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 900));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await js(`(async () => {
    const T = window.__labeltest;
    try { localStorage.removeItem('labeltest.settings'); localStorage.removeItem('labeltest.theme'); localStorage.removeItem('labeltest.bgCustom'); } catch (e) {}
    T.S.settings.appearance = { background: 'carousel', opacity: 46, blur: 1, interval: 60, transition: 1.6, effect: 'zoom', paperTransparency: 50, carouselIds: ['hanabi','moon','stage','goldfish','park'] };
    T.setTheme('anime');
    T.S.doc = LabelLSDX.parse(${JSON.stringify(fixtureXml())}, '花火半透明纸张.lsdx');
    T.S.docName = '花火半透明纸张.lsdx'; T.S.path = null; T.S.selected = []; T.S.viewRotate = 0;
    T.S.savedXml = T.S.doc.serialize(); T.S.lastSnap = { xml: T.S.savedXml, sel: [] }; T.S.dirty = false;
    T.refreshAll(); T.fitView(); T.applyAppearance();
    await new Promise(r => setTimeout(r, 500));
  })()`);
  await sleep(400);
  fs.writeFileSync(path.join(OUT, 'v27-shot-anime-paper50.png'), (await win.webContents.capturePage()).toPNG());
  await js(`(async () => {
    const T = window.__labeltest;
    T.openAppearanceDialog();
    await new Promise(r => setTimeout(r, 300));
    const mb = document.getElementById('modalBody'); if (mb) mb.scrollTop = mb.scrollHeight;
    await new Promise(r => setTimeout(r, 300));
  })()`);
  await sleep(300);
  fs.writeFileSync(path.join(OUT, 'v27-shot-paper-setting.png'), (await win.webContents.capturePage()).toPNG());
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });