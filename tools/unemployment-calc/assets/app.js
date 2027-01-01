/*!
 * 실업급여 · 구직급여 모의계산 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.Unemployment;
  if (!C) { return; }

  function $(id) { return document.getElementById(id); }

  function numFrom(el) {
    if (!el) return 0;
    return Number(String(el.value).replace(/[^\d.\-]/g, '')) || 0;
  }

  function n0(v) { return Math.round(v).toLocaleString('ko-KR'); }
  function won(v) { return n0(v) + '원'; }

  function pct(v) {
    var r = Math.round(v * 1000) / 10;
    return (r % 1 === 0 ? String(r) : r.toFixed(1)) + '%';
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function setText(id, text) { var el = $(id); if (el) el.textContent = text; }
  function setHTML(id, html) { var el = $(id); if (el) el.innerHTML = html; }
  function val(id) { var el = $(id); return el ? el.value : ''; }
  function numInput(id) { return numFrom($(id)); }
  function checked(id) { var el = $(id); return !!(el && el.checked); }

  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }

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

  var TAB_IDS = ['elig', 'benefit', 'early'];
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

  /* -------------------------------------------------- 1) 수급자격 진단 */

  var VERDICT = {
    eligible: { text: '수급 가능', kind: 'good' },
    review: { text: '심사 필요', kind: 'wolse' },
    ineligible: { text: '수급 어려움', kind: 'bad' }
  };

  function eligInput() {
    return {
      insuredDays: numInput('el-days'),
      hoursPerDay: numInput('el-hours'),
      reason: val('el-reason'),
      commuteHours: val('el-commute'),
      ultraShort: checked('el-ultra-short'),
      ultraDays: numInput('el-ultra-days'),
      willing: checked('el-willing'),
      jobSearch: checked('el-jobsearch'),
      over65Hire: checked('el-over65')
    };
  }

  var COMMUTE_REASONS = { relocate: true, move: true };

  function syncEligibilityFields() {
    var commuteWrap = $('el-commute-wrap');
    if (commuteWrap) commuteWrap.hidden = !COMMUTE_REASONS[val('el-reason')];
    var ultraWrap = $('el-ultra-days-wrap');
    if (ultraWrap) ultraWrap.hidden = !checked('el-ultra-short');
  }

  function renderEligibility() {
    var r = C.eligibility(eligInput());
    var v = VERDICT[r.verdict] || VERDICT.ineligible;
    setTag('el-verdict', v.text, v.kind);

    var detail;
    if (r.verdict === 'eligible') {
      detail = '세 요건을 모두 채웠습니다. 이직일 다음 날부터 12개월 안에 신청하고, ' + r.waitingDays + '일 대기 후 첫 실업인정을 받습니다.';
    } else if (r.commuteFail) {
      detail = '통근이 통상 교통수단 기준 왕복 ' + r.commuteMinHours + '시간에 못 미칩니다. 사업장 이전·전근이라도 왕복 ' + r.commuteMinHours + '시간 이상이어야 정당한 사유로 인정됩니다.';
    } else if (r.commuteUnknown) {
      detail = '통근 곤란은 통상 교통수단 기준 왕복 ' + r.commuteMinHours + '시간 이상일 때 인정됩니다. 왕복 소요시간을 넣어 주세요.';
    } else if (r.verdict === 'review') {
      detail = '이직 사유가 원칙적으로 자발적 퇴사입니다. 소명 자료를 갖추면 정당한 사유로 인정될 수 있어 고용센터 확인이 필요합니다.';
    } else if (!(r.insuredDays >= r.minInsuredDays)) {
      detail = '피보험단위기간이 ' + r.missedDays + '일 부족합니다. 이전 직장의 피보험기간을 합산할 수 있으니 이직확인서를 확인하세요.';
    } else {
      detail = '이직 사유나 근로 의사·능력 요건에서 지급 대상이 아닙니다.';
    }
    setText('el-verdict-detail', detail);

    var note;
    if (r.basePeriodMonths === 24) {
      note = '기준기간은 이직일 이전 24개월입니다 — 초단시간(주 15시간 미만·주 2일 이하)으로 일한 기간이 ' + r.ultraDays + '일이라 요건을 채웠습니다. 이 24개월 안에서 피보험단위기간 180일을 따집니다.';
    } else if (r.ultraShort) {
      note = '초단시간 근로자라도 그 조건으로 일한 피보험단위기간이 ' + r.ultraMinDays + '일 이상이어야 기준기간이 24개월이 됩니다. 지금은 ' + r.ultraDays + '일이라 18개월을 적용합니다.';
    } else {
      note = '기준기간은 최종 이직일 이전 18개월입니다. 일용·단시간이라는 이유만으로 24개월이 되지 않고, 이직 당시 초단시간 요건을 채운 경우에만 24개월입니다.';
    }
    setText('el-note', note);

    setHTML('el-checks', r.checks.map(function (c) {
      var label, kind;
      if (c.ok) { label = '충족'; kind = 'good'; }
      else if (c.review) { label = '심사'; kind = 'wolse'; }
      else { label = '미달'; kind = 'bad'; }
      return '<tr><th scope="row">' + esc(c.label) + '<span class="check-src">' + esc(c.source) + '</span></th>' +
        '<td><span class="tag tag-' + kind + '">' + label + '</span></td>' +
        '<td class="check-detail">' + esc(c.detail) + '</td></tr>';
    }).join(''));

    syncEligibilityFields();
  }

  ['el-days', 'el-hours', 'el-reason', 'el-commute', 'el-ultra-short', 'el-ultra-days', 'el-willing', 'el-jobsearch', 'el-over65'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', renderEligibility);
    el.addEventListener('change', renderEligibility);
  });

  /* ------------------------------------------------ 2) 구직급여 계산 */

  var APPLIED = {
    rate: { text: '평균임금의 60%', kind: 'gross' },
    floor: { text: '하한액 적용', kind: 'wolse' },
    cap: { text: '상한액 적용', kind: 'jeonse' }
  };

  var APPLIED_ROW = {
    rate: '평균임금 60% 적용',
    floor: '최저임금 80% 하한액 적용',
    cap: '기초일액 상한 적용'
  };

  function benefitInput() {
    return {
      year: val('bn-year'),
      wage3m: numInput('bn-wage3m'),
      periodDays: numInput('bn-period'),
      bonusYear: numInput('bn-bonus'),
      leaveYear: numInput('bn-leave'),
      age: numInput('bn-age'),
      years: numInput('bn-years'),
      months: numInput('bn-months'),
      disabled: checked('bn-disabled'),
      hoursPerDay: numInput('bn-hours')
    };
  }

  function renderBenefit() {
    var input = benefitInput();
    var r = C.dailyBenefit(input);

    setText('bn-base', won(r.baseApplied));
    setText('bn-sixty', won(r.sixtyRaw));
    setText('bn-daily', won(r.daily));
    setText('bn-entitlement', r.entitlementDays + '일');
    setText('bn-total', won(r.total));
    setText('bn-monthly', won(r.monthly30));
    var a = APPLIED[r.applied] || APPLIED.rate;
    setTag('bn-applied', a.text, a.kind);

    var note;
    if (r.applied === 'cap') {
      note = '기초일액 ' + won(r.baseRaw) + '이 상한 ' + won(r.baseCap) + '을 넘어 1일 ' + won(r.dailyCap) + '으로 계산했습니다.';
    } else if (r.applied === 'floor') {
      note = '60% 금액 ' + won(r.sixtyRaw) + '이 하한액 ' + won(r.floorDaily) + '보다 낮아 하한액을 적용했습니다.';
    } else {
      note = '평균임금의 60%(' + won(r.sixtyRaw) + ')를 그대로 적용했습니다. 상한 ' + won(r.dailyCap) + '·하한 ' + won(r.floorDaily) + ' 사이입니다.';
    }
    if (String(r.year) === '2027') {
      note += ' 이직일 기준으로 최저시급 × 8 × 1.374의 60%를 상한으로 적용합니다. 원 미만은 버린 추정액입니다.';
    }
    setText('bn-note', note);

    setHTML('bn-breakdown', [
      ['이직 전 3개월 임금총액', won(r.wageTotal)],
      ['산정기간 총일수', r.periodDays + '일'],
      ['기초일액(1일 평균임금)', won(r.baseRaw)],
      ['기초일액 상한', won(r.baseCap)],
      ['평균임금의 60%', won(r.sixtyRaw)],
      ['1일 하한액(' + r.hoursPerDay + '시간)', won(r.floorDaily)],
      ['1일 상한액', won(r.dailyCap)],
      ['적용 구직급여일액', '<b>' + won(r.daily) + '</b> (' + APPLIED_ROW[r.applied] + ')'],
      ['소정급여일수', r.entitlementDays + '일'],
      ['총 예상 수급액', '<b>' + won(r.total) + '</b>'],
      ['실업인정 4주(28일)분', won(r.fourWeeks)],
      ['월 환산(30일)', won(r.monthly30)]
    ].map(function (row) {
      return '<tr><th scope="row">' + row[0] + '</th><td>' + row[1] + '</td></tr>';
    }).join(''));

    var t = C.entitlementTable(r.age, r.insuredMonths, r.disabled);
    setHTML('bn-days-table', t.under50.map(function (u, i) {
      var o = t.over50[i];
      var underCls = (!t.aged && t.currentBracket === ['lt1', 'lt3', 'lt5', 'lt10', 'gte10'][i]) ? ' class="is-current"' : '';
      var overCls = (t.aged && t.currentBracket === ['lt1', 'lt3', 'lt5', 'lt10', 'gte10'][i]) ? ' class="is-current"' : '';
      return '<tr><th scope="row">' + u.label + '</th>' +
        '<td data-label="50세 미만"' + underCls + '>' + u.days + '일</td>' +
        '<td data-label="50세 이상·장애인"' + overCls + '>' + o.days + '일</td></tr>';
    }).join(''));

    setHTML('bn-floor-table', C.floorTable(r.year).map(function (row) {
      var cls = row.hours === Math.min(8, Math.max(1, Math.round(r.hoursPerDay))) ? ' class="is-current"' : '';
      return '<tr' + cls + '><th scope="row">' + row.hours + '시간</th>' +
        '<td data-label="1일 하한액">' + won(row.daily) + '</td>' +
        '<td data-label="총 예상액(' + r.entitlementDays + '일)">' + won(row.daily * r.entitlementDays) + '</td></tr>';
    }).join(''));

    setHTML('bn-wage-table', C.wageExamples(input).map(function (row) {
      var mark = row.applied === 'floor' ? '하한' : row.applied === 'cap' ? '상한' : '60%';
      return '<tr><th scope="row">월급여 ' + n0(row.monthlyWage) + '원</th>' +
        '<td data-label="1일 평균임금">' + won(row.baseRaw) + '</td>' +
        '<td data-label="60%">' + won(row.sixtyRaw) + '</td>' +
        '<td data-label="1일 구직급여"><b>' + won(row.daily) + '</b></td>' +
        '<td data-label="적용">' + mark + '</td>' +
        '<td data-label="월 환산">' + won(row.monthly30) + '</td></tr>';
    }).join(''));

    return r;
  }

  ['bn-year', 'bn-wage3m', 'bn-period', 'bn-bonus', 'bn-leave', 'bn-age', 'bn-years', 'bn-months', 'bn-disabled', 'bn-hours']
    .forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('input', renderBenefit);
      el.addEventListener('change', renderBenefit);
    });

  /* --------------------------------------------- 3) 조기재취업수당 */

  function earlyInput() {
    return {
      daily: numInput('er-daily'),
      entitlementDays: numInput('er-entitlement'),
      paidDays: numInput('er-paid'),
      reemployMonths: numInput('er-months'),
      over65: checked('er-over65'),
      reported14: checked('er-reported14')
    };
  }

  function renderEarly() {
    var r = C.earlyReemployment(earlyInput());

    if (r.eligible) {
      setTag('er-verdict', '받을 수 있음', 'good');
      setText('er-detail', '미지급 ' + r.remaining + '일의 절반인 ' + Math.floor(r.remaining / 2) + '일분을 한 번에 받습니다. 재취업한 날부터 ' +
        (r.over65 ? '바로' : '12개월이 지난 뒤') + ' 청구서를 내고, 실제로 그 기간을 채워야 지급됩니다.');
    } else if (!r.okRemain) {
      setTag('er-verdict', '받을 수 없음', 'bad');
      setText('er-detail', '소정급여일수의 절반(' + r.needRemaining + '일) 이상을 남기고 재취업해야 합니다. 지금은 ' + r.remaining + '일이 남아 있습니다.');
    } else if (!r.okReport) {
      setTag('er-verdict', '받을 수 없음', 'bad');
      setText('er-detail', '실업 신고일부터 14일이 지난 뒤에 재취업해야 합니다. 신고 직후 입사하면 조기재취업수당 대상이 아닙니다.');
    } else {
      setTag('er-verdict', '받을 수 없음', 'bad');
      setText('er-detail', '계속 고용 기간이 ' + r.requiredMonths + '개월에 못 미칩니다. 일반은 12개월, 이직일 당시 65세 이상은 6개월입니다.');
    }

    setText('er-amount', r.eligible ? won(r.amount) : '–');
    setText('er-remaining', r.remaining + '일');
    setText('er-ratio', pct(r.ratio));
    setText('er-required', r.needRemaining + '일');

    setHTML('er-table', r.scenarios.map(function (s) {
      return '<tr><th scope="row">' + s.paidDays + '일 받음</th>' +
        '<td data-label="남은 일수">' + s.remaining + '일</td>' +
        '<td data-label="남은 비율">' + pct(s.ratio) + '</td>' +
        '<td data-label="수당">' + won(s.amount) + '</td>' +
        '<td data-label="대상">' + (s.eligible ? '<span class="tag tag-good">가능</span>' : '<span class="tag tag-bad">불가</span>') + '</td></tr>';
    }).join(''));
  }

  ['er-daily', 'er-entitlement', 'er-paid', 'er-months', 'er-over65', 'er-reported14'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', renderEarly);
    el.addEventListener('change', renderEarly);
  });

  var importBtn = $('er-import');
  if (importBtn) {
    importBtn.addEventListener('click', function () {
      var r = C.dailyBenefit(benefitInput());
      var dailyEl = $('er-daily');
      var entEl = $('er-entitlement');
      if (dailyEl) dailyEl.value = Number(r.daily).toLocaleString('ko-KR');
      if (entEl) entEl.value = String(r.entitlementDays);
      renderEarly();
      setText('er-import-note', '② 탭 계산값을 가져왔습니다: 1일 ' + won(r.daily) + ' × ' + r.entitlementDays + '일');
    });
  }

  /* ------------------------------------------------------------ 초기 렌더 */

  renderEligibility();
  renderBenefit();
  renderEarly();
  syncTabFromHash();
})();
