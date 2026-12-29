from pathlib import Path
import os,shutil,json,sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
pages=sys.argv[1:] or ['_site/tools/changes-2027-calc']
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'),args=['--no-sandbox'])
 for f in pages:
  for width in (320,390,1024):
   pg=b.new_page(viewport={'width':width,'height':860})
   errors=[]
   pg.on('pageerror',lambda exc:errors.append(str(exc)))
   path=(root/f).resolve()
   prefix='https://appassets.androidplatform.net/' if 'android/' in f else 'https://local.test/'
   def intercept(r):
    resource=(path/urlsplit(r.request.url).path.lstrip('/')).resolve()
    if not r.request.url.startswith(prefix) or not resource.is_relative_to(path) or not resource.is_file():r.abort()
    else:r.fulfill(path=resource)
   pg.route('**/*',intercept)
   pg.add_init_script("window.events=[];window.ZenithAIT={capture:e=>events.push(e)}")
   pg.set_default_timeout(5000)
   pg.goto(prefix+'index.html')
   assert not errors,errors
   def t(k):return pg.locator('#'+k).inner_text()
   def layout():
    assert pg.evaluate('document.documentElement.scrollWidth<=innerWidth'),(f,width,pg.evaluate('document.documentElement.scrollWidth'))
   assert t('sal-net26')=='2,665,440원' and t('sal-net27')=='2,657,670원',(f,t('sal-net26'),errors)
   layout()
   pg.check('#sal-proposed')
   assert t('sal-net27')=='2,654,870원'
   pg.select_option('#sal-month','7')
   pg.select_option('#sal-rate','0.8')
   assert '이월' in t('sal-note') and '의결안' in pg.input_value('#sal-copy-text')
   assert t('sal-annual-diff')=='-105,912원'
   pg.select_option('#sal-children','1')
   assert pg.input_value('#sal-copy-text')=='' and t('sal-net27')=='–'
   pg.select_option('#sal-dependents','2')
   pg.click('#panel-salary details summary')
   pg.select_option('#sal-annual27','1')
   assert '월/연 자녀 1/1' in pg.input_value('#sal-copy-text')
   pg.click('#tab-checklist')
   assert pg.locator('.chg-card').count()==23
   pg.locator('.chk-box').first.check()
   pg.locator('.chk-memo').first.fill('<b>검증</b>')
   pg.locator('[data-tag=worker]').click()
   assert 0<pg.locator('.chg-card').count()<23
   layout()
   pg.reload()
   pg.click('#tab-checklist')
   assert pg.locator('.chk-memo').first.input_value()=='<b>검증</b>' and pg.locator('.chk-box').first.is_checked()
   if 'appsintoss' in f:assert pg.locator('a[href^=http]').count()==0
   pg.click('#tab-timeline')
   assert pg.locator('.tl-list li').count()==23
   layout()
   pg.click('#tab-salary')
   assert pg.input_value('#sal-month')=='7' and pg.input_value('#sal-annual27')=='1'
   pg.click('#sal-reset')
   assert t('sal-net26')=='2,665,440원' and pg.input_value('#sal-month')=='1'
   pg.fill('#sal-gross','8000000')
   assert '302,570원' in t('sal-rows')
   pg.select_option('#sal-month','7')
   assert '313,020원' in t('sal-rows')
   if 'appsintoss' in f:
    assert pg.locator('[data-ait-retention]').count()==3
    assert pg.locator('[data-ait-ad-slot]').count()==1
    pg.wait_for_function("document.querySelector('[data-ait-retention=salary]').textContent.length>0")
   else:assert pg.evaluate("events.some(e=>e.slot==='salary')")
   assert not errors,errors
   # Simulate a user upgrading in place with v1 inputs and an existing memo.
   old={'gross':'4100000','meal':True,'children':'2','dependents':'3','proposed':False,'hourly':'12300','unknown':'keep'}
   oldcheck={'checked':{'pension':True},'memo':{'pension':'<i>보존</i>'}}
   sal='zenith_changes_2027_salary_v1'
   chk='zenith_changes_2027_checklist_v1'
   data={sal:old,chk:oldcheck}
   pg.evaluate('(items)=>Object.entries(items).forEach(([k,v])=>localStorage.setItem(k,JSON.stringify(v)))',data)
   pg.reload()
   def read(k): return pg.evaluate('k=>JSON.parse(localStorage.getItem(k))',k)
   assert read(sal)==old and read(chk)==oldcheck
   assert pg.input_value('#sal-gross')=='4100000' and pg.input_value('#sal-hourly')=='12300'
   assert '2명' in t('sal-age-notice') and pg.input_value('#sal-children')=='0'
   pg.select_option('#sal-month','6')
   assert read(sal)['legacyChildren']=='2' and read(sal)['unknown']=='keep' and read(chk)==oldcheck
   pg.click('#tab-checklist')
   assert pg.locator('.chk-box[data-id=pension]').is_checked()
   assert pg.locator('.chk-memo[data-id=pension]').input_value()=='<i>보존</i>'
   pg.click('#tab-salary')
   pg.click('#sal-reset')
   assert read(chk)==oldcheck and 'legacyChildren' not in read(sal)
   assert not errors,errors
   layout()
   print('PASS',f,width)
   pg.close()
 b.close()
