/*!
 * CalcSuite Pro v1.0.0
 * Embeddable business calculator engine - vanilla JavaScript, zero dependencies.
 *
 * Usage in a page:
 *   <link rel="stylesheet" href="assets/css/calcsuite.css">
 *   <script src="assets/js/i18n.js"></script>
 *   <script src="assets/js/calculators.js"></script>
 *   <script src="assets/js/calcsuite.js"></script>
 *   <script>CalcSuite.init({ lang: 'en', currency: 'USD', theme: 'light' });</script>
 *
 * Public API: init, mount, autoMount, register, get, list, categories,
 *             compute, setLanguage, setCurrency, setTheme, on, off,
 *             formatMoney, formatNumber, formatPercent, version
 *
 * Copyright (c) CalcSuite. Licensed under the terms in LICENSE.txt.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CalcSuite = factory();
  }
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var LS_KEY = 'calcsuite:v1';

  var CURRENCIES = [
    'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'KRW', 'INR',
    'BRL', 'MXN', 'SEK', 'NOK', 'DKK', 'CHF', 'PLN', 'TRY', 'ZAR', 'AED', 'SGD'
  ];

  var ZERO_DECIMAL = { JPY: 1, KRW: 1, VND: 1, CLP: 1, HUF: 1, ISK: 1 };
  var LOCALES = { en: 'en-US', ko: 'ko-KR', de: 'de-DE', es: 'es-ES', fr: 'fr-FR', ja: 'ja-JP', pt: 'pt-BR' };

  var state = {
    defs: {},
    order: [],
    langs: {},
    lang: 'en',
    currency: 'USD',
    theme: 'light',
    persist: true,
    mounted: [],
    listeners: []
  };

  /* ------------------------------------------------------------------ *
   * Small helpers
   * ------------------------------------------------------------------ */

  function isFn(v) { return typeof v === 'function'; }
  function isObj(v) { return v !== null && typeof v === 'object'; }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  function pick(value, lang) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string' || typeof value === 'number') return String(value);
    if (isObj(value)) {
      if (lang && value[lang] !== undefined) return String(value[lang]);
      if (value.en !== undefined) return String(value.en);
      var keys = Object.keys(value);
      return keys.length ? String(value[keys[0]]) : '';
    }
    return String(value);
  }

  function localeFor(lang) { return LOCALES[lang] || 'en-US'; }

  function formatNumber(value, digits) {
    var d = (digits === undefined) ? 2 : digits;
    if (!isFinite(value)) return '-';
    try {
      return new Intl.NumberFormat(localeFor(state.lang), {
        maximumFractionDigits: d,
        minimumFractionDigits: 0
      }).format(value);
    } catch (e) {
      return String(Math.round(value * 100) / 100);
    }
  }

  function formatMoney(value, opts) {
    opts = opts || {};
    var currency = opts.currency || state.currency;
    var lang = opts.lang || state.lang;
    if (value === null || value === undefined || !isFinite(value)) return '-';
    try {
      return new Intl.NumberFormat(localeFor(lang), {
        style: 'currency',
        currency: currency,
        maximumFractionDigits: ZERO_DECIMAL[currency] ? 0 : 2
      }).format(value);
    } catch (e) {
      return currency + ' ' + formatNumber(value, 2);
    }
  }

  function formatPercent(value) {
    if (value === null || value === undefined || !isFinite(value)) return '-';
    return formatNumber(value, 1) + '%';
  }

  function formatDigits(value) {
    if (value === null || value === undefined || !isFinite(value)) return '-';
    return formatNumber(value, 0);
  }

  function currencySymbol(currency) {
    var symbols = {
      USD: '$', EUR: '€', GBP: '£', JPY: '¥', KRW: '₩', INR: '₹',
      BRL: 'R$', MXN: 'MX$', CAD: 'C$', AUD: 'A$', SEK: 'kr', NOK: 'kr',
      DKK: 'kr', CHF: 'CHF', PLN: 'zł', TRY: '₺', ZAR: 'R', AED: 'AED', SGD: 'S$'
    };
    return symbols[currency] || currency;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function t(label) {
    return escapeHtml(pick(label, state.lang));
  }

  function emit(name, detail) {
    state.listeners.forEach(function (fn) {
      try { fn(name, detail); } catch (e) { /* a listener must not break the UI */ }
    });
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('calcsuite:' + name, { detail: detail }));
      } catch (e) { /* ignore */ }
    }
  }

  function storageGet(key) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) { /* private mode, quota - not fatal */ }
  }

  /* ------------------------------------------------------------------ *
   * Registration
   * ------------------------------------------------------------------ */

  function normalizeField(field) {
    var f = {
      key: field.key,
      type: field.type || 'number',
      def: field.def,
      min: field.min,
      max: field.max,
      step: field.step,
      label: field.label || field.key,
      hint: field.hint || null,
      affix: field.affix || null,
      options: field.options || [],
      required: field.required !== false
    };
    if (f.def === undefined) {
      if (f.type === 'select' && f.options.length) f.def = f.options[0].v;
      else if (f.type === 'check') f.def = false;
      else f.def = 0;
    }
    if (f.type === 'select') {
      f.options = f.options.map(function (o) {
        return isObj(o) ? { v: String(o.v), label: o.label || String(o.v) } : { v: String(o), label: String(o) };
      });
    }
    return f;
  }

  function register(def) {
    if (!def || !def.id) throw new Error('CalcSuite.register: every calculator needs an id');
    var fields = (def.fields || []).map(normalizeField);
    var calculator = {
      id: def.id,
      cat: def.cat || 'general',
      icon: def.icon || '•',
      title: def.title,
      summary: def.summary || '',
      fields: fields,
      compute: def.compute,
      formula: def.formula || null,
      note: def.note || null
    };
    if (!state.defs[calculator.id]) state.order.push(calculator.id);
    state.defs[calculator.id] = calculator;
    return calculator;
  }

  function registerAll(list) {
    (list || []).forEach(register);
  }

  function get(id) { return state.defs[id] || null; }

  function list(filter) {
    var out = state.order.map(function (id) { return state.defs[id]; });
    if (filter && filter.cat) out = out.filter(function (d) { return d.cat === filter.cat; });
    return out;
  }

  function categories() {
    var seen = {};
    var out = [];
    state.order.forEach(function (id) {
      var d = state.defs[id];
      if (!seen[d.cat]) { seen[d.cat] = true; out.push(d.cat); }
    });
    return out;
  }

  /* ------------------------------------------------------------------ *
   * Values
   * ------------------------------------------------------------------ */

  function defaultsFor(def) {
    var values = {};
    def.fields.forEach(function (f) { values[f.key] = f.def; });
    return values;
  }

  function coerce(def, raw) {
    var values = defaultsFor(def);
    if (!isObj(raw)) return values;
    def.fields.forEach(function (f) {
      if (!has(raw, f.key)) return;
      var value = raw[f.key];
      if (f.type === 'check') {
        values[f.key] = (value === true || value === 'true' || value === '1' || value === 1);
        return;
      }
      if (f.type === 'select') {
        var found = f.options.filter(function (o) { return o.v === String(value); })[0];
        values[f.key] = found ? found.v : f.def;
        return;
      }
      var num = parseFloat(String(value).replace(/[^0-9.\-]/g, ''));
      if (!isFinite(num)) num = f.def;
      if (f.min !== undefined && num < f.min) num = f.min;
      if (f.max !== undefined && num > f.max) num = f.max;
      values[f.key] = num;
    });
    return values;
  }

  function compute(id, rawValues) {
    var def = get(id);
    if (!def) return { ok: false, error: 'Unknown calculator: ' + id };
    var values = coerce(def, rawValues);
    var result;
    try {
      result = def.compute(values, { currency: state.currency, lang: state.lang, money: formatMoney });
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : String(e), values: values };
    }
    if (!isObj(result)) result = {};
    result.kpis = result.kpis || [];
    result.rows = result.rows || [];
    return { ok: true, values: values, result: result };
  }

  /* ------------------------------------------------------------------ *
   * Rendering
   * ------------------------------------------------------------------ */

  function formatValue(kind, value) {
    switch (kind) {
      case 'money': return formatMoney(value);
      case 'percent': return formatPercent(value);
      case 'number': return formatNumber(value, 2);
      case 'digits': return formatDigits(value);
      case 'months': return formatNumber(value, 1);
      case 'text': return value === null || value === undefined ? '-' : String(value);
      default: return isFinite(value) ? formatNumber(value, 2) : String(value);
    }
  }

  function fieldHtml(field, values) {
    var value = values[field.key];
    var id = 'cs-' + field.key;
    var label = '<label for="' + id + '">' + t(field.label) + '</label>';
    var hint = field.hint ? '<span class="cs-hint">' + t(field.hint) + '</span>' : '';

    if (field.type === 'select') {
      var options = field.options.map(function (o) {
        var sel = String(o.v) === String(value) ? ' selected' : '';
        return '<option value="' + escapeHtml(o.v) + '"' + sel + '>' + t(o.label) + '</option>';
      }).join('');
      return '<div class="cs-field">' + label +
        '<div class="cs-input-wrap"><select id="' + id + '" data-key="' + field.key + '">' + options + '</select></div>' +
        hint + '</div>';
    }

    if (field.type === 'check') {
      return '<div class="cs-field"><span class="cs-hint">' + t(field.label) + '</span>' +
        '<label class="cs-check"><input type="checkbox" id="' + id + '" data-key="' + field.key + '"' +
        (value ? ' checked' : '') + '> <span>' + t(field.hint || { en: 'Enabled', ko: '사용' }) + '</span></label></div>';
    }

    var affix = field.affix ? t(field.affix) : (field.type === 'percent' ? '%' : (field.type === 'money' ? currencySymbol(state.currency) : ''));
    var step = field.step !== undefined ? field.step : (field.type === 'money' ? '0.01' : '1');
    var attrs = 'type="number" inputmode="decimal" step="' + step + '"' +
      (field.min !== undefined ? ' min="' + field.min + '"' : '') +
      (field.max !== undefined ? ' max="' + field.max + '"' : '');

    return '<div class="cs-field' + (affix ? ' has-affix' : '') + '">' + label +
      '<div class="cs-input-wrap"><input id="' + id + '" data-key="' + field.key + '" ' + attrs +
      ' value="' + escapeHtml(value) + '">' +
      (affix ? '<span class="cs-affix">' + escapeHtml(affix) + '</span>' : '') + '</div>' +
      hint + '</div>';
  }

  function kpiHtml(kpi) {
    var tone = kpi.tone ? ' is-' + kpi.tone : '';
    var value = kpi.text !== undefined ? escapeHtml(kpi.text) : formatValue(kpi.format, kpi.value);
    var sub = kpi.sub ? '<div class="cs-kpi-sub">' + t(kpi.sub) + '</div>' : '';
    return '<div class="cs-kpi' + (kpi.primary ? ' is-primary' : '') + '">' +
      '<div class="cs-kpi-label">' + t(kpi.label) + '</div>' +
      '<div class="cs-kpi-value' + tone + '">' + value + '</div>' + sub + '</div>';
  }

  function chartHtml(chart) {
    if (!chart || !chart.points || !chart.points.length) return '';
    var points = chart.points;
    var max = 0;
    points.forEach(function (p) { if (isFinite(p.value) && p.value > max) max = p.value; });
    if (max <= 0) max = 1;
    var width = 100, gap = 100 / points.length;
    var bars = points.map(function (p, i) {
      var h = Math.max(1, (p.value / max) * 100);
      var w = gap * 0.62;
      var x = gap * i + (gap - w) / 2;
      return '<rect class="bar' + (p.alt ? ' is-alt' : '') + '" x="' + x.toFixed(2) + '" y="' + (100 - h).toFixed(2) +
        '" width="' + w.toFixed(2) + '" height="' + h.toFixed(2) + '" rx="0.8"></rect>';
    }).join('');
    var first = points[0] ? points[0].label : '';
    var last = points[points.length - 1] ? points[points.length - 1].label : '';
    return '<div class="cs-chart"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="' +
      escapeHtml(pick(chart.alt, state.lang)) + '">' + bars + '</svg>' +
      '<div class="cs-chart-axis"><span>' + escapeHtml(first) + '</span><span>' + escapeHtml(last) + '</span></div></div>';
  }

  function resultsHtml(def, result) {
    var kpis = '<div class="cs-kpis">' + result.kpis.map(kpiHtml).join('') + '</div>';
    var chart = chartHtml(result.chart);
    var rows = '';
    if (result.rows.length) {
      rows = '<table class="cs-table"><caption>' + t(result.caption || { en: 'Breakdown', ko: '상세 계산' }) + '</caption><tbody>' +
        result.rows.map(function (row) {
          return '<tr' + (row.total ? ' class="is-total"' : '') + '><td>' + t(row.label) + '</td><td>' +
            formatValue(row.format, row.value) + '</td></tr>';
        }).join('') + '</tbody></table>';
    }
    var note = result.note ? '<div class="cs-note">' + t(result.note) + '</div>' : '';
    var formula = result.formula ? '<details class="cs-details"><summary>' +
      t({ en: 'How it is calculated', ko: '계산 방식 보기' }) + '</summary><div class="cs-formula">' +
      escapeHtml(pick(result.formula, state.lang)) + '</div></details>' : '';
    return kpis + chart + rows + note + formula;
  }

  function toolbarHtml(def, theme) {
    var activeTheme = theme || state.theme;
    var currencyOptions = CURRENCIES.map(function (c) {
      return '<option value="' + c + '"' + (c === state.currency ? ' selected' : '') + '>' + c + '</option>';
    }).join('');
    var langOptions = Object.keys(state.langs).map(function (code) {
      return '<option value="' + code + '"' + (code === state.lang ? ' selected' : '') + '>' +
        escapeHtml(state.langs[code].label || code.toUpperCase()) + '</option>';
    }).join('');
    return '<div class="cs-tools">' +
      (langOptions ? '<select data-role="lang" aria-label="Language">' + langOptions + '</select>' : '') +
      '<select data-role="currency" aria-label="Currency">' + currencyOptions + '</select>' +
      '<button type="button" class="cs-icon-btn" data-role="theme" aria-label="Toggle dark mode">' +
      (activeTheme === 'dark' ? '☀' : '☾') + '</button>' +
      '</div>';
  }

  function filterNav(app, query) {
    var q = String(query || '').trim().toLowerCase();
    var groups = app.querySelectorAll('.cs-group');
    Array.prototype.forEach.call(groups, function (group) {
      var anyVisible = false;
      Array.prototype.forEach.call(group.querySelectorAll('.cs-nav-item'), function (item) {
        var match = !q || item.textContent.toLowerCase().indexOf(q) !== -1;
        item.style.display = match ? '' : 'none';
        if (match) anyVisible = true;
      });
      group.style.display = anyVisible ? '' : 'none';
    });
  }

  function sidebarHtml() {
    var groups = categories().map(function (cat) {
      var items = list({ cat: cat }).map(function (d) {
        return '<button type="button" class="cs-nav-item" data-goto="' + d.id + '">' +
          '<span class="cs-nav-icon">' + d.icon + '</span><span>' + t(d.title) + '</span></button>';
      }).join('');
      var catLabel = state.langs[state.lang] && state.langs[state.lang].categories && state.langs[state.lang].categories[cat]
        ? state.langs[state.lang].categories[cat]
        : { en: cat, ko: cat, de: cat, es: cat, fr: cat, ja: cat, pt: cat };
      return '<div class="cs-group"><div class="cs-group-title">' + t(catLabel) + '</div>' + items + '</div>';
    }).join('');

    return '<aside class="cs-side">' +
      '<div class="cs-brand"><span class="cs-brand-mark">C</span>' +
      '<span>' + t({ en: 'CalcSuite Pro', ko: 'CalcSuite Pro' }) +
      '<small>' + t({ en: 'Business calculators', ko: '비즈니스 계산기' }) + '</small></span></div>' +
      '<input class="cs-search" type="search" data-role="search" placeholder="' +
      escapeHtml(pick({ en: 'Search calculators…', ko: '계산기 검색…' }, state.lang)) + '">' +
      '<nav class="cs-nav">' + groups + '</nav>' +
      '</aside>';
  }

  function panelHtml(def, values, result, theme) {
    return '<div class="cs-panel" data-panel="' + def.id + '">' +
      '<div class="cs-head"><div><h2 class="cs-title">' + t(def.title) + '</h2>' +
      '<p class="cs-summary">' + t(def.summary) + '</p></div>' + toolbarHtml(def, theme) + '</div>' +
      '<div class="cs-form"><div class="cs-field-grid">' +
      def.fields.map(function (f) { return fieldHtml(f, values); }).join('') +
      '</div></div>' +
      '<div class="cs-results">' + resultsHtml(def, result) + '</div>' +
      '<div class="cs-actions">' +
      '<button type="button" class="cs-btn is-primary" data-role="copy">' + t({ en: 'Copy summary', ko: '요약 복사' }) + '</button>' +
      '<button type="button" class="cs-btn" data-role="csv">' + t({ en: 'Download CSV', ko: 'CSV 저장' }) + '</button>' +
      '<button type="button" class="cs-btn" data-role="print">' + t({ en: 'Print / PDF', ko: '인쇄 / PDF' }) + '</button>' +
      '<button type="button" class="cs-btn" data-role="share">' + t({ en: 'Copy link', ko: '링크 복사' }) + '</button>' +
      '<button type="button" class="cs-btn" data-role="reset">' + t({ en: 'Reset', ko: '초기화' }) + '</button>' +
      '</div></div>';
  }

  /* ------------------------------------------------------------------ *
   * Mounting
   * ------------------------------------------------------------------ */

  function calcTableText(def, values, result) {
    var lines = [pick(def.title, state.lang), ''];
    def.fields.forEach(function (f) {
      var v = values[f.key];
      var shown = f.type === 'check' ? (v ? 'yes' : 'no')
        : f.type === 'select' ? (f.options.filter(function (o) { return o.v === String(v); })[0] || {}).v || v
        : (f.type === 'money' ? formatMoney(v) : f.type === 'percent' ? formatPercent(v) : formatNumber(v, 2));
      lines.push(pick(f.label, state.lang) + ': ' + shown);
    });
    lines.push('');
    result.kpis.forEach(function (k) {
      lines.push(pick(k.label, state.lang) + ': ' + (k.text !== undefined ? k.text : formatValue(k.format, k.value)));
    });
    return lines.join('\n');
  }

  function toCsv(def, values, result) {
    var rows = [['Section', 'Label', 'Value']];
    def.fields.forEach(function (f) {
      rows.push(['Input', pick(f.label, state.lang), values[f.key]]);
    });
    result.kpis.forEach(function (k) {
      rows.push(['Result', pick(k.label, state.lang), k.text !== undefined ? k.text : k.value]);
    });
    result.rows.forEach(function (r) {
      rows.push(['Breakdown', pick(r.label, state.lang), r.value]);
    });
    return rows.map(function (r) {
      return r.map(function (cell) {
        var s = String(cell);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
  }

  function download(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 0);
  }

  function toast(message) {
    var el = document.createElement('div');
    el.className = 'cs-toast';
    el.textContent = message;
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('is-visible'); });
    setTimeout(function () {
      el.classList.remove('is-visible');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 250);
    }, 1600);
  }

  function copyText(text, doneMsg) {
    function fallback() {
      var area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try { document.execCommand('copy'); } catch (e) { /* ignore */ }
      document.body.removeChild(area);
      toast(doneMsg);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(doneMsg); }, fallback);
    } else {
      fallback();
    }
  }

  function currentHashState() {
    var hash = (typeof location !== 'undefined' ? location.hash : '').replace(/^#/, '');
    if (!hash) return null;
    var parts = hash.split('?');
    var id = decodeURIComponent(parts[0] || '');
    var values = {};
    if (parts[1]) {
      parts[1].split('&').forEach(function (pair) {
        var kv = pair.split('=');
        if (kv[0]) values[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
      });
    }
    return { id: id, values: values };
  }

  function mount(target, options) {
    var holder = typeof target === 'string' ? document.querySelector(target) : target;
    if (!holder) return null;

    options = options || {};
    var isolated = !!options.isolated;
    var host = holder;

    if (isolated && holder.attachShadow) {
      var shadow = holder.attachShadow({ mode: 'open' });
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = options.cssHref || detectCssHref();
      shadow.appendChild(link);
      host = shadow;
    }

    var app = document.createElement('div');
    app.className = 'cs-app' + (isolated ? ' is-embed' : '');
    app.setAttribute('data-theme', options.theme || state.theme);
    host.appendChild(app);

    var ctx = {
      root: app,
      id: options.calc || (state.order.length ? state.order[0] : null),
      values: {},
      options: options,
      computed: null
    };

    function render() {
      var def = get(ctx.id);
      if (!def) {
        app.innerHTML = '<div class="cs-main"><div class="cs-form">' +
          escapeHtml(pick({ en: 'No calculator selected.', ko: '선택된 계산기가 없습니다.' }, state.lang)) + '</div></div>';
        return;
      }
      ctx.computed = compute(def.id, ctx.values);
      var body = (isolated ? '' : sidebarHtml()) +
        '<main class="cs-main">' + panelHtml(def, ctx.computed.values, ctx.computed.result || { kpis: [], rows: [] }, options.theme) +
        (isolated ? '' : '<div class="cs-footer-note">' +
          escapeHtml(pick({ en: 'CalcSuite Pro · all calculations run in the visitor’s browser.',
            ko: 'CalcSuite Pro · 모든 계산은 방문자 브라우저에서 실행됩니다.' }, state.lang)) + '</div>') +
        '</main>';
      app.innerHTML = body;
      app.setAttribute('data-theme', options.theme || state.theme);
    }

    function persist() {
      if (!state.persist) return;
      var all = storageGet(LS_KEY) || {};
      all[ctx.id] = ctx.values;
      all.__cfg = { lang: state.lang, currency: state.currency, theme: state.theme };
      storageSet(LS_KEY, all);
    }

    function sync(result) {
      ctx.computed = result;
      var results = app.querySelector('.cs-results');
      if (results) results.innerHTML = resultsHtml(get(ctx.id), result.result || { kpis: [], rows: [] });
      persist();
      emit('change', { id: ctx.id, values: ctx.values, result: result.result || null });
    }

    function bind() {
      if (app.getAttribute('data-cs-bound') === '1') return;
      app.setAttribute('data-cs-bound', '1');
      app.addEventListener('input', onInput);
      app.addEventListener('change', onChange);
      app.addEventListener('click', onClick);
    }

    function onInput(event) {
      var el = event.target;
      if (!el || !el.getAttribute) return;
      if (el.getAttribute('data-role') === 'search') {
        filterNav(app, el.value);
        return;
      }
      if (!el.getAttribute('data-key')) return;
      var def = get(ctx.id);
      var field = def.fields.filter(function (f) { return f.key === el.getAttribute('data-key'); })[0];
      if (!field) return;
      var value;
      if (field.type === 'check') value = el.checked;
      else if (field.type === 'select') value = el.value;
      else value = el.value === '' ? field.def : parseFloat(el.value);
      if (typeof value === 'number' && !isFinite(value)) value = field.def;
      var merged = {};
      Object.keys(ctx.values).forEach(function (k) { merged[k] = ctx.values[k]; });
      merged[field.key] = value;
      ctx.values = merged;
      sync(compute(ctx.id, ctx.values));
    }

    function onChange(event) {
      var el = event.target;
      if (!el || !el.getAttribute) return;
      var role = el.getAttribute('data-role');
      if (role === 'currency') { setCurrency(el.value); rerenderAll(); return; }
      if (role === 'lang') { setLanguage(el.value); rerenderAll(); return; }
      if (el.getAttribute('data-key') && el.tagName === 'SELECT') onInput(event);
    }

    function onClick(event) {
      var el = event.target.closest ? event.target.closest('[data-role],[data-goto]') : null;
      if (!el) return;
      var role = el.getAttribute('data-role');
      var def = get(ctx.id);

      if (el.hasAttribute('data-goto')) {
        ctx.id = el.getAttribute('data-goto');
        ctx.values = defaultsFor(get(ctx.id));
        var saved = storageGet(LS_KEY);
        if (saved && saved[ctx.id]) ctx.values = coerce(get(ctx.id), saved[ctx.id]);
        if (typeof location !== 'undefined' && !isolated) {
          history.replaceState(null, '', '#' + ctx.id);
        }
        render();
        return;
      }

      if (role === 'theme') {
        var next = (app.getAttribute('data-theme') === 'dark') ? 'light' : 'dark';
        options.theme = next;
        setTheme(next);
        render();
        return;
      }
      if (role === 'copy') {
        copyText(calcTableText(def, ctx.values, ctx.computed.result), pick({ en: 'Summary copied', ko: '요약을 복사했습니다' }, state.lang));
        return;
      }
      if (role === 'csv') {
        download(ctx.id + '.csv', '\ufeff' + toCsv(def, ctx.values, ctx.computed.result), 'text/csv;charset=utf-8');
        return;
      }
      if (role === 'print') { window.print(); return; }
      if (role === 'share') {
        var base = location.origin + location.pathname;
        var params = Object.keys(ctx.values).map(function (k) {
          return encodeURIComponent(k) + '=' + encodeURIComponent(ctx.values[k]);
        }).join('&');
        copyText(base + '#' + ctx.id + '?' + params, pick({ en: 'Link copied', ko: '링크를 복사했습니다' }, state.lang));
        return;
      }
      if (role === 'reset') {
        ctx.values = defaultsFor(def);
        render();
        toast(pick({ en: 'Reset to defaults', ko: '기본값으로 되돌렸습니다' }, state.lang));
        return;
      }
    }

    // Initial selection and values
    var hash = isolated ? null : currentHashState();
    if (hash && get(hash.id)) {
      ctx.id = hash.id;
      ctx.values = coerce(get(ctx.id), hash.values);
    } else {
      var stored = storageGet(LS_KEY);
      if (stored && stored[ctx.id]) ctx.values = coerce(get(ctx.id), stored[ctx.id]);
      else ctx.values = defaultsFor(get(ctx.id));
      if (stored && stored.__cfg) {
        if (stored.__cfg.lang && state.langs[stored.__cfg.lang]) state.lang = stored.__cfg.lang;
        if (stored.__cfg.currency) state.currency = stored.__cfg.currency;
        if (stored.__cfg.theme) state.theme = stored.__cfg.theme;
      }
    }

    bind();
    render();
    state.mounted.push({ ctx: ctx, render: render });
    return ctx;
  }

  function detectCssHref() {
    var scripts = document.getElementsByTagName('script');
    for (var i = scripts.length - 1; i >= 0; i--) {
      var src = scripts[i].getAttribute('src') || '';
      if (src.indexOf('calcsuite.js') !== -1) {
        return src.replace(/js\/calcsuite(\.min)?\.js.*$/, 'css/calcsuite.css');
      }
    }
    return 'assets/css/calcsuite.css';
  }

  /* ------------------------------------------------------------------ *
   * Configuration
   * ------------------------------------------------------------------ */

  function init(options) {
    options = options || {};
    if (options.lang) setLanguage(options.lang);
    if (options.currency) setCurrency(options.currency);
    if (options.theme) state.theme = options.theme;
    if (options.persist !== undefined) state.persist = !!options.persist;
    if (options.mount) return mount(options.mount, options);
    return api;
  }

  function rerenderAll() {
    state.mounted.forEach(function (m) { m.render(); });
  }

  function setLanguage(lang) {
    if (!state.langs[lang]) return api;
    state.lang = lang;
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.setAttribute('lang', lang);
    }
    return api;
  }

  function setCurrency(currency) {
    if (CURRENCIES.indexOf(currency) === -1) return api;
    state.currency = currency;
    return api;
  }

  function setTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    return api;
  }

  function autoMount() {
    var nodes = document.querySelectorAll('[data-calcsuite]');
    Array.prototype.forEach.call(nodes, function (node) {
      if (node.getAttribute('data-cs-mounted') === '1') return;
      var id = node.getAttribute('data-calcsuite');
      node.setAttribute('data-cs-mounted', '1');
      mount(node, {
        calc: id === 'app' ? null : id,
        isolated: node.getAttribute('data-isolated') === 'true',
        theme: node.getAttribute('data-theme') || state.theme,
        cssHref: node.getAttribute('data-css') || null
      });
    });
    return api;
  }

  function on(name, fn) {
    if (!isFn(fn)) return api;
    state.listeners.push(function (eventName, detail) {
      if (name === '*' || name === eventName) fn(detail, eventName);
    });
    return api;
  }

  function off() { state.listeners = []; return api; }

  var api = {
    version: VERSION,
    currencies: CURRENCIES,
    register: register,
    registerAll: registerAll,
    get: get,
    list: list,
    categories: categories,
    compute: compute,
    defaultsFor: function (id) { var d = get(id); return d ? defaultsFor(d) : {}; },
    init: init,
    mount: mount,
    autoMount: autoMount,
    setLanguage: setLanguage,
    setCurrency: setCurrency,
    setTheme: setTheme,
    addLanguage: function (code, dict) {
      state.langs[code] = dict || {};
      return api;
    },
    languages: function () { return Object.keys(state.langs); },
    on: on,
    off: off,
    formatMoney: formatMoney,
    formatNumber: formatNumber,
    formatPercent: formatPercent,
    config: function () { return { lang: state.lang, currency: state.currency, theme: state.theme, persist: state.persist }; },
    _state: state
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { if (!state.mounted.length) autoMount(); });
    } else {
      setTimeout(function () { if (!state.mounted.length) autoMount(); }, 0);
    }
  }

  return api;
});
