/*! OvertimePayCalc v2 | 2026-12-29 | 일반 성인 월급제 추정, 입력 단위는 원과 시간.
 * 한도와 가산수당을 별도로 계산한다. 예외제도와 불확실한 사실은 수치로 추정하지 않는다.
 * 근기법 §§2,18,50,53,55,56,60,61, 시행령 §6 별표1·2, 기간제법 §6,
 * 최저임금법 §6·시행령 §5·시행규칙 §2, 대법원 2020도15393, 2020다247190, 2025다219757.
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
    var v = Math.round(num(n) * 10000) / 10000;
    return String(v) + '시간';
  }

  /* ------------------------------------------------------- 주휴·기준시간 */

  function range(n, max) { return Number.isFinite(n) && n >= 0 && n <= max; }
  function cash(n) { return Number.isSafeInteger(n) && range(n, 1e12); }
  function fallback(n, v) { return n === undefined ? v : n; }
  function schedule(o) {
    const w = fallback(o.weeklyHours, 40);
    const kind = o.kind || (w === 40 ? 'regular' : 'unknown');
    const part = kind === 'part';
    const days = fallback(o.comparatorDays4, 20);
    const peer = fallback(o.comparatorWeekly, 40);
    const day = part ? w * 4 / days : fallback(o.dayHours, w === 40 ? 8 : null);
    const paid = w < 15 ? 0 : day; // 고정 주간 근무·개근·주휴 1일 가정
    const extra = fallback(o.extraPaidHours, 0);
    const valid = (part || kind === 'regular') && range(w,40) && w > 0 &&
      range(day,8) && day > 0 && day <= w && (part || (w/day<=7 && Math.abs(w/day-Math.round(w/day))<1e-7)) && range(extra, 128) &&
      (!part || (Number.isInteger(days) && days >= 4 && days <= 28 &&
      range(peer,40) && peer > w && peer*4 <= days*8));
    const minHours = w === 40 && paid === 8 ? 209 : (w+paid)*WEEK_AVG;
    const hoursRaw = (w+paid+extra)*WEEK_AVG;
    return {valid, part, w, day, paid, minHours, hoursRaw, peer,
      hours: extra === 0 ? minHours : hoursRaw};
  }

  // 기존 단일 인수 API는 비교대상 주 5일·개근 예시만 제공한다.
  function weeklyHolidayHours(w) { return w < 15 ? 0 : dailyHoursOf(w); }
  function dailyHoursOf(w) { return range(w,40) ? w/5 : NaN; }
  function standardHoursRaw(w) { return (w + weeklyHolidayHours(w))*WEEK_AVG; }
  function standardHours(w) { return w === 40 ? 209 : standardHoursRaw(w); }

  function minimum(o) {
    const s = schedule(o);
    const year = o.year;
    const amount = o.eligibleMonthly;
    if (o.standardSystem===false || !s.valid || ![2026,2027].includes(year) || !cash(amount) || o.minimumConfirmed !== true)
      return {status:'unknown',ok:null,ok2026:null,ok2027:null};
    const rate = MIN_WAGE[year].hourly;
    const threshold = s.minHours * rate;
    const ok = amount >= threshold - 1e-7; // 환산 오차만 흡수
    return {year,rate,amount,threshold,hours:s.minHours, hourly:amount/s.minHours,
      status:ok?'atOrAbove':'below',ok,ok2026:year===2026?ok:null,ok2027:year===2027?ok:null};
  }

  // 연속한 7일 전체만 입력한다. 휴일은 별도 열, 야간은 양쪽 실근로에 이미 포함.
  function minutes(v) {
    if (typeof v !== 'string') return NaN;
    const match = /^(\d{1,3})(?::([0-5]\d))?$/.exec(v);
    return match ? Number(match[1])*60 + Number(match[2] || 0) : NaN;
  }
  function parseWeeks(first, raw, part) {
    if (!raw || !raw.trim()) return [];
    const stamp = Date.parse(first+'T00:00:00Z');
    const good = /^\d{4}-\d{2}-\d{2}$/.test(first) && Number.isFinite(stamp) &&
      new Date(stamp).toISOString().slice(0,10) === first;
    const rows = raw.trimEnd().split(/\r?\n/);
    if (!good || rows.length>6) return [{complete:false}];
    return rows.map(function(row,i) {
      const fields = row.trim().split(/\s+/);
      return {start:new Date(stamp+604800000*i).toISOString().slice(0,10),
        complete:fields.length===(part?3:2), regular:minutes(fields[0]),
        holiday:minutes(fields[1]), extra:minutes(fields[2])};
    });
  }
  function weekCheck(o) {
    const s = schedule(o);
    const empty = status => ({status,rows:[],ok:null});
    if (o.fivePlus===false) return empty('outside');
    if (o.fivePlus!==true || o.standardSystem!==true || !s.valid) return empty('review');
    if (!Array.isArray(o.weeks) || !o.weeks.length) return empty('unknown');
    const rows = o.weeks.map(function (w) {
      const valid = x => Number.isInteger(x) && range(x,10080);
      if (!w || w.complete!==true || !valid(w.regular) || !valid(w.holiday) ||
          w.regular+w.holiday>10080) return {status:'unknown',start:w && w.start};
      const total = w.regular+w.holiday;
      const statutory = Math.max(0,total-2400);
      const extra = s.part ? w.extra : 0;
      const missing = s.part && (!valid(extra) || extra>total || extra+1e-7<total-s.w*60);
      const excess = Math.max(0,statutory-720,missing?0:extra-720);
      return {start:w.start,total,statutory,extra:s.part&&!missing?extra:null,excess,
        status:excess?'over':missing?'unknown':'within'};
    });
    const status = rows.some(r=>r.status==='over')?'over':
      rows.some(r=>r.status==='unknown')?'unknown':'within';
    return {rows,status,ok:status==='unknown'?null:status==='within'};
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

    const s = schedule(o);
    const weekly = s.w;
    var bonusMonthly = includeBonus ? (annualBonus + annualMinPerf) / 12 : 0;
    var mealApplied = includeMeal ? meal : 0;
    var monthly = base + fixed + mealApplied + bonusMonthly;
    var monthlyNoBonus = base + fixed + mealApplied;


    const {hoursRaw,hours,paid:holidayHours,day:dailyHours} = s;
    const monthlyRounded = Math.round(monthly);
    const monthlyNoBonusRounded = Math.round(monthlyNoBonus);
    const valid = s.valid && base>0 && monthly>0 && ['baseWage','fixedAllowance','mealAllowance','annualBonus','annualMinPerf']
      .every(k=>cash(fallback(o[k],0)));
    const hourlyRaw = valid ? monthly / hours : 0;
    const hourly = Math.round(hourlyRaw);
    const dailyNormal = Math.round(hourlyRaw*dailyHours);
    const hourlyNoBonusRaw = valid ? monthlyNoBonus / hours : 0;
    const hourlyNoBonus = Math.round(hourlyNoBonusRaw);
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

      minWage: minimum(o),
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


    const week = weekCheck(o);
    const fields = ['overtimeHours','overtimeNightHours','nightOnlyHours','holidayWithinHours','holidayOverHours','holidayNightHours'];
    const [otDay, otNight, nightOnly, holWithin, holOver, holNight] = fields.map(k=>fallback(o[k],0));
    const paidFixed = fallback(o.paidFixedAllowance,0);
    const fail = reason => ({valid:false,reason,normalWage:nw,week,weeklyLimitOk:week.ok,
      total:null,shortfall:null,covered:null,lines:[]});
    if (!nw.valid || !nw.baseWage) return fail('①탭의 임금·근무 형태·기준시간을 확인하세요.');
    if (o.standardSystem===false) return fail('특례·변형 근무의 수당은 별도 검토하세요.');
    if (!fields.every(k=>range(fallback(o[k],0),744)) || !cash(paidFixed) ||
        otDay+otNight+nightOnly+holWithin+holOver>744 ||
        holNight>holWithin+holOver || holOver>Math.floor(holWithin/8)*16)
      return fail('시간과 기지급액을 확인하세요. 휴일별 첫 8시간과 초과분을 나누고 야간은 그중 일부만 입력하세요.');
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

    const totalRaw = lines.reduce((sum,l)=>sum+hourlyRaw*l.hours*l.mult,0);
    const total = Math.round(totalRaw);
    // 항목별 약정이 확인된 때에 한해 연장 본체(야간 중 연장 포함)와 야간 가산을 분리.
    const gOT = fallback(o.guaranteedOT,0), gNight = fallback(o.guaranteedNight,0);
    const paid = o.paidByType;
    const alloc = paid && [paid.ot,paid.night,paid.holiday].every(cash) &&
       paid.ot+paid.night+paid.holiday===paidFixed;
    const comparable = typeof o.fivePlus==='boolean' && o.standardSystem===true && o.agreementConfirmed===true && alloc && range(gOT,744) &&
      range(gNight,744) && (fivePlus || (!gOT && !gNight)) &&
      !(o.kind==='part' && (holWithin+holOver)>0);
    const due = comparable ? {
      ot:hourlyRaw*R.overtime*Math.max(otDay+otNight,gOT),
      night:hourlyRaw*R.nightOnlyExtra*Math.max(otNight+nightOnly+holNight,gNight),
      holiday:hourlyRaw*(R.holidayWithin*holWithin+R.holidayOver*holOver)
    } : null;
    const shortfall = comparable ? Math.round(Object.keys(due).reduce((sum,k)=>
      sum+Math.max(0,due[k]-paid[k]),0)) : null;
    const diffReason = comparable ? '' : (o.kind==='part' && holWithin+holOver>0) ?
      '단시간 휴일·초과 중첩 검토' : '약정·보장시간과 기지급 항목 합계 확인';
    return {
      valid:true,week,weeklyLimitOk:week.ok,weeklyLimitHours:12,
      shortfall,covered:comparable?shortfall===0:null,paidFixed,due,diffReason,
      normalWage: nw,
      fivePlus: fivePlus,
      rates: R,
      lines: lines,
      otDay: otDay, otNight: otNight, nightOnly: nightOnly,
      holWithin: holWithin, holOver: holOver, holNight: holNight,
      totalHours: totalHours,
      total: total,
      annual: total * 12,

    };
  }

  function partGrant(days, weekly, peer) {
    if (!range(days,365) || !Number.isFinite(weekly) || !Number.isFinite(peer) || !(weekly>=15 && weekly<peer && peer<=40)) return null;
    return Math.ceil(days*weekly*8/peer-1e-10);
  }
  function annualLeavePay(o) {
    const s = schedule(o), nw = normalWage(o);
    function hold(reason) { return {valid:false,amount:null,reason}; }
    if (o.fivePlus===false || (s.valid && s.w<15))
      return hold('법정 연차 적용 제외 추정 · 별도 약정 확인');
    if (!s.valid || o.fivePlus!==true || o.standardSystem!==true)
      return hold('근무 형태와 법정 연차 적용 여부 확인');
    if (o.leaveStatus==='exempt') return hold('적법한 사용촉진으로 보상 면제된 분은 제외 · 약정 확인');
    if (o.leaveStatus!=='payable') return hold('발생·시효·소멸 또는 퇴직·사용촉진·지급 기준월 확인 필요');
    const days = o.unusedLeaveDays;
    const hours = s.part ? o.unusedLeaveHours : days*s.day;
    if (s.part ? !range(hours,8760) : !range(days,1095)) return hold('미사용 잔량 확인');
    let daily;
    if (o.leaveBasis==='average' && !s.part && cash(o.averageDaily) && o.averageDaily>0 && nw.valid)
      daily = Math.max(o.averageDaily,nw.hourlyRaw*s.day);
    else if (o.leaveBasis==='ordinary' && nw.valid) daily = nw.hourlyRaw*s.day;
    else return hold('①탭 임금·평균임금 확인 · 단시간 평균임금 약정은 별도 검토');
    return {valid:true,days:s.part?null:days,hours,dailyHours:s.day,oneDayPay:Math.round(daily),
      amount:Math.round(s.part?hours*nw.hourlyRaw:days*daily)};
  }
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
    { item: '정기상여금 (재직조건·근무일수 조건 포함)', include: true, note: '대법원 2024.12.19 전원합의체 — 고정성 폐기, 소정근로 대가·정기성·일률성 충족 시 포함' },
    { item: '최소보장 성과급', include: true, note: '근무실적과 무관하게 최소 지급하기로 정한 금액만' },
    { item: '실적 연동 성과급', include: false, note: '업무성과·평가 결과에 따라 달라지면 제외' },
    { item: '연장·야간·휴일수당, 주휴수당', include: false, note: '월급에 포함된 주휴분 유지, 별도 산출액 중복 가산 금지' },
    { item: '출장비·실비변상, 경조금', include: false, note: '실제 비용 보전이거나 일시·변동 지급' },
    { item: '퇴직금, 복리후생 성격의 일시금', include: false, note: '소정근로 대가가 아닌 금품' }
  ];

  var CHECKLIST = [
    { id: 'contract', text: '근로계약서·취업규칙·임금규정에서 상여금·수당의 지급 조건(재직조건·근무일수 조건)을 확인했다.' },
    { id: 'payslip', text: '최근 3개월 급여명세서의 고정수당 항목과 금액을 모아 두었다.' },
    { id: 'bonus', text: '정기상여금·최소보장 성과급이 통상임금에 들어가는지 따져 봤다.' },
    { id: 'recalc', text: '통상임금(시급)으로 연장·야간·휴일수당을 다시 계산해 급여명세서와 비교했다.' },
    { id: 'fixed', text: '포괄임금(고정 연장·야간·휴일수당)이면 실제 법정수당과 차액을 확인했다.' },
    { id: 'annual', text: '미사용 연차수당이 취업규칙상 기준에 따라 지급됐는지 확인했다.' },
    { id: 'limit', text: '주 연장근로가 12시간을 넘지 않는지, 실제 근로시간 기록을 남기고 있다.' },
    { id: 'claim', text: '미지급액이 있으면 임금채권 소멸시효(3년) 안에 노무사·고용노동부 상담(1350)을 받아 봤다.' }
  ];

  /* ------------------------------------------------------- API */

  var api = {

    minimum: minimum, weekCheck: weekCheck, parseWeeks: parseWeeks, partGrant: partGrant,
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
