/*!
 * 국민연금 예상수령액 · 조기/연기연금 손익분기 · 임의가입·추납 손익분기 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.NationalPensionCalc;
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
  function monthsTxt(n) { return C.formatMonths(n); }
  function ageTxt(n) { return C.formatAgeMonths(n); }

  function signedWon(n) {
    if (n > 0) return '+' + won(n);
    if (n < 0) return '-' + won(Math.abs(n));
    return '0원';
  }

  function signedNumber(n) {
    if (n > 0) return '+' + num(n);
    if (n < 0) return '-' + num(Math.abs(n));
    return '0';
  }

  /* 앱인토스 포팅 훅: 사이트에서는 window.ZenithAIT·ZenithTrack이 없으므로 아무 일도 하지 않는다. */
  var touched = { benefit: false, timing: false, extra: false };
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

  /* ------------------------------------------------------------ 기본값 */

  var PROFILE_DEFAULTS = {
    'np-birth': '1986', 'np-year': '2027', 'np-income': '3000000',
    'np-years': '20', 'np-months': '0', 'np-children': '0', 'np-military': '0'
  };
  var TIMING_DEFAULTS = { 'tm-earnings': '0', 'tm-life': '85', 'tm-offset': '0' };
  var EXTRA_DEFAULTS = {
    'ex-extra': '12', 'ex-voluntary-income': '1013000', 'ex-backpay-income': '3000000',
    'ex-life': '85', voluntaryCap: false
  };

  function readProfile() {
    var years = Math.max(0, numVal('np-years'));
    var months = Math.max(0, numVal('np-months'));
    return {
      birthYear: Math.round(numVal('np-birth')) || 1986,
      year: C.parseYear(val('np-year')),
      income: Math.max(0, numVal('np-income')),
      contribMonths: Math.round(years * 12 + months),
      children: Math.max(0, Math.round(numVal('np-children'))),
      militaryMonths: Math.max(0, Math.round(numVal('np-military')))
    };
  }

  /* ------------------------------------------------------- ① 예상수령액 */

  function breakdownRows(r) {
    var creditNote = r.creditMonths > 0
      ? r.creditDetail.parts.join(' · ') + ' = ' + r.creditMonths + '개월'
      : '자녀 수·군 복무를 입력하면 2026·2027년 기준으로 자동 산입';
    var ratioNote = r.totalMonths >= 240
      ? '20년 100% + 초과 ' + Math.floor((r.totalMonths - 240) / 12) + '년 × 5%' + (r.totalMonths % 12 ? ' + ' + (r.totalMonths % 12) + '개월×0.4167%' : '')
      : (r.eligible ? '10년 50% + ' + (r.totalMonths - 120) + '개월 × 5/12%p' : '10년 미만은 반환일시금 대상');
    return [
      ['A값 (전체 가입자 최근 3년 평균 소득월액)', won(r.aValue), (r.aValueYear || r.year) + '년 고시 기준'],
      ['내 가입 중 평균 기준소득월액 (B값 입력)', won(r.income), '실제 B값은 가입 연도별 재평가율로 현재가치 환산 후 평균'],
      ['크레딧 반영 B값', won(r.weightedB), '출산 크레딧 기간은 A값, 군복무 기간은 A값의 1/2로 평가'],
      ['크레딧으로 추가된 가입기간', r.creditMonths + '개월', creditNote],
      ['총 가입기간', monthsTxt(r.totalMonths) + ' (' + r.totalMonths + '개월)', '납부 ' + r.contribMonths + '개월 + 크레딧 ' + r.creditMonths + '개월'],
      ['지급률 / 20년 초과 가산', pct(r.ratio, 2).replace('%', '%'), ratioNote],
      ['연 기본연금액', won(r.annualBase), '1.29 × (A + B) — 2026년 소득대체율 43% 비례상수'],
      ['월 연금 (산식)', won(r.rawMonthly), '연 기본연금액 × 지급률 ÷ 12'],
      ['B값 상한 적용', r.capApplied ? '적용' : '미적용', r.capApplied ? '산식 ' + won(r.rawMonthly) + ' → 상한 ' + won(r.capValue) + '으로 조정' : '월 연금은 가입기간 평균 B값 ' + won(r.capValue) + ' 이하'],
      ['예상 월 연금액', won(r.monthly), r.eligible ? '만 ' + r.normalAge + '세 수급개시연령부터 평생 (부양가족연금 제외)' : '가입기간 10년 미만으로 노령연금 대상 아님']
    ];
  }

  function renderCreditRows(r) {
    var e = r.creditEffect;
    if (!e || e.monthsAdded === 0) {
      return '<tr><td colspan="4" data-label="안내">자녀 수나 군 복무 기간을 입력하면 크레딧 반영 전후를 비교합니다.</td></tr>';
    }
    return [
      ['총 가입기간', monthsTxt(e.totalMonthsWithout), monthsTxt(e.totalMonthsWith), '+' + e.monthsAdded + '개월'],
      ['크레딧 반영 B값', '–', won(r.weightedB), '출산 A값 · 군복무 A/2 가중평균'],
      ['예상 월 연금액', won(e.monthlyWithout), won(e.monthlyWith), signedWon(e.monthlyDiff)]
    ].map(function (row) {
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td data-label="크레딧 미반영">' + esc(row[1]) + '</td><td data-label="크레딧 반영">' + esc(row[2]) + '</td><td data-label="차이">' + esc(row[3]) + '</td></tr>';
    }).join('');
  }

  function renderYearRows(income) {
    var p26 = C.BASIS[2026], p27 = C.BASIS[2027];
    var clamped = Math.min(p26.maxIncome, Math.max(p26.minIncome, income || 0));
    var rows = [
      ['연금보험료율', '9.5%', '10.0%', '+0.5%p'],
      ['사업장 근로자 부담', '4.75%', '5.0%', '+0.25%p'],
      ['지역·임의·임의계속가입 (전액 본인)', '9.5%', '10.0%', '+0.5%p'],
      ['기준소득월액 하한~상한', '41만~659만원', '41만~659만원 (2027.6까지)', '동일'],
      ['내 기준소득월액 ' + won(clamped) + ' 월 보험료 (근로자)', won(clamped * p26.employeeRate), won(clamped * p27.employeeRate), signedWon(clamped * p27.employeeRate - clamped * p26.employeeRate)],
      ['같은 소득 월 보험료 (전액 부담)', won(clamped * p26.rate), won(clamped * p27.rate), signedWon(clamped * p27.rate - clamped * p26.rate)],
      ['출산 크레딧 (둘째)', '12개월', '15개월', '+3개월 (2027.1.1. 시행)'],
      ['군복무 크레딧', '6~12개월 (6개월 미만 미인정)', '복무기간 전부 (상한 폐지)', '2027.1.1. 이후 전역자']
    ];
    return rows.map(function (row) {
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td data-label="2026년">' + esc(row[1]) + '</td><td data-label="2027년">' + esc(row[2]) + '</td><td data-label="차이">' + esc(row[3]) + '</td></tr>';
    }).join('');
  }

  function buildBenefitCopy(r) {
    var lines = [];
    lines.push('[국민연금 예상수령액 — ' + r.year + '년 기준]');
    lines.push('· 출생연도: ' + r.birthYear + '년생 → 노령연금 ' + r.normalAge + '세 / 조기 ' + r.earlyAge + '세~');
    lines.push('· A값: ' + won(r.aValue) + ' · 가입기간 평균 B값(크레딧 반영): ' + won(r.weightedB));
    lines.push('· 가입기간: ' + monthsTxt(r.totalMonths) + ' (' + r.contribMonths + '개월 납부 + ' + r.creditMonths + '개월 크레딧)');
    lines.push('· 지급률·가산: ' + pct(r.ratio, 2));
    lines.push('· 예상 월 연금액: ' + won(r.monthly) + ' (연 ' + won(r.annual) + ')');
    lines.push('· 소득대체율: ' + pct(r.replacementRate, 1) + ' (가입 평균 소득 대비)');
    lines.push('· ' + r.year + '년 보험료율 ' + pct(r.rate, 1) + ' — 월 보험료 근로자 ' + won(r.premiumEmployee) + ' / 전액 부담 ' + won(r.premiumTotal));
    if (r.creditDetail.parts.length) lines.push('· 크레딧: ' + r.creditDetail.parts.join(', '));
    if (r.warnings.length) lines.push('· 확인: ' + r.warnings[0]);
    lines.push('※ 2026년 A값·소득대체율 43%·가입기간 재평가를 단순화한 참고용 추정치입니다. 실제 금액은 국민연금공단 예상연금 조회로 확인하세요.');
    return lines.join('\n');
  }

  function renderBenefit() {
    var p = readProfile();
    var r = C.basicPension(p);

    if (!r.eligible) {
      setTag('np-verdict', '10년 미만 · 연금 대상 아님', 'warn');
    } else if (r.totalMonths > 240) {
      setTag('np-verdict', '20년 초과 +5%/년', 'ok');
    } else if (r.totalMonths === 240) {
      setTag('np-verdict', '20년 가입 · 지급률 100%', 'ok');
    } else {
      setTag('np-verdict', '지급률 ' + Math.round(r.ratio * 100) + '%', 'plan');
    }

    setText('np-detail',
      'A값 ' + won(r.aValue) + ' · 내 B값 ' + won(r.weightedB) +
      ' · 총 가입 ' + monthsTxt(r.totalMonths) +
      (r.creditMonths > 0 ? ' (크레딧 +' + r.creditMonths + '개월)' : '') +
      ' · ' + (r.eligible ? '예상 월 ' + won(r.monthly) : '반환일시금 대상'));
    setText('np-next',
      r.birthYear + '년생 → 노령연금 ' + r.normalAge + '세 / 조기 ' + r.earlyAge + '세~ · ' +
      r.year + '년 보험료율 ' + pct(r.rate, 1) + ' (근로자 ' + pct(r.employeeRate, 2) + '·전액 ' + pct(r.rate, 1) + ')');
    setText('np-note', r.warnings.length ? r.warnings.join(' ') : '입력값은 서버로 보내지 않고 브라우저 안에서만 계산됩니다.');

    setText('np-monthly', won(r.monthly));
    setText('np-annual', won(r.annual));
    setText('np-replacement', r.income > 0 ? pct(r.replacementRate, 1) : '–');
    setText('np-premium', won(r.premiumEmployee) + ' / ' + won(r.premiumTotal));

    setHTML('np-rows', breakdownRows(r).map(function (row) {
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td data-label="값">' + esc(row[1]) + '</td><td data-label="비고">' + esc(row[2]) + '</td></tr>';
    }).join(''));
    setHTML('np-credit-rows', renderCreditRows(r));
    setHTML('np-year-rows', renderYearRows(p.income));

    var box = $('np-copy-text');
    if (box) box.value = buildBenefitCopy(r);

    if (panelVisible('panel-benefit')) {
      AIT('benefit', '국민연금 예상수령액', '월 ' + won(r.monthly) + ' · ' + monthsTxt(r.totalMonths), [
        { label: '예상 월 연금', value: r.monthly, format: 'won', better: 'higher' },
        { label: '가입기간 평균 B값', value: r.weightedB, format: 'won' },
        { label: '총 가입기간', value: r.totalMonths, format: 'months' }
      ]);
    }
    return r;
  }

  /* ------------------------------------------- ② 조기·정상·연기 비교 */

  function timingRow(op, selectedOffset, life) {
    if (op.earlyStop) return '<tr><th scope="row">' + esc(op.label) + '</th><td colspan="5">소득 기준 초과로 비교 제외</td></tr>';
    var cls = op.offset === selectedOffset ? ' class="is-next"' : '';
    return '<tr' + cls + '><th scope="row">' + esc(op.label) + '</th>' +
      '<td data-label="시작 나이">' + esc(op.startAgeText) + '</td>' +
      '<td data-label="지급률">' + op.factorPercent.toFixed(1) + '%</td>' +
      '<td data-label="월 연금">' + won(op.monthly) + '</td>' +
      '<td data-label="손익분기">' + esc(op.breakEvenAgeText === '–' ? '기준' : op.breakEvenAgeText) + '</td>' +
      '<td data-label="' + life + '세까지 누적">' + won(op.lifetime) + '</td></tr>';
  }

  function buildTimingCopy(t) {
    var s = t.selected;
    var lines = [];
    lines.push('[국민연금 조기·정상·연기 비교 — ' + t.year + '년 기준]');
    lines.push('· 출생연도 ' + t.birthYear + '년생: 정상 ' + t.normalAge + '세 / 조기 ' + t.earlyAge + '세~' + (t.normalAge - 1) + '세');
    if (s.earlyStop) lines.push('· 선택한 조기 수령은 소득 기준 초과로 제외했습니다.');
    else {
    lines.push('· 정상 수령 월 ' + won(t.normal.monthly) + ' → 선택: ' + s.label + ' · 월 ' + won(s.monthly) + ' (' + s.factorPercent.toFixed(1) + '%)');
    lines.push('· 손익분기: ' + s.breakEvenAgeText + ' (정상 수령과 누적액이 같아지는 나이)');
    lines.push('· 기대수명 ' + t.lifeYears + '세까지 누적 ' + won(s.lifetime) + ' (정상 대비 ' + signedWon(s.vsNormalLifetime) + ')');
    }
    lines.push('· 이 기대수명에서 누적이 가장 큰 선택: ' + t.best.label + ' · ' + won(t.best.lifetime));
    for (var i = 0; i < t.options.length; i++) {
      var o = t.options[i];
      if (o.earlyStop) continue;
      lines.push('  - ' + o.label + ': 월 ' + won(o.monthly) + ' · 손익분기 ' + (o.breakEvenAgeText === '–' ? '기준' : o.breakEvenAgeText) + ' · ' + t.lifeYears + '세 누적 ' + won(o.lifetime));
    }
    lines.push('※ 조기 1년 6%(월 0.5%) 감액 · 연기 1년 7.2%(월 0.6%) 증액, 모두 평생 적용. 물가상승·세금·건강보험료는 반영하지 않았습니다.');
    return lines.join('\n');
  }

  function renderTiming(benefit) {
    var p = readProfile();
    var life = Math.max(50, Math.min(110, numVal('tm-life') || 85));
    var earnings = Math.max(0, numVal('tm-earnings'));
    var offset = Math.round(numVal('tm-offset'));
    var t = C.timingCompare({
      baseMonthly: benefit.monthly, birthYear: p.birthYear, year: p.year,
      lifeYears: life, offset: offset, earnings: earnings
    });
    var s = t.selected;

    if (!benefit.eligible || !t.baseMonthly) {
      setTag('tm-verdict', '수령액 비교 불가', 'warn');
      setText('tm-detail', '가입기간이 10년 이상이고 예상 연금액이 있어야 비교할 수 있습니다.');
      ['tm-next','tm-warn','tm-base','tm-selected','tm-factor','tm-breakeven','tm-lifetime-diff','tm-rows','tm-cum-rows'].forEach(function (id) { setText(id, ''); });
      if ($('tm-copy-text')) $('tm-copy-text').value = '';
      return t;
    }
    if (offset < 0) setTag('tm-verdict', '조기 ' + (-offset) + '년 · 지급률 ' + s.factorPercent.toFixed(1) + '%', 'plan');
    else if (offset === 0) setTag('tm-verdict', '정상 수령 · 100%', 'ok');
    else setTag('tm-verdict', '연기 ' + offset + '년 · +' + (s.factorPercent - 100).toFixed(1) + '%', 'ok');
    if (t.earlyBlockedByEarnings && offset < 0) setTag('tm-verdict', '조기 수령 불가 · 소득 초과', 'warn');

    setText('tm-detail', '정상 ' + t.normalAge + '세 월 ' + won(t.normal.monthly) + ' · 선택 시점 ' + s.startAgeText + '부터 월 ' + won(s.monthly) + ' · 손익분기 ' + (offset === 0 ? '기준(정상)' : s.breakEvenAgeText));
    setText('tm-next', '기대수명 ' + life + '세까지 누적 ' + won(s.lifetime) + ' (정상 대비 ' + signedWon(s.vsNormalLifetime) + ') · 최유리 ' + t.best.label + ' ' + won(t.best.lifetime));
    setText('tm-warn', (t.year === 2027 ? '2027년 A값은 2026년 수치로 가정합니다. ' : '') + (t.warnings.length ? t.warnings.join(' ') : '조기 수령은 소득이 A값(' + won(t.aValue) + ') 이하일 때 가능합니다. 정상 수령개시연령부터 5년 이내 소득 감액 기준은 A값+200만원(' + won(t.aValue + 2000000) + ')입니다.'));

    setText('tm-base', won(t.normal.monthly));
    setText('tm-selected', won(s.monthly));
    setText('tm-factor', s.factorPercent.toFixed(1) + '%');
    setText('tm-breakeven', offset === 0 ? '정상 수령 기준' : s.breakEvenAgeText);
    setText('tm-lifetime-diff', signedWon(s.vsNormalLifetime));

    if (s.earlyStop) {
      setText('tm-detail', '월평균 소득금액이 적용 A값을 초과해 조기 수령을 비교에서 제외했습니다.');
      setText('tm-next', '비교 가능 시점 중 최대 누적액 · ' + t.best.label + ' ' + won(t.best.lifetime));
      ['tm-selected','tm-factor','tm-breakeven','tm-lifetime-diff'].forEach(function (id) { setText(id, '–'); });
    }
    setHTML('tm-rows', t.options.map(function (op) { return timingRow(op, offset, life); }).join(''));
    setHTML('tm-cum-rows', t.cumulative.map(function (row) {
      var cells = row.cells.map(function (c, idx) {
        var label = t.columns[idx].label + ' (' + t.columns[idx].factorPercent.toFixed(1) + '%)';
        return '<td data-label="' + esc(label) + '">' + (c.active ? won(c.amount) : '–') + '</td>';
      }).join('');
      return '<tr><th scope="row">' + esc(row.ageLabel) + '</th>' + cells + '</tr>';
    }).join(''));

    var box = $('tm-copy-text');
    if (box) box.value = buildTimingCopy(t);

    if (!s.earlyStop && panelVisible('panel-timing')) {
      AIT('timing', '조기·연기연금 손익분기', s.label + ' 월 ' + won(s.monthly) + ' · 손익분기 ' + s.breakEvenAgeText, [
        { label: '선택 시점 월 연금', value: s.monthly, format: 'won', better: 'higher' },
        { label: '손익분기 나이', value: s.breakEvenAgeMonths || 0, format: 'months' },
        { label: life + '세까지 누적', value: s.lifetime, format: 'won', better: 'higher' }
      ]);
    }
    return t;
  }

  /* --------------------------------------- ③ 임의가입·추납 손익분기 */

  function extraPlanRow(plan, label) {
    return '<tr><th scope="row">' + esc(label) + '</th>' +
      '<td data-label="산정 기준소득월액">' + won(plan.premiumIncome) + '</td>' +
      '<td data-label="월 보험료">' + won(plan.premiumPerMonth) + '</td>' +
      '<td data-label="총 추가 보험료">' + won(plan.totalPremium) + ' (' + plan.extraMonths + '개월)</td>' +
      '<td data-label="추가 후 월 연금">' + won(plan.before.monthly) + ' → ' + won(plan.after.monthly) + '</td>' +
      '<td data-label="월 연금 증가">' + signedWon(plan.deltaMonthly) + '</td>' +
      '<td data-label="회수 기간">' + esc(plan.paybackText) + ' (' + esc(plan.paybackAgeText) + ')</td>' +
      '<td data-label="기대수명까지 순이익">' + signedWon(plan.netByLife) + '</td></tr>';
  }

  function renderTenRows(ten) {
    if (!ten) {
      return '<tr><td colspan="6" data-label="안내">현재 가입기간이 이미 10년 이상이라 최소 가입기간을 채울 필요가 없습니다. 추가 가입으로 연금액을 늘리는 계산만 보면 됩니다.</td></tr>';
    }
    return [ten.voluntary, ten.backpay].map(function (plan) {
      return '<tr><th scope="row">' + esc(plan.label) + '</th>' +
        '<td data-label="부족 개월">' + ten.neededMonths + '개월</td>' +
        '<td data-label="월 보험료">' + won(plan.premiumPerMonth) + '</td>' +
        '<td data-label="총 필요 보험료">' + won(plan.totalPremium) + '</td>' +
        '<td data-label="10년 채운 후 월 연금">' + won(plan.after.monthly) + ' (' + signedWon(plan.deltaMonthly) + ')</td>' +
        '<td data-label="회수 기간">' + esc(plan.paybackText) + '</td></tr>';
    }).join('');
  }

  function buildExtraCopy(x) {
    var v = x.voluntary, b = x.backpay;
    var lines = [];
    lines.push('[국민연금 임의가입·추납 손익분기 — ' + x.year + '년 기준]');
    lines.push('· 현재 가입기간 ' + monthsTxt(x.contribMonths) + ' · 예상 월 연금 ' + won(x.before.monthly) + ' (가입기간 평균 소득 ' + won(x.before.income) + ')');
    lines.push('· 추가 가입·납부 ' + x.extraMonths + '개월 → 총 ' + monthsTxt(x.contribMonths + x.extraMonths));
    lines.push('· 임의가입: 기준소득 ' + won(v.premiumIncome) + ' × ' + pct(x.rate, 1) + ' = 월 ' + won(v.premiumPerMonth) + ' · 총 ' + won(v.totalPremium));
    lines.push('  → 월 연금 ' + won(v.before.monthly) + ' → ' + won(v.after.monthly) + ' (+' + won(v.deltaMonthly) + ') · 회수 ' + v.paybackText + ' (' + v.paybackAgeText + ')');
    lines.push('· 추납: 기준소득 ' + won(b.premiumIncome) + ' × ' + pct(x.rate, 1) + ' = 월 ' + won(b.premiumPerMonth) + ' · 총 ' + won(b.totalPremium));
    lines.push('  → 월 연금 ' + won(b.before.monthly) + ' → ' + won(b.after.monthly) + ' (+' + won(b.deltaMonthly) + ') · 회수 ' + b.paybackText + ' (' + b.paybackAgeText + ')');
    lines.push('· 기대수명 ' + x.lifeYears + '세까지 추가 순이익: 임의가입 ' + signedWon(v.netByLife) + ' / 추납 ' + signedWon(b.netByLife));
    if (x.tenYear) {
      lines.push('· 10년 채우기: ' + x.tenYear.neededMonths + '개월 부족 → 임의가입 총 ' + won(x.tenYear.voluntary.totalPremium) + ' / 추납 총 ' + won(x.tenYear.backpay.totalPremium));
    }
    lines.push('※ 추납은 최대 119개월, 신청한 달 기준소득월액 기준. 일시납 기준이며 분할(최대 60회) 시 연 2.2% 이자가 붙습니다.');
    return lines.join('\n');
  }

  function renderExtra(benefit) {
    var p = readProfile();
    var life = Math.max(50, Math.min(110, numVal('ex-life') || 85));
    var x = C.extraCompare({
      birthYear: p.birthYear, income: p.income, contribMonths: p.contribMonths,
      children: p.children, militaryMonths: p.militaryMonths, year: p.year,
      extraMonths: Math.max(0, Math.round(numVal('ex-extra'))),
      voluntaryIncome: Math.max(0, numVal('ex-voluntary-income')),
      backpayIncome: Math.max(0, numVal('ex-backpay-income')),
      voluntaryCap: checked('ex-voluntary-cap'),
      lifeYears: life
    });
    var v = x.voluntary, b = x.backpay;

    if (x.extraMonths <= 0) setTag('ex-verdict', '추가 가입기간을 입력하세요', 'plan');
    else if (v.deltaMonthly <= 0 && b.deltaMonthly <= 0) setTag('ex-verdict', '연금 증가 없음', 'warn');
    else if (v.paybackMonths && b.paybackMonths) {
      var faster = v.paybackMonths <= b.paybackMonths ? '임의가입' : '추납';
      var diff = Math.abs(v.paybackMonths - b.paybackMonths);
      setTag('ex-verdict', faster + '이 ' + monthsTxt(diff) + ' 빠름', 'ok');
    } else setTag('ex-verdict', '회수 기간 계산', 'plan');

    setText('ex-detail', '현재 ' + monthsTxt(x.contribMonths) + ' 월 ' + won(x.before.monthly) + ' → 추가 ' + x.extraMonths + '개월 후 ' + monthsTxt(x.contribMonths + x.extraMonths) + ' · 월 ' + won(v.after.monthly) + ' / ' + won(b.after.monthly));
    var warn = x.warnings.slice();
    if (b.premiumIncomeClamped) warn.push('추납 기준소득월액이 상한(' + won(b.maxIncome) + ')을 넘어 상한으로 조정했습니다.');
    if (v.premiumIncomeClamped) warn.push('임의가입 기준소득월액이 최저 중위수(' + won(v.minIncome) + ') 미만이라 최저 기준으로 조정했습니다.');
    if (x.tenYear && x.tenYear.voluntary.paybackMonths === null) warn.push('임의가입 추가 후에도 월 연금이 되지 않아 회수 기간이 없습니다.');
    setText('ex-warn', warn.length ? warn.join(' ') : '보험료는 전액 본인 부담이며 세액공제 대상이 아닙니다. 실제 수급액은 공단 조회가 정확합니다.');

    setText('ex-voluntary-premium', won(v.premiumPerMonth));
    setText('ex-backpay-premium', won(b.premiumPerMonth));
    setText('ex-voluntary-delta', '+' + won(v.deltaMonthly));
    setText('ex-backpay-delta', '+' + won(b.deltaMonthly));

    setHTML('ex-rows', extraPlanRow(v, '임의가입') + extraPlanRow(b, '추납'));
    setHTML('ex-ten-rows', renderTenRows(x.tenYear));

    var box = $('ex-copy-text');
    if (box) box.value = buildExtraCopy(x);

    if (panelVisible('panel-extra')) {
      AIT('extra', '임의가입·추납 손익분기', '임의가입 회수 ' + v.paybackText + ' · 추납 회수 ' + b.paybackText, [
        { label: '임의가입 회수 기간', value: v.paybackMonths || 0, format: 'months', better: 'lower' },
        { label: '추납 회수 기간', value: b.paybackMonths || 0, format: 'months', better: 'lower' },
        { label: '임의가입 추가 월 연금', value: v.deltaMonthly, format: 'won', better: 'higher' }
      ]);
    }
    return x;
  }

  /* ------------------------------------------------------------ 전체 렌더 */

  function renderAll() {
    var benefit = renderBenefit();
    if (panelVisible('panel-timing')) renderTiming(benefit);
    if (panelVisible('panel-extra')) renderExtra(benefit);
  }

  /* ------------------------------------------------------------ 탭 전환 */

  function tabKeyFromHash() {
    var h = String(location.hash || '').replace('#', '');
    if (h === 'timing' || h === 'extra' || h === 'benefit') return h;
    return 'benefit';
  }

  function showTab(key) {
    ['benefit', 'timing', 'extra'].forEach(function (k) {
      var tab = $('tab-' + k), panel = $('panel-' + k);
      var on = k === key;
      if (tab) {
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.tabIndex = on ? 0 : -1;
        tab.classList.toggle('is-active', on);
      }
      if (panel) panel.hidden = !on;
    });
    try {
      if (history && history.replaceState) history.replaceState(null, '', '#' + key);
      else location.hash = '#' + key;
    } catch (e) { /* 무시 */ }
  }

  function syncTabFromHash() { showTab(tabKeyFromHash()); renderAll(); }

  /* ------------------------------------------------------------ 복사 */

  function bindCopy(btnId, boxId, statusId) {
    var btn = $(btnId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var box = $(boxId);
      if (!box) return;
      box.value = box.value || '';
      var ok = false;
      var legacy = function () {
        try {
          box.focus && box.focus();
          box.select();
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
          if (window.zenithTrackCopy) window.zenithTrackCopy();
        } catch (e3) { /* 무시 */ }
      }
    });
  }

  /* ------------------------------------------------------------ 입력 연결 */

  ['np-birth', 'np-year', 'np-income', 'np-years', 'np-months', 'np-children', 'np-military'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { touched.benefit = true; renderAll(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });

  ['tm-earnings', 'tm-life', 'tm-offset'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { touched.timing = true; renderAll(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });

  ['ex-extra', 'ex-voluntary-income', 'ex-backpay-income', 'ex-voluntary-cap', 'ex-life'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { touched.extra = true; renderAll(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });

  (function bindTabs() {
    ['benefit', 'timing', 'extra'].forEach(function (key) {
      var tab = $('tab-' + key);
      if (!tab) return;
      tab.addEventListener('click', function () { touched[key] = true; showTab(key); renderAll(); });
      tab.addEventListener('keydown', function (ev) {
        if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
        var order = ['benefit', 'timing', 'extra'];
        var idx = order.indexOf(key);
        var next = order[(idx + (ev.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
        if (ev.preventDefault) ev.preventDefault();
        showTab(next);
        renderAll();
        var nextTab = $('tab-' + next);
        if (nextTab && nextTab.focus) nextTab.focus();
      });
    });
  })();

  (function bindChips() {
    [].slice.call(document.querySelectorAll('.preset-chip')).forEach(function (chip) {
      chip.addEventListener('click', function () {
        var raw = chip.getAttribute('data-set');
        if (!raw) return;
        var set;
        try { set = JSON.parse(raw); } catch (e) { return; }
        Object.keys(set).forEach(function (id) { setInputValue(id, String(set[id])); });
        touched.benefit = true; touched.timing = true; touched.extra = true;
        renderAll();
      });
    });
  })();

  (function bindResetProfile() {
    var btn = $('np-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Object.keys(PROFILE_DEFAULTS).forEach(function (k) { setInputValue(k, PROFILE_DEFAULTS[k]); });
      touched.benefit = true;
      renderAll();
    });
  })();

  (function bindResetTiming() {
    var btn = $('tm-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Object.keys(TIMING_DEFAULTS).forEach(function (k) { setInputValue(k, TIMING_DEFAULTS[k]); });
      touched.timing = true;
      renderAll();
    });
  })();

  (function bindResetExtra() {
    var btn = $('ex-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Object.keys(EXTRA_DEFAULTS).forEach(function (k) {
        if (k === 'voluntaryCap') { if ($('ex-voluntary-cap')) $('ex-voluntary-cap').checked = EXTRA_DEFAULTS.voluntaryCap; }
        else setInputValue(k, EXTRA_DEFAULTS[k]);
      });
      touched.extra = true;
      renderAll();
    });
  })();

  bindCopy('np-copy', 'np-copy-text', 'np-copy-status');
  bindCopy('tm-copy', 'tm-copy-text', 'tm-copy-status');
  bindCopy('ex-copy', 'ex-copy-text', 'ex-copy-status');

  renderAll();
  syncTabFromHash();
  try { window.addEventListener('hashchange', syncTabFromHash); } catch (e) { /* 무시 */ }

  /* 앱인토스 포팅 빌드 확인용 표식 */
  try { document.documentElement.setAttribute('data-national-pension-ready', '1'); } catch (e) { /* 무시 */ }
})();
