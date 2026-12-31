/*!
 * 건강보험료 정산 · 보수월액 연말정산 계산기 — 순수 계산 엔진
 * 화면(DOM)과 분리되어 브라우저·앱인토스·Node/quickjs 테스트에서 그대로 씁니다.
 *
 * 공식 기준 (2026-12-31 확인)
 *  - 국민건강보험법 제69조④·제70조·제71조·제73조·제76조, 같은 법 시행령 제32조·제34조~제41조·제44조
 *  - 2026년: 건강보험료율 7.19%(근로자·사용자 각 50%), 장기요양보험료율 0.9448%
 *    → 장기요양보험료 = 건강보험료 × 13.14%(0.9448 ÷ 7.19, 소수점 다섯째 자리 반올림)
 *    직장 보수월액보험료 상한 9,183,480원 · 소득월액보험료 상한 4,591,740원 · 하한 20,160원
 *    「월별 건강보험료액의 상한과 하한에 관한 고시」 보건복지부고시 제2025-222호(2025.12.24., 2026.1.1. 시행)
 *  - 2027년: 건강보험료율 7.19% 동결(2026.9.8. 건정심), 장기요양보험료율 0.9994%
 *    → 장기요양보험료 = 건강보험료 × 13.90%(2026.12.22. 국무회의 의결, 2027.1.1. 시행)
 *    직장 보수월액보험료 상한 9,431,580원 · 소득월액보험료 상한 4,715,790원 · 하한 20,160원
 *    보건복지부고시 제2026-280호(2026.12.28., 2027.1.1. 시행)
 *  - 정산(시행령 제39조): 평균보수월액 = 보수총액 ÷ 근무월수 → 월 보험료 × 부과(정산)월수 − 기납부 보험료
 *    월 보험료는 10원 미만 절사, 장기요양보험료도 10원 미만 절사(공단 산정 방식)
 *  - 분할납부(시행령 제39조④, 2026.9.15. 개정·2026.10.1. 시행): 추가징수금액 중 근로자 부담분이
 *    보수월액보험료 하한액(본인 부담 10,080원) 이상이면 사용자 신청으로 12회 이내 분할
 *    (회차별 균등분할, 10원 미만 금액은 1회차에 합산)
 *  - 보수 외 소득월액보험료(법 제71조·시행령 제41조·시행규칙 제44조):
 *    연간 보수 외 소득이 2,000만원을 넘으면 {(합계 − 2,000만원) ÷ 12}를 소득 종류별 비중으로 안분해
 *    이자·배당·사업·기타 100%, 근로·연금 50%를 곱한 소득월액 × 7.19% (본인 전액 부담, 상한 4,591,740원/4,715,790원)
 *    국내 원천징수 분리과세 이자·배당 합계가 1,000만원 이하이면 합산하지 않음
 */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------- 연도별 기준 */

  var YEARS = {
    2026: {
      year: 2026,
      healthRate: 0.0719,
      employeeRate: 0.5,
      ltciRate: 0.009448,
      ltciOfHealth: 0.1314,
      minPremium: 20160,
      minEmployeePremium: 10080,
      wageCapPremium: 9183480,
      incomeCapPremium: 4591740,
      notice: '보건복지부고시 제2025-222호(2025. 12. 24., 2026. 1. 1. 시행)',
      ltciText: '장기요양보험료율 0.9448% (건강보험료의 13.14%)'
    },
    2027: {
      year: 2027,
      healthRate: 0.0719,
      employeeRate: 0.5,
      ltciRate: 0.009994,
      ltciOfHealth: 0.1390,
      minPremium: 20160,
      minEmployeePremium: 10080,
      wageCapPremium: 9431580,
      incomeCapPremium: 4715790,
      notice: '보건복지부고시 제2026-280호(2026. 12. 28., 2027. 1. 1. 시행)',
      ltciText: '장기요양보험료율 0.9994% (건강보험료의 13.90%)'
    }
  };

  var BASIS = {
    referenceDate: '2026-12-31',
    externalIncomeThreshold: 20000000,   // 보수 외 소득 연 2,000만원 공제
    financeExemptCap: 10000000,          // 국내 원천징수 분리과세 이자·배당 1,000만원 이하 제외
    installmentMax: 12,                  // 12회 이내 분할
    settlementMonth: 4,                  // 연말정산 반영 월(4월 급여·4월분 보험료)
    reportDeadline: '3월 31일',          // 보수총액 통보 기한(2026.9.15. 개정)
    incomeBillingMonth: 11,              // 보수 외 소득월액보험료: 11월분부터 전년도 소득 반영
    evalRates: { interest: 1, dividend: 1, business: 1, other: 1, wageExtra: 0.5, pension: 0.5 }
  };

  /* 4월 정산부터 알아 두면 좋은 일정 (참고용) */
  var TIMELINE = [
    { when: '1월 중', what: '공단이 사업장에 연말정산 안내문 발송, 국세청 간이지급명세서(근로소득) 제출' },
    { when: '2월 중', what: '간이지급명세서 연계 제외 사업장에 보수총액 통보서 발송' },
    { when: '3월 31일', what: '사용자가 전년도 보수총액·근무월수를 공단에 통보 (2026.9.15. 개정으로 3월 10일 → 3월 31일)' },
    { when: '3월 말', what: '직원별 추가·환급액이 담긴 연말정산 산출내역서가 사업장에 도착' },
    { when: '4월', what: '정산분이 4월분 보험료 고지에 합산, 새 보수월액 적용(4월~다음 해 3월)' },
    { when: '4~5월 급여', what: '당월 공제 사업장은 4월 급여, 익월 공제 사업장은 5월 급여에서 공제·환급' },
    { when: '4월 납부기한까지', what: '분할납부를 원하면 사용자가 공단에 신청(자동이체 사업장은 2영업일 전)' },
    { when: '11월분~다음 해 10월분', what: '보수 외 소득월액보험료에 전년도 소득 반영(연금은 전년도)' }
  ];

  /* 정산 체크리스트 (12항목) */
  var CHECKLIST = [
    { id: 'ck-payslip', group: '4월 전', text: '회사에 전년도 보수총액(비과세 제외)과 근무월수 통보 여부를 확인했다' },
    { id: 'ck-bonus', group: '4월 전', text: '성과급·상여·수당까지 보수총액에 들어가는지 확인했다 (퇴직금·비과세 식대 등은 제외)' },
    { id: 'ck-midyear', group: '4월 전', text: '입사·퇴사·휴직이 있었다면 근무월수와 부과(정산)월수가 다른 점을 확인했다' },
    { id: 'ck-april', group: '4월 정산', text: '4월 급여명세서의 건강보험료·장기요양보험료 공제액이 평소와 달라진 이유를 확인했다' },
    { id: 'ck-calc', group: '4월 정산', text: '이 계산기로 예상 정산금(추가납부 또는 환급)을 미리 계산해 두었다' },
    { id: 'ck-install', group: '4월 정산', text: '추가 납부액(본인 부담 10,080원 이상)이면 회사에 12회 이내 분할납부 신청을 요청했다' },
    { id: 'ck-deadline', group: '4월 정산', text: '분할납부는 4월 보험료 납부기한까지(자동이체 사업장은 2영업일 전) 신청해야 함을 안다' },
    { id: 'ck-change', group: '보수월액 변경', text: '연봉 인상·성과급이 컸다면 보수월액 변경 신청(14일 이전 → 당월 15일까지)을 검토했다' },
    { id: 'ck-withhold', group: '보수월액 변경', text: '상시 100명 이상 사업장은 보수 변경 시 공단에 보수월액 변경 신청을 해야 함을 확인했다' },
    { id: 'ck-nextmonth', group: '보수월액 변경', text: '새 보수월액이 적용된 4월분 보험료(급여 공제)가 얼마인지 확인했다' },
    { id: 'ck-outcome', group: '보수 외 소득', text: '이자·배당·사업·연금 등 월급 외 소득이 연 2,000만원을 넘는지 확인했다' },
    { id: 'ck-income-monthly', group: '보수 외 소득', text: '보수 외 소득월액보험료(본인 전액 부담)가 11월분부터 고지에 반영됐는지 확인했다' }
  ];

  /* --------------------------------------------------------------- 유틸 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function floor10(v) {
    var n = num(v);
    if (n >= 0) return Math.floor(n / 10) * 10;
    return -Math.floor(-n / 10) * 10;
  }

  function normalizeYear(v) {
    var y = Math.round(num(v));
    return YEARS[y] ? y : 2026;
  }

  function yearInfo(v) { return YEARS[normalizeYear(v)]; }

  function formatNumber(v) {
    var n = Math.round(num(v));
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function formatWon(v) {
    var n = Math.round(num(v));
    var s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (n < 0 ? '-' : '') + s + '원';
  }

  function formatPercent(v, d) {
    var n = num(v) * 100;
    var digits = typeof d === 'number' ? d : 2;
    var s = n.toFixed(digits);
    if (digits > 0) s = s.replace(/\.?0+$/, '');
    return s + '%';
  }

  function formatManwon(v) {
    var man = Math.round(num(v) / 10000);
    return String(man).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '만원';
  }

  /* ------------------------------------------------------- 월 보험료 산정 */

  /**
   * 보수월액 하나에 대한 월 보험료(건강보험·장기요양보험, 가입자·사용자 부담).
   * - 건강보험료(전체) = floor10(보수월액 × 7.19%), 상한·하한 적용
   * - 근로자 몫 = 전체 ÷ 2 (50%, 원 단위), 사용자 몫 = 나머지
   * - 장기요양보험료(전체) = floor10(건강보험료 × 13.14%/13.90%), 근로자 몫 = floor10(근로자 건강보험료 × 비율)
   */
  function monthlyPremium(wageMonthly, yearKey) {
    var y = yearInfo(yearKey);
    var wage = Math.max(0, num(wageMonthly));
    var raw = wage * y.healthRate;
    var healthTotal = floor10(raw);
    var capped = 'none';
    if (healthTotal > y.wageCapPremium) { healthTotal = y.wageCapPremium; capped = 'max'; }
    if (healthTotal < y.minPremium) { healthTotal = y.minPremium; capped = 'min'; }
    var healthWorker = Math.round(healthTotal / 2);
    var healthEmployer = healthTotal - healthWorker;
    var ltciTotal = floor10(healthTotal * y.ltciOfHealth);
    var ltciWorker = floor10(healthWorker * y.ltciOfHealth);
    var ltciEmployer = ltciTotal - ltciWorker;
    var workerTotal = healthWorker + ltciWorker;
    var employerTotal = healthEmployer + ltciEmployer;
    return {
      year: y.year,
      wageMonthly: wage,
      healthTotal: healthTotal,
      healthWorker: healthWorker,
      healthEmployer: healthEmployer,
      ltciTotal: ltciTotal,
      ltciWorker: ltciWorker,
      ltciEmployer: ltciEmployer,
      workerTotal: workerTotal,
      employerTotal: employerTotal,
      total: healthTotal + ltciTotal,
      capped: capped,
      effectiveWorkerRate: wage > 0 ? workerTotal / wage : 0
    };
  }

  /* --------------------------------------------------- 연말정산·퇴직정산 */

  /**
   * 보수월액보험료 정산(연말정산·퇴직정산 공통).
   * input:
   *   year         귀속연도(2026/2027)
   *   payTotal     귀속연도에 받은 보수총액(비과세 제외)
   *   workMonths   근무월수(보수를 받은 기간의 개월 수, 1일이라도 근무해 보수를 받은 달 포함)
   *   chargeMonths 부과(정산)월수(보험료가 부과된 기간) — 기본 12
   *   paidMode     'wage'(기존 보수월액으로 계산) | 'total'(기납부액 직접 입력)
   *   prevWage     기존 월 보수월액(paidMode=wage)
   *   paidHealth   기납부 근로자 건강보험료 합계(paidMode=total)
   *   paidLtci     기납부 근로자 장기요양보험료 합계(paidMode=total)
   *   installments 분할 횟수(1~12, 추가납부일 때만)
   */
  function settlement(input) {
    var i = input || {};
    var yKey = normalizeYear(i.year);
    var y = YEARS[yKey];
    var payTotal = Math.max(0, num(i.payTotal));
    var workMonths = Math.max(0, num(i.workMonths));
    var chargeMonths = i.chargeMonths === undefined || i.chargeMonths === null || i.chargeMonths === ''
      ? 12 : Math.max(0, num(i.chargeMonths));
    var paidMode = i.paidMode === 'total' ? 'total' : 'wage';
    var warnings = [];
    var empty = {
      year: yKey, y: y, valid: false, warnings: warnings,
      paidMode: paidMode, kind: 'none',
      wageMonthly: 0, nextMonthly: monthlyPremium(0, yKey),
      newAnnual: { healthWorker: 0, ltciWorker: 0, worker: 0, employer: 0, total: 0 },
      paid: { health: 0, ltci: 0, worker: 0 },
      diff: { health: 0, ltci: 0, worker: 0, employer: null },
      installment: { eligible: false, minAmount: y.minEmployeePremium, max: BASIS.installmentMax, count: 1, rows: [] },
      aprilBurden: 0, effectiveRate: 0
    };
    if (!(payTotal > 0)) { warnings.push('연간 보수총액을 입력하세요.'); empty.warnings = warnings; return empty; }
    if (!(workMonths > 0)) { warnings.push('근무월수를 1개월 이상 입력하세요.'); empty.warnings = warnings; return empty; }
    if (!(chargeMonths > 0)) { warnings.push('부과(정산)월수를 1개월 이상 입력하세요.'); empty.warnings = warnings; return empty; }
    if (workMonths > 12) warnings.push('근무월수가 12개월을 넘습니다. 귀속연도 기준(1~12월)으로 다시 확인하세요.');
    if (chargeMonths > workMonths) warnings.push('부과(정산)월수가 근무월수보다 큽니다. 입력값을 확인하세요.');

    var wageMonthly = payTotal / workMonths;
    var nextMonthly = monthlyPremium(wageMonthly, yKey);

    var newHealthWorker = nextMonthly.healthWorker * chargeMonths;
    var newLtciWorker = nextMonthly.ltciWorker * chargeMonths;
    var newWorker = newHealthWorker + newLtciWorker;
    var newEmployer = nextMonthly.employerTotal * chargeMonths;
    var newTotal = nextMonthly.total * chargeMonths;

    var prevMonthly = null;
    var paidHealth = 0;
    var paidLtci = 0;
    if (paidMode === 'wage') {
      var prevWage = Math.max(0, num(i.prevWage));
      prevMonthly = monthlyPremium(prevWage, yKey);
      paidHealth = prevMonthly.healthWorker * chargeMonths;
      paidLtci = prevMonthly.ltciWorker * chargeMonths;
    } else {
      paidHealth = Math.max(0, num(i.paidHealth));
      paidLtci = Math.max(0, num(i.paidLtci));
    }
    var paidWorker = paidHealth + paidLtci;

    var diffHealth = newHealthWorker - paidHealth;
    var diffLtci = newLtciWorker - paidLtci;
    var diffWorker = diffHealth + diffLtci;
    // 사용자 부담 정산(같은 방향): 기존 보수월액을 아는 경우에만 계산
    var diffEmployer = null;
    if (paidMode === 'wage' && prevMonthly) {
      diffEmployer = (nextMonthly.employerTotal - prevMonthly.employerTotal) * chargeMonths;
    }

    var kind = diffWorker > 0 ? 'add' : (diffWorker < 0 ? 'refund' : 'none');

    var count = Math.round(num(i.installments));
    if (!(count >= 1)) count = 1;
    count = clamp(count, 1, BASIS.installmentMax);

    var eligible = diffWorker > 0 && diffWorker >= y.minEmployeePremium;
    var plan = eligible ? installmentPlan(diffWorker, count) : { count: 1, rows: [], base: 0, remainder: 0, amount: 0 };
    var firstInstallment = (kind === 'add' ? (plan.rows.length ? plan.rows[0].amount : diffWorker) : 0);
    var aprilBurden = nextMonthly.workerTotal + firstInstallment;

    return {
      year: yKey,
      y: y,
      valid: true,
      warnings: warnings,
      paidMode: paidMode,
      kind: kind,
      wageMonthly: wageMonthly,
      nextMonthly: nextMonthly,
      prevMonthly: prevMonthly,
      newAnnual: {
        healthWorker: newHealthWorker,
        ltciWorker: newLtciWorker,
        worker: newWorker,
        employer: nextMonthly.employerTotal * chargeMonths,
        total: newTotal
      },
      paid: { health: paidHealth, ltci: paidLtci, worker: paidWorker },
      diff: {
        health: diffHealth,
        ltci: diffLtci,
        worker: diffWorker,
        employer: diffEmployer
      },
      installment: {
        eligible: eligible,
        minAmount: y.minEmployeePremium,
        max: BASIS.installmentMax,
        count: count,
        rows: plan.rows,
        base: plan.base,
        remainder: plan.remainder
      },
      aprilBurden: aprilBurden,
      effectiveRate: payTotal > 0 ? newWorker / payTotal : 0
    };
  }

  /**
   * 추가 납부 정산액을 count회로 나눈 회차별 납부표.
   * 회차별 균등분할(10원 단위 절사), 10원 미만 금액은 1회차에 합산.
   * 1회차는 4월, 12회차는 다음 해 3월.
   */
  function installmentPlan(amount, count) {
    var amt = Math.max(0, Math.round(num(amount) / 10) * 10);
    var n = clamp(Math.round(num(count)), 1, BASIS.installmentMax);
    var base = Math.floor(amt / n / 10) * 10;
    if (base < 0) base = 0;
    var remainder = amt - base * n;
    var rows = [];
    for (var k = 1; k <= n; k++) {
      var m = BASIS.settlementMonth + (k - 1); // 4, 5, ... 15
      var monthLabel = ((m - 1) % 12) + 1;
      rows.push({
        no: k,
        month: monthLabel,
        nextYear: m > 12,
        label: (m > 12 ? '다음 해 ' : '') + monthLabel + '월',
        amount: base + (k === 1 ? remainder : 0)
      });
    }
    return { count: n, rows: rows, base: base, remainder: remainder, amount: amt };
  }

  /* ---------------------------------------------- 연봉 인상·성과급 시뮬레이션 */

  /**
   * 올해 연봉 인상·성과급이 내년 4월 정산과 매달 보험료에 미치는 영향.
   * input:
   *   year        귀속연도(2026/2027)
   *   curMonthly  현재 월 보수(비과세 제외)
   *   prevWage    올해 적용 중인 보수월액(작년 보수 기준, 4월~다음 해 3월)
   *   raiseRate   인상률(%) — changeMonth월부터 적용
   *   changeMonth 인상 적용 월(1~12)
   *   bonus       성과급·상여 등 연간 추가 보수(귀속연도 합산)
   */
  function raiseSim(input) {
    var i = input || {};
    var yKey = normalizeYear(i.year);
    var y = YEARS[yKey];
    var curMonthly = Math.max(0, num(i.curMonthly));
    var prevWage = Math.max(0, num(i.prevWage));
    var raiseRate = num(i.raiseRate);
    var changeMonth = clamp(Math.round(num(i.changeMonth) || 4), 1, 12);
    var bonus = Math.max(0, num(i.bonus));
    var warnings = [];
    var empty = {
      year: yKey, y: y, valid: false, warnings: warnings,
      changeMonth: changeMonth, raisedMonthlyPay: 0, payTotal: 0,
      newWageMonthly: 0, nextMonthly: monthlyPremium(0, yKey),
      baseMonthly: monthlyPremium(0, yKey), raisedMonthly: monthlyPremium(0, yKey),
      settleA: 0, settleB: 0, aprilA: 0, aprilB: 0,
      monthlyDelta: 0, monthsAtRaised: 0, paidA: 0, paidB: 0,
      newAnnualWorker: 0, eligibleA: false, eligibleB: false, kindA: 'none', kindB: 'none',
      totalEqual: true, extraPaidDuringYear: 0
    };
    if (!(curMonthly > 0)) { warnings.push('현재 월 보수를 입력하세요.'); empty.warnings = warnings; return empty; }
    if (!(prevWage > 0)) { warnings.push('올해 적용 중인 보수월액을 입력하세요.'); empty.warnings = warnings; return empty; }
    if (raiseRate < -100) raiseRate = -100;

    var raised = curMonthly * (1 + raiseRate / 100);
    var monthsAtCur = changeMonth - 1;
    var monthsAtRaised = 13 - changeMonth;
    var payTotal = curMonthly * monthsAtCur + raised * monthsAtRaised + bonus;
    if (!(payTotal > 0)) { warnings.push('보수총액이 0원입니다. 입력값을 확인하세요.'); empty.warnings = warnings; return empty; }

    var newWageMonthly = payTotal / 12;
    var nextMonthly = monthlyPremium(newWageMonthly, yKey);
    var newAnnualWorker = nextMonthly.workerTotal * 12;

    var baseMonthly = monthlyPremium(prevWage, yKey);
    var raisedMonthly = monthlyPremium(raised, yKey);

    // A안: 보수월액 변경 신청 안 함 → 연중 내내 기존 보수월액으로 납부
    var paidA = baseMonthly.workerTotal * 12;
    var settleA = newAnnualWorker - paidA;
    // B안: 인상 적용 월부터 보수월액 변경 신청 → 그 달부터 인상 후 보수 기준
    var paidB = baseMonthly.workerTotal * monthsAtCur + raisedMonthly.workerTotal * monthsAtRaised;
    var settleB = newAnnualWorker - paidB;

    var monthlyDelta = raisedMonthly.workerTotal - baseMonthly.workerTotal;

    return {
      year: yKey,
      y: y,
      valid: true,
      warnings: warnings,
      changeMonth: changeMonth,
      monthsAtCur: monthsAtCur,
      monthsAtRaised: monthsAtRaised,
      raisedMonthlyPay: raised,
      payTotal: payTotal,
      newWageMonthly: newWageMonthly,
      nextMonthly: nextMonthly,
      baseMonthly: baseMonthly,
      raisedMonthly: raisedMonthly,
      newAnnualWorker: newAnnualWorker,
      paidA: paidA,
      paidB: paidB,
      settleA: settleA,
      settleB: settleB,
      kindA: settleA > 0 ? 'add' : (settleA < 0 ? 'refund' : 'none'),
      kindB: settleB > 0 ? 'add' : (settleB < 0 ? 'refund' : 'none'),
      aprilA: nextMonthly.workerTotal + (settleA > 0 ? settleA : 0),
      aprilB: nextMonthly.workerTotal + (settleB > 0 ? settleB : 0),
      eligibleA: settleA >= y.minEmployeePremium,
      eligibleB: settleB >= y.minEmployeePremium,
      monthlyDelta: monthlyDelta,
      extraPaidDuringYear: monthlyDelta * monthsAtRaised,
      totalEqual: true
    };
  }

  /* ------------------------------------------- 보수 외 소득월액보험료 */

  /**
   * input:
   *   year          귀속연도(2026/2027)
   *   interest, dividend, business, other, wageExtra, pension  (연간 소득금액)
   *   financeTaxed  true면 국내 원천징수 분리과세 이자·배당 1,000만원 이하 제외 규칙 적용(기본 true)
   */
  function outsideIncome(input) {
    var i = input || {};
    var yKey = normalizeYear(i.year);
    var y = YEARS[yKey];
    var interest = Math.max(0, num(i.interest));
    var dividend = Math.max(0, num(i.dividend));
    var business = Math.max(0, num(i.business));
    var other = Math.max(0, num(i.other));
    var wageExtra = Math.max(0, num(i.wageExtra));
    var pension = Math.max(0, num(i.pension));
    var financeTaxed = i.financeTaxed !== false;

    var finance = interest + dividend;
    var financeCounted = finance;
    var financeExcluded = 0;
    if (financeTaxed && finance <= BASIS.financeExemptCap) {
      financeCounted = 0;
      financeExcluded = finance;
    }
    var countedInterest = finance > 0 ? interest * (financeCounted / finance) : 0;
    var countedDividend = finance > 0 ? dividend * (financeCounted / finance) : 0;

    var items = [
      { key: 'interest', label: '이자소득', amount: countedInterest, evalRate: BASIS.evalRates.interest },
      { key: 'dividend', label: '배당소득', amount: countedDividend, evalRate: BASIS.evalRates.dividend },
      { key: 'business', label: '사업소득 (임대 포함)', amount: business, evalRate: BASIS.evalRates.business },
      { key: 'other', label: '기타소득', amount: other, evalRate: BASIS.evalRates.other },
      { key: 'wageExtra', label: '보수 외 근로소득', amount: wageExtra, evalRate: BASIS.evalRates.wageExtra },
      { key: 'pension', label: '연금소득', amount: pension, evalRate: BASIS.evalRates.pension }
    ];

    var total = countedInterest + countedDividend + business + other + wageExtra + pension;
    var over = Math.max(0, total - BASIS.externalIncomeThreshold);
    var monthlyExcess = over / 12;
    var weightedAnnual = 0;
    for (var k = 0; k < items.length; k++) {
      var it = items[k];
      var share = total > 0 ? over * (it.amount / total) : 0;
      it.excessShare = share;
      it.weighted = share * it.evalRate;
      weightedAnnual += it.weighted;
    }
    var incomeMonthly = weightedAnnual / 12;
    var healthRaw = floor10(incomeMonthly * y.healthRate);
    var capped = healthRaw > y.incomeCapPremium;
    var health = capped ? y.incomeCapPremium : healthRaw;
    var ltci = floor10(health * y.ltciOfHealth);
    var monthlyTotal = health + ltci;
    var annual = monthlyTotal * 12;

    return {
      year: yKey,
      y: y,
      valid: total > BASIS.externalIncomeThreshold,
      items: items,
      finance: finance,
      financeCounted: financeCounted,
      financeExcluded: financeExcluded,
      financeTaxed: financeTaxed,
      total: total,
      threshold: BASIS.externalIncomeThreshold,
      over: over,
      monthlyExcess: monthlyExcess,
      incomeMonthly: incomeMonthly,
      weightedAnnual: weightedAnnual,
      health: health,
      ltci: ltci,
      monthlyTotal: monthlyTotal,
      annual: annual,
      capped: capped,
      capApplied: y.incomeCapPremium
    };
  }

  var api = {
    YEARS: YEARS,
    BASIS: BASIS,
    TIMELINE: TIMELINE,
    CHECKLIST: CHECKLIST,
    normalizeYear: normalizeYear,
    yearInfo: yearInfo,
    floor10: floor10,
    formatNumber: formatNumber,
    formatWon: formatWon,
    formatPercent: formatPercent,
    formatManwon: formatManwon,
    monthlyPremium: monthlyPremium,
    installmentPlan: installmentPlan,
    settlement: settlement,
    raiseSim: raiseSim,
    outsideIncome: outsideIncome
  };

  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.NhisSettlementCalc = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
