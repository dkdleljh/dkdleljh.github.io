/*!
 * 결혼 준비 예산 · 축의금·식대 손익 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.WeddingBudgetCalc;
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
  function numVal(id) { return val(id).trim() === '' ? NaN : Number(val(id)); }
  function checked(id) { var el = $(id); return !!(el && el.checked); }
  function setInputValue(id, v) { var el = $(id); if (el) el.value = v; }
  function setChecked(id, v) { var el = $(id); if (el) el.checked = !!v; }
  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }
  function won(n) { return C.formatWon(n); }
  function signedWon(n) {
    var v = Math.round(Number(n) || 0);
    if (v > 0) return '+' + C.formatWon(v);
    return C.formatWon(v);
  }

  function lsGet(key, fallback) {
    try {
      if (window.localStorage) {
        var raw = window.localStorage.getItem(key);
        return raw === null || raw === undefined ? fallback : raw;
      }
    } catch (e) { /* 무시 */ }
    return fallback;
  }
  function lsSet(key, value) {
    try { if (window.localStorage) window.localStorage.setItem(key, value); } catch (e) { /* 무시 */ }
  }
  function lsRemove(key) {
    try { if (window.localStorage) window.localStorage.removeItem(key); } catch (e) { /* 무시 */ }
  }

  /* 앱인토스 포팅 훅: 사이트에서는 window.ZenithAIT·ZenithTrack이 없으므로 아무 일도 하지 않는다. */
  var activeCalculation = '';
  function recalc(key, render) {
    activeCalculation = key;
    try { render(); } finally { activeCalculation = ''; }
  }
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

  var TABS = ['budget', 'gift', 'timeline'];
  var LS_CHECK = 'zenith_wedding_budget_checklist_v1';

  /* ------------------------------------------------------------ 기본값 */

  var BD_DEFAULTS = {
    'bd-target': '50000000',
    'bd-venue': '15000000', 'bd-sdme': '10000000', 'bd-honeymoon': '8000000',
    'bd-jewelry': '8000000', 'bd-home': '7000000', 'bd-reserve': '2000000',
    'bd-groom-support': '10000000', 'bd-bride-support': '10000000',
    'bd-my-ratio': '50', 'bd-months': '12'
  };
  var GF_DEFAULTS = {
    'gf-guaranteed': '200', 'gf-guests': '180', 'gf-meal': '70000',
    'gf-hall': '3000000', 'gf-decor': '2000000', 'gf-gift': '100000',
    'gf-favor': '10000', 'gf-extra': '0'
  };

  /* -------------------------------------------------- ① 총예산·항목별 배분 */

  function readBudget() {
    return {
      target: numVal('bd-target'),
      amounts: {
        venue: numVal('bd-venue'), sdme: numVal('bd-sdme'), honeymoon: numVal('bd-honeymoon'),
        jewelry: numVal('bd-jewelry'), home: numVal('bd-home'), reserve: numVal('bd-reserve')
      },
      supportGroom: numVal('bd-groom-support'),
      supportBride: numVal('bd-bride-support'),
      myRatio: numVal('bd-my-ratio'),
      months: numVal('bd-months')
    };
  }

  function budgetCopyText(r) {
    var lines = [];
    lines.push('[결혼 준비 예산 배분 계산]');
    lines.push('총예산 목표: ' + won(r.target));
    if (r.status === 'over') lines.push('항목 합계: ' + won(r.total) + ' (목표보다 ' + won(r.over) + ' 초과)');
    else if (r.status === 'under') lines.push('항목 합계: ' + won(r.total) + ' (목표보다 ' + won(r.remaining) + ' 여유)');
    else lines.push('항목 합계: ' + won(r.total) + ' (목표와 일치)');
    r.rows.forEach(function (row) {
      lines.push('- ' + row.name + ': ' + won(row.amount) + ' (' + C.formatPercent(row.share) + ')');
    });
    if (r.cuts.length) {
      lines.push('초과분 ' + won(r.over) + ' 줄이기(비중 비례): ' + r.cuts.map(function (c) {
        return c.name + ' ' + won(c.amount);
      }).join(', '));
    }
    lines.push('');
    lines.push('[비용 분담]');
    lines.push('신랑측 지원: ' + won(r.supportGroom) + ' · 신부측 지원: ' + won(r.supportBride) + ' · 양가 지원 합계: ' + won(r.supportTotal));
    lines.push('커플 부담: ' + won(r.coupleTotal) + ' (본인 ' + C.formatPercent(r.ratio) + ' → ' + won(r.myShare) + ', 상대방 → ' + won(r.partnerShare) + ')');
    if (r.months > 0) {
      lines.push(r.months + '개월 남음 → 월 저축 목표: 본인 ' + won(r.myMonthly) + ' · 상대방 ' + won(r.partnerMonthly) + ' (합계 ' + won(r.coupleMonthly) + ')');
    }
    lines.push('※ 항목별 금액은 예시 기본값이며 실제 비용은 지역·업체·시즌에 따라 다릅니다.');
    return lines.join('\n');
  }

  function clearBudget(r) {
    ['bd-stat-target', 'bd-stat-total', 'bd-stat-diff', 'bd-stat-couple'].forEach(function (id) { setText(id, '–'); });
    setTag('bd-verdict', '입력 확인', 'bad');
    setText('bd-detail', r.reason);
    setText('bd-warn', '');
    setHTML('bd-rows', '<tr><td colspan="3">값을 확인하세요.</td></tr>');
    setHTML('bd-split-rows', '<tr><td colspan="2">값을 확인하세요.</td></tr>');
    setInputValue('bd-copy-text', '');
  }

  function renderBudget() {
    var r = C.budgetPlan(readBudget());
    if (!r.valid) { clearBudget(r); return; }

    setText('bd-stat-target', won(r.target));
    setText('bd-stat-total', won(r.total));
    if (r.status === 'over') {
      setText('bd-stat-diff', '초과 ' + won(r.over));
      setTag('bd-verdict', '예산 초과', 'bad');
      setText('bd-detail', '항목 합계 ' + won(r.total) + '원이 목표 예산보다 ' + won(r.over) + ' 많습니다.');
    } else if (r.status === 'under') {
      setText('bd-stat-diff', '여유 ' + won(r.remaining));
      setTag('bd-verdict', '여유 있음', 'good');
      setText('bd-detail', '항목 합계 ' + won(r.total) + '원으로 목표 예산보다 ' + won(r.remaining) + ' 남습니다.');
    } else {
      setText('bd-stat-diff', '0원');
      setTag('bd-verdict', '목표 일치', 'good');
      setText('bd-detail', '항목 합계 ' + won(r.total) + '원으로 목표 예산과 정확히 같습니다.');
    }
    setText('bd-stat-couple', won(r.coupleTotal));

    var rows = [];
    r.rows.forEach(function (row) {
      var width = Math.max(0, Math.min(100, row.share));
      rows.push('<tr><th scope="row">' + esc(row.name) + '</th>' +
        '<td data-label="금액">' + won(row.amount) + '</td>' +
        '<td data-label="비중"><span class="ratio-bar"><span style="width:' + width.toFixed(1) + '%"></span></span>' +
        C.formatPercent(row.share) + '</td></tr>');
    });
    rows.push('<tr><th scope="row">합계</th><td data-label="금액"><b>' + won(r.total) + '</b></td><td data-label="비중">100%</td></tr>');
    setHTML('bd-rows', rows.join(''));

    var warns = [];
    if (r.over > 0) {
      if (r.cuts.length) {
        warns.push('초과분 ' + won(r.over) + '을(를) 항목 비중대로 나눠 줄이면 ' +
          r.cuts.map(function (c) { return c.name + ' ' + won(c.amount); }).join(', ') + '입니다.');
      } else {
        warns.push('항목 금액을 입력하면 초과분을 줄이는 예시를 보여 드립니다.');
      }
    }
    if (r.total > 0 && r.reserveShort > 0) {
      warns.push('예비비가 항목 합계의 10%(권장 ' + won(r.reserveRecommended) + ')보다 ' + won(r.reserveShort) + ' 적습니다.');
    }
    if (r.supportSurplus > 0) {
      warns.push('양가 지원금이 항목 합계보다 ' + won(r.supportSurplus) + ' 많아 커플 부담은 0원입니다.');
    }
    setText('bd-warn', warns.join(' '));

    var split = [];
    split.push('<tr><th scope="row">신랑측 지원금</th><td>' + won(r.supportGroom) + '</td></tr>');
    split.push('<tr><th scope="row">신부측 지원금</th><td>' + won(r.supportBride) + '</td></tr>');
    split.push('<tr><th scope="row">양가 지원 합계</th><td>' + won(r.supportTotal) + '</td></tr>');
    split.push('<tr><th scope="row">커플 부담 합계 (항목 합계 − 양가 지원)</th><td><b>' + won(r.coupleTotal) + '</b></td></tr>');
    split.push('<tr><th scope="row">본인 부담 (' + C.formatPercent(r.ratio) + ')</th><td>' + won(r.myShare) + '</td></tr>');
    split.push('<tr><th scope="row">상대방 부담 (' + C.formatPercent(100 - r.ratio) + ')</th><td>' + won(r.partnerShare) + '</td></tr>');
    if (r.months > 0) {
      split.push('<tr><th scope="row">월 저축 목표 · 본인 (' + r.months + '개월)</th><td>' + won(r.myMonthly) + '</td></tr>');
      split.push('<tr><th scope="row">월 저축 목표 · 상대방 (' + r.months + '개월)</th><td>' + won(r.partnerMonthly) + '</td></tr>');
    } else {
      split.push('<tr><th scope="row">월 저축 목표</th><td>남은 개월 수를 1 이상 입력하면 계산합니다.</td></tr>');
    }
    setHTML('bd-split-rows', split.join(''));

    setInputValue('bd-copy-text', budgetCopyText(r));

    if (activeCalculation === 'bd') {
      AIT('budget', '결혼 준비 예산 배분', '항목 합계 ' + won(r.total), [
        { label: '항목 합계', value: r.total, format: 'won', better: 'lower' },
        { label: '목표 대비 과부족', value: r.diff, format: 'won', better: 'higher' }
      ]);
    }
  }

  /* ---------------------------------------------- ② 하객·축의금·식대 손익 */

  function readGift() {
    return {
      guaranteed: numVal('gf-guaranteed'), guests: numVal('gf-guests'), mealCost: numVal('gf-meal'),
      hallFee: numVal('gf-hall'), decorFee: numVal('gf-decor'), giftAvg: numVal('gf-gift'),
      favorCost: numVal('gf-favor'), extraCost: numVal('gf-extra'),
      billing: checked('gf-bill-actual') ? 'actual' : 'max'
    };
  }

  function netLabel(n) {
    if (n > 0) return '흑자 ' + won(n);
    if (n < 0) return '부담 ' + won(-n);
    return '0원';
  }

  function giftCopyText(r) {
    var lines = [];
    lines.push('[결혼식 축의금·식대 손익 계산]');
    lines.push('보증인원 ' + C.formatNumber(r.guaranteed) + '명 · 예상 실제 하객 ' + C.formatNumber(r.guests) + '명 · 식대 ' + won(r.mealCost) + '/인 (' + (r.billing === 'actual' ? '실제 하객 기준' : '보증인원 기준') + ')');
    lines.push('총 축의금: ' + won(r.giftTotal) + ' (평균 ' + won(r.giftAvg) + ' × ' + C.formatNumber(r.guests) + '명)');
    lines.push('총 비용: ' + won(r.totalCost));
    r.rows.forEach(function (row) {
      lines.push('- ' + row.name + ': ' + won(row.amount) + (row.note ? ' (' + row.note + ')' : ''));
    });
    lines.push('손익: ' + netLabel(r.net));
    lines.push('손익분기 하객 수: ' + (r.breakevenGuests === null ? '없음 (하객 1명당 순기여가 0 이하)' : C.formatNumber(r.breakevenGuests) + '명'));
    if (r.emptySeats > 0) lines.push('보증인원 미달 ' + C.formatNumber(r.emptySeats) + '명 → 빈자리 식대 ' + won(r.emptySeatCost));
    return lines.join('\n');
  }

  function clearGift(r) {
    ['gf-stat-gift', 'gf-stat-cost', 'gf-stat-net', 'gf-stat-breakeven'].forEach(function (id) { setText(id, '–'); });
    setTag('gf-verdict', '입력 확인', 'bad');
    setText('gf-detail', r.reason);
    setText('gf-warn', '');
    setHTML('gf-rows', '<tr><td colspan="3">값을 확인하세요.</td></tr>');
    setHTML('gf-sim-rows', '<tr><td colspan="6">값을 확인하세요.</td></tr>');
    setInputValue('gf-copy-text', '');
  }

  function renderGift() {
    var r = C.giftLedger(readGift());
    if (!r.valid) { clearGift(r); return; }

    setText('gf-stat-gift', won(r.giftTotal));
    setText('gf-stat-cost', won(r.totalCost));
    setText('gf-stat-net', r.net > 0 ? '흑자 ' + won(r.surplus) : (r.net < 0 ? '부담 ' + won(r.burden) : '0원'));
    setText('gf-stat-breakeven', r.breakevenGuests === null ? '없음' : C.formatNumber(r.breakevenGuests) + '명');

    if (r.status === 'surplus') {
      setTag('gf-verdict', '흑자', 'good');
      setText('gf-detail', '축의금 ' + won(r.giftTotal) + ' − 총 비용 ' + won(r.totalCost) + ' = ' + won(r.surplus) + '이 남습니다.');
    } else if (r.status === 'deficit') {
      setTag('gf-verdict', '부담 발생', 'bad');
      setText('gf-detail', '축의금 ' + won(r.giftTotal) + ' − 총 비용 ' + won(r.totalCost) + ' = ' + won(r.burden) + '을 더 부담합니다.');
    } else {
      setTag('gf-verdict', '손익 0', '');
      setText('gf-detail', '축의금과 총 비용이 정확히 같습니다.');
    }
    setText('gf-warn', r.warnings.join(' '));

    var rows = [];
    r.rows.forEach(function (row) {
      rows.push('<tr><th scope="row">' + esc(row.name) + '</th><td data-label="금액">' + won(row.amount) + '</td><td data-label="비고">' + esc(row.note || '–') + '</td></tr>');
    });
    rows.push('<tr><th scope="row">총 비용</th><td data-label="금액"><b>' + won(r.totalCost) + '</b></td><td data-label="비고">식대 ' + C.formatNumber(r.billedGuests) + '인 기준</td></tr>');
    rows.push('<tr><th scope="row">총 축의금</th><td data-label="금액">' + won(r.giftTotal) + '</td><td data-label="비고">' + C.formatNumber(r.guests) + '명 × ' + won(r.giftAvg) + '</td></tr>');
    rows.push('<tr><th scope="row">손익 (축의금 − 총 비용)</th><td data-label="금액"><b>' + netLabel(r.net) + '</b></td><td data-label="비고">' + (r.net < 0 ? '실질 부담액' : '남는 금액') + '</td></tr>');
    setHTML('gf-rows', rows.join(''));

    var sim = [];
    r.sim.forEach(function (row) {
      var isBase = row.pct === 100;
      var delta = row.delta === null ? '–' : (row.delta > 0 ? '+' + won(row.delta) : (row.delta < 0 ? '−' + won(-row.delta) : '0원'));
      sim.push('<tr' + (isBase ? ' class="is-base"' : '') + '><th scope="row">' + row.pct + '%' + (isBase ? ' (보증인원)' : '') + '</th>' +
        '<td data-label="하객 수">' + C.formatNumber(row.guests) + '명</td>' +
        '<td data-label="식대">' + won(row.meal) + '</td>' +
        '<td data-label="축의금">' + won(row.gift) + '</td>' +
        '<td data-label="순손익">' + netLabel(row.net) + '</td>' +
        '<td data-label="100% 대비">' + delta + '</td></tr>');
    });
    setHTML('gf-sim-rows', sim.join(''));

    setInputValue('gf-copy-text', giftCopyText(r));

    if (activeCalculation === 'gf') {
      AIT('gift', '축의금·식대 손익', '손익 ' + netLabel(r.net), [
        { label: '손익', value: r.net, format: 'won', better: 'higher' },
        { label: '총 비용', value: r.totalCost, format: 'won', better: 'lower' }
      ]);
    }
  }

  /* -------------------------------------------- ③ D-Day 타임라인·체크리스트 */

  var tlChecks = {};

  function loadChecks() {
    var raw = lsGet(LS_CHECK, '');
    if (!raw) return {};
    try {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.checks && typeof parsed.checks === 'object') return parsed.checks;
        return parsed;
      }
    } catch (e) { /* 무시 */ }
    return {};
  }
  function saveChecks() {
    lsSet(LS_CHECK, JSON.stringify({ checks: tlChecks }));
    setText('tl-save-msg', '이 기기에 저장했습니다.');
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateString(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function todayString() { return dateString(new Date()); }
  function datePlus(days) {
    var d = new Date();
    d.setDate(d.getDate() + days);
    return dateString(d);
  }

  function renderTimelineList() {
    var host = $('tl-list');
    if (!host) return;
    var r = C.timelinePlan({ weddingDate: val('tl-date'), today: todayString() });
    var nowPhase = r.valid ? r.phase : null;
    var html = [];
    C.PHASES.forEach(function (p) {
      var items = C.CHECKLIST.filter(function (it) { return it.phase === p.key; });
      var done = 0;
      items.forEach(function (it) { if (tlChecks[it.id]) done++; });
      html.push('<div class="bd-phase' + (p.key === nowPhase ? ' is-now' : '') + '" data-phase="' + p.key + '">');
      html.push('<div class="bd-phase-head"><h3>' + esc(p.label) + (p.key === nowPhase ? ' · 지금 여기' : '') + '</h3>');
      html.push('<small>' + esc(p.summary) + ' · ' + done + ' / ' + items.length + ' 완료</small></div>');
      html.push('<ul class="bd-list">');
      items.forEach(function (it) {
        var on = !!tlChecks[it.id];
        var pay = it.pay ? '<span class="bd-pay' + (on ? ' is-paid' : '') + '">' + esc(it.pay) + (on ? ' ✓' : '') + '</span>' : '';
        html.push('<li><input type="checkbox" id="' + it.id + '" data-ck="' + it.id + '"' + (on ? ' checked' : '') + '>' +
          '<label for="' + it.id + '">' + esc(it.text) + pay + '</label></li>');
      });
      html.push('</ul></div>');
    });
    host.innerHTML = html.join('');
  }

  function renderTimeline() {
    var today = todayString();
    var date = val('tl-date');
    var r = C.timelinePlan({ weddingDate: date, today: today });

    if (!r.valid) {
      setText('tl-dday', '–');
      setText('tl-phase-label', '예식일을 입력하세요');
      setText('tl-date-label', r.reason);
    } else {
      setText('tl-dday', r.label);
      var phaseMeta = null;
      C.PHASES.forEach(function (p) { if (p.key === r.phase) phaseMeta = p; });
      setText('tl-phase-label', phaseMeta ? phaseMeta.label : '–');
      setText('tl-date-label', r.weddingDate + ' 예식 기준 · 오늘 ' + today + ' · 약 ' + r.months + '개월');
    }

    var prog = C.checklistProgress(tlChecks, C.CHECKLIST);
    setText('tl-progress', prog.done + ' / ' + prog.total + ' 완료 (' + prog.percent + '%)');
    var bar = $('tl-bar');
    if (bar && bar.style) bar.style.width = prog.percent + '%';
    var stageText = [];
    ['계약금', '중도금', '잔금'].forEach(function (st) {
      var s = prog.payStages[st];
      stageText.push(st + ' ' + s.done + '/' + s.total);
    });
    setText('tl-pay-progress', '결제 단계 ' + prog.payDone + ' / ' + prog.payTotal + ' 완료 · ' + stageText.join(' · '));

    renderTimelineList();

    if (activeCalculation === 'tl' && r.valid) {
      AIT('timeline', '결혼 준비 D-Day', r.label, [
        { label: 'D-Day', value: r.dday, format: 'count', better: 'lower' }
      ]);
    }
  }

  function renderAll() {
    renderBudget();
    renderGift();
    renderTimeline();
  }

  /* ------------------------------------------------------------ 탭 전환 */

  function tabKeyFromHash() {
    var hash = String((window.location && window.location.hash) || '').replace('#', '');
    return TABS.indexOf(hash) >= 0 ? hash : TABS[0];
  }

  function showTab(key) {
    TABS.forEach(function (k) {
      var tab = $('tab-' + k), panel = $('panel-' + k);
      var on = k === key;
      if (tab) {
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.tabIndex = on ? 0 : -1;
        if (tab.classList && tab.classList.toggle) tab.classList.toggle('is-active', on);
      }
      if (panel) panel.hidden = !on;
    });
    try {
      if (history && history.replaceState) history.replaceState(null, '', '#' + key);
      else if (window.location) window.location.hash = '#' + key;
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
      if (!box.value) { setText(statusId, '복사할 결과가 없습니다.'); return; }
      var ok = false;
      var legacy = function () {
        try {
          box.focus && box.focus();
          box.select && box.select();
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
          if (window.ZenithTrack && window.ZenithTrack.calcComplete) window.ZenithTrack.calcComplete(slot);
          if (window.zenithTrackCopy) window.zenithTrackCopy();
        } catch (e3) { /* 무시 */ }
      }
    });
  }

  /* ------------------------------------------------------------ 입력 연결 */

  Object.keys(BD_DEFAULTS).forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { recalc('bd', renderBudget); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });
  Object.keys(GF_DEFAULTS).forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { recalc('gf', renderGift); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });
  ['gf-bill-max', 'gf-bill-actual'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { recalc('gf', renderGift); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });
  (function bindTimelineDate() {
    var el = $('tl-date');
    if (!el) return;
    var on = function () { recalc('tl', renderTimeline); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  })();
  (function bindTimelineList() {
    var host = $('tl-list');
    if (!host) return;
    host.addEventListener('change', function (ev) {
      var t = ev && ev.target;
      if (!t) return;
      var id = (t.getAttribute && t.getAttribute('data-ck')) || t.id;
      if (!id) return;
      tlChecks[id] = !!t.checked;
      saveChecks();
      renderTimeline();
      var prog = C.checklistProgress(tlChecks, C.CHECKLIST);
      AIT('timeline', '결혼 준비 체크리스트', '체크리스트 ' + prog.done + ' / ' + prog.total,
        [{ label: '완료 항목', value: prog.done, format: 'count', better: 'higher' }]);
    });
  })();

  (function bindTabs() {
    TABS.forEach(function (key) {
      var tab = $('tab-' + key);
      if (!tab) return;
      tab.addEventListener('click', function () { showTab(key); renderAll(); });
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
    var chips = document.querySelectorAll ? document.querySelectorAll('.preset-chip') : [];
    [].slice.call(chips).forEach(function (chip) {
      chip.addEventListener('click', function () {
        var raw = chip.getAttribute('data-set');
        if (!raw) return;
        var set;
        try { set = JSON.parse(raw); } catch (e) { return; }
        if (set['gf-bill-max'] !== undefined) {
          setChecked('gf-bill-max', set['gf-bill-max'] === '1');
          setChecked('gf-bill-actual', set['gf-bill-actual'] === '1');
        }
        Object.keys(set).forEach(function (id) { setInputValue(id, String(set[id])); });
        var key = String(Object.keys(set)[0] || '').slice(0, 2);
        recalc(key, renderAll);
      });
    });
  })();

  (function bindResetBudget() {
    var btn = $('bd-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Object.keys(BD_DEFAULTS).forEach(function (k) { setInputValue(k, BD_DEFAULTS[k]); });
      renderBudget();
    });
  })();

  (function bindResetGift() {
    var btn = $('gf-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Object.keys(GF_DEFAULTS).forEach(function (k) { setInputValue(k, GF_DEFAULTS[k]); });
      setChecked('gf-bill-max', true);
      setChecked('gf-bill-actual', false);
      renderGift();
    });
  })();

  (function bindResetTimeline() {
    var btn = $('tl-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      tlChecks = {};
      lsRemove(LS_CHECK);
      renderTimeline();
      setText('tl-save-msg', '체크리스트를 초기화했습니다.');
    });
  })();

  bindCopy('bd-copy', 'bd-copy-text', 'bd-copy-status', 'budget');
  bindCopy('gf-copy', 'gf-copy-text', 'gf-copy-status', 'gift');

  /* 초기화 */
  if ($('gf-bill-max') && $('gf-bill-max').checked === undefined) $('gf-bill-max').checked = true;
  if ($('tl-date') && !val('tl-date')) setInputValue('tl-date', datePlus(180));
  tlChecks = loadChecks();
  syncTabFromHash();
  try { window.addEventListener('hashchange', syncTabFromHash); } catch (e) { /* 무시 */ }

  /* 앱인토스 포팅 빌드 확인용 표식 */
  try { document.documentElement.setAttribute('data-wedding-budget-ready', '1'); } catch (e) { /* 무시 */ }
})();
