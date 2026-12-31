/*
 * labeltest 桌面版 — preload：安全桥接主进程能力到编辑器页面
 */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('lt', {
  // Electron 32+ 已移除 File.path，拖拽文件必须通过 webUtils 取真实本地路径
  getFilePath: (file) => {
    try { return webUtils.getPathForFile(file) || (file && file.path) || ''; }
    catch (_) { return (file && file.path) || ''; }
  },
  openDialog: (opts) => ipcRenderer.invoke('dialog:open', opts || {}),
  saveDialog: (opts) => ipcRenderer.invoke('dialog:save', opts),
  openDirDialog: (opts) => ipcRenderer.invoke('dialog:openDir', opts),
  readFile: (p) => ipcRenderer.invoke('fs:read', p),
  readFileBase64: (p) => ipcRenderer.invoke('fs:readBase64', p),
  writeFile: (p, c) => ipcRenderer.invoke('fs:write', p, c),
  writeBuffer: (p, b64) => ipcRenderer.invoke('fs:writeBuffer', p, b64),
  exportPdf: (o) => ipcRenderer.invoke('export:pdf', o),
  printHtml: (o) => ipcRenderer.invoke('print:labels', o),
  onMenu: (cb) => ipcRenderer.on('menu', (e, id) => cb(id)),
  onOpenFile: (cb) => ipcRenderer.on('open-file', (e, p) => cb(p)),
  setEditing: (v) => ipcRenderer.send('editing', v),
  setDirty: (v) => ipcRenderer.send('dirty', v),
  setLanguage: (lang) => ipcRenderer.send('set-language', lang === 'en' ? 'en' : 'zh'),
  confirmClose: () => ipcRenderer.send('close-confirmed'),
  getLaunchFile: () => ipcRenderer.invoke('launch-file'),
  openPath: (p) => ipcRenderer.invoke('shell:openPath', p),
  autosaveWrite: (data) => ipcRenderer.invoke('autosave:write', data).catch(() => ({ ok: false, disabled: true })),
  autosaveRead: () => ipcRenderer.invoke('autosave:read').catch(() => null),
  autosaveClear: () => ipcRenderer.invoke('autosave:clear').catch(() => ({ ok: false })),
  listTemplates: () => ipcRenderer.invoke('templates:list'),
  readTemplate: (fileName) => ipcRenderer.invoke('templates:read', fileName),
  saveTemplate: (o) => ipcRenderer.invoke('templates:save', o),
  deleteTemplate: (fileName) => ipcRenderer.invoke('templates:delete', fileName),
  assocStatus: () => ipcRenderer.invoke('assoc:status').catch(() => ({ supported: false })),
  assocRegister: () => ipcRenderer.invoke('assoc:register').catch((e) => ({ ok: false, error: String(e && e.message || e) }))
});