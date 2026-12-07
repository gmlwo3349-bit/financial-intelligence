# INDUSTRY_TERMINAL_V691.md — FI V69.1 Industry Terminal 보고서

본 문서는 `FINANCIAL INTELLIGENCE · V69.1` **Industry Terminal**(`scripts/fi-industry-v69.js`, `version: 69.1.0`)의 비교가능성·분모 유효성 강화, 인터랙티브 터미널 UI(KPI 표·SVG 백분위 차트·밸류에이션 박스플롯·경쟁지위 2×2 매트릭스·리스크 레지스터·A4 보고서 HTML), 인증 클라우드 동기화 및 향후 로드맵(V70–V72)을 기록합니다.

---

## 1. V69.1 비교가능성 & 분모 유효성 강화

1. **타깃 자가 제외 (`TARGET_SELF_EXCLUDED`)**: `filterComparablePeers()`는 `target.code` 또는 정규화 `target.name`과 일치하는 피어를 자동 제외해 대상기업이 자신의 피어 통계에 이중 산입되는 것을 차단합니다.
2. **연결/별도 기준 강제 (`CONSOLIDATION_MISMATCH`)**: `target.fs` (`CFS`/`OFS`)가 지정된 경우 다른 재무제표 구분의 피어를 자동 제외합니다.
3. **결산일 차이 강제 (`FISCAL_END_DATE_GAP_EXCEEDED`)**: `target.fiscalEndDate`와 `peer.fiscalEndDate`가 모두 존재할 때 허용 일수(`maxFiscalDateGapDays`, 기본 95일) 초과 시 제외합니다(비12월 결산일 임의 `-12-31` 생성 금지).
4. **검증 공시 임포트 & 분모 유효성 (`importPeerFromFiling`)**: 공시 원자료(`rows`)에서 `analyze()` + `fi65Research.verifyProvenance()`를 호출해 피어를 생성하되, 매출 `<= 0` 또는 자본 `<= 0` 등 무효 분모는 `Infinity`나 `0`으로 보간하지 않고 `null`로 보류합니다.

---

## 2. 인터랙티브 Industry Terminal UI (`#fi69IndustryPanel`) & 인증 동기화

- `peers` 페이지 진입 시 지연 마운트되며 업종 선택, KPI 벤치마킹 표, SVG 백분위 막대 차트(`#fi69PercentileSvg`), SVG 밸류에이션 박스플롯(`#fi69BoxplotSvg`), SVG 경쟁지위 2×2 매트릭스(`#fi69MatrixSvg`), 근거 필수 리스크 레지스터, A4 한국어 보고서 HTML 출력(`renderIndustryReportHtml`)을 제공합니다.
- 계정 격리 저장소 `fi.industry.v69.<account>` 및 기존 `fi_research_workspace_v41` (`FI_RESEARCH_V13`) 엔벨로프 내 선택적 `v69Industry` 통합(`window.fi69Industry.sync`, 6-키 원자적 롤백, DB/Secrets 무변경)을 지원합니다.
