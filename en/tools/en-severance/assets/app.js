/*!
 * Korea Severance & Leave Pay Calculator — screen logic
 * Numbers come from assets/calc.js; this file reads the fields, renders the results
 * and remembers them in localStorage. Nothing is sent anywhere.
 */
(function () {
  'use strict';

  var C = window.SeveranceCalcEn;
  if (!C) { return; }

  var KEY = 'zenith:en-severance:v1';

  function $(id) { return document.getElementById(id); }
  function setText(id, text) { var el = $(id); if (el) el.textContent = text; }
  function setHTML(id, html) { var el = $(id); if (el) el.innerHTML = html; }
  function readNum(id) { var el = $(id); return el ? C.num(el.value) : 0; }

  function won(n) { return C.formatKRW(n); }

  var DEFAULTS = {
    sevStart: '2021-03-02',
    sevEnd: '2026-12-14',
    lvStart: '2021-03-02',
    lvRef: '2026-12-14',
    weekly: 40,
    wage: 3500000,
    wage3m: 10500000,
    bonus: 0,
    leavePay: 0,
    used: 8,
    manual: '',
    fiveOrMore: true,
    tab: 'severance'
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
        state[key] = typeof DEFAULTS[key] === 'boolean' ? !!saved[key] : String(saved[key]);
      });
    } catch (e) { /* first visit */ }
  }

  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }

  function syncFields() {
    var map = {
      'sev-start': state.sevStart, 'sev-end': state.sevEnd, 'sev-weekly': state.weekly,
      'sev-wage': state.wage, 'sev-3m': state.wage3m, 'sev-bonus': state.bonus,
      'sev-leavepay': state.leavePay,
      'lv-start': state.lvStart, 'lv-ref': state.lvRef, 'lv-weekly': state.weekly,
      'lv-wage': state.wage, 'lv-manual': state.manual, 'lv-used': state.used
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (el) { el.value = map[id]; }
    });
    if ($('lv-five')) { $('lv-five').checked = !!state.fiveOrMore; }
  }

  function readFields() {
    state.sevStart = ($('sev-start') || {}).value || state.sevStart;
    state.sevEnd = ($('sev-end') || {}).value || state.sevEnd;
    state.lvStart = ($('lv-start') || {}).value || state.lvStart;
    state.lvRef = ($('lv-ref') || {}).value || state.lvRef;
    state.weekly = readNum('sev-weekly') || readNum('lv-weekly') || 40;
    state.wage = readNum('sev-wage') || readNum('lv-wage');
    state.wage3m = readNum('sev-3m');
    state.bonus = readNum('sev-bonus');
    state.leavePay = readNum('sev-leavepay');
    state.used = readNum('lv-used');
    state.manual = $('lv-manual') ? $('lv-manual').value : '';
    state.fiveOrMore = $('lv-five') ? $('lv-five').checked : true;
  }

  /* ---------------------------------------------------------- rendering */

  function renderSeverance() {
    var r = C.severancePay({
      startDate: state.sevStart, endDate: state.sevEnd, weeklyHours: state.weekly,
      monthlyOrdinaryWage: state.wage, wage3m: state.wage3m,
      annualBonus: state.bonus, annualLeavePay: state.leavePay
    });

    if (!r.service.valid) {
      setText('sev-verdict', 'Enter a start date and an end date');
      setText('sev-verdict-sub', 'The end date must be on or after the start date.');
      setHTML('sev-body', '');
      ['sev-service', 'sev-daily', 'sev-pay', 'sev-net'].forEach(function (id) { setText(id, '–'); });
      return;
    }

    if (r.eligible) {
      setText('sev-verdict', won(r.pay) + ' of severance pay before tax');
      setText('sev-verdict-sub',
        r.service.label + ' of service at a daily average wage of ' + won(r.dailyApplied)
        + (r.usedOrdinary ? ' (the ordinary wage was higher, so it applies).' : '.')
        + ' After severance income tax: ' + won(r.tax.net) + '.');
    } else {
      setText('sev-verdict', 'No statutory severance pay on these dates');
      setText('sev-verdict-sub', r.reasons.join(' '));
    }

    setText('sev-service', r.service.label);
    setText('sev-service-note', r.service.days + ' days of service');
    setText('sev-daily', won(r.dailyApplied));
    setText('sev-daily-note', r.usedOrdinary ? 'ordinary wage is higher' : 'three-month average');
    setText('sev-pay', won(r.pay));
    setText('sev-net', won(r.tax.net));
    setText('sev-rate', C.formatPercent(r.tax.effectiveRate, 1));
    setText('sev-rate-note', won(r.tax.totalTax) + ' of tax');

    var rows = [
      ['Last three months of wages', won(r.wage3m), 'base pay and allowances paid in that period'],
      ['Share of the annual bonus', won(r.bonusAdd), '3/12 of the year, as the law requires'],
      ['Share of annual leave pay', won(r.leaveAdd), '3/12 of the last year'],
      ['Wage total', won(r.wageTotal), 'the three-month total above'],
      ['Days in the period', String(r.totalDays), 'including the day of leaving'],
      ['Daily average wage', won(r.dailyAverage), 'wage total ÷ days'],
      ['Daily ordinary wage', won(r.dailyOrdinary), 'monthly ordinary wage ÷ ' + r.monthlyHours + ' h × ' + r.dailyHours + ' h'],
      ['Wage applied', won(r.dailyApplied), r.usedOrdinary ? 'the higher of the two' : 'daily average wage'],
      ['Severance pay', won(r.pay), 'avg × 30 days × ' + r.service.days + ' ÷ 365'],
      ['Severance income tax', '−' + won(r.tax.incomeTax), 'after the service-year deduction'],
      ['Local income tax', '−' + won(r.tax.localTax), '10% of the income tax'],
      ['Net severance pay', won(r.tax.net), 'what arrives']
    ];
    setHTML('sev-body', rows.map(function (row, i) {
      var total = i === rows.length - 1;
      return '<tr' + (total ? ' class="is-total"' : '') + '><td>' + row[0] + '</td><td class="'
        + (row[1].charAt(0) === '−' ? 'neg' : (total ? 'pos' : '')) + '">' + row[1] + '</td><td class="muted">'
        + row[2] + '</td></tr>';
    }).join(''));

    setText('sev-tax-note',
      'Service counted as ' + r.taxYears + (r.taxYears === 1 ? ' year' : ' years')
      + ' for tax: ₩' + r.tax.serviceYearDeduction.toLocaleString('en-US') + ' deducted for the years, '
      + 'converted salary ' + won(r.tax.convertedSalary) + ', tax base ' + won(r.tax.taxBase) + '.');
  }

  function renderLeave() {
    var r = C.annualLeavePlan({
      startDate: state.lvStart, endDate: state.lvRef, weeklyHours: state.weekly,
      monthlyOrdinaryWage: state.wage, usedDays: state.used, manualDays: state.manual,
      fiveOrMore: state.fiveOrMore
    });

    if (!r.service.valid) {
      setText('lv-verdict', 'Enter a start date and a reference date');
      setText('lv-verdict-sub', '');
      setHTML('lv-body', '');
      setHTML('lv-grants', '');
      return;
    }

    setText('lv-verdict', r.eligible
      ? won(r.pay) + ' for ' + r.remainingDays + ' unused days'
      : 'No leave pay on these dates');
    setText('lv-verdict-sub', r.eligible
      ? r.remainingDays + ' of ' + r.totalDays + ' days left, at ' + won(r.dailyOrdinary) + ' a day'
        + (r.isAuto ? ' (days counted from the dates).' : ' (days you entered).')
      : r.reasons.join(' '));

    setText('lv-total', String(r.totalDays));
    setText('lv-used-out', String(r.usedDays));
    setText('lv-left', String(r.remainingDays));
    setText('lv-daily', won(r.dailyOrdinary));
    setText('lv-pay', won(r.pay));

    setHTML('lv-grants', r.grants.rows.map(function (row) {
      return '<tr><td>' + row.label + '</td><td class="num">' + row.days + '</td><td class="muted">' + row.basis + '</td></tr>';
    }).join(''));

    setHTML('lv-notes', ''
      + '<li>Annual leave days granted: <b>' + r.autoDays + '</b>. You entered ' + r.totalDays + '.</li>'
      + '<li>Monthly hours: ' + r.monthlyHours + ' h, daily ordinary wage ' + won(r.dailyOrdinary) + '.</li>'
      + '<li>This year\'s entitlement: ' + r.currentYearDays + ' days.</li>'
      + (r.minDailyWage ? '<li>' + r.wageYear + ' minimum for the estimated daily hours: ' + won(r.minDailyWage) + '.</li>' : ''));
  }

  function renderAll() {
    renderSeverance();
    renderLeave();
    setText('save-state', 'Your numbers are saved in this browser only.');
  }

  /* ------------------------------------------------------------- events */

  function switchTab(tab) {
    state.tab = tab === 'leave' ? 'leave' : 'severance';
    var pairs = [['tab-severance', 'panel-severance', 'severance'], ['tab-leave', 'panel-leave', 'leave']];
    pairs.forEach(function (p) {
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
    var r = C.severancePay({
      startDate: state.sevStart, endDate: state.sevEnd, weeklyHours: state.weekly,
      monthlyOrdinaryWage: state.wage, wage3m: state.wage3m,
      annualBonus: state.bonus, annualLeavePay: state.leavePay
    });
    var l = C.annualLeavePlan({
      startDate: state.lvStart, endDate: state.lvRef, weeklyHours: state.weekly,
      monthlyOrdinaryWage: state.wage, usedDays: state.used, manualDays: state.manual,
      fiveOrMore: state.fiveOrMore
    });
    var text = [
      'Korea severance — ' + state.sevStart + ' to ' + state.sevEnd,
      'Service: ' + r.service.label + ' (' + r.service.days + ' days)',
      'Daily average wage: ' + won(r.dailyAverage),
      'Severance pay: ' + won(r.pay),
      'Severance income tax: ' + won(r.tax.totalTax),
      'Net severance: ' + won(r.tax.net),
      'Annual leave: ' + l.totalDays + ' days, ' + l.remainingDays + ' unused',
      'Leave pay: ' + won(l.pay),
      'dkdleljh.github.io/en/tools/en-severance/'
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
    ['sev-start', 'sev-end', 'sev-weekly', 'sev-wage', 'sev-3m', 'sev-bonus', 'sev-leavepay',
      'lv-start', 'lv-ref', 'lv-weekly', 'lv-wage', 'lv-manual', 'lv-used'].forEach(function (id) {
      var el = $(id);
      if (!el) { return; }
      el.addEventListener('input', function () { readFields(); save(); renderAll(); });
      el.addEventListener('change', function () { readFields(); save(); renderAll(); });
    });
    if ($('lv-five')) {
      $('lv-five').addEventListener('change', function () {
        state.fiveOrMore = $('lv-five').checked; save(); renderAll();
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
