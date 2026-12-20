/*!
 * 육아휴직 급여 · 6+6 부모함께육아휴직 · 출산휴가 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.ParentalLeaveCalc;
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

  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }

  /* ------------------------------------------------------------ 입력 읽기 */

  function profile() {
    return { wage: val('pf-wage'), company: val('pf-company') || 'small' };
  }

  function updateHint() {
    setText('pf-hint',
      '월 통상임금은 육아휴직·출산전후휴가를 시작한 날을 기준으로 산정한 세전 통상임금(기본급 + 고정수당)입니다. ' +
      '입력값은 브라우저 안에서만 쓰이고 서버로 보내지 않습니다.');
  }

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['leave', 'together', 'birth'];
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

  /* ----------------------------------------------- 1. 육아휴직 급여 */

  function copyLeaveText(r) {
    var lines = [];
    lines.push('[육아휴직 급여 계산 — ' + r.typeName + ' · ' + r.months + '개월]');
    lines.push('· 월 통상임금: ' + won(r.wage) + ' (사후지급금 폐지 — 휴직 중 전액 지급)');
    lines.push('· 합계: ' + won(r.total) + (r.deduction > 0 ? ' (회사 금품 감액 ' + won(r.deduction) + ' 반영)' : ''));
    lines.push('· 1~3개월 ' + won(r.band13) + ' / 4~6개월 ' + won(r.band46) + ' / 7개월~ ' + won(r.band7));
    lines.push('  · 1개월 ' + won(r.rows[0].pay) + ', 4개월째 ' + (r.rows[3] ? won(r.rows[3].pay) : '–') +
      ', 7개월째 ' + (r.rows[6] ? won(r.rows[6].pay) : '–'));
    if (r.clamped) lines.push('· 1년 6개월 연장 사유가 없어 기본 12개월까지만 계산했습니다.');
    lines.push('· 근거: 고용보험법 시행령 제95조·제95조의3③·제98조 (2026.9.18. 시행). 참고용입니다.');
    return lines.join('\n');
  }

  function renderLeave() {
    var p = profile();
    var r = C.parentalLeave({
      wage: p.wage,
      months: val('lv-months'),
      type: val('lv-type') || 'general',
      extend: val('lv-extend') || 'none',
      companyPay: val('lv-company')
    });

    if (!r.valid) {
      setTag('lv-verdict', '입력 확인', 'bad');
      setText('lv-detail', r.error);
      setText('lv-next', '값을 확인하면 급여가 표시됩니다.');
      setText('lv-note', '');
      setText('lv-sum13', '–'); setText('lv-sum46', '–'); setText('lv-sum7', '–');
      setHTML('lv-table', '');
      var box = $('lv-copy-text'); if (box) box.value = '';
      return r;
    }

    setTag('lv-verdict', '총 ' + won(r.total), 'good');
    setText('lv-detail',
      '월 통상임금 ' + won(r.wage) + ' · ' + r.months + '개월 · ' + r.typeName +
      ' · 사후지급금 없이 매월 전액 지급');

    var picks = [];
    [1, 4, 7].forEach(function (m) {
      if (r.rows[m - 1]) picks.push(m + '개월째 ' + won(r.rows[m - 1].pay));
    });
    setText('lv-next', picks.join(' · '));

    var note;
    if (r.clamped) {
      note = '1년 6개월(18개월) 연장은 부모가 각각 3개월 이상 육아휴직을 사용했거나 한부모·중증 장애아동의 부모인 경우에만 가능해 ' +
        r.months + '개월까지 계산했습니다 (신청 ' + r.requestedMonths + '개월).';
    } else if (r.deduction > 0) {
      note = '회사에서 매월 ' + won(r.companyPay) + '을 받으면 급여와 합산해 월 통상임금(' + won(r.wage) +
        ')을 넘는 ' + won(r.deduction) + '이 감액됩니다 (감액 전 ' + won(r.totalBeforeDeduction) + ').';
    } else if (r.months > 12) {
      note = '1년 6개월 연장(13~18개월)은 부모가 각각 3개월 이상 사용·한부모·중증 장애아동 부모 요건을 충족해야 합니다. 13개월 이후도 통상임금의 80%(상한 160만원)입니다.';
    } else {
      note = '사후지급금 폐지(2025.1.1.) — 복직 후 6개월 근무 조건 없이 휴직 중 전액 지급됩니다. 어느 구간이든 월 하한은 70만원입니다.';
    }
    setText('lv-note', note);

    setText('lv-sum13', won(r.band13) + (r.months < 3 ? ' (' + r.months + '개월분)' : ''));
    setText('lv-sum46', won(r.band46) + (r.months < 6 ? ' (' + Math.max(0, r.months - 3) + '개월분)' : ''));
    setText('lv-sum7', won(r.band7) + (r.months <= 6 ? ' (해당 없음)' : ' (' + (r.months - 6) + '개월분)'));

    var html = r.rows.map(function (row) {
      return '<tr>' +
        '<th scope="row">' + row.month + '개월</th>' +
        '<td data-label="구간">' + esc(row.label) + '</td>' +
        '<td data-label="상한">' + won(row.cap) + '</td>' +
        '<td data-label="지급액">' + won(row.pay) +
        (row.deduction > 0 ? ' <span class="row-note">−' + fmt(row.deduction) + '</span>' : '') + '</td></tr>';
    }).join('');
    html += '<tr class="is-total"><th scope="row">합계</th><td data-label="구간">' + r.months +
      '개월</td><td data-label="상한">–</td><td data-label="지급액">' + won(r.total) + '</td></tr>';
    setHTML('lv-table', html);

    var box2 = $('lv-copy-text'); if (box2) box2.value = copyLeaveText(r);
    return r;
  }

  /* --------------------------------------- 2. 6+6 부모함께육아휴직제 */

  function copyTogetherText(r) {
    var lines = [];
    lines.push('[6+6 부모함께육아휴직제 — ' + (r.eligible ? '특례 적용' : '특례 미적용') + ']');
    lines.push('· 자녀 출생일 ' + r.birth + ' · 생후 18개월 마지막 개시일 ' + r.lastStart);
    lines.push('· 엄마: ' + r.momStart + ' 개시, ' + r.momMonths + '개월, 통상임금 ' + won(r.momWage) + ' → ' + won(r.momTotal));
    lines.push('· 아빠: ' + r.dadStart + ' 개시, ' + r.dadMonths + '개월, 통상임금 ' + won(r.dadWage) + ' → ' + won(r.dadTotal));
    lines.push('· 가족 합계: ' + won(r.familyTotal) + (r.specialGain > 0 ? ' (일반 육아휴직만 받을 때보다 +' + won(r.specialGain) + ')' : ''));
    if (r.eligible) {
      lines.push('· 공통 사용 ' + r.commonMonths + '개월 → 특례 ' + r.specialMonths + '개월 적용 (상한 250/250/300/350/400/450만원)');
      lines.push('· 두 번째 육아휴직자가 급여를 신청할 때 첫 번째 육아휴직자의 차액분도 함께 신청해야 합니다.');
    } else {
      lines.push('· 미적용 사유: ' + r.reasons.join(' '));
    }
    lines.push('· 근거: 고용보험법 시행령 제95조의3① (2026.9.18. 시행). 참고용입니다.');
    return lines.join('\n');
  }

  function renderTogether() {
    var r = C.togetherLeave({
      birth: val('tm-birth'),
      momStart: val('tm-m-start'),
      momMonths: val('tm-m-months'),
      momWage: val('tm-m-wage'),
      dadStart: val('tm-d-start'),
      dadMonths: val('tm-d-months'),
      dadWage: val('tm-d-wage'),
      insured: val('tm-insured') || 'both'
    });

    if (!r.valid) {
      setTag('tm-verdict', '입력 확인', 'bad');
      setText('tm-detail', r.error);
      setText('tm-next', '날짜와 기간을 확인하면 계산됩니다.');
      setText('tm-last-start', '');
      setText('tm-warn', '');
      setText('tm-mom-total', '–'); setText('tm-dad-total', '–'); setText('tm-family-total', '–');
      setText('tm-gain', '');
      setHTML('tm-table', '');
      var box = $('tm-copy-text'); if (box) box.value = '';
      return r;
    }

    setTag('tm-verdict', r.eligible ? '6+6 특례 적용' : '특례 미적용', r.eligible ? 'good' : 'bad');
    setText('tm-detail', r.eligible
      ? '공통 사용 ' + r.commonMonths + '개월 → 특례 ' + r.specialMonths + '개월 적용 · 엄마 ' + r.momMonths + '개월 · 아빠 ' + r.dadMonths + '개월'
      : '일반 육아휴직 급여(1~3개월 250만·4~6개월 200만·7개월~ 160만 상한)로 계산했습니다.');
    setText('tm-next',
      '가족 합계 ' + won(r.familyTotal) + ' (엄마 ' + won(r.momTotal) + ' + 아빠 ' + won(r.dadTotal) + ')' +
      (r.specialGain > 0 ? ' · 일반 대비 +' + won(r.specialGain) : ''));
    setText('tm-last-start', '생후 18개월 마지막 개시일 ' + r.lastStart + ' — 두 부모 모두 이날까지 육아휴직을 시작해야 특례가 적용됩니다.');

    if (r.eligible) {
      if (r.pregnantMom || r.pregnantDad) {
        setText('tm-warn', '임신 중인 배우자를 돌보기 위한 육아휴직(또는 임신 중 모성보호 육아휴직)도 2026.9.18. 개정으로 태아를 자녀로 보아 특례 대상입니다.');
      } else if (r.specialMonths < r.commonMonths) {
        setText('tm-warn', '공통 사용 기간이 6개월을 넘어도 특례 상한은 첫 6개월까지만 적용되고, 7개월째부터는 통상임금의 80%(상한 160만원)입니다.');
      } else {
        setText('tm-warn', '');
      }
    } else {
      setText('tm-warn', r.reasons.join(' '));
    }

    setText('tm-mom-total', won(r.momTotal));
    setText('tm-dad-total', won(r.dadTotal));
    setText('tm-family-total', won(r.familyTotal));
    setText('tm-gain', r.specialGain > 0
      ? '일반 육아휴직만 받을 때보다 +' + won(r.specialGain)
      : (r.eligible ? '특례 추가 혜택 없음' : '특례 미적용'));

    var html = r.combined.map(function (row) {
      var mark = row.special ? ' <span class="row-note">특례</span>' : '';
      return '<tr' + (row.special ? ' class="is-next"' : '') + '>' +
        '<th scope="row">' + row.month + '개월' + mark + '</th>' +
        '<td data-label="엄마">' + (row.momPay === null ? '–' : won(row.momPay)) + '</td>' +
        '<td data-label="아빠">' + (row.dadPay === null ? '–' : won(row.dadPay)) + '</td>' +
        '<td data-label="합계">' + won(row.sum) + '</td></tr>';
    }).join('');
    html += '<tr class="is-total"><th scope="row">합계</th><td data-label="엄마">' + won(r.momTotal) +
      '</td><td data-label="아빠">' + won(r.dadTotal) + '</td><td data-label="합계">' + won(r.familyTotal) + '</td></tr>';
    setHTML('tm-table', html);

    var box2 = $('tm-copy-text'); if (box2) box2.value = copyTogetherText(r);
    return r;
  }

  /* ------------------------------------ 3. 출산휴가 · 단축근로 (3개 블록) */

  function renderBirthBlock(p) {
    var r = C.birthLeave({ wage: p.wage, birthType: val('bl-type') || 'single', company: p.company });
    if (!r.valid) {
      setTag('bl-verdict', '입력 확인', 'bad');
      setText('bl-detail', r.error);
      setText('bl-next', ''); setText('bl-note', '');
      setText('bl-gov', '–'); setText('bl-employer', '–'); setText('bl-days', '–');
      setText('bl-gov-sub', ''); setText('bl-employer-sub', ''); setText('bl-days-sub', '');
      setHTML('bl-table', '');
      return r;
    }

    setTag('bl-verdict', '총 ' + won(r.total), 'good');
    setText('bl-detail', r.birthTypeName + ' ' + r.days + '일 · ' + r.companyName + ' · 월 통상임금 ' + won(r.wage));
    setText('bl-next', '고용보험 ' + won(r.govPay) + ' (' + r.govDays + '일) + 사업주 부담 ' + won(r.employerPay));

    var note;
    if (r.lowerBoundApplied) {
      note = '통상임금이 2026년 최저임금 월 환산액(2,156,880원)보다 낮아 최저임금 하한으로 계산했습니다.';
    } else if (r.company === 'large') {
      note = '대규모 기업은 최초 ' + r.paidDays + '일을 사업주가 통상임금 전액 지급하고, 마지막 ' + r.govDays + '일만 고용보험이 지원합니다(월 상한 220만원).';
    } else {
      note = '우선지원대상기업은 휴가 전체 기간을 고용보험이 지원(월 상한 220만원)하고, 최초 ' + r.paidDays + '일의 통상임금 차액은 사업주가 부담합니다.';
    }
    setText('bl-note', note);

    setText('bl-gov', won(r.govPay));
    setText('bl-gov-sub', r.govDays + '일 지급 · 상한 월 220만원');
    setText('bl-employer', won(r.employerPay));
    setText('bl-employer-sub', r.company === 'small' ? '최초 ' + r.paidDays + '일 차액' : '최초 ' + r.paidDays + '일 유급');
    setText('bl-days', r.days + '일');
    setText('bl-days-sub', '유급의무 ' + r.paidDays + '일 · 출산 후 ' + r.afterBirthDays + '일 이상');

    var html = '';
    html += '<tr><th scope="row">법정 휴가 기간</th><td data-label="일수">' + r.days + '일</td><td data-label="금액">–</td></tr>';
    html += '<tr><th scope="row">' + (r.company === 'small' ? '사업주 부담 차액 (최초 ' + r.paidDays + '일)' : '사업주 유급 (최초 ' + r.paidDays + '일)') +
      '</th><td data-label="일수">' + r.paidDays + '일</td><td data-label="금액">' + won(r.employerPay) + '</td></tr>';
    html += '<tr><th scope="row">고용보험 지급 (' + (r.company === 'small' ? '전체 ' + r.govDays + '일' : '마지막 ' + r.govDays + '일') +
      ')</th><td data-label="일수">' + r.govDays + '일</td><td data-label="금액">' + won(r.govPay) + '</td></tr>';
    html += '<tr class="is-total"><th scope="row">총 수령액</th><td data-label="일수">' + r.days + '일</td><td data-label="금액">' + won(r.total) + '</td></tr>';
    setHTML('bl-table', html);
    return r;
  }

  function renderSpouseBlock(p) {
    var r = C.spouseLeave({ wage: val('sp-wage'), days: val('sp-days'), company: p.company });
    if (!r.valid) {
      setTag('sp-verdict', '입력 확인', 'bad');
      setText('sp-detail', r.error);
      setText('sp-next', ''); setText('sp-note', '');
      setText('sp-gov', '–'); setText('sp-employer', '–'); setText('sp-daily', '–');
      return r;
    }

    setTag('sp-verdict', '총 ' + won(r.total), 'good');
    setText('sp-detail', '배우자 출산휴가 ' + r.days + '일 · ' + r.companyName + ' · 배우자 월 통상임금 ' + won(r.wage));
    setText('sp-next', '고용보험 ' + won(r.govPay) + ' + 사업주 부담 ' + won(r.employerPay));

    var note;
    if (r.company === 'large') {
      note = '우선지원대상기업이 아니면 고용보험 급여 없이 사업주가 20일 전액을 유급으로 지급합니다.';
    } else if (r.lowerBoundApplied) {
      note = '시간급 통상임금이 최저임금(10,320원)보다 낮아 하한(일 82,560원)으로 계산했습니다.';
    } else {
      note = '2026년 상한은 20일 1,684,210원(일 84,210.5원), 하한은 시간급 최저임금(일 82,560원)입니다.';
    }
    setText('sp-note', note);

    setText('sp-gov', won(r.govPay));
    setText('sp-employer', won(r.employerPay));
    setText('sp-daily', won(r.dailyWage));
    return r;
  }

  function renderReducedBlock(p) {
    var r = C.reducedHours({ wage: p.wage, before: val('rd-before'), after: val('rd-after') });
    if (!r.valid) {
      setTag('rd-verdict', '입력 확인', 'bad');
      setText('rd-detail', r.error);
      setText('rd-next', ''); setText('rd-note', '');
      setText('rd-first', '–'); setText('rd-rest', '–'); setText('rd-cut', '–');
      return r;
    }

    setTag('rd-verdict', '월 ' + won(r.pay), 'good');
    setText('rd-detail', '주 ' + r.before + '시간 → 주 ' + r.after + '시간 (매주 ' + r.reduced + '시간 단축) · 월 통상임금 ' + won(r.wage));
    setText('rd-next', '매주 최초 ' + r.first + '시간분 ' + won(r.part1) +
      (r.rest > 0 ? ' + 나머지 ' + r.rest + '시간분 ' + won(r.part2) : ' (10시간 이하 단축은 100% 구간만)'));

    var pct = Math.round(r.replacementRate * 1000) / 10;
    setText('rd-note', '단축 전 소정근로시간에 비례해 지급합니다. 임금 감소 추정 ' + won(r.wageCut) +
      ' 대비 급여 보전율 약 ' + pct + '% (2026.1.1. 상한 인상 반영).');

    setText('rd-first', won(r.part1));
    setText('rd-rest', won(r.part2));
    setText('rd-cut', won(r.wageCut));
    return r;
  }

  function copyBirthText(bl, sp, rd) {
    var lines = [];
    lines.push('[출산휴가 · 단축근로 계산]');
    if (bl && bl.valid) {
      lines.push('· 출산전후휴가(' + bl.birthTypeName + ' ' + bl.days + '일, ' + bl.companyName + '): 총 ' + won(bl.total) +
        ' = 고용보험 ' + won(bl.govPay) + ' + 사업주 ' + won(bl.employerPay));
    }
    if (sp && sp.valid) {
      lines.push('· 배우자 출산휴가(' + sp.days + '일, ' + sp.companyName + '): 총 ' + won(sp.total) +
        ' = 고용보험 ' + won(sp.govPay) + ' + 사업주 ' + won(sp.employerPay));
    }
    if (rd && rd.valid) {
      lines.push('· 육아기 근로시간 단축(주 ' + rd.before + '→' + rd.after + '시간): 월 ' + won(rd.pay) +
        ' = ' + won(rd.part1) + ' + ' + won(rd.part2));
    }
    lines.push('· 근거: 고용보험법 시행령 제101조·제104조의2, 고용노동부고시 제2025-124호(2026.1.1.), 남녀고용평등법 제18조의2. 참고용입니다.');
    return lines.join('\n');
  }

  function renderBirth() {
    var p = profile();
    var bl = renderBirthBlock(p);
    var sp = renderSpouseBlock(p);
    var rd = renderReducedBlock(p);
    var box = $('br-copy-text');
    if (box) box.value = copyBirthText(bl, sp, rd);
    return { bl: bl, sp: sp, rd: rd };
  }

  function renderAll() {
    updateHint();
    renderLeave();
    renderTogether();
    renderBirth();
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

  var FIELDS = [
    'pf-wage', 'pf-company',
    'lv-months', 'lv-type', 'lv-extend', 'lv-company',
    'tm-birth', 'tm-insured', 'tm-m-start', 'tm-m-months', 'tm-m-wage',
    'tm-d-start', 'tm-d-months', 'tm-d-wage',
    'bl-type', 'sp-wage', 'sp-days', 'rd-before', 'rd-after'
  ];

  FIELDS.forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', renderAll);
    el.addEventListener('change', renderAll);
  });

  bindCopy('lv-copy', 'lv-copy-text', 'lv-copy-status');
  bindCopy('tm-copy', 'tm-copy-text', 'tm-copy-status');
  bindCopy('br-copy', 'br-copy-text', 'br-copy-status');

  /* ------------------------------------------------------------ 초기 렌더 */

  renderAll();
  syncTabFromHash();
})();
