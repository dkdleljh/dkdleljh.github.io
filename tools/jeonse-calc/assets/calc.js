/*!
 * 전세 vs 월세 · HUG 보증보험 계산기 — 계산 엔진
 * 순수 함수만 담는다. DOM에 의존하지 않으므로 그대로 테스트할 수 있다.
 *
 * 기준 (2026-12 확인)
 *  - HUG 전세보증금반환보증 보증료율표: 2025-03-31 신청분부터 적용되는 요율
 *  - HUG 보증금 한도: 수도권 7억원 / 그 외 5억원 (2026-10-30 신청분부터 '전세반환보증'으로 명칭 변경, 전액 보증만 가능)
 *  - 보증부 월세 환산 전월세전환율: 연 6.5% (2026-07-01 신청분부터)
 *  - HUG 전세금안심대출보증 대출특약 보증료율: 연 0.031%
 *  - 월세 세액공제: 총급여 5,500만원 이하 17%, 5,500만원 초과~8,000만원 이하 15%, 연 1,000만원 한도
 */
(function (global) {
  'use strict';

  var TAX_CREDIT_CAP = 10000000; // 월세 세액공제 연 한도 1,000만원

  /* ---------------------------------------------------------------- 요율표 */

  // [보증금액 상한, 아파트[70%이하, 80%이하, 80%초과], 아파트 외[...]] — 연 %
  var HUG_RATE_TIERS = [
    { max: 100000000, apt: [0.097, 0.117, 0.137], etc: [0.111, 0.142, 0.172] },
    { max: 200000000, apt: [0.102, 0.124, 0.146], etc: [0.117, 0.151, 0.184] },
    { max: 500000000, apt: [0.107, 0.131, 0.154], etc: [0.124, 0.161, 0.197] },
    { max: Infinity, apt: [0.113, 0.138, 0.164], etc: [0.132, 0.172, 0.211] }
  ];

  var HUG_DEPOSIT_CAP = { capital: 700000000, other: 500000000 };
  var HUG_CONVERSION_RATE = 0.065;
  var HUG_LOAN_SPECIAL_FEE_RATE = 0.031; // 전세금안심대출보증 대출특약 (연 %)
  var HF_BASE_RATE = [ // HF 일반전세자금보증 기준보증료율 (임차보증금 구간, 연 %)
    { max: 100000000, rate: 0.06 },
    { max: 200000000, rate: 0.08 },
    { max: 300000000, rate: 0.10 },
    { max: 400000000, rate: 0.12 },
    { max: 500000000, rate: 0.14 },
    { max: Infinity, rate: 0.20 }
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

  function daysOfMonths(months) {
    return months * 365 / 12;
  }

  function debtTierIndex(ratio) {
    if (ratio <= 0.70) return 0;
    if (ratio <= 0.80) return 1;
    return 2;
  }

  function depositTier(deposit) {
    for (var i = 0; i < HUG_RATE_TIERS.length; i++) {
      if (deposit <= HUG_RATE_TIERS[i].max) return HUG_RATE_TIERS[i];
    }
    return HUG_RATE_TIERS[HUG_RATE_TIERS.length - 1];
  }

  /* -------------------------------------------------- HUG 반환보증 계산 */

  function hugFeeRate(deposit, isApartment, debtRatio) {
    var tier = depositTier(deposit);
    var row = isApartment ? tier.apt : tier.etc;
    return row[debtTierIndex(debtRatio)];
  }

  /**
   * HUG 전세보증금반환보증 가입 가능 여부 · 보증한도 · 보증료
   * @param {object} input region('capital'|'other'), isApartment, price, seniorDebt,
   *                       deposit, monthlyRent, months, discountRate(%), detachedMulti
   */
  function hugGuarantee(input) {
    input = input || {};
    var region = input.region === 'other' ? 'other' : 'capital';
    var isApartment = input.isApartment !== false;
    var price = Math.max(0, num(input.price));
    var senior = Math.max(0, num(input.seniorDebt));
    var deposit = Math.max(0, num(input.deposit));
    var monthlyRent = Math.max(0, num(input.monthlyRent));
    var months = clamp(num(input.months) || 24, 1, 120);
    var discountRate = clamp(num(input.discountRate), 0, 100) / 100;
    var detachedMulti = !!input.detachedMulti;

    var convertedDeposit = deposit + monthlyRent * 12 / HUG_CONVERSION_RATE;
    var houseValue = price * 0.9;                       // 주택가액 = 주택가격 × 담보인정비율 90%
    var debtRatio = houseValue > 0 ? (senior + convertedDeposit) / houseValue : null;
    var limit = Math.max(0, houseValue - senior);       // 보증한도 = 주택가액 − 선순위채권
    var rate = debtRatio === null ? null : hugFeeRate(convertedDeposit, isApartment, debtRatio);
    var days = daysOfMonths(months);
    var surcharge = houseValue > 0 && senior > houseValue * 0.5; // 선순위채권이 주택가액 50% 초과 시 10% 할증
    var baseFee = rate === null ? 0 : convertedDeposit * (rate / 100) * days / 365;
    var feeBeforeDiscount = baseFee * (surcharge ? 1.1 : 1);
    var fee = Math.round(feeBeforeDiscount * (1 - discountRate));

    var problems = [];
    if (price <= 0) problems.push('주택가격(KB시세 등 HUG 산정 기준)을 입력해 주세요.');
    if (deposit <= 0) problems.push('전세보증금을 입력해 주세요.');
    if (convertedDeposit > HUG_DEPOSIT_CAP[region]) {
      problems.push('보증금이 ' + (region === 'capital' ? '수도권 7억원' : '그 외 지역 5억원') +
        ' 한도를 넘습니다' + (monthlyRent > 0 ? ' (보증부 월세는 전월세전환율 6.5%로 환산)' : '') + '.');
    }
    if (houseValue > 0 && senior > houseValue * 0.6) {
      problems.push('선순위채권이 주택가액(주택가격 × 90%)의 60%를 넘습니다.');
    }
    if (houseValue > 0 && senior + convertedDeposit > houseValue) {
      problems.push('선순위채권과 보증금의 합계가 주택가액(주택가격 × 90%)을 넘습니다. 보증한도를 초과합니다.');
    }
    if (detachedMulti && houseValue > 0 && senior + convertedDeposit > houseValue * 0.8) {
      problems.push('단독·다중·다가구주택은 선순위채권과 다른 세입자 보증금을 합쳐 주택가액의 80% 이내여야 합니다.');
    }

    return {
      region: region,
      isApartment: isApartment,
      convertedDeposit: convertedDeposit,
      houseValue: houseValue,
      debtRatio: debtRatio,
      limit: limit,
      rate: rate,
      months: months,
      days: days,
      surcharge: surcharge,
      discountRate: discountRate,
      baseFee: baseFee,
      feeBeforeDiscount: feeBeforeDiscount,
      fee: fee,
      monthlyFee: fee / months,
      eligible: problems.length === 0,
      problems: problems
    };
  }

  /* -------------------------------------------- 전세 vs 월세 비교 계산 */

  /**
   * 두 옵션의 연간 주거비용 비교
   *  전세: 대출이자 + 대출보증료 + 보증금반환보증료 + 자기자본 기회비용
   *  월세: 월세 + 보증금 기회비용 − 월세 세액공제
   */
  function jeonseVsWolse(input) {
    input = input || {};
    var jeonseDeposit = Math.max(0, num(input.jeonseDeposit));
    var loanRaw = Math.max(0, num(input.loan));
    var loan = Math.min(loanRaw, jeonseDeposit);
    var loanOverflow = loanRaw > jeonseDeposit;
    var loanRate = num(input.loanRate) / 100;
    var altRate = num(input.altRate) / 100;
    var loanFeeRate = num(input.loanFeeRate) / 100;
    var includeReturn = input.includeReturn !== false;
    var returnFeeRate = num(input.returnFeeRate) / 100;
    var wolseDeposit = Math.max(0, num(input.wolseDeposit));
    var monthlyRent = Math.max(0, num(input.monthlyRent));
    var taxRate = clamp(num(input.taxCreditRate), 0, 100) / 100;
    var years = clamp(num(input.years) || 2, 0.5, 10);

    var jeonse = {
      interest: loan * loanRate,
      loanFee: loan * loanFeeRate,
      returnFee: includeReturn ? jeonseDeposit * returnFeeRate : 0,
      opportunity: (jeonseDeposit - loan) * altRate,
      equity: jeonseDeposit - loan
    };
    jeonse.total = jeonse.interest + jeonse.loanFee + jeonse.returnFee + jeonse.opportunity;

    var annualRent = monthlyRent * 12;
    var taxCredit = Math.min(annualRent, TAX_CREDIT_CAP) * taxRate;
    var wolse = {
      rent: annualRent,
      opportunity: wolseDeposit * altRate,
      taxCredit: taxCredit,
      equity: wolseDeposit
    };
    wolse.total = wolse.rent + wolse.opportunity - wolse.taxCredit;

    var diff = jeonse.total - wolse.total; // >0 이면 월세가 유리
    var empty = jeonseDeposit <= 0 && wolseDeposit <= 0 && monthlyRent <= 0;

    return {
      empty: empty,
      years: years,
      jeonse: jeonse,
      wolse: wolse,
      diffAnnual: diff,
      diffMonthly: diff / 12,
      diffCumulative: diff * years,
      cheaper: Math.abs(diff) < 10000 ? 'same' : (diff > 0 ? 'wolse' : 'jeonse'),
      breakEvenMonthlyRent: breakEvenMonthlyRent({
        jeonseTotal: jeonse.total,
        wolseOpportunity: wolse.opportunity,
        taxRate: taxRate
      }),
      loanOverflow: loanOverflow
    };
  }

  /** 월세가 같아지는 손익분기 월세 (원/월) */
  function breakEvenMonthlyRent(o) {
    var t = o.taxRate || 0;
    var base = (o.jeonseTotal - o.wolseOpportunity) / (12 * (1 - t));
    if (isFinite(base) && base * 12 <= TAX_CREDIT_CAP) return Math.max(0, base);
    return Math.max(0, (o.jeonseTotal + t * TAX_CREDIT_CAP - o.wolseOpportunity) / 12);
  }

  /* ------------------------------------------- 전세대출 이자 · 보증료 */

  function hfBaseRate(deposit) {
    for (var i = 0; i < HF_BASE_RATE.length; i++) {
      if (deposit <= HF_BASE_RATE[i].max) return HF_BASE_RATE[i].rate;
    }
    return HF_BASE_RATE[HF_BASE_RATE.length - 1].rate;
  }

  /**
   * 전세자금대출 월 이자 · 보증료 (만기일시상환 가정)
   * agency: 'hug'(전세금안심대출보증) | 'hf'(일반전세자금보증) | 'custom'
   */
  function loanCosts(input) {
    input = input || {};
    var loan = Math.max(0, num(input.loan));
    var deposit = Math.max(0, num(input.deposit));
    var rate = num(input.rate) / 100;
    var months = clamp(num(input.months) || 24, 1, 120);
    var agency = input.agency === 'hf' || input.agency === 'custom' ? input.agency : 'hug';
    var ratio = clamp(num(input.guaranteeRatio) || 80, 1, 100) / 100;
    var days = daysOfMonths(months);

    var monthlyInterest = loan * rate / 12;
    var totalInterest = monthlyInterest * months;

    var feeRatePct = 0;
    var feeBase = loan;
    if (agency === 'hug') {
      feeRatePct = HUG_LOAN_SPECIAL_FEE_RATE;
      feeBase = loan * ratio;
    } else if (agency === 'hf') {
      feeRatePct = hfBaseRate(deposit);
    } else {
      feeRatePct = Math.max(0, num(input.customRate));
    }
    var fee = feeBase * (feeRatePct / 100) * days / 365;

    return {
      agency: agency,
      loan: loan,
      months: months,
      monthlyInterest: monthlyInterest,
      totalInterest: totalInterest,
      feeRatePct: feeRatePct,
      feeBase: feeBase,
      fee: fee,
      monthlyFee: fee / months,
      monthlyBurden: monthlyInterest + fee / months,
      total: totalInterest + fee
    };
  }

  /* ------------------------------------------------------------ 표시 형식 */

  function formatWon(n) {
    var v = Math.round(num(n));
    return v.toLocaleString('ko-KR') + '원';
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
    var v = Math.round(num(n) / 10000);
    return v.toLocaleString('ko-KR') + '만원';
  }

  function formatPercent(v, digits) {
    var d = typeof digits === 'number' ? digits : 3;
    return (Math.round(num(v) * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d) + '%';
  }

  var api = {
    TAX_CREDIT_CAP: TAX_CREDIT_CAP,
    HUG_RATE_TIERS: HUG_RATE_TIERS,
    HUG_DEPOSIT_CAP: HUG_DEPOSIT_CAP,
    HUG_CONVERSION_RATE: HUG_CONVERSION_RATE,
    HUG_LOAN_SPECIAL_FEE_RATE: HUG_LOAN_SPECIAL_FEE_RATE,
    HF_BASE_RATE: HF_BASE_RATE,
    hugFeeRate: hugFeeRate,
    hugGuarantee: hugGuarantee,
    jeonseVsWolse: jeonseVsWolse,
    breakEvenMonthlyRent: breakEvenMonthlyRent,
    loanCosts: loanCosts,
    hfBaseRate: hfBaseRate,
    daysOfMonths: daysOfMonths,
    formatWon: formatWon,
    formatKorean: formatKorean,
    formatManwon: formatManwon,
    formatPercent: formatPercent
  };

  global.JeonseCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
