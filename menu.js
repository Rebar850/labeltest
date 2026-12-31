/*
 * labeltest — 原生菜单模板（简体中文 / English）
 * 供主进程构建菜单，也便于自动化测试直接校验两套菜单文案。
 */
function buildMenuTemplate(lang, opts) {
  const en = lang === 'en';
  const send = opts.send;
  const editDispatch = opts.editDispatch;
  const quit = opts.quit || (() => {});
  const L = (zh, eng) => (en ? eng : zh);

  return [
    {
      label: L('文件/File(&F)', '&File'), submenu: [
        { label: L('新建标签页(&N)', '&New Tab'), accelerator: 'CommandOrControl+N', click: send('file.newTab') },
        { label: L('新建条幅/飘带(&R)...', 'New &Banner / Streamer...'), click: send('file.newStreamer') },
        { label: L('打开(&O)...', '&Open...'), accelerator: 'CommandOrControl+O', click: send('file.open') },
        { label: L('关闭标签页(&C)', '&Close Tab'), accelerator: 'CommandOrControl+W', click: send('file.close') },
        { type: 'separator' },
        { label: L('保存(&S)', '&Save'), accelerator: 'CommandOrControl+S', click: send('file.save') },
        { label: L('另存为(&A)...', 'Save &As...'), accelerator: 'CommandOrControl+Shift+S', click: send('file.saveAs') },
        { type: 'separator' },
        { label: L('导出 PNG 图片...', 'Export &PNG Image...'), click: send('file.exportPng') },
        { label: L('导出 PDF...', 'Export P&DF...'), click: send('file.exportPdf') },
        { label: L('导出条码图片...', 'Export &Barcode Images...'), accelerator: 'CommandOrControl+E', click: send('file.exportBarcode') },
        { type: 'separator' },
        { label: L('打印预览(&V)', 'Print Pre&view'), click: send('file.printPreview') },
        { label: L('打印(&P)...', '&Print...'), accelerator: 'CommandOrControl+P', click: send('file.print') },
        { type: 'separator' },
        { label: L('标签格式设置(&L)...', 'Label Format Settings (&L)...'), click: send('file.labelFormat') },
        { type: 'separator' },
        { label: L('退出(&X)', 'E&xit'), click: quit }
      ]
    },
    {
      label: L('编辑/Edit(&E)', '&Edit'), submenu: [
        { label: L('撤消(&U)', '&Undo'), accelerator: 'CommandOrControl+Z', click: editDispatch('undo') },
        { label: L('恢复(&R)', '&Redo'), accelerator: 'CommandOrControl+Y', click: editDispatch('redo') },
        { type: 'separator' },
        { label: L('剪切(&T)', 'Cu&t'), accelerator: 'CommandOrControl+X', click: editDispatch('cut') },
        { label: L('复制(&C)', '&Copy'), accelerator: 'CommandOrControl+C', click: editDispatch('copy') },
        { label: L('粘贴(&P)', '&Paste'), accelerator: 'CommandOrControl+V', click: editDispatch('paste') },
        { label: L('删除(&D)', '&Delete'), accelerator: 'Delete', click: editDispatch('delete') },
        { label: L('全选(&A)', 'Select &All'), accelerator: 'CommandOrControl+A', click: editDispatch('selectAll') },
        { type: 'separator' },
        { label: L('属性(&O)...', 'Pr&operties...'), accelerator: 'Alt+Return', click: send('edit.props') }
      ]
    },
    {
      label: L('查看/View(&V)', '&View'), submenu: [
        { label: L('放大', 'Zoom In'), accelerator: 'CommandOrControl+Plus', click: send('view.zoomIn') },
        { label: L('缩小', 'Zoom Out'), accelerator: 'CommandOrControl+-', click: send('view.zoomOut') },
        { label: L('适应宽度', 'Fit Width'), click: send('view.fitWidth') },
        { label: L('适应高度', 'Fit Height'), click: send('view.fitHeight') },
        { label: L('撑满窗口', 'Fit Window'), accelerator: 'CommandOrControl+Alt+0', click: send('view.fit') },
        { type: 'separator' },
        { label: L('显示圆角外框', 'Show Rounded Border'), click: send('view.toggleBorder') },
        { label: L('显示网格', 'Show Grid'), click: send('view.toggleGrid') },
        { label: L('显示对象说明', 'Show Object Notes'), click: send('view.toggleObjInfo') },
        { label: L('显示标尺', 'Show Rulers'), click: send('view.toggleRulers') },
        { type: 'separator' },
        { label: L('标签旋转 → 0°（正常）', 'Label Rotation → 0° (Normal)'), click: send('view.rotate0') },
        { label: L('标签旋转 → 左旋 90°', 'Label Rotation → 90° Left'), click: send('view.rotate90') },
        { label: L('标签旋转 → 180°', 'Label Rotation → 180°'), click: send('view.rotate180') },
        { label: L('标签旋转 → 右旋 90°', 'Label Rotation → 90° Right'), click: send('view.rotate270') }
      ]
    },
    {
      label: L('排列/Arrange(&A)', '&Arrange'), submenu: [
        { label: L('组合', 'Group'), accelerator: 'CommandOrControl+G', click: send('arrange.group') },
        { label: L('取消组合', 'Ungroup'), accelerator: 'CommandOrControl+U', click: send('arrange.ungroup') },
        { label: L('锁定/解锁', 'Lock / Unlock'), accelerator: 'CommandOrControl+L', click: send('arrange.lock') },
        { type: 'separator' },
        {
          label: L('对齐', 'Align'), submenu: [
            { label: L('左齐', 'Align Left'), click: send('arrange.alignLeft') },
            { label: L('右齐', 'Align Right'), click: send('arrange.alignRight') },
            { label: L('顶齐', 'Align Top'), click: send('arrange.alignTop') },
            { label: L('底齐', 'Align Bottom'), click: send('arrange.alignBottom') },
            { label: L('垂直中齐（中心 Y 相同）', 'Align Middle Y (same center Y)'), click: send('arrange.alignMiddleY') },
            { label: L('水平中齐（中心 X 相同）', 'Align Middle X (same center X)'), click: send('arrange.alignCenterX') }
          ]
        },
        {
          label: L('居中 / 靠边', 'Center / Paper Position'), submenu: [
            { label: L('水平居中', 'Center Horizontally'), click: send('arrange.centerH') },
            { label: L('垂直居中', 'Center Vertically'), click: send('arrange.centerV') },
            { label: L('标签顶部', 'Paper Top'), click: send('arrange.dockTop') },
            { label: L('标签左侧', 'Paper Left'), click: send('arrange.dockLeft') },
            { label: L('标签右侧', 'Paper Right'), click: send('arrange.dockRight') },
            { label: L('标签底部', 'Paper Bottom'), click: send('arrange.dockBottom') }
          ]
        },
        {
          label: L('尺寸', 'Size'), submenu: [
            { label: L('水平同宽', 'Same Width'), click: send('arrange.sameW') },
            { label: L('垂直同高', 'Same Height'), click: send('arrange.sameH') },
            { label: L('水平垂直相同', 'Same Size'), click: send('arrange.sameSize') }
          ]
        },
        {
          label: L('间距', 'Spacing'), submenu: [
            { label: L('水平间距相同', 'Distribute Horizontally'), click: send('arrange.spaceH') },
            { label: L('垂直间距相同', 'Distribute Vertically'), click: send('arrange.spaceV') }
          ]
        },
        {
          label: L('旋转', 'Rotate'), submenu: [
            { label: L('左旋 90 度', 'Rotate Left 90°'), click: send('arrange.rotLeft') },
            { label: L('旋转 180 度', 'Rotate 180°'), click: send('arrange.rot180') },
            { label: L('右旋 90 度', 'Rotate Right 90°'), click: send('arrange.rotRight') }
          ]
        },
        {
          label: L('层次', 'Order'), submenu: [
            { label: L('移到最前', 'Bring to Front'), click: send('arrange.front') },
            { label: L('前移一层', 'Bring Forward'), click: send('arrange.forward') },
            { label: L('后移一层', 'Send Backward'), click: send('arrange.backward') },
            { label: L('移到最后', 'Send to Back'), accelerator: 'CommandOrControl+B', click: send('arrange.backmost') }
          ]
        }
      ]
    },
    {
      label: L('工具/Tools(&T)', '&Tools'), submenu: [
        { label: L('选取', 'Select'), click: send('tools.select') },
        { label: L('新建文字', 'New Text'), click: send('tools.text') },
        { label: L('新建条码', 'New Barcode'), click: send('tools.barcode') },
        { label: L('新建直线', 'New Line'), click: send('tools.line') },
        { label: L('新建矩形', 'New Rectangle'), click: send('tools.rect') },
        { label: L('新建椭圆', 'New Ellipse'), click: send('tools.ellipse') },
        { label: L('新建图片...', 'New Picture...'), click: send('tools.picture') },
        { type: 'separator' },
        { label: L('批量数据与打印...', 'Batch Data & Print...'), accelerator: 'CommandOrControl+Shift+B', click: send('tools.batch') },
        { label: L('模板库...', 'Template Library...'), click: send('tools.templates') },
        { label: L('打印历史与重打...', 'Print History & Reprint...'), click: send('tools.history') },
        { label: L('打印前检查...', 'Preflight Check...'), accelerator: 'CommandOrControl+Shift+K', click: send('tools.printCheck') },
        { type: 'separator' },
        { label: L('放大显示比例', 'Zoom In'), click: send('view.zoomIn') },
        { label: L('缩小显示比例', 'Zoom Out'), click: send('view.zoomOut') },
        { label: L('适合窗口', 'Fit Window'), click: send('view.fit') }
      ]
    },
    {
      label: L('选项/Options(&O)', '&Options'), submenu: [
        { label: L('界面样式 → 蓝色', 'Interface Theme → Blue'), click: send('options.theme.blue') },
        { label: L('界面样式 → 黑色', 'Interface Theme → Dark'), click: send('options.theme.dark') },
        { label: L('界面样式 → 银色', 'Interface Theme → Silver'), click: send('options.theme.silver') },
        { label: L('界面样式 → 水绿色', 'Interface Theme → Teal'), click: send('options.theme.teal') },
        { label: L('界面样式 → 二次元·花火', 'Interface Theme → Anime · Hanabi'), click: send('options.theme.anime') },
        { type: 'separator' },
        { label: L('设置/Settings（语言 / 主题 / 背景）...', 'Settings (Language / Theme / Background)...'), click: send('options.appearance') },
        { label: L('系统选项(&S)...', '&System Options...'), click: send('options.system') }
      ]
    },
    {
      label: L('帮助/Help(&H)', '&Help'), submenu: [
        { label: L('快捷键与帮助', 'Shortcuts & Help'), accelerator: 'F1', click: send('help.help') },
        { label: L('关于 labeltest', 'About labeltest'), click: send('help.about') }
      ]
    }
  ];
}

module.exports = { buildMenuTemplate };