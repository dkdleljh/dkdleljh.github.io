"""영문 허브(/en/)와 영문 1호 계산기 구조·계산 회귀 점검.

한국어 도구(`tools/`) 테스트와 같은 기준을 영문 페이지에도 적용한다.
Jekyll 빌드 없이 표준 라이브러리만 쓰며, Node가 있으면 계산 엔진까지 실행해
숫자를 확인한다(없으면 그 항목만 건너뛴다).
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
TOOL = EN / 'tools' / 'cost-per-use'
URL = 'https://dkdleljh.github.io/en/tools/cost-per-use/'
PUBLISHER = 'adsbygoogle.js?client=ca-pub-9544791777233942'
NODE = shutil.which('node')


def parse(path):
    raw = path.read_text(encoding='utf-8')
    page = PageParser()
    page.feed(raw)
    page.close()
    return raw, page


class EnglishToolPageTests(unittest.TestCase):
    def test_front_matter_and_permalink(self):
        raw = (TOOL / 'index.html').read_text(encoding='utf-8')
        self.assertTrue(raw.startswith('---\n'))
        front = raw.split('---\n', 2)[1]
        self.assertIn('permalink: /en/tools/cost-per-use/', front)
        self.assertIn('layout: null', front)

    def test_page_is_english(self):
        raw, _ = parse(TOOL / 'index.html')
        self.assertIn('<html lang="en">', raw)
        self.assertIn('hreflang="ko"', raw)

    def test_search_metadata(self):
        _, page = parse(TOOL / 'index.html')
        self.assertTrue(page.title.strip())
        self.assertGreater(len(page.description), 60)
        self.assertEqual(page.canonical, URL)
        for key in ('og:type', 'og:title', 'og:description', 'og:url', 'og:locale'):
            self.assertTrue(page.og.get(key), key + ' 없음')
        self.assertEqual(page.og['og:url'], URL)
        self.assertEqual(page.og['og:locale'], 'en_US')
        self.assertEqual(page.og['og:image'], 'https://dkdleljh.github.io/assets/img/og-card.png')

    def test_structured_data_parses(self):
        _, page = parse(TOOL / 'index.html')
        types = []
        faq = 0
        for block in page.jsonld:
            data = json.loads(block)
            types.append(data.get('@type'))
            if data.get('@type') == 'FAQPage':
                faq = len(data.get('mainEntity', []))
                for item in data['mainEntity']:
                    self.assertEqual(item['@type'], 'Question')
                    self.assertTrue(item['name'].strip())
                    self.assertTrue(item['acceptedAnswer']['text'].strip())
        self.assertIn('WebApplication', types)
        self.assertIn('BreadcrumbList', types)
        self.assertGreaterEqual(faq, 8, 'FAQPage 항목이 8개 미만')

    def test_ids_unique_and_targets_exist(self):
        _, page = parse(TOOL / 'index.html')
        self.assertEqual(len(page.ids), len(set(page.ids)), 'id 중복')
        for target in page.labels_for + page.hash_links:
            self.assertIn(target, page.ids)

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
        self.assertIn('global.CostPerUse', code)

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
        self.assertIn('zenith:cost-per-use:v1', code)
        self.assertNotRegex(code, r'fetch\(|XMLHttpRequest|sendBeacon|navigator\.send')


class EnglishHubTests(unittest.TestCase):
    def test_hub_permalink_and_language(self):
        raw = (EN / 'index.html').read_text(encoding='utf-8')
        front = raw.split('---\n', 2)[1]
        self.assertIn('permalink: /en/', front)
        self.assertIn('<html lang="en">', raw)

    def test_hub_cross_links_korean_site(self):
        raw, page = parse(EN / 'index.html')
        hrefs = set(page.hrefs)
        self.assertIn('https://dkdleljh.github.io/', hrefs)
        self.assertIn('https://dkdleljh.github.io/tools/', hrefs)
        self.assertIn('hreflang="ko"', raw)
        self.assertIn('{{ tool.url | relative_url }}', raw)
        catalog = (REPO / '_data' / 'tools_en.yml').read_text(encoding='utf-8')
        self.assertIn('url: "/en/tools/cost-per-use/"', catalog)

    def test_hub_metadata(self):
        _, page = parse(EN / 'index.html')
        self.assertTrue(page.title.strip())
        self.assertGreater(len(page.description), 60)
        self.assertEqual(page.canonical, 'https://dkdleljh.github.io/en/')
        self.assertTrue(page.og.get('og:title'))
        for block in page.jsonld:
            json.loads(block)

    def test_catalog_matches_tool_directories(self):
        raw = (REPO / '_data' / 'tools_en.yml').read_text(encoding='utf-8')
        entries = re.findall(r'^- order:.*?(?=^- order:|\Z)', raw, re.M | re.S)
        self.assertGreaterEqual(len(entries), 1)
        for entry in entries:
            url = re.search(r'^  url:\s*"([^"]*)"', entry, re.M)
            status = re.search(r'^  status:\s*(\S+)', entry, re.M)
            self.assertIsNotNone(url, 'url 필드 없음')
            self.assertIsNotNone(status, 'status 필드 없음')
            if status.group(1) == 'live':
                link = url.group(1)
                self.assertTrue(link.startswith('/en/tools/'), link)
                folder = REPO / link.strip('/')
                self.assertTrue((folder / 'index.html').is_file(), link)

    def test_hub_lists_live_tool_from_catalog(self):
        raw = (EN / 'index.html').read_text(encoding='utf-8')
        self.assertIn('site.data.tools_en', raw)

    def test_robots_and_sitemap_allow_english(self):
        robots = (REPO / 'robots.txt').read_text(encoding='utf-8')
        self.assertNotIn('Disallow: /en/', robots)
        for path in (EN / 'index.html', TOOL / 'index.html'):
            raw = path.read_text(encoding='utf-8')
            self.assertNotIn('sitemap: false', raw)
            self.assertNotIn('noindex', raw)


@unittest.skipUnless(NODE, 'node is not installed; engine numbers checked separately')
class EngineNumberTests(unittest.TestCase):
    SCRIPT = (
        "const C=require('./en/tools/cost-per-use/assets/calc.js');"
        "const gym=C.computeSolo({mode:'subscription',price:0,resale:0,fee:45,extra:0,"
        "uses:12,months:12,alt:18});"
        "const lazy=C.computeSolo({mode:'subscription',fee:45,extra:0,uses:1,months:12,alt:18});"
        "const coffee=C.computeSolo(C.PRESETS.coffee.solo);"
        "const cmp=C.computeCompare(C.DEFAULTS.compare);"
        "const sens=C.sensitivity({mode:'subscription',fee:45,extra:0,uses:12,months:12,alt:18});"
        "console.log(JSON.stringify({gym,lazy,coffee,cmp,sens}));"
    )

    def run_engine(self):
        out = subprocess.run([NODE, '-e', self.SCRIPT], cwd=str(REPO),
                             capture_output=True, text=True, check=True)
        return json.loads(out.stdout)

    def test_subscription_cost_per_use(self):
        gym = self.run_engine()['gym']
        self.assertEqual(gym['totalCost'], 540)
        self.assertAlmostEqual(gym['costPerUse'], 3.75, places=4)
        self.assertAlmostEqual(gym['breakEvenUses'], 30, places=1)
        self.assertAlmostEqual(gym['breakEvenMonths'], 2.5, places=1)
        self.assertAlmostEqual(gym['savingsTotal'], 2592 - 540, places=2)
        self.assertEqual(gym['status'], 'worth-it')

    def test_light_usage_is_not_yet_worth_it(self):
        lazy = self.run_engine()['lazy']
        self.assertAlmostEqual(lazy['costPerUse'], 45, places=4)
        self.assertEqual(lazy['status'], 'not-yet')
        self.assertGreater(lazy['breakEvenMonths'], 12)

    def test_purchase_net_of_resale_and_running_costs(self):
        coffee = self.run_engine()['coffee']
        self.assertEqual(coffee['netUpfront'], 499 - 150)
        self.assertEqual(coffee['extras'], 18 * 60)
        self.assertEqual(coffee['totalCost'], 349 + 1080)
        self.assertAlmostEqual(coffee['costPerUse'], 1429 / 3600, places=4)
        self.assertEqual(coffee['totalUses'], 3600)

    def test_compare_crossover(self):
        cmp = self.run_engine()['cmp']
        self.assertEqual(cmp['monthlyA'], 45)
        self.assertEqual(cmp['monthlyB'], 18 * 12)
        self.assertAlmostEqual(cmp['crossing'], 2.5, places=2)
        self.assertEqual(cmp['winner'], 'a')
        self.assertTrue(cmp['hasCrossing'])

    def test_sensitivity_covers_half_to_triple(self):
        sens = self.run_engine()['sens']
        self.assertEqual([p['factor'] for p in sens], [0.5, 1, 2, 3])
        self.assertAlmostEqual(sens[0]['costPerUse'], 7.5, places=4)
        self.assertAlmostEqual(sens[2]['costPerUse'], 1.875, places=4)


if __name__ == '__main__':
    unittest.main()
