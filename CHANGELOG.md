# CHANGELOG.md — 검증 가능한 버전 변경 이력

## Unreleased

- **V74.1 — Ink Ledger Design System & Application Shell (PR 후보, 승인 대기 · Final Freeze 제한적 UI 예외)**:
  - `FI_V74_Ink_Ledger.pdf` 및 `FI_V74_AGY.md` 기준 Ink Ledger 공통 디자인 토큰(`styles/fi-v74-ink-ledger.css`)·라이트/다크 모드(신규 `localStorage` 키 없음, 외부 폰트/API 요청 0건)·고정폭 숫자 타이포그래피·20px 선형 아이콘·120–150ms GPU Motion System(`prefers-reduced-motion` 준수)·반응형 레이아웃(`1440/1280/1024/768/390/320px`) 구축.
  - 애플리케이션 셸(`scripts/fi-v74-shell.js`): 기업 중심 네비게이션, `Ctrl+K`/Esc 포커스 복귀 검색 흐름, Financial DD 바로가기(`fi68ReportType=FINANCIAL_DD` 안내 전용·자동 생성 금지), 모바일 5탭 하단바(`개요·재무·가치평가·검토·전체`), 공통 근거 패널(PC 336px 도킹·태블릿 서랍·모바일 선택 행 하단 인라인 카드), 기업 전환 시 이전 근거 자동 초기화.
  - 기업 개요(`overview`) 첫 적용 화면 완성: 4대 경영성과 비교표·행별 독립축 인라인 KPI 스파크라인(결측 미보간·SVG 재사용)·재무구조 수평 스택 바·경영성과 추세·핵심 재무비율·주요 검토사항·`원자료 보기` → `statements` 탭/행 강조 → `기업 개요로 돌아가기` 포커스 복원 Drill-down.
  - 성능 최적화: 세션 캐싱·지연 렌더링·부분 DOM 갱신·차트 재사용 적용.
  - 기존 14개 경로·25개 연구 탭·214개 정적 버튼·동적 모듈·금융 엔진·인증·저장소 키·Supabase 동기화·V73 `BUILD_LOCK`·PI·CPA 불변. 신규 검증 `tests/ink-ledger-v741.spec.js` 추가.

- **V73.0 AI Disclosure Intelligence Phase 1 완료(운영 AI UI 비활성화 · `BUILD_LOCK` 유지) 및 V73.1 Vertex AI 타당성 정정 (PR #45)**:
  - 운영 브라우저 `research` 탐색 시 AI UI 미마운트·실행 버튼 `disabled`·외부 AI 호출 0건(`BUILD_LOCK` + `ApprovalProof`), `PersistentBudgetStore` 로컬 CAS 시뮬레이터 검증(실제 PostgreSQL 영속 원장 미구현 명시), 전 재시도 사전 예약·비청구 확인 없는 자동 재시도 금지·미확정 예약(`UNSETTLED_LOCKED`) 보존 및 원장 동결, 비키 SHA-256 무결성 vs TLS/인증 서버 신뢰 경계 분리.
  - V73.1 정정([V73_1_API_PROVIDER_BILLING_FEASIBILITY.md](docs/V73_1_API_PROVIDER_BILLING_FEASIBILITY.md)): Google Developer Program 구독 크레딧의 Vertex AI 적용 공식 근거, 2026-11-16 이후 $300 Free Trial AI 플랫폼 제한, Cloud Run Service Account + ADC 무키 인증, Google Cloud Spend Cap(Vertex AI 지원 및 과금 지연 한계), `store: false` vs 안전·남용 모니터링 보관 구분, 로컬 `gcloud` 읽기 전용 점검 결과 반영.
  - 실제 API 호출·결제·Secrets·IAM·신규 인프라·서버 배포 0건. V72.2 디자인·금융 엔진·인증·동기화 및 PI·CPA 불변. PR #45 병합 및 Pages 검증 후 Final Freeze 복귀.
- 합성 SEC·DART 및 FI-PI 해시, 영구현금흐름 가치평가와 보고서 대사 테스트 추가.
- DART 결측·공백·불리언 연도를 null로 유지하고 연도가 누락된 공시 비교·분기 차감·TTM을 차단. 예상 실패 표시를 제거하고 경계값 회귀 테스트 추가.

## V72.2 — Approved UI integration candidate (2026-12-11)

- Integrates the owner-approved PR #42 visual layer: unified domestic/US search, financial structure donut, audit signals, multi-metric comparison, compact FCFF/DCF bridge, sensitivity table and clean feature titles.
- Financial calculation engines, data/storage schemas, authentication, proxy endpoints and original report/model versions remain unchanged. The local preview server remains isolated and avoids loading the UI layer twice.
- Final Freeze exception is limited to this UI integration; no new financial features or infrastructure changes. CI, owner merge approval and authenticated live checks remain required. No deployment claimed.

본 문서는 Git 커밋 이력과 저장소 코드에서 **직접 검증 가능한 사실만** 기록합니다.
확인되지 않은 과거 개발 이력이나 커밋 메시지에 없는 세부 변경 내역은 추정하여 작성하지 않습니다.

---

## 기록 범위 및 한계 (Verifiability Notice)
- 로컬 클론 기준 `2026-11-26` 이전 이력은 shallow 이력 및 과거 웹 일괄 업로드 방식으로 인해 커밋 단위로 확인 불가하며 추정하지 않는다.

---

## [V72.1] — 2026-12-08 (`fix/v72.1-final-assurance`)

### Final Assurance — JS/Python 해시 정합성 회귀 수정 · 전 영역 최종 보증 · 미검증 실운영 항목 명시
- **JS/Python 브리지 캐노니컬 인코딩 회귀 3건 수정 ([fi-pi-bridge-v72.js](scripts/fi-pi-bridge-v72.js))**:
  1. 소수 과학적 표기법 (`0 < |x| < 1e-4`, 2자리 지수 패딩 `1e-05`·`1e-07`): Python 3.15 `json.dumps` 실측 해시와 100% 일치하도록 `formatPythonNumber()` 보강.
  2. 음의 영(`-0.0`): `canonicalPythonJson`이 Python `json.dumps(-0.0) == "-0.0"`과 일치하도록 맞추고, FI 익스포트 시 `normalizeNegativeZeroDeep()`로 `-0`을 `+0`으로 정규화하여 Python 왕복 일치 보장.
  3. 유니코드 코드포인트 정렬(`compareCodePoints`): BMP 외 보조평면 문자(`U+10000+`, 예: `📊`) 포함 키 정렬이 Python `sort_keys=True`와 100% 일치하도록 수정.
- **최종 보증 테스트 ([final-assurance-v721.spec.js](tests/final-assurance-v721.spec.js), 8건)**: 실제 Python 3.15 실측 해시 8종(PI 픽스처·유니코드·`-0.0`·`1e-5`·`1e-7`·대정수·고정밀 부동소수)·US/KR 크로스-저장소 골든 픽스처·SEC/DART 보존·가치평가 무차입 항등식·금융업 EV 차단·저장소 호환성·보안(`service_role` 부재/시크릿 차단)·모바일/데스크톱 오버플로 0px 검증(신규 기능 없음).
- **미검증 실운영 항목 정직 기록 ([PROJECT_STATE.md](PROJECT_STATE.md))**: 인증 세션 기반 실서비스 DART/SEC 프록시 왕복, 운영 Supabase DB 인증 RLS(`pg_tables`/`pg_policies`), 서버 측 Rate Limit `429` 임계치, Open DART Secret 로테이션, 실기기 iOS 홈 화면 재등록은 저장소 외부/인증 세션 필요로 **미검증(Unverified)** 유지.

---

## [V72.0] — 2026-12-08 (`feat/v72.0-fi-pi-research-bridge`)

### FI–PI Research Bridge — `fi_pi.research_bridge.v1` 크로스-저장소 읽기 전용 JSON 브리지
- **PI 실제 계약(`portfolio-intelligence/portfolio/research_data.py`, `monitoring.py`) 검증 반영**:
  - 정확히 16개 필수 키(`schema: "fi_pi.research_bridge.v1"`, `version: 1`, `producer: "financial-intelligence"`, `research_only: true`, `trading_execution_allowed: false`, `market`/`currency`/`calendar` 정합성 `US/USD/XNYS`·`KR/KRW/XKRX`, `data_availability_utc`, `provenance.sources`, `survivorship`, `payload_sha256`, `payload`) 강제.
  - PI `portfolio.monitoring.encode` (`json.dumps(..., ensure_ascii=False, sort_keys=True, allow_nan=False)`)와 바이트 단위 일치하는 결정론적 캐노니컬 JSON 인코더(`canonicalPythonJson`) 및 `SHA-256` 서명(`fingerprintPayload`) 구현([fi-pi-bridge-v72.js](scripts/fi-pi-bridge-v72.js), `window.fi72PiBridge`).
- **엄격한 사실/추정 분리 및 보안·품질 차단 게이트**:
  - `payload.facts` (`VERIFIED_DISCLOSURE_FACTS`: 발행사 펀더멘털·단위·통화·공시 가용 시각·출처)와 `payload.estimates` (`MODEL_ESTIMATES_AND_ASSUMPTIONS`: 가치평가 추정·명시 가정·피어 요약, `blended_target_price: null`) 분리.
  - 금지 키(`password`/`token`/`access_token`/`email`/`api_key`/`service_role` 등) 재귀 탐지 차단, 경과 공시·경과 시장자료·복수 통화·가상 샘플·자동매매 플래그(`trading_execution_allowed: true`)·미지 키·변조 해시 차단(읽기 전용 JSON 전용, 자동매매·공용 DB 없음).
- **크로스-저장소 계약 픽스처 & CI**: [v72-fi-pi-bridge-golden.json](tests/fixtures/v72-fi-pi-bridge-golden.json) (US AAPL + KR 삼성전자), [fi-pi-bridge-v72.spec.js](tests/fi-pi-bridge-v72.spec.js)(8건), `V72.0` / `?v=72.0` / `72.0.0` 동기화.

---

## [V71.3] — 2026-12-08 (`feat/v71.3-global-report`)

### Global Research Report — V71.0 재무 + V71.1 가치평가 + V71.2 피어 통합 보고서 (사실/추정 엄격 분리)
- **신규 무빌드 모듈 ([fi-global-report-v713.js](scripts/fi-global-report-v713.js), `window.fi713GlobalReport`)**: V71.0 다년도 재무·비율, V71.1 7대 글로벌 가치평가·민감도, V71.2 크로스보더 피어 벤치마킹을 단일 글로벌 리서치 보고서(`buildGlobalReport`, `renderGlobalReportHtml`, `SHA-256` 변조 탐지 `verifyGlobalReportHash`)로 통합.
- **사실/추정 분리 · 이익의 질 · 회계차이 · 리스크 · 차단 게이트**:
  - `facts` (`VERIFIED_DISCLOSURE_FACTS`: 원천 공시 출처·다년도 실적·이익의 질 현금전환율/발생액비율/FCF전환율/BS 등식/NCI)와 `estimates` (`MODEL_ESTIMATES_AND_ASSUMPTIONS`: 명시 가정·가치평가·민감도·피어·회계기준 차이·근거 연결 리스크, `blendedTargetPrice: null`)를 엄격 분리하고 표시 통화(USD/KRW 등)를 원형 보존.
  - 장기 경과 공시(`STALE_FILING_BLOCKED`), 경과 시장자료(`STALE_MARKET_DATA_BLOCKED`), 필수 섹션 누락(`INCOMPLETE_*`), 섹션 간 통화/기업 불일치(`CROSS_SECTION_*`), 가상 샘플 오염(`SAMPLE_DATA_CONTAMINATION_BLOCKED`) 사전 차단.
  - 기존 보고서 내보내기(`#reportGenerate`·V68·V57·X50), V71.0–V71.2 엔진, Open DART·Supabase·`fi-api`·`fi-api-sec` 무변경 보존.
- **V71.3 동기화 & CI**: `V71.3` / `?v=71.3` / `71.3.0` 동기화 및 [global-report-v713.spec.js](tests/global-report-v713.spec.js)(8건) 추가.

---

## [V71.2] — 2026-12-08 (`feat/v71.2-global-industry`)

### Global Industry & Peer Analysis — DART/SEC 크로스보더 피어 비교 · 명시적 FX · 회계/결산일 정합 · Tukey 이상치 통제
- **신규 무빌드 모듈 ([fi-global-industry-v712.js](scripts/fi-global-industry-v712.js), `window.fi712GlobalIndustry`)**: DART(`K-IFRS`/`KRW`) 및 SEC EDGAR(`US-GAAP`/`IFRS`/`USD`) 검증 공시 피어를 통합 비교(`benchmarkGlobalPeers`).
- **엄격한 비교가능성·환율·시장출처·금융/비금융 분리·이상치 통제**:
  - **회계기준·연결/별도·결산일 정렬**: 동일 회계기준 기본 강제(`allowCrossStandard: true` 시에만 크로스-스탠다드 공시 경고 부착), `CFS`/`OFS` 및 `FY`/분기 혼입 차단, 결산일 차이 `95`일 초과 자동 제외(`FISCAL_END_GAP_EXCEEDED`), 타깃 자가 제외(`TARGET_SELF_EXCLUDED`).
  - **명시적 FX (`convertPeerCurrency`)**: 암묵적 환율 변환 금지(`rate`/`asOfDate`/`source` 필수, 미제공 시 `MISSING_EXPLICIT_FX` 차단); 멀티플은 자국 통화 기준 산출(시장/재무 통화 불일치 차단).
  - **금융/비금융 엄격 분리**: 금융업(`financial`)과 비금융업 혼입 차단(`SECTOR_MISMATCH_FINANCIAL_VS_NONFINANCIAL`), 금융업 EV 멀티플(`EV/EBITDA`·`EV/EBIT`·`P/FCF`) 차단 및 `PER`/`PBR`/`ROE`/`ROA` 한정.
  - **시장 출처·결측 비보간·이상치 통제**: `marketProvenance({ asOfDate, source })` 미제공 시 시장 멀티플 차단, 불완전 EV 브릿지 0 보간 금지, R-7 백분위 순위 및 Tukey IQR 1.5× 이상치 투명 공개(원본/정제 중앙값 병기, `blendedTargetPrice: null`), 샘플 데이터 오염 차단.
- **V71.2 동기화 & CI**: `V71.2` / `?v=71.2` / `71.2.0` 동기화 및 [global-industry-v712.spec.js](tests/global-industry-v712.spec.js)(8건) 추가(기존 V71.1 엔진·Open DART·Supabase·`fi-api`·`fi-api-sec` 무변경).

---

## [V71.1] — 2026-12-08 (`feat/v71.1-global-valuation`)

### Global Valuation — USD FCFF/FCFE DCF · APV · EVA · RI · Reverse DCF · Seeded Monte Carlo
- **신규 무빌드 모듈 ([fi-global-valuation-v711.js](scripts/fi-global-valuation-v711.js), `window.fi711Valuation`)**: KRW `1e8` 억원 스케일링 왜곡 없이 USD 기준 단위에서 7대 글로벌 가치평가 모형(`runUsdFcffDcf`, `runUsdFcfeDcf`, `runUsdApv`, `runUsdEva`, `runUsdResidualIncome`, `runUsdReverseDcf`, `runUsdMonteCarlo`) 제공(APV/EVA/RI는 검증된 V67 `window.fi67Ma` 재사용, 무차입 FCFF≡FCFE 항등식 검증).
- **엄격한 통화·주식수·업종·시장출처·가정·샘플오염 통제**:
  - 현금흐름 통화와 할인율 통화 일치 강제(`DISCOUNT_RATE_CURRENCY_MISMATCH` 차단).
  - `actualEnding` / `weightedDiluted` / `weightedBasic` 주식수 기준 분리 및 결측·비양수 차단(`MISSING_OR_INVALID_SHARE_COUNT`).
  - 금융업(`sector: 'financial'`, 예: JPM)에서 EV 모형(FCFF/APV/EVA) 차단(`SECTOR_BLOCKED_FINANCIAL_EV`) 및 FCFE/RI 경로 강제; 복합기업(`mixed`)은 명시적 확인 요구.
  - 시장 주가·목표 주가 사용 시 `marketProvenance({ asOfDate, source })` 필수(`MISSING_MARKET_PROVENANCE`), 필수 가정 누락 시 임의 보간 차단(`MISSING_REQUIRED_ASSUMPTION`), 가상 샘플 오염 차단(`SAMPLE_DATA_CONTAMINATION_BLOCKED`).
- **V71.1 동기화 & CI**: `V71.1` / `?v=71.1` / `71.1.0` 동기화 및 [global-valuation-v711.spec.js](tests/global-valuation-v711.spec.js)(8건) 추가(기존 Open DART·Supabase·`fi-api`·`fi-api-sec` 무변경).

---

## [V71.0] — 2026-12-08 (`feat/v71.0-global-research`)

### Global Research — 미국 SEC EDGAR 재무제표·비율·다년도 추세 기존 FI 엔진 통합
- **신규 무빌드 모듈 ([fi-global-research-v71.js](scripts/fi-global-research-v71.js), `window.fi71Global`)**: SEC EDGAR 다년도 연간 공시(`10-K`/`10-K/A`/`20-F`/`20-F/A`, 최대 5개년, Point-in-Time 준수)를 추출(`extractSecHistoricalSeries`)하고 정규화 재무제표·비율·CAGR·출처 메타데이터를 기존 FI 엔진(기업 개요·재무제표·공통형/추세형·5개년 추세·심층 분석·Piotroski F-Score·KRW 가치평가 가드)에 통합(`integrateSecCompany`, `window.fi71Bridge`).
- **엄격한 회계·통화·출처 통제 및 샘플 오염 차단**:
  - 연도 간 복수 통화 혼재 시 비교 전기 금액(`frmtrm_amount`)·증감률·CAGR 자동 차단(암묵적 환율 변환 금지).
  - 미확인 비지배지분(`UNKNOWN_NCI_UNRECONCILED`) 시 지배자본을 총자본으로 대체하지 않고 `equity` 결측 유지(ROE/부채비율 임의 산출 금지).
  - 현금 CAPEX(`capexCash`)만 `ppe`에 매핑(비현금 CAPEX 분리), 누락 계정 0 보간 금지, SEC EDGAR 원문 링크(`https://www.sec.gov/Archives/edgar/data/...`) 및 `fi623Integrity` SEC 접수번호(`0000000000-00-000000`)·제출일 검증 지원([fi-integrity.js](scripts/fi-integrity.js)).
  - SEC 기업 로드 시 가상 샘플(`가상 제조기업 A`/`가상 데이터`) 완전 제거 및 오염 검증(`verifyNoSampleContamination`), 정규화 실패 시 fail-closed 차단, DART/샘플 전환 시 역오염 방지.
- **V71.0 동기화 & CI**: `V71.0` / `?v=71.0` / `71.0.0` 동기화, [fi-sec-v70.js](scripts/fi-sec-v70.js) US-GAAP/IFRS 보조 태그 확장 및 [global-research-v71.spec.js](tests/global-research-v71.spec.js)(8건) 추가(기존 Open DART·Supabase·`fi-api`·`fi-api-sec` 무변경).

---

## [V70.2.3] — 2026-12-07 (`fix/v70.2.3-coherent-fiscal-period`)

### Coherent Fiscal Period Selection — 기본 기업 선택 `MIXED_FISCAL_END_DATES` 해결 (회계 검증 우회 없음)
- **정규화 전 일관 회계기간 선선택 (`resolveCoherentFiscalPeriod`, [fi-sec-v70.js](scripts/fi-sec-v70.js), [fi-accounting-v701.js](scripts/fi-accounting-v701.js))**: 기본 기업 선택(`fy`/`fiscalEndDate` 미지정) 시 최신 `10-Q` 재무상태표 시점 팩트·이전 비교기간·구형 태그가 연간 `10-K` 팩트와 혼입되던 문제를 해결하기 위해 `submissions`의 Point-in-Time `reportDate` 및 연간/분기 폼 경계(`10-K`/`10-K/A`/`20-F` vs `10-Q`/`10-Q/A`)를 먼저 고정하고 커버페이지 주식수(`EntityCommonStockSharesOutstanding`, 결산일+0~45일)를 보존.
- **Fail-Closed 회계 검증 유지**: 원시 혼합 기간 입력에 대한 `MIXED_FISCAL_END_DATES` fail-closed 차단은 우회 없이 그대로 유지.
- **V70.2.3 동기화 & CI**: `V70.2.3` / `?v=70.2.3` / `70.2.3` 동기화 및 [sec-coherent-period-v7023.spec.js](tests/sec-coherent-period-v7023.spec.js)(12건) 추가해 **304/304 PASS** 검증(기존 `fi-api`·`fi-api-sec`·Open DART·DB·RLS 무변경).

---

## [V70.2.2] — 2026-12-07 (`fix/v70.2.2-sec-search-ui`)

### SEC Search UI Fix — 자동 티커 인덱스 조회, Enter 키, 로딩/오류/빈결과 상태 & 정규화 재무 표시
- **실브라우저 SEC 검색 무응답 해결 ([fi-sec-v70.js](scripts/fi-sec-v70.js))**: `#fi70SecSearchBtn` 클릭 및 `#fi70SecQuery`/`#fi70SecAsOf` `Enter` 입력 시 비동기 `runSearch()`가 `ensureTickerIndex()`를 통해 `/api/sec/tickers`를 자동 조회(`fi-api-sec` 경유)하고 경합 차단(`searchSeq`/`selectSeq`)을 적용하도록 수정.
- **상태 UI & 재무 표시 보강**: 로딩 인디케이터(`#fi70SecLoading`, 버튼 비활성화), 인증(`401`)/프록시(`503`)/한도(`429`) 오류 알림(`#fi70SecError`), 0건 빈결과 안내(`#fi70SecEmpty`), 현금 FCF·희석가중주식수 표시 및 `검색 결과로` 복귀 버튼(`#fi70SecBackBtn`) 추가.
- **V70.2.2 동기화 & CI**: `V70.2.2` / `?v=70.2.2` / `70.2.2` 동기화 및 [sec-search-ui-v7022.spec.js](tests/sec-search-ui-v7022.spec.js)(12건) 추가해 **292/292 PASS** 검증(기존 `fi-api`·Open DART·DB·RLS 무변경).

---

## [V70.2] — 2026-12-07 (`feat/v70.2-sec-production-readiness`)

### SEC Production Readiness — `fi-api` 라우터 보존·통합, 실클라우드 설정/세션 연동 & 5대 정합성 Fail-Closed 보강
- **기존 `fi-api` 라우터 보존 및 SEC 라우트 통합 ([index.ts](supabase/functions/fi-api/index.ts), [SEC_PRODUCTION_READINESS_V702.md](docs/SEC_PRODUCTION_READINESS_V702.md))**: `index.html`의 `POST /functions/v1/fi-api` `{ path, params }` 프로토콜과 기존 5개 DART/시장 라우트(`/api/status`, `/api/search`, `/api/financials`, `/api/market`, `/api/audit-opinion`)를 보존하면서 인증 `/api/sec/*` 3개 라우트를 통합(**승인 전 운영 미배포**).
- **실클라우드 설정 & 세션 토큰 연동 ([fi-sec-v70.js](scripts/fi-sec-v70.js))**: `window.FI_CLOUD_CONFIG.url`(`/functions/v1/fi-api`), `window.FI_CLOUD_CONFIG.key`(`apikey`), `localStorage['fi-v8-auth']` 유효 세션 토큰 자동 연동 및 만료/미인증 `401` fail-closed 차단.
- **5대 정합성 Fail-Closed 보강 ([fi-accounting-v701.js](scripts/fi-accounting-v701.js), [fi-sec-v70.js](scripts/fi-sec-v70.js))**: 혼합 결산일 fail-closed(`MIXED_FISCAL_END_DATES`), 발행사 CIK 불일치 차단(`ISSUER_CIK_MISMATCH`), 미확인 비지배지분(NCI) 오판 방지(`UNKNOWN_NCI_UNRECONCILED` vs `IMPLICIT_ZERO_BS_RECONCILED`), 분기/YTD(`INVALID_Q_YTD_ALIGNMENT`)·TTM 1년 정렬(`YTD_ALIGNMENT_MISMATCH`) 강제, 접수시각 출처 추적(`acceptanceDateTimeSource` & `strictAcceptanceTimestamp`).
- **V70.2 동기화 & CI**: `V70.2` / `?v=70.2` / `70.2.0` 동기화 및 [sec-production-readiness-v702.spec.js](tests/sec-production-readiness-v702.spec.js)(12건) 추가해 **280/280 PASS** 검증.

---

## [V70.1] — 2026-12-07 (`feat/v70.1-global-accounting-normalization`)

### Global Accounting Normalization, Connected SEC Proxy Workflow & Rate Limiting/Caching/Retries
- **글로벌 회계 정규화 엔진 ([fi-accounting-v701.js](scripts/fi-accounting-v701.js), `window.fi701Norm`, [GLOBAL_ACCOUNTING_NORMALIZATION_V701.md](docs/GLOBAL_ACCOUNTING_NORMALIZATION_V701.md))**: DART(K-IFRS) 및 SEC EDGAR(US-GAAP/IFRS) 재무제표를 단일 표준 스키마(`FI_GLOBAL_NORM_V701`)로 정규화 — 기간 일수 분류(`Q`/`YTD_Q2`/`YTD_Q3`/`FY`), 단독 분기(`YTD - 직전`)·`TTM`(`FY_prior + YTD_curr - YTD_prior`) 산출(통화·회계기준·연결기준·연속기간 불일치 차단), `acceptanceDateTime` 기반 장중 정정공시 선후 정렬, 단위 배수 정규화(임의 환율 변환 금지), 지배주주 자본(`equityParent`)/비지배지분(`equityNci`)/자본총계(`equityTotal`) 분리, 기말실제주식수(`actualEnding`) vs 가중평균주식수(`weightedBasic`/`weightedDiluted`) 분리, 현금 CAPEX(`capexCash`) vs 비현금 CAPEX(`capexNonCash`) 분리.
- **SEC 검색→기업 선택→인증 프록시 연결 & Rate Limiting/캐시/재시도 ([fi-sec-v70.js](scripts/fi-sec-v70.js), [sec-edgar-proxy.ts](supabase/functions/fi-api/sec-edgar-proxy.ts))**: `#fi70SecPanel`에서 검색→선택(`.fi70-select-co`)→`selectCompany`→정규화 렌더링 연결; 서버/클라이언트 양측에 SEC Fair Access Rate Limiter(≤8 req/s), TTL 캐시, 일시적 `429`/`5xx` 지수 백오프 재시도(`Retry-After` 존중) 구현.
- **독립 Python 50자리 Decimal 검증 & 배포/롤백 런북**: [v701_accounting_reference.py](scripts/validation/v701_accounting_reference.py) + [v701-accounting-normalization-golden.json](tests/fixtures/v701-accounting-normalization-golden.json)으로 삼성전자 FY2025 K-IFRS · Apple FY2024 US-GAAP · 분기/YTD/TTM 대사 검증. 별도 운영 배포/롤백 가이드 [SEC_PROXY_DEPLOYMENT_AND_ROLLBACK_V701.md](docs/SEC_PROXY_DEPLOYMENT_AND_ROLLBACK_V701.md) 작성(**승인 전 운영 미배포**).
- **V70.1 동기화 & CI**: `index.html`, `manifest.webmanifest`, `package.json`, `package-lock.json`을 `V70.1` / `?v=70.1` / `70.1.0`으로 동기화하고 [accounting-normalization-v701.spec.js](tests/accounting-normalization-v701.spec.js)(12건) 추가해 **268/268 PASS** 검증.

---

## [V70.0] — 2026-12-07 (`feat/v70-global-financial-data`)

### Global Financial Data Intelligence (SEC EDGAR) & V69.1 6대 보완
- **SEC EDGAR 글로벌 재무데이터 엔진 ([fi-sec-v70.js](scripts/fi-sec-v70.js), `window.fi70Sec`, [GLOBAL_FINANCIAL_DATA_V70.md](docs/GLOBAL_FINANCIAL_DATA_V70.md))**: Ticker/CIK 검색(`searchTickers`), Submissions 파싱(`parseSubmissions`, 제출 대리인 CIK 구분 및 정정공시 연결), Company Facts 원본 XBRL 팩트·단위·네임스페이스 기반 회계기준 판정(`us-gaap`→`US-GAAP`/`ifrs-full`→`IFRS`, 통화 추측 금지), Point-in-Time(`filed <= asOfDate`) 및 정정공시 대체 추적(`supersededFilings`), 금융업 태그 지원, 표준 행 변환(`toCanonicalRows`), `overview` 지연 마운트 `#fi70SecPanel` 구현(기존 DART 검색 보존).
- **인증 서버사이드 프록시 참조 소스 ([sec-edgar-proxy.ts](supabase/functions/fi-api/sec-edgar-proxy.ts))**: 유료 API 미사용, Supabase JWT 인증·CORS·10자리 CIK 검증·`SEC_EDGAR_USER_AGENT` 필수 읽기 전용 프록시 소스 추가(**승인 전 운영 미배포**).
- **감사 공시 4사 검증 ([v70-sec-edgar-golden.json](tests/fixtures/v70-sec-edgar-golden.json))**: Apple(`0000320193`, FY `2024-09-28`), Microsoft(`0000789019`, FY `2024-06-30`, 제출 대리인 `0000950170`), Alphabet(`0001652044`, FY `2024-12-31`), JPMorgan(`0000019617`, FY `2024-12-31`, 은행 태그·무보간) + `10-K/A` Point-in-Time 시나리오 검증.
- **V69.1 6대 보완 ([fi-industry-v69.js](scripts/fi-industry-v69.js))**: OCF/FCF 분리, 통화 기반 회계기준 추측 제거, `MISSING_CONSOLIDATION_BASIS`·`MISSING_FISCAL_END_DATE`·`UNVERIFIED_PEER_PROVENANCE` 가드, 활성 기업 타깃 연동(`#fi69SyncActiveTargetBtn`), Blob HTML 보고서 다운로드 링크(`#fi69DownloadHtmlLink`).
- **V70.0 동기화 & CI**: `index.html`, `manifest.webmanifest`, `package.json`, `package-lock.json`을 `V70.0` / `?v=70.0` / `70.0.0`으로 동기화하고 [sec-edgar-v70.spec.js](tests/sec-edgar-v70.spec.js)(12건) 추가해 **256/256 PASS** 검증.

---

## [V69.1] — 2026-12-07 (`feat/v69.1-industry-terminal`)

### Industry Terminal — 비교가능성·분모 유효성 강화, SVG 백분위/박스플롯/매트릭스, 인증 동기화 & V70–V72 로드맵
- **비교가능성·분모 유효성 강화 ([fi-industry-v69.js](scripts/fi-industry-v69.js), [INDUSTRY_TERMINAL_V691.md](docs/INDUSTRY_TERMINAL_V691.md))**: 타깃 자가 제외(`TARGET_SELF_EXCLUDED`), 연결/별도(`CFS`/`OFS`) 강제(`CONSOLIDATION_MISMATCH`), 결산일 차이(`FISCAL_END_DATE_GAP_EXCEEDED`), 검증 공시 임포트(`importPeerFromFiling`) 및 무효 분모(`<=0`) 비보간(`null`) 적용.
- **인터랙티브 Industry Terminal UI & 인증 동기화**: `#fi69IndustryPanel`에 KPI 표, SVG 백분위 차트(`#fi69PercentileSvg`), SVG 밸류에이션 박스플롯(`#fi69BoxplotSvg`), SVG 경쟁지위 2×2 매트릭스(`#fi69MatrixSvg`), 근거 필수 리스크 레지스터, A4 한국어 보고서 HTML 출력(`renderIndustryReportHtml`) 및 `fi_research_workspace_v41` 인증 클라우드 동기화(`v69Industry`, 6-키 원자적 롤백) 추가.
- **로드맵 & 검증**: [MASTER_PLAN.md](MASTER_PLAN.md)에 V70 SEC EDGAR · V70.1 글로벌 회계 정규화 · V71 글로벌 가치평가 · V72 FI–PI 통합 로드맵 추가, [industry-terminal-v691.spec.js](tests/industry-terminal-v691.spec.js)(12건) 추가 및 `V69.1` 동기화(**244/244 PASS**).

---

## [V69.0] — 2026-12-07 (`feat/v69-industry-intelligence`)

### Industry Intelligence — 업종 KPI·피어 벤치마킹·백분위·밸류에이션 분포·경쟁지위·사이클·리스크 & V68.1 4대 보완
- **Industry Intelligence 엔진 ([fi-industry-v69.js](scripts/fi-industry-v69.js), `window.fi69Industry`, [INDUSTRY_INTELLIGENCE_V69.md](docs/INDUSTRY_INTELLIGENCE_V69.md))**: 동일 결산연도·통화·회계기준(`K-IFRS`/`US-GAAP`/`IFRS`) 비교 강제 및 허위/가상/출처 누락 피어 차단(`filterComparablePeers`), 6개 업종 KPI R-7 분위수·Mid-rank 백분위 순위(`benchmarkPeers`), 밸류에이션 분포·Tukey 이상치 필터·금융업 EV 차단(`computeValuationDistributions`), 경쟁지위 4분면(`assessCompetitivePosition`), 사이클·근거 필수 리스크 레지스터(`assessIndustryCycleAndRisks`), 근거 연결 산업 보고서(`generateIndustryReport`) 및 `peers` 페이지 지연 마운트 `#fi69IndustryPanel` 구현.
- **Python 50자리 `Decimal` 독립 검증**: [v69_industry_reference.py](scripts/validation/v69_industry_reference.py) & [v69-industry-golden.json](tests/fixtures/v69-industry-golden.json) 대사 검증.
- **V68.1 4대 보완 ([fi-report-v68.js](scripts/fi-report-v68.js), [fi-research-v65.js](scripts/fi-research-v65.js))**: 이전 기업 구 DOM(`#altOut`/`#msStatus`) 증거 누출 차단, `missingProvenanceFields[]` 추적, 비12월 결산일 임의 `-12-31` 생성 제거, `v68Reports` 보고서 스냅샷 인증 클라우드 동기화(`fi_research_workspace_v41`, 5-키 원자적 롤백) 통합.
- **V69.0 버전·캐시 버스팅 동기화**: `index.html`, `manifest.webmanifest`, `package.json`, `package-lock.json`을 `V69.0` / `?v=69.0` / `69.0.0`으로 동기화하고 [industry-v69.spec.js](tests/industry-v69.spec.js)(12건) 추가해 **232/232 PASS** 검증.

---

## [V68.1] — 2026-12-07 (`feat/v68.1-reporting-assurance`)

### Reporting Assurance — `gatherLiveContext` 실엔진 연동, 기업·기간·통화 정합성 격리, 스냅샷 `SHA-256`, A4 한국어 PDF & Flaky 2건 수정
- **실엔진 라이브 컨텍스트 & 정합성 가드 ([fi-report-v68.js](scripts/fi-report-v68.js), [REPORTING_ASSURANCE_V681.md](docs/REPORTING_ASSURANCE_V681.md))**: `gatherLiveContext()`를 실제 Valuation(`valuationHistory`), M&A(`fi67Ma`), FDD(`fi62Advanced.piotroski` 비보간 + Altman/Beneish), Research(V65), Mock Audit(V66) 출력에 연결하고 `checkContextConsistency()`로 기업코드·사업연도·통화 불일치 자료를 자동 격리.
- **보고서 스냅샷 이력 & `SHA-256` 변조 탐지**: 계정 격리 저장소 `fi.report.v68.<scope>`(최대 30건), `saveReportSnapshot` / `getReportHistory` / `verifyReportSnapshot`(`SHA-256` 재계산 변조 탐지) 및 `#fi68SaveSnapBtn` UI 추가.
- **A4 PDF 페이지네이션 & 한국어 타이포그래피**: `@page` 페이지 번호(`counter(page)/counter(pages)`), `Pretendard`/`Malgun Gothic`/`word-break: keep-all`, `thead` 반복, 근거 추적표(`DART`/`SEC`/`USER` 기관 구분) 페이지 분리 적용.
- **Flaky 2건 수정 & 6종 E2E UI 검증**: `ui-ux-v59.spec.js` 및 `data-integrity-recovery-v60.spec.js`의 `defer` 초기화 대기 보강, [reporting-assurance-v681.spec.js](tests/reporting-assurance-v681.spec.js)(12건) 추가 및 `V68.1`/`?v=68.1`/`68.1.0` 동기화(**220/220 PASS**).

---

## [V68.0] — 2026-12-07 (`feat/v68-professional-reporting`)

### Professional Reporting — 6종 근거 연결 전문 보고서·A4 인쇄/PDF & V67 단위·비보간·시장출처·GAAP 라벨 보완
- **전문 보고서 엔진 ([fi-report-v68.js](scripts/fi-report-v68.js), `window.fi68Report`, [PROFESSIONAL_REPORTING_V68.md](docs/PROFESSIONAL_REPORTING_V68.md))**: 기존 검증 엔진(V62–V67)의 실측 출력만으로 6종 보고서(`EQUITY_RESEARCH`, `VALUATION`, `MOCK_AUDIT`, `FINANCIAL_DD`, `MA_MEMORANDUM`, `EXECUTIVE_SUMMARY`)를 생성하며, 임의 결론을 금지(`EVIDENCE_ONLY_NO_FABRICATED_RECOMMENDATION`)하고 미산출 항목은 `missingSections[]`로 명시. A4 인쇄/PDF 출력(`renderReportHtml`, `exportPrintPdf`), `SHA-256` 해시(`computeReportHash`) 및 `report` 페이지 지연 마운트 `#fi68ReportPanel` 제공.
- **V67 M&A 4대 보완 ([fi-ma-v67.js](scripts/fi-ma-v67.js))**: 통화·금액단위 불일치 차단, APV/EVA/인수가치 결측 브릿지 비보간(`equityValue: null`, `impliedOfferEV: null`, `missingBridgeInputs[]`), `marketDataProvenance`(`verifiedMarketFeed: false`, `USER_SUPPLIED_MARKET_INPUT`) 명시, 오해 유발 `gaapIncludingOneTimeFees`를 `illustrativeIncludingOneTimeFees`(+회계 한계 고지)로 교체.
- **V68.0 버전·캐시 버스팅 동기화**: `index.html`, `manifest.webmanifest`, `package.json`, `package-lock.json`을 `V68.0` / `?v=68.0` / `68.0.0`으로 동기화하고 [reporting-v68.spec.js](tests/reporting-v68.spec.js)(12건) 추가해 **208/208 PASS** 검증.

---

## [V67.0] — 2026-12-07 (`feat/v67-advanced-valuation-ma`)

### Advanced Valuation & M&A — APV · Residual Income · EVA · 시너지 · 최대입찰가 · EPS 증감 · 딜 민감도 & Python/Excel 독립 검증
- **고급 가치평가 & M&A 엔진 ([fi-ma-v67.js](scripts/fi-ma-v67.js), `window.fi67Ma`, [ADVANCED_VALUATION_MA_V67.md](docs/ADVANCED_VALUATION_MA_V67.md))**: APV(`computeApv`, WACC 이중절세 차단), Residual Income(`computeResidualIncome`, Clean-Surplus·부채 이중차감 차단), EVA(`computeEva`, $EV=IC_0+MVA \equiv FCFF$), 시너지(`computeSynergies`, 단독예측 포함 이중계산 차단), 인수가치·최대입찰가(`computeAcquisitionValuation`), EPS 증감/손익분기 시너지(`computeAccretionDilution`, 일회성 비용 분리), 2D 딜 민감도(`computeDealSensitivity`) 및 지연 UI(`#fi67MaPanel`) 구현.
- **Python 50자리 `Decimal` + Excel 실시간 수식 독립 검증**: [v67_ma_reference_models.py](scripts/validation/v67_ma_reference_models.py), [v67-ma-golden.json](tests/fixtures/v67-ma-golden.json), [FI_V67_MA_Reference_Workbook.xlsx](docs/validation/FI_V67_MA_Reference_Workbook.xlsx)(2시트 16수식 셀) 및 [ma-valuation-v67.spec.js](tests/ma-valuation-v67.spec.js)(12건) 추가.
- **인증 클라우드 동기화 통합 & V67.0 동기화**: DB/Secrets 무변경으로 `fi_research_workspace_v41` 엔벨로프에 `v67Ma` 통합(레거시 V13/V65/V66 무손실·4-키 원자적 롤백·소유자 격리) 및 `V67.0`/`?v=67.0`/`67.0.0` 동기화(**196/196 PASS**).

---

## [V66.1] — 2026-12-07 (`feat/v66.1-audit-assurance`)

### Audit Assurance — MUS 무편향 `BigInt` 표본, 법인 정책 vs KSA/ISA 분리, 질적 왜곡표시, 인증 클라우드 동기화 & Flaky 2건 수정
- **MUS 무편향 대정수 `BigInt` 표본 수정 ([fi-audit-v66.js](scripts/fi-audit-v66.js), [AUDIT_ASSURANCE_V661.md](docs/AUDIT_ASSURANCE_V661.md))**: `1e9` 절사 편향을 제거하고 32비트 청크 기반 무편향 기각 표본추출(`uniformBigIntZeroBased`)을 도입해 임의 크기의 `BigInt` 구간 `[1n, interval]`에서 균등 `randomStart`와 `selectionHits`를 산출.
- **법인 정책 예시 범위 vs KSA/ISA 요건 분리 & 오해 유발 준수 문구 제거**: `computeMateriality`에서 `standardRequirements`(`mandatesFixedPercentages: false`)와 `firmPolicyGuidance`(`isStatutoryRule: false`)를 분리하고, `planProcedures`의 `isa330Compliant`를 `mockProcedureChecklistPassed` + `complianceDisclaimer`로 대체.
- **질적 왜곡표시 & 전문가 판단 (KSA/ISA 450.11/A16)**: `qualitativeFactors`/`qualitativeMaterial` 항목은 `CTT` 미만이라도 사소 항목으로 제외하지 않고 `QUALITATIVELY_MATERIAL_REVIEW_REQUIRED`로 상향.
- **인증 클라우드 동기화·복구 통합 (`fi_research_workspace_v41`)**: DB/Secrets 무변경으로 `FI_RESEARCH_V13` 엔벨로프에 `v66Audit`를 통합하고 `window.fi66Audit.sync`·`fi.audit.v66.recovery.<account>` 소유자 격리·CAS·원자적 3-키 롤백 지원.
- **Flaky 테스트 2건 해결 & V66.1 동기화**: `operational-assurance-v623.spec.js` WebKit `networkidle` 대기 및 `terminal-v622.spec.js` `#fi59SubBar` 자동 재시도 단언 적용, 재현 가능 골든 픽스처([v661-audit-golden.json](tests/fixtures/v661-audit-golden.json))·[audit-assurance-v661.spec.js](tests/audit-assurance-v661.spec.js)(12건) 추가, `V66.1`/`?v=66.1`/`66.1.0` 동기화(**184/184 PASS**).

---

## [V66.0] — 2026-12-07 (`feat/v66-audit-intelligence`)

### Audit Intelligence — KSA/ISA 통합 교육용 모의감사 워크플로, V65.1 SEC Submitter-CIK 수정 & V66.0 동기화
- **통합 교육용 모의감사 엔진 ([fi-audit-v66.js](scripts/fi-audit-v66.js), `window.fi66Audit`, [AUDIT_INTELLIGENCE_V66.md](docs/AUDIT_INTELLIGENCE_V66.md))**: KICPA/금융위원회 회계감사기준서(KSA) 및 IAASB ISA 원전(제230·240·315 Revised 2019·320·330·450·500·530호)에 따라 **중요성(`computeMateriality`) → 주장·RMM(`buildRmmAssessment`) → 대응 감사절차(`planProcedures`, ISA 330.18/330.21) → 시드 표본감사(`designSample`, MUS/층화) → 감사증거(`evaluateEvidence`, V65.1 공시 신원 연계) → `BigInt` 왜곡표시 집계(`aggregateMisstatements`, 후보 vs 확정 미수정 절대 합산 금지) → 감사조서(`assembleWorkingPaper` + `SHA-256` 해시 + 필수 교육용 면책 고지)**를 단일 워크플로로 통합.
- **V65.1 SEC Accession Submitter-CIK 오탐 수정 & 체크섬 한계 문서화 ([fi-research-v65.js](scripts/fi-research-v65.js), [RESEARCH_ASSURANCE_V651.md](docs/RESEARCH_ASSURANCE_V651.md))**: SEC Accession 앞 10자리가 공시 대행사(Submitter) CIK일 수 있음을 반영해 발행기업(Issuer) CIK와 다를 때 오탐하지 않고 실제 SEC 레지스트리/원자료의 발행기업 CIK와 대조하도록 수정. FNV-1a 32-bit의 비암호학적 한계와 SHA-256의 클라이언트 저장소 한계를 명시.
- **V66.0 버전·캐시 버스팅 동기화**: `index.html`, `manifest.webmanifest`, `package.json`, `package-lock.json`을 `V66.0` / `?v=66.0` / `66.0.0`으로 동기화하고 [audit-intelligence-v66.spec.js](tests/audit-intelligence-v66.spec.js)(12건) 추가해 **172/172 PASS** 검증(기존 엔진·저장소 키·PWA 정체성·Supabase DB/Secrets 무변경).

---

## [V65.1] — 2026-12-07 (`feat/v65.1-research-assurance`)

### Research Assurance — 실제 DART/SEC 공시 신원 검증, 3단계 근거 분리, 예측 이력 무결성 및 인증 Supabase 동기화 통합
- **실제 DART/SEC 공시 신원 검증 ([fi-research-v65.js](scripts/fi-research-v65.js), [RESEARCH_ASSURANCE_V651.md](docs/RESEARCH_ASSURANCE_V651.md))**: `verifyFilingIdentity`·`verifyFilingIdentityRemote`로 DART 14자리 접수번호 달력 유효성·`rcept_no`·`corp_code`·`bsns_year`·`fs_div`·무결성 일치 및 SEC Accession↔CIK 10자리 교차 검증을 수행하며, 단순 형식 일치만으로는 `VERIFIED`를 부여하지 않음.
- **3단계 근거 분리 (`VERIFIED` / `DECLARED` / `UNVERIFIED`)**: `validateEvidence`, `recordActual`, `summarizeEvidenceTiers`가 실제 공시 신원 확인 근거(`VERIFIED`), 사용자 선언/미대조 근거(`DECLARED`), 불일치·가상 출처(`UNVERIFIED`)를 명확히 분리 표시.
- **예측·가치평가 이력 무결성 해시체인**: `recordForecastSnapshot`·`verifyForecastHistoryIntegrity`로 `prevChecksum` 체인 단절·사후 변조·시간 역전·가치평가 체크섬 변조를 자동 탐지.
- **기존 인증 Supabase 동기화 통합 (`fi_research_workspace_v41`)**: DB 스키마·Secrets 무변경 상태로 `window.fi41ResearchRequest` + `window.fi13Account()` 기반 소유자 격리, CAS 리비전 충돌 보호, SHA-256 무결성, 복구 지점(`fi.research.v65.recovery.<account>`), 레거시 V13(`FI_RESEARCH_V13`) 무손실 보존 및 데스크톱↔모바일 동기화 검증([research-assurance-v651.spec.js](tests/research-assurance-v651.spec.js), **160/160 PASS**).

---

## [V65.0] — 2026-12-07 (`feat/v65-research-intelligence`)

### Research Intelligence — 기업 리서치 워크스페이스·근거 연결 실적 예측·FvA·가치평가 이력 및 V65.0 버전 동기화
- **Research Intelligence 모듈 (`scripts/fi-research-v65.js`, `window.fi65Research`, [RESEARCH_INTELLIGENCE_V65.md](docs/RESEARCH_INTELLIGENCE_V65.md))**:
  - **1차 공시 출처 검증 및 허위 데이터 방지**: `verifyProvenance`·`validateEvidence`로 `PRIMARY_FILING`(14자리 Open DART 접수번호 또는 SEC Accession + BS 정합 + 단일 통화) vs `NON_PRIMARY_DEMO` vs `UNVERIFIED`를 엄격히 분리하고, 근거 없는 주장·위조 1차 공시 접수번호를 거부.
  - **기업 리서치 워크스페이스 & 투자 논리**: 계정 격리 네임스페이스 `fi.research.v65.<scope>`(기존 `localStorage` 키·Supabase 호환성 무변경), `FI_RESEARCH_V65_1` 백업/복원(UTF-8 BOM 제거·2MB 제한·FNV-1a 체크섬·원자적 롤백).
  - **근거 연결 매출 드라이버 & 5개년 실적 예측**: 부문별 드라이버 합산과 감사 기준 매출 간 차이를 `unallocatedResidual`로 노출하고, 주식수 미입력 시 `EPS=null`(비보간) 유지.
  - **V64 검증 엔진 재사용 시나리오 평가**: `window.fi63Valuation`(`assessSectorSuitability`, `fcffValuation`/`valModel`, `fcfeValuation`, `reconcileModels`) 재사용, 금융업 FCFF DCF 차단 및 임의 `blendedTarget` 배제.
  - **Forecast-vs-Actual & 가치평가 이력**: 결측 실적 비보간(`MISSING`), `MAE`/`MAPE`/`biasPct`/`hitRate5Pct` 집계 및 기업별 최대 50건 스냅샷·Diff(`evDelta`, `equityDelta`, `priceDelta`, `waccDeltaBps`, `assumptionsChanged`).
  - **지연 UI 마운트**: `scripts/fi-workspace.js` `onPageFlush('research')` 훅과 `styles/fi-theme.css` `.fi65-*` Swiss-Grid 반응형 스타일(320–1440px 오버플로 0px, 모바일 44px+ 터치 타겟).
- **V65.0 버전·메타데이터·캐시 버스팅 동기화**: `index.html`(`<title>`, 사이드바, `#fi13Panel`, 보고서/AI 패킷, `?v=65.0`), `manifest.webmanifest`(`?v=65.0`, PWA 정체성·`v2` 아이콘 보존), `package.json`/`package-lock.json`(`65.0.0`) 동기화 및 `tests/research-v65.spec.js`(12건)·버전 단언 갱신으로 Desktop/Mobile Chromium + WebKit **148/148** 검증.

---

## [V64.0] — 2026-12-07 (`feat/v64-financial-model-validation`)

### Financial Model Validation — 실제 공개 공시 · Python 50자리 Decimal · Excel 실시간 수식 독립 검증
- **독립 참조 엔진 & 실시간 수식 Excel 워크북 ([v64_reference_models.py](scripts/validation/v64_reference_models.py), [FI_V64_Reference_Workbook.xlsx](docs/validation/FI_V64_Reference_Workbook.xlsx))**: Python 표준 라이브러리 전용 50자리 `Decimal` 검증기와 6개 시트 · `<calcPr fullCalcOnLoad="1"/>` · **196개** 실시간 `<f>` 수식 셀을 포함한 OOXML `.xlsx` 참조 워크북 추가(`--generate` / `--verify`).
- **감사 완료 공개 공시 4사+피어 골든 검증 ([v64-public-filings-validation.json](tests/fixtures/v64-public-filings-validation.json), [model-validation-v64.spec.js](tests/model-validation-v64.spec.js))**: 삼성전자(FY2025 K-IFRS 연결 백만원), Apple·Microsoft·Alphabet·JPMorgan(FY2024 SEC EDGAR 10-K USD)의 원자료 공시 사실과 시나리오 가정을 분리하여 회계항등식·비율·DuPont·비보간 결측·`fi623Integrity`, Piotroski(`9/9` 및 삼성 부분 `6/9`), Altman `Z`/`Z′`/`Z″`(실제 음수 이익잉여금 포함), Beneish `cf`/`bs`, `valModel`·`dcfBreakdown`·`fcffValuation`(Gordon + Exit EV/EBITDA)·`fcfeValuation`(무차입 항등)·Hamada/Blume Beta·피어 필터 상대가치·`reverseDcf`·Seeded Monte Carlo·`financial` 업종 차단·`zfinancial`(`PBR`/`DDM`)을 Desktop/Mobile Chromium + WebKit(**136/136**)에서 허용오차(`T0`–`T3`) 이내 대사 검증.
- **검증 보고서 & 한계 문서화 ([FINANCIAL_MODEL_VALIDATION_V64.md](docs/FINANCIAL_MODEL_VALIDATION_V64.md))**: 공시 출처(URL/Accession), 허용오차 등급, 삼성 연결 vs 지배주주 ROE(`10.7826%` vs `10.8483%`, `+0.0656%p`) 대사, `1e8` 스케일링 및 비보간 한계 명시. 기존 계산 엔진·UI·저장소 키·Supabase 설정 무변경 보존.

---

## [V63.1] — 2026-12-07 (`fix/v63.1-production-assurance`)

### Production Assurance — PR #15 CI 파비콘 회귀 수정, 4-MCP 점검·규칙화 및 읽기 전용 운영 확인
- **PR #15 CI 파비콘 회귀 수정 ([tests/terminal-v622.spec.js](tests/terminal-v622.spec.js))**: PR #15(`f4f6cde`)에서 모노크롬 아이콘 경로가 `./assets/icons/fi-icon-v2.svg?v=63.0-brand1`로 전환되며 실패하던 `terminal-v622` 4건(`fi-icon.svg` 문자열 단언)을 `fi-icon-v2.svg`로 수정해 Chromium/WebKit PC·모바일 **124/124 PASS** 복구. V63.0 계산 엔진·UI·저장소 키·`cloud-config.js` 무변경 보존.
- **4개 MCP 동작 검증 및 개발 규칙 반영 ([AGENTS.md](AGENTS.md))**: `playwright`, `chrome-devtools`, `context7`, `firecrawl` 4개 MCP 서버 정상 응답 확인 및 `1.4 MCP 도구 및 운영 읽기 전용 점검 원칙` 추가(비파괴 읽기 전용 원칙, 미접근 통제 **미검증** 표기 의무, 임시 `.playwright-mcp/` 커밋 전 삭제).
- **읽기 전용 운영 확인 vs 미검증 범위 기록 ([SECURITY.md](SECURITY.md), [PROJECT_STATE.md](PROJECT_STATE.md), [BRANCH_PROTECTION_AND_OPS_CHECKLIST.md](docs/BRANCH_PROTECTION_AND_OPS_CHECKLIST.md))**:
  - 확인됨(읽기 전용): GitHub Pages `index.html`·`manifest.webmanifest?v=63.0-brand1`·`v2` 아이콘(180/192/512px PNG & `#292929`/`#e6e6e6` SVG)·`cloud-config.js`(`sb_publishable_` 전용) HTTP 200, PostgREST 비인증/변조 JWT `GET` `401`(`42501`/`PGRST301`), `fi-api`(`ap-northeast-2`) CORS(`204` 비와일드카드 `ACAO`·타 오리진 `403`)·`GET` `405`·무/변조 JWT `POST` `401`, `opendart.fss.or.kr` 직접 호스트 HTTP 200.
  - 미검증(외부 비공개·부하/쓰기 금지·실기기): DB `pg_tables`/`pg_policies` 인증 사용자 RLS 및 `anon` 쓰기 권한, `fi-api` `429` Rate Limit, Open DART Secret 격리/로테이션, 인증 후 DART 프록시 왕복, GitHub `main` 브랜치 보호(`protected: false`), 실기기 iOS 홈 화면 재등록.

---

## [V63.0 branding hotfix] — 2026-12-05

- Restore the original FI/PI design set's monochrome FI motif: charcoal outer square, rounded light-gray tile, dark connected FI monogram, no sage underline. Reconstruct clean vector geometry from the approved artwork; raster icons use matching geometry and colors.
- Add versioned SVG/180/192/512px PNG filenames and cache key; preserve existing manifest identity, relative scope, standalone display, title and all financial/storage behavior. Prior icon paths remain for backward compatibility.
- Extend existing PWA regression checks to sample raster palette and monogram geometry. Existing iOS shortcuts need deletion and re-addition after deployment; actual device verification remains required.

## [V63.0] — 2026-12-05 (`feat/v63.0-valuation-intelligence`)

### Valuation Intelligence — FCFF/FCFE 일관성, Hamada Beta, 유효 피어 필터, Reverse DCF, 상관 Seeded Monte Carlo 및 모형 대사
- **확장 가치평가 엔진 (`scripts/fi-valuation-v63.js`, `window.fi63Valuation`)**: 기존 `valModel`·`vWacc`를 재사용해 **Hamada Beta** 무레버리지/재레버리지(+선택적 Blume 보정), **FCFF/WACC** + 정규화 현금흐름 + **Exit EV/EBITDA** 영구가치(`g_implied`), **$K_e$ 직접 할인 FCFE**(EV→Equity 부채 이중 차감 차단 + 무차입 항등 일치) 구현.
- **유효 피어 필터 & 엄격한 브릿지 (`comparableValuation`)**: `PER`, `PBR`, `EV/EBITDA`, `EV/EBIT` 산출 시 중복·타 통화·적자/결측 분모·EV 브릿지 누락·`D&A` 누락 피어를 0으로 보간하지 않고 제외 내역(`excluded[]`)으로 분리하고 선택적 Tukey `1.5×IQR` 필터 제공. 대상 EV→Equity 브릿지 불완전 시 EV 배수 주당가치를 `null`로 보류.
- **Reverse DCF & Correlated Seeded Monte Carlo**: 48구간 단조성 검증 + 이분법 수렴(`|Δ|<=1e-4원`) `reverseDcf`, Mulberry32 시드 + 4×4 Cholesky PSD 상관행렬(성장×마진·할인율·영구성장률) 기반 Monte Carlo 및 무효 표본(`validDraws`/`invalidDraws`/`invalidReasons` + `>20%` 경고) 투명 공개.
- **업종 적합성 · 임의 평균 금지 · 접수연도 정합성**: 금융업(`financial`)에 FCFF/EV 배수 차단·PBR/FCFE/DDM 우선 적용, 복합기업 SOTP 우선, 이질적 모형 간 **임의 평균(Blended Target) 전면 배제**(`reconcileModels`). [fi-integrity.js](scripts/fi-integrity.js)는 `filingYearDelta` 기반 `0`/`+1`/`+2+` 정상 공시 접수연도 차이 오탐 방지.
- **독립 골든 검증 & 문서 ([v63-valuation-golden.json](tests/fixtures/v63-valuation-golden.json), [valuation-v63.spec.js](tests/valuation-v63.spec.js), [VALUATION_METHODOLOGY_V63.md](docs/VALUATION_METHODOLOGY_V63.md))**: Python 50자리 `Decimal` 골든 픽스처 대조 및 Chromium/WebKit 반응형(`320–1440px`) 회귀 검증 추가.

---

## [V62.3] — 2026-12-05 (`6508abc`, PR #12 병합 완료)

### Operational Assurance — 데이터 품질/최신성 감사, 격리 통합 테스트, 성능 프로파일링 및 운영 체크리스트
- **공시 출처·최신성·동질성·재무제표 정합성 강화 (`scripts/fi-integrity.js`, `window.fi623Integrity`)**: 기존 `fi60ValidateFiling`을 확장해 `rcept_no` 기반 접수일·경과일수(`>548일` `STALE_FILING`, `FUTURE_FILING_DATE`, `RECEIPT_YEAR_MISMATCH`), 복수 기업코드/연결·별도 구분/사업연도 혼재 점검(`MIXED_CORP_CODE`, `MIXED_FS_DIV`, `MIXED_BSNS_YEAR`), 회계 경계(`유동자산≤자산총계`, `유동부채≤부채총계`, `현금≤자산총계`, `자산>0`, `매출≥0`), 결측 보간 금지 원칙 기반 완전성·품질 등급(`A–D`) 산출(기존 금융 계산 수식·저장 키 무변경).
- **격리된 Supabase / Open DART 보안·동기화 통합 검증 (`tests/operational-assurance-v623.spec.js`)**: 실서버(`*.supabase.co`)와 완전 분리된 모의 HTTPS(`https://fi-test.local/`) 환경에서 로그인, 계정 간(`uid-a`↔`uid-b`) `localStorage`/세션 격리, CAS 리비전 충돌(`fiCloudCanWrite=false`·원격 복원), Edge Function `fi-api` JWT/CORS preflight 및 `401`/`403`/`429`/네트워크 오류 시 기존 데이터 보존 검증.
- **데스크톱·모바일 성능 프로파일링 & 거버넌스 문서화**: Chromium/WebKit 4개 프로젝트에서 `DCL`/`load`/`#demo`/5개 페이지 전환 지연 및 `window.fi61Perf` 예산 검증 추가. `main` 브랜치 보호 규칙 및 Supabase RLS/`fi-api` 운영자 점검 SQL/체크리스트([BRANCH_PROTECTION_AND_OPS_CHECKLIST.md](docs/BRANCH_PROTECTION_AND_OPS_CHECKLIST.md)) 신설 및 [SECURITY.md](SECURITY.md)·[ARCHITECTURE.md](ARCHITECTURE.md)·[MASTER_PLAN.md](MASTER_PLAN.md) 동기화.

---

## [V62.2.1] — 2026-12-05 (`2ee9851`, PR #11 병합 완료, 핫픽스)

### Hotfix — iOS 홈 화면 앱 아이콘, PWA 매니페스트 & 모바일 드로어 너비 복구
- **통합 FI 홈 화면 앱 아이콘 & PWA 매니페스트 (`assets/icons/*`, `manifest.webmanifest`, `index.html`)**: V60.1 차콜(`#292929`/`#232323`)과 세이지(`#43877c`) 팔레트 기반 통합 SVG(`fi-icon.svg`) 및 불투명 PNG(`apple-touch-icon-180.png` `180×180`, `fi-icon-192.png` `192×192`, `fi-icon-512.png` `512×512`) 추가. `short_name: "FI"`, `apple-mobile-web-app-title="FI"`, `apple-mobile-web-app-capable="yes"`, `viewport-fit=cover`, GitHub Pages 상대 경로(`./`) + 캐시 무효화 쿼리(`?v=62.2.1`) 적용.
- **모바일 내비게이션 드로어 복구 (`styles/fi-theme.css`, `scripts/fi-workspace.js`)**: V62.2 `:root { --sidebar: 0px; }`로 모바일 드로어가 `0px` 폭으로 접히던 회귀를 `width: min(84vw, 290px) !important` 및 safe-area 패딩·스크롤 잠금으로 수정하고, 드로어 헤더 닫기 버튼(`#fi6221DrawerClose`, `44×44px`) 추가.
- **기존 iOS 홈 화면 사용자 안내**: iOS Safari는 홈 화면 추가 시점의 WebClip 아이콘과 이름을 기기 로컬에 영구 캐시하므로, 기존에 바로가기를 추가한 사용자는 **기존 홈 화면 아이콘을 삭제한 뒤 Safari에서 다시 "홈 화면에 추가"**해야 새 `FI` 아이콘과 이름이 반영됩니다.
- **회귀 테스트 (`tests/hotfix-v6221-pwa-drawer.spec.js`)**: 아이콘 HTTP 200·정확한 해상도(`180/192/512`), 매니페스트 검증, `430/390/320px` 모바일 드로어 폭(`>=240px`)·페이지 전환·iOS standalone 에뮬레이션 검증 추가.

---

## [V62.2] — 2026-12-05 (`e6f0c89`, PR #10 병합 완료)

### UI/UX Transformation — Prototype A: Professional Financial Terminal (`styles/fi-theme.css`, `scripts/fi-workspace.js`, `index.html`)
- **Swiss-Grid 고밀도 터미널 셸 & 상단 크롬 압축**: V60.1 차콜/뉴트럴 팔레트와 V62.1 공유 토큰을 100% 보존하면서 `228px` 고밀도 사이드바(좌측 `#43877c` 활성 강조바), `48px` 슬림 커맨드 상단바(`#fi622CmdSearch` `Ctrl+K` 버튼 + `#fi622CloudBtn` 동기화 상태 토글), 단일 행 인라인 KPI 티커 리본 적용.
- **첫 화면 가시성 개선 및 콘솔 404 제거**: 로그인 시 자동 펼침이던 `#fiCloudPanel` 기본값을 접힘(`open=false`)으로 전환해 데스크톱/모바일 초기 수직 점유(`218px`/`367px`)를 제거하고, 인라인 SVG FI 파비콘(`data:image/svg+xml`)을 추가해 `/favicon.ico` 404 콘솔 오류 해소.
- **모바일 마이크로 터치 타겟 & 테이블 스크롤 힌트**: 모바일 `main a` 링크 및 체크박스 라벨(`#arOnly`, `#f13Auto` 등) 최소 높이 `>= 44px` 확보, 가로 스크롤 `.tablewrap`/`.f13-scroll` 양끝 페이드 그라데이션 적용.

### Tests & Release Verification (`tests/terminal-v622.spec.js`, `tests/builtin-tests.spec.js`, `tests/browser-smoke.spec.js`, `playwright.config.js`)
- V62.2 Prototype A 토큰, 기본 접힘 클라우드 패널, 상단 커맨드/동기화 버튼, 인라인 SVG 파비콘, 6개 뷰포트(`1440/1024/768/430/390/320px`) 오버플로 `0px`, 모바일 상단바 비겹침, 모바일 `44px+` 링크 회귀 테스트 추가 및 버전 마커 `V62.2` 동기화.
- **Playwright 회귀 검증 (`npm test -- --workers=2`)**: Desktop/Mobile Chromium + WebKit 4개 프로젝트 **88/88 PASS** (`1.5m`, 오류 0건), 내장 자체 테스트(`f13Test` 11/11, `x50RunAll` 231/231, `v57Tests` 9/9) 일치 확인.

---

## [V62.1] — 2026-12-04 (`6e9eba0`, PR #9 병합 완료)

### UI/UX & Design System (`styles/fi-theme.css`, `scripts/fi-workspace.js`, `index.html`)
- **Apple 스타일 프로페셔널 금융 터미널 재설계**: V60.1 차콜/뉴트럴 팔레트(`#292929`, `#282828`, `#f0f0f0`, `#dcdcdc`, `#555555`, `#43877c`)를 100% 보존하면서 공유 토큰(`--fi-surface-elevated/subtle/track`, `--fi-hairline`, `--fi-elev-1/2/popover`, `--fi-radius-card/ctrl`) 기반의 카드·계층·타이포그래피·스티키 테이블 헤더·세그먼티드 탭(`.fi62-tabs`, `.tabs`)·모달(`<dialog>`) 정제.
- **대시보드 계층 및 간결 영문/한국어 병기 라벨**: 반투명 블러 스티키 상단바(`FI TERMINAL · RESEARCH`), 7개 사이드바 그룹 영문 라벨(`Workspace`~`Audit & Report`, 한국어 툴팁 유지), 모바일 하단 탭(`Overview`~`Menu`), 출처 배지(`Verified · 공시 원자료` / `Estimate · 사용자 가정` / `— N/A · 결측 (0 아님)`) 적용.
- **기업 검색 자동완성 & 키보드 터미널 UX**: `#results` 팝오버 리스트박스(`role="combobox"`/`listbox`), `ArrowDown`/`ArrowUp`/`Enter`/`Escape` 키보드 탐색, 선택 플래시 피드백(`.fi621-selected-flash`), `Ctrl/Cmd+K` 빠른 검색 포커스, `Escape` 모바일 드로어 닫기 추가(추가 `MutationObserver` 0개).
- **모바일 접근성 및 모션 축소**: `430/390/320px` 모바일 전 버튼·링크·요약·입력창 `>= 44px` 터치 타겟 강제(44px 미만 타겟 `overview/valuation/deep` `19/35/13 → 0`), `prefers-reduced-motion: reduce` 전환/애니메이션 비활성화.

### Verified Audits & Benchmarks
- **5개 뷰포트 전후 스크린샷 감사 (`1440/1024/430/390/320px`, Chromium + WebKit)**: 전 40조합 가로 오버플로 `0px`, Mobile WebKit `DCL/load` `122ms / 144ms`로 V61.1 성능 보존.
- **Playwright CI (`tests/design-ux-v621.spec.js` 추가)**: Desktop/Mobile Chromium + WebKit **80/80 PASS** (`--workers=2`, `1.3m`, 오류 0건).

---

## [V62.0] — 2026-12-04 (`d25a736`, PR #8 병합 완료)

### Added (Advanced Financial Analysis — `scripts/fi-advanced.js`, `defer`)
- **Piotroski F-Score (`window.fi62Advanced.piotroski`)**: Piotroski(2000) 9개 신호(수익성 4, 레버리지·유동성 3, 영업효율성 2)를 기존 `pickFrom` 계정 매핑 및 파생 매출총이익(매출액−매출원가)으로 산출. 결측 항목은 0점으로 보간하지 않고 `score / available` 및 누락 사유를 명시하며, 복수 통화·회계 경계 조건 경고와 발행주식수/전기초 자산 수동 입력(출처 구분) 지원(`deep` 페이지 지연 렌더).
- **확장 DCF 민감도 (`window.fi62Advanced.dcfSensitivity`)**: 기존 `valModel(p, base)`을 그대로 재사용하여 **EBIT 마진 × CAPEX(5×5)**, **EBIT 마진 × 운전자본 ΔNWC(5×5)**, **요인별 1-Way Tornado 영향도**를 산출하고 경계 위반 셀은 `null`/`—` 처리(`valuation` 페이지 지연 렌더).
- **감사 추적 계산 분해 및 시나리오 요인 분해 (`dcfBreakdown`, `compareScenarios`)**: WACC(CAPM)·5개년 FCFF·할인계수·영구가치·EV→Equity 브릿지의 단계별 수식/중간값 표 및 감사 추적 JSON 내보내기(`FI_V62_AUDIT_BREAKDOWN_1`) 추가. 기존 `fi.valuation.scenarios.v1` 시나리오(또는 즉시 3시나리오 비교) 기반 **Base 대비 Δ 및 성장률·마진·CAPEX·운전자본·할인율 단독 요인 분해 + 상호작용 잔차** 제공.
- **독립 고정밀 검증 Fixture 및 CI (`tests/fixtures/v62-advanced-validation.json`, `tests/advanced-analysis-v62.spec.js`)**: BigInt 정확 유리수 연산(15자리 정밀도) 기반 독립 검산 fixture 추가 및 Desktop/Mobile Chromium + WebKit **72/72 PASS** 확인.

### Changed
- `index.html`(`fi62Advanced` `defer` 로드, 버전 `V62.0`), `scripts/fi-workspace.js`(활성 페이지 `onPageFlush` 연동 및 `scCompare` 관찰), `styles/fi-theme.css`(V60.1 팔레트 보존 V62 카드 스타일), `package.json`(`62.0.0`, `test:v62`), `playwright.config.js`, `AGENTS.md`, `PROJECT_STATE.md`, `AI_HANDOFF.md` 동기화.

---

## [V61.1] — 2026-12-04 (`cdf1bbd`, PR #7 병합 완료)

### Performance & Architecture ([ADR-002](docs/ADR-002-v61-1-mobile-webkit-perf.md))
- **모바일 강제 동기 리플로 제거**: `index.html` `show()`의 레거시 V1 모바일 가로 스트립 스크롤(`offsetLeft`/`clientWidth`/`offsetWidth`) 제거 및 `scripts/fi-workspace.js` `syncNavUi()`의 `void els[0].offsetWidth` 제거(`animationend` `{once:true}` 정리 기반 무리플로 전환).
- **연구 UI 지연 초기화 (`index.html`)**: `fi13Script`의 초기 10개 `*Clear()` 호출 및 `<select>` 채우기를 최초 연구 탭 진입 시 1회 실행(`ensureFi13Ui`, `fi13ViewClean`, `f13LastProjHtml` 중복 쓰기 방지)으로 지연하고, `fi39Navigation`의 중복 `.fi39-nav-label` 생성 제거 및 `.fi39-research-groups` 지연 생성·위임 클릭 동기화로 전환(자체 테스트 전역·금융 계산 무변경).
- **활성 페이지 범위 옵저버 생명주기 (`scripts/fi-workspace.js`)**: 단일 12대상 영구 `MutationObserver`를 경량 `headerMo`(4대상) + 활성 페이지 전용 `pageMo`(이탈 시 `disconnect()`, 진입 시 재바인딩)로 분리하고 `pagehide`/`pageshow` 정리 및 초기 중복 `scheduleRefresh()` 제거.
- **안전 CSS Containment (`styles/fi-theme.css`)**: `.tablewrap`, `.fi59-header-strip`, `.fi59-waterfall`, `#fi13Panel [data-f13view]`에 `contain: layout style` 적용(V60.1 팔레트/레이아웃 무변경).

### Verified Benchmarks (5회 반복 중앙값, V61.0 `0462037` vs V61.1)
- **Mobile WebKit (`390×844`)**: `DCL/load` `208ms / 212ms` → **`123ms / 148ms`** (`-40.9% / -30.2%`), 초기 스크립트 합계 `146ms` → **`70ms`** (`-52.1%`), 연구 전환 `69ms` → **`33ms`** (`-52.2%`), 가치평가 전환+DCF `110ms` → **`49ms`** (`-55.5%`), `#demo` 동기 `34ms` → **`16ms`** (`-52.9%`).
- **Desktop WebKit (`1440×900`)**: `DCL/load` `238ms / 242ms` → **`117ms / 138ms`** (`-50.8% / -43.0%`).
- **Mobile Chromium (`390×844`)**: `DCL/load` `336ms / 337ms` → **`247ms / 265ms`** (`-26.5% / -21.4%`), `fi13Script` 초기 실행 `24.1ms` → **`10.6ms`** (`-56.0%`).

### Changed
- 버전 표시 `V61.0` → `V61.1`(`index.html`, `package.json`, `tests/builtin-tests.spec.js`, `tests/browser-smoke.spec.js`), `tests/perf-v61.spec.js` V61.1 지연 초기화·옵저버 생명주기 테스트 추가(**Playwright CI 64/64 PASS**).

---

## [V61.0] — 2026-12-04 (`0462037`, PR #6 병합 완료)

### Added (No-Build Modularization Phase 1 · Active-Page Lazy Refresh · ADR-001)
- **`docs/ADR-001-no-build-modularization.md`**: GitHub Pages 무빌드 정적 파일 점진 분리 및 활성 페이지 지연 갱신 아키텍처 의사결정 기록(`fi13Script` 분리는 Phase 2 보류).
- **`styles/fi-theme.css`**: `<body>` 내 5개 `<style>` 블록(`fi13css` → `fi39Design` → `fi42Buttons` → `fi59Design` → `fi601Theme`)을 원본 캐스케이드 순서대로 통합하여 `<head>`에서 단일 로드(`<body>` `<style>` 0개).
- **`scripts/fi-workspace.js`**: `fi59Workspace` 외부화(`defer`) + 활성 페이지 지연 갱신(`window.fi61Perf`), 동일 HTML 문자열 쓰기 생략, 동일 그룹 내 모바일 서브바 버튼 재사용, 활성 페이지 범위 셀 스캔.
- **`scripts/fi-integrity.js`**: V60.0 `fi60Integrity`(`window.fi60ValidateFiling`, `window.fi60Audit`) 무변경 외부화(`defer`).
- **`tests/perf-v61.spec.js`**: 외부 CSS/JS 로드, `<body>` `<style>` 0개, CSS 캐스케이드·전역 API 보존, 숨김 패널 지연 갱신·전환 시 플러시 및 보고서/내보내기 정합성 회귀 테스트(Chromium + WebKit, 총 60건 CI 통합).

### Performance (3회 반복 중앙값, `BEFORE_V60.1` vs `AFTER_V61.0`)
- **Mobile WebKit (`390×844`)**: 초기 기동 `DCL/load` `1,216ms / 1,216ms` → **`893ms / 898ms`** (`-26.6%`).
- **Desktop Chromium (`1440×900`)**: `DCL/load` `359ms / 378ms` → **`335ms / 347ms`** (`-6.7% / -8.2%`), `#demo` 렌더 완료 `45.5ms` → **`38.6ms`** (`-15.2%`), 5페이지 연속 전환 `72.8ms` → **`66.3ms`** (`-8.9%`).
- **DOM `innerHTML` 쓰기**: 부트 `67회 (45,418 B)` → `66회 (45,146 B)`, `#demo` 로드 `55회 (42,066 B)` → `53회 (41,416 B)`(숨김 패널 `research`/`valuation`/`auditRisk` 갱신 생략).

### Changed
- `index.html`: `2,571줄 (833 KB)` → `1,756줄 (770 KB)` 경량화 및 버전 표시 5곳 `V60.1` → `V61.0` 갱신(**V60.1 색상/UX·금융 계산·`fi601Search`·저장소 키·Supabase 동기화·`cloud-config.js`·`README.md` 보존**).
- `package.json`(`61.0.0`, `test:perf`), `playwright.config.js`(WebKit에 V61 테스트 포함), `AGENTS.md`, `AI_HANDOFF.md`, `ARCHITECTURE.md`, `CHANGELOG.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md` 동기화.

---

## [V60.1] — 2026-12-04 (`1a7179f`, PR #5 병합 완료)

### Added (V58 Palette Restoration · Optimized Company Search · Apple-inspired Transitions)
- **`fi601Theme` (`index.html`)**: V59 7그룹 PC 사이드바·모바일 앱형 내비게이션 레이아웃을 유지한 채 V58 차콜/뉴트럴 팔레트(`#292929`, `#282828`, `#464646`, `#555555`, `#f0f0f0`, `#dcdcdc`, `#43877c`, 활성 탭 `#ffffff` 배경 / `#2a2a2a` 텍스트) 복원 및 `cubic-bezier(0.16, 1, 0.3, 1)` 기반 전환(`170ms`/`210ms`)·스켈레톤·`prefers-reduced-motion` 정제.
- **`fi601Search` (`window.fi601Search`, `index.html`)**: 5분/60건 메모리 검색 캐시, 로컬 기업 인덱스(`fi.library.v1` 관심기업·이력 포함), `180ms` 입력 디바운스(제출 시 취소), 종목코드/기업명 정확 일치 우선 랭킹, 단조 증가 `seq` 기반 stale 응답 차단, 재무제표 조회(`/api/financials`)와의 완전 분리.
- **`tests/search-and-palette-v601.spec.js`**: V58 팔레트 토큰·활성 사이드바 색상·V59 7그룹 레이아웃, 정확 일치 랭킹, `<100ms` 캐시 재검색(추가 API 0회), 재무 조회 분리, stale 응답 차단 회귀 테스트(Chromium + WebKit, 총 52건 CI 통합).

### Performance (Simulated 150ms `/api/search`, Chromium 1440×900)
- 최초 검색: `471ms` → `375ms` (`-20.4%`), 1순위 결과 `삼성전자우 · 005935` → `삼성전자 · 005930` (정확 일치 우선).
- 캐시 재검색: `223ms` (API 2회) → `47.9ms` (API 1회, 내부 캐시 히트 `0ms`, `-78.5%`, `<100ms` 목표 달성).

### Changed
- `index.html`: 버전 표시 5곳 `V60.0` → `V60.1` 갱신(**V60 무결성·V59 레이아웃·금융 계산·기존 저장소 키·Supabase 동기화·`cloud-config.js`·`README.md` 보존**).
- `package.json`(`60.1.0`, `test:search`), `playwright.config.js`(WebKit에 V60.1 테스트 포함), `AGENTS.md`, `AI_HANDOFF.md`, `ARCHITECTURE.md`, `CHANGELOG.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md` 동기화.

---

## [V60.0] — 2026-12-04 (`8b17871`, PR #4 병합 완료)

### Added (Data Integrity · Security Boundary Audit · Recovery Hardening)
- **`fi60Integrity` (`index.html` L2375–2495)**:
  - `window.fi60ValidateFiling(rows, meta)`: 공시 원자료 완전성(핵심 9개 계정 누락 탐지, 임의 보간 금지), 단위·복수 통화·숫자 형식 오류, 중복 계정 행, 재무상태표 등식, 출처(`Open DART` 14자리 `rcept_no`) 및 복수 정정공시(`MIXED_FILING_REVISIONS`, 최신 `latestReceipt` 식별) 검증.
  - `window.fi60Audit`: `FI_WORKSPACE_V1` 및 `FI_RESEARCH_V13` 백업의 비파괴 사전 검증기(UTF-8 BOM 호환).
- **`tests/data-integrity-recovery-v60.spec.js`**: 공시 무결성, UTF-8 BOM 백업 호환성, 손상 JSON 거부, `QuotaExceededError` 시 원자적 롤백, 연구 리비전 충돌 보호, 오프라인 격리 회귀 테스트(Chromium + WebKit, 총 44건 CI 통합).
- **`SECURITY.md` 2.3항**: Supabase RLS·Edge Function 경계 감사표(검증된 클라이언트 통제 vs 저장소 외부 미검증 서버 항목 구분).

### Fixed / Hardened
- **`apply(p)` (`index.html` L683)**: `fi.library.v1` / `fi.valuation.scenarios.v1` 저장 시 부분 쓰기 실패가 발생하면 직전 스냅샷으로 자동 롤백하도록 원자적 복원 보강.
- **오프라인 및 백업 BOM 가드**: `fiCloudApi`(L695)·`fi41ResearchRequest`(L665) 오프라인 시 즉시 명확한 오류 반환, `fiBackupFile`(L701)·`f13File`(L1097) UTF-8 BOM(`\uFEFF`) 제거 처리.

### Changed
- `index.html`: 버전 표시 5곳 `V59.0` → `V60.0` 갱신(**V59 UI·금융 계산·기존 저장소 키·Supabase 동기화·`cloud-config.js`·`README.md` 보존**).
- `package.json`(`60.0.0`, `test:integrity`), `playwright.config.js`(WebKit에 V60 테스트 포함), `AGENTS.md`, `AI_HANDOFF.md`, `ARCHITECTURE.md`, `CHANGELOG.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md`, `SECURITY.md` 동기화.

---

## [V59.0] — 2026-12-04 (`1325379`, PR #3 병합 완료)

### Added (Premium Financial Research Terminal UI/UX · Chromium/WebKit 검증)
- **`fi59Design` & `fi59Workspace` (`index.html` L1792–2374)**:
  - Deep Navy(`#0b192c`)·Steel Blue(`#2e5b88`)·Sage(`#2f6f5e`)·Cloud Gray(`#f4f6f9`) 디자인 토큰, `Pretendard`·`Inter`·`tabular-nums` 숫자 정렬, `160–200ms` GPU 전환 및 `prefers-reduced-motion` 지원.
  - 기존 14개 페이지 DOM 계약 유지 + 목적별 7그룹 접이식 PC 사이드바 + 모바일 앱형 내비게이션(드로어·형제 서브바·하단 5탭 바, 터치 영역 `44–46px`).
  - 통합 기업 KPI 헤더(`#fi59HeaderKpis`)·동기화 상태 배지(`#fi59SyncBadge`)·확정/추정/결측(`—`) 구분 범례, 연구 프로젝트 4단계 진행 배너(`#fi59ResearchProgress`), DCF 가정/결과 분리·워터폴(`#fi59ValWaterfall`)·5×5 민감도 히트맵, DuPont 연산자 연결 및 감사 구간 강조.
  - 마이크로태스크 병합(`scheduleRefresh`)으로 중복 렌더링·깜빡임 방지 및 WebKit 호환성 확보.
- **`tests/ui-ux-v59.spec.js` & WebKit 확장**: `playwright.config.js`·`.github/workflows/ci-validation.yml`에 Desktop/Mobile WebKit 프로젝트를 추가해 총 32건(Chromium + WebKit, `1440/1024/430/390/320px`) 자동 검증 구축.

### Changed
- `index.html`: 버전 표시 5곳 `V58.0` → `V59.0` 갱신(**금융 계산 로직·`localStorage` 키·Supabase 동기화·`cloud-config.js`·`README.md` 무변경 보존**).
- `package.json`: `59.0.0` 및 `test:ui` 스크립트 추가.
- 문서 정합성 갱신: `AGENTS.md`, `AI_HANDOFF.md`, `ARCHITECTURE.md`, `CHANGELOG.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md`.

---

## [V58.0] — 2026-12-04 (`4dcbf52`, PR #2 병합 완료)

### Fixed (검증된 계산 경계 오류 2건 최소 수정)
- **`valModel(p, base)` (`index.html` L379)**: `base.rev <= 0` 또는 비유한 값 입력 시 양수 기준 매출 검증이 누락되어 `base.rev === 0`에서 `ev: 0`을 반환하거나 음수 매출·음수 마진 조합에서 양수 영업가치가 산출되던 경계 오류를 수정(`if(!base||!Number.isFinite(base.rev)||base.rev<=0)throw Error(...)`).
- **`altCalculate(a, i, mode)` (`index.html` L915)**: `tl === 0` 또는 `tl < 0`이면서 `cl > 0`(유동부채 > 부채총계, 회계적 불가능)일 때 `pos(tl)`이 `false`가 되어 `X1`(순운전자본/자산총계)의 `cl <= tl` 범위 검사를 우회하던 경계 오류를 수정(`(finite(tl)?tl>=0&&cl<=tl:true)`).

### Added (독립 검산 Fixture · Playwright 자동 회귀 테스트 · GitHub Actions CI)
- `tests/fixtures/financial-validation.json`: 100% 합성 테스트 데이터 기반 독립 수기 검산(Python `decimal.Decimal`, `prec=40`) 기준값 구축(재무제표 정합성·비율·DuPont·기본 DCF/FCFF/WACC/TV/CAPEX/NWC/민감도 5×5·고급 DCF/DDM/FCFE/PBR/SOTP·Altman `Z`/`Z′`/`Z″`·Beneish `bs`/`cf`).
- `tests/builtin-tests.spec.js`: 기존 내장 테스트 `f13Test`(11건), `x50RunAll`(17모듈 231건), `v57Tests`(9건), `fi41Test`, `fi42Test` 및 V58.0 버전 표시 자동 검증.
- `tests/financial-validation.spec.js`: 독립 검산 fixture 대조, 경계값·결측치·단위(`원 → 억원`)·반올림·복수통화 차단 및 수정된 2건 회귀 검증.
- `tests/browser-smoke.spec.js`: PC(`1440×900`)·모바일(`390×844`) Chromium 전체 14개 페이지 및 연구 서브탭 JS 오류·콘솔 오류·수평 오버플로·`cloud-config.js` 안전성·운영 Supabase 무접속 검증.
- `package.json`, `package-lock.json`, `playwright.config.js`, `tests/static-server.mjs`, `.github/workflows/ci-validation.yml`: PR·Push 시 PC/모바일 Playwright 검증과 정적 비밀키 스캔을 자동 실행하는 CI 파이프라인 구축.

### Changed
- `index.html`: 버전 표시 5곳을 `V57.0` → `V58.0`으로 갱신(기존 기능·UI·`localStorage` 키·Supabase 동기화·`cloud-config.js` 100% 보존).
- 문서 정합성 갱신: `AGENTS.md`, `AI_HANDOFF.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md`, `ARCHITECTURE.md`, `CHANGELOG.md`, `.gitignore`(Playwright 아티팩트 무시 추가).

---

## [PR #1] — 2026-12-04 (`ccfea8c`, `docs/ai-handoff-system` 병합)

### Added
- AI 인수인계 및 거버넌스 문서 체계 9종 구축(`AGENTS.md`, `AI_HANDOFF.md`, `MASTER_PLAN.md`, `PROJECT_STATE.md`, `ARCHITECTURE.md`, `SECURITY.md`, `CHANGELOG.md`, `.github/pull_request_template.md`, `.gitignore`).

---

## [V57.0] — 2026-11-29 (`ea65f28`)

- **Git 확인 커밋**: `db4bf68` (`Delete index.html`) → `ea65f28` (`Add files via upload`)
- **검증된 코드 기준 상태 (`index.html` 1,792줄, 약 779 KB)**:
  - `<title>FINANCIAL INTELLIGENCE · V57.0</title>`
  - V53–V57 주석 및 구현 확인: 범위 지정 검토(scoped review), 후보/확정 왜곡표시 분리(`v54Model`, `BigInt` 집계), 안전 워크플로(`workflow55`), 계층화 표본 선정(`sampling56`), 상세 보고 및 `v57Tests`.
  - 기존 모듈 포함 확인: 14개 페이지 및 `V39` 내비게이션(`fi39Navigation`), 기본/고급 DCF·WACC·SOTP·V44 부문 연계(`s44Scope`/`s44Resolve`), Altman Z-Score(`Z`/`Z′`/`Z″`), Beneish M-Score, 모의감사(`f15`~`f22`), AI 리뷰 검증 및 17개 테스트 묶음(`x50All`/`x50RunAll`), Supabase 동기화(`fi_workspace`, `fi_research_workspace_v41`, `functions/v1/fi-api`).

---

## Git 커밋에서 `<title>` 태그로 검증된 과거 버전 전환 이력 (2026-11-26 ~ 2026-11-27)

아래 표는 Git 커밋의 `index.html` `<title>` 값과 커밋 날짜·해시로 직접 확인된 버전 전환만 수록합니다. 각 버전의 상세 변경점은 커밋 메시지가 일괄 업로드 형식이므로 추정 기재하지 않습니다.

| 버전 (`<title>`) | 확인 커밋 | 날짜 | 커밋 메시지 |
| --- | --- | --- | --- |
| `V50.0` | `8568f8c` | 2026-11-27 | `Rename index (17).html to index.html` |
| `V46.0` | `a4d82b6` | 2026-11-27 | `Rename index (16).html to index.html` |
| `V42.1` | `bf0db73` | 2026-11-27 | `Rename index (15).html to index.html` |
| `V42.0` | `f5a9c8b` | 2026-11-27 | `Rename index (14).html to index.html` |
| `V41.0` | `eeef11c` | 2026-11-27 | `Rename index (9).html to index.html` |
| `V39.0` | `23b1b1b` | 2026-11-27 | `Rename index (8).html to index.html` |
| `V38.0` | `1908448` | 2026-11-27 | `Rename index (7).html to index.html` |
| `V21.0` | `df32b9b` | 2026-11-27 | `Rename index (6).html to index.html` |
| `V20.0` | `a1a907f` | 2026-11-27 | `Rename index (5).html to index.html` |
| `V17.0` | `534c0fd` | 2026-11-27 | `Rename index (4).html to index.html` |
| `V16.0` | `2c1cd57` | 2026-11-27 | `Rename index (3).html to index.html` |
| `V15.0` | `a011c5f` | 2026-11-27 | `Rename index (2).html to index.html` |
| `V14.0` | `3ab89a4` | 2026-11-27 | `Rename index (1).html to index.html` |
| `V13.0` | `a81fe59` | 2026-11-27 | `Add files via upload` |
| `V10.0` | `a4faa32` / `bfaf9c7` | 2026-11-26 | `Rename index (12)/(11).html to index.html` |
| `V9.3.1` | `b0d0659` | 2026-11-26 | `Rename index (10).html to index.html` |

- `V9.3.1` 이전 이력: 현재 로컬 shallow clone 범위 밖으로 미확인(추정 금지).
