/*!
 * 생활계산소 - 계산 엔진 (calc.js)
 * 2026년 귀속 연말정산 · 2026/2027 월급 실수령액 · 프리랜서 3.3% 원천징수
 *
 * 모든 계산은 브라우저 안에서만 이루어지며 어떤 값도 서버로 전송되지 않습니다.
 * 기준: 2026-12-07 현재 시행 법령(소득세법, 조세특례제한법, 4대보험 요율 고시)
 * 참고: 계산 결과는 추정치입니다. 실제 세액은 회사 연말정산·국세청 신고 결과가 기준입니다.
 */
(function (root) {
  'use strict';

  /* ---------------- 공통 상수 ---------------- */

  // 종합소득세 기본세율 (2023년 개정, 2026년 귀속 동일)
  var TAX_BRACKETS = [
    { upTo: 14000000, rate: 0.06, deduction: 0 },
    { upTo: 50000000, rate: 0.15, deduction: 1260000 },
    { upTo: 88000000, rate: 0.24, deduction: 5760000 },
    { upTo: 150000000, rate: 0.35, deduction: 15440000 },
    { upTo: 300000000, rate: 0.38, deduction: 19940000 },
    { upTo: 500000000, rate: 0.40, deduction: 25940000 },
    { upTo: 1000000000, rate: 0.42, deduction: 35940000 },
    { upTo: Infinity, rate: 0.45, deduction: 65940000 }
  ];

  var RATES_2026 = {
    year: 2026,
    pensionEmployee: 0.0475,      // 국민연금 근로자 4.75% (총 9.5%)
    healthEmployee: 0.03595,      // 건강보험 근로자 3.595% (총 7.19%)
    longTermCareOfHealth: 0.1314, // 장기요양 = 건강보험료 × 13.14% (소득 대비 0.9448%)
    employmentEmployee: 0.009,    // 고용보험(실업급여) 근로자 0.9%
    pensionBaseCapMonthly: 6590000, // 기준소득월액 상한 (2026.7.1~2027.6.30)
    pensionBaseFloorMonthly: 410000,
    healthPremiumCapEmployee: 4591740 // 보수월액보험료 본인 부담 상한
  };

  var RATES_2027 = {
    year: 2027,
    pensionEmployee: 0.05,        // 국민연금 10% (근로자 5.0%) - 법 부칙 확정
    healthEmployee: 0.03595,      // 건강보험 7.19% 동결 (2026.9.8. 건정심 의결)
    longTermCareOfHealth: 0.1314, // 2027년 요율 미확정 → 2026년 값으로 추정
    employmentEmployee: 0.009,    // 2027년 요율 미확정 → 2026년 값으로 추정
    pensionBaseCapMonthly: 6590000,
    pensionBaseFloorMonthly: 410000,
    healthPremiumCapEmployee: 4591740
  };

  var LIMITS = {
    personalPerPerson: 1500000,
    earnedIncomeDeductionCap: 20000000,
    cardThresholdRate: 0.25,
    cardBaseLimit: { under70: [3000000, 3500000, 4000000], over70: [2500000, 2750000, 3000000] },
    cardAddLimit: { under70: 3000000, over70: 2000000 },
    rentLimit: 10000000,
    rentIncomeLimit: 80000000,
    pensionSavingLimit: 9000000,
    insuranceLimit: 1000000,
    medicalLimit: 7000000,
    medicalThresholdRate: 0.03,
    educationLimit: 3000000,
    universityLimit: 9000000,
    standardCredit: 130000,
    localTaxRate: 0.1
  };

  /* ---------------- 유틸 ---------------- */

  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function clampNonNeg(v) {
    var n = num(v);
    return n > 0 ? n : 0;
  }

  function floor10(v) {
    return Math.floor(v / 10) * 10;
  }

  /* ---------------- 소득세 기본 계산 ---------------- */

  // 근로소득공제 (소득세법 §47)
  function earnedIncomeDeduction(total) {
    var t = clampNonNeg(total);
    if (t <= 0) return 0;
    var d;
    if (t <= 5000000) d = t * 0.7;
    else if (t <= 15000000) d = 3500000 + (t - 5000000) * 0.4;
    else if (t <= 45000000) d = 7500000 + (t - 15000000) * 0.15;
    else if (t <= 100000000) d = 12000000 + (t - 45000000) * 0.05;
    else d = 14750000 + (t - 100000000) * 0.02;
    return Math.min(Math.round(d), LIMITS.earnedIncomeDeductionCap, Math.round(t));
  }

  // 과세표준 → 산출세액 (누진세율)
  function progressiveTax(base) {
    var b = clampNonNeg(base);
    if (b <= 0) return 0;
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      var br = TAX_BRACKETS[i];
      if (b <= br.upTo) {
        return Math.max(0, Math.round(b * br.rate - br.deduction));
      }
    }
    return 0;
  }

  // 근로소득세액공제 (소득세법 §59, 한도 20만~74만원)
  function laborTaxCredit(tax, totalSalary) {
    var t = clampNonNeg(tax);
    if (t <= 0) return 0;
    var calc = t <= 1300000 ? t * 0.55 : 715000 + (t - 1300000) * 0.3;
    var salary = clampNonNeg(totalSalary);
    var limit;
    if (salary <= 33000000) {
      limit = 740000;
    } else if (salary <= 70000000) {
      limit = Math.max(660000, 740000 - (salary - 33000000) * 0.008);
    } else if (salary <= 120000000) {
      limit = Math.max(500000, 660000 - (salary - 70000000) * 0.5);
    } else {
      limit = Math.max(200000, 500000 - (salary - 120000000) * 0.5);
    }
    return Math.round(Math.min(calc, limit));
  }

  // 자녀세액공제 (2026년 귀속: 만 9세 이상, 1명 25만 / 2명 55만 / 3명부터 1명당 40만 추가)
  function childTaxCredit(children) {
    var n = Math.floor(clampNonNeg(children));
    if (n <= 0) return 0;
    if (n === 1) return 250000;
    if (n === 2) return 550000;
    return 550000 + (n - 2) * 400000;
  }

  // 국민연금 근로자 부담분 소득공제(연금보험료공제)
  function nationalPensionDeduction(totalSalary, employeeRate) {
    var rate = employeeRate || RATES_2026.pensionEmployee;
    var cap = RATES_2026.pensionBaseCapMonthly * 12;
    return Math.round(Math.min(clampNonNeg(totalSalary), cap) * rate);
  }

  /* ---------------- 신용카드 등 소득공제 ---------------- */

  function cardDeduction(input) {
    var totalSalary = clampNonNeg(input.totalSalary);
    var children = Math.floor(clampNonNeg(input.children));
    var threshold = totalSalary * LIMITS.cardThresholdRate;

    var credit = clampNonNeg(input.credit);
    var debit = clampNonNeg(input.debit);
    var traditional = clampNonNeg(input.traditional);
    var transport = clampNonNeg(input.transport);
    var culture = clampNonNeg(input.culture);

    // 최저사용금액(총급여 25%)은 신용카드 → 체크·현금 → 전통시장 → 대중교통 → 문화체육 순으로 차감
    var remaining = threshold;
    var creditUseIn = Math.min(credit, remaining); remaining -= creditUseIn;
    var debitUseIn = Math.min(debit, remaining); remaining -= debitUseIn;
    var tradUseIn = Math.min(traditional, remaining); remaining -= tradUseIn;
    var transUseIn = Math.min(transport, remaining); remaining -= transUseIn;
    var cultureUseIn = Math.min(culture, remaining); remaining -= cultureUseIn;

    var creditExcess = credit - creditUseIn;
    var debitExcess = debit - debitUseIn;
    var tradExcess = traditional - tradUseIn;
    var transExcess = transport - transUseIn;
    var cultureExcess = culture - cultureUseIn;

    var under70 = totalSalary <= 70000000;

    // 결제수단별 기본 공제 (신용 15%, 체크·현금 30%)
    var general = creditExcess * 0.15 + debitExcess * 0.30;
    // 추가 한도 대상 (전통시장 40%, 대중교통 40%, 7천만원 이하만 문화체육 30%)
    var additional = tradExcess * 0.40 + transExcess * 0.40;
    if (under70) {
      additional += cultureExcess * 0.30;
    } else {
      general += cultureExcess * 0.30; // 7천만원 초과는 문화체육 30% 별도 구분 없음
    }

    var idx = children >= 2 ? 2 : children === 1 ? 1 : 0;
    var baseLimit = under70 ? LIMITS.cardBaseLimit.under70[idx] : LIMITS.cardBaseLimit.over70[idx];
    var addLimit = under70 ? LIMITS.cardAddLimit.under70 : LIMITS.cardAddLimit.over70;

    var basePart = Math.min(general, baseLimit);
    var addPart = Math.min(additional, addLimit);

    return {
      threshold: Math.round(threshold),
      baseLimit: baseLimit,
      addLimit: addLimit,
      basePart: Math.round(basePart),
      addPart: Math.round(addPart),
      deduction: Math.round(basePart + addPart),
      totalSpent: Math.round(credit + debit + traditional + transport + culture)
    };
  }

  /* ---------------- 연말정산 ---------------- */

  function calcYearEnd(input) {
    var src = input || {};
    var totalSalary = Math.round(clampNonNeg(src.totalSalary));
    var dependents = Math.max(1, Math.floor(clampNonNeg(src.dependents) || 1));
    var children = Math.floor(clampNonNeg(src.children));

    var earnedDeduction = earnedIncomeDeduction(totalSalary);
    var earnedIncome = Math.max(0, totalSalary - earnedDeduction);

    // 소득공제
    var personalDeduction = LIMITS.personalPerPerson * dependents;
    var pensionDeduction = nationalPensionDeduction(totalSalary, RATES_2026.pensionEmployee);
    var card = cardDeduction({
      totalSalary: totalSalary,
      children: children,
      credit: src.credit,
      debit: src.debit,
      traditional: src.traditional,
      transport: src.transport,
      culture: src.culture
    });

    var totalIncomeDeduction = personalDeduction + pensionDeduction + card.deduction;
    var taxableBase = Math.max(0, earnedIncome - totalIncomeDeduction);
    var calculatedTax = progressiveTax(taxableBase);

    // 세액공제
    var laborCredit = laborTaxCredit(calculatedTax, totalSalary);
    var childCredit = childTaxCredit(children);

    var pensionSaving = clampNonNeg(src.pensionSaving);
    var pensionRate = totalSalary <= 55000000 ? 0.15 : 0.12;
    var pensionCredit = Math.round(Math.min(pensionSaving, LIMITS.pensionSavingLimit) * pensionRate);

    var insuranceCredit = Math.round(Math.min(clampNonNeg(src.insurance), LIMITS.insuranceLimit) * 0.12);

    var medicalInput = clampNonNeg(src.medical);
    var medicalThreshold = totalSalary * LIMITS.medicalThresholdRate;
    var medicalBase = Math.max(0, medicalInput - medicalThreshold);
    var medicalCreditBase = Math.min(medicalBase, LIMITS.medicalLimit);
    var medicalCredit = Math.round(medicalCreditBase * 0.15);

    var eduBase = Math.min(clampNonNeg(src.education), LIMITS.educationLimit) +
                  Math.min(clampNonNeg(src.university), LIMITS.universityLimit);
    var educationCredit = Math.round(eduBase * 0.15);

    var rentYear = clampNonNeg(src.rent); // 연간 월세 총액
    var rentBase = 0;
    var rentCredit = 0;
    var rentEligible = src.homeless !== false && totalSalary <= LIMITS.rentIncomeLimit && rentYear > 0;
    if (rentEligible) {
      rentBase = Math.min(rentYear, LIMITS.rentLimit);
      rentCredit = Math.round(rentBase * (totalSalary <= 55000000 ? 0.17 : 0.15));
    }

    var specialCredit = pensionCredit + insuranceCredit + medicalCredit + educationCredit + rentCredit;
    var standardCredit = specialCredit > 0 ? 0 : LIMITS.standardCredit;

    var creditSum = laborCredit + childCredit + specialCredit + standardCredit;
    var appliedCredit = Math.min(calculatedTax, creditSum);
    var determinedTax = Math.max(0, calculatedTax - appliedCredit);
    var localTax = Math.round(determinedTax * LIMITS.localTaxRate);
    var totalDue = determinedTax + localTax;

    // 기납부세액: 직접 입력이 없으면 간이세액 기준으로 추정
    var paidTax;
    var paidEstimated = false;
    if (clampNonNeg(src.paidTax) > 0) {
      paidTax = Math.round(clampNonNeg(src.paidTax));
    } else {
      paidTax = estimateWithheld(totalSalary, dependents, RATES_2026.pensionEmployee);
      paidEstimated = true;
    }

    var refund = paidTax - totalDue;

    var rate = totalSalary > 0 ? totalDue / totalSalary : 0;

    return {
      year: 2026,
      totalSalary: totalSalary,
      dependents: dependents,
      children: children,
      earnedDeduction: earnedDeduction,
      earnedIncome: earnedIncome,
      personalDeduction: personalDeduction,
      pensionDeduction: pensionDeduction,
      card: card,
      totalIncomeDeduction: Math.round(totalIncomeDeduction),
      taxableBase: Math.round(taxableBase),
      calculatedTax: calculatedTax,
      credits: {
        labor: laborCredit,
        child: childCredit,
        pension: pensionCredit,
        insurance: insuranceCredit,
        medical: medicalCredit,
        education: educationCredit,
        rent: rentCredit,
        standard: standardCredit,
        total: appliedCredit
      },
      specialCredit: specialCredit,
      determinedTax: determinedTax,
      localTax: localTax,
      totalDue: totalDue,
      paidTax: paidTax,
      paidEstimated: paidEstimated,
      refund: refund,
      isRefund: refund >= 0,
      effectiveRate: rate,
      rentEligible: rentEligible,
      limits: {
        pensionRemain: Math.max(0, LIMITS.pensionSavingLimit - Math.min(pensionSaving, LIMITS.pensionSavingLimit)),
        medicalRemain: Math.max(0, medicalThreshold - medicalInput),
        insuranceRemain: Math.max(0, LIMITS.insuranceLimit - clampNonNeg(src.insurance)),
        cardBaseRemain: Math.max(0, card.baseLimit - card.basePart),
        educationRemain: Math.max(0, LIMITS.educationLimit - clampNonNeg(src.education))
      },
      pensionRateUsed: pensionRate
    };
  }

  // 간이세액표 방식의 원천징수액 추정 (근로소득공제 + 기본공제 + 연금보험료 + 표준세액공제 13만 + 근로소득세액공제)
  function estimateWithheld(totalSalary, dependents, pensionRate) {
    var total = clampNonNeg(totalSalary);
    var deps = Math.max(1, Math.floor(clampNonNeg(dependents) || 1));
    var earnedDeduction = earnedIncomeDeduction(total);
    var earnedIncome = Math.max(0, total - earnedDeduction);
    var pension = nationalPensionDeduction(total, pensionRate);
    var taxable = Math.max(0, earnedIncome - LIMITS.personalPerPerson * deps - pension);
    var tax = progressiveTax(taxable);
    tax = Math.max(0, tax - laborTaxCredit(tax, total));
    tax = Math.max(0, tax - LIMITS.standardCredit);
    return Math.round(tax * (1 + LIMITS.localTaxRate));
  }

  /* ---------------- 월급 실수령액 ---------------- */

  function calcNetSalary(input) {
    var src = input || {};
    var year = Number(src.year) === 2027 ? 2027 : 2026;
    var annual = Math.round(clampNonNeg(src.annualSalary));
    var dependents = Math.max(1, Math.floor(clampNonNeg(src.dependents) || 1));
    var meal = Math.min(clampNonNeg(src.mealAllowance), 200000);

    var monthlyGross = annual / 12;
    var monthlyTaxable = Math.max(0, monthlyGross - meal);
    var annualTaxable = monthlyTaxable * 12;

    var rates = year === 2027 ? RATES_2027 : RATES_2026;

    var npBase = Math.min(monthlyTaxable, rates.pensionBaseCapMonthly);
    var np = floor10(npBase * rates.pensionEmployee);
    var health = Math.floor(monthlyTaxable * rates.healthEmployee);
    if (health > rates.healthPremiumCapEmployee) health = rates.healthPremiumCapEmployee;
    var longTerm = floor10(health * rates.longTermCareOfHealth);
    var employment = floor10(monthlyTaxable * rates.employmentEmployee);

    var pensionDed = Math.round(Math.min(annualTaxable, rates.pensionBaseCapMonthly * 12) * rates.pensionEmployee);
    var earnedDeduction = earnedIncomeDeduction(annualTaxable);
    var earnedIncome = Math.max(0, annualTaxable - earnedDeduction);
    var taxable = Math.max(0, earnedIncome - LIMITS.personalPerPerson * dependents - pensionDed);
    var annualTax = progressiveTax(taxable);
    annualTax = Math.max(0, annualTax - laborTaxCredit(annualTax, annualTaxable));
    annualTax = Math.max(0, annualTax - LIMITS.standardCredit);

    var incomeTax = floor10(annualTax / 12);
    var localTax = floor10(incomeTax * LIMITS.localTaxRate);

    var deductionTotal = np + health + longTerm + employment + incomeTax + localTax;
    var net = monthlyGross - deductionTotal;

    return {
      year: year,
      annualSalary: annual,
      monthlyGross: Math.round(monthlyGross),
      monthlyTaxable: Math.round(monthlyTaxable),
      mealAllowance: meal,
      dependents: dependents,
      deductions: {
        pension: np,
        health: health,
        longTermCare: longTerm,
        employment: employment,
        incomeTax: incomeTax,
        localTax: localTax,
        total: Math.round(deductionTotal)
      },
      netMonthly: Math.round(net),
      netAnnual: Math.round(net * 12),
      deductionRate: monthlyGross > 0 ? deductionTotal / monthlyGross : 0,
      annualIncomeTax: Math.round(annualTax),
      rates: {
        pensionEmployee: rates.pensionEmployee,
        healthEmployee: rates.healthEmployee,
        longTermCareOfHealth: rates.longTermCareOfHealth,
        employmentEmployee: rates.employmentEmployee
      }
    };
  }

  // 2026년과 2027년 실수령액 비교
  function compareNetSalary(input) {
    var src = input || {};
    var a = calcNetSalary({ annualSalary: src.annualSalary, dependents: src.dependents, mealAllowance: src.mealAllowance, year: 2026 });
    var b = calcNetSalary({ annualSalary: src.annualSalary, dependents: src.dependents, mealAllowance: src.mealAllowance, year: 2027 });
    return {
      y2026: a,
      y2027: b,
      diffMonthly: b.netMonthly - a.netMonthly,
      diffAnnual: b.netAnnual - a.netAnnual,
      diffPension: b.deductions.pension - a.deductions.pension
    };
  }

  /* ---------------- 프리랜서 3.3% ---------------- */

  function calcFreelance(input) {
    var src = input || {};
    var income = Math.round(clampNonNeg(src.totalIncome));
    var expenseRate = clampNonNeg(src.expenseRate); // %
    if (expenseRate > 100) expenseRate = 100;
    var dependents = Math.max(1, Math.floor(clampNonNeg(src.dependents) || 1));
    var children = Math.floor(clampNonNeg(src.children));
    var otherDeduction = clampNonNeg(src.otherDeduction);

    var expense = Math.round(income * expenseRate / 100);
    var businessIncome = Math.max(0, income - expense);
    var personalDeduction = LIMITS.personalPerPerson * dependents;
    var taxableBase = Math.max(0, businessIncome - personalDeduction - otherDeduction);
    var calculatedTax = progressiveTax(taxableBase);

    var childCredit = childTaxCredit(children);
    var standardCredit = LIMITS.standardCredit;
    var creditSum = childCredit + standardCredit;
    var appliedCredit = Math.min(calculatedTax, creditSum);
    var determinedTax = Math.max(0, calculatedTax - appliedCredit);
    var localTax = Math.round(determinedTax * LIMITS.localTaxRate);
    var totalDue = determinedTax + localTax;

    var withheld = Math.round(income * 0.033);
    var withheldIncomeTax = Math.round(income * 0.03);
    var withheldLocalTax = Math.round(income * 0.003);
    var diff = withheld - totalDue;

    return {
      totalIncome: income,
      expenseRate: expenseRate,
      expense: expense,
      businessIncome: businessIncome,
      dependents: dependents,
      children: children,
      personalDeduction: personalDeduction,
      otherDeduction: Math.round(otherDeduction),
      taxableBase: Math.round(taxableBase),
      calculatedTax: calculatedTax,
      credits: {
        child: childCredit,
        standard: standardCredit,
        total: appliedCredit
      },
      determinedTax: determinedTax,
      localTax: localTax,
      totalDue: totalDue,
      withheld: withheld,
      withheldIncomeTax: withheldIncomeTax,
      withheldLocalTax: withheldLocalTax,
      diff: diff,
      isRefund: diff >= 0,
      effectiveRate: income > 0 ? totalDue / income : 0,
      monthlyNet: income > 0 ? Math.round((income - withheld) / 12) : 0
    };
  }

  /* ---------------- 대출 이자·대환 ---------------- */

  // 원리금균등·원금균등·만기일시의 월 납입액과 총 이자
  function loanSummary(input) {
    var src = input || {};
    var P = Math.round(clampNonNeg(src.principal));
    var n = Math.floor(clampNonNeg(src.months));
    var annualRate = clampNonNeg(src.rate);
    var method = src.method === 'principal' || src.method === 'bullet' ? src.method : 'equal';
    var i = annualRate / 1200;
    var out = {
      principal: P,
      months: n,
      rate: annualRate,
      method: method,
      monthly: 0,
      first: 0,
      last: 0,
      totalInterest: 0,
      totalPayment: 0
    };
    if (P <= 0 || n <= 0) return out;

    if (i <= 0) {
      var flat = P / n;
      out.monthly = flat;
      out.first = method === 'bullet' ? 0 : flat;
      out.last = flat;
      out.totalPayment = P;
      return out;
    }

    if (method === 'bullet') {
      var only = P * i;
      out.monthly = only;
      out.first = only;
      out.last = only + P;
      out.totalInterest = only * n;
      out.totalPayment = P + out.totalInterest;
      return out;
    }

    if (method === 'principal') {
      var principalPart = P / n;
      out.first = principalPart + P * i;
      out.last = principalPart + principalPart * i;
      out.totalInterest = P * i * (n + 1) / 2;
      out.totalPayment = P + out.totalInterest;
      out.monthly = out.totalPayment / n;
      return out;
    }

    var pay = P * i / (1 - Math.pow(1 + i, -n));
    out.monthly = pay;
    out.first = pay;
    out.last = pay;
    out.totalPayment = pay * n;
    out.totalInterest = out.totalPayment - P;
    return out;
  }

  // 대환 손익: 같은 잔액·기간을 새 금리로 갈아탈 때
  function calcRefinance(input) {
    var src = input || {};
    var P = Math.round(clampNonNeg(src.principal));
    var n = Math.floor(clampNonNeg(src.months));
    var oldRate = clampNonNeg(src.oldRate);
    var newRate = clampNonNeg(src.newRate);
    var feeRate = clampNonNeg(src.feeRate);
    var feeMonths = Math.min(36, clampNonNeg(src.feeMonths));

    var before = loanSummary({ principal: P, months: n, rate: oldRate, method: 'equal' });
    var after = loanSummary({ principal: P, months: n, rate: newRate, method: 'equal' });

    var monthlySave = before.monthly - after.monthly;
    var interestSave = before.totalInterest - after.totalInterest;
    var fee = Math.round(P * feeRate / 100 * feeMonths / 36);
    var netSave = Math.round(interestSave - fee);
    var breakEven = null;
    if (monthlySave > 0) {
      breakEven = fee > 0 ? Math.ceil(fee / monthlySave) : 0;
    }

    return {
      principal: P,
      months: n,
      before: before,
      after: after,
      monthlySave: Math.round(monthlySave),
      interestSave: Math.round(interestSave),
      fee: fee,
      netSave: netSave,
      breakEvenMonths: breakEven,
      worth: monthlySave > 0 && netSave > 0
    };
  }

  /* ---------------- 퇴직금·실업급여 ---------------- */

  var SEVERANCE = {
    minWage: { 2026: 10320, 2027: 10700 },
    baseDayCap: 113500,          // 고용보험법 시행령 §68 (2026년 현행)
    dailyCap: 68100,             // 113,500 × 60%
    lowerRateOfMinWage: 0.8      // 최저구직급여일액 = 최저임금 × 소정근로시간 × 80%
  };

  function dateMs(s) {
    if (!s) return NaN;
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s));
    if (!m) return NaN;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  // 근속연수공제 (소득세법 §48, 2023.1.1 이후 퇴직분)
  function serviceYearsDeduction(years) {
    var y = clampNonNeg(years);
    if (y <= 0) return 0;
    if (y <= 5) return Math.round(y * 1000000);
    if (y <= 10) return Math.round(5000000 + (y - 5) * 2000000);
    if (y <= 20) return Math.round(15000000 + (y - 10) * 2500000);
    return Math.round(40000000 + (y - 20) * 3000000);
  }

  // 환산급여공제 (소득세법 §48)
  function convertedPayDeduction(converted) {
    var c = clampNonNeg(converted);
    if (c <= 8000000) return c;
    if (c <= 70000000) return 8000000 + (c - 8000000) * 0.6;
    if (c <= 100000000) return 45200000 + (c - 70000000) * 0.55;
    if (c <= 300000000) return 61700000 + (c - 100000000) * 0.45;
    return 151700000 + (c - 300000000) * 0.35;
  }

  // 퇴직소득세 (2020년 이후 퇴직자, 연분연승법)
  function severanceTax(pay, years) {
    var y = Math.max(1, clampNonNeg(years));
    var gross = clampNonNeg(pay);
    var serviceDed = Math.min(gross, serviceYearsDeduction(y));
    var converted = Math.max(0, (gross - serviceDed) * 12 / y);
    var convertedDed = Math.min(converted, convertedPayDeduction(converted));
    var base = Math.max(0, converted - convertedDed);
    var convertedTax = progressiveTax(base);
    var tax = Math.round(convertedTax / 12 * y);
    var local = Math.round(tax * LIMITS.localTaxRate);
    return {
      years: y,
      serviceDeduction: Math.round(serviceDed),
      convertedPay: Math.round(converted),
      convertedDeduction: Math.round(convertedDed),
      taxableBase: Math.round(base),
      convertedTax: convertedTax,
      tax: tax,
      localTax: local,
      totalTax: tax + local,
      net: Math.round(gross - tax - local)
    };
  }

  // 소정급여일수 (고용보험법 별표1)
  function benefitDays(insuranceMonths, age) {
    var m = clampNonNeg(insuranceMonths);
    var senior = clampNonNeg(age) >= 50;
    if (m < 12) return 120;
    if (m < 36) return senior ? 180 : 150;
    if (m < 60) return senior ? 210 : 180;
    if (m < 120) return senior ? 240 : 210;
    return senior ? 270 : 240;
  }

  function calcSeverance(input) {
    var src = input || {};
    var hire = dateMs(src.hireDate);
    var leave = dateMs(src.leaveDate);
    var monthly = Math.round(clampNonNeg(src.monthlyWage));
    var bonus = clampNonNeg(src.bonus);
    var leavePay = clampNonNeg(src.leaveAllowance);
    var age = clampNonNeg(src.age);
    var hours = Number(src.hours) === 7 || Number(src.hours) === 6 || Number(src.hours) === 4 ? Number(src.hours) : 8;
    var insuranceMonths = clampNonNeg(src.insuranceYears) * 12 + clampNonNeg(src.insuranceMonths);

    if (!isFinite(hire) || !isFinite(leave) || leave <= hire || monthly <= 0) {
      return { valid: false };
    }

    var days = Math.round((leave - hire) / 86400000) + 1;
    var d = new Date(leave);
    var lm = d.getUTCMonth() - 3;
    var ly = d.getUTCFullYear();
    var lastDayOfMonth = new Date(Date.UTC(ly, lm + 1, 0)).getUTCDate();
    var anchor = Date.UTC(ly, lm, Math.min(d.getUTCDate(), lastDayOfMonth));
    var threeMonthDays = Math.max(1, Math.round((leave - anchor) / 86400000));
    var wage3 = monthly * 3 + bonus * 3 / 12 + leavePay * 3 / 12;
    var avgDaily = wage3 / threeMonthDays;
    var years = Math.max(1, Math.ceil(days / 30.4375) / 12);
    var eligible = days >= 365;
    var gross = eligible ? Math.round(avgDaily * 30 * (days / 365)) : 0;
    var tax = severanceTax(gross, years);

    var year = new Date(leave).getUTCFullYear();
    var minWage = SEVERANCE.minWage[year >= 2027 ? 2027 : 2026];
    var lower = Math.floor(minWage * hours * SEVERANCE.lowerRateOfMinWage);
    var base = Math.min(avgDaily, SEVERANCE.baseDayCap);
    var daily = Math.max(lower, Math.floor(base * 0.6));
    var bDays = benefitDays(insuranceMonths, age);

    return {
      valid: true,
      hireDate: src.hireDate,
      leaveDate: src.leaveDate,
      days: days,
      years: years,
      threeMonthDays: threeMonthDays,
      wage3: Math.round(wage3),
      monthlyWage: monthly,
      avgDaily: avgDaily,
      eligible: eligible,
      gross: gross,
      tax: tax,
      net: tax.net,
      unemployment: {
        year: year,
        legacy: year < 2026,
        hours: hours,
        minWage: minWage,
        lower: lower,
        upper: SEVERANCE.dailyCap,
        daily: daily,
        baseDaily: Math.round(avgDaily),
        days: bDays,
        total: daily * bDays,
        monthly30: daily * 30,
        insuranceMonths: Math.round(insuranceMonths)
      }
    };
  }

  /* ---------------- 전월세 전환율·전세 vs 월세 ---------------- */

  var HOUSING = {
    baseRate: 3.25,       // 한국은행 기준금리 (2026.11.26~)
    legalCap: 10,         // 주택임대차보호법 시행령 §9 ①
    addRate: 2,           // 같은 조 ②
    rentCreditLimit: 10000000
  };

  function calcHousing(input) {
    var src = input || {};
    var jeonse = Math.round(clampNonNeg(src.jeonse));
    var deposit = Math.round(clampNonNeg(src.deposit));
    var rent = Math.round(clampNonNeg(src.rent));
    var rate = clampNonNeg(src.rate);
    var loanRate = clampNonNeg(src.loanRate);
    var loanShare = Math.min(100, clampNonNeg(src.loanShare));
    var yieldRate = clampNonNeg(src.yieldRate);
    var years = Math.max(1, clampNonNeg(src.years));
    var creditRate = src.income === '5500' ? 0.17 : src.income === 'over' ? 0.15 : 0;

    var legalRate = Math.min(HOUSING.legalCap, HOUSING.baseRate + HOUSING.addRate);
    var gap = Math.max(0, jeonse - deposit);
    var impliedRate = gap > 0 ? rent * 12 / gap * 100 : 0;
    var legalMaxRent = Math.round(gap * legalRate / 100 / 12);
    var convertedMaxRent = Math.round(gap * rate / 100 / 12);
    var excessRent = rent - legalMaxRent;
    var jeonseEquivalent = Math.round(deposit + (rate > 0 ? rent * 12 / (rate / 100) : 0));

    var loanAmount = Math.round(jeonse * loanShare / 100);
    var ownCapital = Math.max(0, jeonse - loanAmount);
    var jeonseInterest = loanAmount * loanRate / 100 * years;
    var jeonseOpportunity = ownCapital * yieldRate / 100 * years;
    var jeonseCost = jeonseInterest + jeonseOpportunity;

    var rentAnnual = rent * 12;
    var creditBase = Math.min(rentAnnual, HOUSING.rentCreditLimit);
    var creditPerYear = creditBase * creditRate;
    var rentCredit = creditPerYear * years;
    var rentOpportunity = deposit * yieldRate / 100 * years;
    var rentCost = rentAnnual * years - rentCredit + rentOpportunity;

    var diff = rentCost - jeonseCost;

    return {
      jeonse: jeonse,
      deposit: deposit,
      rent: rent,
      rate: rate,
      legalRate: legalRate,
      gap: gap,
      impliedRate: impliedRate,
      legalMaxRent: legalMaxRent,
      convertedMaxRent: convertedMaxRent,
      excessRent: excessRent,
      withinCap: excessRent <= 0,
      jeonseEquivalent: jeonseEquivalent,
      years: years,
      loanRate: loanRate,
      loanShare: loanShare,
      loanAmount: loanAmount,
      ownCapital: ownCapital,
      jeonseInterest: Math.round(jeonseInterest),
      jeonseOpportunity: Math.round(jeonseOpportunity),
      jeonseCost: Math.round(jeonseCost),
      rentAnnual: rentAnnual,
      creditRate: creditRate,
      rentCredit: Math.round(rentCredit),
      rentOpportunity: Math.round(rentOpportunity),
      rentCost: Math.round(rentCost),
      diff: Math.round(diff),
      jeonseWins: diff > 0
    };
  }

  /* ---------------- 내보내기 ---------------- */

  var api = {
    TAX_BRACKETS: TAX_BRACKETS,
    RATES_2026: RATES_2026,
    RATES_2027: RATES_2027,
    LIMITS: LIMITS,
    earnedIncomeDeduction: earnedIncomeDeduction,
    progressiveTax: progressiveTax,
    laborTaxCredit: laborTaxCredit,
    childTaxCredit: childTaxCredit,
    nationalPensionDeduction: nationalPensionDeduction,
    cardDeduction: cardDeduction,
    calcYearEnd: calcYearEnd,
    estimateWithheld: estimateWithheld,
    calcNetSalary: calcNetSalary,
    compareNetSalary: compareNetSalary,
    calcFreelance: calcFreelance,
    loanSummary: loanSummary,
    calcRefinance: calcRefinance,
    calcSeverance: calcSeverance,
    severanceTax: severanceTax,
    serviceYearsDeduction: serviceYearsDeduction,
    convertedPayDeduction: convertedPayDeduction,
    benefitDays: benefitDays,
    calcHousing: calcHousing,
    HOUSING: HOUSING,
    SEVERANCE: SEVERANCE,
    dateMs: dateMs,
    floor10: floor10
  };

  root.LifeCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
