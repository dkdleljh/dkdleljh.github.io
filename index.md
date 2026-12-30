---
layout: home
title: Zenith 도구 허브
description: 전세 vs 월세·HUG 보증보험, 연봉 실수령액·4대보험, 청약 가점·특별공급을 회원가입 없이 브라우저에서 계산하는 무료 도구 허브입니다. 생활 금융 블로그와 앱도 함께 안내합니다.
image: /assets/img/og-card.png
---

<span class="chip">Si Vis Pacem, Para Bellum.</span>

# 생활의 숫자를 계산하는 Zenith 도구 허브

전세와 월세 중 무엇이 유리한지, 연봉에서 실제로 손에 남는 돈이 얼마인지, 내 청약 가점이 몇 점인지, 대출을 갈아타면 수수료를 언제 회수하는지 — 판단이 어려운 생활 속 숫자를 무료 계산기로 풀어 놓습니다. 회원가입도 앱 설치도 필요 없고, 계산에 입력한 값은 브라우저를 벗어나지 않습니다.

<div class="hero-links">
<a class="hero-btn" href="{{ "/tools/" | relative_url }}">도구 전체 보기 →</a>
<a class="hero-btn ghost" href="{{ "/guide/" | relative_url }}">가이드</a>
<a class="hero-btn ghost" href="{{ "/projects/" | relative_url }}">프로젝트</a>
<a class="hero-btn ghost" href="{{ "/about/" | relative_url }}">운영자 소개</a>
<a class="hero-btn ghost" href="{{ "/en/" | relative_url }}" hreflang="en" lang="en">English</a>
</div>

## 계약 갱신을 앞두고 월세와 전세를 비교한다면

월세를 10만원 줄이는 대신 보증금을 3,000만원 더 내는 제안이라면, 1년 동안 아끼는 월세는 120만원입니다. 추가 보증금에 대한 손익분기 금리는 120만원 ÷ 3,000만원 = **연 4%**입니다.

추가 보증금을 전액 빌려 이자만 낸다고 가정해 보세요. 금리가 연 3.5%면 이자가 105만원으로 연 15만원이 남고, 연 4.5%면 135만원으로 오히려 15만원을 더 냅니다. 보증료와 중개비를 합쳐 연 15만원이 더 들면 첫 번째 경우의 절감액도 사라집니다.

[내 조건으로 연간 비용 비교하기](/tools/jeonse-calc/) · [계약 전 등기와 반환보증 확인하기](/kit/jeonse-safety/)

## 지금 쓸 수 있는 계산기

<div class="tool-grid">
{%- for tool in site.data.tools %}
<a class="tool-card" href="{{ tool.url | relative_url }}">
<span class="tool-card-top"><span class="tool-order">{{ tool.order }}호</span><span class="tool-icon" aria-hidden="true">{{ tool.icon }}</span></span>
<span class="tool-name">{{ tool.name }}</span>
<span class="tool-summary">{{ tool.summary }}</span>
<span class="tool-badges">{% for badge in tool.badges %}<span class="tool-badge">{{ badge }}</span>{% endfor %}</span>
<span class="tool-go">계산기 열기 →</span>
</a>
{%- endfor %}
</div>

<p class="grid-note">새 계산기가 배포되면 이 목록에 자동으로 반영됩니다. 도구 전체 설명은 <a href="{{ "/tools/" | relative_url }}">도구 목록</a>에서 볼 수 있습니다.</p>

<p class="grid-note">영문권 방문자를 위한 <a href="{{ "/en/" | relative_url }}" hreflang="en" lang="en"><b>English tools</b></a> 허브도 운영합니다. 첫 영문 도구는 회당 단가·본전 시점을 계산하는 <a href="{{ "/en/tools/cost-per-use/" | relative_url }}" hreflang="en" lang="en">Cost-Per-Use Calculator</a>입니다.</p>

## 최신 가이드

계산기가 숫자를 내면, 그 숫자가 왜 그렇게 나오는지가 궁금해집니다. 세금·노동·복지 제도의 기준과 계산 순서를 글로 풀어 정리한 가이드입니다.

<div class="guide-grid">
{%- for post in site.categories.guide limit: 6 %}
<a class="guide-card" href="{{ post.url | relative_url }}">
<span class="guide-date">{{ post.date | date: "%Y-%m-%d" }}</span>
<span class="guide-title">{{ post.title }}</span>
<span class="guide-desc">{{ post.description | default: post.excerpt | strip_html | truncate: 100 }}</span>
</a>
{%- endfor %}
<a class="guide-card" href="{{ "/guide/" | relative_url }}">
<span class="guide-date">전체 보기</span>
<span class="guide-title">가이드 전체 목록 →</span>
<span class="guide-desc">연봉·연말정산·청약·퇴직금·육아·실업급여·국민연금·전기요금·통상임금·2027년 제도 변화 가이드를 한곳에서 볼 수 있습니다.</span>
</a>
</div>

## 연관 채널

### 전문 블로그

생활 금융·보험·건강·여행 주제와 소설 연재를 각각의 블로그에서 더 깊게 다룹니다.

<div class="channel-grid">
<a class="channel-card" href="https://byzenith.tistory.com/">
<span class="channel-title">byzenith</span>
<span class="channel-kind">티스토리 · 종합</span>
<span class="channel-desc">돈이 되는 계산, 자동화, 생활 금융 정리</span>
</a>
<a class="channel-card" href="https://insurebyzenith.tistory.com/">
<span class="channel-title">insurebyzenith</span>
<span class="channel-kind">티스토리 · 보험·연금</span>
<span class="channel-desc">보험 점검, 연금·IRP, 절세 전략</span>
</a>
<a class="channel-card" href="https://healthbyzenith.tistory.com/">
<span class="channel-title">healthbyzenith</span>
<span class="channel-kind">티스토리 · 건강</span>
<span class="channel-desc">건강검진, 실비·의료비, 영양제 복용법</span>
</a>
<a class="channel-card" href="https://tripbyzenith.tistory.com/">
<span class="channel-title">tripbyzenith</span>
<span class="channel-kind">티스토리 · 여행</span>
<span class="channel-desc">항공·호텔, 마일리지, 환전·로밍 비용</span>
</a>
<a class="channel-card" href="https://storybyzenith.tistory.com/">
<span class="channel-title">storybyzenith</span>
<span class="channel-kind">티스토리 · 소설</span>
<span class="channel-desc">별빛 소설 공방 — 타임루프 미스터리·현대 판타지 연재</span>
</a>
</div>

### 앱과 미니앱

<div class="channel-grid">
<a class="channel-card" href="https://tossminiapp.com/d/salary-net-pay">
<span class="channel-title">연봉 실수령액</span>
<span class="channel-kind">앱인토스 미니앱</span>
<span class="channel-desc">토스 앱에서 설치 없이 4대보험·세금 빼고 월 실수령액 계산</span>
</a>
<a class="channel-card" href="https://tossminiapp.com/d/bonjeon-calculator">
<span class="channel-title">본전 계산기</span>
<span class="channel-kind">앱인토스 미니앱</span>
<span class="channel-desc">이용권·구독료와 산 물건이 본전을 넘었는지 회당 단가로 계산</span>
</a>
<a class="channel-card" href="https://play.google.com/store/apps/details?id=com.devbyzenith.simpleshooter">
<span class="channel-title">DevZenith Simple Shooter</span>
<span class="channel-kind">Google Play</span>
<span class="channel-desc">가볍게 즐기는 아케이드 슈팅 게임</span>
</a>
<a class="channel-card" href="https://play.google.com/store/apps/details?id=com.devbyzenith.rabbitskater">
<span class="channel-title">Rabbit Skater</span>
<span class="channel-kind">Google Play</span>
<span class="channel-desc">토끼가 달리는 러닝 액션 게임</span>
</a>
<a class="channel-card" href="https://play.google.com/store/apps/developer?id=Dev.Zenith">
<span class="channel-title">Dev.Zenith 전체 앱</span>
<span class="channel-kind">Google Play</span>
<span class="channel-desc">시니어 키오스크 트레이너, Photo Memories Widget 등</span>
</a>
</div>

### 게임 (Dev.Zenith Games)

직접 만들고 직접 플레이하는 Android 게임 두 편입니다. 게임 허브에서 특징을 비교하고 공략을 볼 수 있습니다.

<div class="channel-grid">
<a class="channel-card" href="{{ "/games/" | relative_url }}">
<span class="channel-title">Dev.Zenith Games</span>
<span class="channel-kind">게임 허브</span>
<span class="channel-desc">LUMEN LOOP·Bastion Core 비교, 초보자 가이드와 Google Play 직행 버튼</span>
</a>
<a class="channel-card" href="{{ "/games/lumen-loop/" | relative_url }}">
<span class="channel-title">LUMEN LOOP</span>
<span class="channel-kind">Google Play · 서바이버 라이트</span>
<span class="channel-desc">빛의 고리를 닫아 적을 제압하는 6분 오프라인 서바이버 라이트</span>
</a>
<a class="channel-card" href="{{ "/games/bastion-core/" | relative_url }}">
<span class="channel-title">Bastion Core: Idle Tower</span>
<span class="channel-kind">Google Play · 방치형 디펜스</span>
<span class="channel-desc">360° 자동 사격 코어로 버티는 방치형 타워 디펜스, 10웨이브 보스</span>
</a>
</div>

### 코드와 프로젝트

공개 저장소 <strong>{{ site.data.projects | size }}개</strong>의 설명·최초 개발일·최신 버전을 한곳에 정리했습니다.

<div class="channel-grid">
<a class="channel-card" href="{{ "/projects/" | relative_url }}">
<span class="channel-title">프로젝트 목록</span>
<span class="channel-kind">이 사이트</span>
<span class="channel-desc">공개 저장소 {{ site.data.projects | size }}개의 기능, 버전, 사용설명서</span>
</a>
<a class="channel-card" href="https://github.com/dkdleljh">
<span class="channel-title">GitHub @dkdleljh</span>
<span class="channel-kind">저장소</span>
<span class="channel-desc">계산기·자동화·앱 소스 공개</span>
</a>
<a class="channel-card" href="{{ "/links/" | relative_url }}">
<span class="channel-title">온라인 명함</span>
<span class="channel-kind">링크 모음</span>
<span class="channel-desc">한 페이지에 정리한 공식 링크</span>
</a>
<a class="channel-card" href="{{ "/about/" | relative_url }}">
<span class="channel-title">운영자 소개</span>
<span class="channel-kind">About</span>
<span class="channel-desc">무엇을 만들고 무엇을 자동화하는지</span>
</a>
</div>

## 이 사이트의 원칙

- **계산은 브라우저에서.** 일부 도구는 입력값과 기록을 이 기기의 브라우저에 저장합니다. 공용 기기에서는 사용 후 저장 내역을 확인하세요. ([개인정보처리방침]({{ "/privacy/" | relative_url }}))
- **참고용 시뮬레이션.** 세액·보증·청약 결과는 관계 기관의 최종 확인이 필요합니다. ([이용약관]({{ "/terms/" | relative_url }}))
- **기준일을 밝힙니다.** 각 계산기는 반영한 요율표와 근거를 페이지 안에 적어 둡니다.
