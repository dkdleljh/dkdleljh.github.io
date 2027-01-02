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
         'car-tax-calc', 'year-end-tax-calc', 'annual-leave-calc', 'electricity-bill-calc', 'ev-charge-calc', 'changes-2027-calc', 'overtime-pay-calc', 'national-pension-calc', 'travel-duty-calc', 'nhis-settlement-calc', 'wedding-budget-calc', 'trip-budget-calc']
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


class ReviewGuideTests(unittest.TestCase):
    # Editorial regression criteria for this collection. These are not Google thresholds.
    slugs = {
        'salary-take-home-2026': 'salary-calc',
        'year-end-tax-card-2026': 'year-end-tax-calc',
        '2027-changes': 'changes-2027-calc',
        'cheongyak-score-2026': 'cheongyak-calc',
        'severance-pay-leave-2026': 'severance-calc',
        'parental-leave-and-child-benefit-2026': 'parental-leave-calc',
        'unemployment-benefit-2026': 'unemployment-calc',
        'national-pension-timing': 'national-pension-calc',
        'electricity-bill-tier': 'electricity-bill-calc',
        'overtime-pay-2027': 'overtime-pay-calc',
    }

    def article(self, slug):
        return read('_posts/2026-12-30-guide-' + slug + '.md')

    def test_review_navigation(self):
        self.assertIn('guide.md', read('_config.yml'))
        self.assertIn('site.data.tools | size', read('guide.md'))
        for path in ('guide.md', 'index.md', 'tools.md'):
            self.assertIn('site.categories.guide', read(path))
        self.assertIn('/guide/', read('_includes/footer.html'))
        self.assertFalse((REPO / '_posts/2026-02-19-hello.md').exists())

    def test_guide_inventory_and_return_links(self):
        for slug, tool in self.slugs.items():
            with self.subTest(slug=slug):
                article = self.article(slug)
                self.assertIn('permalink: /guide/' + slug + '/', article)
                self.assertIn('categories: guide', article)
                self.assertIn('/tools/' + tool + '/', article)
                self.assertIn('/guide/' + slug + '/', read('tools/' + tool + '/index.html'))
                self.assertIn('## 계산해 보기', article)

    def test_source_sections(self):
        from urllib.parse import urlsplit
        for slug in self.slugs:
            with self.subTest(slug=slug):
                tail = self.article(slug).split('## 근거와 기준일', 1)[1]
                self.assertRegex(tail, r'20\d\d년 \d+월 \d+일')
                urls = re.findall(r'\]\((https://[^)]+)\)', tail)
                self.assertTrue(urls)
                for url in urls:
                    p = urlsplit(url)
                    self.assertTrue((p.hostname or '').endswith(('.go.kr', '.nps.or.kr', '.nhis.or.kr', '.kepco.co.kr')))
                    self.assertTrue(p.path.strip('/'))
                    self.assertIsNone(p.username)

    def test_mobile_guide_tables_and_nav(self):
        self.assertIn('aria-controls="main-links"', read('_includes/header.html'))
        self.assertIn('overflow-x: auto', read('assets/css/style.scss'))
        for slug in self.slugs:
            with self.subTest(slug=slug):
                body = self.article(slug)
                n = len(re.findall(r'^\|\s*---', body, re.M))
                self.assertGreater(n, 0)
                self.assertEqual(n, body.count('class="guide-table" role="region" tabindex="0" aria-label="'))

    def test_content_examples(self):
        a = self.article
        self.assertIn('간이세액표', a('salary-take-home-2026'))
        self.assertNotIn('12로 나눈 금액**을 매달 원천징수', a('salary-take-home-2026'))
        self.assertNotIn('퇴직일 포함 3개월', a('severance-pay-leave-2026'))
        self.assertNotIn('만 30세 미혼 · 무주택 2년', a('cheongyak-score-2026'))
        self.assertNotIn('철도·택시', a('year-end-tax-card-2026'))
        self.assertIn('180일', a('parental-leave-and-child-benefit-2026'))
        self.assertIn('8시간', a('unemployment-benefit-2026'))
        self.assertIn('최저임금법상 산입', a('overtime-pay-2027'))
        self.assertIn('의결안', a('2027-changes'))
        self.assertIn('140개월', a('national-pension-timing'))
        self.assertIn('300kWh를 초과', a('electricity-bill-tier'))

    def test_enriched_static_pages(self):
        self.assertIn('전입세대확인서', read('kit/jeonse-safety/index.html'))
        self.assertIn('khug.or.kr/', read('kit/jeonse-safety/index.html'))
        for name, marker in [('bonjeon-calculator', 'bonjeon-about'), ('rabbit-skater', 'rs-about')]:
            raw = read('tools/' + name + '/index.html')
            self.assertIn('rel="canonical"', raw)
            self.assertIn('name="description"', raw)
            self.assertIn(marker, raw)
            self.assertNotRegex(raw, r'user-scalable=no|maximum-scale=1\b')


class ReviewSafeguardTests(unittest.TestCase):
    def test_local_storage_notice_matches_tools(self):
        self.assertIn('localStorage.setItem', read('tools/changes-2027-calc/assets/app.js'))
        self.assertIn('localStorage.setItem', read('en/tools/en-salary/assets/app.js'))
        for page in ['index.md', 'privacy.md']:
            self.assertNotIn('저장하지도 않습니다', read(page))
            self.assertNotIn('화면을 닫으면 입력값은 남지 않습니다', read(page))
        for phrase in ['localStorage', '자동으로 저장', '도메인 전체', '광고 개인 최적화', 'youradchoices.com/control']:
            self.assertIn(phrase, read('privacy.md'))

    def test_editorial_provenance(self):
        self.assertIn('mailto:' + OFFICIAL_EMAIL, read('about.md'))
        for post in (REPO / '_posts').glob('*guide*.md'):
            with self.subTest(path=post):
                text = post.read_text(encoding='utf8')
                self.assertIn('author: Zenith', text)
                self.assertRegex(text, 'last_modified_at: 20[0-9]{2}-[0-9]{2}-[0-9]{2}')
                self.assertIn('정정 요청 방법](/about/)', text)

    def test_page_titles_and_policy_urls(self):
        for item in ['links.md', 'projects.md', 'about.md', 'privacy/photo-memories-widget/index.md']:
            self.assertNotRegex(read(item), r'(?m)^# ')
        for item in (REPO / 'privacy').glob('*/index.html'):
            self.assertIn('rel="canonical" href="{{ page.url | absolute_url }}"', item.read_text(encoding='utf8'))

    def test_home_cost_example(self):
        rent, extra = 100000 * 12, 30000000
        self.assertEqual(rent / extra, .04)
        self.assertEqual(rent - round(extra * .035), 150000)
        self.assertEqual(rent - round(extra * .045), -150000)
        for phrase in ['연 4%', '연 15만원이 남고', '15만원을 더 냅니다']:
            self.assertIn(phrase, read('index.md'))


if __name__ == '__main__':
    unittest.main()
