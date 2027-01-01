/*!
 * 자동차세 · 1월 연납 할인 · 전기차 세금 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.CarTaxCalc;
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
  function signedWon(n) {
    var v = Math.round(Number(n) || 0);
    if (v === 0) return '0원';
    return (v > 0 ? '+' : '−') + won(Math.abs(v));
  }
  function pctInt(rate) { return Math.round((Number(rate) || 0) * 100) + '%'; }
  function pct2(rate) { return ((Number(rate) || 0) * 100).toFixed(2) + '%'; }

  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }

  /* 앱인토스 포팅 훅: 사이트에서는 window.ZenithAIT·ZenithTrack이 없으므로 아무 일도 하지 않는다. */
  var touched = { calc: false, ten: false, acq: false };
  function panelVisible(id) { var el = $(id); return !!(el && !el.hidden); }
  function guard(slot, panelId) { return touched[slot] === true && panelVisible(panelId); }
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

  /* ------------------------------------------------------------ 입력 읽기 */

  function profile() {
    return {
      kind: val('pf-kind') || 'ice',
      cc: val('pf-cc'),
      regYear: val('pf-reg-year'),
      regMonth: val('pf-reg-month'),
      taxYear: val('pf-tax-year')
    };
  }

  function acqInput() {
    return {
      type: val('acq-type') || 'new',
      kind: val('acq-kind') || 'normal',
      price: val('acq-price'),
      marketPrice: val('acq-market'),
      year: val('acq-year') || C.BASIS.year,
      evEligible: val('acq-kind') !== 'ev' || val('acq-ev-eligible') !== 'no'
    };
  }

  var ACQ_KIND_NAMES = {
    normal: '일반 승용', compact: '경차(경형)', ev: '전기차', hydrogen: '수소전기차', hybrid: '하이브리드'
  };
  function acqKindName(k) { return ACQ_KIND_NAMES[k] || '일반 승용'; }

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['calc', 'ten', 'acq'];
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
    tab.addEventListener('click', function () {
      if (TAB_IDS[i]) touched[TAB_IDS[i]] = true;
      selectTab(i, false);
      renderAll();
    });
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

  /* ------------------------------------------ 1. 자동차세 · 연납 할인 */

  function copyCalcText(info, pt, jan) {
    var q = info.profile;
    var lines = [];
    lines.push('[자동차세 · 1월 연납 할인 — ' + q.taxYear + '년]');
    lines.push('· 조건: ' + C.kindName(info.kind) + (info.isEv ? '' : ' ' + fmt(info.cc) + 'cc') +
      ' · 최초등록 ' + q.regYear + '년 ' + q.regMonth + '월');
    if (info.isEv) {
      lines.push('· 연세액: ' + won(info.total) + ' (자동차세 ' + won(info.tax) + ' + 지방교육세 ' + won(info.edu) + ' · 차령 경감 없음)');
    } else {
      lines.push('· 연세액: ' + won(info.total) + ' (자동차세 ' + won(info.tax) + ' + 지방교육세 ' + won(info.edu) + ')');
    }
    lines.push('· 1월 연납: ' + won(jan.total) + ' (공제 ' + won(jan.discount) + ', 총 ' + won(jan.saving) + ' 절감 · ' + pct2(jan.savingPct) + ')');
    pt.rows.slice(1).forEach(function (r) {
      lines.push('· ' + r.label + ' (' + r.period + '): ' + won(r.total) + (r.saving ? ' (' + won(r.saving) + ' 절감)' : ''));
    });
    lines.push('· 기준: 지방세법 제127조·제128조·제151조, 시행령 제122조·제125조(2026.12. 현행). 참고용입니다.');
    return lines.join('\n');
  }

  function renderCalc() {
    var info = C.annualTax(profile());
    var pt = C.prepayTable(info);
    var q = info.profile;
    var jan = pt.rows[0];

    setTag('ct-verdict', jan.saving > 0 ? '1월 연납 ' + won(jan.saving) + ' 절감' : '연납 절감 없음', jan.saving > 0 ? 'good' : '');

    var depText;
    if (info.isEv) {
      depText = '전기·수소차 정액 100,000원(차령 경감 없음)';
    } else if (info.regH1) {
      depText = '차령 ' + info.n1 + '년 → ' + pctInt(info.dep1) + ' 경감';
    } else {
      depText = '1기분 차령 ' + info.n1 + '년(' + pctInt(info.dep1) + ') · 2기분 차령 ' + info.n2 + '년(' + pctInt(info.dep2) + ')';
    }
    setText('ct-detail', q.taxYear + '년 · ' + C.kindName(info.kind) +
      (info.isEv ? '' : ' ' + fmt(info.cc) + 'cc') +
      ' · 최초등록 ' + q.regYear + '년 ' + q.regMonth + '월 · ' + depText);
    setText('ct-next', '연세액 ' + won(info.total) + ' → 1월 연납 ' + won(jan.total) +
      ' (' + won(jan.saving) + ' 절감 · ' + pct2(jan.savingPct) + ')');
    setText('ct-note', q.taxYear + '년 연납 기간과 대상은 위택스·서울 이택스 또는 관할 지자체에서 확인하세요. 표준세율로 계산한 추정치입니다.');
    setText('ct-auto', pt.autoJune
      ? '연세액 10만원 이하 차량은 ' + q.taxYear + '년 6월 일괄 부과 시 제2기분의 5%(' + won(pt.autoJune.discount) +
        ')가 자동 공제되어 ' + won(pt.autoJune.total) + '이 됩니다(지방세법 제128조 제4항).'
      : '');

    setText('ct-annual', won(info.total));
    setText('ct-jan', won(jan.total));
    setText('ct-save', won(jan.saving));

    var b = [];
    if (info.isEv) {
      b.push(row3('자동차세 과세표준', won(info.A), '그 밖의 승용자동차 정액(비영업용)'));
      b.push(row3('차령 경감', '적용 없음', '전기·수소차는 정액 과세라 차령 경감(제127조①2호) 대상이 아닙니다'));
      b.push(row3('제1기분 자동차세', won(info.q1), '연 100,000원 ÷ 2'));
      b.push(row3('제2기분 자동차세', won(info.q2), '연 100,000원 ÷ 2'));
    } else {
      b.push(row3('배기량 기준 세액 (A)', won(info.A), fmt(info.cc) + 'cc × ' + info.rate + '원 (' + info.bracket + ')'));
      if (info.regH1) {
        b.push(row3('차령 경감', pctInt(info.dep1), '차령 ' + info.n1 + '년 → 5% × (n−2), 12년 초과는 12년으로 계산'));
      } else {
        b.push(row3('차령 경감', pctInt(info.dep1) + ' / ' + pctInt(info.dep2),
          '하반기(7~12월) 등록: 1기분 차령 ' + info.n1 + '년 · 2기분 차령 ' + info.n2 + '년'));
      }
      b.push(row3('제1기분 자동차세', won(info.q1), 'A/2 − (A/2 × 5%)(n−2) · 10원 미만 절사'));
      b.push(row3('제2기분 자동차세', won(info.q2), 'A/2 − (A/2 × 5%)(n−2) · 10원 미만 절사'));
    }
    b.push(row3('지방교육세 (30%)', won(info.edu), '기분세액 × 30% · 기분별 10원 미만 절사'));
    b.push('<tr class="is-total"><th scope="row">연세액 합계</th><td data-label="금액">' + won(info.total) +
      '</td><td data-label="계산 근거">자동차세 ' + won(info.tax) + ' + 지방교육세 ' + won(info.edu) + '</td></tr>');
    setHTML('ct-breakdown', b.join(''));

    var ph = pt.rows.map(function (r) {
      var cls = r.key === 'jan' ? ' class="is-next"' : '';
      return '<tr' + cls + '>' +
        '<th scope="row">' + esc(r.label) + '<br><small>' + esc(r.period) + '</small></th>' +
        '<td data-label="공제액">' + (r.discount ? won(r.discount) : '–') + '</td>' +
        '<td data-label="납부 자동차세">' + won(r.tax) + '</td>' +
        '<td data-label="지방교육세">' + won(r.edu) + '</td>' +
        '<td data-label="총 납부액"><b>' + won(r.total) + '</b></td>' +
        '<td data-label="절감액">' + (r.saving ? won(r.saving) + ' (' + pct2(r.savingPct) + ')' : '기준') + '</td></tr>';
    }).join('');
    setHTML('ct-prepay', ph);

    var box = $('ct-copy-text'); if (box) box.value = copyCalcText(info, pt, jan);
    return { total: info.total, janTotal: jan.total, saving: jan.saving };
  }

  function row3(label, value, note) {
    return '<tr><th scope="row">' + esc(label) + '</th><td data-label="금액">' + value +
      '</td><td data-label="계산 근거">' + esc(note) + '</td></tr>';
  }

  /* -------------------------------------- 2. 배기량·차령별 10년 비교 */

  function comparisonText(diff) {
    if (diff === 0) return '두 차종의 세액이 같음';
    return (diff > 0 ? '전기차가 ' : '내연차가 ') + won(Math.abs(diff)) + ' 적음';
  }

  function copyTenText(res) {
    var lines = [];
    lines.push('[배기량·차령별 ' + res.years + '년 보유 총액 비교]');
    lines.push('· ' + fmt(res.cc) + 'cc 내연차 ' + res.years + '년 누적: ' + won(res.iceAnnual) +
      ' (1월 연납 시 ' + won(res.icePrepay) + ' · ' + won(res.icePrepaySaving) + ' 절감)');
    lines.push('· 전기차 ' + res.years + '년 누적: ' + won(res.evAnnual) +
      ' (1월 연납 시 ' + won(res.evPrepay) + ' · ' + won(res.evPrepaySaving) + ' 절감)');
    lines.push('· 분납 시 ' + comparisonText(res.diffAnnual) + ' (1월 연납 시 ' + comparisonText(res.diffPrepay) + ')');
    lines.push('· 가정: 신차(차령 1년차)부터 보유, 기산일 1~6월, 표준세율, 매년 1월 연납 공제 5% 일할 반영. 참고용입니다.');
    return lines.join('\n');
  }

  function renderTen() {
    var cc = Number(val('ten-cc')) || 1999;
    var years = Number(val('ten-years')) || 10;
    var res = C.tenYear({ cc: cc, years: years, taxYear: C.BASIS.taxYearDefault });
    var pre = C.tenYearPresets({ years: years, taxYear: C.BASIS.taxYearDefault });

    setTag('tn-verdict', comparisonText(res.diffAnnual), 'good');
    setText('tn-detail', res.taxYear + '년 신차부터 ' + res.years + '년 보유 · 내연차 ' + fmt(res.cc) + 'cc(' + C.ccRate(res.cc) + '원/cc) vs 전기차 정액 13만원 · 기산일 1~6월 가정');
    setText('tn-next', res.years + '년 누적 ' + won(res.iceAnnual) + ' vs 전기차 ' + won(res.evAnnual) +
      ' · 매년 1월 연납 시 ' + won(res.icePrepay) + ' vs ' + won(res.evPrepay) +
      ' (절감 ' + won(res.icePrepaySaving) + ' / ' + won(res.evPrepaySaving) + ')');
    setText('tn-note', '1월 연납 공제액은 연세액 × 남은 기간(평년 334/365, 윤년 335/366) × 5% · 전기차는 차령 경감이 없어 ' + res.years + '년 내내 연 130,000원입니다.');

    setText('tn-ice', won(res.iceAnnual));
    setText('tn-ev', won(res.evAnnual));
    setText('tn-diff', won(res.diffAnnual));

    var html = res.rows.map(function (r) {
      return '<tr>' +
        '<th scope="row">' + r.year + '년차 <small>(' + pctInt(r.dep) + ')</small></th>' +
        '<td data-label="내연차 연세액">' + won(r.annual) + '</td>' +
        '<td data-label="내연차 1월 연납">' + won(r.prepay) + '</td>' +
        '<td data-label="전기차 연세액">' + won(r.evAnnual) + '</td>' +
        '<td data-label="전기차 1월 연납">' + won(r.evPrepay) + '</td>' +
        '<td data-label="전기차 대비 차이">' + won(r.diffAnnual) + '</td></tr>';
    }).join('');
    setHTML('tn-table', html);

    var ph = pre.rows.map(function (r) {
      var sign = r.diffAnnual >= 0 ? '' : '−';
      return '<tr' + (r.cc === res.cc ? ' class="is-next"' : '') + '>' +
        '<th scope="row">' + esc(r.label) + '</th>' +
        '<td data-label="' + res.years + '년 누적(분납)">' + won(r.iceAnnual) + '</td>' +
        '<td data-label="' + res.years + '년 누적(1월 연납)">' + won(r.icePrepay) + '</td>' +
        '<td data-label="연납 절감">' + won(r.icePrepaySaving) + '</td>' +
        '<td data-label="전기차 대비 차이">' + sign + won(Math.abs(r.diffAnnual)) + '</td></tr>';
    }).join('');
    setHTML('tn-presets', ph);

    var box = $('tn-copy-text'); if (box) box.value = copyTenText(res);
    return { years: res.years, iceAnnual: res.iceAnnual, evAnnual: res.evAnnual, diff: res.diffAnnual };
  }

  /* ------------------------------------------ 3. 신차·중고차 취득세 */

  function copyAcqText(r) {
    var lines = [];
    lines.push('[신차 · 중고차 취득세 — ' + acqKindName(r.kind) + ' ' + r.year + '년 취득]');
    lines.push('· 조건: ' + (r.type === 'new' ? '신차' : '중고차') + ' · ' + acqKindName(r.kind) +
      ' · ' + (r.type === 'new' ? '부가세 포함 ' : '취득가 ') + won(r.price) +
      (r.type === 'used' && r.market ? ' · 시가표준액 ' + won(r.market) : ''));
    lines.push('· 과세표준: ' + won(r.base) + ' × ' + pctInt(r.rate) + ' = ' + won(r.tax));
    lines.push('· 감면: ' + (r.credit ? '−' + won(r.credit) + ' (' + r.creditReason + ')' : '해당 없음 (' + r.creditReason + ')'));
    lines.push('· 납부할 취득세: ' + won(r.final) + ' (지방교육세·농어촌특별세 없음)');
    lines.push('· 등록 공채 매입비·번호판 대행료 등 부대비용 제외. 참고용입니다.');
    return lines.join('\n');
  }

  function renderAcq() {
    var input = acqInput();
    var r = C.acquisition(input);
    var eligibility = $('acq-ev-field');
    if (eligibility) eligibility.hidden = r.kind !== 'ev';
    var grid = C.acquisitionGrid(input);
    setText('aq-caption', r.year + '년 신차 취득세 비교 · 부가세 포함 가격 · ' +
      (input.evEligible ? '고시 대상 전기차 기준' : '전기차 감면 제외'));

    var tagText, tagKind = '';
    if (r.credit > 0) { tagText = '감면 ' + won(r.credit) + ' 적용'; tagKind = 'good'; }
    else if (r.kind === 'ev' && input.evEligible && r.year > 2029) { tagText = '감면 재확인 필요'; }
    else if (r.kind === 'hybrid') { tagText = '하이브리드 감면 종료'; }
    else { tagText = '감면 없음'; }
    setTag('aq-verdict', tagText, tagKind);

    setText('aq-detail', (r.type === 'new' ? '신차' : '중고차') + ' · ' + acqKindName(r.kind) + ' · ' + r.year + '년 취득 · ' +
      (r.type === 'new' ? '부가세 포함 ' : '취득가 ') + won(r.price) + ' → 과세표준 ' + won(r.base) +
      ' × ' + pctInt(r.rate) + ' = ' + won(r.tax));
    setText('aq-next', '납부할 취득세 ' + won(r.final) + (r.credit > 0 ? ' (감면 ' + won(r.credit) + ' 반영)' : '') +
      ' · 자동차 취득세에는 지방교육세·농어촌특별세가 없습니다');
    setText('aq-note', '등록 공채 매입비·번호판 대행료 등 부대비용은 제외 · ' + r.creditReason);

    setText('aq-base', won(r.base));
    setText('aq-tax', won(r.tax));
    setText('aq-final', won(r.final));

    var b = [];
    b.push(row3('취득가격', won(r.price) + (r.type === 'new' ? ' (부가세 포함)' : ''), r.type === 'new' ? '가격표·견적서 금액' : '중고차 실제 취득가격'));
    b.push(row3('과세표준', won(r.base), r.baseNote));
    b.push(row3('세율', pctInt(r.rate), r.kind === 'compact' ? '경자동차 4% (지방세법 제12조①2가 단서)' : '비영업용 승용자동차 7% (지방세법 제12조①2가)'));
    b.push(row3('산출세액', won(r.tax), '과세표준 × 세율 · 10원 미만 절사'));
    b.push(row3('감면', r.credit ? '−' + won(r.credit) : '–', r.creditReason));
    b.push('<tr class="is-total"><th scope="row">납부할 취득세</th><td data-label="금액">' + won(r.final) +
      '</td><td data-label="계산 근거">산출세액 − 감면 · 지방교육세·농어촌특별세 없음</td></tr>');
    setHTML('aq-breakdown', b.join(''));

    var gh = grid.map(function (g) {
      return '<tr>' +
        '<th scope="row">' + won(g.price) + '</th>' +
        '<td data-label="일반 승용 7%">' + won(g.normal) + '</td>' +
        '<td data-label="전기차 (감면 후)">' + won(g.ev) + '</td>' +
        '<td data-label="경차 (감면 후)">' + won(g.compact) + '</td></tr>';
    }).join('');
    setHTML('aq-grid', gh);

    var box = $('aq-copy-text'); if (box) box.value = copyAcqText(r);
    return { final: r.final, tax: r.tax, credit: r.credit };
  }

  /* ------------------------------------------------------------ 전체 렌더 */

  function renderAll() {
    var a = renderCalc();
    var b = renderTen();
    var c = renderAcq();

    if (a && guard('calc', 'panel-calc')) {
      AIT('calc', '자동차세·연납 할인', '연세액 ' + won(a.total), [
        { label: '연세액', value: a.total, format: 'won', better: 'lower' },
        { label: '1월 연납 절감', value: a.saving, format: 'won', better: 'higher' }
      ]);
    }
    if (b && guard('ten', 'panel-ten')) {
      AIT('ten', '배기량·차령별 ' + b.years + '년 비교', comparisonText(b.diff), [
        { label: '내연차 ' + b.years + '년 누적', value: b.iceAnnual, format: 'won', better: 'lower' },
        { label: '전기차 ' + b.years + '년 누적', value: b.evAnnual, format: 'won', better: 'lower' }
      ]);
    }
    if (c && guard('acq', 'panel-acq')) {
      AIT('acq', '신차·중고차 취득세', '납부할 취득세 ' + won(c.final), [
        { label: '납부할 취득세', value: c.final, format: 'won', better: 'lower' },
        { label: '산출세액', value: c.tax, format: 'won', better: 'lower' }
      ]);
    }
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

  var PROFILE_FIELDS = ['pf-kind', 'pf-cc', 'pf-reg-year', 'pf-reg-month', 'pf-tax-year'];
  var TEN_FIELDS = ['ten-cc', 'ten-years'];
  var ACQ_FIELDS = ['acq-type', 'acq-kind', 'acq-price', 'acq-market', 'acq-year', 'acq-ev-eligible'];

  function bindFields(ids, slot) {
    ids.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var on = function () { touched[slot] = true; renderAll(); };
      el.addEventListener('input', on);
      el.addEventListener('change', on);
    });
  }

  bindFields(PROFILE_FIELDS, 'calc');
  bindFields(TEN_FIELDS, 'ten');
  bindFields(ACQ_FIELDS, 'acq');

  bindCopy('ct-copy', 'ct-copy-text', 'ct-copy-status');
  bindCopy('tn-copy', 'tn-copy-text', 'tn-copy-status');
  bindCopy('aq-copy', 'aq-copy-text', 'aq-copy-status');

  /* ------------------------------------------------------------ 초기 렌더 */

  renderAll();
  syncTabFromHash();
})();
