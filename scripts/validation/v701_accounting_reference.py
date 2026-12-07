#!/usr/bin/env python3
"""
Independent 50-digit Decimal verifier for V70.1 Global Accounting Normalization
(DART K-IFRS Samsung Electronics FY2025 + SEC EDGAR US-GAAP Apple FY2024 + Q/YTD/TTM).
"""
import argparse
import json
from decimal import Decimal, getcontext
from pathlib import Path

getcontext().prec = 50


def D(v) -> Decimal:
    return Decimal(str(v))


def verify_fixture(path: Path) -> None:
    fx = json.loads(path.read_text(encoding="utf-8"))

    # 1. Samsung Electronics FY2025 K-IFRS (millions KRW -> base KRW)
    s = fx["samsungDartFy2025"]
    scale = D(s["meta"]["unitMultiplier"])
    by_name = {r["account_nm"]: D(r["thstrm_amount"]) * scale for r in s["rows"]}
    exp_s = s["expected"]

    assert by_name["자산총계"] == D(exp_s["assets"])
    assert by_name["부채총계"] == D(exp_s["liab"])
    assert by_name["자본총계"] == D(exp_s["equityTotal"])
    assert by_name["지배기업의 소유주에게 귀속되는 자본"] == D(exp_s["equityParent"])
    assert by_name["비지배지분"] == D(exp_s["equityNci"])

    # Exact BS identity & Parent + NCI == Total Equity
    assert by_name["자산총계"] == by_name["부채총계"] + by_name["자본총계"]
    assert by_name["자본총계"] == by_name["지배기업의 소유주에게 귀속되는 자본"] + by_name["비지배지분"]
    assert by_name["당기순이익"] == by_name["지배기업소유주순이익"] + by_name["비지배지분순이익"]

    capex_cash_s = abs(by_name["유형자산의 취득"])
    fcf_cash_s = by_name["영업활동현금흐름"] - capex_cash_s
    assert capex_cash_s == D(exp_s["capexCash"])
    assert fcf_cash_s == D(exp_s["fcfCash"])

    # 2. Apple FY2024 SEC EDGAR 10-K (USD base units, cash CAPEX != non-cash CAPEX)
    a = fx["appleSecFy2024"]
    gaap = a["companyfacts"]["facts"]["us-gaap"]
    exp_a = a["expected"]
    assets_a = D(gaap["Assets"]["units"]["USD"][0]["val"])
    liab_a = D(gaap["Liabilities"]["units"]["USD"][0]["val"])
    eq_a = D(gaap["StockholdersEquity"]["units"]["USD"][0]["val"])
    ocf_a = D(gaap["NetCashProvidedByUsedInOperatingActivities"]["units"]["USD"][0]["val"])
    capex_cash_a = D(gaap["PaymentsToAcquirePropertyPlantAndEquipment"]["units"]["USD"][0]["val"])
    capex_noncash_a = D(gaap["CapitalExpendituresIncurredButNotYetPaid"]["units"]["USD"][0]["val"])

    assert assets_a == liab_a + eq_a
    assert capex_cash_a == D(exp_a["capexCash"])
    assert capex_noncash_a == D(exp_a["capexNonCash"])
    assert ocf_a - capex_cash_a == D(exp_a["fcfCash"])

    # 3. Standalone Q2 (YTD_Q2 - Q1) and TTM (FY_prior + YTD_curr - YTD_prior)
    q = fx["quarterlyYtdTtmCase"]
    for k in ("rev", "op", "net", "ocf", "capexCash"):
        q2_calc = D(q["ytdQ2_2025"][k]) - D(q["q1_2025"][k])
        assert q2_calc == D(q["expectedQ2_2025"][k]), f"Q2 mismatch on {k}"
        ttm_calc = D(q["fy2024"][k]) + D(q["ytdQ2_2025"][k]) - D(q["ytdQ2_2024"][k])
        assert ttm_calc == D(q["expectedTtmQ2_2025"][k]), f"TTM mismatch on {k}"

    assert D(q["expectedQ2_2025"]["ocf"]) - D(q["expectedQ2_2025"]["capexCash"]) == D(q["expectedQ2_2025"]["fcfCash"])
    assert D(q["expectedTtmQ2_2025"]["ocf"]) - D(q["expectedTtmQ2_2025"]["capexCash"]) == D(q["expectedTtmQ2_2025"]["fcfCash"])

    print("V70.1 Python 50-digit Decimal global accounting normalization verification PASS: DART K-IFRS, SEC US-GAAP, Q/YTD/TTM exact match.")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--verify", action="store_true", required=True)
    args = ap.parse_args()
    if args.verify:
        verify_fixture(Path("tests/fixtures/v701-accounting-normalization-golden.json"))


if __name__ == "__main__":
    main()
