# MASTER_PLAN.md — 향후 개발 로드맵

본 문서는 `FINANCIAL INTELLIGENCE · V70.2`의 안정성과 확장성을 높이기 위한 단계별 향후 로드맵입니다.
**모든 핵심 로직 수정·방법론 변경·인프라 변경은 사전 사용자 승인 후 착수**하며, V57.0–V65.1 기존 기능·데이터·Supabase 동기화 호환성 보존을 최우선 원칙으로 합니다([AGENTS.md](AGENTS.md) 참조).

- 현재 상태 및 미해결 사항: [PROJECT_STATE.md](PROJECT_STATE.md)
- 아키텍처 기준: [ARCHITECTURE.md](ARCHITECTURE.md)
- 보안 점검 항목: [SECURITY.md](SECURITY.md)

---

## 운영 상태: V63.0 기능 동결 · 연구 및 유지보수 모드 (2026-12-05)

- **동결 기준선**: `V63.0` (`main` `606e6dd`, PR #13 병합 및 GitHub Pages 실배포 완료). 모든 기존 엔진·데이터·UI(`V57.0–V63.0`)와 저장소 키, `cloud-config.js`, 외부 운영 설정을 보존한다.
- **유지보수 허용 범위**: 신규 기능 개발·UI 개편·구조 리팩터링을 동결하고, **중대한 버그(Material Bugs), 금융·회계 계산 오류, 보안 취약점, 데이터 무결성/복구 결함** 수정만 최소 범위로 허용한다.
- **잔여 운영 보안 점검 항목 (설정 미변경 · 운영자 수동 확인 필요)**:
  1. GitHub `main` 브랜치 보호 규칙 (`protected: false` → PR·CI 필수 체크 적용 검토)
  2. Supabase PostgreSQL RLS (`fi_workspace`, `fi_research_workspace_v41` 테이블 `rowsecurity` 및 `auth.uid() = user_id` 정책, `anon` 비인증 쓰기 차단)
  3. Edge Function `functions/v1/fi-api` (서버 측 JWT 인증 `401`, CORS 허용 오리진 제한, Rate Limit `429`, Open DART API Key Secret 격리 및 키 로테이션)
  - 상세 절차 및 SQL: [SECURITY.md](SECURITY.md), [BRANCH_PROTECTION_AND_OPS_CHECKLIST.md](docs/BRANCH_PROTECTION_AND_OPS_CHECKLIST.md) 참조.

---

## Phase 0. 거버넌스·인수인계 및 운영 안전장치 (진행 중)

- [x] `docs/ai-handoff-system` 브랜치에서 인수인계 문서 체계 9종 구축 및 `main` 병합 (`ccfea8c`, PR #1)
- [ ] `main` 브랜치 보호 규칙(PR 필수, 직접 푸시 차단, CI 필수 체크) 설정 — 현재 **미설정**
- [x] 웹 삭제·재업로드 방식 중단 및 브랜치 → PR 워크플로 전환

---

## Phase 1. 자동화 회귀 테스트·금융 검산·프리미엄 UI/UX (V58.0–V59.0 병합 완료)

- [x] **헤드리스 브라우저 CI 및 금융 골든 테스트 (V58.0, `4dcbf52`, PR #2 병합)**
- [x] **프리미엄 금융 리서치 터미널 UI/UX 및 WebKit CI 확장 (V59.0, `1325379`, PR #3 병합)**

---

## Phase 2. 데이터 무결성·보안 경계·복구 신뢰성 및 검색/테마 정제 (V60.0–V60.1 병합 완료)

목표: 공시 무결성, 백업/복원 원자성, 동기화 실패·오프라인 격리를 강화하고 V58 팔레트 복원 및 기업 검색 응답 지연을 최적화한다.

- [x] **데이터 무결성·복구·보안 경계 감사 (V60.0, `8b17871`, PR #4 병합)**: `fi60ValidateFiling`, `apply()` 원자적 롤백, 오프라인/BOM 가드, [SECURITY.md](SECURITY.md) 2.3항 감사표 및 44/44 CI.
- [x] **V58 팔레트 복원·기업 검색 최적화·Apple 스타일 전환 (V60.1, `1a7179f`, PR #5 병합)**: V58 차콜/뉴트럴 팔레트 복원(V59 7그룹·모바일 레이아웃 유지), `fi601Search` 캐시(`<100ms`)·디바운스·정확 일치 랭킹·stale 차단·재무 조회 분리 및 52/52 CI.
- [ ] **운영자 Supabase 대시보드 직접 점검**: 실제 DB RLS 정책 및 `fi-api` Edge Function JWT/CORS/Rate Limit 확인(저장소 외부)
- [ ] **실서비스 연동 수동 스모크 테스트 절차 정립**: Open DART 조회·로그인·동기화 배포 전 점검 체크리스트

---

## Phase 3. 무빌드 점진적 모듈화 및 터미널 UI 전환 (`V61.0–V62.2.1` 병합 완료)

목표: GitHub Pages 무빌드 배포의 단순성을 유지하면서 테마·워크스페이스·무결성·고급분석 레이어를 점진 분리하고 터미널 UX·PWA 홈 화면 앱 아이콘을 정비한다.

- [x] **아키텍처 의사결정([ADR-001](docs/ADR-001-no-build-modularization.md), [ADR-002](docs/ADR-002-v61-1-mobile-webkit-perf.md))**: 무빌드 정적 파일 분리 및 Mobile WebKit 성능 최적화(`V61.0–V61.1`, PR #6, #7 병합)
- [x] **터미널 UI/UX 전환 및 iOS 홈 화면 핫픽스 (`V62.1–V62.2.1`, PR #9, #10, #11 병합)**: Prototype A Swiss-Grid 터미널, iOS `apple-touch-icon`/`manifest.webmanifest` `"FI"` 브랜딩, 모바일 내비게이션 드로어 복구
- [ ] **Phase 2 모듈 분리 후보 — 동결 (V63.0 Feature Freeze · 신규 리팩터링 중단)**:
  1. 연구 엔진(`fi13Script`, 274 KB) 분리 및 번들링 중단 (기존 지연 초기화 유지)
  2. 순수 금융 계산 엔진 분리 (`valModel`, `zwacc`/`zdcf`, `altCalculate`, `msRun` 등) 보류
  3. 모의감사·테스트 모듈 분리 (`f15`~`f22`, `v54Model`, `x50*`) 보류
  4. 클라우드 동기화 모듈 분리 (`fi_workspace`, `fi_research_workspace_v41`, `fiCloudApi`) 보류

---

## Phase 4. 운영 보증 및 금융 분석 고도화 (`V62.0–V63.0`)

- [x] **V62.0 고급 재무·민감도 분석 (`d25a736`, PR #8 병합)**: Piotroski F-Score(결측 0점 보간 금지), 확장 DCF 민감도(마진×CAPEX/운전자본 5×5 + Tornado), 감사 추적 계산 분해 JSON 및 시나리오 요인 분해
- [x] **V62.3 Operational Assurance (`6508abc`, PR #12 병합 완료)**: 격리된 모의 HTTPS(Supabase/DART/RLS/JWT/CORS/429/CAS 충돌/계정 간 격리) 통합 테스트, 공시 최신성·정합성·품질 등급(`window.fi623Integrity`), Desktop/Mobile 성능 프로파일링, `main` 브랜치 보호 및 Supabase 점검 절차 문서화([BRANCH_PROTECTION_AND_OPS_CHECKLIST.md](docs/BRANCH_PROTECTION_AND_OPS_CHECKLIST.md))
- [x] **V63.0 Valuation Intelligence (`606e6dd`, PR #13 병합 완료 — 기능 동결 기준선)**: `scripts/fi-valuation-v63.js`(`window.fi63Valuation`), FCFF/WACC vs FCFE/$K_e$ 일관성, Hamada Beta 무레버리지/재레버리지(+선택 Blume), 유효 피어 필터 상대가치(`PER`/`PBR`/`EV/EBITDA`/`EV/EBIT`), Reverse DCF 이분법 수렴, 상관 Cholesky Seeded Monte Carlo(무효 표본 투명 공개), 업종 적합성 및 임의 평균 없는 모형 대사, 정상 공시 접수연도(`0/+1/+2+`) 구분([VALUATION_METHODOLOGY_V63.md](docs/VALUATION_METHODOLOGY_V63.md))
- [x] **V63.1 Production Assurance (`d98a0ac`, PR #16 병합 완료)**: PR #15 파비콘 회귀 수정(`tests/terminal-v622.spec.js`), 4-MCP 규칙 반영([AGENTS.md](AGENTS.md)), 운영 읽기 전용 확인 vs 미검증 범위 분리([SECURITY.md](SECURITY.md))
- [x] **V64.0 Financial Model Validation (`bd98f26`, PR #17 병합 완료)**: 삼성전자(FY25 K-IFRS) · AAPL/MSFT/GOOGL/JPM(FY24 SEC 10-K) 감사 공시 기반 50자리 Python `Decimal` + 196수식 Excel `.xlsx` 교차 검증, 허용오차(`T0`–`T3`) 및 한계 문서화([FINANCIAL_MODEL_VALIDATION_V64.md](docs/FINANCIAL_MODEL_VALIDATION_V64.md)), 136/136 Playwright CI 확장(기존 엔진·UI·Supabase 무변경)
- [x] **V65.0 Research Intelligence (`020f361`, PR #18 병합 완료)**: 기업 리서치 워크스페이스, 투자 논리, 1차 공시 출처 검증·허위 데이터 방지, 근거 연결 매출 드라이버·5Y 실적 예측, V64 검증 엔진 재사용 시나리오 평가, Forecast-vs-Actual 추적, 가치평가 이력·Diff, V65.0 버전/캐시버스팅 동기화([RESEARCH_INTELLIGENCE_V65.md](docs/RESEARCH_INTELLIGENCE_V65.md)), 148/148 Playwright CI 확장(기존 엔진·저장소 키·PWA 정체성·Supabase 무변경)
- [x] **V65.1 Research Assurance (`95add85`, PR #19 병합 완료)**: 실제 DART/SEC 공시 신원 검증(형식 단독 탈피), `VERIFIED`/`DECLARED`/`UNVERIFIED` 3단계 근거 분리, 예측·가치평가 이력 해시체인 무결성, 기존 `fi_research_workspace_v41` 인증 Supabase 동기화 통합(소유자 격리·CAS·복구·레거시 V13 보존·데스크톱↔모바일 동기화), DB/Secrets 무변경, 160/160 Playwright CI 확장([RESEARCH_ASSURANCE_V651.md](docs/RESEARCH_ASSURANCE_V651.md))
- [x] **V66.0 Audit Intelligence (`5aaa93f`, PR #20 병합 완료)**: KSA/ISA 230·240·315·320·330·450·500·530 기반 통합 교육용 모의감사 워크플로(`scripts/fi-audit-v66.js`, `window.fi66Audit`), V65.1 SEC submitter-CIK 오탐 수정 및 체크섬 한계 문서화, `V66.0` 버전/캐시버스팅 동기화, 172/172 Playwright CI 확장([AUDIT_INTELLIGENCE_V66.md](docs/AUDIT_INTELLIGENCE_V66.md))
- [x] **V66.1 Audit Assurance (`254f7d1`, PR #21 병합 완료)**: MUS 무편향 `BigInt` 표본추출(`uniformBigIntZeroBased`), 법인 정책 예시 vs KSA/ISA 요건 분리, 질적 왜곡표시·전문가 판단, 오해 유발 준수 문구 제거, `fi_research_workspace_v41` 인증 클라우드 동기화·복구 통합, Flaky 테스트 2건 해결, 재현 가능 골든 케이스 및 `V66.1` 동기화, 184/184 Playwright CI 확장([AUDIT_ASSURANCE_V661.md](docs/AUDIT_ASSURANCE_V661.md))
- [x] **V67.0 Advanced Valuation & M&A (`8551f0a`, PR #22 병합 완료)**: APV·Residual Income·EVA·시너지·최대입찰가·EPS 증감·2D 딜 민감도(`scripts/fi-ma-v67.js`, `window.fi67Ma`), 이중계산 방지·공시사실/딜가정 분리, Python 50자리 Decimal + Excel OOXML 독립 검증, `fi_research_workspace_v41` 인증 클라우드 동기화 통합 및 `V67.0` 동기화, 196/196 Playwright CI 확장([ADVANCED_VALUATION_MA_V67.md](docs/ADVANCED_VALUATION_MA_V67.md))
- [x] **V68.0 Professional Reporting (`e6bf9ad`, PR #23 병합 완료)**: 6종 근거 연결 전문 보고서(`scripts/fi-report-v68.js`, `window.fi68Report`)·A4 인쇄/PDF 출력·임의 결론 금지, V67 단위·비보간·시장출처·GAAP 라벨 보완, `V68.0` 동기화 및 208/208 Playwright CI 확장([PROFESSIONAL_REPORTING_V68.md](docs/PROFESSIONAL_REPORTING_V68.md))
- [x] **V68.1 Reporting Assurance (`d6e9496`, PR #24 병합 완료)**: `gatherLiveContext` 실엔진 연동 + 기업/기간/통화 정합성 격리, 보고서 스냅샷 이력 & `SHA-256` 변조 탐지, A4 한국어 PDF 페이지네이션, 6종 E2E UI 검증, Flaky 2건 수정 및 `V68.1` 동기화, 220/220 Playwright CI 확장([REPORTING_ASSURANCE_V681.md](docs/REPORTING_ASSURANCE_V681.md))
- [x] **V69.0 Industry Intelligence (`ba3ea99`, PR #25 병합 완료)**: 업종 KPI·피어 벤치마킹·R-7 백분위·밸류에이션 분포·경쟁지위·사이클·리스크·근거 연결 산업 보고서(`scripts/fi-industry-v69.js`, `window.fi69Industry`), Python 50자리 Decimal 독립 검증, V68.1 4대 보완(구 DOM 차단·출처 메타·결산일·스냅샷 동기화) 및 `V69.0` 동기화, 232/232 Playwright CI 확장([INDUSTRY_INTELLIGENCE_V69.md](docs/INDUSTRY_INTELLIGENCE_V69.md))
- [x] **V69.1 Industry Terminal (`62858e9`, PR #26 병합 완료)**: 타깃 자가 제외·연결/별도(`CFS`/`OFS`)·결산일 차이·분모 유효성·검증 공시 임포트(`importPeerFromFiling`), 인터랙티브 KPI 표·SVG 백분위 차트·밸류에이션 박스플롯·경쟁지위 매트릭스·리스크 레지스터·A4 보고서 출력, `fi_research_workspace_v41` 인증 클라우드 동기화(`v69Industry`) 및 244/244 Playwright CI 확장([INDUSTRY_TERMINAL_V691.md](docs/INDUSTRY_TERMINAL_V691.md))

---

## Phase 5. 글로벌 공시·회계 정규화·글로벌 가치평가 및 FI–PI 통합 로드맵 (`V70.0–V72.0`)

- [x] **V70.0 Global Financial Data Intelligence (`fe986a6`, PR #27 병합 완료)**: SEC EDGAR Ticker/CIK 검색·Submissions·Company Facts·원본 XBRL 팩트·비12월 결산일·정정공시(`10-K/A`) Point-in-Time 출처 추적(`scripts/fi-sec-v70.js`, `window.fi70Sec`), 읽기 전용 인증 프록시 참조 소스(`supabase/functions/fi-api/sec-edgar-proxy.ts`, 승인 전 운영 미배포), Apple/Microsoft/Alphabet/JPMorgan FY2024 감사 공시 검증, V69.1 6대 보완 및 256/256 Playwright CI 확장([GLOBAL_FINANCIAL_DATA_V70.md](docs/GLOBAL_FINANCIAL_DATA_V70.md))
- [x] **V70.1 Global Accounting Normalization (`07b9a7d`, PR #28 병합 완료)**: DART/SEC 재무제표 정규화(`scripts/fi-accounting-v701.js`, `window.fi701Norm`), 분기/YTD/TTM 산출, `acceptanceDateTime` 장중 정정 정렬, 지배/비지배지분(NCI)·기말/가중주식수·현금/비현금 CAPEX 분리, SEC 검색→선택→인증 프록시 워크플로 & Rate Limiting/TTL 캐시/재시도, Python 50자리 Decimal 독립 검증, 별도 프록시 배포/롤백 런북([SEC_PROXY_DEPLOYMENT_AND_ROLLBACK_V701.md](docs/SEC_PROXY_DEPLOYMENT_AND_ROLLBACK_V701.md), 승인 전 운영 미배포) 및 268/268 Playwright CI 확장([GLOBAL_ACCOUNTING_NORMALIZATION_V701.md](docs/GLOBAL_ACCOUNTING_NORMALIZATION_V701.md))
- [x] **V70.2 SEC Production Readiness (`feat/v70.2-sec-production-readiness`)**: 기존 `fi-api` 5개 DART 라우터 보존 + 인증 `/api/sec/*` 통합(`supabase/functions/fi-api/index.ts`, 승인 전 운영 미배포), 실클라우드 `FI_CLOUD_CONFIG`/`fi-v8-auth` 세션 연동, 5대 정합성 fail-closed 보강(혼합기간·발행사 CIK·미확인 NCI·분기/YTD/TTM 정렬·접수시각 출처), 격리 스테이징 배포·인증 브라우저 스모크·롤백 가이드([SEC_PRODUCTION_READINESS_V702.md](docs/SEC_PRODUCTION_READINESS_V702.md)) 및 280/280 Playwright CI 확장
- [ ] **V71.0 Global Valuation (미구현)**: 다통화 DCF/WACC(통화별 무위험이자율·ERP·국가위험프리미엄 CRP 정합성), 크로스보더 글로벌 피어 멀티플 비교, 환율 기준일·변환 일관성 검증 및 Python/Excel 골든 대사.
- [ ] **V72.0 FI–PI Integration (미구현)**: Financial Intelligence(기업·가치·리스크·모의감사·보고서)와 Portfolio Intelligence(포트폴리오 비중·리스크·리밸런싱) 간 버전 관리된 읽기 전용 스키마 브릿지 및 계정 격리 연동.

---

## 로드맵 운영 원칙
- 새로운 기능 아이디어는 즉시 구현하지 않고 본 문서에 후보로 등록한 뒤 승인받아 착수한다.
- 단계가 완료되거나 보류되면 [PROJECT_STATE.md](PROJECT_STATE.md)와 [CHANGELOG.md](CHANGELOG.md)에 사실 기반으로 반영한다.
