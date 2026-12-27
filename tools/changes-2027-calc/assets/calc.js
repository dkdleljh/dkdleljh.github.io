/*!
 * 2027 달라지는 제도 · 내 지갑 변화 계산기 — 순수 계산 엔진 (DOM 없음, Node/quickjs 테스트 가능)
 *
 * 기준 (2026-12-27 확인, 공식 출처만 사용):
 *  - 최저임금: 2026년 시간급 10,320원(월 2,156,880원) → 2027년 시간급 10,700원(월 2,236,300원, 209시간)
 *      「2027년 적용 최저임금 고시」 고용노동부고시 제2026-60호 (2026. 8. 5.)
 *  - 국민연금: 2026년 9.5%(근로자 4.75%) → 2027년 10.0%(근로자 5.0%) — 국민연금법 부칙(법률 제20903호)
 *      기준소득월액 하한 41만원·상한 659만원 (2026. 7. ~ 2027. 6.)
 *  - 건강보험: 7.19% 동결(근로자 3.595%) — 제15차 건강보험정책심의위원회(2026. 9. 8.)
 *  - 장기요양: 2026년 소득 대비 0.9448% → 2027년 0.9994% (건강보험료 대비 13.14% → 13.90%)
 *      장기요양위원회(2026. 10. 30.) 의결, 2026. 12. 22. 국무회의 시행령 개정안 의결
 *  - 고용보험(실업급여): 현행 1.8%(근로자 0.9%). 2.0%(각 1.0%) 개정안은 시행령 공포 전 → 기본 계산은 0.9%,
 *      사용자가 '개정안 반영'을 고르면 1.0%로 계산(추정).
 *  - 소득세: 2026·2027년 과세기간 모두 현행 세율(6~45%)·근로소득공제·근로소득세액공제 구조로 월 원천징수를 근사한다.
 *      2027년 귀속 세법 개정(월세 세액공제 1,400만원, 부양가족 소득 기준 300만원, 대중교통 카드 공제 폐지 등)은
 *      월 원천징수가 아니라 2028년 초 연말정산(2027년 귀속)부터 반영된다.
 *  - 2027년 달라지는 제도 목록(CHANGES)은 공포 법령·고시·부처 발표로 확인된 항목만 담고, 미확정은 상태를 표시한다.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.Changes2027Calc = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var MONTHLY_HOURS = 209; // 주 40시간 + 유급주휴 8시간
  var DAILY_HOURS = 8;

  var MIN_WAGE = {
    2026: { hourly: 10320, daily: 82560, monthly: 2156880, notice: '2026년 적용 최저임금 고시' },
    2027: { hourly: 10700, daily: 85600, monthly: 2236300, notice: '고용노동부고시 제2026-60호 (2026. 8. 5.)' }
  };

  var RATES = {
    2026: {
      pensionEmployee: 0.0475, pensionTotal: 0.095,
      healthEmployee: 0.03595, healthTotal: 0.0719,
      ltciRate: 0.009448, ltciOfHealth: 0.1314,
      employmentEmployee: 0.009, employmentTotal: 0.018
    },
    2027: {
      pensionEmployee: 0.05, pensionTotal: 0.10,
      healthEmployee: 0.03595, healthTotal: 0.0719,
      ltciRate: 0.009994, ltciOfHealth: 0.1390,
      employmentEmployee: 0.009, employmentTotal: 0.018
    }
  };

  var EMPLOYMENT_PROPOSED = 0.010; // 고용보험 실업급여 근로자 1.0% (시행령 개정안, 공포 전)

  var PENSION_MIN_BASE = 410000;
  var PENSION_MAX_BASE = 6590000;

  var LIMITS = {
    mealNonTaxable: 200000,
    laborIncomeDeductionCap: 20000000,
    basicDeductionPerPerson: 1500000,
    standardTaxCredit: 130000,
    maxDependents: 11,
    maxChildren: 5
  };

  // [과세표준 상한, 세율, 누진공제]
  var TAX_BRACKETS = [
    [14000000, 0.06, 0],
    [50000000, 0.15, 1260000],
    [88000000, 0.24, 5760000],
    [150000000, 0.35, 15440000],
    [300000000, 0.38, 19940000],
    [500000000, 0.40, 25940000],
    [1000000000, 0.42, 35940000],
    [Infinity, 0.45, 65940000]
  ];

  var TAGS = [
    { key: 'worker', label: '직장인' },
    { key: 'freelancer', label: '자영업·프리랜서' },
    { key: 'family', label: '신혼·육아' },
    { key: 'youth', label: '청년·대학생' },
    { key: 'alba', label: '알바·단시간' }
  ];

  /* --------------------------------------------------- 2027 달라지는 제도 */

  var CHANGES = [
    {
      id: 'min-wage', cat: '일·노동', title: '최저임금 10,320원 → 10,700원',
      before: '시간급 10,320원 · 월 2,156,880원', after: '시간급 10,700원 · 월 2,236,300원',
      date: '2027-01-01', dateLabel: '2027. 1. 1.', status: '확정', statusKind: 'ok',
      tags: ['alba', 'worker', 'freelancer'],
      summary: '시간급 3.7%(+380원) 인상. 8시간 일급 82,560원 → 85,600원, 주 40시간(209시간) 월 환산 2,156,880원 → 2,236,300원으로 월 79,420원 늘어납니다.',
      source: { name: '최저임금위원회 · 2027년 적용 최저임금 고시(고용노동부고시 제2026-60호)', url: 'https://www.minimumwage.go.kr/customer/notice/view.do?bultnId=4774' }
    },
    {
      id: 'pension', cat: '일·노동', title: '국민연금 보험료율 9.5% → 10.0%',
      before: '9.5% (근로자 4.75%)', after: '10.0% (근로자 5.0%)',
      date: '2027-01-01', dateLabel: '2027. 1. 1. (1월분)', status: '확정', statusKind: 'ok',
      tags: ['worker', 'freelancer', 'youth'],
      summary: '1월 급여분부터 0.5%p 인상. 월급 300만원 직장인 본인 부담 142,500원 → 150,000원(+7,500원). 2033년 13%까지 매년 0.5%p 오릅니다. 기준소득월액 하한 41만·상한 659만원은 2027년 6월분까지 유지.',
      source: { name: '국가법령정보센터 · 국민연금법 부칙(법률 제20903호 제4조)', url: 'https://www.law.go.kr/LSW/lsSc.do?menuId=1&subMenuId=15&tabMenuId=81&query=%EA%B5%AD%EB%AF%BC%EC%97%B0%EA%B8%88%EB%B2%95' }
    },
    {
      id: 'health', cat: '건강·생활', title: '건강보험료율 7.19% 동결 · 장기요양 0.9994%',
      before: '건강보험 7.19% · 장기요양 0.9448%(건보의 13.14%)', after: '건강보험 7.19% · 장기요양 0.9994%(건보의 13.90%)',
      date: '2027-01-01', dateLabel: '2027. 1. 1. (1월분)', status: '확정', statusKind: 'ok',
      tags: ['worker', 'freelancer'],
      summary: '건강보험료율은 7.19%로 동결(근로자 3.595%, 지역 부과점수당 211.5원). 장기요양보험료율은 소득 대비 0.9448% → 0.9994%로 5.78% 인상(건강보험료의 13.14% → 13.90%). 월급 300만원 직장인 장기요양 14,172원 → 14,991원(+819원).',
      source: { name: '보건복지부 · 제15차 건강보험정책심의위원회(2026. 9. 8.) / 2027년 장기요양보험료율 의결(2026. 12. 22. 국무회의)', url: 'https://www.mohw.go.kr/board.es?mid=a10501010000&bid=0027' }
    },
    {
      id: 'employment-rate', cat: '일·노동', title: '고용보험료율 1.8% → 2.0% 개정안 (공포 전)',
      before: '1.8% (근로자 0.9%)', after: '2.0% 개정안 (근로자 1.0%)',
      date: '2027-01-01', dateLabel: '2027. 1. 1. 예정', status: '추진 중', statusKind: 'plan',
      tags: ['worker', 'alba'],
      summary: '실업급여 계정 노·사 각 0.1%p 인상안(고용노동부 고용보험 제도개편 방안, 2026. 9. 22. 입법예고 제2026-450호). 시행령 공포 전이라 현행은 0.9%이며, 공포되면 1월분부터 1.0%가 됩니다.',
      source: { name: '고용노동부 · 고용보험 제도개편 방안(2026. 9. 1.) / 고용산재보험료징수법 시행령 개정안 입법예고', url: 'https://www.moel.go.kr/' }
    },
    {
      id: 'freelance-wh', cat: '세금', title: '프리랜서 원천징수 3.3% → 2.2%',
      before: '소득세 3% + 지방소득세 0.3% = 3.3%', after: '소득세 2% + 지방소득세 0.2% = 2.2%',
      date: '2027-01-01', dateLabel: '2027. 1. 1. 지급분', status: '확정', statusKind: 'ok',
      tags: ['freelancer', 'alba', 'youth'],
      summary: '인적용역 사업소득 원천징수세율이 소득세 3% → 2%로 낮아집니다(법률 제22151호, 2026. 12. 22. 공포). 2027년 1월 1일 이후 지급분부터 적용. 보험설계·방문판매·음료배달 등 일부 업종은 3.3% 유지.',
      source: { name: '국가법령정보센터 · 소득세법 제129조(법률 제22151호)', url: 'https://www.law.go.kr/lsRvsDocInfoR.do?lsiSeq=292829' }
    },
    {
      id: 'rent-credit', cat: '세금', title: '월세 세액공제 한도 1,000만원 → 1,400만원',
      before: '연 1,000만원 · 공제율 15%/17%', after: '연 1,400만원 · 청년 17%(2027~2029년 지급분)',
      date: '2027-01-01', dateLabel: '2027. 1. 1. 지급분', status: '확정', statusKind: 'ok',
      tags: ['worker', 'youth'],
      summary: '총급여 8,000만원 이하 무주택 세대주. 공제율은 15%(총급여 5,500만원 이하 17%)이고, 대통령령이 정하는 청년은 2027~2029년 지급분 17%. 한도가 1,400만원으로 늘어 최대 238만원까지 공제받습니다.',
      source: { name: '국가법령정보센터 · 조세특례제한법 제95조의2(법률 제22152호)', url: 'https://www.law.go.kr/lsLinkProc.do?efYd=20270101&joNo=009502&lsClsCd=L&lsNm=%EC%A1%B0%EC%84%B8%ED%8A%B9%EB%A1%80%EC%A0%9C%ED%95%9C%EB%B2%95&mode=11' }
    },
    {
      id: 'dependent', cat: '세금', title: '부양가족 기본공제 소득 기준 100만 → 300만원',
      before: '소득금액 100만원 이하 (근로소득만 총급여 500만원)', after: '소득금액 300만원 이하 (근로소득만 총급여 750만원)',
      date: '2027-01-01', dateLabel: '2027년 과세기간', status: '확정', statusKind: 'ok',
      tags: ['worker'],
      summary: '배우자·부양가족의 기본공제 소득 요건이 완화됩니다(소득세법 제50조, 법률 제22151호). 2027년에 버는 소득부터 적용되어 2028년 초 연말정산(2027년 귀속)에 반영됩니다.',
      source: { name: '국가법령정보센터 · 소득세법 제50조(법률 제22151호)', url: 'https://www.law.go.kr/lsRvsDocInfoR.do?lsiSeq=292829' }
    },
    {
      id: 'transit-card', cat: '세금', title: '카드 소득공제 대중교통 40% 우대 폐지',
      before: '대중교통 40% · 추가한도 300만원', after: '일반 신용 15% · 체크/현금 30%로 통합',
      date: '2027-01-01', dateLabel: '2027년 사용분', status: '확정', statusKind: 'ok',
      tags: ['worker', 'youth'],
      summary: '2027년 사용분부터 대중교통 40% 우대공제와 추가한도가 폐지됩니다(조세특례제한법 제126조의2 개정, 2026. 12. 2. 국회 의결). 2027년에 쓴 금액은 2028년 초 연말정산에 반영되며, 2026년 귀속 정산은 종전 기준 그대로입니다.',
      source: { name: '기획재정부 · 2026년 세제개편안(조세특례제한법 제126조의2)', url: 'https://www.moef.go.kr/' }
    },
    {
      id: 'birth-credit', cat: '세금', title: '출산·입양·혼인 세액공제 폐지',
      before: '출산·입양 첫째 30만·둘째 50만·셋째 70만원 · 혼인 1인 50만원', after: '폐지 (2026년 출산·입양분까지 적용)',
      date: '2027-01-01', dateLabel: '2027. 1. 1.', status: '확정', statusKind: 'ok',
      tags: ['family', 'youth'],
      summary: '출산·입양 세액공제와 혼인세액공제가 2027년부터 폐지됩니다. 대신 혼인지원금(1인 50만원, 부부 100만원)이 새로 도입될 예정입니다.',
      source: { name: '기획재정부 · 2026년 세제개편안(조세특례제한법)', url: 'https://www.moef.go.kr/' }
    },
    {
      id: 'child-allowance', cat: '복지·육아', title: '아동수당 대상 만 9세 → 만 10세 미만',
      before: '만 9세 미만 월 10만원', after: '만 10세 미만 월 10만원 (매년 1세 상향)',
      date: '2027-01-01', dateLabel: '2027. 1. 1.', status: '확정', statusKind: 'ok',
      tags: ['family'],
      summary: '아동수당 지급 연령이 매년 1세씩 올라 2027년에는 만 10세 미만이 됩니다(2030년 만 13세 미만까지). 지역별 추가금(수도권 10만·비수도권 10.5만·인구감소 우대 11만·특별 12만)은 별도입니다.',
      source: { name: '국가법령정보센터 · 아동수당법(법률 제22101호)', url: 'https://www.law.go.kr/LSW/lsSc.do?menuId=1&subMenuId=15&tabMenuId=81&query=%EC%95%84%EB%8F%99%EC%88%98%EB%8B%B9%EB%B2%95' }
    },
    {
      id: 'child-basic', cat: '복지·육아', title: '아동기본수당·아이맞이지원금 도입 (7월 시행 예정)',
      before: '아동수당 월 10만 · 부모급여 0세 100만/1세 50만 · 첫만남이용권 200~300만', after: '아동기본수당 월 20~30만 · 아이맞이지원금 1,000~1,500만원',
      date: '2027-07-01', dateLabel: '2027. 7. (예정)', status: '예정', statusKind: 'soon',
      tags: ['family'],
      summary: '2027년 예산 확정(2026. 12. 3.)에 따라 2027년 1월 1일 이후 출생아부터 소급 적용. 아동기본수당은 13세 미만 월 20만원(우대지역 30만, 가정양육 0~1세 +30만), 아이맞이지원금은 첫째 1,000만·둘째 1,200만·셋째 이상 1,500만원(우대지역 +500만). 급여 개편은 7월 시행 예정으로 세부 법령·절차가 남아 있습니다.',
      source: { name: '보건복지부 · 2027년 예산 확정 및 양육지원급여 개편방안(2026. 12. 3.)', url: 'https://www.mohw.go.kr/board.es?mid=a10501010000&bid=0027' }
    },
    {
      id: 'child-application', cat: '복지·육아', title: '아동수당·첫만남이용권 신청 절차 개선',
      before: '보호자가 직접 신청', after: '출생신고·수급 결정 시 신청한 것으로 처리',
      date: '2027-01-21', dateLabel: '2027. 1. 21.', status: '확정', statusKind: 'ok',
      tags: ['family'],
      summary: '아동수당법 개정(법률 제22101호)으로 지방자치단체가 13세 미만 아동 보호자에게 정보를 제공하고 조사·확인 뒤 지급을 결정합니다. 시행 이후 출생한 아동부터 적용.',
      source: { name: '국가법령정보센터 · 아동수당법(법률 제22101호)', url: 'https://www.law.go.kr/LSW/lsSc.do?menuId=1&subMenuId=15&tabMenuId=81&query=%EC%95%84%EB%8F%99%EC%88%98%EB%8B%B9%EB%B2%95' }
    },
    {
      id: 'median-income', cat: '복지·육아', title: '기준 중위소득 6.7% 인상',
      before: '4인 6,494,738원 · 1인 2,468,120원', after: '4인 6,929,885원 · 1인 2,736,042원',
      date: '2027-01-01', dateLabel: '2027. 1. 1.', status: '확정', statusKind: 'ok',
      tags: ['family', 'alba', 'freelancer', 'youth'],
      summary: '2027년 기준 중위소득이 1인 2,736,042원, 4인 6,929,885원으로 오릅니다(보건복지부고시 제2026-157호). 생계급여 선정기준은 1인 875,533원·4인 2,217,563원. 기초생활보장·각종 복지 급여의 소득 기준이 함께 올라갑니다.',
      source: { name: '보건복지부 · 기준 중위소득 고시(제2026-157호)', url: 'https://www.mohw.go.kr/board.es?mid=a10501010000&bid=0027' }
    },
    {
      id: 'unemployment', cat: '일·노동', title: '실업급여 1일 하한 66,048원 → 68,480원',
      before: '1일 하한 66,048원', after: '1일 하한 68,480원',
      date: '2027-01-01', dateLabel: '2027. 1. 1. 이후 이직', status: '확정', statusKind: 'ok',
      tags: ['worker', 'alba'],
      summary: '이직일 당시 최저임금 10,700원 × 8시간 × 80% = 68,480원이 하한이 됩니다. 1일 상한은 최저임금 연동 개정안(고용노동부공고 제2026-446호, 1일 117,614원)이 입법예고 중이라 확정 후 확인이 필요합니다.',
      source: { name: '고용노동부 · 고용보험 제도개편 방안 / 실업급여 상한 입법예고', url: 'https://www.moel.go.kr/' }
    },
    {
      id: 'annual-leave', cat: '일·노동', title: '연차 유급휴가 반일(4시간) 단위 사용',
      before: '일 단위 사용', after: '반일 단위·연 5일 범위에서 분할 청구',
      date: '2027-06-10', dateLabel: '2027. 6. 10.', status: '확정', statusKind: 'ok',
      tags: ['worker', 'alba'],
      summary: '근로기준법 제60조 제5항 신설(법률 제21784호, 2026. 6. 9. 공포). 대통령령으로 정하는 시간단위(반일) 및 일수(연 5일) 범위에서 연차를 분할해 청구할 수 있고, 사업자는 부여해야 합니다. 연차 청구·사용을 이유로 불리한 처우 금지.',
      source: { name: '국가법령정보센터 · 근로기준법 제60조(법률 제21784호) / 고용노동부 보도자료(2026. 5. 7.)', url: 'https://www.law.go.kr/LSW/lsRvsDocInfoR.do?lsiSeq=286771' }
    },
    {
      id: 'ei-coverage', cat: '일·노동', title: '고용보험 적용 기준 근로시간 → 소득',
      before: '월 60시간 미만 등 근로시간 기준으로 적용 제외', after: '대통령령이 정하는 소득 기준으로 적용 제외',
      date: '2027-01-01', dateLabel: '2027. 1. 1.', status: '확정', statusKind: 'ok',
      tags: ['alba', 'worker'],
      summary: '고용보험법 개정(법률 제21473호)으로 적용 제외 기준이 근로시간에서 보수(소득) 기준으로 바뀝니다. 구체적인 소득 기준은 시행령에서 정해지므로 공포 후 확인이 필요합니다.',
      source: { name: '국가법령정보센터 · 고용보험법 제10조(법률 제21473호)', url: 'https://www.law.go.kr/LSW/lsSc.do?menuId=1&subMenuId=15&tabMenuId=81&query=%EA%B3%A0%EC%9A%A9%EB%B3%B4%ED%97%98%EB%B2%95' }
    },
    {
      id: 'youth-pension', cat: '복지·육아', title: '청년 생애 최초 연금보험료 지원 · 출산 크레딧 확대',
      before: '출산 크레딧 1명당 12개월 · 군 복무 12개월 상한', after: '청년 1회 연금보험료 지원 · 둘째 15개월 · 군 복무 상한 삭제',
      date: '2027-01-01', dateLabel: '2027. 1. 1.', status: '확정', statusKind: 'ok',
      tags: ['youth', 'family'],
      summary: '18~27세 국민연금 가입자는 생애 최초 1회 신청한 달의 연금보험료를 국가가 지원합니다(법률 제21689호). 출산 크레딧은 둘째 15개월(2자녀 27개월), 셋째부터 1명당 18개월로 확대되고 군 복무 크레딧 12개월 상한이 없어집니다(법률 제22096호).',
      source: { name: '국가법령정보센터 · 국민연금법 제18조·제19조·제100조의5', url: 'https://www.law.go.kr/LSW/lsSc.do?menuId=1&subMenuId=15&tabMenuId=81&query=%EA%B5%AD%EB%AF%BC%EC%97%B0%EA%B8%88%EB%B2%95' }
    },
    {
      id: 'eitc', cat: '세금', title: '근로장려금 최대 180·310·360만원으로 인상',
      before: '단독 2,200만·165만 / 홑벌이 3,200만·285만 / 맞벌이 4,400만·330만', after: '단독 2,600만·180만 / 홑벌이 3,700만·310만 / 맞벌이 5,200만·360만',
      date: '2027-01-01', dateLabel: '2027년 소득분 (2028년 5월 신청)', status: '확정', statusKind: 'ok',
      tags: ['alba', 'freelancer', 'youth'],
      summary: '2027년에 번 소득부터 소득 기준과 최대 지급액이 함께 오릅니다(조세특례제한법 제100조의3·제100조의5). 개정 기준으로 처음 신청하는 정기신청은 2028년 5월이며, 2027년 5월 신청은 2026년 소득분이라 종전 기준입니다.',
      source: { name: '기획재정부 · 2026년 세제개편안 / 조세특례제한법 개정(법률 제22152호)', url: 'https://www.moef.go.kr/' }
    },
    {
      id: 'ev-excise', cat: '세금', title: '전기차 개별소비세 감면 300만 → 200만원',
      before: '최대 300만원 감면', after: '최대 200만원 감면 (수소차 300만원)',
      date: '2027-01-01', dateLabel: '2027. 1. 1.', status: '확정', statusKind: 'ok',
      tags: ['all'],
      summary: '2027년 반출분부터 전기차 개별소비세 감면 한도가 200만원(2028년 100만원)으로 줄고, 수소전기차는 300만원(2028년 150만원)으로 줄어듭니다(조세특례제한법 제109조, 법률 제22152호).',
      source: { name: '국가법령정보센터 · 조세특례제한법 제109조(법률 제22152호)', url: 'https://www.law.go.kr/lsLinkProc.do?efYd=20270101&joNo=010900&lsNm=%EC%A1%B0%EC%84%B8%ED%8A%B9%EB%A1%80%EC%A0%9C%ED%95%9C%EB%B2%95&mode=11' }
    },
    {
      id: 'holidays', cat: '건강·생활', title: '2027년 공휴일 24일 · 대체공휴일 7일',
      before: '2026년 공휴일 일정', after: '공휴일 24일 · 대체공휴일 7일 · 주 5일제 실질 휴일 119일',
      date: '2027-01-01', dateLabel: '2027. 1. 1.', status: '확정', statusKind: 'ok',
      tags: ['all'],
      summary: '우주항공청 2027년 월력요항(2026. 6. 29. 공고) 기준. 대체공휴일 7일(2/9 설날·5/3 노동절·7/19 제헌절·8/16 광복절·10/4 개천절·10/11 한글날·12/27 기독탄신일), 3일 이상 연휴 10번.',
      source: { name: '대한민국 정책브리핑 · 우주항공청 「2027년 월력요항」 발표', url: 'https://www.korea.kr/briefing/pressReleaseView.do?newsId=156768474' }
    },
    {
      id: 'basic-pension', cat: '복지·육아', title: '기초연금 국내 거주 5년 요건 신설',
      before: '국내 거주 요건 없음', after: '19세 이후 국내 5년 이상 거주해야 지급',
      date: '2027-04-21', dateLabel: '2027. 4. 21.', status: '확정', statusKind: 'ok',
      tags: ['all'],
      summary: '기초연금법 개정(법률 제22097호)으로 19세 이후 국내에 5년 이상 거주하지 않은 사람은 기초연금을 받을 수 없습니다(대통령령 예외). 시행 이후 신청자부터 적용되고, 장애인연금 수급자는 65세에 기초연금 신청을 한 것으로 봅니다.',
      source: { name: '국가법령정보센터 · 기초연금법(법률 제22097호)', url: 'https://www.law.go.kr/LSW/lsSc.do?menuId=1&subMenuId=15&tabMenuId=81&query=%EA%B8%B0%EC%B4%88%EC%97%B0%EA%B8%88%EB%B2%95' }
    },
    {
      id: 'virtual-assets', cat: '세금', title: '가상자산 과세 2029년으로 연기',
      before: '2027년 1월 1일 과세 시행 예정', after: '2029년 1월 1일로 2년 연기',
      date: '2027-01-01', dateLabel: '2027. 1. 1.', status: '확정', statusKind: 'ok',
      tags: ['youth', 'worker'],
      summary: '가상자산 소득에 대한 과세 시행일이 2027년 1월 1일에서 2029년 1월 1일로 2년 미뤄집니다(소득세법 개정, 법률 제22151호). 2027년에 가상자산을 팔아도 양도소득세는 과세되지 않습니다.',
      source: { name: '국가법령정보센터 · 소득세법(법률 제22151호)', url: 'https://www.law.go.kr/lsRvsDocInfoR.do?lsiSeq=292829' }
    },
    {
      id: 'marriage-grant', cat: '복지·육아', title: '혼인지원금 1인 50만원(부부 100만원)',
      before: '혼인세액공제 1인 50만원', after: '현금 혼인지원금 1인 50만원 · 부부 100만원',
      date: '2027-07-01', dateLabel: '2027년 하반기 신청 (예정)', status: '예정', statusKind: 'soon',
      tags: ['family', 'youth'],
      summary: '인구전략위원회 「2027년 꼭 챙겨야 할 인구정책 22선」(2026. 12. 22.) 기준. 2027년 1월 1일 이후 혼인신고를 한 부부가 대상이며, 세부 지급 절차를 마련한 뒤 하반기부터 신청을 받습니다. 상반기 혼인신고 부부도 신청하면 받을 수 있습니다.',
      source: { name: '대통령직속 인구전략위원회 · 2027년 인구정책 22선', url: 'https://www.betterfuture.go.kr/' }
    }
  ];

  var CHANGES_BY_ID = {};
  CHANGES.forEach(function (c) { CHANGES_BY_ID[c.id] = c; });

  var TIMELINE = [
    { key: 'jan1', date: '2027. 1. 1.', label: '새해 첫날', headline: '급여·보험료·세금이 한꺼번에 바뀝니다',
      ids: ['min-wage', 'pension', 'health', 'employment-rate', 'freelance-wh', 'rent-credit', 'dependent', 'transit-card', 'birth-credit', 'child-allowance', 'median-income', 'unemployment', 'ei-coverage', 'youth-pension', 'eitc', 'ev-excise', 'holidays', 'virtual-assets'] },
    { key: 'jan21', date: '2027. 1. 21.', label: '1월 21일', headline: '아동수당·첫만남이용권 신청 절차 개선', ids: ['child-application'] },
    { key: 'apr21', date: '2027. 4. 21.', label: '4월 21일', headline: '기초연금 국내 거주 5년 요건 신설', ids: ['basic-pension'] },
    { key: 'jun10', date: '2027. 6. 10.', label: '6월 10일', headline: '연차 반일 단위 분할 사용', ids: ['annual-leave'] },
    { key: 'jul', date: '2027. 7. (예정)', label: '7월', headline: '아동기본수당·아이맞이지원금 시행 예정', ids: ['child-basic'] },
    { key: 'h2', date: '2027년 하반기 (예정)', label: '하반기', headline: '혼인지원금 신청', ids: ['marriage-grant'] }
  ];

  /* -------------------------------------------------------------- 유틸리티 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  // 원 단위 절사. 부동소수 오차(28,199.999999999996 같은 값)가 1원을 깎지 않도록 보정한다.
  function int(v) {
    var n = num(v);
    return n < 0 ? -Math.floor(-n + 1e-6) : Math.floor(n + 1e-6);
  }

  /* ------------------------------------------------------- 최저임금 비교 */

  function minWage(year) {
    var y = Number(year) === 2026 ? 2026 : 2027;
    var m = MIN_WAGE[y];
    return {
      year: y, hourly: m.hourly, daily: m.hourly * DAILY_HOURS,
      monthly: m.hourly * MONTHLY_HOURS, monthlyHours: MONTHLY_HOURS, notice: m.notice
    };
  }

  function minWageCompare() {
    var a = minWage(2026), b = minWage(2027);
    return {
      y2026: a, y2027: b,
      hourlyDiff: b.hourly - a.hourly,
      hourlyRate: a.hourly > 0 ? (b.hourly - a.hourly) / a.hourly : 0,
      dailyDiff: b.daily - a.daily,
      monthlyDiff: b.monthly - a.monthly,
      monthlyRate: a.monthly > 0 ? (b.monthly - a.monthly) / a.monthly : 0,
      // 40시간제 주휴수당(1주 8시간 유급주휴) = 시급 × 8시간
      weeklyAllowance2026: a.hourly * 8,
      weeklyAllowance2027: b.hourly * 8
    };
  }

  /** 내 시급이 2027년 최저임금 이상인지 */
  function hourlyCheck(hourly) {
    var h = num(hourly);
    if (h <= 0) return { valid: false };
    var min = MIN_WAGE[2027].hourly;
    var diff = h - min;
    return {
      valid: true, hourly: h, minimum: min, diff: diff, ok: diff >= 0,
      rate: h / min - 1,
      // 월 209시간 기준 월 급여와 최저임금 월 환산액 차이
      monthly: h * MONTHLY_HOURS,
      monthlyMin: MIN_WAGE[2027].monthly,
      monthlyDiff: (h - min) * MONTHLY_HOURS
    };
  }

  /* ---------------------------------------------------- 4대보험 (근로자) */

  function premiums(monthlyTaxable, year, opts) {
    opts = opts || {};
    var y = Number(year) === 2026 ? 2026 : 2027;
    var r = RATES[y];
    var taxable = Math.max(0, num(monthlyTaxable));
    var pBase = 0;
    if (taxable > 0) {
      pBase = Math.floor(taxable / 1000) * 1000; // 천원 미만 버림
      pBase = clamp(pBase, PENSION_MIN_BASE, PENSION_MAX_BASE);
    }
    var pension = opts.pensionExempt ? 0 : int(pBase * r.pensionEmployee);
    var health = int(taxable * r.healthEmployee);
    var ltci = int(taxable * r.ltciRate / 2); // 장기요양보험료율(소득 대비)의 절반 = 근로자 몫
    var employmentRate = (opts.employmentProposed && y === 2027) ? EMPLOYMENT_PROPOSED : r.employmentEmployee;
    var employment = int(taxable * employmentRate);

    return {
      year: y,
      taxableMonthly: taxable,
      pensionBase: pBase,
      pension: pension,
      health: health,
      ltci: ltci,
      employment: employment,
      employmentRate: employmentRate,
      total: pension + health + ltci + employment,
      // 사업주는 근로자와 같은 4대보험료(국민연금·건강·장기요양·실업급여)를 한 번 더 부담한다(사업주 고용안정·산재 별도)
      employerSameAsEmployee: pension + health + ltci + employment
    };
  }

  /* --------------------------------------------------------- 근로소득공제 */

  function laborIncomeDeduction(grossAnnual) {
    var g = Math.max(0, num(grossAnnual));
    var d;
    if (g <= 5000000) d = g * 0.70;
    else if (g <= 15000000) d = 3500000 + (g - 5000000) * 0.40;
    else if (g <= 45000000) d = 7500000 + (g - 15000000) * 0.15;
    else if (g <= 100000000) d = 12000000 + (g - 45000000) * 0.05;
    else d = 14750000 + (g - 100000000) * 0.02;
    return Math.min(d, LIMITS.laborIncomeDeductionCap);
  }

  /* ------------------------------------------------------------- 세액공제 */

  function workTaxCreditLimit(grossAnnual) {
    var g = Math.max(0, num(grossAnnual));
    if (g <= 33000000) return 740000;
    if (g <= 70000000) return Math.max(660000, 740000 - (g - 33000000) * 0.008);
    if (g <= 120000000) return Math.max(500000, 660000 - (g - 70000000) * 0.5);
    return Math.max(200000, 500000 - (g - 120000000) * 0.5);
  }

  function workTaxCredit(grossTax, grossAnnual) {
    var t = Math.max(0, num(grossTax));
    var credit = t <= 1300000 ? t * 0.55 : 715000 + (t - 1300000) * 0.30;
    return Math.min(credit, workTaxCreditLimit(grossAnnual));
  }

  function childTaxCredit(children) {
    var n = clamp(Math.floor(num(children)), 0, LIMITS.maxChildren);
    if (n <= 0) return 0;
    if (n === 1) return 250000;
    if (n === 2) return 550000;
    return 550000 + (n - 2) * 400000;
  }

  /* ------------------------------------------------------------- 소득세 */

  function grossIncomeTax(taxBase) {
    var t = Math.max(0, num(taxBase));
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (t <= TAX_BRACKETS[i][0]) {
        return Math.max(0, t * TAX_BRACKETS[i][1] - TAX_BRACKETS[i][2]);
      }
    }
    return 0;
  }

  function bracketOf(taxBase) {
    var t = Math.max(0, num(taxBase));
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (t <= TAX_BRACKETS[i][0]) {
        return { rate: TAX_BRACKETS[i][1], deduction: TAX_BRACKETS[i][2], index: i };
      }
    }
    return { rate: 0.45, deduction: 65940000, index: 7 };
  }

  /**
   * 연간 근로소득세 계산 (연말정산 구조를 그대로 따른다)
   * @param {object} o annualGross(총급여), pensionAnnual, healthAnnual(건강+장기요양),
   *                   employmentAnnual(고용보험), dependents(본인 포함 1~11), children(0~5),
   *                   standardCredit(bool)
   */
  function incomeTax(o) {
    o = o || {};
    var gross = Math.max(0, num(o.annualGross));
    var dependents = clamp(int(o.dependents) || 1, 1, LIMITS.maxDependents);
    var children = clamp(int(o.children), 0, LIMITS.maxChildren);
    var standardCredit = !!o.standardCredit;

    var laborDeduction = laborIncomeDeduction(gross);
    var earnedIncome = Math.max(0, gross - laborDeduction);

    var basicDeduction = dependents * LIMITS.basicDeductionPerPerson;
    var pensionDeduction = Math.max(0, num(o.pensionAnnual));
    // 표준세액공제를 받으면 특별소득공제(건강보험료·장기요양보험료·고용보험료)는 신청하지 않은 것으로 본다
    var healthDeduction = standardCredit ? 0 : Math.max(0, num(o.healthAnnual));
    var employmentDeduction = standardCredit ? 0 : Math.max(0, num(o.employmentAnnual));
    var insuranceDeduction = healthDeduction + employmentDeduction;

    var deductions = basicDeduction + pensionDeduction + insuranceDeduction;
    var taxBase = Math.max(0, earnedIncome - deductions);

    var grossTax = grossIncomeTax(taxBase);
    var workCredit = workTaxCredit(grossTax, gross);
    var childCredit = childTaxCredit(children);
    var standard = standardCredit ? LIMITS.standardTaxCredit : 0;

    var credits = workCredit + childCredit + standard;
    var determined = Math.max(0, grossTax - credits);
    determined = int(determined);
    var localTax = int(determined * 0.10);

    return {
      annualGross: gross,
      dependents: dependents,
      children: children,
      standardCredit: standardCredit,
      laborDeduction: laborDeduction,
      earnedIncome: earnedIncome,
      basicDeduction: basicDeduction,
      pensionDeduction: pensionDeduction,
      healthDeduction: healthDeduction,
      employmentDeduction: employmentDeduction,
      insuranceDeduction: insuranceDeduction,
      totalIncomeDeduction: deductions,
      taxBase: taxBase,
      bracket: bracketOf(taxBase),
      grossTax: grossTax,
      workCredit: workCredit,
      workCreditLimit: workTaxCreditLimit(gross),
      childCredit: childCredit,
      basicTaxCredit: standard,
      totalTaxCredit: credits,
      determined: determined,
      localTax: localTax,
      totalTax: determined + localTax
    };
  }

  /* --------------------------------------------------------- 실수령액 */

  /**
   * 연도별 월 실수령액
   * @param {object} o monthlyGross(세전 월급), mealNonTaxable(월 비과세 식대, 최대 20만),
   *                   dependents(본인 포함), children(20세 이하 자녀 수), withholding(0.8|1|1.2),
   *                   standardCredit, pensionExempt, employmentProposed(2027년 고용보험 1.0% 개정안),
   *                   year(2026|2027)
   */
  function takeHome(o) {
    o = o || {};
    var year = Number(o.year) === 2026 ? 2026 : 2027;
    var monthlyGross = Math.max(0, num(o.monthlyGross));
    var annual = monthlyGross * 12;
    var mealRequested = Math.max(0, num(o.mealNonTaxable));
    var meal = Math.min(mealRequested, LIMITS.mealNonTaxable, monthlyGross);
    var taxableMonthly = Math.max(0, monthlyGross - meal);
    var withholding = num(o.withholding);
    if ([0.8, 1, 1.2].indexOf(withholding) < 0) withholding = 1;

    var pre = premiums(taxableMonthly, year, {
      employmentProposed: o.employmentProposed,
      pensionExempt: o.pensionExempt
    });
    var annualGross = Math.max(0, annual - meal * 12);

    var tax = incomeTax({
      annualGross: annualGross,
      pensionAnnual: pre.pension * 12,
      healthAnnual: (pre.health + pre.ltci) * 12,
      employmentAnnual: pre.employment * 12,
      dependents: o.dependents,
      children: o.children,
      standardCredit: o.standardCredit
    });

    var monthlyIncomeTax = int((tax.determined / 12) * withholding);
    var monthlyLocalTax = int(monthlyIncomeTax * 0.10);
    var monthlyDeduction = pre.total + monthlyIncomeTax + monthlyLocalTax;

    return {
      year: year,
      monthlyGross: monthlyGross,
      mealAllowance: meal,
      mealRequested: mealRequested,
      mealOverLimit: mealRequested > LIMITS.mealNonTaxable,
      taxableMonthly: taxableMonthly,
      annualGross: annualGross,
      withholding: withholding,
      premiums: pre,
      tax: tax,
      monthlyIncomeTax: monthlyIncomeTax,
      monthlyLocalTax: monthlyLocalTax,
      monthlyDeduction: monthlyDeduction,
      monthlyNet: monthlyGross - monthlyDeduction,
      annualNet: (monthlyGross - monthlyDeduction) * 12,
      annualDeduction: monthlyDeduction * 12,
      deductionRate: monthlyGross > 0 ? monthlyDeduction / monthlyGross : 0
    };
  }

  /** 2026년 vs 2027년 월 실수령액 비교 */
  function compareSalary(o) {
    o = o || {};
    var a = takeHome(Object.assign({}, o, { year: 2026 }));
    var b = takeHome(Object.assign({}, o, { year: 2027 }));

    var d = {
      pension: b.premiums.pension - a.premiums.pension,
      health: b.premiums.health - a.premiums.health,
      ltci: b.premiums.ltci - a.premiums.ltci,
      employment: b.premiums.employment - a.premiums.employment,
      premiums: b.premiums.total - a.premiums.total,
      incomeTax: (b.monthlyIncomeTax + b.monthlyLocalTax) - (a.monthlyIncomeTax + a.monthlyLocalTax),
      net: b.monthlyNet - a.monthlyNet
    };
    d.annualNet = d.net * 12;
    d.annualPremiums = d.premiums * 12;
    d.employmentProposed = !!(o.employmentProposed && o.employmentProposed !== 'false');

    return {
      input: {
        monthlyGross: b.monthlyGross, mealAllowance: b.mealAllowance,
        dependents: b.tax.dependents, children: b.tax.children,
        employmentProposed: d.employmentProposed
      },
      y2026: a,
      y2027: b,
      diff: d,
      // 2027년 최저임금 월 환산액 대비 입력 월급
      minWageMonthly2027: MIN_WAGE[2027].monthly,
      belowMinWage2027: b.monthlyGross > 0 && b.monthlyGross < MIN_WAGE[2027].monthly,
      mealApplied: a.mealAllowance
    };
  }

  /* --------------------------------------------------- 체크리스트 필터 */

  /** 선택한 태그(직군)에 해당하는 변경사항. 태그가 비었으면 전체. */
  function filterChanges(tags) {
    var list = (tags || []).filter(function (t) { return t && t !== 'all'; });
    if (!list.length) return CHANGES.slice();
    return CHANGES.filter(function (c) {
      if (c.tags.indexOf('all') >= 0) return true;
      for (var i = 0; i < list.length; i++) {
        if (c.tags.indexOf(list[i]) >= 0) return true;
      }
      return false;
    });
  }

  function countByStatus(list) {
    var out = { ok: 0, soon: 0, plan: 0, total: (list || []).length };
    (list || []).forEach(function (c) { if (out[c.statusKind] !== undefined) out[c.statusKind] += 1; });
    return out;
  }

  function timelineFor(ids) {
    return TIMELINE.map(function (group) {
      return {
        key: group.key, date: group.date, label: group.label, headline: group.headline,
        items: group.ids.filter(function (id) { return !ids || ids.indexOf(id) >= 0; }).map(function (id) { return CHANGES_BY_ID[id]; }).filter(Boolean)
      };
    }).filter(function (g) { return g.items.length > 0; });
  }

  /* ------------------------------------------------------------ 표시 형식 */

  function comma(intStr) {
    return String(intStr).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function formatWon(n) {
    return comma(Math.round(num(n))) + '원';
  }

  function formatNumber(n) {
    return comma(Math.round(num(n)));
  }

  function formatPercent(v, digits) {
    var d = typeof digits === 'number' ? digits : 1;
    return (num(v) * 100).toFixed(d) + '%';
  }

  function formatTwo(n) {
    var v = Math.round(num(n) * 100) / 100;
    var parts = v.toFixed(2).split('.');
    return comma(parts[0]) + '.' + parts[1];
  }

  var api = {
    MONTHLY_HOURS: MONTHLY_HOURS,
    MIN_WAGE: MIN_WAGE,
    RATES: RATES,
    EMPLOYMENT_PROPOSED: EMPLOYMENT_PROPOSED,
    TAGS: TAGS,
    CHANGES: CHANGES,
    CHANGES_BY_ID: CHANGES_BY_ID,
    TIMELINE: TIMELINE,
    minWage: minWage,
    minWageCompare: minWageCompare,
    hourlyCheck: hourlyCheck,
    premiums: premiums,
    laborIncomeDeduction: laborIncomeDeduction,
    workTaxCreditLimit: workTaxCreditLimit,
    workTaxCredit: workTaxCredit,
    childTaxCredit: childTaxCredit,
    grossIncomeTax: grossIncomeTax,
    bracketOf: bracketOf,
    incomeTax: incomeTax,
    takeHome: takeHome,
    compareSalary: compareSalary,
    filterChanges: filterChanges,
    countByStatus: countByStatus,
    timelineFor: timelineFor,
    formatWon: formatWon,
    formatNumber: formatNumber,
    formatPercent: formatPercent,
    formatTwo: formatTwo
  };

  return api;
});
