/*
 * test/v25.js — v3.0 界面美化 / 主题与二次元背景测试
 * 1) 二次元·花火主题：背景图层显示默认背景图，只在二次元主题可见
 * 2) 外观设置对话框：主题切换、背景选项（花火/自定义/无）、不透明度、模糊、取消还原、确定保存
 * 3) 自定义本地图片背景保存/清除
 * 4) 背景不影响画布/打印 HTML/导出内容
 * 5) 原主题切换（蓝/黑/银/水绿）仍正常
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
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, backgroundColor: '#eef2f7', webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false } });
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') consoleErrors.push(String(e.message || '')); });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 900));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => { for (let i = 0; i < 3; i++) { try { await sleep(350); fs.writeFileSync(path.join(OUT, name), (await win.webContents.capturePage()).toPNG()); return; } catch (e) { await sleep(300); } } };

  let r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    try { localStorage.removeItem('labeltest.theme'); localStorage.removeItem('labeltest.settings'); localStorage.removeItem('labeltest.bgCustom'); } catch(e) {}
    T.S.settings.appearance = { background: 'hanabi', opacity: 46, blur: 1 };
    T.setTheme('anime');
    T.S.doc = LabelLSDX.parse(${JSON.stringify(fixtureXml())}, '外观测试.lsdx');
    T.S.docName = '外观测试.lsdx'; T.S.path = null; T.S.selected = ['31']; T.S.viewRotate = 0;
    T.S.savedXml = T.S.doc.serialize(); T.S.lastSnap = { xml: T.S.savedXml, sel: ['31'] }; T.S.dirty = false;
    T.refreshAll(); T.fitView(); T.applyAppearance();
    await new Promise(r => setTimeout(r, 350));
    out.theme = document.body.dataset.theme;
    out.bgImageVar = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    out.bgOpacityVar = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-opacity').trim();
    const bgEl = document.getElementById('appBg');
    out.bgOpacity = parseFloat(getComputedStyle(bgEl).opacity);
    out.bgBgImage = getComputedStyle(bgEl).backgroundImage;
    out.bgInCanvas = !!document.querySelector('#cv #appBg, #canvasHost #appBg');
    return out;
  })()`);
  check('切换到二次元·花火主题', r.theme === 'anime', r.theme);
  check('默认背景图指向内置花火背景', /assets\/bg-hanabi\.jpg/.test(r.bgImageVar), r.bgImageVar);
  check('默认背景不透明度约 46% 且图层实际可见', r.bgOpacityVar === '0.46' && r.bgOpacity > 0.3, JSON.stringify({ v: r.bgOpacityVar, o: r.bgOpacity }));
  check('背景图仅作为窗口背景层，不在画布内部', !r.bgInCanvas, r.bgInCanvas);
  await shot('v25-shot-anime-editor.png');

  // 切回蓝色主题背景不可见
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    T.setTheme('blue');
    await new Promise(r => setTimeout(r, 350));
    const bgEl = document.getElementById('appBg');
    out.theme = document.body.dataset.theme;
    out.opacity = parseFloat(getComputedStyle(bgEl).opacity);
    T.setTheme('anime');
    await new Promise(r => setTimeout(r, 350));
    out.animeOpacity = parseFloat(getComputedStyle(bgEl).opacity);
    return out;
  })()`);
  check('办公蓝色主题不显示二次元背景，切回二次元恢复显示', r.theme === 'blue' && r.opacity === 0 && r.animeOpacity > 0.3, JSON.stringify(r));

  // 打开外观设置对话框
  r = await js(`(async () => {
    const t = window.__t25 = window.__t25 || {};
    const T = window.__labeltest, out = {};
    T.openAppearanceDialog(); await new Promise(r => setTimeout(r, 100));
    out.open = !document.getElementById('modalMask').classList.contains('hidden');
    out.title = document.getElementById('modalTitle').textContent;
    out.cards = Array.from(document.querySelectorAll('.ap-theme-card')).map(c => c.dataset.theme + ':' + c.textContent.trim()).join('|');
    out.bgVal = document.getElementById('apBg').value;
    out.bgOpts = Array.from(document.querySelectorAll('#apBg option')).map(o => o.value).join(',');
    out.opacity = document.getElementById('apOpacity').value;
    out.blur = document.getElementById('apBlur').value;
    out.preview = document.getElementById('apPreview').style.backgroundImage;
    out.clearDisabled = document.getElementById('apClearCustom').disabled;
    return out;
  })()`);
  check('工具栏/命令可打开设置对话框', r.open && r.title === '设置/Settings', r.title);
  check('主题卡片含 蓝/黑/银/水绿/二次元·花火 五种', /blue/.test(r.cards) && /anime:二次元·花火/.test(r.cards) && r.cards.split('|').length === 5, r.cards);
  check('背景选项：轮播/花火单张/自定义/无，默认选中已保存的单张花火', r.bgVal === 'hanabi' && r.bgOpts === 'carousel,hanabi,custom,none', JSON.stringify({ bgVal: r.bgVal, bgOpts: r.bgOpts }));
  check('预览显示花火背景，滑块显示 46% / 1px', /bg-hanabi\.jpg/.test(r.preview) && r.opacity === '46' && r.blur === '1', JSON.stringify({ p: r.preview.slice(0, 80), o: r.opacity, b: r.blur }));
  await shot('v25-shot-appearance.png');

  // 对话框内切换蓝色并改背景为无 → 实时预览 → 取消还原
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    document.querySelector('.ap-theme-card[data-theme="blue"]').click();
    out.liveTheme = document.body.dataset.theme;
    const bg = document.getElementById('apBg'); bg.value = 'none'; bg.dispatchEvent(new Event('change'));
    const op = document.getElementById('apOpacity'); op.value = '10'; op.dispatchEvent(new Event('input'));
    out.liveBgVar = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    out.liveOp = document.getElementById('apOpacityVal').textContent;
    // 取消
    const btns = document.querySelectorAll('#modalFoot .btn');
    btns[1].click(); await new Promise(r => setTimeout(r, 100));
    out.closed = document.getElementById('modalMask').classList.contains('hidden');
    out.restoredTheme = document.body.dataset.theme;
    out.restoredBgVar = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    out.restoredOp = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-opacity').trim();
    out.settingsOp = T.S.settings.appearance.opacity;
    return out;
  })()`);
  check('外观对话框实时预览主题/背景/不透明度', r.liveTheme === 'blue' && r.liveBgVar === 'none' && r.liveOp === '10%', JSON.stringify(r));
  check('取消后还原原主题与背景设置', r.closed && r.restoredTheme === 'anime' && /bg-hanabi\.jpg/.test(r.restoredBgVar) && r.restoredOp === '0.46' && r.settingsOp === 46, JSON.stringify(r));

  // 确定保存：改成 不透明度 32、模糊 4、背景 无
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    T.openAppearanceDialog(); await new Promise(r => setTimeout(r, 80));
    document.querySelector('.ap-theme-card[data-theme="anime"]').click();
    const op = document.getElementById('apOpacity'); op.value = '32'; op.dispatchEvent(new Event('input'));
    const bl = document.getElementById('apBlur'); bl.value = '4'; bl.dispatchEvent(new Event('input'));
    const bg = document.getElementById('apBg'); bg.value = 'none'; bg.dispatchEvent(new Event('change'));
    document.querySelectorAll('#modalFoot .btn')[0].click(); await new Promise(r => setTimeout(r, 100));
    out.closed = document.getElementById('modalMask').classList.contains('hidden');
    out.app = JSON.parse(JSON.stringify(T.S.settings.appearance));
    out.saved = JSON.parse(localStorage.getItem('labeltest.settings') || '{}').appearance;
    out.themeSaved = localStorage.getItem('labeltest.theme');
    out.bgVar = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    out.dirty = T.S.dirty;
    return out;
  })()`);
  check('确定保存外观设置（32% / 4px / 无背景）', r.closed && r.app.opacity === 32 && r.app.blur === 4 && r.app.background === 'none' && r.saved.opacity === 32 && r.saved.blur === 4 && r.themeSaved === 'anime' && r.bgVar === 'none' && !r.dirty, JSON.stringify(r));

  // 自定义图片背景：写入小 data URL → 外观里选自定义 → 保存在本机 → 清除
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const c = document.createElement('canvas'); c.width = 8; c.height = 8;
    const g = c.getContext('2d'); g.fillStyle = '#ff3366'; g.fillRect(0, 0, 8, 8);
    const dataUrl = c.toDataURL('image/png');
    localStorage.setItem('labeltest.bgCustom', dataUrl);
    T.openAppearanceDialog(); await new Promise(r => setTimeout(r, 80));
    const bg = document.getElementById('apBg');
    out.bgOptText = bg.querySelector('option[value="custom"]').textContent;
    out.clearDisabledBefore = document.getElementById('apClearCustom').disabled;
    bg.value = 'custom'; bg.dispatchEvent(new Event('change'));
    out.preview = document.getElementById('apPreview').style.backgroundImage;
    document.querySelectorAll('#modalFoot .btn')[0].click(); await new Promise(r => setTimeout(r, 100));
    out.bgVar = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    out.savedBg = T.S.settings.appearance.background;
    out.hasCustom = !!localStorage.getItem('labeltest.bgCustom');
    return out;
  })()`);
  check('自定义本地背景可选用并保存（data URL 生效）', r.bgOptText.indexOf('已保存') >= 0 && !r.clearDisabledBefore && /^url\("data:image\/png/.test(r.preview) && r.savedBg === 'custom' && /^url\("data:image\/png/.test(r.bgVar) && r.hasCustom, JSON.stringify({ t: r.bgOptText, d: r.clearDisabledBefore, s: r.savedBg }));

  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    T.openAppearanceDialog(); await new Promise(r => setTimeout(r, 80));
    document.getElementById('apClearCustom').click();
    out.afterClearBg = document.getElementById('apBg').value;
    out.afterClearDisabled = document.getElementById('apClearCustom').disabled;
    document.querySelectorAll('#modalFoot .btn')[0].click(); await new Promise(r => setTimeout(r, 100));
    out.bg = T.S.settings.appearance.background;
    out.hasCustom = !!localStorage.getItem('labeltest.bgCustom');
    out.bgVar = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    // 恢复默认 花火 46% / 1px
    T.S.settings.appearance = { background: 'hanabi', opacity: 46, blur: 1 };
    T.applyAppearance(); T.saveSettings();
    return out;
  })()`);
  check('清除自定义图片后回退到默认花火背景并移除本机缓存', r.afterClearBg === 'hanabi' && r.afterClearDisabled && r.bg === 'hanabi' && !r.hasCustom && /bg-hanabi\.jpg/.test(r.bgVar), JSON.stringify(r));

  // 打印 HTML / 画布不受背景影响
  r = await js(`(() => {
    const T = window.__labeltest, out = {};
    const html = T.buildPrintHtml('preview');
    out.htmlHasBg = /appBg|bg-hanabi/.test(JSON.stringify(html));
    out.canvasCount = document.querySelectorAll('#cv').length;
    return out;
  })()`);
  check('打印/预览 HTML 不包含界面背景图', r.htmlHasBg === false, r.htmlHasBg);

  // 其它原生主题切换仍正常
  r = await js(`(() => {
    const T = window.__labeltest, out = {};
    ['dark', 'silver', 'teal', 'anime'].forEach(th => { T.setTheme(th); out[th] = document.body.dataset.theme; });
    return out;
  })()`);
  check('原有主题（黑/银/水绿）与二次元主题切换均正常', r.dark === 'dark' && r.silver === 'silver' && r.teal === 'teal' && r.anime === 'anime', JSON.stringify(r));

  await sleep(300);
  await shot('v25-shot-anime-final.png');
  check('页面无 console 报错', consoleErrors.length === 0, consoleErrors.join(' | '));

  // 恢复默认 office 蓝色，避免影响其他流程
  await js(`(() => { const T = window.__labeltest; T.setTheme('blue'); try { localStorage.removeItem('labeltest.theme'); } catch(e){} })()`);
  const passed = results.filter((x) => x.pass).length;
  console.log('\n==== ' + passed + '/' + results.length + ' 通过 ====');
  fs.writeFileSync(path.join(OUT, 'v25-result.json'), JSON.stringify(results, null, 2));
  app.exit(passed === results.length ? 0 : 1);
});