/*!
 * 건강보험료 정산 · 보수월액 연말정산 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.NhisSettlementCalc;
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
  function numVal(id) { var n = Number(String(val(id)).replace(/[^0-9.\-]/g, '')); return isFinite(n) ? n : 0; }
  function checked(id) { var el = $(id); return !!(el && el.checked); }
  function setInputValue(id, v) { var el = $(id); if (el) el.value = v; }
  function setChecked(id, v) { var el = $(id); if (el) el.checked = !!v; }
  function setTag(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = 'tag' + (kind ? ' tag-' + kind : '');
  }
  function won(n) { return C.formatWon(n); }
  function signedWon(n) {
    var v = Math.round(Number(n) || 0);
    if (v > 0) return '+' + C.formatWon(v);
    return C.formatWon(v);
  }

  function lsGet(key, fallback) {
    try {
      if (window.localStorage) {
        var raw = window.localStorage.getItem(key);
        return raw === null || raw === undefined ? fallback : raw;
      }
    } catch (e) { /* 무시 */ }
    return fallback;
  }
  function lsSet(key, value) {
    try { if (window.localStorage) window.localStorage.setItem(key, value); } catch (e) { /* 무시 */ }
  }
  function lsRemove(key) {
    try { if (window.localStorage) window.localStorage.removeItem(key); } catch (e) { /* 무시 */ }
  }

  /* 앱인토스 포팅 훅: 사이트에서는 window.ZenithAIT·ZenithTrack이 없으므로 아무 일도 하지 않는다. */
  var touched = { settle: false, raise: false, extra: false };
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

  var TABS = ['settle', 'raise', 'extra'];
  var LS_CHECK = 'zenith_nhis_settlement_checklist_v1';

  /* ------------------------------------------------------------ 기본값 */

  var ST_DEFAULTS = {
    'st-year': '2026', 'st-pay': '48000000', 'st-work-months': '12', 'st-charge-months': '12',
    'st-prev-wage': '3000000', 'st-paid-health': '1294200', 'st-paid-ltci': '170040', 'st-installments': '1'
  };
  var RT_DEFAULTS = {
    'rt-year': '2026', 'rt-pay': '33000000', 'rt-work-months': '6', 'rt-charge-months': '6', 'rt-prev-wage': '5000000'
  };
  var RS_DEFAULTS = {
    'rs-year': '2026', 'rs-monthly': '3000000', 'rs-prev-wage': '2800000', 'rs-raise-rate': '5',
    'rs-change-month': '4', 'rs-bonus': '0'
  };
  var EX_DEFAULTS = {
    'ex-year': '2026', 'ex-interest': '0', 'ex-dividend': '0', 'ex-business': '30000000',
    'ex-other': '0', 'ex-wage': '0', 'ex-pension': '0'
  };

  /* ------------------------------------------------------ ① 4월 연말정산 */

  function readSettleInput() {
    return {
      year: val('st-year'),
      payTotal: numVal('st-pay'),
      workMonths: numVal('st-work-months'),
      chargeMonths: numVal('st-charge-months'),
      paidMode: checked('st-paid-total') ? 'total' : 'wage',
      prevWage: numVal('st-prev-wage'),
      paidHealth: numVal('st-paid-health'),
      paidLtci: numVal('st-paid-ltci'),
      installments: numVal('st-installments')
    };
  }

  function settleCopyText(r) {
    var lines = [];
    lines.push('[건강보험료 정산 · 연말정산 계산 결과]');
    lines.push('귀속연도: ' + r.year + '년 (정산 반영: ' + (r.year + 1) + '년 4월)');
    lines.push('연간 보수총액 ' + won(numVal('st-pay')) + ' ÷ 근무월수 ' + numVal('st-work-months') + '개월 = 재산정 월 보수월액 ' + won(Math.round(r.wageMonthly)));
    lines.push('새 월 보험료(근로자): 건강보험료 ' + won(r.nextMonthly.healthWorker) + ' + 장기요양보험료 ' + won(r.nextMonthly.ltciWorker) + ' = ' + won(r.nextMonthly.workerTotal));
    lines.push('정산금(근로자 부담): ' + signedWon(r.diff.worker) + ' (건강보험료 ' + signedWon(r.diff.health) + ' · 장기요양보험료 ' + signedWon(r.diff.ltci) + ')');
    lines.push('4월 급여 실부담 예상: ' + won(r.aprilBurden) + (r.kind === 'add' ? ' (4월 보험료 ' + won(r.nextMonthly.workerTotal) + ' + 정산 1회차 ' + won(r.installment.rows.length ? r.installment.rows[0].amount : r.diff.worker) + ')' : ''));
    if (r.kind === 'add') {
      lines.push('분할납부: ' + (r.installment.eligible ? r.installment.count + '회 신청 가능 (본인 부담 10,080원 이상)' : '대상 아님 (10,080원 미만 · 일시납)'));
      if (r.installment.eligible && r.installment.rows.length) {
        lines.push('회차별 납부: ' + r.installment.rows.map(function (row) { return row.no + '회차(' + row.label + ') ' + won(row.amount); }).join(' / '));
      }
    } else if (r.kind === 'refund') {
      lines.push('환급 예상: ' + won(Math.abs(r.diff.worker)));
    } else {
      lines.push('정산금 없음');
    }
    lines.push('(참고용 · 국민건강보험공단 공식 고지액과 다를 수 있음)');
    return lines.join('\n');
  }

  function renderSettle() {
    var r = C.settlement(readSettleInput());
    if (!r.valid) {
      setTag('st-verdict', '–', '');
      setText('st-detail', r.warnings[0] || '값을 입력하면 계산됩니다.');
      setText('st-warn', '');
      setText('st-wage', '–'); setText('st-monthly-worker', '–'); setText('st-diff', '–'); setText('st-april', '–');
      setText('st-wage-caption', '–'); setText('st-year-label', String(r.year));
      ['st-health-total', 'st-health-worker', 'st-health-employer', 'st-ltci-total', 'st-ltci-worker', 'st-ltci-employer', 'st-total-total', 'st-total-worker', 'st-total-employer'].forEach(function (id) { setText(id, '–'); });
      setHTML('st-diff-rows', '<tr><td colspan="4">값을 입력하면 계산합니다.</td></tr>');
      setHTML('st-schedule-rows', '<tr><td colspan="4">값을 입력하면 계산합니다.</td></tr>');
      setText('st-schedule-note', '–');
      setInputValue('st-copy-text', '');
      return;
    }
    var nm = r.nextMonthly;
    setText('st-wage', won(Math.round(r.wageMonthly)));
    setText('st-monthly-worker', won(nm.workerTotal));
    setText('st-diff', signedWon(r.diff.worker));
    setText('st-april', won(r.aprilBurden));
    setText('st-wage-caption', won(Math.round(r.wageMonthly)) + (nm.capped === 'max' ? ' — 상한 적용' : (nm.capped === 'min' ? ' — 하한 적용' : '')));
    setText('st-year-label', String(r.year));
    setText('st-health-total', won(nm.healthTotal));
    setText('st-health-worker', won(nm.healthWorker));
    setText('st-health-employer', won(nm.healthEmployer));
    setText('st-ltci-total', won(nm.ltciTotal));
    setText('st-ltci-worker', won(nm.ltciWorker));
    setText('st-ltci-employer', won(nm.ltciEmployer));
    setText('st-total-total', won(nm.total));
    setText('st-total-worker', won(nm.workerTotal));
    setText('st-total-employer', won(nm.employerTotal));

    var diffRows = [
      { label: '재산정 보험료 (× ' + numVal('st-charge-months') + '개월)', h: r.newAnnual.healthWorker, l: r.newAnnual.ltciWorker },
      { label: '기납부 보험료', h: r.paid.health, l: r.paid.ltci },
      { label: (r.diff.worker >= 0 ? '차액 (추가 납부)' : '차액 (환급)'), h: r.diff.health, l: r.diff.ltci, strong: true }
    ];
    setHTML('st-diff-rows', diffRows.map(function (row) {
      return '<tr' + (row.strong ? ' class="is-next"' : '') + '><th scope="row">' + esc(row.label) + '</th>' +
        '<td data-label="건강보험료">' + signedWon(row.h) + '</td>' +
        '<td data-label="장기요양보험료">' + signedWon(row.l) + '</td>' +
        '<td data-label="합계">' + signedWon(row.h + row.l) + '</td></tr>';
    }).join(''));

    /* 회차별 납부표 */
    if (r.kind === 'add') {
      var eligible = r.installment.eligible;
      var rows = eligible && r.installment.rows.length ? r.installment.rows : [{ no: 1, label: '4월', month: 4, nextYear: false, amount: r.diff.worker }];
      var cumulative = 0;
      setHTML('st-schedule-rows', rows.map(function (row) {
        cumulative += row.amount;
        return '<tr><th scope="row">' + row.no + '회차</th><td data-label="고지 월">' + esc(row.label) + '</td>' +
          '<td data-label="납부액">' + won(row.amount) + '</td><td data-label="누적">' + won(cumulative) + '</td></tr>';
      }).join(''));
      if (!eligible) {
        setText('st-schedule-note', '본인 부담 정산액 ' + won(r.diff.worker) + '은 분할납부 기준(10,080원) 미만이라 4월 급여에서 일시납합니다.');
      } else if (r.installment.count === 1) {
        setText('st-schedule-note', '본인 부담 정산액이 10,080원 이상이면 최대 12회까지 분할할 수 있습니다(회사가 공단에 신청). 지금은 일시납(1회)으로 계산했습니다.');
      } else {
        setText('st-schedule-note', r.installment.count + '회 분할납부 — 회차별 균등분할(10원 미만은 1회차 합산). 회사가 4월 보험료 납부기한까지 공단에 신청해야 합니다.');
      }
    } else if (r.kind === 'refund') {
      setHTML('st-schedule-rows', '<tr><td colspan="4">환급 예상 ' + won(Math.abs(r.diff.worker)) + ' — 회사가 공단에서 반환받아 근로자와 정산합니다. 분할납부 대상이 아닙니다.</td></tr>');
      setText('st-schedule-note', '환급금은 4월 급여 공제액에서 차감되거나 회사를 통해 지급됩니다.');
    } else {
      setHTML('st-schedule-rows', '<tr><td colspan="4">정산금이 없습니다. 새 보수월액 기준 월 보험료만 적용됩니다.</td></tr>');
      setText('st-schedule-note', '정산할 차액이 없어 4월 급여에서는 새 월 보험료만 공제됩니다.');
    }

    var detail = '보수총액 ' + won(numVal('st-pay')) + ' ÷ ' + numVal('st-work-months') + '개월 = 월 ' + won(Math.round(r.wageMonthly)) +
      ' → 근로자 월 보험료 ' + won(nm.workerTotal) + '. ';
    if (r.kind === 'add') detail += '기납부 ' + won(r.paid.worker) + ' 대비 ' + won(r.diff.worker) + ' 추가 납부.';
    else if (r.kind === 'refund') detail += '기납부 ' + won(r.paid.worker) + ' 대비 ' + won(Math.abs(r.diff.worker)) + ' 환급 예상.';
    else detail += '기납부 ' + won(r.paid.worker) + '과 같아 정산금이 없습니다.';
    setText('st-detail', detail);

    if (r.kind === 'add') {
      setTag('st-verdict', r.installment.eligible && r.installment.count > 1 ? '추가 납부 · ' + r.installment.count + '회 분할' : '추가 납부', 'bad');
    } else if (r.kind === 'refund') {
      setTag('st-verdict', '환급 예상', 'good');
    } else {
      setTag('st-verdict', '정산 없음', '');
    }

    var warns = r.warnings.slice();
    if (nm.capped === 'max') warns.push('보수월액이 상한을 넘어 월 보험료 상한(' + won(nm.healthTotal) + ')이 적용되었습니다.');
    if (nm.capped === 'min') warns.push('보수월액이 낮아 월 보험료 하한(' + won(nm.healthTotal) + ')이 적용되었습니다.');
    setText('st-warn', warns.join(' '));
    setInputValue('st-copy-text', settleCopyText(r));
    if (touched.settle) {
      AIT('settle', '건강보험료 연말정산', '정산금 ' + signedWon(r.diff.worker), [
        { label: '정산금 (근로자)', value: r.diff.worker, format: 'won', better: 'lower' },
        { label: '새 월 보험료 (근로자)', value: nm.workerTotal, format: 'won', better: 'lower' }
      ]);
    }
  }

  /* ------------------------------------------------- ② 퇴직정산·연봉 인상 */

  function renderRetire() {
    var r = C.settlement({
      year: val('rt-year'), payTotal: numVal('rt-pay'), workMonths: numVal('rt-work-months'),
      chargeMonths: numVal('rt-charge-months'), paidMode: 'wage', prevWage: numVal('rt-prev-wage'), installments: 1
    });
    if (!r.valid) {
      setTag('rt-verdict', '–', '');
      setText('rt-detail', r.warnings[0] || '값을 입력하면 계산됩니다.');
      setText('rt-wage', '–'); setText('rt-worker', '–'); setText('rt-health', '–'); setText('rt-ltci', '–');
      setHTML('rt-rows', '<tr><td colspan="4">값을 입력하면 계산합니다.</td></tr>');
      return null;
    }
    setText('rt-wage', won(Math.round(r.wageMonthly)));
    setText('rt-worker', signedWon(r.diff.worker));
    setText('rt-health', signedWon(r.diff.health));
    setText('rt-ltci', signedWon(r.diff.ltci));
    var rows = [
      { label: '재산정 보험료 (× ' + numVal('rt-charge-months') + '개월)', h: r.newAnnual.healthWorker, l: r.newAnnual.ltciWorker },
      { label: '기납부 보험료', h: r.paid.health, l: r.paid.ltci },
      { label: (r.diff.worker >= 0 ? '퇴직정산금 (추가 납부)' : '퇴직정산금 (환급)'), h: r.diff.health, l: r.diff.ltci, strong: true }
    ];
    setHTML('rt-rows', rows.map(function (row) {
      return '<tr' + (row.strong ? ' class="is-next"' : '') + '><th scope="row">' + esc(row.label) + '</th>' +
        '<td data-label="건강보험료">' + signedWon(row.h) + '</td>' +
        '<td data-label="장기요양보험료">' + signedWon(row.l) + '</td>' +
        '<td data-label="합계">' + signedWon(row.h + row.l) + '</td></tr>';
    }).join(''));
    if (r.kind === 'add') setTag('rt-verdict', '퇴직정산 · 추가 납부', 'bad');
    else if (r.kind === 'refund') setTag('rt-verdict', '퇴직정산 · 환급', 'good');
    else setTag('rt-verdict', '정산 없음', '');
    setText('rt-detail', '퇴직 연도 보수총액 ' + won(numVal('rt-pay')) + ' ÷ ' + numVal('rt-work-months') + '개월 = 월 ' + won(Math.round(r.wageMonthly)) +
      ' → 근로자 월 보험료 ' + won(r.nextMonthly.workerTotal) + ' × ' + numVal('rt-charge-months') + '개월 − 기납부 ' + won(r.paid.worker) + ' = ' + signedWon(r.diff.worker));
    if (touched.raise) {
      AIT('raise', '퇴직정산', '퇴직정산금 ' + signedWon(r.diff.worker), [
        { label: '퇴직정산금 (근로자)', value: r.diff.worker, format: 'won', better: 'lower' }
      ]);
    }
    return r;
  }

  function readRaiseInput() {
    return {
      year: val('rs-year'), curMonthly: numVal('rs-monthly'), prevWage: numVal('rs-prev-wage'),
      raiseRate: numVal('rs-raise-rate'), changeMonth: numVal('rs-change-month'), bonus: numVal('rs-bonus')
    };
  }

  function renderRaise() {
    var r = C.raiseSim(readRaiseInput());
    if (!r.valid) {
      setTag('rs-verdict', '–', '');
      setText('rs-detail', r.warnings[0] || '값을 입력하면 계산됩니다.');
      setText('rs-pay-year', '–'); setText('rs-settle-a', '–'); setText('rs-settle-b', '–'); setText('rs-next-monthly', '–');
      setHTML('rs-rows', '<tr><td colspan="3">값을 입력하면 계산합니다.</td></tr>');
      setText('rs-advice', '값을 입력하면 안내합니다.');
      setText('rs-note', '–');
      return null;
    }
    setText('rs-pay-year', won(Math.round(r.payTotal)));
    setText('rs-settle-a', signedWon(r.settleA));
    setText('rs-settle-b', signedWon(r.settleB));
    setText('rs-next-monthly', won(r.nextMonthly.workerTotal));
    var rows = [
      ['귀속연도 예상 보수총액', won(Math.round(r.payTotal)), won(Math.round(r.payTotal))],
      ['올해 적용 보수월액', won(numVal('rs-prev-wage')) + ' (12개월)', r.monthsAtCur > 0 ? won(numVal('rs-prev-wage')) + ' (' + r.monthsAtCur + '개월) + ' + won(Math.round(r.raisedMonthlyPay)) + ' (' + r.monthsAtRaised + '개월)' : won(Math.round(r.raisedMonthlyPay)) + ' (12개월)'],
      ['연간 기납부 보험료 (근로자)', won(r.paidA), won(r.paidB)],
      ['내년 4월 정산 (근로자)', signedWon(r.settleA), signedWon(r.settleB)],
      ['인상 반영 월 추가 부담 (근로자)', '0원', (r.monthlyDelta >= 0 ? '+' : '') + won(r.monthlyDelta) + ' × ' + r.monthsAtRaised + '개월'],
      ['4월 이후 새 월 보험료 (근로자)', won(r.nextMonthly.workerTotal), won(r.nextMonthly.workerTotal)],
      ['4월 급여 실부담 예상', won(r.aprilA), won(r.aprilB)]
    ];
    setHTML('rs-rows', rows.map(function (row) {
      return '<tr><th scope="row">' + esc(row[0]) + '</th><td data-label="A안">' + esc(row[1]) + '</td><td data-label="B안">' + esc(row[2]) + '</td></tr>';
    }).join(''));

    if (r.settleA <= 0 && r.settleB <= 0) {
      setTag('rs-verdict', r.settleA < 0 ? '정산 환급 예상' : '정산 없음', r.settleA < 0 ? 'good' : '');
    } else if (r.settleA > 0 && r.settleB >= 0 && r.settleB < r.settleA) {
      setTag('rs-verdict', '변경 신청 시 정산 ' + won(r.settleA - r.settleB) + ' 감소', 'good');
    } else {
      setTag('rs-verdict', '4월 추가 납부 예상', 'bad');
    }
    setText('rs-detail', '연간 보수총액 ' + won(Math.round(r.payTotal)) + ' ÷ 12개월 = 새 보수월액 ' + won(Math.round(r.newWageMonthly)) +
      ' → 새 월 보험료(근로자) ' + won(r.nextMonthly.workerTotal) + ' (기존 ' + won(r.baseMonthly.workerTotal) + ').');

    var advice;
    if (r.settleA > 0) {
      advice = 'A안(변경 신청 안 함)은 내년 4월에 ' + won(r.settleA) + '을 한 번에 냅니다' + (r.eligibleA ? '(10,080원 이상이라 12회 분할 신청 가능)' : '(10,080원 미만이라 분할 대상 아님)') + '. ';
      if (r.monthsAtRaised > 0) {
        advice += 'B안(변경 신청)은 ' + r.changeMonth + '월부터 매달 ' + won(Math.abs(r.monthlyDelta)) + '씩 ' + r.monthsAtRaised + '개월 더 내고 4월 정산은 ' + signedWon(r.settleB) + '으로 줄어듭니다. ';
      }
      advice += '두 안의 1년 총 부담은 같고 납부 시점만 달라지므로, 4월 목돈이 부담되면 변경 신청이 유리합니다. 상시 100명 이상 사업장은 변경 신청이 의무입니다(14일 이전 변경 → 당월 15일까지, 15일 이후 → 다음 달 15일까지).';
    } else if (r.settleA < 0) {
      advice = '이번 조건에서는 4월 정산이 ' + won(Math.abs(r.settleA)) + ' 환급으로 끝나 변경 신청의 이점이 없습니다. 인상·성과급이 없었다면 정산금이 0원입니다.';
    } else {
      advice = '보수 변화가 없어 정산금이 0원입니다. 기존 보수월액과 실제 월 보수만 같으면 4월 정산은 생기지 않습니다.';
    }
    setText('rs-advice', advice);
    setText('rs-note', 'A안·B안의 1년 총 부담은 정산으로 맞춰지므로 사실상 같습니다. 차이는 4월에 목돈으로 내는지, 남은 달에 나눠 내는지입니다. 인상 후 보수월액이 기존보다 낮아지면(감봉) 반대 방향으로 정산됩니다.');
    if (touched.raise) {
      AIT('raise', '연봉 인상·성과급', '4월 정산 ' + signedWon(r.settleA), [
        { label: '4월 정산 예상 (근로자)', value: r.settleA, format: 'won', better: 'lower' },
        { label: '4월 이후 월 보험료 (근로자)', value: r.nextMonthly.workerTotal, format: 'won', better: 'lower' }
      ]);
    }
    return { r: r, retire: null, touchedFlag: touched.raise };
  }

  /* --------------------------------------------- ③ 보수 외 소득·체크리스트 */

  function readExtraInput() {
    return {
      year: val('ex-year'), interest: numVal('ex-interest'), dividend: numVal('ex-dividend'),
      business: numVal('ex-business'), other: numVal('ex-other'), wageExtra: numVal('ex-wage'),
      pension: numVal('ex-pension'), financeTaxed: checked('ex-finance-taxed')
    };
  }

  function extraCopyText(r) {
    var lines = [];
    lines.push('[보수 외 소득월액보험료 계산 결과]');
    lines.push('귀속연도: ' + r.year + '년');
    lines.push('합산 보수 외 소득: ' + won(r.total) + ' · 2,000만원 초과분: ' + won(r.over));
    lines.push('보수 외 소득월액: ' + won(Math.round(r.incomeMonthly)));
    lines.push('월 보험료(본인 전액): 건강보험료 ' + won(r.health) + ' + 장기요양보험료 ' + won(r.ltci) + ' = ' + won(r.monthlyTotal));
    lines.push('연간 예상: ' + won(r.annual));
    if (r.financeExcluded > 0) lines.push('분리과세 이자·배당 ' + won(r.financeExcluded) + '은 1,000만원 이하라 합산에서 제외');
    lines.push('(참고용 · 국민건강보험공단 공식 고지액과 다를 수 있음)');
    return lines.join('\n');
  }

  function renderExtra() {
    var r = C.outsideIncome(readExtraInput());
    setText('ex-total', won(r.total));
    setText('ex-over', won(r.over));
    setText('ex-monthly', won(Math.round(r.incomeMonthly)));
    setText('ex-health', won(r.health));
    setText('ex-ltci', won(r.ltci));
    setText('ex-month-total', won(r.monthlyTotal));
    setText('ex-annual', won(r.annual));

    setHTML('ex-rows', r.items.map(function (it) {
      return '<tr><th scope="row">' + esc(it.label) + '</th>' +
        '<td data-label="연간 소득금액">' + won(it.amount) + '</td>' +
        '<td data-label="초과분 안분액">' + won(it.excessShare) + '</td>' +
        '<td data-label="평가율">' + Math.round(it.evalRate * 100) + '%</td>' +
        '<td data-label="평가 반영액">' + won(it.weighted) + '</td></tr>';
    }).join(''));

    if (!r.valid) {
      setTag('ex-verdict', '부과 대상 아님', 'good');
      setText('ex-detail', '합산 보수 외 소득 ' + won(r.total) + '이 연 2,000만원 이하라 보수 외 소득월액보험료가 없습니다.');
    } else {
      setTag('ex-verdict', '부과 대상 · 월 ' + won(r.monthlyTotal), 'bad');
      setText('ex-detail', '합산 ' + won(r.total) + ' − 2,000만원 = 초과분 ' + won(r.over) + ' ÷ 12 = 월 ' + won(r.monthlyExcess) + '을 소득 종류 비중으로 안분·평가 → 소득월액 ' + won(Math.round(r.incomeMonthly)) + ' × 7.19% = 월 ' + won(r.monthlyTotal) + ' (본인 전액 부담).');
    }
    var warns = [];
    if (r.financeExcluded > 0) warns.push('분리과세 이자·배당 ' + won(r.financeExcluded) + '은 합계 1,000만원 이하라 합산에서 제외했습니다.');
    if (r.capped) warns.push('소득월액보험료 상한(' + won(r.capApplied) + ')이 적용되었습니다.');
    setText('ex-warn', warns.join(' '));
    setInputValue('ex-copy-text', extraCopyText(r));
    if (touched.extra) {
      AIT('extra', '보수 외 소득월액보험료', r.valid ? '월 ' + won(r.monthlyTotal) : '부과 대상 아님', [
        { label: '월 보험료 (본인 전액)', value: r.monthlyTotal, format: 'won', better: 'lower' },
        { label: '연간 예상', value: r.annual, format: 'won', better: 'lower' }
      ]);
    }
  }

  /* ------------------------------------------------------------ 체크리스트 */

  var ckState = {};
  try {
    var rawCk = lsGet(LS_CHECK, '{}');
    var parsedCk = JSON.parse(rawCk || '{}');
    if (parsedCk && typeof parsedCk === 'object') ckState = parsedCk;
  } catch (e) { ckState = {}; }

  function ckDoneCount() {
    var n = 0;
    C.CHECKLIST.forEach(function (item) { if (ckState[item.id]) n++; });
    return n;
  }

  function renderChecklist() {
    var host = $('ck-list');
    if (host) {
      var lastGroup = '';
      var html = '';
      C.CHECKLIST.forEach(function (item) {
        if (item.group !== lastGroup) {
          lastGroup = item.group;
          html += '<li class="ck-group" role="presentation"><strong>' + esc(item.group) + '</strong></li>';
        }
        var on = !!ckState[item.id];
        html += '<li' + (on ? ' class="is-done"' : '') + '>' +
          '<input type="checkbox" id="' + esc(item.id) + '" data-ck="1"' + (on ? ' checked' : '') + '>' +
          '<label for="' + esc(item.id) + '">' + esc(item.text) + '</label></li>';
      });
      host.innerHTML = html;
    }
    setText('ck-progress', ckDoneCount() + ' / ' + C.CHECKLIST.length + ' 완료');
  }

  function saveChecklist() {
    lsSet(LS_CHECK, JSON.stringify(ckState));
    setText('ck-save-msg', '이 기기에 저장했습니다.');
  }

  /* ------------------------------------------------------------ 탭 전환 */

  function tabKeyFromHash() {
    var hash = String((window.location && window.location.hash) || '').replace('#', '');
    return TABS.indexOf(hash) >= 0 ? hash : TABS[0];
  }

  function showTab(key) {
    TABS.forEach(function (k) {
      var tab = $('tab-' + k), panel = $('panel-' + k);
      var on = k === key;
      if (tab) {
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.tabIndex = on ? 0 : -1;
        if (tab.classList && tab.classList.toggle) tab.classList.toggle('is-active', on);
      }
      if (panel) panel.hidden = !on;
    });
    try {
      if (history && history.replaceState) history.replaceState(null, '', '#' + key);
      else if (window.location) window.location.hash = '#' + key;
    } catch (e) { /* 무시 */ }
  }

  function syncTabFromHash() { showTab(tabKeyFromHash()); renderAll(); }

  function renderAll() {
    renderSettle();
    renderRetire();
    renderRaise();
    renderExtra();
  }

  /* ------------------------------------------------------------ 복사 */

  function bindCopy(btnId, boxId, statusId, slot) {
    var btn = $(btnId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var box = $(boxId);
      if (!box) return;
      box.value = box.value || '';
      var ok = false;
      var legacy = function () {
        try {
          box.focus && box.focus();
          box.select && box.select();
          return !!(document.execCommand && document.execCommand('copy'));
        } catch (e2) { return false; }
      };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          var promise = navigator.clipboard.writeText(box.value);
          ok = true;
          if (promise && typeof promise.then === 'function') {
            promise.then(function () {
              setText(statusId, '결과를 복사했습니다.');
            }, function () {
              var fallbackOk = legacy();
              setText(statusId, fallbackOk ? '결과를 복사했습니다.' : '복사가 안 되면 텍스트를 직접 선택해 복사하세요.');
            });
          }
        }
      } catch (e) { ok = false; }
      if (!ok) { ok = legacy(); }
      setText(statusId, ok ? '결과를 복사했습니다.' : '복사가 안 되면 텍스트를 직접 선택해 복사하세요.');
      if (ok) {
        try {
          if (window.zenithTrackCopy) window.zenithTrackCopy();
          if (window.ZenithTrack && window.ZenithTrack.calcComplete) window.ZenithTrack.calcComplete(slot);
        } catch (e3) { /* 무시 */ }
      }
    });
  }

  /* ------------------------------------------------------------ 입력 연결 */

  ['st-year', 'st-pay', 'st-work-months', 'st-charge-months', 'st-paid-wage', 'st-paid-total',
    'st-prev-wage', 'st-paid-health', 'st-paid-ltci', 'st-installments'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { touched.settle = true; renderSettle(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });

  ['rt-year', 'rt-pay', 'rt-work-months', 'rt-charge-months', 'rt-prev-wage'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { touched.raise = true; renderRetire(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });

  ['rs-year', 'rs-monthly', 'rs-prev-wage', 'rs-raise-rate', 'rs-change-month', 'rs-bonus'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { touched.raise = true; renderRaise(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });

  ['ex-year', 'ex-interest', 'ex-dividend', 'ex-business', 'ex-other', 'ex-wage', 'ex-pension', 'ex-finance-taxed'].forEach(function (id) {
    var el = $(id);
    if (!el) return;
    var on = function () { touched.extra = true; renderExtra(); };
    el.addEventListener('input', on);
    el.addEventListener('change', on);
  });

  (function bindChecklist() {
    var host = $('ck-list');
    if (!host) return;
    host.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || !t.id) return;
      ckState[t.id] = !!t.checked;
      var li = t.parentNode;
      if (li && li.classList && li.classList.toggle) li.classList.toggle('is-done', !!t.checked);
      setText('ck-progress', ckDoneCount() + ' / ' + C.CHECKLIST.length + ' 완료');
      saveChecklist();
      touched.extra = true;
      AIT('extra', '정산 체크리스트', '체크리스트 ' + ckDoneCount() + ' / ' + C.CHECKLIST.length,
        [{ label: '완료 항목', value: ckDoneCount(), format: 'count', better: 'higher' }]);
    });
  })();

  (function bindTabs() {
    TABS.forEach(function (key) {
      var tab = $('tab-' + key);
      if (!tab) return;
      tab.addEventListener('click', function () { touched[key] = true; showTab(key); renderAll(); });
      tab.addEventListener('keydown', function (ev) {
        if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
        var idx = TABS.indexOf(key);
        var next = TABS[(idx + (ev.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
        if (ev.preventDefault) ev.preventDefault();
        showTab(next);
        renderAll();
        var nextTab = $('tab-' + next);
        if (nextTab && nextTab.focus) nextTab.focus();
      });
    });
  })();

  (function bindChips() {
    var chips = document.querySelectorAll ? document.querySelectorAll('.preset-chip') : [];
    [].slice.call(chips).forEach(function (chip) {
      chip.addEventListener('click', function () {
        var raw = chip.getAttribute('data-set');
        if (!raw) return;
        var set;
        try { set = JSON.parse(raw); } catch (e) { return; }
        Object.keys(set).forEach(function (id) { setInputValue(id, String(set[id])); });
        Object.keys(set).forEach(function (id) {
          if (id.indexOf('st-') === 0) touched.settle = true;
          else if (id.indexOf('rt-') === 0 || id.indexOf('rs-') === 0) touched.raise = true;
          else if (id.indexOf('ex-') === 0) touched.extra = true;
        });
        renderAll();
      });
    });
  })();

  (function bindResetSettle() {
    var btn = $('st-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Object.keys(ST_DEFAULTS).forEach(function (k) { setInputValue(k, ST_DEFAULTS[k]); });
      setChecked('st-paid-wage', true);
      setChecked('st-paid-total', false);
      touched.settle = true;
      renderSettle();
    });
  })();

  (function bindResetRaise() {
    var btn = $('rt-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Object.keys(RT_DEFAULTS).forEach(function (k) { setInputValue(k, RT_DEFAULTS[k]); });
      Object.keys(RS_DEFAULTS).forEach(function (k) { setInputValue(k, RS_DEFAULTS[k]); });
      touched.raise = true;
      renderRetire();
      renderRaise();
    });
  })();

  (function bindResetExtra() {
    var btn = $('ex-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      Object.keys(EX_DEFAULTS).forEach(function (k) { setInputValue(k, EX_DEFAULTS[k]); });
      setChecked('ex-finance-taxed', true);
      touched.extra = true;
      renderExtra();
    });
  })();

  (function bindResetChecklist() {
    var btn = $('ck-reset');
    if (!btn) return;
    btn.addEventListener('click', function () {
      ckState = {};
      lsRemove(LS_CHECK);
      renderChecklist();
      setText('ck-save-msg', '체크리스트를 초기화했습니다.');
    });
  })();

  bindCopy('st-copy', 'st-copy-text', 'st-copy-status', 'settle');
  bindCopy('rt-copy', 'rt-copy-text', 'rt-copy-status', 'raise');
  bindCopy('ex-copy', 'ex-copy-text', 'ex-copy-status', 'extra');

  /* 초기화 */
  if ($('st-paid-wage') && $('st-paid-wage').checked === undefined) $('st-paid-wage').checked = true;
  renderRetire();
  renderChecklist();
  renderAll();
  syncTabFromHash();
  try { window.addEventListener('hashchange', syncTabFromHash); } catch (e) { /* 무시 */ }

  /* 앱인토스 포팅 빌드 확인용 표식 */
  try { document.documentElement.setAttribute('data-nhis-settlement-ready', '1'); } catch (e) { /* 무시 */ }
})();
