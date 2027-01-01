/*!
 * Korea Salary & Take-Home Pay Calculator — screen logic
 * Numbers come from assets/calc.js; this file reads the fields, renders the results
 * and remembers them in localStorage. Nothing is sent anywhere.
 */
(function () {
  'use strict';

  var C = window.SalaryCalcEn;
  if (!C) { return; }

  var KEY = 'zenith:en-salary:v1';

  function $(id) { return document.getElementById(id); }
  function setText(id, text) { var el = $(id); if (el) el.textContent = text; }
  function setHTML(id, html) { var el = $(id); if (el) el.innerHTML = html; }
  function readNum(id) { var el = $(id); return el ? C.num(el.value) : 0; }

  // Money fields are typed without separators and shown with them once the field loses focus.
  function pretty(id) {
    var el = $(id);
    if (!el) { return; }
    var v = C.num(el.value);
    el.value = v ? v.toLocaleString('en-US') : '';
  }

  function money(n) { return C.formatKRW(n); }
  function signed(n) { return (n < 0 ? '−' : '+') + money(Math.abs(n)); }
  function pct(v) { return C.formatPercent(v, 1); }

  var DEFAULTS = {
    salary: 50000000,
    meal: 200000,
    dependents: 1,
    children: 0,
    withholding: '1',
    pensionExempt: false,
    standardCredit: false,
    tab: 'takehome',
    cmpFrom: 50000000,
    cmpTo: 62000000
  };

  var PRESETS = {
    entry: { salary: 32000000, meal: 200000, dependents: 1, children: 0, withholding: '1', pensionExempt: false, standardCredit: false },
    mid: { salary: 50000000, meal: 200000, dependents: 1, children: 0, withholding: '1', pensionExempt: false, standardCredit: false },
    family: { salary: 62000000, meal: 200000, dependents: 4, children: 2, withholding: '1', pensionExempt: false, standardCredit: false },
    senior: { salary: 95000000, meal: 200000, dependents: 2, children: 1, withholding: '1', pensionExempt: false, standardCredit: false }
  };

  var state = JSON.parse(JSON.stringify(DEFAULTS));

  /* ------------------------------------------------------------ storage */

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) { return false; }
      var saved = JSON.parse(raw);
      if (!saved) { return false; }
      Object.keys(DEFAULTS).forEach(function (key) {
        if (saved[key] === undefined || saved[key] === null) { return; }
        state[key] = typeof DEFAULTS[key] === 'boolean' ? !!saved[key] : saved[key];
      });
      return true;
    } catch (e) { return false; }
  }

  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }

  function syncFields() {
    var map = {
      'salary': state.salary,
      'meal': state.meal,
      'dependents': state.dependents,
      'children': state.children,
      'withholding': state.withholding,
      'cmp-from': state.cmpFrom,
      'cmp-to': state.cmpTo
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (el) { el.value = typeof map[id] === 'number' ? map[id].toLocaleString('en-US') : map[id]; }
    });
    if ($('pension-exempt')) { $('pension-exempt').checked = !!state.pensionExempt; }
    if ($('standard-credit')) { $('standard-credit').checked = !!state.standardCredit; }
  }

  function readFields() {
    state.salary = readNum('salary');
    state.meal = readNum('meal');
    state.dependents = Math.min(11, Math.max(1, Math.round(readNum('dependents') || 1)));
    state.children = Math.min(5, Math.max(0, Math.round(readNum('children'))));
    state.withholding = $('withholding') ? $('withholding').value : '1';
    state.pensionExempt = !!( $('pension-exempt') && $('pension-exempt').checked );
    state.standardCredit = !!( $('standard-credit') && $('standard-credit').checked );
    state.cmpFrom = readNum('cmp-from');
    state.cmpTo = readNum('cmp-to');
  }

  function options() {
    return {
      mealAllowance: state.meal,
      dependents: state.dependents,
      children: state.children,
      withholding: C.num(state.withholding),
      pensionExempt: state.pensionExempt,
      standardCredit: state.standardCredit
    };
  }

  /* ---------------------------------------------------------- rendering */

  function renderTakeHome() {
    var o = Object.assign({ annualSalary: state.salary }, options());
    var r = C.takeHome(o);

    if (r.annualSalary <= 0) {
      setText('res-verdict-main', 'Enter an annual salary to begin');
      setText('res-verdict-sub', 'Everything stays in this browser.');
      ['stat-net', 'stat-gross', 'stat-deduction', 'stat-annual-net', 'stat-rate'].forEach(function (id) {
        setText(id, '–');
      });
      setHTML('bd-body', '');
      setText('flat-verdict', 'Enter a salary to compare the 19% flat rate.');
      setHTML('flat-body', '');
      return;
    }

    setText('res-verdict-main', money(r.monthlyNet) + ' in your account each month');
    setText('res-verdict-sub',
      'From ' + money(r.monthlyGross) + ' gross: ' + money(r.premiums.total) + ' of the four insurances, '
      + money(r.monthlyTax) + ' of income tax, ' + pct(r.deductionRate) + ' of gross pay.');

    setText('stat-net', money(r.monthlyNet));
    setText('stat-gross', money(r.monthlyGross));
    setText('stat-deduction', money(r.monthlyDeduction));
    setText('stat-deduction-note', 'insurances + tax, ' + pct(r.deductionRate) + ' of gross');
    setText('stat-annual-net', money(r.annualNet));
    setText('stat-rate', pct(r.effectiveTaxRate));
    setText('stat-rate-note', 'income + local tax ÷ taxable salary');

    var rows = [
      ['Gross monthly pay', r.monthlyGross, 'annual salary ÷ 12'],
      ['Non-taxable meal allowance', -r.mealAllowance, r.mealOverLimit ? 'capped at ₩200,000' : '₩200,000 limit'],
      ['Taxable monthly pay', r.taxableMonthly, 'what insurances are charged on'],
      ['National Pension', -r.premiums.pension, '5% of ' + money(r.premiums.pensionBase)],
      ['Health insurance', -r.premiums.health, '3.595% of taxable pay'],
      ['Long-term care', -r.premiums.ltci, 'about 13.90% of the health premium'],
      ['Employment insurance', -r.premiums.employment, '0.9% of taxable pay'],
      ['Income tax', -r.monthlyIncomeTax, 'annual tax ÷ 12' + (r.withholding !== 1 ? ', ' + Math.round(r.withholding * 100) + '% withholding' : '')],
      ['Local income tax', -r.monthlyLocalTax, '10% of income tax'],
      ['Net monthly pay', r.monthlyNet, 'gross − everything above']
    ];
    setHTML('bd-body', rows.map(function (row) {
      var isTotal = row[0] === 'Net monthly pay';
      var value = row[1];
      var cls = (value > 0 ? 'pos' : (value < 0 ? 'neg' : ''));
      var text = isTotal ? '<b>' + money(value) + '</b>' : money(value);
      return '<tr' + (isTotal ? ' class="is-total"' : '') + '>'
        + '<td>' + row[0] + '</td>'
        + '<td class="' + cls + '">' + text + '</td>'
        + '<td class="muted">' + row[2] + '</td></tr>';
    }).join(''));

    var tax = r.tax;
    setText('bd-note',
      'Taxable income ' + money(tax.earnedIncome) + ' after the labour income deduction, '
      + money(tax.totalIncomeDeduction) + ' of deductions, tax base ' + money(tax.taxBase)
      + ' taxed at ' + pct(tax.bracket.rate) + ', credits ' + money(tax.totalTaxCredit) + '.');

    renderFlat(r);
  }

  function renderFlat(progressive) {
    var o = Object.assign({ annualSalary: state.salary }, options());
    var f = C.compareFlatRate(o);
    var better = f.better;
    var main;
    if (better === 'flat') {
      main = 'The 19% flat rate leaves ' + money(Math.abs(f.diffAnnual)) + ' more a year';
    } else if (better === 'progressive') {
      main = 'The normal progressive tax leaves ' + money(Math.abs(f.diffAnnual)) + ' more a year';
    } else {
      main = 'Both options come out about the same';
    }
    setText('flat-verdict', main);
    setText('flat-note',
      'Progressive: ' + money(f.progressive.annualNet) + ' a year in hand. '
      + '19% flat rate: ' + money(f.flat.annualNet) + '. '
      + (better === 'flat'
        ? 'Your salary is high enough that giving up every deduction still pays.'
        : 'At this salary the deductions and non-taxable meal allowance are worth more than the lower rate.'));

    var salaries = [50000000, 80000000, 120000000, 200000000, 300000000];
    var rows = salaries.map(function (s) {
      var opts = Object.assign({ annualSalary: s }, options());
      var cmp = C.compareFlatRate(opts);
      var win = cmp.better === 'flat' ? '19% flat' : (cmp.better === 'progressive' ? 'Progressive' : 'Same');
      return '<tr>'
        + '<td>' + money(s) + '</td>'
        + '<td>' + money(cmp.progressive.monthlyNet) + '</td>'
        + '<td>' + money(cmp.flat.monthlyNet) + '</td>'
        + '<td>' + win + ' <span class="muted">(' + signed(cmp.diffMonthly) + '/mo)</span></td>'
        + '</tr>';
    });
    setHTML('flat-body', rows.join(''));
  }

  function renderCompare() {
    var from = state.cmpFrom;
    var to = state.cmpTo;
    var r = C.compare(options(), from, to);
    if (from <= 0 || to <= 0) {
      setText('cmp-verdict', 'Enter both offers to compare them');
      setText('cmp-sub', '');
      setHTML('cmp-body', '');
      return;
    }
    var diff = r.monthlyNetDiff;
    setText('cmp-verdict',
      (diff >= 0 ? '+' : '−') + money(Math.abs(diff)) + ' a month from ' + money(from) + ' to ' + money(to));
    setText('cmp-sub',
      'Gross rises ' + money(r.monthlyGrossDiff) + ' a month (' + pct(r.raiseRate) + '). '
      + 'Take-home rises ' + pct(r.netRaiseRate) + ', so ' + pct(r.withheldShare)
      + ' of the raise goes to tax and insurances. Over a year: ' + signed(r.annualNetDiff) + '.');

    var rows = [
      ['Annual salary', money(from), money(to), money(to - from)],
      ['Monthly gross', money(r.a.monthlyGross), money(r.b.monthlyGross), money(r.monthlyGrossDiff)],
      ['Four insurances', money(r.a.premiums.total), money(r.b.premiums.total), money(r.b.premiums.total - r.a.premiums.total)],
      ['Income + local tax', money(r.a.monthlyTax), money(r.b.monthlyTax), money(r.b.monthlyTax - r.a.monthlyTax)],
      ['Take-home a month', money(r.a.monthlyNet), money(r.b.monthlyNet), money(diff)],
      ['Take-home a year', money(r.a.annualNet), money(r.b.annualNet), money(r.annualNetDiff)]
    ];
    setHTML('cmp-body', rows.map(function (row) {
      return '<tr><td>' + row[0] + '</td><td>' + row[1] + '</td><td>' + row[2] + '</td><td>' + row[3] + '</td></tr>';
    }).join(''));

    var target = 300000;
    var need = C.salaryForNetIncrease(options(), from, target);
    setText('cmp-target',
      need.found
        ? 'To add ' + money(target) + ' to your monthly take-home from ' + money(from) + ', you need about '
          + money(need.salary) + ' a year — a ' + pct((need.salary - from) / (from || 1)) + ' raise.'
        : 'No salary within reach adds ' + money(target) + ' a month at this tax level.');
  }

  function renderAll() {
    renderTakeHome();
    renderCompare();
    setText('save-state', 'Your numbers are saved in this browser only.');
  }

  /* -------------------------------------------------------------- events */

  function applyPreset(name) {
    var preset = PRESETS[name];
    if (!preset) { return; }
    Object.keys(preset).forEach(function (key) { state[key] = preset[key]; });
    syncFields();
    save();
    renderAll();
    setText('save-state', 'Example loaded: ' + name + ' salary. Change any field to make it yours.');
  }

  function reset() {
    state = JSON.parse(JSON.stringify(DEFAULTS));
    syncFields();
    save();
    renderAll();
    setText('save-state', 'Example values restored.');
  }

  function copyResult() {
    var o = Object.assign({ annualSalary: state.salary }, options());
    var r = C.takeHome(o);
    var f = C.compareFlatRate(o);
    var lines = [
      'Korea take-home pay — ' + money(state.salary) + ' a year',
      'Monthly gross: ' + money(r.monthlyGross),
      'National Pension: ' + money(r.premiums.pension),
      'Health insurance: ' + money(r.premiums.health),
      'Long-term care: ' + money(r.premiums.ltci),
      'Employment insurance: ' + money(r.premiums.employment),
      'Income tax: ' + money(r.monthlyIncomeTax),
      'Local income tax: ' + money(r.monthlyLocalTax),
      'Net monthly pay: ' + money(r.monthlyNet),
      'Net annual pay: ' + money(r.annualNet),
      '19% flat rate would leave: ' + money(f.flat.monthlyNet) + ' a month',
      'dkdleljh.github.io/en/tools/en-salary/'
    ];
    var text = lines.join('\n');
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

  function switchTab(tab) {
    state.tab = tab === 'compare' ? 'compare' : 'takehome';
    var tabs = [['tab-takehome', 'panel-takehome', 'takehome'], ['tab-compare', 'panel-compare', 'compare']];
    tabs.forEach(function (t) {
      var button = $(t[0]);
      var panel = $(t[1]);
      var active = state.tab === t[2];
      if (button) {
        button.setAttribute('aria-selected', active ? 'true' : 'false');
        button.tabIndex = active ? 0 : -1;
      }
      if (panel) { panel.hidden = !active; }
    });
  }

  function bind() {
    ['salary', 'meal', 'dependents', 'children', 'withholding', 'cmp-from', 'cmp-to'].forEach(function (id) {
      var el = $(id);
      if (!el) { return; }
      el.addEventListener('input', function () { readFields(); save(); renderAll(); });
      el.addEventListener('change', function () { readFields(); save(); renderAll(); });
      el.addEventListener('blur', function () { pretty(id); });
    });
    ['pension-exempt', 'standard-credit'].forEach(function (id) {
      var el = $(id);
      if (el) { el.addEventListener('change', function () { readFields(); save(); renderAll(); }); }
    });
    [].slice.call(document.querySelectorAll('[data-preset]')).forEach(function (btn) {
      btn.addEventListener('click', function () { applyPreset(btn.getAttribute('data-preset')); });
    });
    if ($('btn-reset')) { $('btn-reset').addEventListener('click', reset); }
    if ($('btn-copy')) { $('btn-copy').addEventListener('click', copyResult); }
    if ($('tab-takehome')) { $('tab-takehome').addEventListener('click', function () { switchTab('takehome'); }); }
    if ($('tab-compare')) { $('tab-compare').addEventListener('click', function () { switchTab('compare'); }); }
    [].slice.call(document.querySelectorAll('.js-tab')).forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
    });
  }

  load();
  syncFields();
  bind();
  switchTab(state.tab);
  renderAll();
})();
