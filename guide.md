---
layout: page
title: 가이드
permalink: /guide/
description: "생활 금융·세금·노동·복지 제도의 숫자를 하나씩 풀어 쓰는 Zenith의 가이드입니다. 연봉 실수령액, 연말정산 카드 소득공제, 청약 가점, 퇴직금, 육아휴직, 실업급여, 국민연금, 전기요금, 통상임금, 2027년 제도 변화를 계산기와 함께 정리합니다."
---

생활 금융·세금·노동·복지 제도의 숫자를 하나씩 풀어 쓰는 가이드입니다. 각 글은 공개된 법령·고시·기관 안내를 바탕으로 계산 순서와 예시를 정리했고, 글마다 같은 주제의 무료 계산기로 이어집니다. 기준일은 각 글의 마지막에 적어 두었습니다.

<div class="guide-grid">
{%- for post in site.categories.guide %}
<a class="guide-card" href="{{ post.url | relative_url }}">
  <span class="guide-date">{{ post.date | date: "%Y-%m-%d" }}</span>
  <span class="guide-title">{{ post.title }}</span>
  <span class="guide-desc">{{ post.description | default: post.excerpt | strip_html | truncate: 110 }}</span>
</a>
{%- endfor %}
</div>

## 전세 계약 전 점검 가이드

<div class="guide-grid">
<a class="guide-card" href="{{ "/kit/jeonse-safety/" | relative_url }}">
  <span class="guide-date">2026-12-30</span>
  <span class="guide-title">전세 계약 전 30분 점검 — 등기부등본·건축물대장·HUG·특약·잔금일</span>
  <span class="guide-desc">가계약금을 보내기 전에 확인할 5단계부터 등기부등본 7단계, 건축물대장 6확인, HUG 전세보증금반환보증 요건, 필수 특약 문구, 잔금일 타임라인까지 순서대로 정리했습니다.</span>
</a>
</div>

## 가이드와 함께 쓰는 계산기

- [도구 전체 목록](/tools/) — 23종의 무료 생활 계산기
- [연봉 실수령액 · 4대보험 계산기](/tools/salary-calc/)
- [연말정산 카드 소득공제 · 환급 계산기](/tools/year-end-tax-calc/)
- [청약 가점 · 특별공급 자가진단기](/tools/cheongyak-calc/)
- [퇴직금 · 연차수당 계산기](/tools/severance-calc/)
- [2027 달라지는 제도 · 내 지갑 변화 계산기](/tools/changes-2027-calc/)

## 이 가이드를 쓰는 방법

- **기준일 확인**: 요율·한도는 기관이 수시로 바꿉니다. 각 글 끝의 "근거와 기준일"을 확인하고, 신청·계약 전에는 관계 기관의 최신 공고를 함께 보세요.
- **참고용 시뮬레이션**: 계산 결과는 공개된 요율표와 입력값으로 만든 참고값입니다. 세무·법률 자문이 아니므로 최종 판단은 본인과 전문가의 확인으로 하세요. ([이용약관](/terms/) · [개인정보처리방침](/privacy/))
- **입력값은 브라우저 안에서만**: 계산기에 넣은 값은 서버로 보내지 않고 저장하지 않습니다.
