# INDUSTRY_INTELLIGENCE_V69.md — FI V69.0 Industry Intelligence & V68.1 보완 보고서

본 문서는 `FINANCIAL INTELLIGENCE · V69.0`에 추가된 **Industry Intelligence** 모듈(`scripts/fi-industry-v69.js`, `window.fi69Industry`)의 업종 KPI, 피어 비교가능성·허위 데이터 차단, R-7 백분위수·밸류에이션 분포, 경쟁 지위·산업 사이클·리스크 레지스터, Python 50자리 `Decimal` 독립 검증 및 V68.1 4대 보완 사항을 기록합니다.

---

## 1. V69.0 Industry Intelligence (`window.fi69Industry`)

1. **비교가능성 강제 & 허위 데이터 차단 (`filterComparablePeers`)**:
   - 대상기업과 피어 간 **동일 결산연도(`fiscalYear`) · 동일 통화(`currency`) · 동일 회계기준(`K-IFRS` / `US-GAAP` / `IFRS`)**을 검증하고, 불일치 피어·중복 피어·출처/인용 누락 피어·`가상 데이터`/데모 피어를 자동 제외(`excluded[]`에 사유 명시).
2. **업종 KPI & 피어 벤치마킹 (`benchmarkPeers`)**:
   - 6개 업종 체계(`SEMICONDUCTOR`, `SOFTWARE_SAAS`, `INDUSTRIAL_MFG`, `CONSUMER_RETAIL`, `FINANCIAL_BANK`, `GENERAL`)에 대해 결측치를 `0`으로 보간하지 않고 R-7 선형 보간 분위수(`min`, `p25`, `median`, `p75`, `max`, `mean`, `iqr`)와 `missingCount`를 산출.
   - Mid-rank 백분위 순위(`(below + 0.5*equal) / n * 100`) 및 사분위(`Q1_TOP`–`Q4_BOTTOM`) 계산(`netDebtToEbitda` 등 낮을수록 유리한 지표는 역방향 순위 적용).
3. **밸류에이션 분포 (`computeValuationDistributions`)**:
   - `PER`, `PBR`, `EV/EBITDA`, `EV/EBIT` 분포 산출(음수·0 분모 제외, 선택적 Tukey `1.5×IQR` 이상치 필터). `FINANCIAL_BANK` 업종은 `EV/EBITDA`·`EV/EBIT` 자동 차단.
4. **경쟁 지위 · 산업 사이클 · 근거 연결 리스크 & 보고서**:
   - `assessCompetitivePosition`: 수익성 × 성장성 피어 중위 대비 4분면(`LEADER` / `HIGH_GROWTH_CHALLENGER` / `MATURE_CASH_COW` / `LAGGARD`, 데이터 부족 시 `INSUFFICIENT_DATA`).
   - `assessIndustryCycleAndRisks`: 사이클 국면(`EXPANSION` / `PEAK_OVERINVESTMENT` / `CONTRACTION` / `TROUGH_RECOVERY`) 및 출처 근거 필수 리스크 레지스터(근거 없는 리스크 항목 자동 거부).
   - `generateIndustryReport`: `FI_INDUSTRY_REPORT_V69_1` 근거 연결 산업 보고서 및 `peers` 페이지 지연 마운트 `#fi69IndustryPanel`.
5. **독립 검증**: [v69_industry_reference.py](../scripts/validation/v69_industry_reference.py) (Python 50자리 `Decimal`) & [v69-industry-golden.json](../tests/fixtures/v69-industry-golden.json).

---

## 2. V68.1 4대 보완 사항 (`scripts/fi-report-v68.js`, `scripts/fi-research-v65.js`)

1. **구 DOM 증거 누출 차단**: `gatherLiveContext()`가 `overrides.rows` 지정 시 또는 활성 DOM `#title`/`#meta`가 기준 공시와 불일치할 때 이전 기업의 `#altOut`/`#msStatus` DOM 텍스트를 읽지 않도록 차단(`domSignalsBoundToActiveFiling`).
2. **누락 출처 메타데이터 추적**: `collectEvidenceLinks()`에 `missingProvenanceFields[]`(`rceptNo`, `source`, `fiscalEndDate`) 명시.
3. **비12월 결산일 임의 생성 제거**: `prov.year ? "${prov.year}-12-31"` 하드코딩을 제거하고 `prov.fiscalEndDate || prov.asOfDate || null` + 별도 `fiscalYear`로 분리.
4. **보고서 스냅샷 인증 클라우드 동기화**: `fi_research_workspace_v41` (`FI_RESEARCH_V13`) 엔벨로프에 선택적 `v68Reports`를 통합하고 `window.fi68Report.sync`와 5-키 원자적 롤백을 지원(DB 스키마·Secrets 무변경).
