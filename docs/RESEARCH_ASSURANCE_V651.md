# RESEARCH_ASSURANCE_V651.md — FI V65.1 Research Assurance 설계·검증 보고서

본 문서는 `FINANCIAL INTELLIGENCE · V65.1`에서 강화된 **Research Assurance**(실제 DART/SEC 공시 신원 검증, `VERIFIED`/`DECLARED`/`UNVERIFIED` 3단계 근거 분리, 예측·가치평가 이력 해시체인 무결성, 기존 인증된 Supabase `fi_research_workspace_v41` 동기화 통합 및 데스크톱↔모바일 왕복 검증)의 구현과 검증 결과를 기록합니다.

- 공통 개발·금융 검증 규칙: [AGENTS.md](../AGENTS.md)
- V65.0 Research Intelligence 설계: [RESEARCH_INTELLIGENCE_V65.md](RESEARCH_INTELLIGENCE_V65.md)
- 현재 프로젝트 상태: [PROJECT_STATE.md](../PROJECT_STATE.md)

---

## 1. 실제 DART/SEC 공시 신원 검증 (Format-Only 탈피)

`scripts/fi-research-v65.js`(`window.fi65Research.verifyFilingIdentity`, `verifyFilingIdentityRemote`)는 단순 접수번호 정규식 일치를 넘어 **실제 공시 신원**을 검증합니다.

1. **DART 접수번호 달력 유효성 + 신원 대조**:
   - 14자리 `rcept_no`의 앞 8자리 `YYYYMMDD`가 실제 유효 달력 날짜인지 검증(`20261345000123`, `99999999999999` 차단).
   - 적재된 Open DART 원자료(`source === 'Open DART 실데이터'`) 또는 읽기 전용 `/api/dart/list` 레지스트리와 **접수번호(`rcept_no`) · 기업코드(`corp_code`) · 사업연도(`bsns_year`, `rcpYear >= fiscalYear`) · 재무제표 구분(`CFS`/`OFS`) · `fi623Integrity` 무결성**을 모두 대조.
2. **SEC EDGAR Accession + 발행기업 CIK 검증 (V66.0 보완)**:
   - SEC Accession `SSSSSSSSSS-YY-NNNNNN`의 앞 10자리는 제출자(Submitter/공시 대행사) CIK이므로 발행기업(Issuer) CIK와 다를 수 있습니다. `submitterCik10`과 `submitterMatchesIssuer`를 참고 항목으로 분리하고, 실제 발행기업 `cik`는 SEC 공시 레지스트리/원자료의 `cik`와 대조해 불일치 시에만 `SEC_ENTITY_CIK_MISMATCH`로 차단합니다.
3. **가상/샘플 데이터 승격 차단**:
   - `가상 데이터`/`demo`/`synthetic` 출처는 접수번호 형식이 유효하더라도 무조건 `UNVERIFIED`로 강등.

---

## 2. 3단계 근거 분리 (`VERIFIED` / `DECLARED` / `UNVERIFIED`)

| 상태 (`verificationStatus`) | 정의 | 적용 예시 |
| --- | --- | --- |
| **`VERIFIED`** | 1차 공시(`PRIMARY_FILING`)이면서 실제 DART/SEC 공시 신원(`verifyFilingIdentity.verified === true`)이 확인됨 | 적재된 Open DART 실데이터 또는 SEC 레지스트리와 접수번호·기업코드/CIK·사업연도·무결성 일치 |
| **`DECLARED`** | 사용자 선언 출처(`EARNINGS_CALL`, `INDUSTRY_REPORT`, `USER_ESTIMATE`) 또는 형식은 유효하나 실제 공시 레코드와 미대조된 `PRIMARY_FILING` | 컨퍼런스콜 인용, 공시 컨텍스트 없이 입력된 접수번호(`FORMAT_ONLY_NO_FILING_CONTEXT`) |
| **`UNVERIFIED`** | 접수번호 날짜/형식 오류, 기업코드/CIK/연도 불일치, 가상/샘플 출처, 무결성 실패 | `corp_code` 불일치, `SEC_CIK_ACCESSION_MISMATCH`, `DEMO_OR_SYNTHETIC_SOURCE` |

`window.fi65Research.summarizeEvidenceTiers(workspace)`가 투자 논지·매출 드라이버·실적 전체의 등급별 건수를 집계하며 `#fi65Badges`에 실시간 표시합니다.

---

## 3. 인증된 Supabase 동기화 통합 (`fi_research_workspace_v41`)

- **DB 스키마·Secrets 무변경**: 기존 인증된 `window.fi41ResearchRequest(op, arg, k)`와 기존 `fi_research_workspace_v41` 테이블을 그대로 재사용합니다.
- **레거시 V13/V41 호환 엔벨로프 (`packEnvelope` / `unpackEnvelope`)**: 기존 `fi.research.v13.<account>`(`FI_RESEARCH_V13`)의 모든 `projects`를 무손실 보존한 채 최상위 `v65Research` 필드로 통합 직렬화(`<= 3.5MB`, SHA-256 검증)합니다. `v65Research`가 없는 기존 원격 데이터도 오류 없이 수신합니다.
- **소유자 격리·리비전 CAS·복구 지점**:
  - `currentScope()`가 `window.fi13Account()`(`<supabaseUrl>.<user.id>`)를 직접 사용해 계정별(`uid-a` ↔ `uid-b`) 저장소(`fi.research.v65.<account>`)와 복구 지점(`fi.research.v65.recovery.<account>`, 최대 5건)을 완전 격리합니다.
  - 비동기 요청 전·후 계정 변경 여부를 재검증하고, `pushCloudSync`/`pullCloudSync`는 V41 CAS 상태기계(`empty`/`equal`/`local`/`remote`/`conflict`/`missing`)를 적용해 동시 수정 시 자동 덮어쓰기를 차단하고 복구 지점을 자동 저장합니다.

---

## 4. 예측·가치평가 이력 무결성 및 데스크톱↔모바일 검증

- **예측 이력 해시체인 (`recordForecastSnapshot`, `verifyForecastHistoryIntegrity`)**: 각 예측 스냅샷이 직전 스냅샷의 `checksum`(`prevChecksum`, 최초 `'GENESIS'`)에 연결되며, 사후 매출/가정 변조·체인 단절·시간 역전·가치평가 `ev`/체크섬 변조·무효 공시번호의 `VERIFIED` 사칭을 즉시 탐지합니다.
  - **체크섬 한계 명시**: 로컬 스냅샷 체인에 사용되는 `FNV-1a 32-bit`는 동기식 비암호학적 체크섬(우발적 손상·단순 수정 탐지용)이며 악의적 위변조 방지(충돌 저항성)를 보장하지 않습니다. 클라우드 동기화(`fi_research_workspace_v41`)에는 암호학적 `SHA-256`을 사용합니다.
- **자동 회귀 검증 ([research-assurance-v651.spec.js](../tests/research-assurance-v651.spec.js))**:
  - Desktop(`1440×900`) ↔ Mobile(`390×844`) 간 Rev 1 푸시 → 모바일 풀(레거시 V13 + V65 + 예측 이력 무결성 보존) → 모바일 Rev 2 푸시 → 데스크톱 충돌 탐지·복구 지점 복원 → `uid-b` 계정 격리까지 Chromium + WebKit에서 검증합니다.
  - 실서비스(운영 Supabase·Open DART) 라이브 쓰기 테스트는 수행하지 않으며(읽기 전용 원칙), 운영 DB RLS·Secrets는 무변경 상태를 유지합니다.
