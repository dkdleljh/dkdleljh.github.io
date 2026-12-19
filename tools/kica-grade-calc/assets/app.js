/*!
 * KICA 정보통신기술자 · 감리원 등급·승급 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.KicaGradeCalc;
  if (!C) { return; }

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function setText(id, text) { var el = $(id); if (el) el.textContent = text; }
  function setHTML(id, html) { var el = $(id); if (el) el.innerHTML = html; }
  function val(id) { var el = $(id); return el ? String(el.value) : ''; }

  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }

  /* --------------------------------------------------- 자격·학력 선택 목록 */

  var chosen = { tech: 'engineer', academic: 'bachelor', experienced: 'expBachelor' };
  var currentTrack = 'tech';

  function credentialHint(track, credential) {
    var list = C.credentialsFor(track);
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === credential) return list[i].hint || '';
    }
    return '';
  }

  function fillCredentials(track) {
    var sel = $('pf-credential');
    if (!sel) return;
    var list = C.credentialsFor(track);
    sel.innerHTML = list.map(function (item) {
      return '<option value="' + esc(item.id) + '">' + esc(item.name) + '</option>';
    }).join('');
    sel.value = chosen[track] || list[0].id;
    updateHint();
  }

  function updateHint() {
    var track = val('pf-track');
    var credential = val('pf-credential');
    var base = credentialHint(track, credential);
    var text = '기술자 등급표(시행령 별표 6)와 감리원 등급표(별표 2)에 같은 기준으로 판정합니다.';
    if (base) text = base + ' · ' + text;
    setText('pf-hint', text + ' 입력값은 브라우저 안에서만 쓰이고 서버로 보내지 않습니다.');
  }

  /* ------------------------------------------------------------ 입력 읽기 */

  function profile(kind) {
    return {
      kind: kind,
      track: val('pf-track') || 'tech',
      credential: val('pf-credential'),
      acquire: val('pf-acquire'),
      careerStart: val('pf-career') || val('pf-acquire'),
      today: C.todayString()
    };
  }

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['tech', 'supervisor', 'rules'];
  var tabs = [].slice.call(document.querySelectorAll('.tab'));
  var panels = tabs.map(function (t) { return $(t.getAttribute('aria-controls')); });

  function selectTab(index, focus) {
    if (!tabs.length || !tabs[index]) return;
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
    if (window.ZenithTrack && window.ZenithTrack.calcComplete) {
      try { window.ZenithTrack.calcComplete(TAB_IDS[index]); } catch (e2) { /* 무시 */ }
    }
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
    var h = String(location.hash || '').replace('#', '');
    var idx = TAB_IDS.indexOf(h);
    if (idx > 0 && tabs[idx] && tabs[idx].getAttribute('aria-selected') !== 'true') {
      selectTab(idx, false);
    }
  }

  if (window.addEventListener) window.addEventListener('hashchange', syncTabFromHash);

  /* -------------------------------------------------------- 결과 렌더링 */

  function rowsHTML(r) {
    return r.rows.map(function (row) {
      var next = r.next && r.next.grade === row.grade && !row.achieved;
      var need = row.grade === '특급' ? ' <span class="row-note">+ 인정교육</span>' : '';
      var req = row.years === 0 ? '취득 즉시' : row.years + '년 이상' + need;
      var verdict = row.achieved
        ? '<span class="tag tag-good">충족</span>'
        : '<span class="tag tag-wolse">미달</span>';
      var at = row.achieved ? (row.years === 0 ? '취득 시' : '충족') : (row.reachDate || '–');
      return '<tr' + (row.achieved ? ' class="is-done"' : (next ? ' class="is-next"' : '')) + '>' +
        '<th scope="row">' + esc(row.grade) + '</th>' +
        '<td data-label="요건">' + req + '</td>' +
        '<td data-label="판정">' + verdict + '</td>' +
        '<td data-label="도달일">' + esc(at) + '</td></tr>';
    }).join('');
  }

  function copyText(r) {
    var c = r.career;
    var lines = [];
    lines.push('[' + r.kindName + ' 등급 판정]');
    lines.push('· 기준: ' + r.trackName + ' · ' + r.credentialName);
    lines.push('· 취득일: ' + c.acquire + ' / 공사업무 시작: ' + c.careerStart + ' (기준일 ' + c.today + ')');
    lines.push('· 인정 경력: ' + C.spanText(c.totalDays) + ' (' + Math.round(c.totalDays).toLocaleString('ko-KR') + '일)');
    if (c.hasPrior) {
      lines.push('  - 취득 전 ' + C.spanText(c.preRawDays) + ' → 50% 환산 ' + C.spanText(c.preDays));
    }
    lines.push('  - 취득 후 ' + C.spanText(c.postDays));
    lines.push('· 현재 등급: ' + r.gradeLabel);
    if (r.next) {
      lines.push('· 다음 등급: ' + r.next.grade + ' — 요건 ' + r.next.years + '년, 남은 기간 ' +
        C.spanText(r.remainingDays) + ', 예상 도달일 ' + r.next.reachDate);
    } else if (r.grade) {
      lines.push('· 다음 등급: 이 자격으로 도달할 수 있는 최상위 등급입니다.');
    }
    if (r.needsEducation) {
      lines.push('· 참고: 특급은 ' + r.education.label + '( ' + r.education.hours + '시간, ' +
        r.education.fee.toLocaleString('ko-KR') + '원) 이수 후 등급 변경 신고가 필요합니다.');
    }
    lines.push('· 근거: 정보통신공사업법 시행령 별표 6(기술자)·별표 2(감리원), KICA 경력인정방법. 참고용입니다.');
    return lines.join('\n');
  }

  function renderKind(kind, p) {
    var prefix = kind === 'tech' ? 'tg' : 'sv';
    var r = C.evaluate(profile(kind));

    if (!r.valid) {
      setTag(prefix + '-verdict', '입력 확인', 'bad');
      setText(prefix + '-detail', r.error);
      setText(prefix + '-next', '날짜를 확인하면 판정이 표시됩니다.');
      setText(prefix + '-next-date', '');
      setText(prefix + '-education', '');
      setText(prefix + '-pre', '–');
      setText(prefix + '-post', '–');
      setText(prefix + '-total', '–');
      setText(prefix + '-rule', '–');
      setText(prefix + '-note', '');
      setHTML(prefix + '-table', '');
      var box = $(prefix + '-copy-text');
      if (box) box.value = '';
      return r;
    }

    var c = r.career;
    setTag(prefix + '-verdict', r.gradeLabel, r.grade ? 'good' : 'bad');
    setText(prefix + '-detail',
      '인정 경력 ' + C.spanText(c.totalDays) + ' (' + Math.round(c.totalDays).toLocaleString('ko-KR') + '일) — ' +
      r.trackName + ' · ' + r.credentialName);

    if (r.next) {
      if (r.grade) {
        setText(prefix + '-next',
          '다음 등급 ' + r.next.grade + '까지 ' + C.spanText(r.remainingDays) + ' 남았습니다 (요건: 취득 후 ' +
          r.next.years + '년 이상).');
      } else {
        setText(prefix + '-next',
          '아직 등급 요건을 채우지 못했습니다. 첫 등급 ' + r.next.grade + '까지 ' + C.spanText(r.remainingDays) +
          ' 남았습니다 (요건: 취득 후 ' + r.next.years + '년 이상).');
      }
      setText(prefix + '-next-date', '예상 도달일 ' + r.next.reachDate + ' · 그날 등급 변경 신고를 준비하세요.');
    } else if (r.grade) {
      setText(prefix + '-next', '이 자격으로 도달할 수 있는 최상위 등급(' + r.gradeLabel + ')입니다.');
      setText(prefix + '-next-date', r.rows.length && r.rows[r.rows.length - 1].grade === '특급'
        ? '특급 등급은 협회 경력신고·등급변경 절차와 인정교육 대상 여부를 함께 확인하세요.'
        : '더 높은 등급은 자격 취득(기사 이상) 후 다시 계산해 보세요.');
    } else {
      setText(prefix + '-next', '표에 없는 기준입니다.');
      setText(prefix + '-next-date', '');
    }

    if (r.needsEducation) {
      setText(prefix + '-education',
        '특급은 경력 요건 외에 ' + r.education.label + '(' + r.education.online + '시간 온라인 + ' +
        r.education.offline + '시간 화상 = ' + r.education.hours + '시간, ' +
        r.education.fee.toLocaleString('ko-KR') + '원) 이수를 확인하세요.');
    } else if (r.grade === '특급') {
      setText(prefix + '-education',
        '특급 등급은 인정교육 이수 대상 여부(기술자격자·등급변경·경력추가·재발급 제외 등)를 협회에 확인하세요.');
    } else {
      setText(prefix + '-education', '');
    }

    setText(prefix + '-pre', c.hasPrior
      ? '취득 전 ' + C.spanText(c.preRawDays) + ' → 50% 환산 ' + C.spanText(c.preDays)
      : '없음 (취득 후 경력만 인정)');
    setText(prefix + '-post', '취득 후 ' + C.spanText(c.postDays));
    setText(prefix + '-total', C.spanText(c.totalDays) + ' (' + Math.round(c.totalDays).toLocaleString('ko-KR') + '일)');
    setText(prefix + '-rule', c.hasPrior
      ? '취득 전 공사업무 경력은 인정 기간의 50%로 환산했습니다.'
      : '취득 전 경력이 없어 취득 후 경력 전액을 인정했습니다.');

    setHTML(prefix + '-table', rowsHTML(r));

    var note;
    if (!r.grade) {
      note = '아직 ' + (r.next ? r.next.grade : '초급') + ' 요건에 미달합니다. 공사업무 경력 시작일을 정확히 넣었는지 확인해 보세요.';
    } else if (r.next) {
      note = r.next.grade + ' 요건은 취득 후 ' + r.next.years + '년 이상입니다. 요건을 채우면 협회에 등급 변경(경력신고)을 신청해야 등급이 바뀝니다 — 자동 승급이 아닙니다.';
    } else {
      note = '이 자격·학력 기준의 최상위 등급입니다. 상위 등급(기술사 등)을 취득하면 다시 계산해 보세요.';
    }
    setText(prefix + '-note', note);

    var box2 = $(prefix + '-copy-text');
    if (box2) box2.value = copyText(r);
    return r;
  }

  function renderTech() { return renderKind('tech', 'tech'); }
  function renderSupervisor() { return renderKind('supervisor', 'supervisor'); }

  function renderAll() {
    updateHint();
    renderTech();
    renderSupervisor();
  }

  /* -------------------------------------------------------- 결과 복사 */

  function bindCopy(buttonId, boxId, statusId) {
    var btn = $(buttonId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var box = $(boxId);
      var text = box ? String(box.value || '') : '';
      if (!text) {
        setText(statusId, '복사할 결과가 없습니다.');
        return;
      }
      function fallback() {
        try {
          if (box.focus) box.focus();
          if (box.select) box.select();
          var ok = document.execCommand && document.execCommand('copy');
          setText(statusId, ok
            ? '복사됨 — 메모·채팅에 붙여넣으세요.'
            : '복사 버튼이 막혔습니다. 요약 상자를 길게 눌러 직접 복사하세요.');
        } catch (e) {
          setText(statusId, '복사 버튼이 막혔습니다. 요약 상자를 길게 눌러 직접 복사하세요.');
        }
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        try {
          var pr = navigator.clipboard.writeText(text);
          if (pr && typeof pr.then === 'function') {
            pr.then(function () { setText(statusId, '복사됨 — 메모·채팅에 붙여넣으세요.'); }, fallback);
          } else {
            setText(statusId, '복사됨 — 메모·채팅에 붙여넣으세요.');
          }
        } catch (e) {
          fallback();
        }
      } else {
        fallback();
      }
    });
  }

  /* ---------------------------------------------------------- 이벤트 연결 */

  var trackEl = $('pf-track');
  if (trackEl) {
    currentTrack = trackEl.value || 'tech';
    trackEl.addEventListener('change', function () {
      var sel = $('pf-credential');
      if (sel) chosen[currentTrack] = sel.value;
      currentTrack = trackEl.value || 'tech';
      fillCredentials(currentTrack);
      renderAll();
    });
  }

  var credEl = $('pf-credential');
  if (credEl) {
    credEl.addEventListener('change', function () {
      chosen[currentTrack] = credEl.value;
      renderAll();
    });
  }

  ['pf-acquire', 'pf-career'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('input', renderAll);
    el.addEventListener('change', renderAll);
  });

  bindCopy('tg-copy', 'tg-copy-text', 'tg-copy-status');
  bindCopy('sv-copy', 'sv-copy-text', 'sv-copy-status');

  /* ------------------------------------------------------------ 초기 렌더 */

  fillCredentials(currentTrack);
  renderAll();
  syncTabFromHash();
})();
