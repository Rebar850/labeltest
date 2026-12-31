/* test/shot-v26.js — 截图：外观设置中的花火轮播设置界面 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');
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
    T.S.settings.appearance = { background: 'carousel', opacity: 46, blur: 1, interval: 10, transition: 1.6, effect: 'zoom', carouselIds: ['hanabi','moon','stage','goldfish','park'] };
    T.setTheme('anime');
    await new Promise(r => setTimeout(r, 350));
    T.openAppearanceDialog();
    await new Promise(r => setTimeout(r, 700));
  })()`);
  await sleep(400);
  fs.writeFileSync(path.join(OUT, 'v26-shot-appearance-carousel.png'), (await win.webContents.capturePage()).toPNG());
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });