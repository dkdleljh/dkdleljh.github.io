/*!
 * 대출 갈아타기 · 중도상환수수료 손익분기 계산기 — 계산 엔진
 * 순수 함수만 담는다. DOM에 의존하지 않으므로 그대로 테스트할 수 있다.
 *
 * 기준 (2026년 12월 확인)
 *  - 중도상환수수료: 「금융소비자 보호에 관한 법률」 제20조제1항제4호나목
 *    · 원칙적으로 부과 금지, 대출일부터 3년 이내 상환에만 부과 가능
 *    · 2025. 1. 13.부터 실비용(기회비용·행정·모집비용) 범위 안에서만 부과
 *      (금융위원회 「금융소비자보호 감독규정」 개정, 2024. 7. 10. 의결)
 *    · 계산식: 중도상환원금 × 수수료율 × (잔존일수 ÷ 대출기간)
 *      대출기간이 3년을 넘으면 '대출일로부터 3년째 되는 날'을 만기로 간주한다.
 *      (KB국민은행 금리·수수료 공시의 산정 기준)
 *    · 수수료율은 신규·대환 약정 시점 기준으로 정해지고, 이후 금리·담보 변경으로
 *      바뀌지 않는다. 2025. 1. 12. 이전에 체결한 대출은 그때의 높은 수수료율이 유지된다.
 *  - 2025. 1. 13. 시행 은행권 평균 수수료율(금융위 보도자료)
 *      주담대 고정 1.43% → 0.56% / 변동 1.25% → 0.55%
 *      기타담보(보증서·전세) 고정 1.09% → 0.45% / 변동 0.95% → 0.40%
 *      신용대출 고정 0.95% → 0.12% / 변동 0.83% → 0.11%
 *  - 인지세: 인지세법 제3조, 금융·보험기관과의 금전소비대차 증서
 *      기재금액 5천만원 이하 비과세, 5천만원 초과~1억원 이하 7만원,
 *      1억원 초과~10억원 이하 15만원, 10억원 초과 35만원 (문서 1통 기준)
 *      대출 약정서는 은행과 차주가 절반씩 부담하는 것이 일반적이다.
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var DAYS_PER_YEAR = 365;
  var LAW_EXEMPT_MONTHS = 36; // 금소법상 3년

  var METHODS = [
    { key: 'equal', label: '원리금균등' },
    { key: 'principal', label: '원금균등' },
    { key: 'bullet', label: '만기일시' }
  ];

  // 2025. 1. 13. 실비 개편 이후 공시된 업권 평균 수수료율. 은행별·연도별로 다시 산정된다.
  var FEE_PRESETS = [
    { key: 'bank-mortgage-fixed', label: '은행 주담대 고정금리 — 평균 0.56%', rate: 0.56 },
    { key: 'bank-mortgage-float', label: '은행 주담대 변동금리 — 평균 0.55%', rate: 0.55 },
    { key: 'bank-other-float', label: '은행 기타 담보(보증서·전세) 변동 — 평균 0.40%', rate: 0.40 },
    { key: 'bank-credit-float', label: '은행 신용대출 변동금리 — 평균 0.11%', rate: 0.11 },
    { key: 'bank-credit-fixed', label: '은행 신용대출 고정금리 — 평균 0.12%', rate: 0.12 },
    { key: 'savings-mortgage-fixed', label: '저축은행 주담대 고정 — 평균 1.24%', rate: 1.24 },
    { key: 'savings-credit-float', label: '저축은행 신용대출 변동 — 평균 1.33%', rate: 1.33 },
    { key: 'cu-mortgage-fixed', label: '신협 주담대 고정 — 평균 0.45%', rate: 0.45 },
    { key: 'insurance-mortgage-fixed', label: '보험사 주담대 고정 — 평균 1.10%', rate: 1.10 },
    { key: 'legacy-mortgage-fixed', label: '2025.1.12 이전 체결 주담대 고정 — 1.40%', rate: 1.40 },
    { key: 'legacy-mortgage-float', label: '2025.1.12 이전 체결 주담대 변동 — 1.20%', rate: 1.20 },
    { key: 'legacy-credit-fixed', label: '2025.1.12 이전 체결 신용대출 고정 — 0.70%', rate: 0.70 },
    { key: 'custom', label: '직접 입력', rate: null }
  ];

  var DELTAS = [0.3, 0.5, 0.7, 1.0, 1.5, 2.0];

  /* -------------------------------------------------------------- 유틸리티 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) {
    var n = num(v);
    if (n < lo) return lo;
    if (n > hi) return hi;
    return n;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function toDate(v) {
    if (!v) return null;
    if (v instanceof Date) {
      return isNaN(v.getTime()) ? null : new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()));
    }
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(v).trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var date = new Date(Date.UTC(y, mo - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
    return date;
  }

  function fmtDate(date) {
    if (!date) return '';
    return date.getUTCFullYear() + '-' + pad2(date.getUTCMonth() + 1) + '-' + pad2(date.getUTCDate());
  }

  function dayDiff(from, to) {
    if (!from || !to) return 0;
    return Math.round((to.getTime() - from.getTime()) / 86400000);
  }

  /* ------------------------------------------------------- 인지세·수수료 */

  // 인지세법 제3조 — 금융기관 금전소비대차 증서의 문서 1통당 세액
  function stampTaxTotal(amount) {
    var a = Math.max(0, num(amount));
    if (a <= 50000000) return 0;          // 5천만원 이하 비과세
    if (a <= 100000000) return 70000;     // 5천만원 초과 ~ 1억원 이하
    if (a <= 1000000000) return 150000;   // 1억원 초과 ~ 10억원 이하
    return 350000;                        // 10억원 초과
  }

  // 대출 약정서는 은행과 차주가 50%씩 부담하는 것이 일반적
  function stampTaxBorrower(amount) {
    return Math.round(stampTaxTotal(amount) / 2);
  }

  // 수수료율은 대출일로부터 면제기간(기본 3년)까지만 적용된다.
  function effectiveTermDays(termDays, exemptionMonths) {
    var term = Math.max(0, num(termDays));
    var exempt = exemptionMonths === undefined || exemptionMonths === null
      ? LAW_EXEMPT_MONTHS : Math.max(0, num(exemptionMonths));
    if (exempt <= 0) return term;
    return Math.min(term, Math.round(exempt / 12 * DAYS_PER_YEAR));
  }

  function earlyRepaymentFee(opt) {
    opt = opt || {};
    var balance = Math.max(0, num(opt.balance));
    var rate = Math.max(0, num(opt.feeRate));
    var termDays = Math.max(0, num(opt.termDays));
    var elapsedDays = Math.max(0, num(opt.elapsedDays));
    var effective = effectiveTermDays(termDays, opt.exemptionMonths);
    var out = {
      amount: 0,
      rate: rate,
      ratio: 0,
      effectiveDays: effective,
      elapsedDays: elapsedDays,
      remainingDays: 0,
      charged: false,
      reason: ''
    };
    if (!balance || !rate || !effective) {
      out.reason = !rate ? '수수료율 0%' : '대출기간 정보 없음';
      return out;
    }
    if (elapsedDays >= effective) {
      out.reason = '상환 시점이 수수료 부과기간을 지나 면제';
      return out;
    }
    out.charged = true;
    out.remainingDays = effective - elapsedDays;
    out.ratio = out.remainingDays / effective;
    out.amount = Math.round(balance * (rate / 100) * out.ratio);
    return out;
  }

  /* ------------------------------------------------------------ 상환 스케줄 */

  function schedule(opt) {
    opt = opt || {};
    var start = Math.max(0, num(opt.balance));
    var months = Math.max(1, Math.round(num(opt.months)));
    var rate = Math.max(0, num(opt.ratePct));
    var i = rate / 1200;
    var method = 'equal';
    if (opt.method === 'principal' || opt.method === 'bullet') method = opt.method;

    var out = {
      method: method,
      months: months,
      ratePct: rate,
      balance: start,
      rows: [],
      monthlyPayment: 0,
      firstPayment: 0,
      lastPayment: 0,
      totalInterest: 0,
      totalPrincipal: 0,
      totalPayment: 0
    };
    if (!start) return out;

    var fixedPay = 0;
    var principalFlat = start / months;
    if (method === 'equal') {
      fixedPay = i === 0 ? principalFlat : start * i / (1 - Math.pow(1 + i, -months));
    }

    var bal = start;
    var totalInterest = 0;
    var totalPrincipal = 0;
    for (var m = 1; m <= months; m++) {
      var interest = bal * i;
      var principal = 0;
      if (method === 'equal') {
        principal = m === months ? bal : Math.min(bal, Math.max(0, fixedPay - interest));
      } else if (method === 'principal') {
        principal = m === months ? bal : Math.min(bal, principalFlat);
      } else {
        principal = m === months ? bal : 0;
      }
      var payment = principal + interest;
      bal = Math.max(0, bal - principal);
      totalInterest += interest;
      totalPrincipal += principal;
      out.rows.push({
        month: m,
        payment: payment,
        principal: principal,
        interest: interest,
        balance: bal
      });
    }

    out.totalInterest = totalInterest;
    out.totalPrincipal = totalPrincipal;
    out.totalPayment = totalPrincipal + totalInterest;
    out.firstPayment = out.rows[0].payment;
    out.lastPayment = out.rows[out.rows.length - 1].payment;

    if (method === 'equal') out.monthlyPayment = fixedPay;
    else if (method === 'principal') out.monthlyPayment = out.firstPayment;
    else out.monthlyPayment = out.rows[0].interest; // 만기일시: 매달 이자만

    return out;
  }

  function cumulativeInterest(sched, month) {
    if (!sched || !sched.rows) return 0;
    var limit = Math.min(Math.max(0, Math.round(num(month))), sched.rows.length);
    var sum = 0;
    for (var k = 0; k < limit; k++) sum += sched.rows[k].interest;
    return sum;
  }

  /* --------------------------------------------------------- 대환 손익분기 */

  function refinance(opt) {
    opt = opt || {};
    var balance = Math.max(0, num(opt.balance));
    var months = Math.max(1, Math.round(num(opt.months)));
    var method = opt.method;
    var oldRate = Math.max(0, num(opt.oldRate));
    var newRate = Math.max(0, num(opt.newRate));

    var oldSched = schedule({ balance: balance, months: months, ratePct: oldRate, method: method });
    var newSched = schedule({ balance: balance, months: months, ratePct: newRate, method: method });

    var fee = earlyRepaymentFee({
      balance: balance,
      feeRate: opt.feeRate,
      termDays: opt.termDays,
      elapsedDays: opt.elapsedDays,
      exemptionMonths: opt.exemptionMonths
    });
    var stamp = opt.includeStamp === false ? 0 : stampTaxBorrower(balance);
    var extra = Math.max(0, num(opt.extraCosts));
    var costs = fee.amount + stamp + extra;

    var interestSaving = oldSched.totalInterest - newSched.totalInterest;
    var net = interestSaving - costs;
    var monthlyDiff = oldSched.monthlyPayment - newSched.monthlyPayment;

    var points = [];
    var oldCum = [];
    var newCum = [];
    var breakEven = null;
    var runningOld = 0;
    var runningNew = 0;
    for (var t = 1; t <= months; t++) {
      runningOld += oldSched.rows[t - 1] ? oldSched.rows[t - 1].interest : 0;
      runningNew += newSched.rows[t - 1] ? newSched.rows[t - 1].interest : 0;
      oldCum.push(runningOld);
      newCum.push(runningNew);
      var saved = runningOld - runningNew;
      var pointNet = saved - costs;
      points.push({ month: t, saved: saved, net: pointNet });
      if (breakEven === null && interestSaving > 0 && pointNet >= 0) breakEven = t;
    }

    function at(month) {
      var idx = Math.min(Math.max(1, month), months) - 1;
      return points[idx] || { month: 0, saved: 0, net: 0 };
    }

    var verdict = 'stay';
    if (newRate < oldRate && interestSaving > 0) {
      if (net <= 0 || breakEven === null) verdict = 'stay';
      else if (breakEven <= 12) verdict = 'switch-strong';
      else if (breakEven <= 24) verdict = 'switch';
      else verdict = 'switch-slow';
    }
    if (interestSaving > 0 && Math.abs(net) < 10000) verdict = 'tie';

    return {
      balance: balance,
      months: months,
      method: oldSched.method,
      oldRate: oldRate,
      newRate: newRate,
      old: {
        monthlyPayment: oldSched.monthlyPayment,
        firstPayment: oldSched.firstPayment,
        lastPayment: oldSched.lastPayment,
        totalInterest: oldSched.totalInterest
      },
      new: {
        monthlyPayment: newSched.monthlyPayment,
        firstPayment: newSched.firstPayment,
        lastPayment: newSched.lastPayment,
        totalInterest: newSched.totalInterest
      },
      monthlyDiff: monthlyDiff,
      interestSaving: interestSaving,
      fee: fee,
      stampTax: stamp,
      extraCosts: extra,
      costs: costs,
      net: net,
      breakEven: breakEven,
      at12: at(12),
      at24: at(24),
      atMaturity: at(months),
      points: points,
      oldCum: oldCum,
      newCum: newCum,
      verdict: verdict
    };
  }

  /* ------------------------------------------------- 금리 인하폭별 시뮬레이션 */

  function deltaSimulation(opt, deltas) {
    opt = opt || {};
    var list = deltas && deltas.length ? deltas : DELTAS;
    var oldRate = Math.max(0, num(opt.oldRate));
    var rows = [];
    for (var k = 0; k < list.length; k++) {
      var delta = Math.max(0, num(list[k]));
      var newRate = Math.max(0, oldRate - delta);
      var base = {
        balance: opt.balance,
        months: opt.months,
        method: opt.method,
        oldRate: oldRate,
        newRate: newRate,
        feeRate: opt.feeRate,
        termDays: opt.termDays,
        elapsedDays: opt.elapsedDays,
        exemptionMonths: opt.exemptionMonths,
        includeStamp: opt.includeStamp,
        extraCosts: opt.extraCosts
      };
      var r = refinance(base);
      rows.push({
        delta: delta,
        newRate: newRate,
        monthlyDiff: r.monthlyDiff,
        interestSaving: r.interestSaving,
        costs: r.costs,
        breakEven: r.breakEven,
        net: r.net,
        verdict: r.verdict
      });
    }
    return rows;
  }

  /* ------------------------------------------- 일부 중도상환 vs 전액 대환 */

  function partialVsRefinance(opt) {
    opt = opt || {};
    var balance = Math.max(0, num(opt.balance));
    var months = Math.max(1, Math.round(num(opt.months)));
    var method = opt.method;
    var oldRate = Math.max(0, num(opt.oldRate));
    var newRate = Math.max(0, num(opt.newRate));
    var cash = clamp(num(opt.cash), 0, balance);
    var includeStamp = opt.includeStamp !== false;
    var extra = Math.max(0, num(opt.extraCosts));

    var feeParams = {
      feeRate: opt.feeRate,
      termDays: opt.termDays,
      elapsedDays: opt.elapsedDays,
      exemptionMonths: opt.exemptionMonths
    };

    var baseSched = schedule({ balance: balance, months: months, ratePct: oldRate, method: method });
    var baseInterest = baseSched.totalInterest;

    // ① 여유자금으로 일부만 상환하고 나머지는 그대로 둔다.
    var partialSched = schedule({ balance: balance - cash, months: months, ratePct: oldRate, method: method });
    var partialFee = earlyRepaymentFee({
      balance: cash,
      feeRate: feeParams.feeRate,
      termDays: feeParams.termDays,
      elapsedDays: feeParams.elapsedDays,
      exemptionMonths: feeParams.exemptionMonths
    });
    var partialSaving = baseInterest - partialSched.totalInterest;
    var partialNet = partialSaving - partialFee.amount;

    // ② 전액을 새 금리로 대환한다.
    var refi = refinance({
      balance: balance,
      months: months,
      method: method,
      oldRate: oldRate,
      newRate: newRate,
      feeRate: opt.feeRate,
      termDays: opt.termDays,
      elapsedDays: opt.elapsedDays,
      exemptionMonths: opt.exemptionMonths,
      includeStamp: includeStamp,
      extraCosts: extra
    });

    // ③ 여유자금으로 일부 갚고, 남은 잔액을 새 금리로 대환한다.
    var bothSched = schedule({ balance: balance - cash, months: months, ratePct: newRate, method: method });
    var bothFee = earlyRepaymentFee({
      balance: balance,
      feeRate: feeParams.feeRate,
      termDays: feeParams.termDays,
      elapsedDays: feeParams.elapsedDays,
      exemptionMonths: feeParams.exemptionMonths
    });
    var bothStamp = includeStamp ? stampTaxBorrower(balance - cash) : 0;
    var bothSaving = baseInterest - bothSched.totalInterest;
    var bothCost = bothFee.amount + bothStamp + extra;
    var bothNet = bothSaving - bothCost;

    var rows = [
      {
        key: 'keep',
        label: '지금 그대로',
        totalInterest: baseInterest,
        monthlyPayment: baseSched.monthlyPayment,
        saving: 0,
        cost: 0,
        net: 0
      },
      {
        key: 'partial',
        label: '여유자금으로 일부 상환',
        totalInterest: partialSched.totalInterest,
        monthlyPayment: partialSched.monthlyPayment,
        saving: partialSaving,
        cost: partialFee.amount,
        net: partialNet
      },
      {
        key: 'refinance',
        label: '금리 낮춰 전액 대환',
        totalInterest: refi.new.totalInterest,
        monthlyPayment: refi.new.monthlyPayment,
        saving: refi.interestSaving,
        cost: refi.costs,
        net: refi.net
      },
      {
        key: 'both',
        label: '일부 상환 + 남은 잔액 대환',
        totalInterest: bothSched.totalInterest,
        monthlyPayment: bothSched.monthlyPayment,
        saving: bothSaving,
        cost: bothCost,
        net: bothNet
      }
    ];

    var best = rows[0];
    for (var k = 1; k < rows.length; k++) {
      if (rows[k].net > best.net) best = rows[k];
    }

    return {
      cash: cash,
      balance: balance,
      months: months,
      baseInterest: baseInterest,
      rows: rows,
      best: best.key,
      bestNet: best.net,
      partialFee: partialFee,
      refinance: refi
    };
  }

  /* -------------------------------------------------------------- 내보내기 */

  var api = {
    DAYS_PER_YEAR: DAYS_PER_YEAR,
    LAW_EXEMPT_MONTHS: LAW_EXEMPT_MONTHS,
    METHODS: METHODS,
    FEE_PRESETS: FEE_PRESETS,
    DELTAS: DELTAS,
    toDate: toDate,
    fmtDate: fmtDate,
    dayDiff: dayDiff,
    stampTaxTotal: stampTaxTotal,
    stampTaxBorrower: stampTaxBorrower,
    effectiveTermDays: effectiveTermDays,
    earlyRepaymentFee: earlyRepaymentFee,
    schedule: schedule,
    cumulativeInterest: cumulativeInterest,
    refinance: refinance,
    deltaSimulation: deltaSimulation,
    partialVsRefinance: partialVsRefinance,
    _num: num,
    _clamp: clamp
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.LoanRefinanceCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
