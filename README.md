# 생활계산소 (meriadol83.github.io)

한국 생활·세금·금융 무료 계산기 허브. 정적 사이트(HTML/CSS/JS)이며 GitHub Pages로 배포하도록 만들어졌습니다.

## 개발자 도구 · 유료 툴킷 (Miren Studio)

- **EnvGuard** — JetBrains IDE 시크릿 유출 방지 플러그인 (무료, JUnit 18/18 검증) · 랜딩 [`/envguard/`](https://meriadol83.github.io/envguard/) · [JetBrains Marketplace](https://plugins.jetbrains.com/plugin/com.meriadol.envguard)
- **AbilityGuard** ($24) — WordPress 7.1+ Abilities API AI 에이전트 접근제어·승인큐·CSV 감사 로그 · [Gumroad](https://meriadol.gumroad.com/l/abilityguard)
- **Three.js & R3F Production Shaders Pack** ($24) — 24종 GLSL 셰이더 + 라이브 프리뷰 스튜디오 · [Gumroad](https://meriadol.gumroad.com/l/threejs-shaders-pack)
- **AI Context Guard Pro** ($15) — VS Code/Cursor/Windsurf AI 컨텍스트 시크릿 차단 Pro · [Gumroad](https://meriadol.gumroad.com/l/ai-context-guard-pro)
- **ContainerPilot Pro** ($14) — Firefox 컨테이너 탭 자동 라우팅 Pro · [Gumroad](https://meriadol.gumroad.com/l/containerpilot-pro)

## 무엇이 들어 있나

| 파일 | 내용 |
| --- | --- |
| `index.html` | 메인 허브 + 계산기 탭 3종(연말정산·월급 실수령액·프리랜서 3.3%) + 계산기 카드 6종 |
| `yearend.html` | 2026년 귀속 연말정산 예상 환급액 계산기 + 공제 가이드·FAQ·연봉별 예시 |
| `salary.html` | 2026·2027 월급 실수령액 계산기 + 4대보험료율 표·연봉별 예시·2027 비교 |
| `freelancer.html` | 프리랜서 3.3% 원천징수·종합소득세 환급 계산기 + 경비율 가이드 |
| `loan.html` | 대출 이자(원리금균등·원금균등·만기일시)·대환 손익분기 계산기 + 중도상환수수료·DSR 가이드 |
| `severance.html` | 퇴직금·퇴직소득세·실업급여(2026·2027) 계산기 + 수급조건·소정급여일수 가이드 |
| `housing.html` | 전월세 전환율(법정 상한 5.25%)·전세 vs 월세 비교 계산기 + 세액공제·확정일자 가이드 |
| `2026-yearend-changes.html` | 2026년 귀속 개정세법 정리(자녀세액공제 만 9세, 카드 한도 등) |
| `2027-insurance-rates.html` | 2027년 4대보험료율과 실수령액 변화 |
| `about.html` / `privacy.html` / `contact.html` | 소개·개인정보처리방침(AdSense 대응)·문의 |
| `404.html` | 오류 페이지(noindex) |
| `sitemap.xml` / `robots.txt` / `favicon.svg` / `assets/og-image.png` | SEO·공유 자산 |
| `assets/calc.js` | 계산 엔진(순수 함수, 2026년 법령 기준) |
| `assets/ui.js` | 화면 동작(탭, 다크 모드, 숫자 포맷, 결과 렌더링) |
| `assets/style.css` | 디자인(라이트/다크, 반응형) |
| `deploy.sh` | 저장소 생성 → 푸시 → Pages 활성화 스크립트 |

## 배포

> 2026-12-07 기준 저장소가 생성되어 `main` 브랜치로 배포 중입니다. 아래는 최초 배포 당시 겪은 권한 문제 기록입니다.

저장소 생성이 **GitHub App 권한 부족(HTTP 403)** 으로 거절되었습니다.

```
$ gh repo create meriadol83.github.io --public
GraphQL: meriadol83 does not have the correct permissions to execute `CreateRepository`

$ gh api -X POST user/repos -f name=meriadol83.github.io
{"message":"Resource not accessible by integration","status":"403"}
```

계정 `@meriadol83`에는 공개 저장소가 0개이고, 현재 연결된 GitHub App에는
**Repository administration(저장소 생성)** 권한이 없습니다. Pages 활성화 권한도 같은 이유로 없을 가능성이 큽니다.

### 푸는 방법 (둘 중 하나)

1. **GitHub App 권한 추가** — https://github.com/apps/pickle/installations/new 에서
   `meriadol83` 계정에 Repository administration(Read and write)과 Pages(Read and write)를 허용한 뒤 `bash deploy.sh`.
2. **저장소를 직접 만들기** — https://github.com/new 에서 이름을 정확히 `meriadol83.github.io`,
   Public으로 생성한 뒤 `bash deploy.sh` (1단계는 자동으로 건너뜁니다).

> `meriadol83.github.io` 이름의 공개 저장소는 곧바로 사용자 사이트가 되며,
> `main` 브랜치 루트가 배포 대상입니다. 별도 CNAME은 필요 없습니다.

## 검증 결과 (2026-12-07)

- 계산 엔진: 기존 3종 269건 + 신규 3종 731건(대출·대환, 퇴직금·퇴직소득세, 실업급여, 전월세) **전부 통과**
- 브라우저: 13개 페이지 콘솔·페이지 에러 0, 신규 계산기 시나리오, JSON-LD 파싱, 내부 링크·ads.txt·sitemap 확인, 모바일(390×844)·데스크톱(1440×900) 가로 오버플로 없음 **152건 전부 통과** (기존 106건도 재통과)

## 계산 기준 (2026-12-07)

- 소득세: 기본세율 6~45%, 근로소득공제(§47), 근로소득세액공제(§59), 자녀세액공제 2026년 귀속 만 9세(§59의2)
- 신용카드: 최저사용 25%, 15/30/40%, 기본한도 300~400만(자녀 수), 추가한도 300/200만
- 월세 15/17%(총급여 8,000만 이하), 연금계좌 900만 한도 15/12%, 의료비 3% 초과 15%, 교육비 15%
- 4대보험 2026: 국민연금 4.75%, 건강보험 3.595%, 장기요양 13.14%(건강보험료 대비), 고용 0.9%
- 2027: 국민연금 5.0%(확정), 건강보험 동결, 장기요양·고용보험은 미확정(2026년 값으로 추정)
- 대출: 원리금균등·원금균등·만기일시 공식, 중도상환수수료(상환액×요율×잔여일수/3년, 2025.1.13 개편), 기준금리 3.25%(2026.11.26)
- 퇴직금: 평균임금(3개월 임금+상여·연차수당 3/12), 소득세법 §48 근속연수공제·환산급여공제·연분연승
- 실업급여: 고용보험법 §45·§46·별표1, 2026 상한 68,100·하한 66,048 / 2027 하한 68,480(최저임금 10,700)
- 전월세: 주택임대차보호법 §7조의2·시행령 §9 (기준금리+2%와 10% 중 낮은 비율 → 5.25%), 월세 세액공제 15/17%

수치를 바꿀 때는 `assets/calc.js`의 `RATES_2026`/`RATES_2027`/`LIMITS`와 각 페이지의 안내 문구를 함께 수정하고,
`tests/test_calc.py`의 기대값을 갱신한 뒤 다시 실행하세요.

## 다시 빌드하기

HTML은 `handoffs/🌐-1호기-무료-계산기-웹앱-제작-github-pages-배포/build/`의 `build_site.py`가 생성합니다.

```bash
cd "handoffs/🌐-1호기-무료-계산기-웹앱-제작-github-pages-배포/build"
python3 build_site.py          # 기본 출력: /workspace/meriadol83.github.io
SITE_OUT=./out python3 build_site.py   # 다른 위치로 출력
```

`assets/` 아래 파일(calc.js, ui.js, style.css, og-image.png)은 빌더가 건드리지 않으므로 직접 수정하면 됩니다.

## 메모

- 네이버 메일 등 메일함은 조회하지 않았습니다.
- 입력값은 브라우저에서만 계산되며 저장·전송하지 않습니다. localStorage에는 다크 모드 설정만 저장합니다.
- 광고 스크립트는 넣지 않았습니다(AdSense 승인 후 `privacy.html` 문구에 맞춰 삽입).
