/*!
 * ISA · 연금저축 · IRP 절세·환급 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.IsaPensionCalc;
  if (!C) { return; }

  function $(id) { return document.getElementById(id); }

  function numFrom(el) {
    if (!el) return 0;
    return Number(String(el.value).replace(/[^\d.\-]/g, '')) || 0;
  }

  function optionalNumFrom(el) {
    if (!el) return null;
    var raw = String(el.value).replace(/[^\d.\-]/g, '');
    if (raw === '') return null;
    var n = Number(raw);
    return isFinite(n) ? n : null;
  }

  function n0(v) { return Math.round(v).toLocaleString('ko-KR'); }
  function won(v) { return n0(v) + '원'; }
  function signed(v) {
    if (!v) return '0원';
    return (v > 0 ? '+' : '−') + won(Math.abs(v));
  }
  function pct1(v) { return (Math.round(v * 10) / 10).toFixed(1) + '%'; }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function setText(el, text) { if (el) el.textContent = text; }
  function setHTML(el, html) { if (el) el.innerHTML = html; }
  function setClass(el, cls) { if (el) el.className = cls; }
  function checked(el) { return !!(el && el.checked); }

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

  var TAB_IDS = ['credit', 'isa', 'target'];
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
    if (idx > 0 && tabs[idx] && tabs[idx].getAttribute('aria-selected') !== 'true') {
      selectTab(idx, false);
    }
  }

  if (window.addEventListener) window.addEventListener('hashchange', syncTabFromHash);

  /* ------------------------------------------------------------ 입력 읽기 */

  function incomeInputs() {
    return {
      incomeType: $('ip-income-type') ? $('ip-income-type').value : 'salary',
      income: numFrom($('ip-income'))
    };
  }

  function creditOptions() {
    var inc = incomeInputs();
    return {
      incomeType: inc.incomeType,
      income: inc.income,
      pension: numFrom($('ip-pension')),
      irp: numFrom($('ip-irp')),
      isaTransfer: numFrom($('ip-transfer')),
      transferWithin60: checked($('ip-transfer-60')),
      isaTarget: $('ip-isa-target') ? $('ip-isa-target').value : 'split',
      decisionTax: optionalNumFrom($('ip-decision-tax'))
    };
  }

  /* -------------------------------------------------------------- 결과 표시 */

  var lastCredit = null;

  function renderIncomeHint() {
    var inc = incomeInputs();
    var el = $('ip-income-hint');
    if (!el) return;
    if (inc.incomeType === 'total') {
      el.textContent = '종합소득금액입니다. 4,500만원 이하이면 16.5% 구간, 넘으면 13.2% 구간입니다.';
    } else {
      el.textContent = '직전 과세기간 총급여입니다. 5,500만원 이하이면 16.5% 구간, 넘으면 13.2% 구간입니다.';
    }
  }

  function cell(text, cls) {
    return '<td' + (cls ? ' class="' + cls + '"' : '') + '>' + text + '</td>';
  }

  function creditVerdict(r) {
    if (!r.recognized.total) {
      return {
        cls: 'is-same',
        title: '아직 공제 대상이 없습니다',
        sub: '연금저축·IRP 납입액이나 ISA 만기전환금을 넣으면 예상 환급액이 계산됩니다.'
      };
    }
    if (r.capped) {
      return {
        cls: 'is-same',
        title: '결정세액 ' + won(r.decisionTax) + '까지만 환급됩니다',
        sub: '세액공제액은 ' + won(r.credit) + '이지만 결정세액을 넘는 ' + won(r.credit - r.decisionTax) + '은 환급·이월되지 않습니다.'
      };
    }
    var title = '세액공제 ' + won(r.credit) + ' — ' + r.rate.label + ' 구간';
    var sub = '공제대상 ' + won(r.recognized.total) +
      ' (기본 ' + won(r.recognized.base) + ' + ISA 추가 ' + won(r.recognized.extra) + ')';
    if (!r.within60 && r.input.transfer > 0) {
      sub += ' · 전환 시점이 60일을 넘어 추가 한도는 빠졌습니다.';
    }
    return { cls: 'is-good', title: title, sub: sub };
  }

  function renderCredit(r) {
    var info = creditVerdict(r);
    setClass($('ip-verdict'), 'verdict ' + info.cls);
    setText($('ip-verdict-title'), info.title);
    setText($('ip-verdict-sub'), info.sub);

    setText($('ip-rate'), r.rate.label);
    setText($('ip-rate-note'),
      (r.rate.incomeType === 'total' ? '종합소득 ' : '총급여 ') +
      (r.rate.low ? '기준 이하' : '기준 초과') + ' · 지방소득세 포함');

    setText($('ip-base'), won(r.recognized.total));
    setText($('ip-base-note'),
      '기본 ' + n0(r.recognized.base) + ' + 추가 ' + n0(r.recognized.extra));

    setText($('ip-credit'), won(r.credit));
    setText($('ip-credit-note'), '공제대상 × ' + r.rate.label);

    setText($('ip-refund'), won(r.refund));
    if (r.decisionTax === null) {
      setText($('ip-refund-note'), '결정세액 미입력 — 공제액 전액 가정');
    } else if (r.capped) {
      setText($('ip-refund-note'), '결정세액 한도 적용');
    } else {
      setText($('ip-refund-note'), '결정세액 한도 안');
    }

    var rate = r.rate.rate;
    var rows = [];
    rows.push('<tr><th scope="row">연금저축</th>' +
      cell(won(r.allocated.pension)) +
      cell(won(r.recognized.pension)) +
      cell(won(Math.round(r.recognized.pension * rate))) + '</tr>');
    rows.push('<tr><th scope="row">IRP</th>' +
      cell(won(r.allocated.irp)) +
      cell(won(r.recognized.irp)) +
      cell(won(Math.round(r.recognized.irp * rate))) + '</tr>');
    rows.push('<tr><th scope="row">ISA 만기전환 추가</th>' +
      cell(won(r.input.transfer)) +
      cell(won(r.recognized.extra)) +
      cell(won(Math.round(r.recognized.extra * rate))) + '</tr>');
    rows.push('<tr class="is-total"><th scope="row">합계</th>' +
      cell(won(r.allocated.pension + r.allocated.irp + r.input.transfer)) +
      cell(won(r.recognized.total)) +
      cell(won(r.credit)) + '</tr>');
    setHTML($('ip-account-table'), rows.join(''));

    var detail = '연금저축 ' + won(r.recognized.pension) + ' + IRP ' + won(r.recognized.irp) +
      ' = 기본 한도 인정 ' + won(r.recognized.base) + '. ';
    if (r.recognized.extra > 0) {
      detail += 'ISA 만기전환 ' + won(r.input.transfer) + '의 10%인 ' + won(r.recognized.extra) +
        '을 추가 한도로 더해 공제대상 ' + won(r.recognized.total) + '. ';
    } else if (r.input.transfer > 0 && !r.within60) {
      detail += 'ISA 전환금은 60일이 지나 추가 한도가 붙지 않았습니다. ';
    }
    detail += won(r.recognized.total) + ' × ' + r.rate.label + ' = ' + won(r.credit) + '.';
    if (r.uncredited.combined > 0) {
      detail += ' 합산 한도 900만원을 넘는 ' + won(r.uncredited.combined) + '은 공제되지 않고 과세제외금액으로 남습니다.';
    }
    if (r.input.transfer > 0 && r.uncredited.transfer > 0) {
      detail += ' 전환금 중 ' + won(r.uncredited.transfer) + '은 추가 한도에 영향을 주지 않습니다.';
    }
    if (r.capped) {
      detail += ' 결정세액이 ' + won(r.decisionTax) + '이라 실제 환급은 그 금액까지입니다.';
    }
    setText($('ip-detail'), detail);

    var tip;
    if (r.decisionTax !== null && r.capped) {
      tip = '결정세액을 이미 넘었으므로 더 넣어도 환급은 늘지 않습니다. 남은 한도는 다음 해를 위해 비워 두세요.';
    } else if (r.headroom.combined > 0) {
      tip = '기본 한도 900만원 중 ' + won(r.headroom.combined) + '이 남았습니다. 연금저축·IRP에 더 넣으면 ' +
        won(Math.round(r.headroom.combined * r.rate.rate)) + '을 더 돌려받습니다(결정세액 한도 안).';
    } else if (r.headroom.extra > 0) {
      var needTransfer = r.headroom.extra / C.PENSION.isaExtraRate;
      tip = 'ISA 전환 추가 한도 300만원 중 ' + won(r.headroom.extra) + '이 남았습니다. 만기잔액을 ' +
        won(needTransfer) + ' 더 옮기면 ' + won(Math.round(r.headroom.extra * r.rate.rate)) + '을 더 돌려받습니다.';
    } else {
      tip = '올해 공제 대상 한도(기본 900만원 + ISA 추가 300만원)를 모두 채웠습니다. 이 이상 넣은 돈은 세액공제 없이 연금계좌에만 쌓입니다.';
    }
    if (r.decisionTax === null) {
      tip += ' 결정세액을 모르면 국세청 홈택스의 연말정산 미리보기에서 확인해 보세요.';
    }
    setText($('ip-tip'), tip);
  }

  /* ---------------------------------------------------------- ISA 절세 비교 */

  function renderIsa() {
    var inc = incomeInputs();
    var type = $('ip-isa-type') ? $('ip-isa-type').value : 'general';
    var profit = numFrom($('ip-isa-profit'));
    var r = C.isaCompare({ type: type, profit: profit });
    var eligible = C.isaEligibility(inc);

    var badge = $('ip-isa-eligibility');
    if (type === 'low') {
      setText(badge, eligible.lowEligible
        ? '서민형 요건을 충족합니다 — ' + (inc.incomeType === 'total' ? '종합소득 ' : '총급여 ') +
          won(eligible.income) + '은 기준 ' + won(eligible.threshold) + ' 이하입니다.'
        : '서민형 요건에 맞지 않습니다 — ' + (inc.incomeType === 'total' ? '종합소득 ' : '총급여 ') +
          won(eligible.income) + '이 기준 ' + won(eligible.threshold) + '을 넘습니다. 실제로는 일반형 200만원이 적용될 수 있습니다.');
    } else {
      setText(badge, '일반형은 누구나 가입할 수 있습니다. 서민형은 ' +
        (inc.incomeType === 'total' ? '종합소득 3,800만원' : '총급여 5,000만원') + ' 이하일 때 가능합니다.');
    }

    if (profit <= 0) {
      setClass($('ip-isa-verdict'), 'verdict is-same');
      setText($('ip-isa-title'), '순이익이 없으면 세금도 없습니다');
      setText($('ip-isa-sub'), '손익통산 후 순이익이 0 이하이면 ISA·일반 계좌 모두 과세 대상이 없습니다.');
    } else {
      setClass($('ip-isa-verdict'), 'verdict is-good');
      setText($('ip-isa-title'), 'ISA로 ' + won(r.saving) + ' 절세 — ' + r.typeLabel);
      setText($('ip-isa-sub'), '일반 계좌 ' + won(r.generalTax) + ' → ISA ' + won(r.isaTax) +
        ' · 순이익 ' + won(r.profit) + ' 기준');
    }

    setText($('ip-isa-tax'), won(r.isaTax));
    setText($('ip-isa-tax-note'), '비과세 ' + n0(r.exempt) + ' · 초과 ' + n0(r.taxable) + '에 9.9%');
    setText($('ip-isa-effective'), pct1(r.isaEffectiveRate * 100));
    setText($('ip-isa-effective-note'), '일반 계좌 15.4% 대비');
    setText($('ip-general-tax'), won(r.generalTax));
    setText($('ip-general-tax-note'), '이자·배당 15.4% 과세');
    setText($('ip-isa-saving'), won(r.saving));
    setText($('ip-isa-saving-note'), '비과세 ' + n0(r.exemptSaving) + ' + 저율 ' + n0(r.lowRateSaving));

    var maxTax = Math.max(r.generalTax, r.isaTax, 1);
    var isaWidth = Math.max(4, Math.min(100, r.isaTax / maxTax * 100));
    var genWidth = Math.max(4, Math.min(100, r.generalTax / maxTax * 100));
    setHTML($('ip-isa-bars'),
      '<div class="bar-row wide"><div class="bar-label">ISA</div>' +
      '<div class="bar"><i class="bar-good" style="width:' + isaWidth.toFixed(1) + '%"></i></div>' +
      '<div class="bar-val">' + won(r.isaTax) + '</div></div>' +
      '<div class="bar-row wide"><div class="bar-label">일반 계좌</div>' +
      '<div class="bar"><i class="bar-bad" style="width:' + genWidth.toFixed(1) + '%"></i></div>' +
      '<div class="bar-val">' + won(r.generalTax) + '</div></div>');

    var table = C.isaTable(type);
    var rows = table.map(function (row) {
      var isCurrent = Math.abs(row.profit - profit) < 1;
      var cls = isCurrent ? ' class="is-breakpoint"' : '';
      return '<tr' + cls + '><th scope="row">' + n0(row.profit) + '</th>' +
        cell(n0(row.exempt)) +
        cell(n0(row.taxable)) +
        cell(n0(row.isaTax)) +
        cell(n0(row.generalTax)) +
        cell(n0(row.saving), 'is-plus') + '</tr>';
    });
    setHTML($('ip-isa-table'), rows.join(''));

    var note;
    if (profit <= 0) {
      note = '손실이 난 해에는 ISA·일반 계좌 모두 세금이 없습니다. 다만 ISA는 계좌 안에서 손익을 통산하므로, 다음 해 이익과 상계할 손실로 남겨 두는 편이 유리할 수 있습니다.';
    } else {
      note = '순이익 ' + won(profit) + ' 중 ' + won(Math.min(profit, r.exempt)) + '은 비과세, ' +
        won(r.taxable) + '은 9.9% 분리과세로 ISA 세금은 ' + won(r.isaTax) + '입니다. ' +
        '같은 금액을 일반 계좌에서 이자·배당으로 받으면 15.4%인 ' + won(r.generalTax) +
        '을 내므로 차이는 ' + won(r.saving) + '입니다. ' +
        '비과세 한도를 채우는 데서 ' + won(r.exemptSaving) + ', 초과분의 낮은 세율에서 ' + won(r.lowRateSaving) + '을 아낍니다.';
    }
    setText($('ip-isa-note'), note);
  }

  /* ------------------------------------------------------- 목표 환급 역산 */

  function renderPlan() {
    var inc = incomeInputs();
    var target = numFrom($('ip-target'));
    var plan = C.targetPlan({
      incomeType: inc.incomeType,
      income: inc.income,
      target: target,
      isaBalance: numFrom($('ip-isa-balance')),
      hasIrp: checked($('ip-has-irp')),
      transferWithin60: checked($('ip-transfer-60')),
      decisionTax: optionalNumFrom($('ip-decision-tax'))
    });

    var a = plan.allocation;
    if (!target) {
      setClass($('ip-plan-verdict'), 'verdict is-same');
      setText($('ip-plan-title'), '목표 금액을 입력해 주세요');
      setText($('ip-plan-sub'), '돌려받고 싶은 금액을 넣으면 연금저축·IRP·ISA 전환 배분을 계산합니다.');
      setHTML($('ip-plan-table'), '<tr><td colspan="5" class="is-empty">목표 금액을 입력하면 배분안이 표시됩니다.</td></tr>');
    } else if (plan.reached) {
      setClass($('ip-plan-verdict'), 'verdict is-good');
      setText($('ip-plan-title'), won(plan.credit) + ' 환급 — 이렇게 나눠 넣으세요');
      setText($('ip-plan-sub'), '연금저축 ' + won(a.pension) + ' + IRP ' + won(a.irp) +
        (a.transfer ? ' + ISA 전환 ' + won(a.transfer) : '') +
        ' · 공제대상 ' + won(plan.achievableBase));
    } else {
      setClass($('ip-plan-verdict'), 'verdict is-bad');
      setText($('ip-plan-title'), '목표까지 ' + won(plan.shortfall) + ' 부족합니다');
      setText($('ip-plan-sub'), '이 조건에서 받을 수 있는 최대 세액공제는 ' + won(plan.maxCredit) +
        ' (공제대상 ' + won(plan.maxBase) + ')입니다.');
    }

    setText($('ip-plan-base'), won(plan.requiredBase));
    setText($('ip-plan-base-note'),
      plan.cappedByDecision ? '결정세액 한도에 맞춘 값' : '목표 ÷ ' + plan.rate.label);
    setText($('ip-plan-credit'), won(plan.credit));
    setText($('ip-plan-credit-note'),
      plan.shortfall > 0 ? '최대 ' + won(plan.maxCredit) + '까지 가능' : '공제율 ' + plan.rate.label);
    setText($('ip-plan-cash'), won(a.pension + a.irp));
    setText($('ip-plan-cash-note'),
      a.transfer > 0 ? 'ISA 전환 ' + won(a.transfer) + '은 따로' : '연금계좌에 새로 넣는 돈');
    setText($('ip-plan-short'), plan.shortfall > 0 ? '−' + won(plan.shortfall) : '0원');
    setText($('ip-plan-short-note'),
      plan.cappedByDecision ? '결정세액 한도 적용' : (plan.shortfall > 0 ? '한도 때문에 도달 불가' : '목표 달성'));

    var rate = plan.rate.rate;
    var rows = [];
    rows.push('<tr><th scope="row">①</th><td>연금저축</td>' +
      cell(won(a.pension)) + cell(won(a.pension)) +
      cell(won(Math.round(a.pension * rate))) + '</tr>');
    rows.push('<tr><th scope="row">②</th><td>IRP</td>' +
      cell(won(a.irp)) + cell(won(a.irp)) +
      cell(won(Math.round(a.irp * rate))) + '</tr>');
    rows.push('<tr><th scope="row">③</th><td>ISA 만기전환</td>' +
      cell(won(a.transfer)) + cell(won(a.extra)) +
      cell(won(Math.round(a.extra * rate))) + '</tr>');
    rows.push('<tr class="is-total"><th scope="row"></th><th scope="row">합계</th>' +
      cell(won(a.pension + a.irp + a.transfer)) +
      cell(won(plan.achievableBase)) +
      cell(won(plan.credit)) + '</tr>');
    setHTML($('ip-plan-table'), rows.join(''));

    var note;
    if (!target) {
      note = '목표 환급액을 입력하면 필요한 공제대상액과 계좌별 배분을 계산합니다.';
    } else if (plan.cappedByDecision) {
      note = '올해 결정세액이 ' + won(plan.decisionTax) + '이라 목표를 그 금액으로 맞췄습니다. 결정세액을 넘는 세액공제는 환급되지 않으니, 남은 한도는 다음 해로 미루는 편이 낫습니다.';
    } else if (plan.reached) {
      note = '목표 ' + won(plan.target) + '을 채우려면 공제대상 ' + won(plan.requiredBase) + '이 필요합니다. ' +
        '연금저축 ' + won(a.pension) + '과 IRP ' + won(a.irp) + '로 ' + won(plan.split.pensionIrpCredit) + '을 받고' +
        (a.extra > 0 ? ', ISA 만기잔액 ' + won(a.transfer) + '을 옮겨 ' + won(a.extra) + '을 추가 인정받아 ' + won(plan.split.extraCredit) + '을 더 받습니다.' : '.') +
        ' 연금계좌에 새로 넣는 돈은 ' + won(a.pension + a.irp) + '입니다.' +
        (a.transfer > 0 ? ' ISA 전환금은 이미 굴리던 돈을 옮기는 것이라 새 돈은 아닙니다.' : '');
    } else {
      note = '이 조건의 최대 공제대상은 ' + won(plan.maxBase) + '이고, 세액공제는 ' + won(plan.maxCredit) + '까지입니다. ' +
        '목표 ' + won(plan.target) + '에는 ' + won(plan.shortfall) + '이 모자랍니다. ' +
        (plan.hasIrp ? '' : 'IRP 계좌를 열면 합산 한도가 600만원에서 900만원으로 늘어납니다. ') +
        'ISA 만기잔액이 더 있거나 총급여가 16.5% 구간이면 결과가 달라집니다.';
    }
    setText($('ip-plan-note'), note);
  }

  /* ---------------------------------------------------------------- 렌더 */

  function render() {
    var o = creditOptions();
    var r = C.pensionCredit(o);
    lastCredit = { r: r, o: o };
    renderIncomeHint();
    renderCredit(r);
    renderIsa();
    renderPlan();
  }

  /* -------------------------------------------------------------- 복사 */

  function buildCopyText() {
    if (!lastCredit) return '';
    var r = lastCredit.r;
    var lines = [
      '[ISA·연금저축·IRP 세액공제]',
      (r.rate.incomeType === 'total' ? '종합소득 ' : '총급여 ') + won(r.rate.income) + ' · 공제율 ' + r.rate.label,
      '연금저축 ' + won(r.allocated.pension) + ' · IRP ' + won(r.allocated.irp) + ' · ISA 전환 ' + won(r.input.transfer),
      '공제대상 ' + won(r.recognized.total) + ' (기본 ' + won(r.recognized.base) + ' + 추가 ' + won(r.recognized.extra) + ')',
      '세액공제 ' + won(r.credit),
      '실제 환급 ' + won(r.refund) + (r.capped ? ' (결정세액 한도)' : ''),
      'https://dkdleljh.github.io/tools/isa-pension-calc/'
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
    'ip-income-type': 'salary',
    'ip-income': '50,000,000',
    'ip-pension': '6,000,000',
    'ip-irp': '3,000,000',
    'ip-transfer': '30,000,000',
    'ip-isa-target': 'split',
    'ip-decision-tax': '',
    'ip-isa-type': 'general',
    'ip-isa-profit': '5,000,000',
    'ip-target': '1,500,000',
    'ip-isa-balance': '30,000,000'
  };

  function resetAll() {
    Object.keys(DEFAULTS).forEach(function (id) {
      var el = $(id);
      if (el) el.value = DEFAULTS[id];
    });
    if ($('ip-transfer-60')) $('ip-transfer-60').checked = true;
    if ($('ip-has-irp')) $('ip-has-irp').checked = true;
    render();
  }

  /* -------------------------------------------------------------- 이벤트 */

  var inputs = [].slice.call(document.querySelectorAll('main input, main select'));
  inputs.forEach(function (el) {
    el.addEventListener('input', render);
    el.addEventListener('change', render);
  });

  if ($('ip-copy')) $('ip-copy').addEventListener('click', function () { copySummary(this); });
  if ($('ip-reset')) $('ip-reset').addEventListener('click', function () { resetAll(); });

  render();
})();
