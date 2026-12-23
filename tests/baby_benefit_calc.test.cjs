/* 부모급여 · 첫만남이용권 · 아동수당 통합 계산기 — calc.js 단위 테스트
 * 실행: node --test tests/baby_benefit_calc.test.cjs
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const C = require(path.join(__dirname, '..', 'tools', 'baby-benefit-calc', 'assets', 'calc.js'));

const BASE = C.BASIS;

test('기준값: 2026년 단가·금액', () => {
  assert.equal(BASE.year, 2026);
  assert.deepEqual(BASE.parentBenefit, [1000000, 500000]);
  assert.equal(BASE.daycareFee.age0, 584000);
  assert.equal(BASE.daycareFee.age1, 515000);
  assert.equal(BASE.daycareFee.age2, 426000);
  assert.equal(BASE.parentBenefit[0] - BASE.daycareCash.age0, 584000);
  assert.equal(BASE.daycareFee.age0 - BASE.daycareCash.age0, 168000);
  assert.equal(BASE.daycareFee.age0 - BASE.daycareFee.age1, 69000); // 상위 편성 차이 6.9만원
  assert.equal(BASE.daycareCash.age0Upper - BASE.daycareCash.age0, 69000);
  assert.equal(BASE.parentBenefit[0] - BASE.daycareCash.age0Upper, 515000);
  assert.equal(BASE.daycareCash.age1, 0);
  assert.equal(BASE.firstMeeting.first, 2000000);
  assert.equal(BASE.firstMeeting.later, 3000000);
  assert.equal(BASE.homeCare.fromMonth, 24);
  assert.equal(BASE.homeCare.toMonth, 85);
  assert.equal(BASE.homeCare.toMonth - BASE.homeCare.fromMonth + 1, 62);
  assert.equal(BASE.childAllowance.months, 156);
  assert.equal(BASE.childAllowance.maxMonth, 155);
  assert.deepEqual(BASE.ageLimitByYear, { 2026: 9, 2027: 10, 2028: 11, 2029: 12, 2030: 13 });
});

test('기본값(첫째·단태아·가정양육·수도권) 총 지원금 42,800,000원', () => {
  const r = C.totalSupport({});
  assert.equal(r.parentCash, 18000000);      // 0세 12개월×100만 + 1세 12개월×50만
  assert.equal(r.parentVoucher, 0);
  assert.equal(r.childAllowance, 15600000);  // 156개월×10만
  assert.equal(r.homeCare, 6200000);         // 62개월×10만
  assert.equal(r.firstMeeting, 2000000);
  assert.equal(r.pregnancy, 1000000);
  assert.equal(r.cashTotal, 39800000);
  assert.equal(r.voucherTotal, 3000000);
  assert.equal(r.grandTotal, 42800000);
  assert.equal(r.perChild.grand, 42800000);
  assert.equal(r.rows.length, 6);
  assert.equal(r.rows.reduce((s, x) => s + x.amount, 0), r.grandTotal);
});

test('첫만남이용권 출생순위·다태아', () => {
  assert.equal(C.firstMeetingTotal(C.normalize({ birthOrder: 'first', multiple: 1 })), 2000000);
  assert.equal(C.firstMeetingTotal(C.normalize({ birthOrder: 'later', multiple: 1 })), 3000000);
  assert.equal(C.firstMeetingTotal(C.normalize({ birthOrder: 'first', multiple: 2 })), 5000000);
  assert.equal(C.firstMeetingTotal(C.normalize({ birthOrder: 'first', multiple: 3 })), 8000000);
  assert.equal(C.firstMeetingTotal(C.normalize({ birthOrder: 'later', multiple: 2 })), 6000000);
  assert.equal(C.firstMeetingTotal(C.normalize({ birthOrder: 'later', multiple: 3 })), 9000000);
  // 다태아도 첫 출생아 1명만 200만원, 나머지는 300만원
  assert.equal(C.firstMeetingForChild(0, 'first'), 2000000);
  assert.equal(C.firstMeetingForChild(1, 'first'), 3000000);
  assert.equal(C.firstMeetingForChild(0, 'later'), 3000000);
});

test('임신·출산 진료비: 단태아 100만, 다태아 태아당 100만(140만 기본+60만 추가), 분만취약지 +20만', () => {
  assert.equal(C.pregnancyTotal(C.normalize({ multiple: 1 })), 1000000);
  assert.equal(C.pregnancyTotal(C.normalize({ multiple: 2 })), 2000000);
  assert.equal(C.pregnancyTotal(C.normalize({ multiple: 3 })), 3000000);
  assert.equal(C.pregnancyTotal(C.normalize({ multiple: 1, remote: 'yes' })), 1200000);
  assert.equal(C.pregnancyTotal(C.normalize({ multiple: 2, remote: 'yes' })), 2200000);
  assert.equal(C.pregnancyTotal(C.normalize({ multiple: 3, remote: 'yes' })), 3200000);
  assert.equal(C.pregnancyTotal(C.normalize({ multiple: 2, remote: true })), 2200000);
});

test('아동수당 지역 추가지원 6단계', () => {
  assert.equal(C.childAllowanceMonthly('metro'), 100000);
  assert.equal(C.childAllowanceMonthly('nonmetro'), 105000);
  assert.equal(C.childAllowanceMonthly('priority'), 110000);
  assert.equal(C.childAllowanceMonthly('priorityVoucher'), 120000);
  assert.equal(C.childAllowanceMonthly('special'), 120000);
  assert.equal(C.childAllowanceMonthly('specialVoucher'), 130000);
  assert.equal(C.childAllowanceMonthly('unknown'), 100000);
  assert.equal(C.totalSupport({ region: 'specialVoucher' }).childAllowance, 130000 * 156);
  assert.equal(C.totalSupport({ region: 'priorityVoucher' }).childAllowance, 120000 * 156);
});

test('어린이집 0개월 입소 — 반 편성에 따른 보육료·차액', () => {
  // auto(월령 기준): 0~11개월 0세반(58.4만+41.6만), 12~23개월 1세반(51.5만, 차액 없음)
  const auto = C.totalSupport({ daycareStart: 0, classType: 'auto' });
  assert.equal(auto.parentVoucher, 584000 * 12 + 515000 * 12); // 13,188,000
  assert.equal(auto.parentCash, 416000 * 12);                 // 4,992,000
  assert.equal(auto.homeCare, 0);
  assert.equal(auto.grandTotal, 13188000 + 4992000 + 15600000 + 3000000);
  // 0세반 고정: 12~23개월도 0세반 보육료 58.4만원, 차액 없음
  const age0 = C.totalSupport({ daycareStart: 0, classType: 'age0' });
  assert.equal(age0.parentVoucher, 584000 * 24);              // 14,016,000
  assert.equal(age0.parentCash, 416000 * 12);                // 4,992,000
  assert.equal(age0.grandTotal, 14016000 + 4992000 + 15600000 + 3000000);
  // 1세반 고정(0세 상위 편성 포함): 0~11개월 51.5만+48.5만, 12~23개월 51.5만
  const age1 = C.totalSupport({ daycareStart: 0, classType: 'age1' });
  assert.equal(age1.parentVoucher, 515000 * 24);              // 12,360,000
  assert.equal(age1.parentCash, 485000 * 12);                // 5,820,000
  assert.equal(age1.grandTotal, 12360000 + 5820000 + 15600000 + 3000000);
  // 0세는 반과 무관하게 보육료+차액 = 100만원
  assert.equal(584000 + 416000, 1000000);
  assert.equal(515000 + 485000, 1000000);
  // 12~23개월은 반과 무관하게 차액 현금 0원
  assert.equal(auto.parentCash, age0.parentCash);
});

test('어린이집 12개월·24개월·36개월 입소', () => {
  const at12 = C.totalSupport({ daycareStart: 12 });
  assert.equal(at12.parentCash, 12000000);             // 0~11개월 현금 100만
  assert.equal(at12.parentVoucher, 515000 * 12);       // 12~23개월 1세반
  assert.equal(at12.homeCare, 0);
  const at12age0 = C.totalSupport({ daycareStart: 12, classType: 'age0' });
  assert.equal(at12age0.parentVoucher, 584000 * 12);
  assert.equal(at12age0.parentCash, 12000000);

  const at24 = C.totalSupport({ daycareStart: 24 });
  assert.equal(at24.parentCash, 18000000);
  assert.equal(at24.parentVoucher, 0);                 // 24개월 이후 보육료는 합계 제외
  assert.equal(at24.homeCare, 0);

  const at36 = C.totalSupport({ daycareStart: 36 });
  assert.equal(at36.homeCare, 100000 * 12);            // 24~35개월만 가정양육수당
});

test('입력 정규화·클램프·비숫자', () => {
  assert.equal(C.normalize({ daycareStart: '' }).daycare, null);
  assert.equal(C.normalize({ daycareStart: '   ' }).daycare, null);
  assert.equal(C.normalize({ daycareStart: null }).daycare, null);
  assert.equal(C.normalize({ daycareStart: undefined }).daycare, null);
  assert.equal(C.normalize({ daycareStart: 'abc' }).daycare, null);
  assert.equal(C.normalize({ daycareStart: '12.6' }).daycare, 13);
  assert.equal(C.normalize({ daycareStart: -5 }).daycare, 0);
  assert.equal(C.normalize({ daycareStart: 200 }).daycare, 86);
  assert.equal(C.normalize({ daycareStart: '12개월' }).daycare, 12);
  assert.equal(C.normalize({ daycareStart: '1,2' }).daycare, 12);
  assert.equal(C.normalize({ multiple: 0 }).multiple, 1);
  assert.equal(C.normalize({ multiple: 9 }).multiple, 3);
  assert.equal(C.normalize({ multiple: 'x' }).multiple, 1);
  assert.equal(C.normalize({ multiple: '2' }).multiple, 2);
  assert.equal(C.normalize({ birthOrder: 'later' }).order, 'later');
  assert.equal(C.normalize({ birthOrder: 'x' }).order, 'first');
  assert.equal(C.normalize({ region: 'x' }).region, 'metro');
  assert.equal(C.normalize({ classType: 'x' }).classType, 'auto');
  assert.equal(C.normalize({ classType: 'age1' }).classType, 'age1');
  assert.equal(C.normalize({ remote: 'yes' }).remote, true);
  assert.equal(C.normalize({ remote: 'no' }).remote, false);
});

test('월별 타임라인 156개월·13구간·합계 일치', () => {
  const tl = C.monthlyTimeline({});
  assert.equal(tl.months.length, 156);
  assert.equal(tl.bands.length, 13);
  assert.equal(tl.m0.grand, 1100000);   // 부모급여 100만 + 아동수당 10만
  assert.equal(tl.m12.grand, 600000);   // 부모급여 50만 + 아동수당 10만
  assert.equal(tl.m24.grand, 200000);   // 가정양육수당 10만 + 아동수당 10만
  assert.equal(tl.months[85].grand, 200000);
  assert.equal(tl.months[86].grand, 100000);
  assert.equal(tl.months[155].grand, 100000);
  assert.equal(tl.bands[0].label, '0~11개월 (0세)');
  assert.equal(tl.bands[12].label, '144~155개월 (12세)');
  assert.equal(tl.bands.reduce((s, b) => s + b.grand, 0), tl.total.grandTotal - tl.oneTime);
  assert.equal(tl.months.reduce((s, m) => s + m.grand, 0), tl.total.grandTotal - tl.oneTime);
  assert.equal(tl.oneTime, tl.total.firstMeeting + tl.total.pregnancy);
  // 다태아는 가족 합계로 곱해진다
  const twins = C.monthlyTimeline({ multiple: 2 });
  assert.equal(twins.m0.grand, 2200000);
  assert.equal(twins.total.grandTotal, tl.total.grandTotal * 2 - tl.total.firstMeeting * 2 + 5000000);
});

test('어린이집 차액 비교 — 시나리오·선택·차이', () => {
  const cp = C.daycareCompare({ daycareStart: 0 });
  assert.equal(cp.scenarios.length, 5);
  assert.equal(cp.home.key, 'none');
  assert.equal(cp.selectedKey, '0');
  assert.equal(cp.selected.startMonth, 0);
  assert.ok(cp.diff < 0); // 어린이집 이용 시 가정양육수당이 빠져 총액이 줄어든다
  assert.equal(cp.diff, cp.selected.grandTotal - cp.home.grandTotal);
  assert.equal(cp.diffCash, cp.selected.cashTotal - cp.home.cashTotal);
  assert.equal(cp.diffVoucher, cp.selected.voucherTotal - cp.home.voucherTotal);
  assert.equal(cp.home.grandTotal, C.totalSupport({}).grandTotal);

  const cp6 = C.daycareCompare({ daycareStart: 6 });
  assert.deepEqual(cp6.scenarios.map((s) => s.key), ['none', '0', '6', '12', '24', '36']);
  assert.equal(cp6.selectedKey, '6');

  const cpNone = C.daycareCompare({});
  assert.equal(cpNone.selectedKey, 'none');
  assert.equal(cpNone.diff, 0);
});

test('모든 조합에서 금액이 유한한 정수이고 항목 합 = 총액', () => {
  const orders = ['first', 'later'];
  const mults = ['1', '2', '3'];
  const starts = ['', '0', '5', '12', '23', '24', '36', '60', '86', 'abc', '-3', '999'];
  const classes = ['auto', 'age0', 'age1', 'x'];
  const regions = Object.keys(C.BASIS.childAllowance.regionAdd);
  for (const birthOrder of orders) {
    for (const multiple of mults) {
      for (const daycareStart of starts) {
        for (const classType of classes) {
          for (const region of regions) {
            for (const remote of ['no', 'yes']) {
              const r = C.totalSupport({ birthOrder, multiple, daycareStart, classType, region, remote });
              for (const key of ['firstMeeting', 'pregnancy', 'parentCash', 'parentVoucher', 'childAllowance', 'homeCare', 'cashTotal', 'voucherTotal', 'grandTotal']) {
                assert.ok(Number.isFinite(r[key]) && r[key] >= 0 && Number.isInteger(r[key]), key + ' ' + r[key]);
              }
              assert.equal(r.cashTotal, r.parentCash + r.childAllowance + r.homeCare);
              assert.equal(r.voucherTotal, r.firstMeeting + r.pregnancy + r.parentVoucher);
              assert.equal(r.grandTotal, r.cashTotal + r.voucherTotal);
              assert.equal(r.rows.reduce((s, x) => s + x.amount, 0), r.grandTotal);
              assert.equal(Math.round(r.perChild.grand * r.multiple), r.grandTotal);
            }
          }
        }
      }
    }
  }
});

test('다태아 총액 — 쌍둥이·세쌍둥이', () => {
  const twins = C.totalSupport({ birthOrder: 'first', multiple: 2 });
  assert.equal(twins.firstMeeting, 5000000);
  assert.equal(twins.pregnancy, 2000000);
  assert.equal(twins.parentCash, 36000000);
  assert.equal(twins.childAllowance, 31200000);
  assert.equal(twins.homeCare, 12400000);
  assert.equal(twins.grandTotal, 36000000 + 31200000 + 12400000 + 5000000 + 2000000);
  assert.equal(twins.perChild.grand, twins.grandTotal / 2);

  const triplets = C.totalSupport({ birthOrder: 'first', multiple: 3 });
  assert.equal(triplets.firstMeeting, 8000000);
  assert.equal(triplets.pregnancy, 3000000);
  assert.equal(triplets.grandTotal, 54000000 + 46800000 + 18600000 + 8000000 + 3000000);
});
