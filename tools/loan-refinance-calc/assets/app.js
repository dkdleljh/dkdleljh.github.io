/*!
 * 대출 갈아타기 · 중도상환수수료 손익분기 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.LoanRefinanceCalc;
  if (!C) { return; }

  function $(id) { return document.getElementById(id); }

  function numFrom(el) {
    if (!el) return 0;
    return Number(String(el.value).replace(/[^\d.\-]/g, '')) || 0;
  }

  function n0(v) { return Math.round(v).toLocaleString('ko-KR'); }
  function won(v) { return n0(v) + '원'; }
  function signed(v) {
    if (!v) return '0원';
    return (v > 0 ? '+' : '−') + won(Math.abs(v));
  }
  function pct2(v) { return (Math.round(v * 100) / 100).toFixed(2) + '%'; }
  function pct1(v) { return (Math.round(v * 10) / 10).toFixed(1) + '%p'; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function setText(el, text) { if (el) el.textContent = text; }
  function setHTML(el, html) { if (el) el.innerHTML = html; }
  function setClass(el, cls) { if (el) el.className = cls; }

  function monthsText(m) {
    var n = Math.round(m);
    if (n < 12) return n + '개월';
    var y = Math.floor(n / 12), r = n % 12;
    return r ? y + '년 ' + r + '개월' : y + '년';
  }

  var today = new Date();
  var TODAY = C.fmtDate(new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())));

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

  var TAB_IDS = ['switch', 'delta', 'partial'];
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
    var h = String(location.hash || '').replace('#', '');
    var idx = TAB_IDS.indexOf(h);
    if (idx > 0 && tabs[idx] && tabs[idx].getAttribute('aria-selected') !== 'true') {
      selectTab(idx, false);
    }
  }

  if (window.addEventListener) window.addEventListener('hashchange', syncTabFromHash);

  /* ------------------------------------------------------------ 입력 읽기 */

  function baseOptions() {
    var startDate = C.toDate($('lr-start') ? $('lr-start').value : '');
    var elapsed = startDate ? Math.max(0, C.dayDiff(startDate, C.toDate(TODAY))) : 0;
    var years = Math.max(0, numFrom($('lr-term-years')));
    return {
      balance: numFrom($('lr-balance')),
      months: numFrom($('lr-months')),
      method: $('lr-method') ? $('lr-method').value : 'equal',
      oldRate: numFrom($('lr-old-rate')),
      newRate: numFrom($('lr-new-rate')),
      feeRate: numFrom($('lr-fee-rate')),
      termDays: Math.round(years * C.DAYS_PER_YEAR),
      elapsedDays: elapsed,
      exemptionMonths: $('lr-exemption') ? numFrom($('lr-exemption')) : C.LAW_EXEMPT_MONTHS,
      includeStamp: $('lr-stamp') ? $('lr-stamp').checked !== false : true,
      extraCosts: numFrom($('lr-extra'))
    };
  }

  /* -------------------------------------------------------------- 결과 표시 */

  var lastRefi = null;

  function verdictInfo(r, o) {
    if (!(o.newRate < o.oldRate)) {
      return {
        cls: 'is-same',
        title: '갈아탈 금리가 낮지 않습니다',
        sub: '새 금리가 기존 금리와 같거나 높으면 이자 절감이 없어 손익분기가 생기지 않습니다.'
      };
    }
    if (r.interestSaving <= 0) {
      return {
        cls: 'is-same',
        title: '이자 절감이 없습니다',
        sub: '남은 기간과 상환 방식에서 두 금리의 이자 차이가 나지 않습니다.'
      };
    }
    if (r.verdict === 'tie') {
      return {
        cls: 'is-same',
        title: '차이가 거의 없습니다',
        sub: '만기까지 순손익이 ' + won(r.net) + '입니다. 수수료율과 부대비용을 다시 확인해 보세요.'
      };
    }
    if (r.breakEven === null) {
      return {
        cls: 'is-bad',
        title: '남은 기간 안에 본전을 못 넘습니다',
        sub: '만기(' + monthsText(r.months) + ')까지 이자 ' + won(r.interestSaving) + '을 아끼지만 비용이 ' + won(r.costs) + '이라 순손실 ' + won(Math.abs(r.net)) + '입니다.'
      };
    }
    var title, cls;
    if (r.verdict === 'switch-strong') {
      title = '갈아타기 유리 — ' + r.breakEven + '개월이면 본전';
      cls = 'is-good';
    } else if (r.verdict === 'switch') {
      title = '갈아타기 유리 — ' + r.breakEven + '개월이면 본전';
      cls = 'is-good';
    } else {
      title = '본전은 넘지만 ' + r.breakEven + '개월 걸립니다';
      cls = 'is-same';
    }
    return {
      cls: cls,
      title: title,
      sub: '만기(' + monthsText(r.months) + ')까지 이자 ' + won(r.interestSaving) + ' 절감, 수수료·부대비용 ' + won(r.costs) + ' 차감 후 순이익 ' + won(r.net) + '.'
    };
  }

  function renderVerdict(r, o) {
    var info = verdictInfo(r, o);
    setClass($('lr-verdict'), 'verdict ' + info.cls);
    setText($('lr-verdict-title'), info.title);
    setText($('lr-verdict-sub'), info.sub);
  }

  function renderStats(r, o) {
    var method = o.method || 'equal';
    setText($('lr-monthly'), r.monthlyDiff ? signed(-r.monthlyDiff) : '변화 없음');
    setText($('lr-monthly-note'),
      (method === 'bullet' ? '매달 이자 ' : (method === 'principal' ? '첫 달 ' : '매달 ')) +
      won(r.old.monthlyPayment) + ' → ' + won(r.new.monthlyPayment));

    setText($('lr-interest'), r.interestSaving > 0 ? won(r.interestSaving) : signed(r.interestSaving));
    setText($('lr-interest-note'), '남은 ' + monthsText(r.months) + ' 합계');

    setText($('lr-cost'), won(r.costs));
    setText($('lr-cost-note'),
      '수수료 ' + n0(r.fee.amount) + ' + 인지세 ' + n0(r.stampTax) + ' + 기타 ' + n0(r.extraCosts));

    if (r.breakEven) {
      setText($('lr-breakeven'), r.breakEven + '개월');
      setText($('lr-breakeven-note'), '이후부터 순이익');
    } else if (r.interestSaving > 0) {
      setText($('lr-breakeven'), '본전 없음');
      setText($('lr-breakeven-note'), '남은 기간 안에 회수 못 함');
    } else {
      setText($('lr-breakeven'), '–');
      setText($('lr-breakeven-note'), '이자 절감 없음');
    }
  }

  function cell(text, cls) {
    return '<td' + (cls ? ' class="' + cls + '"' : '') + '>' + text + '</td>';
  }

  function renderCompare(r, o) {
    var method = o.method || 'equal';
    var monthlyLabel = method === 'bullet' ? '매달 내는 이자' :
      (method === 'principal' ? '첫 달 상환액' : '월 상환액');
    var rows = [];

    rows.push('<tr><th scope="row">' + monthlyLabel + '</th>' +
      cell(won(r.old.monthlyPayment)) + cell(won(r.new.monthlyPayment)) +
      cell(r.monthlyDiff ? signed(-r.monthlyDiff) : '0원', r.monthlyDiff > 0 ? 'is-plus' : (r.monthlyDiff < 0 ? 'is-minus' : '')) + '</tr>');

    rows.push('<tr><th scope="row">남은 기간 총 이자</th>' +
      cell(won(r.old.totalInterest)) + cell(won(r.new.totalInterest)) +
      cell(signed(r.new.totalInterest - r.old.totalInterest), r.interestSaving > 0 ? 'is-plus' : '') + '</tr>');

    rows.push('<tr><th scope="row">중도상환수수료</th>' +
      cell('–', 'is-empty') + cell('–', 'is-empty') +
      cell('+' + won(r.fee.amount)) + '</tr>');

    rows.push('<tr><th scope="row">부대비용 (인지세+기타)</th>' +
      cell('–', 'is-empty') + cell('–', 'is-empty') +
      cell('+' + won(r.stampTax + r.extraCosts)) + '</tr>');

    rows.push('<tr><th scope="row">비용 합계</th>' +
      cell('–', 'is-empty') + cell('–', 'is-empty') +
      cell('+' + won(r.costs)) + '</tr>');

    [12, 24].forEach(function (m) {
      if (m > r.months) return;
      var p = r.points[m - 1];
      rows.push('<tr><th scope="row">' + monthsText(m) + ' 누적 이자</th>' +
        cell(won(r.oldCum[m - 1])) +
        cell(won(r.newCum[m - 1])) +
        cell(signed(-p.saved), 'is-plus') + '</tr>');
    });

    rows.push('<tr class="is-total"><th scope="row">만기 순이익</th>' +
      cell('–', 'is-empty') + cell('–', 'is-empty') +
      cell(signed(r.net), r.net > 0 ? 'is-plus' : (r.net < 0 ? 'is-minus' : '')) + '</tr>');

    setHTML($('lr-table'), rows.join(''));
  }

  function renderCumulative(r) {
    var entries = [];
    [12, 24, 36].forEach(function (m) {
      if (m < r.months) entries.push({ month: m, kind: 'mark' });
    });
    if (r.breakEven) {
      entries = entries.filter(function (e) { return e.month !== r.breakEven; });
      entries.push({ month: r.breakEven, kind: 'break' });
    }
    entries.push({ month: r.months, kind: 'maturity' });
    entries.sort(function (a, b) { return a.month - b.month; });

    var rows = [];
    entries.forEach(function (e) {
      var p = r.points[e.month - 1];
      var netClass = p.net > 0 ? 'is-plus' : (p.net < 0 ? 'is-minus' : 'is-empty');
      var known = p.net >= 0;
      var label, cls, judge, judgeCls;
      if (e.kind === 'maturity') {
        label = '만기 (' + monthsText(e.month) + ')';
        cls = 'is-total';
        judge = known ? '순이익' : '순손실';
        judgeCls = known ? 'is-plus' : 'is-minus';
      } else if (e.kind === 'break') {
        label = '손익분기 ' + e.month + '개월';
        cls = 'is-breakpoint';
        judge = '본전';
        judgeCls = 'is-plus';
      } else {
        label = monthsText(e.month);
        cls = '';
        judge = known ? '회수' : '미회수';
        judgeCls = known ? 'is-plus' : 'is-empty';
      }
      rows.push('<tr' + (cls ? ' class="' + cls + '"' : '') + '><th scope="row">' + label + '</th>' +
        cell(won(p.saved)) + cell(signed(p.net), netClass) +
        cell(judge, judgeCls) + '</tr>');
    });

    setHTML($('lr-cum-table'), rows.join(''));
  }

  function renderFeeNote(r, o) {
    var f = r.fee;
    var text;
    if (!f.charged) {
      text = '수수료율 ' + pct2(o.feeRate) + ' · ' + (f.reason || '부과 대상 아님') + ' → 중도상환수수료 0원.';
      if (f.elapsedDays) text += ' 대출 실행일로부터 ' + n0(f.elapsedDays) + '일 지났습니다.';
    } else {
      text = '중도상환원금 ' + won(r.balance) + ' × 수수료율 ' + pct2(f.rate) +
        ' × (잔존 ' + n0(f.remainingDays) + '일 ÷ 산정기간 ' + n0(f.effectiveDays) + '일) = ' + won(f.amount) + '. ' +
        '대출 실행일로부터 ' + n0(f.elapsedDays) + '일 지났고, 수수료 부과기간은 ' +
        (o.exemptionMonths ? monthsText(o.exemptionMonths) : '전 기간') + '입니다.';
    }
    if (r.stampTax) {
      text += ' 인지세는 차주 부담분 ' + won(r.stampTax) + '을 넣었습니다.';
    }
    setText($('lr-fee-detail'), text);
  }

  function renderBreakEvenNote(r) {
    var text;
    if (r.breakEven) {
      var p = r.points[r.breakEven - 1];
      text = '수수료·부대비용 ' + won(r.costs) + '을 ' + r.breakEven + '개월째 누적 이자 절감(' + won(p.saved) + ')으로 회수합니다. ' +
        '그 전에 다시 갈아타면 수수료를 두 번 내게 되고, 그 뒤부터는 매달 아낀 이자가 그대로 남습니다.';
    } else if (r.interestSaving > 0) {
      text = '남은 ' + monthsText(r.months) + ' 동안 누적 이자 절감은 ' + won(r.interestSaving) + '인데 비용이 ' + won(r.costs) + '이라 회수하지 못합니다. ' +
        '금리를 더 낮출 수 있는지, 부대비용을 줄일 수 있는지 확인해 보세요.';
    } else {
      text = '두 금리의 이자 차이가 없어 회수할 절감액이 없습니다.';
    }
    setText($('lr-breakeven-detail'), text);
  }

  /* -------------------------------------------------- 금리 인하폭별 표·막대 */

  function renderDelta(o) {
    var rows = C.deltaSimulation(o);
    var html = [];
    var bars = [];
    var maxBe = 0;
    rows.forEach(function (row) { if (row.breakEven) maxBe = Math.max(maxBe, row.breakEven); });
    var scale = Math.max(12, Math.min(60, maxBe || 12));

    rows.forEach(function (row) {
      var beText = row.breakEven ? row.breakEven + '개월' : '본전 없음';
      var beClass = row.breakEven ? (row.breakEven <= 12 ? 'is-plus' : (row.breakEven <= 24 ? '' : 'is-minus')) : 'is-minus';
      html.push('<tr><th scope="row">' + pct1(row.delta) + '</th>' +
        cell(pct2(row.newRate)) +
        cell(signed(-row.monthlyDiff), row.monthlyDiff > 0 ? 'is-plus' : (row.monthlyDiff < 0 ? 'is-minus' : '')) +
        cell(row.interestSaving > 0 ? won(row.interestSaving) : signed(row.interestSaving), row.interestSaving > 0 ? 'is-plus' : (row.interestSaving < 0 ? 'is-minus' : '')) +
        cell(beText, beClass) +
        cell(signed(row.net), row.net > 0 ? 'is-plus' : (row.net < 0 ? 'is-minus' : '')) + '</tr>');

      var width = row.breakEven ? Math.max(6, Math.min(100, row.breakEven / scale * 100)) : 100;
      var barClass = row.breakEven ? (row.breakEven <= 12 ? 'bar-good' : (row.breakEven <= 24 ? 'bar-slow' : 'bar-bad')) : 'bar-bad';
      bars.push('<div class="bar-row wide"><div class="bar-label">' + pct1(row.delta) + '</div>' +
        '<div class="bar"><i class="' + barClass + '" style="width:' + width.toFixed(1) + '%"></i></div>' +
        '<div class="bar-val">' + beText + '</div></div>');
    });

    setHTML($('lr-delta-table'), html.join(''));
    setHTML($('lr-delta-bars'), bars.join(''));

    function pick(delta) {
      for (var k = 0; k < rows.length; k++) if (Math.abs(rows[k].delta - delta) < 0.001) return rows[k];
      return null;
    }
    var r05 = pick(0.5), r10 = pick(1.0), r03 = pick(0.3);
    var text = '이 잔액·기간에서는 ';
    if (r03) text += '0.3%p 인하 시 ' + (r03.breakEven ? r03.breakEven + '개월' : '남은 기간 안에 본전 없음') + ', ';
    if (r05) text += '0.5%p 인하 시 ' + (r05.breakEven ? r05.breakEven + '개월' : '남은 기간 안에 본전 없음') + ', ';
    if (r10) text += '1.0%p 인하 시 ' + (r10.breakEven ? r10.breakEven + '개월' : '남은 기간 안에 본전 없음');
    text += '입니다. 0.3%p 차이는 잔액이 적거나 남은 기간이 짧으면 본전을 못 넘는 경우가 많습니다.';
    setText($('lr-delta-note'), text);
  }

  /* --------------------------------------------- 일부 상환 vs 대환 표 */

  function renderPartial(o) {
    var cash = numFrom($('lr-cash'));
    var result = C.partialVsRefinance({
      balance: o.balance,
      months: o.months,
      method: o.method,
      oldRate: o.oldRate,
      newRate: o.newRate,
      feeRate: o.feeRate,
      termDays: o.termDays,
      elapsedDays: o.elapsedDays,
      exemptionMonths: o.exemptionMonths,
      includeStamp: o.includeStamp,
      extraCosts: o.extraCosts,
      cash: cash
    });

    var rows = [];
    var bestRow = result.rows[0];
    result.rows.forEach(function (row) {
      if (row.net > bestRow.net) bestRow = row;
      var cls = row.key === result.best ? ' class="is-breakpoint"' : '';
      rows.push('<tr' + cls + '><th scope="row">' + esc(row.label) + '</th>' +
        cell(won(row.monthlyPayment)) +
        cell(won(row.totalInterest)) +
        cell(row.saving > 0 ? won(row.saving) : '0원', row.saving > 0 ? 'is-plus' : '') +
        cell(row.cost ? '+' + won(row.cost) : '0원') +
        cell(signed(row.net), row.net > 0 ? 'is-plus' : (row.net < 0 ? 'is-minus' : '')) + '</tr>');
    });
    setHTML($('lr-partial-table'), rows.join(''));

    var cls = bestRow.net > 0 ? 'is-good' : 'is-same';
    setClass($('lr-partial-verdict'), 'verdict ' + cls);
    setText($('lr-partial-title'), bestRow.net > 0 ? bestRow.label + '이 가장 유리합니다' : '세 방법 모두 이득이 없습니다');
    setText($('lr-partial-sub'),
      '여유자금 ' + won(cash) + ' · ' + bestRow.label + '의 순이익 ' + won(bestRow.net) +
      ' (이자 절감 ' + won(bestRow.saving) + ' − 비용 ' + won(bestRow.cost) + ')');

    var note;
    if (!cash) {
      note = '여유자금이 0원이면 일부 상환안이 계산되지 않습니다. 지금 갚을 수 있는 금액을 넣어 보세요.';
    } else if (bestRow.net <= 0) {
      note = '이 조건에서는 어느 방법도 수수료·부대비용을 회수하지 못합니다. 금리 차이가 더 크거나 비용이 낮아야 합니다.';
    } else {
      note = '이 조건에서는 "' + bestRow.label + '"이 가장 유리합니다. 순이익 ' + won(bestRow.net) + '으로, ' +
        '지금 그대로 두는 경우보다 ' + won(bestRow.net) + '을 아낍니다. ' +
        '일부 상환은 갚은 금액에만 수수료가 붙고, 전액 대환은 남은 잔액 전체에 금리 차이가 적용된다는 점을 기억하세요.';
    }
    setText($('lr-partial-note'), note);
  }

  /* ---------------------------------------------------------------- 렌더 */

  function render() {
    var o = baseOptions();
    var r = C.refinance(o);
    lastRefi = { r: r, o: o };
    renderVerdict(r, o);
    renderStats(r, o);
    renderCompare(r, o);
    renderCumulative(r);
    renderFeeNote(r, o);
    renderBreakEvenNote(r);
    renderDelta(o);
    renderPartial(o);
  }

  /* -------------------------------------------------------------- 복사 */

  function buildCopyText() {
    if (!lastRefi) return '';
    var r = lastRefi.r, o = lastRefi.o;
    var lines = [
      '[대출 갈아타기 손익분기]',
      '잔액 ' + won(r.balance) + ' · 남은 ' + monthsText(r.months) + ' · ' + (o.method === 'principal' ? '원금균등' : (o.method === 'bullet' ? '만기일시' : '원리금균등')),
      '금리 ' + pct2(o.oldRate) + ' → ' + pct2(o.newRate) + ' (수수료율 ' + pct2(o.feeRate) + ')',
      '월 상환액 ' + won(r.old.monthlyPayment) + ' → ' + won(r.new.monthlyPayment),
      '남은 기간 이자 절감 ' + won(r.interestSaving),
      '중도상환수수료 ' + won(r.fee.amount) + ' + 인지세 ' + won(r.stampTax) + ' + 기타 ' + won(r.extraCosts) + ' = ' + won(r.costs),
      '손익분기 ' + (r.breakEven ? r.breakEven + '개월' : (r.interestSaving > 0 ? '남은 기간 안에 없음' : '–')),
      '만기 순이익 ' + won(r.net),
      'https://dkdleljh.github.io/tools/loan-refinance-calc/'
    ];
    return lines.join('\n');
  }

  function copySummary(btn) {
    var text = buildCopyText();
    var old = btn ? btn.textContent : '';
    function done() {
      if (!btn) return;
      btn.textContent = '복사됨';
      if (typeof setTimeout === 'function') {
        setTimeout(function () { btn.textContent = old; }, 1600);
      }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () {});
        return;
      }
    } catch (e) { /* 아래 fallback */ }
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      done();
    } catch (e) { /* 복사를 지원하지 않는 환경 */ }
  }

  /* -------------------------------------------------------------- 초기화 */

  var DEFAULTS = {
    'lr-balance': '300,000,000',
    'lr-months': '300',
    'lr-method': 'equal',
    'lr-old-rate': '4.80',
    'lr-new-rate': '3.90',
    'lr-fee-preset': 'bank-mortgage-fixed',
    'lr-fee-rate': '0.56',
    'lr-start': '2025-06-10',
    'lr-term-years': '30',
    'lr-exemption': '36',
    'lr-extra': '400,000',
    'lr-cash': '30,000,000'
  };

  function resetAll() {
    Object.keys(DEFAULTS).forEach(function (id) {
      var el = $(id);
      if (el) el.value = DEFAULTS[id];
    });
    if ($('lr-stamp')) $('lr-stamp').checked = true;
    render();
  }

  /* -------------------------------------------------------------- 이벤트 */

  var inputs = [].slice.call(document.querySelectorAll('#panel-switch input, #panel-switch select, #lr-cash'));
  inputs.forEach(function (el) {
    el.addEventListener('input', render);
    el.addEventListener('change', render);
  });

  var presetEl = $('lr-fee-preset');
  var rateEl = $('lr-fee-rate');
  if (presetEl) {
    presetEl.addEventListener('change', function () {
      var found = null;
      for (var k = 0; k < C.FEE_PRESETS.length; k++) {
        if (C.FEE_PRESETS[k].key === presetEl.value) found = C.FEE_PRESETS[k];
      }
      if (found && found.rate !== null && rateEl) {
        rateEl.value = String(found.rate);
        render();
      }
    });
  }
  if (rateEl) {
    rateEl.addEventListener('input', function () {
      if (presetEl) presetEl.value = 'custom';
      render();
    });
  }
  if ($('lr-copy')) $('lr-copy').addEventListener('click', function () { copySummary(this); });
  if ($('lr-reset')) $('lr-reset').addEventListener('click', function () { resetAll(); });

  render();
})();
