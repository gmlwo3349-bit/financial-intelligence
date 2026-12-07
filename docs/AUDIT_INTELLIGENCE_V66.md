# AUDIT_INTELLIGENCE_V66.md — FI V66.0 Audit Intelligence (KSA/ISA 교육용 모의감사 워크플로)

> **교육용 모의감사 고지 (Mandatory Educational Disclaimer)**
> 본 시스템의 모의감사·위험평가·감사조서 기능(`scripts/fi-audit-v66.js`, `window.fi66Audit`)은 **공개정보 기반 학습·연구용 보조 도구**이며, 법정 외부감사 절차·원문 증빙 검증·감사인의 전문적 판단·감사의견 및 투자 판단을 대체하지 않습니다([AGENTS.md](../AGENTS.md) §2.5).

---

## 1. 원전 기준 검증 (KSA / IAASB ISA 매핑)

한국공인회계사회(KICPA) 제정·금융위원회 사전승인(「주식회사 등의 외부감사에 관한 법률」 제16조) **회계감사기준서(KSA)**와 국제감사인증기준위원회(**IAASB**) **국제감사기준(ISA)**의 1:1 대응 체계를 기준으로 V66.0 통합 모의감사 워크플로를 설계했습니다.

| 워크플로 단계 | 구현 API (`window.fi66Audit`) | 적용 KSA / ISA 원전 기준 | 핵심 통제 및 제약 |
| --- | --- | --- | --- |
| 1. 중요성 산정 | `computeMateriality` | **KSA/ISA 320** (감사기준서 제320호) | 기준금액(`PRETAX_INCOME`/`REVENUE`/`TOTAL_ASSETS`/`EQUITY`) 양수 강제(적자 시 대안 기준 권고), `BigInt` 정수 연산, `0 < CTT < PM < OM`, PM `50%–85%`, CTT `<=10%` |
| 2. 경영진 주장 & RMM | `buildRmmAssessment` | **KSA/ISA 315 (Revised 2019)**, **KSA/ISA 240** (제315·240호) | 거래유형 6개 주장(`OCCURRENCE`·`COMPLETENESS`·`ACCURACY`·`CUTOFF`·`CLASSIFICATION`·`PRESENTATION`) / 계정잔액 6개 주장(`EXISTENCE`·`RIGHTS_OBLIGATIONS`·`COMPLETENESS`·`ACCURACY_VALUATION_ALLOCATION`·`CLASSIFICATION`·`PRESENTATION`), 고유위험×통제위험 결합 RMM, 수익인식 부정위험 추정(유의적 위험 자동 플래그), Beneish/Altman/BS 불일치 보조 신호 연계 |
| 3. 감사절차 설계 | `planProcedures` | **KSA/ISA 330** (제330호) | 모든 중요 계정에 실증절차 필수(ISA 330.18), 유의적 위험에 세부테스트(`TEST_OF_DETAILS`) 필수(ISA 330.21), 통제위험 `HIGH`가 아닌 경우 통제테스트 포함 |
| 4. 표본감사 | `designSample` | **KSA/ISA 530** (제530호) | Mulberry32 `seed` 기반 재현 가능 표본 추출(`MONETARY_UNIT` / `STRATIFIED_RANDOM`), `>= PM` 고액 항목 100% 전수 선정 + 잔여 모집단 표본 추출 |
| 5. 감사증거 평가 | `evaluateEvidence` | **KSA/ISA 500** (제500호) + V65.1 `verifyFilingIdentity` | 신뢰성 계층(`EXTERNAL_CONFIRMATION` > `PRIMARY_FILING` > `INTERNAL_RECALCULATED` > `CLIENT_INQUIRY`), 질의 단독 충분성 경고, 공시번호 첨부 시 V65.1 실제 공시 신원 검증 연동(`VERIFIED`/`DECLARED`/`UNVERIFIED`) |
| 6. 왜곡표시 집계 | `aggregateMisstatements` | **KSA/ISA 450** (제450호) + V54 분리 원칙 | `BigInt` 정수 연산, **후보(`CANDIDATE`) vs 확정 미수정(`CONFIRMED_UNCORRECTED`) 절대 합산 금지**(`combinedCandidateAndConfirmed: undefined`), `FACTUAL`/`JUDGMENTAL`/`PROJECTED` 분류, `CTT` 미만 사소 항목 투명 제외, `BELOW_PM` / `EXCEEDS_PM_BELOW_OM` / `EXCEEDS_OM_MATERIAL` 판정 |
| 7. 감사조서 조합 | `assembleWorkingPaper`, `computeWorkingPaperHash` | **KSA/ISA 230** (제230호) | 기업·연도·구분·통화·출처·공시번호·기준시각·서명(교육용)·면책 고지·SHA-256 해시 포함, 계정 격리 저장소 `fi.audit.v66.<scope>` 보존 |

---

## 2. V65.1 SEC Accession Submitter-CIK 수정 사항

- **원인**: SEC EDGAR Accession 번호(`SSSSSSSSSS-YY-NNNNNN`)의 앞 10자리는 발행기업(Issuer/Registrant) CIK가 아니라 **제출자(Submitter / 금융 프린터·공시 대행사)** CIK입니다(예: Donnelley Financial Solutions `0001193125`가 Apple `0000320193` 대신 제출).
- **수정 ([fi-research-v65.js](../scripts/fi-research-v65.js))**: `verifyFilingIdentity`에서 `accession.slice(0, 10) !== issuerCik`만으로 `UNVERIFIED`를 발생시키던 오탐을 제거하고, `checks.submitterCik10`과 `checks.submitterMatchesIssuer`를 참고 메타데이터로 분리했습니다. 실제 발행기업 신원은 SEC 공시 레지스트리/원자료의 발행기업 `cik`와 대조하여 불일치할 때만 `SEC_ENTITY_CIK_MISMATCH`로 거부합니다.

---

## 3. 체크섬 및 클라이언트 무결성 한계 (Checksum Limitations)

- **FNV-1a 32-bit (`quickChecksum` / `fnv1aHex`)**: 동기식 32비트 비암호학적 체크섬으로, 우발적 데이터 손상이나 단순 수정 탐지에만 적합하며 **악의적 충돌 공격(Collision Resistance)이나 의도적 위변조 방지 기능을 제공하지 않습니다.**
- **SHA-256 (`crypto.subtle.digest`, `computeWorkingPaperHash`, `fi_research_workspace_v41` 동기화)**: 암호학적 해시로 전송·내보내기 스냅샷의 무결성을 검증하지만, 브라우저 `localStorage` 자체가 클라이언트 통제 영역이므로 서버 측 불변 감사 로그(WORM)를 대체하지 않습니다.

---

## 4. 기존 자산 보존 및 V66.0 동기화

- 기존 계산 엔진(`valModel`, `zdcf`, `altCalculate`, `msRun`, `fi623Integrity`, `fi62Advanced`, `fi63Valuation`, `fi65Research`), `cloud-config.js`, 기존 `localStorage` 키 및 Supabase DB/Secrets는 무변경 보존합니다.
- `index.html`, `manifest.webmanifest`, `package.json`, `package-lock.json`의 버전 라벨 및 캐시 버스팅 쿼리를 `V66.0` / `?v=66.0` / `66.0.0`으로 일괄 동기화했습니다.
