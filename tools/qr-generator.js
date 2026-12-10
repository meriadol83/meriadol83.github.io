/*!
 * QR코드 · Wi-Fi 접속 카드 생성기
 * qrcode-generator(KAZY)를 사이트에 직접 포함해 브라우저에서만 생성합니다.
 */
(function () {
  'use strict';

  var T = window.Tools;
  var $ = T.$;

  var logoImg = null;
  var current = null;   // { qr, payload }
  var renderTimer = null;

  var els = {
    content: $('#content'),
    ssid: $('#ssid'),
    wifiPass: $('#wifiPass'),
    wifiEnc: $('#wifiEnc'),
    wifiHidden: $('#wifiHidden'),
    cardMode: $('#cardMode'),
    size: $('#size'),
    margin: $('#margin'),
    ec: $('#ec'),
    logo: $('#logo'),
    fg: $('#fg'),
    bg: $('#bg'),
    rounded: $('#rounded'),
    stage: $('#stage'),
    info: $('#qrInfo'),
    status: $('#status'),
    btnPng: $('#btnPng'),
    btnSvg: $('#btnSvg'),
    btnCard: $('#btnCard')
  };

  function msg(ko, en) { return T.t({ ko: ko, en: en }); }

  function mode() {
    var active = document.querySelector('.tabs [role="tab"][aria-selected="true"]');
    return active && active.id === 'tab-wifi' ? 'wifi' : 'text';
  }

  function esc(v) {
    return String(v).replace(/([\\;,:"])/g, '\\$1');
  }

  function payload() {
    if (mode() === 'wifi') {
      var ssid = els.ssid.value.trim();
      if (!ssid) return '';
      var enc = els.wifiEnc.value;
      var out = 'WIFI:T:' + enc + ';S:' + esc(ssid) + ';';
      if (enc !== 'nopass' && els.wifiPass.value) out += 'P:' + esc(els.wifiPass.value) + ';';
      if (els.wifiHidden.checked) out += 'H:true;';
      return out + ';';
    }
    return els.content.value.trim();
  }

  function hexToRgb(hex) {
    var m = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!m) return [0, 0, 0];
    return [
      parseInt(m[1].slice(0, 2), 16),
      parseInt(m[1].slice(2, 4), 16),
      parseInt(m[1].slice(4, 6), 16)
    ];
  }

  /* ---------------- QR 모델 만들기 ---------------- */

  function buildQr() {
    var data = payload();
    if (!data) return null;
    var level = els.ec.value || 'M';
    if (logoImg) level = 'H';
    var qr;
    try {
      if (window.qrcode && window.qrcode.stringToBytesFuncs) {
        window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs['UTF-8'];
      }
      qr = window.qrcode(0, level);
      qr.addData(data);
      qr.make();
    } catch (e) {
      return { error: e };
    }
    return { qr: qr, payload: data, level: level };
  }

  /* ---------------- 그리기 ---------------- */

  function drawToCanvas(canvas, model, pixelSize) {
    var qr = model.qr;
    var count = qr.getModuleCount();
    var margin = Math.max(0, Math.min(12, parseInt(els.margin.value, 10) || 0));
    var total = count + margin * 2;
    var requested = Math.max(64, Math.min(4096, pixelSize || 1024));
    var cell = Math.max(1, Math.floor(requested / total));
    var edge = cell * total;

    canvas.width = edge;
    canvas.height = edge;

    var ctx = canvas.getContext('2d');
    ctx.fillStyle = els.bg.value;
    ctx.fillRect(0, 0, edge, edge);
    ctx.fillStyle = els.fg.value;

    var dot = els.rounded.value === 'dot';
    if (dot) {
      ctx.beginPath();
      var r = cell * 0.46;
      for (var row = 0; row < count; row++) {
        for (var col = 0; col < count; col++) {
          if (!qr.isDark(row, col)) continue;
          var cx = (col + margin) * cell + cell / 2;
          var cy = (row + margin) * cell + cell / 2;
          ctx.moveTo(cx + r, cy);
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    } else {
      for (var r2 = 0; r2 < count; r2++) {
        for (var c2 = 0; c2 < count; c2++) {
          if (qr.isDark(r2, c2)) {
            ctx.fillRect((c2 + margin) * cell, (r2 + margin) * cell, cell, cell);
          }
        }
      }
    }

    if (logoImg) {
      var box = edge * 0.26;
      var pad = edge * 0.012;
      var x = (edge - box) / 2;
      var y = (edge - box) / 2;
      ctx.fillStyle = els.bg.value;
      if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(x, y, box, box, box * 0.18);
        ctx.fill();
      } else {
        ctx.fillRect(x, y, box, box);
      }
      var inner = box - pad * 2;
      try {
        ctx.drawImage(logoImg, x + pad, y + pad, inner, inner);
      } catch (e) { /* 로고 그리기 실패는 무시 */ }
    }

    return edge;
  }

  function buildSvg(model, pixelSize) {
    var qr = model.qr;
    var count = qr.getModuleCount();
    var margin = Math.max(0, Math.min(12, parseInt(els.margin.value, 10) || 0));
    var total = count + margin * 2;
    var size = Math.max(64, Math.min(4096, pixelSize || 1024));
    var dot = els.rounded.value === 'dot';
    var fg = els.fg.value;
    var bg = els.bg.value;
    var parts = [];

    parts.push('<?xml version="1.0" encoding="UTF-8"?>');
    parts.push('<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size +
      '" viewBox="0 0 ' + total + ' ' + total + '" shape-rendering="crispEdges">');
    parts.push('<rect width="' + total + '" height="' + total + '" fill="' + bg + '"/>');
    if (dot) {
      var d = [];
      for (var r = 0; r < count; r++) {
        for (var c = 0; c < count; c++) {
          if (!qr.isDark(r, c)) continue;
          var cx = c + margin + 0.5;
          var cy = r + margin + 0.5;
          d.push('M' + cx + ' ' + cy + 'm-0.46,0a0.46,0.46 0 1,0 0.92,0a0.46,0.46 0 1,0 -0.92,0');
        }
      }
      parts.push('<path fill="' + fg + '" d="' + d.join('') + '"/>');
    } else {
      var path = [];
      for (var r2 = 0; r2 < count; r2++) {
        for (var c2 = 0; c2 < count; c2++) {
          if (qr.isDark(r2, c2)) path.push('M' + (c2 + margin) + ' ' + (r2 + margin) + 'h1v1h-1z');
        }
      }
      parts.push('<path fill="' + fg + '" d="' + path.join('') + '"/>');
    }
    parts.push('</svg>');
    return parts.join('');
  }

  /* ---------------- 미리보기 ---------------- */

  function render() {
    var model = buildQr();
    els.stage.innerHTML = '';

    if (!model) {
      var p = document.createElement('p');
      p.className = 'qr-empty';
      p.innerHTML = msg('내용을 입력하면 QR코드가 여기에 나타납니다.', 'Enter content and the code appears here.');
      els.stage.appendChild(p);
      els.info.textContent = '';
      T.setStatus(els.status, '', '');
      els.btnPng.disabled = true;
      els.btnSvg.disabled = true;
      els.btnCard.disabled = true;
      current = null;
      return;
    }

    if (model.error) {
      var err = document.createElement('p');
      err.className = 'qr-empty';
      err.textContent = msg('내용이 너무 길어 QR로 만들 수 없습니다. 글자 수를 줄여 주세요.', 'The content is too long for a single QR code. Shorten it.');
      els.stage.appendChild(err);
      els.info.textContent = '';
      els.btnPng.disabled = true;
      els.btnSvg.disabled = true;
      els.btnCard.disabled = true;
      current = null;
      return;
    }

    current = model;
    var canvas = document.createElement('canvas');
    canvas.style.maxWidth = '340px';
    canvas.style.width = '100%';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', msg('생성된 QR코드', 'Generated QR code'));
    drawToCanvas(canvas, model, 1024);
    els.stage.appendChild(canvas);

    var count = model.qr.getModuleCount();
    els.info.textContent = count + '×' + count + ' · EC-' + model.level + ' · ' + model.payload.length + msg('자', ' chars');
    els.btnPng.disabled = false;
    els.btnSvg.disabled = false;
    els.btnCard.disabled = !(mode() === 'wifi' && els.cardMode.checked);
    T.setStatus(els.status, '', '');
    updateCardButton();
  }

  function updateCardButton() {
    els.btnCard.classList.toggle('hidden', mode() !== 'wifi');
    els.btnCard.disabled = !(current && mode() === 'wifi' && els.cardMode.checked);
  }

  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 160);
  }

  /* ---------------- 저장 ---------------- */

  function downloadPng() {
    if (!current) return;
    var size = Math.max(128, Math.min(4096, parseInt(els.size.value, 10) || 1024));
    var canvas = document.createElement('canvas');
    var edge = drawToCanvas(canvas, current, size);
    canvas.toBlob(function (blob) {
      if (!blob) {
        T.setStatus(els.status, msg('PNG 저장에 실패했습니다.', 'PNG export failed.'), 'err');
        return;
      }
      T.download(blob, 'qrcode-' + edge + 'px.png');
      T.setStatus(els.status, msg(edge + '×' + edge + ' PNG를 저장했습니다.', 'Saved ' + edge + '×' + edge + ' PNG.'), 'ok');
      T.toast(msg('PNG 다운로드를 시작했습니다', 'PNG download started'));
    }, 'image/png');
  }

  function downloadSvg() {
    if (!current) return;
    var size = Math.max(128, Math.min(4096, parseInt(els.size.value, 10) || 1024));
    var svg = buildSvg(current, size);
    var blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    T.download(blob, 'qrcode.svg');
    T.setStatus(els.status, msg('SVG를 저장했습니다. 인쇄소에 벡터 원본으로 넘기세요.', 'Saved the SVG — hand it to a printer as vector artwork.'), 'ok');
    T.toast(msg('SVG 다운로드를 시작했습니다', 'SVG download started'));
  }

  /* ---------------- Wi-Fi 접속 카드 ---------------- */

  function drawCard() {
    var W = 900;
    var H = 1200;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#dfe3ee';
    ctx.lineWidth = 6;
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(18, 18, W - 36, H - 36, 36);
      ctx.stroke();
    } else {
      ctx.strokeRect(18, 18, W - 36, H - 36);
    }

    var accent = els.fg.value;
    ctx.fillStyle = accent;
    ctx.fillRect(18, 18, W - 36, 12);

    ctx.fillStyle = '#14161c';
    ctx.textAlign = 'center';
    ctx.font = '700 40px "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
    ctx.fillText(msg('Wi-Fi 접속 안내', 'Wi-Fi Access'), W / 2, 132);

    ctx.font = '700 56px "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
    var ssid = els.ssid.value.trim() || 'Wi-Fi';
    ctx.fillText(fitText(ctx, ssid, W - 120), W / 2, 216);

    var qrCanvas = document.createElement('canvas');
    drawToCanvas(qrCanvas, current, 640);
    var qrSize = 640;
    ctx.drawImage(qrCanvas, (W - qrSize) / 2, 268, qrSize, qrSize);

    ctx.fillStyle = '#3c4351';
    ctx.font = '500 34px "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
    ctx.fillText(msg('휴대폰 카메라로 스캔하면 자동으로 연결됩니다', 'Scan with your phone camera to join'), W / 2, 1000);

    if (els.wifiPass.value && els.wifiEnc.value !== 'nopass') {
      ctx.fillStyle = '#626c7f';
      ctx.font = '500 30px "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
      ctx.fillText(msg('비밀번호: ', 'Password: ') + els.wifiPass.value, W / 2, 1060);
    }

    ctx.fillStyle = '#98a3b8';
    ctx.font = '500 24px "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
    ctx.fillText('생활계산소 Tools · meriadol83.github.io/tools', W / 2, 1130);

    return canvas;
  }

  function fitText(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    var out = text;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
      out = out.slice(0, -1);
    }
    return out + '…';
  }

  function downloadCard() {
    if (!current) return;
    var canvas = drawCard();
    canvas.toBlob(function (blob) {
      if (!blob) return;
      T.download(blob, 'wifi-card.png');
      T.setStatus(els.status, msg('Wi-Fi 접속 카드를 저장했습니다 (900×1200).', 'Wi-Fi join card saved (900×1200).'), 'ok');
      T.toast(msg('카드 다운로드를 시작했습니다', 'Card download started'));
    }, 'image/png');
  }

  /* ---------------- 이벤트 ---------------- */

  var inputs = [els.content, els.ssid, els.wifiPass, els.wifiEnc, els.wifiHidden, els.margin, els.ec, els.fg, els.bg, els.rounded];
  inputs.forEach(function (el) {
    if (!el) return;
    el.addEventListener('input', scheduleRender);
    el.addEventListener('change', scheduleRender);
  });

  els.cardMode.addEventListener('change', function () {
    updateCardButton();
  });

  els.logo.addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    logoImg = null;
    if (!file) {
      els.ec.disabled = false;
      render();
      return;
    }
    var img = new Image();
    var url = URL.createObjectURL(file);
    img.onload = function () {
      logoImg = img;
      els.ec.value = 'H';
      els.ec.disabled = true;
      render();
      T.setStatus(els.status, msg('로고를 넣으면 오류 복원 레벨이 H로 고정됩니다.', 'With a logo the error correction level is fixed at H.'), 'ok');
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      T.setStatus(els.status, msg('로고 이미지를 읽지 못했습니다.', 'Could not read the logo image.'), 'err');
    };
    img.src = url;
  });

  els.btnPng.addEventListener('click', downloadPng);
  els.btnSvg.addEventListener('click', downloadSvg);
  els.btnCard.addEventListener('click', downloadCard);

  var tabs = T.$$('.tabs [role="tab"]');
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      tabs.forEach(function (t2) {
        t2.setAttribute('aria-selected', t2 === tab ? 'true' : 'false');
        var panel = document.getElementById(t2.getAttribute('aria-controls'));
        if (panel) panel.classList.toggle('active', t2 === tab);
      });
      render();
    });
  });

  document.addEventListener('langchange', function () {
    if (current) render();
  });

  render();
})();
