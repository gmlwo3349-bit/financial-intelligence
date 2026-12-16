# V73.0 AI Disclosure Intelligence — Phase 1 Architecture & Verification Record

본 문서는 `FINANCIAL INTELLIGENCE · V73.0 Phase 1` (승인 범위 내 제한적 Final Freeze 예외)의 **서버 구조 검토 결과, 모델·SDK 버전 고정, Fail-Closed 검증 규칙, 예산·동시성·캐시 통제 및 Mock API 검증 범위**를 기록합니다.

- 공통 개발 규칙·금융 검증 기준: [AGENTS.md](../AGENTS.md)
- 현재 상태·Freeze 기준: [PROJECT_STATE.md](../PROJECT_STATE.md), [FINAL_FREEZE_AND_OWNER_CHECKLIST_V721.md](FINAL_FREEZE_AND_OWNER_CHECKLIST_V721.md)
- 서버 참조 프록시 (미배포): [ai-disclosure-proxy.ts](../supabase/functions/fi-api/ai-disclosure-proxy.ts), [index.ts](../supabase/functions/fi-api/index.ts)
- 클라이언트 모듈: [fi-ai-disclosure-v73.js](../scripts/fi-ai-disclosure-v73.js)
- Mock API 검증 스위트: [ai-disclosure-v73.spec.js](../tests/ai-disclosure-v73.spec.js), [v73-ai-disclosure-mock.json](../tests/fixtures/v73-ai-disclosure-mock.json)

---

## 1. `gmlwo3349-bit/fi-dart-bridge` 읽기 전용 검토 결과 및 서버 선택

`gmlwo3349-bit/fi-dart-bridge` (`private`, `README.md`, `app.py`, `requirements.txt`)를 수정 없이 읽기 전용 검토한 결과:

1. **실제 구조**: Python 표준 라이브러리(`ThreadingHTTPServer`, `PORT=8000`, 외부 pip 의존성 없음) 기반의 **고정 목적 비공개 DART 백엔드 브리지**. Open DART TLS 1.2 협상, `corpCode.xml` ZIP/XML 스트리밍 파싱, `FLIGHTS` single-flight 중복 제거, 32 MB LRU 캐시를 수행.
2. **인증 경계**: 정적 공유 토큰(`Authorization: Bearer $FI_BRIDGE_TOKEN`, 32자 이상, `hmac.compare_digest`)만 사용하며 **CORS 및 Supabase 사용자 JWT 검증이 없음** → 브라우저가 `fi-dart-bridge`를 직접 호출하면 공유 토큰이 노출되므로 **직접 호출 금지**.
3. **확정된 Phase 2 권고 토폴로지 (Phase 1은 어댑터 기반 Mock 구현)**:
   - **사용자 게이트웨이**: Supabase Edge Function `fi-api` (`POST /functions/v1/fi-api`, `path: '/api/ai/disclosure-analyze'`) — Supabase 사용자 JWT 검증, 비와일드카드 CORS, 월 3,000원 원자적 예산 예약/정산, 계정 격리 캐시, Fail-Closed 검증 담당.
   - **공식 DART 원문 어댑터**: `fi-api` → 서버 간 `Authorization: Bearer $FI_BRIDGE_TOKEN` → `fi-dart-bridge`(Phase 2 별도 승인 시 `list.json` 신원 검증 및 `document.xml` ZIP/XML 청킹 라우트 추가).
   - **실운영 배포·Secret 상태**: **미배포 · 미검증** (Phase 2 별도 승인 전 `fi-dart-bridge`, Supabase Edge Function, Secrets, 운영 DB 모두 무변경).

---

## 2. Gemini API 모델·SDK·스키마·종료 일정 고정 (2026-12-16 공식 문서 검증)

| 항목 | 고정 사양 | 비고 |
| --- | --- | --- |
| 기본 모델 | **`gemini-3.5-flash-lite`** | 2026-07-21 출시, **종료 일정 미발표(Active)**, $0.30/1M 입력 · $2.50/1M 출력(thinking 포함), 기본 `thinking_level: "minimal"`, 1M/64K |
| 비교 평가 전용 모델 | `gemini-3.1-flash-lite` | 2026-05-07 출시, **공식 종료 예정: 2027-05-07** (`gemini-3.5-flash-lite` 대체 권고), $0.25/$1.50 — `allowBenchmarkModel: true` 명시 시에만 허용 |
| 차단 모델 | `gemini-2.5-*`, `gemini-2.0-*`, `gemini-1.5-*`, `gemini-3.1-flash-lite-preview` | `400 MODEL_DEPRECATED_OR_UNSUPPORTED` 즉시 차단 |
| API 표면 및 SDK | Interactions API `v1` (`POST /v1/interactions`), `@google/genai>=3.8.0` / `google-genai>=3.8.0` | `store: false`, `tools` 비활성화, `response_format: { type: "text", mime_type: "application/json", schema }`, 구형 `temperature`/`top_p`/`top_k`/`response_mime_type` 사용 금지 |

---

## 3. 핵심 안전·검증·예산 통제

1. **공식 공시 원문 서버 취득 전용**: `rawText`/`disclosureText`/`memo`/`ledgerCsv`/`prompt`/`apiKey` 등 클라이언트 임의 텍스트 필드는 클라이언트·서버 양쪽에서 `400 CLIENT_TEXT_FORBIDDEN`으로 차단.
2. **인용 일치 vs 의미적 근거 분리 & 5차원 회계 검증**:
   - `quoteMatch`(`EXACT_MATCH`/`NORMALIZED_MATCH`)와 `semanticSupport`(`UNVERIFIED_REQUIRES_HUMAN_REVIEW`)를 엄격히 분리(원문 부분문자열 일치가 의미적 근거 충족을 자동 보장하지 않음).
   - 금액(`rawText`·`numericString`), 단위(`원`/`천원`/`백만원`/`억원`/`USD` 등), 부호(`+`/`-`, 회계 음수 표기 `()`·`△`·`▲` 포함), 기간(`period`/`fiscalYear`), 연결/별도(`CFS`/`OFS`) 5차원을 결정론적 검증하고 불일치 시 Fail-Closed 격리.
3. **공시 분석 범위 및 누락 고지**: 모든 응답에 `coverageManifest`(전체 청크 수, 분석 청크 ID, 미분석 청크 목록·사유, 커버리지 %, 누락 경고) 필수 요구. 누락 시 Fail-Closed 차단.
4. **원자적 비용 예약·동시성·재시도·추론 토큰 통제 (월 3,000원 상한)**:
   - 호출 전 최악 비용(`입력 + max_output_tokens + max_thinking_tokens`)을 원자적으로 예약(`reserve`), 호출 후 실제 `input_tokens + output_tokens + thought_tokens`로 정산(`settle`) 및 잔여 예약 해제.
   - 동일 `(userId, cacheKey)` 동시 요청은 in-flight 병합(`COALESCED_HIT`), 동일 사용자 타 요청 동시 실행은 `429 CONCURRENT_REQUEST_LIMIT`, 월 ₩3,000 초과 시 `429 MONTHLY_BUDGET_EXCEEDED`.
   - 일시 장애(`429`/`503`)만 최대 1회 재시도하고 실패/잘림(`incomplete`) 호출의 소비 토큰까지 정산하여 예산 누수 차단.
5. **캐시 무효화 및 계정 격리**: `SHA-256(userId | adapterVersion | modelId | promptVersion | schemaVersion | source | corpId | rceptNo | priorRceptNo | fsDiv | targetSections | sourceDocumentSha256 | priorDocumentSha256)`. L1 저장소는 `fi.ai.disclosure.v73.<scope>`에 격리(기존 V57–V72 키 무변경).
6. **읽기 전용 후보 연계**: `toAuditCandidates` (`candidateOnly: true`, `confirmedMisstatement: false` — `v54Model` 확정 왜곡표시 불변), `toFddEvidencePack`, `toResearchEvidence` 모두 읽기 전용 후보 JSON으로만 제공.

---

## 4. 합성 Mock 검증 vs 실제 AI 정확도 평가 구분

| 검증 단계 | 상태 | 검증 내용 및 한계 |
| --- | :---: | --- |
| **Phase 1: 합성 Mock 계약 검증 (`SYNTHETIC_MOCK_CONTRACT`)** | **완료 (CI 자동화)** | 스키마·모델 고정·인증/CORS·클라이언트 텍스트 차단·Fail-Closed 5차원 회계 검증·Prompt Injection/XSS/변조 방어·월 ₩3,000 동시 예약·캐시 무효화·장애 시 기존 FI 정상 작동·V72.2 PC/iPhone 회귀 검증. **실제 Gemini 추출 정확도/재현율은 측정하지 않음.** |
| **Phase 2: 서버 브리지 연동 및 Secret 구성** | **미구현 (별도 승인 대기)** | `fi-dart-bridge` `list.json`/`document.xml` 확장, `fi-api` 배포, `GEMINI_API_KEY` Secret 설정. |
| **Phase 3: JYP 공개 공시 실측 정확도 평가 (`UNVERIFIED_PENDING_PHASE_3_APPROVAL`)** | **미수행 (별도 승인 대기)** | JYP 등 공개 공시 원문 기준 수기 정답 세트 대조, `gemini-3.5-flash-lite` vs `3.1-flash-lite` 정확도·누락·환각·비용·지연 실측. |
