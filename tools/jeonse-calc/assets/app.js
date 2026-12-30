/*!
 * 전세 vs 월세 · HUG 보증보험 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.JeonseCalc;
  if (!C) { return; }

  function $(id) { return document.getElementById(id); }

  function numFrom(el) {
    if (!el) return 0;
    return Number(String(el.value).replace(/[^\d.\-]/g, '')) || 0;
  }

  function n0(v) { return Math.round(v).toLocaleString('ko-KR'); }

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
    try { el.setSelectionRange(pos, pos); } catch (e) { /* input type=number 등 */ }
  }

  var moneyFields = [].slice.call(document.querySelectorAll('[data-money]'));
  moneyFields.forEach(function (el) {
    el.addEventListener('input', function () { formatMoneyField(el); });
    el.addEventListener('blur', function () { formatMoneyField(el); });
  });

  /* ------------------------------------------------------------ 탭 전환 */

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
      if (history.replaceState) history.replaceState(null, '', '#' + ['cmp', 'hug', 'loan'][index]);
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

  /* --------------------------------------------------------- 전세 vs 월세 */

  var COMPARE_DEFAULTS = {
    'cmp-jeonse-deposit': '300,000,000',
    'cmp-loan': '200,000,000',
    'cmp-loan-rate': '3.8',
    'cmp-wolse-deposit': '100,000,000',
    'cmp-wolse-rent': '650,000',
    'cmp-tax': '0',
    'cmp-alt-rate': '3.0',
    'cmp-loan-fee': '0.031',
    'cmp-return-fee': '0.107',
    'cmp-years': '2',
    'cmp-include-return': true
  };

  function readCompare() {
    return {
      jeonseDeposit: numFrom($('cmp-jeonse-deposit')),
      loan: numFrom($('cmp-loan')),
      loanRate: numFrom($('cmp-loan-rate')),
      altRate: numFrom($('cmp-alt-rate')),
      loanFeeRate: numFrom($('cmp-loan-fee')),
      includeReturn: $('cmp-include-return').checked,
      returnFeeRate: numFrom($('cmp-return-fee')),
      wolseDeposit: numFrom($('cmp-wolse-deposit')),
      monthlyRent: numFrom($('cmp-wolse-rent')),
      taxCreditRate: numFrom($('cmp-tax')),
      years: numFrom($('cmp-years'))
    };
  }

  var lastCompare = null;

  function renderCompare() {
    var input = readCompare();
    var r = C.jeonseVsWolse(input);
    lastCompare = r;

    var verdict = $('cmp-verdict');
    var main = $('cmp-verdict-main');
    var sub = $('cmp-verdict-sub');
    verdict.className = 'verdict';

    if (r.empty) {
      main.textContent = '값을 입력하면 결과가 나타납니다';
      sub.textContent = '전세보증금과 월세를 입력해 주세요.';
      ['cmp-jeonse-total', 'cmp-jeonse-month', 'cmp-jeonse-equity',
       'cmp-wolse-total', 'cmp-wolse-month', 'cmp-wolse-equity'].forEach(function (id) {
        $(id).textContent = '–';
      });
      $('cmp-jeonse-desc').textContent = '';
      $('cmp-wolse-desc').textContent = '';
      $('cmp-bar-jeonse').style.width = '0%';
      $('cmp-bar-wolse').style.width = '0%';
      $('cmp-breakeven-text').textContent = '보증금과 월세를 입력하면 손익분기 월세를 계산합니다.';
      $('cmp-breakdown').innerHTML = '';
      $('cmp-cumulative').innerHTML = '';
      return;
    }

    var diff = r.diffAnnual;
    var absDiff = Math.abs(diff);
    var years = r.years;

    if (r.cheaper === 'same') {
      verdict.classList.add('is-same');
      main.textContent = '두 선택지의 비용이 거의 같습니다';
      sub.textContent = '연 차이 ' + C.formatKorean(absDiff) + ' · 월 ' + C.formatKorean(absDiff / 12);
    } else if (r.cheaper === 'wolse') {
      verdict.classList.add('is-wolse');
      main.textContent = '월세가 유리합니다';
      sub.textContent = '전세가 연 ' + C.formatKorean(absDiff) + '(월 ' + C.formatKorean(absDiff / 12) +
        ') 더 듭니다 · ' + years + '년 누적 ' + C.formatKorean(r.diffCumulative);
    } else {
      verdict.classList.add('is-jeonse');
      main.textContent = '전세가 유리합니다';
      sub.textContent = '월세가 연 ' + C.formatKorean(absDiff) + '(월 ' + C.formatKorean(absDiff / 12) +
        ') 더 듭니다 · ' + years + '년 누적 ' + C.formatKorean(-r.diffCumulative);
    }

    if (r.loanOverflow) {
      sub.textContent += ' · 대출금이 전세보증금보다 커서 보증금까지만 반영했습니다.';
    }

    var loan = Math.min(input.loan, input.jeonseDeposit);

    $('cmp-jeonse-desc').textContent = '보증금 ' + C.formatKorean(input.jeonseDeposit) +
      (loan > 0 ? ' · 대출 ' + C.formatKorean(loan) : ' · 대출 없음');
    $('cmp-wolse-desc').textContent = '보증금 ' + C.formatKorean(input.wolseDeposit) +
      (input.monthlyRent > 0 ? ' · 월세 ' + C.formatKorean(input.monthlyRent) : '');

    $('cmp-jeonse-total').textContent = n0(r.jeonse.total);
    $('cmp-jeonse-month').textContent = n0(r.jeonse.total / 12);
    $('cmp-jeonse-equity').textContent = C.formatKorean(r.jeonse.equity);

    $('cmp-wolse-total').textContent = n0(r.wolse.total);
    $('cmp-wolse-month').textContent = n0(r.wolse.total / 12);
    $('cmp-wolse-equity').textContent = C.formatKorean(r.wolse.equity);

    var max = Math.max(r.jeonse.total, r.wolse.total, 1);
    $('cmp-bar-jeonse').style.width = (r.jeonse.total / max * 100).toFixed(1) + '%';
    $('cmp-bar-wolse').style.width = (r.wolse.total / max * 100).toFixed(1) + '%';

    var be = r.breakEvenMonthlyRent;
    var beText = '월세 보증금 ' + C.formatKorean(input.wolseDeposit) + '을 그대로 두면, 월세가 ' +
      C.formatKorean(be) + ' 이하일 때 월세가 유리합니다.';
    if (be <= 0) {
      beText = '현재 조건에서는 월세를 0원으로 내도 전세 쪽 비용이 더 적습니다. 대출금리와 보증료를 확인해 보세요.';
    } else if (input.monthlyRent > 0) {
      beText += ' 지금 입력한 월세(' + C.formatKorean(input.monthlyRent) + ')는 ' +
        (input.monthlyRent <= be ? '이 기준보다 낮습니다.' : '이 기준보다 높습니다.');
    }
    $('cmp-breakeven-text').textContent = beText;

    renderBreakdown(r);
    renderCumulative(r);
  }

  function renderBreakdown(r) {
    var j = r.jeonse, w = r.wolse;
    var rows = [
      ['대출 이자', n0(j.interest), '–', false],
      ['전세대출 보증료', n0(j.loanFee), '–', false],
      ['보증금 반환보증료', j.returnFee > 0 ? n0(j.returnFee) : '미포함', '–', j.returnFee <= 0],
      ['보증금 기회비용', n0(j.opportunity), n0(w.opportunity), false],
      ['월세', '–', n0(w.rent), false],
      ['월세 세액공제', '–', w.taxCredit > 0 ? '−' + n0(w.taxCredit) : '–', w.taxCredit <= 0],
      ['합계 (연)', n0(j.total), n0(w.total), false, true],
      ['내 돈 (자기자본)', n0(j.equity), n0(w.equity), true]
    ];
    $('cmp-breakdown').innerHTML = rows.map(function (row) {
      var cls = row[4] ? ' class="is-total"' : (row[3] ? ' class="is-muted"' : '');
      return '<tr' + cls + '><th scope="row">' + row[0] + '</th><td>' + row[1] + '</td><td>' + row[2] + '</td></tr>';
    }).join('');
  }

  function renderCumulative(r) {
    var jTotal = r.jeonse.total * r.years;
    var wTotal = r.wolse.total * r.years;
    var diff = Math.abs(jTotal - wTotal);
    var head = r.cheaper === 'same' ? '차이가 거의 없습니다'
      : (r.cheaper === 'wolse' ? '월세 쪽이 ' + C.formatKorean(diff) + ' 적습니다'
        : '전세 쪽이 ' + C.formatKorean(diff) + ' 적습니다');
    $('cmp-cumulative').innerHTML =
      '<h3>' + r.years + '년 누적</h3>' +
      '<dl>' +
      '<dt>전세</dt><dd>' + C.formatKorean(jTotal) + '</dd>' +
      '<dt>월세</dt><dd>' + C.formatKorean(wTotal) + '</dd>' +
      '<dt>차이</dt><dd>' + head + '</dd>' +
      '</dl>' +
      '<p>매년 같은 조건이 유지된다고 가정한 단순 누적입니다. 월세 인상과 금리 변동은 반영하지 않았습니다.</p>';
  }

  /* ------------------------------------------------------- HUG 보증보험 */

  function readHug() {
    return {
      region: $('hug-region').value,
      isApartment: $('hug-type').value === 'apt',
      price: numFrom($('hug-price')),
      seniorDebt: numFrom($('hug-senior')),
      deposit: numFrom($('hug-deposit')),
      monthlyRent: numFrom($('hug-monthly')),
      months: numFrom($('hug-months')),
      discountRate: numFrom($('hug-discount')),
      detachedMulti: $('hug-detached').checked
    };
  }

  function renderHug() {
    var input = readHug();
    var r = C.hugGuarantee(input);

    var verdict = $('hug-verdict');
    var main = $('hug-verdict-main');
    var sub = $('hug-verdict-sub');
    verdict.className = 'verdict';

    // When the two published denominators disagree, do not issue a verdict.
    var low = input.price * 54 / 100;
    var high = input.price * 60 / 100;
    var conflict = input.price > 0 && input.seniorDebt > low && input.seniorDebt <= high;
    var missing = input.price <= 0 || input.deposit <= 0 || !$('hug-senior').value.trim();
    if (missing) {
      main.textContent = '주택가격·보증금·선순위채권을 입력하세요';
      sub.textContent = '선순위채권이 없으면 0을 입력하세요.';
    } else if (input.detachedMulti) {
      main.textContent = '가입 판단 보류 · 다른 세입자와 공실 자료 필요';
      sub.textContent = '이 계산기는 단독·다중·다가구의 선순위 보증금과 최우선변제금을 구분할 수 없습니다.';
    } else if (conflict) {
      main.textContent = '가입 판단 보류 · 선순위채권 기준 확인 필요';
      sub.textContent = '주택가액의 60%는 ' + C.formatKorean(low) +
        ', 주택가격의 60%는 ' + C.formatKorean(high) + '입니다. 신청일의 적용 기준을 HUG에 확인하세요.';
    } else if (r.eligible) {
      verdict.classList.add('is-good');
      main.textContent = '입력 조건 예시 충족 · 실제 가입은 HUG 심사 필요';
      sub.textContent = '보증한도 ' + C.formatKorean(r.limit) + ' · 예상 보증료 ' + C.formatWon(r.fee) +
        ' (' + r.months + '개월 기준, 월 ' + C.formatKorean(r.monthlyFee) + ')';
    } else {
      verdict.classList.add('is-bad');
      main.textContent = '입력 조건 예시 미충족 · HUG 기준 별도 확인';
      sub.textContent = r.problems[0] + (r.problems.length > 1 ? ' 외 ' + (r.problems.length - 1) + '건' : '');
    }

    var checks = [];
    var cap = r.region === 'capital' ? '수도권 7억원' : '그 외 지역 5억원';
    checks.push({
      ok: r.convertedDeposit <= C.HUG_DEPOSIT_CAP[r.region],
      html: '보증금 ' + C.formatKorean(r.convertedDeposit) + ' — ' + cap + ' 이하' +
        (readHug().monthlyRent > 0 ? ' (전월세전환율 6.5% 환산)' : '')
    });
    checks.push({
      ok: r.houseValue > 0 && r.debtRatio !== null && r.debtRatio <= 1,
      html: '선순위채권 + 보증금 = 주택가액의 ' + (r.debtRatio === null ? '–' : C.formatPercent(r.debtRatio * 100, 1)) +
        ' — 100% 이내'
    });
    checks.push({
      ok: r.houseValue > 0 && input.seniorDebt <= r.houseValue * 0.6,
      html: '선순위채권 ' + C.formatKorean(input.seniorDebt) + ' — 주택가액의 60% 이내'
    });
    // Other tenants and vacant units are not modelled. Do not show pass/fail checks.
    if (input.detachedMulti || conflict || missing) {
      $('hug-checks').replaceChildren();
      ['limit','ratio','rate','fee'].forEach(function (key) { $('hug-' + key).textContent = '–'; });
      ['ratio-tier','rate-note','fee-month','fee-detail'].forEach(function (key) { $('hug-' + key).textContent = ''; });
      return;
    }
    $('hug-checks').innerHTML = checks.map(function (c) {
      return '<li class="' + (c.ok ? 'ok' : 'no') + '">' + c.html + '</li>';
    }).join('');

    $('hug-limit').textContent = C.formatKorean(r.limit);
    $('hug-ratio').textContent = r.debtRatio === null ? '–' : C.formatPercent(r.debtRatio * 100, 1);
    $('hug-ratio-tier').textContent = r.debtRatio === null ? '주택가격을 입력하세요'
      : (r.debtRatio <= 0.7 ? '70% 이하 구간' : (r.debtRatio <= 0.8 ? '80% 이하 구간' : '80% 초과 구간'));

    $('hug-rate').textContent = r.rate === null ? '–' : C.formatPercent(r.rate, 3);
    $('hug-rate-note').textContent = r.rate === null ? '' :
      (input.isApartment ? '아파트' : '아파트 외') + ' · ' +
      (r.convertedDeposit <= 100000000 ? '1억 이하' :
        r.convertedDeposit <= 200000000 ? '2억 이하' :
          r.convertedDeposit <= 500000000 ? '5억 이하' : '5억 초과') + ' 구간';

    $('hug-fee').textContent = C.formatWon(r.fee);
    $('hug-fee-month').textContent = r.months + '개월 · 월 ' + C.formatKorean(r.monthlyFee);

    var detail = '보증금 ' + C.formatKorean(r.convertedDeposit) + ' × ' + C.formatPercent(r.rate === null ? 0 : r.rate, 3) +
      ' × ' + Math.round(r.days) + '일 ÷ 365 = ' + C.formatWon(r.baseFee);
    if (r.surcharge) detail += ' · 선순위채권이 주택가액의 50%를 넘어 10% 할증했습니다.';
    if (r.discountRate > 0) detail += ' · 할인 ' + Math.round(r.discountRate * 100) + '% 적용 후 ' + C.formatWon(r.fee) + '.';
    detail += ' 원 단위 반올림과 할인·할증 적용 순서에 따라 실제 금액과 차이가 날 수 있습니다.';
    $('hug-fee-detail').textContent = detail;
  }

  /* ------------------------------------------------------- 전세대출 이자 */

  function readLoan() {
    return {
      deposit: numFrom($('loan-deposit')),
      loan: numFrom($('loan-amount')),
      rate: numFrom($('loan-rate')),
      months: numFrom($('loan-months')),
      agency: $('loan-agency').value,
      guaranteeRatio: numFrom($('loan-ratio')),
      customRate: numFrom($('loan-custom'))
    };
  }

  function toggleAgency() {
    var agency = $('loan-agency').value;
    $('loan-ratio').closest('.field').hidden = agency !== 'hug';
    $('loan-custom-wrap').hidden = agency !== 'custom';
  }

  function renderLoan() {
    var input = readLoan();
    var r = C.loanCosts(input);

    $('loan-monthly-interest').textContent = C.formatWon(r.monthlyInterest);
    $('loan-total-interest').textContent = C.formatWon(r.totalInterest);
    $('loan-total-interest-note').textContent = r.months + '개월 · ' + C.formatPercent(input.rate, 2) + ' 기준';
    $('loan-fee').textContent = C.formatWon(r.fee);
    $('loan-fee-rate').textContent = r.agency === 'hug'
      ? '대출특약 ' + C.formatPercent(r.feeRatePct, 3)
      : (r.agency === 'hf' ? 'HF 기준 ' + C.formatPercent(r.feeRatePct, 3) : '직접 입력 ' + C.formatPercent(r.feeRatePct, 3));
    $('loan-monthly-burden').textContent = C.formatWon(r.monthlyBurden);

    var baseText = r.agency === 'hug'
      ? '대출금 × 보증비율(' + Math.round(input.guaranteeRatio) + '%) = ' + C.formatWon(r.feeBase)
      : '대출금 ' + C.formatWon(r.loan);
    $('loan-fee-detail').textContent = '보증료 = ' + baseText + ' × ' + C.formatPercent(r.feeRatePct, 3) +
      ' × ' + Math.round(C.daysOfMonths(r.months)) + '일 ÷ 365 = ' + C.formatWon(r.fee) +
      '. 보증기간과 요율은 상품·우대 조건에 따라 달라집니다.';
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
    renderCompare();
    renderHug();
    renderLoan();
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    window.requestAnimationFrame(function () {
      scheduled = false;
      renderAll();
    });
  }

  [].slice.call(document.querySelectorAll('#panel-cmp input, #panel-cmp select, #panel-hug input, #panel-hug select, #panel-loan input, #panel-loan select')).forEach(function (el) {
    el.addEventListener('input', schedule);
    el.addEventListener('change', schedule);
  });

  // 사용자가 값을 만지면 '예시 값' 안내는 숨깁니다.
  [].slice.call(document.querySelectorAll('[role="tabpanel"]')).forEach(function (panel) {
    var markEdited = function () { panel.classList.add('is-edited'); };
    panel.addEventListener('input', markEdited, { once: true });
    panel.addEventListener('change', markEdited, { once: true });
  });

  $('loan-agency').addEventListener('change', function () { toggleAgency(); schedule(); });

  /* 초기화 */
  $('cmp-reset').addEventListener('click', function () {
    Object.keys(COMPARE_DEFAULTS).forEach(function (id) {
      var el = $(id);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = COMPARE_DEFAULTS[id];
      else el.value = COMPARE_DEFAULTS[id];
      if (el.hasAttribute('data-money')) formatMoneyField(el);
    });
    schedule();
  });

  /* 결과 복사 */
  $('cmp-copy').addEventListener('click', function () {
    var r = lastCompare;
    if (!r || r.empty) return;
    var diffLine = r.cheaper === 'same'
      ? '차이: 거의 없음 (연 ' + C.formatWon(Math.abs(r.diffAnnual)) + ')'
      : '차이: ' + (r.cheaper === 'wolse' ? '월세가 ' : '전세가 ') +
        '연 ' + C.formatWon(Math.abs(r.diffAnnual)) + ' (월 ' + C.formatWon(Math.abs(r.diffMonthly)) + ') 유리';
    var lines = [
      '[전세 vs 월세 ' + r.years + '년 비교]',
      '전세: 연 ' + C.formatWon(r.jeonse.total) + ' (월 ' + C.formatWon(r.jeonse.total / 12) + ')',
      '월세: 연 ' + C.formatWon(r.wolse.total) + ' (월 ' + C.formatWon(r.wolse.total / 12) + ')',
      diffLine,
      '손익분기 월세: ' + C.formatWon(r.breakEvenMonthlyRent),
      '— dkdleljh.github.io/tools/jeonse-calc/'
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
  if (location.hash === '#hug') initial = 1;
  else if (location.hash === '#loan') initial = 2;
  selectTab(initial, false);

  moneyFields.forEach(formatMoneyField);
  toggleAgency();
  renderAll();
})();
