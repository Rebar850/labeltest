/*
 * labeltest — 界面语言（简体中文 / English）
 * 默认中文；英文模式下对 DOM 文本与常用属性（title / placeholder / aria-label / alt）做翻译，
 * 并通过 MutationObserver 覆盖后续动态生成的对话框、面板与提示。文档内容、文件名等不翻译。
 */
(function () {
  'use strict';

  var HAS_ZH = /[\u4e00-\u9fff]/;

  // 精确匹配的界面文案（静态 HTML + 动态字符串最终节点）
  var EXACT = {
    // ---------- 顶部工具栏 / 面板标题 ----------
    '新建': 'New',
    '新建标签页 (Ctrl+T / Ctrl+N)': 'New tab (Ctrl+T / Ctrl+N)',
    '新建标签页 (Ctrl+T)': 'New tab (Ctrl+T)',
    '关闭标签页 (Ctrl+W)': 'Close tab (Ctrl+W)',
    '打开': 'Open',
    '打开 (Ctrl+O)': 'Open (Ctrl+O)',
    '最近 ▾': 'Recent ▾',
    '最近打开的文件': 'Recently opened files',
    '保存': 'Save',
    '保存 (Ctrl+S)': 'Save (Ctrl+S)',
    '打印预览': 'Print Preview',
    '打印': 'Print',
    '打印 (Ctrl+P)': 'Print (Ctrl+P)',
    '导出PNG': 'Export PNG',
    '导出 PNG 图片': 'Export PNG image',
    '↶ 撤消': '↶ Undo',
    '撤消 (Ctrl+Z)': 'Undo (Ctrl+Z)',
    '↷ 恢复': '↷ Redo',
    '恢复 (Ctrl+Y)': 'Redo (Ctrl+Y)',
    '剪切': 'Cut',
    '剪切 (Ctrl+X)': 'Cut (Ctrl+X)',
    '复制': 'Copy',
    '复制 (Ctrl+C)': 'Copy (Ctrl+C)',
    '粘贴': 'Paste',
    '粘贴 (Ctrl+V)': 'Paste (Ctrl+V)',
    '删除': 'Delete',
    '删除 (Del)': 'Delete (Del)',
    '选取': 'Select',
    '选取工具': 'Select tool',
    '＋文字': '+Text',
    '新建文字对象': 'New text object',
    '＋条码': '+Barcode',
    '新建条码对象': 'New barcode object',
    '＋直线': '+Line',
    '新建直线': 'New line',
    '＋矩形': '+Rect',
    '新建矩形': 'New rectangle',
    '＋椭圆': '+Ellipse',
    '新建椭圆': 'New ellipse',
    '＋图片': '+Picture',
    '新建图片': 'New picture',
    '缩小': 'Zoom Out',
    '缩小 (Ctrl+-)': 'Zoom out (Ctrl+-)',
    '放大': 'Zoom In',
    '放大 (Ctrl++)': 'Zoom in (Ctrl++)',
    '适应': 'Fit',
    '撑满窗口': 'Fit Window',
    '撑满窗口 (Ctrl+Alt+0)': 'Fit window (Ctrl+Alt+0)',
    '标签格式': 'Label Format',
    '标签格式设置': 'Label Format Settings',
    '外观': 'Settings',
    '外观设置': 'Settings',
    '设置': 'Settings',
    '设置/Settings': 'Settings',
    '外观设置：界面主题 / 二次元背景': 'Settings: language / theme / anime background',
    '设置：界面语言 / 界面主题 / 二次元背景': 'Settings: language / theme / anime background',

    // ---------- 格式栏 ----------
    '字体': 'Font',
    '宋体': 'SimSun (Songti)',
    '黑体': 'SimHei (Heiti)',
    '微软雅黑': 'Microsoft YaHei',
    '等线': 'DengXian',
    '字号 (pt)': 'Font size (pt)',
    '粗体': 'Bold',
    '斜体': 'Italic',
    '下划线': 'Underline',
    '删除线': 'Strikethrough',
    '颜色': 'Color',
    '组合': 'Group',
    '组合 (Ctrl+G)': 'Group (Ctrl+G)',
    '取消组合': 'Ungroup',
    '取消组合 (Ctrl+U)': 'Ungroup (Ctrl+U)',
    '锁定': 'Lock',
    '锁定/解锁 (Ctrl+L)': 'Lock / unlock (Ctrl+L)',
    '属性': 'Properties',
    '属性 (Alt+Enter)': 'Properties (Alt+Enter)',
    '属性…': 'Properties…',

    // ---------- 对齐栏 ----------
    '对齐对象': 'Align Objects',
    '左齐': 'Left',
    '左齐：将选取的对象左边界对齐参考对象': 'Align left: align the left edges of selected objects to the reference object',
    '右齐': 'Right',
    '右齐：将选取的对象右边界对齐参考对象': 'Align right: align the right edges of selected objects to the reference object',
    '顶齐': 'Top',
    '顶齐：将选取的对象上边界对齐参考对象': 'Align top: align the top edges of selected objects to the reference object',
    '底齐': 'Bottom',
    '底齐：将选取的对象下边界对齐参考对象': 'Align bottom: align the bottom edges of selected objects to the reference object',
    '垂直中齐': 'Middle Y',
    '垂直中齐：将选取的对象垂直中间点对齐参考对象': 'Align middle Y: align the vertical centers of selected objects to the reference object',
    '水平中齐': 'Middle X',
    '水平中齐：将选取的对象水平中间点对齐参考对象': 'Align middle X: align the horizontal centers of selected objects to the reference object',
    '旋转': 'Rotate',
    '左旋 90°': 'Rotate Left 90°',
    '左旋 90°：将所有选取的对象逆时针旋转 90°': 'Rotate left 90°: rotate all selected objects 90° counterclockwise',
    '旋转 180°': 'Rotate 180°',
    '右旋 90°': 'Rotate Right 90°',
    '右旋 90°：将所有选取的对象顺时针旋转 90°': 'Rotate right 90°: rotate all selected objects 90° clockwise',
    '对象尺寸': 'Object Size',
    '水平同宽': 'Same Width',
    '水平同宽：将选取的对象宽度设定为参考对象的宽度': 'Same width: set selected objects to the reference object width',
    '垂直同高': 'Same Height',
    '垂直同高：将选取的对象高度设定为参考对象的高度': 'Same height: set selected objects to the reference object height',
    '同尺寸': 'Same Size',
    '水平垂直相同：将选取的对象尺寸设定为参考对象的尺寸': 'Same size: set selected objects to the reference object size',
    '对象居中': 'Center Object',
    '水平居中': 'Center H',
    '水平居中：将选取的对象水平方向置于打印纸张中间': 'Center horizontally: center selected objects on the printed paper',
    '垂直居中': 'Center V',
    '垂直居中：将选取的对象垂直方向置于打印纸张中间': 'Center vertically: center selected objects on the printed paper',
    '对象间距': 'Object Spacing',
    '水平分布': 'Distribute H',
    '水平间距相同：将选取的对象水平方向均匀分布': 'Distribute horizontally: evenly space selected objects horizontally',
    '垂直分布': 'Distribute V',
    '垂直间距相同：将选取的对象垂直方向均匀分布': 'Distribute vertically: evenly space selected objects vertically',
    '对象顺序': 'Object Order',
    '最前': 'Front',
    '移到最前：将被选取的对象上移到最前面': 'Bring to front: move selected objects to the top',
    '前移': 'Forward',
    '前移：将被选取的对象上移一层': 'Bring forward: move selected objects up one layer',
    '后移': 'Backward',
    '后移：将被选取的对象下移一层': 'Send backward: move selected objects down one layer',
    '最后': 'Back',
    '移到最后 (Ctrl+B)：将被选取的对象下移到最后面': 'Send to back (Ctrl+B): move selected objects to the bottom',
    '标签位置': 'Paper Position',
    '顶部': 'Top',
    '对齐纸张顶部：将选取的对象垂直方向置于打印纸张顶部（页面最上方）': 'Align to paper top: place selected objects at the top of the printed paper',
    '左侧': 'Left',
    '对齐纸张左侧：将选取的对象水平方向置于打印纸张左侧（页面最左方）': 'Align to paper left: place selected objects at the left edge of the printed paper',
    '右侧': 'Right',
    '对齐纸张右侧：将选取的对象水平方向置于打印纸张右侧（页面最右方）': 'Align to paper right: place selected objects at the right edge of the printed paper',
    '底部': 'Bottom',
    '对齐纸张底部：将选取的对象垂直方向置于打印纸张底部（页面最下方）': 'Align to paper bottom: place selected objects at the bottom of the printed paper',

    // ---------- 左侧 / 右侧面板 ----------
    '标签数据变量': 'Label Data Variables',
    '对象列表': 'Object List',
    '标签格式': 'Label Format',
    '宽 (mm)': 'Width (mm)',
    '高 (mm)': 'Height (mm)',
    '列数': 'Columns',
    '行数': 'Rows',
    '水平间距': 'Column Gap',
    '垂直间距': 'Row Gap',
    '圆角外框': 'Rounded Border',
    '边空 左/上/右/下': 'Margins L/T/R/B',
    '应用标签格式': 'Apply Label Format',
    '更多设置…': 'More Settings…',
    '对象属性': 'Object Properties',
    '文档信息': 'Document Info',
    '标签: —': 'Label: —',
    '未选中对象': 'No object selected',
    '已保存': 'Saved',
    '缩放': 'Zoom',
    '关闭': 'Close',
    '松开鼠标即可打开标签文件': 'Drop to open the label file',
    '模板 .lsdx / .xml 松手即开为标签页；图片拖到画布内可插入图片对象': '.lsdx / .xml templates open as tabs on drop; drop images onto the canvas to insert picture objects',

    // ---------- 类型 / 主题 / 背景名 ----------
    '文字': 'Text',
    '条码': 'Barcode',
    '直线': 'Line',
    '矩形': 'Rectangle',
    '椭圆': 'Ellipse',
    '图片': 'Picture',
    '对象': 'Object',
    '蓝色': 'Blue',
    '黑色': 'Dark',
    '银色': 'Silver',
    '水绿色': 'Teal',
    '二次元·花火': 'Anime · Hanabi',
    '花火·祭典': 'Festival',
    '夜樱绯月': 'Crimson Moon',
    '剧场烟花': 'Theater',
    '金鱼灯夜': 'Goldfish',
    '梦境乐园': 'Dreamland',
    '自定义图片': 'Custom Image',
    '自定义本地图片': 'Custom Local Image',
    '自定义本地图片（已保存）': 'Custom Local Image (saved)',
    '自定义本地图片（未选择）': 'Custom Local Image (not selected)',
    '花火·祭典（单张）': 'Festival (single)',
    'ITF-25（交叉二五码）': 'ITF-25 (Interleaved 2 of 5)',
    '汉信码': 'Han Xin Code',
    '未命名.lsdx': 'Untitled.lsdx',
    '条幅.lsdx': 'Banner.lsdx',
    '● 已修改': '● Modified',

    // ---------- 画布 / 选择 / 编辑提示 ----------
    '在标签上单击以放置文字对象（Esc 取消）': 'Click on the label to place a text object (Esc to cancel)',
    '在标签上单击以放置条码对象（Esc 取消）': 'Click on the label to place a barcode object (Esc to cancel)',
    '在标签上单击以放置直线对象（Esc 取消）': 'Click on the label to place a line object (Esc to cancel)',
    '在标签上单击以放置矩形对象（Esc 取消）': 'Click on the label to place a rectangle object (Esc to cancel)',
    '在标签上单击以放置椭圆对象（Esc 取消）': 'Click on the label to place an ellipse object (Esc to cancel)',
    '在标签上单击以放置图片对象，随后选择图片文件（Esc 取消）': 'Click on the label to place a picture object, then choose an image file (Esc to cancel)',
    '已插入图片对象': 'Picture object inserted',
    '无法读取该图片文件': 'Cannot read this image file',
    '读取图片文件失败': 'Failed to read the image file',
    '没有可撤消的操作': 'Nothing to undo',
    '已撤消': 'Undone',
    '没有可恢复的操作': 'Nothing to redo',
    '已恢复': 'Redone',
    '未选中可剪切的对象（已锁定对象请先解锁）': 'No cuttable objects selected (unlock locked objects first)',
    '剪贴板为空': 'Clipboard is empty',
    '已复制所选对象（Ctrl+D）': 'Duplicated selected object(s) (Ctrl+D)',
    '当前标签没有对象': 'This label has no objects',
    '请至少选择两个对象再组合': 'Select at least two objects to group',
    '已组合（点击任一成员即选中整组）': 'Grouped (click any member to select the whole group)',
    '所选对象未组合': 'Selected objects are not grouped',
    '已取消组合': 'Ungrouped',
    '请先选择对象': 'Select an object first',
    '已解锁所选对象': 'Unlocked selected object(s)',
    '已锁定所选对象（不可拖动/缩放/删除）': 'Locked selected object(s) (cannot move / resize / delete)',
    '对齐至少需要选择两个对象': 'Select at least two objects to align',
    '已对齐到参考对象': 'Aligned to reference object',
    '所选对象已锁定': 'Selected object(s) are locked',
    '已水平居中到纸张': 'Centered horizontally on paper',
    '已垂直居中到纸张': 'Centered vertically on paper',
    '已对齐纸张顶部': 'Aligned to paper top',
    '已对齐纸张底部': 'Aligned to paper bottom',
    '已对齐纸张左侧': 'Aligned to paper left',
    '已对齐纸张右侧': 'Aligned to paper right',
    '已调整位置': 'Position adjusted',
    '请至少选择两个对象': 'Select at least two objects',
    '已统一尺寸': 'Sizes unified',
    '均匀分布至少需要 3 个未锁定对象': 'Distribute requires at least 3 unlocked objects',
    '已水平均匀分布': 'Distributed horizontally',
    '已垂直均匀分布': 'Distributed vertically',
    '已调整层次': 'Order updated',
    '请先选中文字或条码对象': 'Select a text or barcode object first',
    '未选中对象': 'No object selected',

    // ---------- 通用对话框按钮 ----------
    '确定': 'OK',
    '取消': 'Cancel',
    '保存': 'Save',
    '不保存': 'Do Not Save',
    '恢复': 'Restore',
    '放弃': 'Discard',
    '应用': 'Apply',
    '属性…': 'Properties…',
    '打印…': 'Print…',
    '关闭': 'Close',

    // ---------- 未保存 / 恢复 / 文件提示 ----------
    '未保存的修改': 'Unsaved Changes',
    '暂无最近打开的文件': 'No recent files',
    '清除最近记录': 'Clear Recent',
    '已清除最近打开记录': 'Recent files cleared',
    '恢复未保存的文档': 'Recover Unsaved Documents',
    '检测到上次关闭前有未保存的修改：': 'Unsaved changes from the last session were detected: ',
    '是否恢复这些标签页？': 'Restore these tabs?',
    '已放弃上次未保存的恢复内容': 'Discarded the previously unsaved recovery data',
    '恢复失败：自动保存内容无法解析': 'Recovery failed: autosave content could not be parsed',
    '模板缺少标签尺寸信息': 'Template is missing label size information',
    '仅支持打开 .lsdx / .xml 标签文件': 'Only .lsdx / .xml label files are supported',
    '无法读取拖入的图片文件': 'Cannot read the dropped image file',
    '把图片拖到画布内即可插入图片对象': 'Drop images onto the canvas to insert picture objects',
    '未识别到本地文件，请从资源管理器直接拖入标签文件': 'No local file detected; drag label files directly from File Explorer',
    '仅支持拖动 .lsdx / .xml 标签文件（图片请拖到画布内）': 'Only .lsdx / .xml label files can be dropped (drop images onto the canvas)',
    '已关闭当前模板': 'Closed the current template',
    '另存为': 'Save As',
    '正在打开打印对话框…': 'Opening print dialog…',
    '打印任务已提交': 'Print job submitted',
    '已取消或无可用打印机': 'Cancelled or no printer available',
    '当前模板没有条码对象': 'This template has no barcode objects',
    '选择条码图片保存目录': 'Choose Barcode Image Folder',
    '导出条码图片…': 'Export Barcode Images…',
    '导出 PNG 图片': 'Export PNG Image',
    'PNG 图片': 'PNG Image',
    '导出 PDF': 'Export PDF',
    'PDF 文档': 'PDF Document',
    'LabelShop 模板 (*.lsdx)': 'LabelShop Template (*.lsdx)',

    // ---------- 打印预览 ----------
    '打印预览': 'Print Preview',
    '预览': 'Preview',
    '页面尺寸': 'Page Size',
    '拼版': 'Imposition',
    '打印数量': 'Copies',
    '单签拷贝': 'Copies per Label',
    '打印标签边框': 'Print label border',
    '打印数量 × 单签拷贝 = 总输出页数。预览按 300dpi 输出；打印时会调起系统打印对话框。': 'Copies × Copies per Label = total output pages. Preview is rendered at 300 dpi; printing opens the system print dialog.',

    // ---------- 属性对话框 ----------
    '常规': 'General',
    '图形': 'Shape',
    '文字内容': 'Text Content',
    '条码字符': 'Barcode Characters',
    '直接在这里修改标签上显示的文字，无需切换选项卡。': 'Edit the text shown on the label directly here without switching tabs.',
    '直接在这里修改标签上显示的文字，无需切换选项卡。 按 Ctrl+Enter 或点“确定”保存。': 'Edit the text shown on the label directly here without switching tabs. Press Ctrl+Enter or click OK to save.',
    '直接在这里修改条码内容（字符/数字），无需切换选项卡。': 'Edit barcode content (characters/numbers) directly here without switching tabs.',
    '直接在这里修改条码内容（字符/数字），无需切换选项卡。 按 Ctrl+Enter 或点“确定”保存。': 'Edit barcode content (characters/numbers) directly here without switching tabs. Press Ctrl+Enter or click OK to save.',
    '该对象的显示文本': 'Text displayed by this object',
    '条码数据': 'Barcode data',
    '此对象未绑定数据变量（无需填写内容）。': 'This object is not bound to a data variable (no content to enter).',
    '按 Ctrl+Enter 或点“确定”保存。': 'Press Ctrl+Enter or click OK to save.',
    '水平位置 X (mm)': 'X Position (mm)',
    '支持负数，可拖到标签/纸张左侧工作区': 'Negative values supported; drag into the workspace left of the label / paper',
    '垂直位置 Y (mm)': 'Y Position (mm)',
    '可超过标签高度，拖到标签/纸张底部外侧仍可见': 'May exceed label height; stays visible in the workspace below the label / paper',
    '宽度 W (mm)': 'Width W (mm)',
    '高度 H (mm)': 'Height H (mm)',
    '0° 不旋转': '0° (no rotation)',
    '位置锁定': 'Lock Position',
    '锁定后不可拖动 / 缩放 / 删除': 'Prevents moving / resizing / deleting when locked',
    '不打印输出': 'Do Not Print',
    '打印与导出时忽略此对象': 'Exclude this object from printing and export',
    '镜像输出': 'Mirror Output',
    '无': 'None',
    '水平镜像': 'Flip Horizontal',
    '垂直镜像': 'Flip Vertical',
    '水平 + 垂直镜像': 'Flip Both',
    '边空 左 / 右 (mm)': 'Margins Left / Right (mm)',
    '左': 'Left',
    '右': 'Right',
    '边空 上 / 下 (mm)': 'Margins Top / Bottom (mm)',
    '上': 'Top',
    '下': 'Bottom',
    '对象名称标识': 'Object Name',
    '可选，用于区分对象': 'Optional, for identifying the object',
    '对象附加说明': 'Object Note',
    '仅作备注，可在“查看 → 显示对象说明”中叠加显示': 'Note only; shown via View → Show Object Notes',
    '字号 / 水平缩放': 'Font Size / Horizontal Scale',
    '字形': 'Style',
    '黑底白字': 'White on Black',
    '文字颜色': 'Text Color',
    '勾选“黑底白字”时自动改为白字黑底': 'Automatically switches to white text on black when “White on Black” is checked',
    '文字类型': 'Text Type',
    '单行文字': 'Single-line Text',
    '多行文字（按框宽自动折行）': 'Multi-line Text (wrap to box width)',
    '圆形文字（沿圆弧排列）': 'Circular Text (along arc)',
    '水平对齐': 'Horizontal Alignment',
    '左对齐': 'Left',
    '居中': 'Center',
    '右对齐': 'Right',
    '撑满（按文字停靠铺满框宽）': 'Justify (fill box width by docking)',
    '垂直对齐': 'Vertical Alignment',
    '行距': 'Line Spacing',
    '单倍行距': 'Single',
    '一倍半行距': '1.5 Lines',
    '两倍行距': 'Double',
    '文字停靠（撑满时）': 'Text Docking (when justified)',
    '两端': 'Both',
    '字符剪裁': 'Character Clipping',
    '不剪裁': 'No Clipping',
    '超出文字区域时剪裁': 'Clip when exceeding text area',
    '圆形·半径 (mm)': 'Circular · Radius (mm)',
    '圆形·角度 / 弧度 (°)': 'Circular · Angle / Arc (°)',
    '起始': 'Start',
    '弧度': 'Arc',
    '圆形·回绕 / 文字方向': 'Circular · Direction / Text Orientation',
    '顺时针': 'Clockwise',
    '逆时针': 'Counterclockwise',
    '文字上方朝外': 'Top of text faces outward',
    '文字上方朝内': 'Top of text faces inward',
    '字符模板': 'Character Template',
    '启用': 'Enable',
    '用 ? 作数据占位': 'Use ? as data placeholder',
    '用 ? 作数据占位，如：(12) ?': 'Use ? as placeholder, e.g. (12) ?',
    '字号单位 pt（1pt ≈ 0.353mm）；水平缩放 100% 为正常宽度。“圆形文字”时使用半径/角度/弧度/回绕方向/文字方向；半径填 0 时自动按对象框宽推算。': 'Font size is in pt (1pt ≈ 0.353 mm); 100% horizontal scale is normal width. Circular text uses radius / angle / arc / wrap direction / orientation; radius 0 is calculated from the box width.',
    '码制': 'Barcode Type',
    'X 尺寸 (mm)': 'X Dimension (mm)',
    '单模块宽度': 'Module width',
    '条宽比': 'Bar Width Ratio',
    '码高 (mm)': 'Barcode Height (mm)',
    '缩减量': 'Reduction',
    '可读字符': 'Human-readable Text',
    '显示可读字符': 'Show human-readable text',
    '可读字符偏移 (mm)': 'Human-readable Offset (mm)',
    'Code 39 显示 * 号': 'Code 39 Show *',
    '供人识读字符包含启始/终止符 “*”': 'Include start/stop “*” in human-readable text',
    'Codabar 起始 / 终止符': 'Codabar Start / Stop',
    'QR 版本 / 纠错': 'QR Version / Correction',
    'L（7%）': 'L (7%)',
    'M（15%）': 'M (15%)',
    'Q（25%）': 'Q (25%)',
    'H（30%）': 'H (30%)',
    '自动': 'Auto',
    '支持：Code 128 / Code 39 / Code 93 / Codabar / EAN-13 / EAN-8 / UPC-A / ITF-25 / ITF-14 / QR Code。EAN/UPC/ITF 自动补校验位；缩减量按百分比缩窄条的打印宽度；QR 版本选“自动”按内容选最小版本。': 'Supported: Code 128 / Code 39 / Code 93 / Codabar / EAN-13 / EAN-8 / UPC-A / ITF-25 / ITF-14 / QR Code. EAN / UPC / ITF check digits are added automatically; reduction narrows bar width by percentage; QR version “Auto” picks the smallest version for the content.',
    '线条 / 边框颜色': 'Line / Border Color',
    '线宽 (mm)': 'Line Width (mm)',
    '线型': 'Line Style',
    '实线': 'Solid',
    '虚线': 'Dashed',
    '点线': 'Dotted',
    '点划线': 'Dash-dot',
    '双点划线': 'Dash-dot-dot',
    '方框形状': 'Rectangle Shape',
    '方角矩形': 'Square Rectangle',
    '圆角矩形': 'Rounded Rectangle',
    '圆角半径 (mm)': 'Corner Radius (mm)',
    '填充': 'Fill',
    '填充内部': 'Fill interior',
    '直线从对象的左上角连到右下角；矩形/椭圆按对象框绘制；圆角矩形设置圆角半径后生效。': 'Lines run from the top-left to the bottom-right of the object box; rectangles / ellipses use the object box; corner radius applies to rounded rectangles.',
    '对象属性已更新': 'Object properties updated',
    '属性已应用': 'Properties applied',
    '对象已不存在': 'Object no longer exists',
    '位置 / 尺寸输入无效': 'Invalid position / size',
    '位置 / 尺寸输入无效（宽高必须大于 0）': 'Invalid position / size (width and height must be greater than 0)',
    '请只选中一个对象再打开属性': 'Select only one object to open Properties',
    '请先选中一个对象': 'Select an object first',

    // ---------- 标签格式对话框 ----------
    '标签宽 (mm)': 'Label Width (mm)',
    '标签高 (mm)': 'Label Height (mm)',
    '列数 / 行数': 'Columns / Rows',
    '列 ×': 'cols ×',
    '行': 'rows',
    '水平间距 (mm)': 'Column Gap (mm)',
    '垂直间距 (mm)': 'Row Gap (mm)',
    '标签形状': 'Label Shape',
    '直角矩形': 'Square Rectangle',
    '圆形（宽高为直径）': 'Circle (width/height = diameter)',
    '孔洞': 'Hole',
    '圆洞': 'Round Hole',
    '孔洞大小': 'Hole Size',
    '边空 左 / 上': 'Margins Left / Top',
    '上 (mm)': 'Top (mm)',
    '边空 右 / 下': 'Margins Right / Bottom',
    '下 (mm)': 'Bottom (mm)',
    '纸张（标签纸）': 'Paper (Label Stock)',
    'A4（自动）': 'A4 (Auto)',
    '自定义（手动设置）': 'Custom (Manual)',
    '纸张宽 / 高 (mm)': 'Paper Width / Height (mm)',
    '纸张颜色 / 方向': 'Paper Color / Orientation',
    '纵向': 'Portrait',
    '横向': 'Landscape',
    '标签视图旋转': 'Label View Rotation',
    '0°（正常）': '0° (Normal)',
    '标签格式设置（标签 / 页面）': 'Label Format Settings (Label / Page)',
    '标签宽高必须大于 0': 'Label width and height must be greater than 0',
    '标签格式未修改': 'Label format unchanged',
    '标签格式已更新': 'Label format updated',
    '标签格式已应用': 'Label format applied',
    '纸张（标签纸）是卷筒/衬底的尺寸，通常比标签宽（例如 100mm 标签配 102mm 衬纸）；修改标签宽高不会改动纸张尺寸，只有在这里明确修改“纸张宽 / 高”才会写入。未改动的项目不会重写原文件属性，方便“打开原标签 → 只改字符 → 另存为”。': 'Paper (label stock) is the web / backing size, usually wider than the label (for example, a 100 mm label on 102 mm backing). Changing label width/height does not change paper size; only explicit edits to “Paper Width / Height” here are written. Unchanged fields are not rewritten, so you can open an existing label, edit text and save as without touching its dimensions.',
    '纸张（标签纸）是卷筒/衬底的尺寸，通常比标签宽（例如 100mm 标签配 102mm 衬纸）；': 'Paper (label stock) is the web / backing size, usually wider than the label (for example, a 100 mm label on 102 mm backing); ',
    '，只有在这里明确修改“纸张宽 / 高”才会写入。未改动的项目不会重写原文件属性，方便“打开原标签 → 只改字符 → 另存为”。': ', only explicit edits to “Paper Width / Height” here are written. Unchanged fields are not rewritten, so you can open an existing label, edit text and save as without touching its dimensions.',
    '修改标签宽高不会改动纸张尺寸': 'Changing label width/height does not change paper size',

    // ---------- 设置 / 外观对话框 ----------
    '界面语言': 'Interface Language',
    '默认中文；切换后整个界面（菜单、工具栏、对话框、提示）使用所选语言': 'Chinese by default; switching applies the chosen language to menus, toolbar, dialogs and prompts',
    '语言': 'Language',
    '中文（默认）': 'Chinese (Default)',
    '当前版本内置简体中文与 English；设置保存在本机，不上传网络。': 'This version includes Simplified Chinese and English; the setting is stored locally and is never uploaded.',
    '界面主题': 'Interface Theme',
    '二次元主题背景': 'Anime Theme Background',
    '仅在“二次元·花火”主题显示，不会进入标签画布、打印或导出': 'Shown only in the “Anime · Hanabi” theme; never included in the label canvas, print or export',
    '背景图': 'Background Image',
    '轮播（壁纸模式 · 默认花火方案）': 'Carousel (Wallpaper mode · default Hanabi set)',
    '自定义本地图片': 'Custom local image',
    '无背景（纯色）': 'No background (solid color)',
    '预览': 'Preview',
    '轮播图片选择': 'Carousel Images',
    '勾选要轮播的背景（默认花火五张全选）': 'Select backgrounds for the carousel (all five Hanabi images selected by default)',
    '每张停留': 'Duration per Image',
    '过渡时间': 'Transition Time',
    '过渡效果': 'Transition Effect',
    '沉浸式缩放淡入（壁纸引擎风格）': 'Immersive zoom fade (Wallpaper Engine style)',
    '柔和淡入淡出': 'Soft crossfade',
    '立即切换下一张': 'Next Image Now',
    '不透明度': 'Opacity',
    '模糊': 'Blur',
    '选择本地图片…': 'Choose Local Image…',
    '清除自定义图片': 'Clear Custom Image',
    '默认方案为 5 张原创花火插画自动轮播（每张停留 45 秒、过渡 1.6 秒，沉浸式缩放淡入，与当前默认主题设置一致）。也可以只勾选喜欢的几张，或导入本地图片一起轮播；保存时会自动压缩后仅存本机，不上传网络。': 'The default is an automatic carousel of 5 original Hanabi illustrations (45 s each, 1.6 s transition, immersive zoom fade, matching the default theme). You can also select only your favorites or add a local image to the carousel; images are compressed and stored locally, never uploaded.',
    '画布纸张': 'Canvas Paper',
    '仅编辑界面预览透明效果，打印 / 导出仍为不透明白纸': 'Transparency preview only in the editor; printing / export still uses opaque white paper',
    '纸张透明度': 'Paper Transparency',
    '默认 50% 半透明：中间的标签纸张能透出界面背景（花火壁纸更通透），文字与条码仍保持清晰；0% 完全不透明，100% 完全透明。': 'Default 50% translucent: the label paper lets the background show through (especially with Hanabi wallpapers) while text and barcodes stay clear; 0% is fully opaque, 100% is fully transparent.',
    '外观设置已保存': 'Settings saved',
    '轮播至少保留一张图片': 'Keep at least one carousel image',
    '无法读取该图片': 'Cannot read this image',
    '图片格式不支持或文件已损坏': 'Unsupported image format or corrupted file',
    '读取图片失败': 'Failed to read image',
    '自定义背景图片过大，无法保存到本机设置': 'Custom background image is too large to save locally',

    // ---------- 系统选项 ----------
    '非打印对象·输出': 'Non-printing Objects · Output',
    '输出非打印对象（打印 / 导出时包含勾选了“不打印输出”的对象）': 'Output non-printing objects (include objects marked “Do Not Print” in print / export)',
    '非打印对象·选择': 'Non-printing Objects · Selection',
    '不选中非打印对象（单击、框选、全选与 Tab 循环均跳过）': 'Skip non-printing objects (ignored by click, marquee, Select All and Tab cycling)',
    '新建对象': 'New Objects',
    '新建对象后自动打开属性页': 'Automatically open Properties after creating an object',
    'Windows 文件关联（.lsdx）': 'Windows File Association (.lsdx)',
    '将 .lsdx 关联到 labeltest': 'Associate .lsdx with labeltest',
    '正在检测…': 'Checking…',
    '当前已关联：': 'Currently associated: ',
    '当前未关联（点击左侧按钮写入当前用户注册表）': 'Not associated (click the button on the left to write to the current user registry)',
    '仅打包版 labeltest 可用（当前为开发/测试环境）': 'Only available in the packaged labeltest build (currently development/test environment)',
    '已关联 .lsdx 到 labeltest': 'Associated .lsdx with labeltest',
    '关联失败：': 'Association failed: ',
    '未知错误': 'Unknown error',
    '仅写入当前用户注册表 HKCU，双击 .lsdx 用本软件打开；不修改系统级关联，也不抢占 .xml 默认程序。': 'Writes only to the current user registry (HKCU) so double-clicking .lsdx opens this app; does not change system-wide associations or take over .xml defaults.',
    '对标 LabelShop 标签格式设置·常规中的“输出非打印对象 / 不选中非打印对象 / 新建对象后自动打开属性页”。选项保存在本机，不写入模板文件。': 'Matches the “Output non-printing objects / Skip non-printing objects / Automatically open Properties after creating an object” options in LabelShop Label Format Settings · General. Options are stored locally and not written into template files.',
    '系统选项': 'System Options',
    '系统选项已保存': 'System options saved',

    // ---------- 条幅 / 飘带 ----------
    '新建条幅 / 飘带': 'New Banner / Streamer',
    '条幅文字': 'Banner Text',
    '条幅宽度 (mm)': 'Banner Width (mm)',
    '内容高度 (mm)': 'Content Height (mm)',
    '顶部 / 底部留空 (mm)': 'Top / Bottom Padding (mm)',
    '左右空白 (mm)': 'Left / Right Margin (mm)',
    '联数（并排份数）': 'Panels (side by side)',
    '文字排列': 'Text Layout',
    '水平排列': 'Horizontal',
    '垂直排列（旋转 90°）': 'Vertical (rotated 90°)',
    '文字颜色 / 背景色': 'Text Color / Background',
    '花边样式': 'Border Style',
    '无花边': 'No Border',
    '矩形花边': 'Rectangular Border',
    '对标 LabelShop“新建条幅/飘带”：按“宽度 × (顶部留空 + 内容高度 + 底部留空)”创建长条标签，并生成居中文字对象（可再在属性页中调整字体/字号/颜色等）。': 'Mirrors LabelShop “New Banner / Streamer”: creates a long label of “width × (top padding + content height + bottom padding)” with a centered text object (adjust font / size / color later in Properties).',
    '已新建条幅 / 飘带模板': 'Banner / streamer template created',

    // ---------- 右键菜单 ----------
    '全选': 'Select All',
    '锁定 / 解锁': 'Lock / Unlock',
    '标签顶部': 'Paper Top',
    '标签左侧': 'Paper Left',
    '标签右侧': 'Paper Right',
    '标签底部': 'Paper Bottom',
    '左旋 90°': 'Rotate Left 90°',
    '旋转 180°': 'Rotate 180°',
    '右旋 90°': 'Rotate Right 90°',
    '移到最前': 'Bring to Front',
    '前移一层': 'Bring Forward',
    '后移一层': 'Send Backward',
    '移到最后': 'Send to Back',
    '标签格式设置…': 'Label Format Settings…',
    '导出条码图片…': 'Export Barcode Images…',
    '放大': 'Zoom In',
    '缩小': 'Zoom Out',
    '撑满窗口': 'Fit Window',

    // ---------- 文档信息 / 面板 ----------
    '文件': 'File',
    '路径': 'Path',
    '纸张': 'Paper',
    '标签': 'Label',
    '对象': 'Object',
    '打印机': 'Printer',
    '支持码制': 'Supported Barcodes',
    '页面尺寸': 'Page Size',
    '未指定（打印时选择系统打印机）': 'Not specified (choose system printer when printing)',
    '（尚未保存到磁盘）': '(not saved to disk yet)',
    '自定义': 'Custom',
    'A4 自动': 'A4 Auto',
    '此模板没有数据变量。用「＋文字」「＋条码」创建对象会自动生成变量；在此处可直接修改每个变量的内容，标签实时刷新。': 'This template has no data variables. Creating a “+Text” or “+Barcode” object adds a variable automatically; edit each variable here and the label updates live.',
    '修改变量内容后回车生效': 'Edit variable content and press Enter to apply',
    '暂无对象。用上方「＋文字」「＋条码」「＋矩形」等按钮创建对象。': 'No objects yet. Create objects with the “+Text”, “+Barcode”, “+Rectangle” buttons above.',
    '未选中对象。单击画布对象可选中；Shift 多选或拖框多选；Alt+Enter 打开完整属性。': 'No object selected. Click an object on the canvas; Shift-click or drag a marquee to multi-select; Alt+Enter opens full Properties.',
    '完整属性…': 'More Properties…',
    '内容': 'Content',
    '宽 W (mm)': 'Width W (mm)',
    '高 H (mm)': 'Height H (mm)',
    '支持负数': 'Negative values supported',
    '可大于标签高度（下方工作区）': 'May exceed label height (workspace below)',
    '锁定': 'Locked',
    '不打印': 'No Print',

    // ---------- v3.7.0 批量数据 / 打印前检查 / 打印校准 ----------
    '批量数据': 'Batch Data',
    '批量数据与打印（CSV / TSV）': 'Batch data & print (CSV / TSV)',
    '批量数据与打印': 'Batch Data & Print',
    '批量数据与打印...': 'Batch Data & Print...',
    '打印前检查...': 'Preflight Check...',
    '打印前检查': 'Preflight Check',
    '导入 CSV/TSV…': 'Import CSV/TSV…',
    '保存映射': 'Save Mapping',
    '清除数据': 'Clear Data',
    '字段映射': 'Field Mapping',
    '模板变量 / 对象': 'Template Variable / Object',
    '对应数据列': 'Data Column',
    '（不映射）': 'Not mapped',
    '批量选项': 'Batch Options',
    '序列号起始': 'Serial Start',
    '序列号步长': 'Serial Step',
    '序列号补零位数': 'Serial Padding',
    '每行份数': 'Copies per Row',
    '份数列（可选）': 'Copies Column (optional)',
    '（不按列，使用每行份数）': '(Use Copies per Row)',
    '行号（虚拟列）': 'Row Number (virtual)',
    '日期（虚拟列）': 'Date (virtual)',
    '序列号（虚拟列）': 'Serial Number (virtual)',
    '数据预览（前 8 行）': 'Data Preview (first 8 rows)',
    '当前行效果预览': 'Current Row Preview',
    '预览行号（1–': 'Preview row (1–',
    '数据文件：': 'Data file: ',
    '尚未导入批量数据': 'No batch data imported yet',
    '已载入映射，等待重新导入数据': 'Mapping loaded; re-import the data file',
    ' · 已载入映射，等待重新导入数据': ' · Mapping loaded; re-import the data file',
    '变量': 'Variable',
    '文字': 'Text',
    '条码': 'Barcode',
    '直线': 'Line',
    '矩形': 'Rectangle',
    '椭圆': 'Ellipse',
    '图片': 'Picture',
    '当前模板没有已关联对象的变量。请先添加文字或条码对象。': 'This template has no variables linked to objects. Add a text or barcode object first.',
    '预览仅用于查看当前数据行的效果，不会修改模板内容。': 'Preview only shows the current data row; template content is not modified.',
    '导入 CSV/TSV 后，将第一行作为表头；支持 UTF-8 与 GBK/GB18030 编码。': 'After importing CSV/TSV, the first row is used as the header; UTF-8 and GBK/GB18030 are supported.',
    '虚拟列：行号（从 1 开始）、日期（今天 YYYY-MM-DD）、序列号（按上方起始/步长/补零生成）。份数列优先于“每行份数”。': 'Virtual columns: Row Number (starts at 1), Date (today, YYYY-MM-DD), Serial Number (generated from start/step/padding above). The copies column overrides “Copies per Row”.',
    '份数存在非法值，请检查份数列': 'Invalid copies value; check the copies column',
    '预计总页数：': 'Estimated total pages: ',
    '批量打印…': 'Batch Print…',
    '批量打印': 'Batch Print',
    '开始打印': 'Start Printing',
    '打印前检查': 'Preflight Check',
    '错误（必须先修复）': 'Errors (must fix first)',
    '警告（可继续）': 'Warnings (may continue)',
    '检查通过，未发现问题': 'Check passed; no issues found',
    '返回修改': 'Back to Edit',
    '仍然继续': 'Continue Anyway',
    '仍然打印': 'Print Anyway',
    '仍然导出': 'Export Anyway',
    '当前标签页已载入批量数据，以上为全部数据行的检查结果。': 'This tab has batch data loaded; the results above cover all data rows.',
    '标签尺寸无效': 'Invalid label size',
    '尚未映射任何字段': 'No fields mapped yet',
    '问题过多，仅显示前 80 条，请先修正后重新检查': 'Too many issues; only the first 80 are shown. Fix them and check again.',
    '问题过多，仅显示前 80 条': 'Too many issues; only the first 80 are shown.',
    '打印校准偏移（仅系统打印）': 'Print Calibration Offset (system printing only)',
    '校准方案': 'Calibration Profile',
    '方案名称': 'Profile Name',
    'X 偏移 (mm)': 'X Offset (mm)',
    'Y 偏移 (mm)': 'Y Offset (mm)',
    '新建方案': 'New Profile',
    '保存当前方案': 'Save Profile',
    '删除方案': 'Delete Profile',
    '正数向右/向下偏移，负数向左/向上偏移。偏移只作用于“打印 / 批量打印”，不改变模板，也不影响 PNG / PDF 导出。': 'Positive values shift right/down; negative values shift left/up. The offset applies only to “Print / Batch Print”, does not change the template, and does not affect PNG / PDF export.',
    '打印校准偏移：': 'Print calibration offset: ',
    '开始打印': 'Start Printing',
    '尚未导入批量数据': 'No batch data imported yet',
    '读取数据文件失败：': 'Failed to read data file: ',
    'CSV 解析失败：': 'CSV parsing failed: ',
    '数据文件为空或没有表头': 'The data file is empty or has no header',
    '数据文件只有表头，没有数据行': 'The data file has only a header and no data rows',
    '请先保存模板文件，再保存数据映射': 'Save the template file before saving the data mapping',
    '尚未映射任何字段，没有可保存的映射': 'No fields are mapped; nothing to save',
    '保存映射失败：': 'Failed to save mapping: ',
    '已清除批量数据': 'Batch data cleared',
    '默认': 'Default',
    '校准方案': 'Calibration Profile',
    '方案名称不能为空': 'Profile name cannot be empty',
    '方案名称已存在': 'Profile name already exists',
    '已新建打印校准方案：': 'New print calibration profile created: ',
    '已保存打印校准方案：': 'Print calibration profile saved: ',
    '至少保留一个校准方案': 'Keep at least one calibration profile',
    '已删除当前校准方案': 'Current calibration profile deleted',
    '正在生成批量打印页面…': 'Generating batch print pages…',
    '批量打印失败：': 'Batch print failed: ',
    '批量数据无效，无法打印': 'Batch data is invalid; cannot print',
    '总页数超过上限 2000，已取消打印': 'Total pages exceed the limit of 2000; printing cancelled',
    '将按当前模板为': 'Each of the ',
    '行数据分别生成标签，并合并为一个打印任务。': ' data rows will generate a label using the current template, merged into one print job.',
    // v3.8.0 模板库 / 打印历史 / 新码制
    '模板': 'Templates',
    '历史': 'History',
    '模板库': 'Template Library',
    '模板库（内置模板 / 我的模板）': 'Template Library (built-in / My Templates)',
    '打印历史与重打': 'Print History & Reprint',
    '模板库...': 'Template Library...',
    '打印历史与重打...': 'Print History & Reprint...',
    '打印历史': 'Print History',
    '保存当前标签为模板': 'Save Current Label as Template',
    '搜索模板名称 / 分类 / 说明': 'Search template name / category / description',
    '正在加载模板…': 'Loading templates…',
    '加载中…': 'Loading…',
    '没有匹配的模板': 'No matching templates',
    '无预览': 'No preview',
    '内置模板直接打开为新标签页；我的模板保存在本机用户数据目录，可随时删除。': 'Built-in templates open as a new label tab; My Templates are stored in the local user data folder and can be deleted at any time.',
    '保存为模板': 'Save as Template',
    '模板名称': 'Template name',
    '将把当前标签页的模板（不含批量数据）保存到本机“我的模板”。同名模板会自动追加编号，不会覆盖已有模板。': 'Saves the current label template (without batch data) to My Templates on this computer. Duplicate names get a numeric suffix instead of overwriting.',
    '模板名称不能为空': 'Template name cannot be empty',
    '保存模板失败：': 'Failed to save template: ',
    '已保存到我的模板：': 'Saved to My Templates: ',
    '已从模板库打开：': 'Opened from Template Library: ',
    '打开模板失败：': 'Failed to open template: ',
    '已删除模板：': 'Template deleted: ',
    '删除模板': 'Delete Template',
    '本机仅保留最近 20 次打印记录；重打会复用当时的模板与批量数据，并按当前校准偏移发送到系统打印。': 'Only the latest 20 print jobs are kept on this computer. Reprint reuses the original template and batch data and sends to system printing with the current calibration offset.',
    '暂无打印记录': 'No print history yet',
    '标签打印': 'Label print',
    '批量打印': 'Batch print',
    '重打': 'Reprint',
    '清空历史': 'Clear History',
    '已清空打印历史': 'Print history cleared',
    '正在准备重打…': 'Preparing reprint…',
    '重打未完成：': 'Reprint not completed: ',
    '重打失败：': 'Reprint failed: ',
    '历史记录不存在': 'History record not found',
    '该批量记录未保存完整数据，无法重打': 'This batch record has no complete saved data and cannot be reprinted',
    '模板解析失败：': 'Template parse failed: ',
    '数据检查未通过：': 'Data check failed: ',
    '检查未通过：': 'Check failed: ',
    '总页数超过上限 2000': 'Total pages exceed the limit of 2000',
    '数据未保存，无法重打': 'Data was not saved; cannot reprint',
    '打开': 'Open',
    '删除': 'Delete',
    '扩展条码编码库（bwip-js）未加载': 'Extended barcode library (bwip-js) is not loaded'
  };

  // 顺序应用的动态文案规则（支持函数替换）。
  var RULES = [
    // 状态栏
    [/^([\d.]+) × ([\d.]+) mm · (自定义|A4 自动)$/, function (m, w, h, mode) { return w + ' × ' + h + ' mm · ' + (mode === '自定义' ? 'Custom' : 'A4 Auto'); }],
    [/^(\d+) 列 × (\d+) 行$/, function (m, c, r) { return c + (Number(c) === 1 ? ' col' : ' cols') + ' × ' + r + (Number(r) === 1 ? ' row' : ' rows'); }],
    [/^文字内容（变量 #(\d+)）$/, 'Text Content (Variable #$1)'],
    [/^条码字符（变量 #(\d+)）$/, 'Barcode Characters (Variable #$1)'],
    [/标签: ([\d.]+) × ([\d.]+) mm/g, 'Label: $1 × $2 mm'],
    [/｜ 纸张: ([\d.]+) × ([\d.]+) mm/g, ' | Paper: $1 × $2 mm'],
    [/（(\d+) 列 × (\d+) 行拼版 ([\d.]+) × ([\d.]+) mm）/g, ' ($1 cols × $2 rows, $3 × $4 mm)'],
    [/\[视图旋转 (\d+)°\]/g, '[View rotation $1°]'],
    [/^选中: (.+) #(\d+)(.*)$/, function (m, t, id, rest) { return 'Selected: ' + (EXACT[t] || t) + ' #' + id + rest; }],
    [/^(.+) #(\d+)（双击打开属性）$/, function (m, t, id) { return (EXACT[t] || t) + ' #' + id + ' (double-click to edit properties)'; }],
    [/^对象属性 — (.+) #(\d+)$/, function (m, t, id) { return 'Object Properties — ' + (EXACT[t] || t) + ' #' + id; }],
    [/^(.+) #(\d+) → 变量 #(\d+)$/, function (m, t, id, vid) { return (EXACT[t] || t) + ' #' + id + ' → Variable #' + vid; }],
    [/^已选 (\d+) 个对象$/, function (m, n) { var c = Number(n); return c + (c === 1 ? ' object selected' : ' objects selected'); }],
    [/^已选 (\d+) 张 · 每张停留 ([\d.]+) 秒 · 过渡 ([\d.]+) 秒(（仅 1 张时不轮换）)?$/, function (m, n, it, tr, one) { return n + (Number(n) === 1 ? ' image selected' : ' images selected') + ' · ' + it + ' s each · ' + tr + ' s transition' + (one ? ' (no rotation with 1 image)' : ''); }],
    [/^已选 (\d+) 张 · 每张停留 ([\d.]+) 秒 · 过渡 ([\d.]+) 秒/g, 'Selected $1 images · $2 s each · $3 s transition'],
    [/^([\d.]+) 秒$/, '$1 s'],
    [/^版本 (\d+)$/, 'Version $1'],
    [/^变量 #(\d+)$/, 'Variable #$1'],
    [/^（变量 #(\d+)）$/, ' (Variable #$1)'],
    [/^（变量 #(\d+)）/g, ' (Variable #$1)'],
    [/^(.+)（本版本暂不支持生成）$/, function (m, n) { return (EXACT[n] || n) + ' (not supported in this version)'; }],
    [/^码制：(.+)$/, function (m, n) { return 'Barcode type: ' + (EXACT[n] || n); }],
    [/^纸张（标签纸）：([\d.]+) × ([\d.]+) mm · (自定义|A4 自动)( · 独立于标签)?$/, function (m, w, h, mode, ind) { return 'Paper (label stock): ' + w + ' × ' + h + ' mm · ' + (mode === '自定义' ? 'Custom' : 'A4 Auto') + (ind ? ' · Independent of label' : ''); }],
    [/^(\d+) 个对象 \/ (\d+) 个变量$/, function (m, a, b) { return a + (Number(a) === 1 ? ' object' : ' objects') + ' / ' + b + (Number(b) === 1 ? ' variable' : ' variables'); }],
    [/^(\d+) 个对象$/, function (m, n) { return n + (Number(n) === 1 ? ' object' : ' objects'); }],
    [/^(\d+) 个变量$/, function (m, n) { return n + (Number(n) === 1 ? ' variable' : ' variables'); }],

    // 通用计数/提示
    [/^界面样式：(.+)$/, function (m, n) { return 'UI theme: ' + (EXACT[n] || n); }],
    [/^(圆角外框|网格|对象附加说明|标尺)：(显示|隐藏)$/, function (m, k, v) { var names = { '圆角外框': 'Rounded border', '网格': 'Grid', '对象附加说明': 'Object notes', '标尺': 'Rulers' }; return names[k] + ': ' + (v === '显示' ? 'Shown' : 'Hidden'); }],
    [/^已切换到：(.+)$/, 'Switched to: $1'],
    [/^已切换到已打开的文件：(.+)$/, 'Switched to open file: $1'],
    [/^已打开：(.+)$/, 'Opened: $1'],
    [/^已打开 (\d+) 个标签页，(\d+) 个失败：(.+)$/, function (m, a, b, e) { return 'Opened ' + a + ' tabs, ' + b + ' failed: ' + e; }],
    [/^已打开 (\d+) 个文件到标签页$/, 'Opened $1 files as tabs'],
    [/^打开失败：(.+)$/, 'Open failed: $1'],
    [/^已保存：(.+)$/, 'Saved: $1'],
    [/^保存失败：(.+)$/, 'Save failed: $1'],
    [/^已关闭：(.+)$/, 'Closed: $1'],
    [/^导出失败：(.+)$/, 'Export failed: $1'],
    [/^已导出 PNG：(.+)（([\d.]+) × ([\d.]+) mm @300dpi）$/, function (m, p, w, h) { return 'Exported PNG: ' + p + ' (' + w + ' × ' + h + ' mm @300dpi)'; }],
    [/^已导出 PDF：(.+)$/, 'Exported PDF: $1'],
    [/^打印未完成：(.+)$/, 'Print not completed: $1'],
    [/^打印任务已提交（共 (\d+) 页）$/, 'Print job submitted ($1 pages)'],
    [/^正在检测…$/, 'Checking…'],
    [/^当前已关联：(.+)$/, 'Currently associated: $1'],
    [/^关联失败：(.+)$/, 'Association failed: $1'],
    [/^已恢复 (\d+) 个未保存标签页$/, 'Restored $1 unsaved tabs'],
    [/^已打开 (\d+) 个对象到标签页$/, 'Opened $1 objects as tabs'],
    [/^已插入 (\d+) 个图片对象$/, function (m, n) { var c = Number(n); return 'Inserted ' + c + ' picture object' + (c === 1 ? '' : 's'); }],
    [/^已删除 (\d+) 个对象；(\d+) 个已锁定对象未删除（Ctrl\+L 解锁）$/, function (m, a, b) { return 'Deleted ' + a + ' object(s); ' + b + ' locked object(s) were not deleted (Ctrl+L to unlock)'; }],
    [/^已剪切 (\d+) 个对象$/, 'Cut $1 object(s)'],
    [/^已复制 (\d+) 个对象（Ctrl\+V 粘贴）$/, 'Copied $1 object(s) (Ctrl+V to paste)'],
    [/^已粘贴 (\d+) 个对象$/, 'Pasted $1 object(s)'],
    [/^已旋转 ([+-]?\d+)°$/, 'Rotated $1°'],
    [/^标签视图旋转：(\d+)°$/, 'Label view rotation: $1°'],
    [/^已新建空白标签页（40 × 30 mm）$/, 'New blank label tab created (40 × 30 mm)'],
    [/^“(.+)”有未保存的修改，是否保存？$/, '“$1” has unsaved changes. Save them?'],
    [/^操作失败：(.+)$/, 'Operation failed: $1'],
    [/^未实现的命令：(.+)$/, 'Unimplemented command: $1'],
    [/^正在打开打印对话框…$/, 'Opening print dialog…'],
    [/^导出条码图片：成功 (\d+) 个(?:，失败 (\d+) 个(?:（(.*?)）)?)?$/, function (m, ok, fail, err) { return 'Exported barcode images: ' + ok + ' succeeded' + (fail ? ', ' + fail + ' failed' + (err ? ' (' + err + ')' : '') : ''); }],

    // 条码 / 校验错误
    [/^条码 #(\d+) 内容为空$/, 'Barcode #$1 content is empty'],
    [/^条码 #(\d+)：(.+)$/, 'Barcode #$1: $2'],
    [/条码内容为空/g, 'Barcode content is empty'],
    [/Code128 只支持 ASCII 32~127 的可打印字符（当前含不支持的字符：(.+?)）/g, 'Code 128 supports only printable ASCII 32–127 (unsupported character: $1)'],
    [/Code39 不支持字符：(.+?)（支持 0-9 A-Z 及 - \. 空格 \$ \/ \+ %）/g, 'Code 39 unsupported character: $1 (supported: 0-9 A-Z and - . space $ / + %)'],
    [/Code93 不支持字符：(.+?)（支持 0-9 A-Z 及 - \. 空格 \$ \/ \+ %）/g, 'Code 93 unsupported character: $1 (supported: 0-9 A-Z and - . space $ / + %)'],
    [/Codabar 不支持字符：(.+)$/g, 'Codabar unsupported character: $1'],
    [/^(.+) 只能包含数字$/g, '$1 can contain digits only'],
    [/EAN-13 校验位不正确/g, 'Invalid EAN-13 check digit'],
    [/EAN-13 需要 12 位（自动补校验位）或 13 位数字/g, 'EAN-13 requires 12 digits (check digit added automatically) or 13 digits'],
    [/EAN-8 校验位不正确/g, 'Invalid EAN-8 check digit'],
    [/EAN-8 需要 7 位（自动补校验位）或 8 位数字/g, 'EAN-8 requires 7 digits (check digit added automatically) or 8 digits'],
    [/UPC-A 校验位不正确/g, 'Invalid UPC-A check digit'],
    [/UPC-A 需要 11 位（自动补校验位）或 12 位数字/g, 'UPC-A requires 11 digits (check digit added automatically) or 12 digits'],
    [/ITF-14 需要 13 位（自动补校验位）或 14 位数字/g, 'ITF-14 requires 13 digits (check digit added automatically) or 14 digits'],
    [/ITF-14 校验位不正确/g, 'Invalid ITF-14 check digit'],
    [/二维码编码库未加载/g, 'QR encoder library is not loaded'],
    [/QR Code 内容超出所选版本（版本 (\d+)，纠错 (L|M|Q|H)）的容量，请减小内容或提高版本\/降低纠错等级/g, 'QR Code content exceeds the capacity of the selected version (version $1, correction $2); shorten the content or raise the version / lower the correction level'],
    [/QR Code 内容过长，无法生成/g, 'QR Code content is too long to generate'],
    [/暂不支持的条码类型：(.+)$/g, 'Unsupported barcode type: $1'],
    [/^不支持的条码类型$/g, 'Unsupported barcode type'],
    [/未知码制\((\d+)\)/g, 'Unknown barcode type ($1)'],
    [/^条码 #(\d+)：(.+)$/, 'Barcode #$1: $2'],

    // v3.7.0 批量数据 / 打印前检查 / 打印校准
    [/^预览行号（1–(\d+)）$/, 'Preview row (1–$1)'],
    [/^预计总页数：(\d+)$/, 'Estimated total pages: $1'],
    [/^· (\d+) 行 × (\d+) 列$/, function (m, r, c) { return '· ' + r + ' rows × ' + c + ' cols'; }],
    [/^已导入 (\d+) 列 \/ (\d+) 行：(.+)$/, 'Imported $1 cols / $2 rows: $3'],
    [/^数据行过多（当前 (\d+) 行，上限 5000 行）$/, 'Too many data rows ($1 rows; limit 5000)'],
    [/^数据映射已保存：(.+)$/, 'Data mapping saved: $1'],
    [/^已清除批量数据$/, 'Batch data cleared'],
    [/^已新建打印校准方案：(.+)$/, 'New print calibration profile created: $1'],
    [/^已保存打印校准方案：(.+)$/, 'Print calibration profile saved: $1'],
    [/^发现 (\d+) 个错误，(\d+) 个警告$/, function (m, e, w) { return e + ' error' + (Number(e) === 1 ? '' : 's') + ', ' + w + ' warning' + (Number(w) === 1 ? '' : 's') + ' found'; }],
    [/^变量 #(\d+)（对象 #(\d+)）尚未映射数据列$/, 'Variable #$1 (Object #$2) is not mapped to a data column'],
    [/^数据列 “(.+)” 不存在$/, 'Data column “$1” does not exist'],
    [/^份数列 “(.+)” 不存在$/, 'Copies column “$1” does not exist'],
    [/^份数 “(.*)” 不是 1–999 的整数$/, 'Copies value “$1” is not an integer from 1 to 999'],
    [/^对象 #(\d+) 超出标签范围（(.+)），标签 ([\d.]+) × ([\d.]+) mm$/, function (m, id, where, w, h) { var map = { '左': 'left', '上': 'top', '右': 'right', '下': 'bottom' }; return 'Object #' + id + ' is outside the label bounds (' + where.split('/').map(function (x) { return map[x] || x; }).join('/') + '); label ' + w + ' × ' + h + ' mm'; }],
    [/^对象 #(\d+) 文字内容为空（变量 #(\d+)）$/, 'Object #$1 text content is empty (Variable #$2)'],
    [/^条码 #(\d+) 内容为空（变量 #(\d+)）$/, 'Barcode #$1 content is empty (Variable #$2)'],
    [/^生成数据行失败：(.+)$/, 'Failed to generate data row: $1'],
    [/^对象 #(\d+) 超出标签范围$/, 'Object #$1 is outside the label bounds'],
    [/^总页数 (\d+) 超过上限 2000，请减少数据行或份数$/, 'Total pages $1 exceed the limit of 2000; reduce data rows or copies'],
    [/^正在生成批量打印页面…$/, 'Generating batch print pages…'],
    [/^批量打印任务已提交（共 (\d+) 页）$/, 'Batch print job submitted ($1 pages)'],
    [/^(左|上|右|下)(\/(左|上|右|下))*$/, function (m, s) { var map = { '左': 'left', '上': 'top', '右': 'right', '下': 'bottom' }; return s.split('/').map(function (x) { return map[x] || x; }).join('/'); }],
    [/^批量选项$/, 'Batch Options'],
    [/^字段映射$/, 'Field Mapping'],
    [/^当前行效果预览$/, 'Current Row Preview'],
    // v3.8.0 模板库 / 打印历史
    [/^共 (\d+) 条记录$/, '$1 records'],
    [/^重打任务已提交（共 (\d+) 页）$/, 'Reprint job submitted ($1 pages)'],
    [/^重打失败：(.+)$/, 'Reprint failed: $1'],
    [/^确定删除我的模板“(.+)”吗？此操作不可撤销。$/, 'Delete My Template “$1”? This cannot be undone.'],
    [/^已删除模板：(.+)$/, 'Template deleted: $1'],
    [/^已从模板库打开：(.+)$/, 'Opened from Template Library: $1'],
    [/^已保存到我的模板：(.+)$/, 'Saved to My Templates: $1'],
    [/^UPC-E 内容无效：(.+)$/, 'Invalid UPC-E content: $1'],
    [/^GS1-128 内容无效：(.+)$/, 'Invalid GS1-128 content: $1'],
    [/^Data Matrix 内容无效：(.+)$/, 'Invalid Data Matrix content: $1'],
    [/^PDF417 内容无效：(.+)$/, 'Invalid PDF417 content: $1'],
    [/^UPC-E 编码失败$/, 'UPC-E encoding failed'],
    [/^GS1-128 编码失败$/, 'GS1-128 encoding failed'],
    [/^Data Matrix 编码失败$/, 'Data Matrix encoding failed'],
    [/^PDF417 编码失败$/, 'PDF417 encoding failed'],

    // 杂项 / 文本片段（嵌套 HTML 拆分的节点）
    [/^列 ×$/, 'cols ×'],
    [/^上 \(mm\)$/, 'Top (mm)'],
    [/^下 \(mm\)$/, 'Bottom (mm)'],
    [/、/g, ', '],
    [/ITF-25（交叉二五码）/g, 'ITF-25 (Interleaved 2 of 5)'],
    [/汉信码/g, 'Han Xin Code'],
    [/ 个/g, ' ']
  ];

  var lang = 'zh', observer = null, applying = false;
  var textOrig = new WeakMap();
  var attrOrig = new WeakMap();
  var ATTRS = ['title', 'placeholder', 'aria-label', 'alt'];
  var SKIP_CHILD = /^(SCRIPT|STYLE|CANVAS|TEXTAREA|INPUT|NOSCRIPT)$/;

  function translateCore(core) {
    var out = Object.prototype.hasOwnProperty.call(EXACT, core) ? EXACT[core] : null;
    if (out == null) {
      out = core;
      for (var i = 0; i < RULES.length; i++) {
        if (out == null) break;
        var nxt = out.replace(RULES[i][0], RULES[i][1]);
        if (nxt !== out) out = nxt;
      }
    }
    return out;
  }

  function translate(input) {
    if (input == null || lang !== 'en') return input;
    var s = String(input);
    if (!HAS_ZH.test(s)) return s;
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    if (!m) return s;
    var core = m[2];
    if (!core) return s;
    var out = translateCore(core);
    if (out === core || out == null) return s;
    return m[1] + out + m[3];
  }

  function inNoI18n(node) {
    var el = node && node.nodeType === 1 ? node : (node && node.parentElement);
    return !!(el && el.closest && el.closest('[data-no-i18n]'));
  }

  function doText(node) {
    if (!node || node.nodeType !== 3) return;
    if (inNoI18n(node)) return;
    var raw = node.nodeValue;
    if (raw == null || !HAS_ZH.test(raw)) return;
    var out = translate(raw);
    if (out === raw) return;
    if (!textOrig.has(node)) textOrig.set(node, raw);
    node.nodeValue = out;
  }

  function doAttrs(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.hasAttribute && el.hasAttribute('data-no-i18n')) return;
    var rec = attrOrig.get(el);
    for (var i = 0; i < ATTRS.length; i++) {
      var name = ATTRS[i];
      if (!el.hasAttribute || !el.hasAttribute(name)) continue;
      var raw = el.getAttribute(name);
      if (raw == null || !HAS_ZH.test(raw)) continue;
      var out = translate(raw);
      if (out === raw) continue;
      if (!rec) { rec = {}; attrOrig.set(el, rec); }
      if (!rec[name]) rec[name] = raw;
      el.setAttribute(name, out);
    }
  }

  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) {
      if (root.hasAttribute && root.hasAttribute('data-no-i18n')) return;
      doAttrs(root);
      if (SKIP_CHILD.test(root.tagName || '')) return;
    }
    var kids = root.childNodes;
    if (!kids) return;
    for (var i = 0; i < kids.length; i++) walk(kids[i]);
  }

  function restore(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      if (textOrig.has(root)) root.nodeValue = textOrig.get(root);
      return;
    }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) {
      var rec = attrOrig.get(root);
      if (rec) {
        for (var k in rec) {
          if (Object.prototype.hasOwnProperty.call(rec, k)) {
            try { root.setAttribute(k, rec[k]); } catch (_) {}
          }
        }
      }
    }
    var kids = root.childNodes;
    if (!kids) return;
    for (var i = 0; i < kids.length; i++) restore(kids[i]);
  }

  function onMutations(list) {
    if (lang !== 'en' || applying) return;
    applying = true;
    try {
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.type === 'childList') {
          for (var a = 0; a < m.addedNodes.length; a++) walk(m.addedNodes[a]);
        } else if (m.type === 'characterData') {
          doText(m.target);
        } else if (m.type === 'attributes') {
          doAttrs(m.target);
        }
      }
    } finally { applying = false; }
  }

  function startObserver() {
    if (observer || typeof MutationObserver === 'undefined' || !document.body) return;
    observer = new MutationObserver(onMutations);
    observer.observe(document.body, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ATTRS
    });
  }

  function setLang(next) {
    next = next === 'en' ? 'en' : 'zh';
    if (observer) { observer.disconnect(); observer = null; }
    lang = next;
    try { document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN'; } catch (_) {}
    if (document.body) {
      restore(document.body);
      if (lang === 'en') walk(document.body);
    }
    if (lang === 'en') startObserver();
    return lang;
  }

  function apply(root) {
    if (lang !== 'en') return;
    walk(root || document.body);
  }

  function getLang() { return lang; }

  window.LabelI18N = {
    translate: translate,
    t: translate,
    setLang: setLang,
    getLang: getLang,
    apply: apply,
    hasChinese: function (s) { return HAS_ZH.test(String(s == null ? '' : s)); },
    _exact: EXACT
  };
})();