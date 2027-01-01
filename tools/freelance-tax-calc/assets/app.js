/*!
 * 원천징수 · 프리랜서 종합소득세 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.FreelanceTax;
  if (!C) { return; }

  // New receipt details deliberately stay in memory.
  var en = !!window.FreelanceTaxEn;
  function t(ko, english) { return en ? english : ko; }
  var types = [
    ['general','일반 인적용역 · 계속·반복','Recurring personal services'],
    ['medical','시행령상 적격 의료보건','Qualifying medical services'],
    ['insurance','독립 보험모집 실적수당','Insurance commissions'],
    ['door','방문판매 실적수당','Door-to-door commissions'],
    ['sponsored','후원방문판매 후원수당','Sponsored sales commissions'],
    ['beverage','음료품 계약배달 판매수당','Beverage route commissions'],
    ['athlete','외국인 직업운동가 · 프로구단 계약','Foreign pro athlete under club contract'],
    ['excluded','원천징수 제외 사업소득','Excluded business receipt'],
    ['noAgent','지급자에게 징수 의무 없음','Payer has no duty'],
    ['review','미확인·비거주자·근로·기타소득','Unsure, nonresident, wage or other income']
  ];
  var options = types.map(function (v) { return '<option value="' + v[0] + '">' + v[en ? 2 : 1] + '</option>'; }).join('');
  var policy = $('pay-policy');
  var payPanels = en ? { wt: 'year' } : { wt: 'withholding', nj: 'sidejob' };
  function today() {
    var day = new Date(Date.now() + 32400000).toISOString().slice(0,10);
    return /^202[67]-/.test(day) ? day : '';
  }
  function defaults(old) {
    $('pay-date').value = old ? '2026-12-31' : today();
    $('pay-kind').value = 'general';
    $('pay-restored').hidden = !old;
  }
  function basis() { return { paymentDate: $('pay-date').value, category: $('pay-kind').value }; }
  function describe(x) {
    var p = C.paymentRule(x);
    return p.paymentDate + ' · ' + types.find(function (v) { return v[0] === x.category; })[en ? 2 : 1] + ' · ' + p.combined + '%';
  }
  function showRate() {
    var p = basis(), example = C.withholding(1000000,p);
    $('pay-rate').textContent = describe(p) + t('  |  100만원 지급 시 ', '  |  ₩1M pays ') + won(example.net);
  }
  function field(key, title) {
    return '<label>' + title + '<input type="text" inputmode="numeric" autocomplete="off" placeholder="—" data-key="' + key + '"></label>';
  }
  function pairHTML(k, title) {
    return '<div class="pay-pair"><b>' + title + '</b><div class="pay-grid">' + field(k+'N',t('소득세','National')) + field(k+'L',t('지방소득세','Local')) + '</div></div>';
  }
  function by(root, key) { return root.querySelector('[data-key="' + key + '"]'); }
  function number(s) {
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s)) throw new RangeError('amount');
    var n = Number(s.replace(/,/g,''));
    if (n > 1000000000000) throw new RangeError('amount');
    return n;
  }
  function pair(root, k) {
    var a = by(root,k+'N').value.trim(), b = by(root,k+'L').value.trim();
    if (!a && !b) return undefined;
    if (!a || !b) throw new RangeError('pair');
    return { incomeTax: number(a), localTax: number(b) };
  }
  function addRow(box) {
    var row = document.createElement('div');
    row.className = 'pay-row';
    row.innerHTML = '<div class="pay-grid"><label>' + t('실제 지급일','Paid on') +
      '<input type="date" min="2026-01-01" max="2027-12-31" data-key="date"></label><label>' +
      t('소득 구분','Category') + '<select data-key="kind">' + options + '</select></label></div>' +
      field('gross',t('세전 지급액','Gross KRW')) + pairHTML('row',t('실제 원천징수액 · 선택','Actual withheld · optional')) +
      '<output></output><button type="button" class="btn-ghost" data-remove>' + t('이 건 삭제','Remove') + '</button>';
    by(row,'date').value = basis().paymentDate;
    by(row,'kind').value = basis().category;
    box.querySelector('.pay-list').appendChild(row);
    by(row,'gross').focus();
  }
  function makeBook(k) {
    var box = $(k+'-book');
    box.innerHTML = '<summary>' + t('지급 건별 계산 · 실제 기납부세액 입력','Itemize payments and enter actual tax credits') + '</summary>' +
      '<p>' + t('하나의 신고 귀속연도에 속한 건만 입력하세요. 지급일은 세율만 정합니다. 단일 추정은 연액을 1회 지급으로 가정합니다. 국세·지방세를 모두 비우면 추정하고 0은 실제 0원으로 반영합니다. 단위는 원입니다.',
      'Use one filing year. Payment dates only select rates. The simple estimate treats revenue as one payment. Leave both tax fields blank for estimates or enter both, including zeros. Amounts in KRW.') + '</p>' +
      '<label>' + t('사업소득 원천징수','Business withholding') + '<select data-key="mode"><option value="simple">' +
      t('기본 지급일·구분 또는 실제 연간 합계','Default rule or actual yearly total') + '</option><option value="rows">' +
      t('건별 입력 · 합계는 연 수입과 일치','Itemize to match annual revenue') + '</option></select></label>' +
      '<div class="pay-simple">' + pairHTML('business',t('사업 원천징수 실액 · 추정 대체','Actual business tax replaces estimate')) + '</div>' +
      '<div class="pay-mixed" hidden><div class="pay-list"></div><button type="button" class="btn-ghost" data-add>' +
      t('＋ 지급 건 추가','＋ Add payment') + '</button></div>' +
      (en ? field('salary','Optional annual salary (taxable KRW)') : '') +
      (k === 'nj' || en ? pairHTML('wage', t('근로 연말정산 후 결정세액 · 월 공제와 중복 금지','Wage tax after year-end adjustment, once only')) : '') +
      pairHTML('other',t('별도 중간예납 등 · 위 금액 제외','Other prepayments only, excluding the above'));
    box.addEventListener('click', function (e) {
      if (e.target.hasAttribute('data-add')) addRow(box);
      else if (e.target.hasAttribute('data-remove')) e.target.closest('.pay-row').remove();
      else return;
      refresh(k);
    });
    box.addEventListener('input', function (e) { if (e.target.tagName !== 'SELECT') refresh(k); });
    box.addEventListener('change', function (e) {
      if (e.target === by(box,'mode')) {
        var mixed = e.target.value === 'rows';
        box.querySelector('.pay-mixed').hidden = !mixed;
        box.querySelector('.pay-simple').hidden = mixed;
        if (mixed && !box.querySelector('.pay-row')) addRow(box);
      }
      if (e.target.tagName === 'SELECT') refresh(k);
    });
  }
  function annual(k) {
    var box = $(k+'-book'), out = {};
    if (by(box,'mode').value === 'rows') {
      var rows = box.querySelectorAll('.pay-row');
      box.querySelectorAll('output').forEach(function (el) { el.textContent = ''; });
      out.payments = Array.from(rows, function (r) {
        var x = { paymentDate: by(r,'date').value, category: by(r,'kind').value,
          gross: number(by(r,'gross').value.trim()), actual: pair(r,'row') };
        var w = C.annualWithholding(x.gross, { payments: [x] });
        r.querySelector('output').textContent = describe(x) + (x.actual ? t(' 실액 ', ' actual ') : t(' 추정 ', ' est. ')) + won(w.total);
        return x;
      });
    } else {
      out = basis();
      out.actualBusiness = pair(box,'business');
    }
    out.otherPaid = pair(box,'other');
    if (k === 'nj') out.actualEmployee = pair(box,'wage');
    return out;
  }
  function explain(k, data, result) {
    var b = result.settlement;
    var src = data.payments ? t('건별 ', 'Itemized ') + data.payments.length + t('건 · 실액 ', ' · actual ') +
      data.payments.filter(function (p) { return p.actual; }).length :
      data.actualBusiness ? t('사업 실액', 'Business actual') : describe(data) + t(' 추정',' estimate');
    var business = result.withheld || result.withheldSide;
    var wage = result.withheldSide ? (data.actualEmployee ? t(' · 근로 실액 ', ' · wage actual ') : t(' · 근로 추정 ', ' · wage estimate ')) + won(b.employee) : '';
    var summary = src + ' ' + won(business.total) + wage + t(' · 별도 예납 ', ' · other ') + won(b.other) +
      t(' | 총 기납부 ', ' | prepaid ') + won(b.total) + t(' (국세 ', ' (national ') + won(b.national) +
      t(' / 지방 ', ' / local ') + won(b.local) + t(') | 정산 국세 ', ') | due national ') + signed(b.nationalDue) +
      t(' / 지방 ', ' / local ') + signed(b.localDue) + t(' (+납부, −환급)', ' (+bill, −refund)');
    $(k+'-audit').textContent = summary;
    return summary;
  }
  function guard(k, run) {
    var id = k === 'inv' ? 'invoice' : k === 'vs' ? 'compare' : payPanels[k];
    var panel = $('panel-' + id), msg = $(k+'-error');
    if ($(k+'-audit')) $(k+'-audit').textContent = '';
    msg.textContent = '';
    panel.classList.remove('pay-error');
    try {
      showRate();
      run();
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      if ($(k+'-audit')) $(k+'-audit').textContent = '';
      var errors = {
        date: t('2026~2027년 유효한 지급일을 입력하세요.','Enter a valid 2026 or 2027 payment date.'),
        scope: t('구분을 확인하세요. 비거주자·조세조약·근로·기타소득은 별도 검토 대상입니다.','Review scope. Nonresidents, treaties, wages and other income need separate rules.'),
        pair: t('국세와 지방세를 모두 입력하세요. 0원도 가능합니다.','Enter both tax fields, including zeros.'),
        sum: t('건별 세전 합계와 연간 사업 수입이 달라요.','Payment sum must equal gross annual business revenue.'),
        cap: t('세금 합계가 지급액 또는 한도를 넘습니다.','Tax exceeds the payment or limit.'),
        mixed: t('지급 건을 추가하세요.','Add at least one payment.'),
        range: t('역산한 계약액이 한도를 넘습니다.','Gross contract exceeds the limit.')
      };
      msg.textContent = errors[e.message] || t('0~1조 원 사이의 정수 금액을 입력하세요.','Enter whole KRW between 0 and 1 trillion.');
      panel.classList.add('pay-error');
      try { C.paymentRule(basis()); } catch (_) { $('pay-rate').textContent = msg.textContent; }
    }
    $(en ? 'btn-copy' : 'wt-copy').disabled = !!document.querySelector('.pay-error');
  }
  function refresh(k) {
    if (en) { save(); renderYear(); }
    else if (k === 'wt') renderWithholding();
    else renderSideJob();
  }
  function resetBooks() {
    defaults(false);
    Object.keys(payPanels).forEach(function (k) {
      var node = $(k+'-book');
      node.replaceWith(node.cloneNode(false));
      $(k+'-book').open = false;
      makeBook(k);
    });
  }
  function initBooks(old) {
    $('pay-kind').innerHTML = options;
    defaults(old);
    if (en && old === 'confirm') {
      $('pay-date').value = '';
      $('pay-restored').textContent = 'Saved base amounts only. Confirm the date, category and credits before reusing results.';
    }
    Object.keys(payPanels).forEach(makeBook);
    policy.addEventListener('change', function () {
      $('pay-restored').hidden = true;
      if (en) save();
      renderAll();
    });
  }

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
  function pct1(v) { return (Math.round(v * 1000) / 10).toFixed(1) + '%'; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function setText(el, text) { if (el) el.textContent = text; }
  function setHTML(el, html) { if (el) el.innerHTML = html; }
  function setClass(el, cls) { if (el) el.className = cls; }
  function checked(el) { return !!(el && el.checked); }
  function val(id) { var el = $(id); return el ? el.value : ''; }
  function price(id) { return numFrom($(id)); }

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

  var TAB_IDS = ['withholding', 'compare', 'sidejob'];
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
    if (idx >= 0 && tabs[idx] && tabs[idx].getAttribute('aria-selected') !== 'true') {
      selectTab(idx, false);
    }
  }

  if (window.addEventListener) window.addEventListener('hashchange', syncTabFromHash);

  /* --------------------------------------------------- 경비 방식 블록 전환 */

  var MODE_PANELS = ['panel-withholding', 'panel-compare', 'panel-sidejob'];
  var MODE_SELECTS = { 'panel-withholding': 'wt-mode', 'panel-compare': 'vs-mode', 'panel-sidejob': 'nj-mode' };

  function syncModeBlocks(panelId) {
    var panel = $(panelId);
    var select = $(MODE_SELECTS[panelId]);
    if (!panel || !select) return;
    var mode = select.value;
    [].slice.call(panel.querySelectorAll('.mode-block')).forEach(function (block) {
      block.hidden = block.getAttribute('data-mode') !== mode;
    });
  }

  Object.keys(MODE_SELECTS).forEach(function (panelId) {
    var select = $(MODE_SELECTS[panelId]);
    if (select) select.addEventListener('change', function () { syncModeBlocks(panelId); });
  });

  /* ------------------------------------------------------ 업종 경비율 채우기 */

  var PRESET_FIELDS = {
    withholding: { preset: 'wt-preset', simple: 'wt-simple-rate', over: 'wt-over-rate', standard: 'wt-standard-rate' },
    compare: { preset: 'vs-preset', simple: 'vs-simple-rate', over: 'vs-over-rate', standard: 'vs-standard-rate' },
    sidejob: { preset: 'nj-preset', simple: 'nj-simple-rate', over: 'nj-over-rate', standard: 'nj-standard-rate' }
  };

  function applyPreset(key) {
    var ids = PRESET_FIELDS[key];
    var select = $(ids.preset);
    if (!select) return;
    var preset = C.presetOf(select.value);
    if (!preset) return;
    $(ids.simple).value = String(preset.simple);
    $(ids.over).value = String(preset.over);
    $(ids.standard).value = String(preset.standard);
  }

  /* ============================================ 1. 실수령·정산 */

  function withholdingInputs() {
    return {
      income: price('wt-income'),
      mode: val('wt-mode'),
      simpleRate: price('wt-simple-rate'),
      overRate: price('wt-over-rate'),
      standardRate: price('wt-standard-rate'),
      mainExpense: price('wt-main-expense'),
      multiple: price('wt-multiple'),
      actualExpense: price('wt-actual-expense'),
      dependents: price('wt-dependents') || 1,
      children: price('wt-children'),
      yellowFund: price('wt-yellow'),
      pension: checked($('wt-pension-on'))
    };
  }

  var lastWithholding = null;

  function renderWithholding() {
    $('wt-reverse').textContent = '';
    lastWithholding = null;
    guard('wt', renderWithholdingValid);
  }
  function renderWithholdingValid() {
    var input = Object.assign(withholdingInputs(), annual('wt'));
    var rev = C.contractFromNet(price('wt-net-target'), basis());
    var r = C.freelancePlan(input);
    lastWithholding = r;
    explain('wt',input,r);

    var verdict = $('wt-verdict');
    var title = $('wt-verdict-title');
    var sub = $('wt-verdict-sub');

    if (input.income <= 0 && !r.prepaid) {
      setClass(verdict, 'verdict is-same');
      setText(title, '계약금액을 넣어 주세요');
      setText(sub, '연간 수입을 넣으면 실수령과 5월 정산이 계산됩니다.');
    } else if (r.extra < 0) {
      setClass(verdict, 'verdict is-good');
      setText(title, '5월에 ' + won(-r.extra) + ' 환급 예상');
      setText(sub, '기납부액 ' + won(r.prepaid) + '을 냈지만 결정세액은 ' + won(r.tax.totalTax) + '입니다.');
    } else if (r.extra > 0) {
      setClass(verdict, 'verdict is-bad');
      setText(title, '5월에 ' + won(r.extra) + ' 추가납부 예상');
      setText(sub, '기납부액이 부족합니다. 결정세액 ' + won(r.tax.totalTax) + '와 차이가 납니다.');
    } else {
      setClass(verdict, 'verdict is-same');
      setText(title, '5월 정산은 0원');
      setText(sub, '기납부액과 결정세액이 같습니다.');
    }

    setText($('wt-withhold'), won(r.withheld.total));
    setText($('wt-withhold-note'), '소득세 ' + won(r.withheld.incomeTax) + ' + 지방 ' + won(r.withheld.localTax));
    setText($('wt-net'), won(r.withheld.net));
    setText($('wt-net-note'), '월 ' + won(r.withheld.net / 12));
    setText($('wt-settle'), signed(r.extra));
    setText($('wt-settle-note'), '기납부 ' + won(r.prepaid) + ' vs 결정 ' + won(r.tax.totalTax));
    setText($('wt-final'), won(r.netAnnual));
    setText($('wt-final-note'), '월 ' + won(r.netAnnual / 12) + (r.pension.annual ? ' · 국민연금 ' + won(r.pension.annual) + ' 반영' : ''));

    setText($('wt-reverse'), describe(basis()) + ' · 목표 ' + won(rev.requestedNet) + ' → 계약 ' + won(rev.contract) + ' · 공제 ' + won(rev.contract - rev.net) + ' · 입금 ' + won(rev.net) + (rev.net !== rev.requestedNet ? ' (2026 근사 역산)' : ''));

    var rows = [
      ['수입금액 (연)', r.income],
      [r.plan.label + ' 경비 (' + pct1(r.plan.effectiveRate) + ')', r.plan.expense],
      ['사업소득금액', r.businessIncome],
      ['기본공제 (' + r.tax.dependents + '명)', r.tax.basicDeduction],
      ['국민연금 공제', r.tax.pensionDeduction],
      ['노란우산공제', r.tax.yellowFund],
      ['소득공제 합계', r.tax.deductions],
      ['과세표준', r.tax.taxBase],
      ['산출세액 (' + pct1(r.tax.bracket.rate) + ' 구간)', r.tax.grossTax],
      ['표준·자녀 세액공제', r.tax.credits],
      ['결정세액 (국세)', r.tax.determined],
      ['지방소득세 (10%)', r.tax.localTax],
      ['총 결정세액', r.tax.totalTax],
      ['기납부 합계', r.prepaid],
      ['5월 정산 (추납 + / 환급 −)', r.extra]
    ];
    setHTML($('wt-breakdown'), rows.map(function (row) {
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td>' + won(row[1]) + '</td></tr>';
    }).join(''));

    renderModeComparison(input, r);

    var detail = [];
    detail.push('수입 ' + won(r.income) + '에서 ' + r.plan.label + '로 경비 ' + won(r.plan.expense) + '을 인정받아 소득금액은 ' + won(r.businessIncome) + '입니다.');
    detail.push('여기에 기본공제 ' + won(r.tax.basicDeduction) + (r.tax.pensionDeduction ? ', 국민연금 공제 ' + won(r.tax.pensionDeduction) : '') + (r.tax.yellowFund ? ', 노란우산공제 ' + won(r.tax.yellowFund) : '') + '을 빼 과세표준 ' + won(r.tax.taxBase) + ', 산출세액 ' + won(r.tax.grossTax) + '이 나왔습니다.');
    detail.push('표준·자녀 세액공제 ' + won(r.tax.credits) + '을 빼고 지방소득세 10%를 더해 총 결정세액은 ' + won(r.tax.totalTax) + '입니다. 여기서 기납부액 ' + won(r.prepaid) + '을 빼면 5월에 ' + (r.extra >= 0 ? won(r.extra) + '을 더 내야' : won(-r.extra) + '을 돌려받') + '습니다.');
    if (!r.plan.simpleEligible && r.plan.mode === 'simple') {
      detail.push('수입이 7,500만원 이상이라 단순경비율 대상이 아닙니다. 기준경비율이나 장부 경비를 적용해 보세요.');
    }
    setText($('wt-detail'), detail.join(' '));

    var tips = [];
    tips.push('사업소득은 원칙적으로 이듬해 5월에 신고합니다. 연말정산 등 신고 예외를 확인하세요.');
    tips.push('경비율은 업종과 수입에 따라 달라지므로, 신고 직전 국세청 홈택스의 업종코드별 경비율 조회로 확인하세요.');
    if (r.tax.children > 0) {
      tips.push('자녀세액공제는 2026년 귀속분부터 9세 이상 자녀부터 적용됩니다. 8세 이하 자녀는 공제 대상이 아닙니다.');
    }
    if (r.pension.annual > 0) {
      tips.push('국민연금 지역가입자 납부액 ' + won(r.pension.annual) + '은 소득공제되지만 실제로 나가는 돈이기도 합니다. 연 최종 현금에 반영했습니다.');
    }
    setText($('wt-tip'), tips.join(' '));
  }

  function renderModeComparison(input, chosen) {
    var modes = [
      { mode: 'simple', label: '단순경비율 ' + pct1(input.simpleRate / 100) },
      { mode: 'standard', label: '기준경비율 ' + pct1(input.standardRate / 100) + (input.multiple ? ' · ' + input.multiple + '배' : '') },
      { mode: 'actual', label: '실제 경비(장부)' }
    ];
    var rows = modes.map(function (m) {
      var tax = C.businessTax({
        income: input.income,
        mode: m.mode,
        simpleRate: input.simpleRate,
        overRate: input.overRate,
        standardRate: input.standardRate,
        mainExpense: input.mainExpense,
        multiple: input.multiple,
        actualExpense: input.actualExpense,
        dependents: input.dependents,
        children: input.children,
        pensionDeduction: chosen.pension.annual,
        yellowFund: input.yellowFund
      });
      var diff = tax.totalTax - chosen.prepaid;
      return {
        label: m.label,
        expense: tax.expense,
        incomeAmount: tax.businessIncome,
        tax: tax.totalTax,
        diff: diff,
        chosen: m.mode === input.mode
      };
    });
    setHTML($('wt-modes'), rows.map(function (row) {
      return '<tr' + (row.chosen ? ' class="is-current"' : '') + '><th scope="row">' + esc(row.label) +
        (row.chosen ? ' <span class="tag">적용 중</span>' : '') + '</th><td>' + won(row.expense) +
        '</td><td>' + won(row.incomeAmount) + '</td><td>' + won(row.tax) + '</td><td>' + signed(row.diff) + '</td></tr>';
    }).join(''));
  }

  /* =========================================== 2. 사업소득 vs 근로소득 */

  function compareInputs() {
    return {
      grossAnnual: price('vs-gross'),
      mealMonthly: price('vs-meal'),
      dependents: price('vs-dependents') || 1,
      children: price('vs-children'),
      mode: val('vs-mode'),
      simpleRate: price('vs-simple-rate'),
      overRate: price('vs-over-rate'),
      standardRate: price('vs-standard-rate'),
      mainExpense: price('vs-main-expense'),
      actualExpense: price('vs-actual-expense'),
      cashExpense: price('vs-cash-expense'),
      propertyPoints: price('vs-property'),
      yellowFund: price('vs-yellow')
    };
  }

  var lastCompare = null;

  function renderCompare() {
    lastCompare = null;
    guard('vs', renderCompareValid);
  }
  function renderCompareValid() {
    var input = Object.assign(compareInputs(), basis());
    var r = C.compareEmployment(input);
    lastCompare = r;
    var emp = r.employee;
    var free = r.freelance;

    var verdict = $('vs-verdict');
    var title = $('vs-verdict-title');
    var sub = $('vs-verdict-sub');

    if (input.grossAnnual <= 0) {
      setClass(verdict, 'verdict is-same');
      setText(title, '세전 총보수를 넣어 주세요');
      setText(sub, '같은 금액을 근로소득과 사업소득으로 각각 계산해 비교합니다.');
    } else if (r.netDiff < 0) {
      setClass(verdict, 'verdict is-bad');
      setText(title, '같은 총보수면 근로자가 ' + won(-r.netDiff) + ' 유리');
      setText(sub, '퇴직금 적립까지 넣으면 차이는 ' + won(-r.totalDiff) + '입니다.');
    } else if (r.netDiff > 0) {
      setClass(verdict, 'verdict is-good');
      setText(title, '같은 총보수면 프리랜서가 ' + won(r.netDiff) + ' 유리');
      setText(sub, '필요경비 인정과 4대보험 차이를 반영한 세후 현금 비교입니다.');
    } else {
      setClass(verdict, 'verdict is-same');
      setText(title, '두 방식의 세후 현금이 같습니다');
      setText(sub, '4대보험·세금·경비를 모두 반영한 결과입니다.');
    }

    setText($('vs-emp-net'), won(emp.netAnnual));
    setText($('vs-emp-net-note'), '월 ' + won(emp.netMonthly) + ' · 4대보험 ' + won(emp.insuranceAnnual));
    setText($('vs-free-net'), won(free.netAnnual));
    setText($('vs-free-net-note'), '월 ' + won(free.netMonthly) + ' · 국민연금+건보 ' + won(free.pension.annual + free.health.annual));
    setText($('vs-diff'), signed(r.netDiff));
    setText($('vs-diff-note'), '월 환산 ' + signed(r.monthlyDiff));
    setText($('vs-required'), won(r.requiredContract));
    setText($('vs-required-note'), r.requiredFound
      ? '근로자 세후 ' + won(emp.netAnnual) + '과 같아지는 계약금액'
      : '이 조건에서는 찾지 못했습니다');

    var rows = [
      ['세전 총보수', emp.grossAnnual, free.income],
      ['필요경비 (세금 계산용 추정)', 0, free.plan.expense],
      ['실제 사업 경비 (현금 지출)', 0, free.cashExpense],
      ['4대보험 (본인 부담)', emp.insuranceAnnual, free.pension.annual + free.health.annual],
      ['소득세 + 지방소득세 (최종)', emp.totalTax, free.tax.totalTax],
      ['세후 현금', emp.netAnnual, free.netAnnual],
      ['퇴직금 적립 (연)', emp.severanceAccrual, 0],
      ['1년 총보상 (세후 + 퇴직 적립)', r.employeeTotal, r.freelanceTotal]
    ];
    setHTML($('vs-table'), rows.map(function (row) {
      var d = row[2] - row[1];
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td>' + won(row[1]) + '</td><td>' + won(row[2]) +
        '</td><td class="' + (d > 0 ? 'up' : (d < 0 ? 'down' : '')) + '">' + (d ? signed(d) : '0원') + '</td></tr>';
    }).join(''));

    setText($('vs-structure'), '근로자는 4대보험 중 국민연금 4.75%·건강보험 3.595%·고용보험 0.9%만 내고 나머지는 회사가 부담하며, 퇴직금이 연 임금의 1/12씩 쌓입니다. 프리랜서는 국민연금 9.5%와 건강보험 7.19%를 전액 부담하고 퇴직금이 없습니다.');
    setText($('vs-structure-note'), '이 조건에서 근로자 부담 4대보험은 연 ' + won(emp.insuranceAnnual) + ', 프리랜서 국민연금·건강보험은 연 ' + won(free.pension.annual + free.health.annual) + '입니다. 차이 ' + won(Math.abs(free.pension.annual + free.health.annual - emp.insuranceAnnual)) + '.');

    var detail = [];
    detail.push('근로자: 4대보험 ' + won(emp.insuranceAnnual) + '과 소득세·지방세 ' + won(emp.totalTax) + '을 빼고 ' + won(emp.netAnnual) + '을 받습니다. 여기에 퇴직금 적립 ' + won(emp.severanceAccrual) + '이 따로 쌓입니다.');
    detail.push('프리랜서: 수입 ' + won(free.income) + '에서 실제 사업 경비 ' + won(free.cashExpense) + ', 국민연금 ' + won(free.pension.annual) + ', 건강보험·장기요양 ' + won(free.health.annual) + ', 세금 ' + won(free.tax.totalTax) + '을 빼면 ' + won(free.netAnnual) + '입니다.');
    detail.push('프리랜서가 같은 세후 현금을 받으려면 계약금액이 ' + won(r.requiredContract) + '은 되어야 합니다(현재 ' + won(free.income) + ').');
    setText($('vs-detail'), detail.join(' '));

    var tips = [];
    tips.push('비교는 같은 계약금액 기준입니다. 프리랜서는 경비를 스스로 대야 하므로, 실제로 쓰는 경비가 적은 업무일수록 유리해집니다.');
    tips.push('건강보험 지역가입자는 재산 점수에 따라 보험료가 더 붙습니다. 고지서의 점수를 넣으면 더 정확해집니다.');
    tips.push('계약 형태는 세금만으로 정할 수 없습니다. 업무 지시·출퇴근·장비 제공 등 실질이 근로라면 근로계약으로 판단될 수 있습니다.');
    setText($('vs-tip'), tips.join(' '));
  }

  /* ================================================= 3. 부업·N잡 합산 */

  function sideJobInputs() {
    return {
      salary: price('nj-salary'),
      sideIncome: price('nj-side'),
      dependents: price('nj-dependents') || 1,
      children: price('nj-children'),
      mode: val('nj-mode'),
      simpleRate: price('nj-simple-rate'),
      overRate: price('nj-over-rate'),
      standardRate: price('nj-standard-rate'),
      mainExpense: price('nj-main-expense'),
      actualExpense: price('nj-actual-expense'),
      yellowFund: price('nj-yellow')
    };
  }

  var lastSideJob = null;

  function renderSideJob() {
    lastSideJob = null;
    guard('nj', renderSideJobValid);
  }
  function renderSideJobValid() {
    var input = Object.assign(sideJobInputs(), annual('nj'));
    var r = C.sideJobPlan(input);
    lastSideJob = r;
    explain('nj',input,r);

    var verdict = $('nj-verdict');
    var title = $('nj-verdict-title');
    var sub = $('nj-verdict-sub');

    if (input.sideIncome <= 0 && input.salary <= 0 && !r.prepaid) {
      setClass(verdict, 'verdict is-same');
      setText(title, '급여와 부업 수입을 넣어 주세요');
      setText(sub, '두 소득을 합산해 5월에 낼 세금을 계산합니다.');
    } else if (r.diff > 0) {
      setClass(verdict, 'verdict is-bad');
      setText(title, '5월에 ' + won(r.diff) + ' 추가납부');
      setText(sub, '합산 과세표준 ' + won(r.taxBase) + ' · 최종 ' + pct1(r.bracket.rate) + ' 구간');
    } else if (r.diff < 0) {
      setClass(verdict, 'verdict is-good');
      setText(title, '5월에 ' + won(-r.diff) + ' 환급');
      setText(sub, '합산 과세표준 ' + won(r.taxBase) + ' 기준으로 결정세액이 기납부보다 적습니다.');
    } else {
      setClass(verdict, 'verdict is-same');
      setText(title, '5월 정산은 0원');
      setText(sub, '기납부세액과 최종 결정세액이 같습니다.');
    }

    setText($('nj-earned'), won(r.earnedIncome));
    setText($('nj-earned-note'), '총급여 ' + won(r.salary) + ' − 근로소득공제 ' + won(r.employee.laborDeduction));
    setText($('nj-side-income'), won(r.sideBusinessIncome));
    setText($('nj-side-income-note'), '수입 ' + won(r.sideIncome) + ' − 경비 ' + won(r.plan.expense));
    setText($('nj-total-tax'), won(r.finalTotal));
    setText($('nj-total-tax-note'), '국세 ' + won(r.determined) + ' + 지방 ' + won(r.localTax));
    setText($('nj-diff'), signed(r.diff));
    setText($('nj-diff-note'), '기납부 ' + won(r.prepaid) + ' 대비');

    setText($('nj-prepaid'), '기납부 ' + won(r.prepaid) + ' = 연말정산 ' + won(r.prepaidEmployee) + ' + 사업 ' + won(r.withheldSide.total) + ' + 기타 예납 ' + won(r.settlement.other));
    setText($('nj-prepaid-note'), '최종 결정세액 ' + won(r.finalTotal) + '에서 기납부를 빼면 5월에 ' + (r.diff >= 0 ? won(r.diff) + '을 더 냅니다' : won(-r.diff) + '을 돌려받습니다') + '. 지방소득세 포함 금액입니다.');

    var rows = [
      ['직장 총급여', r.salary],
      ['근로소득공제', r.employee.laborDeduction],
      ['근로소득금액', r.earnedIncome],
      ['부업 수입', r.sideIncome],
      ['부업 경비 (' + pct1(r.plan.effectiveRate) + ')', r.plan.expense],
      ['부업 소득금액', r.sideBusinessIncome],
      ['종합소득금액', r.totalIncome],
      ['소득공제 합계', r.deductions],
      ['과세표준', r.taxBase],
      ['산출세액 (' + pct1(r.bracket.rate) + ' 구간)', r.grossTax],
      ['근로소득세액공제 (근로 몫)', r.workCredit],
      ['자녀세액공제', r.childCredit],
      ['결정세액 (국세)', r.determined],
      ['지방소득세 (10%)', r.localTax],
      ['총 결정세액', r.finalTotal],
      ['기납부 (연말정산)', r.prepaidEmployee],
      ['기납부 (부업)', r.withheldSide.total],
      ['별도 예납', r.settlement.other],
      ['5월 추가납부 (+)/환급 (−)', r.diff]
    ];
    setHTML($('nj-table'), rows.map(function (row) {
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td>' + won(row[1]) + '</td></tr>';
    }).join(''));

    if (r.healthExtra.overThreshold > 0) {
      setText($('nj-health'), '부업 소득금액이 연 2,000만원을 넘어 직장가입자 보수외소득 보험료가 붙습니다. 월 ' + won(r.healthExtra.monthly) + ', 연 ' + won(r.healthExtra.annual) + '입니다.');
      setText($('nj-health-note'), '보수외소득 월보험료 = (소득금액 − 2,000만원) ÷ 12 × 7.19%로 계산했습니다. 이 금액은 5월 세금 정산과 별도로 건강보험공단이 부과합니다.');
    } else {
      setText($('nj-health'), '부업 소득금액이 연 2,000만원 이하라 보수외소득 건강보험료는 부과되지 않습니다.');
      setText($('nj-health-note'), '2,000만원을 넘으면 초과분의 7.19%를 월 단위로 추가 부담합니다. 재산·소득 변동은 다음 해 보험료에 반영됩니다.');
    }

    var detail = [];
    detail.push('근로소득금액 ' + won(r.earnedIncome) + '과 부업 소득금액 ' + won(r.sideBusinessIncome) + '을 더해 종합소득금액 ' + won(r.totalIncome) + '이 됩니다.');
    detail.push('기본공제 ' + won(r.basicDeduction) + ', 국민연금 ' + won(r.pensionDeduction) + ', 보험료 특별소득공제(건강·장기요양·고용보험) ' + won(r.insuranceDeduction) + (r.yellowFund ? ', 노란우산 ' + won(r.yellowFund) : '') + '을 빼 과세표준 ' + won(r.taxBase) + ', 산출세액 ' + won(r.grossTax) + '이 나왔습니다.');
    detail.push('근로소득세액공제는 전체 산출세액 중 근로소득 몫(' + pct1(r.totalIncome > 0 ? r.earnedIncome / r.totalIncome : 0) + ')에만 적용해 ' + won(r.workCredit) + '을 공제했습니다.');
    setText($('nj-detail'), detail.join(' '));

    var tips = [];
    tips.push('근로·사업소득 합산 신고 대상 여부와 연말정산 예외를 확인하세요.');
    tips.push('부양가족 공제는 이미 회사 연말정산에서 받았습니다. 5월에 같은 공제를 또 받을 수는 없으므로, 추가 공제가 있으면 그때 조정합니다.');
    if (r.diff > 0) {
      tips.push('추가납부액이 크면 5월 신고 전에 노란우산공제·연금계좌 납입으로 과세표준을 줄일 수 있는지 확인해 보세요.');
    }
    setText($('nj-tip'), tips.join(' '));
  }

  /* ------------------------------------------------------------ 이벤트 */

  function bind(ids, fn) {
    ids.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.addEventListener('input', fn);
      el.addEventListener('change', fn);
    });
  }

  bind(['wt-income', 'wt-mode', 'wt-simple-rate', 'wt-over-rate', 'wt-standard-rate', 'wt-main-expense',
    'wt-multiple', 'wt-actual-expense', 'wt-dependents', 'wt-children', 'wt-yellow', 'wt-pension-on',
    'wt-net-target'], renderWithholding);
  bind(['vs-gross', 'vs-meal', 'vs-dependents', 'vs-children', 'vs-mode', 'vs-simple-rate', 'vs-over-rate',
    'vs-standard-rate', 'vs-main-expense', 'vs-actual-expense', 'vs-property', 'vs-yellow'], renderCompare);
  bind(['nj-salary', 'nj-side', 'nj-dependents', 'nj-children', 'nj-mode', 'nj-simple-rate', 'nj-over-rate',
    'nj-standard-rate', 'nj-main-expense', 'nj-actual-expense', 'nj-yellow'], renderSideJob);

  var presetSelects = [
    ['withholding', 'wt-preset'], ['compare', 'vs-preset'], ['sidejob', 'nj-preset']
  ];
  presetSelects.forEach(function (pair) {
    var el = $(pair[1]);
    if (!el) return;
    el.addEventListener('change', function () {
      applyPreset(pair[0]);
      renderAll();
    });
  });

  var DEFAULTS = {
    'wt-income': '40,000,000', 'wt-mode': 'simple', 'wt-preset': '940909',
    'wt-simple-rate': '64.1', 'wt-over-rate': '49.7', 'wt-standard-rate': '17.4',
    'wt-main-expense': '0', 'wt-multiple': '2.8', 'wt-actual-expense': '0',
    'wt-dependents': '1', 'wt-children': '0', 'wt-yellow': '0', 'wt-net-target': '3,000,000',
    'vs-gross': '50,000,000', 'vs-meal': '200,000', 'vs-dependents': '1', 'vs-children': '0',
    'vs-mode': 'simple', 'vs-preset': '940909', 'vs-simple-rate': '64.1', 'vs-over-rate': '49.7',
    'vs-standard-rate': '17.4', 'vs-main-expense': '0', 'vs-actual-expense': '0', 'vs-cash-expense': '0',
    'vs-property': '0', 'vs-yellow': '0',
    'nj-salary': '50,000,000', 'nj-side': '10,000,000', 'nj-dependents': '1', 'nj-children': '0',
    'nj-mode': 'simple', 'nj-preset': '940909', 'nj-simple-rate': '64.1', 'nj-over-rate': '49.7',
    'nj-standard-rate': '17.4', 'nj-main-expense': '0', 'nj-actual-expense': '0', 'nj-yellow': '0'
  };

  function resetAll() {
    resetBooks();
    Object.keys(DEFAULTS).forEach(function (id) {
      var el = $(id);
      if (el) el.value = DEFAULTS[id];
    });
    var pension = $('wt-pension-on');
    if (pension) pension.checked = false;
    MODE_PANELS.forEach(syncModeBlocks);
    renderAll();
  }

  function copySummary() {
    if ($('wt-copy').disabled) return;
    var lines = ['[원천징수·프리랜서 세금 계산기]'];
    lines.push($('wt-reverse').textContent);
    if (lastWithholding && (lastWithholding.income > 0 || lastWithholding.prepaid > 0)) {
      var w = lastWithholding;
      lines.push($('wt-audit').textContent);
      lines.push('원천징수 ' + won(w.withheld.total) + ' · 실수령 ' + won(w.withheld.net));
      lines.push('5월 정산: ' + (w.extra >= 0 ? won(w.extra) + ' 추가납부' : won(-w.extra) + ' 환급') + ' (결정세액 ' + won(w.tax.totalTax) + ')');
    }
    if (lastCompare && lastCompare.grossAnnual > 0) {
      lines.push('같은 총보수 비교: 세후 차이 ' + signed(lastCompare.netDiff) + ' · 프리랜서 필요 계약금액 ' + won(lastCompare.requiredContract));
    }
    if (lastSideJob && (lastSideJob.salary > 0 || lastSideJob.sideIncome > 0 || lastSideJob.prepaid > 0)) {
      lines.push($('nj-audit').textContent);
      lines.push('부업 합산: 5월 ' + (lastSideJob.diff >= 0 ? won(lastSideJob.diff) + ' 추가납부' : won(-lastSideJob.diff) + ' 환급'));
    }
    var text = lines.join('\n');
    var done = function () {
      var btn = $('wt-copy');
      if (!btn) return;
      var old = btn.textContent;
      btn.textContent = '복사했습니다';
      setTimeout(function () { btn.textContent = old; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { window.prompt('복사해서 쓰세요', text); });
    } else {
      window.prompt('복사해서 쓰세요', text);
    }
  }

  var copyBtn = $('wt-copy');
  if (copyBtn) copyBtn.addEventListener('click', copySummary);
  var resetBtn = $('wt-reset');
  if (resetBtn) resetBtn.addEventListener('click', resetAll);

  function renderAll() {
    renderWithholding();
    renderCompare();
    renderSideJob();
  }

  initBooks(false);
  MODE_PANELS.forEach(syncModeBlocks);
  renderAll();
  syncTabFromHash();
})();
