/*!
 * 전기요금 누진제 · 복지할인 · 냉난방비 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.ElectricityBillCalc;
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

  function won(n) { return C.formatWon(n); }
  function num(n) { return C.formatNumber(n); }

  function signedWon(n) {
    if (n > 0) return '+' + won(n);
    if (n < 0) return '-' + won(Math.abs(n));
    return '0원';
  }

  function optionLabel(list, key) {
    for (var i = 0; i < list.length; i++) { if (list[i].key === key) return list[i].label; }
    return list[0].label;
  }

  /* 앱인토스 포팅 훅: 사이트에서는 window.ZenithAIT·ZenithTrack이 없으므로 아무 일도 하지 않는다. */
  var touched = { bill: false, sim: false, rates: false };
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

  /* ------------------------------------------------------------ 탭 전환 */

  var TAB_IDS = ['bill', 'sim', 'rates'];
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
    if (idx > 0 && tabs[idx] && tabs[idx].getAttribute('aria-selected') !== 'true') {
      selectTab(idx, false);
    }
  }

  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('hashchange', syncTabFromHash);

  /* -------------------------------------------- 1. 월 전기요금 계산 */

  function billInputs() {
    return {
      kwh: val('bill-kwh'),
      month: val('bill-month'),
      voltage: val('bill-voltage'),
      welfare: val('bill-welfare'),
      household: val('bill-household')
    };
  }

  function breakdownRow(label, amount, note, cls) {
    return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th scope="row">' + esc(label) + '</th>' +
      '<td data-label="금액">' + esc(won(amount)) + '</td>' +
      '<td data-label="계산">' + esc(note || '') + '</td></tr>';
  }

  function billBreakdownHtml(r) {
    var rows = [];
    rows.push(breakdownRow('기본요금 (' + r.tierName + ')', r.base, num(r.kwh) + 'kWh → ' + r.tierName + ' 기본요금'));
    for (var i = 0; i < r.tiers.length; i++) {
      var t = r.tiers[i];
      var name = t.tier === 4 ? '슈퍼유저요금' : t.tier + '단계 전력량요금';
      rows.push(breakdownRow(name, t.amount, num(t.kwh) + 'kWh × ' + t.rate + '원'));
    }
    rows.push(breakdownRow('전력량요금 합계', r.energy, '구간별 합산 (원 미만 절사)'));
    rows.push(breakdownRow('기후환경요금', r.climate, num(r.kwh) + 'kWh × 9.0원'));
    rows.push(breakdownRow('연료비조정요금', r.fuel, num(r.kwh) + 'kWh × 5.0원 (2027년 1분기)'));
    rows.push(breakdownRow('전기요금 소계', r.subtotal, '기본 + 전력량 + 기후환경 + 연료비조정'));
    if (r.extraReduction > 0) {
      rows.push(breakdownRow('200kWh 이하 추가감액', -r.extraReduction, '복지할인 대상 · 한도 ' + num(r.extraReductionLimit) + '원'));
    }
    if (r.welfareAmount > 0) {
      var note = r.welfareParts.map(function (p) { return p.label + ' ' + won(p.amount); }).join(' + ');
      rows.push(breakdownRow('복지할인', -r.welfareAmount, note));
    }
    rows.push(breakdownRow('전기요금계', r.charge, '할인 반영 후' + (r.voltage === 'low' ? ' (월간 최저요금 1,000원)' : '')));
    rows.push(breakdownRow('부가가치세 (10%)', r.vat, num(r.charge) + '원 × 10% · 원 미만 반올림'));
    rows.push(breakdownRow('전력산업기반기금 (2.7%)', r.fund, num(r.charge) + '원 × 2.7% · 10원 미만 절사'));
    rows.push(breakdownRow('청구 합계', r.total, '10원 미만 절사', 'is-total'));
    return rows.join('');
  }

  function renderBill() {
    var input = billInputs();
    var r = C.calcBill(input);
    if (!r.valid) {
      setTag('bill-verdict', '입력 확인', 'bad');
      setText('bill-detail', r.reason);
      setText('bill-next', '사용량을 바꾸면 다시 계산합니다.');
      setText('bill-note', '');
      ['bill-base', 'bill-energy', 'bill-climatefuel', 'bill-tax', 'bill-perkwh', 'bill-tier'].forEach(function (id) { setText(id, '–'); });
      setHTML('bill-rows', '<tr><th scope="row">–</th><td data-label="금액">–</td><td data-label="계산">–</td></tr>');
      setHTML('bill-compare-rows', '');
      return null;
    }

    var discountText = [];
    if (r.welfareLabel && r.welfareLabel !== '복지할인 없음') discountText.push(r.welfareLabel);
    else discountText.push('복지할인 없음');

    setTag('bill-verdict', won(r.total), r.total >= 100000 ? 'bad' : 'good');
    setText('bill-detail', num(r.kwh) + 'kWh · ' + r.seasonLabel + ' · ' + r.voltageName + ' · 부가세·기금 포함 · ' + discountText.join(' / '));

    if (r.nextTier && r.nextTier.exists) {
      var nt = r.nextTier;
      var jumpText = nt.nextTier === 3
        ? '슈퍼유저 단가 ' + r.superRate + '원/kWh가 붙습니다'
        : '기본요금이 ' + num(r.base) + '→' + num(nt.nextBase) + '원으로 오르고, 1kWh만 넘겨도 청구액이 +' + num(nt.jumpCost) + '원';
      setText('bill-next', nt.nextLabel + '(' + num(nt.boundary) + 'kWh)까지 ' + num(nt.remaining) + 'kWh 남음 — ' + jumpText);
      setText('bill-nextboundary', nt.remaining + 'kWh');
      var nbEl = $('bill-nextboundary-note');
      if (nbEl) nbEl.textContent = nt.nextLabel + ' ' + num(nt.boundary) + 'kWh 경계까지';
    } else {
      setText('bill-next', '이미 최고 구간(3단계)입니다 — 지금은 다음 구간 경계가 없습니다.');
      setText('bill-nextboundary', '최고 구간');
    }
    setText('bill-note', '지금 사용량에서 1kWh 더 쓰면 ' + signedWon(r.stepCost) + ' · 1kWh당 평균 ' + num(r.perKwh) + '원' +
      (r.compare ? ' · 같은 사용량이 고압이면 ' + won(r.compare.saving) + ' 절약(' + r.compare.savingPct + '%)' : ''));

    setText('bill-base', won(r.base));
    setText('bill-energy', won(r.energy));
    setText('bill-climatefuel', won(r.climate + r.fuel));
    setText('bill-tax', won(r.vat + r.fund));
    setText('bill-perkwh', num(r.perKwh) + '원');
    setText('bill-tier', r.tierName + (r.superKwh > 0 ? ' + 슈퍼유저' : ''));

    var baseNote = $('bill-base-note');
    if (baseNote) baseNote.textContent = r.tierName + ' 기본요금 (' + num(r.kwh) + 'kWh)';
    var taxNote = $('bill-tax-note');
    if (taxNote) taxNote.textContent = '부가세 ' + num(r.vat) + ' + 기금 ' + num(r.fund);

    setHTML('bill-rows', billBreakdownHtml(r));

    if (r.compare) {
      setHTML('bill-compare-rows',
        '<tr><th scope="row">주택용 저압</th><td data-label="청구 합계">' + won(r.compare.low) + '</td><td data-label="차이">기준</td></tr>' +
        '<tr><th scope="row">주택용 고압</th><td data-label="청구 합계">' + won(r.compare.high) + '</td><td data-label="차이">-' + won(r.compare.saving) + ' (' + r.compare.savingPct + '%)</td></tr>' +
        '<tr class="is-total"><th scope="row">차이</th><td data-label="청구 합계">' + won(r.compare.saving) + '</td><td data-label="차이">아파트 단일계약 등 고압 공급 시</td></tr>');
    }

    var box = $('bill-copy-text');
    if (box) box.value = copyBillText(r);
    renderSaved();

    return { kwh: r.kwh, total: r.total, tier: r.tierName };
  }

  function copyBillText(r) {
    var lines = [];
    lines.push('[전기요금 계산 — ' + num(r.kwh) + 'kWh · ' + r.month + '월 · ' + r.voltageName + ']');
    lines.push('· 예상 청구액: ' + won(r.total) + ' (부가세·전력산업기반기금 포함, 10원 미만 절사)');
    lines.push('· 기본요금: ' + won(r.base) + ' (' + r.tierName + ')');
    for (var i = 0; i < r.tiers.length; i++) {
      var t = r.tiers[i];
      lines.push('  - ' + (t.tier === 4 ? '슈퍼유저' : t.tier + '단계') + ' ' + num(t.kwh) + 'kWh × ' + t.rate + '원 = ' + won(t.amount));
    }
    lines.push('· 전력량요금: ' + won(r.energy));
    lines.push('· 기후환경요금: ' + won(r.climate) + ' · 연료비조정요금: ' + won(r.fuel));
    lines.push('· 전기요금 소계: ' + won(r.subtotal));
    if (r.extraReduction > 0) lines.push('· 200kWh 이하 추가감액: -' + won(r.extraReduction));
    if (r.welfareAmount > 0) lines.push('· 복지할인: -' + won(r.welfareAmount) + ' (' + r.welfareLabel + ')');
    lines.push('· 전기요금계: ' + won(r.charge) + ' · 부가가치세: ' + won(r.vat) + ' · 기금: ' + won(r.fund));
    lines.push('· 청구 합계: ' + won(r.total) + ' · 1kWh당 평균 ' + num(r.perKwh) + '원');
    if (r.nextTier && r.nextTier.exists) {
      lines.push('· 다음 구간(' + r.nextTier.nextLabel + ' ' + num(r.nextTier.boundary) + 'kWh)까지 ' + num(r.nextTier.remaining) + 'kWh');
    }
    if (r.compare) lines.push('· 고압이면 ' + won(r.compare.saving) + ' 절약 (' + r.compare.savingPct + '%)');
    lines.push('· 기준: 한전 주택용 요금표(2023.5.16/11.9) · 기후환경요금 9원 · 연료비조정 +5원(2027 1분기) · 기금 2.7%. 참고용입니다.');
    return lines.join('\n');
  }

  /* -------------------------------------------- 자주 쓰는 가구 설정 저장(localStorage) */

  var BILL_KEY = 'zenith_electricity_bill_households_2026';

  function readSaved() {
    try {
      if (typeof localStorage === 'undefined') return [];
      var raw = localStorage.getItem(BILL_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Object.prototype.toString.call(parsed) === '[object Array]' ? parsed : [];
    } catch (e) { return []; }
  }

  function writeSaved(list) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(BILL_KEY, JSON.stringify(list || []));
    } catch (e) { /* 저장이 막힌 환경에서도 화면은 그대로 동작한다 */ }
  }

  function savedSummary(rec) {
    var r = C.calcBill(rec);
    if (!r.valid) return '–';
    return num(r.kwh) + 'kWh · ' + r.month + '월(' + r.seasonLabel + ') · ' + C.RATES[r.voltage].short +
      ' · ' + (r.welfareAmount > 0 ? '할인 -' + won(r.welfareAmount) : '할인 없음') + ' → ' + won(r.total);
  }

  var savedSig = null;

  function renderSaved() {
    var list = readSaved();
    setText('bill-saved-count', list.length + '개 저장됨');
    var el = $('bill-saved');
    if (!el) return;
    // 목록이 그대로면 버튼을 다시 그리지 않는다 — 입력값 변경(change)으로 blur가 일어날 때
    // 누르려던 '불러오기·삭제' 버튼이 사라져 첫 클릭이 먹히지 않는 문제를 막는다.
    var sig = JSON.stringify(list);
    if (sig !== savedSig) {
      savedSig = sig;
      if (!list.length) {
        el.innerHTML = '<li class="saved-empty">저장한 가구 설정이 없습니다. 위에서 사용량·계절·할인을 정한 뒤 <b>저장</b>을 누르면 여기에 쌓입니다.</li>';
      } else {
        el.innerHTML = list.map(function (p) {
          return '<li><span class="saved-main"><span class="saved-title">' + esc(p.name || '우리 집') + '</span>' +
            '<span class="saved-sub">' + esc(savedSummary(p)) + '</span></span>' +
            '<button type="button" class="mini-btn btn-load" data-id="' + esc(p.id) + '">불러오기</button>' +
            '<button type="button" class="mini-btn btn-del" data-id="' + esc(p.id) + '">삭제</button></li>';
        }).join('');
      }
    }
    var tbody = $('bill-saved-rows');
    if (tbody) {
      var current = C.calcBill(billInputs());
      if (!list.length) {
        tbody.innerHTML = '<tr><th scope="row">저장한 설정 없음</th><td data-label="사용량">–</td><td data-label="월">–</td><td data-label="할인">–</td><td data-label="청구액">–</td><td data-label="현재와 차이">–</td></tr>';
      } else {
        tbody.innerHTML = list.map(function (p) {
          var r = C.calcBill(p);
          if (!r.valid) return '';
          var diff = current.valid ? r.total - current.total : null;
          return '<tr><th scope="row">' + esc(p.name || '우리 집') + '</th>' +
            '<td data-label="사용량">' + num(r.kwh) + 'kWh</td>' +
            '<td data-label="월">' + r.month + '월 (' + r.seasonLabel + ')</td>' +
            '<td data-label="할인">' + (r.welfareAmount > 0 ? '-' + won(r.welfareAmount) : '–') + '</td>' +
            '<td data-label="청구액">' + won(r.total) + '</td>' +
            '<td data-label="현재와 차이">' + (diff === null ? '–' : signedWon(diff)) + '</td></tr>';
        }).join('');
      }
    }
  }

  function handleSaveHousehold() {
    var input = billInputs();
    var r = C.calcBill(input);
    if (!r.valid) { setText('bill-save-msg', r.reason); return; }
    var name = (val('bill-save-name') || '').trim().slice(0, 30) || '우리 집';
    var list = readSaved();
    var rec = {
      id: 'h' + String(list.length + 1) + '_' + String(Date.now()),
      name: name,
      kwh: r.kwh, month: r.month, voltage: r.voltage,
      welfare: input.welfare || 'none', household: input.household || 'none'
    };
    list.unshift(rec);
    if (list.length > 12) list = list.slice(0, 12);
    writeSaved(list);
    renderSaved();
    setText('bill-save-msg', '저장했습니다 — ' + name + ' (' + num(r.kwh) + 'kWh · ' + r.month + '월 · ' + C.RATES[r.voltage].short + ') → ' + won(r.total));
    var nameEl = $('bill-save-name');
    if (nameEl) nameEl.value = '';
    setText('bill-copy-status', '');
  }

  function bindSavedEvents() {
    var saveBtn = $('bill-save');
    if (saveBtn) saveBtn.addEventListener('click', handleSaveHousehold);

    var saved = $('bill-saved');
    if (saved) {
      saved.addEventListener('click', function (ev) {
        var t = ev && ev.target;
        if (!t || !t.getAttribute) return;
        var id = t.getAttribute('data-id');
        if (!id) return;
        var list = readSaved();
        if (String(t.className || '').indexOf('btn-load') !== -1) {
          for (var i = 0; i < list.length; i++) {
            if (list[i].id === id) {
              var p = list[i];
              if ($('bill-kwh')) $('bill-kwh').value = String(p.kwh);
              if ($('bill-month')) $('bill-month').value = String(p.month);
              if ($('bill-voltage')) $('bill-voltage').value = p.voltage;
              if ($('bill-welfare')) $('bill-welfare').value = p.welfare || 'none';
              if ($('bill-household')) $('bill-household').value = p.household || 'none';
              renderAll();
              setText('bill-save-msg', '불러왔습니다 — ' + (p.name || '우리 집'));
              break;
            }
          }
          return;
        }
        var next = list.filter(function (x) { return x.id !== id; });
        writeSaved(next);
        renderSaved();
        setText('bill-save-msg', '삭제했습니다.');
      });
    }

    var clear = $('bill-saved-clear');
    if (clear) {
      clear.addEventListener('click', function () {
        writeSaved([]);
        renderSaved();
        setText('bill-save-msg', '저장한 설정을 모두 지웠습니다.');
      });
    }
  }

  /* -------------------------------------------- 2. 사용량·냉난방비 시뮬레이터 */

  var SIM_KEY = 'zenith_electricity_bill_appliances_2026';
  var DEFAULT_ITEMS = [
    { name: '전기히터', watts: 2000, hours: 5, days: 30, qty: 1 }
  ];

  function sanitizeItems(list) {
    if (Object.prototype.toString.call(list) !== '[object Array]') return null;
    return list.map(function (a) {
      a = a || {};
      return {
        name: String(a.name || '가전').slice(0, 40),
        watts: Number(a.watts) >= 0 ? Number(a.watts) : 0,
        hours: Number(a.hours) >= 0 ? Number(a.hours) : 0,
        days: Number(a.days) >= 0 ? Number(a.days) : 0,
        qty: Number(a.qty) >= 1 ? Number(a.qty) : 1
      };
    }).slice(0, 20);
  }

  function readItems() {
    try {
      if (typeof localStorage !== 'undefined') {
        var raw = localStorage.getItem(SIM_KEY);
        if (raw) {
          var parsed = sanitizeItems(JSON.parse(raw));
          if (parsed) return parsed;
        }
      }
    } catch (e) { /* 무시 */ }
    return DEFAULT_ITEMS.map(function (a) { return { name: a.name, watts: a.watts, hours: a.hours, days: a.days, qty: a.qty }; });
  }

  function writeItems(list) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(SIM_KEY, JSON.stringify(list || []));
    } catch (e) { /* 무시 */ }
  }

  var simItems = null;

  function ensureItems() { if (!simItems) simItems = readItems(); return simItems; }

  function simInputs() {
    return {
      baseKwh: val('sim-base-kwh'),
      month: val('sim-month'),
      voltage: val('sim-voltage'),
      welfare: val('sim-welfare'),
      household: val('sim-household')
    };
  }

  function applianceRowsHtml() {
    var items = ensureItems();
    if (!items.length) {
      return '<tr><td colspan="6" class="hint">추가한 가전이 없습니다. 위에서 가전을 골라 <b>가전 추가</b>를 누르세요.</td></tr>';
    }
    return items.map(function (a, i) {
      return '<tr>' +
        '<td data-label="가전"><input class="sim-name" type="text" maxlength="40" data-idx="' + i + '" data-field="name" value="' + esc(a.name) + '" aria-label="가전 이름 ' + (i + 1) + '"></td>' +
        '<td data-label="소비전력(W)"><input class="sim-watts" type="number" inputmode="decimal" min="0" max="10000" step="10" data-idx="' + i + '" data-field="watts" value="' + esc(a.watts) + '" aria-label="소비전력 ' + (i + 1) + '"></td>' +
        '<td data-label="하루(h)"><input class="sim-hours" type="number" inputmode="decimal" min="0" max="24" step="0.5" data-idx="' + i + '" data-field="hours" value="' + esc(a.hours) + '" aria-label="하루 사용 시간 ' + (i + 1) + '"></td>' +
        '<td data-label="일수"><input class="sim-days" type="number" inputmode="numeric" min="0" max="31" step="1" data-idx="' + i + '" data-field="days" value="' + esc(a.days) + '" aria-label="사용 일수 ' + (i + 1) + '"></td>' +
        '<td data-label="대수"><input class="sim-qty" type="number" inputmode="numeric" min="1" max="20" step="1" data-idx="' + i + '" data-field="qty" value="' + esc(a.qty) + '" aria-label="대수 ' + (i + 1) + '"></td>' +
        '<td data-label="삭제"><button type="button" class="mini-btn btn-del sim-del" data-idx="' + i + '">삭제</button></td></tr>';
    }).join('');
  }

  function renderApplianceRows() {
    setHTML('sim-appliances', applianceRowsHtml());
  }

  function renderSim() {
    var input = simInputs();
    input.appliances = ensureItems();
    var r = C.simulate(input);
    if (!r.valid) {
      setTag('sim-verdict', '입력 확인', 'bad');
      setText('sim-detail', r.reason);
      setText('sim-next', '값을 바꾸면 다시 계산합니다.');
      setText('sim-note', '');
      ['sim-added', 'sim-delta', 'sim-after', 'sim-perkwh', 'sim-tier'].forEach(function (id) { setText(id, '–'); });
      setHTML('sim-rows', '');
      setHTML('sim-compare-rows', '');
      return null;
    }

    var before = r.before, after = r.after;
    setTag('sim-verdict', signedWon(r.deltaTotal), r.deltaTotal >= 50000 ? 'bad' : '');
    setText('sim-detail', num(r.baseKwh) + 'kWh → ' + num(r.afterKwh) + 'kWh (' + r.monthLabel + ' · ' + r.voltageName +
      ') · 추가 ' + num(r.addedKwh) + 'kWh · 청구 ' + won(before.total) + ' → ' + won(after.total));

    if (r.tierJumped) {
      var jumpMsg = r.superJumped
        ? '슈퍼유저 구간(1,000kWh)을 넘어섰습니다 — 초과분 ' + num(after.superKwh) + 'kWh에 ' + after.superRate + '원/kWh가 붙습니다.'
        : r.tierBefore + ' → ' + r.tierAfter + ' (기본요금 ' + num(before.base) + '→' + num(after.base) + '원, 전력량 단가 최고 ' + after.rate3 + '원/kWh)';
      setText('sim-next', '누진 구간을 넘어섭니다: ' + jumpMsg);
    } else {
      setText('sim-next', '누진 구간 유지: ' + r.tierBefore + ' (' + num(after.kwh) + 'kWh) — 다음 구간 (' +
        (r.month === 7 || r.month === 8 ? '450' : '400') + 'kWh)까지 남은 사용량을 확인하세요.');
    }
    setText('sim-note', '추가한 1kWh당 평균 ' + num(r.perKwhAdded) + '원 · 같은 사용량을 고압으로 쓰면 ' + won(r.compare.saving) + ' 절약(' + r.compare.savingPct + '%) · 추가 사용량 ' + num(r.addedKwh) + 'kWh');

    setText('sim-added', num(r.addedKwh) + 'kWh');
    setText('sim-delta', signedWon(r.deltaTotal));
    setText('sim-after', won(after.total));
    setText('sim-perkwh', num(r.perKwhAdded) + '원');
    setText('sim-tier', r.tierBefore + ' → ' + r.tierAfter);

    if (r.rows.length) {
      setHTML('sim-rows', r.rows.map(function (a) {
        return '<tr><th scope="row">' + esc(a.name) + (a.qty > 1 ? ' ×' + a.qty : '') + '</th>' +
          '<td data-label="소비전력">' + num(a.watts) + 'W</td>' +
          '<td data-label="하루">' + num(a.hours) + '시간</td>' +
          '<td data-label="일수">' + num(a.days) + '일</td>' +
          '<td data-label="월 사용량">' + num(a.kwh) + 'kWh</td>' +
          '<td data-label="단독 추가 요금">' + signedWon(a.delta) + '</td></tr>';
      }).join(''));
    } else {
      setHTML('sim-rows', '<tr><th scope="row">가전 없음</th><td data-label="소비전력">–</td><td data-label="하루">–</td><td data-label="일수">–</td><td data-label="월 사용량">–</td><td data-label="단독 추가 요금">–</td></tr>');
    }

    setHTML('sim-compare-rows',
      '<tr><th scope="row">주택용 저압 (추가 후 ' + num(r.afterKwh) + 'kWh)</th><td data-label="청구 합계">' + won(r.compare.low) + '</td><td data-label="차이">기준</td></tr>' +
      '<tr><th scope="row">주택용 고압 (추가 후 ' + num(r.afterKwh) + 'kWh)</th><td data-label="청구 합계">' + won(r.compare.high) + '</td><td data-label="차이">-' + won(r.compare.saving) + ' (' + r.compare.savingPct + '%)</td></tr>');

    var box = $('sim-copy-text');
    if (box) box.value = copySimText(r);

    return { added: r.addedKwh, delta: r.deltaTotal, after: r.afterKwh };
  }

  function copySimText(r) {
    var lines = [];
    lines.push('[냉난방비·가전 사용량 시뮬레이션 — ' + num(r.baseKwh) + 'kWh + ' + num(r.addedKwh) + 'kWh]');
    lines.push('· 현재: ' + num(r.baseKwh) + 'kWh → ' + won(r.before.total) + ' (' + r.tierBefore + ')');
    lines.push('· 추가 후: ' + num(r.afterKwh) + 'kWh → ' + won(r.after.total) + ' (' + r.tierAfter + (r.tierJumped ? ', 누진 구간 점프)' : ')'));
    lines.push('· 늘어나는 청구액: ' + signedWon(r.deltaTotal) + ' (추가 ' + num(r.addedKwh) + 'kWh, 1kWh당 ' + num(r.perKwhAdded) + '원)');
    r.rows.forEach(function (a) {
      lines.push('  - ' + a.name + ': ' + num(a.watts) + 'W × ' + a.hours + 'h × ' + a.days + '일 = ' + num(a.kwh) + 'kWh → ' + signedWon(a.delta));
    });
    lines.push('· ' + r.monthLabel + ' · ' + r.voltageName + ' · 같은 사용량 고압이면 ' + won(r.compare.saving) + ' 절약');
    lines.push('· 기준: 한전 주택용 요금표 · 기후환경요금 9원 · 연료비조정 +5원 · 기금 2.7%. 참고용입니다.');
    return lines.join('\n');
  }

  function syncItemsFromRow(ev) {
    var t = ev && ev.target;
    if (!t || !t.getAttribute) return false;
    var idx = Number(t.getAttribute('data-idx'));
    var field = t.getAttribute('data-field');
    if (!field || !(idx >= 0)) return false;
    var items = ensureItems();
    if (!items[idx]) return false;
    items[idx][field] = field === 'name' ? String(t.value).slice(0, 40) : Number(t.value);
    return true;
  }

  function handleAddPreset() {
    var key = val('sim-preset');
    var preset = null;
    for (var i = 0; i < C.APPLIANCE_PRESETS.length; i++) {
      if (C.APPLIANCE_PRESETS[i].key === key) { preset = C.APPLIANCE_PRESETS[i]; break; }
    }
    if (!preset) return;
    var items = ensureItems();
    items.push({ name: preset.name, watts: preset.watts, hours: preset.hours, days: preset.days, qty: preset.qty });
    writeItems(items);
    renderApplianceRows();
    renderSim();
    setText('sim-save-status', '가전을 추가했습니다 — ' + preset.name + ' (' + num(C.applianceKwh(preset)) + 'kWh/월)');
  }

  function bindSimEvents() {
    var add = $('sim-add');
    if (add) add.addEventListener('click', handleAddPreset);

    var tbody = $('sim-appliances');
    if (tbody) {
      tbody.addEventListener('input', function (ev) {
        if (syncItemsFromRow(ev)) { writeItems(ensureItems()); renderSim(); }
      });
      tbody.addEventListener('change', function (ev) {
        if (syncItemsFromRow(ev)) { writeItems(ensureItems()); renderSim(); }
      });
      tbody.addEventListener('click', function (ev) {
        var t = ev && ev.target;
        if (!t || !t.className || t.className.indexOf('sim-del') === -1) return;
        var idx = Number(t.getAttribute('data-idx'));
        var items = ensureItems();
        if (!(idx >= 0) || !items[idx]) return;
        items.splice(idx, 1);
        writeItems(items);
        renderApplianceRows();
        renderSim();
        setText('sim-save-status', '가전을 뺐습니다.');
      });
    }

    var save = $('sim-save');
    if (save) {
      save.addEventListener('click', function () {
        writeItems(ensureItems());
        setText('sim-save-status', '가전 목록을 이 브라우저에 저장했습니다 — ' + ensureItems().length + '개');
      });
    }
    var reset = $('sim-reset');
    if (reset) {
      reset.addEventListener('click', function () {
        simItems = DEFAULT_ITEMS.map(function (a) { return { name: a.name, watts: a.watts, hours: a.hours, days: a.days, qty: a.qty }; });
        writeItems(simItems);
        renderApplianceRows();
        renderSim();
        setText('sim-save-status', '기본 가전 목록으로 되돌렸습니다.');
      });
    }
  }

  /* -------------------------------------------- 3. 누진 구간 · 복지할인 기준표 */

  var ratesReady = false;

  function renderRates() {
    if (ratesReady) return;
    ratesReady = true;
    function rowsFor(v) {
      return C.rateRows(v).map(function (r) {
        return '<tr><th scope="row">' + r.tier + '</th><td data-label="기타계절">' + r.other + '</td><td data-label="하계(7~8월)">' + r.summer +
          '</td><td data-label="기본요금">' + won(r.base) + '</td><td data-label="전력량요금">' + r.rate + '원</td></tr>';
      }).join('');
    }
    setHTML('rate-low-rows', rowsFor('low'));
    setHTML('rate-high-rows', rowsFor('high'));
  }

  /* ------------------------------------------------------------ 전체 렌더 */

  function renderAll() {
    var bill = renderBill();
    var sim = renderSim();
    renderRates();

    if (bill && guard('bill', 'panel-bill')) {
      AIT('bill', '월 전기요금 계산', num(bill.kwh) + 'kWh → ' + won(bill.total), [
        { label: '예상 청구액', value: bill.total, format: 'won', better: 'lower' }
      ]);
    }
    if (sim && guard('sim', 'panel-sim')) {
      AIT('sim', '냉난방비 시뮬레이터', '+' + num(sim.added) + 'kWh → ' + signedWon(sim.delta), [
        { label: '늘어나는 청구액', value: sim.delta, format: 'won', better: 'lower' },
        { label: '추가 사용량', value: sim.added, format: 'number', better: 'lower' }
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

  var BILL_FIELDS = ['bill-kwh', 'bill-month', 'bill-voltage', 'bill-welfare', 'bill-household'];
  var SIM_FIELDS = ['sim-base-kwh', 'sim-month', 'sim-voltage', 'sim-welfare', 'sim-household'];

  function bindFields(ids, slot) {
    ids.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var on = function () { touched[slot] = true; renderAll(); };
      el.addEventListener('input', on);
      el.addEventListener('change', on);
    });
  }

  bindFields(BILL_FIELDS, 'bill');
  bindFields(SIM_FIELDS, 'sim');

  /* 사용량 빠른 선택 버튼 (200·300·350·400·450·600kWh) */
  (function bindChips() {
    var chips = document.querySelectorAll('.kwh-chip');
    for (var i = 0; i < chips.length; i++) {
      (function (chip) {
        chip.addEventListener('click', function () {
          var k = chip.getAttribute('data-kwh');
          var input = $('bill-kwh');
          if (input && k) { input.value = k; touched.bill = true; renderAll(); }
        });
      })(chips[i]);
    }
  })();

  bindCopy('bill-copy', 'bill-copy-text', 'bill-copy-status');
  bindCopy('sim-copy', 'sim-copy-text', 'sim-copy-status');
  bindSavedEvents();
  bindSimEvents();

  /* ------------------------------------------------------------ 초기 렌더 */

  ensureItems();
  renderApplianceRows();
  renderSaved();
  renderAll();
  syncTabFromHash();
})();
