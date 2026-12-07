# ADVANCED_VALUATION_MA_V67.md — FI V67.0 Advanced Valuation & M&A 설계·독립 검증 보고서

본 문서는 `FINANCIAL INTELLIGENCE · V67.0`에 추가된 **Advanced Valuation & M&A** 모듈(`scripts/fi-ma-v67.js`, `window.fi67Ma`)의 모형 수식, 이중계산 방지 통제, 공시 사실(Filing Facts) vs 딜 가정(Deal Assumptions) 분리, Python 50자리 `Decimal` + Excel OOXML 독립 검증 및 기존 인증 클라우드 동기화 통합을 기록합니다.

---

## 1. 구현 모형 및 이중계산 방지 통제 (`window.fi67Ma`)

| 모형 | API | 핵심 수식 | 이중계산 방지 (Double-Counting Guards) |
| --- | --- | --- | --- |
| **APV** | `computeApv` | $EV = V_U(k_u) + PV_{TS}(r_{ts}) - PV_{FD}$, $\text{Equity} = EV - D + \text{NonOp} - \text{Claims}$ | 세후 WACC로 FCFF 할인하면서 $PV_{TS}$ 별도 가산 시 차단(`useWaccAsUnleveredRate` 거부), 부채 브릿지 1회만 적용 |
| **Residual Income** | `computeResidualIncome` | $\text{Equity} = B_0 + \sum \frac{NI_t - k_e B_{t-1}}{(1+k_e)^t} + \frac{TV_{RI}}{(1+k_e)^N}$ | Clean-Surplus($B_t = B_{t-1} + NI_t - Div_t$) 강제, 직접 지분가치 산출이므로 부채 이중 차감 금지(`FADE_TO_ZERO`/`PERPETUAL_GROWTH`/`PERSISTENCE`) |
| **EVA** | `computeEva` | $EVA_t = NOPAT_t - WACC \cdot IC_{t-1}$, $EV = IC_0 + MVA$ | $IC_0 + MVA$는 **기업가치(EV)**로 산출 후 부채 브릿지 1회 적용; `FADE_TO_ZERO`에서 $EV_{EVA} \equiv EV_{FCFF}$ 항등식 검증 |
| **시너지** | `computeSynergies` | 단계적 실현(`phaseInPcts`)·통합비용 차감 후 세후 시너지 현금흐름 할인 | `alreadyInStandaloneForecast: true` 차단 — 단독 예측에 이미 포함된 시너지 이중 가산 방지(`tier: 'DEAL_ASSUMPTION'`) |
| **인수가치 & 최대입찰가** | `computeAcquisitionValuation` | $\text{Max Offer} = \text{Standalone Equity} + PV(\text{Net Synergies}) - \text{Fees}$ | 제안 지분가치(`offerEquityValue`)와 내재 기업가치(`offerEquityValue + targetNetDebt`) 분리, 부채·시너지 이중계산 차단 |
| **EPS 증감 (Accretion/Dilution)** | `computeAccretionDilution` | $EPS_{PF} = \frac{NI_A + NI_T + Syn_{AT} - Int_{Debt,AT} - Int_{Cash,AT} - Amort_{AT}}{Shares_A + NewShares}$ | `cashPct + stockPct + debtPct = 100%` 강제, 일회성 거래비용은 정규화 `proForma`와 `gaapIncludingOneTimeFees`로 분리, 손익분기 1년차 세전 시너지(`breakevenPreTaxSynergy`) 산출 |
| **딜 민감도** | `computeDealSensitivity` | 제안주가 × 주식/현금 조달비중 2차원 격자 | 각 셀별 `withinMaxBid`, `acquirerNpv`, `premiumPct`, `accretionDilutionPct`, `status` 동시 산출 |

---

## 2. 독립 검증 (Python 50자리 `Decimal` + Excel 실시간 수식 OOXML)

- 검증기: [v67_ma_reference_models.py](../scripts/validation/v67_ma_reference_models.py) (`--generate` / `--verify`)
- 골든 픽스처: [v67-ma-golden.json](../tests/fixtures/v67-ma-golden.json)
- 실시간 수식 워크북: [FI_V67_MA_Reference_Workbook.xlsx](validation/FI_V67_MA_Reference_Workbook.xlsx) (2개 시트 · `<calcPr fullCalcOnLoad="1"/>` · **16개** 실시간 `<f>` 수식 셀)
- 브라우저 엔진 대사: [ma-valuation-v67.spec.js](../tests/ma-valuation-v67.spec.js)에서 Desktop/Mobile Chromium + WebKit 기준 APV·RI·EVA(및 $EV_{EVA} \equiv EV_{FCFF}$ 오차 `< 1e-9`)·시너지·인수가치/최대입찰가·EPS 증감/손익분기 시너지 전 항목 허용오차 `1e-9` 이내 일치 확인.

---

## 3. 인증 클라우드 동기화 통합 및 기존 자산 보존

- 기존 `fi_research_workspace_v41` (`FI_RESEARCH_V13`) 엔벨로프에 선택적 `v67Ma` 필드를 추가해 레거시 V13 `projects`, `v65Research`, `v66Audit`, `v67Ma`를 단일 `SHA-256`·CAS 리비전으로 함께 동기화합니다(DB 스키마·Secrets 무변경).
- 계정 격리 저장소 `fi.ma.v67.<account>` 및 복구 지점 `fi.ma.v67.recovery.<account>`(최대 5건), 원자적 4-키 롤백을 지원합니다.
- `index.html`, `manifest.webmanifest`, `package.json`, `package-lock.json`을 `V67.0` / `?v=67.0` / `67.0.0`으로 일괄 동기화했습니다.
