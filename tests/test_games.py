"""게임 허브(/games/) 구조·링크·추적 링크 회귀 점검.

LUMEN LOOP·Bastion Core 소개 페이지, 영문 허브, 온라인 명함·홈 연결이
Jekyll에서 그대로 배포되고 Google Play UTM 링크가 정확히 유지되는지 확인한다.
외부 도구 없이 표준 라이브러리만 쓴다.
"""
import html
import json
import re
import unittest
from pathlib import Path
from urllib.parse import urlsplit

from test_tools import PageParser

REPO = Path(__file__).resolve().parents[1]

LUMEN = 'https://play.google.com/store/apps/details?id=com.devbyzenith.lumenloop&utm_source=zenith&utm_campaign=ll_2701_hub'
BASTION = 'https://play.google.com/store/apps/details?id=com.devbyzenith.bastioncore&utm_source=zenith&utm_campaign=bc_2701_hub'
PAGES = {
    'games/index.html': 'https://dkdleljh.github.io/games/',
    'games/lumen-loop/index.html': 'https://dkdleljh.github.io/games/lumen-loop/',
    'games/bastion-core/index.html': 'https://dkdleljh.github.io/games/bastion-core/',
    'games/en/index.html': 'https://dkdleljh.github.io/games/en/',
}
PUBLIC_PATHS = ['/games/', '/games/lumen-loop/', '/games/bastion-core/', '/games/en/']


def parse(rel):
    raw = (REPO / rel).read_text(encoding='utf-8')
    page = PageParser()
    page.feed(raw)
    page.close()
    return raw, page


def permalinks():
    known = {'/', '/en/'}
    for path in list(REPO.rglob('*.md')) + list(REPO.rglob('*.html')):
        if any(part in {'.git', '_site', 'tests', 'scripts', 'node_modules'} for part in path.parts):
            continue
        head = path.read_text(encoding='utf-8', errors='ignore')[:1200]
        if not head.startswith('---'):
            continue
        front = head.split('---', 2)[1] if head.count('---') >= 2 else ''
        match = re.search(r'^permalink:\s*["\']?([^"\'\s]+)', front, re.M)
        if match:
            known.add(match.group(1))
    return known


class GamePageTests(unittest.TestCase):
    def test_front_matter_and_permalinks(self):
        for rel, url in PAGES.items():
            with self.subTest(page=rel):
                raw = (REPO / rel).read_text(encoding='utf-8')
                self.assertTrue(raw.startswith('---\n'), '프런트매터가 첫 줄에 없음')
                front = raw.split('---\n', 2)[1]
                self.assertIn('layout: null', front)
                self.assertIn('permalink: ' + urlsplit(url).path, front)

    def test_search_metadata(self):
        for rel, url in PAGES.items():
            with self.subTest(page=rel):
                _, page = parse(rel)
                self.assertTrue(page.title.strip())
                self.assertGreater(len(page.description), 60)
                self.assertEqual(page.canonical, url)
                for key in ('og:type', 'og:title', 'og:description', 'og:url', 'og:locale', 'og:image'):
                    self.assertTrue(page.og.get(key), key + ' 없음')
                self.assertEqual(page.og['og:url'], url)
                self.assertEqual(page.og['og:image'], 'https://dkdleljh.github.io/assets/img/og-card.png')
                self.assertTrue(page.assets)

    def test_structured_data_parses(self):
        for rel, _ in PAGES.items():
            with self.subTest(page=rel):
                _, page = parse(rel)
                types = {}
                for block in page.jsonld:
                    data = json.loads(block)
                    types[data.get('@type')] = data
                self.assertIn('BreadcrumbList', types)
                self.assertTrue({'CollectionPage', 'VideoGame'} & set(types), types.keys())
                path = urlsplit(PAGES[rel]).path
                if path in ('/games/lumen-loop/', '/games/bastion-core/'):
                    faq = types.get('FAQPage', {}).get('mainEntity', [])
                    self.assertGreaterEqual(len(faq), 5)
                    self.assertEqual(types['VideoGame']['downloadUrl'],
                                     LUMEN if 'lumen-loop' in path else BASTION)

    def test_play_store_utm_links_are_exact(self):
        for rel, _ in PAGES.items():
            with self.subTest(page=rel):
                raw, page = parse(rel)
                hrefs = {html.unescape(h) for h in page.hrefs}
                self.assertIn(LUMEN, hrefs)
                self.assertIn(BASTION, hrefs)
                # 같은 두 앱의 Play 링크를 UTM 없이 쓰지 않는다.
                for href in hrefs:
                    if href.startswith('https://play.google.com/store/apps/details?id=com.devbyzenith.'):
                        self.assertTrue(href in (LUMEN, BASTION), href)
                self.assertNotIn('utm_source=zenith&utm_campaign=ll_2701_hub&amp;', raw)

    def test_analytics_adsense_and_assets(self):
        for rel, _ in PAGES.items():
            with self.subTest(page=rel):
                raw, page = parse(rel)
                self.assertIn('adsbygoogle.js?client=ca-pub-9544791777233942', raw)
                self.assertIn('/assets/zenith_analytics.js?v=10', raw)
                self.assertIn('/assets/css/games.css', raw)
                for asset in page.assets:
                    if asset.startswith('/'):
                        self.assertTrue((REPO / asset.split('?', 1)[0].lstrip('/')).is_file(), asset)

    def test_ids_unique_and_anchors_resolve(self):
        for rel, _ in PAGES.items():
            with self.subTest(page=rel):
                _, page = parse(rel)
                self.assertEqual(len(page.ids), len(set(page.ids)), 'id 중복')
                for href in page.hrefs:
                    if href.startswith('#') and len(href) > 1:
                        self.assertIn(href[1:], page.ids, href)

    def test_internal_links_resolve(self):
        known = permalinks()
        for rel, _ in PAGES.items():
            with self.subTest(page=rel):
                _, page = parse(rel)
                for href in page.hrefs:
                    if not href.startswith('/') or href.startswith('//'):
                        continue
                    path = urlsplit(href).path
                    if path.endswith('/'):
                        self.assertTrue(path in known or (REPO / path.lstrip('/') / 'index.html').is_file(), href)
                    else:
                        self.assertTrue((REPO / path.lstrip('/')).is_file(), href)

    def test_policy_and_contact_links(self):
        for rel, _ in PAGES.items():
            with self.subTest(page=rel):
                raw, _ = parse(rel)
                self.assertIn('dev.zenith.official@gmail.com', raw)
                self.assertIn('href="/privacy/"', raw)
                self.assertIn('href="/terms/"', raw)

    def test_slogans_and_language(self):
        raw, page = parse('games/lumen-loop/index.html')
        self.assertIn('당신이 지나온 길이 무기가 된다.', raw)
        self.assertIn('lang="ko"', raw)
        raw, page = parse('games/bastion-core/index.html')
        self.assertIn('공격은 자동으로, 전략은 당신이.', raw)
        raw, page = parse('games/en/index.html')
        self.assertIn('lang="en"', raw)
        self.assertIn('Your path is your weapon.', raw)
        self.assertIn('Your tower fires. You decide.', raw)

    def test_links_page_and_home_and_analytics(self):
        links = (REPO / 'links.md').read_text(encoding='utf-8')
        self.assertIn('[LUMEN LOOP · 빛으로 포위하기](' + LUMEN + ')', links)
        self.assertIn('[Bastion Core · 10웨이브 도전](' + BASTION + ')', links)
        self.assertIn('Dev.Zenith Games 허브 →](/games/)', links)
        home = (REPO / 'index.md').read_text(encoding='utf-8')
        self.assertIn('"/games/" | relative_url', home)
        self.assertIn('"/games/lumen-loop/" | relative_url', home)
        self.assertIn('"/games/bastion-core/" | relative_url', home)
        script = (REPO / 'assets/zenith_analytics.js').read_text(encoding='utf-8')
        for path in PUBLIC_PATHS:
            self.assertIn('"%s"' % path, script.split('\n')[5], path)


if __name__ == '__main__':
    unittest.main()
