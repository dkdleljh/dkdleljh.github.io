/* =========================================================================
   연말정산 카드 소득공제 · 환급 계산기 (2026년 귀속) — 계산 엔진 (순수 함수)
   근거 (2026년 12월 확인):
   - 조세특례제한법 [시행 2026. 9. 18.] 제126조의2 (신용카드 등 사용금액에 대한 소득공제)
     · ① 최저사용금액 = 총급여액 × 25% (2028. 12. 31.까지 사용분)
     · ② 공제율: 신용카드 15% / 직불·선불카드·현금영수증 30% /
                문화체육사용분 30%(총급여 7천만원 이하만) / 전통시장 40% / 대중교통 40%
       · 제6호: 최저사용금액 차감 — 신용카드 15% → 직불·문화체육 30% → 전통시장·대중교통 40% 순
     · ⑩ 기본한도: 총급여 7천만원 이하 연 300만원, 초과 연 250만원
       · 자녀등(시행령 제121조의2⑱: 20세 이하 등) 1명: 350만원 / 275만원
       · 자녀등 2명 이상: 400만원 / 300만원 (2025. 12. 23. 개정, 2026. 1. 1. 이후 사용분)
     · ⑪ 추가한도: 기본한도 초과분과 [전통시장·대중교통(+문화체육: 7천만원 이하)]
       공제액 합계 중 작은 금액 — 연 300만원(총급여 7천만원 이하) / 200만원(초과)
   - 2027년 사용분부터: 대중교통 40% 우대·추가한도 제외 (2026. 12. 2. 국회 의결) — 2026년 귀속에는 적용되지 않음
   - 세액공제 (2026년 귀속):
     · 월세 세액공제 — 조특법 제95조의2: 총급여 8천만원 이하, 월세액 연 1,000만원 한도,
       17%(총급여 5,500만원 이하) / 15%
     · 연금계좌 세액공제 — 소득세법 제59조의3: 연금저축 600만원 + IRP 등 합산 900만원,
       15%(총급여 5,500만원 이하) / 12%
     · 의료비 세액공제 — 소득세법 제59조의4②: 총급여 3% 초과분 × 15%
     · 교육비 세액공제 — 소득세법 제59조의4③: 15% (1명당 취학전·초중고 300만원 / 대학 900만원 한도)
     · 기부금 세액공제 — 소득세법 제59조의4④: 1,000만원 이하 15%, 초과분 30%
     · 자녀세액공제 — 소득세법 제59조의2: 1명 25만 / 2명 55만 / 3명 이상 55만 + 1명당 40만원
       (2026년 귀속 대상: 만 9세 이상)
     · 근로소득세액공제 — 소득세법 제59조: 산출세액 130만원 이하 55%, 초과 71.5만 + 30%,
       총급여별 한도 74만 / 74만−(총급여−3,300만)×8/1000(최저 66만) / 66만−(총급여−7천만)×1/2(최저 50만) /
       50만−(총급여−1억2천만)×1/2(최저 20만)
     · 소득세율 — 소득세법 제55조 6~45% 8구간, 지방소득세는 소득세의 10%
     · 근로소득공제 — 소득세법 제47조 (한도 2,000만원), 기본공제 — 소득세법 제50조 1명당 150만원
   ========================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.YearEndTaxCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var BASIS = {
    year: 2026,
    thresholdRate: 0.25,
    grossLimit: 70000000,
    rates: { credit: 0.15, debit: 0.30, culture: 0.30, market: 0.40, transit: 0.40 },
    // [자녀등 0명, 1명, 2명 이상]
    baseLimit: { low: [3000000, 3500000, 4000000], high: [2500000, 2750000, 3000000] },
    extraCap: { low: 3000000, high: 2000000 },
    // 세액공제
    rent: { cap: 10000000, grossLimit: 80000000, lowGross: 55000000, rateLow: 0.17, rateHigh: 0.15 },
    pension: { savingsCap: 6000000, totalCap: 9000000, lowGross: 55000000, rateLow: 0.15, rateHigh: 0.12 },
    medical: { rate: 0.15, thresholdRate: 0.03, prematureRate: 0.20, infertilityRate: 0.30, dependantCap: 7000000 },
    education: { rate: 0.15, k12Cap: 3000000, collegeCap: 9000000 },
    donation: { split: 10000000, rateLow: 0.15, rateHigh: 0.30 },
    // 소득·세율
    laborCap: 20000000,
    basicDeductionPerPerson: 1500000,
    nationalPension: { employeeRate: 0.0475, maxBaseAnnual: 79080000 },
    // 건강보험 3.595% + 장기요양 0.4724% + 고용보험 0.9%
    socialInsuranceRate: 0.049674,
    localTaxRate: 0.10,
    childCredit: { one: 250000, two: 550000, extra: 400000 },
    workCredit: { splitTax: 1300000, base: 715000, rateLow: 0.55, rateHigh: 0.30 },
    // [과세표준 상한, 세율, 누진공제]
    brackets: [
      [14000000, 0.06, 0],
      [50000000, 0.15, 1260000],
      [88000000, 0.24, 5760000],
      [150000000, 0.35, 15440000],
      [300000000, 0.38, 19940000],
      [500000000, 0.40, 25940000],
      [1000000000, 0.42, 35940000],
      [Infinity, 0.45, 65940000]
    ],
    bucketNames: {
      market: '전통시장',
      transit: '대중교통',
      culture: '문화체육',
      debit: '체크카드·현금영수증',
      credit: '신용카드'
    }
  };

  /* ------------------------------------------------------------- 도우미 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function int(v) { return Math.round(num(v)); }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function floor10(v) { return Math.floor((num(v) + 1e-7) / 10) * 10; }

  function isLowIncome(gross) { return num(gross) <= BASIS.grossLimit; }

  /** 자녀등 수 → 0 / 1 / 2(2명 이상) */
  function normalizeChildren(v) {
    var c = Math.floor(num(v));
    if (!isFinite(c) || c < 0) c = 0;
    return c >= 2 ? 2 : c;
  }

  /* ------------------------------------------------- 카드 소득공제 (탭 1) */

  function baseLimitInfo(gross, children) {
    var g = Math.max(0, num(gross));
    var low = isLowIncome(g);
    var c = normalizeChildren(children);
    var table = low ? BASIS.baseLimit.low : BASIS.baseLimit.high;
    var label = (low ? '총급여 7천만원 이하' : '총급여 7천만원 초과') + ' · 자녀등 ' +
      (c === 0 ? '없음' : c === 1 ? '1명' : '2명 이상') + ' → ' + fmtWon(table[c]);
    return { limit: table[c], low: low, children: c, label: label, table: table };
  }

  function fmtWon(n) {
    var v = Math.round(num(n));
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (v < 0 ? '-' : '') + s + '원';
  }

  function normalizeUsage(input) {
    input = input || {};
    return {
      credit: Math.max(0, int(input.credit)),
      debit: Math.max(0, int(input.debit)),
      market: Math.max(0, int(input.market)),
      transit: Math.max(0, int(input.transit)),
      culture: Math.max(0, int(input.culture))
    };
  }

  /**
   * 2026년 귀속 신용카드 등 소득공제 계산.
   * input: { gross, children, credit, debit, market, transit, culture }
   *   - 5개 사용액은 서로 겹치지 않는 구분으로 본다(간소화 자료의 구분과 같음).
   *   - 총급여 7천만원 초과자는 문화체육 별도 공제율이 없어 문화체육 입력은 계산에서 제외된다.
   */
  function cardDeduction(input) {
    input = input || {};
    var gross = Math.max(0, int(input.gross));
    var children = normalizeChildren(input.children);
    var u = normalizeUsage(input);
    var low = isLowIncome(gross);
    var cultureUsed = low ? u.culture : 0;
    var cultureIgnored = !low && u.culture > 0;

    var threshold = Math.floor(gross * BASIS.thresholdRate);
    var total = u.credit + u.debit + u.market + u.transit + cultureUsed;
    var overThreshold = Math.max(0, total - threshold);
    var eligible = total > threshold;

    var R = BASIS.rates;
    var dCredit = u.credit * R.credit;
    var dDebit = u.debit * R.debit;
    var dCulture = cultureUsed * R.culture;
    var dMarket = u.market * R.market;
    var dTransit = u.transit * R.transit;
    var rawSum = dCredit + dDebit + dCulture + dMarket + dTransit;

    // 제6호: 최저사용금액 차감 (신용 15% → 직불·문화 30% → 전통시장·대중교통 40% 순)
    var cut;
    var thirtyBase = u.debit + cultureUsed;
    if (threshold <= u.credit) {
      cut = threshold * R.credit;
    } else if (threshold <= u.credit + thirtyBase) {
      cut = u.credit * R.credit + (threshold - u.credit) * R.debit;
    } else {
      cut = u.credit * R.credit + thirtyBase * R.debit +
        (threshold - u.credit - thirtyBase) * R.market;
    }

    var computed = eligible ? Math.max(0, Math.floor(rawSum - cut + 1e-7)) : 0;

    var bl = baseLimitInfo(gross, children);
    var basicDeduction = Math.min(computed, bl.limit);

    var extraCapMax = low ? BASIS.extraCap.low : BASIS.extraCap.high;
    var extraSource = Math.floor(dMarket + dTransit + dCulture + 1e-7);
    var extraCap = Math.min(extraCapMax, extraSource);
    var overBasic = Math.max(0, computed - bl.limit);
    var extraDeduction = Math.min(overBasic, extraCap);
    var totalDeduction = basicDeduction + extraDeduction;

    return {
      gross: gross,
      children: children,
      lowIncome: low,
      cultureIgnored: cultureIgnored,
      threshold: threshold,
      total: total,
      overThreshold: overThreshold,
      eligible: eligible,
      thresholdGap: Math.max(0, threshold - total),
      usage: {
        credit: u.credit, debit: u.debit, market: u.market,
        transit: u.transit, culture: cultureUsed, cultureInput: u.culture
      },
      deductions: {
        credit: Math.floor(dCredit + 1e-7),
        debit: Math.floor(dDebit + 1e-7),
        culture: Math.floor(dCulture + 1e-7),
        market: Math.floor(dMarket + 1e-7),
        transit: Math.floor(dTransit + 1e-7),
        rawSum: Math.floor(rawSum + 1e-7),
        cut: Math.floor(cut + 1e-7),
        computed: computed
      },
      baseLimit: bl.limit,
      baseLimitLabel: bl.label,
      baseLimitTable: bl.table,
      basicDeduction: basicDeduction,
      extraSource: extraSource,
      extraCapMax: extraCapMax,
      extraCap: extraCap,
      extraDeduction: extraDeduction,
      totalDeduction: totalDeduction,
      maxPossible: bl.limit + extraCapMax,
      remainingBasic: bl.limit - basicDeduction,
      remainingExtra: Math.max(0, extraCap - extraDeduction),
      remainingToMax: Math.max(0, bl.limit + extraCapMax - totalDeduction)
    };
  }

  /** 한계세율 자동 추정에 쓰는 근로소득공제 (소득세법 제47조) */
  function laborIncomeDeduction(grossAnnual) {
    var g = Math.max(0, num(grossAnnual));
    var d;
    if (g <= 5000000) d = g * 0.70;
    else if (g <= 15000000) d = 3500000 + (g - 5000000) * 0.40;
    else if (g <= 45000000) d = 7500000 + (g - 15000000) * 0.15;
    else if (g <= 100000000) d = 12000000 + (g - 45000000) * 0.05;
    else d = 14750000 + (g - 100000000) * 0.02;
    return Math.min(d, BASIS.laborCap);
  }

  function bracketOf(taxBase) {
    var t = Math.max(0, num(taxBase));
    for (var i = 0; i < BASIS.brackets.length; i++) {
      if (t <= BASIS.brackets[i][0]) {
        return { rate: BASIS.brackets[i][1], deduction: BASIS.brackets[i][2], index: i };
      }
    }
    var last = BASIS.brackets[BASIS.brackets.length - 1];
    return { rate: last[1], deduction: last[2], index: BASIS.brackets.length - 1 };
  }

  function bracketTax(taxBase) {
    var b = bracketOf(taxBase);
    return Math.max(0, Math.max(0, num(taxBase)) * b.rate - b.deduction);
  }

  /**
   * 총급여만으로 한계세율을 대략 추정한다(본인 기본공제 150만·국민연금·건강·고용보험료만 반영).
   * 실제 한계세율은 다른 소득공제·세액공제에 따라 달라질 수 있어 화면에서 직접 고를 수도 있다.
   */
  function estimateMarginalRate(gross) {
    var g = Math.max(0, int(gross));
    var ld = laborIncomeDeduction(g);
    var pen = Math.floor(Math.min(g, BASIS.nationalPension.maxBaseAnnual) * BASIS.nationalPension.employeeRate);
    var social = Math.floor(g * BASIS.socialInsuranceRate);
    var taxBase = Math.max(0, g - ld - BASIS.basicDeductionPerPerson - pen - social);
    var b = bracketOf(taxBase);
    return {
      rate: b.rate,
      ratePct: Math.round(b.rate * 100),
      withLocalPct: +(b.rate * (1 + BASIS.localTaxRate) * 100).toFixed(1),
      taxBase: Math.floor(taxBase),
      bracketLabel: (b.rate * 100) + '% 구간'
    };
  }

  /** 소득공제액 → 한계세율(지방소득세 포함) 기준 예상 절세액 */
  function taxSaving(deduction, marginalRate) {
    var d = Math.max(0, num(deduction));
    var r = Math.max(0, num(marginalRate));
    return Math.floor(d * r * (1 + BASIS.localTaxRate) + 1e-7);
  }

  /* ------------------------------------------- 다음 10만원의 공제율·배분 */

  function cloneInput(input) {
    input = input || {};
    var u = normalizeUsage(input);
    return {
      gross: Math.max(0, int(input.gross)),
      children: normalizeChildren(input.children),
      credit: u.credit, debit: u.debit, market: u.market,
      transit: u.transit, culture: u.culture
    };
  }

  var BUCKET_KEYS = ['market', 'transit', 'culture', 'debit', 'credit'];

  /**
   * 지금 상태에서 결제수단별로 probe원(기본 10만원)을 더 쓸 때 늘어나는 소득공제.
   * 우대공제율이 높은 순서(전통시장 → 대중교통 → 문화체육 → 체크·현금 → 신용)로 돌려준다.
   */
  function marginalRates(input, probe) {
    probe = Math.max(1, int(probe) || 100000);
    var base = cardDeduction(input);
    var low = base.lowIncome;
    var rows = BUCKET_KEYS.map(function (key) {
      var excluded = key === 'culture' && !low;
      var gain = 0;
      if (!excluded) {
        var sim = cloneInput(input);
        sim[key] = sim[key] + probe;
        gain = Math.max(0, cardDeduction(sim).totalDeduction - base.totalDeduction);
      }
      return {
        key: key,
        name: BASIS.bucketNames[key],
        probe: probe,
        gain: gain,
        rate: excluded ? 0 : gain / probe,
        ratePct: excluded ? 0 : Math.round(gain / probe * 1000) / 10,
        excluded: excluded
      };
    });
    var best = null;
    rows.forEach(function (r) {
      if (!r.excluded && r.gain > 0 && (!best || r.gain > best.gain)) best = r;
    });
    return { probe: probe, base: base, rows: rows, best: best };
  }

  /**
   * 추가 지출 예산(budget)을 결제수단에 배분해 소득공제를 가장 많이 늘리는 조합(황금비율)을 찾는다.
   * 한계공제가 가장 큰 칸에 작은 단위(step)로 차례로 넣는 탐욕법.
   * - 최저사용금액(총급여 25%)에 못 미치는 구간은 어떤 수단으로 써도 공제가 0이므로
   *   우대공제율이 가장 높은 전통시장으로 먼저 채운 뒤, 문턱을 넘은 뒤부터 최적 배분한다.
   * - 기본한도+추가한도(최대 공제)에 닿으면 남은 예산은 쓰지 않고 멈춘다.
   */
  function optimizeExtra(input, budget) {
    budget = Math.max(0, int(budget));
    var state = cloneInput(input);
    var low = isLowIncome(state.gross);
    var base = cardDeduction(state);
    var cap = base.baseLimit + (low ? BASIS.extraCap.low : BASIS.extraCap.high);
    var allocation = { credit: 0, debit: 0, market: 0, transit: 0, culture: 0 };
    if (budget <= 0) {
      return {
        budget: 0, spent: 0, unused: 0, allocation: allocation,
        beforeDeduction: base.totalDeduction, afterDeduction: base.totalDeduction,
        addedDeduction: 0, capped: base.totalDeduction >= cap - 0.5, cap: cap, shares: {}
      };
    }
    var step = Math.max(10000, Math.ceil(budget / 4000 / 1000) * 1000);
    var current = base.totalDeduction;
    var remaining = budget;
    var guard = 0;
    while (remaining > 0 && guard < 20000) {
      guard++;
      if (current >= cap - 0.5) break; // 한도 소진: 더 써도 공제가 늘지 않는다
      var chunk = Math.min(step, remaining);
      var bestKey = null;
      var bestVal = current;
      for (var i = 0; i < BUCKET_KEYS.length; i++) {
        var k = BUCKET_KEYS[i];
        if (k === 'culture' && !low) continue;
        state[k] += chunk;
        var v = cardDeduction(state).totalDeduction;
        state[k] -= chunk;
        if (v > bestVal + 0.5) { bestVal = v; bestKey = k; }
      }
      if (bestKey === null) {
        var usage = state.credit + state.debit + state.market + state.transit + (low ? state.culture : 0);
        if (usage < base.threshold) {
          bestKey = 'market'; // 문턱 미달 구간: 어차피 공제 0 — 우대공제율이 가장 높은 칸으로 채운다
        } else {
          break; // 더 늘어날 공제가 없다
        }
      }
      state[bestKey] += chunk;
      allocation[bestKey] += chunk;
      remaining -= chunk;
      current = cardDeduction(state).totalDeduction;
    }
    var spent = budget - remaining;
    var shares = {};
    BUCKET_KEYS.forEach(function (k) {
      shares[k] = spent > 0 ? Math.round(allocation[k] / spent * 1000) / 10 : 0;
    });
    return {
      budget: budget,
      spent: spent,
      unused: remaining,
      allocation: allocation,
      beforeDeduction: base.totalDeduction,
      afterDeduction: current,
      addedDeduction: current - base.totalDeduction,
      capped: current >= cap - 0.5,
      cap: cap,
      shares: shares
    };
  }

  /**
   * 남은 한도를 모두 채우려면 약 얼마를 더 써야 하는지(50,000원 단위 탐욕법).
   * 정말 필요해서 지출할 계획이 있을 때만 참고하는 값이다.
   */
  function fillToCap(input) {
    var state = cloneInput(input);
    var low = isLowIncome(state.gross);
    var base = cardDeduction(state);
    var cap = base.baseLimit + (low ? BASIS.extraCap.low : BASIS.extraCap.high);
    var current = base.totalDeduction;
    if (current >= cap - 0.5) {
      return { cap: cap, needed: 0, achievable: true, achieved: current, remaining: 0 };
    }
    var step = 50000;
    var spent = 0;
    var guard = 0;
    while (current < cap - 0.5 && guard < 2000) {
      guard++;
      var bestKey = null;
      var bestVal = current;
      for (var i = 0; i < BUCKET_KEYS.length; i++) {
        var k = BUCKET_KEYS[i];
        if (k === 'culture' && !low) continue;
        state[k] += step;
        var v = cardDeduction(state).totalDeduction;
        state[k] -= step;
        if (v > bestVal + 0.5) { bestVal = v; bestKey = k; }
      }
      if (bestKey === null) {
        var usage = state.credit + state.debit + state.market + state.transit + (low ? state.culture : 0);
        if (usage < base.threshold) bestKey = 'market';
        else break;
      }
      state[bestKey] += step;
      spent += step;
      current = cardDeduction(state).totalDeduction;
    }
    return {
      cap: cap,
      needed: spent,
      achievable: current >= cap - 0.5,
      achieved: current,
      remaining: Math.max(0, cap - current)
    };
  }

  /* ------------------------------------------- 세액공제·환급 시뮬레이션 (탭 2) */

  function workTaxCreditLimit(grossAnnual) {
    var g = Math.max(0, num(grossAnnual));
    if (g <= 33000000) return 740000;
    if (g <= 70000000) return Math.max(660000, 740000 - (g - 33000000) * 0.008);
    if (g <= 120000000) return Math.max(500000, 660000 - (g - 70000000) * 0.5);
    return Math.max(200000, 500000 - (g - 120000000) * 0.5);
  }

  function workTaxCredit(grossTax, grossAnnual) {
    var t = Math.max(0, num(grossTax));
    var credit = t <= BASIS.workCredit.splitTax
      ? t * BASIS.workCredit.rateLow
      : BASIS.workCredit.base + (t - BASIS.workCredit.splitTax) * BASIS.workCredit.rateHigh;
    return Math.floor(Math.min(credit, workTaxCreditLimit(grossAnnual)) + 1e-7);
  }

  function childTaxCredit(children) {
    var n = clamp(Math.floor(num(children)), 0, 20);
    if (n <= 0) return 0;
    if (n === 1) return BASIS.childCredit.one;
    if (n === 2) return BASIS.childCredit.two;
    return BASIS.childCredit.two + (n - 2) * BASIS.childCredit.extra;
  }

  /**
   * 주요 세액공제(월세·연금저축/IRP·의료비·교육비·기부금)와 기납부세액 대비 환급·추가납부를 간이 계산한다.
   * input: { gross, dependents(본인 제외 기본공제 대상 수), children(9세 이상 자녀 수), paid(기납부세액),
   *          rent, pension, irp, medical, education, donation, cardDeduction(1번 탭 소득공제액) }
   */
  function simulate(input) {
    input = input || {};
    var g = Math.max(0, int(input.gross));
    var dependents = clamp(int(input.dependents), 0, 12);
    var children = clamp(int(input.children), 0, 12);
    var paid = Math.max(0, int(input.paid));
    var rent = Math.max(0, int(input.rent));
    var pension = Math.max(0, int(input.pension));
    var irp = Math.max(0, int(input.irp));
    var medical = Math.max(0, int(input.medical));
    var education = Math.max(0, int(input.education));
    var donation = Math.max(0, int(input.donation));
    var cardDed = Math.max(0, int(input.cardDeduction));
    var lowGross = g <= 55000000;

    /* 소득공제 */
    var labor = Math.floor(laborIncomeDeduction(g) + 1e-7);
    var basic = BASIS.basicDeductionPerPerson * (1 + dependents);
    var nationalPension = Math.floor(Math.min(g, BASIS.nationalPension.maxBaseAnnual) * BASIS.nationalPension.employeeRate + 1e-7);
    var socialInsurance = Math.floor(g * BASIS.socialInsuranceRate + 1e-7);
    var totalIncomeDeduction = labor + basic + nationalPension + socialInsurance + cardDed;
    var taxBase = Math.max(0, g - totalIncomeDeduction);
    var grossTax = floor10(bracketTax(taxBase));

    /* 세액공제 */
    var workCredit = workTaxCredit(grossTax, g);
    var childCredit = childTaxCredit(children);

    var rentEligible = g <= BASIS.rent.grossLimit;
    var rentBase = rentEligible ? Math.min(rent, BASIS.rent.cap) : 0;
    var rentRate = lowGross ? BASIS.rent.rateLow : BASIS.rent.rateHigh;
    var rentCredit = Math.floor(rentBase * rentRate + 1e-7);

    var pensionSavingsPart = Math.min(pension, BASIS.pension.savingsCap);
    var pensionEligible = pensionSavingsPart + Math.min(irp, Math.max(0, BASIS.pension.totalCap - pensionSavingsPart));
    var pensionRate = lowGross ? BASIS.pension.rateLow : BASIS.pension.rateHigh;
    var pensionCredit = Math.floor(pensionEligible * pensionRate + 1e-7);

    var medicalThreshold = Math.floor(g * BASIS.medical.thresholdRate);
    var medicalBase = Math.max(0, medical - medicalThreshold);
    var medicalCredit = Math.floor(medicalBase * BASIS.medical.rate + 1e-7);

    var educationBase = education;
    var educationCredit = Math.floor(educationBase * BASIS.education.rate + 1e-7);

    var donationLow = Math.min(donation, BASIS.donation.split);
    var donationHigh = Math.max(0, donation - BASIS.donation.split);
    var donationCredit = Math.floor(donationLow * BASIS.donation.rateLow + donationHigh * BASIS.donation.rateHigh + 1e-7);

    var specialTotal = rentCredit + pensionCredit + medicalCredit + educationCredit + donationCredit;

    var taxAfterWork = Math.max(0, grossTax - workCredit);
    var taxAfterChild = Math.max(0, taxAfterWork - childCredit);
    var specialApplied = Math.min(specialTotal, taxAfterChild);
    var specialClipped = specialTotal - specialApplied;
    var determinedNational = Math.max(0, taxAfterChild - specialTotal);
    var localTax = Math.floor(determinedNational * BASIS.localTaxRate + 1e-7);
    var determinedTax = determinedNational + localTax;
    var hasPaid = paid > 0;
    var refund = hasPaid ? paid - determinedTax : null;

    return {
      gross: g,
      lowGross: lowGross,
      dependents: dependents,
      children: children,
      paid: paid,
      hasPaid: hasPaid,
      // 소득공제
      laborDeduction: labor,
      basicDeduction: basic,
      nationalPension: nationalPension,
      socialInsurance: socialInsurance,
      cardDeduction: cardDed,
      totalIncomeDeduction: totalIncomeDeduction,
      taxBase: taxBase,
      grossTax: grossTax,
      // 세액공제
      workCredit: workCredit,
      childCredit: childCredit,
      rent: { input: rent, eligible: rentEligible, base: rentBase, rate: rentRate, credit: rentCredit },
      pension: {
        input: pension, irpInput: irp, eligible: pensionEligible, rate: pensionRate,
        credit: pensionCredit, savingsPart: pensionSavingsPart
      },
      medical: { input: medical, threshold: medicalThreshold, base: medicalBase, rate: BASIS.medical.rate, credit: medicalCredit },
      education: { input: education, base: educationBase, rate: BASIS.education.rate, credit: educationCredit },
      donation: { input: donation, low: donationLow, high: donationHigh, credit: donationCredit },
      specialTotal: specialTotal,
      specialApplied: specialApplied,
      specialClipped: specialClipped,
      taxAfterWork: taxAfterWork,
      taxAfterChild: taxAfterChild,
      determinedNational: determinedNational,
      localTax: localTax,
      determinedTax: determinedTax,
      refund: refund,
      // 절세 합계(국세 + 지방세 기준)
      specialSaving: Math.floor(specialApplied * (1 + BASIS.localTaxRate) + 1e-7)
    };
  }

  return {
    BASIS: BASIS,
    fmtWon: fmtWon,
    normalizeChildren: normalizeChildren,
    isLowIncome: isLowIncome,
    baseLimitInfo: baseLimitInfo,
    cardDeduction: cardDeduction,
    laborIncomeDeduction: laborIncomeDeduction,
    bracketOf: bracketOf,
    bracketTax: bracketTax,
    estimateMarginalRate: estimateMarginalRate,
    taxSaving: taxSaving,
    marginalRates: marginalRates,
    optimizeExtra: optimizeExtra,
    fillToCap: fillToCap,
    workTaxCreditLimit: workTaxCreditLimit,
    workTaxCredit: workTaxCredit,
    childTaxCredit: childTaxCredit,
    simulate: simulate
  };
});
