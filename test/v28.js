/*
 * test/v28.js — v3.3 拖拽标签文件到窗口直接打开
 * 1) dragenter/dragover 显示遮罩并阻止默认行为；dragleave 隐藏；非文件拖拽不触发
 * 2) 拖入 .lsdx / .xml 直接打开（文档名、路径、内容、dirty 状态）
 * 3) 多文件只打开第一个并提示；非标签文件（.txt）拒绝并提示
 * 4) 当前文档有未保存修改时：拖入先弹确认框；取消/关闭 X 不覆盖；不保存则打开新文件
 * 5) 确认框点右上角关闭按“取消”处理，不再悬挂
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
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const fileA = path.join(OUT, 'drop-a.lsdx');
  const fileB = path.join(OUT, 'drop-b.xml');
  const fileC = path.join(OUT, 'drop-c.lsdx');
  const fileTxt = path.join(OUT, 'drop-note.txt');
  const fileD = path.join(OUT, 'drop-d.lsdx');
  const fileE = path.join(OUT, 'drop-e.xml');
  fs.writeFileSync(fileA, fixtureXml('DROP A 拖拽标签 A'), 'utf8');
  fs.writeFileSync(fileB, fixtureXml('DROP B XML 拖拽标签 B'), 'utf8');
  fs.writeFileSync(fileC, fixtureXml('DROP C 拖拽标签 C'), 'utf8');
  fs.writeFileSync(fileTxt, 'not a label template', 'utf8');
  fs.writeFileSync(fileD, fixtureXml('DROP D 拖拽标签 D'), 'utf8');
  fs.writeFileSync(fileE, fixtureXml('DROP E 真实拖放 E'), 'utf8');

  const consoleErrors = [];
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, backgroundColor: '#eef2f7', webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.on('console-message', (e) => {
    if (e && e.level === 'error') { consoleErrors.push(String(e.message || '')); console.log('CONSOLE_ERR ' + String(e.message || '')); }
  });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 900));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => { for (let i = 0; i < 3; i++) { try { await sleep(300); fs.writeFileSync(path.join(OUT, name), (await win.webContents.capturePage()).toPNG()); return; } catch (e) { await sleep(250); } } };

  // 干净设置 + 二次元主题，方便截图
  await js(`(() => { try { localStorage.removeItem('labeltest.theme'); localStorage.removeItem('labeltest.settings'); } catch(e) {} })()`);
  await win.webContents.reload();
  await sleep(1200);
  await js(`(() => { const T = window.__labeltest; T.setTheme('anime'); T.S.settings.appearance.interval = 120; T.applyAppearance(); })()`);
  await sleep(500);

  // 1) 拖拽遮罩：非文件拖拽不显示；文件拖入显示；dragleave 隐藏
  let r = await js(`(async () => {
    const ov = document.getElementById('dropOverlay'), out = {};
    const fire = (type, types, files) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'dataTransfer', { value: { types: types || [], files: files || [], dropEffect: '' } });
      window.dispatchEvent(ev);
      return ev;
    };
    out.exists = !!ov;
    out.title = (ov.querySelector('.drop-title') || {}).textContent || '';
    out.sub = (ov.querySelector('.drop-sub') || {}).textContent || '';
    out.initialShow = ov.classList.contains('show');
    fire('dragenter', ['text/plain'], []);
    out.textDragShow = ov.classList.contains('show');
    const e1 = fire('dragenter', ['Files'], []);
    out.enterShow = ov.classList.contains('show');
    out.enterPrevented = e1.defaultPrevented;
    out.enterHiddenAttr = ov.getAttribute('aria-hidden');
    const e2 = fire('dragover', ['Files'], []);
    out.overPrevented = e2.defaultPrevented;
    out.overEffect = e2.dataTransfer.dropEffect;
    out.overShow = ov.classList.contains('show');
    fire('dragleave', ['Files'], []);
    out.leaveHide = !ov.classList.contains('show');
    return out;
  })()`);
  check('存在拖拽提示层，文案说明支持 .lsdx / .xml', r.exists && /松开/.test(r.title) && /\.lsdx/.test(r.sub) && /\.xml/.test(r.sub), JSON.stringify({ title: r.title, sub: r.sub }));
  check('普通文字拖拽不触发；拖入文件时遮罩显示并阻止浏览器默认打开', r.initialShow === false && r.textDragShow === false && r.enterShow === true && r.enterPrevented === true && r.enterHiddenAttr === 'false', JSON.stringify({ text: r.textDragShow, enter: r.enterShow, prevented: r.enterPrevented }));
  check('dragover 设置 copy 效果并保持遮罩；dragleave 后遮罩隐藏', r.overPrevented === true && r.overEffect === 'copy' && r.overShow === true && r.leaveHide === true, JSON.stringify({ eff: r.overEffect, overShow: r.overShow, leaveHide: r.leaveHide }));

  // 截图：拖拽遮罩
  await js(`(() => { const ev = new Event('dragenter', { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [], dropEffect: '' } }); window.dispatchEvent(ev); })()`);
  await sleep(500);
  await shot('v28-shot-drop-overlay.png');
  await js(`(() => { const ev = new Event('dragleave', { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [], dropEffect: '' } }); window.dispatchEvent(ev); })()`);
  await sleep(350);

  // 2) 拖入 .lsdx 直接打开
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const fire = (type, files) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: files || [], dropEffect: '' } });
      window.dispatchEvent(ev);
      return ev;
    };
    const sample = [{ path: ${JSON.stringify(fileA)} }];
    const e = fire('drop', sample);
    out.dropPrevented = e.defaultPrevented;
    out.immediateOverlay = document.getElementById('dropOverlay').classList.contains('show');
    for (let i = 0; i < 40 && T.S.docName !== 'drop-a.lsdx'; i++) await new Promise(x => setTimeout(x, 50));
    out.docName = T.S.docName; out.path = T.S.path; out.dirty = T.S.dirty;
    out.title = document.title;
    out.hasText = T.S.doc.varText('30') === 'DROP A 拖拽标签 A';
    out.vars = T.S.doc.varEls().length;
    out.toast = document.getElementById('toast').textContent;
    out.overlayAfter = document.getElementById('dropOverlay').classList.contains('show');
    return out;
  })()`);
  check('拖入 .lsdx：阻止默认、隐藏遮罩并直接打开，文档名与路径正确', r.dropPrevented === true && r.immediateOverlay === false && r.docName === 'drop-a.lsdx' && r.path === fileA && r.dirty === false && r.overlayAfter === false, JSON.stringify({ name: r.docName, path: r.path, dirty: r.dirty }));
  check('拖入打开后内容正确解析（文字变量完整进入文档）', r.hasText === true && r.vars === 1 && r.toast === '已打开：drop-a.lsdx', JSON.stringify({ hasText: r.hasText, vars: r.vars, toast: r.toast }));
  await sleep(400);
  await shot('v28-shot-opened.png');

  // 3) 拖入 .xml 也能打开
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const ev = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [{ path: ${JSON.stringify(fileB)} }], dropEffect: '' } });
    window.dispatchEvent(ev);
    for (let i = 0; i < 40 && T.S.docName !== 'drop-b.xml'; i++) await new Promise(x => setTimeout(x, 50));
    out.docName = T.S.docName; out.path = T.S.path; out.dirty = T.S.dirty;
    out.hasText = T.S.doc.varText('30') === 'DROP B XML 拖拽标签 B';
    return out;
  })()`);
  check('拖入 .xml 同样直接打开并正确解析', r.docName === 'drop-b.xml' && r.path === fileB && r.dirty === false && r.hasText === true, JSON.stringify(r));

  // 4) 多文件全部打开为标签页，已有文件复用标签页不重复打开
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const before = T.tabs.length;
    const ev = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [{ path: ${JSON.stringify(fileC)} }, { path: ${JSON.stringify(fileA)} }], dropEffect: '' } });
    window.dispatchEvent(ev);
    for (let i = 0; i < 50 && T.S.docName !== 'drop-a.lsdx'; i++) await new Promise(x => setTimeout(x, 50));
    await new Promise(x => setTimeout(x, 60));
    out.before = before; out.after = T.tabs.length;
    out.names = T.tabs.map(t => t.state.docName);
    out.docName = T.S.docName; out.path = T.S.path;
    out.toast = document.getElementById('toast').textContent;
    return out;
  })()`);
  check('一次拖入多个文件：新文件都开成标签页，已打开的文件切回原标签页不重复', r.before === 2 && r.after === 3 && r.names.join(',') === 'drop-a.lsdx,drop-b.xml,drop-c.lsdx' && r.docName === 'drop-a.lsdx' && r.path === fileA && r.toast === '已打开 2 个文件到标签页', JSON.stringify(r));

  // 5) 非标签文件拒绝，当前文档不变
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const before = T.S.docName;
    const ev = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [{ path: ${JSON.stringify(fileTxt)} }], dropEffect: '' } });
    window.dispatchEvent(ev);
    await new Promise(x => setTimeout(x, 200));
    out.before = before; out.after = T.S.docName;
    out.toast = document.getElementById('toast').textContent;
    out.toastErr = document.getElementById('toast').classList.contains('err');
    out.overlay = document.getElementById('dropOverlay').classList.contains('show');
    return out;
  })()`);
  const r5 = await js(`({ name: window.__labeltest.S.docName })`);
  check('拖入 .txt 非标签文件：拒绝打开、当前文档不变并给出错误提示', r.before === r.after && r.after === 'drop-a.lsdx' && /仅支持拖动 \.lsdx \/ \.xml/.test(r.toast) && r.toastErr === true && r.overlay === false, JSON.stringify({ ...r, after2: r5.name }));

  // 6) 多标签页：当前文档有未保存修改时拖入新文件不覆盖旧标签页，旧标签页保持 dirty；关闭标签页会先确认
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    T.S.doc.setVarText('30', 'CHANGED BEFORE DROP');
    T.refreshAll();
    out.dirtyBefore = T.S.dirty;
    const dropFile = (fp) => {
      const ev = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [{ path: fp }], dropEffect: '' } });
      window.dispatchEvent(ev);
    };
    dropFile(${JSON.stringify(fileD)});
    for (let i = 0; i < 50 && T.S.docName !== 'drop-d.lsdx'; i++) await new Promise(x => setTimeout(x, 50));
    await new Promise(x => setTimeout(x, 80));
    out.modalAfterDrop = !document.getElementById('modalMask').classList.contains('hidden');
    out.nameAfterDropD = T.S.docName; out.pathAfterDropD = T.S.path; out.dirtyAfterDropD = T.S.dirty;
    out.tabsAfterDrop = T.tabs.length;
    const aTab = T.tabs.find(t => t.state.docName === 'drop-a.lsdx');
    out.aStillDirty = !!(aTab && aTab.state.dirty);
    out.aText = aTab ? aTab.state.doc.varText('30') : '';
    // 切回 A 并关闭：应弹确认框
    T.activateTab(aTab.id);
    await new Promise(x => setTimeout(x, 120));
    out.activeA = T.S.docName;
    const waitModal = async () => { for (let i = 0; i < 40 && document.getElementById('modalMask').classList.contains('hidden'); i++) await new Promise(x => setTimeout(x, 30)); };
    const waitClosed = async () => { for (let i = 0; i < 40 && !document.getElementById('modalMask').classList.contains('hidden'); i++) await new Promise(x => setTimeout(x, 30)); };
    // 6.1 取消按钮
    T.cmdClose(); await waitModal();
    out.modalShown = !document.getElementById('modalMask').classList.contains('hidden');
    out.modalTitle = document.getElementById('modalTitle').textContent;
    const btns = Array.from(document.querySelectorAll('#modalFoot .btn'));
    out.btnLabels = btns.map(b => b.textContent);
    if (btns[2]) btns[2].click(); await waitClosed(); await new Promise(x => setTimeout(x, 120));
    out.nameAfterCancel = T.S.docName; out.countAfterCancel = T.tabs.length; out.dirtyAfterCancel = T.S.dirty;
    // 6.2 右上角 X 关闭（等同取消）
    T.cmdClose(); await waitModal();
    document.getElementById('modalClose').click(); await waitClosed(); await new Promise(x => setTimeout(x, 120));
    out.nameAfterX = T.S.docName; out.countAfterX = T.tabs.length; out.dirtyAfterX = T.S.dirty;
    // 6.3 不保存 -> 关闭 A 标签页，相邻标签页成为活动页
    T.cmdClose(); await waitModal();
    const btns3 = Array.from(document.querySelectorAll('#modalFoot .btn'));
    if (btns3[1]) btns3[1].click();
    await waitClosed();
    for (let i = 0; i < 40 && T.tabs.length >= 4; i++) await new Promise(x => setTimeout(x, 50));
    out.tabsAfterClose = T.tabs.length;
    out.namesAfterClose = T.tabs.map(t => t.state.docName);
    out.activeAfterClose = T.S.docName;
    out.dirtyAfterClose = T.S.dirty;
    return out;
  })()`);
  check('拖入新文件不覆盖已修改标签页：新文件开新标签，旧标签保持 dirty 与修改内容', r.dirtyBefore === true && r.modalAfterDrop === false && r.nameAfterDropD === 'drop-d.lsdx' && r.pathAfterDropD === fileD && r.dirtyAfterDropD === false && r.tabsAfterDrop === 4 && r.aStillDirty === true && r.aText === 'CHANGED BEFORE DROP', JSON.stringify({ dirtyBefore: r.dirtyBefore, modal: r.modalAfterDrop, name: r.nameAfterDropD, tabs: r.tabsAfterDrop, aDirty: r.aStillDirty, aText: r.aText }));
  check('关闭已修改标签页先弹“未保存的修改”确认框（保存/不保存/取消）', r.activeA === 'drop-a.lsdx' && r.modalShown === true && r.modalTitle === '未保存的修改' && Array.isArray(r.btnLabels) && r.btnLabels.join('/') === '保存/不保存/取消', JSON.stringify({ activeA: r.activeA, title: r.modalTitle, btns: r.btnLabels }));
  check('确认框点“取消”不关闭标签页，dirty 保持', r.nameAfterCancel === 'drop-a.lsdx' && r.countAfterCancel === 4 && r.dirtyAfterCancel === true, JSON.stringify({ name: r.nameAfterCancel, count: r.countAfterCancel, dirty: r.dirtyAfterCancel }));
  check('确认框点右上角 X 按取消处理（不关闭标签页、不悬挂 Promise）', r.nameAfterX === 'drop-a.lsdx' && r.countAfterX === 4 && r.dirtyAfterX === true, JSON.stringify({ name: r.nameAfterX, count: r.countAfterX, dirty: r.dirtyAfterX }));
  check('确认框点“不保存”关闭该标签页并切到相邻标签页', r.tabsAfterClose === 3 && r.namesAfterClose.join(',') === 'drop-b.xml,drop-c.lsdx,drop-d.lsdx' && r.activeAfterClose === 'drop-b.xml' && r.dirtyAfterClose === false, JSON.stringify({ count: r.tabsAfterClose, names: r.namesAfterClose, active: r.activeAfterClose }));

  // 7) 无本地路径（例如从网页拖图）给出明确提示，不崩溃
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const before = T.S.docName;
    const res = await T.handleDropFiles([{ name: 'remote.png' }]);
    out.res = res; out.before = before; out.after = T.S.docName;
    out.toast = document.getElementById('toast').textContent;
    return out;
  })()`);
  check('拖入没有本地路径的对象：提示未识别到本地文件，文档不变', r.res === false && r.before === r.after && /未识别到本地文件/.test(r.toast), JSON.stringify({ res: r.res, toast: r.toast }));

  // 8) 端到端真实文件拖放（Chromium 真实 File 对象 + webUtils.getPathForFile）
  win.webContents.debugger.attach('1.3');
  const dragData = { items: [], files: [fileE], dragOperationsMask: 1 };
  await win.webContents.debugger.sendCommand('Input.dispatchDragEvent', { type: 'dragEnter', x: 700, y: 450, data: dragData });
  await win.webContents.debugger.sendCommand('Input.dispatchDragEvent', { type: 'dragOver', x: 700, y: 450, data: dragData });
  await sleep(250);
  const mid = await js(`({ show: document.getElementById('dropOverlay').classList.contains('show') })`);
  await win.webContents.debugger.sendCommand('Input.dispatchDragEvent', { type: 'drop', x: 700, y: 450, data: dragData });
  await sleep(800);
  const realRes = await js(`({ name: window.__labeltest.S.docName, path: window.__labeltest.S.path, show: document.getElementById('dropOverlay').classList.contains('show'), toast: document.getElementById('toast').textContent })`);
  win.webContents.debugger.detach();
  check('端到端真实文件拖入（Chromium File 对象 + webUtils）：遮罩显示、取到本地路径并直接打开 .xml', mid.show === true && realRes.name === 'drop-e.xml' && realRes.path === fileE && realRes.show === false && realRes.toast === '已打开：drop-e.xml', JSON.stringify({ mid, realRes }));

  check('全程无控制台错误', consoleErrors.length === 0, consoleErrors.join(' | '));

  const passed = results.filter(x => x.pass).length;
  fs.writeFileSync(path.join(OUT, 'v28-result.json'), JSON.stringify({ version: 'v3.4.0', total: results.length, passed, results }, null, 2));
  console.log('RESULT ' + passed + '/' + results.length + ' passed');
  app.exit(passed === results.length ? 0 : 1);
}).catch((e) => { console.error(e && e.stack || e); app.exit(2); });