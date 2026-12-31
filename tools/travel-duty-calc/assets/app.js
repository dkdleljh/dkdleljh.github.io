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
  function numVal(id) {
    var raw = val(id).trim();
    return /^(?:[0-9]+(?:[.][0-9]*)?|[.][0-9]+)$/.test(raw) ? Number(raw) : NaN;
  }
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
    } catch { /* 저장·분석 실패는 화면에 영향을 주지 않는다 */ }
  }

  /* ------------------------------------------------------------ 기본값·상태 */

  var DUTY_DEFAULTS = {
    'td-usd': '', 'td-alc-duty': '', 'td-tob-duty': '', 'td-nicotine': '', 'td-origin': '', 'td-alc-kind': 'whisky', 'td-alc-ml': '700', 'td-alc-price': '300', 'td-alc-bottles': '1',
    'td-tob-kind': '', 'td-tob-count': '0', 'td-tob-price': '0',
    'td-perf-ml': '50', 'td-perf-price': '80', 'td-perf-bottles': '1'
  };
  var DEFAULT_ITEMS = [
    { category: 'clothing', name: '의류·신발', priceUsd: 400, qty: 1 },
    { category: 'general', name: '화장품·잡화', priceUsd: 450, qty: 1 }
  ];
  var FX_DEFAULT = {
    'fx-currency': 'JPY', 'fx-amount': '100000', 'fx-rate': '',
    'fx-cash-spread': '1.5', 'fx-cash-prefer': '50', 'fx-brand': '0.8', 'fx-issuer': '0.3', 'fx-travel': '0', 'fx-dcc': '3', 'fx-dcc-total': ''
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
        '<input id="td-item-name-' + idx + '" type="text" data-field="name" value="' + esc(it.name) + '" autocomplete="off">' +
        '<label class="chk-inline"><input type="checkbox" data-field="domestic"' + (it.domestic ? ' checked' : '') + '> 입국장 면세점·인도장 내국물품</label></div>' +
        '<div class="field"><label for="td-item-cat-' + idx + '">분류 · 간이세율</label>' +
        '<select id="td-item-cat-' + idx + '" data-field="category">' + catOptions(it.category) + '</select></div>' +
        '<div class="field"><label for="td-item-price-' + idx + '">가격 ($)</label>' +
        '<input id="td-item-price-' + idx + '" type="number" inputmode="decimal" min="0" step="0.01" data-field="priceUsd" value="' + esc(it.priceUsd) + '" autocomplete="off"></div>' +
        '<div class="field"><label for="td-item-qty-' + idx + '">수량</label>' +
        '<input id="td-item-qty-' + idx + '" type="number" inputmode="numeric" min="1" step="1" data-field="qty" value="' + esc(it.qty) + '" autocomplete="off"></div>' +
        '<button type="button" class="item-remove" data-remove="' + idx + '" aria-label="' + esc(it.name) + ' 삭제">삭제</button>' +
        '</div>';
    }).join('');
  }

  function override(id) {
    if ($(id) && $(id).validity && $(id).validity.badInput) return NaN;
    return val(id) === '' ? undefined : numVal(id);
  }

  function readDutyInput() {
    return {
      usdKrw: numVal('td-usd'),
      adult: checked('td-adult'),
      items: state.items,
      alcohol: { dutyPct: override('td-alc-duty'), kind: val('td-alc-kind'), mlPerBottle: numVal('td-alc-ml'), priceUsd: numVal('td-alc-price'), bottles: numVal('td-alc-bottles') },
      tobacco: { dutyPct: override('td-tob-duty'), kind: val('td-tob-kind'), nicotinePct: numVal('td-nicotine'),
        synthetic: val('td-origin') === '' ? undefined : val('td-origin') === 'synthetic', count: numVal('td-tob-count'), priceUsd: numVal('td-tob-price') },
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
    if (r.qualifies) return '입력한 물품은 한도 이내입니다. 신고·검역 요건을 확인하고 영수증을 보관하세요.';
    if (!r.taxBefore) return '면세 한도 초과 · 원 단위 세액과 관계없이 신고 대상을 확인하세요.';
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
        r.alcohol.taxableBottles > 0 ? '관세 ' + pct(r.alcohol.dutyRate) + ' + 주세·교육세·부가세' : '면세',
        r.alcohol.taxKrw > 0 ? won(r.alcohol.taxKrw) : '0원'
      ]);
    }
    if (r.tobacco.count > 0) {
      var tk = C.tobaccoKindById(r.tobacco.kind);
      rows.push([
        '담배 · ' + esc(tk.label) + ' <small>(' + r.tobacco.count + tk.unit + ')</small>',
        usd(r.tobacco.totalUsd),
        r.tobacco.freeCount > 0 ? r.tobacco.freeCount + tk.unit + ' 면세' : '–',
        r.tobacco.taxableCount > 0 ? usd(r.tobacco.taxableUsd) : '–',
        r.tobacco.taxableCount > 0 ? '관세 ' + pct(r.tobacco.dutyRate) + ' 등' : '면세',
        r.tobacco.taxKrw > 0 ? won(r.tobacco.taxKrw) : '0원'
      ]);
    }
    if (r.perfume.bottles > 0) {
      rows.push([
        '향수 <small>(' + r.perfume.bottles + '병 · ' + r.perfume.totalMl + 'ml)</small>',
        usd(r.perfume.totalUsd),
        r.perfume.freeBottles + '병 면세',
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
      ['반복 미신고(입국일 전 2년 내 가산세 징수 2회 이상)', won(r.taxBefore), '+' + won(r.repeat - r.taxBefore), won(r.repeat), '가산세 60%']
    ].map(function (row) {
      return '<tr><th scope="row">' + row[0] + '</th><td data-label="세액">' + row[1] + '</td><td data-label="감면·가산세">' + row[2] + '</td><td data-label="최종 납부액"><b>' + row[3] + '</b></td><td data-label="근거">' + row[4] + '</td></tr>';
    }).join('');
  }

  function buildDutyCopy(r) {
    var lines = [];
    lines.push('[해외여행 면세 한도 계산]');
    lines.push('환율: 1달러 = ' + r.usdKrw + '원 (통관 환율 직접 입력)');
    lines.push('• 일반 물품 합계: ' + usd(r.general.totalUsd) + ' (기본면세 $800 · 과세 대상 ' + usd(r.general.taxableUsd) + ')');
    if (r.alcohol.bottles > 0) lines.push('• 술: ' + C.alcoholKindById(r.alcohol.kind).label + ' ' + r.alcohol.totalMl + 'ml ' + usd(r.alcohol.totalUsd) + ' → ' + (r.alcohol.taxableBottles === 0 ? '면세' : r.alcohol.taxableBottles + '병 과세'));
    if (r.tobacco.count > 0) lines.push('• 담배: ' + C.tobaccoKindById(r.tobacco.kind).label + ' ' + r.tobacco.count + C.tobaccoKindById(r.tobacco.kind).unit + ' → ' + (r.tobacco.taxableCount === 0 ? '면세' : r.tobacco.taxableCount + ' 과세'));
    if (r.perfume.bottles > 0) lines.push('• 향수: ' + r.perfume.totalMl + 'ml ' + usd(r.perfume.totalUsd) + ' → ' + (r.perfume.exempt ? '면세' : '과세'));
    lines.push('• 세액 합계(감면 전): ' + won(r.taxBefore));
    lines.push('• 자진신고 감면(관세 30%·최대 20만원): −' + won(r.discount));
    lines.push('• 자진신고 예상 납부액: ' + won(r.declared));
    lines.push('• 미신고 총액(40% 가산): ' + won(r.undeclared) + ' / 반복 60%: ' + won(r.repeat));
    r.warnings.forEach(function (w) { lines.push('※ ' + w); });
    lines.push('※ 참고용 추정입니다. 실제 세액은 관세청 여행자 휴대품 예상세액 조회와 세관 고지서로 확인하세요.');
    return lines.join('\n');
  }

  function renderDuty() {
    if ($('td-alc-duty')) $('td-alc-duty').placeholder = val('td-alc-kind') ? '예시 ' + pct(C.alcoholKindById(val('td-alc-kind')).dutyRate) : '술 없음';
    if ($('td-liquid')) $('td-liquid').hidden = val('td-tob-kind') !== 'liquid';
    var r;
    try {
      r = C.dutyFreeCalc(readDutyInput());
    } catch (err) {
      invalid('td', err, ['total-usd','allow-left','taxable','declared','discount','undeclared','next','warn']);
      setHTML('td-compare-rows', '');
      return;
    }
    if ($('td-copy')) $('td-copy').disabled = false;
    setText('td-copy-status', '');
    setTag('td-verdict', r.qualifies ? '면세 한도 이내' : '과세 대상 · 자진신고 권장', r.qualifies ? 'good' : 'bad');
    setText('td-detail', dutyDetailText(r));
    setText('td-next', dutyNextText(r));
    setText('td-total-usd', usd(r.general.totalUsd));
    setText('td-allow-left', r.general.totalUsd > 800 ? '$0.00 (초과 ' + usd(r.general.taxableUsd) + ')' : usd(r.general.remainingAllowanceUsd));
    setText('td-taxable', r.general.taxableUsd > 0 ? usd(r.general.taxableUsd) + ' · ' + won(r.general.taxableUsd * r.usdKrw) : '0원');
    setText('td-declared', won(r.declared));
    setText('td-discount', (r.discount ? '−' : '') + won(r.discount));
    setText('td-undeclared', won(r.undeclared));
    setHTML('td-rows', dutyBreakdownRows(r));
    setHTML('td-compare-rows', dutyCompareRows(r));
    setHTML('td-warn', r.warnings.map(function (w) { return '• ' + esc(w); }).join('<br>'));
    var box = $('td-copy-text');
    if (box) box.value = buildDutyCopy(r);
    if (touched.duty && panelVisible('panel-duty')) {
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
    stopRequest();
    clearTimeout(expiry);
    setInputValue('fx-dcc-total', '');
    quote = null;
    setInputValue('fx-rate', '');
    setText('fx-status', '직접 입력 또는 외부 조회 · 금액과 통화는 전송하지 않습니다.');
    var amt = $('fx-amount');
    if (amt && !keepAmount) {
      var defaults = { JPY: 100000, USD: 500, EUR: 400, THB: 10000, VND: 2000000, TWD: 10000, CNY: 2000, HKD: 3000, SGD: 400, GBP: 300, AUD: 500, PHP: 15000, MYR: 1200 };
      amt.value = String(defaults[code] || 1000);
    }
  }

  function readFxInput() {
    var code = val('fx-currency');
    return {
      currency: code,
      amount: numVal('fx-amount'),
      rateKrw: numVal('fx-rate'),
      cashSpreadPct: numVal('fx-cash-spread'),
      cashPreferPct: numVal('fx-cash-prefer'),
      brandPct: numVal('fx-brand'),
      issuerPct: numVal('fx-issuer'),
      travelPct: numVal('fx-travel'),
      dccTotalKrw: override('fx-dcc-total'), dccPct: numVal('fx-dcc')
    };
  }

  function fxRows(r) {
    return r.methods.map(function (m) {
      var diff = m.diffFromBest > 0.5 ? '+' + won(m.diffFromBest) : (m.isBest ? '최저' : '0원');
      var cls = m.isBest ? 'is-down' : 'is-up';
      return '<tr' + (m.isBest ? ' class="is-next"' : '') + '><th scope="row">' + esc(m.label) + (m.isBest ? ' ★' : '') + '</th>' +
        '<td data-label="원화 결제액"><b>' + won(m.krw) + '</b></td>' +
        '<td data-label="실효 가산율">' + pct(m.feePct / 100, 2) + '</td>' +
        '<td data-label="기준 대비" class="' + cls + '">' + (m.diffFromBase > 0.5 ? '+' : '') + won(m.diffFromBase) + '</td>' +
        '<td data-label="최저 대비" class="' + cls + '">' + diff + '</td>' +
        '<td data-label="산식">' + esc(m.note) + '</td></tr>';
    }).join('');
  }

  function buildFxCopy(r) {
    var lines = [];
    lines.push('[환전·해외결제·DCC 비교]');
    lines.push('결제 금액: ' + String(r.amount) + ' ' + r.currency + ' · 기준 환율 ' + r.unit + r.currency + ' = ' + r.rateKrw + '원 (' + sourceLabel() + ')');
    lines.push('기준 원화 환산: ' + won(r.baseWon));
    r.methods.forEach(function (m) {
      lines.push('• ' + m.label + ': ' + won(m.krw) + ' (실효 가산율 ' + pct(m.feePct / 100, 2) + ')');
    });
    lines.push('→ ' + r.headline);
    lines.push(r.dccTotalKrw !== null ? '※ DCC는 입력한 최종 총액 기준이며 가산율을 다시 더하지 않습니다.' :
      '※ 입력한 총 가산율 기준입니다. 매장 원화 총액과 카드사 추가 비용을 확인하세요.');
    return lines.join('\n');
  }

  function invalid(prefix, err, keys) {
    setTag(prefix + '-verdict', '입력 확인', 'bad');
    setText(prefix + '-detail', err.message);
    keys.forEach(function (k) { setText(prefix + '-' + k, '–'); });
    setHTML(prefix + '-rows', '');
    setInputValue(prefix + '-copy-text', '');
    setText(prefix + '-copy-status', '');
    if ($(prefix + '-copy')) $(prefix + '-copy').disabled = true;
  }

  // Only a deliberate button press requests the same public USD feed for all currencies.
  var quote = null, pending = null, revision = 0, expiry = 0;
  var MAX_AGE = 36 * 60 * 60 * 1000;
  function stopRequest() {
    revision++;
    if (pending) { pending.abort(); pending = null; }
    if ($('fx-refresh')) $('fx-refresh').disabled = false;
  }
  function sourceLabel() {
    return quote ? 'ExchangeRate-API · ' + quote.label + ' KST' : '직접 입력';
  }
  function expire() {
    if (!quote || Date.now() < quote.until) return;
    quote = null;
    setInputValue('fx-rate', '');
    setText('fx-status', '참고 환율 만료 · 다시 조회하거나 직접 입력하세요.');
    renderFx();
  }
  async function refresh() {
    stopRequest();
    var token = revision, code = val('fx-currency'), timer;
    $('fx-refresh').disabled = true;
    setText('fx-status', '시장 참고 환율 조회 중…');
    try {
      var controller = pending = new AbortController();
      timer = setTimeout(function () { controller.abort(); }, 6000);
      var res = await fetch('https://open.er-api.com/v6/latest/USD', {
        signal: controller.signal, credentials: 'omit', redirect: 'error',
        referrerPolicy: 'no-referrer', cache: 'no-store'
      });
      if (!res.ok) throw new Error();
      var d = await res.json(), t = d.time_last_update_unix * 1000;
      if (token !== revision || code !== val('fx-currency')) return;
      if (controller.signal.aborted || d.result !== 'success' || d.base_code !== 'USD' ||
          !Number.isSafeInteger(d.time_last_update_unix) || t > Date.now() || Date.now() - t >= MAX_AGE ||
          !d.rates || d.rates.USD !== 1 || !Number.isFinite(d.rates.KRW) || d.rates.KRW <= 0 ||
          !Number.isFinite(d.rates[code]) || d.rates[code] <= 0) throw new Error();
      var value = Number((d.rates.KRW * C.currencyById(code).unit / d.rates[code]).toFixed(6));
      if (!Number.isFinite(value) || value <= 0 || value > Number.MAX_SAFE_INTEGER) throw new Error();
      clearTimeout(expiry);
      quote = { until: t + MAX_AGE, label: new Date(t + 32400000).toISOString().slice(0,16).replace('T',' ') };
      expiry = setTimeout(expire, Math.max(0, quote.until - Date.now()) + 1);
      setInputValue('fx-rate', String(value));
      setText('fx-status', '일 단위 참고값입니다. 통관 환율은 별도로 입력하세요.');
      touched.fx = true;
      renderFx();
    } catch {
      if (token === revision) setText('fx-status', '조회 실패 또는 오래된 자료입니다. 기존 값을 확인하거나 직접 입력하세요.');
    } finally {
      clearTimeout(timer);
      if (token === revision) { pending = null; $('fx-refresh').disabled = false; }
    }
  }
  if ($('fx-refresh')) $('fx-refresh').addEventListener('click', refresh);
  document.addEventListener('visibilitychange', expire);
  window.addEventListener('pageshow', expire);

  function renderFx() {
    if ($('fx-dcc')) $('fx-dcc').disabled = override('fx-dcc-total') !== undefined;
    if (quote && Date.now() >= quote.until) { expire(); return; }
    setText('fx-rate-date', quote ? quote.label + ' KST' : '');
    setText('fx-rate-source', quote ? 'ExchangeRate-API' : (val('fx-rate') ? '직접 입력' : '입력 대기'));
    var r;
    try { r = C.fxCompare(readFxInput()); }
    catch (err) { invalid('fx',err,['best','best-name','base','dcc-extra']); return; }
    if ($('fx-copy')) $('fx-copy').disabled = false;
    setText('fx-copy-status', '');
    setTag('fx-verdict', r.winners.length > 1 ? '공동 최저' : '최저 비용', 'good');
    setText('fx-detail', r.headline);
    setText('fx-best', won(r.best.krw));
    setText('fx-best-name', r.bestLabel);
    setText('fx-base', won(r.baseWon));
    setText('fx-dcc-extra', r.dccLoss ? '+' + won(r.dccLoss) + ' (' + pct(r.dccOverBestPct, 2) + ')' : '0원 · 최저');
    setHTML('fx-rows', fxRows(r));
    var box = $('fx-copy-text');
    if (box) box.value = buildFxCopy(r);
    if (touched.fx && panelVisible('panel-fx')) {
      AIT('fx', '환전·카드 수수료 비교', r.headline, [
        { label: '최저 결제액', value: r.best.krw, format: 'won', better: 'lower' },
        // Saved comparisons use this v1 label as a key.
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
    } catch { return fallback; }
  }
  function lsSet(key, value) {
    try {
      if (window.localStorage) window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch { return false; }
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
    var map = lsGet(LS_CHECK, {});
    if (!map || typeof map !== 'object' || Array.isArray(map)) map = {};
    for (var i = 0; i < boxes.length; i++) map[boxes[i].getAttribute('data-ck')] = !!boxes[i].checked;
    var ok = lsSet(LS_CHECK, map);
    if (ok) setText('ck-save-msg', '체크리스트를 이 기기에 저장했습니다.');
    updateCheckProgress();
  }

  function renderCart() {
    var fx = numVal('td-usd'), hasRate = Number.isFinite(fx) && fx > 0 && fx <= Number.MAX_SAFE_INTEGER;
    var r, message = '환율 입력 필요';
    try { r = hasRate ? C.cartTotal(cart, fx) : C.cartUsd(cart); }
    catch { hasRate = false; message = '환율·금액 확인'; r = C.cartUsd(cart); }
    setText('ck-cart-total-usd', usd(r.totalUsd));
    setText('ck-cart-total-krw', hasRate ? won(r.totalKrw) : message);
    setText('ck-cart-left', r.overUsd > 0 ? '한도 초과 ' + usd(r.overUsd) + (hasRate ? ' (' + won(r.overKrw) + ')' : '') : '잔여 ' + usd(r.remainingUsd));
    var host = $('ck-cart-rows');
    if (!host) return;
    if (!r.items.length) {
      host.innerHTML = '<tr><td colspan="3" data-label="안내">아직 담은 물품이 없습니다. 면세 한도 $800 기준으로 예산을 관리해 보세요.</td></tr>';
      return;
    }
    host.innerHTML = r.items.map(function (it) {
      return '<tr><th scope="row">' + esc(it.name) + '</th><td data-label="가격">' + usd(it.usd) + '</td>' +
        '<td data-label="삭제"><button type="button" class="item-remove cart-remove" data-cart-remove="' + it.sourceIndex + '">삭제</button></td></tr>';
    }).join('');
  }

  function loadCart() {
    var saved = lsGet(LS_CART, []);
    // Keep unknown fields and non-renderable records when the next item is saved.
    cart = Array.isArray(saved) ? saved : [];
  }

  function saveCart() {
    var ok = lsSet(LS_CART, cart);
    setText('ck-cart-msg', ok ? '장바구니를 이 기기에 저장했습니다.' : '기기 저장 실패 · 이번 화면에서만 변경됩니다.');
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
    } catch { /* 무시 */ }
  }

  function syncTabFromHash() { showTab(tabKeyFromHash()); renderAll(); }

  /* ------------------------------------------------------------ 복사 */

  function bindCopy(btnId, boxId, statusId, slot) {
    var btn = $(btnId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      if (slot === 'fx') expire();
      var box = $(boxId);
      if (!box || !box.value) return;
      box.value = box.value || '';
      var ok = false;
      var legacy = function () {
        try {
          box.focus && box.focus();
          box.select();
          return !!(document.execCommand && document.execCommand('copy'));
        } catch { return false; }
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
      } catch { ok = false; }
      if (!ok) { ok = legacy(); }
      setText(statusId, ok ? '결과를 복사했습니다.' : '복사가 안 되면 텍스트를 직접 선택해 복사하세요.');
      if (ok) {
        try {
          if (window.zenithTrackCopy) window.zenithTrackCopy();
          if (window.ZenithTrack && window.ZenithTrack.calcComplete) window.ZenithTrack.calcComplete(slot);
        } catch { /* 무시 */ }
      }
    });
  }

  /* ------------------------------------------------------------ 입력 연결 */

  ['td-usd', 'td-alc-duty', 'td-tob-duty', 'td-adult', 'td-alc-kind', 'td-alc-ml', 'td-alc-price', 'td-alc-bottles',
    'td-tob-kind', 'td-nicotine', 'td-origin', 'td-tob-count', 'td-tob-price', 'td-perf-ml', 'td-perf-price', 'td-perf-bottles'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () {
      if (id === 'td-alc-kind') setInputValue('td-alc-duty', '');
      if (id === 'td-tob-kind') setInputValue('td-tob-duty', '');
      if (id === 'td-alc-kind' && !el.value) setInputValue('td-alc-bottles', '0');
      if (id === 'td-tob-kind' && !el.value) {
        setInputValue('td-tob-count', '0'); setInputValue('td-tob-price', '0');
      }
      touched.duty = true; renderDuty();
    };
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
      else if (field === 'domestic') state.items[idx].domestic = t.checked;
      else if (field === 'priceUsd' || field === 'qty') state.items[idx][field] = t.value;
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

  ['fx-amount', 'fx-rate', 'fx-cash-spread', 'fx-cash-prefer', 'fx-brand', 'fx-issuer', 'fx-travel', 'fx-dcc', 'fx-dcc-total'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () {
      if (id === 'fx-amount') setInputValue('fx-dcc-total', '');
      if (id === 'fx-rate') {
        stopRequest(); clearTimeout(expiry); quote = null;
        setText('fx-status', '');
      }
      touched.fx = true; renderFx();
    };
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
        if (!(usdVal > 0 && Number.isSafeInteger(Math.round(usdVal * 100)) && Math.round(usdVal * 100) / 100 === usdVal)) { setText('ck-cart-msg', '가격($)은 0보다 크게 센트까지 입력하세요.'); return; }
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
        try { set = JSON.parse(raw); } catch { return; }
        if ('fx-dcc' in set) setInputValue('fx-dcc-total','');
        if ('td-alc-kind' in set) {
          setInputValue('td-alc-duty',''); setInputValue('td-tob-duty','');
        }
        Object.keys(set).forEach(function (id) { if (id !== 'td-usd') setInputValue(id, String(set[id])); });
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
      try { if (window.localStorage) window.localStorage.removeItem(LS_CHECK); } catch { /* 무시 */ }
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
    if (dateEl) dateEl.textContent = '';
    var srcEl = $('fx-rate-source');
    if (srcEl) srcEl.textContent = '입력 대기';
    setInputValue('fx-rate', '');
    setInputValue('td-usd', '');
  })();

  if ($('td-adult') && $('td-adult').checked === undefined) $('td-adult').checked = true;
  renderItemRows();
  renderChecklist();
  loadCart();
  renderAll();
  syncTabFromHash();
  try { window.addEventListener('hashchange', syncTabFromHash); } catch { /* 무시 */ }

  /* 앱인토스 포팅 빌드 확인용 표식 */
  try { document.documentElement.setAttribute('data-travel-duty-ready', '1'); } catch { /* 무시 */ }
})();
