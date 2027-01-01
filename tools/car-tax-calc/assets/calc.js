/* =========================================================================
   자동차세 · 1월 연납 할인 · 전기차 세금 계산기 — 계산 엔진 (순수 함수)
   근거(전기차 취득세는 2027년 1월 1일 시행 개정 반영):
   - 지방세법 [시행 2026. 7. 1.] 제127조(과세표준과 세율)
     · 비영업용 승용차: 1,000cc 이하 80원/cc, 1,600cc 이하 140원/cc, 1,600cc 초과 200원/cc
     · 차령 3년 이상: 각 기분세액 = A/2 − (A/2 × 5/100)(n−2), n은 12년 초과 시 12년
     · 그 밖의 승용자동차(전기·수소): 비영업용 연 100,000원 (영업용 20,000원)
   - 지방세법 제151조 제1항 제7호: 비영업용 승용차 자동차세의 30% = 지방교육세
     (기분세액마다 10원 미만 절사)
   - 지방세법 제128조 제3항·제4항, 시행령 제125조 제6항: 연납 공제 이자율 5%
     · 1월: 연세액 × (2.1~12.31 일수)/365(윤년 366) × 5%
     · 3월: 연세액 × 275/365 × 5%
     · 6월: 제2기분 세액 × 5%
     · 9월: 제2기분 세액 × 92/184 × 5%
     · 연세액 10만원 이하 자동차세: 6월 일괄 부과 시 제2기분 세액 × 5% 공제
   - 지방세법 시행령 제122조②: 차령 = 기산일이 1~6월이면 과세연도 − 기산연도 + 1,
     7~12월이면 제1기분 = 과세연도 − 기산연도, 제2기분 = 과세연도 − 기산연도 + 1
   - 지방세법 제12조 제1항 제2호: 비영업용 승용차 취득세 7%, 경자동차 4%
     (자동차 취득세에는 지방교육세·농어촌특별세 없음 — 제150조 제1호)
   - 지방세특례제한법 제66조④, 법률 제22178호 부칙 제1조·제4조(2027.1.1 시행)
     같은 조 ⑤: 수소전기차 140만원 공제(2027. 12. 31.까지)
     같은 조 ③: 하이브리드 40만원 감면은 2024. 12. 31. 종료
     제67조①: 경형자동차 취득세 75만원 감면(2027. 12. 31.까지)
   ========================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CarTaxCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var BASIS = {
    year: 2027,
    taxYearDefault: 2027,
    ccRates: [
      { max: 1000, rate: 80, label: '1,000cc 이하' },
      { max: 1600, rate: 140, label: '1,600cc 이하' },
      { max: 999999, rate: 200, label: '1,600cc 초과' }
    ],
    eduRate: 0.30,
    evAnnualTax: 100000,
    dep: { startYear: 3, stepRate: 0.05, maxYear: 12, maxRate: 0.50 },
    prepay: {
      rate: 0.05,
      janDays: 334,      // 2월 1일 ~ 12월 31일 (평년)
      janDaysLeap: 335,  // 윤년
      marDays: 275,      // 4월 1일 ~ 12월 31일
      sepDays: 92,       // 10월 1일 ~ 12월 31일
      sepBase: 184       // 7월 1일 ~ 12월 31일
    },
    acq: {
      rateNormal: 0.07,
      rateCompact: 0.04,
      evCreditByYear: { 2026: 1400000, 2027: 900000, 2028: 700000, 2029: 700000 },
      hydrogenCredit: 1400000,
      hydrogenCreditUntil: 2027,
      compactCredit: 750000,
      compactCreditUntil: 2027,
      hybridCredit: 0,
      hybridCreditUntil: 2024
    },
    presets: [
      { cc: 998, label: '경차 998cc' },
      { cc: 1598, label: '준중형 1,598cc' },
      { cc: 1999, label: '중형 1,999cc' },
      { cc: 2497, label: '대형 2,497cc' },
      { cc: 3342, label: '대형 3,342cc' }
    ]
  };

  /* ------------------------------------------------------------- 도우미 */

  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function int(v) { return Math.round(num(v)); }
  function floor10(x) { return Math.floor((num(x) + 1e-7) / 10) * 10; }
  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
  function daysInYear(y) { return isLeap(y) ? 366 : 365; }
  function janDays(y) { return isLeap(y) ? BASIS.prepay.janDaysLeap : BASIS.prepay.janDays; }

  function januaryDiscount(tax, year) {
    return floor10(tax * janDays(year) / daysInYear(year) * BASIS.prepay.rate);
  }

  function ccRate(cc) {
    var c = num(cc);
    for (var i = 0; i < BASIS.ccRates.length; i++) {
      if (c <= BASIS.ccRates[i].max) return BASIS.ccRates[i].rate;
    }
    return BASIS.ccRates[BASIS.ccRates.length - 1].rate;
  }

  function ccBracket(cc) {
    var c = num(cc);
    for (var i = 0; i < BASIS.ccRates.length; i++) {
      if (c <= BASIS.ccRates[i].max) return BASIS.ccRates[i].label;
    }
    return BASIS.ccRates[BASIS.ccRates.length - 1].label;
  }

  function depRate(n) {
    var k = int(n);
    if (k >= BASIS.dep.maxYear) return BASIS.dep.maxRate;
    if (k >= BASIS.dep.startYear) return BASIS.dep.stepRate * (k - 2);
    return 0;
  }

  /** 비영업용 승용차 1기분 세액 = A/2 − (A/2 × 5%)(n−2), n은 3년 이상일 때만 경감 */
  function perInstallment(A, n) {
    var half = num(A) / 2;
    var k = int(n);
    if (k >= BASIS.dep.startYear) {
      if (k > BASIS.dep.maxYear) k = BASIS.dep.maxYear;
      return floor10(half - (half * BASIS.dep.stepRate) * (k - 2));
    }
    return floor10(half);
  }

  function kindName(kind) {
    if (kind === 'ev') return '전기·수소차';
    if (kind === 'hybrid') return '하이브리드';
    return '일반 승용(가솔린·디젤·LPG)';
  }

  /* ------------------------------------------------------------- 프로필 */

  function normalizeProfile(p) {
    p = p || {};
    var taxYear = int(p.taxYear) || BASIS.taxYearDefault;
    if (taxYear < 2000 || taxYear > 2100) taxYear = BASIS.taxYearDefault;
    var regYear = int(p.regYear) || (taxYear - 4);
    if (regYear > taxYear) regYear = taxYear;
    if (regYear < 1980) regYear = 1980;
    var regMonth = int(p.regMonth) || 1;
    if (regMonth < 1) regMonth = 1;
    if (regMonth > 12) regMonth = 12;
    var kind = p.kind === 'ev' ? 'ev' : (p.kind === 'hybrid' ? 'hybrid' : 'ice');
    var cc = int(p.cc);
    if (kind === 'ev') {
      cc = 0;
    } else {
      if (!(cc > 0)) cc = 1998;
      if (cc < 500) cc = 500;
      if (cc > 10000) cc = 10000;
    }
    return { kind: kind, cc: cc, regYear: regYear, regMonth: regMonth, taxYear: taxYear };
  }

  /* ------------------------------------------------ 1. 자동차세 · 연납 */

  /**
   * 연간 자동차세(지방교육세 포함)와 기분세액을 계산한다.
   * 전기·수소차는 「그 밖의 승용자동차」 정액 100,000원 + 지방교육세 30% = 130,000원,
   * 차령 경감 없음(제127조 제1항 제3호는 제2호의 경감 대상이 아님).
   */
  function annualTax(profile) {
    var q = normalizeProfile(profile);
    if (q.kind === 'ev') {
      var qEv = floor10(BASIS.evAnnualTax / 2);
      var eduEv = floor10(qEv * BASIS.eduRate);
      return {
        profile: q, kind: 'ev', isEv: true, cc: 0, A: BASIS.evAnnualTax, rate: 0, rateLabel: '정액',
        bracket: '그 밖의 승용자동차(전기·수소)',
        n1: 0, n2: 0, dep1: 0, dep2: 0,
        q1: qEv, q2: qEv, tax: qEv * 2, edu1: eduEv, edu2: eduEv, edu: eduEv * 2,
        total: qEv * 2 + eduEv * 2, regH1: true
      };
    }
    var rate = ccRate(q.cc);
    var A = q.cc * rate;
    var n1, n2;
    if (q.regMonth <= 6) {
      n1 = q.taxYear - q.regYear + 1;
      n2 = n1;
    } else {
      n1 = q.taxYear - q.regYear;
      n2 = n1 + 1;
    }
    if (n1 < 1) n1 = 1;
    if (n2 < 1) n2 = 1;
    var q1 = perInstallment(A, n1);
    var q2 = perInstallment(A, n2);
    var edu1 = floor10(q1 * BASIS.eduRate);
    var edu2 = floor10(q2 * BASIS.eduRate);
    return {
      profile: q, kind: q.kind, isEv: false, cc: q.cc, A: A, rate: rate, rateLabel: rate + '원/cc',
      bracket: ccBracket(q.cc),
      n1: n1, n2: n2, dep1: depRate(n1), dep2: depRate(n2),
      q1: q1, q2: q2, tax: q1 + q2, edu1: edu1, edu2: edu2, edu: edu1 + edu2,
      total: q1 + q2 + edu1 + edu2, regH1: q.regMonth <= 6
    };
  }

  /**
   * 연납 시기별 납부액. 1월·3월은 연세액, 6월·9월은 제2기분 세액이 공제 기준이다.
   * 지방교육세는 공제 후 자동차세액의 30% (기분별 10원 미만 절사).
   */
  function prepayTable(info) {
    var ty = info.profile.taxYear;
    var days = daysInYear(ty);
    var rate = BASIS.prepay.rate;
    var defs = [
      { key: 'jan', label: '1월 연납', period: '1월 16~31일', full: true,
        discount: januaryDiscount(info.tax, ty) },
      { key: 'mar', label: '3월 연납', period: '3월 16~31일', full: true,
        discount: floor10(info.tax * BASIS.prepay.marDays / days * rate) },
      { key: 'jun', label: '6월 연납', period: '6월 16~30일', full: false,
        discount: floor10(info.q2 * rate) },
      { key: 'sep', label: '9월 연납', period: '9월 16~30일', full: false,
        discount: floor10(info.q2 * BASIS.prepay.sepDays / BASIS.prepay.sepBase * rate) },
      { key: 'split', label: '분납(6·12월)', period: '6월·12월 각 1/2', full: false,
        discount: 0 }
    ];
    var rows = defs.map(function (d) {
      var tax, edu, total;
      if (d.full) {
        tax = info.tax - d.discount;
        edu = floor10(tax * BASIS.eduRate);
        total = tax + edu;
      } else {
        var q2After = info.q2 - d.discount;
        var e2 = floor10(q2After * BASIS.eduRate);
        tax = info.tax - d.discount;
        edu = info.edu1 + e2;
        total = info.q1 + info.edu1 + q2After + e2;
      }
      var saving = info.total - total;
      return {
        key: d.key, label: d.label, period: d.period, discount: d.discount,
        tax: tax, edu: edu, total: total, saving: saving,
        savingPct: info.total > 0 ? saving / info.total : 0
      };
    });
    var autoJune = null;
    if (info.tax <= 100000) {
      var dJune = floor10(info.q2 * rate);
      var tJune = info.tax - dJune;
      var eJune = floor10(tJune * BASIS.eduRate);
      autoJune = { discount: dJune, tax: tJune, edu: eJune, total: tJune + eJune,
        saving: info.total - (tJune + eJune) };
    }
    return { baseline: info.total, rows: rows, autoJune: autoJune };
  }

  /* ------------------------------------- 2. 배기량·차령별 10년 비교 */

  function evYearValues(taxYear) {
    var q = floor10(BASIS.evAnnualTax / 2);
    var edu = floor10(q * BASIS.eduRate) * 2;
    var annual = q * 2 + edu;
    var discount = januaryDiscount(BASIS.evAnnualTax, taxYear);
    var after = BASIS.evAnnualTax - discount;
    var pay = after + floor10(after * BASIS.eduRate);
    return { annual: annual, prepay: pay, saving: annual - pay };
  }

  /**
   * 신차(차령 1년차)부터 N년 보유 시 내연차 vs 전기차 누적 자동차세.
   * 기산일이 1~6월인 차량(차령 = 보유 연차)을 가정한다. 전기차는 차령 경감 없음.
   */
  function tenYear(opts) {
    opts = opts || {};
    var years = int(opts.years) || 10;
    if (years < 1) years = 1;
    if (years > 20) years = 20;
    var taxYear = int(opts.taxYear) || BASIS.taxYearDefault;
    var cc = int(opts.cc);
    if (!(cc > 0)) cc = 1998;
    if (cc < 500) cc = 500;
    if (cc > 10000) cc = 10000;
    var A = cc * ccRate(cc);
    var rows = [];
    var iceAnnualSum = 0, icePrepaySum = 0, evAnnualSum = 0, evPrepaySum = 0;
    for (var k = 1; k <= years; k++) {
      var year = taxYear + k - 1;
      var ev = evYearValues(year);
      var q = perInstallment(A, k);
      var tax = q * 2;
      var edu = floor10(q * BASIS.eduRate) * 2;
      var annual = tax + edu;
      var discount = januaryDiscount(tax, year);
      var after = tax - discount;
      var pay = after + floor10(after * BASIS.eduRate);
      iceAnnualSum += annual;
      icePrepaySum += pay;
      evAnnualSum += ev.annual;
      evPrepaySum += ev.prepay;
      rows.push({
        year: k, dep: depRate(k), q: q, tax: tax, edu: edu, annual: annual,
        discount: discount, prepay: pay, prepaySaving: annual - pay,
        evAnnual: ev.annual, evPrepay: ev.prepay,
        diffAnnual: annual - ev.annual, diffPrepay: pay - ev.prepay
      });
    }
    return {
      years: years, taxYear: taxYear, cc: cc, A: A, rows: rows,
      iceAnnual: iceAnnualSum, icePrepay: icePrepaySum, icePrepaySaving: iceAnnualSum - icePrepaySum,
      evAnnual: evAnnualSum, evPrepay: evPrepaySum, evPrepaySaving: evAnnualSum - evPrepaySum,
      diffAnnual: iceAnnualSum - evAnnualSum, diffPrepay: icePrepaySum - evPrepaySum
    };
  }

  function tenYearPresets(opts) {
    opts = opts || {};
    var years = int(opts.years) || 10;
    if (years < 1) years = 1;
    if (years > 20) years = 20;
    var taxYear = int(opts.taxYear) || BASIS.taxYearDefault;
    // The electric baseline is identical for every preset, including leap years.
    var evAnnual = 0, evPrepay = 0;
    for (var i = 0; i < years; i++) {
      var ev = evYearValues(taxYear + i);
      evAnnual += ev.annual;
      evPrepay += ev.prepay;
    }
    var rows = BASIS.presets.map(function (p) {
      var r = tenYear({ cc: p.cc, years: years, taxYear: taxYear });
      return {
        cc: p.cc, label: p.label, rate: ccRate(p.cc),
        iceAnnual: r.iceAnnual, icePrepay: r.icePrepay, icePrepaySaving: r.icePrepaySaving,
        evAnnual: evAnnual, evPrepay: evPrepay,
        diffAnnual: r.iceAnnual - evAnnual, diffPrepay: r.icePrepay - evPrepay
      };
    });
    return { years: years, taxYear: taxYear, evAnnual: evAnnual, evPrepay: evPrepay,
      evPrepaySaving: evAnnual - evPrepay, rows: rows };
  }

  /* ------------------------------------------- 3. 신차·중고차 취득세 */

  /**
   * 비영업용 승용차 취득세.
   * - 신차: 과세표준 = 부가세 포함 가격 × 10/11 (부가가치세 제외, 원 미만 버림)
   * - 중고차: 과세표준 = max(취득가격, 시가표준액)
   * - 세율: 일반 승용 7% / 경차 4% (지방세법 제12조 제1항 제2호)
   * - 감면: 취득 당시 고시된 전기차는 납세의무 성립 연도별 한도 적용(미지정 시 적격 가정).
   *         수소 140만원(2027.12.31까지),
   *         경차 75만원(2027.12.31까지), 하이브리드 종료(2024.12.31)
   */
  function acquisition(params) {
    params = params || {};
    var type = params.type === 'used' ? 'used' : 'new';
    var kind = ['compact', 'ev', 'hydrogen', 'hybrid'].indexOf(params.kind) >= 0 ? params.kind : 'normal';
    var year = int(params.year) || BASIS.year;
    if (year < 2000 || year > 2100) year = BASIS.year;
    var price = Math.max(0, int(params.price));
    var market = Math.max(0, int(params.marketPrice));
    var rate = kind === 'compact' ? BASIS.acq.rateCompact : BASIS.acq.rateNormal;
    var base;
    if (type === 'new') {
      base = Math.floor(price * 10 / 11 + 1e-7);
    } else {
      base = Math.max(price, market);
    }
    var tax = floor10(base * rate);
    var limit = 0;
    var creditReason;
    if (kind === 'ev') {
      if (params.evEligible === false) {
        creditReason = '취득일 현재 감면 대상 고시 차량이 아니므로 미적용';
      } else if (year > 2029) {
        creditReason = year + '년 전기차 감면은 법령 재확인 필요 · 감면 전 금액 표시';
      } else {
        // Preserve the pre-2027 calculation for legacy callers.
        limit = BASIS.acq.evCreditByYear[Math.max(year, 2026)];
        creditReason = year + '년 고시 대상 전기차 · 최대 ' + (limit / 10000) +
          '만원 감면 (지방세특례제한법 제66조④)';
      }
    } else if (kind === 'hydrogen') {
      if (year <= BASIS.acq.hydrogenCreditUntil) {
        limit = BASIS.acq.hydrogenCredit;
        creditReason = '수소전기차 취득세 140만원 공제 (제66조⑤, 2027.12.31까지)';
      } else {
        creditReason = '수소전기차 취득세 감면 일몰(2027.12.31)';
      }
    } else if (kind === 'compact') {
      if (year <= BASIS.acq.compactCreditUntil) {
        limit = BASIS.acq.compactCredit;
        creditReason = '경형자동차 취득세 75만원 감면 (제67조①, 2027.12.31까지)';
      } else {
        creditReason = '경형자동차 취득세 감면 일몰(2027.12.31)';
      }
    } else if (kind === 'hybrid') {
      creditReason = '하이브리드 취득세 감면은 2024.12.31 종료 — 해당 없음';
    } else {
      creditReason = '해당 감면 없음';
    }
    var credit = Math.min(limit, tax);
    var final = tax - credit;
    return {
      type: type, kind: kind, year: year, price: price, market: market, base: base,
      rate: rate, tax: tax, creditLimit: limit, credit: credit, final: final,
      creditReason: creditReason,
      baseNote: type === 'new'
        ? '신차 과세표준 = 부가세 포함 가격 × 10/11 (부가가치세 제외, 원 미만 버림)'
        : '중고차 과세표준 = max(거래가격, 시가표준액)'
    };
  }

  function acquisitionGrid(params) {
    params = params || {};
    var year = int(params.year) || BASIS.year;
    var prices = [15000000, 20000000, 30000000, 40000000, 50000000];
    return prices.map(function (p) {
      return {
        price: p,
        normal: acquisition({ type: 'new', kind: 'normal', price: p, year: year }).final,
        ev: acquisition({ type: 'new', kind: 'ev', price: p, year: year, evEligible: params.evEligible }).final,
        compact: acquisition({ type: 'new', kind: 'compact', price: p, year: year }).final
      };
    });
  }

  return {
    BASIS: BASIS,
    floor10: floor10,
    isLeap: isLeap,
    daysInYear: daysInYear,
    ccRate: ccRate,
    ccBracket: ccBracket,
    depRate: depRate,
    perInstallment: perInstallment,
    kindName: kindName,
    normalizeProfile: normalizeProfile,
    annualTax: annualTax,
    prepayTable: prepayTable,
    tenYear: tenYear,
    tenYearPresets: tenYearPresets,
    acquisition: acquisition,
    acquisitionGrid: acquisitionGrid
  };
});
