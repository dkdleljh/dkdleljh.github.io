/* =========================================================================
   KICA 정보통신기술자 · 감리원 등급·승급 계산기 — 계산 엔진 (순수 함수)
   근거: 정보통신공사업법 시행령 [별표 6] 정보통신기술자의 자격,
         [별표 2] 감리원의 자격 (2024. 4. 30. 개정)
         한국정보통신공사협회(career.kica.or.kr) 등급별 인정기준
   - 취득(졸업) 전 공사업무 경력은 인정 기간의 50%로 환산한다.
   - 1년 미만 등급 요건은 '취득 후 N년 이상'의 기념일(취득일 + N년)로 판정한다.
   ========================================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KicaGradeCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var GRADES = ['초급', '중급', '고급', '특급'];
  var DAY_MS = 86400000;

  /* ------------------------------------------------------------- 기준표 */

  // track: 기술자격자(tech) / 학력·경력자(academic) / 경력자(experienced)
  var TRACKS = {
    tech: { id: 'tech', name: '기술자격자', desc: '국가기술자격(기술사·기능장·기사·산업기사·기능사)' },
    academic: { id: 'academic', name: '학력·경력자', desc: '통신·전자·정보처리 관련 학과 졸업(또는 직업능력개발훈련 이수)' },
    experienced: { id: 'experienced', name: '경력자', desc: '관련 학과 외 졸업 — 공사업무 경력으로 인정(중급 상한)' }
  };

  var CREDENTIALS = {
    tech: [
      { id: 'techsa', name: '기술사', hint: '취득만으로 특급' },
      { id: 'boss', name: '기능장 (통신설비·전자기기)', hint: '취득만으로 중급' },
      { id: 'engineer', name: '기사', hint: '정보통신·정보처리·전자계산기조직응용 등' },
      { id: 'industrial', name: '산업기사', hint: '취득만으로 초급' },
      { id: 'craftsman', name: '기능사', hint: '기술계 초급은 취득 후 4년 (별도 기능계 있음)' }
    ],
    academic: [
      { id: 'phd', name: '박사학위 (관련 학과)', hint: '취득만으로 고급' },
      { id: 'master', name: '석사학위 (관련 학과)', hint: '취득만으로 초급' },
      { id: 'bachelor', name: '학사학위 (관련 학과)', hint: '취득만으로 초급' },
      { id: 'college3', name: '전문대학 졸업 (3년제)', hint: '' },
      { id: 'college2', name: '전문대학 졸업 (2년제)', hint: '' },
      { id: 'highschool', name: '고등학교 졸업 (관련 학과)', hint: '' },
      { id: 'train1', name: '직업능력개발훈련 1년 이상 이수', hint: '관련 분야 과정' },
      { id: 'train2', name: '직업능력개발훈련 2년 이상 이수', hint: '관련 분야 과정' }
    ],
    experienced: [
      { id: 'expBachelor', name: '학사학위 이상 (관련 외 학과)', hint: '' },
      { id: 'expCollege3', name: '전문대학 졸업 (3년제·관련 외)', hint: '' },
      { id: 'expCollege2', name: '전문대학 졸업 (2년제·관련 외)', hint: '' },
      { id: 'expHigh', name: '고등학교 졸업 (관련 외)', hint: '' },
      { id: 'expNone', name: '학력 무관 (공사업무 경력만)', hint: '' }
    ]
  };

  // 등급별 요건 연수(취득·졸업 후 공사업무 경력). 표에 없는 등급은 해당 없음.
  // 정보통신공사업법 시행령 [별표 6] 정보통신기술자의 자격
  var TECH_TABLE = {
    techsa: [['특급', 0]],
    boss: [['중급', 0], ['고급', 3], ['특급', 5]],
    engineer: [['초급', 0], ['중급', 2], ['고급', 5], ['특급', 8]],
    industrial: [['초급', 0], ['중급', 5], ['고급', 8], ['특급', 11]],
    craftsman: [['초급', 4], ['중급', 10], ['고급', 13]],
    phd: [['중급', 0], ['고급', 0], ['특급', 3]],
    master: [['초급', 0], ['중급', 3], ['고급', 6], ['특급', 9]],
    bachelor: [['초급', 0], ['중급', 6], ['고급', 9], ['특급', 12]],
    college3: [['초급', 1], ['중급', 8], ['고급', 11], ['특급', 14]],
    college2: [['초급', 2], ['중급', 9], ['고급', 12], ['특급', 15]],
    highschool: [['초급', 4], ['중급', 12]],
    train1: [['초급', 4], ['중급', 12]],
    train2: [['초급', 2], ['중급', 9]],
    expBachelor: [['초급', 3], ['중급', 9]],
    expCollege3: [['초급', 4], ['중급', 10]],
    expCollege2: [['초급', 5], ['중급', 12]],
    expHigh: [['초급', 7], ['중급', 15]],
    expNone: [['초급', 10], ['중급', 20]]
  };

  // 정보통신공사업법 시행령 [별표 2] 감리원의 자격
  var SUPERVISOR_TABLE = {
    techsa: [['특급', 0]],
    boss: [['중급', 1], ['고급', 4], ['특급', 6]],
    engineer: [['초급', 0], ['중급', 3], ['고급', 6], ['특급', 9]],
    industrial: [['초급', 0], ['중급', 6], ['고급', 9], ['특급', 12]],
    craftsman: [['초급', 6], ['중급', 12], ['고급', 14]],
    phd: [['초급', 1], ['고급', 1], ['특급', 4]],
    master: [['초급', 1], ['중급', 3], ['고급', 7], ['특급', 10]],
    bachelor: [['초급', 1], ['중급', 6], ['고급', 10], ['특급', 13]],
    college3: [['초급', 2], ['중급', 8], ['고급', 12], ['특급', 15]],
    college2: [['초급', 3], ['중급', 9], ['고급', 13], ['특급', 16]],
    highschool: [['초급', 6], ['중급', 12]],
    train1: [['초급', 6], ['중급', 12]],
    train2: [['초급', 3], ['중급', 9]],
    expBachelor: [['초급', 3], ['중급', 9]],
    expCollege3: [['초급', 4], ['중급', 10]],
    expCollege2: [['초급', 5], ['중급', 12]],
    expHigh: [['초급', 7], ['중급', 15]],
    expNone: [['초급', 10], ['중급', 20]]
  };

  var KINDS = {
    tech: { id: 'tech', name: '정보통신기술자', table: TECH_TABLE, highest: '특급 기술자' },
    supervisor: { id: 'supervisor', name: '정보통신감리원', table: SUPERVISOR_TABLE, highest: '특급 감리원' }
  };

  var BASIS = {
    priorCareerRate: 0.5,
    // 특급기술자·특급감리원 인정교육(ICT폴리텍대학, KICA 안내 2026-12 기준)
    education: {
      techSpecial: { label: '특급기술자 과정', hours: 36, online: 20, offline: 16, fee: 270000 },
      supervisorSpecial: { label: '특급감리원 과정', hours: 36, online: 20, offline: 16, fee: 270000 }
    },
    amendment: '2024-04-30'
  };

  /* --------------------------------------------------------------- 날짜 */

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function parseDate(str) {
    if (str instanceof Date) {
      if (isNaN(str.getTime())) return null;
      return new Date(str.getFullYear(), str.getMonth(), str.getDate(), 12);
    }
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(str || '').trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var dt = new Date(y, mo - 1, d, 12);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function formatYMD(date) {
    var d = parseDate(date);
    if (!d) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function todayString(now) {
    return formatYMD(now || new Date());
  }

  function daysBetween(a, b) {
    return Math.round((b.getTime() - a.getTime()) / DAY_MS);
  }

  function addDays(date, days) {
    var d = parseDate(date);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 12);
  }

  function addYears(date, years) {
    var d = parseDate(date);
    var y = d.getFullYear() + years;
    var m = d.getMonth(), day = d.getDate();
    var out = new Date(y, m, day, 12);
    // 2월 29일 + N년 → 3월 1일로 넘어간 경우를 그대로 둔다(JS 표준 동작)
    return out;
  }

  /* ----------------------------------------------------------- 경력 계산 */

  // 인정 경력(일)과 취득 전·후 구간을 계산한다.
  function career(input) {
    var a = parseDate(input.acquire);
    var s = parseDate(input.careerStart);
    var t = parseDate(input.today);
    if (!a) return { valid: false, error: '취득일(또는 졸업일)을 YYYY-MM-DD 형식으로 입력하세요.' };
    if (!t) return { valid: false, error: '기준일을 확인할 수 없습니다.' };
    if (!s) s = a;
    if (a > t) return { valid: false, error: '취득일이 오늘보다 뒤입니다. 이미 취득한 자격·학위의 취득일을 넣으세요.' };
    if (s > t) return { valid: false, error: '공사업무 경력 시작일이 오늘보다 뒤입니다.' };

    var preRawDays = s < a ? daysBetween(s, a) : 0;          // 취득 전 경력(원래 일수)
    var preDays = preRawDays * BASIS.priorCareerRate;       // 50% 환산
    var postStart = s > a ? s : a;                          // 경력 시작이 취득보다 늦으면 그날부터
    var postDays = t > postStart ? daysBetween(postStart, t) : 0;  // 취득 후 경력
    var totalDays = preDays + postDays;
    var allDays = daysBetween(s, t);

    return {
      valid: true,
      acquire: formatYMD(a),
      careerStart: formatYMD(s),
      today: formatYMD(t),
      preRawDays: preRawDays,
      preDays: preDays,
      postDays: postDays,
      totalDays: totalDays,
      allDays: allDays,
      hasPrior: preRawDays > 0
    };
  }

  function splitDays(days) {
    var d = Math.max(0, days);
    var y = Math.floor(d / 365);
    var r = d - y * 365;
    var m = Math.floor(r / 30);
    return { years: y, months: m, days: Math.round(r - m * 30), total: d };
  }

  function spanText(days) {
    var p = splitDays(days);
    var out = [];
    if (p.years) out.push(p.years + '년');
    if (p.months) out.push(p.months + '개월');
    if (p.days || !out.length) out.push(p.days + '일');
    return out.join(' ');
  }

  function gradeIndex(grade) {
    return GRADES.indexOf(grade);
  }

  /* ------------------------------------------------------------- 판정 */

  function evaluate(input) {
    var kindId = input.kind === 'supervisor' ? 'supervisor' : 'tech';
    var kind = KINDS[kindId];
    var track = TRACKS[input.track] ? input.track : 'tech';
    var credential = input.credential;
    var table = kind.table[credential];
    if (!table) {
      var first = CREDENTIALS[track][0].id;
      credential = first;
      table = kind.table[credential];
    }

    var c = career(input);
    if (!c.valid) return { valid: false, error: c.error, kind: kindId, track: track, credential: credential };

    var a = parseDate(c.acquire);
    var s = parseDate(c.careerStart);

    var rows = table.map(function (item) {
      var grade = item[0], years = item[1];
      var targetDays = years === 0 ? 0 : daysBetween(a, addYears(a, years));
      var achieved = c.totalDays + 1e-9 >= targetDays;
      var reach = null;
      if (achieved) {
        reach = years === 0 ? c.acquire : null;
      } else {
        reach = formatYMD(reachDateFor(targetDays, a, s));
      }
      return {
        grade: grade,
        gradeIndex: gradeIndex(grade),
        years: years,
        targetDays: targetDays,
        achieved: achieved,
        reachDate: reach,
        remainingDays: achieved ? 0 : Math.max(0, targetDays - c.totalDays)
      };
    }).sort(function (x, y) { return x.gradeIndex - y.gradeIndex; });

    var current = null, next = null;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].achieved) current = rows[i];
    }
    if (current) {
      for (var j = 0; j < rows.length; j++) {
        if (rows[j].gradeIndex > current.gradeIndex && rows[j].years !== null) { next = rows[j]; break; }
      }
    } else {
      next = rows[0] || null;
    }

    // 현재 도달한 등급이 없으면 다음 등급의 도달일·잔여일을 함께 계산한다.
    var remainingDays = next ? next.remainingDays : 0;
    var nextDate = next ? next.reachDate : null;

    var needsEducation = !!(next && next.grade === '특급');
    var education = kindId === 'tech' ? BASIS.education.techSpecial : BASIS.education.supervisorSpecial;

    return {
      valid: true,
      kind: kindId,
      kindName: kind.name,
      track: track,
      trackName: TRACKS[track].name,
      credential: credential,
      credentialName: credentialName(track, credential),
      career: c,
      rows: rows,
      grade: current ? current.grade : null,
      gradeLabel: current ? (kindId === 'tech' ? current.grade + ' 기술자' : current.grade + ' 감리원') : '등급 미달',
      next: next ? { grade: next.grade, years: next.years, reachDate: next.reachDate, remainingDays: next.remainingDays } : null,
      remainingDays: remainingDays,
      nextDate: nextDate,
      needsEducation: needsEducation,
      education: education,
      tableYears: table
    };
  }

  // 인정 경력 targetDays에 도달하는 날짜 — 취득 전 경력 50% 반영
  function reachDateFor(targetDays, a, s) {
    if (targetDays === 0) return a;
    if (s >= a) return addDays(s, targetDays);
    var beforeCredit = daysBetween(s, a) * BASIS.priorCareerRate;
    if (beforeCredit >= targetDays) return addDays(s, Math.ceil(targetDays * 2));
    return addDays(a, Math.ceil(targetDays - beforeCredit));
  }

  function credentialName(track, credential) {
    var list = CREDENTIALS[track] || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === credential) return list[i].name;
    return credential;
  }

  function credentialsFor(track) {
    return (CREDENTIALS[track] || CREDENTIALS.tech).slice();
  }

  // 특정 기준표에서 자격별 연수 배열을 읽는 도우미(테스트·표 렌더용)
  function tableYears(kind, credential) {
    var k = KINDS[kind === 'supervisor' ? 'supervisor' : 'tech'];
    var t = k.table[credential] || [];
    var out = {};
    t.forEach(function (item) { out[item[0]] = item[1]; });
    return out;
  }

  return {
    GRADES: GRADES,
    TRACKS: TRACKS,
    CREDENTIALS: CREDENTIALS,
    KINDS: KINDS,
    BASIS: BASIS,
    TECH_TABLE: TECH_TABLE,
    SUPERVISOR_TABLE: SUPERVISOR_TABLE,
    parseDate: parseDate,
    formatYMD: formatYMD,
    todayString: todayString,
    daysBetween: daysBetween,
    addDays: addDays,
    addYears: addYears,
    career: career,
    splitDays: splitDays,
    spanText: spanText,
    evaluate: evaluate,
    reachDateFor: reachDateFor,
    credentialName: credentialName,
    credentialsFor: credentialsFor,
    tableYears: tableYears
  };
});
