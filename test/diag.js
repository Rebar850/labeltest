/* 诊断脚本：打开真实 LabelShop 文件，检查尺寸/位置/保存前后差异 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');

const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    width: 1440, height: 900, show: true,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  const { registerIpc } = require(path.join(ROOT, 'ipc.js'));
  registerIpc({ getWin: () => win, launchFile: null });
  win.webContents.on('console-message', (e, lvl, msg) => console.log('[console]', lvl, e.message || msg));
  await win.loadFile(path.join(ROOT, 'app', 'index.html'));
  await new Promise((r) => setTimeout(r, 1500));
  console.log('typeof __labeltest:', await win.webContents.executeJavaScript('typeof window.__labeltest'));
  const js = (code) => win.webContents.executeJavaScript(code, true);

  // 暴露诊断：按路径打开
  await js(`window.__diagOpen = async (p) => {
    const r = await lt.readFile(p);
    if (!r.ok) return { ok: false, err: r.error };
    const doc = LabelLSDX.parse(r.data, p.split(/[\\\\/]/).pop());
    window.__labeltest.S.doc = doc; window.__labeltest.S.path = p; window.__labeltest.S.docName = p.split(/[\\\\/]/).pop();
    window.__labeltest.S.selected = []; window.__labeltest.S.savedXml = doc.serialize(); window.__labeltest.S.dirty = false;
    window.__labeltest.refreshAll(); window.__labeltest.fitView();
    return { ok: true };
  }; true`);

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const raw = fs.readFileSync(f, 'utf8');
    const r = await js(`(async () => {
      const o = await window.__diagOpen(${JSON.stringify(f)});
      if (!o.ok) return o;
      const T = window.__labeltest; const d = T.S.doc;
      const els = d.objectEls().map((el) => {
        const b = LabelRender.boxOf(el);
        let txt = '';
        const vid = d.varIdOfObj(el.getAttribute('id'));
        if (vid != null) txt = d.varText(vid);
        return { id: el.getAttribute('id'), type: el.getAttribute('type'), b, txt: txt.slice(0, 30), noprint: el.getAttribute('noprint'), lock: el.getAttribute('lock') };
      });
      return { ok: true, size: d.labelSize(), page: d.pageEl().outerHTML, label: d.labelEl().outerHTML, paper: d.paperInfo(), fmt: d.labelFormatInfo(), els };
    })()`);
    console.log('=== FILE ' + f);
    console.log(JSON.stringify(r, null, 1));
    if (r.ok) {
      const ser = await js(`window.__labeltest.S.doc.serialize()`);
      const s1 = raw.replace(/\r\n/g, '\n').trim();
      const s2 = ser.replace(/\r\n/g, '\n').trim();
      console.log('原文件长度=', s1.length, ' 序列化长度=', s2.length, ' 完全一致=', s1 === s2);
      if (s1 !== s2) {
        const l1 = s1.split('\n'), l2 = s2.split('\n');
        let shown = 0; const max = Math.min(l1.length, l2.length);
        let firstDiff = -1;
        for (let k = 0; k < max; k++) {
          if (l1[k] !== l2[k]) {
            if (firstDiff < 0) firstDiff = k;
            if (shown < 12) {
              const a = l1[k].trim(), b = l2[k].trim();
              console.log('DIFF L' + (k + 1) + '\n  orig: ' + a.slice(0, 260) + '\n  ser : ' + b.slice(0, 260));
              shown++;
            }
          }
        }
        if (l1.length !== l2.length) console.log('行数不同 orig=' + l1.length + ' ser=' + l2.length + ' firstDiffLine=' + (firstDiff + 1));
        fs.writeFileSync(path.join(OUT, 'diag-' + i + '-orig.lsdx'), raw, 'utf8');
        fs.writeFileSync(path.join(OUT, 'diag-' + i + '-ser.lsdx'), ser, 'utf8');
      }
      for (let k = 0; k < 3; k++) { await new Promise((r) => setTimeout(r, 300)); try { const img = await win.webContents.capturePage(); fs.writeFileSync(path.join(OUT, 'diag-' + i + '.png'), img.toPNG()); break; } catch (e) {} }
    }
  }
  app.quit();
}).catch((e) => { console.error(e); app.quit(); });