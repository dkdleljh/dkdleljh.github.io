/*!
 * 2027 연차 · 황금연휴 휴가 설계기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.AnnualLeaveCalc;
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

  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function todayISO() {
    if (typeof window !== 'undefined' && window.__zenithToday) return String(window.__zenithToday);
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function shortDate(key) {
    var dt = C.parseISO(key);
    if (!dt) return key || '';
    return (dt.getMonth() + 1) + '/' + dt.getDate() + '(' + C.dowName(dt) + ')';
  }

  function leaveDatesText(w) {
    if (!w || !w.leaveDates || !w.leaveDates.length) return '연차 없음';
    return w.leaveDates.map(shortDate).join(', ');
  }

  function svcText(s) {
    if (!s) return '–';
    if (!s.years && !s.months) return s.days + '일';
    var parts = [];
    if (s.years) parts.push(s.years + '년');
    if (s.months) parts.push(s.months + '개월');
    if (s.days) parts.push(s.days + '일');
    return parts.join(' ');
  }

  /* 앱인토스 포팅 훅: 사이트에서는 window.ZenithAIT·ZenithTrack이 없으므로 아무 일도 하지 않는다. */
  var touched = { plan: false, leave: false, calendar: false };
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

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['plan', 'leave', 'calendar'];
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

  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('hashchange', syncTabFromHash);

  /* -------------------------------------------- 1. 황금연휴 · 연차 배치 */

  var planState = { res: null, top: [] };

  function comboRow(w, idx) {
    var eff = w.leaveUsed > 0 ? Math.round(w.len / w.leaveUsed * 10) / 10 : null;
    var dates = w.leaveDates && w.leaveDates.length
      ? '<span class="leave-dates">' + esc(w.leaveDates.map(shortDate).join(', ')) + '</span>' : '';
    return '<tr' + (idx === 0 ? ' class="is-next"' : '') + '>' +
      '<th scope="row">' + (idx + 1) + '위 · ' + w.len + '일</th>' +
      '<td data-label="쉬는 기간">' + esc(w.label) + '</td>' +
      '<td data-label="쓸 연차">' + w.leaveUsed + '일' + dates + '</td>' +
      '<td data-label="효율">' + (eff ? '1일당 ' + eff + '일' : '–') + '</td>' +
      '<td data-label="내 계획"><button type="button" class="mini-btn btn-save" data-start="' + esc(w.start) +
        '" data-end="' + esc(w.end) + '">저장</button></td></tr>';
  }

  function copyPlanText(res) {
    var b = res.best;
    var lines = [];
    lines.push('[2027 연차 · 황금연휴 설계 — 연차 ' + res.days + '일]');
    if (b) {
      lines.push('· 최장: ' + b.label + ' — ' + b.len + '일 연속');
      lines.push('· 쓸 연차 ' + b.leaveUsed + '일: ' + leaveDatesText(b));
      lines.push('· 연차 효율: 총 ' + b.len + '일 ÷ 연차 ' + b.leaveUsed + '일' +
        (res.eff ? ' = 1일당 ' + res.eff + '일' : '') +
        ' · 연차 0일 최장 ' + res.baseMax + '일 대비 +' + (b.len - res.baseMax) + '일');
    }
    if (res.top.length > 1) {
      lines.push('· 추천 조합:');
      res.top.forEach(function (w, i) {
        lines.push('  ' + (i + 1) + '. ' + w.label + ' — ' + w.len + '일 (연차 ' + w.leaveUsed + '일: ' +
          leaveDatesText(w) + ')');
      });
    }
    if (res.bridges.length) {
      lines.push('· 연차 1일 징검다리: ' + res.bridges.slice(0, 5).map(function (w) {
        return w.label + ' ' + w.len + '일';
      }).join(' / '));
    }
    var saved = readPlans();
    if (saved.length) {
      lines.push('· 내 휴가 계획: ' + saved.map(function (p) {
        return C.mdLabel(p.start) + '~' + C.mdLabel(p.end) + ' (' + p.total + '일, 연차 ' + p.leave + '일)' +
          (p.label ? ' ' + p.label : '');
      }).join(' / '));
    }
    lines.push('· 기준: 우주항공청 2027년 월력요항 · 근로기준법 제60조 · 주 5일제 가정. 참고용입니다.');
    return lines.join('\n');
  }

  function renderPlan() {
    var res = C.planLeave({ days: val('plan-days'), today: todayISO() });
    planState.res = res;
    planState.top = res.top;
    var b = res.best;

    setText('pl-today-note', '오늘 ' + C.dotLabel(res.today) + ' 이후에 시작하는 기간만 추천합니다 · 주 5일제(월~금) 기준');

    if (!b) {
      setTag('pl-verdict', '추천 없음', 'bad');
      setText('pl-detail', '연차 일수를 0~30 사이로 넣어 주세요.');
      setText('pl-next', '값을 바꾸면 다시 계산합니다.');
      setText('pl-note', '');
      setText('pl-longest', '–');
      setText('pl-window', '–');
      setText('pl-used', '–');
      setText('pl-eff', '–');
      setHTML('pl-combos', '<tr><th scope="row">추천 조합 없음</th><td data-label="쉬는 기간">–</td><td data-label="쓸 연차">–</td><td data-label="효율">–</td><td data-label="내 계획">–</td></tr>');
      setHTML('pl-bridge', '<tr><th scope="row">–</th><td data-label="총 일수">–</td><td data-label="쓸 연차">–</td></tr>');
      setHTML('pl-bydays', '');
      setText('pl-summary', '연차 일수를 0~30 사이로 넣어 주세요.');
      return null;
    }

    if (res.days === 0) {
      setTag('pl-verdict', '연차 0일 → 최장 ' + b.len + '일', '');
    } else if (res.top.length && res.top[0].leaveUsed < res.days) {
      setTag('pl-verdict', '연차 ' + res.days + '일 → 최장 ' + b.len + '일', 'good');
    } else {
      setTag('pl-verdict', '연차 ' + res.days + '일 → 최장 ' + b.len + '일', 'good');
    }

    setText('pl-detail', '연차 ' + res.days + '일을 쓰면 ' + b.label + ' · 총 ' + b.len + '일 (연차 ' +
      b.leaveUsed + '일' + (b.leaveDates.length ? ': ' + leaveDatesText(b) : '') + ')');

    if (res.days === 0) {
      setText('pl-next', '연차 없이 이어지는 날만 셌습니다. 연차를 1일 이상 넣으면 가장 긴 기간을 다시 찾아 줍니다.');
    } else {
      setText('pl-next', '연차 0일 최장 ' + res.baseMax + '일 대비 연차 ' + b.leaveUsed + '일로 +' +
        (b.len - res.baseMax) + '일 더 쉽니다' +
        (res.gainPerLeave !== null ? ' (1일당 +' + res.gainPerLeave + '일)' : ''));
    }
    setText('pl-note', '연차 0일 기준은 ' + (res.byDays[0] ? res.byDays[0].label + ' ' + res.byDays[0].len + '일' : '–') +
      ' · 회사가 유급휴일을 다른 근로일로 대체(근로기준법 제55조 제2항)하거나 자체 휴무가 있으면 결과가 달라집니다.');

    setText('pl-longest', b.len + '일');
    setText('pl-window', b.label);
    setText('pl-used', b.leaveUsed + '일');
    setText('pl-eff', res.eff !== null ? '1일당 ' + res.eff + '일' : '–');

    if (res.top.length) {
      setHTML('pl-combos', res.top.map(comboRow).join(''));
    } else {
      setHTML('pl-combos', '<tr><th scope="row">3일 이상 이어지는 조합 없음</th><td data-label="쉬는 기간">–</td><td data-label="쓸 연차">–</td><td data-label="효율">–</td><td data-label="내 계획">–</td></tr>');
    }
    setText('pl-summary', '기간이 서로 겹치지 않는 조합 ' + res.top.length + '개 (전체 후보 ' + res.count + '개) · ' +
      '연차 0일 최장 ' + res.baseMax + '일 · 주 5일제 기준');

    if (res.bridges.length) {
      setHTML('pl-bridge', res.bridges.map(function (w) {
        return '<tr><th scope="row">' + esc(w.label) + '</th>' +
          '<td data-label="총 일수">' + w.len + '일</td>' +
          '<td data-label="쓸 연차">' + esc(leaveDatesText(w)) + '</td></tr>';
      }).join(''));
    } else {
      setHTML('pl-bridge', '<tr><th scope="row">추천 없음</th><td data-label="총 일수">–</td><td data-label="쓸 연차">–</td></tr>');
    }

    setHTML('pl-bydays', res.byDays.map(function (r) {
      var gain = r.leaveUsed > 0
        ? '+' + (r.len - res.baseMax) + '일 (1일당 +' + r.gainPerLeave + '일)'
        : '기준 (연차 없음)';
      return '<tr' + (r.leave === res.days ? ' class="is-next"' : '') + '>' +
        '<th scope="row">연차 ' + r.leave + '일</th>' +
        '<td data-label="최장 기간">' + esc(r.label || '–') + '</td>' +
        '<td data-label="총 일수">' + (r.len ? r.len + '일' : '–') + '</td>' +
        '<td data-label="1일당 총 휴일">' + (r.eff ? r.eff + '일' : '–') + '</td>' +
        '<td data-label="연차 0일 대비">' + esc(gain) + '</td></tr>';
    }).join(''));

    var box = $('pl-copy-text');
    if (box) box.value = copyPlanText(res);

    return { days: res.days, longest: b.len, used: b.leaveUsed };
  }

  /* -------------------------------------------- 내 휴가 계획 저장(localStorage) */

  var PLAN_KEY = 'zenith_annual_leave_plans_2027';

  function readPlans() {
    try {
      if (typeof localStorage === 'undefined') return [];
      var raw = localStorage.getItem(PLAN_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Object.prototype.toString.call(parsed) === '[object Array]' ? parsed : [];
    } catch (e) { return []; }
  }

  function writePlans(list) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(PLAN_KEY, JSON.stringify(list || []));
    } catch (e) { /* 저장이 막힌 환경에서도 화면은 그대로 동작한다 */ }
  }

  function renderSaved() {
    var list = readPlans();
    setText('pl-saved-count', list.length + '개 저장됨');
    var el = $('pl-saved');
    if (!el) return;
    if (!list.length) {
      el.innerHTML = '<li class="saved-empty">저장한 계획이 없습니다. 추천 표의 <b>저장</b>을 누르거나 위에서 기간을 직접 넣어 추가하세요.</li>';
      return;
    }
    el.innerHTML = list.map(function (p) {
      return '<li><span class="saved-main"><span class="saved-title">' +
        esc(C.mdLabel(p.start) + ' ~ ' + C.mdLabel(p.end)) + '</span>' +
        '<span class="saved-sub">총 ' + p.total + '일 · 연차 ' + p.leave + '일' +
        (p.label ? ' · ' + esc(p.label) : '') + '</span></span>' +
        '<button type="button" class="mini-btn btn-del" data-id="' + esc(p.id) + '">삭제</button></li>';
    }).join('');
  }

  function savePlan(start, end, label) {
    var info = C.rangeInfo(start, end);
    if (!info.valid) return { ok: false, message: info.reason };
    var list = readPlans();
    var id = info.start + '_' + info.end;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return { ok: false, message: '이미 저장된 계획입니다 — ' + info.label };
    }
    list.unshift({
      id: id, start: info.start, end: info.end,
      label: String(label || '').trim().slice(0, 40),
      total: info.total, leave: info.leave
    });
    writePlans(list);
    renderSaved();
    return { ok: true, message: '저장했습니다 — ' + info.label + ' (' + info.total + '일 · 연차 ' + info.leave + '일)' };
  }

  function handleAddCustom() {
    var msg = savePlan(val('pl-custom-start'), val('pl-custom-end'), val('pl-custom-label'));
    setText('pl-custom-msg', msg.message);
    if (msg.ok) {
      setText('pl-copy-status', '');
      if ($('pl-custom-label')) $('pl-custom-label').value = '';
    }
  }

  function bindSavedEvents() {
    var combos = $('pl-combos');
    if (combos) {
      combos.addEventListener('click', function (ev) {
        var t = ev && ev.target;
        if (!t || !t.getAttribute) return;
        var start = t.getAttribute('data-start');
        var end = t.getAttribute('data-end');
        if (!start || !end) return;
        var res = savePlan(start, end, '');
        setText('pl-custom-msg', res.message);
      });
    }
    var saved = $('pl-saved');
    if (saved) {
      saved.addEventListener('click', function (ev) {
        var t = ev && ev.target;
        if (!t || !t.getAttribute) return;
        var id = t.getAttribute('data-id');
        if (!id) return;
        var list = readPlans().filter(function (p) { return p.id !== id; });
        writePlans(list);
        renderSaved();
        setText('pl-custom-msg', '계획을 삭제했습니다.');
      });
    }
    var add = $('pl-custom-add');
    if (add) add.addEventListener('click', handleAddCustom);
    var clear = $('pl-saved-clear');
    if (clear) {
      clear.addEventListener('click', function () {
        writePlans([]);
        renderSaved();
        setText('pl-custom-msg', '저장한 계획을 모두 지웠습니다.');
      });
    }
  }

  /* -------------------------------------------- 2. 연차 발생 · 소멸 */

  function contrastText(res) {
    if (res.diff === 0) return '두 방식의 부여 일수가 같습니다';
    if (res.diff > 0) return '회계연도 기준이 입사일 기준보다 ' + res.diff + '일 많습니다';
    return '입사일 기준이 회계연도 기준보다 ' + (-res.diff) + '일 많습니다';
  }

  function signedDay(n) {
    if (n === null || n === undefined) return '–';
    if (n === 0) return '0일';
    return (n > 0 ? '+' : '−') + Math.abs(n) + '일';
  }

  function copyLeaveText(res) {
    var hire = res.hire, cal = res.calendar, sel = res.selected;
    var lines = [];
    lines.push('[연차 발생·소멸 — 근로기준법 제60조 / 회계연도 기준]');
    lines.push('· 입사일 ' + res.hireInput + ' · 기준일 ' + res.ref + ' · 근속 ' + svcText(res.service));
    lines.push('· 입사일 기준: ' + hire.granted + '일 (' + hire.grantLabel + ') · 다음 발생일 ' +
      (hire.nextDate || '없음') + (hire.nextDays ? ' → ' + hire.nextDays + '일' : '') +
      ' · 사용기한 ' + hire.expiryUseUntil + '까지');
    lines.push('· 회계연도 기준: ' + cal.granted + '일 (' + cal.refYear + '년) · 다음 부여일 ' +
      cal.nextDate + (cal.nextDays ? ' → ' + cal.nextDays + '일' : '') + ' · 사용기한 ' + cal.expiry + '까지');
    lines.push('· 비교: ' + contrastText(res));
    lines.push('· 회사 기준(' + (res.basis === 'hire' ? '입사일 기준' : '회계연도 기준') + '): 현재 ' + sel.granted +
      '일 · 다음 발생일 ' + (sel.nextDate || '없음') + ' · 사용기한 ' + sel.expiryUseUntil + '까지');
    lines.push('· 1년 미만은 1개월 개근 시 1일(최대 11일), 1년 이상 15일, 3년 이상 2년마다 +1일(최대 25일). 참고용입니다.');
    return lines.join('\n');
  }

  function renderLeave() {
    var basisSel = val('lv-basis') === 'hire' ? 'hire' : 'calendar';
    var refVal = val('lv-ref') || todayISO();
    var res = C.leaveCompare({ hire: val('lv-hire'), ref: refVal, basis: basisSel });
    if (!res.valid) {
      setTag('lv-verdict', '날짜 확인', 'bad');
      setText('lv-detail', res.reason || '입사일과 기준일을 확인해 주세요.');
      setText('lv-next', '입사일을 넣으면 연차 발생 일수와 소멸일을 계산합니다.');
      setText('lv-note', '');
      setText('lv-service', '–');
      setText('lv-entitle', '–');
      setText('lv-next-date', '–');
      setText('lv-expiry', '–');
      setHTML('lv-hire-table', '<tr><th scope="row">계산할 수 없음</th><td data-label="발생일">–</td><td data-label="구분">–</td><td data-label="발생 일수">–</td><td data-label="사용기한 · 소멸">–</td></tr>');
      setHTML('lv-cal-table', '');
      setHTML('lv-compare', '');
      var box0 = $('lv-copy-text');
      if (box0) box0.value = '';
      return null;
    }
    res.hireInput = val('lv-hire');

    var hire = res.hire, cal = res.calendar, sel = res.selected;
    var selLabel = res.basis === 'hire' ? '입사일 기준' : '회계연도 기준';

    setTag('lv-verdict', selLabel + ' ' + sel.granted + '일', 'good');
    setText('lv-detail', '근속 ' + svcText(res.service) + ' · 입사일 기준 ' + hire.granted + '일 vs 회계연도 기준 ' +
      cal.granted + '일 (' + contrastText(res) + ')');

    if (res.basis === 'hire') {
      setText('lv-next', '입사일 기준 다음 발생일 ' + (hire.nextDate ? C.dotLabel(hire.nextDate) + ' → ' + hire.nextDays + '일' : '없음 (1년 미만 11일 도달)') +
        ' · 이번 연차 사용기한 ' + C.dotLabel(hire.expiryUseUntil) + '까지');
    } else {
      setText('lv-next', '회계연도 기준 다음 부여일 ' + C.dotLabel(cal.nextDate) + ' → ' +
        (cal.nextDays !== null ? cal.nextDays + '일' : '–') + ' · 이번 연차 사용기한 ' + C.dotLabel(cal.expiry) + '까지');
    }
    setText('lv-note', '미사용 연차수당 = 1일 통상임금 × 미사용 일수(소멸시효 3년) · 회사가 사용 촉진(근로기준법 제61조)을 하지 않았다면 받을 수 있습니다. 1년 미만 월차는 입사일부터 1년이 되는 날 소멸합니다.');

    setText('lv-service', svcText(res.service));
    setText('lv-entitle', sel.granted + '일');
    setText('lv-next-date', sel.nextDate
      ? C.dotLabel(sel.nextDate) + (sel.nextDays !== null ? ' · ' + sel.nextDays + '일' : '')
      : '없음');
    setText('lv-expiry', C.dotLabel(sel.expiryUseUntil) + '까지');

    /* 입사일 기준 표 */
    var hireRows = [];
    hireRows.push('<tr class="is-next"><th scope="row">' + esc(C.dotLabel(hire.periodStart)) + '</th>' +
      '<td data-label="구분">' + (hire.mode === 'under1' ? '월차 누적 (' + hire.months + '개월)' : '최근 기념일 (' + hire.years + '년)') + '</td>' +
      '<td data-label="발생 일수"><b>' + hire.granted + '일</b></td>' +
      '<td data-label="사용기한 · 소멸">' + esc(C.dotLabel(hire.expiryUseUntil) + '까지 · ' + C.dotLabel(hire.expiry) + ' 소멸') + '</td>' +
      '<td data-label="계산 근거">' + esc(hire.grantLabel + ' — ' + hire.note) + '</td></tr>');
    if (hire.nextDate) {
      var nextUseUntil = hire.mode === 'under1'
        ? hire.expiryUseUntil
        : C.toKey(C.addDays(C.addYears(C.parseISO(hire.nextDate), 1), -1));
      hireRows.push('<tr><th scope="row">' + esc(C.dotLabel(hire.nextDate)) + '</th>' +
        '<td data-label="구분">' + (hire.mode === 'under1' ? '다음 월차' : '다음 기념일') + '</td>' +
        '<td data-label="발생 일수">' + hire.nextDays + '일</td>' +
        '<td data-label="사용기한 · 소멸">' + esc(C.dotLabel(nextUseUntil) + '까지') + '</td>' +
        '<td data-label="계산 근거">' + esc(hire.mode === 'under1' ? '1개월 개근 시 1일 · 입사일로부터 1년까지 사용' : '근로기준법 제60조 — 근속 ' + (hire.years + 1) + '년 → ' + hire.nextDays + '일') + '</td></tr>');
    } else if (hire.mode === 'under1') {
      hireRows.push('<tr><th scope="row">다음 월차 없음</th><td data-label="구분">11일 도달</td>' +
        '<td data-label="발생 일수">–</td><td data-label="사용기한 · 소멸">' + esc(C.dotLabel(hire.expiry) + ' 소멸') + '</td>' +
        '<td data-label="계산 근거">1년 미만 연차 최대 11일 — 입사일부터 1년이 되는 날까지 사용</td></tr>');
    }
    setHTML('lv-hire-table', hireRows.join(''));

    /* 회계연도 기준 표 */
    var cutoff = cal.refYear - 2;
    var calRows = cal.rows.filter(function (r) {
      return r.year >= cutoff || r.year === cal.hireYear || r.year === cal.refYear + 1;
    });
    setHTML('lv-cal-table', calRows.map(function (r) {
      var current = r.year === cal.refYear;
      return '<tr' + (current ? ' class="is-next"' : '') + '>' +
        '<th scope="row">' + r.year + '년' + (current ? '<span class="badge-soft">기준 연도</span>' : '') + '</th>' +
        '<td data-label="부여일">' + (r.kind === 'prorate' ? '입사일~12.31 일할' : r.year + '. 1. 1') + '</td>' +
        '<td data-label="부여 일수"><b>' + r.granted + '일</b></td>' +
        '<td data-label="사용기한">' + r.year + '. 12. 31까지</td>' +
        '<td data-label="계산 근거">' + esc(r.note) + '</td></tr>';
    }).join(''));

    /* 비교 표 */
    var cmp = [];
    cmp.push('<tr><th scope="row">기준일 현재 부여 일수</th>' +
      '<td data-label="입사일 기준"><b>' + hire.granted + '일</b></td>' +
      '<td data-label="회계연도 기준"><b>' + cal.granted + '일</b></td>' +
      '<td data-label="차이">' + esc(signedDay(res.diff)) + '</td></tr>');
    cmp.push('<tr><th scope="row">다음 발생일</th>' +
      '<td data-label="입사일 기준">' + esc(hire.nextDate ? C.dotLabel(hire.nextDate) : '없음') + '</td>' +
      '<td data-label="회계연도 기준">' + esc(C.dotLabel(cal.nextDate)) + '</td>' +
      '<td data-label="차이">–</td></tr>');
    cmp.push('<tr><th scope="row">다음 발생 일수</th>' +
      '<td data-label="입사일 기준">' + (hire.nextDays !== null ? hire.nextDays + '일' : '–') + '</td>' +
      '<td data-label="회계연도 기준">' + (cal.nextDays !== null ? cal.nextDays + '일' : '–') + '</td>' +
      '<td data-label="차이">' + esc(signedDay(hire.nextDays !== null && cal.nextDays !== null ? cal.nextDays - hire.nextDays : null)) + '</td></tr>');
    cmp.push('<tr><th scope="row">사용기한 (미사용 소멸)</th>' +
      '<td data-label="입사일 기준">' + esc(C.dotLabel(hire.expiryUseUntil) + '까지') + '</td>' +
      '<td data-label="회계연도 기준">' + esc(C.dotLabel(cal.expiry) + '까지') + '</td>' +
      '<td data-label="차이">–</td></tr>');
    cmp.push('<tr><th scope="row">부여 방식</th>' +
      '<td data-label="입사일 기준">기념일마다 15~25일 (1년 미만은 월차)</td>' +
      '<td data-label="회계연도 기준">매년 1/1 일괄 + 입사 첫 해 일할</td>' +
      '<td data-label="차이">' + esc(contrastText(res)) + '</td></tr>');
    setHTML('lv-compare', cmp.join(''));

    var box = $('lv-copy-text');
    if (box) box.value = copyLeaveText(res);

    return { granted: sel.granted, nextDays: sel.nextDays };
  }

  /* -------------------------------------------- 3. 2027 공휴일 달력 */

  var DOW_HEAD = '<span class="cal-dow is-sun">일</span><span class="cal-dow">월</span><span class="cal-dow">화</span>' +
    '<span class="cal-dow">수</span><span class="cal-dow">목</span><span class="cal-dow">금</span><span class="cal-dow is-sat">토</span>';

  function statBox(label, value, small) {
    return '<div class="stat"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong><small>' + esc(small) + '</small></div>';
  }

  function localLegend(month) {
    var out = [];
    C.BASIS.localHolidays.forEach(function (h) {
      var dt = C.parseISO(h.date);
      if (!dt || dt.getMonth() + 1 !== month) return;
      out.push('<li><span class="cal-legend-local">' + (dt.getMonth() + 1) + '/' + dt.getDate() + '(' + C.dowName(dt) + ') ' +
        esc(h.name) + ' · ' + esc(h.region) + ' (지방공휴일)</span></li>');
    });
    return out.join('');
  }

  function monthHtml(mo) {
    var cells = mo.cells.map(function (cell) {
      if (!cell) return '<span class="cal-cell is-blank"></span>';
      var cls = 'cal-cell';
      if (cell.isOff) cls += ' is-off';
      if (cell.isSaturday) cls += ' is-sat';
      if (cell.isSunday) cls += ' is-sun';
      if (cell.isHoliday) cls += ' is-holiday';
      if (cell.isSub) cls += ' is-sub';
      if (cell.local) cls += ' is-local';
      var mark = '';
      if (cell.isHoliday) mark = '<span class="cal-mark">' + (cell.isSub ? '대체' : '휴') + '</span>';
      else if (cell.local) mark = '<span class="cal-mark">지방</span>';
      var title = cell.holidayName || (cell.local ? cell.local.name : '');
      return '<span class="' + cls + '" title="' + esc(title) + '">' + cell.day + mark + '</span>';
    }).join('');

    var legend = mo.holidays.map(function (h) {
      return '<li><span class="cal-legend-date">' + h.month + '/' + h.day + '(' + h.dowName + ')</span> ' +
        esc(h.name) + (h.kind === 'substitute' ? ' <span class="cal-legend-sub">대체공휴일</span>' : '') + '</li>';
    }).join('');
    var locals = localLegend(mo.month);

    return '<div class="cal-month">' +
      '<div class="cal-month-head"><h3>' + mo.month + '월</h3><span>쉬는 날 ' + mo.restDays + '일 · 공휴일 ' + mo.holidays.length + '일</span></div>' +
      '<div class="cal-grid" role="group" aria-label="2027년 ' + mo.month + '월 달력">' + DOW_HEAD + cells + '</div>' +
      (legend || locals ? '<ul class="cal-legend">' + legend + locals + '</ul>' : '<p class="cal-legend-empty">공휴일 없음</p>') +
      '</div>';
  }

  var calendarReady = false;

  function renderCalendar() {
    if (calendarReady) return;
    var stats = C.calendarStats(2027);
    setHTML('cal-stats', [
      statBox('관공서 공휴일', stats.publicCount + '일', '일요일과 겹친 ' + stats.sundayOverlap + '일 포함'),
      statBox('대체공휴일', stats.substituteCount + '일', '주말과 겹친 공휴일이 다음 평일로'),
      statBox('주 5일제 실휴일', stats.restDays + '일', '토·일 104일 + 공휴일 24일 − 겹침 9일'),
      statBox('3일 이상 연휴', stats.longCount + '번', '가장 긴 연휴는 설 4일')
    ].join(''));

    setHTML('cal-long', stats.longWeekends.map(function (w) {
      return '<tr><th scope="row">' + esc(w.label) + '</th><td data-label="일수">' + w.len + '일</td></tr>';
    }).join(''));

    var months = C.calendarYear(2027);
    setHTML('cal-months', months.map(monthHtml).join(''));

    var rows = months.map(function (mo) {
      return '<tr><th scope="row">' + mo.month + '월</th>' +
        '<td data-label="공휴일 수">' + mo.holidays.length + '일</td>' +
        '<td data-label="쉬는 날 수">' + mo.restDays + '일</td></tr>';
    }).join('');
    rows += '<tr class="is-total"><th scope="row">2027년 합계</th>' +
      '<td data-label="공휴일 수">' + stats.publicCount + '일</td>' +
      '<td data-label="쉬는 날 수">' + stats.restDays + '일</td></tr>';
    setHTML('cal-rest-table', rows);
    calendarReady = true;
  }

  /* ------------------------------------------------------------ 전체 렌더 */

  function renderAll() {
    var plan = renderPlan();
    var leave = renderLeave();

    if (plan && guard('plan', 'panel-plan')) {
      AIT('plan', '2027 황금연휴 배치', '연차 ' + plan.days + '일 → 최장 ' + plan.longest + '일', [
        { label: '최장 연휴', value: plan.longest, format: 'count', better: 'higher' },
        { label: '쓴 연차', value: plan.used, format: 'count', better: 'lower' }
      ]);
    }
    if (leave && guard('leave', 'panel-leave')) {
      AIT('leave', '연차 발생·소멸', '기준일 현재 연차 ' + leave.granted + '일', [
        { label: '기준일 현재 연차', value: leave.granted, format: 'count', better: 'higher' },
        { label: '다음 발생 일수', value: leave.nextDays || 0, format: 'count', better: 'higher' }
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

  var PLAN_FIELDS = ['plan-days'];
  var LEAVE_FIELDS = ['lv-hire', 'lv-ref', 'lv-basis'];

  function bindFields(ids, slot) {
    ids.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var on = function () { touched[slot] = true; renderAll(); };
      el.addEventListener('input', on);
      el.addEventListener('change', on);
    });
  }

  bindFields(PLAN_FIELDS, 'plan');
  bindFields(LEAVE_FIELDS, 'leave');

  bindCopy('pl-copy', 'pl-copy-text', 'pl-copy-status');
  bindCopy('lv-copy', 'lv-copy-text', 'lv-copy-status');
  bindSavedEvents();

  /* ------------------------------------------------------------ 초기 렌더 */

  var refEl = $('lv-ref');
  if (refEl && !val('lv-ref')) refEl.value = todayISO();

  renderSaved();
  renderAll();
  renderCalendar();
  syncTabFromHash();
})();
