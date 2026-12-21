/*!
 * Miren FinOps & Invoice Studio — exporters.js
 * CSV builders and browser download helpers (no dependencies).
 */
(function (global) {
  'use strict';

  var NS = (global.Miren = global.Miren || {});
  var F = NS.finance;

  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCSV(rows) {
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 800);
  }

  function stamp() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  function invoicesCSV(state) {
    var today = F.todayISO();
    var base = F.baseCurrency(state);
    var rows = [[
      'Number', 'Type', 'Status', 'Client', 'Issue date', 'Due date', 'Paid date', 'Currency',
      'Subtotal', 'Discount', 'Tax', 'Total', 'Total (' + base + ')', 'Recurring', 'Line items'
    ]];
    state.invoices.slice().sort(function (a, b) { return a.issueDate < b.issueDate ? 1 : -1; }).forEach(function (inv) {
      var t = F.computeTotals(inv);
      var c = F.getClient(state, inv.clientId);
      rows.push([
        inv.number, inv.type, F.statusLabel(inv, today), c ? c.name : '', inv.issueDate, inv.dueDate,
        inv.paidDate || '', inv.currency,
        t.subtotal, t.discount, t.tax, t.total, F.toBase(t.total, inv.currency, state),
        inv.recurring || '', (inv.items || []).length
      ]);
    });
    return toCSV(rows);
  }

  function lineItemsCSV(state) {
    var rows = [['Invoice', 'Type', 'Client', 'Currency', 'Item #', 'Description', 'Qty', 'Rate', 'Tax %', 'Line total']];
    state.invoices.forEach(function (inv) {
      var t = F.computeTotals(inv);
      var c = F.getClient(state, inv.clientId);
      (inv.items || []).forEach(function (it, i) {
        var ln = t.lines[i] || { gross: 0, tax: 0 };
        rows.push([inv.number, inv.type, c ? c.name : '', inv.currency, i + 1, it.description, it.qty, it.rate, it.taxRate, F.round2(ln.gross + ln.tax)]);
      });
    });
    return toCSV(rows);
  }

  function clientsCSV(state) {
    var base = F.baseCurrency(state);
    var stats = {};
    state.invoices.forEach(function (inv) {
      if (inv.type !== 'invoice' || F.effectiveStatus(inv) === 'draft') return;
      stats[inv.clientId] = (stats[inv.clientId] || 0) + F.toBase(F.computeTotals(inv).total, inv.currency, state);
    });
    var rows = [['Client', 'Contact', 'Email', 'Address', 'Tax ID', 'Currency', 'Total billed (' + base + ')', 'Notes']];
    state.clients.forEach(function (c) {
      rows.push([c.name, c.contact || '', c.email || '', (c.address || '').replace(/\n/g, ', '), c.taxId || '', c.currency || '', F.round2(stats[c.id] || 0), c.notes || '']);
    });
    return toCSV(rows);
  }

  NS.exporters = {
    toCSV: toCSV,
    download: download,
    stamp: stamp,
    invoicesCSV: invoicesCSV,
    lineItemsCSV: lineItemsCSV,
    clientsCSV: clientsCSV
  };
})(window);
