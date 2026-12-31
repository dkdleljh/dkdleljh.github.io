'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {test}=require('node:test'),assert=require('node:assert/strict'),eq=assert.deepStrictEqual;
const root=path.resolve(process.argv[2]||path.join(__dirname,'../../tools/nhis-settlement-calc'));
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const folder=path.join(root,process.argv[3]||'assets');
const key='zenith_nhis_settlement_checklist_v1';
function mount(storage={[key]:'{"ck-april":true,"unknown":true}',other:'keep'}){
 const els={},chips=[],captures=[],events=[],copies=[];
 const make=(id,value='',checked=false,attrs={})=>{
  const listeners={};
  const el={id,value,checked,textContent:'',innerHTML:'',addEventListener:(type,f)=>{(listeners[type]??=[]).push(f);},
   setAttribute:(k,v)=>{attrs[k]=v;},getAttribute:k=>attrs[k],fire:(type='click',event={target:el})=>(listeners[type]||[]).forEach(fn=>fn(event))};
  if(id)els[id]=el;return el;
 };
 for(const m of html.matchAll(/<[^<>]*?\sid="([^"]+)"[^>]*>/g)){
  const id=m[1]; assert(!els[id],id+' duplicate');
  let value=m[0].match(/value="([^"]*)"/)?.[1]||'';
  if(m[0].startsWith('<select')){const options=html.slice(m.index).split('</select>')[0].match(/<option[^>]+>/g);value=(options.find(o=>o.includes('selected'))||options[0]).match(/value="([^"]*)"/)[1];}
  make(id,value,m[0].includes(' checked'));
 }
 for(const m of html.matchAll(/data-set='([^']+)'/g))chips.push(make(null,'',false,{'data-set':m[1]}));
 const document={documentElement:make(null),getElementById:k=>els[k],querySelectorAll:()=>chips};
 const window={document,localStorage:{getItem:k=>storage[k],setItem:(k,v)=>storage[k]=v,removeItem:k=>delete storage[k]},
  location:{hash:'#settle'},addEventListener(){},ZenithTrack:{calcComplete:s=>events.push(s)},ZenithAIT:{capture:r=>captures.push(r)}};
 const ctx=vm.createContext({window,document,history:{replaceState(a,b,h){window.location.hash=h;}},navigator:{clipboard:{writeText:s=>{copies.push(s);return Promise.resolve();}}}});
 for(const f of ['calc.js','app.js'])vm.runInContext(fs.readFileSync(path.join(folder,f),'utf8'),ctx);
 const set=(k,v)=>{const el=els[k]; if(typeof v==='boolean')el.checked=v;else el.value=String(v);el.fire('input');};
 return {els,window,storage,events,copies,captures,document,chips,set,txt:k=>els[k].textContent};
}
test('initial render',()=>{let t=mount();eq(t.txt('st-diff'),'+488,040원');eq(t.events,[]);eq(t.document.documentElement.getAttribute('data-nhis-settlement-ready'),'1');});
test('split labels and refund',()=>{let t=mount();t.set('st-pay',36000000);t.set('st-prev-wage',3500000);eq(t.txt('st-april'),'순환급 121,120원');eq(t.txt('st-total-worker'),'122,020원');eq(t.txt('st-monthly-worker'),'122,840원');assert(t.els['st-copy-text'].value.includes(t.txt('st-april')));});
test('direct installments exact',()=>{let t=mount();t.set('st-paid-total',true);t.set('st-pay',36000000);t.set('st-paid-health',1284119);t.set('st-installments',12);eq(t.txt('st-april'),'순공제 123,681원');assert(t.els['st-schedule-rows'].innerHTML.includes('2028년 3월'));});
test('missing rates and invalid edit clear stale values',()=>{let t=mount();t.set('st-year',2027);eq(t.txt('st-april'),'산출 보류');assert(t.els['st-copy-text'].value.includes('미등록'));t.set('st-work-months','');eq(t.els['st-copy-text'].value,'');t.els['st-reset'].fire();eq(t.txt('st-diff'),'+488,040원');});
test('retirement carry and summary',()=>{let t=mount();t.set('rt-direct',true);t.set('rt-balance',40000);assert(t.txt('rt-detail').includes('최초 고지'));t.set('rt-continue',true);assert(t.els['rt-copy-text'].value.includes('계속 분할'));t.els['rt-reset'].fire();eq(t.els['rt-direct'].checked,false);});
test('raise summary and invalid input',()=>{let t=mount();t.set('rs-prev-wage',3500000);t.set('rs-raise-rate',0);assert(t.els['rs-rows'].innerHTML.includes('순환급 121,120원'));t.set('rs-year',2027);assert(t.els['rt-copy-text'].value.includes('산출 보류'));t.set('rt-work-months',0);assert(!t.els['rt-copy-text'].value.includes('퇴직정산'));});
test('monthly source switch',()=>{let t=mount();t.set('ex-year',2027);t.set('ex-month',10);assert(t.txt('ex-period').includes('일반소득 2025년 / 연금 2026년'));t.set('ex-month',11);assert(t.txt('ex-period').includes('일반소득 2026년'));t.set('ex-business',-1);eq(t.txt('ex-health'),'–');eq(t.els['ex-copy-text'].value,'');});
test('checklist reload',()=>{let t=mount();eq(t.txt('ck-progress'),'1 / 12 완료');t.els['ck-list'].fire('change',{target:{id:'ck-bonus',checked:true}});eq(mount(t.storage).txt('ck-progress'),'2 / 12 완료');eq(JSON.parse(t.storage[key]).unknown,true);eq(t.storage.other,'keep');});
test('all presets and captures',()=>{let t=mount();eq(t.chips.length,16);for(const c of t.chips){c.fire();for(const k of ['st','rt','ex'])assert(t.els[k+'-copy-text'].value.length>0);}assert(t.captures.length>0);assert(t.captures.every(c=>c.metrics.every(m=>Number.isFinite(m.value))));assert(t.events.every(v=>['settle','extra','raise'].includes(v)));});
test('tabs and clipboard',()=>{let t=mount();for(const [tab,k] of [['raise','rt'],['extra','ex'],['settle','st']]){t.els['tab-'+tab].fire();eq(t.window.location.hash,'#'+tab);let n=t.events.length;t.els[k+'-copy'].fire();eq(t.events.length,n);eq(t.copies.at(-1),t.els[k+'-copy-text'].value);assert(t.copies.at(-1));}});
test('navigation cannot replace a retirement capture',()=>{let t=mount();t.set('rt-pay',25000000);eq(t.captures.at(-1).title,'퇴직정산');t.els['tab-raise'].fire();t.els['tab-settle'].fire();eq(t.captures.length,1);});
