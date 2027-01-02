// Zenith public web pages only. No calculator values or dynamic titles.
(() => {
  'use strict';
  const id = 'G-2SZ4JS6KW4';
  const clarityId = 'zusqxq99j2';
  const publicPaths = new Set(["/","/projects/","/links/","/tools/","/about/","/privacy/","/terms/","/en/","/games/","/games/lumen-loop/","/games/bastion-core/","/games/en/","/en/tools/cost-per-use/","/en/tools/loan-refinance/","/en/tools/en-salary/","/en/tools/en-jeonse/","/en/tools/en-severance/","/en/tools/en-freelance/","/en/tools/compound-fire/","/tools/jeonse-calc/","/tools/salary-calc/","/tools/cheongyak-calc/","/tools/loan-refinance-calc/","/tools/isa-pension-calc/","/tools/severance-calc/","/tools/freelance-tax-calc/","/tools/alba-pay-calc/","/tools/nhis-dependent-calc/","/tools/rider-pass-calc/","/tools/unemployment-calc/","/tools/health-checkup-calc/","/tools/kica-grade-calc/","/tools/parental-leave-calc/","/tools/baby-benefit-calc/","/tools/car-tax-calc/","/tools/year-end-tax-calc/","/tools/annual-leave-calc/","/tools/electricity-bill-calc/","/tools/ev-charge-calc/","/tools/changes-2027-calc/","/tools/overtime-pay-calc/","/tools/national-pension-calc/","/tools/travel-duty-calc/","/tools/nhis-settlement-calc/","/tools/wedding-budget-calc/","/tools/trip-budget-calc/","/kit/jeonse-safety/","/privacy/apps/","/privacy/apps/en/","/privacy/photo-memories-widget/"]);
  // 급여·건강보험·세무 등 민감한 계산기: Clarity 화면 녹화를 불러오지 않고 GA4 집계 이벤트만 보냅니다.
  const noClarityPaths = new Set(["/tools/national-pension-calc/","/tools/overtime-pay-calc/","/tools/salary-calc/","/tools/nhis-dependent-calc/","/tools/severance-calc/","/tools/unemployment-calc/","/tools/freelance-tax-calc/","/tools/health-checkup-calc/","/tools/parental-leave-calc/","/tools/year-end-tax-calc/","/tools/nhis-settlement-calc/","/en/tools/en-salary/","/en/tools/en-severance/","/en/tools/en-freelance/"]);
  const path = location.pathname.replace(/\/index\.html$/, '/');
  if (location.hostname !== 'dkdleljh.github.io' || !publicPaths.has(path) ||
      document.querySelector('[data-zenith-privacy],meta[name="robots"][content*="noindex" i]')) return;
  const en = path.startsWith('/en/');
  const useClarity = !noClarityPaths.has(path);
  const key = 'zenith_measurement_v1';
  const read = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved && saved.until > Date.now() && typeof saved.allow === 'boolean') return saved.allow;
    } catch (_) {}
    return null;
  };
  let allowed = read(), gaStarted = false, clarityLoaded = false, clarityRevoked = false, clarityGranted = null;
  const el = (tag, text, style) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (style) node.style.cssText = style;
    return node;
  };
  const container = el('section', '', 'background:#f7f9fc;color:#26344d;text-align:center;padding:12px 18px;line-height:1.6;font:14px/1.6 system-ui,sans-serif;clear:both');
  container.setAttribute('data-zenith-privacy', '');
  container.setAttribute('aria-label', en ? 'Analytics choices' : '방문 분석 선택');
  const button = (label, fn) => {
    const b = el('button', label, 'margin:5px;padding:8px 14px;min-height:42px;border:1px solid #8795ab;border-radius:10px;font:inherit;background:#fff;color:#233552;cursor:pointer');
    b.type = 'button';
    b.addEventListener('click', fn);
    container.append(b);
  };
  const clarity = (...args) => {
    if (typeof window.clarity === 'function') {
      try { window.clarity(...args); } catch (_) {}
    }
  };
  const clarityConsent = granted => ({ ad_Storage: 'denied', analytics_Storage: granted ? 'granted' : 'denied' });
  function signalClarity(granted) {
    clarity('consentv2', clarityConsent(granted));
    clarityGranted = granted;
  }
  function loadClarity() {
    // Microsoft Clarity is loaded only with the same opt-in as GA4, so no session
    // recording starts before the visitor allows it. Clarity masks input fields and
    // numbers by default (balanced masking), and this site never adds unmasking.
    // Sensitive calculators never call this function (useClarity === false).
    if (clarityLoaded || window.clarity) return;
    clarityLoaded = true;
    const queue = window.clarity = function () { (queue.q = queue.q || []).push(arguments); };
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.clarity.ms/tag/' + clarityId;
    document.head.append(script);
  }
  function startClarity() {
    if (!useClarity || navigator.globalPrivacyControl === true) return;
    if (path.includes('/tools/') && path !== '/tools/') {
      document.body.setAttribute('data-clarity-mask', 'true');
    }
    loadClarity();
    // Consent V2: the site uses analytics only (no advertising storage).
    if (clarityGranted !== true) signalClarity(true);
    if (clarityRevoked) {
      clarityRevoked = false;
      // If consent is granted again within ~250 ms of a withdrawal, Clarity may
      // still be restarting in no-consent mode; repeat the grant afterwards so
      // collection resumes on the same page as well.
      setTimeout(() => {
        if (allowed === true && useClarity && navigator.globalPrivacyControl !== true) signalClarity(true);
      }, 350);
    }
  }
  function stopClarity() {
    if (!useClarity || (!clarityLoaded && typeof window.clarity !== 'function')) return;
    clarityRevoked = true;
    // Consent V2 withdrawal: stop tracking and let Clarity remove its cookies.
    if (clarityGranted !== false) signalClarity(false);
  }
  function startGa() {
    if (navigator.globalPrivacyControl === true) return;
    window['ga-disable-' + id] = false;
    if (gaStarted) return;
    gaStarted = true;
    // Separate this queue from advertising scripts on the page.
    const queue = window.zenithAnalytics = window.zenithAnalytics || [];
    function tag() { queue.push(arguments); }
    tag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    tag('js', new Date());
    tag('config', id, {send_page_view:true, allow_google_signals:false, allow_ad_personalization_signals:false,
      cookie_domain:location.hostname,cookie_prefix:'zenith',cookie_expires:15552000,cookie_update:false,
      page_referrer:'', page_title:path, page_location:location.origin + path});
    const send = name => {
      if (allowed !== true || navigator.globalPrivacyControl === true) return;
      tag('event', name, {send_to:id,page_location:location.origin + path,page_title:path,page_referrer:''});
      if (useClarity) clarity('event', name);
    };
    if (path.includes('/tools/') && path !== '/tools/') {
      const once = e => {
        if (!e.isTrusted || !e.target.matches('input,select,textarea')) return;
        document.removeEventListener('change', once);
        send('calculator_interaction');
      };
      document.addEventListener('change', once);
      // 계산을 실행하거나 결과를 쓰는 버튼만 센다. 입력값과 결과는 읽지 않는다.
      let lastSubmit = 0, lastCopy = 0;
      document.addEventListener('click', e => {
        const node = e.target && e.target.closest && e.target.closest('button,[role="button"],input[type="submit"]');
        if (!e.isTrusted || !node) return;
        const label = ((node.textContent || '') + ' ' + (node.value || '')).replace(/\s+/g, ' ');
        const now = Date.now();
        if (/(복사|다운로드|공유|저장|copy|download|share|save)/i.test(label)) {
          if (now - lastCopy < 3000) return;
          lastCopy = now;
          send('calc_result_copy');
        } else if (/(계산|진단|calc|result|submit|calculate)/i.test(label) || (node.getAttribute && node.getAttribute('role') === 'tab')) {
          if (now - lastSubmit < 3000) return;
          lastSubmit = now;
          send('calc_submit');
        }
      }, true);
    }
    const script = document.createElement('script');
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id + '&l=zenithAnalytics';
    document.head.append(script);
  }
  function clearAnalyticsCookies() {
    for (const field of document.cookie.split(';')) {
      const k = field.trim().split('=')[0];
      if (!/^zenith_+ga(?:_|$)/.test(k) && !/^(_clck|_clsk)$/.test(k)) continue;
      for (const suffix of ['', '; Domain='+location.hostname]) document.cookie = k+'=; Max-Age=0; Path=/; Secure; SameSite=Lax'+suffix;
    }
  }
  function set(value, persist = true) {
    allowed = value === true && navigator.globalPrivacyControl !== true;
    if (persist) try { localStorage.setItem(key, JSON.stringify({allow:allowed, until: Date.now()+15552000000})); } catch (_) {}
    if (allowed) {
      startGa();
      startClarity();
    } else {
      window['ga-disable-' + id] = true;
      stopClarity();
      clearAnalyticsCookies();
    }
    compact();
  }
  function compact() {
    container.replaceChildren();
    const on = allowed === true && navigator.globalPrivacyControl !== true;
    button(en ? 'Analytics settings · '+(on?'On':'Off') : '방문 분석 설정 · '+(on?'허용':'꺼짐'), show);
    document.body.append(container);
  }
  function show(event) {
    container.replaceChildren();
    const noteText = useClarity
      ? (en ? 'Allow Google Analytics and Microsoft Clarity to measure visits and tool use? On calculators, masking is enabled for page text. Ad settings are separate. This choice is stored for 180 days (Clarity cookies can last up to 1 year). You can change it at any time below. '
            : '방문 통계와 계산기 사용 여부를 Google Analytics와 Microsoft Clarity로 측정할까요? 계산기 화면의 글자는 가리도록 설정합니다. 맞춤 광고 설정은 별도입니다. 이 선택은 180일간 저장됩니다(Clarity 쿠키는 최대 1년). 아래에서 언제든 변경할 수 있습니다. ')
      : (en ? 'Allow Google Analytics to measure visits and calculator use? This calculator never loads Microsoft Clarity session recording. Form values and results are not collected. This choice is stored for 180 days. You can change it at any time below. '
            : '방문 통계와 계산기 사용 여부를 Google Analytics로 측정할까요? 이 페이지는 화면 녹화(Microsoft Clarity)를 불러오지 않습니다. 입력값과 결과는 수집하지 않으며, 이 선택은 180일간 저장됩니다. 아래에서 언제든 변경할 수 있습니다. ');
    const note = el('span', noteText);
    const a = el('a', en ? 'Privacy' : '개인정보처리방침', 'text-decoration:underline;color:#304b99');
    a.href = '/privacy/';
    container.append(note, a);
    if (navigator.globalPrivacyControl !== true) button(en?'Allow':'허용',()=>set(true));
    button(en?'Decline':'거부',()=>set(false));
    document.body.prepend(container);
    if(event) container.scrollIntoView({block:"nearest"});
  }
  function installClarityGuard() {
    // Consent withdrawal must stop Clarity traffic on the same page. Clarity's
    // no-consent mode restarts with limited tracking and can still send /collect
    // requests, so while consent is off this page drops Clarity upload requests
    // themselves. Other hosts are untouched and re-granting lifts the guard.
    const isClarity = url => {
      const m = String(url).match(/^(?:https?:)?\/\/([^\/?#]+)/i);
      return !!m && /(^|\.)clarity\.ms$/i.test(m[1].split(':')[0]);
    };
    const blocked = url => (allowed !== true || navigator.globalPrivacyControl === true) && isClarity(url);
    if (typeof window.fetch === 'function') {
      const originalFetch = window.fetch;
      window.fetch = function (input) {
        if (blocked(input && input.url || input)) {
          return Promise.reject(new TypeError('Analytics disabled'));
        }
        return originalFetch.apply(this, arguments);
      };
    }
    const XHR = window.XMLHttpRequest;
    if (XHR && XHR.prototype) {
      const open = XHR.prototype.open, send = XHR.prototype.send;
      XHR.prototype.open = function (method, url) {
        this.__zenithClarityURL = String(url);
        return open.apply(this, arguments);
      };
      XHR.prototype.send = function () {
        if (blocked(this.__zenithClarityURL)) return;
        return send.apply(this, arguments);
      };
    }
    if (navigator.sendBeacon) {
      const beacon = navigator.sendBeacon.bind(navigator);
      try {
        navigator.sendBeacon = function (url, data) {
          if (blocked(url)) return true;
          return beacon(url, data);
        };
      } catch (_) {}
    }
  }
  installClarityGuard();
  window.addEventListener('storage', e => { if (!e.key || e.key === key) set(read(),false); });
  if (allowed === null && navigator.globalPrivacyControl !== true) show();
  else set(allowed,false);
})();
