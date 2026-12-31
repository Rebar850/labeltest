# labeltest

**English** | [简体中文](README.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform: Windows](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0078D6.svg)](#installation)
[![Version](https://img.shields.io/badge/Version-3.6.1-blue.svg)](https://github.com/Rebar850/labeltest/releases/latest)

labeltest is a local, offline label design and layout application for Windows, built with Electron. It recreates the everyday workflow of LabelShop 6.37 and is compatible with the `.lsdx` (XML) label template format. The project is a clean-room implementation: **no account, no network access, and no licensing module** — unzip it and use it offline.

Current version: **v3.6.1**

## Installation

Download the latest Windows x64 archive from [GitHub Releases](https://github.com/Rebar850/labeltest/releases/latest):

- `labeltest-desktop-v3.6.1-win64.zip`

Extract the archive and run `labeltest-win32-x64\labeltest.exe`. The application is unsigned. If Windows SmartScreen appears on first launch, choose **More info → Run anyway**. The application is fully offline and does not access the network.

## Features

### Objects and Layout

- **Text**: single-line and multi-line text, horizontal and vertical alignment, font family, font size, bold / italic / underline / strikethrough, text color, rotation, character templates, and data-variable binding.
- **Barcodes**: Code 128, Code 39, Code 93, Codabar, EAN-13, EAN-8, UPC-A, ITF-25, ITF-14, and QR Code; configurable X-dimension, bar width ratio, bar height, human-readable text, character templates, and colors.
- **Shapes and images**: lines, rectangles, ellipses, and images (PNG / JPG / GIF / WebP / BMP).
- **Layout tools**: align left / right / top / bottom, center horizontally / vertically, snap to all four paper edges, equal width / height, distribute horizontally / vertically, rotate, group, lock, z-order controls, and 0.1 mm grid snapping.
- **Labels and paper**: label dimensions, row and column layouts, gaps, margins, rounded outer border, print paper settings, and multi-up layouts; centering and edge alignment are calculated against the actual print paper dimensions.
- **Extended workspace**: a 10 mm editable margin surrounds the canvas, supporting negative coordinates and objects placed outside the label boundary, so elements can be dragged beyond the label while laying out a design.

### Files and Output

- Open, edit, and save LabelShop `.lsdx` templates while preserving their original structural fields.
- Drag `.lsdx` / `.xml` label files directly into the window to open them, and drag images onto the canvas.
- Multiple document tabs, recent files, autosave, and crash recovery after an unexpected exit.
- Print preview, system printing, PNG export (300 dpi), PDF export, and barcode image export.
- Associate `.lsdx` files with the current Windows user (no system-wide registry changes).

### Interface and Languages

- Five interface themes: Blue, Dark, Silver, Aqua, and Anime · Hanabi.
- The Anime · Hanabi theme includes a five-image background slideshow: choose which images participate, add custom images, and configure per-slide duration, transition duration, and transition effect (Wallpaper Engine-style immersive transitions).
- Adjustable canvas paper opacity (50% translucent by default); it does not affect printing or export output.
- The interface defaults to Simplified Chinese and can be switched to **English** under **Settings → Interface Language**. In Chinese mode, top-level menus and settings entries show bilingual labels (for example, `设置/Settings`).

### Keyboard Shortcuts

| Shortcut | Action | Shortcut | Action |
|---|---|---|---|
| `Ctrl+N` / `Ctrl+O` | New tab / Open | `Ctrl+S` / `Ctrl+Shift+S` | Save / Save As |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo | `Ctrl+X` / `Ctrl+C` / `Ctrl+V` | Cut / Copy / Paste |
| `Ctrl+A` | Select all | `Delete` | Delete |
| `Ctrl+D` | Duplicate in place | `Ctrl+G` / `Ctrl+U` | Group / Ungroup |
| `Ctrl+T` / `Ctrl+W` | New / Close tab | `Ctrl+Tab` | Switch to next tab |
| `Ctrl++` / `Ctrl+-` | Zoom in / Zoom out | `Ctrl+Mouse wheel` | Zoom canvas |
| `F1` | Shortcuts and help | `Alt+Enter` | Open full properties for the selected object |

## Development

Requirements: Windows 10/11 x64, Node.js (version 22 or later recommended), and npm.

```bash
git clone https://github.com/Rebar850/labeltest.git
cd labeltest
npm ci
npm start
```

Build the Windows x64 package:

```bash
npm run pack
```

The packaged output is written to `dist/labeltest-win32-x64/`.

### Running Tests

The tests run through Electron. Each test file launches its own window; some tests write screenshots or intermediate files to `test/out/` (ignored by `.gitignore`).

```bash
npx electron test/smoke.js
npx electron test/features.js
npx electron test/v34.js
```

Additional regression tests live in `test/`, including `rotate.js` and `v21.js` through `v34.js`, and can be run individually as needed. Self-contained `.lsdx` sample files are provided in `test/fixtures/`.

## Project Structure

```text
labeltest/
├─ app/                     # Renderer UI and application logic
│  ├─ assets/               # Bundled Hanabi background images
│  ├─ editor.js             # Main editor logic
│  ├─ i18n.js               # Chinese / English translation layer
│  ├─ index.html
│  └─ style.css
├─ lib/                     # Barcode, .lsdx parser/serializer, rendering modules
│  ├─ vendor/qrcode.js
│  ├─ barcode.js
│  ├─ lsdx.js
│  └─ render.js
├─ test/                    # Electron automated tests and fixtures
├─ docs/screenshots/        # UI screenshots directory
├─ main.js                  # Electron main-process entry point
├─ menu.js                  # Native menu template (Chinese / English)
├─ ipc.js                   # Main-process IPC, file dialogs, and printing
├─ preload.js               # Preload script
├─ package.json
├─ package-lock.json
├─ LICENSE
├─ THIRD-PARTY-NOTICES.md
├─ README.md                # Simplified Chinese README
└─ README_EN.md             # English README
```

## Compatibility and Legal Notes

- This project is an independent clean-room implementation. It is not affiliated with LabelShop and does not contain the original application, licensing modules, or original resource files.
- `.lsdx` is a compatible file format; LabelShop is a trademark or product name of its respective owner and is referenced only to describe file compatibility.
- The bundled anime-style background images were created by the project author using generative tools. They are used for interface decoration only and are never included in the label canvas, printing, or exported output.
- Third-party open-source components and their licenses are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Development Note

The majority of the code in this project was written by **DeepSeek v4.1 Flash 1214**.

## License

Licensed under the [MIT License](LICENSE). Copyright (c) 2026 Rebar850.
