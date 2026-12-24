/* =========================================================================
   2027 연차 · 황금연휴 휴가 설계기 — 계산 엔진 (순수 함수)
   근거 (2026년 12월 확인):
   - 우주항공청 「2027년 월력요항」 (2026. 6. 29. 공고, 우주항공청공고 제2026-0078호)
     · 관공서 공휴일 24일(일요일과 겹친 4일 포함), 대체공휴일 7일,
       주 5일제 기준 실질 휴일 119일, 3일 이상 연휴 10번
   - 「관공서의 공휴일에 관한 규정」 제2조·제3조 (대체공휴일)
     · 국경일(삼일절·제헌절·광복절·개천절·한글날), 부처님 오신 날·노동절·어린이날,
       기독탄신일은 토요일·일요일과 겹치면 다음 첫 비공휴일이 대체공휴일
     · 설·추석 연휴는 일요일과 겹칠 때만 대체, 1월 1일·현충일은 대체 대상 아님
     · 노동절(5.1)·제헌절(7.17)은 2026년 개정으로 관공서 공휴일에 새로 포함
   - 「근로기준법」 제60조(연차 유급휴가)
     · 1년 미만(또는 1년간 80% 미만 출근): 1개월 개근 시 1일 (최대 11일)
     · 1년 이상 80% 이상 출근: 15일
     · 3년 이상 계속 근로: 최초 1년을 초과하는 계속근로연수 매 2년마다 1일 가산
       (가산 포함 최대 25일) → 15 + floor((근속연수 - 1) / 2), 최대 25일
     · 1년 미만 연차는 입사일부터 1년이 되는 날까지 미사용 시 소멸(수당 없음)
     · 1년 이상 연차는 발생일부터 1년간 미사용 시 소멸(사용자가 촉진 절차를
       밟지 않았다면 미사용 연차수당 지급) — 「근로기준법」 제61조 사용 촉진
   - 회계연도(1/1) 기준 부여는 법령이 아닌 취업규칙·근로계약으로 정하는 방식.
     입사 첫 해는 재직일수 비례로 부여(15 × 재직일수 ÷ 365)하는 관행을 가정하고,
     이듬해 1월 1일에 그 해 연차를 전액 부여한다. 회사마다 절사·올림·반올림과
     입사 첫 해 처리 방식이 다를 수 있다.
   ========================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AnnualLeaveCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var BASIS = {
    year: 2027,
    rangeStart: '2026-12-01',
    rangeEnd: '2028-01-31',
    maxDays: 30,
    monthlyCap: 11,
    baseDays: 15,
    capDays: 25,
    // 2027년 관공서 공휴일 (우주항공청 2027년 월력요항)
    holidays: [
      { date: '2027-01-01', name: '1월 1일(신정)', kind: 'public' },
      { date: '2027-02-06', name: '설날 연휴', kind: 'public' },
      { date: '2027-02-07', name: '설날', kind: 'public' },
      { date: '2027-02-08', name: '설날 연휴', kind: 'public' },
      { date: '2027-02-09', name: '대체공휴일(설날)', kind: 'substitute' },
      { date: '2027-03-01', name: '삼일절', kind: 'public' },
      { date: '2027-05-01', name: '노동절', kind: 'public' },
      { date: '2027-05-03', name: '대체공휴일(노동절)', kind: 'substitute' },
      { date: '2027-05-05', name: '어린이날', kind: 'public' },
      { date: '2027-05-13', name: '부처님 오신 날', kind: 'public' },
      { date: '2027-06-06', name: '현충일', kind: 'public' },
      { date: '2027-07-17', name: '제헌절', kind: 'public' },
      { date: '2027-07-19', name: '대체공휴일(제헌절)', kind: 'substitute' },
      { date: '2027-08-15', name: '광복절', kind: 'public' },
      { date: '2027-08-16', name: '대체공휴일(광복절)', kind: 'substitute' },
      { date: '2027-09-14', name: '추석 연휴', kind: 'public' },
      { date: '2027-09-15', name: '추석', kind: 'public' },
      { date: '2027-09-16', name: '추석 연휴', kind: 'public' },
      { date: '2027-10-03', name: '개천절', kind: 'public' },
      { date: '2027-10-04', name: '대체공휴일(개천절)', kind: 'substitute' },
      { date: '2027-10-09', name: '한글날', kind: 'public' },
      { date: '2027-10-11', name: '대체공휴일(한글날)', kind: 'substitute' },
      { date: '2027-12-25', name: '기독탄신일', kind: 'public' },
      { date: '2027-12-27', name: '대체공휴일(기독탄신일)', kind: 'substitute' },
      // 연말·신년 연휴 계산을 위한 경계 공휴일(2027년 통계에는 넣지 않음)
      { date: '2026-12-25', name: '기독탄신일', kind: 'public', context: true },
      { date: '2028-01-01', name: '1월 1일(신정)', kind: 'public', context: true }
    ],
    // 지방공휴일: 해당 지자체 관공서만 쉬는 날 (2027년 통계·계산에서 제외)
    localHolidays: [
      { date: '2027-04-03', name: '4·3희생자 추념일', region: '제주특별자치도' },
      { date: '2027-05-11', name: '동학농민혁명 기념일', region: '전북특별자치도 정읍시' },
      { date: '2027-05-18', name: '5·18민주화운동 기념일', region: '광주광역시' }
    ],
    weekdays: ['일', '월', '화', '수', '목', '금', '토']
  };

  /* ------------------------------------------------------------- 도우미 */

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function iso(y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); }

  function parseISO(s) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || '').trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function toKey(dt) { return iso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()); }

  function addDays(dt, n) {
    return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + n);
  }

  function addMonths(dt, n) {
    var total = dt.getFullYear() * 12 + dt.getMonth() + n;
    var y = Math.floor(total / 12);
    var m = total - y * 12;
    var last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(dt.getDate(), last));
  }

  function addYears(dt, n) { return addMonths(dt, n * 12); }

  function diffDays(a, b) {
    var ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    var ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((ub - ua) / 86400000);
  }

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function int(v) { return Math.round(num(v)); }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function fmtNum(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  function dowName(dt) { return BASIS.weekdays[dt.getDay()]; }

  /** '2027-05-01' → '5월 1일(토)' */
  function mdLabel(key) {
    var dt = parseISO(key);
    if (!dt) return key || '';
    return (dt.getMonth() + 1) + '월 ' + dt.getDate() + '일(' + dowName(dt) + ')';
  }

  /** '2027-05-01' → '2027.5.1(토)' */
  function dotLabel(key) {
    var dt = parseISO(key);
    if (!dt) return key || '';
    return dt.getFullYear() + '.' + (dt.getMonth() + 1) + '.' + dt.getDate() + '(' + dowName(dt) + ')';
  }

  /* ------------------------------------------------- 날짜 배열·공휴일 지도 */

  var HOLIDAY_MAP = {};
  BASIS.holidays.forEach(function (h) { HOLIDAY_MAP[h.date] = h; });

  var LOCAL_MAP = {};
  BASIS.localHolidays.forEach(function (h) { LOCAL_MAP[h.date] = h; });

  var ALL_DAYS = (function () {
    var out = [];
    var start = parseISO(BASIS.rangeStart);
    var end = parseISO(BASIS.rangeEnd);
    var total = diffDays(start, end);
    for (var i = 0; i <= total; i++) {
      var dt = addDays(start, i);
      var key = toKey(dt);
      var dow = dt.getDay();
      var holiday = HOLIDAY_MAP[key] || null;
      var off = dow === 0 || dow === 6 || !!holiday;
      out.push({
        key: key, y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate(),
        dow: dow, holiday: holiday, local: LOCAL_MAP[key] || null,
        off: off, work: !off
      });
    }
    return out;
  })();

  var DAY_INDEX = {};
  ALL_DAYS.forEach(function (d, i) { DAY_INDEX[d.key] = i; });

  function dayAt(key) {
    var i = DAY_INDEX[key];
    return i === undefined ? null : ALL_DAYS[i];
  }

  /** 오늘 날짜(로컬)의 키. 테스트에서는 인자로 넣는다. */
  function todayKey() { return toKey(new Date()); }

  /* --------------------------------------------- 1. 황금연휴 최적 배치 */

  /** 기간 안의 근로일(연차 필요일) 수 */
  function countWorkInRange(startISO, endISO) {
    var s = parseISO(startISO), e = parseISO(endISO);
    if (!s || !e || e < s) return null;
    var total = diffDays(s, e) + 1;
    var leave = 0;
    for (var i = 0; i < total; i++) {
      var dt = addDays(s, i);
      var rec = dayAt(toKey(dt));
      if (rec) { if (rec.work) leave++; }
      else {
        var dow = dt.getDay();
        if (dow !== 0 && dow !== 6) leave++;
      }
    }
    return leave;
  }

  function windowFromIdx(startIdx, endIdx) {
    var s = ALL_DAYS[startIdx], e = ALL_DAYS[endIdx];
    var leave = 0;
    var leaveDates = [];
    for (var i = startIdx; i <= endIdx; i++) {
      if (ALL_DAYS[i].work) { leave++; leaveDates.push(ALL_DAYS[i].key); }
    }
    return {
      startIdx: startIdx, endIdx: endIdx,
      start: s.key, end: e.key,
      len: endIdx - startIdx + 1,
      leaveUsed: leave,
      leaveDates: leaveDates,
      startYear: s.y, endYear: e.y,
      label: mdLabel(s.key) + ' ~ ' + mdLabel(e.key)
    };
  }

  /** 겹치는 조각을 빼고 기간이 서로 다른 추천으로만 추린다(작은 쪽의 50% 이상 겹치면 버림). */
  function distinctWindows(windows, limit) {
    var picked = [];
    for (var i = 0; i < windows.length && picked.length < limit; i++) {
      var w = windows[i];
      var clash = false;
      for (var j = 0; j < picked.length; j++) {
        var p = picked[j];
        var overlap = Math.min(w.endIdx, p.endIdx) - Math.max(w.startIdx, p.startIdx) + 1;
        if (overlap > 0 && overlap >= Math.min(w.len, p.len) * 0.5) { clash = true; break; }
      }
      if (!clash) picked.push(w);
    }
    return picked;
  }

  /**
   * 예산 N일로 만들 수 있는 '최대' 연휴 조각(양끝이 더는 늘어나지 않는 조각)을 찾는다.
   * - startKey(기본 오늘) 이전에 시작하는 조각은 빼고 본다.
   * - N=0이면 연차 없이 이어지는 3일 이상 연휴가 나온다.
   */
  function maximalWindows(startKey, budget, maxSpan) {
    var N = Math.max(0, Math.floor(num(budget)));
    var fromIdx = DAY_INDEX[startKey];
    if (fromIdx === undefined) fromIdx = (startKey < BASIS.rangeStart ? 0 : ALL_DAYS.length);
    var span = maxSpan || 80;
    var L = ALL_DAYS.length;
    var out = [];
    for (var i = fromIdx; i < L; i++) {
      var work = 0;
      var lastValid = -1;
      var limit = Math.min(L - 1, i + span - 1);
      for (var j = i; j <= limit; j++) {
        if (ALL_DAYS[j].work) work++;
        if (work > N) break;
        lastValid = j;
      }
      if (lastValid < i) continue;
      var w = 0;
      for (var k = i; k <= lastValid; k++) if (ALL_DAYS[k].work) w++;
      // 왼쪽으로 더 늘릴 수 있으면(앞이 휴일이거나, 연차가 남아 앞 근로일을 넣을 수 있으면) 이 조각은 중복
      if (i > fromIdx && !(ALL_DAYS[i - 1].work && w === N)) continue;
      // 오른쪽으로 더 늘릴 수 있으면(범위 끝이 아니고 다음이 휴일이면) 중복
      if (lastValid < L - 1 && !ALL_DAYS[lastValid + 1].work && lastValid - i + 1 < span) continue;
      out.push(windowFromIdx(i, lastValid));
    }
    return out;
  }

  /**
   * 연차 1~maxLeave일 각각에 대해 가장 긴 연속 휴가를 계산한다.
   * 반환: [{ leave, len, leaveUsed, start, end, label, eff }] (leave 0 = 연차 없이)
   */
  function bestByLeave(startKey, maxLeave) {
    maxLeave = clamp(int(maxLeave) || 15, 0, BASIS.maxDays);
    var fromIdx = DAY_INDEX[startKey];
    if (fromIdx === undefined) fromIdx = (startKey < BASIS.rangeStart ? 0 : ALL_DAYS.length);
    var L = ALL_DAYS.length;
    var span = 80;
    var bestExact = {};
    for (var i = fromIdx; i < L; i++) {
      var work = 0;
      var limit = Math.min(L - 1, i + span - 1);
      for (var j = i; j <= limit; j++) {
        if (ALL_DAYS[j].work) work++;
        if (work > maxLeave) break;
        var len = j - i + 1;
        var cur = bestExact[work];
        if (!cur || len > cur.len || (len === cur.len && i < cur.startIdx)) {
          bestExact[work] = { len: len, startIdx: i, endIdx: j };
        }
      }
    }
    var rows = [];
    var bestSoFar = null;
    for (var n = 0; n <= maxLeave; n++) {
      var ex = bestExact[n];
      if (ex && (!bestSoFar || ex.len > bestSoFar.len)) {
        bestSoFar = { len: ex.len, startIdx: ex.startIdx, endIdx: ex.endIdx, leaveUsed: n };
      }
      if (bestSoFar) {
        var w = windowFromIdx(bestSoFar.startIdx, bestSoFar.endIdx);
        rows.push({
          leave: n, len: w.len, leaveUsed: w.leaveUsed, start: w.start, end: w.end,
          label: w.label, eff: w.leaveUsed > 0 ? Math.round(w.len / w.leaveUsed * 100) / 100 : null
        });
      } else {
        rows.push({ leave: n, len: 0, leaveUsed: 0, start: null, end: null, label: '', eff: null });
      }
    }
    return rows;
  }

  /**
   * 연차 N일 추천 조합: 최장 조각 TOP limit개 + 연차 1일 징검다리 목록 + 요약.
   * input: { days, today }
   */
  function planLeave(input) {
    input = input || {};
    var days = clamp(int(input.days), 0, BASIS.maxDays);
    var today = parseISO(input.today) ? input.today : todayKey();
    if (today < BASIS.rangeStart) today = BASIS.rangeStart;
    var windows = maximalWindows(today, days, 80);
    windows.sort(function (a, b) {
      if (b.len !== a.len) return b.len - a.len;
      if (a.leaveUsed !== b.leaveUsed) return a.leaveUsed - b.leaveUsed;
      return a.start < b.start ? -1 : 1;
    });
    var candidates = windows.filter(function (w) { return w.len >= 3; });
    var top = distinctWindows(candidates, 8);
    var best = candidates.length ? candidates[0] : null;

    var baseRows = bestByLeave(today, Math.max(days, 15));
    var baseMax = baseRows[0] ? baseRows[0].len : 0;

    var bridges = maximalWindows(today, 1, 80).filter(function (w) {
      return w.leaveUsed === 1 && w.len >= 3;
    }).sort(function (a, b) {
      if (b.len !== a.len) return b.len - a.len;
      return a.start < b.start ? -1 : 1;
    }).slice(0, 12);

    var byDays = bestByLeave(today, 15).map(function (r) {
      var gain = r.leaveUsed > 0 ? Math.round((r.len - baseMax) / r.leaveUsed * 100) / 100 : null;
      return {
        leave: r.leave, len: r.len, leaveUsed: r.leaveUsed, start: r.start, end: r.end,
        label: r.label, eff: r.eff, gainPerLeave: gain
      };
    });

    return {
      days: days, today: today, best: best, top: top,
      count: windows.filter(function (w) { return w.len >= 3; }).length,
      baseMax: baseMax,
      eff: best && best.leaveUsed > 0 ? Math.round(best.len / best.leaveUsed * 100) / 100 : null,
      gainPerLeave: best && best.leaveUsed > 0 ? Math.round((best.len - baseMax) / best.leaveUsed * 100) / 100 : null,
      bridges: bridges, byDays: byDays
    };
  }

  /** 임의 기간의 연차 필요일수·총 일수 (내 휴가 계획 저장용) */
  function rangeInfo(startISO, endISO) {
    var s = parseISO(startISO), e = parseISO(endISO);
    if (!s || !e) return { valid: false, reason: '날짜를 YYYY-MM-DD 형식으로 넣어 주세요.' };
    if (e < s) return { valid: false, reason: '종료일이 시작일보다 빠릅니다.' };
    var total = diffDays(s, e) + 1;
    if (total > 120) return { valid: false, reason: '기간이 너무 깁니다(120일 이하로 넣어 주세요).' };
    var leave = 0, weekend = 0, holiday = 0;
    for (var i = 0; i < total; i++) {
      var dt = addDays(s, i);
      var key = toKey(dt);
      var rec = dayAt(key);
      var hol = HOLIDAY_MAP[key];
      if (rec) {
        if (rec.work) leave++;
        else if (hol) holiday++;
        else weekend++;
      } else {
        var dow = dt.getDay();
        if (dow === 0 || dow === 6) weekend++;
        else leave++;
      }
    }
    return {
      valid: true, start: toKey(s), end: toKey(e), total: total,
      leave: leave, weekend: weekend, holiday: holiday,
      label: mdLabel(toKey(s)) + ' ~ ' + mdLabel(toKey(e))
    };
  }

  /* ------------------------------------------- 2. 연차 발생·소멸 (법령) */

  /** n년 근속 시 발생 연차 일수 (근로기준법 제60조) */
  function leaveDaysForYears(years) {
    var y = Math.floor(num(years));
    if (y < 1) return 0;
    if (y < 3) return BASIS.baseDays;
    return Math.min(BASIS.capDays, BASIS.baseDays + Math.floor((y - 1) / 2));
  }

  function completedMonths(hire, ref) {
    var count = 0;
    while (count < 1200 && addMonths(hire, count + 1) <= ref) count++;
    return count;
  }

  function completedYears(hire, ref) {
    var count = 0;
    while (count < 100 && addYears(hire, count + 1) <= ref) count++;
    return count;
  }

  /** 근속기간: { years, months, days, totalDays } */
  function serviceLength(hireISO, refISO) {
    var hire = parseISO(hireISO), ref = parseISO(refISO);
    if (!hire || !ref || ref < hire) return null;
    var totalDays = diffDays(hire, ref) + 1; // 입사일·기준일 모두 포함
    var years = completedYears(hire, ref);
    var anchor = addYears(hire, years);
    var months = completedMonths(anchor, ref);
    var anchor2 = addMonths(anchor, months);
    var days = diffDays(anchor2, ref);
    return { years: years, months: months, days: days, totalDays: totalDays };
  }

  /**
   * 입사일 기준 연차 (근로기준법 제60조).
   * - 1년 미만: 1개월 개근 시 1일 → 기준일까지 완료한 개월 수(최대 11일)
   *   다음 월차 발생일 = 입사일 + (완료 개월 + 1)개월, 소멸일 = 입사일 + 1년
   * - 1년 이상: 최근 기념일에 발생한 연차(15~25일), 다음 기념일이 다음 발생일이자
   *   현재 연차의 사용기한(다음 발생일 전날까지 사용, 다음 발생일에 소멸)
   */
  function hireBasis(hireISO, refISO) {
    var hire = parseISO(hireISO), ref = parseISO(refISO);
    if (!hire) return { valid: false, reason: '입사일을 YYYY-MM-DD 형식으로 넣어 주세요.' };
    if (!ref) return { valid: false, reason: '기준일을 YYYY-MM-DD 형식으로 넣어 주세요.' };
    if (ref < hire) return { valid: false, reason: '기준일이 입사일보다 빠릅니다.' };
    var months = completedMonths(hire, ref);
    var years = completedYears(hire, ref);

    if (years < 1) {
      var granted = Math.min(BASIS.monthlyCap, months);
      var nextDate = months < BASIS.monthlyCap ? addMonths(hire, months + 1) : null;
      var expiry = addYears(hire, 1);
      return {
        valid: true, mode: 'under1', years: 0, months: months,
        granted: granted,
        grantLabel: '월 1일 × ' + months + '개월',
        periodStart: months > 0 ? toKey(addMonths(hire, months)) : toKey(hire),
        periodEnd: toKey(addDays(expiry, -1)),
        nextDate: nextDate ? toKey(nextDate) : null,
        nextDays: nextDate ? months + 1 : null,
        expiry: toKey(expiry),
        expiryUseUntil: toKey(addDays(expiry, -1)),
        expiryLabel: toKey(expiry) + ' (전날까지 사용)',
        note: '1개월 개근 시 1일 · 최대 11일 · 입사일부터 1년이 되는 날 미사용분 소멸'
      };
    }

    var lastAnniv = addYears(hire, years);
    var nextAnniv = addYears(hire, years + 1);
    return {
      valid: true, mode: 'over1', years: years, months: months,
      granted: leaveDaysForYears(years),
      grantLabel: '근속 ' + years + '년 → ' + leaveDaysForYears(years) + '일',
      periodStart: toKey(lastAnniv),
      periodEnd: toKey(addDays(nextAnniv, -1)),
      nextDate: toKey(nextAnniv),
      nextDays: leaveDaysForYears(years + 1),
      expiry: toKey(nextAnniv),
      expiryUseUntil: toKey(addDays(nextAnniv, -1)),
      expiryLabel: toKey(nextAnniv) + ' 소멸 (' + toKey(addDays(nextAnniv, -1)) + '까지 사용)',
      note: '발생일로부터 1년간 사용 · 다음 기념일 전날까지 · 다음 기념일(다음 발생일)에 소멸'
    };
  }

  /**
   * 회계연도(1/1) 기준 연차 — 1/1 일괄 부여 방식.
   * - 입사 첫 해: 15 × 재직일수 ÷ 365 (반올림)
   * - 이듬해부터: 1/1에 그 해 연차 전액 부여
   *   (1/1 기준 계속근로연수가 1년 미만이면 15일, 이상이면 15 + floor((연수-1)/2))
   * - 소멸: 그 해 12월 31일
   */
  function calendarBasis(hireISO, refISO) {
    var hire = parseISO(hireISO), ref = parseISO(refISO);
    if (!hire) return { valid: false, reason: '입사일을 YYYY-MM-DD 형식으로 넣어 주세요.' };
    if (!ref) return { valid: false, reason: '기준일을 YYYY-MM-DD 형식으로 넣어 주세요.' };
    if (ref < hire) return { valid: false, reason: '기준일이 입사일보다 빠릅니다.' };
    var hireYear = hire.getFullYear();
    var refYear = ref.getFullYear();
    var rows = [];
    for (var y = hireYear; y <= refYear + 1; y++) {
      if (y === hireYear) {
        var end = new Date(y, 11, 31);
        var employed = diffDays(hire, end) + 1;
        var raw = BASIS.baseDays * employed / 365;
        rows.push({
          year: y, kind: 'prorate', employedDays: employed,
          raw: Math.round(raw * 100) / 100, granted: Math.round(raw),
          grantDate: iso(y, 1, 1), expiry: iso(y, 12, 31),
          note: '입사 첫 해 일할계산 15 × ' + employed + '/365 = ' + (Math.round(raw * 100) / 100)
        });
      } else {
        var jan1 = new Date(y, 0, 1);
        var cy = completedYears(hire, jan1);
        var granted, note;
        if (cy < 1) {
          granted = BASIS.baseDays;
          note = '입사 이듬해 1/1 전액 부여 (회계연도 기준)';
        } else {
          granted = leaveDaysForYears(cy);
          note = '1/1 기준 계속근로 ' + cy + '년 → ' + granted + '일';
        }
        rows.push({
          year: y, kind: cy < 1 ? 'newhire' : 'full', granted: granted,
          grantDate: iso(y, 1, 1), expiry: iso(y, 12, 31), note: note
        });
      }
    }
    var current = null;
    for (var i = 0; i < rows.length; i++) if (rows[i].year === refYear) current = rows[i];
    var next = null;
    for (var j = 0; j < rows.length; j++) if (rows[j].year === refYear + 1) next = rows[j];
    return {
      valid: true, hireYear: hireYear, refYear: refYear,
      rows: rows, current: current, next: next,
      granted: current ? current.granted : 0,
      nextDate: iso(refYear + 1, 1, 1),
      nextDays: next ? next.granted : null,
      expiry: iso(refYear, 12, 31),
      expiryUseUntil: iso(refYear, 12, 31),
      expiryLabel: iso(refYear, 12, 31) + '까지 사용 (다음 해 1/1 소멸)'
    };
  }

  /**
   * 입사일 기준 vs 회계연도 기준 비교.
   * input: { hire, ref, basis: 'calendar' | 'hire' }
   */
  function leaveCompare(input) {
    input = input || {};
    var ref = parseISO(input.ref) ? input.ref : todayKey();
    var hireRes = hireBasis(input.hire, ref);
    if (!hireRes.valid) return { valid: false, reason: hireRes.reason, ref: ref };
    var calRes = calendarBasis(input.hire, ref);
    var diff = calRes.granted - hireRes.granted;
    var preferred = diff > 0 ? 'calendar' : (diff < 0 ? 'hire' : 'equal');
    var selected = (input.basis === 'hire') ? hireRes : calRes;
    var length = serviceLength(input.hire, ref);
    return {
      valid: true, ref: ref, basis: input.basis === 'hire' ? 'hire' : 'calendar',
      hire: hireRes, calendar: calRes,
      diff: diff, preferred: preferred,
      selected: selected,
      service: length,
      // 기준일 현재 이번 연차연도(회계연도 또는 입사일 기준)의 부여 일수
      currentEntitlement: selected.granted,
      nextGrant: { date: selected.nextDate, days: selected.nextDays },
      expiry: selected.expiry, expiryUseUntil: selected.expiryUseUntil,
      expiryLabel: selected.expiryLabel
    };
  }

  /* --------------------------------------------- 3. 2027 공휴일 달력 */

  function holidayEntries(year) {
    var y = year || BASIS.year;
    return BASIS.holidays.filter(function (h) { return !h.context && parseISO(h.date).getFullYear() === y; })
      .map(function (h) {
        var dt = parseISO(h.date);
        return { date: h.date, month: dt.getMonth() + 1, day: dt.getDate(), dow: dt.getDay(), dowName: dowName(dt), name: h.name, kind: h.kind };
      });
  }

  function calendarMonth(year, month) {
    var first = new Date(year, month - 1, 1);
    var lastDay = new Date(year, month, 0).getDate();
    var cells = [];
    for (var i = 0; i < first.getDay(); i++) cells.push(null);
    var restDays = 0;
    for (var d = 1; d <= lastDay; d++) {
      var dt = new Date(year, month - 1, d);
      var key = iso(year, month, d);
      var holiday = HOLIDAY_MAP[key] || null;
      var dow = dt.getDay();
      var off = dow === 0 || dow === 6 || !!holiday;
      if (off) restDays++;
      cells.push({
        day: d, key: key, dow: dow, isHoliday: !!holiday, holidayName: holiday ? holiday.name : '',
        isSub: !!(holiday && holiday.kind === 'substitute'), isSunday: dow === 0, isSaturday: dow === 6,
        isOff: off, local: LOCAL_MAP[key] || null
      });
    }
    return {
      year: year, month: month, cells: cells, restDays: restDays,
      firstDow: first.getDay(), daysInMonth: lastDay,
      holidays: holidayEntries(year).filter(function (h) { return h.month === month; })
    };
  }

  function calendarYear(year) {
    var y = year || BASIS.year;
    var months = [];
    for (var m = 1; m <= 12; m++) months.push(calendarMonth(y, m));
    return months;
  }

  /** 2027년 요약 통계 + 3일 이상 연휴 목록 (연차 0일 기준) */
  function calendarStats(year) {
    var y = year || BASIS.year;
    var entries = holidayEntries(y);
    var substitute = entries.filter(function (h) { return h.kind === 'substitute'; }).length;
    var sundayOverlap = entries.filter(function (h) { return h.dow === 0; }).length;
    var satOverlap = entries.filter(function (h) { return h.dow === 6; }).length;
    var first = iso(y, 1, 1), last = iso(y, 12, 31);
    var restDays = 0;
    var dt = parseISO(first);
    while (toKey(dt) <= last) {
      var rec = dayAt(toKey(dt));
      if (rec) { if (rec.off) restDays++; }
      else { var dow = dt.getDay(); if (dow === 0 || dow === 6 || HOLIDAY_MAP[toKey(dt)]) restDays++; }
      dt = addDays(dt, 1);
    }
    var longs = maximalWindows(first, 0, 30).filter(function (w) {
      return w.start >= first && w.end <= last && w.len >= 3;
    }).sort(function (a, b) { return a.start < b.start ? -1 : 1; });
    var sundays = 0;
    dt = parseISO(first);
    while (toKey(dt) <= last) { if (dt.getDay() === 0) sundays++; dt = addDays(dt, 1); }
    return {
      year: y, publicCount: entries.length, substituteCount: substitute,
      sundayOverlap: sundayOverlap, satOverlap: satOverlap, sundayCount: sundays,
      saturdayCount: 52, restDays: restDays, longWeekends: longs,
      longCount: longs.length
    };
  }

  return {
    BASIS: BASIS,
    iso: iso,
    parseISO: parseISO,
    toKey: toKey,
    addDays: addDays,
    addMonths: addMonths,
    addYears: addYears,
    diffDays: diffDays,
    fmtNum: fmtNum,
    mdLabel: mdLabel,
    dotLabel: dotLabel,
    dowName: dowName,
    todayKey: todayKey,
    dayAt: dayAt,
    countWorkInRange: countWorkInRange,
    maximalWindows: maximalWindows,
    distinctWindows: distinctWindows,
    bestByLeave: bestByLeave,
    planLeave: planLeave,
    rangeInfo: rangeInfo,
    leaveDaysForYears: leaveDaysForYears,
    completedMonths: completedMonths,
    completedYears: completedYears,
    serviceLength: serviceLength,
    hireBasis: hireBasis,
    calendarBasis: calendarBasis,
    leaveCompare: leaveCompare,
    holidayEntries: holidayEntries,
    calendarMonth: calendarMonth,
    calendarYear: calendarYear,
    calendarStats: calendarStats
  };
});
