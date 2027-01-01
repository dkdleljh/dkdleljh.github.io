/*!
 * 건강보험 피부양자 자격 · 지역가입자 건보료 · 임의계속가입 비교 계산기 — 계산 엔진
 *
 * 화면과 분리된 순수 함수 모음입니다. 브라우저에서는 window.NhisDep,
 * 테스트(Node/quickjs)에서는 module.exports로 같은 객체를 노출합니다.
 *
 * 기준 (2027년 1월 확인)
 *  - 건강보험료율 7.19%, 노인장기요양보험료율 0.9994%(건강보험료의 약 13.90%)
 *    (국민건강보험공단 2027년도 보험료율 안내)
 *  - 지역가입자 재산보험료부과점수당 금액 211.5원, 월 보험료 하한 20,160원 · 상한 4,715,790원
 *    (「월별 건강보험료액의 상한과 하한에 관한 고시」 보건복지부고시 제2026-280호, 2027.1.1. 시행)
 *  - 지역가입자 소득월액: 이자·배당·사업·기타소득 100%, 근로·연금소득 50%,
 *    이자·배당은 합계 1,000만원 이하이면 제외 (「국민건강보험법 시행규칙」 제44조)
 *  - 소득월액 28만원 이하이면 하한액을 보험료율로 나눈 값을 소득월액으로 본다(같은 조 제3항)
 *  - 재산: 토지·건축물·주택·선박·항공기의 재산세 과세표준 + 임차 보증금·월세 평가액의 30%
 *    에서 1억원과 주택금융부채 공제 인정액을 뺀 금액을 60등급 표(시행령 별표 4)로 환산
 *  - 피부양자: 「국민건강보험법 시행규칙」 별표 1(부양요건)·별표 1의2(소득·재산요건)
 *  - 임의계속가입: 「국민건강보험법」 제110조, 시행령 제77조, 시행규칙 제62조·제63조
 *  - 임의계속가입자 보험료: 최근 12개월 평균 보수월액 × 7.19%에서 50%를 경감한 뒤
 *    보수 외 소득월액보험료를 더한다(「보험료 경감고시」 제9조, 보건복지부고시 제2025-221호,
 *    2026.1.1. 시행). 장기요양보험료는 경감이 끝난 건강보험료에 약 13.90%를 곱해 산정한다
 *    (「국민건강보험법」 제73조, 경감 적용 후 건강보험료 기준 — 공단 상담실무 기준).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.NhisDep = api;
  }
}(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var BASIS = {
    year: 2027,
    healthRate: 0.0719,          // 건강보험료율 7.19%
    ltciRate: 0.009994,          // 노인장기요양보험료율 0.9994%
    ltciOfHealth: 0.1390, // 장기요양보험료 = 건강보험료 × 약 13.90%
    pointValue: 211.5,           // 재산보험료부과점수당 금액
    minPremium: 20160,           // 지역가입자·직장가입자 보수월액보험료 월 하한
    maxPremium: 4715790,         // 지역가입자 월별 보험료액 상한
    maxWorkplacePremium: 9431580, // 직장가입자 보수월액보험료 상한
    incomeFloorMonthly: 280000,  // 소득월액 28만원 이하 → 하한 기준
    interestExemptCap: 10000000, // 이자·배당 합계 1,000만원 이하이면 소득월액에서 제외
    propertyBaseDeduction: 100000000, // 재산 기본공제 1억원
    propertyDebtCap: 50000000,   // 주택금융부채 공제 인정액 상한(1세대 1주택)
    rentEvalRate: 0.3,           // 임차 보증금·월세 평가율 30%
    monthlyRentFactor: 40,       // 월세 1만원 = 보증금 40만원으로 평가
    dependent: {
      incomeCap: 20000000,           // 합산소득 연 2,000만원
      businessNoRegistrationCap: 5000000, // 사업자등록 없을 때 사업소득 연 500만원
      propertyCap: 540000000,        // 재산세 과세표준 5.4억원
      propertyHighCap: 900000000,    // 5.4억 초과 ~ 9억
      propertyHighIncomeCap: 10000000, // 그 구간의 연 소득 1,000만원
      siblingPropertyCap: 180000000  // 형제·자매 1.8억원
    },
    arbitraryMonths: 36,             // 임의계속가입 최대 36개월
    arbitraryApplyMonths: 2,         // 최초 지역보험료 납부기한부터 2개월 이내 신청
    arbitraryDiscountRate: 0.5,      // 임의계속가입자 보수월액보험료 50% 경감(「보험료 경감고시」 제9조)
    arbitraryCareerDays: 365,        // 퇴직 전 18개월 중 통산 1년(365일)
    arbitraryCareerWindow: 18
  };

  // 시행령 별표 4 — 재산등급별 점수(공제 후 재산금액, 단위 만원)
  var PROPERTY_GRADES = [
    [450, 22], [900, 44], [1350, 66], [1800, 97], [2250, 122], [2700, 146],
    [3150, 171], [3600, 195], [4050, 219], [4500, 244], [5020, 268], [5590, 294],
    [6220, 320], [6930, 344], [7710, 365], [8590, 386], [9570, 412], [10700, 439],
    [11900, 465], [13300, 490], [14800, 516], [16400, 535], [18300, 559], [20400, 586],
    [22700, 611], [25300, 637], [28100, 659], [31300, 681], [34900, 706], [38800, 731],
    [43200, 757], [48100, 785], [53600, 812], [59700, 841], [66500, 881], [74000, 921],
    [82400, 961], [91800, 1001], [103000, 1041], [114000, 1091], [127000, 1141], [142000, 1191],
    [158000, 1241], [176000, 1291], [196000, 1341], [218000, 1391], [242000, 1451], [270000, 1511],
    [300000, 1571], [330000, 1641], [363000, 1711], [399300, 1781], [439230, 1851], [483153, 1921],
    [531468, 1991], [584615, 2061], [643077, 2131], [707385, 2201], [778124, 2271], [Infinity, 2341]
  ];

  var RELATION_LABELS = {
    spouse: '배우자(사실혼 포함)',
    ascendant: '직계존속(부모·조부모·배우자의 부모)',
    descendant: '직계비속(자녀·손자녀 및 그 배우자)',
    sibling: '형제·자매'
  };

  /* --------------------------------------------------------------- 유틸 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function round(v) { return Math.round(num(v)); }

  function formatWon(v) {
    var n = Math.round(num(v));
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  function formatMan(v) {
    var man = Math.round(num(v) / 10000);
    return String(man).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '만원';
  }

  /* --------------------------------------------------- 지역가입자 소득 */

  /**
   * 지역가입자 소득월액과 소득분 보험료.
   * 이자·배당은 합계 1,000만원을 넘을 때만 전액 반영하고, 근로·연금소득은 50%만 넣는다.
   */
  function incomeMonthly(input) {
    var i = input || {};
    var business = Math.max(0, num(i.business));
    var wage = Math.max(0, num(i.wage));
    var pension = Math.max(0, num(i.pension));
    var interest = Math.max(0, num(i.interest));
    var other = Math.max(0, num(i.other));

    var interestCounted = interest > BASIS.interestExemptCap ? interest : 0;
    var annual = business + wage * 0.5 + pension * 0.5 + interestCounted + other;
    var rawMonthly = annual / 12;
    var floored = rawMonthly <= BASIS.incomeFloorMonthly;
    var appliedMonthly = floored ? BASIS.minPremium / BASIS.healthRate : rawMonthly;
    var premium = floored ? BASIS.minPremium : round(rawMonthly * BASIS.healthRate);

    return {
      business: business,
      wage: wage,
      pension: pension,
      interest: interest,
      other: other,
      interestCounted: interestCounted,
      interestExcluded: interest > 0 && interestCounted === 0,
      annual: annual,
      rawMonthly: rawMonthly,
      monthly: appliedMonthly,
      floored: floored,
      premium: premium,
      rate: BASIS.healthRate
    };
  }

  /* -------------------------------------------------- 지역가입자 재산 */

  function gradeOf(base) {
    var man = Math.max(0, num(base)) / 10000;
    for (var k = 0; k < PROPERTY_GRADES.length; k++) {
      if (man <= PROPERTY_GRADES[k][0]) {
        return { grade: k + 1, score: PROPERTY_GRADES[k][1], upper: PROPERTY_GRADES[k][0] };
      }
    }
    return { grade: 60, score: PROPERTY_GRADES[59][1], upper: Infinity };
  }

  /**
   * 재산보험료부과점수. 재산세 과세표준 + 임차 보증금·월세 평가액에서
   * 1억원과 주택금융부채 공제 인정액을 뺀 금액을 60등급 표로 환산한다.
   */
  function propertyScore(input) {
    var p = input || {};
    var taxBase = Math.max(0, num(p.taxBase));
    var deposit = Math.max(0, num(p.deposit));
    var monthlyRent = Math.max(0, num(p.monthlyRent));
    var debt = clamp(num(p.debtDeduction), 0, BASIS.propertyDebtCap);

    var rentEvaluated = (deposit + monthlyRent * BASIS.monthlyRentFactor) * BASIS.rentEvalRate;
    var evaluated = taxBase + rentEvaluated;
    var base = Math.max(0, evaluated - BASIS.propertyBaseDeduction - debt);
    var g = gradeOf(base);

    return {
      taxBase: taxBase,
      deposit: deposit,
      monthlyRent: monthlyRent,
      rentEvaluated: rentEvaluated,
      evaluated: evaluated,
      debtDeduction: debt,
      base: base,
      grade: base > 0 ? g.grade : 0,
      score: base > 0 ? g.score : 0,
      premium: round((base > 0 ? g.score : 0) * BASIS.pointValue),
      pointValue: BASIS.pointValue
    };
  }

  /* ----------------------------------------------- 지역가입자 월 보험료 */

  function floor10(v) { return Math.floor(v / 10 + 1e-8) * 10; }
  function regionalPremium(input) {
    var inc = incomeMonthly(input && input.income);
    var prop = propertyScore(input && input.property);

    var raw = inc.premium + prop.premium;
    var health = clamp(floor10(raw), BASIS.minPremium, BASIS.maxPremium);
    var ltci = floor10(health * BASIS.ltciOfHealth);

    return {
      income: inc,
      property: prop,
      healthRaw: raw,
      health: health,
      ltci: ltci,
      total: health + ltci,
      floored: inc.floored,
      capped: raw > BASIS.maxPremium,
      minApplied: raw <= BASIS.minPremium,
      rate: BASIS.healthRate,
      ltciRate: BASIS.ltciRate,
      ltciOfHealth: BASIS.ltciOfHealth
    };
  }

  /* ------------------------------------------------- 피부양자 자격 판정 */

  /**
   * 부양요건(별표 1)과 소득·재산요건(별표 1의2)을 모두 확인한다.
   * 형제·자매는 미혼이면서 30세 미만·65세 이상·장애인·국가유공(보훈) 상이자일 때만 부양요건을 통과한다.
   */
  function dependentCheck(input) {
    var d = input || {};
    var relation = RELATION_LABELS[d.relation] ? d.relation : 'spouse';
    var sibling = relation === 'sibling';

    var age = Math.max(0, num(d.age));
    var disabled = !!d.disabled;
    var veteran = !!d.veteran;
    var unmarried = d.unmarried === undefined ? true : !!d.unmarried;
    var registeredBusiness = !!d.registeredBusiness;
    var businessIncome = Math.max(0, num(d.businessIncome));
    var rentalIncome = !!d.rentalIncome;
    var totalIncome = Math.max(0, num(d.totalIncome));
    var taxBase = Math.max(0, num(d.taxBase));
    var married = !!d.married;
    var spouseMeets = d.spouseMeets === undefined ? true : !!d.spouseMeets;

    var cap = BASIS.dependent;
    var checks = [];

    function add(key, label, pass, detail) {
      checks.push({ key: key, label: label, pass: !!pass, detail: detail });
    }

    // 1) 부양요건
    if (sibling) {
      var ageOk = age < 30 || age >= 65;
      var statusOk = ageOk || disabled || veteran;
      var reason = [];
      if (!unmarried) reason.push('기혼');
      if (!statusOk) reason.push('30세 이상 65세 미만이며 장애·국가유공에 해당하지 않음');
      add('relation', '부양요건 — 형제·자매 특례', unmarried && statusOk,
        reason.length ? reason.join(' · ') + ' → 형제·자매는 피부양자가 될 수 없습니다.' :
          '미혼이면서 ' + (ageOk ? (age < 30 ? '30세 미만' : '65세 이상') : (disabled ? '장애인' : '국가유공·보훈 상이자')) + ' 요건을 충족합니다.');
    } else {
      add('relation', '부양요건 — 가족관계', true,
        RELATION_LABELS[relation] + ' — 부양요건 대상 가족입니다.');
    }

    // 2) 소득요건
    if (rentalIncome) {
      add('rental', '주택임대소득 없음', false,
        '주택임대소득이 있으면 사업자등록 여부와 관계없이 피부양자가 될 수 없습니다.');
    } else {
      add('rental', '주택임대소득 없음', true, '주택임대소득이 없습니다.');
    }

    var businessPass;
    var businessDetail;
    if (disabled || veteran) {
      businessPass = businessIncome <= cap.businessNoRegistrationCap;
      businessDetail = '장애인·국가유공(보훈) 상이자는 사업자등록 여부와 관계없이 사업소득 연 500만원 이하이면 사업소득이 없는 것으로 봅니다. 현재 ' + formatMan(businessIncome) + '.';
    } else if (registeredBusiness) {
      businessPass = businessIncome <= 0;
      businessDetail = businessPass
        ? '사업자등록이 있어도 사업소득이 없으면 인정됩니다.'
        : '사업자등록이 있는 경우 사업소득이 1원이라도 있으면 피부양자가 될 수 없습니다. 현재 ' + formatMan(businessIncome) + '.';
    } else {
      businessPass = businessIncome <= cap.businessNoRegistrationCap;
      businessDetail = businessPass
        ? '사업자등록이 없고 사업소득이 연 500만원 이하이면 사업소득이 없는 것으로 봅니다. 현재 ' + formatMan(businessIncome) + '.'
        : '사업자등록이 없어도 사업소득이 연 500만원을 넘으면 피부양자가 될 수 없습니다. 현재 ' + formatMan(businessIncome) + '.';
    }
    add('business', '사업소득 요건', businessPass, businessDetail);

    add('income', '합산소득 연 2,000만원 이하',
      totalIncome <= cap.incomeCap,
      '사업·금융·연금·근로·기타소득을 모두 합한 금액이 연 2,000만원 이하여야 합니다. 현재 ' + formatMan(totalIncome) + '.');

    if (married) {
      add('spouse', '배우자도 같은 요건 충족', spouseMeets,
        spouseMeets
          ? '기혼 피부양자는 부부 모두 소득·재산요건을 충족해야 하며, 두 사람 모두 기준 안에 있습니다.'
          : '기혼 피부양자는 부부 모두 소득·재산요건을 충족해야 합니다. 배우자 중 한 사람이라도 넘으면 자격을 잃습니다.');
    }

    // 3) 재산요건
    var propertyPass;
    var propertyDetail;
    if (sibling) {
      propertyPass = taxBase <= cap.siblingPropertyCap;
      propertyDetail = '형제·자매는 재산세 과세표준 합계가 1억 8,000만원 이하여야 합니다. 현재 ' + formatMan(taxBase) + '.';
    } else if (taxBase <= cap.propertyCap) {
      propertyPass = true;
      propertyDetail = '재산세 과세표준 합계 5억 4,000만원 이하로 재산요건을 충족합니다. 현재 ' + formatMan(taxBase) + '.';
    } else if (taxBase <= cap.propertyHighCap) {
      propertyPass = totalIncome <= cap.propertyHighIncomeCap;
      propertyDetail = propertyPass
        ? '5억 4,000만원 초과 ~ 9억원 이하 구간이며 연 소득이 1,000만원 이하라 인정됩니다. 현재 과세표준 ' + formatMan(taxBase) + ' · 소득 ' + formatMan(totalIncome) + '.'
        : '과세표준이 5억 4,000만원을 넘는 구간에서는 연 소득이 1,000만원 이하여야 합니다. 현재 소득 ' + formatMan(totalIncome) + '으로 기준을 넘습니다.';
    } else {
      propertyPass = false;
      propertyDetail = '재산세 과세표준 합계가 9억원을 넘으면 소득과 관계없이 피부양자가 될 수 없습니다. 현재 ' + formatMan(taxBase) + '.';
    }
    add('property', '재산요건', propertyPass, propertyDetail);

    var failed = [];
    for (var k = 0; k < checks.length; k++) {
      if (!checks[k].pass) failed.push(checks[k]);
    }

    return {
      eligible: failed.length === 0,
      relation: relation,
      relationLabel: RELATION_LABELS[relation],
      checks: checks,
      failed: failed,
      passedCount: checks.length - failed.length,
      totalCount: checks.length,
      totalIncome: totalIncome,
      taxBase: taxBase,
      businessIncome: businessIncome,
      sibling: sibling,
      caps: cap
    };
  }

  /* --------------------------------------------------- 임의계속가입 */

  /**
   * 임의계속가입 보험료.
   * 건강보험료 = (최근 12개월 평균 보수월액 × 7.19% × 50%) + 보수 외 소득월액보험료.
   * 50% 경감은 「보험료 경감고시」 제9조에 따라 임의계속가입자에게 자동 적용되고,
   * 경감은 보수월액분에만 붙는다(보수 외 소득월액보험료는 경감 대상이 아니다).
   * 노인장기요양보험료는 경감이 끝난 건강보험료 × 약 13.90%로 함께 낮아진다.
   */
  function arbitraryPremium(input) {
    var a = input || {};
    var avgPay = Math.max(0, num(a.avgPay));
    var extra = Math.max(0, num(a.extraMonthlyIncome));

    var payPremiumFull = avgPay > 0 ? clamp(floor10(avgPay * BASIS.healthRate), BASIS.minPremium, BASIS.maxWorkplacePremium) : 0;
    var payPremium = floor10(payPremiumFull * BASIS.arbitraryDiscountRate);
    var discount = payPremiumFull - payPremium;
    var extraPremium = Math.min(BASIS.maxPremium, floor10(extra * BASIS.healthRate));
    var health = payPremium + extraPremium;
    var ltci = floor10(health * BASIS.ltciOfHealth);

    // 직장 재직 중 본인이 부담하던 금액(보수월액보험료의 절반 + 그 장기요양보험료)
    var employeeOnly = floor10(payPremiumFull / 2);
    var employeeOnlyLtci = floor10(employeeOnly * BASIS.ltciOfHealth);

    return {
      avgPay: avgPay,
      extraMonthlyIncome: extra,
      payPremiumFull: payPremiumFull,   // 경감 전 보수월액보험료
      payPremium: payPremium,           // 50% 경감 후 보수월액보험료
      discountRate: BASIS.arbitraryDiscountRate,
      discount: discount,               // 경감액(월)
      discountMonths: BASIS.arbitraryMonths,
      discountTotal: discount * BASIS.arbitraryMonths,
      extraPremium: extraPremium,
      health: health,
      ltci: ltci,
      total: health + ltci,
      capped: payPremium + extraPremium > BASIS.maxWorkplacePremium,
      employeeShare: employeeOnly + employeeOnlyLtci,
      employerShare: (health - employeeOnly) + (ltci - employeeOnlyLtci),
      months: BASIS.arbitraryMonths
    };
  }

  /**
   * 임의계속가입과 지역가입자 보험료를 같은 달 기준으로 비교한다.
   * 차액이 양수면 임의계속가입이 그만큼 싸다.
   */
  function compare(input) {
    var a = arbitraryPremium(input);
    var r = regionalPremium(input);
    var diff = r.total - a.total;
    var better = diff > 0 ? 'arbitrary' : (diff < 0 ? 'regional' : 'same');
    var months = BASIS.arbitraryMonths;

    return {
      arbitrary: a,
      regional: r,
      monthlyDiff: diff,
      absDiff: Math.abs(diff),
      better: better,
      months: months,
      cumulative: diff * months,
      // 자격 요건 충족 여부(퇴직 전 18개월 중 통산 1년 이상)
      careerOk: input && input.careerDays >= BASIS.arbitraryCareerDays,
      careerDays: input ? Math.max(0, num(input.careerDays)) : 0,
      // 신청 기한(최초 지역보험료 납부기한부터 2개월)
      applyWindowMonths: BASIS.arbitraryApplyMonths
    };
  }

  /* ------------------------------------------------------------- 요약 */

  function summary(input) {
    var d = dependentCheck(input && input.dependent);
    var r = regionalPremium(input && input.regional);
    var c = compare(input && input.compare);
    return { dependent: d, regional: r, compare: c };
  }

  return {
    BASIS: BASIS,
    PROPERTY_GRADES: PROPERTY_GRADES,
    RELATION_LABELS: RELATION_LABELS,
    num: num,
    round: round,
    formatWon: formatWon,
    formatMan: formatMan,
    incomeMonthly: incomeMonthly,
    propertyScore: propertyScore,
    regionalPremium: regionalPremium,
    dependentCheck: dependentCheck,
    arbitraryPremium: arbitraryPremium,
    compare: compare,
    summary: summary
  };
}));
