/*!
 * Korea Freelancer Tax Calculator — calculation engine
 *
 * Pure functions only, no DOM: the same code runs in the page and in the tests.
 * Shared with the Korean freelance calculator (tools/freelance-tax-calc).
 *
 * Rules used here (checked December 2026)
 *  - Income Tax Act §§127, 129 — 2026 general withholding: 3% income tax +
 *    0.3% local income tax = 3.3%
 *  - Income Tax Act §55 — comprehensive income tax 6–45% in eight brackets,
 *    local income tax 10% of income tax
 *  - §47 labour income deduction, §50 personal deduction (₩1.5m a person),
 *    §59 earned income tax credit, §59-2 child credit (age 9+ for 2026),
 *    §59-4 standard credit (₩130,000 employees, ₩70,000 business income)
 *  - Enforcement Decree §143 — simplified and standard expense rates for personal
 *    services (industry code 940***); the standard-rate income may be capped at
 *    2.8× (simplified books) or 3.4× (double-entry) the simplified-rate income
 *  - §86-2 Yellow Umbrella (small business) deduction: ₩5m / ₩3m / ₩2m by income
 *  - 2026 employee insurances: pension 4.75% (base ₩410,000–₩6,590,000),
 *    health 3.595%, long-term care 13.14% of the health premium, employment 0.9%
 *  - Regional (self-employed) health insurance: 7.19% of monthly income plus
 *    property points × ₩211.5, floor ₩20,160 and ceiling ₩4,591,740 a month
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var RULES = {
    withholding: { income: 0.03, local: 0.003 },
    basicDeductionPerPerson: 1500000,
    standardCreditBusiness: 70000,
    standardCreditEmployee: 130000,
    maxDependents: 11,
    maxChildren: 5,
    mealNonTaxable: 200000,
    pension: { total: 0.095, employee: 0.0475, minBase: 410000, maxBase: 6590000 },
    health: { rate: 0.0719, employee: 0.03595 },
    ltci: { rate: 0.009448, rateOfHealth: 0.1314 },
    employment: { employee: 0.009 },
    regional: {
      healthRate: 0.0719,
      ltciRate: 0.009448,
      pointValue: 211.5,
      minMonthlyHealth: 20160,
      maxMonthlyHealth: 4591740,
      incomeFloorMonthly: 280000
    },
    simpleExpenseCap: 40000000,
    simpleIncomeLimit: 75000000,
    multiple: { simplified: 2.8, doubleEntry: 3.4 },
    outsideIncomeThreshold: 20000000,
    severanceRate: 1 / 12
  };

  // 인적용역(940***) 2025년 귀속 경비율 — 국세청 고시 제2026-14호
  // simple: 단순경비율 기본율(수입 4,000만원까지), over: 초과율(4,000만원 초과분), standard: 기준경비율
  var EXPENSE_PRESETS = [
    { code: '940909', name: 'Computer programmer', simple: 64.1, over: 49.7, standard: 17.4 },
    { code: '940926', name: 'Software freelancer', simple: 64.4, over: 50.2, standard: 20.9 },
    { code: '940306', name: 'Solo media creator', simple: 64.1, over: 49.7, standard: 12.1 },
    { code: '940100', name: 'Writer', simple: 58.7, over: 42.2, standard: 7.2 },
    { code: '940903', name: 'Academy instructor', simple: 61.7, over: 46.4, standard: 15.4 },
    { code: '940600', name: 'Consulting and advisory fees', simple: 58.4, over: 41.8, standard: 7.6 },
    { code: '940925', name: 'After-school instructor', simple: 69.3, over: 57.0, standard: 19.3 },
    { code: '940927', name: 'Tourist guide', simple: 64.1, over: 49.7, standard: 17.0 },
    { code: '940918', name: 'Courier rider', simple: 79.4, over: 71.2, standard: 19.8 }
  ];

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

  /* ------------------------------------------------------------ 유틸리티 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function int(v) {
    var n = num(v);
    return n < 0 ? -Math.floor(-n + 1e-6) : Math.floor(n + 1e-6);
  }

  function roundWon(v) { return Math.round(num(v) + 1e-6); }

  function floor10(v) { return Math.floor(num(v) / 10 + 1e-6) * 10; }

  /* --------------------------------------------------------------- 세율 */

  function bracketTax(taxBase) {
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

  function childCredit(children) {
    var n = clamp(int(children), 0, RULES.maxChildren);
    if (n <= 0) return 0;
    if (n === 1) return 250000;
    if (n === 2) return 550000;
    return 550000 + (n - 2) * 400000;
  }

  /* ---------------------------------------------------------- 3.3% 원천징수 */

  /** 사업소득 3.3% 원천징수 (소득세 3% + 지방소득세 0.3%) */
  function historicalWithholding(grossAmount) {
    var gross = Math.max(0, num(grossAmount));
    var incomeTax = int(gross * RULES.withholding.income);
    var localTax = int(incomeTax * 0.10);
    var total = incomeTax + localTax;
    return {
      gross: gross,
      incomeTax: incomeTax,
      localTax: localTax,
      total: total,
      net: gross - total,
      effectiveRate: incomeTax + localTax > 0 ? incomeTax / gross : 0,
      totalRate: gross > 0 ? total / gross : 0
    };
  }

  /** 3.3% 떼고 실수령액이 net이 되려면 계약금액은 얼마인가 */
  function historicalContract(netAmount) {
    var net = Math.max(0, num(netAmount));
    var gross = net / (1 - RULES.withholding.income - RULES.withholding.local);
    var rounded = Math.round(gross / 10) * 10;
    return { contract: rounded, net: historicalWithholding(rounded).net, requestedNet: net };
  }

  /* ------------------------------------------------------------- 필요경비 */

  // Act 22151, addendum §16. Domestic payments to residents only.
  // The one-argument API remains a reproducible historical calculation.
  var MAX_WON = 1000000000000;
  var CATEGORIES = ['general', 'medical', 'insurance', 'door', 'sponsored', 'beverage', 'athlete', 'excluded', 'noAgent'];

  function checkedWon(x) {
    if (typeof x === 'string' && /^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/.test(x)) x = Number(x.replace(/,/g, ''));
    if (!Number.isSafeInteger(x) || x < 0 || x > MAX_WON) throw new RangeError('amount');
    return x;
  }

  function paymentRule(o) {
    var d = o && o.paymentDate;
    if (typeof d !== 'string' || !/^202[67]-[01]\d-[0-3]\d$/.test(d) ||
        !Number.isFinite(Date.parse(d + 'T00:00:00Z')) ||
        new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) !== d) throw new RangeError('date');
    if (CATEGORIES.indexOf(o.category) === -1 || (o.resident !== undefined && o.resident !== true)) throw new RangeError('scope');
    var pct = o.category === 'excluded' || o.category === 'noAgent' ? 0 :
      o.category === 'athlete' ? 20 : d >= '2027-01-01' && o.category === 'general' ? 2 : 3;
    return { paymentDate: d, category: o.category, percent: pct, combined: pct * 11 / 10,
      legacy: d < '2027-01-01' && o.category === 'general' };
  }

  function amounts(g, n, l) {
    return { gross: g, incomeTax: n, localTax: l, total: n + l, net: g - n - l,
      effectiveRate: g ? n / g : 0, totalRate: g ? (n + l) / g : 0 };
  }

  function pricePayment(g, rule) {
    if (rule.legacy) return historicalWithholding(g);
    // Per-payment KRW 10 approximation. §86 small-amount exemption does
    // not cover recurring personal services under Decree §149-3.
    var n = Math.floor(g * rule.percent / 1000) * 10;
    if (rule.category === 'medical' && n < 1000) n = 0;
    return amounts(g, n, Math.floor(n / 100) * 10);
  }

  function withholding(gross, o) {
    if (o === undefined) return historicalWithholding(gross);
    return pricePayment(checkedWon(gross), paymentRule(o));
  }

  function contractFromNet(net, o) {
    if (o === undefined) return historicalContract(net);
    net = checkedWon(net);
    var rule = paymentRule(o);
    if (rule.legacy) return historicalContract(net);
    // Net drops at tax steps. Scan local candidates around the unrounded
    // gross (error < 21 / 0.78), plus the untaxed medical branch.
    var center = net * 1000 / (1000 - rule.percent * 11);
    var best = null;
    function consider(g) {
      if (g < net || g > MAX_WON) return;
      if (pricePayment(g, rule).net !== net) return;
      if (best === null || Math.abs(g - center) < Math.abs(best - center)) best = g;
    }
    consider(net);
    for (var g = Math.max(net, Math.floor(center) - 32); g <= Math.ceil(center) + 1; g++) consider(g);
    if (best === null) throw new RangeError('range');
    return { contract: best, net: pricePayment(best, rule).net, requestedNet: net };
  }

  function taxPair(x, cap) {
    if (!x || typeof x !== 'object') throw new RangeError('pair');
    var n = checkedWon(x.incomeTax), l = checkedWon(x.localTax);
    if (n + l > cap) throw new RangeError('cap');
    return amounts(cap, n, l);
  }

  function annualWithholding(gross, o) {
    if (!o || typeof o !== 'object') throw new RangeError('scope');
    if (o.payments === undefined && o.paymentDate === undefined && o.category === undefined &&
        o.actualBusiness === undefined && o.resident === undefined) {
      if (o.actualEmployee !== undefined || o.otherPaid !== undefined) throw new RangeError('date');
      return historicalWithholding(gross);
    }
    gross = checkedWon(gross);
    if (o.resident !== undefined && o.resident !== true) throw new RangeError('scope');
    if (o.payments === undefined) {
      var simple = withholding(gross, o);
      return o.actualBusiness === undefined ? simple : taxPair(o.actualBusiness, gross);
    }
    if (!Array.isArray(o.payments) || !o.payments.length || o.actualBusiness !== undefined ||
        o.paymentDate !== undefined || o.category !== undefined) throw new RangeError('mixed');
    var sum = 0, n = 0, l = 0, ids = new Set();
    for (var i = 0; i < o.payments.length; i++) {
      var row = o.payments[i];
      if (!row || typeof row !== 'object') throw new RangeError('mixed');
      if (row.id !== undefined) {
        if (typeof row.id !== 'string' || !row.id.trim() || ids.has(row.id)) throw new RangeError('duplicate');
        ids.add(row.id);
      }
      var w = withholding(row.gross, row);
      if (row.actual !== undefined) w = taxPair(row.actual, w.gross);
      sum += w.gross;
      if (sum > gross) throw new RangeError('sum');
      n += w.incomeTax;
      l += w.localTax;
    }
    if (sum !== gross) throw new RangeError('sum');
    return amounts(gross, n, l);
  }

  function settle(tax, business, o, employee) {
    var wage = o.actualEmployee === undefined ?
      (employee ? amounts(employee.grossAnnual, employee.determined, employee.localTax) : amounts(0, 0, 0)) :
      taxPair(o.actualEmployee, employee ? employee.grossAnnual : 0);
    var other = o.otherPaid === undefined ? amounts(0, 0, 0) : taxPair(o.otherPaid, MAX_WON);
    var n = business.incomeTax + wage.incomeTax + other.incomeTax;
    var l = business.localTax + wage.localTax + other.localTax;
    return { national: n, local: l, total: n + l, employee: wage.total, other: other.total,
      nationalDue: tax.determined - n, localDue: tax.localTax - l };
  }

  function hasPaymentInfo(o) {
    return ['paymentDate','category','payments','actualBusiness','actualEmployee','otherPaid','resident']
      .some(function (k) { return o[k] !== undefined; });
  }

  function presetOf(code) {
    for (var i = 0; i < EXPENSE_PRESETS.length; i++) {
      if (EXPENSE_PRESETS[i].code === code) return EXPENSE_PRESETS[i];
    }
    return null;
  }

  /** 단순경비율: 수입 4,000만원까지 기본율, 초과분은 초과율 */
  function simpleExpense(income, baseRate, overRate) {
    var inc = Math.max(0, num(income));
    var base = Math.min(inc, RULES.simpleExpenseCap) * Math.max(0, num(baseRate)) / 100;
    var over = Math.max(0, inc - RULES.simpleExpenseCap) * Math.max(0, num(overRate)) / 100;
    var expense = Math.min(inc, base + over);
    return {
      expense: expense,
      basePart: base,
      overPart: over,
      incomeAmount: Math.max(0, inc - expense)
    };
  }

  /**
   * 경비 계산 방식별 소득금액
   * @param {object} o
   *   income       수입금액(연)
   *   mode         'simple' | 'standard' | 'actual'
   *   simpleRate   단순경비율 기본율(%)
   *   overRate     단순경비율 초과율(%)
   *   standardRate 기준경비율(%)
   *   mainExpense  주요경비(매입·임차료·인건비, 증빙)
   *   multiple     배율 한도 0(적용 안 함) | 2.8 | 3.4
   *   actualExpense 실제 경비 금액
   */
  function expensePlan(o) {
    o = o || {};
    var income = Math.max(0, num(o.income));
    var mode = o.mode === 'standard' || o.mode === 'actual' ? o.mode : 'simple';
    var simpleRate = num(o.simpleRate);
    var overRate = num(o.overRate);
    var simple = simpleExpense(income, simpleRate, overRate);

    var result = {
      mode: mode,
      income: income,
      expense: 0,
      incomeAmount: income,
      simple: simple,
      simpleEligible: income < RULES.simpleIncomeLimit,
      cappedByMultiple: false,
      multiple: 0,
      standardExpense: 0,
      mainExpense: Math.max(0, num(o.mainExpense)),
      notes: []
    };

    if (mode === 'simple') {
      result.expense = simple.expense;
      result.incomeAmount = simple.incomeAmount;
      if (!result.simpleEligible) {
        result.notes.push('With income of ₩75,000,000 or more the simplified expense rate is not available.');
      }
    } else if (mode === 'standard') {
      var stdRate = Math.max(0, num(o.standardRate));
      var stdExpense = result.mainExpense + income * stdRate / 100;
      stdExpense = Math.min(income, stdExpense);
      var stdIncome = Math.max(0, income - stdExpense);
      var multiple = num(o.multiple);
      result.standardExpense = stdExpense;
      result.expense = stdExpense;
      result.incomeAmount = stdIncome;
      if (multiple > 0 && simple.incomeAmount > 0) {
        var cap = simple.incomeAmount * multiple;
        result.multiple = multiple;
        if (stdIncome > cap) {
          result.cappedByMultiple = true;
          result.incomeAmount = cap;
          result.expense = income - cap;
        }
        result.notes.push('The standard-rate income passed ' + multiple + '× the simplified-rate income, so the multiple cap applied.');
      }
    } else {
      var actual = Math.max(0, num(o.actualExpense));
      result.expense = Math.min(income, actual);
      result.incomeAmount = Math.max(0, income - result.expense);
    }

    result.expense = roundWon(result.expense);
    result.incomeAmount = roundWon(result.incomeAmount);
    result.effectiveRate = income > 0 ? result.expense / income : 0;
    result.label = mode === 'simple' ? 'Simplified expense rate' : (mode === 'standard' ? 'Standard expense rate' : 'Actual expenses (books)');
    return result;
  }

  /* --------------------------------------------------------- 사업소득 세금 */

  function yellowUmbrellaLimit(businessIncome) {
    var inc = Math.max(0, num(businessIncome));
    if (inc <= 40000000) return 5000000;
    if (inc <= 100000000) return 3000000;
    return 2000000;
  }

  /**
   * 사업소득만 있는 거주자의 종합소득세 (5월 신고)
   * @param {object} o
   *   income(수입), expenseMode 등 expensePlan 입력,
   *   dependents(본인 포함), children, pensionDeduction(국민연금 지역 납부액),
   *   yellowFund(노란우산 납입), otherDeduction, standardCredit(bool, 기본 true)
   */
  function businessTax(o) {
    o = o || {};
    var plan = expensePlan(o);
    var businessIncome = plan.incomeAmount;
    var dependents = clamp(int(o.dependents) || 1, 1, RULES.maxDependents);
    var children = clamp(int(o.children), 0, RULES.maxChildren);

    var basicDeduction = dependents * RULES.basicDeductionPerPerson;
    var pensionDeduction = Math.max(0, num(o.pensionDeduction));
    var yellowLimit = yellowUmbrellaLimit(businessIncome);
    var yellowFund = Math.min(Math.max(0, num(o.yellowFund)), yellowLimit);
    var otherDeduction = Math.max(0, num(o.otherDeduction));
    var deductions = basicDeduction + pensionDeduction + yellowFund + otherDeduction;

    var taxBase = Math.max(0, businessIncome - deductions);
    var grossTax = bracketTax(taxBase);
    var standard = o.standardCredit === false ? 0 : RULES.standardCreditBusiness;
    var child = childCredit(children);
    var credits = Math.min(grossTax, standard + child + Math.max(0, num(o.creditExtra)));
    var determined = int(Math.max(0, grossTax - credits));
    var localTax = int(determined * 0.10);

    return {
      plan: plan,
      income: plan.income,
      expense: plan.expense,
      businessIncome: businessIncome,
      dependents: dependents,
      children: children,
      basicDeduction: basicDeduction,
      pensionDeduction: pensionDeduction,
      yellowFund: yellowFund,
      yellowLimit: yellowLimit,
      otherDeduction: otherDeduction,
      deductions: deductions,
      taxBase: taxBase,
      bracket: bracketOf(taxBase),
      grossTax: roundWon(grossTax),
      standardCredit: standard,
      childCredit: child,
      credits: roundWon(credits),
      determined: determined,
      localTax: localTax,
      totalTax: determined + localTax
    };
  }

  /* ------------------------------------------------------------ 4대보험 */

  function pensionBase(monthlyTaxable) {
    var base = Math.floor(Math.max(0, num(monthlyTaxable)) / 1000) * 1000;
    if (base <= 0) return 0;
    return clamp(base, RULES.pension.minBase, RULES.pension.maxBase);
  }

  /** 직장가입자 근로자 부담 4대보험료(월) */
  function employeePremiums(monthlyTaxable) {
    var taxable = Math.max(0, num(monthlyTaxable));
    var pBase = pensionBase(taxable);
    var pension = int(pBase * RULES.pension.employee);
    var health = int(taxable * RULES.health.employee);
    var ltci = int(health * RULES.ltci.rateOfHealth);
    var employment = int(taxable * RULES.employment.employee);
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

  /** 지역가입자 국민연금(월) — 기준소득월액 9.5% 전액 본인 부담 */
  function regionalPension(annualIncomeAmount) {
    var monthly = Math.max(0, num(annualIncomeAmount)) / 12;
    var base = pensionBase(monthly);
    var monthlyPension = int(base * RULES.pension.total);
    return {
      base: base,
      monthly: monthlyPension,
      annual: monthlyPension * 12
    };
  }

  /** 지역가입자 건강보험료(월) — 소득분 + 재산분, 장기요양 포함 */
  function regionalHealth(annualIncomeAmount, propertyPoints) {
    var monthlyIncome = Math.max(0, num(annualIncomeAmount)) / 12;
    var incomePremium = monthlyIncome * RULES.regional.healthRate;
    var propertyPremium = Math.max(0, num(propertyPoints)) * RULES.regional.pointValue;
    var health = Math.max(RULES.regional.minMonthlyHealth, incomePremium + propertyPremium);
    health = Math.min(RULES.regional.maxMonthlyHealth, health);
    health = floor10(health);
    var ltci = floor10(health * RULES.regional.ltciRate / RULES.regional.healthRate);
    return {
      incomePremium: roundWon(incomePremium),
      propertyPremium: roundWon(propertyPremium),
      monthlyHealth: health,
      monthlyLtci: ltci,
      monthly: health + ltci,
      annual: (health + ltci) * 12
    };
  }

  /* --------------------------------------------------------- 근로소득 세금 */

  function laborIncomeDeduction(grossAnnual) {
    var g = Math.max(0, num(grossAnnual));
    var d;
    if (g <= 5000000) d = g * 0.70;
    else if (g <= 15000000) d = 3500000 + (g - 5000000) * 0.40;
    else if (g <= 45000000) d = 7500000 + (g - 15000000) * 0.15;
    else if (g <= 100000000) d = 12000000 + (g - 45000000) * 0.05;
    else d = 14750000 + (g - 100000000) * 0.02;
    return Math.min(d, 20000000);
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

  /**
   * 직장인(근로소득) 연간 세금·실수령
   * @param {object} o grossAnnual(총급여), mealMonthly(비과세 식대 월), dependents, children
   */
  function employeePlan(o) {
    o = o || {};
    var gross = Math.max(0, num(o.grossAnnual));
    var monthlyGross = gross / 12;
    var meal = Math.min(Math.max(0, num(o.mealMonthly)), RULES.mealNonTaxable, monthlyGross);
    var taxableMonthly = Math.max(0, monthlyGross - meal);
    var premiums = employeePremiums(taxableMonthly);
    var annualGross = Math.max(0, gross - meal * 12);
    var dependents = clamp(int(o.dependents) || 1, 1, RULES.maxDependents);
    var children = clamp(int(o.children), 0, RULES.maxChildren);
    var pensionAnnual = premiums.pension * 12;
    var healthAnnual = (premiums.health + premiums.ltci) * 12;
    var employmentAnnual = premiums.employment * 12;
    // 보험료 특별소득공제 합계(건강보험 + 장기요양 + 고용보험)
    var insuranceDeduction = healthAnnual + employmentAnnual;

    var laborDeduction = laborIncomeDeduction(annualGross);
    var earnedIncome = Math.max(0, annualGross - laborDeduction);
    var basicDeduction = dependents * RULES.basicDeductionPerPerson;
    // 표준세액공제를 쓰지 않고 보험료 특별소득공제(건강·장기요양·고용보험)를 받는 기본 연말정산 구조
    var deductions = basicDeduction + pensionAnnual + insuranceDeduction;
    var taxBase = Math.max(0, earnedIncome - deductions);
    var grossTax = bracketTax(taxBase);
    var credits = workTaxCredit(grossTax, annualGross) + childCredit(children);
    var determined = int(Math.max(0, grossTax - credits));
    var localTax = int(determined * 0.10);

    var insuranceAnnual = premiums.total * 12;
    var netAnnual = gross - insuranceAnnual - determined - localTax;

    return {
      grossAnnual: gross,
      mealMonthly: meal,
      taxableMonthly: taxableMonthly,
      annualGross: annualGross,
      premiums: premiums,
      insuranceAnnual: insuranceAnnual,
      laborDeduction: laborDeduction,
      earnedIncome: earnedIncome,
      basicDeduction: basicDeduction,
      pensionDeduction: pensionAnnual,
      healthDeduction: healthAnnual,
      employmentDeduction: employmentAnnual,
      // 보험료 특별소득공제 합계(건강보험 + 장기요양 + 고용보험)
      insuranceDeduction: insuranceDeduction,
      deductions: deductions,
      taxBase: taxBase,
      bracket: bracketOf(taxBase),
      grossTax: roundWon(grossTax),
      workCredit: roundWon(workTaxCredit(grossTax, annualGross)),
      childCredit: childCredit(children),
      determined: determined,
      localTax: localTax,
      totalTax: determined + localTax,
      severanceAccrual: gross * RULES.severanceRate,
      netAnnual: netAnnual,
      netMonthly: netAnnual / 12,
      deductionRate: gross > 0 ? (insuranceAnnual + determined + localTax) / gross : 0
    };
  }

  /* ------------------------------------------------------ 사업소득 실수령 */

  /**
   * 프리랜서(사업소득) 연간 현금 계산
   *  수입 - 경비 - 국민연금(지역) - 건강보험(지역) - 종합소득세(5월 정산)
   *  원천징수액은 종합소득세의 선납이므로 최종 세액에서 빼고 계산한다.
   */
  function freelancePlan(o) {
    o = o || {};
    var income = Math.max(0, num(o.income));
    var plan = expensePlan(o);
    var pension = o.pension !== false ? regionalPension(plan.incomeAmount) : { base: 0, monthly: 0, annual: 0 };
    var health = regionalHealth(plan.incomeAmount, o.propertyPoints);
    var tax = businessTax({
      income: income,
      mode: plan.mode,
      simpleRate: o.simpleRate,
      overRate: o.overRate,
      standardRate: o.standardRate,
      mainExpense: o.mainExpense,
      multiple: o.multiple,
      actualExpense: o.actualExpense,
      dependents: o.dependents,
      children: o.children,
      pensionDeduction: pension.annual,
      yellowFund: o.yellowFund
    });
    var withheld = annualWithholding(hasPaymentInfo(o) ? o.income : income, o);
    if (o.actualEmployee !== undefined) throw new RangeError('scope');
    var balance = settle(tax, withheld, o);
    var extra = tax.totalTax - balance.total;   // 양수면 5월 추가납부, 음수면 환급
    // 경비율은 세금 계산용 추정치라 현금 지출과 다르다. 실제 사업 경비를 따로 받으면 그 값을 쓴다.
    var hasCashExpense = o.cashExpense !== undefined && o.cashExpense !== null && String(o.cashExpense) !== '';
    var cashExpense = hasCashExpense ? Math.max(0, num(o.cashExpense)) : plan.expense;
    var netAnnual = income - cashExpense - pension.annual - health.annual - tax.totalTax;

    return {
      income: income,
      plan: plan,
      cashExpense: cashExpense,
      businessIncome: plan.incomeAmount,
      pension: pension,
      health: health,
      tax: tax,
      withheld: withheld,
      ...(hasPaymentInfo(o) ? { settlement: balance, prepaid: balance.total } : {}),
      extra: extra,
      netAnnual: netAnnual,
      netMonthly: netAnnual / 12,
      burdenRate: income > 0 ? (plan.expense + pension.annual + health.annual + tax.totalTax) / income : 0
    };
  }

  /* ------------------------------------------------- 같은 총보수 비교 */

  function compareEmployment(o) {
    o = o || {};
    var gross = Math.max(0, num(o.grossAnnual));
    var employee = employeePlan({
      grossAnnual: gross,
      mealMonthly: o.mealMonthly,
      dependents: o.dependents,
      children: o.children
    });
    var freelance = freelancePlan(Object.assign({}, o, { income: gross }));
    var diff = freelance.netAnnual - employee.netAnnual;

    // 같은 세후 현금이 되려면 프리랜서 계약금액이 얼마여야 하는가 (이분 탐색)
    var target = employee.netAnnual;
    var lo = 0;
    var hi = Math.max(gross * 4, 50000000);
    var hypothetical = Object.assign({}, o);
    ['payments','paymentDate','category','actualBusiness','otherPaid','resident'].forEach(function (k) { delete hypothetical[k]; });
    var top = freelancePlan(Object.assign({}, hypothetical, { income: hi }));
    var found = top.netAnnual >= target;
    if (found) {
      for (var i = 0; i < 60; i++) {
        var mid = (lo + hi) / 2;
        var r = freelancePlan(Object.assign({}, hypothetical, { income: mid }));
        if (r.netAnnual >= target) hi = mid; else lo = mid;
      }
    }
    var required = Math.ceil(hi / 10000) * 10000;
    var check = freelancePlan(Object.assign({}, hypothetical, { income: required }));

    return {
      grossAnnual: gross,
      employee: employee,
      freelance: freelance,
      netDiff: diff,
      monthlyDiff: diff / 12,
      employeeTotal: employee.netAnnual + employee.severanceAccrual,
      freelanceTotal: freelance.netAnnual,
      totalDiff: freelance.netAnnual - (employee.netAnnual + employee.severanceAccrual),
      requiredContract: required,
      requiredFound: check.netAnnual >= target,
      requiredNet: check.netAnnual
    };
  }

  /* --------------------------------------------------- 부업·N잡 합산 */

  /**
   * 근로소득 + 부업 사업소득 합산 종합소득세 (5월 신고)
   * @param {object} o salary, mealMonthly, sideIncome, expenseMode 등, dependents, children, yellowFund
   */
  function sideJobPlan(o) {
    o = o || {};
    var salary = Math.max(0, num(o.salary));
    var sideIncome = Math.max(0, num(o.sideIncome));
    var employee = employeePlan({
      grossAnnual: salary,
      mealMonthly: o.mealMonthly,
      dependents: o.dependents,
      children: o.children
    });
    var plan = expensePlan(Object.assign({}, o, { income: sideIncome }));
    var sideBusinessIncome = plan.incomeAmount;
    var totalIncome = employee.earnedIncome + sideBusinessIncome;

    var dependents = employee.dependents !== undefined ? employee.dependents : clamp(int(o.dependents) || 1, 1, RULES.maxDependents);
    var basicDeduction = dependents * RULES.basicDeductionPerPerson;
    var pensionDeduction = employee.pensionDeduction;
    var healthDeduction = employee.healthDeduction;
    var employmentDeduction = employee.employmentDeduction;
    var insuranceDeduction = employee.insuranceDeduction;
    var yellowLimit = yellowUmbrellaLimit(sideBusinessIncome);
    var yellowFund = Math.min(Math.max(0, num(o.yellowFund)), yellowLimit);
    var deductions = basicDeduction + pensionDeduction + insuranceDeduction + yellowFund;
    var taxBase = Math.max(0, totalIncome - deductions);

    var grossTax = bracketTax(taxBase);
    var earnedShare = totalIncome > 0 ? employee.earnedIncome / totalIncome : 0;
    var workCredit = workTaxCredit(grossTax * earnedShare, employee.annualGross);
    var child = childCredit(o.children);
    var credits = Math.min(grossTax, workCredit + child);
    var determined = int(Math.max(0, grossTax - credits));
    var localTax = int(determined * 0.10);
    var finalTotal = determined + localTax;

    var withheldSide = annualWithholding(hasPaymentInfo(o) ? o.sideIncome : sideIncome, o);
    var balance = settle({determined: determined, localTax: localTax}, withheldSide, o, employee);
    var prepaid = balance.total;
    var diff = finalTotal - prepaid;

    var outside = Math.max(0, sideBusinessIncome - RULES.outsideIncomeThreshold);
    var healthExtraMonthly = floor10(outside / 12 * RULES.regional.healthRate);
    var healthExtra = {
      subjectIncome: sideBusinessIncome,
      overThreshold: outside,
      monthly: healthExtraMonthly,
      annual: healthExtraMonthly * 12
    };

    return {
      salary: salary,
      sideIncome: sideIncome,
      employee: employee,
      plan: plan,
      sideBusinessIncome: sideBusinessIncome,
      earnedIncome: employee.earnedIncome,
      totalIncome: totalIncome,
      dependents: dependents,
      basicDeduction: basicDeduction,
      pensionDeduction: pensionDeduction,
      healthDeduction: healthDeduction,
      employmentDeduction: employmentDeduction,
      // 보험료 특별소득공제 합계(건강보험 + 장기요양 + 고용보험)
      insuranceDeduction: insuranceDeduction,
      yellowFund: yellowFund,
      yellowLimit: yellowLimit,
      deductions: deductions,
      taxBase: taxBase,
      bracket: bracketOf(taxBase),
      grossTax: roundWon(grossTax),
      workCredit: roundWon(workCredit),
      childCredit: child,
      credits: roundWon(credits),
      determined: determined,
      localTax: localTax,
      finalTotal: finalTotal,
      withheldSide: withheldSide,
      prepaid: prepaid,
      prepaidEmployee: balance.employee,
      ...(hasPaymentInfo(o) ? { settlement: balance } : {}),
      diff: diff,
      healthExtra: healthExtra,
      effectiveRate: totalIncome > 0 ? finalTotal / totalIncome : 0,
      cashRate: (salary + sideIncome) > 0 ? finalTotal / (salary + sideIncome) : 0
    };
  }

  /* -------------------------------------------------------------- 내보내기 */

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

  /** 0.152 → "15.2%": the value is a fraction, not a number of percent. */
  function formatPercent(v, digits) {
    var d = typeof digits === 'number' ? digits : 2;
    var scaled = num(v) * 100;
    return (Math.round(scaled * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d) + '%';
  }

  var api = {
    RULES: RULES,
    TAX_BRACKETS: TAX_BRACKETS,
    EXPENSE_PRESETS: EXPENSE_PRESETS,
    num: num,
    int: int,
    roundWon: roundWon,
    floor10: floor10,
    formatKRW: formatKRW,
    formatMillions: formatMillions,
    formatPercent: formatPercent,
    clamp: clamp,
    bracketTax: bracketTax,
    bracketOf: bracketOf,
    childCredit: childCredit,
    paymentRule: paymentRule,
    annualWithholding: annualWithholding,
    withholding: withholding,
    contractFromNet: contractFromNet,
    presetOf: presetOf,
    simpleExpense: simpleExpense,
    expensePlan: expensePlan,
    yellowUmbrellaLimit: yellowUmbrellaLimit,
    businessTax: businessTax,
    pensionBase: pensionBase,
    employeePremiums: employeePremiums,
    regionalPension: regionalPension,
    regionalHealth: regionalHealth,
    laborIncomeDeduction: laborIncomeDeduction,
    workTaxCredit: workTaxCredit,
    workTaxCreditLimit: workTaxCreditLimit,
    employeePlan: employeePlan,
    freelancePlan: freelancePlan,
    compareEmployment: compareEmployment,
    sideJobPlan: sideJobPlan
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.FreelanceTaxEn = api;
})(typeof window !== 'undefined' ? window : globalThis);
