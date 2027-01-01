/*!
 * Korea Freelancer Tax Calculator — screen logic
 * Numbers come from assets/calc.js; this file reads the fields, renders the results
 * and remembers them in localStorage. Nothing is sent anywhere.
 */
(function () {
  'use strict';

  var C = window.FreelanceTaxEn;
  if (!C) { return; }

  var KEY = 'zenith:en-freelance:v1';

  // New receipt details deliberately stay in memory.
  var en = !!window.FreelanceTaxEn;
  function t(ko, english) { return en ? english : ko; }
  var types = [
    ['general','일반 인적용역 · 계속·반복','Recurring personal services'],
    ['medical','시행령상 적격 의료보건','Qualifying medical services'],
    ['insurance','독립 보험모집 실적수당','Insurance commissions'],
    ['door','방문판매 실적수당','Door-to-door commissions'],
    ['sponsored','후원방문판매 후원수당','Sponsored sales commissions'],
    ['beverage','음료품 계약배달 판매수당','Beverage route commissions'],
    ['athlete','외국인 직업운동가 · 프로구단 계약','Foreign pro athlete under club contract'],
    ['excluded','원천징수 제외 사업소득','Excluded business receipt'],
    ['noAgent','지급자에게 징수 의무 없음','Payer has no duty'],
    ['review','미확인·비거주자·근로·기타소득','Unsure, nonresident, wage or other income']
  ];
  var options = types.map(function (v) { return '<option value="' + v[0] + '">' + v[en ? 2 : 1] + '</option>'; }).join('');
  var policy = $('pay-policy');
  var payPanels = en ? { wt: 'year' } : { wt: 'withholding', nj: 'sidejob' };
  function today() {
    var day = new Date(Date.now() + 32400000).toISOString().slice(0,10);
    return /^202[67]-/.test(day) ? day : '';
  }
  function defaults(old) {
    $('pay-date').value = old ? '2026-12-31' : today();
    $('pay-kind').value = 'general';
    $('pay-restored').hidden = !old;
  }
  function basis() { return { paymentDate: $('pay-date').value, category: $('pay-kind').value }; }
  function describe(x) {
    var p = C.paymentRule(x);
    return p.paymentDate + ' · ' + types.find(function (v) { return v[0] === x.category; })[en ? 2 : 1] + ' · ' + p.combined + '%';
  }
  function showRate() {
    var p = basis(), example = C.withholding(1000000,p);
    $('pay-rate').textContent = describe(p) + t('  |  100만원 지급 시 ', '  |  ₩1M pays ') + won(example.net);
  }
  function field(key, title) {
    return '<label>' + title + '<input type="text" inputmode="numeric" autocomplete="off" placeholder="—" data-key="' + key + '"></label>';
  }
  function pairHTML(k, title) {
    return '<div class="pay-pair"><b>' + title + '</b><div class="pay-grid">' + field(k+'N',t('소득세','National')) + field(k+'L',t('지방소득세','Local')) + '</div></div>';
  }
  function by(root, key) { return root.querySelector('[data-key="' + key + '"]'); }
  function number(s) {
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s)) throw new RangeError('amount');
    var n = Number(s.replace(/,/g,''));
    if (n > 1000000000000) throw new RangeError('amount');
    return n;
  }
  function pair(root, k) {
    var a = by(root,k+'N').value.trim(), b = by(root,k+'L').value.trim();
    if (!a && !b) return undefined;
    if (!a || !b) throw new RangeError('pair');
    return { incomeTax: number(a), localTax: number(b) };
  }
  function addRow(box) {
    var row = document.createElement('div');
    row.className = 'pay-row';
    row.innerHTML = '<div class="pay-grid"><label>' + t('실제 지급일','Paid on') +
      '<input type="date" min="2026-01-01" max="2027-12-31" data-key="date"></label><label>' +
      t('소득 구분','Category') + '<select data-key="kind">' + options + '</select></label></div>' +
      field('gross',t('세전 지급액','Gross KRW')) + pairHTML('row',t('실제 원천징수액 · 선택','Actual withheld · optional')) +
      '<output></output><button type="button" class="btn-ghost" data-remove>' + t('이 건 삭제','Remove') + '</button>';
    by(row,'date').value = basis().paymentDate;
    by(row,'kind').value = basis().category;
    box.querySelector('.pay-list').appendChild(row);
    by(row,'gross').focus();
  }
  function makeBook(k) {
    var box = $(k+'-book');
    box.innerHTML = '<summary>' + t('지급 건별 계산 · 실제 기납부세액 입력','Itemize payments and enter actual tax credits') + '</summary>' +
      '<p>' + t('하나의 신고 귀속연도에 속한 건만 입력하세요. 지급일은 세율만 정합니다. 단일 추정은 연액을 1회 지급으로 가정합니다. 국세·지방세를 모두 비우면 추정하고 0은 실제 0원으로 반영합니다. 단위는 원입니다.',
      'Use one filing year. Payment dates only select rates. The simple estimate treats revenue as one payment. Leave both tax fields blank for estimates or enter both, including zeros. Amounts in KRW.') + '</p>' +
      '<label>' + t('사업소득 원천징수','Business withholding') + '<select data-key="mode"><option value="simple">' +
      t('기본 지급일·구분 또는 실제 연간 합계','Default rule or actual yearly total') + '</option><option value="rows">' +
      t('건별 입력 · 합계는 연 수입과 일치','Itemize to match annual revenue') + '</option></select></label>' +
      '<div class="pay-simple">' + pairHTML('business',t('사업 원천징수 실액 · 추정 대체','Actual business tax replaces estimate')) + '</div>' +
      '<div class="pay-mixed" hidden><div class="pay-list"></div><button type="button" class="btn-ghost" data-add>' +
      t('＋ 지급 건 추가','＋ Add payment') + '</button></div>' +
      (en ? field('salary','Optional annual salary (taxable KRW)') : '') +
      (k === 'nj' || en ? pairHTML('wage', t('근로 연말정산 후 결정세액 · 월 공제와 중복 금지','Wage tax after year-end adjustment, once only')) : '') +
      pairHTML('other',t('별도 중간예납 등 · 위 금액 제외','Other prepayments only, excluding the above'));
    box.addEventListener('click', function (e) {
      if (e.target.hasAttribute('data-add')) addRow(box);
      else if (e.target.hasAttribute('data-remove')) e.target.closest('.pay-row').remove();
      else return;
      refresh(k);
    });
    box.addEventListener('input', function (e) { if (e.target.tagName !== 'SELECT') refresh(k); });
    box.addEventListener('change', function (e) {
      if (e.target === by(box,'mode')) {
        var mixed = e.target.value === 'rows';
        box.querySelector('.pay-mixed').hidden = !mixed;
        box.querySelector('.pay-simple').hidden = mixed;
        if (mixed && !box.querySelector('.pay-row')) addRow(box);
      }
      if (e.target.tagName === 'SELECT') refresh(k);
    });
  }
  function annual(k) {
    var box = $(k+'-book'), out = {};
    if (by(box,'mode').value === 'rows') {
      var rows = box.querySelectorAll('.pay-row');
      box.querySelectorAll('output').forEach(function (el) { el.textContent = ''; });
      out.payments = Array.from(rows, function (r) {
        var x = { paymentDate: by(r,'date').value, category: by(r,'kind').value,
          gross: number(by(r,'gross').value.trim()), actual: pair(r,'row') };
        var w = C.annualWithholding(x.gross, { payments: [x] });
        r.querySelector('output').textContent = describe(x) + (x.actual ? t(' 실액 ', ' actual ') : t(' 추정 ', ' est. ')) + won(w.total);
        return x;
      });
    } else {
      out = basis();
      out.actualBusiness = pair(box,'business');
    }
    out.otherPaid = pair(box,'other');
    if (k === 'nj') out.actualEmployee = pair(box,'wage');
    return out;
  }
  function explain(k, data, result) {
    var b = result.settlement;
    var src = data.payments ? t('건별 ', 'Itemized ') + data.payments.length + t('건 · 실액 ', ' · actual ') +
      data.payments.filter(function (p) { return p.actual; }).length :
      data.actualBusiness ? t('사업 실액', 'Business actual') : describe(data) + t(' 추정',' estimate');
    var business = result.withheld || result.withheldSide;
    var wage = result.withheldSide ? (data.actualEmployee ? t(' · 근로 실액 ', ' · wage actual ') : t(' · 근로 추정 ', ' · wage estimate ')) + won(b.employee) : '';
    var summary = src + ' ' + won(business.total) + wage + t(' · 별도 예납 ', ' · other ') + won(b.other) +
      t(' | 총 기납부 ', ' | prepaid ') + won(b.total) + t(' (국세 ', ' (national ') + won(b.national) +
      t(' / 지방 ', ' / local ') + won(b.local) + t(') | 정산 국세 ', ') | due national ') + signed(b.nationalDue) +
      t(' / 지방 ', ' / local ') + signed(b.localDue) + t(' (+납부, −환급)', ' (+bill, −refund)');
    $(k+'-audit').textContent = summary;
    return summary;
  }
  function guard(k, run) {
    var id = k === 'inv' ? 'invoice' : k === 'vs' ? 'compare' : payPanels[k];
    var panel = $('panel-' + id), msg = $(k+'-error');
    if ($(k+'-audit')) $(k+'-audit').textContent = '';
    msg.textContent = '';
    panel.classList.remove('pay-error');
    try {
      showRate();
      run();
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      if ($(k+'-audit')) $(k+'-audit').textContent = '';
      var errors = {
        date: t('2026~2027년 유효한 지급일을 입력하세요.','Enter a valid 2026 or 2027 payment date.'),
        scope: t('구분을 확인하세요. 비거주자·조세조약·근로·기타소득은 별도 검토 대상입니다.','Review scope. Nonresidents, treaties, wages and other income need separate rules.'),
        pair: t('국세와 지방세를 모두 입력하세요. 0원도 가능합니다.','Enter both tax fields, including zeros.'),
        sum: t('건별 세전 합계와 연간 사업 수입이 달라요.','Payment sum must equal gross annual business revenue.'),
        cap: t('세금 합계가 지급액 또는 한도를 넘습니다.','Tax exceeds the payment or limit.'),
        mixed: t('지급 건을 추가하세요.','Add at least one payment.'),
        range: t('역산한 계약액이 한도를 넘습니다.','Gross contract exceeds the limit.')
      };
      msg.textContent = errors[e.message] || t('0~1조 원 사이의 정수 금액을 입력하세요.','Enter whole KRW between 0 and 1 trillion.');
      panel.classList.add('pay-error');
      try { C.paymentRule(basis()); } catch (_) { $('pay-rate').textContent = msg.textContent; }
    }
    $(en ? 'btn-copy' : 'wt-copy').disabled = !!document.querySelector('.pay-error');
  }
  function refresh(k) {
    if (en) { save(); renderYear(); }
    else if (k === 'wt') renderWithholding();
    else renderSideJob();
  }
  function resetBooks() {
    defaults(false);
    Object.keys(payPanels).forEach(function (k) {
      var node = $(k+'-book');
      node.replaceWith(node.cloneNode(false));
      $(k+'-book').open = false;
      makeBook(k);
    });
  }
  function initBooks(old) {
    $('pay-kind').innerHTML = options;
    defaults(old);
    if (en && old === 'confirm') {
      $('pay-date').value = '';
      $('pay-restored').textContent = 'Saved base amounts only. Confirm the date, category and credits before reusing results.';
    }
    Object.keys(payPanels).forEach(makeBook);
    policy.addEventListener('change', function () {
      $('pay-restored').hidden = true;
      if (en) save();
      renderAll();
    });
  }

  function $(id) { return document.getElementById(id); }
  function setText(id, text) { var el = $(id); if (el) el.textContent = text; }
  function setHTML(id, html) { var el = $(id); if (el) el.innerHTML = html; }
  function readNum(id) { var el = $(id); return el ? C.num(el.value) : 0; }
  function won(n) { return C.formatKRW(n); }
  function signed(n) { return (n < 0 ? '−' : '+') + won(Math.abs(n)); }

  var DEFAULTS = {
    invoice: 3000000,
    netWanted: 2500000,
    income: 48000000,
    preset: '940926',
    mode: 'simple',
    main: 0,
    actual: 12000000,
    cash: 6000000,
    deps: 1,
    kids: 0,
    tab: 'invoice'
  };

  var state = Object.assign({}, DEFAULTS);

  function presetOf(code) { return C.presetOf(code) || C.EXPENSE_PRESETS[0]; }

  /* ------------------------------------------------------------ storage */

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) { return; }
      var saved = JSON.parse(raw);
      restored = saved.paymentRuleVersion === 2 ? "confirm" : true;
      Object.keys(DEFAULTS).forEach(function (key) {
        if (saved[key] === undefined || saved[key] === null) { return; }
        state[key] = typeof DEFAULTS[key] === 'number' ? C.num(saved[key]) : String(saved[key]);
      });
    } catch (e) { /* first visit */ }
  }

  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(Object.assign({}, JSON.parse(window.localStorage.getItem(KEY) || "{}"), state, { paymentRuleVersion: 2 }))); } catch (e) { /* private mode */ }
  }

  function syncFields() {
    var map = {
      'fr-invoice': state.invoice, 'fr-net-amount': state.netWanted, 'fr-income': state.income,
      'fr-preset': state.preset, 'fr-mode': state.mode, 'fr-main': state.main,
      'fr-actual': state.actual, 'fr-cash': state.cash, 'fr-deps': state.deps, 'fr-kids': state.kids
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (!el) { return; }
      el.value = typeof map[id] === 'number' && map[id] >= 100000 ? map[id].toLocaleString('en-US') : map[id];
    });
  }

  function readFields() {
    state.invoice = readNum('fr-invoice');
    state.netWanted = readNum('fr-net-amount');
    state.income = readNum('fr-income');
    state.preset = $('fr-preset') ? $('fr-preset').value : '940926';
    state.mode = $('fr-mode') ? $('fr-mode').value : 'simple';
    state.main = readNum('fr-main');
    state.actual = readNum('fr-actual');
    state.cash = readNum('fr-cash');
    state.deps = Math.max(1, Math.min(11, Math.round(readNum('fr-deps') || 1)));
    state.kids = Math.max(0, Math.min(5, Math.round(readNum('fr-kids'))));
  }

  function rates() {
    var p = presetOf(state.preset);
    return { simpleRate: p.simple, overRate: p.over, standardRate: p.standard, name: p.name };
  }

  /* ------------------------------------------------- 1. single invoice */

  function renderInvoice() {
    var w = C.withholding(state.invoice, basis());
    var rows = [
      ['Invoice amount', won(w.gross), 'the contract price'],
      ['Income tax', '−' + won(w.incomeTax), 'withheld by the client'],
      ['Local income tax', '−' + won(w.localTax), '10% of the income tax'],
      ['Paid to you', won(w.net), 'what arrives, usually within a month']
    ];
    setHTML('fr-invoice-body', rows.map(function (row, i) {
      var total = i === rows.length - 1;
      return '<tr' + (total ? ' class="is-total"' : '') + '><td>' + row[0] + '</td><td class="'
        + (row[1].charAt(0) === '−' ? 'neg' : (total ? 'pos' : '')) + '">' + row[1] + '</td><td class="muted">'
        + row[2] + '</td></tr>';
    }).join(''));

    setText('fr-invoice-verdict', won(w.gross) + ' becomes ' + won(w.net));
    setText('fr-invoice-sub', 'The client withholds ' + won(w.total) + ' · ' + describe(basis()) + '. '
      + 'That withholding is a prepayment of your income tax, not a final tax.');

    var back = C.contractFromNet(state.netWanted, basis());
    setText('fr-net-result', won(back.contract) + ' on the invoice, and ' + won(back.net) + ' in hand');
    setText('fr-net-note', 'To receive ' + won(state.netWanted) + ' net you invoice '
      + won(back.contract) + ' under ' + describe(basis()) + (back.net !== back.requestedNet ? ' (historical approximation)' : ''));

    var scale = [1000000, 3000000, 5000000, 10000000, 20000000];
    setHTML('fr-scale-body', scale.map(function (g) {
      var r = C.withholding(g, basis());
      return '<tr><td>' + won(r.gross) + '</td><td>' + won(r.total) + '</td><td>' + won(r.net) + '</td></tr>';
    }).join(''));
  }

  /* --------------------------------------------------- 2. yearly tax */

  function renderYear() {
    $('salary-result').textContent = '';
    guard('wt',renderYearValid);
  }
  function renderYearValid() {
    var r = rates();
    var plan = C.expensePlan({
      income: state.income, mode: state.mode,
      simpleRate: r.simpleRate, overRate: r.overRate, standardRate: r.standardRate,
      mainExpense: state.main, multiple: 0, actualExpense: state.actual
    });
    var data = annual('wt');
    var full = C.freelancePlan({
      ...data,
      income: state.income, mode: state.mode,
      simpleRate: r.simpleRate, overRate: r.overRate, standardRate: r.standardRate,
      mainExpense: state.main, multiple: 0, actualExpense: state.actual,
      cashExpense: state.cash, dependents: state.deps, children: state.kids,
      propertyPoints: 0
    });

    explain('wt',data,full);
    var form = $('wt-book');
    var salary = number(by(form,'salary').value.trim() || '0');
    var actualEmployee = pair(form,'wage');
    if (salary || actualEmployee) {
      var mixed = C.sideJobPlan(Object.assign({}, data, {
        salary: salary, sideIncome: state.income, actualEmployee: actualEmployee,
        mode: state.mode, simpleRate: r.simpleRate, overRate: r.overRate, standardRate: r.standardRate,
        mainExpense: state.main, actualExpense: state.actual, dependents: state.deps, children: state.kids
      }));
      var b = mixed.settlement;
      $('salary-result').textContent = 'Combined · final ' + won(mixed.finalTotal) + ' · prepaid ' + won(mixed.prepaid) +
        (actualEmployee ? ' · actual wages tax ' : ' · estimated wages tax ') + won(mixed.prepaidEmployee) +
        ' · national ' + signed(b.nationalDue) + ' · local ' + signed(b.localDue) + ' · balance ' + signed(mixed.diff);
    }
    if (state.income <= 0 && !full.prepaid) {
      setText('fre-verdict', 'Enter your yearly contract income');
      setText('fre-sub', '');
      setHTML('fre-body', '');
      ['fre-business', 'fre-tax', 'fre-withheld', 'fre-refund', 'fre-net'].forEach(function (id) { setText(id, '–'); });
      return;
    }

    var extra = full.extra;
    if (extra > 0) {
      setText('fre-verdict', 'About ' + won(extra) + ' more to pay in May');
      setText('fre-sub', 'Total prepaid tax is ' + won(full.prepaid)
        + ', but the final tax on ' + won(full.businessIncome)
        + ' of business income is ' + won(full.tax.totalTax) + '.');
    } else if (extra === 0) {
      setText('fre-verdict', 'No balance due');
      setText('fre-sub', 'Prepayments match estimated final tax.');
    } else {
      setText('fre-verdict', 'About ' + won(-extra) + ' back in May');
      setText('fre-sub', 'Total prepaid tax is ' + won(full.prepaid)
        + ' and the final tax is ' + won(full.tax.totalTax)
        + ', so the difference is refunded after the May filing.');
    }

    setText('fre-business', won(full.businessIncome));
    setText('fre-business-note', plan.label + ', ' + C.formatPercent(plan.effectiveRate, 1) + ' of income');
    setText('fre-tax', won(full.tax.totalTax));
    setText('fre-tax-note', 'income + local tax after credits');
    setText('fre-withheld', won(full.withheld.total));
    setText('fre-refund', signed(-extra));
    setText('fre-refund-note', '+ refund / − due');
    setText('fre-net', won(full.netAnnual));
    setText('fre-net-note', 'after expenses, insurance and tax');

    var rows = [
      ['Contract income', won(full.income), 'what clients paid you'],
      ['Business expenses (' + plan.label.toLowerCase() + ')', '−' + won(plan.expense), 'deducted for tax, not always spent'],
      ['Business income', won(full.businessIncome), 'income − expenses'],
      ['Basic deduction', '−' + won(full.tax.basicDeduction), state.deps + ' person(s) × ₩1,500,000'],
      ['National Pension deduction', '−' + won(full.tax.pensionDeduction), 'regional pension paid'],
      ['Tax base', won(full.tax.taxBase), 'at ' + C.formatPercent(full.tax.bracket.rate, 0)],
      ['Income tax', won(full.tax.determined), 'after credits'],
      ['Local income tax', won(full.tax.localTax), '10% of the income tax'],
      ['<b>Final tax for the year</b>', '<b>' + won(full.tax.totalTax) + '</b>', 'settled in May'],
      ['Business prepayments', '−' + won(full.prepaid), 'including other credits'],
      [extra > 0 ? 'Still to pay' : 'Refund due', signed(-extra), extra > 0 ? 'in the May filing' : 'from the May filing'],
      ['Regional pension', '−' + won(full.pension.annual), won(full.pension.monthly) + ' a month'],
      ['Regional health + long-term care', '−' + won(full.health.annual), won(full.health.monthly) + ' a month'],
      ['<b>Cash left for the year</b>', '<b>' + won(full.netAnnual) + '</b>', 'after the expenses you actually pay']
    ];
    setHTML('fre-body', rows.map(function (row) {
      var key = row[0].indexOf('<b>') >= 0;
      return '<tr' + (key ? ' class="is-total"' : '') + '><td>' + row[0] + '</td><td>' + row[1]
        + '</td><td class="muted">' + row[2] + '</td></tr>';
    }).join(''));

    var cmp = C.compareEmployment({
      ...basis(),
      grossAnnual: state.income, mealMonthly: 200000,
      dependents: state.deps, children: state.kids
    });
    setText('fre-compare',
      'As an employee on the same ' + won(state.income) + ' gross you would take home '
      + won(cmp.employee.netAnnual + cmp.employee.severanceAccrual) + ' a year including severance accrual; '
      + 'as a freelancer about ' + won(cmp.freelance.netAnnual) + '. '
      + (cmp.netDiff >= 0
        ? 'Freelancing leaves ' + won(cmp.netDiff) + ' more.'
        : 'Employment leaves ' + won(-cmp.netDiff) + ' more, and the employer pays half the insurances.'));

    var p = presetOf(state.preset);
    setText('fre-rates',
      p.name + ': simplified rate ' + p.simple + '% up to ₩40,000,000 and ' + p.over
      + '% above it, standard rate ' + p.standard + '%. The simplified rate needs income under ₩75,000,000.');
  }

  function renderAll() {
    guard('inv',renderInvoice);
    renderYear();
    setText('save-state', 'Base amounts stay in this browser. Confirm dates and tax credits each visit.');
  }

  /* -------------------------------------------------------------- events */

  function switchTab(tab) {
    state.tab = tab === 'year' ? 'year' : 'invoice';
    [['tab-invoice', 'panel-invoice', 'invoice'], ['tab-year', 'panel-year', 'year']].forEach(function (p) {
      var button = $(p[0]);
      var panel = $(p[1]);
      var active = state.tab === p[2];
      if (button) {
        button.setAttribute('aria-selected', active ? 'true' : 'false');
        button.tabIndex = active ? 0 : -1;
      }
      if (panel) { panel.hidden = !active; }
    });
  }

  function switchMode() {
    var mode = state.mode;
    var rows = document.querySelectorAll('.mode-standard');
    [].slice.call(rows).forEach(function (el) { el.hidden = mode === 'simple'; });
    var simple = document.querySelectorAll('.mode-simple');
    [].slice.call(simple).forEach(function (el) { el.hidden = mode !== 'simple'; });
    var actual = document.querySelectorAll('.mode-actual');
    [].slice.call(actual).forEach(function (el) { el.hidden = mode !== 'actual'; });
  }

  function reset() {
    resetBooks();
    state = Object.assign({}, DEFAULTS);
    syncFields();
    save();
    switchMode();
    renderAll();
    setText('save-state', 'Example values restored.');
  }

  function copyResult() {
    if ($('btn-copy').disabled) return;
    var data = annual('wt');
    var full = C.freelancePlan({
      ...data,
      income: state.income, mode: state.mode,
      simpleRate: rates().simpleRate, overRate: rates().overRate, standardRate: rates().standardRate,
      mainExpense: state.main, multiple: 0, actualExpense: state.actual,
      cashExpense: state.cash, dependents: state.deps, children: state.kids
    });
    var w = C.withholding(state.invoice, basis());
    var text = [
      'Korea freelancer tax',
      'Invoice ' + won(w.gross) + ' → ' + won(w.net) + ' · ' + describe(basis()),
      $('fr-net-result').textContent, $('wt-audit').textContent, $('salary-result').textContent,
      'Yearly income ' + won(state.income),
      'Business income ' + won(full.businessIncome),
      'Final tax ' + won(full.tax.totalTax) + ', prepaid ' + won(full.prepaid),
      (full.extra > 0 ? 'To pay in May: ' : 'Refund in May: ') + won(Math.abs(full.extra)),
      'Business-only cash for the year ' + won(full.netAnnual),
      'dkdleljh.github.io/en/tools/en-freelance/'
    ].join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        setText('save-state', 'Result copied to the clipboard.');
      }, function () {
        setText('save-state', 'Copy failed — select the numbers on screen instead.');
      });
    } else {
      setText('save-state', 'Copy is not available in this browser.');
    }
  }

  function bind() {
    ['fr-invoice', 'fr-net-amount', 'fr-income', 'fr-main', 'fr-actual', 'fr-cash', 'fr-deps', 'fr-kids'].forEach(function (id) {
      var el = $(id);
      if (!el) { return; }
      el.addEventListener('input', function () { readFields(); save(); renderAll(); });
      el.addEventListener('change', function () { readFields(); save(); renderAll(); });
      el.addEventListener('blur', function () {
        var v = C.num(el.value);
        if (v >= 100000) { el.value = v.toLocaleString('en-US'); }
      });
    });
    ['fr-preset', 'fr-mode'].forEach(function (id) {
      var el = $(id);
      if (el) {
        el.addEventListener('change', function () {
          readFields(); save(); switchMode(); renderAll();
        });
      }
    });
    [].slice.call(document.querySelectorAll('.js-tab')).forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
    });
    if ($('btn-reset')) { $('btn-reset').addEventListener('click', reset); }
    if ($('btn-copy')) { $('btn-copy').addEventListener('click', copyResult); }
  }

  var restored = false;
  load();
  initBooks(restored);
  syncFields();
  bind();
  switchMode();
  switchTab(state.tab);
  renderAll();
})();
