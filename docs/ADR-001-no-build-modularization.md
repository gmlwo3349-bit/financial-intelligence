# ADR-001: 무빌드(No-Build) 점진적 모듈화 및 활성 페이지 지연 렌더링

- **상태**: 승인됨 (V61.0 Phase 1 착수, 2026-12-04)
- **기준선**: `FINANCIAL INTELLIGENCE · V60.1` (`main` `1a7179f`)
- **관련 문서**: [ARCHITECTURE.md](../ARCHITECTURE.md), [MASTER_PLAN.md](../MASTER_PLAN.md), [AGENTS.md](../AGENTS.md)

---

## 1. 배경 및 문제 정의

`V60.1` 기준 [index.html](../index.html)은 `2,571줄`(`833 KB` UTF-8) 단일 파일에 `<style>` 21개(`93.6 KB`)와 `<script>` 17개(`525.7 KB`)가 혼재되어 있다. 프로파일링 결과 다음 병목이 확인되었다.

1. **Mobile WebKit 초기 기동 지연**: `<body>` 중간·하단에 배치된 테마 스타일(`fi13css`, `fi39Design`, `fi42Buttons`, `fi59Design`, `fi601Theme`, 약 `40.7 KB`)이 `<script>`와 교차 파싱되며 반복 스타일 재계산을 유발한다(Mobile WebKit `DCL/load 1,112ms`, Mobile Chromium 대비 3.2×).
2. **비활성 페이지 중복 DOM 갱신**: `fi59Workspace`의 `MutationObserver`가 데이터 변경 시 숨겨진(`hidden`) 페이지의 연구 진행 바·DCF 워터폴·민감도 히트맵·문서 전체 셀(`document.querySelectorAll('.tablewrap td,.metric strong,.ov-kpi strong')`)까지 매번 동기 갱신한다.
3. **유지보수 및 캐시 비효율**: 테마·워크스페이스·무결성 코드가 `index.html`에 인라인되어 있어 단일 문구 수정 시에도 전체 `833 KB`의 브라우저 캐시가 무효화된다.

---

## 2. 검토 대안

| 대안 | 장점 | 단점 | 판정 |
| --- | --- | --- | :---: |
| **A. 단일 파일(`index.html`) 유지** | 배포 단순성 유지 | 매번 전체 재파싱·캐시 무효화, WebKit 지연 및 Diff 충돌 지속 | 기각 |
| **B. 번들러(Vite/Webpack) 도입** | 코드 스플리팅·트리 셰이킹 | GitHub Pages 무빌드 정적 배포 단순성 상실, 빌드 파이프라인·의존성 관리 부담 증가 | 기각 |
| **C. 무빌드 정적 파일 점진 분리** | GitHub Pages 무빌드 100% 호환, HTTP 캐시 활용, CSS 캐스케이드·전역 계약·실행 순서 그대로 보존 | 파일 간 로드 순서·전역 계약을 명시적으로 관리해야 함 | **채택** |

---

## 3. 결정 사항 (Phase 1 — V61.0 범위)

1. **CSS 캐스케이드 보존 통합 (`styles/fi-theme.css`)**:
   - `<body>` 내 흩어져 있던 `fi13css` → `fi39Design` → `fi42Buttons` → `fi59Design` → `fi601Theme`을 **정확한 원본 순서**대로 `styles/fi-theme.css`로 추출하고 `<head>` 말미에 `<link rel="stylesheet" id="fiThemeCss" href="./styles/fi-theme.css">`로 로드한다.
   - `<body>` 내 `<style>` 태그를 제거해 WebKit 파싱 중 스타일 재계산을 방지하며, V60.1 차콜/뉴트럴 팔레트와 V59 7그룹·모바일 레이아웃을 100% 보존한다.
2. **독립 IIFE 스크립트 외부화 (`scripts/fi-workspace.js`, `scripts/fi-integrity.js`)**:
   - `fi59Workspace`와 `fi60Integrity`를 각각 외부 정적 파일로 분리하고 문서 말미에서 `<script id="fi59Workspace" src="./scripts/fi-workspace.js" defer></script>`, `<script id="fi60Integrity" src="./scripts/fi-integrity.js" defer></script>` 순서로 로드한다.
   - HTML 표준 `defer` 실행 순서 보장으로 기존 인라인 스크립트 완료 후, `DOMContentLoaded` 직전에 기존과 동일한 순서로 실행되며 전역 API(`window.fi60ValidateFiling`, `window.fi60Audit`, `window.fi601Search`)와 DOM ID 계약을 유지한다.
3. **활성 페이지 지연 갱신 (Active-Page Lazy Refresh)**:
   - `scripts/fi-workspace.js`에서 상단 KPI/동기화 배지(항상 가시)는 변경 시에만 갱신(`innerHTML` 동일 문자열 쓰기 생략)하고, 연구 진행 바(`research`), DCF 워터폴·히트맵(`valuation`/`research`), 감사 구간(`auditRisk`), 테이블/지표 셀 스캔(`.tablewrap td, .metric strong, .ov-kpi strong`)은 **현재 활성 페이지 패널 범위로 제한**한다.
   - 비활성 페이지는 `dirty` 플래그로 표시해 해당 페이지로 전환될 때(`syncNavUi` / 탭 클릭) 즉시 1회 갱신한다.
4. **연구 엔진(`fi13Script`, `274 KB`) 분리 보류**:
   - 금융 계산·모의감사·자체 테스트(`f13Test`, `x50RunAll`, `v57Tests`) 회귀 리스크를 최소화하기 위해 `fi13Script` 추출은 후속 단계(Phase 2, 별도 승인 후)로 보류한다.

---

## 4. 불변 계약 (Invariants)

- V60.1 팔레트·UI/UX, 금융 계산 로직, `fi601Search`, `fi60Integrity` 무변경 보존.
- `localStorage` 키 체계(`fi.library.v1`, `fi.valuation.scenarios.v1`, `fi.research.v13.*`, `fi.cloud.recovery.v1.*`, `fi.research.sync.v41.*`) 및 Supabase 테이블/Edge Function 호환성 보존.
- `cloud-config.js`, `README.md`, 운영 DB 및 Secrets 무변경.
- 기존 52건 Playwright CI(Desktop/Mobile Chromium + WebKit) 및 신규 V61 성능·지연 갱신 회귀 테스트(`tests/perf-v61.spec.js`) 전원 PASS 필수.
