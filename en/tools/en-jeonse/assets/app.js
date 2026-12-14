/*!
 * Korea Jeonse Deposit Safety Calculator — screen logic
 * Numbers come from assets/calc.js; this file reads the fields, renders the results
 * and remembers them in localStorage. Nothing is sent anywhere.
 */
(function () {
  'use strict';

  var C = window.JeonseCalcEn;
  if (!C) { return; }

  var KEY = 'zenith:en-jeonse:v1';

  function $(id) { return document.getElementById(id); }
  function setText(id, text) { var el = $(id); if (el) el.textContent = text; }
  function setHTML(id, html) { var el = $(id); if (el) el.innerHTML = html; }
  function readNum(id) { var el = $(id); return el ? C.num(el.value) : 0; }
  function won(n) { return C.formatKRW(n); }
  function pct(v, d) { return C.formatPercent(v, typeof d === 'number' ? d : 1); }

  var DEFAULTS = {
    region: 'capital',
    type: 'apartment',
    price: 400000000,
    senior: 0,
    deposit: 250000000,
    rent: 0,
    months: 24,
    detached: false,
    discount: 0,
    cmpDeposit: 250000000,
    cmpLoan: 180000000,
    cmpRate: 3.5,
    cmpLoanFee: 0.031,
    cmpReturn: 0.13,
    cmpAlt: 3.5,
    cmpWdeposit: 30000000,
    cmpRent: 1100000,
    cmpTax: 15,
    cmpYears: 2,
    tab: 'safety'
  };

  var state = Object.assign({}, DEFAULTS);

  /* ------------------------------------------------------------ storage */

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) { return; }
      var saved = JSON.parse(raw);
      Object.keys(DEFAULTS).forEach(function (key) {
        if (saved[key] === undefined || saved[key] === null) { return; }
        state[key] = typeof DEFAULTS[key] === 'boolean' ? !!saved[key]
          : (typeof DEFAULTS[key] === 'number' ? C.num(saved[key]) : String(saved[key]));
      });
    } catch (e) { /* first visit */ }
  }

  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }

  function syncFields() {
    var map = {
      'hug-region': state.region, 'hug-type': state.type, 'hug-price': state.price,
      'hug-senior': state.senior, 'hug-deposit': state.deposit, 'hug-rent': state.rent,
      'hug-months': state.months, 'hug-discount': state.discount,
      'cmp-deposit': state.cmpDeposit, 'cmp-loan': state.cmpLoan, 'cmp-rate': state.cmpRate,
      'cmp-loanfee': state.cmpLoanFee, 'cmp-return': state.cmpReturn, 'cmp-alt': state.cmpAlt,
      'cmp-wdeposit': state.cmpWdeposit, 'cmp-rent': state.cmpRent, 'cmp-tax': state.cmpTax,
      'cmp-years': state.cmpYears
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (!el) { return; }
      el.value = typeof map[id] === 'number' && map[id] >= 100000
        ? map[id].toLocaleString('en-US') : map[id];
    });
    if ($('hug-detached')) { $('hug-detached').checked = !!state.detached; }
  }

  function readFields() {
    state.region = $('hug-region') ? $('hug-region').value : 'capital';
    state.type = $('hug-type') ? $('hug-type').value : 'apartment';
    state.price = readNum('hug-price');
    state.senior = readNum('hug-senior');
    state.deposit = readNum('hug-deposit');
    state.rent = readNum('hug-rent');
    state.months = readNum('hug-months');
    state.discount = readNum('hug-discount');
    state.detached = !!($('hug-detached') && $('hug-detached').checked);
    state.cmpDeposit = readNum('cmp-deposit');
    state.cmpLoan = readNum('cmp-loan');
    state.cmpRate = readNum('cmp-rate');
    state.cmpLoanFee = readNum('cmp-loanfee');
    state.cmpReturn = readNum('cmp-return');
    state.cmpAlt = readNum('cmp-alt');
    state.cmpWdeposit = readNum('cmp-wdeposit');
    state.cmpRent = readNum('cmp-rent');
    state.cmpTax = readNum('cmp-tax');
    state.cmpYears = readNum('cmp-years');
  }

  /* ------------------------------------------------- 1. deposit safety */

  function renderSafety() {
    var r = C.hugGuarantee({
      region: state.region,
      isApartment: state.type === 'apartment',
      price: state.price,
      seniorDebt: state.senior,
      deposit: state.deposit,
      monthlyRent: state.rent,
      months: state.months,
      discountRate: state.discount,
      detachedMulti: state.detached
    });

    if (state.price <= 0 || state.deposit <= 0) {
      setText('hug-verdict', 'Enter the house price and the deposit');
      setText('hug-sub', 'HUG measures the risk against 90% of the price, so both figures matter.');
      ['hug-ratio', 'hug-limit', 'hug-rate', 'hug-fee', 'hug-monthly'].forEach(function (id) { setText(id, '–'); });
      setHTML('hug-body', '');
      setHTML('hug-problems', '');
      return;
    }

    var ratioText = r.debtRatio === null ? '–' : pct(r.debtRatio);
    if (r.eligible) {
      setText('hug-verdict', 'HUG would guarantee this deposit for ' + won(r.fee));
      setText('hug-sub', 'The deposit plus any senior debt is ' + ratioText
        + ' of the house value, at a premium rate of ' + C.formatPercent(r.rate / 100, 3)
        + ' a year over ' + r.months + ' months — about ' + won(r.monthlyFee) + ' a month.');
    } else {
      setText('hug-verdict', 'HUG would not guarantee this deposit as entered');
      setText('hug-sub', 'The premium shown is what it would cost if the guarantee were issued.');
    }

    setText('hug-ratio', ratioText);
    setText('hug-ratio-note', 'of 90% of the price');
    setText('hug-limit', won(r.limit));
    setText('hug-rate', r.rate === null ? '–' : C.formatPercent(r.rate / 100, 3));
    setText('hug-rate-note', r.surcharge ? 'includes the 10% senior-debt surcharge' : 'a year');
    setText('hug-fee', won(r.fee));
    setText('hug-monthly', won(r.monthlyFee));

    var rows = [
      ['House price (HUG basis)', won(state.price), 'the KB market price or an appraisal'],
      ['House value used', won(r.houseValue), 'price × 90% coverage ratio'],
      ['Senior debt', won(state.senior), 'the landlord\'s mortgage ahead of you'],
      ['Deposit', won(state.deposit), state.rent > 0 ? 'plus rent, converted at 6.5%' : 'the deposit you pay'],
      ['Converted deposit', won(r.convertedDeposit), 'what HUG insures'],
      ['Debt ratio', ratioText, 'senior debt + deposit ÷ house value'],
      ['Guarantee limit', won(r.limit), 'house value − senior debt'],
      ['Premium rate', r.rate === null ? '–' : C.formatPercent(r.rate / 100, 3), 'a year, from the HUG table'],
      ['Premium', won(r.fee), 'for ' + r.months + ' months' + (r.surcharge ? ', +10% surcharge' : '')],
      ['Premium a month', won(r.monthlyFee), 'spread over the lease']
    ];
    setHTML('hug-body', rows.map(function (row) {
      return '<tr><td>' + row[0] + '</td><td>' + row[1] + '</td><td class="muted">' + row[2] + '</td></tr>';
    }).join(''));

    setHTML('hug-problems', r.problems.length
      ? r.problems.map(function (p) { return '<li>' + p + '</li>'; }).join('')
      : '<li>No HUG eligibility problem found on these figures.</li>');
  }

  /* --------------------------------------------- 2. jeonse vs monthly rent */

  function renderCompare() {
    var r = C.jeonseVsWolse({
      jeonseDeposit: state.cmpDeposit,
      loan: state.cmpLoan,
      loanRate: state.cmpRate,
      loanFeeRate: state.cmpLoanFee,
      includeReturn: true,
      returnFeeRate: state.cmpReturn,
      altRate: state.cmpAlt,
      wolseDeposit: state.cmpWdeposit,
      monthlyRent: state.cmpRent,
      taxCreditRate: state.cmpTax,
      years: state.cmpYears
    });

    if (state.cmpDeposit <= 0 && state.cmpWdeposit <= 0 && state.cmpRent <= 0) {
      setText('cmp-verdict', 'Enter the two options to compare them');
      setText('cmp-sub', '');
      setHTML('cmp-body', '');
      setText('cmp-breakeven', '–');
      return;
    }

    var cheaper = r.cheaper === 'jeonse' ? 'Jeonse' : (r.cheaper === 'wolse' ? 'Monthly rent' : 'Neither');
    setText('cmp-verdict', r.cheaper === 'same'
      ? 'The two options cost about the same'
      : cheaper + ' is cheaper by ' + won(Math.abs(r.diffAnnual)) + ' a year');
    setText('cmp-sub', 'Over ' + r.years + (r.years === 1 ? ' year' : ' years') + ' that is '
      + won(Math.abs(r.diffCumulative)) + '. Monthly difference ' + won(Math.abs(r.diffMonthly)) + '.'
      + (r.loanOverflow ? ' The loan is larger than the deposit, so only the deposit was used.' : ''));

    var rows = [
      ['Loan interest', won(r.jeonse.interest), won(0)],
      ['Loan guarantee fee', won(r.jeonse.loanFee), '–'],
      ['Deposit return guarantee', won(r.jeonse.returnFee), '–'],
      ['Monthly rent', '–', won(r.wolse.rent)],
      ['Opportunity cost of own money', won(r.jeonse.opportunity), won(r.wolse.opportunity)],
      ['Rent tax credit', '–', '−' + won(r.wolse.taxCredit)],
      ['<b>Annual cost</b>', '<b>' + won(r.jeonse.total) + '</b>', '<b>' + won(r.wolse.total) + '</b>']
    ];
    setHTML('cmp-body', rows.map(function (row) {
      return '<tr><td>' + row[0] + '</td><td>' + row[1] + '</td><td>' + row[2] + '</td></tr>';
    }).join(''));

    setText('cmp-breakeven', 'Monthly rent of ' + won(r.breakEvenMonthlyRent)
      + ' would make the two options equal, at a ' + won(state.cmpWdeposit) + ' deposit and your settings.');
  }

  function renderAll() {
    renderSafety();
    renderCompare();
    setText('save-state', 'Your numbers are saved in this browser only.');
  }

  /* -------------------------------------------------------------- events */

  function switchTab(tab) {
    state.tab = tab === 'compare' ? 'compare' : 'safety';
    [['tab-safety', 'panel-safety', 'safety'], ['tab-compare', 'panel-compare', 'compare']].forEach(function (p) {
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

  function reset() {
    state = Object.assign({}, DEFAULTS);
    syncFields();
    save();
    renderAll();
    setText('save-state', 'Example values restored.');
  }

  function copyResult() {
    var r = C.hugGuarantee({
      region: state.region,
      isApartment: state.type === 'apartment',
      price: state.price, seniorDebt: state.senior, deposit: state.deposit,
      monthlyRent: state.rent, months: state.months, discountRate: state.discount,
      detachedMulti: state.detached
    });
    var text = [
      'Korea jeonse deposit check',
      'House price: ' + won(state.price),
      'Deposit: ' + won(state.deposit) + (state.rent > 0 ? ' + ' + won(state.rent) + ' a month' : ''),
      'Debt ratio: ' + (r.debtRatio === null ? '–' : pct(r.debtRatio)),
      'HUG premium rate: ' + (r.rate === null ? '–' : C.formatPercent(r.rate / 100, 3)),
      'HUG premium: ' + won(r.fee) + ' for ' + r.months + ' months',
      'Eligible: ' + (r.eligible ? 'yes' : 'no — ' + r.problems.join(' ')),
      'dkdleljh.github.io/en/tools/en-jeonse/'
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
    ['hug-price', 'hug-senior', 'hug-deposit', 'hug-rent', 'hug-months', 'hug-discount',
      'cmp-deposit', 'cmp-loan', 'cmp-rate', 'cmp-loanfee', 'cmp-return', 'cmp-alt',
      'cmp-wdeposit', 'cmp-rent', 'cmp-tax', 'cmp-years'].forEach(function (id) {
      var el = $(id);
      if (!el) { return; }
      el.addEventListener('input', function () { readFields(); save(); renderAll(); });
      el.addEventListener('change', function () { readFields(); save(); renderAll(); });
      el.addEventListener('blur', function () {
        var v = C.num(el.value);
        if (v >= 100000) { el.value = v.toLocaleString('en-US'); }
      });
    });
    ['hug-region', 'hug-type'].forEach(function (id) {
      var el = $(id);
      if (el) { el.addEventListener('change', function () { readFields(); save(); renderAll(); }); }
    });
    if ($('hug-detached')) {
      $('hug-detached').addEventListener('change', function () {
        state.detached = $('hug-detached').checked; save(); renderAll();
      });
    }
    [].slice.call(document.querySelectorAll('.js-tab')).forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
    });
    if ($('btn-reset')) { $('btn-reset').addEventListener('click', reset); }
    if ($('btn-copy')) { $('btn-copy').addEventListener('click', copyResult); }
  }

  load();
  syncFields();
  bind();
  switchTab(state.tab);
  renderAll();
})();
