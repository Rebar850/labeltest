/*
 * test/v29.js — v3.4 多标签页 / 最近文件 / 记住目录 / 画布拖入图片 / 渲染缓存 / 默认外观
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
  const fileA = path.join(OUT, 'tab-a.lsdx');
  const fileB = path.join(OUT, 'tab-b.lsdx');
  const fileC = path.join(OUT, 'tab-c.xml');
  fs.writeFileSync(fileA, fixtureXml('TAB A 标签一'), 'utf8');
  fs.writeFileSync(fileB, fixtureXml('TAB B 标签二'), 'utf8');
  fs.writeFileSync(fileC, fixtureXml('TAB C XML 标签三'), 'utf8');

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
  const waitFor = async (expr, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 3000)) { if (await js(expr)) return true; await sleep(50); } return false; };

  // 干净设置，验证新的默认值 = 用户的截图设置
  await js(`(() => { try { ['labeltest.theme','labeltest.settings','labeltest.recent','labeltest.lastDir'].forEach(k => localStorage.removeItem(k)); } catch(e) {} })()`);
  await win.webContents.reload();
  await sleep(1200);

  let r = await js(`(() => {
    const T = window.__labeltest, ap = T.S.settings.appearance;
    return {
      theme: T.S.theme, bodyTheme: document.body.dataset.theme,
      interval: ap.interval, transition: ap.transition, effect: ap.effect, opacity: ap.opacity, blur: ap.blur, paper: ap.paperTransparency,
      ids: (ap.carouselIds || []).join(','),
      tabBar: !!document.getElementById('tabBar'), tabCount: T.tabs.length, tabItems: document.querySelectorAll('.tab-item').length,
      tabNames: Array.from(document.querySelectorAll('.tab-item .tab-name')).map(x => x.textContent),
      activeName: (document.querySelector('.tab-item.active .tab-name') || {}).textContent || '',
      tabAdd: !!document.getElementById('tabAdd'), recentBtn: !!document.getElementById('btnRecent'), recentMenu: !!document.getElementById('recentMenu')
    };
  })()`);
  check('新默认外观 = 用户设置：二次元花火 / 5 张轮播 / 45s / 1.6s / 46% / 1px / 纸张透明 50%', r.theme === 'anime' && r.bodyTheme === 'anime' && r.interval === 45 && r.transition === 1.6 && r.effect === 'zoom' && r.opacity === 46 && r.blur === 1 && r.paper === 50 && r.ids === 'hanabi,moon,stage,goldfish,park', JSON.stringify(r));
  check('标签栏 / 新建标签按钮 / 最近文件按钮与菜单存在，初始 1 个空白标签', r.tabBar && r.tabAdd && r.recentBtn && r.recentMenu && r.tabCount === 1 && r.tabItems === 1 && r.tabNames.join(',') === '未命名.lsdx' && r.activeName === '未命名.lsdx', JSON.stringify({ c: r.tabCount, names: r.tabNames }));

  // 新建标签页
  r = await js(`(() => { document.getElementById('tabAdd').click(); const T = window.__labeltest; return { count: T.tabs.length, names: T.tabs.map(t => t.state.docName), active: T.S.docName, items: document.querySelectorAll('.tab-item').length }; })()`);
  check('点击标签栏 ＋ 新建空白标签页', r.count === 2 && r.names.join(',') === '未命名.lsdx,未命名.lsdx' && r.active === '未命名.lsdx' && r.items === 2, JSON.stringify(r));

  // 拖入 3 个文件：当前空白标签页被首个文件复用，其余各开新标签页
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const drop = (fp) => { const ev = new Event('drop', { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [{ path: fp }], dropEffect: '' } }); window.dispatchEvent(ev); };
    drop(${JSON.stringify(fileA)});
    for (let i = 0; i < 50 && T.S.path !== ${JSON.stringify(fileA)}; i++) await new Promise(x => setTimeout(x, 50));
    drop(${JSON.stringify(fileB)});
    for (let i = 0; i < 50 && T.S.path !== ${JSON.stringify(fileB)}; i++) await new Promise(x => setTimeout(x, 50));
    drop(${JSON.stringify(fileC)});
    for (let i = 0; i < 50 && T.S.path !== ${JSON.stringify(fileC)}; i++) await new Promise(x => setTimeout(x, 50));
    await new Promise(x => setTimeout(x, 150));
    out.count = T.tabs.length;
    out.names = T.tabs.map(t => t.state.docName);
    out.active = T.S.docName;
    out.items = Array.from(document.querySelectorAll('.tab-item .tab-name')).map(x => x.textContent);
    out.activeIdx = Array.from(document.querySelectorAll('.tab-item')).findIndex(x => x.classList.contains('active'));
    return out;
  })()`);
  check('拖入多个标签文件全部打开为标签页（首个替换空白页），当前激活最后一个', r.count === 4 && r.names.join(',') === '未命名.lsdx,tab-a.lsdx,tab-b.lsdx,tab-c.xml' && r.active === 'tab-c.xml' && r.items.length === 4 && r.activeIdx === 3, JSON.stringify(r));

  // 截图：多标签页
  await shot('v29-shot-tabs.png');

  // 每个标签页状态独立：修改 A 的变量、缩放，切换后不串
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const aTab = T.tabs.find(t => t.state.docName === 'tab-a.lsdx');
    const bTab = T.tabs.find(t => t.state.docName === 'tab-b.lsdx');
    T.activateTab(aTab.id); await new Promise(x => setTimeout(x, 120));
    out.activeA = T.S.docName;
    T.S.doc.setVarText('30', 'TAB A CHANGED'); T.commit();
    T.setZoom(80);
    out.aDirty = T.S.dirty; out.aZoom = T.S.zoomPct; out.aUndo = T.hist.undo.length;
    out.aMarker = (document.querySelector('.tab-item.active .tab-dirty') || {}).textContent || '';
    T.activateTab(bTab.id); await new Promise(x => setTimeout(x, 150));
    out.activeB = T.S.docName; out.bDirty = T.S.dirty; out.bZoom = T.S.zoomPct; out.bUndo = T.hist.undo.length;
    out.bText = T.S.doc.varText('30');
    T.activateTab(aTab.id); await new Promise(x => setTimeout(x, 150));
    out.backA = T.S.docName; out.backDirty = T.S.dirty; out.backZoom = T.S.zoomPct; out.backUndo = T.hist.undo.length; out.backText = T.S.doc.varText('30');
    out.bDirtyStored = bTab.state.dirty;
    return out;
  })()`);
  check('多标签页独立状态：A 修改后 dirty / 内容 / 撤销栈 / 缩放独立，切到 B 不受影响，切回 A 完整恢复', r.activeA === 'tab-a.lsdx' && r.aDirty === true && r.aZoom === 80 && r.aUndo >= 1 && r.aMarker === '●' && r.activeB === 'tab-b.lsdx' && r.bDirty === false && r.bUndo === 0 && r.bZoom !== r.aZoom && r.bText === 'TAB B 标签二' && r.backA === 'tab-a.lsdx' && r.backDirty === true && r.backZoom === 80 && r.backUndo === r.aUndo && r.backText === 'TAB A CHANGED' && r.bDirtyStored === false, JSON.stringify(r));

  // 快捷键 Ctrl+Tab / Ctrl+Shift+Tab
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const before = T.S.docName;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', ctrlKey: true, bubbles: true, cancelable: true }));
    await new Promise(x => setTimeout(x, 100));
    out.next = T.S.docName;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    await new Promise(x => setTimeout(x, 100));
    out.back = T.S.docName;
    out.changed = out.next !== before;
    out.restored = out.back === before;
    return out;
  })()`);
  check('Ctrl+Tab / Ctrl+Shift+Tab 在标签页之间循环切换', r.changed === true && r.restored === true, JSON.stringify(r));

  // 重复打开已有文件：切回原标签页，不重复开标签
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const before = T.tabs.length;
    T.activateTab(T.tabs.find(t => t.state.docName === 'tab-c.xml').id);
    await new Promise(x => setTimeout(x, 80));
    const res = await T.openFileByPath(${JSON.stringify(fileA)});
    out.before = before; out.after = T.tabs.length; out.active = T.S.docName; out.existing = !!(res && res.existing); out.toast = document.getElementById('toast').textContent;
    return out;
  })()`);
  check('重复打开已打开的文件：切回已有标签页并提示，不重复开标签', r.before === 4 && r.after === 4 && r.active === 'tab-a.lsdx' && r.existing === true && r.toast === '已切换到已打开的文件：tab-a.lsdx', JSON.stringify(r));

  // 最近文件 + 记住目录
  r = await js(`(() => {
    const T = window.__labeltest;
    const list = T.loadRecent();
    document.getElementById('btnRecent').click();
    const menu = document.getElementById('recentMenu');
    const items = Array.from(menu.querySelectorAll('.recent-item .recent-name')).map(x => x.textContent);
    return { names: list.map(x => x.name), lastDir: T.lastDir(), hidden: menu.classList.contains('hidden'), items, storedDir: localStorage.getItem('labeltest.lastDir') };
  })()`);
  check('最近打开列表记录打开过的文件（最新在前、去重），记住上次文件夹并写入本机', r.names.join(',') === 'tab-a.lsdx,tab-c.xml,tab-b.lsdx' && r.lastDir === OUT && r.storedDir === OUT && r.hidden === false && r.items.join(',') === 'tab-a.lsdx,tab-c.xml,tab-b.lsdx', JSON.stringify(r));
  await shot('v29-shot-recent.png');

  // 点击最近菜单项：tab-b 已被关闭？还没关；这里先关掉 tab-b 再点击最近项重新打开
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const bTab = T.tabs.find(t => t.state.docName === 'tab-b.lsdx');
    T.activateTab(bTab.id); await new Promise(x => setTimeout(x, 80));
    await T.cmdClose();
    await new Promise(x => setTimeout(x, 120));
    out.afterClose = { count: T.tabs.length, names: T.tabs.map(t => t.state.docName) };
    document.getElementById('btnRecent').click();
    await new Promise(x => setTimeout(x, 50));
    const target = Array.from(document.querySelectorAll('#recentMenu .recent-item')).find(b => (b.querySelector('.recent-name') || {}).textContent === 'tab-b.lsdx');
    out.hasItem = !!target;
    if (target) target.click();
    for (let i = 0; i < 50 && T.S.docName !== 'tab-b.lsdx'; i++) await new Promise(x => setTimeout(x, 50));
    out.afterOpen = { count: T.tabs.length, active: T.S.docName, path: T.S.path };
    // 清除最近记录
    document.getElementById('btnRecent').click();
    await new Promise(x => setTimeout(x, 50));
    const clr = document.querySelector('#recentMenu .recent-clear');
    if (clr) clr.click();
    out.recentAfterClear = T.loadRecent().length;
    out.menuText = document.getElementById('recentMenu').textContent;
    return out;
  })()`);
  check('关闭标签页后可从“最近”菜单重新打开；清除最近记录生效', r.afterClose.count === 3 && r.afterClose.names.indexOf('tab-b.lsdx') < 0 && r.hasItem === true && r.afterOpen.count === 4 && r.afterOpen.active === 'tab-b.lsdx' && r.afterOpen.path === fileB && r.recentAfterClear === 0 && /暂无最近打开/.test(r.menuText), JSON.stringify(r));

  // 关闭所有标签页 → 最后一个关闭后回到空白标签页
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    let guard = 0;
    while (T.tabs.length > 1 && guard++ < 10) {
      const dirty = T.S.dirty;
      if (dirty) {
        T.S.savedXml = T.S.doc.serialize(); T.refreshAll();
      }
      await T.cmdClose();
      await new Promise(x => setTimeout(x, 120));
    }
    out.beforeLast = { count: T.tabs.length, active: T.S.docName };
    await T.cmdClose();
    await new Promise(x => setTimeout(x, 150));
    out.afterLast = { count: T.tabs.length, active: T.S.docName, dirty: T.S.dirty, objs: T.S.doc.objects().length, items: document.querySelectorAll('.tab-item').length };
    return out;
  })()`);
  check('逐个关闭标签页；最后一个关闭后重置为空白标签页（仍保留 1 个标签）', r.afterLast.count === 1 && r.afterLast.active === '未命名.lsdx' && r.afterLast.dirty === false && r.afterLast.objs === 0 && r.afterLast.items === 1, JSON.stringify(r));

  // 画布拖入图片
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const b64png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const bytes = Uint8Array.from(atob(b64png), c => c.charCodeAt(0));
    const file = new File([bytes], 'red.png', { type: 'image/png' });
    const cv = document.getElementById('cv'), rect = cv.getBoundingClientRect();
    const fire = (type, x, y, files) => {
      const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
      Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files, dropEffect: '' } });
      window.dispatchEvent(ev); return ev;
    };
    const before = T.S.doc.objects().length;
    fire('drop', rect.left + rect.width / 2, rect.top + rect.height / 2, [file]);
    for (let i = 0; i < 60 && T.S.doc.objects().length === before; i++) await new Promise(x => setTimeout(x, 50));
    await new Promise(x => setTimeout(x, 150));
    const els = T.S.doc.objectEls();
    const pic = els.find(e => e.getAttribute('type') === 'drawpicture');
    out.before = before; out.after = els.length; out.hasPic = !!pic;
    if (pic) {
      const img = Array.from(pic.getElementsByTagName('image'))[0];
      out.dataUrl = img ? String(img.getAttribute('data') || '').slice(0, 22) : '';
      out.left = Number(pic.getAttribute('left')); out.top = Number(pic.getAttribute('top'));
      out.right = Number(pic.getAttribute('right')); out.bottom = Number(pic.getAttribute('bottom'));
      out.sel = T.S.selected.join(',');
    }
    out.dirty = T.S.dirty; out.toast = document.getElementById('toast').textContent;
    out.overlay = document.getElementById('dropOverlay').classList.contains('show');
    // 撤销插入
    T.handleCommand('edit.undo'); await new Promise(x => setTimeout(x, 100));
    out.afterUndo = T.S.doc.objects().length;
    // 画布外拖图片：不插入并提示
    const before2 = T.S.doc.objects().length;
    fire('drop', 8, 8, [file]);
    await new Promise(x => setTimeout(x, 200));
    out.outsideCount = T.S.doc.objects().length;
    out.outsideToast = document.getElementById('toast').textContent;
    out.outsideErr = document.getElementById('toast').classList.contains('err');
    return out;
  })()`);
  check('图片拖入画布内：直接插入 drawpicture 对象（data URL 写入、选中、可撤销）', r.before === 0 && r.after === 1 && r.hasPic === true && r.dataUrl === 'data:image/png;base64,' && r.right > r.left && r.bottom > r.top && r.sel !== '' && r.dirty === true && r.toast === '已插入图片对象' && r.overlay === false && r.afterUndo === 0, JSON.stringify(r));
  check('图片拖到画布外：不插入，提示拖到画布内', r.outsideCount === 0 && /把图片拖到画布内/.test(r.outsideToast) && r.outsideErr === true, JSON.stringify({ count: r.outsideCount, toast: r.outsideToast }));

  // 渲染缓存 / rAF 合并
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    T.render(); // 预热
    await new Promise(x => setTimeout(x, 60));
    const s0 = T.getRenderStats();
    T.render(); const s1 = T.getRenderStats();
    T.refreshAll(); const s2 = T.getRenderStats();
    T.scheduleRender(); T.scheduleRender(); T.scheduleRender();
    const s3 = T.getRenderStats();
    await new Promise(x => setTimeout(x, 80));
    const s4 = T.getRenderStats();
    out.d1full = s1.full - s0.full; out.d1cache = s1.cache - s0.cache;
    out.d2full = s2.full - s1.full; out.d2cache = s2.cache - s1.cache;
    out.schedDelta = s3.scheduled - s2.scheduled;
    out.afterDfull = s4.full - s2.full; out.afterDcache = s4.cache - s2.cache;
    return out;
  })()`);
  check('离屏渲染缓存：无变更时直接复用，不重绘整张拼版', r.d1full === 0 && r.d1cache === 1 && r.d2full === 0 && r.d2cache === 1, JSON.stringify(r));
  check('scheduleRender 使用 requestAnimationFrame 合并高频重绘请求', r.schedDelta === 1 && r.afterDfull === 0 && r.afterDcache === 1, JSON.stringify(r));

  // 系统选项里的文件关联区域
  r = await js(`(async () => {
    const T = window.__labeltest;
    T.openSystemOptionsDialog();
    await new Promise(x => setTimeout(x, 180));
    const btn = document.getElementById('assocBtn'), st = document.getElementById('assocStatus');
    const out = { hasBtn: !!btn, status: st ? st.textContent : '' };
    const cancel = Array.from(document.querySelectorAll('#modalFoot .btn')).find(b => b.textContent === '取消');
    if (cancel) cancel.click();
    await new Promise(x => setTimeout(x, 80));
    return out;
  })()`);
  check('系统选项新增 Windows 文件关联区域，开发/测试环境显示仅打包版可用', r.hasBtn === true && /仅打包版/.test(r.status), JSON.stringify(r));

  // 截图：画布图片
  await js(`(async () => {
    const T = window.__labeltest;
    const b64png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const bytes = Uint8Array.from(atob(b64png), c => c.charCodeAt(0));
    const file = new File([bytes], 'red.png', { type: 'image/png' });
    const cv = document.getElementById('cv'), rect = cv.getBoundingClientRect();
    const ev = new MouseEvent('drop', { bubbles: true, cancelable: true, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 });
    Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [file], dropEffect: '' } });
    window.dispatchEvent(ev);
    for (let i = 0; i < 60 && T.S.doc.objectEls().every(e => e.getAttribute('type') !== 'drawpicture'); i++) await new Promise(x => setTimeout(x, 50));
    await new Promise(x => setTimeout(x, 150));
  })()`);
  await shot('v29-shot-image-drop.png');

  check('全程无控制台错误', consoleErrors.length === 0, consoleErrors.join(' | '));

  const passed = results.filter(x => x.pass).length;
  fs.writeFileSync(path.join(OUT, 'v29-result.json'), JSON.stringify({ version: 'v3.4.0', total: results.length, passed, results }, null, 2));
  console.log('RESULT ' + passed + '/' + results.length + ' passed');
  app.exit(passed === results.length ? 0 : 1);
}).catch((e) => { console.error(e && e.stack || e); app.exit(2); });