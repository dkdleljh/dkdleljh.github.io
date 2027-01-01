/*!
 * 주휴수당 · 2027 최저임금 · 알바 실수령 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.AlbaPay;
  if (!C) { return; }

  function $(id) { return document.getElementById(id); }

  function numFrom(el) {
    if (!el) return 0;
    return Number(String(el.value).replace(/[^\d.\-]/g, '')) || 0;
  }

  function n0(v) { return Math.round(v).toLocaleString('ko-KR'); }
  function won(v) { return n0(v) + '원'; }
  function pct1(v) { return (Math.round(v * 1000) / 10).toFixed(1) + '%'; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function setText(id, text) { var el = $(id); if (el) el.textContent = text; }
  function setHTML(id, html) { var el = $(id); if (el) el.innerHTML = html; }
  function checked(id) { var el = $(id); return !!(el && el.checked); }
  function val(id) { var el = $(id); return el ? el.value : ''; }
  function numInput(id) { return numFrom($(id)); }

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

  var TAB_IDS = ['holiday', 'netpay', 'premium'];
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
    if (idx >= 0 && tabs[idx] && tabs[idx].getAttribute('aria-selected') !== 'true') {
      selectTab(idx, false);
    }
  }

  if (window.addEventListener) window.addEventListener('hashchange', syncTabFromHash);

  /* ------------------------------------------------------ 지급 방식 전환 */

  function syncModeBlocks() {
    var select = $('np-method');
    if (!select) return;
    var mode = select.value;
    [].slice.call(document.querySelectorAll('#panel-netpay .mode-block')).forEach(function (block) {
      block.hidden = block.getAttribute('data-mode') !== mode;
    });
  }

  /* ---------------------------------------------------- 1. 주휴수당 계산 */

  function computeHoliday() {
    var wage = numInput('hw-wage');
    var week = numInput('hw-week');
    var ref = numInput('hw-ref');

    var r = C.weeklyHoliday({
      hourlyWage: wage,
      weeklyHours: week,
      refWeeklyHours: ref,
      holidayIncluded: checked('hw-included'),
      attended: checked('hw-attend')
    });

    setText('hw-holiday-hours', r.holidayHours ? r.holidayHours + '시간' : '0시간');
    setText('hw-weekly-pay', won(r.weeklyPay));
    setText('hw-monthly-pay', won(r.monthlyPay));
    setText('hw-month-gross', won(r.monthlyGross));
    setText('hw-share', r.monthlyGross > 0 ? pct1(r.holidayShare) : '0%');
    setText('hw-note', r.reason);

    var check = C.minWageCheck({
      hourlyWage: wage,
      weeklyHours: week,
      refWeeklyHours: ref,
      attended: checked('hw-attend'),
      probation: checked('hw-probation'),
      holidayIncluded: checked('hw-included')
    });

    var status = $('hw-min-status');
    if (status) {
      status.textContent = check.compliant ? '최저임금 이상' : '최저임금 미달';
      status.className = 'tag ' + (check.compliant ? 'tag-good' : 'tag-bad');
    }
    var detail = [];
    detail.push('2027년 최저임금은 시급 <b>' + won(check.legalHourly) + '</b>입니다' +
      (check.probation ? ' (수습 10% 감액 적용)' : '') + '.');
    if (check.holidayIncluded) {
      detail.push('주휴수당을 분리한 기본시급은 <b>' +
        won(check.effectiveHourly) + '</b>입니다.');
    }
    if (check.compliant) {
      detail.push('입력한 조건에서 기본시급이 최저임금 이상입니다.');
    } else {
      detail.push('시급이 <b>' + won(check.shortPerHour) + '</b> 부족합니다. 한 달 기준 <b>' +
        won(check.monthlyShort) + '</b>, 1년이면 <b>' + won(check.annualShort) + '</b>을 덜 받는 셈입니다.');
      detail.push('최저임금 미달분은 사업주가 소급해 지급해야 하고, 신고 시 3년치까지 청구할 수 있습니다.');
    }
    setHTML('hw-min-detail', detail.join(' '));

    var rows = C.holidayTable(r.hourlyWage, ref).map(function (row) {
      return '<tr><th scope="row">주 ' + row.weeklyHours + '시간</th>' +
        '<td>' + (row.eligible ? row.holidayHours + '시간' : '발생 없음') + '</td>' +
        '<td>' + won(row.weeklyPay) + '</td>' +
        '<td>' + won(row.monthlyPay) + '</td></tr>';
    }).join('');
    setHTML('hw-table-body', rows);
  }

  /* ------------------------------------------------- 2. 알바 월 실수령 */

  function computeNet() {
    var wage = numInput('np-wage');
    var week = numInput('np-week');
    var method = val('np-method') || 'employee';

    var holiday = C.weeklyHoliday({ hourlyWage: wage, weeklyHours: week, attended: true });
    var monthlyGross = holiday.monthlyGross;

    var rows = [];
    var head = '';
    var totalDeduction = 0;
    var net = 0;
    var gross = monthlyGross;
    var note = '';

    if (method === 'employee') {
      var r = C.netPayEmployee({
        monthlyGross: monthlyGross,
        weeklyHours: week,
        contractMonths: numInput('np-months'),
        age: numInput('np-age'),
        dependents: numInput('np-dependents'),
        children: numInput('np-children')
      });
      gross = r.monthlyGross;
      totalDeduction = r.deduction;
      net = r.net;

      rows = [
        ['국민연금 (5%)', r.pension],
        ['건강보험 (3.595%)', r.health],
        ['장기요양 (건강보험료의 약 13.90%)', r.ltci],
        ['고용보험 (0.9%)', r.employment],
        ['소득세 (연말정산 기준 월할)', r.incomeTax],
        ['지방소득세 (소득세의 10%)', r.localTax]
      ].map(function (row) {
        return '<tr><th scope="row">' + esc(row[0]) + '</th><td>' + won(row[1]) + '</td></tr>';
      }).join('');
      head = '4대보험 + 소득세 내역';

      var elig = r.eligibility;
      var marks = [
        ['국민연금', elig.pension],
        ['건강보험', elig.health],
        ['장기요양보험', elig.health],
        ['고용보험', elig.employment],
        ['산재보험', elig.industrial]
      ];
      setHTML('np-elig-body', marks.map(function (m) {
        return '<tr><th scope="row">' + m[0] + '</th><td><span class="tag ' +
          (m[1] ? 'tag-good' : 'tag-bad') + '">' + (m[1] ? '가입 대상' : '가입 제외') +
          '</span></td></tr>';
      }).join(''));

      var memo = ['월 소정근로시간 환산 <b>' + elig.monthlyHours + '시간</b> 기준으로 판정했습니다.'];
      if (elig.notes.length) memo = memo.concat(elig.notes.map(esc));
      memo.push('산재보험은 근로시간과 관계없이 모든 사업장에서 적용됩니다.');
      setHTML('np-memo', memo.join(' '));
      note = '4대보험은 근로계약상 소정근로시간으로 가입 여부가 갈립니다. 실제 근무가 계약보다 많다면 계약서를 먼저 고쳐야 합니다.';
    } else if (method === 'daily') {
      var d = C.dailyWorker({
        dailyWage: numInput('np-daily-wage'),
        workDays: numInput('np-daily-days')
      });
      gross = d.monthlyGross;
      totalDeduction = d.deduction;
      net = d.net;
      rows = [
        ['소득세 (일 15만원 공제 후 6%)', d.incomeTaxPerDay * d.workDays],
        ['지방소득세 (소득세의 10%)', d.localTaxPerDay * d.workDays],
        ['고용보험 (0.9%)', d.employmentPerDay * d.workDays]
      ].map(function (row) {
        return '<tr><th scope="row">' + esc(row[0]) + '</th><td>' + won(row[1]) + '</td></tr>';
      }).join('');
      head = '일용근로 소득세 · 고용보험 내역 (월 ' + d.workDays + '일 기준)';
      setHTML('np-elig-body', '<tr><th scope="row">고용보험</th><td><span class="tag tag-good">가입 대상</span></td></tr>' +
        '<tr><th scope="row">산재보험</th><td><span class="tag tag-good">가입 대상</span></td></tr>' +
        '<tr><th scope="row">국민연금·건강보험</th><td><span class="tag tag-bad">일용근로자로 신고 시 제외</span></td></tr>');
      setHTML('np-memo', '일용근로소득은 1일 ' + won(150000) + '을 공제한 뒤 6%를 떼고, 소득세가 1,000원 미만이면 징수하지 않습니다. 한 달 8일 이상 일하면 국민연금·건강보험 가입 대상이 될 수 있습니다.');
      note = '일용근로자는 1일 단위로 고용계약이 끝나는 형태입니다. 같은 사업장에서 계속 일하면 일반 근로자로 신고해야 합니다.';
    } else {
      var f = C.freelancePayment({ monthlyGross: monthlyGross });
      gross = f.monthlyGross;
      totalDeduction = f.deduction;
      net = f.net;
      rows = [
        ['소득세 2%', f.incomeTax],
        ['지방소득세 0.2%', f.localTax]
      ].map(function (row) {
        return '<tr><th scope="row">' + esc(row[0]) + '</th><td>' + won(row[1]) + '</td></tr>';
      }).join('');
      head = '2.2% 원천징수 내역';
      setHTML('np-elig-body', '<tr><th scope="row">4대보험</th><td><span class="tag tag-bad">별도 산정</span></td></tr>');
      setHTML('np-memo', '2027년 지급 일반 인적용역 사업소득을 월 1회 지급하는 경우입니다. 법정 예외와 근로소득에는 적용하지 마세요.');
      note = '2.2% 처리된 근로자는 근로자성 판단을 통해 근로자로 인정받을 수 있습니다. 급여명세서와 업무 지시 관계를 남겨 두세요.';
    }

    setText('np-gross', won(gross));
    setText('np-deduction', won(totalDeduction));
    setText('np-net', won(net));
    setText('np-rate', gross > 0 ? pct1(totalDeduction / gross) : '0%');
    setHTML('np-table-head', head);
    setHTML('np-table-body', rows);
    setText('np-note', note);
  }

  /* ---------------------------------------- 3. 연장·야간·휴일 가산수당 */

  function computePremium() {
    var wage = numInput('pr-wage');
    var r = C.premiumPay({
      hourlyWage: wage,
      overtimeHours: numInput('pr-overtime'),
      nightHours: numInput('pr-night'),
      holidayHours: numInput('pr-holiday'),
      holidayOverHours: numInput('pr-holiday-over'),
      fiveOrMore: checked('pr-five')
    });

    setText('pr-overtime-pay', won(r.overtimePay));
    setText('pr-night-pay', won(r.nightPay));
    setText('pr-holiday-pay', won(r.holidayPay));
    setText('pr-holiday-over-pay', won(r.holidayOverPay));
    setText('pr-total', won(r.total));
    setText('pr-base', won(r.basePayForHours));

    var note;
    if (r.fiveOrMore) {
      note = '연장 1.5배, 야간(22~06시) 0.5배 가산, 휴일 8시간 이내 1.5배·초과 2배를 적용했습니다. 근로기준법 제56조는 상시 5인 이상 사업장에 적용됩니다.';
    } else {
      note = '5인 미만 사업장은 가산 규정이 적용되지 않아 실제 근로시간분(1배)만 계산했습니다. 시급에 주휴수당이 포함된 경우 그만큼 더 붙을 수 있습니다.';
    }
    setText('pr-note', note);

    var five = C.premiumPay({
      hourlyWage: wage,
      overtimeHours: numInput('pr-overtime'),
      nightHours: numInput('pr-night'),
      holidayHours: numInput('pr-holiday'),
      holidayOverHours: numInput('pr-holiday-over'),
      fiveOrMore: true
    }).total;
    var under = C.premiumPay({
      hourlyWage: wage,
      overtimeHours: numInput('pr-overtime'),
      nightHours: numInput('pr-night'),
      holidayHours: numInput('pr-holiday'),
      holidayOverHours: numInput('pr-holiday-over'),
      fiveOrMore: false
    }).total;
    setText('pr-diff', r.fiveOrMore
      ? '같은 근무를 5인 미만 사업장에서 하면 ' + won(under) + '으로, ' + won(five - under) + ' 적습니다.'
      : '5인 이상 사업장이라면 같은 근무에 ' + won(five) + '으로, ' + won(five - under) + ' 더 받습니다.');
  }

  /* ---------------------------------------------------------- 이벤트 연결 */

  function recomputeAll() {
    computeHoliday();
    computeNet();
    computePremium();
  }

  [].slice.call(document.querySelectorAll('#panel-holiday input, #panel-holiday select')).forEach(function (el) {
    el.addEventListener('input', computeHoliday);
    el.addEventListener('change', computeHoliday);
  });
  [].slice.call(document.querySelectorAll('#panel-netpay input, #panel-netpay select')).forEach(function (el) {
    el.addEventListener('input', computeNet);
    el.addEventListener('change', function () { syncModeBlocks(); computeNet(); });
  });
  [].slice.call(document.querySelectorAll('#panel-premium input')).forEach(function (el) {
    el.addEventListener('input', computePremium);
    el.addEventListener('change', computePremium);
  });

  syncModeBlocks();
  syncTabFromHash();
  recomputeAll();
}());
