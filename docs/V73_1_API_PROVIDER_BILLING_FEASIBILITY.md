# V73.1 — API Provider & Billing Feasibility (Vertex AI 경로 정정·최종 타당성 보고서)

본 문서는 `FINANCIAL INTELLIGENCE · V73.0`의 실제 API 공급자(Gemini Developer API vs Vertex AI) 도입 가능성을 공식 문서 및 로컬 `gcloud` 읽기 전용 점검 기준으로 정정한 **최종 타당성 검토 보고서**입니다.

- 본 검토에서는 **실제 API 호출, 신규 충전, 결제 변경, Secrets/IAM 변경, 신규 인프라 생성, 서버 배포를 수행하지 않았습니다.**
- 공개 저장소 보안 기준([SECURITY.md](../SECURITY.md))에 따라 실제 GCP 결제 계정 ID, 프로젝트 ID, 계정 이메일은 본 문서에 기재하지 않습니다.

---

## 1. Gemini Developer API vs Vertex AI 비교 (2026-12-16 공식 기준 정정)

| 비교 항목 | Gemini Developer API (AI Studio) | Vertex AI (Google Cloud / Gemini Platform) |
| --- | --- | --- |
| **기본 모델·종료 일정** | `gemini-3.5-flash-lite` (종료 미발표, `$0.30 / $2.50` per 1M)<br>`gemini-3.1-flash-lite` (비교용, **2027-05-07 종료 예정**, `$0.25 / $1.50`) | 동일 계열 토큰 단가 체계(리전별 모델 가용성은 프로젝트 생성·API 활성화 승인 시 실확인 필요) |
| **Google Developer Program 구독 크레딧 적용 근거** | Google AI Pro($10/월)·Ultra($40–$100/월) 크레딧을 AI Studio 청구 계정에 연결 가능. 단, **Prepay 계정에서는 최소 $5(약 ₩7,250) 선결제 크레딧을 먼저 구매해 잔액 > $0을 유지해야** 적격 Cloud 크레딧이 우선 차감됨($0 도달 시 Cloud 크레딧 차감 중단). | **공식 근거 확인 (`developers.google.com/program/my-benefits`)**: Google Developer Program 유료 혜택(Google One AI Pro/Ultra 연계 월간 Google Cloud/GenAI 개발자 크레딧)은 **Vertex AI 및 Google Cloud 워크로드에 적용 가능**. Cloud Billing 계정으로 직접 차감되므로 Developer API Prepay의 $5 선결제 관문을 회피할 수 있음(단, **실제 소유자 계정의 적격 SKU 매칭은 콘솔 실확인 필요**). |
| **$300 Free Trial 제한 (정정 반영)** | 2026년 3월부터 Gemini Developer API 제외. | **2026-11-16 이후 신규 가입 또는 유료 전환 계정은 $300 Free Trial 크레딧을 Gemini 플랫폼(Vertex AI) 및 AI Studio 결제에 사용 불가**(공식 Google Cloud Free Program 정책). |
| **인증 구조 및 키 관리** | 서버 측 정적 API 키 Secret(`GEMINI_API_KEY`) 필요. | **Cloud Run Service Account + ADC 무키 인증 가능**: 전용 최소권한 Service Account(`roles/aiplatform.user`)를 Cloud Run 서비스에 부착하면 `@google/genai` / `google-genai`(`vertexai=True`)가 메타데이터 서버 ADC로 자동 인증 → **정적 API 키·JSON 키 파일·Gemini 키용 Secret Manager 불필요**. |
| **과금 상한 (Google Cloud Spend Cap) 및 지연 한계 (정정 반영)** | Prepay `$0 → HTTP 402` + AI Studio Project Spend Cap 지원(**약 10분 과금 지연**으로 단기 초과 과금 발생 가능). | **Google Cloud Spend Cap 공식 지원**: 프로젝트 내 단일 서비스(Vertex AI, Cloud Run 등)별 월 Spend Cap 설정 가능. 추정 사용량 100% 초과 시 신규 요청 자동 중지(리소스 미삭제). **한계**: 추정 사용량 기반 **수 분(minutes)의 과금·차단 지연** 존재하며 지연 중 발생한 초과분은 정상 과금됨 → 절대 예산보다 낮게 설정하고 **서버 영속 비용 원장과 이중 방어 필수**. |
| **약관 · `store: false` vs 안전·보안 목적 보관 정책 구분 (정정 반영)** | Paid Tier 제품 개선 학습 미사용(`No`), Free Tier 학습 사용(`Yes`). `store: false`는 Interactions 상태 보관(Paid 55일 / Free 1일) 옵트아웃. **단, `store: false`와 별개로 남용/안전 모니터링 목적의 단기 로깅은 약관상 별도 정책**으로 적용됨. | Google Cloud Service Terms / CDPA 기준 고객 데이터 학습 **미사용**. **안전·보안 목적 보관 구분**: 기본 전면 로깅은 하지 않으나, 자동 안전 분류기가 Prohibited/Acceptable Use Policy 위반 의심을 탐지할 경우 조사 목적으로 **최대 90일 안전/남용 모니터링 로그 보관 가능**하며, 서빙 데이터센터의 암묵적 컨텍스트 캐싱(최대 24시간)도 프로젝트별 별도 비활성화 대상임 → **`store: false` 여부와 무관하게 외부 전송은 100% 공개 공시 원문으로만 한정 필수**. |
| **추가 인프라 비용** | 기존 Supabase Edge Function + 기존 `fi-dart-bridge` 재사용 시 신규 GCP 비용 ₩0(단, Prepay $5 선결제 장벽 존재). | Cloud Run은 무료 할당량(요청/vCPU-초/GiB-초) 및 scale-to-zero 내 $0 가능하나, 신규 컨테이너 배포 시 **Artifact Registry**(0.5 GB 초과 시 $0.10/GB/월), **Cloud Logging/Monitoring** 초과분, **별도 영속 DB 원장** 유지 검토 필요. |

---

## 2. 실제 결제 계정 · 기존 Cloud Run 인프라 · API 활성화 상태 (읽기 전용 `gcloud` 확인)

로컬 `gcloud` CLI로 **읽기 전용(`--quiet`, 변경 0건)** 확인한 실제 환경 현황:

| 점검 항목 | 확인 결과 | 비고 / 제약 |
| --- | :---: | --- |
| 활성 GCP 결제 계정 | **확인됨 (`open: true`)** | 결제 계정 1개 활성, 연결 프로젝트 2건 모두 `billingEnabled: true` |
| 기존 GCP 프로젝트 구성 | **PI 전용 2개만 존재 (FI 프로젝트 없음)** | 확인된 2개 프로젝트는 모두 **Portfolio Intelligence(PI)** 운영·스테이징 프로젝트이며, FI 전용 프로젝트는 미생성 |
| 기존 Cloud Run 인프라 재사용 가능성 | **재사용 불가 (PI 불변 원칙)** | `run.googleapis.com`·`secretmanager.googleapis.com`·`artifactregistry.googleapis.com`은 **PI 스테이징 프로젝트에만 활성화**되어 있으며 PI 운영 프로젝트에는 `run.googleapis.com` 미활성. **`PI·CPA 불변` 원칙상 PI 프로젝트·Cloud Run을 FI에 공유/변경 불가.** 또한 `fi-dart-bridge`의 실제 호스팅 위치는 본 `gcloud` 계정에서 미확인(**미검증**) |
| Vertex AI API (`aiplatform.googleapis.com`) | **미활성화 (양쪽 프로젝트 모두 미활성)** | PI 운영 프로젝트에는 `generativelanguage.googleapis.com`만 활성 상태 |
| 크레딧 잔액 · 적용 가능 SKU · Billing Budgets | **미검증 (CLI 읽기 한계)** | `gcloud` CLI로 크레딧 잔액·적용 가능 SKU 조회 불가; `billingbudgets.googleapis.com`은 `SERVICE_DISABLED` / quota project 미설정으로 조회 불가 → **소유자 GCP Billing 콘솔(`Credits`, `Budgets`) 및 `developers.google.com/program/my-benefits` 직접 확인 필수** |

---

## 3. 실제 영속 비용 원장 구현 현황 vs 로컬 CAS 검증 범위

| 계층 | 현재 상태 | 검증 범위 및 한계 |
| --- | :---: | --- |
| **로컬 CAS 시뮬레이터 (`TransactionalCasBudgetStore`)** | **구현·검증 완료 (Phase 1)** | [ai-disclosure-server-unit-v73.spec.js](../tests/ai-disclosure-server-unit-v73.spec.js)에서 다중 `MonthlyBudgetLedger` 인스턴스 간 동시 예약 경합, 전 재시도 사전 예약, 비청구 확인 없는 재시도 차단, 사용량 누락/타임아웃/상한 초과 시 `UNSETTLED_LOCKED` 보존 및 원장 동결 검증. **단일 프로세스 메모리 시뮬레이터에 한정.** |
| **실제 영속 비용 원장 (PostgreSQL RPC / DB 테이블)** | **미구현 (Phase 2 별도 승인 대상)** | Supabase/PostgreSQL 실테이블(`ai_budget_monthly`, `ai_budget_reservations`) 및 `SELECT ... FOR UPDATE` RPC는 미생성·미배포. `liveMode: true`에서 비영속 메모리 원장은 `503 PERSISTENT_BUDGET_STORE_REQUIRED`로 Fail-Closed 차단됨. |

---

## 4. Vertex AI 경로 최종 타당성 판단 및 승인 대기 조건

### 종합 판정: **조건부 유망 — 단, 사전 확인 2건 및 신규 FI 인프라 승인 전까지 연구 동결(Freeze) 유지**

1. **Vertex AI + Cloud Run ADC 경로가 유리한 조건**:
   - 소유자가 **Google Developer Program 구독 크레딧**을 보유하고, 해당 크레딧이 **Vertex AI(Gemini Platform) SKU에 실제 적용 가능**함을 Billing 콘솔에서 확인한 경우:
     - Developer API Prepay의 **$5 현금 선결제 없이** 크레딧으로 월 ₩3,000 이내 검증 가능.
     - Cloud Run Service Account + ADC로 **무키 인증**(정적 API 키 0개) + Google Cloud **Vertex AI Spend Cap** + 서버 영속 비용 원장 이중 통제 가능.
2. **현재 즉시 착수를 막는 3대 미충족 선결 조건**:
   - **(1) 크레딧·SKU 실확인 미완료(미검증)**: 소유자 Billing 콘솔에서 실제 적용 가능 크레딧 잔액·만료일·Vertex AI SKU 적용 여부 및 계정 가입일(2026-11-16 이후 Free Trial 제한 해당 여부) 미확인.
   - **(2) FI 전용 GCP 인프라 부재**: 기존 Cloud Run은 PI 스테이징 프로젝트 전용이므로 **PI 불변 원칙**상 재사용 불가 → 별도 **신규 FI 전용 GCP 프로젝트**, `aiplatform.googleapis.com`/`run.googleapis.com` 활성화, 전용 Service Account(IAM), Spend Cap 설정이 필요(별도 승인 대상).
   - **(3) 실제 영속 비용 원장 미구현**: 다중 인스턴스 실운영을 위해서는 PostgreSQL 영속 원장 구현·검증이 선행되어야 함.

### 소유자 확인 및 승인 대기 선택지 (추가 Mock 연구·신규 기능 개발 중단)
- **선택 A (연구 동결 유지 — 권장 기본값)**: 소유자 콘솔 확인에서 Vertex AI 적용 가능 구독 크레딧이 없거나 신규 FI GCP 프로젝트·영속 DB 원장 구축을 원치 않는 경우 → **FI Final Freeze 유지**, PR #45의 `BUILD_LOCK` 비활성화 상태만 보존.
- **선택 B (Phase 2 별도 승인 요청)**: 소유자 Billing 콘솔에서 Vertex AI 적격 구독 크레딧 확인 완료 시, 별도 승인 하에 (1) FI 전용 GCP 프로젝트 + Vertex AI/Cloud Run + ADC + Spend Cap 구성, (2) PostgreSQL 영속 비용 원장 구현, (3) Phase 3 JYP 공개 공시 골든셋 실측(상한 ₩500) 순차 진행.
