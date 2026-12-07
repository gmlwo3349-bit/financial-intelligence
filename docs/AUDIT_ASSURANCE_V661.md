# AUDIT_ASSURANCE_V661.md — FI V66.1 Audit Assurance 개선·검증 보고서

> **교육용 모의감사 고지**: 본 모듈(`scripts/fi-audit-v66.js`, `version: 66.1.0`)은 공개정보 기반 학습·연구용 모의감사 도구이며, KSA/ISA 준수 인증·법정 외부감사·감사의견을 대체하지 않습니다.

---

## 1. MUS 무편향 대정수 `BigInt` 표본 추출 수정 및 독립 검증

- **V66.0 결함 원인**: 기존 `designSample`의 화폐단위표본추출(MUS)은 `interval > 1,000,000,000n`일 때 난수 시작점을 `1e9`로 절사(clamping)하여 대규모 KRW 모집단(예: `interval = 2조원`)에서 시작점이 구간 하단 `<0.05%`에 편중되는 통계적 편향이 존재했습니다.
- **V66.1 수정 (`uniformBigIntZeroBased`)**: Mulberry32 32비트 청크를 결합한 **무편향 기각 표본추출(Rejection Sampling)**을 구현해 임의 크기의 `BigInt` 구간 `[1n, interval]`에서 수학적 모듈로 편향 0%의 균등 분포 시작점(`randomStart`)을 생성합니다. 또한 잔여 모집단 내 `absAmount >= interval` 항목의 다중 히트 수(`selectionHits`)를 정확히 기록합니다.
- **독립 검증**: [v661-audit-golden.json](../tests/fixtures/v661-audit-golden.json)의 `GOLD-LARGE-KRW-MUS` (`interval = 2,000,000,000,000n`)에 대해 다수 시드(200회)에서 `randomStart`가 `[1, interval]` 전 구간에 균등 분포(상반부/하반부 비율 및 `> 1e9` 도달 확인)하고, 누적합 수기 재계산과 선정 항목이 100% 일치함을 검증했습니다.

---

## 2. 법인 정책 예시 범위 vs KSA/ISA 기준 요건 분리

- **KSA/ISA 320 & 450 원전 요건 (`standardRequirements`)**: 고정 비율(%)을 법정 규정하지 않으며, 양수의 적정 벤치마크 선정·`0 < CTT < PM < OM` 계층 유지·전문가 판단 근거 문서화를 요구합니다.
- **법인 정책 예시 관행 (`firmPolicyGuidance`, `isStatutoryRule: false`)**: 세전이익 3–10%, 매출/자산 0.5–2%, PM 50–85%, CTT 3–5%는 예시 법인 정책 관행으로 명확히 분리했습니다. 초도감사·고위험 상황의 보수적 PM `40%` 등 정당한 판단 비율을 차단하지 않고 정책 참고 노트(`policyGuidanceNotes`)로만 안내합니다.

---

## 3. 질적 왜곡표시 및 전문가 판단 지원 (KSA/ISA 450.11 & A16)

- `aggregateMisstatements`는 `qualitativeFactors`(예: `DEBT_COVENANT_BREACH`, `EARNINGS_TREND_REVERSAL`, `FRAUD_INDICATOR`, `RELATED_PARTY_OMISSION`), `qualitativeMaterial`, `qualitativeRationale`, `professionalJudgmentNote`를 지원합니다.
- 질적 중요성이 표시된 확정 미수정 왜곡표시는 금액이 `CTT` 미만이라도 **절대 사소 항목으로 자동 제외하지 않으며**, 양적 결론이 `BELOW_PM`이더라도 `overallEducationalAssessment`를 `QUALITATIVELY_MATERIAL_REVIEW_REQUIRED`로 상향합니다.

---

## 4. 오해 유발 준수 문구 제거

- 기존 `isa330Compliant` 속성 및 UI의 `"ISA 330 준수: 예"` 문구를 제거하고 `mockProcedureChecklistPassed` + `complianceDisclaimer`("교육용 모의감사 절차 확인이며 KSA/ISA 준수 인증이 아님")로 대체했습니다.

---

## 5. 인증 클라우드 동기화·복구 통합 (`fi_research_workspace_v41`)

- DB 스키마·Secrets 변경 없이 기존 `fi_research_workspace_v41` 엔벨로프(`FI_RESEARCH_V13`)에 선택적 `v66Audit` 필드를 통합해 레거시 V13 `projects`, `v65Research`, `v66Audit`를 단일 `SHA-256`·CAS 리비전으로 함께 동기화합니다.
- `window.fi66Audit.sync`는 소유자 격리(`fi.audit.v66.<account>`, `fi.audit.v66.recovery.<account>`, 최대 5건), CAS 충돌 보호 및 원자적 3-키 롤백을 보장합니다.

---

## 6. 간헐적 테스트(Flaky Test) 2건 원인 규명 및 수정

1. **`tests/operational-assurance-v623.spec.js:257` (`desktop-webkit`)**: `#fiUseRemote` 직후 `page.goto()`가 진행 중인 교차 출처 `fi_workspace` 동기화 `fetch`를 중단하며 WebKit `access control checks` 오류를 발생시킴 → 페이지 이동 전 `await page.waitForLoadState('networkidle')` 대기로 해결.
2. **`tests/terminal-v622.spec.js:97` (`mobile-webkit`)**: 뷰포트 전환·탭 클릭 후 고정 `waitForTimeout(40)`이 `requestAnimationFrame` 기반 `#fi59SubBar` 갱신보다 먼저 실행됨 → `await expect(page.locator('#fi59SubBar')).toBeVisible()` 자동 재시도 단언으로 해결.
