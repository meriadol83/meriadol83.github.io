/*!
 * PDF 합치기 · 분할 · 회전 · 워터마크
 * pdf-lib를 이용해 브라우저 안에서만 처리합니다. 파일은 서버로 전송되지 않습니다.
 */
(function () {
  'use strict';

  var T = window.Tools;
  var $ = T.$;

  var items = [];      // { id, name, size, bytes, pageCount }
  var seq = 0;
  var baseBytes = null;
  var busy = false;

  var els = {
    input: $('#fileInput'),
    drop: $('#drop'),
    list: $('#fileList'),
    summary: $('#fileSummary'),
    status: $('#pdfStatus'),
    opStatus: $('#opStatus'),
    btnClear: $('#btnClear'),
    btnMerge: $('#btnMerge'),
    btnExtract: $('#btnExtract'),
    btnSplitAll: $('#btnSplitAll'),
    btnRotate: $('#btnRotate'),
    btnWatermark: $('#btnWatermark')
  };

  function msg(ko, en) { return T.t({ ko: ko, en: en }); }

  function totalPages() {
    return items.reduce(function (sum, it) { return sum + it.pageCount; }, 0);
  }

  function totalBytes() {
    return items.reduce(function (sum, it) { return sum + it.size; }, 0);
  }

  function setBusy(on) {
    busy = on;
    syncButtons();
  }

  function syncButtons() {
    var has = items.length > 0 && !busy;
    els.btnMerge.disabled = !has;
    els.btnExtract.disabled = !has;
    els.btnSplitAll.disabled = !has;
    els.btnRotate.disabled = !has;
    els.btnWatermark.disabled = !has;
    els.btnClear.disabled = items.length === 0 || busy;
  }

  function render() {
    els.list.innerHTML = '';
    items.forEach(function (it, i) {
      var li = document.createElement('li');
      li.className = 'file-item';

      var idx = document.createElement('span');
      idx.className = 'idx';
      idx.textContent = String(i + 1);

      var info = document.createElement('div');
      info.className = 'grow';
      var name = document.createElement('div');
      name.className = 'fname';
      name.textContent = it.name;
      name.title = it.name;
      var meta = document.createElement('div');
      meta.className = 'fmeta';
      meta.textContent = it.pageCount + msg('쪽', ' pages') + ' · ' + T.formatBytes(it.size);
      info.appendChild(name);
      info.appendChild(meta);

      var actions = document.createElement('div');
      actions.className = 'fx';

      var up = document.createElement('button');
      up.type = 'button';
      up.className = 'icon-btn';
      up.textContent = '↑';
      up.title = msg('위로', 'Move up');
      up.setAttribute('aria-label', msg('위로 이동', 'Move up'));
      up.disabled = i === 0;
      up.addEventListener('click', function () { move(i, -1); });

      var down = document.createElement('button');
      down.type = 'button';
      down.className = 'icon-btn';
      down.textContent = '↓';
      down.title = msg('아래로', 'Move down');
      down.setAttribute('aria-label', msg('아래로 이동', 'Move down'));
      down.disabled = i === items.length - 1;
      down.addEventListener('click', function () { move(i, 1); });

      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'icon-btn danger';
      del.textContent = '✕';
      del.title = msg('삭제', 'Remove');
      del.setAttribute('aria-label', msg('목록에서 삭제', 'Remove from list'));
      del.addEventListener('click', function () { remove(i); });

      actions.appendChild(up);
      actions.appendChild(down);
      actions.appendChild(del);

      li.appendChild(idx);
      li.appendChild(info);
      li.appendChild(actions);
      els.list.appendChild(li);
    });

    if (items.length) {
      els.summary.textContent = msg(
        '총 ' + items.length + '개 파일 · ' + totalPages() + '쪽 · ' + T.formatBytes(totalBytes()),
        items.length + ' file(s) · ' + totalPages() + ' page(s) · ' + T.formatBytes(totalBytes())
      );
    } else {
      els.summary.textContent = '';
    }
    syncButtons();
  }

  function invalidate() {
    baseBytes = null;
  }

  function move(index, delta) {
    var target = index + delta;
    if (target < 0 || target >= items.length) return;
    var tmp = items[index];
    items[index] = items[target];
    items[target] = tmp;
    invalidate();
    render();
  }

  function remove(index) {
    items.splice(index, 1);
    invalidate();
    render();
  }

  function addFiles(fileList) {
    if (!fileList || !fileList.length) return;
    T.setStatus(els.status, msg('파일을 읽는 중…', 'Reading files…'), 'busy');

    var queue = Array.prototype.slice.call(fileList);
    var rejected = [];
    var task = Promise.resolve();

    queue.forEach(function (file) {
      task = task.then(function () {
        var isPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
        if (!isPdf) {
          rejected.push(file.name + msg(' (PDF 아님)', ' (not a PDF)'));
          return null;
        }
        return file.arrayBuffer().then(function (buf) {
          var bytes = new Uint8Array(buf);
          return window.PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
            .then(function (doc) {
              items.push({
                id: ++seq,
                name: file.name,
                size: file.size,
                bytes: bytes,
                pageCount: doc.getPageCount()
              });
            })
            .catch(function () {
              rejected.push(file.name + msg(' (열 수 없음)', ' (could not open)'));
            });
        });
      });
    });

    task.then(function () {
      invalidate();
      render();
      if (rejected.length) {
        T.setStatus(els.status, msg('열지 못한 파일: ', 'Skipped: ') + rejected.join(', '), 'err');
        setTimeout(function () { if (!busy) T.setStatus(els.status, '', ''); }, 8000);
      } else {
        T.setStatus(els.status, '', '');
      }
    }).catch(function (err) {
      T.setStatus(els.status, msg('파일을 읽지 못했습니다: ', 'Could not read the file: ') + (err && err.message ? err.message : err), 'err');
    });
  }

  /* ---------------- 기본 문서(합친 결과) ----------------
     합친 결과는 바이트로 캐시하고, 작업마다 새 문서로 읽어 들여
     회전·워터마크 같은 수정이 다음 작업에 누적되지 않게 합니다. */

  function getBaseBytes() {
    if (baseBytes) return baseBytes;
    var lib = window.PDFLib;
    baseBytes = lib.PDFDocument.create().then(function (out) {
      var chain = Promise.resolve();
      items.forEach(function (it) {
        chain = chain.then(function () {
          return lib.PDFDocument.load(it.bytes, { ignoreEncryption: true, updateMetadata: false })
            .then(function (src) { return out.copyPages(src, src.getPageIndices()); })
            .then(function (pages) { pages.forEach(function (p) { out.addPage(p); }); });
        });
      });
      return chain.then(function () {
        try {
          out.setTitle('Merged by 생활계산소 Tools');
          out.setProducer('생활계산소 Tools (https://meriadol83.github.io/tools/)');
        } catch (e) { /* 메타데이터 실패는 무시 */ }
        return out.save();
      });
    });
    return baseBytes;
  }

  function freshBase() {
    return getBaseBytes().then(function (bytes) {
      return window.PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    });
  }

  function withBase(labelKo, labelEn, fn) {
    if (busy) return;
    setBusy(true);
    T.setStatus(els.opStatus, msg(labelKo, labelEn), 'busy');
    Promise.resolve()
      .then(fn)
      .catch(function (err) {
        T.setStatus(els.opStatus, msg('처리 중 문제가 생겼습니다: ', 'Something went wrong: ') + (err && err.message ? err.message : err), 'err');
      })
      .then(function () { setBusy(false); });
  }

  function savePdf(doc, filename, doneKo, doneEn) {
    return doc.save().then(function (bytes) {
      T.download(new Blob([bytes], { type: 'application/pdf' }), filename);
      T.setStatus(els.opStatus, msg(doneKo, doneEn), 'ok');
      T.toast(msg('다운로드를 시작했습니다', 'Download started'));
    });
  }

  /* ---------------- 범위 파싱 ---------------- */

  function parseRanges(str, total) {
    var pages = [];
    String(str || '').split(',').forEach(function (part) {
      part = part.trim();
      if (!part) return;
      var m = part.match(/^(\d+)\s*[-~]\s*(\d+)$/);
      var open = part.match(/^(\d+)\s*[-~]$/);
      var single = part.match(/^(\d+)$/);
      var a, b, i;
      if (m) {
        a = parseInt(m[1], 10);
        b = parseInt(m[2], 10);
        if (a > b) { var tmp = a; a = b; b = tmp; }
        for (i = a; i <= b; i++) if (i >= 1 && i <= total) pages.push(i - 1);
      } else if (open) {
        a = parseInt(open[1], 10);
        for (i = a; i <= total; i++) if (i >= 1) pages.push(i - 1);
      } else if (single) {
        a = parseInt(single[1], 10);
        if (a >= 1 && a <= total) pages.push(a - 1);
      }
    });
    return pages.filter(function (v, i, arr) { return arr.indexOf(v) === i; });
  }

  /* ---------------- 동작 ---------------- */

  els.input.addEventListener('change', function (e) {
    addFiles(e.target.files);
    e.target.value = '';
  });

  ['dragenter', 'dragover'].forEach(function (evt) {
    els.drop.addEventListener(evt, function (e) {
      e.preventDefault();
      els.drop.classList.add('drag');
    });
  });
  ['dragleave', 'drop'].forEach(function (evt) {
    els.drop.addEventListener(evt, function (e) {
      e.preventDefault();
      els.drop.classList.remove('drag');
    });
  });
  els.drop.addEventListener('drop', function (e) {
    if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
  });

  els.btnClear.addEventListener('click', function () {
    items = [];
    invalidate();
    render();
    T.setStatus(els.opStatus, '', '');
    T.setStatus(els.status, '', '');
  });

  els.btnMerge.addEventListener('click', function () {
    withBase('PDF를 합치는 중…', 'Merging PDFs…', function () {
      return getBaseBytes().then(function (bytes) {
        T.download(new Blob([bytes], { type: 'application/pdf' }), 'merged.pdf');
        T.setStatus(els.opStatus, msg('합친 PDF를 내려받았습니다.', 'Merged PDF downloaded.'), 'ok');
        T.toast(msg('다운로드를 시작했습니다', 'Download started'));
      });
    });
  });

  els.btnExtract.addEventListener('click', function () {
    var total = totalPages();
    var pages = parseRanges($('#rangeInput').value, total);
    if (!pages.length) {
      T.setStatus(els.opStatus, msg('페이지 범위를 확인하세요. 예: 1-3,5', 'Check the page range. Example: 1-3,5'), 'err');
      return;
    }
    withBase('선택한 페이지만 뽑는 중…', 'Extracting pages…', function () {
      var lib = window.PDFLib;
      return freshBase().then(function (base) {
        return lib.PDFDocument.create().then(function (out) {
          return out.copyPages(base, pages).then(function (copied) {
            copied.forEach(function (p) { out.addPage(p); });
            return savePdf(out, 'pages.pdf',
              pages.length + msg('쪽을 추출했습니다.', ' page(s) extracted.'),
              pages.length + ' page(s) extracted.');
          });
        });
      });
    });
  });

  els.btnSplitAll.addEventListener('click', function () {
    withBase('낱장 PDF로 나누는 중…', 'Splitting into single pages…', function () {
      var lib = window.PDFLib;
      var zip = new window.JSZip();
      var chain = Promise.resolve();
      return freshBase().then(function (base) {
        var total = base.getPageCount();
        for (var i = 0; i < total; i++) {
          (function (index) {
            chain = chain.then(function () {
              return lib.PDFDocument.create().then(function (one) {
                return one.copyPages(base, [index]).then(function (copied) {
                  one.addPage(copied[0]);
                  return one.save();
                });
              }).then(function (bytes) {
                zip.file('page-' + String(index + 1).padStart(3, '0') + '.pdf', bytes);
              });
            });
          })(i);
        }
        return chain.then(function () {
          return zip.generateAsync({ type: 'blob', compression: 'STORE' });
        }).then(function (blob) {
          T.download(blob, 'split-pages.zip');
          T.setStatus(els.opStatus, total + msg('쪽을 낱장 PDF로 나눠 ZIP으로 내려받았습니다.', ' pages split into single PDFs and downloaded as a ZIP.'), 'ok');
          T.toast(msg('ZIP 다운로드를 시작했습니다', 'ZIP download started'));
        });
      });
    });
  });

  els.btnRotate.addEventListener('click', function () {
    var angle = parseInt($('#rotateAngle').value, 10) || 90;
    withBase('페이지를 회전하는 중…', 'Rotating pages…', function () {
      var lib = window.PDFLib;
      return freshBase().then(function (base) {
        var total = base.getPageCount();
        var scope = $('#rotateScope').value.trim();
        var pages = scope ? parseRanges(scope, total) : base.getPageIndices();
        if (!pages.length) {
          T.setStatus(els.opStatus, msg('적용할 페이지 범위를 확인하세요.', 'Check the page range to apply.'), 'err');
          return null;
        }
        var all = base.getPages();
        pages.forEach(function (i) {
          var page = all[i];
          var current = page.getRotation().angle || 0;
          page.setRotation(lib.degrees((current + angle) % 360));
        });
        return savePdf(base, 'rotated.pdf',
          pages.length + msg('쪽을 ' + angle + '° 회전했습니다.', ' page(s) rotated by ' + angle + '°.'),
          pages.length + ' page(s) rotated by ' + angle + '°.');
      });
    });
  });

  var wmOpacity = $('#wmOpacity');
  function syncOpacity() {
    var v = wmOpacity.value + '%';
    if ($('#wmOpacityVal')) $('#wmOpacityVal').textContent = v;
    if ($('#wmOpacityVal2')) $('#wmOpacityVal2').textContent = v;
  }
  wmOpacity.addEventListener('input', syncOpacity);
  syncOpacity();

  els.btnWatermark.addEventListener('click', function () {
    var text = $('#wmText').value.trim();
    var size = Math.max(8, Math.min(160, parseInt($('#wmSize').value, 10) || 48));
    var opacity = Math.max(0.03, Math.min(0.6, (parseInt(wmOpacity.value, 10) || 18) / 100));
    var hex = $('#wmColor').value.match(/^#([0-9a-f]{6})$/i);
    if (!text) {
      T.setStatus(els.opStatus, msg('워터마크 문구를 입력하세요.', 'Enter watermark text.'), 'err');
      return;
    }
    if (/[^\u0000-\u00ff]/.test(text)) {
      T.setStatus(els.opStatus, msg('워터마크 문구는 영문·숫자만 지원합니다. (PDF 표준 글꼴에 한글 없음)', 'Watermark text supports Latin letters and digits only (the built-in PDF font has no CJK glyphs).'), 'err');
      return;
    }
    var rgbArr = [0.85, 0.19, 0.14];
    if (hex) {
      rgbArr = [
        parseInt(hex[1].slice(0, 2), 16) / 255,
        parseInt(hex[1].slice(2, 4), 16) / 255,
        parseInt(hex[1].slice(4, 6), 16) / 255
      ];
    }

    withBase('워터마크를 넣는 중…', 'Adding watermark…', function () {
      var lib = window.PDFLib;
      return freshBase().then(function (base) {
        return base.embedFont(lib.StandardFonts.HelveticaBold).then(function (font) {
          var pages = base.getPages();
          var theta = Math.PI / 4;
          var textWidth = font.widthOfTextAtSize(text, size);
          pages.forEach(function (page) {
            var w = page.getWidth();
            var h = page.getHeight();
            var x0 = w / 2 - (textWidth / 2) * Math.cos(theta) + (size * 0.35) * Math.sin(theta);
            var y0 = h / 2 - (textWidth / 2) * Math.sin(theta) - (size * 0.35) * Math.cos(theta);
            page.drawText(text, {
              x: x0,
              y: y0,
              size: size,
              font: font,
              color: lib.rgb(rgbArr[0], rgbArr[1], rgbArr[2]),
              opacity: opacity,
              rotate: lib.degrees(45)
            });
          });
          return savePdf(base, 'watermarked.pdf',
            pages.length + msg('쪽에 워터마크를 넣었습니다.', ' page(s) watermarked.'),
            pages.length + ' page(s) watermarked.');
        });
      });
    });
  });

  /* ---------------- 탭 ---------------- */

  var tabs = T.$$('.tabs [role="tab"]');
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      tabs.forEach(function (t2) {
        t2.setAttribute('aria-selected', t2 === tab ? 'true' : 'false');
        var panel = document.getElementById(t2.getAttribute('aria-controls'));
        if (panel) panel.classList.toggle('active', t2 === tab);
      });
    });
  });

  document.addEventListener('langchange', function () {
    render();
    syncOpacity();
  });

  if (!window.PDFLib) {
    T.setStatus(els.status, msg('PDF 엔진을 불러오지 못했습니다. 페이지를 새로 고쳐 주세요.', 'Could not load the PDF engine. Please reload the page.'), 'err');
  }

  render();
})();
