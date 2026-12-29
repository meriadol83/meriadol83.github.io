/*!
 * Miren FinOps & Invoice Studio — store.js
 * LocalStorage persistence, schema versioning, sample data and JSON import/export.
 * Zero dependencies. Works from file://, static hosting or any web app.
 */
(function (global) {
  'use strict';

  var NS = (global.Miren = global.Miren || {});
  var STORAGE_SLOT = 'miren.finops.v1';
  var SCHEMA_VERSION = 1;

  /* Exchange rates: 1 unit of the currency expressed in the base currency (USD). */
  var DEFAULT_CURRENCIES = {
    USD: { name: 'US Dollar', symbol: '$', rateToBase: 1 },
    EUR: { name: 'Euro', symbol: '€', rateToBase: 1.09 },
    GBP: { name: 'British Pound', symbol: '£', rateToBase: 1.27 },
    JPY: { name: 'Japanese Yen', symbol: '¥', rateToBase: 0.0064 },
    KRW: { name: 'Korean Won', symbol: '₩', rateToBase: 0.00072 },
    CAD: { name: 'Canadian Dollar', symbol: 'CA$', rateToBase: 0.73 },
    AUD: { name: 'Australian Dollar', symbol: 'A$', rateToBase: 0.66 },
    CHF: { name: 'Swiss Franc', symbol: 'CHF', rateToBase: 1.13 },
    SGD: { name: 'Singapore Dollar', symbol: 'S$', rateToBase: 0.74 },
    INR: { name: 'Indian Rupee', symbol: '₹', rateToBase: 0.012 },
    SEK: { name: 'Swedish Krona', symbol: 'kr', rateToBase: 0.095 },
    AED: { name: 'UAE Dirham', symbol: 'AED', rateToBase: 0.272 },
    BRL: { name: 'Brazilian Real', symbol: 'R$', rateToBase: 0.19 },
    MXN: { name: 'Mexican Peso', symbol: 'MX$', rateToBase: 0.056 }
  };

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function isoOf(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function shiftDate(base, days) {
    var d = new Date(base.getTime());
    d.setDate(d.getDate() - days);
    return d;
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function defaultSettings() {
    var year = new Date().getFullYear();
    return {
      company: {
        name: 'Miren Studio',
        initials: 'M',
        email: 'billing@mirenstudio.example',
        phone: '+1 (415) 555-0134',
        address: '2261 Market Street, Suite 4410\nSan Francisco, CA 94114\nUnited States',
        taxId: 'US EIN 88-1234567'
      },
      baseCurrency: 'USD',
      currencies: clone(DEFAULT_CURRENCIES),
      defaultTaxRate: 0,
      defaultTermsDays: 30,
      defaultNotes: 'Thank you for your business. Payment is due within the terms above.',
      defaultTerms: 'Bank transfer or card. Late payments accrue 1.5% interest per month where permitted by law.',
      invoicePrefix: 'INV-' + year + '-',
      nextInvoiceNumber: 1001,
      quotePrefix: 'QTE-' + year + '-',
      nextQuoteNumber: 101,
      theme: 'dark',
      accent: '#4f7cff',
      locale: 'en-US'
    };
  }

  /* ------------------------------------------------------------------ *
   *  Sample workspace — dates are relative to "today" so the dashboard   *
   *  always shows a live 12-month window on first launch.                *
   * ------------------------------------------------------------------ */
  function sampleData() {
    var now = new Date();
    now.setHours(12, 0, 0, 0);
    var settings = defaultSettings();

    var clients = [
      { id: 'c1', name: 'Northwind Analytics', contact: 'Priya Raman', email: 'billing@northwind-analytics.io', address: '440 Market Street, Suite 900\nSan Francisco, CA 94105\nUnited States', taxId: 'EIN 47-2201938', currency: 'USD', notes: 'Monthly analytics platform retainer. Net 14.' },
      { id: 'c2', name: 'Bluepeak Logistics', contact: 'Daniel Cho', email: 'ap@bluepeaklogistics.com', address: '1180 Wilshire Blvd\nLos Angeles, CA 90017\nUnited States', taxId: 'EIN 95-3810442', currency: 'USD', notes: 'Project based. Purchase order required on invoices.' },
      { id: 'c3', name: 'Lumen Health Labs', contact: 'Dr. Sofia Alvarez', email: 'finance@lumenhealth.co', address: '22 Innovation Way\nBoston, MA 02210\nUnited States', taxId: 'EIN 84-6612097', currency: 'USD', notes: 'Compliance review takes 5 business days.' },
      { id: 'c4', name: 'Kestrel Robotics', contact: 'Min-jae Park', email: 'accounts@kestrelrobotics.kr', address: '152 Teheran-ro, Gangnam-gu\nSeoul 06236\nSouth Korea', taxId: '123-45-67890', currency: 'KRW', notes: 'Telemetry dashboard retainer, VAT 10%.' },
      { id: 'c5', name: 'Orbital Retail Group', contact: 'Hannah Weber', email: 'billing@orbitalretail.de', address: 'Friedrichstrasse 95\n10117 Berlin\nGermany', taxId: 'DE 291 774 015', currency: 'EUR', notes: 'EU retail analytics retainer, MwSt 19%.' },
      { id: 'c6', name: 'Fjord & Field Studio', contact: 'Elias Nordmann', email: 'studio@fjordfield.no', address: 'Storgata 12\n0155 Oslo\nNorway', taxId: 'NO 918 442 771 MVA', currency: 'EUR', notes: 'Design studio partner — invoices in EUR.' },
      { id: 'c7', name: 'Cobalt Fintech', contact: 'Amara Okafor', email: 'ops@cobaltfintech.co.uk', address: '20 Finsbury Circus\nLondon EC2M 7EB\nUnited Kingdom', taxId: 'GB 421 8836 09', currency: 'GBP', notes: 'Payments ops dashboard retainer, VAT 20%.' },
      { id: 'c8', name: 'Tidewater Media', contact: 'Lucas Martin', email: 'accounts@tidewatermedia.ca', address: '400 Rue Saint-Jacques\nMontreal, QC H2Y 1S1\nCanada', taxId: 'GST/HST 81234 5678 RT0001', currency: 'CAD', notes: 'GST 5%.' },
      { id: 'c9', name: 'Sakura Cloud KK', contact: 'Yuki Tanaka', email: 'keiri@sakuracloud.jp', address: 'Shibuya 2-24-12\nTokyo 150-0002\nJapan', taxId: 'T7011001123456', currency: 'JPY', notes: 'Cloud cost dashboard retainer, 10% consumption tax.' },
      { id: 'c10', name: 'Atlas Ventures', contact: 'Grace Miller', email: 'finance@atlasventures.vc', address: '500 7th Avenue\nNew York, NY 10018\nUnited States', taxId: 'EIN 13-7749021', currency: 'USD', notes: 'Investor reporting projects.' }
    ];

    /* [type, clientId, daysAgoIssued, termDays, status, paidDaysAgo|null, currency, recurring|null, discountPct, items[[desc,qty,rate,tax%]], notes?] */
    var rows = [
      ['invoice', 'c2', 345, 30, 'paid', 322, 'USD', null, 0, [['Data pipeline discovery workshop', 1, 3200, 8.25]]],
      ['invoice', 'c10', 330, 30, 'paid', 312, 'USD', null, 0, [['Q3 growth dashboard build', 1, 5400, 0], ['Data source connectors', 3, 350, 0]]],
      ['invoice', 'c1', 315, 14, 'paid', 310, 'USD', 'monthly', 0, [['Analytics platform retainer', 1, 4800, 0]]],
      ['invoice', 'c5', 300, 21, 'paid', 288, 'EUR', 'monthly', 0, [['EU retail analytics retainer', 1, 3200, 19]]],
      ['invoice', 'c4', 285, 21, 'paid', 279, 'KRW', 'monthly', 0, [['Robotics telemetry dashboard retainer', 1, 6200000, 10]]],
      ['invoice', 'c3', 270, 30, 'paid', 258, 'USD', null, 0, [['HIPAA-ready reporting module', 1, 6800, 0], ['Security review support', 6, 200, 0]]],
      ['invoice', 'c1', 255, 14, 'paid', 251, 'USD', 'monthly', 0, [['Analytics platform retainer', 1, 4800, 0]]],
      ['invoice', 'c7', 240, 21, 'paid', 232, 'GBP', 'monthly', 0, [['Payments ops dashboard retainer', 1, 2400, 20]]],
      ['invoice', 'c9', 225, 30, 'paid', 219, 'JPY', 'monthly', 0, [['Cloud cost dashboard retainer', 1, 480000, 10]]],
      ['invoice', 'c6', 210, 21, 'paid', 195, 'EUR', null, 5, [['Brand finance microsite', 1, 2200, 19], ['Quote builder customisation', 1, 900, 19]]],
      ['invoice', 'c1', 195, 14, 'paid', 191, 'USD', 'monthly', 0, [['Analytics platform retainer', 1, 4800, 0]]],
      ['invoice', 'c8', 180, 30, 'paid', 166, 'CAD', null, 0, [['Client portal UX audit & prototype', 1, 3900, 5]]],
      ['invoice', 'c5', 165, 21, 'paid', 158, 'EUR', 'monthly', 0, [['EU retail analytics retainer', 1, 3200, 19]]],
      ['invoice', 'c4', 150, 21, 'paid', 145, 'KRW', 'monthly', 0, [['Robotics telemetry dashboard retainer', 1, 6200000, 10]]],
      ['invoice', 'c2', 135, 30, 'paid', 121, 'USD', null, 0, [['Warehouse margin analytics sprint', 1, 4600, 8.25], ['Executive readout deck', 2, 400, 8.25]]],
      ['invoice', 'c1', 120, 14, 'paid', 116, 'USD', 'monthly', 0, [['Analytics platform retainer', 1, 4800, 0]]],
      ['invoice', 'c7', 105, 21, 'paid', 98, 'GBP', 'monthly', 0, [['Payments ops dashboard retainer', 1, 2400, 20]]],
      ['invoice', 'c3', 90, 30, 'paid', 76, 'USD', null, 0, [['Rx billing reconciliation module', 1, 7400, 0]]],
      ['invoice', 'c9', 75, 30, 'paid', 70, 'JPY', 'monthly', 0, [['Cloud cost dashboard retainer', 1, 480000, 10]]],
      ['invoice', 'c1', 60, 14, 'paid', 55, 'USD', 'monthly', 0, [['Analytics platform retainer', 1, 4800, 0]]],
      ['invoice', 'c5', 45, 21, 'paid', 37, 'EUR', 'monthly', 0, [['EU retail analytics retainer', 1, 3200, 19]]],
      ['invoice', 'c10', 40, 30, 'paid', 28, 'USD', null, 0, [['Investor reporting portal — phase 1', 1, 6800, 0]]],
      ['invoice', 'c4', 36, 30, 'sent', null, 'KRW', 'monthly', 0, [['Robotics telemetry dashboard retainer', 1, 6200000, 10]]],
      ['invoice', 'c8', 33, 30, 'sent', null, 'CAD', null, 0, [['Tidewater media kit dashboard', 1, 2600, 5]]],
      ['invoice', 'c7', 25, 21, 'paid', 19, 'GBP', 'monthly', 0, [['Payments ops dashboard retainer', 1, 2400, 20]]],
      ['invoice', 'c1', 18, 14, 'paid', 13, 'USD', 'monthly', 0, [['Analytics platform retainer', 1, 4800, 0]]],
      ['invoice', 'c5', 12, 21, 'sent', null, 'EUR', 'monthly', 0, [['EU retail analytics retainer', 1, 3200, 19]]],
      ['invoice', 'c4', 8, 21, 'sent', null, 'KRW', 'monthly', 0, [['Robotics telemetry dashboard retainer', 1, 6200000, 10]]],
      ['invoice', 'c7', 6, 21, 'sent', null, 'GBP', 'monthly', 0, [['Payments ops dashboard retainer', 1, 2400, 20]]],
      ['invoice', 'c1', 5, 14, 'paid', 2, 'USD', 'monthly', 0, [['Analytics platform retainer', 1, 4800, 0], ['Ad-hoc dashboard requests (5 h)', 5, 160, 0]]],
      ['invoice', 'c9', 3, 30, 'sent', null, 'JPY', 'monthly', 0, [['Cloud cost dashboard retainer', 1, 480000, 10]]],
      ['invoice', 'c6', 2, 21, 'sent', null, 'EUR', null, 0, [['Nordic price list microsite', 1, 1400, 19]]],
      ['invoice', 'c2', 1, 30, 'draft', null, 'USD', null, 0, [['Realtime inventory alerts add-on', 1, 1800, 8.25], ['Integration support hours', 3, 150, 8.25]]],
      ['invoice', 'c3', 0, 30, 'draft', null, 'USD', null, 0, [['Q4 compliance report add-on', 4, 450, 0]]],

      ['quote', 'c2', 80, 30, 'accepted', null, 'USD', null, 0, [['Point-of-sale margin dashboard', 1, 3100, 8.25]]],
      ['quote', 'c6', 50, 30, 'sent', null, 'EUR', null, 0, [['Nordic storefront margin dashboard', 1, 3100, 19]]],
      ['quote', 'c2', 55, 30, 'accepted', null, 'USD', null, 0, [['FY27 analytics roadmap & dashboard rebuild', 1, 8500, 0]]],
      ['quote', 'c3', 28, 30, 'sent', null, 'USD', null, 0, [['Patient billing portal — phase 2', 1, 9200, 0]]],
      ['quote', 'c10', 21, 28, 'sent', null, 'USD', null, 0, [['LP quarterly reporting automation', 1, 5400, 0]]],
      ['quote', 'c8', 14, 30, 'draft', null, 'CAD', null, 0, [['Multi-language invoice kit customisation', 1, 1600, 5], ['Staff training workshop', 2, 450, 5]]],
      ['quote', 'c9', 45, 14, 'sent', null, 'JPY', null, 0, [['Cloud cost allocation dashboard — phase 2', 1, 980000, 10]]]
    ];

    var invoices = [];
    var invNo = 1001;
    var quoteNo = 101;

    rows.forEach(function (r) {
      var type = r[0];
      var issue = shiftDate(now, r[2]);
      var due = shiftDate(issue, -r[3]); // due = issue + termDays
      var inv = {
        id: uid(type === 'invoice' ? 'inv' : 'qte'),
        type: type,
        number: (type === 'invoice' ? settings.invoicePrefix : settings.quotePrefix) + (type === 'invoice' ? invNo++ : quoteNo++),
        clientId: r[1],
        issueDate: isoOf(issue),
        dueDate: isoOf(due),
        status: r[4],
        paidDate: r[5] === null ? null : isoOf(shiftDate(now, r[5])),
        currency: r[6],
        recurring: r[7],
        discountPct: r[8],
        items: r[9].map(function (it) {
          return { id: uid('li'), description: it[0], qty: it[1], rate: it[2], taxRate: it[3] };
        }),
        notes: r[8] > 0 ? 'Discount of ' + r[8] + '% applied for multi-item engagement.' : '',
        terms: type === 'invoice'
          ? 'Payment due within ' + r[3] + ' days by bank transfer or card. Late payments accrue 1.5% interest per month where permitted by law.'
          : 'Quote valid for ' + r[3] + ' days from the issue date. 50% deposit due on acceptance.',
        createdAt: isoOf(issue) + 'T09:00:00.000Z',
        updatedAt: isoOf(issue) + 'T09:00:00.000Z'
      };
      invoices.push(inv);
    });

    settings.nextInvoiceNumber = invNo;
    settings.nextQuoteNumber = quoteNo;

    return {
      version: SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      settings: settings,
      clients: clients,
      invoices: invoices
    };
  }

  /* ------------------------------------------------------------------ */

  function safeId(id, prefix) {
    var s = String(id === undefined || id === null ? '' : id);
    return /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : uid(prefix || 'id');
  }

  function uniqueSafeId(id, prefix, seen) {
    var nid = safeId(id, prefix);
    if (seen[nid]) nid = uid(prefix);
    seen[nid] = true;
    return nid;
  }

  /* Imported / stored IDs are only trusted when they are plain [A-Za-z0-9_-] tokens.
     Anything else is regenerated, so a crafted backup JSON can never break out of an
     HTML attribute (DOM XSS) later. */
  function normalize(raw) {
    var base = sampleDataEmpty();
    if (!raw || typeof raw !== 'object') return base;
    var out = {
      version: SCHEMA_VERSION,
      savedAt: raw.savedAt || new Date().toISOString(),
      settings: Object.assign({}, base.settings, raw.settings || {}),
      clients: Array.isArray(raw.clients) ? raw.clients : [],
      invoices: Array.isArray(raw.invoices) ? raw.invoices : []
    };
    out.settings.company = Object.assign({}, base.settings.company, (raw.settings && raw.settings.company) || {});
    out.settings.currencies = Object.assign({}, DEFAULT_CURRENCIES, (raw.settings && raw.settings.currencies) || {});

    var seenClients = {}, clientIdMap = {}, seenInvoices = {}, seenItems = {};
    out.clients = out.clients.map(function (c) {
      var client = Object.assign({}, c);
      var oldId = String(client.id === undefined || client.id === null ? '' : client.id);
      var nid = uniqueSafeId(oldId, 'c', seenClients);
      if (oldId && oldId !== nid) clientIdMap[oldId] = nid;
      client.id = nid;
      return client;
    });

    out.invoices = out.invoices.map(function (inv) {
      var oldInvId = String(inv.id === undefined || inv.id === null ? '' : inv.id);
      var nid = uniqueSafeId(oldInvId, 'inv', seenInvoices);
      var rawClientId = String(inv.clientId === undefined || inv.clientId === null ? '' : inv.clientId);
      var rec = Object.assign({
        id: nid, type: 'invoice', number: '', clientId: '', issueDate: isoOf(new Date()),
        dueDate: isoOf(new Date()), status: 'draft', paidDate: null, currency: out.settings.baseCurrency,
        recurring: null, discountPct: 0, items: [], notes: '', terms: '', createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }, inv, {
        id: nid,
        clientId: clientIdMap[rawClientId] || (seenClients[rawClientId] ? rawClientId : ''),
        discountPct: Number(inv.discountPct) || 0,
        items: (inv.items || []).map(function (it) {
          return {
            id: uniqueSafeId(it.id, 'li', seenItems),
            description: it.description || '',
            qty: Number(it.qty) || 0,
            rate: Number(it.rate) || 0,
            taxRate: Number(it.taxRate) || 0
          };
        })
      });
      /* Only the documented stored statuses are kept; expired / overdue are derived at read time. */
      if (rec.type === 'quote') {
        if (rec.status === 'expired') rec.status = 'sent';
        else if (['draft', 'sent', 'accepted', 'declined'].indexOf(rec.status) === -1) rec.status = 'draft';
      } else {
        if (rec.status === 'overdue') rec.status = 'sent';
        else if (['draft', 'sent', 'paid', 'void'].indexOf(rec.status) === -1) rec.status = 'draft';
      }
      return rec;
    });
    return out;
  }

  function sampleDataEmpty() {
    return { version: SCHEMA_VERSION, savedAt: new Date().toISOString(), settings: defaultSettings(), clients: [], invoices: [] };
  }

  var listeners = [];

  function emit() {
    listeners.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
  }

  var Store = {
    STORAGE_SLOT: STORAGE_SLOT,
    DEFAULT_CURRENCIES: DEFAULT_CURRENCIES,
    uid: uid,
    clone: clone,
    isoOf: isoOf,

    load: function () {
      try {
        var raw = global.localStorage.getItem(STORAGE_SLOT);
        if (!raw) {
          var seeded = sampleData();
          try { global.localStorage.setItem(STORAGE_SLOT, JSON.stringify(seeded)); } catch (e) { /* private mode */ }
          return seeded;
        }
        return normalize(JSON.parse(raw));
      } catch (e) {
        console.warn('Miren FinOps: could not read saved data, falling back to sample data.', e);
        return sampleData();
      }
    },

    save: function (state) {
      state.savedAt = new Date().toISOString();
      try {
        global.localStorage.setItem(STORAGE_SLOT, JSON.stringify(state));
      } catch (e) {
        console.warn('Miren FinOps: storage is unavailable; changes stay in memory only.', e);
      }
      emit();
      return state;
    },

    reset: function () {
      var seeded = sampleData();
      Store.save(seeded);
      return seeded;
    },

    clear: function () {
      var empty = sampleDataEmpty();
      Store.save(empty);
      return empty;
    },

    importJSON: function (text) {
      var parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.invoices) || !Array.isArray(parsed.clients)) {
        throw new Error('Not a Miren FinOps backup file (missing clients/invoices arrays).');
      }
      var state = normalize(parsed);
      Store.save(state);
      return state;
    },

    exportJSON: function (state) {
      return JSON.stringify(state, null, 2);
    },

    sample: sampleData,
    empty: sampleDataEmpty,

    subscribe: function (fn) {
      listeners.push(fn);
      return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
    }
  };

  NS.Store = Store;
})(window);
