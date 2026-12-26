/*!
 * 전기차 충전요금 비교 · 유류비 절약 계산기 — 순수 계산 엔진 (DOM 없음, Node/quickjs 테스트 가능)
 *
 * 기준 (2026-12-26 확인):
 *  - 기후에너지환경부(구 환경부) 공공충전요금 5단계 (2026. 8. 1. 시행, 정책브리핑·무공해차 통합누리집)
 *      완속(30kW 미만) 295.0 · 중속(30~50kW 미만) 307.2 · 급속(50~100kW 미만) 325.6
 *      급속(100~200kW 미만) 348.4 · 초급속(200kW 이상) 393.1 원/kWh (회원·비회원 동일)
 *  - GS차지비 공식 요금표 (2026. 8. 1. 기준): 회원 295/307/325/345/345, 비회원 470(전 출력)
 *  - 에버온 (2026. 5. 27.~): 회원 베이직 296(전 출력), 비회원 380
 *  - SK일렉링크 (2026. 5. 21. 기준): 회원 완속 295·급속 391, 비회원 590
 *  - 한국석유공사 오피넷 전국 평균 판매가격 (2026. 12. 25.): 보통휘발유 1,806.79원/L · 자동차용 경유 1,799.13원/L
 *  - 집 충전 전기요금: 한국전력 주택용 전력(저압 120.0/214.6/307.3원, 고압 105.0/174.0/242.3원/kWh)
 *    + 기후환경요금 9.0 + 연료비조정 5.0 → 부가가치세 10% · 전력산업기반기금 2.7% 반영 한계 단가
 *  - 전기차 자동차세: 비영업용 승용 연 100,000원 + 지방교육세 30% = 130,000원 (지방세법 제127조①3)
 *  - 내연기관 자동차세: 배기량 1,000cc 이하 80원 · 1,600cc 이하 140원 · 초과 200원/cc + 지방교육세 30%,
 *    차령 3년 이상 매년 5% 경감(12년 이상 50%) (지방세법 제127조①1·②)
 *  - 전기차 취득세 감면: 2026. 12. 31.까지 최대 140만원 (지방세특례제한법 제66조④)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.EvChargeCalc = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var CHARGER_TIERS = [
    { key: 'slow', name: '완속', range: '30kW 미만', kw: 7 },
    { key: 'mid', name: '중속', range: '30~49kW', kw: 30 },
    { key: 'fast50', name: '급속', range: '50~99kW', kw: 50 },
    { key: 'fast100', name: '급속', range: '100~199kW', kw: 100 },
    { key: 'ultra', name: '초급속', range: '200kW 이상', kw: 200 }
  ];

  var SHARE_KEYS = ['home', 'slow', 'fast50', 'fast100', 'ultra'];

  var SHARE_LABELS = {
    home: '집·직장 완속',
    slow: '공용 완속 (30kW 미만)',
    fast50: '공용 급속 (50~99kW)',
    fast100: '공용 급속 (100~199kW)',
    ultra: '초급속 (200kW 이상)'
  };

  var PUBLIC_RATES = [295.0, 307.2, 325.6, 348.4, 393.1];

  var OPERATORS = [
    { key: 'public', name: '기후에너지환경부 공공', note: '2026.8.1~ · 회원·비회원 동일 (공식)', rates: PUBLIC_RATES },
    { key: 'gs_member', name: 'GS차지비 회원', note: '2026.8.1 기준 (공식)', rates: [295, 307, 325, 345, 345] },
    { key: 'gs_guest', name: 'GS차지비 비회원', note: '2026.8.1 기준 · 전 출력 470원 (공식)', rates: [470, 470, 470, 470, 470] },
    { key: 'everon_member', name: '에버온 회원(베이직)', note: '2026.5.27~ · 전 출력 · 참고 프리셋', rates: [296, 296, 296, 296, 296] },
    { key: 'everon_guest', name: '에버온 비회원', note: '2026.5.27~ · 전 출력 · 참고 프리셋', rates: [380, 380, 380, 380, 380] },
    { key: 'sk_member', name: 'SK일렉링크 회원', note: '2026.5.21 기준 · 참고 프리셋', rates: [295, 295, 391, 391, 391] },
    { key: 'sk_guest', name: 'SK일렉링크 비회원', note: '2026.5.21 기준 · 참고 프리셋', rates: [590, 590, 590, 590, 590] }
  ];

  var HOME_TIERS = [
    { key: 'low1', label: '주택용 저압 1단계', voltage: 'low', tier: 1 },
    { key: 'low2', label: '주택용 저압 2단계', voltage: 'low', tier: 2 },
    { key: 'low3', label: '주택용 저압 3단계', voltage: 'low', tier: 3 },
    { key: 'high1', label: '주택용 고압 1단계', voltage: 'high', tier: 1 },
    { key: 'high2', label: '주택용 고압 2단계', voltage: 'high', tier: 2 },
    { key: 'high3', label: '주택용 고압 3단계', voltage: 'high', tier: 3 }
  ];

  var FUEL_TYPES = [
    { key: 'gasoline', name: '휘발유', price: 1806.79, efficiency: 13 },
    { key: 'diesel', name: '경유', price: 1799.13, efficiency: 15 },
    { key: 'hybrid', name: '하이브리드 (휘발유)', price: 1806.79, efficiency: 20 },
    { key: 'lpg', name: 'LPG', price: 1050, efficiency: 10 }
  ];

  var CONSTANTS = {
    // 한국석유공사 오피넷 전국 평균 판매가격 (부가세 포함, 2026-12-25)
    gasoline: 1806.79,
    diesel: 1799.13,
    premiumGasoline: 2228.88,
    weeklyGasoline: 1810.8,
    weeklyDiesel: 1803.0,
    fuelCheckedOn: '2026-12-25',
    // 한국전력 주택용 전력 (2026-12-25 확인, 2023.5.16/11.9 적용)
    kepcoClimate: 9.0,
    kepcoFuel: 5.0,
    kepcoVat: 0.10,
    kepcoFund: 0.027,
    kepcoEnergy: { low: [120.0, 214.6, 307.3], high: [105.0, 174.0, 242.3] },
    kepcoBase: { low: [910, 1600, 7300], high: [730, 1260, 6060] },
    // 자동차세
    evTaxBase: 100000,
    evTaxEduRate: 0.3,
    evTaxTotal: 130000,
    iceRates: { lte1000: 80, lte1600: 140, over1600: 200 },
    eduTaxRate: 0.3,
    evAcqTaxCut: 1400000,
    // 전기요금 기준 (2026-12-26 확인)
    publicRatesSince: '2026-08-01',
    checkedOn: '2026-12-26'
  };

  function findKey(list, key) {
    for (var i = 0; i < list.length; i++) { if (list[i].key === key) return list[i]; }
    return null;
  }

  function findOperator(key) { return findKey(OPERATORS, key) || OPERATORS[0]; }
  function findFuel(key) { return findKey(FUEL_TYPES, key) || FUEL_TYPES[0]; }
  function findHomeTier(key) { return findKey(HOME_TIERS, key) || HOME_TIERS[0]; }

  function toNumber(v, fallback) {
    if (v === null || v === undefined || v === '') return fallback;
    var n = Number(String(v).replace(/,/g, '').trim());
    return isFinite(n) ? n : fallback;
  }

  function round1(n) { return Math.round(n * 10) / 10; }
  function round2(n) { return Math.round(n * 100) / 100; }

  /** 한국전력 주택용 전력 한계 단가(원/kWh) — 전력량요금 + 기후환경 + 연료비조정 + 부가세 10% + 기금 2.7% */
  function homeUnitRate(voltage, tier) {
    var v = voltage === 'high' ? 'high' : 'low';
    var t = Math.min(3, Math.max(1, Math.round(toNumber(tier, 1))));
    var energy = CONSTANTS.kepcoEnergy[v][t - 1];
    var fee = energy + CONSTANTS.kepcoClimate + CONSTANTS.kepcoFuel;
    return round1(fee * (1 + CONSTANTS.kepcoVat + CONSTANTS.kepcoFund));
  }

  function homeTierRate(key) {
    var item = findHomeTier(key);
    return homeUnitRate(item.voltage, item.tier);
  }

  /** 충전 비율(%)을 합계 1로 정규화. 합계가 0이면 집 완속 100%로 본다. */
  function normalizeShares(shares) {
    var total = 0;
    var raw = {};
    for (var i = 0; i < SHARE_KEYS.length; i++) {
      var k = SHARE_KEYS[i];
      var v = toNumber(shares && shares[k], 0);
      if (!isFinite(v) || v < 0) v = 0;
      raw[k] = v;
      total += v;
    }
    if (total <= 0) {
      raw = { home: 100, slow: 0, fast50: 0, fast100: 0, ultra: 0 };
      total = 100;
    }
    var norm = {};
    for (var j = 0; j < SHARE_KEYS.length; j++) {
      var key = SHARE_KEYS[j];
      norm[key] = raw[key] / total;
    }
    return { shares: norm, raw: raw, total: total, normalized: Math.abs(total - 100) > 0.0001 };
  }

  /** 충전 비율 가중 평균 단가 (원/kWh) */
  function averageRate(shares, rates) {
    var n = normalizeShares(shares);
    var sum = 0;
    for (var i = 0; i < SHARE_KEYS.length; i++) {
      var k = SHARE_KEYS[i];
      var r = toNumber(rates && rates[k], 0);
      if (!isFinite(r) || r < 0) r = 0;
      sum += n.shares[k] * r;
    }
    return sum;
  }

  /**
   * 탭 1 — 충전요금 · 유류비 비교
   * input: { monthlyKm, efficiency(km/kWh), shares{home,slow,fast50,fast100,ultra},
   *          rates{home,slow,fast50,fast100,ultra}, fuelEfficiency(km/L), fuelPrice(원/L) }
   */
  function calcCompare(input) {
    input = input || {};
    var monthlyKm = toNumber(input.monthlyKm, NaN);
    var efficiency = toNumber(input.efficiency, NaN);
    var fuelEfficiency = toNumber(input.fuelEfficiency, NaN);
    var fuelPrice = toNumber(input.fuelPrice, NaN);

    if (!isFinite(monthlyKm) || monthlyKm < 0) return { ok: false, error: '월 주행거리를 0 이상의 숫자로 입력하세요.' };
    if (!isFinite(efficiency) || efficiency <= 0) return { ok: false, error: '전기차 전비(km/kWh)를 0보다 크게 입력하세요.' };
    if (!isFinite(fuelEfficiency) || fuelEfficiency <= 0) return { ok: false, error: '비교 차량의 연비(km/L)를 0보다 크게 입력하세요.' };
    if (!isFinite(fuelPrice) || fuelPrice < 0) return { ok: false, error: '유가(원/L)를 0 이상으로 입력하세요.' };

    var norm = normalizeShares(input.shares);
    var rates = {};
    var rows = [];
    var avgRate = 0;
    for (var i = 0; i < SHARE_KEYS.length; i++) {
      var k = SHARE_KEYS[i];
      var r = toNumber(input.rates && input.rates[k], NaN);
      if (!isFinite(r) || r < 0) r = 0;
      rates[k] = r;
      var share = norm.shares[k];
      var monthlyKwh = monthlyKm / efficiency * share;
      avgRate += share * r;
      rows.push({
        key: k,
        label: SHARE_LABELS[k],
        sharePct: round1(share * 100),
        rate: r,
        monthlyKwh: round1(monthlyKwh),
        monthlyCost: Math.round(monthlyKwh * r)
      });
    }

    var evKwh = monthlyKm / efficiency;
    var evMonthly = evKwh * avgRate;
    var iceLitres = monthlyKm / fuelEfficiency;
    var iceMonthly = iceLitres * fuelPrice;

    var monthlySave = iceMonthly - evMonthly;
    var evPerKm = avgRate / efficiency;
    var icePerKm = fuelPrice / fuelEfficiency;

    var years = [];
    var marks = [1, 3, 5, 7, 10];
    for (var y = 0; y < marks.length; y++) {
      var n = marks[y];
      years.push({
        year: n,
        ev: Math.round(evMonthly * 12 * n),
        ice: Math.round(iceMonthly * 12 * n),
        save: Math.round(monthlySave * 12 * n)
      });
    }

    return {
      ok: true,
      monthlyKm: monthlyKm,
      efficiency: efficiency,
      fuelEfficiency: fuelEfficiency,
      fuelPrice: fuelPrice,
      evKwh: round1(evKwh),
      avgRate: round1(avgRate),
      evMonthly: Math.round(evMonthly),
      evAnnual: Math.round(evMonthly * 12),
      evPerKm: round2(evPerKm),
      evPer100: Math.round(evPerKm * 100),
      iceLitres: round1(iceLitres),
      iceMonthly: Math.round(iceMonthly),
      iceAnnual: Math.round(iceMonthly * 12),
      icePerKm: round2(icePerKm),
      icePer100: Math.round(icePerKm * 100),
      monthlySave: Math.round(monthlySave),
      annualSave: Math.round(monthlySave * 12),
      fiveYearSave: Math.round(monthlySave * 60),
      savePct: iceMonthly > 0 ? round1(monthlySave / iceMonthly * 100) : 0,
      rows: rows,
      years: years,
      shareTotal: round1(norm.total),
      normalized: norm.normalized
    };
  }

  /**
   * 탭 2 — 충전 속도별 1회 충전 비용·시간
   * input: { batteryKwh, startSoc, endSoc, rates[5] 또는 rates{slow,mid,fast50,fast100,ultra}, efficiency }
   */
  function calcCharging(input) {
    input = input || {};
    var batteryKwh = toNumber(input.batteryKwh, NaN);
    var startSoc = toNumber(input.startSoc, NaN);
    var endSoc = toNumber(input.endSoc, NaN);
    var efficiency = toNumber(input.efficiency, 0);

    if (!isFinite(batteryKwh) || batteryKwh <= 0) return { ok: false, error: '배터리 용량(kWh)을 0보다 크게 입력하세요.' };
    if (!isFinite(startSoc) || !isFinite(endSoc) || startSoc < 0 || endSoc > 100 || startSoc >= endSoc) {
      return { ok: false, error: '충전 구간은 시작 SOC < 종료 SOC, 0~100% 사이로 입력하세요.' };
    }

    var chargedKwh = batteryKwh * (endSoc - startSoc) / 100;
    var rows = [];
    var missing = [];
    for (var i = 0; i < CHARGER_TIERS.length; i++) {
      var t = CHARGER_TIERS[i];
      var r;
      if (Object.prototype.toString.call(input.rates) === '[object Array]') r = toNumber(input.rates[i], NaN);
      else r = toNumber(input.rates && input.rates[t.key], NaN);
      if (!isFinite(r) || r < 0) { missing.push(t.key); r = 0; }
      var minutes = chargedKwh / t.kw * 60;
      rows.push({
        key: t.key,
        name: t.name,
        range: t.range,
        kw: t.kw,
        rate: r,
        minutes: Math.round(minutes),
        cost: Math.round(chargedKwh * r)
      });
    }
    if (missing.length === CHARGER_TIERS.length) return { ok: false, error: '충전 단가를 입력하세요.' };

    var costs = rows.map(function (x) { return x.cost; });
    var cheapest = rows[0];
    var expensive = rows[0];
    for (var j = 1; j < rows.length; j++) {
      if (rows[j].cost < cheapest.cost && rows[j].rate > 0) cheapest = rows[j];
      if (rows[j].cost > expensive.cost) expensive = rows[j];
    }

    return {
      ok: true,
      batteryKwh: batteryKwh,
      startSoc: startSoc,
      endSoc: endSoc,
      socSpan: endSoc - startSoc,
      chargedKwh: round1(chargedKwh),
      usableKm: efficiency > 0 ? Math.round(chargedKwh * efficiency) : null,
      rows: rows,
      cheapestKey: cheapest.key,
      cheapestCost: cheapest.cost,
      expensiveCost: expensive.cost,
      diff: expensive.cost - cheapest.cost
    };
  }

  /** 내연기관 자동차세 (연, 원) — 차령 yearIndex(1=신차 첫 해) */
  function iceVehicleTax(cc, yearIndex) {
    var c = Math.max(0, Math.floor(toNumber(cc, 0)));
    var perCc = c <= 1000 ? CONSTANTS.iceRates.lte1000
      : (c <= 1600 ? CONSTANTS.iceRates.lte1600 : CONSTANTS.iceRates.over1600);
    var base = perCc * c;
    var y = Math.max(1, Math.round(toNumber(yearIndex, 1)));
    var factor = y <= 2 ? 1 : Math.max(0.5, 1 - 0.05 * (Math.min(y, 12) - 2));
    var tax = Math.round(base * factor);
    var edu = Math.round(tax * CONSTANTS.eduTaxRate / 10) * 10;
    return tax + edu;
  }

  /** 전기차 자동차세 (연, 원) — 비영업용 승용 100,000원 + 지방교육세 30% */
  function evVehicleTax() { return CONSTANTS.evTaxTotal; }

  /**
   * 탭 3 — 구매 차액 회수(손익분기) 시뮬레이터
   * input: { evPrice(만원), subsidy(만원), icePrice(만원), oneTimeBenefit(만원),
   *          annualKm, engineCc, evPerKm(원/km), icePerKm(원/km) }
   */
  function calcBreakeven(input) {
    input = input || {};
    var evPrice = toNumber(input.evPrice, NaN);
    var subsidy = toNumber(input.subsidy, NaN);
    var icePrice = toNumber(input.icePrice, NaN);
    var oneTimeBenefit = toNumber(input.oneTimeBenefit, 0);
    var annualKm = toNumber(input.annualKm, NaN);
    var engineCc = toNumber(input.engineCc, NaN);
    var evPerKm = toNumber(input.evPerKm, NaN);
    var icePerKm = toNumber(input.icePerKm, NaN);

    if (!isFinite(evPrice) || evPrice < 0) return { ok: false, error: '전기차 차량가를 0 이상으로 입력하세요.' };
    if (!isFinite(subsidy) || subsidy < 0) return { ok: false, error: '구매 보조금을 0 이상으로 입력하세요.' };
    if (!isFinite(icePrice) || icePrice < 0) return { ok: false, error: '내연기관 차량가를 0 이상으로 입력하세요.' };
    if (!isFinite(oneTimeBenefit)) oneTimeBenefit = 0;
    if (!isFinite(annualKm) || annualKm < 0) return { ok: false, error: '연 주행거리를 0 이상으로 입력하세요.' };
    if (!isFinite(engineCc) || engineCc <= 0) return { ok: false, error: '배기량(cc)을 0보다 크게 입력하세요.' };
    if (!isFinite(evPerKm) || !isFinite(icePerKm)) return { ok: false, error: '탭 1의 충전·유류 단가를 먼저 올바르게 입력하세요.' };

    var evNetPrice = evPrice - subsidy;                     // 만원
    var rawGap = evNetPrice - icePrice - oneTimeBenefit;     // 만원 (음수면 전기차가 더 저렴)
    var priceGapWon = Math.max(0, Math.round(rawGap * 10000));
    var fuelSave = Math.round(annualKm * (icePerKm - evPerKm));  // 원/년

    var yearly = [];
    var cumulative = 0;
    var breakEvenYears = null;
    var foundAt = -1;
    for (var y = 1; y <= 15; y++) {
      var iceTax = iceVehicleTax(engineCc, y);
      var evTax = evVehicleTax();
      var taxSave = iceTax - evTax;
      var annualSave = fuelSave + taxSave;
      var before = cumulative;
      cumulative += annualSave;
      var net = cumulative - priceGapWon;
      yearly.push({
        year: y,
        iceTax: iceTax,
        evTax: evTax,
        taxSave: taxSave,
        fuelSave: fuelSave,
        annualSave: annualSave,
        cumulative: cumulative,
        net: net
      });
      if (foundAt === -1 && priceGapWon > 0 && net >= 0) {
        foundAt = y;
        var prevRemain = priceGapWon - before;
        breakEvenYears = (y - 1) + (annualSave > 0 ? prevRemain / annualSave : 0);
      }
    }

    var immediate = priceGapWon <= 0;
    var never = !immediate && breakEvenYears === null;
    if (immediate) breakEvenYears = 0;

    var iceTaxFirst = iceVehicleTax(engineCc, 1);
    var evTax = evVehicleTax();

    return {
      ok: true,
      evPrice: evPrice,
      subsidy: subsidy,
      icePrice: icePrice,
      oneTimeBenefit: oneTimeBenefit,
      evNetPrice: round1(evNetPrice),
      rawGapMan: round1(rawGap),
      priceGap: priceGapWon,
      annualKm: annualKm,
      engineCc: engineCc,
      evPerKm: evPerKm,
      icePerKm: icePerKm,
      fuelSave: fuelSave,
      fuelSaveMan: round1(fuelSave / 10000),
      iceTaxFirst: iceTaxFirst,
      evTax: evTax,
      taxSaveFirst: iceTaxFirst - evTax,
      annualSaveFirst: fuelSave + iceTaxFirst - evTax,
      breakEvenYears: breakEvenYears,
      breakEvenMonths: breakEvenYears === null ? null : round1(breakEvenYears * 12),
      breakEvenKm: breakEvenYears === null ? null : Math.round(breakEvenYears * annualKm),
      immediate: immediate,
      never: never,
      yearly: yearly,
      tenYearNet: yearly[9].net
    };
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

  function formatInt(n) {
    var x = Number(n);
    if (!isFinite(x)) return '–';
    var neg = x < 0;
    var s = String(Math.round(Math.abs(x)));
    s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s;
  }

  function formatTwo(n) {
    var x = Number(n);
    if (!isFinite(x)) return '–';
    var r = Math.round(x * 100) / 100;
    var s2 = r.toFixed(2).replace(/\.?0+$/, '');
    var parts = s2.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  function formatWon(n) { return formatInt(n) + '원'; }

  function formatManwon(n) {
    var v = Number(n);
    if (!isFinite(v)) return '–';
    return formatNumber(v) + '만원';
  }

  return {
    CHARGER_TIERS: CHARGER_TIERS,
    SHARE_KEYS: SHARE_KEYS,
    SHARE_LABELS: SHARE_LABELS,
    PUBLIC_RATES: PUBLIC_RATES,
    OPERATORS: OPERATORS,
    HOME_TIERS: HOME_TIERS,
    FUEL_TYPES: FUEL_TYPES,
    CONSTANTS: CONSTANTS,
    findOperator: findOperator,
    findFuel: findFuel,
    findHomeTier: findHomeTier,
    homeUnitRate: homeUnitRate,
    homeTierRate: homeTierRate,
    normalizeShares: normalizeShares,
    averageRate: averageRate,
    calcCompare: calcCompare,
    calcCharging: calcCharging,
    iceVehicleTax: iceVehicleTax,
    evVehicleTax: evVehicleTax,
    calcBreakeven: calcBreakeven,
    formatNumber: formatNumber,
    formatInt: formatInt,
    formatTwo: formatTwo,
    formatWon: formatWon,
    formatManwon: formatManwon
  };
});
