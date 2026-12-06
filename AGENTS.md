# AGENTS.md — FINANCIAL INTELLIGENCE 공통 개발 규칙 및 금융·회계 검증 기준

본 문서는 `gmlwo3349-bit/financial-intelligence` 저장소에서 작업하는 모든 AI 에이전트와 개발자가 준수해야 하는 공통 규칙과 금융·회계 검증 기준의 단일 기준(Single Source of Truth)입니다.

- 프로젝트 개요: [README.md](README.md)
- 현재 버전·상태·재개 지점: [PROJECT_STATE.md](PROJECT_STATE.md)
- 아키텍처·계산 엔진·데이터 흐름: [ARCHITECTURE.md](ARCHITECTURE.md)
- 계정·Supabase·데이터 보안: [SECURITY.md](SECURITY.md)
- 세션 간 인수인계 절차: [AI_HANDOFF.md](AI_HANDOFF.md)
- 향후 로드맵: [MASTER_PLAN.md](MASTER_PLAN.md)
- 검증 가능한 버전 이력: [CHANGELOG.md](CHANGELOG.md)

---

## 1. 공통 개발 규칙 (절대 준수)

### 1.1 승인 게이트 및 Git 워크플로
1. **승인 없는 수정·커밋·푸시·병합 금지**: 사용자의 명시적 지시 또는 승인 없이 코드/문서를 수정하거나 커밋·푸시·병합하지 않는다.
2. **`main` 브랜치 직접 푸시 금지**: `main`은 GitHub Pages(`https://gmlwo3349-bit.github.io/financial-intelligence/`)에 즉시 자동 배포되며 현재 브랜치 보호 규칙이 미설정 상태이다. 모든 변경은 독립 작업 브랜치(예: `docs/...`, `feat/...`, `fix/...`)에서 수행하고 PR로 제출한다.
3. **사용자 승인 전 PR 병합 금지**: PR 생성 후 변경점·검증 결과·미해결 사항을 보고하고 사용자 승인 대기 상태를 유지한다.
4. **Git Diff 보존**: 과거의 파일 삭제 후 웹 재업로드 방식 대신 일반 Git 편집·커밋으로 줄 단위 변경 이력을 보존한다.

### 1.2 범위 제한 및 호환성 보존
1. **기존 V57.0–V61.0 기능·데이터·Supabase 동기화 보존**: 명시적 합의 없이 `index.html` 및 추출 모듈(`styles/fi-theme.css`, `scripts/fi-workspace.js`, `scripts/fi-integrity.js`)의 기존 계산 로직, `localStorage` 키 체계(`fi.library.v1`, `fi.valuation.scenarios.v1`, `fi.research.v13.*`, `fi.cloud.recovery.v1.*`, `fi.research.sync.v41.*`), Supabase 테이블(`fi_workspace`, `fi_research_workspace_v41`) 및 Edge Function(`functions/v1/fi-api`) 호환성을 깨뜨리지 않는다.
2. **최소 범위(Surgical) 변경**: 작업 승인 범위에 포함되지 않은 파일(특히 `index.html`, `cloud-config.js`)을 임의로 수정하지 않는다.
3. **최소 탐색 원칙**: 작업에 직접 관련된 파일과 구간만 조회하며, 대용량 단일 파일(`index.html`, 약 752 KB)이나 문서 전체를 불필요하게 반복 조회하지 않는다.
4. **타 프로젝트 수정 금지**: 현재 연결된 저장소(`/home/antigravity/gmlwo3349-bit/financial-intelligence`) 외 다른 프로젝트나 외부 설정을 변경하지 않는다.
5. **문서 중복 금지 및 사실 기반 기록**:
   - 기존 문서([README.md](README.md) 등)의 내용은 중복 작성하지 않고 링크로 참조한다.
   - 확인되지 않은 과거 이력·기능·외부 서버 구현을 추정하여 사실처럼 기록하지 않는다.
   - 실제로 구현되지 않은 기능은 반드시 **미구현**으로 표기한다.

### 1.3 데이터 및 보안 준수
- 실제 기업 분석 자료, 개인 데이터, 백업 JSON/CSV, 비밀키 및 Supabase `service_role` 키를 절대 커밋하거나 로그에 노출하지 않는다. 상세 기준은 [SECURITY.md](SECURITY.md)를 따른다.

### 1.4 MCP 도구 및 운영 읽기 전용 점검 원칙
1. **연결 확인된 4개 MCP 서버 (`V63.1` 점검 기준)**: `playwright`(브라우저 탐색·DOM/스크립트 평가), `chrome-devtools`(페이지 상태 조회), `context7`(공식 라이브러리 ID·문서 조회), `firecrawl`(공개 웹페이지·매니페스트 스크랩).
2. **운영 읽기 전용(Read-Only) 점검 원칙**: 실서비스(GitHub Pages, Supabase, Open DART) 확인 시 비파괴적 읽기 요청(`GET`/`HEAD`/`OPTIONS`/비인증 `POST` 경계 확인)만 수행하며, 데이터 쓰기·삭제·과도한 반복 호출(DoS/부하 유발)·무단 보안/설정 변경을 금지한다.
3. **미접근·미검증 항목의 정직한 분리**: 외부 대시보드·Secrets·실계정 세션이 없어 확인할 수 없는 통제(DB `pg_tables`/`pg_policies` 인증 사용자 RLS, `anon` 쓰기 권한, 서버 측 Rate Limit `429` 임계치, Open DART Secret 로테이션, 인증 후 DART 프록시 왕복 등)는 추정하지 않고 **미검증(Unverified)**으로 명시한다.
4. **임시 MCP 아티팩트 정리**: `playwright` 등 MCP 실행 중 작업 디렉터리에 생성되는 임시 폴더(`.playwright-mcp/` 등)는 커밋·PR 전에 반드시 제거한다.

---

## 2. 금융·회계 검증 기준 (Financial & Accounting Validation)

현재 `V61.0`(`index.html`)에 구현된 기능을 기준으로, 계산·가치평가·재무분석·모의감사 관련 코드를 변경하거나 결과를 검토할 때는 아래 8대 검증 원칙을 적용한다.

### 2.1 재무제표 간 정합성 및 회계 수치 대사
- **기준 일치**: 비교·분석 대상 재무제표는 동일 기업코드, 사업연도, 재무제표 구분(연결/별도), 통화(예: KRW) 기준이어야 한다. 기본 가치평가(`valModel`)는 유효한 KRW 공시를 전제로 한다.
- **범위·항등식 검증**:
  - 유동자산 ≤ 자산총계, 유동부채 ≤ 부채총계(부채총계 양수 시), 자산총계 > 0 등 기본 회계 경계 조건을 검증한다(예: `altCalculate` 범위 체크).
  - 연구 모듈의 데이터 대사(`f16`) 및 계정 매핑에서 원자료 합계와 파생 집계 간 차이를 허용오차(`tolerance`) 기준으로 확인한다.
- **결측치 임의 보간 금지**: 공시 원자료에서 누락된 계정을 임의로 0이나 추정값으로 보간하지 않는다(예: V9.2 Altman Z-Score의 `no imputation` 원칙, 계산 불가 시 `null`/판정 보류 처리).

### 2.2 DCF · FCFF · WACC · Terminal Value 계산
현재 구현된 두 가치평가 엔진([ARCHITECTURE.md](ARCHITECTURE.md) 참조) 모두 아래 검증 항목을 통과해야 한다.
- **CAPM / WACC (`vWacc`, `zwacc`)**:
  - 자기자본비용: $K_e = R_f + \beta \times ERP$
  - 세후 타인자본비용: $K_{d,\text{after-tax}} = K_d \times (1 - T)$
  - $WACC = K_e (1 - w_d) + K_{d,\text{after-tax}} \cdot w_d$
  - 제약: $ERP \ge 0$, $K_d \ge 0$, $0 \le w_d \le 100\%$, $0 \le T \le 100\%$, $WACC > 0$.
- **FCFF 및 명시적 기간 (`valModel`, `zdcf`)**:
  - 매출 성장 → $EBIT$ → $NOPAT = EBIT(1 - T)$ → $+ D\&A - CAPEX - \Delta NWC$ 흐름의 부호와 단위를 확인한다.
  - 고급 DCF(`zdcf`)는 예측기간 3·5·7·10년과 연도별 개별 가정(`growth`, `margin`, `tax`, `da`, `capex`, `nwc`)을 검증한다.
- **Terminal Value 및 지분가치 브릿지**:
  - 영구성장 모형은 $WACC > g \ge 0$ 조건을 강제하며, 고급 DCF(`zdcf`)는 추가로 $ROIC > g$ 및 재투자율($g / ROIC$) 정합성을 검증한다.
  - 보통주 지분가치 브릿지: $\text{Equity Value} = EV - \text{Debt} + \text{Non-operating Assets} - \text{Other Claims}$.
  - 금융업·지분가치 직접 평가(`zfinancial`)는 `DDM`/`FCFE`($K_e > g \ge 0$) 및 `PBR`($\text{multiple} > 0$)로 분리하며, 복합기업 연결 FCFF(`sector === 'mixed'`)는 참고용 경고와 함께 SOTP(`zsotpCalc`, V44 부문 100% 지분가치 연계 `s44Resolve`)를 우선 검토한다.
  - 독립 검산: V42 독립 검산(`qa42CompareDcf`, `window.fi42Test`)과 모형 출력 간 불일치가 없어야 한다.
  - **V63.0 확장 가치평가 기준 (`window.fi63Valuation`, [VALUATION_METHODOLOGY_V63.md](docs/VALUATION_METHODOLOGY_V63.md))**:
    - **FCFF/WACC vs FCFE/$K_e$ 일관성**: FCFF는 WACC 할인 후 `EV - Debt + NonOp - Claims` 브릿지를 적용하며, 직접 FCFE는 $K_e$로만 할인하고 부채 브릿지를 이중 차감하지 않는다. 무차입 항등($w_d=0$, 부채·이자·순차입 `0`) 시 두 모형의 지분가치가 일치해야 한다.
    - **Beta 무레버리지/재레버리지**: Hamada 수식 적용(`wd = 100%` 분모 0 거부), Blume 보정은 명시적 옵션일 때만 적용한다.
    - **상대가치 피어 필터 & 임의 평균 금지**: 적자/결측 분모·EV 브릿지 누락·D&A 누락 피어는 0으로 보간하지 않고 제외 사유와 함께 걸러내며, 이질적 모형 간 임의 blended target 평균을 산출하지 않는다.
    - **Reverse DCF · Seeded Monte Carlo**: 단조 구간 이분법 수렴 확인, Cholesky 상관행렬 PSD 검증 및 무효 표본 수·사유 투명 공개(`invalidDraws`, `invalidReasons`).
    - **접수연도 정상 차이 구분**: `fi623Integrity`는 사업연도 대비 `filingYearDelta`가 `0`, `+1`, `+2+`(정정·재작성)인 정상 공시를 오류로 오탐지하지 않는다.

### 2.3 CAPEX · 운전자본 · 성장률 · 할인율 가정
- **입력 경계 조건**:
  - 매출 성장률 $> -100\%$, EBIT 마진 $\le 100\%$, 감가상각비율 $\ge 0$, CAPEX 비율 $\ge 0$, 운전자본 비율(`valModel`) $\ge 0$, 세율 $0\% \sim 100\%$.
  - 고급 DCF(`zdcf`)에서 영구 마진 $0 < tm \le 100\%$, 영구 세율 $0 \le tt < 100\%$.
- **가정 일관성 검토**: 고성장 가정 대비 과소 CAPEX/운전자본 또는 영구성장률($g$)이 장기 경제성장률·$ROIC$·$WACC$를 초과하는 비현실적 입력이 차단·경고되는지 확인한다.
- **입력 변경 시 결과 무효화**: 가정 입력이 변경되면 기존 계산 결과 및 내보내기 상태를 즉시 무효화(`vInvalidate` 등)하여 구 가정 결과가 신 가정으로 오인되지 않도록 한다.

### 2.4 재무비율 · Altman Z-score · 민감도 분석
- **Altman Z-Score (`altModels`, `altCalculate`)**:
  - 기업 유형에 따라 모형을 엄격히 분리하고 사용자 확인 체크(`altConfirm`)를 요구한다.
    - 상장 제조기업 `Z` (1.2, 1.4, 3.3, 0.6, 1.0 / 기준 1.81·2.99, 시가총액 `mve` 사용)
    - 비상장 제조기업 `Z′` (0.717, 0.847, 3.107, 0.420, 0.998 / 기준 1.23·2.90, 장부자본 사용)
    - 비제조·비금융기업 `Z″` (6.56, 3.26, 6.72, 1.05 / 기준 1.1·2.6)
  - 금융업에는 Altman 모형을 적용하지 않으며, 결측 변수가 있으면 점수를 강제 산출하지 않는다.
- **Beneish M-Score (`msRun`)**:
  - 8변수 계산 개수(`n/8`), 원논문 발생액 방식(`bs`) vs 현금흐름 변형 방식 구분, 수동 수정 건수를 명시한다. 기준 초과는 "추가 검토 신호"이며 확정적 분식 판정이 아니다.
- **민감도 분석 (`valSensitivity`)**:
  - `WACC ±1%p`, 영구성장률 `±1%p` (`0.5%p` 간격 5×5 표)에서 예측 FCFF 고정 전제와 주당 가치(원)/영업가치(억원) 단위 전환 조건(`r.bridge && p.shares > 0`)을 검증한다.
- **Piotroski F-Score (`window.fi62Advanced.piotroski`, V62.0)**:
  - Piotroski(2000) 9개 이진 신호를 산출하되, 결측 변수는 0점으로 보간하지 않고 `score / available` 및 결측 사유를 명시한다(`no imputation`). 일반 비금융기업용 학술 선별 지표이며 투자 권유·신용등급을 대체하지 않는다.

### 2.5 모의감사와 위험평가의 근거 및 한계
- **구현 범위**: 연구 프로젝트(`fi13Panel`) 내 거래 CSV(`f15`), 데이터 대사(`f16`), 규칙 분석(`f17`), 통계 분석(`f18`), 위험 연결(`f19`), 표본 선정(`f20`, 계층화 표본 `sampling56`), 세부테스트(`f21`), 내부통제(`f22`), 왜곡표시 집계(`a45`, V54 후보/확정 분리 `v54Model`) 모듈을 제공한다.
- **후보 vs 확정 왜곡표시 분리**: `v54Model`은 `BigInt` 정수 연산으로 금액 손실을 방지하며, 후보 금액(등록 절대금액 단순합, 중복 가능)과 확정 미수정액을 절대 합산하지 않는다.
- **명시적 한계**: 본 시스템의 모의감사·위험평가·감사조서 초안은 **공개정보 기반 학습·연구용 보조 도구**이며, 법정 외부감사 절차·원문 증빙 검증·감사인의 전문적 판단 및 감사의견·투자 판단을 대체하지 않는다. 보고서 및 UI 문구에서 이 한계를 제거하거나 완화하지 않는다.

### 2.6 원본 데이터 · 추정치 · 사용자 입력 · 분석 결과 구분
- **데이터 계층 분리**:
  1. **원본 데이터(공시 원자료)**: Open DART 등 공시 출처와 접수번호(`receipt`/`rcpNo`)가 연결된 불변 원자료.
  2. **사용자 입력·수동 수정**: 밸류에이션 가정, 비교배수, 주가, Altman/Beneish 수동 수정값(`manual` 배열로 별도 추적).
  3. **추정치·시나리오**: 예측 FCFF, 성장률·할인율·SOTP 가정 및 저장 시나리오.
  4. **분석 결과·AI 검토**: 계산 출력, 감사조서 초안, AI 리뷰 응답(`FI_AI_REVIEW_RESPONSE_1`, `x50Verify`로 원 스냅샷의 정확한 소수/대정수 문자열 일치 여부 검증).
- 수동 수정값이나 추정치가 공시 원자료인 것처럼 표시되지 않도록 라벨·출처·수정 건수를 보존한다.

### 2.7 수기 검산 및 기존 `f13Test` · `x50Tests` · Playwright CI 활용
금융 계산 또는 감사 로직을 변경하는 PR에서는 아래 검증을 필수 수행하고 PR 본문에 결과를 기록한다.
1. **내장 자체 테스트 실행**:
   - `f13Test` (`tests()`): 기대 원가, 차이, 현금전환율, 매출 CAGR 등 11건 검산.
   - `x50RunAll` (`x50All()`): `tests`, `f15Tests`~`f22Tests`, `ztests`, `fi41Test`, `fi42Test`, `h43Tests`, `s44Tests`, `a45Tests`, `a46Tests`, `x50Tests` 등 17개 모듈 231건 일괄 실행 및 전체 `PASS` 확인.
   - `v57Tests(p)` (`window.fi57Test()`): 후보/확정 왜곡표시 분리 등 V53–V57 모델 9건 검증.
2. **자동 회귀 테스트 및 독립 검산 Fixture (`npm test`, GitHub Actions CI)**:
   - `tests/fixtures/financial-validation.json`의 100% 합성 테스트 데이터와 독립 수기 검산값(Python `Decimal`)을 기준으로 `tests/financial-validation.spec.js`, `tests/builtin-tests.spec.js`, `tests/browser-smoke.spec.js`, `tests/ui-ux-v59.spec.js`, `tests/data-integrity-recovery-v60.spec.js`, `tests/search-and-palette-v601.spec.js`, `tests/perf-v61.spec.js`를 PC(`1440×900`)·모바일(`390×844`) Chromium 및 WebKit(총 60건, `1440/1024/430/390/320px` 반응형 포함)에서 실행한다.
   - 변경된 수식에 대해서는 최소 1개 이상의 독립 수기 계산 사례(입력값 → 중간값 → 최종값)를 추가해 허용오차 이내 일치를 확인한다.
3. **검증 한계 표기**: `npm test` 및 `x50RunAll`은 로컬·합성 데이터 기반 회귀 검증이며, **실서비스(Open DART·운영 Supabase) 연동 자동 통합 테스트는 미구현** 상태이다.

### 2.8 분석 재현성 및 데이터 출처 기록
- 모든 내보내기(CSV, HTML 보고서, 감사조서 JSON, AI 리뷰 패킷) 및 저장 스냅샷에는 기업명, 기업코드, 사업연도, 재무제표 구분(연결/별도), 통화, 데이터 출처, 공시 접수번호(`receipt`/`rcpNo`), 기준일, 실행/수정 시각을 포함한다.
- 중요 스냅샷·리뷰 패킷은 무결성 해시(`SHA-256`, `crypto.subtle.digest`) 및 정확한 문자열 숫자 비교(`x50Verify`)로 변조·부동소수점 손실을 방지한다.
- 동일 입력(원자료 + 가정 + 버전)에서 동일 결과가 재현되어야 하며, 난수 기반 표본 선정(`f20`)은 `seed` 값을 기록해 재현성을 보장한다.
