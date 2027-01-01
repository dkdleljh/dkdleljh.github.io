"""Playwright smoke tests for local web assets only. No SDK, ad or network calls."""

import json
import os
import re
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
paths = {"ko": "tools/freelance-tax-calc", "en": "en/tools/en-freelance"}


def run_browser_case(browser, k, directory):
    en = k == "en"

    def read(f):
        base = root / directory
        if f != "index.html":
            base /= "public/legacy" if k == "toss" else "assets"
        return (base / f).read_text()

    page = browser.new_page(
        viewport={"width": 375, "height": 850}, timezone_id="America/Los_Angeles"
    )
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def route(r):
        url = r.request.url.split("?")[0]
        if not url.startswith("https://local.test/"):
            return r.abort()
        f = url.split("/")[-1]
        if f == "index.html":
            src = re.sub(r"^---.*?---\n", "", read(f), flags=re.DOTALL)
            return r.fulfill(body=src, content_type="text/html; charset=utf-8")
        if f in ("style.css", "calc.js", "app.js"):
            return r.fulfill(
                body=read(f),
                content_type="text/css"
                if f.endswith(".css")
                else "application/javascript; charset=utf-8",
            )
        return r.abort()

    page.route("**/*", route)
    page.add_init_script("""window.clips=[]; window.slots=[];window.saved=[];
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>window.clips.push(t)}});
    window.ZenithTrack={calcComplete:(...x)=>window.slots.push(x)};
    window.ZenithAIT={capture:x=>window.saved.push(x)};
    if(!localStorage.getItem('zenith:en-freelance:v1'))localStorage.setItem('zenith:en-freelance:v1',JSON.stringify({invoice:1000000,custom:'retain',netWanted:978000}));""")
    page.clock.set_fixed_time("2026-12-31T15:01:00Z")
    page.goto("https://local.test/index.html")
    assert not errors, (k, errors)
    loc = page.locator

    def txt(s):
        return loc(s).inner_text()

    def has(s, v):
        assert v in txt(s), (s, v, txt(s), errors)

    def fill(s, v):
        loc(s).fill(str(v))

    def pick(s, v):
        loc(s).select_option(v)

    def key(a):
        return '[data-key="' + a + '"]'

    def box(a):
        return "#wt-book " + key(a)

    def tab(a):
        loc("#tab-" + a).click()

    def fits():
        dims = page.evaluate(
            """[document.documentElement.scrollWidth, innerWidth,...Array.from(document.querySelectorAll('.pay-box input,.pay-box select,.pay-audit')).filter(e=>e.offsetWidth).map(e=>e.getBoundingClientRect().right)]"""
        )
        assert max(dims[2:]) <= dims[1] + 1, (k, dims)
        assert dims[0] <= dims[1] + 1, (k, dims[:2])

    for block in loc('script[type="application/ld+json"]').all():
        json.loads(block.text_content())
    assert loc("#pay-date").input_value() == ("2026-12-31" if en else "2027-01-01")
    if en:
        has("#fr-invoice-verdict", "967,000")
    fill("#pay-date", "2026-12-31")
    if not en:
        fill("#wt-income", 1000000)
        fill("#wt-net-target", 978000)
        has("#wt-net", "967,000")
        has("#wt-reverse", "1,011,380")
    else:
        has("#fr-net-result", "1,011,380")
    fill("#pay-date", "2027-01-01")
    has("#pay-rate", "978,000")
    if en:
        has("#fr-invoice-verdict", "978,000")
        has("#fr-net-result", "1,000,000")
        tab("year")
    else:
        fill("#wt-income", 1000000)
        fill("#wt-net-target", 978000)
        has("#wt-net", "978,000")
        has("#wt-reverse", "1,000,000")
    gross = "#fr-income" if en else "#wt-income"
    fill(gross, 1000000)
    out = "#fre-withheld" if en else "#wt-withhold"
    for cat, amt in [
        ("insurance", "33,000"),
        ("athlete", "220,000"),
        ("excluded", "0"),
        ("general", "22,000"),
    ]:
        pick("#pay-kind", cat)
        has(out, amt)
    pick("#pay-kind", "review")
    assert not loc(
        "#panel-" + ("year" if en else "withholding") + " .results"
    ).is_visible()
    assert loc("#btn-copy" if en else "#wt-copy").is_disabled()
    pick("#pay-kind", "general")
    loc("#wt-book summary").click()
    fill(box("businessN"), 0)
    assert txt("#wt-error")
    fill(box("businessL"), 0)
    assert "22,000" not in txt(out)
    pick(box("mode"), "rows")
    r = "#wt-book .pay-row"
    fill(r + " " + key("gross"), 500000)
    assert txt("#wt-error")
    fill(r + " " + key("date"), "2026-12-31")
    loc("#wt-book [data-add]").click()
    fill(r + ":last-child " + key("gross"), 500000)
    assert not txt("#wt-error"), (txt("#wt-error"), errors)
    has(out, "27,500")
    for m in ["rowN", "rowL"]:
        fill(r + ":first-child " + key(m), 0)
    has(out, "11,000")
    fits()
    for width in [320, 412, 1280]:
        page.set_viewport_size({"width": width, "height": 850})
        fits()
    if en:
        fill(box("salary"), 50000000)
        for m in ["wageN", "wageL"]:
            fill(box(m), 0)
        has("#salary-result", "11,000")
        tab("invoice")
        assert (
            page.evaluate(
                "JSON.parse(localStorage.getItem('zenith:en-freelance:v1')).custom"
            )
            == "retain"
        )
    else:
        tab("sidejob")
        fill("#nj-side", 1000000)
        loc("#nj-book summary").click()
        for m in ["wageN", "wageL"]:
            fill("#nj-book " + key(m), 0)
        has("#nj-prepaid", "22,000")
        tab("compare")
        assert not txt("#vs-error")
        tab("withholding")
    loc("#btn-copy" if en else "#wt-copy").click()
    clip = page.evaluate("clips.at(-1)")
    assert "11,000" in clip and "2.2%" in clip, clip
    if k == "toss":
        assert page.evaluate(
            "slots.length>0 && slots.every(x=>x.length===1 && ['withholding','sidejob','compare'].includes(x[0]))"
        )
        assert page.evaluate(
            "saved.some(x=>x.slot==='withholding'&&x.metrics[0].value===11000)"
        )
    loc("#btn-reset" if en else "#wt-reset").click()
    assert loc(".pay-row").count() == 0 and not errors, (k, errors)
    if en:
        page.reload()
        assert loc("#pay-date").input_value() == ""
        assert loc("#btn-copy").is_disabled()
        assert (
            page.evaluate(
                "JSON.parse(localStorage.getItem('zenith:en-freelance:v1')).custom"
            )
            == "retain"
        )
        fill("#pay-date", "2027-01-01")
        assert not loc("#btn-copy").is_disabled()
    print(k, "UI, mixed entries, actual zero, copy, reset, layout passed", flush=True)
    page.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"), headless=True)
    for k, directory in paths.items():
        run_browser_case(browser, k, directory)
    browser.close()
