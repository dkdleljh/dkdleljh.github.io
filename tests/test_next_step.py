"""계산기 '다음 행동' CTA와 전세 가이드 페이지 회귀 점검.

- 7개 계산기 페이지 모두 결과 아래 CTA 블록과 광고·제휴 안내 문구를 유지하는지
- 제휴(추적) 링크에 rel="sponsored"가 붙어 있고, 빈 껍데기 링크가 없는지
- 전세 가이드 페이지(/kit/jeonse-safety/)가 실제 동작하는 링크와 안내를 갖고 있는지
를 표준 라이브러리만으로 확인한다.
"""
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
TOOLS = ['jeonse-calc', 'salary-calc', 'cheongyak-calc', 'loan-refinance-calc',
         'isa-pension-calc', 'severance-calc', 'freelance-tax-calc']
KIT = REPO / 'kit' / 'jeonse-safety' / 'index.html'
CSS = REPO / 'assets' / 'css' / 'next-step.css'
AFFILIATE_HOSTS = ('poery.me', 'tenping.kr')


class LinkParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.ids = []
        self._in_next_step = False
        self.next_step_html = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            self.ids.append(a['id'])
        if tag == 'section' and 'next-step' in (a.get('class') or ''):
            self._in_next_step = True
        if tag == 'a' and a.get('href'):
            self.links.append(a)
        if self._in_next_step:
            self.next_step_html.append((tag, a))

    def handle_endtag(self, tag):
        if tag == 'section' and self._in_next_step:
            self._in_next_step = False


def parse(path):
    page = LinkParser()
    page.feed(path.read_text(encoding='utf-8'))
    page.close()
    return page


class NextStepTests(unittest.TestCase):
    def test_css_is_linked_from_every_tool(self):
        self.assertTrue(CSS.exists(), '공용 CTA 스타일시트가 없음')
        for tool in TOOLS:
            with self.subTest(tool=tool):
                raw = (REPO / 'tools' / tool / 'index.html').read_text(encoding='utf-8')
                self.assertIn('../../assets/css/next-step.css', raw)

    def test_every_tool_has_one_next_step_block(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                path = REPO / 'tools' / tool / 'index.html'
                raw = path.read_text(encoding='utf-8')
                self.assertEqual(raw.count('class="next-step"'), 1)
                page = parse(path)
                self.assertEqual(page.ids.count('ns-title'), 1, 'aria-labelledby 대상 id 중복/누락')

    def test_next_step_sits_before_related_section(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                raw = (REPO / 'tools' / tool / 'index.html').read_text(encoding='utf-8')
                self.assertLess(raw.index('class="next-step"'), raw.index('<section class="related">'))

    def test_disclosure_notice_present(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                raw = (REPO / 'tools' / tool / 'index.html').read_text(encoding='utf-8')
                block = raw.split('class="next-step"', 1)[1].split('<section class="related">', 1)[0]
                self.assertIn('광고·제휴 링크 안내', block)
                self.assertIn('제휴', block)
                self.assertIn('수익이 발생', block)

    def test_no_placeholder_or_empty_links(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                path = REPO / 'tools' / tool / 'index.html'
                page = parse(path)
                in_block = [a for tag, a in page.next_step_html if tag == 'a']
                self.assertGreaterEqual(len(in_block), 2, 'CTA 카드가 2개 미만')
                for a in in_block:
                    href = a['href']
                    self.assertTrue(href.startswith('https://'), href)
                    self.assertNotIn('example.com', href)
                    self.assertNotIn('TODO', href)
                    self.assertNotIn('javascript:', href)

    def test_internal_cta_targets_exist(self):
        for tool in TOOLS:
            with self.subTest(tool=tool):
                path = REPO / 'tools' / tool / 'index.html'
                page = parse(path)
                for tag, a in page.next_step_html:
                    if tag != 'a':
                        continue
                    href = a['href']
                    m = re.match(r'https://dkdleljh\.github\.io/(tools/[a-z\-]+|kit/[a-z\-]+)/$', href)
                    if not m:
                        continue
                    local = REPO / m.group(1) / 'index.html'
                    self.assertTrue(local.exists(), '없는 페이지로 연결: ' + href)

    def test_affiliate_links_are_tagged(self):
        sponsored = []
        for tool in TOOLS:
            path = REPO / 'tools' / tool / 'index.html'
            page = parse(path)
            for tag, a in page.next_step_html:
                if tag != 'a':
                    continue
                href = a['href']
                if any(host in href for host in AFFILIATE_HOSTS):
                    sponsored.append((tool, a))
                    self.assertIn('sponsored', (a.get('rel') or ''), '제휴 링크에 rel=sponsored 없음')
                    self.assertEqual(a.get('target'), '_blank')
                    self.assertIn('noopener', a.get('rel') or '')
        self.assertEqual([t for t, _ in sponsored], ['jeonse-calc', 'salary-calc'],
                         '제휴 링크는 전세(이사 견적)·연봉(카드) 두 페이지에만 있어야 함')
        hrefs = {t: a['href'] for t, a in sponsored}
        self.assertEqual(hrefs['jeonse-calc'], 'https://poery.me/t8hhl6whmc')
        self.assertEqual(hrefs['salary-calc'], 'https://poery.me/t8hhl6k4nn')


class KitLandingTests(unittest.TestCase):
    def test_kit_page_exists_and_is_linked_from_calculator(self):
        self.assertTrue(KIT.exists(), '전세 가이드 페이지가 없음')
        raw = KIT.read_text(encoding='utf-8')
        self.assertIn('permalink: /kit/jeonse-safety/', raw)
        self.assertIn('<link rel="canonical" href="https://dkdleljh.github.io/kit/jeonse-safety/">', raw)
        jeonse = (REPO / 'tools' / 'jeonse-calc' / 'index.html').read_text(encoding='utf-8')
        self.assertIn('https://dkdleljh.github.io/kit/jeonse-safety/', jeonse)

    def test_kit_page_is_a_full_guide_with_working_links(self):
        raw = KIT.read_text(encoding='utf-8')
        for section in ('가계약 전 확인 5단계', '등기부등본 보는 법', '건축물대장 보는 법',
                        'HUG 전세보증금반환보증', '필수 특약 7종', '잔금일 체크리스트',
                        '전세대출 비교', '사고가 났을 때', '자주 묻는 질문'):
            with self.subTest(section=section):
                self.assertIn(section, raw)
        self.assertIn('https://dkdleljh.github.io/tools/jeonse-calc/', raw)
        self.assertIn('https://dkdleljh.github.io/guide/', raw)
        self.assertIn('https://dkdleljh.github.io/privacy/', raw)
        self.assertNotIn('example.com', raw)
        self.assertNotIn('출시 준비 중', raw)
        self.assertNotIn('출시 알림', raw)


if __name__ == '__main__':
    unittest.main()
