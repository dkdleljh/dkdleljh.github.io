---
layout: page
title: 도구
permalink: /tools/
description: Zenith가 만든 무료 생활 계산기 모음. 전세 vs 월세·HUG 보증보험, 연봉 실수령액·4대보험, 청약 가점·특별공급 자가진단, 대출 갈아타기·중도상환수수료 손익분기, ISA·연금저축·IRP 절세·환급, 퇴직금·연차수당을 회원가입 없이 브라우저에서 바로 계산합니다.
image: /assets/img/og-card.png
---

생활 속 숫자를 바로 계산하는 무료 도구입니다. 회원가입과 설치가 필요 없고, 계산에 입력한 값은 서버로 전송되지 않으며 브라우저 안에서만 처리됩니다. 결과는 공개된 요율표·규정을 적용한 참고용 시뮬레이션이므로, 계약이나 신청 전에는 관계 기관의 최신 공고를 함께 확인하세요.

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

## 도구별 안내

{% for tool in site.data.tools %}
### {{ tool.order }}호 · {{ tool.name }}

{{ tool.summary }}

- 주요 기능: {% for badge in tool.badges %}{{ badge }}{% unless forloop.last %} · {% endunless %}{% endfor %}
- 기준일: {{ tool.updated }}
- 바로 가기: [{{ tool.url }}]({{ tool.url | relative_url }}){% if tool.toss_url %}
- 토스 미니앱: [{{ tool.short_name }}]({{ tool.toss_url }}) — 앱인토스에서 설치 없이 열기{% endif %}

{% endfor %}
## 함께 보면 좋은 곳

- [전세 실전 키트](/kit/jeonse-safety/) — 계산기로 확인한 조건을 계약서·잔금일까지 점검하는 24p PDF·노션 체크리스트·대출 비교 시트 (출시 준비 중, 알림 신청 가능)
- [연봉 실수령액 (토스 미니앱)](https://tossminiapp.com/d/salary-net-pay) — 앱인토스 미니앱. 토스 앱에서 설치 없이 4대보험·세금을 빼고 월 실수령액을 계산합니다.
- [본전 계산기](https://tossminiapp.com/d/bonjeon-calculator) — 앱인토스 미니앱. 이용권·구독료가 본전을 넘었는지 회당 단가로 계산합니다.
- [English tools](/en/) — 영문권 방문자용 허브. 회당 단가·본전 시점을 계산하는 Cost-Per-Use Calculator부터 시작합니다.
- [프로젝트]({{ "/projects/" | relative_url }}) — 공개 저장소 {{ site.data.projects | size }}개의 기능·버전·사용설명서
- [byzenith 블로그](https://byzenith.tistory.com/) — 계산기 뒤에 있는 요율과 규정을 글로 정리합니다.
- [개인정보처리방침]({{ "/privacy/" | relative_url }}) · [이용약관]({{ "/terms/" | relative_url }})
