/*!
 * 라이더 패스 — 도보 손익 · 키워드 패스 기준 · 지연 소명 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.RiderPass;
  if (!C) { return; }

  function $(id) { return document.getElementById(id); }

  function numFrom(el) {
    if (!el) return 0;
    return Number(String(el.value).replace(/[^\d.\-]/g, '')) || 0;
  }

  function n0(v) { return Math.round(v).toLocaleString('ko-KR'); }
  function won(v) { return n0(v) + '원'; }

  function minText(v) {
    var r = Math.round(v * 10) / 10;
    return (r % 1 === 0 ? String(r) : r.toFixed(1)) + '분';
  }

  function kmText(v) {
    var r = Math.round(v * 10) / 10;
    return (r % 1 === 0 ? String(r) : r.toFixed(1)) + 'km';
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function setText(id, text) { var el = $(id); if (el) el.textContent = text; }
  function setHTML(id, html) { var el = $(id); if (el) el.innerHTML = html; }
  function val(id) { var el = $(id); return el ? el.value : ''; }
  function numInput(id) { return numFrom($(id)); }

  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }

  /* ------------------------------------------------------- 숫자 입력 처리 */

  function formatMoneyField(el) {
    var caret = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
    var digitsBefore = el.value.slice(0, caret).replace(/[^\d]/g, '').length;
    var digits = el.value.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
    var formatted = digits ? Number(digits).toLocaleString('ko-KR') : '';
    el.value = formatted;
    if (!formatted) return;
    var pos = 0, seen = 0;
    while (pos < formatted.length && seen < digitsBefore) {
      if (/\d/.test(formatted.charAt(pos))) seen++;
      pos++;
    }
    try { el.setSelectionRange(pos, pos); } catch (e) { /* number input 등 */ }
  }

  [].slice.call(document.querySelectorAll('[data-money]')).forEach(function (el) {
    el.addEventListener('input', function () { formatMoneyField(el); });
    el.addEventListener('blur', function () { formatMoneyField(el); });
  });

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['profit', 'keywords', 'delay'];
  var tabs = [].slice.call(document.querySelectorAll('.tab'));
  var panels = tabs.map(function (t) { return $(t.getAttribute('aria-controls')); });

  function selectTab(index, focus) {
    if (!tabs.length || !tabs[index]) return;
    tabs.forEach(function (tab, i) {
      var on = i === index;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      if (panels[i]) panels[i].hidden = !on;
      if (on && focus) tab.focus();
    });
    try {
      if (history.replaceState) history.replaceState(null, '', '#' + TAB_IDS[index]);
    } catch (e) { /* file:// 등에서 막히면 주소만 그대로 둡니다 */ }
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () { selectTab(i, false); });
    tab.addEventListener('keydown', function (e) {
      var next = null;
      if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
      if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
      if (e.key === 'Home') next = 0;
      if (e.key === 'End') next = tabs.length - 1;
      if (next !== null) { e.preventDefault(); selectTab(next, true); }
    });
  });

  function syncTabFromHash() {
    var h = String(location.hash || '').replace('#', '');
    var idx = TAB_IDS.indexOf(h);
    if (idx > 0 && tabs[idx] && tabs[idx].getAttribute('aria-selected') !== 'true') {
      selectTab(idx, false);
    }
  }

  if (window.addEventListener) window.addEventListener('hashchange', syncTabFromHash);

  /* ------------------------------------------------ 1) 실질 시급·도보 손익 */

  var VERDICT_TEXT = {
    accept: '수락 추천',
    consider: '조건부',
    pass: '패스 추천',
    none: '–'
  };
  var VERDICT_TAG = {
    accept: 'good',
    consider: 'warn',
    pass: 'bad',
    none: ''
  };

  function profitInput() {
    return {
      fee: numInput('pf-fee'),
      distanceKm: numInput('pf-distance'),
      avgSpeedKmh: numInput('pf-speed'),
      aptType: val('pf-apt') || C.BASIS.defaults.aptType,
      walkMin: numInput('pf-walk'),
      elevatorMin: numInput('pf-elev'),
      handleMin: numInput('pf-handle'),
      fuelPrice: numInput('pf-fuel-price'),
      fuelEfficiency: numInput('pf-efficiency'),
      consumablePerKm: numInput('pf-consumable'),
      targetHourly: numInput('pf-target')
    };
  }

  function applyAptDefaults() {
    var apt = C.apartmentType(val('pf-apt'));
    var w = $('pf-walk');
    if (w) w.value = String(apt.walkMin);
    var e = $('pf-elev');
    if (e) e.value = String(apt.elevatorMin);
  }

  function renderProfit() {
    var r = C.deliveryProfit(profitInput());

    if (r.verdict === 'accept') {
      setTag('pf-verdict', VERDICT_TEXT.accept, VERDICT_TAG.accept);
      setText('pf-verdict-detail', '목표 시급보다 ' + won(Math.abs(r.gap)) + ' 높습니다 — 받아도 되는 콜입니다.');
    } else if (r.verdict === 'consider') {
      setTag('pf-verdict', VERDICT_TEXT.consider, VERDICT_TAG.consider);
      setText('pf-verdict-detail', '목표 시급보다 ' + won(Math.abs(r.gap)) + ' 낮습니다 — 다른 콜과 함께 봐야 하는 조건부 콜입니다.');
    } else if (r.verdict === 'pass') {
      setTag('pf-verdict', VERDICT_TEXT.pass, VERDICT_TAG.pass);
      setText('pf-verdict-detail', '목표 시급보다 ' + won(Math.abs(r.gap)) + ' 낮습니다 — 시간만 쓰고 남는 게 적습니다.');
    } else {
      setTag('pf-verdict', VERDICT_TEXT.none, '');
      setText('pf-verdict-detail', '배달료를 입력하면 판정이 표시됩니다.');
    }

    setText('pf-total-min', minText(r.totalMin));
    setText('pf-net', won(r.net));
    setText('pf-hourly', won(r.effectiveHourly));
    setText('pf-break-even', won(r.breakEvenFee));
    setText('pf-cost', won(r.cost));
    setText('pf-drive-min', minText(r.driveMin));

    var rows = [
      ['배달료', won(r.fee)],
      ['주행 거리', kmText(r.distanceKm)],
      ['평균 주행 속도', n0(r.avgSpeedKmh) + 'km/h'],
      ['주행 시간', minText(r.driveMin)],
      ['도보 왕복 (' + r.aptLabel + ')', minText(r.walkMin)],
      ['승강기 대기', minText(r.elevatorMin)],
      ['픽업·인계 기본', minText(r.handleMin)],
      ['총 소요 시간', minText(r.totalMin), 'is-total'],
      ['유류비 (' + n0(r.fuelPrice) + '원/L ÷ ' + n0(r.fuelEfficiency) + 'km/L)', won(r.fuelCost)],
      ['소모품·정비 (' + n0(r.consumablePerKm) + '원/km)', won(r.consumableCost)],
      ['건당 비용 합계', won(r.cost)],
      ['건당 순수익', won(r.net), 'is-total'],
      ['실질 시급', won(r.effectiveHourly)],
      ['목표 시급', won(r.targetHourly)],
      ['손익분기 배달료', won(r.breakEvenFee), 'is-total']
    ];
    setHTML('pf-breakdown', rows.map(function (row) {
      return '<tr' + (row[2] ? ' class="' + row[2] + '"' : '') + '><th scope="row">' + esc(row[0]) + '</th>' +
        '<td>' + esc(row[1]) + '</td></tr>';
    }).join(''));

    setHTML('pf-apt-table', r.byType.map(function (t) {
      var tagKind = t.verdict === 'accept' ? 'good' : (t.verdict === 'pass' ? 'bad' : (t.verdict === 'consider' ? 'warn' : ''));
      return '<tr' + (t.key === r.aptType ? ' class="is-current"' : '') + '>' +
        '<th scope="row">' + esc(t.fullLabel) + (t.key === r.aptType ? ' <span class="tag">선택</span>' : '') + '</th>' +
        '<td data-label="도보·승강기">' + minText(t.walkMin) + ' · ' + minText(t.elevatorMin) + '</td>' +
        '<td data-label="총 소요">' + minText(t.totalMin) + '</td>' +
        '<td data-label="순수익">' + won(t.net) + '</td>' +
        '<td data-label="실질 시급">' + won(t.effectiveHourly) + '</td>' +
        '<td data-label="판정">' + esc(VERDICT_TEXT[t.verdict] || '–') + '</td></tr>';
    }).join(''));

    if (r.fee > 0) {
      var diffText = r.breakEvenFee > r.fee
        ? won(r.breakEvenFee - r.fee) + ' 부족'
        : (r.fee > r.breakEvenFee ? won(r.fee - r.breakEvenFee) + ' 여유' : '딱 맞음');
      setText('pf-note',
        kmText(r.distanceKm) + ' 주행 ' + minText(r.driveMin) + ' + 도보·승강기·픽업 ' +
        minText(r.walkMin + r.elevatorMin + r.handleMin) + ' = 총 ' + minText(r.totalMin) + '. ' +
        '배달료 ' + won(r.fee) + '에서 비용 ' + won(r.cost) + '을 빼면 순수익 ' + won(r.net) + ', 실질 시급 ' + won(r.effectiveHourly) + '. ' +
        '목표 시급 ' + won(r.targetHourly) + '에 닿는 손익분기 배달료는 ' + won(r.breakEvenFee) + '입니다(' + diffText + ').');
    } else {
      setText('pf-note', '배달료를 입력하면 손익분기 배달료와 부족·여유 금액이 함께 표시됩니다.');
    }
  }

  var aptSel = $('pf-apt');
  if (aptSel) {
    aptSel.addEventListener('change', function () { applyAptDefaults(); renderProfit(); });
  }
  [].slice.call(document.querySelectorAll('#panel-profit input, #panel-profit select')).forEach(function (el) {
    el.addEventListener('input', renderProfit);
    el.addEventListener('change', renderProfit);
  });

  /* ------------------------------------------- 2) 키워드 패스 기준표 */

  function storeGet(key) {
    try { return (window.localStorage && window.localStorage.getItem) ? window.localStorage.getItem(key) : null; }
    catch (e) { return null; }
  }
  function storeSet(key, value) {
    try { if (window.localStorage && window.localStorage.setItem) { window.localStorage.setItem(key, value); return true; } }
    catch (e) { /* 저장이 막힌 환경(사생활 보호 모드 등) */ }
    return false;
  }
  function storeRemove(key) {
    try { if (window.localStorage && window.localStorage.removeItem) window.localStorage.removeItem(key); }
    catch (e) { /* noop */ }
  }

  var keywords = [];

  function loadKeywords() {
    var raw = storeGet(C.BASIS.keywordStorageKey);
    keywords = C.parseKeywords(raw);
    return keywords;
  }

  function saveKeywords() {
    storeSet(C.BASIS.keywordStorageKey, C.serializeKeywords(keywords));
  }

  function renderKeywords() {
    var list = $('kw-list');
    if (list) {
      if (!keywords.length) {
        list.innerHTML = '<li class="kw-empty">등록된 기피 키워드가 없습니다. 위에서 단지 이름이나 조건을 추가하세요.</li>';
      } else {
        list.innerHTML = keywords.map(function (item, i) {
          var feeText = item.minFee > 0
            ? won(item.minFee) + ' 이상이면 통과'
            : '예외 없음 · 항상 패스';
          return '<li class="kw-item">' +
            '<span class="kw-word">' + esc(item.keyword) + '</span>' +
            '<span class="kw-fee">' + esc(feeText) + '</span>' +
            '<button type="button" class="btn-ghost kw-del" data-idx="' + i + '" aria-label="' + esc(item.keyword) + ' 삭제">삭제</button>' +
            '</li>';
        }).join('');
      }
    }
    setText('kw-count', String(keywords.length));
    renderSimulator();
  }

  function addKeyword() {
    var word = String(val('kw-word') || '').trim();
    var minFee = Math.max(0, Math.round(numInput('kw-min')));
    if (!word) {
      setText('kw-msg', '기피 키워드를 입력하세요.');
      return;
    }
    var norm = C.normalizeText(word);
    var existing = -1;
    for (var i = 0; i < keywords.length; i++) {
      if (C.normalizeText(keywords[i].keyword) === norm) { existing = i; break; }
    }
    if (existing >= 0) {
      keywords[existing].minFee = minFee;
      setText('kw-msg', '이미 등록된 키워드라 예외 최소 금액을 ' + won(minFee) + '(으)로 바꿨습니다.');
    } else {
      keywords.push({ keyword: word, minFee: minFee });
      setText('kw-msg', '추가했습니다: ' + word + (minFee > 0 ? ' · ' + won(minFee) + ' 이상이면 통과' : ' · 예외 없음'));
    }
    keywords = C.sanitizeKeywords(keywords);
    saveKeywords();
    var w = $('kw-word'); if (w) w.value = '';
    var m = $('kw-min'); if (m) m.value = '';
    renderKeywords();
  }

  var kwAddBtn = $('kw-add');
  if (kwAddBtn) kwAddBtn.addEventListener('click', addKeyword);
  ['kw-word', 'kw-min'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('keydown', function (e) {
      if (e && e.key === 'Enter') {
        if (e.preventDefault) e.preventDefault();
        addKeyword();
      }
    });
  });

  var kwClearBtn = $('kw-clear');
  if (kwClearBtn) {
    kwClearBtn.addEventListener('click', function () {
      keywords = [];
      saveKeywords();
      setText('kw-msg', '등록된 키워드를 모두 지웠습니다.');
      renderKeywords();
    });
  }

  var kwListEl = $('kw-list');
  if (kwListEl) {
    kwListEl.addEventListener('click', function (e) {
      var t = e && e.target;
      var idx = (t && t.getAttribute) ? t.getAttribute('data-idx') : null;
      if ((idx === null || idx === undefined) && t && t.parentNode && t.parentNode.getAttribute) {
        idx = t.parentNode.getAttribute('data-idx');
      }
      if (idx === null || idx === undefined) return;
      var n = Number(idx);
      if (!isFinite(n) || n < 0 || n >= keywords.length) return;
      var removed = keywords.splice(n, 1)[0];
      saveKeywords();
      setText('kw-msg', '삭제했습니다: ' + removed.keyword);
      renderKeywords();
    });
  }

  function renderSimulator() {
    var text = String(val('sim-text') || '');
    var fee = numInput('sim-fee');
    var res = C.evaluateCall(keywords, { text: text, fee: fee });

    if (!text.trim()) {
      setTag('sim-verdict', '–', '');
      setText('sim-detail', '단지명과 배달료를 넣으면 등록된 키워드와 비교합니다.');
      setText('sim-threshold', '');
      setHTML('sim-hits', '');
      return;
    }

    if (res.matchedCount === 0) {
      setTag('sim-verdict', '통과', 'good');
      setText('sim-detail', '등록된 기피 키워드와 일치하는 내용이 없습니다. 지금 기준으로는 패스 조건이 아닙니다.');
      setText('sim-threshold', '');
      setHTML('sim-hits', '');
      return;
    }

    if (res.decision === 'pass') {
      setTag('sim-verdict', '패스', 'bad');
      var blocking = res.matched.filter(function (m) { return !m.exceptionMet; });
      var names = blocking.map(function (m) { return '‘' + m.keyword + '’'; }).join(', ');
      setText('sim-detail', names + ' 포함 · 배달료 ' + won(fee) + ' — 예외 최소 금액을 넘지 못해 패스 조건입니다.');
      if (res.requiredFee === null) {
        setText('sim-threshold', '예외 최소 금액이 없는 키워드가 있어 배달료와 관계없이 항상 패스입니다.');
      } else {
        setText('sim-threshold', '배달료가 ' + won(res.requiredFee) + ' 이상이면 통과합니다 (' + won(res.shortfall) + ' 부족).');
      }
    } else {
      setTag('sim-verdict', '통과 (예외 적용)', 'good');
      var names2 = res.matched.map(function (m) { return '‘' + m.keyword + '’'; }).join(', ');
      setText('sim-detail', names2 + ' 포함 · 배달료 ' + won(fee) + ' — 예외 최소 금액을 충족해 통과합니다.');
      setText('sim-threshold', '예외 금액 이상이라 패스하지 않습니다.');
    }

    setHTML('sim-hits', res.matched.map(function (m) {
      var feeLabel = m.minFee > 0 ? won(m.minFee) + ' 이상 통과' : '예외 없음 · 항상 패스';
      return '<span class="chip">' + esc(m.keyword) + ' · ' + esc(feeLabel) + '</span>';
    }).join(''));
  }

  ['sim-text', 'sim-fee'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', renderSimulator);
    el.addEventListener('change', renderSimulator);
  });

  /* ------------------------------------------- 3) 통제 단지 지연 소명 */

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayString() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function nowTimeString() {
    var d = new Date();
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function delayInput() {
    return {
      complexName: val('dl-name'),
      date: val('dl-date'),
      arrive: val('dl-arrive'),
      walkStart: val('dl-walk'),
      delivered: val('dl-deliver'),
      orderNo: val('dl-order'),
      reason: val('dl-reason')
    };
  }

  function hasDraftContent(v) {
    return ['complexName', 'arrive', 'walkStart', 'delivered', 'orderNo', 'reason'].some(function (key) {
      return String(v[key] == null ? '' : v[key]).trim() !== '';
    });
  }

  function saveDelayDraft() {
    var v = delayInput();
    if (hasDraftContent(v)) storeSet(C.BASIS.delayDraftKey, JSON.stringify(v));
    else storeRemove(C.BASIS.delayDraftKey);
  }

  function loadDelayDraft() {
    var raw = storeGet(C.BASIS.delayDraftKey);
    if (!raw) return;
    try {
      var data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return;
      var map = {
        complexName: 'dl-name', date: 'dl-date', arrive: 'dl-arrive', walkStart: 'dl-walk',
        delivered: 'dl-deliver', orderNo: 'dl-order', reason: 'dl-reason'
      };
      Object.keys(map).forEach(function (key) {
        if (typeof data[key] === 'string') {
          var el = $(map[key]);
          if (el) el.value = data[key];
        }
      });
    } catch (e) { /* 깨진 초안은 무시 */ }
  }

  function renderDelay() {
    var input = delayInput();
    var r = C.delayRecord(input);
    var statement = (r.valid && r.sequenceOk) ? C.buildStatement(input) : '';

    var box = $('dl-text');
    if (box) box.value = statement;

    setText('dl-wait', (r.valid && r.sequenceOk) ? r.waitMin + '분' : '–');
    setText('dl-final', (r.valid && r.sequenceOk) ? r.finalMin + '분' : '–');
    setText('dl-total', (r.valid && r.sequenceOk) ? r.totalMin + '분' : '–');

    if (!r.valid) {
      setTag('dl-verdict', '기록 대기', '');
      setText('dl-warn', '단지명과 도착·도보 출발·전달 완료 시각을 모두 입력하면 소명 문구가 자동으로 만들어집니다.');
    } else if (!r.sequenceOk) {
      setTag('dl-verdict', '시각 확인 필요', 'bad');
      setText('dl-warn', '시각 순서가 맞지 않습니다. 도착 → 도보 출발 → 전달 완료 순으로 다시 확인하세요.');
    } else {
      setTag('dl-verdict', '소명 문구 준비됨', 'good');
      setText('dl-warn', '도착 후 ' + r.waitMin + '분 대기, 도보 출발 후 ' + r.finalMin + '분 — 단지 도착 후 총 ' + r.totalMin + '분 체류로 기록됐습니다.');
    }
    saveDelayDraft();
  }

  function stampTime(inputId) {
    var el = $(inputId);
    if (el) el.value = nowTimeString();
    var d = $('dl-date');
    if (d && !d.value) d.value = todayString();
    setText('dl-copy-status', '');
    renderDelay();
  }

  [['dl-btn-arrive', 'dl-arrive'], ['dl-btn-walk', 'dl-walk'], ['dl-btn-deliver', 'dl-deliver']].forEach(function (pair) {
    var b = $(pair[0]);
    if (b) b.addEventListener('click', function () { stampTime(pair[1]); });
  });

  function fallbackCopy(box) {
    try {
      if (box.focus) box.focus();
      if (box.select) box.select();
      var ok = document.execCommand && document.execCommand('copy');
      setText('dl-copy-status', ok
        ? '복사됨 — 플랫폼 이의신청 입력란에 붙여넣으세요.'
        : '복사 버튼이 막혔습니다. 문구를 길게 눌러 직접 복사하세요.');
    } catch (e) {
      setText('dl-copy-status', '복사 버튼이 막혔습니다. 문구를 길게 눌러 직접 복사하세요.');
    }
  }

  var dlCopyBtn = $('dl-copy');
  if (dlCopyBtn) {
    dlCopyBtn.addEventListener('click', function () {
      var box = $('dl-text');
      var text = box ? String(box.value || '') : '';
      if (!text) {
        setText('dl-copy-status', '복사할 소명 문구가 아직 없습니다.');
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        try {
          var p = navigator.clipboard.writeText(text);
          if (p && typeof p.then === 'function') {
            p.then(function () {
              setText('dl-copy-status', '복사됨 — 플랫폼 이의신청 입력란에 붙여넣으세요.');
            }, function () { fallbackCopy(box); });
          } else {
            setText('dl-copy-status', '복사됨 — 플랫폼 이의신청 입력란에 붙여넣으세요.');
          }
        } catch (e) {
          fallbackCopy(box);
        }
      } else {
        fallbackCopy(box);
      }
    });
  }

  var dlResetBtn = $('dl-reset');
  if (dlResetBtn) {
    dlResetBtn.addEventListener('click', function () {
      var d = $('dl-date'); if (d) d.value = todayString();
      ['dl-name', 'dl-arrive', 'dl-walk', 'dl-deliver', 'dl-order', 'dl-reason'].forEach(function (id) {
        var el = $(id);
        if (el) el.value = '';
      });
      setText('dl-copy-status', '기록을 지웠습니다.');
      renderDelay();
    });
  }

  [].slice.call(document.querySelectorAll('#panel-delay input, #panel-delay select')).forEach(function (el) {
    el.addEventListener('input', renderDelay);
    el.addEventListener('change', renderDelay);
  });

  /* ------------------------------------------------------------- 초기화 */

  var dateEl = $('dl-date');
  if (dateEl && !dateEl.value) dateEl.value = todayString();

  loadKeywords();
  loadDelayDraft();
  syncTabFromHash();
  renderProfit();
  renderKeywords();
  renderDelay();
}());
