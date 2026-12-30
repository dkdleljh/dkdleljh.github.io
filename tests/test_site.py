"""도구 허브·정책 페이지 구조 점검.

홈/도구 목록이 `_data/tools.yml`을 읽어 그려지는지, AdSense 심사에 필요한
개인정보처리방침·이용약관·푸터 링크가 있는지, /wedding/ 검색 차단과 robots.txt가
유지되는지 확인한다. 외부 도구 없이 표준 라이브러리만 쓴다.
"""
import re
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
TOOLS = ['jeonse-calc', 'salary-calc', 'cheongyak-calc', 'loan-refinance-calc',
         'isa-pension-calc', 'severance-calc', 'freelance-tax-calc', 'alba-pay-calc',
         'nhis-dependent-calc', 'rider-pass-calc', 'unemployment-calc',
         'health-checkup-calc', 'kica-grade-calc', 'parental-leave-calc', 'baby-benefit-calc',
         'car-tax-calc', 'year-end-tax-calc', 'annual-leave-calc', 'electricity-bill-calc', 'ev-charge-calc', 'changes-2027-calc', 'overtime-pay-calc', 'national-pension-calc', 'travel-duty-calc']
OFFICIAL_EMAIL = 'dev.zenith.official@gmail.com'


def read(path):
    return (REPO / path).read_text(encoding='utf-8')


def tools_catalog():
    raw = read('_data/tools.yml')
    return raw, re.findall(r'^\s*id:\s*([A-Za-z0-9\-]+)\s*$', raw, re.M), \
        re.findall(r'^\s*url:\s*"([^"]+)"\s*$', raw, re.M)


class ToolCatalogTests(unittest.TestCase):
    def test_catalog_lists_every_tool_page(self):
        _, ids, urls = tools_catalog()
        self.assertEqual(sorted(ids), sorted(TOOLS), '_data/tools.yml의 id가 tools/ 폴더와 다름')
        for tool in TOOLS:
            with self.subTest(tool=tool):
                self.assertIn('/tools/%s/' % tool, urls)

    def test_catalog_has_required_fields(self):
        raw, _, _ = tools_catalog()
        self.assertEqual(len(re.findall(r'^- order:', raw, re.M)), len(TOOLS), '항목 수')
        for field in ('order', 'id', 'name', 'short_name', 'url', 'summary',
                      'badges', 'icon', 'updated', 'status'):
            with self.subTest(field=field):
                found = re.findall(r'^\s*(?:- )?%s:' % field, raw, re.M)
                self.assertEqual(len(found), len(TOOLS), field)

    def test_home_and_tools_page_render_from_catalog(self):
        for page in ('index.md', 'tools.md'):
            with self.subTest(page=page):
                self.assertIn('site.data.tools', read(page))

    def test_hub_pages_link_policies(self):
        for page in ('index.md', 'tools.md'):
            with self.subTest(page=page):
                body = read(page)
                self.assertIn('/privacy/', body)
                self.assertIn('/terms/', body)


class PolicyPageTests(unittest.TestCase):
    def test_privacy_page(self):
        body = read('privacy.md')
        self.assertIn('permalink: /privacy/', body)
        self.assertIn('layout: page', body)
        self.assertIn(OFFICIAL_EMAIL, body)
        self.assertIn('2026년 12월 10일', body)
        self.assertIn('adssettings.google.com', body)  # 맞춤형 광고 opt-out
        self.assertIn('policies.google.com/technologies/ads', body)

    def test_terms_page(self):
        body = read('terms.md')
        self.assertIn('permalink: /terms/', body)
        self.assertIn('layout: page', body)
        self.assertIn(OFFICIAL_EMAIL, body)
        self.assertIn('2026년 12월 10일', body)
        for keyword in ('참고용', '국세청', 'HUG', '청약홈', '크롤링'):
            with self.subTest(keyword=keyword):
                self.assertIn(keyword, body)

    def test_footer_links_policies_and_contact(self):
        footer = read('_includes/footer.html')
        for target in ('/privacy/', '/terms/', 'mailto:'):
            with self.subTest(target=target):
                self.assertIn(target, footer)
        self.assertIn(OFFICIAL_EMAIL, footer)

    def test_custom_stylesheet_is_linked(self):
        """style.scss는 main.css 뒤에 링크되어야 홈 카드·푸터 스타일이 적용된다."""
        head = read('_includes/head.html')
        self.assertIn('/assets/css/style.css', head)
        self.assertLess(head.index('/assets/main.css'), head.index('/assets/css/style.css'))
        styles = read('assets/css/style.scss')
        self.assertIn('.tool-grid', styles)
        self.assertIn('.footer-legal', styles)

    def test_config_exposes_official_email_and_menu(self):
        config = read('_config.yml')
        self.assertIn('email: "%s"' % OFFICIAL_EMAIL, config)
        for page in ('tools.md', 'projects.md', 'links.md', 'about.md'):
            with self.subTest(page=page):
                self.assertIn('- ' + page, config)


class SearchControlTests(unittest.TestCase):
    def test_robots_txt_blocks_wedding(self):
        body = read('robots.txt')
        self.assertIn('User-agent: *', body)
        self.assertIn('Allow: /', body)
        self.assertIn('Disallow: /wedding/', body)
        self.assertIn('Sitemap: https://dkdleljh.github.io/sitemap.xml', body)

    def test_wedding_page_is_noindex_and_out_of_sitemap(self):
        body = read('wedding/index.html')
        self.assertIn('name="robots" content="noindex,nofollow"', body)
        self.assertIn('sitemap: false', body)

    def test_shared_card_image_exists(self):
        self.assertTrue((REPO / 'assets/img/og-card.png').is_file())
        for tool in TOOLS:
            with self.subTest(tool=tool):
                raw = read('tools/%s/index.html' % tool)
                self.assertIn('https://dkdleljh.github.io/assets/img/og-card.png', raw)
                self.assertIn('twitter:image', raw)


if __name__ == '__main__':
    unittest.main()
