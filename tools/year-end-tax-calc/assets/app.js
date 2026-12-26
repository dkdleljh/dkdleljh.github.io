/*!
 * 연말정산 카드 소득공제 · 환급 계산기 (2026년 귀속) — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.YearEndTaxCalc;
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

  function fmt(n) {
    var v = Math.round(Number(n) || 0);
    var sign = v < 0 ? '-' : '';
    return sign + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function won(n) { return fmt(n) + '원'; }
  function signedWon(n) {
    var v = Math.round(Number(n) || 0);
    if (v === 0) return '0원';
    return (v > 0 ? '+' : '−') + won(Math.abs(v));
  }
  function pctInt(rate) { return Math.round((Number(rate) || 0) * 100) + '%'; }
  function pct1(rate) { return ((Number(rate) || 0) * 100).toFixed(1) + '%'; }

  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }

  /* 앱인토스 포팅 훅: 사이트에서는 window.ZenithAIT·ZenithTrack이 없으므로 아무 일도 하지 않는다. */
  var touched = { card: false, sim: false };
  function panelVisible(id) { var el = $(id); return !!(el && !el.hidden); }
  function guard(slot, panelId) { return touched[slot] === true && panelVisible(panelId); }
  function AIT(slot, title, headline, metrics) {
    try {
      if (window.ZenithAIT && window.ZenithAIT.capture) {
        window.ZenithAIT.capture({ slot: slot, title: title, headline: headline, metrics: metrics });
      }
      if (window.ZenithTrack && window.ZenithTrack.calcComplete) {
        window.ZenithTrack.calcComplete(slot);
      }
    } catch (e) { /* 저장·분석 실패는 화면에 영향을 주지 않는다 */ }
  }

  /* ------------------------------------------------------------ 입력 읽기 */

  function cardInput() {
    return {
      gross: val('pf-gross'),
      children: val('card-children'),
      credit: val('card-credit'),
      debit: val('card-debit'),
      market: val('card-market'),
      transit: val('card-transit'),
      culture: val('card-culture'),
      cultureDebit: val('card-culture-debit')
    };
  }

  function marginalRate() {
    var sel = val('card-rate');
    if (sel === 'auto' || sel === '') {
      return { auto: true };
    }
    return { rate: Number(sel), auto: false };
  }

  function simInput(cardRes) {
    return {
      gross: val('pf-gross'),
      dependents: val('sim-dependents'),
      children: val('sim-children'),
      paid: val('sim-paid'),
      rent: val('sim-rent'),
      pension: val('sim-pension'),
      irp: val('sim-irp'),
      medical: val('sim-medical'),
      medicalFamily: val('sim-medical-family'),
      premature: val('sim-premature'),
      infertility: val('sim-infertility'),
      nationalPension: val('sim-national'),
      socialInsurance: val('sim-social'),
      education: val('sim-education'),
      school: students('sim-school'),
      college: students('sim-college'),
      religious: val('sim-religious'),
      donation: val('sim-donation'),
      cardDeduction: cardRes ? cardRes.totalDeduction : 0
    };
  }

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['card', 'sim', 'guide'];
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
    tab.addEventListener('click', function () {
      if (TAB_IDS[i]) touched[TAB_IDS[i]] = true;
      selectTab(i, false);
      renderAll();
    });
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
    if (idx >= 0 && tabs[idx] && tabs[idx].getAttribute('aria-selected') !== 'true') {
      selectTab(idx, false);
    }
  }

  if (window.addEventListener) window.addEventListener('hashchange', syncTabFromHash);

  /* -------------------------------------------- 1. 카드 소득공제 · 황금비율 */

  function row3(label, value, note) {
    return '<tr><th scope="row">' + esc(label) + '</th><td data-label="금액">' + value +
      '</td><td data-label="계산 근거">' + esc(note) + '</td></tr>';
  }

  function marginalNote(res) {
    return res.thresholdGap > 0
      ? '최저사용금액까지 ' + won(res.thresholdGap) + ' 부족 — 이 구간은 어떤 수단으로 써도 소득공제가 늘지 않습니다.'
      : '';
  }

  function copyCardText(res, rate, marg, opt, fill) {
    var u = res.usage, d = res.deductions;
    var lines = [];
    lines.push('[연말정산 카드 소득공제 — 2026년 귀속]');
    lines.push('· 총급여 ' + won(res.gross) + ' · 최저사용금액(25%) ' + won(res.threshold));
    lines.push('· 사용액: 신용 ' + won(u.credit) + ' / 체크·현금 ' + won(u.debit) +
      ' / 전통시장 ' + won(u.market) + ' / 대중교통 ' + won(u.transit) +
      ' / 문화체육 ' + won(u.culture) + ' → 합계 ' + won(res.total));
    lines.push('· 공제계산: 공제가능 ' + won(d.rawSum) + ' − 최저사용금액 차감 ' + won(d.cut) +
      ' = ' + won(d.computed));
    lines.push('· 기본한도 ' + won(res.baseLimit) + ' (' + res.baseLimitLabel + ') → 기본 공제 ' +
      won(res.basicDeduction) + ' + 추가 공제 ' + won(res.extraDeduction) +
      ' (추가한도 대상 ' + won(res.extraSource) + ' · 한도 ' + won(res.extraCapMax) + ')');
    lines.push('· 최종 소득공제 ' + won(res.totalDeduction) + ' · ' + rate.note + ' · 예상 절세 ' + won(rate.saving));
    if (res.cultureReclassified) lines.push('· 문화체육은 신용·체크에 나눠 합산했습니다.');
    if (marg.best) {
      lines.push('· 다음 ' + won(marg.probe) + '은 ' + marg.best.name + '(' + pct1(marg.best.rate) +
        ')이 가장 유리 → 공제 +' + won(marg.best.gain));
    } else {
      lines.push('· ' + (res.thresholdGap > 0 ? '최저사용금액 미달 상태 — 추가 지출해도 소득공제 0원' : '추가 지출로 늘어날 소득공제 없음(한도 소진)'));
    }
    if (opt && opt.spent > 0) {
      var parts = [];
      ['market', 'transit', 'culture', 'debit', 'credit'].forEach(function (k) {
        if (opt.allocation[k] > 0) parts.push(C.BASIS.bucketNames[k] + ' ' + won(opt.allocation[k]));
      });
      lines.push('· 추가 지출 ' + won(opt.spent) + ' 배분 추천: ' + parts.join(', ') +
        ' → 소득공제 +' + won(opt.addedDeduction));
    }
    if (fill && fill.needed > 0) {
      lines.push('· 한도(' + won(fill.cap) + ')까지 채우려면 약 ' + won(fill.needed) + ' 추가 지출 필요');
    }
    lines.push('· 기준: 조세특례제한법 제126조의2 (2026년 귀속). 참고용입니다.');
    return lines.join('\n');
  }

  function renderCard() {
    var inp = cardInput();
    var res = C.cardDeduction(inp);

    var rate = marginalRate();
    rate.saving = rate.auto
      ? C.simulate(simInput(null)).determinedTax - C.simulate(simInput(res)).determinedTax
      : C.taxSaving(res.totalDeduction, rate.rate);
    rate.note = rate.auto ? '2번 탭 입력 기준 카드 공제 전후 결정세액 차이 (지방세 포함)'
      : '직접 선택한 한계세율 ' + pctInt(rate.rate) + ' × 1.1 단순 추정 (세액 한도 미적용)';
    var marg = C.marginalRates(inp, 100000);
    var extraBudget = Math.max(0, Math.round(Number(val('card-extra')) || 0));
    var opt = C.optimizeExtra(inp, extraBudget);
    var fill = C.fillToCap(inp);

    /* 판정 */
    if (res.total === 0) {
      setTag('cd-verdict', '사용액 0원', '');
    } else if (!res.eligible) {
      setTag('cd-verdict', res.thresholdGap ? '최저사용금액 미달' : '최저사용금액과 동일', 'bad');
    } else if (res.totalDeduction >= res.maxPossible) {
      setTag('cd-verdict', '한도 소진', 'good');
    } else {
      setTag('cd-verdict', '소득공제 ' + won(res.totalDeduction), 'good');
    }

    setText('cd-detail', '총급여 ' + won(res.gross) + ' · 최저사용금액(25%) ' + won(res.threshold) +
      ' → 사용액 ' + won(res.total) +
      (res.eligible ? ' (' + won(res.overThreshold) + ' 초과)' : res.thresholdGap ? ' (' + won(res.thresholdGap) + ' 부족)' : ' (최저사용금액과 동일)') +
      ' · 기본한도 ' + won(res.baseLimit) + ' (' + res.baseLimitLabel + ')');

    var next;
    if (res.total === 0) {
      next = '신용카드·체크카드·현금영수증 사용액을 입력하면 소득공제와 예상 절세액을 계산합니다.';
    } else if (!res.eligible) {
      next = res.thresholdGap ? '최저사용금액까지 ' + won(res.thresholdGap) + ' 부족합니다.'
        : '최저사용금액과 같습니다. 초과한 사용분부터 공제됩니다.';
    } else if (res.totalDeduction >= res.maxPossible) {
      next = '기본한도 ' + won(res.baseLimit) + ' + 추가한도 ' + won(fill.cap - res.baseLimit) +
        ' = 최대 ' + won(res.maxPossible) + '을 모두 채웠습니다. 더 써도 소득공제는 늘지 않습니다.';
    } else if (marg.best) {
      next = '다음 ' + won(marg.probe) + '은 ' + marg.best.name + '(' + pct1(marg.best.rate) +
        ')로 쓰면 공제 +' + won(marg.best.gain) + ' · 한도까지 남은 여지 ' + won(res.remainingToMax);
    } else {
      next = '추가 지출로 늘어날 소득공제가 없습니다 · 남은 여지 ' + won(res.remainingToMax);
    }
    setText('cd-next', next);

    setText('cd-note', rate.note + (res.cultureReclassified
      ? ' · 7천만원 초과로 문화체육 금액을 신용·체크에 나눠 합산했습니다.' : ''));

    setText('cd-threshold', won(res.threshold));
    setText('cd-total', won(res.total));
    setText('cd-deduction', won(res.totalDeduction));
    setText('cd-saving', won(rate.saving));

    /* 공제 내역 */
    var d = res.deductions, u = res.usage;
    var rows = [];
    rows.push(row3('신용카드 사용분 × 15%', won(u.credit) + ' → ' + won(d.credit),
      '신용카드사용분 = 신용카드 사용액 (' + won(u.credit) + ') × 15%'));
    rows.push(row3('체크카드·현금영수증 × 30%', won(u.debit) + ' → ' + won(d.debit),
      '직불·선불카드·현금영수증 사용분 (' + won(u.debit) + ') × 30%'));
    rows.push(row3('전통시장 × 40%', won(u.market) + ' → ' + won(d.market),
      '전통시장사용분 (' + won(u.market) + ') × 40%'));
    rows.push(row3('대중교통 × 40%', won(u.transit) + ' → ' + won(d.transit),
      '대중교통이용분 (' + won(u.transit) + ') × 40%'));
    if (res.lowIncome) {
      rows.push(row3('문화체육 × 30%', won(u.culture) + ' → ' + won(d.culture),
        '도서·신문·공연·영화·박물관·미술관·체육시설 (' + won(u.culture) + ') × 30% — 총급여 7천만원 이하만'));
    } else {
      rows.push(row3('문화체육 × 30%', '별도 구분 없음',
        '총급여 7천만원 초과자는 문화체육 별도 공제율이 없어 결제수단별(신용 15%·체크 30%)로 계산합니다'));
    }
    rows.push('<tr class="is-total"><th scope="row">합계 (공제가능 금액)</th><td data-label="금액">' + won(d.rawSum) +
      '</td><td data-label="계산 근거">①~⑤의 합계</td></tr>');
    rows.push(row3('− 최저사용금액 차감 (제6호)', '−' + won(d.cut),
      '총급여 × 25% = ' + won(res.threshold) + ' — 신용 15% → 체크·문화 30% → 전통시장·대중교통 40% 순으로 차감'));
    rows.push(row3('한도 적용 전 계산값', won(d.computed), won(d.rawSum) + ' − ' + won(d.cut)));
    rows.push(row3('기본한도', won(res.baseLimit), res.baseLimitLabel));
    rows.push(row3('기본 공제액', won(res.basicDeduction), 'min(한도 적용 전 계산값, 기본한도)'));
    rows.push(row3('추가한도 대상액', won(res.extraSource),
      '전통시장·대중교통' + (res.lowIncome ? '·문화체육' : '') + ' 공제액 합계 = ' + won(res.extraSource) +
      ' (한도 ' + won(res.extraCapMax) + ')'));
    rows.push(row3('추가 공제액', won(res.extraDeduction),
      'min(기본한도 초과분 ' + won(Math.max(0, d.computed - res.baseLimit)) + ', 추가한도 대상액 ' + won(res.extraCap) + ')'));
    rows.push('<tr class="is-total"><th scope="row">최종 소득공제액</th><td data-label="금액">' + won(res.totalDeduction) +
      '</td><td data-label="계산 근거">기본 공제 ' + won(res.basicDeduction) + ' + 추가 공제 ' + won(res.extraDeduction) + '</td></tr>');
    rows.push(row3('예상 절세액', won(rate.saving), rate.note));
    setHTML('cd-breakdown', rows.join(''));

    /* 다음 10만원 — 결제수단별 한계공제 */
    var mrows = marg.rows.map(function (r) {
      var gainText = r.excluded ? '–' : (r.gain > 0 ? '+' + won(r.gain) : '0원');
      var badge = '';
      if (marg.best && r.key === marg.best.key) badge = '<span class="badge-soft">지금 가장 유리</span>';
      var why = r.excluded
        ? '총급여 7천만원 초과 — 별도 공제율 없음'
        : (r.gain > 0 ? (res.thresholdGap ? '문턱 초과분만 공제' : '추가액 기준')
          : (res.thresholdGap ? '최저사용금액 미충족' : '추가 공제 없음'));
      return '<tr' + (marg.best && r.key === marg.best.key ? ' class="is-next"' : '') + '>' +
        '<th scope="row">' + esc(r.name) + badge + '</th>' +
        '<td data-label="공제율">' + (r.excluded ? '–' : pct1(r.rate)) + '</td>' +
        '<td data-label="' + fmt(marg.probe) + '원 추가 시 공제">' + gainText + '</td>' +
        '<td data-label="비고">' + esc(why) + '</td></tr>';
    }).join('');
    setHTML('cd-marginal', mrows);

    /* 추가 지출 배분 추천 */
    var arows = [];
    if (opt.spent > 0) {
      ['market', 'transit', 'culture', 'debit', 'credit'].forEach(function (k) {
        if (opt.allocation[k] <= 0) return;
        arows.push('<tr><th scope="row">' + esc(C.BASIS.bucketNames[k]) + '</th>' +
          '<td data-label="추천 금액">' + won(opt.allocation[k]) + '</td>' +
          '<td data-label="비중">' + pct1((opt.shares[k] || 0) / 100) + '</td>' +
          '<td data-label="공제율">' + pctInt(C.BASIS.rates[k]) + '</td></tr>');
      });
    } else {
      arows.push('<tr><th scope="row">추천 배분 없음</th><td data-label="추천 금액">–</td><td data-label="비중">–</td><td data-label="공제율">–</td></tr>');
    }
    setHTML('cd-alloc', arows.join(''));

    var allocSummary;
    if (opt.spent <= 0) {
      allocSummary = opt.capped ? '공제 한도를 모두 채웠습니다.'
        : opt.budget ? '예정액을 모두 써도 소득공제가 늘지 않습니다.'
        : '추가 지출 예정액을 입력하면 공제액 변화를 계산합니다.';
    } else {
      var parts = [];
      ['market', 'transit', 'culture', 'debit', 'credit'].forEach(function (k) {
        if (opt.allocation[k] > 0) parts.push(C.BASIS.bucketNames[k] + ' ' + won(opt.allocation[k]));
      });
      allocSummary = '추가 ' + won(opt.spent) + ' → ' + parts.join(' + ') +
        ' · 소득공제 ' + won(opt.beforeDeduction) + ' → ' + won(opt.afterDeduction) +
        ' (+' + won(opt.addedDeduction) + ')' +
        (opt.unused > 0 ? ' · 남은 ' + won(opt.unused) + '은 공제액을 늘리지 않습니다.' : '');
    }
    setText('cd-alloc-summary', allocSummary);

    setText('cd-fill', fill.needed > 0
      ? '한도(' + won(fill.cap) + ')까지 남은 공제 여지 ' + won(fill.remaining) +
        ' · 꽉 채우려면 전통시장·대중교통 등으로 약 ' + won(fill.needed) + '을 더 써야 합니다(필요한 지출일 때만).'
      : '이미 최대 한도(' + won(fill.cap) + ')를 채웠습니다.');

    setText('cd-marginal-note', marginalNote(res));

    var box = $('cd-copy-text');
    if (box) box.value = copyCardText(res, rate, marg, opt, fill);

    return {
      deduction: res.totalDeduction,
      saving: rate.saving,
      threshold: res.threshold,
      total: res.total
    };
  }

  /* -------------------------------------- 2. 세액공제 · 환급 시뮬레이터 */

  function copySimText(r) {
    var lines = [];
    lines.push('[연말정산 공제 · 환급 시뮬레이션 — 2026년 귀속]');
    lines.push('· 총급여 ' + won(r.gross) + ' · 부양가족(본인 제외) ' + r.dependents + '명 · 자녀세액공제 자녀 ' + r.children + '명');
    lines.push('· 소득공제: 근로소득공제 ' + won(r.laborDeduction) + ' + 기본공제 ' + won(r.basicDeduction) +
      ' + 국민연금 ' + won(r.nationalPension) + ' + 건강·고용보험 ' + won(r.socialInsurance) +
      ' + 신용카드 소득공제 ' + won(r.cardDeduction) + ' → 과세표준 ' + won(r.taxBase));
    lines.push('· ' + comparison(r));
    lines.push('· 산출세액 ' + won(r.grossTax) + ' − 근로소득세액공제 ' + won(r.workCredit) +
      ' − 자녀세액공제 ' + won(r.childCredit) + ' − 표준세액공제 ' + won(r.standardCredit) + ' − 기타 적용액 ' + won(r.specialApplied) +
      ' = 결정세액(국세) ' + won(r.determinedNational) + ' + 지방소득세 ' + won(r.localTax) +
      ' = ' + won(r.determinedTax));
    lines.push('· 잔여 세액 제한·표준공제 비교 전 계산액: 월세 ' + won(r.rent.credit) + ' · 연금저축·IRP ' + won(r.pension.credit) +
      ' · 의료비 ' + won(r.medical.credit) + ' · 교육비 ' + won(r.education.credit) +
      ' · 기부금 ' + won(r.donation.credit) + ' (합계 ' + won(r.specialTotal) + ')');
    if (r.hasPaid) {
      lines.push('· 기납부세액 ' + won(r.paid) + ' − 결정세액 ' + won(r.determinedTax) + ' → ' +
        (r.refund === 0 ? '정산 차액 없음' : r.refund > 0 ? '약 ' + won(r.refund) + ' 환급 예상' : '약 ' + won(-r.refund) + ' 추가납부 예상'));
    } else {
      lines.push('· 기납부세액을 입력하면 환급·추가납부를 계산합니다. 결정세액 ' + won(r.determinedTax));
    }
    lines.push('· 간이 추정치(미입력 보험료는 총급여로 추정). 실제 연말정산과 다를 수 있습니다.');
    return lines.join('\n');
  }

  function comparison(r) {
    return '특별공제 적용 시 ' + won(r.itemizedTax) + ' · 표준세액공제 적용 시 ' +
      won(r.standardTax) + ' → ' + (r.standard ? '표준세액공제' : '특별공제') + ' 적용';
  }

  function renderSim(cardRes) {
    var r = C.simulate(simInput(cardRes));

    /* 판정 */
    if (!r.hasPaid) {
      setTag('sm-verdict', '결정세액 ' + won(r.determinedTax), r.determinedTax === 0 ? 'good' : '');
    } else if (r.refund === 0) {
      setTag('sm-verdict', '정산 차액 없음', '');
    } else if (r.refund > 0) {
      setTag('sm-verdict', '약 ' + won(r.refund) + ' 환급', 'good');
    } else {
      setTag('sm-verdict', '약 ' + won(-r.refund) + ' 추가납부', 'bad');
    }

    setText('sm-detail', '총급여 ' + won(r.gross) + ' · 과세표준 ' + won(r.taxBase) +
      ' · 산출세액 ' + won(r.grossTax) + ' → 근로소득세액공제 ' + won(r.workCredit) +
      ' · 자녀세액공제 ' + won(r.childCredit) + ' · 표준세액공제 ' + won(r.standardCredit) + ' · 기타 적용액 ' + won(r.specialApplied) +
      ' → 결정세액 ' + won(r.determinedTax) + ' (국세 ' + won(r.determinedNational) +
      ' + 지방소득세 ' + won(r.localTax) + ')');

    if (r.hasPaid) {
      setText('sm-next', '기납부세액 ' + won(r.paid) + ' − 결정세액 ' + won(r.determinedTax) + ' = ' +
        (r.refund === 0 ? '정산 차액 없음' : r.refund > 0 ? '약 ' + won(r.refund) + ' 환급' : '약 ' + won(-r.refund) + ' 추가납부') +
        (r.specialClipped > 0 ? ' · 세액공제 ' + won(r.specialClipped) + '은 결정세액을 넘어 반영되지 않았습니다.' : ''));
    } else {
      setText('sm-next', '기납부세액(급여명세서의 소득세 + 지방소득세 합계)을 입력하면 예상 환급·추가납부를 계산합니다.');
    }

    setText('sm-note', comparison(r) + ' · 미입력 보험료는 추정합니다. 보장성보험·주택자금 등은 제외한 간이 계산입니다.');

    setText('sm-determined', won(r.determinedTax));
    setText('sm-refund', r.hasPaid
      ? (r.refund === 0 ? '정산 차액 없음' : r.refund > 0 ? '+' + won(r.refund) + ' 환급' : '−' + won(-r.refund) + ' 추가납부')
      : '기납부 입력');
    setText('sm-credits', won(r.specialApplied));

    /* 세액공제 내역 */
    var rows = [];
    rows.push(creditRow('월세 세액공제', r.rent.base,
      r.rent.eligible ? pctInt(r.rent.rate) : '대상 아님',
      won(r.rent.base) + ' × ' + (r.rent.eligible ? pctInt(r.rent.rate) : '–'),
      r.rent.credit,
      r.rent.eligible ? '연 1,000만원 한도 · 총급여 5,500만원 이하 17% / 5,500만원 초과~8,000만원 이하 15%'
        : '총급여 8,000만원 초과 — 대상 아님'));
    rows.push(creditRow('연금저축·IRP 세액공제', r.pension.eligible,
      pctInt(r.pension.rate), '인정 ' + won(r.pension.eligible) + ' (연금저축 600만 + IRP 합산 900만 한도)',
      r.pension.credit, '총급여 5,500만원 이하 15% / 초과 12% · 지방세 포함 ' + pct1(r.pension.rate * 1.1)));
    rows.push(creditRow('의료비 세액공제', r.medical.base, '15% / 20% / 30%',
      '일반 ' + won(r.medical.normal) + ' · 미숙아 등 ' + won(r.medical.premature) + ' · 난임 ' + won(r.medical.infertility),
      r.medical.credit, '총급여 3% ' + won(r.medical.threshold) + ' 차감 · 일반 부양가족 연 700만원 한도'));
    rows.push(creditRow('교육비 세액공제', r.education.base, '15%', '입력 ' + won(r.education.input) + ' 중 학생별 한도 적용',
      r.education.credit, '1명당 취학 전·초중고 300만원 / 대학 900만원 한도'));
    rows.push(creditRow('일반기부금 세액공제', r.donation.base, '15% / 30%',
      '1,000만원 이하 ' + won(r.donation.low) + ' · 초과 ' + won(r.donation.high),
      r.donation.credit, '해당 기부 유형 한도 ' + won(r.donation.cap)));
    rows.push('<tr class="is-total"><th scope="row">항목별 계산액 합계</th><td data-label="대상금액">–</td>' +
      '<td data-label="공제율">–</td><td data-label="계산">–</td>' +
      '<td data-label="세액공제액">' + won(r.specialTotal) + '</td>' +
      '<td data-label="근거">' + (r.standard ? '표준 선택으로 연금계좌만 반영 ' : '남은 세액 내 반영 ') + won(r.specialApplied) + '</td></tr>');
    setHTML('sm-credit-table', rows.join(''));

    /* 세액 계산 흐름 */
    var flow = [];
    flow.push(row3('총급여액', won(r.gross), '비과세 소득을 제외한 근로소득 (원천징수영수증의 총급여)'));
    flow.push(row3('− 근로소득공제', '−' + won(r.laborDeduction), '소득세법 제47조 (한도 2,000만원)'));
    flow.push(row3('− 기본공제', '−' + won(r.basicDeduction), '150만원 × (본인 1명 + 부양가족 ' + r.dependents + '명)'));
    flow.push(row3('− 국민연금보험료 공제', '−' + won(r.nationalPension), r.pensionEstimated ? '상·하반기 기준소득월액 × 4.75% 추정' : '실제 입력액'));
    flow.push(row3('− 건강·장기요양·고용보험료', '−' + won(r.socialInsurance), r.standard ? '표준세액공제 선택으로 제외' : r.socialEstimated ? '총급여 × 4.9674% 추정' : '실제 입력액'));
    flow.push(row3('− 신용카드 등 소득공제', '−' + won(r.cardDeduction), '1번 탭의 현재 입력값으로 계산한 소득공제액'));
    flow.push(row3('과세표준', won(r.taxBase), '총급여 − 소득공제 합계'));
    flow.push(row3('산출세액', won(r.grossTax), '과세표준 × 세율(6~45% 누진) − 누진공제 · 원 미만 버림'));
    flow.push(row3('− 근로소득세액공제', '−' + won(r.workCredit), '산출세액의 55%(130만원 초과분 30%) · 총급여별 한도 적용'));
    flow.push(row3('− 자녀세액공제', '−' + won(r.childCredit), '대상 자녀·손자녀 ' + r.children + '명 기준 (1명 25만·2명 55만·3명 이상 +40만/명)'));
    flow.push(row3('− 표준세액공제', '−' + won(r.standardCredit), comparison(r)));
    flow.push(row3(r.standard ? '− 연금계좌 세액공제' : '− 월세·연금·의료·교육·기부', '−' + won(r.specialApplied), '계산액 ' + won(r.standard ? r.pension.credit : r.specialTotal) + ' 중 남은 세액 내 반영'));
    flow.push('<tr class="is-total"><th scope="row">결정세액 (국세)</th><td data-label="금액">' + won(r.determinedNational) +
      '</td><td data-label="계산 근거">산출세액 − 근로소득세액공제 − 자녀세액공제 − 세액공제</td></tr>');
    flow.push(row3('+ 지방소득세', '+' + won(r.localTax), '결정세액(국세) × 10%'));
    flow.push('<tr class="is-total"><th scope="row">결정세액 합계</th><td data-label="금액">' + won(r.determinedTax) +
      '</td><td data-label="계산 근거">국세 + 지방소득세</td></tr>');
    if (r.hasPaid) {
      flow.push(row3('기납부세액', won(r.paid), '급여명세서에서 미리 뗀 소득세 + 지방소득세 합계'));
      flow.push('<tr class="is-total"><th scope="row">예상 ' + (r.refund === 0 ? '정산 차액 없음' : r.refund > 0 ? '환급액' : '추가납부액') + '</th><td data-label="금액">' +
        won(Math.abs(r.refund)) + '</td><td data-label="계산 근거">기납부세액 − 결정세액 합계</td></tr>');
    }
    setHTML('sm-flow', flow.join(''));

    var box = $('sm-copy-text');
    if (box) box.value = copySimText(r);

    return { determined: r.determinedTax, refund: r.refund, credits: r.specialApplied };
  }

  function creditRow(label, base, rateLabel, calc, credit, note) {
    return '<tr><th scope="row">' + esc(label) + '</th>' +
      '<td data-label="대상금액">' + won(base) + '</td>' +
      '<td data-label="공제율">' + esc(rateLabel) + '</td>' +
      '<td data-label="계산">' + esc(calc) + '</td>' +
      '<td data-label="세액공제액"><b>' + won(credit) + '</b></td>' +
      '<td data-label="근거">' + esc(note) + '</td></tr>';
  }

  /* ------------------------------------------ 3. 한도표 · 체크리스트 */

  var CHK_KEY = 'zenith_year_end_tax_checklist_2026';

  function chkBoxes() {
    try {
      return [].slice.call(document.querySelectorAll('.chk-item'));
    } catch (e) { return []; }
  }

  function readChecklist() {
    try {
      if (typeof localStorage === 'undefined') return {};
      var raw = localStorage.getItem(CHK_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) { return {}; }
  }

  function writeChecklist(obj) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(CHK_KEY, JSON.stringify(obj));
    } catch (e) { /* 저장이 막힌 환경에서도 체크는 화면에 남습니다 */ }
  }

  function updateChecklistProgress() {
    var boxes = chkBoxes();
    if (!boxes.length) return;
    var done = boxes.filter(function (b) { return !!b.checked; }).length;
    var pct = Math.round(done / boxes.length * 100);
    setText('chk-progress', done + ' / ' + boxes.length + ' 완료 (' + pct + '%)');
    var bar = $('chk-bar');
    if (bar && bar.style) bar.style.width = pct + '%';
  }

  function initChecklist() {
    var boxes = chkBoxes();
    if (!boxes.length) { updateChecklistProgress(); return; }
    var saved = readChecklist();
    boxes.forEach(function (box) {
      if (saved[box.id]) box.checked = true;
      box.addEventListener('change', function () {
        var state = readChecklist();
        if (box.checked) state[box.id] = true; else delete state[box.id];
        writeChecklist(state);
        updateChecklistProgress();
      });
    });
    updateChecklistProgress();
    var reset = $('chk-reset');
    if (reset) {
      reset.addEventListener('click', function () {
        boxes.forEach(function (b) { b.checked = false; });
        writeChecklist({});
        updateChecklistProgress();
      });
    }
  }

  /* ------------------------------------------------------------ 전체 렌더 */

  function renderAll() {
    var split = Number(val('pf-gross')) > C.BASIS.grossLimit && Number(val('card-culture')) > 0;
    $('culture-split').hidden = !split;
    $('card-culture-debit').disabled = !split;
    $('card-culture-debit').required = split;
    var common = fieldError(['pf-gross'].concat(CARD_FIELDS));
    if (split && val('card-culture-debit') === '' && !$('card-culture-debit').validity.badInput) {
      common = '문화체육 중 체크·현금 결제액을 입력하세요. 전액 신용카드라면 0원을 입력하세요.';
    }
    if (!common && split && Number(val('card-culture-debit')) > Number(val('card-culture'))) {
      common = '문화체육 중 체크·현금 결제액은 문화체육 총액 이하여야 합니다.';
    }
    var simError = fieldError(SIM_FIELDS);
    if (!simError && Number(val('sim-children')) > Number(val('sim-dependents'))) {
      simError = '세액공제 대상 자녀·손자녀를 기본공제 인원에도 포함하세요.';
    }
    if (!$('pf-gross').value && !$('pf-gross').validity.badInput) {
      common = '총급여를 입력하거나 예시를 불러오세요.';
    }
    var auto = val('card-rate') === 'auto';
    var cardError = common || (auto && simError ? '2번 탭 확인 · ' + simError : '');
    var refundError = common ? '총급여와 1번 탭 확인 · ' + common : simError;
    showError('cd', cardError);
    showError('sm', refundError);
    var card = !cardError && renderCard();
    var sim = !refundError && renderSim(C.cardDeduction(cardInput()));

    if (card && guard('card', 'panel-card')) {
      AIT('card', '카드 소득공제·황금비율', '소득공제 ' + won(card.deduction), [
        { label: '예상 소득공제', value: card.deduction, format: 'won', better: 'higher' },
        { label: '예상 절세', value: card.saving, format: 'won', better: 'higher' }
      ]);
    }
    if (sim && guard('sim', 'panel-sim')) {
      AIT('sim', '공제·환급 시뮬레이터', '결정세액 ' + won(sim.determined), [
        { label: '결정세액(국세+지방세)', value: sim.determined, format: 'won', better: 'lower' },
        { label: '세액공제 합계', value: sim.credits, format: 'won', better: 'higher' }
      ]);
    }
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

  var CARD_FIELDS = ['card-children', 'card-credit', 'card-debit', 'card-market',
    'card-transit', 'card-culture', 'card-culture-debit', 'card-rate', 'card-extra'];
  var SIM_FIELDS = ['sim-dependents', 'sim-children', 'sim-paid', 'sim-rent',
    'sim-medical-family', 'sim-premature', 'sim-infertility', 'sim-national', 'sim-social',
    'sim-school', 'sim-college', 'sim-religious', 'sim-pension', 'sim-irp', 'sim-medical', 'sim-education', 'sim-donation'];

  function students(id) {
    var text = val(id).trim();
    return text ? text.split(/\s+/) : [];
  }

  function fieldError(ids) {
    for (var i = 0; i < ids.length; i++) {
      var el = $(ids[i]);
      if (el.disabled) continue;
      if (el.type === 'text' && students(el.id).some(function (amount) {
        return !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(amount) || Number(amount.replace(/,/g, '')) > 2000000000;
      })) return '교육비는 학생별 원 단위 금액을 공백으로 구분하세요. 1명당 최대 20억원입니다.';
      if (el.type === 'number' && (!el.validity.valid || (el.value && !/^\d+$/.test(el.value)))) {
        return el.labels[0].textContent + ' · ' + fmt(el.min) + ' 이상 ' + fmt(el.max) + ' 이하의 정수를 입력하세요.';
      }
    }
    return '';
  }

  function showError(prefix, message) {
    setText(prefix + '-error', message);
    $(prefix + '-error').hidden = !message;
    $(prefix + '-results').hidden = !!message;
    if (message) $(prefix + '-copy-text').value = '';
    setText(prefix + '-copy-status', '');
  }

  function loadValues(sample) {
    ['pf-gross'].concat(CARD_FIELDS, SIM_FIELDS).forEach(function (id) {
      var el = $(id);
      if (el.tagName === 'SELECT') el.selectedIndex = 0;
      else el.value = sample ? el.dataset.sample || '' : '';
    });
    setText('sample-note', sample ? '두 탭에 예시 금액이 들어 있습니다. 실제 계산 전 입력 초기화를 누르세요.'
      : '두 탭의 입력값을 지웠습니다. 체크리스트는 유지됩니다.');
    touched.card = touched.sim = false;
    renderAll();
  }
  $('sample').addEventListener('click', function () { loadValues(true); });
  $('clear').addEventListener('click', function () { loadValues(false); });

  function bindFields(ids, slot) {
    ids.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var on = function () { touched[slot] = true; renderAll(); };
      el.addEventListener('input', on);
      el.addEventListener('change', on);
    });
  }

  var pfGross = $('pf-gross');
  if (pfGross) {
    var onGross = function () { touched.card = true; touched.sim = true; renderAll(); };
    pfGross.addEventListener('input', onGross);
    pfGross.addEventListener('change', onGross);
  }

  bindFields(CARD_FIELDS, 'card');
  bindFields(SIM_FIELDS, 'sim');

  bindCopy('cd-copy', 'cd-copy-text', 'cd-copy-status');
  bindCopy('sm-copy', 'sm-copy-text', 'sm-copy-status');

  /* ------------------------------------------------------------ 초기 렌더 */

  renderAll();
  initChecklist();
  syncTabFromHash();
})();
