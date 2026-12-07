# FINANCIAL_MODEL_VALIDATION_V64.md — V64 공개 공시 기반 독립 금융모형 검증 보고서

본 문서는 `FINANCIAL INTELLIGENCE`의 기존 가치평가·회계·재무분석·신용/이익품질 엔진(`index.html`, `scripts/fi-integrity.js`, `scripts/fi-advanced.js`, `scripts/fi-valuation-v63.js`)을 **실제 감사 완료 공개 공시**와 **독립 Python 50자리 `Decimal` 및 실시간 수식 Excel OOXML(`.xlsx`) 참조 모델**로 교차 대사한 V64 검증 결과를 기록합니다.

- 기존 계산 엔진, UI, 저장소 키, `cloud-config.js`, Supabase 설정은 **일체 무변경 보존**되었습니다(모든 검증이 정의된 허용오차 내 일치).

---

## 1. 검증 대상 공개 공시 출처 및 메타데이터 (Audited Primary Sources)

| 기업 | 식별자 / 업종 | 회계기준 · 통화 | 기준 사업연도 | 공시 / 감사보고서 일자 · Accession | 원문 단위 및 출처 |
| --- | --- | --- | --- | --- | --- |
| **삼성전자 (Samsung Electronics Co., Ltd.)** | `005930.KS` / DART `00126380` (`nonfinancial`) | K-IFRS 연결 (`CFS`) · `KRW` | FY2025 (비교 FY2024) | 감사보고서 `2026-02-12` (삼정회계법인, 로컬 검증용 `rcept_no` `20260212000001`) | 백만원 (`×1e6` KRW 환산) · [2025_con_quarter04_all.pdf](https://images.samsung.com/is/content/samsung/assets/global/ir/docs/2025_con_quarter04_all.pdf), [2025_con_quarter04_cf.pdf](https://images.samsung.com/is/content/samsung/assets/global/ir/docs/2025_con_quarter04_cf.pdf) |
| **Apple Inc.** | `AAPL` / CIK `0000320193` (`nonfinancial`) | US-GAAP 연결 (`CFS`) · `USD` | FY2024 (`2024-09-28`, 비교 FY23·FY22) | Form 10-K (`0000320193-26-000026`, `25-000079`, `24-000123`, `23-000106`) | USD 달러 · SEC EDGAR XBRL `companyfacts` |
| **Microsoft Corporation** | `MSFT` / CIK `0000789019` (`nonfinancial`) | US-GAAP 연결 (`CFS`) · `USD` | FY2024 (`2024-06-30`, 비교 FY23·FY22) | Form 10-K (`0001193125-26-323660`, `0000950170-25-100235`, `24-087843`, `23-035122`) | USD 달러 · SEC EDGAR XBRL `companyfacts` |
| **Alphabet Inc.** | `GOOGL` / CIK `0001652044` (`nonfinancial` 피어) | US-GAAP 연결 (`CFS`) · `USD` | FY2024 (`2024-12-31`) | Form 10-K (`0001652044-26-000018`, `25-000014`) | USD 달러 · SEC EDGAR XBRL `companyfacts` |
| **JPMorgan Chase & Co.** | `JPM` / CIK `0000019617` (`financial` 은행) | US-GAAP 연결 (`CFS`) · `USD` | FY2024 (`2024-12-31`, 비교 FY23) | Form 10-K (`0001628280-26-008131`, `0000019617-25-000270`) | USD 달러 · SEC EDGAR XBRL `companyfacts` |

---

## 2. 독립 참조 계산 및 재현 절차 (Python 50-Digit Decimal + Live-Formula Excel)

- **독립 참조 스크립트**: [scripts/validation/v64_reference_models.py](../scripts/validation/v64_reference_models.py) (`decimal.getcontext().prec = 50`, Python 표준 라이브러리 전용).
- **고정 골든 픽스처**: [tests/fixtures/v64-public-filings-validation.json](../tests/fixtures/v64-public-filings-validation.json).
- **실시간 수식 Excel 워크북**: [docs/validation/FI_V64_Reference_Workbook.xlsx](validation/FI_V64_Reference_Workbook.xlsx) (`<calcPr fullCalcOnLoad="1"/>`, 6개 시트 `01_Filings_Data` ~ `06_Tolerances_Limits`, 총 **196개** 실시간 `<f>` 수식 셀 및 캐시 `<v>` 값).
- **재현 및 무결성 검증 명령**:
  ```powershell
  py scripts/validation/v64_reference_models.py --generate
  py scripts/validation/v64_reference_models.py --verify
  npx playwright test tests/model-validation-v64.spec.js
  ```

---

## 3. 허용오차 체계 (Tolerance Tiers)

| 등급 | 허용오차 | 적용 대상 | 근거 |
| --- | :---: | --- | --- |
| `T0_EXACT` | `0` | 재무상태표 항등식(`A − L − E`), `nwc`, `freeCash`, Piotroski 이진 신호(`0`/`1`/`null`), 결측 비보간 `null`, 업종 차단 목록, `blendedTarget === undefined` | 정수/이진/구조 불변식 |
| `T1_RATIO_ABS` | `1e-9` | `analyze`·`advanced` 비율/회전율/DuPont ROE, Hamada Beta, `WACC`/`Ke`, Exit 내재성장률 $g$, 피어 배수 중앙값, Piotroski 세부 비율 | IEEE-754 배정밀도 vs 50자리 Decimal |
| `T1_VALUE_ABS` | `1e-6` | `EV`, `Equity`, `Price`, `FCFF`, `FCFE`, Exit TV, 상대가치 내재 지분/주가, `zfinancial` (`PBR`/`DDM`) | 대규모 화폐금액 부동소수점 반올림 |
| `T2_UI_4DP` | `5e-5` | Altman Z/Z′/Z″ 및 Beneish M-Score UI 표(`.toFixed(4)` 문자열 정확 일치) | UI 4자리 고정소수 출력 |
| `T3_ITERATIVE` | `1e-4` | `reverseDcf` 이분법 수렴(`|solvedPrice − targetPrice| <= 1e-4`, `|impliedGrowth − inputGrowth| <= 1e-4`) | 수치해석 이분법 종료 기준 |

---

## 4. 주요 모델 대사 결과 요약 (Reconciliation Summary)

모든 항목이 Desktop/Mobile Chromium + WebKit([model-validation-v64.spec.js](../tests/model-validation-v64.spec.js))에서 `T0`–`T3` 허용오차 이내로 **불일치 0건** 일치했습니다.

| 검증 영역 · 엔진 | 대상 공시 | 독립 참조 값 (50-digit Decimal / Excel) | FI 엔진 일치 및 특기사항 |
| --- | --- | --- | --- |
| **재무상태표 항등식 (`A−L−E`)** | 삼성·AAPL·MSFT·JPM | `0` (4사 모두 정확 일치) | `fi623Integrity` `bsDiff === 0`, `filingYearDelta >= 0` |
| **기본 비율 & DuPont ROE** | 삼성 FY25 / AAPL FY24 / MSFT FY24 / JPM FY24 | 삼성 ROE `10.7826%`, AAPL `157.4125%`, MSFT `37.1333%`, JPM `17.3856%` | 4사 모두 `margin × turn × mult === ROE` (`1e-9` 이내). 삼성 `coverage=null`(주석 분리), AAPL/MSFT `freeCash=null`(무형유출 별도행 미기재), JPM `유동비율=null`·`영업이익률=null` |
| **삼성 연결 vs 지배주주 ROE 대사** | 삼성 FY25 | 연결 총자본 ROE `10.7826%` vs 지배주주 ROE `10.8483%` (차이 `+0.0656%p`) | FI는 연결 당기순이익÷평균 총자본(비지배 포함) 기준을 의도적으로 유지 |
| **Piotroski F-Score (`fi62Advanced`)** | AAPL 9/9 · MSFT 9/9 · 삼성 6/9(부분) | AAPL `7/9`, MSFT `7/9` (`F_EQ_OFFER=0` 실제 주식희석 반영), 삼성 `4/6` (결측 3개 보간 없음) | 이진 신호·세부 비율 모두 `T0`/`T1` 일치 |
| **Altman Z / Z′ / Z″ (`altCalculate`)** | 삼성 `Z`·`Z′`, AAPL `Z`, MSFT `Z″` | 삼성 `Z=3.9716`, `Z′=3.0086` / AAPL `Z=8.6578`(실제 음수 이익잉여금 `-$19,154M` 포함) / MSFT `Z″=4.1360` | UI 4자리(`.toFixed(4)`) 정확 일치 |
| **Beneish M-Score (`msRun`)** | AAPL FY24 (`cf` vs `bs`) | `cf` 모드 `8/8`: `-2.7273` (`DSRI 1.1098`, `TATA -0.0672`) | `bs` 모드는 `CurrentTaxLiabilities` 미기재로 `7/8` `판정 보류` (무결측 보간 준수) |
| **DCF · FCFF · Exit TV · FCFE · Reverse · MC** | 삼성 FY25 (시나리오 가정 결합) | `WACC 8.3895%`, `EV 4,442,837.56억`, `Equity 5,328,589.34억`, `주가 89,259.35원`, Exit `8.0x` 내재 $g$ `4.7216%`, `FCFE 주가 66,293.81원`, Reverse DCF `8.0000%` | 무차입 항등(`dw=0, debt=0, int=0, nb=0` 시 `FCFF Equity === FCFE Equity === 4,063,174.72억`), Seeded MC(`seed=2026064`) 재현, `dcfBreakdown` 일치 |
| **Hamada Beta · 무차입 항등 (`fi63Valuation`)** | AAPL FY24 | `unleveredBeta 1.17325`, `releveredBeta 1.21040`, `blumeBeta 1.14027` | 무차입 FCFF vs FCFE 지분가치 `15,016.9232` 일치 |
| **상대가치 피어 필터 & 대사 금지** | MSFT 대상 (`AAPL`·`GOOGL`·`MSFT` + 제외 2건) | `PER` 중앙값 `30.0865x`(4건), `PBR` `9.1570x`(4건), `EV/EBITDA` `23.7345x`(3건), `EV/EBIT` `23.9676x`(4건) | KRW 통화 불일치 피어·`D&A` 누락 피어 자동 제외, `blendedTarget === undefined` |
| **금융업 차단 & DDM/PBR (`zfinancial`)** | JPM FY24 | `PBR 1.8x` → `620.5644B`, `DDM (Ke 9.5%, g 4.0%)` → `363.6364B` | `assessSectorSuitability('financial')`로 `FCFF_DCF`/`EV_EBITDA`/`EV_EBIT` 차단 확인 |

---

## 5. 명시적 한계 및 주의사항 (Documented Limitations)

1. **원자료 공시 사실 vs 시나리오 가정 엄격 분리 ([AGENTS.md](../AGENTS.md) §2.6)**: DCF 성장률·할인율·영구성장률·배수 비교용 시가총액·Altman 상장 MVE는 공시 원자료가 아닌 검증용 시나리오 입력이며, 투자 의견이나 적정주가 판단이 아닙니다.
2. **연결 총자본 ROE 기준**: 삼성전자 FY2025 기준 FI `analyze()`의 ROE(`10.7826%`)는 연결 당기순이익과 비지배지분 포함 총자본을 사용하며, 지배주주 귀속 기준(`10.8483%`)과 `+0.0656%p` 차이가 발생합니다.
3. **FI 내부 `1e8`(억원) 스케일링 관례**: `valModel` 및 `fi63Valuation`의 주당 가치 환산은 KRW 억원 단위(`equity * 1e8 / shares`)를 전제로 설계되었습니다. USD 등 외화 기업을 `valModel`에 직접 투입할 경우 동일한 `1e8` 스케일로 입력 단위를 정합시켜야 합니다.
4. **실제 공시 결측치 비보간(No Imputation) 원칙**: 삼성전자 손익계산서 본문 내 단독 이자비용 부재(`coverage=null`), 2개년 재무제표 입력 시 Piotroski `F_DROA`/`F_DTURN`/`F_EQ_OFFER` 보류(`6/9`), Apple/MSFT 현금흐름표 무형자산 취득 미분리(`freeCash=null`), Apple 요약 재무상태표 당기법인세부채 미기재(`msRun bs 7/8` 보류), JPM 은행업 `CA`/`CL`/`영업이익` 부재는 오류가 아니라 **임의 0 보간 금지 원칙의 정상 동작**입니다.
5. **학술 선별 모형 한계**: Piotroski F-Score, Altman Z/Z′/Z″, Beneish M-Score는 학술적 예비 탐색 지표이며 법정 감사의견·신용등급·분식 판정을 대체하지 않습니다. 금융업(`financial`)에는 FCFF·EV 배수 및 Altman 모형을 적용하지 않습니다.
6. **정적 로컬 검증 범위**: 본 V64 검증은 감사 완료 공시 수치를 고정한 오프라인·결정론적 회귀 검증이며, 운영 Open DART 실시간 API 호출 및 인증 후 Supabase 동기화는 포함하지 않습니다.
