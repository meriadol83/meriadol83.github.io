/*!
 * 생활계산소 Tools — 공통 동작
 * 테마·언어 전환, 파일 다운로드, 알림 등 모든 툴 페이지가 함께 쓰는 유틸.
 * 모든 처리는 브라우저 안에서만 이루어지며 파일을 서버로 보내지 않습니다.
 */
(function () {
  'use strict';

  var THEME_KEY = 'lifecalc-theme';
  var LANG_KEY = 'lifecalc-lang';

  /* ---------------- 테마 ---------------- */

  function applyTheme(theme) {
    var t = theme;
    if (!t) {
      t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', t);
    var btn = document.querySelector('.theme-toggle');
    if (btn) {
      btn.textContent = t === 'dark' ? '☀' : '☾';
      btn.setAttribute('aria-label', t === 'dark' ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기');
      btn.setAttribute('title', t === 'dark' ? '라이트 모드' : '다크 모드');
    }
  }

  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) { saved = null; }
    applyTheme(saved);
    var btn = document.querySelector('.theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* 사생활 보호 모드 */ }
    });
  }

  /* ---------------- 언어 ---------------- */

  function detectLang() {
    var q = new URLSearchParams(window.location.search).get('lang');
    if (q === 'ko' || q === 'en') return q;
    var saved = null;
    try { saved = localStorage.getItem(LANG_KEY); } catch (e) { saved = null; }
    if (saved === 'ko' || saved === 'en') return saved;
    var nav = (navigator.language || 'en').toLowerCase();
    return nav.indexOf('ko') === 0 ? 'ko' : 'en';
  }

  var currentLang = 'ko';

  function applyLang(lang) {
    currentLang = lang === 'ko' ? 'ko' : 'en';
    var root = document.documentElement;
    root.setAttribute('data-lang', currentLang);
    root.setAttribute('lang', currentLang === 'ko' ? 'ko' : 'en');
    var buttons = document.querySelectorAll('.lang-toggle button');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-pressed', buttons[i].getAttribute('data-lang') === currentLang ? 'true' : 'false');
    }
    try { localStorage.setItem(LANG_KEY, currentLang); } catch (e) { /* 사생활 보호 모드 */ }
    document.dispatchEvent(new CustomEvent('langchange', { detail: { lang: currentLang } }));
  }

  function initLang() {
    currentLang = detectLang();
    applyLang(currentLang);
    var buttons = document.querySelectorAll('.lang-toggle button');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function () {
        applyLang(this.getAttribute('data-lang'));
      });
    }
  }

  /* ---------------- 공용 유틸 ---------------- */

  function t(dict) {
    return (dict && (dict[currentLang] || dict.en)) || '';
  }

  function formatBytes(bytes) {
    if (!bytes && bytes !== 0) return '–';
    if (bytes < 1024) return bytes + ' B';
    var units = ['KB', 'MB', 'GB'];
    var v = bytes / 1024;
    var i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
    return (v >= 100 ? Math.round(v) : v.toFixed(v >= 10 ? 0 : 1)) + ' ' + units[i];
  }

  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  var toastTimer = null;
  function toast(message) {
    var box = document.querySelector('.toast');
    if (!box) {
      box = document.createElement('div');
      box.className = 'toast';
      box.setAttribute('role', 'status');
      box.setAttribute('aria-live', 'polite');
      document.body.appendChild(box);
    }
    box.textContent = message;
    box.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.classList.remove('show'); }, 2600);
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function setStatus(node, text, kind) {
    if (!node) return;
    node.textContent = text;
    node.className = 'status' + (kind ? ' ' + kind : '');
    node.hidden = !text;
  }

  window.Tools = {
    t: t,
    get lang() { return currentLang; },
    applyLang: applyLang,
    formatBytes: formatBytes,
    download: download,
    toast: toast,
    escapeHtml: escapeHtml,
    $: $,
    $$: $$,
    setStatus: setStatus
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { initTheme(); initLang(); });
  } else {
    initTheme();
    initLang();
  }
})();
