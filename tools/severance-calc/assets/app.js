/*!
 * 퇴직금 · 연차수당 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.SeveranceCalc;
  if (!C) { return; }

  function $(id) { return document.getElementById(id); }

  function numFrom(el) {
    if (!el) return 0;
    return Number(String(el.value).replace(/[^\d.\-]/g, '')) || 0;
  }

  function optionalNumFrom(el) {
    if (!el) return null;
    var raw = String(el.value).replace(/[^\d.\-]/g, '');
    if (raw === '') return null;
    var n = Number(raw);
    return isFinite(n) ? n : null;
  }

  function n0(v) { return Math.round(v).toLocaleString('ko-KR'); }
  function won(v) { return n0(v) + '원'; }
  function signed(v) {
    if (!v) return '0원';
    return (v > 0 ? '+' : '−') + won(Math.abs(v));
  }
  function pct1(v) { return (Math.round(v * 1000) / 10).toFixed(1) + '%'; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function setText(el, text) { if (el) el.textContent = text; }
  function setHTML(el, html) { if (el) el.innerHTML = html; }
  function setClass(el, cls) { if (el) el.className = cls; }
  function checked(el) { return !!(el && el.checked); }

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
    try { el.setSelectionRange(pos, pos); } catch (e) { /* type=number 등 */ }
  }

  [].slice.call(document.querySelectorAll('[data-money]')).forEach(function (el) {
    el.addEventListener('input', function () { formatMoneyField(el); });
    el.addEventListener('blur', function () { formatMoneyField(el); });
  });

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['severance', 'annual', 'compare'];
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

  /* =================================================== 1. 퇴직금 계산 */

  function severanceInputs() {
    return {
      startDate: $('sv-start') ? $('sv-start').value : '',
      endDate: $('sv-end') ? $('sv-end').value : '',
      wage3m: numFrom($('sv-wage3m')),
      annualBonus: numFrom($('sv-bonus')),
      annualLeavePay: numFrom($('sv-leave-pay')),
      monthlyOrdinaryWage: numFrom($('sv-monthly-ordinary')),
      weeklyHours: numFrom($('sv-weekly')) || 40
    };
  }

  var lastSeverance = null;

  function renderSeverance() {
    var r = C.severancePay(severanceInputs());
    lastSeverance = r;

    var verdict = $('sv-verdict');
    var title = $('sv-verdict-title');
    var sub = $('sv-verdict-sub');

    if (!r.service.valid) {
      setClass(verdict, 'verdict is-bad');
      setText(title, '날짜를 확인해 주세요');
      setText(sub, '입사일과 퇴사일을 넣으면 퇴직금이 계산됩니다.');
    } else if (!r.eligible) {
      setClass(verdict, 'verdict is-bad');
      setText(title, '법정 퇴직금 대상이 아닙니다');
      setText(sub, r.reasons[0] || '계속근로 1년 이상·주 15시간 이상이어야 퇴직금이 발생합니다.');
    } else {
      setClass(verdict, 'verdict is-good');
      setText(title, '세전 퇴직금 ' + won(r.pay));
      setText(sub, '세후 실수령 약 ' + won(r.tax.net) + ' · ' + r.service.label + ' 근속 · ' + r.taxYears + '년 근속연수 기준');
    }

    setText($('sv-days'), r.service.valid ? n0(r.service.days) + '일' : '–');
    setText($('sv-days-note'), r.service.valid ? r.service.label + ' 근속' : '–');

    setText($('sv-daily'), r.service.valid ? won(r.dailyApplied) : '–');
    setText($('sv-daily-note'), r.usedOrdinary
      ? '통상임금이 더 높아 통상임금 적용'
      : '평균임금 기준' + (r.dailyOrdinary ? ' (통상임금 ' + won(r.dailyOrdinary) + ')' : ''));

    setText($('sv-pay'), r.service.valid ? won(r.pay) : '–');
    setText($('sv-pay-note'), r.eligible ? '1일 ' + won(r.dailyApplied) + ' × 30일 × ' + n0(r.service.days) + '/365' : '대상 아님');

    setText($('sv-net'), r.pay > 0 ? won(r.tax.net) : '–');
    setText($('sv-net-note'), r.pay > 0
      ? '퇴직소득세 ' + won(r.tax.incomeTax) + ' + 지방소득세 ' + won(r.tax.localTax)
      : '–');

    setText($('sv-period'), r.period.days ? C.fmtDate(r.period.start) + ' ~ ' + C.fmtDate(r.period.end) + ' · ' + r.period.days + '일' : '–');
    setText($('sv-period-note'), '월 소정근로시간 ' + r.monthlyHours + '시간(주 ' + r.weeklyHours + '시간) · 1일 통상임금 ' + won(r.dailyOrdinary));

    var rows = [
      ['최근 3개월 임금총액', r.wage3m],
      ['상여금 가산 (1년분 × 3/12)', r.bonusAdd],
      ['연차수당 가산 (1년분 × 3/12)', r.leaveAdd],
      ['평균임금 산정 임금총액', r.wageTotal],
      ['1일 평균임금 (÷' + r.totalDays + '일)', r.dailyAverage],
      ['1일 통상임금', r.dailyOrdinary],
      ['적용 1일임금', r.dailyApplied],
      ['퇴직금 (30일 × ' + (r.service.valid ? n0(r.service.days) : 0) + '/365)', r.pay],
      ['근속연수공제 (' + r.taxYears + '년)', r.tax.serviceYearDeduction],
      ['환산급여', r.tax.convertedSalary],
      ['환산급여공제', r.tax.convertedDeduction],
      ['퇴직소득 과세표준', r.tax.taxBase],
      ['퇴직소득세', r.tax.incomeTax],
      ['지방소득세 (10%)', r.tax.localTax],
      ['세후 실수령액', r.tax.net]
    ];
    setHTML($('sv-breakdown'), rows.map(function (row) {
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td>' + won(row[1]) + '</td></tr>';
    }).join(''));

    var detail = [];
    if (r.service.valid) {
      detail.push('산정 기간 ' + C.fmtDate(r.period.start) + '~' + C.fmtDate(r.period.end) + ' ' + r.totalDays + '일 동안의 임금총액 ' + won(r.wageTotal) + '을 총일수로 나눠 1일 평균임금 ' + won(r.dailyAverage) + '을 구했습니다.');
      if (r.usedOrdinary) {
        detail.push('평균임금(' + won(r.dailyAverage) + ')이 통상임금(' + won(r.dailyOrdinary) + ')보다 낮아 근로기준법 제2조 제2항에 따라 통상임금을 평균임금으로 썼습니다. 차액은 1일 ' + won(r.gap) + '입니다.');
      } else {
        detail.push('통상임금(' + won(r.dailyOrdinary) + ')보다 평균임금이 높아 평균임금을 그대로 적용했습니다.');
      }
      if (r.eligible) {
        detail.push('퇴직금 = ' + won(r.dailyApplied) + ' × 30일 × ' + n0(r.service.days) + '일 ÷ 365 = ' + won(r.pay) + '입니다. 1개월분에 해당하는 금액은 ' + won(r.monthlyEquivalent) + '입니다.');
      }
    } else {
      detail.push('입사일과 퇴사일을 정확히 넣어 주세요.');
    }
    setText($('sv-detail'), detail.join(' '));

    var tips = [];
    if (r.pay > 0) {
      tips.push('퇴직금은 퇴직일부터 14일 안에 지급되어야 합니다(근로자퇴직급여 보장법 제9조).');
      tips.push('IRP·퇴직연금 계좌로 옮기면 퇴직소득세를 바로 떼지 않고 과세가 미뤄지고, 연금으로 나눠 받으면 세액이 줄어듭니다.');
      if (r.tax.effectiveRate > 0) {
        tips.push('이 조건의 퇴직소득세 실효세율은 ' + pct1(r.tax.effectiveRate) + '입니다. 근속연수가 길수록 같은 퇴직금이라도 세금이 줄어듭니다.');
      }
    } else {
      tips.push('1년 미만 재직이거나 1주 소정근로시간이 15시간 미만이면 법정 퇴직금은 발생하지 않습니다.');
    }
    setText($('sv-tip'), tips.join(' '));
  }

  /* ================================================ 2. 연차수당 계산 */

  function annualInputs() {
    return {
      startDate: $('al-start') ? $('al-start').value : '',
      endDate: $('al-end') ? $('al-end').value : '',
      monthlyOrdinaryWage: numFrom($('al-monthly-ordinary')),
      weeklyHours: numFrom($('al-weekly')) || 40,
      usedDays: numFrom($('al-used')),
      manualDays: optionalNumFrom($('al-manual')),
      fiveOrMore: checked($('al-five'))
    };
  }

  var lastAnnual = null;

  function renderAnnual() {
    var r = C.annualLeavePlan(annualInputs());
    lastAnnual = r;

    var verdict = $('al-verdict');
    var title = $('al-verdict-title');
    var sub = $('al-verdict-sub');

    if (!r.service.valid) {
      setClass(verdict, 'verdict is-bad');
      setText(title, '날짜를 확인해 주세요');
      setText(sub, '입사일과 기준일을 넣으면 연차 발생일수와 수당이 계산됩니다.');
    } else if (!r.eligible) {
      setClass(verdict, 'verdict is-bad');
      setText(title, '연차휴가 적용 대상이 아닙니다');
      setText(sub, r.reasons[0] || '상시 5인 이상·주 15시간 이상이어야 연차휴가가 발생합니다.');
    } else {
      setClass(verdict, 'verdict is-good');
      setText(title, '미사용 연차수당 ' + won(r.pay));
      setText(sub, '잔여 ' + r.remainingDays + '일 × 1일 통상임금 ' + won(r.dailyOrdinary) + ' · 누적 발생 ' + r.totalDays + '일');
    }

    setText($('al-total'), r.service.valid ? r.totalDays + '일' : '–');
    setText($('al-total-note'), r.service.valid
      ? (r.isAuto ? '자동 계산값' : '직접 입력값') + ' · 이번 근속연도 ' + r.currentYearDays + '일'
      : '–');

    setText($('al-remain'), r.service.valid ? r.remainingDays + '일' : '–');
    setText($('al-remain-note'), r.service.valid ? '사용·정산 ' + r.usedDays + '일 제외' : '–');

    setText($('al-daily'), r.service.valid ? won(r.dailyOrdinary) : '–');
    setText($('al-daily-note'), '월 통상임금 ÷ ' + r.monthlyHours + '시간 × ' + (r.weeklyHours / 5) + '시간');

    setText($('al-pay'), r.service.valid ? won(r.pay) : '–');
    setText($('al-pay-note'), r.service.valid ? r.remainingDays + '일 × ' + won(r.dailyOrdinary) : '–');

    setText($('al-work'), r.service.valid ? r.service.label + ' (' + n0(r.service.days) + '일)' : '–');
    setText($('al-work-note'), '입사 ' + (r.service.valid ? ($('al-start').value || '') : '') + (r.leftoverDays ? ' · ' + r.leftoverDays + '일 남음' : ''));

    setHTML($('al-grants'), r.grants.rows.map(function (row) {
      return '<tr><th scope="row">' + esc(row.label) + '</th><td>' + row.days + '일</td><td>' + esc(row.basis) + '</td></tr>';
    }).join(''));

    var detail = [];
    if (r.service.valid) {
      detail.push('입사일부터 기준일까지 ' + r.months + '개월' + (r.leftoverDays ? ' ' + r.leftoverDays + '일' : '') + '이 지나 누적 발생일수는 ' + r.totalDays + '일입니다.');
      if (r.grants.yearsCompleted >= 1) {
        detail.push('1년 미만 월차 11일과 1년차부터의 연차를 더했습니다. 3년 이상부터는 최초 1년을 초과하는 2년마다 1일이 붙어 최대 25일이 됩니다.');
      } else {
        detail.push('1년 미만이라 1개월 개근마다 1일(최대 11일)만 발생합니다. 입사 1년이 지난 다음 날에야 15일이 발생합니다.');
      }
      detail.push('1일 통상임금은 월 통상임금 ' + won(numFrom($('al-monthly-ordinary'))) + '을 월 소정근로시간 ' + r.monthlyHours + '시간으로 나눈 뒤 1일 소정근로시간을 곱해 ' + won(r.dailyOrdinary) + '입니다.');
    } else {
      detail.push('입사일과 기준일을 정확히 넣어 주세요.');
    }
    setText($('al-detail'), detail.join(' '));

    var tips = [];
    tips.push('연차는 발생일부터 1년 안에 쓰지 않으면 소멸합니다. 회사가 연차 사용을 촉진하면 미사용 수당을 받지 못할 수 있습니다(근로기준법 제61조).');
    tips.push('2021년 대법원 판결 이후에는 입사 후 366일째에도 근로관계가 유지되어야 15일이 발생합니다. 365일만 일하고 퇴직하면 최대 11일만 인정됩니다.');
    if (r.dailyOrdinary > 0 && r.dailyOrdinary < r.minDailyWage) {
      tips.push('1일 통상임금이 ' + r.wageYear + '년 최저임금 기준 1일분(' + won(r.minDailyWage) + ')보다 낮습니다. 통상임금 범위와 근로시간을 다시 확인해 보세요.');
    }
    if (r.isAuto) {
      tips.push('회계연도 기준으로 연차를 운영하는 회사라면 발생일수가 달라집니다. 계산한 값과 급여명세서가 다르면 발생일수를 직접 입력해 보세요.');
    }
    setText($('al-tip'), tips.join(' '));
  }

  /* ================================================ 3. 이직 전후 비교 */

  function compareInputs() {
    return {
      currentSalary: numFrom($('cp-current-salary')),
      currentBonus: numFrom($('cp-current-bonus')),
      newSalary: numFrom($('cp-new-salary')),
      newBonus: numFrom($('cp-new-bonus')),
      severancePayout: numFrom($('cp-severance')),
      leavePayout: numFrom($('cp-leave'))
    };
  }

  var lastCompare = null;

  function renderCompare() {
    var r = C.compareOffer(compareInputs());
    lastCompare = r;

    var verdict = $('cp-verdict');
    var title = $('cp-verdict-title');
    var sub = $('cp-verdict-sub');

    if (r.newSalary <= 0) {
      setClass(verdict, 'verdict is-same');
      setText(title, '이직 후 연봉을 넣어 주세요');
      setText(sub, '현 직장과 이직 후 조건을 나란히 놓고 1년 총보상을 비교합니다.');
    } else if (r.annualDiff > 0) {
      setClass(verdict, 'verdict is-good');
      setText(title, '1년 총보상 ' + signed(r.annualDiff) + ' 유리');
      setText(sub, '월 환산 ' + signed(r.monthlyDiff) + ' · 퇴직금 적립분까지 포함한 비교입니다.');
    } else if (r.annualDiff < 0) {
      setClass(verdict, 'verdict is-bad');
      setText(title, '1년 총보상 ' + signed(r.annualDiff) + ' 불리');
      setText(sub, '이직 일시금 ' + won(r.payout) + (r.paybackMonths ? ' · 차이는 약 ' + r.paybackMonths + '개월이면 상쇄됩니다.' : ''));
    } else {
      setClass(verdict, 'verdict is-same');
      setText(title, '1년 총보상이 같습니다');
      setText(sub, '퇴직금 적립분과 상여까지 넣은 금액이 같습니다.');
    }

    setText($('cp-cur-total'), won(r.currentTotal));
    setText($('cp-cur-total-note'), '연봉·상여 ' + won(r.currentPackage) + ' + 퇴직금 적립 ' + won(r.currentAccrual));
    setText($('cp-new-total'), won(r.newTotal));
    setText($('cp-new-total-note'), '연봉·상여 ' + won(r.newPackage) + ' + 퇴직금 적립 ' + won(r.newAccrual));
    setText($('cp-diff'), signed(r.annualDiff));
    setText($('cp-diff-note'), '월 환산 ' + signed(r.monthlyDiff));

    setText($('cp-breakeven'), won(r.breakEvenSalary));
    setText($('cp-breakeven-note'), r.raiseNeeded > 0
      ? '현재 연봉보다 ' + pct1(r.raiseNeeded) + ' 더 받아야 총보상이 같아집니다'
      : '이미 총보상 기준으로 손해가 없는 연봉입니다');

    setText($('cp-payback'), r.paybackMonths ? '약 ' + r.paybackMonths + '개월' : (r.annualDiff >= 0 ? '해당 없음' : '–'));
    setText($('cp-payback-note'), r.payout > 0 ? '이직 일시금 ' + won(r.payout) + ' 기준' : '일시금을 넣으면 계산됩니다');

    var rows = [
      ['연봉', r.currentSalary, r.newSalary],
      ['상여 (연간)', r.currentPackage - r.currentSalary, r.newPackage - r.newSalary],
      ['퇴직금 적립 (연 1/12)', r.currentAccrual, r.newAccrual],
      ['1년 총보상', r.currentTotal, r.newTotal],
      ['월 환산', r.currentMonthly, r.newMonthly],
      ['일급 환산 (8시간)', r.currentDaily, r.newDaily],
      ['시급 환산 (209시간)', r.currentHourly, r.newHourly]
    ];
    setHTML($('cp-table'), rows.map(function (row) {
      var d = row[2] - row[1];
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td>' + won(row[1]) + '</td><td>' + won(row[2]) +
        '</td><td class="' + (d > 0 ? 'up' : (d < 0 ? 'down' : '')) + '">' + (d ? signed(d) : '0원') + '</td></tr>';
    }).join(''));

    var detail = [];
    detail.push('퇴직금은 1년 근무에 30일분, 곧 연 임금총액의 1/12이 쌓이는 셈이라 두 회사의 1년 총보상에 똑같이 1/12을 더해 비교했습니다.');
    if (r.annualDiff < 0) {
      detail.push('연봉이 ' + won(r.breakEvenSalary) + ' 이상이면 총보상이 현재와 같아집니다. 지금 제안은 ' + won(Math.max(0, r.breakEvenSalary - r.newSalary)) + ' 부족합니다.');
      if (r.paybackMonths) {
        detail.push('다만 이직할 때 받는 퇴직금·연차수당 ' + won(r.payout) + '이 있으므로, 이 돈이 연간 차이를 메우는 데는 약 ' + r.paybackMonths + '개월이 걸립니다.');
      }
    } else if (r.annualDiff > 0) {
      detail.push('1년 총보상이 현재와 같아지는 이직 후 연봉은 ' + won(r.breakEvenSalary) + '입니다. 지금 제안(' + won(r.newSalary) + ')은 그보다 ' + won(Math.max(0, r.newSalary - r.breakEvenSalary)) + ' 높습니다.');
    } else {
      detail.push('두 회사의 1년 총보상이 같습니다.');
    }
    detail.push('연봉 인상률이 아니라 총보상으로 비교한 값입니다. 4대보험·소득세는 빼지 않았으니 실수령액은 연봉 계산기에서 따로 확인하세요.');
    setText($('cp-detail'), detail.join(' '));

    var tips = [];
    tips.push('이직하면 근속연수가 새로 시작되므로 퇴직금은 다시 쌓입니다. 오래 다닌 회사일수록 퇴직소득세가 낮아지는 효과도 사라집니다.');
    tips.push('연봉 협상에서는 상여·수당·퇴직금 적립 방식(DB·DC)까지 함께 확인해야 총보상이 맞습니다.');
    if (r.newSalary > 0 && r.newSalary < r.breakEvenSalary) {
      tips.push('이직 후 연봉을 ' + won(r.breakEvenSalary) + '까지 올리면 1년 총보상이 현재와 같아집니다.');
    }
    setText($('cp-tip'), tips.join(' '));
  }

  /* ------------------------------------------------------------ 이벤트 */

  function bind(ids, fn) {
    ids.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('input', fn);
      el.addEventListener('change', fn);
    });
  }

  bind(['sv-start', 'sv-end', 'sv-wage3m', 'sv-bonus', 'sv-leave-pay', 'sv-monthly-ordinary', 'sv-weekly'], renderSeverance);
  bind(['al-start', 'al-end', 'al-monthly-ordinary', 'al-weekly', 'al-used', 'al-manual', 'al-five'], renderAnnual);
  bind(['cp-current-salary', 'cp-current-bonus', 'cp-new-salary', 'cp-new-bonus', 'cp-severance', 'cp-leave'], renderCompare);

  var DEFAULTS = {
    'sv-start': '2018-07-01', 'sv-end': '2026-12-31',
    'sv-wage3m': '9,000,000', 'sv-bonus': '6,000,000', 'sv-leave-pay': '1,200,000',
    'sv-monthly-ordinary': '3,000,000', 'sv-weekly': '40',
    'al-start': '2021-03-02', 'al-end': '2026-12-31',
    'al-monthly-ordinary': '3,500,000', 'al-weekly': '40', 'al-used': '76', 'al-manual': '',
    'cp-current-salary': '42,000,000', 'cp-current-bonus': '4,000,000',
    'cp-new-salary': '48,000,000', 'cp-new-bonus': '4,000,000',
    'cp-severance': '24,000,000', 'cp-leave': '1,200,000'
  };

  function resetAll() {
    Object.keys(DEFAULTS).forEach(function (id) {
      var el = $(id);
      if (el) el.value = DEFAULTS[id];
    });
    var five = $('al-five');
    if (five) five.checked = true;
    renderAll();
  }

  function copySummary() {
    var lines = ['[퇴직금·연차수당 계산기]'];
    if (lastSeverance && lastSeverance.service.valid) {
      lines.push('퇴직금: ' + won(lastSeverance.pay) + ' (세후 ' + won(lastSeverance.tax.net) + ')');
      lines.push('근속 ' + lastSeverance.service.label + ' · 1일 평균임금 ' + won(lastSeverance.dailyAverage) + ' · 1일 통상임금 ' + won(lastSeverance.dailyOrdinary));
    }
    if (lastAnnual && lastAnnual.service.valid) {
      lines.push('미사용 연차: ' + lastAnnual.remainingDays + '일 · 수당 ' + won(lastAnnual.pay));
    }
    if (lastCompare && lastCompare.newSalary > 0) {
      lines.push('이직 비교: 1년 총보상 차이 ' + signed(lastCompare.annualDiff) + ' · 손익분기 연봉 ' + won(lastCompare.breakEvenSalary));
    }
    var text = lines.join('\n');
    var done = function () {
      var btn = $('sv-copy');
      if (!btn) return;
      var old = btn.textContent;
      btn.textContent = '복사했습니다';
      setTimeout(function () { btn.textContent = old; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { window.prompt('복사해서 쓰세요', text); });
    } else {
      window.prompt('복사해서 쓰세요', text);
    }
  }

  var copyBtn = $('sv-copy');
  if (copyBtn) copyBtn.addEventListener('click', copySummary);
  var resetBtn = $('sv-reset');
  if (resetBtn) resetBtn.addEventListener('click', resetAll);

  function renderAll() {
    renderSeverance();
    renderAnnual();
    renderCompare();
  }

  renderAll();
  syncTabFromHash();
})();
