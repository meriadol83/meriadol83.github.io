/*!
 * 생활계산소 - 화면 동작 (ui.js)
 * 계산은 전부 브라우저 안에서만 실행되며, 입력값을 서버로 보내지 않습니다.
 */
(function () {
  'use strict';

  var C = window.LifeCalc;

  /* ---------------- 테마 ---------------- */

  var THEME_KEY = 'lifecalc-theme';

  function applyTheme(theme) {
    var t = theme;
    if (!t) {
      t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', t);
    var btn = document.querySelector('.theme-toggle');
    if (btn) {
      btn.textContent = t === 'dark' ? '☀' : '☾';
      btn.setAttribute('aria-label', t === 'dark' ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기');
      btn.setAttribute('title', t === 'dark' ? '라이트 모드' : '다크 모드');
    }
  }

  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) { saved = null; }
    applyTheme(saved);
    var btn = document.querySelector('.theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
    });
  }

  /* ---------------- 숫자 포맷 ---------------- */

  function comma(n) {
    var v = Math.round(Number(n) || 0);
    return v.toLocaleString('ko-KR');
  }

  function won(n) {
    return comma(n) + '원';
  }

  function manwon(n) {
    var v = Math.round((Number(n) || 0) / 10000);
    return v.toLocaleString('ko-KR') + '만원';
  }

  function pct(v, digits) {
    var d = digits === undefined ? 1 : digits;
    return (Number(v) * 100).toFixed(d) + '%';
  }

  // 만원 단위 표기 (소액은 원 단위 유지)
  function smartWon(n) {
    var v = Math.round(Number(n) || 0);
    if (Math.abs(v) >= 1000000) {
      var man = v / 10000;
      return (Math.round(man)).toLocaleString('ko-KR') + '만원';
    }
    return v.toLocaleString('ko-KR') + '원';
  }

  /* ---------------- 입력 처리 ---------------- */

  function formatInput(el) {
    var raw = el.value.replace(/[^0-9]/g, '');
    if (raw === '') { el.value = ''; return; }
    var n = parseInt(raw, 10);
    el.value = n.toLocaleString('ko-KR');
  }

  function numOf(el) {
    if (!el) return 0;
    var raw = String(el.value).replace(/[^0-9.]/g, '');
    var n = parseFloat(raw);
    return isFinite(n) ? n : 0;
  }

  function bindMoneyInputs(root) {
    root.querySelectorAll('input[data-money]').forEach(function (el) {
      el.setAttribute('inputmode', 'numeric');
      el.addEventListener('input', function () { formatInput(el); });
      el.addEventListener('blur', function () { formatInput(el); });
    });
  }

  function setField(root, name, value) {
    var el = root.querySelector('[data-name="' + name + '"]');
    if (!el) return;
    if (el.type === 'checkbox') { el.checked = !!value; return; }
    el.value = value;
    if (el.hasAttribute('data-money')) formatInput(el);
  }

  /* ---------------- 탭 ---------------- */

  function initTabs() {
    var tabbar = document.querySelector('.tabs[data-tabs]');
    if (!tabbar) return;
    var tabs = Array.prototype.slice.call(tabbar.querySelectorAll('[role="tab"]'));
    var panels = tabs.map(function (t) { return document.getElementById(t.getAttribute('aria-controls')); });

    function select(idx, focus) {
      tabs.forEach(function (t, i) {
        var on = i === idx;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        if (panels[i]) panels[i].classList.toggle('hidden', !on);
      });
      if (focus && tabs[idx]) tabs[idx].focus();
    }

    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () {
        select(i);
        if (history.replaceState) history.replaceState(null, '', '#' + tab.getAttribute('data-slug'));
      });
      tab.addEventListener('keydown', function (e) {
        var next = null;
        if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabs.length - 1;
        if (next !== null) { e.preventDefault(); select(next, true); }
      });
    });

    var start = 0;
    var hash = (location.hash || '').replace('#', '');
    tabs.forEach(function (t, i) { if (t.getAttribute('data-slug') === hash) start = i; });
    select(start);
  }

  /* ---------------- 결과 HTML 조각 ---------------- */

  function tableHTML(caption, rows) {
    var body = rows.map(function (r) {
      var cls = r.cls ? ' class="' + r.cls + '"' : '';
      var head = r.head === false ? '<td>' + r.label + '</td>' : '<th scope="row">' + r.label + '</th>';
      return '<tr' + cls + '>' + head + '<td class="num">' + r.value + '</td></tr>';
    }).join('');
    return '<div class="breakdown"><table><caption>' + caption + '</caption><tbody>' + body + '</tbody></table></div>';
  }

  function bar(label, valueText, widthPct, color) {
    var w = Math.max(0, Math.min(100, widthPct));
    return '<div class="bar-row"><div class="bar-top"><span>' + label + '</span><b>' + valueText + '</b></div>' +
      '<div class="bar-track"><div class="bar-fill' + (color ? ' ' + color : '') + '" style="width:' + w.toFixed(1) + '%"></div></div></div>';
  }

  function tipHTML(icon, text) {
    return '<div class="tip"><span class="ico">' + icon + '</span><span>' + text + '</span></div>';
  }

  /* ---------------- 빈 상태 ---------------- */

  function emptyHTML(kind, title, lead, points) {
    var lis = points.map(function (p) { return '<li>' + p + '</li>'; }).join('');
    return '<div class="result-hero empty">' +
      '<p class="result-label">아직 입력된 값이 없습니다</p>' +
      '<p class="empty-title">' + title + '</p>' +
      '<p class="result-sub">' + lead + '</p>' +
      '<ul class="empty-list">' + lis + '</ul>' +
      '<button class="btn primary" type="button" data-example="' + kind + '">예시 값으로 채워 보기</button>' +
    '</div>'; }

  var EXAMPLES = {
    loan: {
      'principal': '300000000', 'months': '360', 'rate': '4.6', 'method': 'equal',
      'new-rate': '3.9', 'fee-rate': '0.7', 'fee-months': '24'
    },
    severance: {
      'hire-date': '2016-03-02', 'leave-date': '2026-12-31', 'monthly': '3500000',
      'bonus': '7000000', 'annual-leave': '1200000', 'age': '40',
      'insurance-years': '10', 'insurance-months': '9', 'hours': '8'
    },
    housing: {
      'jeonse': '300000000', 'deposit': '50000000', 'rent': '700000',
      'rate': '5.25', 'loan-rate': '4.6', 'loan-share': '80',
      'yield-rate': '3.0', 'years': '2', 'income': '5500'
    },
    yearend: {
      'salary': '50000000', 'dependents': '2', 'children': '1',
      'card-credit': '15000000', 'card-debit': '5000000', 'rent-month': '700000',
      'pension-saving': '3000000', 'insurance': '500000', 'medical': '1500000',
      'education': '1200000', 'paid-tax': ''
    },
    salary: { 'annual': '50000000', 'dependents': '1', 'meal': '200000', 'year': '2026' },
    freelance: { 'income': '40000000', 'expense-rate': '60', 'dependents': '1', 'children': '0', 'other-deduction': '0' }
  };

  /* ---------------- 연말정산 ---------------- */

  function readYearEnd(root) {
    return {
      totalSalary: numOf(root.querySelector('[data-name="salary"]')),
      dependents: Math.max(1, numOf(root.querySelector('[data-name="dependents"]')) || 1),
      children: numOf(root.querySelector('[data-name="children"]')),
      credit: numOf(root.querySelector('[data-name="card-credit"]')),
      debit: numOf(root.querySelector('[data-name="card-debit"]')),
      traditional: numOf(root.querySelector('[data-name="card-traditional"]')),
      transport: numOf(root.querySelector('[data-name="card-transport"]')),
      culture: numOf(root.querySelector('[data-name="card-culture"]')),
      rent: numOf(root.querySelector('[data-name="rent-month"]')) * 12,
      homeless: root.querySelector('[data-name="homeless"]').checked,
      pensionSaving: numOf(root.querySelector('[data-name="pension-saving"]')),
      insurance: numOf(root.querySelector('[data-name="insurance"]')),
      medical: numOf(root.querySelector('[data-name="medical"]')),
      education: numOf(root.querySelector('[data-name="education"]')),
      university: numOf(root.querySelector('[data-name="university"]')),
      paidTax: numOf(root.querySelector('[data-name="paid-tax"]'))
    };
  }

  function renderYearEnd(root) {
    var input = readYearEnd(root);
    var out = root.querySelector('[data-result]');
    if (!out) return;
    if (!input.totalSalary) {
      out.innerHTML = emptyHTML('yearend', '총급여를 입력하면 결과가 나옵니다',
        '비과세를 뺀 연간 총급여만 넣어도 근로소득공제·인적공제·근로소득세액공제를 반영한 예상 환급액이 바로 계산됩니다.',
        ['카드·월세·연금·의료비·교육비를 넣으면 더 정확해집니다.',
         '기납부세액을 모르면 비워 두세요. 간이세액 기준으로 추정합니다.',
         '입력한 금액은 브라우저 밖으로 나가지 않습니다.']);
      return;
    }
    var r = C.calcYearEnd(input);

    var refund = r.refund;
    var isRefund = refund >= 0;
    var amountText = (isRefund ? '' : '−') + won(Math.abs(refund));

    var tips = [];
    if (r.limits.pensionRemain > 0 && r.pensionRateUsed) {
      var extra = Math.round(r.limits.pensionRemain * r.pensionRateUsed * 1.1);
      tips.push(tipHTML('연', '연금저축·IRP 한도가 <b>' + smartWon(r.limits.pensionRemain) + '</b> 남아 있습니다. 추가 납입하면 세금이 약 <b>' + smartWon(extra) + '</b> 줄어듭니다.'));
    }
    if (r.limits.medicalRemain > 0 && r.limits.medicalRemain < 3000000) {
      tips.push(tipHTML('의', '의료비가 총급여 3% 문턱까지 <b>' + smartWon(r.limits.medicalRemain) + '</b> 남았습니다. 연말까지 병원·약국·안경·산후조리원 지출을 챙기면 공제가 시작됩니다.'));
    }
    if (r.card.threshold > 0 && r.card.deduction === 0) {
      tips.push(tipHTML('카', '카드 사용액이 총급여 25%(<b>' + smartWon(r.card.threshold) + '</b>)를 넘지 않아 공제가 0원입니다. 남은 기간 결제를 체크카드·현금영수증으로 모으면 공제율이 2배(30%)입니다.'));
    } else if (r.card.basePart >= r.card.baseLimit) {
      tips.push(tipHTML('한', '신용카드 공제가 기본한도(<b>' + smartWon(r.card.baseLimit) + '</b>)에 닿았습니다. 한도를 넘는 지출은 공제되지 않으니 남은 달은 체크카드·현금영수증으로 옮기는 편이 낫습니다.'));
    }
    if (r.rentEligible) {
      tips.push(tipHTML('월', '월세 세액공제 <b>' + won(r.credits.rent) + '</b>이 반영됐습니다. 계약서·주민등록등본·이체 내역을 회사에 내야 실제로 받을 수 있습니다.'));
    } else if (readYearEnd(root).rent > 0) {
      tips.push(tipHTML('월', '총급여 8,000만원을 넘거나 무주택 세대주가 아니면 월세 세액공제를 받을 수 없습니다.'));
    }
    if (r.credits.child === 0 && r.children === 0) {
      tips.push(tipHTML('자', '자녀가 있다면 2026년 귀속은 <b>만 9세 이상</b> 자녀부터 1명 25만원, 2명 55만원의 자녀세액공제가 적용됩니다. 2017년생은 이번 귀속 대상이 아닙니다.'));
    }
    tips.push(tipHTML('결', '2024~2026년에 혼인신고를 했다면 <b>혼인세액공제 50만원</b>(생애 1회)을 놓치지 마세요. 2026년이 마지막 적용 연도입니다.'));

    var bars =
      bar('총급여 대비 과세표준', pct(r.totalSalary ? r.taxableBase / r.totalSalary : 0), r.totalSalary ? (r.taxableBase / r.totalSalary) * 100 : 0) +
      bar('총급여 대비 실제 부담세액(지방세 포함)', pct(r.effectiveRate, 2), r.effectiveRate * 100, 'amber') +
      bar('소득공제·세액공제로 줄어든 세금', smartWon(Math.max(0, r.paidTax - r.totalDue)), Math.min(100, r.paidTax ? Math.max(0, (r.paidTax - r.totalDue)) / r.paidTax * 100 : 0), 'green');

    var mainTable = tableHTML('계산 과정', [
      { label: '총급여(비과세 제외)', value: won(r.totalSalary) },
      { label: '근로소득공제', value: '−' + won(r.earnedDeduction) },
      { label: '근로소득금액', value: won(r.earnedIncome), cls: 'total' },
      { label: '인적공제(' + r.dependents + '명×150만원)', value: '−' + won(r.personalDeduction) },
      { label: '연금보험료공제(국민연금)', value: '−' + won(r.pensionDeduction) },
      { label: '신용카드 등 소득공제', value: '−' + won(r.card.deduction) },
      { label: '과세표준', value: won(r.taxableBase), cls: 'total' },
      { label: '산출세액', value: won(r.calculatedTax) },
      { label: '세액공제 합계', value: '−' + won(r.credits.total) },
      { label: '결정세액', value: won(r.determinedTax), cls: 'total' },
      { label: '지방소득세(10%)', value: won(r.localTax) },
      { label: '총 납부세액', value: won(r.totalDue), cls: 'total' },
      { label: '기납부세액' + (r.paidEstimated ? ' (추정)' : ''), value: won(r.paidTax) },
      { label: isRefund ? '예상 환급액' : '예상 추가납부액', value: (isRefund ? '' : '−') + won(Math.abs(refund)), cls: 'total' }
    ]);

    var creditTable = tableHTML('세액공제 내역', [
      { label: '근로소득세액공제', value: won(r.credits.labor) },
      { label: '자녀세액공제', value: won(r.credits.child) },
      { label: '연금계좌 세액공제', value: won(r.credits.pension) },
      { label: '보장성보험료 세액공제', value: won(r.credits.insurance) },
      { label: '의료비 세액공제', value: won(r.credits.medical) },
      { label: '교육비 세액공제', value: won(r.credits.education) },
      { label: '월세 세액공제', value: won(r.credits.rent) },
      { label: '표준세액공제', value: won(r.credits.standard) }
    ]);

    out.innerHTML =
      '<div class="result-hero">' +
        '<p class="result-label">' + (isRefund ? '예상 환급액' : '예상 추가납부액') + '</p>' +
        '<p class="result-amount' + (isRefund ? '' : ' negative') + '">' + amountText + '</p>' +
        '<p class="result-sub">' +
          '<span class="badge' + (isRefund ? '' : ' warn') + '">' + (isRefund ? '환급 예상' : '추가납부 예상') + '</span> ' +
          '총급여 ' + smartWon(r.totalSalary) + ' · 부양가족 ' + r.dependents + '명 · 기납부 ' + (r.paidEstimated ? '추정 ' : '') + smartWon(r.paidTax) +
        '</p>' +
        '<div class="bars">' + bars + '</div>' +
      '</div>' +
      mainTable +
      creditTable +
      '<div class="tips">' + tips.slice(0, 4).join('') + '</div>' +
      '<p class="note">기납부세액을 모르면 비워 두세요. 부양가족 수만 반영한 간이세액 기준으로 추정합니다. 실제 환급액은 회사 연말정산 결과와 다를 수 있습니다.</p>';
  }

  /* ---------------- 월급 실수령액 ---------------- */

  function readSalary(root) {
    return {
      annualSalary: numOf(root.querySelector('[data-name="annual"]')),
      dependents: Math.max(1, numOf(root.querySelector('[data-name="dependents"]')) || 1),
      mealAllowance: numOf(root.querySelector('[data-name="meal"]')),
      year: Number(root.querySelector('[data-name="year"]').value) || 2026
    };
  }

  function renderSalary(root) {
    var input = readSalary(root);
    var out = root.querySelector('[data-result]');
    if (!out) return;
    if (!input.annualSalary) {
      out.innerHTML = emptyHTML('salary', '연봉을 입력하면 월 실수령액이 나옵니다',
        '4대보험료와 소득세·지방소득세를 뺀 통장 입금액을 계산합니다. 2026년 요율과 2027년 국민연금 10% 인상 영향을 함께 볼 수 있습니다.',
        ['부양가족 수를 넣으면 소득세가 실제에 가까워집니다.',
         '식대 등 비과세 항목이 있으면 선택해 주세요.',
         '입력한 금액은 브라우저 밖으로 나가지 않습니다.']);
      return;
    }
    var r = C.calcNetSalary(input);
    var cmp = C.compareNetSalary(input);

    var d = r.deductions;
    var insTotal = d.pension + d.health + d.longTermCare + d.employment;
    var taxTotal = d.incomeTax + d.localTax;

    var table = tableHTML('월 급여 명세(추정)', [
      { label: '월 급여(세전)', value: won(r.monthlyGross) },
      { label: '국민연금(' + pct(r.rates.pensionEmployee, 2) + ')', value: '−' + won(d.pension) },
      { label: '건강보험(' + pct(r.rates.healthEmployee, 3) + ')', value: '−' + won(d.health) },
      { label: '장기요양보험(건강보험료의 13.14%)', value: '−' + won(d.longTermCare) },
      { label: '고용보험(' + pct(r.rates.employmentEmployee, 1) + ')', value: '−' + won(d.employment) },
      { label: '소득세', value: '−' + won(d.incomeTax) },
      { label: '지방소득세(소득세의 10%)', value: '−' + won(d.localTax) },
      { label: '공제 합계', value: '−' + won(d.total), cls: 'total' },
      { label: '월 실수령액', value: won(r.netMonthly), cls: 'total' }
    ]);

    var bars =
      bar('4대보험(' + pct(insTotal / r.monthlyGross) + ')', won(insTotal), (insTotal / r.monthlyGross) * 100) +
      bar('세금(' + pct(taxTotal / r.monthlyGross) + ')', won(taxTotal), (taxTotal / r.monthlyGross) * 100, 'amber') +
      bar('실수령액(' + pct(r.netMonthly / r.monthlyGross) + ')', won(r.netMonthly), (r.netMonthly / r.monthlyGross) * 100, 'green');

    var compareHTML = '';
    if (cmp.diffMonthly !== 0) {
      compareHTML =
        '<div class="callout"><strong>2027년에는 월 ' + comma(Math.abs(cmp.diffMonthly)) + '원 ' +
        (cmp.diffMonthly < 0 ? '줄어들' : '늘어납') + '니다.</strong> ' +
        '2027년 국민연금 보험료율이 9.5%→10.0%로 오르면서 국민연금만 월 ' + comma(cmp.diffPension) +
        '원 늘지만, 보험료가 소득공제되어 소득세가 조금 줄어 실제 차이는 ' + comma(Math.abs(cmp.diffMonthly)) + '원입니다. ' +
        '2027년 실수령액은 ' + won(cmp.y2027.netMonthly) + '(연 ' + smartWon(cmp.y2027.netAnnual) + ')입니다.</div>';
    }

    out.innerHTML =
      '<div class="result-hero">' +
        '<p class="result-label">' + r.year + '년 월 실수령액</p>' +
        '<p class="result-amount">' + won(r.netMonthly) + '</p>' +
        '<p class="result-sub"><span class="badge neutral">공제율 ' + pct(r.deductionRate) + '</span> 연 실수령 약 ' + smartWon(r.netAnnual) + ' · 연봉 ' + smartWon(r.annualSalary) + '</p>' +
        '<div class="bars">' + bars + '</div>' +
      '</div>' +
      table +
      compareHTML +
      '<p class="note">비과세 식대 ' + won(r.mealAllowance) + '을 반영했습니다. 실제 공제액은 회사가 신고한 보수월액·기준소득월액과 부양가족 수에 따라 달라집니다.</p>';
  }

  /* ---------------- 프리랜서 3.3% ---------------- */

  function readFreelance(root) {
    return {
      totalIncome: numOf(root.querySelector('[data-name="income"]')),
      expenseRate: numOf(root.querySelector('[data-name="expense-rate"]')),
      dependents: Math.max(1, numOf(root.querySelector('[data-name="dependents"]')) || 1),
      children: numOf(root.querySelector('[data-name="children"]')),
      otherDeduction: numOf(root.querySelector('[data-name="other-deduction"]'))
    };
  }

  function renderFreelance(root) {
    var input = readFreelance(root);
    var out = root.querySelector('[data-result]');
    if (!out) return;
    if (!input.totalIncome) {
      out.innerHTML = emptyHTML('freelance', '총수입을 입력하면 정산액이 나옵니다',
        '3.3%로 미리 낸 세금과 실제 종합소득세를 비교해 5월에 돌려받을지, 더 낼지 계산합니다.',
        ['경비율을 바꾸면 결과가 크게 달라집니다.',
         '노란우산·연금보험료는 기타 소득공제에 넣으세요.',
         '입력한 금액은 브라우저 밖으로 나가지 않습니다.']);
      return;
    }
    var r = C.calcFreelance(input);

    var isRefund = r.diff >= 0;
    var table = tableHTML('종합소득세 정산(추정)', [
      { label: '연 총수입', value: won(r.totalIncome) },
      { label: '필요경비(' + r.expenseRate + '%)', value: '−' + won(r.expense) },
      { label: '사업소득금액', value: won(r.businessIncome), cls: 'total' },
      { label: '인적공제(' + r.dependents + '명)', value: '−' + won(r.personalDeduction) },
      { label: '기타 소득공제(노란우산·연금보험료 등)', value: '−' + won(r.otherDeduction) },
      { label: '과세표준', value: won(r.taxableBase), cls: 'total' },
      { label: '산출세액', value: won(r.calculatedTax) },
      { label: '세액공제(자녀·표준)', value: '−' + won(r.credits.total) },
      { label: '결정세액', value: won(r.determinedTax) },
      { label: '지방소득세(10%)', value: won(r.localTax) },
      { label: '총 납부세액', value: won(r.totalDue), cls: 'total' },
      { label: '기납부세액(3.3%)', value: won(r.withheld) },
      { label: isRefund ? '예상 환급액' : '예상 추가납부액', value: (isRefund ? '' : '−') + won(Math.abs(r.diff)), cls: 'total' }
    ]);

    var bars =
      bar('총수입 대비 실효세율', pct(r.effectiveRate, 2), r.effectiveRate * 100, 'amber') +
      bar('3.3% 원천징수', won(r.withheld), r.totalIncome ? (r.withheld / r.totalIncome) * 100 : 0) +
      bar('정산 후 실제 부담', won(r.totalDue), r.totalIncome ? (r.totalDue / r.totalIncome) * 100 : 0, 'green');

    out.innerHTML =
      '<div class="result-hero">' +
        '<p class="result-label">' + (isRefund ? '5월 종합소득세 신고 후 예상 환급액' : '5월 종합소득세 신고 후 예상 추가납부액') + '</p>' +
        '<p class="result-amount' + (isRefund ? '' : ' negative') + '">' + (isRefund ? '' : '−') + won(Math.abs(r.diff)) + '</p>' +
        '<p class="result-sub"><span class="badge' + (isRefund ? '' : ' warn') + '">' + (isRefund ? '환급 예상' : '추가납부 예상') + '</span> 총수입 ' + smartWon(r.totalIncome) + ' · 3.3% 기납부 ' + smartWon(r.withheld) + '</p>' +
        '<div class="bars">' + bars + '</div>' +
      '</div>' +
      table +
      '<div class="tips">' +
        tipHTML('노', '노란우산공제는 연 최대 500만원까지 소득공제됩니다(소기업·소상공인). 위 "기타 소득공제"에 넣어 보세요.') +
        tipHTML('연', '연금저축·IRP 납입액은 별도 세액공제(총급여 5,500만원 이하 15%, 초과 12%) 대상입니다.') +
        tipHTML('경', '단순경비율은 업종코드마다 다릅니다. 실제 경비가 더 많다면 장부(기준경비율) 신고가 유리할 수 있습니다.') +
      '</div>' +
      '<p class="note">3.3%는 소득세 3% + 지방소득세 0.3%입니다. 다음 해 5월에 종합소득세로 정산하며, 필요경비·공제에 따라 환급 또는 추가납부가 생깁니다.</p>';
  }

  /* ---------------- 대출 이자·대환 ---------------- */

  function readLoan(root) {
    return {
      principal: numOf(root.querySelector('[data-name="principal"]')),
      months: numOf(root.querySelector('[data-name="months"]')),
      rate: numOf(root.querySelector('[data-name="rate"]')),
      method: root.querySelector('[data-name="method"]').value,
      newRate: numOf(root.querySelector('[data-name="new-rate"]')),
      feeRate: numOf(root.querySelector('[data-name="fee-rate"]')),
      feeMonths: numOf(root.querySelector('[data-name="fee-months"]'))
    };
  }

  function termText(months) {
    var m = Math.round(months);
    var y = Math.floor(m / 12);
    var r = m % 12;
    if (y <= 0) return m + '개월';
    return y + '년' + (r ? ' ' + r + '개월' : '');
  }

  function renderLoan(root) {
    var input = readLoan(root);
    var out = root.querySelector('[data-result]');
    if (!out) return;
    if (!input.principal || !input.months) {
      out.innerHTML = emptyHTML('loan', '대출금액을 입력하면 월 납입금과 총 이자가 나옵니다',
        '상환 방식에 따라 매달 내는 금액과 총 이자가 크게 달라집니다. 대환(갈아타기) 조건을 넣으면 수수료를 회수하는 데 걸리는 기간까지 계산합니다.',
        ['금액·금리·기간만 넣으면 바로 계산됩니다.',
         '중도상환수수료를 넣으면 갈아타기 손익분기 개월이 나옵니다.',
         '입력한 금액은 브라우저 밖으로 나가지 않습니다.']);
      return;
    }

    var r = C.loanSummary(input);
    var ref = input.newRate > 0 ? C.calcRefinance({
      principal: input.principal,
      months: input.months,
      oldRate: input.rate,
      newRate: input.newRate,
      feeRate: input.feeRate,
      feeMonths: input.feeMonths
    }) : null;

    var methodLabel = r.method === 'principal' ? '원금균등 (첫 달 기준)' :
      r.method === 'bullet' ? '만기일시 (월 이자)' : '원리금균등 (매달 같은 금액)';

    var bars =
      bar('원금(' + pct(r.principal / r.totalPayment, 0) + ')', smartWon(r.principal), r.principal / r.totalPayment * 100) +
      bar('이자(' + pct(r.totalInterest / r.totalPayment, 0) + ')', smartWon(r.totalInterest), r.totalInterest / r.totalPayment * 100, 'amber');

    var table = tableHTML('대출 상환 내역(추정)', [
      { label: '대출금액', value: won(r.principal) },
      { label: '연 이자율', value: r.rate.toFixed(2) + '%' },
      { label: '기간', value: termText(r.months) },
      { label: '상환 방식', value: methodLabel },
      { label: r.method === 'principal' ? '첫 달 납입금' : r.method === 'bullet' ? '월 이자' : '월 납입금', value: won(r.first) },
      { label: r.method === 'bullet' ? '만기 상환액(원금 포함)' : '마지막 달 납입금', value: won(r.last) },
      { label: '총 이자', value: won(r.totalInterest), cls: 'total' },
      { label: '총 상환액', value: won(r.totalPayment), cls: 'total' }
    ]);

    var refHTML = '';
    if (ref && input.newRate > 0) {
      var be = ref.breakEvenMonths;
      var beText = be === null ? '절감액이 없어' : be === 0 ? '수수료가 없어 바로' : be + '개월(약 ' + (be / 12).toFixed(1) + '년)이면';
      refHTML =
        '<div class="callout' + (ref.worth ? '' : ' warn') + '"><strong>' +
        (ref.monthlySave > 0
          ? '갈아타면 월 ' + comma(ref.monthlySave) + '원, 총 ' + smartWon(ref.interestSave) + '을 아낍니다.'
          : '새 금리가 낮지 않아 갈아타도 이자가 줄지 않습니다.') +
        '</strong> ' +
        (ref.monthlySave > 0
          ? '중도상환수수료 ' + won(ref.fee) + '은 ' + beText + ' 회수합니다. 기간 전체로 보면 수수료를 빼고 ' + smartWon(ref.netSave) + ' 이득입니다.'
          : '금리 조건을 다시 확인하세요.') +
        '</div>' +
        tableHTML('대환 손익 비교(같은 잔액·기간, 원리금균등)', [
          { label: '기존 금리 ' + input.rate.toFixed(2) + '% · 월 납입', value: won(ref.before.monthly) },
          { label: '새 금리 ' + input.newRate.toFixed(2) + '% · 월 납입', value: won(ref.after.monthly) },
          { label: '월 절감액', value: (ref.monthlySave > 0 ? '' : '−') + won(Math.abs(ref.monthlySave)), cls: 'total' },
          { label: '기간 전체 이자 절감', value: (ref.interestSave > 0 ? '' : '−') + won(Math.abs(ref.interestSave)) },
          { label: '중도상환수수료(' + input.feeRate.toFixed(2) + '% · 잔여 ' + input.feeMonths + '개월)', value: '−' + won(ref.fee) },
          { label: '수수료 차감 후 순이득', value: (ref.netSave >= 0 ? '' : '−') + won(Math.abs(ref.netSave)), cls: 'total' },
          { label: '손익분기', value: be === null ? '해당 없음' : be + '개월' }
        ]);
    }

    var tips = [
      tipHTML('수', '중도상환수수료는 대출일부터 <b>3년 안에 갚을 때만</b> 부과되고, 남은 기간에 비례해 줄어듭니다. 2025년 1월 개편으로 은행권 주담대 평균은 <b>0.55~0.95%</b> 수준입니다.'),
      tipHTML('D', '대환 심사에서는 기존 대출을 포함한 <b>DSR 40%</b>(은행권) 규제를 다시 봅니다. 총 원리금 상환액이 연소득의 40%를 넘으면 한도가 줄거나 거절될 수 있습니다.'),
      tipHTML('금', '신용점수 상승·소득 증가가 있었다면 갈아타기 전에 <b>금리인하요구권</b>을 먼저 행사해 보세요. 수수료 없이 금리를 낮출 수 있습니다.'),
      tipHTML('변', '변동금리는 기준금리(2026.11.26 <b>3.25%</b>)에 연동돼 월 납입금이 달라집니다. 고정금리와 비교해 5년 이상 총이자를 함께 보세요.')
    ].join('');

    out.innerHTML =
      '<div class="result-hero">' +
        '<p class="result-label">' + (r.method === 'principal' ? '첫 달 납입금(원금균등)' : r.method === 'bullet' ? '월 이자(만기일시)' : '월 납입금(원리금균등)') + '</p>' +
        '<p class="result-amount">' + won(r.first) + '</p>' +
        '<p class="result-sub"><span class="badge neutral">' + termText(r.months) + ' · ' + r.rate.toFixed(2) + '%</span> 총 이자 ' + smartWon(r.totalInterest) + ' · 총 상환 ' + smartWon(r.totalPayment) + '</p>' +
        '<div class="bars">' + bars + '</div>' +
      '</div>' +
      table +
      refHTML +
      '<div class="tips">' + tips + '</div>' +
      '<p class="note">원리금균등은 매달 같은 금액, 원금균등은 원금을 같게 나눠 이자가 줄어드는 방식입니다. 실제 납입금은 은행의 일수 계산·인출일·우대금리에 따라 몇 천원 차이가 날 수 있습니다.</p>';
  }

  /* ---------------- 퇴직금·실업급여 ---------------- */

  function readSeverance(root) {
    return {
      hireDate: root.querySelector('[data-name="hire-date"]').value,
      leaveDate: root.querySelector('[data-name="leave-date"]').value,
      monthlyWage: numOf(root.querySelector('[data-name="monthly"]')),
      bonus: numOf(root.querySelector('[data-name="bonus"]')),
      leaveAllowance: numOf(root.querySelector('[data-name="annual-leave"]')),
      age: numOf(root.querySelector('[data-name="age"]')),
      insuranceYears: numOf(root.querySelector('[data-name="insurance-years"]')),
      insuranceMonths: numOf(root.querySelector('[data-name="insurance-months"]')),
      hours: root.querySelector('[data-name="hours"]').value
    };
  }

  function yearsText(years) {
    var y = Math.floor(years);
    var m = Math.round((years - y) * 12);
    if (m === 12) { y += 1; m = 0; }
    return y + '년' + (m ? ' ' + m + '개월' : '');
  }

  function renderSeverance(root) {
    var input = readSeverance(root);
    var out = root.querySelector('[data-result]');
    if (!out) return;
    if (!input.monthlyWage || !input.hireDate || !input.leaveDate) {
      out.innerHTML = emptyHTML('severance', '입사일과 월급을 넣으면 퇴직금이 나옵니다',
        '근속기간과 최근 3개월 임금으로 퇴직금과 퇴직소득세를 계산하고, 같은 평균임금으로 실업급여 예상액까지 보여 줍니다.',
        ['상여금·연차수당을 넣으면 평균임금이 실제에 가까워집니다.',
         '고용보험 가입기간과 나이로 실업급여 일수가 정해집니다.',
         '입력한 금액은 브라우저 밖으로 나가지 않습니다.']);
      return;
    }
    var r = C.calcSeverance(input);
    if (!r.valid) {
      out.innerHTML = '<div class="callout warn"><strong>날짜를 확인해 주세요.</strong> 퇴사일이 입사일보다 빠르거나 같은 경우 계산할 수 없습니다.</div>';
      return;
    }

    var u = r.unemployment;
    var tax = r.tax;
    var uNote = u.year === 2027
      ? '퇴사일이 2027년이라 2027년 최저임금 ' + comma(u.minWage) + '원 기준 하한액 ' + won(u.lower) + '을 적용했습니다. 현행 상한액 ' + won(u.upper) + '보다 하한액이 높아 하한액이 지급됩니다(고용보험법 제46조 제2항). 상한액을 하한액의 103%(약 70,534원)로 올리는 개정안은 아직 시행 전입니다.'
      : u.legacy
        ? '퇴사일이 2025년 이전이라 종전 기준(상한 66,000원·하한 64,192원, 1일 8시간)이 적용됩니다. 이 계산기는 2026년 기준으로 계산했으니 실제 금액과 다를 수 있습니다.'
        : '퇴사일이 2026년이라 상한액 ' + won(u.upper) + '·하한액 ' + won(u.lower) + '(8시간 기준)을 적용했습니다. 2027년 1월 1일 이후 퇴사하면 하한액이 ' + won(Math.floor(10700 * 8 * 0.8)) + '로 올라갑니다.';

    var payTable = tableHTML('퇴직금과 퇴직소득세(추정)', [
      { label: '근속일수', value: comma(r.days) + '일' },
      { label: '근속연수', value: yearsText(r.years) },
      { label: '3개월 임금총액(상여·연차수당 포함)', value: won(r.wage3) },
      { label: '1일 평균임금', value: won(r.avgDaily) },
      { label: '퇴직금(세전)', value: won(r.gross), cls: 'total' },
      { label: '근속연수공제', value: '−' + won(tax.serviceDeduction) },
      { label: '환산급여', value: won(tax.convertedPay) },
      { label: '환산급여공제', value: '−' + won(tax.convertedDeduction) },
      { label: '과세표준', value: won(tax.taxableBase), cls: 'total' },
      { label: '산출세액(연분연승)', value: won(tax.tax) },
      { label: '지방소득세(10%)', value: won(tax.localTax) },
      { label: '퇴직소득세 합계', value: won(tax.totalTax), cls: 'total' },
      { label: '세후 퇴직금', value: won(r.net), cls: 'total' }
    ]);

    var unempTable = tableHTML('실업급여(구직급여) 예상', [
      { label: '이직일 기준 연도', value: u.year + '년' },
      { label: '기초일액(1일 평균임금)', value: won(u.baseDaily) },
      { label: '1일 구직급여(60%, 상·하한 적용)', value: won(u.daily), cls: 'total' },
      { label: '소정급여일수', value: comma(u.days) + '일' },
      { label: '총 수령액', value: won(u.total), cls: 'total' },
      { label: '월 환산(30일)', value: won(u.monthly30) },
      { label: '상한액 / 하한액', value: won(u.upper) + ' / ' + won(u.lower) }
    ]);

    var tips = [
      tipHTML('14', '퇴직금은 원칙적으로 퇴직일부터 <b>14일 이내</b>에 지급해야 합니다(근로자퇴직급여보장법 제9조). 늦어지면 지연이자(연 20%)를 청구할 수 있습니다.'),
      tipHTML('요', '실업급여는 이직 전 18개월 중 피보험단위기간이 <b>180일 이상</b>이고, 해고·계약만료 같은 비자발적 이직이어야 합니다. 수급기간은 이직 다음날부터 12개월입니다.'),
      tipHTML('자', '자진퇴사도 임금체불·최저임금 미달, 통근이 어려운 사업장 이전, 건강 악화, 육아·간병 같은 <b>정당한 사유</b>면 실업급여를 받을 수 있습니다.'),
      tipHTML('중', '퇴직금을 중간정산한 적이 있다면 입사일 대신 <b>정산일</b>을 넣으세요. 정산 이후 기간만 근속으로 계산합니다.')
    ].join('');

    out.innerHTML =
      '<div class="result-hero">' +
        '<p class="result-label">' + (r.eligible ? '예상 퇴직금(세전)' : '퇴직금 지급 대상 아님') + '</p>' +
        '<p class="result-amount' + (r.eligible ? '' : ' negative') + '">' + won(r.gross) + '</p>' +
        '<p class="result-sub"><span class="badge' + (r.eligible ? '' : ' warn') + '">' + (r.eligible ? '근속 ' + yearsText(r.years) : '근속 1년 미만') + '</span> 1일 평균임금 ' + won(r.avgDaily) + ' · 세후 ' + won(r.net) + '</p>' +
        '<div class="bars">' +
          bar('퇴직소득세 부담', won(tax.totalTax), r.gross ? tax.totalTax / r.gross * 100 : 0, 'amber') +
          bar('세후 수령 비중', won(r.net), r.gross ? r.net / r.gross * 100 : 0, 'green') +
        '</div>' +
      '</div>' +
      (r.eligible ? payTable : '<div class="callout warn"><strong>근속 1년 미만은 법정 퇴직금이 없습니다.</strong> 계속근로기간이 1년 이상이어야 퇴직금이 발생합니다(근로자퇴직급여보장법 제4조). 아래 실업급여는 피보험단위기간 180일을 채우면 받을 수 있습니다.</div>') +
      unempTable +
      '<p class="note">평균임금은 퇴직 전 3개월 임금총액에 연간 상여금·연차수당의 3/12을 더해 3개월 총일수로 나눈 값입니다. ' + uNote + '</p>' +
      '<div class="tips">' + tips + '</div>';
  }

  /* ---------------- 전월세 전환율 ---------------- */

  function readHousing(root) {
    return {
      jeonse: numOf(root.querySelector('[data-name="jeonse"]')),
      deposit: numOf(root.querySelector('[data-name="deposit"]')),
      rent: numOf(root.querySelector('[data-name="rent"]')),
      rate: numOf(root.querySelector('[data-name="rate"]')),
      loanRate: numOf(root.querySelector('[data-name="loan-rate"]')),
      loanShare: numOf(root.querySelector('[data-name="loan-share"]')),
      yieldRate: numOf(root.querySelector('[data-name="yield-rate"]')),
      years: numOf(root.querySelector('[data-name="years"]')),
      income: root.querySelector('[data-name="income"]').value
    };
  }

  function twoColTable(caption, headers, rows) {
    var head = '<thead><tr><th>구분</th><th class="num">' + headers[0] + '</th><th class="num">' + headers[1] + '</th></tr></thead>';
    var body = rows.map(function (r) {
      if (r.span) {
        return '<tr' + (r.cls ? ' class="' + r.cls + '"' : '') + '><th scope="row">' + r.label + '</th><td class="num" colspan="2">' + r.a + '</td></tr>';
      }
      return '<tr' + (r.cls ? ' class="' + r.cls + '"' : '') + '><th scope="row">' + r.label + '</th><td class="num">' + r.a + '</td><td class="num">' + r.b + '</td></tr>';
    }).join('');
    return '<div class="breakdown"><table><caption>' + caption + '</caption>' + head + '<tbody>' + body + '</tbody></table></div>';
  }

  function renderHousing(root) {
    var input = readHousing(root);
    var out = root.querySelector('[data-result]');
    if (!out) return;
    if (!input.jeonse) {
      out.innerHTML = emptyHTML('housing', '전세보증금을 입력하면 비교가 시작됩니다',
        '같은 집의 전세가와 월세 조건을 넣으면 법정 전환율로 적정 월세를 검증하고, 전세대출 이자와 월세를 비교해 어느 쪽이 유리한지 계산합니다.',
        ['법정 전환율 상한(5.25%)을 넘는 월세인지 확인할 수 있습니다.',
         '월세 세액공제와 보증금 기회비용까지 반영합니다.',
         '입력한 금액은 브라우저 밖으로 나가지 않습니다.']);
      return;
    }

    var r = C.calcHousing(input);
    var n = r.years;
    var winner = Math.abs(r.diff) < 10000 ? '비슷합니다' : (r.jeonseWins ? '전세가 유리' : '월세가 유리');
    var diffAbs = Math.abs(r.diff);

    var capText = r.withinCap
      ? '법정 상한 이내 (여유 ' + won(-r.excessRent) + ')'
      : '법정 상한 초과 ' + won(r.excessRent);

    var rateTable = tableHTML('전환율 진단', [
      { label: '이 계약의 전환율', value: r.impliedRate.toFixed(2) + '%' },
      { label: '법정 상한(기준금리 3.25% + 2%)', value: r.legalRate.toFixed(2) + '%' },
      { label: '판정', value: capText, cls: 'total' },
      { label: '법정 상한 기준 최대 월세', value: won(r.legalMaxRent) },
      { label: '현재 월세', value: won(r.rent) },
      { label: '적용 전환율(' + r.rate.toFixed(2) + '%) 기준 최대 월세', value: won(r.convertedMaxRent) },
      { label: '월세 → 전세 환산 보증금', value: won(r.jeonseEquivalent), cls: 'total' }
    ]);

    var costTable = twoColTable(n + '년 총비용 비교', ['전세', '월세'], [
      { label: '보증금', a: won(r.jeonse), b: won(r.deposit) },
      { label: '전세대출(' + r.loanShare + '% · ' + r.loanRate.toFixed(2) + '%)', a: won(r.loanAmount), b: '—' },
      { label: '대출 이자', a: won(r.jeonseInterest), b: '—' },
      { label: '월세(' + n + '년)', a: '—', b: won(r.rentAnnual * n) },
      { label: '월세 세액공제', a: '—', b: r.rentCredit ? '−' + won(r.rentCredit) : '—' },
      { label: '보증금 기회비용', a: won(r.jeonseOpportunity), b: won(r.rentOpportunity) },
      { label: '합계', a: won(r.jeonseCost), b: won(r.rentCost), cls: 'total' },
      { label: '차액', a: (Math.abs(r.diff) < 10000 ? '거의 같음' : (r.diff >= 0 ? '전세가 ' : '월세가 ') + won(diffAbs) + ' 유리'), span: true, cls: 'total' }
    ]);

    var tips = [
      tipHTML('확', '계약 후 <b>확정일자</b>와 전입신고를 해야 보증금 우선변제를 받을 수 있습니다. 전세는 HUG·HF <b>전세보증금 반환보증</b> 가입도 확인하세요.'),
      tipHTML('5', '갱신 계약에서는 보증금과 월세를 환산한 임대료를 <b>5% 넘게</b> 올릴 수 없습니다. 월세를 올리려면 보증금을 낮추는 방식이 함께 검토됩니다.'),
      tipHTML('세', '월세 세액공제는 총급여 5,500만원 이하 <b>17%</b>, 초과 <b>15%</b>, 연 1,000만원 한도입니다. 2027년 귀속분부터 한도가 1,400만원으로 늘어납니다.'),
      tipHTML('상', '법정 전환율 상한은 계약 중이거나 갱신하며 보증금을 월세로 바꿀 때 적용됩니다. <b>새로 맺는 계약</b>의 월세는 당사자가 정합니다.')
    ].join('');

    out.innerHTML =
      '<div class="result-hero">' +
        '<p class="result-label">' + n + '년 기준 ' + winner + '</p>' +
        '<p class="result-amount">' + (Math.abs(r.diff) < 10000 ? '비슷' : won(diffAbs)) + '</p>' +
        '<p class="result-sub"><span class="badge' + (r.withinCap ? '' : ' warn') + '">' + (r.withinCap ? '전환율 상한 이내' : '전환율 상한 초과') + '</span> 전세 ' + smartWon(r.jeonseCost) + ' · 월세 ' + smartWon(r.rentCost) + '</p>' +
        '<div class="bars">' +
          bar('전세 총비용', won(r.jeonseCost), r.jeonseCost + r.rentCost ? r.jeonseCost / (r.jeonseCost + r.rentCost) * 100 : 50) +
          bar('월세 총비용', won(r.rentCost), r.jeonseCost + r.rentCost ? r.rentCost / (r.jeonseCost + r.rentCost) * 100 : 50, 'amber') +
        '</div>' +
      '</div>' +
      rateTable +
      costTable +
      '<div class="tips">' + tips + '</div>' +
      '<p class="note">전세 비용은 전세대출 이자와 자기자본 기회비용, 월세 비용은 월세와 보증금 기회비용에서 세액공제를 뺀 값입니다. 관리비·이사비·중개수수료는 넣지 않았습니다.</p>';
  }

  /* ---------------- 초기화 ---------------- */

  var RENDERERS = {
    yearend: renderYearEnd,
    salary: renderSalary,
    freelance: renderFreelance,
    loan: renderLoan,
    severance: renderSeverance,
    housing: renderHousing
  };

  function initCalculator(root) {
    var type = root.getAttribute('data-calc');
    var render = RENDERERS[type] || renderFreelance;

    bindMoneyInputs(root);

    var run = function () { try { render(root); } catch (e) { console.error(e); } };

    root.addEventListener('input', run);
    root.addEventListener('change', run);

    var resetBtn = root.querySelector('[data-reset]');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        var form = root.querySelector('form');
        if (form) form.reset();
        root.querySelectorAll('[data-money]').forEach(function (el) { formatInput(el); });
        var paid = root.querySelector('[data-name="paid-tax"]');
        if (paid) { paid.value = ''; }
        run();
        var first = root.querySelector('input[data-name]');
        if (first) first.focus();
      });
    }

    var printBtn = root.querySelector('[data-print]');
    if (printBtn) {
      printBtn.addEventListener('click', function () { window.print(); });
    }

    // 예시 값 채우기
    root.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-example]') : null;
      if (!btn) return;
      var sample = EXAMPLES[btn.getAttribute('data-example')] || {};
      Object.keys(sample).forEach(function (k) { setField(root, k, sample[k]); });
      run();
    });

    // 빠른 입력 칩
    root.querySelectorAll('[data-quick-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = root.querySelector('[data-name="' + btn.getAttribute('data-quick-target') + '"]');
        if (!target) return;
        target.value = btn.getAttribute('data-quick-value');
        if (target.hasAttribute('data-money')) formatInput(target);
        run();
      });
    });

    run();
  }

  function init() {
    initTheme();
    initTabs();
    document.querySelectorAll('[data-calc]').forEach(initCalculator);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
