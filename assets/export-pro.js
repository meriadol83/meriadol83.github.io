/* CalcLab Export — shared Pro licence layer
   Used by /en/eu-gpsr-label-generator.html and /en/commercial-invoice-generator.html
   Licence keys are issued by Gumroad and verified against the public Licence API.
   Nothing is stored on a server: the key and the free-export counter live in this
   browser's localStorage only. */
(function () {
  'use strict';

  var PRODUCT_ID = 'GhhJMiVKMEjXvHJrqUjVhA==';
  var PRODUCT_URL = 'https://meriadol.gumroad.com/l/export-compliance-pro';
  var WHOP_URL = 'https://whop.com/miren-studio/export-pro-eu-gpsr-commercial-invoice-toolkit/';
  var STORE_KEY = 'calclabExportPro.v1';
  var COUNT_PREFIX = 'calclabExportCount.v1.';
  var FREE_LIMIT = 2;
  var RECHECK_MS = 7 * 24 * 60 * 60 * 1000;
  var VERIFY_URL = 'https://api.gumroad.com/v2/licenses/verify';

  /* ---------- storage ---------- */
  function read() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { return null; }
  }
  function write(obj) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(obj)); } catch (e) {}
  }
  function wipe() {
    try { localStorage.removeItem(STORE_KEY); } catch (e) {}
  }
  function lsGet(k, d) {
    try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; }
  }
  function lsSet(k, v) {
    try { localStorage.setItem(k, v); } catch (e) {}
  }

  /* ---------- state ---------- */
  function state() {
    var s = read();
    if (s && s.pro) return s;
    return null;
  }
  function isPro() { return !!state(); }

  function countFor(tool) {
    var n = parseInt(lsGet(COUNT_PREFIX + tool, '0'), 10);
    return isNaN(n) ? 0 : n;
  }
  function remaining(tool) {
    if (isPro()) return Infinity;
    return Math.max(0, FREE_LIMIT - countFor(tool));
  }

  /* ---------- licence verification ---------- */
  function verify(key) {
    var body = new URLSearchParams();
    body.set('product_id', PRODUCT_ID);
    body.set('license_key', key);
    body.set('increment_uses_count', 'false');
    return fetch(VERIFY_URL, { method: 'POST', body: body, headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data || data.success !== true) {
          return {
            ok: false,
            hard: true,
            message: (data && data.message) ? data.message : 'That key was not recognised by Gumroad.'
          };
        }
        var p = data.purchase || {};
        if (p.refunded) return { ok: false, hard: true, revoked: true, message: 'This licence was refunded, so Pro stays locked.' };
        if (p.chargebacked) return { ok: false, hard: true, revoked: true, message: 'This licence was charged back, so Pro stays locked.' };
        if (p.subscription_cancelled_at) return { ok: false, hard: true, revoked: true, message: 'This subscription was cancelled, so Pro stays locked.' };
        return { ok: true, key: key, email: p.email || '', product: (p.product_name || '') };
      })
      .catch(function () {
        return {
          ok: false,
          hard: false,
          message: 'Gumroad could not be reached. Check your connection and try again — a key you already unlocked on this browser keeps working offline.'
        };
      });
  }

  function unlock(key) {
    key = String(key || '').trim();
    if (!key) return Promise.resolve({ ok: false, message: 'Paste the licence key from your Gumroad receipt first.' });
    return verify(key).then(function (res) {
      if (res.ok) {
        write({ pro: true, key: res.key, email: res.email, verified: Date.now() });
        track('export_pro_unlock', { result: 'success' });
        refresh();
      } else {
        track('export_pro_unlock', { result: 'fail' });
      }
      return res;
    });
  }

  function relock() {
    wipe();
    refresh();
  }

  /* Re-check a stored key once a week. A refund or chargeback locks Pro again;
     a network error never does. */
  function recheck() {
    var s = state();
    if (!s || !s.verified || (Date.now() - s.verified) < RECHECK_MS) return;
    verify(s.key).then(function (res) {
      if (res.revoked) {
        wipe();
        refresh();
        return;
      }
      if (res.ok) write({ pro: true, key: s.key, email: res.email || s.email || '', verified: Date.now() });
    });
  }

  /* ---------- analytics ---------- */
  function track(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    } catch (e) {}
  }

  /* ---------- print gate ---------- */
  function print(tool, fn) {
    if (isPro()) {
      track('export_pdf', { tool: tool, plan: 'pro' });
      fn();
      return;
    }
    var left = remaining(tool);
    if (left <= 0) {
      track('export_limit', { tool: tool });
      openModal('limit');
      return;
    }
    lsSet(COUNT_PREFIX + tool, String(countFor(tool) + 1));
    track('export_pdf', { tool: tool, plan: 'free' });
    refresh();
    fn();
  }

  /* Pro-only features (JSON templates, batch tools …) */
  function gate(fn) {
    if (isPro()) { fn(); return true; }
    openModal('feature');
    return false;
  }

  /* ---------- UI ---------- */
  var modal = null;
  var lastFocus = null;
  var MODAL_CSS = ''
    + '.xp-backdrop{position:fixed;inset:0;z-index:9999;display:none;align-items:flex-start;justify-content:center;'
    + 'padding:6vh 16px;background:rgba(8,11,20,.62);backdrop-filter:blur(3px);overflow:auto}'
    + '.xp-backdrop.open{display:flex}'
    + '.xp-modal{width:100%;max-width:480px;background:var(--surface,#fff);color:var(--text,#14161c);'
    + 'border:1px solid var(--line,#e3e7f0);border-radius:16px;box-shadow:0 24px 60px -20px rgba(0,0,0,.45);padding:22px 22px 20px;position:relative}'
    + '.xp-modal h2{margin:0 0 6px;font-size:19px;line-height:1.35}'
    + '.xp-modal p{margin:0 0 12px;font-size:.9rem;line-height:1.6;color:var(--muted,#626c7f)}'
    + '.xp-close{position:absolute;top:10px;right:10px;border:0;background:transparent;color:var(--muted,#626c7f);font-size:22px;line-height:1;cursor:pointer;padding:4px}'
    + '.xp-in{width:100%;padding:11px 12px;border:1px solid var(--line,#e3e7f0);border-radius:10px;font:inherit;font-size:.95rem;'
    + 'background:var(--surface-2,#f3f5fa);color:var(--text,#14161c);letter-spacing:.02em}'
    + '.xp-lbl{display:block;font-size:.76rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted,#626c7f);margin:0 0 6px}'
    + '.xp-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;align-items:center}'
    + '.xp-status{min-height:1.3em;margin-top:10px;font-size:.84rem;line-height:1.5;color:var(--muted,#626c7f)}'
    + '.xp-status.err{color:#c0392b}'
    + '.xp-status.ok{color:#0d9f6e}'
    + '.xp-buy{display:block;margin-top:14px;padding:12px 14px;border-radius:11px;border:1px dashed var(--line,#e3e7f0);'
    + 'background:var(--surface-2,#f3f5fa);font-size:.86rem;line-height:1.6}'
    + '.xp-buy b{font-size:.95rem}'
    + '.xp-pro{display:none}'
    + '.xp-pro.show{display:block}'
    + 'body.is-pro .xp-free-only{display:none}'
    + '.xp-brandfooter{display:block;margin-top:10px;font-size:8pt;line-height:1.4;color:#8a90a0;text-align:center;border-top:1px solid #dfe3ec;padding-top:4px}'
    + 'body.is-pro .xp-brandfooter{display:none}'
    + '.xp-hdrbtn{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:999px;'
    + 'border:1px solid var(--line,#e3e7f0);background:var(--surface,#fff);color:var(--text,#14161c);'
    + 'font:inherit;font-size:.8rem;font-weight:700;cursor:pointer;white-space:nowrap}'
    + '.xp-hdrbtn:hover{border-color:var(--brand,#3b5bfd);color:var(--brand-strong,#2b45d6)}'
    + '.xp-hdrbtn.pro{border-color:#0d9f6e;color:#0d9f6e}'
    + '@media print{.xp-backdrop,.xp-hdrbtn{display:none!important}}';

  function injectCss() {
    if (document.getElementById('xp-css')) return;
    var st = document.createElement('style');
    st.id = 'xp-css';
    st.textContent = MODAL_CSS;
    document.head.appendChild(st);
  }

  function el(tag, attrs, html) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, attrs[k]);
    if (html != null) n.innerHTML = html;
    return n;
  }

  function buildModal() {
    if (modal) return modal;
    injectCss();
    modal = el('div', { class: 'xp-backdrop no-print', id: 'xp-modal', role: 'presentation' });
    modal.innerHTML = ''
      + '<div class="xp-modal" role="dialog" aria-modal="true" aria-labelledby="xp-title">'
      + '  <button type="button" class="xp-close" id="xp-close" aria-label="Close">&times;</button>'
      + '  <div class="xp-free" id="xp-free">'
      + '    <h2 id="xp-title">Unlock Export Pro — $19 one time, or $9/month</h2>'
      + '    <p id="xp-lead">Enter the licence key from your Gumroad receipt. One key unlocks both the EU GPSR label generator and the commercial invoice generator on this browser: unlimited PDF exports, no footer branding, and JSON template save/load.</p>'
      + '    <label class="xp-lbl" for="xp-key">Licence key</label>'
      + '    <input class="xp-in" id="xp-key" type="text" autocomplete="off" spellcheck="false" placeholder="XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX">'
      + '    <div class="xp-row">'
      + '      <button type="button" class="btn btn-primary" id="xp-unlock">Unlock</button>'
      + '      <a class="btn" id="xp-buy" href="' + PRODUCT_URL + '" target="_blank" rel="noopener">Get a key — $19 one time</a>'
      + '      <a class="btn" id="xp-whop" href="' + WHOP_URL + '" target="_blank" rel="noopener">Subscribe — $9/mo · 3-day free trial</a>'
      + '    </div>'
      + '    <div class="xp-status" id="xp-status" role="status" aria-live="polite"></div>'
      + '    <div class="xp-buy"><b>What $19 buys:</b> unlimited label and invoice PDFs, the safety information sheet, and saved templates for repeat SKUs. Free use stays free — 2 PDF exports per tool, with a small footer.<br><b>Or on Whop — $9/month, 3-day free trial:</b> the same two generators as unlocked offline HTML files plus a quick-start PDF, downloaded from the membership. <a href="' + WHOP_URL + '" target="_blank" rel="noopener">Open the Whop plan</a></div>'
      + '  </div>'
      + '  <div class="xp-pro" id="xp-probox">'
      + '    <h2>Export Pro is active</h2>'
      + '    <p id="xp-proinfo"></p>'
      + '    <div class="xp-row">'
      + '      <button type="button" class="btn" id="xp-relock">Remove key from this browser</button>'
      + '    </div>'
      + '    <div class="xp-status" id="xp-prostatus" role="status" aria-live="polite"></div>'
      + '  </div>'
      + '</div>';
    document.body.appendChild(modal);

    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    modal.querySelector('#xp-close').addEventListener('click', closeModal);
    modal.querySelector('#xp-unlock').addEventListener('click', doUnlock);
    modal.querySelector('#xp-relock').addEventListener('click', function () {
      relock();
      modal.querySelector('#xp-prostatus').textContent = 'Removed. Free limits apply again on this browser.';
      setTimeout(function () { renderModal(); }, 1200);
    });
    modal.querySelector('#xp-key').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); doUnlock(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('open')) closeModal();
    });
    return modal;
  }

  function doUnlock() {
    var input = modal.querySelector('#xp-key');
    var status = modal.querySelector('#xp-status');
    var btn = modal.querySelector('#xp-unlock');
    var key = input.value.trim();
    if (!key) {
      status.className = 'xp-status err';
      status.textContent = 'Paste the licence key from your Gumroad receipt first.';
      input.focus();
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Checking…';
    status.className = 'xp-status';
    status.textContent = 'Checking the key with Gumroad…';
    unlock(key).then(function (res) {
      btn.disabled = false;
      btn.textContent = 'Unlock';
      if (res.ok) {
        status.className = 'xp-status ok';
        status.textContent = 'Unlocked. Pro is active on this browser.';
        input.value = '';
        renderModal();
      } else {
        status.className = 'xp-status err';
        status.textContent = res.message;
      }
    });
  }

  function renderModal() {
    var pro = isPro();
    modal.querySelector('#xp-free').style.display = pro ? 'none' : 'block';
    modal.querySelector('#xp-probox').classList.toggle('show', pro);
    if (pro) {
      var s = state() || {};
      var when = s.verified ? new Date(s.verified).toLocaleDateString() : '—';
      modal.querySelector('#xp-proinfo').textContent =
        'Unlimited PDF exports and templates are on for this browser' +
        (s.email ? ' (licence ' + s.email + ')' : '') + '. Last checked with Gumroad: ' + when + '.';
    }
  }

  function openModal(reason) {
    buildModal();
    renderModal();
    var lead = modal.querySelector('#xp-lead');
    if (reason === 'limit') {
      lead.textContent = 'You have used the 2 free PDF exports for this tool on this browser. Enter your licence key to keep exporting, or get a key for $19 — it unlocks both generators forever.';
    } else if (reason === 'feature') {
      lead.textContent = 'Saved templates are part of Export Pro. Enter your licence key to switch them on, or get a key for $19.';
    } else {
      lead.textContent = 'Enter the licence key from your Gumroad receipt. One key unlocks both the EU GPSR label generator and the commercial invoice generator on this browser: unlimited PDF exports, no footer branding, and JSON template save/load.';
    }
    lastFocus = document.activeElement;
    modal.classList.add('open');
    setTimeout(function () {
      var inp = modal.querySelector('#xp-key');
      if (inp && modal.querySelector('#xp-free').style.display !== 'none') inp.focus();
    }, 30);
  }

  function closeModal() {
    if (!modal) return;
    modal.classList.remove('open');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function headerButton() {
    var head = document.querySelector('.header-inner');
    if (!head || document.getElementById('xp-hdr')) return;
    var btn = el('button', { type: 'button', class: 'xp-hdrbtn no-print', id: 'xp-hdr' });
    btn.addEventListener('click', function () { openModal(); });
    var theme = head.querySelector('.theme-toggle');
    if (theme) head.insertBefore(btn, theme); else head.appendChild(btn);
  }

  function quotaLabel(tool) {
    var nodes = document.querySelectorAll('[data-quota="' + tool + '"]');
    if (!nodes.length) return;
    var text;
    if (isPro()) text = 'Pro · unlimited exports';
    else {
      var left = remaining(tool);
      text = left > 0
        ? left + ' of ' + FREE_LIMIT + ' free PDF exports left on this browser'
        : 'Free exports used up — unlock Pro to keep printing';
    }
    Array.prototype.forEach.call(nodes, function (n) { n.textContent = text; });
  }

  var TOOLS = ['gpsr', 'cinvoice'];

  function refresh() {
    var pro = isPro();
    document.body.classList.toggle('is-pro', pro);
    var btn = document.getElementById('xp-hdr');
    if (btn) {
      btn.className = 'xp-hdrbtn no-print' + (pro ? ' pro' : '');
      btn.innerHTML = pro ? '★ Pro' : 'Unlock Pro';
      btn.setAttribute('title', pro ? 'Export Pro is active on this browser' : 'Unlock Pro with a Gumroad licence key');
    }
    TOOLS.forEach(quotaLabel);
    if (modal && modal.classList.contains('open')) renderModal();
  }

  /* ---------- boot ---------- */
  function boot() {
    injectCss();
    headerButton();
    refresh();
    recheck();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.ExportPro = {
    isPro: isPro,
    print: print,
    gate: gate,
    open: openModal,
    close: closeModal,
    unlock: unlock,
    relock: relock,
    remaining: remaining,
    refresh: refresh,
    productUrl: PRODUCT_URL,
    whopUrl: WHOP_URL
  };
})();
