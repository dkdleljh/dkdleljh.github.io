/*!
 * Cost-Per-Use Calculator — screen logic
 * The numbers come from assets/calc.js; this file reads the fields, renders the
 * results and remembers them in localStorage. Nothing is sent anywhere.
 */
(function () {
  'use strict';

  var C = window.CostPerUse;
  if (!C) { return; }

  var KEY = 'zenith:cost-per-use:v1';

  function $(id) { return document.getElementById(id); }

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function readNum(el) { return el ? C.num(el.value) : 0; }

  function readText(el, fallback) {
    var value = el && typeof el.value === 'string' ? el.value.trim() : '';
    return value || fallback;
  }

  function m(value, options) { return C.formatMoney(value, state.currency, options); }

  function setText(id, text) {
    var el = $(id);
    if (el) el.textContent = text;
  }

  function setHTML(id, html) {
    var el = $(id);
    if (el) el.innerHTML = html;
  }

  var state = {
    currency: C.DEFAULTS.currency,
    tab: 'solo',
    solo: clone(C.DEFAULTS.solo),
    compare: clone(C.DEFAULTS.compare)
  };

  /* ----------------------------------------------------------- storage */

  function merge(target, source) {
    if (!source) { return; }
    Object.keys(target).forEach(function (key) {
      if (source[key] === undefined || source[key] === null || source[key] === '') { return; }
      target[key] = typeof target[key] === 'number' ? C.num(source[key]) : String(source[key]);
    });
  }

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) { return false; }
      var saved = JSON.parse(raw);
      if (!saved) { return false; }
      if (C.CURRENCIES[saved.currency]) { state.currency = saved.currency; }
      merge(state.solo, saved.solo);
      merge(state.compare, saved.compare);
      if (saved.tab === 'compare') { state.tab = 'compare'; }
      return true;
    } catch (e) {
      return false;
    }
  }

  function save() {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ------------------------------------------------------------- input */

  function syncFields() {
    var map = {
      'currency': state.currency,
      'solo-mode': state.solo.mode,
      'solo-label': state.solo.label,
      'solo-unit': state.solo.unit,
      'solo-price': state.solo.price,
      'solo-resale': state.solo.resale,
      'solo-fee': state.solo.fee,
      'solo-extra': state.solo.extra,
      'solo-uses': state.solo.uses,
      'solo-months': state.solo.months,
      'solo-alt': state.solo.alt,
      'cmp-a-name': state.compare.aName,
      'cmp-a-monthly': state.compare.aMonthly,
      'cmp-a-peruse': state.compare.aPerUse,
      'cmp-b-name': state.compare.bName,
      'cmp-b-monthly': state.compare.bMonthly,
      'cmp-b-peruse': state.compare.bPerUse,
      'cmp-uses': state.compare.uses,
      'cmp-months': state.compare.months
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (el) { el.value = map[id]; }
    });
  }

  function readFields() {
    state.currency = $('currency').value;
    state.solo = {
      mode: $('solo-mode').value,
      label: readText($('solo-label'), 'This purchase'),
      unit: $('solo-unit').value,
      price: readNum($('solo-price')),
      resale: readNum($('solo-resale')),
      fee: readNum($('solo-fee')),
      extra: readNum($('solo-extra')),
      uses: readNum($('solo-uses')),
      months: readNum($('solo-months')),
      alt: readNum($('solo-alt'))
    };
    state.compare = {
      aName: readText($('cmp-a-name'), 'Option A'),
      aMonthly: readNum($('cmp-a-monthly')),
      aPerUse: readNum($('cmp-a-peruse')),
      bName: readText($('cmp-b-name'), 'Option B'),
      bMonthly: readNum($('cmp-b-monthly')),
      bPerUse: readNum($('cmp-b-peruse')),
      uses: readNum($('cmp-uses')),
      months: readNum($('cmp-months'))
    };
  }

  function syncMode() {
    var subscription = state.solo.mode === 'subscription';
    [].slice.call(document.querySelectorAll('.mode-purchase')).forEach(function (el) {
      el.hidden = subscription;
    });
    [].slice.call(document.querySelectorAll('.mode-subscription')).forEach(function (el) {
      el.hidden = !subscription;
    });
  }

  /* ------------------------------------------------------- solo render */

  function soloInput() {
    return {
      mode: state.solo.mode,
      price: state.solo.price,
      resale: state.solo.resale,
      fee: state.solo.fee,
      extra: state.solo.extra,
      uses: state.solo.uses,
      months: state.solo.months,
      alt: state.solo.alt
    };
  }

  function unitMany() { return C.unitWord(state.solo.unit, 2); }

  function unitOne() { return C.unitWord(state.solo.unit, 1); }

  function renderSolo() {
    var r = C.computeSolo(soloInput());
    var units = unitMany();
    var months = r.months;
    var perWeek = r.usesPerMonth / 4.345;
    var verdictMain = 'Enter a price and how often you use it.';
    var verdictSub = '';

    setText('uses-hint', 'About ' + C.formatNumber(perWeek, 1) + ' ' + units + ' a week. Use an honest average, not a good month.');
    setText('solo-cpu-note', 'per ' + unitOne() + ' over ' + C.formatNumber(months, 0) + ' months');
    setText('solo-total-note', 'over ' + C.formatNumber(months, 0) + ' months');
    setText('solo-uses-note', C.formatNumber(r.usesPerMonth, 1) + ' a month × ' + C.formatNumber(months, 0) + ' months');
    setText('solo-breakdown-unit', '(' + state.currency + ')');
    setText('solo-cpu', r.costPerUse === null ? '—' : m(r.costPerUse, { min: state.currency === 'KRW' ? 0 : 2 }));
    setText('solo-total', m(r.totalCost));
    setText('solo-permonth', r.costPerMonth === null ? '—' : m(r.costPerMonth));
    setText('solo-uses-total', C.formatNumber(r.totalUses, r.totalUses < 10 ? 1 : 0));

    if (r.status === 'no-period') {
      verdictMain = 'How long will you keep it?';
      verdictSub = 'The period is what turns a price into a monthly cost and a cost per use.';
    } else if (r.status === 'no-usage') {
      verdictMain = 'How often will you actually use it?';
      verdictSub = 'With no uses there is no cost per use — only the ' + m(r.totalCost) + ' you spend.';
    } else if (r.status === 'free') {
      verdictMain = 'Add a price or a monthly fee to start.';
      verdictSub = 'With no cost entered there is nothing to divide — every ' + unitOne() + ' would be free.';
    } else if (r.status === 'no-reference') {
      verdictMain = m(r.costPerUse) + ' per ' + unitOne() + '.';
      verdictSub = 'That is ' + m(r.totalCost) + ' over ' + C.formatNumber(months, 0) + ' months, or ' + m(r.costPerMonth) + ' a month. Add what a use would cost otherwise to see the break-even.';
    } else if (r.status === 'worth-it') {
      verdictMain = m(r.costPerUse) + ' per ' + unitOne() + ' — cheaper than paying as you go.';
      verdictSub = 'Against ' + m(state.solo.alt) + ' a ' + unitOne() + ', you are ' + m(r.savingsPerUse) + ' ahead on every use — about ' + m(r.savingsTotal) + ' over ' + C.formatNumber(months, 0) + ' months.';
    } else if (r.status === 'not-yet') {
      verdictMain = m(r.costPerUse) + ' per ' + unitOne() + ' — more than ' + m(state.solo.alt) + '.';
      verdictSub = 'Break-even needs ' + C.formatNumber(r.breakEvenUses, r.breakEvenUses < 10 ? 1 : 0) + ' ' + units + ' in total. At ' + C.formatNumber(r.usesPerMonth, 1) + ' a month that takes ' + C.formatNumber(r.breakEvenMonths, 1) + ' months — longer than the ' + C.formatNumber(months, 0) + ' months you planned.';
    }

    setText('solo-verdict-main', verdictMain);
    setText('solo-verdict-sub', verdictSub);

    var verdict = $('solo-verdict');
    if (verdict) {
      verdict.className = 'verdict' +
        (r.status === 'worth-it' ? ' is-good' : '') +
        (r.status === 'not-yet' ? ' is-bad' : '');
    }

    /* break-even callout */
    var beText = '';
    var beNote = '';
    if (r.status === 'no-usage' || r.status === 'no-period') {
      beText = 'Fill in the period and your usage first.';
    } else if (state.solo.alt <= 0) {
      beText = 'Add what one ' + unitOne() + ' would cost otherwise — a drop-in price, a single ticket, a café latte — to see how many uses it takes to break even.';
    } else {
      beText = 'Paying ' + m(state.solo.alt) + ' a ' + unitOne() + ' would cost ' + m(r.altCostTotal) + ' for ' + C.formatNumber(r.totalUses, 0) + ' ' + units + '. Break-even comes at ' + C.formatNumber(r.breakEvenUses, r.breakEvenUses < 10 ? 1 : 0) + ' ' + units +
        (r.breakEvenMonths !== null ? ' — about ' + C.formatNumber(r.breakEvenMonths, 1) + ' months at your pace' : '') + '.';
      if (r.savingsTotal !== null) {
        beNote = r.savingsTotal >= 0
          ? 'By the end you are ' + m(r.savingsTotal) + ' ahead of paying per use.'
          : 'By the end you are ' + m(Math.abs(r.savingsTotal)) + ' short of what paying per use would have cost.';
      }
    }
    setText('solo-breakeven-text', beText);
    setText('solo-breakeven-note', beNote);

    renderBreakdown(r);
    renderSensitivity(r);
  }

  function renderBreakdown(r) {
    var rows = [];
    if (r.mode === 'purchase') {
      if (state.solo.price > 0) {
        rows.push(['Price paid', m(state.solo.price), 'one-time']);
      }
      if (state.solo.resale > 0) {
        rows.push(['Resale value', '−' + m(Math.min(state.solo.resale, state.solo.price)), 'subtracted at the end']);
      }
      if (r.resaleCapped) {
        rows.push(['Resale above price', 'capped at the price', 'resale cannot make the item free']);
      }
    } else {
      rows.push(['Monthly fee', m(r.fees), m(state.solo.fee) + ' × ' + C.formatNumber(r.months, 0) + ' months']);
    }
    if (state.solo.extra > 0) {
      rows.push(['Running costs', m(r.extras), m(state.solo.extra) + ' × ' + C.formatNumber(r.months, 0) + ' months']);
    }
    rows.push(['<b>Total cost</b>', '<b>' + m(r.totalCost) + '</b>', 'over ' + C.formatNumber(r.months, 0) + ' months']);

    setHTML('solo-breakdown-body', rows.map(function (row) {
      return '<tr><td>' + row[0] + '</td><td class="num">' + row[1] + '</td><td class="note">' + row[2] + '</td></tr>';
    }).join(''));
  }

  function renderSensitivity(r) {
    var labels = {
      '0.5': 'Half your estimate',
      '1': 'Your estimate',
      '2': 'Double',
      '3': 'Triple'
    };
    var rows = C.sensitivity(soloInput()).map(function (point) {
      var key = String(point.factor);
      return '<tr' + (point.factor === 1 ? ' class="is-current"' : '') + '>' +
        '<td>' + (labels[key] || C.formatNumber(point.factor, 1) + '×') + ' <span class="muted">(' + C.formatNumber(point.usesPerMonth, 1) + ' ' + unitMany() + '/mo)</span></td>' +
        '<td class="num">' + C.formatNumber(point.totalUses, 0) + '</td>' +
        '<td class="num">' + (point.costPerUse === null ? '—' : m(point.costPerUse)) + '</td>' +
        '</tr>';
    });
    setHTML('solo-sensitivity-body', rows.join(''));
  }

  /* ---------------------------------------------------- compare render */

  function compareInput() {
    return {
      aName: state.compare.aName,
      aMonthly: state.compare.aMonthly,
      aPerUse: state.compare.aPerUse,
      bName: state.compare.bName,
      bMonthly: state.compare.bMonthly,
      bPerUse: state.compare.bPerUse,
      uses: state.compare.uses,
      months: state.compare.months
    };
  }

  function optionDesc(name, monthly, perUse) {
    if (monthly > 0 && perUse > 0) { return name + ' — ' + m(monthly) + '/mo + ' + m(perUse) + ' each'; }
    if (monthly > 0) { return name + ' — ' + m(monthly) + ' a month, nothing per use'; }
    if (perUse > 0) { return name + ' — ' + m(perUse) + ' per use, no monthly fee'; }
    return name + ' — free at every level';
  }

  function renderCompare() {
    var r = C.computeCompare(compareInput());
    var a = state.compare.aName;
    var b = state.compare.bName;

    setText('cmp-a-desc', optionDesc(a, state.compare.aMonthly, state.compare.aPerUse));
    setText('cmp-b-desc', optionDesc(b, state.compare.bMonthly, state.compare.bPerUse));
    setText('cmp-a-cpu', r.perUseA === null ? '—' : m(r.perUseA));
    setText('cmp-b-cpu', r.perUseB === null ? '—' : m(r.perUseB));
    setText('cmp-a-month', m(r.monthlyA));
    setText('cmp-b-month', m(r.monthlyB));
    setText('cmp-a-total', m(r.totalA));
    setText('cmp-b-total', m(r.totalB));
    setText('cmp-table-a', a);
    setText('cmp-table-b', b);

    var main = 'Enter how often you use it.';
    var sub = '';
    if (r.uses <= 0 || r.months <= 0) {
      main = 'Usage and period are needed to compare.';
      sub = 'With no uses, only the fixed monthly fees are left.';
    } else if (r.winner === 'tie') {
      main = 'At ' + C.formatNumber(r.uses, 1) + ' uses a month, the two cost the same.';
      sub = m(r.monthlyA) + ' a month either way.';
    } else {
      var winnerName = r.winner === 'a' ? a : b;
      var loserMonthly = r.winner === 'a' ? r.monthlyB : r.monthlyA;
      var winnerMonthly = r.winner === 'a' ? r.monthlyA : r.monthlyB;
      main = winnerName + ' is cheaper at ' + C.formatNumber(r.uses, 1) + ' uses a month.';
      sub = m(r.monthlySaving) + ' less each month (' + m(winnerMonthly) + ' vs ' + m(loserMonthly) + ') — about ' + m(r.monthlySaving * r.months) + ' over ' + C.formatNumber(r.months, 0) + ' months.';
    }
    setText('cmp-verdict-main', main);
    setText('cmp-verdict-sub', sub);

    var verdict = $('cmp-verdict');
    if (verdict) {
      verdict.className = 'verdict' + (r.winner ? ' is-good' : '');
    }

    var beText;
    var beNote;
    if (r.hasCrossing) {
      var lowName = r.lowUsageWinner === 'a' ? a : b;
      var highName = r.highUsageWinner === 'a' ? a : b;
      beText = 'The two cost the same at ' + C.formatNumber(r.crossing, 2) + ' uses a month.';
      beNote = 'Below that, ' + lowName + ' is cheaper; above it, ' + highName + ' is. At your ' + C.formatNumber(r.uses, 1) + ' uses a month, ' +
        (r.winner === 'tie' ? 'they are level.' : (r.winner === 'a' ? a : b) + ' wins.');
    } else if (r.lowUsageWinner === r.highUsageWinner) {
      var dominant = r.lowUsageWinner === 'a' ? a : b;
      beText = dominant + ' is cheaper at every level of use.';
      beNote = 'One option has both the lower fixed cost and the lower cost per use, so there is no usage at which the other catches up.';
    } else {
      beText = 'There is no crossover in this range.';
      beNote = 'Both options charge the same per use, so the lower monthly fee simply wins.';
    }
    setText('cmp-breakeven-text', beText);
    setText('cmp-breakeven-note', beNote);

    renderCompareTable(r, a, b);
  }

  function renderCompareTable(r, a, b) {
    var ladder = [1, 2, 3, 5, 8, 12, 20, 30];
    if (r.crossing !== null && r.crossing <= 60) { ladder.push(r.crossing); }
    if (r.uses > 0 && r.uses <= 60) { ladder.push(Math.round(r.uses * 10) / 10); }
    ladder = ladder.filter(function (v, i, arr) { return arr.indexOf(v) === i; })
      .sort(function (x, y) { return x - y; })
      .slice(0, 10);

    var rows = ladder.map(function (u) {
      var monthlyA = state.compare.aMonthly + state.compare.aPerUse * u;
      var monthlyB = state.compare.bMonthly + state.compare.bPerUse * u;
      var cheaper;
      if (Math.abs(monthlyA - monthlyB) < 0.005) { cheaper = 'Same'; }
      else { cheaper = monthlyA < monthlyB ? a : b; }
      var classes = [];
      if (r.crossing !== null && Math.abs(u - r.crossing) < 0.05) { classes.push('is-current'); }
      if (Math.abs(u - r.uses) < 0.05 && (r.crossing === null || Math.abs(u - r.crossing) >= 0.05)) { classes.push('is-current'); }
      return '<tr' + (classes.length ? ' class="' + classes.join(' ') + '"' : '') + '>' +
        '<td>' + C.formatNumber(u, u % 1 === 0 ? 0 : 1) + '</td>' +
        '<td class="num">' + m(monthlyA) + '</td>' +
        '<td class="num">' + m(monthlyB) + '</td>' +
        '<td>' + cheaper + '</td>' +
        '</tr>';
    });
    setHTML('cmp-table-body', rows.join(''));
  }

  /* ------------------------------------------------------------ render */

  function renderAll() {
    renderSolo();
    renderCompare();
  }

  /* ------------------------------------------------------------- tabs */

  var TABS = ['solo', 'compare'];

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
      save();
    });
  });

  /* ------------------------------------------------------------ events */

  function onEdit() {
    readFields();
    syncMode();
    renderAll();
    var saved = save();
    setText('save-state', saved
      ? 'Saved in this browser only — nothing is uploaded.'
      : 'This browser is blocking local storage, so your numbers will not be remembered.');
  }

  var inputs = [].slice.call(document.querySelectorAll('#panel-solo input, #panel-solo select, #panel-compare input, #panel-compare select, #currency'));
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
      state.solo = clone(preset.solo);
      syncFields();
      syncMode();
      selectTab('solo', false);
      renderAll();
      save();
      setText('save-state', preset.note + ' Presets load US prices in USD.');
      setText('solo-note', preset.label + ' example loaded — change any field to adjust it.');
    });
  });

  /* reset */
  var soloReset = $('solo-reset');
  if (soloReset) {
    soloReset.addEventListener('click', function () {
      state.solo = clone(C.DEFAULTS.solo);
      syncFields();
      syncMode();
      renderAll();
      save();
      setText('save-state', 'Back to the gym example. Your edits were replaced.');
      setText('solo-note', 'Gym example loaded — change any field to adjust it.');
    });
  }

  var cmpReset = $('cmp-reset');
  if (cmpReset) {
    cmpReset.addEventListener('click', function () {
      state.compare = clone(C.DEFAULTS.compare);
      syncFields();
      renderAll();
      save();
      setText('save-state', 'Back to the membership vs drop-in example.');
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

  var soloCopy = $('solo-copy');
  if (soloCopy) {
    soloCopy.addEventListener('click', function () {
      var r = C.computeSolo(soloInput());
      var units = unitMany();
      var lines = [
        state.solo.label,
        'Cost per ' + unitOne() + ': ' + (r.costPerUse === null ? '—' : m(r.costPerUse)),
        'Total cost: ' + m(r.totalCost) + ' over ' + C.formatNumber(r.months, 0) + ' months',
        'Cost per month: ' + (r.costPerMonth === null ? '—' : m(r.costPerMonth)),
        'Total uses: ' + C.formatNumber(r.totalUses, 0) + ' ' + units,
        r.breakEvenUses === null ? 'Break-even: add a pay-per-use price' : 'Break-even at ' + C.formatNumber(r.breakEvenUses, r.breakEvenUses < 10 ? 1 : 0) + ' ' + units + (r.breakEvenMonths === null ? '' : ' (about ' + C.formatNumber(r.breakEvenMonths, 1) + ' months)'),
        '— dkdleljh.github.io/en/tools/cost-per-use/'
      ];
      copyText(lines.join('\n'), this);
    });
  }

  var cmpCopy = $('cmp-copy');
  if (cmpCopy) {
    cmpCopy.addEventListener('click', function () {
      var r = C.computeCompare(compareInput());
      var lines = [
        state.compare.aName + ': ' + m(r.monthlyA) + '/month, ' + (r.perUseA === null ? '—' : m(r.perUseA)) + ' per use',
        state.compare.bName + ': ' + m(r.monthlyB) + '/month, ' + (r.perUseB === null ? '—' : m(r.perUseB)) + ' per use',
        'At ' + C.formatNumber(r.uses, 1) + ' uses a month over ' + C.formatNumber(r.months, 0) + ' months',
        r.winner === 'tie' ? 'Cost: the same' : 'Cheaper: ' + (r.winner === 'a' ? state.compare.aName : state.compare.bName) + ' by ' + m(r.monthlySaving) + ' a month',
        r.hasCrossing ? 'They cost the same at ' + C.formatNumber(r.crossing, 2) + ' uses a month' : 'No crossover in this range',
        '— dkdleljh.github.io/en/tools/cost-per-use/'
      ];
      copyText(lines.join('\n'), this);
    });
  }

  /* ------------------------------------------------------------- start */

  var restored = load();
  syncFields();
  syncMode();
  selectTab(state.tab, false);
  renderAll();
  setText('save-state', restored
    ? 'Restored from this browser. Edits are saved locally.'
    : 'Example values loaded. Your edits are saved in this browser.');
  setText('solo-note', restored
    ? 'Restored from this browser — change any field to adjust it.'
    : 'Gym example loaded — change any field and the result updates as you type.');
})();
