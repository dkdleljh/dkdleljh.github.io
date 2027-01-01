/*!
 * 퇴직금 · 연차수당 계산기 — 계산 엔진
 * 순수 함수만 담는다. DOM에 의존하지 않으므로 그대로 테스트할 수 있다.
 *
 * 기준 (2026년 12월 확인)
 *  - 근로기준법 제2조·시행령 제2조 — 평균임금
 *      · 산정 사유 발생일 이전 3개월 임금총액 ÷ 그 기간의 총일수
 *      · 임금총액에는 상여금은 1년간 지급액의 3/12, 연차휴가수당은 1년간
 *        지급액의 3/12을 더한다
 *      · 산정한 평균임금이 통상임금보다 적으면 통상임금을 평균임금으로 본다(제2조 제2항)
 *  - 근로자퇴직급여 보장법 제8조 — 계속근로 1년 이상, 4주 평균 주 15시간 이상
 *      · 퇴직금 = 1일 평균임금 × 30일 × (재직일수 ÷ 365)
 *  - 근로기준법 제60조 — 연차 유급휴가
 *      · 1년간 80% 이상 출근 15일, 3년 이상은 최초 1년 초과 매 2년마다 1일 가산(최대 25일)
 *      · 1년 미만 또는 80% 미만 출근자는 1개월 개근 시 1일(최대 11일)
 *      · 미사용 수당은 취업규칙에 정한 통상임금(없으면 통상임금)으로 계산
 *      · 1일 통상임금 = 월 통상임금 ÷ 월 소정근로시간 × 1일 소정근로시간
 *        (주 40시간제는 월 209시간, 1일 8시간)
 *      · 대법원 2021다227100·고용노동부 2021.12.16 행정해석 변경: 1년 계약자가
 *        365일만 근무하고 퇴직하면 15일은 발생하지 않고 최대 11일만 인정
 *  - 소득세법 제48조·제55조 — 퇴직소득세
 *      · 근속연수공제 → 환산급여((퇴직소득-공제)×12÷근속연수) → 환산급여공제
 *        → 기본세율 → 환산산출세액 ÷ 12 × 근속연수(연분연승)
 *      · 근속연수는 1년 미만 기간을 1년으로 보고, 1개월 미만은 1개월로 본다
 *      · 지방소득세는 산출세액의 10%(10원 미만 절사)
 *  - 2026년 적용 최저임금 시급 10,320원(월 209시간 2,156,880원)
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var RULES = {
    minServiceDays: 365,          // 계속근로 1년 이상
    minWeeklyHours: 15,           // 4주 평균 1주 15시간 이상
    averageMonths: 3,             // 평균임금 산정 3개월
    bonusShareNum: 3,             // 상여금 1년분의 3/12
    bonusShareDen: 12,
    leaveShareNum: 3,             // 연차수당 1년분의 3/12
    leaveShareDen: 12,
    severanceDays: 30,            // 1년 근속당 30일분
    baseAnnualLeave: 15,
    maxAnnualLeave: 25,
    firstYearMonthlyMax: 11,
    minHourlyWage2026: 10320,
    minHourlyWage2027: 10700,
    hoursPerWeekFull: 40,
    monthlyHoursFull: 209,
    dailyHoursFull: 8
  };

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

  function roundWon(v) { return Math.round(num(v)); }

  function floor10(v) { return Math.floor(num(v) / 10) * 10; }

  var DAY = 86400000;

  function parseDate(v) {
    if (v instanceof Date && !isNaN(v.getTime())) {
      return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()));
    }
    var s = String(v || '').replace(/[^0-9]/g, '');
    if (s.length !== 8) return null;
    var y = Number(s.slice(0, 4));
    var m = Number(s.slice(4, 6));
    var d = Number(s.slice(6, 8));
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }

  function fmtDate(dt) {
    if (!dt) return '';
    var m = dt.getUTCMonth() + 1;
    var d = dt.getUTCDate();
    return dt.getUTCFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
  }

  function addMonths(dt, n) {
    if (!dt) return null;
    var y = dt.getUTCFullYear();
    var m = dt.getUTCMonth() + n;
    var d = dt.getUTCDate();
    var target = new Date(Date.UTC(y, m, 1));
    var lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    return new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, lastDay)));
  }

  function addDays(dt, n) {
    if (!dt) return null;
    return new Date(dt.getTime() + n * DAY);
  }

  function diffDays(a, b) {
    var x = parseDate(a);
    var y = parseDate(b);
    if (!x || !y) return 0;
    return Math.round((y.getTime() - x.getTime()) / DAY);
  }

  /* 재직일수: 입사일과 퇴사일을 모두 포함해 센다. 1월 1일 입사·12월 31일 퇴사 = 365일. */
  function serviceDays(start, end) {
    var a = parseDate(start);
    var b = parseDate(end);
    if (!a || !b || b < a) return 0;
    return diffDays(a, b) + 1;
  }

  /* 완료한 개월 수와 남은 일수. 1개월 미만 일수는 없는 것으로 보고, 필요하면 호출부에서 올린다. */
  function serviceMonths(start, end) {
    var a = parseDate(start);
    var b = parseDate(end);
    if (!a || !b || b < a) return { months: 0, leftoverDays: 0 };
    var months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 +
      (b.getUTCMonth() - a.getUTCMonth());
    var anchor = addMonths(a, months);
    if (anchor > b) {
      months -= 1;
      anchor = addMonths(a, months);
    }
    if (months < 0) { months = 0; anchor = a; }
    return { months: months, leftoverDays: Math.max(0, diffDays(anchor, b)) };
  }

  function serviceLength(startDate, endDate) {
    var start = parseDate(startDate);
    var end = parseDate(endDate);
    var days = serviceDays(start, end);
    var cal = serviceMonths(start, end);
    var years = days / 365;
    var yearsByDays = Math.floor(days / 365);
    var label = '';
    if (days > 0) {
      var y = Math.floor(cal.months / 12);
      var m = cal.months % 12;
      if (y > 0) {
        label = y + '년' + (m ? ' ' + m + '개월' : '') + (cal.leftoverDays ? ' ' + cal.leftoverDays + '일' : '');
      } else if (m > 0) {
        label = m + '개월' + (cal.leftoverDays ? ' ' + cal.leftoverDays + '일' : '');
      } else {
        label = days + '일';
      }
    }
    return {
      days: days,
      years: years,
      yearsByDays: yearsByDays,
      fullMonths: cal.months,
      months: cal.months,
      leftoverDays: cal.leftoverDays,
      label: label,
      valid: days > 0,
      eligible: days >= RULES.minServiceDays
    };
  }

  /* 평균임금 산정 기간: 퇴직일 전 3개월(퇴직일 포함). 12월 31일 퇴직이면 10월 1일~12월 31일. */
  function averagePeriod(endDate) {
    var end = parseDate(endDate);
    if (!end) return { start: null, end: null, days: 0 };
    var start = addDays(addMonths(end, -RULES.averageMonths), 1);
    return { start: start, end: end, days: serviceDays(start, end) };
  }

  /* 월 소정근로시간: 주 40시간제는 209시간(주휴 8시간 포함). 그 미만은 비례. */
  function monthlyHours(weeklyHours) {
    var w = num(weeklyHours);
    if (w <= 0) return RULES.monthlyHoursFull;
    if (w >= RULES.hoursPerWeekFull) return RULES.monthlyHoursFull;
    var weeklyPaid = w + Math.min(RULES.dailyHoursFull, w / 5);
    return Math.round(weeklyPaid * 365 / 12 / 7);
  }

  function dailyHours(weeklyHours) {
    var w = num(weeklyHours);
    if (w <= 0) return RULES.dailyHoursFull;
    return Math.min(RULES.dailyHoursFull, w / 5);
  }

  function dailyOrdinaryWage(monthlyOrdinaryWage, weeklyHours) {
    var m = num(monthlyOrdinaryWage);
    var h = monthlyHours(weeklyHours);
    if (m <= 0 || h <= 0) return 0;
    return m / h * dailyHours(weeklyHours);
  }

  /* -------------------------------------------------------------- 세금 */

  function bracketTax(taxBase) {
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

  /* 근속연수공제: 5년 이하 100만×연수, 5~10년 500만+200만×(연수-5),
     10~20년 1,500만+250만×(연수-10), 20년 초과 4,000만+300만×(연수-20) */
  function serviceYearDeduction(years) {
    var y = Math.max(0, num(years));
    if (y <= 5) return y * 1000000;
    if (y <= 10) return 5000000 + (y - 5) * 2000000;
    if (y <= 20) return 15000000 + (y - 10) * 2500000;
    return 40000000 + (y - 20) * 3000000;
  }

  /* 환산급여공제: 800만 이하 100%, 7,000만 이하 800만+60%, 1억 이하 4,520만+55%,
     3억 이하 6,170만+45%, 3억 초과 1억 5,170만+35% */
  function convertedSalaryDeduction(converted) {
    var c = Math.max(0, num(converted));
    if (c <= 8000000) return c;
    if (c <= 70000000) return 8000000 + (c - 8000000) * 0.6;
    if (c <= 100000000) return 45200000 + (c - 70000000) * 0.55;
    if (c <= 300000000) return 61700000 + (c - 100000000) * 0.45;
    return 151700000 + (c - 300000000) * 0.35;
  }

  /* 근속연수(세법): 총근속월수÷12, 1개월 미만은 1개월, 1년 미만은 1년 */
  function taxServiceYears(startDate, endDate) {
    var start = parseDate(startDate);
    var end = parseDate(endDate);
    var cal = serviceMonths(start, end);
    var months = cal.months + (cal.leftoverDays > 0 ? 1 : 0);
    if (months <= 0) return 1;
    return Math.max(1, Math.ceil(months / 12));
  }

  function severanceTax(amount, years) {
    var pay = Math.max(0, roundWon(amount));
    var y = Math.max(1, num(years) || 1);
    var yearDed = serviceYearDeduction(y);
    var afterYear = Math.max(0, pay - yearDed);
    var converted = Math.floor(afterYear * 12 / y);
    var convertedDed = Math.floor(convertedSalaryDeduction(converted));
    var taxBase = Math.max(0, Math.floor(converted - convertedDed));
    var convertedTax = bracketTax(taxBase);
    var tax = roundWon(convertedTax / 12 * y);
    var localTax = floor10(tax * 0.1);
    return {
      amount: pay,
      years: y,
      serviceYearDeduction: yearDed,
      afterYearDeduction: afterYear,
      convertedSalary: converted,
      convertedDeduction: convertedDed,
      taxBase: taxBase,
      bracket: bracketOf(taxBase),
      convertedTax: roundWon(convertedTax),
      incomeTax: tax,
      localTax: localTax,
      totalTax: tax + localTax,
      net: pay - tax - localTax,
      effectiveRate: pay > 0 ? (tax + localTax) / pay : 0
    };
  }

  /* ------------------------------------------------------------ 퇴직금 */

  function severancePay(o) {
    o = o || {};
    var start = parseDate(o.startDate);
    var end = parseDate(o.endDate);
    var service = serviceLength(start, end);
    var period = averagePeriod(end);
    var weekly = num(o.weeklyHours) || RULES.hoursPerWeekFull;

    var wage3m = Math.max(0, num(o.wage3m));
    var annualBonus = Math.max(0, num(o.annualBonus));
    var annualLeavePay = Math.max(0, num(o.annualLeavePay));

    var bonusAdd = annualBonus * RULES.bonusShareNum / RULES.bonusShareDen;
    var leaveAdd = annualLeavePay * RULES.leaveShareNum / RULES.leaveShareDen;
    var wageTotal = wage3m + bonusAdd + leaveAdd;
    var dailyAvgRaw = period.days > 0 ? wageTotal / period.days : 0;
    var dailyOrdRaw = dailyOrdinaryWage(o.monthlyOrdinaryWage, weekly);
    var dailyAvg = roundWon(dailyAvgRaw);
    var dailyOrd = roundWon(dailyOrdRaw);
    var applied = Math.max(dailyAvg, dailyOrd);
    var usedOrdinary = dailyOrd > dailyAvg;

    var reasons = [];
    if (!service.valid) reasons.push('입사일이 퇴사일보다 늦습니다.');
    else if (!service.eligible) reasons.push('계속근로 1년 미만이라 법정 퇴직금은 발생하지 않습니다.');
    if (service.valid && weekly < RULES.minWeeklyHours) {
      reasons.push('4주 평균 1주 소정근로시간이 15시간 미만이면 퇴직금 대상이 아닙니다.');
    }

    var eligible = service.days >= RULES.minServiceDays && weekly >= RULES.minWeeklyHours;
    var pay = eligible ? roundWon(applied * RULES.severanceDays * service.days / 365) : 0;
    var taxYears = taxServiceYears(start, end);
    var tax = pay > 0 ? severanceTax(pay, taxYears) : {
      amount: 0, years: taxYears, serviceYearDeduction: serviceYearDeduction(taxYears),
      afterYearDeduction: 0, convertedSalary: 0, convertedDeduction: 0, taxBase: 0,
      bracket: bracketOf(0), convertedTax: 0, incomeTax: 0, localTax: 0, totalTax: 0,
      net: 0, effectiveRate: 0
    };

    return {
      service: service,
      period: period,
      weeklyHours: weekly,
      monthlyHours: monthlyHours(weekly),
      dailyHours: dailyHours(weekly),
      wage3m: wage3m,
      bonusAdd: roundWon(bonusAdd),
      leaveAdd: roundWon(leaveAdd),
      wageTotal: roundWon(wageTotal),
      totalDays: period.days,
      dailyAverage: dailyAvg,
      dailyOrdinary: dailyOrd,
      dailyApplied: applied,
      usedOrdinary: usedOrdinary,
      gap: applied - dailyAvg,
      eligible: eligible,
      reasons: reasons,
      pay: pay,
      monthlyEquivalent: roundWon(applied * RULES.severanceDays),
      taxYears: taxYears,
      tax: tax
    };
  }

  /* --------------------------------------------------------- 연차수당 */

  function annualLeaveGrants(totalMonths) {
    var m = Math.max(0, Math.floor(num(totalMonths)));
    var yearsCompleted = Math.floor(m / 12);
    var rows = [];
    var monthly = Math.min(RULES.firstYearMonthlyMax, m);
    if (yearsCompleted < 1) {
      rows.push({
        year: 0,
        days: monthly,
        label: '1년 미만 월차',
        basis: '1개월 개근 시 1일 (최대 11일)'
      });
      return { rows: rows, total: monthly, yearsCompleted: 0, firstYearMonthly: monthly };
    }
    rows.push({
      year: 0,
      days: RULES.firstYearMonthlyMax,
      label: '1년 미만 월차',
      basis: '1개월 개근 시 1일 (최대 11일)'
    });
    var total = RULES.firstYearMonthlyMax;
    for (var y = 1; y <= yearsCompleted; y++) {
      var days = annualLeaveForYear(y);
      total += days;
      rows.push({
        year: y,
        days: days,
        label: y + '년차 연차',
        basis: y >= 3 ? '기본 15일 + 2년마다 1일 가산' : '1년간 80% 이상 출근 15일'
      });
    }
    return { rows: rows, total: total, yearsCompleted: yearsCompleted, firstYearMonthly: RULES.firstYearMonthlyMax };
  }

  function annualLeaveForYear(year) {
    var y = Math.max(1, Math.floor(num(year)));
    var extra = y >= 3 ? Math.floor((y - 1) / 2) : 0;
    return Math.min(RULES.maxAnnualLeave, RULES.baseAnnualLeave + extra);
  }

  function annualLeavePlan(o) {
    o = o || {};
    var start = parseDate(o.startDate);
    var end = parseDate(o.endDate);
    var service = serviceLength(start, end);
    var weekly = num(o.weeklyHours) || RULES.hoursPerWeekFull;
    var cal = serviceMonths(start, end);
    var grants = annualLeaveGrants(cal.months);
    var manual = o.manualDays === null || o.manualDays === undefined || String(o.manualDays) === '';
    var total = manual ? grants.total : Math.max(0, num(o.manualDays));
    var used = Math.max(0, num(o.usedDays));
    var remaining = Math.max(0, total - used);
    var dailyOrd = roundWon(dailyOrdinaryWage(o.monthlyOrdinaryWage, weekly));
    var fiveOrMore = o.fiveOrMore !== false;
    var eligible = service.days > 0 && weekly >= RULES.minWeeklyHours && fiveOrMore;
    var pay = eligible ? roundWon(remaining * dailyOrd) : 0;

    var reasons = [];
    if (!service.valid) reasons.push('입사일이 기준일보다 늦습니다.');
    if (weekly < RULES.minWeeklyHours) reasons.push('1주 소정근로시간이 15시간 미만이면 연차휴가가 적용되지 않습니다.');
    if (!fiveOrMore) reasons.push('상시 근로자 5인 미만 사업장에는 근로기준법 제60조 연차휴가가 적용되지 않습니다.');

    var current = grants.yearsCompleted >= 1
      ? annualLeaveForYear(grants.yearsCompleted)
      : grants.firstYearMonthly;

    return {
      service: service,
      months: cal.months,
      leftoverDays: cal.leftoverDays,
      grants: grants,
      totalDays: total,
      autoDays: grants.total,
      isAuto: manual,
      usedDays: used,
      remainingDays: remaining,
      currentYearDays: current,
      dailyOrdinary: dailyOrd,
      wageYear: end ? end.getUTCFullYear() : null,
      minDailyWage: end && (end.getUTCFullYear() === 2026 || end.getUTCFullYear() === 2027)
        ? roundWon(RULES["minHourlyWage" + end.getUTCFullYear()] * dailyHours(weekly)) : null,
      weeklyHours: weekly,
      monthlyHours: monthlyHours(weekly),
      fiveOrMore: fiveOrMore,
      eligible: eligible,
      reasons: reasons,
      pay: pay,
      hourlyOrdinary: monthlyHours(weekly) > 0 ? roundWon(num(o.monthlyOrdinaryWage) / monthlyHours(weekly)) : 0
    };
  }

  /* ------------------------------------------------------ 이직 전후 비교 */

  function compareOffer(o) {
    o = o || {};
    var curPkg = Math.max(0, num(o.currentSalary)) + Math.max(0, num(o.currentBonus));
    var newPkg = Math.max(0, num(o.newSalary)) + Math.max(0, num(o.newBonus));
    var accrual = 1 / 12;                        // 퇴직금 적립은 연 임금총액의 1/12(30일분)로 본다
    var curTotal = curPkg * (1 + accrual);
    var newTotal = newPkg * (1 + accrual);
    var diff = newTotal - curTotal;
    var curMonthly = curPkg / 12;
    var newMonthly = newPkg / 12;
    var curHourly = curMonthly / RULES.monthlyHoursFull;
    var newHourly = newMonthly / RULES.monthlyHoursFull;

    var payout = Math.max(0, num(o.severancePayout)) + Math.max(0, num(o.leavePayout));
    var breakEvenPkg = curTotal / (1 + accrual);
    var breakEvenSalary = Math.max(0, breakEvenPkg - Math.max(0, num(o.newBonus)));
    var raiseNeeded = Math.max(0, num(o.newSalary)) > 0
      ? (breakEvenSalary - Math.max(0, num(o.newSalary))) / Math.max(0, num(o.newSalary))
      : 0;
    var paybackMonths = diff < -1 && payout > 0 ? Math.ceil(payout / (-diff / 12)) : null;

    return {
      currentPackage: roundWon(curPkg),
      newPackage: roundWon(newPkg),
      currentTotal: roundWon(curTotal),
      newTotal: roundWon(newTotal),
      currentAccrual: roundWon(curPkg * accrual),
      newAccrual: roundWon(newPkg * accrual),
      annualDiff: roundWon(diff),
      monthlyDiff: roundWon(diff / 12),
      currentMonthly: roundWon(curMonthly),
      newMonthly: roundWon(newMonthly),
      currentHourly: roundWon(curHourly),
      newHourly: roundWon(newHourly),
      currentDaily: roundWon(curHourly * RULES.dailyHoursFull),
      newDaily: roundWon(newHourly * RULES.dailyHoursFull),
      payout: roundWon(payout),
      breakEvenSalary: roundWon(breakEvenSalary),
      raiseNeeded: raiseNeeded,
      paybackMonths: paybackMonths,
      newSalary: Math.max(0, num(o.newSalary)),
      currentSalary: Math.max(0, num(o.currentSalary))
    };
  }

  /* -------------------------------------------------------------- 내보내기 */

  var api = {
    RULES: RULES,
    TAX_BRACKETS: TAX_BRACKETS,
    num: num,
    clamp: clamp,
    roundWon: roundWon,
    floor10: floor10,
    parseDate: parseDate,
    fmtDate: fmtDate,
    addMonths: addMonths,
    addDays: addDays,
    diffDays: diffDays,
    serviceDays: serviceDays,
    serviceMonths: serviceMonths,
    serviceLength: serviceLength,
    averagePeriod: averagePeriod,
    monthlyHours: monthlyHours,
    dailyHours: dailyHours,
    dailyOrdinaryWage: dailyOrdinaryWage,
    bracketTax: bracketTax,
    bracketOf: bracketOf,
    serviceYearDeduction: serviceYearDeduction,
    convertedSalaryDeduction: convertedSalaryDeduction,
    taxServiceYears: taxServiceYears,
    severanceTax: severanceTax,
    severancePay: severancePay,
    annualLeaveForYear: annualLeaveForYear,
    annualLeaveGrants: annualLeaveGrants,
    annualLeavePlan: annualLeavePlan,
    compareOffer: compareOffer
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.SeveranceCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
