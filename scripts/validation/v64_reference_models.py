#!/usr/bin/env python3
"""
FI V64 Financial Model Validation — Independent 50-digit Decimal Reference & Live-Formula Excel Generator.

Uses only Python 3 standard library modules (decimal, json, math, pathlib, zipfile, xml.etree.ElementTree).
Strictly separates Audited Public Filing Facts from Valuation Scenario Assumptions.
"""

from __future__ import annotations

import argparse
import datetime as _dt
from decimal import Decimal, getcontext
import json
import math
from pathlib import Path
import sys
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape as _xml_escape
import zipfile

getcontext().prec = 50

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_PATH = ROOT / "tests" / "fixtures" / "v64-public-filings-validation.json"
WORKBOOK_PATH = ROOT / "docs" / "validation" / "FI_V64_Reference_Workbook.xlsx"


def D(val: int | float | str) -> Decimal:
    return Decimal(str(val))


def F(val: Decimal | None) -> float | None:
    return None if val is None else float(val)


def linear_quantile(sorted_vals: list[Decimal], p: Decimal) -> Decimal | None:
    if not sorted_vals:
        return None
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    pos = D(len(sorted_vals) - 1) * p
    lo = int(pos)
    hi = min(len(sorted_vals) - 1, lo + 1)
    frac = pos - D(lo)
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * frac


# ---------------------------------------------------------------------------
# 1. VERBATIM AUDITED PUBLIC FILING DATA (DO NOT MODIFY NUMBERS)
# ---------------------------------------------------------------------------
FILINGS: dict[str, dict] = {
    "samsung": {
        "name": "삼성전자 (Samsung Electronics Co., Ltd.)",
        "ticker": "005930.KS",
        "corpCode": "00126380",
        "sector": "nonfinancial",
        "fs": "CFS",
        "currency": "KRW",
        "unitMultiplier": 1_000_000,  # Original statement in KRW millions
        "bsnsYear": "2025",
        "rceptNo": "20260212000001",
        "rceptDateNote": "Audit report date 2026-02-12 (synthetic 14-digit suffix for local DART-shape validation)",
        "source": "Audited K-IFRS Consolidated FS FY2025/FY2024 (KPMG Samjong, 2026-02-12)",
        "urls": [
            "https://images.samsung.com/is/content/samsung/assets/global/ir/docs/2025_con_quarter04_all.pdf",
            "https://images.samsung.com/is/content/samsung/assets/global/ir/docs/2025_con_quarter04_cf.pdf",
        ],
        "current_millions": {
            "assets": 566_942_110,
            "liab": 130_621_773,
            "equity": 436_320_337,
            "parentEquity": 424_313_255,
            "nciEquity": 12_007_082,
            "ca": 247_684_612,
            "cl": 106_411_348,
            "ncl": 24_210_425,
            "cash": 57_856_378,
            "stFinInst": 67_965_021,
            "inv": 52_636_828,
            "ar": 51_127_642,
            "ppeBs": 215_304_784,
            "re": 402_135_600,
            "stBorrowings": 17_574_980,
            "currPortionLtDebt": 1_177_508,
            "debentures": 7_134,
            "ltBorrowings": 6_479_517,
            "rev": 333_605_938,
            "cogs": 202_235_513,
            "gp": 131_370_425,
            "sga": 87_769_374,
            "op": 43_601_051,
            "net": 45_206_805,
            "parentNet": 44_260_956,
            "nciNet": 945_849,
            "ocf": 85_315_148,
            "icf": -68_512_206,
            "fcf": -13_478_040,
            "ppe": -47_522_179,
            "intangible": -4_630_970,
        },
        "prior_millions": {
            "assets": 514_531_948,
            "liab": 112_339_878,
            "equity": 402_192_070,
            "parentEquity": 391_687_603,
            "nciEquity": 10_504_467,
            "ca": 227_062_266,
            "cl": 93_326_299,
            "ncl": 19_013_579,
            "cash": 53_705_579,
            "inv": 51_754_865,
            "ar": 43_623_073,
            "ppeBs": 205_945_209,
            "re": 370_513_188,
            "rev": 300_870_903,
            "cogs": 186_562_268,
            "gp": 114_308_635,
            "sga": 81_582_674,
            "op": 32_725_961,
            "net": 34_451_351,
            "parentNet": 33_621_363,
            "nciNet": 829_988,
            "ocf": 72_982_621,
            "icf": -85_381_702,
            "fcf": -7_797_243,
            "ppe": -51_406_355,
            "intangible": -2_335_284,
        },
    },
    "apple": {
        "name": "Apple Inc.",
        "ticker": "AAPL",
        "cik": "0000320193",
        "sector": "nonfinancial",
        "fs": "CFS",
        "currency": "USD",
        "unitMultiplier": 1,
        "bsnsYear": "2024",
        "source": "SEC EDGAR 10-K XBRL companyfacts FY2024 (2024-09-28), FY2023 (2023-09-30), FY2022 (2022-09-24)",
        "accessions": [
            "0000320193-26-000026",
            "0000320193-25-000079",
            "0000320193-24-000123",
            "0000320193-23-000106",
        ],
        "current": {
            "assets": 364_980_000_000,
            "liab": 308_030_000_000,
            "equity": 56_950_000_000,
            "ca": 152_987_000_000,
            "cl": 176_392_000_000,
            "ncl": 85_750_000_000,  # LongTermDebtNoncurrent
            "totalLongTermDebt": 96_662_000_000,
            "currPortionLtDebt": 10_912_000_000,  # 96,662M - 85,750M
            "cash": 29_943_000_000,
            "inv": 7_286_000_000,
            "ar": 33_410_000_000,
            "ppeBs": 45_680_000_000,
            "re": -19_154_000_000,
            "rev": 391_035_000_000,
            "cogs": 210_352_000_000,
            "gp": 180_683_000_000,
            "sga": 26_097_000_000,
            "op": 123_216_000_000,
            "net": 93_736_000_000,
            "da": 11_445_000_000,
            "ocf": 118_254_000_000,
            "icf": 2_935_000_000,
            "fcf": -121_983_000_000,
            "ppe": -9_447_000_000,
            "shares": 15_116_786_000,
        },
        "prior": {
            "assets": 352_583_000_000,
            "liab": 290_437_000_000,
            "equity": 62_146_000_000,
            "ca": 143_566_000_000,
            "cl": 145_308_000_000,
            "ncl": 95_281_000_000,
            "totalLongTermDebt": 105_103_000_000,
            "currPortionLtDebt": 9_822_000_000,
            "cash": 29_965_000_000,
            "inv": 6_331_000_000,
            "ar": 29_508_000_000,
            "ppeBs": 43_715_000_000,
            "re": -214_000_000,
            "rev": 383_285_000_000,
            "cogs": 214_137_000_000,
            "gp": 169_148_000_000,
            "sga": 24_932_000_000,
            "op": 114_301_000_000,
            "net": 96_995_000_000,
            "da": 11_519_000_000,
            "ocf": 110_543_000_000,
            "icf": 3_705_000_000,
            "fcf": -108_488_000_000,
            "ppe": -10_959_000_000,
            "shares": 15_550_061_000,
        },
        "prior2": {"assets": 352_755_000_000},
    },
    "microsoft": {
        "name": "Microsoft Corporation",
        "ticker": "MSFT",
        "cik": "0000789019",
        "sector": "nonfinancial",
        "fs": "CFS",
        "currency": "USD",
        "unitMultiplier": 1,
        "bsnsYear": "2024",
        "source": "SEC EDGAR 10-K XBRL companyfacts FY2024 (2024-06-30), FY2023 (2023-06-30), FY2022 (2022-06-30)",
        "accessions": [
            "0001193125-26-323660",
            "0000950170-25-100235",
            "0000950170-24-087843",
            "0000950170-23-035122",
        ],
        "current": {
            "assets": 512_163_000_000,
            "liab": 243_686_000_000,
            "equity": 268_477_000_000,
            "ca": 159_734_000_000,
            "cl": 125_286_000_000,
            "ncl": 42_688_000_000,  # LongTermDebtNoncurrent
            "totalLongTermDebt": 44_937_000_000,
            "cash": 18_315_000_000,
            "inv": 1_246_000_000,
            "ar": 56_924_000_000,
            "ppeBs": 135_591_000_000,
            "re": 173_144_000_000,
            "rev": 245_122_000_000,
            "cogs": 74_114_000_000,
            "gp": 171_008_000_000,
            "op": 109_433_000_000,
            "net": 88_136_000_000,
            "interest": 2_935_000_000,
            "ocf": 118_548_000_000,
            "icf": -96_970_000_000,
            "fcf": -37_757_000_000,
            "ppe": -44_477_000_000,
            "shares": 7_434_000_000,
        },
        "prior": {
            "assets": 411_976_000_000,
            "liab": 205_753_000_000,
            "equity": 206_223_000_000,
            "ca": 184_257_000_000,
            "cl": 104_149_000_000,
            "ncl": 41_990_000_000,
            "totalLongTermDebt": 47_237_000_000,
            "cash": 34_704_000_000,
            "inv": 2_500_000_000,
            "ar": 48_688_000_000,
            "ppeBs": 95_641_000_000,
            "re": 118_848_000_000,
            "rev": 211_915_000_000,
            "cogs": 65_863_000_000,
            "gp": 146_052_000_000,
            "op": 88_523_000_000,
            "net": 72_361_000_000,
            "interest": 1_968_000_000,
            "ocf": 87_582_000_000,
            "icf": -22_680_000_000,
            "fcf": -43_935_000_000,
            "ppe": -28_107_000_000,
            "shares": 7_432_000_000,
        },
        "prior2": {"assets": 364_840_000_000},
    },
    "alphabet": {
        "name": "Alphabet Inc.",
        "ticker": "GOOGL",
        "cik": "0001652044",
        "sector": "nonfinancial",
        "fs": "CFS",
        "currency": "USD",
        "unitMultiplier": 1,
        "bsnsYear": "2024",
        "source": "SEC EDGAR 10-K XBRL companyfacts FY2024 (2024-12-31)",
        "accessions": ["0001652044-26-000018", "0001652044-25-000014"],
        "current": {
            "assets": 450_256_000_000,
            "liab": 125_172_000_000,
            "equity": 325_084_000_000,
            "ca": 163_711_000_000,
            "cl": 89_122_000_000,
            "ncl": 10_883_000_000,
            "totalLongTermDebt": 12_000_000_000,
            "cash": 23_466_000_000,
            "rev": 350_018_000_000,
            "op": 112_390_000_000,
            "net": 100_118_000_000,
            "ocf": 125_299_000_000,
            "ppe": -52_535_000_000,
            "shares": 12_211_000_000,
        },
    },
    "jpmorgan": {
        "name": "JPMorgan Chase & Co.",
        "ticker": "JPM",
        "cik": "0000019617",
        "sector": "financial",
        "fs": "CFS",
        "currency": "USD",
        "unitMultiplier": 1,
        "bsnsYear": "2024",
        "source": "SEC EDGAR 10-K XBRL companyfacts FY2024 (2024-12-31), FY2023 (2023-12-31)",
        "accessions": ["0001628280-26-008131", "0000019617-25-000270"],
        "current": {
            "assets": 4_002_814_000_000,
            "liab": 3_658_056_000_000,
            "equity": 344_758_000_000,
            "rev": 177_556_000_000,
            "net": 58_471_000_000,
            "ocf": -42_012_000_000,
            "shares": 2_797_600_000,
        },
        "prior": {
            "assets": 3_875_393_000_000,
            "liab": 3_547_515_000_000,
            "equity": 327_878_000_000,
            "rev": 158_104_000_000,
            "net": 49_552_000_000,
            "ocf": 12_974_000_000,
            "shares": 2_876_600_000,
        },
    },
}


# ---------------------------------------------------------------------------
# 2. SCENARIO ASSUMPTIONS (EXPLICITLY SEPARATED FROM FILING FACTS)
# ---------------------------------------------------------------------------
SCENARIOS = {
    "samsungValuation": {
        "note": "Illustrative valuation assumptions anchored to Samsung FY2025 audited revenue/margin/debt/cash/NCI; NOT market price targets.",
        "growth": 6.0,
        "margin": 13.069626713959092,  # 43,601,051 / 333,605,938 * 100
        "tax": 22.0,
        "da": 12.0,
        "capex": 15.0,
        "nwc": 3.0,
        "rf": 3.2,
        "erp": 5.5,
        "beta": 1.05,
        "kd": 4.0,
        "dw": 10.0,
        "tg": 2.0,
        # Bridge inputs in FI 1e8 KRW (억원) derived from audited FY2025 BS:
        # debt = (17,574,980 + 1,177,508 + 7,134 + 6,479,517) * 1e6 / 1e8 = 252,391.39 억원
        # nonop = (57,856,378 + 67,965,021) * 1e6 / 1e8 = 1,258,213.99 억원
        # claims = 12,007,082 * 1e6 / 1e8 = 120,070.82 억원
        "debt": 252391.39,
        "nonop": 1258213.99,
        "claims": 120070.82,
        "shares": 5_969_782_550,
        "price": 60_000.0,
        "exitMultiple": 8.0,
        "fcfeInterestExpense": 10095.6556,  # 252,391.39 * 4.0%
        "fcfeNetBorrowing": 0.0,
        "reverseTargetGrowthPct": 8.0,
        "altmanPublicMveMillions": 400_000_000,
    },
    "appleValuation": {
        "note": "Illustrative DCF & Hamada Beta scenario on Apple FY2024 USD 10-K revenue/op; FI internal unit scales rev by 1e8.",
        "growth": 6.5,
        "margin": 31.510222870075567,  # 123,216 / 391,035 * 100
        "tax": 24.0,  # Effective FY24 tax 29,749 / (93,736 + 29,749) ~ 24.09%
        "da": 2.9268479803598143,  # 11,445 / 391,035 * 100
        "capex": 2.415896275269477,  # 9,447 / 391,035 * 100
        "nwc": 1.0,
        "rf": 4.2,
        "erp": 5.0,
        "beta": 1.20,
        "kd": 3.5,
        "dw": 4.0,
        "tg": 2.5,
        "debt": 966.62,   # $96,662M / 100M
        "nonop": 299.43,  # $29,943M / 100M
        "claims": 0.0,
        "shares": 15_116_786_000,
        "price": 225.0,
        "fcfeNetBorrowing": 0.0,
        "hamadaPeer": {"leveredBeta": 1.20, "debtToEquity": 0.03, "taxRate": 24.0, "targetDebtWeight": 4.0, "targetTaxRate": 24.0},
        "altmanPublicMveDollars": 3_400_000_000_000,
    },
    "techComps": {
        "note": "Real FY2024 fundamentals (USD billions) + illustrative snapshot market caps for relative multiple validation.",
        "currency": "USD",
        "target": {
            "name": "Microsoft Corporation",
            "currency": "USD",
            "netIncome": 88.136,
            "bookEquity": 268.477,
            "ebit": 109.433,
            "ebitda": 131.733,  # scenario D&A 22.3B proxy for EV/EBITDA peer test
            "debt": 44.937,
            "nonop": 18.315,
            "claims": 0.0,
            "shares": 7_434_000_000,
        },
        "peers": [
            {
                "name": "Apple Inc.",
                "currency": "USD",
                "marketCap": 3400.0,
                "netIncome": 93.736,
                "bookEquity": 56.950,
                "ebit": 123.216,
                "da": 11.445,
                "debt": 96.662,
                "nonop": 29.943,
                "claims": 0.0,
            },
            {
                "name": "Alphabet Inc.",
                "currency": "USD",
                "marketCap": 2200.0,
                "netIncome": 100.118,
                "bookEquity": 325.084,
                "ebit": 112.390,
                "da": 15.311,  # scenario D&A proxy; audited EBIT/NI/Eq/Debt/Cash
                "debt": 12.000,
                "nonop": 23.466,
                "claims": 0.0,
            },
            {
                "name": "Microsoft Corp (Peer View)",
                "currency": "USD",
                "marketCap": 3100.0,
                "netIncome": 88.136,
                "bookEquity": 268.477,
                "ebit": 109.433,
                "da": 22.300,
                "debt": 44.937,
                "nonop": 18.315,
                "claims": 0.0,
            },
            {
                "name": "Samsung Electronics (Wrong Currency Guard)",
                "currency": "KRW",
                "marketCap": 400000.0,
                "netIncome": 45206.805,
                "bookEquity": 436320.337,
                "ebit": 43601.051,
                "da": 40000.0,
                "debt": 25239.139,
                "nonop": 125821.399,
                "claims": 12007.082,
            },
            {
                "name": "No-DA Tech Peer (Non-Imputation Guard)",
                "currency": "USD",
                "marketCap": 500.0,
                "netIncome": 20.0,
                "bookEquity": 80.0,
                "ebit": 25.0,
                "debt": 5.0,
                "nonop": 10.0,
                "claims": 0.0,
            },
        ],
    },
    "jpmFinancial": {
        "note": "JPM FY2024 USD 10-K Book Equity & Net Income (USD billions) with illustrative Ke/g/PBR multiple.",
        "pbr": {"method": "pbr", "base": 344.758, "multiple": 1.80},
        "ddm": {"method": "ddm", "base": 20.0, "ke": 9.5, "g": 4.0},
    },
}


# ---------------------------------------------------------------------------
# 3. 50-DIGIT DECIMAL REFERENCE CALCULATIONS
# ---------------------------------------------------------------------------
def compute_ratios_and_advanced(cur: dict, prev: dict, mult: int = 1) -> tuple[dict, dict]:
    c = {k: D(v) * D(mult) for k, v in cur.items()}
    p = {k: D(v) * D(mult) for k, v in prev.items()}

    def ratio(a: Decimal | None, b: Decimal | None) -> Decimal | None:
        if a is None or b is None or b <= 0:
            return None
        return (a / b) * D(100)

    def avg(a: Decimal | None, b: Decimal | None) -> Decimal | None:
        if a is None or b is None:
            return None
        return (a + b) / D(2)

    avg_assets = avg(c.get("assets"), p.get("assets"))
    avg_eq = avg(c.get("equity"), p.get("equity"))
    rev = c.get("rev")
    op = c.get("op")
    net = c.get("net")
    liab = c.get("liab")
    eq = c.get("equity")
    ca = c.get("ca")
    cl = c.get("cl")
    ocf = c.get("ocf")
    pr_rev = p.get("rev")

    bs_diff = c["assets"] - c["liab"] - c["equity"]
    basic = {
        "bsIdentityDiff": F(bs_diff),
        "ROE": F(ratio(net, avg_eq)),
        "ROA": F(ratio(net, avg_assets)),
        "영업이익률": F(ratio(op, rev)),
        "순이익률": F(ratio(net, rev)),
        "부채비율": F(ratio(liab, eq)),
        "유동비율": F(ratio(ca, cl)),
        "매출액 증가율": F(ratio(rev - pr_rev if (rev is not None and pr_rev is not None) else None, pr_rev)),
        "영업현금흐름률": F(ratio(ocf, rev)),
    }

    margin = ratio(net, rev)
    turn = (rev / avg_assets) if (rev is not None and avg_assets is not None and avg_assets > 0) else None
    mult_dp = (avg_assets / avg_eq) if (avg_assets is not None and avg_eq is not None and avg_eq > 0) else None
    roe_dp = (margin * turn * mult_dp) if (margin is not None and turn is not None and mult_dp is not None) else None
    inv = c.get("inv")
    cash = c.get("cash")
    interest = c.get("interest")
    ppe = c.get("ppe")
    intang = c.get("intangible")

    adv = {
        "margin": F(margin),
        "turn": F(turn),
        "mult": F(mult_dp),
        "roe": F(roe_dp),
        "conversion": F(ratio(ocf, net)),
        "accrual": F(ratio(net - ocf if (net is not None and ocf is not None) else None, avg_assets)),
        "quick": F(ratio(ca - inv, cl)) if (ca is not None and inv is not None and inv >= 0 and ca >= inv) else None,
        "cashRatio": F(ratio(cash, cl)),
        "liabRatio": F(ratio(liab, c.get("assets"))),
        "coverage": F(op / interest) if (op is not None and interest is not None and interest > 0) else None,
        "ocfLiab": F(ratio(ocf, cl)),
        "nwc": F(ca - cl) if (ca is not None and cl is not None) else None,
        "freeCash": F(ocf - abs(ppe) - abs(intang)) if (ocf is not None and ppe is not None and intang is not None) else None,
    }
    return basic, adv


def compute_piotroski(cur: dict, prev: dict, prev2: dict | None, mult: int = 1, include_shares: bool = True) -> dict:
    c = {k: D(v) * D(mult if k != "shares" else 1) for k, v in cur.items()}
    p = {k: D(v) * D(mult if k != "shares" else 1) for k, v in prev.items()}
    p2a = D(prev2["assets"]) * D(mult) if (prev2 and "assets" in prev2) else None

    def div(a: Decimal | None, b: Decimal | None) -> Decimal | None:
        return (a / b) if (a is not None and b is not None and b > 0) else None

    roa_cur = div(c.get("net"), p.get("assets"))
    roa_prev = div(p.get("net"), p2a)
    cfo_cur = div(c.get("ocf"), p.get("assets"))
    lev_cur = div(c.get("ncl"), c.get("assets"))
    lev_prev = div(p.get("ncl"), p.get("assets"))
    liq_cur = div(c.get("ca"), c.get("cl"))
    liq_prev = div(p.get("ca"), p.get("cl"))
    gm_cur = div(c.get("gp"), c.get("rev"))
    gm_prev = div(p.get("gp"), p.get("rev"))
    turn_cur = div(c.get("rev"), p.get("assets"))
    turn_prev = div(p.get("rev"), p2a)
    sh_cur = c.get("shares") if include_shares else None
    sh_prev = p.get("shares") if include_shares else None

    sigs = {
        "F_ROA": (None if roa_cur is None else (1 if roa_cur > 0 else 0), roa_cur, None),
        "F_CFO": (None if cfo_cur is None else (1 if cfo_cur > 0 else 0), cfo_cur, None),
        "F_DROA": (None if (roa_cur is None or roa_prev is None) else (1 if roa_cur > roa_prev else 0), roa_cur, roa_prev),
        "F_ACCRUAL": (None if (cfo_cur is None or roa_cur is None) else (1 if cfo_cur > roa_cur else 0), cfo_cur, roa_cur),
        "F_DLEVER": (None if (lev_cur is None or lev_prev is None) else (1 if lev_cur < lev_prev else 0), lev_cur, lev_prev),
        "F_DLIQUID": (None if (liq_cur is None or liq_prev is None) else (1 if liq_cur > liq_prev else 0), liq_cur, liq_prev),
        "F_EQ_OFFER": (None if (sh_cur is None or sh_prev is None) else (1 if sh_cur <= sh_prev else 0), sh_cur, sh_prev),
        "F_DMARGIN": (None if (gm_cur is None or gm_prev is None) else (1 if gm_cur > gm_prev else 0), gm_cur, gm_prev),
        "F_DTURN": (None if (turn_cur is None or turn_prev is None) else (1 if turn_cur > turn_prev else 0), turn_cur, turn_prev),
    }
    avail = sum(1 for v, _, _ in sigs.values() if v is not None)
    score = sum(v for v, _, _ in sigs.values() if v is not None)
    return {
        "score": score,
        "available": avail,
        "missingCount": 9 - avail,
        "complete": avail == 9,
        "signals": {
            k: {
                "score": v[0],
                "current": F(v[1]),
                "prior": F(v[2]),
            }
            for k, v in sigs.items()
        },
    }


def compute_altman(acc: dict[str, int | float], mode: str) -> dict:
    models = {
        "public": ([D("1.2"), D("1.4"), D("3.3"), D("0.6"), D("1")], D("1.81"), D("2.99")),
        "private": ([D("0.717"), D("0.847"), D("3.107"), D("0.420"), D("0.998")], D("1.23"), D("2.90")),
        "general": ([D("6.56"), D("3.26"), D("6.72"), D("1.05")], D("1.1"), D("2.6")),
    }
    weights, low, high = models[mode]
    ta = D(acc["ta"])
    tl = D(acc["tl"])
    ca = D(acc["ca"])
    cl = D(acc["cl"])
    re = D(acc["re"])
    ebit = D(acc["ebit"])
    eq = D(acc["mve"] if mode == "public" else acc["eq"])
    sales = D(acc["sales"])
    ratios_full = [
        (ca - cl) / ta,
        re / ta,
        ebit / ta,
        eq / tl,
        sales / ta,
    ][: len(weights)]
    score = sum(r * w for r, w in zip(ratios_full, weights))
    zone = "부실 탐색 구간" if score < low else ("상대적 저위험 탐색 구간" if score > high else "회색 구간")
    return {
        "mode": mode,
        "ratios": [F(r) for r in ratios_full],
        "ratios4dp": [f"{float(r):.4f}" for r in ratios_full],
        "score": F(score),
        "score4dp": f"{float(score):.4f}",
        "zone": zone,
    }


def compute_beneish_cf(cur: dict, prev: dict) -> dict:
    # Accounts in raw dollars
    rev_c, rev_p = D(cur["rev"]), D(prev["rev"])
    ar_c, ar_p = D(cur["ar"]), D(prev["ar"])
    cogs_c, cogs_p = D(cur["cogs"]), D(prev["cogs"])
    ca_c, ca_p = D(cur["ca"]), D(prev["ca"])
    ppe_c, ppe_p = D(cur["ppeBs"]), D(prev["ppeBs"])
    ta_c, ta_p = D(cur["assets"]), D(prev["assets"])
    dep_c, dep_p = D(cur["da"]), D(prev["da"])
    sga_c, sga_p = D(cur["sga"]), D(prev["sga"])
    cl_c, cl_p = D(cur["cl"]), D(prev["cl"])
    ltd_c, ltd_p = D(cur["ncl"]), D(prev["ncl"])
    cont_c = D(cur["net"])
    ocf_c = D(cur["ocf"])

    dsri = (ar_c / rev_c) / (ar_p / rev_p)
    gmi = (D(1) - cogs_p / rev_p) / (D(1) - cogs_c / rev_c)
    aqi = (D(1) - (ca_c + ppe_c) / ta_c) / (D(1) - (ca_p + ppe_p) / ta_p)
    sgi = rev_c / rev_p
    depi = (dep_p / (dep_p + ppe_p)) / (dep_c / (dep_c + ppe_c))
    sgai = (sga_c / rev_c) / (sga_p / rev_p)
    lvgi = ((cl_c + ltd_c) / ta_c) / ((cl_p + ltd_p) / ta_p)
    tata = (cont_c - ocf_c) / ta_c

    vals = [dsri, gmi, aqi, sgi, depi, sgai, lvgi, tata]
    coefs = [D("0.920"), D("0.528"), D("0.404"), D("0.892"), D("0.115"), D("-0.172"), D("-0.327"), D("4.679")]
    score = D("-4.84") + sum(v * w for v, w in zip(vals, coefs))
    return {
        "mode": "cf",
        "names": ["DSRI", "GMI", "AQI", "SGI", "DEPI", "SGAI", "LVGI", "TATA"],
        "values": [F(v) for v in vals],
        "values4dp": [f"{float(v):.4f}" for v in vals],
        "score": F(score),
        "score4dp": f"{float(score):.4f}",
    }


def compute_dcf_fcff_fcfe(base_rev_raw: int, p: dict, exit_multiple: float | None = None, interest_exp: float | None = None, net_borrowing: float = 0.0) -> dict:
    rf, erp, beta = D(p["rf"]), D(p["erp"]), D(p["beta"])
    kd_in, dw, tax = D(p["kd"]), D(p["dw"]), D(p["tax"])
    growth, margin, da_r, capex_r, nwc_r = D(p["growth"]), D(p["margin"]), D(p["da"]), D(p["capex"]), D(p["nwc"])
    tg = D(p["tg"])

    ke = (rf + beta * erp) / D(100)
    kd_at = (kd_in / D(100)) * (D(1) - tax / D(100))
    w_d = dw / D(100)
    wacc = ke * (D(1) - w_d) + kd_at * w_d
    g = tg / D(100)

    rev = D(base_rev_raw) / D(100_000_000)  # FI internal 1e8 scaling
    tax_r = tax / D(100)
    forecast = []
    pv_fcff = D(0)
    pv_fcfe = D(0)
    int_val = D(interest_exp) if interest_exp is not None else (D(p["debt"]) * (kd_in / D(100)) if D(p["debt"]) > 0 else D(0))
    nb_val = D(net_borrowing)

    for i in range(1, 6):
        prev = rev
        rev = rev * (D(1) + growth / D(100))
        ebit = rev * margin / D(100)
        nopat = ebit * (D(1) - tax_r)
        da = rev * da_r / D(100)
        capex = rev * capex_r / D(100)
        nwc = (rev - prev) * nwc_r / D(100)
        fcff = nopat + da - capex - nwc
        pv = fcff / ((D(1) + wacc) ** i)
        pv_fcff += pv

        at_int = int_val * (D(1) - tax_r)
        fcfe = fcff - at_int + nb_val
        pve = fcfe / ((D(1) + ke) ** i)
        pv_fcfe += pve
        forecast.append({
            "year": i,
            "rev": F(rev),
            "ebit": F(ebit),
            "nopat": F(nopat),
            "da": F(da),
            "capex": F(capex),
            "nwc": F(nwc),
            "fcff": F(fcff),
            "pvFcff": F(pv),
            "fcfe": F(fcfe),
            "pvFcfe": F(pve),
        })

    fcff5 = D(forecast[4]["fcff"])
    # Recompute exact Decimal fcff5 from loop by keeping exact last values:
    rev_ex = D(base_rev_raw) / D(100_000_000)
    for _ in range(5):
        prev_ex = rev_ex
        rev_ex = rev_ex * (D(1) + growth / D(100))
        ebit5 = rev_ex * margin / D(100)
        nopat5 = ebit5 * (D(1) - tax_r)
        da5 = rev_ex * da_r / D(100)
        capex5 = rev_ex * capex_r / D(100)
        nwc5 = (rev_ex - prev_ex) * nwc_r / D(100)
        fcff5 = nopat5 + da5 - capex5 - nwc5
    fcfe5 = fcff5 - int_val * (D(1) - tax_r) + nb_val

    tv_gordon = (fcff5 * (D(1) + g) / (wacc - g)) / ((D(1) + wacc) ** 5)
    ev = pv_fcff + tv_gordon
    debt_d, nonop_d, claims_d = D(p["debt"]), D(p["nonop"]), D(p["claims"])
    equity = ev - debt_d + nonop_d - claims_d
    shares_d = D(p["shares"])
    price = (equity * D(100_000_000)) / shares_d

    tv_fcfe = (fcfe5 * (D(1) + g) / (ke - g)) / ((D(1) + ke) ** 5)
    fcfe_equity = pv_fcfe + tv_fcfe
    fcfe_price = (fcfe_equity * D(100_000_000)) / shares_d

    out = {
        "wacc": F(wacc),
        "ke": F(ke),
        "kdAfterTax": F(kd_at),
        "pvExplicit": F(pv_fcff),
        "pvTerminal": F(tv_gordon),
        "ev": F(ev),
        "equity": F(equity),
        "price": F(price),
        "forecast": forecast,
        "fcfe": {
            "interestAnnual": F(int_val),
            "netBorrowingAnnual": F(nb_val),
            "pvExplicit": F(pv_fcfe),
            "pvTerminal": F(tv_fcfe),
            "equity": F(fcfe_equity),
            "price": F(fcfe_price),
        },
    }

    if exit_multiple is not None:
        m_ex = D(exit_multiple)
        ebitda5 = ebit5 + da5
        tv_exit_undisc = ebitda5 * m_ex
        tv_exit_pv = tv_exit_undisc / ((D(1) + wacc) ** 5)
        ev_exit = pv_fcff + tv_exit_pv
        eq_exit = ev_exit - debt_d + nonop_d - claims_d
        price_exit = (eq_exit * D(100_000_000)) / shares_d
        implied_g = (tv_exit_undisc * wacc - fcff5) / (tv_exit_undisc + fcff5)
        out["exitValuation"] = {
            "exitMultiple": exit_multiple,
            "terminalEbitda": F(ebitda5),
            "tvUndiscounted": F(tv_exit_undisc),
            "tvPv": F(tv_exit_pv),
            "ev": F(ev_exit),
            "equity": F(eq_exit),
            "price": F(price_exit),
            "impliedPerpetualGrowth": F(implied_g),
        }
    return out


def compute_hamada(h: dict) -> dict:
    bl = D(h["leveredBeta"])
    de = D(h["debtToEquity"])
    t = D(h["taxRate"]) / D(100)
    bu = bl / (D(1) + (D(1) - t) * de)
    wd = D(h["targetDebtWeight"]) / D(100)
    de_t = wd / (D(1) - wd)
    tt = D(h["targetTaxRate"]) / D(100)
    bl_new = bu * (D(1) + (D(1) - tt) * de_t)
    bl_blume = (D(2) / D(3)) * bl_new + (D(1) / D(3))
    return {
        "unleveredBeta": F(bu),
        "releveredBeta": F(bl_new),
        "blumeBeta": F(bl_blume),
    }


def compute_comps(cfg: dict) -> dict:
    target = cfg["target"]
    valid_usd = [p for p in cfg["peers"] if p["currency"] == cfg["currency"]]
    per_vals = sorted(D(p["marketCap"]) / D(p["netIncome"]) for p in valid_usd)
    pbr_vals = sorted(D(p["marketCap"]) / D(p["bookEquity"]) for p in valid_usd)
    ev_peers = [p for p in valid_usd if "da" in p]
    ev_ebitda_vals = sorted(
        (D(p["marketCap"]) + D(p["debt"]) - D(p["nonop"]) + D(p["claims"])) / (D(p["ebit"]) + D(p["da"]))
        for p in ev_peers
    )
    ev_ebit_vals = sorted(
        (D(p["marketCap"]) + D(p["debt"]) - D(p["nonop"]) + D(p["claims"])) / D(p["ebit"])
        for p in valid_usd
    )

    def band(vals: list[Decimal], metric_val: Decimal, is_ev: bool) -> dict:
        p25 = linear_quantile(vals, D("0.25"))
        med = linear_quantile(vals, D("0.50"))
        p75 = linear_quantile(vals, D("0.75"))
        sh = D(target["shares"])
        res = {}
        for k, m in [("low", p25), ("mid", med), ("high", p75)]:
            eq = m * metric_val
            if is_ev:
                eq = eq - D(target["debt"]) + D(target["nonop"]) - D(target["claims"])
            res[k] = {"multiple": F(m), "equity": F(eq), "price": F((eq * D(100_000_000)) / sh)}
        return {"validCount": len(vals), "p25": F(p25), "median": F(med), "p75": F(p75), "band": res}

    return {
        "PER": band(per_vals, D(target["netIncome"]), False),
        "PBR": band(pbr_vals, D(target["bookEquity"]), False),
        "EV_EBITDA": band(ev_ebitda_vals, D(target["ebitda"]), True),
        "EV_EBIT": band(ev_ebit_vals, D(target["ebit"]), True),
        "expectedGlobalExcludedCount": 1,  # Samsung KRW
        "expectedEvEbitdaExcludedCount": 2,  # Samsung KRW + No-DA Tech Peer
    }


def build_all_reference_data() -> dict:
    sam = FILINGS["samsung"]
    aapl = FILINGS["apple"]
    msft = FILINGS["microsoft"]
    jpm = FILINGS["jpmorgan"]

    sam_basic, sam_adv = compute_ratios_and_advanced(sam["current_millions"], sam["prior_millions"], sam["unitMultiplier"])
    # Parent-only ROE vs Consolidated Total-Equity ROE reconciliation
    sam_parent_avg_eq = (D(sam["current_millions"]["parentEquity"]) + D(sam["prior_millions"]["parentEquity"])) / D(2)
    sam_parent_roe = (D(sam["current_millions"]["parentNet"]) / sam_parent_avg_eq) * D(100)
    sam_consol_roe = D(str(sam_basic["ROE"]))

    aapl_basic, aapl_adv = compute_ratios_and_advanced(aapl["current"], aapl["prior"], 1)
    msft_basic, msft_adv = compute_ratios_and_advanced(msft["current"], msft["prior"], 1)
    jpm_basic, jpm_adv = compute_ratios_and_advanced(jpm["current"], jpm["prior"], 1)

    sam_piotroski = compute_piotroski(sam["current_millions"], sam["prior_millions"], None, sam["unitMultiplier"], include_shares=False)
    aapl_piotroski = compute_piotroski(aapl["current"], aapl["prior"], aapl["prior2"], 1, include_shares=True)
    msft_piotroski = compute_piotroski(msft["current"], msft["prior"], msft["prior2"], 1, include_shares=True)

    sam_sc = SCENARIOS["samsungValuation"]
    sam_alt_public = compute_altman({
        "ta": sam["current_millions"]["assets"],
        "tl": sam["current_millions"]["liab"],
        "ca": sam["current_millions"]["ca"],
        "cl": sam["current_millions"]["cl"],
        "re": sam["current_millions"]["re"],
        "ebit": sam["current_millions"]["op"],
        "mve": sam_sc["altmanPublicMveMillions"],
        "eq": sam["current_millions"]["equity"],
        "sales": sam["current_millions"]["rev"],
    }, "public")
    sam_alt_private = compute_altman({
        "ta": sam["current_millions"]["assets"],
        "tl": sam["current_millions"]["liab"],
        "ca": sam["current_millions"]["ca"],
        "cl": sam["current_millions"]["cl"],
        "re": sam["current_millions"]["re"],
        "ebit": sam["current_millions"]["op"],
        "mve": sam_sc["altmanPublicMveMillions"],
        "eq": sam["current_millions"]["equity"],
        "sales": sam["current_millions"]["rev"],
    }, "private")

    aapl_sc = SCENARIOS["appleValuation"]
    aapl_alt_public = compute_altman({
        "ta": aapl["current"]["assets"],
        "tl": aapl["current"]["liab"],
        "ca": aapl["current"]["ca"],
        "cl": aapl["current"]["cl"],
        "re": aapl["current"]["re"],
        "ebit": aapl["current"]["op"],
        "mve": aapl_sc["altmanPublicMveDollars"],
        "eq": aapl["current"]["equity"],
        "sales": aapl["current"]["rev"],
    }, "public")

    msft_alt_general = compute_altman({
        "ta": msft["current"]["assets"],
        "tl": msft["current"]["liab"],
        "ca": msft["current"]["ca"],
        "cl": msft["current"]["cl"],
        "re": msft["current"]["re"],
        "ebit": msft["current"]["op"],
        "mve": 0,
        "eq": msft["current"]["equity"],
        "sales": msft["current"]["rev"],
    }, "general")

    aapl_beneish_cf = compute_beneish_cf(aapl["current"], aapl["prior"])

    sam_rev_raw = sam["current_millions"]["rev"] * sam["unitMultiplier"]
    sam_val = compute_dcf_fcff_fcfe(
        sam_rev_raw,
        sam_sc,
        exit_multiple=sam_sc["exitMultiple"],
        interest_exp=sam_sc["fcfeInterestExpense"],
        net_borrowing=sam_sc["fcfeNetBorrowing"],
    )
    sam_unlev_p = {**sam_sc, "dw": 0.0, "debt": 0.0, "nonop": 0.0, "claims": 0.0}
    sam_unlev_val = compute_dcf_fcff_fcfe(sam_rev_raw, sam_unlev_p, interest_exp=0.0, net_borrowing=0.0)
    sam_revdcf_8pct = compute_dcf_fcff_fcfe(sam_rev_raw, {**sam_sc, "growth": sam_sc["reverseTargetGrowthPct"]})

    aapl_val = compute_dcf_fcff_fcfe(aapl["current"]["rev"], aapl_sc, net_borrowing=aapl_sc["fcfeNetBorrowing"])
    aapl_unlev_p = {**aapl_sc, "dw": 0.0, "debt": 0.0, "nonop": 0.0, "claims": 0.0}
    aapl_unlev_val = compute_dcf_fcff_fcfe(aapl["current"]["rev"], aapl_unlev_p, interest_exp=0.0, net_borrowing=0.0)
    aapl_hamada = compute_hamada(aapl_sc["hamadaPeer"])

    tech_comps = compute_comps(SCENARIOS["techComps"])
    jpm_cfg = SCENARIOS["jpmFinancial"]
    jpm_pbr = F(D(jpm_cfg["pbr"]["base"]) * D(jpm_cfg["pbr"]["multiple"]))
    jpm_ddm = F(D(jpm_cfg["ddm"]["base"]) / ((D(jpm_cfg["ddm"]["ke"]) - D(jpm_cfg["ddm"]["g"])) / D(100)))

    return {
        "meta": {
            "schema": "FI_VALIDATION_FIXTURE_V64",
            "version": "V64.0",
            "precision": "50-digit Decimal",
            "origin": "Audited public filings (Samsung K-IFRS Global IR PDF; AAPL/MSFT/GOOGL/JPM SEC EDGAR 10-K XBRL)",
            "generatedBy": "scripts/validation/v64_reference_models.py",
            "tolerances": {
                "T0_EXACT": 0,
                "T1_RATIO_ABS": 1e-9,
                "T1_VALUE_ABS": 1e-6,
                "T2_UI_4DP": 5e-5,
                "T3_ITERATIVE": 1e-4,
            },
        },
        "filings": FILINGS,
        "scenarios": SCENARIOS,
        "expected": {
            "accounting": {
                "samsung": {
                    "basic": sam_basic,
                    "advanced": sam_adv,
                    "reconciliation": {
                        "consolidatedTotalEquityRoePct": F(sam_consol_roe),
                        "parentOnlyEquityRoePct": F(sam_parent_roe),
                        "roeDiffPctPoints": F(sam_parent_roe - sam_consol_roe),
                        "note": "FI intentionally uses Consolidated Profit / Avg Total Equity (incl. NCI); Parent-Only ROE differs by +0.0656%p (10.8483% vs 10.7826%).",
                    },
                },
                "apple": {"basic": aapl_basic, "advanced": aapl_adv},
                "microsoft": {"basic": msft_basic, "advanced": msft_adv},
                "jpmorgan": {"basic": jpm_basic, "advanced": jpm_adv},
            },
            "piotroski": {
                "samsungPartial": sam_piotroski,
                "apple9of9": aapl_piotroski,
                "microsoft9of9": msft_piotroski,
            },
            "altman": {
                "samsungPublicZ": sam_alt_public,
                "samsungPrivateZp": sam_alt_private,
                "applePublicZ": aapl_alt_public,
                "microsoftGeneralZpp": msft_alt_general,
            },
            "beneish": {
                "appleCf8of8": aapl_beneish_cf,
            },
            "valuation": {
                "samsung": {
                    "levered": sam_val,
                    "unleveredEquivalence": {
                        "fcffEquity": sam_unlev_val["equity"],
                        "fcfeEquity": sam_unlev_val["fcfe"]["equity"],
                        "fcffPrice": sam_unlev_val["price"],
                        "fcfePrice": sam_unlev_val["fcfe"]["price"],
                    },
                    "reverseDcfTargetPriceAt8Pct": sam_revdcf_8pct["price"],
                },
                "apple": {
                    "hamada": aapl_hamada,
                    "levered": aapl_val,
                    "unleveredEquivalence": {
                        "fcffEquity": aapl_unlev_val["equity"],
                        "fcfeEquity": aapl_unlev_val["fcfe"]["equity"],
                    },
                },
                "techComps": tech_comps,
                "jpmFinancial": {"pbrEquity": jpm_pbr, "ddmEquity": jpm_ddm},
            },
        },
    }


# ---------------------------------------------------------------------------
# 4. MINIMAL ZERO-DEPENDENCY OOXML (.XLSX) WRITER WITH LIVE FORMULAS
# ---------------------------------------------------------------------------
def _col_letter(idx: int) -> str:
    s = ""
    while idx > 0:
        idx, rem = divmod(idx - 1, 26)
        s = chr(65 + rem) + s
    return s


class SheetBuilder:
    def __init__(self, name: str):
        self.name = name
        self.rows: list[list[tuple[str, str | float | int | None, str | None]]] = []
        # cell tuple: (kind: 's'|'n'|'f'|'b', value_or_cached, formula_if_f)

    def add_row(self, items: list) -> int:
        row_cells = []
        for item in items:
            if isinstance(item, tuple) and len(item) == 2 and isinstance(item[0], str) and item[0].startswith("="):
                formula, cached = item
                row_cells.append(("f", cached, formula[1:]))
            elif item is None:
                row_cells.append(("s", "N/A", None))
            elif isinstance(item, bool):
                row_cells.append(("b", 1 if item else 0, None))
            elif isinstance(item, (int, float)):
                row_cells.append(("n", item, None))
            else:
                row_cells.append(("s", str(item), None))
        self.rows.append(row_cells)
        return len(self.rows)

    def to_xml(self) -> str:
        parts = [
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
            "<sheetData>",
        ]
        for r_idx, row in enumerate(self.rows, start=1):
            parts.append(f'<row r="{r_idx}">')
            for c_idx, (kind, val, formula) in enumerate(row, start=1):
                ref = f"{_col_letter(c_idx)}{r_idx}"
                if kind == "f":
                    v_str = "" if val is None else f"<v>{val}</v>"
                    parts.append(f'<c r="{ref}"><f>{_xml_escape(formula or "")}</f>{v_str}</c>')
                elif kind == "n":
                    parts.append(f'<c r="{ref}"><v>{val}</v></c>')
                elif kind == "b":
                    parts.append(f'<c r="{ref}" t="b"><v>{val}</v></c>')
                else:
                    parts.append(f'<c r="{ref}" t="inlineStr"><is><t>{_xml_escape(str(val))}</t></is></c>')
            parts.append("</row>")
        parts.append("</sheetData></worksheet>")
        return "".join(parts)


def build_reference_workbook(data: dict, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sam_c = data["filings"]["samsung"]["current_millions"]
    sam_p = data["filings"]["samsung"]["prior_millions"]
    aapl_c = data["filings"]["apple"]["current"]
    aapl_p = data["filings"]["apple"]["prior"]
    aapl_p2 = data["filings"]["apple"]["prior2"]
    msft_c = data["filings"]["microsoft"]["current"]
    msft_p = data["filings"]["microsoft"]["prior"]
    msft_p2 = data["filings"]["microsoft"]["prior2"]
    googl_c = data["filings"]["alphabet"]["current"]
    jpm_c = data["filings"]["jpmorgan"]["current"]
    jpm_p = data["filings"]["jpmorgan"]["prior"]
    exp = data["expected"]

    # Sheet 1: Audited Public Filings Raw Inputs
    s1 = SheetBuilder("01_Filings_Data")
    s1.add_row(["Line Item / Company", "Samsung FY25 (KRW M)", "Samsung FY24 (KRW M)", "Apple FY24 (USD)", "Apple FY23 (USD)", "MSFT FY24 (USD)", "MSFT FY23 (USD)", "GOOGL FY24 (USD)", "JPM FY24 (USD)", "JPM FY23 (USD)"])
    items_s1 = [
        ("Assets", sam_c["assets"], sam_p["assets"], aapl_c["assets"], aapl_p["assets"], msft_c["assets"], msft_p["assets"], googl_c["assets"], jpm_c["assets"], jpm_p["assets"]),
        ("Liabilities", sam_c["liab"], sam_p["liab"], aapl_c["liab"], aapl_p["liab"], msft_c["liab"], msft_p["liab"], googl_c["liab"], jpm_c["liab"], jpm_p["liab"]),
        ("Total Equity", sam_c["equity"], sam_p["equity"], aapl_c["equity"], aapl_p["equity"], msft_c["equity"], msft_p["equity"], googl_c["equity"], jpm_c["equity"], jpm_p["equity"]),
        ("Current Assets", sam_c["ca"], sam_p["ca"], aapl_c["ca"], aapl_p["ca"], msft_c["ca"], msft_p["ca"], googl_c["ca"], None, None),
        ("Current Liabilities", sam_c["cl"], sam_p["cl"], aapl_c["cl"], aapl_p["cl"], msft_c["cl"], msft_p["cl"], googl_c["cl"], None, None),
        ("Non-Current LT Debt", sam_c["ncl"], sam_p["ncl"], aapl_c["ncl"], aapl_p["ncl"], msft_c["ncl"], msft_p["ncl"], googl_c["ncl"], None, None),
        ("Cash & Equivalents", sam_c["cash"], sam_p["cash"], aapl_c["cash"], aapl_p["cash"], msft_c["cash"], msft_p["cash"], googl_c["cash"], None, None),
        ("Inventories", sam_c["inv"], sam_p["inv"], aapl_c["inv"], aapl_p["inv"], msft_c["inv"], msft_p["inv"], None, None, None),
        ("Trade Receivables", sam_c["ar"], sam_p["ar"], aapl_c["ar"], aapl_p["ar"], msft_c["ar"], msft_p["ar"], None, None, None),
        ("PPE Net", sam_c["ppeBs"], sam_p["ppeBs"], aapl_c["ppeBs"], aapl_p["ppeBs"], msft_c["ppeBs"], msft_p["ppeBs"], None, None, None),
        ("Retained Earnings", sam_c["re"], sam_p["re"], aapl_c["re"], aapl_p["re"], msft_c["re"], msft_p["re"], None, None, None),
        ("Revenue", sam_c["rev"], sam_p["rev"], aapl_c["rev"], aapl_p["rev"], msft_c["rev"], msft_p["rev"], googl_c["rev"], jpm_c["rev"], jpm_p["rev"]),
        ("COGS", sam_c["cogs"], sam_p["cogs"], aapl_c["cogs"], aapl_p["cogs"], msft_c["cogs"], msft_p["cogs"], None, None, None),
        ("Gross Profit", sam_c["gp"], sam_p["gp"], aapl_c["gp"], aapl_p["gp"], msft_c["gp"], msft_p["gp"], None, None, None),
        ("SG&A", sam_c["sga"], sam_p["sga"], aapl_c["sga"], aapl_p["sga"], None, None, None, None, None),
        ("Operating Profit (EBIT)", sam_c["op"], sam_p["op"], aapl_c["op"], aapl_p["op"], msft_c["op"], msft_p["op"], googl_c["op"], None, None),
        ("Net Income", sam_c["net"], sam_p["net"], aapl_c["net"], aapl_p["net"], msft_c["net"], msft_p["net"], googl_c["net"], jpm_c["net"], jpm_p["net"]),
        ("Interest Expense", None, None, None, None, msft_c["interest"], msft_p["interest"], None, None, None),
        ("Operating Cash Flow (OCF)", sam_c["ocf"], sam_p["ocf"], aapl_c["ocf"], aapl_p["ocf"], msft_c["ocf"], msft_p["ocf"], googl_c["ocf"], jpm_c["ocf"], jpm_p["ocf"]),
        ("CAPEX PPE (CF)", sam_c["ppe"], sam_p["ppe"], aapl_c["ppe"], aapl_p["ppe"], msft_c["ppe"], msft_p["ppe"], googl_c["ppe"], None, None),
        ("CAPEX Intangibles (CF)", sam_c["intangible"], sam_p["intangible"], None, None, None, None, None, None, None),
        ("Shares Outstanding", None, None, aapl_c["shares"], aapl_p["shares"], msft_c["shares"], msft_p["shares"], googl_c["shares"], jpm_c["shares"], jpm_p["shares"]),
        ("Prior-2 Assets (t-2)", None, None, aapl_p2["assets"], None, msft_p2["assets"], None, None, None, None),
        ("D&A (CF)", None, None, aapl_c["da"], aapl_p["da"], None, None, None, None, None),
    ]
    for row in items_s1:
        s1.add_row(list(row))
    # Row 26..29: Samsung Parent-only & Bridge items
    s1.add_row(["Samsung Parent Equity", sam_c["parentEquity"], sam_p["parentEquity"], "Samsung Parent Net", sam_c["parentNet"], sam_p["parentNet"], "Samsung ST FinInst", sam_c["stFinInst"], "Samsung Total Debt", 25239139])

    # Sheet 2: Accounting Ratios & DuPont (referencing Sheet 1)
    s2 = SheetBuilder("02_Ratios_DuPont")
    s2.add_row(["Metric", "Samsung FY25", "Apple FY24", "MSFT FY24", "JPM FY24"])
    # Sheet1 row mapping: Assets=2, Liab=3, Eq=4, CA=5, CL=6, Cash=8, Inv=9, Rev=13, EBIT=17, Net=18, Int=19, OCF=20, PPE_CF=21, Int_CF=22
    cols = [("B", "C", "samsung"), ("D", "E", "apple"), ("F", "G", "microsoft"), ("I", "J", "jpmorgan")]
    s2.add_row(["BS Identity (A-L-E)", *[
        (f"='01_Filings_Data'!{c}2-'01_Filings_Data'!{c}3-'01_Filings_Data'!{c}4", exp["accounting"][k]["basic"]["bsIdentityDiff"])
        for c, _, k in cols
    ]])
    s2.add_row(["ROE (%)", *[
        (f"=('01_Filings_Data'!{c}18/AVERAGE('01_Filings_Data'!{c}4,'01_Filings_Data'!{p}4))*100", exp["accounting"][k]["basic"]["ROE"])
        for c, p, k in cols
    ]])
    s2.add_row(["ROA (%)", *[
        (f"=('01_Filings_Data'!{c}18/AVERAGE('01_Filings_Data'!{c}2,'01_Filings_Data'!{p}2))*100", exp["accounting"][k]["basic"]["ROA"])
        for c, p, k in cols
    ]])
    s2.add_row(["Operating Margin (%)", *[
        (f"=('01_Filings_Data'!{c}17/'01_Filings_Data'!{c}13)*100", exp["accounting"][k]["basic"]["영업이익률"])
        if exp["accounting"][k]["basic"]["영업이익률"] is not None else "N/A (Bank)"
        for c, _, k in cols
    ]])
    s2.add_row(["Net Margin (%)", *[
        (f"=('01_Filings_Data'!{c}18/'01_Filings_Data'!{c}13)*100", exp["accounting"][k]["basic"]["순이익률"])
        for c, _, k in cols
    ]])
    s2.add_row(["Debt-to-Equity (%)", *[
        (f"=('01_Filings_Data'!{c}3/'01_Filings_Data'!{c}4)*100", exp["accounting"][k]["basic"]["부채비율"])
        for c, _, k in cols
    ]])
    s2.add_row(["Current Ratio (%)", *[
        (f"=('01_Filings_Data'!{c}5/'01_Filings_Data'!{c}6)*100", exp["accounting"][k]["basic"]["유동비율"])
        if exp["accounting"][k]["basic"]["유동비율"] is not None else "N/A (Bank)"
        for c, _, k in cols
    ]])
    s2.add_row(["Revenue Growth YoY (%)", *[
        (f"=(('01_Filings_Data'!{c}13-'01_Filings_Data'!{p}13)/'01_Filings_Data'!{p}13)*100", exp["accounting"][k]["basic"]["매출액 증가율"])
        for c, p, k in cols
    ]])
    s2.add_row(["OCF Margin (%)", *[
        (f"=('01_Filings_Data'!{c}20/'01_Filings_Data'!{c}13)*100", exp["accounting"][k]["basic"]["영업현금흐름률"])
        for c, _, k in cols
    ]])
    s2.add_row(["DuPont Turn (x)", *[
        (f"='01_Filings_Data'!{c}13/AVERAGE('01_Filings_Data'!{c}2,'01_Filings_Data'!{p}2)", exp["accounting"][k]["advanced"]["turn"])
        for c, p, k in cols
    ]])
    s2.add_row(["DuPont Mult (x)", *[
        (f"=AVERAGE('01_Filings_Data'!{c}2,'01_Filings_Data'!{p}2)/AVERAGE('01_Filings_Data'!{c}4,'01_Filings_Data'!{p}4)", exp["accounting"][k]["advanced"]["mult"])
        for c, p, k in cols
    ]])
    s2.add_row(["DuPont ROE (%)", ("=B6*B11*B12", exp["accounting"]["samsung"]["advanced"]["roe"]), ("=C6*C11*C12", exp["accounting"]["apple"]["advanced"]["roe"]), ("=D6*D11*D12", exp["accounting"]["microsoft"]["advanced"]["roe"]), ("=E6*E11*E12", exp["accounting"]["jpmorgan"]["advanced"]["roe"])])
    s2.add_row(["Cash Conversion (%)", *[
        (f"=('01_Filings_Data'!{c}20/'01_Filings_Data'!{c}18)*100", exp["accounting"][k]["advanced"]["conversion"])
        for c, _, k in cols
    ]])
    s2.add_row(["Quick Ratio (%)", *[
        (f"=(('01_Filings_Data'!{c}5-'01_Filings_Data'!{c}9)/'01_Filings_Data'!{c}6)*100", exp["accounting"][k]["advanced"]["quick"])
        if exp["accounting"][k]["advanced"]["quick"] is not None else "N/A"
        for c, _, k in cols
    ]])
    s2.add_row(["Interest Coverage (x)", "N/A (Note 24 only)", "N/A (No face line)", ("='01_Filings_Data'!F17/'01_Filings_Data'!F19", exp["accounting"]["microsoft"]["advanced"]["coverage"]), "N/A (Bank)"])
    s2.add_row(["Simple FCF (Orig Unit)", ("='01_Filings_Data'!B20-ABS('01_Filings_Data'!B21)-ABS('01_Filings_Data'!B22)", sam_c["ocf"] - abs(sam_c["ppe"]) - abs(sam_c["intangible"])), "N/A (No Intang CF)", "N/A (No Intang CF)", "N/A"])
    s2.add_row(["Samsung Parent-Only ROE (%)", ("=('01_Filings_Data'!E26/AVERAGE('01_Filings_Data'!B26,'01_Filings_Data'!C26))*100", exp["accounting"]["samsung"]["reconciliation"]["parentOnlyEquityRoePct"]), "Consolidation NCI Gap (%p)", ("=B18-B3", exp["accounting"]["samsung"]["reconciliation"]["roeDiffPctPoints"]), ""])

    # Sheet 3: Piotroski, Altman, Beneish
    s3 = SheetBuilder("03_Piotroski_Altman_Beneish")
    s3.add_row(["Model / Signal", "Apple FY24", "MSFT FY24", "Samsung FY25 (Partial)"])
    a9, m9, s6 = exp["piotroski"]["apple9of9"], exp["piotroski"]["microsoft9of9"], exp["piotroski"]["samsungPartial"]
    s3.add_row(["F_ROA", ("=IF('01_Filings_Data'!D18/'01_Filings_Data'!E2>0,1,0)", a9["signals"]["F_ROA"]["score"]), ("=IF('01_Filings_Data'!F18/'01_Filings_Data'!G2>0,1,0)", m9["signals"]["F_ROA"]["score"]), ("=IF('01_Filings_Data'!B18/'01_Filings_Data'!C2>0,1,0)", s6["signals"]["F_ROA"]["score"])])
    s3.add_row(["F_CFO", ("=IF('01_Filings_Data'!D20/'01_Filings_Data'!E2>0,1,0)", a9["signals"]["F_CFO"]["score"]), ("=IF('01_Filings_Data'!F20/'01_Filings_Data'!G2>0,1,0)", m9["signals"]["F_CFO"]["score"]), ("=IF('01_Filings_Data'!B20/'01_Filings_Data'!C2>0,1,0)", s6["signals"]["F_CFO"]["score"])])
    s3.add_row(["F_DROA", ("=IF(('01_Filings_Data'!D18/'01_Filings_Data'!E2)>('01_Filings_Data'!E18/'01_Filings_Data'!D24),1,0)", a9["signals"]["F_DROA"]["score"]), ("=IF(('01_Filings_Data'!F18/'01_Filings_Data'!G2)>('01_Filings_Data'!G18/'01_Filings_Data'!F24),1,0)", m9["signals"]["F_DROA"]["score"]), "N/A (No t-2 Assets)"])
    s3.add_row(["F_ACCRUAL", ("=IF(('01_Filings_Data'!D20/'01_Filings_Data'!E2)>('01_Filings_Data'!D18/'01_Filings_Data'!E2),1,0)", a9["signals"]["F_ACCRUAL"]["score"]), ("=IF(('01_Filings_Data'!F20/'01_Filings_Data'!G2)>('01_Filings_Data'!F18/'01_Filings_Data'!G2),1,0)", m9["signals"]["F_ACCRUAL"]["score"]), ("=IF(('01_Filings_Data'!B20/'01_Filings_Data'!C2)>('01_Filings_Data'!B18/'01_Filings_Data'!C2),1,0)", s6["signals"]["F_ACCRUAL"]["score"])])
    s3.add_row(["F_DLEVER", ("=IF(('01_Filings_Data'!D7/'01_Filings_Data'!D2)<('01_Filings_Data'!E7/'01_Filings_Data'!E2),1,0)", a9["signals"]["F_DLEVER"]["score"]), ("=IF(('01_Filings_Data'!F7/'01_Filings_Data'!F2)<('01_Filings_Data'!G7/'01_Filings_Data'!G2),1,0)", m9["signals"]["F_DLEVER"]["score"]), ("=IF(('01_Filings_Data'!B7/'01_Filings_Data'!B2)<('01_Filings_Data'!C7/'01_Filings_Data'!C2),1,0)", s6["signals"]["F_DLEVER"]["score"])])
    s3.add_row(["F_DLIQUID", ("=IF(('01_Filings_Data'!D5/'01_Filings_Data'!D6)>('01_Filings_Data'!E5/'01_Filings_Data'!E6),1,0)", a9["signals"]["F_DLIQUID"]["score"]), ("=IF(('01_Filings_Data'!F5/'01_Filings_Data'!F6)>('01_Filings_Data'!G5/'01_Filings_Data'!G6),1,0)", m9["signals"]["F_DLIQUID"]["score"]), ("=IF(('01_Filings_Data'!B5/'01_Filings_Data'!B6)>('01_Filings_Data'!C5/'01_Filings_Data'!C6),1,0)", s6["signals"]["F_DLIQUID"]["score"])])
    s3.add_row(["F_EQ_OFFER", ("=IF('01_Filings_Data'!D23<='01_Filings_Data'!E23,1,0)", a9["signals"]["F_EQ_OFFER"]["score"]), ("=IF('01_Filings_Data'!F23<='01_Filings_Data'!G23,1,0)", m9["signals"]["F_EQ_OFFER"]["score"]), "N/A (No Shares Input)"])
    s3.add_row(["F_DMARGIN", ("=IF(('01_Filings_Data'!D15/'01_Filings_Data'!D13)>('01_Filings_Data'!E15/'01_Filings_Data'!E13),1,0)", a9["signals"]["F_DMARGIN"]["score"]), ("=IF(('01_Filings_Data'!F15/'01_Filings_Data'!F13)>('01_Filings_Data'!G15/'01_Filings_Data'!G13),1,0)", m9["signals"]["F_DMARGIN"]["score"]), ("=IF(('01_Filings_Data'!B15/'01_Filings_Data'!B13)>('01_Filings_Data'!C15/'01_Filings_Data'!C13),1,0)", s6["signals"]["F_DMARGIN"]["score"])])
    s3.add_row(["F_DTURN", ("=IF(('01_Filings_Data'!D13/'01_Filings_Data'!E2)>('01_Filings_Data'!E13/'01_Filings_Data'!D24),1,0)", a9["signals"]["F_DTURN"]["score"]), ("=IF(('01_Filings_Data'!F13/'01_Filings_Data'!G2)>('01_Filings_Data'!G13/'01_Filings_Data'!F24),1,0)", m9["signals"]["F_DTURN"]["score"]), "N/A (No t-2 Assets)"])
    s3.add_row(["Piotroski Total Score", ("=SUM(B2:B10)", a9["score"]), ("=SUM(C2:C10)", m9["score"]), ("=SUM(D2,D3,D5,D6,D7,D9)", s6["score"])])

    # Altman section in Sheet 3 (rows 12..16)
    s3.add_row(["Altman Model", "Samsung Public Z", "Samsung Private Z'", "Apple Public Z", "MSFT General Z''"])
    s3.add_row(["Scenario MVE (Orig Unit)", SCENARIOS["samsungValuation"]["altmanPublicMveMillions"], 0, SCENARIOS["appleValuation"]["altmanPublicMveDollars"], 0])
    s3.add_row([
        "Z-Score",
        ("=1.2*(('01_Filings_Data'!B5-'01_Filings_Data'!B6)/'01_Filings_Data'!B2)+1.4*('01_Filings_Data'!B12/'01_Filings_Data'!B2)+3.3*('01_Filings_Data'!B17/'01_Filings_Data'!B2)+0.6*(B13/'01_Filings_Data'!B3)+1.0*('01_Filings_Data'!B13/'01_Filings_Data'!B2)", exp["altman"]["samsungPublicZ"]["score"]),
        ("=0.717*(('01_Filings_Data'!B5-'01_Filings_Data'!B6)/'01_Filings_Data'!B2)+0.847*('01_Filings_Data'!B12/'01_Filings_Data'!B2)+3.107*('01_Filings_Data'!B17/'01_Filings_Data'!B2)+0.420*('01_Filings_Data'!B4/'01_Filings_Data'!B3)+0.998*('01_Filings_Data'!B13/'01_Filings_Data'!B2)", exp["altman"]["samsungPrivateZp"]["score"]),
        ("=1.2*(('01_Filings_Data'!D5-'01_Filings_Data'!D6)/'01_Filings_Data'!D2)+1.4*('01_Filings_Data'!D12/'01_Filings_Data'!D2)+3.3*('01_Filings_Data'!D17/'01_Filings_Data'!D2)+0.6*(D13/'01_Filings_Data'!D3)+1.0*('01_Filings_Data'!D13/'01_Filings_Data'!D2)", exp["altman"]["applePublicZ"]["score"]),
        ("=6.56*(('01_Filings_Data'!F5-'01_Filings_Data'!F6)/'01_Filings_Data'!F2)+3.26*('01_Filings_Data'!F12/'01_Filings_Data'!F2)+6.72*('01_Filings_Data'!F17/'01_Filings_Data'!F2)+1.05*('01_Filings_Data'!F4/'01_Filings_Data'!F3)", exp["altman"]["microsoftGeneralZpp"]["score"]),
    ])

    # Beneish section in Sheet 3 (rows 15..24)
    ab = exp["beneish"]["appleCf8of8"]
    s3.add_row(["Beneish Apple FY24 (CF)", "Value", "Weight", "Weighted"])
    beneish_formulas = [
        ("DSRI", "=('01_Filings_Data'!D10/'01_Filings_Data'!D13)/('01_Filings_Data'!E10/'01_Filings_Data'!E13)", 0.920),
        ("GMI", "=(1-'01_Filings_Data'!E14/'01_Filings_Data'!E13)/(1-'01_Filings_Data'!D14/'01_Filings_Data'!D13)", 0.528),
        ("AQI", "=(1-('01_Filings_Data'!D5+'01_Filings_Data'!D11)/'01_Filings_Data'!D2)/(1-('01_Filings_Data'!E5+'01_Filings_Data'!E11)/'01_Filings_Data'!E2)", 0.404),
        ("SGI", "='01_Filings_Data'!D13/'01_Filings_Data'!E13", 0.892),
        ("DEPI", "=('01_Filings_Data'!E25/('01_Filings_Data'!E25+'01_Filings_Data'!E11))/('01_Filings_Data'!D25/('01_Filings_Data'!D25+'01_Filings_Data'!D11))", 0.115),
        ("SGAI", "=('01_Filings_Data'!D16/'01_Filings_Data'!D13)/('01_Filings_Data'!E16/'01_Filings_Data'!E13)", -0.172),
        ("LVGI", "=(('01_Filings_Data'!D6+'01_Filings_Data'!D7)/'01_Filings_Data'!D2)/(('01_Filings_Data'!E6+'01_Filings_Data'!E7)/'01_Filings_Data'!E2)", -0.327),
        ("TATA", "=('01_Filings_Data'!D18-'01_Filings_Data'!D20)/'01_Filings_Data'!D2", 4.679),
    ]
    for idx, (nm, f_str, w_val) in enumerate(beneish_formulas):
        r_no = 16 + idx
        v_val = ab["values"][idx]
        s3.add_row([nm, (f_str, v_val), w_val, (f"=B{r_no}*C{r_no}", v_val * w_val)])
    s3.add_row(["Beneish M-Score (CF)", ("=-4.84+SUM(D16:D23)", ab["score"]), "", ""])

    # Sheet 4: DCF FCFF & FCFE (Samsung + Apple)
    s4 = SheetBuilder("04_DCF_FCFF_FCFE")
    sam_sc = SCENARIOS["samsungValuation"]
    sam_v = exp["valuation"]["samsung"]["levered"]
    s4.add_row(["Samsung FY25 Scenario Inputs (1e8 KRW / %)", "Value", "Note"])
    s4.add_row(["Base Revenue (억원)", sam_c["rev"] * 1e6 / 1e8, "Audited FY25"])       # Row 2
    s4.add_row(["Growth (%)", sam_sc["growth"], "Scenario"])                             # Row 3
    s4.add_row(["EBIT Margin (%)", sam_sc["margin"], "FY25 Actual Op/Rev"])              # Row 4
    s4.add_row(["Tax Rate (%)", sam_sc["tax"], "Scenario"])                              # Row 5
    s4.add_row(["D&A / Rev (%)", sam_sc["da"], "Scenario"])                              # Row 6
    s4.add_row(["CAPEX / Rev (%)", sam_sc["capex"], "Scenario"])                         # Row 7
    s4.add_row(["dNWC / dRev (%)", sam_sc["nwc"], "Scenario"])                           # Row 8
    s4.add_row(["Rf (%)", sam_sc["rf"], "Scenario"])                                     # Row 9
    s4.add_row(["ERP (%)", sam_sc["erp"], "Scenario"])                                   # Row 10
    s4.add_row(["Beta", sam_sc["beta"], "Scenario"])                                     # Row 11
    s4.add_row(["Kd (%)", sam_sc["kd"], "Scenario"])                                     # Row 12
    s4.add_row(["Debt Weight dw (%)", sam_sc["dw"], "Scenario"])                         # Row 13
    s4.add_row(["Terminal Growth tg (%)", sam_sc["tg"], "Scenario"])                     # Row 14
    s4.add_row(["Debt (억원)", sam_sc["debt"], "Audited BS Borrowings+Debentures"])      # Row 15
    s4.add_row(["NonOp Assets (억원)", sam_sc["nonop"], "Audited BS Cash+ST FinInst"])   # Row 16
    s4.add_row(["Other Claims (억원)", sam_sc["claims"], "Audited BS NCI"])              # Row 17
    s4.add_row(["Shares", sam_sc["shares"], "Scenario Ordinary Shares"])                 # Row 18
    s4.add_row(["Exit EV/EBITDA (x)", sam_sc["exitMultiple"], "Scenario"])               # Row 19
    s4.add_row(["Ke", ("=(B9+B11*B10)/100", sam_v["ke"]), ""])                           # Row 20
    s4.add_row(["Kd After-Tax", ("=(B12/100)*(1-B5/100)", sam_v["kdAfterTax"]), ""])     # Row 21
    s4.add_row(["WACC", ("=B20*(1-B13/100)+B21*(B13/100)", sam_v["wacc"]), ""])          # Row 22

    s4.add_row(["Year", "Rev", "EBIT", "NOPAT", "D&A", "CAPEX", "dNWC", "FCFF", "PV(FCFF)", "FCFE", "PV(FCFE)"])  # Row 23
    for i in range(1, 6):
        r = 23 + i  # Rows 24..28
        fc = sam_v["forecast"][i - 1]
        prev_ref = "$B$2" if i == 1 else f"B{r - 1}"
        s4.add_row([
            i,
            (f"={prev_ref}*(1+$B$3/100)", fc["rev"]),
            (f"=B{r}*$B$4/100", fc["ebit"]),
            (f"=C{r}*(1-$B$5/100)", fc["nopat"]),
            (f"=B{r}*$B$6/100", fc["da"]),
            (f"=B{r}*$B$7/100", fc["capex"]),
            (f"=(B{r}-{prev_ref})*$B$8/100", fc["nwc"]),
            (f"=D{r}+E{r}-F{r}-G{r}", fc["fcff"]),
            (f"=H{r}/((1+$B$22)^A{r})", fc["pvFcff"]),
            (f"=H{r}-($B$15*($B$12/100))*(1-$B$5/100)", fc["fcfe"]),
            (f"=J{r}/((1+$B$20)^A{r})", fc["pvFcfe"]),
        ])
    s4.add_row(["PV Explicit FCFF", ("=SUM(I24:I28)", sam_v["pvExplicit"]), "PV Terminal Gordon", ("=(H28*(1+B14/100)/(B22-B14/100))/((1+B22)^5)", sam_v["pvTerminal"])])  # Row 29
    s4.add_row(["EV (억원)", ("=B29+D29", sam_v["ev"]), "Equity (억원)", ("=B30-B15+B16-B17", sam_v["equity"])])                                                            # Row 30
    s4.add_row(["DCF Price (KRW)", ("=(D30*100000000)/B18", sam_v["price"]), "FCFE Equity (억원)", ("=SUM(K24:K28)+(J28*(1+B14/100)/(B20-B14/100))/((1+B20)^5)", sam_v["fcfe"]["equity"])])  # Row 31
    ex_v = sam_v["exitValuation"]
    s4.add_row(["Exit TV PV (억원)", ("=((C28+E28)*B19)/((1+B22)^5)", ex_v["tvPv"]), "Exit Implied g", ("=((C28+E28)*B19*B22-H28)/((C28+E28)*B19+H28)", ex_v["impliedPerpetualGrowth"])])  # Row 32
    s4.add_row(["Exit EV (억원)", ("=B29+B32", ex_v["ev"]), "Exit Price (KRW)", ("=((B33-B15+B16-B17)*100000000)/B18", ex_v["price"])])                                    # Row 33

    # Sheet 5: Comps & JPM Financial
    s5 = SheetBuilder("05_Comps_Financial")
    tc = SCENARIOS["techComps"]
    tc_exp = exp["valuation"]["techComps"]
    s5.add_row(["Peer (USD B)", "MarketCap", "NetIncome", "BookEq", "EBIT", "D&A", "Debt", "NonOp", "Claims", "EV", "EBITDA", "PER", "PBR", "EV/EBITDA", "EV/EBIT"])
    for idx, p in enumerate(tc["peers"][:3], start=2):
        ev = p["marketCap"] + p["debt"] - p["nonop"] + p["claims"]
        ebitda = p["ebit"] + p["da"]
        s5.add_row([
            p["name"], p["marketCap"], p["netIncome"], p["bookEquity"], p["ebit"], p["da"], p["debt"], p["nonop"], p["claims"],
            (f"=B{idx}+G{idx}-H{idx}+I{idx}", ev),
            (f"=E{idx}+F{idx}", ebitda),
            (f"=B{idx}/C{idx}", p["marketCap"] / p["netIncome"]),
            (f"=B{idx}/D{idx}", p["marketCap"] / p["bookEquity"]),
            (f"=J{idx}/K{idx}", ev / ebitda),
            (f"=J{idx}/E{idx}", ev / p["ebit"]),
        ])
    p4 = tc["peers"][4]
    ev4 = p4["marketCap"] + p4["debt"] - p4["nonop"] + p4["claims"]
    s5.add_row([
        p4["name"], p4["marketCap"], p4["netIncome"], p4["bookEquity"], p4["ebit"], "N/A", p4["debt"], p4["nonop"], p4["claims"],
        (f"=B5+G5-H5+I5", ev4),
        "N/A",
        ("=B5/C5", p4["marketCap"] / p4["netIncome"]),
        ("=B5/D5", p4["marketCap"] / p4["bookEquity"]),
        "N/A (Excluded)",
        ("=J5/E5", ev4 / p4["ebit"]),
    ])
    s5.add_row(["Median", "", "", "", "", "", "", "", "", "", "", ("=MEDIAN(L2:L5)", tc_exp["PER"]["median"]), ("=MEDIAN(M2:M5)", tc_exp["PBR"]["median"]), ("=MEDIAN(N2:N4)", tc_exp["EV_EBITDA"]["median"]), ("=MEDIAN(O2:O5)", tc_exp["EV_EBIT"]["median"])])
    s5.add_row(["JPM FY24 Financial", "Base (USD B)", "Multiple / Ke", "g", "Implied Equity (USD B)"])
    jpm_cfg = SCENARIOS["jpmFinancial"]
    s5.add_row(["JPM PBR", jpm_cfg["pbr"]["base"], jpm_cfg["pbr"]["multiple"], 0, ("=B8*C8", exp["valuation"]["jpmFinancial"]["pbrEquity"])])
    s5.add_row(["JPM DDM", jpm_cfg["ddm"]["base"], jpm_cfg["ddm"]["ke"], jpm_cfg["ddm"]["g"], ("=B9/((C9-D9)/100)", exp["valuation"]["jpmFinancial"]["ddmEquity"])])

    # Sheet 6: Tolerances & Documented Limitations
    s6 = SheetBuilder("06_Tolerances_Limits")
    s6.add_row(["Tier / Item", "Threshold / Rule", "Scope & Rationale"])
    s6.add_row(["T0_EXACT", 0, "BS A-L-E identity, Piotroski binary signal scores, sector suitability blocks, no blendedTarget"])
    s6.add_row(["T1_RATIO_ABS", 1e-9, "Dimensionless ratios, multiples, WACC, Ke, Hamada Beta, Piotroski intermediate ratios"])
    s6.add_row(["T1_VALUE_ABS", 1e-6, "EV, Equity, Price, FCFF, FCFE, Exit TV, zfinancial valuations"])
    s6.add_row(["T2_UI_4DP", 5e-5, "Altman Z and Beneish M UI table .toFixed(4) rendering"])
    s6.add_row(["T3_ITERATIVE", 1e-4, "Reverse DCF bisection convergence"])
    s6.add_row(["Limit: Scope", "Audited Facts vs Scenario Inputs", "DCF/Comps market caps & terminal assumptions are scenario inputs, never filing facts"])
    s6.add_row(["Limit: ROE NCI", "Consolidated Total Equity", "Samsung ROE includes NCI (10.7826% vs Parent-only 10.8483%, +0.0656%p diff)"])
    s6.add_row(["Limit: 1e8 Unit", "KRW 억원 internal scale", "FI valModel/comparableValuation multiply Equity by 1e8 for per-share price; USD tests align accordingly"])

    sheets = [s1, s2, s3, s4, s5, s6]

    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        + "".join(
            f'<Override PartName="/xl/worksheets/sheet{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            for i in range(1, len(sheets) + 1)
        )
        + "</Types>"
    )
    rels_root = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    wb_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        "<sheets>"
        + "".join(f'<sheet name="{_xml_escape(s.name)}" sheetId="{i}" r:id="rId{i}"/>' for i, s in enumerate(sheets, start=1))
        + '</sheets><calcPr fullCalcOnLoad="1"/></workbook>'
    )
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + "".join(
            f'<Relationship Id="rId{i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i}.xml"/>'
            for i in range(1, len(sheets) + 1)
        )
        + "</Relationships>"
    )

    with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels_root)
        zf.writestr("xl/workbook.xml", wb_xml)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        for i, s in enumerate(sheets, start=1):
            zf.writestr(f"xl/worksheets/sheet{i}.xml", s.to_xml())


# ---------------------------------------------------------------------------
# 5. VERIFICATION COMMAND
# ---------------------------------------------------------------------------
def verify_all() -> int:
    if not FIXTURE_PATH.exists():
        print(f"MISSING fixture: {FIXTURE_PATH}", file=sys.stderr)
        return 1
    if not WORKBOOK_PATH.exists():
        print(f"MISSING workbook: {WORKBOOK_PATH}", file=sys.stderr)
        return 1

    fresh = build_all_reference_data()
    stored = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    if fresh != stored:
        print("MISMATCH between freshly computed 50-digit Decimal data and stored JSON fixture!", file=sys.stderr)
        return 1

    ns = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    formula_count = 0
    sheet_names: list[str] = []
    with zipfile.ZipFile(WORKBOOK_PATH, "r") as zf:
        wb = ET.fromstring(zf.read("xl/workbook.xml"))
        calc_pr = wb.find("s:calcPr", ns)
        assert calc_pr is not None and calc_pr.attrib.get("fullCalcOnLoad") == "1", "Missing fullCalcOnLoad=1"
        for sh in wb.findall(".//s:sheet", ns):
            sheet_names.append(sh.attrib["name"])
        assert len(sheet_names) == 6, f"Expected 6 sheets, got {len(sheet_names)}"
        for i in range(1, 7):
            ws = ET.fromstring(zf.read(f"xl/worksheets/sheet{i}.xml"))
            for c in ws.findall(".//s:c", ns):
                f_el = c.find("s:f", ns)
                v_el = c.find("s:v", ns)
                if f_el is not None:
                    assert f_el.text and v_el is not None and v_el.text is not None, f"Incomplete formula cell in sheet {i}: {c.attrib.get('r')}"
                    float(v_el.text)  # must be finite number
                    formula_count += 1

    print(f"V64 Python 50-digit Decimal + Excel OOXML verification PASS: fixture exact match, {len(sheet_names)} sheets, {formula_count} live formula cells.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()

    if args.generate:
        data = build_all_reference_data()
        FIXTURE_PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        build_reference_workbook(data, WORKBOOK_PATH)
        print(f"Generated {FIXTURE_PATH.relative_to(ROOT)} and {WORKBOOK_PATH.relative_to(ROOT)}")

    if args.verify or not args.generate:
        return verify_all()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
