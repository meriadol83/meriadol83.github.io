/*!
 * Miren FinOps & Invoice Studio — invoice.js
 * A4 invoice / quote sheet renderer. The same HTML is used for the live preview and for print/PDF.
 */
(function (global) {
  'use strict';

  var NS = (global.Miren = global.Miren || {});
  var F = NS.finance;

  function badgeClass(status) {
    return 'pstatus pstatus-' + status;
  }

  function renderSheet(inv, state, opts) {
    opts = opts || {};
    var s = state.settings;
    var comp = s.company;
    var client = F.getClient(state, inv.clientId) || {
      name: 'Client name', contact: '', email: '', address: '', taxId: '', currency: inv.currency
    };
    var totals = F.computeTotals(inv);
    var status = F.effectiveStatus(inv);
    var cur = inv.currency;
    var base = F.baseCurrency(state);
    var isQuote = inv.type === 'quote';
    var docTitle = isQuote ? 'QUOTE' : 'INVOICE';
    var dateLabel = isQuote ? 'Valid until' : 'Due date';
    var locale = s.locale || 'en-US';
    var money = function (v) { return F.fmtMoney(v, cur, locale); };
    var showBase = cur !== base;
    var baseTotal = F.toBase(totals.total, cur, state);

    var esc = F.escapeHtml;

    var itemRows = (inv.items || []).map(function (it, i) {
      var ln = totals.lines[i] || { gross: 0, tax: 0 };
      var qty = Number(it.qty) || 0;
      var isIntQty = Math.abs(qty - Math.round(qty)) < 0.0001;
      return '<tr>' +
        '<td class="num">' + (i + 1) + '</td>' +
        '<td class="desc">' + (esc(it.description) || '<span class="muted">Item ' + (i + 1) + '</span>') + '</td>' +
        '<td class="num">' + (isIntQty ? qty : F.fmtNumber(qty, 2)) + '</td>' +
        '<td class="num">' + money(it.rate) + '</td>' +
        '<td class="num">' + (Number(it.taxRate) ? F.fmtNumber(it.taxRate, 2).replace(/\.00$/, '') + '%' : '—') + '</td>' +
        '<td class="num strong">' + money(ln.gross + ln.tax) + '</td>' +
        '</tr>';
    }).join('');

    if (!itemRows) {
      itemRows = '<tr><td colspan="6" class="muted" style="text-align:center;padding:18px 0">No line items yet</td></tr>';
    }

    var totalRows =
      '<tr><td>Subtotal</td><td class="num">' + money(totals.subtotal) + '</td></tr>' +
      (totals.discount > 0 ? '<tr><td>Discount (' + F.fmtNumber(totals.discountPct, 1).replace(/\.0$/, '') + '%)</td><td class="num">−' + money(totals.discount) + '</td></tr>' : '') +
      '<tr><td>Tax</td><td class="num">' + money(totals.tax) + '</td></tr>' +
      '<tr class="grand"><td>Total due</td><td class="num">' + money(totals.total) + '</td></tr>' +
      (status === 'paid' ? '<tr class="paid-row"><td>Amount paid</td><td class="num">' + money(totals.total) + '</td></tr>' : '') +
      (showBase ? '<tr class="fx-row"><td>Equivalent in ' + esc(base) + '</td><td class="num">' + F.fmtMoney(baseTotal, base, locale) + '</td></tr>' : '');

    var contactLines = [comp.name, comp.address, comp.email, comp.phone, comp.taxId ? 'Tax ID: ' + comp.taxId : '']
      .filter(Boolean).map(esc).join('\n');

    var html =
      '<article class="sheet' + (opts.print ? ' is-print' : '') + '" data-type="' + esc(inv.type) + '">' +
        '<header class="sheet-head">' +
          '<div class="sheet-brand">' +
            '<div class="sheet-logo">' + esc(comp.initials || (comp.name || 'M').slice(0, 1)) + '</div>' +
            '<div class="sheet-company">' +
              '<div class="sheet-company-name">' + esc(comp.name || 'Your Company') + '</div>' +
              '<div class="sheet-company-lines">' + F.escapeMultiline(comp.address || '') + '</div>' +
              '<div class="sheet-company-lines">' + esc(comp.email || '') + (comp.phone ? ' · ' + esc(comp.phone) : '') + '</div>' +
              (comp.taxId ? '<div class="sheet-company-lines">Tax ID: ' + esc(comp.taxId) + '</div>' : '') +
            '</div>' +
          '</div>' +
          '<div class="sheet-doc">' +
            '<div class="sheet-doc-title">' + docTitle + '</div>' +
            '<div class="sheet-doc-number">' + esc(inv.number || '—') + '</div>' +
            '<div class="' + badgeClass(status) + '">' + F.statusLabel(inv) + '</div>' +
          '</div>' +
        '</header>' +

        '<section class="sheet-meta">' +
          '<div class="sheet-billto">' +
            '<div class="sheet-label">Bill to</div>' +
            '<div class="sheet-client-name">' + esc(client.name || 'Client') + '</div>' +
            (client.contact ? '<div class="sheet-client-line">' + esc(client.contact) + '</div>' : '') +
            (client.address ? '<div class="sheet-client-line">' + F.escapeMultiline(client.address) + '</div>' : '') +
            (client.email ? '<div class="sheet-client-line">' + esc(client.email) + '</div>' : '') +
            (client.taxId ? '<div class="sheet-client-line">Tax ID: ' + esc(client.taxId) + '</div>' : '') +
          '</div>' +
          '<div class="sheet-dates">' +
            '<div class="sheet-dates-row"><span>Issue date</span><b>' + F.fmtDate(inv.issueDate, locale) + '</b></div>' +
            '<div class="sheet-dates-row"><span>' + dateLabel + '</span><b>' + F.fmtDate(inv.dueDate, locale) + '</b></div>' +
            '<div class="sheet-dates-row"><span>Currency</span><b>' + esc(cur) + '</b></div>' +
            (inv.recurring ? '<div class="sheet-dates-row"><span>Billing</span><b>' + esc(inv.recurring) + '</b></div>' : '') +
          '</div>' +
        '</section>' +

        '<table class="sheet-items">' +
          '<thead><tr>' +
            '<th class="num col-idx">#</th><th>Description</th><th class="num col-qty">Qty</th>' +
            '<th class="num col-rate">Rate</th><th class="num col-tax">Tax</th><th class="num col-amt">Amount</th>' +
          '</tr></thead>' +
          '<tbody>' + itemRows + '</tbody>' +
        '</table>' +

        '<section class="sheet-bottom">' +
          '<div class="sheet-notes">' +
            (inv.notes ? '<div class="sheet-label">Notes</div><div class="sheet-note-text">' + F.escapeMultiline(inv.notes) + '</div>' : '') +
            (inv.terms ? '<div class="sheet-label" style="margin-top:10px">Terms</div><div class="sheet-note-text">' + F.escapeMultiline(inv.terms) + '</div>' : '') +
          '</div>' +
          '<div class="sheet-totals">' +
            '<table>' + totalRows + '</table>' +
          '</div>' +
        '</section>' +

        '<footer class="sheet-foot">' +
          '<span>' + esc(comp.name || '') + ' · ' + docTitle + ' ' + esc(inv.number || '') + '</span>' +
          '<span>Generated with Miren FinOps &amp; Invoice Studio</span>' +
        '</footer>' +
      '</article>';

    return html;
  }

  NS.invoice = { renderSheet: renderSheet };
})(window);
