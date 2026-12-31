'use strict';
const assert = require('node:assert/strict'),
  path = require('node:path');
const fs = require('node:fs'),
  crypto = require('node:crypto');
const paths = {
  ko: 'tools/freelance-tax-calc/assets',
  en: 'en/tools/en-freelance/assets',
};
// Execute the classic WebView script independently of the enclosing npm module type.
function engine(file) {
  const sandbox = { exports: {} };
  const src = fs.readFileSync(file, 'utf8');
  Function('module', 'window', src)(sandbox, {});
  return sandbox.exports;
}
const snapshot = (values) =>
  crypto.createHash('sha256').update(JSON.stringify(values)).digest('hex');
// Original unmodified 2026 output digests, by platform.
const expectedDigests = {
  ko: '2a5d10f5adc6c12a60ae884b28fc2016168875cd020e94da74ebb58d1a1a4ed8',
  en: 'a31c80db9cee469ae81af5940cdaecebc62b285852ed4fe4aaf7faf3112d1af0',
};
const past = { paymentDate: '2026-12-31', category: 'general' };
const next = { paymentDate: '2027-01-01', category: 'general' };
const zero = { incomeTax: 0, localTax: 0 },
  pair = (n, l) => ({ incomeTax: n, localTax: l });
const cats = [
  'general',
  'medical',
  'insurance',
  'door',
  'sponsored',
  'beverage',
  'athlete',
  'excluded',
  'noAgent',
];
for (const [platform, dir] of Object.entries(paths)) {
  const c = engine(path.resolve(__dirname, '..', dir, 'calc.js'));
  const snapshots = [];
  const eq = assert.deepStrictEqual;
  const bad = (f) => assert.throws(f, RangeError);
  let checks = 0,
    legacy = 0;
  for (const amount of [
    0, 1, 51, 33333, 33334, 123455, 155000, 978000, 1000000, 4567891, 40000000, 75000000, 123456789,
  ]) {
    for (const name of ['withholding', 'contractFromNet']) {
      const prior = c[name](amount);
      snapshots.push(prior);
      eq(c[name](amount, past), prior);
      legacy += 2;
    }
    for (const mode of ['actual', 'simple', 'standard']) {
      const input = {
        mode,
        income: amount,
        grossAnnual: amount,
        sideIncome: amount,
        salary: 55000000,
        dependents: 2,
        children: 1,
        mainExpense: 100000,
        actualExpense: 50000,
        simpleRate: 64.1,
        overRate: 49.7,
        standardRate: 17.4,
        mealMonthly: 200000,
        multiple: 2.8,
      };
      for (const name of ['freelancePlan', 'compareEmployment', 'sideJobPlan']) {
        const expected = c[name](input);
        snapshots.push(expected);
        const dated = c[name]({ ...input, ...past });
        if (name === 'compareEmployment') {
          delete dated.freelance.settlement;
          delete dated.freelance.prepaid;
        } else {
          delete dated.settlement;
          if (name === 'freelancePlan') delete dated.prepaid;
        }
        eq(dated, expected);
        legacy += 2;
      }
    }
  }
  eq(snapshot(snapshots), expectedDigests[platform]);
  eq(c.contractFromNet(978000, past).contract, 1011380);
  eq(c.contractFromNet(978000, next), { contract: 1000000, requestedNet: 978000, net: 978000 });
  for (const category of cats) {
    for (const d of [past, next]) {
      const context = { ...d, category };
      const est = c.withholding(1000000, context);
      const expected =
        category === 'athlete'
          ? 200000
          : ['noAgent', 'excluded'].includes(category)
            ? 0
            : category === 'general' && d === next
              ? 20000
              : 30000;
      eq(
        [est.incomeTax, est.localTax, est.net],
        [expected, expected / 10, 1000000 - expected * 1.1],
      );
      if (category === 'general' && d === past) continue;
      for (let i = 0; i < 2048; i++) {
        const target =
          i < 12
            ? [0, 1, 9, 10, 99, 33332, 33333, 33334, 33335, 978000, 967000, 780000][i]
            : (i * 104729) % 123456789;
        const back = c.contractFromNet(target, context);
        eq(back.net, target);
        eq(c.withholding(back.contract, context).net, target);
        checks++;
      }
    }
  }
  eq(c.withholding(10000, next).total, 220);
  eq(c.withholding(33333, { ...next, category: 'medical' }).total, 0);
  eq(c.withholding(33334, { ...next, category: 'medical' }).total, 1100);
  eq(c.withholding(155555, next).total, 3420);
  const row = (ctx, category = ctx.category) => ({ ...ctx, gross: 1000000, category });
  const payments = [
    row(past),
    row(next),
    row(next, 'medical'),
    row(next, 'noAgent'),
    { ...row(next), actual: zero },
  ];
  const data = {
    payments,
    income: 5000000,
    sideIncome: 5000000,
    salary: 50000000,
    mode: 'actual',
    actualExpense: 555000,
  };
  const a = c.freelancePlan(data);
  eq([a.withheld.total, a.withheld.net, a.prepaid], [88000, 4912000, 88000]);
  const b = c.sideJobPlan({
    ...data,
    actualEmployee: pair(450000, 45000),
    otherPaid: pair(10000, 1000),
  });
  eq(b.prepaid, 594000);
  eq([b.settlement.national, b.settlement.local], [540000, 54000]);
  eq(b.diff, b.finalTotal - 594000);
  eq(b.diff, b.settlement.nationalDue + b.settlement.localDue);
  eq(c.sideJobPlan({ ...data, actualEmployee: zero }).prepaid, 88000);
  const f = c.freelancePlan({ ...data, otherPaid: pair(900000, 90000) });
  eq(f.extra, a.extra - 990000);
  eq(f.netAnnual, a.netAnnual);
  eq(f.withheld.net, a.withheld.net);
  const q = {
    income: 37000000,
    sideIncome: 37000000,
    salary: 51000000,
    mode: 'simple',
    simpleRate: 64.1,
  };
  const x = c.freelancePlan({ ...q, ...next }),
    y = c.freelancePlan({ ...q, ...past });
  const split = c.freelancePlan({
    ...q,
    ...next,
    actualBusiness: pair(x.tax.determined + 50, x.tax.localTax - 30),
  });
  eq([split.settlement.nationalDue, split.settlement.localDue, split.extra], [-50, 30, -20]);
  eq(c.withholding(c.contractFromNet(978000, past).contract, past).net, 978005);
  eq(x.tax, y.tax);
  eq(x.netAnnual, y.netAnnual);
  eq(x.extra - y.extra, 407000);
  eq(c.sideJobPlan({ ...q, ...next }).finalTotal, c.sideJobPlan({ ...q, ...past }).finalTotal);
  eq(c.freelancePlan({ ...q, ...next, actualBusiness: zero }).prepaid, 0);
  eq(c.freelancePlan({ ...q, ...next, actualBusiness: pair(10, 5) }).prepaid, 15);
  eq(c.compareEmployment({ ...data, grossAnnual: data.income }).freelance.withheld.total, 88000);
  for (const date of [
    '',
    '2027-02-29',
    '2026-12-32',
    '2027-01-01Z',
    '2025-12-31',
    '2028-01-01',
    null,
    123,
  ])
    bad(() => c.withholding(10, { ...next, paymentDate: date }));
  for (const category of ['nonresident', 'review', 'wage', 'other', '__proto__', null, undefined])
    bad(() => c.withholding(0, { ...next, category }));
  for (const amount of [NaN, Infinity, -1, 0.2, '1e5', null, 1e13, '1,2'])
    bad(() => c.withholding(amount, next));
  bad(() => c.withholding(1, { ...next, resident: false }));
  bad(() => c.contractFromNet(1e12, next));
  for (const extra of [
    { income: 1 },
    { payments: [] },
    { actualBusiness: zero },
    { payments: [{ ...row(next), actual: { incomeTax: 0 } }] },
    {
      payments: [
        { ...row(next), id: 'r' },
        { ...row(next), id: 'r' },
      ],
    },
    { otherPaid: pair(-1, 0) },
    { ...next },
  ])
    bad(() => c.freelancePlan({ ...data, ...extra }));
  bad(() => c.sideJobPlan({ ...q, ...next, actualEmployee: pair(q.salary, 1) }));
  console.log(
    platform,
    legacy,
    'legacy comparisons,',
    checks,
    'reverse round trips, rate/credit/error cases passed',
  );
}
for (const dir of Object.values(paths)) {
  const c = engine(path.resolve(__dirname, '..', dir, 'calc.js'));
  assert.throws(() => c.freelancePlan({ income: 1200000, otherPaid: zero }), RangeError);
  const x = c.annualWithholding(1000, {
    payments: [
      { ...next, gross: 499 },
      { ...next, gross: 501 },
    ],
  });
  assert.equal(x.total, 10);
  assert.equal(c.withholding(1000, next).total, 20);
}
console.log('Explicit context and per-payment rounding passed');
