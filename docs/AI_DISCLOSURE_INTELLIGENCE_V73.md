# V73.0 AI Disclosure Intelligence — Phase 1 Architecture, Hardening & Operational Isolation Record

본 문서는 `FINANCIAL INTELLIGENCE · V73.0 Phase 1` (승인 범위 내 제한적 Final Freeze 예외)의 **서버 구조 검토 결과, 모델·SDK 버전 고정, 영속·다중 인스턴스 원자적 비용 원장 설계, `BUILD_LOCK` 기본 비활성화, 신뢰 경계 구분, `main` 병합 시 GitHub Pages 운영 영향 및 Mock API 검증 범위**를 기록합니다.

- 공통 개발 규칙·금융 검증 기준: [AGENTS.md](../AGENTS.md)
- 공급자·결제·크레딧 타당성 검토 (V73.1): [V73_1_API_PROVIDER_BILLING_FEASIBILITY.md](V73_1_API_PROVIDER_BILLING_FEASIBILITY.md)
- 현재 상태·Freeze 기준: [PROJECT_STATE.md](../PROJECT_STATE.md), [FINAL_FREEZE_AND_OWNER_CHECKLIST_V721.md](FINAL_FREEZE_AND_OWNER_CHECKLIST_V721.md)
- 서버 참조 프록시 (미배포): [ai-disclosure-proxy.ts](../supabase/functions/fi-api/ai-disclosure-proxy.ts), [index.ts](../supabase/functions/fi-api/index.ts)
- 클라이언트 모듈: [fi-ai-disclosure-v73.js](../scripts/fi-ai-disclosure-v73.js)
- 검증 스위트: [ai-disclosure-v73.spec.js](../tests/ai-disclosure-v73.spec.js), [ai-disclosure-server-unit-v73.spec.js](../tests/ai-disclosure-server-unit-v73.spec.js)

---

## 1. `gmlwo3349-bit/fi-dart-bridge` 읽기 전용 검토 결과 및 서버 선택

1. **실제 구조**: Python stdlib(`ThreadingHTTPServer`, `PORT=8000`, 외부 pip 의존성 없음) 기반의 비공개 DART 백엔드 브리지(`Bearer $FI_BRIDGE_TOKEN`, CORS 및 Supabase 사용자 JWT 없음).
2. **브라우저 직접 호출 금지**: 공유 `FI_BRIDGE_TOKEN` 노출 위험으로 브라우저에서 `fi-dart-bridge` 직접 호출 금지.
3. **Phase 2 권고 구조 (Phase 1은 어댑터 기반 Mock 구현)**:
   - `Browser (Supabase JWT)` → `fi-api` 게이트웨이(JWT/CORS/BUILD_LOCK/영속 예산 원장/캐시/검증) → 서버 간 `fi-dart-bridge`(공식 DART 원문 취득) → Gemini Interactions API `v1`.
   - **실운영 배포·Secret·DB 상태**: 모두 **미배포·미변경·미검증** (Phase 2 별도 승인 대기).

---

## 2. Gemini API 모델·SDK·스키마·종료 일정 고정 (2026-12-16 공식 문서 검증)

| 항목 | 고정 사양 | 비고 |
| --- | --- | --- |
| 기본 모델 | **`gemini-3.5-flash-lite`** | 2026-07-21 출시, **종료 일정 미발표**, $0.30/1M 입력 · $2.50/1M 출력(thinking 포함), `thinking_level: "minimal"`, 1M/64K |
| 비교 전용 모델 | `gemini-3.1-flash-lite` | 2026-05-07 출시, **2027-05-07 공식 종료 예정**(`3.5-flash-lite` 대체 권고), $0.25/$1.50 — `allowBenchmarkModel: true` 필수 |
| 차단 모델 | `gemini-2.5-*`, `gemini-2.0-*`, `gemini-1.5-*`, `gemini-3.1-flash-lite-preview` | `400 MODEL_DEPRECATED_OR_UNSUPPORTED` 차단 |
| API & SDK | Interactions API `v1` (`POST /v1/interactions`), `@google/genai>=3.8.0` / `google-genai>=3.8.0` | `store: false`, `tools` 비활성화, `response_format: { type: "text", mime_type: "application/json", schema }`, 구형 `temperature`/`top_p`/`top_k`/`response_mime_type` 금지 |

---

## 3. 영속·다중 인스턴스 원자적 예산 원장 및 실행 동결 설계

단일 인스턴스 메모리 원장은 서버리스(Supabase Edge Function / Cloud Run) 다중 복제본 환경에서 동시 과금 경합을 막을 수 없습니다. 따라서 `ai-disclosure-proxy.ts`는 **`PersistentBudgetStore` 인터페이스**를 강제하며, `liveMode: true`에서 비영속 메모리 원장이 주입되면 즉시 **`503 PERSISTENT_BUDGET_STORE_REQUIRED`**로 차단합니다.

> **구현 범위 명시**: 실제 영속 비용 원장(PostgreSQL 테이블·`SELECT ... FOR UPDATE` RPC)은 현재 **미구현**이며, Phase 1에서는 인프로세스 다중 인스턴스 시뮬레이터(`TransactionalCasBudgetStore`) 기반의 로컬 CAS 동시성·동결 검증만 완료했습니다.

### 3.1 Phase 2 영속 PostgreSQL 원자적 예약·정산·동결 참조 계약 (미구현 · 미적용 참조 SQL)
```sql
-- REFERENCE DESIGN ONLY (Phase 2 별도 승인 전 운영 DB 미적용)
-- 1) 월별 원장 행 잠금 (SELECT ... FOR UPDATE)으로 다중 인스턴스 직렬화:
--    ai_budget_monthly(month_key PK, monthly_cap_usd, spent_usd, reserved_usd, unsettled_locked_usd, frozen, freeze_reason, cas_version)
-- 2) 예약 테이블:
--    ai_budget_reservations(reservation_id PK, month_key, user_id, reserved_usd, pre_reserved_attempts, status ['RESERVED'|'SETTLED'|'UNSETTLED_LOCKED'], freeze_reason)
-- 3) try_reserve_atomic(): frozen=false AND spent+reserved+unsettled+reserve_usd <= monthly_cap_usd 검증 후 원자적 증가
-- 4) settle_atomic(): 실제 input+output+thought 비용이 reserved_usd 또는 monthly_cap_usd 초과 시 UNSETTLED_LOCKED 전환 + frozen=true
-- 5) freeze_and_lock_unsettled_atomic(): 사용량 누락/타임아웃/미확인 과금 오류 시 예약을 해제하지 않고 UNSETTLED_LOCKED 보존 + frozen=true
-- 6) reconcile_and_unfreeze_atomic(): 승인 증빙(ApprovalProof) + 검증된 실비용으로 정산 후 미확정 예약 0건일 때만 frozen=false
```

### 3.2 재시도·과금 누락·타임아웃·사고 토큰 통제 규칙
1. **모든 재시도 비용 사전 예약**: 기본 `maxTransientRetries = 0`. 재시도 허용 시 `(1 + maxTransientRetries) × singleAttemptWorstCaseUsd` 전체를 호출 전 원자적으로 사전 예약.
2. **비청구 확인 없는 자동 재시도 금지**: 일시 오류(`429`/`503`)라도 업스트림이 **`nonBilledConfirmed === true` 및 0 토큰**을 명시하지 않으면 **자동 재시도 금지** → 즉시 미확정 예약 보존(`UNSETTLED_LOCKED`) 및 원장 동결(`503 UNCONFIRMED_BILLING_FROZEN`).
3. **사용량 누락·모호한 사고 토큰·타임아웃·상한 초과 시 동결**:
   - `usage` 누락, `thought_tokens` 미제공(및 `total_tokens`로 역산 불가), `total_tokens` 불일치, 전송 후 타임아웃/예외, 실제 비용(`input + output + thought_tokens`)의 예약/월 상한 초과 발생 시 **예약을 절대 해제하지 않고 `UNSETTLED_LOCKED`로 보존**하며 원장을 즉시 동결(`frozen = true`).
   - 동결 상태에서는 후속 모든 요청이 `503 BUDGET_LEDGER_FROZEN`으로 차단되며, 운영자 `ApprovalProof`가 포함된 `reconcileAndUnfreeze()`로만 해제 가능.

---

## 4. `BUILD_LOCK` 기본 비활성화 · 신뢰 경계 · `main` 병합 운영 영향

### 4.1 운영 환경 기본 비활성화 (`BUILD_LOCK` + `ApprovalProof`)
- **서버 참조 프록시**: 기본 `AI_DISCLOSURE_BUILD_LOCK = 'LOCKED_PHASE_1_MOCK_ONLY'`. 환경변수 해제값(`UNLOCKED_WITH_OWNER_APPROVAL`)과 유효한 `ApprovalProof`(승인 ID, 승인자, ISO 시각, 허용 범위, `budgetCapKrw <= 3000`, 64자리 SHA-256) 둘 다 충족하지 않으면 공식 공시 조회·Gemini 호출 전에 **`503 AI_DISCLOSURE_BUILD_LOCKED`** 반환.
- **클라이언트 모듈**: `window.fi73Disclosure.BUILD_LOCK.liveCallsEnabled === false`.
  - 운영 브라우저의 `research` 탭 일반 탐색 시 AI 패널(`#fi73DisclosurePanel`)을 **자동 마운트하지 않아** V72.2 운영 UI와 100% 동일하게 유지.
  - Mock CI에서 `mountPanel()`을 명시 호출하더라도 `#fi73RunBtn`은 기본 `disabled` 유지, 테스트 Mock `fetcher` 미주입 시 외부 네트워크 요청 **0건**(`503 AI_DISCLOSURE_LOCKED_DEFAULT_DISABLED`).

### 4.2 SHA-256 무결성 검사 vs 인증된 서버 응답 신뢰 경계
- `responseSha256`은 **비키(unkeyed) SHA-256**이며 **로컬 저장소(`localStorage`) 변조 및 전송 손상 탐지 전용**입니다(`provesServerAuthenticity: false`, `serverAuthenticityVerifiedByHash: false`).
- 비키 해시 단독으로는 위조 서버/MITM 응답을 차단할 수 없으므로, **서버 응답의 진정성(Authenticity)은 반드시 HTTPS/TLS 오리진 검증과 인증된 Supabase Edge Function 게이트웨이(`Authorization: Bearer <JWT>`) 경계에 의존**합니다.

### 4.3 `main` 병합 시 GitHub Pages 자동 배포 여부 및 운영 영향 확인
- **GitHub Pages 설정 확인 (`gh api repos/gmlwo3349-bit/financial-intelligence/pages`)**:
  - `build_type: "legacy"`, `source: { branch: "main", path: "/" }`, `html_url: "https://gmlwo3349-bit.github.io/financial-intelligence/"`.
  - 즉, **PR #45가 `main`에 병합되면 GitHub Pages 정적 사이트가 즉시 자동 재배포**됩니다.
- **병합 시 실제 운영 영향 분석**:
  1. `supabase/functions/fi-api/*.ts` 및 `tests/*`는 정적 파일일 뿐 **Supabase Edge Function에 자동 배포되지 않음**(실서버 `fi-api`·DB·Secrets 무영향).
  2. `index.html`에 `<script id="fi73AiDisclosure" src="./scripts/fi-ai-disclosure-v73.js?v=73.0" defer></script>` 1줄이 추가되나, UI는 `research` 탭 진입 시에만 지연 마운트되며 초기 부팅·V72.2 타이틀/레이아웃·기존 금융 엔진·`localStorage` 키·동기화 무영향.
  3. 운영 브라우저에서 사용자가 분석 버튼을 눌러도 **`BUILD_LOCK` 기본 비활성화로 외부 네트워크 호출 0건**이며 안내 배너만 표시됨.
  4. **PI·CPA 프로젝트 불변**.

---

## 5. 합성 Mock 검증 vs 실제 AI 정확도 평가 구분

- **Phase 1 (완료)**: `SYNTHETIC_MOCK_CONTRACT` — 서버 참조 코드 단위/다중 인스턴스 CAS 동시성/재시도/동결 반례 테스트 + 브라우저 Mock API/XSS/변조/기본 비활성화/V72.2 회귀 테스트.
- **Phase 2 / Phase 3 (미수행 · 별도 승인 또는 V73.1 결과에 따라 동결)**: 실제 서버 배포, Secret 설정, JYP 공개 공시 원문 기준 실측 정확도 평가(`UNVERIFIED_PENDING_PHASE_3_APPROVAL`).
