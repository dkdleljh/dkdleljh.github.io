/*!
 * 결혼 준비 예산 · 축의금·식대 손익 계산기 — 순수 계산 엔진
 * 화면(DOM)과 분리되어 브라우저·앱인토스·Node/quickjs 테스트에서 그대로 씁니다.
 *
 * 참고 안내
 *  - 이 계산기는 정부·공공기관·업체를 대표하지 않는 비공식 참고용 계산기입니다.
 *  - 항목별 예산 금액(실속형·표준형·프리미엄)은 화면에서 바로 수정할 수 있는
 *    '예시 기본값'이며, 실제 비용은 지역·시즌·업체·하객 규모에 따라 크게 달라집니다.
 *  - 예식장 식대는 보증인원(최소 보장 인원)을 기준으로 부과되는 경우가 많아
 *    실제 하객이 보증인원보다 적어도 보증인원만큼 식대가 청구되는 것으로 계산합니다
 *    (필요하면 '실제 하객 기준'으로 바꿀 수 있습니다).
 */
(function (root) {
  'use strict';

  /* ----------------------------------------------------------- 예산 항목 6개 */

  var CATEGORIES = [
    { id: 'venue', name: '예식장', short: '예식장', hint: '홀 사용료·대관·진행·음향 (식대는 ② 하객·식대 탭에서 계산)' },
    { id: 'sdme', name: '스드메', short: '스드메', hint: '스튜디오·드레스·메이크업 (헤어·본식 스냅 포함)' },
    { id: 'honeymoon', name: '신혼여행', short: '신혼여행', hint: '항공권·숙박·현지 경비' },
    { id: 'jewelry', name: '예물·예단', short: '예물·예단', hint: '예물(반지·시계 등)·예단·이바지' },
    { id: 'home', name: '혼수·가전', short: '혼수·가전', hint: '가전·가구·생활용품·신혼집 준비' },
    { id: 'reserve', name: '기타·예비비', short: '예비비·기타', hint: '청첩장·답례품·본식 스냅·돌발 지출 예비비' }
  ];

  /* 예시 기본값(직접 수정 가능) — 공식 통계가 아닌 참고용 예시 금액입니다. */
  var PRESETS = {
    value: {
      id: 'value', name: '실속형', target: 30000000,
      note: '예시 기본값 · 작은 규모·간소한 예식 기준',
      amounts: { venue: 7000000, sdme: 6000000, honeymoon: 5000000, jewelry: 5000000, home: 5000000, reserve: 2000000 }
    },
    standard: {
      id: 'standard', name: '표준형', target: 50000000,
      note: '예시 기본값 · 일반적인 규모 기준',
      amounts: { venue: 15000000, sdme: 10000000, honeymoon: 8000000, jewelry: 8000000, home: 7000000, reserve: 2000000 }
    },
    premium: {
      id: 'premium', name: '프리미엄', target: 100000000,
      note: '예시 기본값 · 큰 규모·호화 기준',
      amounts: { venue: 30000000, sdme: 20000000, honeymoon: 18000000, jewelry: 15000000, home: 12000000, reserve: 5000000 }
    }
  };
  var PRESET_ORDER = ['value', 'standard', 'premium'];

  var RESERVE_RATIO = 0.10; // 예비비 권장 비중 10%

  /* --------------------------------------------------- D-Day 준비 체크리스트 */

  var PHASES = [
    { key: 'd12', label: 'D-12개월 이상', summary: '예산·날짜·예식장·스드메 계약' },
    { key: 'd9', label: 'D-12~9개월', summary: '신혼여행 예약·예물·혼수 계획' },
    { key: 'd6', label: 'D-9~6개월', summary: '촬영·청첩장·혼수 구매·잔금' },
    { key: 'd3', label: 'D-6~3개월', summary: '청첩장 발주·본식 스냅·섭외' },
    { key: 'd1', label: 'D-3~1개월', summary: '하객 명단·식수 조정·잔금 납부' },
    { key: 'day', label: 'D-Day 전후', summary: '예식·정산·혼인신고' }
  ];

  var CHECKLIST = [
    { id: 'ck-budget', phase: 'd12', text: '총예산 목표와 항목별 한도 정하기', pay: null },
    { id: 'ck-family', phase: 'd12', text: '양가 상견례 — 예식 시기·규모·비용 분담 협의', pay: null },
    { id: 'ck-date', phase: 'd12', text: '예식 날짜·시간 확정', pay: null },
    { id: 'ck-venue', phase: 'd12', text: '예식장 투어 후 계약 (보증인원·식대·대관료 확인)', pay: '계약금' },
    { id: 'ck-sdme', phase: 'd12', text: '스드메(스튜디오·드레스·메이크업) 업체 계약', pay: '계약금' },

    { id: 'ck-studio-schedule', phase: 'd9', text: '스드메 촬영·가봉 일정 확정', pay: null },
    { id: 'ck-trip-book', phase: 'd9', text: '신혼여행지 결정 · 항공권·숙소 예약', pay: '계약금' },
    { id: 'ck-jewelry-plan', phase: 'd9', text: '예물·예단 범위와 예산 협의', pay: null },
    { id: 'ck-home-list', phase: 'd9', text: '혼수·가전 리스트와 구매 시기 정하기', pay: null },
    { id: 'ck-venue-mid', phase: 'd9', text: '예식장 중도금 납부 일정 확인', pay: '중도금' },

    { id: 'ck-dress-fitting', phase: 'd6', text: '드레스 가봉 · 스튜디오 촬영', pay: null },
    { id: 'ck-invite-quote', phase: 'd6', text: '청첩장·답례품 견적 비교', pay: null },
    { id: 'ck-home-buy', phase: 'd6', text: '혼수·가전 구매 (계약·중도금)', pay: '중도금' },
    { id: 'ck-yedan', phase: 'd6', text: '예단·예물 준비 및 전달 방식 협의', pay: null },
    { id: 'ck-trip-balance', phase: 'd6', text: '신혼여행 잔금 납부', pay: '잔금' },

    { id: 'ck-invite-order', phase: 'd3', text: '청첩장 발주 · 모바일 청첩장 만들기', pay: null },
    { id: 'ck-snap', phase: 'd3', text: '본식 스냅·영상 계약', pay: '계약금' },
    { id: 'ck-host', phase: 'd3', text: '주례·사회·축가 섭외', pay: null },
    { id: 'ck-trip-fx', phase: 'd3', text: '신혼여행 잔금·환전·여행자보험 준비', pay: null },
    { id: 'ck-venue-balance-check', phase: 'd3', text: '예식장 잔금 금액과 납부일 확인', pay: null },

    { id: 'ck-guest-list', phase: 'd1', text: '하객 명단 정리 · 보증인원 확정', pay: null },
    { id: 'ck-seat-meal', phase: 'd1', text: '좌석·식수 최종 조정 (보증인원 미달분 확인)', pay: null },
    { id: 'ck-hair-rehearsal', phase: 'd1', text: '헤어·메이크업 리허설', pay: null },
    { id: 'ck-balance', phase: 'd1', text: '예식장·스드메 잔금 납부', pay: '잔금' },
    { id: 'ck-home-balance', phase: 'd1', text: '혼수·가전 잔금 납부·배송 일정 확인', pay: '잔금' },
    { id: 'ck-trip-pack', phase: 'd1', text: '여권·짐·환전 최종 확인', pay: null },

    { id: 'ck-wedding-day', phase: 'day', text: '예식 · 본식 촬영', pay: null },
    { id: 'ck-settle-gift', phase: 'day', text: '축의금 정산 · 식대·대관료 최종 정산', pay: '잔금' },
    { id: 'ck-marriage-report', phase: 'day', text: '혼인신고', pay: null }
  ];

  /* ------------------------------------------------------------- 공통 도우미 */

  function toNum(v) {
    if (v === null || v === undefined) return NaN;
    if (typeof v === 'string') {
      var s = v.replace(/,/g, '').trim();
      if (s === '') return NaN;
      return Number(s);
    }
    return Number(v);
  }

  function formatNumber(n) {
    var v = Math.round(Number(n) || 0);
    var neg = v < 0;
    v = Math.abs(v);
    var s = String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + s;
  }

  function formatWon(n) {
    return formatNumber(n) + '원';
  }

  function formatManwon(n) {
    var m = Math.round((Number(n) || 0) / 10000 * 10) / 10;
    var s = String(m).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return s + '만원';
  }

  function formatPercent(p, digits) {
    var d = digits === undefined ? 1 : digits;
    var v = Number(p) || 0;
    var factor = Math.pow(10, d);
    var r = Math.round(v * factor) / factor;
    return String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '%';
  }

  function presetAmounts(name) {
    var p = PRESETS[name] || PRESETS.standard;
    return {
      venue: p.amounts.venue, sdme: p.amounts.sdme, honeymoon: p.amounts.honeymoon,
      jewelry: p.amounts.jewelry, home: p.amounts.home, reserve: p.amounts.reserve
    };
  }

  /* ---------------------------------------------------- ① 총예산·항목별 배분 */

  function budgetPlan(input) {
    input = input || {};
    var target = toNum(input.target);
    if (!(target >= 0) || !isFinite(target)) {
      return { valid: false, reason: '총예산 목표를 0 이상의 숫자로 입력하세요.' };
    }
    target = Math.round(target);
    var amounts = {};
    var total = 0;
    var i;
    for (i = 0; i < CATEGORIES.length; i++) {
      var id = CATEGORIES[i].id;
      var raw = input.amounts && input.amounts[id] !== undefined ? toNum(input.amounts[id]) : 0;
      if (!(raw >= 0) || !isFinite(raw)) {
        return { valid: false, reason: CATEGORIES[i].short + ' 금액을 0 이상의 숫자로 입력하세요.' };
      }
      amounts[id] = Math.round(raw);
      total += amounts[id];
    }

    var supportGroom = input.supportGroom === undefined || input.supportGroom === '' ? 0 : toNum(input.supportGroom);
    var supportBride = input.supportBride === undefined || input.supportBride === '' ? 0 : toNum(input.supportBride);
    if (!(supportGroom >= 0) || !isFinite(supportGroom)) {
      return { valid: false, reason: '신랑측 지원금을 0 이상의 숫자로 입력하세요.' };
    }
    if (!(supportBride >= 0) || !isFinite(supportBride)) {
      return { valid: false, reason: '신부측 지원금을 0 이상의 숫자로 입력하세요.' };
    }
    supportGroom = Math.round(supportGroom);
    supportBride = Math.round(supportBride);

    var ratio = input.myRatio === undefined || input.myRatio === '' ? 50 : toNum(input.myRatio);
    if (!(ratio >= 0 && ratio <= 100) || !isFinite(ratio)) {
      return { valid: false, reason: '본인 부담 비율은 0~100 사이로 입력하세요.' };
    }

    var months = input.months === undefined || input.months === '' ? 12 : toNum(input.months);
    if (!(months >= 0) || !isFinite(months)) {
      return { valid: false, reason: '남은 준비 개월 수를 0 이상의 숫자로 입력하세요.' };
    }
    months = Math.floor(months);

    var diff = target - total;            // + 여유 / - 초과
    var over = Math.max(0, total - target);
    var remaining = Math.max(0, target - total);
    var status = total > target ? 'over' : (total < target ? 'under' : 'exact');

    var rows = CATEGORIES.map(function (c) {
      var share = total > 0 ? amounts[c.id] / total * 100 : 0;
      return { id: c.id, name: c.name, short: c.short, amount: amounts[c.id], share: share };
    });

    var reserveAmount = amounts.reserve;
    var reserveShare = total > 0 ? reserveAmount / total * 100 : 0;
    var reserveRecommended = Math.round(total * RESERVE_RATIO);
    var reserveShort = Math.max(0, reserveRecommended - reserveAmount);

    var supportTotal = supportGroom + supportBride;
    var coupleTotal = Math.max(0, total - supportTotal);
    var supportSurplus = Math.max(0, supportTotal - total);
    var myShare = Math.round(coupleTotal * ratio / 100);
    var partnerShare = coupleTotal - myShare;
    var myMonthly = months > 0 ? Math.ceil(myShare / months) : null;
    var partnerMonthly = months > 0 ? Math.ceil(partnerShare / months) : null;
    var coupleMonthly = myMonthly === null ? null : myMonthly + partnerMonthly;

    var cuts = [];
    if (over > 0 && total > 0) {
      var allocated = 0;
      var largest = null;
      CATEGORIES.forEach(function (c) {
        if (amounts[c.id] <= 0) return;
        var cut = Math.round(over * amounts[c.id] / total);
        if (cut > 0) {
          var row = { id: c.id, name: c.short, amount: cut };
          cuts.push(row);
          allocated += cut;
          if (!largest || cut > largest.amount) largest = row;
        }
      });
      if (largest) largest.amount += over - allocated;
    }

    return {
      valid: true,
      target: target, total: total, diff: diff, over: over, remaining: remaining, status: status,
      amounts: amounts, rows: rows,
      reserveAmount: reserveAmount, reserveShare: reserveShare,
      reserveRecommended: reserveRecommended, reserveShort: reserveShort,
      supportGroom: supportGroom, supportBride: supportBride, supportTotal: supportTotal,
      coupleTotal: coupleTotal, supportSurplus: supportSurplus,
      ratio: ratio, myShare: myShare, partnerShare: partnerShare,
      months: months, myMonthly: myMonthly, partnerMonthly: partnerMonthly, coupleMonthly: coupleMonthly,
      cuts: cuts
    };
  }

  /* ------------------------------------------------ ② 하객·축의금·식대 손익 */

  function giftLedger(input) {
    input = input || {};
    var fields = [
      ['guaranteed', '보증인원'], ['guests', '예상 실제 하객 수'], ['mealCost', '1인당 식대'],
      ['hallFee', '홀 대관료'], ['decorFee', '꽃장식·연출비'], ['giftAvg', '평균 축의금'], ['favorCost', '답례품 단가']
    ];
    var v = {};
    var i;
    for (i = 0; i < fields.length; i++) {
      var n = toNum(input[fields[i][0]]);
      if (!(n >= 0) || !isFinite(n)) {
        return { valid: false, reason: fields[i][1] + ' 값을 0 이상의 숫자로 입력하세요.' };
      }
      v[fields[i][0]] = n;
    }
    var extra = input.extraCost === undefined || input.extraCost === '' ? 0 : toNum(input.extraCost);
    if (!(extra >= 0) || !isFinite(extra)) {
      return { valid: false, reason: '기타 비용을 0 이상의 숫자로 입력하세요.' };
    }
    v.extraCost = extra;
    var billing = input.billing === 'actual' ? 'actual' : 'max';

    var billedGuests = billing === 'actual' ? v.guests : Math.max(v.guaranteed, v.guests);
    var mealTotal = Math.round(billedGuests * v.mealCost);
    var hallTotal = Math.round(v.hallFee);
    var decorTotal = Math.round(v.decorFee);
    var extraTotal = Math.round(v.extraCost);
    var fixedCost = hallTotal + decorTotal + extraTotal;
    var favorTotal = Math.round(v.guests * v.favorCost);
    var totalCost = mealTotal + fixedCost + favorTotal;
    var giftTotal = Math.round(v.guests * v.giftAvg);
    var net = giftTotal - totalCost;                  // + 흑자 / - 부담
    var surplus = Math.max(0, net);
    var burden = Math.max(0, net < 0 ? -net : 0);
    var status = net > 0 ? 'surplus' : (net < 0 ? 'deficit' : 'even');

    var perGuestNet = v.giftAvg - v.mealCost - v.favorCost; // 하객 1명당 순기여
    var breakevenFeasible = perGuestNet > 0 && fixedCost > 0;
    var breakevenGuests = null;
    if (perGuestNet > 0) breakevenGuests = Math.ceil(fixedCost / perGuestNet);
    else if (fixedCost === 0) breakevenGuests = 0;

    var emptySeats = Math.max(0, v.guaranteed - v.guests);
    var extraGuests = Math.max(0, v.guests - v.guaranteed);
    var emptySeatCost = billing === 'actual' ? 0 : Math.round(emptySeats * v.mealCost);

    var rows = [
      { id: 'meal', name: '식대', amount: mealTotal, note: formatNumber(billedGuests) + '인 기준' },
      { id: 'hall', name: '홀 대관료', amount: hallTotal, note: '' },
      { id: 'decor', name: '꽃장식·연출비', amount: decorTotal, note: '' },
      { id: 'favor', name: '답례품', amount: favorTotal, note: formatNumber(v.guests) + '명 기준' },
      { id: 'extra', name: '기타 비용', amount: extraTotal, note: '' }
    ];

    var base = v.guaranteed > 0 ? v.guaranteed : v.guests;
    var pcts = [60, 70, 80, 90, 100, 110];
    var sim = [];
    var seen = {};
    var baseNet = null;
    pcts.forEach(function (p) {
      var g = p === 100 ? base : Math.round(base * p / 100);
      if (seen[g]) return;
      seen[g] = 1;
      var billed = billing === 'actual' ? g : Math.max(v.guaranteed, g);
      var meal = Math.round(billed * v.mealCost);
      var favor = Math.round(g * v.favorCost);
      var gift = Math.round(g * v.giftAvg);
      var cost = meal + fixedCost + favor;
      var rowNet = gift - cost;
      if (p === 100) baseNet = rowNet;
      sim.push({ pct: p, guests: g, meal: meal, gift: gift, favor: favor, cost: cost, net: rowNet, delta: null });
    });
    if (baseNet !== null) {
      sim.forEach(function (r) { r.delta = r.net - baseNet; });
    }

    var warnings = [];
    if (v.guests < v.guaranteed && billing === 'max') {
      warnings.push('보증인원보다 ' + formatNumber(emptySeats) + '명 적어 빈자리 식대 ' + formatWon(emptySeatCost) + '이 그대로 발생합니다.');
    }
    if (extraGuests > 0) {
      warnings.push('실제 하객이 보증인원보다 ' + formatNumber(extraGuests) + '명 많아 식대가 ' + formatWon(Math.round(extraGuests * v.mealCost)) + ' 늘어납니다.');
    }
    if (perGuestNet <= 0) {
      warnings.push('하객 1명당 축의금(' + formatWon(v.giftAvg) + ')이 식대+답례품(' + formatWon(v.mealCost + v.favorCost) + ')보다 적어 고정비를 회수할 수 없습니다(손익분기 없음).');
    }

    return {
      valid: true,
      guaranteed: v.guaranteed, guests: v.guests, mealCost: v.mealCost, hallFee: v.hallFee,
      decorFee: v.decorFee, giftAvg: v.giftAvg, favorCost: v.favorCost, extraCost: v.extraCost,
      billing: billing, billedGuests: billedGuests, mealTotal: mealTotal, fixedCost: fixedCost,
      hallTotal: hallTotal, decorTotal: decorTotal, extraTotal: extraTotal,
      favorTotal: favorTotal, totalCost: totalCost, giftTotal: giftTotal,
      net: net, surplus: surplus, burden: burden, status: status,
      perGuestNet: perGuestNet, breakevenFeasible: breakevenFeasible, breakevenGuests: breakevenGuests,
      emptySeats: emptySeats, emptySeatCost: emptySeatCost, extraGuests: extraGuests,
      rows: rows, sim: sim, warnings: warnings
    };
  }

  /* -------------------------------------------------- ③ D-Day 타임라인·체크 */

  function parseDate(s) {
    if (typeof s !== 'string') return null;
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s.trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var t = Date.UTC(y, mo - 1, d);
    var dt = new Date(t);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return t;
  }

  function dday(weddingDate, today) {
    var w = parseDate(weddingDate);
    var t = parseDate(today);
    if (w === null || t === null) return null;
    return Math.round((w - t) / 86400000);
  }

  function ddayLabel(d) {
    if (d === null || d === undefined || !isFinite(d)) return '예식일 미입력';
    if (d === 0) return 'D-Day';
    return d > 0 ? 'D-' + d : 'D+' + (-d);
  }

  function phaseForDday(d) {
    if (d === null || d === undefined || !isFinite(d)) return null;
    if (d > 365) return 'd12';
    if (d > 270) return 'd9';
    if (d > 180) return 'd6';
    if (d > 90) return 'd3';
    if (d > 0) return 'd1';
    return 'day';
  }

  function timelinePlan(input) {
    input = input || {};
    var today = input.today || '2027-01-01';
    var d = dday(input.weddingDate, today);
    if (d === null) {
      return { valid: false, reason: '예식일을 YYYY-MM-DD 형식으로 입력하세요.' };
    }
    var phase = phaseForDday(d);
    var phases = PHASES.map(function (p) {
      var items = CHECKLIST.filter(function (it) { return it.phase === p.key; });
      return { key: p.key, label: p.label, summary: p.summary, items: items, total: items.length };
    });
    return {
      valid: true, dday: d, label: ddayLabel(d), phase: phase, phases: phases,
      weeks: Math.floor(Math.abs(d) / 7), months: Math.round(d / 30.44),
      weddingDate: input.weddingDate, today: today,
      passed: d < 0
    };
  }

  function checklistProgress(checks, items) {
    items = items || CHECKLIST;
    var done = 0, payTotal = 0, payDone = 0;
    var payStages = { '계약금': { total: 0, done: 0 }, '중도금': { total: 0, done: 0 }, '잔금': { total: 0, done: 0 } };
    items.forEach(function (it) {
      var isDone = !!(checks && checks[it.id]);
      if (isDone) done++;
      if (it.pay) {
        payTotal++;
        if (isDone) payDone++;
        if (payStages[it.pay]) {
          payStages[it.pay].total++;
          if (isDone) payStages[it.pay].done++;
        }
      }
    });
    var total = items.length;
    return {
      done: done, total: total, percent: total ? Math.round(done / total * 100) : 0,
      payTotal: payTotal, payDone: payDone, payStages: payStages
    };
  }

  var api = {
    CATEGORIES: CATEGORIES,
    PRESETS: PRESETS,
    PRESET_ORDER: PRESET_ORDER,
    RESERVE_RATIO: RESERVE_RATIO,
    PHASES: PHASES,
    CHECKLIST: CHECKLIST,
    toNum: toNum,
    formatNumber: formatNumber,
    formatWon: formatWon,
    formatManwon: formatManwon,
    formatPercent: formatPercent,
    presetAmounts: presetAmounts,
    budgetPlan: budgetPlan,
    giftLedger: giftLedger,
    parseDate: parseDate,
    dday: dday,
    ddayLabel: ddayLabel,
    phaseForDday: phaseForDday,
    timelinePlan: timelinePlan,
    checklistProgress: checklistProgress
  };

  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.WeddingBudgetCalc = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
