/*!
 * Korea Salary & Take-Home Pay Calculator — calculation engine
 *
 * Pure functions only, no DOM: the same code runs in the page and in the tests.
 * Based on the Korean salary engine (tools/salary-calc) so both pages agree.
 *
 * Defaults to H1 2027. Legacy 2026 comparison rules
 *  - National Pension: 9.5% of the standard monthly income, employee 4.75%
 *    (the 2025 pension reform adds 0.5%p a year from 2026; floor ₩410,000, cap ₩6,590,000)
 *  - Health insurance: 7.19% of monthly pay, employee 3.595%
 *  - Long-term care: 13.14% of the health premium (rate 0.9448%)
 *  - Employment insurance (unemployment benefit): 1.8%, employee 0.9%
 *  - Labour income deduction (Income Tax Act §47), personal deduction ₩1.5m a person,
 *    insurance premium special deduction (§52①), earned income tax credit (§59),
 *    child tax credit (§59-2, children aged 9+ for 2026 income), standard tax credit ₩130,000
 *  - Tax rates 6–45% in eight brackets; local income tax is 10% of income tax
 *  - Non-taxable meal allowance: ₩200,000 a month (§12③)
 *  - Foreign employee flat rate: 21% of wage income plus 2.1% local income tax, with no
 *    non-taxable allowances, deductions or credits (Restriction of Special Taxation Act
 *    §18-2). Available to foreign executives/employees who first started working in Korea
 *    on or before 2029-12-31, for tax years ending within 20 years of that first day.
 */
(function (global) {
  'use strict';

  var RATES_2026 = {
    pension: { total: 0.095, employee: 0.0475, employer: 0.0475, minBase: 410000, maxBase: 6590000 },
    health: { total: 0.0719, employee: 0.03595, employer: 0.03595 },
    ltci: { rateOfHealth: 0.1314 },
    employment: { total: 0.018, employee: 0.009, employer: 0.009 },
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

  // [upper bound of tax base, rate, progressive deduction]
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

  var FLAT_RATE_2026 = {
    income: 0.19,
    localShare: 0.10,
    firstWorkDeadline: '2026-12-31',
    years: 20
  };
  // Restriction of Special Taxation Act, Article 18-2, effective for 2027 wage income.
  var FLAT_RATE = Object.assign({}, FLAT_RATE_2026, {income: 0.21, firstWorkDeadline: '2029-12-31'});
  function flatRules(o) {
    return o && Number(o.year) === 2026 ? FLAT_RATE_2026 : FLAT_RATE;
  }

  /* ------------------------------------------------------------- helpers */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  // Won rounds down, with a tiny epsilon so 28,199.999999 does not lose a won.
  function int(v) {
    var n = num(v);
    return n < 0 ? -Math.floor(-n + 1e-6) : Math.floor(n + 1e-6);
  }

  function round(v, digits) {
    var d = typeof digits === 'number' ? digits : 0;
    var f = Math.pow(10, d);
    return Math.round((num(v) + Number.EPSILON) * f) / f;
  }

  /* ------------------------------------------------- 4 insurances (employee) */

  /** National Pension base: rounded down to ₩1,000, then floor and cap applied. */
  function pensionBase(monthlyTaxable) {
    var base = Math.floor(Math.max(0, num(monthlyTaxable)) / 1000) * 1000;
    if (num(monthlyTaxable) <= 0) return 0;
    return clamp(base, RATES_2026.pension.minBase, RATES_2026.pension.maxBase);
  }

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
      total: pension + health + ltci + employment
    };
  }

  /* ------------------------------------------------------- income tax */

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

  function workTaxCreditLimit(grossAnnual) {
    var g = Math.max(0, num(grossAnnual));
    if (g <= 33000000) return 740000;
    if (g <= 70000000) return Math.max(660000, 740000 - (g - 33000000) * 0.008);
    if (g <= 120000000) return Math.max(500000, 660000 - (g - 70000000) * 0.5);
    return Math.max(200000, 500000 - (g - 120000000) * 0.5);
  }

  function workTaxCredit(grossTax, grossAnnual) {
    var t = Math.max(0, num(grossTax));
    var credit = t <= 1300000 ? t * 0.55 : 715000 + (t - 1300000) * 0.30;
    return Math.min(credit, workTaxCreditLimit(grossAnnual));
  }

  function childTaxCredit(children) {
    var n = clamp(int(children), 0, LIMITS_2026.maxChildren);
    if (n <= 0) return 0;
    if (n === 1) return 250000;
    if (n === 2) return 550000;
    return 550000 + (n - 2) * 400000;
  }

  function grossIncomeTax(taxBase) {
    var t = Math.max(0, num(taxBase));
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (t <= TAX_BRACKETS[i][0]) return Math.max(0, t * TAX_BRACKETS[i][1] - TAX_BRACKETS[i][2]);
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
   * Annual earned income tax, following the year-end settlement structure.
   * o.annualGross, pensionAnnual, healthAnnual (health + long-term care),
   * employmentAnnual, dependents (1 = just you), children, standardCredit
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
    // Choosing the ₩130,000 standard credit means not claiming the insurance premium deduction.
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
    var determined = int(Math.max(0, grossTax - credits));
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

  /* --------------------------------------------------------- take-home */

  /**
   * Monthly take-home pay from an annual salary.
   * o.annualSalary (gross, meal allowance included), mealAllowance (monthly, non-taxable),
   * o.dependents, o.children, o.withholding (0.8 | 1 | 1.2), o.standardCredit,
   * o.pensionExempt (e.g. a pensioner over 60)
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
      monthlyInsurance: premiums.total,
      monthlyTax: monthlyIncomeTax + monthlyLocalTax,
      monthlyDeduction: monthlyDeduction,
      monthlyNet: monthlyGross - monthlyDeduction,
      annualNet: (monthlyGross - monthlyDeduction) * 12,
      annualDeduction: monthlyDeduction * 12,
      deductionRate: monthlyGross > 0 ? monthlyDeduction / monthlyGross : 0,
      effectiveTaxRate: annualGross > 0 ? (tax.determined + tax.localTax) / annualGross : 0
    };
  }

  /* ---------------------------------------------- foreign 21% flat rate */

  /**
   * The 21% flat-rate option for foreign employees.
   * Tax is on the whole wage (non-taxable allowances do not apply), and the 4 insurances
   * still come out of the pay, because they are contributions, not taxes.
   */
  function flatRate(o) {
    o = o || {};
    var annual = Math.max(0, num(o.annualSalary));
    var monthlyGross = annual / 12;
    var meal = Math.min(Math.max(0, num(o.mealAllowance)), LIMITS_2026.mealNonTaxable, monthlyGross);
    // Insurance is still charged on pay without the non-taxable meal allowance.
    var premiumBase = Math.max(0, monthlyGross - meal);
    var premiums = employeePremiums(premiumBase, o.year);
    if (o.pensionExempt) {
      premiums.pension = 0;
      premiums.pensionBase = 0;
      premiums.total = premiums.health + premiums.ltci + premiums.employment;
    }

    var rule = flatRules(o);
    var incomeTaxAnnual = int(annual * rule.income);
    var localTaxAnnual = int(incomeTaxAnnual * rule.localShare);
    var monthlyIncomeTax = int(monthlyGross * rule.income);
    var monthlyLocalTax = int(monthlyIncomeTax * rule.localShare);
    var monthlyDeduction = premiums.total + monthlyIncomeTax + monthlyLocalTax;

    return {
      annualSalary: annual,
      monthlyGross: monthlyGross,
      premiums: premiums,
      incomeTaxAnnual: incomeTaxAnnual,
      localTaxAnnual: localTaxAnnual,
      totalTax: incomeTaxAnnual + localTaxAnnual,
      monthlyIncomeTax: monthlyIncomeTax,
      monthlyLocalTax: monthlyLocalTax,
      monthlyDeduction: monthlyDeduction,
      monthlyNet: monthlyGross - monthlyDeduction,
      annualNet: (monthlyGross - monthlyDeduction) * 12,
      effectiveRate: annual > 0 ? (monthlyDeduction * 12) / annual : 0,
      taxShare: annual > 0 ? (incomeTaxAnnual + localTaxAnnual) / annual : 0
    };
  }

  /**
   * Progressive vs 21% flat rate for the same salary.
   * Returns both, which one leaves more in hand, and the yearly difference.
   */
  function compareFlatRate(o) {
    var progressive = takeHome(o);
    var flat = flatRate(o);
    var diffAnnual = flat.annualNet - progressive.annualNet;
    return {
      progressive: progressive,
      flat: flat,
      diffAnnual: diffAnnual,
      diffMonthly: diffAnnual / 12,
      better: Math.abs(diffAnnual) < 1000 ? 'same' : (diffAnnual > 0 ? 'flat' : 'progressive'),
      taxSaving: progressive.tax.totalTax - flat.totalTax,
      deadline: flatRules(o).firstWorkDeadline
    };
  }

  /* ------------------------------------------------------- comparisons */

  function compare(options, salaryA, salaryB) {
    var base = {
      mealAllowance: options && options.mealAllowance,
      dependents: options && options.dependents,
      children: options && options.children,
      withholding: options && options.withholding,
      standardCredit: options && options.standardCredit,
      pensionExempt: options && options.pensionExempt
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
      withheldShare: (b.annualSalary - a.annualSalary) > 0
        ? 1 - (annualDiff * 12) / (b.annualSalary - a.annualSalary)
        : 0
    };
  }

  /** Salary needed to lift monthly take-home by a target amount (binary search). */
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
    var salary = Math.ceil(hi / 100000) * 100000;
    var check = takeHome(Object.assign({}, options || {}, { annualSalary: salary }));
    return {
      salary: salary,
      achieved: check.monthlyNet - base.monthlyNet,
      found: check.monthlyNet >= goalNet
    };
  }

  /** Monthly cost of employing one person: wages plus the employer's share. */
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
    var stabilityRate = o.stabilityRate !== undefined && o.stabilityRate !== null
      ? num(o.stabilityRate) : RATES_2026.stabilityDefault * 100;
    var industrialRate = o.industrialRate !== undefined && o.industrialRate !== null
      ? num(o.industrialRate) : RATES_2026.industrialAccidentDefault * 100;
    var stability = int(taxableMonthly * (stabilityRate / 100));
    var industrial = int(taxableMonthly * (industrialRate / 100));

    var insurance = pension + health + ltci + employment + stability + industrial;
    var severance = monthlyGross * RATES_2026.severanceRate;

    return {
      monthlyGross: monthlyGross,
      taxableMonthly: taxableMonthly,
      pension: pension, health: health, ltci: ltci, employment: employment,
      stability: stability, industrial: industrial,
      insurance: insurance,
      severance: severance,
      total: monthlyGross + insurance + severance,
      overheadRate: monthlyGross > 0 ? (insurance + severance) / monthlyGross : 0
    };
  }

  /* ------------------------------------------------------------ display */

  function formatKRW(n) {
    var v = Math.round(num(n));
    try {
      return new Intl.NumberFormat('en-US', {
        style: 'currency', currency: 'KRW', maximumFractionDigits: 0
      }).format(v);
    } catch (e) {
      return '₩' + v.toLocaleString('en-US');
    }
  }

  /** ₩3,250,000 → "₩3.25M" for tables and long sentences. */
  function formatMillions(n) {
    var v = num(n);
    var m = v / 1000000;
    var digits = Math.abs(m) >= 100 ? 0 : (Math.abs(m) >= 10 ? 1 : 2);
    return '₩' + m.toFixed(digits) + 'M';
  }

  function formatPercent(v, digits) {
    var d = typeof digits === 'number' ? digits : 1;
    return (Math.round(num(v) * Math.pow(10, d + 2)) / Math.pow(10, d)).toFixed(d) + '%';
  }

  var api = {
    RATES_2026: RATES_2026,
    RATES_2027: RATES_2027,
    LIMITS_2026: LIMITS_2026,
    TAX_BRACKETS: TAX_BRACKETS,
    FLAT_RATE: FLAT_RATE,
    FLAT_RATE_2026: FLAT_RATE_2026,
    num: num,
    int: int,
    round: round,
    clamp: clamp,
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
    flatRate: flatRate,
    compareFlatRate: compareFlatRate,
    compare: compare,
    salaryForNetIncrease: salaryForNetIncrease,
    employerCost: employerCost,
    formatKRW: formatKRW,
    formatMillions: formatMillions,
    formatPercent: formatPercent
  };

  global.SalaryCalcEn = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
