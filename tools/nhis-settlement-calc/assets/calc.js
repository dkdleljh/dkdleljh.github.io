/*!
 * 건강보험료 정산 · 보수월액 연말정산 계산기 — 순수 계산 엔진
 * 화면(DOM)과 분리되어 브라우저·앱인토스·Node/quickjs 테스트에서 그대로 씁니다.
 *
 * 공식 기준 (2026-12-31 확인)
 *  - 국민건강보험법 제69조④·제70조·제71조·제73조·제76조, 같은 법 시행령 제32조·제34조~제41조·제44조
 *  - 2026년: 건강보험료율 7.19%(근로자·사용자 각 50%), 장기요양보험료율 0.9448%
 *    → 장기요양보험료 = 건강보험료 × 13.14%(0.9448 ÷ 7.19, 소수점 다섯째 자리 반올림)
 *    직장 보수월액보험료 상한 9,183,480원 · 소득월액보험료 상한 4,591,740원 · 하한 20,160원
 *    「월별 건강보험료액의 상한과 하한에 관한 고시」 보건복지부고시 제2025-222호(2025.12.24., 2026.1.1. 시행)
 *  - 2027년: 건강보험료율 7.19% 동결(2026.9.8. 건정심), 장기요양보험료율 0.9994%
 *    → 장기요양보험료 = 건강보험료 × 13.90%(2026.12.22. 국무회의 의결, 2027.1.1. 시행)
 *    직장 보수월액보험료 상한 9,431,580원 · 소득월액보험료 상한 4,715,790원 · 하한 20,160원
 *    보건복지부고시 제2026-280호(2026.12.28., 2027.1.1. 시행)
 *  - 정산(시행령 제39조): 평균보수월액 = 보수총액 ÷ 근무월수 → 월 보험료 × 부과(정산)월수 − 기납부 보험료
 *    월 보험료는 10원 미만 절사, 장기요양보험료도 10원 미만 절사(공단 산정 방식)
 *  - 분할납부(시행령 제39조④, 2026.9.15. 개정·2026.10.1. 시행): 추가징수금액 중 근로자 부담분이
 *    보수월액보험료 하한액(본인 부담 10,080원) 이상이면 사용자 신청으로 12회 이내 분할
 *    (회차별 균등분할, 시뮬레이션에서는 분할 잔액을 첫 회에 합산)
 *  - 보수 외 소득월액보험료(법 제71조·시행령 제41조·시행규칙 제44조):
 *    연간 보수 외 소득이 2,000만원을 넘으면 {(합계 − 2,000만원) ÷ 12}를 소득 종류별 비중으로 안분해
 *    이자·배당·사업·기타 100%, 근로·연금 50%를 곱한 소득월액 × 7.19% (본인 전액 부담, 상한 4,591,740원/4,715,790원)
 *    국내 원천징수 분리과세 이자·배당 합계가 1,000만원 이하이면 합산하지 않음
 */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------- 연도별 기준 */

  var YEARS = {
    2026: {
      year: 2026,
      healthRate: 0.0719,
      employeeRate: 0.5,
      ltciRate: 0.009448,
      ltciOfHealth: 0.1314,
      minPremium: 20160,
      minEmployeePremium: 10080,
      wageCapPremium: 9183480,
      incomeCapPremium: 4591740,
      notice: '보건복지부고시 제2025-222호(2025. 12. 24., 2026. 1. 1. 시행)',
      ltciText: '장기요양보험료율 0.9448% (건강보험료의 13.14%)'
    },
    2027: {
      year: 2027,
      healthRate: 0.0719,
      employeeRate: 0.5,
      ltciRate: 0.009994,
      ltciOfHealth: 0.1390,
      minPremium: 20160,
      minEmployeePremium: 10080,
      wageCapPremium: 9431580,
      incomeCapPremium: 4715790,
      notice: '보건복지부고시 제2026-280호(2026. 12. 28., 2027. 1. 1. 시행)',
      ltciText: '장기요양보험료율 0.9994% (건강보험료의 13.90%)'
    }
  };

  var BASIS = {
    referenceDate: '2026-12-31',
    externalIncomeThreshold: 20000000,   // 보수 외 소득 연 2,000만원 공제
    financeExemptCap: 10000000,          // 국내 원천징수 분리과세 이자·배당 1,000만원 이하 제외
    installmentMax: 12,                  // 12회 이내 분할
    settlementMonth: 4,                  // 연말정산 반영 월(4월 급여·4월분 보험료)
    reportDeadline: '3월 31일',          // 보수총액 통보 기한(2026.9.15. 개정)
    incomeBillingMonth: 11,              // 보수 외 소득월액보험료: 11월분부터 전년도 소득 반영
    evalRates: { interest: 1, dividend: 1, business: 1, other: 1, wageExtra: 0.5, pension: 0.5 }
  };

  /* 4월 정산부터 알아 두면 좋은 일정 (참고용) */
  var TIMELINE = [
    { when: '1월 중', what: '공단이 사업장에 연말정산 안내문 발송, 국세청 간이지급명세서(근로소득) 제출' },
    { when: '2월 중', what: '간이지급명세서 연계 제외 사업장에 보수총액 통보서 발송' },
    { when: '3월 31일', what: '사용자가 전년도 보수총액·근무월수를 공단에 통보 (2026.9.15. 개정으로 3월 10일 → 3월 31일)' },
    { when: '3월 말', what: '직원별 추가·환급액이 담긴 연말정산 산출내역서가 사업장에 도착' },
    { when: '4월', what: '정산분이 4월분 보험료 고지에 합산, 새 보수월액 적용(4월~다음 해 3월)' },
    { when: '4~5월 급여', what: '당월 공제 사업장은 4월 급여, 익월 공제 사업장은 5월 급여에서 공제·환급' },
    { when: '4월 납부기한까지', what: '분할납부를 원하면 사용자가 공단에 신청(자동이체 일정은 별도 확인)' },
    { when: '11월분~다음 해 10월분', what: '일반 소득은 11월, 연금은 1월에 전년도 자료 반영' }
  ];

  /* 정산 체크리스트 (12항목) */
  var CHECKLIST = [
    { id: 'ck-payslip', group: '4월 전', text: '회사에 전년도 보수총액(비과세 제외)과 근무월수 통보 여부를 확인했다' },
    { id: 'ck-bonus', group: '4월 전', text: '성과급·상여·수당까지 보수총액에 들어가는지 확인했다 (퇴직금·비과세 식대 등은 제외)' },
    { id: 'ck-midyear', group: '4월 전', text: '입사·퇴사·휴직이 있었다면 근무월수와 부과(정산)월수가 다른 점을 확인했다' },
    { id: 'ck-april', group: '4월 정산', text: '4월 급여명세서의 건강보험료·장기요양보험료 공제액이 평소와 달라진 이유를 확인했다' },
    { id: 'ck-calc', group: '4월 정산', text: '이 계산기로 예상 정산금(추가납부 또는 환급)을 미리 계산해 두었다' },
    { id: 'ck-install', group: '4월 정산', text: '추가 납부액(본인 부담 10,080원 이상)이면 회사에 12회 이내 분할납부 신청을 요청했다' },
    { id: 'ck-deadline', group: '4월 정산', text: '분할납부는 고지된 정산보험료 납부기한까지(자동이체 일정은 별도 확인) 신청해야 함을 안다' },
    { id: 'ck-change', group: '보수월액 변경', text: '연봉 인상·성과급이 컸다면 보수월액 변경 신청(14일 이전 → 당월 15일까지)을 검토했다' },
    { id: 'ck-withhold', group: '보수월액 변경', text: '상시 100명 이상 사업장은 보수 변경 시 공단에 보수월액 변경 신청을 해야 함을 확인했다' },
    { id: 'ck-nextmonth', group: '보수월액 변경', text: '새 보수월액이 적용된 4월분 보험료(급여 공제)가 얼마인지 확인했다' },
    { id: 'ck-outcome', group: '보수 외 소득', text: '이자·배당·사업·연금 등 월급 외 소득이 연 2,000만원을 넘는지 확인했다' },
    { id: 'ck-income-monthly', group: '보수 외 소득', text: '보수 외 소득월액보험료(본인 전액 부담)가 11월분부터 고지에 반영됐는지 확인했다' }
  ];

  /* --------------------------------------------------------------- 유틸 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function floor10(v) {
    var n = num(v);
    if (n >= 0) return Math.floor(n / 10) * 10;
    return -Math.floor(-n / 10) * 10;
  }

  function normalizeYear(v) {
    var y = Number(v);
    return Object.prototype.hasOwnProperty.call(YEARS,y) ? y : null;
  }

  function yearInfo(v) { return YEARS[normalizeYear(v)] || null; }

  function formatNumber(v) {
    var n = Math.round(num(v));
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function formatWon(v) {
    var n = Math.round(num(v));
    var s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (n < 0 ? '-' : '') + s + '원';
  }

  function formatPercent(v, d) {
    var n = num(v) * 100;
    var digits = typeof d === 'number' ? d : 2;
    var s = n.toFixed(digits);
    if (digits > 0) s = s.replace(/\.?0+$/, '');
    return s + '%';
  }

  function formatManwon(v) {
    var man = Math.round(num(v) / 10000);
    return String(man).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '만원';
  }

  // 정수 원과 월수를 검증한다. 누락된 연도를 다른 연도로 대체하지 않는다.
  function read(v, def) {
    if (v === undefined) return def;
    if (typeof v === 'number') return v;
    if (typeof v !== 'string' || !/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(v.trim())) return NaN;
    return Number(v.replace(/,/g,''));
  }
  function ok(v, min, max) {
    return Number.isSafeInteger(v) && v >= min && v <= max;
  }
  function money(v) { return ok(v,0,Math.floor(Number.MAX_SAFE_INTEGER / 12)); }
  function fail(message) { return {valid:false, inputValid:false, warnings:[message]}; }
  function tens(n,d) { return Number(BigInt(n) / (BigInt(d)*10n))*10; }
  function care(h,y) { return tens(h*Math.round(y.ltciOfHealth*10000),10000); }
  // 일반 근로자 50:50. 가입자 지분에서 10원 미만을 버리고 양측 금액을 합산한다.
  function monthlyPremium(wageMonthly, yearKey) {
    var y=yearInfo(yearKey), w=Math.floor(read(wageMonthly));
    if (!y || !money(w)) return null;
    var rate=Math.round(y.healthRate*10000);
    var raw=tens(BigInt(w)*BigInt(rate),20000);
    var h=clamp(raw,y.minEmployeePremium,y.wageCapPremium/2);
    var l=care(h,y), sum=h+l;
    return {year:y.year,wageMonthly:w,healthTotal:h*2,healthWorker:h,healthEmployer:h,
      ltciTotal:l*2,ltciWorker:l,ltciEmployer:l,workerTotal:sum,employerTotal:sum,total:sum*2,
      capped:raw<h?'min':raw>h?'max':'none',effectiveWorkerRate:w?sum/w:0};
  }

  // 신청 시 예상표. 원금은 반올림하지 않고 10원 단위 균등분의 잔액 전부를 첫 회에 배분한다.
  function installmentPlan(amount,count,year) {
    var a=read(amount), n=read(count,1);
    if (!money(a)||!ok(n,1,BASIS.installmentMax)) throw new RangeError('정수 원과 1~12회만 허용');
    if (!a) return {amount:0,count:1,base:0,remainder:0,rows:[]};
    var base=tens(a,n), remainder=a-base*n, rows=[];
    for(var k=0;k<n;k++){
      var m=BASIS.settlementMonth-1+k, next=m>=12, month=m%12+1;
      var yr=year==null?null:Number(year)+(next?1:0);
      rows.push({no:k+1,year:yr,month:month,nextYear:next,
        label:(yr?yr+'년 ':next?'다음 해 ':'')+month+'월',amount:base+(k===0?remainder:0)});
    }
    return {amount:a,count:n,rows:rows,base:base,remainder:remainder};
  }
  function kind(v){return v>0?'add':v<0?'refund':'none';}
  function settlement(input) {
    var i=input||{}, y=yearInfo(i.year), retire=i.mode==='retire';
    if(!y) return fail('귀속연도의 요율이 등록되지 않았습니다.');
    if(i.mode!==undefined && !retire && i.mode!=='annual') return fail('정산 유형을 확인하세요.');
    var pay=read(i.payTotal), wm=read(i.workMonths), cm=read(i.chargeMonths,wm);
    var n=read(i.installments,1), mode=i.paidMode===undefined?'wage':i.paidMode;
    if(!money(pay)||!pay) return fail('보수총액을 양의 정수 원으로 입력하세요.');
    if(!ok(wm,1,12)||!ok(cm,retire?0:1,wm)) return fail('근무월수는 1~12의 정수, 부과월수는 근무월수 이하로 입력하세요. 퇴직정산은 부과 0개월도 가능합니다.');
    if(!retire&&!ok(n,1,12)) return fail('분할 횟수는 1~12회 정수입니다.');
    var prev=null, ph, pl, pw=read(i.prevWage);
    if(mode==='wage'){
      if(cm && (!money(pw)||!pw)) return fail('기존 보수월액을 입력하거나 기납부액 직접 입력을 선택하세요.');
      if(cm) prev=monthlyPremium(pw,y.year);
      ph=prev?prev.healthWorker*cm:0;
      pl=prev?prev.ltciWorker*cm:0;
    } else if(mode==='total'){
      ph=read(i.paidHealth); pl=read(i.paidLtci);
      if(!money(ph)||!money(pl)) return fail('건강·장기요양 기납부액을 각각 0원 이상의 정수로 입력하세요.');
    } else return fail('기납부액 입력 방식을 확인하세요.');
    var outstanding=retire?read(i.outstanding,0):0;
    if(!money(outstanding)) return fail('기존 분할 잔액을 0원 이상의 정수로 입력하세요.');
    var wage=Math.floor(pay/wm), annual=monthlyPremium(wage,y.year);
    var h=annual.healthWorker*cm,l=annual.ltciWorker*cm, diff=h+l-ph-pl;
    var billingYear=retire?null:y.year+1, by=yearInfo(billingYear);
    var next=by?monthlyPremium(wage,billingYear):null;
    var eligible=!retire && diff>0 && (by?diff>=by.minEmployeePremium:null);
    var plan=installmentPlan(retire?0:Math.max(0,diff),eligible?n:1,billingYear);
    plan.eligible=eligible; plan.minAmount=by?by.minEmployeePremium:null;
    plan.max=retire?1:by?BASIS.installmentMax:null;
    if(!retire && !by) plan.rows=[];
    var adjustment=next?(diff>0?plan.rows[0].amount:diff):null;
    var net=next?next.workerTotal+adjustment:null;
    var warnings=[];
    if(!retire&&!by) warnings.push(billingYear+'년 요율·한도 미등록. 귀속연도 차액만 산출합니다.');
    if(mode==='wage'&&cm) warnings.push('기존 보수월액이 부과기간 내내 같다는 가정입니다. 중간에 바뀌었다면 기납부액을 직접 입력하세요.');
    if(retire&&!cm&&ph+pl) warnings.push('부과 0개월에 기납부액이 있습니다. 실제 귀속기간을 확인하세요.');
    return {valid:true,inputValid:true,year:y.year,y:y,mode:retire?'retire':'annual',billingYear:billingYear,
      warnings:warnings,paidMode:mode,kind:kind(diff),wageMonthly:wage,annualMonthly:annual,nextMonthly:next,prevMonthly:prev,
      newAnnual:{healthWorker:h,ltciWorker:l,worker:h+l,employer:annual.employerTotal*cm,total:annual.total*cm},
      paid:{health:ph,ltci:pl,worker:ph+pl},diff:{health:h-ph,ltci:l-pl,worker:diff,
        employer:prev?(annual.employerTotal-prev.employerTotal)*cm:null},
      installment:plan,aprilAdjustment:adjustment,aprilBurden:net,
      aprilDeduction:net===null?null:Math.max(0,net),aprilRefund:net===null?null:Math.max(0,-net),
      retirement:retire?{outstanding:outstanding,continued:i.continuePlan===true,
        dueNow:diff+(i.continuePlan===true?0:outstanding),remaining:i.continuePlan===true?outstanding:0}:null,
      effectiveRate:(h+l)/pay};
  }

  function raiseSim(input) {
    var i=input||{}, y=yearInfo(i.year), cur=read(i.curMonthly), pw=read(i.prevWage);
    var rate=read(i.raiseRate,0), m=read(i.changeMonth,4), bonus=read(i.bonus,0);
    if(!y) return fail('귀속연도의 요율이 등록되지 않았습니다.');
    if(!money(cur)||!cur||!money(pw)||!pw||!money(bonus)) return fail('현재·기존 월 보수와 성과급을 확인하세요.');
    if(!ok(m,1,12)||!Number.isFinite(rate)||rate<=-100) return fail('변경 월은 1~12, 인상률은 −100% 초과로 입력하세요.');
    var raised=cur+Math.round(cur*rate/100), before=m-1, after=13-m;
    var pay=cur*before+raised*after+bonus;
    if(!money(raised)||!raised||!money(pay)) return fail('인상 후 월 보수와 연간 총액을 확인하세요.');
    var base=monthlyPremium(pw,y.year), changed=monthlyPremium(raised,y.year);
    function scenario(months){
      return settlement({year:y.year,payTotal:pay,workMonths:12,chargeMonths:12,paidMode:'total',
        paidHealth:base.healthWorker*(12-months)+changed.healthWorker*months,
        paidLtci:base.ltciWorker*(12-months)+changed.ltciWorker*months,installments:i.installments});
    }
    var a=scenario(0), b=scenario(after);
    if(!a.valid) return a;
    var delta=changed.workerTotal-base.workerTotal;
    return {valid:true,year:y.year,y:y,billingYear:a.billingYear,warnings:a.warnings,changeMonth:m,
      monthsAtCur:before,monthsAtRaised:after,raisedMonthlyPay:raised,payTotal:pay,newWageMonthly:a.wageMonthly,
      annualMonthly:a.annualMonthly,nextMonthly:a.nextMonthly,baseMonthly:base,raisedMonthly:changed,
      newAnnualWorker:a.newAnnual.worker,paidA:a.paid.worker,paidB:b.paid.worker,settleA:a.diff.worker,settleB:b.diff.worker,
      kindA:a.kind,kindB:b.kind,aprilA:a.aprilBurden,aprilB:b.aprilBurden,
      eligibleA:a.installment.eligible,eligibleB:b.installment.eligible,planA:a.installment,planB:b.installment,
      monthlyDelta:delta,extraPaidDuringYear:delta*after,
      totalEqual:a.paid.worker+a.diff.worker===b.paid.worker+b.diff.worker};
  }

  // year는 기존 API와 호환되는 부과연도 별칭. 일반 소득과 연금의 자료연도는 별도로 반환한다.
  function outsideIncome(input) {
    var i=input||{}, y=yearInfo(i.billingYear===undefined?i.year:i.billingYear), m=read(i.billingMonth,11);
    if(!y||!ok(m,1,12)) return fail('지원되는 부과연도와 부과월을 선택하세요.');
    var sy=y.year-(m<11?2:1), py=y.year-1;
    if((i.incomeYear!==undefined&&read(i.incomeYear)!==sy)||(i.pensionYear!==undefined&&read(i.pensionYear)!==py))
      return fail('선택한 부과월과 소득자료 연도가 맞지 않습니다.');
    var keys=['interest','dividend','business','other','wageExtra','pension'];
    var labels=['이자소득','배당소득','사업소득 (임대 포함)','기타소득','보수 외 근로소득','연금소득'];
    var items=keys.map(function(key,k){return {key:key,label:labels[k],amount:read(i[key],0),
      evalRate:BASIS.evalRates[key],sourceYear:key==='pension'?py:sy};});
    if(items.some(function(it){return !money(it.amount);})) return fail('소득금액은 0원 이상의 정수로 입력하세요.');
    var finance=items[0].amount+items[1].amount,taxed=i.financeTaxed!==false;
    var excluded=taxed&&finance<=BASIS.financeExemptCap?finance:0;
    if(excluded) items[0].amount=items[1].amount=0;
    var total=0, twice=0;
    items.forEach(function(it){total+=it.amount; twice+=it.amount*(2*it.evalRate);});
    var over=Math.max(0,total-BASIS.externalIncomeThreshold);
    items.forEach(function(it){it.excessShare=total?over*(it.amount/total):0;it.weighted=it.excessShare*it.evalRate;});
    // 중간 안분 과정에서 반올림하지 않는다. BigInt는 내부 연산에만 사용한다.
    var numr=BigInt(over)*BigInt(twice), den=BigInt(total||1)*24n;
    var monthly=Number(numr)/Number(den);
    var raw=tens(numr*BigInt(Math.round(y.healthRate*10000)),den*10000n);
    var health=Math.min(raw,y.incomeCapPremium), ltci=care(health,y), sum=health+ltci;
    return {valid:over>0,inputValid:true,liable:over>0,year:y.year,y:y,billingYear:y.year,billingMonth:m,
      incomeYear:sy,pensionYear:py,items:items,finance:finance,financeCounted:finance-excluded,financeExcluded:excluded,
      financeTaxed:taxed,total:total,threshold:BASIS.externalIncomeThreshold,over:over,monthlyExcess:over/12,
      incomeMonthly:monthly,weightedAnnual:monthly*12,health:health,ltci:ltci,monthlyTotal:sum,
      annual:sum*12,annualized:sum*12,capped:raw>health,capApplied:y.incomeCapPremium};
  }

  var api = {
    YEARS: YEARS,
    BASIS: BASIS,
    TIMELINE: TIMELINE,
    CHECKLIST: CHECKLIST,
    normalizeYear: normalizeYear,
    yearInfo: yearInfo,
    floor10: floor10,
    formatNumber: formatNumber,
    formatWon: formatWon,
    formatPercent: formatPercent,
    formatManwon: formatManwon,
    monthlyPremium: monthlyPremium,
    installmentPlan: installmentPlan,
    settlement: settlement,
    raiseSim: raiseSim,
    outsideIncome: outsideIncome
  };

  if (typeof module === 'object' && module && module.exports) module.exports = api;
  root.NhisSettlementCalc = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
