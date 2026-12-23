/*
 * Miren FinOps & Invoice for Microsoft Excel — service layer.
 * Every function is workbook-agnostic: it talks to a small async workbook
 * interface (`sheetNames`, `readValues`, `write(ops)`, `addSheet`,
 * `activateSheet`) that is implemented twice:
 *   - workbook-excel.js : real Office.js (Excel.run) adapter
 *   - workbook-mock.js  : in-memory adapter for previews and local QA
 */
(function (global) {
  'use strict';

  var C = global.MirenCore;
  var MIREN = C.MIREN;

  function colLetter(n) { // 1-based column index → letters
    var s = '';
    while (n > 0) {
      var m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - m - 1) / 26);
    }
    return s;
  }

  function cellText(v) {
    if (v === null || v === undefined) return '';
    if (Object.prototype.toString.call(v) === '[object Date]') return C.todayStr(v);
    return String(v);
  }

  /* ------------------------------------------------------------------ */
  /* Settings storage                                                    */
  /* ------------------------------------------------------------------ */

  async function readSettings(wb) {
    var out = C.defaultsObject();
    var vals = await wb.readValues(MIREN.SETTINGS_SHEET);
    if (!vals) return out;
    for (var i = 1; i < vals.length; i++) {
      var r = vals[i] || [];
      var k = cellText(r[0]).trim();
      if (k && Object.prototype.hasOwnProperty.call(C.SETTINGS_DEFAULTS, k)) {
        var v = r[1];
        if (Object.prototype.toString.call(v) === '[object Date]') out[k] = C.todayStr(v);
        else if (v === null || v === undefined) out[k] = '';
        else if (typeof v === 'number') out[k] = String(v);
        else out[k] = String(v);
      }
    }
    return out;
  }

  async function ensureSettingsSheet(wb, settings) {
    var names = await wb.sheetNames();
    if (names.indexOf(MIREN.SETTINGS_SHEET) >= 0) return false;
    await wb.addSheet(MIREN.SETTINGS_SHEET);
    var rows = C.SETTING_KEYS.map(function (k) {
      return [k, settings[k] === undefined ? C.SETTINGS_DEFAULTS[k] : settings[k], C.SETTING_DESCRIPTIONS[k] || ''];
    });
    var ops = [
      { type: 'values', sheet: MIREN.SETTINGS_SHEET, addr: 'A1:C1', values: [['Setting', 'Value', 'Description']] },
      { type: 'format', sheet: MIREN.SETTINGS_SHEET, addr: 'A1:C1', props: { bold: true, fill: '#E8EEF5' } },
      { type: 'values', sheet: MIREN.SETTINGS_SHEET, addr: 'A2:C' + (1 + rows.length), values: rows },
      { type: 'colWidth', sheet: MIREN.SETTINGS_SHEET, col: 'A', width: 110 },
      { type: 'colWidth', sheet: MIREN.SETTINGS_SHEET, col: 'B', width: 190 },
      { type: 'colWidth', sheet: MIREN.SETTINGS_SHEET, col: 'C', width: 260 },
      { type: 'freeze', sheet: MIREN.SETTINGS_SHEET, rows: 1 }
    ];
    await wb.write(ops);
    return true;
  }

  async function writeSettings(wb, settings) {
    await ensureSettingsSheet(wb, settings);
    var rows = C.SETTING_KEYS.map(function (k) { return [k, settings[k] === undefined ? '' : settings[k]]; });
    await wb.write([{ type: 'values', sheet: MIREN.SETTINGS_SHEET, addr: 'A2:B' + (1 + rows.length), values: rows }]);
  }

  async function writeSetting(wb, key, value) {
    var settings = await readSettings(wb);
    settings[key] = value;
    await writeSettings(wb, settings);
  }

  /* ------------------------------------------------------------------ */
  /* Ledger storage                                                      */
  /* ------------------------------------------------------------------ */

  async function ensureLedgerSheet(wb) {
    var names = await wb.sheetNames();
    if (names.indexOf(MIREN.LEDGER_SHEET) >= 0) return false;
    await wb.addSheet(MIREN.LEDGER_SHEET);
    var ops = [
      { type: 'values', sheet: MIREN.LEDGER_SHEET, addr: 'A1:U1', values: [C.LEDGER_HEADERS] },
      { type: 'format', sheet: MIREN.LEDGER_SHEET, addr: 'A1:U1', props: { bold: true, fill: '#E8EEF5' } },
      { type: 'freeze', sheet: MIREN.LEDGER_SHEET, rows: 1 }
    ];
    await wb.write(ops);
    return true;
  }

  async function readLedger(wb) {
    var vals = await wb.readValues(MIREN.LEDGER_SHEET);
    if (!vals || vals.length < 2) return [];
    var out = [];
    for (var i = 1; i < vals.length; i++) {
      var r = vals[i] || [];
      var num = r[2], date = r[3], client = r[5];
      if (!cellText(num) && !cellText(date) && !cellText(client)) continue; // number, date, client all empty
      var o = C.ledgerRowToObject(r);
      o._rowIndex = i + 1; // 1-based sheet row
      out.push(o);
    }
    return out;
  }

  async function appendLedgerRecord(wb, rec) {
    var vals = await wb.readValues(MIREN.LEDGER_SHEET);
    var lastRow = vals ? vals.length : 1;
    if (lastRow < 1) lastRow = 1;
    var rowNum = lastRow + 1;
    var row = C.LEDGER_HEADERS.map(function (h) { return rec[h] === undefined ? '' : rec[h]; });
    await wb.write([{ type: 'values', sheet: MIREN.LEDGER_SHEET, addr: 'A' + rowNum + ':U' + rowNum, values: [row] }]);
    return rowNum;
  }

  /* ------------------------------------------------------------------ */
  /* Invoice / quote sheet builder                                       */
  /* ------------------------------------------------------------------ */

  async function buildInvoiceSheet(wb, doc) {
    var names = await wb.sheetNames();
    var sheetName = C.uniqueSheetName(names, doc.number);
    await wb.addSheet(sheetName);

    var L = C.invoiceLabels(doc.locale);
    var isMinimal = doc.template === 'minimal';
    var tint = isMinimal ? '#111827' : (doc.template === 'modern' ? doc.brandColor : '#1F3A5F');
    var muted = '#64748B';
    var lineColor = '#CBD5E1';
    var s = doc.settings;
    var moneyFmt = C.currencyFormat(doc.currency);
    var S = sheetName;
    var ops = [];
    function add(o) { o.sheet = S; ops.push(o); }

    // Column widths (points) — fits one A4 portrait page.
    [['A', 168], ['B', 36], ['C', 78], ['D', 40], ['E', 82], ['F', 12]].forEach(function (p) {
      add({ type: 'colWidth', col: p[0], width: p[1] });
    });

    // Row 1 — business name + document title
    add({ type: 'rowHeight', row: 1, height: 30 });
    add({ type: 'values', addr: 'A1', values: [[(s.logo_text ? s.logo_text + '  ' : '') + (s.biz_name || (doc.locale === 'ko' ? '내 사업장' : 'Your Studio'))]] });
    add({ type: 'merge', addr: 'A1:C1' });
    add({ type: 'format', addr: 'A1:C1', props: { bold: true, size: 15, color: isMinimal ? '#111827' : tint, vAlign: 'center' } });
    add({ type: 'values', addr: 'D1', values: [[L[doc.type]]] });
    add({ type: 'merge', addr: 'D1:E1' });
    add({ type: 'format', addr: 'D1:E1', props: { bold: true, size: 20, hAlign: 'right', vAlign: 'center', color: isMinimal ? '#111827' : tint } });

    // Rows 2–4 — business details (left) and document meta (right)
    var bizLine1 = s.biz_address || '';
    var bizLine2 = [s.biz_reg_no, s.biz_phone].filter(String).join('  \u00B7  ');
    var bizLine3 = s.biz_email || '';
    add({ type: 'values', addr: 'A2', values: [[bizLine1]] });
    add({ type: 'merge', addr: 'A2:C2' });
    add({ type: 'format', addr: 'A2:C2', props: { size: 9, color: muted } });
    add({ type: 'values', addr: 'D2', values: [[L.no + '  ' + doc.number]] });
    add({ type: 'merge', addr: 'D2:E2' });
    add({ type: 'format', addr: 'D2:E2', props: { size: 10, bold: true, hAlign: 'right' } });

    add({ type: 'values', addr: 'A3', values: [[bizLine2]] });
    add({ type: 'merge', addr: 'A3:C3' });
    add({ type: 'format', addr: 'A3:C3', props: { size: 9, color: muted } });
    add({ type: 'values', addr: 'D3', values: [[L.issued + '  ' + doc.date]] });
    add({ type: 'merge', addr: 'D3:E3' });
    add({ type: 'format', addr: 'D3:E3', props: { size: 10, hAlign: 'right', color: muted } });

    add({ type: 'values', addr: 'A4', values: [[bizLine3]] });
    add({ type: 'merge', addr: 'A4:C4' });
    add({ type: 'format', addr: 'A4:C4', props: { size: 9, color: muted } });
    add({ type: 'values', addr: 'D4', values: [[L.dueDate + '  ' + doc.dueDate]] });
    add({ type: 'merge', addr: 'D4:E4' });
    add({ type: 'format', addr: 'D4:E4', props: { size: 10, hAlign: 'right', color: muted } });

    add({ type: 'rowHeight', row: 5, height: 12 });

    // Rows 6–8 — client block
    add({ type: 'values', addr: 'A6', values: [[L.billTo]] });
    add({ type: 'merge', addr: 'A6:B6' });
    add({ type: 'format', addr: 'A6:B6', props: { size: 9, bold: true, color: muted } });
    add({ type: 'values', addr: 'D6', values: [[L.currency + '  ' + doc.currency]] });
    add({ type: 'merge', addr: 'D6:E6' });
    add({ type: 'format', addr: 'D6:E6', props: { size: 9, hAlign: 'right', color: muted } });
    add({ type: 'values', addr: 'A7', values: [[doc.client]] });
    add({ type: 'merge', addr: 'A7:C7' });
    add({ type: 'format', addr: 'A7:C7', props: { size: 12, bold: true } });
    add({ type: 'values', addr: 'A8', values: [[doc.clientEmail]] });
    add({ type: 'merge', addr: 'A8:C8' });
    add({ type: 'format', addr: 'A8:C8', props: { size: 9, color: muted } });

    add({ type: 'rowHeight', row: 9, height: 12 });

    // Row 10 — line item header
    var headRow = 10;
    add({ type: 'rowHeight', row: headRow, height: 26 });
    add({ type: 'values', addr: 'A' + headRow + ':E' + headRow, values: [[L.description, L.qty, L.unit, L.taxCol, L.amount]] });
    add({
      type: 'format', addr: 'A' + headRow + ':E' + headRow,
      props: isMinimal
        ? { bold: true, size: 9.5, vAlign: 'center', color: '#111827', fill: '#F3F4F6' }
        : { bold: true, size: 9.5, vAlign: 'center', color: '#FFFFFF', fill: tint }
    });
    add({ type: 'format', addr: 'B' + headRow + ':D' + headRow, props: { hAlign: 'center' } });
    add({ type: 'format', addr: 'E' + headRow, props: { hAlign: 'right' } });

    // Item rows
    var firstItem = headRow + 1;
    var n = doc.items.length;
    doc.items.forEach(function (it, i) {
      var r = firstItem + i;
      add({ type: 'rowHeight', row: r, height: 22 });
      add({ type: 'values', addr: 'A' + r, values: [[it.desc]] });
      add({ type: 'format', addr: 'A' + r, props: { size: 10, wrap: true } });
      add({ type: 'values', addr: 'B' + r, values: [[it.qty]] });
      add({ type: 'format', addr: 'B' + r, props: { size: 10, hAlign: 'center' } });
      add({ type: 'values', addr: 'C' + r, values: [[it.unit]] });
      add({ type: 'format', addr: 'C' + r, props: { size: 10, hAlign: 'right', numFmt: moneyFmt } });
      add({ type: 'values', addr: 'D' + r, values: [[doc.taxRate / 100]] });
      add({ type: 'format', addr: 'D' + r, props: { size: 10, hAlign: 'center', numFmt: '0%' } });
      add({ type: 'formulas', addr: 'E' + r, formulas: [['=ROUND(B' + r + '*C' + r + ',2)']] });
      add({ type: 'format', addr: 'E' + r, props: { size: 10, hAlign: 'right', numFmt: moneyFmt } });
    });
    var lastItem = firstItem + n - 1;

    // Light row separators for the table body
    for (var br = headRow; br <= lastItem; br++) {
      add({ type: 'border', addr: 'A' + br + ':E' + br, edge: 'Bottom', style: 'Continuous', color: lineColor });
    }

    // Totals block
    var r = lastItem + 1;
    add({ type: 'rowHeight', row: r, height: 8 });
    var subRow = r + 1;

    add({ type: 'values', addr: 'D' + subRow, values: [[L.subtotal]] });
    add({ type: 'format', addr: 'D' + subRow, props: { size: 10, hAlign: 'right' } });
    add({ type: 'formulas', addr: 'E' + subRow, formulas: [['=ROUND(SUM(E' + firstItem + ':E' + lastItem + '),2)']] });
    add({ type: 'format', addr: 'E' + subRow, props: { size: 10, hAlign: 'right', numFmt: moneyFmt } });

    var discRow = 0, taxRow, totalRow;
    if (doc.discountPct > 0) {
      discRow = subRow + 1;
      add({ type: 'values', addr: 'D' + discRow, values: [[L.discount + ' ' + doc.discountPct + '%']] });
      add({ type: 'format', addr: 'D' + discRow, props: { size: 10, hAlign: 'right' } });
      add({ type: 'formulas', addr: 'E' + discRow, formulas: [['=-ROUND(E' + subRow + '*' + (doc.discountPct / 100) + ',2)']] });
      add({ type: 'format', addr: 'E' + discRow, props: { size: 10, hAlign: 'right', numFmt: moneyFmt } });
    }
    taxRow = (discRow || subRow) + 1;
    var baseExpr = discRow ? '(E' + subRow + '+E' + discRow + ')' : 'E' + subRow;
    add({ type: 'values', addr: 'D' + taxRow, values: [[L.tax + ' ' + doc.taxRate + '%']] });
    add({ type: 'format', addr: 'D' + taxRow, props: { size: 10, hAlign: 'right' } });
    add({ type: 'formulas', addr: 'E' + taxRow, formulas: [['=ROUND(' + baseExpr + '*' + (doc.taxRate / 100) + ',2)']] });
    add({ type: 'format', addr: 'E' + taxRow, props: { size: 10, hAlign: 'right', numFmt: moneyFmt } });

    totalRow = taxRow + 1;
    add({ type: 'rowHeight', row: totalRow, height: 28 });
    var totalExpr = discRow ? 'E' + subRow + '+E' + discRow + '+E' + taxRow : 'E' + subRow + '+E' + taxRow;
    add({ type: 'values', addr: 'D' + totalRow, values: [[L.total]] });
    add({ type: 'formulas', addr: 'E' + totalRow, formulas: [['=' + totalExpr]] });
    add({ type: 'format', addr: 'D' + totalRow + ':E' + totalRow, props: { size: 13, bold: true, hAlign: 'right' } });
    add({ type: 'format', addr: 'E' + totalRow, props: { numFmt: moneyFmt } });
    if (isMinimal) {
      add({ type: 'format', addr: 'D' + totalRow + ':E' + totalRow, props: { color: '#111827' } });
      add({ type: 'border', addr: 'D' + totalRow + ':E' + totalRow, edge: 'Top', style: 'Continuous', color: '#111827' });
      add({ type: 'border', addr: 'D' + totalRow + ':E' + totalRow, edge: 'Bottom', style: 'Double', color: '#111827' });
    } else {
      add({ type: 'format', addr: 'D' + totalRow + ':E' + totalRow, props: { color: '#FFFFFF', fill: tint } });
    }

    var cursor = totalRow + 2;

    // Notes
    if (doc.notes) {
      add({ type: 'values', addr: 'A' + cursor, values: [[L.notes]] });
      add({ type: 'merge', addr: 'A' + cursor + ':E' + cursor });
      add({ type: 'format', addr: 'A' + cursor + ':E' + cursor, props: { size: 9, bold: true, color: muted } });
      cursor += 1;
      add({ type: 'values', addr: 'A' + cursor, values: [[doc.notes]] });
      add({ type: 'merge', addr: 'A' + cursor + ':E' + cursor });
      add({ type: 'format', addr: 'A' + cursor + ':E' + cursor, props: { size: 10, wrap: true, vAlign: 'top' } });
      add({ type: 'rowHeight', row: cursor, height: Math.min(90, 18 + Math.ceil(doc.notes.length / 60) * 16) });
      cursor += 2;
    }

    // Payment details
    if (s.bank_info) {
      add({ type: 'values', addr: 'A' + cursor, values: [[L.payment]] });
      add({ type: 'merge', addr: 'A' + cursor + ':E' + cursor });
      add({ type: 'format', addr: 'A' + cursor + ':E' + cursor, props: { size: 9, bold: true, color: muted } });
      cursor += 1;
      add({ type: 'values', addr: 'A' + cursor, values: [[s.bank_info]] });
      add({ type: 'merge', addr: 'A' + cursor + ':E' + cursor });
      add({ type: 'format', addr: 'A' + cursor + ':E' + cursor, props: { size: 10, wrap: true } });
      cursor += 2;
    }

    // Footer
    add({ type: 'values', addr: 'A' + cursor, values: [[L.footer]] });
    add({ type: 'merge', addr: 'A' + cursor + ':E' + cursor });
    add({ type: 'format', addr: 'A' + cursor + ':E' + cursor, props: { size: 8, color: '#94A3B8', hAlign: 'left' } });

    // White background across the used area so it prints cleanly, then re-apply highlights.
    add({ type: 'format', addr: 'A1:E' + cursor, props: { fill: '#FFFFFF' } });
    if (isMinimal) {
      add({ type: 'format', addr: 'A' + headRow + ':E' + headRow, props: { fill: '#F3F4F6', color: '#111827' } });
      add({ type: 'format', addr: 'D' + totalRow + ':E' + totalRow, props: { color: '#111827' } });
    } else {
      add({ type: 'format', addr: 'A' + headRow + ':E' + headRow, props: { fill: tint, color: '#FFFFFF' } });
      add({ type: 'format', addr: 'D' + totalRow + ':E' + totalRow, props: { fill: tint, color: '#FFFFFF' } });
    }

    add({ type: 'hideGridlines' });
    add({ type: 'tabColor', color: isMinimal ? '#9CA3AF' : tint });
    add({ type: 'activate' });

    await wb.write(ops);
    return sheetName;
  }

  /* ------------------------------------------------------------------ */
  /* Public API                                                          */
  /* ------------------------------------------------------------------ */

  async function getBootstrap(wb) {
    try {
      var names = await wb.sheetNames();
      var hasSettings = names.indexOf(MIREN.SETTINGS_SHEET) >= 0;
      var hasLedger = names.indexOf(MIREN.LEDGER_SHEET) >= 0;
      var settings = hasSettings ? await readSettings(wb) : C.defaultsObject();
      var rows = hasLedger ? await readLedger(wb) : [];
      var today = C.todayStr();
      var lic = C.licenseState(settings.pro_key);
      var dash = C.computeDashboard(rows, settings, today);
      return {
        ok: true,
        version: MIREN.VERSION,
        today: today,
        setup: { hasSettings: hasSettings, hasLedger: hasLedger, sheetCount: names.length },
        settings: C.publicSettings(settings),
        license: lic,
        dashboard: dash,
        records: C.recentRecords(rows, 12),
        currencies: MIREN.CURRENCIES,
        templates: MIREN.TEMPLATES,
        freeMaxItems: MIREN.FREE_MAX_ITEMS,
        proMaxItems: MIREN.PRO_MAX_ITEMS
      };
    } catch (e) {
      return { ok: false, error: C.errObj(e) };
    }
  }

  async function setupWorkspace(wb, opts) {
    try {
      opts = opts || {};
      var names = await wb.sheetNames();
      var hasSettings = names.indexOf(MIREN.SETTINGS_SHEET) >= 0;
      var settings = await readSettings(wb);
      if (!hasSettings && opts.locale) settings.locale = opts.locale === 'en' ? 'en' : 'ko';
      await ensureSettingsSheet(wb, settings);
      await ensureLedgerSheet(wb);
      if (opts.sample) {
        var vals = await wb.readValues(MIREN.LEDGER_SHEET);
        var lastRow = vals ? vals.length : 1;
        if (lastRow < 2) await appendSampleData(wb, settings);
      }
      return await getBootstrap(wb);
    } catch (e) {
      return { ok: false, error: C.errObj(e) };
    }
  }

  async function saveSettings(wb, patch) {
    try {
      patch = patch || {};
      var current = await readSettings(wb);
      var lic = C.licenseState(current.pro_key);
      var next = C.defaultsObject();
      Object.keys(current).forEach(function (k) { next[k] = current[k]; });

      C.SETTING_KEYS.forEach(function (k) {
        if (Object.prototype.hasOwnProperty.call(patch, k)) {
          next[k] = C.cleanSettingValue(k, patch[k]);
        }
      });

      // Pro-only options fall back silently for free users.
      if (!lic.pro) {
        if (MIREN.TEMPLATES.indexOf(next.template) < 0 || next.template !== 'classic') next.template = 'classic';
      }
      if (MIREN.CURRENCIES.indexOf(next.currency) < 0) next.currency = 'KRW';
      if (next.locale !== 'en') next.locale = 'ko';

      await writeSettings(wb, next);
      return await getBootstrap(wb);
    } catch (e) {
      return { ok: false, error: C.errObj(e) };
    }
  }

  async function createDocument(wb, payload) {
    try {
      payload = payload || {};
      var settings = await readSettings(wb);
      var lic = C.licenseState(settings.pro_key);
      var type = payload.type === 'quote' ? 'quote' : 'invoice';

      var currency = String(payload.currency || settings.currency || 'KRW').toUpperCase();
      if (MIREN.CURRENCIES.indexOf(currency) < 0) currency = settings.currency || 'KRW';

      var today = C.todayStr();
      var date = C.parseIsoDate(payload.date) || today;
      var dueDate = C.parseIsoDate(payload.dueDate) || C.addDays(date, 14);
      var client = String(payload.client || '').trim().slice(0, 120);
      var clientEmail = String(payload.clientEmail || '').trim().slice(0, 160);
      if (!client) throw C.mirenErr('NO_CLIENT', 'Client name is required.');

      var maxItems = lic.pro ? MIREN.PRO_MAX_ITEMS : MIREN.FREE_MAX_ITEMS;
      var items = C.normalizeItems(payload.items, maxItems);

      var discountPct = C.clamp(C.toNum(payload.discountPct, 0), 0, 100);
      var taxRate = C.clamp(C.toNum(payload.taxRate, C.toNum(settings.tax_rate, 10)), 0, 100);

      var template = String(payload.template || settings.template || 'classic');
      if (MIREN.TEMPLATES.indexOf(template) < 0) template = 'classic';
      if (!lic.pro) template = 'classic';
      var brandColor = String(payload.brandColor || settings.brand_color || '#1F3A5F');
      if (!/^#[0-9a-fA-F]{3,8}$/.test(brandColor)) brandColor = '#1F3A5F';
      if (!lic.pro) brandColor = '#1F3A5F';

      var notes = String(payload.notes || '').trim().slice(0, 1000);
      var locale = settings.locale === 'en' ? 'en' : 'ko';

      var totals = C.computeDocumentTotals(items, discountPct, taxRate);

      await ensureSettingsSheet(wb, settings);
      await ensureLedgerSheet(wb);

      var numInfo = C.nextDocumentNumber(settings, type, today);

      var doc = {
        type: type, number: numInfo.number, date: date, dueDate: dueDate,
        client: client, clientEmail: clientEmail, currency: currency,
        items: items, discountPct: discountPct, taxRate: taxRate, notes: notes,
        template: template, brandColor: brandColor, locale: locale,
        totals: totals, settings: settings
      };

      var sheetName = await buildInvoiceSheet(wb, doc);

      var rowIndex = await appendLedgerRecord(wb, {
        timestamp: C.nowStamp(), type: type, number: numInfo.number, date: date, due_date: dueDate,
        client: client, client_email: clientEmail, currency: currency,
        subtotal: totals.subtotal, discount: totals.discount, tax: totals.tax, total: totals.total,
        status: type === 'quote' ? 'Open' : 'Unpaid', paid_date: '', cost: totals.cost,
        sheet_name: sheetName, notes: notes, month: C.monthOf(date),
        items_json: JSON.stringify(items), discount_pct: discountPct, tax_rate: taxRate
      });

      settings[type === 'quote' ? 'qte_next' : 'inv_next'] = String(numInfo.seq + 1);
      await writeSettings(wb, settings);

      var boot = await getBootstrap(wb);
      boot.created = {
        type: type, number: numInfo.number, sheetName: sheetName, rowIndex: rowIndex,
        subtotal: totals.subtotal, discount: totals.discount, tax: totals.tax, total: totals.total,
        currency: currency, client: client
      };
      return boot;
    } catch (e) {
      return { ok: false, error: C.errObj(e) };
    }
  }

  async function updateRecordStatus(wb, payload) {
    try {
      payload = payload || {};
      var vals = await wb.readValues(MIREN.LEDGER_SHEET);
      if (!vals) throw C.mirenErr('NO_LEDGER', 'Miren Ledger sheet was not found. Run setup first.');
      var rowNum = 0;
      for (var i = 1; i < vals.length; i++) {
        var n = vals[i] && vals[i][2] !== undefined ? cellText(vals[i][2]).trim() : '';
        if (n === String(payload.number).trim()) { rowNum = i + 1; break; }
      }
      if (!rowNum) throw C.mirenErr('NOT_FOUND', 'Record ' + payload.number + ' was not found.');
      var type = cellText((vals[rowNum - 1] || [])[1]).toLowerCase();
      var allowed = type === 'quote' ? C.QUOTE_STATUSES : C.INVOICE_STATUSES;
      if (allowed.indexOf(payload.status) < 0) throw C.mirenErr('BAD_STATUS', 'Unknown status: ' + payload.status);
      var ops = [{ type: 'values', sheet: MIREN.LEDGER_SHEET, addr: 'M' + rowNum, values: [[payload.status]] }];
      if (type !== 'quote') {
        var paid = payload.status === 'Paid' ? C.todayStr() : '';
        ops.push({ type: 'values', sheet: MIREN.LEDGER_SHEET, addr: 'N' + rowNum, values: [[paid]] });
      }
      await wb.write(ops);
      return await getBootstrap(wb);
    } catch (e) {
      return { ok: false, error: C.errObj(e) };
    }
  }

  async function activateSheet(wb, name) {
    try {
      var names = await wb.sheetNames();
      var target = String(name || '');
      if (names.indexOf(target) < 0) throw C.mirenErr('NOT_FOUND', 'Sheet not found: ' + target);
      await wb.activateSheet(target);
      return { ok: true, sheetName: target };
    } catch (e) {
      return { ok: false, error: C.errObj(e) };
    }
  }

  async function convertQuote(wb, number) {
    try {
      var settings = await readSettings(wb);
      var lic = C.licenseState(settings.pro_key);
      if (!lic.pro) throw C.mirenErr('NEED_PRO', 'Converting a quote to an invoice is a Miren Pro feature.');
      var vals = await wb.readValues(MIREN.LEDGER_SHEET);
      if (!vals) throw C.mirenErr('NO_LEDGER', 'Miren Ledger sheet was not found.');
      var rowNum = 0;
      for (var i = 1; i < vals.length; i++) {
        var n = vals[i] && vals[i][2] !== undefined ? cellText(vals[i][2]).trim() : '';
        if (n === String(number).trim()) { rowNum = i + 1; break; }
      }
      if (!rowNum) throw C.mirenErr('NOT_FOUND', 'Quote ' + number + ' was not found.');
      var rec = C.ledgerRowToObject(vals[rowNum - 1] || []);
      if (rec.type !== 'quote') throw C.mirenErr('NOT_QUOTE', number + ' is not a quote.');
      if (rec.status === 'Invoiced') throw C.mirenErr('ALREADY', number + ' was already converted to an invoice.');
      var items = [];
      try { items = JSON.parse(rec.items_json || '[]'); } catch (e) { items = []; }
      if (!items.length) throw C.mirenErr('NO_ITEMS', 'This quote has no stored line items.');
      var today = C.todayStr();
      var out = await createDocument(wb, {
        type: 'invoice',
        client: rec.client,
        clientEmail: rec.client_email,
        date: today,
        dueDate: C.addDays(today, 14),
        currency: rec.currency,
        discountPct: rec.discount_pct,
        taxRate: rec.tax_rate,
        notes: rec.notes,
        items: items,
        template: settings.template,
        brandColor: settings.brand_color
      });
      if (!out || out.ok === false) return out;
      await wb.write([{ type: 'values', sheet: MIREN.LEDGER_SHEET, addr: 'M' + rowNum, values: [['Invoiced']] }]);
      return await getBootstrap(wb).then(function (boot2) {
        boot2.created = out.created;
        return boot2;
      });
    } catch (e) {
      return { ok: false, error: C.errObj(e) };
    }
  }

  async function buildSummary(wb) {
    try {
      var settings = await readSettings(wb);
      var ledgerVals = await wb.readValues(MIREN.LEDGER_SHEET);
      if (!ledgerVals) throw C.mirenErr('NO_LEDGER', 'Miren Ledger sheet was not found. Run setup first.');
      var rows = await readLedger(wb);
      var today = C.todayStr();
      var dash = C.computeDashboard(rows, settings, today);

      var names = await wb.sheetNames();
      var exists = names.indexOf(MIREN.SUMMARY_SHEET) >= 0;
      if (!exists) await wb.addSheet(MIREN.SUMMARY_SHEET);

      var S = MIREN.SUMMARY_SHEET;
      var ops = [];
      function add(o) { o.sheet = S; ops.push(o); }
      if (exists) add({ type: 'clear' });

      var base = dash.baseCurrency;
      var fmt = C.currencyFormat(base);
      var en = settings.locale === 'en';
      var r = 1;

      add({ type: 'values', addr: 'A1', values: [['Miren FinOps \u2014 Monthly Summary (' + base + ')']] });
      add({ type: 'merge', addr: 'A1:F1' });
      add({ type: 'format', addr: 'A1:F1', props: { size: 15, bold: true, color: '#1F3A5F' } });
      r += 1;
      add({
        type: 'values', addr: 'A2', values: [[
          (en ? 'Snapshot generated ' : '스냅샷 생성 ') + today + ' \u00B7 ' +
          (en ? 'Re-run "Build monthly summary" in the sidebar to refresh.' : '사이드바에서 "월별 요약 시트 만들기"를 다시 실행하면 갱신됩니다.')
        ]]
      });
      add({ type: 'merge', addr: 'A2:F2' });
      add({ type: 'format', addr: 'A2:F2', props: { size: 9, color: '#64748B' } });
      r += 2;

      var head = en
        ? ['Month', 'Invoices', 'Billed', 'Collected', 'Outstanding', 'Collected %']
        : ['월', '청구 건수', '청구액', '입금액', '미수금', '회수율'];
      add({ type: 'values', addr: 'A' + r + ':F' + r, values: [head] });
      add({ type: 'format', addr: 'A' + r + ':F' + r, props: { bold: true, fill: '#E8EEF5' } });
      var headRow = r;

      var trend = dash.trend.slice(-12);
      var firstData = r + 1;
      var monthCounts = {};
      rows.forEach(function (x) {
        if (x.type !== 'invoice' || x.status === 'Void') return;
        var k = x.month || C.monthOf(x.date);
        monthCounts[k] = (monthCounts[k] || 0) + 1;
      });
      trend.forEach(function (m, i) {
        var rr = firstData + i;
        add({
          type: 'values', addr: 'A' + rr + ':F' + rr,
          values: [[m.key, monthCounts[m.key] || 0, m.billed, m.collected, C.round2(m.billed - m.collected), m.billed > 0 ? m.collected / m.billed : 0]]
        });
        add({ type: 'format', addr: 'C' + rr + ':E' + rr, props: { numFmt: fmt } });
        add({ type: 'format', addr: 'F' + rr, props: { numFmt: '0%' } });
      });
      var lastData = firstData + trend.length - 1;
      r = lastData + 1;
      var t = dash.totals;
      add({
        type: 'values', addr: 'A' + r + ':F' + r,
        values: [['TOTAL', t.invoiceCount, t.billed, t.collected, t.outstanding, t.billed > 0 ? t.collected / t.billed : 0]]
      });
      add({ type: 'format', addr: 'A' + r + ':F' + r, props: { bold: true, fill: '#F1F5F9' } });
      add({ type: 'format', addr: 'C' + r + ':E' + r, props: { numFmt: fmt } });
      add({ type: 'format', addr: 'F' + r, props: { numFmt: '0%' } });
      r += 2;

      // Aging & margin snapshot
      add({ type: 'values', addr: 'A' + r, values: [[en ? 'Aging (unpaid)' : '미수 에이징']] });
      add({ type: 'format', addr: 'A' + r, props: { bold: true } });
      r += 1;
      var agingLabels = en
        ? ['Not due', '1\u201330 days', '31\u201360 days', '61\u201390 days', '90+ days']
        : ['미도래', '1\u201330일', '31\u201360일', '61\u201390일', '90일+'];
      dash.aging.forEach(function (a, i) {
        add({ type: 'values', addr: 'A' + (r + i), values: [[agingLabels[i]]] });
        add({ type: 'values', addr: 'B' + (r + i), values: [[a.value]] });
        add({ type: 'format', addr: 'B' + (r + i), props: { numFmt: fmt } });
      });
      r += dash.aging.length + 1;
      add({ type: 'values', addr: 'A' + r, values: [[en ? 'Gross margin (costed invoices)' : '원가 반영 매출총이익']] });
      add({ type: 'format', addr: 'A' + r, props: { bold: true } });
      r += 1;
      add({ type: 'values', addr: 'A' + r, values: [[en ? 'Net revenue' : '순매출']] });
      add({ type: 'values', addr: 'B' + r, values: [[t.netRevenue]] });
      add({ type: 'format', addr: 'B' + r, props: { numFmt: fmt } });
      add({ type: 'values', addr: 'A' + (r + 1), values: [[en ? 'Cost' : '원가']] });
      add({ type: 'values', addr: 'B' + (r + 1), values: [[t.cost]] });
      add({ type: 'format', addr: 'B' + (r + 1), props: { numFmt: fmt } });
      add({ type: 'values', addr: 'A' + (r + 2), values: [[en ? 'Gross margin %' : '마진율']] });
      add({ type: 'values', addr: 'B' + (r + 2), values: [[t.marginPct / 100]] });
      add({ type: 'format', addr: 'B' + (r + 2), props: { numFmt: '0.0%' } });

      add({ type: 'colWidth', col: 'A', width: 90 });
      add({ type: 'colWidth', col: 'B', width: 82 });
      add({ type: 'colWidth', col: 'C', width: 96 });
      add({ type: 'colWidth', col: 'D', width: 96 });
      add({ type: 'colWidth', col: 'E', width: 96 });
      add({ type: 'colWidth', col: 'F', width: 70 });
      add({ type: 'freeze', rows: headRow });
      add({ type: 'activate' });

      await wb.write(ops);

      var boot = await getBootstrap(wb);
      boot.summarySheet = MIREN.SUMMARY_SHEET;
      return boot;
    } catch (e) {
      return { ok: false, error: C.errObj(e) };
    }
  }

  async function logCalc(wb, payload) {
    try {
      payload = payload || {};
      var vals = await wb.readValues(MIREN.CALC_SHEET);
      if (!vals) {
        await wb.addSheet(MIREN.CALC_SHEET);
        await wb.write([
          { type: 'values', sheet: MIREN.CALC_SHEET, addr: 'A1:K1', values: [C.CALC_HEADERS] },
          { type: 'format', sheet: MIREN.CALC_SHEET, addr: 'A1:K1', props: { bold: true, fill: '#E8EEF5' } },
          { type: 'colWidth', sheet: MIREN.CALC_SHEET, col: 'A', width: 110 },
          { type: 'colWidth', sheet: MIREN.CALC_SHEET, col: 'B', width: 150 },
          { type: 'freeze', sheet: MIREN.CALC_SHEET, rows: 1 }
        ]);
        vals = [C.CALC_HEADERS];
      }
      var rowNum = vals.length + 1;
      var row = [
        C.nowStamp(),
        String(payload.label || '').trim().slice(0, 120),
        C.toNum(payload.revenue, 0),
        C.toNum(payload.cost, 0),
        payload.vatIncluded ? 'yes' : 'no',
        C.toNum(payload.vatRate, 10),
        payload.withholding ? 'yes' : 'no',
        C.toNum(payload.hours, 0),
        C.round2(C.toNum(payload.net, 0)),
        C.round2(C.toNum(payload.marginPct, 0)),
        C.round2(C.toNum(payload.hourlyRate, 0))
      ];
      await wb.write([{ type: 'values', sheet: MIREN.CALC_SHEET, addr: 'A' + rowNum + ':K' + rowNum, values: [row] }]);
      var boot = await getBootstrap(wb);
      boot.calcRow = rowNum;
      return boot;
    } catch (e) {
      return { ok: false, error: C.errObj(e) };
    }
  }

  async function verifyLicense(wb, key) {
    try {
      var normalized = C.normalizeKey(key);
      if (!C.isValidKey(normalized)) {
        return { ok: false, error: { code: 'INVALID_KEY', message: 'Invalid license key.' } };
      }
      var settings = await readSettings(wb);
      settings.pro_key = C.formatKey(normalized);
      await writeSettings(wb, settings);
      return await getBootstrap(wb);
    } catch (e) {
      return { ok: false, error: C.errObj(e) };
    }
  }

  async function clearLicense(wb) {
    try {
      await writeSetting(wb, 'pro_key', '');
      return await getBootstrap(wb);
    } catch (e) {
      return { ok: false, error: C.errObj(e) };
    }
  }

  /* ------------------------------------------------------------------ */
  /* Sample data                                                         */
  /* ------------------------------------------------------------------ */

  async function appendSampleData(wb, settings) {
    var today = C.todayStr();
    var samples = [
      { off: -118, client: 'Hanbit Labs', email: 'ap@hanbitlabs.co.kr', cur: settings.currency, items: [['Brand identity design', 1, 1800000, 0], ['Design system guide', 1, 700000, 0]], tax: 10, disc: 0, status: 'Paid', paidOff: -104, cost: 620000 },
      { off: -92, client: 'Seoul Coffee Roasters', email: 'team@seoulroasters.kr', cur: settings.currency, items: [['Packaging design', 3, 380000, 0], ['Print supervision', 2, 150000, 0]], tax: 10, disc: 5, status: 'Paid', paidOff: -83, cost: 310000 },
      { off: -64, client: 'Acme Studio LLC', email: 'billing@acmestudio.com', cur: 'USD', items: [['Landing page design', 1, 1200, 0], ['Icon set', 1, 300, 0]], tax: 0, disc: 0, status: 'Paid', paidOff: -56, cost: 240 },
      { off: -38, client: 'Namsan Wellness', email: 'admin@namsanwellness.kr', cur: settings.currency, items: [['Monthly retainer \u2014 Nov', 1, 2200000, 0]], tax: 10, disc: 0, status: 'Unpaid', paidOff: 0, cost: 450000 },
      { off: -17, client: 'Kraft & Co.', email: 'kj@kraftandco.kr', cur: settings.currency, items: [['Product brochure', 1, 860000, 0], ['Photo retouching', 12, 45000, 0]], tax: 10, disc: 0, status: 'Unpaid', paidOff: 0, cost: 210000 },
      { off: -6, client: 'Blue Harbor Tech', email: 'finance@blueharbor.io', cur: settings.currency, items: [['UX audit', 1, 1500000, 0], ['Prototype build', 4, 350000, 0]], tax: 10, disc: 10, status: 'Unpaid', paidOff: 0, cost: 480000 }
    ];
    var vals = await wb.readValues(MIREN.LEDGER_SHEET);
    var nextRow = (vals ? vals.length : 1) + 1;
    var ops = [];
    samples.forEach(function (s, si) {
      var date = C.addDays(today, s.off);
      var due = C.addDays(date, 14);
      var items = s.items.map(function (it) { return { desc: it[0], qty: it[1], unit: it[2], cost: it[3] }; });
      var calc = C.computeDocumentTotals(items, s.disc, s.tax);
      var rec = {
        timestamp: date + ' 09:00', type: 'invoice', number: 'SAMPLE-' + C.pad2(si + 1),
        date: date, due_date: due, client: s.client, client_email: s.email, currency: s.cur,
        subtotal: calc.subtotal, discount: calc.discount, tax: calc.tax, total: calc.total,
        status: s.status, paid_date: s.status === 'Paid' ? C.addDays(today, s.paidOff) : '',
        cost: s.cost, sheet_name: '', notes: 'Sample data', month: C.monthOf(date),
        items_json: JSON.stringify(items), discount_pct: s.disc, tax_rate: s.tax
      };
      var row = C.LEDGER_HEADERS.map(function (h) { return rec[h] === undefined ? '' : rec[h]; });
      var rowNum = nextRow + si;
      ops.push({ type: 'values', sheet: MIREN.LEDGER_SHEET, addr: 'A' + rowNum + ':U' + rowNum, values: [row] });
    });
    await wb.write(ops);
  }

  /* ------------------------------------------------------------------ */
  /* API factory                                                         */
  /* ------------------------------------------------------------------ */

  function createApi(wb) {
    return {
      wb: wb,
      getBootstrap: function () { return getBootstrap(wb); },
      setupWorkspace: function (opts) { return setupWorkspace(wb, opts); },
      saveSettings: function (patch) { return saveSettings(wb, patch); },
      createDocument: function (payload) { return createDocument(wb, payload); },
      updateRecordStatus: function (payload) { return updateRecordStatus(wb, payload); },
      activateSheet: function (name) { return activateSheet(wb, name); },
      convertQuote: function (number) { return convertQuote(wb, number); },
      buildSummary: function () { return buildSummary(wb); },
      logCalc: function (payload) { return logCalc(wb, payload); },
      verifyLicense: function (key) { return verifyLicense(wb, key); },
      clearLicense: function () { return clearLicense(wb); }
    };
  }

  global.MirenServices = {
    createApi: createApi,
    colLetter: colLetter,
    readSettings: readSettings,
    ensureSettingsSheet: ensureSettingsSheet,
    writeSettings: writeSettings,
    ensureLedgerSheet: ensureLedgerSheet,
    readLedger: readLedger,
    appendLedgerRecord: appendLedgerRecord,
    buildInvoiceSheet: buildInvoiceSheet,
    getBootstrap: getBootstrap,
    setupWorkspace: setupWorkspace,
    saveSettings: saveSettings,
    createDocument: createDocument,
    updateRecordStatus: updateRecordStatus,
    activateSheet: activateSheet,
    convertQuote: convertQuote,
    buildSummary: buildSummary,
    logCalc: logCalc,
    verifyLicense: verifyLicense,
    clearLicense: clearLicense,
    appendSampleData: appendSampleData
  };
})(typeof window !== 'undefined' ? window : this);
