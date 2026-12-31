"""Local UI checks. Run against an offline HTML or a staged web tool root containing index.html and assets."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import sys,os
source=Path(sys.argv[1]).resolve()
key="zenith_nhis_settlement_checklist_v1"
def respond(route):
    path=route.request.url.split('?')[0].removeprefix('https://local.test/')
    if path=='index.html':
        h=(source/'index.html' if source.is_dir() else source).read_text(encoding='utf8')
        route.fulfill(content_type='text/html; charset=utf-8',body=h[h.index('<!DOCTYPE'):])
    elif path in ['assets/style.css','assets/app.js','assets/calc.js'] and source.is_dir():
        route.fulfill(path=str(source/path))
    else:route.abort()
def run(width,scheme):
    errors=[]
    page=browser.new_page(viewport=dict(width=width,height=850),color_scheme=scheme)
    page.set_default_timeout(3000)
    page.route('**/*',respond)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.add_init_script("""if(!localStorage.length){localStorage.setItem('zenith_nhis_settlement_checklist_v1','{"ck-april":true,"custom":true}');localStorage.setItem('other','keep');}
    window.captures=[];window.ZenithAIT={capture:r=>captures.push(r)};
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>window.copied=s}});""")
    page.goto('https://local.test/index.html')
    def el(k):return page.locator('#'+k)
    def txt(k):return el(k).inner_text()
    def overflow():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,scheme,'overflow')
        assert not errors,errors
    def copy(k):
        el(k+'-copy').click()
        assert page.evaluate('window.copied')==el(k+'-copy-text').input_value()!=''
    assert page.locator('[data-nhis-settlement-ready="1"]').count()==1,errors
    assert page.locator('[data-ait-retention]').count()==3
    assert txt('st-diff')=='+488,040원',txt('st-diff')
    el('st-pay').fill('36000000')
    assert txt('st-monthly-worker')=='122,840원'
    assert txt('st-total-worker')=='122,020원'
    el('st-prev-wage').fill('3500000')
    assert txt('st-april')=='순환급 121,120원',txt('st-april')
    copy('st')
    assert '순환급 121,120원' in page.evaluate('window.copied')
    overflow()
    el('st-paid-total').check()
    el('st-paid-health').fill('1304200')
    assert txt('st-april')=='순공제 112,840원'
    el('st-paid-health').fill('1284119')
    el('st-installments').select_option('12')
    assert el('st-schedule-rows').locator('tr').count()==12
    assert '2028년 3월' in txt('st-schedule-rows')
    assert txt('st-april')=='순공제 123,681원'
    el('st-year').select_option('2027')
    assert txt('st-april')=='산출 보류' and '2028년' in txt('st-warn')
    assert '미등록' in el('st-copy-text').input_value()
    el('st-work-months').fill('1.5')
    assert el('st-copy-text').input_value()==''
    el('st-reset').click()
    assert txt('st-diff')=='+488,040원'
    el('tab-raise').click()
    el('rt-direct').check()
    el('rt-paid-health').fill('1000000')
    el('rt-balance').fill('40000')
    assert '최초 고지 합산' in txt('rt-detail')
    el('rt-continue').check()
    assert '계속 분할' in txt('rt-detail')
    el('rs-prev-wage').fill('3500000')
    el('rs-raise-rate').fill('0')
    assert '순환급 121,120원' in txt('rs-rows')
    copy('rt')
    assert all(x in page.evaluate('window.copied') for x in ['퇴직정산','연봉 시뮬레이션','순환급 121,120원'])
    el('rs-year').select_option('2027')
    assert '산출 보류' in txt('rs-rows')
    el('rt-work-months').fill('0')
    assert '퇴직정산' not in el('rt-copy-text').input_value()
    el('rt-reset').click()
    assert not el('rt-direct').is_checked() and el('rt-balance').input_value()=='0'
    overflow()
    el('tab-extra').click()
    el('ex-year').select_option('2027')
    el('ex-month').select_option('10')
    assert '일반소득 2025년 / 연금 2026년' in txt('ex-period')
    el('ex-month').select_option('11')
    assert '일반소득 2026년' in txt('ex-period')
    el('ex-business').fill('20000000')
    assert '부과 대상 아님' in txt('ex-verdict')
    el('ex-business').fill('20000001')
    assert '대상 아님' not in txt('ex-verdict')
    el('ex-business').fill('-1')
    assert el('ex-copy-text').input_value()=='' and txt('ex-month-total')=='–'
    el('ex-reset').click()
    copy('ex')
    assert '12개월 환산' in page.evaluate('window.copied')
    assert el('ck-april').is_checked()
    el('ck-bonus').check()
    page.reload()
    assert el('ck-bonus').is_checked() and el('ck-april').is_checked()
    assert page.evaluate("localStorage.other==='keep' && JSON.parse(localStorage.getItem('"+key+"')).custom")
    assert page.locator('[data-ck]').count()==12
    for chip in page.locator('.preset-chip').all():
        chip.evaluate('x=>x.click()')
    assert page.evaluate('captures.every(c=>c.metrics.every(m=>Number.isFinite(m.value)))')
    overflow()
    print('PASS',width,scheme,'presets',page.locator('.preset-chip').count(),flush=True)
    page.close()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_BIN'),headless=True)
    print('Chromium',browser.version)
    for width in [320,360,390,768,1280]:
        for scheme in ['light','dark']:run(width,scheme)
    browser.close()
