"""Local DOM checks. Intercept every request. No Toss SDK / Android runtime."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import shutil,re,json,os
root=Path(__file__).resolve().parents[1]
targets={'web':root/'tools/overtime-pay-calc'}
def run(browser,name,path,width):
    errors=[]
    page=browser.new_page(viewport={'width':width,'height':850})
    page.set_default_timeout(15000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda c:errors.append(c.text) if c.type=='error' else None)
    def serve(route):
        url=route.request.url
        if not url.startswith('https://local.test/'): return route.fulfill(status=200,content_type='text/javascript',body='')
        p=url.split('?')[0].split('local.test/')[-1]
        if p=='index.html':
            html=(path/p).read_text()
            html=html[html.lower().index('<!doctype'):]
            if name=='web':
                for blob in re.findall('<script type="application/ld\\+json">(.*?)</script>',html,re.S): json.loads(blob)
            if name=='toss':
                assert html.count('data-ait-retention')==3 and 'data-ait-retention="rates"' in html
                assert html.count('data-ait-ad-slot')==1 and 'https://' not in html
            return route.fulfill(content_type='text/html; charset=utf-8',body=html)
        if p.startswith('legacy/'): p='public/'+p
        if p in ['src/main.ts','assets/zenith_analytics.js']:
            return route.fulfill(content_type='text/javascript',body='')
        if p.endswith('.css') and not (path/p).exists(): return route.fulfill(content_type='text/css',body='')
        assert (path/p).is_file(),p
        return route.fulfill(path=path/p)
    page.route('**/*',serve)
    page.goto('https://local.test/index.html')
    page.add_style_tag(content='*{scroll-behavior:auto!important;transition:none!important;animation:none!important}')
    assert not errors, errors
    assert page.get_attribute('html','data-overtime-pay-ready')=='1'
    assert page.evaluate('new Set([...document.querySelectorAll("[id]")].map(e=>e.id)).size===document.querySelectorAll("[id]").length')
    def fits():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(name,width,page.evaluate('[...document.querySelectorAll("*")].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,6).map(e=>e.outerHTML.slice(0,80))'))
    def has(id,txt):
        val=page.locator('#'+id).evaluate('e=>e.value || e.textContent')
        assert txt in val,(name,id,txt,val)
    has('tw-hourly','13,876'); fits()
    has('tw-copy-text','판정 보류')
    page.fill('#eligible','2156879');page.check('#mwConfirmed')
    has('tw-minwage-detail','미달 가능');has('tw-copy-text','미달 가능')
    page.fill('#eligible','2156880');has('tw-minwage-verdict','확인 필요')
    page.check('#mwConfirmed');has('tw-minwage-detail','이상 추정')
    page.select_option('#year','2027');page.check('#mwConfirmed');has('tw-minwage-detail','미달 가능')
    page.click('#tab-pay');has('pay-total','610,526');has('pay-shortfall','확인 필요');has('pay-copy-text','판정 보류')
    page.fill('#weekStart','2026-12-28');page.fill('#weeks','44 8\n44:01 8\n?')
    has('weekResult','1분 초과');has('pay-copy-text','2027-01-04');has('pay-limit','자료 부족')
    page.click('details:has(#agreement) summary')
    page.fill('#paidOT','200000');page.check('#agreement');has('pay-shortfall','410,526')
    page.fill('#gOT','25');page.check('#agreement');has('pay-detail','보장 반영');fits()
    page.fill('#pay-holnight','9');has('pay-total','–');has('weekResult','초과')
    page.click('#pay-reset');has('weekResult','판정 보류');has('pay-shortfall','확인 필요')
    page.uncheck('#pay-five');has('weekResult','적용 제외')
    page.click('#tab-rates');page.select_option('#leaveStatus','payable');has('leave-detail','적용 제외')
    page.click('#tab-pay');page.check('#pay-five')
    page.click('#tab-normal');page.click('.preset-chip:has-text("주 20시간")')
    page.click('#tab-pay');page.fill('#weekStart','2026-12-28');page.fill('#weeks','33 0 13')
    has('weekResult','1시간 초과')
    page.click('#tab-rates');has('partGrant','60시간')
    page.select_option('#leaveStatus','payable')
    page.fill('#unusedHours','7.5');has('leave-detail','7.5시간');fits()
    page.select_option('#leaveStatus','exempt');has('leave-amount','–')
    page.click('#tab-normal');page.click('#tw-reset');page.fill('#tw-base','3000000')
    page.click('#tab-rates');page.select_option('#basis','average');page.fill('#average','140000')
    page.select_option('#leaveStatus','payable');has('leave-amount','700,000')
    page.locator('#checklist-cards input[type=checkbox], .chg-check input[type=checkbox]').first.check()
    page.reload()
    page.click('#tab-normal');has('tw-base','3000000');has('tw-copy-text','판정 보류')
    page.click('#tab-rates')
    assert page.locator('input[type=checkbox]:checked:visible').count()>=1
    assert not errors,errors
    # A user updating from v1 retains their old selections and unknown fields.
    page.evaluate("""() => {
      const write=(suffix,x)=>localStorage.setItem('zenith_overtime_pay_'+suffix+'_v1',JSON.stringify(x));
      write('normal',{'tw-base':'3210000','tw-weekly':'20',bonus:false,meal:false,old:'normal'});
      write('settle',{'pay-ot':'13','pay-paid':'24680',five:true,useBonus:false,old:'pay'});
      write('checklist',{checked:{contract:true,prior:true},old:'list'});
    }""")
    page.reload()
    page.click('#tab-normal');has('tw-base','3210000');has('tw-weekly','20')
    assert not page.is_checked('#tw-include-meal') and not page.is_checked('#tw-include-bonus')
    page.select_option('#kind','part');page.fill('#tw-base','3310000')
    page.click('#tab-pay');has('pay-ot','13');has('pay-paid','24680')
    has('weekResult','판정 보류')
    assert not page.is_checked('#pay-use-bonus')
    page.fill('#pay-ot','14')
    page.click('#tab-rates')
    assert page.is_checked('.chk-box[data-id=contract]')
    page.check('.chk-box[data-id=payslip]')
    saved=page.evaluate("""()=>['normal','settle','checklist'].map(k=>JSON.parse(localStorage.getItem('zenith_overtime_pay_'+k+'_v1')))""")
    assert [v['old'] for v in saved]==['normal','pay','list']
    assert saved[2]['checked']['prior']
    assert not errors,errors
    page.close()
    print('PASS',name,width)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium') or None,headless=True)
    for name,path in targets.items():
        for width in (320,390,1280): run(browser,name,path,width)
    browser.close()
