/*!
 * Miren FinOps & Invoice Studio — app.js
 * Hash router, views (dashboard, invoices, quotes, clients, settings, editor) and event wiring.
 * Depends on: store.js, finance.js, charts.js, invoice.js, exporters.js (loaded before this file).
 */
(function (global) {
  'use strict';

  var NS = global.Miren;
  var Store = NS.Store;
  var F = NS.finance;
  var Charts = NS.charts;
  var Inv = NS.invoice;
  var Exp = NS.exporters;

  var state = Store.load();
  var view, printRoot, toastHost;
  var route = { path: 'dashboard', params: new URLSearchParams() };

  var listFilter = { q: '', status: 'all' };
  var editor = null; // { inv, isNew }
  var saveTimer = null;
  var resizeTimer = null;

  var STATUS_OPTIONS = {
    invoice: ['draft', 'sent', 'paid'],
    quote: ['draft', 'sent', 'accepted', 'declined']
  };

  var ACCENTS = ['#4f7cff', '#22c55e', '#f59e0b', '#a855f7', '#06b6d4', '#ec4899', '#ef4444', '#84cc16'];

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function escapeHtml(s) { return F.escapeHtml(s); }

  function parseNum(v) {
    var n = Number(String(v === undefined || v === null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function toast(message, kind) {
    if (!toastHost) return;
    var t = document.createElement('div');
    t.className = 'toast' + (kind ? ' ' + kind : '');
    t.textContent = message;
    t.setAttribute('role', 'status');
    toastHost.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2600);
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.settings.theme === 'light' ? 'light' : 'dark');
    document.documentElement.style.setProperty('--accent', state.settings.accent || '#4f7cff');
    document.documentElement.style.setProperty('--accent-2', state.settings.accent || '#4f7cff');
  }

  function toggleTheme() {
    state.settings.theme = state.settings.theme === 'light' ? 'dark' : 'light';
    applyTheme();
    Store.save(state);
    renderRoute();
  }

  function nextCounterFrom(number, fallback) {
    /* Only the trailing digit sequence is the counter: INV-2026-10001 -> 10002, INV-2026-42 -> 43 */
    var m = /(\d+)\s*$/.exec(String(number === undefined || number === null ? '' : number).trim());
    var n = m ? parseInt(m[1], 10) : NaN;
    return isFinite(n) ? n + 1 : fallback;
  }

  function syncNumberCounter(inv) {
    if (!inv) return;
    var s = state.settings;
    if (inv.type === 'quote') {
      s.nextQuoteNumber = Math.max(s.nextQuoteNumber || 101, nextCounterFrom(inv.number, 101));
    } else {
      s.nextInvoiceNumber = Math.max(s.nextInvoiceNumber || 1001, nextCounterFrom(inv.number, 1001));
    }
  }

  function saveState() {
    if (editor && editor.isNew && editor.inv) {
      state.invoices.push(editor.inv);
      editor.isNew = false;
      try { history.replaceState(null, '', '#/editor?id=' + encodeURIComponent(editor.inv.id)); } catch (e) { /* ignore */ }
    }
    if (editor && editor.inv) syncNumberCounter(editor.inv);
    applyTheme();
    Store.save(state);
  }

  function findInvoice(id) {
    for (var i = 0; i < state.invoices.length; i++) if (state.invoices[i].id === id) return state.invoices[i];
    return null;
  }

  function clientOf(inv) {
    return F.getClient(state, inv.clientId) || { name: 'No client', currency: inv.currency };
  }

  function statusPill(inv) {
    var s = F.effectiveStatus(inv);
    return '<span class="pstatus pstatus-' + s + '">' + F.statusLabel(inv) + '</span>';
  }

  function nextNumber(type) {
    var s = state.settings;
    if (type === 'quote') return (s.quotePrefix || 'QTE-') + (s.nextQuoteNumber || 101);
    return (s.invoicePrefix || 'INV-') + (s.nextInvoiceNumber || 1001);
  }

  /* ================================================================ *
   *  ROUTER
   * ================================================================ */
  function parseHash() {
    var raw = (global.location.hash || '').replace(/^#\/?/, '');
    var parts = raw.split('?');
    var path = parts[0] || 'dashboard';
    return { path: path, params: new URLSearchParams(parts[1] || '') };
  }

  function updateTopNav() {
    $$('.nav a').forEach(function (a) {
      var target = (a.getAttribute('href') || '').replace(/^#\//, '');
      var active = target === route.path || (route.path === 'editor' && target === 'invoices' && editor && editor.inv.type === 'invoice') || (route.path === 'editor' && target === 'quotes' && editor && editor.inv.type === 'quote');
      a.classList.toggle('active', !!active);
    });
  }

  function renderRoute() {
    route = parseHash();
    if (!view) return;
    if (route.path !== 'editor') editor = null;
    updateTopNav();
    switch (route.path) {
      case 'dashboard': renderDashboard(); break;
      case 'invoices': renderList('invoice'); break;
      case 'quotes': renderList('quote'); break;
      case 'clients': renderClients(); break;
      case 'settings': renderSettings(); break;
      case 'editor': renderEditor(route.params); break;
      default: renderDashboard();
    }
    global.scrollTo(0, 0);
  }

  /* ================================================================ *
   *  DASHBOARD
   * ================================================================ */
  function renderDashboard() {
    var m = F.metrics(state);
    var locale = state.settings.locale;
    var money = function (v) { return F.fmtMoney(v, m.base, locale); };
    var outstandingCount = m.statusCounts.sent + m.statusCounts.overdue;
    var recent = state.invoices.filter(function (i) { return i.type === 'invoice'; })
      .sort(function (a, b) { return a.issueDate < b.issueDate ? 1 : -1; }).slice(0, 7);

    var rows = recent.map(function (inv) {
      var c = clientOf(inv);
      var t = F.computeTotals(inv);
      var eff = F.effectiveStatus(inv);
      var action = (eff === 'sent' || eff === 'overdue')
        ? '<button class="btn btn-sm" data-action="mark-paid" data-id="' + escapeHtml(inv.id) + '">Mark paid</button>' : '';
      return '<tr>' +
        '<td><a class="row-link" href="#/editor?id=' + encodeURIComponent(inv.id) + '">' + escapeHtml(inv.number) + '</a></td>' +
        '<td>' + escapeHtml(c.name) + '</td>' +
        '<td class="muted">' + F.fmtDate(inv.issueDate, locale) + '</td>' +
        '<td class="muted">' + F.fmtDate(inv.dueDate, locale) + '</td>' +
        '<td>' + statusPill(inv) + '</td>' +
        '<td class="num strong">' + F.fmtMoney(t.total, inv.currency, locale) + '</td>' +
        '<td class="num muted">' + money(F.toBase(t.total, inv.currency, state)) + '</td>' +
        '<td class="actions-cell">' + action + '</td>' +
        '</tr>';
    }).join('');

    view.innerHTML =
      '<div class="page-head">' +
        '<div><h1>Financial overview</h1>' +
        '<p>Every amount is normalised to ' + escapeHtml(m.base) + ' at your saved FX rates · data lives in this browser only (localStorage).</p></div>' +
        '<div class="page-actions">' +
          '<button class="btn" data-action="export-invoices-csv">Export CSV</button>' +
          '<a class="btn btn-primary" href="#/editor?type=invoice">+ New invoice</a>' +
        '</div>' +
      '</div>' +

      '<div class="grid kpi-grid">' +
        kpiCard('Monthly recurring revenue', money(m.mrr), m.recurringCount + ' active recurring contracts', '#4f7cff') +
        kpiCard('Annual run-rate (ARR)', money(m.arr), 'MRR × 12', '#a855f7') +
        kpiCard('Outstanding', money(m.outstanding), outstandingCount + ' open invoice' + (outstandingCount === 1 ? '' : 's'), '#38bdf8') +
        kpiCard('Overdue', money(m.overdue), m.overdue > 0 ? 'Past the due date — follow up' : 'Nothing past due', m.overdue > 0 ? '#ef4444' : '#22c55e') +
      '</div>' +

      '<div class="grid mini-grid">' +
        miniStat('Collected — last 12 months', money(m.collected12)) +
        miniStat('Avg. days to pay', m.avgDaysToPay + ' days') +
        miniStat('Open quote pipeline', money(m.pipeline)) +
        miniStat('Clients', String(m.activeClients)) +
      '</div>' +

      '<div class="grid dash-row">' +
        '<div class="card"><div class="card-head"><h2>Revenue — billed vs collected</h2><span class="sub">Last 12 months · ' + escapeHtml(m.base) + '</span></div>' +
          '<div id="chart-revenue"></div></div>' +
        '<div class="card"><div class="card-head"><h2>Invoice status mix</h2><span class="sub">' + (m.statusCounts.paid + m.statusCounts.sent + m.statusCounts.overdue + m.statusCounts.draft) + ' invoices</span></div>' +
          '<div id="chart-status"></div></div>' +
      '</div>' +

      '<div class="grid dash-row-2">' +
        '<div class="card"><div class="card-head"><h2>Receivables aging</h2><span class="sub">Outstanding ' + money(m.outstanding) + '</span></div>' +
          '<div id="chart-aging"></div></div>' +
        '<div class="card"><div class="card-head"><h2>Top clients — last 12 months</h2></div>' +
          '<div id="chart-clients"></div></div>' +
      '</div>' +

      '<div class="card">' +
        '<div class="card-head"><h2>Recent invoices</h2><a href="#/invoices">View all →</a></div>' +
        '<div class="table-wrap"><table class="data"><thead><tr>' +
          '<th>Number</th><th>Client</th><th>Issued</th><th>Due</th><th>Status</th><th class="num">Total</th><th class="num">' + escapeHtml(m.base) + '</th><th></th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '</div>';

    Charts.line($('#chart-revenue'), {
      labels: m.months.map(function (mm) { return mm.label; }),
      series: [
        { name: 'Billed', values: m.months.map(function (mm) { return mm.billed; }), color: '#4f7cff' },
        { name: 'Collected', values: m.months.map(function (mm) { return mm.collected; }), color: '#22c55e' }
      ],
      format: function (v) { return F.fmtCompact(v); },
      ariaLabel: 'Monthly billed versus collected revenue'
    });
    Charts.donut($('#chart-status'), {
      segments: [
        { label: 'Paid', value: m.statusCounts.paid, color: '#22c55e' },
        { label: 'Sent', value: m.statusCounts.sent, color: '#38bdf8' },
        { label: 'Overdue', value: m.statusCounts.overdue, color: '#ef4444' },
        { label: 'Draft', value: m.statusCounts.draft, color: '#8b98b0' }
      ],
      centerValue: String(m.statusCounts.paid + m.statusCounts.sent + m.statusCounts.overdue + m.statusCounts.draft),
      centerLabel: 'Invoices',
      format: function (v) { return String(v); },
      ariaLabel: 'Invoice status distribution'
    });
    Charts.bars($('#chart-aging'), { items: m.aging, format: money, empty: 'No outstanding invoices.' });
    Charts.bars($('#chart-clients'), { items: m.topClients, format: money, empty: 'No billings yet.' });
  }

  function kpiCard(label, value, note, color) {
    return '<div class="kpi" style="--kpi-color:' + color + '">' +
      '<div class="kpi-label">' + escapeHtml(label) + '</div>' +
      '<div class="kpi-value">' + escapeHtml(value) + '</div>' +
      '<div class="kpi-note">' + escapeHtml(note) + '</div></div>';
  }

  function miniStat(label, value) {
    return '<div class="mini"><span>' + escapeHtml(label) + '</span><b>' + escapeHtml(value) + '</b></div>';
  }

  /* ================================================================ *
   *  INVOICE / QUOTE LISTS
   * ================================================================ */
  function renderList(type) {
    var isQuote = type === 'quote';
    var locale = state.settings.locale;
    var base = F.baseCurrency(state);
    var today = F.todayISO();

    var statuses = isQuote ? ['all', 'draft', 'sent', 'accepted', 'declined', 'expired'] : ['all', 'draft', 'sent', 'overdue', 'paid'];
    if (statuses.indexOf(listFilter.status) === -1) listFilter.status = 'all';

    var q = (listFilter.q || '').trim().toLowerCase();
    var list = state.invoices.filter(function (inv) { return inv.type === type; }).filter(function (inv) {
      if (listFilter.status !== 'all' && F.effectiveStatus(inv, today) !== listFilter.status) return false;
      if (!q) return true;
      var c = clientOf(inv);
      return (inv.number || '').toLowerCase().indexOf(q) !== -1 || (c.name || '').toLowerCase().indexOf(q) !== -1 ||
        (inv.items || []).some(function (it) { return (it.description || '').toLowerCase().indexOf(q) !== -1; });
    }).sort(function (a, b) { return a.issueDate < b.issueDate ? 1 : a.issueDate > b.issueDate ? -1 : 0; });

    var rows = list.map(function (inv) {
      var c = clientOf(inv);
      var t = F.computeTotals(inv);
      var eff = F.effectiveStatus(inv, today);
      var actions = '<a class="btn btn-sm" href="#/editor?id=' + encodeURIComponent(inv.id) + '">Open</a>';
      if (!isQuote && (eff === 'sent' || eff === 'overdue')) actions += '<button class="btn btn-sm" data-action="mark-paid" data-id="' + escapeHtml(inv.id) + '">Mark paid</button>';
      if (isQuote && eff === 'sent') {
        actions += '<button class="btn btn-sm" data-action="mark-accepted" data-id="' + escapeHtml(inv.id) + '">Accept</button>';
        actions += '<button class="btn btn-sm btn-primary" data-action="convert-quote" data-id="' + escapeHtml(inv.id) + '">→ Invoice</button>';
      }
      if (isQuote && (eff === 'accepted' || eff === 'expired')) actions += '<button class="btn btn-sm btn-primary" data-action="convert-quote" data-id="' + escapeHtml(inv.id) + '">→ Invoice</button>';
      actions += '<button class="btn btn-sm" data-action="print-doc" data-id="' + escapeHtml(inv.id) + '">PDF</button>';

      return '<tr>' +
        '<td><a class="row-link" href="#/editor?id=' + encodeURIComponent(inv.id) + '">' + escapeHtml(inv.number) + '</a></td>' +
        '<td>' + escapeHtml(c.name) + '</td>' +
        '<td class="muted">' + F.fmtDate(inv.issueDate, locale) + '</td>' +
        '<td class="muted">' + F.fmtDate(inv.dueDate, locale) + '</td>' +
        '<td>' + statusPill(inv) + '</td>' +
        '<td class="num strong">' + F.fmtMoney(t.total, inv.currency, locale) + '</td>' +
        '<td class="num muted">' + F.fmtMoney(F.toBase(t.total, inv.currency, state), base, locale) + '</td>' +
        '<td class="actions-cell">' + actions + '</td>' +
        '</tr>';
    }).join('');

    var filterOpts = statuses.map(function (s) {
      var label = s === 'all' ? 'All statuses' : s.charAt(0).toUpperCase() + s.slice(1);
      return '<option value="' + s + '"' + (listFilter.status === s ? ' selected' : '') + '>' + label + '</option>';
    }).join('');

    view.innerHTML =
      '<div class="page-head">' +
        '<div><h1>' + (isQuote ? 'Quotes' : 'Invoices') + '</h1>' +
        '<p>' + list.length + ' of ' + state.invoices.filter(function (i) { return i.type === type; }).length + ' shown · amounts normalised to ' + escapeHtml(base) + '</p></div>' +
        '<div class="page-actions">' +
          (isQuote ? '' : '<button class="btn" data-action="export-invoices-csv">Invoices CSV</button><button class="btn" data-action="export-items-csv">Line items CSV</button>') +
          '<a class="btn btn-primary" href="#/editor?type=' + type + '">+ New ' + (isQuote ? 'quote' : 'invoice') + '</a>' +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="toolbar">' +
          '<input class="search-input" id="list-search" type="search" placeholder="Search number, client or item…" value="' + escapeHtml(listFilter.q) + '">' +
          '<select id="list-status" aria-label="Filter by status">' + filterOpts + '</select>' +
          '<span class="spacer"></span>' +
          '<span class="sub" style="color:var(--muted);font-size:12px">Click a number to open · PDF prints via your browser</span>' +
        '</div>' +
        (list.length
          ? '<div class="table-wrap"><table class="data"><thead><tr>' +
            '<th>Number</th><th>Client</th><th>Issued</th><th>' + (isQuote ? 'Valid until' : 'Due') + '</th><th>Status</th><th class="num">Total</th><th class="num">' + escapeHtml(base) + '</th><th></th>' +
            '</tr></thead><tbody>' + rows + '</tbody></table></div>'
          : '<div class="empty-state"><h3>No ' + (isQuote ? 'quotes' : 'invoices') + ' match</h3><p>Clear the filter or create a new one.</p></div>') +
      '</div>';

    var search = $('#list-search');
    search.addEventListener('input', function () {
      listFilter.q = search.value;
      var pos = search.selectionStart;
      renderList(type);
      var again = $('#list-search');
      if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } }
    });
    $('#list-status').addEventListener('change', function (e) {
      listFilter.status = e.target.value;
      renderList(type);
    });
  }

  /* ================================================================ *
   *  CLIENTS
   * ================================================================ */
  function clientTotals(clientId) {
    var base = F.baseCurrency(state);
    var total = 0, open = 0, count = 0;
    state.invoices.forEach(function (inv) {
      if (inv.type !== 'invoice' || inv.clientId !== clientId) return;
      var eff = F.effectiveStatus(inv);
      if (eff === 'draft') return;
      var amt = F.toBase(F.computeTotals(inv).total, inv.currency, state);
      total += amt; count++;
      if (eff === 'sent' || eff === 'overdue') open += amt;
    });
    return { total: F.round2(total), open: F.round2(open), count: count, base: base };
  }

  function renderClients() {
    var locale = state.settings.locale;
    var cards = state.clients.map(function (c) {
      var t = clientTotals(c.id);
      var initials = (c.name || '?').split(/\s+/).map(function (w) { return (w.match(/[A-Za-z0-9\u00C0-\uFFFF]/) || [''])[0]; }).join('').slice(0, 2).toUpperCase() || '?';
      return '<div class="client-card">' +
        '<div class="client-title"><span class="avatar">' + escapeHtml(initials) + '</span>' +
          '<div><h3>' + escapeHtml(c.name) + '</h3><div class="contact">' + escapeHtml(c.contact || '') + (c.email ? ' · ' + escapeHtml(c.email) : '') + '</div></div></div>' +
        '<div class="lines">' + escapeHtml(c.address || '') + '</div>' +
        (c.taxId ? '<div class="contact">Tax ID: ' + escapeHtml(c.taxId) + '</div>' : '') +
        '<div class="stat-row"><span>Total billed</span><b>' + F.fmtMoney(t.total, t.base, locale) + '</b></div>' +
        '<div class="stat-row"><span>Open balance</span><b>' + F.fmtMoney(t.open, t.base, locale) + '</b></div>' +
        '<div class="stat-row"><span>Invoices · currency</span><b>' + t.count + ' · ' + escapeHtml(c.currency || '') + '</b></div>' +
        '<div class="card-actions">' +
          '<button class="btn btn-sm" data-action="edit-client" data-id="' + escapeHtml(c.id) + '">Edit</button>' +
          '<button class="btn btn-sm btn-danger" data-action="delete-client" data-id="' + escapeHtml(c.id) + '">Delete</button>' +
        '</div></div>';
    }).join('');

    view.innerHTML =
      '<div class="page-head">' +
        '<div><h1>Clients</h1><p>' + state.clients.length + ' clients · stored locally with your invoices</p></div>' +
        '<div class="page-actions"><button class="btn btn-primary" data-action="new-client">+ New client</button></div>' +
      '</div>' +
      (state.clients.length ? '<div class="client-grid">' + cards + '</div>'
        : '<div class="card"><div class="empty-state"><h3>No clients yet</h3><p>Add your first client to start invoicing.</p></div></div>');
  }

  function openClientModal(clientId, afterSave) {
    var existing = clientId ? F.getClient(state, clientId) : null;
    var c = existing || { name: '', contact: '', email: '', address: '', taxId: '', currency: state.settings.baseCurrency, notes: '' };
    var currencyOpts = Object.keys(state.settings.currencies).map(function (code) {
      return '<option value="' + code + '"' + (c.currency === code ? ' selected' : '') + '>' + code + ' — ' + escapeHtml(state.settings.currencies[code].name) + '</option>';
    }).join('');

    var backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-label="Client">' +
        '<h2>' + (existing ? 'Edit client' : 'New client') + '</h2>' +
        '<div class="editor-form" id="client-form">' +
          '<div class="field-row"><div class="field"><label for="cf-name">Client name *</label><input id="cf-name" value="' + escapeHtml(c.name) + '"></div>' +
          '<div class="field"><label for="cf-contact">Contact person</label><input id="cf-contact" value="' + escapeHtml(c.contact || '') + '"></div></div>' +
          '<div class="field-row"><div class="field"><label for="cf-email">Email</label><input id="cf-email" type="email" value="' + escapeHtml(c.email || '') + '"></div>' +
          '<div class="field"><label for="cf-currency">Default currency</label><select id="cf-currency">' + currencyOpts + '</select></div></div>' +
          '<div class="field"><label for="cf-address">Billing address</label><textarea id="cf-address" rows="3">' + escapeHtml(c.address || '') + '</textarea></div>' +
          '<div class="field-row"><div class="field"><label for="cf-tax">Tax ID</label><input id="cf-tax" value="' + escapeHtml(c.taxId || '') + '"></div>' +
          '<div class="field"><label for="cf-notes">Internal notes</label><input id="cf-notes" value="' + escapeHtml(c.notes || '') + '"></div></div>' +
        '</div>' +
        '<div class="modal-actions"><button class="btn" data-modal="cancel">Cancel</button><button class="btn btn-primary" data-modal="save">Save client</button></div>' +
      '</div>';
    document.body.appendChild(backdrop);
    var nameInput = $('#cf-name', backdrop);
    setTimeout(function () { nameInput.focus(); }, 30);

    var detachKeys = modalKeyGuard(backdrop, function () { close(); });
    function close() { detachKeys(); if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); }
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop || e.target.getAttribute('data-modal') === 'cancel') close();
      if (e.target.getAttribute('data-modal') === 'save') {
        var name = $('#cf-name', backdrop).value.trim();
        if (!name) { toast('Client name is required', 'bad'); nameInput.focus(); return; }
        var data = {
          name: name, contact: $('#cf-contact', backdrop).value.trim(), email: $('#cf-email', backdrop).value.trim(),
          address: $('#cf-address', backdrop).value, taxId: $('#cf-tax', backdrop).value.trim(),
          currency: $('#cf-currency', backdrop).value, notes: $('#cf-notes', backdrop).value.trim()
        };
        var saved;
        if (existing) { Object.assign(existing, data); saved = existing; }
        else { data.id = Store.uid('c'); state.clients.push(data); saved = data; }
        Store.save(state);
        close();
        toast(existing ? 'Client updated' : 'Client added', 'good');
        if (typeof afterSave === 'function') afterSave(saved);
        else renderRoute();
      }
    });
  }

  /* ================================================================ *
   *  SETTINGS
   * ================================================================ */
  function renderSettings() {
    var s = state.settings;
    var c = s.company;
    var currencyCodes = Object.keys(s.currencies);
    var baseOpts = currencyCodes.map(function (code) {
      return '<option value="' + code + '"' + (s.baseCurrency === code ? ' selected' : '') + '>' + code + ' — ' + escapeHtml(s.currencies[code].name) + '</option>';
    }).join('');
    var fxRows = currencyCodes.map(function (code) {
      var cur = s.currencies[code];
      return '<div class="fx-row">' +
        '<code>' + escapeHtml(code) + '</code>' +
        '<span>' + escapeHtml(cur.name) + (code === s.baseCurrency ? ' (base)' : '') + '</span>' +
        '<input type="number" step="any" min="0" data-fx="' + escapeHtml(code) + '" value="' + cur.rateToBase + '"' + (code === s.baseCurrency ? ' disabled' : '') + ' aria-label="' + escapeHtml(code) + ' rate in ' + escapeHtml(s.baseCurrency) + '">' +
        '</div>';
    }).join('');
    var swatches = ACCENTS.map(function (hex) {
      return '<button class="swatch' + (s.accent === hex ? ' active' : '') + '" data-accent="' + hex + '" style="background:' + hex + '" aria-label="Accent ' + hex + '"></button>';
    }).join('');

    view.innerHTML =
      '<div class="page-head"><div><h1>Settings</h1><p>Company details, currencies, FX rates and data — saved in this browser.</p></div>' +
        '<div class="page-actions"><button class="btn" data-action="export-json">Export JSON backup</button>' +
        '<button class="btn btn-primary" data-action="save-settings">Save settings</button></div></div>' +
      '<div class="settings-grid" id="settings-form">' +

        '<div class="card settings-section"><h2>Company profile</h2><p class="desc">Appears in the header of every invoice and quote.</p>' +
          '<div class="field-row"><div class="field"><label for="s-name">Company name</label><input id="s-name" value="' + escapeHtml(c.name) + '"></div>' +
          '<div class="field"><label for="s-initials">Logo initials</label><input id="s-initials" maxlength="3" value="' + escapeHtml(c.initials || '') + '"></div></div>' +
          '<div class="field-row"><div class="field"><label for="s-email">Email</label><input id="s-email" value="' + escapeHtml(c.email || '') + '"></div>' +
          '<div class="field"><label for="s-phone">Phone</label><input id="s-phone" value="' + escapeHtml(c.phone || '') + '"></div></div>' +
          '<div class="field"><label for="s-address">Address</label><textarea id="s-address" rows="3">' + escapeHtml(c.address || '') + '</textarea></div>' +
          '<div class="field-row"><div class="field"><label for="s-tax">Tax ID / VAT number</label><input id="s-tax" value="' + escapeHtml(c.taxId || '') + '"></div>' +
          '<div class="field"><label for="s-locale">Number & date locale</label><input id="s-locale" value="' + escapeHtml(s.locale || 'en-US') + '"></div></div>' +
        '</div>' +

        '<div class="card settings-section"><h2>Invoicing defaults</h2>' +
          '<div class="field-row-3">' +
            '<div class="field"><label for="s-base">Base currency</label><select id="s-base">' + baseOpts + '</select></div>' +
            '<div class="field"><label for="s-tax-default">Default tax rate %</label><input id="s-tax-default" type="number" step="any" value="' + s.defaultTaxRate + '"></div>' +
            '<div class="field"><label for="s-terms-days">Payment terms (days)</label><input id="s-terms-days" type="number" min="0" value="' + s.defaultTermsDays + '"></div>' +
          '</div>' +
          '<div class="field-row">' +
            '<div class="field"><label for="s-inv-prefix">Invoice prefix</label><input id="s-inv-prefix" value="' + escapeHtml(s.invoicePrefix) + '"></div>' +
            '<div class="field"><label for="s-inv-next">Next invoice number</label><input id="s-inv-next" type="number" value="' + s.nextInvoiceNumber + '"></div>' +
          '</div>' +
          '<div class="field-row">' +
            '<div class="field"><label for="s-qte-prefix">Quote prefix</label><input id="s-qte-prefix" value="' + escapeHtml(s.quotePrefix) + '"></div>' +
            '<div class="field"><label for="s-qte-next">Next quote number</label><input id="s-qte-next" type="number" value="' + s.nextQuoteNumber + '"></div>' +
          '</div>' +
          '<div class="field"><label for="s-default-notes">Default notes</label><textarea id="s-default-notes" rows="2">' + escapeHtml(s.defaultNotes || '') + '</textarea></div>' +
          '<div class="field"><label for="s-default-terms">Default terms</label><textarea id="s-default-terms" rows="2">' + escapeHtml(s.defaultTerms || '') + '</textarea></div>' +
        '</div>' +

        '<div class="card settings-section"><h2>Currencies &amp; exchange rates</h2>' +
          '<p class="desc">Each rate is how many units of the base currency (' + escapeHtml(s.baseCurrency) + ') equal 1 unit of that currency. Rates are manual — update them whenever you like. Changing the base currency rebases all rates automatically.</p>' +
          '<div class="fx-grid">' + fxRows + '</div>' +
        '</div>' +

        '<div class="card settings-section"><h2>Appearance</h2>' +
          '<div class="field-row"><div class="field"><label>Theme</label><div class="theme-swatches">' +
            '<button class="btn' + (s.theme === 'dark' ? ' btn-primary' : '') + '" data-set-theme="dark">Dark</button>' +
            '<button class="btn' + (s.theme === 'light' ? ' btn-primary' : '') + '" data-set-theme="light">Light</button>' +
          '</div></div><div class="field"><label>Accent colour</label><div class="theme-swatches">' + swatches + '</div></div></div>' +
        '</div>' +

        '<div class="card settings-section"><h2>Data</h2>' +
          '<p class="desc">Everything is stored in this browser\'s localStorage under <code>miren.finops.v1</code>. Export a JSON backup before switching devices or clearing browser data.</p>' +
          '<div class="page-actions">' +
            '<button class="btn" data-action="export-json">Export JSON backup</button>' +
            '<button class="btn" data-action="export-invoices-csv">Invoices CSV</button>' +
            '<button class="btn" data-action="export-items-csv">Line items CSV</button>' +
            '<button class="btn" data-action="export-clients-csv">Clients CSV</button>' +
            '<button class="btn" data-action="import-json">Import JSON…</button>' +
            '<button class="btn" data-action="reset-demo">Reload sample workspace</button>' +
            '<button class="btn btn-danger" data-action="clear-all">Clear all data</button>' +
          '</div>' +
          '<input type="file" id="import-file" accept="application/json,.json" style="display:none">' +
        '</div>' +

      '</div>';

    $$('[data-accent]', view).forEach(function (b) {
      b.addEventListener('click', function () {
        s.accent = b.getAttribute('data-accent');
        applyTheme();
        Store.save(state);
        renderSettings();
      });
    });
    $$('[data-set-theme]', view).forEach(function (b) {
      b.addEventListener('click', function () {
        s.theme = b.getAttribute('data-set-theme');
        applyTheme();
        Store.save(state);
        renderSettings();
      });
    });
    $('#import-file', view).addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          state = Store.importJSON(String(reader.result));
          applyTheme();
          toast('Backup imported', 'good');
          location.hash = '#/dashboard';
          renderRoute();
        } catch (err) {
          toast('Import failed: ' + err.message, 'bad');
        }
      };
      reader.readAsText(file);
    });
  }

  function collectSettings() {
    var s = state.settings;
    var c = s.company;
    var oldBase = s.baseCurrency;
    var rates = {};
    Object.keys(s.currencies).forEach(function (code) { rates[code] = Number(s.currencies[code].rateToBase) || 0; });
    c.name = $('#s-name').value.trim() || 'Your Company';
    c.initials = ($('#s-initials').value.trim() || c.name.slice(0, 1)).toUpperCase();
    c.email = $('#s-email').value.trim();
    c.phone = $('#s-phone').value.trim();
    c.address = $('#s-address').value;
    c.taxId = $('#s-tax').value.trim();
    s.locale = $('#s-locale').value.trim() || 'en-US';
    var newBase = $('#s-base').value;
    if (!s.currencies[newBase]) newBase = oldBase;
    s.baseCurrency = newBase;
    s.defaultTaxRate = parseNum($('#s-tax-default').value);
    s.defaultTermsDays = Math.max(0, parseInt($('#s-terms-days').value, 10) || 0);
    s.invoicePrefix = $('#s-inv-prefix').value.trim() || 'INV-';
    s.nextInvoiceNumber = parseInt($('#s-inv-next').value, 10) || s.nextInvoiceNumber;
    s.quotePrefix = $('#s-qte-prefix').value.trim() || 'QTE-';
    s.nextQuoteNumber = parseInt($('#s-qte-next').value, 10) || s.nextQuoteNumber;
    s.defaultNotes = $('#s-default-notes').value;
    s.defaultTerms = $('#s-default-terms').value;
    /* The inputs show rates in the OLD base currency: read them first, then rebase if the base changed. */
    $$('[data-fx]', view).forEach(function (inp) {
      var code = inp.getAttribute('data-fx');
      if (code === newBase) return;
      var r = parseNum(inp.value);
      if (r > 0) rates[code] = r;
    });
    if (newBase !== oldBase && rates[newBase] > 0) {
      /* 1 old-base unit = (1 / pivot) new-base units, so every old-base rate is divided by the pivot. */
      var pivot = rates[newBase];
      Object.keys(s.currencies).forEach(function (code) {
        if (code === newBase) { s.currencies[code].rateToBase = 1; return; }
        if (rates[code] > 0) s.currencies[code].rateToBase = Math.round((rates[code] / pivot) * 1e6) / 1e6;
      });
    } else {
      Object.keys(s.currencies).forEach(function (code) {
        if (code === newBase) { s.currencies[code].rateToBase = 1; return; }
        if (rates[code] > 0) s.currencies[code].rateToBase = rates[code];
      });
    }
    return { baseChanged: newBase !== oldBase, base: newBase };
  }

  /* ================================================================ *
   *  EDITOR
   * ================================================================ */
  function blankInvoice(type) {
    var s = state.settings;
    var client = state.clients[0] || null;
    var today = F.todayISO();
    return {
      id: Store.uid(type === 'quote' ? 'qte' : 'inv'),
      type: type,
      number: nextNumber(type),
      clientId: client ? client.id : '',
      issueDate: today,
      dueDate: F.addDays(today, s.defaultTermsDays),
      status: 'draft',
      paidDate: null,
      currency: client ? (client.currency || s.baseCurrency) : s.baseCurrency,
      recurring: null,
      discountPct: 0,
      items: [{ id: Store.uid('li'), description: '', qty: 1, rate: 0, taxRate: Number(s.defaultTaxRate) || 0 }],
      notes: s.defaultNotes || '',
      terms: type === 'quote'
        ? 'Quote valid for ' + s.defaultTermsDays + ' days from the issue date. 50% deposit due on acceptance.'
        : (s.defaultTerms || ''),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }

  function renderEditor(params) {
    var id = params.get('id');
    var inv = id ? findInvoice(id) : null;
    if (id && !inv) { toast('Invoice not found', 'bad'); location.hash = '#/invoices'; return; }
    if (!inv) {
      var type = params.get('type') === 'quote' ? 'quote' : 'invoice';
      inv = blankInvoice(type);
      editor = { inv: inv, isNew: true };
    } else {
      editor = { inv: inv, isNew: false };
    }
    renderEditorView();
  }

  function renderEditorView() {
    var inv = editor.inv;
    var s = state.settings;
    var isQuote = inv.type === 'quote';
    var locale = s.locale;
    var clientOpts = state.clients.map(function (c) {
      return '<option value="' + escapeHtml(c.id) + '"' + (c.id === inv.clientId ? ' selected' : '') + '>' + escapeHtml(c.name) + ' (' + escapeHtml(c.currency || '') + ')</option>';
    }).join('');
    var currencyOpts = Object.keys(s.currencies).map(function (code) {
      return '<option value="' + code + '"' + (code === inv.currency ? ' selected' : '') + '>' + code + ' — ' + escapeHtml(s.currencies[code].name) + '</option>';
    }).join('');
    var statusOpts = STATUS_OPTIONS[inv.type].map(function (st) {
      return '<option value="' + st + '"' + (st === inv.status ? ' selected' : '') + '>' + st.charAt(0).toUpperCase() + st.slice(1) + '</option>';
    }).join('');
    var recurringOpts = ['', 'monthly', 'quarterly', 'annual'].map(function (r) {
      return '<option value="' + r + '"' + ((inv.recurring || '') === r ? ' selected' : '') + '>' + (r ? r.charAt(0).toUpperCase() + r.slice(1) : 'One-time') + '</option>';
    }).join('');

    view.innerHTML =
      '<div class="page-head">' +
        '<div><h1 id="editor-title">' + (isQuote ? 'Quote' : 'Invoice') + ' <span id="editor-number">' + escapeHtml(inv.number) + '</span></h1>' +
        '<p>' + (editor.isNew ? 'New ' + inv.type + ' — changes save automatically.' : 'Editing — changes save automatically to this browser.') + '</p></div>' +
        '<div class="page-actions">' +
          '<a class="btn" href="#/' + (isQuote ? 'quotes' : 'invoices') + '">← Back</a>' +
          (inv.status === 'draft' ? '<button class="btn" data-action="mark-sent">Mark as sent</button>' : '') +
          (!isQuote ? '<button class="btn" data-action="mark-paid">Mark as paid</button>' : '<button class="btn" data-action="mark-accepted">Mark accepted</button><button class="btn btn-primary" data-action="convert-quote">Convert to invoice</button>') +
          '<button class="btn" data-action="duplicate-invoice">Duplicate</button>' +
          '<button class="btn btn-primary" data-action="print-doc">Print / Save PDF</button>' +
          '<button class="btn btn-danger" data-action="delete-invoice">Delete</button>' +
        '</div>' +
      '</div>' +
      '<div class="editor-layout">' +
        '<div class="editor-form" id="editor-form">' +

          '<div class="form-section"><h3>Document</h3>' +
            '<div class="field-row">' +
              '<div class="field"><label for="e-number">' + (isQuote ? 'Quote' : 'Invoice') + ' number</label><input id="e-number" data-field="number" value="' + escapeHtml(inv.number) + '"></div>' +
              '<div class="field"><label for="e-status">Status</label><select id="e-status" data-field="status">' + statusOpts + '</select></div>' +
            '</div>' +
            '<div class="field-row-3" style="margin-top:10px">' +
              '<div class="field"><label for="e-issue">Issue date</label><input id="e-issue" type="date" data-field="issueDate" value="' + escapeHtml(inv.issueDate) + '"></div>' +
              '<div class="field"><label for="e-due">' + (isQuote ? 'Valid until' : 'Due date') + '</label><input id="e-due" type="date" data-field="dueDate" value="' + escapeHtml(inv.dueDate) + '"></div>' +
              '<div class="field"><label for="e-currency">Currency</label><select id="e-currency" data-field="currency">' + currencyOpts + '</select></div>' +
            '</div>' +
            (!isQuote
              ? '<div class="field-row" style="margin-top:10px"><div class="field"><label for="e-recurring">Billing</label><select id="e-recurring" data-field="recurring">' + recurringOpts + '</select>' +
                '<span class="hint">Recurring invoices feed the MRR / ARR cards.</span></div><div></div></div>'
              : '') +
          '</div>' +

          '<div class="form-section"><h3>Client</h3>' +
            '<div class="field-row" style="align-items:end">' +
              '<div class="field"><label for="e-client">Bill to</label><select id="e-client" data-field="clientId">' + (clientOpts || '<option value="">No clients yet</option>') + '</select></div>' +
              '<div class="field"><button type="button" class="btn" id="editor-new-client">+ New client</button></div>' +
            '</div>' +
          '</div>' +

          '<div class="form-section"><h3>Line items</h3>' +
            '<div class="items-editor" id="items-editor"></div>' +
            '<div class="items-foot">' +
              '<button type="button" class="btn btn-sm" id="add-item">+ Add item</button>' +
              '<div class="field" style="max-width:150px"><label for="e-discount">Discount %</label>' +
                '<input id="e-discount" type="number" min="0" max="100" step="any" data-field="discountPct" value="' + (Number(inv.discountPct) || 0) + '"></div>' +
            '</div>' +
            '<div class="editor-summary" id="editor-summary"></div>' +
          '</div>' +

          '<div class="form-section"><h3>Notes &amp; terms</h3>' +
            '<div class="field"><label for="e-notes">Notes (visible on the document)</label><textarea id="e-notes" rows="2" data-field="notes">' + escapeHtml(inv.notes || '') + '</textarea></div>' +
            '<div class="field" style="margin-top:8px"><label for="e-terms">Terms</label><textarea id="e-terms" rows="2" data-field="terms">' + escapeHtml(inv.terms || '') + '</textarea></div>' +
          '</div>' +

        '</div>' +

        '<div class="preview-col"><div class="preview-card">' +
          '<div class="preview-head"><b>Live A4 preview</b><span>Use “Print / Save PDF” for a pixel-perfect PDF</span></div>' +
          '<div class="preview-wrap" id="preview-wrap"><div id="sheet-wrap"></div></div>' +
        '</div></div>' +
      '</div>';

    renderItemsEditor();
    refreshEditorPreview();

    var form = $('#editor-form');
    form.addEventListener('input', function (e) {
      if (e.target.closest('#items-editor')) {
        var row = e.target.closest('.item-row');
        if (row) {
          var idx = Number(row.getAttribute('data-index'));
          var prop = e.target.getAttribute('data-prop');
          var item = editor.inv.items[idx];
          if (item) {
            item[prop] = prop === 'description' ? e.target.value : parseNum(e.target.value);
          }
        }
      } else if (e.target.getAttribute('data-field')) {
        applyField(e.target);
      }
      onEditorChange();
    });
    form.addEventListener('change', function (e) {
      if (e.target.getAttribute('data-field')) { applyField(e.target); onEditorChange(); }
    });
    form.addEventListener('click', function (e) {
      if (e.target.closest('#add-item')) {
        editor.inv.items.push({ id: Store.uid('li'), description: '', qty: 1, rate: 0, taxRate: Number(state.settings.defaultTaxRate) || 0 });
        renderItemsEditor();
        onEditorChange();
      }
      var rm = e.target.closest('[data-remove-item]');
      if (rm) {
        var i = Number(rm.getAttribute('data-remove-item'));
        editor.inv.items.splice(i, 1);
        renderItemsEditor();
        onEditorChange();
      }
      if (e.target.closest('#editor-new-client')) openClientModal(null, function (client) {
        editor.inv.clientId = client.id;
        if (client.currency) editor.inv.currency = client.currency;
        renderEditorView();
      });
    });
  }

  function renderItemsEditor() {
    var host = $('#items-editor');
    if (!host) return;
    var rows = editor.inv.items.map(function (it, i) {
      return '<div class="item-row" data-index="' + i + '">' +
        '<input data-prop="description" placeholder="Item description" value="' + escapeHtml(it.description || '') + '" aria-label="Item ' + (i + 1) + ' description">' +
        '<input data-prop="qty" type="number" step="any" placeholder="Qty" value="' + it.qty + '" aria-label="Quantity">' +
        '<input data-prop="rate" type="number" step="any" placeholder="Rate" value="' + it.rate + '" aria-label="Rate">' +
        '<input data-prop="taxRate" type="number" step="any" placeholder="Tax %" value="' + it.taxRate + '" aria-label="Tax percent">' +
        '<span class="item-amount" data-amount="' + i + '">—</span>' +
        '<button type="button" class="btn item-remove" data-remove-item="' + i + '" aria-label="Remove item ' + (i + 1) + '">×</button>' +
        '</div>';
    }).join('');
    host.innerHTML = '<div class="item-row headrow"><span class="head">Description</span><span class="head">Qty</span><span class="head">Rate</span><span class="head">Tax %</span><span class="head" style="text-align:right">Amount</span><span></span></div>' + rows;
  }

  function applyField(el) {
    var field = el.getAttribute('data-field');
    var inv = editor.inv;
    var value = el.value;
    if (field === 'discountPct') inv.discountPct = Math.min(100, Math.max(0, parseNum(value)));
    else if (field === 'status') {
      inv.status = value;
      if (value === 'paid') { inv.paidDate = inv.paidDate || F.todayISO(); }
      else if (field === 'status' && inv.type === 'invoice') inv.paidDate = null;
    } else if (field === 'clientId') {
      inv.clientId = value;
      var c = F.getClient(state, value);
      if (c && c.currency && c.currency !== inv.currency && state.settings.currencies[c.currency]) {
        inv.currency = c.currency;
        var curSel = $('#e-currency');
        if (curSel) curSel.value = c.currency;
      }
    } else if (field === 'recurring') inv.recurring = value || null;
    else inv[field] = value;
    if (field === 'number') {
      var n = $('#editor-number');
      if (n) n.textContent = value;
    }
  }

  function onEditorChange() {
    editor.inv.updatedAt = new Date().toISOString();
    refreshEditorPreview();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveState(); }, 220);
  }

  function refreshEditorPreview() {
    if (!editor) return;
    var inv = editor.inv;
    var wrap = $('#sheet-wrap');
    if (!wrap) return;
    wrap.innerHTML = Inv.renderSheet(inv, state);
    var totals = F.computeTotals(inv);
    var cur = inv.currency, base = F.baseCurrency(state), loc = state.settings.locale;
    var money = function (v) { return F.fmtMoney(v, cur, loc); };

    var host = $('#editor-summary');
    if (host) {
      host.innerHTML =
        '<div class="row"><span>Subtotal</span><b>' + money(totals.subtotal) + '</b></div>' +
        (totals.discount > 0 ? '<div class="row"><span>Discount (' + totals.discountPct + '%)</span><b>−' + money(totals.discount) + '</b></div>' : '') +
        '<div class="row"><span>Tax</span><b>' + money(totals.tax) + '</b></div>' +
        '<div class="row total"><span>Total</span><b>' + money(totals.total) + '</b></div>' +
        (cur !== base ? '<div class="row"><span>In ' + escapeHtml(base) + ' (FX ' + F.rateOf(state, cur) + ')</span><b>' + F.fmtMoney(F.toBase(totals.total, cur, state), base, loc) + '</b></div>' : '');
    }
    $$('[data-amount]').forEach(function (span) {
      var i = Number(span.getAttribute('data-amount'));
      var ln = totals.lines[i];
      span.textContent = ln ? money(ln.gross) : '—';
    });
    fitPreview();
  }

  function fitPreview() {
    var wrap = $('#preview-wrap');
    var sheet = $('#sheet-wrap .sheet');
    if (!wrap || !sheet) return;
    var available = wrap.clientWidth - 28;
    var scale = Math.min(1, Math.max(0.25, available / 794));
    sheet.style.zoom = scale;
  }

  /* ================================================================ *
   *  ACTIONS
   * ================================================================ */
  function markStatus(id, status) {
    var inv = findInvoice(id);
    if (!inv) return;
    inv.status = status;
    if (status === 'paid') inv.paidDate = F.todayISO();
    inv.updatedAt = new Date().toISOString();
    Store.save(state);
    toast(inv.number + ' → ' + F.statusLabel(inv), 'good');
    renderRoute();
  }

  function convertQuote(id) {
    var q = findInvoice(id);
    if (!q || q.type !== 'quote') return;
    q.status = 'accepted';
    var s = state.settings;
    var today = F.todayISO();
    var inv = JSON.parse(JSON.stringify(q));
    inv.id = Store.uid('inv');
    inv.type = 'invoice';
    inv.number = nextNumber('invoice');
    inv.status = 'draft';
    inv.paidDate = null;
    inv.issueDate = today;
    inv.dueDate = F.addDays(today, s.defaultTermsDays);
    inv.recurring = null;
    inv.items = inv.items.map(function (it) { it.id = Store.uid('li'); return it; });
    inv.terms = s.defaultTerms || inv.terms;
    inv.createdAt = new Date().toISOString();
    inv.updatedAt = new Date().toISOString();
    inv.fromQuote = q.number;
    state.invoices.push(inv);
    s.nextInvoiceNumber = (s.nextInvoiceNumber || 1001) + 1;
    Store.save(state);
    toast('Quote converted to ' + inv.number, 'good');
    location.hash = '#/editor?id=' + encodeURIComponent(inv.id);
  }

  function duplicateInvoice(inv) {
    var copy = JSON.parse(JSON.stringify(inv));
    copy.id = Store.uid(inv.type === 'quote' ? 'qte' : 'inv');
    copy.number = nextNumber(inv.type);
    copy.status = 'draft';
    copy.paidDate = null;
    copy.issueDate = F.todayISO();
    copy.dueDate = F.addDays(copy.issueDate, state.settings.defaultTermsDays || 30);
    copy.items = copy.items.map(function (it) { it.id = Store.uid('li'); return it; });
    copy.createdAt = new Date().toISOString();
    copy.updatedAt = new Date().toISOString();
    if (inv.type === 'invoice') state.settings.nextInvoiceNumber = (state.settings.nextInvoiceNumber || 1001) + 1;
    else state.settings.nextQuoteNumber = (state.settings.nextQuoteNumber || 101) + 1;
    state.invoices.push(copy);
    Store.save(state);
    toast('Duplicated as ' + copy.number, 'good');
    location.hash = '#/editor?id=' + encodeURIComponent(copy.id);
    if ((location.hash || '').indexOf(copy.id) !== -1) renderRoute();
  }

  function printDoc(id) {
    var inv = typeof id === 'string' ? findInvoice(id) : (editor && editor.inv);
    if (!inv) return;
    printRoot.innerHTML = Inv.renderSheet(inv, state, { print: true });
    global.print();
  }

  /* Shared dialog keyboard support: Escape closes, Tab is trapped inside the dialog,
     and focus returns to the control that opened it. */
  function modalKeyGuard(backdrop, onClose) {
    var previous = document.activeElement;
    function focusables() {
      return $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', backdrop)
        .filter(function (el) { return el.offsetParent !== null; });
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab') return;
      var list = focusables();
      if (!list.length) return;
      var first = list[0], last = list[list.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === backdrop)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', onKey, true);
    return function () {
      document.removeEventListener('keydown', onKey, true);
      if (previous && typeof previous.focus === 'function' && document.body.contains(previous)) {
        try { previous.focus(); } catch (e) { /* ignore */ }
      }
    };
  }

  function confirmDialog(title, message, okLabel, onOk) {
    var backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' +
      '<h2>' + escapeHtml(title) + '</h2><p style="color:var(--muted);margin:0 0 8px">' + escapeHtml(message) + '</p>' +
      '<div class="modal-actions"><button class="btn" data-cancel>Cancel</button><button class="btn btn-danger" data-ok>' + escapeHtml(okLabel) + '</button></div></div>';
    document.body.appendChild(backdrop);
    var detachKeys = modalKeyGuard(backdrop, function () { remove(); });
    function remove() { detachKeys(); if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop); }
    var cancelBtn = backdrop.querySelector('[data-cancel]');
    if (cancelBtn) setTimeout(function () { cancelBtn.focus(); }, 30);
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop || e.target.hasAttribute('data-cancel')) { remove(); return; }
      if (e.target.hasAttribute('data-ok')) { remove(); onOk(); }
    });
  }

  function handleViewClick(e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var action = el.getAttribute('data-action');
    var id = el.getAttribute('data-id');

    switch (action) {
      case 'export-invoices-csv':
        Exp.download('miren-invoices-' + Exp.stamp() + '.csv', '\uFEFF' + Exp.invoicesCSV(state), 'text/csv;charset=utf-8');
        toast('Invoices CSV exported', 'good'); break;
      case 'export-items-csv':
        Exp.download('miren-line-items-' + Exp.stamp() + '.csv', '\uFEFF' + Exp.lineItemsCSV(state), 'text/csv;charset=utf-8');
        toast('Line items CSV exported', 'good'); break;
      case 'export-clients-csv':
        Exp.download('miren-clients-' + Exp.stamp() + '.csv', '\uFEFF' + Exp.clientsCSV(state), 'text/csv;charset=utf-8');
        toast('Clients CSV exported', 'good'); break;
      case 'export-json':
        Exp.download('miren-finops-backup-' + Exp.stamp() + '.json', Store.exportJSON(state), 'application/json');
        toast('JSON backup exported', 'good'); break;
      case 'import-json':
        var fi = $('#import-file');
        if (fi) fi.click(); break;
      case 'reset-demo':
        confirmDialog('Reload sample workspace?', 'This replaces everything currently stored with the bundled demo data.', 'Reload sample', function () {
          state = Store.reset(); applyTheme(); toast('Sample workspace restored', 'good'); location.hash = '#/dashboard'; renderRoute();
        });
        break;
      case 'clear-all':
        confirmDialog('Clear all data?', 'All clients, invoices and settings in this browser will be removed.', 'Clear everything', function () {
          state = Store.clear(); applyTheme(); toast('All data cleared', 'good'); location.hash = '#/dashboard'; renderRoute();
        });
        break;
      case 'mark-paid':
        if (id) markStatus(id, 'paid');
        else if (editor) {
          editor.inv.status = 'paid'; editor.inv.paidDate = F.todayISO(); saveState();
          toast(editor.inv.number + ' marked as paid', 'good'); renderRoute();
        }
        break;
      case 'mark-sent':
        if (editor) { editor.inv.status = 'sent'; saveState(); toast(editor.inv.number + ' marked as sent', 'good'); renderRoute(); }
        break;
      case 'mark-accepted':
        if (editor) { editor.inv.status = 'accepted'; saveState(); toast(editor.inv.number + ' accepted', 'good'); renderRoute(); }
        else markStatus(id, 'accepted');
        break;
      case 'convert-quote':
        if (editor && editor.isNew) saveState();
        convertQuote(editor ? editor.inv.id : id);
        break;
      case 'duplicate-invoice':
        if (editor) { if (editor.isNew) saveState(); duplicateInvoice(editor.inv); }
        break;
      case 'delete-invoice':
        if (!editor) break;
        if (editor.isNew) { location.hash = '#/' + (editor.inv.type === 'quote' ? 'quotes' : 'invoices'); break; }
        confirmDialog('Delete ' + editor.inv.number + '?', 'This permanently removes the document from this browser.', 'Delete', function () {
          var idx = state.invoices.indexOf(editor.inv);
          if (idx !== -1) state.invoices.splice(idx, 1);
          var type = editor.inv.type;
          editor = null;
          Store.save(state);
          toast('Deleted', 'good');
          location.hash = '#/' + (type === 'quote' ? 'quotes' : 'invoices');
          renderRoute();
        });
        break;
      case 'print-doc': printDoc(id); break;
      case 'new-client': openClientModal(null); break;
      case 'edit-client': openClientModal(id); break;
      case 'delete-client':
        var used = state.invoices.some(function (i) { return i.clientId === id; });
        if (used) { toast('Cannot delete: this client has invoices or quotes', 'bad'); break; }
        confirmDialog('Delete client?', 'The client will be removed from your workspace.', 'Delete', function () {
          state.clients = state.clients.filter(function (c) { return c.id !== id; });
          Store.save(state); toast('Client deleted', 'good'); renderRoute();
        });
        break;
      case 'save-settings':
        var baseNote = collectSettings(); applyTheme(); Store.save(state);
        if (baseNote && baseNote.baseChanged) toast('Base currency → ' + baseNote.base + '. FX rates rebased — please verify them.', 'good');
        else toast('Settings saved', 'good');
        renderRoute(); break;
      default: break;
    }
  }

  /* ================================================================ *
   *  INIT
   * ================================================================ */
  function init() {
    view = document.getElementById('view');
    printRoot = document.getElementById('print-root');
    toastHost = document.getElementById('toast-host');

    applyTheme();

    /* Deep link to an invoice id: #/editor?id=... */
    window.addEventListener('hashchange', renderRoute);
    view.addEventListener('click', handleViewClick);

    var themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) themeBtn.addEventListener('click', toggleTheme);

    var gs = document.getElementById('global-search');
    if (gs) {
      gs.addEventListener('input', function () {
        listFilter.q = gs.value;
        listFilter.status = 'all';
        if (route.path === 'invoices' || route.path === 'quotes') renderRoute();
        else location.hash = '#/invoices';
      });
      gs.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); location.hash = '#/invoices'; }
      });
    }

    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(fitPreview, 150);
    });

    if (!location.hash) location.hash = '#/dashboard';
    renderRoute();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  NS.app = { refresh: renderRoute, state: function () { return state; } };
})(window);
