const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const roots=['tools/travel-duty-calc/assets'];
const eq=assert.deepEqual;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' expected '+b);
const invalid=f=>assert.throws(f,RangeError);
for (const root of roots) {
  const dir=path.resolve(__dirname,'..',root);
  for(const file of ['calc.js','app.js','style.css']) eq(fs.readFileSync(path.join(dir,file)),fs.readFileSync(path.join(__dirname,'..',roots[0],file)));
  const C=require(path.join(dir,'calc.js'));
  let count=0;
  function test(name,fn){try{fn();count++}catch(e){console.error(root,name);throw e}}
  const fx=(x={})=>C.fxCompare({currency:'USD',amount:100,rateKrw:1400,...x});
  const duty=(x={})=>C.dutyFreeCalc({usdKrw:1400,...x});
  const item=(priceUsd,category='general',qty=1,domestic=false)=>({priceUsd,category,qty,domestic});
  const bottle=(bottles=1,mlPerBottle=700,priceUsd=100,kind='whisky')=>({kind,bottles,mlPerBottle,priceUsd});
  const smoke=(count,kind='cigarette')=>({kind,count,priceUsd:70});
  test('DCC unique',()=>{
    let r=fx({travelPct:2,dccPct:0});
    eq(r.methods.map(m=>m.krw),[141050,141540,142800,140000]);
    eq(r.best.key,'dcc');eq(r.dccLoss,0);eq(r.dccLossPct,0);assert(!r.headline.includes('절약'));
  });
  test('non DCC',()=>{let r=fx();eq(r.best.key,'travel');eq(r.dccLoss,4200);near(r.dccOverBestPct,.03)});
  test('cash',()=>eq(fx({travelPct:1}).best.key,'cash'));
  test('card',()=>eq(fx({travelPct:1,brandPct:0,issuerPct:0}).best.key,'card'));
  test('all ties',()=>eq(fx({cashPreferPct:100,brandPct:0,issuerPct:0,dccPct:0}).winners.length,4));
  test('tie at won precision',()=>eq(fx({amount:1,rateKrw:10}).winners.length,4));
  test('half won',()=>eq(fx({amount:1,rateKrw:100,dccPct:.5}).methods[3].krw,101));
  test('100 unit',()=>{for(const currency of ['JPY','VND'])eq(fx({currency,amount:100,rateKrw:5.13}).baseKrw,5.13)});
  test('currencies',()=>{eq(Object.keys(C.CURRENCIES).length,13);for(const [currency,c] of Object.entries(C.CURRENCIES)){eq(c.rateKrw,null);eq(fx({currency,amount:c.unit}).baseKrw,1400)}});
  test('bad currency',()=>{for(const currency of ['XYZ','constructor','__proto__',''])invalid(()=>fx({currency}))});
  for(const x of [undefined,null,NaN,Infinity,-Infinity,'',' ',0,-1,'0','3e2','1,400',false,{},[]])test('rate '+String(x),()=>{
    invalid(()=>fx({rateKrw:x}));invalid(()=>duty({usdKrw:x}));invalid(()=>C.cartTotal([],x));
    for(const fn of ['generalCalc','alcoholCalc','perfumeCalc','tobaccoCalc'])invalid(()=>C[fn](undefined,x,true));
  });
  test('bad fees and amount',()=>{for(const x of [{amount:0},{amount:-3},{dccPct:-.1},{brandPct:NaN},{issuerPct:''},{cashPreferPct:101},{rateKrw:1e15,amount:10000}])invalid(()=>fx(x))});
  test('generated comparisons',()=>{
    let seed=20261230;
    const next=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0);
    for(let i=0;i<10000;i++){
      const [a,b,c,d]=Array.from({length:4},()=>next()%501);
      const r=fx({cashSpreadPct:a/100,cashPreferPct:0,brandPct:b/100,issuerPct:0,travelPct:c/100,dccPct:d/100});
      const expected=[a,b,c,d].map(k=>140000+14*k), min=Math.min(...expected);
      eq(r.methods.map(m=>m.krw),expected);eq(r.best.krw,min);
      eq(r.dccLoss,expected[3]-min);eq(r.winners.length,expected.filter(x=>x===min).length);
      for(const m of r.methods){eq(m.diffFromBest,m.krw-min);eq(m.isBest,m.krw===min)}
    }
  });
  test('below and at limit',()=>{for(const x of [799.99,800])eq(duty({items:[item(x)]}).qualifies,true)});
  test('cent precision',()=>eq(duty({items:[item(799.7),item(.1,'general',3)]}).qualifies,true));
  test('rounded zero is still over',()=>{let r=duty({usdKrw:100,items:[item(800.01)]});eq(r.taxBefore,0);eq(r.qualifies,false)});
  test('standard tax',()=>{let r=duty({items:[item(1000)]});eq([r.taxBefore,r.discount,r.declared,r.undeclared,r.repeat],[42000,12600,29400,58800,67200])});
  test('cap',()=>eq(duty({items:[item(10000)]}).discount,200000));
  test('high first',()=>eq(duty({items:[item(800),item(400,'clothing')]}).taxBefore,84000));
  test('domestic priority',()=>eq(duty({items:[item(400,'clothing'),item(800,'general',1,true)]}).taxBefore,100800));
  test('rates',()=>{for(let [c,r] of Object.entries({general:15,clothing:18,fur:19,antler:21,amusement:47}))eq(duty({items:[item(900,c)]}).taxBefore,r*1400)});
  test('high bands',()=>{for(const [id,p,b] of [['luxury',1923000,288450],['jewelry',4808000,721200]]){
    const cat=C.categoryById(id);near(C.tieredTax(p,cat),b);near(C.tieredTax(p+1000,cat),b+450);near(C.tieredTax(p-1000,cat),b-150);
  }});
  test('ordinary band priority',()=>eq(duty({items:[item(500,'luxury'),item(800,'clothing')]}).taxBefore,105000));
  test('high band allocation',()=>eq(duty({usdKrw:1000,items:[item(2023,'luxury'),item(800,'clothing')]}).taxBefore,306450));
  test('invalid goods',()=>{for(const it of [item(0),item(1.001),item(-1),item(1,'bad'),item(100,'general',1.5)])invalid(()=>duty({items:[it]}))});
  test('separate limits',()=>eq(duty({items:[item(800)],alcohol:bottle(4,500,100),tobacco:smoke(200),perfume:bottle(2,50,1000)}).qualifies,true));
  test('volume only',()=>eq(duty({alcohol:bottle(3,700,100)}).alcohol.taxableBottles,1));
  test('price only',()=>eq(duty({alcohol:bottle(2,500,200.01)}).alcohol.taxableBottles,1));
  test('full bottle',()=>eq(duty({alcohol:bottle(1,500,400.01)}).alcohol.taxableUsd,400.01));
  test('no bitmask overflow',()=>eq(duty({alcohol:bottle(40,100,10)}).alcohol.freeBottles,20));
  test('whisky',()=>{let r=duty({alcohol:bottle(3,700,100)});near(r.alcohol.taxKrw,217772.8);eq(r.discount,8400)});
  test('beer',()=>near(C.alcoholBottleTax('beer',3,500,1400).excise,442.85));
  test('wine',()=>near(C.alcoholBottleTax('wine',100,750,1400).excise,48300));
  test('minor',()=>{let r=duty({adult:false,alcohol:bottle(),tobacco:smoke(1)});eq(r.alcohol.freeBottles,0);eq(r.tobacco.freeCount,0);eq(r.qualifies,false)});
  test('bad quantity or value',()=>{for(const b of [bottle(-1),bottle(1.2),bottle(2,0),bottle(1,10,0)])for(const k of ['alcohol','perfume'])invalid(()=>duty({[k]:b}))});
  test('tobacco below',()=>eq(duty({tobacco:smoke(200)}).tobacco.totalUsd,70));
  test('tobacco above',()=>{let r=duty({tobacco:smoke(400)});eq(r.tobacco.taxableUsd,35);eq(r.tobacco.tobaccoTax,10070);eq(r.discount,5880)});
  test('heated',()=>eq(duty({tobacco:smoke(220,'heated')}).tobacco.excise,529));
  test('liquid',()=>{const liquid={...smoke(20,'liquid'),nicotinePct:.9,synthetic:false};
    eq(duty({tobacco:liquid}).qualifies,true);
    eq(duty({tobacco:{...liquid,count:21}}).tobacco.excise,370);
    for(const nicotinePct of [undefined,0,1,1.1])invalid(()=>duty({tobacco:{...liquid,nicotinePct}}));
    const original=Date.now;
    try {Date.now=()=>Date.parse('2026-12-30T00:00:00Z');eq(duty({tobacco:{...liquid,count:21,synthetic:true}}).tobacco.excise,185);
      Date.now=()=>Date.parse('2028-04-24T00:00:00+09:00');invalid(()=>duty({tobacco:{...liquid,count:21,synthetic:true}}))
    }finally{Date.now=original}
  });
  test('perfume single',()=>eq(duty({perfume:bottle(1,101,80)}).perfume.taxableUsd,80));
  test('perfume multiple estimate',()=>eq(duty({perfume:bottle(3,50,80)}).perfume.taxableUsd,80));
  test('cart',()=>{let a=[{usd:800},{usd:1.25}];eq(C.cartUsd(a).totalKrw,null);eq(C.cartTotal(a,1400).overKrw,1750)});
  test('alcohol duty override',()=>{
    let r=duty({alcohol:{...bottle(3,700,100),dutyPct:0}});
    eq(r.alcohol.duty,0);eq(r.discount,0);eq(r.alcohol.excise,100800);
  });
  test('tobacco duty override',()=>{
    let r=duty({tobacco:{...smoke(400),dutyPct:10}});
    eq(r.tobacco.duty,4900);eq(r.discount,1470);
  });
  test('invalid override',()=>invalid(()=>duty({tobacco:{...smoke(400),dutyPct:-1}})));
  test('direct total below base',()=>{
    const r=fx({dccPct:15,dccTotalKrw:139511});
    eq(r.best.key,'dcc'); eq(r.dccLoss,0); eq(r.methods[3].krw,139511);
    eq(r.methods[3].diffFromBase,-489); assert(!r.headline.includes('절약'));
  });
  test('direct total tied',()=>eq(fx({dccTotalKrw:140000}).winners.map(x=>x.key),['travel','dcc']));
  test('direct total above',()=>eq(fx({dccTotalKrw:141000,dccPct:0}).dccLoss,1000));
  test('direct quote invalid',()=>{for(let dccTotalKrw of [null,0,-3,'',4.2,NaN,Infinity])invalid(()=>fx({dccTotalKrw}))});
  test('min positive rate',()=>{invalid(()=>fx({rateKrw:1e-7}));invalid(()=>duty({usdKrw:1e-7}))});
  test('half-won decimal rounding',()=>{
    eq(fx({amount:1.15,rateKrw:100,dccPct:10}).methods[3].krw,127);
    eq(fx({amount:1.15,rateKrw:10}).baseWon,12);
  });
  test('general 1-cent over, no float noise',()=>{
    const r=duty({items:[item(800.01)],usdKrw:1000});eq(r.taxBefore,2);eq(r.qualifies,false);
  });
  test('item limits',()=>{invalid(()=>duty({items:[item(1e12,'general',10000)]}));invalid(()=>C.cartTotal([{usd:1e12}],1e10))});
  test('cart source index',()=>eq(C.cartUsd([{usd:0},null,{usd:12}]).items[0].sourceIndex,2));
  test('not classified as 47 percent',()=>assert(!C.categoryById('amusement').label.includes('총포')));
  test('separate discount base',()=>{
    const r=duty({items:[item(1000)],alcohol:bottle(3,700,100)});
    eq(r.discountBase,70000);eq(r.discount,21000);eq(r.taxBefore,259773);eq(r.declared,238773)
  });
  test('rounding and invariants across amounts and currencies',()=>{
    for(let i=1;i<=2500;i++){
      let unit=i%2?100:1, rate=81723+i, amount=231+i, fee=i%251;
      const r=fx({currency:i%2?'JPY':'USD',amount:amount/100,rateKrw:rate/100,dccPct:fee/100});
      const expected=Math.floor((rate*amount*(10000+fee)+50000000*unit)/(100000000*unit));
      eq(r.methods[3].krw,expected);
      assert(r.dccLoss>=0 && r.methods.every(m=>m.diffFromBest>=0));
    }
  });
  test('legacy keys',()=>{eq(C.CHECKLIST.length,18);eq(C.COUNTRIES.length,14);eq(C.countryById('it').currency,'EUR')});
  console.log('PASS',root,count,'cases including 10000 fee and 2500 decimal comparisons');
}
