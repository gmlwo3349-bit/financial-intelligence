# V70.1 Global Accounting Normalization

본 문서는 `FINANCIAL INTELLIGENCE V70.1`의 DART(K-IFRS) · SEC EDGAR(US-GAAP/IFRS) 글로벌 회계 정규화 엔진([fi-accounting-v701.js](file:///C:/Users/thrpo/FI-Work/scripts/fi-accounting-v701.js), `window.fi701Norm`), SEC 검색→기업 선택→인증 프록시 워크플로([fi-sec-v70.js](file:///C:/Users/thrpo/FI-Work/scripts/fi-sec-v70.js)), 그리고 SEC Rate Limiting·TTL 캐시·재시도 보강 내역을 기술합니다.

## 1. 글로벌 회계 정규화 핵심 규칙 (`window.fi701Norm`, `FI_GLOBAL_NORM_V701`)
- **기간 분류 (`classifyDurationPeriod`)**: 시작일~종료일 일수 기준으로 `INSTANT`, 단독 분기 `Q`(65–115일), 6개월 누적 `YTD_Q2`(165–205일), 9개월 누적 `YTD_Q3`(255–295일), 연간 `FY`(300–400일)를 엄격히 구분.
- **단독 분기 및 TTM 산출 (`computeQuarterlyFromYtd`, `computeTtm`)**:
  - 단독 Q2 = `YTD_Q2 - Q1`, `TTM = FY_prior + YTD_current - YTD_prior`.
  - 통화·회계기준·연결/별도 기준·연속 사업연도·기간 경계가 모두 일치할 때만 산출하며, 불일치·결측 시 임의 보간 없이 `null` 및 사유 반환.
- **접수시각(Acceptance Timestamp) & 일관 기간 강제**:
  - `submissions.filings.recent.acceptanceDateTime`을 연결해 `asOfTimestamp`(ISO-8601 UTC) 기준 장중 정정공시 선후 관계를 결정론적으로 정렬.
  - 선택된 주요 팩트의 결산일이 혼재하면 `MIXED_FISCAL_END_DATES` 플래그를 기록.
- **통화·단위 정규화 (`normalizeUnitAmount`)**: 원시 단위(`unitMultiplier`, 예: 백만원 `1e6`)를 기준 단일 통화 단위(`baseUnit: '1'`)로 정규화하되 원시값·배수를 보존하며, 명시적 환율 없이 통화를 임의 환산하지 않음.
- **연결 자본 / 비지배지분(NCI) 분리**:
  - `equityParent`(지배주주 자본), `equityNci`(비지배지분), `equityTotal`(자본총계)을 명시 분리하고 `Assets = Liabilities + EquityTotal` 및 `EquityTotal = EquityParent + EquityNci` 항등식을 검증.
- **기말 실제 주식수 vs 가중평균 주식수 분리**:
  - `shares.actualEnding`(`CommonStockSharesOutstanding`), `shares.weightedBasic`, `shares.weightedDiluted`를 분리하여 시가총액·주당가치와 EPS 분모 혼용을 차단.
- **현금 CAPEX vs 비현금 CAPEX 분리**:
  - `capexCash`(`PaymentsToAcquirePropertyPlantAndEquipment` / DART `유형자산의 취득`)와 `capexNonCash`(`CapitalExpendituresIncurredButNotYetPaid`)를 분리하여 현금 `fcfCash = ocf - capexCash`에 비현금 항목이 혼입되지 않도록 보장.

## 2. SEC 프록시 Rate Limiting · 캐싱 · 재시도 & UI 워크플로
- **서버 참조 소스([sec-edgar-proxy.ts](file:///C:/Users/thrpo/FI-Work/supabase/functions/fi-api/sec-edgar-proxy.ts)) 및 클라이언트(`fetchViaProxy`)**:
  - SEC Fair Access 준수 슬라이딩 윈도 Rate Limiter(기본 ≤ 8 req/sec), 엔드포인트별 TTL 캐시(`tickers` 1h, `submissions` 5m, `companyfacts` 15m), 일시적 `429`/`5xx` 지수 백오프 재시도(`Retry-After` 존중, `400`/`401`/`403`/`404` 비재시도).
- **연결 워크플로**: `#fi70SecPanel`에서 검색 → 기업 선택 버튼(`.fi70-select-co`) → `selectCompany(cik)` → 인증 프록시 조회 → `window.fi701Norm.normalizeSecStatement()` 정규화 결과 표시(기존 DART 검색·엔진 무변경).
- **배포/롤백 가이드**: 별도 문서 [SEC_PROXY_DEPLOYMENT_AND_ROLLBACK_V701.md](file:///C:/Users/thrpo/FI-Work/docs/SEC_PROXY_DEPLOYMENT_AND_ROLLBACK_V701.md) 참조 (**운영 미배포**).

## 3. 독립 50자리 Python Decimal 검증
- [v701_accounting_reference.py](file:///C:/Users/thrpo/FI-Work/scripts/validation/v701_accounting_reference.py) + [v701-accounting-normalization-golden.json](file:///C:/Users/thrpo/FI-Work/tests/fixtures/v701-accounting-normalization-golden.json)으로 삼성전자 FY2025 K-IFRS(DART), Apple FY2024 US-GAAP(SEC 10-K), 단독 분기/TTM 대사 검증.
