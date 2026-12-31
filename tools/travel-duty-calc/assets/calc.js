/*!
 * 해외여행 면세 한도 · 환율·카드 수수료 계산기 — 순수 계산 엔진
 * 화면(DOM)과 분리되어 브라우저·앱인토스·Node/quickjs 테스트에서 그대로 씁니다.
 *
 * 공식 기준(2026-12-31 확인)
 *  - 관세법 시행규칙 제48조(관세가 면제되는 여행자 휴대품 등) [시행 2026.7.31.]
 *  - 여행자 및 승무원 휴대품 통관에 관한 고시 [시행 2026.4.1., 관세청고시 제2026-16호]
 *  - 관세법 제96조(여행자 휴대품 등의 감면)·제241조제5항(가산세)
 *  - 관세법 시행령 별표 2(간이세율, 2023.2.28. 개정)
 *  - 주세법 제8조·교육세법 제3조·부가가치세법 제29조·지방세법 제52조·제151조(주류·담배)
 */
(function (root) {
  'use strict';

  var BASIS = {
    referenceDate: '2026-12-31',
    freeAllowanceUsd: 800,
    alcoholLimitMl: 2000,
    alcoholLimitUsd: 400,
    perfumeLimitMl: 100,
    tobaccoLimits: { cigarette: 200, heated: 200, liquid: 20 },
    adultAge: 19,
    autoDiscountRate: 0.30,
    autoDiscountCapKrw: 200000,
    undeclaredPenaltyRate: 0.40,
    repeatPenaltyRate: 0.60,
    defaultUsdKrw: null,
    tobaccoDutyRate: 0.40,
    tobaccoLocalEduRate: 0.4399
  };

  /* 관세법 시행령 별표 2 간이세율 (2023.2.28. 개정, 현행) */
  var GENERAL_CATEGORIES = [
    { id: 'general', label: '그 밖의 물품 (일반 화장품·잡화 등, 무세·제한 품목 제외) — 15%', short: '일반 15%', rate: 0.15, order: 15 },
    { id: 'clothing', label: '의류·신발·가죽·섬유 제품 — 18%', short: '의류·신발 18%', rate: 0.18, order: 18 },
    { id: 'fur', label: '모피 의류·모피 제품 — 19%', short: '모피 19%', rate: 0.19, order: 19 },
    { id: 'antler', label: '녹용 — 21%', short: '녹용 21%', rate: 0.21, order: 21 },
    { id: 'luxury', label: '고급 시계·고급 가방 (개별소비세 과세) — 15% / 45% 구간', short: '고급시계·가방', tiered: true, thresholdKrw: 1923000, baseKrw: 288450, rate: 0.45, lowRate: 0.15, order: 45 },
    { id: 'jewelry', label: '보석·진주·귀금속 제품 (개별소비세 과세) — 15% / 45% 구간', short: '보석·귀금속', tiered: true, thresholdKrw: 4808000, baseKrw: 721200, rate: 0.45, lowRate: 0.15, order: 46 },
    { id: 'amusement', label: '개별소비세 과세 대상 오락용품 — 47%', short: '개소세 과세 오락용품 47%', rate: 0.47, order: 47 }
  ];

  /* 주류: 간이세율 제외 → 관세 + 주세 + 교육세 + 부가가치세 (주세법 제8조, 2026년 기준) */
  var ALCOHOL_KINDS = [
    { id: 'whisky', label: '위스키', dutyRate: 0.20, exciseRate: 0.72, eduRate: 0.30 },
    { id: 'brandy', label: '브랜디·꼬냑', dutyRate: 0.15, exciseRate: 0.72, eduRate: 0.30 },
    { id: 'spirits', label: '보드카·럼·진', dutyRate: 0.20, exciseRate: 0.72, eduRate: 0.30 },
    { id: 'soju', label: '소주·고량주', dutyRate: 0.30, exciseRate: 0.72, eduRate: 0.30 },
    { id: 'wine', label: '와인·사케 (과실주·청주)', dutyRate: 0.15, exciseRate: 0.30, eduRate: 0.10 },
    { id: 'beer', label: '맥주', dutyRate: 0.30, exciseRate: 0, eduRate: 0.30, specificPerL: 885.7 }
  ];

  /* 담배: 간이세율 제외 → 관세 + 개별소비세·담배소비세(종량) + 지방교육세 + 부가가치세 */
  var TOBACCO_KINDS = [
    { id: 'cigarette', label: '궐련 (일반 담배)', limit: 200, unit: '개비', per: 20, excise: 594, tobaccoTax: 1007 },
    { id: 'heated', label: '궐련형 전자담배 (스틱)', limit: 200, unit: '개비', per: 20, excise: 529, tobaccoTax: 897 },
    { id: 'liquid', label: '액상형 전자담배 (니코틴용액)', limit: 20, unit: 'ml', per: 1, excise: 370, tobaccoTax: 628 }
  ];

  var PERFUME_RATE = 0.15;

  /* 이전 공개 키는 유지하되 고정 환율은 계산에 사용하지 않는다. */
  var RATE_DATE = null;
  var RATE_SOURCE = '직접 입력';
  var CURRENCIES = {
    JPY: { name: '일본 엔 (JPY)', unit: 100, rateKrw: null, decimals: 0 },
    USD: { name: '미국 달러 (USD)', unit: 1, rateKrw: null, decimals: 2 },
    EUR: { name: '유로 (EUR)', unit: 1, rateKrw: null, decimals: 2 },
    THB: { name: '태국 바트 (THB)', unit: 1, rateKrw: null, decimals: 2 },
    VND: { name: '베트남 동 (VND)', unit: 100, rateKrw: null, decimals: 0 },
    TWD: { name: '대만 달러 (TWD)', unit: 1, rateKrw: null, decimals: 2 },
    CNY: { name: '중국 위안 (CNY)', unit: 1, rateKrw: null, decimals: 2 },
    HKD: { name: '홍콩 달러 (HKD)', unit: 1, rateKrw: null, decimals: 2 },
    SGD: { name: '싱가포르 달러 (SGD)', unit: 1, rateKrw: null, decimals: 2 },
    GBP: { name: '영국 파운드 (GBP)', unit: 1, rateKrw: null, decimals: 2 },
    AUD: { name: '호주 달러 (AUD)', unit: 1, rateKrw: null, decimals: 2 },
    PHP: { name: '필리핀 페소 (PHP)', unit: 1, rateKrw: null, decimals: 2 },
    MYR: { name: '말레이시아 링깃 (MYR)', unit: 1, rateKrw: null, decimals: 2 }
  };

  var FX_DEFAULTS = {
    cashSpreadPct: 1.5,   /* 은행 현찰 살 때 스프레드(달러 기준 예시) */
    cashPreferPct: 50,    /* 환전 우대율 예시 */
    brandPct: 0.8,        /* 국제브랜드(Visa·Mastercard) 수수료 예시 */
    issuerPct: 0.3,       /* 카드사 해외서비스 수수료 예시 */
    travelPct: 0.0,       /* 수수료 면제 트래블카드 예시 */
    dccPct: 3.0           /* DCC(원화결제) 환율 가산 예시 */
  };

  /* 국가별 여행 팁 (참고용 · 최신 정보는 각국 공식 안내 확인) */
  var COUNTRIES = [
    { id: 'jp', flag: '🇯🇵', name: '일본', currency: 'JPY', tip: '팁 문화 없음. 계산서에 서비스료가 붙는 곳은 그대로 냅니다.',
      card: '카드 사용이 넓지만 소규모 식당·시장·버스는 현금(엔화)이 필요합니다.',
      vat: '소비세 10% — 면세점 즉시 면세 또는 택스 리펀(출국 시) 가능.', note: '100엔 동전·현금을 조금 챙기면 편합니다.' },
    { id: 'us', flag: '🇺🇸', name: '미국', currency: 'USD', tip: '식당 15~20%, 택시 10~15%, 호텔 베어링 $1~2 등 팁이 기본.',
      card: '카드 사용이 보편적. 결제 화면에서 팁을 직접 입력합니다.',
      vat: '판매세(sales tax)는 주마다 다르며 표시가에 별도로 붙습니다. 택스 리펀 없음.', note: '캐시 결제 시 잔돈·팁 계산에 유의하세요.' },
    { id: 'fr', flag: '🇫🇷', name: '프랑스', currency: 'EUR', tip: '서비스료(service compris)가 포함되어 있어 보통 추가 팁 없음. 소액 팁은 선택.',
      card: '카드 사용 보편적. 소액(€1~2)은 현금을 준비하면 편합니다.',
      vat: '부가세 20% — 표시에 택스 프리(Taxe Free) 매장에서 세금 환급 가능.', note: '택스 리펀 최소 구매금액·서류 규정을 매장에서 확인하세요.' },
    { id: 'it', flag: '🇮🇹', name: '이탈리아', currency: 'EUR', tip: '테이블 차지(coperto)가 있는 곳이 있음. 팁은 선택(보통 €1~2).',
      card: '도시는 카드 사용이 넓지만 소도시·시장은 현금이 필요합니다.',
      vat: '부가세 22% — Tax Free 매장에서 환급 가능.', note: '소매치기에 주의하고 가방 앞으로 메세요.' },
    { id: 'de', flag: '🇩🇪', name: '독일', currency: 'EUR', tip: '식당은 5~10% 정도 팁을 주는 편입니다.',
      card: '카드 사용이 넓지만 소액 결제는 현금인 곳이 있습니다.',
      vat: '부가세 19% — Tax Free 매장에서 환급 가능.', note: '현금을 일부 준비하면 편합니다.' },
    { id: 'th', flag: '🇹🇭', name: '태국', currency: 'THB', tip: '마사지·식당 소액 팁(20~100밧). 공항·호텔 팁은 선택.',
      card: '호텔·대형몰은 카드 가능. 노점·툭툭이는 현금만 받습니다.',
      vat: '부가세 7% — 같은 날 2,000밧 이상 구매 시 택스 리펀 가능(공항).', note: '카드 결제 시 수수료가 붙는 경우가 많습니다.' },
    { id: 'vn', flag: '🇻🇳', name: '베트남', currency: 'VND', tip: '팁 문화가 확산 중. 가이드·드라이버는 소액 팁이 관례.',
      card: '호텔·레스토랑은 카드 가능. 시장·택시는 현금(동)이 기본입니다.',
      vat: '부가세 8~10% — 택스 리펀은 일부 매장·공항에서 가능.', note: '10,000동·100,000동이 헷갈리지 않게 자릿수를 확인하세요.' },
    { id: 'tw', flag: '🇹🇼', name: '대만', currency: 'TWD', tip: '팁 문화 없음. 식당에 서비스료(10%)가 붙는 곳이 있습니다.',
      card: '카드 사용이 넓고 편의점도 카드 가능. 야시장은 현금이 편합니다.',
      vat: '판매세 5% — 같은 날 2,000 TW$ 이상 구매 시 택스 리펀 가능.', note: '중국어 간판이 많아 100·500·1000元 권종을 구분하세요.' },
    { id: 'cn', flag: '🇨🇳', name: '중국', currency: 'CNY', tip: '팁 문화 없음.',
      card: 'QR 결제(알리페이·위챗페이)가 보편적입니다. 카드 가맹 여부를 미리 확인하세요.',
      vat: '부가세 13% — 택스 리펀은 일부 매장·공항에서 가능.', note: '해외 카드·현금 사용처를 알아 두면 편합니다.' },
    { id: 'hk', flag: '🇭🇰', name: '홍콩', currency: 'HKD', tip: '식당은 서비스 차지(10%)가 붙는 곳이 있고 추가 팁은 선택입니다.',
      card: '카드·옥토퍼스 카드가 보편적입니다.',
      vat: '부가세 없음(무관세 항구).', note: '면세점보다 시내 가격이 저렴한 경우가 많습니다.' },
    { id: 'sg', flag: '🇸🇬', name: '싱가포르', currency: 'SGD', tip: '서비스 차지 10% 포함. 추가 팁은 선택.',
      card: '카드 사용 보편적.', vat: '부가세(GST) 9% — 같은 날 100 SGD 이상 구매 시 환급 가능(공항 자동화).', note: '벌금 규정(담배 반입 등)이 엄격합니다.' },
    { id: 'gb', flag: '🇬🇧', name: '영국', currency: 'GBP', tip: '식당은 10~15% 팁을 주는 편. 서비스료(service charge) 포함 시 선택.',
      card: '카드·비접촉 결제가 보편적.', vat: '부가세(VAT) 20% — Tax Free 매장에서 환급 가능.', note: '2008년 이전 면세 기준과 다르므로 구매 전 확인하세요.' },
    { id: 'au', flag: '🇦🇺', name: '호주', currency: 'AUD', tip: '팁 문화 없음. 카페 잔돈 정도는 선택.',
      card: '카드·비접촉 결제 보편적.', vat: 'GST 10% — 공항 TRS에서 같은 가게 300 AUD 이상 구매 시 환급 가능.', note: '농산물·육류 반입 규정이 엄격합니다.' },
    { id: 'ph', flag: '🇵🇭', name: '필리핀', currency: 'PHP', tip: '식당·마사지 소액 팁(20~100페소) 관례.',
      card: '호텔·대형몰 카드 가능, 교통·시장은 현금.', vat: '부가세 12% — 택스 리펀 일부 가능.', note: '현금을 넉넉히 준비하세요.' }
  ];

  /* 면세 체크리스트 (기본값 · localStorage 저장) */
  var CHECKLIST = [
    { group: '출국 전', key: 'passport', text: '여권 만료일 6개월 이상 확인' },
    { group: '출국 전', key: 'visa', text: '비자·ESTA·전자여행허가(여행 국가별) 확인' },
    { group: '출국 전', key: 'fx', text: '환율·카드 수수료 비교 후 현금 환전 금액 결정' },
    { group: '출국 전', key: 'card', text: '트래블카드·해외겸용 카드 수수료 면제 조건 확인' },
    { group: '출국 전', key: 'dcc', text: 'DCC 최종 원화 총액과 현지 통화 결제 비용 비교' },
    { group: '출국 전', key: 'allowance', text: '면세 한도 $800·술 2L/$400·담배 1보루·향수 100ml 숙지' },
    { group: '출국 전', key: 'meds', text: '상비약·처방약 반입 기준 확인(성분·수량)' },
    { group: '출국 전', key: 'esim', text: '로밍·유심(eSIM) 준비 및 데이터 요금 확인' },
    { group: '공항·면세점', key: 'receipt', text: '면세점·현지 구매 영수증 보관(가격 입증용)' },
    { group: '공항·면세점', key: 'dutyfree', text: '면세점 구입액이 $800 한도에 포함됨을 확인' },
    { group: '공항·면세점', key: 'taxfree', text: '현지 택스 프리 서류·환급 창구 위치 확인' },
    { group: '공항·면세점', key: 'liquids', text: '기내 반입 액체 100ml 규정 확인' },
    { group: '입국 전', key: 'declare', text: '면세 초과 물품은 자진신고서 작성(관세 30% 감면·최대 20만원)' },
    { group: '입국 전', key: 'aggregate', text: '여행자별 $800 초과 여부 확인 · 한 물품에 가족 한도 합산 금지' },
    { group: '입국 전', key: 'alcohol', text: '술은 병 단위 면세·초과 병 전체 과세임을 확인' },
    { group: '입국 전', key: 'tobacco', text: '담배 한 종류만 면세 · 궐련 200개비 또는 니코틴 1% 미만 용액 20ml 등' },
    { group: '입국 후', key: 'fxrate', text: '카드 명세서의 환율·수수료 확인(해외결제 수수료)' },
    { group: '입국 후', key: 'return', text: '택스 리펀 환급 수령 및 카드 취소 여부 확인' }
  ];

  /* ------------------------------------------------------------ 형식 helpers */

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : (d || 0); }
  function decimal(x, label, positive) {
    if (typeof x === 'string' && /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(x.trim())) x = Number(x);
    if (!isNum(x) || x < 0 || (positive && x === 0) || x > Number.MAX_SAFE_INTEGER)
      throw new RangeError(label + (positive ? '에 0보다 큰 수를 입력하세요.' : '에 0 이상의 수를 입력하세요.'));
    return x;
  }
  function units(x, label) {
    var n = decimal(x === undefined ? 0 : x, label, false);
    if (!Number.isSafeInteger(n)) throw new RangeError(label + '은 정수로 입력하세요.');
    return n;
  }
  function dollars(x) {
    var n = decimal(x, '가격(USD)', true);
    if (!Number.isSafeInteger(Math.round(n * 100)) || Math.round(n * 100) / 100 !== n)
      throw new RangeError('미화 가격은 센트 단위까지 입력하세요.');
    return n;
  }
  function cents(x) { return Math.round(x * 100) / 100; }
  function rate(x) {
    var n = decimal(x, '환율', true);
    if (n < 0.000001) throw new RangeError('환율은 0.000001원 이상으로 입력하세요.');
    return n;
  }
  function roundWon(x) {
    if (!isNum(x) || x < 0 || x > Number.MAX_SAFE_INTEGER) throw new RangeError('계산 가능한 금액을 초과했습니다.');
    return Math.round(x);
  }

  function formatNumber(n) {
    var v = Math.round(num(n, 0));
    var neg = v < 0 ? '-' : '';
    var s = String(Math.abs(v));
    var out = '';
    while (s.length > 3) { out = ',' + s.slice(-3) + out; s = s.slice(0, -3); }
    return neg + s + out;
  }

  function formatWon(n) { return formatNumber(n) + '원'; }

  function formatUsd(n) {
    var v = num(n, 0);
    var neg = v < 0 ? '-' : '';
    var abs = Math.abs(v);
    var rounded = Math.round(abs * 100) / 100;
    var parts = String(rounded).split('.');
    var whole = formatNumber(Number(parts[0]));
    var dec = parts[1] ? (parts[1] + '00').slice(0, 2) : '00';
    return neg + '$' + whole + '.' + dec;
  }

  function formatPercent(v, d) {
    var digits = typeof d === 'number' ? d : 2;
    var p = num(v, 0) * 100;
    var s = p.toFixed(digits);
    if (digits > 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s + '%';
  }

  function findById(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* ------------------------------------------------------------ ① 면세·관세 */

  function categoryById(id) { return findById(GENERAL_CATEGORIES, id) || GENERAL_CATEGORIES[0]; }
  function alcoholKindById(id) { return findById(ALCOHOL_KINDS, id) || ALCOHOL_KINDS[0]; }
  function tobaccoKindById(id) { return findById(TOBACCO_KINDS, id) || TOBACCO_KINDS[0]; }

  /* 고급 시계·가방 / 보석·귀금속: 기준액 이하 15%, 초과분은 정액 + 45% */
  function tieredTax(taxableKrw, cat) {
    if (taxableKrw <= 0) return 0;
    if (taxableKrw <= cat.thresholdKrw) return taxableKrw * cat.lowRate;
    return cat.baseKrw + (taxableKrw - cat.thresholdKrw) * cat.rate;
  }

  function itemTaxKrw(item, taxableUsd, usdKrw) {
    usdKrw = rate(usdKrw);
    var cat = categoryById(item.category);
    var qty = Math.max(1, Math.round(num(item.qty, 1)));
    var unitTaxableUsd = taxableUsd / qty;
    var unitTaxableKrw = unitTaxableUsd * usdKrw;
    var unitTax;
    if (cat.tiered) unitTax = tieredTax(unitTaxableKrw, cat);
    else unitTax = unitTaxableKrw * cat.rate;
    return { cat: cat, tax: unitTax * qty, rate: unitTaxableKrw > 0 ? (unitTax / unitTaxableKrw) : cat.rate };
  }

  function generalCalc(items, usdKrw) {
    usdKrw = rate(usdKrw);
    if (items != null && !Array.isArray(items)) throw new RangeError('물품 목록을 확인하세요.');
    var list = [];
    for (var i = 0; i < (items || []).length; i++) {
      var it = items[i] || {};
      var qty = units(it.qty === undefined ? 1 : it.qty, '일반 물품 수량');
      if (!qty) throw new RangeError('물품 수량을 입력하거나 행을 삭제하세요.');
      var price = dollars(it.priceUsd);
      var valueUsd = dollars(cents(price * qty));
      if (!findById(GENERAL_CATEGORIES, it.category || 'general')) throw new RangeError('물품 분류를 확인하세요.');
      var cat = categoryById(it.category);
      list.push({ domestic: it.domestic === true, name: String(it.name || cat.short || ''), category: cat.id, cat: cat, qty: qty, priceUsd: price, valueUsd: valueUsd, allocUsd: 0, taxableUsd: 0, taxKrw: 0 });
    }
    var totalUsd = 0;
    for (var j = 0; j < list.length; j++) totalUsd = cents(totalUsd + list[j].valueUsd);

    /* 고시 제18조②. 해당 내국물품 우선, 같은 그룹에서 고세율 구간 우선.
       같은 단가의 복수 품목에는 구간별 공제액을 균등 배분한 추정치. */
    var portions = [];
    list.forEach(function (it) {
      var cat = it.cat;
      var high = cat.tiered ? Math.max(0, it.valueUsd - cat.thresholdKrw * it.qty / usdKrw) : 0;
      if (high > 0) portions.push({ it: it, amount: high, r: cat.rate });
      portions.push({ it: it, amount: it.valueUsd - high, r: cat.lowRate || cat.rate });
    });
    portions.sort(function (a,b) {
      return Number(b.it.domestic) - Number(a.it.domestic) || b.r - a.r;
    });
    var remaining = BASIS.freeAllowanceUsd;
    portions.forEach(function (part) {
      var used = Math.min(remaining, part.amount);
      part.it.allocUsd += used;
      remaining -= used;
    });
    list.forEach(function (it) {
      it.taxableUsd = totalUsd <= BASIS.freeAllowanceUsd ? 0 : Math.max(0, it.valueUsd - it.allocUsd);
      if (it.taxableUsd < 1e-9) it.taxableUsd = 0;
      // Eliminate sub-cent subtraction noise while keeping genuine split-band fractions.
      if (Math.abs(it.taxableUsd - cents(it.taxableUsd)) < 1e-9) it.taxableUsd = cents(it.taxableUsd);
    });
    roundWon(totalUsd * usdKrw);
    var taxTotal = 0;
    for (var m = 0; m < list.length; m++) {
      var t = itemTaxKrw(list[m], list[m].taxableUsd, usdKrw);
      list[m].taxKrw = t.tax;
      list[m].effRate = t.rate;
      taxTotal += t.tax;
    }
    return {
      items: list,
      totalUsd: totalUsd,
      allowanceUsedUsd: Math.min(totalUsd, BASIS.freeAllowanceUsd),
      remainingAllowanceUsd: Math.max(0, cents(BASIS.freeAllowanceUsd - totalUsd)),
      taxableUsd: Math.max(0, cents(totalUsd - BASIS.freeAllowanceUsd)),
      taxKrw: taxTotal,
      exempt: totalUsd <= BASIS.freeAllowanceUsd
    };
  }

  function effectiveRate(pct, fallback) {
    if (pct === undefined) return fallback;
    return decimal(pct, '적용 관세율(%)', false) / 100;
  }

  function alcoholBottleTax(kind, priceUsd, ml, usdKrw, dutyPct) {
    usdKrw = rate(usdKrw);
    if (!findById(ALCOHOL_KINDS,kind)) throw new RangeError('술 종류를 선택하세요.');
    var k = alcoholKindById(kind);
    priceUsd = dollars(priceUsd);
    ml = decimal(ml, '병당 용량', true);
    var P = priceUsd * usdKrw;
    var duty = P * effectiveRate(dutyPct, k.dutyRate);
    var excise = k.specificPerL ? (ml / 1000) * k.specificPerL : (P + duty) * k.exciseRate;
    var edu = excise * k.eduRate;
    var vat = (P + duty + excise + edu) * 0.10;
    return { duty: duty, excise: excise, edu: edu, vat: vat, total: duty + excise + edu + vat };
  }

  function alcoholCalc(input, usdKrw, adult) {
    var inp = input || {};
    usdKrw = rate(usdKrw);
    var qty = units(inp.bottles, '술 병 수');
    var kind = alcoholKindById(inp.kind);
    if (!qty) return { bottles: 0, totalMl: 0, totalUsd: 0, freeBottles: 0, taxableBottles: 0, taxableUsd: 0, duty: 0, excise: 0, edu: 0, vat: 0, taxKrw: 0, kind: kind.id, exempt: true, limitBroken: false };
    if (!findById(ALCOHOL_KINDS,inp.kind)) throw new RangeError('술 종류를 선택하거나 병 수를 0으로 설정하세요.');
    var ml = decimal(inp.mlPerBottle, '술 병당 용량', true);
    var price = dollars(inp.priceUsd);
    var totalMl = ml * qty, totalUsd = cents(price * qty);
    var freeBottles = adult ? Math.min(qty, Math.floor(BASIS.alcoholLimitMl / ml),
        Math.floor(BASIS.alcoholLimitUsd * 100 / Math.round(price * 100))) : 0;
    var taxableBottles = qty - freeBottles;
    var taxableUsd = cents(taxableBottles * price);
    var per = alcoholBottleTax(kind.id, price, ml, usdKrw, inp.dutyPct);
    return {
      kind: kind.id,
      bottles: qty,
      totalMl: totalMl,
      totalUsd: totalUsd,
      freeBottles: freeBottles,
      taxableBottles: taxableBottles,
      taxableUsd: taxableUsd,
      dutyRate: effectiveRate(inp.dutyPct, kind.dutyRate),
      duty: per.duty * taxableBottles,
      excise: per.excise * taxableBottles,
      edu: per.edu * taxableBottles,
      vat: per.vat * taxableBottles,
      taxKrw: per.total * taxableBottles,
      exempt: taxableBottles === 0,
      limitBroken: totalMl > BASIS.alcoholLimitMl || totalUsd > BASIS.alcoholLimitUsd,
      adultBlocked: !adult
    };
  }

  function tobaccoCalc(input, usdKrw, adult) {
    var inp = input || {};
    var kind = tobaccoKindById(inp.kind);
    usdKrw = rate(usdKrw);
    var count = kind.id === 'liquid' ? decimal(inp.count, '액상 용량', false) : units(inp.count, '담배 수량');
    if (!count) {
      if (Number(inp.priceUsd) > 0) throw new RangeError('담배 수량을 입력하세요.');
      return { kind: kind.id, count: 0, freeCount: 0, taxableCount: 0, taxableUsd: 0, duty: 0, excise: 0, vat: 0, tobaccoTax: 0, localEdu: 0, taxKrw: 0, exempt: true, limit: kind.limit };
    }
    if (!findById(TOBACCO_KINDS,inp.kind)) throw new RangeError('담배 종류를 선택하세요.');
    var priceUsd = dollars(inp.priceUsd);
    if (kind.id === 'liquid') {
      if (decimal(inp.nicotinePct, '니코틴 농도(%)', true) >= 1)
        throw new RangeError('니코틴 1% 이상은 통관 요건을 세관에 확인하세요. 자동 면세 판정을 중단합니다.');
      if (inp.synthetic !== true && inp.synthetic !== false) throw new RangeError('니코틴 원료를 선택하세요.');
    }
    if (inp.synthetic && kind.id === 'liquid' && (Date.now() < Date.parse('2026-04-24T00:00:00+09:00') || Date.now() >= Date.parse('2028-04-24T00:00:00+09:00')))
      throw new RangeError('합성니코틴 한시 세율 적용 기간 밖입니다. 현행 기준을 확인하세요.');
    var factor = kind.id === 'liquid' && inp.synthetic === true ? 0.5 : 1;
    var freeCount = 0;
    if (adult) freeCount = Math.min(count, kind.limit);
    var taxableCount = Math.max(0, count - freeCount);
    var taxableUsd = priceUsd * (taxableCount / count);
    var P = taxableUsd * usdKrw;
    var dutyRate = effectiveRate(inp.dutyPct, BASIS.tobaccoDutyRate);
    var duty = P * dutyRate;
    var excise = (taxableCount / kind.per) * kind.excise * factor;
    var tobaccoTax = (taxableCount / kind.per) * kind.tobaccoTax * factor;
    var localEdu = tobaccoTax * BASIS.tobaccoLocalEduRate;
    var vat = (P + duty + excise) * 0.10;
    return {
      kind: kind.id,
      count: count, dutyRate: dutyRate, totalUsd: priceUsd, synthetic: factor === 0.5,
      freeCount: freeCount,
      taxableCount: taxableCount,
      taxableUsd: taxableUsd,
      duty: duty,
      excise: excise,
      vat: vat,
      tobaccoTax: tobaccoTax,
      localEdu: localEdu,
      taxKrw: duty + excise + vat + tobaccoTax + localEdu,
      exempt: taxableCount <= 0,
      limit: kind.limit,
      adultBlocked: !adult
    };
  }

  function perfumeCalc(input, usdKrw) {
    var inp = input || {};
    usdKrw = rate(usdKrw);
    var qty = units(inp.bottles, '향수 병 수');
    var ml = qty ? decimal(inp.mlPerBottle, '향수 병당 용량', true) : 0;
    var price = qty ? dollars(inp.priceUsd) : 0;
    var free = qty ? Math.min(qty, Math.floor(BASIS.perfumeLimitMl / ml)) : 0;
    var taxableUsd = cents((qty - free) * price);
    var exempt = qty === free;
    return {
      bottles: qty, freeBottles: free, taxableBottles: qty - free,
      totalMl: ml * qty, totalUsd: cents(qty * price), taxableUsd: taxableUsd,
      taxKrw: taxableUsd * usdKrw * PERFUME_RATE,
      exempt: exempt
    };
  }

  /**
   * 면세 한도·예상 관세 종합 계산.
   * input: { usdKrw, adult, items:[{category,name,priceUsd,qty}],
   *          alcohol:{kind,mlPerBottle,priceUsd,bottles}, tobacco:{kind,count,priceUsd},
   *          perfume:{mlPerBottle,priceUsd,bottles} }
   */
  function dutyFreeCalc(input) {
    var inp = input || {};
    var usdKrw = rate(inp.usdKrw);
    if (inp.adult !== undefined && typeof inp.adult !== 'boolean') throw new RangeError('연령 조건을 확인하세요.');
    var adult = inp.adult !== false;
    var general = generalCalc(inp.items, usdKrw);
    var alcohol = alcoholCalc(inp.alcohol, usdKrw, adult);
    var tobacco = tobaccoCalc(inp.tobacco, usdKrw, adult);
    var perfume = perfumeCalc(inp.perfume, usdKrw);

    var taxBefore = roundWon(general.taxKrw + alcohol.taxKrw + tobacco.taxKrw + perfume.taxKrw);
    /* 자진신고 감면: 관세(간이세율 산출 세액 포함)의 30%, 1인당 20만원 한도 */
    var discountBase = Math.round(general.taxKrw + perfume.taxKrw + alcohol.duty + tobacco.duty);
    var discount = Math.round(Math.min(discountBase * BASIS.autoDiscountRate, BASIS.autoDiscountCapKrw));
    if (taxBefore <= 0) discount = 0;
    var declared = Math.max(0, taxBefore - discount);
    var undeclared = Math.round(taxBefore * (1 + BASIS.undeclaredPenaltyRate));
    var repeat = roundWon(taxBefore * (1 + BASIS.repeatPenaltyRate));

    var warnings = ['일반 여행자 1명 기준 추정입니다. 면세 한도 이내라도 제한·검역 물품은 신고가 필요할 수 있습니다.'];
    if (general.items.some(function (it) { return ['clothing','fur','antler'].indexOf(it.category) >= 0; }))
      warnings.push('18·19·21%는 기본관세율 10% 이상이며 개별소비세가 과세되지 않는 해당 품목에 한합니다.');
    if (general.items.some(function (it) { return it.cat.tiered; }))
      warnings.push('고급품의 복수 수량·혼합 세율 공제는 구간별 배분 추정입니다. 개별 품목은 세관 판정을 확인하세요.');
    if (alcohol.taxableBottles || tobacco.taxableCount)
      warnings.push('주류·담배는 입력 또는 예시 관세율로 추정하며 감면 후 연동 세목 재산정·절사·부담금은 제외했습니다.');
    if (tobacco.synthetic) warnings.push('합성니코틴은 2026-12-31 기준 개별소비세·담배소비세에 한시 50% 세율을 가정했습니다.');
    if (!adult && ((alcohol.bottles > 0) || (tobacco.count > 0))) {
      warnings.push('출생연도 기준 19세 미만은 술·담배 면세가 없습니다. 반입 가능 여부를 세관에 확인하세요.');
    }
    if (alcohol.limitBroken && alcohol.taxableBottles > 0) {
      warnings.push('술 관세율 ' + formatPercent(alcohol.dutyRate) + ' 가정. 술은 면세 범위(2L·$400)를 넘으면 병 단위로 면세 범위 안의 병만 면세되고, 나머지 병은 전체 가격에 과세됩니다.');
    }
    if (tobacco.taxableCount > 0) {
      warnings.push('담배는 간이세율이 아니라 관세 ' + formatPercent(tobacco.dutyRate) + ' + 개별소비세·담배소비세·지방교육세·부가가치세가 각각 붙습니다.');
    }
    if (general.taxableUsd > 0) {
      warnings.push('일반 물품은 합계에서 $800을 공제한 뒤 품목별 간이세율(15~47%)을 적용합니다. 입국장 면세점·인도장의 해당 내국물품을 먼저 공제하고 고세율 순으로 추정합니다.');
    }
    if (perfume.taxableUsd > 0) {
      warnings.push('향수는 동일 규격의 병 단위로 추정합니다. 초과 ' + perfume.taxableBottles + '병은 병당 전액에 15%를 가정했습니다.');
    }

    var qualifies = general.exempt && alcohol.exempt && tobacco.exempt && perfume.exempt;
    var headline = qualifies ? '면세 한도 이내' : (declared > 0 ? '자진신고 예상 세액 ' + formatWon(declared) : '과세 대상');

    return {
      usdKrw: usdKrw,
      adult: adult,
      general: general,
      alcohol: alcohol,
      tobacco: tobacco,
      perfume: perfume,
      totalGoodsUsd: general.totalUsd,
      taxBefore: taxBefore,
      discountBase: discountBase,
      discount: discount,
      declared: declared,
      undeclared: undeclared,
      repeat: repeat,
      penaltyAvoided: undeclared - declared,
      warnings: warnings,
      qualifies: qualifies,
      headline: headline
    };
  }

  /* ------------------------------------------------------------ ② 환전·카드 */

  function currencyById(code) { return CURRENCIES[code] || CURRENCIES.JPY; }

  // Convert decimal inputs to the same integer scale before half-up won rounding.
  // Avoid 0.5 boundaries drifting below the tie due to binary multiplication.
  function fxWon(values, unit, fallback) {
    if (typeof BigInt !== 'function') return fallback.map(roundWon);
    var nums = values.map(function (v) {
      var parts = String(v).split('e'), digits = parts[0].split('.');
      return { n: BigInt(digits.join('')), places: (digits[1] || '').length - Number(parts[1] || 0) };
    });
    var places = Math.max.apply(null, [0].concat(nums.map(function (v) { return v.places; })));
    function ten(n) { return BigInt('1' + '0'.repeat(n)); }
    var scale = ten(places), h = BigInt(100) * scale;
    var v = nums.map(function (x) { return x.n * ten(places - x.places); });
    var product = v[0] * v[1], divisor = scale * scale * BigInt(unit);
    function cost(extra, denom) {
      var d = divisor * denom;
      return roundWon(Number((product * (denom + extra) + d / BigInt(2)) / d));
    }
    return [cost(BigInt(0), BigInt(1)), cost(v[2] * (h - v[3]), h * h),
            cost(v[4] + v[5], h), cost(v[6], h), cost(v[7], h)];
  }

  function fxCompare(input) {
    var inp = input || {};
    var code = inp.currency === undefined ? 'JPY' : inp.currency;
    if (typeof code !== 'string' || !Object.prototype.hasOwnProperty.call(CURRENCIES,code)) throw new RangeError('지원 통화를 선택하세요.');
    var cur = CURRENCIES[code];
    var ratePerUnit = rate(inp.rateKrw);
    var amount = decimal(inp.amount, '결제 금액', true);
    var ratePerOne = ratePerUnit / cur.unit;
    var baseKrw = amount * ratePerUnit / cur.unit;
    if (!Number.isFinite(baseKrw) || baseKrw <= 0) throw new RangeError('원화 환산액을 확인하세요.');
    function fee(k) {
      var x = inp[k] === undefined ? FX_DEFAULTS[k] : inp[k];
      return decimal(x, '수수료율·우대율', false);
    }
    var cashSpread = fee('cashSpreadPct'), cashPrefer = fee('cashPreferPct');
    if (cashPrefer > 100) throw new RangeError('우대율은 100% 이하여야 합니다.');
    var brand = fee('brandPct'), issuer = fee('issuerPct'), travel = fee('travelPct');
    var quoted = inp.dccTotalKrw !== undefined;
    var total = quoted ? decimal(inp.dccTotalKrw, 'DCC 최종 결제액', true) : null;
    if (quoted && !Number.isSafeInteger(total)) throw new RangeError('DCC 최종 결제액은 원 단위 정수로 입력하세요.');
    var dcc = quoted ? (total / baseKrw - 1) * 100 : fee('dccPct');

    var cashFeePct = cashSpread * (1 - cashPrefer / 100);
    var cardFeePct = brand + issuer;
    var travelFeePct = travel;

    var cashKrw = baseKrw * (100 + cashFeePct) / 100;
    var cardKrw = baseKrw * (100 + cardFeePct) / 100;
    var travelKrw = baseKrw * (100 + travelFeePct) / 100;
    var dccKrw = quoted ? total : baseKrw * (100 + dcc) / 100;

    var methods = [
      { key: 'cash', label: '현금 환전', krw: cashKrw, feePct: cashFeePct, feeKrw: cashKrw - baseKrw, note: '은행 현찰 스프레드 ' + cashSpread + '% × (1 − 우대 ' + cashPrefer + '%)' },
      { key: 'card', label: '일반 해외결제 카드', krw: cardKrw, feePct: cardFeePct, feeKrw: cardKrw - baseKrw, note: '국제브랜드 ' + brand + '% + 카드사 ' + issuer + '%' },
      { key: 'travel', label: '트래블카드', krw: travelKrw, feePct: travelFeePct, feeKrw: travelKrw - baseKrw, note: '트래블카드 수수료 ' + travel + '%' },
      { key: 'dcc', label: 'DCC (원화결제)', krw: dccKrw, feePct: dcc, feeKrw: dccKrw - baseKrw, note: quoted ? '입력한 최종 원화 총액 · 가산율 미적용' : '원화 총비용 가산율 ' + dcc + '%' }
    ];

    // Compare displayed won, so ties and differences agree with the table.
    var paid = fxWon([amount,ratePerUnit,cashSpread,cashPrefer,brand,issuer,travel,quoted ? 0 : dcc],
                     cur.unit,[baseKrw,cashKrw,cardKrw,travelKrw,dccKrw]);
    if (!paid[0]) throw new RangeError('원화 환산액이 반올림하면 0원입니다. 금액과 단위를 확인하세요.');
    if (quoted) paid[4] = total;
    methods.forEach(function (m,i) {
      m.rawKrw = m.krw;
      m.krw = paid[i+1];
      m.feeKrw = m.diffFromBase = m.krw - paid[0];
    });
    var best = methods.reduce(function (a,b) { return b.krw < a.krw ? b : a; });
    var winners = methods.filter(function (m) {
      m.diffFromBest = m.krw - best.krw;
      m.isBest = m.diffFromBest === 0;
      return m.isBest;
    });
    var dccLoss = methods[3].diffFromBest;
    var bestLabel = winners.map(function (m) { return m.label; }).join(' · ');
    var summary = (winners.length > 1 ? '공동 최저 ' : '최저 ') + bestLabel + ' ' + formatWon(best.krw);
    if (dccLoss > 0) summary += ' · DCC 대비 ' + formatWon(dccLoss) + ' 절약';
    return {
      winners: winners, bestLabel: bestLabel, baseWon: paid[0], dccTotalKrw: total,
      currency: code,
      currencyName: cur.name,
      unit: cur.unit,
      amount: amount,
      rateKrw: ratePerUnit,
      ratePerOne: ratePerOne,
      baseKrw: baseKrw,
      best: best,
      dccLoss: dccLoss,
      dccLossPct: dccLoss / baseKrw, dccOverBestPct: dccLoss / best.krw,
      methods: methods,
      headline: summary
    };
  }

  /* ------------------------------------------------------------ ③ 체크리스트·장바구니 */

  function cartUsd(items) {
    var list = [];
    var totalUsd = 0;
    for (var i = 0; i < (items || []).length; i++) {
      var it = items[i] || {};
      var usd = Math.max(0, num(it.usd, 0));
      if (usd <= 0) continue;
      list.push({ name: String(it.name || '물품'), usd: usd, sourceIndex: i });
      totalUsd = cents(totalUsd + usd);
    }

    return {
      items: list,
      totalUsd: totalUsd,
      totalKrw: null,
      remainingUsd: Math.max(0, cents(BASIS.freeAllowanceUsd - totalUsd)),
      overUsd: Math.max(0, cents(totalUsd - BASIS.freeAllowanceUsd)),
      overKrw: null
    };
  }

  function cartTotal(items, usdKrw) {
    var conversion = rate(usdKrw), result = cartUsd(items);
    result.totalKrw = result.totalUsd * conversion;
    result.overKrw = result.overUsd * conversion;
    roundWon(result.totalKrw);
    return result;
  }

  function countryById(id) {
    for (var i = 0; i < COUNTRIES.length; i++) if (COUNTRIES[i].id === id) return COUNTRIES[i];
    return COUNTRIES[0];
  }

  var api = {
    BASIS: BASIS,
    GENERAL_CATEGORIES: GENERAL_CATEGORIES,
    ALCOHOL_KINDS: ALCOHOL_KINDS,
    TOBACCO_KINDS: TOBACCO_KINDS,
    PERFUME_RATE: PERFUME_RATE,
    CURRENCIES: CURRENCIES,
    FX_DEFAULTS: FX_DEFAULTS,
    RATE_DATE: RATE_DATE,
    RATE_SOURCE: RATE_SOURCE,
    COUNTRIES: COUNTRIES,
    CHECKLIST: CHECKLIST,
    formatNumber: formatNumber,
    formatWon: formatWon,
    formatUsd: formatUsd,
    formatPercent: formatPercent,
    categoryById: categoryById,
    alcoholKindById: alcoholKindById,
    tobaccoKindById: tobaccoKindById,
    currencyById: currencyById,
    countryById: countryById,
    tieredTax: tieredTax,
    generalCalc: generalCalc,
    alcoholBottleTax: alcoholBottleTax,
    alcoholCalc: alcoholCalc,
    tobaccoCalc: tobaccoCalc,
    perfumeCalc: perfumeCalc,
    dutyFreeCalc: dutyFreeCalc,
    fxCompare: fxCompare,
    cartUsd: cartUsd, cartTotal: cartTotal
  };

  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.TravelDutyCalc = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
