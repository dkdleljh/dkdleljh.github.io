const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm')
const source = require('node:fs').readFileSync(require('node:path').join(__dirname,'../assets/zenith_analytics.js'),'utf8')
function boot(pathname, {allow, gpc, blocked, noindex}={}) {
 const scripts=[], controls={}, listeners={}, storage={}
 const make=()=>({style:{},scrollIntoView(){},append(){},prepend(){},setAttribute(){},replaceChildren(){},addEventListener(k,f){controls[this.textContent]=f}})
 const document={body:make(),head:{append(x){scripts.push(x)}},cookie:'zenith_ga=one; _clck=two; other=three',createElement:make,querySelector:()=>noindex,addEventListener(k,f){listeners[k]=f},removeEventListener(k){delete listeners[k]}}
 const window={addEventListener(k,f){listeners[k]=f}}
 const location={hostname:'dkdleljh.github.io',origin:'https://dkdleljh.github.io',pathname,search:'?salary=SECRET',hash:'#SECRET'}
 const localStorage={setItem(k,v){if(blocked)throw Error();storage[k]=v},getItem(k){if(blocked)throw Error();return storage[k]}}
 if(allow !== undefined)storage.zenith_measurement_v1=JSON.stringify({allow,until:Date.now()+60000})
 vm.runInNewContext(source,{document,location,window,localStorage,navigator:{globalPrivacyControl:gpc}})
 const srcs=()=>scripts.map(s=>s.src).filter(Boolean)
 return {scripts,srcs,controls,listeners,window,document,storage}
}
test('requires opt-in, never receives field contents, sends one interaction',()=>{
 const a=boot('/tools/salary-calc/')
 assert.equal(a.scripts.length,0)
 a.controls['허용']()
 a.controls['허용']()
 assert.equal(a.scripts.length,2)
 assert.equal(a.srcs().filter(s=>s.includes('googletagmanager.com/gtag/js?id=G-2SZ4JS6KW4')).length,1)
 assert.equal(a.srcs().filter(s=>s==='https://www.clarity.ms/tag/zusqxq99j2').length,1)
 const q=JSON.stringify(a.window.zenithAnalytics)
 assert.equal(q.includes('SECRET'),false)
 const configs=a.window.zenithAnalytics.filter(args=>args[0]==='config')
 assert.equal(configs.length,1)
 assert.equal(configs[0][2].send_page_view,true)
 assert.equal(configs[0][2].page_location,'https://dkdleljh.github.io/tools/salary-calc/')
 assert.equal(configs[0][2].page_title,'/tools/salary-calc/')
 assert.equal(configs[0][2].page_referrer,'')
 assert.equal(a.window.zenithAnalytics.some(args=>args[0]==='event'&&args[1]==='page_view'),false)
 assert.equal(q.match(/calculator_interaction/g).length,1)
 assert.ok(!a.listeners.change)
 a.controls['거부']()
 assert.ok(a.window['ga-disable-G-2SZ4JS6KW4'])
 assert.ok(a.document.cookie.includes('Max-Age=0'))
 assert.ok(a.document.cookie.includes('_clck')===false||a.document.cookie.includes('_clck=;'))
})
test('counts calculator submits only, without reading values',()=>{
 const a=boot('/tools/jeonse-calc/')
 assert.equal(a.listeners.click,undefined)
 a.controls['허용']()
 const click=(label,trusted=true)=>a.listeners.click({isTrusted:trusted,target:{closest:()=>({textContent:label,value:''})}})
 click('광고 더 보기')
 click('계산하기')
 click('계산하기')
 assert.equal(a.window.zenithAnalytics.filter(args=>args[1]==='calc_submit').length,1)
 assert.equal(JSON.stringify(a.window.zenithAnalytics).includes('SECRET'),false)
 const b=boot('/')
 b.controls['허용']()
 assert.equal(b.listeners.click,undefined)
})
test('stored preferences, privacy signal, storage failure, and protected routes',()=>{
 for(const options of [{allow:false},{allow:true,gpc:true},{blocked:true},{allow:true,noindex:true}])
   assert.equal(boot('/',options).scripts.length,0)
 assert.equal(boot('/private/',{allow:true}).scripts.length,0)
 assert.equal(boot('/en/index.html',{allow:true}).scripts.length,2)
})
