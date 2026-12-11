/*!
 * ISA · 연금저축 · IRP 절세·환급 계산기 — 계산 엔진
 * 순수 함수만 담는다. DOM에 의존하지 않으므로 그대로 테스트할 수 있다.
 *
 * 기준 (2026년 12월 확인)
 *  - 소득세법 제59조의3 — 연금계좌 세액공제
 *      · 연금저축 납입액 연 600만원, 연금저축·IRP 합산 연 900만원 한도
 *      · 공제율 15%(총급여 5,500만원 이하, 종합소득금액 4,500만원 이하) /
 *        12%(초과). 지방소득세 10%를 더하면 16.5% / 13.2%
 *      · ISA 계약기간 만료 후 60일 안에 만기잔액을 연금계좌로 옮기면
 *        전환금액의 10%(최대 300만원)를 공제 대상 납입액에 더한다 → 그해 최대 1,200만원
 *      · 추가 한도는 전환한 해에만 적용되고 다음 해로 이월되지 않는다
 *      · 세액공제는 결정세액을 넘을 수 없고, 넘는 금액은 이월되지 않는다
 *  - 조세특례제한법 제91조의18 — ISA
 *      · 비과세 한도: 일반형 200만원, 서민형·농어민형 400만원 (순이익 기준, 가입기간 누적)
 *      · 비과세 한도 초과분 9%(지방소득세 포함 9.9%) 분리과세, 금융소득종합과세 제외
 *      · 일반계좌 이자·배당 14%(지방소득세 포함 15.4%)
 *      · 납입한도 연 2,000만원·총 1억원, 의무가입 3년
 *      · 서민형 요건: 총급여 5,000만원 이하 또는 종합소득금액 3,800만원 이하
 *      · 최초 계약일부터 3년이 지난 뒤 잔액을 연금계좌로 옮기면 계약기간 만료로 본다
 *  - 인출 과세: 연금수령 3.3~5.5%(연 1,500만원 초과 시 종합과세 또는 16.5%),
 *      연금 외 수령(중도해지) 기타소득세 16.5%
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var PENSION = {
    salaryThreshold: 55000000,   // 총급여 5,500만원 이하 → 16.5%
    incomeThreshold: 45000000,   // 종합소득금액 4,500만원 이하 → 16.5%
    rateLow: 0.165,              // 15% + 지방소득세 1.5%
    rateHigh: 0.132,             // 12% + 지방소득세 1.2%
    pensionLimit: 6000000,       // 연금저축 단독 한도
    combinedLimit: 9000000,      // 연금저축 + IRP 합산 한도
    isaExtraRate: 0.10,          // ISA 만기전환금의 10%
    isaExtraCap: 3000000,        // 추가 한도 상한
    annualLimit: 18000000,       // 연금계좌 연간 납입한도(전환금은 별도)
    transferDays: 60             // ISA 만기 후 전환 인정 기간
  };

  var ISA = {
    generalExempt: 2000000,
    lowExempt: 4000000,
    separatedRate: 0.099,        // 9% + 지방소득세 0.9%
    generalRate: 0.154,          // 14% + 지방소득세 1.4%
    annualLimit: 20000000,
    totalLimit: 100000000,
    minYears: 3,
    salaryLowThreshold: 50000000,
    incomeLowThreshold: 38000000
  };

  var PROFIT_SAMPLES = [1000000, 2000000, 3000000, 5000000, 10000000];

  /* ------------------------------------------------------------ 유틸리티 */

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

  function roundWon(v) {
    return Math.round(num(v));
  }

  /* --------------------------------------------------------- 공제율 판정 */

  function rateFor(opt) {
    opt = opt || {};
    var type = opt.incomeType === 'total' ? 'total' : 'salary';
    var income = Math.max(0, num(opt.income));
    var threshold = type === 'total' ? PENSION.incomeThreshold : PENSION.salaryThreshold;
    var low = income <= threshold;
    var rate = low ? PENSION.rateLow : PENSION.rateHigh;
    return {
      incomeType: type,
      income: income,
      threshold: threshold,
      low: low,
      rate: rate,
      ratePct: Math.round(rate * 1000) / 10,
      label: low ? '16.5%' : '13.2%',
      basis: low ? '총급여 5,500만원 이하' : '총급여 5,500만원 초과'
    };
  }

  /* --------------------------------------------- ISA 서민형 가입 요건 판정 */

  function isaEligibility(opt) {
    opt = opt || {};
    var type = opt.incomeType === 'total' ? 'total' : 'salary';
    var income = Math.max(0, num(opt.income));
    var threshold = type === 'total' ? ISA.incomeLowThreshold : ISA.salaryLowThreshold;
    return {
      lowEligible: income <= threshold,
      threshold: threshold,
      income: income,
      incomeType: type
    };
  }

  /* --------------------------------------------------- 연금계좌 세액공제 */

  function pensionCredit(opt) {
    opt = opt || {};
    var info = rateFor(opt);
    var pension = Math.max(0, num(opt.pension));
    var irp = Math.max(0, num(opt.irp));
    var transfer = Math.max(0, num(opt.isaTransfer));
    var within60 = opt.transferWithin60 !== false;
    var mode = opt.isaTarget === 'pension' || opt.isaTarget === 'irp' ? opt.isaTarget : 'split';

    // 전환금이 들어가는 계좌를 정한다. 기본은 연금저축 600만원을 먼저 채우고 남은 금액을 IRP로.
    var toPension = 0;
    if (mode === 'pension') {
      toPension = transfer;
    } else if (mode === 'split') {
      toPension = Math.min(transfer, Math.max(0, PENSION.pensionLimit - pension));
    }
    var toIrp = transfer - toPension;

    var pensionTotal = pension + toPension;
    var irpTotal = irp + toIrp;

    var pensionRecognized = Math.min(pensionTotal, PENSION.pensionLimit);
    var irpRecognized = Math.min(irpTotal, Math.max(0, PENSION.combinedLimit - pensionRecognized));
    var baseRecognized = Math.min(pensionRecognized + irpRecognized, PENSION.combinedLimit);

    // ISA 전환 추가 한도: 전환금액의 10%, 최대 300만원. 만기 후 60일을 넘기면 붙지 않는다.
    var extraAllowed = within60 ? Math.min(transfer * PENSION.isaExtraRate, PENSION.isaExtraCap) : 0;
    var creditBase = baseRecognized + extraAllowed;

    // 전환금을 60일 안에 넣지 못한 경우에도 일반 납입으로 기본 한도에는 포함된다.
    var rate = info.rate;
    var credit = roundWon(creditBase * rate);

    var decisionTax = null;
    if (opt.decisionTax !== null && opt.decisionTax !== undefined && opt.decisionTax !== '') {
      decisionTax = Math.max(0, num(opt.decisionTax));
    }
    var refund = decisionTax === null ? credit : Math.min(credit, decisionTax);

    return {
      rate: info,
      mode: mode,
      within60: within60,
      input: {
        pension: pension,
        irp: irp,
        transfer: transfer
      },
      allocated: {
        pension: pensionTotal,
        irp: irpTotal,
        toPension: toPension,
        toIrp: toIrp
      },
      recognized: {
        pension: pensionRecognized,
        irp: irpRecognized,
        base: baseRecognized,
        extra: extraAllowed,
        total: creditBase
      },
      limits: {
        pension: PENSION.pensionLimit,
        combined: PENSION.combinedLimit,
        extra: PENSION.isaExtraCap,
        maxTotal: PENSION.combinedLimit + PENSION.isaExtraCap
      },
      headroom: {
        pension: Math.max(0, PENSION.pensionLimit - pensionRecognized),
        combined: Math.max(0, PENSION.combinedLimit - baseRecognized),
        extra: within60 ? Math.max(0, PENSION.isaExtraCap - extraAllowed) : PENSION.isaExtraCap
      },
      uncredited: {
        pension: Math.max(0, pensionTotal - pensionRecognized),
        combined: Math.max(0, pensionRecognized + irpTotal - PENSION.combinedLimit),
        transfer: Math.max(0, transfer - extraAllowed / PENSION.isaExtraRate),
        extraLost: within60 ? 0 : Math.min(transfer * PENSION.isaExtraRate, PENSION.isaExtraCap)
      },
      transferNote: within60
        ? '만기 후 60일 안에 전환한 금액으로 계산했습니다.'
        : '전환 시점이 60일을 넘어 추가 한도가 붙지 않습니다. 기본 한도(최대 900만원)에만 포함됩니다.',
      credit: credit,
      refund: refund,
      decisionTax: decisionTax,
      capped: decisionTax !== null && credit > decisionTax,
      effectiveRate: creditBase > 0 ? credit / creditBase : 0
    };
  }

  /* ---------------------------------------------------------- ISA 절세 비교 */

  function isaCompare(opt) {
    opt = opt || {};
    var type = opt.type === 'low' ? 'low' : 'general';
    var profit = num(opt.profit);
    var exempt = type === 'low' ? ISA.lowExempt : ISA.generalExempt;
    var exemptApplied = Math.min(Math.max(0, profit), exempt);
    var taxable = profit > 0 ? Math.max(0, profit - exempt) : 0;
    var isaTax = roundWon(taxable * ISA.separatedRate);
    var generalTax = roundWon(Math.max(0, profit) * ISA.generalRate);
    var saving = generalTax - isaTax;
    // 비과세 한도 안에서 아낀 세금과, 초과분의 저율(9.9% vs 15.4%)로 아낀 세금을 나눠 본다.
    var exemptSaving = roundWon(exemptApplied * ISA.generalRate);
    var lowRateSaving = roundWon(taxable * (ISA.generalRate - ISA.separatedRate));
    return {
      type: type,
      typeLabel: type === 'low' ? '서민형·농어민형' : '일반형',
      profit: profit,
      exempt: exempt,
      exemptApplied: exemptApplied,
      taxable: taxable,
      isaTax: isaTax,
      generalTax: generalTax,
      saving: saving,
      exemptSaving: exemptSaving,
      lowRateSaving: lowRateSaving,
      isaEffectiveRate: profit > 0 ? isaTax / profit : 0,
      generalEffectiveRate: profit > 0 ? ISA.generalRate : 0,
      isaLimit: { annual: ISA.annualLimit, total: ISA.totalLimit, minYears: ISA.minYears }
    };
  }

  function isaTable(type) {
    var kind = type === 'low' ? 'low' : 'general';
    var rows = [];
    for (var k = 0; k < PROFIT_SAMPLES.length; k++) {
      var p = PROFIT_SAMPLES[k];
      var r = isaCompare({ type: kind, profit: p });
      rows.push({
        profit: p,
        exempt: r.exempt,
        exemptApplied: r.exemptApplied,
        taxable: r.taxable,
        isaTax: r.isaTax,
        generalTax: r.generalTax,
        saving: r.saving
      });
    }
    return rows;
  }

  /* ------------------------------------------- 목표 환급액 기준 최적 배분 */

  function targetPlan(opt) {
    opt = opt || {};
    var info = rateFor(opt);
    var rate = info.rate;
    var hasIrp = opt.hasIrp !== false;
    var isaBalance = Math.max(0, num(opt.isaBalance));
    var within60 = opt.transferWithin60 !== false;

    var extraCapByIsa = within60
      ? Math.min(isaBalance * PENSION.isaExtraRate, PENSION.isaExtraCap)
      : 0;
    var baseCap = hasIrp ? PENSION.combinedLimit : PENSION.pensionLimit;
    var maxBase = baseCap + extraCapByIsa;

    var decisionTax = null;
    if (opt.decisionTax !== null && opt.decisionTax !== undefined && opt.decisionTax !== '') {
      decisionTax = Math.max(0, num(opt.decisionTax));
    }
    var requested = Math.max(0, num(opt.target));
    var effectiveTarget = requested;
    var cappedByDecision = false;
    if (decisionTax !== null && effectiveTarget > decisionTax) {
      effectiveTarget = decisionTax;
      cappedByDecision = true;
    }

    var requiredBase = effectiveTarget > 0
      ? Math.ceil(effectiveTarget / rate - 1e-7)
      : 0;
    var achievableBase = Math.min(requiredBase, maxBase);

    var need = achievableBase;
    var pension = Math.min(need, PENSION.pensionLimit);
    need -= pension;
    var irp = hasIrp ? Math.min(need, PENSION.combinedLimit - PENSION.pensionLimit) : 0;
    need -= irp;
    var extra = Math.min(need, PENSION.isaExtraCap, extraCapByIsa);
    need -= extra;
    var transfer = extra > 0 ? Math.min(isaBalance, extra / PENSION.isaExtraRate) : 0;

    var credit = roundWon(achievableBase * rate);
    var shortfall = Math.max(0, effectiveTarget - credit);
    var maxCredit = roundWon(maxBase * rate);
    var pensionIrpCredit = roundWon((pension + irp) * rate);
    var extraCredit = roundWon(extra * rate);

    return {
      rate: info,
      hasIrp: hasIrp,
      target: requested,
      effectiveTarget: effectiveTarget,
      decisionTax: decisionTax,
      cappedByDecision: cappedByDecision,
      requiredBase: requiredBase,
      achievableBase: achievableBase,
      maxBase: maxBase,
      maxCredit: maxCredit,
      noIsaMaxCredit: roundWon(baseCap * rate),
      credit: credit,
      shortfall: shortfall,
      reached: effectiveTarget > 0 && shortfall === 0,
      allocation: {
        pension: pension,
        irp: irp,
        extra: extra,
        transfer: transfer
      },
      split: {
        pensionIrpCredit: pensionIrpCredit,
        extraCredit: extraCredit
      }
    };
  }

  /* -------------------------------------------------------------- 내보내기 */

  var api = {
    PENSION: PENSION,
    ISA: ISA,
    PROFIT_SAMPLES: PROFIT_SAMPLES,
    num: num,
    clamp: clamp,
    roundWon: roundWon,
    rateFor: rateFor,
    isaEligibility: isaEligibility,
    pensionCredit: pensionCredit,
    isaCompare: isaCompare,
    isaTable: isaTable,
    targetPlan: targetPlan
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.IsaPensionCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
