/*!
 * 통상임금 · 연장·야간·휴일수당 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.OvertimePayCalc;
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
  function num(n) { return C.formatNumber(n); }
  function pct(v, d) { return C.formatPercent(v, typeof d === 'number' ? d : 2); }
  function hrs(n) { return C.formatHours(n); }

  function signedWon(n) {
    if (n > 0) return '+' + won(n);
    if (n < 0) return '-' + won(Math.abs(n));
    return '0원';
  }

  /* 앱인토스 포팅 훅: 사이트에서는 window.ZenithAIT·ZenithTrack이 없으므로 아무 일도 하지 않는다. */
  var touched = { normal: false, pay: false, rates: false };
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

  var NORMAL_KEY = 'zenith_overtime_pay_normal_v1';
  var PAY_KEY = 'zenith_overtime_pay_settle_v1';
  var CHECK_KEY = 'zenith_overtime_pay_checklist_v1';

  var NORMAL_DEFAULTS = {
    'tw-base': '2500000', 'tw-fixed': '200000', 'tw-meal': '200000',
    'tw-bonus': '0', 'tw-minperf': '0', 'tw-weekly': '40',
    bonus: true, meal: true
  };
  var PAY_DEFAULTS = {
    'pay-ot': '16', 'pay-otnight': '4', 'pay-nightonly': '0', 'pay-holwithin': '8',
    'pay-holover': '0', 'pay-holnight': '0', 'pay-paid': '200000', five: true, useBonus: true
  };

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

  function loadNormalInputs() {
    var saved = lsGet(NORMAL_KEY, null);
    if (!saved) return;
    ['tw-base', 'tw-fixed', 'tw-meal', 'tw-bonus', 'tw-minperf', 'tw-weekly'].forEach(function (id) {
      if (saved[id] !== undefined) setInputValue(id, saved[id]);
    });
    if (saved.bonus !== undefined && $('tw-include-bonus')) $('tw-include-bonus').checked = !!saved.bonus;
    if (saved.meal !== undefined && $('tw-include-meal')) $('tw-include-meal').checked = !!saved.meal;
  }

  function saveNormalInputs() {
    var ok = lsSet(NORMAL_KEY, {
      'tw-base': val('tw-base'), 'tw-fixed': val('tw-fixed'), 'tw-meal': val('tw-meal'),
      'tw-bonus': val('tw-bonus'), 'tw-minperf': val('tw-minperf'), 'tw-weekly': val('tw-weekly'),
      bonus: checked('tw-include-bonus'), meal: checked('tw-include-meal')
    });
    setText('tw-save-msg', ok ? '입력값을 이 브라우저(localStorage)에 저장했습니다. 다음에 열면 그대로 불러옵니다.' : '');
  }

  function loadPayInputs() {
    var saved = lsGet(PAY_KEY, null);
    if (!saved) return;
    ['pay-ot', 'pay-otnight', 'pay-nightonly', 'pay-holwithin', 'pay-holover', 'pay-holnight', 'pay-paid'].forEach(function (id) {
      if (saved[id] !== undefined) setInputValue(id, saved[id]);
    });
    if (saved.five !== undefined && $('pay-five')) $('pay-five').checked = !!saved.five;
    if (saved.useBonus !== undefined && $('pay-use-bonus')) $('pay-use-bonus').checked = !!saved.useBonus;
  }

  function savePayInputs() {
    var ok = lsSet(PAY_KEY, {
      'pay-ot': val('pay-ot'), 'pay-otnight': val('pay-otnight'), 'pay-nightonly': val('pay-nightonly'),
      'pay-holwithin': val('pay-holwithin'), 'pay-holover': val('pay-holover'), 'pay-holnight': val('pay-holnight'),
      'pay-paid': val('pay-paid'), five: checked('pay-five'), useBonus: checked('pay-use-bonus')
    });
    setText('pay-save-msg', ok ? '근로시간을 이 브라우저(localStorage)에 저장했습니다.' : '');
  }

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['normal', 'pay', 'rates'];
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
      if (TAB_IDS[i]) touchPanel(TAB_IDS[i]);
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

  /* ------------------------------------------- ① 통상임금 */

  function touchPanel(key) {
    if (key === 'rates') touched.rates = true;
    else touched[key] = true;
  }

  function readNormal() {
    return {
      baseWage: numVal('tw-base'),
      fixedAllowance: numVal('tw-fixed'),
      mealAllowance: numVal('tw-meal'),
      annualBonus: numVal('tw-bonus'),
      annualMinPerf: numVal('tw-minperf'),
      includeBonus: checked('tw-include-bonus'),
      includeMeal: checked('tw-include-meal'),
      weeklyHours: numVal('tw-weekly') || 40
    };
  }

  function normalRowsHtml(nw) {
    function row(label, amount, note, cls) {
      return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th scope="row">' + esc(label) + '</th><td data-label="금액 (월)">' + esc(won(amount)) +
        '</td><td data-label="비고">' + esc(note) + '</td></tr>';
    }
    var rows = '';
    rows += row('월 기본급', nw.baseWage, '소정근로의 대가');
    rows += row('매월 고정 수당', nw.fixedAllowance, '직책·기술·근속·위험·교대 등');
    rows += row('식대·고정 보조금', nw.mealApplied, nw.includeMeal ? (nw.mealAllowance > 0 ? '포함' : '입력 없음') : '제외 설정');
    rows += row('정기상여금 (연간 ÷ 12)', nw.includeBonus ? nw.annualBonus / 12 : 0, nw.includeBonus ? '2024.12.19 판결 — 통상임금 포함' : '제외 설정');
    rows += row('최소보장 성과급 (연간 ÷ 12)', nw.includeBonus ? nw.annualMinPerf / 12 : 0, nw.includeBonus ? '실적 무관 최소보장분' : '제외 설정');
    rows += '<tr class="is-total"><th scope="row">월 통상임금</th><td data-label="금액 (월)">' + esc(won(nw.monthlyNormal)) + '</td><td data-label="비고">÷ ' + esc(num(nw.standardHours)) + '시간 = 시간급 ' + esc(won(nw.hourly)) + '</td></tr>';
    rows += row('정기상여 제외 시', nw.monthlyNormalNoBonus, '시간급 ' + won(nw.hourlyNoBonus));
    rows += row('정기상여 포함 효과', nw.bonusEffect.monthlyDiff, '시간급 ' + signedWon(nw.bonusEffect.hourlyDiff) + ' · 연장 1시간 ' + signedWon(nw.bonusEffect.overtimeOneHourDiff));
    return rows;
  }

  function perHourRowsHtml(nw) {
    return nw.perHour.map(function (p) {
      var extraOnly = p.key === 'nightOnly' || p.key === 'holidayNight';
      var addText = extraOnly ? '야간 50% 추가' : (p.extra >= 1 ? '가산 100%' : '가산 50%');
      var multText = extraOnly ? '가산 ' + p.mult + '배' : p.mult.toFixed(1) + '배';
      return '<tr><th scope="row">' + esc(p.label) + '</th><td data-label="가산">' + esc(addText) +
        '</td><td data-label="배율">' + esc(multText) + '</td><td data-label="1시간당 금액">' + esc(won(p.amount)) + '</td></tr>';
    }).join('');
  }

  function minWageRowsHtml() {
    var t = C.minWageTable();
    var a = t[0], b = t[1];
    function row(label, x, y) {
      return '<tr><th scope="row">' + esc(label) + '</th><td data-label="2026년">' + esc(won(x)) + '</td><td data-label="2027년">' + esc(won(y)) + '</td><td data-label="차이">' + esc(signedWon(y - x)) + '</td></tr>';
    }
    return row('시간급', a.hourly, b.hourly) +
      row('일급 (8시간)', a.daily, b.daily) +
      row('월급 (209시간)', a.monthly, b.monthly) +
      row('연장근로 1시간 (1.5배)', a.overtime, b.overtime) +
      row('연장 + 야간 1시간 (2.0배)', a.overtimeNight, b.overtimeNight) +
      row('휴일 8시간 초과 + 야간 1시간 (2.5배)', a.holidayOverNight, b.holidayOverNight);
  }

  function normalCopyText(nw) {
    var lines = [];
    lines.push('[통상임금 · 통상시급 계산]');
    lines.push('월 기본급 ' + won(nw.baseWage) + ' · 고정 수당 ' + won(nw.fixedAllowance) + ' · 식대·보조금 ' + won(nw.mealApplied));
    lines.push('정기상여금(연) ' + won(nw.annualBonus) + (nw.includeBonus ? ' · 통상임금 포함' : ' · 제외') + ' · 최소보장 성과급(연) ' + won(nw.annualMinPerf));
    lines.push('주 소정근로 ' + hrs(nw.weeklyHours) + ' → 주휴 ' + hrs(nw.holidayHours) + ' · 월 기준시간 ' + num(nw.standardHours) + '시간');
    lines.push('월 통상임금 ' + won(nw.monthlyNormal) + ' → 시간급 통상임금 ' + won(nw.hourly) + ' · 1일 통상임금 ' + won(nw.dailyNormal));
    lines.push('2027 최저임금 10,700원 대비 ' + signedWon(nw.minWage.diff2027) + ' (' + (nw.minWage.diff2027 >= 0 ? '+' : '') + pct(nw.minWage.rate2027, 2) + ')');
    lines.push('연장 1시간 ' + won(nw.perHour[0].amount) + ' · 연장+야간 1시간 ' + won(nw.perHour[2].amount) + ' · 휴일 8시간 초과 1시간 ' + won(nw.perHour[4].amount));
    if (nw.bonusEffect.monthlyDiff > 0) {
      lines.push('정기상여 포함 효과: 시간급 ' + won(nw.hourlyNoBonus) + ' → ' + won(nw.hourly) + ' (' + signedWon(nw.bonusEffect.hourlyDiff) + '), 연장 1시간 ' + signedWon(nw.bonusEffect.overtimeOneHourDiff));
    }
    lines.push('출처: 근로기준법 시행령 제6조 · 대법원 2024.12.19 선고 2020다247190 전원합의체 · 고용노동부고시 제2026-60호(2027 최저임금 10,700원)');
    lines.push('※ 참고용 계산입니다. 실제 통상임금 해당 여부는 회사 임금 규정·지급 관행에 따라 달라질 수 있습니다.');
    return lines.join('\n');
  }

  function renderNormal() {
    var o = readNormal();
    var nw = C.normalWage(o);

    if (!nw.valid || !(o.baseWage > 0)) {
      setTag('tw-verdict', '입력 확인', 'bad');
      setText('tw-detail', '월 기본급을 1원 이상 입력하세요.');
      setText('tw-next', '–');
      setText('tw-note', '');
      ['tw-monthly', 'tw-hourly', 'tw-daily', 'tw-hours'].forEach(function (id) { setText(id, '–'); });
      setHTML('tw-rows', '<tr><td colspan="3">월 기본급을 입력하면 통상임금 산정 내역을 보여 줍니다.</td></tr>');
      setHTML('tw-perhour-rows', '');
      var box0 = $('tw-copy-text'); if (box0) box0.value = '';
      setTag('tw-minwage-verdict', '–', '');
      setText('tw-minwage-detail', '시간급 통상임금을 2027년 최저임금 10,700원과 비교합니다.');
      return null;
    }

    if (nw.minWage.ok2027) {
      setTag('tw-verdict', nw.minWage.diff2027 === 0 ? '2027 최저임금과 같음' : '최저임금 이상 (+' + won(nw.minWage.diff2027) + ')', 'good');
    } else {
      setTag('tw-verdict', '최저임금 미달 (-' + won(Math.abs(nw.minWage.diff2027)) + ')', 'bad');
    }

    setText('tw-detail', '월 통상임금 ' + won(nw.monthlyNormal) + ' ÷ ' + num(nw.standardHours) + '시간 = 시간급 ' + won(nw.hourly) +
      ' · 1일 통상임금 ' + won(nw.dailyNormal) + ' · 주휴수당 ' + won(nw.weeklyHolidayPay));
    if (nw.bonusEffect.monthlyDiff > 0) {
      setText('tw-next', '정기상여금 포함 효과: 시간급 ' + won(nw.hourlyNoBonus) + ' → ' + won(nw.hourly) + ' (' + signedWon(nw.bonusEffect.hourlyDiff) +
        ') · 연장 1시간 ' + signedWon(nw.bonusEffect.overtimeOneHourDiff));
    } else {
      setText('tw-next', '연장 1시간 ' + won(nw.perHour[0].amount) + ' · 연장+야간 1시간 ' + won(nw.perHour[2].amount) +
        ' · 휴일 8시간 초과 1시간 ' + won(nw.perHour[4].amount));
    }
    setText('tw-note', '주 ' + hrs(nw.weeklyHours) + ' → 주휴 ' + hrs(nw.holidayHours) + ' · 월 기준시간 ' + num(nw.standardHours) +
      '시간(' + nw.hoursRaw.toFixed(2) + ' 반올림) · 시간급은 소수점을 유지해 곱하고 항목별 원 단위 반올림');

    setText('tw-monthly', won(nw.monthlyNormal));
    setText('tw-hourly', won(nw.hourly));
    setText('tw-daily', won(nw.dailyNormal));
    setText('tw-hours', num(nw.standardHours) + '시간');

    setHTML('tw-rows', normalRowsHtml(nw));
    setHTML('tw-perhour-rows', perHourRowsHtml(nw));
    setHTML('tw-minwage-rows', minWageRowsHtml());

    if (nw.minWage.ok2027) {
      setTag('tw-minwage-verdict', nw.minWage.diff2027 === 0 ? '최저임금과 같음' : '최저임금 이상 (+' + won(nw.minWage.diff2027) + ')', 'good');
    } else {
      setTag('tw-minwage-verdict', '최저임금 미달 (-' + won(Math.abs(nw.minWage.diff2027)) + ')', 'bad');
    }
    var mwDetail = '2027년 최저임금 10,700원 대비 ' + signedWon(nw.minWage.diff2027) + ' (' + (nw.minWage.ok2027 ? '+' : '') + pct(nw.minWage.rate2027, 2) + ')' +
      ' · 2026년 최저임금 10,320원 대비 ' + signedWon(nw.minWage.diff2026);
    if (nw.minWage.monthlyFullTime) {
      mwDetail += ' · 월 환산 ' + won(nw.monthlyNormal) + ' vs 2027 최저임금 월 2,236,300원 (' + signedWon(nw.minWage.monthlyMinDiff) + ')';
    }
    setText('tw-minwage-detail', mwDetail);

    var box = $('tw-copy-text');
    if (box) box.value = normalCopyText(nw);

    // ②탭·③탭이 이 통상임금을 쓰므로 함께 갱신한다
    setText('pay-tw-ref', '①탭 통상임금 기준: 월 ' + won(nw.monthlyNormal) + ' · 시간급 ' + won(nw.hourly) + ' · 월 기준시간 ' + num(nw.standardHours) + '시간' +
      (nw.includeBonus ? ' (정기상여 포함)' : ' (정기상여 제외)'));
    renderRates();
    return nw;
  }

  /* ------------------------------------------- ② 연장·야간·휴일수당 정산 */

  function readPay() {
    var o = readNormal();
    var useBonus = checked('pay-use-bonus');
    if (!useBonus) o.includeBonus = false;
    o.fivePlus = checked('pay-five');
    o.overtimeHours = numVal('pay-ot');
    o.overtimeNightHours = numVal('pay-otnight');
    o.nightOnlyHours = numVal('pay-nightonly');
    o.holidayWithinHours = numVal('pay-holwithin');
    o.holidayOverHours = numVal('pay-holover');
    o.holidayNightHours = numVal('pay-holnight');
    o.paidFixedAllowance = numVal('pay-paid');
    return o;
  }

  function payRowsHtml(r) {
    var html = '';
    r.lines.forEach(function (l) {
      var mult = l.key === 'nightOnly' || l.key === 'holidayNight' ? '+' + l.mult + '배' : l.mult.toFixed(2).replace(/0$/, '') + '배';
      html += '<tr><th scope="row">' + esc(l.label) + '</th><td data-label="시간">' + esc(hrs(l.hours)) + '</td><td data-label="배율">' + esc(mult) + '</td><td data-label="금액">' + esc(won(l.amount)) + '</td></tr>';
    });
    html += '<tr class="is-total"><th scope="row">법정 가산수당 합계</th><td data-label="시간">' + esc(hrs(r.totalHours)) + '</td><td data-label="배율">–</td><td data-label="금액">' + esc(won(r.total)) + '</td></tr>';
    html += '<tr><th scope="row">이미 받은 고정 연장·야간·휴일수당</th><td data-label="시간">–</td><td data-label="배율">–</td><td data-label="금액">' + esc(won(r.paidFixed)) + '</td></tr>';
    html += '<tr class="is-total"><th scope="row">추가로 받아야 할 차액</th><td data-label="시간">–</td><td data-label="배율">–</td><td data-label="금액">' + (r.shortfall > 0 ? esc(won(r.shortfall)) : '0원' + (r.overpaid > 0 ? ' (고정수당이 ' + won(r.overpaid) + ' 많음)' : '')) + '</td></tr>';
    return html;
  }

  function payCopyText(r) {
    var nw = r.normalWage;
    var lines = [];
    lines.push('[통상임금 기준 연장·야간·휴일수당 정산]');
    lines.push('통상시급 ' + won(nw.hourly) + ' (월 통상임금 ' + won(nw.monthlyNormal) + ' ÷ ' + num(nw.standardHours) + '시간) · ' + (r.fivePlus ? '상시 5인 이상(제56조 가산)' : '상시 5인 미만(가산 없음)'));
    lines.push('연장 ' + hrs(r.otDay) + ' · 연장 중 야간 ' + hrs(r.otNight) + ' · 야간(소정 내) ' + hrs(r.nightOnly) + ' · 휴일 8시간 이내 ' + hrs(r.holWithin) + ' · 휴일 8시간 초과 ' + hrs(r.holOver) + ' · 휴일 야간 ' + hrs(r.holNight));
    r.lines.forEach(function (l) {
      if (l.hours > 0) lines.push('  - ' + l.label + ' ' + hrs(l.hours) + ' × ' + l.mult + ' = ' + won(l.amount));
    });
    lines.push('법정 가산수당 합계: ' + won(r.total) + ' (연 환산 ' + won(r.annual) + ')');
    lines.push('이미 받은 고정수당: ' + won(r.paidFixed) + ' → 추가로 받아야 할 차액: ' + won(r.shortfall) + (r.overpaid > 0 ? ' (고정수당이 ' + won(r.overpaid) + ' 많음)' : ''));
    lines.push('주평균 연장근로 ' + hrs(r.weeklyOvertime) + ' (한도 12시간 ' + (r.weeklyLimitOk ? '이내' : '초과 ' + hrs(r.weeklyOvertimeExcess)) + ')');
    lines.push('출처: 근로기준법 제56조 · 제53조 · 대법원 2024.12.19 선고 2020다247190 전원합의체 · 대법원 2010.5.13 선고 2008다6052');
    lines.push('※ 참고용 계산입니다. 실제 정산은 급여명세서·취업규칙·실근로시간에 따라 달라질 수 있습니다.');
    return lines.join('\n');
  }

  function renderPay() {
    var o = readPay();
    var r = C.settle(o);
    var nw = r.normalWage;

    if (!nw.valid || !(o.baseWage > 0)) {
      setTag('pay-verdict', '①탭 확인', 'bad');
      setText('pay-detail', '①탭에서 월 기본급을 먼저 입력하세요.');
      setText('pay-next', '–');
      setText('pay-note', '');
      ['pay-total', 'pay-annual', 'pay-paid-out', 'pay-shortfall'].forEach(function (id) { setText(id, '–'); });
      setHTML('pay-rows', '<tr><td colspan="4">①탭에서 월 기본급을 입력하면 항목별 가산수당을 계산합니다.</td></tr>');
      setText('pay-limit', '–');
      var box0 = $('pay-copy-text'); if (box0) box0.value = '';
      return null;
    }

    if (r.total === 0) {
      setTag('pay-verdict', '근로시간 0', 'good');
    } else if (r.shortfall > 0) {
      setTag('pay-verdict', '차액 ' + won(r.shortfall) + ' 더 받아야', 'bad');
    } else {
      setTag('pay-verdict', '고정수당으로 충당됨', 'good');
    }

    setText('pay-detail', '법정 가산수당 ' + won(r.total) + ' − 이미 받은 고정수당 ' + won(r.paidFixed) +
      (r.shortfall > 0 ? ' = 차액 ' + won(r.shortfall) : (r.overpaid > 0 ? ' (고정수당이 ' + won(r.overpaid) + ' 많음)' : ' = 차액 없음')));
    setText('pay-next', '연 환산 ' + won(r.annual) + ' · 주평균 연장 ' + hrs(r.weeklyOvertime) + ' (한도 12시간 ' +
      (r.weeklyLimitOk ? '이내' : '초과 ' + hrs(r.weeklyOvertimeExcess)) + ')');
    setText('pay-note', (r.fivePlus ? '상시 5인 이상 — 연장 1.5배 · 야간 +0.5배 · 휴일 1.5/2.0배' : '상시 5인 미만 — 제56조 가산 없음(실근로 1.0배)') +
      ' · 통상시급 ' + won(nw.hourly));

    setText('pay-total', won(r.total));
    setText('pay-annual', won(r.annual));
    setText('pay-paid-out', won(r.paidFixed));
    setText('pay-shortfall', r.shortfall > 0 ? won(r.shortfall) : '0원');

    setHTML('pay-rows', payRowsHtml(r));

    if (r.weeklyLimitOk) {
      setText('pay-limit', '주평균 연장근로 ' + hrs(r.weeklyOvertime) + ' — 주 12시간 한도 이내입니다.');
    } else {
      setText('pay-limit', '주평균 연장근로 ' + hrs(r.weeklyOvertime) + ' — 주 12시간 한도를 ' + hrs(r.weeklyOvertimeExcess) + ' 초과했습니다.');
    }

    var box = $('pay-copy-text');
    if (box) box.value = payCopyText(r);
    return r;
  }

  /* ------------------------------------------- ③ 배율·기준표·연차·체크리스트 */

  function ratesRowsHtml(nw) {
    var rows = [
      { label: '일반 근로 (소정근로)', mult: 1.0, extra: '없음' },
      { label: '연장근로', mult: 1.5, extra: '연장 50%' },
      { label: '야간근로 (소정근로 내, 가산분)', mult: 0.5, extra: '야간 50%' },
      { label: '연장 + 야간', mult: 2.0, extra: '연장 50% + 야간 50%' },
      { label: '휴일근로 8시간 이내', mult: 1.5, extra: '휴일 50%' },
      { label: '휴일근로 8시간 초과', mult: 2.0, extra: '휴일 100%' },
      { label: '휴일 8시간 이내 + 야간', mult: 2.0, extra: '휴일 50% + 야간 50%' },
      { label: '휴일 8시간 초과 + 야간', mult: 2.5, extra: '휴일 100% + 야간 50%' }
    ];
    var h = nw.valid ? nw.hourlyRaw : 0;
    return rows.map(function (r) {
      var mine = r.label === '야간근로 (소정근로 내, 가산분)'
        ? (nw.valid ? '가산 ' + won(Math.round(h * 0.5)) : '–')
        : (nw.valid ? won(Math.round(h * r.mult)) : '–');
      var mw = r.label === '야간근로 (소정근로 내, 가산분)' ? '가산 ' + won(Math.round(10700 * 0.5)) : won(Math.round(10700 * r.mult));
      return '<tr><th scope="row">' + esc(r.label) + '</th><td data-label="가산">' + esc(r.extra) + '</td><td data-label="배율">' + esc(r.mult + '배') +
        '</td><td data-label="내 시급 기준">' + esc(mine) + '</td><td data-label="2027 최저임금 기준">' + esc(mw) + '</td></tr>';
    }).join('');
  }

  function ratesMinWageRowsHtml() {
    var t = C.minWageTable();
    var a = t[0], b = t[1];
    function row(label, x, y) {
      return '<tr><th scope="row">' + esc(label) + '</th><td data-label="2026년">' + esc(won(x)) + '</td><td data-label="2027년">' + esc(won(y)) + '</td><td data-label="차이">' + esc(signedWon(y - x)) + '</td></tr>';
    }
    return row('시간급', a.hourly, b.hourly) + row('일급 (8시간)', a.daily, b.daily) + row('월급 (209시간)', a.monthly, b.monthly) +
      row('연장 1시간 (1.5배)', a.overtime, b.overtime) + row('연장+야간 1시간 (2.0배)', a.overtimeNight, b.overtimeNight) +
      row('휴일 8시간 초과+야간 1시간 (2.5배)', a.holidayOverNight, b.holidayOverNight);
  }

  function renderRates() {
    var nw = C.normalWage(readNormal());
    setHTML('rates-rows', ratesRowsHtml(nw));
    setHTML('rates-minwage-rows', ratesMinWageRowsHtml());

    var leave = C.annualLeavePay(Object.assign({}, readNormal(), { unusedLeaveDays: numVal('leave-days') }));
    var dayEl = $('leave-daypay');
    if (dayEl) dayEl.value = leave.valid ? won(leave.oneDayPay) : '–';
    if (!leave.valid) {
      setText('leave-amount', '–');
      setText('leave-detail', '①탭에서 월 기본급을 먼저 입력하세요.');
    } else {
      setText('leave-amount', won(leave.amount));
      setText('leave-detail', '1일 통상임금 ' + won(leave.oneDayPay) + ' (시간급 × ' + hrs(leave.dailyHours) + ') × 미사용 ' + leave.days + '일 = ' + won(leave.amount));
    }
  }

  var clState = { checked: {} };

  function loadChecklist() {
    var saved = lsGet(CHECK_KEY, null);
    if (saved && saved.checked && typeof saved.checked === 'object') clState.checked = saved.checked;
  }

  function saveChecklist() {
    var ok = lsSet(CHECK_KEY, clState);
    setText('cl-save-msg', ok ? '체크 상태를 이 브라우저(localStorage)에 저장했습니다.' : '');
  }

  function clCount() {
    var n = 0;
    C.CHECKLIST.forEach(function (c) { if (clState.checked[c.id]) n += 1; });
    return n;
  }

  function renderChecklist() {
    var cards = $('cl-cards');
    if (cards) {
      cards.innerHTML = C.CHECKLIST.map(function (c) {
        var on = !!clState.checked[c.id];
        return '<article class="chg-card' + (on ? ' is-checked' : '') + '" data-id="' + esc(c.id) + '">' +
          '<div class="chg-head"><label class="chg-check"><input type="checkbox" class="chk-box" data-id="' + esc(c.id) + '"' + (on ? ' checked' : '') + '> <span>확인</span></label></div>' +
          '<h3 class="chg-title">' + esc(c.text) + '</h3></article>';
      }).join('');
    }
    var n = clCount();
    setText('cl-count', '점검 항목 ' + n + '/' + C.CHECKLIST.length + ' 확인');
    var bar = $('cl-progress-bar');
    if (bar) bar.style.width = (C.CHECKLIST.length ? Math.round(n / C.CHECKLIST.length * 100) : 0) + '%';
  }

  function bindChecklist() {
    var cards = $('cl-cards');
    if (cards) {
      cards.addEventListener('change', function (ev) {
        var t = ev && ev.target;
        if (!t || String(t.className || '').indexOf('chk-box') < 0) return;
        var id = t.getAttribute('data-id');
        if (!id) return;
        if (t.checked) clState.checked[id] = true; else delete clState.checked[id];
        touched.rates = true;
        var article = t.closest ? t.closest('.chg-card') : null;
        if (article && article.classList) article.classList.toggle('is-checked', !!t.checked);
        saveChecklist();
        renderChecklist();
        renderAll();
      });
    }
    var reset = $('cl-reset');
    if (reset) {
      reset.addEventListener('click', function () {
        clState = { checked: {} };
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
    if (panelVisible('panel-normal')) {
      var nw = renderNormal();
      if (nw) {
        AIT('normal', '통상임금 계산', '시간급 ' + won(nw.hourly) + ' · 월 ' + won(nw.monthlyNormal), [
          { label: '시간급 통상임금', value: nw.hourly, format: 'won', better: 'higher' },
          { label: '월 통상임금', value: nw.monthlyNormal, format: 'won', better: 'higher' },
          { label: '1일 통상임금', value: nw.dailyNormal, format: 'won', better: 'higher' }
        ]);
      }
    }
    if (panelVisible('panel-pay')) {
      var r = renderPay();
      if (r) {
        AIT('pay', '연장·야간·휴일수당 정산', '법정수당 ' + won(r.total) + ' · 차액 ' + won(r.shortfall), [
          { label: '법정 가산수당', value: r.total, format: 'won', better: 'higher' },
          { label: '추가로 받아야 할 차액', value: r.shortfall, format: 'won', better: 'higher' },
          { label: '연 환산', value: r.annual, format: 'won', better: 'higher' }
        ]);
      }
    }
    if (panelVisible('panel-rates')) {
      renderRates();
      renderChecklist();
      AIT('rates', '급여 점검 체크리스트', clCount() + '/' + C.CHECKLIST.length + ' 확인', [
        { label: '확인 항목', value: clCount(), format: 'count' },
        { label: '전체 항목', value: C.CHECKLIST.length, format: 'count' }
      ]);
    }
  }

  /* ------------------------------------------------------------ 입력 연결 */

  ['tw-base', 'tw-fixed', 'tw-meal', 'tw-bonus', 'tw-minperf', 'tw-weekly', 'tw-include-bonus', 'tw-include-meal'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { touched.normal = true; saveNormalInputs(); renderAll(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });

  ['pay-ot', 'pay-otnight', 'pay-nightonly', 'pay-holwithin', 'pay-holover', 'pay-holnight', 'pay-paid', 'pay-five', 'pay-use-bonus'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { touched.pay = true; savePayInputs(); renderAll(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });

  (function bindLeave() {
    var el = $('leave-days');
    if (!el) return;
    var on = function () { touched.rates = true; renderRates(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  })();

  (function bindChips() {
    [].slice.call(document.querySelectorAll('.preset-chip')).forEach(function (chip) {
      chip.addEventListener('click', function () {
        var raw = chip.getAttribute('data-set');
        if (!raw) return;
        var set;
        try { set = JSON.parse(raw); } catch (e) { return; }
        Object.keys(set).forEach(function (id) { setInputValue(id, String(set[id])); });
        touched.normal = true;
        saveNormalInputs();
        renderAll();
      });
    });
  })();

  (function bindResetNormal() {
    var btn = $('tw-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Object.keys(NORMAL_DEFAULTS).forEach(function (k) {
        if (k === 'bonus') { if ($('tw-include-bonus')) $('tw-include-bonus').checked = NORMAL_DEFAULTS.bonus; }
        else if (k === 'meal') { if ($('tw-include-meal')) $('tw-include-meal').checked = NORMAL_DEFAULTS.meal; }
        else setInputValue(k, NORMAL_DEFAULTS[k]);
      });
      touched.normal = true;
      saveNormalInputs();
      renderAll();
    });
  })();

  (function bindResetPay() {
    var btn = $('pay-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Object.keys(PAY_DEFAULTS).forEach(function (k) {
        if (k === 'five') { if ($('pay-five')) $('pay-five').checked = PAY_DEFAULTS.five; }
        else if (k === 'useBonus') { if ($('pay-use-bonus')) $('pay-use-bonus').checked = PAY_DEFAULTS.useBonus; }
        else setInputValue(k, PAY_DEFAULTS[k]);
      });
      touched.pay = true;
      savePayInputs();
      renderAll();
    });
  })();

  bindCopy('tw-copy', 'tw-copy-text', 'tw-copy-status');
  bindCopy('pay-copy', 'pay-copy-text', 'pay-copy-status');
  bindChecklist();

  loadNormalInputs();
  loadPayInputs();
  loadChecklist();
  renderAll();
  syncTabFromHash();
  try { window.addEventListener('hashchange', syncTabFromHash); } catch (e) { /* 무시 */ }

  /* 앱인토스 포팅 빌드 확인용 표식 */
  try { document.documentElement.setAttribute('data-overtime-pay-ready', '1'); } catch (e) { /* 무시 */ }
})();
