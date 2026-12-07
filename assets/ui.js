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

  /* ---------------- 초기화 ---------------- */

  function initCalculator(root) {
    var type = root.getAttribute('data-calc');
    var render = type === 'yearend' ? renderYearEnd : type === 'salary' ? renderSalary : renderFreelance;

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
