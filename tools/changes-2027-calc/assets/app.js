/*!
 * 2027 달라지는 제도 · 내 지갑 변화 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.Changes2027Calc;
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

  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }

  function won(n) { return C.formatWon(n); }
  function num(n) { return C.formatNumber(n); }
  function pct(v, d) { return C.formatPercent(v, typeof d === 'number' ? d : 2); }

  function signedWon(n) {
    if (n > 0) return '+' + won(n);
    if (n < 0) return '-' + won(Math.abs(n));
    return '0원';
  }

  /* 앱인토스 포팅 훅: 사이트에서는 window.ZenithAIT·ZenithTrack이 없으므로 아무 일도 하지 않는다. */
  var touched = { salary: false, checklist: false, timeline: false };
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

  /* ------------------------------------------------------------ 저장소 */

  var SALARY_KEY = 'zenith_changes_2027_salary_v1';
  var CHECK_KEY = 'zenith_changes_2027_checklist_v1';

  function lsGet(key, fallback) {
    try {
      if (typeof localStorage === 'undefined') return fallback;
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch (e) { return fallback; }
  }

  function lsSet(key, value) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) { return false; }
  }

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['salary', 'checklist', 'timeline'];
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
    renderAll();
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () {
      if (TAB_IDS[i]) touched[TAB_IDS[i]] = true;
      selectTab(i, false);
    });
    tab.addEventListener('keydown', function (ev) {
      var key = ev && ev.key;
      if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') return;
      var next = i;
      if (key === 'ArrowRight') next = (i + 1) % tabs.length;
      if (key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
      if (key === 'Home') next = 0;
      if (key === 'End') next = tabs.length - 1;
      selectTab(next, true);
    });
  });

  function syncTabFromHash() {
    var hash = String(location.hash || '').replace('#', '');
    var idx = TAB_IDS.indexOf(hash);
    selectTab(idx >= 0 ? idx : 0, false);
  }

  /* ------------------------------------------- 탭 1: 월급 2026 → 2027 */

  var SALARY_DEFAULTS = { gross: '3000000', meal: true, dependents: '1', children: '0', proposed: false, hourly: '10700' };

  function loadSalaryInputs() {
    var saved = lsGet(SALARY_KEY, null);
    if (!saved) return;
    if ($('sal-gross') && saved.gross !== undefined) $('sal-gross').value = saved.gross;
    if ($('sal-meal') && saved.meal !== undefined) $('sal-meal').checked = !!saved.meal;
    if ($('sal-dependents') && saved.dependents !== undefined) $('sal-dependents').value = saved.dependents;
    if ($('sal-children') && saved.children !== undefined) $('sal-children').value = saved.children;
    if ($('sal-proposed') && saved.proposed !== undefined) $('sal-proposed').checked = !!saved.proposed;
    if ($('sal-hourly') && saved.hourly !== undefined) $('sal-hourly').value = saved.hourly;
  }

  function saveSalaryInputs() {
    var ok = lsSet(SALARY_KEY, {
      gross: val('sal-gross'), meal: !!($('sal-meal') && $('sal-meal').checked),
      dependents: val('sal-dependents'), children: val('sal-children'),
      proposed: !!($('sal-proposed') && $('sal-proposed').checked), hourly: val('sal-hourly')
    });
    setText('sal-save-msg', ok ? '입력값을 이 브라우저(localStorage)에 저장했습니다. 다음에 열면 그대로 불러옵니다.' : '');
  }

  function readSalary() {
    return {
      monthlyGross: numVal('sal-gross'),
      mealNonTaxable: ($('sal-meal') && $('sal-meal').checked) ? 200000 : 0,
      dependents: numVal('sal-dependents') || 1,
      children: numVal('sal-children'),
      employmentProposed: !!($('sal-proposed') && $('sal-proposed').checked)
    };
  }

  function diffCell(v) {
    if (v === 0) return '<td>0원</td>';
    var cls = v > 0 ? ' class="is-up"' : ' class="is-down"';
    return '<td' + cls + '>' + esc(signedWon(v)) + '</td>';
  }

  function salaryRowsHtml(r) {
    var a = r.y2026, b = r.y2027, d = r.diff;
    function row(label, x, y, diff, extra) {
      return '<tr><th scope="row">' + esc(label) + (extra ? '<small class="row-note">' + esc(extra) + '</small>' : '') + '</th>' +
        '<td>' + esc(won(x)) + '</td><td>' + esc(won(y)) + '</td>' + diffCell(diff) + '</tr>';
    }
    var empNote = r.diff.employmentProposed ? '고용보험 0.9% → 1.0% 개정안 반영' : '고용보험 0.9% (개정안 미반영)';
    var rows = '';
    rows += row('국민연금', a.premiums.pension, b.premiums.pension, d.pension, '4.75% → 5.0%');
    rows += row('건강보험', a.premiums.health, b.premiums.health, d.health, '3.595% 동결');
    rows += row('장기요양보험', a.premiums.ltci, b.premiums.ltci, d.ltci, '0.9448% → 0.9994%');
    rows += row('고용보험', a.premiums.employment, b.premiums.employment, d.employment, empNote);
    rows += row('소득세', a.monthlyIncomeTax, b.monthlyIncomeTax, b.monthlyIncomeTax - a.monthlyIncomeTax, '근로소득세 근사치');
    rows += row('지방소득세', a.monthlyLocalTax, b.monthlyLocalTax, b.monthlyLocalTax - a.monthlyLocalTax, '소득세의 10%');
    rows += '<tr class="is-total"><th scope="row">4대보험 합계</th><td>' + esc(won(a.premiums.total)) + '</td><td>' + esc(won(b.premiums.total)) + '</td>' + diffCell(d.premiums) + '</tr>';
    rows += '<tr class="is-total"><th scope="row">월 공제 합계</th><td>' + esc(won(a.monthlyDeduction)) + '</td><td>' + esc(won(b.monthlyDeduction)) + '</td>' + diffCell(b.monthlyDeduction - a.monthlyDeduction) + '</tr>';
    rows += '<tr class="is-total"><th scope="row">월 실수령액</th><td>' + esc(won(a.monthlyNet)) + '</td><td>' + esc(won(b.monthlyNet)) + '</td>' + diffCell(d.net) + '</tr>';
    return rows;
  }

  function minWageRowsHtml(mw) {
    function row(label, x, y, diff) {
      return '<tr><th scope="row">' + esc(label) + '</th><td>' + esc(won(x)) + '</td><td>' + esc(won(y)) + '</td>' + diffCell(diff) + '</tr>';
    }
    return row('시간급', mw.y2026.hourly, mw.y2027.hourly, mw.hourlyDiff) +
      row('일급 (8시간)', mw.y2026.daily, mw.y2027.daily, mw.dailyDiff) +
      row('월급 (209시간)', mw.y2026.monthly, mw.y2027.monthly, mw.monthlyDiff) +
      row('주휴수당 (1주 8시간)', mw.weeklyAllowance2026, mw.weeklyAllowance2027, mw.weeklyAllowance2027 - mw.weeklyAllowance2026);
  }

  function salaryCopyText(r) {
    var a = r.y2026, b = r.y2027, d = r.diff;
    var lines = [];
    lines.push('[2027 달라지는 제도 · 내 월급 변화]');
    lines.push('세전 월급: ' + won(b.monthlyGross) + (b.mealAllowance > 0 ? ' (식대 비과세 ' + won(b.mealAllowance) + ' 적용)' : ''));
    lines.push('부양가족 ' + b.tax.dependents + '명(본인 포함) · 자녀 ' + b.tax.children + '명');
    lines.push('2026년: 월 실수령 ' + won(a.monthlyNet) + ' (4대보험 ' + won(a.premiums.total) + ' + 소득세·지방소득세 ' + won(a.monthlyIncomeTax + a.monthlyLocalTax) + ')');
    lines.push('2027년: 월 실수령 ' + won(b.monthlyNet) + ' (4대보험 ' + won(b.premiums.total) + ' + 소득세·지방소득세 ' + won(b.monthlyIncomeTax + b.monthlyLocalTax) + ')');
    lines.push('변화: 월 ' + signedWon(d.net) + ' / 연 ' + signedWon(d.annualNet));
    lines.push('  - 국민연금 ' + signedWon(d.pension) + ' (4.75% → 5.0%)');
    lines.push('  - 건강보험 ' + signedWon(d.health) + ' (3.595% 동결)');
    lines.push('  - 장기요양 ' + signedWon(d.ltci) + ' (0.9448% → 0.9994%)');
    lines.push('  - 고용보험 ' + signedWon(d.employment) + (d.employmentProposed ? ' (2.0% 개정안 반영·미확정)' : ' (현행 0.9% 기준)'));
    lines.push('  - 소득세·지방소득세 ' + signedWon(d.incomeTax) + ' (보험료 소득공제 증가)');
    lines.push('최저임금: 2026년 시간급 10,320원 → 2027년 10,700원 (월 209시간 2,156,880원 → 2,236,300원, +79,420원)');
    lines.push('출처: 최저임금 고시 제2026-60호 · 국민연금법 부칙(법률 제20903호) · 보건복지부(2026. 9. 8. / 12. 22.)');
    lines.push('※ 실제 급여명세서는 회사 규정·간이세액표·부양가족에 따라 달라질 수 있습니다.');
    return lines.join('\n');
  }

  function renderSalary() {
    var o = readSalary();
    if (!(o.monthlyGross > 0) || o.monthlyGross > 1000000000) {
      setTag('sal-verdict', '입력 확인', 'bad');
      setText('sal-detail', '월 세전 급여를 1원 이상 입력하세요.');
      setText('sal-next', '–');
      setText('sal-note', '');
      ['sal-net26', 'sal-net27', 'sal-net-diff', 'sal-annual-diff'].forEach(function (id) { setText(id, '–'); });
      setHTML('sal-rows', '<tr><td colspan="4">월 세전 급여를 입력하면 2026년과 2027년 공제·실수령액을 비교합니다.</td></tr>');
      var box0 = $('sal-copy-text'); if (box0) box0.value = '';
      renderHourly();
      return null;
    }

    var r = C.compareSalary(o);
    var a = r.y2026, b = r.y2027, d = r.diff;

    if (d.net < 0) setTag('sal-verdict', '월 ' + signedWon(d.net), 'bad');
    else if (d.net > 0) setTag('sal-verdict', '월 ' + signedWon(d.net), 'good');
    else setTag('sal-verdict', '변화 없음', 'good');

    setText('sal-detail', '2026년 월 실수령 ' + won(a.monthlyNet) + ' → 2027년 ' + won(b.monthlyNet) +
      ' · 4대보험 ' + signedWon(d.premiums) + ' ' + (d.incomeTax !== 0 ? '· 소득세 ' + signedWon(d.incomeTax) : ''));
    setText('sal-next', '월 ' + signedWon(d.net) + ' · 연 ' + signedWon(d.annualNet) +
      ' (4대보험 연 ' + signedWon(d.annualPremiums) + ')');
    var note = '국민연금 4.75% → 5.0% · 건강보험 3.595% 동결 · 장기요양 0.9448% → 0.9994%' +
      (d.employmentProposed ? ' · 고용보험 1.0% 개정안 반영(미확정)' : ' · 고용보험 0.9% 현행');
    if (r.mealApplied > 0) note += ' · 비과세 식대 ' + won(r.mealApplied) + ' 적용';
    if (r.belowMinWage2027) note += ' · 입력 월급이 2027년 최저임금 월 환산액(' + won(r.minWageMonthly2027) + ')보다 낮습니다';
    setText('sal-note', note);

    setText('sal-net26', won(a.monthlyNet));
    setText('sal-net27', won(b.monthlyNet));
    setText('sal-net-diff', signedWon(d.net));
    setText('sal-annual-diff', signedWon(d.annualNet));
    setHTML('sal-rows', salaryRowsHtml(r));

    var box = $('sal-copy-text');
    if (box) box.value = salaryCopyText(r);
    renderHourly();
    return r;
  }

  function renderHourly() {
    var mw = C.minWageCompare();
    setHTML('sal-minwage-rows', minWageRowsHtml(mw));
    setHTML('sal-minwage-note', '<p class="next-date">최저임금 시간급 인상률 ' + esc(pct(mw.hourlyRate, 2)) +
      ' · 월 환산 ' + esc(won(mw.monthlyDiff)) + ' 인상 · ' + esc(mw.y2027.notice) + '</p>');

    var h = C.hourlyCheck(numVal('sal-hourly'));
    if (!h.valid) {
      setTag('sal-hourly-verdict', '입력 확인', 'bad');
      setText('sal-hourly-detail', '내 시급을 1원 이상 입력하세요.');
      setText('sal-hourly-monthly', '–');
      return null;
    }
    if (h.ok) {
      setTag('sal-hourly-verdict', h.diff === 0 ? '최저임금과 같음' : '최저임금 이상 (+' + won(h.diff) + ')', 'good');
    } else {
      setTag('sal-hourly-verdict', '최저임금 미달 (-' + won(Math.abs(h.diff)) + ')', 'bad');
    }
    setText('sal-hourly-detail', '2027년 최저임금 10,700원 대비 ' + signedWon(h.diff) +
      ' (' + (h.ok ? '+' : '') + pct(h.rate, 2) + ') · 월 209시간 기준 ' + won(h.monthly) + ' vs 최저임금 월 환산 ' + won(h.monthlyMin));
    setText('sal-hourly-monthly', '월 환산 차이 ' + signedWon(h.monthlyDiff) +
      (h.ok ? ' — 최저임금 이상입니다.' : ' — 2027년 최저임금 미달이므로 시정이 필요합니다.'));
    return h;
  }

  /* ----------------------------------- 탭 2: 2027 변경사항 체크리스트 */

  var chkState = { checked: {}, memo: {} };
  var activeTags = [];

  function loadChecklist() {
    var saved = lsGet(CHECK_KEY, null);
    if (saved) {
      if (saved.checked && typeof saved.checked === 'object') chkState.checked = saved.checked;
      if (saved.memo && typeof saved.memo === 'object') chkState.memo = saved.memo;
    }
  }

  function saveChecklist() {
    var ok = lsSet(CHECK_KEY, chkState);
    setText('chk-save-msg', ok ? '체크·메모를 이 브라우저(localStorage)에 저장했습니다.' : '');
  }

  function visibleChanges() {
    return C.filterChanges(activeTags);
  }

  function countChecked(list) {
    var n = 0;
    (list || []).forEach(function (c) { if (chkState.checked[c.id]) n += 1; });
    return n;
  }

  function tagLabels(tags) {
    var map = {};
    C.TAGS.forEach(function (t) { map[t.key] = t.label; });
    return tags.map(function (k) { return k === 'all' ? '모두 해당' : (map[k] || k); }).join(' · ');
  }

  function cardHtml(c) {
    var on = !!chkState.checked[c.id];
    var memo = chkState.memo[c.id] || '';
    var badge = '<span class="status-badge is-' + esc(c.statusKind) + '">' + esc(c.status) + '</span>';
    return '<article class="chg-card' + (on ? ' is-checked' : '') + '" data-id="' + esc(c.id) + '">' +
      '<div class="chg-head"><label class="chg-check"><input type="checkbox" class="chk-box" data-id="' + esc(c.id) + '"' + (on ? ' checked' : '') + '> <span>확인</span></label>' +
      badge + '<span class="chg-cat">' + esc(c.cat) + '</span><span class="chg-date">' + esc(c.dateLabel) + '</span></div>' +
      '<h3 class="chg-title">' + esc(c.title) + '</h3>' +
      '<p class="chg-change"><span class="chg-before">2026 · ' + esc(c.before) + '</span><span class="chg-arrow">→</span><span class="chg-after">2027 · ' + esc(c.after) + '</span></p>' +
      '<p class="chg-summary">' + esc(c.summary) + '</p>' +
      '<p class="chg-meta"><span class="chg-tags">' + esc(tagLabels(c.tags)) + '</span> · <a href="' + esc(c.source.url) + '" target="_blank" rel="noopener nofollow">출처: ' + esc(c.source.name) + '</a></p>' +
      '<input type="text" class="chk-memo" data-id="' + esc(c.id) + '" maxlength="200" placeholder="메모 (예: 1월 급여명세서와 비교)" value="' + esc(memo) + '" aria-label="' + esc(c.title) + ' 메모">' +
      '</article>';
  }

  function updateChecklistSummary(list) {
    var all = list || visibleChanges();
    var doneAll = countChecked(C.CHANGES);
    var doneVisible = countChecked(all);
    setText('chk-count', '표시 ' + all.length + '개 · 지금 확인 ' + doneVisible + '/' + all.length + ' · 전체 ' + doneAll + '/' + C.CHANGES.length);
    var bar = $('chk-progress-bar');
    if (bar) bar.style.width = (C.CHANGES.length ? Math.round(doneAll / C.CHANGES.length * 100) : 0) + '%';
  }

  function renderChecklist() {
    var list = visibleChanges();
    var cards = $('chk-cards');
    if (cards) {
      cards.innerHTML = list.length
        ? list.map(cardHtml).join('')
        : '<p class="saved-empty">선택한 직군에 해당하는 항목이 없습니다. 다른 직군을 골라 보세요.</p>';
    }
    var chips = [].slice.call(document.querySelectorAll('.filter-chip'));
    chips.forEach(function (chip) {
      var tag = chip.getAttribute('data-tag') || '';
      var on = tag === '' ? activeTags.length === 0 : activeTags.indexOf(tag) >= 0;
      chip.classList ? chip.classList.toggle('is-on', on) : null;
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    updateChecklistSummary(list);
    return list;
  }

  function bindChecklist() {
    var cards = $('chk-cards');
    if (cards) {
      cards.addEventListener('change', function (ev) {
        var t = ev && ev.target;
        if (!t || String(t.className || '').indexOf('chk-box') < 0) return;
        var id = t.getAttribute('data-id');
        if (!id) return;
        if (t.checked) chkState.checked[id] = true; else delete chkState.checked[id];
        touched.checklist = true;
        var article = t.closest ? t.closest('.chg-card') : null;
        if (article && article.classList) article.classList.toggle('is-checked', !!t.checked);
        saveChecklist();
        updateChecklistSummary();
        renderAll();
      });
      cards.addEventListener('input', function (ev) {
        var t = ev && ev.target;
        if (!t || String(t.className || '').indexOf('chk-memo') < 0) return;
        var id = t.getAttribute('data-id');
        if (!id) return;
        var v = String(t.value || '').slice(0, 200);
        if (v) chkState.memo[id] = v; else delete chkState.memo[id];
        touched.checklist = true;
        saveChecklist();
      });
    }

    [].slice.call(document.querySelectorAll('.filter-chip')).forEach(function (chip) {
      chip.addEventListener('click', function () {
        var tag = chip.getAttribute('data-tag') || '';
        touched.checklist = true;
        if (!tag) {
          activeTags = [];
        } else {
          var idx = activeTags.indexOf(tag);
          if (idx >= 0) activeTags.splice(idx, 1); else activeTags.push(tag);
        }
        renderChecklist();
        renderAll();
      });
    });

    var reset = $('chk-reset');
    if (reset) {
      reset.addEventListener('click', function () {
        chkState = { checked: {}, memo: {} };
        activeTags = [];
        saveChecklist();
        renderChecklist();
        renderAll();
      });
    }
  }

  /* ------------------------------------------------------------ 복사 */

  function bindCopy(buttonId, boxId, statusId) {
    var btn = $(buttonId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var box = $(boxId);
      if (!box) return;
      var text = box.value || '';
      function fallback() {
        try {
          box.focus();
          box.select();
          var ok = document.execCommand && document.execCommand('copy');
          setText(statusId, ok ? '복사됨 — 메모·채팅에 붙여넣으세요.' : '복사가 막혔습니다. 직접 선택해 복사하세요.');
        } catch (e) {
          setText(statusId, '복사가 막혔습니다. 직접 선택해 복사하세요.');
        }
      }
      if (navigator.clipboard && navigator.clipboard.writeText && text) {
        try {
          var pr = navigator.clipboard.writeText(text);
          if (pr && pr.then) {
            pr.then(function () { setText(statusId, '복사됨 — 메모·채팅에 붙여넣으세요.'); }, fallback);
          } else { setText(statusId, '복사됨 — 메모·채팅에 붙여넣으세요.'); }
        } catch (e) { fallback(); }
      } else { fallback(); }
    });
  }

  /* ------------------------------------------------------------ 전체 렌더 */

  function renderAll() {
    if (panelVisible('panel-salary')) {
      var r = renderSalary();
      if (r) {
        AIT('salary', '내 월급 2026 → 2027 비교', won(r.y2027.monthlyGross) + ' → 월 ' + signedWon(r.diff.net), [
          { label: '2027년 월 실수령액', value: r.y2027.monthlyNet, format: 'won', better: 'higher' },
          { label: '월 변화', value: r.diff.net, format: 'won', better: 'higher' },
          { label: '연 변화', value: r.diff.annualNet, format: 'won', better: 'higher' }
        ]);
      }
    }
    if (panelVisible('panel-checklist')) {
      var list = renderChecklist();
      AIT('checklist', '내 상황 2027 변경 체크리스트', list.length + '개 표시 · ' + countChecked(list) + '개 확인', [
        { label: '표시된 변경', value: list.length, format: 'count' },
        { label: '확인', value: countChecked(list), format: 'count' }
      ]);
    }
  }

  /* ------------------------------------------------------------ 입력 연결 */

  ['sal-gross', 'sal-dependents', 'sal-children', 'sal-meal', 'sal-proposed'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { touched.salary = true; saveSalaryInputs(); renderAll(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });

  (function bindHourly() {
    var el = $('sal-hourly');
    if (!el) return;
    var on = function () { touched.salary = true; saveSalaryInputs(); renderHourly(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  })();

  (function bindChips() {
    [].slice.call(document.querySelectorAll('.preset-chip')).forEach(function (chip) {
      chip.addEventListener('click', function () {
        var target = $(chip.getAttribute('data-target'));
        if (!target) return;
        target.value = chip.getAttribute('data-value');
        var slot = chip.getAttribute('data-slot') || 'salary';
        touched[slot] = true;
        saveSalaryInputs();
        renderAll();
      });
    });
  })();

  (function bindReset() {
    var btn = $('sal-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      if ($('sal-gross')) $('sal-gross').value = SALARY_DEFAULTS.gross;
      if ($('sal-meal')) $('sal-meal').checked = SALARY_DEFAULTS.meal;
      if ($('sal-dependents')) $('sal-dependents').value = SALARY_DEFAULTS.dependents;
      if ($('sal-children')) $('sal-children').value = SALARY_DEFAULTS.children;
      if ($('sal-proposed')) $('sal-proposed').checked = SALARY_DEFAULTS.proposed;
      if ($('sal-hourly')) $('sal-hourly').value = SALARY_DEFAULTS.hourly;
      touched.salary = true;
      saveSalaryInputs();
      renderAll();
    });
  })();

  bindCopy('sal-copy', 'sal-copy-text', 'sal-copy-status');
  bindChecklist();

  loadSalaryInputs();
  loadChecklist();
  renderAll();
  syncTabFromHash();

  /* 앱인토스 포팅 빌드 확인용 표식 */
  try { document.documentElement.setAttribute('data-changes-2027-ready', '1'); } catch (e) { /* 무시 */ }
})();
