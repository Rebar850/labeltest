/*
 * test/v26.js — v3.1 壁纸引擎式轮播背景测试
 * 1) 默认方案：二次元·花火主题自动轮播 5 张内置花火背景（10s 停留 / 1.6s 缩放淡入）
 * 2) 双图层交叉过渡 + 立即切换下一张 + 轮播循环
 * 3) 外观设置：轮播图片多选、至少保留一张、停留/过渡/效果调节、取消还原、确定保存
 * 4) 旧 v3.0 单张花火配置迁移为轮播；自定义图片可加入轮播并清除
 * 5) 自动轮换（3 秒停留）与背景不进打印 HTML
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
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const consoleErrors = [];
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, backgroundColor: '#eef2f7', webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false } });
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') { consoleErrors.push(String(e.message || '')); console.log('CONSOLE_ERR ' + String(e.message || '')); } });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 900));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (name) => { for (let i = 0; i < 3; i++) { try { await sleep(350); fs.writeFileSync(path.join(OUT, name), (await win.webContents.capturePage()).toPNG()); return; } catch (e) { await sleep(300); } } };

  // 1) 清空本地设置后重载：默认外观应为“花火轮播”
  await js(`(() => { try { localStorage.removeItem('labeltest.theme'); localStorage.removeItem('labeltest.settings'); localStorage.removeItem('labeltest.bgCustom'); } catch(e) {} })()`);
  await win.webContents.reload();
  await sleep(1200);
  let r = await js(`(() => {
    const T = window.__labeltest, a = T.S.settings.appearance;
    return { theme: T.S.theme, bg: a.background, interval: a.interval, transition: a.transition, effect: a.effect, ids: (a.carouselIds || []).join(','), opacity: a.opacity };
  })()`);
  check('清空设置后默认外观为用户方案：花火轮播（5 张 · 45s · 1.6s · 沉浸缩放）', r.bg === 'carousel' && r.interval === 45 && r.transition === 1.6 && r.effect === 'zoom' && r.ids === 'hanabi,moon,stage,goldfish,park' && r.opacity === 46, JSON.stringify(r));
  check('默认界面主题为二次元·花火（用户当前设置）', r.theme === 'anime', r.theme);

  // 2) 切到二次元主题：轮播首张显示、过渡参数生效
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    T.setTheme('anime');
    await new Promise(x => setTimeout(x, 400));
    const A = document.getElementById('bgLayerA'), B = document.getElementById('bgLayerB');
    out.theme = document.body.dataset.theme;
    out.aOn = A.classList.contains('on'); out.bOn = B.classList.contains('on');
    out.aBg = A.style.backgroundImage; out.bBg = B.style.backgroundImage;
    out.bgOpacity = parseFloat(getComputedStyle(document.getElementById('appBg')).opacity);
    out.trans = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-transition').trim();
    out.zoomClass = document.body.classList.contains('bg-effect-zoom');
    out.zoomTransform = getComputedStyle(B).transform;
    return out;
  })()`);
  check('二次元主题启动轮播，首张显示默认花火·祭典', r.theme === 'anime' && r.aOn && !r.bOn && /bg-hanabi\.jpg/.test(r.aBg) && r.bgOpacity > 0.3, JSON.stringify({ aOn: r.aOn, bOn: r.bOn, bg: r.aBg, op: r.bgOpacity }));
  check('过渡时长 1.6s 与沉浸缩放效果生效', Math.abs(parseFloat(r.trans) - 1.6) < 0.01 && r.zoomClass, JSON.stringify({ trans: r.trans, zoom: r.zoomClass }));
  await shot('v26-shot-carousel-editor.png');

  // 3) 立即切换下一张：双图层交叉、新图缩放淡入、过渡后旧图移除；循环 5 张回到第一张
  r = await js(`(async () => {
    const T = window.__labeltest, out = {}; const A = document.getElementById('bgLayerA'), B = document.getElementById('bgLayerB');
    T.S.settings.appearance.interval = 60; T.applyAppearance(); await new Promise(x => setTimeout(x, 300));
    out.n1 = T.bgCarouselNext(true);
    await new Promise(x => setTimeout(x, 60));
    out.midAOn = A.classList.contains('on'); out.midBOn = B.classList.contains('on');
    out.midBBg = B.style.backgroundImage; out.midBBg2 = B.style.zIndex; out.midATrans = getComputedStyle(A).transitionDuration;
    out.var1 = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    await new Promise(x => setTimeout(x, 1900));
    out.endAOn = A.classList.contains('on'); out.endBOn = B.classList.contains('on'); out.endABg = A.style.backgroundImage;
    out.n2 = T.bgCarouselNext(false); await new Promise(x => setTimeout(x, 1900));
    out.n3 = T.bgCarouselNext(false); await new Promise(x => setTimeout(x, 1900));
    out.n4 = T.bgCarouselNext(false); await new Promise(x => setTimeout(x, 1900));
    out.n5 = T.bgCarouselNext(false); await new Promise(x => setTimeout(x, 1900));
    out.endAOn2 = A.classList.contains('on'); out.endBOn2 = B.classList.contains('on');
    T.S.settings.appearance.interval = 10; T.applyAppearance();
    return out;
  })()`);
  check('下一张切换：B 层淡入夜樱绯月，A 层过渡期间保留', /bg-hanabi-moon\.jpg/.test(r.n1) && /bg-hanabi-moon\.jpg/.test(r.midBBg) && r.midAOn && r.midBOn && r.midBBg2 === '3' && r.midATrans.split(',')[0].trim() === '1.6s', JSON.stringify({ n1: r.n1, midA: r.midAOn, midB: r.midBOn, t: r.midATrans, z: r.midBBg2 }));
  check('过渡完成后旧图层移除，仅保留新图', !r.endAOn && r.endBOn && !r.endABg, JSON.stringify({ a: r.endAOn, b: r.endBOn }));
  check('轮播按顺序切换 5 张并循环回花火·祭典', /bg-hanabi-stage/.test(r.n2) && /bg-hanabi-goldfish/.test(r.n3) && /bg-hanabi-park/.test(r.n4) && /bg-hanabi\.jpg/.test(r.n5) && r.n5.indexOf('moon') < 0 && r.endBOn2 && !r.endAOn2, JSON.stringify([r.n2, r.n3, r.n4, r.n5, r.endAOn2, r.endBOn2]));

  // 4) 外观设置对话框：轮播 UI 初始状态 + 至少保留一张 + 取消还原
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    T.openAppearanceDialog(); await new Promise(x => setTimeout(x, 120));
    const box = document.getElementById('apCarouselBox'), slides = document.getElementById('apSlides');
    out.bgVal = document.getElementById('apBg').value;
    out.boxHidden = box.classList.contains('ap-hide');
    out.cards = slides.querySelectorAll('.ap-slide').length;
    out.checked = Array.from(slides.querySelectorAll('input:checked')).map(i => i.dataset.id).join(',');
    out.customDisabled = document.getElementById('apCustomChk').disabled;
    out.interval = document.getElementById('apInterval').value;
    out.transition = document.getElementById('apTransition').value;
    out.effect = document.getElementById('apEffect').value;
    out.info = document.getElementById('apCarouselInfo').textContent;
    out.thumbs = slides.querySelectorAll('.ap-thumb').length;
    // 取消勾选全部：最后一张应被强制保留
    const cbs = Array.from(slides.querySelectorAll('input[type="checkbox"]:not(:disabled)'));
    cbs.forEach(cb => { cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); });
    out.afterAllOff = Array.from(slides.querySelectorAll('input:checked')).length;
    // 修改参数再取消 → 应还原
    cbs[0].checked = true; cbs[0].dispatchEvent(new Event('change', { bubbles: true }));
    const int = document.getElementById('apInterval'); int.value = '4'; int.dispatchEvent(new Event('input'));
    const tr = document.getElementById('apTransition'); tr.value = '0.8'; tr.dispatchEvent(new Event('input'));
    const eff = document.getElementById('apEffect'); eff.value = 'fade'; eff.dispatchEvent(new Event('change'));
    const park = slides.querySelector('input[data-id="park"]'); park.checked = false; park.dispatchEvent(new Event('change', { bubbles: true }));
    out.liveFade = document.body.classList.contains('bg-effect-fade');
    out.liveInfo = document.getElementById('apCarouselInfo').textContent;
    document.querySelectorAll('#modalFoot .btn')[1].click(); await new Promise(x => setTimeout(x, 150));
    const a = T.S.settings.appearance;
    out.restored = { bg: a.background, interval: a.interval, transition: a.transition, effect: a.effect, ids: a.carouselIds.join(',') };
    out.restoreFade = document.body.classList.contains('bg-effect-fade');
    return out;
  })()`);
  check('外观对话框显示轮播设置：默认选中轮播、5 张内置全选、自定义未选禁用', r.bgVal === 'carousel' && !r.boxHidden && r.cards === 6 && r.checked === 'hanabi,moon,stage,goldfish,park' && r.customDisabled && r.thumbs === 6, JSON.stringify({ bgVal: r.bgVal, hidden: r.boxHidden, cards: r.cards, checked: r.checked, cd: r.customDisabled }));
  check('轮播默认值显示 10 秒 / 1.6 秒 / 缩放淡入 / 已选 5 张', r.interval === '10' && r.transition === '1.6' && r.effect === 'zoom' && /已选 5 张/.test(r.info), JSON.stringify({ i: r.interval, t: r.transition, e: r.effect, info: r.info }));
  check('轮播至少保留一张图片', r.afterAllOff >= 1, r.afterAllOff);
  check('对话框实时预览过渡效果与选中数量', r.liveFade === true && /已选 1 张/.test(r.liveInfo), JSON.stringify({ fade: r.liveFade, info: r.liveInfo }));
  check('取消后轮播设置完整还原', r.restored.bg === 'carousel' && r.restored.interval === 10 && r.restored.transition === 1.6 && r.restored.effect === 'zoom' && r.restored.ids === 'hanabi,moon,stage,goldfish,park' && r.restoreFade === false, JSON.stringify(r.restored));

  // 5) 确定保存：停留 6 秒、过渡 1.2 秒、去掉 park → 4 张参与；再次打开回显
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    try {
    T.openAppearanceDialog(); await new Promise(x => setTimeout(x, 120));
    const int = document.getElementById('apInterval'); int.value = '6'; int.dispatchEvent(new Event('input'));
    const tr = document.getElementById('apTransition'); tr.value = '1.2'; tr.dispatchEvent(new Event('input'));
    const park = document.querySelector('#apSlides input[data-id="park"]'); park.checked = false; park.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelectorAll('#modalFoot .btn')[0].click(); await new Promise(x => setTimeout(x, 150));
    out.closed = document.getElementById('modalMask').classList.contains('hidden');
    const a = T.S.settings.appearance;
    out.app = { bg: a.background, interval: a.interval, transition: a.transition, effect: a.effect, ids: a.carouselIds.join(',') };
    const saved = JSON.parse(localStorage.getItem('labeltest.settings') || '{}').appearance || {};
    out.saved = { interval: saved.interval, transition: saved.transition, ids: (saved.carouselIds || []).join(',') };
    out.dirty = T.S.dirty;
    // 再打开检查回显
    T.openAppearanceDialog(); await new Promise(x => setTimeout(x, 120));
    out.reInterval = document.getElementById('apInterval').value;
    out.reTransition = document.getElementById('apTransition').value;
    out.reChecked = Array.from(document.querySelectorAll('#apSlides input:checked')).map(i => i.dataset.id).join(',');
    out.reInfo = document.getElementById('apCarouselInfo').textContent;
    document.querySelectorAll('#modalFoot .btn')[1].click(); await new Promise(x => setTimeout(x, 100));
    } catch (e) { out.err = (e && e.stack) || String(e); console.log('STEP5 ERROR ' + out.err); }
    return out;
  })()`);
  check('STEP5 无异常', !r.err, r.err || '');
  check('确定保存轮播设置（6 秒 / 1.2 秒 / 4 张，不含 park）并写入本机', r.closed && r.app.bg === 'carousel' && r.app.interval === 6 && r.app.transition === 1.2 && r.app.ids === 'hanabi,moon,stage,goldfish' && r.saved.interval === 6 && r.saved.transition === 1.2 && r.saved.ids === 'hanabi,moon,stage,goldfish' && !r.dirty, JSON.stringify({ app: r.app, saved: r.saved }));
  check('重新打开对话框回显已保存的轮播参数', r.reInterval === '6' && r.reTransition === '1.2' && r.reChecked === 'hanabi,moon,stage,goldfish' && /已选 4 张/.test(r.reInfo), JSON.stringify({ i: r.reInterval, t: r.reTransition, c: r.reChecked, info: r.reInfo }));
  await shot('v26-shot-appearance-carousel.png');

  // 6) 自动轮换：3 秒停留，约 3.6 秒后应自动切到第二张
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    T.S.settings.appearance = Object.assign({}, T.S.settings.appearance, { background: 'carousel', interval: 3, transition: 0.6, carouselIds: ['hanabi', 'moon', 'stage'] });
    T.saveSettings(); T.applyAppearance(); await new Promise(x => setTimeout(x, 400));
    const before = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    await new Promise(x => setTimeout(x, 3300));
    const after = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    out.before = before; out.after = after;
    // 切回蓝色主题应停止轮播并清空轮播（不再切换）
    T.setTheme('blue'); await new Promise(x => setTimeout(x, 600));
    out.bgOpacityBlue = parseFloat(getComputedStyle(document.getElementById('appBg')).opacity);
    const t1 = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    await new Promise(x => setTimeout(x, 3400));
    const t2 = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    out.stopped = t1 === t2;
    T.setTheme('anime'); await new Promise(x => setTimeout(x, 400));
    // 单张模式不轮换
    T.S.settings.appearance.background = 'hanabi'; T.applyAppearance(); T.saveSettings();
    const s1 = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    await new Promise(x => setTimeout(x, 3400));
    const s2 = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    out.singleStable = s1 === s2 && /bg-hanabi\.jpg/.test(s2);
    T.S.settings.appearance.background = 'none'; T.applyAppearance();
    out.noneVar = getComputedStyle(document.documentElement).getPropertyValue('--app-bg-image').trim();
    return out;
  })()`);
  check('自动轮播：3 秒停留后由花火切到夜樱绯月', /bg-hanabi\.jpg|bg-hanabi-moon/.test(r.before) && /bg-hanabi-moon/.test(r.after) && r.before !== r.after, JSON.stringify({ b: r.before, a: r.after }));
  check('切到办公蓝主题后轮播停止、背景隐藏', r.bgOpacityBlue === 0 && r.stopped, JSON.stringify({ op: r.bgOpacityBlue, stopped: r.stopped }));
  check('单张花火模式保持静态不轮换，无背景模式变量为 none', r.singleStable && r.noneVar === 'none', JSON.stringify({ single: r.singleStable, none: r.noneVar }));

  // 7) 自定义本地图片加入轮播 → 保存 → 轮播能切到自定义图 → 清除后移出轮播
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    try {
    T.setTheme('anime');
    const c = document.createElement('canvas'); c.width = 8; c.height = 8;
    const g = c.getContext('2d'); g.fillStyle = '#33aaff'; g.fillRect(0, 0, 8, 8);
    const dataUrl = c.toDataURL('image/png');
    localStorage.setItem('labeltest.bgCustom', dataUrl);
    T.S.settings.appearance = Object.assign({}, T.S.settings.appearance, { background: 'carousel', interval: 30, transition: 0.4, effect: 'fade', carouselIds: ['hanabi', 'moon', 'stage', 'goldfish', 'park'] });
    T.applyAppearance(); T.saveSettings(); await new Promise(x => setTimeout(x, 500));
    T.openAppearanceDialog(); await new Promise(x => setTimeout(x, 120));
    const cchk = document.getElementById('apCustomChk');
    out.customEnabled = !cchk.disabled;
    cchk.checked = true; cchk.dispatchEvent(new Event('change', { bubbles: true }));
    out.liveInfo = document.getElementById('apCarouselInfo').textContent;
    document.querySelectorAll('#modalFoot .btn')[0].click(); await new Promise(x => setTimeout(x, 200));
    out.ids = T.S.settings.appearance.carouselIds.join(',');
    const urls = [];
    for (let i = 0; i < 6; i++) { urls.push(T.bgCarouselNext(true)); await new Promise(x => setTimeout(x, 550)); }
    out.hasCustomInCycle = urls.some(u => String(u).indexOf('data:image/') === 0);
    out.fade = document.body.classList.contains('bg-effect-fade');
    // 清除自定义：应取消 custom 并移出轮播
    T.openAppearanceDialog(); await new Promise(x => setTimeout(x, 120));
    document.getElementById('apClearCustom').click();
    out.afterClearCustomChk = document.getElementById('apCustomChk').checked;
    document.querySelectorAll('#modalFoot .btn')[0].click(); await new Promise(x => setTimeout(x, 200));
    out.idsAfter = T.S.settings.appearance.carouselIds.join(',');
    out.customRemoved = !localStorage.getItem('labeltest.bgCustom');
    } catch (e) { out.err = (e && e.stack) || String(e); console.log('STEP7 ERROR ' + out.err); }
    return out;
  })()`);
  check('STEP7 无异常', !r.err, r.err || '');
  check('自定义图片可勾选加入轮播（已选 6 张）并随轮播切换', r.customEnabled && /已选 6 张/.test(r.liveInfo) && r.ids === 'hanabi,moon,stage,goldfish,park,custom' && r.hasCustomInCycle && r.fade === true, JSON.stringify({ en: r.customEnabled, info: r.liveInfo, ids: r.ids, cycle: r.hasCustomInCycle, fade: r.fade }));
  check('清除自定义图片后自动移出轮播列表', r.afterClearCustomChk === false && r.idsAfter === 'hanabi,moon,stage,goldfish,park' && r.customRemoved, JSON.stringify({ ids: r.idsAfter, removed: r.customRemoved }));

  // 8) 旧 v3.0 配置迁移 + 打印 HTML 不含背景
  await js(`(() => { localStorage.setItem('labeltest.settings', JSON.stringify({ outputNoPrint: false, appearance: { background: 'hanabi', opacity: 40, blur: 2 } })); localStorage.setItem('labeltest.theme', 'anime'); })()`);
  await win.webContents.reload();
  await sleep(1200);
  r = await js(`(async () => {
    const T = window.__labeltest, out = {};
    const a = T.S.settings.appearance;
    out.migrated = { bg: a.background, opacity: a.opacity, blur: a.blur, interval: a.interval, transition: a.transition, ids: a.carouselIds.join(',') };
    out.theme = document.body.dataset.theme;
    await new Promise(x => setTimeout(x, 300));
    const A = document.getElementById('bgLayerA');
    out.firstBg = A.style.backgroundImage;
    const html = T.buildPrintHtml();
    out.htmlHasBg = /appBg|bg-hanabi|bg-layer/.test(JSON.stringify(html));
    return out;
  })()`);
  check('旧 v3.0 单张花火配置自动迁移为 5 张花火轮播（保留不透明度/模糊）', r.migrated.bg === 'carousel' && r.migrated.opacity === 40 && r.migrated.blur === 2 && r.migrated.interval === 45 && r.migrated.transition === 1.6 && r.migrated.ids === 'hanabi,moon,stage,goldfish,park' && r.theme === 'anime' && /bg-hanabi\.jpg/.test(r.firstBg), JSON.stringify(r.migrated));
  check('打印 HTML 不包含背景图层与背景图', r.htmlHasBg === false, r.htmlHasBg);

  const failed = results.filter((x) => !x.pass);
  fs.writeFileSync(path.join(OUT, 'v26-result.json'), JSON.stringify({ total: results.length, passed: results.length - failed.length, failed: failed.length, results }, null, 2));
  console.log('v26 RESULT ' + (failed.length ? 'FAIL' : 'PASS') + ' (' + (results.length - failed.length) + '/' + results.length + ')' + (consoleErrors.length ? ' consoleErrors=' + consoleErrors.join(' | ') : ''));
  app.exit(failed.length ? 1 : 0);
}).catch((e) => { console.error('v26 FATAL', e && e.stack || e); app.exit(2); });