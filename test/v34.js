/*
 * test/v34.js — v3.6.0 界面语言（简体中文默认 / English）
 * 验证：默认中文；设置中切换 English 后菜单模板、工具栏、面板、状态栏、设置/属性/标签格式/系统选项/帮助/关于/打印预览等对话框、
 * 右键菜单、提示、原生对话框文案均为英文，且界面无残留中文；取消不改变语言；切回中文恢复；语言设置本机持久化。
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
  const { buildMenuTemplate } = require(path.join(ROOT, 'menu.js'));
  const zhLabels = [];
  const enLabels = [];
  (function flat(items, arr) { for (const it of items) { if (it.label) arr.push(it.label); if (it.submenu) flat(it.submenu, arr); } })(buildMenuTemplate('zh', { send: () => {}, editDispatch: () => {} }), zhLabels);
  (function flat(items, arr) { for (const it of items) { if (it.label) arr.push(it.label); if (it.submenu) flat(it.submenu, arr); } })(buildMenuTemplate('en', { send: () => {}, editDispatch: () => {} }), enLabels);
  check('原生菜单模板默认中文（顶部菜单中英双语）', zhLabels.includes('文件/File(&F)') && zhLabels.includes('工具/Tools(&T)') && zhLabels.includes('设置/Settings（语言 / 主题 / 背景）...') && zhLabels.includes('关于 labeltest'), zhLabels.slice(0, 4).join(' / '));
  check('原生菜单模板英文完整且无中文', enLabels.includes('&File') && enLabels.includes('Settings (Language / Theme / Background)...') && enLabels.includes('About labeltest') && !enLabels.some((s) => /[\u4e00-\u9fff]/.test(s)), enLabels.filter((s) => /[\u4e00-\u9fff]/.test(s)).join(','));

  const consoleErrors = [];
  const langEvents = [];
  const win = new BrowserWindow({ width: 1440, height: 900, show: true, backgroundColor: '#eef2f7', webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.webContents.on('console-message', (e) => { if (e && e.level === 'error') { consoleErrors.push(String(e.message || '')); console.log('CONSOLE_ERR ' + String(e.message || '')); } });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null, onLanguage: (l) => langEvents.push(l) });
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 800));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await js(`(() => { try { ['labeltest.theme','labeltest.settings','labeltest.recent','labeltest.lastDir'].forEach(k => localStorage.removeItem(k)); } catch(e) {} })()`);
  await win.webContents.reload();
  await sleep(1000);

  // 公共辅助：扫描残留中文 + 模拟画布操作
  await js(`(() => {
    const SKIP = /^(SCRIPT|STYLE|CANVAS|TEXTAREA|INPUT|NOSCRIPT)$/;
    function visible(el) {
      if (!el || !el.isConnected) return false;
      if (el.closest && el.closest('.hidden')) return false;
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
    }
    window.__scanZh = function (root) {
      const bad = [];
      root = root || document.body;
      function add(kind, text, el) {
        const s = String(text || '').trim();
        if (!/[\u4e00-\u9fff]/.test(s)) return;
        if (bad.length < 80) bad.push({ kind, text: s.slice(0, 90), tag: el && el.tagName || '', cls: String(el && el.className || '').slice(0, 50), id: el && el.id || '' });
      }
      function walk(n) {
        if (!n) return;
        if (n.nodeType === 3) {
          const p = n.parentElement;
          if (!p || p.closest('[data-no-i18n]') || SKIP.test(p.tagName || '') || !visible(p)) return;
          add('text', n.nodeValue, p);
          return;
        }
        if (n.nodeType !== 1) return;
        if (n.hasAttribute && n.hasAttribute('data-no-i18n')) return;
        if (visible(n)) {
          ['title', 'placeholder', 'aria-label', 'alt'].forEach((a) => { if (n.hasAttribute(a)) add('@' + a, n.getAttribute(a), n); });
        }
        if (SKIP.test(n.tagName || '')) return;
        for (const c of n.childNodes) walk(c);
      }
      walk(root);
      return bad;
    };
    window.__t = {
      cv: document.getElementById('cv'),
      fire(type, x, y, extra) { this.cv.dispatchEvent(new PointerEvent(type, Object.assign({ clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, bubbles: true, cancelable: true }, extra || {}))); },
      toClient(lx, ly) { const T = window.__labeltest; const r = this.cv.getBoundingClientRect(); const s = LabelRender.sheetInfo(T.S.doc); const ppm = 8 * T.S.zoomPct / 100, pad = T.WORK_PAD / 100; return { x: r.left + (pad + (s.pageLeft + lx) / 100) * ppm, y: r.top + (pad + (s.pageTop + ly) / 100) * ppm }; },
      async cmd(id) { await window.__labeltest.handleCommand(id); },
      modalBtn(i) { const bs = document.querySelectorAll('#modalFoot .btn'); if (bs[i]) bs[i].click(); },
      modalPrimary() { const b = document.querySelector('#modalFoot .btn.primary'); if (b) b.click(); },
      modalTitle() { return document.getElementById('modalTitle').textContent; },
      modalOpen() { return !document.getElementById('modalMask').classList.contains('hidden'); },
      sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
    };
    1;
  })()`);

  // ---------- 1. 默认中文 ----------
  let r = await js(`(() => {
    const T = window.__labeltest;
    const btn = document.querySelector('[data-cmd="options.appearance"]');
    return {
      lang: T.S.settings.lang, htmlLang: document.documentElement.lang,
      newBtn: document.querySelector('[data-cmd="file.new"]').textContent,
      setBtn: btn && btn.textContent, leftH: document.querySelector('#left .panel-h, #left .pane-h, #left .panel-title') ? document.querySelector('#left .panel-h, #left .pane-h, #left .panel-title').textContent : '',
      title: document.title, zhBad: window.__scanZh().length,
      bodyText: document.body.innerText.slice(0, 200)
    };
  })()`);
  check('全新设置默认中文（lang=zh / html lang=zh-CN）', r.lang === 'zh' && r.htmlLang === 'zh-CN', JSON.stringify([r.lang, r.htmlLang]));
  check('默认工具栏与设置按钮为中文', r.newBtn.includes('新建') && r.setBtn.includes('设置') && r.title.includes('未命名.lsdx'), JSON.stringify([r.newBtn, r.setBtn, r.title]));
  check('启动时向主进程同步默认中文', langEvents.length >= 1 && langEvents[langEvents.length - 1] === 'zh', JSON.stringify(langEvents));

  // ---------- 2. 设置对话框：语言选项存在、默认中文、位置在设置内 ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t;
    await t.cmd('options.appearance'); await t.sleep(80);
    const sel = document.getElementById('apLang');
    const out = { title: t.modalTitle(), open: t.modalOpen(), hasSel: !!sel, val: sel && sel.value,
      opts: sel ? Array.from(sel.options).map(o => [o.value, o.textContent]) : [],
      langSectionFirst: !!(document.querySelector('#modalBody .ap-section') && document.querySelector('#modalBody .ap-section').id === 'apLangSection'),
      heading: document.querySelector('#apLangSection .ap-h') ? document.querySelector('#apLangSection .ap-h').childNodes[0].textContent.trim() : '' };
    const zhInModal = window.__scanZh(document.getElementById('modalBox'));
    out.modalZh = zhInModal.length;
    // 取消不应改变语言
    if (sel) sel.value = 'en';
    t.modalBtn(1); await t.sleep(80);
    out.afterCancel = { lang: T.S.settings.lang, newBtn: document.querySelector('[data-cmd="file.new"]').textContent, modalOpen: t.modalOpen() };
    return out;
  })()`);
  check('设置对话框包含“界面语言”且位于最上方（中文标题为 设置/Settings）', r.title === '设置/Settings' && r.hasSel && r.heading === '界面语言' && r.langSectionFirst, JSON.stringify([r.title, r.heading, r.hasSel]));
  check('语言选项：中文（默认）+ English，默认选中中文', r.val === 'zh' && r.opts.length === 2 && r.opts[0][0] === 'zh' && r.opts[0][1] === '中文（默认）' && r.opts[1][0] === 'en' && r.opts[1][1] === 'English', JSON.stringify(r.opts));
  check('中文模式下设置对话框保持中文', r.modalZh > 0, JSON.stringify(r.modalZh));
  check('设置里选 English 后点取消：语言不变', r.afterCancel.lang === 'zh' && r.afterCancel.newBtn.includes('新建') && !r.afterCancel.modalOpen, JSON.stringify(r.afterCancel));

  // ---------- 3. 设置中切换 English 并保存 ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t;
    await t.cmd('options.appearance'); await t.sleep(60);
    document.getElementById('apLang').value = 'en';
    t.modalPrimary(); await t.sleep(160);
    const btn = document.querySelector('[data-cmd="options.appearance"]');
    let saved = {}; try { saved = JSON.parse(localStorage.getItem('labeltest.settings') || '{}'); } catch (_) {}
    return {
      modalOpen: t.modalOpen(), lang: T.S.settings.lang, savedLang: saved.lang, htmlLang: document.documentElement.lang,
      newBtn: document.querySelector('[data-cmd="file.new"]').textContent,
      openBtn: document.querySelector('[data-cmd="file.open"]').textContent,
      saveBtn: document.querySelector('[data-cmd="file.save"]').textContent,
      setBtn: btn && btn.textContent, setTitle: btn && btn.title,
      title: document.title, toast: document.getElementById('toast').textContent,
      leftText: document.getElementById('left').innerText.slice(0, 120),
      rightText: document.getElementById('right').innerText.replace(/\\s+/g, ' ').slice(0, 600),
      statusText: document.getElementById('statusbar').innerText.slice(0, 140),
      tbFormat: (' ' + document.getElementById('fmtControls').innerText + ' ' + Array.from(document.querySelectorAll('#fmtControls [title]')).map(e => e.title).join(' ')).replace(/\\s+/g, ' ').slice(0, 900),
      tbArrange: document.getElementById('tbArrange').innerText.replace(/\\s+/g, ' ').slice(0, 240),
      zhBad: window.__scanZh()
    };
  })()`);
  check('保存 English 后立即切换并持久化（lang=en / html=en）', r.lang === 'en' && r.savedLang === 'en' && r.htmlLang === 'en' && !r.modalOpen, JSON.stringify([r.lang, r.savedLang, r.htmlLang]));
  check('工具栏切换为英文', r.newBtn === 'New' && r.openBtn === 'Open' && r.saveBtn === 'Save' && r.setBtn === 'Settings' && r.setTitle.startsWith('Settings:'), JSON.stringify([r.newBtn, r.openBtn, r.saveBtn, r.setBtn, r.setTitle]));
  check('文档标题与保存提示切换为英文', r.title === 'Untitled.lsdx - labeltest' && r.toast === 'Settings saved', JSON.stringify([r.title, r.toast]));
  check('左右面板、状态栏、格式/对齐工具栏为英文', /Label Data Variables/.test(r.leftText) && /Label Format/.test(r.rightText) && /Object Properties/.test(r.rightText) && /Document Info/.test(r.rightText) && /Label: 40\.0 × 30\.0 mm/.test(r.statusText) && /Font/.test(r.tbFormat) && /Bold/.test(r.tbFormat) && /Properties/.test(r.tbFormat) && /Align Objects/.test(r.tbArrange), JSON.stringify([r.leftText.slice(0, 60), r.rightText.slice(0, 100), r.statusText.slice(0, 60), r.tbFormat.slice(0, 90), r.tbArrange.slice(0, 50)]));
  check('主界面英文模式下无残留中文', r.zhBad.length === 0, JSON.stringify(r.zhBad.slice(0, 8)));
  check('切换后向主进程同步英文', langEvents[langEvents.length - 1] === 'en', JSON.stringify(langEvents));

  // ---------- 4. 属性对话框（文字 / 条码） ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t;
    await t.cmd('tools.text'); let p = t.toClient(700, 600); t.fire('pointerdown', p.x, p.y); t.fire('pointerup', p.x, p.y, { buttons: 0 }); await t.sleep(60);
    if (document.querySelector('.tb-row [data-cmd="tools.select"]')) await t.cmd('tools.select');
    T.openPropsDialog(); await t.sleep(100);
    const zh = window.__scanZh(document.getElementById('modalBox'));
    const tabScans = [];
    for (const tab of document.querySelectorAll('#modalBody .dlg-tab')) {
      tab.click(); await t.sleep(30);
      tabScans.push({ tab: tab.textContent, zh: window.__scanZh(document.getElementById('modalBox')), text: document.getElementById('modalBody').innerText.slice(0, 500) });
    }
    const textDlg = { title: t.modalTitle(), zh: tabScans.reduce((a, x) => a.concat(x.zh), zh),
      tabs: tabScans.map(x => x.tab), tabText: tabScans.map(x => x.text.slice(0, 500)),
      activeTab: (document.querySelector('#modalBody .dlg-tab.active') || {}).textContent || '',
      bodyText: document.getElementById('modalBody').innerText.slice(0, 160) };
    t.modalBtn(1); await t.sleep(60);
    await t.cmd('tools.barcode'); p = t.toClient(1400, 700); t.fire('pointerdown', p.x, p.y); t.fire('pointerup', p.x, p.y, { buttons: 0 }); await t.sleep(80);
    if (document.querySelector('.tb-row [data-cmd="tools.select"]')) await t.cmd('tools.select');
    T.S.selected = [T.S.doc.objects().filter(o => o.type === 'drawbarcode').slice(-1)[0].id]; T.refreshAll();
    T.openPropsDialog(); await t.sleep(100);
    const bTabScans = [];
    for (const tab of document.querySelectorAll('#modalBody .dlg-tab')) {
      tab.click(); await t.sleep(30);
      bTabScans.push({ tab: tab.textContent, zh: window.__scanZh(document.getElementById('modalBox')), text: document.getElementById('modalBody').innerText.slice(0, 500) });
    }
    const barDlg = { title: t.modalTitle(), zh: bTabScans.reduce((a, x) => a.concat(x.zh), []), tabs: bTabScans.map(x => x.tab), tabText: bTabScans.map(x => x.text.slice(0, 120)), bodyText: bTabScans.map(x => x.text).join(' ').slice(0, 260) };
    t.modalBtn(1); await t.sleep(60);
    // 图形（矩形）属性各选项卡
    await t.cmd('tools.rect'); p = t.toClient(900, 900); t.fire('pointerdown', p.x, p.y); t.fire('pointerup', p.x, p.y, { buttons: 0 }); await t.sleep(80);
    if (document.querySelector('.tb-row [data-cmd="tools.select"]')) await t.cmd('tools.select');
    T.S.selected = [T.S.doc.objects().filter(o => o.type === 'drawrect').slice(-1)[0].id]; T.refreshAll();
    T.openPropsDialog(); await t.sleep(100);
    const sTabScans = [];
    for (const tab of document.querySelectorAll('#modalBody .dlg-tab')) {
      tab.click(); await t.sleep(30);
      sTabScans.push({ tab: tab.textContent, zh: window.__scanZh(document.getElementById('modalBox')), text: document.getElementById('modalBody').innerText.slice(0, 500) });
    }
    const shapeDlg = { title: t.modalTitle(), zh: sTabScans.reduce((a, x) => a.concat(x.zh), []), tabs: sTabScans.map(x => x.tab), tabText: sTabScans.map(x => x.text.slice(0, 120)) };
    t.modalBtn(1); await t.sleep(60);
    // 右键菜单
    const b = T.S.doc.objects().filter(o => o.type === 'drawbarcode').slice(-1)[0];
    const bb = LabelRender.boxOf(b.el);
    const cp = t.toClient((bb.left + bb.right) / 2, (bb.top + bb.bottom) / 2);
    t.cv.dispatchEvent(new MouseEvent('contextmenu', { clientX: cp.x, clientY: cp.y, button: 2, bubbles: true, cancelable: true }));
    await t.sleep(100);
    const ctxEl = document.querySelector('.ctx-menu');
    const ctx = { exists: !!ctxEl, text: ctxEl ? ctxEl.innerText.replace(/\\s+/g, ' ').slice(0, 160) : '', zh: ctxEl ? window.__scanZh(ctxEl) : ['missing'] };
    document.body.click(); await t.sleep(40);
    return { textDlg, barDlg, ctx };
  })()`);
  check('文字属性对话框英文（标题/常规+文字选项卡/无残留中文）', /^Object Properties — Text #\d+$/.test(r.textDlg.title) && r.textDlg.zh.length === 0 && /Text Content/.test(r.textDlg.tabText[0] || '') && r.textDlg.tabs.join(',') === 'General,Text' && /Circular Text/.test(r.textDlg.tabText[1] || '') && /Text Type/.test(r.textDlg.tabText[1] || ''), JSON.stringify({ title: r.textDlg.title, zh: r.textDlg.zh, tabs: r.textDlg.tabs }));
  check('条码属性对话框英文（标题/文案/无残留中文）', /^Object Properties — Barcode #\d+$/.test(r.barDlg.title) && r.barDlg.zh.length === 0 && /Barcode Characters/.test(r.barDlg.bodyText), JSON.stringify(r.barDlg));
  check('右键菜单英文且无残留中文', r.ctx.exists && r.ctx.zh.length === 0 && /Properties/.test(r.ctx.text) && /Center H/.test(r.ctx.text) && /Paper Top/.test(r.ctx.text), JSON.stringify(r.ctx));

  // ---------- 5. 标签格式 / 系统选项 / 帮助 / 关于 / 条幅 / 打印预览对话框 ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t;
    async function scanOpen(openFn, btnIdx) {
      await openFn(); await t.sleep(100);
      const out = { title: t.modalTitle(), zh: window.__scanZh(document.getElementById('modalBox')), text: document.getElementById('modalBox').innerText.replace(/\\s+/g, ' ').slice(0, 700) };
      t.modalBtn(btnIdx == null ? 0 : btnIdx); await t.sleep(70);
      out.closed = !t.modalOpen();
      return out;
    }
    const out = {};
    out.labelFormat = await scanOpen(() => T.handleCommand('file.labelFormat'), 1);
    out.system = await scanOpen(() => T.openSystemOptionsDialog(), 1);
    out.help = await scanOpen(() => T.openHelpDialog(), 0);
    out.about = await scanOpen(() => T.openAboutDialog(), 0);
    out.streamer = await scanOpen(() => T.openStreamerDialog(), 1);
    out.printPreview = await scanOpen(() => T.handleCommand('file.printPreview'), 1);
    return out;
  })()`);
  check('标签格式对话框英文且无残留中文', /Label Format Settings/.test(r.labelFormat.title) && r.labelFormat.zh.length === 0 && /Paper/.test(r.labelFormat.text), JSON.stringify(r.labelFormat));
  check('系统选项对话框英文且无残留中文', /System Options/.test(r.system.title) && r.system.zh.length === 0, JSON.stringify(r.system));
  check('帮助对话框英文且无残留中文', /Help/.test(r.help.title) && r.help.zh.length === 0 && /Shortcut/.test(r.help.text), JSON.stringify(r.help));
  check('关于对话框英文且无残留中文（含 v3.6.1）', /About/.test(r.about.title) && r.about.zh.length === 0 && /v3\.6\.1/.test(r.about.text), JSON.stringify(r.about));
  check('新建条幅对话框英文且无残留中文', /Banner/.test(r.streamer.title) && r.streamer.zh.length === 0, JSON.stringify(r.streamer));
  check('打印预览对话框英文且无残留中文', /Print Preview/.test(r.printPreview.title) && r.printPreview.zh.length === 0, JSON.stringify(r.printPreview));

  // ---------- 6. 动态提示 / 状态栏 / 设置对话框重新打开为英文 ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t;
    await t.cmd('edit.undo'); await t.sleep(30); const undoToast = document.getElementById('toast').textContent;
    await t.cmd('edit.redo'); await t.sleep(30); const redoToast = document.getElementById('toast').textContent;
    T.S.selected = T.S.doc.objects().map(o => o.id); T.refreshAll(); await t.sleep(40);
    const statusSel = document.getElementById('statusbar').innerText;
    const panelSel = document.getElementById('propPanel').innerText.slice(0, 180);
    T.S.selected = []; T.refreshAll(); await t.sleep(40);
    await t.cmd('options.appearance'); await t.sleep(80);
    const setDlg = { title: t.modalTitle(), val: document.getElementById('apLang').value, opts: Array.from(document.getElementById('apLang').options).map(o => [o.value, o.textContent]), zh: window.__scanZh(document.getElementById('modalBox')), text: document.getElementById('modalBox').innerText.slice(0, 260) };
    t.modalBtn(1); await t.sleep(60);
    return { undoToast, redoToast, statusSel, panelSel, setDlg };
  })()`);
  check('撤消/恢复提示为英文', r.undoToast === 'Undone' && r.redoToast === 'Redone', JSON.stringify([r.undoToast, r.redoToast]));
  check('多选状态与快速属性面板为英文且无残留中文', /objects selected|Selected:/.test(r.statusSel) && /objects selected|object selected/.test(r.panelSel) && !/[\u4e00-\u9fff]/.test(r.statusSel) && !/[\u4e00-\u9fff]/.test(r.panelSel), JSON.stringify([r.statusSel.slice(0, 70), r.panelSel.slice(0, 70)]));
  check('英文模式下再次打开设置对话框为英文且仍选中 English', r.setDlg.title === 'Settings' && r.setDlg.val === 'en' && r.setDlg.opts[0][1] === 'Chinese (Default)' && r.setDlg.zh.length === 0 && /Interface Language/.test(r.setDlg.text), JSON.stringify(r.setDlg));

  // ---------- 6b. 动态提示文案 / 最近文件菜单 / 视图切换提示 ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t, I = window.LabelI18N;
    const samples = [
      '已删除 2 个对象；1 个已锁定对象未删除（Ctrl+L 解锁）', '已剪切 3 个对象', '已复制 2 个对象（Ctrl+V 粘贴）', '已粘贴 2 个对象', '已旋转 +90°',
      '已选 1 张 · 每张停留 45 秒 · 过渡 1.6 秒（仅 1 张时不轮换）', '已选 5 张 · 每张停留 45 秒 · 过渡 1 秒', '45 秒',
      '条码 #3 内容为空', '条码 #5：EAN-13 需要 12 位（自动补校验位）或 13 位数字', '条码 #7：Code39 不支持字符：a（支持 0-9 A-Z 及 - . 空格 $ / + %）',
      '界面样式：二次元·花火', '已打开 2 个标签页，1 个失败：xx', '已打开：C:\\\\a.lsdx', '已导出 PNG：C:\\\\a.png（50.0 × 30.0 mm @300dpi）',
      '打印任务已提交（共 2 页）', '导出条码图片：成功 2 个，失败 1 个（err）', '“Untitled.lsdx”有未保存的修改，是否保存？',
      '标签: 50.0 × 30.0 mm ｜ 纸张: 60.0 × 40.0 mm（2 列 × 1 行拼版 120.0 × 40.0 mm）[视图旋转 90°]',
      '选中: 文字 #3  X=1.00 Y=2.00 W=3.00 H=4.00 mm', '对象属性 — 条码 #33', '文字 #3 → 变量 #5', '文字 #3（双击打开属性）', '变量 #2', '文字内容（变量 #2）',
      '码制：Code 128', '版本 12', '汉信码（本版本暂不支持生成）', '已选 2 个对象', '2 个对象 / 1 个变量', '1 列 × 1 行', '1 个对象 / 1 个变量',
      '纸张（标签纸）：60.0 × 40.0 mm · 自定义 · 独立于标签', '圆角外框：显示', '对象附加说明：隐藏', '已清除最近打开记录'
    ];
    const trans = samples.map(s => [s, I.translate(s)]);
    const badTrans = trans.filter(x => /[\\u4e00-\\u9fff]/.test(x[1]));
    // 最近文件菜单
    T.rememberRecent('C:\\\\temp\\\\label-a.lsdx'); T.toggleRecentMenu(); await t.sleep(40);
    const rm = document.getElementById('recentMenu');
    const recent = { zh: window.__scanZh(rm), text: rm.innerText.replace(/\\s+/g, ' ') };
    T.toggleRecentMenu(); await t.sleep(20);
    // 视图开关提示（直接走命令，验证 toast 翻译）
    await t.cmd('view.toggleGrid'); await t.sleep(20); const gridToast = document.getElementById('toast').textContent;
    await t.cmd('view.toggleGrid'); await t.sleep(20); const gridToast2 = document.getElementById('toast').textContent;
    await t.cmd('view.toggleBorder'); await t.sleep(20); const borderToast = document.getElementById('toast').textContent;
    await t.cmd('view.toggleBorder'); await t.sleep(20);
    await t.cmd('view.toggleObjInfo'); await t.sleep(20); const objToast = document.getElementById('toast').textContent;
    await t.cmd('view.toggleObjInfo'); await t.sleep(20);
    await t.cmd('view.toggleRulers'); await t.sleep(20); const rulerToast = document.getElementById('toast').textContent;
    await t.cmd('view.toggleRulers'); await t.sleep(20);
    return { badTrans, recent, gridToast, gridToast2, borderToast, objToast, rulerToast };
  })()`);
  check('动态提示文案全部可译（典型样例无残留中文）', r.badTrans.length === 0, JSON.stringify(r.badTrans.slice(0, 5)));
  check('最近文件菜单英文且无残留中文', r.recent.zh.length === 0 && /Clear Recent/.test(r.recent.text), JSON.stringify(r.recent));
  check('视图开关提示为英文（Shown / Hidden 成对）', r.gridToast === 'Grid: Shown' && r.gridToast2 === 'Grid: Hidden' && /^Rounded border: (Shown|Hidden)$/.test(r.borderToast) && /^Object notes: (Shown|Hidden)$/.test(r.objToast) && /^Rulers: (Shown|Hidden)$/.test(r.rulerToast), JSON.stringify([r.gridToast, r.gridToast2, r.borderToast, r.objToast, r.rulerToast]));

  // ---------- 7. 切回中文并验证恢复 ----------
  r = await js(`(async () => {
    const T = window.__labeltest, t = window.__t;
    await t.cmd('options.appearance'); await t.sleep(60);
    document.getElementById('apLang').value = 'zh'; t.modalPrimary(); await t.sleep(140);
    const btn = document.querySelector('[data-cmd="options.appearance"]');
    return { lang: T.S.settings.lang, htmlLang: document.documentElement.lang, newBtn: document.querySelector('[data-cmd="file.new"]').textContent, setBtn: btn.textContent, title: document.title, leftText: document.getElementById('left').innerText.slice(0, 80), toast: document.getElementById('toast').textContent, zhBad: window.__scanZh().length };
  })()`);
  check('切回中文后界面恢复中文（设置按钮/标题恢复中英双语）', r.lang === 'zh' && r.htmlLang === 'zh-CN' && r.newBtn === '新建' && r.setBtn === '设置/Settings' && /对象列表/.test(r.leftText) && /未命名\.lsdx/.test(r.title) && r.toast === '外观设置已保存' && r.zhBad > 0, JSON.stringify(r));

  // ---------- 8. 持久化：英文保存后重新加载仍为英文 ----------
  await js(`(async () => { const T = window.__labeltest; T.applyLanguage('en'); T.saveSettings(); })()`);
  await win.webContents.reload();
  await sleep(1000);
  r = await js(`(() => { const T = window.__labeltest; return { lang: T.S.settings.lang, htmlLang: document.documentElement.lang, newBtn: document.querySelector('[data-cmd="file.new"]').textContent, title: document.title, leftText: document.getElementById('left').innerText.slice(0, 90) }; })()`);
  check('语言设置持久化：刷新后保持 English', r.lang === 'en' && r.htmlLang === 'en' && r.newBtn === 'New' && r.title === 'Untitled.lsdx - labeltest' && /Label Data Variables/.test(r.leftText) && !/[\u4e00-\u9fff]/.test(r.leftText), JSON.stringify(r));
  check('无渲染错误（console error）', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));

  const passed = results.filter((x) => x.pass).length;
  console.log('RESULT ' + passed + '/' + results.length);
  fs.writeFileSync(path.join(OUT, 'v34-result.json'), JSON.stringify({ passed, total: results.length, results }, null, 2));
  // 清理测试留下的语言设置，避免影响同一测试 profile 下的其他套件
  await js(`(() => { try { localStorage.removeItem('labeltest.settings'); } catch (e) {} })()`).catch(() => {});
  app.quit();
}).catch((e) => { console.error('FATAL ' + (e && e.stack || e)); app.exit(1); });