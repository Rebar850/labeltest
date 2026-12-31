# labeltest

**简体中文** | [English](README_EN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform: Windows](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0078D6.svg)](#下载安装)

一个面向 Windows 的本地单机标签设计排版软件，使用 Electron 构建。对标 LabelShop 6.37 的常用功能，兼容 `.lsdx`（XML）模板格式；全部代码为 clean-room 原创重写，**无账号、无联网、无授权模块**，解压即可离线使用。

当前版本：**v3.8.0**

## 下载安装

前往 [GitHub Releases](https://github.com/Rebar850/labeltest/releases/latest) 下载最新版 Windows x64 压缩包：

- `labeltest-desktop-<版本>-win64.zip`（例如 `labeltest-desktop-v3.8.0-win64.zip`）

解压后双击 `labeltest-win32-x64\labeltest.exe` 启动。软件未签名，首次运行如果 Windows SmartScreen 提示，请选择“更多信息 → 仍要运行”。软件完全离线，不访问网络。

## 主要功能

### 对象与排版

- **文字**：单行 / 多行、水平与垂直对齐、字体、字号、粗体 / 斜体 / 下划线 / 删除线、文字颜色、旋转、字符模板、绑定数据变量。
- **条码**：Code 128、Code 39、Code 93、Codabar、EAN-13、EAN-8、UPC-A、UPC-E、GS1-128、ITF-25、ITF-14、QR Code、Data Matrix、PDF417；支持 X 尺寸、条宽比、码高、可读字符、字符模板与颜色设置。
- **图形**：直线、矩形、椭圆、图片（PNG / JPG / GIF / WebP / BMP）。
- **布局**：左 / 右 / 顶 / 底对齐、水平 / 垂直居中、纸张四边靠齐、等宽 / 等高、水平 / 垂直分布、旋转、组合、锁定、层次调整、0.1mm 网格吸附。
- **标签与纸张**：标签尺寸、行列拼版、间距、边空、圆角外框、打印纸张设置、多联拼版；对象居中与靠边按实际打印纸张尺寸计算。
- **大工作区**：编辑画布四周提供 10mm 可编辑工作区，支持负坐标和超出标签边界，对象可拖到标签外继续排版。

### 文件与输出

- 打开、编辑、保存 LabelShop `.lsdx` 模板，保留原始结构字段。
- 支持把 `.lsdx` / `.xml` 标签文件直接拖进窗口打开，支持拖入图片到画布。
- 多标签页、最近文件、自动保存与异常退出后的崩溃恢复。
- 打印预览、系统打印、导出 PNG（300dpi）、导出 PDF、导出条码图片。
- **模板库**：内置 6 个常用模板（产品 50×30、物流发货 100×100、价格 40×20、货位 70×30、姓名贴 60×20、二维码 40×40），支持分类筛选与搜索；可把当前标签保存到本机“我的模板”，随时打开或删除。
- **打印历史与重打**：本机保留最近 20 次打印记录（缩略图、时间、页数、尺寸），可一键重打并复用当时的模板与批量数据。
- **批量数据打印**：导入 CSV / TSV / TXT 数据文件，自动识别分隔符与 UTF-8 / GBK 编码，支持字段映射、行号 / 日期 / 序列号虚拟列、每行份数 / 份数列、前 8 行数据表、当前行效果预览与一次合并批量打印；可把字段映射保存为 `.lsdx.data.json`，再次导入同表头数据时自动复用。
- **打印前检查**：打印、打印预览与导出 PDF 前自动检查对象越界、空文字、空条码、非法条码、未映射字段与非法份数；错误会阻断并列出明细，仅警告时可确认继续。
- **打印校准偏移**：在系统选项中维护多个命名校准方案（X / Y 偏移，±30 mm，精度 0.1 mm），仅作用于系统打印与批量打印，不影响 PNG 与 PDF 导出。
- 支持将 `.lsdx` 关联到当前 Windows 用户（不写系统级注册表）。

### 界面与语言

- 五套界面主题：蓝色、黑色、银色、水绿色、二次元·花火。
- 二次元·花火主题内置 5 张背景轮播：可勾选参与轮播的图片、自定义图片、每张停留时间、过渡时间与过渡效果（类似 Wallpaper Engine 的沉浸式过渡）。
- 画布纸张支持透明度调节（默认 50% 半透明），不影响打印与导出。
- 默认简体中文界面，可在 **设置 → 界面语言** 切换为 **English**；中文模式下顶部菜单与设置入口显示中英双语标注（如 `设置/Settings`）。

### 快捷键

| 快捷键 | 功能 | 快捷键 | 功能 |
|---|---|---|---|
| `Ctrl+N` / `Ctrl+O` | 新建标签页 / 打开 | `Ctrl+S` / `Ctrl+Shift+S` | 保存 / 另存为 |
| `Ctrl+Z` / `Ctrl+Y` | 撤消 / 恢复 | `Ctrl+X` / `Ctrl+C` / `Ctrl+V` | 剪切 / 复制 / 粘贴 |
| `Ctrl+A` | 全选 | `Delete` | 删除 |
| `Ctrl+D` | 原地复制 | `Ctrl+G` / `Ctrl+U` | 组合 / 取消组合 |
| `Ctrl+T` / `Ctrl+W` | 新建 / 关闭标签页 | `Ctrl+Tab` | 切换下一个标签页 |
| `Ctrl++` / `Ctrl+-` | 放大 / 缩小 | `Ctrl+滚轮` | 缩放画布 |
| `F1` | 快捷键与帮助 | `Alt+Enter` | 打开选中对象完整属性 |

## 开发与运行

环境要求：Windows 10/11 x64、Node.js（建议 22 或更新版本）与 npm。

```bash
git clone https://github.com/Rebar850/labeltest.git
cd labeltest
npm ci
npm start
```

打包 Windows x64 版本：

```bash
npm run pack
```

打包产物输出到 `dist/labeltest-win32-x64/`。

### 运行测试

测试通过 Electron 运行，每个测试文件会启动独立窗口，部分测试会在 `test/out/` 生成截图或中间文件（已被 `.gitignore` 忽略）。

```bash
npx electron test/smoke.js
npx electron test/features.js
npx electron test/v34.js
npx electron test/v37.js
npx electron test/v38.js
```

其余回归测试位于 `test/`，包括 `rotate.js` 与 `v21.js` ~ `v38.js`，可按需逐个运行。`test/fixtures/` 中提供了自包含的 `.lsdx` 示例文件。

## 项目结构

```text
labeltest/
├─ app/                     # 渲染进程界面与逻辑
│  ├─ assets/               # 内置花火背景图
│  ├─ editor.js             # 编辑器主逻辑
│  ├─ i18n.js               # 中文 / English 界面翻译层
│  ├─ index.html
│  └─ style.css
├─ lib/                     # 条码、lsdx 解析/序列化、渲染等核心模块
│  ├─ vendor/qrcode.js
│  ├─ vendor/bwip-js-min.js # 扩展条码（UPC-E / GS1-128 / Data Matrix / PDF417）
│  ├─ batch.js              # 批量数据解析、虚拟列与字段映射
│  ├─ barcode.js
│  ├─ lsdx.js
│  └─ render.js
├─ test/                    # Electron 自动化测试与 fixtures
├─ docs/screenshots/        # 界面截图目录
├─ main.js                  # Electron 主进程入口
├─ menu.js                  # 原生菜单模板（中文 / English）
├─ ipc.js                   # 主进程 IPC、文件对话框与打印
├─ preload.js               # 预加载脚本
├─ package.json
├─ package-lock.json
├─ LICENSE
├─ THIRD-PARTY-NOTICES.md
├─ README.md                # 简体中文说明
└─ README_EN.md             # English README
```

## 兼容性与合规声明

- 本项目为独立 clean-room 实现，与 LabelShop 官方无关，不包含原版程序、授权模块或原版资源文件。
- `.lsdx` 为兼容的文件格式；LabelShop 是其权利人的商标或产品名称，本项目仅用于说明文件兼容性。
- 界面内置的二次元背景图由项目作者使用生成式工具制作，仅用于界面装饰，不会进入标签画布、打印或导出内容。
- 项目使用的第三方开源组件及许可证说明见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 开发说明

本项目主要代码由 **DeepSeek v4.1 Flash 1214** 编写。

## 许可证

本项目基于 [MIT License](LICENSE) 开源，Copyright (c) 2026 Rebar850。
