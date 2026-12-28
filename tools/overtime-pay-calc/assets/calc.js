/*!
 * 통상임금 · 연장·야간·휴일수당 계산기 — 순수 계산 엔진 (DOM 없음, Node/quickjs 테스트 가능)
 *
 * 기준 (2026-12-29 확인, 공식 출처·판례만 사용):
 *  - 근로기준법 제50조(1주 40시간·1일 8시간), 제53조(1주 12시간 연장 한도), 제56조(연장·야간·휴일 가산)
 *      연장 1.5배 · 야간(22:00~06:00) 0.5배 추가 · 휴일 8시간 이내 1.5배 · 휴일 8시간 초과 2.0배
 *      상시 5인 이상 사업장에 적용(제11조, 시행령 제7조 별표 1) — 5인 미만은 가산 의무 없음
 *  - 통상임금: 근로기준법 시행령 제6조 — 정기적·일률적으로 소정근로의 대가로 지급하기로 정한 임금
 *      대법원 2024. 12. 19. 선고 2020다247190 전원합의체 판결: '고정성' 요건 폐기.
 *      재직조건·근무일수 조건(소정근로일 이내)이 붙어도 통상임금 해당, 정기상여금 포함,
 *      근무실적과 무관한 최소보장 성과급은 포함(순수 성과급은 제외). 2024. 12. 19. 이후 산정분부터 적용.
 *  - 월 통상임금 산정 기준시간 수 = (주 소정근로시간 + 유급 주휴시간) × 365 ÷ 7 ÷ 12
 *      주 40시간이면 208.57 → 실무·최저임금 월 환산 기준 209시간
 *  - 최저임금: 2026년 10,320원(월 2,156,880원) → 2027년 10,700원(월 2,236,300원, 209시간)
 *      고용노동부고시 제2026-60호 (2026. 8. 5.)
 *  - 포괄임금제: 약정한 고정 연장·야간·휴일수당이 실제 근로에 대한 법정수당에 미달하면
 *      미달분 지급 의무(대법원 2010. 5. 13. 선고 2008다6052 등). 보장시간 합의가 있으면
 *      보장시간 기준(대법원 2026. 4. 30. 선고 2025다219757).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.OvertimePayCalc = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var WEEK_AVG = 365 / 7 / 12; // 한 달 평균 주 수 = 4.3452…
  var DAYS_YEAR = 365;
  var DAILY_HOURS = 8;
  var WEEKLY_LEGAL = 40;
  var WEEKLY_OT_LIMIT = 12; // 근로기준법 제53조①

  var MIN_WAGE = {
    2026: { hourly: 10320, daily: 82560, monthly: 2156880, notice: '2026년 적용 최저임금' },
    2027: { hourly: 10700, daily: 85600, monthly: 2236300, notice: '고용노동부고시 제2026-60호 (2026. 8. 5.)' }
  };

  var RATES = {
    overtime: 1.5,        // 기본 100% + 가산 50%
    overtimeNight: 2.0,   // 연장 1.5 + 야간 0.5
    nightOnlyExtra: 0.5,  // 소정근로 내 야간: 가산분만
    holidayWithin: 1.5,   // 휴일 8시간 이내
    holidayOver: 2.0,     // 휴일 8시간 초과
    holidayNightExtra: 0.5,
    overtimeNightExtra: 0.5,
    holidayWithinExtra: 0.5,
    holidayOverExtra: 1.0
  };

  // 5인 미만 사업장: 제56조 미적용 → 가산 없이 실근로 1배만(기본급은 월급에 포함, 초과·휴일 근로분만 추가)
  var RATES_SMALL = {
    overtime: 1.0, overtimeNight: 1.0, nightOnlyExtra: 0,
    holidayWithin: 1.0, holidayOver: 1.0, holidayNightExtra: 0
  };

  /* ------------------------------------------------------- 작은 유틸 */

  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round(v) { return Math.round(num(v)); }
  function floor(v) { return Math.floor(num(v)); }

  function comma(intStr) {
    return String(intStr).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function formatWon(n) { return comma(Math.round(num(n))) + '원'; }
  function formatNumber(n) { return comma(Math.round(num(n))); }
  function formatPercent(v, digits) {
    var d = typeof digits === 'number' ? digits : 2;
    return (num(v) * 100).toFixed(d) + '%';
  }
  function formatHours(n) {
    var v = Math.round(num(n) * 10) / 10;
    return (v % 1 === 0 ? String(v) : v.toFixed(1)) + '시간';
  }

  /* ------------------------------------------------------- 주휴·기준시간 */

  // 1주 유급주휴시간: 주 15시간 이상이면 (주 소정근로 ÷ 40) × 8, 최대 8시간
  function weeklyHolidayHours(weeklyHours) {
    var w = clamp(num(weeklyHours), 0, WEEKLY_LEGAL);
    if (w < 15) return 0;
    return Math.min(8, (w / WEEKLY_LEGAL) * 8);
  }

  // 월 통상임금 산정 기준시간 수 (소수 그대로). 주 40시간 → 208.57…
  function standardHoursRaw(weeklyHours) {
    var w = clamp(num(weeklyHours), 1, WEEKLY_LEGAL);
    return (w + weeklyHolidayHours(w)) * WEEK_AVG;
  }

  // 실무·고시 기준으로 반올림한 정수 시간(주 40시간 → 209시간)
  function standardHours(weeklyHours) {
    return Math.round(standardHoursRaw(weeklyHours));
  }

  // 1일 소정근로시간(주 5일 근무 가정)
  function dailyHoursOf(weeklyHours) {
    var w = clamp(num(weeklyHours), 1, WEEKLY_LEGAL);
    return Math.min(DAILY_HOURS, w / 5);
  }

  /* ------------------------------------------------------- 통상임금 */

  /**
   * @param {object} o
   *   baseWage (월 기본급), fixedAllowance (매월 고정수당), mealAllowance (식대 등 매월 고정 보조금),
   *   annualBonus (연간 정기상여금 총액), annualMinPerf (연간 최소보장 성과급),
   *   includeBonus (정기상여·최소성과급 포함 여부, 기본 true), includeMeal (식대 포함 여부, 기본 true),
   *   weeklyHours (주 소정근로시간, 기본 40)
   */
  function normalWage(o) {
    o = o || {};
    var base = Math.max(0, num(o.baseWage));
    var fixed = Math.max(0, num(o.fixedAllowance));
    var meal = Math.max(0, num(o.mealAllowance));
    var annualBonus = Math.max(0, num(o.annualBonus));
    var annualMinPerf = Math.max(0, num(o.annualMinPerf));
    var includeBonus = o.includeBonus !== false;
    var includeMeal = o.includeMeal !== false;
    var weekly = clamp(num(o.weeklyHours) || WEEKLY_LEGAL, 1, WEEKLY_LEGAL);

    var bonusMonthly = includeBonus ? (annualBonus + annualMinPerf) / 12 : 0;
    var mealApplied = includeMeal ? meal : 0;
    var monthly = base + fixed + mealApplied + bonusMonthly;
    var monthlyNoBonus = base + fixed + mealApplied;

    var hoursRaw = standardHoursRaw(weekly);
    var hours = Math.round(hoursRaw);
    var holidayHours = weeklyHolidayHours(weekly);
    var dailyHours = dailyHoursOf(weekly);

    var monthlyRounded = Math.round(monthly);
    var monthlyNoBonusRounded = Math.round(monthlyNoBonus);
    var valid = monthlyRounded > 0;
    var hourlyRaw = valid && hours > 0 ? monthlyRounded / hours : 0;
    var hourly = Math.round(hourlyRaw);
    var dailyNormal = Math.round(hourlyRaw * dailyHours);

    var hourlyNoBonusRaw = monthlyNoBonusRounded > 0 && hours > 0 ? monthlyNoBonusRounded / hours : 0;
    var hourlyNoBonus = Math.round(hourlyNoBonusRaw);

    var mw2027 = MIN_WAGE[2027].hourly;
    var mw2026 = MIN_WAGE[2026].hourly;
    var diff2027 = hourly - mw2027;
    var diff2026 = hourly - mw2026;
    // 월 환산 비교는 주 40시간(209시간) 근무자에게만 의미가 있다
    var monthlyFullTime = weekly >= WEEKLY_LEGAL;
    var monthlyMinDiff = monthlyFullTime ? monthly - MIN_WAGE[2027].monthly : 0;

    // 1시간당 가산수당 기준액
    var perHour = [
      { key: 'overtime', label: '연장근로', mult: RATES.overtime, extra: 0.5, amount: Math.round(hourlyRaw * RATES.overtime) },
      { key: 'nightOnly', label: '야간근로 (소정근로 내)', mult: RATES.nightOnlyExtra, extra: 0.5, amount: Math.round(hourlyRaw * RATES.nightOnlyExtra) },
      { key: 'overtimeNight', label: '연장 + 야간', mult: RATES.overtimeNight, extra: 1.0, amount: Math.round(hourlyRaw * RATES.overtimeNight) },
      { key: 'holidayWithin', label: '휴일근로 8시간 이내', mult: RATES.holidayWithin, extra: 0.5, amount: Math.round(hourlyRaw * RATES.holidayWithin) },
      { key: 'holidayOver', label: '휴일근로 8시간 초과', mult: RATES.holidayOver, extra: 1.0, amount: Math.round(hourlyRaw * RATES.holidayOver) },
      { key: 'holidayNight', label: '휴일 + 야간 (가산분)', mult: RATES.holidayNightExtra, extra: 0.5, amount: Math.round(hourlyRaw * RATES.holidayNightExtra) }
    ];

    return {
      valid: valid,
      baseWage: base, fixedAllowance: fixed, mealAllowance: meal,
      mealApplied: mealApplied, annualBonus: annualBonus, annualMinPerf: annualMinPerf,
      bonusMonthly: bonusMonthly, includeBonus: includeBonus, includeMeal: includeMeal,
      weeklyHours: weekly, holidayHours: holidayHours, dailyHours: dailyHours,
      hoursRaw: hoursRaw, standardHours: hours,
      monthlyNormal: monthlyRounded,
      monthlyNormalNoBonus: monthlyNoBonusRounded,
      hourlyRaw: hourlyRaw, hourly: hourly, hourlyNoBonusRaw: hourlyNoBonusRaw, hourlyNoBonus: hourlyNoBonus,
      dailyNormal: dailyNormal,
      weeklyHolidayPay: Math.round(hourlyRaw * holidayHours),
      minWage: {
        hourly2027: mw2027, hourly2026: mw2026,
        diff2027: diff2027, diff2026: diff2026,
        rate2027: mw2027 ? diff2027 / mw2027 : 0,
        ok2026: diff2026 >= 0, ok2027: diff2027 >= 0,
        monthlyFullTime: monthlyFullTime,
        monthlyMinDiff: monthlyMinDiff,
        monthlyMin2027: MIN_WAGE[2027].monthly
      },
      bonusEffect: {
        hourlyDiff: hourly - hourlyNoBonus,
        dailyDiff: Math.round(hourlyRaw * dailyHours) - Math.round(hourlyNoBonusRaw * dailyHours),
        overtimeOneHourDiff: Math.round(hourlyRaw * RATES.overtime) - Math.round(hourlyNoBonusRaw * RATES.overtime),
        monthlyDiff: Math.round(monthly - monthlyNoBonus)
      },
      perHour: perHour
    };
  }

  /* ------------------------------------------------------- 연장·야간·휴일 정산 */

  /**
   * @param {object} o
   *   baseWage, fixedAllowance, mealAllowance, annualBonus, annualMinPerf, includeBonus, includeMeal, weeklyHours (normalWage와 동일)
   *   fivePlus (상시 5인 이상, 기본 true)
   *   overtimeHours (월 연장근로, 그중 야간 제외), overtimeNightHours (월 연장근로 중 22~06시),
   *   nightOnlyHours (연장·휴일 외 야간근로 = 소정근로 내), holidayWithinHours (월 휴일근로 8시간 이내),
   *   holidayOverHours (월 휴일근로 8시간 초과), holidayNightHours (위 휴일근로 중 야간 시간),
   *   paidFixedAllowance (급여명세서에 이미 포함된 고정 연장·야간·휴일수당, 월)
   */
  function settle(o) {
    o = o || {};
    var nw = normalWage(o);
    var fivePlus = o.fivePlus !== false;
    var R = fivePlus ? RATES : RATES_SMALL;

    var otDay = Math.max(0, num(o.overtimeHours));
    var otNight = Math.max(0, num(o.overtimeNightHours));
    var nightOnly = Math.max(0, num(o.nightOnlyHours));
    var holWithin = Math.max(0, num(o.holidayWithinHours));
    var holOver = Math.max(0, num(o.holidayOverHours));
    var holNight = Math.max(0, num(o.holidayNightHours));
    var paidFixed = Math.max(0, num(o.paidFixedAllowance));

    // 휴일 야간은 휴일근로 시간 안에 포함된 값이므로 휴일 시간을 넘지 않게 제한
    holNight = Math.min(holNight, holWithin + holOver);

    var hourlyRaw = nw.hourlyRaw;
    var lines = [
      { key: 'overtime', label: '연장근로', hours: otDay, mult: R.overtime, rate: R.overtime,
        amount: round(hourlyRaw * R.overtime * otDay) },
      { key: 'overtimeNight', label: '연장 + 야간 (22~06시)', hours: otNight, mult: R.overtimeNight, rate: R.overtimeNight,
        amount: round(hourlyRaw * R.overtimeNight * otNight) },
      { key: 'nightOnly', label: '야간근로 가산 (소정근로 내)', hours: nightOnly, mult: R.nightOnlyExtra, rate: R.nightOnlyExtra,
        amount: round(hourlyRaw * R.nightOnlyExtra * nightOnly) },
      { key: 'holidayWithin', label: '휴일근로 8시간 이내', hours: holWithin, mult: R.holidayWithin, rate: R.holidayWithin,
        amount: round(hourlyRaw * R.holidayWithin * holWithin) },
      { key: 'holidayOver', label: '휴일근로 8시간 초과', hours: holOver, mult: R.holidayOver, rate: R.holidayOver,
        amount: round(hourlyRaw * R.holidayOver * holOver) },
      { key: 'holidayNight', label: '휴일근로 + 야간 가산', hours: holNight, mult: R.holidayNightExtra, rate: R.holidayNightExtra,
        amount: round(hourlyRaw * R.holidayNightExtra * holNight) }
    ];

    var totalHours = otDay + otNight + nightOnly + holWithin + holOver;
    var total = 0;
    lines.forEach(function (l) { total += l.amount; });

    // 연장근로(휴일 제외)의 주 평균 시간 → 주 12시간 한도 점검
    var weeklyOvertime = (otDay + otNight) / WEEK_AVG;
    var weeklyOvertimeExcess = Math.max(0, weeklyOvertime - WEEKLY_OT_LIMIT);

    var shortfall = fivePlus ? Math.max(0, total - paidFixed) : Math.max(0, total - paidFixed);
    var overpaid = Math.max(0, paidFixed - total);

    return {
      normalWage: nw,
      fivePlus: fivePlus,
      rates: R,
      lines: lines,
      otDay: otDay, otNight: otNight, nightOnly: nightOnly,
      holWithin: holWithin, holOver: holOver, holNight: holNight,
      totalHours: totalHours,
      total: total,
      annual: total * 12,
      paidFixed: paidFixed,
      shortfall: shortfall,
      overpaid: overpaid,
      covered: total > 0 && paidFixed >= total,
      weeklyOvertime: weeklyOvertime,
      weeklyOvertimeExcess: weeklyOvertimeExcess,
      weeklyLimitOk: weeklyOvertime <= WEEKLY_OT_LIMIT + 1e-9,
      weeklyLimitHours: WEEKLY_OT_LIMIT
    };
  }

  /* ------------------------------------------------------- 연차수당 */

  function annualLeavePay(o) {
    o = o || {};
    var nw = normalWage(o);
    var days = clamp(num(o.unusedLeaveDays), 0, 60);
    var oneDay = Math.round(nw.hourlyRaw * nw.dailyHours);
    return {
      valid: nw.valid,
      days: days,
      dailyHours: nw.dailyHours,
      oneDayPay: oneDay,
      amount: Math.round(oneDay * days)
    };
  }

  /* ------------------------------------------------------- 최저임금 비교표 */

  function minWageTable() {
    return [
      { year: 2026, hourly: MIN_WAGE[2026].hourly, daily: MIN_WAGE[2026].daily, monthly: MIN_WAGE[2026].monthly,
        overtime: Math.round(MIN_WAGE[2026].hourly * RATES.overtime),
        overtimeNight: Math.round(MIN_WAGE[2026].hourly * RATES.overtimeNight),
        holidayOverNight: Math.round(MIN_WAGE[2026].hourly * (RATES.holidayOver + RATES.holidayNightExtra)) },
      { year: 2027, hourly: MIN_WAGE[2027].hourly, daily: MIN_WAGE[2027].daily, monthly: MIN_WAGE[2027].monthly,
        overtime: Math.round(MIN_WAGE[2027].hourly * RATES.overtime),
        overtimeNight: Math.round(MIN_WAGE[2027].hourly * RATES.overtimeNight),
        holidayOverNight: Math.round(MIN_WAGE[2027].hourly * (RATES.holidayOver + RATES.holidayNightExtra)) }
    ];
  }

  /* ------------------------------------------------------- 기준표 데이터 */

  var INCLUSION_TABLE = [
    { item: '월 기본급', include: true, note: '소정근로의 대가로 매달 정해진 금액' },
    { item: '직책·기술·근속·위험·교대 수당', include: true, note: '매월 정기·일률적으로 지급하면 포함' },
    { item: '식대·교통보조비 등 매월 고정 보조금', include: true, note: '고정 월정액이면 포함(사안별 판단 — 회사 규정 확인)' },
    { item: '정기상여금 (재직조건·근무일수 조건 포함)', include: true, note: '대법원 2024.12.19 전원합의체 — 고정성 폐기, 조건이 붙어도 포함' },
    { item: '최소보장 성과급', include: true, note: '근무실적과 무관하게 최소 지급하기로 정한 금액만' },
    { item: '실적 연동 성과급', include: false, note: '업무성과·평가 결과에 따라 달라지면 제외' },
    { item: '연장·야간·휴일수당, 주휴수당', include: false, note: '통상임금으로 계산되는 법정수당이지 통상임금이 아님' },
    { item: '출장비·실비변상, 경조금', include: false, note: '실제 비용 보전이거나 일시·변동 지급' },
    { item: '퇴직금, 복리후생 성격의 일시금', include: false, note: '소정근로 대가가 아닌 금품' }
  ];

  var CHECKLIST = [
    { id: 'contract', text: '근로계약서·취업규칙·임금규정에서 상여금·수당의 지급 조건(재직조건·근무일수 조건)을 확인했다.' },
    { id: 'payslip', text: '최근 3개월 급여명세서의 고정수당 항목과 금액을 모아 두었다.' },
    { id: 'bonus', text: '정기상여금·최소보장 성과급이 통상임금에 들어가는지 따져 봤다.' },
    { id: 'recalc', text: '통상임금(시급)으로 연장·야간·휴일수당을 다시 계산해 급여명세서와 비교했다.' },
    { id: 'fixed', text: '포괄임금(고정 연장·야간·휴일수당)이면 실제 법정수당과 차액을 확인했다.' },
    { id: 'annual', text: '미사용 연차수당이 1일 통상임금 기준으로 지급됐는지 확인했다.' },
    { id: 'limit', text: '주 연장근로가 12시간을 넘지 않는지, 실제 근로시간 기록을 남기고 있다.' },
    { id: 'claim', text: '미지급액이 있으면 임금채권 소멸시효(3년) 안에 노무사·고용노동부 상담(1350)을 받아 봤다.' }
  ];

  /* ------------------------------------------------------- API */

  var api = {
    WEEK_AVG: WEEK_AVG,
    DAILY_HOURS: DAILY_HOURS,
    WEEKLY_OT_LIMIT: WEEKLY_OT_LIMIT,
    MIN_WAGE: MIN_WAGE,
    RATES: RATES,
    RATES_SMALL: RATES_SMALL,
    INCLUSION_TABLE: INCLUSION_TABLE,
    CHECKLIST: CHECKLIST,
    weeklyHolidayHours: weeklyHolidayHours,
    standardHoursRaw: standardHoursRaw,
    standardHours: standardHours,
    dailyHoursOf: dailyHoursOf,
    normalWage: normalWage,
    settle: settle,
    annualLeavePay: annualLeavePay,
    minWageTable: minWageTable,
    formatWon: formatWon,
    formatNumber: formatNumber,
    formatPercent: formatPercent,
    formatHours: formatHours
  };

  return api;
});
