/*!
 * JSON 정리·검증 · Markdown 미리보기 · 텍스트 비교
 * 모든 계산은 브라우저 안에서만 실행됩니다.
 */
(function () {
  'use strict';

  var T = window.Tools;
  var $ = T.$;

  function msg(ko, en) { return T.t({ ko: ko, en: en }); }

  function copyText(text, okKo, okEn) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) { /* 무시 */ }
      document.body.removeChild(ta);
      T.toast(msg(okKo, okEn));
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        T.toast(msg(okKo, okEn));
      }).catch(fallback);
    } else {
      fallback();
    }
  }

  /* =========================================================
     JSON
     ========================================================= */

  var jIn = $('#jsonInput');
  var jOut = $('#jsonOutput');
  var jStatus = $('#jsonStatus');
  var jStat = $('#jsonStat');

  function positionToLineCol(text, pos) {
    var upTo = text.slice(0, Math.max(0, Math.min(pos, text.length)));
    var lines = upTo.split('\n');
    return { line: lines.length, col: lines[lines.length - 1].length + 1 };
  }

  function reportError(err, text) {
    var raw = String((err && err.message) || err);
    var posMatch = raw.match(/position\s+(\d+)/i);
    var lcMatch = raw.match(/line\s+(\d+)\s+column\s+(\d+)/i);
    var where = '';
    if (posMatch) {
      var lc = positionToLineCol(text, parseInt(posMatch[1], 10));
      where = msg(' ' + lc.line + '번째 줄 ' + lc.col + '번째 칸', ' at line ' + lc.line + ', column ' + lc.col);
    } else if (lcMatch) {
      where = msg(' ' + lcMatch[1] + '번째 줄 ' + lcMatch[2] + '번째 칸', ' at line ' + lcMatch[1] + ', column ' + lcMatch[2]);
    }
    var friendly = raw
      .replace(/^JSON\.parse:\s*/i, '')
      .replace(/\s*at position \d+.*$/i, '')
      .replace(/\s*in JSON at position \d+.*$/i, '')
      .replace(/\s*in JSON$/i, '')
      .trim();
    if (!friendly) friendly = msg('문법 오류', 'Syntax error');
    T.setStatus(jStatus, msg('JSON 오류: ', 'JSON error: ') + friendly + where, 'err');
  }

  function parseInput() {
    var text = jIn.value;
    if (!text.trim()) {
      T.setStatus(jStatus, msg('JSON을 붙여넣으세요.', 'Paste some JSON first.'), 'err');
      return null;
    }
    try {
      var value = JSON.parse(text);
      T.setStatus(jStatus, '', '');
      return { value: value, text: text };
    } catch (e) {
      reportError(e, text);
      return null;
    }
  }

  function output(text, noteKo, noteEn) {
    jOut.value = text;
    var bytes = new Blob([text]).size;
    jStat.textContent = msg(text.split('\n').length + '줄 · ' + T.formatBytes(bytes),
      text.split('\n').length + ' lines · ' + T.formatBytes(bytes));
    if (noteKo) T.setStatus(jStatus, msg(noteKo, noteEn), 'ok');
  }

  function formatJson(indent) {
    var parsed = parseInput();
    if (!parsed) return;
    output(JSON.stringify(parsed.value, null, indent), '정리했습니다.', 'Formatted.');
  }

  function minifyJson() {
    var parsed = parseInput();
    if (!parsed) return;
    output(JSON.stringify(parsed.value), '압축했습니다.', 'Minified.');
  }

  function sortValue(value) {
    if (Array.isArray(value)) return value.map(sortValue);
    if (value && typeof value === 'object') {
      var out = {};
      Object.keys(value).sort(function (a, b) { return a < b ? -1 : a > b ? 1 : 0; }).forEach(function (k) {
        out[k] = sortValue(value[k]);
      });
      return out;
    }
    return value;
  }

  function sortJson() {
    var parsed = parseInput();
    if (!parsed) return;
    output(JSON.stringify(sortValue(parsed.value), null, 2), '키를 이름순으로 정렬했습니다.', 'Keys sorted alphabetically.');
  }

  function repairJson() {
    var text = jIn.value;
    if (!text.trim()) {
      T.setStatus(jStatus, msg('JSON을 붙여넣으세요.', 'Paste some JSON first.'), 'err');
      return;
    }
    var fixed = text
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, function (m, inner) {
        return '"' + inner.replace(/\\'/g, "'").replace(/"/g, '\\"') + '"';
      })
      .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
      .replace(/,\s*([}\]])/g, '$1');
    try {
      var value = JSON.parse(fixed);
      jIn.value = JSON.stringify(value, null, 2);
      output(JSON.stringify(value, null, 2),
        '흔한 오류를 고쳐 다시 정리했습니다. 값이 바뀌지 않았는지 확인하세요.',
        'Repaired the common issues and reformatted. Check that no value changed.');
    } catch (e) {
      reportError(e, fixed);
    }
  }

  $('#jsonFormat').addEventListener('click', function () { formatJson(2); });
  $('#jsonFormat4').addEventListener('click', function () { formatJson(4); });
  $('#jsonMinify').addEventListener('click', minifyJson);
  $('#jsonSort').addEventListener('click', sortJson);
  $('#jsonRepair').addEventListener('click', repairJson);
  $('#jsonClear').addEventListener('click', function () {
    jIn.value = '';
    jOut.value = '';
    jStat.textContent = '';
    T.setStatus(jStatus, '', '');
  });
  $('#jsonSample').addEventListener('click', function () {
    jIn.value = '{"site":"생활계산소","tools":[{"name":"pdf","free":true},{"name":"qr","free":true}],"note":"브라우저에서만 처리"}';
    T.setStatus(jStatus, '', '');
    formatJson(2);
  });
  $('#jsonCopy').addEventListener('click', function () {
    if (!jOut.value) { T.toast(msg('복사할 결과가 없습니다', 'Nothing to copy')); return; }
    copyText(jOut.value, '결과를 복사했습니다', 'Result copied');
  });
  $('#jsonDownload').addEventListener('click', function () {
    if (!jOut.value) { T.toast(msg('저장할 결과가 없습니다', 'Nothing to save')); return; }
    T.download(new Blob([jOut.value], { type: 'application/json' }), 'data.json');
  });

  jIn.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      formatJson(2);
    }
  });

  /* =========================================================
     Markdown
     ========================================================= */

  var mdIn = $('#mdInput');
  var mdOut = $('#mdPreview');
  var mdStat = $('#mdStat');
  var mdTimer = null;

  function escapeHtml(s) { return T.escapeHtml(s); }

  function safeUrl(url) {
    var u = String(url).trim();
    if (/^(https?:\/\/|mailto:|\/|\.\/|\.\.\/|#)/i.test(u)) return u;
    return null;
  }

  function inline(text) {
    var store = [];
    var s = escapeHtml(text);
    s = s.replace(/`([^`\n]+)`/g, function (m, code) {
      store.push('<code>' + code + '</code>');
      return '\u0001' + (store.length - 1) + '\u0001';
    });
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, function (m, alt, url) {
      var safe = safeUrl(url);
      if (!safe) return alt;
      return '<img src="' + safe + '" alt="' + alt + '" loading="lazy">';
    });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, function (m, txt, url) {
      var safe = safeUrl(url);
      if (!safe) return txt;
      var ext = /^https?:/i.test(safe) ? ' rel="noopener nofollow" target="_blank"' : '';
      return '<a href="' + safe + '"' + ext + '>' + txt + '</a>';
    });
    s = s.replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, function (m, url) {
      return '<a href="' + url + '" rel="noopener nofollow" target="_blank">' + url + '</a>';
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^\w*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/(^|[^\w])_([^_\n]+)_(?![\w])/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/\u0001(\d+)\u0001/g, function (m, i) { return store[parseInt(i, 10)]; });
    return s.replace(/\n/g, '<br>');
  }

  function isBlockStart(line) {
    return /^\s*(#{1,6}\s|>|```|~~~|[-*+]\s|\d+\.\s|([-*_])\s*(\2\s*){2,}$|\|)/.test(line);
  }

  function splitRow(line) {
    var s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|')) s = s.slice(0, -1);
    return s.split('|').map(function (c) { return c.trim(); });
  }

  function buildList(entries) {
    var html = '';
    var stack = [];
    entries.forEach(function (e) {
      var tag = e.ordered ? 'ol' : 'ul';
      while (stack.length && e.indent < stack[stack.length - 1].indent) {
        html += '</li></' + stack.pop().tag + '>';
      }
      if (!stack.length || e.indent > stack[stack.length - 1].indent) {
        stack.push({ indent: e.indent, tag: tag });
        html += '<' + tag + '>';
      } else if (tag !== stack[stack.length - 1].tag) {
        html += '</li></' + stack.pop().tag + '>';
        stack.push({ indent: e.indent, tag: tag });
        html += '<' + tag + '>';
      } else {
        html += '</li>';
      }
      html += '<li>' + e.content;
    });
    while (stack.length) html += '</li></' + stack.pop().tag + '>';
    return html;
  }

  function mdToHtml(src) {
    var lines = src.replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];

      if (/^\s*$/.test(line)) { i++; continue; }

      var fence = line.match(/^\s*(```|~~~)\s*([\w+#.-]*)\s*$/);
      if (fence) {
        var marker = fence[1];
        var lang = fence[2];
        var buf = [];
        i++;
        while (i < lines.length && !new RegExp('^\\s*' + marker + '\\s*$').test(lines[i])) {
          buf.push(lines[i]);
          i++;
        }
        i++;
        out.push('<pre><code' + (lang ? ' class="language-' + escapeHtml(lang) + '"' : '') + '>' +
          escapeHtml(buf.join('\n')) + '</code></pre>');
        continue;
      }

      var heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        var level = Math.min(6, heading[1].length);
        out.push('<h' + level + '>' + inline(heading[2].replace(/\s+#+\s*$/, '')) + '</h' + level + '>');
        i++;
        continue;
      }

      if (/^\s{0,3}([-*_])\s*(\1\s*){2,}$/.test(line)) {
        out.push('<hr>');
        i++;
        continue;
      }

      if (/^\s*>/.test(line)) {
        var quote = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) {
          quote.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        out.push('<blockquote>' + mdToHtml(quote.join('\n')) + '</blockquote>');
        continue;
      }

      if (/\|/.test(line) && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
        var head = splitRow(line);
        var align = splitRow(lines[i + 1]).map(function (c) {
          if (/^:-+:$/.test(c)) return 'center';
          if (/^-+:$/.test(c)) return 'right';
          if (/^:-+$/.test(c)) return 'left';
          return '';
        });
        i += 2;
        var rows = [];
        while (i < lines.length && /\|/.test(lines[i]) && !/^\s*$/.test(lines[i])) {
          rows.push(splitRow(lines[i]));
          i++;
        }
        var thtml = '<table><thead><tr>';
        head.forEach(function (c, idx) {
          thtml += '<th' + (align[idx] ? ' style="text-align:' + align[idx] + '"' : '') + '>' + inline(c) + '</th>';
        });
        thtml += '</tr></thead><tbody>';
        rows.forEach(function (r) {
          thtml += '<tr>';
          for (var c2 = 0; c2 < head.length; c2++) {
            thtml += '<td' + (align[c2] ? ' style="text-align:' + align[c2] + '"' : '') + '>' + inline(r[c2] || '') + '</td>';
          }
          thtml += '</tr>';
        });
        thtml += '</tbody></table>';
        out.push(thtml);
        continue;
      }

      var item = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
      if (item) {
        var entries = [];
        while (i < lines.length) {
          var m = lines[i].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
          if (!m) {
            if (/^\s*$/.test(lines[i])) break;
            if (/^\s{2,}\S/.test(lines[i]) && entries.length) {
              entries[entries.length - 1].content += ' ' + inline(lines[i].trim());
              i++;
              continue;
            }
            break;
          }
          var indent = Math.floor(m[1].replace(/\t/g, '    ').length / 2);
          var ordered = /\d+\./.test(m[2]);
          var content = m[3];
          var task = content.match(/^\[( |x|X)\]\s+(.*)$/);
          var prefix = '';
          if (task) {
            prefix = '<input type="checkbox" disabled' + (task[1].toLowerCase() === 'x' ? ' checked' : '') + '> ';
            content = task[2];
          }
          entries.push({ indent: indent, ordered: ordered, content: prefix + inline(content) });
          i++;
        }
        out.push(buildList(entries));
        continue;
      }

      var para = [line];
      i++;
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !isBlockStart(lines[i])) {
        para.push(lines[i]);
        i++;
      }
      out.push('<p>' + inline(para.join('\n')) + '</p>');
    }

    return out.join('\n');
  }

  function renderMd() {
    var src = mdIn.value;
    mdOut.innerHTML = mdToHtml(src);
    var words = src.trim() ? src.trim().split(/\s+/).length : 0;
    mdStat.textContent = msg(src.length + '자 · ' + words + '단어', src.length + ' chars · ' + words + ' words');
  }

  mdIn.addEventListener('input', function () {
    clearTimeout(mdTimer);
    mdTimer = setTimeout(renderMd, 180);
  });

  $('#mdCopy').addEventListener('click', function () {
    if (!mdIn.value.trim()) { T.toast(msg('내용이 없습니다', 'Nothing to copy')); return; }
    copyText(mdOut.innerHTML, 'HTML을 복사했습니다', 'HTML copied');
  });

  $('#mdDownload').addEventListener('click', function () {
    if (!mdIn.value.trim()) { T.toast(msg('내용이 없습니다', 'Nothing to save')); return; }
    var html = '<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Markdown</title>\n<style>body{max-width:760px;margin:40px auto;padding:0 20px;font-family:system-ui,-apple-system,"Malgun Gothic",sans-serif;line-height:1.7;color:#14161c}pre{background:#f3f5fa;padding:14px;border-radius:10px;overflow:auto}code{font-family:ui-monospace,Menlo,Consolas,monospace}table{border-collapse:collapse}th,td{border:1px solid #dfe3ee;padding:6px 10px}blockquote{border-left:3px solid #3b5bfd;margin:0 0 14px;padding-left:14px;color:#3c4351}</style>\n</head>\n<body>\n' +
      mdOut.innerHTML + '\n</body>\n</html>\n';
    T.download(new Blob([html], { type: 'text/html;charset=utf-8' }), 'markdown.html');
  });

  $('#mdClear').addEventListener('click', function () {
    mdIn.value = '';
    renderMd();
  });

  $('#mdSample').addEventListener('click', function () {
    mdIn.value = [
      '# 생활계산소 Tools',
      '',
      '브라우저에서만 도는 **무료 도구** 모음입니다. 서버로 파일을 보내지 않습니다.',
      '',
      '## 지원 도구',
      '',
      '- PDF 합치기·분할',
      '- 이미지 압축·변환',
      '  - 목표 용량 자동 맞춤',
      '  - WebP 변환',
      '- QR · Wi-Fi 카드',
      '',
      '1. 파일을 넣는다',
      '2. 설정을 고른다',
      '3. 내려받는다',
      '',
      '| 도구 | 업로드 | 가격 |',
      '| --- | :---: | ---: |',
      '| PDF | 없음 | 무료 |',
      '| 이미지 | 없음 | 무료 |',
      '',
      '> 모든 처리는 기기 안에서 끝납니다.',
      '',
      '```js',
      'const tools = ["pdf", "image", "qr"];',
      '```',
      '',
      '- [x] 오프라인 동작',
      '- [ ] 광고 제거 (준비 중)',
      '',
      '링크: <https://meriadol83.github.io/tools/>'
    ].join('\n');
    renderMd();
  });

  /* =========================================================
     Diff
     ========================================================= */

  var dA = $('#diffA');
  var dB = $('#diffB');
  var dView = $('#diffView');
  var dAdd = $('#diffAdd');
  var dDel = $('#diffDel');
  var dSame = $('#diffSame');
  var dStat = $('#diffStat');

  var MAX_CELLS = 2500000;
  var MAX_RENDER = 4000;

  function lcsDiff(a, b, norm) {
    var n = a.length;
    var m = b.length;
    if (n * m > MAX_CELLS) return blockDiff(a, b, norm);

    var dp = new Int32Array((n + 1) * (m + 1));
    var width = m + 1;
    for (var i = n - 1; i >= 0; i--) {
      for (var j = m - 1; j >= 0; j--) {
        dp[i * width + j] = norm(a[i]) === norm(b[j])
          ? dp[(i + 1) * width + j + 1] + 1
          : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1]);
      }
    }

    var ops = [];
    var x = 0;
    var y = 0;
    while (x < n && y < m) {
      if (norm(a[x]) === norm(b[y])) {
        ops.push({ type: 'same', text: a[x], aLine: x + 1, bLine: y + 1 });
        x++; y++;
      } else if (dp[(x + 1) * width + y] >= dp[x * width + y + 1]) {
        ops.push({ type: 'del', text: a[x], aLine: x + 1, bLine: null });
        x++;
      } else {
        ops.push({ type: 'add', text: b[y], aLine: null, bLine: y + 1 });
        y++;
      }
    }
    while (x < n) { ops.push({ type: 'del', text: a[x], aLine: x + 1, bLine: null }); x++; }
    while (y < m) { ops.push({ type: 'add', text: b[y], aLine: null, bLine: y + 1 }); y++; }
    return ops;
  }

  function blockDiff(a, b, norm) {
    var start = 0;
    while (start < a.length && start < b.length && norm(a[start]) === norm(b[start])) start++;
    var endA = a.length - 1;
    var endB = b.length - 1;
    while (endA >= start && endB >= start && norm(a[endA]) === norm(b[endB])) { endA--; endB--; }

    var ops = [];
    for (var i = 0; i < start; i++) ops.push({ type: 'same', text: a[i], aLine: i + 1, bLine: i + 1 });
    for (var p = start; p <= endA; p++) ops.push({ type: 'del', text: a[p], aLine: p + 1, bLine: null });
    for (var q = start; q <= endB; q++) ops.push({ type: 'add', text: b[q], aLine: null, bLine: q + 1 });
    var tail = a.length - 1 - endA;
    for (var r = 1; r <= tail; r++) {
      ops.push({ type: 'same', text: a[endA + r], aLine: endA + r + 1, bLine: endB + r + 1 });
    }
    return ops;
  }

  function runDiff() {
    var aText = dA.value;
    var bText = dB.value;
    if (!aText && !bText) {
      T.toast(msg('두 칸에 비교할 내용을 넣으세요', 'Paste text in both panes'));
      return;
    }
    var ignoreWs = $('#diffIgnoreWs').checked;
    var ignoreCase = $('#diffIgnoreCase').checked;
    var norm = function (s) {
      var v = s;
      if (ignoreWs) v = v.replace(/\s+/g, ' ').trim();
      if (ignoreCase) v = v.toLowerCase();
      return v;
    };

    var a = aText.split('\n');
    var b = bText.split('\n');
    var started = performance.now();
    var ops = lcsDiff(a, b, norm);
    var ms = Math.round(performance.now() - started);

    var added = 0;
    var removed = 0;
    var same = 0;
    ops.forEach(function (op) {
      if (op.type === 'add') added++;
      else if (op.type === 'del') removed++;
      else same++;
    });
    dAdd.textContent = String(added);
    dDel.textContent = String(removed);
    dSame.textContent = String(same);

    var frag = document.createDocumentFragment();
    var shown = Math.min(ops.length, MAX_RENDER);
    for (var i = 0; i < shown; i++) {
      var op = ops[i];
      var row = document.createElement('div');
      row.className = 'diff-line ' + (op.type === 'same' ? 'ctx' : op.type);
      var lnA = document.createElement('span');
      lnA.className = 'ln';
      lnA.textContent = op.aLine ? String(op.aLine) : '';
      var lnB = document.createElement('span');
      lnB.className = 'ln';
      lnB.textContent = op.bLine ? String(op.bLine) : '';
      var sign = document.createElement('span');
      sign.className = 'sign';
      sign.textContent = op.type === 'add' ? '+' : op.type === 'del' ? '−' : ' ';
      var text = document.createElement('span');
      text.textContent = op.text === '' ? '\u00a0' : op.text;
      row.appendChild(lnA);
      row.appendChild(lnB);
      row.appendChild(sign);
      row.appendChild(text);
      frag.appendChild(row);
    }
    if (ops.length > MAX_RENDER) {
      var more = document.createElement('div');
      more.className = 'diff-line hunk';
      more.textContent = msg('나머지 ' + (ops.length - MAX_RENDER) + '줄은 표시하지 않았습니다.',
        (ops.length - MAX_RENDER) + ' more lines not shown.');
      frag.appendChild(more);
    }
    dView.innerHTML = '';
    dView.appendChild(frag);

    var verdict = added === 0 && removed === 0
      ? msg('두 문서가 같습니다.', 'The two texts are identical.')
      : msg('+' + added + ' / −' + removed + '줄이 다릅니다.', added + ' added, ' + removed + ' removed.');
    dStat.textContent = verdict + ' (' + ms + 'ms)';
    T.setStatus(null, '', '');
  }

  $('#diffRun').addEventListener('click', runDiff);
  $('#diffIgnoreWs').addEventListener('change', function () { if (dA.value || dB.value) runDiff(); });
  $('#diffIgnoreCase').addEventListener('change', function () { if (dA.value || dB.value) runDiff(); });
  $('#diffClear').addEventListener('click', function () {
    dA.value = '';
    dB.value = '';
    dView.innerHTML = '<pre style="margin:0;padding:14px;color:var(--muted)">' +
      msg('비교하기를 누르면 결과가 표시됩니다.', 'Press Compare to see the result.') + '</pre>';
    dAdd.textContent = '0';
    dDel.textContent = '0';
    dSame.textContent = '0';
    dStat.textContent = '';
  });

  /* ---------------- 공통 ---------------- */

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
    renderMd();
  });

  renderMd();
})();
