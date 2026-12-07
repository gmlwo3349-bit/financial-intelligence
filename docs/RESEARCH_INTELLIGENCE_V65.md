# RESEARCH_INTELLIGENCE_V65.md — FI V65.0 Research Intelligence 설계·검증 및 운영 가이드

본 문서는 `FINANCIAL INTELLIGENCE · V65.0`에 추가된 **Research Intelligence** 모듈(`scripts/fi-research-v65.js`, `window.fi65Research`)의 설계 원칙, 1차 공시 출처 검증(Primary Filing Provenance), 사실 vs 가정 계층 분리, V64 검증 엔진 재사용 구조, 버전 동기화 및 병합 후 라이브 배포 확인 절차를 기록합니다.

- 공통 개발·금융 검증 규칙: [AGENTS.md](../AGENTS.md)
- 현재 프로젝트 상태: [PROJECT_STATE.md](../PROJECT_STATE.md)
- V63 가치평가 방법론: [VALUATION_METHODOLOGY_V63.md](VALUATION_METHODOLOGY_V63.md)
- V64 독립 금융모형 검증: [FINANCIAL_MODEL_VALIDATION_V64.md](FINANCIAL_MODEL_VALIDATION_V64.md)

---

## 1. 아키텍처 및 무빌드 호환성

- **모듈 위치**: `scripts/fi-research-v65.js` (`<script id="fi65Research" src="./scripts/fi-research-v65.js?v=65.0" defer></script>`)
- **전역 네임스페이스**: `window.fi65Research` (`version: '65.0.0'`, `format: 'FI_RESEARCH_V65_1'`)
- **지연 UI 마운트**: `scripts/fi-workspace.js`의 `onPageFlush('research')` 훅을 통해 사용자가 **연구(Research)** 페이지에 진입할 때만 `#fi13Panel` 내부에 `#fi65Panel`(5개 탭: `thesis`, `drivers`, `scenarios`, `fva`, `history`)을 지연 마운트한다. 초기 로드 성능 및 기존 14개 페이지 레이아웃을 보존한다.
- **기존 엔진·저장소·Supabase 보존**:
  - 기존 계산 엔진(`index.html`, `scripts/fi-integrity.js`, `scripts/fi-advanced.js`, `scripts/fi-valuation-v63.js`) 및 `cloud-config.js`의 로직/키를 수정하지 않는다.
  - 기존 `localStorage` 키(`fi.library.v1`, `fi.valuation.scenarios.v1`, `fi.research.v13.*`, `fi.cloud.recovery.v1.*`, `fi.research.sync.v41.*`)를 건드리지 않고, 계정 격리 전용 네임스페이스 `fi.research.v65.<scope>`에만 저장한다.
  - PWA 정체성(`id: "./"`, `name: "FINANCIAL INTELLIGENCE"`, `short_name: "FI"`, `start_url: "./"`, `scope: "./"`, `display: "standalone"`, `#292929`, `v2` 모노크롬 아이콘)을 그대로 유지한다.

---

## 2. 1차 공시 출처 검증 및 허위 데이터 방지 (Provenance & Anti-Fabrication)

`AGENTS.md` §2.1, §2.6, §2.8 원칙에 따라 **사실(Audited Primary Filing Fact)**과 **사용자 가정/추정(Assumption / Estimate)**을 데이터 구조와 UI 배지에서 엄격히 분리한다.

| 등급 (`tier`) | 판정 조건 (`verifyProvenance`) | 활용 제한 |
| --- | --- | --- |
| `PRIMARY_FILING` | 1) 출처가 `Open DART 실데이터` 등 검증된 1차 공시 소스, 2) 14자리 Open DART 접수번호(`rcept_no`) 또는 SEC EDGAR Accession 번호 형식 일치, 3) `fi623Integrity` 기준 재무상태표 항등식 정합 및 단일 통화 일치 | 감사 기준 실적·기초 매출·Forecast-vs-Actual 기준선으로 사용 가능 |
| `NON_PRIMARY_DEMO` | 내장 샘플(`#demo`) 또는 비공시 데모 데이터 | UI에 비공시/학습용 경고 배지 표시, 1차 공시 사실로 승격 불가 |
| `UNVERIFIED` | 접수번호 누락·형식 오류·출처 불명·통화 혼재·BS 불일치 | 감사 실적으로 등록 차단(`validateEvidence` 거부) |

- **근거 검증(`validateEvidence`)**: 모든 매출 드라이버 및 투자 논리 항목은 출처 유형(`PRIMARY_FILING`, `EARNINGS_CALL`, `INDUSTRY_REPORT`, `MANAGEMENT_GUIDANCE`, `USER_ASSUMPTION`)과 인용 근거(`citation`)를 필수로 요구한다. `PRIMARY_FILING`을 선언하면서 유효한 접수번호/Accession이 없으면 즉시 거부한다.
- **결측치 임의 보간 금지(`no imputation`)**: 주식수 누락 시 `EPS`는 `null`로 유지하고, 실적 누락 연도는 `0`으로 대체하지 않고 `MISSING` 상태로 분리한다.

---

## 3. 핵심 기능 명세 (`window.fi65Research`)

1. **기업 리서치 워크스페이스 & 투자 논리 (`getWorkspace`, `upsertWorkspace`, `upsertThesis`)**
   - 기업코드(`corp_code`/티커) 단위로 핵심 논리(`coreThesis`), 촉매(`catalysts`), 핵심 리스크(`risks`), 반증 조건(`invalidationTriggers`), 출처 메타데이터를 구조화해 저장한다.
   - `exportWorkspaceJson` / `importWorkspaceJson`: `FI_RESEARCH_V65_1` 포맷, UTF-8 BOM 제거, `2MB` 용량 제한, FNV-1a 무결성 체크섬 검증, 실패 시 원자적 롤백을 지원한다.
2. **근거 연결 매출 드라이버 & 5개년 실적 예측 (`buildDriverForecast`, `buildEarningsForecast`)**
   - 부문별 매출 드라이버(기준 매출·연도별 성장률·근거 객체)를 합산하되, 감사된 기준 연도 총매출(`auditedBaseRevEok`)과의 차이를 `unallocatedResidual`로 명시 노출해 임의 끼워맞춤을 방지한다.
   - 5개년 매출·EBIT·EBITDA·NOPAT·순이익·EPS(`shares > 0`일 때만 산출, 미입력 시 `null`)·FCFF를 산출한다.
3. **V64 검증 엔진 재사용 시나리오 평가 (`evaluateScenario`, `compareScenarios`)**
   - `window.fi63Valuation.assessSectorSuitability`로 업종 적합성을 선검증하여 금융업(`financial`)에 대한 FCFF DCF 적용을 차단한다.
   - `window.fi63Valuation.fcffValuation`(내부적으로 V64 검증 통과 `valModel` 재사용), 선택적 `fcfeValuation`, `reconcileModels`를 호출한다.
   - 이질적 모형 간 임의 평균(`blendedTarget`)은 생성하지 않는다(`undefined` 유지).
4. **예측 대비 실적 추적 (`recordActual`, `computeForecastVsActual`)**
   - 예측 연도와 감사 실적을 매칭해 연도별 차이(`variance`), 차이율(`variancePct`), 판정(`BEAT` / `MISS` / `INLINE`, ±2% 기준), 누락(`MISSING`)을 산출하고 집계 지표(`MAE`, `MAPE`, `biasPct`, `hitRate5Pct`)를 계산한다.
5. **가치평가 이력 및 변경 대사 (`recordValuationSnapshot`, `getValuationHistory`, `diffValuationSnapshots`)**
   - 기업별 최대 50건의 가치평가 스냅샷(시각·모형·가정·EV·지분가치·주당가치·출처 등급)을 누적 보관하며, 두 스냅샷 간 `evDelta`, `equityDelta`, `priceDelta`, `priceDeltaPct`, `waccDeltaBps`, `assumptionsChanged`를 감사 추적한다.

---

## 4. V65.0 버전 및 캐시 버스팅 동기화 범위

- `index.html`: `<title>FINANCIAL INTELLIGENCE · V65.0</title>`, 사이드바 푸터 `V65.0`, `#fi13Panel` 헤더 `V65.0`, 보고서(`report()`) 및 AI 리뷰 패킷(`x50Body()`) 버전 라벨을 `V65.0`으로 동기화하고, `manifest.webmanifest`, `v2` 아이콘, `styles/fi-theme.css`, 5개 `defer` 스크립트에 `?v=65.0` 캐시 버스팅을 적용했다.
- `manifest.webmanifest`: 아이콘 경로의 쿼리 문자열을 `?v=65.0`으로 동기화(PWA 정체성 및 `v2` 파일명 유지).
- `package.json` / `package-lock.json`: 루트 패키지 버전 `"65.0.0"` 동기화.

---

## 5. 병합 후 라이브 배포 검증 체크리스트 (Owner Merge 후 수행)

GitHub Pages(`https://gmlwo3349-bit.github.io/financial-intelligence/`)는 PR이 `main`에 병합된 뒤 자동 배포됩니다. 소유자 병합 완료 후 아래 읽기 전용 확인을 수행합니다:

1. `GET https://gmlwo3349-bit.github.io/financial-intelligence/` 응답 HTTP 200 및 `<title>FINANCIAL INTELLIGENCE · V65.0</title>`, `fi-research-v65.js?v=65.0`, `manifest.webmanifest?v=65.0` 포함 확인.
2. `GET https://gmlwo3349-bit.github.io/financial-intelligence/scripts/fi-research-v65.js?v=65.0` HTTP 200 확인.
3. `GET https://gmlwo3349-bit.github.io/financial-intelligence/manifest.webmanifest?v=65.0` HTTP 200 및 `short_name: "FI"`, `fi-icon-v2-192.png?v=65.0` 확인.
4. 브라우저에서 **연구** 탭 진입 시 `#fi65Panel` 정상 마운트 및 사이드바 버전 배지 `V65.0` 표시, 기존 저장 데이터(`fi.library.v1` 등) 무손실 확인.
