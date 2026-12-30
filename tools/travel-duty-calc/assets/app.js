/*!
 * 해외여행 면세 한도 · 환율·카드 수수료 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.TravelDutyCalc;
  if (!C) { return; }

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function setText(id, text) { var el = $(id); if (el) el.textContent = text; }
  function setHTML(id, html) { var el = $(id); if (el) el.innerHTML = html; }
  function val(id) { var el = $(id); return el ? String(el.value) : ''; }
  function numVal(id) { var n = Number(String(val(id)).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; }
  function checked(id) { var el = $(id); return !!(el && el.checked); }
  function setInputValue(id, v) { var el = $(id); if (el) el.value = v; }
  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }
  function won(n) { return C.formatWon(n); }
  function usd(n) { return C.formatUsd(n); }
  function pct(v, d) { return C.formatPercent(v, typeof d === 'number' ? d : 2); }

  /* 앱인토스 포팅 훅: 사이트에서는 window.ZenithAIT·ZenithTrack이 없으므로 아무 일도 하지 않는다. */
  var touched = { duty: false, fx: false, check: false };
  function panelVisible(id) { var el = $(id); return !!(el && !el.hidden); }
  function AIT(slot, title, headline, metrics) {
    try {
      if (window.ZenithAIT && window.ZenithAIT.capture) {
        window.ZenithAIT.capture({ slot: slot, title: title, headline: headline, metrics: metrics });
      }
      if (window.ZenithTrack && window.ZenithTrack.calcComplete) {
        window.ZenithTrack.calcComplete(slot);
      }
    } catch (e) { /* 저장·분석 실패는 화면에 영향을 주지 않는다 */ }
  }

  /* ------------------------------------------------------------ 기본값·상태 */

  var DUTY_DEFAULTS = {
    'td-usd': '1330', 'td-alc-kind': 'whisky', 'td-alc-ml': '700', 'td-alc-price': '300', 'td-alc-bottles': '1',
    'td-tob-kind': '', 'td-tob-count': '0', 'td-tob-price': '0',
    'td-perf-ml': '50', 'td-perf-price': '80', 'td-perf-bottles': '1'
  };
  var DEFAULT_ITEMS = [
    { category: 'clothing', name: '의류·신발', priceUsd: 400, qty: 1 },
    { category: 'general', name: '화장품·잡화', priceUsd: 450, qty: 1 }
  ];
  var FX_DEFAULT = {
    'fx-currency': 'JPY', 'fx-amount': '100000', 'fx-rate': '818.35',
    'fx-cash-spread': '1.5', 'fx-cash-prefer': '50', 'fx-brand': '0.8', 'fx-issuer': '0.3', 'fx-travel': '0', 'fx-dcc': '3'
  };
  var state = { items: DEFAULT_ITEMS.map(function (it) { return { category: it.category, name: it.name, priceUsd: it.priceUsd, qty: it.qty }; }) };

  function catOptions(selected) {
    return C.GENERAL_CATEGORIES.map(function (c) {
      return '<option value="' + c.id + '"' + (c.id === selected ? ' selected' : '') + '>' + esc(c.short) + '</option>';
    }).join('');
  }

  function renderItemRows() {
    var host = $('td-items');
    if (!host) return;
    if (!state.items.length) {
      host.innerHTML = '<p class="item-empty">물품이 없습니다. 아래에서 분류를 고르고 추가하세요. ($800 기본면세만 적용)</p>';
      return;
    }
    host.innerHTML = state.items.map(function (it, idx) {
      return '<div class="item-row" data-idx="' + idx + '">' +
        '<div class="field item-name"><label for="td-item-name-' + idx + '">물품 이름</label>' +
        '<input id="td-item-name-' + idx + '" type="text" data-field="name" value="' + esc(it.name) + '" autocomplete="off"></div>' +
        '<div class="field"><label for="td-item-cat-' + idx + '">분류 · 간이세율</label>' +
        '<select id="td-item-cat-' + idx + '" data-field="category">' + catOptions(it.category) + '</select></div>' +
        '<div class="field"><label for="td-item-price-' + idx + '">가격 ($)</label>' +
        '<input id="td-item-price-' + idx + '" type="number" inputmode="decimal" min="0" step="1" data-field="priceUsd" value="' + esc(it.priceUsd) + '" autocomplete="off"></div>' +
        '<div class="field"><label for="td-item-qty-' + idx + '">수량</label>' +
        '<input id="td-item-qty-' + idx + '" type="number" inputmode="numeric" min="1" step="1" data-field="qty" value="' + esc(it.qty) + '" autocomplete="off"></div>' +
        '<button type="button" class="item-remove" data-remove="' + idx + '" aria-label="' + esc(it.name) + ' 삭제">삭제</button>' +
        '</div>';
    }).join('');
  }

  function readDutyInput() {
    return {
      usdKrw: numVal('td-usd') || C.BASIS.defaultUsdKrw,
      adult: checked('td-adult'),
      items: state.items,
      alcohol: { kind: val('td-alc-kind'), mlPerBottle: numVal('td-alc-ml'), priceUsd: numVal('td-alc-price'), bottles: numVal('td-alc-bottles') },
      tobacco: { kind: val('td-tob-kind'), count: numVal('td-tob-count'), priceUsd: numVal('td-tob-price') },
      perfume: { mlPerBottle: numVal('td-perf-ml'), priceUsd: numVal('td-perf-price'), bottles: numVal('td-perf-bottles') }
    };
  }

  function dutyDetailText(r) {
    var parts = [];
    parts.push('일반 물품 ' + usd(r.general.totalUsd) + (r.general.totalUsd > 800 ? ' → $800 공제 후 과세 ' + usd(r.general.taxableUsd) : ' → 기본면세 $800 이내'));
    if (r.alcohol.bottles > 0) {
      parts.push('술 ' + r.alcohol.bottles + '병(' + r.alcohol.totalMl + 'ml·' + usd(r.alcohol.totalUsd) + ') ' + (r.alcohol.taxableBottles === 0 ? '면세' : r.alcohol.taxableBottles + '병 과세'));
    }
    if (r.tobacco.count > 0) {
      parts.push('담배 ' + r.tobacco.count + (C.tobaccoKindById(r.tobacco.kind).unit) + ' ' + (r.tobacco.taxableCount === 0 ? '면세' : r.tobacco.taxableCount + ' 과세'));
    }
    if (r.perfume.bottles > 0) {
      parts.push('향수 ' + r.perfume.totalMl + 'ml ' + (r.perfume.exempt ? '면세' : '과세'));
    }
    return parts.join(' · ');
  }

  function dutyNextText(r) {
    if (r.taxBefore <= 0) return '면세 범위 안입니다. 면세점·현지 구매 영수증만 보관하면 됩니다.';
    return '자진신고하면 ' + won(r.discount) + ' 감면(관세의 30%·최대 20만원) → 미신고 시 ' + won(r.undeclared) + '보다 ' + won(r.penaltyAvoided) + ' 가볍습니다.';
  }

  function dutyBreakdownRows(r) {
    var rows = [];
    r.general.items.forEach(function (it) {
      var alloc = it.allocUsd > 0 ? '−' + usd(it.allocUsd) : '–';
      rows.push([
        esc(it.name) + ' <small>(' + esc(it.cat.short) + ' · ' + it.qty + '개)</small>',
        usd(it.valueUsd),
        alloc,
        it.taxableUsd > 0 ? usd(it.taxableUsd) : '–',
        it.taxableUsd > 0 ? pct(it.effRate, 1) + ' 간이' : '면세',
        it.taxKrw > 0 ? won(it.taxKrw) : '0원'
      ]);
    });
    if (r.alcohol.bottles > 0) {
      var ak = C.alcoholKindById(r.alcohol.kind);
      rows.push([
        '술 · ' + esc(ak.label) + ' <small>(' + r.alcohol.bottles + '병 · ' + r.alcohol.totalMl + 'ml)</small>',
        usd(r.alcohol.totalUsd),
        r.alcohol.freeBottles > 0 ? r.alcohol.freeBottles + '병 면세' : '–',
        r.alcohol.taxableBottles > 0 ? usd(r.alcohol.taxableUsd) : '–',
        r.alcohol.taxableBottles > 0 ? '관세+주세+교육세+부가세' : '면세',
        r.alcohol.taxKrw > 0 ? won(r.alcohol.taxKrw) : '0원'
      ]);
    }
    if (r.tobacco.count > 0) {
      var tk = C.tobaccoKindById(r.tobacco.kind);
      rows.push([
        '담배 · ' + esc(tk.label) + ' <small>(' + r.tobacco.count + tk.unit + ')</small>',
        usd(r.tobacco.count > 0 ? (r.tobacco.taxableUsd / r.tobacco.taxableCount) * r.tobacco.count : 0),
        r.tobacco.freeCount > 0 ? r.tobacco.freeCount + tk.unit + ' 면세' : '–',
        r.tobacco.taxableCount > 0 ? usd(r.tobacco.taxableUsd) : '–',
        r.tobacco.taxableCount > 0 ? '관세 40%+개소세+담배소비세' : '면세',
        r.tobacco.taxKrw > 0 ? won(r.tobacco.taxKrw) : '0원'
      ]);
    }
    if (r.perfume.bottles > 0) {
      rows.push([
        '향수 <small>(' + r.perfume.bottles + '병 · ' + r.perfume.totalMl + 'ml)</small>',
        usd(r.perfume.totalUsd),
        r.perfume.exempt ? usd(r.perfume.totalUsd) : '–',
        r.perfume.taxableUsd > 0 ? usd(r.perfume.taxableUsd) : '–',
        r.perfume.exempt ? '면세' : '15% 간이',
        r.perfume.taxKrw > 0 ? won(r.perfume.taxKrw) : '0원'
      ]);
    }
    if (!rows.length) return '<tr><td colspan="6" data-label="안내">물품을 추가하면 품목별 계산 내역을 보여 줍니다.</td></tr>';
    return rows.map(function (cells) {
      return '<tr>' + cells.map(function (cell, i) {
        return i === 0 ? '<th scope="row">' + cell + '</th>' : '<td data-label="' + ['', '취득가', '면세 공제', '과세가', '세율', '세액'][i] + '">' + cell + '</td>';
      }).join('') + '</tr>';
    }).join('');
  }

  function dutyCompareRows(r) {
    return [
      ['자진신고', won(r.taxBefore), '−' + won(r.discount), won(r.declared), '관세 30% 감면(최대 20만원)'],
      ['미신고 적발', won(r.taxBefore), '+' + won(r.undeclared - r.taxBefore), won(r.undeclared), '가산세 40%'],
      ['반복 미신고(2년 내 2회 이상)', won(r.taxBefore), '+' + won(r.repeat - r.taxBefore), won(r.repeat), '가산세 60%']
    ].map(function (row) {
      return '<tr><th scope="row">' + row[0] + '</th><td data-label="세액">' + row[1] + '</td><td data-label="감면·가산세">' + row[2] + '</td><td data-label="최종 납부액"><b>' + row[3] + '</b></td><td data-label="근거">' + row[4] + '</td></tr>';
    }).join('');
  }

  function buildDutyCopy(r) {
    var lines = [];
    lines.push('[해외여행 면세 한도 계산]');
    lines.push('환율: 1달러 = ' + C.formatNumber(r.usdKrw) + '원 (' + C.BASIS.referenceDate + ' 기준, 직접 입력)');
    lines.push('• 일반 물품 합계: ' + usd(r.general.totalUsd) + ' (기본면세 $800 · 과세 대상 ' + usd(r.general.taxableUsd) + ')');
    if (r.alcohol.bottles > 0) lines.push('• 술: ' + C.alcoholKindById(r.alcohol.kind).label + ' ' + r.alcohol.totalMl + 'ml ' + usd(r.alcohol.totalUsd) + ' → ' + (r.alcohol.taxableBottles === 0 ? '면세' : r.alcohol.taxableBottles + '병 과세'));
    if (r.tobacco.count > 0) lines.push('• 담배: ' + C.tobaccoKindById(r.tobacco.kind).label + ' ' + r.tobacco.count + '개비/ml → ' + (r.tobacco.taxableCount === 0 ? '면세' : r.tobacco.taxableCount + ' 과세'));
    if (r.perfume.bottles > 0) lines.push('• 향수: ' + r.perfume.totalMl + 'ml ' + usd(r.perfume.totalUsd) + ' → ' + (r.perfume.exempt ? '면세' : '과세'));
    lines.push('• 세액 합계(감면 전): ' + won(r.taxBefore));
    lines.push('• 자진신고 감면(관세 30%·최대 20만원): −' + won(r.discount));
    lines.push('• 자진신고 예상 납부액: ' + won(r.declared));
    lines.push('• 미신고 가산세 40%: ' + won(r.undeclared) + ' / 반복 60%: ' + won(r.repeat));
    lines.push('※ 참고용 추정입니다. 실제 세액은 관세청 여행자 휴대품 예상세액 조회와 세관 고지서로 확인하세요.');
    return lines.join('\n');
  }

  function renderDuty() {
    var r = C.dutyFreeCalc(readDutyInput());
    setTag('td-verdict', r.qualifies ? '면세 한도 이내' : '과세 대상 · 자진신고 권장', r.qualifies ? 'good' : 'bad');
    setText('td-detail', dutyDetailText(r));
    setText('td-next', dutyNextText(r));
    setText('td-total-usd', usd(r.general.totalUsd));
    setText('td-allow-left', r.general.totalUsd > 800 ? '0원 (초과 ' + usd(r.general.taxableUsd) + ')' : usd(r.general.remainingAllowanceUsd));
    setText('td-taxable', r.general.taxableUsd > 0 ? usd(r.general.taxableUsd) + ' · ' + won(r.general.taxableUsd * r.usdKrw) : '0원');
    setText('td-declared', won(r.declared));
    setText('td-discount', '−' + won(r.discount));
    setText('td-undeclared', won(r.undeclared));
    setHTML('td-rows', dutyBreakdownRows(r));
    setHTML('td-compare-rows', dutyCompareRows(r));
    setHTML('td-warn', r.warnings.map(function (w) { return '• ' + esc(w); }).join('<br>'));
    var box = $('td-copy-text');
    if (box) box.value = buildDutyCopy(r);
    if (touched.duty) {
      AIT('duty', '해외여행 면세 한도', r.headline, [
        { label: '자진신고 예상 세액', value: r.declared, format: 'won', better: 'lower' },
        { label: '자진신고 감면액', value: r.discount, format: 'won', better: 'higher' }
      ]);
    }
    return r;
  }

  /* ------------------------------------------------------------ ② 환전·카드 */

  function fxCurrencyOptions() {
    return Object.keys(C.CURRENCIES).map(function (code) {
      return '<option value="' + code + '">' + esc(C.CURRENCIES[code].name) + '</option>';
    }).join('');
  }

  function applyCurrencyDefaults(code, keepAmount) {
    var cur = C.currencyById(code);
    var unitEl = $('fx-rate-unit');
    if (unitEl) unitEl.textContent = cur.unit === 1 ? '1' + code : cur.unit + code;
    setInputValue('fx-rate', String(cur.rateKrw));
    var amt = $('fx-amount');
    if (amt && !keepAmount) {
      var defaults = { JPY: 100000, USD: 500, EUR: 400, THB: 10000, VND: 2000000, TWD: 10000, CNY: 2000, HKD: 3000, SGD: 400, GBP: 300, AUD: 500, PHP: 15000, MYR: 1200 };
      amt.value = String(defaults[code] || 1000);
    }
  }

  function readFxInput() {
    var code = val('fx-currency') || 'JPY';
    return {
      currency: code,
      amount: numVal('fx-amount'),
      rateKrw: numVal('fx-rate'),
      cashSpreadPct: numVal('fx-cash-spread'),
      cashPreferPct: numVal('fx-cash-prefer'),
      brandPct: numVal('fx-brand'),
      issuerPct: numVal('fx-issuer'),
      travelPct: numVal('fx-travel'),
      dccPct: numVal('fx-dcc')
    };
  }

  function fxRows(r) {
    return r.methods.map(function (m) {
      var diff = m.diffFromBest > 0.5 ? '+' + won(m.diffFromBest) : (m.isBest ? '최저' : '0원');
      var cls = m.key === 'dcc' ? 'is-up' : (m.isBest ? 'is-down' : '');
      return '<tr' + (m.isBest ? ' class="is-next"' : '') + '><th scope="row">' + esc(m.label) + (m.isBest ? ' ★' : '') + '</th>' +
        '<td data-label="원화 결제액"><b>' + won(m.krw) + '</b></td>' +
        '<td data-label="수수료율">' + pct(m.feePct / 100, 2) + '</td>' +
        '<td data-label="기준 대비" class="' + cls + '">' + (m.diffFromBase > 0.5 ? '+' : '') + won(m.diffFromBase) + '</td>' +
        '<td data-label="최저 대비" class="' + cls + '">' + diff + '</td>' +
        '<td data-label="산식">' + esc(m.note) + '</td></tr>';
    }).join('');
  }

  function buildFxCopy(r) {
    var lines = [];
    lines.push('[환전·해외결제·DCC 비교]');
    lines.push('결제 금액: ' + C.formatNumber(r.amount) + ' ' + r.currency + ' · 기준 환율 ' + r.unit + r.currency + ' = ' + r.rateKrw + '원 (' + C.RATE_DATE + ' 시장 참고 환율, 직접 입력)');
    lines.push('기준 원화 환산: ' + won(r.baseKrw));
    r.methods.forEach(function (m) {
      lines.push('• ' + m.label + ': ' + won(m.krw) + ' (수수료 ' + pct(m.feePct / 100, 2) + ')');
    });
    lines.push('→ 최저: ' + r.best.label + ' · DCC(원화결제) 대비 ' + won(r.dccLoss) + ' 절약');
    lines.push('※ 카드 수수료율·환율은 예시이며 카드사 약관과 결제 시점 환율에 따라 달라집니다. 해외 결제는 현지 통화를 선택하세요.');
    return lines.join('\n');
  }

  function renderFx() {
    var r = C.fxCompare(readFxInput());
    setTag('fx-verdict', r.amount > 0 ? r.best.label + ' 가장 유리' : '금액 입력', r.amount > 0 ? 'good' : '');
    setText('fx-detail', r.amount > 0 ? ('기준 환산 ' + won(r.baseKrw) + ' · ' + r.best.label + ' ' + won(r.best.krw) + ' (수수료 ' + pct(r.best.feePct / 100, 2) + ')') : '현지 결제 금액을 입력하세요.');
    setText('fx-best', won(r.best.krw));
    setText('fx-best-name', r.best.label);
    setText('fx-base', won(r.baseKrw));
    setText('fx-dcc-extra', '+' + won(r.dccLoss) + ' (' + pct(r.dccLossPct, 2) + ')');
    setHTML('fx-rows', fxRows(r));
    var box = $('fx-copy-text');
    if (box) box.value = buildFxCopy(r);
    if (touched.fx) {
      AIT('fx', '환전·카드 수수료 비교', r.best.label + ' ' + won(r.best.krw) + ' · DCC 대비 ' + won(r.dccLoss) + ' 절약', [
        { label: '최저 결제액', value: r.best.krw, format: 'won', better: 'lower' },
        { label: 'DCC 손실', value: r.dccLoss, format: 'won', better: 'lower' }
      ]);
    }
    return r;
  }

  /* ------------------------------------------------------------ ③ 국가 팁·체크리스트·장바구니 */

  var LS_CHECK = 'zenith_travel_duty_checklist_v1';
  var LS_CART = 'zenith_travel_duty_cart_v1';
  var LS_COUNTRY = 'zenith_travel_duty_country_v1';
  var cart = [];

  function lsGet(key, fallback) {
    try {
      var raw = window.localStorage && window.localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function lsSet(key, value) {
    try {
      if (window.localStorage) window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) { return false; }
  }

  function countryOptions() {
    return C.COUNTRIES.map(function (c) {
      return '<option value="' + c.id + '">' + c.flag + ' ' + esc(c.name) + '</option>';
    }).join('');
  }

  function renderCountry() {
    var c = C.countryById(val('ck-country'));
    var host = $('ck-country-info');
    if (!host) return;
    host.innerHTML =
      '<div class="country-fact"><small>통화</small><b>' + esc(c.currency) + ' · ' + esc(c.name) + '</b></div>' +
      '<div class="country-fact"><small>팁 문화</small><b>' + esc(c.tip) + '</b></div>' +
      '<div class="country-fact"><small>카드·현금</small><b>' + esc(c.card) + '</b></div>' +
      '<div class="country-fact"><small>부가세·환급</small><b>' + esc(c.vat) + '</b></div>' +
      '<div class="country-fact"><small>여행 메모</small><b>' + esc(c.note) + '</b></div>';
  }

  function renderChecklist() {
    var host = $('ck-list');
    if (!host) return;
    var saved = lsGet(LS_CHECK, {});
    var done = (saved && typeof saved === 'object') ? saved : {};
    var html = '';
    var lastGroup = '';
    C.CHECKLIST.forEach(function (item) {
      if (item.group !== lastGroup) {
        html += '<li class="check-group" role="presentation">' + esc(item.group) + '</li>';
        lastGroup = item.group;
      }
      var on = !!done[item.key];
      html += '<li><input type="checkbox" id="ck-' + item.key + '" data-ck="' + item.key + '"' + (on ? ' checked' : '') + '>' +
        '<label for="ck-' + item.key + '" class="' + (on ? 'is-done' : '') + '">' + esc(item.text) + '</label></li>';
    });
    host.innerHTML = html;
    updateCheckProgress();
  }

  function updateCheckProgress() {
    var boxes = document ? document.querySelectorAll('#ck-list input[data-ck]') : [];
    var total = boxes.length || C.CHECKLIST.length;
    var count = 0;
    for (var i = 0; i < boxes.length; i++) if (boxes[i].checked) count++;
    setText('ck-progress', count + ' / ' + total + ' 완료');
  }

  function saveChecklist() {
    var boxes = document.querySelectorAll('#ck-list input[data-ck]');
    var map = {};
    for (var i = 0; i < boxes.length; i++) map[boxes[i].getAttribute('data-ck')] = !!boxes[i].checked;
    var ok = lsSet(LS_CHECK, map);
    if (ok) setText('ck-save-msg', '체크리스트를 이 기기에 저장했습니다.');
    updateCheckProgress();
  }

  function renderCart() {
    var r = C.cartTotal(cart, C.BASIS.defaultUsdKrw);
    setText('ck-cart-total-usd', usd(r.totalUsd));
    setText('ck-cart-total-krw', won(r.totalKrw));
    setText('ck-cart-left', r.overUsd > 0 ? '한도 초과 ' + usd(r.overUsd) + ' (' + won(r.overKrw) + ')' : '잔여 ' + usd(r.remainingUsd));
    var host = $('ck-cart-rows');
    if (!host) return;
    if (!r.items.length) {
      host.innerHTML = '<tr><td colspan="3" data-label="안내">아직 담은 물품이 없습니다. 면세 한도 $800 기준으로 예산을 관리해 보세요.</td></tr>';
      return;
    }
    host.innerHTML = r.items.map(function (it, i) {
      return '<tr><th scope="row">' + esc(it.name) + '</th><td data-label="가격">' + usd(it.usd) + '</td>' +
        '<td data-label="삭제"><button type="button" class="item-remove cart-remove" data-cart-remove="' + i + '">삭제</button></td></tr>';
    }).join('');
  }

  function loadCart() {
    var saved = lsGet(LS_CART, []);
    cart = Array.isArray(saved) ? saved.filter(function (it) { return it && isFinite(Number(it.usd)); }).map(function (it) {
      return { name: String(it.name || '물품'), usd: Math.max(0, Number(it.usd) || 0) };
    }) : [];
  }

  function saveCart() {
    var ok = lsSet(LS_CART, cart);
    if (ok) setText('ck-cart-msg', '장바구니를 이 기기에 저장했습니다.');
  }

  /* ------------------------------------------------------------ 전체 렌더 */

  function renderAll() {
    renderDuty();
    if (panelVisible('panel-fx')) renderFx();
    if (panelVisible('panel-check')) { renderCountry(); renderCart(); }
  }

  /* ------------------------------------------------------------ 탭 전환 */

  var TABS = ['duty', 'fx', 'check'];

  function tabKeyFromHash() {
    var h = String(location.hash || '').replace('#', '');
    if (h === 'fx' || h === 'check' || h === 'duty') return h;
    return 'duty';
  }

  function showTab(key) {
    TABS.forEach(function (k) {
      var tab = $('tab-' + k), panel = $('panel-' + k);
      var on = k === key;
      if (tab) {
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.tabIndex = on ? 0 : -1;
        tab.classList.toggle('is-active', on);
      }
      if (panel) panel.hidden = !on;
    });
    try {
      if (history && history.replaceState) history.replaceState(null, '', '#' + key);
      else location.hash = '#' + key;
    } catch (e) { /* 무시 */ }
  }

  function syncTabFromHash() { showTab(tabKeyFromHash()); renderAll(); }

  /* ------------------------------------------------------------ 복사 */

  function bindCopy(btnId, boxId, statusId, slot) {
    var btn = $(btnId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var box = $(boxId);
      if (!box) return;
      box.value = box.value || '';
      var ok = false;
      var legacy = function () {
        try {
          box.focus && box.focus();
          box.select();
          return !!(document.execCommand && document.execCommand('copy'));
        } catch (e2) { return false; }
      };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          var promise = navigator.clipboard.writeText(box.value);
          ok = true;
          if (promise && typeof promise.then === 'function') {
            promise.then(function () {
              setText(statusId, '결과를 복사했습니다.');
            }, function () {
              var fallbackOk = legacy();
              setText(statusId, fallbackOk ? '결과를 복사했습니다.' : '복사가 안 되면 텍스트를 직접 선택해 복사하세요.');
            });
          }
        }
      } catch (e) { ok = false; }
      if (!ok) { ok = legacy(); }
      setText(statusId, ok ? '결과를 복사했습니다.' : '복사가 안 되면 텍스트를 직접 선택해 복사하세요.');
      if (ok) {
        try {
          if (window.zenithTrackCopy) window.zenithTrackCopy();
          if (window.ZenithTrack && window.ZenithTrack.calcComplete) window.ZenithTrack.calcComplete(slot);
        } catch (e3) { /* 무시 */ }
      }
    });
  }

  /* ------------------------------------------------------------ 입력 연결 */

  ['td-usd', 'td-adult', 'td-alc-kind', 'td-alc-ml', 'td-alc-price', 'td-alc-bottles',
    'td-tob-kind', 'td-tob-count', 'td-tob-price', 'td-perf-ml', 'td-perf-price', 'td-perf-bottles'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { touched.duty = true; renderDuty(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });

  (function bindItemsContainer() {
    var host = $('td-items');
    if (!host) return;
    host.addEventListener('input', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      var field = t.getAttribute('data-field');
      if (!field) return;
      var row = t.parentNode && t.parentNode.parentNode;
      while (row && !row.getAttribute('data-idx')) row = row.parentNode;
      if (!row) return;
      var idx = Number(row.getAttribute('data-idx'));
      if (!state.items[idx]) return;
      if (field === 'name') state.items[idx].name = t.value;
      else if (field === 'category') state.items[idx].category = t.value;
      else if (field === 'priceUsd') state.items[idx].priceUsd = Math.max(0, Number(String(t.value).replace(/[^0-9.\-]/g, '')) || 0);
      else if (field === 'qty') state.items[idx].qty = Math.max(1, Math.round(Number(String(t.value).replace(/[^0-9\-]/g, '')) || 1));
      touched.duty = true;
      renderDuty();
    });
    host.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      if (t.getAttribute('data-field') === 'category') {
        var row = t.parentNode && t.parentNode.parentNode;
        while (row && !row.getAttribute('data-idx')) row = row.parentNode;
        if (row) {
          var idx = Number(row.getAttribute('data-idx'));
          if (state.items[idx]) { state.items[idx].category = t.value; touched.duty = true; renderDuty(); }
        }
      }
    });
    host.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      var rm = t.getAttribute('data-remove');
      if (rm === null) return;
      state.items.splice(Number(rm), 1);
      renderItemRows();
      touched.duty = true;
      renderDuty();
    });
  })();

  (function bindAddItem() {
    var btn = $('td-add-item');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var cat = val('td-add-cat') || 'general';
      var c = C.categoryById(cat);
      state.items.push({ category: cat, name: c.short, priceUsd: 100, qty: 1 });
      renderItemRows();
      touched.duty = true;
      renderDuty();
    });
  })();

  ['fx-currency', 'fx-amount', 'fx-rate', 'fx-cash-spread', 'fx-cash-prefer', 'fx-brand', 'fx-issuer', 'fx-travel', 'fx-dcc'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { touched.fx = true; renderFx(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });

  (function bindCurrencyChange() {
    var sel = $('fx-currency');
    if (!sel) return;
    sel.addEventListener('change', function () {
      applyCurrencyDefaults(sel.value, false);
      touched.fx = true;
      renderFx();
    });
  })();

  (function bindChecklist() {
    var host = $('ck-list');
    if (!host) return;
    host.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute || !t.getAttribute('data-ck')) return;
      var label = t.id && document.querySelector ? document.querySelector('label[for="' + t.id + '"]') : null;
      if (label && label.classList) label.classList.toggle('is-done', !!t.checked);
      touched.check = true;
      saveChecklist();
      AIT('check', '면세 체크리스트', '체크리스트 저장', [{ label: '완료 항목', value: (function () {
        var b = document.querySelectorAll('#ck-list input[data-ck]'); var n = 0; for (var i = 0; i < b.length; i++) if (b[i].checked) n++; return n;
      })(), format: 'count', better: 'higher' }]);
    });
  })();

  (function bindCountry() {
    var sel = $('ck-country');
    if (!sel) return;
    sel.addEventListener('change', function () {
      renderCountry();
      lsSet(LS_COUNTRY, sel.value);
      touched.check = true;
    });
  })();

  (function bindCart() {
    var add = $('ck-add');
    if (add) {
      add.addEventListener('click', function () {
        var name = String(val('ck-item-name') || '').trim() || '물품';
        var usdVal = numVal('ck-item-usd');
        if (!(usdVal > 0)) { setText('ck-cart-msg', '가격($)을 0보다 크게 입력하세요.'); return; }
        cart.push({ name: name, usd: usdVal });
        setInputValue('ck-item-name', '');
        setInputValue('ck-item-usd', '');
        saveCart();
        renderCart();
        touched.check = true;
      });
    }
    var host = $('ck-cart-rows');
    if (host) {
      host.addEventListener('click', function (ev) {
        var t = ev.target;
        if (!t || !t.getAttribute) return;
        var rm = t.getAttribute('data-cart-remove');
        if (rm === null) return;
        cart.splice(Number(rm), 1);
        saveCart();
        renderCart();
      });
    }
    var clear = $('ck-cart-clear');
    if (clear) {
      clear.addEventListener('click', function () {
        cart = [];
        saveCart();
        renderCart();
      });
    }
  })();

  (function bindTabs() {
    TABS.forEach(function (key) {
      var tab = $('tab-' + key);
      if (!tab) return;
      tab.addEventListener('click', function () { touched[key] = true; showTab(key); renderAll(); });
      tab.addEventListener('keydown', function (ev) {
        if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
        var idx = TABS.indexOf(key);
        var next = TABS[(idx + (ev.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        if (ev.preventDefault) ev.preventDefault();
        showTab(next);
        renderAll();
        var nextTab = $('tab-' + next);
        if (nextTab && nextTab.focus) nextTab.focus();
      });
    });
  })();

  (function bindChips() {
    [].slice.call(document.querySelectorAll('.preset-chip')).forEach(function (chip) {
      chip.addEventListener('click', function () {
        var raw = chip.getAttribute('data-set');
        if (!raw) return;
        var set;
        try { set = JSON.parse(raw); } catch (e) { return; }
        Object.keys(set).forEach(function (id) { setInputValue(id, String(set[id])); });
        touched.duty = true; touched.fx = true; touched.check = true;
        renderAll();
      });
    });
  })();

  (function bindResetDuty() {
    var btn = $('td-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Object.keys(DUTY_DEFAULTS).forEach(function (k) { setInputValue(k, DUTY_DEFAULTS[k]); });
      if ($('td-adult')) $('td-adult').checked = true;
      state.items = DEFAULT_ITEMS.map(function (it) { return { category: it.category, name: it.name, priceUsd: it.priceUsd, qty: it.qty }; });
      renderItemRows();
      touched.duty = true;
      renderDuty();
    });
  })();

  (function bindResetFx() {
    var btn = $('fx-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Object.keys(FX_DEFAULT).forEach(function (k) { setInputValue(k, FX_DEFAULT[k]); });
      applyCurrencyDefaults(FX_DEFAULT['fx-currency'], true);
      touched.fx = true;
      renderFx();
    });
  })();

  (function bindResetCheck() {
    var btn = $('ck-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      try { if (window.localStorage) window.localStorage.removeItem(LS_CHECK); } catch (e) { /* 무시 */ }
      renderChecklist();
      setText('ck-save-msg', '체크리스트를 초기화했습니다.');
    });
  })();

  bindCopy('td-copy', 'td-copy-text', 'td-copy-status', 'duty');
  bindCopy('fx-copy', 'fx-copy-text', 'fx-copy-status', 'fx');

  /* 초기화 */
  (function initStatic() {
    var csel = $('ck-country');
    if (csel) {
      csel.innerHTML = countryOptions();
      var saved = lsGet(LS_COUNTRY, 'jp');
      csel.value = C.countryById(saved).id;
    }
    var csel2 = $('td-add-cat');
    if (csel2) csel2.innerHTML = catOptions('general');
    var fsel = $('fx-currency');
    if (fsel) fsel.innerHTML = fxCurrencyOptions();
    var unitEl = $('fx-rate-unit');
    if (unitEl) unitEl.textContent = '100JPY';
    var dateEl = $('fx-rate-date');
    if (dateEl) dateEl.textContent = C.RATE_DATE;
    var srcEl = $('fx-rate-source');
    if (srcEl) srcEl.textContent = C.RATE_SOURCE;
  })();

  if ($('td-adult') && $('td-adult').checked === undefined) $('td-adult').checked = true;
  renderItemRows();
  renderChecklist();
  loadCart();
  renderAll();
  syncTabFromHash();
  try { window.addEventListener('hashchange', syncTabFromHash); } catch (e) { /* 무시 */ }

  /* 앱인토스 포팅 빌드 확인용 표식 */
  try { document.documentElement.setAttribute('data-travel-duty-ready', '1'); } catch (e) { /* 무시 */ }
})();
