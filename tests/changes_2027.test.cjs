'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
const roots=['tools/changes-2027-calc/assets'].map(s=>path.resolve(__dirname,'..',s));
const rows=require('./changes_2027_tax_rows.json');
for (const root of roots) {
 const c=require(path.join(root,'calc.js'));
 const run=(label,fn)=>test(path.relative(path.dirname(__dirname),root)+' / '+label,fn);
 const sample={monthlyGross:3000000,mealNonTaxable:200000};
 const pay=(x={})=>c.takeHome({...sample,year:2027,...x});
 const p=(v,y,m,x)=>c.premiums(v,y,{month:m,...x});
 const w=(v,n=1,k=0,ym=202603,f=1)=>c.withholdingTax(v,{dependents:n,children:k,year:Math.floor(ym/100),month:ym%100,withholding:f}).income;
 run('Pension caps and July reselection',()=>{
  for(const [y,m,lo,hi,fee] of [[2026,1,400000,6370000,302570],[2026,6,400000,6370000,302570],[2026,7,410000,6590000,313020],[2026,12,410000,6590000,313020],[2027,1,410000,6590000,329500],[2027,6,410000,6590000,329500],[2027,7,410000,6590000,329500],[2027,12,410000,6590000,329500]]){
   for(const base of [lo-1,lo,lo+999,hi-1,hi,hi+999])assert.equal(p(base,y,m).pensionBase,Math.min(hi,Math.max(lo,Math.floor(base/1000)*1000)));
   assert.equal(p(8000000,y,m).pension,fee);
   assert.equal(p(8000000,y,m).pensionEstimated,y===2027&&m>=7);
  }
  assert.equal(pay({year:2026,monthlyGross:8000000}).months.reduce((n,r)=>n+r.p.pension,0),3693540);
  assert.equal(pay().estimatedPensionMonths,6);
  assert.equal(pay({pensionExempt:true}).estimatedPensionMonths,0);
  assert.equal(pay({basesByMonth:{202707:{pensionIncome:4000999}}}).months[6].p.pension,200000);
 });
 run('Health, care, employment and actual bases',()=>{
  assert.equal(p(100000,2026,1).health,10080);
  assert.equal(p(200000000,2026,1).health,4591740);
  assert.equal(p(3000000,2026,1).ltci,14170);assert.equal(p(3000000,2027,1).ltci,14990);
  assert.equal(p(2800000,2027,1,{employmentProposed:'false'}).employment,25200);
  assert.equal(p(2800000,2027,1,{employmentProposed:true}).employment,28000);
  assert.equal(p(2800000,2026,1,{employmentProposed:true}).employment,25200);
  assert.equal(p(2800000,2027,1,{employmentCovered:false}).employment,0);
  assert.ok(p(799999,2027,1).coverageReview);assert.ok(!p(800000,2027,1).coverageReview);
  assert.equal(p(2800000,2027,1,{healthBase:3000000}).health,107850);
  assert.equal(p(0,2027,1).total,0);
 });
 run('647 rows × 11 family columns, both edges, both versions',()=>{
  assert.equal(rows.length,647);let next=770;
  for(const [lo,hi,...values] of rows){
   assert.equal(next,lo);next=hi;assert.equal(values.length,11);
   for(let n=1;n<=11;n++)for(const ym of [202602,202603]){
    assert.equal(w(lo*1000,n,0,ym),values[n-1]);
    if(lo<10000)assert.equal(w(hi*1000-1,n,0,ym),values[n-1]);
   }
  }
  assert.equal(next,10001);assert.equal(w(0),0);assert.equal(w(769999),0);
 });
 run('Payment date, children, 11+, small amounts, selected rate',()=>{
  assert.equal(w(3000000,2,1,202602),44350);
  assert.equal(w(3000000,2,1),36020);assert.equal(w(3000000,3,2),0);
  assert.equal(w(5000000,4,3),139940);assert.equal(w(5000000,12),69100);
  assert.equal(w(1060000,1,0,202603,.8),0);assert.equal(w(1060000),1040);
  assert.equal(w(2800000,1,0,202701,1.2),68160);
  assert.equal(w(3000000),74350);assert.equal(w(2800000),56800);
 });
 run('High salary piecewise formula',()=>{
  for(const [v,t] of [[10000000,1507400],[10000001,1532400],[14000000,2904400],[28000000,8118000],[30000000,8902000],[45000000,14902000],[87000000,32542000],[88000000,32992000]]) assert.equal(w(v),t);
 });
 run('NET, cash, settlement and withholding invariance',()=>{
  const r=c.compareSalary(sample),a=r.y2026,b=r.y2027;
  assert.equal(a.monthlyNet,2665440);assert.equal(b.monthlyNet,2657670);
  assert.equal(b.annualWithheld,749760);assert.equal(b.tax.totalTax,849827);
  assert.equal(b.settlementDue,100067);assert.equal(b.annualNet,31791973);
  assert.equal(r.diff.net,-7770);assert.equal(r.diff.annualNet,-77856);
  assert.equal(pay({employmentProposed:true}).monthlyNet,2654870);
  for(const rate of [0.8,1,1.2]){
   const row=pay({withholding:rate});
   assert.equal(row.annualNet,b.annualNet);assert.equal(row.annualCashNet-row.settlementDue,b.annualNet);
   assert.equal(row.annualDeduction+row.annualNet,36000000);
  }
  assert.ok(pay({withholding:1.2}).settlementDue<0);
  assert.equal(pay({standardCredit:true}).monthlyNet,b.monthlyNet);
  assert.equal(pay({standardCredit:true}).tax.insuranceDeduction,0);
  assert.equal(pay({standardCredit:true}).tax.basicTaxCredit,130000);
  assert.equal(pay({mealNonTaxable:300000}).mealAllowance,200000);
 });
 run('Independent family tests and preserved credit',()=>{
  let v=pay({dependents:2,children:1,annualChildren:0});
  assert.equal(v.tax.childCredit,0);assert.equal(v.monthlyIncomeTax,18470);
  let r=c.compareSalary({...sample,familyByYear:{2027:{dependents:2,annualChildren:1}}});
  assert.equal(r.y2026.tax.childCredit,0);assert.equal(r.y2027.tax.childCredit,250000);
  assert.equal(c.childTaxCredit(3),950000);
 });
 run('Income deductions, earned credit and 8 marginal ranges',()=>{
  for(const [g,t] of [[5000000,3500000],[15000000,7500000],[45000000,12000000],[100000000,14750000],[400000000,20000000]])assert.equal(c.laborIncomeDeduction(g),t);
  for(const [g,t] of [[33000000,740000],[43000000,660000],[70000000,660000],[70320000,500000],[120000000,500000],[120600000,200000]])assert.equal(c.workTaxCreditLimit(g),t);
  assert.ok(Math.abs(c.workTaxCredit(1300000,30000000)-715000)<0.001);
  for(const [mil,t,r] of [[14,840000,.15],[50,6240000,.24],[88,15360000,.35],[150,37060000,.38],[300,94060000,.4],[500,174060000,.42],[1000,384060000,.45]]){
   assert.equal(c.grossIncomeTax(mil*1e6),t);
   assert.equal(c.bracketOf(mil*1e6+1).rate,r);
  }
 });
 run('Reject incoherent inputs',()=>{
  for(const args of [{dependents:1,children:1},{annualChildren:2},{year:2028},{month:0},{month:13},{withholding:1.1},{monthlyGross:-1},{monthlyGross:NaN},{monthlyGross:1234.5}])assert.throws(()=>pay(args),RangeError);
 });
 run('Minimum wage, status, filters, timeline',()=>{
  assert.equal(c.minWageCompare().monthlyDiff,79420);
  assert.equal(c.minWageCompare().weeklyAllowance2027,85600);
  assert.equal(c.hourlyCheck(10699).ok,false);assert.equal(c.hourlyCheck(10700).ok,true);
  assert.equal(c.hourlyCheck(0).valid,false);
  assert.deepEqual(c.countByStatus(c.CHANGES),{ok:17,partial:3,soon:2,plan:1,total:23});
  const ids=c.timelineFor().flatMap(g=>g.items.map(c=>c.id));assert.equal(ids.length,23);assert.equal(new Set(ids).size,23);
  assert.ok(c.filterChanges(['family']).some(c=>c.id==='holidays'));
  for(const k of ['child-basic','marriage-grant'])assert.equal(c.CHANGES_BY_ID[k].date,null);
  for(const x of c.CHANGES)assert.match(x.source.url,/^https:\/\/[^/]+\.(go\.kr|or\.kr|korea\.kr)\//);
 });
}
