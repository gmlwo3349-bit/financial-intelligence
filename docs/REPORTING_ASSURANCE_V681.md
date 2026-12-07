# REPORTING_ASSURANCE_V681.md — FI V68.1 Reporting Assurance 보고서

본 문서는 `FINANCIAL INTELLIGENCE · V68.1`에서 강화된 **Reporting Assurance**(`scripts/fi-report-v68.js`, `version: 68.1.0`)의 실엔진 라이브 컨텍스트 연동, 기업·기간·통화 교차 정합성 검증, 보고서 스냅샷 이력 및 `SHA-256` 변조 탐지, A4 PDF 페이지네이션·한국어 타이포그래피, 6종 보고서 E2E UI 검증 및 Flaky 테스트 수정 내역을 기록합니다.

---

## 1. `gatherLiveContext()` 실엔진 연동 및 교차 정합성 검증

- **실제 엔진 출력 자동 연계**:
  - **Valuation**: 활성 기업의 V65 `valuationHistory[0]` 스냅샷 자동 연계.
  - **M&A**: V67 `fi67Ma.loadStore()` 저장 딜 자동 연계(기업코드·통화 일치 딜만 포함).
  - **FDD**: 적재 원자료에 대해 `window.fi62Advanced.piotroski(rows)`(비보간 `score/available`) 실시간 산출 및 Altman/Beneish DOM 신호 연계.
  - **Research & Mock Audit**: V65 리서치 워크스페이스 및 V66 모의감사 조서 연계.
- **기업·기간·통화 정합성 가드 (`checkContextConsistency`)**:
  - 기준 공시(`provenance`)의 `code`, `year`, `currency`와 각 모듈 메타데이터를 교차 대조하여 불일치 자료(예: 타 기업 또는 `USD` 딜이 `KRW` 보고서에 혼입되는 경우)를 자동 격리(`consistencyChecks.quarantined[]`)하고 보고서 본문에 경고를 기록합니다.

---

## 2. 보고서 스냅샷 이력 & `SHA-256` 무결성 검증

- 계정 격리 저장소 `fi.report.v68.<scope>`(최대 30건, `<= 2MB`)에 `saveReportSnapshot(report)`로 보고서와 `SHA-256` 해시를 함께 보관합니다(기존 인증 Supabase 동기화 및 저장소 키 무변경).
- `verifyReportSnapshot(snapshot)`는 정규화 보고서 본문의 `SHA-256`을 재계산해 사후 변조를 즉시 탐지(`tampered: true`)합니다.

---

## 3. A4 PDF 페이지네이션, 한국어 타이포그래피 & 근거 출처 추적

- `renderReportHtml()`에 A4 세로 `@page` 페이지 번호(`counter(page) / counter(pages)`), 한국어 가독성(`Pretendard`, `Noto Sans KR`, `Malgun Gothic`, `word-break: keep-all`, `tabular-nums`), 표 헤더 반복(`thead { display: table-header-group; }`), 제목·행 분할 방지(`break-after: avoid`, `break-inside: avoid`) 및 근거 추적표 페이지 분리(`.fi68-page-break`)를 적용했습니다.
- 근거 추적표에 기관 구분(`DART` / `SEC` / `USER`), `filingIdentityVerified`, `asOfDate`를 포함합니다.

---

## 4. Flaky 테스트 2건 수정 및 6종 보고서 E2E UI 검증

- `tests/ui-ux-v59.spec.js`: `openTerminal()`에 `await page.waitForSelector('.sidebar .fi59-group')` 추가(`defer` `fi-workspace.js` 초기화 대기).
- `tests/data-integrity-recovery-v60.spec.js`: `await page.waitForFunction(() => typeof window.fi60ValidateFiling === 'function')` 추가(`defer` `fi-integrity.js` 초기화 대기).
- [reporting-assurance-v681.spec.js](../tests/reporting-assurance-v681.spec.js)(12건): 6종 보고서 전체를 실제 `#fi68ReportPanel` UI 워크플로로 생성·검증하고, 교차 불일치 격리·스냅샷 `SHA-256` 변조 탐지·A4 한국어 PDF 속성을 확인합니다.
