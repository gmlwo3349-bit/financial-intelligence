# V70.0 Global Financial Data Intelligence (SEC EDGAR)

본 문서는 `FINANCIAL INTELLIGENCE V70.0`의 글로벌 재무데이터 수집·검증 엔진(`scripts/fi-sec-v70.js`, `window.fi70Sec`), 인증 서버사이드 프록시 참조 소스(`supabase/functions/fi-api/sec-edgar-proxy.ts`), 그리고 V69.1 6대 보완 사항을 기술합니다.

## 1. 구현 범위 (`window.fi70Sec`, `FI_SEC_V70_1`)
- **Ticker/CIK 검색 (`searchTickers`, `padCik10`)**: SEC `company_tickers.json` 인덱스를 기반으로 정확한 Ticker 일치 → 10자리 zero-padded CIK 일치 → Ticker 접두 → 기업명 부분 일치 순으로 정렬.
- **공시 제출 이력 파싱 (`parseSubmissions`)**: SEC `submissions/CIK##########.json`의 `filings.recent` 컬럼형 배열에서 `10-K`, `10-K/A`, `10-Q`, `10-Q/A`, `20-F`, `20-F/A`를 파싱하고 제출 대리인(filing agent) CIK와 발행사 CIK 차이를 구분(예: Microsoft FY2024 10-K `0000950170-24-087843` vs 발행사 CIK `0000789019`). 정정공시(`/A`)는 동일 `(baseForm, reportDate)`의 원공시와 자동 연결.
- **원본 XBRL 팩트 및 Point-in-Time (`parseCompanyFacts`, `selectPointInTimeFacts`)**:
  - `us-gaap`, `ifrs-full`, `dei` 네임스페이스의 원본 XBRL 팩트(`taxonomy`, `tag`, `unit`, `val`, `start`, `end`, `fy`, `fp`, `accn`, `filed`, `form`, `frame`)를 원형 보존.
  - **회계기준 판정**: 통화(`USD` 등)로 추측하지 않고 XBRL 네임스페이스(`us-gaap` → `US-GAAP`, `ifrs-full` → `IFRS`)로만 엄격히 도출(`accountingStandardSource: 'xbrl_taxonomy'`).
  - **Point-in-Time (`asOfDate`)**: `filed <= asOfDate` 필터로 미래 정보 편향(look-ahead bias) 차단. 동일 기간 정정공시(`10-K/A`, `10-Q/A`)가 기준일 이하에 존재할 경우 최신 `filed` 팩트를 채택하고 대체된 원공시를 `provenance.supersededFilings`에 투명하게 기록.
  - **금융업 태그 및 무보간 원칙**: JPMorgan 등 은행의 `RevenuesNetOfInterestExpense` 태그를 지원하며, 미보고 항목(`op`, `capex`)은 0으로 보간하지 않고 `null`로 유지.
- **표준 행 변환 (`toCanonicalRows`)**: 기존 FI 파이프라인 호환 행 구조(`sj_div`, `account_id`, `thstrm_amount`, `currency`, `unit`, `fiscalEndDate`, `filedDate`, `rcept_no`, `xbrlTag`, `accountingStandard`)로 변환.
- **읽기 전용 인증 프록시 (`fetchViaProxy`, `supabase/functions/fi-api/sec-edgar-proxy.ts`)**:
  - 유료 API 미사용, 공식 SEC EDGAR 공개 엔드포인트(`www.sec.gov`, `data.sec.gov`)만 대상.
  - Supabase JWT 인증, CORS 화이트리스트, 10자리 CIK 형식 검증, `SEC_EDGAR_USER_AGENT` 환경변수 필수 검증(미설정 시 503 fail-closed).
  - **운영 미배포(Reference Source Only)**: 사용자 승인 없이 운영 Supabase Edge Function 배포·DB·Secrets 변경을 수행하지 않음.

## 2. 검증된 FY2024 SEC EDGAR 10-K 기업 (`tests/fixtures/v70-sec-edgar-golden.json`)
| 기업 | Ticker | CIK | 결산일 (비12월 결산 포함) | 접수번호 | 회계기준 | 매출(USD) | 순이익(USD) |
| --- | --- | --- | --- | --- | --- | ---: | ---: |
| Apple Inc. | `AAPL` | `0000320193` | `2024-09-28` | `0000320193-24-000123` | `US-GAAP` | 391,035,000,000 | 93,736,000,000 |
| Microsoft Corp | `MSFT` | `0000789019` | `2024-06-30` | `0000950170-24-087843` | `US-GAAP` | 245,122,000,000 | 88,136,000,000 |
| Alphabet Inc. | `GOOGL` | `0001652044` | `2024-12-31` | `0001652044-25-000014` | `US-GAAP` | 350,018,000,000 | 100,118,000,000 |
| JPMorgan Chase | `JPM` | `0000019617` | `2024-12-31` | `0000019617-25-000270` | `US-GAAP` | 177,556,000,000 | 58,471,000,000 |

## 3. V69.1 6대 보완 사항 (`scripts/fi-industry-v69.js`)
1. **OCF/FCF 혼동 제거**: `ocfMarginPct`와 `fcfMarginPct`를 분리하여 `capex` 미입력 시 `fcfMarginPct`를 `null`로 유지(OCF를 FCF로 오인 금지).
2. **통화 기반 회계기준 추측 제거**: `accountingStandard`는 명시 입력 시에만 기록하고 미입력 시 `null` 유지.
3. **비교가능성 메타데이터 보강**: 연결/별도 누락(`MISSING_CONSOLIDATION_BASIS`), 결산일 누락(`MISSING_FISCAL_END_DATE`) 검증 추가.
4. **미검증 피어 차단 가드**: `requireVerifiedProvenance: true` 시 `UNVERIFIED_PEER_PROVENANCE` 경고/차단.
5. **실제 활성 기업 타깃 선택**: `#fi69SyncActiveTargetBtn`으로 현재 로드된 기업 데이터를 타깃으로 직접 연동.
6. **실제 보고서 HTML 내보내기**: `#fi69ExportReportBtn` 클릭 시 Blob 기반 다운로드 링크(`#fi69DownloadHtmlLink`) 생성.

## 4. 미구현 / 향후 로드맵 경계
- 실서비스 운영 Edge Function 배포 및 실계정 라이브 SEC EDGAR 왕복 통합 테스트는 **미구현/미검증**(승인 전 배포 금지).
- 글로벌 회계기준 매핑·단위/통화 환산·다중 통화 표준화(**V70.1**), 글로벌 가치평가(**V71**), FI–PI 통합(**V72**)은 계획 단계(**미구현**).
