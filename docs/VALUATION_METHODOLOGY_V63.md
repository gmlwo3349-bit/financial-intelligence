# VALUATION_METHODOLOGY_V63.md — V63.0 Valuation Intelligence 수식·가정·한계 및 검증 근거

본 문서는 `FINANCIAL INTELLIGENCE · V63.0`에서 구현된 [fi-valuation-v63.js](../scripts/fi-valuation-v63.js)(`window.fi63Valuation`) 및 접수연도 정합성 확장([fi-integrity.js](../scripts/fi-integrity.js))의 수학적 정의, 경계 조건, 한계 및 독립 검산 근거를 기록합니다.

---

## 1. 핵심 수식 및 모형 간 일관성 기준

### 1.1 Hamada Beta 무레버리지 · 재레버리지 (`unleverBeta`, `releverBeta`, `peerBetaSummary`)
- **무레버리지 베타**:
  $$\beta_U = \frac{\beta_L}{1 + (1 - T) \cdot (D/E)}, \quad D/E \ge 0,\; 0 \le T < 100\%$$
- **목표 자본구조 재레버리지 베타**:
  $$(D/E)_{\text{target}} = \frac{w_d}{100 - w_d}, \quad 0 \le w_d < 100\%$$
  $$\beta_{L,\text{raw}} = \beta_U \cdot \left(1 + (1 - T_{\text{target}}) \cdot (D/E)_{\text{target}}\right)$$
  - `wd >= 100%` (자기자본 비중 `0`)은 분모 `0`으로 차단하며 임의 치환하지 않는다.
  - **Blume 보정**: `blumeAdjust === true`인 경우에만 명시적으로 $\beta_{\text{adj}} = \frac{2}{3}\beta_{L,\text{raw}} + \frac{1}{3}$을 적용한다(기본값 `false`, 암묵 적용 금지).

### 1.2 FCFF DCF / WACC 일관성 (`fcffValuation`)
- 기존 [index.html](../index.html) `valModel(params, base)`를 그대로 호출하여 5개년 명시적 FCFF, CAPM $K_e$, 세후 $K_d$, WACC 할인, 영구가치(Gordon 성장, $WACC > g$) 및 EV→Equity 브릿지($\text{Equity} = EV - \text{Debt} + \text{NonOp} - \text{Claims}$)를 보존한다.
- **정상화 현금흐름(Optional)**: 사용자가 `reason`과 함께 명시적 조정값(`normMargin`/`ebitAdj`, `maintCapexRate`, `normNwcRate`)을 입력한 경우에만 산출하며, 미입력 시 자동 추정·보간하지 않는다.
- **Exit Multiple TV(Optional)**: 5년 차 $\text{EBITDA}_5 = \text{EBIT}_5 + D\&A_5 > 0$일 때 $TV_{\text{Exit}} = \text{EBITDA}_5 \times M_{\text{exit}}$를 $(1 + WACC)^5$로 할인하고, 내재 영구성장률 $g_{\text{implied}} = \frac{TV_{\text{Exit}} \cdot WACC - FCFF_5}{TV_{\text{Exit}} + FCFF_5}$를 함께 제시한다.
- **브릿지 엄격성**: `debt`, `nonop`, `claims` 중 하나라도 누락 시 `equity: null`, `price: null`을 반환한다(0 보간 금지).

### 1.3 직접 지분가치 FCFE DCF / $K_e$ 일관성 (`fcfeValuation`)
- **할인율 일관성**: FCFE는 반드시 **자기자본비용 $K_e = (R_f + \beta \cdot ERP)/100$** 로 할인하며($K_e > g \ge 0$), WACC를 사용하지 않고 산출된 지분가치에서 EV→Equity 부채 브릿지를 **이중 차감하지 않는다**.
- **현금흐름 정의**:
  $$\text{FCFE}_t = \text{FCFF}_t - \text{Interest}_t (1 - T) + \text{NetBorrowing}_t$$
  - `netBorrowing` 미입력 시 즉시 거부한다(유지 시 명시적 `0` 입력 필수).
  - `interestExpense` 미입력 시 `debt === 0`이면 `0`, `debt > 0 && kd >= 0`이면 `debt * kd` 추정 근거를 명시하며, 둘 다 없으면 거부한다.
- **무차입 항등 검증**: $w_d = 0$, $\text{Debt} = 0$, $\text{NonOp} = 0$, $\text{Claims} = 0$, $\text{Interest} = 0$, $\text{NetBorrowing} = 0$일 때 `fcfeValuation.equity === fcffValuation.equity`가 성립한다.

---

## 2. 상대가치 유효 피어 필터 (`comparableValuation`)

- 지원 배수: **PER**, **PBR**, **EV/EBITDA**, **EV/EBIT**.
- **제외 기준 (임의 0 보간 금지)**:
  1. 중복 기업명(대소문자 무시 정규화) 및 대상 기업과 다른 통화(`currency`) 피어 제외.
  2. `marketCap <= 0` 또는 필수 분모 음수/0(`netIncome <= 0`, `bookEquity <= 0`, `ebitda <= 0`, `ebit <= 0`) 제외.
  3. EV 배수에서 `debt`, `nonop`, `claims` 중 결측/음수가 있거나 `D&A` 결측(`ebitda` 미제공 포함) 시 해당 피어를 EV 배수에서 제외하고 사유를 `excluded[]`에 기록.
  4. `trimOutliers === true` 선택 시 유효 표본 $\ge 4$건에서 Tukey $1.5 \times \text{IQR}$ 초과 이상치를 제외하고 제외 내역 공개.
- 대상 기업의 `EV/EBITDA`·`EV/EBIT` 내재 주당가치 역시 대상 기업 EV→Equity 브릿지가 불완전하면 `impliedPrice: null`로 보류한다.

---

## 3. Reverse DCF · 상관관계 Seeded Monte Carlo

### 3.1 Reverse DCF (`reverseDcf`)
- 목표주가 대비 `growth` (`[-30%, 60%]`) 또는 `margin` (`[0.5%, 75%]`) 역산.
- 48개 구간 스캔으로 유효 해 존재 여부 및 단조 부호 반전 유일성을 확인한 뒤, 이분법 최대 100회로 `|solvedPrice - targetPrice| <= 1e-4원`까지 수렴시킨다.
- 다중 부호 반전(비단조) 또는 해 부재 시 `{ converged: false, impliedValue: null, reason }`을 반환한다.

### 3.2 Correlated Seeded Monte Carlo (`monteCarlo`)
- **재현성**: Mulberry32 시드 PRNG(`seed` 기록) + Box-Muller 정규난수.
- **상관행렬 분해**: 4개 변수 `[growth, margin, waccShift, tg]`에 대해 대칭 단위대각 양의 정치(Positive Definite) 상관행렬을 Cholesky 분해($L L^T = R$)한다. 비-PSD 행렬 입력 시 임의 수정 대신 즉시 오류를 반환한다.
- **무효 표본 투명 공개**: 무효 표본(`WACC <= 0`, `WACC <= tg`, 경계 위반, 5년 차 `FCFF < 0`, 음수 지분가치)을 0 또는 경계값으로 클램핑하지 않고 제외 후 `validDraws`, `invalidDraws`, `invalidRatePct`, `invalidReasons`를 모두 보고하며, 무효율 $> 20\%$ 시 경고를 표시한다.

---

## 4. 업종 적합성 · 임의 평균 금지 · 접수연도 정합성

| 업종 키 | 우선 권장 모형 | 차단(부적합) 모형 및 근거 |
| --- | --- | --- |
| `nonfinancial` | FCFF DCF, EV/EBITDA, EV/EBIT, PER, PBR | DDM(참고만 권고) |
| `financial` | **PBR, FCFE DCF, DDM** | **FCFF DCF, Exit EV/EBITDA, EV/EBITDA, EV/EBIT 차단** (이자·예금이 본업이므로 EV/FCFF 개념 부적합) |
| `mixed` | **SOTP**, PBR | 연결 FCFF는 참고용(SOTP 부문별 합산 우선) |
| `high_growth` | FCFF DCF, Reverse DCF, Monte Carlo | 적자 시 PER·EV/EBITDA 자동 제외 |
| `asset_heavy` | FCFF DCF, EV/EBITDA, PBR | 유지 CAPEX 및 장부가치 검증 중점 |

- **임의 모형 평균 금지 (`reconcileModels`)**: 이질적 평가모형(DCF, FCFE, 배수, Monte Carlo)을 가중/단순 평균해 단일 목표주가(`blendedTarget`)를 생성하지 않는다. Football Field 범위와 모형 간 괴리율·원인만 제시한다.
- **정상 공시 접수연도 차이 (`fi-integrity.js`)**: 사업연도(`bsns_year`) 대비 `rcept_no` 접수연도 차이(`filingYearDelta = receiptYear - fiscalYear`)가 `0`(당해 분기·반기·비12월 결산), `+1`(12월 결산 익년도 정기 사업보고서), `+2` 이상(정정·재작성 공시)인 정상 경우는 오류/불일치로 오탐지하지 않으며, `< 0`인 비정상 조기 접수만 `RECEIPT_YEAR_MISMATCH` 경고를 발생시킨다.

---

## 5. 한계 및 독립 수치 검증 근거

- **한계**: 공시 원자료 정확성·회계정책 일관성·시장가치 가중치·세율 및 영구가정은 사용자 확인에 의존하며, 본 시스템의 산출치는 투자 권유나 법정 가치평가 의견서를 대체하지 않습니다.
- **독립 검증 근거**: Python 50자리 `decimal.Decimal` 스크립트로 산출한 [v63-valuation-golden.json](../tests/fixtures/v63-valuation-golden.json)을 기준으로 [valuation-v63.spec.js](../tests/valuation-v63.spec.js)가 Desktop/Mobile Chromium + WebKit 전 환경에서 수치 일치·경계 차단·UI/모바일 반응형을 자동 검증합니다.
