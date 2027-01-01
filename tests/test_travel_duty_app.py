"""24호 해외여행 면세 한도 · 환율·카드 수수료 계산기 — app.js 렌더링 스모크 테스트.

가짜 DOM으로 입력 → 계산 → 표시 경로가 예외 없이 도는지, 탭 전환·프리셋·물품 추가/삭제·
환율 변경·체크리스트·장바구니·잘못된 입력·복사·리셋·해시 딥링크·AIT 훅을 확인한다.
"""
import json
import re
import unittest
from pathlib import Path

from travel_duty_js import Context

ROOT = Path(__file__).resolve().parents[1]
TOOL = ROOT / "tools" / "travel-duty-calc"
ASSETS = TOOL / "assets"
HTML = (TOOL / "index.html").read_text(encoding="utf-8")

CHIPS = re.findall(r'class="preset-chip kwh-chip" data-set=\'([^\']+)\'', HTML)

HARNESS = r"""
var store = {};
var lsStore = {};
function El(id) {
  this.id = id; this.value = ''; this.checked = false; this.textContent = '';
  this.innerHTML = ''; this.className = ''; this.style = {}; this.hidden = false;
  this.tabIndex = 0; this.attrs = {}; this.listeners = {};
  var self = this;
  this.classList = { toggle: function (cls, force) { self._toggled = !!force; } };
}
El.prototype.addEventListener = function (name, fn) { (this.listeners[name] || (this.listeners[name] = [])).push(fn); };
El.prototype.fire = function (name, ev) { (this.listeners[name] || []).forEach(function (fn) { fn(ev || { key: '' }); }); };
El.prototype.getAttribute = function (n) { return this.attrs[n] === undefined ? null : this.attrs[n]; };
El.prototype.setAttribute = function (n, v) { this.attrs[n] = String(v); };
El.prototype.focus = function () {};
El.prototype.select = function () {};

var TAB_IDS = ['duty', 'fx', 'check'];
var CHIPS = __CHIPS__;

function get(id) { return store[id] || (store[id] = new El(id)); }

var copied = [];
var clearTimeout = function () {};
var document = {
  addEventListener: function () {},
  documentElement: new El('html'),
  getElementById: get,
  querySelector: function () { return null; },
  querySelectorAll: function (sel) {
    if (sel === '.tab') {
      return TAB_IDS.map(function (key, i) {
        var el = get('tab-' + key);
        el.setAttribute('aria-controls', 'panel-' + key);
        el.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
        return el;
      });
    }
    if (sel === '.preset-chip') {
      return CHIPS.map(function (raw, i) {
        var el = get('chip-' + i);
        el.setAttribute('data-set', raw);
        return el;
      });
    }
    return [];
  },
  execCommand: function (cmd) { return cmd === 'copy'; }
};
var localStorage = {
  getItem: function (k) { return Object.prototype.hasOwnProperty.call(lsStore, k) ? lsStore[k] : null; },
  setItem: function (k, v) { lsStore[k] = String(v); },
  removeItem: function (k) { delete lsStore[k]; }
};
var location = { hash: '' };
var history = { replaceState: function (a, b, url) { location.hash = String(url || ''); } };
var navigator = { clipboard: { writeText: function (t) { copied.push(t); return Promise.resolve(); } } };
var window = globalThis;
window.__hashListeners = [];
window.addEventListener = function (name, fn) { if (name === 'hashchange') window.__hashListeners.push(fn); };
window.__aitCaptures = [];
window.ZenithAIT = { capture: function (payload) { window.__aitCaptures.push(payload); } };
window.__tracks = [];
window.__copies = 0;
window.zenithTrackCopy = function () { window.__copies++; };
window.ZenithTrack = { calcComplete: function (slot) { window.__tracks.push(slot); } };

function set(map) { Object.keys(map).forEach(function (id) { get(id).value = map[id]; }); }
function text(id) { return get(id).textContent; }
function html(id) { return get(id).innerHTML; }
function fire(id, name, ev) { get(id).fire(name || 'input', ev); }
function click(id, ev) { get(id).fire('click', ev); }
function itemEvent(hostId, idx, field, value, name) {
  var row = { getAttribute: function (n) { return n === 'data-idx' ? String(idx) : null; } };
  var fieldEl = { getAttribute: function (n) { return n === 'data-field' ? field : null; }, value: value, parentNode: row };
  var target = { getAttribute: function (n) { return n === 'data-field' ? field : null; }, value: value, parentNode: fieldEl };
  fieldEl.parentNode = row; row.parentNode = null;
  // app.js walks target.parentNode.parentNode while no data-idx
  get(hostId).fire(name || 'input', { target: target });
}
function removeEvent(hostId, idx) {
  var target = { getAttribute: function (n) { return n === 'data-remove' ? String(idx) : null; } };
  get(hostId).fire('click', { target: target });
}
function cartRemove(hostId, idx) {
  var target = { getAttribute: function (n) { return n === 'data-cart-remove' ? String(idx) : null; } };
  get(hostId).fire('click', { target: target });
}
"""

DEFAULTS = {
    'td-usd': '1330', 'td-alc-kind': 'whisky', 'td-alc-ml': '700', 'td-alc-price': '300', 'td-alc-bottles': '1',
    'td-tob-kind': '', 'td-tob-count': '0', 'td-tob-price': '0',
    'td-perf-ml': '50', 'td-perf-price': '80', 'td-perf-bottles': '1',
    'fx-currency': 'JPY', 'fx-amount': '100000', 'fx-rate': '818.35',
    'fx-cash-spread': '1.5', 'fx-cash-prefer': '50', 'fx-brand': '0.8', 'fx-issuer': '0.3', 'fx-travel': '0', 'fx-dcc': '3',
    'td-add-cat': 'general', 'ck-country': 'jp',
}

_CUR = {"ctx": None}


def boot(values=None, panel="duty", hash_value=None, adult=True, ls=None):
    ctx = Context()
    ctx.eval(HARNESS.replace("__CHIPS__", json.dumps(CHIPS, ensure_ascii=False)))
    if ls:
        ctx.eval("Object.assign(lsStore, %s);" % json.dumps(ls, ensure_ascii=False))
    merged = dict(DEFAULTS)
    merged.update(values or {})
    ctx.eval("set(%s);" % json.dumps(merged, ensure_ascii=False))
    ctx.eval("get('td-adult').checked = %s;" % ("true" if adult else "false"))
    ctx.eval("get('panel-duty').hidden = %s; get('panel-fx').hidden = %s; get('panel-check').hidden = %s;" % (
        "true" if panel != "duty" else "false",
        "true" if panel != "fx" else "false",
        "true" if panel != "check" else "false"))
    if hash_value is None and panel != "duty":
        hash_value = "#" + panel
    if hash_value:
        ctx.eval("location.hash = %s;" % json.dumps(hash_value))
    ctx.eval((ASSETS / "calc.js").read_text(encoding="utf-8"))
    ctx.eval((ASSETS / "app.js").read_text(encoding="utf-8"))
    # Rates are supplied by a user after initialization, never defaulted by the app.
    assert ctx.eval("get('fx-rate').value === '' && get('td-usd').value === '' && !__aitCaptures.length")
    ctx.eval("set(%s); window.__hashListeners.forEach(function(fn){fn();});" % json.dumps({i:merged[i] for i in ("td-usd","fx-rate")}))
    _CUR["ctx"] = ctx
    return ctx


def t(ctx, expr):
    return ctx.eval(expr)


def fire(eid, name="input", ev=None):
    if ev is None:
        _CUR["ctx"].eval("fire(%s, %s)" % (json.dumps(eid), json.dumps(name)))
    else:
        _CUR["ctx"].eval("fire(%s, %s, %s)" % (json.dumps(eid), json.dumps(name), ev))


def click(eid):
    _CUR["ctx"].eval("click(%s)" % json.dumps(eid))


class DutyTabTests(unittest.TestCase):
    def test_default_render(self):
        ctx = boot()
        self.assertEqual(t(ctx, "text('td-verdict')"), "과세 대상 · 자진신고 권장")
        self.assertIn("일반 물품 $850.00", t(ctx, "text('td-detail')"))
        self.assertIn("과세 $50.00", t(ctx, "text('td-detail')"))
        self.assertEqual(t(ctx, "text('td-total-usd')"), "$850.00")
        self.assertEqual(t(ctx, "text('td-allow-left')"), "$0.00 (초과 $50.00)")
        self.assertEqual(t(ctx, "text('td-taxable')"), "$50.00 · 66,500원")
        self.assertEqual(t(ctx, "text('td-declared')"), "6,982원")
        self.assertEqual(t(ctx, "text('td-discount')"), "−2,993원")
        self.assertEqual(t(ctx, "text('td-undeclared')"), "13,965원")
        rows = t(ctx, "html('td-rows')")
        for token in ("의류·신발", "화장품·잡화", "$400.00", "$450.00", "9,975원", "15% 간이", "면세"):
            self.assertIn(token, rows, token)
        cmp_rows = t(ctx, "html('td-compare-rows')")
        for token in ("자진신고", "미신고 적발", "반복 미신고", "6,982원", "13,965원", "15,960원", "가산세 40%", "가산세 60%"):
            self.assertIn(token, cmp_rows, token)
        self.assertIn("의류·신발", t(ctx, "html('td-items')"))
        self.assertIn("화장품·잡화", t(ctx, "html('td-items')"))
        self.assertEqual(t(ctx, "html('td-items').split('item-row').length - 1"), 2)
        copy = t(ctx, "get('td-copy-text').value")
        self.assertIn("[해외여행 면세 한도 계산]", copy)
        self.assertIn("자진신고 예상 납부액: 6,982원", copy)
        self.assertEqual(t(ctx, "window.__aitCaptures.length"), 0, "초기 렌더는 최근 결과를 저장하지 않는다")
        self.assertEqual(t(ctx, "document.documentElement.attrs['data-travel-duty-ready']"), "1")

    def test_editing_item_price_updates_result(self):
        ctx = boot()
        ctx.eval("itemEvent('td-items', 1, 'priceUsd', '550')")
        self.assertEqual(t(ctx, "text('td-total-usd')"), "$950.00")
        self.assertEqual(t(ctx, "text('td-taxable')"), "$150.00 · 199,500원")
        self.assertEqual(t(ctx, "text('td-declared')"), "20,947원")
        self.assertGreaterEqual(t(ctx, "window.__aitCaptures.length"), 1)
        self.assertEqual(t(ctx, "window.__aitCaptures[0].slot"), "duty")
        self.assertEqual(t(ctx, "window.__tracks.slice(-1)[0]"), "duty")

    def test_add_and_remove_item(self):
        ctx = boot()
        click("td-add-item")
        self.assertEqual(t(ctx, "html('td-items').split('item-row').length - 1"), 3)
        self.assertEqual(t(ctx, "text('td-total-usd')"), "$950.00")
        ctx.eval("removeEvent('td-items', 0)")
        self.assertEqual(t(ctx, "html('td-items').split('item-row').length - 1"), 2)
        self.assertEqual(t(ctx, "text('td-total-usd')"), "$550.00")
        ctx.eval("removeEvent('td-items', 0)")
        ctx.eval("removeEvent('td-items', 0)")
        self.assertIn("물품이 없습니다", t(ctx, "html('td-items')"))
        self.assertEqual(t(ctx, "text('td-verdict')"), "면세 한도 이내")

    def test_alcohol_preset_over_limit(self):
        ctx = boot()
        click("chip-1")  # 위스키 700ml 3병($180)
        detail = t(ctx, "text('td-detail')")
        self.assertIn("술 3병(2100ml·$540.00) 1병 과세", detail)
        rows = t(ctx, "html('td-rows')")
        self.assertIn("위스키", rows)
        self.assertIn("2병 면세", rows)
        self.assertIn("372,391원", rows)
        self.assertIn("2L·$400", t(ctx, "html('td-warn')"))

    def test_tobacco_and_perfume_preset(self):
        ctx = boot()
        click("chip-2")  # 담배 2보루 + 향수 100ml + 와인 1병
        detail = t(ctx, "text('td-detail')")
        self.assertIn("담배 400개비 200 과세", detail)
        self.assertIn("향수 100ml 면세", detail)
        rows = t(ctx, "html('td-rows')")
        self.assertIn("담배 · 궐련", rows)
        self.assertIn("46,171원", rows)
        self.assertIn("향수", rows)

    def test_perfume_over_limit(self):
        ctx = boot({"td-perf-ml": "150", "td-perf-price": "200", "td-perf-bottles": "1"})
        rows = t(ctx, "html('td-rows')")
        self.assertIn("39,900원", rows)
        self.assertIn("병 단위", t(ctx, "html('td-warn')"))

    def test_minor_checkbox_all_taxed(self):
        ctx = boot(adult=False)
        self.assertIn("19세 미만", t(ctx, "html('td-warn')"))
        # 위스키 1병 $300이 전액 과세된다
        self.assertIn("1병 과세", t(ctx, "text('td-detail')"))
        self.assertGreater(int(t(ctx, "text('td-declared')").replace(",", "").replace("원", "")), 100000)

    def test_reset(self):
        ctx = boot()
        click("chip-1")
        click("td-reset")
        self.assertEqual(t(ctx, "get('td-usd').value"), "")
        ctx.eval("get('td-usd').value='1330';fire('td-usd')")
        self.assertEqual(t(ctx, "text('td-total-usd')"), "$850.00")
        self.assertEqual(t(ctx, "text('td-declared')"), "6,982원")
        self.assertEqual(t(ctx, "get('td-alc-bottles').value"), "1")
        self.assertEqual(t(ctx, "get('td-adult').checked"), True)

    def test_copy_button(self):
        ctx = boot()
        before = t(ctx, "window.__tracks.length")
        click("td-copy")
        self.assertEqual(t(ctx, "text('td-copy-status')"), "결과를 복사했습니다.")
        self.assertEqual(t(ctx, "window.__copies"), 1)
        self.assertEqual(t(ctx, "window.__tracks.length"), before)

    def test_zero_usd_rate_blocked(self):
        ctx = boot({"td-usd": "0"})
        self.assertEqual(t(ctx, "text('td-taxable')"), "–")
        self.assertTrue(t(ctx, "get('td-copy').disabled"))


class FxTabTests(unittest.TestCase):
    def test_default_render(self):
        ctx = boot(panel="fx")
        self.assertEqual(t(ctx, "text('fx-verdict')"), "최저 비용")
        self.assertIn("818,350원", t(ctx, "text('fx-detail')"))
        self.assertEqual(t(ctx, "text('fx-base')"), "818,350원")
        self.assertEqual(t(ctx, "text('fx-best')"), "818,350원")
        self.assertEqual(t(ctx, "text('fx-best-name')"), "트래블카드")
        self.assertEqual(t(ctx, "text('fx-dcc-extra')"), "+24,551원 (3%)")
        rows = t(ctx, "html('fx-rows')")
        for token in ("현금 환전", "일반 해외결제 카드", "트래블카드", "DCC (원화결제)", "824,488원", "827,352원", "842,901원", "0.75%", "1.1%"):
            self.assertIn(token, rows, token)
        self.assertEqual(t(ctx, "get('fx-rate-unit').textContent"), "100JPY")

    def test_currency_change_clears_rate_and_sets_amount(self):
        ctx = boot(panel="fx")
        ctx.eval("get('fx-currency').value = 'USD'; fire('fx-currency', 'change')")
        self.assertEqual(t(ctx, "get('fx-rate').value"), "")
        self.assertTrue(t(ctx, "get('fx-copy').disabled"))
        ctx.eval("get('fx-rate').value='1331.56';fire('fx-rate')")
        self.assertEqual(t(ctx, "get('fx-amount').value"), "500")
        self.assertEqual(t(ctx, "get('fx-rate-unit').textContent"), "1USD")
        self.assertEqual(t(ctx, "text('fx-base')"), "665,780원")
        self.assertEqual(t(ctx, "text('fx-dcc-extra')"), "+19,973원 (3%)")
        self.assertGreaterEqual(t(ctx, "window.__aitCaptures.length"), 1)
        self.assertEqual(t(ctx, "window.__aitCaptures.slice(-1)[0].slot"), "fx")

    def test_amount_change_updates(self):
        ctx = boot(panel="fx")
        ctx.eval("get('fx-amount').value = '200000'; fire('fx-amount', 'input')")
        self.assertEqual(t(ctx, "text('fx-base')"), "1,636,700원")
        self.assertEqual(t(ctx, "text('fx-best')"), "1,636,700원")

    def test_travel_fee_preset(self):
        ctx = boot(panel="fx")
        # chip 0~3: 면세 탭 4개, chip 4~6: fx 탭 3개. chip-6: DCC 5%·트래블 0.5%
        click("chip-6")
        self.assertEqual(t(ctx, "get('fx-dcc').value"), "5")
        self.assertEqual(t(ctx, "get('fx-travel').value"), "0.5")
        self.assertEqual(t(ctx, "text('fx-best-name')"), "현금 환전")
        self.assertEqual(t(ctx, "text('fx-best')"), "822,033원")
        self.assertEqual(t(ctx, "text('fx-dcc-extra')"), "+37,235원 (4.53%)")

    def test_bad_values_do_not_throw(self):
        ctx = boot(panel="fx", values={"fx-amount": "abc", "fx-rate": "", "fx-cash-spread": "-5", "fx-cash-prefer": "999"})
        self.assertEqual(t(ctx, "text('fx-verdict')"), "입력 확인")
        self.assertEqual("–", t(ctx, "text('fx-base')"))

    def test_reset(self):
        ctx = boot(panel="fx")
        ctx.eval("get('fx-currency').value = 'USD'; fire('fx-currency', 'change')")
        click("fx-reset")
        self.assertEqual(t(ctx, "get('fx-currency').value"), "JPY")
        self.assertEqual(t(ctx, "get('fx-rate').value"), "")
        self.assertEqual(t(ctx, "text('fx-base')"), "–")

    def test_copy(self):
        ctx = boot(panel="fx")
        click("fx-copy")
        self.assertEqual(t(ctx, "text('fx-copy-status')"), "결과를 복사했습니다.")
        self.assertIn("[환전·해외결제·DCC 비교]", t(ctx, "get('fx-copy-text').value"))


class CheckTabTests(unittest.TestCase):
    def test_country_default_and_change(self):
        ctx = boot(panel="check")
        info = t(ctx, "html('ck-country-info')")
        for token in ("JPY", "일본", "팁 문화", "소비세 10%", "카드"):
            self.assertIn(token, info, token)
        ctx.eval("get('ck-country').value = 'th'; fire('ck-country', 'change')")
        info = t(ctx, "html('ck-country-info')")
        self.assertIn("태국", info)
        self.assertIn("THB", info)
        self.assertIn("7%", info)
        self.assertEqual(t(ctx, "lsStore['zenith_travel_duty_country_v1']"), '"th"')

    def test_checklist_rendered_18_items(self):
        ctx = boot(panel="check")
        html = t(ctx, "html('ck-list')")
        self.assertEqual(html.count('data-ck="'), 18)
        for token in ("여권 만료일", "면세 한도 $800", "자진신고서", "택스 프리", "출국 전", "공항·면세점", "입국 전", "입국 후"):
            self.assertIn(token, html, token)
        self.assertEqual(t(ctx, "text('ck-progress')"), "0 / 18 완료")

    def test_checklist_restores_saved(self):
        ctx = boot(panel="check", ls={"zenith_travel_duty_checklist_v1": json.dumps({"passport": True, "fx": True})})
        html = t(ctx, "html('ck-list')")
        self.assertIn('id="ck-passport" data-ck="passport" checked', html)
        self.assertIn('id="ck-fx" data-ck="fx" checked', html)

    def test_checklist_reset(self):
        ctx = boot(panel="check", ls={"zenith_travel_duty_checklist_v1": json.dumps({"passport": True})})
        click("ck-reset")
        self.assertIsNone(t(ctx, "lsStore['zenith_travel_duty_checklist_v1']"))
        self.assertIn("초기화", t(ctx, "text('ck-save-msg')"))

    def test_cart_add_total_remove(self):
        ctx = boot(panel="check")
        ctx.eval("get('ck-item-name').value = '가방'; get('ck-item-usd').value = '600'; click('ck-add')")
        self.assertEqual(t(ctx, "text('ck-cart-total-usd')"), "$600.00")
        self.assertEqual(t(ctx, "text('ck-cart-total-krw')"), "798,000원")
        self.assertEqual(t(ctx, "text('ck-cart-left')"), "잔여 $200.00")
        ctx.eval("get('ck-item-name').value = '화장품'; get('ck-item-usd').value = '300'; click('ck-add')")
        self.assertEqual(t(ctx, "text('ck-cart-total-usd')"), "$900.00")
        self.assertEqual(t(ctx, "text('ck-cart-left')"), "한도 초과 $100.00 (133,000원)")
        self.assertIn("가방", t(ctx, "lsStore['zenith_travel_duty_cart_v1']"))
        ctx.eval("cartRemove('ck-cart-rows', 0)")
        self.assertEqual(t(ctx, "text('ck-cart-total-usd')"), "$300.00")
        click("ck-cart-clear")
        self.assertEqual(t(ctx, "text('ck-cart-total-usd')"), "$0.00")

    def test_cart_invalid_amount(self):
        ctx = boot(panel="check")
        ctx.eval("get('ck-item-name').value = '가방'; get('ck-item-usd').value = '0'; click('ck-add')")
        self.assertIn("0보다 크게", t(ctx, "text('ck-cart-msg')"))
        self.assertEqual(t(ctx, "text('ck-cart-total-usd')"), "$0.00")

    def test_cart_restores_saved(self):
        ctx = boot(panel="check", ls={"zenith_travel_duty_cart_v1": json.dumps([{"name": "신발", "usd": 120}])})
        self.assertEqual(t(ctx, "text('ck-cart-total-usd')"), "$120.00")
        self.assertIn("신발", t(ctx, "html('ck-cart-rows')"))


class TabAndHashTests(unittest.TestCase):
    def test_tab_click_switches_panel(self):
        ctx = boot()
        click("tab-fx")
        self.assertEqual(t(ctx, "get('panel-duty').hidden"), True)
        self.assertEqual(t(ctx, "get('panel-fx').hidden"), False)
        self.assertEqual(t(ctx, "get('tab-fx').attrs['aria-selected']"), "true")
        self.assertEqual(t(ctx, "location.hash"), "#fx")
        self.assertEqual(t(ctx, "text('fx-verdict')"), "최저 비용")

    def test_hash_deeplink_check(self):
        ctx = boot(hash_value="#check")
        self.assertEqual(t(ctx, "get('panel-check').hidden"), False)
        self.assertEqual(t(ctx, "get('panel-duty').hidden"), True)
        self.assertEqual(t(ctx, "get('tab-check').attrs['aria-selected']"), "true")
        self.assertIn("일본", t(ctx, "html('ck-country-info')"))

    def test_hashchange_sync(self):
        ctx = boot()
        ctx.eval("location.hash = '#fx'; window.__hashListeners.forEach(function (fn) { fn(); })")
        self.assertEqual(t(ctx, "get('panel-fx').hidden"), False)
        self.assertEqual(t(ctx, "get('tab-fx').attrs['aria-selected']"), "true")

    def test_arrow_key_navigation(self):
        ctx = boot()
        ctx.eval("fire('tab-duty', 'keydown', { key: 'ArrowRight', preventDefault: function () {} })")
        self.assertEqual(t(ctx, "get('panel-fx').hidden"), False)


class StaticHtmlTests(unittest.TestCase):
    def test_required_assets_and_ids(self):
        for token in (
            "ca-pub-9544791777233942", "../../assets/zenith_analytics.js?v=",
            "assets/style.css?v=20261231-1", "assets/calc.js?v=20261231-1", "assets/app.js?v=20270101c",
            'data-ait-retention="duty"', 'data-ait-retention="fx"', 'data-ait-retention="check"',
            "official-sources", "customs.go.kr", "law.go.kr", "tripbyzenith.tistory.com",
            "byzenith.tistory.com", "tools/bonjeon-calculator/",
        ):
            self.assertIn(token, HTML, token)
        for i in ("btn-duty",):
            self.assertNotIn(i, HTML)
        # 필수 입력 요소 id
        for eid in ("td-usd", "td-adult", "td-items", "td-add-item", "td-alc-kind", "td-alc-ml", "td-alc-price",
                    "td-alc-bottles", "td-tob-kind", "td-tob-count", "td-tob-price", "td-perf-ml", "td-perf-price",
                    "td-perf-bottles", "td-verdict", "td-detail", "td-total-usd", "td-allow-left", "td-taxable",
                    "td-declared", "td-discount", "td-undeclared", "td-rows", "td-compare-rows", "td-copy-text",
                    "td-copy", "td-reset", "td-copy-status", "fx-currency", "fx-amount", "fx-rate", "fx-rate-unit",
                    "fx-cash-spread", "fx-cash-prefer", "fx-brand", "fx-issuer", "fx-travel", "fx-dcc", "fx-verdict",
                    "fx-detail", "fx-base", "fx-best", "fx-best-name", "fx-dcc-extra", "fx-rows", "fx-copy-text",
                    "fx-copy", "fx-reset", "fx-copy-status", "ck-country", "ck-country-info", "ck-list",
                    "ck-progress", "ck-save-msg", "ck-reset", "ck-item-name", "ck-item-usd", "ck-add", "ck-cart-rows",
                    "ck-cart-total-usd", "ck-cart-total-krw", "ck-cart-left", "ck-cart-clear", "ck-cart-msg",
                    "tab-duty", "tab-fx", "tab-check", "panel-duty", "panel-fx", "panel-check"):
            self.assertIn('id="%s"' % eid, HTML, eid)

    def test_ad_slot_absent_and_adsense_once(self):
        self.assertEqual(HTML.count("pagead2.googlesyndication.com"), 1)
        self.assertEqual(HTML.count("zenith_analytics.js"), 1)
        self.assertNotIn("clarity.ms", HTML)
        self.assertNotIn("gtag/js", HTML)

    def test_faq_jsonld(self):
        blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', HTML, re.S)
        types = [json.loads(b).get("@type") for b in blocks]
        self.assertEqual(types, ["WebApplication", "BreadcrumbList", "FAQPage"])
        faq = json.loads(blocks[2])
        self.assertGreaterEqual(len(faq["mainEntity"]), 10)
        joined = json.dumps(faq, ensure_ascii=False)
        for token in ("800", "2리터", "200개비", "100ml", "30%", "40%", "60%"):
            self.assertIn(token, joined, token)

    def test_source_links_present(self):
        for url in ("https://www.law.go.kr/법령/관세법시행규칙", "https://www.law.go.kr/법령/관세법",
                    "https://www.law.go.kr/법령/관세법시행령", "https://www.customs.go.kr/kcs/cm/cntnts/cntntsView.do?cntntsId=829"):
            self.assertIn(url, HTML, url)
        self.assertIn("정부 기관을 대표하지 않으며", HTML)


if __name__ == "__main__":
    unittest.main(verbosity=2)
