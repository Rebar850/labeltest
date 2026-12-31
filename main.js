/*
 * labeltest 桌面版 — Electron 主进程
 * 负责：原生窗口、原生菜单（对标 LabelShop 菜单结构，支持中文/English）、应用生命周期；文件/打印 IPC 见 ipc.js。
 */
const { app, BrowserWindow, Menu, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { registerIpc } = require('./ipc.js');
const { buildMenuTemplate } = require('./menu.js');

let win = null;
let allowClose = false;
let editing = false;
let uiLang = 'zh'; // 默认中文；渲染进程初始化后同步本机保存的语言设置

function argFilePath() {
  const args = process.argv.slice(1);
  for (const a of args) {
    if (/\.(lsdx|xml)$/i.test(a) && fs.existsSync(a)) return a;
  }
  return null;
}

// ---------- 菜单模板（对标 LabelShop 6.37：文件/编辑/查看/排列/工具/选项/帮助） ----------
function buildMenu() {
  const send = (id) => () => { if (win) win.webContents.send('menu', id); };
  const editDispatch = (editCmd) => () => {
    if (!win) return;
    if (editing) { try { win.webContents[editCmd](); } catch (e) {} }
    else win.webContents.send('menu', 'edit.' + editCmd);
  };
  const template = buildMenuTemplate(uiLang, {
    send, editDispatch,
    quit: () => { if (win) win.close(); }
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1120, minHeight: 700,
    title: 'labeltest',
    backgroundColor: '#eef2f7',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.once('ready-to-show', () => { win.show(); });
  win.on('close', (e) => {
    if (allowClose) return;
    e.preventDefault();
    win.webContents.send('menu', 'app.confirmClose');
  });
  win.on('closed', () => { win = null; });
}

// 单实例：已打开软件时，再次双击 .lsdx/.xml 或拖到 exe 图标上，复用现有窗口打开
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.whenReady().then(() => {
    registerIpc({
      getWin: () => win,
      launchFile: argFilePath(),
      onEditing: (v) => { editing = !!v; },
      onLanguage: (lang) => { uiLang = lang === 'en' ? 'en' : 'zh'; buildMenu(); },
      autosaveDir: path.join(app.getPath('userData'), 'autosave'),
      allowAssociation: app.isPackaged,
      assocExe: app.isPackaged ? process.execPath : null
    });
    ipcMain.on('editing', (e, v) => { editing = !!v; });
    ipcMain.on('dirty', (e, v) => { if (win) win.setDocumentEdited && win.setDocumentEdited(!!v); });
    ipcMain.on('close-confirmed', () => { allowClose = true; if (win) win.close(); });
    buildMenu();
    createWindow();
  });

  app.on('second-instance', (e, argv) => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    const p = argv.find((a) => /\.(lsdx|xml)$/i.test(a) && fs.existsSync(a));
    if (p && win) win.webContents.send('open-file', p);
  });

  app.on('window-all-closed', () => { app.quit(); });
}