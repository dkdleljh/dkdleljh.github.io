/*!
 * Loan Refinance Break-Even Calculator — screen logic
 * The numbers come from assets/calc.js; this file reads the fields, renders the
 * results and remembers them in localStorage. Nothing is sent anywhere.
 */
(function () {
  'use strict';

  var C = window.LoanRefinance;
  if (!C) { return; }

  var KEY = 'zenith:loan-refinance:v1';

  function $(id) { return document.getElementById(id); }

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function readNum(el) { return el ? C.num(el.value) : 0; }

  function setText(id, text) {
    var el = $(id);
    if (el) { el.textContent = text; }
  }

  function setHTML(id, html) {
    var el = $(id);
    if (el) { el.innerHTML = html; }
  }

  function m(value, options) { return C.formatMoney(value, state.currency, options); }

  /** Money with an explicit sign, so a loss never looks like a gain. */
  function signed(value) {
    if (value === null || value === undefined || !isFinite(value)) { return '—'; }
    if (value < -0.005) { return '−' + m(Math.abs(value)); }
    return m(value);
  }

  function pct(value) { return C.formatNumber(value, 2) + '%'; }

  function monthsText(months) {
    var n = Math.round(C.num(months));
    var years = Math.floor(n / 12);
    var rest = n % 12;
    if (years && rest) { return years + ' yr ' + rest + ' mo'; }
    if (years) { return years + (years === 1 ? ' year' : ' years'); }
    return n + (n === 1 ? ' month' : ' months');
  }

  function breakEvenText(value) {
    if (value === null || value === undefined) { return 'No break-even'; }
    if (value <= 0) { return 'Immediately'; }
    return 'Month ' + C.formatNumber(value, 0);
  }

  var state = {
    currency: C.DEFAULTS.currency,
    tab: 'main',
    loan: clone(C.DEFAULTS.loan),
    compare: clone(C.DEFAULTS.compare),
    termUnit: C.DEFAULTS.loan.termUnit,
    newTermUnit: C.DEFAULTS.loan.newTermUnit,
    resetUnit: C.DEFAULTS.compare.resetUnit
  };

  /* ----------------------------------------------------------- storage */

  function mergeLoan(target, source) {
    if (!source) { return; }
    Object.keys(target).forEach(function (key) {
      if (source[key] === undefined || source[key] === null || source[key] === '') { return; }
      target[key] = typeof target[key] === 'number' ? C.num(source[key]) : String(source[key]);
    });
    if (['same', 'reset'].indexOf(target.newTermMode) < 0) { target.newTermMode = 'same'; }
    if (['none', 'percent', 'fixed'].indexOf(target.penaltyType) < 0) { target.penaltyType = 'none'; }
    if (['months', 'years'].indexOf(target.termUnit) < 0) { target.termUnit = 'months'; }
    if (['months', 'years'].indexOf(target.newTermUnit) < 0) { target.newTermUnit = 'months'; }
  }

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) { return false; }
      var saved = JSON.parse(raw);
      if (!saved) { return false; }
      if (C.CURRENCIES[saved.currency]) { state.currency = saved.currency; }
      mergeLoan(state.loan, saved.loan);
      if (saved.compare) {
        if (saved.compare.resetValue !== undefined) { state.compare.resetValue = C.num(saved.compare.resetValue); }
        if (['months', 'years'].indexOf(saved.compare.resetUnit) >= 0) { state.compare.resetUnit = saved.compare.resetUnit; }
      }
      if (saved.tab === 'terms') { state.tab = 'terms'; }
      state.termUnit = state.loan.termUnit;
      state.newTermUnit = state.loan.newTermUnit;
      state.resetUnit = state.compare.resetUnit;
      return true;
    } catch (e) {
      return false;
    }
  }

  function save() {
    try {
      window.localStorage.setItem(KEY, JSON.stringify({
        currency: state.currency,
        tab: state.tab,
        loan: state.loan,
        compare: state.compare
      }));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ------------------------------------------------------------- input */

  function syncFields() {
    var map = {
      'currency': state.currency,
      'loan-balance': state.loan.balance,
      'loan-old-rate': state.loan.oldRate,
      'term-value': state.loan.termValue,
      'term-unit': state.loan.termUnit,
      'loan-new-rate': state.loan.newRate,
      'new-term-mode': state.loan.newTermMode,
      'new-term-value': state.loan.newTermValue,
      'new-term-unit': state.loan.newTermUnit,
      'closing-cost': state.loan.closingCost,
      'origination-pct': state.loan.originationPct,
      'penalty-type': state.loan.penaltyType,
      'penalty-value': state.loan.penaltyValue,
      'terms-reset-value': state.compare.resetValue,
      'terms-reset-unit': state.compare.resetUnit
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (el) { el.value = map[id]; }
    });
  }

  function readFields() {
    state.currency = $('currency').value;
    state.loan = {
      balance: readNum($('loan-balance')),
      oldRate: readNum($('loan-old-rate')),
      newRate: readNum($('loan-new-rate')),
      termValue: readNum($('term-value')),
      termUnit: $('term-unit').value,
      newTermMode: $('new-term-mode').value,
      newTermValue: readNum($('new-term-value')),
      newTermUnit: $('new-term-unit').value,
      closingCost: readNum($('closing-cost')),
      originationPct: readNum($('origination-pct')),
      penaltyType: $('penalty-type').value,
      penaltyValue: readNum($('penalty-value'))
    };
    state.compare = {
      resetValue: readNum($('terms-reset-value')),
      resetUnit: $('terms-reset-unit').value
    };
    state.termUnit = state.loan.termUnit;
    state.newTermUnit = state.loan.newTermUnit;
    state.resetUnit = state.compare.resetUnit;
  }

  /** Units convert the number you already typed, so 324 months becomes 27 years. */
  function convertUnits(valueId, unitId, stateKey) {
    var unitEl = $(unitId);
    var valueEl = $(valueId);
    if (!unitEl || !valueEl) { return; }
    var next = unitEl.value;
    var prev = state[stateKey];
    if (next === prev) { return; }
    var value = C.num(valueEl.value);
    if (prev === 'months' && next === 'years') { value = Math.round((value / 12) * 10) / 10; }
    else if (prev === 'years' && next === 'months') { value = Math.round(value * 12); }
    valueEl.value = value;
    state[stateKey] = next;
  }

  function syncVisibility() {
    var reset = state.loan.newTermMode === 'reset';
    [].slice.call(document.querySelectorAll('.mode-reset')).forEach(function (el) {
      el.hidden = !reset;
    });
    var penalty = state.loan.penaltyType !== 'none';
    [].slice.call(document.querySelectorAll('.mode-penalty')).forEach(function (el) {
      el.hidden = !penalty;
    });
    setText('penalty-unit', state.loan.penaltyType === 'fixed' ? 'fixed amount' : '% of balance');
  }

  function loanInput() {
    return {
      balance: state.loan.balance,
      oldRate: state.loan.oldRate,
      newRate: state.loan.newRate,
      termValue: state.loan.termValue,
      termUnit: state.loan.termUnit,
      newTermMode: state.loan.newTermMode,
      newTermValue: state.loan.newTermValue,
      newTermUnit: state.loan.newTermUnit,
      closingCost: state.loan.closingCost,
      originationPct: state.loan.originationPct,
      penaltyType: state.loan.penaltyType,
      penaltyValue: state.loan.penaltyValue
    };
  }

  /* ------------------------------------------------------ main results */

  function verdictCopy(r) {
    var main = '';
    var sub = '';
    var be = r.breakEvenMonth;
    var costs = r.costs.total;

    if (r.balance <= 0) {
      return { main: 'Enter what you still owe to start.', sub: 'The balance is the amount both loans have to repay.' };
    }
    if (r.verdict === 'no-benefit') {
      return {
        main: 'At ' + pct(r.newRate) + ' the new loan is not cheaper than ' + pct(r.oldRate) + '.',
        sub: 'A refinance only pays when the new rate is below the current one. Lower the new APR to see a break-even.'
      };
    }
    if (r.verdict === 'negative') {
      var gap = Math.abs(r.lifetimeNet);
      main = 'This switch does not pay for itself.';
      sub = 'Over ' + monthsText(r.horizon) + ' the new loan ' +
        (r.interestSaved >= 0 ? 'saves ' + m(r.interestSaved) + ' in interest' : 'costs ' + m(Math.abs(r.interestSaved)) + ' more in interest') +
        ' against ' + m(costs) + ' to switch — ' + m(gap) + (r.lifetimeNet >= 0 ? ' short of the cost.' : ' worse off.');
      if (r.termAddedInterest > 1) {
        sub += ' Stretching the term adds ' + m(r.termAddedInterest) + ' of interest on its own.';
      }
      return { main: main, sub: sub };
    }

    var beLabel = be === 0 ? 'straight away' : 'month ' + C.formatNumber(be, 0);
    var keep = 'Over ' + monthsText(r.horizon) + ' you keep ' + m(r.lifetimeNet) + ' after paying ' + m(costs) + ' to switch.';

    if (r.verdict === 'marginal') {
      main = 'The fee is back by ' + beLabel + ', but the gain is thin.';
      sub = keep + ' That is less than the cost of switching itself.';
    } else if (r.verdict === 'strong') {
      main = 'Pays for itself by ' + beLabel + '.';
      sub = keep;
    } else if (r.verdict === 'worth') {
      main = 'Pays for itself by ' + beLabel + '.';
      sub = keep;
    } else if (r.verdict === 'slow') {
      main = 'Pays for itself by ' + beLabel + ' — slow, but it gets there.';
      sub = keep;
    } else {
      main = 'Pays for itself by ' + beLabel + ' — most of the loan away.';
      sub = keep + ' Worth checking how long you expect to stay.';
    }

    if (r.stretch && r.termAddedInterest > 1 && Math.abs(r.termEffect) > 1) {
      sub += ' Of the ' + m(r.paymentDrop) + ' monthly drop, ' + m(Math.abs(r.termEffect)) +
        ' comes from the longer term, which adds ' + m(r.termAddedInterest) + ' of interest by itself.';
    }
    return { main: main, sub: sub };
  }

  function renderMain() {
    var r = C.compute(loanInput());

    setText('term-hint', monthsText(C.monthsOf(state.loan.termValue, state.loan.termUnit)) +
      ' left — ' + C.formatNumber(C.monthsOf(state.loan.termValue, state.loan.termUnit), 0) + ' monthly payments.');
    setText('new-term-hint', state.loan.newTermMode === 'reset'
      ? monthsText(C.monthsOf(state.loan.newTermValue, state.loan.newTermUnit)) +
        ' — ' + (r.termAddedInterest >= 0 ? m(r.termAddedInterest) + ' more interest than staying on the current schedule.' : m(Math.abs(r.termAddedInterest)) + ' less interest than staying on the current schedule.')
      : 'Keeping the remaining term makes the two loans directly comparable.');

    var copy = verdictCopy(r);
    setText('verdict-main', copy.main);
    setText('verdict-sub', copy.sub);

    var verdict = $('verdict');
    if (verdict) {
      verdict.className = 'verdict' +
        (r.verdict === 'strong' || r.verdict === 'worth' ? ' is-good' : '') +
        (r.verdict === 'negative' || r.verdict === 'no-benefit' ? ' is-bad' : '') +
        (r.verdict === 'marginal' || r.verdict === 'slow' || r.verdict === 'long' ? ' is-warn' : '');
    }

    /* monthly payment */
    setText('stat-payment-value', r.paymentDrop >= 0 ? m(r.paymentDrop) : '−' + m(Math.abs(r.paymentDrop)));
    setText('stat-payment-note', r.paymentDrop > 0
      ? 'less each month (' + m(r.old.payment) + ' → ' + m(r.new.payment) + ')'
      : r.paymentDrop < 0
        ? 'more each month (' + m(r.old.payment) + ' → ' + m(r.new.payment) + ')'
        : 'the same payment');

    /* break-even */
    setText('stat-breakeven-value', breakEvenText(r.breakEvenMonth));
    setText('stat-breakeven-note', r.breakEvenMonth === null
      ? 'interest saved never covers the cost'
      : r.breakEvenMonth === 0
        ? 'no cost to switch'
        : 'interest saved to date covers ' + m(r.costs.total));

    /* interest */
    setText('stat-interest-value', signed(r.interestSaved));
    setText('stat-interest-note', 'over ' + monthsText(r.horizon) + ' of both loans');

    /* lifetime net */
    setText('stat-net-value', signed(r.lifetimeNet));
    setText('stat-net-note', r.costs.total > 0 ? 'after ' + m(r.costs.total) + ' to switch' : 'nothing to switch');

    [['stat-payment', r.paymentDrop], ['stat-interest', r.interestSaved], ['stat-net', r.lifetimeNet]].forEach(function (pair) {
      var el = $(pair[0]);
      if (!el) { return; }
      el.className = 'stat' + (pair[1] > 0.005 ? ' is-good' : pair[1] < -0.005 ? ' is-bad' : '');
    });

    /* break-even callout */
    var beText;
    var beNote;
    if (r.breakEvenMonth === null) {
      beText = 'The lower rate never saves enough interest to cover ' + m(r.costs.total) + ' to switch — not within the life of either loan.';
      beNote = 'A larger rate cut, lower costs or a longer time in the loan would change that.';
    } else if (r.breakEvenMonth === 0) {
      beText = 'There is nothing to recover, so the switch is ahead from the first payment.';
      beNote = 'Every month after that adds to the saving.';
    } else {
      beText = 'By month ' + C.formatNumber(r.breakEvenMonth, 0) + ' the lower rate has saved ' + m(r.costs.total) +
        ' in interest — exactly what the switch cost. Every month after that is ahead.';
      beNote = 'Counting the smaller payment alone, the fee would be back in ' +
        (r.paymentBreakEvenMonth === null ? 'more months than the loan has' : C.formatNumber(r.paymentBreakEvenMonth, 0) + ' months') +
        '. Using interest saved is the stricter test, because a longer term also shrinks the payment.';
      if (r.netAt12 !== null && r.horizon >= 36) {
        beNote += ' At 1, 2 and 3 years you are ' + netPhrase(r.netAt12) + ', ' + netPhrase(r.netAt24) + ' and ' + netPhrase(r.netAt36) + '.';
      }
    }
    setText('breakeven-text', beText);
    setText('breakeven-note', beNote);

    renderSummary(r);
    renderYearly(r);
    renderLadder(r);
  }

  function netPhrase(value) {
    if (value === null || value === undefined) { return '—'; }
    if (Math.abs(value) < 0.5) { return 'level'; }
    return (value > 0 ? m(value) + ' ahead' : m(Math.abs(value)) + ' behind');
  }

  function renderSummary(r) {
    setText('summary-unit', '(' + state.currency + ')');
    var rows = [];
    rows.push([
      'Interest rate',
      pct(r.oldRate),
      pct(r.newRate),
      r.rateSpread > 0 ? '−' + C.formatNumber(r.rateSpread, 2, 2) + ' pts' : r.rateSpread < 0 ? '+' + C.formatNumber(Math.abs(r.rateSpread), 2, 2) + ' pts' : 'same'
    ]);
    rows.push([
      'Monthly payment',
      m(r.old.payment),
      m(r.new.payment),
      r.paymentDrop >= 0 ? m(r.paymentDrop) + ' less' : m(Math.abs(r.paymentDrop)) + ' more'
    ]);
    rows.push([
      'Payments left',
      C.formatNumber(r.old.months, 0),
      C.formatNumber(r.new.months, 0),
      r.new.months === r.old.months ? 'same' : (r.new.months > r.old.months ? '+' : '−') + C.formatNumber(Math.abs(r.new.months - r.old.months), 0) + ' months'
    ]);
    rows.push(['Total interest', m(r.old.totalInterest), m(r.new.totalInterest), signed(r.interestSaved) + ' saved']);
    rows.push(['Total paid (principal + interest)', m(r.old.totalPaid), m(r.new.totalPaid), signed(r.old.totalPaid - r.new.totalPaid) + ' less']);
    rows.push([
      'Cost to switch',
      '—',
      m(r.costs.total),
      [r.costs.closing ? 'closing ' + m(r.costs.closing) : '', r.costs.origination ? 'origination ' + m(r.costs.origination) : '', r.costs.penalty ? 'penalty ' + m(r.costs.penalty) : ''].filter(Boolean).join(' · ') || 'nothing'
    ]);
    rows.push(['<b>Net by the end</b>', '—', '<b>' + signed(r.lifetimeNet) + '</b>', 'interest saved − cost to switch']);

    setHTML('summary-body', rows.map(function (row) {
      return '<tr><td>' + row[0] + '</td><td class="num">' + row[1] + '</td><td class="num">' + row[2] + '</td><td class="note">' + row[3] + '</td></tr>';
    }).join(''));
  }

  function renderYearly(r) {
    setText('yearly-unit', '(' + state.currency + ')');
    var rows = r.yearly.filter(function (point) {
      return point.year <= 10 || point.year % 5 === 0 || point.month === r.horizon;
    });
    var be = r.breakEvenMonth;
    setHTML('yearly-body', rows.map(function (point) {
      var crossing = be !== null && be > 0 && be <= point.month && be > point.month - 12;
      return '<tr' + (crossing ? ' class="is-current"' : '') + '>' +
        '<td>Year ' + point.year + '</td>' +
        '<td class="num">' + m(point.oldBalance) + '</td>' +
        '<td class="num">' + m(point.newBalance) + '</td>' +
        '<td class="num">' + signed(point.saved) + '</td>' +
        '<td class="num ' + (point.net >= 0 ? 'pos' : 'neg') + '">' + signed(point.net) + '</td>' +
        '</tr>';
    }).join(''));
  }

  function renderLadder(r) {
    setText('ladder-unit', '(' + state.currency + ')');
    var actual = r.rateSpread;
    setHTML('ladder-body', C.rateLadder(loanInput()).map(function (row) {
      var current = Math.abs(row.delta - actual) < 0.005;
      return '<tr' + (current ? ' class="is-current"' : '') + '>' +
        '<td>−' + C.formatNumber(row.delta, 2) + ' pt</td>' +
        '<td class="num">' + pct(row.newRate) + '</td>' +
        '<td class="num">' + m(row.paymentDrop) + '</td>' +
        '<td class="num">' + breakEvenText(row.breakEvenMonth) + '</td>' +
        '<td class="num ' + (row.lifetimeNet >= 0 ? 'pos' : 'neg') + '">' + signed(row.lifetimeNet) + '</td>' +
        '</tr>';
    }).join(''));
  }

  /* --------------------------------------------------- keep vs reset */

  function renderTerms() {
    var resetMonths = C.monthsOf(state.compare.resetValue, state.compare.resetUnit);
    setText('terms-hint', 'New loan runs ' + monthsText(resetMonths) + ' from today. Keeping the time left means ' +
      monthsText(C.monthsOf(state.loan.termValue, state.loan.termUnit)) + '.');

    var result = C.compareTerms({
      balance: state.loan.balance,
      oldRate: state.loan.oldRate,
      newRate: state.loan.newRate,
      termValue: state.loan.termValue,
      termUnit: state.loan.termUnit,
      closingCost: state.loan.closingCost,
      originationPct: state.loan.originationPct,
      penaltyType: state.loan.penaltyType,
      penaltyValue: state.loan.penaltyValue,
      resetValue: state.compare.resetValue,
      resetUnit: state.compare.resetUnit
    });

    var keep = result.keep;
    var reset = result.reset;
    var main;
    var sub;

    if (keep.newMonths === reset.newMonths) {
      main = 'Both options run the same number of months, so they are the same loan.';
      sub = 'Set the reset term shorter or longer than ' + monthsText(keep.oldMonths) + ' to compare them.';
    } else if (result.best === 'keep') {
      main = 'Keeping the time left leaves you ' + m(keep.lifetimeNet - reset.lifetimeNet) + ' better off.';
      sub = 'The reset payment is ' + m(Math.abs(reset.paymentDrop - keep.paymentDrop)) + ' smaller, but it costs ' +
        m(Math.abs(keep.lifetimeNet - reset.lifetimeNet)) + ' more over the life of the loan.';
    } else {
      main = 'Resetting the term leaves you ' + m(reset.lifetimeNet - keep.lifetimeNet) + ' better off.';
      sub = 'A shorter term raises the payment but cuts the interest: ' + m(keep.new.totalInterest - reset.new.totalInterest) + ' less than keeping it.';
    }
    if (reset.lifetimeNet <= 0) {
      sub += ' The reset option does not cover its own cost by the end.';
    }
    setText('terms-verdict-main', main);
    setText('terms-verdict-sub', sub);

    var verdict = $('terms-verdict');
    if (verdict) {
      verdict.className = 'verdict' + (result.best === 'keep' ? ' is-good' : ' is-warn');
    }

    setText('terms-unit', '(' + state.currency + ')');
    var rows = [
      { key: 'keep', label: 'Keep the time left', r: keep },
      { key: 'reset', label: 'Reset to ' + monthsText(resetMonths), r: reset }
    ];
    setHTML('terms-body', rows.map(function (row) {
      var best = row.key === result.best ? ' class="is-current"' : '';
      return '<tr' + best + '>' +
        '<td>' + row.label + '</td>' +
        '<td class="num">' + m(row.r.new.payment) + '</td>' +
        '<td class="num">' + C.formatNumber(row.r.new.months, 0) + '</td>' +
        '<td class="num">' + m(row.r.new.totalInterest) + '</td>' +
        '<td class="num">' + m(row.r.costs.total) + '</td>' +
        '<td class="num ' + (row.r.lifetimeNet >= 0 ? 'pos' : 'neg') + '">' + signed(row.r.lifetimeNet) + '</td>' +
        '<td class="num">' + breakEvenText(row.r.breakEvenMonth) + '</td>' +
        '</tr>';
    }).join(''));

    setText('terms-note', 'Both columns use the same balance, rates and switching costs. ' +
      'A longer term is not free money: it lowers the payment by adding months of interest at the end.');
  }

  /* ------------------------------------------------------------- tabs */

  var TABS = ['main', 'terms'];

  function selectTab(name, focus) {
    var index = TABS.indexOf(name);
    if (index < 0) { index = 0; }
    TABS.forEach(function (tab, i) {
      var button = $('tab-' + tab);
      var panel = $('panel-' + tab);
      if (!button || !panel) { return; }
      var on = i === index;
      button.setAttribute('aria-selected', on ? 'true' : 'false');
      button.tabIndex = on ? 0 : -1;
      panel.hidden = !on;
      if (on && focus) { button.focus(); }
    });
    state.tab = TABS[index];
  }

  TABS.forEach(function (tab) {
    var button = $('tab-' + tab);
    if (!button) { return; }
    button.addEventListener('click', function () {
      selectTab(tab, false);
      renderAll();
      save();
    });
    button.addEventListener('keydown', function (event) {
      var key = event.key;
      if (key !== 'ArrowRight' && key !== 'ArrowLeft' && key !== 'Home' && key !== 'End') { return; }
      event.preventDefault();
      var current = TABS.indexOf(state.tab);
      var next = current;
      if (key === 'ArrowRight') { next = (current + 1) % TABS.length; }
      if (key === 'ArrowLeft') { next = (current - 1 + TABS.length) % TABS.length; }
      if (key === 'Home') { next = 0; }
      if (key === 'End') { next = TABS.length - 1; }
      selectTab(TABS[next], true);
      renderAll();
      save();
    });
  });

  /* ------------------------------------------------------------ events */

  function renderAll() {
    renderMain();
    renderTerms();
  }

  function onEdit() {
    readFields();
    syncVisibility();
    renderAll();
    var saved = save();
    setText('save-state', saved
      ? 'Saved in this browser only — nothing is uploaded.'
      : 'This browser is blocking local storage, so your numbers will not be remembered.');
  }

  /* Unit selects run first, so the number they convert is read before the state
     picks up the new unit. */
  ['term-unit', 'new-term-unit'].forEach(function (id) {
    var el = $(id);
    if (!el) { return; }
    el.addEventListener('change', function () {
      convertUnits('term-value', 'term-unit', 'termUnit');
      convertUnits('new-term-value', 'new-term-unit', 'newTermUnit');
    });
  });

  var resetUnit = $('terms-reset-unit');
  if (resetUnit) {
    resetUnit.addEventListener('change', function () {
      convertUnits('terms-reset-value', 'terms-reset-unit', 'resetUnit');
    });
  }

  var inputs = [].slice.call(document.querySelectorAll('#panel-main input, #panel-main select, #panel-terms input, #panel-terms select, #currency'));
  inputs.forEach(function (el) {
    el.addEventListener('input', onEdit);
    el.addEventListener('change', onEdit);
  });

  /* presets */
  [].slice.call(document.querySelectorAll('[data-preset]')).forEach(function (button) {
    button.addEventListener('click', function () {
      var key = button.getAttribute('data-preset');
      var preset = C.PRESETS[key];
      if (!preset) { return; }
      state.currency = 'USD';
      state.loan = clone(preset.loan);
      state.compare.resetValue = defaultResetMonths(preset.loan);
      state.compare.resetUnit = 'months';
      syncFields();
      syncVisibility();
      selectTab('main', false);
      renderAll();
      save();
      setText('save-state', preset.note + ' Presets use US figures in USD.');
      setText('example-note', preset.label + ' example loaded — change any field to see the effect.');
    });
  });

  /** The next standard term above what is left, for the keep-vs-reset tab. */
  function defaultResetMonths(loan) {
    if (loan.newTermMode === 'reset' && C.num(loan.newTermValue) > 0) {
      return C.monthsOf(loan.newTermValue, loan.newTermUnit);
    }
    var remaining = C.monthsOf(loan.termValue, loan.termUnit);
    var ladder = [36, 48, 60, 72, 84, 120, 180, 240, 300, 360];
    for (var i = 0; i < ladder.length; i++) {
      if (ladder[i] > remaining) { return ladder[i]; }
    }
    return 360;
  }

  /* reset */
  var resetButton = $('btn-reset');
  if (resetButton) {
    resetButton.addEventListener('click', function () {
      state.loan = clone(C.DEFAULTS.loan);
      state.compare = clone(C.DEFAULTS.compare);
      state.currency = C.DEFAULTS.currency;
      syncFields();
      syncVisibility();
      renderAll();
      save();
      setText('save-state', 'Back to the mortgage example. Your edits were replaced.');
      setText('example-note', 'Mortgage example loaded — change any field to see the effect.');
    });
  }

  /* copy */
  function copyText(text, button) {
    var done = function () {
      var old = button.textContent;
      button.textContent = 'Copied';
      window.setTimeout(function () { button.textContent = old; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, done) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ }
    document.body.removeChild(area);
  }

  var copyButton = $('btn-copy');
  if (copyButton) {
    copyButton.addEventListener('click', function () {
      var r = C.compute(loanInput());
      var lines = [
        'Loan refinance: ' + m(r.balance) + ' at ' + pct(r.oldRate) + ' → ' + pct(r.newRate),
        'Monthly payment: ' + m(r.old.payment) + ' → ' + m(r.new.payment) + ' (' + (r.paymentDrop >= 0 ? m(r.paymentDrop) + ' less' : m(Math.abs(r.paymentDrop)) + ' more') + ')',
        'Cost to switch: ' + m(r.costs.total),
        'Break-even: ' + (r.breakEvenMonth === null ? 'never within the loan' : breakEvenText(r.breakEvenMonth)),
        'Interest saved: ' + signed(r.interestSaved),
        'Net by the end: ' + signed(r.lifetimeNet),
        '— dkdleljh.github.io/en/tools/loan-refinance/'
      ];
      copyText(lines.join('\n'), this);
    });
  }

  /* ------------------------------------------------------------- start */

  var restored = load();
  syncFields();
  syncVisibility();
  selectTab(state.tab, false);
  renderAll();
  setText('save-state', restored
    ? 'Restored from this browser. Edits are saved locally.'
    : 'Example values loaded. Your edits are saved in this browser.');
  setText('example-note', restored
    ? 'Restored from this browser — change any field to see the effect.'
    : 'Mortgage example loaded — change any field and the result updates as you type.');
})();
