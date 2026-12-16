# V73.1 — API Provider & Billing Feasibility (Read-Only Review)

본 문서는 `FINANCIAL INTELLIGENCE · V73.0`의 실제 API 도입 가능성을 판단하기 위한 **읽기 전용(Read-Only) 공급자·과금·크레딧·약관·인프라 비용 타당성 검토**입니다. 본 검토에서는 실제 API 호출, 결제, Secret 변경, 서버 배포를 수행하지 않습니다.

> **결론 요약 (Decision Gate)**: 소유자 계정의 실제 결제/크레딧 자격(Prepay 전환 여부, Google AI Pro/Ultra 프로모션 크레딧 적용 가능 여부, 초기 $5 선결제 수용 여부)이 직접 확인되기 전까지는 **실제 유료 API 착수 불가 → 연구 동결(Research Freeze) 유지**를 권고합니다.

---

## 1. Gemini Developer API (Google AI Studio) vs Vertex AI 비교

*(공식 Gemini API 문서 `billing.md`, `pricing.md`, `deprecations.md`, `interactions-overview.md` 2026-12-16 검증 기준; 소유자 계정 상태 항목은 `미검증`으로 분리)*

| 비교 항목 | Gemini Developer API (AI Studio) | Vertex AI (Google Cloud) |
| --- | --- | --- |
| **기본 대상 모델** | `gemini-3.5-flash-lite` (종료 미발표, Active)<br>`gemini-3.1-flash-lite` (비교용, **2027-05-07 종료 예정**) | 동일 계열 지원 (리전별 가용성 및 모델 ID 매핑은 Phase 2 착수 시 GCP 콘솔 실확인 필요) |
| **토큰 단가 (Standard, 1M당 USD)** | `3.5-flash-lite`: **$0.30 입력 / $2.50 출력**(thinking 포함)<br>`3.1-flash-lite`: $0.25 입력 / $1.50 출력<br>Batch/Flex 50% 할인 | 동일 토큰 단가 체계(무약정 종량제). 단, 리전·배치·추가 GCP 인프라 비용 별도 |
| **기존 Google 구독 크레딧 적용 자격** | **주의 (공식 문서 확인)**:<br>1) **$300 GCP Free Trial**: **2026년 3월부터 Gemini Developer API 제외**<br>2) **Google AI Pro($10/월)·Ultra($40–$100/월) 프로모션 크레딧**: AI Studio에 청구 계정 연결 후 사용 가능하나, **Prepay 계정에서는 최소 $5 선결제 크레딧을 먼저 구매해 잔액 > $0을 유지해야** 적격 Cloud 크레딧이 먼저 차감됨(Prepay 잔액이 $0이 되면 Cloud 크레딧도 차감 중단).<br>3) 일반 소비자 구독(크레딧 미연동) 단독으로는 API 과금 불가. | GCP Cloud Billing 계정 연결 기반. 신규 GCP 계정의 $300 Free Trial(90일) 및 Cloud Billing 크레딧 적용 가능(단, Google AI Pro/Ultra 프로모션 크레딧의 Vertex AI 적용 여부는 프로모션 약관별 상이 — **소유자 Billing 콘솔 미검증**). |
| **신규 충전(현금 결제) 필요 여부** | **Paid Tier(Prepay) 기준 최소 $5(약 ₩7,250) 선결제 필수** (12개월 만료, Postpay 전환 외 환불 불가). Free Tier는 $0이나 제품 개선 학습 사용(`Yes`) 및 엄격한 RPM 제한. | 결제 수단(신용카드) 등록 필수. 적격 크레딧 없으면 사용량 즉시 후불 청구(Postpay). |
| **약관 · 데이터 보관 · 학습 여부** | - **Paid Tier**: 제품 개선 학습 **미사용(`No`)**.<br>- **Free Tier**: 제품 개선 학습 **사용(`Yes`)** (공개 공시 전용이나 비학습 보장 없음).<br>- Interactions API 기본 보관: Paid 55일 / Free 1일 → **`store: false` 설정으로 저장 옵트아웃 가능**. | 엔터프라이즈 데이터 거버넌스(고객 데이터 학습 미사용, VPC-SC, 리전 데이터 레지던시, SLA). |
| **과금 상한 (Hard Cap) 실효성** | - **Prepay 잔액 $0 도달 시 `HTTP 402` 중단** + AI Studio **Project Spend Cap**(실험 기능) 제공.<br>- **핵심 한계**: 공식 문서 명시상 **약 10분 과금 파이프라인 지연**으로 단기 초과 과금 발생 가능.<br>- Tier 1 계정 상한은 $250/월(₩3,000 대비 과대). | - **네이티브 하드 중단(Hard Stop) 없음**.<br>- Cloud Billing Budget은 알림(이메일/Pub-Sub) 전용.<br>- 강제 중단을 위해서는 Pub/Sub → Cloud Function → Billing 비활성화 킬스위치 직접 구축 필요(지연 오차 존재). |
| **인증 구조** | 서버 측 단일 Secret(`GEMINI_API_KEY`) → Supabase Edge Function 또는 `fi-dart-bridge`에서 호출 가능(구현 단순). | GCP IAM Service Account / OAuth2 토큰 발급 또는 Workload Identity Federation 필요(Supabase Edge Function에서 직접 호출 시 OAuth2 JWT 서명·토큰 교환 추가 구현 필요). |
| **추가 인프라 비용** | **₩0** (기존 Supabase Edge Function `fi-api` + 기존 `fi-dart-bridge` 재사용 시 신규 GCP 유료 인프라 불필요). | GCP 신규 인프라 구축 시 부대 비용 발생:<br>• **Secret Manager**: 활성 시크릿 버전당 $0.06/월 + 접근 과금<br>• **Artifact Registry**: 0.5 GB 초과 시 $0.10/GB/월<br>• **Cloud Run**: 무료 할당량 내 $0이나 트래픽/빌드/로그 초과 시 종량 과금<br>• **Pub/Sub + 킬스위치 Cloud Function + Cloud Logging**: 소액이나 관리·오과금 표면 증가. |

---

## 2. 월 3,000원(≈ $2.07) 초기 예산 기준 경제성 및 리스크 평가

1. **초기 현금 지출 장벽 (Gemini Developer API Prepay)**:
   - 월 ₩3,000 예산 목표 대비, Developer API Paid Tier(Prepay)는 **최소 1회 $5(약 ₩7,250) 선결제**가 필요합니다(단, 12개월 유효하므로 ₩3,000/월 × 2.4개월 치 선충전으로 해석 가능하며, 적격 프로모션 크레딧이 있다면 $5 잔액을 유지한 채 크레딧이 우선 차감됨).
   - 만약 **신규 현금 충전 ₩0**이 절대 조건이라면:
     - Free Tier(`gemini-3.5-flash-lite`)는 무료이나 Google 제품 개선 활용(`Yes`) + 변동적 RPM 제한이 있어 운영 신뢰성 한계가 존재함(공개 공시 전용 학습 테스트 용도로만 제한 검토 가능).
2. **Vertex AI의 구조적 부적합성 (월 ₩3,000 규모)**:
   - Vertex AI는 네이티브 하드 스톱이 없고 IAM/OAuth2 + Secret Manager + Artifact Registry + 킬스위치 인프라 유지 부담이 월 ₩3,000 예산 대비 과도합니다.
   - 단, 소유자가 이미 활성화된 GCP Cloud Billing 크레딧과 기존 Cloud Run(`fi-dart-bridge` 호스팅 등)을 보유한 경우에만 예외적으로 재검토 가치가 있습니다(**현재 소유자 GCP 콘솔 미검증**).
3. **공급자 하드 스톱 지연(~10분) 보완 필수**:
   - 두 공급자 모두 실시간 0원 오차 하드 스톱을 보장하지 않으므로, V73.0 서버 프록시에 구현한 **영속 다중 인스턴스 원자적 예산 예약 + 사전 재시도 예약 + 미확정 예약 보존 및 실행 동결(`MonthlyBudgetLedger` + `PersistentBudgetStore`)**이 반드시 선행되어야 합니다.

---

## 3. V73.1 권고 판단 및 동결 기준 (Go / Freeze Gate)

| 조건 | 권고 결정 |
| --- | --- |
| **Case 1**: 소유자가 AI Studio Billing 콘솔에서 기존 Postpay 계정 또는 **$5(약 ₩7,250) Prepay + (보유 시) Google AI Pro/Ultra 크레딧 연동**을 확인·승인하고, `Project Spend Cap` + 서버 영속 DB 원장(Phase 2) 병행을 허용 | **Gemini Developer API (AI Studio, Paid Tier, `store: false`)** 채택 → Phase 2/3 별도 승인 절차 진행 |
| **Case 2**: 소유자 계정에서 신규 충전($5) 없이 크레딧만 적용 불가하거나, 결제 수단 연결·영속 DB 원장 배포를 원치 않음 | **실제 API 도입 중단 및 V73.0 연구 동결(Research Freeze)** — PR #45의 기본 비활성화(`BUILD_LOCK`)·Mock/어댑터 계약 상태만 보존 |
| **Vertex AI** | 월 ₩3,000 개인/연구 규모에서는 인증·인프라·하드스톱 부재로 **비권고(보류)** |

### 소유자 직접 확인 체크리스트 (외부 콘솔 · 본 세션 미검증)
- [ ] Google AI Studio (`https://aistudio.google.com/billing`)에서 현재 계정이 Free / Prepay / Postpay 중 어느 상태인지 확인
- [ ] Google AI Pro / Ultra 구독 프로모션 크레딧이 해당 Billing 계정에 적격(eligible)으로 표시되는지 확인
- [ ] `aistudio.google.com/spend`에서 Project Spend Cap 설정 가능 여부 확인
- [ ] 위 확인 결과에 따라 **Phase 2/3 진행 승인** 또는 **연구 동결** 확정
