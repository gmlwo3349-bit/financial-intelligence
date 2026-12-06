# SECURITY.md — 계정·Supabase·저장 데이터 보호 기준

본 저장소(`gmlwo3349-bit/financial-intelligence`)는 **공개(`public`) 저장소**이며 GitHub Pages를 통해 정적 파일이 외부에 공개됩니다. 모든 기여자와 AI 에이전트는 아래 보안 기준을 반드시 준수해야 합니다.

- 공통 개발 규칙: [AGENTS.md](AGENTS.md)
- 데이터 저장·동기화 구조: [ARCHITECTURE.md](ARCHITECTURE.md)

---

## 1. 비밀키 및 설정 파일 보호

### 1.1 `cloud-config.js` 허용 범위
- `cloud-config.js`는 브라우저에 직접 로드되므로 **공개 가능한 Supabase 프로젝트 URL과 `sb_publishable_` 또는 `anon` 역할 키만** 포함할 수 있다.
- `index.html`(L709–710)의 `publicKey()` 검증 로직은 `sb_publishable_` 접두사 또는 JWT payload의 `role === 'anon'`만 허용하도록 강제한다. 이 검증 로직을 약화하거나 우회하지 않는다.

### 1.2 절대 커밋·노출 금지 항목
- Supabase **`service_role`** 키 또는 관리자 JWT
- Open DART API 키, 공공데이터포털 API 키, 기타 외부 유료/개인 API 키 (반드시 Supabase Edge Function 등 서버 측 Secret으로만 보관)
- GitHub PAT / OAuth 토큰, `.env` 파일, 인증서·개인키(`*.pem`, `*.key`)
- 실제 사용자의 이메일·비밀번호·세션 토큰·쿠키

---

## 2. Supabase 계정·권한·동기화 보안

1. **인증 및 세션 격리**:
   - 클라우드 데이터 접근과 Edge Function(`functions/v1/fi-api`) 호출은 유효한 Supabase 로그인 세션(`client.auth.getSession()`)과 `s.user.id === user.id` 일치 검증을 전제로 한다.
   - 로그아웃 시 미동기화 데이터 백업을 안내하고 `client.auth.signOut({ scope: 'local' })`으로 세션을 종료한다.
2. **계정별 데이터 격리**:
   - 클라이언트 조회는 `user_id = user.id` 조건을 사용하며(`fi_workspace`, `fi_research_workspace_v41`), 브라우저 `localStorage` 키도 `<supabase_url>.<user.id>`로 네임스페이스를 분리한다.
3. **Supabase RLS 및 Edge Function 경계 감사 결과 (V60.0 감사 · V62.3 격리 통합 검증 확장)**:
   - 본 저장소에는 Supabase DB 스키마, RLS(Row Level Security) 정책 SQL, Edge Function(`functions/v1/fi-api`) 서버 소스가 **미포함**되어 있으며, CI·에이전트 환경은 운영 Supabase에 접근하지 않도록 격리되어 있다.
   - 운영자 점검 절차 및 `main` 브랜치 보호 체크리스트는 [BRANCH_PROTECTION_AND_OPS_CHECKLIST.md](docs/BRANCH_PROTECTION_AND_OPS_CHECKLIST.md)를 참조한다.

| 보안 통제 경계 | 상태 | 확인된 근거 / 미확인·접근 불가 사유 |
| --- | :---: | --- |
| `cloud-config.js` 공개키 전용 검증 (`publicKey`) | **검증됨 (클라이언트)** | `sb_publishable_` 또는 `anon` JWT만 허용, `service_role` 금지 (`browser-smoke.spec.js` 자동 검증) |
| 세션 사용자 일치 검증 (`s.user.id === user.id`) | **검증됨 (클라이언트)** | `fiCloudApi`(L695), `fi41ResearchRequest`(L666)에서 호출 전후 세션/계정 일치 확인 |
| 계정 간 격리 · 세션 전환 (`uid-a` ↔ `uid-b`) | **검증됨 (격리 모의 HTTPS, V62.3)** | `fi.cloud.recovery.v1.<uid>`·`fi13Account()` 계정별 네임스페이스 분리 및 타 계정 데이터 미노출 확인 (`operational-assurance-v623.spec.js`) |
| `fi-api` JWT 첨부 · `401`/`403`/`429`·CORS·네트워크 오류 처리 | **검증됨 (격리 모의 HTTPS, V62.3)** | `Authorization: Bearer`·`apikey` 헤더 첨부, 오류 응답 시 기존 적재 재무데이터 보존 확인 (`operational-assurance-v623.spec.js`) |
| 낙관적 잠금 / 리비전 충돌 보호 | **검증됨 (클라이언트 + 격리 모의 HTTPS)** | `fi_workspace` `eq('revision', rev)` CAS 충돌 시 쓰기 잠금(`fiCloudCanWrite=false`)·`#fiUseRemote` 복구 확인, `fi_research_workspace_v41` CAS + SHA-256 검증(`fi41Test` 13/13) |
| 오프라인 실패 격리 및 원자적 복원 롤백 | **검증됨 (V60.0)** | `fiCloudApi`·`fi41ResearchRequest` 오프라인 차단, `apply()` 부분 쓰기 실패 시 롤백(`data-integrity-recovery-v60.spec.js`) |
| `fi_workspace` / `fi_research_workspace_v41` 실서버 DB RLS 정책 | **부분 확인 (비인증 `401`) · 인증 정책 미검증** | V63.1 읽기 전용 외부 점검에서 `sb_publishable_` 키 단독 `GET` → `401` (`42501: permission denied`) 및 변조 JWT `GET` → `401` (`PGRST301`) 확인. 다만 `pg_tables.rowsecurity`, `pg_policies` (`auth.uid() = user_id` SELECT/INSERT/UPDATE/DELETE), 실제 타 계정 간 DB 격리 및 `anon` 쓰기 권한은 저장소·비인증 외부 점검 범위 외(**미검증**) — [점검 SQL](docs/BRANCH_PROTECTION_AND_OPS_CHECKLIST.md)로 운영자 직접 확인 필수 |
| `functions/v1/fi-api` 실서버 JWT 검증·CORS·Rate Limit·DART 키 보관 | **부분 확인 (`401`/`403`/`204`/`405`) · Rate Limit/Secret 미검증** | V63.1 읽기 전용 외부 점검(`ap-northeast-2`)에서 인가 오리진(`https://gmlwo3349-bit.github.io`) `OPTIONS` `204` + 비와일드카드 `ACAO`, 미인가 오리진 `OPTIONS`/`POST` `403`, `GET` `405`, 무JWT/변조 JWT `POST` `401` 확인. 단, `429` Rate Limit 임계치(헤더 미노출·부하 미실시), DART API Key Secret 격리/로테이션, 인증 후 DART 프록시 왕복은 외부 접근 불가(**미검증**) — 운영자 직접 점검 필수 |
| 익명/공개 쓰기 차단 및 API 키 로테이션 이력 | **미검증 (저장소·비인증 외부 점검 범위 외)** | 비파괴 원칙상 쓰기 프로브 미실시 및 Supabase 대시보드 권한·로그 접근 불가 — 운영자 직접 점검 필수 |

---

## 3. 실제 기업 분석 자료 및 개인 데이터 보호

1. **저장소 무단 커밋 금지**:
   - 사용자가 분석한 실제 기업 재무 데이터, 수기 감사조서, 거래원장 CSV, 관심기업/시나리오 백업(`FI_WORKSPACE_V1`, `FI_RESEARCH_V13`), 복구 스냅샷(`*_RECOVERY*`), AI 리뷰 패킷(`FI-review-request.json`), HTML 보고서(`FI-*-report.html`)를 Git 저장소에 커밋하지 않는다.
   - `.gitignore`에 해당 패턴이 등록되어 있으며, 커밋 전 `git status`와 `git diff --cached`로 개인/기업 파일 포함 여부를 반드시 재확인한다.
2. **브라우저 로컬 저장소 주의사항**:
   - `localStorage`에는 연구 프로젝트 및 복구 스냅샷이 평문 JSON으로 저장된다. 공용 PC에서는 작업 종료 시 JSON 백업 후 로그아웃 및 브라우저 저장소 정리를 권장한다.
3. **백업 가져오기 검증**:
   - `FI_WORKSPACE_V1` 가져오기는 파일 형식과 크기 상한(1 MB)을 검사한다. 외부 출처 JSON/CSV를 신뢰하지 않고 검증 함수를 거쳐 로드한다.

---

## 4. 외부 의존성 및 클라이언트 보안

- 현재 유일한 외부 런타임 CDN 의존성은 `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm`이다(버전 고정됨).
- CDN 버전을 임의로 `@latest` 등 비고정 태그로 변경하지 않으며, 외부 스크립트 추가 시 사용자 승인과 공급망 리스크 검토가 필요하다.
- 사용자 입력(기업명, 메모, CSV 값, AI 리뷰 응답)을 HTML에 삽입할 때는 기존 이스케이프 함수(`esc`, `E`) 및 `textContent`를 유지해 XSS를 방지한다.

---

## 5. 보안 사고 대응 절차

비밀키(`service_role`, DART 키 등) 또는 민감한 개인/기업 데이터가 커밋되거나 노출된 경우:
1. **즉시 키 폐기 및 재발급**: Supabase 대시보드 또는 해당 API 공급자에서 노출된 키를 즉시 회전(Rotate)·폐기한다.
2. **작업 중단 및 사용자 보고**: 노출 범위(커밋 해시, 파일 경로, 노출 시각)를 즉시 사용자에게 보고한다.
3. **이력 정리 승인 후 조치**: 공개 저장소 이력 재작성(`git filter-repo` 등)이 필요한 경우 반드시 사용자 승인을 받아 수행한다.
