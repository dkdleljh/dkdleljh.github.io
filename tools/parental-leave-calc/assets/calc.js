/* =========================================================================
   육아휴직 급여 · 6+6 부모함께육아휴직 · 출산휴가 계산기 — 계산 엔진 (순수 함수)
   근거(2026년 12월 현행):
   - 고용보험법 시행령 [시행 2026. 9. 18.] 대통령령 제36588호
     · 제95조(육아휴직 급여): 1~3개월 통상임금 100% 상한 250만·하한 70만,
       4~6개월 100% 상한 200만, 7개월~ 80% 상한 160만 (사후지급금 폐지)
     · 제95조의3(출생 후 18개월 이내 자녀 특례, '부모함께육아휴직제'/'6+6'):
       부모 각각 첫 6개월 통상임금 100%, 월 상한 250·250·300·350·400·450만,
       한부모는 1~3개월 상한 300만
     · 제98조(감액): 사업주 금품 + 육아휴직 급여 > 월 통상임금이면 초과분 감액
     · 제101조·고용노동부고시 제2025-124호(2026.1.1.): 출산전후휴가 급여
       90일 660만·미숙아 100일 7,333,330·다태아 120일 880만(월 220만),
       배우자 출산휴가 20일 1,684,210원, 하한은 시간급 최저임금
     · 제104조의2(육아기 근로시간 단축 급여): 최초 10시간분 100% 상한 250만,
       나머지 80% 상한 160만, 하한 각 50만 (2026.1.1. 상한 인상)
   - 남녀고용평등과 일·가정 양립 지원에 관한 법률 [시행 2026. 11. 27.]
     · 제18조의2(배우자 출산전후휴가): 20일 유급, 출산예정일 50일 전~
       출산일부터 120일, 3회 분할
     · 제19조(육아휴직): 만 8세 이하·초2 이하, 1년 + 부모 각각 3개월 이상·
       한부모·중증 장애아동 부모는 6개월 추가(최대 1년 6개월)
     · 제19조의4: 육아휴직 3회 분할(최대 4구간)
   - 2026년 최저임금: 시간급 10,320원 · 월 환산 2,156,880원(209시간)
   ========================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ParentalLeaveCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY_MS = 86400000;
  var FLOOR = 700000;

  /* ------------------------------------------------------------- 기준값 */

  var BASIS = {
    year: 2026,
    minWageHourly: 10320,
    minWageMonthly: 2156880,
    standardMonthlyHours: 209,
    floor: FLOOR,
    maxMonths: 18,
    baseMonths: 12,
    // 고용보험법 시행령 제95조① 일반 육아휴직 급여
    generalTiers: [
      { from: 1, to: 3, rate: 1.0, cap: 2500000, floor: FLOOR, label: '1~3개월 · 통상임금 100%' },
      { from: 4, to: 6, rate: 1.0, cap: 2000000, floor: FLOOR, label: '4~6개월 · 통상임금 100%' },
      { from: 7, to: 18, rate: 0.8, cap: 1600000, floor: FLOOR, label: '7개월~ · 통상임금 80%' }
    ],
    // 같은 조 제95조의3③ 한부모 근로자
    singleParentTiers: [
      { from: 1, to: 3, rate: 1.0, cap: 3000000, floor: FLOOR, label: '1~3개월 · 한부모 100%' },
      { from: 4, to: 6, rate: 1.0, cap: 2000000, floor: FLOOR, label: '4~6개월 · 통상임금 100%' },
      { from: 7, to: 18, rate: 0.8, cap: 1600000, floor: FLOOR, label: '7개월~ · 통상임금 80%' }
    ],
    // 같은 조 제95조의3① 부모함께육아휴직제(6+6) 부모 각각 첫 6개월 상한
    togetherCaps: [2500000, 2500000, 3000000, 3500000, 4000000, 4500000],
    togetherMaxMonths: 6,
    togetherFloor: FLOOR,
    // 출산전후휴가 (근로기준법 제74조·고용보험법 제76조, 2026년 고시)
    birthLeave: {
      single: { id: 'single', name: '단태아', days: 90, paidDays: 60, afterBirthDays: 45, capTotal: 6600000 },
      premature: { id: 'premature', name: '미숙아', days: 100, paidDays: 60, afterBirthDays: 45, capTotal: 7333330 },
      twins: { id: 'twins', name: '다태아(쌍둥이 이상)', days: 120, paidDays: 75, afterBirthDays: 60, capTotal: 8800000 }
    },
    birthLeaveCapMonthly: 2200000,
    // 배우자 출산휴가 (남녀고용평등법 제18조의2·고용보험법 제75조, 2026년 고시)
    spouse: { days: 20, capTotal: 1684210, capDaily: 1684210 / 20 },
    // 육아기 근로시간 단축 급여 (시행령 제104조의2, 2026.1.1.)
    reduced: {
      firstHours: 10,
      cap100: 2500000,
      cap80: 1600000,
      floor: 500000,
      minAfter: 15,
      maxAfter: 35
    }
  };

  /* --------------------------------------------------------------- 숫자 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var s = String(v === null || v === undefined ? '' : v).replace(/[,\s원]/g, '');
    if (s === '') return 0;
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function clampInt(v, lo, hi) {
    var n = Math.round(num(v));
    if (!isFinite(n)) n = lo;
    return Math.max(lo, Math.min(hi, n));
  }

  /* --------------------------------------------------------------- 날짜 */

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function parseDate(str) {
    if (str instanceof Date) {
      if (isNaN(str.getTime())) return null;
      return new Date(str.getFullYear(), str.getMonth(), str.getDate(), 12);
    }
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(str || '').trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var dt = new Date(y, mo - 1, d, 12);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function formatYMD(date) {
    var d = parseDate(date);
    if (!d) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function todayString(now) { return formatYMD(now || new Date()); }

  function daysBetween(a, b) {
    var x = parseDate(a), y = parseDate(b);
    if (!x || !y) return 0;
    return Math.round((y.getTime() - x.getTime()) / DAY_MS);
  }

  function addDays(date, days) {
    var d = parseDate(date);
    if (!d) return null;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 12);
  }

  function addMonths(date, months) {
    var d = parseDate(date);
    if (!d) return null;
    var y = d.getFullYear(), m = d.getMonth() + months;
    var targetY = y + Math.floor(m / 12);
    var targetM = ((m % 12) + 12) % 12;
    var lastDay = new Date(targetY, targetM + 1, 0, 12).getDate();
    var day = Math.min(d.getDate(), lastDay);
    return new Date(targetY, targetM, day, 12);
  }

  /* ------------------------------------------- 육아휴직: 월별 급여 계산 */

  function tierFor(month, tiers) {
    for (var i = 0; i < tiers.length; i++) {
      if (month >= tiers[i].from && month <= tiers[i].to) return tiers[i];
    }
    return tiers[tiers.length - 1];
  }

  function monthPay(month, wage, tiers) {
    var t = tierFor(month, tiers);
    var raw = wage * t.rate;
    var pay = Math.round(clamp(raw, t.floor, t.cap));
    return { month: month, rate: t.rate, cap: t.cap, floor: t.floor, raw: Math.round(raw), pay: pay, label: t.label };
  }

  /**
   * 일반·한부모 육아휴직 급여 (고용보험법 시행령 제95조·제95조의3③)
   * input: { wage, months, type: 'general'|'single', extend: 'none'|'both'|'disabled', companyPay }
   */
  function parentalLeave(input) {
    input = input || {};
    var wage = num(input.wage);
    if (wage <= 0) return { valid: false, error: '월 통상임금을 입력하세요.' };

    var type = input.type === 'single' ? 'single' : 'general';
    var extend = input.extend === 'both' || input.extend === 'disabled' ? input.extend : 'none';
    var canExtend = type === 'single' || extend !== 'none';
    var maxAllowed = canExtend ? BASIS.maxMonths : BASIS.baseMonths;

    var requested = clampInt(input.months === undefined || input.months === '' ? 12 : input.months, 1, BASIS.maxMonths);
    var effective = Math.min(requested, maxAllowed);
    var clamped = requested > effective;
    var companyPay = Math.max(0, num(input.companyPay));

    var tiers = type === 'single' ? BASIS.singleParentTiers : BASIS.generalTiers;
    var rows = [];
    var sumBase = 0, sumPay = 0, deduction = 0;
    var band13 = 0, band46 = 0, band7 = 0;

    for (var m = 1; m <= effective; m++) {
      var r = monthPay(m, wage, tiers);
      // 제98조 감액: 사업주 금품 + 육아휴직 급여가 월 통상임금을 넘으면 초과분을 급여에서 뺀다.
      var excess = companyPay > 0 ? Math.max(0, companyPay + r.pay - wage) : 0;
      var deduct = Math.min(r.pay, Math.round(excess));
      var paid = r.pay - deduct;
      sumBase += r.pay;
      sumPay += paid;
      deduction += deduct;
      if (m <= 3) band13 += paid;
      else if (m <= 6) band46 += paid;
      else band7 += paid;
      rows.push({
        month: m, rate: r.rate, cap: r.cap, floor: r.floor, label: r.label,
        base: r.pay, deduction: deduct, pay: paid
      });
    }

    var firstMonth = rows[0];
    var lastMonth = rows[rows.length - 1];
    return {
      valid: true,
      type: type,
      typeName: type === 'single' ? '한부모' : '일반',
      extend: extend,
      canExtend: canExtend,
      requestedMonths: requested,
      months: effective,
      maxMonths: maxAllowed,
      clamped: clamped,
      wage: wage,
      companyPay: companyPay,
      rows: rows,
      total: sumPay,
      totalBeforeDeduction: sumBase,
      deduction: deduction,
      band13: band13,
      band46: band46,
      band7: band7,
      firstMonthPay: firstMonth ? firstMonth.pay : 0,
      lastMonthPay: lastMonth ? lastMonth.pay : 0,
      postPaymentAbolished: true
    };
  }

  function baselineGeneralTotal(months, wage) {
    var total = 0;
    for (var m = 1; m <= months; m++) total += monthPay(m, wage, BASIS.generalTiers).pay;
    return total;
  }

  /* --------------------------------------- 6+6 부모함께육아휴직제 계산 */

  function togetherParentRows(months, wage, specialMonths) {
    var rows = [];
    var total = 0;
    for (var m = 1; m <= months; m++) {
      var r;
      if (m <= specialMonths) {
        var cap = BASIS.togetherCaps[m - 1];
        var pay = Math.round(clamp(wage, BASIS.togetherFloor, cap));
        r = { month: m, special: true, rate: 1.0, cap: cap, floor: BASIS.togetherFloor,
              raw: Math.round(wage), pay: pay, label: '특례 ' + m + '개월차 · 통상임금 100%' };
      } else {
        var g = monthPay(m, wage, BASIS.generalTiers);
        r = { month: m, special: false, rate: g.rate, cap: g.cap, floor: g.floor,
              raw: g.raw, pay: g.pay, label: g.label };
      }
      total += r.pay;
      rows.push(r);
    }
    return { rows: rows, total: total };
  }

  /**
   * 6+6 부모함께육아휴직제 (고용보험법 시행령 제95조의3①)
   * input: { birth, momStart, momMonths, momWage, dadStart, dadMonths, dadWage, insured }
   */
  function togetherLeave(input) {
    input = input || {};
    var birth = parseDate(input.birth);
    var momStart = parseDate(input.momStart);
    var dadStart = parseDate(input.dadStart);
    if (!birth) return { valid: false, error: '자녀 출생일을 YYYY-MM-DD 형식으로 입력하세요.' };
    if (!momStart || !dadStart) return { valid: false, error: '부모 각각의 육아휴직 개시일을 입력하세요.' };

    var momWage = num(input.momWage);
    var dadWage = num(input.dadWage);
    var momMonths = clampInt(input.momMonths === undefined || input.momMonths === '' ? 6 : input.momMonths, 0, BASIS.maxMonths);
    var dadMonths = clampInt(input.dadMonths === undefined || input.dadMonths === '' ? 6 : input.dadMonths, 0, BASIS.maxMonths);
    if (momMonths <= 0 && dadMonths <= 0) return { valid: false, error: '부모 중 한 명 이상의 육아휴직 기간을 입력하세요.' };
    if (momMonths > 0 && momWage <= 0) return { valid: false, error: '엄마의 월 통상임금을 입력하세요.' };
    if (dadMonths > 0 && dadWage <= 0) return { valid: false, error: '아빠의 월 통상임금을 입력하세요.' };

    // 생후 18개월이 되는 날 = 출생일 + 18개월 - 1일 (그날까지 개시하면 특례 대상)
    var eighteenth = addMonths(birth, 18);
    var lastStart = addDays(eighteenth, -1);
    var insuredBoth = input.insured !== 'one';

    var momWithin = momStart <= lastStart;
    var dadWithin = dadStart <= lastStart;
    var bothUse = momMonths > 0 && dadMonths > 0;
    var eligible = insuredBoth && bothUse && momWithin && dadWithin;

    var specialMonths = eligible ? Math.min(BASIS.togetherMaxMonths, momMonths, dadMonths) : 0;

    var mom = momMonths > 0 ? togetherParentRows(momMonths, momWage, specialMonths) : { rows: [], total: 0 };
    var dad = dadMonths > 0 ? togetherParentRows(dadMonths, dadWage, specialMonths) : { rows: [], total: 0 };

    var maxRows = Math.max(momMonths, dadMonths);
    var combined = [];
    for (var m = 1; m <= maxRows; m++) {
      var mr = m <= momMonths ? mom.rows[m - 1] : null;
      var dr = m <= dadMonths ? dad.rows[m - 1] : null;
      combined.push({
        month: m,
        special: m <= specialMonths,
        mom: mr,
        dad: dr,
        momPay: mr ? mr.pay : null,
        dadPay: dr ? dr.pay : null,
        sum: (mr ? mr.pay : 0) + (dr ? dr.pay : 0)
      });
    }

    var baseline = (momMonths > 0 ? baselineGeneralTotal(momMonths, momWage) : 0) +
                   (dadMonths > 0 ? baselineGeneralTotal(dadMonths, dadWage) : 0);
    var familyTotal = mom.total + dad.total;

    // 공통 사용 기간 = 부모 각각 사용한 기간 중 짧은 쪽 (겹치지 않아도 적용)
    var commonMonths = Math.min(momMonths, dadMonths);

    var reasons = [];
    if (!insuredBoth) reasons.push('부모 중 한쪽만 고용보험 피보험자이면(공무원·사학연금 등) 특례가 적용되지 않습니다.');
    if (!bothUse) reasons.push('같은 자녀에 대해 부모 모두 육아휴직을 사용해야 특례가 적용됩니다.');
    if (!momWithin) reasons.push('엄마의 육아휴직 개시일(' + formatYMD(momStart) + ')이 생후 18개월 기준일(' + formatYMD(lastStart) + ')을 지났습니다.');
    if (!dadWithin) reasons.push('아빠의 육아휴직 개시일(' + formatYMD(dadStart) + ')이 생후 18개월 기준일(' + formatYMD(lastStart) + ')을 지났습니다.');

    return {
      valid: true,
      birth: formatYMD(birth),
      eighteenth: formatYMD(eighteenth),
      lastStart: formatYMD(lastStart),
      momStart: formatYMD(momStart),
      dadStart: formatYMD(dadStart),
      momMonths: momMonths,
      dadMonths: dadMonths,
      momWage: momWage,
      dadWage: dadWage,
      momWithin: momWithin,
      dadWithin: dadWithin,
      insuredBoth: insuredBoth,
      bothUse: bothUse,
      pregnantMom: momStart < birth,
      pregnantDad: dadStart < birth,
      eligible: eligible,
      specialMonths: specialMonths,
      commonMonths: commonMonths,
      momRows: mom.rows,
      dadRows: dad.rows,
      momTotal: mom.total,
      dadTotal: dad.total,
      familyTotal: familyTotal,
      baselineTotal: baseline,
      specialGain: familyTotal - baseline,
      combined: combined,
      maxRows: maxRows,
      reasons: reasons
    };
  }

  /* ------------------------------------------------ 출산전후휴가 급여 */

  /**
   * 출산전후휴가 급여 (근로기준법 제74조·고용보험법 제76조, 2026년 상한 고시)
   * input: { wage, birthType: 'single'|'premature'|'twins', company: 'small'|'large' }
   */
  function birthLeave(input) {
    input = input || {};
    var wage = num(input.wage);
    if (wage <= 0) return { valid: false, error: '월 통상임금을 입력하세요.' };
    var cfg = BASIS.birthLeave[input.birthType] || BASIS.birthLeave.single;
    var company = input.company === 'large' ? 'large' : 'small';

    // 하한: 시간급 통상임금이 최저임금(10,320원)보다 낮으면 최저임금으로 (209시간 기준 월 환산)
    var limited = wage < BASIS.minWageMonthly;
    var effectiveWage = limited ? BASIS.minWageMonthly : wage;
    var daily = effectiveWage / 30;
    // 고시 상한액(90일 660만·미숙아 100일 7,333,330·다태아 120일 880만)을 일수로 나눈 일 상한
    var capDaily = cfg.capTotal / cfg.days; // 73,333.33… / 73,333.3 / 73,333.33…
    var cappedDaily = Math.min(daily, capDaily);
    var paidDays = cfg.paidDays;
    var govDays = company === 'small' ? cfg.days : cfg.days - paidDays;

    var govPay = Math.round(cappedDaily * govDays);
    var employerPay = 0;
    if (company === 'small') {
      // 최초 60일(다태아 75일)은 통상임금 100% — 고용보험 지급분을 넘는 차액을 사업주가 부담
      employerPay = Math.round(Math.max(0, daily - cappedDaily) * paidDays);
    } else {
      // 대규모 기업: 최초 60일(다태아 75일) 전액 사업주 부담, 마지막 30일(미숙아 40·다태아 45일)만 고용보험
      employerPay = Math.round(daily * paidDays);
    }
    var total = govPay + employerPay;

    return {
      valid: true,
      birthType: cfg.id,
      birthTypeName: cfg.name,
      company: company,
      companyName: company === 'small' ? '우선지원대상기업' : '대규모기업(우선지원 외)',
      wage: wage,
      effectiveWage: effectiveWage,
      lowerBoundApplied: limited,
      days: cfg.days,
      paidDays: paidDays,
      afterBirthDays: cfg.afterBirthDays,
      govDays: govDays,
      capTotal: cfg.capTotal,
      capMonthly: BASIS.birthLeaveCapMonthly,
      dailyWage: daily,
      capDaily: capDaily,
      govPay: govPay,
      employerPay: employerPay,
      total: total
    };
  }

  /* ------------------------------------------------ 배우자 출산휴가 급여 */

  /**
   * 배우자 출산휴가 급여 (남녀고용평등법 제18조의2·고용보험법 제75조)
   * input: { wage, days, company: 'small'|'large' }
   */
  function spouseLeave(input) {
    input = input || {};
    var wage = num(input.wage);
    if (wage <= 0) return { valid: false, error: '배우자의 월 통상임금을 입력하세요.' };
    var days = clampInt(input.days === undefined || input.days === '' ? BASIS.spouse.days : input.days, 1, BASIS.spouse.days);
    var company = input.company === 'large' ? 'large' : 'small';

    var limited = wage < BASIS.minWageMonthly;
    var effectiveWage = limited ? BASIS.minWageMonthly : wage;
    // 통상임금 일액 = 월 통상임금 ÷ 209시간 × 8시간
    var daily = effectiveWage / BASIS.standardMonthlyHours * 8;
    var capDaily = BASIS.spouse.capDaily; // 84,210.5
    var floorDaily = BASIS.minWageHourly * 8; // 82,560
    var payDaily = clamp(daily, floorDaily, capDaily);

    var fullPay = Math.round(daily * days);
    var govPay = company === 'small' ? Math.round(payDaily * days) : 0;
    var employerPay = Math.max(0, fullPay - govPay);
    var total = govPay + employerPay;

    return {
      valid: true,
      company: company,
      companyName: company === 'small' ? '우선지원대상기업' : '대규모기업(우선지원 외)',
      wage: wage,
      effectiveWage: effectiveWage,
      lowerBoundApplied: limited,
      days: days,
      maxDays: BASIS.spouse.days,
      dailyWage: daily,
      floorDaily: floorDaily,
      capDaily: capDaily,
      payDaily: payDaily,
      govPay: govPay,
      employerPay: employerPay,
      total: total,
      capTotal: BASIS.spouse.capTotal
    };
  }

  /* -------------------------------------------- 육아기 근로시간 단축 급여 */

  /**
   * 육아기 근로시간 단축 급여 (고용보험법 시행령 제104조의2②)
   * input: { wage, before, after }
   */
  function reducedHours(input) {
    input = input || {};
    var wage = num(input.wage);
    if (wage <= 0) return { valid: false, error: '월 통상임금을 입력하세요.' };
    var before = num(input.before === undefined || input.before === '' ? 40 : input.before);
    var after = num(input.after === undefined || input.after === '' ? 20 : input.after);
    if (before <= 0 || before > 40) return { valid: false, error: '단축 전 주 소정근로시간은 1~40시간으로 입력하세요.' };
    if (after < BASIS.reduced.minAfter || after > BASIS.reduced.maxAfter) {
      return { valid: false, error: '단축 후 근로시간은 주 15시간 이상 35시간 이하로 입력하세요.' };
    }
    if (after >= before) return { valid: false, error: '단축 후 근로시간이 단축 전보다 짧아야 합니다.' };

    var reduced = before - after;
    var first = Math.min(BASIS.reduced.firstHours, reduced);
    var rest = Math.max(0, reduced - BASIS.reduced.firstHours);

    var base100 = clamp(wage, BASIS.reduced.floor, BASIS.reduced.cap100);
    var base80 = clamp(wage * 0.8, BASIS.reduced.floor, BASIS.reduced.cap80);
    var part1 = Math.round(base100 * first / before);
    var part2 = Math.round(base80 * rest / before);
    var pay = part1 + part2;
    var wageCut = wage * reduced / before;

    return {
      valid: true,
      wage: wage,
      before: before,
      after: after,
      reduced: reduced,
      first: first,
      rest: rest,
      base100: base100,
      base80: base80,
      part1: part1,
      part2: part2,
      pay: pay,
      wageCut: wageCut,
      replacementRate: wageCut > 0 ? pay / wageCut : 0,
      cap100: BASIS.reduced.cap100,
      cap80: BASIS.reduced.cap80,
      floor: BASIS.reduced.floor
    };
  }

  return {
    BASIS: BASIS,
    num: num,
    clamp: clamp,
    clampInt: clampInt,
    parseDate: parseDate,
    formatYMD: formatYMD,
    todayString: todayString,
    daysBetween: daysBetween,
    addDays: addDays,
    addMonths: addMonths,
    tierFor: tierFor,
    monthPay: monthPay,
    parentalLeave: parentalLeave,
    baselineGeneralTotal: baselineGeneralTotal,
    togetherParentRows: togetherParentRows,
    togetherLeave: togetherLeave,
    birthLeave: birthLeave,
    spouseLeave: spouseLeave,
    reducedHours: reducedHours
  };
});
