/*!
 * 2027 건강검진 · 국가암검진 대상자 판정 (National Health Screening Eligibility) — 계산 엔진
 *
 * 화면과 분리된 순수 함수 모음입니다. 브라우저에서는 window.HealthCheckup,
 * 테스트(Node/quickjs)에서는 module.exports로 같은 객체를 노출합니다.
 *
 * 기준 (2026-12-18 확인)
 *  - 일반건강검진 대상 — 국민건강보험법 시행령 제25조, 국민건강보험공단 「일반건강검진 실시안내」
 *      · 직장가입자(사무직·비사무직) : 나이 제한 없음. 사무직은 2년마다, 비사무직은 매년.
 *      · 지역가입자 세대주 : 나이 제한 없음, 2년마다.
 *      · 지역가입자 세대원 · 피부양자 : 20세 이상, 2년마다.
 *      · 의료급여수급권자 : 20~64세는 2년마다 일반건강검진, 66세 이상은 의료급여 생애전환기검진(2년마다).
 *      · 2년 주기는 출생연도의 짝·홀에 맞춘다 — 짝수년도 출생자는 짝수년도, 홀수년도 출생자는 홀수년도.
 *        → 2026년은 짝수년도 출생자, 2027년은 홀수년도 출생자 차례.
 *  - 국가암검진 — 공단 「암검진 실시안내」, 질병관리청 국가암검진사업 안내
 *      · 위암 : 만 40세 이상 남녀, 2년마다, 위내시경(어려우면 위장조영검사)
 *      · 대장암 : 만 50세 이상 남녀, 1년마다 분변잠혈검사(양성 시 대장내시경) — 출생연도 홀짝과 무관
 *      · 간암 : 만 40세 이상 남녀 중 고위험군, 6개월마다(상·하반기 1회) 간초음파 + 혈청알파태아단백
 *      · 유방암 : 만 40세 이상 여성, 2년마다 유방촬영술
 *      · 자궁경부암 : 만 20세 이상 여성, 2년마다 자궁경부세포검사
 *      · 폐암 : 만 54~74세 남녀 중 고위험군(30갑년 이상 흡연력 + 현재 흡연 등), 2년마다 저선량 흉부 CT
 *      2년 주기 암종(위·유방·자궁경부·폐)은 출생연도 짝·홀에 맞춰 실시한다.
 *      폐암 고위험군은 직전 2년 내 국가건강검진·금연치료 사업 문진표로 흡연력이 확인돼야 하고,
 *      국가폐암검진을 받은 뒤 금연한 사람은 금연 15년 이내(74세까지)까지 대상이다.
 *  - 검진 나이 = 기준연도 − 출생연도 (공단 안내표와 같은 '해당 연도 나이'. 생일과 무관).
 *  - 성·연령별 추가 항목 — 공단 「일반건강검진 실시안내」 성·연령별 검사 항목 표
 *      이상지질혈증(남 24세 이상·여 40세 이상, 4년마다), B형간염 40세, C형간염 56세,
 *      폐기능검사 56·66세(2026년 신설), 여성 골밀도 54·60·66세, 인지기능장애검사 66세 이상 2년마다,
 *      우울증(20~34세 2년마다 · 35세부터 연령대별 1회), 조기정신증(20~34세 2년마다),
 *      생활습관평가 40·50·60·70세, 노인신체기능검사 66·70·80세, 치면세균막검사 40세.
 *  - 2027년부터 흉부 방사선 검사 대상이 20세 이상 전원 → 50세 이상(20~49세는 고위험 직업군 70개 직종
 *      한시 지원)으로 조정된다(보건복지부 2025-12-31 보도자료, 1년 준비 후 시행).
 *  - 비용 : 일반검진은 본인부담 없음. 암검진은 공단 90%·수검자 10%(대장암·자궁경부암은 전액 공단),
 *      전년도 11월 보험료 하위 50%와 의료급여수급권자는 무료(2026년 기준 직장 127,500원·지역 60,000원 이하).
 *
 * 참고용 도구입니다. 개인별 실제 대상은 공단 '건강검진 대상 조회'(홈페이지·앱, 1577-1000)로 확정됩니다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.HealthCheckup = api;
  }
}(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var BASIS = {
    version: '2026-12-18',
    // 기준 연도별 출생연도 짝·홀 (0 = 짝수, 1 = 홀수)
    years: {
      '2026': { year: 2026, parity: 0, parityWord: '짝수', parityText: '짝수년도 출생자' },
      '2027': { year: 2027, parity: 1, parityWord: '홀수', parityText: '홀수년도 출생자' }
    },
    minBirthYear: 1900,
    maxAge: 120,
    general: {
      minAge: 20,
      medicalMaxAge: 64,
      medicalTransitionAge: 66
    },
    cancer: {
      stomach: { minAge: 40, cycleYears: 2 },
      colon: { minAge: 50, cycleYears: 1 },
      liver: { minAge: 40, cycleMonths: 6 },
      breast: { minAge: 40, cycleYears: 2 },
      cervical: { minAge: 20, cycleYears: 2 },
      lung: { minAge: 54, maxAge: 74, cycleYears: 2, minPackYears: 30, quitYears: 15 }
    },
    cost: {
      examShare: 0.1,
      alwaysFree: ['colon', 'cervical'],
      freeThreshold2026: { work: 127500, region: 60000 }
    },
    chestXray2027: { minAge: 50, highRiskJobs: 70 }
  };

  /* ---------------------------------------------------------- 공통 도우미 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    var s = String(v == null ? '' : v).replace(/[^0-9.\-]/g, '');
    if (s === '' || s === '-' || s === '.' || s === '-.') return NaN;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  function round1(v) { return Math.round(v * 10) / 10; }

  function yearRules(year) {
    var key = String(year == null ? '' : year);
    return BASIS.years[key] || null;
  }

  // 검진 연도 기준 나이(해당 연도 나이 = 기준연도 − 출생연도). 공단 대상표와 같은 방식.
  function ageOf(year, birthYear) {
    var y = Number(year), b = Number(birthYear);
    if (!isFinite(y) || !isFinite(b)) return NaN;
    if (b < BASIS.minBirthYear || b > y) return NaN;
    var age = y - b;
    if (age > BASIS.maxAge) return NaN;
    return age;
  }

  function parityOf(birthYear) { return Number(birthYear) % 2; }

  function nextAgeFor(age, start, step) {
    if (age < start) return start;
    var r = (age - start) % step;
    return r === 0 ? age + step : age + (step - r);
  }

  /* ------------------------------------------------------- 가입자 유형 */

  var INSURED = {
    office: {
      label: '직장가입자 · 사무직',
      cycle: '2년마다(출생연도 짝·홀)',
      annual: false
    },
    nonoffice: {
      label: '직장가입자 · 비사무직(현장·생산)',
      cycle: '매년(출생연도 무관)',
      annual: true
    },
    regional_head: {
      label: '지역가입자 세대주',
      cycle: '2년마다(출생연도 짝·홀)',
      annual: false
    },
    regional_member: {
      label: '지역가입자 세대원',
      cycle: '2년마다 · 20세 이상',
      annual: false
    },
    dependent: {
      label: '피부양자',
      cycle: '2년마다 · 20세 이상',
      annual: false
    },
    medical: {
      label: '의료급여수급권자',
      cycle: '20~64세 2년마다 · 66세 이상 생애전환기검진',
      annual: false
    }
  };

  /* ---------------------------------------------- 성·연령별 추가 검사 항목 */

  var ITEMS = [
    {
      key: 'lipid',
      name: '이상지질혈증 검사',
      rule: '남성 24세 이상 · 여성 40세 이상, 4년마다',
      match: function (age, sex) {
        return sex === 'male' ? (age >= 24 && (age - 24) % 4 === 0)
          : (age >= 40 && (age - 40) % 4 === 0);
      },
      tip: function (age, sex) {
        var next = sex === 'male'
          ? nextAgeFor(age, 24, 4)
          : nextAgeFor(age, 40, 4);
        return '총콜레스테롤·HDL·중성지방·LDL' + (sex === 'male' ? ' (남성 24·28·32…세)' : ' (여성 40·44·48…세)') +
          ' — 다음 차례는 ' + next + '세.';
      }
    },
    {
      key: 'hepb',
      name: 'B형간염 검사',
      rule: '40세 1회(보균자·면역자 제외)',
      match: function (age) { return age === 40; },
      tip: function () { return 'B형간염 바이러스 표면항원·항체 검사. 이미 보균자이거나 항체가 있으면 받지 않습니다.'; }
    },
    {
      key: 'hepc',
      name: 'C형간염 검사',
      rule: '56세 1회',
      match: function (age) { return age === 56; },
      tip: function () { return '2025년부터 생애 1회 도입. 항체 양성이면 확진(RNA) 검사를 받습니다.'; }
    },
    {
      key: 'lungfn',
      name: '폐기능검사',
      rule: '56·66세',
      match: function (age) { return age === 56 || age === 66; },
      tip: function () { return '2026년 신설 — 만성폐쇄성폐질환(COPD) 조기 발견. 검사 30분 전 격렬한 운동, 4시간 전 금주, 1시간 전 금연.'; }
    },
    {
      key: 'bone',
      name: '골밀도 검사',
      rule: '여성 54·60·66세',
      match: function (age, sex) { return sex === 'female' && (age === 54 || age === 60 || age === 66); },
      tip: function () { return '2025년부터 60세 여성이 추가됐습니다.'; }
    },
    {
      key: 'cognitive',
      name: '인지기능장애검사',
      rule: '66세 이상 2년마다',
      match: function (age) { return age >= 66 && (age - 66) % 2 === 0; },
      tip: function () { return '66·68·70…세 홀짝에 맞춰 2년마다.'; }
    },
    {
      key: 'depression',
      name: '우울증 검사',
      rule: '20~34세 2년마다 · 35세부터 연령대(10년)마다 1회',
      match: function (age) {
        return (age >= 20 && age <= 34 && (age - 20) % 2 === 0) || (age >= 35 && age <= 79);
      },
      tip: function (age) {
        if (age <= 34) return '20·22·24…34세 2년마다. 조기정신증 검사와 함께 실시합니다.';
        var band = Math.floor(age / 10) * 10;
        return band + '대 중 1회 — 예전에 받은 적이 있으면 이번에는 받지 않습니다.';
      }
    },
    {
      key: 'psychosis',
      name: '조기정신증 검사',
      rule: '20~34세 2년마다',
      match: function (age) { return age >= 20 && age <= 34 && (age - 20) % 2 === 0; },
      tip: function () { return '20·22·24…34세 2년마다. 우울증 검사와 함께 문진·상담.'; }
    },
    {
      key: 'lifestyle',
      name: '생활습관평가',
      rule: '40·50·60·70세',
      match: function (age) { return age === 40 || age === 50 || age === 60 || age === 70; },
      tip: function () { return '흡연·음주·운동·식습관을 평가합니다.'; }
    },
    {
      key: 'senior',
      name: '노인신체기능검사',
      rule: '66·70·80세',
      match: function (age) { return age === 66 || age === 70 || age === 80; },
      tip: function () { return '낙상·근력·평형·보행 정도를 확인합니다.'; }
    },
    {
      key: 'plaque',
      name: '치면세균막검사',
      rule: '40세(구강검진)',
      match: function (age) { return age === 40; },
      tip: function () { return '구강검진 때 함께 받습니다.'; }
    }
  ];

  var COMMON_ITEMS = [
    { name: '진찰 및 상담', detail: '문진표 작성 후 의사 진찰' },
    { name: '신체계측', detail: '신장·체중·허리둘레·비만도' },
    { name: '시력·청력검사', detail: '눈과 귀' },
    { name: '혈압측정', detail: '수축기·이완기' },
    { name: '흉부 방사선 검사', detail: '2026년까지 20세 이상 전원 → 2027년부터 50세 이상(20~49세는 고위험 직업군 70개 직종 한시 지원)' },
    { name: '혈액검사', detail: '혈색소·공복혈당·AST·ALT·γ-GTP·혈청크레아티닌·e-GFR' },
    { name: '요검사', detail: '소변검사' },
    { name: '구강검진', detail: '치아·잇몸 상태' }
  ];

  /* ------------------------------------------------------- 일반건강검진 */

  function ageItems(input) {
    input = input || {};
    var rules = yearRules(input.year);
    var age = rules ? ageOf(rules.year, input.birthYear) : NaN;
    var sex = input.sex === 'female' ? 'female' : 'male';
    if (!rules || isNaN(age)) return [];
    return ITEMS.filter(function (it) { return it.match(age, sex); }).map(function (it) {
      return { key: it.key, name: it.name, rule: it.rule, tip: it.tip(age, sex) };
    });
  }

  function itemsTable(input) {
    input = input || {};
    var rules = yearRules(input.year);
    var age = rules ? ageOf(rules.year, input.birthYear) : NaN;
    var sex = input.sex === 'female' ? 'female' : 'male';
    if (!rules || isNaN(age)) {
      return { valid: false, year: rules ? rules.year : Number(input.year), age: age, sex: sex, count: 0, rows: [],
        summary: '출생연도를 4자리(예: 1987)로 넣어 주세요.' };
    }
    var rows = ITEMS.map(function (it) {
      var on = it.match(age, sex);
      return { key: it.key, name: it.name, rule: it.rule, detail: it.tip(age, sex), current: on };
    });
    var current = rows.filter(function (r) { return r.current; });
    return {
      valid: true,
      year: rules.year,
      age: age,
      sex: sex,
      count: current.length,
      rows: rows,
      summary: rules.year + '년 ' + age + '세 ' + (sex === 'female' ? '여성' : '남성') + ' — 이번 나이에 해당하는 성·연령별 항목 ' + current.length + '개'
    };
  }

  function generalCheckup(input) {
    input = input || {};
    var rules = yearRules(input.year);
    var year = rules ? rules.year : Number(input.year);
    var birth = num(input.birthYear);
    var age = ageOf(year, birth);
    var sex = input.sex === 'female' ? 'female' : 'male';
    var typeKey = INSURED[input.insured] ? input.insured : 'office';
    var ins = INSURED[typeKey];

    if (!rules || isNaN(age)) {
      return {
        valid: false, year: year, birthYear: birth, age: NaN, sex: sex, insured: typeKey, label: ins.label,
        eligible: false, status: 'invalid', parityMatch: null, checks: [], items: [], nextYear: null,
        headline: '출생연도를 확인해 주세요',
        detail: '출생연도를 4자리(예: 1987)로 넣거나 기준 연도(2026·2027)를 선택해 주세요. 출생연도는 기준 연도보다 뒤일 수 없습니다.',
        note: ''
      };
    }

    var parity = parityOf(birth);
    var parityMatch = parity === rules.parity;
    var checks = [];

    checks.push({
      key: 'parity',
      label: '출생연도 짝·홀',
      ok: parityMatch,
      detail: birth + '년생(' + (parity ? '홀수' : '짝수') + ') · ' + year + '년(' + rules.parityWord + ') → ' +
        (parityMatch ? '차례가 맞습니다.' : '차례가 아닙니다. 다음 2년 주기 차례는 ' + (year + 1) + '년입니다.'),
      source: '2년 주기 — 짝수년도 출생자는 짝수년도, 홀수년도 출생자는 홀수년도'
    });

    var ageOk = true, ageDetail = '', status = 'offyear', eligible = false, nextYear = null;

    if (typeKey === 'nonoffice') {
      ageOk = true;
      ageDetail = '비사무직 직장가입자는 출생연도와 관계없이 매년 대상입니다.';
      eligible = true;
      status = 'eligible';
    } else if (typeKey === 'office') {
      ageOk = true;
      ageDetail = '직장가입자는 나이와 관계없이 대상입니다(20세 미만도 포함).';
      eligible = parityMatch;
      status = parityMatch ? 'eligible' : 'offyear';
    } else if (typeKey === 'regional_head') {
      ageOk = true;
      ageDetail = '지역가입자 세대주는 나이와 관계없이 대상입니다.';
      eligible = parityMatch;
      status = parityMatch ? 'eligible' : 'offyear';
    } else if (typeKey === 'regional_member' || typeKey === 'dependent') {
      var who = typeKey === 'dependent' ? '피부양자' : '지역가입자 세대원';
      ageOk = age >= BASIS.general.minAge;
      ageDetail = ageOk
        ? '20세 이상 ' + who + '입니다.'
        : who + '은 20세 이상부터 대상입니다(' + (BASIS.general.minAge - age) + '세 부족).';
      eligible = ageOk && parityMatch;
      status = !ageOk ? 'young' : (parityMatch ? 'eligible' : 'offyear');
    } else if (typeKey === 'medical') {
      if (age >= BASIS.general.minAge && age <= BASIS.general.medicalMaxAge) {
        ageOk = true;
        ageDetail = '20~64세 의료급여수급권자는 일반건강검진 대상입니다.';
        eligible = parityMatch;
        status = parityMatch ? 'eligible' : 'offyear';
      } else if (age >= BASIS.general.medicalTransitionAge) {
        ageOk = true;
        ageDetail = '66세 이상 의료급여수급권자는 의료급여 생애전환기검진(2년마다) 대상입니다.';
        eligible = parityMatch;
        status = parityMatch ? 'eligible' : 'offyear';
      } else if (age === BASIS.general.medicalTransitionAge - 1) {
        ageOk = true;
        ageDetail = '65세는 일반건강검진(20~64세)과 의료급여 생애전환기검진(66세 이상) 사이에 있어 공단에 확인이 필요합니다.';
        eligible = false;
        status = 'check';
      } else {
        ageOk = false;
        ageDetail = '의료급여수급권자는 20세부터 대상입니다(' + (BASIS.general.minAge - age) + '세 부족).';
        eligible = false;
        status = 'young';
      }
    }

    if (status === 'offyear') nextYear = year + 1;
    if (status === 'young') nextYear = birth + BASIS.general.minAge;

    checks.push({
      key: 'type',
      label: '가입자 유형 · 나이',
      ok: ageOk,
      detail: ageDetail,
      source: '국민건강보험법 시행령 제25조 · 공단 일반건강검진 실시안내'
    });
    checks.push({
      key: 'cycle',
      label: '검진 주기',
      ok: ins.annual ? true : parityMatch,
      detail: ins.cycle + (ins.annual ? ' — 출생연도와 무관하게 올해 대상'
        : (parityMatch ? ' — 올해가 해당 차례' : ' — 2년 주기라 올해는 차례가 아닙니다')),
      source: '공단 일반건강검진 실시안내'
    });

    var headline, detail;
    if (status === 'eligible') {
      headline = '일반건강검진 대상';
      if (ins.annual) {
        detail = year + '년 ' + age + '세(' + birth + '년생) · ' + ins.label + '. 비사무직 직장가입자는 출생연도와 관계없이 매년 대상이라 ' +
          year + '년에도 받을 수 있습니다. 검진 기간은 ' + year + '년 1월 1일 ~ 12월 31일입니다.';
      } else if (typeKey === 'medical' && age >= BASIS.general.medicalTransitionAge) {
        detail = year + '년은 ' + rules.parityText + ' 차례입니다. ' + birth + '년생(' + age + '세)은 의료급여 생애전환기검진 대상입니다. ' +
          '검진 기간은 ' + year + '년 1월 1일 ~ 12월 31일입니다.';
      } else {
        detail = year + '년은 ' + rules.parityText + ' 차례입니다. ' + birth + '년생(' + age + '세) · ' + ins.label + ' 조건으로 ' +
          year + '년 일반건강검진 대상입니다. 검진 기간은 ' + year + '년 1월 1일 ~ 12월 31일입니다.';
      }
    } else if (status === 'offyear') {
      headline = '올해는 2년 주기 차례 아님';
      detail = year + '년은 ' + rules.parityText + ' 차례입니다. ' + birth + '년생(' + (parity ? '홀수' : '짝수') + ')은 올해 대상이 아니고, ' +
        '다음 2년 주기 차례는 ' + nextYear + '년입니다.';
    } else if (status === 'young') {
      headline = '대상 아님(나이 미달)';
      detail = birth + '년생(' + age + '세)은 ' + ins.label + ' 일반검진 대상 나이(20세 이상)가 아닙니다. ' +
        nextYear + '년(' + BASIS.general.minAge + '세)부터 대상이 됩니다.';
    } else if (status === 'check') {
      headline = '공단 확인 필요';
      detail = birth + '년생(' + age + '세) 의료급여수급권자는 일반건강검진(20~64세)과 생애전환기검진(66세 이상) 사이에 있어, 65세 검진 대상 여부를 공단(1577-1000)에 확인하세요.';
    } else {
      headline = '대상 아님';
      detail = '입력한 조건으로는 올해 대상이 아닙니다.';
    }

    var noteParts = [];
    if (status === 'eligible' || status === 'offyear') {
      noteParts.push('검진 기간은 ' + year + '년 1월 1일 ~ 12월 31일까지이며 연장은 없습니다. 위암·대장암 1단계 유소견의 2단계 검사는 다음 해 1월 31일까지입니다.');
    }
    if (status === 'offyear') {
      noteParts.push('비사무직 직장가입자, 그리고 50세 이상 대장암(매년)·간암 고위험군(6개월마다) 검진은 출생연도와 무관합니다.');
    }
    if (input.missedLastYear) {
      noteParts.push('전년도(' + (year - 1) + '년) 대상이었는데 받지 못했다면 공단에 「전년도 미수검자 추가신청」을 해 ' + year + '년에 받을 수 있습니다(비용 부담은 달라질 수 있음 · 공단 1577-1000).');
    }

    return {
      valid: true,
      year: year,
      birthYear: birth,
      age: age,
      sex: sex,
      insured: typeKey,
      label: ins.label,
      annual: ins.annual,
      parity: parity,
      parityMatch: parityMatch,
      eligible: eligible,
      status: status,
      nextYear: nextYear,
      checks: checks,
      items: ageItems({ year: year, birthYear: birth, sex: sex }),
      headline: headline,
      detail: detail,
      note: noteParts.join(' ')
    };
  }

  /* ------------------------------------------------------- 국가암검진 */

  var CANCER_INFO = {
    stomach: { name: '위암', method: '위내시경(어려우면 위장조영검사)', cycle: '2년마다', cost: '본인부담 10%' },
    colon: { name: '대장암', method: '분변잠혈검사(양성 시 대장내시경)', cycle: '1년마다', cost: '전액 무료' },
    liver: { name: '간암', method: '간초음파 + 혈청알파태아단백', cycle: '6개월마다(상·하반기 1회)', cost: '본인부담 10%' },
    breast: { name: '유방암', method: '유방촬영술', cycle: '2년마다', cost: '본인부담 10%' },
    cervical: { name: '자궁경부암', method: '자궁경부세포검사', cycle: '2년마다', cost: '전액 무료' },
    lung: { name: '폐암', method: '저선량 흉부 CT', cycle: '2년마다', cost: '본인부담 10%' }
  };

  var STATE_LABEL = {
    eligible: '대상',
    wait: '차례 아님',
    age: '나이 전·지남',
    not: '해당 없음',
    skip: '유예 가능'
  };

  function cancerScreening(input) {
    input = input || {};
    var rules = yearRules(input.year);
    var year = rules ? rules.year : Number(input.year);
    var birth = num(input.birthYear);
    var age = ageOf(year, birth);
    var sex = input.sex === 'female' ? 'female' : 'male';

    if (!rules || isNaN(age)) {
      return {
        valid: false, year: year, age: NaN, sex: sex, rows: [], count: 0, names: [],
        summary: '출생연도를 4자리(예: 1987)로 넣거나 기준 연도(2026·2027)를 선택해 주세요.',
        note: ''
      };
    }

    var parityMatch = parityOf(birth) === rules.parity;
    var packs = num(input.packsPerDay);
    var smokeYears = num(input.smokeYears);
    var packYears = round1((isFinite(packs) ? packs : 0) * (isFinite(smokeYears) ? smokeYears : 0));
    var smoke = input.smokeStatus === 'current' || input.smokeStatus === 'quit' ? input.smokeStatus : 'never';
    var quitYears = num(input.quitYears);
    if (!isFinite(quitYears)) quitYears = 0;
    var liverHigh = input.liverHigh === true;
    var colonExempt = input.colonExempt === true;
    var C = BASIS.cancer;

    function row(key, state, reason) {
      var info = CANCER_INFO[key];
      return {
        key: key, name: info.name, method: info.method, cycle: info.cycle, cost: info.cost,
        state: state, stateLabel: STATE_LABEL[state], eligible: state === 'eligible', reason: reason
      };
    }

    var rows = [];
    var nextSt = birth + C.stomach.minAge;
    if (age < C.stomach.minAge) {
      rows.push(row('stomach', 'age', '만 40세부터 — ' + nextSt + '년(' + C.stomach.minAge + '세)부터 대상입니다.'));
    } else if (!parityMatch) {
      rows.push(row('stomach', 'wait', '40세 이상이지만 ' + year + '년은 ' + rules.parityText + ' 차례입니다. 다음 차례는 ' + (year + 1) + '년입니다.'));
    } else {
      rows.push(row('stomach', 'eligible', '40세 이상 남녀, 2년마다 — ' + year + '년 ' + rules.parityWord + '년도 출생자 차례입니다.'));
    }

    var nextCo = birth + C.colon.minAge;
    if (age < C.colon.minAge) {
      rows.push(row('colon', 'age', '만 50세부터 — ' + nextCo + '년부터 매년 대상입니다.'));
    } else if (colonExempt) {
      rows.push(row('colon', 'skip', '최근 5년 내 대장내시경을 받았다면 유예됩니다(본인 희망 시 대상자 추가 등록 가능).'));
    } else {
      rows.push(row('colon', 'eligible', '50세 이상은 출생연도와 관계없이 매년 분변잠혈검사 대상입니다.'));
    }

    var nextLi = birth + C.liver.minAge;
    if (age < C.liver.minAge) {
      rows.push(row('liver', 'age', '만 40세부터 — 간암 고위험군이면 ' + nextLi + '년부터 6개월마다 대상입니다.'));
    } else if (!liverHigh) {
      rows.push(row('liver', 'not', '간경변증·B형 간염항원 양성·C형 간염항체 양성 등 간암 고위험군만 대상입니다. 해당되면 체크해 주세요.'));
    } else {
      rows.push(row('liver', 'eligible', '40세 이상 간암 고위험군 — 상반기 1회·하반기 1회, 6개월마다 간초음파와 혈청알파태아단백을 받습니다.'));
    }

    if (sex !== 'female') {
      rows.push(row('breast', 'not', '유방암 검진은 여성만 대상입니다.'));
    } else if (age < C.breast.minAge) {
      rows.push(row('breast', 'age', '여성 만 40세부터 — ' + (birth + C.breast.minAge) + '년부터 대상입니다.'));
    } else if (!parityMatch) {
      rows.push(row('breast', 'wait', '40세 이상이지만 ' + year + '년은 ' + rules.parityText + ' 차례입니다. 다음 차례는 ' + (year + 1) + '년입니다.'));
    } else {
      rows.push(row('breast', 'eligible', '40세 이상 여성, 2년마다 — ' + year + '년 ' + rules.parityWord + '년도 출생자 차례입니다.'));
    }

    if (sex !== 'female') {
      rows.push(row('cervical', 'not', '자궁경부암 검진은 여성만 대상입니다.'));
    } else if (age < C.cervical.minAge) {
      rows.push(row('cervical', 'age', '여성 만 20세부터 — ' + (birth + C.cervical.minAge) + '년부터 대상입니다.'));
    } else if (!parityMatch) {
      rows.push(row('cervical', 'wait', '20세 이상이지만 ' + year + '년은 ' + rules.parityText + ' 차례입니다. 다음 차례는 ' + (year + 1) + '년입니다.'));
    } else {
      rows.push(row('cervical', 'eligible', '20세 이상 여성, 2년마다 — ' + year + '년 ' + rules.parityWord + '년도 출생자 차례입니다.'));
    }

    var L = C.lung;
    if (age < L.minAge) {
      rows.push(row('lung', 'age', '만 54세부터 — ' + (birth + L.minAge) + '년부터 고위험군 기준을 채우면 대상입니다.'));
    } else if (age > L.maxAge) {
      rows.push(row('lung', 'age', '폐암 검진은 만 74세까지입니다.'));
    } else if (packYears < L.minPackYears) {
      rows.push(row('lung', 'not', '30갑년 이상 흡연력이 있어야 합니다(현재 ' + packYears + '갑년).'));
    } else if (smoke === 'never') {
      rows.push(row('lung', 'not', '현재 흡연자이거나, 국가폐암검진을 받은 뒤 금연 15년 이내(74세까지)인 사람만 대상입니다.'));
    } else if (smoke === 'quit' && quitYears > L.quitYears) {
      rows.push(row('lung', 'not', '금연한 지 ' + quitYears + '년 — 폐암 검진 후 금연 15년 이내까지만 대상입니다.'));
    } else if (!parityMatch) {
      rows.push(row('lung', 'wait', '54~74세 고위험군이지만 ' + year + '년은 ' + rules.parityText + ' 차례입니다. 다음 차례는 ' + (year + 1) + '년입니다.'));
    } else {
      rows.push(row('lung', 'eligible', '54~74세 고위험군(30갑년 이상, ' + (smoke === 'quit' ? '금연 ' + quitYears + '년' : '현재 흡연자') + ') — 2년마다 저선량 흉부 CT. 직전 2년 내 문진표로 흡연력이 확인돼야 합니다.'));
    }

    var eligibleRows = rows.filter(function (r) { return r.eligible; });
    var names = eligibleRows.map(function (r) { return r.name; });
    var summary;
    if (names.length > 0) {
      summary = year + '년 ' + rules.parityText + ' 차례 기준, ' + age + '세 ' + (sex === 'female' ? '여성' : '남성') + '이 이번 해 받을 수 있는 국가암검진은 ' +
        names.join('·') + ' ' + names.length + '개입니다.';
    } else {
      summary = year + '년 ' + age + '세 ' + (sex === 'female' ? '여성' : '남성') + '은 이번 해 국가암검진 대상에 해당하는 암종이 없습니다. ' +
        '나이·성별·흡연력·고위험군 기준을 바꾸면 달라집니다.';
    }

    return {
      valid: true,
      year: year,
      birthYear: birth,
      age: age,
      sex: sex,
      parityMatch: parityMatch,
      packYears: packYears,
      smokeStatus: smoke,
      rows: rows,
      count: names.length,
      names: names,
      summary: summary,
      note: '암검진 비용: 위암·간암·유방암·폐암은 검진비의 10%(건강보험료 상위 50%), 대장암·자궁경부암은 전액 무료입니다. ' +
        '전년도 11월 보험료 하위 50%(2026년 기준 직장 127,500원·지역 60,000원 이하)와 의료급여수급권자는 본인부담이 없습니다. ' +
        '암종으로 산정특례 중인 사람은 그 암종 검진이 유예됩니다.'
    };
  }

  return {
    BASIS: BASIS,
    INSURED: INSURED,
    ITEMS: ITEMS,
    COMMON_ITEMS: COMMON_ITEMS,
    CANCER_INFO: CANCER_INFO,
    STATE_LABEL: STATE_LABEL,
    num: num,
    round1: round1,
    yearRules: yearRules,
    ageOf: ageOf,
    parityOf: parityOf,
    ageItems: ageItems,
    itemsTable: itemsTable,
    generalCheckup: generalCheckup,
    cancerScreening: cancerScreening
  };
}));
