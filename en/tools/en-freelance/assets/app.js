/*!
 * Korea 3.3% Freelancer Tax Calculator — screen logic
 * Numbers come from assets/calc.js; this file reads the fields, renders the results
 * and remembers them in localStorage. Nothing is sent anywhere.
 */
(function () {
  'use strict';

  var C = window.FreelanceTaxEn;
  if (!C) { return; }

  var KEY = 'zenith:en-freelance:v1';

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
      Object.keys(DEFAULTS).forEach(function (key) {
        if (saved[key] === undefined || saved[key] === null) { return; }
        state[key] = typeof DEFAULTS[key] === 'number' ? C.num(saved[key]) : String(saved[key]);
      });
    } catch (e) { /* first visit */ }
  }

  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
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
    var w = C.withholding(state.invoice);
    var rows = [
      ['Invoice amount', won(w.gross), 'the contract price'],
      ['Income tax 3%', '−' + won(w.incomeTax), 'withheld by the client'],
      ['Local income tax 0.3%', '−' + won(w.localTax), '10% of the income tax'],
      ['Paid to you', won(w.net), 'what arrives, usually within a month']
    ];
    setHTML('fr-invoice-body', rows.map(function (row, i) {
      var total = i === rows.length - 1;
      return '<tr' + (total ? ' class="is-total"' : '') + '><td>' + row[0] + '</td><td class="'
        + (row[1].charAt(0) === '−' ? 'neg' : (total ? 'pos' : '')) + '">' + row[1] + '</td><td class="muted">'
        + row[2] + '</td></tr>';
    }).join(''));

    setText('fr-invoice-verdict', won(w.gross) + ' becomes ' + won(w.net));
    setText('fr-invoice-sub', 'The client withholds ' + won(w.total) + ' — 3.3% — and pays the rest. '
      + 'That withholding is a prepayment of your income tax, not a final tax.');

    var back = C.contractFromNet(state.netWanted);
    setText('fr-net-result', won(back.contract) + ' on the invoice, and ' + won(back.net) + ' in hand');
    setText('fr-net-note', 'To receive ' + won(state.netWanted) + ' net you invoice '
      + won(back.contract) + ', because 3.3% comes off the top: amount ÷ 0.967.');

    var scale = [1000000, 3000000, 5000000, 10000000, 20000000];
    setHTML('fr-scale-body', scale.map(function (g) {
      var r = C.withholding(g);
      return '<tr><td>' + won(r.gross) + '</td><td>' + won(r.total) + '</td><td>' + won(r.net) + '</td></tr>';
    }).join(''));
  }

  /* --------------------------------------------------- 2. yearly tax */

  function renderYear() {
    var r = rates();
    var plan = C.expensePlan({
      income: state.income, mode: state.mode,
      simpleRate: r.simpleRate, overRate: r.overRate, standardRate: r.standardRate,
      mainExpense: state.main, multiple: 0, actualExpense: state.actual
    });
    var full = C.freelancePlan({
      income: state.income, mode: state.mode,
      simpleRate: r.simpleRate, overRate: r.overRate, standardRate: r.standardRate,
      mainExpense: state.main, multiple: 0, actualExpense: state.actual,
      cashExpense: state.cash, dependents: state.deps, children: state.kids,
      propertyPoints: 0
    });

    if (state.income <= 0) {
      setText('fre-verdict', 'Enter your yearly contract income');
      setText('fre-sub', '');
      setHTML('fre-body', '');
      ['fre-business', 'fre-tax', 'fre-withheld', 'fre-refund', 'fre-net'].forEach(function (id) { setText(id, '–'); });
      return;
    }

    var extra = full.extra;
    if (extra > 0) {
      setText('fre-verdict', 'About ' + won(extra) + ' more to pay in May');
      setText('fre-sub', 'The 3.3% withheld during the year comes to ' + won(full.withheld.total)
        + ', but the final tax on ' + won(full.businessIncome)
        + ' of business income is ' + won(full.tax.totalTax) + '.');
    } else {
      setText('fre-verdict', 'About ' + won(-extra) + ' back in May');
      setText('fre-sub', 'The 3.3% withheld during the year comes to ' + won(full.withheld.total)
        + ' and the final tax is ' + won(full.tax.totalTax)
        + ', so the difference is refunded after the May filing.');
    }

    setText('fre-business', won(full.businessIncome));
    setText('fre-business-note', plan.label + ', ' + C.formatPercent(plan.effectiveRate * 100, 1) + ' of income');
    setText('fre-tax', won(full.tax.totalTax));
    setText('fre-tax-note', 'income + local tax after credits');
    setText('fre-withheld', won(full.withheld.total));
    setText('fre-refund', signed(-extra));
    setText('fre-refund-note', 'negative means a refund');
    setText('fre-net', won(full.netAnnual));
    setText('fre-net-note', 'after expenses, insurance and tax');

    var rows = [
      ['Contract income', won(full.income), 'what clients paid you'],
      ['Business expenses (' + plan.label.toLowerCase() + ')', '−' + won(plan.expense), 'deducted for tax, not always spent'],
      ['Business income', won(full.businessIncome), 'income − expenses'],
      ['Basic deduction', '−' + won(full.tax.basicDeduction), state.deps + ' person(s) × ₩1,500,000'],
      ['National Pension deduction', '−' + won(full.tax.pensionDeduction), 'regional pension paid'],
      ['Tax base', won(full.tax.taxBase), 'at ' + C.formatPercent(full.tax.bracket.rate * 100, 0)],
      ['Income tax', won(full.tax.determined), 'after credits'],
      ['Local income tax', won(full.tax.localTax), '10% of the income tax'],
      ['<b>Final tax for the year</b>', '<b>' + won(full.tax.totalTax) + '</b>', 'settled in May'],
      ['3.3% already withheld', '−' + won(full.withheld.total), 'paid by clients through the year'],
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
    renderInvoice();
    renderYear();
    setText('save-state', 'Your numbers are saved in this browser only.');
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
    state = Object.assign({}, DEFAULTS);
    syncFields();
    save();
    switchMode();
    renderAll();
    setText('save-state', 'Example values restored.');
  }

  function copyResult() {
    var full = C.freelancePlan({
      income: state.income, mode: state.mode,
      simpleRate: rates().simpleRate, overRate: rates().overRate, standardRate: rates().standardRate,
      mainExpense: state.main, multiple: 0, actualExpense: state.actual,
      cashExpense: state.cash, dependents: state.deps, children: state.kids
    });
    var w = C.withholding(state.invoice);
    var text = [
      'Korea freelancer tax',
      'Invoice ' + won(w.gross) + ' → ' + won(w.net) + ' after 3.3%',
      'Yearly income ' + won(state.income),
      'Business income ' + won(full.businessIncome),
      'Final tax ' + won(full.tax.totalTax) + ', withheld ' + won(full.withheld.total),
      (full.extra > 0 ? 'To pay in May: ' : 'Refund in May: ') + won(Math.abs(full.extra)),
      'Cash for the year ' + won(full.netAnnual),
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

  load();
  syncFields();
  bind();
  switchMode();
  switchTab(state.tab);
  renderAll();
})();
