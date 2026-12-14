/*!
 * Compound Interest & FIRE Calculator — calculation engine
 *
 * Pure functions only, no DOM: the same code runs in the page and in the tests.
 * Money is plain numbers in the currency the user picked; no exchange rates are
 * applied, because inventing one would make the answer look precise when it is not.
 *
 *   balance(t)   = P(1+i)^t + m·((1+i)^t − 1)/i           (monthly contributions)
 *   real value   = balance ÷ (1 + inflation)^years
 *   FIRE number  = annual spending ÷ safe withdrawal rate
 *   years to FI  = first month where balance ≥ FIRE number × (1 + inflation)^t
 *   coast FIRE   = FIRE number ÷ (1 + real return)^years to retirement
 */
(function (global) {
  'use strict';

  var CURRENCIES = {
    USD: { code: 'USD', symbol: '$', locale: 'en-US', decimals: 0 },
    EUR: { code: 'EUR', symbol: '€', locale: 'en-IE', decimals: 0 },
    GBP: { code: 'GBP', symbol: '£', locale: 'en-GB', decimals: 0 },
    KRW: { code: 'KRW', symbol: '₩', locale: 'ko-KR', decimals: 0 }
  };

  var DEFAULTS = {
    currency: 'USD',
    age: 32,
    retireAge: 60,
    current: 60000,
    monthly: 2000,
    returnRate: 7,
    inflation: 3,
    spending: 40000,
    swr: 4
  };

  var PRESETS = {
    starter: {
      label: 'Starting at 25',
      note: '$0 saved, $1,200 a month, retiring at 60.',
      values: { age: 25, retireAge: 60, current: 0, monthly: 1200, returnRate: 7, inflation: 3, spending: 30000, swr: 4 }
    },
    midcareer: {
      label: 'Mid career',
      note: '$60,000 saved, $2,000 a month, retiring at 60.',
      values: { age: 32, retireAge: 60, current: 60000, monthly: 2000, returnRate: 7, inflation: 3, spending: 40000, swr: 4 }
    },
    aggressive: {
      label: 'Saving hard',
      note: '$150,000 saved, $4,000 a month, aiming at 45.',
      values: { age: 35, retireAge: 45, current: 150000, monthly: 4000, returnRate: 7, inflation: 3, spending: 40000, swr: 4 }
    },
    lean: {
      label: 'Lean FIRE',
      note: '$60,000 saved, $1,500 a month, spending $24,000.',
      values: { age: 30, retireAge: 50, current: 60000, monthly: 1500, returnRate: 7, inflation: 3, spending: 24000, swr: 4 }
    }
  };

  /* ------------------------------------------------------------- helpers */

  function num(value) {
    if (typeof value === 'number') return isFinite(value) ? value : 0;
    if (value === null || value === undefined) return 0;
    var n = Number(String(value).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function round(value, digits) {
    var d = typeof digits === 'number' ? digits : 0;
    var f = Math.pow(10, d);
    return Math.round((num(value) + Number.EPSILON) * f) / f;
  }

  function formatMoney(value, currency, options) {
    var c = CURRENCIES[currency] || CURRENCIES.USD;
    if (value === null || value === undefined || !isFinite(value)) return '—';
    var o = options || {};
    var digits = typeof o.max === 'number' ? o.max : c.decimals;
    try {
      return new Intl.NumberFormat(c.locale, {
        style: 'currency', currency: c.code,
        minimumFractionDigits: typeof o.min === 'number' ? o.min : digits,
        maximumFractionDigits: digits
      }).format(value);
    } catch (e) {
      return c.symbol + Math.round(value).toLocaleString('en-US');
    }
  }

  function formatNumber(value, digits) {
    if (value === null || value === undefined || !isFinite(value)) return '—';
    var d = typeof digits === 'number' ? digits : 0;
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }).format(value);
  }

  /* -------------------------------------------------------------- growth */

  /** One month of growth plus the contribution made at the end of it. */
  function stepMonth(balance, monthlyRate, contribution) {
    return balance * (1 + monthlyRate) + contribution;
  }

  function monthlyRate(annualReturn) {
    var r = Math.max(-0.99, num(annualReturn) / 100);
    return Math.pow(1 + r, 1 / 12) - 1;
  }

  /** Balance after `years`, contributing monthly, compounded monthly. */
  function futureValue(principal, monthly, annualReturn, years) {
    var months = Math.max(0, Math.round(num(years) * 12));
    var rm = monthlyRate(annualReturn);
    var balance = Math.max(0, num(principal));
    for (var i = 0; i < months; i++) balance = stepMonth(balance, rm, Math.max(0, num(monthly)));
    return balance;
  }

  /* ----------------------------------------------------------------- FIRE */

  /**
   * The whole picture.
   * o: currency, age, retireAge, current, monthly, returnRate, inflation, spending, swr
   */
  function compute(input) {
    var o = Object.assign({}, DEFAULTS, input || {});
    var age = clamp(num(o.age), 0, 100);
    var retireAge = clamp(num(o.retireAge), age, age + 70);
    var years = retireAge - age;
    var inflation = clamp(num(o.inflation) / 100, -0.2, 0.3);
    var annualReturn = clamp(num(o.returnRate), -20, 30);
    var swr = clamp(num(o.swr), 0.1, 20) / 100;
    var monthly = Math.max(0, num(o.monthly));
    var current = Math.max(0, num(o.current));
    var spending = Math.max(0, num(o.spending));

    var fireToday = swr > 0 ? spending / swr : null;
    var realReturn = (1 + annualReturn / 100) / (1 + inflation) - 1;

    var rows = [];
    var balance = current;
    var rm = monthlyRate(annualReturn);
    var contributed = current;
    rows.push({
      year: 0, age: age, balance: balance, contributed: contributed,
      real: balance, fireToday: fireToday
    });
    for (var y = 1; y <= Math.ceil(years); y++) {
      for (var m = 0; m < 12; m++) balance = stepMonth(balance, rm, monthly);
      contributed += monthly * 12;
      var deflator = Math.pow(1 + inflation, y);
      rows.push({
        year: y,
        age: age + y,
        balance: balance,
        contributed: contributed,
        real: balance / deflator,
        fireToday: fireToday
      });
    }

    var deflatorTotal = Math.pow(1 + inflation, years);
    var atRetirement = futureValue(current, monthly, annualReturn, years);
    var realAtRetirement = atRetirement / deflatorTotal;
    var fireAtRetirement = fireToday === null ? null : fireToday * deflatorTotal;
    var safeMonthly = atRetirement * swr / 12;
    var safeMonthlyReal = realAtRetirement * swr / 12;
    var progress = fireToday && fireToday > 0 ? current / fireToday : (fireToday === 0 ? 1 : null);

    // When does the balance catch the moving target?
    var fiMonths = null;
    if (fireToday !== null && fireToday > 0) {
      if (current >= fireToday) {
        fiMonths = 0;
      } else if (monthly <= 0 && annualReturn <= 0) {
        fiMonths = null;
      } else {
        var b = current;
        var rmonth = monthlyRate(annualReturn);
        var limit = 12 * 80;
        for (var k = 1; k <= limit; k++) {
          b = stepMonth(b, rmonth, monthly);
          var target = fireToday * Math.pow(1 + inflation, k / 12);
          if (b >= target) { fiMonths = k; break; }
        }
      }
    }
    var fiYears = fiMonths === null ? null : fiMonths / 12;
    var fiAge = fiMonths === null ? null : age + fiYears;

    // Coast FIRE: what the current pot alone must become to reach the target by retiring.
    var coast = null;
    if (fireAtRetirement !== null && years > 0) {
      coast = fireAtRetirement / Math.pow(1 + annualReturn / 100, years);
    } else if (fireAtRetirement !== null) {
      coast = fireAtRetirement;
    }

    var sensitivity = [annualReturn - 2, annualReturn, annualReturn + 2].map(function (rate) {
      var value = futureValue(current, monthly, rate, years);
      return {
        rate: round(rate, 1),
        balance: round(value, 0),
        real: round(value / deflatorTotal, 0),
        safeMonthly: round(value * swr / 12, 0)
      };
    });

    return {
      age: age,
      retireAge: retireAge,
      years: years,
      monthly: monthly,
      current: current,
      spending: spending,
      swr: swr,
      returnRate: annualReturn,
      inflation: inflation * 100,
      realReturn: realReturn * 100,
      fireToday: fireToday,
      fireAtRetirement: fireAtRetirement,
      balanceAtRetirement: atRetirement,
      realAtRetirement: realAtRetirement,
      contributedAtRetirement: current + monthly * 12 * years,
      growthAtRetirement: atRetirement - (current + monthly * 12 * years),
      safeMonthly: safeMonthly,
      safeMonthlyReal: safeMonthlyReal,
      progress: progress,
      fiMonths: fiMonths,
      fiYears: fiYears,
      fiAge: fiAge,
      coast: coast,
      coastGap: coast === null ? null : Math.max(0, coast - current),
      rows: rows,
      sensitivity: sensitivity,
      status: fireToday === null ? 'no-target'
        : (fiMonths === 0 ? 'already' : (fiMonths === null ? 'never' : 'on-track'))
    };
  }

  var api = {
    CURRENCIES: CURRENCIES,
    DEFAULTS: DEFAULTS,
    PRESETS: PRESETS,
    num: num,
    round: round,
    formatMoney: formatMoney,
    formatNumber: formatNumber,
    monthlyRate: monthlyRate,
    futureValue: futureValue,
    compute: compute
  };

  global.CompoundFire = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
