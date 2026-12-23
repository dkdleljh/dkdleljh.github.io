/*!
 * 부모급여 · 첫만남이용권 · 아동수당 통합 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.BabyBenefitCalc;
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

  function fmt(n) {
    var v = Math.round(Number(n) || 0);
    var sign = v < 0 ? '-' : '';
    return sign + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function won(n) { return fmt(n) + '원'; }
  function manwon(n) {
    var v = Math.round(Number(n) || 0);
    if (v === 0) return '0원';
    if (v % 10000 === 0) return (v / 10000) + '만원';
    return won(v);
  }
  function signedWon(n) {
    var v = Math.round(Number(n) || 0);
    if (v === 0) return '0원';
    return (v > 0 ? '+' : '−') + won(Math.abs(v));
  }

  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }

  /* ------------------------------------------------------------ 입력 읽기 */

  function profile() {
    return {
      birthOrder: val('pf-order') || 'first',
      multiple: val('pf-multiple') || '1',
      daycareStart: val('pf-daycare'),
      classType: val('pf-class') || 'auto',
      region: val('pf-region') || 'metro',
      remote: val('pf-remote') || 'no'
    };
  }

  function profileLine(r) {
    var parts = [];
    parts.push(r.orderName);
    parts.push(r.multipleName + (r.multiple > 1 ? ' ' + r.multiple + '명' : ' 1명'));
    parts.push(r.daycareName + (r.daycare !== null && r.classType !== 'auto' ? ' · ' + r.className : ''));
    parts.push(r.regionName.replace(/ \(.*$/, '') + ' (아동수당 월 ' + fmt(r.childAllowanceMonthly) + '원)');
    if (r.remote) parts.push('분만취약지');
    return parts.join(' · ');
  }

  // 어린이집 반 편성에 따른 설명용 금액(0~11개월)
  function classAmounts(r) {
    var upper = r.classType === 'age1';
    return {
      label: upper ? '0세 1세반 상위 편성' : '0세반',
      fee: upper ? 515000 : 584000,
      cash: upper ? 485000 : 416000,
      extra: upper ? ' (0세반 차액 41.6만원 + 상위 편성 추가 6.9만원, 추가분은 보육료를 결제한 달의 다음 달 지급)' : ''
    };
  }

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['total', 'timeline', 'compare'];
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
    if (window.ZenithTrack && window.ZenithTrack.calcComplete) {
      try { window.ZenithTrack.calcComplete(TAB_IDS[index]); } catch (e2) { /* 무시 */ }
    }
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

  /* ------------------------------------------------ 1. 출생아 총 지원금 */

  function copyTotalText(r) {
    var lines = [];
    lines.push('[부모급여 · 첫만남이용권 · 아동수당 — 출생아 총 지원금]');
    lines.push('· ' + profileLine(r));
    lines.push('· 총 지원금: ' + won(r.grandTotal) + ' (현금 ' + won(r.cashTotal) + ' + 바우처·포인트 ' + won(r.voucherTotal) + ')');
    lines.push('· 첫만남이용권: ' + won(r.firstMeeting));
    lines.push('· 임신·출산 진료비: ' + won(r.pregnancy));
    lines.push('· 부모급여: 현금 ' + won(r.parentCash) + (r.parentVoucher > 0 ? ' + 보육료 바우처 ' + won(r.parentVoucher) : ''));
    lines.push('· 아동수당: ' + won(r.childAllowance) + ' (월 ' + won(r.childAllowanceMonthly) + ' × 156개월, 2026년생 기준 0~155개월)');
    lines.push('· 가정양육수당: ' + won(r.homeCare) + ' (24~85개월 기준)');
    lines.push('· 기준: 아동수당법·시행령(2026.12.), 보건복지부 2026년 부모급여·보육료 안내. 참고용입니다.');
    return lines.join('\n');
  }

  function renderTotal() {
    var r = C.totalSupport(profile());
    setTag('bb-verdict', '총 ' + won(r.grandTotal), 'good');
    setText('bb-detail', profileLine(r) + ' · 0~155개월 합계');
    setText('bb-next', '현금 ' + won(r.cashTotal) + ' + 바우처·포인트 ' + won(r.voucherTotal) +
      ' · 1명당 ' + won(r.perChild.grand));

    var note;
    if (r.daycare === null) {
      note = '가정양육 기준입니다. 첫만남이용권 ' + won(r.firstMeeting) + '은 국민행복카드 포인트(출생일부터 2년), ' +
        '임신·출산 진료비 ' + won(r.pregnancy) + '은 진료비 전용 바우처로 지급됩니다.';
    } else if (r.daycare < 12) {
      var c0 = classAmounts(r);
      note = c0.label + ' 어린이집 입소 기준: 영유아보육료 ' + won(r.parentVoucher) + ' 바우처 + 부모급여 차액 현금 ' + won(r.parentCash) +
        c0.extra + '. 1세(12~23개월)는 보육료 바우처만 지원되고 차액 현금은 없습니다.';
    } else if (r.daycare < 24) {
      var c12 = (r.classType === 'age0')
        ? '0세반(보육료 58.4만원)'
        : '1세반(보육료 51.5만원)';
      note = '어린이집 ' + r.daycare + '개월 입소 기준: 0~11개월은 부모급여 현금, 12~23개월은 ' + c12 +
        ' 바우처로 바뀌며 차액 현금은 없습니다. 어린이집 이용 중에는 가정양육수당이 나오지 않습니다.';
    } else {
      note = '어린이집 입소 전까지는 부모급여·가정양육수당을 받고, 입소한 달부터는 가정양육수당이 중단됩니다. ' +
        '24개월 이후 어린이집 보육료(2세반 등)는 이 계산기의 합계에 넣지 않았습니다.';
    }
    setText('bb-note', note);

    setText('bb-cash', won(r.cashTotal));
    setText('bb-voucher', won(r.voucherTotal));
    setText('bb-grand', won(r.grandTotal));

    var html = r.rows.map(function (row) {
      return '<tr' +
        (row.amount === 0 ? ' class="is-muted"' : '') + '>' +
        '<th scope="row">' + esc(row.label) + '</th>' +
        '<td data-label="지급 방식">' + esc(row.kindLabel) + '</td>' +
        '<td data-label="금액">' + (row.amount === 0 ? '해당 없음' : won(row.amount)) + '</td></tr>';
    }).join('');
    html += '<tr class="is-total"><th scope="row">총 지원금</th><td data-label="지급 방식">현금 + 바우처·포인트</td>' +
      '<td data-label="금액">' + won(r.grandTotal) + '</td></tr>';
    setHTML('bb-table', html);

    var box = $('bb-copy-text'); if (box) box.value = copyTotalText(r);
    return r;
  }

  /* ------------------------------------------ 2. 월별·연령별 타임라인 */

  function copyTimelineText(tl) {
    var r = tl.total;
    var lines = [];
    lines.push('[월별·연령별 수령 타임라인 — ' + profileLine(r) + ']');
    lines.push('· 일시금: 첫만남이용권 ' + won(r.firstMeeting) + ' + 임신·출산 진료비 ' + won(r.pregnancy) + ' = ' + won(tl.oneTime));
    lines.push('· 0~11개월: 월 ' + won(tl.m0.grand));
    lines.push('· 12~23개월: 월 ' + won(tl.m12.grand));
    lines.push('· 24~85개월: 월 ' + won(tl.m24.grand) + ' (아동수당' + (tl.m24.homeCare > 0 ? ' + 가정양육수당' : '') + ')');
    lines.push('· 86~155개월: 월 ' + won(tl.months[100].grand) + ' (아동수당)');
    lines.push('· 0~155개월 합계: ' + won(r.grandTotal) + ' (현금 ' + won(r.cashTotal) + ' + 바우처·포인트 ' + won(r.voucherTotal) + ')');
    lines.push('· 아동수당은 2017년 이후 출생아 기준 13세 생일이 속한 달의 전달까지(2026년생 0~155개월) 지급됩니다. 참고용입니다.');
    return lines.join('\n');
  }

  function renderTimeline() {
    var tl = C.monthlyTimeline(profile());
    var r = tl.total;

    setTag('tl-verdict', '0~155개월 · 총 ' + won(r.grandTotal), 'good');
    setText('tl-detail', profileLine(r) + ' · 아동수당은 13세 생일이 속한 달의 전달까지(0~155개월)');
    setText('tl-next', '일시금 ' + won(tl.oneTime) + ' (첫만남이용권 ' + won(r.firstMeeting) + ' + 임신·출산 진료비 ' + won(r.pregnancy) + ')은 출생 전후 한 번에 지급됩니다.');

    var note;
    if (r.daycare === null) {
      note = '0~23개월은 부모급여(0세 월 100만원·1세 월 50만원), 24~85개월은 가정양육수당(월 10만원), 아동수당은 0~155개월 내내 월 ' + won(r.childAllowanceMonthly) + '입니다.';
    } else {
      note = '어린이집 ' + r.daycare + '개월 입소 기준입니다. 입소한 달부터 부모급여는 보육료 바우처(차액 현금)로 바뀌고 24개월 이후 가정양육수당은 나오지 않습니다.' +
        (r.classType === 'auto' ? '' : ' 반 편성은 ' + r.className + ' 기준입니다.');
    }
    setText('tl-note', note);

    setText('tl-m0', won(tl.m0.grand));
    setText('tl-m12', won(tl.m12.grand));
    setText('tl-m24', won(tl.m24.grand));

    var html = tl.bands.map(function (b) {
      return '<tr>' +
        '<th scope="row">' + esc(b.label) + '</th>' +
        '<td data-label="부모급여(현금)">' + (b.parentCash ? won(b.parentCash) : '–') + '</td>' +
        '<td data-label="보육료·차액">' + (b.parentVoucher ? won(b.parentVoucher) : '–') + '</td>' +
        '<td data-label="아동수당">' + (b.childAllowance ? won(b.childAllowance) : '–') + '</td>' +
        '<td data-label="가정양육수당">' + (b.homeCare ? won(b.homeCare) : '–') + '</td>' +
        '<td data-label="합계">' + won(b.grand) + '</td></tr>';
    }).join('');
    setHTML('tl-table', html);

    var monthHtml = '';
    for (var i = 0; i < 36; i++) {
      var m = tl.months[i];
      monthHtml += '<tr>' +
        '<th scope="row">' + m.month + '개월</th>' +
        '<td data-label="부모급여(현금)">' + (m.parentCash ? won(m.parentCash) : '–') + '</td>' +
        '<td data-label="보육료(바우처)">' + (m.parentVoucher ? won(m.parentVoucher) : '–') + '</td>' +
        '<td data-label="아동수당">' + (m.childAllowance ? won(m.childAllowance) : '–') + '</td>' +
        '<td data-label="가정양육수당">' + (m.homeCare ? won(m.homeCare) : '–') + '</td>' +
        '<td data-label="월 합계">' + won(m.grand) + '</td></tr>';
    }
    setHTML('tl-month-table', monthHtml);

    var box = $('tl-copy-text'); if (box) box.value = copyTimelineText(tl);
    return tl;
  }

  /* -------------------------------------- 3. 어린이집 이용 차액 비교 */

  function copyCompareText(cp) {
    var s = cp.selected;
    var h = cp.home;
    var lines = [];
    lines.push('[어린이집 이용 시 부모급여·양육수당 차액 비교]');
    lines.push('· 가정양육(미이용): 총 ' + won(h.grandTotal) + ' (현금 ' + won(h.cashTotal) + ' + 바우처·포인트 ' + won(h.voucherTotal) + ')');
    lines.push('· 어린이집 ' + (s.startMonth === null ? '미이용' : s.startMonth + '개월 입소') + ': 총 ' + won(s.grandTotal) +
      ' (현금 ' + won(s.cashTotal) + ' + 바우처·포인트 ' + won(s.voucherTotal) + ')');
    lines.push('· 차이: ' + signedWon(cp.diff) + ' (현금 ' + signedWon(cp.diffCash) + ', 바우처 ' + signedWon(cp.diffVoucher) + ')');
    lines.push('· 0세 0세반: 보육료 58.4만원 + 부모급여 차액 41.6만원 / 0세 1세반 상위 편성: 51.5만원 + 48.5만원 / 1세: 보육료 51.5만원(0세반 58.4만원), 차액 없음');
    lines.push('· 기준: 2026년 영유아보육료 단가(아이사랑 공지), 아동수당법. 참고용입니다.');
    return lines.join('\n');
  }

  function renderCompare() {
    var cp = C.daycareCompare(profile());
    var s = cp.selected;
    var h = cp.home;
    var r = C.totalSupport(profile());

    setTag('cp-verdict', s.startMonth === null ? '가정양육 · 총 ' + won(h.grandTotal) : '어린이집 ' + s.startMonth + '개월 입소 · 총 ' + won(s.grandTotal), 'good');
    setText('cp-detail', profileLine(r) + ' · 0~155개월 합계 (현금 + 바우처·포인트)');
    setText('cp-next', '가정양육 대비 ' + signedWon(cp.diff) + ' · 현금 ' + signedWon(cp.diffCash) + ' / 바우처·포인트 ' + signedWon(cp.diffVoucher));

    var note;
    if (s.startMonth === null) {
      note = '위 입력의 어린이집 입소 월령이 비어 있어 가정양육 기준으로 비교했습니다. 어린이집 입소 월령을 넣으면 그 시점 기준으로 바뀝니다.';
    } else if (s.startMonth === 0) {
      var c0 = classAmounts(r);
      note = '출생 직후 ' + c0.label + ' 입소 기준: 보육료 ' + manwon(c0.fee) + '(바우처) + 차액 ' + manwon(c0.cash) + '(현금)으로 부모급여 100만원이 나뉘어 지급됩니다.' + c0.extra +
        '. 1세(12~23개월)는 보육료 바우처만 나오고 차액 현금은 없습니다.';
    } else if (s.startMonth < 12) {
      var c1 = classAmounts(r);
      note = s.startMonth + '개월 입소 기준: 입소 전까지 부모급여 현금 100만원, 입소한 달부터 보육료 ' + manwon(c1.fee) + ' + 차액 ' + manwon(c1.cash) + '이 나옵니다.' + c1.extra;
    } else if (s.startMonth < 24) {
      var c12 = (r.classType === 'age0') ? '0세반(보육료 58.4만원)' : '1세반(보육료 51.5만원)';
      note = s.startMonth + '개월 입소 기준: 입소 전까지 부모급여 현금(1세 월 50만원), 입소한 달부터는 ' + c12 + ' 바우처로 바뀌고 차액 현금은 없습니다.';
    } else {
      note = s.startMonth + '개월 입소 기준: 그 전까지 가정양육수당(월 10만원)을 받고, 입소한 달부터 가정양육수당이 중단됩니다. 24개월 이후 어린이집 보육료는 별도 바우처로 지원됩니다.';
    }
    setText('cp-note', note);

    setText('cp-home', won(h.grandTotal));
    setText('cp-daycare', won(s.grandTotal));
    setText('cp-diff', signedWon(cp.diff));

    var html = cp.scenarios.map(function (sc) {
      var isSel = sc.key === cp.selectedKey;
      var isHome = sc.key === 'none';
      return '<tr' + (isSel ? ' class="is-next"' : '') + '>' +
        '<th scope="row">' + esc(sc.label) + (isHome ? ' · 기준' : '') + (isSel ? ' <span class="row-note">내 조건</span>' : '') + '</th>' +
        '<td data-label="부모급여 현금">' + won(sc.parentCash) + '</td>' +
        '<td data-label="보육료 바우처">' + (sc.parentVoucher ? won(sc.parentVoucher) : '–') + '</td>' +
        '<td data-label="가정양육수당">' + (sc.homeCare ? won(sc.homeCare) : '–') + '</td>' +
        '<td data-label="아동수당">' + won(sc.childAllowance) + '</td>' +
        '<td data-label="총 지원">' + won(sc.grandTotal) + '</td></tr>';
    }).join('');
    setHTML('cp-table', html);

    var box = $('cp-copy-text'); if (box) box.value = copyCompareText(cp);
    return cp;
  }

  function renderAll() {
    renderTotal();
    renderTimeline();
    renderCompare();
  }

  /* -------------------------------------------------------- 결과 복사 */

  function bindCopy(buttonId, boxId, statusId) {
    var btn = $(buttonId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var box = $(boxId);
      var text = box ? String(box.value || '') : '';
      if (!text) {
        setText(statusId, '복사할 결과가 없습니다.');
        return;
      }
      function fallback() {
        try {
          if (box.focus) box.focus();
          if (box.select) box.select();
          var ok = document.execCommand && document.execCommand('copy');
          setText(statusId, ok
            ? '복사됨 — 메모·채팅에 붙여넣으세요.'
            : '복사 버튼이 막혔습니다. 요약 상자를 길게 눌러 직접 복사하세요.');
        } catch (e) {
          setText(statusId, '복사 버튼이 막혔습니다. 요약 상자를 길게 눌러 직접 복사하세요.');
        }
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        try {
          var pr = navigator.clipboard.writeText(text);
          if (pr && typeof pr.then === 'function') {
            pr.then(function () { setText(statusId, '복사됨 — 메모·채팅에 붙여넣으세요.'); }, fallback);
          } else {
            setText(statusId, '복사됨 — 메모·채팅에 붙여넣으세요.');
          }
        } catch (e) {
          fallback();
        }
      } else {
        fallback();
      }
    });
  }

  /* ---------------------------------------------------------- 이벤트 연결 */

  var FIELDS = ['pf-order', 'pf-multiple', 'pf-daycare', 'pf-class', 'pf-region', 'pf-remote'];

  FIELDS.forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', renderAll);
    el.addEventListener('change', renderAll);
  });

  bindCopy('bb-copy', 'bb-copy-text', 'bb-copy-status');
  bindCopy('tl-copy', 'tl-copy-text', 'tl-copy-status');
  bindCopy('cp-copy', 'cp-copy-text', 'cp-copy-status');

  /* ------------------------------------------------------------ 초기 렌더 */

  renderAll();
  syncTabFromHash();
})();
