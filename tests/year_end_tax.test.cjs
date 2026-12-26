'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const C = require('../tools/year-end-tax-calc/assets/calc.js');
const {cardDeduction: card, simulate: sim} = C;
const million = 1_000_000;
const gross = 40 * million;

test('최저사용금액 직전, 동일, 초과와 총급여 누락', () => {
  for (const credit of [9_999_999, 10_000_000, 10_000_001, 10_000_020]) {
    const r = card({gross, credit});
    assert.equal(r.eligible, credit > 10_000_000);
    assert.equal(r.totalDeduction, credit === 10_000_020 ? 3 : 0);
    assert.equal(r.deductions.rawSum - r.deductions.cut, r.deductions.computed);
  }
  assert.equal(card({credit: gross}).totalDeduction, 0);
  assert.equal(card({gross: 0, market: gross}).totalDeduction, 0);
  assert.equal(card({gross, credit:'1e7'}).total, 10_000_000);
  assert.equal(card({gross, credit:'12만원'}).total, 0);
});

test('신용 → 체크·문화 → 시장·교통 순으로 문턱 차감', () => {
  assert.equal(card({gross, credit:8e6, debit:3e6, market:1e6}).totalDeduction, 700000);
  assert.equal(card({gross, credit:8e6, culture:1e6, transit:2e6}).totalDeduction, 400000);
  assert.equal(card({gross:5e7, credit:15e6, debit:5e6, culture:8e5, market:12e5, transit:6e5}).totalDeduction, 2835000);
});

test('자녀 수 가산 및 추가한도는 급여 구간별로 적용', () => {
  for (const children of [0,1,2,3]) {
    const lo = card({gross:7e7, children, market:5e7});
    const hi = card({gross:70000001, children, market:5e7});
    assert.equal(lo.totalDeduction, 6e6 + Math.min(children,2)*500000);
    assert.equal(hi.totalDeduction, 4.5e6 + Math.min(children,2)*250000);
  }
  assert.equal(card({gross, credit:4e7, transit:500000}).totalDeduction, 3200000);
});

test('7천만원 초과자는 문화체육을 결제수단별로 한 번만 합산', () => {
  const input = {gross:8e7, credit:2e7, culture:1e6, cultureDebit:500000};
  const r = card(input);
  assert.equal(r.total, 21e6);
  assert.equal(r.totalDeduction, 225000);
  assert.equal(r.extraSource, 0);
  assert.equal(card({...input, gross:7e7}).totalDeduction, 675000);
  assert.equal(C.marginalRates(input).rows.find(x=>x.key==='credit').gain,15000);
  assert.equal(C.marginalRates({gross,credit:9950000}).best.gain,20000);
});

test('추가 공제 없는 소비를 추천하지 않고 한도 직전 1원까지 검증', () => {
  assert.equal(C.optimizeExtra({gross},1e6).spent,0);
  const almost = {gross,credit:1e7,market:14999998};
  assert.equal(C.optimizeExtra(almost,10e6).spent,2);
  assert.equal(C.fillToCap({gross:5e8}).needed,136250000);
  assert.equal(C.fillToCap({gross:0}).achievable,false);
  for (const g of [1e7,7e7,70000001,2e9]) {
    for (const credit of [0, 13579003, 49000000]) {
      const x = Object.freeze({gross:g,credit,market:513097,children:1});
      const r = C.fillToCap(x);
      assert.equal(r.remaining,r.cap-card(x).totalDeduction);
      assert.equal(card({...x,market:x.market+r.needed}).totalDeduction,r.cap);
      if (r.needed) assert.ok(card({...x,market:x.market+r.needed-1}).totalDeduction<r.cap);
    }
  }
});

test('기납부세액 미입력, 추가납부, 정산 일치, 환급', () => {
  const a={gross:8e7};
  const amount = 8183774;
  for (const paid of [undefined,null,'','  ']) assert.equal(sim({...a,paid}).refund,null);
  for (const paid of [0,'0',amount-1,amount,amount+1]) assert.equal(sim({...a,paid}).refund,Number(paid)-amount);
});

test('상·하반기 국민연금 기준과 실제 납부액 0원', () => {
  assert.equal(sim({gross:8e7}).nationalPension,3693600);
  assert.equal(sim({gross:6e7}).nationalPension,2850000);
  assert.equal(sim({gross:0}).nationalPension,0);
  const r=sim({gross,nationalPension:0,socialInsurance:0,pension:1e6});
  assert.equal(r.nationalPension,0);
  assert.equal(r.socialPaid,0);
  assert.equal(r.standardCredit,130000);
  assert.equal(r.specialApplied,150000);
  assert.equal(r.itemizedTax-r.standardTax,143000);
});

test('표준 선택 시 보험료·월세·특별세액공제 중복 배제, 연금 유지', () => {
  const input={gross:5e7,socialInsurance:10000,rent:100000,education:100000,pension:1e6};
  const r=sim(input);
  assert.ok(r.standard);
  assert.equal(r.socialInsurance,0);
  assert.equal(r.specialApplied,150000);
  const full=sim({...input,rent:1e7});
  assert.equal(full.standardCredit,0);
  assert.equal(full.socialInsurance,10000);
  assert.equal(full.specialApplied,1865000);
});

test('월세 및 연금 한도와 공제율 급여 경계', () => {
  const x={rent:12e6,pension:9e6,irp:4e6};
  for (const [g,r,p] of [[55e6,17e5,135e4],[55000001,15e5,108e4],[8e7,15e5,108e4],[80000001,0,108e4]]) {
    const y=sim({...x,gross:g});
    assert.equal(y.rent.credit,r);
    assert.equal(y.pension.credit,p);
  }
  assert.equal(sim({gross,pension:9e6}).pension.eligible,6e6);
  assert.equal(sim({gross,irp:9e6}).pension.eligible,9e6);
});

test('의료비 문턱 한 번 차감, 일반 가족 한도, 특례 적용 순서', () => {
  assert.equal(sim({gross,medical:1200000}).medical.credit,0);
  assert.equal(sim({gross,medicalFamily:10e6,medical:1e6}).medical.credit,1200000);
  const m=sim({gross,medicalFamily:5e5,medical:2e5,premature:1e6,infertility:1e6}).medical;
  assert.equal(m.premature,5e5);
  assert.equal(m.credit,4e5);
});

test('교육비 인별 한도 및 일반기부금 소득 한도', () => {
  const e=sim({gross,school:[4e6,1e6],college:[12e6],education:2e6}).education;
  assert.equal(e.base,15e6);
  assert.equal(e.credit,2250000);
  assert.equal(sim({gross,donation:1e7}).donation.base,8625000);
  assert.equal(sim({gross,religious:1e7,donation:1e6}).donation.base,3875000);
  assert.equal(sim({gross:1e8,donation:11e6}).donation.credit,18e5);
});

test('누진 8구간 연속성 및 자녀공제 한도', () => {
  for (const b of C.BASIS.brackets.slice(0,-1)) {
    assert.ok(Math.abs(C.bracketTax(b[0]+1)-C.bracketTax(b[0]))<1);
  }
  assert.equal(C.laborIncomeDeduction(1e9),2e7);
  assert.equal(C.childTaxCredit(3),950000);
  assert.equal(sim({gross:1e8,children:3,dependents:1}).childCredit,250000);
  const low=sim({gross:1e7,children:1,dependents:1});
  // 10,000,000 - 5,500,000 - 3,000,000 - 474,804 - 496,740 = 528,456
  // 산출세액 31,707 - 근로소득세액공제 17,438 = 적용 가능한 자녀공제 14,269.
  assert.equal(low.childCredit,14269);
  assert.equal(low.determinedTax,0);
  assert.equal(sim({gross:5e6,children:1,dependents:1}).childCredit,0);
});

test('입력값 조합별 세액 등식과 소득공제 단조성', () => {
  for(let i=1;i<=1500;i++){
    const a={gross:i*100003,dependents:i%5,children:i%3,paid:i*1007,
      rent:i%2*3e6,medical:i%4*1e6,pension:i%7*1e6};
    const r=sim({...a,cardDeduction:2e6});
    assert.ok(r.determinedTax<=sim(a).determinedTax);
    assert.equal(r.determinedTax,Math.min(r.standardTax,r.itemizedTax));
    assert.equal(r.determinedNational,r.grossTax-r.workCredit-r.childCredit-r.standardCredit-r.specialApplied);
    assert.ok(r.determinedNational>=0);
    assert.equal(r.refund+r.determinedTax,a.paid);
  }
});
