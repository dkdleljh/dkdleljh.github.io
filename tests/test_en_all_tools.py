"""영문 계산기 7종 공통 구조·계산 점검.

1호(cost-per-use)·2호(loan-refinance)의 개별 테스트는 기존 파일에 있고, 이 파일은
카탈로그(_data/tools_en.yml)에 live로 올라간 모든 영문 도구를 같은 기준으로
검사한다. 새 도구를 추가하면 자동으로 포함된다.

Jekyll 없이 표준 라이브러리만 쓰며, Node가 있으면 각 도구의 계산 엔진까지
실행해 대표 숫자를 확인한다(없으면 그 항목만 건너뛴다).
"""
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

from test_tools import PageParser

REPO = Path(__file__).resolve().parents[1]
EN = REPO / 'en'
CATALOG = REPO / '_data' / 'tools_en.yml'
PUBLISHER = 'adsbygoogle.js?client=ca-pub-9544791777233942'
NODE = shutil.which('node')


def live_tools():
    """[(id, url, group)] for every catalog entry marked live."""
    raw = CATALOG.read_text(encoding='utf-8')
    out = []
    for entry in re.findall(r'^- order:.*?(?=^- order:|\Z)', raw, re.M | re.S):
        status = re.search(r'^  status:\s*(\S+)', entry, re.M)
        url = re.search(r'^  url:\s*"([^"]*)"', entry, re.M)
        tid = re.search(r'^  id:\s*(\S+)', entry, re.M)
        group = re.search(r'^  group:\s*(\S+)', entry, re.M)
        if not (status and url and tid):
            continue
        if status.group(1) in ('live', 'live"'):
            out.append((tid.group(1), url.group(1), group.group(1) if group else ''))
    return out


def parse(path):
    page = PageParser()
    page.feed(path.read_text(encoding='utf-8'))
    page.close()
    return page


class EnglishToolsCommonTests(unittest.TestCase):
    def test_seven_live_tools(self):
        tools = live_tools()
        self.assertEqual(len(tools), 7, tools)
        groups = sorted({t[2] for t in tools})
        self.assertEqual(groups, ['global', 'korea'])

    def test_each_tool_has_front_matter_and_language(self):
        for tid, url, _group in live_tools():
            with self.subTest(tool=tid):
                raw = (EN / 'tools' / tid / 'index.html').read_text(encoding='utf-8')
                self.assertTrue(raw.startswith('---\n'))
                front = raw.split('---\n', 2)[1]
                self.assertIn('layout: null', front)
                self.assertIn('permalink: ' + url, front)
                self.assertIn('<html lang="en">', raw)
                if _group == 'korea':
                    self.assertIn('hreflang="ko"', raw, '한국어 대응 페이지 링크 없음')

    def test_search_metadata_and_canonical(self):
        for tid, url, _group in live_tools():
            with self.subTest(tool=tid):
                page = parse(EN / 'tools' / tid / 'index.html')
                canonical = 'https://dkdleljh.github.io' + url
                self.assertTrue(page.title.strip())
                self.assertGreater(len(page.description), 60)
                self.assertEqual(page.canonical, canonical)
                self.assertEqual(page.og.get('og:url'), canonical)
                self.assertEqual(page.og.get('og:locale'), 'en_US')
                for key in ('og:type', 'og:title', 'og:description', 'og:image'):
                    self.assertTrue(page.og.get(key), key)

    def test_structured_data_and_faq(self):
        for tid, _url, _group in live_tools():
            with self.subTest(tool=tid):
                page = parse(EN / 'tools' / tid / 'index.html')
                types = []
                faq = 0
                for block in page.jsonld:
                    data = json.loads(block)
                    types.append(data.get('@type'))
                    if data.get('@type') == 'FAQPage':
                        faq = len(data.get('mainEntity', []))
                        for item in data['mainEntity']:
                            self.assertTrue(item['name'].strip())
                            self.assertTrue(item['acceptedAnswer']['text'].strip())
                self.assertIn('WebApplication', types)
                self.assertIn('BreadcrumbList', types)
                self.assertGreaterEqual(faq, 6, 'FAQPage 항목이 6개 미만')

    def test_ids_and_local_assets(self):
        for tid, _url, _group in live_tools():
            with self.subTest(tool=tid):
                folder = EN / 'tools' / tid
                page = parse(folder / 'index.html')
                self.assertEqual(len(page.ids), len(set(page.ids)), 'id 중복')
                for target in page.labels_for + page.hash_links:
                    self.assertIn(target, page.ids)
                for link in page.assets + page.hrefs:
                    if link.startswith(('http://', 'https://', 'data:', 'mailto:', '#')):
                        continue
                    self.assertTrue((folder / link.split('?', 1)[0]).exists(), link)

    def test_scripts_and_no_inline_handlers(self):
        for tid, _url, _group in live_tools():
            with self.subTest(tool=tid):
                folder = EN / 'tools' / tid
                page = parse(folder / 'index.html')
                names = [s.split('?', 1)[0] for s in page.scripts]
                self.assertLess(names.index('assets/calc.js'), names.index('assets/app.js'))
                raw = (folder / 'index.html').read_text(encoding='utf-8')
                self.assertIsNone(re.search(r'\son(click|change|input|load)=', raw))

    def test_ui_script_only_uses_existing_ids(self):
        for tid, _url, _group in live_tools():
            with self.subTest(tool=tid):
                folder = EN / 'tools' / tid
                page = parse(folder / 'index.html')
                code = (folder / 'assets' / 'app.js').read_text(encoding='utf-8')
                for ref in sorted(set(re.findall(r"\$\('([A-Za-z0-9\-]+)'\)", code))):
                    self.assertIn(ref, page.ids, tid + ': app.js가 없는 id를 참조: ' + ref)

    def test_engines_are_testable_and_offline(self):
        for tid, _url, _group in live_tools():
            with self.subTest(tool=tid):
                code = (EN / 'tools' / tid / 'assets' / 'calc.js').read_text(encoding='utf-8')
                self.assertIn('module.exports', code)
                app = (EN / 'tools' / tid / 'assets' / 'app.js').read_text(encoding='utf-8')
                self.assertIn('localStorage', app)
                self.assertNotRegex(app, r'fetch\(|XMLHttpRequest|sendBeacon|navigator\.send')

    def test_adsense_on_every_tool(self):
        for tid, _url, _group in live_tools():
            with self.subTest(tool=tid):
                page = parse(EN / 'tools' / tid / 'index.html')
                self.assertTrue(any(PUBLISHER in src for src in page.scripts), 'AdSense 로더 없음')

    def test_tools_cross_link(self):
        urls = {t[1] for t in live_tools()}
        for tid, url, _group in live_tools():
            with self.subTest(tool=tid):
                page = parse(EN / 'tools' / tid / 'index.html')
                self.assertIn('https://dkdleljh.github.io/en/', page.hrefs)
                self.assertIn(url, urls)


@unittest.skipUnless(NODE, 'node is not installed; engine numbers checked separately')
class EnglishEngineNumbersTests(unittest.TestCase):
    def run_engine(self, tool, script):
        out = subprocess.run(
            [NODE, '-e', "const X=require('./en/tools/%s/assets/calc.js');%s" % (tool, script)],
            cwd=str(REPO), capture_output=True, text=True, check=True)
        return json.loads(out.stdout)

    def test_salary_net_and_flat_rate_2026(self):
        r = self.run_engine('en-salary', """
            const t=X.takeHome({year:2026,annualSalary:50000000,mealAllowance:200000,dependents:1,children:0});
            const f=X.compareFlatRate({year:2026,annualSalary:50000000,mealAllowance:200000,dependents:1,children:0});
            console.log(JSON.stringify({net:Math.round(t.monthlyNet),tax:t.tax.totalTax,
              pension:t.premiums.pension,flat:Math.round(f.flat.monthlyNet),better:f.better}));""")
        self.assertEqual(r['net'], 3553752)
        self.assertEqual(r['tax'], 2729911)
        self.assertEqual(r['pension'], 188385)
        self.assertEqual(r['better'], 'progressive')

    def test_severance_pay_and_tax(self):
        r = self.run_engine('en-severance', """
            const s=X.severancePay({startDate:'2021-03-02',endDate:'2026-12-14',weeklyHours:40,
              monthlyOrdinaryWage:3500000,wage3m:10500000,annualBonus:0,annualLeavePay:0});
            console.log(JSON.stringify({days:s.service.days,pay:s.pay,tax:s.tax.totalTax,
              label:s.service.label}));""")
        self.assertEqual(r['days'], 2114)
        self.assertEqual(r['pay'], 23277920)
        self.assertEqual(r['tax'], 324130)
        self.assertEqual(r['label'], '5 years 9 months 12 days')

    def test_jeonse_guarantee_and_comparison(self):
        r = self.run_engine('en-jeonse', """
            const h=X.hugGuarantee({region:'capital',isApartment:true,price:400000000,seniorDebt:0,
              deposit:250000000,monthlyRent:0,months:24,discountRate:0});
            const c=X.jeonseVsWolse({jeonseDeposit:250000000,loan:180000000,loanRate:3.5,altRate:3.5,
              loanFeeRate:0.031,returnFeeRate:0.13,wolseDeposit:30000000,monthlyRent:1100000,
              taxCreditRate:15,years:2});
            console.log(JSON.stringify({rate:h.rate,fee:h.fee,eligible:h.eligible,
              diff:Math.round(c.diffAnnual),cheaper:c.cheaper}));""")
        self.assertEqual(r['fee'], 535000)
        self.assertTrue(r['eligible'])
        self.assertEqual(r['diff'], -3619200)
        self.assertEqual(r['cheaper'], 'jeonse')

    def test_freelance_withholding_and_refund(self):
        r = self.run_engine('en-freelance', """
            const w=X.withholding(3000000);
            const p=X.freelancePlan({income:48000000,simpleRate:64.4,overRate:50.2,standardRate:20.9,
              mainExpense:0,multiple:0,dependents:1,children:0,cashExpense:6000000});
            console.log(JSON.stringify({net:w.net,income:Math.round(p.businessIncome),
              tax:p.tax.totalTax,extra:Math.round(p.extra)}));""")
        self.assertEqual(r['net'], 2901000)
        self.assertEqual(r['income'], 18224000)
        self.assertEqual(r['tax'], 1010924)
        self.assertEqual(r['extra'], -573076)

    def test_compound_fire(self):
        r = self.run_engine('compound-fire', """
            const c=X.compute({age:32,retireAge:60,current:60000,monthly:2000,returnRate:7,
              inflation:3,spending:40000,swr:4});
            console.log(JSON.stringify({fire:Math.round(c.fireToday),
              balance:Math.round(c.balanceAtRetirement),real:Math.round(c.realAtRetirement),
              age:Math.round(c.fiAge*10)/10,safe:Math.round(c.safeMonthly)}));""")
        self.assertEqual(r['fire'], 1000000)
        self.assertEqual(r['balance'], 2397053)
        self.assertEqual(r['real'], 1047696)
        self.assertEqual(r['age'], 59.1)
        self.assertEqual(r['safe'], 7990)


if __name__ == '__main__':
    unittest.main()
