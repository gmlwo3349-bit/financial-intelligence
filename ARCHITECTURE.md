# ARCHITECTURE.md — 주요 기능·계산 엔진·데이터 흐름

본 문서는 `FINANCIAL INTELLIGENCE · V63.0` (`index.html`, `manifest.webmanifest`, `assets/icons/*`, `styles/fi-theme.css`, `scripts/fi-workspace.js`, `scripts/fi-integrity.js`, `scripts/fi-advanced.js`, `scripts/fi-valuation-v63.js`, `cloud-config.js`)의 실제 구현된 구조와 데이터 흐름을 정리합니다. 개발·검증 규칙은 [AGENTS.md](AGENTS.md), V63.0 가치평가 수식·한계는 [VALUATION_METHODOLOGY_V63.md](docs/VALUATION_METHODOLOGY_V63.md), 보안 기준은 [SECURITY.md](SECURITY.md), 무빌드 점진 모듈화 결정은 [ADR-001](docs/ADR-001-no-build-modularization.md)을 참조합니다.

---

## 1. 시스템 구성 개요

```text
[사용자 브라우저 (GitHub Pages: index.html + styles/fi-theme.css + scripts/*.js + cloud-config.js)]
   ├─ 정적 호스팅: GitHub Pages (main 브랜치 `/`, 무빌드 배포)
   ├─ 외부 라이브러리(CDN): @supabase/supabase-js@2.49.4 (+esm, jsDelivr)
   ├─ 로컬 저장소: localStorage (계정별 격리 키) + JSON 백업/복원 파일
   ├─ 클라우드 인증·동기화: Supabase Auth + PostgREST
   │    ├─ fi_workspace (관심기업·이력·시나리오, revision 충돌 감지)
   │    └─ fi_research_workspace_v41 (연구 프로젝트 동기화)
   ├─ 공시 API 프록시(클라우드 모드): Supabase Edge Function `POST /functions/v1/fi-api`
   │    └─ Open DART / 공시 데이터 중계 (JWT 인증)
   └─ 로컬 서버 모드(레거시/외부): 기존 로컬 Python 서버 연동 경로 존재 (소스는 본 저장소 미포함)
```

### 구현 특성
- **무빌드 점진 모듈화 SPA & PWA 자산 (`V61.0–V63.0`)**: `index.html`(약 752 KB, `<body>` `<style>` 0개)에 핵심 마크업·계산 엔진(`fi13Script` 포함, Phase 2 분리 보류)이 위치하며, 테마 CSS(`styles/fi-theme.css`), 워크스페이스(`scripts/fi-workspace.js`), 무결성·품질 검증(`scripts/fi-integrity.js`), 고급 분석(`scripts/fi-advanced.js`), **Valuation Intelligence(`scripts/fi-valuation-v63.js`)**가 `defer` 정적 파일로 분리되어 실행된다. `manifest.webmanifest` 및 `assets/icons/`(`fi-icon.svg`, `apple-touch-icon-180.png`, `fi-icon-192.png`, `fi-icon-512.png`)는 GitHub Pages 상대 경로(`./`)로 제공한다.
- **V62.3–V63.0 무결성·접수연도 판정 (`window.fi623Integrity` in `scripts/fi-integrity.js`)**: 기존 `fi60ValidateFiling`을 확장해 `rcept_no` 기반 접수일·경과일수·지연/미래 공시 탐지(`STALE_FILING`, `FUTURE_FILING_DATE`, `RECEIPT_YEAR_MISMATCH`), `filingYearDelta`(`0`/`+1`/`+2+` 정상 범위 구분), 복수 기업·보고서 구분·사업연도 혼재 점검(`homogeneity`), 유동자산/유동부채/현금 경계·음수 매출·자산>0 검증(`consistencyChecks`), 결측 임의 보간 없는 완전성·품질 등급(`dataQuality`: A–D)을 산출한다(기존 금융 계산 수식 무변경).
- **V63.0 Valuation Intelligence (`window.fi63Valuation` in `scripts/fi-valuation-v63.js`)**: 기존 `valModel`·`vWacc`를 재사용하여 Hamada Beta(`unleverBeta`/`releverBeta`), 정규화 FCFF/Exit EV/EBITDA(`fcffValuation`), $K_e$ 직접 할인 FCFE(`fcfeValuation`), 유효 피어 필터 상대가치(`comparableValuation`), 이분법 역산(`reverseDcf`), 상관 Cholesky Seeded Monte Carlo(`monteCarlo` + 무효 표본 투명 공개), 업종 적합성(`assessSectorSuitability`) 및 임의 평균 없는 모형 대사(`reconcileModels`)를 제공한다([VALUATION_METHODOLOGY_V63.md](docs/VALUATION_METHODOLOGY_V63.md)).
- **무빌드 구조**: Node/Vite/Webpack 번들러 없이 브라우저가 직접 실행한다.

---

## 2. UI 내비게이션 및 주요 기능 영역

`styles/fi-theme.css`(`fi13css`·`fi39Design`·`fi42Buttons`·`fi59Design`·`fi601Theme` 원본 캐스케이드 순서 보존)와 `scripts/fi-workspace.js`가 기존 14개 페이지(`pages`)와 DOM 계약을 보존한 채 목적별 7개 그룹으로 재구성하고 V58 차콜/뉴트럴 팔레트(`#292929`, `#555555`, `#f0f0f0`, `#43877c`)를 유지한다.

| 사이드바 7그룹 | 페이지 키 (`data-page`) | 패널 ID / 주요 역할 |
| --- | --- | --- |
| **개요 · 워크스페이스** | `overview`, `library` | 기업 개요(`ovPerformance`), 관심기업·이력(`libPanel`) |
| **연구 프로젝트** | `research` | 연구 프로젝트·모의감사·진행 상태 배너(`fi13Panel`) |
| **재무제표 · 구조** | `statements`, `common` | 원자료 재무제표·계정 매핑, 공통형·추세형(`csPanel`) |
| **시계열 · 실적** | `trend`, `quarter` | 5개년 추세(`trendPanel`), 분기·TTM(`quarterPanel`) |
| **비교 · 심층** | `compare`, `peers`, `deep` | 기업 비교(`comparePanel`), 산업 비교(`peerPanel`), 심층·DuPont(`advancedPanel`) |
| **가치평가 · 시장** | `valuation`, `market` | DCF·워터폴·5×5 민감도 히트맵(`valPanel`), 주가·시장지표(`marketPanel`) |
| **감사 · 보고서** | `auditRisk`, `report` | 감사위험·Altman/Beneish(`auditRiskPanel`), 통합 보고서(`reportPanel`) |

- **모바일 앱형 내비게이션 (`≤760px`)**: 상단 드로어 토글(`#fi59DrawerToggle`), 그룹 형제 서브바(`#fi59SubBar`, 동일 그룹 내 버튼 재사용), 하단 5탭 바(`#fi59BottomNav`), 터치 영역 44px 이상.
- **기업 검색 최적화 (`fi601Search`)**: 검색 결과 5분/60건 메모리 캐시, 로컬 기업 인덱스(`fi.library.v1` 관심기업·이력 포함), `180ms` 입력 디바운스(제출 시 타이머 취소), 종목코드·기업명 정확 일치 우선 랭킹, 단조 증가 `seq` 기반 stale 응답 차단, 스켈레톤 로딩 및 재무제표 조회(`/api/financials`)와의 완전 분리.
- **활성 페이지 지연 갱신 (`scripts/fi-workspace.js`, `window.fi61Perf`)**: `MutationObserver` 변경을 단일 마이크로태스크로 병합하고 현재 활성 페이지 패널만 즉시 갱신하며, 비활성 페이지(`research`, `valuation`, `auditRisk`, 숨겨진 테이블 셀)는 `dirty` 표시 후 페이지 전환(`syncNavUi`) 시 1회 갱신한다. 동일 HTML 문자열 재쓰기를 생략해 불필요한 DOM 쓰기를 줄인다.

### 연구 프로젝트(`#fi13Panel`) 내부 업무 그룹
- **연구·데이터**: `coverage`, `validation`, `analysis`
- **감사 계획·거래**: `auditdash`, `auditplan`, `ledger`, `integrity`, `journaltest`, `statisticaltest`, `riskanalytics`
- **감사 수행·검토**: `sampling`, `sampling56`, `detailtest`, `workflow55`, 내부통제(`controls`), 왜곡표시 집계, 고급 가치평가, AI 리뷰 검증 등

---

## 3. 핵심 계산 엔진 맵 (`index.html` 기준)

대용량 단일 파일 탐색을 최소화하기 위한 주요 함수·구간 인덱스입니다.

| 엔진 / 모듈 | 위치 (`index.html`) | 핵심 함수·식별자 및 구현 기능 |
| --- | --- | --- |
| 기본 DCF · WACC · 민감도 · 상대가치 | L372–384 | `vWacc`, `valModel`, `valRender`, `valSensitivity`(5×5 WACC/g 표), `valMultiplesOut`(PER/PBR/EV/EBITDA), `valExport` |
| 시나리오 저장·비교 | L651–656 | 시나리오별 모형 재계산 비교표 및 CSV 내보내기 |
| 클라우드 인증·동기화·API | L661–711 | `fi13Account`, `archiveKey`, `getRow`(`fi_workspace`), `fi_research_workspace_v41`, `sync`, `fiCloudApi`(`functions/v1/fi-api`), `publicKey`, `FI_WORKSPACE_V1` 백업/복원 |
| Beneish M-Score | L850, L902–905 | `msRun`, 8변수(`bs` 원논문 발생액 / 현금흐름 변형), 수동 수정 추적 |
| Altman Z-Score | L849, L908–920 | `altModels`(`Z`, `Z′`, `Z″`), `altCalculate`, `altRun`(V9.2 결측 보간 금지, 확인 체크 필수) |
| 보고서 출력 | L989–1025 | `reportPrint`, `reportHTML` |
| 연구 프로젝트 핵심·기본 검산 | L1048–1098 | `fi13Script`, `FI_RESEARCH_V13`, `peerCalc`, `report`, `tests`(`f13Test`), `restoreBase` |
| 모의감사 분석·표본·세부테스트·통제 | L1231–1275 일대 | `f15`(거래 CSV), `f16`(데이터 대사), `f17`(규칙), `f18`(통계: IQR/Z-score/Benford), `f19`(위험 연결), `f20`(표본: SRS/seed), `f21`(세부테스트), `f22`(내부통제) |
| 고급 가치평가 · SOTP · V44 연계 | L1462–1525 | `zhistorical`(과거 실적 CSV 8열·최대 20년), `zwacc`, `zdcf`(3/5/7/10년, ROIC>g 검증), `zfinancial`(DDM/FCFE/PBR), `zsotpCalc`(최대 30개 부문), `s44Scope`/`s44Resolve`(100% 지분가치·기준일 일치), `ztests` |
| AI 리뷰 검증 · 통합 테스트 | L1550–1556 | `x50HTML`, `x50Verify`(`FI_AI_REVIEW_RESPONSE_1` 정확한 문자열 비교), `x50Tests`, `x50All`(17개 테스트 그룹), `x50RunAll` |
| V53–V57 후보/확정 왜곡표시 · 계층표본 | L1558–1605 | `v54Model`(`BigInt` 기반 후보/확정 분리 집계), `v57Tests` |
| V42 독립 검산 · 해시 · V41 동기화 메타 | L1636–1715 | `qa42CompareDcf`, `window.fi42Test`, `SHA-256` `digest`, `fi.research.sync.v41.*` |

### 자동 회귀 검증 계층 (`V58.0–V63.0`)
- `package.json` / `playwright.config.js` / `tests/static-server.mjs`: 로컬 정적 서버 기반 PC(`1440×900`)·모바일(`390×844`) Chromium 및 WebKit Playwright 테스트 구성 (`*.supabase.co` 요청 차단 또는 격리 모의 HTTPS 라우팅 `https://fi-test.local/`으로 운영 DB 완전 격리).
- `tests/fixtures/financial-validation.json`, `tests/fixtures/v62-advanced-validation.json`, `tests/fixtures/v63-valuation-golden.json`: 100% 합성 데이터 + 독립 50자리 Python `Decimal` / BigInt 수기 검산값.
- 회귀 스펙 13종: `builtin-tests.spec.js`, `financial-validation.spec.js`, `browser-smoke.spec.js`, `ui-ux-v59.spec.js`, `data-integrity-recovery-v60.spec.js`, `search-and-palette-v601.spec.js`, `perf-v61.spec.js`, `advanced-analysis-v62.spec.js`, `design-ux-v621.spec.js`, `terminal-v622.spec.js`, `hotfix-v6221-pwa-drawer.spec.js`, `operational-assurance-v623.spec.js`, `valuation-v63.spec.js`.
- `.github/workflows/ci-validation.yml`: PR·Push 시 Chromium + WebKit 자동 실행 CI.

### 미구현 기능 (명시적 구분)
- **실서비스(Open DART·운영 Supabase) 라이브 자동 통합 테스트**: 미구현 (CI 및 `operational-assurance-v623.spec.js`는 격리된 모의 HTTPS/합성 데이터 기반 검증에 한정)
- **서버 측 백엔드 소스 관리**: Supabase Edge Function(`fi-api`), DB 스키마/RLS 마이그레이션 SQL, 로컬 Python 서버 소스는 본 저장소에 미포함

---

## 4. 데이터 흐름 및 영속화 계층

1. **공시 데이터 조회**:
   - 클라우드 모드에서 로그인 완료 후 `fiCloudApi`가 Supabase 세션 JWT를 첨부해 `POST <SUPABASE_URL>/functions/v1/fi-api`를 호출한다.
   - 조회된 연간/분기 원자료(`raw`, `sj_div` 등)는 기업 메타데이터(기업코드, 연도, 연결/별도, 통화, 접수번호)와 함께 메모리에 적재된다.
2. **로컬 저장 (`localStorage`)**:
   - 계정별 격리 식별자: `window.fi13Account()` = `<supabase_url>.<user.id>`
   - 연구 프로젝트: `fi.research.v13.<account>` (`FI_RESEARCH_V13`)
   - 클라우드 복구 스냅샷: `fi.cloud.recovery.v1.<account>`
   - 동기화 메타데이터: `fi.research.sync.v41.<key>`
3. **클라우드 동기화 (Supabase)**:
   - 워크스페이스(`fi_workspace`): 관심기업(`favorites`), 조회 이력(`history`), 밸류에이션 시나리오(`scenarios`)를 `user_id` 기준으로 저장하며 `revision` 번호 비교로 충돌을 감지한다.
   - 연구 워크스페이스(`fi_research_workspace_v41`): V41 동기화 분류 규칙에 따라 계정 인증 확인 후 저장한다.
4. **백업·복원 및 외부 반출**:
   - 워크스페이스 백업: `FI_WORKSPACE_V1` JSON (가져오기 시 1,000,000 바이트 상한 검사).
   - 연구/감사/리뷰 내보내기: JSON 백업, CSV, HTML 보고서(`FI-*-report.html`), 감사조서 초안(`FI-audit-draft-*.json`), AI 리뷰 요청 패킷(`FI-review-request.json`).
