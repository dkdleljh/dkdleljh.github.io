# Zenith 프로젝트 포트폴리오

GitHub Pages와 Jekyll로 생활 계산기 도구 허브와 공개 프로젝트의 설명·최초 개발일·기술·소스 갱신일·릴리즈 버전을 소개합니다.

- 홈페이지(도구 허브): https://dkdleljh.github.io/
- 도구 목록: https://dkdleljh.github.io/tools/
- 프로그램 목록: https://dkdleljh.github.io/projects/
- 개인정보처리방침: https://dkdleljh.github.io/privacy/ · 이용약관: https://dkdleljh.github.io/terms/
- 원본 데이터: GitHub 공개 저장소 description 및 최신 정식 Release
- 공통 카탈로그: `_data/projects.json`
- 최초 개발일 근거: `_data/project_history.json`의 최초 커밋 SHA와 작성일
- 프로젝트 상세 목록은 `/projects/` 한곳에서 관리하며 홈과 Links는 이 페이지로 안내합니다.
- 날짜 표시: 한국 시간(Asia/Seoul)

## 방문 분석과 색인 제출

방문 통계는 `assets/zenith_analytics.js` 한 파일에서 처리합니다. 페이지에는 `<script defer src="/assets/zenith_analytics.js?v=10"></script>`만 넣고, 새 페이지는 이 파일의 `publicPaths`에 경로를 추가합니다.

- Google Analytics 4 측정 ID `G-2SZ4JS6KW4` (속성 `By.Zenith` / 스트림 `Zenith · Web Calculators`)
- Microsoft Clarity 프로젝트 ID `zusqxq99j2` (`Dev.Zenith Web`, GA4 속성 `By.Zenith`와 연결됨)
- 둘 다 방문자가 **허용**을 고른 뒤에만 로드되며, GPC 신호가 켜져 있으면 꺼집니다. 입력값·결과·referrer는 전송하지 않고, 계산기에서 `calculator_interaction`(첫 입력), `calc_submit`(계산·진단을 실행하는 버튼·탭), `calc_result_copy`(결과 복사 버튼) 이벤트만 셉니다.
- Microsoft Clarity에는 Microsoft **Consent V2**(`clarity('consentv2', { ad_Storage, analytics_Storage })`)로 동의를 전달합니다. 허용 시 `ad_Storage: 'denied'`, `analytics_Storage: 'granted'`; 철회 시 둘 다 `'denied'`로 보내고 GA·Clarity 쿠키를 지우며, 같은 페이지에서 Clarity 요청(XHR·sendBeacon)도 차단합니다. 같은 화면에서 다시 허용하면 GA4(`ga-disable` 해제)와 Clarity(`consentv2` 허용 재전송) 수집·이벤트가 재개됩니다.
- 급여·건강보험·퇴직금·실업급여·프리랜서 세금 계산기(국문·영문)는 `noClarityPaths`로 Clarity 스크립트를 아예 불러오지 않고 GA4 집계 이벤트만 보냅니다.
- 개인 기록을 다루는 앱(`/tools/bonjeon-calculator/`)은 `publicPaths`에서 제외되어 있습니다. 함부로 추가하지 마세요.
- 동작 검증: `python3 -m unittest discover -s tests`(`tests/test_analytics.py`, quickjs가 없으면 node 테스트로 대체) · `node --test tests/analytics.test.cjs`

IndexNow(빙·네이버·얀덱스 등) 색인 제출은 루트 `e0eebf0dec6f5cc6cf9911198698e120.txt` 키 파일과 `scripts/indexnow_submit.py`로 합니다.
배포가 끝나 키 파일이 열리면 `python3 scripts/indexnow_submit.py`(sitemap 전체) 또는 `python3 scripts/indexnow_submit.py /tools/새앱/`(새 페이지만)를 실행하고 HTTP 200/202를 확인합니다.

## 도구(계산기) 추가 방법

도구 페이지는 `tools/{id}/index.html`에 두고, 홈·`/tools/` 목록 카드는 `_data/tools.yml`을 읽어 자동으로 그려집니다.
새 계산기를 배포할 때는 아래 항목을 목록 끝에 추가하고 `order`를 마지막 번호 +1로 두면 홈 카드·도구 목록·관련 도구 목록에 반영됩니다.

```yaml
- order: 4
  id: loan-switch-calc          # tools/{id}/ 폴더명과 같아야 합니다
  name: "대출 갈아타기 중도상환수수료 계산기"
  short_name: "대출 갈아타기"
  url: "/tools/loan-switch-calc/"
  summary: "한 줄 설명(50~90자)"
  badges: ["중도상환수수료", "금리 차", "손익분기"]
  icon: "🏦"
  updated: "2026-12-11"
  status: live                    # live | beta | draft
```

추가로 지켜야 하는 규칙은 `tests/test_tools.py`와 `tests/test_site.py`가 검사합니다.

- 도구 페이지 `<head>`에 AdSense 로더(`ca-pub-9544791777233942`), `WebApplication`·`FAQPage` JSON-LD, `og:image`(공통 카드 `assets/img/og-card.png`)가 있고 `noindex` 로봇 메타는 없는지 확인
- 푸터에 `개인정보처리방침`(`/privacy/`)·`이용약관`(`/terms/`) 링크 유지 — AdSense 심사 요건
- `links.md`의 `## 도구` 섹션에도 한 줄 추가(기존 자동화 호환)


## 갱신

저장소 설명은 GitHub About의 Description에서, 버전과 변경사항은 GitHub Release에서 관리합니다.
`main` 푸시·수동 실행·6시간 주기에 카탈로그를 갱신하고 같은 워크플로우에서 Jekyll 빌드 및 Pages 배포를 완료합니다.

로컬에서 확인하려면 GitHub CLI 인증 후 다음을 실행합니다.

```bash
USE_GH_CLI=1 python3 .github/scripts/update_repos.py
python3 -m unittest discover -s tests -v
```

`--check` 옵션은 갱신 필요 여부만 검사합니다. API 오류나 잘못된 최초 커밋 정보가 있으면 저장 전에 중단합니다.
최초 개발일은 shallow clone이 아닌 전체 Git 이력에서 루트 커밋을 확인하고,
그중 가장 이른 작성일을 한국 시간으로 변환한 값입니다. 근거 SHA는 GitHub에서 부모 없는 커밋인지 검증했습니다.
신규 저장소의 이력을 아직 확인하지 않았다면 날짜를 추정하지 않고 확인 중으로 표시합니다.
이력 재작성·이전 시에는 `_data/project_history.json`을 다시 검증하고 갱신하세요.

비공개·다른 소유자·포크·보관된 저장소는 공개 카탈로그에서 제외합니다.

로컬 작업 폴더의 자동 pull은 이 사이트와 별도인 사용자 컴퓨터의 `github-desktop-sync.timer`에서 관리합니다.
작업 중인 변경사항과 로컬 전용 커밋은 자동 push하지 않습니다.

<!-- BEGIN RELEASE STATUS -->
## 최신 배포 정보

- 저장소 버전: `v1.0.2`
- [변경사항과 검증 범위](RELEASE_NOTES.md)
- [GitHub 릴리즈](https://github.com/dkdleljh/dkdleljh.github.io/releases/latest)
<!-- END RELEASE STATUS -->
