# 第三方组件说明

本项目使用以下第三方开源组件，其版权与许可证归各自作者所有，具体条款以各依赖包内附带的 `LICENSE` 文件为准：

| 组件 | 用途 | 许可证 |
|---|---|---|
| Electron | Windows 桌面运行时（内含 Chromium、Node.js 等组件） | MIT；随包附带 `LICENSE` / `LICENSES.chromium.html` |
| qrcode-generator | QR 二维码编码 | MIT |
| bwip-js | 扩展一维 / 二维条码编码（UPC-E、GS1-128、Data Matrix、PDF417，浏览器单文件版） | MIT；许可证文件见 `lib/vendor/bwip-js.LICENSE*` |
| jsqr | QR 二维码解码（仅测试） | Apache-2.0 |
| pngjs | PNG 图像处理（仅测试） | MIT |
| @electron/packager | Windows 打包工具（仅开发） | BSD-2-Clause |

> 说明：上表为整理时按项目 `package.json` 与常见许可证信息列出的清单，正式发布前请以 `node_modules` 中各依赖包自带的许可证文件为准，并补充本项目直接使用的其他素材/字体的授权信息。