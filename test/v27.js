/*
 * test/v27.js — v3.2 半透明画布纸张 + 柔和主题色预览边框
 * 1) 默认纸张透明度 50%，编辑画布中心像素半透明；0% 不透明、100% 全透明
 * 2) 外观设置新增“画布纸张 / 纸张透明度”，实时预览、取消还原、确定保存并回显
 * 3) 打印 / 导出画布保持 100% 不透明白纸，不受屏幕纸张透明度影响
 * 4) 编辑界面预览外框：主题强调色细线 + 柔光（非黑色粗框）；打印模式仍保持原黑色边框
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
  const consoleErrors = [];
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, backgroundColor: '#eef2f7', webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') { consoleErrors.push(String(e.message || '')); console.log('CONSOLE_ERR ' + String(e.message || '')); } });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 900));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => { for (let i = 0; i < 3; i++) { try { await sleep(300); fs.writeFileSync(path.join(OUT, name), (await win.webContents.capturePage()).toPNG()); return; } catch (e) { await sleep(250); } } };

  // 1) 清空设置后默认：纸张透明度 50%
  await js(`(() => { try { localStorage.removeItem('labeltest.theme'); localStorage.removeItem('labeltest.settings'); localStorage.removeItem('labeltest.bgCustom'); } catch(e) {} })()`);
  await win.webContents.reload();
  await sleep(1200);
  let r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    out.paper = T.S.settings.appearance.paperTransparency;
    T.S.settings.appearance.interval = 60;
    T.setTheme('anime');
    T.S.doc = LabelLSDX.parse(${JSON.stringify(fixtureXml())}, '纸张测试.lsdx');
    T.S.docName = '纸张测试.lsdx'; T.S.path = null; T.S.selected = []; T.S.viewRotate = 0;
    T.S.savedXml = T.S.doc.serialize(); T.S.lastSnap = { xml: T.S.savedXml, sel: [] }; T.S.dirty = false;
    T.refreshAll(); T.fitView(); T.applyAppearance();
    await new Promise(x => setTimeout(x, 400));
    const cv = document.getElementById('cv'), g = cv.getContext('2d');
    const d = g.getImageData(Math.floor(cv.width / 2), Math.floor(cv.height / 2), 1, 1).data;
    out.center = [d[0], d[1], d[2], d[3]];
    out.cssBg = getComputedStyle(cv).backgroundColor;
    out.cvShadow = getComputedStyle(cv).boxShadow;
    return out;
  })()`);
  check('新安装/清空设置后纸张透明度默认 50%', r.paper === 50, r.paper);
  check('编辑画布底透明，中心像素约 50% 半透明', r.cssBg === 'rgba(0, 0, 0, 0)' && r.center[3] >= 118 && r.center[3] <= 138, JSON.stringify({ bg: r.cssBg, px: r.center }));
  check('画布外框阴影已移除（不再给含工作区的整张画布加生硬边框，标签边界由画布内主题色淡描边绘制）', r.cvShadow === 'none', r.cvShadow);
  await shot('v27-shot-anime-paper50.png');

  // 2) 0% 不透明 / 100% 全透明测试
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const cv = document.getElementById('cv'), g = cv.getContext('2d');
    const px = () => { const d = g.getImageData(Math.floor(cv.width / 2), Math.floor(cv.height / 2), 1, 1).data; return [d[0], d[1], d[2], d[3]]; };
    T.S.settings.appearance = Object.assign({}, T.S.settings.appearance, { paperTransparency: 0 });
    T.applyAppearance(); await new Promise(x => setTimeout(x, 120));
    out.p0 = px();
    T.S.settings.appearance.paperTransparency = 100; T.applyAppearance(); await new Promise(x => setTimeout(x, 120));
    out.p100 = px();
    T.S.settings.appearance.paperTransparency = 50; T.applyAppearance(); await new Promise(x => setTimeout(x, 120));
    out.p50 = px();
    return out;
  })()`);
  check('纸张透明度 0% 时完全不透明（中心像素纯白 alpha 255）', r.p0[0] === 255 && r.p0[1] === 255 && r.p0[2] === 255 && r.p0[3] === 255, JSON.stringify(r.p0));
  check('纸张透明度 100% 时完全透明（中心 alpha 0），50% 恢复半透明', r.p100[3] === 0 && r.p50[3] >= 118 && r.p50[3] <= 138, JSON.stringify({ p100: r.p100, p50: r.p50 }));

  // 3) 外观设置对话框：纸张透明度滑块实时预览、取消还原、确定保存、回显
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const cv = document.getElementById('cv'), g = cv.getContext('2d');
    const px = () => { const d = g.getImageData(Math.floor(cv.width / 2), Math.floor(cv.height / 2), 1, 1).data; return d[3]; };
    T.openAppearanceDialog(); await new Promise(x => setTimeout(x, 120));
    const pin = document.getElementById('apPaper');
    out.hasSection = !!document.getElementById('apPaperSection');
    out.initVal = pin.value; out.initLabel = document.getElementById('apPaperVal').textContent;
    out.title = (document.getElementById('apPaperSection').querySelector('.ap-h') || {}).textContent || '';
    pin.value = '80'; pin.dispatchEvent(new Event('input'));
    await new Promise(x => setTimeout(x, 150));
    out.liveLabel = document.getElementById('apPaperVal').textContent;
    out.liveAlpha = px();
    // 取消
    document.querySelectorAll('#modalFoot .btn')[1].click(); await new Promise(x => setTimeout(x, 150));
    out.cancelSettings = T.S.settings.appearance.paperTransparency;
    out.cancelAlpha = px();
    // 确定保存 25%
    T.openAppearanceDialog(); await new Promise(x => setTimeout(x, 120));
    const pin2 = document.getElementById('apPaper'); pin2.value = '25'; pin2.dispatchEvent(new Event('input'));
    await new Promise(x => setTimeout(x, 120));
    document.querySelectorAll('#modalFoot .btn')[0].click(); await new Promise(x => setTimeout(x, 150));
    out.savedSetting = T.S.settings.appearance.paperTransparency;
    out.savedLS = (JSON.parse(localStorage.getItem('labeltest.settings') || '{}').appearance || {}).paperTransparency;
    out.savedAlpha = px();
    out.closed = document.getElementById('modalMask').classList.contains('hidden');
    // 重新打开回显 25
    T.openAppearanceDialog(); await new Promise(x => setTimeout(x, 120));
    out.reVal = document.getElementById('apPaper').value;
    out.reLabel = document.getElementById('apPaperVal').textContent;
    // 恢复 50 并确定
    const pin3 = document.getElementById('apPaper'); pin3.value = '50'; pin3.dispatchEvent(new Event('input'));
    document.querySelectorAll('#modalFoot .btn')[0].click(); await new Promise(x => setTimeout(x, 150));
    out.restored = T.S.settings.appearance.paperTransparency;
    return out;
  })()`);
  check('外观设置包含“画布纸张 / 纸张透明度”，默认显示 50%', r.hasSection && r.initVal === '50' && r.initLabel === '50%' && /画布纸张/.test(r.title), JSON.stringify({ s: r.hasSection, v: r.initVal, l: r.initLabel, t: r.title }));
  check('拖动纸张透明度实时预览：80% → 中心 alpha 约 20%', r.liveLabel === '80%' && r.liveAlpha >= 42 && r.liveAlpha <= 62, JSON.stringify({ l: r.liveLabel, a: r.liveAlpha }));
  check('取消后还原纸张透明度 50% 与画面', r.cancelSettings === 50 && r.cancelAlpha >= 118 && r.cancelAlpha <= 138, JSON.stringify({ s: r.cancelSettings, a: r.cancelAlpha }));
  check('确定保存 25% 纸张透明度并写入本机设置，中心 alpha 约 75%', r.closed && r.savedSetting === 25 && r.savedLS === 25 && r.savedAlpha >= 180 && r.savedAlpha <= 202, JSON.stringify({ s: r.savedSetting, ls: r.savedLS, a: r.savedAlpha }));
  check('重新打开对话框回显 25%，恢复 50% 保存成功', r.reVal === '25' && r.reLabel === '25%' && r.restored === 50, JSON.stringify({ v: r.reVal, l: r.reLabel, r: r.restored }));

  // 4) 打印 / 导出画布始终不透明白纸；边框打印黑色 vs 编辑主题色细线
  r = await js(`(() => {
    const T = window.__labeltest, out = {};
    // 打印/导出通道：即使屏幕纸张透明度为 50%（或 100% 全透明），输出仍为不透明白纸
    T.S.settings.appearance.paperTransparency = 100; T.applyAppearance();
    const doc = T.S.doc;
    const pc = LabelRender.renderToCanvas(doc, 0.1, { sheet: true, printMode: true, showBorder: true });
    const pg = pc.getContext('2d');
    const pd = pg.getImageData(Math.floor(pc.width / 2), Math.floor(pc.height / 2), 1, 1).data;
    out.printPx = [pd[0], pd[1], pd[2], pd[3]];
    const html = T.buildPrintHtml();
    out.htmlNoEditorBg = !/appBg|bg-hanabi|paperAlpha|editorMode/.test(JSON.stringify(html));
    // 屏幕预览 50% 半透明
    T.S.settings.appearance.paperTransparency = 50; T.applyAppearance();
    const cv = document.getElementById('cv'), cg = cv.getContext('2d');
    const cd = cg.getImageData(Math.floor(cv.width / 2), Math.floor(cv.height / 2), 1, 1).data;
    out.editorPx = [cd[0], cd[1], cd[2], cd[3]];

    // 边框对比：打印模式保持原黑色 0.18mm；编辑预览模式用主题色细线 + 柔光
    const d2 = LabelLSDX.create(4000, 3000);
    d2.setForm({ corner: 1 });
    const f = 0.25;
    function borderPx(canvas, fx, fy) { const g = canvas.getContext('2d'); const d = g.getImageData(Math.round(canvas.width * fx), Math.round(canvas.height * fy), 1, 1).data; return [d[0], d[1], d[2], d[3]]; }
    const cp = LabelRender.renderToCanvas(d2, f, { showBorder: true, printMode: true });
    const pe = LabelRender.renderToCanvas(d2, f, { showBorder: true, editorMode: true, borderColor: '#d6336c', paperAlpha: 1 });
    const ce = LabelRender.renderToCanvas(d2, f, { showBorder: true, printMode: true, editorMode: true, borderColor: '#d6336c' });
    // 顶部边框中点（inset=12 units, 线宽打印 18 / 编辑 8+柔光 28）
    out.printBorder = borderPx(cp, 0.5, 12 / 3000);
    out.editorBorder = borderPx(pe, 0.5, 12 / 3000);
    out.printWithEditorOpts = borderPx(ce, 0.5, 12 / 3000);
    // 编辑边框中部取较靠外像素检查柔光宽度（应在 y=12 两侧有淡淡光晕，但核心更细）
    out.editorHalo = borderPx(pe, 0.5, 22 / 3000);
    out.printAt22 = borderPx(cp, 0.5, 22 / 3000);
    return out;
  })()`);
  check('屏幕纸张全透明时打印/导出画布仍为不透明白纸（alpha 255）', r.printPx[0] === 255 && r.printPx[1] === 255 && r.printPx[2] === 255 && r.printPx[3] === 255 && r.editorPx[3] >= 118 && r.editorPx[3] <= 138, JSON.stringify({ print: r.printPx, editor: r.editorPx }));
  check('打印 HTML 不包含编辑预览的纸张透明度/边框参数', r.htmlNoEditorBg === true, r.htmlNoEditorBg);
  const pb = r.printBorder, eb = r.editorBorder, peo = r.printWithEditorOpts;
  check('打印边框保持原黑色粗线（RGB 均 < 60）', pb[0] < 60 && pb[1] < 60 && pb[2] < 60 && pb[3] === 255, JSON.stringify(pb));
  check('编辑预览边框为主题粉色细线（R 明显高于 G，不再黑色）', eb[0] > 170 && eb[0] - eb[1] > 28 && !(eb[0] < 80 && eb[1] < 80), JSON.stringify(eb));
  check('编辑预览边框带柔和光晕且比打印黑框更纤细（y=22 处打印已消失/变淡）', r.printAt22[0] > 200 && r.editorHalo[3] === 255 && (r.editorHalo[0] < 255 || r.editorHalo[1] < 255), JSON.stringify({ print22: r.printAt22, halo: r.editorHalo }));
  check('即使传入编辑参数，printMode=true 仍输出原黑色边框', peo[0] < 60 && peo[1] < 60 && peo[2] < 60, JSON.stringify(peo));
  check('页面无 console 报错', consoleErrors.length === 0, consoleErrors.join(' | '));

  const failed = results.filter((x) => !x.pass);
  fs.writeFileSync(path.join(OUT, 'v27-result.json'), JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, results }, null, 2));
  console.log('v27 RESULT ' + (failed.length ? 'FAIL' : 'PASS') + ' (' + (results.length - failed.length) + '/' + results.length + ')');
  app.exit(failed.length ? 1 : 0);
}).catch((e) => { console.error('v27 FATAL', e && e.stack || e); app.exit(2); });