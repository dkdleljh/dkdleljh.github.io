/*!
 * Loan Refinance Break-Even Calculator — calculation engine
 *
 * Pure functions only, no DOM: the same code runs in the page and in the tests.
 *
 * Model: a fully amortising, fixed-rate loan with level monthly payments
 * (the standard US mortgage / auto / student loan shape). Monthly rate is
 * APR ÷ 12, which is how US lenders quote and amortise consumer loans.
 *
 *   payment        = P · i ÷ (1 − (1 + i)^−n)          i = APR ÷ 1200
 *   interest saved = interest under the old loan − interest under the new loan
 *   break-even     = first month where interest saved to date ≥ what you paid to switch
 *   lifetime net   = interest saved − (closing costs + origination + penalty)
 *
 * When the new loan resets the term, the two loans no longer end at the same
 * time. Both are still compared by total interest over their own lives — after a
 * loan matures it charges nothing — so stretching a 27-year balance back to 30
 * years honestly shows the extra interest that the smaller payment buys, and a
 * shorter term shows the interest it saves past the old maturity.
 *
 * Money is plain numbers in the currency the user picked; no exchange rate is
 * applied anywhere.
 */
(function (global) {
  'use strict';

  var CURRENCIES = {
    USD: { code: 'USD', symbol: '$', locale: 'en-US', decimals: 2 },
    EUR: { code: 'EUR', symbol: '€', locale: 'en-IE', decimals: 2 },
    GBP: { code: 'GBP', symbol: '£', locale: 'en-GB', decimals: 2 },
    KRW: { code: 'KRW', symbol: '₩', locale: 'ko-KR', decimals: 0 }
  };

  var MAX_MONTHS = 720;
  var LADDER = [0.25, 0.5, 0.75, 1, 1.5, 2];

  var PRESETS = {
    mortgage: {
      label: '30-year mortgage rate drop',
      note: 'A $380,000 balance at 7.25% refinanced to 6.35% with the same 27 years left and $4,500 in closing costs.',
      loan: {
        balance: 380000, oldRate: 7.25, newRate: 6.35,
        termValue: 324, termUnit: 'months',
        newTermMode: 'same', newTermValue: 360, newTermUnit: 'months',
        closingCost: 4500, originationPct: 0,
        penaltyType: 'none', penaltyValue: 0
      }
    },
    auto: {
      label: 'Auto loan refinance',
      note: '$18,400 left on a 9.4% car loan, moved to 6.2% for the same 48 months with a $150 application fee.',
      loan: {
        balance: 18400, oldRate: 9.4, newRate: 6.2,
        termValue: 48, termUnit: 'months',
        newTermMode: 'same', newTermValue: 48, newTermUnit: 'months',
        closingCost: 150, originationPct: 0,
        penaltyType: 'none', penaltyValue: 0
      }
    },
    student: {
      label: 'Student loan consolidation',
      note: '$34,500 at 7.1% with 8 years left, consolidated at 5.4% over 10 years — a smaller payment, but two more years of interest.',
      loan: {
        balance: 34500, oldRate: 7.1, newRate: 5.4,
        termValue: 96, termUnit: 'months',
        newTermMode: 'reset', newTermValue: 120, newTermUnit: 'months',
        closingCost: 0, originationPct: 1,
        penaltyType: 'none', penaltyValue: 0
      }
    },
    personal: {
      label: 'Personal loan with penalty',
      note: '$12,000 at 14.5% with 3 years left, refinanced to 9.8% — plus a 2% prepayment penalty on the old loan and a $250 fee.',
      loan: {
        balance: 12000, oldRate: 14.5, newRate: 9.8,
        termValue: 36, termUnit: 'months',
        newTermMode: 'same', newTermValue: 36, newTermUnit: 'months',
        closingCost: 250, originationPct: 0,
        penaltyType: 'percent', penaltyValue: 2
      }
    }
  };

  var DEFAULTS = {
    currency: 'USD',
    loan: {
      balance: 380000,
      oldRate: 7.25,
      newRate: 6.35,
      termValue: 324,
      termUnit: 'months',
      newTermMode: 'same',
      newTermValue: 360,
      newTermUnit: 'months',
      closingCost: 4500,
      originationPct: 0,
      penaltyType: 'none',
      penaltyValue: 0
    },
    compare: { resetValue: 360, resetUnit: 'months' }
  };

  var PENALTY_TYPES = ['none', 'percent', 'fixed'];
  var TERM_MODES = ['same', 'reset'];

  /* ------------------------------------------------------------- helpers */

  function num(value) {
    if (typeof value === 'number') return isFinite(value) ? value : 0;
    if (value === null || value === undefined) return 0;
    var n = Number(String(value).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function atLeast(value, floor) {
    return Math.max(typeof floor === 'number' ? floor : 0, num(value));
  }

  function round(value, digits) {
    var d = typeof digits === 'number' ? digits : 2;
    var f = Math.pow(10, d);
    return Math.round((num(value) + Number.EPSILON) * f) / f;
  }

  function formatMoney(value, currency, options) {
    var c = CURRENCIES[currency] || CURRENCIES.USD;
    if (value === null || value === undefined || !isFinite(value)) return '—';
    var o = options || {};
    var fallback = c.decimals > 0 ? 2 : 0;
    var min = typeof o.min === 'number' ? o.min : fallback;
    var max = typeof o.max === 'number' ? o.max : fallback;
    try {
      return new Intl.NumberFormat(c.locale, {
        style: 'currency',
        currency: c.code,
        minimumFractionDigits: min,
        maximumFractionDigits: max
      }).format(value);
    } catch (e) {
      return c.symbol + Number(value).toFixed(min);
    }
  }

  function formatNumber(value, maxDigits, minDigits) {
    if (value === null || value === undefined || !isFinite(value)) return '—';
    var max = typeof maxDigits === 'number' ? maxDigits : 0;
    var min = typeof minDigits === 'number' ? minDigits : 0;
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: min,
      maximumFractionDigits: max
    }).format(value);
  }

  /** Turn a value + unit into whole months, clamped to a sane amortisation. */
  function monthsOf(value, unit) {
    var v = atLeast(value, 0);
    var months = unit === 'years' ? v * 12 : v;
    if (!isFinite(months) || months <= 0) return 0;
    return Math.min(MAX_MONTHS, Math.max(1, Math.round(months)));
  }

  /* ------------------------------------------------------------- loan math */

  /** Level monthly payment that fully amortises P over n months at apr%. */
  function monthlyPayment(balance, months, aprPct) {
    var p = atLeast(balance, 0);
    var n = Math.round(atLeast(months, 0));
    var apr = atLeast(aprPct, 0);
    if (!p || !n) return 0;
    var i = apr / 1200;
    if (i <= 0) return p / n;
    return p * i / (1 - Math.pow(1 + i, -n));
  }

  /** Full month-by-month amortisation: rows with interest, principal, balance. */
  function schedule(balance, months, aprPct) {
    var p = atLeast(balance, 0);
    var n = Math.min(MAX_MONTHS, Math.round(atLeast(months, 0)));
    var apr = atLeast(aprPct, 0);
    var i = apr / 1200;
    var payment = monthlyPayment(p, n, apr);
    var rows = [];
    var bal = p;
    var totalInterest = 0;

    for (var m = 1; m <= n && bal > 0; m++) {
      var interest = bal * i;
      var principal = m === n ? bal : Math.min(bal, Math.max(0, payment - interest));
      bal = Math.max(0, bal - principal);
      totalInterest += interest;
      rows.push({ month: m, interest: interest, principal: principal, balance: bal });
    }

    return {
      balance: p,
      months: n,
      apr: apr,
      payment: payment,
      rows: rows,
      totalInterest: totalInterest,
      totalPaid: p + totalInterest
    };
  }

  function balanceAt(sched, month) {
    if (!sched) return 0;
    var m = Math.round(num(month));
    if (m <= 0) return sched.balance;
    if (!sched.rows.length) return 0;
    if (m >= sched.rows.length) return 0;
    return sched.rows[m - 1].balance;
  }

  /** What the old loan would charge if its balance were repaid over `months`. */
  function interestAtTerm(balance, months, aprPct) {
    return schedule(balance, months, aprPct).totalInterest;
  }

  function penaltyOf(balance, type, value) {
    var b = atLeast(balance, 0);
    var t = PENALTY_TYPES.indexOf(type) >= 0 ? type : 'none';
    if (t === 'percent') return b * atLeast(value, 0) / 100;
    if (t === 'fixed') return atLeast(value, 0);
    return 0;
  }

  function clampMonths(n) {
    if (!isFinite(n) || n <= 0) return 1;
    return Math.min(MAX_MONTHS, Math.max(1, Math.round(n)));
  }

  /* --------------------------------------------------------------- compute */

  /**
   * Full refinance comparison.
   * input: balance, oldRate, newRate, termValue, termUnit, newTermMode,
   *        newTermValue, newTermUnit, closingCost, originationPct,
   *        penaltyType, penaltyValue
   */
  function compute(input) {
    var src = input || {};
    var balance = atLeast(src.balance, 0);
    var oldRate = atLeast(src.oldRate, 0);
    var newRate = atLeast(src.newRate, 0);

    var oldMonths = clampMonths(monthsOf(src.termValue, src.termUnit));
    var mode = TERM_MODES.indexOf(src.newTermMode) >= 0 ? src.newTermMode : 'same';
    var resetMonths = clampMonths(monthsOf(src.newTermValue, src.newTermUnit));
    var newMonths = mode === 'reset' ? resetMonths : oldMonths;

    var oldSched = schedule(balance, oldMonths, oldRate);
    var newSched = schedule(balance, newMonths, newRate);

    // The payment the new term would need at the *old* rate: the gap between
    // this and the actual new payment is what the lower rate bought, and the
    // gap between it and the old payment is what the term change did.
    var sameTermOldRatePayment = monthlyPayment(balance, newMonths, oldRate);

    var closing = atLeast(src.closingCost, 0);
    var origination = balance * atLeast(src.originationPct, 0) / 100;
    var penalty = penaltyOf(balance, src.penaltyType, src.penaltyValue);
    var costs = closing + origination + penalty;

    var paymentDrop = oldSched.payment - newSched.payment;
    var rateEffect = sameTermOldRatePayment - newSched.payment;
    var termEffect = oldSched.payment - sameTermOldRatePayment;

    var interestSaved = oldSched.totalInterest - newSched.totalInterest;
    var lifetimeNet = interestSaved - costs;

    var horizon = Math.max(oldMonths, newMonths, 1);
    var series = [];
    var yearly = [];
    var cumOld = 0;
    var cumNew = 0;
    var breakEvenMonth = null;
    var lastNet = -costs;

    for (var m = 1; m <= horizon; m++) {
      if (m <= oldSched.rows.length) cumOld += oldSched.rows[m - 1].interest;
      if (m <= newSched.rows.length) cumNew += newSched.rows[m - 1].interest;
      var saved = cumOld - cumNew;
      var net = saved - costs;
      lastNet = net;
      series.push({
        month: m,
        oldBalance: balanceAt(oldSched, m),
        newBalance: balanceAt(newSched, m),
        saved: saved,
        net: net
      });
      if (breakEvenMonth === null && costs <= 0 && saved > 0.005) breakEvenMonth = 0;
      if (breakEvenMonth === null && saved - costs >= -1e-9 && saved > 0.005) breakEvenMonth = m;
      if (m % 12 === 0 || m === horizon) {
        yearly.push({
          month: m,
          year: Math.ceil(m / 12),
          oldBalance: balanceAt(oldSched, m),
          newBalance: balanceAt(newSched, m),
          saved: saved,
          net: net
        });
      }
    }

    var paymentBreakEvenMonth = null;
    if (paymentDrop > 0) {
      paymentBreakEvenMonth = costs <= 0 ? 0 : Math.ceil((costs - 1e-9) / paymentDrop);
      if (paymentBreakEvenMonth > 600) paymentBreakEvenMonth = null;
    }

    function netAt(month) {
      var idx = Math.min(Math.max(1, Math.round(num(month))), series.length) - 1;
      return series[idx] ? series[idx].net : null;
    }

    // Interest the old loan would charge if its balance simply ran to the new
    // maturity, and how much of the new loan's interest is purely the term.
    var oldRateNewTermInterest = interestAtTerm(balance, newMonths, oldRate);
    var termAddedInterest = oldRateNewTermInterest - oldSched.totalInterest;

    var stretch = newMonths > oldMonths;
    var verdict;
    if (newRate >= oldRate - 1e-9) verdict = 'no-benefit';
    else if (lifetimeNet <= 0) verdict = 'negative';
    else if (breakEvenMonth === null) verdict = 'negative';
    else if (lifetimeNet < costs) verdict = 'marginal';
    else if (breakEvenMonth === 0 || breakEvenMonth <= 12) verdict = 'strong';
    else if (breakEvenMonth <= 24) verdict = 'worth';
    else if (breakEvenMonth <= 36) verdict = 'slow';
    else verdict = 'long';

    // A stretched term can recover the closing costs and still lose money by
    // the end; flag that so the page never calls it a win.
    var temporary = stretch && lastNet < 0 && breakEvenMonth !== null;

    return {
      balance: balance,
      oldRate: oldRate,
      newRate: newRate,
      termMode: mode,
      oldMonths: oldMonths,
      newMonths: newMonths,
      horizon: horizon,
      rateSpread: oldRate - newRate,
      old: {
        months: oldMonths,
        payment: oldSched.payment,
        totalInterest: oldSched.totalInterest,
        totalPaid: oldSched.totalPaid
      },
      new: {
        months: newMonths,
        payment: newSched.payment,
        totalInterest: newSched.totalInterest,
        totalPaid: newSched.totalPaid
      },
      paymentDrop: paymentDrop,
      rateEffect: rateEffect,
      termEffect: termEffect,
      costs: {
        closing: closing,
        origination: origination,
        penalty: penalty,
        total: costs
      },
      interestSaved: interestSaved,
      lifetimeNet: lifetimeNet,
      termAddedInterest: termAddedInterest,
      stretch: stretch,
      temporary: temporary,
      breakEvenMonth: breakEvenMonth,
      paymentBreakEvenMonth: paymentBreakEvenMonth,
      netAt12: netAt(12),
      netAt24: netAt(24),
      netAt36: netAt(36),
      series: series,
      yearly: yearly,
      verdict: verdict
    };
  }

  /* ------------------------------------------------- keep term vs reset */

  /**
   * The same refinance twice: once holding the remaining term, once resetting
   * to `resetValue`. Used by the "Keep vs reset" tab.
   */
  function compareTerms(input) {
    var src = input || {};
    var base = {
      balance: src.balance,
      oldRate: src.oldRate,
      newRate: src.newRate,
      termValue: src.termValue,
      termUnit: src.termUnit,
      closingCost: src.closingCost,
      originationPct: src.originationPct,
      penaltyType: src.penaltyType,
      penaltyValue: src.penaltyValue
    };
    var keep = compute(Object.assign({}, base, { newTermMode: 'same' }));
    var reset = compute(Object.assign({}, base, {
      newTermMode: 'reset',
      newTermValue: src.resetValue,
      newTermUnit: src.resetUnit
    }));
    var best = keep.lifetimeNet >= reset.lifetimeNet ? 'keep' : 'reset';
    return { keep: keep, reset: reset, best: best };
  }

  /* ----------------------------------------------------- rate-drop ladder */

  /** The same deal at several rate drops below the current rate. */
  function rateLadder(input, deltas) {
    var src = input || {};
    var list = deltas && deltas.length ? deltas : LADDER;
    var rows = [];
    for (var k = 0; k < list.length; k++) {
      var delta = atLeast(list[k], 0);
      var r = compute(Object.assign({}, src, {
        newRate: Math.max(0, atLeast(src.oldRate, 0) - delta)
      }));
      rows.push({
        delta: delta,
        newRate: r.newRate,
        paymentDrop: r.paymentDrop,
        breakEvenMonth: r.breakEvenMonth,
        lifetimeNet: r.lifetimeNet,
        interestSaved: r.interestSaved,
        verdict: r.verdict
      });
    }
    return rows;
  }

  var api = {
    CURRENCIES: CURRENCIES,
    MAX_MONTHS: MAX_MONTHS,
    LADDER: LADDER,
    PRESETS: PRESETS,
    DEFAULTS: DEFAULTS,
    num: num,
    atLeast: atLeast,
    round: round,
    formatMoney: formatMoney,
    formatNumber: formatNumber,
    monthsOf: monthsOf,
    monthlyPayment: monthlyPayment,
    schedule: schedule,
    balanceAt: balanceAt,
    interestAtTerm: interestAtTerm,
    penaltyOf: penaltyOf,
    compute: compute,
    compareTerms: compareTerms,
    rateLadder: rateLadder
  };

  global.LoanRefinance = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(this);
