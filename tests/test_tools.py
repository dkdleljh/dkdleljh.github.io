"""도구 페이지 구조 회귀 점검.

tools/ 아래 계산기 페이지가 Jekyll에서 그대로 배포되고, 메타데이터와 자산 연결이
깨지지 않았는지 확인한다. 외부 도구 없이 표준 라이브러리만 쓴다.
"""
import json
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
TOOLS = ['jeonse-calc', 'salary-calc', 'cheongyak-calc', 'loan-refinance-calc',
         'isa-pension-calc', 'severance-calc', 'freelance-tax-calc', 'alba-pay-calc',
         'nhis-dependent-calc', 'rider-pass-calc', 'unemployment-calc',
         'health-checkup-calc', 'kica-grade-calc', 'parental-leave-calc', 'baby-benefit-calc',
         'car-tax-calc', 'year-end-tax-calc', 'annual-leave-calc', 'electricity-bill-calc', 'ev-charge-calc', 'changes-2027-calc', 'overtime-pay-calc', 'national-pension-calc', 'travel-duty-calc', 'nhis-settlement-calc', 'wedding-budget-calc', 'trip-budget-calc']


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.ids = []
        self.labels_for = []
        self.hrefs = []
        self.assets = []
        self.scripts = []
        self.title = ''
        self.description = ''
        self.canonical = None
        self.og = {}
        self.jsonld = []
        self.hash_links = []
        self._json = None
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            self.ids.append(a['id'])
        if tag == 'label' and a.get('for'):
            self.labels_for.append(a['for'])
        if tag == 'a' and a.get('href'):
            self.hrefs.append(a['href'])
        if tag == 'link' and a.get('href'):
            if a.get('rel') == 'canonical':
                self.canonical = a['href']
            self.assets.append(a['href'])
        if tag == 'script':
            if a.get('type') == 'application/ld+json':
                self._json = []
            if a.get('src'):
                self.scripts.append(a['src'])
                self.assets.append(a['src'])
        if tag == 'meta':
            if a.get('name') == 'description':
                self.description = a.get('content', '')
            if a.get('property', '').startswith('og:'):
                self.og[a['property']] = a.get('content', '')
        if a.get('aria-controls'):
            self.hash_links.append(a['aria-controls'])
        if tag == 'title':
            self._in_title = True

    def handle_endtag(self, tag):
        if tag == 'script' and self._json is not None:
            self.jsonld.append(''.join(self._json))
            self._json = None
        if tag == 'title':
            self._in_title = False

    def handle_data(self, data):
        if self._json is not None:
            self._json.append(data)
        if self._in_title:
            self.title += data


def load(tool):
    directory = REPO / 'tools' / tool
    raw = (directory / 'index.html').read_text(encoding='utf-8')
    parser = PageParser()
    parser.feed(raw)
    parser.close()
    return directory, raw, parser


class ToolPageTests(unittest.TestCase):
    def test_front_matter_and_permalink(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                _, raw, _ = load(tool)
                self.assertTrue(raw.startswith('---\n'), '프런트매터가 첫 줄에 없음')
                front = raw.split('---\n', 2)[1]
                self.assertIn('permalink:', front)
                self.assertIn('layout:', front)

    def test_search_metadata(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                _, _, page = load(tool)
                self.assertTrue(page.title.strip())
                self.assertGreater(len(page.description), 60)
                self.assertTrue(page.canonical.startswith('https://dkdleljh.github.io/tools/'))
                for key in ('og:type', 'og:title', 'og:description', 'og:url', 'og:locale'):
                    self.assertTrue(page.og.get(key), key + ' 없음')

    def test_structured_data_parses(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                _, _, page = load(tool)
                types = []
                for block in page.jsonld:
                    data = json.loads(block)
                    types.append(data.get('@type'))
                    if data.get('@type') == 'FAQPage':
                        self.assertGreaterEqual(len(data.get('mainEntity', [])), 5)
                self.assertIn('WebApplication', types)

    def test_ids_unique_and_targets_exist(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                _, _, page = load(tool)
                self.assertEqual(len(page.ids), len(set(page.ids)), 'id 중복')
                for target in page.labels_for + page.hash_links:
                    self.assertIn(target, page.ids)

    def test_local_assets_exist(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                directory, _, page = load(tool)
                for link in page.assets + page.hrefs:
                    if link.startswith(('http://', 'https://', 'data:', 'mailto:', '#')):
                        continue
                    local = link.split('?', 1)[0]
                    self.assertTrue((directory / local).exists(), link)

    def test_scripts_load_calculator_before_ui(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                _, _, page = load(tool)
                names = [s.split('?', 1)[0] for s in page.scripts]
                self.assertLess(names.index('assets/calc.js'), names.index('assets/app.js'))

    def test_ui_script_only_uses_existing_ids(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                directory, _, page = load(tool)
                code = (directory / 'assets' / 'app.js').read_text(encoding='utf-8')
                for ref in sorted(set(re.findall(r"\$\('([A-Za-z0-9\-]+)'\)", code))):
                    self.assertIn(ref, page.ids, 'app.js가 없는 id를 참조: ' + ref)

    def test_calculator_module_is_testable(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                directory, _, _ = load(tool)
                code = (directory / 'assets' / 'calc.js').read_text(encoding='utf-8')
                self.assertIn('module.exports', code)

    def test_links_page_lists_every_tool(self):
        links = (REPO / 'links.md').read_text(encoding='utf-8')
        section = links.split('## 도구', 1)[1].split('##', 1)[0]
        for tool in TOOLS:
            with self.subTest(tool=tool):
                self.assertIn('/tools/%s/' % tool, section)

    def test_adsense_monetization_present(self):
        ads_txt = (REPO / 'ads.txt').read_text(encoding='utf-8')
        self.assertEqual(ads_txt.strip(), 'google.com, pub-9544791777233942, DIRECT, f08c47fec0942fa0')
        publisher = 'adsbygoogle.js?client=ca-pub-9544791777233942'
        self.assertIn(publisher, (REPO / '_includes' / 'head.html').read_text(encoding='utf-8'))
        for tool in TOOLS:
            with self.subTest(tool=tool):
                _, _, page = load(tool)
                self.assertTrue(any(publisher in src for src in page.scripts), 'AdSense 로더 스크립트 없음')

    def test_no_inline_event_handlers(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                _, raw, _ = load(tool)
                self.assertIsNone(re.search(r'\son(click|change|input|load)=', raw))


if __name__ == '__main__':
    unittest.main()
