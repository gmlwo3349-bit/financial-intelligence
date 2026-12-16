# PROJECT_STATE.md — 현재 프로젝트 상태·미해결 사항·재개 지점

본 문서는 현재 프로젝트의 검증된 기준 상태(Baseline), 구현/미구현 현황, 미해결 사항, 다음 세션 재개 지점을 기록합니다.

- 프로젝트 개요: [README.md](README.md)
- 개발 규칙·금융 검증 기준: [AGENTS.md](AGENTS.md)
- 아키텍처 상세: [ARCHITECTURE.md](ARCHITECTURE.md)
- 향후 로드맵: [MASTER_PLAN.md](MASTER_PLAN.md)

---

## V73.0 AI Disclosure Intelligence — Phase 1 최종 보완 및 V73.1 타당성 검토 (2026-12-16)

- 소유자 승인: V73.0 Phase 1 최종 보완 및 V73.1 읽기 전용 공급자·과금 타당성 검토(제한적 Final Freeze 예외). 실제 API 호출·결제·Secrets·운영 DB·서버 배포·병합 금지. PI·CPA 불변. V72.2 디자인·금융 엔진·인증·저장소·동기화 보존.
- 기준 `main`: `d25cae3` (PR #44 병합 완료) → PR #45 (`feat/v73-ai-disclosure-intelligence`, 병합 승인 대기).
- 보완 완료 사항: `PersistentBudgetStore` 다중 인스턴스 CAS 원자적 예약·정산 계약(`liveMode` 비영속 메모리 원장 차단), 전 재시도 사전 예약 및 비청구 확인(`nonBilledConfirmed`) 없는 자동 재시도 금지, 사용량 누락·모호한 사고 토큰·타임아웃·상한 초과 시 미확정 예약(`UNSETTLED_LOCKED`) 보존 및 실행 동결(`BUDGET_LEDGER_FROZEN`), 비키 SHA-256 무결성 vs TLS/인증 서버 신뢰 경계 분리, `BUILD_LOCK` 기본 비활성화(운영 브라우저 외부 AI 호출 0건) + `ApprovalProof` 증빙, `main` 병합 시 GitHub Pages 자동 배포(`legacy`, `main:/`) 운영 영향 검증, 서버 단위·동시성·실패 반례 스위트([ai-disclosure-server-unit-v73.spec.js](tests/ai-disclosure-server-unit-v73.spec.js)).
- V73.1 타당성 검토 ([V73_1_API_PROVIDER_BILLING_FEASIBILITY.md](docs/V73_1_API_PROVIDER_BILLING_FEASIBILITY.md)): Gemini Developer API vs Vertex AI 비교 완료. $300 GCP Free Trial은 2026-03부터 Gemini API 제외, Developer API Prepay는 적격 Cloud/구독 크레딧 적용 전 최소 $5 선결제 필수, 양 공급자 모두 실시간 0원 오차 하드 스톱 미제공(~10분 지연 / Vertex 네이티브 중단 없음). 소유자 결제 콘솔 실확인 전까지 **연구 동결** 기준 명시.
- 검증 구분: 합성 Mock 계약 검증(`SYNTHETIC_MOCK_CONTRACT`)만 완료; **실제 Gemini 정확도·JYP 공시 벤치마크는 미수행(`UNVERIFIED_PENDING_PHASE_3_APPROVAL`)**.

## 독립 검증 후보 (2026-12-13)

0a195e2 기준 test/fi-independent-quant ([PR #44](https://github.com/gmlwo3349-bit/financial-intelligence/pull/44)). DART 결측 연도 처리 및 기간 비교 수정 완료. 로컬 30건 통과, 병합 승인 대기. [검증·재개 기록](AI_HANDOFF.md). Final Freeze 유지.

## V72.2 UI 통합 후보 (2026-12-11)

- 소유자 승인: PR #42 디자인 확정 및 병합 이후 V72.2 운영 UI 연결 작업만 허용. 기존 Final Freeze의 계산·보안·데이터·인프라 제한 유지.
- 기준 main: `92368826a322a7e9b4f073019b859d18c5ab8fe3` (PR #42 병합, CI 성공). 운영 진입점 UI 연결은 본 후보 PR의 범위이며 아직 운영 배포 완료가 아님.
- 원본 금융 엔진/보고서 버전 및 인증·저장 키 유지. 배포 전 전체 CI와 소유자 승인, 배포 후 인증 DART/SEC·동기화 수동 확인 필요.

## 1. 기준 스냅샷 (Baseline)

| 항목 | 현재 상태 (검증됨) |
| --- | --- |
| 저장소 | `gmlwo3349-bit/financial-intelligence` (`public`) |
| 운영 기준 버전 | **V72.1** (Final Assurance — JS/Python 3.15 브리지 해시 3대 회귀 수정 · SEC/DART/가치평가/경과/모바일/저장소/보안 최종 보증 · 미검증 실운영 항목 명시) |
| `main` 최신 커밋 | `724872c` (PR #38 `feat/v72.0-fi-pi-research-bridge` 병합 완료, 2026-12-07) |
| 활성 작업 브랜치 | `fix/v72.1-final-assurance` (`724872c` 기준 분기, PR 검토 대기 — 미병합) |
| 운영 모드 | **V72.1 Final Freeze (최종 동결 · 유지보수 모드)** — 신규 기능·운영 설정·Secret 변경 중단, 소유자 수동 검증 체크리스트([FINAL_FREEZE_AND_OWNER_CHECKLIST_V721.md](docs/FINAL_FREEZE_AND_OWNER_CHECKLIST_V721.md)) 기준 운영 |
| 배포 환경 | GitHub Pages 활성 (`https://gmlwo3349-bit.github.io/financial-intelligence/`, `main` 브랜치 `/` 자동 빌드) |
| GitHub Actions | `pages-build-deployment` + `ci-validation.yml` (Chromium + WebKit, PC·모바일 **352건** 자동 검증) |
| 브랜치 보호 규칙 | `main` `protected: false`, Rulesets `[]` (**미설정** — 권장 절차 [BRANCH_PROTECTION_AND_OPS_CHECKLIST.md](docs/BRANCH_PROTECTION_AND_OPS_CHECKLIST.md) 추가) |

### 저장소 파일 구성
- 애플리케이션 파일 (무빌드 정적 구조, [ADR-001](docs/ADR-001-no-build-modularization.md), [ADR-002](docs/ADR-002-v61-1-mobile-webkit-perf.md)):
  - `README.md` (미수정)
  - `manifest.webmanifest` (PWA 매니페스트, `short_name: "FI"`, 상대 경로 `./assets/icons/fi-icon-v2-192.png?v=65.0`·`fi-icon-v2-512.png?v=65.0`, 독립형 유지)
  - `assets/icons/` (V63.0 branding hotfix: 원래 FI/PI 기획안의 차콜 바탕·밝은 회색 라운드 타일·짙은 FI 모노그램 복원. `fi-icon-v2.svg`, `apple-touch-icon-v2-180.png`, `fi-icon-v2-192.png`, `fi-icon-v2-512.png`; 이전 경로 보존. 실제 iOS 홈 화면 재등록 확인 필요)
  - `index.html` (V65.0 버전/캐시버스팅 `?v=65.0` 동기화, `<body>` `<style>` 0개, `fi-valuation-v63.js`·`fi-research-v65.js` `defer` 로드, `V62.2.1` PWA/iOS 홈 화면 아이콘 및 모바일 드로어 보존, 기존 금융 계산/저장 키/인증 무변경)
  - `styles/fi-theme.css` (V60.1 팔레트·V61.1 containment·V62.0 카드·V62.1 토큰·V62.2 Prototype A 터미널 + V62.2.1 모바일 드로어 + V63.0 Valuation 스타일 + **V65.0 Research Intelligence `.fi65-*` 스타일**)
  - `scripts/fi-workspace.js` (V59 7그룹·모바일 내비게이션 + V61.1 옵저버 생명주기 + V62.1 검색 콤보박스 + V62.2 상단 커맨드/동기화 + V62.2.1 드로어 + V63.0/V65.0 지연 렌더 훅, `defer`)
  - `scripts/fi-integrity.js` (V60.0 `fi60ValidateFiling` + V62.3 `fi623Integrity` + V63.0 `filingYearDelta` 정상 접수연도 구분, `defer`)
  - `scripts/fi-advanced.js` (V62.0 Piotroski F-Score·확장 DCF 민감도·감사 추적 계산 분해·시나리오 요인 분해 `window.fi62Advanced`, `defer`)
  - `scripts/fi-valuation-v63.js` (V63.0 Valuation Intelligence: Hamada Beta, FCFF/WACC & Exit TV, $K_e$ 직접 FCFE, 피어 필터 상대가치, Reverse DCF, 상관 Cholesky Seeded Monte Carlo, 업종 적합성, 임의 평균 없는 모형 대사, `window.fi63Valuation`, `defer`)
  - **`scripts/fi-research-v65.js`** (**V65.0 Research Intelligence**: 기업 리서치 워크스페이스, 투자 논리, 1차 공시 출처 검증·허위 데이터 방지, 근거 연결 매출 드라이버·5Y 실적 예측, V64 검증 엔진 재사용 시나리오 평가, Forecast-vs-Actual 추적, 가치평가 이력·Diff, 계정 격리 저장소 `fi.research.v65.<scope>`, `window.fi65Research`, `defer`)
  - **`scripts/fi-audit-v66.js`** (**V66.0 Audit Intelligence**: KSA/ISA 230·240·315·320·330·450·500·530 기반 통합 교육용 모의감사 워크플로 — 중요성·주장·RMM·감사절차·시드 표본·증거·`BigInt` 후보/확정 분리 왜곡표시·감사조서·SHA-256 해시, `window.fi66Audit`, `defer`)
  - **`scripts/fi-ma-v67.js`** (**V67.0 Advanced Valuation & M&A**: APV·Residual Income·EVA·시너지·인수가치/최대입찰가·EPS 증감·딜 민감도·이중계산 차단·인증 클라우드 동기화, `window.fi67Ma`, `defer`)
  - **`scripts/fi-report-v68.js`** (**V68.0 Professional Reporting**: 6종 근거 연결 전문 보고서 `EQUITY_RESEARCH`/`VALUATION`/`MOCK_AUDIT`/`FINANCIAL_DD`/`MA_MEMORANDUM`/`EXECUTIVE_SUMMARY`, 임의 결론 금지, A4 인쇄/PDF 출력, `SHA-256` 해시, `window.fi68Report`, `defer`)
  - **`scripts/fi-industry-v69.js`** (**V69.0/V69.1/V70.0 Industry Intelligence**: 6개 업종 KPI, 동일 연도·통화·회계기준 피어 비교, OCF/FCF 분리, 통화 기반 회계기준 추측 제거, 연결/별도·결산일·출처 검증 가드, 활성 기업 타깃 연동, HTML Blob 보고서 출력, `window.fi69Industry`, `defer`)
  - **`scripts/fi-sec-v70.js`** (**V70.0/V70.1 Global Financial Data Intelligence**: SEC EDGAR Ticker/CIK 검색→기업 선택→인증 프록시 워크플로, Submissions/Company Facts, `acceptanceDateTime` 기반 Point-in-Time, Rate Limiting·TTL 캐시·재시도, `window.fi70Sec`, `defer`)
  - **`scripts/fi-accounting-v701.js`** (**V70.1 Global Accounting Normalization**: DART/SEC 재무제표 정규화, 분기/YTD/TTM 산출, 통화·단위 표준화, 지배자본/비지배지분(NCI) 분리, 기말실제/가중평균 주식수 분리, 현금/비현금 CAPEX 분리, 교차공시 비교감사, `window.fi701Norm`, `defer`)
  - **`scripts/fi-global-research-v71.js`** (**V71.0 Global Research**: 미국 SEC EDGAR 다년도 재무제표·비율·CAGR·출처 메타데이터 기존 FI 엔진 통합, 복수 통화/미확인 NCI/비현금 CAPEX 차단, 샘플 데이터 오염 방지 `verifyNoSampleContamination`, `window.fi71Global`, `defer`)
  - **`scripts/fi-global-valuation-v711.js`** (**V71.1 Global Valuation**: USD FCFF/FCFE DCF·APV·EVA·RI·Reverse DCF·Seeded Monte Carlo, 통화 일치 할인율·신뢰 주식수·업종별 EV 차단·시장 출처·명시 가정·샘플 오염 차단, `window.fi711Valuation`, `defer`)
  - **`scripts/fi-global-industry-v712.js`** (**V71.2 Global Industry & Peer Analysis**: DART/SEC 크로스보더 피어 비교, 회계기준/연결/결산일 정렬, 명시적 FX, 시장 출처, 금융/비금융 분리, R-7 백분위 & Tukey 이상치 통제, `window.fi712GlobalIndustry`, `defer`)
  - **`scripts/fi-global-report-v713.js`** (**V71.3 Global Research Report**: V71.0 재무·이익의 질 + V71.1 가치평가·민감도 + V71.2 피어·회계차이·리스크 통합 보고서, 사실/추정 분리, 경과/불완전/통화·기업 불일치/샘플 차단, SHA-256 & A4 인쇄 HTML, `window.fi713GlobalReport`, `defer`)
  - **`scripts/fi-pi-bridge-v72.js`** (**V72.0 FI–PI Research Bridge**: PI `fi_pi.research_bridge.v1` 호환 읽기 전용 JSON 익스포트, PI `encode()` 일치 결정론적 `SHA-256`, 사실/추정 분리, 금지 자격증명·경과·혼합·샘플·자동매매 차단, `window.fi72PiBridge`, `defer`)
  - **`supabase/functions/fi-api/index.ts` & `sec-edgar-proxy.ts`** (**V70.2 참조 소스 전용 — 운영 미배포**: 기존 `fi-api` 5개 DART `POST { path, params }` 라우터 보존 + 인증 `/api/sec/*` 통합, Rate Limiter·TTL 캐시·재시도, 격리 배포/인증 스모크/롤백 가이드 [SEC_PRODUCTION_READINESS_V702.md](docs/SEC_PRODUCTION_READINESS_V702.md))
  - `cloud-config.js` (미수정, `sb_publishable_` 키만 포함)
- 자동 검증·CI 파일:
  - `package.json` (`72.1.0`), `package-lock.json`, `playwright.config.js` (Chromium + WebKit)
  - `tests/static-server.mjs`, `tests/fixtures/financial-validation.json`, `tests/fixtures/v62-advanced-validation.json`, `tests/fixtures/v63-valuation-golden.json`, `tests/fixtures/v64-public-filings-validation.json`, `tests/fixtures/v661-audit-golden.json`, `tests/fixtures/v67-ma-golden.json`, `tests/fixtures/v69-industry-golden.json`, `tests/fixtures/v70-sec-edgar-golden.json`, `tests/fixtures/v701-accounting-normalization-golden.json`, `tests/fixtures/v72-fi-pi-bridge-golden.json`
  - `tests/builtin-tests.spec.js`, `tests/financial-validation.spec.js`, `tests/browser-smoke.spec.js`, `tests/ui-ux-v59.spec.js`, `tests/data-integrity-recovery-v60.spec.js`, `tests/search-and-palette-v601.spec.js`, `tests/perf-v61.spec.js`, `tests/advanced-analysis-v62.spec.js`, `tests/design-ux-v621.spec.js`, `tests/terminal-v622.spec.js`, `tests/hotfix-v6221-pwa-drawer.spec.js`, `tests/operational-assurance-v623.spec.js`, `tests/valuation-v63.spec.js`, `tests/model-validation-v64.spec.js`, `tests/research-v65.spec.js`, `tests/research-assurance-v651.spec.js`, `tests/audit-intelligence-v66.spec.js`, `tests/audit-assurance-v661.spec.js`, `tests/ma-valuation-v67.spec.js`, `tests/reporting-v68.spec.js`, `tests/reporting-assurance-v681.spec.js`, `tests/industry-v69.spec.js`, `tests/industry-terminal-v691.spec.js`, `tests/sec-edgar-v70.spec.js`, `tests/accounting-normalization-v701.spec.js`, `tests/sec-production-readiness-v702.spec.js`, `tests/sec-search-ui-v7022.spec.js`, `tests/sec-coherent-period-v7023.spec.js`, `tests/global-research-v71.spec.js`, `tests/global-valuation-v711.spec.js`, `tests/global-industry-v712.spec.js`, `tests/global-report-v713.spec.js`, `tests/fi-pi-bridge-v72.spec.js`, `tests/final-assurance-v721.spec.js`
  - `scripts/validation/v64_reference_models.py`, `docs/validation/FI_V64_Reference_Workbook.xlsx`, `scripts/validation/v67_ma_reference_models.py`, `docs/validation/FI_V67_MA_Reference_Workbook.xlsx`, `scripts/validation/v69_industry_reference.py`
  - `.github/workflows/ci-validation.yml`
- 인수인계·거버넌스·아키텍처 문서:
  - `AGENTS.md`, `AI_HANDOFF.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md`, `ARCHITECTURE.md`, `SECURITY.md`, `CHANGELOG.md`, `docs/FINAL_FREEZE_AND_OWNER_CHECKLIST_V721.md`, `docs/ADR-001-no-build-modularization.md`, `docs/ADR-002-v61-1-mobile-webkit-perf.md`, `docs/BRANCH_PROTECTION_AND_OPS_CHECKLIST.md`, `docs/VALUATION_METHODOLOGY_V63.md`, `docs/FINANCIAL_MODEL_VALIDATION_V64.md`, `docs/RESEARCH_INTELLIGENCE_V65.md`, `docs/RESEARCH_ASSURANCE_V651.md`, `docs/AUDIT_INTELLIGENCE_V66.md`, `docs/AUDIT_ASSURANCE_V661.md`, `docs/ADVANCED_VALUATION_MA_V67.md`, `docs/PROFESSIONAL_REPORTING_V68.md`, `docs/REPORTING_ASSURANCE_V681.md`, `docs/INDUSTRY_INTELLIGENCE_V69.md`, `docs/INDUSTRY_TERMINAL_V691.md`, `.github/pull_request_template.md`, `.gitignore`

---

## 2. 구현 현황 vs 미구현 현황 요약

세부 엔진 구조는 [ARCHITECTURE.md](ARCHITECTURE.md), 검증 원칙은 [AGENTS.md](AGENTS.md), 보안 경계 감사는 [SECURITY.md](SECURITY.md) 참조.

| 영역 | 상태 | 확인된 범위 / 비고 |
| --- | :---: | --- |
| 무빌드 점진 모듈화 · Mobile WebKit 최적화 · 옵저버 생명주기 | **구현됨 (V61.1)** | 강제 동기 리플로 제거, 연구 UI 지연 초기화(`ensureFi13Ui`/`fi61InitResearchTabs`), `headerMo`/`pageMo` 생명주기, CSS containment — Mobile WebKit `DCL` `-40.9%` (`208ms→123ms`), 연구/가치평가 전환 `-52%`/`-55%` ([ADR-002](docs/ADR-002-v61-1-mobile-webkit-perf.md)) |
| 재무분석·공시 조회 (14개 페이지, 7그룹 내비게이션) | **구현됨 (V62.2 터미널 전환)** | Prototype A Swiss-Grid 고밀도 터미널(`228px` 레일, `48px` 커맨드 상단바 `#fi622CmdSearch`/`#fi622CloudBtn`, 인라인 KPI 티커, 클라우드 패널 기본 접힘, 모바일 `44px+` 링크·체크박스, 테이블 스크롤 힌트) |
| **iOS 홈 화면 앱 아이콘 · PWA 매니페스트 · 모바일 드로어 복구** | **구현됨 (V62.2.1 · V63.0 브랜딩 핫픽스)** | `apple-touch-icon-v2-180.png` + `fi-icon-v2-192/512.png` + 모노크롬 `fi-icon-v2.svg?v=63.0-brand1`(`#292929`/`#e6e6e6`, 세이지 밑줄 제거), `short_name="FI"`, 모바일 드로어 복구. 라이브 HTTP 200·해상도 확인(V63.1), 실기기 iOS 홈 화면 재등록은 **수동 확인 필요** |
| 기업 검색 최적화 (`fi601Search`) | 구현됨 (V60.1 보존) | 로컬 인덱스·5분 캐시(`<100ms`), `180ms` 디바운스, 정확 일치 우선 랭킹, stale 응답 차단, 재무 조회 분리 |
| 공시 무결성·출처·정정공시 검증 (`fi60ValidateFiling`) | 구현됨 (V60.0 보존) | 완전성·복수통화·중복계정·재무상태표 등식·출처(`rcept_no`)·복수 정정공시 탐지 |
| 백업 호환성·원자적 복원·충돌/오프라인 격리 | 구현됨 (V60.0 보존) | `FI_WORKSPACE_V1`·`FI_RESEARCH_V13` UTF-8 BOM 호환, `apply()` 롤백, 오프라인 가드, 리비전 충돌 보호 |
| 기본/고급 DCF · WACC · SOTP · Altman · Beneish | 구현됨 (계산 무변경) | V58 독립 검산 fixture 전 항목 일치 유지 |
| **Piotroski F-Score · 확장 DCF 민감도 · 계산 분해 · 시나리오 요인 분해** | **구현됨 (V62.0)** | `scripts/fi-advanced.js`(`window.fi62Advanced`, 활성 페이지 지연 렌더): Piotroski 9신호(결측 0점 보간 금지), 마진×CAPEX/운전자본 5×5 및 Tornado, WACC·FCFF·EV 감사 분해 JSON, Base 대비 Δ·요인 분해 |
| 브라우저 내장 자체 테스트 | 구현됨 | `f13Test`(11건), `x50RunAll`(17모듈 231건), `v57Tests`(9건) — 모두 100% PASS |
| **독립 검산 · UI/UX · 무결성 · 검색 · 성능 · 고급분석 · 터미널 · 가치평가 · V64 공개공시 · V65/V65.1 리서치 · V66/V66.1 모의감사 · V67 M&A · V68/V68.1 보고서 · V69/V69.1 산업 CI** | **구현됨 (V69.1 확장)** | Chromium + WebKit, PC·모바일 **244/244 PASS** (`320–1440px` 6개 뷰포트 오버플로 0px, 모바일 `<44px` 터치 타겟 0건, V64·V67·V69 Python 50자리 Decimal 독립 검증, V69.1 터미널 UI·SVG 차트·인증 동기화 12건 통과) |
| **V69.0 Industry Intelligence (업종 KPI · 피어 벤치마킹 · 산업 보고서)** | **구현됨 (V69.0)** | `scripts/fi-industry-v69.js`(`window.fi69Industry`): 동일 연도·통화·회계기준(K-IFRS/US-GAAP/IFRS) 비교 강제·허위/가상 피어 차단, 6개 업종 KPI·R-7 백분위·밸류에이션 분포(Tukey·금융업 EV 차단)·경쟁지위·사이클·근거 연결 리스크 & 보고서, Python 50자리 Decimal 검증, V68.1 4대 보완 및 `V69.0` 동기화 ([INDUSTRY_INTELLIGENCE_V69.md](docs/INDUSTRY_INTELLIGENCE_V69.md)) |
| **V68.1 Reporting Assurance (실엔진 연계 · 스냅샷 `SHA-256` · A4 한국어 PDF)** | **구현됨 (V68.1)** | `scripts/fi-report-v68.js`(`version: 68.1.0`): `gatherLiveContext()` 실엔진(Valuation/M&A/FDD/Research/Audit) 연동 + 기업/기간/통화 정합성 검증(`checkContextConsistency` 불일치 격리), 보고서 스냅샷 이력(`fi.report.v68.<scope>`) & `SHA-256` 변조 탐지(`verifyReportSnapshot`), A4 `@page` 페이지네이션·한국어 타이포그래피, Flaky 테스트 2건 해결 및 `V68.1` 동기화 ([REPORTING_ASSURANCE_V681.md](docs/REPORTING_ASSURANCE_V681.md)) |
| **V68.0 Professional Reporting (6종 전문 보고서 · 인쇄/PDF)** | **구현됨 (V68.0)** | `scripts/fi-report-v68.js`(`window.fi68Report`): `EQUITY_RESEARCH`·`VALUATION`·`MOCK_AUDIT`·`FINANCIAL_DD`·`MA_MEMORANDUM`·`EXECUTIVE_SUMMARY` 6종 근거 연결 보고서, 임의 결론 금지·결측 명시, A4 인쇄/PDF 출력, `SHA-256` 해시, V67 통화/단위·비보간·시장출처·GAAP 라벨 보완 및 `V68.0` 동기화 ([PROFESSIONAL_REPORTING_V68.md](docs/PROFESSIONAL_REPORTING_V68.md)) |
| **V67.0 Advanced Valuation & M&A** | **구현됨 (V67.0)** | `scripts/fi-ma-v67.js`(`window.fi67Ma`): APV(무차입+절세-재무곤경), Residual Income(Clean-Surplus), EVA($EV=IC_0+MVA \equiv FCFF$), 시너지·인수가치/최대입찰가·EPS 증감/손익분기 시너지·2D 딜 민감도, 이중계산 차단·사실/가정 분리, Python 50자리 Decimal + Excel 16수식 검증, `fi_research_workspace_v41` 인증 클라우드 동기화 통합 및 `V67.0` 동기화 ([ADVANCED_VALUATION_MA_V67.md](docs/ADVANCED_VALUATION_MA_V67.md)) |
| **V66.1 Audit Assurance (MUS 무편향 · 질적 판단 · 클라우드 동기화)** | **구현됨 (V66.1)** | `scripts/fi-audit-v66.js`(`version: 66.1.0`): 무편향 기각 표본추출 `uniformBigIntZeroBased`(대규모 `BigInt` MUS 편향 제거), 법인 정책 예시 범위 vs KSA/ISA 기준 요건 분리, 질적 왜곡표시·전문가 판단(CTT 미만 질적 중요성 보존), 오해 유발 준수 문구 제거(`mockProcedureChecklistPassed`), `fi_research_workspace_v41` 인증 클라우드 동기화·복구 통합 및 Flaky 테스트 2건 해결 ([AUDIT_ASSURANCE_V661.md](docs/AUDIT_ASSURANCE_V661.md)) |
| **V66.0 Audit Intelligence (KSA/ISA 통합 교육용 모의감사)** | **구현됨 (V66.0)** | `scripts/fi-audit-v66.js`(`window.fi66Audit`, 교육용 모의감사 전용): KSA/ISA 230·240·315(Revised 2019)·320·330·450·500·530 통합 워크플로(중요성·주장·RMM·감사절차·시드 표본·증거·`BigInt` 후보/확정 분리 왜곡표시·SHA-256 감사조서), V65.1 SEC submitter-CIK 수정 및 체크섬 한계 문서화, `V66.0` 버전/캐시버스팅 동기화 ([AUDIT_INTELLIGENCE_V66.md](docs/AUDIT_INTELLIGENCE_V66.md)) |
| **V65.1 Research Assurance (공시 신원 · 근거 분리 · 이력 무결성 · Supabase 동기화)** | **구현됨 (V65.1)** | `scripts/fi-research-v65.js`(`version: 65.1.0`): 실제 DART/SEC 공시 신원 검증(`verifyFilingIdentity`/`verifyFilingIdentityRemote`), `VERIFIED`/`DECLARED`/`UNVERIFIED` 3단계 근거 분리(`summarizeEvidenceTiers`), 예측 이력 해시체인·변조 탐지(`recordForecastSnapshot`/`verifyForecastHistoryIntegrity`), 기존 `fi_research_workspace_v41` 인증 동기화 통합(`sync.inspectCloudSync`/`pushCloudSync`/`pullCloudSync`, CAS·SHA-256·복구 지점·레거시 V13 무손실·계정 격리) ([RESEARCH_ASSURANCE_V651.md](docs/RESEARCH_ASSURANCE_V651.md)) |
| **V65.0 Research Intelligence (기업 리서치 워크스페이스)** | **구현됨 (V65.0)** | `scripts/fi-research-v65.js`(`window.fi65Research`, `research` 페이지 지연 마운트): 1차 공시 출처 검증(`PRIMARY_FILING`/`NON_PRIMARY_DEMO`/`UNVERIFIED`)·허위 근거 차단, 투자 논리, 근거 연결 매출 드라이버(`unallocatedResidual` 명시)·5Y 실적 예측(주식수 결측 시 `EPS=null`), V64 검증 엔진 재사용 시나리오 평가(금융업 FCFF 차단·`blendedTarget` 금지), Forecast-vs-Actual(`MAE`/`MAPE`/`biasPct`/`hitRate5Pct`), 가치평가 이력·Diff, 계정 격리 저장소 `fi.research.v65.<scope>` 및 `V65.0` 버전/캐시버스팅 동기화 ([RESEARCH_INTELLIGENCE_V65.md](docs/RESEARCH_INTELLIGENCE_V65.md)) |
| **V64.0 공개 공시 기반 금융모형 독립 검증** | **구현됨 (V64.0)** | 삼성전자(FY25 K-IFRS)·Apple·Microsoft·Alphabet·JPMorgan(FY24 SEC 10-K) 감사 공시 기준 회계항등식·비율·DuPont·Piotroski·Altman·Beneish·DCF/FCFF/FCFE/Hamada/Comps/Reverse/Seeded MC/금융업 차단·DDM/PBR 전 항목 허용오차 내 일치 ([FINANCIAL_MODEL_VALIDATION_V64.md](docs/FINANCIAL_MODEL_VALIDATION_V64.md)) |
| **Supabase·DART 격리 통합 검증 및 성능 가드** | **구현됨 (V62.3)** | `tests/operational-assurance-v623.spec.js` (`https://fi-test.local/` 모의 HTTPS 환경): Supabase 로그인/계정 격리(`uid-a`↔`uid-b`)·CAS 충돌·복구 키 분리, `fi-api` JWT/401/403/429/CORS/오프라인 격리, Desktop/Mobile Chromium+WebKit 성능 프로파일링 (`DCL 130–379ms`, `load 154–408ms`, `#demo 20–49ms`, `nav5Ms 9–181ms`, `body <style>=0`, `forcedReflowAvoided>=1`) |
| **V63.0 Valuation Intelligence (모형·불확실성·대사)** | **구현됨 (V63.0)** | `scripts/fi-valuation-v63.js`(`window.fi63Valuation`): `valModel` 재사용 기반 Hamada Beta, FCFF/WACC & Exit TV, $K_e$ 직접 FCFE(무차입 항등 + 이중차감 차단), 유효 피어 필터 상대가치(`PER`/`PBR`/`EV/EBITDA`/`EV/EBIT`), Reverse DCF 이분법 수렴, 상관 Cholesky Seeded Monte Carlo(무효 표본 사유·비율 공개), 업종 적합성 및 임의 평균 없는 모형 대사 ([VALUATION_METHODOLOGY_V63.md](docs/VALUATION_METHODOLOGY_V63.md)) |
| **운영 읽기 전용 점검 (V63.1 Production Assurance)** | **부분 확인 · 서버 내부 미검증** | 라이브 Pages(`manifest`·`v2` 아이콘·`cloud-config.js` `sb_publishable_` 전용) HTTP 200 및 4개 MCP(`playwright`, `chrome-devtools`, `context7`, `firecrawl`) 동작 확인. PostgREST 비인증 `GET` `401`(`42501`/`PGRST301`), `fi-api` CORS(`204`/`403` 비와일드카드 `ACAO`)·`GET` `405`·무/변조 JWT `401`, `opendart.fss.or.kr` 직접 도달성(HTTP 200) 확인. 단, **인증 RLS(`pg_tables`/`pg_policies`), `anon` 쓰기, `429` Rate Limit, DART Secret, 인증 후 DART 프록시 왕복은 미검증** |
| **실서비스(DART/Supabase) 라이브 자동 통합 테스트** | **미구현** | 로컬·모의 HTTPS 격리 검증에 한정 (`*.supabase.co` 운영 호출 차단) |
| **연구 엔진(`fi13Script`) 분리 / 번들러 파이프라인** | **동결 / 보류 (V63.0 Freeze)** | `fi13Script`(274 KB) 구조 리팩터링 중단, 무빌드 정적 배포 구조 유지 |

---

## 3. 미해결 사항 · 잔여 운영 보안 점검 및 리스크 (Open Issues)

1. **GitHub `main` 브랜치 보호 미설정 (높음 · 설정 미변경 · 운영자 수동 점검 대상)**: `main` 푸시 시 GitHub Pages 운영 사이트에 즉시 반영되므로, [BRANCH_PROTECTION_AND_OPS_CHECKLIST.md](docs/BRANCH_PROTECTION_AND_OPS_CHECKLIST.md) 템플릿으로 PR 필수 및 `Playwright Financial & UI/UX Validation (Chromium + WebKit, PC + Mobile)` 필수 체크 설정이 필요함.
2. **외부 백엔드 운영 보안 잔여 미검증 항목 (높음 · 설정 미변경 · 운영자 수동 점검 대상)**: V63.1 읽기 전용 외부 점검으로 비인증 PostgREST `401` 및 `fi-api` JWT `401`/CORS `204`·`403`/`GET` `405`는 확인되었으나, 저장소 외부(Supabase 대시보드/Secrets)에서 관리되는 아래 항목은 **미검증**이며 운영자가 [SECURITY.md](SECURITY.md) 및 [BRANCH_PROTECTION_AND_OPS_CHECKLIST.md](docs/BRANCH_PROTECTION_AND_OPS_CHECKLIST.md) SQL/체크리스트로 직접 확인해야 함:
   - PostgreSQL RLS (인증 세션 기준): `fi_workspace`, `fi_research_workspace_v41` 테이블의 `pg_tables.rowsecurity = true`, `auth.uid() = user_id` SELECT/INSERT/UPDATE/DELETE 정책, 타 계정 교차 접근 차단 및 `anon` 쓰기 차단.
   - Edge Function `functions/v1/fi-api`: IP/사용자 기준 Rate Limit(`429` 임계치), Open DART API Key Secret 격리·로테이션 이력 및 인증 세션 기반 실제 DART 프록시 왕복(실기기 iOS 홈 화면 재등록 포함).
3. **`fi13Script`(`274 KB`) 잔여 결합 리스크 (낮음 · 동결)**: V63.0 기능 동결에 따라 신규 모듈 분리·리팩터링을 중단하고 기존 동작을 보존한다.
4. **실서비스 연동 자동 테스트 부재 (낮음)**: Open DART 공시 조회 및 운영 Supabase 동기화는 수동 스모크 테스트 대상.
5. **과거 Git 이력 제한 (낮음)**: `V9.3.1` 이전 및 일부 중간 버전은 과거 웹 업로드 방식으로 줄 단위 Diff 추적 불가.

---

## 4. 다음 세션 재개 지점 (Research & Maintenance Mode Policy)

1. **V63.0 기능 동결 · 연구 및 유지보수 모드 운영 기준**:
   - **동결 기준선**: `V63.0` (`main` `606e6dd`, PR #13 병합 및 GitHub Pages 배포 완료).
   - **허용 수정 범위**: **중대한 버그(Material Bugs), 금융·회계 계산 오류, 보안 취약점, 데이터 무결성/복구 결함**에 한정하여 최소 범위(surgical)로 수정하고 회귀 검증을 수행한다.
   - **중단/금지 범위**: 신규 기능 개발, UI 개편, 비필수 리팩터링, 기존 계산 엔진(`V57.0–V63.0`)·저장소 키·UI·`cloud-config.js` 및 외부 운영 설정 임의 변경 금지.
2. **운영자 수동 보안 점검 대상 (설정 변경 없이 문서화만 유지)**:
   - GitHub `main` 브랜치 보호 규칙 적용 검토 및 Supabase 대시보드 RLS / `fi-api` Edge Function(JWT·CORS·Rate Limit·DART Secret·`anon` 권한) 직접 점검([BRANCH_PROTECTION_AND_OPS_CHECKLIST.md](docs/BRANCH_PROTECTION_AND_OPS_CHECKLIST.md)).
