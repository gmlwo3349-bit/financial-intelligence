# V70.2 SEC Production Readiness — Router, Hardening, Isolated Deployment & Authenticated Browser Smoke Runbook

> [!CAUTION]
> **운영 미배포(NOT DEPLOYED)**: `supabase/functions/fi-api/index.ts` 및 `sec-edgar-proxy.ts`는 참조 소스(Reference Source)이며, 소유자의 명시적 승인 없이 운영 Supabase Edge Functions 배포·DB 스키마/RLS 변경·Secrets 변경·유료 API 도입을 수행하지 않습니다.

## 1. 기존 `fi-api` 라우터 보존 및 SEC 라우트 통합 (`supabase/functions/fi-api/index.ts`)
- `index.html`의 `fiCloudApi(path)` 실운용 프로토콜(`POST /functions/v1/fi-api`, `{ path, params }`, `apikey` + `Authorization: Bearer <JWT>`)을 100% 보존합니다.
- **기존 5개 DART/시장 라우트 보존**: `/api/status`, `/api/search`, `/api/financials`, `/api/market`, `/api/audit-opinion` → 기존 검증된 `legacyDartHandler`로 무변경 위임.
- **신규 3개 SEC 인증 읽기 전용 라우트 통합**: `/api/sec/tickers`, `/api/sec/submissions`, `/api/sec/companyfacts` → `POST { path, params }` 및 `GET /api/sec/*` 양쪽 모두 `handleSecEdgarProxy`로 위임(JWT 검증·CORS·CIK 검증·Rate Limiter ≤8 req/s·TTL 캐시·재시도).
- **클라이언트 실클라우드 설정·세션 연동 (`scripts/fi-sec-v70.js`)**: `window.FI_CLOUD_CONFIG.url`(`/functions/v1/fi-api`) + `window.FI_CLOUD_CONFIG.key`(`apikey`) + `localStorage['fi-v8-auth']` 유효 세션 토큰을 자동 연동하며 비인증 시 `401 AUTHENTICATION_REQUIRED`로 fail-closed 처리.

## 2. V70.2 5대 회계·공시 정합성 보강 (`scripts/fi-accounting-v701.js`, `scripts/fi-sec-v70.js`)
1. **혼합 기간 Fail-Closed 차단**: `normalizeSecStatement()`에서 주요 팩트 결산일이 혼재하면 경고만 띄우고 통과시키지 않고 `ok: false, error: 'MIXED_FISCAL_END_DATES', metrics: null`로 차단.
2. **발행사 CIK 일치 검증**: `factsJson.cik`과 `submissionsJson.cik` 불일치 시 `ok: false, error: 'ISSUER_CIK_MISMATCH'`로 차단.
3. **미확인 비지배지분(NCI) 오판 방지**: `equityTotal`·`equityNci`가 모두 미보고일 때 `Assets - Liabilities == equityParent`가 성립하면 `IMPLICIT_ZERO_BS_RECONCILED`로 투명 표기하고, 불일치 시 `equityTotal = null`, `nciStatus = 'UNKNOWN_NCI_UNRECONCILED'`, `bsBalanced = false`로 차단(임의 0 보간 금지).
4. **분기/YTD/TTM 기간 정렬 엄격화**: `computeQuarterlyFromYtd`는 `(YTD_Q2 - Q)`, `(YTD_Q3 - YTD_Q2)`, `(FY - YTD_Q3)`만 허용(`INVALID_Q_YTD_ALIGNMENT` 차단); `computeTtm`은 `ytdCurrent`와 `ytdPrior` 간 350–380일(1년 정렬) 및 유효 YTD 구분을 강제(`YTD_ALIGNMENT_MISMATCH` 차단).
5. **접수시각(Acceptance Timestamp) 출처 추적**: `acceptanceDateTimeSource`(`submissions_recent` / `fact_embedded` / `filed_date_fallback` / `unavailable`)를 기록하고, `strictAcceptanceTimestamp: true` 시 실제 접수시각이 없는 팩트의 자정 추정 폴백을 차단.

## 3. 독립 Edge Function(`fi-api-sec`) 배포 → 인증 브라우저 스모크 테스트 → 롤백 절차 (승인 후 운영자 실행)

> **핵심 격리 원칙**: `supabase/functions/fi-api-sec/index.ts`는 독립 함수(`fi-api-sec`, `Deno.serve` 엔트리포인트)로 배포하며, **기존 운영 `fi-api` 및 Open DART 연동은 단 1줄도 수정·재배포하지 않습니다.** 프론트엔드(`scripts/fi-sec-v70.js`) 역시 SEC 요청만 `/functions/v1/fi-api-sec`로 분리 라우팅합니다.

1. **사전 승인 후 독립 함수 배포 (`fi-api` 및 DB 무변경)**:
   ```bash
   # 1) SEC 공정접근 User-Agent 시크릿 등록 (기존 DART_API_KEY 및 DB 무변경)
   supabase secrets set SEC_EDGAR_USER_AGENT="FinancialIntelligence/70.2 (your-email@domain.com)" --project-ref dsukldtcibppndhnxfta

   # 2) 독립 SEC Edge Function 배포 (기존 운영 fi-api 무변경)
   supabase functions deploy fi-api-sec --project-ref dsukldtcibppndhnxfta
   ```
2. **배포 직후 인증/비인증 스모크 테스트**:
   - **비인증 차단 (`401`)**:
     ```bash
     curl -i -X POST "https://dsukldtcibppndhnxfta.supabase.co/functions/v1/fi-api-sec" \
       -H "Content-Type: application/json" \
       -H "apikey: <PUBLISHABLE_KEY>" \
       -d '{"path":"/api/sec/status","params":{}}'
     # 기대: HTTP 401 UNAUTHORIZED
     ```
   - **인증 브라우저 스모크 (AAPL/MSFT/GOOGL/JPM)**:
     로그인된 브라우저 세션(`fi-v8-auth`)에서 `#fi70SecPanel` 검색 → 기업 선택 또는 `window.fi70Sec.selectCompany('0000320193')` 실행 → `US-GAAP`, `acceptanceDateTimeSource: 'submissions_recent'` 및 기존 DART `/api/status` 정상 동작 확인.
3. **즉시 롤백 (`fi-api` 무영향)**:
   ```bash
   # 옵션 A: 즉시 fail-closed(503) 차단
   supabase secrets unset SEC_EDGAR_USER_AGENT --project-ref dsukldtcibppndhnxfta

   # 옵션 B: 독립 함수 완전 제거 (기존 fi-api/DART 무영향)
   supabase functions delete fi-api-sec --project-ref dsukldtcibppndhnxfta
   ```
