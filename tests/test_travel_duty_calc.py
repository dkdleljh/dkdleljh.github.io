"""24호 해외여행 면세 한도 · 환율·카드 수수료 계산기 — 계산 엔진 회귀 테스트."""
import json
import unittest
from pathlib import Path

from travel_duty_js import Context, JSException

ROOT = Path(__file__).resolve().parents[1]
TOOL = ROOT / "tools" / "travel-duty-calc"

CTX = Context()
CTX.eval((TOOL / "assets" / "calc.js").read_text(encoding="utf-8"))
CTX.eval("var __T = TravelDutyCalc;")


def call(expr):
    return json.loads(CTX.eval("JSON.stringify(__T." + expr + ")"))


def src(obj):
    return json.dumps(obj, ensure_ascii=False)


def duty(**kw):
    o = {"usdKrw": 1330, "adult": True, "items": [], "alcohol": {}, "tobacco": {}, "perfume": {}}
    o.update(kw)
    return call("dutyFreeCalc(%s)" % src(o))


class ConstantTests(unittest.TestCase):
    def test_basis_official_values(self):
        b = call("BASIS")
        self.assertEqual(b["freeAllowanceUsd"], 800)
        self.assertEqual(b["alcoholLimitMl"], 2000)
        self.assertEqual(b["alcoholLimitUsd"], 400)
        self.assertEqual(b["perfumeLimitMl"], 100)
        self.assertEqual(b["tobaccoLimits"], {"cigarette": 200, "heated": 200, "liquid": 20})
        self.assertEqual(b["autoDiscountRate"], 0.30)
        self.assertEqual(b["autoDiscountCapKrw"], 200000)
        self.assertEqual(b["undeclaredPenaltyRate"], 0.40)
        self.assertEqual(b["repeatPenaltyRate"], 0.60)
        self.assertEqual(b["adultAge"], 19)
        self.assertEqual(b["referenceDate"], "2026-12-31")
        self.assertEqual(b["tobaccoDutyRate"], 0.40)

    def test_general_categories_rates(self):
        cats = {c["id"]: c for c in call("GENERAL_CATEGORIES")}
        self.assertEqual(cats["general"]["rate"], 0.15)
        self.assertEqual(cats["clothing"]["rate"], 0.18)
        self.assertEqual(cats["fur"]["rate"], 0.19)
        self.assertEqual(cats["antler"]["rate"], 0.21)
        self.assertEqual(cats["amusement"]["rate"], 0.47)
        self.assertEqual(cats["luxury"]["thresholdKrw"], 1923000)
        self.assertEqual(cats["luxury"]["baseKrw"], 288450)
        self.assertEqual(cats["luxury"]["rate"], 0.45)
        self.assertEqual(cats["jewelry"]["thresholdKrw"], 4808000)
        self.assertEqual(cats["jewelry"]["baseKrw"], 721200)
        self.assertEqual(cats["jewelry"]["rate"], 0.45)

    def test_alcohol_kinds_rates(self):
        kinds = {k["id"]: k for k in call("ALCOHOL_KINDS")}
        self.assertEqual(kinds["whisky"]["dutyRate"], 0.20)
        self.assertEqual(kinds["whisky"]["exciseRate"], 0.72)
        self.assertEqual(kinds["whisky"]["eduRate"], 0.30)
        self.assertEqual(kinds["brandy"]["dutyRate"], 0.15)
        self.assertEqual(kinds["wine"]["exciseRate"], 0.30)
        self.assertEqual(kinds["wine"]["eduRate"], 0.10)
        self.assertEqual(kinds["beer"]["specificPerL"], 885.7)

    def test_tobacco_kinds(self):
        k = {x["id"]: x for x in call("TOBACCO_KINDS")}
        self.assertEqual(k["cigarette"]["limit"], 200)
        self.assertEqual(k["cigarette"]["excise"], 594)
        self.assertEqual(k["cigarette"]["tobaccoTax"], 1007)
        self.assertEqual(k["heated"]["excise"], 529)
        self.assertEqual(k["heated"]["tobaccoTax"], 897)
        self.assertEqual(k["liquid"]["limit"], 20)
        self.assertEqual(k["liquid"]["excise"], 370)
        self.assertEqual(k["liquid"]["tobaccoTax"], 628)

    def test_currencies_and_data(self):
        cur = call("CURRENCIES")
        for code in ("JPY", "USD", "EUR", "THB", "VND", "TWD", "CNY", "HKD", "SGD", "GBP", "AUD"):
            self.assertIn(code, cur)
        self.assertEqual(cur["JPY"]["unit"], 100)
        self.assertIsNone(cur["JPY"]["rateKrw"])
        self.assertTrue(all(x["rateKrw"] is None for x in cur.values()))
        self.assertEqual(cur["VND"]["unit"], 100)
        self.assertIsNone(call("RATE_DATE"))
        self.assertGreaterEqual(len(call("COUNTRIES")), 12)
        self.assertEqual(len(call("CHECKLIST")), 18)
        groups = sorted(set(c["group"] for c in call("CHECKLIST")))
        self.assertEqual(groups, ["공항·면세점", "입국 전", "입국 후", "출국 전"])


class FormatTests(unittest.TestCase):
    def test_formats(self):
        self.assertEqual(call("formatWon(1234567)"), "1,234,567원")
        self.assertEqual(call("formatWon(-5000)"), "-5,000원")
        self.assertEqual(call("formatNumber(0)"), "0")
        self.assertEqual(call("formatUsd(800)"), "$800.00")
        self.assertEqual(call("formatUsd(1234.5)"), "$1,234.50")
        self.assertEqual(call("formatPercent(0.15)"), "15%")
        self.assertEqual(call("formatPercent(0.1125)"), "11.25%")
        self.assertEqual(call("formatPercent(0.003, 2)"), "0.3%")


class GeneralCalcTests(unittest.TestCase):
    def test_within_800_exempt(self):
        g = call("generalCalc(%s, 1330)" % src([{"category": "general", "priceUsd": 400, "qty": 1}]))
        self.assertTrue(g["exempt"])
        self.assertEqual(g["taxKrw"], 0)
        self.assertEqual(g["remainingAllowanceUsd"], 400)

    def test_exactly_800_exempt(self):
        g = call("generalCalc(%s, 1330)" % src([{"category": "clothing", "priceUsd": 400, "qty": 2}]))
        self.assertTrue(g["exempt"])
        self.assertEqual(g["taxKrw"], 0)

    def test_high_rate_first_allocation(self):
        g = call("generalCalc(%s, 1330)" % src([
            {"category": "clothing", "priceUsd": 400, "qty": 1},
            {"category": "general", "priceUsd": 450, "qty": 1},
        ]))
        self.assertEqual(g["totalUsd"], 850)
        self.assertEqual(g["taxableUsd"], 50)
        self.assertAlmostEqual(g["taxKrw"], 50 * 1330 * 0.15)
        items = {i["category"]: i for i in g["items"]}
        self.assertEqual(items["clothing"]["taxableUsd"], 0)
        self.assertEqual(items["general"]["taxableUsd"], 50)

    def test_general_only_over_800(self):
        g = call("generalCalc(%s, 1330)" % src([{"category": "general", "priceUsd": 1000, "qty": 1}]))
        self.assertAlmostEqual(g["taxKrw"], 200 * 1330 * 0.15)

    def test_clothing_18_percent(self):
        g = call("generalCalc(%s, 1330)" % src([{"category": "clothing", "priceUsd": 1000, "qty": 1}]))
        self.assertAlmostEqual(g["taxKrw"], 200 * 1330 * 0.18)

    def test_fur_and_antler_and_amusement(self):
        for cat, rate in (("fur", 0.19), ("antler", 0.21), ("amusement", 0.47)):
            g = call("generalCalc(%s, 1330)" % src([{"category": cat, "priceUsd": 900, "qty": 1}]))
            self.assertAlmostEqual(g["taxKrw"], 100 * 1330 * rate, msg=cat)

    def test_luxury_tier_below_threshold(self):
        # $2,000 - $800 = $1,200 -> 1,596,000원 <= 1,923,000원 -> 15%
        g = call("generalCalc(%s, 1330)" % src([{"category": "luxury", "priceUsd": 2000, "qty": 1}]))
        self.assertAlmostEqual(g["taxKrw"], 1200 * 1330 * 0.15)

    def test_luxury_tier_above_threshold(self):
        # $3,000 - $800 = $2,200 -> 2,926,000원 -> 288,450 + (2,926,000-1,923,000)*0.45
        g = call("generalCalc(%s, 1330)" % src([{"category": "luxury", "priceUsd": 3000, "qty": 1}]))
        expected = 288450 + (2200 * 1330 - 1923000) * 0.45
        self.assertAlmostEqual(g["taxKrw"], expected)

    def test_jewelry_tier_above_threshold(self):
        # $5,000 - $800 = $4,200 -> 5,586,000원 -> 721,200 + (5,586,000-4,808,000)*0.45
        g = call("generalCalc(%s, 1330)" % src([{"category": "jewelry", "priceUsd": 5000, "qty": 1}]))
        expected = 721200 + (4200 * 1330 - 4808000) * 0.45
        self.assertAlmostEqual(g["taxKrw"], expected)

    def test_quantity_and_empty_rows(self):
        with self.assertRaisesRegex(JSException, 'RangeError'):
            call('generalCalc([{"category":"general","priceUsd":100,"qty":0}],1330)')
        g = call("generalCalc(%s, 1330)" % src([
            {"category": "general", "priceUsd": 100, "qty": 10},

        ]))
        self.assertEqual(g["totalUsd"], 1000)
        self.assertEqual(len(g["items"]), 1)
        self.assertAlmostEqual(g["taxKrw"], 200 * 1330 * 0.15)

    def test_empty(self):
        g = call("generalCalc([], 1330)")
        self.assertEqual(g["totalUsd"], 0)
        self.assertEqual(g["taxKrw"], 0)
        self.assertTrue(g["exempt"])


class AlcoholCalcTests(unittest.TestCase):
    def test_one_bottle_within_limit(self):
        a = call("alcoholCalc(%s, 1330, true)" % src({"kind": "whisky", "mlPerBottle": 700, "priceUsd": 300, "bottles": 1}))
        self.assertTrue(a["exempt"])
        self.assertEqual(a["taxKrw"], 0)
        self.assertEqual(a["freeBottles"], 1)

    def test_three_bottles_over_2l(self):
        a = call("alcoholCalc(%s, 1330, true)" % src({"kind": "whisky", "mlPerBottle": 700, "priceUsd": 180, "bottles": 3}))
        self.assertEqual(a["freeBottles"], 2)
        self.assertEqual(a["taxableBottles"], 1)
        self.assertEqual(a["taxableUsd"], 180)
        self.assertTrue(a["limitBroken"])
        self.assertAlmostEqual(a["duty"], 180 * 1330 * 0.20)
        self.assertAlmostEqual(a["taxKrw"], 372391.488, places=2)

    def test_price_over_400(self):
        a = call("alcoholCalc(%s, 1330, true)" % src({"kind": "wine", "mlPerBottle": 750, "priceUsd": 500, "bottles": 1}))
        self.assertEqual(a["freeBottles"], 0)
        self.assertEqual(a["taxableBottles"], 1)
        self.assertAlmostEqual(a["duty"], 500 * 1330 * 0.15)
        self.assertAlmostEqual(a["taxKrw"], 453829.25, places=2)

    def test_beer_specific_excise(self):
        a = call("alcoholCalc(%s, 1330, true)" % src({"kind": "beer", "mlPerBottle": 1000, "priceUsd": 20, "bottles": 3}))
        self.assertEqual(a["freeBottles"], 2)
        self.assertEqual(a["taxableBottles"], 1)
        self.assertAlmostEqual(a["duty"], 20 * 1330 * 0.30)
        self.assertAlmostEqual(a["excise"], 885.7)
        self.assertAlmostEqual(a["edu"], 885.7 * 0.30)

    def test_minor_no_alcohol_exemption(self):
        a = call("alcoholCalc(%s, 1330, false)" % src({"kind": "whisky", "mlPerBottle": 700, "priceUsd": 300, "bottles": 1}))
        self.assertEqual(a["freeBottles"], 0)
        self.assertEqual(a["taxableBottles"], 1)
        self.assertTrue(a["adultBlocked"])

    def test_zero(self):
        a = call("alcoholCalc(%s, 1330, true)" % src({"kind": "whisky", "mlPerBottle": 700, "priceUsd": 300, "bottles": 0}))
        self.assertEqual(a["bottles"], 0)
        self.assertEqual(a["taxKrw"], 0)


class TobaccoCalcTests(unittest.TestCase):
    def test_cigarette_200_free(self):
        t = call("tobaccoCalc(%s, 1330, true)" % src({"kind": "cigarette", "count": 200, "priceUsd": 35}))
        self.assertTrue(t["exempt"])
        self.assertEqual(t["taxKrw"], 0)

    def test_cigarette_400_one_carton_taxed(self):
        t = call("tobaccoCalc(%s, 1330, true)" % src({"kind": "cigarette", "count": 400, "priceUsd": 70}))
        self.assertEqual(t["freeCount"], 200)
        self.assertEqual(t["taxableCount"], 200)
        self.assertAlmostEqual(t["duty"], 35 * 1330 * 0.40)
        self.assertAlmostEqual(t["excise"], 5940)
        self.assertAlmostEqual(t["tobaccoTax"], 10070)
        self.assertAlmostEqual(t["localEdu"], 10070 * 0.4399)
        self.assertAlmostEqual(t["vat"], (35 * 1330 + 18620 + 5940) * 0.10)
        self.assertAlmostEqual(t["taxKrw"], 46170.793, places=2)

    def test_heated_stick(self):
        t = call("tobaccoCalc(%s, 1330, true)" % src({"kind": "heated", "count": 400, "priceUsd": 80}))
        self.assertEqual(t["taxableCount"], 200)
        self.assertAlmostEqual(t["excise"], 5290)
        self.assertAlmostEqual(t["tobaccoTax"], 8970)
        self.assertAlmostEqual(t["taxKrw"], 47462.903, places=2)

    def test_liquid_40ml(self):
        t = call("tobaccoCalc(%s, 1330, true)" % src({"kind": "liquid", "nicotinePct": 0.8, "synthetic": False, "count": 40, "priceUsd": 30}))
        self.assertEqual(t["freeCount"], 20)
        self.assertEqual(t["taxableCount"], 20)
        self.assertAlmostEqual(t["excise"], 7400)
        self.assertAlmostEqual(t["tobaccoTax"], 12560)

    def test_minor_tobacco_all_taxed(self):
        t = call("tobaccoCalc(%s, 1330, false)" % src({"kind": "cigarette", "count": 200, "priceUsd": 35}))
        self.assertEqual(t["freeCount"], 0)
        self.assertEqual(t["taxableCount"], 200)
        self.assertTrue(t["adultBlocked"])


class PerfumeCalcTests(unittest.TestCase):
    def test_100ml_exempt(self):
        p = call("perfumeCalc(%s, 1330)" % src({"mlPerBottle": 100, "priceUsd": 200, "bottles": 1}))
        self.assertTrue(p["exempt"])
        self.assertEqual(p["taxKrw"], 0)

    def test_over_100ml_full_price_taxed(self):
        p = call("perfumeCalc(%s, 1330)" % src({"mlPerBottle": 150, "priceUsd": 200, "bottles": 1}))
        self.assertFalse(p["exempt"])
        self.assertEqual(p["taxableUsd"], 200)
        self.assertAlmostEqual(p["taxKrw"], 200 * 1330 * 0.15)


class DutyFreeCalcTests(unittest.TestCase):
    def test_default_scenario(self):
        r = duty(
            items=[{"category": "clothing", "name": "의류·신발", "priceUsd": 400, "qty": 1},
                   {"category": "general", "name": "화장품·잡화", "priceUsd": 450, "qty": 1}],
            alcohol={"kind": "whisky", "mlPerBottle": 700, "priceUsd": 300, "bottles": 1},
            perfume={"mlPerBottle": 50, "priceUsd": 80, "bottles": 1},
        )
        self.assertEqual(r["taxBefore"], 9975)
        self.assertEqual(r["discount"], 2993)
        self.assertEqual(r["declared"], 6982)
        self.assertEqual(r["undeclared"], 13965)
        self.assertEqual(r["repeat"], 15960)
        self.assertEqual(r["penaltyAvoided"], 6983)
        self.assertFalse(r["qualifies"])
        self.assertIn("6,982원", r["headline"])

    def test_everything_within_limit(self):
        r = duty(
            items=[{"category": "general", "priceUsd": 500, "qty": 1}],
            alcohol={"kind": "wine", "mlPerBottle": 750, "priceUsd": 100, "bottles": 1},
            perfume={"mlPerBottle": 100, "priceUsd": 150, "bottles": 1},
        )
        self.assertTrue(r["qualifies"])
        self.assertEqual(r["taxBefore"], 0)
        self.assertEqual(r["discount"], 0)
        self.assertEqual(r["declared"], 0)
        self.assertEqual(r["headline"], "면세 한도 이내")

    def test_discount_cap_200k(self):
        r = duty(
            items=[{"category": "luxury", "priceUsd": 5000, "qty": 1},
                   {"category": "clothing", "priceUsd": 400, "qty": 1}],
            alcohol={"kind": "whisky", "mlPerBottle": 700, "priceUsd": 180, "bottles": 3},
            tobacco={"kind": "cigarette", "count": 400, "priceUsd": 70},
            perfume={"mlPerBottle": 150, "priceUsd": 200, "bottles": 1},
        )
        self.assertEqual(r["taxBefore"], 2491022)
        self.assertEqual(r["discount"], 200000)
        self.assertEqual(r["declared"], 2291022)
        self.assertEqual(r["undeclared"], 3487431)
        self.assertEqual(r["repeat"], 3985635)
        self.assertGreaterEqual(len(r["warnings"]), 4)

    def test_minor_warning(self):
        r = duty(adult=False, alcohol={"kind": "whisky", "mlPerBottle": 700, "priceUsd": 300, "bottles": 1})
        self.assertTrue(any("19세 미만" in w for w in r["warnings"]))
        self.assertGreater(r["taxBefore"], 0)

    def test_empty_everything(self):
        r = duty()
        self.assertEqual(r["taxBefore"], 0)
        self.assertTrue(r["qualifies"])

    def test_perfume_only_over(self):
        r = duty(perfume={"mlPerBottle": 150, "priceUsd": 200, "bottles": 1})
        self.assertEqual(r["taxBefore"], 39900)
        # 감면 = 간이세액 39,900의 30% = 11,970
        self.assertEqual(r["discount"], 11970)
        self.assertEqual(r["declared"], 27930)


class FxCompareTests(unittest.TestCase):
    def test_default_jpy(self):
        r = call("fxCompare(%s)" % src({"currency": "JPY", "amount": 100000, "rateKrw": 818.35}))
        self.assertEqual(r["unit"], 100)
        self.assertAlmostEqual(r["baseKrw"], 818350)
        self.assertEqual(r["best"]["key"], "travel")
        self.assertAlmostEqual(r["best"]["krw"], 818350)
        m = {x["key"]: x for x in r["methods"]}
        self.assertAlmostEqual(m["cash"]["feePct"], 0.75)
        self.assertAlmostEqual(m["card"]["feePct"], 1.1)
        self.assertAlmostEqual(m["dcc"]["feePct"], 3.0)
        self.assertAlmostEqual(r["dccLoss"], 24551)
        self.assertIn("818,350원", r["headline"])

    def test_usd_no_cash_prefer(self):
        r = call("fxCompare(%s)" % src({"currency": "USD", "amount": 500, "rateKrw": 1331.56,
                                          "cashSpreadPct": 1.5, "cashPreferPct": 0, "brandPct": 0.8,
                                          "issuerPct": 0.3, "travelPct": 0, "dccPct": 3}))
        self.assertAlmostEqual(r["baseKrw"], 665780)
        m = {x["key"]: x for x in r["methods"]}
        self.assertAlmostEqual(m["cash"]["rawKrw"], 665780 * 1.015)
        self.assertAlmostEqual(m["card"]["rawKrw"], 665780 * 1.011)
        self.assertAlmostEqual(m["dcc"]["rawKrw"], 665780 * 1.03)
        self.assertAlmostEqual(r["dccLoss"], 19973)

    def test_travel_fee_makes_card_best(self):
        r = call("fxCompare(%s)" % src({"currency": "USD", "amount": 100, "rateKrw": 1330,
                                          "travelPct": 2.0, "brandPct": 0.5, "issuerPct": 0.0}))
        self.assertEqual(r["best"]["key"], "card")

    def test_zero_amount(self):
        with self.assertRaisesRegex(JSException, 'RangeError'):
            call("fxCompare(%s)" % src({"currency": "JPY", "amount": 0, "rateKrw": 818.35}))


class CartTests(unittest.TestCase):
    def test_cart_total(self):
        r = call("cartTotal(%s, 1330)" % src([{"name": "가방", "usd": 600}, {"name": "화장품", "usd": 300}]))
        self.assertEqual(r["totalUsd"], 900)
        self.assertEqual(r["totalKrw"], 900 * 1330)
        self.assertEqual(r["overUsd"], 100)
        self.assertEqual(r["overKrw"], 100 * 1330)
        self.assertEqual(r["remainingUsd"], 0)

    def test_cart_within(self):
        r = call("cartTotal(%s, 1330)" % src([{"name": "가방", "usd": 300}]))
        self.assertEqual(r["remainingUsd"], 500)


if __name__ == "__main__":
    unittest.main(verbosity=2)
