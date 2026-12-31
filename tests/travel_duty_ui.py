"""Offline Playwright regression. No live HTTP requests or actual bridges."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
targets={'web':(root/'tools/travel-duty-calc','assets')}
def scenario(browser,name,folder,prefix,width):
    ctx=browser.new_context(viewport={'width':width,'height':820},color_scheme='dark' if width in (320,412) else 'light',locale='ko-KR',timezone_id='Asia/Seoul',service_workers='block')
    pg=ctx.new_page()
    pg.set_default_timeout(20000)
    errors=[]
    pg.on('pageerror',lambda e:errors.append(str(e)))
    html=(folder/'index.html').read_text()
    html=html[html.lower().index('<!doctype'):]
    asset=folder/('public/legacy' if prefix=='legacy' else 'assets')
    def route(r):
        from urllib.parse import urlsplit
        url=urlsplit(r.request.url)
        if url.hostname!='travel.test': return r.abort()
        if url.path=='/':return r.fulfill(body=html,content_type='text/html; charset=utf-8')
        if url.path=='/src/main.ts':return r.fulfill(body='window.mockMain=true',content_type='text/javascript')
        if url.path in ['/'+prefix+'/'+a for a in ['calc.js','app.js','style.css','ait.css','next-step.css']]:
            return r.fulfill(path=asset/url.path.split('/')[-1])
        r.abort()
    ctx.route('**/*',route)
    pg.add_init_script("""
    window.events=[];window.tracked=[];
    window.ZenithAIT={capture:o=>events.push(o)};
    window.ZenithTrack={calcComplete:o=>tracked.push(o)};
    if(!localStorage.seeded){
      localStorage.zenith_travel_duty_country_v1='"it"';
      localStorage.zenith_travel_duty_checklist_v1='{"passport":true,"future":true}';
      localStorage.zenith_travel_duty_cart_v1='[{"name":"<img onerror=alert()>","usd":900,"futureField":42}]';
      localStorage.seeded='1';
    }
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{window.copied=t}}});
    window.calls=[];
    window.fetch=(url,opts)=>new Promise((resolve,reject)=>{
      calls.push({url,opts});
      window.answer=(mode)=>{
        if(mode==='offline')return reject(Error('offline'));
        const data={result:'success',base_code:'USD',rates:{USD:1,JPY:160,KRW:1440,VND:25000},
          time_last_update_unix:Math.floor(Date.now()/1000)};
        if(mode==='old')data.time_last_update_unix-=36*3600;
        if(mode==='future')data.time_last_update_unix+=3600;
        if(mode==='zero')data.rates.KRW=0;
        if(mode==='bad')data.base_code='EUR';
        if(mode==='missing')delete data.rates.JPY;
        resolve({ok:mode!=='http',json:async()=>data});
      };
      opts.signal.addEventListener('abort',()=>reject(Error('abort')));
    });""")
    pg.goto('https://travel.test/',wait_until='domcontentloaded')
    l=lambda i:pg.locator('#'+i)
    v=lambda i:l(i).input_value()
    t=lambda i:l(i).inner_text()
    put=lambda i,x:l(i).fill(str(x))
    click=lambda i:l(i).click()
    def layout():
        assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(name,width,pg.evaluate('document.documentElement.scrollWidth'))
    def answer(mode):
        click('fx-refresh')
        pg.evaluate('mode=>answer(mode)',mode)
        pg.wait_for_function("!document.querySelector('#fx-refresh').disabled")
    assert pg.evaluate("document.documentElement.dataset.travelDutyReady==='1'"),errors
    assert not v('td-usd') and l('td-copy').is_disabled()
    assert pg.evaluate('calls.length===0 && !events.length')
    layout()
    put('td-usd',1400)
    assert t('td-declared')=='7,350원',t('td-detail')
    assert '1400원' in v('td-copy-text')
    l('td-item-price-1').fill('800')
    assert t('td-declared')=='58,800원'
    pg.locator('[data-field=domestic]').nth(1).check()
    assert t('td-declared')=='70,560원'
    put('td-item-qty-0','1.5')
    assert not v('td-copy-text')
    put('td-item-qty-0',1)
    put('td-usd',0)
    assert not v('td-copy-text') and not t('td-rows') and l('td-copy').is_disabled()
    put('td-usd','1400.25')
    pg.locator('#panel-duty .preset-chip').nth(2).click()
    assert v('td-usd')=='1400.25'
    pg.locator('#panel-duty details summary').first.click()
    put('td-tob-duty',10)
    assert '관세 10%' in t('td-rows')
    put('td-tob-count',200)
    assert '$70.00' in t('td-rows') and 'NaN' not in t('td-rows')
    l('td-tob-kind').select_option('liquid')
    assert v('td-tob-duty')==''
    put('td-tob-count',20)
    put('td-nicotine',1)
    assert not v('td-copy-text')
    put('td-nicotine',0.9); l('td-origin').select_option('leaf')
    assert v('td-copy-text')
    l('td-alc-kind').select_option('')
    assert v('td-alc-bottles')=='0'
    click('td-reset');assert not v('td-usd') and v('td-item-price-1')=='450'
    put('td-usd',1400)
    click('tab-check');layout()
    assert v('ck-country')=='it' and l('ck-passport').is_checked()
    assert t('ck-cart-total-krw')=='1,260,000원'
    assert not pg.locator('#ck-cart-rows img').count()
    l('ck-visa').check()
    put('ck-item-name','test');put('ck-item-usd','0.25');click('ck-add')
    pg.reload()
    assert t('ck-cart-total-krw')=='환율 입력 필요' and '$900.25' in t('ck-cart-total-usd')
    assert l('ck-visa').is_checked() and pg.evaluate("JSON.parse(localStorage.zenith_travel_duty_checklist_v1).future")
    click('tab-fx')
    layout()
    assert not v('fx-rate') and not v('fx-copy-text')
    l('fx-currency').select_option('USD')
    put('fx-amount',100);put('fx-rate',1400);put('fx-travel',2);put('fx-dcc',0)
    assert 'DCC' in t('fx-best-name') and t('fx-best')=='140,000원'
    assert '절약' not in v('fx-copy-text') and '직접 입력' in v('fx-copy-text')
    assert pg.evaluate('events.at(-1).headline')==t('fx-detail')
    put('fx-dcc-total',139500)
    assert l('fx-dcc').is_disabled() and t('fx-best')=='139,500원'
    click('fx-copy')
    assert pg.evaluate('copied')==v('fx-copy-text') and '가산율을 다시' in v('fx-copy-text')
    put('fx-dcc-total',0)
    assert not v('fx-copy-text') and l('fx-copy').is_disabled()
    put('fx-dcc-total',141000)
    assert '1,000원' not in t('fx-dcc-extra') and '최저' in t('fx-dcc-extra')
    put('fx-amount',101)
    assert v('fx-dcc-total')=='' and not l('fx-dcc').is_disabled()
    put('fx-amount',100)
    put('fx-dcc-total',140001)
    pg.locator('#panel-fx .preset-chip').first.click()
    assert v('fx-dcc-total')=='' and '4,200원' in t('fx-dcc-extra')
    put('fx-dcc',0)
    put('fx-travel',0)
    assert '공동 최저' in t('fx-detail') and pg.locator('#fx-rows .is-next').count()==2
    put('fx-rate',0)
    assert not t('fx-rows') and not v('fx-copy-text') and l('fx-copy').is_disabled()
    n=pg.evaluate('events.length')
    put('fx-rate','-1')
    assert n==pg.evaluate('events.length')
    put('fx-rate','1400.12')
    n=pg.evaluate('events.length')
    l('fx-currency').select_option('JPY')
    assert n==pg.evaluate('events.length') and not v('fx-rate')
    for mode in ['offline','old','future','zero','bad','missing','http']:
        answer(mode)
        assert not v('fx-rate') and '실패' in t('fx-status'),mode
    pg.evaluate("()=>{window.savedTimer=window.setTimeout;window.setTimeout=(f,ms,...rest)=>savedTimer(f,ms===6000?5:ms,...rest)}")
    click('fx-refresh')
    pg.wait_for_function("!document.querySelector('#fx-refresh').disabled")
    assert pg.evaluate('calls.at(-1).opts.signal.aborted')
    pg.evaluate("()=>{window.setTimeout=savedTimer}")
    answer('ok')
    assert v('fx-rate')=='900' and 'KST' in v('fx-copy-text') and t('fx-base')=='900,000원'
    assert pg.evaluate("""calls.every(c=>c.url==='https://open.er-api.com/v6/latest/USD'&&!c.opts.body&&c.opts.credentials==='omit'&&c.opts.referrerPolicy==='no-referrer')""")
    click('fx-refresh');put('fx-rate','888.75');pg.evaluate("answer('ok')")
    assert v('fx-rate')=='888.75' and '직접 입력' in v('fx-copy-text')
    answer('offline');assert v('fx-rate')=='888.75'
    click('fx-refresh');l('fx-currency').select_option('VND');pg.evaluate("answer('ok')")
    assert not v('fx-rate')
    answer('ok');assert v('fx-rate')=='5.76' and t('fx-rate-unit')=='100VND'
    pg.evaluate("()=>{let now=Date.now();Date.now=()=>now+36*3600*1000;window.dispatchEvent(new Event('pageshow'))}")
    assert not v('fx-rate') and not v('fx-copy-text') and '만료' in t('fx-status')
    put('fx-rate','5.1');click('fx-reset')
    assert v('fx-currency')=='JPY' and not v('fx-rate')
    click('tab-check')
    assert pg.evaluate('JSON.parse(localStorage.zenith_travel_duty_cart_v1).length')==2
    assert pg.evaluate('JSON.parse(localStorage.zenith_travel_duty_cart_v1)[0].futureField===42')
    assert not errors,errors
    ctx.close()
    print('PASS',name,width)
with sync_playwright() as p:
    with p.chromium.launch(executable_path=os.getenv('CHROMIUM'),headless=True,args=['--disable-gpu','--disable-dev-shm-usage','--disable-software-rasterizer']) as browser:
        for name,(folder,prefix) in targets.items():
            for width in (320,360,412,1280): scenario(browser,name,folder,prefix,width)
