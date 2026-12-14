/*!
 * Compound Interest & FIRE Calculator — screen logic
 * Numbers come from assets/calc.js; this file reads the fields, renders the results
 * and remembers them in localStorage. Nothing is sent anywhere.
 */
(function () {
  'use strict';

  var C = window.CompoundFire;
  if (!C) { return; }

  var KEY = 'zenith:compound-fire:v1';

  function $(id) { return document.getElementById(id); }
  function setText(id, text) { var el = $(id); if (el) el.textContent = text; }
  function setHTML(id, html) { var el = $(id); if (el) el.innerHTML = html; }
  function readNum(id) { var el = $(id); return el ? C.num(el.value) : 0; }

  var state = JSON.parse(JSON.stringify(C.DEFAULTS));

  function money(value) { return C.formatMoney(value, state.currency, { max: 0 }); }

  // Tables get compact figures ($2.40M) so five-figure columns fit a phone; the
  // stat cards above carry the exact numbers.
  function compact(value) {
    var symbol = (C.CURRENCIES[state.currency] || C.CURRENCIES.USD).symbol;
    var v = C.num(value);
    if (Math.abs(v) >= 1000000) { return symbol + (v / 1000000).toFixed(2) + 'M'; }
    if (Math.abs(v) >= 10000) { return symbol + Math.round(v / 1000) + 'k'; }
    return symbol + Math.round(v).toLocaleString('en-US');
  }

  /* ------------------------------------------------------------ storage */

  function load() {
    try {
      var raw = window.localStorage.getItem(KEY);
      if (!raw) { return; }
      var saved = JSON.parse(raw);
      Object.keys(C.DEFAULTS).forEach(function (key) {
        if (saved[key] === undefined || saved[key] === null) { return; }
        state[key] = key === 'currency' ? String(saved[key]) : C.num(saved[key]);
      });
    } catch (e) { /* first visit */ }
  }

  function save() {
    try { window.localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ }
  }

  function syncFields() {
    var map = {
      'cf-currency': state.currency,
      'cf-age': state.age,
      'cf-retire': state.retireAge,
      'cf-current': state.current,
      'cf-monthly': state.monthly,
      'cf-return': state.returnRate,
      'cf-inflation': state.inflation,
      'cf-spending': state.spending,
      'cf-swr': state.swr
    };
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (!el) { return; }
      el.value = typeof map[id] === 'number' && map[id] >= 10000 ? map[id].toLocaleString('en-US') : map[id];
    });
  }

  function readFields() {
    state.currency = $('cf-currency') ? $('cf-currency').value : 'USD';
    state.age = clampNum(readNum('cf-age'), 15, 90);
    state.retireAge = clampNum(readNum('cf-retire'), state.age, 95);
    state.current = Math.max(0, readNum('cf-current'));
    state.monthly = Math.max(0, readNum('cf-monthly'));
    state.returnRate = clampNum(readNum('cf-return'), -5, 20);
    state.inflation = clampNum(readNum('cf-inflation'), 0, 15);
    state.spending = Math.max(0, readNum('cf-spending'));
    state.swr = clampNum(readNum('cf-swr'), 1, 12);
  }

  function clampNum(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /* ---------------------------------------------------------- rendering */

  function render() {
    var r = C.compute(state);

    if (r.fireToday === null || r.spending <= 0) {
      setText('fire-verdict', 'Enter your yearly spending to set a target');
      setText('fire-sub', 'The FIRE number is spending ÷ safe withdrawal rate.');
      ['fire-number', 'fire-balance', 'fire-safe', 'fire-age', 'fire-progress'].forEach(function (id) { setText(id, '–'); });
      setHTML('fire-body', '');
      setHTML('fire-sens-body', '');
      setText('fire-coast', '–');
      return;
    }

    var verdict;
    if (r.status === 'already') {
      verdict = 'The pot already covers your spending';
    } else if (r.status === 'never') {
      verdict = 'With no contributions and no growth this target is never reached';
    } else {
      verdict = 'Financially independent at about ' + C.formatNumber(r.fiAge, 1) + ' — in '
        + C.formatNumber(r.fiYears, 1) + ' years';
      if (r.fiAge < r.retireAge) {
        verdict += ', ' + C.formatNumber(r.retireAge - r.fiAge, 1) + ' years before your planned ' + r.retireAge;
      }
    }
    setText('fire-verdict', verdict);
    setText('fire-sub',
      'Your ' + money(r.current) + ' plus ' + money(r.monthly) + ' a month at ' + C.formatNumber(r.returnRate, 1)
      + '% reaches ' + money(r.balanceAtRetirement) + ' by ' + r.retireAge + ' — '
      + money(r.realAtRetirement) + ' in today\'s money, against a target of ' + money(r.fireAtRetirement)
      + ' at that date.');

    setText('fire-number', money(r.fireToday));
    setText('fire-number-note', C.formatNumber(r.swr * 100, 1) + '% of it a year');
    setText('fire-balance', money(r.balanceAtRetirement));
    setText('fire-balance-note', 'at ' + r.retireAge + ', nominal');
    setText('fire-safe', money(r.safeMonthly) + '/mo');
    setText('fire-safe-note', money(r.safeMonthlyReal) + ' in today\'s money');
    setText('fire-age', r.fiAge === null ? '–' : C.formatNumber(r.fiAge, 1));
    setText('fire-age-note', r.fiYears === null ? 'not reached' : C.formatNumber(r.fiYears, 1) + ' years from now');
    setText('fire-progress', C.formatNumber(Math.min(100, r.progress * 100), 1) + '%');
    setText('fire-progress-note', 'of the target saved today');

    var meter = $('fire-meter');
    if (meter) {
      var width = Math.max(1.5, Math.min(100, r.progress * 100));
      meter.style.width = width.toFixed(1) + '%';
    }

    // Projection: every five years, plus the retirement year itself.
    var picks = [];
    r.rows.forEach(function (row) {
      if (row.year % 5 === 0 || row.year === r.rows.length - 1) { picks.push(row); }
    });
    setHTML('fire-body', picks.map(function (row) {
      var target = r.fireToday * Math.pow(1 + r.inflation / 100, row.year);
      var share = target > 0 ? row.balance / target : 0;
      return '<tr><td>' + row.age + '</td>'
        + '<td>' + compact(row.balance) + '</td>'
        + '<td>' + compact(row.real) + '</td>'
        + '<td>' + C.formatNumber(share * 100, 0) + '%</td></tr>';
    }).join(''));

    setText('fire-coast',
      r.coast === null ? '–'
        : money(r.coast) + ' today would grow into the target by ' + r.retireAge
          + ' with no further contributions'
          + (r.coastGap > 0 ? ' — you are ' + money(r.coastGap) + ' short of that line.' : ' — you are already past it.'));

    setHTML('fire-sens-body', r.sensitivity.map(function (s) {
      var current = Math.abs(s.rate - r.returnRate) < 0.01;
      return '<tr' + (current ? ' class="is-total"' : '') + '>'
        + '<td>' + C.formatNumber(s.rate, 1) + '%</td>'
        + '<td>' + compact(s.balance) + '</td>'
        + '<td>' + compact(s.real) + '</td>'
        + '<td>' + compact(s.safeMonthly) + '</td></tr>';
    }).join(''));

    setText('fire-summary',
      'Contributions ' + money(r.contributedAtRetirement) + ', growth ' + money(r.growthAtRetirement)
      + '. Real return after ' + C.formatNumber(r.inflation, 1) + '% inflation: '
      + C.formatNumber(r.realReturn, 2) + '% a year.');
  }

  /* -------------------------------------------------------------- events */

  function applyPreset(name) {
    var preset = C.PRESETS[name];
    if (!preset) { return; }
    Object.keys(preset.values).forEach(function (key) { state[key] = preset.values[key]; });
    syncFields();
    save();
    render();
    setText('save-state', preset.note);
  }

  function reset() {
    state = JSON.parse(JSON.stringify(C.DEFAULTS));
    syncFields();
    save();
    render();
    setText('save-state', 'Example values restored.');
  }

  function copyResult() {
    var r = C.compute(state);
    var text = [
      'Compound interest & FIRE',
      'Age ' + r.age + ', retiring at ' + r.retireAge,
      'Saved now ' + money(r.current) + ', ' + money(r.monthly) + ' a month',
      'Return ' + C.formatNumber(r.returnRate, 1) + '%, inflation ' + C.formatNumber(r.inflation, 1) + '%',
      'FIRE number today ' + money(r.fireToday),
      'At ' + r.retireAge + ': ' + money(r.balanceAtRetirement) + ' (' + money(r.realAtRetirement) + ' in today\'s money)',
      'Safe income ' + money(r.safeMonthly) + ' a month',
      'Independent at ' + (r.fiAge === null ? 'not reached' : C.formatNumber(r.fiAge, 1)),
      'dkdleljh.github.io/en/tools/compound-fire/'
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
    ['cf-age', 'cf-retire', 'cf-current', 'cf-monthly', 'cf-return', 'cf-inflation', 'cf-spending', 'cf-swr'].forEach(function (id) {
      var el = $(id);
      if (!el) { return; }
      el.addEventListener('input', function () { readFields(); save(); render(); });
      el.addEventListener('change', function () { readFields(); save(); render(); });
      el.addEventListener('blur', function () {
        var v = C.num(el.value);
        if (v >= 10000) { el.value = v.toLocaleString('en-US'); }
      });
    });
    if ($('cf-currency')) {
      $('cf-currency').addEventListener('change', function () { readFields(); save(); render(); });
    }
    [].slice.call(document.querySelectorAll('[data-preset]')).forEach(function (btn) {
      btn.addEventListener('click', function () { applyPreset(btn.getAttribute('data-preset')); });
    });
    if ($('btn-reset')) { $('btn-reset').addEventListener('click', reset); }
    if ($('btn-copy')) { $('btn-copy').addEventListener('click', copyResult); }
  }

  load();
  syncFields();
  bind();
  render();
})();
