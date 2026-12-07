# PROFESSIONAL_REPORTING_V68.md — FI V68.0 Professional Reporting & V67 보완 보고서

본 문서는 `FINANCIAL INTELLIGENCE · V68.0`에 추가된 **Professional Reporting** 모듈(`scripts/fi-report-v68.js`, `window.fi68Report`)의 6종 보고서 아키텍처, 근거 추적 및 임의 결론 금지 원칙, 인쇄/PDF 출력 구조, 그리고 함께 반영된 V67 M&A 보완 사항을 기록합니다.

---

## 1. V68.0 6종 전문 보고서 (`window.fi68Report`)

모든 보고서는 기존 검증 엔진(`fi623Integrity`, `fi62Advanced`, `fi63Valuation`, `fi65Research`, `fi66Audit`, `fi67Ma`)의 실측 출력만 조합하며, 입력이나 계산이 없는 섹션은 임의로 추론·생성하지 않고 `missingSections[]` 및 `"미산출 / 입력 필요"`로 투명 표기합니다(`conclusionPolicy: 'EVIDENCE_ONLY_NO_FABRICATED_RECOMMENDATION'`).

| 유형 (`reportType`) | 연계 엔진 | 핵심 포함 내용 및 가드레일 |
| --- | --- | --- |
| `EQUITY_RESEARCH` | `fi65Research` | 공시 출처·신원 검증 등급, 투자 논지(`USER_ASSUMPTION`), `VERIFIED`/`DECLARED`/`UNVERIFIED` 근거 집계, 드라이버·실적 대사 수량 (투자 권유 문구 금지) |
| `VALUATION` | `fi63Valuation`, `fi67Ma` | FCFF/FCFE/APV/Residual Income/EVA 독립 범위 제시 (이질적 모형 간 임의 `blendedTarget` 평균 금지) |
| `MOCK_AUDIT` | `fi66Audit` | KSA/ISA 중요성·RMM·왜곡표시(후보 vs 확정 미수정 분리·질적 판단)·조서 ID 및 **필수 교육용 모의감사 면책 고지** |
| `FINANCIAL_DD` | `fi623Integrity`, `fi62Advanced` | BS 균형·품질등급, 비보간 Piotroski F-Score(`score/available`), Altman/Beneish 참고 신호 |
| `MA_MEMORANDUM` | `fi67Ma` | 순시너지 PV, 최대입찰가 vs 제안가, 인수기업 NPV·프리미엄, 시장주가 출처 등급, 정규화 Pro-Forma EPS 증감·손익분기 시너지 |
| `EXECUTIVE_SUMMARY` | 전 모듈 통합 | 5개 영역 요약 + 통합 근거 추적표(`evidenceLinks[]`) + 누락 섹션 목록 + 면책 고지 |

- **인쇄 / PDF 출력 (`renderReportHtml`, `exportPrintPdf`)**: XSS 이스케이프(`esc()`)가 적용된 독립 A4 인쇄용 HTML(`@page { size: A4; margin: 14mm; }`, `break-inside: avoid`)을 생성하고 숨김 인쇄 프레임(`#fi68PrintFrame`)을 통해 메인 DOM 오염 없이 브라우저 인쇄/PDF 저장을 지원합니다.
- **무결성 해시 (`computeReportHash`)**: 비동기 `SHA-256` 해시 산출 및 지연 마운트 `#fi68ReportPanel`(`[data-page="report"]`).

---

## 2. V67.0 M&A 4대 보완 사항 (`scripts/fi-ma-v67.js`)

1. **통화·단위 검증**: `computeAccretionDilution`에서 인수·대상기업 간 통화(`currency`) 또는 금액 단위(`moneyUnit`) 불일치를 차단하고, `computeAcquisitionValuation`에서 `EOK` 지분가치와 `WON × SHARES` 혼용을 차단합니다.
2. **결측치 비보간 (`no imputation`)**: `computeApv`·`computeEva`에서 `debt`/`nonOpAssets`/`otherClaims` 결측 시 `0`으로 보간하지 않고 `equityValue: null`, `bridgeComplete: false`, `missingBridgeInputs[]`를 반환합니다. `computeAcquisitionValuation`에서도 `targetNetDebt` 결측 시 `impliedOfferEV: null`로 보류합니다.
3. **시장데이터 출처 명시 (`marketDataProvenance`)**: 사용자 입력 주가(`targetCurrentPrice`, `sharePrice`)에 `verifiedMarketFeed: false`, `tier: 'USER_SUPPLIED_MARKET_INPUT'`를 명시해 실시간 시장 시세와의 혼동을 방지합니다.
4. **오해 유발 GAAP 라벨 제거**: `gaapIncludingOneTimeFees`를 `illustrativeIncludingOneTimeFees`로 변경하고 정식 K-IFRS/US GAAP Pro Forma(PPA·재고 스텝업·이연법인세)가 아님을 `accountingLimitation`에 명시했습니다.
