/*!
 * Cost-Per-Use Calculator — calculation engine
 *
 * Pure functions only, no DOM: the same code runs in the page and in the tests.
 *
 *   cost per use  = (price − resale value + running costs) ÷ total uses
 *   break-even    = total cost ÷ what one use would cost you otherwise
 *   crossover     = (fixed B − fixed A) ÷ (per-use A − per-use B)   [compare tab]
 *
 * Money is plain numbers in the currency the user picked; no exchange rates are
 * applied anywhere, because inventing a rate would make the answer look precise
 * when it is not.
 */
(function (global) {
  'use strict';

  var CURRENCIES = {
    USD: { code: 'USD', symbol: '$', locale: 'en-US', decimals: 2 },
    EUR: { code: 'EUR', symbol: '€', locale: 'en-IE', decimals: 2 },
    GBP: { code: 'GBP', symbol: '£', locale: 'en-GB', decimals: 2 },
    KRW: { code: 'KRW', symbol: '₩', locale: 'ko-KR', decimals: 0 }
  };

  var UNITS = {
    use: { one: 'use', many: 'uses' },
    visit: { one: 'visit', many: 'visits' },
    cup: { one: 'cup', many: 'cups' },
    hour: { one: 'hour', many: 'hours' },
    ride: { one: 'ride', many: 'rides' },
    episode: { one: 'episode', many: 'episodes' }
  };

  var DEFAULTS = {
    currency: 'USD',
    solo: {
      mode: 'subscription',
      label: 'Gym membership',
      unit: 'visit',
      price: 0,
      resale: 0,
      fee: 45,
      extra: 0,
      uses: 12,
      months: 12,
      alt: 18
    },
    compare: {
      aName: 'Gym membership',
      aMonthly: 45,
      aPerUse: 0,
      bName: 'Drop-in visits',
      bMonthly: 0,
      bPerUse: 18,
      uses: 12,
      months: 12
    }
  };

  var PRESETS = {
    gym: {
      label: 'Gym membership',
      note: 'A $45/month membership against $18 drop-in visits.',
      solo: { mode: 'subscription', label: 'Gym membership', unit: 'visit', price: 0, resale: 0, fee: 45, extra: 0, uses: 12, months: 12, alt: 18 }
    },
    streaming: {
      label: 'Streaming bundle',
      note: 'A $24.99/month ad-free bundle against $3 digital episodes.',
      solo: { mode: 'subscription', label: 'Streaming bundle', unit: 'episode', price: 0, resale: 0, fee: 24.99, extra: 0, uses: 20, months: 12, alt: 3 }
    },
    coffee: {
      label: 'Coffee machine',
      note: 'A $499 espresso machine plus $18/month of beans, kept five years.',
      solo: { mode: 'purchase', label: 'Espresso machine', unit: 'cup', price: 499, resale: 150, fee: 0, extra: 18, uses: 60, months: 60, alt: 5 }
    },
    headphones: {
      label: 'Noise-canceling headphones',
      note: '$329 headphones kept three years, 25 quiet hours a month.',
      solo: { mode: 'purchase', label: 'Noise-canceling headphones', unit: 'hour', price: 329, resale: 80, fee: 0, extra: 0, uses: 25, months: 36, alt: 1.5 }
    }
  };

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

  function unitWord(unit, count) {
    var u = UNITS[unit] || UNITS.use;
    return count === 1 ? u.one : u.many;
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

  /* --------------------------------------------------------- cost per use */

  /**
   * One item or plan.
   * input: mode, price, resale, fee, extra, uses, months, alt
   */
  function computeSolo(input) {
    var src = input || {};
    var mode = src.mode === 'subscription' ? 'subscription' : 'purchase';
    var months = atLeast(src.months, 0);
    var usesPerMonth = atLeast(src.uses, 0);
    var extraMonthly = atLeast(src.extra, 0);
    var altPerUse = atLeast(src.alt, 0);
    var price = atLeast(src.price, 0);
    var resale = atLeast(src.resale, 0);
    var fee = atLeast(src.fee, 0);

    var netUpfront = mode === 'purchase' ? Math.max(0, price - resale) : 0;
    var fees = mode === 'subscription' ? fee * months : 0;
    var extras = extraMonthly * months;
    var totalCost = netUpfront + extras + fees;

    var totalUses = usesPerMonth * months;
    var costPerUse = totalUses > 0 ? totalCost / totalUses : null;
    var costPerMonth = months > 0 ? totalCost / months : null;

    var breakEvenUses = altPerUse > 0 ? totalCost / altPerUse : null;
    var breakEvenMonths = breakEvenUses !== null && usesPerMonth > 0 ? breakEvenUses / usesPerMonth : null;
    var breakEvenPerMonth = breakEvenUses !== null && months > 0 ? breakEvenUses / months : null;

    var altCostTotal = altPerUse > 0 ? altPerUse * totalUses : null;
    var savingsTotal = altCostTotal !== null && totalUses > 0 ? altCostTotal - totalCost : null;
    var savingsPerUse = costPerUse !== null && altPerUse > 0 ? altPerUse - costPerUse : null;

    var resaleCapped = mode === 'purchase' && resale > price;

    var status;
    if (months <= 0) status = 'no-period';
    else if (usesPerMonth <= 0) status = 'no-usage';
    else if (totalCost <= 0) status = 'free';
    else if (altPerUse <= 0) status = 'no-reference';
    else if (costPerUse <= altPerUse) status = 'worth-it';
    else status = 'not-yet';

    return {
      mode: mode,
      months: months,
      usesPerMonth: usesPerMonth,
      totalUses: totalUses,
      netUpfront: round(netUpfront, 2),
      extras: round(extras, 2),
      fees: round(fees, 2),
      totalCost: round(totalCost, 2),
      costPerUse: costPerUse === null ? null : round(costPerUse, 4),
      costPerMonth: costPerMonth === null ? null : round(costPerMonth, 2),
      breakEvenUses: breakEvenUses === null ? null : round(breakEvenUses, 1),
      breakEvenMonths: breakEvenMonths === null ? null : round(breakEvenMonths, 1),
      breakEvenPerMonth: breakEvenPerMonth === null ? null : round(breakEvenPerMonth, 2),
      altCostTotal: altCostTotal === null ? null : round(altCostTotal, 2),
      savingsTotal: savingsTotal === null ? null : round(savingsTotal, 2),
      savingsPerUse: savingsPerUse === null ? null : round(savingsPerUse, 4),
      resaleCapped: resaleCapped,
      status: status
    };
  }

  /** Cost per use if usage turns out to be half, equal, double or triple. */
  function sensitivity(input, factors) {
    var base = computeSolo(input);
    var list = factors && factors.length ? factors : [0.5, 1, 2, 3];
    return list.map(function (factor) {
      var uses = base.usesPerMonth * factor;
      return {
        factor: factor,
        usesPerMonth: round(uses, 2),
        totalUses: round(uses * base.months, 1),
        costPerUse: base.totalUses > 0 && base.months > 0
          ? round(base.totalCost / (uses * base.months), 4)
          : null
      };
    });
  }

  /* -------------------------------------------------------------- compare */

  /**
   * Two options, both billed as a fixed monthly amount plus a cost per use.
   * Default view: a membership ($45/month) vs paying per visit ($18).
   */
  function computeCompare(input) {
    var src = input || {};
    var months = atLeast(src.months, 0);
    var uses = atLeast(src.uses, 0);
    var aFixed = atLeast(src.aMonthly, 0);
    var aPerUse = atLeast(src.aPerUse, 0);
    var bFixed = atLeast(src.bMonthly, 0);
    var bPerUse = atLeast(src.bPerUse, 0);

    var monthlyA = aFixed + aPerUse * uses;
    var monthlyB = bFixed + bPerUse * uses;
    var totalA = monthlyA * months;
    var totalB = monthlyB * months;

    var perUseA = uses > 0 ? aFixed / uses + aPerUse : null;
    var perUseB = uses > 0 ? bFixed / uses + bPerUse : null;

    var crossing = null;
    var difference = aPerUse - bPerUse;
    if (Math.abs(difference) > 1e-9) {
      var x = (bFixed - aFixed) / difference;
      if (isFinite(x) && x > 0) crossing = round(x, 2);
    }

    var atZeroA = aFixed;
    var atZeroB = bFixed;
    var lowUsageWinner = atZeroA <= atZeroB ? 'a' : 'b';
    var highUsageWinner = aPerUse <= bPerUse ? 'a' : 'b';

    var winner = null;
    if (uses > 0) {
      if (Math.abs(monthlyA - monthlyB) < 0.005) winner = 'tie';
      else winner = monthlyA < monthlyB ? 'a' : 'b';
    }

    return {
      months: months,
      uses: uses,
      monthlyA: round(monthlyA, 2),
      monthlyB: round(monthlyB, 2),
      totalA: round(totalA, 2),
      totalB: round(totalB, 2),
      perUseA: perUseA === null ? null : round(perUseA, 4),
      perUseB: perUseB === null ? null : round(perUseB, 4),
      monthlySaving: round(Math.abs(monthlyA - monthlyB), 2),
      crossing: crossing,
      lowUsageWinner: lowUsageWinner,
      highUsageWinner: highUsageWinner,
      winner: winner,
      hasCrossing: crossing !== null && lowUsageWinner !== highUsageWinner
    };
  }

  var api = {
    CURRENCIES: CURRENCIES,
    UNITS: UNITS,
    DEFAULTS: DEFAULTS,
    PRESETS: PRESETS,
    num: num,
    round: round,
    unitWord: unitWord,
    formatMoney: formatMoney,
    formatNumber: formatNumber,
    computeSolo: computeSolo,
    sensitivity: sensitivity,
    computeCompare: computeCompare
  };

  global.CostPerUse = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(this);
