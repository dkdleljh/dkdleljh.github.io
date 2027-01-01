/*!
 * 연봉 실수령액 · 4대보험 계산기 — 계산 엔진
 * 순수 함수만 담는다. DOM에 의존하지 않으므로 그대로 테스트할 수 있다.
 *
 * 2027년 상반기 기본값: 연금 10%, 건강 7.19%, 장기요양 0.9994%. 아래는 2026년 비교 기준.
 *  - 국민연금: 기준소득월액의 9.5%, 근로자 4.75% (2025년 연금개혁으로 2026년부터 매년 0.5%p씩 인상, 2033년 13%)
 *    기준소득월액 하한 41만원 · 상한 659만원 (2026년 7월분~2027년 6월분)
 *  - 건강보험: 보수월액의 7.19%, 근로자 3.595% (2026년 건강보험료율 7.19%)
 *  - 장기요양보험: 건강보험료의 13.14% (장기요양보험료율 0.9448% ÷ 건강보험료율 7.19%)
 *  - 고용보험(실업급여): 보수월액의 1.8%, 근로자 0.9% (사업주는 0.9% + 고용안정·직업능력개발 0.25~0.85%)
 *  - 산재보험: 사업주 전액 부담, 업종별 요율
 *  - 근로소득공제: 소득세법 제47조 (한도 2,000만원)
 *  - 기본공제: 1명당 연 150만원 / 표준세액공제 13만원(특별소득공제 미신청 시)
 *  - 보험료 특별소득공제: 근로자가 부담한 건강보험료·장기요양보험료·고용보험료 × 12 (소득세법 제52조 제1항)
 *    국민연금보험료는 제51조의3 연금보험료공제로 따로 전액 공제한다.
 *  - 근로소득세액공제: 소득세법 제59조 (산출세액 130만원 이하 55%, 초과분 30%, 총급여별 한도 74·66·50·20만원)
 *  - 자녀세액공제: 소득세법 제59조의2 (1명 25만·2명 55만·3명 이상 55만+1명당 40만)
 *    2026년 귀속분은 9세 이상 자녀부터 적용 (아동수당 연령 상향에 따른 경과규정)
 *  - 비과세 식대: 월 20만원 (소득세법 제12조 제3호 러목)
 *  - 소득세율: 6~45% 8구간 (2026년 세법개정에도 구간 조정 없음), 지방소득세는 소득세의 10%
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var RATES_2026 = {
    pension: {
      total: 0.095,
      employee: 0.0475,
      employer: 0.0475,
      minBase: 410000,
      maxBase: 6590000
    },
    health: {
      total: 0.0719,
      employee: 0.03595,
      employer: 0.03595
    },
    ltci: {
      // 장기요양보험료 = 건강보험료 × 13.14% (근로자·사업주 각각 자기 건강보험료 기준)
      rateOfHealth: 0.1314
    },
    employment: {
      total: 0.018,
      employee: 0.009,
      employer: 0.009
    },
    industrialAccidentDefault: 0.007,
    stabilityDefault: 0.0025,
    severanceRate: 1 / 12
  };

  // January–June 2027 contribution limits. Keep legacy calls with year: 2026 reproducible.
  var RATES_2027 = Object.assign({}, RATES_2026, {
    pension: { total: 0.10, employee: 0.05, employer: 0.05, minBase: 410000, maxBase: 6590000 },
    ltci: { rateOfHealth: 0.1390 }
  });
  function ratesFor(year) { return Number(year) === 2026 ? RATES_2026 : RATES_2027; }
  function premium(value, year) {
    return Number(year) === 2026 ? int(value) : int(value / 10) * 10;
  }
  function healthShare(taxable, rate, year) {
    var raw = taxable * rate;
    return Number(year) === 2026 || taxable <= 0 ? int(raw) : clamp(premium(raw, year), 10080, 4715790);
  }

  var LIMITS_2026 = {
    mealNonTaxable: 200000,
    laborIncomeDeductionCap: 20000000,
    basicDeductionPerPerson: 1500000,
    standardTaxCredit: 130000,
    maxDependents: 11,
    maxChildren: 5
  };

  // [과세표준 상한, 세율, 누진공제]
  var TAX_BRACKETS = [
    [14000000, 0.06, 0],
    [50000000, 0.15, 1260000],
    [88000000, 0.24, 5760000],
    [150000000, 0.35, 15440000],
    [300000000, 0.38, 19940000],
    [500000000, 0.40, 25940000],
    [1000000000, 0.42, 35940000],
    [Infinity, 0.45, 65940000]
  ];

  /* -------------------------------------------------------------- 유틸리티 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  // 원 단위 절사. 부동소수 오차(28,199.999999999996 같은 값)가 1원을 깎지 않도록 보정한다.
  function int(v) {
    var n = num(v);
    return n < 0 ? -Math.floor(-n + 1e-6) : Math.floor(n + 1e-6);
  }

  /* ------------------------------------------------------- 4대보험 (근로자) */

  /** 국민연금 기준소득월액: 천원 미만 버림, 하한·상한 적용 */
  function pensionBase(monthlyTaxable) {
    var base = Math.floor(Math.max(0, num(monthlyTaxable)) / 1000) * 1000;
    if (num(monthlyTaxable) <= 0) return 0;
    return clamp(base, RATES_2026.pension.minBase, RATES_2026.pension.maxBase);
  }

  /**
   * 월 보수(비과세 제외) 기준 근로자 부담 4대보험료
   * 건강보험·장기요양은 2027년 10원 미만 절사
   */
  function employeePremiums(monthlyTaxable, year) {
    var rates = ratesFor(year);
    var taxable = Math.max(0, num(monthlyTaxable));
    var pBase = pensionBase(taxable);

    var pension = int(pBase * rates.pension.employee);
    var health = healthShare(taxable, rates.health.employee, year);
    var ltci = premium(health * rates.ltci.rateOfHealth, year);
    var employment = int(taxable * RATES_2026.employment.employee);

    return {
      taxableMonthly: taxable,
      pensionBase: pBase,
      pension: pension,
      health: health,
      ltci: ltci,
      employment: employment,
      total: pension + health + ltci + employment,
      // 사업주가 같은 금액을 한 번 더 낸다 (고용보험은 사업주 추가분이 따로 있음)
      employerSameAsEmployee: pension + health + ltci + employment
    };
  }

  /* --------------------------------------------------------- 근로소득공제 */

  function laborIncomeDeduction(grossAnnual) {
    var g = Math.max(0, num(grossAnnual));
    var d;
    if (g <= 5000000) d = g * 0.70;
    else if (g <= 15000000) d = 3500000 + (g - 5000000) * 0.40;
    else if (g <= 45000000) d = 7500000 + (g - 15000000) * 0.15;
    else if (g <= 100000000) d = 12000000 + (g - 45000000) * 0.05;
    else d = 14750000 + (g - 100000000) * 0.02;
    return Math.min(d, LIMITS_2026.laborIncomeDeductionCap);
  }

  /* ------------------------------------------------------------- 세액공제 */

  /** 근로소득세액공제 한도 (소득세법 제59조 제2항) */
  function workTaxCreditLimit(grossAnnual) {
    var g = Math.max(0, num(grossAnnual));
    if (g <= 33000000) return 740000;
    if (g <= 70000000) return Math.max(660000, 740000 - (g - 33000000) * 0.008);
    if (g <= 120000000) return Math.max(500000, 660000 - (g - 70000000) * 0.5);
    return Math.max(200000, 500000 - (g - 120000000) * 0.5);
  }

  /** 근로소득세액공제 = min(산출세액 기준 공제액, 총급여 한도) */
  function workTaxCredit(grossTax, grossAnnual) {
    var t = Math.max(0, num(grossTax));
    var credit = t <= 1300000 ? t * 0.55 : 715000 + (t - 1300000) * 0.30;
    return Math.min(credit, workTaxCreditLimit(grossAnnual));
  }

  /** 자녀세액공제 (2026년 귀속: 9세 이상 자녀 기준) */
  function childTaxCredit(children) {
    var n = clamp(Math.floor(num(children)), 0, LIMITS_2026.maxChildren);
    if (n <= 0) return 0;
    if (n === 1) return 250000;
    if (n === 2) return 550000;
    return 550000 + (n - 2) * 400000;
  }

  /* ------------------------------------------------------------- 소득세 */

  function grossIncomeTax(taxBase) {
    var t = Math.max(0, num(taxBase));
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (t <= TAX_BRACKETS[i][0]) {
        return Math.max(0, t * TAX_BRACKETS[i][1] - TAX_BRACKETS[i][2]);
      }
    }
    return 0;
  }

  function bracketOf(taxBase) {
    var t = Math.max(0, num(taxBase));
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (t <= TAX_BRACKETS[i][0]) {
        return { rate: TAX_BRACKETS[i][1], deduction: TAX_BRACKETS[i][2], index: i };
      }
    }
    return { rate: 0.45, deduction: 65940000, index: 7 };
  }

  /**
   * 연간 근로소득세 계산 (연말정산 구조를 그대로 따른다)
   * @param {object} o annualGross(총급여), pensionAnnual, healthAnnual(건강+장기요양),
   *                   employmentAnnual(고용보험), dependents(본인 포함 1~11), children(0~5),
   *                   standardCredit(bool)
   */
  function incomeTax(o) {
    o = o || {};
    var gross = Math.max(0, num(o.annualGross));
    var dependents = clamp(int(o.dependents) || 1, 1, LIMITS_2026.maxDependents);
    var children = clamp(int(o.children), 0, LIMITS_2026.maxChildren);
    var standardCredit = !!o.standardCredit;

    var laborDeduction = laborIncomeDeduction(gross);
    var earnedIncome = Math.max(0, gross - laborDeduction);

    var basicDeduction = dependents * LIMITS_2026.basicDeductionPerPerson;
    var pensionDeduction = Math.max(0, num(o.pensionAnnual));
    // 표준세액공제를 받으면 특별소득공제(건강보험료·장기요양보험료·고용보험료)는 신청하지 않은 것으로 본다
    var healthDeduction = standardCredit ? 0 : Math.max(0, num(o.healthAnnual));
    var employmentDeduction = standardCredit ? 0 : Math.max(0, num(o.employmentAnnual));
    var insuranceDeduction = healthDeduction + employmentDeduction;

    var deductions = basicDeduction + pensionDeduction + insuranceDeduction;
    var taxBase = Math.max(0, earnedIncome - deductions);

    var grossTax = grossIncomeTax(taxBase);
    var workCredit = workTaxCredit(grossTax, gross);
    var childCredit = childTaxCredit(children);
    var standard = standardCredit ? LIMITS_2026.standardTaxCredit : 0;

    var credits = workCredit + childCredit + standard;
    var determined = Math.max(0, grossTax - credits);
    determined = int(determined);
    var localTax = int(determined * 0.10);

    return {
      annualGross: gross,
      dependents: dependents,
      children: children,
      standardCredit: standardCredit,
      laborDeduction: laborDeduction,
      earnedIncome: earnedIncome,
      basicDeduction: basicDeduction,
      pensionDeduction: pensionDeduction,
      healthDeduction: healthDeduction,
      employmentDeduction: employmentDeduction,
      // 보험료 특별소득공제 합계(건강보험 + 장기요양 + 고용보험)
      insuranceDeduction: insuranceDeduction,
      totalIncomeDeduction: deductions,
      taxBase: taxBase,
      bracket: bracketOf(taxBase),
      grossTax: grossTax,
      workCredit: workCredit,
      workCreditLimit: workTaxCreditLimit(gross),
      childCredit: childCredit,
      basicTaxCredit: standard,
      totalTaxCredit: credits,
      determined: determined,
      localTax: localTax,
      totalTax: determined + localTax
    };
  }

  /* --------------------------------------------------------- 실수령액 */

  /**
   * 연봉 기준 월 실수령액
   * @param {object} o
   *   annualSalary  연봉(식대 포함 세전 총액)
   *   mealAllowance 월 비과세 식대 (최대 20만원)
   *   dependents    부양가족 수 (본인 포함)
   *   children      20세 이하 자녀 수 (자녀세액공제는 2026년 귀속 9세 이상)
   *   withholding   간이세액표 적용 비율 0.8 | 1 | 1.2
   *   standardCredit 표준세액공제 13만원 적용 여부
   *   pensionExempt 국민연금 납부 예외(60세 이상 등)
   */
  function takeHome(o) {
    o = o || {};
    var annual = Math.max(0, num(o.annualSalary));
    var monthlyGross = annual / 12;
    var mealRequested = Math.max(0, num(o.mealAllowance));
    var meal = Math.min(mealRequested, LIMITS_2026.mealNonTaxable, monthlyGross);
    var taxableMonthly = Math.max(0, monthlyGross - meal);
    var withholding = num(o.withholding) || 1;
    if ([0.8, 1, 1.2].indexOf(withholding) < 0) withholding = 1;

    var premiums = employeePremiums(taxableMonthly, o.year);
    if (o.pensionExempt) {
      premiums.pension = 0;
      premiums.pensionBase = 0;
      premiums.total = premiums.health + premiums.ltci + premiums.employment;
      premiums.employerSameAsEmployee = premiums.total;
    }
    var annualGross = Math.max(0, annual - meal * 12);

    var tax = incomeTax({
      annualGross: annualGross,
      pensionAnnual: premiums.pension * 12,
      healthAnnual: (premiums.health + premiums.ltci) * 12,
      employmentAnnual: premiums.employment * 12,
      dependents: o.dependents,
      children: o.children,
      standardCredit: o.standardCredit
    });

    var monthlyIncomeTax = int((tax.determined / 12) * withholding);
    var monthlyLocalTax = int(monthlyIncomeTax * 0.10);
    var monthlyDeduction = premiums.total + monthlyIncomeTax + monthlyLocalTax;

    return {
      annualSalary: annual,
      monthlyGross: monthlyGross,
      mealAllowance: meal,
      mealRequested: mealRequested,
      mealOverLimit: mealRequested > LIMITS_2026.mealNonTaxable,
      taxableMonthly: taxableMonthly,
      annualGross: annualGross,
      withholding: withholding,
      premiums: premiums,
      tax: tax,
      monthlyIncomeTax: monthlyIncomeTax,
      monthlyLocalTax: monthlyLocalTax,
      monthlyDeduction: monthlyDeduction,
      monthlyNet: monthlyGross - monthlyDeduction,
      annualNet: (monthlyGross - monthlyDeduction) * 12,
      annualDeduction: monthlyDeduction * 12,
      // 비과세 포함 연봉 대비 실제 부담 비율
      deductionRate: monthlyGross > 0 ? monthlyDeduction / monthlyGross : 0,
      effectiveTaxRate: annualGross > 0 ? (tax.determined + tax.localTax) / annualGross : 0
    };
  }

  /* ------------------------------------------------------- 연봉 비교 */

  /** 두 연봉의 실수령액 차이 */
  function compare(options, salaryA, salaryB) {
    var base = {
      mealAllowance: options && options.mealAllowance,
      dependents: options && options.dependents,
      children: options && options.children,
      withholding: options && options.withholding,
      standardCredit: options && options.standardCredit
    };
    var a = takeHome(Object.assign({}, base, { annualSalary: salaryA }));
    var b = takeHome(Object.assign({}, base, { annualSalary: salaryB }));

    var annualDiff = b.monthlyNet - a.monthlyNet;
    return {
      a: a,
      b: b,
      monthlyGrossDiff: b.monthlyGross - a.monthlyGross,
      monthlyNetDiff: annualDiff,
      annualNetDiff: annualDiff * 12,
      raiseRate: a.annualSalary > 0 ? (b.annualSalary - a.annualSalary) / a.annualSalary : 0,
      netRaiseRate: a.monthlyNet > 0 ? annualDiff / a.monthlyNet : 0,
      // 연봉 인상분 중 세금·보험으로 빠지는 몫
      withheldShare: (b.annualSalary - a.annualSalary) > 0
        ? 1 - (annualDiff * 12) / (b.annualSalary - a.annualSalary)
        : 0
    };
  }

  /**
   * 월 실수령액을 target만큼 늘리려면 연봉이 얼마여야 하는지 (이분 탐색)
   * 소득세·보험료가 비선형이라 해석해 대신 수치해를 쓴다.
   */
  function salaryForNetIncrease(options, baseSalary, targetMonthlyIncrease) {
    var target = Math.max(0, num(targetMonthlyIncrease));
    if (target <= 0) return { salary: num(baseSalary), achieved: 0, found: true };
    var base = takeHome(Object.assign({}, options || {}, { annualSalary: num(baseSalary) }));
    var goalNet = base.monthlyNet + target;
    var lo = num(baseSalary);
    var hi = Math.max(lo * 4, lo + 100000000);
    var top = takeHome(Object.assign({}, options || {}, { annualSalary: hi }));
    if (top.monthlyNet < goalNet) {
      return { salary: hi, achieved: top.monthlyNet - base.monthlyNet, found: false };
    }
    for (var i = 0; i < 80; i++) {
      var mid = (lo + hi) / 2;
      var r = takeHome(Object.assign({}, options || {}, { annualSalary: mid }));
      if (r.monthlyNet >= goalNet) hi = mid; else lo = mid;
    }
    // 10만원 단위로 올림해 '이 정도면 달성'이 되게 한다
    var salary = Math.ceil(hi / 100000) * 100000;
    var check = takeHome(Object.assign({}, options || {}, { annualSalary: salary }));
    return {
      salary: salary,
      achieved: check.monthlyNet - base.monthlyNet,
      found: check.monthlyNet >= goalNet
    };
  }

  /* ------------------------------------------------------- 사업주 부담 */

  /**
   * 회사가 한 사람에게 쓰는 월 총액
   * @param {object} o annualSalary, mealAllowance, industrialRate(%), stabilityRate(%)
   */
  function employerCost(o) {
    var year = o && o.year, rates = ratesFor(year);
    o = o || {};
    var annual = Math.max(0, num(o.annualSalary));
    var monthlyGross = annual / 12;
    var meal = Math.min(Math.max(0, num(o.mealAllowance)), LIMITS_2026.mealNonTaxable, monthlyGross);
    var taxableMonthly = Math.max(0, monthlyGross - meal);
    var pBase = pensionBase(taxableMonthly);

    var pension = int(pBase * rates.pension.employer);
    var health = healthShare(taxableMonthly, rates.health.employer, year);
    var ltci = premium(health * rates.ltci.rateOfHealth, year);
    var employment = int(taxableMonthly * RATES_2026.employment.employer);
    var stabilityRate = num(o.stabilityRate) >= 0 && o.stabilityRate !== undefined && o.stabilityRate !== null
      ? num(o.stabilityRate)
      : RATES_2026.stabilityDefault * 100;
    var stability = int(taxableMonthly * (stabilityRate / 100));
    var industrialRate = o.industrialRate !== undefined && o.industrialRate !== null
      ? num(o.industrialRate)
      : RATES_2026.industrialAccidentDefault * 100;
    var industrial = int(taxableMonthly * (industrialRate / 100));

    var insurance = pension + health + ltci + employment + stability + industrial;
    var severance = monthlyGross * RATES_2026.severanceRate;

    return {
      monthlyGross: monthlyGross,
      taxableMonthly: taxableMonthly,
      pension: pension,
      health: health,
      ltci: ltci,
      employment: employment,
      stability: stability,
      industrial: industrial,
      stabilityRate: stabilityRate,
      industrialRate: industrialRate,
      insurance: insurance,
      severance: severance,
      total: monthlyGross + insurance + severance,
      overheadRate: monthlyGross > 0 ? (insurance + severance) / monthlyGross : 0
    };
  }

  /* ------------------------------------------------------------ 표시 형식 */

  function formatWon(n) {
    return Math.round(num(n)).toLocaleString('ko-KR') + '원';
  }

  function formatKorean(n) {
    var v = Math.round(num(n));
    if (v === 0) return '0원';
    var sign = v < 0 ? '-' : '';
    v = Math.abs(v);
    var eok = Math.floor(v / 100000000);
    var man = Math.floor((v % 100000000) / 10000);
    var won = v % 10000;
    var out = [];
    if (eok) out.push(eok + '억');
    if (man) out.push(man.toLocaleString('ko-KR') + '만');
    if (won || out.length === 0) out.push(won.toLocaleString('ko-KR'));
    return sign + out.join(' ') + '원';
  }

  function formatManwon(n) {
    return Math.round(num(n) / 10000).toLocaleString('ko-KR') + '만원';
  }

  function formatPercent(v, digits) {
    var d = typeof digits === 'number' ? digits : 2;
    return (Math.round(num(v) * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d) + '%';
  }

  var api = {
    RATES_2026: RATES_2026,
    RATES_2027: RATES_2027,
    LIMITS_2026: LIMITS_2026,
    TAX_BRACKETS: TAX_BRACKETS,
    pensionBase: pensionBase,
    employeePremiums: employeePremiums,
    laborIncomeDeduction: laborIncomeDeduction,
    workTaxCreditLimit: workTaxCreditLimit,
    workTaxCredit: workTaxCredit,
    childTaxCredit: childTaxCredit,
    grossIncomeTax: grossIncomeTax,
    bracketOf: bracketOf,
    incomeTax: incomeTax,
    takeHome: takeHome,
    compare: compare,
    salaryForNetIncrease: salaryForNetIncrease,
    employerCost: employerCost,
    formatWon: formatWon,
    formatKorean: formatKorean,
    formatManwon: formatManwon,
    formatPercent: formatPercent
  };

  global.SalaryCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
