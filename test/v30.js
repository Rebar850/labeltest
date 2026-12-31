/*
 * test/v30.js — v3.4 自动保存 / 崩溃恢复
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');
const AUTOSAVE_DIR = path.join(OUT, 'autosave-v30');
const RECOVERY_FILE = path.join(AUTOSAVE_DIR, 'recovery.json');
const results = [];
function check(name, cond, extra) {
  results.push({ name, pass: !!cond, extra: extra === undefined ? '' : String(extra) });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  → ' + extra : ''));
}
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
function fixtureXml(text) {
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
function cleanDir() { try { fs.rmSync(AUTOSAVE_DIR, { recursive: true, force: true }); } catch (_) {} }
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  cleanDir();
  const fileAuto = path.join(OUT, 'tab-auto.lsdx');
  fs.writeFileSync(fileAuto, fixtureXml('AUTO ORIGINAL'), 'utf8');

  const consoleErrors = [];
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, backgroundColor: '#eef2f7', webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') { consoleErrors.push(String(e.message || '')); console.log('CONSOLE_ERR ' + String(e.message || '')); } });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null, autosaveDir: AUTOSAVE_DIR });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise(r => setTimeout(r, 700));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const waitFor = async (expr, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 4000)) { if (await js(expr)) return true; await sleep(60); } return false; };
  const shot = async (name) => { for (let i = 0; i < 3; i++) { try { await sleep(300); fs.writeFileSync(path.join(OUT, name), (await win.webContents.capturePage()).toPNG()); return; } catch (e) { await sleep(250); } } };

  await js(`(() => { try { ['labeltest.theme','labeltest.settings','labeltest.recent','labeltest.lastDir'].forEach(k => localStorage.removeItem(k)); } catch(e) {} })()`);
  await win.webContents.reload();
  await sleep(1200);

  // 1) 修改文档 → 自动保存写入 recovery.json
  let r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    T.S.doc.addShape('rect', 500, 500, 800, 600);
    T.S.selected = [String(T.S.doc.objectEls().length ? T.S.doc.objectEls()[T.S.doc.objectEls().length - 1].getAttribute('id') : '')];
    T.commit();
    out.dirty = T.S.dirty; out.objs = T.S.doc.objects().length;
    await T.writeAutosaveNow();
    return out;
  })()`);
  const saved1 = fs.existsSync(RECOVERY_FILE) ? JSON.parse(fs.readFileSync(RECOVERY_FILE, 'utf8')) : null;
  check('修改文档后 writeAutosaveNow 写入 recovery.json（含 dirty 标签页 XML）', r.dirty === true && r.objs === 1 && saved1 && saved1.version === 1 && saved1.tabs.length === 1 && saved1.tabs[0].docName === '未命名.lsdx' && saved1.tabs[0].xml.indexOf('drawrect') >= 0, JSON.stringify({ dirty: r.dirty, objs: r.objs, exists: !!saved1, tabs: saved1 && saved1.tabs.map(t => t.docName) }));

  // 2) 模拟崩溃后重新加载：弹恢复对话框
  await win.webContents.reload();
  await sleep(500);
  const recoveredModal = await waitFor(`!document.getElementById('modalMask').classList.contains('hidden')`, 3500);
  r = await js(`(() => ({
    shown: !document.getElementById('modalMask').classList.contains('hidden'),
    title: (document.getElementById('modalTitle') || {}).textContent || '',
    body: (document.getElementById('modalBody') || {}).textContent || '',
    btns: Array.from(document.querySelectorAll('#modalFoot .btn')).map(b => b.textContent),
    tabs: window.__labeltest.tabs.length,
    active: window.__labeltest.S.docName
  }))()`);
  check('重新加载检测到未保存内容：弹出“恢复未保存的文档”对话框（恢复 / 放弃）', recoveredModal && r.shown && r.title === '恢复未保存的文档' && /未命名\.lsdx/.test(r.body) && r.btns.join('/') === '恢复/放弃' && r.tabs === 1 && r.active === '未命名.lsdx', JSON.stringify(r));
  await shot('v30-shot-recovery.png');

  // 3) 点击“恢复”：恢复文档对象与 dirty 状态
  await js(`(() => { const b = Array.from(document.querySelectorAll('#modalFoot .btn')).find(x => x.textContent === '恢复'); if (b) b.click(); })()`);
  const afterRecover = await waitFor(`window.__labeltest.S.doc.objects().length === 1`, 3000);
  await sleep(250);
  r = await js(`(() => {
    const T = window.__labeltest;
    return { tabs: T.tabs.length, active: T.S.docName, dirty: T.S.dirty, objs: T.S.doc.objects().length,
      types: T.S.doc.objectEls().map(e => e.getAttribute('type')).join(','), toast: document.getElementById('toast').textContent,
      modalHidden: document.getElementById('modalMask').classList.contains('hidden') };
  })()`);
  check('点击“恢复”后：未保存标签页与对象内容恢复，仍标记 dirty 等待用户保存', afterRecover && r.tabs === 1 && r.active === '未命名.lsdx' && r.dirty === true && r.objs === 1 && /drawrect/.test(r.types) && /已恢复 1 个未保存标签页/.test(r.toast) && r.modalHidden === true, JSON.stringify(r));
  await sleep(700);
  check('恢复后若仍未保存会重新写入自动保存，防止二次崩溃丢失', fs.existsSync(RECOVERY_FILE));

  // 4) 保存（清 dirty）后自动清空 recovery.json
  r = await js(`(async () => {
    const T = window.__labeltest;
    T.S.savedXml = T.S.doc.serialize(); T.refreshAll();
    await T.writeAutosaveNow();
    return { dirty: T.S.dirty };
  })()`);
  check('所有标签页都无未保存修改时自动清除 recovery.json', r.dirty === false && !fs.existsSync(RECOVERY_FILE), JSON.stringify({ dirty: r.dirty, fileExists: fs.existsSync(RECOVERY_FILE) }));

  // 5) 两个 dirty 标签页一起恢复
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    T.cmdNew();
    await new Promise(x => setTimeout(x, 120));
    T.S.doc.addShape('ellipse', 800, 800, 1200, 1000); T.commit();
    out.untitledDirty = T.S.dirty;
    await T.openFileByPath(${JSON.stringify(fileAuto)});
    await new Promise(x => setTimeout(x, 150));
    T.S.doc.setVarText('30', 'AUTO CHANGED AFTER EDIT'); T.commit();
    out.aDirty = T.S.dirty; out.tabs = T.tabs.map(t => ({ name: t.state.docName, dirty: t.state.dirty }));
    await T.writeAutosaveNow();
    return out;
  })()`);
  const saved2 = fs.existsSync(RECOVERY_FILE) ? JSON.parse(fs.readFileSync(RECOVERY_FILE, 'utf8')) : null;
  check('多标签页只把 dirty 的标签页写入自动保存（两个 dirty 标签）', r.untitledDirty === true && r.aDirty === true && saved2 && saved2.tabs.length === 2 && saved2.tabs.map(t => t.docName).sort().join(',') === 'tab-auto.lsdx,未命名.lsdx' && saved2.tabs.some(t => t.xml.indexOf('AUTO CHANGED AFTER EDIT') >= 0 || t.xml.indexOf(b64('AUTO CHANGED AFTER EDIT')) >= 0), JSON.stringify({ saved: saved2 && saved2.tabs.map(t => t.docName), tabs: r.tabs }));

  await win.webContents.reload();
  await sleep(500);
  const modal2 = await waitFor(`!document.getElementById('modalMask').classList.contains('hidden')`, 3500);
  r = await js(`(() => ({ body: (document.getElementById('modalBody') || {}).textContent || '' }))()`);
  check('崩溃恢复提示包含两个未保存标签页名称', modal2 && /未命名\.lsdx/.test(r.body) && /tab-auto\.lsdx/.test(r.body), JSON.stringify(r));
  await js(`(() => { const b = Array.from(document.querySelectorAll('#modalFoot .btn')).find(x => x.textContent === '恢复'); if (b) b.click(); })()`);
  await waitFor(`window.__labeltest.tabs.length === 2 && window.__labeltest.S.docName === 'tab-auto.lsdx'`, 3000);
  await sleep(250);
  r = await js(`(() => {
    const T = window.__labeltest;
    const a = T.tabs.find(t => t.state.docName === 'tab-auto.lsdx');
    const u = T.tabs.find(t => t.state.docName === '未命名.lsdx');
    return { count: T.tabs.length, names: T.tabs.map(t => t.state.docName), active: T.S.docName,
      aDirty: a && a.state.dirty, aText: a && a.state.doc.varText('30'), uDirty: u && u.state.dirty, uObjs: u && u.state.doc.objects().length, uEllipse: u && !!u.state.doc.objectEls().find(e => e.getAttribute('type') === 'drawellipse') };
  })()`);
  check('恢复两个标签页：未命名（椭圆对象）与 tab-auto（修改后文本）均为 dirty，活动页为最后修改的文件', r.count === 2 && r.names.join(',') === '未命名.lsdx,tab-auto.lsdx' && r.active === 'tab-auto.lsdx' && r.aDirty === true && r.aText === 'AUTO CHANGED AFTER EDIT' && r.uDirty === true && r.uObjs === 1 && r.uEllipse === true, JSON.stringify(r));

  // 6) 再次重载 → 放弃恢复：清除自动保存并回到单个空白标签页
  await win.webContents.reload();
  await sleep(500);
  const modal3 = await waitFor(`!document.getElementById('modalMask').classList.contains('hidden')`, 3500);
  await js(`(() => { const b = Array.from(document.querySelectorAll('#modalFoot .btn')).find(x => x.textContent === '放弃'); if (b) b.click(); })()`);
  await sleep(350);
  r = await js(`(() => { const T = window.__labeltest; return { tabs: T.tabs.length, active: T.S.docName, dirty: T.S.dirty, objs: T.S.doc.objects().length, toast: document.getElementById('toast').textContent, hidden: document.getElementById('modalMask').classList.contains('hidden') }; })()`);
  check('选择“放弃”：清除自动保存，不恢复内容，回到单个空白标签页', modal3 && !fs.existsSync(RECOVERY_FILE) && r.tabs === 1 && r.active === '未命名.lsdx' && r.dirty === false && r.objs === 0 && /已放弃/.test(r.toast) && r.hidden === true, JSON.stringify(r));

  check('全程无控制台错误', consoleErrors.length === 0, consoleErrors.join(' | '));
  cleanDir();
  const passed = results.filter(x => x.pass).length;
  fs.writeFileSync(path.join(OUT, 'v30-result.json'), JSON.stringify({ version: 'v3.4.0', total: results.length, passed, results }, null, 2));
  console.log('RESULT ' + passed + '/' + results.length + ' passed');
  app.exit(passed === results.length ? 0 : 1);
}).catch((e) => { console.error(e && e.stack || e); app.exit(2); });