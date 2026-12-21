/* =========================================================================
   부모급여 · 첫만남이용권 · 아동수당 통합 계산기 — 계산 엔진 (순수 함수)
   근거(2026년 12월 현행):
   - 아동수당법 [시행 2026. 9. 10.] 제4조·제10조:
     아동수당 만 9세 미만 월 10만원(2026년) → 2030년 13세 미만까지 매년 1세 상향.
     2017년 이후 출생아는 13세 생일이 속한 달의 전달까지 지급(부칙 제2조).
     지역 추가: 수도권 10만 · 비수도권 10.5만 · 인구감소 우대 11만 · 특별 12만
     (인구감소지역에서 지역사랑상품권으로 받으면 +1만원 → 최대 13만원).
   - 아동수당법 시행령 [시행 2026. 12. 3.] 제10조의3(첫만남이용권):
     첫째 출생아 200만원, 둘째 이후 출생아 300만원. 출생일부터 2년 사용.
     다태아는 출생순위대로 각각 지급(첫 출산 쌍둥이 = 200만 + 300만 = 500만원).
   - 아동수당법 제4조⑤·제10조⑤(부모급여): 2세 미만(0~23개월) 0세 월 100만원,
     1세 월 50만원. 어린이집 이용 시 영유아보육료 바우처를 뺀 차액을 현금 지급:
     0세(0~11개월) 0세반 보육료 58.4만원 → 차액 41.6만원,
     1세(12~23개월) 1세반 보육료 51.5만원 → 차액 없음.
     0세가 1세반에 상위 편성되면 보육료 51.5만원 → 차액 48.5만원(41.6+6.9).
   - 임신·출산 진료비(국민건강보험법 제50조, 국민행복카드): 단태아 100만원,
     다태아 140만원 기본 + 태아당 100만원이 되도록 추가(쌍둥이 200만·세쌍둥이 300만).
     분만취약지 거주 임산부 +20만원.
   - 가정양육수당: 어린이집·유치원·종일제 아이돌봄 미이용 24~86개월 미만
     (초등학교 취학년도 2월까지) 월 10만원. (농어촌·장애아동 차등은 안내만.)
   ========================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BabyBenefitCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var BASIS = {
    year: 2026,
    // 부모급여(현금) — 0세(0~11개월) 100만원, 1세(12~23개월) 50만원
    parentBenefit: [1000000, 500000],
    parentBenefitMonths: 24,
    // 2026년 영유아보육료 단가(기본보육)
    daycareFee: { age0: 584000, age1: 515000 },
    // 어린이집 이용 시 부모급여 차액(현금) — 0세반 41.6만, 0세 1세반 상위편성 48.5만, 1세 0원
    daycareCash: { age0: 416000, age0Upper: 485000, age1: 0 },
    // 첫만남이용권
    firstMeeting: { first: 2000000, later: 3000000, useYears: 2 },
    // 아동수당
    childAllowance: {
      base: 100000,
      maxMonth: 155, // 0~155개월 = 156개월(13세 생일이 속한 달의 전달까지)
      months: 156,
      regionAdd: { metro: 0, nonmetro: 5000, priority: 10000, special: 20000, specialVoucher: 30000 }
    },
    // 임신·출산 진료비(국민행복카드)
    birthVoucher: { single: 1000000, multipleBase: 1400000, perFetus: 1000000, remoteAdd: 200000 },
    // 가정양육수당
    homeCare: { fromMonth: 24, toMonth: 85, monthly: 100000 },
    // 아동수당 연령 상향(2026년 9세 → 2030년 13세 미만)
    ageLimitByYear: { 2026: 9, 2027: 10, 2028: 11, 2029: 12, 2030: 13 }
  };

  var REGION_NAMES = {
    metro: '수도권 (월 100,000원)',
    nonmetro: '비수도권 (월 105,000원)',
    priority: '인구감소지역 우대 (월 110,000원)',
    special: '인구감소지역 특별 (월 120,000원)',
    specialVoucher: '인구감소지역 특별 + 지역사랑상품권 (월 130,000원)'
  };

  /* --------------------------------------------------------------- 숫자 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var s = String(v === null || v === undefined ? '' : v).replace(/[,\s원]/g, '');
    if (s === '') return 0;
    var n = Number(s);
    return isFinite(n) ? n : 0;
  }

  function clampInt(v, lo, hi) {
    var n = Math.round(num(v));
    if (!isFinite(n)) n = lo;
    return Math.max(lo, Math.min(hi, n));
  }

  /* ------------------------------------------------------------ 입력 정규화 */

  function normalize(input) {
    input = input || {};
    var order = input.birthOrder === 'later' ? 'later' : 'first';
    var multiple = clampInt(input.multiple === undefined || input.multiple === '' ? 1 : input.multiple, 1, 3);
    var dRaw = input.daycareStart;
    var daycare = null;
    if (dRaw !== null && dRaw !== undefined && String(dRaw).trim() !== '') {
      var dNum = Math.round(num(dRaw));
      if (isFinite(dNum)) daycare = Math.max(0, Math.min(86, dNum));
    }
    var region = Object.prototype.hasOwnProperty.call(BASIS.childAllowance.regionAdd, input.region) ? input.region : 'metro';
    var remote = input.remote === 'yes' || input.remote === true;
    return { order: order, multiple: multiple, daycare: daycare, region: region, remote: remote };
  }

  function orderName(order) { return order === 'later' ? '둘째 이상' : '첫째'; }
  function multipleName(multiple) {
    return multiple === 3 ? '세쌍둥이 이상' : (multiple === 2 ? '쌍둥이' : '단태아');
  }
  function regionName(region) { return REGION_NAMES[region] || REGION_NAMES.metro; }
  function daycareName(daycare) {
    return daycare === null ? '가정양육 (어린이집 미이용)' : '어린이집 ' + daycare + '개월 입소';
  }

  /* ------------------------------------------------------- 월별 금액 (1명) */

  function childAllowanceMonthly(region) {
    var add = BASIS.childAllowance.regionAdd[region];
    if (add === undefined) add = 0;
    return BASIS.childAllowance.base + add;
  }

  function monthAmount(month, n) {
    var inDaycare = n.daycare !== null && month >= n.daycare;
    var parentCash = 0, parentVoucher = 0, homeCare = 0, childAllowance = 0;

    if (month < 12) {
      parentCash = inDaycare ? BASIS.daycareCash.age0 : BASIS.parentBenefit[0];
    } else if (month < 24) {
      parentCash = inDaycare ? BASIS.daycareCash.age1 : BASIS.parentBenefit[1];
    }

    if (inDaycare && month < 24) {
      parentVoucher = month < 12 ? BASIS.daycareFee.age0 : BASIS.daycareFee.age1;
    }

    if (month >= BASIS.homeCare.fromMonth && month <= BASIS.homeCare.toMonth && !inDaycare) {
      homeCare = BASIS.homeCare.monthly;
    }

    if (month <= BASIS.childAllowance.maxMonth) {
      childAllowance = childAllowanceMonthly(n.region);
    }

    return {
      parentCash: parentCash,
      parentVoucher: parentVoucher,
      homeCare: homeCare,
      childAllowance: childAllowance,
      cash: parentCash + homeCare + childAllowance,
      grand: parentCash + parentVoucher + homeCare + childAllowance
    };
  }

  /* ------------------------------------------------------------- 일시금 */

  function firstMeetingForChild(index, order) {
    // 이번 출생의 자녀를 출생순위대로: 첫째(앞선 자녀 없음)의 첫 아이만 200만원, 나머지 300만원
    var isFirst = order === 'first' && index === 0;
    return isFirst ? BASIS.firstMeeting.first : BASIS.firstMeeting.later;
  }

  function firstMeetingTotal(n) {
    var total = 0;
    for (var i = 0; i < n.multiple; i++) total += firstMeetingForChild(i, n.order);
    return total;
  }

  function pregnancyTotal(n) {
    var base = n.multiple === 1
      ? BASIS.birthVoucher.single
      : Math.max(BASIS.birthVoucher.multipleBase, BASIS.birthVoucher.perFetus * n.multiple);
    if (n.remote) base += BASIS.birthVoucher.remoteAdd;
    return base;
  }

  /* -------------------------------------------------------- 1. 총 지원금 */

  function totalSupport(input) {
    var n = normalize(input);
    var mult = n.multiple;
    var perChild = { parentCash: 0, parentVoucher: 0, childAllowance: 0, homeCare: 0 };
    for (var m = 0; m < BASIS.childAllowance.months; m++) {
      var a = monthAmount(m, n);
      perChild.parentCash += a.parentCash;
      perChild.parentVoucher += a.parentVoucher;
      perChild.childAllowance += a.childAllowance;
      perChild.homeCare += a.homeCare;
    }

    var firstMeeting = firstMeetingTotal(n);
    var pregnancy = pregnancyTotal(n);
    var parentCash = perChild.parentCash * mult;
    var parentVoucher = perChild.parentVoucher * mult;
    var childAllowance = perChild.childAllowance * mult;
    var homeCare = perChild.homeCare * mult;

    var cashTotal = parentCash + childAllowance + homeCare;
    var voucherTotal = firstMeeting + pregnancy + parentVoucher;
    var grandTotal = cashTotal + voucherTotal;

    // 1명당 평균(일시금·진료비 포함) — 단태아면 총 지원금과 같다
    var perChildCash = cashTotal / mult;
    var perChildVoucher = voucherTotal / mult;
    var perChildGrand = grandTotal / mult;

    return {
      valid: true,
      order: n.order,
      orderName: orderName(n.order),
      multiple: mult,
      multipleName: multipleName(mult),
      daycare: n.daycare,
      daycareName: daycareName(n.daycare),
      region: n.region,
      regionName: regionName(n.region),
      remote: n.remote,
      childAllowanceMonthly: childAllowanceMonthly(n.region),
      firstMeeting: firstMeeting,
      pregnancy: pregnancy,
      parentCash: parentCash,
      parentVoucher: parentVoucher,
      childAllowance: childAllowance,
      homeCare: homeCare,
      cashTotal: cashTotal,
      voucherTotal: voucherTotal,
      grandTotal: grandTotal,
      perChild: {
        firstMeeting: firstMeeting / mult,
        pregnancy: pregnancy / mult,
        parentCash: perChild.parentCash,
        parentVoucher: perChild.parentVoucher,
        childAllowance: perChild.childAllowance,
        homeCare: perChild.homeCare,
        cash: perChildCash,
        voucher: perChildVoucher,
        grand: perChildGrand
      },
      rows: [
        { key: 'firstMeeting', label: '첫만남이용권', kind: 'voucher', kindLabel: '바우처(포인트)', amount: firstMeeting },
        { key: 'pregnancy', label: '임신·출산 진료비 (국민행복카드)', kind: 'voucher', kindLabel: '바우처', amount: pregnancy },
        { key: 'parentCash', label: '부모급여 (현금·어린이집 차액)', kind: 'cash', kindLabel: '현금', amount: parentCash },
        { key: 'parentVoucher', label: '부모급여 보육료 (어린이집 바우처)', kind: 'voucher', kindLabel: '바우처', amount: parentVoucher },
        { key: 'childAllowance', label: '아동수당 (0~155개월)', kind: 'cash', kindLabel: '현금', amount: childAllowance },
        { key: 'homeCare', label: '가정양육수당 (24~85개월)', kind: 'cash', kindLabel: '현금', amount: homeCare }
      ]
    };
  }

  /* ------------------------------------------------ 2. 월별·연령별 타임라인 */

  function bandLabel(from) {
    var to = from + 11;
    return from + '~' + to + '개월 (' + Math.floor(from / 12) + '세)';
  }

  function monthlyTimeline(input) {
    var n = normalize(input);
    var mult = n.multiple;
    var months = [];
    for (var m = 0; m < BASIS.childAllowance.months; m++) {
      var a = monthAmount(m, n);
      months.push({
        month: m,
        parentCash: a.parentCash * mult,
        parentVoucher: a.parentVoucher * mult,
        childAllowance: a.childAllowance * mult,
        homeCare: a.homeCare * mult,
        cash: a.cash * mult,
        grand: a.grand * mult
      });
    }

    var bands = [];
    var bandCount = Math.ceil(BASIS.childAllowance.months / 12);
    for (var b = 0; b < bandCount; b++) {
      var from = b * 12;
      var to = Math.min(from + 11, BASIS.childAllowance.months - 1);
      var sum = { parentCash: 0, parentVoucher: 0, childAllowance: 0, homeCare: 0, cash: 0, grand: 0 };
      for (var i = from; i <= to; i++) {
        sum.parentCash += months[i].parentCash;
        sum.parentVoucher += months[i].parentVoucher;
        sum.childAllowance += months[i].childAllowance;
        sum.homeCare += months[i].homeCare;
        sum.cash += months[i].cash;
        sum.grand += months[i].grand;
      }
      bands.push({
        from: from,
        to: to,
        count: to - from + 1,
        label: bandLabel(from),
        parentCash: sum.parentCash,
        parentVoucher: sum.parentVoucher,
        childAllowance: sum.childAllowance,
        homeCare: sum.homeCare,
        cash: sum.cash,
        grand: sum.grand
      });
    }

    var t = totalSupport(input);
    return {
      valid: true,
      months: months,
      bands: bands,
      total: t,
      m0: months[0],
      m12: months[12],
      m24: months[24],
      oneTime: t.firstMeeting + t.pregnancy
    };
  }

  /* -------------------------------------------- 3. 어린이집 이용 차액 비교 */

  function scenarioFor(start, input) {
    var copy = {};
    for (var k in input) { if (Object.prototype.hasOwnProperty.call(input, k)) copy[k] = input[k]; }
    copy.daycareStart = start === null ? '' : start;
    var t = totalSupport(copy);
    return {
      key: start === null ? 'none' : String(start),
      startMonth: start,
      label: start === null ? '가정양육 (미이용)' : start + '개월 입소',
      parentCash: t.parentCash,
      parentVoucher: t.parentVoucher,
      childAllowance: t.childAllowance,
      homeCare: t.homeCare,
      firstMeeting: t.firstMeeting,
      pregnancy: t.pregnancy,
      cashTotal: t.cashTotal,
      voucherTotal: t.voucherTotal,
      grandTotal: t.grandTotal,
      daycareVoucher: t.parentVoucher
    };
  }

  function daycareCompare(input) {
    var n = normalize(input);
    var starts = [null, 0, 12, 24, 36];
    if (n.daycare !== null && starts.indexOf(n.daycare) === -1) {
      starts.push(n.daycare);
      starts.sort(function (a, b) {
        if (a === null) return -1;
        if (b === null) return 1;
        return a - b;
      });
    }
    var scenarios = starts.map(function (s) { return scenarioFor(s, input); });
    var home = scenarios[0];
    var selectedKey = n.daycare === null ? 'none' : String(n.daycare);
    var selected = scenarios.filter(function (s) { return s.key === selectedKey; })[0] || home;
    return {
      valid: true,
      scenarios: scenarios,
      home: home,
      selected: selected,
      selectedKey: selectedKey,
      diff: selected.grandTotal - home.grandTotal,
      diffCash: selected.cashTotal - home.cashTotal,
      diffVoucher: selected.voucherTotal - home.voucherTotal
    };
  }

  return {
    BASIS: BASIS,
    normalize: normalize,
    childAllowanceMonthly: childAllowanceMonthly,
    monthAmount: monthAmount,
    firstMeetingForChild: firstMeetingForChild,
    firstMeetingTotal: firstMeetingTotal,
    pregnancyTotal: pregnancyTotal,
    totalSupport: totalSupport,
    monthlyTimeline: monthlyTimeline,
    daycareCompare: daycareCompare,
    bandLabel: bandLabel,
    orderName: orderName,
    multipleName: multipleName,
    regionName: regionName,
    daycareName: daycareName
  };
});
