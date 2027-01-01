/*!
 * 전기요금 누진제 · 복지할인 · 냉난방비 계산기 — 순수 계산 엔진 (DOM 없음, Node/quickjs 테스트 가능)
 *
 * 기준 (2026-12-25 확인):
 *  - 한국전력 「전기요금표(주택용-저압/고압)」 적용일자 2023. 5. 16. / 2023. 11. 9. (동일 수치)
 *      저압: 기본 910·1,600·7,300원, 전력량 120.0·214.6·307.3원/kWh, 슈퍼유저 736.2원/kWh
 *      고압: 기본 730·1,260·6,060원, 전력량 105.0·174.0·242.3원/kWh, 슈퍼유저 593.3원/kWh
 *      하계(7.1~8.31) 구간 300/450kWh, 기타계절 구간 200/400kWh
 *      슈퍼유저: 하계(7.1~8.31)·동계(12.1~2월 말) 1,000kWh 초과분
 *  - 기후환경요금 9.0원/kWh (2023.1~), 연료비조정단가 +5.0원/kWh (2026 4분기·2027 1분기)
 *  - 부가가치세 10% (원 미만 4사5입), 전력산업기반기금 2.7% (10원 미만 절사), 청구 합계 10원 미만 절사
 *  - 복지할인(기본공급약관 제67조·시행세칙 제48조): 여름철(6.1~8.31) 한도 상향
 *  - 복지할인 대상 중 월 200kWh 이하 사용 가구: 추가감액(저압 4,000원·고압 2,500원 한도) 후 복지할인
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.ElectricityBillCalc = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var RATES = {
    low: {
      key: 'low', name: '주택용 저압', short: '저압',
      tiers: [{ base: 910, rate: 120.0 }, { base: 1600, rate: 214.6 }, { base: 7300, rate: 307.3 }],
      superRate: 736.2
    },
    high: {
      key: 'high', name: '주택용 고압', short: '고압',
      tiers: [{ base: 730, rate: 105.0 }, { base: 1260, rate: 174.0 }, { base: 6060, rate: 242.3 }],
      superRate: 593.3
    }
  };

  var CONSTANTS = {
    climateRate: 9.0,          // 원/kWh — 기후환경요금 (2023. 1.~)
    fuelRate: 5.0,             // 원/kWh — 연료비조정단가 (2026 4분기·2027 1분기 동결)
    vatRate: 0.10,             // 부가가치세
    fundRate: 0.027,           // 전력산업기반기금 (2025. 7. 1. 사용분부터)
    minChargeLow: 1000,        // 주택용 월간 최저요금(저압)
    superThreshold: 1000,      // 슈퍼유저 기준 kWh
    extraReduceLow: 4000,      // 200kWh 이하 복지할인 대상 추가감액 한도 (저압)
    extraReduceHigh: 2500,     // 200kWh 이하 복지할인 대상 추가감액 한도 (고압)
    extraReduceKwh: 200,
    rateApplied: '2023-05-16/2023-11-09',
    fuelPeriod: '2026년 4분기 · 2027년 1분기',
    checkedOn: '2026-12-25'
  };

  var WELFARE_OPTIONS = [
    { key: 'none', label: '해당 없음', type: 'none' },
    { key: 'disability', label: '장애의 정도가 심한 장애인', type: 'protected' },
    { key: 'veteran', label: '국가·5·18민주 유공자 1~3급 상이자', type: 'protected' },
    { key: 'independence', label: '독립유공자(또는 권리를 이전받은 유족 1명)', type: 'protected' },
    { key: 'livelihood', label: '기초생활수급자 (생계·의료급여)', type: 'livelihood' },
    { key: 'housing', label: '기초생활수급자 (주거·교육급여)', type: 'housing' },
    { key: 'nearpoor', label: '차상위계층', type: 'nearpoor' },
    { key: 'facility', label: '사회복지시설', type: 'facility' }
  ];

  var HOUSEHOLD_OPTIONS = [
    { key: 'none', label: '해당 없음', type: 'none' },
    { key: 'large', label: '가구원 5인 이상 (대가족)', type: 'capped' },
    { key: 'children3', label: '자녀 3명 이상 (3자녀 이상)', type: 'capped' },
    { key: 'birth', label: '출산가구 (3년 미만 영아 포함)', type: 'capped' },
    { key: 'lifesupport', label: '생명유지장치 사용 가구', type: 'uncapped' }
  ];

  var WELFARE_TABLE = [
    { target: '장애의 정도가 심한 장애인 · 국가유공자·5·18 1~3급 상이자 · 독립유공자', normal: '월 16,000원 한도', summer: '월 20,000원 한도' },
    { target: '기초생활수급자 (생계·의료급여)', normal: '월 16,000원 한도', summer: '월 20,000원 한도' },
    { target: '기초생활수급자 (주거·교육급여)', normal: '월 10,000원 한도', summer: '월 12,000원 한도' },
    { target: '차상위계층', normal: '월 8,000원 한도', summer: '월 10,000원 한도' },
    { target: '대가족(5인 이상) · 3자녀 이상 · 출산가구', normal: '전기요금의 30% (월 16,000원 한도)', summer: '같음 (한도 상향 없음)' },
    { target: '생명유지장치 사용 가구 (산소발생기·인공호흡기 등)', normal: '전기요금의 30% (한도 없음)', summer: '같음' },
    { target: '사회복지시설', normal: '전기요금의 30% (한도 없음)', summer: '같음' }
  ];

  var APPLIANCE_PRESETS = [
    { key: 'ac-wall', name: '에어컨 (벽걸이 인버터)', watts: 650, hours: 6, days: 30, qty: 1 },
    { key: 'ac-stand', name: '에어컨 (스탠드 인버터)', watts: 1800, hours: 6, days: 30, qty: 1 },
    { key: 'heater', name: '전기히터', watts: 2000, hours: 5, days: 30, qty: 1 },
    { key: 'fan-heater', name: '온풍기', watts: 2000, hours: 5, days: 30, qty: 1 },
    { key: 'dryer', name: '의류건조기', watts: 2000, hours: 1.5, days: 15, qty: 1 },
    { key: 'blanket', name: '전기장판', watts: 200, hours: 8, days: 30, qty: 1 },
    { key: 'induction', name: '인덕션', watts: 1800, hours: 1, days: 30, qty: 1 },
    { key: 'dehumidifier', name: '제습기', watts: 300, hours: 8, days: 30, qty: 1 },
    { key: 'boiler', name: '전기보일러', watts: 3000, hours: 4, days: 30, qty: 1 }
  ];

  function findOption(list, key) {
    for (var i = 0; i < list.length; i++) { if (list[i].key === key) return list[i]; }
    return list[0];
  }

  function toNumber(v, fallback) {
    if (v === null || v === undefined || v === '') return fallback;
    var n = Number(String(v).replace(/,/g, '').trim());
    return isFinite(n) ? n : fallback;
  }

  function normalizeMonth(month) {
    var m = Math.round(toNumber(month, 1));
    if (m < 1) m = 1;
    if (m > 12) m = 12;
    return m;
  }

  function normalizeKwh(kwh) {
    var k = toNumber(kwh, NaN);
    if (!isFinite(k) || k < 0) return NaN;
    if (k > 100000) k = 100000;
    return Math.round(k * 10) / 10;
  }

  function normalizeVoltage(v) { return v === 'high' ? 'high' : 'low'; }

  /** 7~8월은 하계(구간 300/450kWh), 나머지는 기타계절(200/400kWh) */
  function isSummer(month) { var m = normalizeMonth(month); return m === 7 || m === 8; }

  /** 슈퍼유저(1,000kWh 초과 단가)는 하계(7~8월)와 동계(12~2월)에 적용 */
  function isSuperSeason(month) { var m = normalizeMonth(month); return m === 7 || m === 8 || m === 12 || m === 1 || m === 2; }

  /** 복지할인 '여름철' 한도 상향 기간은 6월 1일~8월 31일 (누진 하계 7~8월과 다름) */
  function isWelfareSummer(month) { var m = normalizeMonth(month); return m >= 6 && m <= 8; }

  function seasonOf(month) { return isSummer(month) ? 'summer' : 'other'; }

  function seasonLabel(month) {
    var m = normalizeMonth(month);
    if (m === 7 || m === 8) return '하계(7~8월)';
    if (m === 12 || m === 1 || m === 2) return '동계·기타계절';
    return '기타계절';
  }

  function monthLabel(month) {
    var m = normalizeMonth(month);
    var s = (m === 7 || m === 8) ? '하계 구간 300/450' : '기타계절 구간 200/400';
    var extra = (m === 7 || m === 8 || m === 12 || m === 1 || m === 2) ? ' · 슈퍼유저 적용' : '';
    return m + '월 · ' + s + extra;
  }

  function tierBounds(month) { return isSummer(month) ? [300, 450] : [200, 400]; }

  function tierIndexFor(kwh, month) {
    var b = tierBounds(month);
    if (kwh <= b[0]) return 0;
    if (kwh <= b[1]) return 1;
    return 2;
  }

  function tierName(idx) { return (idx + 1) + '단계'; }

  function floorWon(x) { return Math.floor(x + 1e-7); }

  /** 원 미만 4사5입 (양의 정수 금액 기준) — 부가가치세는 전기요금계의 10% */
  function vatOf(charge) { return Math.floor((charge * 1 + 5) / 10); }

  /** 전력산업기반기금 = 전기요금계 × 2.7%, 10원 미만 절사 */
  function fundOf(charge) { return Math.floor(charge * 27 / 10000) * 10; }

  /** 복지할인 자격별 정액 한도 (여름철 6~8월 상향) */
  function fixedLimit(key, month) {
    var opt = findOption(WELFARE_OPTIONS, key);
    var summer = isWelfareSummer(month);
    if (opt.type === 'protected' || opt.type === 'livelihood') return summer ? 20000 : 16000;
    if (opt.type === 'housing') return summer ? 12000 : 10000;
    if (opt.type === 'nearpoor') return summer ? 10000 : 8000;
    return 0;
  }

  /**
   * 복지할인 계산.
   *  - 원칙: 자격이 여러 개면 감액이 가장 큰 하나만
   *  - 예외: 기초생활수급자·차상위계층 + 대가족/3자녀/출산/생명유지장치 → 정액 감액 후 남은 요금에 30% 추가
   *  - 장애인·유공자·사회복지시설 + 대가족 등 → 둘 중 큰 쪽 하나만
   */
  function welfareDiscount(chargeBefore, month, welfareKey, householdKey) {
    var w = findOption(WELFARE_OPTIONS, welfareKey);
    var h = findOption(HOUSEHOLD_OPTIONS, householdKey);
    var parts = [];
    var base = Math.max(0, chargeBefore);
    var total = 0;

    function fixedPart() {
      if (w.type === 'protected' || w.type === 'livelihood' || w.type === 'housing' || w.type === 'nearpoor') {
        var lim = fixedLimit(w.key, month);
        return Math.min(base, lim);
      }
      return 0;
    }
    function percentOf(amount) { return floorWon(amount * 0.3); }
    function householdPart(amount) {
      if (h.type === 'capped') return Math.min(percentOf(amount), 16000);
      if (h.type === 'uncapped') return percentOf(amount);
      return 0;
    }

    if (w.type === 'none' && h.type === 'none') {
      return { amount: 0, label: '복지할인 없음', parts: [], mode: 'none' };
    }

    if (w.type === 'none') {
      total = householdPart(base);
      parts.push({ label: h.label, amount: total });
      return { amount: total, label: h.label, parts: parts, mode: 'household' };
    }

    if (w.type === 'facility') {
      var fac = percentOf(base);
      var hh = householdPart(base);
      if (hh > fac) {
        parts.push({ label: h.label, amount: hh });
        return { amount: hh, label: h.label, parts: parts, mode: 'max' };
      }
      parts.push({ label: w.label, amount: fac });
      return { amount: fac, label: w.label, parts: parts, mode: 'max' };
    }

    if (h.type === 'none') {
      total = fixedPart();
      parts.push({ label: w.label, amount: total });
      return { amount: total, label: w.label, parts: parts, mode: 'fixed' };
    }

    if (w.type === 'protected') {
      var a = fixedPart();
      var bAmt = householdPart(base);
      if (bAmt > a) {
        parts.push({ label: h.label, amount: bAmt });
        return { amount: bAmt, label: h.label, parts: parts, mode: 'max' };
      }
      parts.push({ label: w.label, amount: a });
      return { amount: a, label: w.label, parts: parts, mode: 'max' };
    }

    // 기초생활(주거·교육)·차상위 + 가구 할인 → 정액 먼저, 남은 요금에 30% 추가
    var first = fixedPart();
    var remain = Math.max(0, base - first);
    var second = Math.min(percentOf(remain), h.type === 'capped' ? 16000 : Infinity);
    if (first > 0) parts.push({ label: w.label, amount: first });
    if (second > 0) parts.push({ label: h.label + ' 30% (남은 요금 기준)', amount: second });
    total = Math.min(base, first + second);
    return { amount: total, label: w.label + ' + ' + h.label, parts: parts, mode: 'stack' };
  }

  /** 핵심 계산 (비교·시뮬레이션에서 재귀 호출) */
  function computeCore(input) {
    input = input || {};
    var kwh = normalizeKwh(input.kwh);
    var month = normalizeMonth(input.month);
    var voltage = normalizeVoltage(input.voltage);
    var welfareKey = input.welfare || 'none';
    var householdKey = input.household || 'none';
    var rate = RATES[voltage];
    var bounds = tierBounds(month);
    var valid = isFinite(kwh);

    if (!valid) {
      return { valid: false, reason: '사용량(kWh)을 0 이상의 숫자로 넣어 주세요.' };
    }

    var superSeason = isSuperSeason(month);
    var t1 = Math.min(kwh, bounds[0]);
    var t2 = Math.min(Math.max(kwh - bounds[0], 0), bounds[1] - bounds[0]);
    var overB2 = Math.max(kwh - bounds[1], 0);
    var superKwh = 0;
    var t3 = overB2;
    if (superSeason && kwh > CONSTANTS.superThreshold) {
      t3 = Math.max(CONSTANTS.superThreshold - bounds[1], 0);
      superKwh = kwh - CONSTANTS.superThreshold;
    }

    var tierIndex = tierIndexFor(kwh, month);
    var base = rate.tiers[tierIndex].base;
    var energy1 = floorWon(t1 * rate.tiers[0].rate);
    var energy2 = floorWon(t2 * rate.tiers[1].rate);
    var energy3 = floorWon(t3 * rate.tiers[2].rate);
    var superCharge = floorWon(superKwh * rate.superRate);
    var energy = energy1 + energy2 + energy3 + superCharge;
    var climate = floorWon(kwh * CONSTANTS.climateRate);
    var fuel = floorWon(kwh * CONSTANTS.fuelRate);
    var subtotal = base + energy + climate + fuel;

    var hasDiscount = welfareKey !== 'none' || householdKey !== 'none';
    var extraReduction = 0;
    if (hasDiscount && kwh <= CONSTANTS.extraReduceKwh) {
      extraReduction = Math.min(subtotal, voltage === 'high' ? CONSTANTS.extraReduceHigh : CONSTANTS.extraReduceLow);
    }
    var afterExtra = subtotal - extraReduction;

    var welfare = welfareDiscount(afterExtra, month, welfareKey, householdKey);
    var charge = afterExtra - welfare.amount;
    if (charge < 0) charge = 0;
    if (voltage === 'low' && charge < CONSTANTS.minChargeLow) charge = CONSTANTS.minChargeLow;

    var vat = vatOf(charge);
    var fund = fundOf(charge);
    var totalRaw = charge + vat + fund;
    var total = Math.floor(totalRaw / 10) * 10;

    var tiers = [];
    if (t1 > 0) tiers.push({ tier: 1, kwh: t1, rate: rate.tiers[0].rate, amount: energy1 });
    if (t2 > 0) tiers.push({ tier: 2, kwh: t2, rate: rate.tiers[1].rate, amount: energy2 });
    if (t3 > 0) tiers.push({ tier: 3, kwh: t3, rate: rate.tiers[2].rate, amount: energy3 });
    if (superKwh > 0) tiers.push({ tier: 4, kwh: superKwh, rate: rate.superRate, amount: superCharge });

    return {
      valid: true,
      kwh: kwh, month: month, voltage: voltage, voltageName: rate.name,
      season: seasonOf(month), seasonLabel: seasonLabel(month), monthLabel: monthLabel(month),
      isSummer: isSummer(month), isSuperSeason: superSeason,
      bounds: bounds, tierIndex: tierIndex, tierName: tierName(tierIndex),
      base: base, rate1: rate.tiers[0].rate, rate2: rate.tiers[1].rate, rate3: rate.tiers[2].rate,
      superRate: rate.superRate,
      t1: t1, t2: t2, t3: t3, superKwh: superKwh,
      energy1: energy1, energy2: energy2, energy3: energy3, superCharge: superCharge,
      energy: energy, climate: climate, fuel: fuel, subtotal: subtotal,
      hasDiscount: hasDiscount,
      welfareKey: welfareKey, householdKey: householdKey,
      extraReduction: extraReduction,
      extraReductionLimit: voltage === 'high' ? CONSTANTS.extraReduceHigh : CONSTANTS.extraReduceLow,
      afterExtra: afterExtra,
      welfareAmount: welfare.amount, welfareLabel: welfare.label, welfareParts: welfare.parts, welfareMode: welfare.mode,
      charge: charge, vat: vat, fund: fund, totalRaw: totalRaw, total: total,
      perKwh: kwh > 0 ? Math.round(total / kwh * 10) / 10 : 0,
      tiers: tiers
    };
  }

  /** 다음 누진 구간 안내 */
  function nextTierInfo(core) {
    if (!core || !core.valid) return null;
    var kwh = core.kwh;
    var b = core.bounds;
    var targets = [
      { boundary: b[0], nextTier: 1, label: '2단계' },
      { boundary: b[1], nextTier: 2, label: '3단계' }
    ];
    if (core.isSuperSeason) targets.push({ boundary: CONSTANTS.superThreshold, nextTier: 3, label: '슈퍼유저 구간' });
    for (var i = 0; i < targets.length; i++) {
      if (kwh <= targets[i].boundary) {
        var t = targets[i];
        var atBoundary = computeCore({ kwh: t.boundary, month: core.month, voltage: core.voltage, welfare: core.welfareKey, household: core.householdKey });
        var over = computeCore({ kwh: t.boundary + 1, month: core.month, voltage: core.voltage, welfare: core.welfareKey, household: core.householdKey });
        return {
          exists: true,
          boundary: t.boundary,
          remaining: Math.round((t.boundary - kwh) * 10) / 10,
          nextTier: t.nextTier,
          nextLabel: t.label,
          jumpCost: over.total - atBoundary.total,
          boundaryBill: atBoundary.total,
          overBill: over.total,
          nextBase: RATES[core.voltage].tiers[Math.min(t.nextTier, 2)].base
        };
      }
    }
    return { exists: false, label: '최고 구간', remaining: 0 };
  }

  /** 저압 vs 고압 비교 */
  function compareVoltage(input) {
    input = input || {};
    var low = computeCore({ kwh: input.kwh, month: input.month, voltage: 'low', welfare: input.welfare, household: input.household });
    var high = computeCore({ kwh: input.kwh, month: input.month, voltage: 'high', welfare: input.welfare, household: input.household });
    if (!low.valid) return { valid: false, reason: low.reason };
    return {
      valid: true,
      low: low.total, high: high.total,
      saving: low.total - high.total,
      savingPct: low.total > 0 ? Math.round((low.total - high.total) / low.total * 1000) / 10 : 0
    };
  }

  /** 월 전기요금 계산 (공개 API) */
  function calcBill(input) {
    var core = computeCore(input);
    if (!core.valid) return core;
    var step = computeCore({ kwh: core.kwh + 1, month: core.month, voltage: core.voltage, welfare: input.welfare, household: input.household });
    core.stepCost = step.total - core.total;
    core.nextTier = nextTierInfo(core);
    core.compare = compareVoltage(input);
    return core;
  }

  /** 가전 1대의 월 사용량(kWh) */
  function applianceKwh(a) {
    a = a || {};
    var w = toNumber(a.watts, 0);
    var h = toNumber(a.hours, 0);
    var d = toNumber(a.days, 0);
    var q = toNumber(a.qty, 1);
    if (!isFinite(w) || w < 0) w = 0;
    if (!isFinite(h) || h < 0) h = 0;
    if (!isFinite(d) || d < 0) d = 0;
    if (!isFinite(q) || q < 1) q = 1;
    if (q > 20) q = 20;
    return Math.round(w * h * d * q / 1000 * 100) / 100;
  }

  /**
   * 사용량·냉난방비 시뮬레이터.
   * 현재 월 사용량에 가전 사용량을 얹었을 때 실제 늘어나는 청구액과 누진 구간 점프를 계산한다.
   */
  function simulate(input) {
    input = input || {};
    var kwh = normalizeKwh(input.baseKwh);
    if (!isFinite(kwh)) return { valid: false, reason: '현재 월 사용량(kWh)을 0 이상의 숫자로 넣어 주세요.' };
    var month = normalizeMonth(input.month);
    var voltage = normalizeVoltage(input.voltage);
    var welfare = input.welfare || 'none';
    var household = input.household || 'none';
    var list = Object.prototype.toString.call(input.appliances) === '[object Array]' ? input.appliances : [];

    var before = computeCore({ kwh: kwh, month: month, voltage: voltage, welfare: welfare, household: household });
    var rows = [];
    var addedKwh = 0;
    for (var i = 0; i < list.length; i++) {
      var a = list[i] || {};
      var aKwh = applianceKwh(a);
      addedKwh += aKwh;
      var alone = computeCore({ kwh: kwh + aKwh, month: month, voltage: voltage, welfare: welfare, household: household });
      rows.push({
        name: String(a.name || '가전').slice(0, 40),
        watts: toNumber(a.watts, 0), hours: toNumber(a.hours, 0), days: toNumber(a.days, 0), qty: toNumber(a.qty, 1),
        kwh: aKwh, delta: alone.total - before.total, aloneTotal: alone.total
      });
    }
    addedKwh = Math.round(addedKwh * 100) / 100;
    var afterKwh = Math.round((kwh + addedKwh) * 10) / 10;
    var after = computeCore({ kwh: afterKwh, month: month, voltage: voltage, welfare: welfare, household: household });
    var lowAfter = computeCore({ kwh: afterKwh, month: month, voltage: 'low', welfare: welfare, household: household });
    var highAfter = computeCore({ kwh: afterKwh, month: month, voltage: 'high', welfare: welfare, household: household });

    return {
      valid: true,
      baseKwh: kwh, addedKwh: addedKwh, afterKwh: afterKwh,
      month: month, monthLabel: monthLabel(month),
      voltage: voltage, voltageName: RATES[voltage].name,
      before: before, after: after,
      deltaTotal: after.total - before.total,
      deltaCharge: after.charge - before.charge,
      deltaKwh: addedKwh,
      tierBefore: before.tierName, tierAfter: after.tierName,
      tierJumped: after.tierIndex > before.tierIndex,
      superJumped: after.superKwh > before.superKwh && before.superKwh === 0,
      perKwhAdded: addedKwh > 0 ? Math.round((after.total - before.total) / addedKwh * 10) / 10 : 0,
      rows: rows,
      compare: {
        low: lowAfter.total, high: highAfter.total,
        saving: lowAfter.total - highAfter.total,
        savingPct: lowAfter.total > 0 ? Math.round((lowAfter.total - highAfter.total) / lowAfter.total * 1000) / 10 : 0
      }
    };
  }

  /** 누진 구간 표 (탭 3) */
  function rateRows(voltage) {
    var rate = RATES[normalizeVoltage(voltage)];
    return [
      { tier: '1단계', other: '200kWh 이하', summer: '300kWh 이하', base: rate.tiers[0].base, rate: rate.tiers[0].rate },
      { tier: '2단계', other: '201~400kWh', summer: '301~450kWh', base: rate.tiers[1].base, rate: rate.tiers[1].rate },
      { tier: '3단계', other: '400kWh 초과', summer: '450kWh 초과', base: rate.tiers[2].base, rate: rate.tiers[2].rate }
    ];
  }

  /** 숫자에 천 단위 쉼표 */
  function formatNumber(n) {
    var x = Number(n);
    if (!isFinite(x)) return '–';
    var neg = x < 0;
    var s = String(Math.round(Math.abs(x) * 10) / 10);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + parts.join('.');
  }

  function formatWon(n) { return formatNumber(n) + '원'; }

  return {
    RATES: RATES,
    CONSTANTS: CONSTANTS,
    WELFARE_OPTIONS: WELFARE_OPTIONS,
    HOUSEHOLD_OPTIONS: HOUSEHOLD_OPTIONS,
    WELFARE_TABLE: WELFARE_TABLE,
    APPLIANCE_PRESETS: APPLIANCE_PRESETS,
    isSummer: isSummer,
    isSuperSeason: isSuperSeason,
    isWelfareSummer: isWelfareSummer,
    seasonOf: seasonOf,
    seasonLabel: seasonLabel,
    monthLabel: monthLabel,
    tierBounds: tierBounds,
    tierIndexFor: tierIndexFor,
    fixedLimit: fixedLimit,
    welfareDiscount: welfareDiscount,
    computeCore: computeCore,
    nextTierInfo: nextTierInfo,
    compareVoltage: compareVoltage,
    calcBill: calcBill,
    applianceKwh: applianceKwh,
    simulate: simulate,
    rateRows: rateRows,
    formatNumber: formatNumber,
    formatWon: formatWon
  };
});
