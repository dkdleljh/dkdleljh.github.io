/*!
 * 라이더 패스 (Rider Pass) — 도보 손익 · 키워드 패스 기준 · 지연 소명 계산 엔진
 *
 * 화면과 분리된 순수 함수 모음입니다. 브라우저에서는 window.RiderPass,
 * 테스트(Node/quickjs)에서는 module.exports로 같은 객체를 노출합니다.
 *
 * 계산 가정 (2026-12-17 기준)
 *  - 1) 실질 시급 = (배달료 − 유류비 − 소모품·정비비) ÷ 총 소요 시간
 *       총 소요 시간 = 주행 시간(거리 ÷ 평균 속도) + 도보 왕복 + 승강기 대기 + 픽업·인계
 *       유류비 = 거리 ÷ 연비(km/L) × 유가(원/L), 소모품·정비 = 거리 × 1km당 정비비
 *       손익분기 배달료 = 비용 + 목표 시급 × 총 소요 시간(시간)
 *       판정: 목표 시급 이상 '수락', 목표의 85% 이상 '조건부', 그 아래 '패스 추천'
 *  - 2) 키워드 패스: 텍스트에 키워드가 부분 일치(대소문자·공백 무시)하면 기본 패스.
 *       키워드마다 예외 최소 금액(minFee)이 있으면 배달료가 그 금액 이상일 때만 통과.
 *       예외 최소 금액 0원은 예외 없음(항상 패스).
 *  - 3) 지연 소명: 단지 도착·도보 출발·전달 완료 시각(HH:MM)의 차이로
 *       도보 대기(waitMin)·도보→전달(finalMin)·총 체류(totalMin)를 계산하고 소명 문구를 만든다.
 *       자정을 넘긴 기록도 24시간 순환으로 계산한다.
 *
 * 기본값(유가 1,650원/L, 연비 35km/L, 소모품·정비 50원/km, 목표 시급 15,000원,
 * 단지 유형별 도보·승강기 시간)은 사용자가 화면에서 바꿀 수 있는 예시 가정입니다.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RiderPass = api;
  }
}(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  /* ------------------------------------------------------------- 기준값 */

  var BASIS = {
    version: '2026-12-17',
    defaults: {
      fee: 4500,
      distanceKm: 3,
      avgSpeedKmh: 20,
      aptType: 'ground',
      handleMin: 4,
      fuelPrice: 1650,
      fuelEfficiency: 35,
      consumablePerKm: 50,
      targetHourly: 15000
    },
    acceptRatio: 1.0,     // 실질 시급 >= 목표 시급 → 수락
    considerRatio: 0.85,  // 목표 시급의 85% 이상 → 조건부
    apartmentOrder: ['door', 'underground', 'ground'],
    apartmentTypes: {
      door: {
        key: 'door',
        label: '바로 앞',
        fullLabel: '바로 앞 (도보 없음)',
        walkMin: 0,
        elevatorMin: 0,
        hint: '차량·가게 앞에서 바로 인계'
      },
      underground: {
        key: 'underground',
        label: '지하',
        fullLabel: '지하 (지하주차장·승강기)',
        walkMin: 4,
        elevatorMin: 3,
        hint: '지하주차장 진입 + 승강기 이동·대기'
      },
      ground: {
        key: 'ground',
        label: '지상 도보 제한',
        fullLabel: '지상 도보 제한 (차량 진입 통제)',
        walkMin: 7,
        elevatorMin: 2,
        hint: '차량 진입이 막혀 정문에서 걸어서 이동'
      }
    },
    keywordStorageKey: 'riderPass.keywords.v1',
    delayDraftKey: 'riderPass.delayDraft.v1',
    defaultKeywords: [
      { keyword: '청담르엘', minFee: 8000 }
    ],
    defaultDelay: {
      complexName: '청담르엘 101동',
      date: '',
      arrive: '14:03',
      walkStart: '14:05',
      delivered: '14:12',
      orderNo: '',
      reason: '차량 출입 통제로 정문에서 도보 이동'
    }
  };

  /* ------------------------------------------------------------- 공통 */

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }

  function round(v) { return Math.round(v); }

  function round1(v) { return Math.round(v * 10) / 10; }

  function apartmentType(key) {
    return BASIS.apartmentTypes[key] || BASIS.apartmentTypes.door;
  }

  /* ------------------------------------------------------- 1) 도보 손익 */

  function verdictOf(hourly, targetHourly, fee, totalMin) {
    if (!(fee > 0) || !(totalMin > 0)) return 'none';
    if (hourly >= targetHourly * BASIS.acceptRatio) return 'accept';
    if (hourly >= targetHourly * BASIS.considerRatio) return 'consider';
    return 'pass';
  }

  function deliveryProfit(input) {
    input = input || {};
    var d = BASIS.defaults;

    var fee = Math.max(0, input.fee === undefined ? d.fee : num(input.fee));
    var distanceKm = Math.max(0, input.distanceKm === undefined ? d.distanceKm : num(input.distanceKm));
    var speed = num(input.avgSpeedKmh);
    if (!(speed > 0)) speed = d.avgSpeedKmh;

    var apt = apartmentType(input.aptType || d.aptType);
    var walkMin = Math.max(0, input.walkMin === undefined ? apt.walkMin : num(input.walkMin));
    var elevatorMin = Math.max(0, input.elevatorMin === undefined ? apt.elevatorMin : num(input.elevatorMin));
    var handleMin = Math.max(0, input.handleMin === undefined ? d.handleMin : num(input.handleMin));

    var fuelPrice = Math.max(0, input.fuelPrice === undefined ? d.fuelPrice : num(input.fuelPrice));
    var fuelEfficiency = input.fuelEfficiency === undefined ? d.fuelEfficiency : num(input.fuelEfficiency);
    if (!(fuelEfficiency > 0)) fuelEfficiency = d.fuelEfficiency;
    var consumablePerKm = Math.max(0, input.consumablePerKm === undefined ? d.consumablePerKm : num(input.consumablePerKm));
    var targetHourly = Math.max(0, input.targetHourly === undefined ? d.targetHourly : num(input.targetHourly));

    var driveMin = distanceKm / speed * 60;
    var totalMin = driveMin + walkMin + elevatorMin + handleMin;

    var fuelCost = distanceKm / fuelEfficiency * fuelPrice;
    var consumableCost = distanceKm * consumablePerKm;
    var cost = fuelCost + consumableCost;
    var net = fee - cost;

    var hours = totalMin / 60;
    var effectiveHourly = hours > 0 ? net / hours : 0;
    var grossHourly = hours > 0 ? fee / hours : 0;
    var breakEvenFee = cost + targetHourly * hours;

    var verdict = verdictOf(effectiveHourly, targetHourly, fee, totalMin);

    var byType = BASIS.apartmentOrder.map(function (key) {
      var t = BASIS.apartmentTypes[key];
      var tTotal = driveMin + t.walkMin + t.elevatorMin + handleMin;
      var tHours = tTotal / 60;
      var tHourly = tHours > 0 ? net / tHours : 0;
      return {
        key: key,
        label: t.label,
        fullLabel: t.fullLabel,
        walkMin: t.walkMin,
        elevatorMin: t.elevatorMin,
        totalMin: round1(tTotal),
        net: Math.round(net),
        effectiveHourly: Math.round(tHourly),
        verdict: verdictOf(tHourly, targetHourly, fee, tTotal)
      };
    });

    return {
      fee: fee,
      distanceKm: distanceKm,
      avgSpeedKmh: speed,
      aptType: apt.key,
      aptLabel: apt.label,
      aptFullLabel: apt.fullLabel,
      walkMin: walkMin,
      elevatorMin: elevatorMin,
      handleMin: handleMin,
      fuelPrice: fuelPrice,
      fuelEfficiency: fuelEfficiency,
      consumablePerKm: consumablePerKm,
      targetHourly: targetHourly,
      driveMin: round1(driveMin),
      totalMin: round1(totalMin),
      fuelCost: Math.round(fuelCost),
      consumableCost: Math.round(consumableCost),
      cost: Math.round(cost),
      net: Math.round(net),
      effectiveHourly: Math.round(effectiveHourly),
      grossHourly: Math.round(grossHourly),
      breakEvenFee: Math.ceil(breakEvenFee - 1e-9),
      gap: Math.round(effectiveHourly - targetHourly),
      verdict: verdict,
      byType: byType
    };
  }

  /* ------------------------------------------------- 2) 키워드 패스 기준 */

  function normalizeText(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, '');
  }

  function defaultKeywords() {
    return BASIS.defaultKeywords.map(function (item) {
      return { keyword: item.keyword, minFee: item.minFee };
    });
  }

  function sanitizeKeywords(list) {
    var out = [];
    var seen = {};
    (Array.isArray(list) ? list : []).forEach(function (item) {
      if (item === null || item === undefined) return;
      var raw = (typeof item === 'string') ? item : item.keyword;
      var keyword = String(raw == null ? '' : raw).trim();
      if (!keyword) return;
      var key = normalizeText(keyword);
      if (!key || seen[key]) return;
      var minFee = Math.max(0, Math.round(num(item && item.minFee)));
      seen[key] = true;
      out.push({ keyword: keyword, minFee: minFee });
    });
    return out;
  }

  function parseKeywords(raw) {
    if (raw === null || raw === undefined || raw === '') return defaultKeywords();
    try {
      var data = (typeof raw === 'string') ? JSON.parse(raw) : raw;
      if (!Array.isArray(data)) return defaultKeywords();
      return sanitizeKeywords(data);
    } catch (e) {
      return defaultKeywords();
    }
  }

  function serializeKeywords(list) {
    return JSON.stringify(sanitizeKeywords(list));
  }

  function evaluateCall(list, input) {
    input = input || {};
    var fee = Math.max(0, num(input.fee));
    var text = input.text == null ? '' : String(input.text);
    var norm = normalizeText(text);
    var items = sanitizeKeywords(list);

    var matched = [];
    if (norm) {
      items.forEach(function (item) {
        if (norm.indexOf(normalizeText(item.keyword)) !== -1) {
          var minFee = item.minFee;
          matched.push({
            keyword: item.keyword,
            minFee: minFee,
            exceptionMet: minFee > 0 ? fee >= minFee : false,
            shortfall: minFee > 0 ? Math.max(0, minFee - fee) : 0
          });
        }
      });
    }

    var blocking = matched.filter(function (m) { return !m.exceptionMet; });
    var decision;
    var requiredFee = null;
    var shortfall = 0;

    if (!matched.length) {
      decision = 'accept';
    } else if (!blocking.length) {
      decision = 'accept';
    } else {
      decision = 'pass';
      var impossible = false;
      var maxReq = 0;
      blocking.forEach(function (m) {
        if (m.minFee <= 0) impossible = true;
        else if (m.minFee > maxReq) maxReq = m.minFee;
      });
      if (!impossible) {
        requiredFee = maxReq;
        shortfall = Math.max(0, maxReq - fee);
      }
    }

    var feeToPass = null;
    if (matched.length) {
      var possible = true;
      var need = 0;
      matched.forEach(function (m) {
        if (m.minFee <= 0) possible = false;
        else if (m.minFee > need) need = m.minFee;
      });
      feeToPass = possible ? need : null;
    }

    return {
      decision: decision,
      matchedCount: matched.length,
      matched: matched,
      blockingCount: blocking.length,
      requiredFee: requiredFee,
      feeToPass: feeToPass,
      shortfall: shortfall,
      fee: fee,
      normalizedText: norm
    };
  }

  /* ---------------------------------------------------- 3) 지연 소명 */

  function parseTimeMinutes(value) {
    var s = String(value == null ? '' : value).trim();
    var m = /^(\d{1,2})[:.]?(\d{2})$/.exec(s);
    if (!m) return null;
    var h = Number(m[1]);
    var mi = Number(m[2]);
    if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
    return h * 60 + mi;
  }

  function formatTime(minutes) {
    var m = ((Math.round(minutes) % 1440) + 1440) % 1440;
    var h = Math.floor(m / 60);
    var mi = m % 60;
    return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi;
  }

  function diffMinutes(a, b) {
    return ((b - a) % 1440 + 1440) % 1440;
  }

  function delayRecord(input) {
    input = input || {};
    var complexName = String(input.complexName == null ? '' : input.complexName).trim();
    var date = String(input.date == null ? '' : input.date).trim();
    var orderNo = String(input.orderNo == null ? '' : input.orderNo).trim();
    var reason = String(input.reason == null ? '' : input.reason).trim();
    var arriveMin = parseTimeMinutes(input.arrive);
    var walkStartMin = parseTimeMinutes(input.walkStart);
    var deliveredMin = parseTimeMinutes(input.delivered);

    var timesOk = arriveMin !== null && walkStartMin !== null && deliveredMin !== null;
    var valid = !!(complexName && timesOk);

    var waitMin = 0;
    var finalMin = 0;
    var totalMin = 0;
    var overnight = false;

    if (timesOk) {
      waitMin = diffMinutes(arriveMin, walkStartMin);
      finalMin = diffMinutes(walkStartMin, deliveredMin);
      totalMin = diffMinutes(arriveMin, deliveredMin);
      overnight = deliveredMin < arriveMin;
    }

    var sequenceOk = valid && (waitMin + finalMin === totalMin) && totalMin > 0 && totalMin <= 720;

    return {
      valid: valid,
      timesOk: timesOk,
      sequenceOk: sequenceOk,
      complexName: complexName,
      date: date,
      orderNo: orderNo,
      reason: reason,
      arriveMin: arriveMin,
      walkStartMin: walkStartMin,
      deliveredMin: deliveredMin,
      arrive: arriveMin === null ? '' : formatTime(arriveMin),
      walkStart: walkStartMin === null ? '' : formatTime(walkStartMin),
      delivered: deliveredMin === null ? '' : formatTime(deliveredMin),
      waitMin: waitMin,
      finalMin: finalMin,
      totalMin: totalMin,
      overnight: overnight
    };
  }

  function buildStatement(input) {
    var r = delayRecord(input);
    if (!r.valid || !r.sequenceOk) return '';

    var lines = [];
    lines.push('[지연 면책 이의신청 소명]');
    lines.push('');
    lines.push('· 단지명: ' + r.complexName + (r.orderNo ? ' / 주문번호 ' + r.orderNo : ''));
    lines.push('· 일시: ' + (r.date || '(날짜 미입력)'));
    lines.push('· 단지 도착: ' + r.arrive);
    lines.push('· 도보 출발: ' + r.walkStart + ' (도착 후 ' + r.waitMin + '분 대기)');
    lines.push('· 전달 완료: ' + r.delivered + ' (도보 출발 후 ' + r.finalMin + '분 · 단지 도착 후 총 ' + r.totalMin + '분)');
    if (r.reason) lines.push('· 현장 상황: ' + r.reason);
    lines.push('');
    lines.push(
      '위 시간은 단지 도착 직후부터 원터치로 기록한 실제 시각입니다. ' +
      r.complexName + '은(는) 차량 출입이 통제되어 정문에서 도보로 이동해야 하는 단지로, ' +
      '단지 도착 후 ' + r.waitMin + '분 만에 도보로 출발해 전달 완료까지 ' + r.finalMin + '분' +
      '(단지 도착 후 총 ' + r.totalMin + '분)이 소요되었습니다. ' +
      (r.reason ? '현장 상황: ' + r.reason + '. ' : '') +
      '해당 체류 시간은 배달 지연으로 처리되어야 하는 통제 단지 출입·도보 이동 시간이므로, ' +
      '위 기록을 근거로 지연 면책 및 이의신청을 요청드립니다.'
    );
    return lines.join('\n');
  }

  return {
    BASIS: BASIS,
    num: num,
    round: round,
    round1: round1,
    apartmentType: apartmentType,
    deliveryProfit: deliveryProfit,
    normalizeText: normalizeText,
    defaultKeywords: defaultKeywords,
    sanitizeKeywords: sanitizeKeywords,
    parseKeywords: parseKeywords,
    serializeKeywords: serializeKeywords,
    evaluateCall: evaluateCall,
    parseTimeMinutes: parseTimeMinutes,
    formatTime: formatTime,
    diffMinutes: diffMinutes,
    delayRecord: delayRecord,
    buildStatement: buildStatement
  };
}));
