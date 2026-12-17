"""Check the actual Jekyll output before publishing GitHub Pages."""
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser
from xml.etree import ElementTree

BASE = "https://dkdleljh.github.io/"
NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
MAPS = ("sitemap.xml", "sitemap-tools.xml", "sitemap.txt")


def read_map(path):
    if path.suffix == ".txt":
        return path.read_text(encoding="utf-8").splitlines()
    root = ElementTree.parse(path).getroot()
    if root.tag != NS + "urlset":
        raise ValueError(f"{path}: invalid XML root or namespace")
    urls = []
    for item in root:
        if item.tag != NS + "url" or len(item.findall(NS + "loc")) != 1:
            raise ValueError(f"{path}: expected one loc per url")
        urls.append(item.findtext(NS + "loc"))
    return urls


def validate(site):
    robots = RobotFileParser()
    robots.parse((site / "robots.txt").read_text(encoding="utf-8").splitlines())
    declared = set(robots.site_maps() or [])
    expected = None
    for name in MAPS:
        path = site / name
        if BASE + name not in declared or not robots.can_fetch("Googlebot", BASE + name):
            raise ValueError(f"{name}: missing or blocked in robots.txt")
        entries = read_map(path)
        urls = set(entries)
        if not entries or len(entries) != len(urls) or len(entries) > 50000:
            raise ValueError(f"{name}: empty, duplicate or excessive URL list")
        if path.stat().st_size > 50 * 1024 * 1024:
            raise ValueError(f"{name}: file too large")
        for url in urls:
            if not url.startswith(BASE) or re.search(r"[\s#?]", url):
                raise ValueError(f"{name}: unexpected URL {url!r}")
            route = urlsplit(url).path
            if (not robots.can_fetch("Googlebot", url)
                    or re.fullmatch(r"/(?:google|naver)[0-9a-f]+\.html", route)
                    or route.startswith("/wedding/")):
                raise ValueError(f"{name}: excluded page {url}")
            file = site / route[1:]
            if route.endswith("/"):
                file = file / "index.html"
            if not file.is_file():
                raise ValueError(f"{name}: missing page for {url}")
        if not {BASE, BASE + "tools/"} <= urls:
            raise ValueError(f"{name}: missing home or tools page")
        if expected is not None and expected != urls:
            raise ValueError(f"{name}: URL mismatch {sorted(expected ^ urls)}")
        expected = urls
        print(f"{name}: {len(urls)} unique URLs OK")


if __name__ == "__main__":
    validate(Path(sys.argv[1]))
