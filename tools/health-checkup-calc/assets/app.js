/*!
 * 2027 건강검진 · 국가암검진 대상자 판정 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.HealthCheckup;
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
  function checked(id) { var el = $(id); return !!(el && el.checked); }

  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }

  var FIELDS = ['pf-year', 'pf-birth', 'pf-sex', 'pf-missed', 'gn-insured',
    'ca-smoke', 'ca-packs', 'ca-smoke-years', 'ca-quit-years', 'ca-liver', 'ca-colon'];

  function profile() {
    return {
      year: val('pf-year'),
      birthYear: val('pf-birth'),
      sex: val('pf-sex'),
      missedLastYear: checked('pf-missed'),
      insured: val('gn-insured'),
      smokeStatus: val('ca-smoke'),
      packsPerDay: val('ca-packs'),
      smokeYears: val('ca-smoke-years'),
      quitYears: val('ca-quit-years'),
      liverHigh: checked('ca-liver'),
      colonExempt: checked('ca-colon')
    };
  }

  function cancerInput(p) {
    return {
      year: p.year, birthYear: p.birthYear, sex: p.sex, smokeStatus: p.smokeStatus,
      packsPerDay: p.packsPerDay, smokeYears: p.smokeYears, quitYears: p.quitYears,
      liverHigh: p.liverHigh, colonExempt: p.colonExempt
    };
  }

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['general', 'cancer', 'items'];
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

  /* ------------------------------------------------ 1) 일반건강검진 대상 */

  function renderGeneral() {
    var p = profile();
    var r = C.generalCheckup({
      year: p.year, birthYear: p.birthYear, sex: p.sex, insured: p.insured, missedLastYear: p.missedLastYear
    });

    if (!r.valid) {
      setTag('gn-verdict', '입력 확인', 'bad');
      setText('gn-verdict-detail', r.detail);
      setText('gn-note', '');
      setHTML('gn-checks', '');
      setHTML('gn-items', '');
      var emptyBox = $('gn-copy-text');
      if (emptyBox) emptyBox.value = '';
      return r;
    }

    var kind = r.status === 'eligible' ? 'good' : (r.status === 'offyear' ? 'wolse' : 'bad');
    setTag('gn-verdict', r.headline, kind);
    setText('gn-verdict-detail', r.detail);
    setText('gn-note', r.note || '–');

    setHTML('gn-checks', r.checks.map(function (c) {
      var badgeText, badgeKind;
      if (c.key === 'parity') {
        badgeText = c.ok ? '맞음' : '차례 아님';
        badgeKind = c.ok ? 'good' : 'wolse';
      } else if (c.key === 'type') {
        badgeText = c.ok ? '충족' : '미달';
        badgeKind = c.ok ? 'good' : 'bad';
      } else {
        badgeText = c.ok ? '해당' : '해당 없음';
        badgeKind = c.ok ? 'good' : 'wolse';
      }
      return '<tr><th scope="row">' + esc(c.label) + '<span class="check-src">' + esc(c.source) + '</span></th>' +
        '<td><span class="tag tag-' + badgeKind + '">' + badgeText + '</span></td>' +
        '<td class="check-detail">' + esc(c.detail) + '</td></tr>';
    }).join(''));

    setHTML('gn-items', r.items.length ? r.items.map(function (it) {
      return '<li><b>' + esc(it.name) + '</b> — ' + esc(it.rule) + '. ' + esc(it.tip) + '</li>';
    }).join('') : '<li class="is-empty">이번 나이에 추가되는 성·연령별 항목은 없습니다. 공통 항목(진찰·혈액·요검사·구강검진 등)만 받습니다.</li>');

    var box = $('gn-copy-text');
    if (box) box.value = buildCopyText(p);

    return r;
  }

  function buildCopyText(p) {
    var g = C.generalCheckup({
      year: p.year, birthYear: p.birthYear, sex: p.sex, insured: p.insured, missedLastYear: p.missedLastYear
    });
    if (!g.valid) return '';
    var c = C.cancerScreening(cancerInput(p));
    var lines = [];
    lines.push('[' + g.year + '년 건강검진 대상 판정]');
    lines.push(g.birthYear + '년생(' + (p.sex === 'female' ? '여성' : '남성') + ', ' + g.age + '세) · ' + g.label);
    lines.push('일반건강검진: ' + g.headline + ' — ' + g.detail);
    if (g.items.length) {
      lines.push('이번 나이 추가 검사: ' + g.items.map(function (it) { return it.name; }).join(', '));
    }
    lines.push('국가암검진: ' + c.summary);
    lines.push('- 국민건강보험공단 건강검진 실시안내 기준(2026년 12월 확인). 개인별 대상은 공단 건강검진 대상 조회(1577-1000)로 확인하세요.');
    return lines.join('\n');
  }

  /* ------------------------------------------------ 2) 국가암검진 대상 */

  function renderCancer() {
    var p = profile();
    var quitWrap = $('ca-quit-wrap');
    if (quitWrap) quitWrap.hidden = p.smokeStatus !== 'quit';

    var r = C.cancerScreening(cancerInput(p));

    if (!r.valid) {
      setText('ca-packyears', '갑년 = 하루 흡연량(갑) × 흡연 기간(년). 폐암 검진은 30갑년 이상이 기준입니다.');
      setTag('ca-summary-tag', '입력 확인', 'bad');
      setText('ca-summary-detail', r.summary);
      setText('ca-note', '');
      setHTML('ca-table', '');
      return r;
    }

    setText('ca-packyears', '갑년 = 하루 흡연량 × 흡연 기간 → 현재 ' + r.packYears + '갑년 (폐암 검진 기준 30갑년 이상)');

    if (r.count > 0) {
      setTag('ca-summary-tag', r.count + '개 암종 대상', 'good');
    } else {
      setTag('ca-summary-tag', '이번 해 해당 암종 없음', 'wolse');
    }
    setText('ca-summary-detail', r.summary);
    setText('ca-note', r.note || '–');

    setHTML('ca-table', r.rows.map(function (row) {
      var cls = row.eligible ? ' class="is-current"' : ((row.state === 'not' || row.state === 'age') ? ' class="is-none"' : '');
      var badgeKind = row.eligible ? 'good' : ((row.state === 'wait' || row.state === 'skip') ? 'wolse' : 'bad');
      return '<tr' + cls + '><th scope="row">' + esc(row.name) + '</th>' +
        '<td class="cell-verdict" data-label="이번 해"><span class="tag tag-' + badgeKind + '">' + esc(row.stateLabel) + '</span></td>' +
        '<td data-label="판정 사유">' + esc(row.reason) + '</td>' +
        '<td data-label="검진 방법">' + esc(row.method) + '</td>' +
        '<td data-label="주기">' + esc(row.cycle) + '</td>' +
        '<td data-label="본인부담">' + esc(row.cost) + '</td></tr>';
    }).join(''));

    return r;
  }

  /* ---------------------------------------------- 3) 나이별 검사 항목 */

  function renderItems() {
    var p = profile();
    var r = C.itemsTable({ year: p.year, birthYear: p.birthYear, sex: p.sex });

    if (!r.valid) {
      setText('it-summary', r.summary);
      setHTML('it-now', '');
      setHTML('it-table', '');
      return r;
    }

    setText('it-summary', r.summary);

    var cur = r.rows.filter(function (it) { return it.current; });
    setHTML('it-now', cur.length ? cur.map(function (it) {
      return '<li><b>' + esc(it.name) + '</b> — ' + esc(it.detail) + '</li>';
    }).join('') : '<li class="is-empty">이번 나이에 해당하는 성·연령별 항목은 없습니다. 일반검진 대상이면 공통 항목만 받습니다.</li>');

    setHTML('it-table', r.rows.map(function (row) {
      return '<tr' + (row.current ? ' class="is-current"' : '') + '><th scope="row">' + esc(row.name) + '</th>' +
        '<td data-label="대상 나이 · 주기">' + esc(row.rule) + '</td>' +
        '<td data-label="올해">' + (row.current ? '<span class="tag tag-good">해당</span>' : '–') + '</td>' +
        '<td data-label="안내">' + esc(row.detail) + '</td></tr>';
    }).join(''));

    return r;
  }

  /* ------------------------------------------------------------ 이벤트 */

  function renderAll() {
    renderGeneral();
    renderCancer();
    renderItems();
  }

  var birthEl = $('pf-birth');
  if (birthEl) {
    birthEl.addEventListener('input', function () {
      var digits = String(birthEl.value || '').replace(/[^0-9]/g, '').slice(0, 4);
      if (digits !== birthEl.value) birthEl.value = digits;
      renderAll();
    });
  }

  FIELDS.forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', renderAll);
    el.addEventListener('change', renderAll);
  });

  var copyBtn = $('gn-copy');
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var box = $('gn-copy-text');
      var text = box ? String(box.value || '') : '';
      if (!text) {
        setText('gn-copy-status', '복사할 결과가 없습니다.');
        return;
      }
      function fallback() {
        try {
          if (box.focus) box.focus();
          if (box.select) box.select();
          var ok = document.execCommand && document.execCommand('copy');
          setText('gn-copy-status', ok
            ? '복사됨 — 메모·채팅에 붙여넣으세요.'
            : '복사 버튼이 막혔습니다. 요약 상자를 길게 눌러 직접 복사하세요.');
        } catch (e) {
          setText('gn-copy-status', '복사 버튼이 막혔습니다. 요약 상자를 길게 눌러 직접 복사하세요.');
        }
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        try {
          var pr = navigator.clipboard.writeText(text);
          if (pr && typeof pr.then === 'function') {
            pr.then(function () { setText('gn-copy-status', '복사됨 — 메모·채팅에 붙여넣으세요.'); }, fallback);
          } else {
            setText('gn-copy-status', '복사됨 — 메모·채팅에 붙여넣으세요.');
          }
        } catch (e) {
          fallback();
        }
      } else {
        fallback();
      }
    });
  }

  /* ------------------------------------------------------------ 초기 렌더 */

  renderAll();
  syncTabFromHash();
})();
