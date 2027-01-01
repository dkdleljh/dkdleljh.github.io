'use strict';
const fs = require('node:fs'), path = require('node:path');
const {test} = require('node:test');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname,'..');
function engine(p) {
  const mod = {exports:{}};
  Function('window','module',fs.readFileSync(path.join(root,p,'calc.js'),'utf8'))({},mod);
  return mod.exports;
}
function salary(p) {
  const c = engine(p);
  test(p+' salary and caps',()=>{
    const s = c.employeePremiums(3000000);
    assert.deepEqual([s.pension,s.health,s.ltci,s.employment],[150000,107850,14990,27000]);
    assert.equal(c.employeePremiums(3000000,2026).pension,142500);
    assert.equal(c.employeePremiums(0).total,0);
    assert.equal(c.employeePremiums(100000).pension,20500);
    assert.equal(c.employeePremiums(9000000).pension,329500);
    assert.equal(c.employeePremiums(200000000).health,4715790);
    const opt = {annualSalary:50000000,mealAllowance:200000,dependents:1,children:0};
    assert.equal(Math.round(c.takeHome(opt).monthlyNet),3544569);
    assert.equal(Math.round(c.takeHome({...opt,year:2026}).monthlyNet),3553752);
    assert.equal(c.employerCost({annualSalary:36000000}).pension,150000);
  });
}
function alba(p) {
  const c = engine(p);
  test(p+' wage and inclusive hourly pay',()=>{
    const opt = {weeklyHours:40,hourlyWage:12840,holidayIncluded:true};
    assert.equal(c.minimumWage(false).monthly,2236300);
    assert.equal(c.minimumWage(true).hourly,9630);
    assert.equal(c.minWageCheck(opt).effectiveHourly,10700);
    assert.equal(c.minWageCheck(opt).compliant,true);
    assert.equal(c.minWageCheck({...opt,hourlyWage:12839}).compliant,false);
    assert.equal(c.minWageCheck({...opt,hourlyWage:10700,attended:false}).compliant,true);
    assert.equal(c.weeklyHoliday(opt).weeklyPay,85600);
    assert.equal(c.weeklyHoliday(opt).monthlyGross,c.weeklyHoliday({...opt,hourlyWage:10700,holidayIncluded:false}).monthlyGross);
    assert.equal(c.weeklyHoliday({...opt,weeklyHours:14.99}).weeklyPay,0);
    assert.equal(c.weeklyHoliday({...opt,weeklyHours:15}).weeklyPay,32100);
    assert.equal(c.netPayEmployee({monthlyGross:0,weeklyHours:40,age:30}).pension,0);
    assert.equal(c.freelancePayment({monthlyGross:1000000}).net,978000);
    assert.equal(c.freelancePayment({monthlyGross:1000000,year:2026}).net,967000);
  });
}
function nhis(p) {
  const c = engine(p);
  test(p+' NHIS limits and nursing care',()=>{
    assert.equal(c.regionalPremium({}).health,20160);
    assert.equal(c.regionalPremium({income:{business:1200000000}}).health,4715790);
    assert.equal(c.regionalPremium({income:{business:36000000}}).ltci,29980);
    assert.equal(c.arbitraryPremium({avgPay:3000000}).health,107850);
    assert.equal(c.arbitraryPremium({avgPay:3000000}).ltci,14990);
  });
}
function leave(p) {
  const c = engine(p);
  test(p+' leave date and part-time hours',()=>{
    const pay=(endDate,weeklyHours)=>c.annualLeavePlan({startDate:'2024-01-01',endDate,weeklyHours}).minDailyWage;
    assert.equal(pay('2026-12-31',40),82560);
    assert.equal(pay('2027-01-01',40),85600);
    assert.equal(pay('2027-01-01',20),42800);
    assert.equal(pay('2028-01-01',40),null);
  });
}
salary('tools/salary-calc/assets');
salary('en/tools/en-salary/assets');
alba('tools/alba-pay-calc/assets');
nhis('tools/nhis-dependent-calc/assets');
leave('tools/severance-calc/assets');
leave('en/tools/en-severance/assets');
test('Decree 37052 Art. 68, separation year',()=>{
  const c=engine('tools/unemployment-calc/assets');
  const pay=(year,wage3m)=>c.dailyBenefit({year,wage3m,periodDays:90,hoursPerDay:8}).daily;
  assert.equal(pay(2025,30000000),66000);
  assert.equal(pay(2026,30000000),68100);
  assert.equal(pay(2026,900000),66048);
  assert.equal(pay(2027,30000000),70568);
  assert.equal(pay(2027,900000),68480);
  assert.equal(c.floorDailyFor(2027,4),34240);
  assert.equal(c.yearRules(2027).baseCap,117614.4);
});
test('no extra calculator completion on tab navigation or copying',()=>{
  for (const p of ["tools/car-tax-calc/assets/app.js","tools/electricity-bill-calc/assets/app.js","tools/national-pension-calc/assets/app.js","tools/annual-leave-calc/assets/app.js","tools/changes-2027-calc/assets/app.js","tools/ev-charge-calc/assets/app.js","tools/overtime-pay-calc/assets/app.js","tools/travel-duty-calc/assets/app.js","tools/year-end-tax-calc/assets/app.js"]) {
    const src = fs.readFileSync(path.join(root,p),'utf8');
    assert.equal((src.match(/\.calcComplete\(/g)||[]).length,1,p);
  }
});
test('exclude blocked early pensions and preserve the inclusive income limit',()=>{
  const c = engine('tools/national-pension-calc/assets');
  const x={year:2027,birthYear:1986,lifeYears:68,baseMonthly:1000000,offset:-5};
  const limit=c.timingCompare(x).aValue;
  const blocked=c.timingCompare({...x,earnings:limit+1});
  assert.equal(blocked.selected.earlyStop,true);
  assert.ok(blocked.best.offset>=0);
  assert.ok(blocked.cumulative.every(row=>row.cells.filter(cell=>cell.offset<0).every(cell=>!cell.active)));
  assert.equal(c.timingCompare({...x,earnings:limit}).best.offset,-5);
});
test('electricity tier boundary and next kWh keep the same discount',()=>{
  const c = engine('tools/electricity-bill-calc/assets');
  for(const month of [1,4,7,8,12]) for(const voltage of ['low','high']) for(const welfare of ['none','disability']) for(const household of ['none','large']){
    const cfg={month,voltage,welfare,household};
    const sample=c.computeCore({...cfg,kwh:100});
    for(const kwh of [...sample.bounds,...(sample.isSuperSeason?[1000]:[])]){
      const at=c.calcBill({...cfg,kwh});
      const over=c.computeCore({...cfg,kwh:kwh+1});
      assert.equal(at.nextTier.boundary,kwh);
      assert.equal(at.nextTier.remaining,0);
      assert.equal(at.nextTier.boundaryBill,at.total);
      assert.equal(at.nextTier.jumpCost,over.total-at.total);
    }
  }
});

test('foreign employee election by income year, local tax, deadline and examples',()=>{
  const c = engine('en/tools/en-salary/assets');
  const input = {annualSalary:80000000,mealAllowance:200000,dependents:1,children:0};
  const f = c.compareFlatRate(input);
  const old = c.compareFlatRate({...input,year:2026});
  assert.equal(f.flat.incomeTaxAnnual,16800000);
  assert.equal(f.flat.localTaxAnnual,1680000);
  assert.equal(f.flat.totalTax,18480000);
  assert.equal(f.deadline,'2029-12-31');
  assert.equal(old.flat.totalTax,16720000);
  assert.equal(old.deadline,'2026-12-31');
  assert.equal(f.diffAnnual,-10921344);
  assert.equal(c.compareFlatRate({...input,annualSalary:200000000}).diffAnnual,856176);
  assert.equal(c.flatRate({...input,annualSalary:0}).totalTax,0);
  const html = fs.readFileSync(path.join(root,'en/tools/en-salary/index.html'),'utf8');
  assert.match(html,/21% flat/);
  assert.doesNotMatch(html,/19% flat|31 December 2026/);
  assert.match(html,/7\.19%/);
});
