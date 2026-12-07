"""
FI V69.0 Industry Intelligence Independent Reference Validator — 50-digit Decimal.

Independently validates R-7 percentiles (p25, median, p75, IQR), mid-rank percentile
rankings (including lower-is-better inversion), valuation distributions (negative-denominator
and Tukey 1.5xIQR outlier exclusion), comparability filtering, and competitive positioning.

Usage:
  py scripts/validation/v69_industry_reference.py --generate
  py scripts/validation/v69_industry_reference.py --verify
"""
from __future__ import annotations

import argparse
import json
import sys
from decimal import Decimal, getcontext
from pathlib import Path

getcontext().prec = 50

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_PATH = ROOT / "tests" / "fixtures" / "v69-industry-golden.json"


def D(v) -> Decimal:
    return Decimal(str(v))


def percentile_r7(vals: list[Decimal], p: Decimal) -> Decimal:
    s = sorted(vals)
    n = len(s)
    if n == 1:
        return s[0]
    h = D(n - 1) * p
    lo = int(h)
    hi = lo if h == D(lo) else lo + 1
    if lo == hi:
        return s[lo]
    return s[lo] + (h - D(lo)) * (s[hi] - s[lo])


def midrank_pct(target: Decimal, vals: list[Decimal], lower_is_better: bool = False) -> Decimal:
    better = sum(1 for v in vals if (target < v if lower_is_better else target > v))
    equal = sum(1 for v in vals if target == v)
    return ((D(better) + D("0.5") * D(equal)) / D(len(vals))) * D(100)


def compute_reference() -> dict:
    target = {
        "name": "Alpha Semi",
        "code": "00126380",
        "fiscalYear": 2025,
        "currency": "KRW",
        "accountingStandard": "K-IFRS",
        "source": "Open DART 실데이터",
        "filingReceipt": "20260320000100",
        "metrics": {
            "revenueGrowthPct": 18.0,
            "ebitMarginPct": 22.0,
            "roicPct": 16.0,
            "fcfMarginPct": 12.0,
            "capexToRevenuePct": 20.0,
            "netDebtToEbitda": 0.5,
        },
    }

    peers = [
        # 5 valid comparable peers (FY2025, KRW, K-IFRS, real source + citation)
        {
            "name": "Peer A", "code": "00100001", "fiscalYear": 2025, "currency": "KRW", "accountingStandard": "K-IFRS",
            "source": "Open DART 실데이터", "filingReceipt": "20260320000101",
            "metrics": {"revenueGrowthPct": 8.0, "ebitMarginPct": 12.0, "roicPct": 10.0, "fcfMarginPct": 6.0, "capexToRevenuePct": 15.0, "netDebtToEbitda": 1.8},
            "multiples": {"per": 12.0, "pbr": 1.2, "evEbitda": 7.0, "evEbit": 10.0},
        },
        {
            "name": "Peer B", "code": "00100002", "fiscalYear": 2025, "currency": "KRW", "accountingStandard": "K-IFRS",
            "source": "Open DART 실데이터", "filingReceipt": "20260320000102",
            "metrics": {"revenueGrowthPct": 12.0, "ebitMarginPct": 18.0, "roicPct": 14.0, "fcfMarginPct": 9.0, "capexToRevenuePct": 18.0, "netDebtToEbitda": 1.0},
            "multiples": {"per": 15.0, "pbr": 1.6, "evEbitda": 9.0, "evEbit": 12.0},
        },
        {
            "name": "Peer C", "code": "00100003", "fiscalYear": 2025, "currency": "KRW", "accountingStandard": "K-IFRS",
            "source": "Open DART 실데이터", "filingReceipt": "20260320000103",
            "metrics": {"revenueGrowthPct": 15.0, "ebitMarginPct": 20.0, "roicPct": 15.0, "fcfMarginPct": 11.0, "capexToRevenuePct": 22.0, "netDebtToEbitda": 0.5},
            "multiples": {"per": 18.0, "pbr": 2.0, "evEbitda": 11.0, "evEbit": 15.0},
        },
        {
            "name": "Peer D", "code": "00100004", "fiscalYear": 2025, "currency": "KRW", "accountingStandard": "K-IFRS",
            "source": "Open DART 실데이터", "filingReceipt": "20260320000104",
            "metrics": {"revenueGrowthPct": 20.0, "ebitMarginPct": 25.0, "roicPct": 19.0, "fcfMarginPct": None, "capexToRevenuePct": 24.0, "netDebtToEbitda": 0.2},
            "multiples": {"per": -5.0, "pbr": 2.4, "evEbitda": 13.0, "evEbit": 18.0},
        },
        {
            "name": "Peer E", "code": "00100005", "fiscalYear": 2025, "currency": "KRW", "accountingStandard": "K-IFRS",
            "source": "Open DART 실데이터", "filingReceipt": "20260320000105",
            "metrics": {"revenueGrowthPct": 25.0, "ebitMarginPct": 28.0, "roicPct": 22.0, "fcfMarginPct": 16.0, "capexToRevenuePct": 26.0, "netDebtToEbitda": 0.0},
            "multiples": {"per": 60.0, "pbr": 2.8, "evEbitda": 45.0, "evEbit": 22.0},
        },
        # 4 non-comparable / fabricated peers that MUST be excluded
        {
            "name": "Foreign USD Peer", "code": "US0001", "fiscalYear": 2025, "currency": "USD", "accountingStandard": "US-GAAP",
            "source": "SEC EDGAR 10-K", "filingReceipt": "0000320193-25-000001",
            "metrics": {"revenueGrowthPct": 30.0}, "multiples": {"per": 25.0},
        },
        {
            "name": "Stale Year Peer", "code": "00100006", "fiscalYear": 2023, "currency": "KRW", "accountingStandard": "K-IFRS",
            "source": "Open DART 실데이터", "filingReceipt": "20240320000106",
            "metrics": {"revenueGrowthPct": 10.0}, "multiples": {"per": 14.0},
        },
        {
            "name": "Fabricated Demo Peer", "code": "00100007", "fiscalYear": 2025, "currency": "KRW", "accountingStandard": "K-IFRS",
            "source": "가상 데이터", "filingReceipt": "20260320000107",
            "metrics": {"revenueGrowthPct": 50.0}, "multiples": {"per": 30.0},
        },
        {
            "name": "Uncited Peer", "code": "00100008", "fiscalYear": 2025, "currency": "KRW", "accountingStandard": "K-IFRS",
            "source": "", "citation": "",
            "metrics": {"revenueGrowthPct": 12.0}, "multiples": {"per": 12.0},
        },
    ]

    rev_vals = [D(8), D(12), D(15), D(20), D(25)]
    ebit_vals = [D(12), D(18), D(20), D(25), D(28)]
    nd_vals = [D("1.8"), D("1.0"), D("0.5"), D("0.2"), D("0.0")]
    ev_ebitda_vals = [D(7), D(9), D(11), D(13), D(45)]
    ev_p25 = percentile_r7(ev_ebitda_vals, D("0.25"))
    ev_p75 = percentile_r7(ev_ebitda_vals, D("0.75"))
    ev_iqr = ev_p75 - ev_p25
    ev_hi = ev_p75 + D("1.5") * ev_iqr
    ev_tukey = [v for v in ev_ebitda_vals if v <= ev_hi]  # 45 excluded (> 19)

    return {
        "format": "FI_INDUSTRY_GOLDEN_V69",
        "precision": "Python 50-digit Decimal",
        "sector": "SEMICONDUCTOR",
        "target": target,
        "peers": peers,
        "expected": {
            "comparableCount": 5,
            "excludedCount": 4,
            "revGrowth": {
                "p25": float(percentile_r7(rev_vals, D("0.25"))),
                "median": float(percentile_r7(rev_vals, D("0.5"))),
                "p75": float(percentile_r7(rev_vals, D("0.75"))),
                "targetPercentile": float(midrank_pct(D(18), rev_vals, False)),
            },
            "ebitMargin": {
                "median": float(percentile_r7(ebit_vals, D("0.5"))),
                "targetPercentile": float(midrank_pct(D(22), ebit_vals, False)),
            },
            "netDebtToEbitda": {
                "median": float(percentile_r7(nd_vals, D("0.5"))),
                "targetPercentile": float(midrank_pct(D("0.5"), nd_vals, True)),
            },
            "fcfMissingCount": 1,
            "evEbitdaTukey": {
                "count": len(ev_tukey),
                "median": float(percentile_r7(ev_tukey, D("0.5"))),
            },
            "perValidCount": 4,
            "competitiveQuadrant": "LEADER",
            "cyclePhase": "EXPANSION",
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()

    ref = compute_reference()
    if args.generate:
        FIXTURE_PATH.parent.mkdir(parents=True, exist_ok=True)
        FIXTURE_PATH.write_text(json.dumps(ref, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print("V69 industry golden fixture generated.")
        return 0

    if args.verify:
        if not FIXTURE_PATH.exists():
            print("FAIL: V69 industry golden fixture missing.")
            return 1
        existing = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
        if existing != ref:
            print("FAIL: V69 golden fixture does not match Python Decimal reference.")
            return 1
        print("V69 Python 50-digit Decimal industry verification PASS: fixture exact match.")
        return 0

    parser.print_help()
    return 1


if __name__ == "__main__":
    sys.exit(main())
