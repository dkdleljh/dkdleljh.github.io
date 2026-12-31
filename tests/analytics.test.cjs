const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm')
const source = require('node:fs').readFileSync(require('node:path').join(__dirname,'../assets/zenith_analytics.js'),'utf8')
const GTAG = 'https://www.googletagmanager.com/gtag/js?id=G-2SZ4JS6KW4&l=zenithAnalytics'
const CLARITY = 'https://www.clarity.ms/tag/zusqxq99j2'
const GRANT = {ad_Storage:'denied', analytics_Storage:'granted'}
const DENY = {ad_Storage:'denied', analytics_Storage:'denied'}
const SENSITIVE = ['/tools/nhis-settlement-calc/','/tools/national-pension-calc/','/tools/overtime-pay-calc/','/tools/salary-calc/','/tools/nhis-dependent-calc/','/tools/severance-calc/',
  '/tools/unemployment-calc/','/tools/freelance-tax-calc/','/tools/health-checkup-calc/','/tools/parental-leave-calc/','/tools/year-end-tax-calc/','/en/tools/en-salary/',
  '/en/tools/en-severance/','/en/tools/en-freelance/']
function boot(pathname, {allow, gpc, blocked, noindex}={}) {
 const scripts=[], controls={}, listeners={}, storage={}, cookieWrites=[], timers=[]
 const make=tag=>({tag, style:{}, scrollIntoView(){}, append(){}, prepend(){}, setAttribute(k,v){this[k]=v}, replaceChildren(){},
   addEventListener(k,f){ if(tag==='button') controls[this.textContent]=f }})
 const document={body:make('body'),head:{append(x){scripts.push(x)}},createElement:make,querySelector:()=>noindex,
   addEventListener(k,f){listeners[k]=f},removeEventListener(k){delete listeners[k]}}
 Object.defineProperty(document,'cookie',{get:()=>'zenith_ga=one; zenith_ga_G-2SZ4JS6KW4=two; _clck=three; _clsk=four; other=five',
   set:v=>cookieWrites.push(v)})
 const xhrLog=[], beaconLog=[]
 function XHR(){ this.url='' }
 XHR.prototype.open=function(m,u){ this.url=String(u) }
 XHR.prototype.send=function(){ xhrLog.push(this.url) }
 const window={fetch:async input=>String(input.url||input),addEventListener(k,f){listeners['window:'+k]=f},XMLHttpRequest:XHR}
 const location={hostname:'dkdleljh.github.io',origin:'https://dkdleljh.github.io',pathname,search:'?salary=SECRET',hash:'#SECRET'}
 const localStorage={setItem(k,v){if(blocked)throw Error();storage[k]=v},getItem(k){if(blocked)throw Error();return storage[k]}}
 const nav={globalPrivacyControl:gpc,sendBeacon(u){beaconLog.push(String(u));return true}}
 if(allow !== undefined) storage.zenith_measurement_v1=JSON.stringify({allow,until:Date.now()+60000})
 vm.runInNewContext(source,{document,location,window,localStorage,navigator:nav,
   setTimeout(fn){timers.push(fn);return timers.length}})
 const srcs=()=>scripts.map(s=>s.src).filter(Boolean)
 const norm=x=>JSON.parse(JSON.stringify(x))
 const q=()=>norm(Array.from(window.zenithAnalytics||[]).map(a=>Array.from(a)))
 const cq=()=>norm(Array.isArray(window.clarity&&window.clarity.q)?window.clarity.q.map(a=>Array.from(a)):[])
 const click=(label,role)=>{ const n={textContent:label,value:'',getAttribute:k=>k==='role'?role:null,closest(){return n}}; listeners.click({isTrusted:true,target:n}) }
 const change=()=>listeners.change({isTrusted:true,target:{matches:()=>true}})
 const tick=ms=>timers.splice(0).forEach(fn=>fn()) // not used for time
 const xhr=url=>{const x=new window.XMLHttpRequest();x.open('POST',url);x.send('payload')}
 const beacon=url=>nav.sendBeacon(url,'payload')
 return {scripts,srcs,controls,listeners,window,document,storage,cookieWrites,timers,q,cq,click,change,location,xhr,beacon,xhrLog,beaconLog}
}
function runTimers(a){ a.timers.splice(0).forEach(fn=>fn()) }
function labels(path){ return path.startsWith('/en/')
  ? {allow:'Allow',decline:'Decline',on:'Analytics settings · On',off:'Analytics settings · Off'}
  : {allow:'허용',decline:'거부',on:'방문 분석 설정 · 허용',off:'방문 분석 설정 · 꺼짐'} }

test('general page: Consent V2 allow, event, revoke and regrant on the same page',()=>{
 const a=boot('/tools/jeonse-calc/')
 assert.equal(a.scripts.length,0)
 a.controls['허용']()
 assert.deepEqual(a.srcs().sort(),[GTAG,CLARITY].sort())
 assert.deepEqual(a.cq(),[['consentv2',GRANT]])
 assert.equal(a.window['ga-disable-G-2SZ4JS6KW4'],false)
 assert.equal(JSON.stringify(a.q()).includes('SECRET'),false)
 assert.equal(a.cq().some(c=>JSON.stringify(c).includes('SECRET')),false)
 const configs=a.q().filter(args=>args[0]==='config')
 assert.equal(configs.length,1)
 assert.equal(configs[0][2].send_page_view,true)
 assert.equal(configs[0][2].page_location,'https://dkdleljh.github.io/tools/jeonse-calc/')
 assert.equal(configs[0][2].page_title,'/tools/jeonse-calc/')
 assert.equal(configs[0][2].page_referrer,'')
 a.click('계산하기')
 assert.deepEqual(a.q().filter(args=>args[0]==='event').map(args=>args[1]),['calc_submit'])
 assert.deepEqual(a.cq().at(-1),['event','calc_submit'])
 // 철회
 a.controls['방문 분석 설정 · 허용']()
 a.controls['거부']()
 assert.equal(a.window['ga-disable-G-2SZ4JS6KW4'],true)
 assert.deepEqual(a.cq().at(-1),['consentv2',DENY])
 const writes=a.cookieWrites.join('\n')
 assert.ok(writes.includes('zenith_ga=; Max-Age=0'))
 assert.ok(writes.includes('_clck=; Max-Age=0'))
 assert.ok(writes.includes('_clsk=; Max-Age=0'))
 assert.ok(!writes.includes('other='))
 const nq=a.q().length, nc=a.cq().length
 a.click('계산하기'); a.change()
 assert.equal(a.q().length,nq); assert.equal(a.cq().length,nc)
 // 같은 화면에서 다시 허용
 a.controls['방문 분석 설정 · 꺼짐']()
 a.controls['허용']()
 assert.equal(a.window['ga-disable-G-2SZ4JS6KW4'],false)
 assert.deepEqual(a.cq().at(-1),['consentv2',GRANT])
 assert.deepEqual(a.srcs().sort(),[GTAG,CLARITY].sort())
 assert.equal(a.q().filter(args=>args[0]==='config').length,1)
 assert.equal(a.q().filter(args=>args[0]==='consent').length,1)
 assert.equal(a.timers.length,1)
 runTimers(a)
 assert.ok(a.cq().filter(c=>c[0]==='consentv2'&&c[1].analytics_Storage==='granted').length>=2)
 a.click('결과 복사')
 assert.deepEqual(a.q().filter(args=>args[0]==='event').map(args=>args[1]),['calc_submit','calc_result_copy'])
 assert.deepEqual(a.cq().at(-1),['event','calc_result_copy'])
})

test('sensitive calculators never load Clarity and send GA4 events only',()=>{
 for(const path of SENSITIVE){
  const a=boot(path), l=labels(path)
  assert.equal(a.scripts.length,0)
  a.controls[l.allow]()
  assert.deepEqual(a.srcs(),[GTAG])
  assert.equal(a.window.clarity,undefined)
  assert.equal(a.window['ga-disable-G-2SZ4JS6KW4'],false)
  a.click('계산하기')
  assert.deepEqual(a.q().filter(args=>args[0]==='event').map(args=>args[1]),['calc_submit'])
  // 철회 → 다시 허용해도 Clarity는 로드되지 않는다.
  a.controls[l.on](); a.controls[l.decline]()
  assert.equal(a.window['ga-disable-G-2SZ4JS6KW4'],true)
  a.controls[l.off](); a.controls[l.allow]()
  assert.equal(a.window['ga-disable-G-2SZ4JS6KW4'],false)
  assert.deepEqual(a.srcs(),[GTAG])
  assert.equal(a.window.clarity,undefined)
 }
})

test('initially declined, GPC, storage failure, noindex and protected routes stay shut',()=>{
 for(const options of [{allow:false},{allow:true,gpc:true},{gpc:true},{blocked:true},{allow:true,noindex:true}])
   assert.equal(boot('/',options).scripts.length,0)
 assert.equal(boot('/private/',{allow:true}).scripts.length,0)
 assert.equal(boot('/tools/bonjeon-calculator/',{allow:true}).scripts.length,0)
 const en=boot('/en/index.html',{allow:true})
 assert.deepEqual(en.srcs().sort(),[GTAG,CLARITY].sort())
 assert.deepEqual(en.cq(),[['consentv2',GRANT]])
 for(const g of ['/games/','/games/lumen-loop/','/games/bastion-core/','/games/en/'])
   assert.deepEqual(boot(g,{allow:true}).srcs().sort(),[GTAG,CLARITY].sort())
 assert.deepEqual(boot('/en/tools/en-salary/',{allow:true}).srcs(),[GTAG])
})

test('withdrawal blocks Clarity traffic and regrant resumes it',()=>{
 const a=boot('/tools/jeonse-calc/')
 a.controls['허용']()
 a.xhr('https://q.clarity.ms/collect'); a.xhr('https://www.google-analytics.com/g/collect')
 a.controls['방문 분석 설정 · 허용'](); a.controls['거부']()
 a.xhr('https://q.clarity.ms/collect'); a.xhr('https://l.clarity.ms/collect'); a.xhr('https://www.google-analytics.com/g/collect')
 a.beacon('https://q.clarity.ms/collect'); a.beacon('https://www.google-analytics.com/g/collect')
 assert.deepEqual(a.xhrLog,['https://q.clarity.ms/collect','https://www.google-analytics.com/g/collect','https://www.google-analytics.com/g/collect'])
 assert.deepEqual(a.beaconLog,['https://www.google-analytics.com/g/collect'])
 a.controls['방문 분석 설정 · 꺼짐'](); a.controls['허용']()
 a.xhr('https://q.clarity.ms/collect'); a.beacon('https://l.clarity.ms/collect')
 assert.equal(a.xhrLog.at(-1),'https://q.clarity.ms/collect')
 assert.equal(a.beaconLog.at(-1),'https://l.clarity.ms/collect')
})

test('declining before any allow never loads Clarity and clears cookies',()=>{
 const a=boot('/tools/jeonse-calc/')
 a.controls['거부']()
 assert.equal(a.scripts.length,0)
 assert.equal(a.window['ga-disable-G-2SZ4JS6KW4'],true)
 const writes=a.cookieWrites.join('\n')
 assert.ok(writes.includes('_clck=; Max-Age=0'))
 assert.ok(writes.includes('zenith_ga=; Max-Age=0'))
})

test('privacy subpages with the shared layout are measured after consent',()=>{
 for(const p of ['/privacy/apps/','/privacy/apps/en/','/privacy/photo-memories-widget/']){
  const a=boot(p,{allow:true})
  assert.ok(a.srcs().includes(GTAG),p)
  assert.ok(a.srcs().includes(CLARITY),p)
 }
})

test('calculator tabs count as calc_submit (throttled)',()=>{
 const a=boot('/tools/jeonse-calc/')
 a.controls['허용']()
 a.click('전세 vs 월세','tab')
 assert.deepEqual(a.q().filter(args=>args[0]==='event').map(args=>args[1]),['calc_submit'])
 a.click('HUG 보증보험','tab')
 assert.deepEqual(a.q().filter(args=>args[0]==='event').map(args=>args[1]),['calc_submit'])
 assert.deepEqual(a.cq().at(-1),['event','calc_submit'])
})

test('withdrawal between XHR open and send also blocks fetch with a Request URL',async()=>{
 const a=boot('/tools/jeonse-calc/',{allow:true})
 const x=new a.window.XMLHttpRequest()
 const url='https://q.clarity.ms/collect'
 x.open('POST',url)
 assert.equal(a.document.body['data-clarity-mask'],'true')
 a.controls['방문 분석 설정 · 허용'](); a.controls['거부']()
 x.send('data')
 assert.deepEqual(a.xhrLog,[])
 await assert.rejects(a.window.fetch({url}),/Analytics disabled/)
 await assert.rejects(a.window.fetch(url),/Analytics disabled/)
 assert.equal(await a.window.fetch('https://example.org/collect'),'https://example.org/collect')
 x.open('GET','/local'); x.send()
 assert.deepEqual(a.xhrLog,['/local'])
 a.controls['방문 분석 설정 · 꺼짐']();a.controls['허용']()
 assert.equal(await a.window.fetch(url),url)
})
test('GPC takes priority over saved consent for previously opened transports',()=>{
 const a=boot('/',{allow:true,gpc:true})
 a.xhr('https://q.clarity.ms/collect');a.beacon('https://q.clarity.ms/collect')
 assert.deepEqual(a.xhrLog,[]);assert.deepEqual(a.beaconLog,[])
 assert.deepEqual(a.srcs(),[])
})
