/*
 * labeltest · lib/render.js  (v2.0 桌面版)
 * .lsdx 标签的 Canvas 渲染内核（clean-room 实现，依据 .lsdx 字段含义 + 官方缩略图逐像素校准）。
 *
 * 单位：.lsdx 内部长度单位 = 0.01 mm（label 4000×3000 → 40×30 mm）。
 * 字号：font@height = 磅×100（900 → 9pt）；1pt = 35.2778 units。
 * 水平缩放：font@width = 百分比×10000（3700 → 37%）。
 *
 * 用法：
 *   LabelRender.render(ctx, doc, { scale, showBorder, printMode })
 *   LabelRender.renderSheet(ctx, doc, { scale, showBorder, printMode })
 *   LabelRender.loadImages(doc).then(...)
 *   LabelRender.renderToCanvas(doc, pxPerUnit, opts)
 */
(function (global) {
  'use strict';

  var PT_UNITS = 25.4 / 72 * 100; // 1pt = 0.352778mm = 35.2778 units
  var DEFAULT_FONT = 'Verdana';
  var IMG_CACHE = {};

  function attr(el, k, d) {
    if (!el) return d;
    var v = el.getAttribute(k);
    return v == null ? d : v;
  }
  function numAttr(el, k, d) {
    if (!el) return d;
    var v = parseFloat(el.getAttribute(k));
    return isNaN(v) ? d : v;
  }
  function childEl(el, tag) {
    if (!el) return null;
    var list = el.getElementsByTagName(tag);
    return list && list.length ? list[0] : null;
  }
  function parseColor(s, dflt) {
    if (!s) return dflt || '#000000';
    var p = String(s).split(',');
    if (p.length >= 3) {
      var r = parseInt(p[0], 10), g = parseInt(p[1], 10), b = parseInt(p[2], 10);
      if (!isNaN(r) && !isNaN(g) && !isNaN(b)) return 'rgb(' + r + ',' + g + ',' + b + ')';
    }
    return s;
  }
  function buildFont(fontEl, px) {
    var fam = attr(fontEl, 'facename', DEFAULT_FONT) || DEFAULT_FONT;
    var style = parseInt(attr(fontEl, 'style', '0'), 10) || 0;
    var italic = attr(fontEl, 'italic', '0') === '1' || (style & 2) === 2;
    var bold = (style & 1) === 1;
    return (italic ? 'italic ' : '') + (bold ? 'bold ' : '') + px + 'px "' + fam + '", "Microsoft YaHei", "SimSun", sans-serif';
  }
  function metrics(ctx, px) {
    var m = ctx.measureText('Mg');
    var asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent;
    if (!(asc > 0) || !(desc >= 0)) { asc = px * 0.8; desc = px * 0.2; }
    return { asc: asc, desc: desc };
  }
  function parseRotation(el) {
    var r = String(attr(el, 'rotation', 'none')).toLowerCase();
    if (!r || r === 'none' || r === '0') return 0;
    if (r === '90' || r === 'right' || r === 'rotate90') return 90;
    if (r === '180') return 180;
    if (r === '270' || r === 'left' || r === 'rotate270') return 270;
    var n = parseFloat(r);
    return isNaN(n) ? 0 : n;
  }
  function parseMirror(el) {
    // hormirror：0 无；1 水平镜像；2 垂直镜像；3 水平+垂直（REA 属性簇：hormirror）
    var v = parseInt(attr(el, 'hormirror', '0'), 10) || 0;
    return { sx: (v === 1 || v === 3) ? -1 : 1, sy: (v === 2 || v === 3) ? -1 : 1 };
  }
  function boxOf(el) {
    var left = numAttr(el, 'left', 0), top = numAttr(el, 'top', 0);
    var right = numAttr(el, 'right', 0), bottom = numAttr(el, 'bottom', 0);
    return { left: left, top: top, right: right, bottom: bottom, w: right - left, h: bottom - top };
  }
  function withRotation(ctx, el, box, fn) {
    var rot = parseRotation(el);
    var mir = parseMirror(el);
    var cx = (box.left + box.right) / 2, cy = (box.top + box.bottom) / 2;
    if (!rot && mir.sx === 1 && mir.sy === 1) { fn(); return; }
    ctx.save();
    ctx.translate(cx, cy);
    if (rot) ctx.rotate(rot * Math.PI / 180);
    if (mir.sx !== 1 || mir.sy !== 1) ctx.scale(mir.sx, mir.sy);
    ctx.translate(-cx, -cy);
    fn();
    ctx.restore();
  }

  // ---------- 文本对象 ----------
  function wrapLines(ctx, text, maxW) {
    // 多行模式：按空格分词换行；超长单词按字符拆
    var rawLines = String(text).split('\n');
    var out = [];
    for (var li = 0; li < rawLines.length; li++) {
      var words = rawLines[li].split(' ');
      var cur = '';
      for (var i = 0; i < words.length; i++) {
        var w = words[i];
        var test = cur ? (cur + ' ' + w) : w;
        if (ctx.measureText(test).width <= maxW || !cur) {
          if (ctx.measureText(test).width > maxW && !cur) {
            // 单词本身超宽：逐字符拆
            var piece = '';
            for (var c = 0; c < w.length; c++) {
              var t2 = piece + w.charAt(c);
              if (ctx.measureText(t2).width > maxW && piece) { out.push(piece); piece = w.charAt(c); }
              else piece = t2;
            }
            cur = piece;
          } else cur = test;
        } else {
          out.push(cur);
          cur = w;
          if (ctx.measureText(cur).width > maxW) {
            var piece2 = '';
            for (var c2 = 0; c2 < w.length; c2++) {
              var t3 = piece2 + w.charAt(c2);
              if (ctx.measureText(t3).width > maxW && piece2) { out.push(piece2); piece2 = w.charAt(c2); }
              else piece2 = t3;
            }
            cur = piece2;
          }
        }
      }
      out.push(cur);
    }
    return out;
  }

function drawTextObject(ctx, el, data, doc) {
    var box = boxOf(el);
    // 常规属性·边空（marginl/margint/marginr/marginb）：文字排版区域 = 对象框向内收缩
    var mL = numAttr(el, 'marginl', 0), mT = numAttr(el, 'margint', 0);
    var mR = numAttr(el, 'marginr', 0), mB = numAttr(el, 'marginb', 0);
    var left = box.left + mL, top = box.top + mT, right = box.right - mR, bottom = box.bottom - mB;
    if (right <= left) { left = box.left; right = box.right; }
    if (bottom <= top) { top = box.top; bottom = box.bottom; }
    var boxW = right - left, boxH = bottom - top;
    var fontEl = childEl(el, 'font');
    var textEl = childEl(el, 'text');
    var pt = numAttr(fontEl, 'height', 900) / 100; // 9pt
    if (!(pt > 0)) pt = 9;
    var px = pt * PT_UNITS;
    var hscale = numAttr(fontEl, 'width', 10000) / 10000;
    if (!(hscale > 0)) hscale = 1;

    withRotation(ctx, el, box, function () {
      ctx.font = buildFont(fontEl, px);
      // 黑底白字（font@bkcolor 非白色时填充对象背景；REA 字体对话框 211：黑底白字）
      var bkRaw = attr(fontEl, 'bkcolor', '255,255,255');
      if (bkRaw && String(bkRaw).replace(/\s+/g, '') !== '255,255,255') {
        ctx.save();
        ctx.fillStyle = parseColor(bkRaw, '#ffffff');
        ctx.fillRect(box.left, box.top, box.w, box.h);
        ctx.restore();
      }
      ctx.fillStyle = parseColor(attr(fontEl, 'color', ''), '#000000');
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      var met = metrics(ctx, px);
      var asc = met.asc, desc = met.desc;
      var lineH0 = asc + desc;

      var text = String(data == null ? '' : data);
      text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      // 字符模板（text@template=1 且 templtestr 非空时生效）
      if (textEl && attr(textEl, 'template', '0') === '1' && attr(textEl, 'templtestr', '')) {
        text = global.LabelBarcode ? global.LabelBarcode.formatTemplate(attr(textEl, 'templtestr', ''), text) : text;
      }
      var tvalign = String(attr(el, 'tvalign', '0'));
      var halign = String(attr(el, 'halign', '0'));
      var valignAttr = String(attr(el, 'valign', '0'));
      var textType = textEl ? String(attr(textEl, 'type', '0')) : '0';
      var textAlign = textEl ? String(attr(textEl, 'align', '0')) : '0';
      // 字符剪裁（text@cut≠0）：超出对象（含边空）区域的部分裁掉
      if (textEl && attr(textEl, 'cut', '0') !== '0') {
        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, boxW, boxH);
        ctx.clip();
      }
      // 行距：text@spactype 0 单倍行距 / 1 一倍半行距 / 2 两倍行距（REA 字符串 0x1328ac8）
      var lineMult = 1;
      if (textEl) {
        var stype = String(attr(textEl, 'spactype', '0'));
        if (stype === '1') lineMult = 1.5;
        else if (stype === '2') lineMult = 2;
      }
      var lineH = lineH0 * lineMult;

      // 圆形文字（type=2）：半径 circr / 角度 circstart / 弧度 circradian / 回绕方向 circway / 文字方向 circtw
      if (textType === '2' && textEl) {
        var chars = Array.from(text.replace(/\n/g, ''));
        if (!chars.length) { if (textEl && attr(textEl, 'cut', '0') !== '0') ctx.restore(); return; }
        var arcDeg = numAttr(textEl, 'circradian', 0);
        if (!(arcDeg > 0)) arcDeg = 360;
        if (arcDeg > 360) arcDeg = 360;
        var startDeg = numAttr(textEl, 'circstart', 0);
        var R = numAttr(textEl, 'circr', 0);
        if (!(R > 0)) R = Math.max(50, boxW / (2 * Math.PI));
        var way = String(attr(textEl, 'circway', '0')); // 0 顺时针 / 1 逆时针
        var tw = String(attr(textEl, 'circtw', '0'));   // 0 文字上方朝外 / 1 朝内
        var dir = (way === '1') ? -1 : 1;
        var cx = (box.left + box.right) / 2, cy = (box.top + box.bottom) / 2;
        var totalW = 0, ws = [];
        for (var ci = 0; ci < chars.length; ci++) { var cw = ctx.measureText(chars[ci]).width * hscale; ws.push(cw); totalW += cw; }
        if (!(totalW > 0)) totalW = 1;
        var cum = 0;
        for (var cj = 0; cj < chars.length; cj++) {
          var midFrac = (cum + ws[cj] / 2) / totalW;
          var th = (startDeg + dir * midFrac * arcDeg) * Math.PI / 180;
          var pxp = cx + R * Math.sin(th), pyp = cy - R * Math.cos(th);
          ctx.save();
          ctx.translate(pxp, pyp);
          ctx.rotate(th + (tw === '1' ? Math.PI : 0));
          ctx.translate(-ws[cj] / 2, 0);
          ctx.scale(hscale, 1);
          ctx.fillText(chars[cj], 0, 0);
          ctx.restore();
          cum += ws[cj];
        }
        if (textEl && attr(textEl, 'cut', '0') !== '0') ctx.restore();
        return;
      }

      var lines = text.split('\n');
      // 官方行为（官方缩略图校准）：行尾多余的空行不占行高
      while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();

      // 多行模式：按框宽自动折行（先按 hscale=1 测量，再乘 hscale 比较）
      if (textType === '1' && boxW > 0) {
        var joined = lines.join('\n');
        ctx.save();
        ctx.font = buildFont(fontEl, px);
        // 测量时去掉横向缩放
        var wrapped = wrapLines(ctx, joined, boxW / hscale);
        ctx.restore();
        lines = wrapped;
      }

      var blockH = lines.length * lineH;
      var startTop;
      if (tvalign === '1' || valignAttr === 'bottom') startTop = bottom - blockH;
      else if (tvalign === '2' || tvalign === 'center' || valignAttr === 'center') startTop = top + (boxH - blockH) / 2;
      else startTop = top;
      // 基线校准偏移（units）：官方缩略图逐像素对比得官方基线比 Chrome fontBoundingBox 略低约 1px(≈16 units)
      var baseDelta = 16;

      var underline = attr(fontEl, 'underline', '0') === '1';
      var strike = attr(fontEl, 'steikeout', '0') === '1';
      // 对齐：drawobj@halign 优先；text@align（0 左 1 中 2 右 3 撑满）
      if (halign === '0' && textAlign !== '0') halign = textAlign;
      // 文字停靠（撑满时）：text@textposition 0 两端 / 1 左侧 / 2 右侧 / 3 居中
      var dock = textEl ? String(attr(textEl, 'textposition', '0')) : '0';

      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (line.length === 0) continue;
        var rawW = ctx.measureText(line).width * hscale;
        var x = left;
        var lineScale = hscale;
        if (halign === '1' || halign === 'center' || halign === 'c') x = left + (boxW - rawW) / 2;
        else if (halign === '2' || halign === 'right' || halign === 'r') x = right - rawW;
        else if (halign === '3' || halign === 'fill' || halign === 'justify') {
          // 撑满：按文字停靠方式布局（REA CHM：文字停靠）
          if (rawW > boxW && boxW > 0) {
            lineScale = hscale * boxW / rawW;
            x = left;
          } else if (dock === '0') {
            // 两端：固定字形宽度，把多余宽度均分到字符间距（多字符时）
            var lchars = Array.from(line);
            if (lchars.length > 1 && boxW > rawW) {
              var extra = (boxW - rawW) / (lchars.length - 1);
              var baselineS = startTop + i * lineH + asc + baseDelta;
              var cur = left;
              for (var si = 0; si < lchars.length; si++) {
                var chW = ctx.measureText(lchars[si]).width * hscale;
                ctx.save();
                ctx.translate(cur, baselineS);
                ctx.scale(hscale, 1);
                ctx.fillText(lchars[si], 0, 0);
                ctx.restore();
                cur += chW + extra;
              }
              continue;
            }
            x = left;
          } else if (dock === '2') x = right - rawW;
          else if (dock === '3') x = left + (boxW - rawW) / 2;
          else x = left;
        }
        var baseline = startTop + i * lineH + asc + baseDelta;
        ctx.save();
        ctx.translate(x, baseline);
        ctx.scale(lineScale, 1);
        ctx.fillText(line, 0, 0);
        if (underline || strike) {
          var uw = ctx.measureText(line).width;
          var th = Math.max(px * 0.05, 4);
          if (underline) ctx.fillRect(0, px * 0.08, uw, th);
          if (strike) ctx.fillRect(0, -px * 0.30, uw, th);
        }
        ctx.restore();
      }
      if (textEl && attr(textEl, 'cut', '0') !== '0') ctx.restore();
    });
  }

  // ---------- 条码对象 ----------
  function drawBarcodeObject(ctx, el, data, doc, scale) {
    var box = boxOf(el);
    var left = box.left, top = box.top, right = box.right, bottom = box.bottom;
    var boxW = box.w, boxH = box.h;
    var barEl = childEl(el, 'barcode');
    var fontEl = childEl(el, 'font');
    var opt1 = childEl(el, 'baroption');
    var opt2 = childEl(el, 'baroption2');
    var btype = String(attr(barEl, 'btype', '2'));
    var high = numAttr(barEl, 'high', 0);
    if (!(high > 0)) high = Math.max(boxH * 0.6, 100);
    var readable = parseInt(attr(barEl, 'readable', '3'), 10);
    if (isNaN(readable)) readable = 3;
    var ready = numAttr(barEl, 'ready', 100);

    withRotation(ctx, el, box, function () {
      var text = String(data == null ? '' : data).replace(/[\r\n]+/g, '');
      var res = null, errMsg = null;
      if (barEl && attr(barEl, 'templet', '0') === '1' && attr(barEl, 'templtestr', '')) {
        text = global.LabelBarcode ? global.LabelBarcode.formatTemplate(attr(barEl, 'templtestr', ''), text) : text;
      }
      try {
        if (!text.length) errMsg = '条码内容为空';
        else {
          var qrecc = attr(barEl, 'qrecc', '');
          if (!qrecc && opt2) {
            var qrnum = parseInt(attr(opt2, 'qrecc', '1'), 10);
            qrecc = ['L', 'M', 'Q', 'H'][isNaN(qrnum) ? 1 : Math.max(0, Math.min(3, qrnum))];
          }
          var qrver = opt2 ? (parseInt(attr(opt2, 'qrver', '0'), 10) || 0) : 0;
          var codaSch = opt1 ? parseInt(attr(opt1, 'codabarschar', '0'), 10) || 0 : 0;
          var codaEch = opt1 ? parseInt(attr(opt1, 'codabarechar', '0'), 10) || 0 : 0;
          var stchar = opt1 ? attr(opt1, 'stchar', '0') === '1' : false;
          res = global.LabelBarcode.encode(text, {
            btype: btype,
            radio: numAttr(barEl, 'radio', 300),
            qrecc: qrecc || 'M',
            qrver: qrver,
            schar: 'ABCD'.charAt(Math.max(0, Math.min(3, codaSch))),
            echar: 'ABCD'.charAt(Math.max(0, Math.min(3, codaEch))),
            stchar: stchar
          });
        }
      } catch (e) { errMsg = e.message || String(e); }

      ctx.fillStyle = '#000000';
      var dispText = text;
      if (res) dispText = res.text != null ? res.text : text;
      if (res && res.kind === '1d') {
        var bits = res.bits, n = bits.length;
        var barwidth = numAttr(barEl, 'barwidth', 1000);
        if (!(barwidth > 0)) barwidth = 1000;
        var modUnits = barwidth * 0.0254;
        if (modUnits * n > boxW + 0.01) modUnits = boxW / n;
        // 缩减量（barcode@reduction，百分比：缩减“条”的打印宽度）
        var red = numAttr(barEl, 'reduction', 0);
        if (!(red > 0)) red = 0; if (red > 50) red = 50;
        var barF = 1 - red / 100;
        // (旋转情形在 withRotation 下用矢量 fillRect，无旋转时走 GDI 闭区间像素取整)
        var rot = parseRotation(el);
        // 无旋转时仍须叠加外部变换（工作区 pad / 拼版单元偏移 / 视图缩放），
        // 不能把矩阵重置为单位阵后只乘 scale，否则条码会整体错位到标签左上角。
        var tm = !rot && ctx.getTransform ? ctx.getTransform() : null;
        var snap = !!(tm && Math.abs(tm.b) < 1e-6 && Math.abs(tm.c) < 1e-6 && tm.a > 0 && tm.d > 0);
        if (snap) {
          var devLeft = left * tm.a + tm.e, devMod = modUnits * tm.a;
          var devT = Math.round(top * tm.d + tm.f), devB = Math.round((top + high) * tm.d + tm.f);
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.fillStyle = '#000000';
          var i0 = 0;
          while (i0 < n) {
            if (bits.charAt(i0) === '1') {
              var j0 = i0;
              while (j0 < n && bits.charAt(j0) === '1') j0++;
              var sh0 = (j0 - i0) * (1 - barF) / 2;
              var dx0 = Math.round(devLeft + (i0 + sh0) * devMod);
              var dx1 = Math.round(devLeft + (j0 - sh0) * devMod);
              if (dx1 < dx0) dx1 = dx0;
              ctx.fillRect(dx0, devT, dx1 - dx0 + 1, devB - devT + 1);
              i0 = j0;
            } else i0++;
          }
          ctx.restore();
        } else {
          var mw = modUnits;
          var ii = 0;
          while (ii < n) {
            if (bits.charAt(ii) === '1') {
              var jj = ii;
              while (jj < n && bits.charAt(jj) === '1') jj++;
              var sh = (jj - ii) * (1 - barF) / 2;
              ctx.fillRect(left + (ii + sh) * mw, top, (jj - ii) * barF * mw + 0.02, high);
              ii = jj;
            } else ii++;
          }
        }
      } else if (res && res.kind === '2d') {
        var mat = res.matrix, nr = mat.length, nc = mat[0].length, quiet = res.quiet || 0;
        var totC = nc + quiet * 2, totR = nr + quiet * 2;
        var availW = Math.max(boxW, 1), availH = Math.max(high > 0 ? high : boxW, 1);
        var cell = Math.min(availW / totC, availH / totR);
        if (!(cell > 0)) cell = availW / Math.max(1, totC);
        var drawW = totC * cell, drawH = totR * cell;
        var ox = left + (boxW - drawW) / 2, oy = top + (availH - drawH) / 2;
        var rot2 = parseRotation(el);
        var tm2 = !rot2 && ctx.getTransform ? ctx.getTransform() : null;
        var snap2 = !!(tm2 && Math.abs(tm2.b) < 1e-6 && Math.abs(tm2.c) < 1e-6 && tm2.a > 0 && tm2.d > 0);
        if (snap2) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.fillStyle = '#000000';
          for (var rr = 0; rr < nr; rr++) {
            var cc0 = 0;
            while (cc0 < nc) {
              if (mat[rr][cc0]) {
                var cc1 = cc0;
                while (cc1 < nc && mat[rr][cc1]) cc1++;
                var X0 = Math.round((ox + (quiet + cc0) * cell) * tm2.a + tm2.e);
                var X1 = Math.round((ox + (quiet + cc1) * cell) * tm2.a + tm2.e);
                var Y0 = Math.round((oy + (quiet + rr) * cell) * tm2.d + tm2.f);
                var Y1 = Math.round((oy + (quiet + rr + 1) * cell) * tm2.d + tm2.f);
                ctx.fillRect(X0, Y0, Math.max(1, X1 - X0), Math.max(1, Y1 - Y0));
                cc0 = cc1;
              } else cc0++;
            }
          }
          ctx.restore();
        } else {
          ctx.fillStyle = '#000000';
          for (var r2 = 0; r2 < nr; r2++) for (var c2 = 0; c2 < nc; c2++) {
            if (mat[r2][c2]) ctx.fillRect(ox + (quiet + c2) * cell, oy + (quiet + r2) * cell, cell + 0.02, cell + 0.02);
          }
        }
        high = drawH;
      } else {
        ctx.fillStyle = '#c00';
        ctx.font = '10pt "Microsoft YaHei", sans-serif';
        ctx.textBaseline = 'top'; ctx.textAlign = 'left';
        ctx.fillText(errMsg || '条码生成失败', left, top);
        return;
      }

      if (readable > 0 && dispText.length && !(res && res.kind === '2d')) {
        var pt = numAttr(fontEl, 'height', 900) / 100; if (!(pt > 0)) pt = 9;
        var px = pt * PT_UNITS;
        var fscale = numAttr(fontEl, 'width', 10000) / 10000; if (!(fscale > 0)) fscale = 1;
        ctx.font = buildFont(fontEl, px);
        ctx.fillStyle = parseColor(attr(fontEl, 'color', ''), '#000000');
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        var met = metrics(ctx, px);
        var tw = ctx.measureText(dispText).width * fscale;
        var ralign = String(attr(barEl, 'ralign', '2'));
        var x = left + (boxW - tw) / 2;
        if (ralign === '0' || ralign === 'left') x = left;
        else if (ralign === '1' || ralign === 'right') x = right - tw;
        var baseline = top + high + ready + met.asc;
        ctx.save();
        ctx.translate(x, baseline);
        ctx.scale(fscale, 1);
        ctx.fillText(dispText, 0, 0);
        ctx.restore();
      }
    });
  }

  // ---------- 图形对象：直线 / 矩形 / 椭圆 / 图片 ----------
  function applyLineType(ctx, el, lw) {
    // linetype：0 实线 / 1 虚线 / 2 点线 / 3 点划线 / 4 双点划线（线条和方框对象属性）
    var lt = parseInt(attr(el, 'linetype', '0'), 10) || 0;
    var u = lw > 0 ? lw : 20;
    if (lt === 1) ctx.setLineDash([u * 3, u * 2]);
    else if (lt === 2) ctx.setLineDash([u, u * 1.5]);
    else if (lt === 3) ctx.setLineDash([u * 4, u * 1.5, u, u * 1.5]);
    else if (lt === 4) ctx.setLineDash([u * 4, u * 1.5, u, u * 1.5, u, u * 1.5]);
    else ctx.setLineDash([]);
  }
  function drawLineObject(ctx, el) {
    var box = boxOf(el);
    withRotation(ctx, el, box, function () {
      var lw = numAttr(el, 'linewidth', 20);
      ctx.save();
      ctx.strokeStyle = parseColor(attr(el, 'color', '0,0,0'), '#000');
      ctx.lineWidth = lw;
      ctx.lineCap = 'butt';
      applyLineType(ctx, el, lw);
      ctx.beginPath();
      ctx.moveTo(box.left, box.top);
      ctx.lineTo(box.right, box.bottom);
      ctx.stroke();
      ctx.restore();
    });
  }
  function drawShapeObject(ctx, el, kind) {
    var box = boxOf(el);
    withRotation(ctx, el, box, function () {
      var col = parseColor(attr(el, 'color', '0,0,0'), '#000');
      var fill = attr(el, 'fill', '0') === '1';
      var lw = numAttr(el, 'linewidth', 20);
      ctx.save();
      ctx.lineWidth = lw;
      ctx.strokeStyle = col;
      ctx.fillStyle = parseColor(attr(el, 'fillcolor', ''), col);
      applyLineType(ctx, el, lw);
      var rnd = numAttr(el, 'roundness', 0);
      if (kind === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(box.left + box.w / 2, box.top + box.h / 2, Math.max(0.1, box.w / 2), Math.max(0.1, box.h / 2), 0, 0, Math.PI * 2);
      } else if (rnd > 0) {
        roundRectPath(ctx, box.left, box.top, box.w, box.h, Math.min(rnd, box.w / 2, box.h / 2));
      } else {
        ctx.beginPath();
        ctx.rect(box.left, box.top, box.w, box.h);
      }
      if (fill) ctx.fill();
      if (attr(el, 'noborder', '0') !== '1' && lw > 0) ctx.stroke();
      ctx.restore();
    });
  }

  function imgKey(data) { return String(data).length + ':' + String(data).slice(0, 120); }
  function drawPictureObject(ctx, el) {
    var box = boxOf(el);
    var imgEl = childEl(el, 'image');
    var data = imgEl ? attr(imgEl, 'data', '') : '';
    withRotation(ctx, el, box, function () {
      var im = data ? IMG_CACHE[imgKey(data)] : null;
      if (im && im.complete && im.naturalWidth > 0) {
        ctx.drawImage(im, box.left, box.top, box.w, box.h);
      } else {
        ctx.save();
        ctx.strokeStyle = '#9aa7b8'; ctx.setLineDash([40, 30]); ctx.lineWidth = 12;
        ctx.strokeRect(box.left, box.top, box.w, box.h);
        ctx.fillStyle = '#9aa7b8'; ctx.font = '8pt "Microsoft YaHei", sans-serif';
        ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
        ctx.fillText(data ? '图片加载中…' : '图片对象', box.left + box.w / 2, box.top + box.h / 2);
        ctx.restore();
      }
    });
  }

  // 预加载文档内所有图片（导出/打印前 await）
  var IMG_REV = 0;
  function loadImages(doc) {
    var promises = [];
    var els = doc.objectEls();
    for (var i = 0; i < els.length; i++) {
      if (els[i].getAttribute('type') !== 'drawpicture') continue;
      var imgEl = childEl(els[i], 'image');
      var data = imgEl ? attr(imgEl, 'data', '') : '';
      if (!data) continue;
      var key = imgKey(data);
      if (IMG_CACHE[key]) continue;
      (function (key, data) {
        promises.push(new Promise(function (resolve) {
          var im = new Image();
          im.onload = function () { IMG_CACHE[key] = im; IMG_REV++; resolve(); };
          im.onerror = function () { resolve(); };
          im.src = data;
        }));
      })(key, data);
    }
    return Promise.all(promises);
  }

  // ---------- 外框（form corner=1 的圆角边框） ----------
  function roundRectPath(ctx, x, y, w, h, r) {
    if (r > w / 2) r = w / 2;
    if (r > h / 2) r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function drawBorder(ctx, doc, W, H, printMode, opts) {
    var formEl = doc.formEl();
    // 标签形状（form@corner）：0 直角矩形 / 1 圆角矩形 / 2 圆形（宽度高度为两个方向直径）
    var corner = formEl ? parseInt(attr(formEl, 'corner', '1'), 10) : 1;
    if (isNaN(corner)) corner = 1;
    var editor = !!(opts && opts.editorMode) && !printMode;
    var inset = 12;
    function shapePath() {
      if (corner === 0) {
        ctx.beginPath();
        ctx.rect(inset, inset, W - inset * 2, H - inset * 2);
      } else if (corner === 2) {
        ctx.beginPath();
        ctx.ellipse(W / 2, H / 2, Math.max(1, W / 2 - inset), Math.max(1, H / 2 - inset), 0, 0, Math.PI * 2);
      } else if (corner > 0) {
        roundRectPath(ctx, inset, inset, W - inset * 2, H - inset * 2, 120);
      }
    }
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (editor) {
      // 编辑界面预览：用主题强调色细线 + 柔和光晕替代生硬的黑粗框；打印/导出仍走原文件黑色边框
      var bc = (opts && opts.borderColor) || '#2563eb';
      shapePath();
      ctx.strokeStyle = bc;
      ctx.globalAlpha = 0.13;
      ctx.lineWidth = 28;
      ctx.stroke();
      shapePath();
      ctx.strokeStyle = bc;
      ctx.globalAlpha = 0.64;
      ctx.lineWidth = 8;
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 18; // 0.18mm（打印/导出保持原样）
      shapePath();
      ctx.stroke();
    }
    // 孔洞（form@hole/holesize）：仅在编辑时显示，不实际输出（REA CHM 标签属性页说明）
    if (!printMode && formEl && parseInt(attr(formEl, 'hole', '0'), 10) > 0) {
      var hs = numAttr(formEl, 'holesize', 0);
      if (hs > 0) {
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.setLineDash([40, 30]);
        ctx.lineWidth = 12;
        ctx.strokeStyle = '#444';
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, hs / 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // ---------- 绘制单个标签内容（不含白底） ----------
  function drawLabel(ctx, doc, opts) {
    opts = opts || {};
    var size = doc.labelSize();
    var W = size.w, H = size.h;
    var printMode = !!opts.printMode;
    if (opts.showBorder !== false) drawBorder(ctx, doc, W, H, printMode, opts);
    var link = doc.linkMap();
    var objects = doc.objects();
    for (var i = 0; i < objects.length; i++) {
      var o = objects[i];
      if (printMode && o.el.getAttribute('noprint') === '1') continue;
      var vid = link[o.id];
      var data = vid != null ? doc.varText(vid) : '';
      try {
        if (o.type === 'drawtext') drawTextObject(ctx, o.el, data, doc);
        else if (o.type === 'drawbarcode') drawBarcodeObject(ctx, o.el, data, doc, opts.scale || 1);
        else if (o.type === 'drawline') drawLineObject(ctx, o.el);
        else if (o.type === 'drawrect') drawShapeObject(ctx, o.el, 'rect');
        else if (o.type === 'drawellipse') drawShapeObject(ctx, o.el, 'ellipse');
        else if (o.type === 'drawpicture') drawPictureObject(ctx, o.el);
        else {
          var l = numAttr(o.el, 'left', 0), t = numAttr(o.el, 'top', 0), r = numAttr(o.el, 'right', 0), b = numAttr(o.el, 'bottom', 0);
          ctx.save(); ctx.strokeStyle = '#f80'; ctx.setLineDash([40, 30]); ctx.lineWidth = 12;
          ctx.strokeRect(l, t, r - l, b - t); ctx.restore();
        }
      } catch (e) {
        // 单个对象渲染失败不影响其它对象
        if (global.console) console.error('render object failed', o.id, e);
      }
      if (opts.showObjInfo) {
        var memo = o.el.getAttribute('memo');
        if (memo) {
          var bx = boxOf(o.el);
          ctx.save();
          ctx.fillStyle = 'rgba(37,99,235,0.85)';
          ctx.font = '7pt "Microsoft YaHei", sans-serif';
          ctx.textBaseline = 'top'; ctx.textAlign = 'left';
          ctx.fillText(memo.split('\n')[0], bx.left + 10, bx.top + 6);
          ctx.restore();
        }
      }
    }
  }

  // ---------- 主入口：单枚 ----------
  function paperFill(ctx, W, H, opts) {
    var pa = opts && opts.paperAlpha != null ? Number(opts.paperAlpha) : 1;
    if (isNaN(pa)) pa = 1;
    pa = Math.max(0, Math.min(1, pa));
    if (pa <= 0) return;
    ctx.fillStyle = pa >= 1 ? '#ffffff' : 'rgba(255,255,255,' + pa + ')';
    ctx.fillRect(0, 0, W, H);
  }
  function render(ctx, doc, opts) {
    opts = opts || {};
    var scale = opts.scale || 1;
    var size = doc.labelSize();
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    paperFill(ctx, size.w, size.h, opts);
    var o2 = {};
    for (var k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) o2[k] = opts[k];
    o2.scale = scale;
    drawLabel(ctx, doc, o2);
    ctx.restore();
  }

  // ---------- 拼版（多联） ----------
  function sheetInfo(doc) {
    var ls = doc.labelSize();
    var labelEl = doc.labelEl();
    var pageEl = doc.pageEl();
    var rows = labelEl ? Math.max(1, parseInt(attr(labelEl, 'rows', '1'), 10) || 1) : 1;
    var cols = labelEl ? Math.max(1, parseInt(attr(labelEl, 'cols', '1'), 10) || 1) : 1;
    var rowgap = labelEl ? numAttr(labelEl, 'rowgap', 200) : 200;
    var colgap = labelEl ? numAttr(labelEl, 'colgap', 300) : 300;
    var pl = pageEl ? numAttr(pageEl, 'left', 100) : 100;
    var pt = pageEl ? numAttr(pageEl, 'top', 0) : 0;
    var pr = pageEl ? numAttr(pageEl, 'right', 100) : 100;
    var pb = pageEl ? numAttr(pageEl, 'bottom', 0) : 0;
    var w = pl + cols * ls.w + (cols - 1) * colgap + pr;
    var h = pt + rows * ls.h + (rows - 1) * rowgap + pb;
    return { rows: rows, cols: cols, rowgap: rowgap, colgap: colgap, pageLeft: pl, pageTop: pt, pageRight: pr, pageBottom: pb, cellW: ls.w, cellH: ls.h, w: w, h: h };
  }
  function renderSheet(ctx, doc, opts) {
    opts = opts || {};
    var scale = opts.scale || 1;
    var pad = Number(opts.pad) || 0; // 编辑画布扩展工作区（units）：纸张外仍绘制对象，方便超边/负坐标编辑
    var si = sheetInfo(doc);
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, pad * scale, pad * scale);
    paperFill(ctx, si.w, si.h, opts);
    for (var r = 0; r < si.rows; r++) {
      for (var c = 0; c < si.cols; c++) {
        var dx = si.pageLeft + c * (si.cellW + si.colgap);
        var dy = si.pageTop + r * (si.cellH + si.rowgap);
        ctx.save();
        ctx.translate(dx, dy);
        var o2 = {};
        for (var k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) o2[k] = opts[k];
        o2.scale = scale;
        drawLabel(ctx, doc, o2);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function renderToCanvas(doc, pxPerUnit, opts) {
    opts = opts || {};
    var sheet = !!opts.sheet;
    var size = sheet ? sheetInfo(doc) : doc.labelSize();
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(size.w * pxPerUnit));
    c.height = Math.max(1, Math.round(size.h * pxPerUnit));
    var ctx = c.getContext('2d');
    var o = {};
    for (var k in opts) if (Object.prototype.hasOwnProperty.call(opts, k)) o[k] = opts[k];
    o.scale = pxPerUnit;
    if (sheet) renderSheet(ctx, doc, o); else render(ctx, doc, o);
    return c;
  }

  var api = {
    render: render, renderSheet: renderSheet, renderToCanvas: renderToCanvas,
    sheetInfo: sheetInfo, loadImages: loadImages, imageRev: function () { return IMG_REV; }, drawLabel: drawLabel,
    PT_UNITS: PT_UNITS, parseRotation: parseRotation, boxOf: boxOf
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.LabelRender = api;
})(typeof window !== 'undefined' ? window : globalThis);