/*!
 * 여행 경비 예산 · 1/N 더치페이 정산 계산기 — 순수 계산 엔진
 * 화면(DOM)과 분리되어 브라우저·앱인토스·Node/quickjs 테스트에서 그대로 씁니다.
 *
 * 참고 안내
 *  - 이 계산기는 여행 예약·환전 업체를 대표하지 않는 비공식 참고용 계산기입니다.
 *  - 여행지 프리셋의 금액과 환율은 화면에서 바로 수정할 수 있는 '예시 기본값'이며,
 *    실제 항공권·숙박·환율은 시기·지역·예약처에 따라 크게 달라집니다.
 *  - 환율은 실시간 시세가 아니라 계산을 돕기 위한 고정 예시값입니다. 직접 수정하세요.
 *  - 입력값은 어디에도 전송하지 않으며, 브라우저 안에서만 계산합니다.
 */
(function (root) {
  'use strict';

  /* ----------------------------------------------------------- 통화 12종 */

  /* rate: 1 외화 = 몇 원인지 나타내는 '예시 환율'입니다. 직접 수정할 수 있습니다. */
  var CURRENCIES = {
    KRW: { code: 'KRW', symbol: '원', name: '대한민국 원', rate: 1, decimals: 0 },
    JPY: { code: 'JPY', symbol: '¥', name: '일본 엔', rate: 9.5, decimals: 0 },
    USD: { code: 'USD', symbol: '$', name: '미국 달러', rate: 1450, decimals: 2 },
    EUR: { code: 'EUR', symbol: '€', name: '유로', rate: 1570, decimals: 2 },
    GBP: { code: 'GBP', symbol: '£', name: '영국 파운드', rate: 1850, decimals: 2 },
    THB: { code: 'THB', symbol: '฿', name: '태국 바트', rate: 43, decimals: 2 },
    TWD: { code: 'TWD', symbol: 'NT$', name: '대만 달러', rate: 45, decimals: 2 },
    SGD: { code: 'SGD', symbol: 'S$', name: '싱가포르 달러', rate: 1080, decimals: 2 },
    HKD: { code: 'HKD', symbol: 'HK$', name: '홍콩 달러', rate: 186, decimals: 2 },
    CNY: { code: 'CNY', symbol: '¥', name: '중국 위안', rate: 200, decimals: 2 },
    AUD: { code: 'AUD', symbol: 'A$', name: '호주 달러', rate: 950, decimals: 2 },
    PHP: { code: 'PHP', symbol: '₱', name: '필리핀 페소', rate: 25, decimals: 2 }
  };
  var CURRENCY_ORDER = ['KRW', 'JPY', 'USD', 'EUR', 'THB', 'TWD', 'SGD', 'HKD', 'CNY', 'GBP', 'AUD', 'PHP'];

  /* ----------------------------------------------------------- 예산 항목 8개 */

  var CATEGORIES = [
    { id: 'flights', name: '항공/교통', short: '항공/교통', hint: '왕복 항공권·공항철도·KTX·렌터카 등 (여행 전 결제)' },
    { id: 'lodging', name: '숙박', short: '숙박', hint: '호텔·게스트하우스 (박 수 × 1박 요금, 여행 전 결제)' },
    { id: 'food', name: '식비', short: '식비', hint: '현지 식사·카페·편의점' },
    { id: 'local', name: '현지 교통', short: '현지 교통', hint: '지하철·버스·택시·교통패스' },
    { id: 'tours', name: '관광/액티비티', short: '관광/액티비티', hint: '입장권·투어·체험' },
    { id: 'shopping', name: '쇼핑/기념품', short: '쇼핑/기념품', hint: '기념품·면세점·선물' },
    { id: 'insurance', name: '여행자보험/통신', short: '보험/통신', hint: '여행자보험·로밍·eSIM·유심 (여행 전 결제)' },
    { id: 'reserve', name: '예비비', short: '예비비', hint: '돌발 지출·환율 변동 대비 (항목 합계의 10% 이상 권장)' }
  ];

  /* 여행 전에 결제하는 '선지출' 항목과 현지에서 날마다 쓰는 '일별 지출' 항목 */
  var PREPAID_IDS = ['flights', 'lodging', 'insurance'];
  var DAILY_IDS = ['food', 'local', 'tours', 'shopping'];
  var RESERVE_RATIO = 0.10;

  /* ------------------------------------------------------- 여행지 프리셋 4종 */

  /* 모든 금액(현지 통화 단위)과 환율은 '예시 기본값'입니다. target은 원(KRW) 단위 예시 목표 예산. */
  var PRESETS = {
    domestic: {
      id: 'domestic', name: '국내 2박3일', note: '예시 기본값 · 제주·부산 등 국내 여행',
      people: 2, nights: 2, currency: 'KRW', rate: 1, target: 1700000,
      amounts: { flights: 400000, lodging: 300000, food: 360000, local: 120000, tours: 160000, shopping: 100000, insurance: 40000, reserve: 180000 }
    },
    japan: {
      id: 'japan', name: '일본 도쿄/오사카 3박4일', note: '예시 기본값 · 2인 기준 (엔화 입력)',
      people: 2, nights: 3, currency: 'JPY', rate: 9.5, target: 2500000,
      amounts: { flights: 74000, lodging: 60000, food: 48000, local: 12000, tours: 20000, shopping: 15000, insurance: 5000, reserve: 26000 }
    },
    asia: {
      id: 'asia', name: '동남아 4박5일', note: '예시 기본값 · 방콕·다낭 등 (바트 입력)',
      people: 2, nights: 4, currency: 'THB', rate: 43, target: 2500000,
      amounts: { flights: 20000, lodging: 12000, food: 8000, local: 2500, tours: 4000, shopping: 3000, insurance: 1000, reserve: 6000 }
    },
    europe: {
      id: 'europe', name: '유럽 7박8일', note: '예시 기본값 · 파리·로마 등 (유로 입력)',
      people: 2, nights: 7, currency: 'EUR', rate: 1570, target: 9750000,
      amounts: { flights: 1600, lodging: 1750, food: 1120, local: 200, tours: 360, shopping: 400, insurance: 90, reserve: 650 }
    }
  };
  var PRESET_ORDER = ['domestic', 'japan', 'asia', 'europe'];

  /* --------------------------------------------- 출발일 D-Day·준비 체크리스트 */

  var PHASES = [
    { key: 'd30', label: 'D-30일 이상', summary: '예산·여권·항공권·숙소·보험 준비' },
    { key: 'd14', label: 'D-30~D-14일', summary: '잔금 결제·투어 예약·환전 계획' },
    { key: 'd7', label: 'D-14~D-7일', summary: '환전·트래블카드·로밍·오프라인 준비' },
    { key: 'd3', label: 'D-7~D-3일', summary: '온라인 체크인·짐 싸기·수하물 확인' },
    { key: 'd1', label: 'D-3~D-1일', summary: '서류 최종 확인·공항 이동·eSIM 설치' },
    { key: 'day', label: '출발일 이후', summary: '출발·도착·현지 정산·귀국 결산' }
  ];

  /* pay: 여행 전 결제 단계 배지(예약금·잔금) — 없으면 null */
  var CHECKLIST = [
    { id: 'ck-budget', phase: 'd30', text: '총예산 목표와 항목별 한도 정하기', pay: null },
    { id: 'ck-passport', phase: 'd30', text: '여권 유효기간 6개월 이상 확인 · 비자 필요 여부 확인', pay: null },
    { id: 'ck-flight', phase: 'd30', text: '항공권 검색·예약 (왕복 시간·수하물 규정 확인)', pay: '예약금' },
    { id: 'ck-lodging', phase: 'd30', text: '숙소 예약 (위치·조식·취소 규정 확인)', pay: '예약금' },
    { id: 'ck-flight-balance', phase: 'd30', text: '항공권 잔금 결제 · 전자항공권(e-티켓) 저장', pay: '잔금' },
    { id: 'ck-insurance', phase: 'd30', text: '여행자보험 가입 (해외 의료·휴대품·항공 지연)', pay: null },

    { id: 'ck-lodging-balance', phase: 'd14', text: '숙소 잔금 결제 · 예약 확인서 저장', pay: '잔금' },
    { id: 'ck-tour-book', phase: 'd14', text: '투어·액티비티·입장권 예약 (환불 규정 확인)', pay: '예약금' },
    { id: 'ck-route', phase: 'd14', text: '도시 간 이동 수단(열차·버스·렌터카) 예약', pay: '예약금' },
    { id: 'ck-ticket-balance', phase: 'd14', text: '투어·입장권 잔금 결제 또는 현장 결제 확인', pay: '잔금' },
    { id: 'ck-fx-plan', phase: 'd14', text: '현지 통화 환전 계획 · 환율·수수료 비교', pay: null },

    { id: 'ck-fx', phase: 'd7', text: '환전 (현금 적정액) · 트래블카드 충전', pay: null },
    { id: 'ck-card', phase: 'd7', text: '해외 결제 카드 사용 설정 · DCC(원화결제) 거절 확인', pay: null },
    { id: 'ck-roaming', phase: 'd7', text: '로밍·eSIM·유심 구매 및 개통 방법 확인', pay: null },
    { id: 'ck-offline', phase: 'd7', text: '오프라인 지도·번역 앱·현지 교통 패스 준비', pay: null },
    { id: 'ck-copy', phase: 'd7', text: '여권·예약 확인서 사본(종이·클라우드) 준비', pay: null },

    { id: 'ck-checkin', phase: 'd3', text: '항공 온라인 체크인 (출발 24~48시간 전)', pay: null },
    { id: 'ck-pack', phase: 'd3', text: '짐 싸기 (상비약·어댑터·우산·여분 마스크)', pay: null },
    { id: 'ck-baggage', phase: 'd3', text: '기내 반입·위탁 수하물 규정 확인 (액체·보조배터리)', pay: null },
    { id: 'ck-hotel-contact', phase: 'd3', text: '숙소·투어에 도착 시간·픽업 연락', pay: null },
    { id: 'ck-cash-split', phase: 'd3', text: '현지 결제용 현금·소액권 나눠 담기', pay: null },

    { id: 'ck-docs', phase: 'd1', text: '여권·항공권·보험증권·호텔 바우처 최종 확인', pay: null },
    { id: 'ck-airport', phase: 'd1', text: '공항 이동 시간·출발 터미널 확인', pay: null },
    { id: 'ck-esim', phase: 'd1', text: 'eSIM 설치·로밍 활성화 예약', pay: null },
    { id: 'ck-home', phase: 'd1', text: '집 비우기 점검 (우편·가스·전원·반려동물)', pay: null },
    { id: 'ck-pre-check', phase: 'd1', text: '출발 전 결제 예정 금액·정산 멤버 최종 점검', pay: null },

    { id: 'ck-depart', phase: 'day', text: '출발 · 보안검색 · 탑승구 확인', pay: null },
    { id: 'ck-arrive', phase: 'day', text: '도착 · 입국심사 · 수하물 수취', pay: null },
    { id: 'ck-sim', phase: 'day', text: '현지 유심·eSIM 데이터 연결 확인', pay: null },
    { id: 'ck-ledger', phase: 'day', text: '여행 중 공동 경비 결제 내역 바로 기록', pay: null },
    { id: 'ck-return', phase: 'day', text: '귀국 · 남은 현지화 정리 · 예산 결산', pay: null }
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
    return (neg ? '−' : '') + s;
  }

  function formatWon(n) {
    var v = Math.round(Number(n) || 0);
    if (v < 0) return '−' + formatNumber(-v) + '원';
    return formatNumber(v) + '원';
  }

  function formatPercent(p, digits) {
    var d = digits === undefined ? 1 : digits;
    var v = Number(p) || 0;
    var factor = Math.pow(10, d);
    var r = Math.round(v * factor) / factor;
    return String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '%';
  }

  /* 환율 표시: 소수점을 살려 그대로 보여 준다 (9.5 → "9.5", 1570 → "1,570") */
  function formatRate(n) {
    var v = Number(n);
    if (!isFinite(v)) return '–';
    var r = Math.round(v * 10000) / 10000;
    var parts = String(r).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  function currencyInfo(code) {
    return CURRENCIES[code] || CURRENCIES.KRW;
  }

  function currencyLabel(code) {
    var c = currencyInfo(code);
    return c.name + ' (' + c.code + ')';
  }

  /* 외화 금액 표시: ¥48,000 · $1,450 · 1,234원 */
  function formatForeign(n, code) {
    var c = currencyInfo(code);
    var v = Number(n) || 0;
    var neg = v < 0;
    v = Math.abs(v);
    if (c.code === 'KRW') {
      return (neg ? '−' : '') + formatNumber(Math.round(v)) + '원';
    }
    var r = c.decimals ? Math.round(v * 100) / 100 : Math.round(v);
    var parts = String(r).split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '−' : '') + c.symbol + parts.join('.');
  }

  function presetData(name) {
    var p = PRESETS[name];
    if (!p) return null;
    var amounts = {};
    CATEGORIES.forEach(function (c) { amounts[c.id] = p.amounts[c.id]; });
    return {
      id: p.id, name: p.name, note: p.note, people: p.people, nights: p.nights,
      currency: p.currency, rate: p.rate, target: p.target, amounts: amounts
    };
  }

  /* --------------------------------------------- ① 총예산·항목별 배분 */

  function budgetPlan(input) {
    input = input || {};
    var curCode = CURRENCIES[input.currency] ? input.currency : 'KRW';
    var cur = CURRENCIES[curCode];
    var rate = curCode === 'KRW' ? 1 : toNum(input.rate);
    if (!(rate > 0)) {
      return { valid: false, reason: '환율을 0보다 큰 숫자로 입력하세요. (예: 1 JPY = 9.5원)' };
    }
    if (rate > 100000) {
      return { valid: false, reason: '환율이 너무 큽니다. 1 외화 = 몇 원인지 다시 확인하세요.' };
    }

    var people = toNum(input.people);
    if (!(people >= 1) || Math.floor(people) !== people || people > 50) {
      return { valid: false, reason: '인원 수를 1~50명 사이 정수로 입력하세요.' };
    }
    var nights = toNum(input.nights);
    if (!(nights >= 0) || Math.floor(nights) !== nights || nights > 365) {
      return { valid: false, reason: '박 수를 0~365 사이 정수로 입력하세요.' };
    }
    var days = nights + 1;

    var target = toNum(input.target);
    if (isNaN(target)) target = 0;
    if (target < 0) {
      return { valid: false, reason: '총예산 목표는 0원 이상이어야 합니다.' };
    }

    var amounts = input.amounts || {};
    var rows = [];
    var badAmount = false;
    CATEGORIES.forEach(function (c) {
      var raw = toNum(amounts[c.id]);
      if (isNaN(raw)) raw = 0;
      if (raw < 0) badAmount = true;
      var krw = Math.round(raw * rate);
      rows.push({ id: c.id, name: c.name, inputAmount: raw, krw: krw, share: 0, perPerson: 0 });
    });
    if (badAmount) {
      return { valid: false, reason: '항목 금액은 0 이상이어야 합니다.' };
    }

    var total = 0;
    var localTotal = 0;
    rows.forEach(function (r) { total += r.krw; localTotal += r.inputAmount; });
    rows.forEach(function (r) {
      r.share = total > 0 ? r.krw / total * 100 : 0;
      r.perPerson = Math.round(r.krw / people);
    });

    var status = target <= 0 ? 'no-target' : (total > target ? 'over' : (total < target ? 'under' : 'even'));
    var diff = target > 0 ? target - total : 0; /* 양수 = 여유, 음수 = 초과 */
    var over = diff < 0 ? -diff : 0;
    var remaining = diff > 0 ? diff : 0;

    /* 예산 초과 시 항목 비중대로 줄이는 예시 금액 (합계가 초과분과 정확히 같도록 나머지 배분) */
    var cuts = [];
    if (status === 'over' && total > 0 && over > 0) {
      var rawCuts = [];
      var floors = [];
      var floorSum = 0;
      rows.forEach(function (r) {
        var x = over * r.krw / total;
        rawCuts.push(x);
        var f = Math.floor(x);
        floors.push(f);
        floorSum += f;
      });
      var remCut = over - floorSum;
      var order = rows.map(function (r, i) { return i; });
      order.sort(function (a, b) {
        var fa = rawCuts[a] - floors[a];
        var fb = rawCuts[b] - floors[b];
        if (fb !== fa) return fb - fa;
        return rows[b].krw - rows[a].krw;
      });
      var oi = 0;
      while (remCut > 0 && order.length) {
        floors[order[oi % order.length]] += 1;
        remCut -= 1;
        oi += 1;
      }
      rows.forEach(function (r, i) {
        if (floors[i] > 0) {
          cuts.push({ id: r.id, name: r.name, amount: floors[i], after: Math.max(0, r.krw - floors[i]) });
        }
      });
    }

    var reserveRow = null;
    rows.forEach(function (r) { if (r.id === 'reserve') reserveRow = r; });
    var reserveKrw = reserveRow ? reserveRow.krw : 0;
    var reserveShare = total > 0 ? reserveKrw / total * 100 : 0;
    var reserveRecommended = Math.ceil(total * RESERVE_RATIO);
    var reserveShort = Math.max(0, reserveRecommended - reserveKrw);

    var prepaid = 0;
    var variable = 0;
    rows.forEach(function (r) {
      if (PREPAID_IDS.indexOf(r.id) >= 0) prepaid += r.krw;
      else if (DAILY_IDS.indexOf(r.id) >= 0) variable += r.krw;
    });

    return {
      valid: true,
      currency: curCode, currencyName: cur.name, symbol: cur.symbol,
      rate: rate, people: people, nights: nights, days: days,
      target: target, targetEntered: target > 0,
      total: total, localTotal: Math.round(localTotal * 100) / 100,
      status: status, diff: diff, over: over, remaining: remaining,
      perPerson: Math.round(total / people),
      perDay: Math.round(total / days),
      perPersonPerDay: Math.round(total / people / days),
      prepaid: prepaid, variable: variable, reserveKrw: reserveKrw,
      reserveShare: reserveShare, reserveRecommended: reserveRecommended, reserveShort: reserveShort,
      reserveWarn: total > 0 && reserveShort > 0,
      rows: rows, cuts: cuts
    };
  }

  /* ------------------------------------------- ③ 일별 권장 지출 한도·D-Day */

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

  function utcDateString(ms) {
    var dt = new Date(ms);
    var mo = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    return dt.getUTCFullYear() + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
  }

  function dday(departureDate, today) {
    var w = parseDate(departureDate);
    var t = parseDate(today);
    if (w === null || t === null) return null;
    return Math.round((w - t) / 86400000);
  }

  function ddayLabel(d) {
    if (d === null || d === undefined || !isFinite(d)) return '출발일 미입력';
    if (d === 0) return 'D-Day';
    return d > 0 ? 'D-' + d : 'D+' + (-d);
  }

  function phaseForDday(d) {
    if (d === null || d === undefined || !isFinite(d)) return null;
    if (d > 30) return 'd30';
    if (d > 14) return 'd14';
    if (d > 7) return 'd7';
    if (d > 3) return 'd3';
    if (d > 0) return 'd1';
    return 'day';
  }

  function tripTimeline(input) {
    input = input || {};
    var today = input.today || '2027-01-01';
    var d = dday(input.departureDate, today);
    if (d === null) {
      return { valid: false, reason: '출발일을 YYYY-MM-DD 형식으로 입력하세요.' };
    }
    var phase = phaseForDday(d);
    var phases = PHASES.map(function (p) {
      var items = CHECKLIST.filter(function (it) { return it.phase === p.key; });
      return { key: p.key, label: p.label, summary: p.summary, items: items, total: items.length };
    });
    return {
      valid: true, dday: d, label: ddayLabel(d), phase: phase, phases: phases,
      weeks: Math.floor(Math.abs(d) / 7), departureDate: input.departureDate, today: today,
      passed: d < 0
    };
  }

  function checklistProgress(checks, items) {
    items = items || CHECKLIST;
    var done = 0, payTotal = 0, payDone = 0;
    var payStages = { '예약금': { total: 0, done: 0 }, '잔금': { total: 0, done: 0 } };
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

  /* 일별 권장 지출 한도: (목표 예산 − 선지출 − 예비비) ÷ 여행 일수(박 수 + 1) */
  function dailyPlan(input) {
    var b = budgetPlan(input);
    if (!b.valid) return b;
    var base = b.targetEntered ? b.target : b.total;
    var rawPool = base - b.prepaid - b.reserveKrw;
    var poolShort = rawPool < 0;
    var pool = rawPool < 0 ? 0 : rawPool;
    var days = b.days;
    var daily = Math.floor(pool / days);
    var perPersonDaily = Math.floor(daily / b.people);
    var planDaily = Math.floor(b.variable / days);
    var gap = daily - planDaily; /* 양수 = 목표 예산 기준이 계획보다 여유, 음수 = 계획보다 적음 */

    var dep = parseDate(input.departureDate);
    var dayRows = [];
    for (var i = 0; i < days; i++) {
      dayRows.push({
        index: i + 1,
        label: 'DAY ' + (i + 1),
        date: dep === null ? null : utcDateString(dep + i * 86400000),
        limit: daily,
        perPerson: perPersonDaily,
        cumulative: daily * (i + 1)
      });
    }

    return {
      valid: true, currency: b.currency, rate: b.rate, people: b.people, nights: b.nights, days: days,
      target: b.target, targetEntered: b.targetEntered, total: b.total, base: base,
      prepaid: b.prepaid, variable: b.variable, reserveKrw: b.reserveKrw,
      pool: pool, poolShort: poolShort, daily: daily, perPersonDaily: perPersonDaily,
      planDaily: planDaily, gap: gap, dayRows: dayRows, status: b.status
    };
  }

  /* -------------------------------------------- ② 그룹 1/N 더치페이 정산 */

  function rateFor(code, rates) {
    var c = CURRENCIES[code] ? code : 'KRW';
    if (c === 'KRW') return 1;
    if (rates && typeof rates === 'object' && rates[c] !== undefined) {
      var r = toNum(rates[c]);
      if (r > 0) return r;
    }
    return CURRENCIES[c].rate;
  }

  function splitSettle(input) {
    input = input || {};
    var membersIn = input.members || [];
    var members = [];
    var seen = {};
    for (var mi = 0; mi < membersIn.length; mi++) {
      var m = membersIn[mi];
      if (!m || m.id === undefined || m.id === null) continue;
      var mid = String(m.id);
      if (seen[mid]) continue;
      seen[mid] = true;
      var mname = (m.name === undefined || m.name === null) ? '' : String(m.name).trim();
      members.push({ id: mid, name: mname || ('멤버 ' + (members.length + 1)) });
    }
    if (members.length === 0) return { valid: false, reason: '여행 멤버를 1명 이상 추가하세요.' };
    if (members.length > 30) return { valid: false, reason: '멤버는 30명 이하로 입력하세요.' };

    var index = {};
    var paid = [], owed = [];
    for (var i = 0; i < members.length; i++) {
      index[members[i].id] = i;
      paid.push(0);
      owed.push(0);
    }

    var expenses = [];
    var totalKrw = 0;
    var list = input.expenses || [];
    for (var k = 0; k < list.length; k++) {
      var e = list[k];
      if (!e) continue;
      var code = CURRENCIES[e.currency] ? e.currency : 'KRW';
      var rate = rateFor(code, input.rates);
      if (!(rate > 0)) return { valid: false, reason: code + ' 환율을 확인하세요.' };
      var amt = toNum(e.amount);
      if (isNaN(amt)) continue; /* 금액이 비어 있는 줄은 건너뜁니다 */
      if (amt < 0) return { valid: false, reason: '결제 금액은 0원 이상이어야 합니다.' };
      if (amt === 0) continue;
      var payerId = (e.payerId === undefined || e.payerId === null) ? '' : String(e.payerId);
      if (index[payerId] === undefined) continue; /* 멤버에서 빠진 사람이 낸 기록은 건너뜁니다 */
      var krw = Math.round(amt * rate);

      var parts = [];
      var src = e.participants;
      if (src && src.length) {
        for (var p = 0; p < src.length; p++) {
          var pid = String(src[p]);
          if (index[pid] !== undefined && parts.indexOf(pid) < 0) parts.push(pid);
        }
      }
      if (!parts.length) {
        for (var a = 0; a < members.length; a++) parts.push(members[a].id);
      }
      parts.sort(function (x, y) { return index[x] - index[y]; });

      var n = parts.length;
      var base = Math.floor(krw / n);
      var rem = krw - base * n;
      var shares = [];
      for (var q = 0; q < n; q++) {
        var sh = base + (q < rem ? 1 : 0);
        owed[index[parts[q]]] += sh;
        shares.push({ id: parts[q], name: members[index[parts[q]]].name, amount: sh });
      }
      paid[index[payerId]] += krw;
      totalKrw += krw;

      var partNames = [];
      for (var pn = 0; pn < parts.length; pn++) partNames.push(members[index[parts[pn]]].name);

      expenses.push({
        id: (e.id === undefined || e.id === null) ? ('e' + k) : String(e.id),
        payerId: payerId, payerName: members[index[payerId]].name,
        amount: amt, currency: code, symbol: CURRENCIES[code].symbol, rate: rate, krw: krw,
        participants: parts, participantNames: partNames, allMembers: n === members.length,
        memo: (e.memo === undefined || e.memo === null) ? '' : String(e.memo),
        shares: shares
      });
    }

    var average = Math.round(totalKrw / members.length);
    var rows = [];
    for (var r = 0; r < members.length; r++) {
      var bal = paid[r] - owed[r];
      rows.push({
        id: members[r].id, name: members[r].name,
        paid: paid[r], owed: owed[r], balance: bal,
        status: bal > 0 ? 'receive' : (bal < 0 ? 'pay' : 'even'),
        average: average, vsAverage: owed[r] - average
      });
    }

    /* 최소 이체 횟수 정산: 많이 낼 사람과 많이 받을 사람을 큰 금액부터 짝지어 송금합니다. */
    var debtors = [], creditors = [];
    rows.forEach(function (row) {
      if (row.balance < 0) debtors.push({ id: row.id, name: row.name, left: -row.balance });
      else if (row.balance > 0) creditors.push({ id: row.id, name: row.name, left: row.balance });
    });
    debtors.sort(function (x, y) { return y.left - x.left; });
    creditors.sort(function (x, y) { return y.left - x.left; });
    var transfers = [];
    var di = 0, ci = 0;
    while (di < debtors.length && ci < creditors.length) {
      var d = debtors[di], c = creditors[ci];
      var pay = Math.min(d.left, c.left);
      if (pay > 0) {
        transfers.push({ fromId: d.id, fromName: d.name, toId: c.id, toName: c.name, amount: pay });
      }
      d.left -= pay;
      c.left -= pay;
      if (d.left === 0) di++;
      if (c.left === 0) ci++;
    }

    return {
      valid: true, members: rows, expenses: expenses, totalKrw: totalKrw,
      average: average, transfers: transfers, transferCount: transfers.length
    };
  }

  /* 기본 예시 데이터 (정산 탭 시작값) — 4명 · 공동 결제 5건 */
  function defaultSplit() {
    return {
      members: [
        { id: 'm1', name: '나' },
        { id: 'm2', name: '친구 A' },
        { id: 'm3', name: '친구 B' },
        { id: 'm4', name: '친구 C' }
      ],
      expenses: [
        { id: 'e1', payerId: 'm1', amount: 300000, currency: 'KRW', participants: ['m1', 'm2', 'm3', 'm4'], memo: '숙소 3박 예약' },
        { id: 'e2', payerId: 'm2', amount: 48000, currency: 'JPY', participants: ['m1', 'm2', 'm3', 'm4'], memo: '저녁 식사' },
        { id: 'e3', payerId: 'm3', amount: 16000, currency: 'JPY', participants: ['m1', 'm2', 'm3', 'm4'], memo: '교통 패스' },
        { id: 'e4', payerId: 'm4', amount: 40000, currency: 'JPY', participants: ['m1', 'm2', 'm3'], memo: '액티비티 (3인)' },
        { id: 'e5', payerId: 'm1', amount: 8000, currency: 'JPY', participants: ['m1', 'm2', 'm3', 'm4'], memo: '카페·간식' }
      ]
    };
  }

  var api = {
    CURRENCIES: CURRENCIES,
    CURRENCY_ORDER: CURRENCY_ORDER,
    CATEGORIES: CATEGORIES,
    PREPAID_IDS: PREPAID_IDS,
    DAILY_IDS: DAILY_IDS,
    RESERVE_RATIO: RESERVE_RATIO,
    PRESETS: PRESETS,
    PRESET_ORDER: PRESET_ORDER,
    PHASES: PHASES,
    CHECKLIST: CHECKLIST,
    toNum: toNum,
    formatNumber: formatNumber,
    formatWon: formatWon,
    formatPercent: formatPercent,
    formatRate: formatRate,
    currencyInfo: currencyInfo,
    currencyLabel: currencyLabel,
    formatForeign: formatForeign,
    presetData: presetData,
    budgetPlan: budgetPlan,
    dailyPlan: dailyPlan,
    parseDate: parseDate,
    utcDateString: utcDateString,
    dday: dday,
    ddayLabel: ddayLabel,
    phaseForDday: phaseForDday,
    tripTimeline: tripTimeline,
    checklistProgress: checklistProgress,
    rateFor: rateFor,
    splitSettle: splitSettle,
    defaultSplit: defaultSplit
  };

  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.TripBudgetCalc = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
