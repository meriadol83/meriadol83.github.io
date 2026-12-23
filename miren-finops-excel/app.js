/* Miren FinOps & Invoice for Microsoft Excel — task pane UI (app.js)
 * Ported from the Google Sheets add-on sidebar script (SidebarScript.html).
 * Talks only to `S.api` (MirenServices.createApi(workbook)) — no google.script.run.
 */
(function (global) {
  'use strict';

  var C = global.MirenCore;

  var S = {
    api: null,
    boot: null,
    lang: 'ko',
    tab: 'dashboard',
    inv: null,
    margin: null,
    justCreated: null,
    toastTimer: null
  };

  var T = {
    ko: {
      loading: '불러오는 중…',
      appSub: 'Excel용 청구서 · 마진',
      tabDashboard: '대시보드', tabInvoice: '청구서', tabMargin: '마진 계산', tabSettings: '설정',
      save: '저장', saved: '저장했습니다',
      processing: '처리 중…',
      setupTitle: 'Miren FinOps 시작하기',
      setupLead: '현재 통합 문서 안에 설정 시트와 청구서 원장을 만듭니다. 데이터는 이 파일을 벗어나지 않습니다.',
      setupP1: '대시보드 — 청구·입금·미수·연체·에이징·월별 추이·상위 거래처·마진',
      setupP2: '청구서/견적서 빌더 — 인쇄용 A4 시트를 라이브 수식으로 생성',
      setupP3: '마진·세금 계산기 — 부가세, 3.3% 원천징수, 시간당 단가',
      setupP4: '설정 — 사업자 정보, 입금 계좌, 통화, 세율, 번호 규칙',
      setupCreate: '워크스페이스 만들기',
      setupSample: '샘플 데이터로 체험하기',
      setupNote: '샘플은 언제든 원장 시트에서 지울 수 있습니다. 이 애드인은 현재 Excel 통합 문서만 읽고 쓰며 외부로 아무것도 전송하지 않습니다.',
      dashTitle: '대시보드',
      kpiBilled: '청구 총액', kpiCollected: '입금 완료', kpiOutstanding: '미수금', kpiOverdue: '연체',
      monthlyTitle: '최근 6개월', legBilled: '청구', legCollected: '입금',
      agingTitle: '미수 에이징', agingCurrent: '미도래', aging30: '1–30일', aging60: '31–60일', aging90: '61–90일', aging90p: '90일+',
      topClients: '상위 거래처', topEmpty: '거래처 데이터 없음',
      recentTitle: '최근 기록', noRecords: '아직 기록이 없습니다. "청구서" 탭에서 첫 청구서를 만들어 보거나, 설정에서 샘플 데이터를 불러오세요.',
      summaryBtn: '월별 요약 시트 만들기', summaryDone: 'Miren Summary 시트를 생성했습니다',
      markPaid: '입금 확인', undoPaid: '되돌리기', openSheet: '열기',
      convertQuote: '청구서로 변환', quoteConverted: '견적서를 청구서로 변환했습니다',
      statusPaid: '입금', statusUnpaid: '미수', statusOverdue: '연체', statusQuote: '견적', statusVoid: '취소',
      unpaidCnt: '미수 건수', avgDays: '평균 회수일', marginLabel: '매출총이익', dayUnit: '일',
      invoiceTitle: '청구서 · 견적서',
      typeInvoice: '청구서', typeQuote: '견적서',
      client: '거래처 / 받는 분', clientEmail: '거래처 이메일 (선택)',
      issueDate: '발행일', dueDate: '지급기한', currency: '통화',
      items: '품목', itemDesc: '설명', itemQty: '수량', itemUnit: '단가', itemCost: '원가',
      addItem: '+ 품목 추가', itemLimit: '무료 플랜은 최대 5개 품목입니다. Pro로 무제한 사용.',
      discountPct: '할인 %', taxRate: '세율 %', notes: '비고 / 결제 조건',
      subtotal: '소계', discount: '할인', tax: '부가세', total: '합계',
      createInvoice: '청구서 만들기', createQuote: '견적서 만들기', creating: '생성 중…',
      createdTitle: '문서가 생성되었습니다', createdBody: '시트', createdHint: 'A4 인쇄: 파일 → 인쇄 → 현재 시트',
      createAnother: '새로 작성', goSheet: '시트로 이동',
      fillClient: '거래처 이름을 입력하세요', fillItem: '품목 설명을 입력하세요', fillQty: '수량은 0보다 커야 합니다',
      marginTitle: '마진 · 세금 계산기',
      mLabel: '프로젝트 이름 (선택)', mLabelPh: '예: 12월 브랜딩 프로젝트',
      mRevenue: '매출 (청구 금액)', mCost: '원가 (외주·재료·수수료)', mVatMode: '부가세 포함 여부',
      mVatIncluded: '부가세 포함', mVatExcl: '별도', mVatRate: '부가세율 %', mWithholding: '3.3% 원천징수 (프리랜서)',
      mHours: '투입 시간', mHoursHint: '시간당 단가 계산용 (선택)',
      mVat: '부가세', mWithheld: '원천징수', mSupply: '공급가', mNet: '실수령액', mMarginPct: '마진율', mHourly: '시간당 단가',
      mLogBtn: '계산 결과를 시트에 기록', mLogged: 'Miren Calc Log 시트에 기록했습니다',
      settingsTitle: '설정',
      secBusiness: '사업자 정보 (청구서에 표시)', bizName: '상호 / 스튜디오명', bizOwner: '대표자', bizRegNo: '사업자번호 / Tax ID',
      bizAddress: '주소', bizEmail: '이메일', bizPhone: '연락처', bankInfo: '입금 계좌 / 결제 안내',
      secDefaults: '기본값', locale: '문서 언어', taxRate2: '기본 세율 %',
      invPrefix: '청구서 접두어', invNext: '다음 청구서 번호', qtePrefix: '견적서 접두어', qteNext: '다음 견적서 번호',
      secTemplate: '청구서 스타일', template: '템플릿', tClassic: 'Classic', tModern: 'Modern', tMinimal: 'Minimal',
      brandColor: '브랜드 색상', logoText: '로고 이니셜 (예: MS)',
      proLock: 'Pro 전용', saveSettings: '설정 저장',
      secLicense: 'Miren Pro 라이선스', licenseKey: '라이선스 키', verify: '확인', removeLicense: '라이선스 제거',
      proActive: 'PRO 활성화됨', licenseHint: 'Pro: 품목 무제한, Modern/Minimal 템플릿, 브랜드 색상, 견적서→청구서 변환.',
      secLinks: '도움말 · 정책', linkHome: '홈페이지', linkHelp: '설치·사용 가이드', linkPrivacy: '개인정보 처리방침', linkTerms: '이용약관',
      needProMsg: '이 기능은 Miren Pro 전용입니다. 설정 → 라이선스 키에서 Pro를 활성화하세요.',
      invalidKey: '유효하지 않은 라이선스 키입니다.',
      genericErr: '오류가 발생했습니다',
      licenseOk: 'Pro 라이선스가 활성화되었습니다'
    },
    en: {
      loading: 'Loading…',
      appSub: 'Invoice & margin for Excel',
      tabDashboard: 'Dashboard', tabInvoice: 'Invoice', tabMargin: 'Margin', tabSettings: 'Settings',
      save: 'Save', saved: 'Saved',
      processing: 'Working…',
      setupTitle: 'Get started with Miren FinOps',
      setupLead: 'Creates a Settings sheet and an invoice Ledger inside this workbook. Your data never leaves this file.',
      setupP1: 'Dashboard — billed, collected, outstanding, overdue, aging, monthly trend, top clients, margin',
      setupP2: 'Invoice & quote builder — print-ready A4 sheet with live formulas',
      setupP3: 'Margin & tax calculator — VAT, 3.3% withholding, hourly rate',
      setupP4: 'Settings — business profile, bank details, currency, tax rate, numbering',
      setupCreate: 'Create workspace',
      setupSample: 'Try with sample data',
      setupNote: 'Sample rows can be deleted from the ledger sheet anytime. This add-in reads and writes only the open Excel workbook and sends nothing to any server.',
      dashTitle: 'Dashboard',
      kpiBilled: 'Billed', kpiCollected: 'Collected', kpiOutstanding: 'Outstanding', kpiOverdue: 'Overdue',
      monthlyTitle: 'Last 6 months', legBilled: 'Billed', legCollected: 'Collected',
      agingTitle: 'Aging (unpaid)', agingCurrent: 'Not due', aging30: '1–30d', aging60: '31–60d', aging90: '61–90d', aging90p: '90d+',
      topClients: 'Top clients', topEmpty: 'No client data yet',
      recentTitle: 'Recent records', noRecords: 'No records yet. Create your first invoice in the Invoice tab, or load sample data from Settings.',
      summaryBtn: 'Build monthly summary sheet', summaryDone: 'Created the Miren Summary sheet',
      markPaid: 'Mark paid', undoPaid: 'Undo', openSheet: 'Open',
      convertQuote: 'Convert to invoice', quoteConverted: 'Quote converted to an invoice',
      statusPaid: 'Paid', statusUnpaid: 'Unpaid', statusOverdue: 'Overdue', statusQuote: 'Quote', statusVoid: 'Void',
      unpaidCnt: 'Unpaid', avgDays: 'Avg. days to pay', marginLabel: 'Gross margin', dayUnit: 'd',
      invoiceTitle: 'Invoice & quote',
      typeInvoice: 'Invoice', typeQuote: 'Quote',
      client: 'Client / Bill to', clientEmail: 'Client email (optional)',
      issueDate: 'Issue date', dueDate: 'Due date', currency: 'Currency',
      items: 'Line items', itemDesc: 'Description', itemQty: 'Qty', itemUnit: 'Unit price', itemCost: 'Cost',
      addItem: '+ Add line', itemLimit: 'Free plan: up to 5 line items. Go Pro for unlimited.',
      discountPct: 'Discount %', taxRate: 'Tax %', notes: 'Notes / payment terms',
      subtotal: 'Subtotal', discount: 'Discount', tax: 'Tax', total: 'Total',
      createInvoice: 'Create invoice', createQuote: 'Create quote', creating: 'Creating…',
      createdTitle: 'Document created', createdBody: 'Sheet', createdHint: 'Print A4: File → Print → Current sheet',
      createAnother: 'Create another', goSheet: 'Open sheet',
      fillClient: 'Enter the client name', fillItem: 'Enter a description for every line', fillQty: 'Quantity must be greater than 0',
      marginTitle: 'Margin & tax calculator',
      mLabel: 'Project label (optional)', mLabelPh: 'e.g. December branding project',
      mRevenue: 'Revenue (invoiced amount)', mCost: 'Cost (subcontract, materials, fees)', mVatMode: 'VAT treatment',
      mVatIncluded: 'VAT included', mVatExcl: 'Excluded', mVatRate: 'VAT rate %', mWithholding: '3.3% withholding (KR freelancer)',
      mHours: 'Hours worked', mHoursHint: 'For hourly rate (optional)',
      mVat: 'VAT', mWithheld: 'Withheld', mSupply: 'Net of VAT', mNet: 'Take-home', mMarginPct: 'Margin', mHourly: 'Hourly rate',
      mLogBtn: 'Log result to sheet', mLogged: 'Logged to the Miren Calc Log sheet',
      settingsTitle: 'Settings',
      secBusiness: 'Business profile (shown on invoices)', bizName: 'Business / studio name', bizOwner: 'Representative', bizRegNo: 'Tax ID / registration no.',
      bizAddress: 'Address', bizEmail: 'Email', bizPhone: 'Phone', bankInfo: 'Payment details / bank transfer',
      secDefaults: 'Defaults', locale: 'Document language', taxRate2: 'Default tax %',
      invPrefix: 'Invoice prefix', invNext: 'Next invoice no.', qtePrefix: 'Quote prefix', qteNext: 'Next quote no.',
      secTemplate: 'Invoice style', template: 'Template', tClassic: 'Classic', tModern: 'Modern', tMinimal: 'Minimal',
      brandColor: 'Brand colour', logoText: 'Logo initials (e.g. MS)',
      proLock: 'Pro', saveSettings: 'Save settings',
      secLicense: 'Miren Pro license', licenseKey: 'License key', verify: 'Verify', removeLicense: 'Remove license',
      proActive: 'PRO active', licenseHint: 'Pro: unlimited line items, Modern/Minimal templates, brand colour, quote → invoice.',
      secLinks: 'Help & policies', linkHome: 'Website', linkHelp: 'Setup & user guide', linkPrivacy: 'Privacy policy', linkTerms: 'Terms of service',
      needProMsg: 'This feature is part of Miren Pro. Activate Pro with a license key in Settings.',
      invalidKey: 'That license key is not valid.',
      genericErr: 'Something went wrong',
      licenseOk: 'Miren Pro is now active'
    }
  };

  var SITE = 'https://meriadol83.github.io/miren-finops-excel/';

  function t(key) { return (T[S.lang] && T[S.lang][key]) || T.en[key] || key; }

  /* ---------------------------------------------------------------- */
  /* Helpers                                                          */
  /* ---------------------------------------------------------------- */

  function $(id) { return document.getElementById(id); }
  function freshPane(id) {
    var old = $(id);
    var clone = old.cloneNode(false);
    old.parentNode.replaceChild(clone, old);
    return clone;
  }
  function qsa(el, sel) { return Array.prototype.slice.call(el.querySelectorAll(sel)); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : (d || 0); }
  function round2(v) { return Math.round((num(v) + Number.EPSILON) * 100) / 100; }
  function addDays(iso, n) { return C.addDays(iso, n); }
  function fmtMoney(v, cur) {
    var c = String(cur || 'KRW').toUpperCase();
    try {
      return new Intl.NumberFormat(S.lang === 'ko' ? 'ko-KR' : 'en-US', {
        style: 'currency', currency: c,
        maximumFractionDigits: (c === 'KRW' || c === 'JPY') ? 0 : 2
      }).format(num(v, 0));
    } catch (e) { return c + ' ' + Math.round(num(v, 0)).toLocaleString(); }
  }
  function monthLabel(key) {
    var p = String(key).split('-');
    if (p.length < 2) return key;
    if (S.lang === 'ko') return (+p[1]) + '월';
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, 1));
    return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
  }
  function toast(msg, kind) {
    var el = $('toast');
    el.textContent = msg;
    el.className = 'toast ' + (kind || '');
    clearTimeout(S.toastTimer);
    S.toastTimer = setTimeout(function () { el.className = 'toast hidden'; }, 3200);
  }
  function busy(on) { document.body.classList.toggle('busy', !!on); }

  function errMessage(e) {
    var code = e && e.code;
    if (code === 'NEED_PRO') return t('needProMsg');
    if (code === 'INVALID_KEY') return t('invalidKey');
    if (e && e.message) return e.message;
    return t('genericErr');
  }

  function callServer(fn, arg, onSuccess, opts) {
    opts = opts || {};
    busy(true);
    var p;
    try {
      p = Promise.resolve(S.api[fn](arg));
    } catch (err) {
      p = Promise.reject(err);
    }
    return p.then(function (res) {
      busy(false);
      if (res && res.ok === false) {
        toast(errMessage(res.error), 'error');
        if (opts.onError) opts.onError(res.error);
        return;
      }
      if (res && res.ok === true && res.setup) S.boot = res;
      if (onSuccess) onSuccess(res);
    }).catch(function (err) {
      busy(false);
      toast(errMessage({ code: 'FAILED', message: err && err.message ? err.message : String(err) }), 'error');
      if (opts.onError) opts.onError(err);
    });
  }

  /* ---------------------------------------------------------------- */
  /* Boot                                                             */
  /* ---------------------------------------------------------------- */

  function boot() {
    S.api.getBootstrap().then(onBoot).catch(function (err) {
      $('loading-text').textContent = errMessage({ message: err && err.message ? err.message : String(err) });
    });
  }

  function onBoot(b) {
    if (!b || b.ok === false) {
      $('loading-text').textContent = errMessage(b && b.error);
      return;
    }
    S.boot = b;
    if (b.setup && b.setup.hasSettings && b.settings && b.settings.locale) {
      S.lang = b.settings.locale === 'en' ? 'en' : 'ko';
    } else {
      S.lang = (navigator.language || 'en').toLowerCase().indexOf('ko') === 0 ? 'ko' : 'en';
    }
    $('loading').classList.add('hidden');
    if (!b.setup.hasSettings) { renderSetup(); return; }
    $('setup-screen').classList.add('hidden');
    $('main').classList.remove('hidden');
    $('tabs').classList.remove('hidden');
    renderChrome();
    switchTab(S.tab, true);
  }

  function renderChrome() {
    var lic = S.boot.license || {};
    var badge = $('plan-badge');
    badge.textContent = lic.pro ? 'PRO' : 'FREE';
    badge.className = 'badge ' + (lic.pro ? 'badge-pro' : 'badge-free');
    qsa(document, '[data-i18n]').forEach(function (n) { n.textContent = t(n.getAttribute('data-i18n')); });
    $('brand-sub').textContent = t('appSub');
  }

  /* ---------------------------------------------------------------- */
  /* Setup screen                                                     */
  /* ---------------------------------------------------------------- */

  function renderSetup() {
    var el = $('setup-screen');
    el.classList.remove('hidden');
    el.innerHTML =
      '<div class="brand-mark" style="margin:0 auto 10px;width:40px;height:40px;font-size:20px;border-radius:12px">M</div>' +
      '<h2>' + esc(t('setupTitle')) + '</h2>' +
      '<p class="muted">' + esc(t('setupLead')) + '</p>' +
      '<ul class="welcome-list">' +
        '<li>' + esc(t('setupP1')) + '</li>' +
        '<li>' + esc(t('setupP2')) + '</li>' +
        '<li>' + esc(t('setupP3')) + '</li>' +
        '<li>' + esc(t('setupP4')) + '</li>' +
      '</ul>' +
      '<button class="btn" id="btn-setup-create">' + esc(t('setupCreate')) + '</button>' +
      '<div style="height:8px"></div>' +
      '<button class="btn ghost" id="btn-setup-sample">' + esc(t('setupSample')) + '</button>' +
      '<p class="muted small" style="margin-top:12px">' + esc(t('setupNote')) + '</p>';
    $('btn-setup-create').onclick = function () { doSetup(false); };
    $('btn-setup-sample').onclick = function () { doSetup(true); };
  }

  function doSetup(sample) {
    callServer('setupWorkspace', { sample: !!sample, locale: S.lang }, function (res) {
      if (res && res.settings && res.settings.locale) S.lang = res.settings.locale === 'en' ? 'en' : 'ko';
      $('loading').classList.add('hidden');
      $('setup-screen').classList.add('hidden');
      $('main').classList.remove('hidden');
      $('tabs').classList.remove('hidden');
      renderChrome();
      switchTab('dashboard', true);
    });
  }

  /* ---------------------------------------------------------------- */
  /* Tabs                                                             */
  /* ---------------------------------------------------------------- */

  function switchTab(tab, force) {
    S.tab = tab;
    qsa(document, '.tab').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-tab') === tab); });
    ['dashboard', 'invoice', 'margin', 'settings'].forEach(function (k) {
      var el = $('tab-' + k);
      if (el) el.classList.toggle('hidden', k !== tab);
    });
    if (tab === 'dashboard') renderDashboard();
    else if (tab === 'invoice') renderInvoice();
    else if (tab === 'margin') renderMargin();
    else if (tab === 'settings') renderSettings();
  }

  function bindTabs() {
    qsa(document, '.tab').forEach(function (b) {
      b.onclick = function () { switchTab(b.getAttribute('data-tab')); };
    });
  }

  /* ---------------------------------------------------------------- */
  /* Dashboard                                                        */
  /* ---------------------------------------------------------------- */

  function renderDashboard() {
    var b = S.boot, d = b.dashboard, cur = d.baseCurrency, tot = d.totals;
    var pane = $('tab-dashboard');
    var html = '';

    html += '<div class="section-head"><h2>' + esc(t('dashTitle')) + '</h2><span class="muted small">' + esc(b.today) + '</span></div>';
    if (tot.invoiceCount === 0) html += '<div class="notice info">' + esc(t('noRecords')) + '</div>';

    html += '<div class="kpi-grid">';
    html += kpi(t('kpiBilled'), fmtMoney(tot.billed, cur), '');
    html += kpi(t('kpiCollected'), fmtMoney(tot.collected, cur), 'ok');
    html += kpi(t('kpiOutstanding') + ' · ' + tot.unpaidCount, fmtMoney(tot.outstanding, cur), '');
    html += kpi(t('kpiOverdue') + ' · ' + tot.overdueCount, fmtMoney(tot.overdue, cur), tot.overdue > 0 ? 'bad' : '');
    html += '</div>';

    // Monthly bars
    var months = d.monthly || [];
    var maxV = 1;
    months.forEach(function (m) { maxV = Math.max(maxV, m.billed, m.collected); });
    html += '<div class="card"><div class="card-title"><span>' + esc(t('monthlyTitle')) + '</span>' +
      '<span class="legend"><span><i class="lb"></i>' + esc(t('legBilled')) + '</span><span><i class="lc"></i>' + esc(t('legCollected')) + '</span></span></div>';
    html += '<div class="bars">';
    months.forEach(function (m) {
      var hb = Math.max(1, Math.round(m.billed / maxV * 60));
      var hc = Math.max(1, Math.round(m.collected / maxV * 60));
      html += '<div class="bar-col"><div class="bar-pair">' +
        '<div class="bar" style="height:' + hb + 'px" title="' + esc(fmtMoney(m.billed, cur)) + '"></div>' +
        '<div class="bar collected" style="height:' + hc + 'px" title="' + esc(fmtMoney(m.collected, cur)) + '"></div>' +
        '</div><div class="bar-label">' + esc(monthLabel(m.key)) + '</div></div>';
    });
    html += '</div>';
    html += '<div class="kv" style="margin-top:6px"><span class="muted">' + esc(t('avgDays')) + '</span><span>' + num(tot.avgDaysToPay) + ' ' + esc(t('dayUnit')) + '</span></div>';
    html += '<div class="kv"><span class="muted">' + esc(t('marginLabel')) + '</span><span>' + fmtMoney(tot.margin, cur) + ' (' + num(tot.marginPct).toFixed(1) + '%)</span></div>';
    html += '</div>';

    // Aging
    var aging = d.aging || [];
    var aMax = 1;
    aging.forEach(function (a) { aMax = Math.max(aMax, a.value); });
    var aLabels = { current: t('agingCurrent'), d30: t('aging30'), d60: t('aging60'), d90: t('aging90'), d90p: t('aging90p') };
    html += '<div class="card"><div class="card-title"><span>' + esc(t('agingTitle')) + '</span></div>';
    aging.forEach(function (a) {
      var overdueCls = a.key !== 'current' ? ' overdue' : '';
      html += '<div class="aging-row' + overdueCls + '"><span class="small">' + esc(aLabels[a.key] || a.key) + '</span>' +
        '<span class="aging-bar"><span style="width:' + Math.max(0, Math.round(a.value / aMax * 100)) + '%"></span></span>' +
        '<span class="aging-amt">' + esc(fmtMoney(a.value, cur)) + '</span></div>';
    });
    html += '</div>';

    // Top clients
    var tops = d.topClients || [];
    html += '<div class="card"><div class="card-title"><span>' + esc(t('topClients')) + '</span></div>';
    if (!tops.length) html += '<div class="muted small">' + esc(t('topEmpty')) + '</div>';
    tops.forEach(function (c, i) {
      html += '<div class="list-item"><div class="li-main"><div class="li-title">' + (i + 1) + '. ' + esc(c.name) + '</div>' +
        '<div class="li-sub">' + num(c.share).toFixed(0) + '%</div></div><div class="li-amt">' + esc(fmtMoney(c.value, cur)) + '</div></div>';
    });
    html += '</div>';

    // Recent records
    var recs = b.records || [];
    html += '<div class="card"><div class="card-title"><span>' + esc(t('recentTitle')) + '</span>' +
      '<button class="mini-btn" id="btn-summary">' + esc(t('summaryBtn')) + '</button></div>';
    if (!recs.length) {
      html += '<div class="muted small">' + esc(t('noRecords')) + '</div>';
    }
    recs.forEach(function (r) {
      var st = statusInfo(r, b.today);
      html += '<div class="list-item"><div class="li-main">' +
        '<div class="li-title">' + esc(r.number) + ' · ' + esc(r.client) + '</div>' +
        '<div class="li-sub">' + esc(r.date) + (r.type === 'quote' ? ' · ' + esc(t('statusQuote')) : '') + ' <span class="pill ' + st.cls + '">' + esc(st.label) + '</span></div>' +
        '</div><div class="li-amt">' + esc(fmtMoney(r.total, r.currency)) +
        actionButtons(r, st) + '</div></div>';
    });
    html += '</div>';

    pane.innerHTML = html;

    $('btn-summary').onclick = function () {
      callServer('buildSummary', undefined, function (res) {
        toast(t('summaryDone') + ' (' + (res.summarySheet || 'Miren Summary') + ')', 'ok');
      });
    };

    qsa(pane, '[data-act]').forEach(function (btn) {
      btn.onclick = function () {
        var act = btn.getAttribute('data-act');
        var no = btn.getAttribute('data-num');
        if (act === 'paid') {
          callServer('updateRecordStatus', { number: no, status: 'Paid' }, function () {
            toast(t('saved'), 'ok'); S.tab = 'dashboard'; renderDashboard();
          });
        } else if (act === 'unpaid') {
          callServer('updateRecordStatus', { number: no, status: 'Unpaid' }, function () {
            toast(t('saved'), 'ok'); S.tab = 'dashboard'; renderDashboard();
          });
        } else if (act === 'convert') {
          callServer('convertQuote', no, function (res) {
            toast(t('quoteConverted') + ' → ' + (res.created ? res.created.number : ''), 'ok');
            S.tab = 'dashboard'; renderDashboard();
          });
        } else if (act === 'open') {
          var sh = btn.getAttribute('data-sheet');
          if (!sh) return;
          callServer('activateSheet', sh, function () {
            toast(t('goSheet') + ': ' + sh, 'ok');
          });
        }
      };
    });
  }

  function kpi(label, value, cls) {
    return '<div class="kpi ' + cls + '"><div class="kpi-label">' + esc(label) + '</div><div class="kpi-value">' + esc(value) + '</div></div>';
  }

  function statusInfo(r, today) {
    if (r.type === 'quote') {
      if (r.status === 'Invoiced') return { label: r.status, cls: 'pill-paid', overdue: false };
      return { label: t('statusQuote'), cls: 'pill-quote', overdue: false };
    }
    if (r.status === 'Paid') return { label: t('statusPaid'), cls: 'pill-paid', overdue: false };
    if (r.status === 'Void') return { label: t('statusVoid'), cls: 'pill-void', overdue: false };
    if (r.due_date && r.due_date < today) return { label: t('statusOverdue'), cls: 'pill-overdue', overdue: true };
    return { label: t('statusUnpaid'), cls: 'pill-unpaid', overdue: false };
  }

  function actionButtons(r, st) {
    var lic = S.boot.license || {};
    var out = '<div style="margin-top:3px">';
    if (r.type === 'invoice') {
      if (r.status === 'Unpaid') {
        out += '<button class="mini-btn" data-act="paid" data-num="' + esc(r.number) + '">' + esc(t('markPaid')) + '</button> ';
      } else if (r.status === 'Paid') {
        out += '<button class="mini-btn" data-act="unpaid" data-num="' + esc(r.number) + '">' + esc(t('undoPaid')) + '</button> ';
      }
    } else if (r.type === 'quote' && r.status === 'Open') {
      out += '<button class="mini-btn" data-act="convert" data-num="' + esc(r.number) + '">' + esc(t('convertQuote')) + (lic.pro ? '' : ' 🔒') + '</button> ';
    }
    if (r.sheet_name) {
      out += '<button class="mini-btn" data-act="open" data-sheet="' + esc(r.sheet_name) + '">' + esc(t('openSheet')) + '</button>';
    }
    out += '</div>';
    return out;
  }

  /* ---------------------------------------------------------------- */
  /* Invoice builder                                                  */
  /* ---------------------------------------------------------------- */

  function defaultInvoiceState() {
    var s = S.boot.settings;
    var today = S.boot.today;
    return {
      type: 'invoice', client: '', clientEmail: '',
      date: today, dueDate: addDays(today, 14),
      currency: s.currency || 'KRW',
      discountPct: 0, taxRate: num(s.tax_rate, 10),
      notes: '', template: s.template || 'classic',
      items: [{ desc: '', qty: 1, unit: 0, cost: 0 }]
    };
  }

  function invTotals() {
    var st = S.inv;
    var sub = 0, cost = 0;
    st.items.forEach(function (it) { sub += num(it.qty) * num(it.unit); cost += num(it.qty) * num(it.cost); });
    sub = round2(sub);
    var disc = round2(sub * num(st.discountPct) / 100);
    var taxable = round2(sub - disc);
    var tax = round2(taxable * num(st.taxRate) / 100);
    var total = round2(taxable + tax);
    return { sub: sub, disc: disc, tax: tax, total: total, cost: round2(cost) };
  }

  function renderInvoice() {
    var pane = freshPane('tab-invoice');
    var b = S.boot, lic = b.license || {};
    var s = b.settings;

    if (S.justCreated) {
      var c = S.justCreated;
      pane.innerHTML =
        '<div class="section-head"><h2>' + esc(t('invoiceTitle')) + '</h2></div>' +
        '<div class="notice ok"><strong>' + esc(t('createdTitle')) + '</strong><br>' +
        esc(c.number) + ' · ' + esc(c.client) + ' · ' + esc(fmtMoney(c.total, c.currency)) + '<br>' +
        esc(t('createdBody')) + ': <code>' + esc(c.sheetName) + '</code><br>' +
        '<span class="small">' + esc(t('createdHint')) + '</span></div>' +
        '<div class="grid2">' +
          '<button class="btn ghost" id="btn-go-sheet">' + esc(t('goSheet')) + '</button>' +
          '<button class="btn" id="btn-another">' + esc(t('createAnother')) + '</button>' +
        '</div>';
      $('btn-go-sheet').onclick = function () {
        callServer('activateSheet', c.sheetName, function () { toast(t('goSheet') + ': ' + c.sheetName, 'ok'); });
      };
      $('btn-another').onclick = function () { S.justCreated = null; S.inv = defaultInvoiceState(); renderInvoice(); };
      return;
    }

    if (!S.inv) S.inv = defaultInvoiceState();
    var st = S.inv;
    var maxItems = lic.pro ? b.proMaxItems : b.freeMaxItems;
    var curOpts = b.currencies.map(function (c) {
      return '<option value="' + c + '"' + (c === st.currency ? ' selected' : '') + '>' + c + '</option>';
    }).join('');

    var html = '<div class="section-head"><h2>' + esc(t('invoiceTitle')) + '</h2></div>';

    html += '<div class="seg" id="inv-type">' +
      '<button data-type="invoice" class="' + (st.type === 'invoice' ? 'on' : '') + '">' + esc(t('typeInvoice')) + '</button>' +
      '<button data-type="quote" class="' + (st.type === 'quote' ? 'on' : '') + '">' + esc(t('typeQuote')) + '</button>' +
      '</div>';

    html += '<div class="field"><label>' + esc(t('client')) + '</label><input type="text" data-f="client" value="' + esc(st.client) + '" placeholder="Acme Studio"></div>';
    html += '<div class="field"><label>' + esc(t('clientEmail')) + '</label><input type="email" data-f="clientEmail" value="' + esc(st.clientEmail) + '" placeholder="billing@client.com"></div>';

    html += '<div class="grid2">' +
      '<div class="field"><label>' + esc(t('issueDate')) + '</label><input type="date" data-f="date" value="' + esc(st.date) + '"></div>' +
      '<div class="field"><label>' + esc(t('dueDate')) + '</label><input type="date" data-f="dueDate" value="' + esc(st.dueDate) + '"></div>' +
      '</div>';

    html += '<div class="grid2">' +
      '<div class="field"><label>' + esc(t('currency')) + '</label><select data-f="currency">' + curOpts + '</select></div>' +
      '<div class="field"><label>' + esc(t('taxRate')) + '</label><input type="number" data-f="taxRate" min="0" max="100" step="0.1" value="' + esc(st.taxRate) + '"></div>' +
      '</div>';

    html += '<div class="card"><div class="card-title"><span>' + esc(t('items')) + '</span><span class="muted small">' + st.items.length + ' / ' + maxItems + '</span></div>';
    html += '<div id="inv-items">';
    st.items.forEach(function (it, i) { html += itemRowHtml(it, i); });
    html += '</div>';
    var atLimit = st.items.length >= maxItems;
    html += '<button class="btn ghost small" id="btn-add-item" style="width:100%;margin-top:4px"' + (atLimit ? ' disabled' : '') + '>' + esc(t('addItem')) + '</button>';
    if (atLimit && !lic.pro) html += '<div class="pro-lock" style="margin-top:4px">🔒 ' + esc(t('itemLimit')) + '</div>';
    html += '</div>';

    html += '<div class="grid2">' +
      '<div class="field"><label>' + esc(t('discountPct')) + '</label><input type="number" data-f="discountPct" min="0" max="100" step="0.1" value="' + esc(st.discountPct) + '"></div>' +
      '<div class="field"><label>&nbsp;</label><div class="muted small" style="padding-top:6px">' + esc(s.currency === st.currency ? '' : '1 ' + st.currency + ' ≠ ' + s.currency) + '</div></div>' +
      '</div>';

    html += '<div class="field"><label>' + esc(t('notes')) + '</label><textarea data-f="notes" rows="2">' + esc(st.notes) + '</textarea></div>';

    html += '<div class="totals" id="inv-totals">' + invTotalsHtml() + '</div>';
    html += '<div style="height:9px"></div>';
    html += '<button class="btn" id="btn-create">' + esc(st.type === 'quote' ? t('createQuote') : t('createInvoice')) + '</button>';

    pane.innerHTML = html;

    // handlers
    qsa(pane, '#inv-type button').forEach(function (btn) {
      btn.onclick = function () {
        st.type = btn.getAttribute('data-type');
        qsa(pane, '#inv-type button').forEach(function (x) { x.classList.toggle('on', x === btn); });
        $('btn-create').textContent = st.type === 'quote' ? t('createQuote') : t('createInvoice');
      };
    });

    function matchInput(e) {
      var tg = e.target;
      var f = tg.getAttribute && tg.getAttribute('data-f');
      if (f) { st[f] = tg.value; updateTotals(); return; }
      var row = tg.closest ? tg.closest('.item-row') : null;
      if (row) {
        var idx = +row.getAttribute('data-idx');
        var fld = tg.getAttribute('data-if');
        if (fld && st.items[idx]) { st.items[idx][fld] = tg.value; updateTotals(); }
      }
    }
    pane.addEventListener('input', matchInput);

    pane.addEventListener('click', function (e) {
      var tg = e.target;
      if (tg && tg.id === 'btn-add-item') {
        if (st.items.length >= maxItems) return;
        st.items.push({ desc: '', qty: 1, unit: 0, cost: 0 });
        renderInvoice();
        return;
      }
      if (tg && tg.getAttribute && tg.getAttribute('data-rm') !== null) {
        var i = +tg.getAttribute('data-rm');
        if (st.items.length > 1) { st.items.splice(i, 1); renderInvoice(); }
      }
      if (tg && tg.id === 'btn-create') submitInvoice();
    });

    function updateTotals() {
      var el = $('inv-totals');
      if (el) el.innerHTML = invTotalsHtml();
    }
  }

  function itemRowHtml(it, i) {
    return '<div class="item-row" data-idx="' + i + '">' +
      '<div class="item-top">' +
        '<input type="text" data-if="desc" placeholder="' + esc(t('itemDesc')) + '" value="' + esc(it.desc) + '">' +
        '<button class="rm" data-rm="' + i + '" title="Remove">×</button>' +
      '</div>' +
      '<div class="item-bottom">' +
        '<label class="mini"><span>' + esc(t('itemQty')) + '</span><input type="number" data-if="qty" min="0" step="any" value="' + esc(it.qty) + '"></label>' +
        '<label class="mini"><span>' + esc(t('itemUnit')) + '</span><input type="number" data-if="unit" min="0" step="any" value="' + esc(it.unit) + '"></label>' +
        '<label class="mini"><span>' + esc(t('itemCost')) + '</span><input type="number" data-if="cost" min="0" step="any" value="' + esc(it.cost) + '"></label>' +
      '</div>' +
      '</div>';
  }

  function invTotalsHtml() {
    var v = invTotals(), cur = S.inv.currency;
    var html = '<div class="trow"><span>' + esc(t('subtotal')) + '</span><span>' + esc(fmtMoney(v.sub, cur)) + '</span></div>';
    if (num(S.inv.discountPct) > 0) html += '<div class="trow"><span>' + esc(t('discount')) + ' ' + num(S.inv.discountPct) + '%</span><span class="neg">-' + esc(fmtMoney(v.disc, cur)) + '</span></div>';
    html += '<div class="trow"><span>' + esc(t('tax')) + ' ' + num(S.inv.taxRate) + '%</span><span>' + esc(fmtMoney(v.tax, cur)) + '</span></div>';
    html += '<div class="trow grand"><span>' + esc(t('total')) + '</span><span>' + esc(fmtMoney(v.total, cur)) + '</span></div>';
    return html;
  }

  function submitInvoice() {
    var st = S.inv;
    if (!String(st.client || '').trim()) { toast(t('fillClient'), 'error'); return; }
    for (var i = 0; i < st.items.length; i++) {
      if (!String(st.items[i].desc || '').trim()) { toast(t('fillItem'), 'error'); return; }
      if (!(num(st.items[i].qty) > 0)) { toast(t('fillQty'), 'error'); return; }
    }
    var payload = {
      type: st.type,
      client: st.client,
      clientEmail: st.clientEmail,
      date: st.date,
      dueDate: st.dueDate,
      currency: st.currency,
      discountPct: num(st.discountPct),
      taxRate: num(st.taxRate),
      notes: st.notes,
      template: st.template,
      items: st.items.map(function (it) {
        return { desc: it.desc, qty: num(it.qty), unit: num(it.unit), cost: num(it.cost) };
      })
    };
    var btn = $('btn-create');
    if (btn) { btn.disabled = true; btn.textContent = t('creating'); }
    callServer('createDocument', payload, function (res) {
      S.justCreated = res.created;
      S.inv = defaultInvoiceState();
      renderInvoice();
    }, {
      onError: function () {
        if (btn) { btn.disabled = false; btn.textContent = S.inv.type === 'quote' ? t('createQuote') : t('createInvoice'); }
      }
    });
  }

  /* ---------------------------------------------------------------- */
  /* Margin & tax calculator                                          */
  /* ---------------------------------------------------------------- */

  function defaultMarginState() {
    return { label: '', revenue: 0, cost: 0, vatIncluded: false, vatRate: 10, withholding: true, hours: 0 };
  }

  function marginCalc() {
    return C.marginCalc(S.margin);
  }

  function renderMargin() {
    if (!S.margin) S.margin = defaultMarginState();
    var m = S.margin;
    var pane = freshPane('tab-margin');

    var html = '<div class="section-head"><h2>' + esc(t('marginTitle')) + '</h2></div>';
    html += '<div class="card">';
    html += '<div class="field"><label>' + esc(t('mLabel')) + '</label><input type="text" data-mf="label" value="' + esc(m.label) + '" placeholder="' + esc(t('mLabelPh')) + '"></div>';
    html += '<div class="field"><label>' + esc(t('mRevenue')) + '</label><input type="number" data-mf="revenue" min="0" step="any" value="' + esc(m.revenue) + '"></div>';
    html += '<div class="field"><label>' + esc(t('mCost')) + '</label><input type="number" data-mf="cost" min="0" step="any" value="' + esc(m.cost) + '"></div>';
    html += '<div class="grid2">';
    html += '<div class="field"><label>' + esc(t('mVatMode')) + '</label><select data-mf="vatIncluded">' +
      '<option value="false"' + (!m.vatIncluded ? ' selected' : '') + '>' + esc(t('mVatExcl')) + '</option>' +
      '<option value="true"' + (m.vatIncluded ? ' selected' : '') + '>' + esc(t('mVatIncluded')) + '</option></select></div>';
    html += '<div class="field"><label>' + esc(t('mVatRate')) + '</label><input type="number" data-mf="vatRate" min="0" max="100" step="0.1" value="' + esc(m.vatRate) + '"></div>';
    html += '</div>';
    html += '<div class="field"><label><input type="checkbox" data-mf="withholding"' + (m.withholding ? ' checked' : '') + ' style="width:auto;margin-right:5px">' + esc(t('mWithholding')) + '</label></div>';
    html += '<div class="field"><label>' + esc(t('mHours')) + ' — ' + esc(t('mHoursHint')) + '</label><input type="number" data-mf="hours" min="0" step="any" value="' + esc(m.hours) + '"></div>';
    html += '</div>';

    html += '<div class="result-grid" id="m-results">' + marginResultsHtml() + '</div>';
    html += '<div style="height:9px"></div>';
    html += '<button class="btn" id="btn-log-calc">' + esc(t('mLogBtn')) + '</button>';

    pane.innerHTML = html;

    pane.addEventListener('input', function (e) {
      var f = e.target.getAttribute && e.target.getAttribute('data-mf');
      if (!f) return;
      if (f === 'withholding') m.withholding = !!e.target.checked;
      else if (f === 'vatIncluded') m.vatIncluded = e.target.value === 'true';
      else m[f] = e.target.value;
      $('m-results').innerHTML = marginResultsHtml();
    });

    $('btn-log-calc').onclick = function () {
      var v = marginCalc();
      callServer('logCalc', {
        label: m.label, revenue: v.supply, cost: num(m.cost),
        vatIncluded: !!m.vatIncluded, vatRate: num(m.vatRate),
        withholding: !!m.withholding, hours: num(m.hours),
        net: v.net, marginPct: v.marginPct, hourlyRate: v.hourly
      }, function () { toast(t('mLogged'), 'ok'); });
    };
  }

  function marginResultsHtml() {
    var v = marginCalc();
    var cur = S.boot.settings.currency || 'KRW';
    function cell(label, val, cls) {
      return '<div class="result"><div class="r-label">' + esc(label) + '</div><div class="r-value' + (cls ? ' ' + cls : '') + '">' + esc(val) + '</div></div>';
    }
    return cell(t('mSupply'), fmtMoney(v.supply, cur)) +
      cell(t('mVat'), fmtMoney(v.vat, cur)) +
      cell(t('mWithheld'), fmtMoney(v.withheld, cur)) +
      cell(t('mNet'), fmtMoney(v.net, cur)) +
      cell(t('mMarginPct'), v.marginPct.toFixed(1) + '%') +
      cell(t('mHourly'), v.hourly > 0 ? fmtMoney(v.hourly, cur) : '—');
  }

  /* ---------------------------------------------------------------- */
  /* Settings                                                         */
  /* ---------------------------------------------------------------- */

  function renderSettings() {
    var b = S.boot, s = b.settings, lic = b.license || {};
    var pane = $('tab-settings');

    function fld(label, key, type, extra) {
      return '<div class="field"><label>' + esc(label) + '</label><input type="' + (type || 'text') + '" data-s="' + key + '" value="' + esc(s[key]) + '"' + (extra || '') + '></div>';
    }

    var html = '<div class="section-head"><h2>' + esc(t('settingsTitle')) + '</h2></div>';

    html += '<div class="card"><div class="card-title"><span>' + esc(t('secBusiness')) + '</span></div>';
    html += fld(t('bizName'), 'biz_name') + fld(t('bizOwner'), 'biz_owner') + fld(t('bizRegNo'), 'biz_reg_no');
    html += fld(t('bizAddress'), 'biz_address') + fld(t('bizEmail'), 'biz_email', 'email') + fld(t('bizPhone'), 'biz_phone');
    html += fld(t('bankInfo'), 'bank_info') + fld(t('logoText'), 'logo_text');
    html += '</div>';

    html += '<div class="card"><div class="card-title"><span>' + esc(t('secDefaults')) + '</span></div>';
    html += '<div class="grid2">' +
      '<div class="field"><label>' + esc(t('currency')) + '</label><select data-s="currency">' +
        b.currencies.map(function (c) { return '<option value="' + c + '"' + (c === s.currency ? ' selected' : '') + '>' + c + '</option>'; }).join('') +
      '</select></div>' +
      '<div class="field"><label>' + esc(t('locale')) + '</label><select data-s="locale">' +
        '<option value="ko"' + (s.locale === 'ko' ? ' selected' : '') + '>한국어</option>' +
        '<option value="en"' + (s.locale === 'en' ? ' selected' : '') + '>English</option></select></div>' +
      '</div>';
    html += '<div class="grid2">' + fld(t('taxRate2'), 'tax_rate', 'number', ' step="0.1" min="0" max="100"') + '<div></div>' + '</div>';
    html += '<div class="grid2">' + fld(t('invPrefix'), 'inv_prefix') + fld(t('invNext'), 'inv_next', 'number', ' min="1" step="1"') + '</div>';
    html += '<div class="grid2">' + fld(t('qtePrefix'), 'qte_prefix') + fld(t('qteNext'), 'qte_next', 'number', ' min="1" step="1"') + '</div>';
    html += '</div>';

    html += '<div class="card"><div class="card-title"><span>' + esc(t('secTemplate')) + '</span>' +
      (lic.pro ? '' : '<span class="pro-lock">🔒 ' + esc(t('proLock')) + '</span>') + '</div>';
    html += '<div class="field"><label>' + esc(t('template')) + '</label><select data-s="template"' + (lic.pro ? '' : ' disabled') + '>' +
      ['classic', 'modern', 'minimal'].map(function (tp) {
        var name = tp === 'classic' ? t('tClassic') : (tp === 'modern' ? t('tModern') : t('tMinimal'));
        return '<option value="' + tp + '"' + (s.template === tp ? ' selected' : '') + '>' + esc(name) + (tp === 'classic' ? '' : ' (Pro)') + '</option>';
      }).join('') + '</select></div>';
    html += '<div class="field"><label>' + esc(t('brandColor')) + '</label><input type="color" data-s="brand_color" value="' + esc(s.brand_color) + '" style="width:60px;height:28px;padding:1px"' + (lic.pro ? '' : ' disabled') + '></div>';
    html += '</div>';

    html += '<button class="btn" id="btn-save-settings">' + esc(t('saveSettings')) + '</button>';
    html += '<div style="height:10px"></div>';

    html += '<div class="card"><div class="card-title"><span>' + esc(t('secLicense')) + '</span>' +
      (lic.pro ? '<span class="pill pill-paid">' + esc(t('proActive')) + '</span>' : '') + '</div>';
    html += '<div class="field"><label>' + esc(t('licenseKey')) + '</label><input type="text" id="lic-input" placeholder="MIREN-XXXX-XXXX-XXXX" value="' + esc(lic.key || '') + '"></div>';
    html += '<div class="grid2">' +
      '<button class="btn ghost small" id="btn-verify-lic" style="width:100%">' + esc(t('verify')) + '</button>' +
      (lic.pro ? '<button class="btn danger-ghost small" id="btn-remove-lic" style="width:100%">' + esc(t('removeLicense')) + '</button>' : '<button class="btn ghost small" style="width:100%;visibility:hidden"></button>') +
      '</div>';
    html += '<p class="muted small" style="margin:8px 0 0">' + esc(t('licenseHint')) + '</p>';
    html += '</div>';

    html += '<div class="card"><div class="card-title"><span>' + esc(t('secLinks')) + '</span></div>' +
      '<div class="kv"><a class="link" href="' + SITE + '" target="_blank" rel="noopener">' + esc(t('linkHome')) + '</a></div>' +
      '<div class="kv"><a class="link" href="' + SITE + 'setup.html" target="_blank" rel="noopener">' + esc(t('linkHelp')) + '</a></div>' +
      '<div class="kv"><a class="link" href="' + SITE + 'privacy.html" target="_blank" rel="noopener">' + esc(t('linkPrivacy')) + '</a></div>' +
      '<div class="kv"><a class="link" href="' + SITE + 'terms.html" target="_blank" rel="noopener">' + esc(t('linkTerms')) + '</a></div>' +
      '</div>';

    pane.innerHTML = html;

    $('btn-save-settings').onclick = function () {
      var patch = {};
      qsa(pane, '[data-s]').forEach(function (el) {
        patch[el.getAttribute('data-s')] = el.value;
      });
      callServer('saveSettings', patch, function (res) {
        if (res.settings && res.settings.locale) S.lang = res.settings.locale === 'en' ? 'en' : 'ko';
        renderChrome();
        toast(t('saved'), 'ok');
        renderSettings();
      });
    };

    $('btn-verify-lic').onclick = function () {
      var key = $('lic-input').value;
      callServer('verifyLicense', key, function (res) {
        if (res && res.license && res.license.pro) { toast(t('licenseOk'), 'ok'); renderChrome(); renderSettings(); }
      });
    };

    if ($('btn-remove-lic')) {
      $('btn-remove-lic').onclick = function () {
        callServer('clearLicense', undefined, function () {
          toast(t('saved'), 'ok'); renderChrome(); renderSettings();
        });
      };
    }
  }

  /* ---------------------------------------------------------------- */
  /* Start                                                            */
  /* ---------------------------------------------------------------- */

  function start(api) {
    S.api = api;
    bindTabs();
    boot();
  }

  global.MirenApp = { start: start, _state: S };
})(typeof window !== 'undefined' ? window : this);
