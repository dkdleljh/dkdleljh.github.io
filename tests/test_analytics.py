"""assets/zenith_analytics.js 방문 분석 동의 로직 단위 테스트 (quickjs).

- 민감한 계산기(급여·건보·퇴직금·실업급여·프리랜서 세금)에서는 Clarity를 아예
  불러오지 않고 GA4 집계 이벤트만 보낸다.
- 그 외 페이지는 Microsoft Consent V2로 허용 → 이벤트 → 철회 → 같은 화면에서
  다시 허용(수집·이벤트 재개)이 모두 전달된다.
- privacy.md와 페이지 스크립트 버전도 함께 점검한다.
"""
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

try:
    import quickjs
except ImportError:  # CI(GitHub Actions)에는 quickjs가 없으므로 node 테스트로 대체한다.
    quickjs = None

REPO = Path(__file__).resolve().parents[1]
SOURCE = (REPO / 'assets/zenith_analytics.js').read_text(encoding='utf-8')
PRIVACY = (REPO / 'privacy.md').read_text(encoding='utf-8')

GID = 'G-2SZ4JS6KW4'
GTAG = 'https://www.googletagmanager.com/gtag/js?id=%s&l=zenithAnalytics' % GID
CLARITY_TAG = 'https://www.clarity.ms/tag/zusqxq99j2'
GRANT = {'ad_Storage': 'denied', 'analytics_Storage': 'granted'}
DENY = {'ad_Storage': 'denied', 'analytics_Storage': 'denied'}

SENSITIVE = [
    '/tools/nhis-settlement-calc/', '/tools/national-pension-calc/', '/tools/overtime-pay-calc/', '/tools/salary-calc/', '/tools/nhis-dependent-calc/', '/tools/severance-calc/',
    '/tools/unemployment-calc/', '/tools/freelance-tax-calc/', '/tools/health-checkup-calc/', '/tools/parental-leave-calc/', '/tools/year-end-tax-calc/',
    '/en/tools/en-salary/', '/en/tools/en-severance/', '/en/tools/en-freelance/',
]
GENERAL = [
    '/', '/tools/', '/en/', '/games/', '/games/lumen-loop/', '/games/bastion-core/', '/games/en/', '/tools/jeonse-calc/', '/tools/cheongyak-calc/',
    '/tools/loan-refinance-calc/', '/tools/isa-pension-calc/', '/tools/alba-pay-calc/',
    '/tools/rider-pass-calc/', '/tools/kica-grade-calc/', '/tools/baby-benefit-calc/', '/tools/car-tax-calc/', '/tools/annual-leave-calc/', '/tools/electricity-bill-calc/', '/tools/ev-charge-calc/', '/tools/changes-2027-calc/', '/tools/travel-duty-calc/', '/tools/wedding-budget-calc/', '/tools/trip-budget-calc/', '/en/tools/cost-per-use/', '/en/tools/compound-fire/',
    '/en/tools/en-jeonse/', '/en/tools/loan-refinance/', '/kit/jeonse-safety/',
    '/about/', '/privacy/', '/terms/', '/projects/', '/links/',
    '/privacy/apps/', '/privacy/apps/en/', '/privacy/photo-memories-widget/',
]

HARNESS = r'''
var __scripts = [];
var __controls = {};
var __listeners = {};
var __cookie = '';
var __cookieWrites = [];
var __storage = {};
var __timers = [];
var __blocked = false;
var __noindex = false;
var __xhrLog = [];
var __beaconLog = [];
var __now = 1700000000000;
Date.now = function () { return __now; };

function __el(tag) {
  var node = {
    tagName: tag, textContent: '', style: {}, children: [], attrs: {},
    scrollIntoView: function () {},
    setAttribute: function (k, v) { node.attrs[k] = v; },
    replaceChildren: function () {
      for (var i = 0; i < node.children.length; i++) {
        var c = node.children[i];
        if (c && c.tagName === 'button' && c.textContent) delete __controls[c.textContent];
      }
      node.children = [];
      node.textContent = '';
    },
    append: function () {
      for (var i = 0; i < arguments.length; i++) {
        var c = arguments[i];
        node.children.push(c);
        if (c && c.textContent) node.textContent += c.textContent;
      }
    },
    prepend: function () {
      for (var i = arguments.length - 1; i >= 0; i--) {
        var c = arguments[i];
        node.children.unshift(c);
        if (c && c.textContent) node.textContent = c.textContent + node.textContent;
      }
    },
    addEventListener: function (k, f) {
      node['listener_' + k] = f;
      if (node.tagName === 'button' && node.textContent) __controls[node.textContent] = f;
    }
  };
  return node;
}
var document = {
  body: __el('body'),
  head: __el('head'),
  createElement: function (tag) { return __el(tag); },
  querySelector: function () { return __noindex ? {} : null; },
  addEventListener: function (k, f) { __listeners[k] = f; },
  removeEventListener: function (k) { delete __listeners[k]; }
};
Object.defineProperty(document, 'cookie', {
  get: function () { return __cookie; },
  set: function (v) { __cookieWrites.push(v); }
});
var window = {
  addEventListener: function (k, f) { __listeners['window:' + k] = f; },
  XMLHttpRequest: __XHR
};
var location = {
  hostname: 'dkdleljh.github.io', origin: 'https://dkdleljh.github.io',
  pathname: '/', search: '?salary=SECRET', hash: '#SECRET'
};
function __XHR() { this.method = ''; this.url = ''; }
__XHR.prototype.open = function (method, url) { this.method = method; this.url = String(url); __xhrLog.push({op: 'open', url: String(url)}); };
__XHR.prototype.send = function () { __xhrLog.push({op: 'send', url: this.url}); };
var navigator = {
  globalPrivacyControl: false,
  sendBeacon: function (url) { __beaconLog.push(String(url)); return true; }
};
var localStorage = {
  getItem: function (k) {
    if (__blocked) throw new Error('blocked');
    return Object.prototype.hasOwnProperty.call(__storage, k) ? __storage[k] : null;
  },
  setItem: function (k, v) {
    if (__blocked) throw new Error('blocked');
    __storage[k] = String(v);
  }
};
function setTimeout(fn, ms) { __timers.push(fn); return __timers.length; }
function __runTimers() {
  var fns = __timers.slice();
  __timers.length = 0;
  for (var i = 0; i < fns.length; i++) fns[i]();
}
function __click(label) {
  var f = __controls[label];
  if (!f) throw new Error('no control: ' + label);
  f();
}
function __fireClickLabel(label, trusted) {
  var node = { textContent: label, value: '', closest: function () { return node; } };
  __listeners.click({ isTrusted: trusted, target: node });
}
function __fireChange(trusted) {
  var node = { matches: function () { return true; } };
  __listeners.change({ isTrusted: trusted, target: node });
}
function __args(list) {
  var out = [];
  for (var i = 0; i < list.length; i++) out.push(JSON.parse(JSON.stringify(list[i])));
  return out;
}
function __state() {
  return {
    scripts: document.head.children.map(function (s) { return s.src || ''; }).filter(Boolean),
    controls: Object.keys(__controls),
    bannerText: (document.body.children[0] && document.body.children[0].textContent) || '',
    queue: Array.prototype.map.call(window.zenithAnalytics || [], __args),
    clarityQueue: (window.clarity && window.clarity.q) ? Array.prototype.map.call(window.clarity.q, __args) : [],
    clarityFn: typeof window.clarity === 'function',
    gaDisabled: window['ga-disable-G-2SZ4JS6KW4'],
    cookieWrites: __cookieWrites.slice(),
    xhrLog: __xhrLog.slice(),
    beaconLog: __beaconLog.slice(),
    timers: __timers.length
  };
}
'''


class Session:
    def __init__(self, ctx):
        self.ctx = ctx

    def state(self):
        return json.loads(self.ctx.eval('JSON.stringify(__state())'))

    def click(self, label):
        self.ctx.eval('__click(%s)' % json.dumps(label))

    def fire_click(self, label, trusted=True):
        self.ctx.eval('__fireClickLabel(%s, %s)' % (json.dumps(label), 'true' if trusted else 'false'))

    def fire_change(self, trusted=True):
        self.ctx.eval('__fireChange(%s)' % ('true' if trusted else 'false'))

    def tick(self, ms):
        self.ctx.eval('__now += %d' % ms)

    def run_timers(self):
        self.ctx.eval('__runTimers()')

    def xhr(self, url):
        self.ctx.eval('(function () { var x = new window.XMLHttpRequest(); x.open("POST", %s); x.send("payload"); })()'
                      % json.dumps(url))

    def beacon(self, url):
        self.ctx.eval('navigator.sendBeacon(%s, "payload")' % json.dumps(url))


def sent_xhr(state):
    return [e['url'] for e in state['xhrLog'] if e['op'] == 'send']


def boot(path, allow=None, gpc=False, blocked=False, noindex=False,
         cookie='zenith_ga=one; zenith_ga_G-2SZ4JS6KW4=two; _clck=three; _clsk=four; other=five'):
    ctx = quickjs.Context()
    ctx.eval(HARNESS)
    ctx.eval('location.pathname = %s;' % json.dumps(path))
    ctx.eval('navigator.globalPrivacyControl = %s;' % ('true' if gpc else 'false'))
    ctx.eval('__blocked = %s;' % ('true' if blocked else 'false'))
    ctx.eval('__noindex = %s;' % ('true' if noindex else 'false'))
    ctx.eval('__cookie = %s;' % json.dumps(cookie))
    if allow is not None:
        ctx.eval('__storage["zenith_measurement_v1"] = JSON.stringify({allow: %s, until: __now + 60000});'
                 % ('true' if allow else 'false'))
    ctx.eval(SOURCE)
    return Session(ctx)


def events(state):
    return [q[1] for q in state['queue'] if q[0] == 'event']


def labels(path):
    if path.startswith('/en/'):
        return {'allow': 'Allow', 'decline': 'Decline',
                'on': 'Analytics settings · On', 'off': 'Analytics settings · Off'}
    return {'allow': '허용', 'decline': '거부',
            'on': '방문 분석 설정 · 허용', 'off': '방문 분석 설정 · 꺼짐'}


@unittest.skipIf(quickjs is None, 'quickjs 미설치: tests/analytics.test.cjs(node)로 동일 로직 검증')
class SensitivePageTests(unittest.TestCase):
    def test_sensitive_pages_never_load_clarity_only_ga4_events(self):
        for path in SENSITIVE:
            with self.subTest(path=path):
                lbl = labels(path)
                s = boot(path)
                st = s.state()
                self.assertEqual(st['scripts'], [])
                self.assertIn(lbl['allow'], st['controls'])
                self.assertIn(lbl['decline'], st['controls'])
                banner = st['bannerText']
                self.assertIn('Google Analytics', banner)
                self.assertIn('Clarity', banner)
                self.assertTrue('불러오지 않습니다' in banner or 'never loads' in banner)
                self.assertNotIn('Google Analytics와 Microsoft Clarity', banner)
                self.assertNotIn('Google Analytics and Microsoft Clarity', banner)

                s.click(lbl['allow'])
                st = s.state()
                self.assertEqual(st['scripts'], [GTAG])
                self.assertNotIn(CLARITY_TAG, st['scripts'])
                self.assertFalse(st['clarityFn'])
                self.assertEqual(st['clarityQueue'], [])
                self.assertIs(st['gaDisabled'], False)
                configs = [q for q in st['queue'] if q[0] == 'config']
                self.assertEqual(len(configs), 1)
                self.assertEqual(configs[0][2]['page_location'], 'https://dkdleljh.github.io' + path)
                self.assertEqual(configs[0][2]['page_title'], path)
                self.assertEqual(configs[0][2]['send_page_view'], True)

                # 계산 이벤트는 GA4에만 전달되고 Clarity에는 아무것도 가지 않는다.
                s.fire_click('계산하기')
                st = s.state()
                self.assertEqual(events(st), ['calc_submit'])
                self.assertEqual(st['clarityQueue'], [])
                self.assertNotIn('SECRET', json.dumps(st['queue']))

                # 철회 → 다시 허용해도 Clarity는 끝까지 로드되지 않고 GA4만 재개된다.
                s.click(lbl['on'])
                s.click(lbl['decline'])
                st = s.state()
                self.assertIs(st['gaDisabled'], True)
                self.assertEqual(st['clarityQueue'], [])
                self.assertEqual(st['scripts'], [GTAG])
                s.tick(4000)
                s.fire_click('계산하기')
                self.assertEqual(events(s.state()), ['calc_submit'])

                s.click(lbl['off'])
                s.click(lbl['allow'])
                st = s.state()
                self.assertIs(st['gaDisabled'], False)
                self.assertEqual(st['scripts'], [GTAG])
                self.assertEqual(st['clarityQueue'], [])
                s.tick(4000)
                s.fire_change()
                st = s.state()
                self.assertEqual(events(st), ['calc_submit', 'calculator_interaction'])
                self.assertEqual(st['clarityQueue'], [])

    def test_sensitive_english_pages_use_english_banner(self):
        st = boot('/en/tools/en-salary/').state()
        self.assertIn('Google Analytics', st['bannerText'])
        self.assertIn('never loads Microsoft Clarity', st['bannerText'])


@unittest.skipIf(quickjs is None, 'quickjs 미설치: tests/analytics.test.cjs(node)로 동일 로직 검증')
class GeneralPageTests(unittest.TestCase):
    def test_allow_event_revoke_regrant_on_same_page(self):
        path = '/tools/jeonse-calc/'
        s = boot(path)
        st = s.state()
        self.assertEqual(st['scripts'], [])
        self.assertEqual(st['clarityQueue'], [])
        banner = st['bannerText']
        self.assertIn('Google Analytics', banner)
        self.assertIn('Microsoft Clarity', banner)
        self.assertNotIn('불러오지 않습니다', banner)

        # 1) 허용: GA4 + Clarity 태그 로드, Consent V2 허용 신호
        s.click('허용')
        st = s.state()
        self.assertEqual(sorted(st['scripts']), sorted([GTAG, CLARITY_TAG]))
        self.assertIs(st['gaDisabled'], False)
        self.assertEqual(st['clarityQueue'], [['consentv2', GRANT]])

        # 2) 계산 이벤트: GA4 + clarity('event', 'calc_submit')
        s.fire_click('계산하기')
        st = s.state()
        self.assertEqual(events(st), ['calc_submit'])
        self.assertIn(['event', 'calc_submit'], st['clarityQueue'])
        self.assertNotIn('SECRET', json.dumps(st['queue']) + json.dumps(st['clarityQueue']))
        # 신뢰할 수 없는(합성) 클릭과 무관한 버튼은 세지 않는다.
        s.fire_click('계산하기', trusted=False)
        s.fire_click('광고 더 보기')
        self.assertEqual(events(s.state()), ['calc_submit'])

        # 3) 철회: Consent V2 둘 다 denied + GA 중지 + 쿠키 삭제
        s.click('방문 분석 설정 · 허용')
        self.assertIn('허용', s.state()['controls'])
        self.assertIn('거부', s.state()['controls'])
        s.click('거부')
        st = s.state()
        self.assertEqual(st['clarityQueue'][-1], ['consentv2', DENY])
        self.assertIs(st['gaDisabled'], True)
        writes = '\n'.join(st['cookieWrites'])
        self.assertIn('zenith_ga=; Max-Age=0', writes)
        self.assertIn('_clck=; Max-Age=0', writes)
        self.assertIn('_clsk=; Max-Age=0', writes)
        self.assertNotIn('other=', writes)
        self.assertIn('방문 분석 설정 · 꺼짐', st['controls'])

        # 철회 중에는 계산 이벤트가 GA4에도 Clarity에도 가지 않는다.
        nq, nc = len(st['queue']), len(st['clarityQueue'])
        s.tick(4000)
        s.fire_click('계산하기')
        st = s.state()
        self.assertEqual(len(st['queue']), nq)
        self.assertEqual(len(st['clarityQueue']), nc)

        # 4) 같은 화면에서 다시 허용: Consent V2 허용 재전송 + GA 재개
        s.click('방문 분석 설정 · 꺼짐')
        s.click('허용')
        st = s.state()
        self.assertIs(st['gaDisabled'], False)
        self.assertEqual(st['clarityQueue'][-1], ['consentv2', GRANT])
        self.assertEqual(sorted(st['scripts']), sorted([GTAG, CLARITY_TAG]))
        # 페이지뷰(config)와 gtag consent default는 한 번만 보낸다.
        self.assertEqual(len([q for q in st['queue'] if q[0] == 'config']), 1)
        self.assertEqual(len([q for q in st['queue'] if q[0] == 'consent']), 1)
        self.assertEqual(len([q for q in st['queue'] if q[0] == 'js']), 1)

        # 철회 직후 350ms 재확인 타이머: 여전히 허용 상태면 허용 신호를 한 번 더 보낸다.
        self.assertGreaterEqual(st['timers'], 1)
        s.run_timers()
        grants = [c for c in s.state()['clarityQueue']
                  if c[0] == 'consentv2' and c[1]['analytics_Storage'] == 'granted']
        self.assertGreaterEqual(len(grants), 2)
        self.assertTrue(all(c[1]['ad_Storage'] == 'denied' for c in grants))

        # 5) 이벤트 재개: GA4와 Clarity 이벤트가 다시 나간다.
        s.tick(4000)
        s.fire_click('결과 복사')
        st = s.state()
        self.assertEqual(events(st), ['calc_submit', 'calc_result_copy'])
        self.assertEqual(st['clarityQueue'][-1], ['event', 'calc_result_copy'])
        self.assertNotIn('SECRET', json.dumps(st['queue']) + json.dumps(st['clarityQueue']))

    def test_duplicate_allow_clicks_load_tags_once(self):
        s = boot('/tools/jeonse-calc/')
        s.click('허용')
        # 허용 후 설정을 다시 열어 허용을 또 눌러도 중복 로드·중복 consent 없음
        s.click('방문 분석 설정 · 허용')
        s.click('허용')
        st = s.state()
        self.assertEqual(sorted(st['scripts']), sorted([GTAG, CLARITY_TAG]))
        grants = [c for c in st['clarityQueue'] if c[0] == 'consentv2']
        self.assertEqual(len(grants), 1)
        self.assertEqual(len([q for q in st['queue'] if q[0] == 'config']), 1)

    def test_regrant_timer_is_skipped_if_revoked_again(self):
        s = boot('/tools/jeonse-calc/')
        s.click('허용')
        s.click('방문 분석 설정 · 허용')
        s.click('거부')
        s.click('방문 분석 설정 · 꺼짐')
        s.click('허용')          # 재확인 타이머 예약
        s.click('방문 분석 설정 · 허용')
        s.click('거부')          # 타이머 실행 전에 다시 철회
        before = len(s.state()['clarityQueue'])
        s.run_timers()
        st = s.state()
        after = [c for c in st['clarityQueue'][before:]
                 if c[0] == 'consentv2' and c[1]['analytics_Storage'] == 'granted']
        self.assertEqual(after, [])
        self.assertIs(st['gaDisabled'], True)

    def test_withdrawal_blocks_clarity_traffic_and_regrant_resumes(self):
        s = boot('/tools/jeonse-calc/')
        s.click('허용')
        s.xhr('https://q.clarity.ms/collect')
        s.xhr('https://l.clarity.ms/collect')
        s.xhr('https://www.google-analytics.com/g/collect')
        s.beacon('https://q.clarity.ms/collect')
        s.beacon('https://www.google-analytics.com/g/collect')
        st = s.state()
        self.assertEqual(sent_xhr(st), [
            'https://q.clarity.ms/collect', 'https://l.clarity.ms/collect',
            'https://www.google-analytics.com/g/collect'])
        self.assertEqual(st['beaconLog'], [
            'https://q.clarity.ms/collect', 'https://www.google-analytics.com/g/collect'])

        # 철회 중에는 clarity.ms 요청만 차단되고, 같은 페이지의 다른 요청은 그대로 나간다.
        s.click('방문 분석 설정 · 허용')
        s.click('거부')
        s.xhr('https://q.clarity.ms/collect')
        s.xhr('https://b.clarity.ms/collect')
        s.xhr('https://www.google-analytics.com/g/collect')
        s.beacon('https://q.clarity.ms/collect')
        s.beacon('https://www.google-analytics.com/g/collect')
        st = s.state()
        self.assertEqual(sent_xhr(st)[3:], ['https://www.google-analytics.com/g/collect'])
        self.assertEqual(st['beaconLog'][2:], ['https://www.google-analytics.com/g/collect'])

        # 다시 허용하면 차단이 풀리고 Clarity 요청이 다시 나간다.
        s.click('방문 분석 설정 · 꺼짐')
        s.click('허용')
        s.xhr('https://q.clarity.ms/collect')
        s.beacon('https://l.clarity.ms/collect')
        st = s.state()
        self.assertEqual(sent_xhr(st)[-1], 'https://q.clarity.ms/collect')
        self.assertEqual(st['beaconLog'][-1], 'https://l.clarity.ms/collect')

    def test_stored_allow_loads_both_and_consent_v2_grant(self):
        st = boot('/', allow=True).state()
        self.assertEqual(sorted(st['scripts']), sorted([GTAG, CLARITY_TAG]))
        self.assertEqual(st['clarityQueue'], [['consentv2', GRANT]])
        self.assertIs(st['gaDisabled'], False)

    def test_general_paths_with_stored_allow_load_clarity(self):
        for path in GENERAL:
            with self.subTest(path=path):
                st = boot(path, allow=True).state()
                self.assertEqual(sorted(st['scripts']), sorted([GTAG, CLARITY_TAG]), path)
                self.assertEqual(st['clarityQueue'][0], ['consentv2', GRANT])


@unittest.skipIf(quickjs is None, 'quickjs 미설치: tests/analytics.test.cjs(node)로 동일 로직 검증')
class PreferenceAndGuardTests(unittest.TestCase):
    def test_stored_decline_gpc_storage_failure_noindex_and_protected(self):
        for index, options in enumerate([
                {'allow': False}, {'allow': True, 'gpc': True}, {'gpc': True},
                {'blocked': True}, {'allow': True, 'noindex': True}]):
            with self.subTest(options=options):
                st = boot('/', **options).state()
                self.assertEqual(st['scripts'], [])
                self.assertEqual(st['clarityQueue'], [])

    def test_gpc_hides_allow_button_and_starts_nothing(self):
        s = boot('/', gpc=True)
        self.assertEqual(s.state()['scripts'], [])
        s.click('방문 분석 설정 · 꺼짐')
        st = s.state()
        self.assertIn('거부', st['controls'])
        self.assertNotIn('허용', st['controls'])

    def test_protected_paths_and_index_normalization(self):
        self.assertEqual(boot('/private/', allow=True).state()['scripts'], [])
        self.assertEqual(boot('/tools/bonjeon-calculator/', allow=True).state()['scripts'], [])
        st = boot('/en/index.html', allow=True).state()
        self.assertEqual(sorted(st['scripts']), sorted([GTAG, CLARITY_TAG]))
        self.assertEqual(st['clarityQueue'], [['consentv2', GRANT]])

    def test_decline_before_any_allow_never_loads_clarity(self):
        s = boot('/tools/jeonse-calc/')
        s.click('거부')
        st = s.state()
        self.assertEqual(st['scripts'], [])
        self.assertEqual(st['clarityQueue'], [])
        self.assertIs(st['gaDisabled'], True)
        writes = '\n'.join(st['cookieWrites'])
        self.assertIn('_clck=; Max-Age=0', writes)
        self.assertIn('zenith_ga=; Max-Age=0', writes)


class NodeAnalyticsTests(unittest.TestCase):
    """quickjs가 없는 환경(CI 러너)에서도 같은 동작을 node --test로 확인한다."""

    @unittest.skipUnless(shutil.which('node'), 'node 미설치')
    def test_node_analytics_suite(self):
        proc = subprocess.run(
            ['node', '--test', str(REPO / 'tests' / 'analytics.test.cjs')],
            capture_output=True, text=True, timeout=120)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)


class PolicyAndCacheTests(unittest.TestCase):
    def test_privacy_states_sensitive_pages_have_no_clarity(self):
        for path in SENSITIVE:
            with self.subTest(path=path):
                self.assertIn(path, PRIVACY)
        self.assertIn('Microsoft Clarity를 적용하지 않습니다', PRIVACY)
        self.assertIn('Clarity 스크립트를 아예 불러오지 않아', PRIVACY)
        self.assertIn('Consent V2', PRIVACY)
        self.assertIn("analytics_Storage: 'granted'", PRIVACY)
        self.assertIn("analytics_Storage: 'denied'", PRIVACY)
        self.assertIn("ad_Storage: 'denied'", PRIVACY)

    def test_pages_reference_one_current_script_version(self):
        pages = [p for p in REPO.rglob('*.html') if 'zenith_analytics.js' in p.read_text(encoding='utf-8')]
        self.assertGreater(len(pages), 10)
        versions = set()
        for page in pages:
            versions.update(re.findall(r'zenith_analytics\.js\?v=(\d+)', page.read_text(encoding='utf-8')))
        versions.update(re.findall(r'zenith_analytics\.js\?v=(\d+)', (REPO / 'README.md').read_text(encoding='utf-8')))
        self.assertEqual(len(versions), 1, versions)
        self.assertGreaterEqual(int(next(iter(versions))), 7)


if __name__ == '__main__':
    unittest.main()
