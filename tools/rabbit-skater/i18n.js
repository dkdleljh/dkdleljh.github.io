// Minimal English / Korean strings for the HTML5 spinoff.
const STRINGS = {
  en: {
    title: 'Rabbit Skater',
    subtitle: 'Hold / tap to jump · collect coins · keep the combo alive',
    start: 'Start run',
    distance: 'Distance',
    coins: 'Coins',
    combo: 'Combo',
    fever: 'FEVER!',
    feverLeft: 'Fever',
    missions: 'Daily missions',
    mission_distance: 'Ride {n} m today',
    mission_coins: 'Collect {n} coins in one run',
    mission_fever: 'Reach fever {n} times today',
    mission_reward: '+{n} coins',
    claim: 'Claim',
    claimed: 'Claimed',
    done: 'All daily missions complete',
    progress: '{a} / {b}',
    gameOver: 'Run complete',
    result: 'Distance {d} m · Coins {c} · Best combo ×{m}',
    retry: 'Try again',
    share: 'Share score',
    shareText: 'I rode {d} m and collected {c} coins in Rabbit Skater! Best combo ×{m}. Play free: {u}',
    copied: 'Link copied',
    invite: 'You arrived from a friend’s invite! Welcome!',
    sharedLink: 'Opened from a shared link',
    best: 'Best {d} m',
    wallet: 'Wallet {n} coins',
    tapToJump: 'Tap to jump',
    loading: 'Loading…',
  },
  ko: {
    title: 'Rabbit Skater',
    subtitle: '누르거나 화면을 탭해 점프 · 코인을 모아 콤보를 이어가세요',
    start: '달리기 시작',
    distance: '거리',
    coins: '코인',
    combo: '콤보',
    fever: '피버!',
    feverLeft: '피버',
    missions: '일일 미션',
    mission_distance: '오늘 누적 {n} m 달리기',
    mission_coins: '한 판에 코인 {n}개 모으기',
    mission_fever: '오늘 피버 {n}회 달성',
    mission_reward: '+{n} 코인',
    claim: '받기',
    claimed: '받음',
    done: '오늘의 미션을 모두 달성했습니다',
    progress: '{a} / {b}',
    gameOver: '플레이 종료',
    result: '거리 {d} m · 코인 {c} · 최고 콤보 ×{m}',
    retry: '다시 시작',
    share: '점수 공유',
    shareText: 'Rabbit Skater에서 {d} m 달리고 코인 {c}개를 모았어요! 최고 콤보 ×{m}. 무료로 해보기: {u}',
    copied: '링크를 복사했습니다',
    invite: '친구 초대 링크로 접속했어요! 환영합니다!',
    sharedLink: '공유 링크로 접속했어요',
    best: '최고 {d} m',
    wallet: '보유 코인 {n}',
    tapToJump: '탭해서 점프',
    loading: '불러오는 중…',
  },
};

export function resolveLang(navigatorLanguage) {
  const lang = String(navigatorLanguage || 'en').toLowerCase();
  return lang.startsWith('ko') ? 'ko' : 'en';
}

export function createI18n(lang) {
  const table = STRINGS[lang] || STRINGS.en;
  return {
    lang: STRINGS[lang] ? lang : 'en',
    t(key, params = {}) {
      const template = table[key] ?? STRINGS.en[key] ?? key;
      return template.replace(/\{(\w+)\}/g, (_, name) => (name in params ? String(params[name]) : `{${name}}`));
    },
  };
}

export const SUPPORTED_LANGS = Object.keys(STRINGS);
