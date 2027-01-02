/*!
 * 여행 경비 예산 · 1/N 더치페이 정산 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.TripBudgetCalc;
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
  function setInputValue(id, v) { var el = $(id); if (el) el.value = v; }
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
    if (v < 0) return '−' + C.formatWon(-v);
    return '0원';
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

  var TABS = ['budget', 'split', 'checklist'];
  var LS_CHECK = 'zenith_trip_budget_checklist_v1';
  var DEFAULT_PRESET = 'japan';

  /* 현재 입력 통화와 환율 (통화를 바꿀 때 금액을 환산하기 위해 기억한다) */
  var curState = { code: 'JPY', rate: 9.5 };

  /* ------------------------------------------------------------ 기본값 */

  function budgetDefaultsFromPreset(id) {
    var p = C.presetData(id) || C.presetData(DEFAULT_PRESET);
    return {
      target: String(p.target), people: String(p.people), nights: String(p.nights),
      currency: p.currency, rate: String(p.rate), amounts: p.amounts, preset: p
    };
  }

  function applyBudgetPreset(id, silent) {
    var d = budgetDefaultsFromPreset(id);
    setInputValue('bd-target', d.target);
    setInputValue('bd-people', d.people);
    setInputValue('bd-nights', d.nights);
    setInputValue('bd-currency', d.currency);
    setInputValue('bd-rate', d.rate);
    C.CATEGORIES.forEach(function (cat) {
      setInputValue('bd-amt-' + cat.id, String(d.amounts[cat.id]));
    });
    curState.code = d.currency;
    curState.rate = C.toNum(d.rate) || 1;
    if (!silent) renderAll();
  }

  /* -------------------------------------------------- ① 총예산·항목별 배분 */

  function readBudget() {
    var amounts = {};
    C.CATEGORIES.forEach(function (cat) { amounts[cat.id] = numVal('bd-amt-' + cat.id); });
    return {
      target: numVal('bd-target'), people: numVal('bd-people'), nights: numVal('bd-nights'),
      currency: val('bd-currency'), rate: numVal('bd-rate'), amounts: amounts
    };
  }

  function budgetCopyText(r) {
    var lines = [];
    lines.push('[여행 경비 예산 배분]');
    lines.push('여행 ' + C.formatNumber(r.nights) + '박 ' + C.formatNumber(r.days) + '일 · ' + C.formatNumber(r.people) + '명 · 입력 통화 ' + C.currencyLabel(r.currency) + ' (1 ' + r.currency + ' = ' + C.formatRate(r.rate) + '원)');
    if (r.targetEntered) lines.push('총예산 목표: ' + won(r.target));
    if (r.status === 'over') lines.push('항목 합계: ' + won(r.total) + ' (목표보다 ' + won(r.over) + ' 초과)');
    else if (r.status === 'under') lines.push('항목 합계: ' + won(r.total) + ' (목표보다 ' + won(r.remaining) + ' 여유)');
    else if (r.status === 'even') lines.push('항목 합계: ' + won(r.total) + ' (목표와 일치)');
    else lines.push('항목 합계: ' + won(r.total));
    lines.push('1인당 ' + won(r.perPerson) + ' · 1일당 ' + won(r.perDay) + ' · 1인당 1일당 ' + won(r.perPersonPerDay));
    lines.push('');
    lines.push('[항목별 금액]');
    r.rows.forEach(function (row) {
      lines.push('- ' + row.name + ': ' + won(row.krw) + ' (' + C.formatPercent(row.share) + ', 1인당 ' + won(row.perPerson) + ')');
    });
    lines.push('예비비 비율: ' + C.formatPercent(r.reserveShare) + ' (권장 10% = ' + won(r.reserveRecommended) + ')');
    if (r.cuts.length) {
      lines.push('초과분 ' + won(r.over) + ' 줄이기(비중 비례): ' + r.cuts.map(function (c) {
        return c.name + ' ' + won(c.amount) + '↓';
      }).join(', '));
    }
    lines.push('※ 금액·환율은 예시 기본값이며 실제 항공권·숙박·환율과 다릅니다.');
    return lines.join('\n');
  }

  function clearBudget(r) {
    ['bd-stat-target', 'bd-stat-total', 'bd-stat-diff', 'bd-stat-perperson', 'bd-stat-perday',
      'bd-stat-perpersonday', 'bd-stat-reserve', 'bd-stat-local'].forEach(function (id) { setText(id, '–'); });
    setTag('bd-verdict', '입력 확인', 'bad');
    setText('bd-detail', r.reason);
    setText('bd-warn', '');
    setHTML('bd-rows', '<tr><td colspan="4">값을 확인하세요.</td></tr>');
    setInputValue('bd-copy-text', '');
  }

  function renderBudget() {
    var r = C.budgetPlan(readBudget());
    if (!r.valid) { clearBudget(r); return; }

    setText('bd-unit-note', '항목 금액 입력 단위: ' + C.formatForeign(0, r.currency).replace(/[\d.,]+/, '').concat(' ') + r.currency + ' (1 ' + r.currency + ' = ' + C.formatRate(r.rate) + '원)' + (r.currency === 'KRW' ? '' : ' · 입력 통화를 바꾸면 금액이 환산됩니다'));
    setText('bd-stat-target', r.targetEntered ? won(r.target) : '미입력');
    setText('bd-stat-total', won(r.total));
    if (r.status === 'over') {
      setText('bd-stat-diff', '초과 ' + won(r.over));
      setTag('bd-verdict', '예산 초과', 'bad');
      setText('bd-detail', '항목 합계 ' + won(r.total) + '원이 목표 예산보다 ' + won(r.over) + ' 많습니다.');
    } else if (r.status === 'under') {
      setText('bd-stat-diff', '여유 ' + won(r.remaining));
      setTag('bd-verdict', '여유 있음', 'good');
      setText('bd-detail', '항목 합계 ' + won(r.total) + '원으로 목표 예산보다 ' + won(r.remaining) + ' 남습니다.');
    } else if (r.status === 'even') {
      setText('bd-stat-diff', '0원');
      setTag('bd-verdict', '목표 일치', 'good');
      setText('bd-detail', '항목 합계 ' + won(r.total) + '원으로 목표 예산과 정확히 같습니다.');
    } else {
      setText('bd-stat-diff', '목표 미입력');
      setTag('bd-verdict', '항목 합계', '');
      setText('bd-detail', '총예산 목표를 입력하면 목표 대비 과부족을 보여 드립니다.');
    }
    setText('bd-stat-perperson', won(r.perPerson));
    setText('bd-stat-perday', won(r.perDay));
    setText('bd-stat-perpersonday', won(r.perPersonPerDay));
    setText('bd-stat-reserve', C.formatPercent(r.reserveShare) + (r.reserveWarn ? ' ⚠' : ''));
    setText('bd-stat-local', r.currency === 'KRW' ? '원화 입력' : C.formatForeign(r.localTotal, r.currency));

    var rows = [];
    r.rows.forEach(function (row) {
      var width = Math.max(0, Math.min(100, row.share));
      rows.push('<tr><th scope="row">' + esc(row.name) + '</th>' +
        '<td data-label="금액">' + won(row.krw) + '</td>' +
        '<td data-label="1인당">' + won(row.perPerson) + '</td>' +
        '<td data-label="비중"><span class="ratio-bar"><span style="width:' + width.toFixed(1) + '%"></span></span>' +
        C.formatPercent(row.share) + '</td></tr>');
    });
    rows.push('<tr><th scope="row">합계</th><td data-label="금액"><b>' + won(r.total) + '</b></td><td data-label="1인당"><b>' + won(r.perPerson) + '</b></td><td data-label="비중">100%</td></tr>');
    setHTML('bd-rows', rows.join(''));

    var warns = [];
    if (r.over > 0) {
      if (r.cuts.length) {
        warns.push('초과분 ' + won(r.over) + '을(를) 항목 비중대로 나눠 줄이면 ' +
          r.cuts.map(function (c) { return c.name + ' ' + won(c.amount) + '↓'; }).join(', ') + '입니다.');
      } else {
        warns.push('항목 금액을 입력하면 초과분을 줄이는 예시를 보여 드립니다.');
      }
    }
    if (r.reserveWarn) {
      warns.push('예비비가 항목 합계의 10%(권장 ' + won(r.reserveRecommended) + ')보다 ' + won(r.reserveShort) + ' 적습니다. 돌발 지출·환율 변동에 대비해 예비비 10% 이상을 권장합니다.');
    }
    setText('bd-warn', warns.join(' '));

    setInputValue('bd-copy-text', budgetCopyText(r));

    if (activeCalculation === 'bd') {
      AIT('budget', '여행 경비 예산 배분', '항목 합계 ' + won(r.total), [
        { label: '항목 합계', value: r.total, format: 'won', better: 'lower' },
        { label: '1인당 경비', value: r.perPerson, format: 'won', better: 'lower' }
      ]);
    }
  }

  /* ---------------------------------------------- ② 그룹 1/N 더치페이 정산 */

  var split = { members: [], expenses: [], nextMember: 5, nextExpense: 6 };

  function initSplit() {
    var d = C.defaultSplit();
    split.members = d.members.map(function (m) { return { id: m.id, name: m.name }; });
    split.expenses = d.expenses.map(function (e) {
      return {
        id: e.id, payerId: e.payerId, amount: String(e.amount), currency: e.currency,
        participants: e.participants ? e.participants.slice() : null, memo: e.memo || ''
      };
    });
    split.nextMember = d.members.length + 1;
    split.nextExpense = d.expenses.length + 1;
  }

  function memberById(id) {
    for (var i = 0; i < split.members.length; i++) {
      if (split.members[i].id === id) return split.members[i];
    }
    return null;
  }
  function expenseById(id) {
    for (var i = 0; i < split.expenses.length; i++) {
      if (split.expenses[i].id === id) return split.expenses[i];
    }
    return null;
  }

  function renderMembers() {
    var host = $('sp-members');
    if (!host) return;
    var html = [];
    split.members.forEach(function (m) {
      html.push('<div class="sp-member" data-mid="' + esc(m.id) + '">' +
        '<label class="sr-only" for="sp-name-' + esc(m.id) + '">멤버 이름</label>' +
        '<input class="sp-member-name" id="sp-name-' + esc(m.id) + '" data-name="' + esc(m.id) + '" type="text" maxlength="12" value="' + esc(m.name) + '" autocomplete="off" placeholder="이름">' +
        '<button type="button" class="item-remove sp-member-del" data-del-member="' + esc(m.id) + '">삭제</button>' +
        '</div>');
    });
    host.innerHTML = html.join('');
  }

  function deleteMember(id) {
    if (split.members.length <= 1) {
      setText('sp-note', '멤버는 최소 1명이 있어야 정산할 수 있습니다.');
      return;
    }
    var m = memberById(id);
    if (!m) return;
    split.members = split.members.filter(function (x) { return x.id !== id; });
    var before = split.expenses.length;
    split.expenses = split.expenses.filter(function (e) { return e.payerId !== id; });
    var removed = before - split.expenses.length;
    split.expenses.forEach(function (e) {
      if (e.participants) e.participants = e.participants.filter(function (pid) { return pid !== id; });
    });
    renderMembers();
    renderExpenses();
    recalc('sp', renderSplit);
    setText('sp-note', m.name + ' 님을 멤버에서 뺐습니다.' + (removed ? ' 이분이 낸 결제 ' + removed + '건도 함께 삭제했습니다.' : ''));
  }

  function addMember() {
    if (split.members.length >= 30) { setText('sp-note', '멤버는 30명까지 추가할 수 있습니다.'); return; }
    var id = 'm' + (split.nextMember++);
    split.members.push({ id: id, name: '멤버 ' + (split.members.length + 1) });
    renderMembers();
    renderExpenses();
    recalc('sp', renderSplit);
    setText('sp-note', '새 멤버는 기존 결제의 참여자에 자동으로 들어가지 않습니다. 참여자를 눌러 추가하세요.');
  }

  function renderExpenses() {
    var host = $('sp-expenses');
    if (!host) return;
    if (split.expenses.length === 0) {
      host.innerHTML = '<p class="hint">결제 내역이 없습니다. 아래 “+ 결제 추가”를 눌러 공동 결제를 기록하세요.</p>';
      return;
    }
    var html = [];
    split.expenses.forEach(function (e, idx) {
      var allIds = split.members.map(function (m) { return m.id; });
      var parts = (e.participants && e.participants.length) ? e.participants.filter(function (pid) { return allIds.indexOf(pid) >= 0; }) : allIds.slice();
      if (!parts.length) parts = allIds;
      var payerOptions = split.members.map(function (m) {
        return '<option value="' + esc(m.id) + '"' + (m.id === e.payerId ? ' selected' : '') + '>' + esc(m.name) + '</option>';
      }).join('');
      var curOptions = C.CURRENCY_ORDER.map(function (code) {
        return '<option value="' + code + '"' + (code === e.currency ? ' selected' : '') + '>' + esc(C.currencyLabel(code)) + '</option>';
      }).join('');
      html.push('<div class="sp-expense" data-eid="' + esc(e.id) + '">');
      html.push('<div class="sp-exp-head"><strong>결제 ' + (idx + 1) + '</strong>' +
        '<button type="button" class="item-remove sp-exp-del" data-del-expense="' + esc(e.id) + '">삭제</button></div>');
      html.push('<div class="pf-grid is-4">');
      html.push('<div class="field"><label for="sp-payer-' + esc(e.id) + '">낸 사람</label><select id="sp-payer-' + esc(e.id) + '" data-payer="' + esc(e.id) + '">' + payerOptions + '</select></div>');
      html.push('<div class="field"><label for="sp-amount-' + esc(e.id) + '">금액</label><input id="sp-amount-' + esc(e.id) + '" data-amount="' + esc(e.id) + '" type="number" inputmode="decimal" min="0" step="any" value="' + esc(e.amount) + '" autocomplete="off"></div>');
      html.push('<div class="field"><label for="sp-cur-' + esc(e.id) + '">통화</label><select id="sp-cur-' + esc(e.id) + '" data-cur="' + esc(e.id) + '">' + curOptions + '</select></div>');
      html.push('<div class="field"><label for="sp-memo-' + esc(e.id) + '">내용 (선택)</label><input id="sp-memo-' + esc(e.id) + '" data-memo="' + esc(e.id) + '" type="text" maxlength="24" value="' + esc(e.memo || '') + '" autocomplete="off" placeholder="예: 저녁 식사"></div>');
      html.push('</div>');
      html.push('<div class="sp-parts" role="group" aria-label="결제 ' + (idx + 1) + ' 참여자">');
      html.push('<span class="sp-parts-label">참여자</span>');
      html.push('<button type="button" class="sp-chip sp-all' + (parts.length === allIds.length ? ' is-on' : '') + '" data-all="' + esc(e.id) + '" aria-pressed="' + (parts.length === allIds.length ? 'true' : 'false') + '">전체</button>');
      split.members.forEach(function (m) {
        var on = parts.indexOf(m.id) >= 0;
        html.push('<button type="button" class="sp-chip' + (on ? ' is-on' : '') + '" data-part="' + esc(e.id) + '" data-mid="' + esc(m.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(m.name) + '</button>');
      });
      html.push('</div>');
      html.push('<p class="hint sp-conv" id="sp-conv-' + esc(e.id) + '"></p>');
      html.push('</div>');
    });
    host.innerHTML = html.join('');
  }

  function addExpense() {
    if (split.expenses.length >= 60) { setText('sp-note', '결제 내역은 60건까지 추가할 수 있습니다.'); return; }
    var id = 'e' + (split.nextExpense++);
    var payer = split.members[split.members.length > 1 ? 1 : 0] ? split.members[split.members.length > 1 ? 1 : 0].id : split.members[0].id;
    split.expenses.push({
      id: id, payerId: payer, amount: '', currency: curState.code, memo: '',
      participants: split.members.map(function (m) { return m.id; })
    });
    renderExpenses();
    recalc('sp', renderSplit);
    setText('sp-note', '빈 결제를 추가했습니다. 낸 사람·금액·참여자를 입력하세요.');
  }

  function readSplit() {
    var rates = {};
    if (curState.code !== 'KRW' && curState.rate > 0) rates[curState.code] = curState.rate;
    return { members: split.members, expenses: split.expenses, rates: rates };
  }

  function splitCopyText(r) {
    var lines = [];
    lines.push('[여행 1/N 더치페이 정산]');
    lines.push('총 결제 ' + won(r.totalKrw) + ' · ' + r.members.length + '명 · 1인당 평균 ' + won(r.average));
    lines.push('');
    lines.push('[멤버별 정산]');
    r.members.forEach(function (m) {
      var bal = m.balance > 0 ? ('받을 돈 ' + signedWon(m.balance)) : (m.balance < 0 ? ('낼 돈 ' + signedWon(m.balance)) : '정산 없음');
      lines.push('- ' + m.name + ': 결제 ' + won(m.paid) + ' · 부담 ' + won(m.owed) + ' · ' + bal);
    });
    lines.push('');
    if (r.transfers.length) {
      lines.push('[송금 내역 — 최소 ' + r.transferCount + '회]');
      r.transfers.forEach(function (t, i) {
        lines.push((i + 1) + '. ' + t.fromName + ' → ' + t.toName + ': ' + won(t.amount));
      });
    } else {
      lines.push('[송금 내역] 없음 (모두 낸 만큼만 부담)');
    }
    lines.push('');
    lines.push('[결제 내역]');
    r.expenses.forEach(function (e) {
      var who = e.allMembers ? '전원' : e.participantNames.join(', ');
      lines.push('- ' + (e.memo || '결제') + ': ' + e.payerName + ' 결제 · ' + C.formatForeign(e.amount, e.currency) + ' = ' + won(e.krw) + (e.currency === 'KRW' ? '' : ' (×' + C.formatRate(e.rate) + '원)') + ' · 참여 ' + who + ' (' + e.participants.length + '명, 1인당 약 ' + won(Math.round(e.krw / e.participants.length)) + ')');
    });
    lines.push('※ 환율은 예시값이며 실제 카드 청구액·환전 금액과 다를 수 있습니다.');
    return lines.join('\n');
  }

  function clearSplit(r) {
    ['sp-stat-total', 'sp-stat-count', 'sp-stat-avg', 'sp-stat-transfers'].forEach(function (id) { setText(id, '–'); });
    setTag('sp-verdict', '입력 확인', 'bad');
    setText('sp-detail', r.reason);
    setText('sp-warn', '');
    setHTML('sp-balance-rows', '<tr><td colspan="4">값을 확인하세요.</td></tr>');
    setHTML('sp-transfer-rows', '<tr><td colspan="4">값을 확인하세요.</td></tr>');
    setInputValue('sp-copy-text', '');
  }

  function renderSplit() {
    var r = C.splitSettle(readSplit());
    if (!r.valid) { clearSplit(r); return; }

    setText('sp-stat-total', won(r.totalKrw));
    setText('sp-stat-count', C.formatNumber(r.expenses.length) + '건');
    setText('sp-stat-avg', won(r.average));
    setText('sp-stat-transfers', r.transferCount + '회');
    if (r.transferCount === 0) {
      setTag('sp-verdict', '정산 불필요', 'good');
      setText('sp-detail', r.totalKrw > 0
        ? '총 결제 ' + won(r.totalKrw) + ' · ' + r.members.length + '명 모두 낸 만큼만 부담해 보낼 돈이 없습니다.'
        : '결제 금액을 입력하면 멤버별 정산과 최소 송금 횟수를 계산합니다.');
    } else {
      setTag('sp-verdict', '송금 ' + r.transferCount + '회', '');
      setText('sp-detail', '총 결제 ' + won(r.totalKrw) + '을 ' + r.members.length + '명이 나누면 1인당 평균 ' + won(r.average) + '입니다. 최소 ' + r.transferCount + '번 송금으로 정리됩니다.');
    }
    setText('sp-warn', r.totalKrw === 0 ? '금액을 입력한 결제가 아직 없습니다.' : '');

    var rows = [];
    r.members.forEach(function (m) {
      var cls = m.balance > 0 ? ' class="is-down"' : (m.balance < 0 ? ' class="is-up"' : '');
      var bal = m.balance > 0 ? ('받을 ' + won(m.balance)) : (m.balance < 0 ? ('낼 ' + won(-m.balance)) : '0원');
      rows.push('<tr><th scope="row">' + esc(m.name) + '</th>' +
        '<td data-label="결제한 금액">' + won(m.paid) + '</td>' +
        '<td data-label="부담할 금액">' + won(m.owed) + '</td>' +
        '<td data-label="정산 차액"' + cls + '>' + bal + '</td></tr>');
    });
    rows.push('<tr><th scope="row">합계</th><td data-label="결제한 금액"><b>' + won(r.totalKrw) + '</b></td><td data-label="부담할 금액"><b>' + won(r.totalKrw) + '</b></td><td data-label="정산 차액">0원</td></tr>');
    setHTML('sp-balance-rows', rows.join(''));

    var tr = [];
    if (r.transfers.length === 0) {
      tr.push('<tr><td colspan="4">송금할 내역이 없습니다.</td></tr>');
    } else {
      r.transfers.forEach(function (t, i) {
        tr.push('<tr><th scope="row">' + (i + 1) + '</th>' +
          '<td data-label="보내는 사람">' + esc(t.fromName) + '</td>' +
          '<td data-label="받는 사람">' + esc(t.toName) + '</td>' +
          '<td data-label="금액"><b>' + won(t.amount) + '</b></td></tr>');
      });
    }
    setHTML('sp-transfer-rows', tr.join(''));

    /* 결제 줄별 환산·1인당 금액 안내 */
    r.expenses.forEach(function (e) {
      var conv = '= ' + won(e.krw) + (e.currency === 'KRW' ? '' : ' (' + C.formatForeign(e.amount, e.currency) + ' × ' + C.formatRate(e.rate) + '원)') +
        ' · 참여 ' + (e.allMembers ? r.members.length + '명 전원' : e.participantNames.join(', ')) +
        ' → 1인당 약 ' + won(Math.round(e.krw / e.participants.length));
      setText('sp-conv-' + e.id, conv);
    });

    setInputValue('sp-copy-text', splitCopyText(r));

    if (activeCalculation === 'sp') {
      AIT('split', '1/N 더치페이 정산', '총 결제 ' + won(r.totalKrw), [
        { label: '총 결제 금액', value: r.totalKrw, format: 'won', better: 'lower' },
        { label: '1인당 부담', value: r.average, format: 'won', better: 'lower' }
      ]);
    }
  }

  /* -------------------------------------------- ③ 일별 예산·준비 체크리스트 */

  var ckChecks = {};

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
    lsSet(LS_CHECK, JSON.stringify({ checks: ckChecks }));
    setText('ck-save-msg', '이 기기에 저장했습니다.');
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateString(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function todayString() { return dateString(new Date()); }
  function datePlus(days) {
    var d = new Date();
    d.setDate(d.getDate() + days);
    return dateString(d);
  }

  function renderChecklistList() {
    var host = $('ck-list');
    if (!host) return;
    var r = C.tripTimeline({ departureDate: val('ck-date'), today: todayString() });
    var nowPhase = r.valid ? r.phase : null;
    var html = [];
    C.PHASES.forEach(function (p) {
      var items = C.CHECKLIST.filter(function (it) { return it.phase === p.key; });
      var done = 0;
      items.forEach(function (it) { if (ckChecks[it.id]) done++; });
      html.push('<div class="bd-phase' + (p.key === nowPhase ? ' is-now' : '') + '" data-phase="' + p.key + '">');
      html.push('<div class="bd-phase-head"><h3>' + esc(p.label) + (p.key === nowPhase ? ' · 지금 여기' : '') + '</h3>');
      html.push('<small>' + esc(p.summary) + ' · ' + done + ' / ' + items.length + ' 완료</small></div>');
      html.push('<ul class="bd-list">');
      items.forEach(function (it) {
        var on = !!ckChecks[it.id];
        var pay = it.pay ? '<span class="bd-pay' + (on ? ' is-paid' : '') + '">' + esc(it.pay) + (on ? ' ✓' : '') + '</span>' : '';
        html.push('<li><input type="checkbox" id="' + it.id + '" data-ck="' + it.id + '"' + (on ? ' checked' : '') + '>' +
          '<label for="' + it.id + '">' + esc(it.text) + pay + '</label></li>');
      });
      html.push('</ul></div>');
    });
    host.innerHTML = html.join('');
  }

  function renderChecklist() {
    var today = todayString();
    var date = val('ck-date');
    var r = C.tripTimeline({ departureDate: date, today: today });

    if (!r.valid) {
      setText('ck-dday', '–');
      setText('ck-phase-label', '출발일을 입력하세요');
      setText('ck-date-label', r.reason);
    } else {
      setText('ck-dday', r.label);
      var phaseMeta = null;
      C.PHASES.forEach(function (p) { if (p.key === r.phase) phaseMeta = p; });
      setText('ck-phase-label', phaseMeta ? phaseMeta.label : '–');
      setText('ck-date-label', r.departureDate + ' 출발 기준 · 오늘 ' + today + ' · 약 ' + r.weeks + '주');
    }

    var prog = C.checklistProgress(ckChecks, C.CHECKLIST);
    setText('ck-progress', prog.done + ' / ' + prog.total + ' 완료 (' + prog.percent + '%)');
    var bar = $('ck-bar');
    if (bar && bar.style) bar.style.width = prog.percent + '%';
    var stageText = [];
    ['예약금', '잔금'].forEach(function (st) {
      var s = prog.payStages[st];
      stageText.push(st + ' ' + s.done + '/' + s.total);
    });
    setText('ck-pay-progress', '결제 단계 ' + prog.payDone + ' / ' + prog.payTotal + ' 완료 · ' + stageText.join(' · '));

    /* 일별 권장 지출 한도 */
    var input = readBudget();
    input.departureDate = date;
    input.today = today;
    var d = C.dailyPlan(input);
    if (!d.valid) {
      ['ck-stat-prepaid', 'ck-stat-reserve', 'ck-stat-pool', 'ck-stat-daily', 'ck-stat-daily-person'].forEach(function (id) { setText(id, '–'); });
      setText('ck-detail', d.reason);
      setText('ck-warn', '');
      setHTML('ck-day-rows', '<tr><td colspan="5">값을 확인하세요.</td></tr>');
    } else {
      setText('ck-stat-prepaid', won(d.prepaid));
      setText('ck-stat-reserve', won(d.reserveKrw));
      setText('ck-stat-pool', won(d.pool));
      setText('ck-stat-daily', won(d.daily));
      setText('ck-stat-daily-person', won(d.perPersonDaily));
      var baseLabel = d.targetEntered ? '총예산 목표 ' + won(d.target) : '항목 합계 ' + won(d.total);
      var detail = baseLabel + ' − 선지출 ' + won(d.prepaid) + ' − 예비비 ' + won(d.reserveKrw) + ' = ' + won(d.pool) +
        '을 ' + d.days + '일(박 ' + d.nights + '+1)로 나누면 하루 ' + won(d.daily) + '입니다. (1인당 하루 ' + won(d.perPersonDaily) + ')';
      if (d.gap > 0) detail += ' 계획한 일별 지출 항목(' + won(d.planDaily) + '/일)보다 하루 ' + won(d.gap) + ' 여유가 있습니다.';
      setText('ck-detail', detail);
      var warns = [];
      if (d.poolShort) warns.push('총예산 목표가 선지출(' + won(d.prepaid) + ')과 예비비(' + won(d.reserveKrw) + ')의 합보다 작아 일별 지출 한도가 0원입니다. 예산 목표나 항목 금액을 조정하세요.');
      else if (d.gap < 0) warns.push('목표 예산 기준 일별 한도가 계획한 일별 지출 항목보다 하루 ' + won(-d.gap) + ' 적습니다. 항목 금액이나 목표 예산을 조정해 보세요.');
      if (d.days <= 0) warns.push('여행 일수를 확인하세요.');
      setText('ck-warn', warns.join(' '));

      var rows = [];
      d.dayRows.forEach(function (row) {
        rows.push('<tr><th scope="row">' + esc(row.label) + '</th>' +
          '<td data-label="날짜">' + (row.date || '출발일 입력 시 표시') + '</td>' +
          '<td data-label="권장 한도"><b>' + won(row.limit) + '</b></td>' +
          '<td data-label="1인당">' + won(row.perPerson) + '</td>' +
          '<td data-label="누적 한도">' + won(row.cumulative) + '</td></tr>');
      });
      rows.push('<tr><th scope="row">합계</th><td data-label="날짜">' + d.days + '일</td><td data-label="권장 한도"><b>' + won(d.daily * d.days) + '</b></td><td data-label="1인당">' + won(d.perPersonDaily * d.days) + '</td><td data-label="누적 한도">' + won(d.daily * d.days) + '</td></tr>');
      setHTML('ck-day-rows', rows.join(''));
    }

    renderChecklistList();

    if (activeCalculation === 'ck' && r.valid) {
      AIT('checklist', '여행 준비 D-Day', r.label, [
        { label: 'D-Day', value: r.dday, format: 'count', better: 'lower' }
      ]);
    }
  }

  function renderAll() {
    renderBudget();
    renderSplit();
    renderChecklist();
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

  ['bd-target', 'bd-people', 'bd-nights', 'bd-rate'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () {
      if (id === 'bd-rate') {
        var r = C.toNum(el.value);
        if (r > 0) curState.rate = r;
      }
      recalc('bd', renderBudget);
      renderChecklist();
    };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });
  C.CATEGORIES.forEach(function (cat) {
    var el = $('bd-amt-' + cat.id);
    if (!el) return;
    var on = function () { recalc('bd', renderBudget); renderChecklist(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });
  (function bindCurrency() {
    var el = $('bd-currency');
    if (!el) return;
    el.addEventListener('change', function () {
      var next = val('bd-currency');
      if (!C.CURRENCIES[next]) next = 'KRW';
      var prev = curState.code;
      if (next === prev) return;
      var prevRate = (prev === 'KRW') ? 1 : (curState.rate > 0 ? curState.rate : C.currencyInfo(prev).rate);
      var nextRate = next === 'KRW' ? 1 : C.currencyInfo(next).rate;
      var dec = C.currencyInfo(next).decimals;
      C.CATEGORIES.forEach(function (cat) {
        var input = $('bd-amt-' + cat.id);
        if (!input) return;
        var v = C.toNum(input.value);
        if (isNaN(v)) v = 0;
        var krw = v * prevRate;
        var conv = krw / nextRate;
        conv = dec ? Math.round(conv * 100) / 100 : Math.round(conv);
        input.value = String(conv);
      });
      curState.code = next;
      curState.rate = nextRate;
      setInputValue('bd-rate', String(nextRate));
      recalc('bd', renderBudget);
      renderChecklist();
    });
  })();

  (function bindChips() {
    var chips = document.querySelectorAll ? document.querySelectorAll('.preset-chip') : [];
    [].slice.call(chips).forEach(function (chip) {
      chip.addEventListener('click', function () {
        var id = chip.getAttribute('data-preset');
        if (!id || !C.PRESETS[id]) return;
        applyBudgetPreset(id);
        recalc('bd', renderBudget);
      });
    });
  })();

  (function bindResetBudget() {
    var btn = $('bd-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      applyBudgetPreset(DEFAULT_PRESET);
      recalc('bd', renderBudget);
    });
  })();

  (function bindSplitDelegation() {
    var membersHost = $('sp-members');
    if (membersHost) {
      membersHost.addEventListener('input', function (ev) {
        var t = ev && ev.target;
        var id = t && t.getAttribute && t.getAttribute('data-name');
        if (!id) return;
        var m = memberById(id);
        if (m) m.name = String(t.value || '').trim() || m.name;
        recalc('sp', renderSplit);
      });
      membersHost.addEventListener('change', function (ev) {
        var t = ev && ev.target;
        var id = t && t.getAttribute && t.getAttribute('data-name');
        if (!id) return;
        var m = memberById(id);
        if (m) m.name = String(t.value || '').trim() || ('멤버 ' + (split.members.indexOf(m) + 1));
        renderExpenses();
        recalc('sp', renderSplit);
      });
      membersHost.addEventListener('click', function (ev) {
        var t = ev && ev.target;
        var del = t && t.getAttribute && t.getAttribute('data-del-member');
        if (del) deleteMember(del);
      });
    }
    var expensesHost = $('sp-expenses');
    if (!expensesHost) return;
    expensesHost.addEventListener('input', function (ev) {
      var t = ev && ev.target;
      if (!t || !t.getAttribute) return;
      var aid = t.getAttribute('data-amount');
      if (aid) {
        var e = expenseById(aid);
        if (e) e.amount = String(t.value);
        recalc('sp', renderSplit);
        return;
      }
      var mid = t.getAttribute('data-memo');
      if (mid) {
        var e2 = expenseById(mid);
        if (e2) e2.memo = String(t.value);
        recalc('sp', renderSplit);
      }
    });
    expensesHost.addEventListener('change', function (ev) {
      var t = ev && ev.target;
      if (!t || !t.getAttribute) return;
      var pid = t.getAttribute('data-payer');
      if (pid) {
        var e = expenseById(pid);
        if (e) e.payerId = String(t.value);
        recalc('sp', renderSplit);
        return;
      }
      var cid = t.getAttribute('data-cur');
      if (cid) {
        var e2 = expenseById(cid);
        if (e2) e2.currency = String(t.value);
        recalc('sp', renderSplit);
      }
    });
    expensesHost.addEventListener('click', function (ev) {
      var t = ev && ev.target;
      if (!t || !t.getAttribute) return;
      var del = t.getAttribute('data-del-expense');
      if (del) {
        split.expenses = split.expenses.filter(function (e) { return e.id !== del; });
        renderExpenses();
        recalc('sp', renderSplit);
        setText('sp-note', '결제 내역 1건을 삭제했습니다.');
        return;
      }
      var all = t.getAttribute('data-all');
      if (all) {
        var e = expenseById(all);
        if (!e) return;
        e.participants = split.members.map(function (m) { return m.id; });
        setText('sp-note', '');
        renderExpenses();
        recalc('sp', renderSplit);
        return;
      }
      var part = t.getAttribute('data-part');
      if (part) {
        var e2 = expenseById(part);
        if (!e2) return;
        var mid = t.getAttribute('data-mid');
        var allIds = split.members.map(function (m) { return m.id; });
        var parts = (e2.participants && e2.participants.length) ? e2.participants.filter(function (pid) { return allIds.indexOf(pid) >= 0; }) : allIds.slice();
        if (!parts.length) parts = allIds.slice();
        var at = parts.indexOf(mid);
        if (at >= 0) {
          if (parts.length <= 1) { setText('sp-note', '참여자는 최소 1명 이상이어야 합니다.'); return; }
          parts.splice(at, 1);
        } else {
          parts.push(mid);
        }
        e2.participants = parts;
        setText('sp-note', '');
        renderExpenses();
        recalc('sp', renderSplit);
      }
    });
  })();

  (function bindSplitButtons() {
    var addM = $('sp-add-member');
    if (addM) addM.addEventListener('click', addMember);
    var addE = $('sp-add-expense');
    if (addE) addE.addEventListener('click', addExpense);
    var reset = $('sp-reset');
    if (reset) {
      reset.addEventListener('click', function () {
        initSplit();
        renderMembers();
        renderExpenses();
        renderSplit();
        setText('sp-note', '예시 멤버 4명과 결제 5건으로 되돌렸습니다.');
      });
    }
  })();

  (function bindChecklistDate() {
    var el = $('ck-date');
    if (!el) return;
    var on = function () { recalc('ck', renderChecklist); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  })();
  (function bindChecklistList() {
    var host = $('ck-list');
    if (!host) return;
    host.addEventListener('change', function (ev) {
      var t = ev && ev.target;
      if (!t) return;
      var id = (t.getAttribute && t.getAttribute('data-ck')) || t.id;
      if (!id) return;
      ckChecks[id] = !!t.checked;
      saveChecks();
      renderChecklist();
      var prog = C.checklistProgress(ckChecks, C.CHECKLIST);
      AIT('checklist', '여행 준비 체크리스트', '체크리스트 ' + prog.done + ' / ' + prog.total,
        [{ label: '완료 항목', value: prog.done, format: 'count', better: 'higher' }]);
    });
  })();
  (function bindResetChecklist() {
    var btn = $('ck-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      ckChecks = {};
      lsRemove(LS_CHECK);
      renderChecklist();
      setText('ck-save-msg', '체크리스트를 초기화했습니다.');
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

  bindCopy('bd-copy', 'bd-copy-text', 'bd-copy-status', 'budget');
  bindCopy('sp-copy', 'sp-copy-text', 'sp-copy-status', 'split');

  /* 초기화 */
  curState.code = C.CURRENCIES[val('bd-currency')] ? val('bd-currency') : 'JPY';
  curState.rate = C.toNum(val('bd-rate'));
  if (!(curState.rate > 0)) curState.rate = C.currencyInfo(curState.code).rate;
  if ($('ck-date') && !val('ck-date')) setInputValue('ck-date', datePlus(30));
  ckChecks = loadChecks();
  initSplit();
  renderMembers();
  renderExpenses();
  syncTabFromHash();
  try { window.addEventListener('hashchange', syncTabFromHash); } catch (e) { /* 무시 */ }

  /* 앱인토스 포팅 빌드 확인용 표식 */
  try { document.documentElement.setAttribute('data-trip-budget-ready', '1'); } catch (e) { /* 무시 */ }
})();
