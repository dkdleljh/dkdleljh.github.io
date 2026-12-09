/*!
 * 청약 가점 · 특별공급 자가진단기 — 계산 엔진
 * 순수 함수만 담는다. DOM에 의존하지 않으므로 그대로 테스트할 수 있다.
 *
 * 기준 (2026년 12월 확인)
 *  - 「주택공급에 관한 규칙」(국토교통부령 제1635호, 2026. 11. 24. 시행) 제2조제8호·별표 1
 *    · 무주택기간 32점 + 부양가족 수 35점 + 청약통장 가입기간 17점 = 84점
 *    · 배우자 통장 가입기간의 50%를 점수로 바꿔 최대 3점 합산, 본인+배우자 합계 17점 상한
 *      (2024. 3. 25. 시행, 민영주택 일반공급 가점제에만 적용)
 *    · 미성년(만 19세 미만) 가입기간은 최대 5년만 인정 (2024. 7. 1.부터 반영)
 *  - 특별공급(민영주택 기준)
 *    · 신혼부부: 제41조 — 혼인 7년 이내, 85㎡ 이하 15% 범위, 소득 140%(맞벌이 160%)
 *    · 생애최초: 제43조 — 1순위, 세대 전원 소유 이력 없음, 소득세 5년 이상, 소득 160%
 *    · 신생아: 제35조의3 — 2세 미만 자녀, 1순위, 소득 160% (2026. 6. 15. 민영 신설)
 *    · 다자녀: 제40조 — 미성년 자녀 2명 이상, 민영 소득기준 없음, 배점 100점
 *    · 노부모부양: 제46조 — 65세 이상 직계존속 3년 이상 등재 + 동거, 무주택 세대주, 가점제
 *    · 소득 초과 시 세대원 부동산 가액 3억 3,100만원 이하면 추첨 몫 신청 가능
 *  - 소득기준: 2025년도 도시근로자 가구원수별 월평균소득 (2026년 공고 적용)
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var NOTICE_DEFAULT = '2026-12-09';

  // 2025년도 도시근로자 가구원수별 월평균소득(2026년 공고 적용). 3인 이하는 '가구당' 금액.
  var INCOME = {
    base3: 7533763,
    bySize: { 4: 8802202, 5: 9326985, 6: 9906263, 7: 10485541, 8: 11064819 },
    extraPerson: 579278
  };

  var SPECIAL = {
    propertyCap: 331000000,   // 소득 초과 시 추첨 몫 부동산 가액 상한 (건강보험 29등급 평균)
    propertyCapText: '3억 3,100만원'
  };

  var LIMITS = {
    homelessMax: 32,
    dependentMax: 35,
    accountMax: 17,
    spouseMax: 3,
    totalMax: 84,
    multiChildMax: 100,
    minorAccountCapMonths: 60
  };

  /* -------------------------------------------------------------- 유틸리티 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function toDate(v) {
    if (!v) return null;
    if (v instanceof Date) {
      return isNaN(v.getTime()) ? null : new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()));
    }
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(v).trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var date = new Date(Date.UTC(y, mo - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
    return date;
  }

  function fmtDate(date) {
    if (!date) return '';
    return date.getUTCFullYear() + '-' + pad2(date.getUTCMonth() + 1) + '-' + pad2(date.getUTCDate());
  }

  function addYears(date, years) {
    if (!date) return null;
    return new Date(Date.UTC(date.getUTCFullYear() + years, date.getUTCMonth(), date.getUTCDate()));
  }

  function minDate(a, b) {
    if (!a) return b;
    if (!b) return a;
    return a < b ? a : b;
  }

  function maxDate(a, b) {
    if (!a) return b;
    if (!b) return a;
    return a > b ? a : b;
  }

  /** 두 날짜 사이를 년/월/일로 센다. end < start 이면 null. */
  function periodBetween(start, end) {
    if (!start || !end || end < start) return null;
    var y = end.getUTCFullYear() - start.getUTCFullYear();
    var m = end.getUTCMonth() - start.getUTCMonth();
    var d = end.getUTCDate() - start.getUTCDate();
    if (d < 0) {
      m -= 1;
      d += new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0)).getUTCDate();
    }
    if (m < 0) { y -= 1; m += 12; }
    return {
      years: y,
      months: m,
      days: d,
      totalMonths: y * 12 + m,
      totalDays: Math.round((end.getTime() - start.getTime()) / 86400000)
    };
  }

  function ageAt(birth, on) {
    var p = periodBetween(birth, on);
    return p ? p.years : 0;
  }

  function periodText(p) {
    if (!p) return '0개월';
    if (p.years <= 0) return p.months + '개월';
    return p.years + '년 ' + p.months + '개월';
  }

  /* --------------------------------------------------- 1. 무주택기간 (32점) */

  /**
   * @param {Object} input
   *   birthDate  'YYYY-MM-DD' 생년월일
   *   married    boolean 혼인 중 여부
   *   marriageDate 'YYYY-MM-DD' 혼인신고일 (30세 이전 혼인이면 기산일)
   *   owns       'none' | 'disposed' | 'now'
   *   disposedDate 'YYYY-MM-DD' 마지막 주택 처분일
   *   noticeDate 'YYYY-MM-DD' 입주자모집공고일
   */
  function homelessScore(input) {
    input = input || {};
    var notice = toDate(input.noticeDate) || toDate(NOTICE_DEFAULT);
    var birth = toDate(input.birthDate);
    var owns = input.owns || 'none';

    if (!birth) {
      return { score: 0, valid: false, reason: '생년월일을 입력하면 무주택기간을 계산합니다.', basisDate: null, years: 0, period: null };
    }
    if (owns === 'now') {
      return { score: 0, valid: true, reason: '세대에 주택(분양권 포함)이 있으면 무주택기간은 0점입니다.', basisDate: null, years: 0, period: null };
    }

    var age = ageAt(birth, notice);
    var married = !!input.married;
    var marriage = married ? toDate(input.marriageDate) : null;

    if (married && !marriage) {
      return { score: 0, valid: false, reason: '혼인 중이면 혼인신고일을 입력해야 무주택기간을 셀 수 있습니다.', basisDate: null, years: 0, period: null };
    }

    // 만 30세 미만 미혼은 무주택기간을 세지 않는다(0점).
    if (!married && age < 30) {
      return {
        score: 0, valid: true,
        reason: '만 30세 미만 미혼은 무주택기간 점수가 0점입니다. 만 30세가 되는 날부터 셉니다.',
        basisDate: addYears(birth, 30), years: 0, period: null
      };
    }

    var basis = addYears(birth, 30);
    var basisWhy = '만 30세가 되는 날';
    if (marriage && marriage < basis) {
      basis = marriage;
      basisWhy = '만 30세 이전 혼인신고일';
    }

    var disposed = toDate(input.disposedDate);
    if (owns === 'disposed') {
      if (!disposed) {
        return { score: 0, valid: false, reason: '주택을 처분한 날짜를 입력해야 무주택기간을 셀 수 있습니다.', basisDate: basis, years: 0, period: null };
      }
      if (disposed > basis) {
        basis = disposed;
        basisWhy = '주택을 처분해 무주택자가 된 날';
      }
    }

    var period = periodBetween(basis, notice);
    if (!period) {
      return {
        score: 0, valid: true,
        reason: '입주자모집공고일이 무주택기간 기산일보다 앞서 점수를 낼 수 없습니다.',
        basisDate: basis, basisWhy: basisWhy, years: 0, period: null
      };
    }

    var score = Math.min(LIMITS.homelessMax, 2 * (period.years + 1));
    return {
      score: score, valid: true,
      reason: basisWhy + '부터 ' + periodText(period) + ' 무주택',
      basisDate: basis, basisWhy: basisWhy,
      years: period.years, period: period
    };
  }

  /* --------------------------------------------------- 2. 부양가족 수 (35점) */

  /**
   * @param {Object} input spouse(boolean), parents(0~), children(0~)
   */
  function dependentScore(input) {
    input = input || {};
    var spouse = input.spouse ? 1 : 0;
    var parents = Math.max(0, Math.round(num(input.parents)));
    var children = Math.max(0, Math.round(num(input.children)));
    var count = spouse + parents + children;
    var capped = Math.min(6, count);
    return {
      score: Math.min(LIMITS.dependentMax, 5 + 5 * capped),
      count: count,
      capped: capped,
      spouse: spouse,
      parents: parents,
      children: children
    };
  }

  /* ------------------------------------------- 3. 청약통장 가입기간 (17점) */

  /**
   * 본인 통장 가입기간 점수. 만 19세 미만 가입기간은 최대 5년만 인정한다.
   */
  function accountScore(input) {
    input = input || {};
    var notice = toDate(input.noticeDate) || toDate(NOTICE_DEFAULT);
    var join = toDate(input.joinDate);
    var birth = toDate(input.birthDate);

    if (!join) {
      return { score: 0, valid: false, reason: '청약통장 가입일을 입력하세요.', months: 0, period: null };
    }
    var period = periodBetween(join, notice);
    if (!period) {
      return { score: 0, valid: false, reason: '가입일이 입주자모집공고일보다 늦습니다.', months: 0, period: null };
    }

    var months = period.totalMonths;
    var minorCapped = false;
    var excludedMonths = 0;

    if (birth) {
      var adult = addYears(birth, 19);
      if (join < adult) {
        var minor = periodBetween(join, minDate(adult, notice));
        var minorMonths = minor ? minor.totalMonths : 0;
        if (minorMonths > LIMITS.minorAccountCapMonths) {
          excludedMonths = minorMonths - LIMITS.minorAccountCapMonths;
          months -= excludedMonths;
          minorCapped = true;
        }
      }
    }

    if (months < 0) months = 0;
    var score = months < 6 ? 1 : Math.min(LIMITS.accountMax, 2 + Math.floor(months / 12));

    return {
      score: score,
      valid: true,
      months: months,
      rawMonths: period.totalMonths,
      excludedMonths: excludedMonths,
      minorCapped: minorCapped,
      period: period,
      reason: periodText(period) + ' 가입' + (minorCapped ? ' (미성년 가입 ' + excludedMonths + '개월 제외)' : '')
    };
  }

  /** 배우자 통장 가입기간 점수 (최대 3점). 없거나 미가입이면 0점. */
  function spouseAccountScore(input) {
    input = input || {};
    var notice = toDate(input.noticeDate) || toDate(NOTICE_DEFAULT);
    if (!input.hasAccount) {
      return { score: 0, valid: true, reason: '배우자 통장 없음 또는 미가입 — 0점', years: 0 };
    }
    var join = toDate(input.joinDate);
    if (!join) {
      return { score: 0, valid: false, reason: '배우자 통장 가입일을 입력하세요.', years: 0 };
    }
    var period = periodBetween(join, notice);
    if (!period) {
      return { score: 0, valid: false, reason: '배우자 가입일이 공고일보다 늦습니다.', years: 0 };
    }
    var score = period.years < 1 ? 1 : (period.years < 2 ? 2 : 3);
    return {
      score: score,
      valid: true,
      years: period.years,
      period: period,
      reason: periodText(period) + ' 가입 → 50% 적용 ' + score + '점'
    };
  }

  /* ------------------------------------------------------- 4. 가점 합계 */

  function totalScore(input) {
    input = input || {};
    var homeless = homelessScore(input);
    var dependent = dependentScore(input);
    var account = accountScore(input);
    var spouse = spouseAccountScore({
      noticeDate: input.noticeDate,
      hasAccount: input.spouseHasAccount !== undefined ? input.spouseHasAccount : input.hasSpouseAccount,
      joinDate: input.spouseJoinDate
    });

    var accountRaw = account.score + spouse.score;
    var accountTotal = Math.min(LIMITS.accountMax, accountRaw);
    var total = homeless.score + dependent.score + accountTotal;

    return {
      homeless: homeless,
      dependent: dependent,
      account: account,
      spouseAccount: spouse,
      accountTotal: accountTotal,
      accountCapped: accountRaw > LIMITS.accountMax,
      total: Math.min(LIMITS.totalMax, total),
      max: LIMITS.totalMax
    };
  }

  /* --------------------------------------------------- 5. 특별공급 소득 */

  function incomeBase(householdSize) {
    var size = Math.round(num(householdSize));
    if (!size || size < 1) size = 1;
    if (size <= 3) return INCOME.base3;
    if (size <= 8) return INCOME.bySize[size];
    return INCOME.bySize[8] + INCOME.extraPerson * (size - 8);
  }

  function incomeLimit(householdSize, percent) {
    return Math.round(incomeBase(householdSize) * percent);
  }

  function withinYears(start, years, on) {
    if (!start || !on) return false;
    return addYears(start, years) >= on;
  }

  function money(v) { return Math.round(v).toLocaleString('ko-KR'); }

  /* ------------------------------------------------- 6. 특별공급 자가진단 */

  /**
   * 민영주택 기준 특별공급 5종 자가진단.
   * status: 'ok' 신청 가능 / 'maybe' 조건부·추첨 몫 / 'no' 요건 미달
   */
  function specialSupply(input) {
    input = input || {};
    var notice = toDate(input.noticeDate) || toDate(NOTICE_DEFAULT);
    var income = num(input.income);
    var size = Math.round(num(input.householdSize)) || 1;
    var dual = !!input.dualIncome;
    var property = num(input.propertyValue);
    var married = !!input.married;
    var marriage = married ? toDate(input.marriageDate) : null;
    var children = Math.max(0, Math.round(num(input.children)));
    var infants = Math.max(0, Math.round(num(input.infants)));
    var homeless = !!input.homeless;
    var neverOwned = !!input.neverOwned;
    var firstRank = !!input.firstRank;
    var account6 = !!input.account6;
    var tax5 = !!input.tax5;
    var parents65 = !!input.parents65;
    var householder = !!input.householder;
    var incomeKnown = income > 0;
    var base = incomeBase(size);
    var propertyOk = property <= SPECIAL.propertyCap;

    var results = [];

    function push(r) { results.push(r); }

    /* --- 신혼부부 --- */
    (function () {
      var checks = [];
      var limitPct = dual ? 160 : 140;
      var step1Pct = dual ? 120 : 100;
      var limit = Math.round(base * limitPct / 100);
      var step1 = Math.round(base * step1Pct / 100);
      var within7 = married && marriage ? withinYears(marriage, 7, notice) : false;
      var mPeriod = marriage ? periodBetween(marriage, notice) : null;

      checks.push({
        ok: married && !!marriage,
        label: '혼인 중',
        detail: married ? (marriage ? '혼인신고일 ' + fmtDate(marriage) : '혼인신고일을 입력하세요') : '혼인 중이어야 신청할 수 있습니다'
      });
      checks.push({
        ok: within7,
        label: '혼인기간 7년 이내',
        detail: mPeriod ? periodText(mPeriod) : '혼인신고일 기준'
      });
      checks.push({ ok: homeless, label: '무주택세대구성원', detail: homeless ? '세대 전원 무주택' : '세대 전원이 주택·분양권을 갖고 있지 않아야 합니다' });
      checks.push({ ok: account6, label: '청약통장 6개월 이상 + 예치금', detail: account6 ? '요건 충족' : '지역별 예치금과 6개월 가입이 필요합니다' });
      checks.push({
        ok: incomeKnown && income <= limit,
        label: '소득 ' + limitPct + '% 이하' + (dual ? ' (맞벌이)' : ''),
        detail: incomeKnown ? '기준 ' + money(limit) + '원 · 입력 ' + money(income) + '원' : '세대 월평균 소득을 입력하세요'
      });

      var hardOk = married && !!marriage && within7 && homeless && account6;
      var status = 'no';
      var headline = '요건을 다시 확인하세요';

      if (hardOk) {
        if (incomeKnown && income <= step1) {
          status = 'ok';
          headline = '신청 가능 · 1단계 우선공급';
        } else if (incomeKnown && income <= limit) {
          status = 'ok';
          headline = '신청 가능 · 2단계';
        } else if (incomeKnown && income > limit && propertyOk) {
          status = 'maybe';
          headline = '3단계 추첨으로 신청 가능';
        } else if (incomeKnown) {
          status = 'no';
          headline = '소득·부동산 기준을 넘습니다';
        } else {
          status = 'maybe';
          headline = '소득을 입력하면 단계가 정해집니다';
        }
      }

      push({
        id: 'newlywed', name: '신혼부부', status: status, headline: headline, checks: checks,
        note: '1순위는 혼인 중 자녀를 출산(임신·입양 포함)한 경우입니다. 자녀가 없으면 2순위로 신청합니다. 소득이 기준을 넘어도 세대 부동산 가액이 ' + SPECIAL.propertyCapText + ' 이하면 3단계 추첨에 넣을 수 있습니다.'
      });
    })();

    /* --- 생애최초 --- */
    (function () {
      var checks = [];
      var limit = Math.round(base * 160 / 100);
      var step1 = Math.round(base * 130 / 100);
      var hasFamily = married || children > 0;
      var onePerson = !hasFamily;

      checks.push({ ok: homeless && neverOwned, label: '세대 전원 무주택 + 주택 소유 이력 없음', detail: neverOwned ? (homeless ? '요건 충족' : '현재 세대에 주택이 있습니다') : '세대에 속한 모든 사람이 과거 주택을 소유한 적이 없어야 합니다' });
      checks.push({ ok: firstRank, label: '일반공급 1순위', detail: firstRank ? '요건 충족' : '1순위 가입기간·예치금이 필요합니다' });
      checks.push({ ok: hasFamily, label: '혼인 중이거나 자녀 있음', detail: hasFamily ? '요건 충족' : '1인 가구는 3단계 추첨 + 전용 60㎡ 이하만 가능' });
      checks.push({ ok: tax5, label: '소득세 5년 이상 납부', detail: tax5 ? '요건 충족' : '근로·사업소득으로 5년 이상 소득세를 내야 합니다' });
      checks.push({
        ok: incomeKnown && income <= limit,
        label: '소득 160% 이하',
        detail: incomeKnown ? '기준 ' + money(limit) + '원 · 입력 ' + money(income) + '원' : '세대 월평균 소득을 입력하세요'
      });

      var hardOk = homeless && neverOwned && firstRank && tax5;
      var status = 'no';
      var headline = '요건을 다시 확인하세요';

      if (hardOk) {
        if (onePerson) {
          status = 'maybe';
          headline = incomeKnown && (income <= limit || propertyOk) ? '1인 가구 · 3단계 추첨만 가능' : '1인 가구 · 소득 또는 부동산 기준 필요';
        } else if (incomeKnown && income <= step1) {
          status = 'ok';
          headline = '신청 가능 · 1단계 추첨';
        } else if (incomeKnown && income <= limit) {
          status = 'ok';
          headline = '신청 가능 · 2단계 추첨';
        } else if (incomeKnown && income > limit && propertyOk) {
          status = 'maybe';
          headline = '3단계 추첨으로 신청 가능';
        } else if (incomeKnown) {
          status = 'no';
          headline = '소득·부동산 기준을 넘습니다';
        } else {
          status = 'maybe';
          headline = '소득을 입력하면 단계가 정해집니다';
        }
      }

      push({
        id: 'first', name: '생애최초', status: status, headline: headline, checks: checks,
        note: '평생 1회만 신청할 수 있습니다. 1인 가구는 소득 기준이나 부동산 가액 기준 중 하나만 넘으면 3단계 추첨으로 신청하되, 단독세대는 전용 60㎡ 이하 주택형만 고를 수 있습니다.'
      });
    })();

    /* --- 신생아 --- */
    (function () {
      var checks = [];
      var limit = Math.round(base * 160 / 100);
      var step1 = Math.round(base * 130 / 100);
      var hasInfant = infants > 0;

      checks.push({ ok: hasInfant, label: '2세 미만 자녀 있음', detail: hasInfant ? infants + '명 (태아·입양 포함)' : '공고일 현재 2세 미만 자녀(태아·입양 포함)가 있어야 합니다' });
      checks.push({ ok: firstRank, label: '일반공급 1순위', detail: firstRank ? '요건 충족' : '1순위 가입기간·예치금이 필요합니다' });
      checks.push({ ok: homeless, label: '무주택세대구성원', detail: homeless ? '세대 전원 무주택' : '세대 전원이 주택·분양권을 갖고 있지 않아야 합니다' });
      checks.push({
        ok: incomeKnown && income <= limit,
        label: '소득 160% 이하',
        detail: incomeKnown ? '기준 ' + money(limit) + '원 · 입력 ' + money(income) + '원' : '세대 월평균 소득을 입력하세요'
      });

      var hardOk = hasInfant && firstRank && homeless;
      var status = 'no';
      var headline = '요건을 다시 확인하세요';

      if (hardOk) {
        if (incomeKnown && income <= step1) {
          status = 'ok';
          headline = '신청 가능 · 1단계 추첨';
        } else if (incomeKnown && income <= limit) {
          status = 'ok';
          headline = '신청 가능 · 2단계 추첨';
        } else if (incomeKnown && income > limit && propertyOk) {
          status = 'maybe';
          headline = '3단계 추첨으로 신청 가능';
        } else if (incomeKnown) {
          status = 'no';
          headline = '소득·부동산 기준을 넘습니다';
        } else {
          status = 'maybe';
          headline = '소득을 입력하면 단계가 정해집니다';
        }
      }

      push({
        id: 'newborn', name: '신생아', status: status, headline: headline, checks: checks,
        note: '2026년 6월 15일부터 민영주택 85㎡ 이하에도 신설된 유형입니다. 혼인기간 요건이 없어 신혼부부 특별공급을 못 받는 출산 가구도 신청할 수 있고, 맞벌이 소득 완화(20%p)는 적용되지 않습니다.'
      });
    })();

    /* --- 다자녀 --- */
    (function () {
      var checks = [];
      var hasTwo = children >= 2;
      checks.push({ ok: hasTwo, label: '미성년 자녀 2명 이상', detail: hasTwo ? children + '명 (태아·입양 포함)' : '2024년 3월 25일부터 2명 이상으로 완화되었습니다' });
      checks.push({ ok: homeless, label: '무주택세대구성원', detail: homeless ? '세대 전원 무주택' : '세대 전원이 주택·분양권을 갖고 있지 않아야 합니다' });
      checks.push({ ok: account6, label: '청약통장 6개월 이상 + 예치금', detail: account6 ? '요건 충족' : '지역별 예치금과 6개월 가입이 필요합니다' });

      var status = hasTwo && homeless && account6 ? 'ok' : 'no';
      push({
        id: 'multi', name: '다자녀가구', status: status,
        headline: status === 'ok' ? '신청 가능 · 배점으로 순위 결정' : '요건을 다시 확인하세요',
        checks: checks,
        note: '민영주택 다자녀 특별공급은 소득 기준을 적용하지 않습니다(공공분양·국민주택 일부는 120% 기준). 자격을 갖춘 사람끼리 배점표 100점으로 순위를 정합니다 — 아래 ‘다자녀 배점’ 탭에서 점수를 계산하세요.'
      });
    })();

    /* --- 노부모부양 --- */
    (function () {
      var checks = [];
      checks.push({ ok: parents65, label: '65세 이상 직계존속 3년 이상 함께 거주', detail: parents65 ? '요건 충족' : '같은 등본에 3년 이상 올라 있고 실제로 같이 살아야 합니다' });
      checks.push({ ok: homeless && householder, label: '무주택 세대주', detail: !homeless ? '세대 전원 무주택이어야 합니다' : (householder ? '요건 충족' : '세대주만 신청할 수 있습니다') });
      checks.push({ ok: firstRank, label: '일반공급 1순위', detail: firstRank ? '요건 충족' : '1순위 가입기간·예치금이 필요합니다' });

      var status = parents65 && homeless && householder && firstRank ? 'ok' : 'no';
      push({
        id: 'parents', name: '노부모부양', status: status,
        headline: status === 'ok' ? '신청 가능 · 가점제' : '요건을 다시 확인하세요',
        checks: checks,
        note: '민영주택은 소득 기준이 없고 청약 가점(84점)으로 뽑습니다. 이 유형만 배우자 통장 가점 최대 3점이 합산되지 않습니다. 피부양 직계존속과 그 배우자 모두 무주택이어야 하고, 60세 이상 직계존속의 주택 보유를 무주택으로 보는 예외도 적용되지 않습니다.'
      });
    })();

    return {
      results: results,
      incomeBase: base,
      propertyCap: SPECIAL.propertyCap,
      count: {
        ok: results.filter(function (r) { return r.status === 'ok'; }).length,
        maybe: results.filter(function (r) { return r.status === 'maybe'; }).length,
        no: results.filter(function (r) { return r.status === 'no'; }).length
      }
    };
  }

  /* ------------------------------------------------- 7. 다자녀 배점 (100점) */

  /**
   * 「다자녀가구 및 노부모부양 주택 특별공급 운용지침」 별표 1 배점기준표.
   */
  function multiChildScore(input) {
    input = input || {};
    var children = Math.max(0, Math.round(num(input.children)));
    var infants = Math.max(0, Math.round(num(input.infants)));
    var family = input.family || 'none'; // 'three' | 'single' | 'none'
    var homelessYears = Math.max(0, num(input.homelessYears));
    var residentYears = Math.max(0, num(input.residentYears));
    var accountYears = Math.max(0, num(input.accountYears));

    function band(years, [a, b, c]) {
      if (years >= 10) return a;
      if (years >= 5) return b;
      if (years >= 1) return c;
      return 0;
    }

    var items = [
      {
        key: 'children', label: '미성년 자녀 수', max: 40,
        detail: children >= 4 ? '4명 이상' : children + '명',
        score: children >= 4 ? 40 : (children === 3 ? 35 : (children === 2 ? 25 : 0))
      },
      {
        key: 'infants', label: '영유아 자녀 수', max: 15,
        detail: infants >= 3 ? '3명 이상' : infants + '명',
        score: infants >= 3 ? 15 : (infants === 2 ? 10 : (infants === 1 ? 5 : 0))
      },
      {
        key: 'family', label: '세대구성', max: 5,
        detail: family === 'three' ? '3세대 이상' : (family === 'single' ? '한부모가족(5년 경과)' : '해당 없음'),
        score: (family === 'three' || family === 'single') ? 5 : 0
      },
      {
        key: 'homeless', label: '무주택기간', max: 20,
        detail: homelessYears >= 10 ? '10년 이상' : (homelessYears >= 5 ? '5년 이상 10년 미만' : (homelessYears >= 1 ? '1년 이상 5년 미만' : '1년 미만')),
        score: band(homelessYears, [20, 15, 10])
      },
      {
        key: 'resident', label: '해당 시·도 거주기간', max: 15,
        detail: residentYears >= 10 ? '10년 이상' : (residentYears >= 5 ? '5년 이상 10년 미만' : (residentYears >= 1 ? '1년 이상 5년 미만' : '1년 미만')),
        score: band(residentYears, [15, 10, 5])
      },
      {
        key: 'account', label: '청약통장 가입기간', max: 5,
        detail: accountYears >= 10 ? '10년 이상' : '10년 미만',
        score: accountYears >= 10 ? 5 : 0
      }
    ];

    var total = items.reduce(function (sum, item) { return sum + item.score; }, 0);
    var eligible = children >= 2;

    return {
      items: items,
      total: total,
      max: LIMITS.multiChildMax,
      eligible: eligible,
      grade: total >= 80 ? '최상위권' : (total >= 60 ? '상위권' : (total >= 40 ? '중위권' : '하위권')),
      note: eligible ? '' : '다자녀 특별공급은 미성년 자녀 2명 이상이어야 신청할 수 있습니다. 배점은 자격을 갖춘 사람 사이의 순위 기준입니다.'
    };
  }

  /* -------------------------------------------------------------- 내보내기 */

  var api = {
    NOTICE_DEFAULT: NOTICE_DEFAULT,
    INCOME: INCOME,
    SPECIAL: SPECIAL,
    LIMITS: LIMITS,
    toDate: toDate,
    fmtDate: fmtDate,
    periodBetween: periodBetween,
    periodText: periodText,
    homelessScore: homelessScore,
    dependentScore: dependentScore,
    accountScore: accountScore,
    spouseAccountScore: spouseAccountScore,
    totalScore: totalScore,
    incomeBase: incomeBase,
    incomeLimit: incomeLimit,
    specialSupply: specialSupply,
    multiChildScore: multiChildScore,
    _num: num
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.CheongyakCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
