/*!
 * 연봉 실수령액 · 4대보험 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.SalaryCalc;
  if (!C) { return; }

  function $(id) { return document.getElementById(id); }

  function numFrom(el) {
    if (!el) return 0;
    return Number(String(el.value).replace(/[^\d.\-]/g, '')) || 0;
  }

  function n0(v) { return Math.round(v).toLocaleString('ko-KR'); }

  function won(v) { return n0(v) + '원'; }

  function pct(v, d) {
    return (v * 100).toFixed(typeof d === 'number' ? d : 2) + '%';
  }

  /* ------------------------------------------------------- 숫자 입력 처리 */

  function formatMoneyField(el) {
    var caret = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
    var digitsBefore = el.value.slice(0, caret).replace(/[^\d]/g, '').length;
    var digits = el.value.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
    var formatted = digits ? Number(digits).toLocaleString('ko-KR') : '';
    el.value = formatted;
    var pos = 0, seen = 0;
    while (pos < formatted.length && seen < digitsBefore) {
      if (/\d/.test(formatted.charAt(pos))) seen++;
      pos++;
    }
    try { el.setSelectionRange(pos, pos); } catch (e) { /* type=number 등 */ }
  }

  var moneyFields = [].slice.call(document.querySelectorAll('[data-money]'));
  moneyFields.forEach(function (el) {
    el.addEventListener('input', function () { formatMoneyField(el); });
    el.addEventListener('blur', function () { formatMoneyField(el); });
  });

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['pay', 'cmp2', 'emp'];
  var tabs = [].slice.call(document.querySelectorAll('.tab'));
  var panels = tabs.map(function (t) { return $(t.getAttribute('aria-controls')); });

  function selectTab(index, focus) {
    tabs.forEach(function (tab, i) {
      var on = i === index;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      panels[i].hidden = !on;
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

  // 주소의 해시만 바뀌어도(다른 탭 링크로 이동) 탭이 따라간다.
  window.addEventListener('hashchange', function () {
    var h = location.hash.replace('#', '');
    if (h === 'compare') h = 'cmp2';
    if (h === 'employer') h = 'emp';
    var idx = TAB_IDS.indexOf(h);
    if (idx >= 0 && tabs[idx] && tabs[idx].getAttribute('aria-selected') !== 'true') {
      selectTab(idx, false);
    }
  });

  /* --------------------------------------------------------- 월 실수령액 */

  var PAY_DEFAULTS = {
    'pay-annual': '40,000,000',
    'pay-meal': '200,000',
    'pay-dependents': '1',
    'pay-children': '0',
    'pay-withholding': '1',
    'pay-worktype': 'employee',
    'pay-standard': false
  };

  function readPay() {
    return {
      annualSalary: numFrom($('pay-annual')),
      mealAllowance: numFrom($('pay-meal')),
      dependents: numFrom($('pay-dependents')),
      children: numFrom($('pay-children')),
      withholding: numFrom($('pay-withholding')),
      standardCredit: $('pay-standard').checked,
      pensionExempt: $('pay-worktype').value === 'no-pension'
    };
  }

  var lastPay = null;

  function renderPay() {
    var input = readPay();
    var r = C.takeHome(input);
    lastPay = r;

    var verdict = $('pay-verdict');
    verdict.className = 'verdict';

    if (!r || r.monthlyGross <= 0) {
      $('pay-verdict-main').textContent = '연봉을 입력하면 실수령액이 나타납니다';
      $('pay-verdict-sub').textContent = '세전 연봉과 비과세 식대를 넣어 주세요.';
      ['pay-gross-month', 'pay-deduction', 'pay-net-year', 'pay-effective-tax'].forEach(function (id) {
        $(id).textContent = '–';
      });
      $('pay-bar-net').style.width = '0%';
      $('pay-bar-ded').style.width = '0%';
      $('pay-breakdown').innerHTML = '';
      $('pay-tax-steps').innerHTML = '';
      $('pay-note-text').textContent = '값을 입력하면 계산 기준이 여기에 표시됩니다.';
      return;
    }

    verdict.classList.add('is-net');
    $('pay-verdict-main').textContent = '월 실수령 ' + won(r.monthlyNet);
    $('pay-verdict-sub').textContent = '연 ' + C.formatKorean(r.annualNet) +
      ' · 월급의 ' + pct(r.deductionRate, 1) + '가 공제됩니다' +
      (r.withholding !== 1 ? ' · 소득세 ' + Math.round(r.withholding * 100) + '% 원천징수 기준' : '');

    $('pay-gross-month').textContent = won(r.monthlyGross);
    $('pay-deduction').textContent = won(r.monthlyDeduction);
    $('pay-deduction-note').textContent = '4대보험 ' + n0(r.premiums.total) + '원 + 세금 ' +
      n0(r.monthlyIncomeTax + r.monthlyLocalTax) + '원';
    $('pay-net-year').textContent = C.formatKorean(r.annualNet);
    $('pay-effective-tax').textContent = pct(r.effectiveTaxRate, 2);
    $('pay-effective-tax').nextElementSibling.textContent = '소득세+지방세 ' + n0(r.tax.totalTax) + '원 ÷ 총급여';

    var total = Math.max(r.monthlyNet + r.monthlyDeduction, 1);
    $('pay-bar-net').style.width = (r.monthlyNet / total * 100).toFixed(1) + '%';
    $('pay-bar-ded').style.width = (r.monthlyDeduction / total * 100).toFixed(1) + '%';

    var p = r.premiums;
    var rows = [
      ['국민연금', p.pension, false],
      ['건강보험', p.health, false],
      ['장기요양보험', p.ltci, false],
      ['고용보험', p.employment, false],
      ['소득세', r.monthlyIncomeTax, false],
      ['지방소득세', r.monthlyLocalTax, false],
      ['공제 합계', r.monthlyDeduction, true],
      ['실수령액', r.monthlyNet, true]
    ];
    $('pay-breakdown').innerHTML = rows.map(function (row) {
      var cls = row[2] ? ' class="is-total"' : '';
      return '<tr' + cls + '><th scope="row">' + row[0] + '</th><td>' + n0(row[1]) +
        '</td><td>' + n0(row[1] * 12) + '</td></tr>';
    }).join('');

    renderTaxSteps(r);

    var note = '연봉 ' + C.formatKorean(r.annualSalary) + ' 가운데 비과세 식대 ' + C.formatKorean(r.mealAllowance) +
      '을 빼면 과세 대상 연봉은 ' + C.formatKorean(r.annualGross) + '입니다. 여기에 4대보험료 ' +
      C.formatKorean(p.total) + '과 소득세·지방소득세 ' + C.formatKorean(r.monthlyIncomeTax + r.monthlyLocalTax) +
      '을 빼고 남는 금액이 매달 통장에 들어옵니다.';
    if (r.mealOverLimit) {
      note += ' 식대는 월 20만원까지만 비과세라서 20만원을 넘는 금액은 과세 대상에 포함했습니다.';
    }
    if (input.pensionExempt) {
      note += ' 국민연금 납부 예외를 선택해 연금보험료와 그 소득공제를 빼고 계산했습니다.';
    }
    if (input.standardCredit) {
      note += ' 표준세액공제를 선택해 보험료 특별소득공제(건강·장기요양·고용보험)는 적용하지 않았습니다.';
    }
    note += ' 소득세는 연말정산 구조로 한 해 세액을 계산해 12로 나눈 값이라, 회사의 간이세액표 원천징수액과는 매달 조금씩 다를 수 있습니다.';
    $('pay-note-text').textContent = note;
  }

  function renderTaxSteps(r) {
    var t = r.tax;
    var rows = [];
    function row(label, value, note, total, muted) {
      rows.push({ label: label, value: value, note: note || '', total: !!total, muted: !!muted });
    }

    row('총급여', n0(t.annualGross), '연봉 − 비과세 식대 ' + n0(r.mealAllowance * 12));
    row('근로소득공제', '−' + n0(t.laborDeduction), '총급여 구간별 70~2% (한도 2,000만원)');
    row('근로소득금액', n0(t.earnedIncome), '총급여 − 근로소득공제', false, true);
    row('기본공제', '−' + n0(t.basicDeduction), '부양가족 ' + t.dependents + '명 × 150만원');
    row('연금보험료공제', '−' + n0(t.pensionDeduction), '국민연금 근로자분 × 12');
    if (t.standardCredit) {
      row('보험료 특별소득공제', '미적용', '표준세액공제 선택');
    } else {
      row('보험료 특별소득공제', '−' + n0(t.insuranceDeduction), '건강·장기요양·고용보험 × 12');
    }
    row('과세표준', n0(t.taxBase), '근로소득금액 − 소득공제', true);
    row('산출세액', n0(t.grossTax), pct(t.bracket.rate, 0) + ' 구간 · 누진공제 ' + n0(t.bracket.deduction) + '원');
    row('근로소득세액공제', '−' + n0(t.workCredit), '한도 ' + n0(t.workCreditLimit) + '원');
    row('자녀세액공제', t.childCredit > 0 ? '−' + n0(t.childCredit) : '–',
      t.children > 0 ? '자녀 ' + t.children + '명' : '해당 없음', false, t.childCredit <= 0);
    row('표준세액공제', t.standardCredit ? '−' + n0(t.basicTaxCredit) : '–',
      t.standardCredit ? '13만원' : '미적용', false, t.basicTaxCredit <= 0);
    row('결정세액', n0(t.determined), '산출세액 − 세액공제', true);
    row('지방소득세', n0(t.localTax), '결정세액의 10%');

    $('pay-tax-steps').innerHTML = rows.map(function (row) {
      var cls = row.total ? ' class="is-total"' : (row.muted ? ' class="is-muted"' : '');
      return '<tr' + cls + '><th scope="row">' + row.label + '</th><td>' + row.value +
        '</td><td class="cell-note">' + row.note + '</td></tr>';
    }).join('');
  }

  /* --------------------------------------------------------- 연봉 비교 */

  function readCompare() {
    return {
      a: numFrom($('cmp2-a')),
      b: numFrom($('cmp2-b')),
      mealAllowance: numFrom($('cmp2-meal')),
      dependents: numFrom($('cmp2-dependents')),
      children: numFrom($('cmp2-children')),
      target: numFrom($('cmp2-target'))
    };
  }

  var lastCompare = null;

  function renderCompare() {
    var input = readCompare();
    var opts = {
      mealAllowance: input.mealAllowance,
      dependents: input.dependents,
      children: input.children
    };
    var r = C.compare(opts, input.a, input.b);
    lastCompare = r;

    var verdict = $('cmp2-verdict');
    verdict.className = 'verdict';

    if (input.a <= 0 || input.b <= 0) {
      $('cmp2-verdict-main').textContent = '두 연봉을 입력하면 차이가 나타납니다';
      $('cmp2-verdict-sub').textContent = '지금 연봉과 바뀔 연봉을 모두 넣어 주세요.';
      ['cmp2-a-net', 'cmp2-b-net', 'cmp2-a-year', 'cmp2-b-year', 'cmp2-a-ded', 'cmp2-b-ded'].forEach(function (id) {
        $(id).textContent = '–';
      });
      $('cmp2-a-desc').textContent = '';
      $('cmp2-b-desc').textContent = '';
      $('cmp2-table').innerHTML = '';
      $('cmp2-target-text').textContent = '목표 금액을 입력하면 필요한 연봉을 계산합니다.';
      $('cmp2-withheld-text').textContent = '연봉 인상분 가운데 세금과 4대보험으로 빠지는 몫을 보여 줍니다.';
      return;
    }

    var diff = r.monthlyNetDiff;
    var absDiff = Math.abs(diff);
    var grossDiff = r.monthlyGrossDiff;

    if (absDiff < 1000) {
      verdict.classList.add('is-same');
      $('cmp2-verdict-main').textContent = '두 연봉의 실수령액이 거의 같습니다';
      $('cmp2-verdict-sub').textContent = '월 차이 ' + Math.round(absDiff).toLocaleString('ko-KR') + '원';
    } else if (diff > 0) {
      verdict.classList.add('is-net');
      $('cmp2-verdict-main').textContent = '월 실수령 ' + won(absDiff) + ' 늘어납니다';
      $('cmp2-verdict-sub').textContent = '연 ' + C.formatKorean(r.annualNetDiff) +
        ' 증가 · 연봉 ' + C.formatKorean(input.b - input.a) + ' 인상(' + pct(r.raiseRate, 1) + ')';
    } else {
      verdict.classList.add('is-bad');
      $('cmp2-verdict-main').textContent = '월 실수령 ' + won(absDiff) + ' 줄어듭니다';
      $('cmp2-verdict-sub').textContent = '연 ' + C.formatKorean(-r.annualNetDiff) +
        ' 감소 · 연봉 ' + C.formatKorean(input.a - input.b) + ' 차이';
    }

    $('cmp2-a-desc').textContent = '연봉 ' + C.formatKorean(input.a);
    $('cmp2-b-desc').textContent = '연봉 ' + C.formatKorean(input.b);
    $('cmp2-a-net').textContent = n0(r.a.monthlyNet);
    $('cmp2-a-year').textContent = C.formatKorean(r.a.annualNet);
    $('cmp2-a-ded').textContent = won(r.a.monthlyDeduction);
    $('cmp2-b-net').textContent = n0(r.b.monthlyNet);
    $('cmp2-b-year').textContent = C.formatKorean(r.b.annualNet);
    $('cmp2-b-ded').textContent = won(r.b.monthlyDeduction);

    var diffCell = function (v) {
      var n = Math.round(v);
      if (n === 0) return '–';
      return (n > 0 ? '+' : '−') + n0(Math.abs(n));
    };
    var rows = [
      ['월 급여 (세전)', n0(r.a.monthlyGross), n0(r.b.monthlyGross), diffCell(grossDiff)],
      ['4대보험료', n0(r.a.premiums.total), n0(r.b.premiums.total), diffCell(r.b.premiums.total - r.a.premiums.total)],
      ['소득세', n0(r.a.monthlyIncomeTax), n0(r.b.monthlyIncomeTax), diffCell(r.b.monthlyIncomeTax - r.a.monthlyIncomeTax)],
      ['지방소득세', n0(r.a.monthlyLocalTax), n0(r.b.monthlyLocalTax), diffCell(r.b.monthlyLocalTax - r.a.monthlyLocalTax)],
      ['공제 합계', n0(r.a.monthlyDeduction), n0(r.b.monthlyDeduction), diffCell(r.b.monthlyDeduction - r.a.monthlyDeduction)],
      ['월 실수령액', n0(r.a.monthlyNet), n0(r.b.monthlyNet), diffCell(diff)],
      ['연 실수령액', n0(r.a.annualNet), n0(r.b.annualNet), diffCell(r.annualNetDiff)]
    ];
    $('cmp2-table').innerHTML = rows.map(function (row, i) {
      var cls = i >= 5 ? ' class="is-total"' : '';
      return '<tr' + cls + '><th scope="row">' + row[0] + '</th><td>' + row[1] +
        '</td><td>' + row[2] + '</td><td>' + row[3] + '</td></tr>';
    }).join('');

    var inv = C.salaryForNetIncrease(opts, input.a, input.target);
    if (input.target <= 0) {
      $('cmp2-target-text').textContent = '목표로 하는 월 실수령 증가액을 입력하면 필요한 연봉을 계산합니다.';
    } else if (inv.found) {
      var need = inv.salary - input.a;
      $('cmp2-target-text').textContent = '월 실수령을 ' + won(input.target) + ' 더 받으려면 연봉이 ' +
        C.formatKorean(inv.salary) + '이어야 합니다. 지금 연봉보다 ' + C.formatKorean(need) +
        ' 높은 금액이고, 그때 실제 증가액은 월 ' + won(inv.achieved) + '입니다.';
    } else {
      $('cmp2-target-text').textContent = '연봉을 크게 올려도 목표한 월 실수령 증가액에 닿지 않습니다. 목표 금액을 낮춰 보세요.';
    }

    if (input.b > input.a) {
      var grossIncrease = input.b - input.a;
      var withheld = grossIncrease - r.annualNetDiff;
      $('cmp2-withheld-text').textContent = '연봉 인상분 ' + C.formatKorean(grossIncrease) + ' 가운데 ' +
        C.formatKorean(withheld) + '(' + pct(withheld / grossIncrease, 1) + ')는 늘어난 소득세와 4대보험료로 빠지고, ' +
        '손에 남는 금액은 ' + C.formatKorean(r.annualNetDiff) + '입니다. 인상분의 ' + pct(1 - r.withheldShare, 1) + '가 실수령으로 이어집니다.';
    } else if (input.b < input.a) {
      $('cmp2-withheld-text').textContent = '연봉이 ' + C.formatKorean(input.a - input.b) + ' 낮아지면 월 실수령은 ' +
        won(absDiff) + ' 줄어듭니다. 줄어든 연봉 가운데 세금·보험료가 차지하던 몫은 ' +
        C.formatKorean((input.a - input.b) - Math.abs(r.annualNetDiff)) + '입니다.';
    } else {
      $('cmp2-withheld-text').textContent = '두 연봉이 같습니다. 금액을 바꾸면 인상분이 어디로 가는지 계산합니다.';
    }
  }

  /* --------------------------------------------------------- 회사 부담 */

  function readEmployer() {
    return {
      annualSalary: numFrom($('emp-annual')),
      mealAllowance: numFrom($('emp-meal')),
      industrialRate: numFrom($('emp-industrial')),
      stabilityRate: numFrom($('emp-stability')),
      includeSeverance: $('emp-severance').checked
    };
  }

  var lastEmployer = null;

  function renderEmployer() {
    var input = readEmployer();
    var r = C.employerCost(input);
    lastEmployer = r;

    var verdict = $('emp-verdict');
    verdict.className = 'verdict';

    if (r.monthlyGross <= 0) {
      $('emp-verdict-main').textContent = '연봉을 입력하면 총 인건비가 나타납니다';
      $('emp-verdict-sub').textContent = '회사가 한 사람에게 한 달에 얼마를 쓰는지 계산합니다.';
      ['emp-gross', 'emp-insurance', 'emp-severance-out', 'emp-total'].forEach(function (id) {
        $(id).textContent = '–';
      });
      $('emp-overhead').textContent = '';
      $('emp-breakdown').innerHTML = '';
      return;
    }

    var severance = input.includeSeverance ? r.severance : 0;
    var total = r.monthlyGross + r.insurance + severance;

    verdict.classList.add('is-net');
    $('emp-verdict-main').textContent = '월 총 인건비 ' + won(total);
    $('emp-verdict-sub').textContent = '급여 ' + won(r.monthlyGross) + ' + 회사 부담 ' +
      won(r.insurance + severance) + ' · 급여의 ' + pct((r.insurance + severance) / r.monthlyGross, 1) + '가 더 듭니다';

    $('emp-gross').textContent = won(r.monthlyGross);
    $('emp-insurance').textContent = won(r.insurance);
    $('emp-severance-out').textContent = input.includeSeverance ? won(severance) : '미포함';
    $('emp-total').textContent = won(total);
    $('emp-overhead').textContent = '급여 대비 +' + pct((r.insurance + severance) / r.monthlyGross, 1);

    var rows = [
      ['월 급여 (세전)', r.monthlyGross, '연봉 ÷ 12', false],
      ['국민연금', r.pension, '기준소득월액의 4.75%', false],
      ['건강보험', r.health, '보수월액의 3.595%', false],
      ['장기요양보험', r.ltci, '건강보험료의 13.14%', false],
      ['고용보험 (실업급여)', r.employment, '보수월액의 0.9%', false],
      ['고용안정·직업능력개발', r.stability, '보수월액의 ' + r.stabilityRate.toFixed(2) + '%', false],
      ['산재보험', r.industrial, '보수월액의 ' + r.industrialRate.toFixed(2) + '%', false],
      ['보험료 소계', r.insurance, '사업주 부담분', true],
      ['퇴직급여 충당', severance, input.includeSeverance ? '월 급여의 1/12' : '미포함', false, !input.includeSeverance],
      ['월 총 인건비', total, '급여 + 회사 부담', true]
    ];
    $('emp-breakdown').innerHTML = rows.map(function (row) {
      var cls = row[3] ? ' class="is-total"' : (row[4] ? ' class="is-muted"' : '');
      return '<tr' + cls + '><th scope="row">' + row[0] + '</th><td>' + n0(row[1]) +
        '</td><td class="cell-note">' + row[2] + '</td></tr>';
    }).join('');
  }

  /* ------------------------------------------------------------- 연결 */

  function updateKoreanHints() {
    [].slice.call(document.querySelectorAll('.hint[data-korean-for]')).forEach(function (hint) {
      var el = $(hint.getAttribute('data-korean-for'));
      if (!el) return;
      var v = numFrom(el);
      hint.textContent = v > 0 ? C.formatKorean(v) : '';
    });
  }

  var scheduled = false;
  function renderAll() {
    updateKoreanHints();
    renderPay();
    renderCompare();
    renderEmployer();
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(function () {
      scheduled = false;
      renderAll();
    });
  }

  [].slice.call(document.querySelectorAll('#panel-pay input, #panel-pay select, #panel-cmp2 input, #panel-cmp2 select, #panel-emp input, #panel-emp select')).forEach(function (el) {
    el.addEventListener('input', schedule);
    el.addEventListener('change', schedule);
  });

  // 사용자가 값을 만지면 '예시 값' 안내는 숨깁니다.
  [].slice.call(document.querySelectorAll('[role="tabpanel"]')).forEach(function (panel) {
    var markEdited = function () { panel.classList.add('is-edited'); };
    panel.addEventListener('input', markEdited, { once: true });
    panel.addEventListener('change', markEdited, { once: true });
  });

  /* 초기화 */
  $('pay-reset').addEventListener('click', function () {
    Object.keys(PAY_DEFAULTS).forEach(function (id) {
      var el = $(id);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = PAY_DEFAULTS[id];
      else el.value = PAY_DEFAULTS[id];
      if (el.hasAttribute('data-money')) formatMoneyField(el);
    });
    schedule();
  });

  /* 결과 복사 */
  $('pay-copy').addEventListener('click', function () {
    var r = lastPay;
    if (!r || r.monthlyGross <= 0) return;
    var lines = [
      '[월 실수령액] 연봉 ' + C.formatKorean(r.annualSalary) + ' (식대 ' + C.formatKorean(r.mealAllowance) + ')',
      '월 급여: ' + won(r.monthlyGross),
      '국민연금: ' + won(r.premiums.pension) + ' / 건강보험: ' + won(r.premiums.health) +
        ' / 장기요양: ' + won(r.premiums.ltci) + ' / 고용보험: ' + won(r.premiums.employment),
      '소득세: ' + won(r.monthlyIncomeTax) + ' / 지방소득세: ' + won(r.monthlyLocalTax),
      '월 실수령: ' + won(r.monthlyNet) + ' (연 ' + C.formatKorean(r.annualNet) + ')',
      '— dkdleljh.github.io/tools/salary-calc/'
    ];
    var text = lines.join('\n');
    var button = this;
    var done = function () {
      var old = button.textContent;
      button.textContent = '복사했습니다';
      setTimeout(function () { button.textContent = old; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  });

  function fallbackCopy(text, done) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); done(); } catch (e) { /* 무시 */ }
    document.body.removeChild(area);
  }

  /* 첫 탭 결정 */
  var initial = 0;
  if (location.hash === '#compare' || location.hash === '#cmp2') initial = 1;
  else if (location.hash === '#employer' || location.hash === '#emp') initial = 2;
  selectTab(initial, false);

  moneyFields.forEach(formatMoneyField);
  renderAll();
})();
