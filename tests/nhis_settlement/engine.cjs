'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require(process.env.NHIS_ENGINE?require('path').resolve(process.env.NHIS_ENGINE):'../../tools/nhis-settlement-calc/assets/calc.js');
const eq=assert.deepStrictEqual;
const S=p=>C.settlement({year:2026,payTotal:36000000,workMonths:12,chargeMonths:12,prevWage:3000000,...p});
const D=(amount,n=1)=>S({paidMode:'total',paidHealth:1294200-amount,paidLtci:170040,installments:n});
const R=p=>C.raiseSim({year:2026,curMonthly:3000000,prevWage:3000000,...p});
const E=p=>C.outsideIncome({billingYear:2027,billingMonth:11,...p});
for(const [y,h,l,cap,icap] of [[2026,107850,14170,9183480,4591740],[2027,107850,14990,9431580,4715790]]){
 test('monthly '+y,()=>{const r=C.monthlyPremium(3000000,y);eq([r.healthWorker,r.ltciWorker,r.workerTotal],[h,l,h+l]);});
 test('min/max '+y,()=>{eq(C.monthlyPremium(1,y).healthTotal,20160);eq(C.monthlyPremium(200000000,y).healthTotal,cap);eq(E({billingYear:y,business:2000000000}).health,icap);});
 test('ten-won boundaries '+y,()=>{for(const x of [280389,280390,3500000,4000001,127725730,131176356,999999999]){
  const r=C.monthlyPremium(x,y);eq(r.healthWorker,Math.min(cap/2,Math.max(10080,Math.floor(x*3595/1000000)*10)));eq(r.workerTotal,r.employerTotal);eq(r.workerTotal%10,0);
 }});
}
test('year split +820',()=>{const r=S();eq([r.newAnnual.worker,r.diff.worker,r.aprilBurden,r.nextMonthly.workerTotal-r.annualMonthly.workerTotal],[1464240,0,122840,820]);});
test('separate caps',()=>{const r=S({payTotal:2400000000});eq([r.annualMonthly.healthTotal,r.nextMonthly.healthTotal],[9183480,9431580]);});
test('refund example',()=>{const r=S({prevWage:3500000});eq([r.diff.worker,r.aprilBurden],[-243960,-121120]);});
for(const diff of [-200000,-122841,-122840,-122839,-1,0,1,10079,10080,10081,20160]){
 test('signed cash '+diff,()=>{const r=D(diff);eq(r.aprilBurden,122840+diff);eq(r.aprilDeduction-r.aprilRefund,r.aprilBurden);
 eq(r.installment.eligible,diff>=10080);eq(r.kind,diff<0?'refund':diff?'add':'none');eq(r.diff.health+r.diff.ltci,diff);});
}
for(let n=1;n<=12;n++)test('installments '+n,()=>{
 const r=D(10081,n),p=r.installment;eq(p.rows.length,n);
 eq(p.rows.reduce((a,b)=>a+b.amount,0),10081);eq(r.aprilBurden,122840+p.rows[0].amount);
 eq(p.rows[0].amount,10081-Math.floor(10081/n/10)*10*(n-1));
 eq(p.rows.at(-1).month,(n+2)%12+1);eq(p.rows.at(-1).year,n>=10?2028:2027);
});
test('under threshold forced one',()=>{eq(D(10079,12).installment.count,1);eq(D(-10080,12).installment.rows,[]);});
test('zero balance offset',()=>{let r=S({paidMode:'total',paidHealth:1294210,paidLtci:170030});eq([r.diff.health,r.diff.ltci,r.kind],[-10,10,'none']);});
test('unregistered 2028',()=>{let r=S({year:2027,prevWage:2500000});eq(r.valid,true);eq(r.nextMonthly,null);eq(r.aprilBurden,null);eq(r.installment.eligible,null);eq(r.installment.rows,[]);eq(R({year:2027}).aprilA,null);eq(C.yearInfo(2028),null);});
for(const p of [{year:2028},{year:2026.1},{workMonths:0},{workMonths:13},{workMonths:1.5},{chargeMonths:0},{workMonths:6,chargeMonths:7},{prevWage:0},{payTotal:-1},{payTotal:NaN},{payTotal:'1e5'},{payTotal:Infinity},{payTotal:9e16},{paidMode:'total',paidHealth:0},{paidMode:'total',paidHealth:-1,paidLtci:0},{installments:13},{installments:1.2},{installments:0}]){
 test('reject '+String(Object.values(p))+' '+Object.keys(p),()=>eq(S(p).valid,false));
}
test('retire 6/5',()=>{let r=S({mode:'retire',workMonths:6,chargeMonths:5,payTotal:18000000,prevWage:2400000,installments:12});
 eq([r.newAnnual.worker,r.nextMonthly,r.aprilBurden,r.installment.rows],[610100,null,null,[]]);});
test('retire zero charge',()=>{let r=S({mode:'retire',workMonths:1,chargeMonths:0,prevWage:0});eq([r.newAnnual.worker,r.diff.worker],[0,0]);});
test('retire direct, continuation',()=>{for(const keep of [true,false]){
 const r=S({mode:'retire',outstanding:50000,continuePlan:keep,paidMode:'total',paidHealth:1304200,paidLtci:170040});
 eq([r.diff.worker,r.retirement.dueNow,r.retirement.remaining],[-10000,keep?-10000:40000,keep?50000:0]);}});
test('raise split',()=>{let r=R();eq([r.newAnnualWorker,r.aprilA,r.aprilB],[1464240,122840,122840]);});
test('raise refund',()=>{let r=R({prevWage:3500000,changeMonth:1});eq([r.aprilA,r.aprilB],[-121120,122840]);});
test('raise equality 144 cases',()=>{for(let m=1;m<=12;m++)for(const pct of [-50,-1,0,1,4.5,100])for(const bonus of [0,5000000]){
 let r=R({changeMonth:m,raiseRate:pct,bonus});eq(r.paidA+r.settleA,r.newAnnualWorker);eq(r.paidB+r.settleB,r.newAnnualWorker);eq(r.aprilB,122840+r.settleB+(r.nextMonthly.workerTotal-122840));eq(r.totalEqual,true);
}});
test('raise invalid',()=>{for(const p of [{changeMonth:0},{changeMonth:13},{raiseRate:-100},{bonus:-1}]) eq(R(p).valid,false);});
test('raise installments',()=>{let r=R({bonus:5000000,installments:12});eq(r.planA.rows.length,12);eq(r.aprilA,r.nextMonthly.workerTotal+r.planA.rows[0].amount);});
for(const x of [9999999,10000000,10000001])test('finance '+x,()=>{eq(E({interest:x-1,dividend:1}).financeCounted,x<=10000000?0:x);eq(E({interest:x,financeTaxed:false}).financeCounted,x);});
for(const x of [19999999,20000000,20000001])test('outside '+x,()=>{let r=E({business:x});eq(r.liable,x>20000000);eq(r.monthlyTotal,0);eq(r.inputValid,true);});
test('outside mixed',()=>{let r=E({interest:12000000,pension:18000000});eq([r.total,r.over,r.weightedAnnual,r.health,r.ltci,r.monthlyTotal],[30000000,10000000,7000000,41940,5820,47760]);});
test('outside wage',()=>{eq(E({wageExtra:44000000}).health,71900);eq(E({business:32000000}).monthlyTotal,81890);});
for(const m of [1,10,11,12])test('source month '+m,()=>{let r=E({billingMonth:m});eq([r.incomeYear,r.pensionYear],[m<=10?2025:2026,2026]);});
test('outside mismatch',()=>{for(const p of [{billingMonth:0},{billingMonth:13},{incomeYear:2027},{pensionYear:2025},{business:-1},{billingYear:2028}])eq(E(p).inputValid,false);});
test('checklist schema',()=>eq(C.CHECKLIST.map(x=>x.id),'payslip bonus midyear april calc install deadline change withhold nextmonth outcome income-monthly'.split(' ').map(x=>'ck-'+x)));
