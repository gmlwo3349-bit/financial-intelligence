# SEC EDGAR Proxy Deployment & Rollback Runbook (V70.1)

> [!CAUTION]
> **운영 미배포(NOT DEPLOYED)**: `supabase/functions/fi-api/sec-edgar-proxy.ts`는 참조 소스(Reference Source)이며, 소유자의 명시적 승인 없이 운영 Supabase Edge Functions 배포·Secrets 변경·DB 변경을 수행하지 않습니다.

## 1. 사전 점검 (Pre-Deploy Checklist)
1. **유료 API 미사용 확인**: `sec-edgar-proxy.ts`는 공식 SEC EDGAR(`www.sec.gov`, `data.sec.gov`) 읽기 전용 `GET` 요청만 수행합니다.
2. **필수 시크릿 준비** (Supabase Dashboard → Project Settings → Edge Functions → Secrets):
   - `SEC_EDGAR_USER_AGENT`: SEC 공정접근(Fair Access) 정책 준수 문자열 (예: `FinancialIntelligence/70.1 (contact@yourdomain.com)` — 반드시 이메일 포함, 미설정 시 `503` fail-closed).
   - `ALLOWED_ORIGINS`: 허용 오리진 목록 (예: `https://gmlwo3349-bit.github.io`).
   - 기존 `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `DART_API_KEY`는 절대 수정하거나 삭제하지 않습니다.
3. **기존 `fi-api` 라우터 통합 확인**: `supabase/functions/fi-api/index.ts`에서 `/api/sec/*` 경로를 `handleSecEdgarProxy(req, env)`로 위임하는 변경을 별도 승인 후 반영합니다.

## 2. 배포 절차 (소유자 승인 후 수동 실행)
```bash
# 1) 현재 운영 함수 버전/시크릿 백업 확인
supabase secrets list --project-ref <PROJECT_REF>

# 2) SEC User-Agent 시크릿 등록 (기존 DART 시크릿 무변경)
supabase secrets set SEC_EDGAR_USER_AGENT="FinancialIntelligence/70.1 (your-email@domain.com)" --project-ref <PROJECT_REF>

# 3) 읽기 전용 SEC 프록시 포함 fi-api 배포 (JWT 검증 유지)
supabase functions deploy fi-api --project-ref <PROJECT_REF>
```

## 3. 배포 직후 읽기 전용 스모크 검증
1. **비인증 차단 확인 (`401`)**:
   ```bash
   curl -i "https://<PROJECT_REF>.supabase.co/functions/v1/fi-api/api/sec/tickers"
   # 기대: HTTP 401 UNAUTHORIZED
   ```
2. **잘못된 CIK 차단 확인 (`400`)**:
   ```bash
   curl -i -H "Authorization: Bearer <VALID_USER_JWT>" \
     "https://<PROJECT_REF>.supabase.co/functions/v1/fi-api/api/sec/submissions?cik=INVALID"
   # 기대: HTTP 400 INVALID_CIK
   ```
3. **인증 정상 조회 & 캐시 헤더 확인 (`200`, `x-fi-sec-cache: MISS` → `HIT`)**:
   ```bash
   curl -i -H "Authorization: Bearer <VALID_USER_JWT>" \
     "https://<PROJECT_REF>.supabase.co/functions/v1/fi-api/api/sec/submissions?cik=0000320193"
   ```
4. **기존 Open DART 프록시 정상 동작 확인**: 기존 DART 기업 조회가 영향받지 않았는지 즉시 확인합니다.

## 4. 롤백 절차 (Rollback)
문제 발생 시 즉시 직전 안정 커밋의 `fi-api` 소스로 재배포하고 `SEC_EDGAR_USER_AGENT`를 제거하여 SEC 라우트를 fail-closed(`503`) 상태로 차단합니다.
```bash
# 1) 즉시 SEC 라우트 차단 (fail-closed 503)
supabase secrets unset SEC_EDGAR_USER_AGENT --project-ref <PROJECT_REF>

# 2) 직전 안정 커밋으로 fi-api 재배포
git checkout <LAST_GOOD_COMMIT> -- supabase/functions/fi-api/
supabase functions deploy fi-api --project-ref <PROJECT_REF>
```
