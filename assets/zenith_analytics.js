// Zenith public web pages only. No calculator values or dynamic titles.
(() => {
  'use strict';
  const id = 'G-2SZ4JS6KW4';
  const publicPaths = new Set(["/","/projects/","/links/","/tools/","/about/","/privacy/","/terms/","/en/","/en/tools/cost-per-use/","/en/tools/loan-refinance/","/en/tools/en-salary/","/en/tools/en-jeonse/","/en/tools/en-severance/","/en/tools/en-freelance/","/en/tools/compound-fire/","/tools/jeonse-calc/","/tools/salary-calc/","/tools/cheongyak-calc/","/tools/loan-refinance-calc/","/tools/isa-pension-calc/","/tools/severance-calc/","/tools/freelance-tax-calc/","/tools/alba-pay-calc/","/tools/nhis-dependent-calc/","/tools/rider-pass-calc/","/tools/unemployment-calc/","/kit/jeonse-safety/"]);
  const path = location.pathname.replace(/\/index\.html$/, '/');
  if (location.hostname !== 'dkdleljh.github.io' || !publicPaths.has(path) ||
      document.querySelector('[data-zenith-privacy],meta[name="robots"][content*="noindex" i]')) return;
  const en = path.startsWith('/en/');
  const key = 'zenith_measurement_v1';
  const read = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved && saved.until > Date.now() && typeof saved.allow === 'boolean') return saved.allow;
    } catch (_) {}
    return null;
  };
  let allowed = read(), started = false;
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
  function start() {
    if (allowed !== true || started || navigator.globalPrivacyControl === true) return;
    started = true;
    window['ga-disable-' + id] = false;
    // Separate this queue from advertising scripts on the page.
    const queue = window.zenithAnalytics = window.zenithAnalytics || [];
    function tag() { queue.push(arguments); }
    tag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    tag('js', new Date());
    tag('config', id, {send_page_view:true, allow_google_signals:false, allow_ad_personalization_signals:false,
      cookie_domain:location.hostname,cookie_prefix:'zenith',cookie_expires:15552000,cookie_update:false,
      page_referrer:'', page_title:path, page_location:location.origin + path});
    const send = name => {
      if (allowed === true) tag('event', name, {send_to:id,page_location:location.origin + path,page_title:path,page_referrer:''});
    };
    if (path.includes('/tools/') && path !== '/tools/') {
      const once = e => {
        if (!e.isTrusted || !e.target.matches('input,select,textarea')) return;
        document.removeEventListener('change', once);
        send('calculator_interaction');
      };
      document.addEventListener('change', once);
    }
    const script = document.createElement('script');
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id + '&l=zenithAnalytics';
    document.head.append(script);
  }
  function set(value, persist = true) {
    allowed = value;
    if (persist) try { localStorage.setItem(key, JSON.stringify({allow:value, until: Date.now()+15552000000})); } catch (_) {}
    if (value === true) start();
    else {
      window['ga-disable-' + id] = true;
      for (const field of document.cookie.split(';')) {
        const k = field.trim().split('=')[0];
        if (!/^zenith_+ga(?:_|$)/.test(k)) continue;
        for (const suffix of ['', '; Domain='+location.hostname]) document.cookie = k+'=; Max-Age=0; Path=/; Secure; SameSite=Lax'+suffix;
      }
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
    const note = el('span', en ? 'Optional Google Analytics cookies measure visits and tool use for 180 days. We exclude form values and results. You can change this choice below at any time. ' : '방문 통계와 계산기 사용 여부를 Google Analytics로 측정할까요? 분석 쿠키는 180일간 유지되며 입력값과 결과는 제외합니다. 페이지 하단에서 변경할 수 있습니다. ');
    const a = el('a', en ? 'Privacy' : '개인정보처리방침', 'text-decoration:underline;color:#304b99');
    a.href = '/privacy/';
    container.append(note, a);
    if (navigator.globalPrivacyControl !== true) button(en?'Allow':'허용',()=>set(true));
    button(en?'Decline':'거부',()=>set(false));
    document.body.prepend(container);
    if(event) container.scrollIntoView({block:"nearest"});
  }
  window.addEventListener('storage', e => { if (!e.key || e.key === key) set(read(),false); });
  if (allowed === null && navigator.globalPrivacyControl !== true) show();
  else set(allowed,false);
})();
