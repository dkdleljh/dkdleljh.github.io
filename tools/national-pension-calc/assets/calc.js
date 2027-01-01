/*!
 * 국민연금 예상수령액 · 조기/연기연금 손익분기 · 임의가입·추납 손익분기 계산기
 * 순수 계산 엔진 (DOM 없음, Node/quickjs 테스트 가능)
 *
 * 기준 (2026-12-29 확인, 국민연금공단·보건복지부·국가법령정보센터 원문 기준):
 *  - 연금개혁(법률 제20903호, 2026.1.1. 시행)
 *      보험료율 2026년 9.5% → 2027년 10.0% (2033년 13%까지 매년 +0.5%p)
 *      사업장가입자 근로자 4.75% → 5.0% (사용자와 절반씩)
 *      소득대체율 2025년 41.5% → 2026년 43% (2026.1.1. 이후 가입기간에 적용, 비례상수 1.29)
 *  - 2026년 A값 3,193,511원 (전체 가입자 최근 3년 평균 소득월액, 2025년 3,089,062원)
 *  - 기준소득월액 하한 410,000원 · 상한 6,590,000원 (2026.7.1.~2027.6.30.)
 *  - 기본연금액 = 1.29 × (A + B) × (1 + 0.05 × 20년 초과 월수/12) × 가입률(10~20년)
 *      가입기간 10년 미만: 연금 대상 아님(반환일시금)
 *      10년~20년: 가입월수/240 (10년 50%, 1개월마다 5/12%p 증가)
 *      20년 초과: 1 + 0.05 × 초과년수 (초과 1년마다 5% 가산)
 *      월 연금액은 최종 5년 평균(B)과 가입기간 평균(B) 중 많은 금액을 초과할 수 없음(제51조·시행령)
 *  - 노령연금 수급개시연령(출생연도별): 1952년생 이전 60세, 1953~1956년생 61세,
 *      1957~1960년생 62세, 1961~1964년생 63세, 1965~1968년생 64세, 1969년생 이후 65세
 *      조기노령연금은 수급개시연령 5년 전부터(1952년 이전 55세 ~ 1969년 이후 60세)
 *  - 조기노령연금: 최대 5년 일찍, 1개월 0.5%·1년 6% 감액(최대 30%) — 평생 적용
 *      소득이 있는 업무(월평균 소득금액 > A값)에 종사하면 지급 정지
 *  - 연기연금: 최대 5년 미루고 1개월 0.6%·1년 7.2% 증액(최대 36%) — 2026년 기준 유지
 *  - 크레딧(2026.1.1. 시행 법률 제20903호 / 2026.10.20. 개정 법률 제22096호)
 *      2026년: 출산 첫째 12개월·둘째 12개월·셋째부터 1명당 18개월(상한 폐지),
 *              군복무 실제 복무기간 최대 12개월(6개월 미만 미인정)
 *      2027년: 출산 둘째 15개월(첫째 12·셋째부터 1명당 18개월, 상한 없음),
 *              군복무 복무기간 전부(12개월 상한·6개월 미만 단서 폐지, 2027.1.1. 이후 전역자)
 *      크레딧 기간의 기준소득월액: 출산 = A값, 군복무 = A값의 1/2 (법 제51조 제1항 제2호)
 *  - 임의가입: 18세 이상 60세 미만 의무가입 제외자. 최저 기준소득월액 = 지역가입자 중위수
 *      1,013,000원(2026.4~2027.3), 월 보험료(2026) 96,230원·(2027) 101,300원. 전액 본인 부담.
 *  - 추납(추후납부): 최대 119개월, 신청한 달의 기준소득월액 × 납부기한 속한 달의 보험료율.
 *      임의가입자 추납 월 상한 = A값 × 보험료율(2026년 303,380원). 분할 최대 60회, 이자 연 2.2%(2026).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.NationalPensionCalc = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var BASIS = {
    2026: {
      year: 2026,
      rate: 0.095,            // 연금보험료율 9.5%
      employeeRate: 0.0475,   // 사업장가입자 근로자 부담 4.75%
      aValue: 3193511,        // 2026년 A값
      aValueYear: 2026,
      minIncome: 410000,      // 2026.7.1.~2027.6.30.
      maxIncome: 6590000,
      medianIncome: 1013000,  // 임의가입 최저 기준소득월액(2026.4~2027.3)
      multiplier: 1.29,       // 2026년 이후 가입기간 소득대체율 43% 비례상수
      pensionRateLabel: '43%',
      credit: { first: 12, second: 12, thirdPlus: 18, militaryCap: 12, militaryMin: 6 },
      rateNotice: '2026년 연금보험료율 9.5% (국민연금법 부칙, 법률 제20903호)'
    },
    2027: {
      year: 2027,
      rate: 0.10,             // 2027년 10.0%
      employeeRate: 0.05,     // 근로자 5.0%
      aValue: 3193511,        // 2027년 A값은 2027년 초 공단 고시 예정 → 2026년 A값으로 계산
      aValueYear: 2026,
      minIncome: 410000,
      maxIncome: 6590000,
      medianIncome: 1013000,  // 2027.1~3월 적용 (4월부터 새 중위수)
      multiplier: 1.29,
      pensionRateLabel: '43%',
      credit: { first: 12, second: 15, thirdPlus: 18, militaryCap: null, militaryMin: 0 },
      rateNotice: '2027년 연금보험료율 10.0% (법률 제20903호 부칙) · 2027년 A값은 고시 전이라 2026년 A값 기준'
    }
  };

  var RULES = {
    baseMonths: 120,          // 최소 가입기간 10년
    fullMonths: 240,          // 20년 = 지급률 100%
    minPensionMonths: 120,
    extraYearRate: 0.05,      // 20년 초과 1년마다 5%
    earlyMonthReduction: 0.005, // 조기 1개월 0.5% 감액
    earlyYearReduction: 0.06,   // 조기 1년 6% 감액
    deferMonthIncrease: 0.006,  // 연기 1개월 0.6% 증액
    deferYearIncrease: 0.072,   // 연기 1년 7.2% 증액
    maxEarlyYears: 5,
    maxDeferYears: 5,
    backpayMaxMonths: 119,    // 추납 최대 119개월
    splitInterestRate: 0.022, // 2026년 분할납부 이자율 2.2%
    familyAllowance: { spouse: 306630, child: 204360, parent: 204360 } // 2026년 연간
  };

  /* ------------------------------------------------------- 작은 유틸 */

  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round(v) { return Math.round(num(v)); }
  function floor10(v) { return Math.floor(num(v) / 10) * 10; }

  function comma(intStr) {
    return String(intStr).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function formatWon(n) { return comma(Math.round(num(n))) + '원'; }
  function formatNumber(n) { return comma(Math.round(num(n))); }
  function formatPercent(v, digits) {
    var d = typeof digits === 'number' ? digits : 2;
    return (num(v) * 100).toFixed(d) + '%';
  }

  function formatMonths(total) {
    var m = Math.max(0, Math.round(num(total)));
    var y = Math.floor(m / 12), r = m % 12;
    if (y <= 0) return r + '개월';
    return y + '년' + (r ? ' ' + r + '개월' : '');
  }

  // 수급 개월 수 → "만 65세 8개월" (소수 개월은 다음 달로 올림해 실제 도달 달을 표시)
  function formatAgeMonths(m) {
    if (m === null || m === undefined || !isFinite(Number(m))) return '–';
    var total = Math.max(0, Math.ceil(num(m) - 1e-9));
    var y = Math.floor(total / 12), r = total % 12;
    return '만 ' + y + '세' + (r ? ' ' + r + '개월' : '');
  }

  function parseYear(v) { return Number(v) === 2027 ? 2027 : 2026; }

  /* ------------------------------------------------------- 수급개시연령 */

  function pensionAge(birthYear) {
    var y = Math.round(num(birthYear)) || 1986;
    var normal, early;
    if (y <= 1952) { normal = 60; early = 55; }
    else if (y <= 1956) { normal = 61; early = 56; }
    else if (y <= 1960) { normal = 62; early = 57; }
    else if (y <= 1964) { normal = 63; early = 58; }
    else if (y <= 1968) { normal = 64; early = 59; }
    else { normal = 65; early = 60; }
    return {
      birthYear: y,
      normalAge: normal,
      earlyAge: early,
      earlyMinAge: early,
      normalAgeMonths: normal * 12,
      earlyAgeMonths: early * 12,
      deferMaxAge: normal + 5
    };
  }

  /* ----------------------------------------------------------- 크레딧 */

  function creditMonths(children, militaryMonths, year) {
    var y = parseYear(year);
    var b = BASIS[y];
    var ch = clamp(Math.round(num(children)), 0, 10);
    var mm = clamp(Math.round(num(militaryMonths)), 0, 60);
    var birth = 0;
    if (ch >= 1) {
      birth = b.credit.first;
      if (ch >= 2) birth += b.credit.second;
      if (ch >= 3) birth += (ch - 2) * b.credit.thirdPlus;
    }
    var military = 0;
    if (y >= 2027) {
      military = mm; // 2027.1.1. 이후 전역: 복무기간 전부(상한 폐지)
    } else if (mm >= b.credit.militaryMin) {
      military = Math.min(b.credit.militaryCap, mm);
    }
    var parts = [];
    if (ch >= 1) {
      parts.push('첫째 ' + b.credit.first + '개월');
      if (ch >= 2) parts.push('둘째 ' + b.credit.second + '개월');
      if (ch >= 3) parts.push('셋째부터 1명당 ' + b.credit.thirdPlus + '개월');
    }
    if (military > 0) parts.push('군복무 ' + military + '개월');
    return {
      year: y,
      children: ch,
      militaryMonths: mm,
      birth: birth,
      military: military,
      total: birth + military,
      parts: parts,
      rule: y >= 2027
        ? '2027년 기준: 출산 첫째 12·둘째 15·셋째부터 1명당 18개월(상한 없음), 군복무 복무기간 전부'
        : '2026년 기준: 출산 첫째 12·둘째 12·셋째부터 1명당 18개월(상한 없음), 군복무 6개월 이상 최대 12개월'
    };
  }

  /* ----------------------------------------------------- 기본연금액 */

  function coreBasic(o, credits) {
    o = o || {};
    var year = parseYear(o.year);
    var b = BASIS[year];
    var income = Math.max(0, num(o.income));
    var contribMonths = clamp(Math.round(num(o.contribMonths)), 0, 720);
    var extraMonths = clamp(Math.round(num(o.extraMonths)), 0, 720);
    var extraIncome = o.extraIncome === undefined ? income : Math.max(0, num(o.extraIncome));
    var p = pensionAge(o.birthYear);

    var totalContrib = contribMonths + extraMonths;
    var totalMonths = totalContrib + credits.total;
    var A = b.aValue;
    var weightedSum = contribMonths * income + extraMonths * extraIncome
      + credits.birth * A + credits.military * (A / 2);
    var B = totalMonths > 0 ? weightedSum / totalMonths : 0;
    var annualBase = b.multiplier * (A + B);

    var ratio = 0;
    if (totalMonths >= RULES.fullMonths) {
      ratio = 1 + RULES.extraYearRate * (totalMonths - RULES.fullMonths) / 12;
    } else if (totalMonths >= RULES.minPensionMonths) {
      ratio = totalMonths / RULES.fullMonths;
    }
    var rawMonthly = annualBase * ratio / 12;

    // 월 연금액 상한: 가입기간 평균(B)과 최종 5년 평균(현재 소득으로 가정) 중 많은 금액
    var capValue = Math.max(income, extraMonths > 0 ? extraIncome : 0, B);
    var capApplied = rawMonthly > capValue && capValue > 0;
    var monthly = capApplied ? capValue : rawMonthly;

    var incomeClamped = clamp(income, b.minIncome, b.maxIncome);
    var totalYear = Math.floor(totalMonths / 12), totalRem = totalMonths % 12;
    return {
      year: year,
      rate: b.rate,
      employeeRate: b.employeeRate,
      aValue: A,
      aValueYear: b.aValueYear,
      income: income,
      incomeClamped: incomeClamped,
      weightedB: Math.round(B),
      weightedBRaw: B,
      totalMonths: totalMonths,
      contribMonths: totalContrib,
      baseContribMonths: contribMonths,
      extraMonths: extraMonths,
      extraIncome: extraIncome,
      creditMonths: credits.total,
      creditDetail: credits,
      years: totalYear,
      remMonths: totalRem,
      annualBase: Math.round(annualBase),
      ratio: ratio,
      ratioPercent: ratio * 100,
      rawMonthly: Math.round(rawMonthly),
      capValue: Math.round(capValue),
      capApplied: capApplied,
      monthly: Math.round(monthly),
      annual: Math.round(monthly) * 12,
      eligible: totalMonths >= RULES.minPensionMonths,
      premiumTotal: Math.round(incomeClamped * b.rate),
      premiumEmployee: Math.round(incomeClamped * b.employeeRate),
      replacementRate: income > 0 ? monthly / income : 0,
      incomeBelowMin: income > 0 && income < b.minIncome,
      incomeAboveMax: income > b.maxIncome,
      normalAge: p.normalAge,
      earlyAge: p.earlyAge,
      birthYear: p.birthYear
    };
  }

  /**
   * 예상 월 연금액.
   * @param {object} o birthYear, income(평균 기준소득월액), contribMonths(내 납부 월수),
   *   children, militaryMonths, year(2026|2027), extraMonths, extraIncome, includeCredits
   */
  function basicPension(o) {
    o = o || {};
    var year = parseYear(o.year);
    var inc = o.includeCredits !== false;
    var credits = inc ? creditMonths(o.children, o.militaryMonths, year)
      : { year: year, children: 0, militaryMonths: 0, birth: 0, military: 0, total: 0, parts: [] };
    var res = coreBasic(o, credits);
    var noCredits = coreBasic(o, { year: year, children: 0, militaryMonths: 0, birth: 0, military: 0, total: 0, parts: [] });
    res.creditEffect = {
      monthsAdded: credits.total,
      monthlyWithout: noCredits.monthly,
      monthlyWith: res.monthly,
      monthlyDiff: res.monthly - noCredits.monthly,
      totalMonthsWithout: noCredits.totalMonths,
      totalMonthsWith: res.totalMonths
    };
    res.warnings = profileWarnings(o, res);
    return res;
  }

  function profileWarnings(o, res) {
    var out = [];
    if (res.contribMonths + res.extraMonths < 0) out.push('가입기간을 확인하세요.');
    if (res.totalMonths < RULES.minPensionMonths) {
      out.push('가입기간이 10년(120개월) 미만이면 노령연금이 아니라 반환일시금 대상입니다.');
    }
    if (res.incomeBelowMin) out.push('입력한 기준소득월액이 하한 410,000원보다 낮아 보험료는 하한(410,000원)으로 계산됩니다.');
    if (res.incomeAboveMax) out.push('입력한 기준소득월액이 상한 6,590,000원을 넘어 보험료는 상한(6,590,000원)으로 계산됩니다.');
    if (res.birthYear > 2008) out.push('출생연도 기준 만 18세 미만은 국민연금 가입 대상이 아닙니다.');
    if (parseYear(o.year) === 2026 && num(o.militaryMonths) > 0 && num(o.militaryMonths) < 6) {
      out.push('2026년 기준 군복무 크레딧은 6개월 이상 복무해야 인정됩니다(최대 12개월).');
    }
    if (res.capApplied) out.push('산식 금액이 가입기간 평균 기준소득월액(B값) 상한을 넘어 B값 ' + formatWon(res.capValue) + '으로 조정했습니다.');
    if (res.years > 40) out.push('가입기간이 40년을 넘으면 초과 1년마다 5%를 더하지만, 실제 상한·가입 가능 기간은 공단 조회로 확인하세요.');
    return out;
  }

  /* -------------------------------------------- 조기·정상·연기 비교 */

  function timingOption(offsetYears, baseMonthly, birthYear, lifeYears) {
    var p = pensionAge(birthYear);
    var off = Math.round(num(offsetYears));
    off = clamp(off, -RULES.maxEarlyYears, RULES.maxDeferYears);
    var normalMonths = p.normalAge * 12;
    var startMonths = normalMonths + off * 12;
    var factor = off < 0 ? 1 - RULES.earlyYearReduction * (-off) : 1 + RULES.deferYearIncrease * off;
    var monthly = Math.round(num(baseMonthly) * factor);
    var lifeMonths = Math.round(num(lifeYears) * 12);
    var payMonthsToLife = Math.max(0, lifeMonths - startMonths);
    var lifetime = payMonthsToLife * monthly;

    var label;
    if (off === 0) label = '정상 수령 (' + p.normalAge + '세)';
    else if (off < 0) label = '조기 ' + (-off) + '년 (' + (p.normalAge + off) + '세)';
    else label = '연기 ' + off + '년 (' + (p.normalAge + off) + '세)';

    var breakEven = null;
    if (off < 0 && factor < 1) {
      // 조기 수령을 정상 수령이 따라잡는 개월: D×factor/(1−factor)
      // (월 연금 반올림값이 아니라 지급률 factor로 계산해 반올림 오차를 없앤다)
      var d = normalMonths - startMonths;
      var x = d * factor / (1 - factor);
      breakEven = normalMonths + x;
    } else if (off > 0 && factor > 1) {
      // 연기 시작 이후 y개월: (D+y)×1 = y×factor → y = D/(factor−1)
      var d2 = startMonths - normalMonths;
      var y2 = d2 / (factor - 1);
      breakEven = startMonths + y2;
    }

    return {
      offset: off,
      label: label,
      startAge: p.normalAge + off,
      startAgeMonths: startMonths,
      startAgeText: formatAgeMonths(startMonths),
      factor: factor,
      factorPercent: factor * 100,
      monthly: monthly,
      annual: monthly * 12,
      payMonthsToLife: payMonthsToLife,
      lifetime: lifetime,
      breakEvenAgeMonths: breakEven,
      breakEvenAgeText: breakEven === null ? '–' : formatAgeMonths(breakEven),
      breakEvenMonthsRounded: breakEven === null ? null : Math.ceil(breakEven - 1e-9)
    };
  }

  /**
   * 조기·정상·연기 연금 비교 + 나이별 누적 수령액 + 손익분기.
   * @param {object} o baseMonthly, birthYear, year, lifeYears, offset, earnings(조기 수령 중 월 소득금액)
   */
  function timingCompare(o) {
    o = o || {};
    var year = parseYear(o.year);
    var b = BASIS[year];
    var baseMonthly = Math.max(0, num(o.baseMonthly));
    var birthYear = Math.round(num(o.birthYear)) || 1986;
    var lifeYears = clamp(num(o.lifeYears) || 85, 50, 110);
    var p = pensionAge(birthYear);
    var earnings = Math.max(0, num(o.earnings));
    var offsets = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5];
    var options = offsets.map(function (off) { return timingOption(off, baseMonthly, birthYear, lifeYears); });
    var normal = options[5];
    var selectedOffset = clamp(Math.round(num(o.offset)), -5, 5);
    var selected = options[selectedOffset + 5];

    options.forEach(function (op) {
      op.vsNormalLifetime = op.lifetime - normal.lifetime;
      op.vsNormalMonthly = op.monthly - normal.monthly;
      op.earlyStop = op.offset < 0 && earnings > b.aValue;
      op.earlyIncomeOk = op.offset < 0 ? earnings <= b.aValue : null;
    });

    // Compare only options available under the stated income assumption.
    var best = options.filter(function (op) { return !op.earlyStop; }).reduce(function (bestSoFar, op) {
      return op.lifetime > bestSoFar.lifetime ? op : bestSoFar;
    }, normal);

    var cumulativeAges = [60, 65, 70, 75, 80, 85, 90, 95, 100].filter(function (a) { return a >= p.earlyAge; });
    var columns = [-5, -3, 0, 3, 5].map(function (off) {
      var op = options[off + 5];
      return {
        offset: off,
        label: off === 0 ? '정상' : (off < 0 ? '조기 ' + (-off) + '년' : '연기 ' + off + '년'),
        factorPercent: op.factorPercent,
        monthly: op.monthly,
        breakEvenAgeText: op.breakEvenAgeText
      };
    });
    var cumulative = cumulativeAges.map(function (age) {
      var ageMonths = age * 12;
      var cells = columns.map(function (col) {
        var op = options[col.offset + 5];
        var months = Math.max(0, ageMonths - op.startAgeMonths);
        return {
          offset: col.offset,
          months: months,
          amount: months * op.monthly,
          active: !op.earlyStop && ageMonths >= op.startAgeMonths
        };
      });
      return { age: age, ageLabel: '만 ' + age + '세', cells: cells };
    });

    return {
      year: year,
      aValue: b.aValue,
      baseMonthly: Math.round(baseMonthly),
      birthYear: birthYear,
      normalAge: p.normalAge,
      earlyAge: p.earlyAge,
      earlyMinAge: p.earlyAge,
      deferMaxAge: p.deferMaxAge,
      lifeYears: lifeYears,
      earnings: earnings,
      earlyEarningsLimit: b.aValue,
      earlyBlockedByEarnings: earnings > b.aValue,
      selected: selected,
      normal: normal,
      best: best,
      options: options,
      columns: columns,
      cumulative: cumulative,
      warnings: (function () {
        var w = [];
        if (baseMonthly <= 0) w.push('①탭에서 예상 월 연금액을 먼저 입력하세요(가입기간 10년 이상).');
        if (earnings > b.aValue) w.push('조기노령연금 수령 중 월평균 소득금액이 A값(' + formatWon(b.aValue) + ')을 넘으면 그 기간 지급이 정지됩니다.');
        if (earnings > b.aValue + 2000000) w.push('정상 수령개시연령부터 5년 이내 소득이 A값+200만원(' + formatWon(b.aValue + 2000000) + ') 이상이면 노령연금이 소득 수준에 따라 감액될 수 있습니다(2026.6.17. 시행).');
        return w;
      })()
    };
  }

  /* ------------------------------------ 임의가입·추납 손익분기 */

  function extraPlan(mode, o) {
    o = o || {};
    var year = parseYear(o.year);
    var b = BASIS[year];
    var p = pensionAge(o.birthYear);
    var income = Math.max(0, num(o.income));
    var contribMonths = clamp(Math.round(num(o.contribMonths)), 0, 720);
    var extraMonths = clamp(Math.round(num(o.extraMonths)), 0, 720);
    var lifeYears = clamp(num(o.lifeYears) || 85, 50, 110);
    var rawPremiumIncome = mode === 'voluntary'
      ? Math.max(0, num(o.voluntaryIncome) || b.medianIncome)
      : Math.max(0, num(o.backpayIncome) || income || 3000000);

    var minIncome = mode === 'voluntary' ? b.medianIncome : b.minIncome;
    var maxIncome = b.maxIncome;
    if (mode === 'backpay' && o.voluntaryCap) maxIncome = b.aValue;
    var premiumIncome = clamp(rawPremiumIncome, minIncome, maxIncome);
    var premiumPerMonth = floor10(premiumIncome * b.rate);
    var totalPremium = premiumPerMonth * extraMonths;

    var before = basicPension({
      year: year, birthYear: o.birthYear, income: income, contribMonths: contribMonths,
      children: o.children, militaryMonths: o.militaryMonths
    });
    var after = basicPension({
      year: year, birthYear: o.birthYear, income: income, contribMonths: contribMonths,
      children: o.children, militaryMonths: o.militaryMonths,
      extraMonths: extraMonths, extraIncome: premiumIncome
    });
    var deltaMonthly = after.monthly - before.monthly;
    var paybackMonths = deltaMonthly > 0 ? Math.ceil(totalPremium / deltaMonthly) : null;
    var paybackAgeMonths = paybackMonths === null ? null : p.normalAge * 12 + paybackMonths;
    var monthsToLife = Math.max(0, lifeYears - p.normalAge) * 12;
    var lifetimeExtra = deltaMonthly * monthsToLife;
    var netByLife = lifetimeExtra - totalPremium;

    return {
      mode: mode,
      label: mode === 'voluntary' ? '임의가입' : '추납',
      year: year,
      rate: b.rate,
      premiumIncomeRaw: rawPremiumIncome,
      premiumIncome: premiumIncome,
      premiumIncomeClamped: rawPremiumIncome !== premiumIncome,
      minIncome: minIncome,
      maxIncome: maxIncome,
      premiumPerMonth: premiumPerMonth,
      extraMonths: extraMonths,
      totalPremium: totalPremium,
      before: before,
      after: after,
      deltaMonthly: deltaMonthly,
      paybackMonths: paybackMonths,
      paybackText: paybackMonths === null ? '–' : formatMonths(paybackMonths),
      paybackAgeMonths: paybackAgeMonths,
      paybackAgeText: paybackAgeMonths === null ? '–' : formatAgeMonths(paybackAgeMonths),
      monthsToLife: monthsToLife,
      lifetimeExtra: lifetimeExtra,
      netByLife: netByLife,
      profitableByLife: netByLife > 0
    };
  }

  /**
   * 임의가입 vs 추납 비교. 같은 추가 가입기간(extraMonths)을 넣었을 때
   * 월 보험료·총 납부액·늘어나는 월 연금·회수 기간·기대수명까지 순이익을 비교한다.
   */
  function extraCompare(o) {
    o = o || {};
    var year = parseYear(o.year);
    var b = BASIS[year];
    var p = pensionAge(o.birthYear);
    var contribMonths = clamp(Math.round(num(o.contribMonths)), 0, 720);
    var extraMonths = clamp(Math.round(num(o.extraMonths)), 0, 720);
    var lifeYears = clamp(num(o.lifeYears) || 85, 50, 110);

    var voluntary = extraPlan('voluntary', o);
    var backpay = extraPlan('backpay', o);

    var neededFor10 = Math.max(0, RULES.minPensionMonths - contribMonths);
    var tenYear = null;
    if (neededFor10 > 0) {
      var o10 = {};
      for (var k in o) { if (Object.prototype.hasOwnProperty.call(o, k)) o10[k] = o[k]; }
      o10.extraMonths = neededFor10;
      tenYear = {
        neededMonths: neededFor10,
        voluntary: extraPlan('voluntary', o10),
        backpay: extraPlan('backpay', o10)
      };
    }

    var warnings = [];
    if (extraMonths > RULES.backpayMaxMonths) {
      warnings.push('추납은 최대 119개월까지만 신청할 수 있습니다. 임의가입은 60세 미만까지 가능합니다.');
    }
    if (contribMonths < RULES.baseMonths && contribMonths + extraMonths < RULES.baseMonths) {
      warnings.push('추가 가입 후에도 10년(120개월)이 안 되면 노령연금 대상이 되지 않습니다. 10년 채우기 시나리오를 확인하세요.');
    }
    if (contribMonths + extraMonths > 480) {
      warnings.push('총 가입기간이 40년(480개월)을 넘으면 초과 1년마다 5%를 더하지만, 공단 예상연금 조회로 확인하는 것이 정확합니다.');
    }
    if (year === 2027) {
      warnings.push('2027년 임의가입 최저 기준소득월액(중위수)은 2027년 4월에 새로 고시됩니다. 1~3월은 1,013,000원 기준입니다.');
    }

    return {
      year: year,
      rate: b.rate,
      aValue: b.aValue,
      minIncome: b.minIncome,
      maxIncome: b.maxIncome,
      medianIncome: b.medianIncome,
      contribMonths: contribMonths,
      extraMonths: extraMonths,
      lifeYears: lifeYears,
      birthYear: p.birthYear,
      normalAge: p.normalAge,
      normalAgeText: '만 ' + p.normalAge + '세',
      before: voluntary.before,
      voluntary: voluntary,
      backpay: backpay,
      tenYear: tenYear,
      warnings: warnings
    };
  }

  /* -------------------------------------------------------- 공개 */

  return {
    BASIS: BASIS,
    RULES: RULES,
    num: num,
    clamp: clamp,
    parseYear: parseYear,
    pensionAge: pensionAge,
    creditMonths: creditMonths,
    basicPension: basicPension,
    timingOption: timingOption,
    timingCompare: timingCompare,
    extraPlan: extraPlan,
    extraCompare: extraCompare,
    formatWon: formatWon,
    formatNumber: formatNumber,
    formatPercent: formatPercent,
    formatMonths: formatMonths,
    formatAgeMonths: formatAgeMonths
  };
});
