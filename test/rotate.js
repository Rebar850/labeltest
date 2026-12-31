/*
 * test/rotate.js — 视图旋转 90° 下的坐标映射（点击选中 + 拖动方向）验证
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const results = [];
function check(name, cond, extra) { results.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  → ' + extra : '')); }
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false } });
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') errors.push(e.message); });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 800));
  const r = await win.webContents.executeJavaScript(`(async () => {
    const T = window.__labeltest; const cv = document.getElementById('cv');
    const fire = (type, x, y, extra) => cv.dispatchEvent(new PointerEvent(type, Object.assign({ clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, bubbles: true, cancelable: true }, extra || {})));
    const out = {};
    const si = () => LabelRender.sheetInfo(T.S.doc);
    const toClient0 = (lx, ly) => { const r = cv.getBoundingClientRect(); const s = si(); const ppm = 8 * T.S.zoomPct / 100, pad = T.WORK_PAD / 100; return { x: r.left + (pad + (s.pageLeft + lx) / 100) * ppm, y: r.top + (pad + (s.pageTop + ly) / 100) * ppm }; };
    await T.handleCommand('tools.rect');
    let p = toClient0(1500, 1500); fire('pointerdown', p.x, p.y); fire('pointerup', p.x, p.y, { buttons: 0 });
    T.S.selected = []; T.refreshAll();
    // 旋转视图 90°
    await T.handleCommand('view.rotate90');
    out.viewRotate = T.S.viewRotate;
    const obj = T.S.doc.objects()[0]; const b = LabelRender.boxOf(obj.el); out.before = [b.left, b.top, b.right, b.bottom];
    const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
    // 90° 视图：cssX = r.left + (pad + si.h - (pageTop + ly)) * k ; cssY = r.top + (pad + pageLeft + lx) * k
    const toClient90 = (lx, ly) => { const r = cv.getBoundingClientRect(); const s = si(); const ppm = 8 * T.S.zoomPct / 100, pad = T.WORK_PAD / 100; return { x: r.left + (pad + (s.h - (s.pageTop + ly)) / 100) * ppm, y: r.top + (pad + (s.pageLeft + lx) / 100) * ppm }; };
    p = toClient90(cx, cy);
    fire('pointerdown', p.x, p.y);
    out.selectedAfterClick = T.S.selected.slice();
    // 在 90° 视图中把对象沿标签 +X 拖 100 units、沿 +Y 拖 50 units：
    // 屏幕位移：ΔclientX = -Δly*ppm/100, ΔclientY = Δlx*ppm/100
    const ppm90 = 8 * T.S.zoomPct / 100;
    fire('pointermove', p.x - 0.5 * ppm90, p.y + 1.0 * ppm90);
    fire('pointerup', p.x - 0.5 * ppm90, p.y + 1.0 * ppm90, { buttons: 0 });
    const b2 = LabelRender.boxOf(T.S.doc.objects()[0].el); out.after = [b2.left, b2.top, b2.right, b2.bottom];
    // 恢复并撤销
    await T.handleCommand('view.rotate0');
    out.sizeCanvas = cv.style.width + 'x' + cv.style.height;
    return out;
  })()`, true);
  check('视图旋转 90° 生效', r.viewRotate === 90);
  check('90° 视图下点击对象中心可选中', r.selectedAfterClick.length === 1, JSON.stringify(r.selectedAfterClick));
  check('90° 视图下拖动方向正确（+100 units X, +50 units Y）', r.after[0] === r.before[0] + 100 && r.after[1] === r.before[1] + 50 && r.after[2] === r.before[2] + 100 && r.after[3] === r.before[3] + 50, JSON.stringify([r.before, r.after]));
  check('无 console error', errors.length === 0, errors.join(' | '));
  const failed = results.filter((x) => !x.pass);
  console.log('==== ' + (results.length - failed.length) + '/' + results.length + ' 通过 ====');
  fs.writeFileSync(path.join(__dirname, 'out', 'rotate-result.json'), JSON.stringify({ results }, null, 2));
  app.exit(failed.length ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(3); });