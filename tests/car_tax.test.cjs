const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '../tools/car-tax-calc');
const calc = require(path.join(root, 'assets/calc.js'));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('승용차 배기량 구간과 최초 등록 반기', () => {
  for (const [cc, rate] of [[1000,80],[1001,140],[1600,140],[1601,200]]) {
    const car = {cc, taxYear:2027, regYear:2025};
    const june = calc.annualTax({...car, regMonth:6});
    const july = calc.annualTax({...car, regMonth:7});
    assert.equal(june.A, cc * rate);
    assert.deepEqual([june.dep1, june.dep2, july.dep1, july.dep2], [.05,.05,0,.05]);
  }
  assert.equal(calc.annualTax({kind:'ev'}).total, 130000);
});

test('보유 기간별 연납 합계는 윤년을 포함한 각 연도의 계산값과 일치', () => {
  for (const year of [2027, 2028, 2086]) {
    const result = calc.tenYearPresets({taxYear:year, years:15});
    for (const row of result.rows) {
      const totals = {icePrepay:0, evPrepay:0};
      for (let i=0; i<15; i++) {
        for (const kind of ['ice', 'ev']) {
          const annual = calc.annualTax({cc:row.cc, kind, regYear:year, regMonth:1, taxYear:year+i});
          const days = new Date(Date.UTC(year+i, 1, 29)).getUTCMonth() === 1 ? 366 : 365;
          const discount = Math.floor(annual.tax * (days-31) / (days*200)) * 10;
          const after = annual.tax - discount;
          totals[kind+'Prepay'] += after + Math.floor(after*3/100)*10;
        }
      }
      assert.equal(row.icePrepay, totals.icePrepay);
      assert.equal(row.evPrepay, totals.evPrepay);
      assert.equal(row.diffPrepay, totals.icePrepay - totals.evPrepay);
    }
  }
});

test('분납 및 연납 요약에 실제 세금이 더 적은 차종과 차액 표시', () => {
  for (const [cc, name] of [[998,'내연차'], [1999,'전기차']]) {
    const fields = {'ten-cc':{value:cc, addEventListener(){}}, 'ten-years':{value:10, addEventListener(){}}, 'tn-verdict':{}, 'tn-copy-text':{}};
    const document = {getElementById:id=>fields[id], querySelectorAll:()=>[]};
    vm.runInNewContext(fs.readFileSync(path.join(root,'assets/app.js'),'utf8'),
      {window:{CarTaxCalc:calc}, document, location:{hash:''}});
    const r = calc.tenYear({cc,years:10,taxYear:2027});
    const label = diff => name + '가 ' + Math.abs(diff).toLocaleString('en-US') + '원 적음';
    assert.equal(fields['tn-verdict'].textContent, label(r.diffAnnual));
    assert.ok(fields['tn-copy-text'].value.includes(label(r.diffAnnual)));
    assert.ok(fields['tn-copy-text'].value.includes(label(r.diffPrepay)));
  }
});

test('모바일 카드의 차령과 경감률 대응', () => {
  const row = html.match(/<th scope="row">경감률<\/th>(.*?)<\/tr>/)[1];
  const cells = [...row.matchAll(/data-label="([^"]+)">(\d+)%/g)].map(m=>[m[1], Number(m[2])]);
  assert.deepEqual(cells, [['1~2년',0],['3년',5],['5년',15],['8년',30],['10년',40],['12년 이상',50]]);
});

test('정부기관 비대표 안내와 세목별 원문 링크', () => {
  const section = html.split('<section class="sources"')[1].split('</section>')[0];
  for (const [article, id] of [['제127조','1000226842'],['제151조','1031196225'],
      ['제125조','1031061503'],['제66조','1026462017']]) {
    assert.ok(section.split('\n').some(line=>line.includes(article) && line.includes('lsJoLnkSeq='+id)));
  }
  assert.ok(html.includes('정부 기관을 대표하지 않'));
});

test('보이는 FAQ와 검색용 FAQ의 양도·말소 환급 및 승계 설명 일치', () => {
  const faq = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map(m=>JSON.parse(m[1])).find(item=>item['@type']==='FAQPage');
  const answer = faq.mainEntity.find(item=>item.name.includes('연납은 어떻게')).acceptedAnswer.text;
  assert.ok(html.includes('<p>'+answer+'</p>'));
  assert.match(answer, /환급받을 수 있습니다.*승계/);
  assert.doesNotMatch(html, /환급되지 않는 것이 원칙|2기분 세액의 약 1\.25%/);
});

test('6월·9월 공제는 제2기분을 기준으로 계산', () => {
  const annual = calc.annualTax({cc:2000, taxYear:2027, regYear:2025, regMonth:7});
  const rows = calc.prepayTable(annual).rows;
  assert.equal(annual.q2, 190000);
  assert.equal(rows.find(r=>r.key==='jun').discount, 9500);
  assert.equal(rows.find(r=>r.key==='sep').discount, 4750);
});

test('적격 전기차 신차의 취득 연도별 한도와 감면 종료 후 재확인', () => {
  const car = {kind: 'ev', price: 33000000};
  assert.equal(calc.acquisition(car).year, 2027);
  for (const [year, limit, due] of [
    [2026, 1400000, 700000], [2027, 900000, 1200000],
    [2028, 700000, 1400000], [2029, 700000, 1400000], [2030, 0, 2100000]
  ]) {
    const r = calc.acquisition({...car, year});
    assert.deepEqual([r.base, r.tax, r.creditLimit, r.credit, r.final],
      [30000000, 2100000, limit, limit, due]);
    if (year === 2030) assert.match(r.creditReason, /재확인/);
    assert.equal(calc.acquisition({...car, year, evEligible: false}).final, 2100000);
  }
});

test('중고 전기차의 시가표준액 기준, 한도 직전·동일·초과 및 10원 절사', () => {
  for (const [year, limit] of [[2026, 1400000], [2027, 900000], [2028, 700000], [2029, 700000]]) {
    for (const delta of [-10, 0, 10]) {
      const marketPrice = Math.ceil((limit + delta) * 100 / 7);
      const r = calc.acquisition({type: 'used', kind: 'ev', price: 1000000, marketPrice, year});
      assert.equal(r.base, marketPrice);
      assert.equal(r.tax, limit + delta);
      assert.equal(r.credit, Math.min(limit, r.tax));
      assert.equal(r.final, Math.max(delta, 0));
    }
  }
});

test('고시 대상 선택과 연도 변경은 신차 비교표에 반영되고 다른 차종 감면과 독립', () => {
  for (const year of [2026, 2027, 2028, 2029]) {
    const grid = calc.acquisitionGrid({year});
    const excluded = calc.acquisitionGrid({year, evEligible: false});
    grid.forEach((row, i) => {
      assert.equal(row.ev, calc.acquisition({kind: 'ev', price: row.price, year}).final);
      assert.deepEqual(excluded[i], {...row, ev: row.normal});
    });
    const car = {year, price: 33000000, evEligible: false};
    assert.equal(calc.acquisition({...car, kind: 'hydrogen'}).final, year <= 2027 ? 700000 : 2100000);
    assert.equal(calc.acquisition({...car, kind: 'compact'}).final, year <= 2027 ? 450000 : 1200000);
    assert.equal(calc.acquisition({...car, kind: 'hybrid'}).final, 2100000);
  }
});

test('취득세 FAQ와 복사문, 실제 납부액, 공포 근거가 일치', () => {
  const faq = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map(m => JSON.parse(m[1])).find(item => item['@type'] === 'FAQPage');
  const answer = faq.mainEntity.find(item => item.name.includes('전기차 취득세')).acceptedAnswer.text;
  assert.ok(html.includes('<p>' + answer + '</p>'));
  assert.match(answer, /2027년 90만원.*2028~2029년 70만원/);
  assert.match(html, /gwanbo\.go\.kr.*제22178호/);
  assert.doesNotMatch(html, /국회에? 계류/);
  const fields = {'aq-copy-text': {}, 'aq-final': {}, 'aq-note': {}};
  for (const [id, value] of Object.entries({'acq-year': '2027', 'acq-kind': 'ev', 'acq-price': '33000000'})) {
    fields[id] = {value, addEventListener() {}};
  }
  const document = {getElementById: id => fields[id], querySelectorAll: () => []};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/app.js'), 'utf8'),
    {window: {CarTaxCalc: calc}, document, location: {hash: ''}});
  assert.equal(fields['aq-final'].textContent, '1,200,000원');
  assert.match(fields['aq-copy-text'].value, /납부할 취득세: 1,200,000원/);
  assert.match(fields['aq-note'].textContent, /90만원/);
});

test('소유분 자동차세의 6월 말과 7월 초 차령 경계 유지', () => {
  for (const [regMonth, firstHalf, total] of [[6, 130000, 260000], [7, 143000, 273000]]) {
    const r = calc.annualTax({cc: 2000, taxYear: 2027, regYear: 2016, regMonth});
    assert.deepEqual([r.q1 + r.edu1, r.q2 + r.edu2, r.total], [firstHalf, 130000, total]);
  }
});
