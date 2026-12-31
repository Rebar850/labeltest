/*
 * labeltest — 与编辑器页面交互的 IPC 通道（主窗口与测试进程共用）
 */
const { app, ipcMain, dialog, shell, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function registerIpc(opts) {
  opts = opts || {};
  const getWin = typeof opts.getWin === 'function' ? opts.getWin : () => null;
  let launchFile = opts.launchFile || null;
  const autosaveDir = opts.autosaveDir || null;
  const allowAssociation = !!opts.allowAssociation;
  const assocExe = opts.assocExe || null;
  let uiLang = 'zh'; // 默认中文，由渲染进程启动/切换语言时同步
  const en = () => uiLang === 'en';
  const DIALOG_TEXT = {
    '打开标签模板': 'Open Label Template',
    '选择目录': 'Select Folder',
    '选择条码图片保存目录': 'Choose Barcode Image Folder',
    '另存为': 'Save As',
    '导出 PNG 图片': 'Export PNG Image',
    '导出 PDF': 'Export PDF',
    '导出条码图片': 'Export Barcode Images',
    'PNG 图片': 'PNG Image',
    'PDF 文档': 'PDF Document',
    'LabelShop 模板 (*.lsdx)': 'LabelShop Template (*.lsdx)',
    'XML 文件': 'XML Files',
    'CSV / TSV 数据文件 (*.csv, *.tsv, *.txt)': 'CSV / TSV Data Files (*.csv, *.tsv, *.txt)',
    '导入批量数据': 'Import Batch Data',
    '所有文件': 'All Files'
  };
  function localizeDialog(o) {
    if (!en() || !o) return o;
    const out = Object.assign({}, o);
    if (out.title && DIALOG_TEXT[out.title]) out.title = DIALOG_TEXT[out.title];
    if (out.buttonLabel && DIALOG_TEXT[out.buttonLabel]) out.buttonLabel = DIALOG_TEXT[out.buttonLabel];
    if (Array.isArray(out.filters)) {
      out.filters = out.filters.map((f) => Object.assign({}, f, { name: DIALOG_TEXT[f.name] || f.name }));
    }
    return out;
  }
  ipcMain.on('set-language', (e, lang) => {
    uiLang = lang === 'en' ? 'en' : 'zh';
    if (typeof opts.onLanguage === 'function') { try { opts.onLanguage(uiLang); } catch (_) {} }
  });

  ipcMain.handle('window-action', (e, action) => {
    const win = getWin();
    if (!win) return;
    if (action === 'minimize') win.minimize();
    else if (action === 'maximize') { if (win.isMaximized()) win.unmaximize(); else win.maximize(); }
    else if (action === 'close') win.close();
  });
  ipcMain.handle('launch-file', () => launchFile);

  ipcMain.handle('dialog:open', async (e, o) => {
    const win = getWin();
    // 指定 filters/title 时走通用文件选择（批量 CSV/TSV 等）；否则保持原有标签模板选择行为
    const custom = !!(o && Array.isArray(o.filters));
    const dopt = custom ? {
      title: (o && o.title) || (en() ? 'Open File' : '打开文件'),
      properties: (o && o.multi === false) ? ['openFile'] : ['openFile', 'multiSelections'],
      filters: o.filters
    } : (en() ? {
      title: 'Open Label Template',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'LabelShop Template (*.lsdx)', extensions: ['lsdx'] },
        { name: 'XML Files', extensions: ['xml'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    } : {
      title: '打开标签模板',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'LabelShop 模板 (*.lsdx)', extensions: ['lsdx'] },
        { name: 'XML 文件', extensions: ['xml'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    });
    if (o && o.defaultPath) dopt.defaultPath = o.defaultPath;
    const localized = localizeDialog(dopt);
    const r = await dialog.showOpenDialog(win || undefined, localized);
    return r.canceled ? [] : r.filePaths;
  });
  ipcMain.handle('dialog:save', async (e, o) => {
    const win = getWin();
    const r = await dialog.showSaveDialog(win || undefined, localizeDialog(o || {}));
    return r.canceled ? null : r.filePath;
  });
  ipcMain.handle('dialog:openDir', async (e, o) => {
    const win = getWin();
    const dopt = { title: localizeDialog({ title: (o && o.title) || '选择目录' }).title, properties: ['openDirectory', 'createDirectory'] };
    if (o && o.defaultPath) dopt.defaultPath = o.defaultPath;
    const r = await dialog.showOpenDialog(win || undefined, dopt);
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('fs:read', async (e, p) => {
    try { return { ok: true, data: fs.readFileSync(p, 'utf8') }; }
    catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('fs:readBase64', async (e, p) => {
    try { return { ok: true, data: fs.readFileSync(p).toString('base64') }; }
    catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('fs:write', async (e, p, content) => {
    try { fs.writeFileSync(p, content, 'utf8'); return { ok: true }; }
    catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('fs:writeBuffer', async (e, p, b64) => {
    try { fs.writeFileSync(p, Buffer.from(b64, 'base64')); return { ok: true }; }
    catch (err) { return { ok: false, error: err.message }; }
  });

  // 用隐藏窗口加载打印 HTML
  function makeHiddenWin(html) {
    return new Promise((resolve, reject) => {
      const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } });
      w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).then(() => resolve(w)).catch(reject);
    });
  }
  ipcMain.handle('export:pdf', async (e, o) => {
    let w = null;
    try {
      w = await makeHiddenWin(o.html);
      const buf = await w.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        pageSize: { width: Math.round(o.widthMm * 1000), height: Math.round(o.heightMm * 1000) },
        margins: { marginType: 'none', top: 0, bottom: 0, left: 0, right: 0 }
      });
      fs.writeFileSync(o.filePath, buf);
      return { ok: true, filePath: o.filePath };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    } finally { if (w && !w.isDestroyed()) w.close(); }
  });
  ipcMain.handle('print:labels', async (e, o) => {
    let w = null;
    try {
      w = await makeHiddenWin(o.html);
      return await new Promise((resolve) => {
        w.webContents.print({
          silent: false,
          printBackground: true,
          margins: { marginType: 'none' },
          pageSize: { width: Math.round(o.widthMm * 1000), height: Math.round(o.heightMm * 1000) }
        }, (success, failureReason) => {
          resolve({ ok: success, error: success ? '' : (failureReason || (en() ? 'Print cancelled or failed' : '打印取消或失败')) });
        });
      });
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    } finally { if (w && !w.isDestroyed()) w.close(); }
  });
  ipcMain.handle('shell:openPath', async (e, p) => shell.openPath(p));

  // ---------- 自动保存 / 崩溃恢复（仅主进程传入 autosaveDir 时启用） ----------
  if (autosaveDir) {
    const file = path.join(autosaveDir, 'recovery.json');
    ipcMain.handle('autosave:write', async (e, data) => {
      try {
        fs.mkdirSync(autosaveDir, { recursive: true });
        const tmp = file + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
        fs.renameSync(tmp, file);
        return { ok: true };
      } catch (err) { return { ok: false, error: err.message }; }
    });
    ipcMain.handle('autosave:read', async () => {
      try {
        if (!fs.existsSync(file)) return null;
        return JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch (_) { return null; }
    });
    ipcMain.handle('autosave:clear', async () => {
      try {
        if (fs.existsSync(file)) fs.unlinkSync(file);
        return { ok: true };
      } catch (err) { return { ok: false, error: err.message }; }
    });
  } else {
    // 开发/测试环境未启用自动保存时也注册空响应，避免 preload 调用在控制台报错
    ipcMain.handle('autosave:write', async () => ({ ok: false, disabled: true }));
    ipcMain.handle('autosave:read', async () => null);
    ipcMain.handle('autosave:clear', async () => ({ ok: false, disabled: true }));
  }

  // ---------- Windows 当前用户文件关联（.lsdx） ----------
  function regReadDefault(key) {
    if (process.platform !== 'win32') return '';
    const r = spawnSync('reg', ['query', key, '/ve'], { encoding: 'utf8', windowsHide: true });
    if (r.status !== 0 || !r.stdout) return '';
    const lines = String(r.stdout).split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const idx = lines[i].indexOf('REG_SZ');
      if (idx >= 0) return lines[i].slice(idx + 6).trim();
    }
    return '';
  }
  function assocStatusObj() {
    if (!allowAssociation || !assocExe || process.platform !== 'win32') {
      return { supported: false, registered: false, exe: assocExe || '' };
    }
    const base = 'HKCU\\Software\\Classes\\';
    const progId = 'labeltest.lsdx';
    const extVal = regReadDefault(base + '.lsdx');
    const cmd = regReadDefault(base + progId + '\\shell\\open\\command');
    return {
      supported: true,
      exe: assocExe,
      progId,
      extProgId: extVal,
      command: cmd,
      registered: extVal.toLowerCase() === progId && cmd.toLowerCase().indexOf(assocExe.toLowerCase()) >= 0
    };
  }
  ipcMain.handle('assoc:status', async () => assocStatusObj());
  ipcMain.handle('assoc:register', async () => {
    if (!allowAssociation || !assocExe || process.platform !== 'win32') {
      return { ok: false, error: en() ? 'Writing file associations is only supported in the packaged labeltest build' : '仅打包版 labeltest 支持写入文件关联' };
    }
    if (!fs.existsSync(assocExe)) return { ok: false, error: (en() ? 'labeltest.exe not found: ' : '找不到 labeltest.exe：') + assocExe };
    const base = 'HKCU\\Software\\Classes\\';
    const progId = 'labeltest.lsdx';
    const entries = [
      [base + '.lsdx', '/ve', '/d', progId, '/f'],
      [base + progId, '/ve', '/d', en() ? 'labeltest Label Template' : 'labeltest 标签模板', '/f'],
      [base + progId + '\\DefaultIcon', '/ve', '/d', '"' + assocExe + '",0', '/f'],
      [base + progId + '\\shell\\open\\command', '/ve', '/d', '"' + assocExe + '" "%1"', '/f']
    ];
    for (let i = 0; i < entries.length; i++) {
      const a = entries[i];
      const r = spawnSync('reg', ['add', a[0]].concat(a.slice(1)), { encoding: 'utf8', windowsHide: true });
      if (r.status !== 0) {
        return { ok: false, error: (r.stderr || r.stdout || (en() ? 'reg add failed' : 'reg add 失败')).trim() };
      }
    }
    const st = assocStatusObj();
    return { ok: !!st.registered, status: st, error: st.registered ? '' : (en() ? 'Verification failed after writing' : '写入后校验失败') };
  });

  // v3.8.0 模板库：用户模板保存在本机 userData/templates
  let templateDir = opts.templateDir || null;
  if (!templateDir) {
    try { templateDir = path.join(app.getPath('userData'), 'templates'); }
    catch (_) { templateDir = path.join(process.cwd(), 'templates'); }
  }
  function ensureTemplateDir() { try { fs.mkdirSync(templateDir, { recursive: true }); } catch (_) {} }
  function safeTemplateName(name) {
    let s = String(name == null ? '' : name).replace(/\.lsdx$/i, '').replace(/[\\/:*?"<>|]/g, '_').replace(/[\x00-\x1f]/g, '').trim().slice(0, 60);
    if (!s || s === '.' || s === '..') s = en() ? 'My Template' : '我的模板';
    return s;
  }
  ipcMain.handle('templates:list', async () => {
    ensureTemplateDir();
    try {
      const names = fs.readdirSync(templateDir).filter((f) => /\.lsdx$/i.test(f));
      const list = names.map((f) => {
        const st = fs.statSync(path.join(templateDir, f));
        return { fileName: f, name: f.replace(/\.lsdx$/i, ''), updatedAt: st.mtimeMs, size: st.size };
      });
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      return { ok: true, list };
    } catch (err) { return { ok: false, error: err.message, list: [] }; }
  });
  ipcMain.handle('templates:read', async (e, fileName) => {
    const safe = path.basename(String(fileName || ''));
    if (!/\.lsdx$/i.test(safe)) return { ok: false, error: 'invalid template file' };
    try {
      const full = path.resolve(path.join(templateDir, safe));
      if (path.dirname(full) !== path.resolve(templateDir)) return { ok: false, error: 'invalid template path' };
      return { ok: true, data: fs.readFileSync(full, 'utf8') };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('templates:save', async (e, o) => {
    ensureTemplateDir();
    try {
      const xml = String((o && o.xml) || '');
      if (!xml.trim()) return { ok: false, error: en() ? 'Template content is empty' : '模板内容为空' };
      const base = safeTemplateName(o && o.name);
      let fileName = base + '.lsdx', n = 2;
      while (fs.existsSync(path.join(templateDir, fileName))) fileName = base + ' (' + (n++) + ').lsdx';
      fs.writeFileSync(path.join(templateDir, fileName), xml, 'utf8');
      return { ok: true, fileName, name: fileName.replace(/\.lsdx$/i, '') };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('templates:delete', async (e, fileName) => {
    const safe = path.basename(String(fileName || ''));
    if (!/\.lsdx$/i.test(safe)) return { ok: false, error: 'invalid template file' };
    try {
      const full = path.resolve(path.join(templateDir, safe));
      if (path.dirname(full) !== path.resolve(templateDir)) return { ok: false, error: 'invalid template path' };
      if (fs.existsSync(full)) fs.unlinkSync(full);
      return { ok: true };
    } catch (err) { return { ok: false, error: err.message }; }
  });

  return { setLaunchFile: (p) => { launchFile = p; } };
}

module.exports = { registerIpc };