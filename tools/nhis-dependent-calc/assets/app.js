/*!
 * 건강보험 피부양자 자격 · 지역가입자 건보료 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.NhisDep;
  if (!C) { return; }

  function $(id) { return document.getElementById(id); }

  function numFrom(el) {
    if (!el) return 0;
    return Number(String(el.value).replace(/[^\d.\-]/g, '')) || 0;
  }

  function n0(v) { return Math.round(v).toLocaleString('ko-KR'); }
  function won(v) { return n0(v) + '원'; }
  function man(v) { return n0(Math.round(v / 10000)) + '만원'; }
  // 1억원 이상은 억 단위로 끊어 읽기 쉽게 표시한다(10,000만원 → 1억원).
  function money(v) {
    var n = Math.round(v);
    var eok = Math.floor(n / 100000000);
    var rest = Math.round((n % 100000000) / 10000);
    var out = '';
    if (eok) out += n0(eok) + '억';
    if (rest) out += (out ? ' ' : '') + n0(rest) + '만';
    if (!out) out = '0';
    return out + '원';
  }
  function pct2(v) { return (Math.round(v * 10000) / 100).toFixed(2) + '%'; }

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

  var TAB_IDS = ['eligibility', 'regional', 'compare'];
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

  /* ------------------------------------------------ 관계·혼인에 따른 블록 */

  function syncEligibilityBlocks() {
    var relation = val('el-relation') || 'spouse';
    var married = checked('el-married');
    [].slice.call(document.querySelectorAll('#panel-eligibility .mode-block')).forEach(function (block) {
      var mode = block.getAttribute('data-mode');
      if (mode === 'sibling') {
        block.hidden = relation !== 'sibling';
      } else if (mode === 'married') {
        block.hidden = !married;
      }
    });
  }

  /* ------------------------------------------------ 1. 피부양자 자격 진단 */

  function eligibilityInput() {
    return {
      relation: val('el-relation') || 'spouse',
      age: numInput('el-age'),
      unmarried: checked('el-unmarried'),
      disabled: checked('el-disabled'),
      veteran: checked('el-veteran'),
      married: checked('el-married'),
      spouseMeets: checked('el-spouse'),
      registeredBusiness: checked('el-registered'),
      businessIncome: numInput('el-business'),
      rentalIncome: checked('el-rental'),
      totalIncome: numInput('el-income'),
      taxBase: numInput('el-taxbase')
    };
  }

  function renderEligibility() {
    var r = C.dependentCheck(eligibilityInput());

    if (r.eligible) {
      setTag('el-verdict', '피부양자 인정 가능', 'good');
      setText('el-verdict-detail', '확인한 ' + r.totalCount + '개 요건을 모두 충족합니다. 보험료는 0원이 됩니다.');
      setText('el-note', '다만 공단은 신고된 소득·재산 자료로 최종 판정하므로, 실제 인정 여부는 공단 조회로 확인하세요.');
    } else {
      setTag('el-verdict', '피부양자 탈락 가능', 'bad');
      setText('el-verdict-detail', r.failed.length + '개 요건이 기준을 넘습니다.');
      setText('el-note', '탈락하면 지역가입자로 전환되어 월 보험료가 부과됩니다. 「지역가입자 건보료」 탭에서 예상 금액을 확인하세요.');
    }

    var rows = r.checks.map(function (c) {
      return '<tr><th scope="row">' + esc(c.label) + '</th>' +
        '<td><span class="badge ' + (c.pass ? 'is-ok' : 'is-no') + '">' + (c.pass ? '충족' : '미달') + '</span></td>' +
        '<td>' + esc(c.detail) + '</td></tr>';
    });
    setHTML('el-checks', rows.join(''));

    renderRegional();
    renderCompare();
  }

  /* ---------------------------------------------- 2. 지역가입자 건보료 */

  function regionalInput() {
    return {
      income: {
        business: numInput('rg-business'),
        wage: numInput('rg-wage'),
        pension: numInput('rg-pension'),
        interest: numInput('rg-interest'),
        other: numInput('rg-other')
      },
      property: {
        taxBase: numInput('rg-taxbase'),
        deposit: numInput('rg-deposit'),
        monthlyRent: numInput('rg-rent'),
        debtDeduction: numInput('rg-debt')
      }
    };
  }

  var PROPERTY_SAMPLES = [
    100000000, 150000000, 200000000, 300000000, 400000000,
    500000000, 600000000, 700000000, 900000000
  ];

  var INCOME_SAMPLES = [
    0, 12000000, 24000000, 36000000, 48000000, 60000000, 80000000, 100000000
  ];

  function renderRegional() {
    var r = C.regionalPremium(regionalInput());

    setText('rg-income-monthly', won(r.income.monthly));
    setText('rg-income-premium', won(r.income.premium));
    setText('rg-property-premium', won(r.property.premium));
    setText('rg-health', won(r.health));
    setText('rg-ltci', won(r.ltci));
    setText('rg-total', won(r.total));

    var notes = [];
    if (r.income.floored) {
      notes.push('소득월액이 28만원 이하라 하한액 ' + won(C.BASIS.minPremium) + '을 소득분으로 적용했습니다.');
    }
    if (r.income.interestExcluded) {
      notes.push('이자·배당이 1,000만원 이하라 소득월액에서 제외했습니다.');
    }
    if (r.capped) {
      notes.push('계산값이 월 상한 ' + won(C.BASIS.maxPremium) + '을 넘어 상한을 적용했습니다.');
    }
    if (!notes.length) {
      notes.push('소득분과 재산분을 더해 월 보험료를 계산했습니다.');
    }
    setText('rg-note', notes.join(' '));

    var pd = '재산 평가액 ' + won(r.property.evaluated) +
      ' − 공제 ' + won(C.BASIS.propertyBaseDeduction + r.property.debtDeduction) +
      ' = ' + won(r.property.base);
    if (r.property.base > 0) {
      pd += ' → ' + r.property.grade + '등급 ' + n0(r.property.score) + '점 × ' + C.BASIS.pointValue + '원';
    } else {
      pd += ' → 재산분 없음';
    }
    setText('rg-property-detail', pd);

    var rows = [
      ['사업소득 (전액)', r.income.business],
      ['근로소득의 50%', r.income.wage * 0.5],
      ['연금소득의 50%', r.income.pension * 0.5],
      ['이자·배당 (1천만원 초과 시 전액)', r.income.interestCounted],
      ['기타소득 (전액)', r.income.other],
      ['합산 연 소득', r.income.annual],
      ['소득월액 (÷12, 하한 적용)', r.income.monthly],
      ['소득분 건강보험료', r.income.premium],
      ['재산 평가액 (과표 + 임차 평가)', r.property.evaluated],
      ['재산 기본공제·부채공제', C.BASIS.propertyBaseDeduction + r.property.debtDeduction],
      ['재산보험료부과점수', r.property.score],
      ['재산분 건강보험료', r.property.premium],
      ['건강보험료 합계', r.health],
      ['노인장기요양보험료 (건보료 × 약 13.90%)', r.ltci],
      ['월 합계', r.total]
    ];
    setHTML('rg-breakdown', rows.map(function (row) {
      var isScore = row[0].indexOf('점수') !== -1;
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td>' +
        (isScore ? n0(row[1]) + '점' : won(row[1])) + '</td></tr>';
    }).join(''));

    setHTML('rg-table', PROPERTY_SAMPLES.map(function (base) {
      var p = C.propertyScore({ taxBase: base });
      return '<tr><th scope="row">' + money(base) + '</th><td>' + money(p.base) + '</td>' +
        '<td>' + (p.grade ? p.grade + '등급 · ' + n0(p.score) + '점' : '–') + '</td>' +
        '<td>' + won(p.premium) + '</td></tr>';
    }).join(''));

    setHTML('rg-income-table', INCOME_SAMPLES.map(function (annual) {
      var inc = C.incomeMonthly({ business: annual });
      var estimate = C.regionalPremium({income: {business: annual}});
      return '<tr><th scope="row">' + (annual ? money(annual) : '소득 없음') + '</th>' +
        '<td>' + won(inc.monthly) + '</td>' +
        '<td>' + won(estimate.health) + '</td>' +
        '<td>' + won(estimate.health + estimate.ltci) + '</td></tr>';
    }).join(''));
  }

  /* -------------------------------------------- 3. 임의계속 vs 지역가입자 */

  function renderCompare() {
    var input = regionalInput();
    input.avgPay = numInput('cp-pay');
    input.extraMonthlyIncome = numInput('cp-extra');
    input.careerDays = checked('cp-career') ? C.BASIS.arbitraryCareerDays : 0;

    var r = C.compare(input);

    setText('cp-arb-total', won(r.arbitrary.total));
    setText('cp-reg-total', won(r.regional.total));
    setText('cp-diff', (r.monthlyDiff > 0 ? '+' : '') + won(r.monthlyDiff));
    setText('cp-cumulative', (r.cumulative > 0 ? '+' : '') + won(r.cumulative));

    // 임의계속가입자 보수월액보험료 50% 경감(「보험료 경감고시」 제9조) 계산 내역
    setHTML('cp-breakdown',
      '보수월액 ' + won(r.arbitrary.avgPay) + ' × 7.19% = ' + won(r.arbitrary.payPremiumFull) +
      ' → <b>50% 경감 −' + won(r.arbitrary.discount) + '</b>' +
      (r.arbitrary.extraPremium > 0 ? ' + 보수 외 소득분 ' + won(r.arbitrary.extraPremium) : '') +
      ' = 건강보험료 ' + won(r.arbitrary.health) + ' · 장기요양보험료 ' + won(r.arbitrary.ltci) +
      ' → <b>월 ' + won(r.arbitrary.total) + '</b> (경감은 자동 적용, 별도 신청 없음)');

    if (r.better === 'arbitrary') {
      setTag('cp-verdict', '임의계속가입이 월 ' + won(r.absDiff) + ' 유리', 'good');
      setText('cp-note', '지역보험료가 더 비싸므로 임의계속가입을 신청하면 36개월 동안 약 ' + won(r.absDiff * 36) + '을 아낄 수 있습니다. 임의계속 보험료에는 50% 경감이 이미 반영되어 있습니다.');
    } else if (r.better === 'regional') {
      setTag('cp-verdict', '지역가입자가 월 ' + won(r.absDiff) + ' 유리', 'bad');
      setText('cp-note', '50% 경감을 반영해도 임의계속 보험료가 지역보험료보다 비쌉니다. 이 경우 임의계속가입을 신청할 이유가 없습니다.');
    } else {
      setTag('cp-verdict', '두 금액이 같습니다', '');
      setText('cp-note', '두 금액이 같아 어느 쪽을 골라도 부담은 같습니다. 피부양자 등재가 가능한 임의계속가입이 편할 수 있습니다.');
    }

    var rows = [
      ['건강보험료', r.arbitrary.health, r.regional.health],
      ['노인장기요양보험료', r.arbitrary.ltci, r.regional.ltci],
      ['월 합계', r.arbitrary.total, r.regional.total]
    ];
    setHTML('cp-table', rows.map(function (row) {
      var diff = row[2] - row[1];
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td>' + won(row[1]) + '</td>' +
        '<td>' + won(row[2]) + '</td><td>' + (diff > 0 ? '+' : '') + won(diff) + '</td></tr>';
    }).join(''));

    var lines = [];
    lines.push('임의계속가입 건강보험료는 평균 보수월액 ' + won(r.arbitrary.avgPay) + ' × 7.19% = ' +
      won(r.arbitrary.payPremiumFull) + '에서 「보험료 경감고시」 제9조의 50%(−' + won(r.arbitrary.discount) +
      ')를 뺀 뒤, 보수 외 소득분을 더해 계산했습니다.');
    if (r.arbitrary.total === r.arbitrary.employeeShare) {
      lines.push('경감 덕분에 재직 중 본인 부담(' + won(r.arbitrary.employeeShare) + ')과 같은 수준입니다.');
    } else {
      lines.push('직장에 다닐 때 본인 부담은 약 ' + won(r.arbitrary.employeeShare) + '(보수월액분 절반)이었습니다.');
    }
    lines.push('50% 경감으로 매달 ' + won(r.arbitrary.discount) + ', 36개월이면 약 ' + won(r.arbitrary.discountTotal) + '을 덜 냅니다.');
    if (!r.careerOk) {
      lines.push('퇴직 전 18개월 중 직장가입자 기간이 통산 1년(365일) 미만이면 임의계속가입을 신청할 수 없습니다.');
    }
    if (!checked('cp-apply')) {
      lines.push('최초 지역보험료 납부기한부터 2개월이 지나면 신청할 수 없습니다. 기한을 먼저 확인하세요.');
    }
    if (r.careerOk && checked('cp-apply')) {
      lines.push('자격 요건과 신청 기한을 모두 충족합니다.');
    }
    setText('cp-window', lines.join(' '));
  }

  /* ------------------------------------------------------------- 초기화 */

  function renderAll() {
    syncEligibilityBlocks();
    renderEligibility();
  }

  [].slice.call(document.querySelectorAll('#panel-eligibility input, #panel-eligibility select')).forEach(function (el) {
    el.addEventListener('input', renderAll);
    el.addEventListener('change', renderAll);
  });
  [].slice.call(document.querySelectorAll('#panel-regional input')).forEach(function (el) {
    el.addEventListener('input', renderRegional);
    el.addEventListener('change', renderRegional);
  });
  [].slice.call(document.querySelectorAll('#panel-compare input')).forEach(function (el) {
    el.addEventListener('input', renderCompare);
    el.addEventListener('change', renderCompare);
  });

  syncTabFromHash();
  renderAll();
}());
