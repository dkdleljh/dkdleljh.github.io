#!/usr/bin/env python3
"""Submit dkdleljh.github.io URLs to IndexNow (Bing, Yandex, Seznam, Naver 등).

사용 예:
  python3 scripts/indexnow_submit.py                # sitemap.xml의 모든 공개 URL 제출
  python3 scripts/indexnow_submit.py --dry-run      # 제출 없이 URL 목록만 확인
  python3 scripts/indexnow_submit.py /tools/new-app/ https://dkdleljh.github.io/en/new-app/
                                                    # 새 페이지가 배포된 직후 그 URL만 제출
  python3 scripts/indexnow_submit.py --sitemap sitemap-tools.xml

주의:
- 제출 전에 키 파일(https://dkdleljh.github.io/<KEY>.txt)이 라이브여야 합니다.
  스크립트가 먼저 확인하고, 없으면 배포를 기다리라고 알립니다(--skip-key-check로 생략 가능).
- 같은 URL을 하루에 여러 번 보내도 되지만, 새 콘텐츠가 배포된 뒤 1회 보내는 것이 기본입니다.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from urllib.parse import urljoin, urlsplit
from xml.etree import ElementTree

HOST = "dkdleljh.github.io"
ORIGIN = f"https://{HOST}/"
KEY = "e0eebf0dec6f5cc6cf9911198698e120"
KEY_LOCATION = urljoin(ORIGIN, f"{KEY}.txt")
ENDPOINT = "https://api.indexnow.org/indexnow"
NS = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
MAX_URLS = 500  # 한 번에 보내는 상한(IndexNow 한도 10,000 이내, 실수 방지용)
EXCLUDE_PREFIXES = ("/wedding/",)  # 비공개 개인 화면


def fetch(url: str, timeout: int = 30) -> tuple[int, bytes, dict[str, str]]:
    request = urllib.request.Request(url, headers={"User-Agent": "zenith-indexnow/1.0"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.status, response.read(), dict(response.headers)


def sitemap_urls(name: str = "sitemap.xml") -> list[str]:
    status, body, _ = fetch(urljoin(ORIGIN, name))
    if status != 200:
        raise SystemExit(f"{name} 응답 {status}: URL 목록을 가져오지 못했습니다.")
    root = ElementTree.fromstring(body)
    urls = [loc.text.strip() for loc in root.findall("sm:url/sm:loc", NS) if loc.text]
    if name == "sitemap.xml":  # sitemap index 이면 하위 sitemap을 모두 읽는다
        children = [loc.text.strip() for loc in root.findall("sm:sitemap/sm:loc", NS) if loc.text]
        for child in children:
            if not child.startswith(ORIGIN):
                continue
            sub_status, sub_body, _ = fetch(child)
            if sub_status != 200:
                continue
            sub_root = ElementTree.fromstring(sub_body)
            urls += [loc.text.strip() for loc in sub_root.findall("sm:url/sm:loc", NS) if loc.text]
    return urls


def clean(urls: list[str]) -> list[str]:
    seen, out = set(), []
    for raw in urls:
        url = raw.strip()
        if not url:
            continue
        if not url.startswith(("http://", "https://")):
            url = urljoin(ORIGIN, url.lstrip("/"))
        parts = urlsplit(url)
        if parts.netloc != HOST:
            print(f"  건너뜀(다른 호스트): {url}")
            continue
        path = parts.path or "/"
        if any(path.startswith(prefix) for prefix in EXCLUDE_PREFIXES):
            print(f"  건너뜀(비공개 화면): {url}")
            continue
        url = f"{ORIGIN}{path.lstrip('/')}"
        if url in seen:
            continue
        seen.add(url)
        out.append(url)
    return out


def key_is_live() -> bool:
    try:
        status, body, _ = fetch(KEY_LOCATION)
    except urllib.error.HTTPError as error:
        print(f"키 파일 확인 실패: {KEY_LOCATION} → HTTP {error.code}")
        return False
    except urllib.error.URLError as error:
        print(f"키 파일 확인 실패(네트워크): {error.reason}")
        return False
    text = body.decode("utf-8", "replace").strip()
    ok = status == 200 and KEY in text
    print(f"키 파일 확인: {KEY_LOCATION} → HTTP {status}, 키 포함 {ok}")
    return ok


def submit(urls: list[str]) -> int:
    payload = json.dumps(
        {"host": HOST, "key": KEY, "keyLocation": KEY_LOCATION, "urlList": urls},
        ensure_ascii=False,
    ).encode("utf-8")
    request = urllib.request.Request(
        ENDPOINT,
        data=payload,
        headers={"Content-Type": "application/json; charset=utf-8", "User-Agent": "zenith-indexnow/1.0"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            status = response.status
            note = response.read().decode("utf-8", "replace").strip()
    except urllib.error.HTTPError as error:
        status = error.code
        note = error.read().decode("utf-8", "replace").strip()
    print(f"IndexNow 응답: HTTP {status}" + (f" · {note}" if note else ""))
    if status in (200, 202):
        print("제출 완료 — 검색엔진이 키를 확인한 뒤 크롤링합니다.(즉시 색인은 아닙니다)")
        return 0
    print("제출 실패 — 4xx는 키/호스트 불일치, 429는 요청 한도일 수 있습니다.")
    return 1


def main() -> int:
    parser = argparse.ArgumentParser(description="IndexNow에 dkdleljh.github.io URL을 제출합니다.")
    parser.add_argument("urls", nargs="*", help="제출할 URL(경로만 써도 됩니다). 없으면 sitemap에서 읽습니다.")
    parser.add_argument("--sitemap", default="sitemap.xml", help="URL을 읽을 sitemap (기본: sitemap.xml)")
    parser.add_argument("--dry-run", action="store_true", help="전송하지 않고 목록만 출력합니다.")
    parser.add_argument("--skip-key-check", action="store_true", help="키 파일 라이브 확인을 건너뜁니다.")
    args = parser.parse_args()

    urls = clean(args.urls) if args.urls else clean(sitemap_urls(args.sitemap))
    if not urls:
        print("제출할 URL이 없습니다.")
        return 1
    if len(urls) > MAX_URLS:
        print(f"URL이 {len(urls)}개입니다. {MAX_URLS}개 단위로 나눠 보내는 편이 안전합니다.")
    print(f"제출 대상 {len(urls)}개:")
    for url in urls:
        print(f"  {url}")
    if args.dry_run:
        print("--dry-run: 전송하지 않았습니다.")
        return 0
    if not args.skip_key_check and not key_is_live():
        print("배포 후 키 파일이 열리면 다시 실행하세요.")
        return 1
    status = 0
    for start in range(0, len(urls), MAX_URLS):
        status = submit(urls[start:start + MAX_URLS]) or status
        time.sleep(1)
    return status


if __name__ == "__main__":
    sys.exit(main())
