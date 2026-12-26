from playwright.sync_api import sync_playwright
from pathlib import Path
import os
import re
from urllib.parse import urlsplit

# Optional: install Playwright and its Chromium browser, then run this script.
root = Path(__file__).resolve().parents[1]
origin = "http://127.0.0.1:8819"

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for width in [360, 1280, 320, 768]:
        c = b.new_context(
            viewport={"width": width, "height": 820},
            permissions=["clipboard-read", "clipboard-write"],
        )
        p = c.new_page()
        p.set_default_timeout(3000)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))

        def route(r):
            if not r.request.url.startswith(origin + "/"):
                return r.abort()
            path = (root / urlsplit(r.request.url).path.lstrip("/")).resolve()
            if not path.is_relative_to(root):
                return r.abort()
            if r.request.resource_type == "document":
                return r.fulfill(
                    content_type="text/html; charset=utf-8",
                    body=(path / "index.html").read_text().split("---", 2)[2],
                )
            return r.fulfill(path=path)

        p.route("**/*", route)
        p.goto(origin + "/tools/year-end-tax-calc/")

        def text(id):
            return p.locator("#" + id).inner_text()

        def fill(id, v):
            p.locator("#" + id).fill(str(v))

        def click(id):
            p.locator("#" + id).click()

        def screen(tab):
            assert not errors, errors
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
            assert p.evaluate(
                """[...document.querySelectorAll(".tabs,.table-wrap")].every(
       el=>el.scrollWidth<=el.clientWidth+1)"""
            ), (tab, width)
            print(width, tab, "OK")
            assert not re.search(
                "NaN|undefined|Infinity", p.locator("body").inner_text()
            )

        assert p.locator("#cd-results").is_hidden(), errors
        click("sample")
        screen("card")
        assert text("cd-deduction") == "2,835,000원"
        click("cd-copy")
        assert "2,835,000원" in p.evaluate("navigator.clipboard.readText()")
        click("tab-sim")
        screen("sim")
        click("clear")
        fill("pf-gross", 80000000)
        assert text("sm-refund") == "기납부 입력"
        fill("sim-paid", 0)
        assert "8,183,774원 추가납부" in text("sm-refund")
        fill("sim-paid", 8183774)
        assert "차액 없음" in text("sm-refund")
        fill("sim-paid", 8183775)
        assert "+1원 환급" == text("sm-refund")
        fill("sim-school", "4000000 1,500,000")
        fill("sim-college", "11000000")
        assert "13,500,000원" in text("sm-credit-table")
        fill("sim-school", "2만원")
        assert p.locator("#sm-results").is_hidden()
        assert not p.locator("#sm-copy-text").input_value()
        fill("sim-school", "")
        fill("sim-children", 2)
        assert "기본공제" in text("sm-error")
        fill("sim-dependents", 2)
        fill("sim-social", 0)
        fill("sim-national", 0)
        fill("sim-college", "")
        assert "표준세액공제 적용" in text("sm-note")
        click("sm-copy")
        assert "표준세액공제" in p.evaluate("navigator.clipboard.readText()")
        click("tab-card")
        fill("card-credit", 20000000)
        assert "동일" in text("cd-verdict")
        fill("card-culture", 1000000)
        assert p.locator("#cd-results").is_hidden()
        fill("card-culture-debit", 0)
        assert text("cd-deduction") == "150,000원"
        fill("card-culture-debit", 500000)
        assert text("cd-deduction") == "225,000원"
        fill("card-culture-debit", 1000001)
        assert p.locator("#cd-results").is_hidden()
        fill("pf-gross", 70000000)
        assert p.locator("#culture-split").is_hidden()
        assert text("cd-deduction") == "675,000원"
        fill("pf-gross", 0)
        assert p.locator("#cd-results").is_hidden()
        fill("pf-gross", 40000000)
        fill("card-culture", "")
        fill("card-credit", 9950000)
        assert "20,000원" in text("cd-marginal") and "추가해도 공제 0원" not in text(
            "cd-marginal"
        )
        fill("card-credit", -1)
        assert p.locator("#cd-results").is_hidden()
        fill("card-credit", 10000001)
        assert p.locator("#cd-results").is_visible()
        click("tab-guide")
        screen("guide")
        click("chk-1")
        p.reload()
        assert "1 / 12" in text("chk-progress"), text("chk-progress")
        click("chk-reset")
        assert "0 / 12" in text("chk-progress")
        p.evaluate('location.hash="card"')
        p.wait_for_selector("#panel-card")
        p.locator("#tab-card").press("ArrowRight")
        assert p.locator("#panel-sim").is_visible()
        assert not errors, errors
        c.close()
    b.close()
