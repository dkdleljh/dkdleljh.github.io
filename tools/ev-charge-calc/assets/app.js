/*!
 * 전기차 충전요금 비교 · 유류비 절약 계산기 — 화면 조작
 * 계산은 assets/calc.js, 여기서는 입력 처리와 결과 표시만 담당합니다.
 */
(function () {
  'use strict';

  var C = window.EvChargeCalc;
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
  function manwon(n) { return C.formatManwon(n); }
  function two(n) { return C.formatTwo(n); }

  function signedWon(n) {
    if (n > 0) return '+' + won(n);
    if (n < 0) return '-' + won(Math.abs(n));
    return '0원';
  }

  /* 앱인토스 포팅 훅: 사이트에서는 window.ZenithAIT·ZenithTrack이 없으므로 아무 일도 하지 않는다. */
  var touched = { compare: false, chargers: false, breakeven: false };
  function panelVisible(id) { var el = $(id); return !!(el && !el.hidden); }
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

  var TAB_IDS = ['compare', 'chargers', 'breakeven'];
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

  /* -------------------------------------------- 1. 충전요금 · 유류비 비교 */

  var SHARE_KEYS = C.SHARE_KEYS;

  function compareInputs() {
    return {
      monthlyKm: val('cmp-km'),
      efficiency: val('cmp-eff'),
      shares: {
        home: val('cmp-share-home'),
        slow: val('cmp-share-slow'),
        fast50: val('cmp-share-fast50'),
        fast100: val('cmp-share-fast100'),
        ultra: val('cmp-share-ultra')
      },
      rates: {
        home: val('cmp-rate-home'),
        slow: val('cmp-rate-slow'),
        fast50: val('cmp-rate-fast50'),
        fast100: val('cmp-rate-fast100'),
        ultra: val('cmp-rate-ultra')
      },
      fuelType: val('cmp-fuel-type'),
      fuelEfficiency: val('cmp-fuel-eff'),
      fuelPrice: val('cmp-fuel-price')
    };
  }

  function clearCompareOutputs() {
    ['cmp-ev-month', 'cmp-ev-year', 'cmp-ice-month', 'cmp-ice-year',
      'cmp-ev-km', 'cmp-ice-km', 'cmp-save-month', 'cmp-save-5y'].forEach(function (id) { setText(id, '–'); });
  }

  function mixRowsHtml(r) {
    return r.rows.map(function (x) {
      return '<tr><th scope="row">' + esc(x.label) + '</th>' +
        '<td data-label="비율">' + x.sharePct + '%</td>' +
        '<td data-label="월 사용량">' + num(x.monthlyKwh) + 'kWh</td>' +
        '<td data-label="단가">' + num(x.rate) + '원/kWh</td>' +
        '<td data-label="월 비용">' + won(x.monthlyCost) + '</td></tr>';
    }).join('');
  }

  function yearsRowsHtml(r) {
    return r.years.map(function (y) {
      return '<tr><th scope="row">' + y.year + '년</th>' +
        '<td data-label="전기차 누적">' + won(y.ev) + '</td>' +
        '<td data-label="비교차 누적">' + won(y.ice) + '</td>' +
        '<td data-label="누적 차이">' + won(y.save) + '</td></tr>';
    }).join('');
  }

  function copyCompareText(r) {
    var lines = [];
    lines.push('전기차 충전요금 · 유류비 비교 (2026-12-26 기준)');
    lines.push('월 주행거리: ' + num(r.monthlyKm) + 'km · 전기차 전비 ' + num(r.efficiency) + 'km/kWh');
    lines.push('가중 평균 충전 단가: ' + num(r.avgRate) + '원/kWh (월 ' + num(r.evKwh) + 'kWh)');
    lines.push('전기차 월 충전비: ' + won(r.evMonthly) + ' / 연 ' + won(r.evAnnual));
    lines.push('비교차 월 유류비: ' + won(r.iceMonthly) + ' / 연 ' + won(r.iceAnnual) + ' (' + num(r.fuelEfficiency) + 'km/L × ' + num(r.fuelPrice) + '원/L)');
    lines.push('월 절약액: ' + signedWon(r.monthlySave) + ' · 연 ' + signedWon(r.annualSave) + ' · 5년 ' + signedWon(r.fiveYearSave));
    lines.push('km당 단가: 전기차 ' + two(r.evPerKm) + '원 vs 비교차 ' + two(r.icePerKm) + '원 (전기차 ' + num(r.savePct) + '% 저렴)');
    lines.push('충전 구성: ' + r.rows.map(function (x) { return x.label + ' ' + x.sharePct + '%(' + num(x.rate) + '원)'; }).join(', '));
    return lines.join('\n');
  }

  function renderCompare() {
    var r = C.calcCompare(compareInputs());
    if (!r.ok) {
      clearCompareOutputs();
      setTag('cmp-verdict', '입력 확인', 'bad');
      setText('cmp-detail', r.error);
      setText('cmp-next', '값을 고치면 바로 다시 계산됩니다.');
      setText('cmp-note', '');
      setHTML('cmp-mix-rows', '<tr><td colspan="5">' + esc(r.error) + '</td></tr>');
      setHTML('cmp-years-rows', '<tr><td colspan="4">–</td></tr>');
      var box0 = $('cmp-copy-text'); if (box0) box0.value = '';
      return null;
    }
    clearCompareOutputs();
    if (r.monthlySave > 0) setTag('cmp-verdict', '월 ' + won(r.monthlySave) + ' 절약', 'good');
    else if (r.monthlySave < 0) setTag('cmp-verdict', '월 ' + won(Math.abs(r.monthlySave)) + ' 더 비쌈', 'bad');
    else setTag('cmp-verdict', '차이 없음', '');
    setText('cmp-detail', '전기차 월 ' + won(r.evMonthly) + ' vs 비교차 월 ' + won(r.iceMonthly));
    setText('cmp-next', '연 ' + signedWon(r.annualSave) + ' · 5년 누적 ' + signedWon(r.fiveYearSave) + ' · km당 전기차 ' + two(r.evPerKm) + '원 vs 비교차 ' + two(r.icePerKm) + '원');
    setText('cmp-note', '전기차가 ' + num(r.savePct) + '% 저렴합니다 (월 ' + num(r.evKwh) + 'kWh × 평균 ' + num(r.avgRate) + '원/kWh).' +
      (r.normalized ? ' 충전 비율 합계가 ' + num(r.shareTotal) + '%라 합계 기준으로 비중을 나눠 계산했습니다.' : ''));

    setText('cmp-ev-month', won(r.evMonthly));
    setText('cmp-ev-year', won(r.evAnnual));
    setText('cmp-ice-month', won(r.iceMonthly));
    setText('cmp-ice-year', won(r.iceAnnual));
    setText('cmp-ev-km', two(r.evPerKm) + '원');
    setText('cmp-ice-km', two(r.icePerKm) + '원');
    setText('cmp-save-month', signedWon(r.monthlySave));
    setText('cmp-save-5y', signedWon(r.fiveYearSave));
    setText('cmp-ev-month-note', '월 ' + num(r.evKwh) + 'kWh × 평균 ' + num(r.avgRate) + '원/kWh');
    setText('cmp-ice-month-note', '월 ' + num(r.iceLitres) + 'L × ' + num(r.fuelPrice) + '원/L');
    setText('cmp-ev-km-note', '100km당 ' + won(r.evPer100));
    setText('cmp-ice-km-note', '100km당 ' + won(r.icePer100));

    setHTML('cmp-mix-rows', mixRowsHtml(r));
    setHTML('cmp-years-rows', yearsRowsHtml(r));
    var box = $('cmp-copy-text'); if (box) box.value = copyCompareText(r);
    return r;
  }

  /* -------------------------------------------- 자주 쓰는 시나리오 저장(localStorage) */

  var STORE_KEY = 'zenith_ev_charge_scenarios_v1';

  function readSaved() {
    try {
      if (typeof localStorage === 'undefined') return [];
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return [];
      var list = JSON.parse(raw);
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function writeSaved(list) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(STORE_KEY, JSON.stringify(list || []));
    } catch (e) { /* 저장소를 막아 둔 환경에서는 조용히 넘어간다 */ }
  }

  function chargerRates() {
    var out = {};
    C.CHARGER_TIERS.forEach(function (t) { out[t.key] = val('chg-rate-' + t.key); });
    return out;
  }

  function currentScenario() {
    return {
      compare: compareInputs(),
      charges: {
        homeTier: val('cmp-home-tier'),
        operator: val('cmp-operator')
      },
      charger: {
        battery: val('chg-battery'),
        start: val('chg-start'),
        end: val('chg-end'),
        operator: val('chg-operator'),
        rates: chargerRates()
      },
      breakeven: {
        evPrice: val('be-ev-price'),
        subsidy: val('be-subsidy'),
        icePrice: val('be-ice-price'),
        benefit: val('be-benefit'),
        annualKm: val('be-annual-km'),
        engineCc: val('be-engine-cc')
      }
    };
  }

  function scenarioSummary(rec) {
    var r = C.calcCompare(rec.compare || {});
    if (!r.ok) return { ok: false, text: '값 확인 필요' };
    return {
      ok: true,
      text: num(r.monthlyKm) + 'km · ' + num(r.efficiency) + 'km/kWh · 월 ' + won(r.monthlySave) + ' 절약',
      monthlySave: r.monthlySave,
      evMonthly: r.evMonthly,
      iceMonthly: r.iceMonthly
    };
  }

  function renderSaved() {
    var list = readSaved();
    setText('cmp-saved-count', list.length + '개 저장됨');
    var ul = $('cmp-saved-list');
    if (ul) {
      if (!list.length) {
        ul.innerHTML = '<li class="saved-empty">아직 저장한 시나리오가 없습니다. 위에서 이름을 짓고 저장해 보세요.</li>';
      } else {
        ul.innerHTML = list.map(function (rec) {
          var s = scenarioSummary(rec);
          return '<li><span class="saved-main"><span class="saved-title">' + esc(rec.name || '이름 없음') + '</span>' +
            '<span class="saved-sub">' + esc(s.text) + '</span></span>' +
            '<span class="saved-actions">' +
            '<button type="button" class="mini-btn is-primary btn-load" data-action="load" data-id="' + esc(rec.id) + '">불러오기</button>' +
            '<button type="button" class="mini-btn btn-delete" data-action="delete" data-id="' + esc(rec.id) + '">삭제</button>' +
            '</span></li>';
        }).join('');
      }
    }
    var tbody = $('cmp-saved-rows');
    if (tbody) {
      if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="6">저장한 시나리오가 있으면 여기에 나란히 비교합니다.</td></tr>';
      } else {
        tbody.innerHTML = list.map(function (rec) {
          var r = C.calcCompare(rec.compare || {});
          if (!r.ok) {
            return '<tr><th scope="row">' + esc(rec.name || '이름 없음') + '</th><td colspan="5">값 확인 필요</td></tr>';
          }
          return '<tr><th scope="row">' + esc(rec.name || '이름 없음') + '</th>' +
            '<td data-label="월 주행">' + num(r.monthlyKm) + 'km</td>' +
            '<td data-label="전비">' + num(r.efficiency) + 'km/kWh</td>' +
            '<td data-label="월 충전비">' + won(r.evMonthly) + '</td>' +
            '<td data-label="월 유류비">' + won(r.iceMonthly) + '</td>' +
            '<td data-label="월 절약">' + signedWon(r.monthlySave) + '</td></tr>';
        }).join('');
      }
    }
  }

  function handleSaveScenario() {
    var nameEl = $('cmp-save-name');
    var list = readSaved();
    var name = (nameEl && nameEl.value ? nameEl.value : '').trim();
    if (!name) name = '시나리오 ' + (list.length + 1);
    var rec = { id: 'sc' + Date.now() + Math.random().toString(36).slice(2, 6), name: name, at: Date.now() };
    var cur = currentScenario();
    rec.compare = cur.compare;
    rec.charges = cur.charges;
    rec.charger = cur.charger;
    rec.breakeven = cur.breakeven;
    list.unshift(rec);
    writeSaved(list.slice(0, 20));
    if (nameEl) nameEl.value = '';
    setText('cmp-save-msg', '「' + name + '」 시나리오를 이 브라우저에 저장했습니다.');
    renderSaved();
  }

  function applyScenario(rec) {
    if (!rec || !rec.compare) return;
    var c = rec.compare;
    var shares = c.shares || {};
    var rates = c.rates || {};
    if ($('cmp-km')) $('cmp-km').value = c.monthlyKm != null ? c.monthlyKm : '';
    if ($('cmp-eff')) $('cmp-eff').value = c.efficiency != null ? c.efficiency : '';
    SHARE_KEYS.forEach(function (k) {
      var sEl = $('cmp-share-' + k); if (sEl && shares[k] != null) sEl.value = shares[k];
      var rEl = $('cmp-rate-' + k); if (rEl && rates[k] != null) rEl.value = rates[k];
    });
    if ($('cmp-fuel-type') && c.fuelType) $('cmp-fuel-type').value = c.fuelType;
    if ($('cmp-fuel-eff')) $('cmp-fuel-eff').value = c.fuelEfficiency != null ? c.fuelEfficiency : '';
    if ($('cmp-fuel-price')) $('cmp-fuel-price').value = c.fuelPrice != null ? c.fuelPrice : '';
    var chg = rec.charges || {};
    if ($('cmp-home-tier') && chg.homeTier) $('cmp-home-tier').value = chg.homeTier;
    if ($('cmp-operator') && chg.operator) $('cmp-operator').value = chg.operator;
    var cr = rec.charger || {};
    if ($('chg-battery') && cr.battery != null) $('chg-battery').value = cr.battery;
    if ($('chg-start') && cr.start != null) $('chg-start').value = cr.start;
    if ($('chg-end') && cr.end != null) $('chg-end').value = cr.end;
    if ($('chg-operator') && cr.operator) $('chg-operator').value = cr.operator;
    if (cr.rates) {
      C.CHARGER_TIERS.forEach(function (t) {
        var el = $('chg-rate-' + t.key);
        if (el && cr.rates[t.key] != null) el.value = cr.rates[t.key];
      });
    }
    var be = rec.breakeven || {};
    if ($('be-ev-price') && be.evPrice != null) $('be-ev-price').value = be.evPrice;
    if ($('be-subsidy') && be.subsidy != null) $('be-subsidy').value = be.subsidy;
    if ($('be-ice-price') && be.icePrice != null) $('be-ice-price').value = be.icePrice;
    if ($('be-benefit') && be.benefit != null) $('be-benefit').value = be.benefit;
    if ($('be-annual-km') && be.annualKm != null) $('be-annual-km').value = be.annualKm;
    if ($('be-engine-cc') && be.engineCc != null) $('be-engine-cc').value = be.engineCc;
    selectTab(0, false);
    renderAll();
  }

  function bindSavedEvents() {
    var saveBtn = $('cmp-save-btn');
    if (saveBtn) saveBtn.addEventListener('click', handleSaveScenario);
    var list = $('cmp-saved-list');
    if (list) {
      list.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-action]') : null;
        if (!btn) return;
        var id = btn.getAttribute('data-id');
        var all = readSaved();
        if (btn.getAttribute('data-action') === 'load') {
          var found = null;
          for (var i = 0; i < all.length; i++) { if (all[i].id === id) { found = all[i]; break; } }
          if (found) {
            applyScenario(found);
            setText('cmp-save-msg', '「' + (found.name || '시나리오') + '」를 불러왔습니다.');
          }
        } else if (btn.getAttribute('data-action') === 'delete') {
          writeSaved(all.filter(function (x) { return x.id !== id; }));
          setText('cmp-save-msg', '저장한 시나리오를 삭제했습니다.');
          renderSaved();
        }
      });
    }
    var clear = $('cmp-saved-clear');
    if (clear) {
      clear.addEventListener('click', function () {
        writeSaved([]);
        setText('cmp-save-msg', '저장한 시나리오를 모두 지웠습니다.');
        renderSaved();
      });
    }
  }

  /* -------------------------------------------- 공통: 사업자·집 요금 프리셋 */

  function applyOperator(selectId, prefix) {
    var sel = $(selectId);
    if (!sel) return;
    var op = C.findOperator(sel.value);
    if (sel.value === 'custom') return;
    C.CHARGER_TIERS.forEach(function (t, i) {
      var el = $(prefix + t.key);
      if (el) el.value = String(op.rates[i]);
    });
  }

  function applyHomeTier() {
    var sel = $('cmp-home-tier');
    if (!sel || sel.value === 'custom') return;
    var rate = C.homeTierRate(sel.value);
    var el = $('cmp-rate-home');
    if (el) el.value = String(rate);
  }

  function applyFuelType() {
    var sel = $('cmp-fuel-type');
    if (!sel) return;
    var fuel = C.findFuel(sel.value);
    var priceEl = $('cmp-fuel-price');
    var effEl = $('cmp-fuel-eff');
    if (priceEl) priceEl.value = String(fuel.price);
    if (effEl) effEl.value = String(fuel.efficiency);
  }

  /* -------------------------------------------- 2. 충전사업자 · 속도별 단가 */

  function chargingInputs() {
    return {
      batteryKwh: val('chg-battery'),
      startSoc: val('chg-start'),
      endSoc: val('chg-end'),
      rates: chargerRates(),
      efficiency: val('cmp-eff')
    };
  }

  function minutesText(m) {
    if (m < 60) return m + '분';
    var h = Math.floor(m / 60);
    var rest = m % 60;
    return h + '시간 ' + (rest ? rest + '분' : '');
  }

  function chargerRowsHtml(r) {
    return r.rows.map(function (x) {
      return '<tr' + (x.key === r.cheapestKey ? ' class="is-next"' : '') + '><th scope="row">' + esc(x.name) + ' <span class="nowrap">(' + esc(x.range) + ')</span></th>' +
        '<td data-label="대표 출력">' + x.kw + 'kW</td>' +
        '<td data-label="단가">' + num(x.rate) + '원/kWh</td>' +
        '<td data-label="예상 시간">' + minutesText(x.minutes) + '</td>' +
        '<td data-label="1회 비용">' + won(x.cost) + '</td></tr>';
    }).join('');
  }

  function operatorCompareHtml(chargedKwh) {
    var rows = C.OPERATORS.map(function (op) {
      var cells = [0, 2, 3, 4].map(function (i) {
        var label = C.CHARGER_TIERS[i].name + ' ' + C.CHARGER_TIERS[i].range;
        return '<td data-label="' + esc(label) + '">' + won(Math.round(chargedKwh * op.rates[i])) + '</td>';
      }).join('');
      return '<tr><th scope="row">' + esc(op.name) + '</th>' + cells + '<td data-label="비고">' + esc(op.note) + '</td></tr>';
    }).join('');
    return rows;
  }

  function copyChargingText(r) {
    var lines = [];
    lines.push('전기차 1회 충전 비용 · 시간 비교 (2026-12-26 기준)');
    lines.push('배터리 ' + num(r.batteryKwh) + 'kWh · SOC ' + num(r.startSoc) + '% → ' + num(r.endSoc) + '% · 충전량 ' + num(r.chargedKwh) + 'kWh');
    if (r.usableKm !== null) lines.push('주행 가능 거리(전비 기준): ' + num(r.usableKm) + 'km');
    r.rows.forEach(function (x) {
      lines.push('- ' + x.name + ' (' + x.range + ', ' + x.kw + 'kW): ' + num(x.rate) + '원/kWh → ' + minutesText(x.minutes) + ' · ' + won(x.cost));
    });
    lines.push('최저 ' + won(r.cheapestCost) + ' vs 최고 ' + won(r.expensiveCost) + ' (차이 ' + won(r.diff) + ')');
    return lines.join('\n');
  }

  function renderCharging() {
    var r = C.calcCharging(chargingInputs());
    if (!r.ok) {
      ['chg-kwh', 'chg-km', 'chg-cheapest', 'chg-diff'].forEach(function (id) { setText(id, '–'); });
      setTag('chg-verdict', '입력 확인', 'bad');
      setText('chg-detail', r.error);
      setText('chg-note', '');
      setHTML('chg-rows', '<tr><td colspan="5">' + esc(r.error) + '</td></tr>');
      setHTML('chg-op-rows', '<tr><td colspan="6">–</td></tr>');
      var box = $('chg-copy-text'); if (box) box.value = '';
      return null;
    }
    setText('chg-kwh', num(r.chargedKwh) + 'kWh');
    setText('chg-km', r.usableKm !== null ? num(r.usableKm) + 'km' : '–');
    setText('chg-cheapest', won(r.cheapestCost));
    setText('chg-diff', won(r.diff));
    setTag('chg-verdict', 'SOC ' + num(r.startSoc) + '% → ' + num(r.endSoc) + '%', 'good');
    setText('chg-detail', '충전량 ' + num(r.chargedKwh) + 'kWh — 완속 ' + won(r.rows[0].cost) + '부터 초급속 ' + won(r.rows[4].cost) + '까지');
    setText('chg-note', '같은 충전량에서 가장 싼 완속과 가장 비싼 초급속의 차이는 ' + won(r.diff) + '입니다. 예상 시간은 대표 출력으로 나눈 이론값(충전 곡선·차량 BMS에 따라 더 길어질 수 있음)입니다.');
    setHTML('chg-rows', chargerRowsHtml(r));
    setHTML('chg-op-rows', operatorCompareHtml(r.chargedKwh));
    var box = $('chg-copy-text'); if (box) box.value = copyChargingText(r);
    return r;
  }

  /* -------------------------------------------- 3. 구매 차액 회수(손익분기) */

  function breakevenInputs(cmp) {
    return {
      evPrice: val('be-ev-price'),
      subsidy: val('be-subsidy'),
      icePrice: val('be-ice-price'),
      oneTimeBenefit: val('be-benefit'),
      annualKm: val('be-annual-km'),
      engineCc: val('be-engine-cc'),
      evPerKm: cmp && cmp.ok ? cmp.evPerKm : NaN,
      icePerKm: cmp && cmp.ok ? cmp.icePerKm : NaN
    };
  }

  function breakevenRowsHtml(r) {
    return r.yearly.slice(0, 10).map(function (y) {
      var cls = y.net >= 0 ? ' class="is-next"' : '';
      return '<tr' + cls + '><th scope="row">' + y.year + '년차</th>' +
        '<td data-label="내연차 자동차세">' + won(y.iceTax) + '</td>' +
        '<td data-label="전기차 자동차세">' + won(y.evTax) + '</td>' +
        '<td data-label="연료 절약">' + signedWon(y.fuelSave) + '</td>' +
        '<td data-label="연 절약 합계">' + signedWon(y.annualSave) + '</td>' +
        '<td data-label="누적 절약">' + won(y.cumulative) + '</td>' +
        '<td data-label="차액 회수 후 순이익">' + signedWon(y.net) + '</td></tr>';
    }).join('');
  }

  function copyBreakevenText(r) {
    var lines = [];
    lines.push('전기차 구매 차액 회수(손익분기) 시뮬레이션 (2026-12-26 기준)');
    lines.push('전기차 ' + manwon(r.evPrice) + ' − 보조금 ' + manwon(r.subsidy) + ' = ' + manwon(r.evNetPrice) + ' / 비교차 ' + manwon(r.icePrice) + ' / 일회성 혜택 ' + manwon(r.oneTimeBenefit));
    lines.push('구매 차액(보조금 반영 후): ' + manwon(r.priceGap / 10000));
    lines.push('연료·충전비 절약: 연 ' + won(r.fuelSave) + ' (' + num(r.annualKm) + 'km × (' + two(r.icePerKm) + '−' + two(r.evPerKm) + ')원/km)');
    lines.push('자동차세: 전기차 ' + won(r.evTax) + ' vs 내연차 ' + won(r.iceTaxFirst) + ' (1년차) → 절약 ' + won(r.taxSaveFirst));
    lines.push('연간 절약 합계(1년차): ' + won(r.annualSaveFirst));
    if (r.immediate) lines.push('결론: 구매 차액이 없어 바로 유리합니다.');
    else if (r.never) lines.push('결론: 15년 내 회수되지 않습니다.');
    else lines.push('결론: 약 ' + num(r.breakEvenYears) + '년 (' + num(r.breakEvenKm) + 'km) 주행 시 본전 · 10년 누적 순이익 ' + signedWon(r.tenYearNet));
    return lines.join('\n');
  }

  function renderBreakeven(cmp) {
    var r = C.calcBreakeven(breakevenInputs(cmp));
    if (!r.ok) {
      ['be-gap', 'be-annual-save', 'be-years', 'be-km', 'be-fuel-save', 'be-tax-save', 'be-ev-tax', 'be-ice-tax'].forEach(function (id) { setText(id, '–'); });
      setTag('be-verdict', '입력 확인', 'bad');
      setText('be-detail', r.error);
      setText('be-next', '');
      setText('be-note', '');
      setHTML('be-rows', '<tr><td colspan="7">' + esc(r.error) + '</td></tr>');
      var box = $('be-copy-text'); if (box) box.value = '';
      return null;
    }
    setText('be-gap', manwon(r.priceGap / 10000));
    setText('be-annual-save', manwon(r.annualSaveFirst / 10000));
    if (r.immediate) {
      setTag('be-verdict', '즉시 유리', 'good');
      setText('be-detail', '보조금·일회성 혜택을 반영하면 전기차가 더 저렴합니다 (' + manwon(r.rawGapMan) + ').');
      setText('be-next', '구매 차액이 없어 본전 시점이 0년입니다. 이후 연 ' + won(r.annualSaveFirst) + '씩 이득이 쌓입니다.');
      setText('be-years', '0년');
      setText('be-km', '0km');
    } else if (r.never) {
      setTag('be-verdict', '회수 어려움', 'bad');
      setText('be-detail', '연 절약액이 0 이하라 15년 내에 차액을 회수하지 못합니다.');
      setText('be-next', '연 주행거리·배기량·충전 요금을 바꿔 다시 확인해 보세요.');
      setText('be-years', '15년 초과');
      setText('be-km', '–');
    } else {
      setTag('be-verdict', num(r.breakEvenYears) + '년 · ' + num(r.breakEvenKm) + 'km', 'good');
      setText('be-detail', '구매 차액 ' + manwon(r.priceGap / 10000) + ' ÷ 연 절약 ' + manwon(r.annualSaveFirst / 10000) + ' → 약 ' + num(r.breakEvenYears) + '년 (' + num(r.breakEvenMonths) + '개월)');
      setText('be-next', '매년 ' + num(r.annualKm) + 'km를 타면 약 ' + num(r.breakEvenKm) + 'km에서 본전 · 10년 누적 순이익 ' + signedWon(r.tenYearNet));
      setText('be-years', num(r.breakEvenYears) + '년');
      setText('be-km', num(r.breakEvenKm) + 'km');
    }
    setText('be-note', '연료·충전비 절약 ' + won(r.fuelSave) + ' + 자동차세 절약(1년차) ' + won(r.taxSaveFirst) + ' = 연 ' + won(r.annualSaveFirst) + ' 기준입니다.');
    setText('be-fuel-save', manwon(r.fuelSave / 10000));
    setText('be-tax-save', manwon(r.taxSaveFirst / 10000));
    setText('be-ev-tax', won(r.evTax));
    setText('be-ice-tax', won(r.iceTaxFirst));
    setHTML('be-rows', breakevenRowsHtml(r));
    var box = $('be-copy-text'); if (box) box.value = copyBreakevenText(r);
    return r;
  }

  /* -------------------------------------------- 전체 렌더 */

  function renderAll() {
    var cmp = renderCompare();
    var chg = renderCharging();
    var be = renderBreakeven(cmp);

    if (cmp && panelVisible('panel-compare')) {
      AIT('compare', '충전요금 · 유류비 비교', num(cmp.monthlyKm) + 'km → 월 ' + signedWon(cmp.monthlySave), [
        { label: '월 절약액', value: cmp.monthlySave, format: 'won', better: 'higher' },
        { label: '연 절약액', value: cmp.annualSave, format: 'won', better: 'higher' },
        { label: 'km당 충전비', value: cmp.evPerKm, format: 'won', better: 'lower' }
      ]);
    }
    if (chg && panelVisible('panel-chargers')) {
      AIT('chargers', '충전사업자 · 속도별 단가', num(chg.chargedKwh) + 'kWh → 최저 ' + won(chg.cheapestCost), [
        { label: '1회 충전량', value: chg.chargedKwh, format: 'count' },
        { label: '최저 1회 비용', value: chg.cheapestCost, format: 'won', better: 'lower' },
        { label: '최고−최저 차이', value: chg.diff, format: 'won', better: 'lower' }
      ]);
    }
    if (be && panelVisible('panel-breakeven')) {
      var yearsVal = be.breakEvenYears === null ? 99 : be.breakEvenYears;
      AIT('breakeven', '구매 차액 회수(손익분기)', (be.immediate ? '즉시 유리' : (be.never ? '회수 어려움' : num(be.breakEvenYears) + '년 → ' + num(be.breakEvenKm) + 'km')), [
        { label: '구매 차액', value: be.priceGap, format: 'won', better: 'lower' },
        { label: '본전까지', value: yearsVal, format: 'years', better: 'lower' },
        { label: '연 절약액', value: be.annualSaveFirst, format: 'won', better: 'higher' }
      ]);
    }
  }

  /* -------------------------------------------- 복사 버튼 */

  function bindCopy(buttonId, boxId, statusId) {
    var btn = $(buttonId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var box = $(boxId);
      if (!box) return;
      var text = box.value || '';
      function fallback() {
        try {
          box.focus();
          box.select();
          var ok = document.execCommand && document.execCommand('copy');
          setText(statusId, ok ? '복사됨 — 메모·채팅에 붙여넣으세요.' : '복사가 막혔습니다. 직접 선택해 복사하세요.');
        } catch (e) {
          setText(statusId, '복사가 막혔습니다. 직접 선택해 복사하세요.');
        }
      }
      if (navigator.clipboard && navigator.clipboard.writeText && text) {
        try {
          var pr = navigator.clipboard.writeText(text);
          if (pr && pr.then) {
            pr.then(function () { setText(statusId, '복사됨 — 메모·채팅에 붙여넣으세요.'); }, fallback);
          } else { setText(statusId, '복사됨 — 메모·채팅에 붙여넣으세요.'); }
        } catch (e) { fallback(); }
      } else { fallback(); }
    });
  }

  /* -------------------------------------------- 입력·버튼 연결 */

  var INPUT_IDS_BY_SLOT = {
    compare: ['cmp-km', 'cmp-eff', 'cmp-fuel-eff', 'cmp-fuel-price',
      'cmp-share-home', 'cmp-share-slow', 'cmp-share-fast50', 'cmp-share-fast100', 'cmp-share-ultra',
      'cmp-rate-home', 'cmp-rate-slow', 'cmp-rate-fast50', 'cmp-rate-fast100', 'cmp-rate-ultra'],
    chargers: ['chg-battery', 'chg-start', 'chg-end',
      'chg-rate-slow', 'chg-rate-mid', 'chg-rate-fast50', 'chg-rate-fast100', 'chg-rate-ultra'],
    breakeven: ['be-ev-price', 'be-subsidy', 'be-ice-price', 'be-benefit', 'be-annual-km', 'be-engine-cc']
  };

  function bindFields(ids, slot) {
    ids.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var on = function () { touched[slot] = true; renderAll(); };
      el.addEventListener('input', on);
      el.addEventListener('change', on);
    });
  }

  Object.keys(INPUT_IDS_BY_SLOT).forEach(function (slot) {
    bindFields(INPUT_IDS_BY_SLOT[slot], slot);
  });

  (function bindSelects() {
    var fuel = $('cmp-fuel-type');
    if (fuel) fuel.addEventListener('change', function () { touched.compare = true; applyFuelType(); renderAll(); });
    var tier = $('cmp-home-tier');
    if (tier) tier.addEventListener('change', function () { touched.compare = true; applyHomeTier(); renderAll(); });
    var op = $('cmp-operator');
    if (op) op.addEventListener('change', function () { touched.compare = true; applyOperator('cmp-operator', 'cmp-rate-'); renderAll(); });
    var chgOp = $('chg-operator');
    if (chgOp) chgOp.addEventListener('change', function () { touched.chargers = true; applyOperator('chg-operator', 'chg-rate-'); renderAll(); });
  })();

  (function bindChips() {
    var chips = [].slice.call(document.querySelectorAll('.preset-chip'));
    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        var target = $(chip.getAttribute('data-target'));
        if (!target) return;
        target.value = chip.getAttribute('data-value');
        var slot = chip.getAttribute('data-slot') || 'compare';
        touched[slot] = true;
        renderAll();
      });
    });
  })();

  bindCopy('cmp-copy', 'cmp-copy-text', 'cmp-copy-status');
  bindCopy('chg-copy', 'chg-copy-text', 'chg-copy-status');
  bindCopy('be-copy', 'be-copy-text', 'be-copy-status');

  /* -------------------------------------------- 체크리스트 (구매 전 점검) */

  (function bindChecklist() {
    var box = $('be-checklist');
    if (!box) return;
    var items = [].slice.call(document.querySelectorAll('.chk-item'));
    function update() {
      var done = items.filter(function (x) { return x.checked; }).length;
      setText('be-chk-progress', done + ' / ' + items.length + ' 확인');
      var bar = $('be-chk-bar');
      if (bar) bar.style.width = (items.length ? Math.round(done / items.length * 100) : 0) + '%';
    }
    items.forEach(function (x) { x.addEventListener('change', update); });
    update();
  })();

  bindSavedEvents();
  renderSaved();
  renderAll();
  syncTabFromHash();

  /* 앱인토스 포팅 빌드 확인용 표식 */
  try { document.documentElement.setAttribute('data-ev-charge-ready', '1'); } catch (e) { /* 무시 */ }
})();
