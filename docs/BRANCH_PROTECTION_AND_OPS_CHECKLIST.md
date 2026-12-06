# BRANCH_PROTECTION_AND_OPS_CHECKLIST.md — `main` 브랜치 보호 및 Supabase 운영 점검 절차

본 문서는 **V62.3 Operational Assurance**에서 정리한 운영 보안·거버넌스 권장 절차입니다. 저장소 외부 설정(GitHub Settings, Supabase 대시보드)은 자동 변경하지 않으며, 저장소 소유자/운영자가 직접 검토·적용합니다.

---

## 1. GitHub `main` 브랜치 보호 규칙 적용 권장안

`main` 브랜치는 GitHub Pages(`https://gmlwo3349-bit.github.io/financial-intelligence/`)에 즉시 자동 배포되므로 아래 보호 규칙 설정을 권장합니다.

### 권장 설정 항목
1. **Require a pull request before merging**: `true` (최소 승인 수 `1` 권장, 단일 운영자 계정인 경우 `required_approving_review_count: 0` + PR 필수 조합 가능)
2. **Require status checks to pass before merging**: `true` (`strict: true` — 최신 `main` 기준 재검증 필수)
3. **Required status check**:
   - `Playwright Financial & UI/UX Validation (Chromium + WebKit, PC + Mobile)`
4. **Block force pushes / deletions**: `allow_force_pushes: false`, `allow_deletions: false`
5. **Do not allow bypassing the above settings (`enforce_admins`)**: `true` 권장

### GitHub CLI (`gh api`) 적용 템플릿 (승인 후 운영자 실행)

```bash
gh api \
  --method PUT \
  -H "Accept: application/vnd.github+json" \
  /repos/gmlwo3349-bit/financial-intelligence/branches/main/protection \
  --input - << 'EOF'
{
  "required_status_checks": {
    "strict": true,
    "contexts": [
      "Playwright Financial & UI/UX Validation (Chromium + WebKit, PC + Mobile)"
    ]
  },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": false,
    "required_approving_review_count": 0
  },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
EOF
```

적용 확인:
```bash
gh api /repos/gmlwo3349-bit/financial-intelligence/branches/main/protection
```

---

## 2. Supabase DB RLS · Edge Function (`fi-api`) 운영 점검 SQL 및 체크리스트

저장소에는 운영 DB 스키마 및 Edge Function 서버 소스(`supabase/functions/fi-api`)가 포함되어 있지 않으므로, 운영자가 Supabase SQL Editor 및 Edge Function 대시보드에서 아래 항목을 직접 확인해야 합니다.

### 2.1 Row Level Security (RLS) 활성화 및 정책 확인 SQL

```sql
-- 1) RLS 활성화 여부 확인 (두 테이블 모두 rowsecurity = true 여야 함)
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('fi_workspace', 'fi_research_workspace_v41');

-- 2) SELECT / INSERT / UPDATE / DELETE 정책 확인 (auth.uid() = user_id 강제)
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('fi_workspace', 'fi_research_workspace_v41')
ORDER BY tablename, cmd;

-- 3) anon 역할에 대한 비인증 직접 쓰기/읽기 권한이 차단되어 있는지 확인
SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('fi_workspace', 'fi_research_workspace_v41')
  AND grantee IN ('anon', 'authenticated')
ORDER BY table_name, grantee, privilege_type;
```

### 2.2 Edge Function (`functions/v1/fi-api`) 보안 체크리스트

| 점검 항목 | 확인 기준 | 점검 상태 |
| --- | --- | :---: |
| JWT 인증 검증 | `verify_jwt = true` 또는 함수 내부 `supabase.auth.getUser(token)` 검증 후 `401` 반환 | V63.1 외부 읽기 전용 확인(`POST` 무JWT·변조 JWT → `401`) · 인증 후 DART 왕복 **미검증** |
| CORS 허용 출처 | `Access-Control-Allow-Origin`이 `https://gmlwo3349-bit.github.io` 등 인가된 오리진으로 제한됨 (`*` 지양) | V63.1 외부 읽기 전용 확인(`OPTIONS` `204`, 비와일드카드 `ACAO`, 타 오리진 `403`, `GET` `405`) |
| Rate Limit | IP/사용자 기준 분당 요청 상한 초과 시 `429` 반환 | **미검증** (운영자 확인 필요 — 헤더 미노출·부하 미실시) |
| DART API Key 보관 | Edge Function Secret으로만 저장, 응답 본문·에러 로그에 미노출 | **미검증** (운영자 확인 필요; `opendart.fss.or.kr` 직접 호스트 도달성은 HTTP 200 확인) |
| CAS/낙관적 잠금 | `fi_workspace` `revision` 일치 시에만 업데이트 허용 | 클라이언트 검증 완료 (`V62.3`) · Section 2.1 인증 RLS SQL **미검증** |
