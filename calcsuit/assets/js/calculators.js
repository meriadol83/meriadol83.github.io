/*!
 * CalcSuite Pro v1.0.0 - calculator definitions
 *
 * Every calculator is a plain object:
 *   id, cat, icon, title{}, summary{}, fields[], compute(values, ctx)
 *
 * compute() returns:
 *   { kpis: [{ label{}, value, format, primary, tone, sub{} }],
 *     rows: [{ label{}, value, format, total }],
 *     caption{}, note{}, formula{}, chart{ points: [{label, value}], alt{} } }
 *
 * All maths is deterministic and runs in the browser. No network calls.
 */
(function () {
  'use strict';
  if (typeof CalcSuite === 'undefined') return;

  var r2 = function (v) { return Math.round(v * 100) / 100; };
  var r0 = function (v) { return Math.round(v); };
  var safe = function (v) { return isFinite(v) ? v : 0; };

  var L = {
    calculate: { en: 'Calculate', ko: '계산' }
  };

  /* ================================================================== *
   * 1. Freelance hourly rate
   * ================================================================== */
  CalcSuite.register({
    id: 'freelance-hourly-rate',
    cat: 'freelance',
    icon: '⏱',
    title: { en: 'Freelance Hourly Rate', ko: '프리랜서 시급 계산' },
    summary: {
      en: 'Work back from the income you want to the hourly, day and week rate you must charge — after overhead and profit buffer.',
      ko: '원하는 연 소득에서 출발해, 경비와 이윤을 반영한 시간당·일당·주당 청구 단가를 역산합니다.'
    },
    fields: [
      { key: 'income', type: 'money', def: 70000, min: 0, step: 1000, label: { en: 'Target annual income', ko: '목표 연 소득' }, hint: { en: 'What you want to take home before tax', ko: '세전 본인이 가져갈 금액' } },
      { key: 'billableHours', type: 'number', def: 25, min: 1, max: 80, label: { en: 'Billable hours per week', ko: '주당 청구 가능 시간' }, hint: { en: 'Only hours you can invoice', ko: '실제로 청구할 수 있는 시간' } },
      { key: 'weeks', type: 'number', def: 46, min: 1, max: 52, label: { en: 'Billable weeks per year', ko: '연간 청구 주수' }, hint: { en: '52 minus holidays and admin weeks', ko: '52주에서 휴가·행정 기간 제외' } },
      { key: 'overhead', type: 'percent', def: 15, min: 0, max: 90, label: { en: 'Business overhead', ko: '사업 경비율' }, hint: { en: 'Software, insurance, hardware, workspace', ko: '소프트웨어·보험·장비·작업공간' } },
      { key: 'profit', type: 'percent', def: 10, min: 0, max: 100, label: { en: 'Profit buffer', ko: '이윤 버퍼' }, hint: { en: 'Margin you keep for growth and risk', ko: '성장·리스크 대비로 남기는 비율' } }
    ],
    compute: function (v) {
      var hoursYear = v.billableHours * v.weeks;
      var revenueNeeded = v.income / (1 - v.overhead / 100);
      var hourly = (revenueNeeded / hoursYear) * (1 + v.profit / 100);
      var daily = hourly * 8;
      var weekly = hourly * v.billableHours;
      return {
        kpis: [
          { label: { en: 'Hourly rate', ko: '시간당 단가' }, value: r2(hourly), format: 'money', primary: true },
          { label: { en: 'Day rate (8h)', ko: '일당 (8시간)' }, value: r2(daily), format: 'money' },
          { label: { en: 'Weekly billable revenue', ko: '주당 청구 매출' }, value: r2(weekly), format: 'money' },
          { label: { en: 'Annual revenue needed', ko: '필요 연 매출' }, value: r2(revenueNeeded), format: 'money' }
        ],
        caption: { en: 'How the rate is built', ko: '단가 산출 내역' },
        rows: [
          { label: { en: 'Billable hours per year', ko: '연간 청구 시간' }, value: r0(hoursYear), format: 'digits' },
          { label: { en: 'Income before overhead', ko: '경비 반영 전 필요 금액' }, value: r2(revenueNeeded), format: 'money' },
          { label: { en: 'Overhead absorbed', ko: '경비로 빠지는 금액' }, value: r2(revenueNeeded - v.income), format: 'money' },
          { label: { en: 'Profit buffer added', ko: '이윤 버퍼 금액' }, value: r2(hourly * hoursYear - revenueNeeded), format: 'money' },
          { label: { en: 'Billable revenue at this rate', ko: '이 단가의 연 매출' }, value: r2(hourly * hoursYear), format: 'money', total: true }
        ],
        note: {
          en: 'Taxes are not included. Add your effective tax rate to the target income before using the result.',
          ko: '세금은 포함되지 않습니다. 목표 소득에 실효세율을 더한 뒤 계산하세요.'
        },
        formula: {
          en: 'hoursPerYear = billableHours × weeks\nrevenueNeeded = income ÷ (1 − overhead)\nhourlyRate = (revenueNeeded ÷ hoursPerYear) × (1 + profit)',
          ko: '연간시간 = 주당청구 × 주수\n필요매출 = 목표소득 ÷ (1 − 경비율)\n시급 = (필요매출 ÷ 연간시간) × (1 + 이윤율)'
        }
      };
    }
  });

  /* ================================================================== *
   * 2. Project quote
   * ================================================================== */
  CalcSuite.register({
    id: 'project-quote',
    cat: 'freelance',
    icon: '📄',
    title: { en: 'Project Quote Builder', ko: '프로젝트 견적 계산' },
    summary: {
      en: 'Turn estimated hours into a fixed-price quote with a risk buffer, revision hours, discount and tax — and see the real hourly rate you end up earning.',
      ko: '예상 시간에 리스크 버퍼·수정 시간·할인·세금을 더해 고정가 견적을 만들고, 실제 시간당 수익까지 확인합니다.'
    },
    fields: [
      { key: 'hours', type: 'number', def: 40, min: 0, step: 1, label: { en: 'Estimated hours', ko: '예상 작업 시간' } },
      { key: 'rate', type: 'money', def: 75, min: 0, step: 1, label: { en: 'Hourly rate', ko: '시간당 단가' } },
      { key: 'risk', type: 'percent', def: 15, min: 0, max: 100, label: { en: 'Risk buffer', ko: '리스크 버퍼' }, hint: { en: 'Scope creep, unknowns, rework', ko: '범위 변경·변수·재작업 대비' } },
      { key: 'revisions', type: 'number', def: 6, min: 0, step: 1, label: { en: 'Revision hours included', ko: '포함할 수정 시간' } },
      { key: 'discount', type: 'percent', def: 0, min: 0, max: 100, label: { en: 'Discount', ko: '할인율' } },
      { key: 'tax', type: 'percent', def: 0, min: 0, max: 40, label: { en: 'Tax / VAT', ko: '세금 / 부가세' } }
    ],
    compute: function (v) {
      var base = v.hours * v.rate;
      var riskAmount = base * v.risk / 100;
      var revisionAmount = v.revisions * v.rate;
      var subtotal = base + riskAmount + revisionAmount;
      var discountAmount = subtotal * v.discount / 100;
      var afterDiscount = subtotal - discountAmount;
      var taxAmount = afterDiscount * v.tax / 100;
      var total = afterDiscount + taxAmount;
      var allHours = v.hours + v.revisions;
      var effective = total / (allHours || 1);
      return {
        kpis: [
          { label: { en: 'Quote total', ko: '견적 총액' }, value: r2(total), format: 'money', primary: true },
          { label: { en: 'Effective hourly rate', ko: '실제 시간당 수익' }, value: r2(effective), format: 'money' },
          { label: { en: 'Risk cushion', ko: '리스크 여유분' }, value: r2(riskAmount), format: 'money' },
          { label: { en: 'Quoted hours', ko: '견적에 포함된 시간' }, value: allHours, format: 'number' }
        ],
        caption: { en: 'Quote breakdown', ko: '견적 구성' },
        rows: [
          { label: { en: 'Base labour', ko: '기본 작업비' }, value: r2(base), format: 'money' },
          { label: { en: 'Risk buffer', ko: '리스크 버퍼' }, value: r2(riskAmount), format: 'money' },
          { label: { en: 'Revision hours', ko: '수정 시간' }, value: r2(revisionAmount), format: 'money' },
          { label: { en: 'Subtotal', ko: '소계' }, value: r2(subtotal), format: 'money' },
          { label: { en: 'Discount', ko: '할인' }, value: r2(-discountAmount), format: 'money' },
          { label: { en: 'Tax / VAT', ko: '세금 / 부가세' }, value: r2(taxAmount), format: 'money' },
          { label: { en: 'Total to invoice', ko: '청구 총액' }, value: r2(total), format: 'money', total: true }
        ],
        note: {
          en: 'A risk buffer below 10% usually means you are quoting your best case, not your likely case.',
          ko: '리스크 버퍼가 10% 미만이면 최선의 경우를 견적에 넣은 셈입니다.'
        },
        formula: {
          en: 'subtotal = hours×rate + (hours×rate×risk) + revisions×rate\ntotal = (subtotal − discount) × (1 + tax)',
          ko: '소계 = 시간×단가 + (시간×단가×리스크) + 수정시간×단가\n총액 = (소계 − 할인) × (1 + 세율)'
        }
      };
    }
  });

  /* ================================================================== *
   * 3. Invoice, tax and late fee
   * ================================================================== */
  CalcSuite.register({
    id: 'invoice-late-fee',
    cat: 'freelance',
    icon: '🧾',
    title: { en: 'Invoice Tax & Late Fee', ko: '인보이스 세금·지연료 계산' },
    summary: {
      en: 'Build an invoice total with discount and tax, then work out the late fee an overdue client owes you.',
      ko: '할인·세금을 반영한 인보이스 총액과, 연체된 고객에게 청구할 지연료를 계산합니다.'
    },
    fields: [
      { key: 'amount', type: 'money', def: 2500, min: 0, step: 10, label: { en: 'Invoice amount (excl. tax)', ko: '인보이스 금액 (세전)' } },
      { key: 'discount', type: 'percent', def: 0, min: 0, max: 100, label: { en: 'Early payment discount', ko: '조기 결제 할인' } },
      { key: 'tax', type: 'percent', def: 10, min: 0, max: 40, label: { en: 'Tax / VAT', ko: '세금 / 부가세' } },
      { key: 'daysLate', type: 'number', def: 45, min: 0, step: 1, label: { en: 'Days overdue', ko: '연체 일수' } },
      { key: 'grace', type: 'number', def: 7, min: 0, step: 1, label: { en: 'Grace period (days)', ko: '유예 기간 (일)' } },
      { key: 'fee', type: 'percent', def: 1.5, min: 0, max: 30, step: 0.1, label: { en: 'Late fee per month', ko: '월 지연료율' } }
    ],
    compute: function (v) {
      var net = v.amount * (1 - v.discount / 100);
      var taxAmount = net * v.tax / 100;
      var invoiced = net + taxAmount;
      var chargeableDays = Math.max(0, v.daysLate - v.grace);
      var months = chargeableDays / 30;
      var lateFee = invoiced * (v.fee / 100) * months;
      return {
        kpis: [
          { label: { en: 'Total due now', ko: '현재 청구 총액' }, value: r2(invoiced + lateFee), format: 'money', primary: true },
          { label: { en: 'Late fee', ko: '지연료' }, value: r2(lateFee), format: 'money', tone: lateFee > 0 ? 'neg' : null },
          { label: { en: 'Invoice incl. tax', ko: '세금 포함 인보이스' }, value: r2(invoiced), format: 'money' },
          { label: { en: 'Chargeable months', ko: '지연료 부과 개월' }, value: r2(months), format: 'months' }
        ],
        caption: { en: 'Invoice and late fee', ko: '인보이스·지연료 내역' },
        rows: [
          { label: { en: 'Invoice amount', ko: '인보이스 금액' }, value: r2(v.amount), format: 'money' },
          { label: { en: 'Discount', ko: '할인' }, value: r2(-(v.amount - net)), format: 'money' },
          { label: { en: 'Tax / VAT', ko: '세금 / 부가세' }, value: r2(taxAmount), format: 'money' },
          { label: { en: 'Invoice incl. tax', ko: '세금 포함 금액' }, value: r2(invoiced), format: 'money' },
          { label: { en: 'Days overdue', ko: '연체 일수' }, value: v.daysLate, format: 'digits' },
          { label: { en: 'Grace period', ko: '유예 기간' }, value: v.grace, format: 'digits' },
          { label: { en: 'Chargeable days', ko: '지연료 산정 일수' }, value: chargeableDays, format: 'digits' },
          { label: { en: 'Late fee', ko: '지연료' }, value: r2(lateFee), format: 'money' },
          { label: { en: 'Total due', ko: '총 청구액' }, value: r2(invoiced + lateFee), format: 'money', total: true }
        ],
        note: {
          en: 'Charge what your contract allows. Late fee caps and legal maximums differ by country.',
          ko: '계약서에 정한 범위 안에서만 청구하세요. 지연료 상한은 국가·계약마다 다릅니다.'
        },
        formula: {
          en: 'invoiced = amount × (1 − discount) × (1 + tax)\nmonths = max(0, daysLate − grace) ÷ 30\nlateFee = invoiced × monthlyFee × months',
          ko: '청구액 = 금액 × (1 − 할인) × (1 + 세율)\n개월 = max(0, 연체일 − 유예일) ÷ 30\n지연료 = 청구액 × 월요율 × 개월'
        }
      };
    }
  });

  /* ================================================================== *
   * 4. Salary to hourly
   * ================================================================== */
  CalcSuite.register({
    id: 'salary-hourly',
    cat: 'freelance',
    icon: '💰',
    title: { en: 'Salary ↔ Hourly Converter', ko: '연봉 ↔ 시급 환산' },
    summary: {
      en: 'Convert an annual salary into an honest hourly rate, including the hours you are paid for but do not work because of paid leave.',
      ko: '연봉을 실제 시간당 단가로 환산합니다. 유급휴가로 일하지 않지만 급여를 받는 시간까지 반영합니다.'
    },
    fields: [
      { key: 'salary', type: 'money', def: 72000, min: 0, step: 1000, label: { en: 'Annual gross salary', ko: '연간 세전 급여' } },
      { key: 'hoursWeek', type: 'number', def: 40, min: 1, max: 100, label: { en: 'Contract hours per week', ko: '주당 계약 시간' } },
      { key: 'weeks', type: 'number', def: 52, min: 1, max: 52, label: { en: 'Paid weeks per year', ko: '연간 유급 주수' } },
      { key: 'pto', type: 'number', def: 15, min: 0, max: 60, label: { en: 'Paid leave (days)', ko: '유급휴가 (일)' } }
    ],
    compute: function (v) {
      var contractHours = v.hoursWeek * v.weeks;
      var ptoHours = v.pto * 8;
      var workedHours = Math.max(1, contractHours - ptoHours);
      var hourly = v.salary / (contractHours || 1);
      var effective = v.salary / workedHours;
      var daily = (v.hoursWeek / 5) * (v.salary / (contractHours || 1));
      return {
        kpis: [
          { label: { en: 'Hourly rate (paid hours)', ko: '시급 (유급 시간 기준)' }, value: r2(hourly), format: 'money', primary: true },
          { label: { en: 'Effective hourly (worked)', ko: '실효 시급 (근무 기준)' }, value: r2(effective), format: 'money' },
          { label: { en: 'Daily rate', ko: '일당' }, value: r2(daily), format: 'money' },
          { label: { en: 'Monthly gross', ko: '월 세전 급여' }, value: r2(v.salary / 12), format: 'money' }
        ],
        caption: { en: 'Hours behind the salary', ko: '급여에 포함된 시간' },
        rows: [
          { label: { en: 'Paid hours per year', ko: '연간 유급 시간' }, value: r0(contractHours), format: 'digits' },
          { label: { en: 'Paid leave hours', ko: '유급휴가 시간' }, value: r0(ptoHours), format: 'digits' },
          { label: { en: 'Hours actually worked', ko: '실제 근무 시간' }, value: r0(workedHours), format: 'digits' },
          { label: { en: 'Hourly on paid hours', ko: '유급 시간 기준 시급' }, value: r2(hourly), format: 'money' },
          { label: { en: 'Hourly on worked hours', ko: '근무 시간 기준 시급' }, value: r2(effective), format: 'money', total: true }
        ],
        note: {
          en: 'Freelancers should compare the effective rate with a rate that also covers overhead, unpaid admin time and no-paid-leave risk.',
          ko: '프리랜서는 유급휴가·경비·행정시간이 없는 점까지 반영한 단가와 비교해야 합니다.'
        },
        formula: {
          en: 'paidHours = hoursWeek × weeks\nhourly = salary ÷ paidHours\neffective = salary ÷ (paidHours − ptoDays×8)',
          ko: '유급시간 = 주당시간 × 주수\n시급 = 급여 ÷ 유급시간\n실효시급 = 급여 ÷ (유급시간 − 휴가일×8)'
        }
      };
    }
  });

  /* ================================================================== *
   * 5. Contractor vs employee
   * ================================================================== */
  CalcSuite.register({
    id: 'contractor-vs-employee',
    cat: 'freelance',
    icon: '🤝',
    title: { en: 'Contractor vs Employee Cost', ko: '계약직 vs 정규직 비용' },
    summary: {
      en: 'Compare the true annual cost of an employee (salary, employer taxes, benefits) with a contractor day rate, and find the break-even rate.',
      ko: '정규직의 실제 연간 비용(급여·고용주 부담금·복리후생)과 계약직 비용을 비교하고 손익분기 단가를 구합니다.'
    },
    fields: [
      { key: 'salary', type: 'money', def: 80000, min: 0, step: 1000, label: { en: 'Employee annual salary', ko: '정규직 연봉' } },
      { key: 'tax', type: 'percent', def: 12, min: 0, max: 60, step: 0.5, label: { en: 'Employer contributions', ko: '고용주 부담률' }, hint: { en: 'Payroll tax, insurance, pension', ko: '고용보험·연금 등 사업주 부담' } },
      { key: 'benefits', type: 'money', def: 9000, min: 0, step: 500, label: { en: 'Benefits & overhead', ko: '복리후생·간접비' } },
      { key: 'contractorRate', type: 'money', def: 60, min: 0, step: 1, label: { en: 'Contractor hourly rate', ko: '계약직 시급' } },
      { key: 'contractorHours', type: 'number', def: 1800, min: 1, step: 10, label: { en: 'Contractor hours per year', ko: '계약직 연간 시간' } }
    ],
    compute: function (v) {
      var employerCost = v.salary * (1 + v.tax / 100) + v.benefits;
      var contractorCost = v.contractorRate * v.contractorHours;
      var difference = contractorCost - employerCost;
      var breakEven = employerCost / (v.contractorHours || 1);
      return {
        kpis: [
          { label: { en: 'True employee cost', ko: '정규직 실제 비용' }, value: r2(employerCost), format: 'money', primary: true },
          { label: { en: 'Contractor cost', ko: '계약직 비용' }, value: r2(contractorCost), format: 'money' },
          { label: { en: 'Difference', ko: '차액' }, value: r2(difference), format: 'money', tone: difference > 0 ? 'neg' : 'pos' },
          { label: { en: 'Break-even hourly rate', ko: '손익분기 시급' }, value: r2(breakEven), format: 'money' }
        ],
        caption: { en: 'Cost comparison', ko: '비용 비교' },
        rows: [
          { label: { en: 'Salary', ko: '급여' }, value: r2(v.salary), format: 'money' },
          { label: { en: 'Employer contributions', ko: '고용주 부담금' }, value: r2(v.salary * v.tax / 100), format: 'money' },
          { label: { en: 'Benefits & overhead', ko: '복리후생·간접비' }, value: r2(v.benefits), format: 'money' },
          { label: { en: 'Employee total', ko: '정규직 합계' }, value: r2(employerCost), format: 'money' },
          { label: { en: 'Contractor total', ko: '계약직 합계' }, value: r2(contractorCost), format: 'money' },
          { label: { en: 'Contractor break-even rate', ko: '계약직 손익분기 시급' }, value: r2(breakEven), format: 'money', total: true }
        ],
        note: {
          en: 'Contractors carry their own taxes, equipment and downtime. A rate below break-even is only cheaper on paper.',
          ko: '계약직은 세금·장비·공백 위험을 스스로 부담합니다. 손익분기보다 낮은 단가는 서류상으로만 저렴합니다.'
        },
        formula: {
          en: 'employeeCost = salary × (1 + employerTax) + benefits\nbreakEvenRate = employeeCost ÷ contractorHours',
          ko: '정규직비용 = 급여 × (1 + 부담률) + 복리후생\n손익분기시급 = 정규직비용 ÷ 계약시간'
        }
      };
    }
  });

  /* ================================================================== *
   * 6. SaaS pricing & margin
   * ================================================================== */
  CalcSuite.register({
    id: 'saas-pricing-margin',
    cat: 'saas',
    icon: '💳',
    title: { en: 'SaaS Price & Gross Margin', ko: 'SaaS 가격·매출총이익률' },
    summary: {
      en: 'See the gross profit each subscriber leaves after hosting, support and payment fees, and the price you need for a target margin.',
      ko: '구독자 1명이 남기는 매출총이익(호스팅·지원·결제 수수료 차감 후)과 목표 마진에 필요한 가격을 계산합니다.'
    },
    fields: [
      { key: 'price', type: 'money', def: 49, min: 0, step: 1, label: { en: 'Monthly price per user', ko: '월 구독료' } },
      { key: 'cogs', type: 'money', def: 8, min: 0, step: 0.5, label: { en: 'Hosting & infrastructure', ko: '호스팅·인프라 원가' } },
      { key: 'support', type: 'money', def: 3, min: 0, step: 0.5, label: { en: 'Support cost per user', ko: '사용자당 지원 비용' } },
      { key: 'feePct', type: 'percent', def: 2.9, min: 0, max: 20, step: 0.1, label: { en: 'Payment fee', ko: '결제 수수료율' } },
      { key: 'feeFixed', type: 'money', def: 0.3, min: 0, step: 0.01, label: { en: 'Payment fixed fee', ko: '결제 고정 수수료' } },
      { key: 'target', type: 'percent', def: 75, min: 0, max: 95, label: { en: 'Target gross margin', ko: '목표 매출총이익률' } }
    ],
    compute: function (v) {
      var fees = v.price * v.feePct / 100 + v.feeFixed;
      var cogs = v.cogs + v.support + fees;
      var gross = v.price - cogs;
      var margin = v.price > 0 ? (gross / v.price) * 100 : 0;
      var required = cogs / (1 - v.target / 100);
      return {
        kpis: [
          { label: { en: 'Gross profit / user / mo', ko: '사용자당 월 총이익' }, value: r2(gross), format: 'money', primary: true, tone: gross < 0 ? 'neg' : null },
          { label: { en: 'Gross margin', ko: '매출총이익률' }, value: r2(margin), format: 'percent', tone: margin < 0 ? 'neg' : null },
          { label: { en: `Price for ${r0(v.target)}% margin`, ko: `${r0(v.target)}% 마진 필요 가격` }, value: r2(required), format: 'money' },
          { label: { en: 'Annual profit per 100 users', ko: '100명 기준 연 이익' }, value: r2(gross * 100 * 12), format: 'money' }
        ],
        caption: { en: 'Per-user monthly economics', ko: '사용자당 월 수익 구조' },
        rows: [
          { label: { en: 'Revenue', ko: '매출' }, value: r2(v.price), format: 'money' },
          { label: { en: 'Hosting & infrastructure', ko: '호스팅·인프라' }, value: r2(-v.cogs), format: 'money' },
          { label: { en: 'Support', ko: '지원 비용' }, value: r2(-v.support), format: 'money' },
          { label: { en: 'Payment fees', ko: '결제 수수료' }, value: r2(-fees), format: 'money' },
          { label: { en: 'Gross profit', ko: '매출총이익' }, value: r2(gross), format: 'money', total: true },
          { label: { en: 'Gross margin', ko: '매출총이익률' }, value: r2(margin), format: 'percent' }
        ],
        note: {
          en: 'Gross margin excludes salaries and marketing. Healthy SaaS gross margin is normally 70–85%.',
          ko: '매출총이익률에는 인건비·마케팅비가 빠져 있습니다. 일반적으로 70~85%를 건강한 범위로 봅니다.'
        },
        formula: {
          en: 'costs = hosting + support + (price×fee%) + fixedFee\ngross = price − costs\nrequiredPrice = costs ÷ (1 − targetMargin)',
          ko: '원가 = 호스팅 + 지원 + (가격×수수료율) + 고정수수료\n총이익 = 가격 − 원가\n필요가격 = 원가 ÷ (1 − 목표마진)'
        }
      };
    }
  });

  /* ================================================================== *
   * 7. MRR growth projection
   * ================================================================== */
  CalcSuite.register({
    id: 'saas-mrr-forecast',
    cat: 'saas',
    icon: '📈',
    title: { en: 'MRR Growth Forecast', ko: 'MRR 성장 예측' },
    summary: {
      en: 'Project monthly recurring revenue from new MRR, churn and expansion, and see ARR, net revenue retention and customer lifetime value.',
      ko: '신규 MRR·이탈률·확장 매출로 월 반복 매출을 예측하고 ARR, 순매출유지율, 고객생애가치를 확인합니다.'
    },
    fields: [
      { key: 'mrr', type: 'money', def: 10000, min: 0, step: 100, label: { en: 'Current MRR', ko: '현재 MRR' } },
      { key: 'customers', type: 'number', def: 200, min: 1, step: 1, label: { en: 'Active customers', ko: '활성 고객 수' } },
      { key: 'newMrr', type: 'money', def: 1500, min: 0, step: 100, label: { en: 'New MRR per month', ko: '월 신규 MRR' } },
      { key: 'churn', type: 'percent', def: 3, min: 0, max: 100, step: 0.1, label: { en: 'Monthly churn', ko: '월 이탈률' } },
      { key: 'expansion', type: 'percent', def: 1, min: 0, max: 100, step: 0.1, label: { en: 'Monthly expansion', ko: '월 확장 매출률' } },
      { key: 'margin', type: 'percent', def: 80, min: 0, max: 100, label: { en: 'Gross margin', ko: '매출총이익률' } },
      { key: 'months', type: 'number', def: 12, min: 1, max: 60, label: { en: 'Forecast months', ko: '예측 개월' } }
    ],
    compute: function (v) {
      var mrr = v.mrr;
      var points = [];
      var netRate = (1 - v.churn / 100 + v.expansion / 100);
      for (var i = 1; i <= Math.min(v.months, 24); i++) {
        mrr = mrr * netRate + v.newMrr;
        points.push({ label: 'M' + i, value: r0(mrr) });
      }
      var end = mrr;
      var arpu = v.customers > 0 ? v.mrr / v.customers : 0;
      var ltv = v.churn > 0 ? arpu * (v.margin / 100) / (v.churn / 100) : 0;
      var nrr = netRate * 100;
      return {
        kpis: [
          { label: { en: `MRR after ${v.months} months`, ko: `${v.months}개월 후 MRR` }, value: r0(end), format: 'money', primary: true },
          { label: { en: 'Projected ARR', ko: '예상 ARR' }, value: r0(end * 12), format: 'money' },
          { label: { en: 'Net revenue retention', ko: '순매출유지율' }, value: r2(nrr), format: 'percent', tone: nrr >= 100 ? 'pos' : 'neg' },
          { label: { en: 'Lifetime value (gross)', ko: '고객생애가치 (총이익 기준)' }, value: r0(ltv), format: 'money' }
        ],
        caption: { en: 'Growth inputs', ko: '성장 지표' },
        rows: [
          { label: { en: 'ARPU', ko: '고객당 평균 매출' }, value: r2(arpu), format: 'money' },
          { label: { en: 'Monthly churn', ko: '월 이탈률' }, value: r2(v.churn), format: 'percent' },
          { label: { en: 'Monthly expansion', ko: '월 확장률' }, value: r2(v.expansion), format: 'percent' },
          { label: { en: 'New MRR added over period', ko: '기간 내 신규 MRR 합계' }, value: r0(v.newMrr * v.months), format: 'money' },
          { label: { en: 'MRR at end of period', ko: '기간 말 MRR' }, value: r0(end), format: 'money', total: true }
        ],
        chart: { points: points, alt: { en: 'Projected MRR by month', ko: '월별 예상 MRR' } },
        note: {
          en: 'Later months compound. Churn above expansion means growth depends entirely on new MRR.',
          ko: '뒤로 갈수록 복리로 쌓입니다. 이탈이 확장보다 크면 성장은 신규 MRR에만 의존합니다.'
        },
        formula: {
          en: 'netRate = 1 − churn + expansion\nMRR(n) = MRR(n−1) × netRate + newMRR\nLTV = ARPU × grossMargin ÷ churn',
          ko: '순증가율 = 1 − 이탈 + 확장\nMRR(n) = MRR(n−1) × 순증가율 + 신규MRR\nLTV = ARPU × 총이익률 ÷ 이탈률'
        }
      };
    }
  });

  /* ================================================================== *
   * 8. E-commerce product profit & break-even price
   * ================================================================== */
  CalcSuite.register({
    id: 'product-profit',
    cat: 'ecommerce',
    icon: '🛍',
    title: { en: 'Product Profit & Break-even Price', ko: '상품 수익·손익분기 가격' },
    summary: {
      en: 'Per-order profit after COGS, shipping, marketplace and payment fees, ad spend and returns — plus the lowest price you can charge.',
      ko: '원가·배송·마켓 수수료·결제 수수료·광고비·반품을 반영한 주문당 이익과 최저 판매가를 계산합니다.'
    },
    fields: [
      { key: 'price', type: 'money', def: 39.99, min: 0, step: 0.5, label: { en: 'Sale price', ko: '판매가' } },
      { key: 'cogs', type: 'money', def: 9, min: 0, step: 0.5, label: { en: 'Product cost (COGS)', ko: '상품 원가' } },
      { key: 'shipping', type: 'money', def: 4.5, min: 0, step: 0.5, label: { en: 'Shipping & fulfilment', ko: '배송·풀필먼트' } },
      { key: 'marketFee', type: 'percent', def: 6.5, min: 0, max: 40, step: 0.1, label: { en: 'Marketplace fee', ko: '마켓 수수료율' } },
      { key: 'payFee', type: 'percent', def: 3, min: 0, max: 20, step: 0.1, label: { en: 'Payment fee', ko: '결제 수수료율' } },
      { key: 'payFixed', type: 'money', def: 0.3, min: 0, step: 0.01, label: { en: 'Payment fixed fee', ko: '결제 고정 수수료' } },
      { key: 'adCost', type: 'money', def: 6, min: 0, step: 0.5, label: { en: 'Ad cost per order', ko: '주문당 광고비' } },
      { key: 'returns', type: 'percent', def: 3, min: 0, max: 100, step: 0.5, label: { en: 'Return rate', ko: '반품률' } }
    ],
    compute: function (v) {
      var marketFee = v.price * v.marketFee / 100;
      var payFee = v.price * v.payFee / 100 + v.payFixed;
      var fees = marketFee + payFee;
      var contribution = v.price - v.cogs - v.shipping - fees;
      var profit = contribution - v.adCost;
      var margin = v.price > 0 ? profit / v.price * 100 : 0;
      var varRate = (v.marketFee + v.payFee) / 100;
      var breakEven = (v.cogs + v.shipping + v.payFixed + v.adCost) / (1 - varRate);
      var lossPerReturn = v.cogs + v.shipping;
      var expected = profit * (1 - v.returns / 100) - lossPerReturn * (v.returns / 100);
      return {
        kpis: [
          { label: { en: 'Profit per order', ko: '주문당 순이익' }, value: r2(profit), format: 'money', primary: true, tone: profit < 0 ? 'neg' : 'pos' },
          { label: { en: 'Net margin', ko: '순이익률' }, value: r2(margin), format: 'percent', tone: margin < 0 ? 'neg' : null },
          { label: { en: 'Break-even price', ko: '손익분기 판매가' }, value: r2(breakEven), format: 'money' },
          { label: { en: 'Max ad spend / order', ko: '주문당 최대 광고비' }, value: r2(contribution), format: 'money' }
        ],
        caption: { en: 'Per-order economics', ko: '주문당 수익 구조' },
        rows: [
          { label: { en: 'Sale price', ko: '판매가' }, value: r2(v.price), format: 'money' },
          { label: { en: 'Marketplace fee', ko: '마켓 수수료' }, value: r2(-marketFee), format: 'money' },
          { label: { en: 'Payment fee', ko: '결제 수수료' }, value: r2(-payFee), format: 'money' },
          { label: { en: 'Product cost', ko: '상품 원가' }, value: r2(-v.cogs), format: 'money' },
          { label: { en: 'Shipping', ko: '배송비' }, value: r2(-v.shipping), format: 'money' },
          { label: { en: 'Contribution before ads', ko: '광고 전 공헌이익' }, value: r2(contribution), format: 'money' },
          { label: { en: 'Ad cost', ko: '광고비' }, value: r2(-v.adCost), format: 'money' },
          { label: { en: 'Profit per order', ko: '주문당 이익' }, value: r2(profit), format: 'money' },
          { label: { en: 'Expected profit incl. returns', ko: '반품 반영 기대 이익' }, value: r2(expected), format: 'money', total: true }
        ],
        note: {
          en: 'Returns are modelled as losing the product cost and outbound shipping. Refund fee rules differ per marketplace.',
          ko: '반품은 상품 원가와 발송 배송비를 잃는 것으로 계산했습니다. 환불 수수료 규정은 마켓마다 다릅니다.'
        },
        formula: {
          en: 'fees = price×marketFee + price×payFee + payFixed\nprofit = price − cogs − shipping − fees − adCost\nbreakEvenPrice = (cogs + shipping + payFixed + adCost) ÷ (1 − marketFee − payFee)',
          ko: '수수료 = 가격×마켓수수료율 + 가격×결제수수료율 + 고정수수료\n이익 = 가격 − 원가 − 배송 − 수수료 − 광고비\n손익분기가격 = (원가+배송+고정수수료+광고비) ÷ (1 − 수수료율 합)'
        }
      };
    }
  });

  /* ================================================================== *
   * 9. Ad ROAS & profit
   * ================================================================== */
  CalcSuite.register({
    id: 'roas-profit',
    cat: 'ecommerce',
    icon: '📊',
    title: { en: 'ROAS & Ad Profit', ko: 'ROAS·광고 수익성' },
    summary: {
      en: 'Turn ad spend and attributed revenue into ROAS, ACOS and real profit, and find the ROAS below which ads lose money.',
      ko: '광고비와 귀속 매출로 ROAS·ACOS·실제 이익을 계산하고, 손실로 돌아서는 ROAS 기준선을 구합니다.'
    },
    fields: [
      { key: 'spend', type: 'money', def: 5000, min: 0, step: 100, label: { en: 'Ad spend', ko: '광고비' } },
      { key: 'revenue', type: 'money', def: 20000, min: 0, step: 100, label: { en: 'Revenue from ads', ko: '광고 귀속 매출' } },
      { key: 'cogsPct', type: 'percent', def: 35, min: 0, max: 100, step: 0.5, label: { en: 'COGS (% of revenue)', ko: '원가율 (매출 대비)' } },
      { key: 'feesPct', type: 'percent', def: 8, min: 0, max: 60, step: 0.5, label: { en: 'Fees & shipping (% of revenue)', ko: '수수료·배송 (매출 대비)' } }
    ],
    compute: function (v) {
      var gross = v.revenue * (1 - v.cogsPct / 100 - v.feesPct / 100);
      var profit = gross - v.spend;
      var roas = v.spend > 0 ? v.revenue / v.spend : 0;
      var acos = v.revenue > 0 ? v.spend / v.revenue * 100 : 0;
      var marginRatio = 1 - v.cogsPct / 100 - v.feesPct / 100;
      var breakEvenRoas = marginRatio > 0 ? 1 / marginRatio : 0;
      return {
        kpis: [
          { label: { en: 'ROAS', ko: 'ROAS' }, value: r2(roas), format: 'number', primary: true, sub: { en: 'Revenue per 1 spent', ko: '지출 1당 매출' } },
          { label: { en: 'Break-even ROAS', ko: '손익분기 ROAS' }, value: r2(breakEvenRoas), format: 'number' },
          { label: { en: 'Profit from ads', ko: '광고 이익' }, value: r2(profit), format: 'money', tone: profit < 0 ? 'neg' : 'pos' },
          { label: { en: 'ACOS', ko: 'ACOS' }, value: r2(acos), format: 'percent' }
        ],
        caption: { en: 'Ad account breakdown', ko: '광고 손익 내역' },
        rows: [
          { label: { en: 'Revenue', ko: '매출' }, value: r2(v.revenue), format: 'money' },
          { label: { en: 'COGS', ko: '원가' }, value: r2(-v.revenue * v.cogsPct / 100), format: 'money' },
          { label: { en: 'Fees & shipping', ko: '수수료·배송' }, value: r2(-v.revenue * v.feesPct / 100), format: 'money' },
          { label: { en: 'Gross profit before ads', ko: '광고 전 총이익' }, value: r2(gross), format: 'money' },
          { label: { en: 'Ad spend', ko: '광고비' }, value: r2(-v.spend), format: 'money' },
          { label: { en: 'Profit', ko: '이익' }, value: r2(profit), format: 'money', total: true }
        ],
        note: {
          en: 'Below break-even ROAS every extra sale loses money. Above it, scaling spend is usually safe until CPA rises.',
          ko: '손익분기 ROAS 아래에서는 판매가 늘수록 손실이 커집니다. 그 위에서는 CPA가 오르기 전까지 확장이 안전합니다.'
        },
        formula: {
          en: 'ROAS = revenue ÷ spend\nACOS = spend ÷ revenue\nbreakEvenROAS = 1 ÷ (1 − cogs% − fees%)',
          ko: 'ROAS = 매출 ÷ 광고비\nACOS = 광고비 ÷ 매출\n손익분기ROAS = 1 ÷ (1 − 원가율 − 수수료율)'
        }
      };
    }
  });

  /* ================================================================== *
   * 10. Loan & amortization
   * ================================================================== */
  CalcSuite.register({
    id: 'loan-amortization',
    cat: 'finance',
    icon: '🏦',
    title: { en: 'Loan Payment & Early Payoff', ko: '대출 상환·중도상환' },
    summary: {
      en: 'Monthly payment, total interest and payoff date for a fixed-rate loan — and what an extra monthly payment saves you.',
      ko: '고정금리 대출의 월 상환액·총 이자·완납 시점과, 매달 추가 상환할 때 절약되는 금액을 계산합니다.'
    },
    fields: [
      { key: 'principal', type: 'money', def: 25000, min: 0, step: 500, label: { en: 'Loan amount', ko: '대출 금액' } },
      { key: 'rate', type: 'percent', def: 7.5, min: 0, max: 60, step: 0.1, label: { en: 'Annual interest rate', ko: '연 이자율' } },
      { key: 'months', type: 'number', def: 60, min: 1, max: 480, step: 1, label: { en: 'Term (months)', ko: '상환 기간 (개월)' } },
      { key: 'extra', type: 'money', def: 0, min: 0, step: 10, label: { en: 'Extra payment per month', ko: '월 추가 상환액' } }
    ],
    compute: function (v) {
      var i = v.rate / 1200;
      var base = v.principal * i / (1 - Math.pow(1 + i, -v.months));
      if (i === 0) base = v.principal / v.months;
      var payment = base + v.extra;

      function simulate(extraPayment) {
        var balance = v.principal;
        var months = 0;
        var interest = 0;
        var series = [];
        var yearlyBalance = balance;
        while (balance > 0.005 && months < 1200) {
          var interestPart = balance * i;
          var principalPart = (base + extraPayment) - interestPart;
          if (principalPart <= 0) { months = 1200; break; }
          balance = balance - principalPart;
          interest += interestPart;
          months++;
          if (months % 12 === 0 && series.length < 40) {
            series.push({ label: 'Y' + (months / 12), value: r0(Math.max(balance, 0)) });
          }
        }
        return { months: months, interest: interest, series: series, balance: Math.max(balance, 0) };
      }

      var plain = simulate(0);
      var withExtra = simulate(v.extra);
      var interestSaved = plain.interest - withExtra.interest;
      var monthsSaved = plain.months - withExtra.months;
      var series = withExtra.series.length ? withExtra.series : plain.series;
      if (series.length && v.extra === 0) {
        series = series.map(function (p, idx) { return { label: p.label, value: p.value, alt: idx === series.length - 1 }; });
      }

      return {
        kpis: [
          { label: { en: 'Monthly payment', ko: '월 상환액' }, value: r2(payment), format: 'money', primary: true },
          { label: { en: 'Total interest', ko: '총 이자' }, value: r2(withExtra.interest), format: 'money' },
          { label: { en: 'Payoff time', ko: '완납 기간' }, value: withExtra.months, format: 'digits', sub: { en: 'months', ko: '개월' } },
          { label: { en: 'Interest saved', ko: '절약 이자' }, value: r2(interestSaved), format: 'money', tone: interestSaved > 0 ? 'pos' : null }
        ],
        caption: { en: 'Repayment summary', ko: '상환 요약' },
        rows: [
          { label: { en: 'Principal', ko: '원금' }, value: r2(v.principal), format: 'money' },
          { label: { en: 'Base monthly payment', ko: '기본 월 상환액' }, value: r2(base), format: 'money' },
          { label: { en: 'Extra per month', ko: '월 추가 상환액' }, value: r2(v.extra), format: 'money' },
          { label: { en: 'Total paid with extra', ko: '추가 상환 반영 총액' }, value: r2(v.principal + withExtra.interest), format: 'money' },
          { label: { en: 'Total interest without extra', ko: '추가 상환 없을 때 총 이자' }, value: r2(plain.interest), format: 'money' },
          { label: { en: 'Months saved', ko: '단축 개월' }, value: monthsSaved, format: 'digits' },
          { label: { en: 'Total interest with extra', ko: '추가 상환 반영 총 이자' }, value: r2(withExtra.interest), format: 'money', total: true }
        ],
        chart: { points: series, alt: { en: 'Remaining balance by year', ko: '연도별 잔액' } },
        note: {
          en: 'Assumes a fixed rate and no fees. Early repayment penalties are not included.',
          ko: '고정금리·수수료 없음을 가정합니다. 중도상환수수료는 포함되지 않습니다.'
        },
        formula: {
          en: 'payment = P × i ÷ (1 − (1 + i)^−n),  i = annualRate ÷ 1200\nTotal interest is summed from a month-by-month schedule.',
          ko: '월상환액 = 원금 × 월이자율 ÷ (1 − (1 + 월이자율)^−개월)\n총 이자는 월별 상환표를 합산해 계산합니다.'
        }
      };
    }
  });

  /* ================================================================== *
   * 11. Break-even
   * ================================================================== */
  CalcSuite.register({
    id: 'break-even',
    cat: 'finance',
    icon: '⚖️',
    title: { en: 'Break-even Calculator', ko: '손익분기점 계산' },
    summary: {
      en: 'How many units and how much revenue you need to cover fixed costs, with the contribution margin behind it.',
      ko: '고정비를 회수하기 위한 판매 수량·매출과, 그 바탕이 되는 공헌이익을 계산합니다.'
    },
    fields: [
      { key: 'fixed', type: 'money', def: 12000, min: 0, step: 500, label: { en: 'Fixed costs per period', ko: '기간 고정비' } },
      { key: 'price', type: 'money', def: 45, min: 0, step: 1, label: { en: 'Price per unit', ko: '단위 판매가' } },
      { key: 'variable', type: 'money', def: 18, min: 0, step: 1, label: { en: 'Variable cost per unit', ko: '단위 변동비' } }
    ],
    compute: function (v) {
      var cm = v.price - v.variable;
      var units = cm > 0 ? v.fixed / cm : 0;
      var unitsCeil = Math.ceil(units);
      var revenue = unitsCeil * v.price;
      var cmRatio = v.price > 0 ? cm / v.price * 100 : 0;
      return {
        kpis: [
          { label: { en: 'Break-even units', ko: '손익분기 수량' }, value: unitsCeil, format: 'digits', primary: true },
          { label: { en: 'Break-even revenue', ko: '손익분기 매출' }, value: r2(revenue), format: 'money' },
          { label: { en: 'Contribution / unit', ko: '단위당 공헌이익' }, value: r2(cm), format: 'money', tone: cm > 0 ? 'pos' : 'neg' },
          { label: { en: 'Contribution margin', ko: '공헌이익률' }, value: r2(cmRatio), format: 'percent' }
        ],
        caption: { en: 'Break-even detail', ko: '손익분기 상세' },
        rows: [
          { label: { en: 'Price per unit', ko: '단위 판매가' }, value: r2(v.price), format: 'money' },
          { label: { en: 'Variable cost', ko: '단위 변동비' }, value: r2(-v.variable), format: 'money' },
          { label: { en: 'Contribution per unit', ko: '단위 공헌이익' }, value: r2(cm), format: 'money' },
          { label: { en: 'Fixed costs', ko: '고정비' }, value: r2(v.fixed), format: 'money' },
          { label: { en: 'Exact units needed', ko: '필요 수량 (정확값)' }, value: r2(units), format: 'number' },
          { label: { en: 'Units to sell (rounded up)', ko: '판매 수량 (올림)' }, value: unitsCeil, format: 'digits' },
          { label: { en: 'Revenue at break-even', ko: '손익분기 매출' }, value: r2(revenue), format: 'money', total: true }
        ],
        note: {
          en: 'Every unit above break-even adds the full contribution margin to profit.',
          ko: '손익분기 이후의 판매 1건은 공헌이익 전액이 이익으로 남습니다.'
        },
        formula: {
          en: 'contribution = price − variableCost\nunits = fixedCosts ÷ contribution\nbreakEvenRevenue = units × price',
          ko: '공헌이익 = 판매가 − 변동비\n수량 = 고정비 ÷ 공헌이익\n손익분기매출 = 수량 × 판매가'
        }
      };
    }
  });

  /* ================================================================== *
   * 12. Markup ↔ margin
   * ================================================================== */
  CalcSuite.register({
    id: 'markup-margin',
    cat: 'finance',
    icon: '🏷',
    title: { en: 'Markup vs Margin (with Discount)', ko: '마크업·마진·할인 계산' },
    summary: {
      en: 'Convert cost and markup into price and margin, then see what a discount really does to your profit.',
      ko: '원가와 마크업으로 판매가·마진을 구하고, 할인이 실제 이익을 얼마나 깎는지 확인합니다.'
    },
    fields: [
      { key: 'cost', type: 'money', def: 20, min: 0, step: 0.5, label: { en: 'Unit cost', ko: '단위 원가' } },
      { key: 'markup', type: 'percent', def: 50, min: 0, max: 1000, step: 1, label: { en: 'Markup on cost', ko: '원가 대비 마크업' } },
      { key: 'discount', type: 'percent', def: 10, min: 0, max: 90, step: 1, label: { en: 'Discount offered', ko: '할인율' } }
    ],
    compute: function (v) {
      var price = v.cost * (1 + v.markup / 100);
      var profit = price - v.cost;
      var margin = price > 0 ? profit / price * 100 : 0;
      var finalPrice = price * (1 - v.discount / 100);
      var finalProfit = finalPrice - v.cost;
      var finalMargin = finalPrice > 0 ? finalProfit / finalPrice * 100 : 0;
      return {
        kpis: [
          { label: { en: 'Selling price', ko: '판매가' }, value: r2(price), format: 'money', primary: true },
          { label: { en: 'Gross margin', ko: '매출총이익률' }, value: r2(margin), format: 'percent' },
          { label: { en: 'Price after discount', ko: '할인 후 판매가' }, value: r2(finalPrice), format: 'money' },
          { label: { en: 'Margin after discount', ko: '할인 후 이익률' }, value: r2(finalMargin), format: 'percent', tone: finalMargin < 0 ? 'neg' : null }
        ],
        caption: { en: 'Price build-up', ko: '가격 구성' },
        rows: [
          { label: { en: 'Unit cost', ko: '단위 원가' }, value: r2(v.cost), format: 'money' },
          { label: { en: 'Markup amount', ko: '마크업 금액' }, value: r2(profit), format: 'money' },
          { label: { en: 'Selling price', ko: '판매가' }, value: r2(price), format: 'money' },
          { label: { en: 'Gross margin at full price', ko: '정가 기준 이익률' }, value: r2(margin), format: 'percent' },
          { label: { en: 'Discount amount', ko: '할인 금액' }, value: r2(-(price - finalPrice)), format: 'money' },
          { label: { en: 'Profit after discount', ko: '할인 후 이익' }, value: r2(finalProfit), format: 'money', total: true },
          { label: { en: 'Margin after discount', ko: '할인 후 이익률' }, value: r2(finalMargin), format: 'percent' }
        ],
        note: {
          en: 'A 20% discount on a 50% markup cuts gross profit by 40%. Discounts hit margin faster than markup builds it.',
          ko: '마크업 50% 상품에 20% 할인을 하면 총이익이 40% 줄어듭니다. 할인은 마크업보다 빠르게 이익을 깎습니다.'
        },
        formula: {
          en: 'price = cost × (1 + markup)\nmargin = (price − cost) ÷ price\nfinalProfit = price × (1 − discount) − cost',
          ko: '판매가 = 원가 × (1 + 마크업)\n이익률 = (판매가 − 원가) ÷ 판매가\n할인후이익 = 판매가 × (1 − 할인) − 원가'
        }
      };
    }
  });

})();
