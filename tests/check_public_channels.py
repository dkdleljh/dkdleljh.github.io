"""Smoke tests for the homepage's published Zenith channels. No login or writes."""
from collections import Counter
import argparse
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
import re
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import unquote, urljoin, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request
from urllib.robotparser import RobotFileParser
from xml.etree import ElementTree as ET
from validate_sitemaps import BASE, MAPS, read_map

AGENT = "ZenithChannelCheck"
BLOGS = ("byzenith", "healthbyzenith", "insurebyzenith", "storybyzenith", "tripbyzenith")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class Page(HTMLParser):
    def __init__(self, base, html):
        super().__init__()
        self.base = base
        self.canonical = None
        self.links = set()
        self.noindex = False
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        href = info.get("href")
        if tag == "a" and href:
            self.links.add(urljoin(self.base, href))
        if tag == "link" and "canonical" in (info.get("rel") or "").lower().split() and href:
            self.canonical = urljoin(self.base, href)
        if tag == "meta" and (info.get("name") or "").lower() in ("robots", "googlebot"):
            directives = re.split(r"[,\s]+", (info.get("content") or "").lower())
            self.noindex |= bool({"noindex", "none"}.intersection(directives))


def get_status(url):
    time.sleep(0.45)
    try:
        response = build_opener(NoRedirect()).open(
            Request(url, headers={"User-Agent": AGENT + "/1.0 (+" + BASE + ")"}), timeout=12)
    except HTTPError as exc:
        response = exc
    with response as resp:
        kind = resp.headers.get_content_type()
        location = resp.headers.get("Location")
        redirect = urljoin(url, location) if location else None
        if resp.status != 200:
            return resp.status, None, kind, redirect
        body = resp.read(2_000_001)
        if len(body) > 2_000_000:
            raise ValueError("Response exceeds check limit")
        return resp.status, body.decode("utf-8-sig"), kind, None


def fetch(url, *, html_only=False):
    status, html, kind, _ = get_status(url)
    print(urlsplit(url).path, status, kind)
    if html_only and kind != "text/html":
        raise ValueError("Expected HTML")
    return html


def policy(base):
    raw = fetch(base + "robots.txt")
    if raw is None:
        raise ValueError("No robots policy available")
    rp = RobotFileParser()
    rp.parse(raw.splitlines())
    return rp


def pages():
    print("GitHub Pages")
    rp = policy(BASE)
    if not rp.can_fetch(AGENT, BASE) or not rp.can_fetch("Googlebot", BASE):
        raise ValueError("Homepage blocked")
    home = Page(BASE, fetch(BASE, html_only=True) or "")
    if home.noindex:
        raise ValueError("Homepage marked noindex")
    for label in BLOGS:
        if f"https://{label}.tistory.com/" not in home.links:
            raise ValueError(f"Missing published link to {label}")
    print("Published blog links", len(BLOGS))
    expected = None
    with tempfile.TemporaryDirectory() as directory:
        for name in MAPS:
            url = BASE + name
            if (not rp.can_fetch(AGENT, url) or not rp.can_fetch("Googlebot", url)
                    or url not in (rp.site_maps() or [])):
                raise ValueError("Unlisted or disallowed sitemap")
            result = fetch(url)
            if not result:
                raise ValueError("Empty or unavailable sitemap")
            path = Path(directory) / name
            path.write_text(result, encoding="utf-8")
            entries = read_map(path)
            if not entries or len(entries) != len(set(entries)):
                raise ValueError("Empty or duplicate entries")
            if not {BASE, BASE + "tools/"} <= set(entries):
                raise ValueError("Missing homepage or tools")
            for entry in entries:
                if (not entry or not entry.startswith(BASE) or re.search(r"[\s?#]", entry)
                        or not rp.can_fetch("Googlebot", entry)):
                    raise ValueError(f"Invalid or blocked entry in {name}")
            if expected is not None and expected != set(entries):
                raise ValueError("Sitemap entries differ")
            expected = set(entries)
            print(name, len(entries), "unique URLs")


def relation(url, dest):
    if not dest:
        return "missing"
    source, target = urlsplit(url), urlsplit(dest)
    if source.hostname != target.hostname:
        return "different domain"
    if source.netloc != target.netloc:
        return "different authority"
    if source.scheme != target.scheme:
        return "different scheme"
    if url == dest:
        return "self"
    if unquote(source.path).rstrip("/") == unquote(target.path).rstrip("/"):
        return "query/fragment" if source.query != target.query or target.fragment else "slash/encoding"
    if target.path.startswith("/m/"):
        return "mobile"
    if target.path.startswith("/entry/"):
        return "entry slug"
    if target.path in ("/", "", "/tag", "/tag/") or re.fullmatch(r"/[0-9]+", target.path):
        return "path:" + (target.path or "/")
    return "other path"


def candidates(base, urls, rp, categories):
    # Never follow an external destination, a control path or a robots exclusion.
    for url in sorted(urls):
        if not url.startswith(base) or re.search(r"[\s?#]", url):
            continue
        path = urlsplit(url).path
        if not re.fullmatch(r"/(?:[0-9]+|(?:category|entry|pages|notice)(?:/[^?#]*)?)", path):
            continue
        decoded = unquote(path)
        if (".." in decoded.split("/") or re.search(r"[\x00-\x1f\\?#]", decoded)
                or (categories and not path.startswith("/category"))):
            continue
        if rp.can_fetch(AGENT, url) and rp.can_fetch("Googlebot", url):
            yield url


def blog(label, categories=False, limit=100):
    base = "https://" + label + ".tistory.com/"
    print(label)
    rp = policy(base)
    sitemap = base + "sitemap.xml"
    target = base + "tag"
    print("Googlebot policy: sitemap", rp.can_fetch("Googlebot", sitemap),
          "tag", rp.can_fetch("Googlebot", target))
    if not rp.can_fetch(AGENT, sitemap):
        raise ValueError("Sitemap disallowed for channel check")
    raw = fetch(sitemap)
    if not raw:
        raise ValueError("Sitemap unavailable")
    root = ET.fromstring(raw)
    urls = {e.text for e in root.findall("./{*}url/{*}loc") if e.text}
    if not urls:
        raise ValueError("No URLs")
    print("URL count", len(urls), "tag listed", target in urls)
    blocked = Counter()
    for url in urls:
        if url.startswith(base) and not rp.can_fetch("Googlebot", url):
            route = urlsplit(url).path.split("/")[1]
            blocked[route if route in ("tag", "guestbook", "category", "notice", "m", "search")
                    else "other"] += 1
    print("Policy conflicts by route", dict(blocked))
    problems = []
    for url in (base, target):
        if url == target and url not in urls:
            continue
        if not rp.can_fetch(AGENT, url):
            print("Skipped by robots policy", urlsplit(url).path)
            continue
        html = fetch(url, html_only=True)
        if not html:
            problems.append(urlsplit(url).path)
            continue
        page = Page(url, html)
        print(label, urlsplit(url).path, "canonical", relation(url, page.canonical),
              "noindex", page.noindex,
              "tag link", target in page.links,
              "tag detail links", sum(a.startswith(target + "/") for a in page.links))
        if page.noindex and url in urls:
            problems.append(urlsplit(url).path)
    results, canonicals, failures = Counter(), Counter(), []
    for url in candidates(base, urls, rp, categories):
        if sum(results.values()) >= limit:
            break
        route = urlsplit(url).path
        path_id = route if re.fullmatch(r"/[0-9]+", route) else route.split("/")[1]
        try:
            code, html, kind, dest = get_status(url)
        except (OSError, ValueError):
            results["unconfirmed"] += 1
            failures.append((path_id, "unconfirmed"))
            continue
        results[code] += 1
        if code != 200 or kind != "text/html":
            failures.append((path_id, code, relation(url, dest)))
            if code == 429 or code >= 500 or results[403] >= 2:
                break
            continue
        page = Page(url, html)
        report = relation(url, page.canonical)
        group = "category" if route.startswith("/category") else "article or page"
        variant = "home" if report == "path:/" else report.split(":")[0]
        canonicals[group + " -> " + variant] += 1
        if page.noindex:
            failures.append((path_id, "noindex"))
    print(label, "checked", dict(results), "canonical", dict(canonicals), "issues", failures[:25])
    if failures:
        problems.append("listed pages")
    if problems:
        raise ValueError("Review " + ", ".join(problems))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    scope = parser.add_mutually_exclusive_group()
    scope.add_argument("--site-only", action="store_true", help="Skip external blogs")
    scope.add_argument("--categories", action="store_true", help="Limit blog samples to categories")
    parser.add_argument("--limit", type=int, default=100, help="Maximum sample per blog (1-100)")
    args = parser.parse_args()
    if not 1 <= args.limit <= 100:
        parser.error("--limit must be between 1 and 100")
    pages()
    if args.site_only:
        raise SystemExit(0)
    failures = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = {label: pool.submit(blog, label, args.categories, args.limit) for label in BLOGS}
        for label, job in jobs.items():
            try:
                job.result()
            except Exception as exc:
                print(label, type(exc).__name__, str(exc) if type(exc) is ValueError else "")
                failures.append(label)
    if failures:
        raise SystemExit("Review: " + ", ".join(failures))
