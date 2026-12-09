/*!
 * 청약 가점 · 특별공급 자가진단기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.CheongyakCalc;
  if (!C) { return; }

  function $(id) { return document.getElementById(id); }

  function numFrom(el) {
    if (!el) return 0;
    return Number(String(el.value).replace(/[^\d.\-]/g, '')) || 0;
  }

  function n0(v) { return Math.round(v).toLocaleString('ko-KR'); }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function show(el, on) {
    if (!el) return;
    if (on) { el.removeAttribute('hidden'); } else { el.setAttribute('hidden', ''); }
  }

  /* ------------------------------------------------------- 숫자 입력 처리 */

  function formatMoneyField(el) {
    var caret = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
    var digitsBefore = el.value.slice(0, caret).replace(/[^\d]/g, '').length;
    var digits = el.value.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
    var formatted = digits ? Number(digits).toLocaleString('ko-KR') : '';
    el.value = formatted;
    if (!formatted) return;
    var pos = 0, seen = 0;
    while (pos < formatted.length && seen < digitsBefore) {
      if (/\d/.test(formatted.charAt(pos))) seen++;
      pos++;
    }
    try { el.setSelectionRange(pos, pos); } catch (e) { /* type=number 등 */ }
  }

  [].slice.call(document.querySelectorAll('[data-money]')).forEach(function (el) {
    el.addEventListener('input', function () { formatMoneyField(el); });
    el.addEventListener('blur', function () { formatMoneyField(el); });
  });

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['score', 'special', 'multi'];
  var tabs = [].slice.call(document.querySelectorAll('.tab'));
  var panels = tabs.map(function (t) { return $(t.getAttribute('aria-controls')); });

  function selectTab(index, focus) {
    tabs.forEach(function (tab, i) {
      var on = i === index;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      if (panels[i]) panels[i].hidden = !on;
      if (on && focus) tab.focus();
    });
    try {
      if (history.replaceState) history.replaceState(null, '', '#' + TAB_IDS[index]);
    } catch (e) { /* file:// 등에서 막히면 주소만 그대로 둡니다 */ }
  }

  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () { selectTab(i, false); });
    tab.addEventListener('keydown', function (e) {
      var next = null;
      if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
      if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
      if (e.key === 'Home') next = 0;
      if (e.key === 'End') next = tabs.length - 1;
      if (next !== null) { e.preventDefault(); selectTab(next, true); }
    });
  });

  function syncTabFromHash() {
    var h = location.hash.replace('#', '');
    if (h === 'points') h = 'score';
    if (h === 'supply') h = 'special';
    var idx = TAB_IDS.indexOf(h);
    if (idx >= 0 && tabs[idx] && tabs[idx].getAttribute('aria-selected') !== 'true') {
      selectTab(idx, false);
    }
  }
  window.addEventListener('hashchange', syncTabFromHash);
  syncTabFromHash();

  /* --------------------------------------------------------- 복사 버튼 */

  function copyText(text, btn) {
    function done() {
      if (!btn) return;
      var old = btn.textContent;
      btn.textContent = '복사했습니다';
      setTimeout(function () { btn.textContent = old; }, 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallback(); });
    } else {
      fallback();
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { /* 무시 */ }
      document.body.removeChild(ta);
    }
  }

  /* ============================================================ 1. 가점 */

  var SCORE_DEFAULTS = {
    'sc-notice': C.NOTICE_DEFAULT,
    'sc-birth': '1990-01-01',
    'sc-married': false,
    'sc-marriage': '2018-05-20',
    'sc-owns': 'none',
    'sc-disposed': '2020-03-02',
    'sc-spouse': true,
    'sc-parents': '0',
    'sc-children': '0',
    'sc-join': '2012-02-01',
    'sc-spouse-join-check': true,
    'sc-spouse-join': '2016-04-10'
  };

  function readScore() {
    return {
      noticeDate: $('sc-notice').value,
      birthDate: $('sc-birth').value,
      married: $('sc-married').checked,
      marriageDate: $('sc-marriage').value,
      owns: $('sc-owns').value,
      disposedDate: $('sc-disposed').value,
      spouse: $('sc-spouse').checked,
      parents: $('sc-parents').value,
      children: $('sc-children').value,
      joinDate: $('sc-join').value,
      hasAccount: true,
      spouseHasAccount: $('sc-spouse-join-check').checked,
      spouseJoinDate: $('sc-spouse-join').value
    };
  }

  function renderScore() {
    var raw = readScore();
    var r = C.totalScore({
      noticeDate: raw.noticeDate,
      birthDate: raw.birthDate,
      married: raw.married,
      marriageDate: raw.marriageDate,
      owns: raw.owns,
      disposedDate: raw.disposedDate,
      spouse: raw.spouse,
      parents: raw.parents,
      children: raw.children,
      joinDate: raw.joinDate,
      spouseHasAccount: raw.spouseHasAccount,
      spouseJoinDate: raw.spouseJoinDate
    });
    var spouse = r.spouseAccount;
    var accountTotal = r.accountTotal;

    $('sc-total').textContent = r.total;
    $('sc-total-max').textContent = '/ ' + r.max + '점';
    $('sc-gauge').style.width = Math.max(0, Math.min(100, r.total / r.max * 100)) + '%';

    var dep = r.dependent;
    var depText = dep.count > 0
      ? '배우자 ' + dep.spouse + ' · 직계존속 ' + dep.parents + ' · 미혼자녀 ' + dep.children + ' (본인 제외 ' + dep.count + '명)'
      : '본인 제외 부양가족 없음';

    $('sc-homeless').textContent = r.homeless.score;
    $('sc-homeless-note').textContent = r.homeless.reason || '';
    $('sc-dependent').textContent = dep.score;
    $('sc-dependent-note').textContent = depText;
    $('sc-account').textContent = accountTotal;
    $('sc-account-note').textContent = '본인 ' + r.account.score + '점' + (spouse.score ? ' + 배우자 ' + spouse.score + '점' : '');

    var sub = [];
    if (r.homeless.period) sub.push('무주택 ' + C.periodText(r.homeless.period));
    sub.push('부양가족 ' + dep.count + '명');
    if (r.account.period) sub.push('통장 ' + C.periodText(r.account.period));
    if (spouse.score) sub.push('배우자 통장 +' + spouse.score);
    $('sc-total-sub').textContent = sub.join(' · ');

    var rows = [
      ['무주택기간', r.homeless.reason || '—', r.homeless.score, C.LIMITS.homelessMax],
      ['부양가족 수', depText, dep.score, C.LIMITS.dependentMax],
      ['청약통장 가입기간', r.account.valid ? r.account.reason : (r.account.reason || '—'), r.account.score, C.LIMITS.accountMax],
      ['배우자 통장 합산', spouse.reason, spouse.score, C.LIMITS.spouseMax]
    ];
    var html = rows.map(function (row) {
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td class="cell-note">' + esc(row[1]) + '</td>' +
        '<td>' + row[2] + '</td><td>' + row[3] + '</td></tr>';
    }).join('');
    html += '<tr class="is-total"><th scope="row">합계</th><td class="cell-note">청약통장 항목은 ' + C.LIMITS.accountMax + '점 상한</td>' +
      '<td><b>' + r.total + '</b></td><td>' + C.LIMITS.totalMax + '</td></tr>';
    $('sc-table').innerHTML = html;

    var basis = '무주택기간은 <b>입주자모집공고일</b>까지 셉니다. ';
    if (r.homeless.basisDate) {
      basis += '기산일은 <b>' + C.fmtDate(r.homeless.basisDate) + '</b> (' + esc(r.homeless.basisWhy || '') + ')입니다. ';
    }
    basis += '신청자와 배우자 모두 주택을 소유한 적이 없어야 하고, 한 번이라도 소유했다면 마지막으로 처분한 날부터 다시 셉니다. 만 30세 미만 미혼은 0점입니다.';
    $('sc-basis').innerHTML = basis;

    var acc = '본인 통장 가입기간 <b>' + r.account.score + '점</b>';
    if (r.account.minorCapped) {
      acc += ' — 만 19세 미만 가입기간 ' + r.account.excludedMonths + '개월은 최대 5년까지만 인정되어 제외했습니다';
    }
    acc += '. 배우자 통장은 가입기간의 50%를 점수로 바꿔 <b>최대 3점</b>까지 더하고, 본인+배우자 합계는 <b>17점</b>을 넘지 않습니다';
    if (r.accountCapped) acc += ' (합산 상한 적용)';
    acc += '. 배우자는 공고일 기준 통장이 유효해야 하며, 당첨 이력이 있는 통장은 합산할 수 없습니다.';
    $('sc-account-detail').innerHTML = acc;

    var verdictSub = r.total >= 60 ? '가점이 높은 편입니다. 인기 단지는 커트라인이 매번 달라 특별공급과 함께 보세요.'
      : (r.total >= 45 ? '중간 구간입니다. 특별공급 자격을 함께 확인하면 선택지가 넓어집니다.'
        : '가점만으로는 인기 단지가 어렵습니다. 특별공급 자가진단을 함께 보세요.');
    if (!r.homeless.valid || !r.account.valid) verdictSub = '입력하지 않은 항목이 있어 0점으로 계산했습니다.';
    $('sc-verdict-sub').textContent = verdictSub;

    return r;
  }

  function scoreText(r) {
    return [
      '청약 가점 ' + r.total + ' / ' + r.max + '점',
      '무주택기간 ' + r.homeless.score + '점 (' + (r.homeless.reason || '-') + ')',
      '부양가족 ' + r.dependent.score + '점 (' + r.dependent.count + '명)',
      '청약통장 ' + r.accountTotal + '점 (본인 ' + r.account.score + ' + 배우자 ' + r.spouseAccount.score + ')',
      '기준일 ' + ($('sc-notice').value || C.NOTICE_DEFAULT)
    ].join('\n');
  }

  var lastScore = null;

  ['sc-notice', 'sc-birth', 'sc-married', 'sc-marriage', 'sc-owns', 'sc-disposed', 'sc-spouse',
    'sc-parents', 'sc-children', 'sc-join', 'sc-spouse-join-check', 'sc-spouse-join'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', function () {
      show($('sc-disposed').closest('.field'), $('sc-owns').value === 'disposed');
      show($('sc-marriage').closest('.field'), $('sc-married').checked);
      show($('sc-spouse-join').closest('.field'), $('sc-spouse-join-check').checked);
      lastScore = renderScore();
    });
    el.addEventListener('change', function () {
      show($('sc-disposed').closest('.field'), $('sc-owns').value === 'disposed');
      show($('sc-marriage').closest('.field'), $('sc-married').checked);
      show($('sc-spouse-join').closest('.field'), $('sc-spouse-join-check').checked);
      lastScore = renderScore();
    });
  });

  $('sc-copy').addEventListener('click', function () {
    if (lastScore) copyText(scoreText(lastScore), $('sc-copy'));
  });

  $('sc-reset').addEventListener('click', function () {
    Object.keys(SCORE_DEFAULTS).forEach(function (id) {
      var el = $(id);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = SCORE_DEFAULTS[id];
      else el.value = SCORE_DEFAULTS[id];
    });
    show($('sc-disposed').closest('.field'), false);
    show($('sc-marriage').closest('.field'), false);
    show($('sc-spouse-join').closest('.field'), true);
    lastScore = renderScore();
  });

  /* ======================================================== 2. 특별공급 */

  var SPECIAL_DEFAULTS = {
    'sp-notice': C.NOTICE_DEFAULT,
    'sp-income': '6,500,000',
    'sp-size': '3',
    'sp-dual': true,
    'sp-property': '0',
    'sp-married': true,
    'sp-marriage': '2022-03-12',
    'sp-children': '1',
    'sp-infants': '1',
    'sp-homeless': true,
    'sp-never': true,
    'sp-firstrank': true,
    'sp-account6': true,
    'sp-tax5': true,
    'sp-parents': false,
    'sp-householder': true
  };

  function readSpecial() {
    return {
      noticeDate: $('sp-notice').value,
      income: numFrom($('sp-income')),
      householdSize: numFrom($('sp-size')),
      dualIncome: $('sp-dual').checked,
      propertyValue: numFrom($('sp-property')),
      married: $('sp-married').checked,
      marriageDate: $('sp-marriage').value,
      children: numFrom($('sp-children')),
      infants: numFrom($('sp-infants')),
      homeless: $('sp-homeless').checked,
      neverOwned: $('sp-never').checked,
      firstRank: $('sp-firstrank').checked,
      account6: $('sp-account6').checked,
      tax5: $('sp-tax5').checked,
      parents65: $('sp-parents').checked,
      householder: $('sp-householder').checked
    };
  }

  var BADGE = { ok: '가능', maybe: '조건부', no: '어려움' };

  function renderSpecial() {
    var input = readSpecial();
    var out = C.specialSupply(input);

    var line = '5개 유형 중 <b>' + out.count.ok + '개 신청 가능</b>';
    if (out.count.maybe) line += ', <b>' + out.count.maybe + '개 조건부</b>';
    if (out.count.no) line += ', ' + out.count.no + '개 요건 미달';
    $('sp-summary').innerHTML = line;

    $('sp-cards').innerHTML = out.results.map(function (item) {
      var checks = item.checks.map(function (c) {
        return '<li class="' + (c.ok ? 'ok' : 'no') + '"><b>' + esc(c.label) + '</b> — ' + esc(c.detail) + '</li>';
      }).join('');
      return '' +
        '<article class="diag-card is-' + item.status + '">' +
          '<header class="diag-head">' +
            '<h3>' + esc(item.name) + '</h3>' +
            '<span class="badge is-' + item.status + '">' + BADGE[item.status] + '</span>' +
          '</header>' +
          '<p class="diag-headline">' + esc(item.headline) + '</p>' +
          '<ul class="checklist">' + checks + '</ul>' +
          '<p class="diag-note">' + esc(item.note) + '</p>' +
        '</article>';
    }).join('');

    $('sp-base').textContent = '가구원 ' + input.householdSize + '명 기준 100% 소득 ' + n0(out.incomeBase) + '원 (2025년도 도시근로자 월평균소득, 2026년 공고 적용)';
    return out;
  }

  function specialText(out) {
    var lines = ['특별공급 자가진단 (2026년 12월 기준)'];
    out.results.forEach(function (r) {
      lines.push('- ' + r.name + ': ' + BADGE[r.status] + ' — ' + r.headline);
      r.checks.forEach(function (c) {
        lines.push('  ' + (c.ok ? '○' : '×') + ' ' + c.label + ' (' + c.detail + ')');
      });
    });
    return lines.join('\n');
  }

  var lastSpecial = null;

  ['sp-notice', 'sp-income', 'sp-size', 'sp-dual', 'sp-property', 'sp-married', 'sp-marriage',
    'sp-children', 'sp-infants', 'sp-homeless', 'sp-never', 'sp-firstrank', 'sp-account6', 'sp-tax5',
    'sp-parents', 'sp-householder'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var handler = function () {
      show($('sp-marriage').closest('.field'), $('sp-married').checked);
      lastSpecial = renderSpecial();
    };
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
  });

  $('sp-copy').addEventListener('click', function () {
    if (lastSpecial) copyText(specialText(lastSpecial), $('sp-copy'));
  });

  $('sp-reset').addEventListener('click', function () {
    Object.keys(SPECIAL_DEFAULTS).forEach(function (id) {
      var el = $(id);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = SPECIAL_DEFAULTS[id];
      else el.value = SPECIAL_DEFAULTS[id];
    });
    show($('sp-marriage').closest('.field'), true);
    lastSpecial = renderSpecial();
  });

  /* ====================================================== 3. 다자녀 배점 */

  var MULTI_DEFAULTS = {
    'mc-children': '2',
    'mc-infants': '1',
    'mc-family': 'none',
    'mc-homeless': '6',
    'mc-resident': '8',
    'mc-account': '9'
  };

  function readMulti() {
    return {
      children: numFrom($('mc-children')),
      infants: numFrom($('mc-infants')),
      family: $('mc-family').value,
      homelessYears: numFrom($('mc-homeless')),
      residentYears: numFrom($('mc-resident')),
      accountYears: numFrom($('mc-account'))
    };
  }

  function renderMulti() {
    var r = C.multiChildScore(readMulti());
    $('mc-total').textContent = r.total;
    $('mc-total-max').textContent = '/ ' + r.max + '점';
    $('mc-gauge').style.width = Math.max(0, Math.min(100, r.total / r.max * 100)) + '%';

    $('mc-verdict').innerHTML = r.eligible
      ? '배점 <b>' + r.total + '점</b> · ' + r.grade + '입니다. 배점은 자격을 갖춘 신청자 사이의 순위 기준이며, 단지별 커트라인은 공고문과 경쟁 상황에 따라 달라집니다.'
      : esc(r.note);

    $('mc-sub').textContent = r.eligible
      ? '자녀 수 ' + readMulti().children + '명 · 영유아 ' + readMulti().infants + '명 기준'
      : '미성년 자녀 2명 이상이어야 신청할 수 있습니다';

    $('mc-table').innerHTML = r.items.map(function (item) {
      return '<tr><th scope="row">' + esc(item.label) + '</th><td class="cell-note">' + esc(item.detail) + '</td>' +
        '<td>' + item.score + '</td><td>' + item.max + '</td></tr>';
    }).join('') + '<tr class="is-total"><th scope="row">합계</th><td class="cell-note">6개 항목</td><td><b>' + r.total + '</b></td><td>' + r.max + '</td></tr>';

    return r;
  }

  var lastMulti = null;

  ['mc-children', 'mc-infants', 'mc-family', 'mc-homeless', 'mc-resident', 'mc-account'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', function () { lastMulti = renderMulti(); });
    el.addEventListener('change', function () { lastMulti = renderMulti(); });
  });

  $('mc-copy').addEventListener('click', function () {
    if (!lastMulti) return;
    var lines = ['다자녀 특별공급 배점 ' + lastMulti.total + ' / 100점'];
    lastMulti.items.forEach(function (i) { lines.push('- ' + i.label + ': ' + i.score + '/' + i.max + ' (' + i.detail + ')'); });
    copyText(lines.join('\n'), $('mc-copy'));
  });

  $('mc-reset').addEventListener('click', function () {
    Object.keys(MULTI_DEFAULTS).forEach(function (id) {
      var el = $(id);
      if (el) el.value = MULTI_DEFAULTS[id];
    });
    lastMulti = renderMulti();
  });

  /* ---------------------------------------------------------- 첫 렌더 */

  show($('sc-disposed').closest('.field'), false);
  show($('sc-marriage').closest('.field'), false);
  show($('sc-spouse-join').closest('.field'), true);
  show($('sp-marriage').closest('.field'), true);

  lastScore = renderScore();
  lastSpecial = renderSpecial();
  lastMulti = renderMulti();
})();
