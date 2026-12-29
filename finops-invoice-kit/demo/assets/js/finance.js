/*!
 * Miren FinOps & Invoice Studio — finance.js
 * Money math, multi-currency conversion, tax & discount engine, aging and SaaS metrics.
 */
(function (global) {
  'use strict';

  var NS = (global.Miren = global.Miren || {});

  function round2(n) {
    var v = Number(n) || 0;
    return Math.round((v + Number.EPSILON) * 100) / 100;
  }

  function parseDate(str) {
    if (str instanceof Date) return new Date(str.getTime());
    if (!str) return new Date();
    var parts = String(str).slice(0, 10).split('-');
    if (parts.length !== 3) return new Date(str);
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0, 0);
  }

  function isoOf(d) {
    var dt = d instanceof Date ? d : parseDate(d);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return dt.getFullYear() + '-' + p(dt.getMonth() + 1) + '-' + p(dt.getDate());
  }

  function todayISO() { return isoOf(new Date()); }

  function addDays(dateStr, days) {
    var d = parseDate(dateStr);
    d.setDate(d.getDate() + Number(days || 0));
    return isoOf(d);
  }

  function daysBetween(fromStr, toStr) {
    var a = parseDate(fromStr), b = parseDate(toStr);
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function isZeroDecimal(currency) {
    return currency === 'JPY' || currency === 'KRW';
  }

  function fmtMoney(amount, currency, locale) {
    var cur = currency || 'USD';
    var dec = isZeroDecimal(cur) ? 0 : 2;
    try {
      return new Intl.NumberFormat(locale || 'en-US', {
        style: 'currency', currency: cur, minimumFractionDigits: dec, maximumFractionDigits: dec
      }).format(Number(amount) || 0);
    } catch (e) {
      var sym = (NS.Store && NS.Store.DEFAULT_CURRENCIES[cur] && NS.Store.DEFAULT_CURRENCIES[cur].symbol) || (cur + ' ');
      return sym + (Number(amount) || 0).toFixed(dec);
    }
  }

  function fmtNumber(n, digits) {
    var d = digits === undefined ? 2 : digits;
    try { return new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(n) || 0); }
    catch (e) { return (Number(n) || 0).toFixed(d); }
  }

  function fmtCompact(n) {
    var v = Number(n) || 0;
    var abs = Math.abs(v);
    if (abs >= 1000000) return (v / 1000000).toFixed(abs >= 10000000 ? 0 : 1) + 'M';
    if (abs >= 1000) return (v / 1000).toFixed(abs >= 10000 ? 0 : 1) + 'K';
    return String(Math.round(v));
  }

  function fmtDate(str, locale) {
    if (!str) return '—';
    try {
      return new Intl.DateTimeFormat(locale || 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }).format(parseDate(str));
    } catch (e) { return String(str).slice(0, 10); }
  }

  function escapeHtml(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function escapeMultiline(s) {
    return escapeHtml(s).replace(/\r?\n/g, '<br>');
  }

  /* ---- line & invoice totals ------------------------------------- */
  function computeTotals(inv) {
    var discountPct = Math.min(100, Math.max(0, Number(inv.discountPct) || 0));
    var subtotal = 0, discount = 0, taxable = 0, tax = 0;
    var lines = (inv.items || []).map(function (it) {
      var qty = Number(it.qty) || 0;
      var rate = Number(it.rate) || 0;
      var gross = qty * rate;
      var lineDiscount = gross * (discountPct / 100);
      var net = gross - lineDiscount;
      var taxRate = Number(it.taxRate) || 0;
      var lineTax = net * (taxRate / 100);
      subtotal += gross;
      discount += lineDiscount;
      taxable += net;
      tax += lineTax;
      return { id: it.id, gross: round2(gross), discount: round2(lineDiscount), net: round2(net), tax: round2(lineTax), total: round2(net + lineTax) };
    });
    subtotal = round2(subtotal);
    discount = round2(discount);
    taxable = round2(taxable);
    tax = round2(tax);
    return { subtotal: subtotal, discount: discount, taxable: taxable, tax: tax, total: round2(taxable + tax), discountPct: discountPct, lines: lines };
  }

  function rateOf(state, currency) {
    var c = state && state.settings && state.settings.currencies && state.settings.currencies[currency];
    var r = c && Number(c.rateToBase);
    return r && r > 0 ? r : 1;
  }

  function toBase(amount, currency, state) {
    return round2((Number(amount) || 0) * rateOf(state, currency));
  }

  function baseCurrency(state) {
    return (state && state.settings && state.settings.baseCurrency) || 'USD';
  }

  /* ---- status ---------------------------------------------------- */
  function effectiveStatus(inv, todayStr) {
    var today = todayStr || todayISO();
    if (inv.type === 'quote') {
      if (inv.status === 'sent' && inv.dueDate && inv.dueDate < today) return 'expired';
      return inv.status || 'draft';
    }
    if (inv.status === 'sent' && inv.dueDate && inv.dueDate < today) return 'overdue';
    return inv.status || 'draft';
  }

  function statusLabel(inv, todayStr) {
    var s = effectiveStatus(inv, todayStr);
    return { draft: 'Draft', sent: 'Sent', paid: 'Paid', overdue: 'Overdue', accepted: 'Accepted', declined: 'Declined', expired: 'Expired', void: 'Void' }[s] || s;
  }

  /* ---- metrics --------------------------------------------------- */
  function getClient(state, id) {
    for (var i = 0; i < state.clients.length; i++) if (state.clients[i].id === id) return state.clients[i];
    return null;
  }

  function monthKey(d) { return d.getFullYear() + '-' + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1); }

  function metrics(state) {
    var today = todayISO();
    var todayDate = parseDate(today);
    var base = baseCurrency(state);
    var invoices = state.invoices.filter(function (i) { return i.type === 'invoice'; });

    var mrr = 0, arr = 0, outstanding = 0, overdue = 0, collected12 = 0, pipeline = 0;
    var paidCount = 0, payDaysSum = 0;
    var statusCounts = { paid: 0, sent: 0, overdue: 0, draft: 0 };
    var aging = [
      { label: 'Current', value: 0 },
      { label: '1–30 d', value: 0 },
      { label: '31–60 d', value: 0 },
      { label: '61–90 d', value: 0 },
      { label: '90+ d', value: 0 }
    ];

    /* 12-month window ending this month */
    var months = [];
    for (var m = 11; m >= 0; m--) {
      var md = new Date(todayDate.getFullYear(), todayDate.getMonth() - m, 1);
      months.push({ key: monthKey(md), label: md.toLocaleString('en-US', { month: 'short' }), year: md.getFullYear(), billed: 0, collected: 0 });
    }
    var monthIndex = {};
    months.forEach(function (mm, i) { monthIndex[mm.key] = i; });

    var recurringLatest = {};

    invoices.forEach(function (inv) {
      var eff = effectiveStatus(inv, today);
      var totals = computeTotals(inv);
      var baseTotal = toBase(totals.total, inv.currency, state);
      var issue = parseDate(inv.issueDate);

      if (eff !== 'draft' && eff !== 'void') {
        var mi = monthIndex[monthKey(issue)];
        if (mi !== undefined) months[mi].billed += baseTotal;
      }
      if (eff === 'paid') {
        statusCounts.paid++;
        paidCount++;
        var payDate = inv.paidDate || inv.issueDate;
        var pidx = monthIndex[monthKey(parseDate(payDate))];
        if (pidx !== undefined) months[pidx].collected += baseTotal;
        var payAge = daysBetween(payDate, today);
        if (payAge >= 0 && payAge <= 365) collected12 += baseTotal;
        payDaysSum += Math.max(0, daysBetween(inv.issueDate, payDate));
      } else if (eff === 'sent') {
        statusCounts.sent++;
        outstanding += baseTotal;
        var late = Math.max(0, daysBetween(inv.dueDate, today));
        if (late > 0) { overdue += baseTotal; statusCounts.sent--; statusCounts.overdue++; }
        if (late === 0) aging[0].value += baseTotal;
        else if (late <= 30) aging[1].value += baseTotal;
        else if (late <= 60) aging[2].value += baseTotal;
        else if (late <= 90) aging[3].value += baseTotal;
        else aging[4].value += baseTotal;
      } else if (eff === 'overdue') {
        statusCounts.overdue++;
        outstanding += baseTotal;
        overdue += baseTotal;
        var late2 = Math.max(0, daysBetween(inv.dueDate, today));
        if (late2 <= 30) aging[1].value += baseTotal;
        else if (late2 <= 60) aging[2].value += baseTotal;
        else if (late2 <= 90) aging[3].value += baseTotal;
        else aging[4].value += baseTotal;
      } else if (eff === 'draft') {
        statusCounts.draft++;
      }

      /* Active recurring revenue: latest recurring invoice per client in last 90 days */
      if (inv.recurring && eff !== 'draft' && eff !== 'void' && daysBetween(inv.issueDate, today) <= 90 && daysBetween(inv.issueDate, today) >= 0) {
        var prev = recurringLatest[inv.clientId];
        if (!prev || inv.issueDate > prev.issueDate) recurringLatest[inv.clientId] = { issueDate: inv.issueDate, total: baseTotal, recurring: inv.recurring };
      }
    });

    Object.keys(recurringLatest).forEach(function (cid) {
      var r = recurringLatest[cid];
      var monthly = r.recurring === 'annual' ? r.total / 12 : r.recurring === 'quarterly' ? r.total / 3 : r.recurring === 'weekly' ? r.total * 4.333 : r.total;
      mrr += monthly;
    });
    mrr = round2(mrr);
    arr = round2(mrr * 12);

    /* Open quote pipeline */
    state.invoices.forEach(function (q) {
      if (q.type !== 'quote') return;
      var eff = effectiveStatus(q, today);
      if (eff === 'sent') pipeline += toBase(computeTotals(q).total, q.currency, state);
    });

    /* Top clients in window */
    var byClient = {};
    invoices.forEach(function (inv) {
      var eff = effectiveStatus(inv, today);
      if (eff === 'draft' || eff === 'void') return;
      var mi = monthIndex[monthKey(parseDate(inv.issueDate))];
      if (mi === undefined) return;
      var amt = toBase(computeTotals(inv).total, inv.currency, state);
      byClient[inv.clientId] = (byClient[inv.clientId] || 0) + amt;
    });
    var topClients = Object.keys(byClient).map(function (cid) {
      var c = getClient(state, cid);
      return { label: c ? c.name : 'Unknown client', value: round2(byClient[cid]) };
    }).sort(function (a, b) { return b.value - a.value; }).slice(0, 6);

    return {
      base: base,
      mrr: mrr,
      arr: arr,
      outstanding: round2(outstanding),
      overdue: round2(overdue),
      collected12: round2(collected12),
      pipeline: round2(pipeline),
      avgDaysToPay: paidCount ? Math.round(payDaysSum / paidCount) : 0,
      activeClients: state.clients.length,
      recurringCount: Object.keys(recurringLatest).length,
      months: months.map(function (mm) { return { label: mm.label, year: mm.year, billed: round2(mm.billed), collected: round2(mm.collected) }; }),
      statusCounts: statusCounts,
      aging: aging.map(function (a) { return { label: a.label, value: round2(a.value) }; }),
      topClients: topClients
    };
  }

  NS.finance = {
    round2: round2,
    parseDate: parseDate,
    isoOf: isoOf,
    todayISO: todayISO,
    addDays: addDays,
    daysBetween: daysBetween,
    isZeroDecimal: isZeroDecimal,
    fmtMoney: fmtMoney,
    fmtNumber: fmtNumber,
    fmtCompact: fmtCompact,
    fmtDate: fmtDate,
    escapeHtml: escapeHtml,
    escapeMultiline: escapeMultiline,
    computeTotals: computeTotals,
    rateOf: rateOf,
    toBase: toBase,
    baseCurrency: baseCurrency,
    effectiveStatus: effectiveStatus,
    statusLabel: statusLabel,
    getClient: getClient,
    metrics: metrics
  };
})(window);
