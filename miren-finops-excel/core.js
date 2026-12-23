/*
 * Miren FinOps & Invoice for Microsoft Excel — core (pure) logic.
 * Ported from the Google Sheets add-on server code (Code.gs / Store.gs /
 * Dashboard.gs / Invoice.gs) so the exact same rules run inside the Office
 * Web Add-in task pane, with no server and no network calls.
 */
(function (global) {
  'use strict';

  var MIREN = {
    VERSION: '1.0.0',
    SETTINGS_SHEET: 'Miren Settings',
    LEDGER_SHEET: 'Miren Ledger',
    SUMMARY_SHEET: 'Miren Summary',
    CALC_SHEET: 'Miren Calc Log',
    FREE_MAX_ITEMS: 5,
    PRO_MAX_ITEMS: 200,
    LICENSE_SALT: 'MIREN-FINOPS-2026-V1',
    KEY_ALPHABET: '0123456789ABCDEFGHJKMNPQRSTVWXYZ',
    CURRENCIES: ['KRW', 'USD', 'EUR', 'JPY', 'GBP'],
    TEMPLATES: ['classic', 'modern', 'minimal']
  };

  var SETTING_KEYS = [
    'biz_name', 'biz_owner', 'biz_reg_no', 'biz_address', 'biz_email', 'biz_phone', 'bank_info',
    'currency', 'locale', 'tax_rate', 'inv_prefix', 'inv_next', 'qte_prefix', 'qte_next',
    'template', 'brand_color', 'logo_text', 'fx_rates', 'pro_key'
  ];

  var SETTING_DESCRIPTIONS = {
    biz_name: 'Business / studio name shown on invoices',
    biz_owner: 'Representative name',
    biz_reg_no: 'Business registration no. / tax ID',
    biz_address: 'Business address',
    biz_email: 'Business email',
    biz_phone: 'Business phone',
    bank_info: 'Payment / bank transfer details shown on invoices',
    currency: 'Base currency (KRW, USD, EUR, JPY, GBP)',
    locale: 'Invoice language: ko or en',
    tax_rate: 'Default tax / VAT rate (%)',
    inv_prefix: 'Invoice number prefix',
    inv_next: 'Next invoice sequence number',
    qte_prefix: 'Quote number prefix',
    qte_next: 'Next quote sequence number',
    template: 'Invoice template: classic | modern | minimal (modern/minimal are Pro)',
    brand_color: 'Accent colour used by templates (hex)',
    logo_text: 'Short logo initials shown on invoices',
    fx_rates: 'Manual FX rates to base currency, JSON e.g. {"USD":1380,"EUR":1480}',
    pro_key: 'Miren Pro license key'
  };

  var SETTINGS_DEFAULTS = {
    biz_name: '',
    biz_owner: '',
    biz_reg_no: '',
    biz_address: '',
    biz_email: '',
    biz_phone: '',
    bank_info: '',
    currency: 'KRW',
    locale: 'ko',
    tax_rate: '10',
    inv_prefix: 'INV',
    inv_next: '1',
    qte_prefix: 'QTE',
    qte_next: '1',
    template: 'classic',
    brand_color: '#1F3A5F',
    logo_text: '',
    fx_rates: '{"USD":1380,"EUR":1480,"JPY":9.2,"GBP":1790}',
    pro_key: ''
  };

  var LEDGER_HEADERS = [
    'timestamp', 'type', 'number', 'date', 'due_date', 'client', 'client_email', 'currency',
    'subtotal', 'discount', 'tax', 'total', 'status', 'paid_date', 'cost', 'sheet_name',
    'notes', 'month', 'items_json', 'discount_pct', 'tax_rate'
  ];

  var INVOICE_STATUSES = ['Unpaid', 'Paid', 'Void'];
  var QUOTE_STATUSES = ['Open', 'Won', 'Lost', 'Invoiced'];
  var CALC_HEADERS = ['timestamp', 'label', 'revenue', 'cost', 'vat_included', 'vat_rate', 'withholding', 'hours', 'net', 'margin_pct', 'hourly_rate'];

  /* ------------------------------------------------------------------ */
  /* Shared helpers                                                      */
  /* ------------------------------------------------------------------ */

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function pad3(n) { return ('000' + n).slice(-3); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function todayStr(d) {
    var dt = d || new Date();
    return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
  }

  function nowStamp(d) {
    var dt = d || new Date();
    return todayStr(dt) + ' ' + pad2(dt.getHours()) + ':' + pad2(dt.getMinutes());
  }

  function round2(n) {
    var v = Number(n);
    if (!isFinite(v)) return 0;
    return Math.round((v + (v >= 0 ? 1 : -1) * Number.EPSILON) * 100) / 100;
  }

  function toNum(v, fallback) {
    if (v === '' || v === null || v === undefined) return fallback === undefined ? 0 : fallback;
    var n = Number(v);
    return isFinite(n) ? n : (fallback === undefined ? 0 : fallback);
  }

  function parseIsoDate(s) {
    if (s === null || s === undefined || s === '') return null;
    if (Object.prototype.toString.call(s) === '[object Date]') {
      if (isNaN(s.getTime())) return null;
      return todayStr(s);
    }
    if (typeof s === 'number' && isFinite(s)) {
      // Excel serial date (days since 1899-12-30)
      var dt = new Date(Date.UTC(1899, 11, 30) + Math.round(s) * 86400000);
      return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
    }
    var m = String(s).trim().match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return m[1] + '-' + pad2(mo) + '-' + pad2(d);
  }

  function dayNum(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000);
  }

  function daysBetween(a, b) {
    var da = dayNum(a), db = dayNum(b);
    if (da === null || db === null) return null;
    return db - da;
  }

  function addDays(iso, n) {
    var d = dayNum(iso);
    if (d === null) return iso;
    var dt = new Date((d + n) * 86400000);
    return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
  }

  function monthOf(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})/);
    return m ? m[1] + '-' + m[2] : '';
  }

  function mirenErr(code, message) {
    var e = new Error(message);
    e.mirenCode = code;
    return e;
  }

  function errObj(e) {
    return {
      code: (e && e.mirenCode) || 'ERROR',
      message: (e && e.message) || String(e)
    };
  }

  function parseFx(json) {
    try {
      var o = JSON.parse(json || '{}');
      return o && typeof o === 'object' ? o : {};
    } catch (e) {
      return {};
    }
  }

  function currencyFormat(code) {
    switch (String(code || 'KRW').toUpperCase()) {
      case 'USD': return '$#,##0.00';
      case 'EUR': return '\u20AC#,##0.00';
      case 'GBP': return '\u00A3#,##0.00';
      case 'JPY': return '\u00A5#,##0';
      case 'KRW': return '\u20A9#,##0';
      default: return '#,##0.00';
    }
  }

  /* ------------------------------------------------------------------ */
  /* License (offline, checksum)                                         */
  /* ------------------------------------------------------------------ */

  function fnv1a(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function licenseChecksum(body) {
    var h = fnv1a(MIREN.LICENSE_SALT + '|' + body);
    var out = '';
    for (var j = 0; j < 4; j++) {
      h = (h ^ (h >>> 13)) >>> 0;
      h = Math.imul(h, 16777619) >>> 0;
      out += MIREN.KEY_ALPHABET.charAt((h >>> 27) & 31);
    }
    return out;
  }

  function normalizeKey(key) {
    var k = String(key || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (k.indexOf('MIREN') === 0) k = k.slice(5);
    return k;
  }

  function formatKey(normalized) {
    return 'MIREN-' + normalized.slice(0, 4) + '-' + normalized.slice(4, 8) + '-' + normalized.slice(8, 12);
  }

  function isValidKey(normalized) {
    if (!normalized || normalized.length !== 12) return false;
    var body = normalized.slice(0, 8);
    var check = normalized.slice(8);
    for (var i = 0; i < 12; i++) {
      if (MIREN.KEY_ALPHABET.indexOf(normalized.charAt(i)) < 0) return false;
    }
    return licenseChecksum(body) === check;
  }

  function licenseState(storedKey) {
    var k = normalizeKey(storedKey);
    if (isValidKey(k)) {
      return { pro: true, plan: 'pro', key: formatKey(k) };
    }
    return { pro: false, plan: 'free', key: '' };
  }

  /* ------------------------------------------------------------------ */
  /* Settings                                                            */
  /* ------------------------------------------------------------------ */

  function defaultsObject() {
    var o = {};
    Object.keys(SETTINGS_DEFAULTS).forEach(function (k) { o[k] = SETTINGS_DEFAULTS[k]; });
    return o;
  }

  function cleanSettingValue(key, value) {
    var v = value === null || value === undefined ? '' : String(value).trim();
    switch (key) {
      case 'currency':
        v = v.toUpperCase();
        return MIREN.CURRENCIES.indexOf(v) >= 0 ? v : 'KRW';
      case 'locale':
        return v === 'en' ? 'en' : 'ko';
      case 'tax_rate': {
        var t = Number(v);
        return isFinite(t) && t >= 0 && t <= 100 ? String(t) : String(SETTINGS_DEFAULTS.tax_rate);
      }
      case 'inv_next':
      case 'qte_next': {
        var n = Math.floor(Number(v));
        return isFinite(n) && n >= 1 ? String(n) : '1';
      }
      case 'template':
        return MIREN.TEMPLATES.indexOf(v) >= 0 ? v : 'classic';
      case 'brand_color':
        return /^#[0-9a-fA-F]{3,8}$/.test(v) ? v.toUpperCase() : SETTINGS_DEFAULTS.brand_color;
      case 'fx_rates':
        try { JSON.parse(v); return v; } catch (e) { return SETTINGS_DEFAULTS.fx_rates; }
      case 'pro_key':
        return v;
      default:
        return v.slice(0, 300);
    }
  }

  function publicSettings(s) {
    var o = {};
    Object.keys(SETTINGS_DEFAULTS).forEach(function (k) {
      if (k !== 'pro_key') o[k] = s[k];
    });
    return o;
  }

  /* ------------------------------------------------------------------ */
  /* Ledger                                                              */
  /* ------------------------------------------------------------------ */

  function ledgerRowToObject(row) {
    var o = {};
    LEDGER_HEADERS.forEach(function (h, i) { o[h] = row[i]; });
    var date = parseIsoDate(o.date) || '';
    return {
      timestamp: String(o.timestamp || ''),
      type: String(o.type || '').toLowerCase(),
      number: String(o.number || ''),
      date: date,
      due_date: parseIsoDate(o.due_date) || '',
      client: String(o.client || ''),
      client_email: String(o.client_email || ''),
      currency: String(o.currency || 'KRW').toUpperCase(),
      subtotal: toNum(o.subtotal, 0),
      discount: toNum(o.discount, 0),
      tax: toNum(o.tax, 0),
      total: toNum(o.total, 0),
      status: String(o.status || ''),
      paid_date: parseIsoDate(o.paid_date) || '',
      cost: toNum(o.cost, 0),
      sheet_name: String(o.sheet_name || ''),
      notes: String(o.notes || ''),
      month: String(o.month || '') || monthOf(date),
      items_json: String(o.items_json || ''),
      discount_pct: toNum(o.discount_pct, 0),
      tax_rate: toNum(o.tax_rate, 0)
    };
  }

  function recentRecords(rows, n) {
    return rows.slice()
      .sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return a.number < b.number ? 1 : -1;
      })
      .slice(0, n || 12)
      .map(function (r) {
        return {
          type: r.type, number: r.number, date: r.date, due_date: r.due_date,
          client: r.client, currency: r.currency, total: r.total, subtotal: r.subtotal,
          tax: r.tax, discount: r.discount, status: r.status, paid_date: r.paid_date,
          cost: r.cost, sheet_name: r.sheet_name
        };
      });
  }

  /* ------------------------------------------------------------------ */
  /* Dashboard                                                           */
  /* ------------------------------------------------------------------ */

  function lastMonths(today, count) {
    var m = String(today || '').match(/^(\d{4})-(\d{2})/);
    var y = m ? +m[1] : new Date().getFullYear();
    var mo = m ? +m[2] : new Date().getMonth() + 1;
    var out = [];
    for (var i = 0; i < count; i++) {
      var yy = y, mm = mo - i;
      while (mm <= 0) { mm += 12; yy -= 1; }
      out.push(yy + '-' + pad2(mm));
    }
    return out.reverse();
  }

  function computeDashboard(rows, settings, today) {
    var fx = parseFx(settings.fx_rates);
    var base = String(settings.currency || 'KRW').toUpperCase();
    function toBase(amt, cur) {
      var a = toNum(amt, 0);
      cur = String(cur || base).toUpperCase();
      if (cur === base) return a;
      var r = Number(fx[cur] || 0);
      return r > 0 ? a * r : a;
    }

    var inv = rows.filter(function (r) { return r.type === 'invoice' && r.status !== 'Void'; });
    var billed = 0, collected = 0, overdue = 0, overdueCount = 0, unpaidCount = 0;
    var paidDaysSum = 0, paidCount = 0, netRev = 0, costSum = 0;
    var aging = { current: 0, d30: 0, d60: 0, d90: 0, d90p: 0 };
    var clientMap = {};
    var monthKeys = lastMonths(today, 6);
    var monthMap = {};
    monthKeys.forEach(function (k) { monthMap[k] = { key: k, billed: 0, collected: 0 }; });
    var trendKeys = lastMonths(today, 12);
    var trendMap = {};
    trendKeys.forEach(function (k) { trendMap[k] = { key: k, billed: 0, collected: 0 }; });

    inv.forEach(function (r) {
      var totalBase = toBase(r.total, r.currency);
      billed += totalBase;
      netRev += toBase(r.subtotal - r.discount, r.currency);
      costSum += toBase(r.cost, r.currency);
      if (clientMap[r.client]) clientMap[r.client] += totalBase;
      else clientMap[r.client] = totalBase;

      var mk = r.month || monthOf(r.date);
      if (monthMap[mk]) monthMap[mk].billed += totalBase;
      if (trendMap[mk]) trendMap[mk].billed += totalBase;

      if (r.status === 'Paid') {
        collected += totalBase;
        paidCount += 1;
        if (r.paid_date && r.date) {
          var d = daysBetween(r.date, r.paid_date);
          if (d !== null && d >= 0) paidDaysSum += d;
        }
        var pk = monthOf(r.paid_date || r.date);
        if (monthMap[pk]) monthMap[pk].collected += totalBase;
        if (trendMap[pk]) trendMap[pk].collected += totalBase;
      } else if (r.status !== 'Void') {
        unpaidCount += 1;
        var daysPast = r.due_date ? daysBetween(r.due_date, today) : 0;
        if (daysPast === null) daysPast = 0;
        if (daysPast <= 0) aging.current += totalBase;
        else if (daysPast <= 30) { aging.d30 += totalBase; overdue += totalBase; overdueCount += 1; }
        else if (daysPast <= 60) { aging.d60 += totalBase; overdue += totalBase; overdueCount += 1; }
        else if (daysPast <= 90) { aging.d90 += totalBase; overdue += totalBase; overdueCount += 1; }
        else { aging.d90p += totalBase; overdue += totalBase; overdueCount += 1; }
      }
    });

    var outstanding = billed - collected;
    var topClients = Object.keys(clientMap).map(function (name) {
      return { name: name, value: round2(clientMap[name]), share: billed > 0 ? round2(clientMap[name] / billed * 100) : 0 };
    }).sort(function (a, b) { return b.value - a.value; }).slice(0, 3);

    var marginPct = netRev > 0 ? round2((netRev - costSum) / netRev * 100) : 0;

    return {
      baseCurrency: base,
      totals: {
        billed: round2(billed), collected: round2(collected), outstanding: round2(outstanding),
        overdue: round2(overdue), invoiceCount: inv.length, unpaidCount: unpaidCount,
        overdueCount: overdueCount, paidCount: paidCount,
        avgDaysToPay: paidCount > 0 ? Math.round(paidDaysSum / paidCount) : 0,
        netRevenue: round2(netRev), cost: round2(costSum), margin: round2(netRev - costSum),
        marginPct: marginPct
      },
      monthly: monthKeys.map(function (k) {
        return { key: k, billed: round2(monthMap[k].billed), collected: round2(monthMap[k].collected) };
      }),
      trend: trendKeys.map(function (k) {
        return { key: k, billed: round2(trendMap[k].billed), collected: round2(trendMap[k].collected) };
      }),
      aging: [
        { key: 'current', value: round2(aging.current) },
        { key: 'd30', value: round2(aging.d30) },
        { key: 'd60', value: round2(aging.d60) },
        { key: 'd90', value: round2(aging.d90) },
        { key: 'd90p', value: round2(aging.d90p) }
      ],
      topClients: topClients
    };
  }

  /* ------------------------------------------------------------------ */
  /* Document math                                                       */
  /* ------------------------------------------------------------------ */

  function computeDocumentTotals(items, discountPct, taxRate) {
    var subtotal = 0, cost = 0;
    (items || []).forEach(function (it) {
      var qty = toNum(it.qty, 0);
      var unit = toNum(it.unit, 0);
      var c = toNum(it.cost, 0);
      subtotal += qty * unit;
      cost += qty * c;
    });
    subtotal = round2(subtotal);
    var discount = round2(subtotal * toNum(discountPct, 0) / 100);
    var taxable = round2(subtotal - discount);
    var tax = round2(taxable * toNum(taxRate, 0) / 100);
    var total = round2(taxable + tax);
    return { subtotal: subtotal, discount: discount, tax: tax, total: total, cost: round2(cost), taxable: taxable };
  }

  function normalizeItems(rawItems, maxItems) {
    if (!Array.isArray(rawItems) || !rawItems.length) {
      throw mirenErr('NO_ITEMS', 'Add at least one line item.');
    }
    if (rawItems.length > maxItems) {
      throw mirenErr('NEED_PRO', 'The free plan allows up to ' + MIREN.FREE_MAX_ITEMS + ' line items. Upgrade to Miren Pro for up to ' + MIREN.PRO_MAX_ITEMS + '.');
    }
    var out = [];
    rawItems.forEach(function (it, i) {
      var desc = String(it && it.desc !== undefined ? it.desc : '').trim().slice(0, 200);
      var qty = toNum(it && it.qty, NaN);
      var unit = toNum(it && it.unit, NaN);
      var cost = toNum(it && it.cost, 0);
      if (!desc) throw mirenErr('BAD_ITEM', 'Line ' + (i + 1) + ': description is required.');
      if (!isFinite(qty) || qty <= 0) throw mirenErr('BAD_ITEM', 'Line ' + (i + 1) + ': quantity must be greater than 0.');
      if (!isFinite(unit) || unit < 0) throw mirenErr('BAD_ITEM', 'Line ' + (i + 1) + ': unit price must be 0 or more.');
      if (cost < 0) cost = 0;
      out.push({ desc: desc, qty: qty, unit: unit, cost: cost });
    });
    return out;
  }

  function nextDocumentNumber(settings, type, today) {
    var year = String(today || todayStr()).slice(0, 4);
    if (type === 'quote') {
      var qn = Math.max(1, Math.floor(Number(settings.qte_next) || 1));
      var qp = String(settings.qte_prefix || 'QTE').trim() || 'QTE';
      return { number: qp + '-' + year + '-' + pad3(qn), seq: qn };
    }
    var n = Math.max(1, Math.floor(Number(settings.inv_next) || 1));
    var p = String(settings.inv_prefix || 'INV').trim() || 'INV';
    return { number: p + '-' + year + '-' + pad3(n), seq: n };
  }

  function uniqueSheetName(existingNames, base) {
    var name = String(base).replace(/[\[\]\*\?\/\\:]/g, ' ').trim().slice(0, 90) || 'Invoice';
    var has = function (n) { return existingNames.indexOf(n) >= 0; };
    if (!has(name)) return name;
    for (var i = 2; i < 500; i++) {
      var candidate = name + ' (' + i + ')';
      if (!has(candidate)) return candidate;
    }
    return name + ' ' + Date.now();
  }

  function invoiceLabels(locale) {
    if (locale === 'en') {
      return {
        invoice: 'INVOICE', quote: 'QUOTE', billTo: 'BILL TO',
        description: 'Description', qty: 'Qty', unit: 'Unit Price', taxCol: 'Tax', amount: 'Amount',
        subtotal: 'Subtotal', discount: 'Discount', tax: 'VAT / Tax', total: 'TOTAL',
        notes: 'Notes', payment: 'Payment details', issued: 'Issued', dueDate: 'Due', currency: 'Currency',
        no: 'No.', footer: 'Generated with Miren FinOps & Invoice for Microsoft Excel \u00B7 Your data stays in this workbook'
      };
    }
    return {
      invoice: '청구서', quote: '견적서', billTo: '받는 분',
      description: '품목', qty: '수량', unit: '단가', taxCol: '세율', amount: '금액',
      subtotal: '소계', discount: '할인', tax: '부가세', total: '합계',
      notes: '비고', payment: '입금 계좌', issued: '발행일', dueDate: '지급기한', currency: '통화',
      no: '번호', footer: 'Miren FinOps & Invoice for Microsoft Excel 로 생성 \u00B7 데이터는 이 통합 문서를 벗어나지 않습니다'
    };
  }

  function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    if (!/^[0-9a-fA-F]{6}$/.test(h)) h = '1F3A5F';
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function mixHex(hex, weight) { // weight = share of white
    var c = hexToRgb(hex);
    var w = clamp(Number(weight) || 0, 0, 1);
    function ch(v) { return ('0' + Math.round(v + (255 - v) * w).toString(16)).slice(-2); }
    return '#' + ch(c[0]) + ch(c[1]) + ch(c[2]);
  }

  /* ------------------------------------------------------------------ */
  /* Margin & tax calculator                                             */
  /* ------------------------------------------------------------------ */

  function marginCalc(m) {
    var rev = toNum(m.revenue), vatRate = toNum(m.vatRate, 10);
    var supply, vat;
    if (m.vatIncluded) { supply = round2(rev / (1 + vatRate / 100)); vat = round2(rev - supply); }
    else { supply = round2(rev); vat = round2(supply * vatRate / 100); }
    var withheld = m.withholding ? round2(supply * 0.033) : 0;
    var net = round2(supply - withheld - toNum(m.cost));
    var marginPct = supply > 0 ? round2((supply - toNum(m.cost)) / supply * 100) : 0;
    var hourly = toNum(m.hours) > 0 ? round2(net / toNum(m.hours)) : 0;
    return { supply: supply, vat: vat, withheld: withheld, net: net, marginPct: marginPct, hourly: hourly };
  }

  global.MirenCore = {
    MIREN: MIREN,
    SETTING_KEYS: SETTING_KEYS,
    SETTING_DESCRIPTIONS: SETTING_DESCRIPTIONS,
    SETTINGS_DEFAULTS: SETTINGS_DEFAULTS,
    LEDGER_HEADERS: LEDGER_HEADERS,
    INVOICE_STATUSES: INVOICE_STATUSES,
    QUOTE_STATUSES: QUOTE_STATUSES,
    CALC_HEADERS: CALC_HEADERS,
    pad2: pad2, pad3: pad3, clamp: clamp,
    todayStr: todayStr, nowStamp: nowStamp,
    round2: round2, toNum: toNum,
    parseIsoDate: parseIsoDate, dayNum: dayNum, daysBetween: daysBetween, addDays: addDays, monthOf: monthOf,
    mirenErr: mirenErr, errObj: errObj, parseFx: parseFx, currencyFormat: currencyFormat,
    fnv1a: fnv1a, licenseChecksum: licenseChecksum, normalizeKey: normalizeKey,
    formatKey: formatKey, isValidKey: isValidKey, licenseState: licenseState,
    defaultsObject: defaultsObject, cleanSettingValue: cleanSettingValue, publicSettings: publicSettings,
    ledgerRowToObject: ledgerRowToObject, recentRecords: recentRecords,
    lastMonths: lastMonths, computeDashboard: computeDashboard,
    computeDocumentTotals: computeDocumentTotals, normalizeItems: normalizeItems,
    nextDocumentNumber: nextDocumentNumber, uniqueSheetName: uniqueSheetName,
    invoiceLabels: invoiceLabels, hexToRgb: hexToRgb, mixHex: mixHex,
    marginCalc: marginCalc
  };
})(typeof window !== 'undefined' ? window : this);
