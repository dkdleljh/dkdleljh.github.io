/*!
 * 실업급여 · 구직급여 모의계산 (Unemployment benefit) — 계산 엔진
 *
 * 화면과 분리된 순수 함수 모음입니다. 브라우저에서는 window.Unemployment,
 * 테스트(Node/quickjs)에서는 module.exports로 같은 객체를 노출합니다.
 *
 * 계산 가정 (2027-01-01 기준, 고용보험법 제45조·제46조·제50조 및 별표 1)
 *  - 1) 수급자격: 최종 이직일 이전 18개월(기준기간 원칙) 중 피보험단위기간 180일 이상
 *       + 비자발적 이직(또는 정당한 사유 있는 자발적 이직)
 *       + 근로 의사·능력 + 재취업 활동.
 *       기준기간 24개월은 아무 일용·단시간 근로자에게나 적용되지 않는다. 이직 당시
 *       1주 소정근로시간 15시간 미만·1주 소정근로일 2일 이하인 초단시간 근로자이면서
 *       그 조건으로 일한 피보험단위기간이 90일 이상일 때만 24개월이다(법 제40조 제2항 제2호).
 *       통근 곤란은 통상 교통수단 기준 사업장까지 왕복 3시간 이상일 때이고(시행규칙
 *       별표 2 제6호), 사업장 이전·전근·배우자나 부양할 친족과의 동거를 위한 거소 이전처럼
 *       피할 수 없는 사유여야 한다. 이전보다 늘어난 시간이나 단순 개인 이사는 기준이 아니다.
 *  - 2) 구직급여일액 = 기초일액 × 60%. 기초일액은 이직 전 3개월 임금총액을 그 기간의
 *       총일수로 나눈 1일 평균임금이고, 상한(2026년 이직 113,500원)과
 *       하한(이직일 최저임금 × 1일 소정근로시간 × 80%) 사이로 맞춘다.
 *       → 1일 상한 약 70,568원(2027년 이직) / 68,100원(2026년 이직) / 66,000원(2025년 이직),
 *         1일 하한 68,480원(8시간, 2027년) / 66,048원(8시간, 2026년) / 64,192원(2025년).
 *  - 3) 소정급여일수: 이직일 현재 나이(50세 미만 / 50세 이상·장애인)와
 *       피보험기간(1년 미만~10년 이상) 5구간으로 120~270일.
 *  - 4) 조기재취업수당: 실업 신고일부터 14일이 지난 뒤, 소정급여일수를 1/2 이상
 *       남기고 재취업해 12개월 이상 계속 고용(65세 이상은 6개월)된 경우
 *       (구직급여일액 × 미지급일수) ÷ 2.
 *
 * 상여금·연차수당은 1년분의 3/12을 이직 전 3개월 임금총액에 더한다(평균임금 산정).
 * 계산 결과는 참고용이며 실제 수급자격·금액은 고용센터 심사로 확정된다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.Unemployment = api;
  }
}(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var BASIS = {
    version: '2027-01-01',
    // 이직일 기준 연도별 상·하한. 상한은 시행령 제68조 기초일액 상한 × 60%.
    years: {
      // Enforcement Decree Art. 68, effective for separations from 2027-01-01.
      '2027': {
        label: '2027년 이직',
        baseCap: 10700 * 8 * 1374 / 1000,
        dailyCap: Math.floor(10700 * 8 * 1374 * 60 / 100000),
        minHourlyWage: 10700,
        dailyFloor8h: 68480
      },
      '2026': {
        label: '2026년 이직',
        baseCap: 113500,
        dailyCap: 68100,
        minHourlyWage: 10320,
        dailyFloor8h: 66048
      },
      '2025': {
        label: '2025년 이직',
        baseCap: 110000,
        dailyCap: 66000,
        minHourlyWage: 10030,
        dailyFloor8h: 64192
      }
    },
    rate: 0.6,              // 기초일액 × 60%
    floorRate: 0.8,         // 최저임금 × 1일 소정근로시간 × 80%
    minInsuredDays: 180,    // 피보험단위기간 180일 이상
    basePeriodMonths: 18,   // 기준기간(원칙)
    basePeriodMonthsUltra: 24, // 기준기간(초단시간 요건 충족 시, 법 제40조 제2항 제2호)
    ultraShort: {           // 24개월 예외 요건
      maxWeeklyHours: 15,   // 이직 당시 1주 소정근로시간 15시간 미만
      maxWeeklyDays: 2,     // 이직 당시 1주 소정근로일 2일 이하
      minInsuredDays: 90    // 그 조건으로 일한 피보험단위기간 90일 이상
    },
    commute: {
      minRoundTripHours: 3  // 통상 교통수단 기준 왕복 3시간 이상
    },
    benefitPeriodMonths: 12,   // 수급기간: 이직일 다음 날부터 12개월
    waitingDays: 7,            // 구직급여 대기기간
    maxHoursPerDay: 8,
    benefitDays: {
      under50: { lt1: 120, lt3: 150, lt5: 180, lt10: 210, gte10: 240 },
      over50: { lt1: 120, lt3: 180, lt5: 210, lt10: 240, gte10: 270 }
    },
    early: {
      daysAfterReport: 14,      // 실업 신고일부터 14일이 지난 뒤 재취업
      remainingRatio: 0.5,      // 소정급여일수 1/2 이상 남김
      months: 12,               // 12개월 이상 계속 고용·사업
      months65: 6,              // 이직일 당시 65세 이상은 6개월
      excludeMonthlyWage: 5740000 // 월 임금이 이 금액 이상이면 지급 제외(고시)
    },
    defaults: {
      insuredDays: 540,
      reason: 'contract',
      ultraShort: false,
      ultraDays: 0,
      commuteHours: null,
      hoursPerDay: 8,
      wage3m: 9600000,
      periodDays: 92,
      bonusYear: 0,
      leaveYear: 0,
      age: 35,
      years: 3,
      months: 0,
      disabled: false,
      year: '2027',
      earlyDaily: 68480,
      entitlementDays: 150,
      paidDays: 45,
      reemployMonths: 12,
      over65: false,
      reported14: true
    },
    // 이직 사유 — kind: ok(비자발적) / exception(정당한 사유 있는 자발적, 심사) / no(원칙 제외)
    reasons: [
      { key: 'contract', label: '계약기간 만료', kind: 'ok', note: '기간제·계약직 계약 종료는 대표적인 비자발적 이직입니다.' },
      { key: 'recommend', label: '권고사직·경영상 해고', kind: 'ok', note: '권고사직은 사직서를 냈더라도 실질이 권고사직이면 인정됩니다.' },
      { key: 'retire', label: '정년퇴직', kind: 'ok', note: '정년 도달에 따른 이직입니다.' },
      { key: 'dismiss', label: '해고·징계해고', kind: 'ok', note: '해고는 비자발적 이직입니다. 중대한 귀책이 아니면 인정됩니다.' },
      { key: 'closure', label: '사업장 폐업·도산', kind: 'ok', note: '폐업·도산·사업 양도로 일자리가 없어진 경우입니다.' },
      { key: 'relocate', label: '사업장 이전·전근으로 통근 곤란', kind: 'exception', commute: true, note: '사업장이 옮겨지거나 지역을 달리하는 사업장으로 전근해 통상 교통수단 기준 왕복 3시간 이상 걸리게 된 경우입니다. 사업자등록증·전근발령장으로 소명합니다.' },
      { key: 'unpaid', label: '임금 체불(2개월 이상)', kind: 'exception', note: '2개월 이상 임금을 받지 못해 퇴사했다면 사유를 소명해 인정받을 수 있습니다.' },
      { key: 'below_min', label: '최저임금 미달', kind: 'exception', note: '최저임금에 못 미치는 임금 때문에 그만두면 정당한 사유로 인정될 수 있습니다.' },
      { key: 'harassment', label: '직장 내 괴롭힘·성희롱', kind: 'exception', note: '신고·진정 등 사실관계를 확인할 수 있는 자료가 필요합니다.' },
      { key: 'health', label: '질병·부상으로 업무 곤란', kind: 'exception', note: '진단서 등 업무 수행이 어렵다는 소명 자료가 필요합니다.' },
      { key: 'care', label: '가족 간병', kind: 'exception', note: '간병이 필요한 가족과의 관계·진단서 등으로 소명해야 합니다.' },
      { key: 'move', label: '배우자·부양 친족과의 동거를 위한 거소 이전', kind: 'exception', commute: true, note: '배우자나 부양할 친족과 동거하려고 이사해 왕복 3시간 이상이 된 경우입니다. 더 좋은 집으로 옮긴 단순 개인 이사는 인정되지 않습니다.' },
      { key: 'study', label: '학업(야간·원거리)', kind: 'exception', note: '학업 때문에 통근이 어려운 경우로, 인정 범위가 좁습니다.' },
      { key: 'quit', label: '단순 자발적 퇴사(전직·개인 사정)', kind: 'no', note: '더 좋은 직장으로 옮기려고 스스로 그만둔 경우는 원칙적으로 지급되지 않습니다.' }
    ],
    floorHours: [1, 2, 3, 4, 5, 6, 7, 8],
    // 월급여별 예시표에 쓰는 값(세전 월급, 3개월 92일 가정)
    exampleWages: [2000000, 2500000, 3000000, 3400000, 3500000, 4000000, 5000000]
  };

  /* ------------------------------------------------------------- 공통 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function round(v) { return Math.round(v); }

  function pick(v, fallback) { return v === undefined || v === null || v === '' ? fallback : v; }

  function yearRules(year) {
    return BASIS.years[String(year)] || BASIS.years['2027'];
  }

  function reasonOf(key) {
    for (var i = 0; i < BASIS.reasons.length; i++) {
      if (BASIS.reasons[i].key === key) return BASIS.reasons[i];
    }
    return BASIS.reasons[0];
  }

  /* --------------------------------------------------- 1) 수급자격 진단 */

  function hoursLabel(h) {
    if (h === null || h === undefined || !isFinite(h) || h <= 0) return '0분';
    var whole = Math.floor(h);
    var mins = Math.round((h - whole) * 60);
    if (!whole) return mins + '분';
    return whole + '시간' + (mins ? ' ' + mins + '분' : '');
  }

  function eligibility(input) {
    input = input || {};
    var d = BASIS.defaults;

    var insuredDays = Math.max(0, Math.round(num(pick(input.insuredDays, d.insuredDays))));
    var hoursPerDay = Math.min(BASIS.maxHoursPerDay, Math.max(1, num(pick(input.hoursPerDay, d.hoursPerDay))));
    var reason = reasonOf(pick(input.reason, d.reason));
    var ultraShort = input.ultraShort === undefined ? d.ultraShort : !!input.ultraShort;
    var ultraDays = Math.max(0, Math.round(num(pick(input.ultraDays, d.ultraDays))));
    var willing = input.willing === undefined ? true : !!input.willing;
    var jobSearch = input.jobSearch === undefined ? true : !!input.jobSearch;
    var over65Hire = input.over65Hire === undefined ? false : !!input.over65Hire;

    // 기준기간: 원칙 18개월. 이직 당시 초단시간 근로자(1주 소정근로시간 15시간 미만·1주
    // 소정근로일 2일 이하)이면서 그 조건으로 일한 피보험단위기간이 90일 이상일 때만 24개월이다
    // (고용보험법 제40조 제2항 제2호). 일용·단시간이라는 이유만으로는 늘어나지 않는다.
    var ultraQualified = ultraShort && ultraDays >= BASIS.ultraShort.minInsuredDays;
    var basePeriodMonths = ultraQualified ? BASIS.basePeriodMonthsUltra : BASIS.basePeriodMonths;

    // 통근 곤란: 통상 교통수단 기준 사업장까지 왕복 3시간 이상이어야 하고(시행규칙 별표 2
    // 제6호), 그 사유가 사업장 이전·전근·배우자나 부양할 친족과의 동거를 위한 거소 이전 등
    // 피할 수 없는 경우여야 한다. 이전보다 늘어난 시간은 기준이 아니다.
    var rawCommute = input.commuteHours === undefined ? d.commuteHours : input.commuteHours;
    var commuteHours = (rawCommute === null || rawCommute === undefined || rawCommute === '') ? null : num(rawCommute);
    var commuteRequired = !!reason.commute;
    var commuteUnknown = commuteRequired && commuteHours === null;
    var commuteFail = commuteRequired && commuteHours !== null && commuteHours < BASIS.commute.minRoundTripHours;

    var daysOk = insuredDays >= BASIS.minInsuredDays;
    var reasonOk = reason.kind === 'ok' && !commuteFail;
    var reasonReview = reason.kind === 'exception' && !commuteFail;
    var ageOk = !over65Hire;

    var insuredDetail = '최종 이직일 이전 ' + basePeriodMonths + '개월 중 ' + insuredDays + '일 (필요 ' + BASIS.minInsuredDays + '일)';
    if (ultraShort) {
      insuredDetail += ultraQualified
        ? ' — 초단시간 요건(그 조건으로 ' + ultraDays + '일)을 채워 기준기간 24개월 적용'
        : ' — 초단시간이어도 그 조건으로 일한 기간이 ' + ultraDays + '일로 ' + BASIS.ultraShort.minInsuredDays + '일 미만이라 기준기간은 18개월';
    }

    var reasonDetail;
    if (reason.kind === 'no') {
      reasonDetail = reason.label + ' — 원칙적으로 지급 제한';
    } else if (commuteFail) {
      reasonDetail = reason.label + ' — 통근이 왕복 ' + hoursLabel(commuteHours) + '여서 ' + BASIS.commute.minRoundTripHours + '시간에 못 미쳐 정당한 사유로 보기 어렵습니다';
    } else if (commuteUnknown) {
      reasonDetail = reason.label + ' — 통근 왕복 소요시간을 넣어야 판정합니다(기준 ' + BASIS.commute.minRoundTripHours + '시간 이상)';
    } else if (reason.kind === 'exception') {
      reasonDetail = reason.label + ' — 소명하면 인정될 수 있는 정당한 사유';
    } else {
      reasonDetail = reason.label + ' — 지급 대상';
    }

    var checks = [
      {
        key: 'insuredDays',
        label: '피보험단위기간 ' + BASIS.minInsuredDays + '일 이상',
        ok: daysOk,
        detail: insuredDetail,
        source: '고용보험법 제40조·제41조'
      },
      {
        key: 'reason',
        label: '비자발적 이직(또는 정당한 사유)',
        ok: reasonOk,
        review: reasonReview,
        detail: reasonDetail,
        source: '고용보험법 제58조·시행규칙 제101조'
      }
    ];

    if (commuteRequired) {
      checks.push({
        key: 'commute',
        label: '통근 곤란 — 왕복 ' + BASIS.commute.minRoundTripHours + '시간 이상',
        ok: !commuteUnknown && !commuteFail,
        review: commuteUnknown,
        detail: commuteUnknown
          ? '통상 교통수단으로 사업장까지 왕복에 드는 시간을 넣어 주세요(기준 ' + BASIS.commute.minRoundTripHours + '시간 이상)'
          : '통상 교통수단 기준 왕복 ' + hoursLabel(commuteHours) + (commuteFail ? ' — ' + BASIS.commute.minRoundTripHours + '시간 미만이면 통근 곤란으로 인정되지 않습니다' : ' — 기준을 넘었습니다'),
        source: '고용보험법 시행규칙 별표 2 제6호'
      });
    }

    checks.push(
      {
        key: 'willing',
        label: '근로 의사와 능력',
        ok: willing,
        detail: willing ? '일할 의사와 능력이 있음' : '일할 의사·능력 요건을 갖추지 못한 것으로 입력됨',
        source: '고용보험법 제40조 제1항'
      },
      {
        key: 'jobSearch',
        label: '재취업 활동',
        ok: jobSearch,
        detail: jobSearch ? '적극적으로 구직 활동 중' : '실업 인정일마다 재취업 활동을 제출해야 합니다',
        source: '고용보험법 제43조'
      },
      {
        key: 'age',
        label: '65세 이후 신규 고용 제외',
        ok: ageOk,
        detail: ageOk ? '해당 없음' : '65세가 된 뒤 새로 고용되면 실업급여 적용 대상이 아닙니다(65세 전부터 계속 근무는 제외)',
        source: '고용보험법 제10조'
      }
    );

    var hardFail = !daysOk || !ageOk || !willing || !jobSearch || reason.kind === 'no' || commuteFail;
    var verdict = hardFail ? 'ineligible' : ((reasonReview || commuteUnknown) ? 'review' : 'eligible');

    var missedDays = Math.max(0, BASIS.minInsuredDays - insuredDays);

    return {
      verdict: verdict,
      checks: checks,
      insuredDays: insuredDays,
      basePeriodMonths: basePeriodMonths,
      hoursPerDay: hoursPerDay,
      ultraShort: ultraShort,
      ultraDays: ultraDays,
      ultraQualified: ultraQualified,
      ultraMinDays: BASIS.ultraShort.minInsuredDays,
      commuteRequired: commuteRequired,
      commuteHours: commuteHours,
      commuteUnknown: commuteUnknown,
      commuteFail: commuteFail,
      commuteMinHours: BASIS.commute.minRoundTripHours,
      reason: reason,
      missedDays: missedDays,
      minInsuredDays: BASIS.minInsuredDays,
      waitingDays: BASIS.waitingDays,
      benefitPeriodMonths: BASIS.benefitPeriodMonths
    };
  }

  /* --------------------------------------------------- 2) 구직급여 계산 */

  function benefitDays(age, insuredMonths, disabled) {
    var months = Math.max(0, Math.round(insuredMonths));
    var table = (age >= 50 || disabled) ? BASIS.benefitDays.over50 : BASIS.benefitDays.under50;
    var bracket;
    if (months < 12) bracket = 'lt1';
    else if (months < 36) bracket = 'lt3';
    else if (months < 60) bracket = 'lt5';
    else if (months < 120) bracket = 'lt10';
    else bracket = 'gte10';
    return { days: table[bracket], bracket: bracket, aged: (age >= 50 || disabled) };
  }

  function floorDailyFor(year, hoursPerDay) {
    var rules = yearRules(year);
    var hours = Math.min(BASIS.maxHoursPerDay, Math.max(1, num(hoursPerDay)));
    return round(rules.minHourlyWage * hours * BASIS.floorRate);
  }

  function dailyBenefit(input) {
    input = input || {};
    var d = BASIS.defaults;
    var year = String(pick(input.year, d.year));
    var rules = yearRules(year);

    var wage3m = Math.max(0, num(pick(input.wage3m, d.wage3m)));
    var periodDays = Math.round(num(pick(input.periodDays, d.periodDays)));
    if (periodDays < 1) periodDays = d.periodDays;
    var bonusYear = Math.max(0, num(pick(input.bonusYear, d.bonusYear)));
    var leaveYear = Math.max(0, num(pick(input.leaveYear, d.leaveYear)));

    var hoursPerDay = Math.min(BASIS.maxHoursPerDay, Math.max(1, num(pick(input.hoursPerDay, d.hoursPerDay))));

    var bonusPart = bonusYear * 3 / 12;
    var leavePart = leaveYear * 3 / 12;
    var wageTotal = wage3m + bonusPart + leavePart;
    var baseRaw = periodDays > 0 ? wageTotal / periodDays : 0;
    var baseApplied = Math.min(baseRaw, rules.baseCap);
    var sixtyRaw = baseApplied * BASIS.rate;
    var floorDaily = floorDailyFor(year, hoursPerDay);
    var capDaily = rules.dailyCap;

    var daily;
    var applied;
    if (baseRaw >= rules.baseCap) {
      daily = capDaily;
      applied = 'cap';
    } else {
      daily = String(year) === "2027" ? Math.floor(sixtyRaw + 1e-8) : round(sixtyRaw);
      if (daily < floorDaily) {
        daily = floorDaily;
        applied = 'floor';
      } else if (daily > capDaily) {
        daily = capDaily;
        applied = 'cap';
      } else {
        applied = 'rate';
      }
    }

    var age = Math.max(0, num(pick(input.age, d.age)));
    var insuredMonths = Math.max(0, num(pick(input.years, d.years))) * 12 + Math.max(0, num(pick(input.months, d.months)));
    var disabled = input.disabled === undefined ? d.disabled : !!input.disabled;
    var daysInfo = benefitDays(age, insuredMonths, disabled);

    var total = daily * daysInfo.days;

    return {
      year: year,
      yearLabel: rules.label,
      baseCap: rules.baseCap,
      dailyCap: capDaily,
      floorDaily: floorDaily,
      minHourlyWage: rules.minHourlyWage,
      hoursPerDay: hoursPerDay,
      wageTotal: Math.round(wageTotal),
      bonusPart: Math.round(bonusPart),
      leavePart: Math.round(leavePart),
      periodDays: periodDays,
      baseRaw: Math.round(baseRaw),
      baseRawExact: baseRaw,
      baseApplied: Math.round(baseApplied),
      sixtyRaw: Math.round(sixtyRaw),
      daily: daily,
      applied: applied,
      age: age,
      insuredMonths: Math.round(insuredMonths),
      disabled: disabled,
      entitlementDays: daysInfo.days,
      bracket: daysInfo.bracket,
      aged: daysInfo.aged,
      total: total,
      monthly30: daily * 30,
      fourWeeks: daily * 28,
      capped: applied === 'cap',
      floored: applied === 'floor',
      floorVsCap: floorDaily - capDaily
    };
  }

  /* 소정급여일수 표(현재 조건 강조) */
  function entitlementTable(age, insuredMonths, disabled) {
    var brackets = [
      { key: 'lt1', label: '1년 미만' },
      { key: 'lt3', label: '1년 이상~3년 미만' },
      { key: 'lt5', label: '3년 이상~5년 미만' },
      { key: 'lt10', label: '5년 이상~10년 미만' },
      { key: 'gte10', label: '10년 이상' }
    ];
    var aged = (age >= 50 || disabled);
    var current = benefitDays(age, insuredMonths, disabled);
    return {
      aged: aged,
      currentBracket: current.bracket,
      currentDays: current.days,
      under50: brackets.map(function (b) { return { label: b.label, days: BASIS.benefitDays.under50[b.key] }; }),
      over50: brackets.map(function (b) { return { label: b.label, days: BASIS.benefitDays.over50[b.key] }; })
    };
  }

  /* 1일 소정근로시간별 하한액(단시간 근로) */
  function floorTable(year) {
    return BASIS.floorHours.map(function (h) {
      return { hours: h, daily: floorDailyFor(year, h) };
    });
  }

  /* 월급여별 1일 구직급여 예시(3개월 92일 가정) */
  function wageExamples(input) {
    input = input || {};
    var d = BASIS.defaults;
    var year = String(pick(input.year, d.year));
    var hoursPerDay = num(pick(input.hoursPerDay, d.hoursPerDay));
    var age = num(pick(input.age, d.age));
    var years = num(pick(input.years, d.years));
    var months = num(pick(input.months, d.months));
    return BASIS.exampleWages.map(function (wage) {
      var r = dailyBenefit({
        year: year,
        wage3m: wage * 3,
        periodDays: 92,
        hoursPerDay: hoursPerDay,
        age: age,
        years: years,
        months: months
      });
      return {
        monthlyWage: wage,
        baseRaw: r.baseRaw,
        sixtyRaw: r.sixtyRaw,
        daily: r.daily,
        applied: r.applied,
        monthly30: r.monthly30
      };
    });
  }

  /* ------------------------------------------------- 3) 조기재취업수당 */

  function earlyReemployment(input) {
    input = input || {};
    var d = BASIS.defaults;
    var daily = Math.max(0, Math.round(num(pick(input.daily, d.earlyDaily))));
    var entitlement = Math.max(0, Math.round(num(pick(input.entitlementDays, d.entitlementDays))));
    var paid = Math.max(0, Math.round(num(pick(input.paidDays, d.paidDays))));
    if (paid > entitlement) paid = entitlement;
    var months = Math.max(0, num(pick(input.reemployMonths, d.reemployMonths)));
    var over65 = input.over65 === undefined ? d.over65 : !!input.over65;
    var reported14 = input.reported14 === undefined ? d.reported14 : !!input.reported14;

    var remaining = Math.max(0, entitlement - paid);
    var ratio = entitlement > 0 ? remaining / entitlement : 0;
    var requiredMonths = over65 ? BASIS.early.months65 : BASIS.early.months;
    var needRemaining = Math.ceil(entitlement * BASIS.early.remainingRatio);

    var okRemain = remaining >= needRemaining && entitlement > 0;
    var okReport = reported14;
    var okMonths = months >= requiredMonths;
    var okDaily = daily > 0;

    var amount = okDaily ? Math.floor(daily * remaining / 2) : 0;
    var eligible = okRemain && okReport && okMonths && okDaily;

    // 재취업 시점(지급받은 일수)별 표
    var scenarios = [];
    var steps = [0, 0.1, 0.2, 0.25, 0.4, 0.5, 0.6, 0.75];
    steps.forEach(function (p) {
      var paidDays = Math.round(entitlement * p);
      var left = Math.max(0, entitlement - paidDays);
      var canClaim = entitlement > 0 && left >= needRemaining && reported14 && months >= requiredMonths;
      scenarios.push({
        paidDays: paidDays,
        remaining: left,
        ratio: entitlement > 0 ? left / entitlement : 0,
        amount: daily ? Math.floor(daily * left / 2) : 0,
        eligible: canClaim
      });
    });

    return {
      daily: daily,
      entitlementDays: entitlement,
      paidDays: paid,
      remaining: remaining,
      ratio: ratio,
      needRemaining: needRemaining,
      requiredMonths: requiredMonths,
      months: months,
      over65: over65,
      reported14: reported14,
      okRemain: okRemain,
      okReport: okReport,
      okMonths: okMonths,
      eligible: eligible,
      amount: amount,
      scenarios: scenarios,
      excludeMonthlyWage: BASIS.early.excludeMonthlyWage
    };
  }

  return {
    BASIS: BASIS,
    num: num,
    round: round,
    hoursLabel: hoursLabel,
    yearRules: yearRules,
    reasonOf: reasonOf,
    eligibility: eligibility,
    benefitDays: benefitDays,
    floorDailyFor: floorDailyFor,
    dailyBenefit: dailyBenefit,
    entitlementTable: entitlementTable,
    floorTable: floorTable,
    wageExamples: wageExamples,
    earlyReemployment: earlyReemployment
  };
}));
