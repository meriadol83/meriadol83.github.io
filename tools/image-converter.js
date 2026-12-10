/*!
 * 이미지 일괄 압축 · 리사이즈 · 포맷 변환
 * Canvas API로 브라우저 안에서만 처리합니다. 원본 파일은 건드리지 않습니다.
 */
(function () {
  'use strict';

  var T = window.Tools;
  var $ = T.$;

  var MAX_CANVAS_EDGE = 12000;

  var items = [];     // { id, file, name, size, width, height, thumb }
  var results = [];   // { id, name, blob, size, width, height, url, srcSize }
  var seq = 0;
  var busy = false;
  var webpOk = null;

  var els = {
    input: $('#fileInput'),
    drop: $('#drop'),
    fmt: $('#fmt'),
    maxEdge: $('#maxEdge'),
    useTarget: $('#useTarget'),
    targetKb: $('#targetKb'),
    quality: $('#quality'),
    qualityVal: $('#qualityVal'),
    qualityVal2: $('#qualityVal2'),
    btnConvert: $('#btnConvert'),
    btnZip: $('#btnZip'),
    btnClear: $('#btnClear'),
    status: $('#status'),
    grid: $('#grid'),
    summary: $('#summary'),
    emptyHint: $('#emptyHint'),
    stats: $('#stats'),
    statBefore: $('#statBefore'),
    statAfter: $('#statAfter'),
    statSaved: $('#statSaved')
  };

  function msg(ko, en) { return T.t({ ko: ko, en: en }); }

  /* ---------------- WebP 지원 확인 ---------------- */

  function checkWebp() {
    if (webpOk !== null) return Promise.resolve(webpOk);
    var c = document.createElement('canvas');
    c.width = c.height = 1;
    return new Promise(function (resolve) {
      c.toBlob(function (blob) {
        webpOk = !!blob && blob.type === 'image/webp';
        resolve(webpOk);
      }, 'image/webp', 0.8);
    });
  }

  function hideUnsupportedFormats() {
    checkWebp().then(function (ok) {
      if (!ok) {
        var opt = els.fmt.querySelector('option[value="image/webp"]');
        if (opt) opt.remove();
      }
    });
  }

  /* ---------------- 파일 읽기 ---------------- */

  function decode(file) {
    if (window.createImageBitmap) {
      return window.createImageBitmap(file, { imageOrientation: 'from-image' })
        .catch(function () { return window.createImageBitmap(file); })
        .catch(function () { return decodeWithImg(file); });
    }
    return decodeWithImg(file);
  }

  function decodeWithImg(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () { resolve(img); };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error(msg('이미지를 열 수 없습니다', 'Cannot open image')));
      };
      img.src = url;
    });
  }

  function addFiles(fileList) {
    if (!fileList || !fileList.length) return;
    var queue = Array.prototype.slice.call(fileList);
    var rejected = [];
    var chain = Promise.resolve();
    var done = 0;

    queue.forEach(function (file) {
      chain = chain.then(function () {
        if (!/^image\//.test(file.type) && !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)) {
          rejected.push(file.name);
          return null;
        }
        return decode(file).then(function (img) {
          var w = img.width || img.naturalWidth;
          var h = img.height || img.naturalHeight;
          items.push({
            id: ++seq,
            file: file,
            name: file.name,
            size: file.size,
            width: w,
            height: h
          });
        }).catch(function () {
          rejected.push(file.name);
        }).then(function () {
          done++;
          T.setStatus(els.status, msg(done + '/' + queue.length + ' 읽는 중…', 'reading ' + done + '/' + queue.length + '…'), 'busy');
        });
      });
    });

    chain.then(function () {
      syncButtons();
      T.setStatus(els.status,
        rejected.length
          ? msg('열지 못한 파일: ' + rejected.join(', '), 'Skipped: ' + rejected.join(', '))
          : '',
        rejected.length ? 'err' : '');
      if (items.length && !results.length) {
        T.setStatus(els.status, msg(items.length + '장 준비됨 — [변환 시작]을 누르세요.', items.length + ' image(s) ready — press Convert.'), 'ok');
      }
    });
  }

  function syncButtons() {
    var has = items.length > 0 && !busy;
    els.btnConvert.disabled = !has;
    els.btnClear.disabled = (items.length === 0 && results.length === 0) || busy;
    els.btnZip.disabled = results.length === 0 || busy;
    els.drop.classList.toggle('hidden', items.length > 0 && results.length > 0);
  }

  /* ---------------- 인코딩 ---------------- */

  function pickMime(item, chosen) {
    if (chosen && chosen !== 'auto') return chosen;
    var type = (item.file.type || '').toLowerCase();
    if (type === 'image/jpeg' || type === 'image/jpg') return 'image/jpeg';
    if (type === 'image/png') return 'image/png';
    if (type === 'image/webp' && webpOk !== false) return 'image/webp';
    return 'image/jpeg';
  }

  function extFor(mime) {
    if (mime === 'image/png') return 'png';
    if (mime === 'image/webp') return 'webp';
    return 'jpg';
  }

  function baseName(name) {
    return name.replace(/\.[^.]+$/, '');
  }

  function encode(src, w, h, mime, quality) {
    var canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext('2d');
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, w, h);
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        resolve(blob);
      }, mime, mime === 'image/png' ? undefined : quality);
    });
  }

  function convertOne(item, opts) {
    return decode(item.file).then(function (img) {
      var srcW = img.width || img.naturalWidth;
      var srcH = img.height || img.naturalHeight;
      var mime = pickMime(item, opts.fmt);
      var scale = 1;
      if (opts.maxEdge > 0) {
        scale = Math.min(1, opts.maxEdge / Math.max(srcW, srcH));
      }
      if (Math.max(srcW, srcH) * scale > MAX_CANVAS_EDGE) {
        scale = MAX_CANVAS_EDGE / Math.max(srcW, srcH);
      }
      var quality = opts.quality;
      var target = opts.useTarget ? Math.max(1024, opts.targetKb * 1024) : 0;
      var attempt = 0;
      var blob, outW, outH;
      var minScale = scale * 0.36;

      function step() {
        outW = Math.max(1, Math.round(srcW * scale));
        outH = Math.max(1, Math.round(srcH * scale));
        return encode(img, outW, outH, mime, quality).then(function (b) {
          if (!b) throw new Error(msg('변환 실패', 'encoding failed'));
          blob = b;
          if (!target || b.size <= target || attempt >= 18) return;
          attempt++;
          if (mime === 'image/png') {
            /* PNG는 무손실이라 품질 조절이 없습니다 → 크기만 줄입니다. */
            if (scale > minScale) scale = Math.max(minScale, scale * 0.82);
          } else if (quality > 0.42) {
            quality = Math.max(0.4, quality - 0.07);
          } else if (scale > minScale) {
            scale = Math.max(minScale, scale * 0.85);
            quality = 0.78;
          } else {
            return;
          }
          return step();
        });
      }

      return step().then(function () {
        var mimeOut = mime;
        var name = baseName(item.name) + '.' + extFor(mimeOut);
        var kept = false;
        /* 다시 저장한 결과가 원본보다 크면 원본을 그대로 씁니다. */
        if (blob.size > item.size * 1.02 && outW <= srcW && outH <= srcH) {
          blob = item.file;
          name = item.name;
          outW = srcW;
          outH = srcH;
          kept = true;
        }
        return {
          id: item.id,
          name: name,
          blob: blob,
          size: blob.size,
          width: outW,
          height: outH,
          srcSize: item.size,
          srcW: srcW,
          srcH: srcH,
          kept: kept,
          target: target,
          met: !target || blob.size <= target
        };
      });
    });
  }

  /* ---------------- 실행 ---------------- */

  function convertAll() {
    if (busy || !items.length) return;
    var opts = {
      fmt: els.fmt.value,
      maxEdge: Math.max(0, Math.min(12000, parseInt(els.maxEdge.value, 10) || 0)),
      useTarget: els.useTarget.checked,
      targetKb: Math.max(10, parseInt(els.targetKb.value, 10) || 100),
      quality: Math.max(0.3, Math.min(1, (parseInt(els.quality.value, 10) || 85) / 100))
    };

    busy = true;
    syncButtons();
    clearResults();

    var done = 0;
    var failed = [];
    var chain = Promise.resolve();

    items.forEach(function (item) {
      chain = chain.then(function () {
        T.setStatus(els.status, msg((done + 1) + '/' + items.length + ' 변환 중…', 'converting ' + (done + 1) + '/' + items.length + '…'), 'busy');
        return convertOne(item, opts).then(function (r) {
          results.push(r);
          renderResults();
        }).catch(function () {
          failed.push(item.name);
        }).then(function () {
          done++;
        });
      });
    });

    chain.then(function () {
      busy = false;
      syncButtons();
      renderResults();
      if (!results.length) {
        T.setStatus(els.status, msg('변환에 실패했습니다. 다른 이미지로 시도해 주세요.', 'Conversion failed. Try a different image.'), 'err');
      } else if (failed.length) {
        T.setStatus(els.status, msg(results.length + '장 완료 · 실패: ' + failed.join(', '), results.length + ' done · failed: ' + failed.join(', ')), 'err');
      } else {
        T.setStatus(els.status, msg(results.length + '장 변환 완료. ZIP으로 받으세요.', results.length + ' image(s) converted — download the ZIP.'), 'ok');
        T.toast(msg('변환 완료', 'Conversion complete'));
      }
    });
  }

  function clearResults() {
    results.forEach(function (r) { if (r.url) URL.revokeObjectURL(r.url); });
    results = [];
    els.grid.innerHTML = '';
    els.stats.hidden = true;
    els.summary.textContent = '';
    els.emptyHint.hidden = false;
    syncButtons();
  }

  function renderResults() {
    els.grid.innerHTML = '';
    els.emptyHint.hidden = results.length > 0;

    var before = 0;
    var after = 0;

    results.forEach(function (r) {
      before += r.srcSize;
      after += r.size;
      if (!r.url) r.url = URL.createObjectURL(r.blob);

      var card = document.createElement('div');
      card.className = 'img-card';

      var thumb = document.createElement('div');
      thumb.className = 'thumb';
      var img = document.createElement('img');
      img.src = r.url;
      img.alt = r.name;
      img.loading = 'lazy';
      thumb.appendChild(img);

      var meta = document.createElement('div');
      meta.className = 'meta';

      var nameEl = document.createElement('b');
      nameEl.textContent = r.name;
      nameEl.title = r.name;

      var sizes = document.createElement('div');
      var diff = r.srcSize - r.size;
      var pct = r.srcSize ? Math.round((diff / r.srcSize) * 100) : 0;
      var sizeLine = T.formatBytes(r.srcSize) + ' → ' + T.formatBytes(r.size) + ' ';
      sizes.innerHTML = T.escapeHtml(sizeLine) +
        '<span class="' + (pct >= 0 ? 'saved' : 'bigger') + '">' + (pct >= 0 ? '−' : '+') + Math.abs(pct) + '%</span>';

      var dims = document.createElement('div');
      dims.textContent = r.width + ' × ' + r.height + ' px';

      if (r.kept) {
        var keptNote = document.createElement('div');
        keptNote.textContent = msg('원본이 더 작아 원본 유지', 'kept original — smaller');
        dims.appendChild(document.createElement('br'));
        dims.appendChild(keptNote);
      } else if (!r.met) {
        var missNote = document.createElement('div');
        missNote.className = 'bigger';
        missNote.textContent = msg('목표 용량 초과', 'above target');
        dims.appendChild(document.createElement('br'));
        dims.appendChild(missNote);
      }

      var dl = document.createElement('button');
      dl.type = 'button';
      dl.className = 'btn sm ghost';
      dl.style.marginTop = '6px';
      dl.textContent = msg('받기', 'Save');
      dl.addEventListener('click', function () {
        T.download(r.blob, r.name);
      });

      meta.appendChild(nameEl);
      meta.appendChild(sizes);
      meta.appendChild(dims);
      meta.appendChild(dl);

      card.appendChild(thumb);
      card.appendChild(meta);
      els.grid.appendChild(card);
    });

    if (results.length) {
      els.stats.hidden = false;
      els.statBefore.textContent = T.formatBytes(before);
      els.statAfter.textContent = T.formatBytes(after);
      var saved = before ? Math.round(((before - after) / before) * 100) : 0;
      els.statSaved.textContent = (saved >= 0 ? '−' : '+') + Math.abs(saved) + '%';
      els.summary.textContent = msg(results.length + '장', results.length + ' file(s)');
    }
    syncButtons();
  }

  function downloadZip() {
    if (!results.length) return;
    var zip = new window.JSZip();
    var used = {};
    results.forEach(function (r) {
      var name = r.name;
      if (used[name]) {
        used[name] += 1;
        name = name.replace(/(\.[^.]+)$/, '-' + used[name] + '$1');
      } else {
        used[r.name] = 1;
      }
      zip.file(name, r.blob);
    });
    T.setStatus(els.status, msg('ZIP을 만드는 중…', 'Building ZIP…'), 'busy');
    zip.generateAsync({ type: 'blob', compression: 'STORE' }, function (meta) {
      T.setStatus(els.status, msg('ZIP ' + Math.round(meta.percent) + '%', 'ZIP ' + Math.round(meta.percent) + '%'), 'busy');
    }).then(function (blob) {
      T.download(blob, 'compressed-images.zip');
      T.setStatus(els.status, msg('ZIP을 내려받았습니다.', 'ZIP downloaded.'), 'ok');
      T.toast(msg('ZIP 다운로드를 시작했습니다', 'ZIP download started'));
    });
  }

  /* ---------------- 연결 ---------------- */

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

  els.btnConvert.addEventListener('click', convertAll);
  els.btnZip.addEventListener('click', downloadZip);
  els.btnClear.addEventListener('click', function () {
    items = [];
    clearResults();
    T.setStatus(els.status, '', '');
  });

  els.quality.addEventListener('input', function () {
    var v = els.quality.value + '%';
    if (els.qualityVal) els.qualityVal.textContent = v;
    if (els.qualityVal2) els.qualityVal2.textContent = v;
  });

  T.$$('[data-preset]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      els.targetKb.value = btn.getAttribute('data-preset');
      els.useTarget.checked = true;
    });
  });

  document.addEventListener('langchange', function () {
    renderResults();
  });

  hideUnsupportedFormats();
  syncButtons();
})();
