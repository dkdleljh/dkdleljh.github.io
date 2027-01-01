/*!
 * 주휴수당 · 2027 최저임금 · 알바 실수령 계산기 — 계산 엔진
 *
 * 화면과 분리된 순수 함수 모음입니다. 브라우저에서는 window.AlbaPay,
 * 테스트(Node/quickjs)에서는 module.exports로 같은 객체를 노출합니다.
 *
 * 기준
 *  - 2027년 적용 최저임금: 시급 10,700원 (고용노동부 고시 제2026-60호)
 *    일급 85,600원(8시간), 월 환산 2,236,300원(주 40시간, 월 209시간)
 *  - 주휴수당: 근로기준법 제55조 제1항, 시행령 제30조 제1항
 *    (4주 평균 1주 소정근로 15시간 이상 + 소정근로일 개근)
 *  - 2027년 4대보험 근로자 부담: 국민연금 5%, 건강보험 3.595%,
 *    장기요양 0.9994%(건강보험료의 약 13.90%), 고용보험 0.9%
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.AlbaPay = api;
  }
}(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var MIN_WAGE = {
    year: 2027,
    hourly: 10700,
    dailyHours: 8,
    monthlyHours: 209,
    notice: '고용노동부 고시 제2026-60호'
  };

  var RATES = {
    pensionEmployee: 0.05,   // 국민연금 10% 중 근로자 절반
    healthEmployee: 0.03595,   // 건강보험 7.19% 중 근로자 절반
    ltciOfHealth: 0.1390,      // 장기요양보험료 = 건강보험료 × 약 13.90% (0.9994%)
    employmentEmployee: 0.009, // 고용보험 1.8% 중 근로자 절반
    localIncomeTax: 0.10,
    dailyIncomeTax: 0.06,      // 일용근로소득 기본세율 6%
    freelanceIncomeTax: 0.03,  // 사업소득 3%
    freelanceLocalTax: 0.003   // 지방소득세 0.3%
  };

  var LIMITS = {
    weeklyHoursForHoliday: 15,      // 주휴수당: 4주 평균 주 소정근로 15시간
    weeklyHolidayMaxHours: 8,
    pensionMinBase: 410000,         // 2026.7~2027.6 기준소득월액 하한
    pensionMaxBase: 6590000,
    pensionMonthlyHours: 60,        // 단시간근로자 국민연금 가입: 월 소정근로 60시간
    pensionMonthlyIncome: 2200000,  // 보건복지부 고시 소득 기준
    healthMonthlyHours: 60,         // 건강보험 직장가입: 월 소정근로 60시간
    employmentMonthlyHours: 60,     // 고용보험: 월 60시간 또는 3개월 이상
    employmentContractMonths: 3,
    dailyTaxFree: 150000,           // 일용근로소득공제 1일 15만원
    smallWithholding: 1000,         // 소득세 1,000원 미만은 징수 생략
    basicDeductionPerPerson: 1500000,
    laborIncomeDeductionCap: 20000000,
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

  var MONTH_WEEKS = 365 / 12 / 7; // 한 달 평균 주 수 (4.3452…)

  /* --------------------------------------------------------------- 유틸 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  // 원 단위 절사 (부동소수 오차로 1원이 깎이지 않도록 보정)
  function int(v) {
    var n = num(v);
    return n < 0 ? -Math.floor(-n + 1e-6) : Math.floor(n + 1e-6);
  }

  function round(v) { return Math.round(num(v)); }

  /* ----------------------------------------------------- 2027 최저임금 */

  /**
   * 최저임금 기본값. 수습 감액(1년 이상 계약 + 수습 3개월 이내)은 10% 감액.
   * 단순노무 직종은 감액 불가임을 화면에서 함께 안내한다.
   */
  function minimumWage(probation) {
    var hourly = probation ? round(MIN_WAGE.hourly * 0.9) : MIN_WAGE.hourly;
    return {
      year: MIN_WAGE.year,
      hourly: hourly,
      legalHourly: MIN_WAGE.hourly,
      probation: !!probation,
      daily: hourly * MIN_WAGE.dailyHours,
      monthly: int(hourly * MIN_WAGE.monthlyHours),
      monthlyHours: MIN_WAGE.monthlyHours,
      notice: MIN_WAGE.notice
    };
  }

  /* --------------------------------------------------- 주휴수당 계산 */

  /** 1일 소정근로시간(단시간) 환산 — 통상근로자 주 소정근로시간에 비례, 최대 8시간 */
  function holidayHoursOf(weeklyHours, refWeeklyHours) {
    var w = Math.max(0, num(weeklyHours));
    var ref = num(refWeeklyHours) > 0 ? num(refWeeklyHours) : 40;
    if (w < LIMITS.weeklyHoursForHoliday) return 0;
    if (ref < 1) return 0;
    var hours = (w > ref ? ref : w) / ref * LIMITS.weeklyHolidayMaxHours;
    return Math.min(LIMITS.weeklyHolidayMaxHours, Math.round(hours * 100) / 100);
  }

  /**
   * 주휴수당 계산
   * @param {object} o hourlyWage(시급), weeklyHours(주 소정근로시간),
   *                   refWeeklyHours(통상근로자 주 소정근로시간, 기본 40),
   *                   attended(소정근로일 개근 여부)
   */
  function weeklyHoliday(o) {
    o = o || {};
    var hourly = Math.max(0, num(o.hourlyWage));
    var weekly = Math.max(0, num(o.weeklyHours));
    var ref = num(o.refWeeklyHours) > 0 ? num(o.refWeeklyHours) : 40;
    var attended = o.attended === undefined ? true : !!o.attended;

    var holidayHours = holidayHoursOf(weekly, ref);
    var eligible = holidayHours > 0;
    var reason;
    if (weekly < LIMITS.weeklyHoursForHoliday) {
      reason = '4주 평균 1주 소정근로시간이 15시간 미만이면 주휴수당이 발생하지 않습니다.';
    } else if (!attended) {
      reason = '그 주의 소정근로일을 개근하지 않으면(결근) 그 주의 주휴수당은 발생하지 않습니다.';
    } else {
      reason = '주 15시간 이상 + 소정근로일 개근으로 주휴수당이 발생합니다.';
    }

    if (o.holidayIncluded && eligible && attended && weekly > 0) hourly = hourly * weekly / (weekly + holidayHours);
    var weeklyPay = eligible && attended ? int(holidayHours * hourly) : 0;
    var monthlyPay = eligible && attended ? int(holidayHours * hourly * MONTH_WEEKS) : 0;
    var workMonthlyPay = int(weekly * hourly * MONTH_WEEKS);
    var monthlyHolidayHours = monthlyPay > 0 && hourly > 0 ? monthlyPay / hourly : 0;

    return {
      hourlyWage: hourly,
      weeklyHours: weekly,
      refWeeklyHours: ref,
      holidayHours: eligible && attended ? holidayHours : 0,
      eligible: eligible,
      attended: attended,
      paid: eligible && attended,
      reason: reason,
      weeklyPay: weeklyPay,
      monthlyPay: monthlyPay,
      monthlyWorkPay: workMonthlyPay,
      monthlyGross: workMonthlyPay + monthlyPay,
      monthlyTotalHours: Math.round((weekly + (eligible && attended ? holidayHours : 0)) * MONTH_WEEKS * 10) / 10,
      holidayShare: workMonthlyPay + monthlyPay > 0 ? monthlyPay / (workMonthlyPay + monthlyPay) : 0,
      monthlyHolidayHours: Math.round(monthlyHolidayHours * 10) / 10
    };
  }

  /**
   * 최저임금 위반 자가진단
   * @param {object} o hourlyWage, weeklyHours, refWeeklyHours, probation,
   *                   holidayIncluded(시급에 주휴수당 포함 지급)
   */
  function minWageCheck(o) {
    o = o || {};
    var hourly = Math.max(0, num(o.hourlyWage));
    var weekly = Math.max(0, num(o.weeklyHours));
    var ref = num(o.refWeeklyHours) > 0 ? num(o.refWeeklyHours) : 40;
    var base = minimumWage(!!o.probation);
    var holidayHours = o.attended === false ? 0 : holidayHoursOf(weekly, ref);
    var included = !!o.holidayIncluded;

    // 주휴 포함 지급이면 실제 근로시간으로 환산한 시급이 기준이 된다.
    var effectiveHourly = included && weekly > 0
      ? hourly * weekly / (weekly + holidayHours)
      : hourly;
    var compareTarget = included ? effectiveHourly : hourly;
    var shortPerHour = Math.max(0, base.hourly - compareTarget);
    var weeklyShort = int(shortPerHour * (weekly + holidayHours));
    var monthlyShort = int(shortPerHour * (weekly + holidayHours) * MONTH_WEEKS);
    var compliant = shortPerHour < 1e-7;

    return {
      legalHourly: base.hourly,
      probation: base.probation,
      hourlyWage: hourly,
      effectiveHourly: Math.round(effectiveHourly * 10) / 10,
      holidayIncluded: included,
      holidayHours: holidayHours,
      compliant: compliant,
      shortPerHour: Math.round(shortPerHour * 10) / 10,
      weeklyShort: compliant ? 0 : weeklyShort,
      monthlyShort: compliant ? 0 : monthlyShort,
      annualShort: compliant ? 0 : monthlyShort * 12,
      message: compliant
        ? '2027년 최저임금 이상입니다.'
        : '2027년 최저임금에 ' + (Math.round(shortPerHour * 10) / 10) + '원 부족합니다.'
    };
  }

  /* ------------------------------------------------------- 소득세 엔진 */

  function laborIncomeDeduction(grossAnnual) {
    var g = Math.max(0, num(grossAnnual));
    var d;
    if (g <= 5000000) d = g * 0.70;
    else if (g <= 15000000) d = 3500000 + (g - 5000000) * 0.40;
    else if (g <= 45000000) d = 7500000 + (g - 15000000) * 0.15;
    else if (g <= 100000000) d = 12000000 + (g - 45000000) * 0.05;
    else d = 14750000 + (g - 100000000) * 0.02;
    return Math.min(d, LIMITS.laborIncomeDeductionCap);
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
    var n = clamp(Math.floor(num(children)), 0, LIMITS.maxChildren);
    if (n <= 0) return 0;
    if (n === 1) return 250000;
    if (n === 2) return 550000;
    return 550000 + (n - 2) * 400000;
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

  function grossIncomeTax(taxBase) {
    var b = bracketOf(taxBase);
    return Math.max(0, Math.max(0, num(taxBase)) * b.rate - b.deduction);
  }

  /**
   * 연간 근로소득세 (연말정산 구조 근사)
   * 요율·공제는 2027년 귀속 기준. 실제 원천징수는 간이세액표에 따라 달라진다.
   */
  function incomeTax(o) {
    o = o || {};
    var gross = Math.max(0, num(o.annualGross));
    var dependents = clamp(int(o.dependents) || 1, 1, LIMITS.maxDependents);
    var children = clamp(int(o.children), 0, LIMITS.maxChildren);

    var earned = Math.max(0, gross - laborIncomeDeduction(gross));
    var basic = dependents * LIMITS.basicDeductionPerPerson;
    var pension = Math.max(0, num(o.pensionAnnual));
    var insurance = Math.max(0, num(o.healthAnnual)) + Math.max(0, num(o.employmentAnnual));
    var taxBase = Math.max(0, earned - basic - pension - insurance);

    var grossTax = grossIncomeTax(taxBase);
    var credit = Math.min(
      workTaxCredit(grossTax, gross) + childTaxCredit(children),
      grossTax
    );
    var determined = int(Math.max(0, grossTax - credit));
    var localTax = int(determined * RATES.localIncomeTax);

    return {
      annualGross: gross,
      earnedIncome: earned,
      basicDeduction: basic,
      pensionDeduction: pension,
      insuranceDeduction: insurance,
      taxBase: taxBase,
      bracket: bracketOf(taxBase),
      grossTax: grossTax,
      taxCredit: credit,
      determined: determined,
      localTax: localTax,
      totalTax: determined + localTax
    };
  }

  /* ------------------------------------------------- 4대보험 자격 진단 */

  /**
   * 단시간(알바) 근로자의 4대보험 가입 대상 판정
   * @param {object} o weeklyHours, monthlyGross, contractMonths, age
   */
  function insuranceEligibility(o) {
    o = o || {};
    var weekly = Math.max(0, num(o.weeklyHours));
    var monthlyHours = weekly * MONTH_WEEKS;
    var monthlyGross = Math.max(0, num(o.monthlyGross));
    var contractMonths = num(o.contractMonths);
    var age = num(o.age) || 25;

    var pensionAge = age >= 18 && age < 60;
    var pension = pensionAge && (monthlyHours >= LIMITS.pensionMonthlyHours ||
      monthlyGross >= LIMITS.pensionMonthlyIncome);
    var health = monthlyHours >= LIMITS.healthMonthlyHours;
    var employment = monthlyHours >= LIMITS.employmentMonthlyHours ||
      contractMonths >= LIMITS.employmentContractMonths;

    var notes = [];
    if (!pensionAge) notes.push('국민연금은 18세 미만이거나 60세 이상이면 사업장가입 대상이 아닙니다.');
    if (monthlyHours < LIMITS.pensionMonthlyHours && pension) {
      notes.push('월 소정근로 60시간 미만이지만 월 소득이 220만원 이상이라 국민연금 가입 대상입니다.');
    }
    if (monthlyHours < LIMITS.healthMonthlyHours) {
      notes.push('월 소정근로 60시간 미만이라 건강보험 직장가입에서는 빠집니다(지역가입·피부양자로 정리될 수 있음).');
    }
    if (monthlyHours < LIMITS.employmentMonthlyHours && employment) {
      notes.push('월 60시간 미만이지만 3개월 이상 계속 근로라 고용보험은 적용됩니다.');
    }

    return {
      monthlyHours: Math.round(monthlyHours * 10) / 10,
      monthlyGross: monthlyGross,
      contractMonths: contractMonths,
      age: age,
      pension: !!pension,
      health: !!health,
      employment: !!employment,
      industrial: true, // 산재보험은 근로시간과 관계없이 적용
      notes: notes
    };
  }

  /* --------------------------------------------------- 알바 월 실수령 */

  /**
   * 근로자(4대보험) 방식 월 실수령
   * @param {object} o monthlyGross, weeklyHours, contractMonths, age,
   *                   dependents, children, insurance(가입 대상 판정 결과)
   */
  function netPayEmployee(o) {
    o = o || {};
    var gross = Math.max(0, num(o.monthlyGross));
    var annualGross = gross * 12;
    var elig = o.eligibility || insuranceEligibility({
      weeklyHours: o.weeklyHours, monthlyGross: gross,
      contractMonths: o.contractMonths, age: o.age
    });

    var pensionBase = 0;
    var pension = 0;
    if (elig.pension && gross > 0) {
      pensionBase = clamp(Math.floor(gross / 1000) * 1000,
        LIMITS.pensionMinBase, LIMITS.pensionMaxBase);
      pension = int(pensionBase * RATES.pensionEmployee);
    }
    var health = elig.health && gross > 0 ? clamp(int(gross * RATES.healthEmployee / 10) * 10, 10080, 4715790) : 0;
    var ltci = elig.health ? int(health * RATES.ltciOfHealth / 10) * 10 : 0;
    var employment = elig.employment ? int(gross * RATES.employmentEmployee) : 0;

    var tax = incomeTax({
      annualGross: annualGross,
      pensionAnnual: pension * 12,
      healthAnnual: (health + ltci) * 12,
      employmentAnnual: employment * 12,
      dependents: o.dependents,
      children: o.children
    });

    var monthlyIncomeTax = int(tax.determined / 12);
    if (monthlyIncomeTax < LIMITS.smallWithholding) monthlyIncomeTax = 0;
    var monthlyLocalTax = int(monthlyIncomeTax * RATES.localIncomeTax);
    var premiums = pension + health + ltci + employment;
    var deduction = premiums + monthlyIncomeTax + monthlyLocalTax;

    return {
      method: 'employee',
      monthlyGross: gross,
      annualGross: annualGross,
      eligibility: elig,
      pensionBase: pensionBase,
      pension: pension,
      health: health,
      ltci: ltci,
      employment: employment,
      premiums: premiums,
      incomeTax: monthlyIncomeTax,
      localTax: monthlyLocalTax,
      tax: monthlyIncomeTax + monthlyLocalTax,
      deduction: deduction,
      net: gross - deduction,
      annualNet: (gross - deduction) * 12,
      deductionRate: gross > 0 ? deduction / gross : 0,
      taxDetail: tax
    };
  }

  /** 일용근로자 방식: 1일 15만원 공제 후 6%, 지방소득세 10% */
  function dailyWorker(o) {
    o = o || {};
    var dailyWage = Math.max(0, num(o.dailyWage));
    var days = clamp(int(o.workDays), 0, 31);
    var withholdEmployment = o.employmentInsurance !== false;

    var taxable = Math.max(0, dailyWage - LIMITS.dailyTaxFree);
    var incomeTax = int(taxable * RATES.dailyIncomeTax);
    if (incomeTax < LIMITS.smallWithholding) incomeTax = 0;
    var localTax = int(incomeTax * RATES.localIncomeTax);
    var employment = withholdEmployment ? int(dailyWage * RATES.employmentEmployee) : 0;

    var gross = dailyWage * days;
    var deduction = (incomeTax + localTax + employment) * days;

    return {
      method: 'daily',
      dailyWage: dailyWage,
      workDays: days,
      taxablePerDay: taxable,
      incomeTaxPerDay: incomeTax,
      localTaxPerDay: localTax,
      employmentPerDay: employment,
      deductionPerDay: incomeTax + localTax + employment,
      monthlyGross: gross,
      deduction: deduction,
      net: gross - deduction,
      annualNet: (gross - deduction) * 12,
      deductionRate: gross > 0 ? deduction / gross : 0,
      effectiveRate: gross > 0 ? deduction / gross : 0
    };
  }

  /** 3.3% 사업소득 원천징수 방식 */
  // Preserve the 2026 API. The UI uses freelancePayment for ordinary personal services.
  function freelancePayment(o) {
    o = o || {};
    if (Number(o.year) === 2026) return freelance33(o);
    var gross = int(Math.max(0, num(o.monthlyGross)));
    var incomeTax = Math.floor(gross * 2 / 1000) * 10;
    var localTax = Math.floor(incomeTax / 100) * 10;
    var deduction = incomeTax + localTax;
    return { method: "freelance", monthlyGross: gross, incomeTax: incomeTax, localTax: localTax,
      deduction: deduction, net: gross - deduction, annualNet: (gross - deduction) * 12,
      deductionRate: gross ? deduction / gross : 0 };
  }

  function freelance33(o) {
    o = o || {};
    var gross = Math.max(0, num(o.monthlyGross));
    var incomeTax = int(gross * RATES.freelanceIncomeTax);
    var localTax = int(gross * RATES.freelanceLocalTax);
    var deduction = incomeTax + localTax;

    return {
      method: 'freelance',
      monthlyGross: gross,
      incomeTax: incomeTax,
      localTax: localTax,
      deduction: deduction,
      net: gross - deduction,
      annualNet: (gross - deduction) * 12,
      deductionRate: gross > 0 ? deduction / gross : 0
    };
  }

  /* ------------------------------------------- 연장·야간·휴일 가산수당 */

  /**
   * 가산수당 계산 (근로기준법 제56조 — 상시 5인 이상 사업장에 적용)
   * 연장 1.5배, 야간(22~06시) 0.5배 가산, 휴일 8시간 이내 1.5배·초과 2배
   * @param {object} o hourlyWage, overtimeHours, nightHours,
   *                   holidayHours(휴일 8시간 이내), holidayOverHours(휴일 8시간 초과),
   *                   fiveOrMore
   */
  function premiumPay(o) {
    o = o || {};
    var hourly = Math.max(0, num(o.hourlyWage));
    var overtime = Math.max(0, num(o.overtimeHours));
    var night = Math.max(0, num(o.nightHours));
    var holiday = Math.max(0, num(o.holidayHours));
    var holidayOver = Math.max(0, num(o.holidayOverHours));
    var five = o.fiveOrMore !== false;

    var overtimeRate = five ? 1.5 : 1.0;
    var nightRate = five ? 0.5 : 0;     // 야간 가산분만 (기본 임금은 근무표에 포함)
    var holidayRate = five ? 1.5 : 1.0;
    var holidayOverRate = five ? 2.0 : 1.0;

    var overtimePay = int(hourly * overtimeRate * overtime);
    var nightPay = int(hourly * nightRate * night);
    var holidayPay = int(hourly * holidayRate * holiday);
    var holidayOverPay = int(hourly * holidayOverRate * holidayOver);
    var total = overtimePay + nightPay + holidayPay + holidayOverPay;
    var hours = overtime + night + holiday + holidayOver;

    return {
      fiveOrMore: five,
      hourlyWage: hourly,
      overtimeHours: overtime,
      nightHours: night,
      holidayHours: holiday,
      holidayOverHours: holidayOver,
      overtimeRate: overtimeRate,
      nightRate: nightRate,
      holidayRate: holidayRate,
      holidayOverRate: holidayOverRate,
      overtimePay: overtimePay,
      nightPay: nightPay,
      holidayPay: holidayPay,
      holidayOverPay: holidayOverPay,
      total: total,
      totalHours: hours,
      averageExtraPerHour: hours > 0 ? total / hours : 0,
      basePayForHours: int(hourly * hours)
    };
  }

  /* --------------------------------------------------------- 표 만들기 */

  /** 주 소정근로시간별 주휴시간·주휴수당 표 */
  function holidayTable(hourlyWage, refWeeklyHours) {
    var ref = num(refWeeklyHours) > 0 ? num(refWeeklyHours) : 40;
    var rows = [10, 15, 20, 25, 30, 35, 40].map(function (h) {
      var hours = holidayHoursOf(h, ref);
      return {
        weeklyHours: h,
        holidayHours: hours,
        weeklyPay: int(hours * num(hourlyWage)),
        monthlyPay: int(hours * num(hourlyWage) * MONTH_WEEKS),
        eligible: hours > 0
      };
    });
    return rows;
  }

  return {
    MIN_WAGE: MIN_WAGE,
    RATES: RATES,
    LIMITS: LIMITS,
    MONTH_WEEKS: MONTH_WEEKS,
    num: num,
    int: int,
    minimumWage: minimumWage,
    holidayHoursOf: holidayHoursOf,
    weeklyHoliday: weeklyHoliday,
    minWageCheck: minWageCheck,
    insuranceEligibility: insuranceEligibility,
    incomeTax: incomeTax,
    netPayEmployee: netPayEmployee,
    dailyWorker: dailyWorker,
    freelance33: freelance33,
    freelancePayment: freelancePayment,
    premiumPay: premiumPay,
    holidayTable: holidayTable
  };
}));
