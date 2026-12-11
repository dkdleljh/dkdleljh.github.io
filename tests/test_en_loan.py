"""영문 2호 대출 갈아타기 계산기(/en/tools/loan-refinance/) 구조·계산 회귀 점검.

영문 1호(`test_en_tools.py`)와 같은 기준을 적용하고, 계산 엔진의 숫자를
Node로 실행해 확인한다(없으면 숫자 항목만 건너뛴다).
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
TOOL = EN / 'tools' / 'loan-refinance'
URL = 'https://dkdleljh.github.io/en/tools/loan-refinance/'
PUBLISHER = 'adsbygoogle.js?client=ca-pub-9544791777233942'
NODE = shutil.which('node')


def parse(path):
    raw = path.read_text(encoding='utf-8')
    page = PageParser()
    page.feed(raw)
    page.close()
    return raw, page


class EnglishLoanPageTests(unittest.TestCase):
    def test_front_matter_and_permalink(self):
        raw = (TOOL / 'index.html').read_text(encoding='utf-8')
        self.assertTrue(raw.startswith('---\n'))
        front = raw.split('---\n', 2)[1]
        self.assertIn('permalink: /en/tools/loan-refinance/', front)
        self.assertIn('layout: null', front)

    def test_page_is_english(self):
        raw, _ = parse(TOOL / 'index.html')
        self.assertIn('<html lang="en">', raw)
        self.assertIn('hreflang="ko"', raw)
        self.assertIn('https://dkdleljh.github.io/tools/loan-refinance-calc/', raw)

    def test_search_metadata(self):
        _, page = parse(TOOL / 'index.html')
        self.assertTrue(page.title.strip())
        self.assertIn('Refinance', page.title)
        self.assertGreater(len(page.description), 60)
        self.assertEqual(page.canonical, URL)
        for key in ('og:type', 'og:title', 'og:description', 'og:url', 'og:locale'):
            self.assertTrue(page.og.get(key), key + ' 없음')
        self.assertEqual(page.og['og:url'], URL)
        self.assertEqual(page.og['og:locale'], 'en_US')
        self.assertEqual(page.og['og:image'], 'https://dkdleljh.github.io/assets/img/og-card.png')
        raw, _ = parse(TOOL / 'index.html')
        self.assertIn('name="twitter:card"', raw)
        self.assertIn('name="twitter:image"', raw)

    def test_structured_data_parses(self):
        _, page = parse(TOOL / 'index.html')
        types = []
        faq = 0
        for block in page.jsonld:
            data = json.loads(block)
            types.append(data.get('@type'))
            if data.get('@type') == 'WebApplication':
                self.assertEqual(data['url'], URL)
                self.assertEqual(data['applicationCategory'], 'FinanceApplication')
            if data.get('@type') == 'BreadcrumbList':
                last = data['itemListElement'][-1]
                self.assertEqual(last['item'], URL)
            if data.get('@type') == 'FAQPage':
                faq = len(data.get('mainEntity', []))
                for item in data['mainEntity']:
                    self.assertEqual(item['@type'], 'Question')
                    self.assertTrue(item['name'].strip())
                    self.assertTrue(item['acceptedAnswer']['text'].strip())
        self.assertIn('WebApplication', types)
        self.assertIn('BreadcrumbList', types)
        self.assertIn('FAQPage', types)
        self.assertGreaterEqual(faq, 8, 'FAQPage 항목이 8개 미만')

    def test_visible_faq_matches_structured_data(self):
        _, page = parse(TOOL / 'index.html')
        structured = 0
        for block in page.jsonld:
            data = json.loads(block)
            if data.get('@type') == 'FAQPage':
                structured = len(data['mainEntity'])
        raw = (TOOL / 'index.html').read_text(encoding='utf-8')
        self.assertEqual(raw.count('<details class="faq"'), structured)

    def test_ids_unique_and_targets_exist(self):
        _, page = parse(TOOL / 'index.html')
        self.assertEqual(len(page.ids), len(set(page.ids)), 'id 중복')
        for target in page.labels_for + page.hash_links:
            self.assertIn(target, page.ids, '없는 id를 가리킴: ' + target)

    def test_local_assets_exist(self):
        page_dir = TOOL
        _, page = parse(page_dir / 'index.html')
        for link in page.assets + page.hrefs:
            if link.startswith(('http://', 'https://', 'data:', 'mailto:', '#')):
                continue
            self.assertTrue((page_dir / link.split('?', 1)[0]).exists(), link)

    def test_scripts_load_calculator_before_ui(self):
        _, page = parse(TOOL / 'index.html')
        names = [s.split('?', 1)[0] for s in page.scripts]
        self.assertLess(names.index('assets/calc.js'), names.index('assets/app.js'))

    def test_ui_script_only_uses_existing_ids(self):
        _, page = parse(TOOL / 'index.html')
        code = (TOOL / 'assets' / 'app.js').read_text(encoding='utf-8')
        for ref in sorted(set(re.findall(r"\$\('([A-Za-z0-9\-]+)'\)", code))):
            self.assertIn(ref, page.ids, 'app.js가 없는 id를 참조: ' + ref)

    def test_calculator_module_is_testable(self):
        code = (TOOL / 'assets' / 'calc.js').read_text(encoding='utf-8')
        self.assertIn('module.exports', code)
        self.assertIn('global.LoanRefinance', code)

    def test_adsense_monetization_present(self):
        _, page = parse(TOOL / 'index.html')
        self.assertTrue(any(PUBLISHER in src for src in page.scripts), 'AdSense 로더 없음')
        _, hub = parse(EN / 'index.html')
        self.assertTrue(any(PUBLISHER in src for src in hub.scripts), '허브에 AdSense 로더 없음')

    def test_no_inline_event_handlers(self):
        raw = (TOOL / 'index.html').read_text(encoding='utf-8')
        self.assertIsNone(re.search(r'\son(click|change|input|load)=', raw))

    def test_inputs_are_saved_locally_only(self):
        code = (TOOL / 'assets' / 'app.js').read_text(encoding='utf-8')
        self.assertIn('localStorage', code)
        self.assertIn('zenith:loan-refinance:v1', code)
        self.assertNotRegex(code, r'fetch\(|XMLHttpRequest|sendBeacon|navigator\.send')

    def test_required_inputs_are_on_the_page(self):
        _, page = parse(TOOL / 'index.html')
        for field in ('loan-balance', 'loan-old-rate', 'loan-new-rate', 'term-value',
                      'new-term-mode', 'new-term-value', 'closing-cost',
                      'origination-pct', 'penalty-type', 'penalty-value'):
            self.assertIn(field, page.ids, '입력 필드 없음: ' + field)
        for output in ('stat-payment-value', 'stat-breakeven-value', 'stat-interest-value',
                       'stat-net-value', 'summary-body', 'yearly-body', 'ladder-body'):
            self.assertIn(output, page.ids, '출력 요소 없음: ' + output)


class EnglishLoanCatalogTests(unittest.TestCase):
    def catalog_entry(self):
        raw = (REPO / '_data' / 'tools_en.yml').read_text(encoding='utf-8')
        entries = re.findall(r'^- order:.*?(?=^- order:|\Z)', raw, re.M | re.S)
        for entry in entries:
            if 'id: loan-refinance' in entry:
                return entry
        return None

    def test_catalog_marks_tool_live(self):
        entry = self.catalog_entry()
        self.assertIsNotNone(entry, '카탈로그에 항목 없음')
        self.assertIn('url: "/en/tools/loan-refinance/"', entry)
        self.assertIn('status: live', entry)
        self.assertIn('Loan Refinance Break-Even Calculator', entry)

    def test_catalog_url_points_at_real_page(self):
        entry = self.catalog_entry()
        url = re.search(r'^  url:\s*"([^"]*)"', entry, re.M).group(1)
        folder = REPO / url.strip('/')
        self.assertTrue((folder / 'index.html').is_file())
        self.assertTrue((folder / 'assets' / 'calc.js').is_file())
        self.assertTrue((folder / 'assets' / 'app.js').is_file())

    def test_korean_catalog_untouched(self):
        raw = (REPO / '_data' / 'tools.yml').read_text(encoding='utf-8')
        self.assertIn('id: loan-refinance-calc', raw)
        self.assertNotIn('/en/tools/loan-refinance/', raw)

    def test_live_tools_have_directories(self):
        raw = (REPO / '_data' / 'tools_en.yml').read_text(encoding='utf-8')
        entries = re.findall(r'^- order:.*?(?=^- order:|\Z)', raw, re.M | re.S)
        live = 0
        for entry in entries:
            if re.search(r'^  status:\s*live', entry, re.M):
                live += 1
                url = re.search(r'^  url:\s*"([^"]*)"', entry, re.M).group(1)
                self.assertTrue((REPO / url.strip('/') / 'index.html').is_file(), url)
        self.assertGreaterEqual(live, 2, '라이브 도구가 2개 미만')

    def test_robots_and_sitemap_allow_page(self):
        robots = (REPO / 'robots.txt').read_text(encoding='utf-8')
        self.assertNotIn('Disallow: /en/', robots)
        raw = (TOOL / 'index.html').read_text(encoding='utf-8')
        self.assertNotIn('sitemap: false', raw)
        self.assertNotIn('noindex', raw)


@unittest.skipUnless(NODE, 'node is not installed; engine numbers checked separately')
class LoanEngineNumberTests(unittest.TestCase):
    SCRIPT = (
        "const C=require('./en/tools/loan-refinance/assets/calc.js');"
        "const mortgage=C.compute(C.DEFAULTS.loan);"
        "const reset=C.compute(Object.assign({},C.DEFAULTS.loan,{newTermMode:'reset',newTermValue:360,newTermUnit:'months'}));"
        "const auto=C.compute(C.PRESETS.auto.loan);"
        "const student=C.compute(C.PRESETS.student.loan);"
        "const personal=C.compute(C.PRESETS.personal.loan);"
        "const ladder=C.rateLadder(C.DEFAULTS.loan);"
        "const higher=C.compute(Object.assign({},C.DEFAULTS.loan,{newRate:8}));"
        "const zero=C.compute(Object.assign({},C.DEFAULTS.loan,{balance:0}));"
        "const years=C.monthsOf(27,'years');"
        "const flat=C.monthlyPayment(12000,12,0);"
        "const plain=C.schedule(100000,120,6);"
        "console.log(JSON.stringify({mortgage,reset,auto,student,personal,ladder,higher,zero,years,flat,"
        "plain:{interest:plain.totalInterest,paid:plain.totalPaid,last:plain.rows[plain.rows.length-1].balance,pay:plain.payment}}));"
    )

    @classmethod
    def setUpClass(cls):
        out = subprocess.run([NODE, '-e', cls.SCRIPT], cwd=str(REPO),
                             capture_output=True, text=True, check=True)
        cls.data = json.loads(out.stdout)

    def test_mortgage_payments(self):
        r = self.data['mortgage']
        self.assertAlmostEqual(r['old']['payment'], 2675.94, places=2)
        self.assertAlmostEqual(r['new']['payment'], 2454.84, places=2)
        self.assertAlmostEqual(r['paymentDrop'], 221.10, places=2)
        self.assertAlmostEqual(r['rateEffect'], 221.10, places=2)
        self.assertAlmostEqual(r['termEffect'], 0, places=2)

    def test_mortgage_interest_and_break_even(self):
        r = self.data['mortgage']
        self.assertAlmostEqual(r['old']['totalInterest'], 487003.65, places=2)
        self.assertAlmostEqual(r['new']['totalInterest'], 415367.74, places=2)
        self.assertAlmostEqual(r['interestSaved'], 71635.91, places=2)
        self.assertAlmostEqual(r['costs']['total'], 4500, places=2)
        self.assertAlmostEqual(r['lifetimeNet'], 67135.91, places=2)
        self.assertEqual(r['breakEvenMonth'], 16)
        self.assertEqual(r['paymentBreakEvenMonth'], 21)
        self.assertEqual(r['verdict'], 'worth')
        self.assertLess(r['netAt12'], 0)
        self.assertGreater(r['netAt24'], 0)

    def test_break_even_series_is_consistent(self):
        r = self.data['mortgage']
        series = r['series']
        self.assertEqual(series[0]['month'], 1)
        self.assertEqual(len(series), r['horizon'])
        # 매달 누적 절감은 단조 증가하고, 손익분기 월에서 비용을 처음 넘는다.
        for prev, cur in zip(series, series[1:]):
            self.assertGreaterEqual(cur['saved'], prev['saved'] - 1e-6)
        be = r['breakEvenMonth']
        self.assertGreaterEqual(series[be - 1]['net'], -1e-6)
        self.assertLess(series[be - 2]['net'], 0)
        # 연도 표는 12개월 단위로 잘린다.
        self.assertEqual(r['yearly'][0]['month'], 12)
        self.assertEqual(r['yearly'][-1]['month'], r['horizon'])

    def test_term_reset_shows_its_cost(self):
        r = self.data['reset']
        self.assertEqual(r['newMonths'], 360)
        self.assertTrue(r['stretch'])
        self.assertAlmostEqual(r['new']['payment'], 2364.50, places=2)
        self.assertAlmostEqual(r['termAddedInterest'], 66213.50, places=2)
        self.assertAlmostEqual(r['lifetimeNet'], 11285.20, places=2)
        self.assertGreater(r['lifetimeNet'], 0)
        self.assertLess(r['lifetimeNet'], self.data['mortgage']['lifetimeNet'])
        # 지급액 하락 = 금리 효과 + 기간 효과
        self.assertAlmostEqual(r['paymentDrop'], r['rateEffect'] + r['termEffect'], places=6)
        self.assertGreater(r['rateEffect'], 0)

    def test_auto_loan(self):
        r = self.data['auto']
        self.assertEqual(r['oldMonths'], 48)
        self.assertAlmostEqual(r['new']['payment'], 433.81, places=2)
        self.assertAlmostEqual(r['lifetimeNet'], 1173.54, places=2)
        self.assertEqual(r['breakEvenMonth'], 4)
        self.assertEqual(r['verdict'], 'strong')

    def test_stretched_consolidation_is_marginal(self):
        r = self.data['student']
        self.assertEqual(r['newMonths'], 120)
        self.assertAlmostEqual(r['new']['payment'], 372.71, places=2)
        self.assertAlmostEqual(r['costs']['total'], 345, places=2)  # 1% of 34,500
        self.assertAlmostEqual(r['lifetimeNet'], 249.85, places=2)
        self.assertEqual(r['verdict'], 'marginal')
        self.assertGreater(r['termAddedInterest'], 0)

    def test_prepayment_penalty_percent(self):
        r = self.data['personal']
        self.assertAlmostEqual(r['costs']['penalty'], 240, places=2)  # 2% of 12,000
        self.assertAlmostEqual(r['costs']['closing'], 250, places=2)
        self.assertAlmostEqual(r['costs']['total'], 490, places=2)
        self.assertAlmostEqual(r['lifetimeNet'], 480.97, places=2)
        self.assertEqual(r['verdict'], 'marginal')

    def test_rate_ladder(self):
        rows = self.data['ladder']
        self.assertEqual([row['delta'] for row in rows], [0.25, 0.5, 0.75, 1, 1.5, 2])
        self.assertAlmostEqual(rows[0]['newRate'], 7.0, places=2)
        self.assertAlmostEqual(rows[-1]['newRate'], 5.25, places=2)
        break_even = [row['breakEvenMonth'] for row in rows]
        self.assertEqual(break_even, sorted(break_even, reverse=True))
        nets = [row['lifetimeNet'] for row in rows]
        self.assertEqual(nets, sorted(nets))

    def test_higher_rate_and_zero_balance_are_handled(self):
        higher = self.data['higher']
        self.assertEqual(higher['verdict'], 'no-benefit')
        self.assertLess(higher['paymentDrop'], 0)
        zero = self.data['zero']
        self.assertAlmostEqual(zero['old']['payment'], 0, places=6)
        self.assertAlmostEqual(zero['costs']['total'], 4500, places=2)

    def test_helpers(self):
        self.assertEqual(self.data['years'], 324)
        self.assertAlmostEqual(self.data['flat'], 1000, places=6)
        plain = self.data['plain']
        self.assertAlmostEqual(plain['pay'], 1110.21, places=2)
        self.assertAlmostEqual(plain['last'], 0, places=6)
        self.assertAlmostEqual(plain['paid'], 100000 + plain['interest'], places=2)


if __name__ == '__main__':
    unittest.main()
