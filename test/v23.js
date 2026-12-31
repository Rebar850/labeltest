/*
 * test/v23.js — v2.3.0 测试：
 * 1) 双击条码打开属性：默认停在最前面的“常规”页，顶部直接显示“条码字符”输入框并自动聚焦、全选
 * 2) 不切换选项卡直接修改字符，按 Ctrl+Enter 即生效，可撤销/重做
 * 3) 双击文字：同样在常规页顶部直接显示“文字内容”并自动聚焦
 * 4) 内容输入框不重复（文字页/条码页不再有第二份），原有属性写入仍工作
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
\t\t\t<variable type="constant" id="30" name="" shareid="" stid="" data="${b64('原始文字')}">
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
  const win = new BrowserWindow({
    width: 1440, height: 900, show: true, backgroundColor: '#eef2f7',
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') consoleErrors.push(String(e.message || '')); });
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

  await js(`window.__t23 = {
    T: window.__labeltest,
    cv: document.getElementById('cv'),
    sleep(ms) { return new Promise((r) => setTimeout(r, ms)); },
    load(xml) {
      const T = window.__labeltest;
      T.S.doc = LabelLSDX.parse(xml, 'label.lsdx');
      T.S.docName = 'label.lsdx'; T.S.path = null; T.S.selected = []; T.S.viewRotate = 0;
      T.S.savedXml = T.S.doc.serialize();
      T.S.lastSnap = { xml: T.S.savedXml, sel: [] };
      T.S.dirty = false;
      T.hist.undo.length = 0; T.hist.redo.length = 0; T.hist.chars = 0;
      T.refreshAll(); T.fitView();
    },
    toClient(lx, ly) {
      const T = window.__labeltest; const r = this.cv.getBoundingClientRect(); const s = LabelRender.sheetInfo(T.S.doc); const ppm = 8 * T.S.zoomPct / 100, pad = T.WORK_PAD / 100;
      return { x: r.left + (pad + (s.pageLeft + lx) / 100) * ppm, y: r.top + (pad + (s.pageTop + ly) / 100) * ppm };
    },
    dblclick(lx, ly) {
      const p = this.toClient(lx, ly);
      this.cv.dispatchEvent(new MouseEvent('dblclick', { clientX: p.x, clientY: p.y, bubbles: true, cancelable: true }));
    }
  }; true`);

  // ===== 1. 双击条码：内容直接在最前面 =====
  let r = await js(`(async () => {
    const t = window.__t23, T = t.T, out = {};
    t.load(${JSON.stringify(fixtureXml())});
    const bid = T.S.doc.addBarcode(2000, 1500);
    T.S.doc.setVarText(T.S.doc.varIdOfObj(bid), 'OLD-BAR-123');
    T.S.lastSnap = { xml: T.S.doc.serialize(), sel: [String(bid)] };
    T.S.selected = []; T.refreshAll();
    const b = LabelRender.boxOf(T.S.doc.objById(bid));
    t.dblclick((b.left + b.right) / 2, (b.top + b.bottom) / 2);
    await t.sleep(80);
    out.open = !document.getElementById('modalMask').classList.contains('hidden');
    out.title = document.getElementById('modalTitle').textContent;
    out.objId = bid;
    out.activeTab = (document.querySelector('.dlg-tab.active') || {}).textContent || '';
    const pane = document.querySelector('.dlg-pane[data-pane="general"]');
    const inp = document.getElementById('pBarVar');
    out.hasPane = !!pane; out.hasInput = !!inp;
    out.inGeneral = !!(pane && inp && pane.contains(inp));
    out.visible = !!(inp && inp.offsetParent !== null && inp.getBoundingClientRect().height > 10);
    out.focused = document.activeElement === inp;
    out.selStart = inp ? inp.selectionStart : -1; out.selEnd = inp ? inp.selectionEnd : -1; out.len = inp ? inp.value.length : -1;
    out.count = document.querySelectorAll('#pBarVar').length;
    out.value = inp ? inp.value : '';
    return out;
  })()`);
  check('双击条码打开属性对话框', r.open && /条码/.test(r.title), r.title);
  check('默认停留在最前面的“常规”页', r.activeTab === '常规', r.activeTab);
  check('条码字符输入框位于常规页顶部且可见（无需切换选项卡）', r.hasInput && r.inGeneral && r.visible, JSON.stringify({ hasInput: r.hasInput, inGeneral: r.inGeneral, visible: r.visible }));
  check('输入框自动聚焦并全选（可直接输入覆盖字符）', r.focused && r.selStart === 0 && r.selEnd === r.len && r.len === 11, JSON.stringify({ focused: r.focused, selStart: r.selStart, selEnd: r.selEnd, len: r.len }));
  check('页面上只有一个条码字符输入框（不重复）', r.count === 1, r.count);
  check('条码字符初始值正确', r.value === 'OLD-BAR-123', r.value);
  await shot('v23-shot-barcode-front.png');

  // 直接输入新内容 + Ctrl+Enter 确认（不切 tab、不点按钮）
  r = await js(`(async () => {
    const t = window.__t23, T = t.T, out = {};
    const inp = document.getElementById('pBarVar');
    inp.value = 'NEW-999-ABC';
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
    await t.sleep(120);
    const bid = T.S.doc.objects().filter(o => o.type === 'drawbarcode')[0].id;
    out.closed = document.getElementById('modalMask').classList.contains('hidden');
    out.varText = T.S.doc.varText(T.S.doc.varIdOfObj(bid));
    // 撤销/重做
    await t.sleep(60);
    return out;
  })()`);
  check('不切换选项卡直接改字符，Ctrl+Enter 生效并关闭对话框', r.closed && r.varText === 'NEW-999-ABC', JSON.stringify(r));

  r = await js(`(async () => {
    const t = window.__t23, T = t.T, out = {};
    T.handleCommand('edit.undo'); await t.sleep(60);
    let bid = T.S.doc.objects().filter(o => o.type === 'drawbarcode')[0].id;
    out.undoText = T.S.doc.varText(T.S.doc.varIdOfObj(bid));
    T.handleCommand('edit.redo'); await t.sleep(60);
    bid = T.S.doc.objects().filter(o => o.type === 'drawbarcode')[0].id;
    out.redoText = T.S.doc.varText(T.S.doc.varIdOfObj(bid));
    return out;
  })()`);
  check('内容修改可撤销/重做', r.undoText === 'OLD-BAR-123' && r.redoText === 'NEW-999-ABC', JSON.stringify(r));

  // ===== 2. 双击文字：内容同样在最前面 =====
  r = await js(`(async () => {
    const t = window.__t23, T = t.T, out = {};
    t.load(${JSON.stringify(fixtureXml())});
    T.S.selected = []; T.refreshAll();
    const el = T.S.doc.objById(31), b = LabelRender.boxOf(el);
    t.dblclick((b.left + b.right) / 2, (b.top + b.bottom) / 2);
    await t.sleep(80);
    const inp = document.getElementById('pVar');
    out.open = !document.getElementById('modalMask').classList.contains('hidden');
    out.title = document.getElementById('modalTitle').textContent;
    out.activeTab = (document.querySelector('.dlg-tab.active') || {}).textContent || '';
    out.inGeneral = !!(inp && document.querySelector('.dlg-pane[data-pane="general"]').contains(inp));
    out.visible = !!(inp && inp.offsetParent !== null);
    out.focused = document.activeElement === inp;
    out.value = inp ? inp.value : '';
    out.count = document.querySelectorAll('#pVar').length;
    return out;
  })()`);
  check('双击文字打开属性并默认在常规页', r.open && /文字/.test(r.title) && r.activeTab === '常规', r.title + ' / ' + r.activeTab);
  check('文字内容输入框在常规页顶部、可见、自动聚焦', r.inGeneral && r.visible && r.focused && r.value === '原始文字' && r.count === 1, JSON.stringify(r));
  await shot('v23-shot-text-front.png');

  // 文字页仍保留字体/字号等原属性
  r = await js(`(async () => {
    const t = window.__t23, T = t.T, out = {};
    document.getElementById('pVar').value = '改字完成';
    document.querySelector('.dlg-tab[data-tab="text"]').click();
    out.textTabHasFont = !!document.getElementById('pFacename');
    out.textTabHasVar = !!document.querySelector('.dlg-pane[data-pane="text"] #pVar');
    document.getElementById('pSize').value = '14';
    document.getElementById('pBold').checked = true;
    document.querySelectorAll('#modalFoot .btn')[0].click();
    await t.sleep(120);
    const el = T.S.doc.objById(31); const f = el.getElementsByTagName('font')[0];
    out.varText = T.S.doc.varText(T.S.doc.varIdOfObj(31));
    out.size = f.getAttribute('height');
    out.bold = (parseInt(f.getAttribute('style'), 10) & 1) === 1;
    out.closed = document.getElementById('modalMask').classList.contains('hidden');
    return out;
  })()`);
  check('切到文字页仍可改字体并保存（内容仍在常规页不重复）', r.textTabHasFont && !r.textTabHasVar && r.varText === '改字完成' && r.size === '1400' && r.bold && r.closed, JSON.stringify(r));

  // ===== 3. Esc 关闭 / 无 console 报错 =====
  r = await js(`(async () => {
    const t = window.__t23, T = t.T, out = {};
    T.S.selected = ['31']; T.refreshAll(); T.openPropsDialog(); await t.sleep(60);
    out.opened = !document.getElementById('modalMask').classList.contains('hidden');
    const inp = document.getElementById('pVar');
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await t.sleep(60);
    out.closed = document.getElementById('modalMask').classList.contains('hidden');
    return out;
  })()`);
  check('属性对话框中按 Esc 可关闭', r.opened && r.closed, JSON.stringify(r));
  check('页面无 console 报错', consoleErrors.length === 0, consoleErrors.join(' | '));

  const passed = results.filter((x) => x.pass).length;
  console.log('\n==== ' + passed + '/' + results.length + ' 通过 ====');
  fs.writeFileSync(path.join(OUT, 'v23-result.json'), JSON.stringify(results, null, 2));
  app.exit(passed === results.length ? 0 : 1);
});