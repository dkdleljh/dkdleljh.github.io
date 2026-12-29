"""Offline coverage for the optional live channel check."""
from contextlib import redirect_stdout
from io import StringIO
from unittest import TestCase
from unittest.mock import patch
from urllib.robotparser import RobotFileParser

import check_public_channels as check


class ChannelTests(TestCase):
    def setUp(self):
        self.base = f"https://{check.BLOGS[0]}.tistory.com/"
        self.policy = RobotFileParser()
        self.policy.parse(["User-agent: *", "Disallow: /category/blocked"])
        self.enterContext(redirect_stdout(StringIO()))

    def test_canonical_and_relative_link(self):
        page = check.Page(self.base, '<link rel="alternate CANONICAL" href="/"><a href="tag">')
        self.assertEqual(page.canonical, self.base)
        self.assertEqual(page.links, {self.base + "tag"})

    def test_robots_directives(self):
        for content in ("NoIndex, follow", "none"):
            self.assertTrue(check.Page(self.base, f'<meta name="GoogleBot" content="{content}">').noindex)
        self.assertFalse(check.Page(self.base, '<meta name="robots" content="index, follow">').noindex)

    def test_canonical_classification(self):
        url = self.base + "category/news"
        for target, expected in [(url, "self"), (url + "/", "slash/encoding"),
                                 (url + "?sort=date", "query/fragment"), (self.base, "path:/"),
                                 (self.base + "entry/a", "entry slug"), (None, "missing"),
                                 ("https://example.org/", "different domain")]:
            self.assertEqual(check.relation(url, target), expected)

    def test_skip_nonlocal_disallowed_and_ambiguous_urls(self):
        rejected = ["category/blocked", "category/%2e%2e/admin", "tag", "category?q=test",
                    "category/abc#frag", "guestbook", "admin", "entry/a%3fb"]
        urls = [self.base + path for path in rejected] + ["https://example.org/1"]
        self.assertEqual(list(check.candidates(self.base, urls, self.policy, False)), [])

    def test_category_filter(self):
        urls = [self.base + route for route in ("1", "category/news", "entry/1")]
        self.assertEqual(list(check.candidates(self.base, urls, self.policy, True)), [urls[1]])
        self.assertEqual(list(check.candidates(self.base, urls, self.policy, False)), urls)

    def run_pages(self, text=None, home=None):
        base = check.BASE
        if home is None:
            home = ''.join(f'<a href="https://{name}.tistory.com/">x</a>' for name in check.BLOGS)
        xml = ('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
               f'<url><loc>{base}</loc></url><url><loc>{base}tools/</loc></url></urlset>')
        robots = "User-agent: *\nAllow: /\n" + "".join(f"Sitemap: {base}{s}\n" for s in check.MAPS)
        fixture = {base: home, base + "robots.txt": robots, base + "sitemap.xml": xml,
                   base + "sitemap-tools.xml": xml, base + "sitemap.txt": text or f"{base}\n{base}tools/\n"}
        with patch.object(check, "fetch", side_effect=lambda url, **kw: fixture[url]):
            check.pages()

    def test_live_sitemap_parity(self):
        self.run_pages()

    def test_duplicate_url(self):
        with self.assertRaisesRegex(ValueError, "duplicate"):
            self.run_pages(check.BASE + "\n" + check.BASE)

    def test_different_sitemaps(self):
        with self.assertRaisesRegex(ValueError, "differ"):
            self.run_pages("\n".join(check.BASE + s for s in ("", "tools/", "extra/")))

    def test_missing_published_link(self):
        with self.assertRaisesRegex(ValueError, "Missing published"):
            self.run_pages(home="<p>no links</p>")

    def test_homepage_noindex(self):
        with self.assertRaisesRegex(ValueError, "noindex"):
            self.run_pages(home='<meta name="robots" content="noindex">')

    def run_blog(self, response, limit=5):
        xml = "<urlset>" + "".join(f"<url><loc>{self.base}{i}</loc></url>" for i in range(5)) + "</urlset>"
        with patch.object(check, "policy", return_value=self.policy), \
                patch.object(check, "fetch", side_effect=[xml, "<html></html>"]), \
                patch.object(check, "get_status", return_value=response) as get:
            self.get = get
            check.blog(check.BLOGS[0], limit=limit)

    def test_throttle_stops_sampling(self):
        with self.assertRaisesRegex(ValueError, "listed pages"):
            self.run_blog((429, None, "text/plain", None))
        self.assertEqual(self.get.call_count, 1)

    def test_listed_noindex(self):
        with self.assertRaisesRegex(ValueError, "listed pages"):
            self.run_blog((200, '<meta name="robots" content="noindex">', "text/html", None))

    def test_sample_limit(self):
        self.run_blog((200, "<html></html>", "text/html", None), limit=2)
        self.assertEqual(self.get.call_count, 2)
