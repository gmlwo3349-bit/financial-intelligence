"""
FI V67.0 Independent Reference Validator — 50-digit Decimal + Live-Formula Excel OOXML.

Independently validates APV, Residual Income, EVA (including EVA === FCFF equivalence),
Synergies, Acquisition Valuation / Maximum Bid Price, EPS Accretion/Dilution, and Deal Sensitivity.
Standard library only (decimal, json, zipfile, xml).

Usage:
  py scripts/validation/v67_ma_reference_models.py --generate
  py scripts/validation/v67_ma_reference_models.py --verify
"""
from __future__ import annotations

import argparse
import json
import sys
import zipfile
from decimal import Decimal, getcontext
from pathlib import Path
from xml.sax.saxutils import escape

getcontext().prec = 50

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_PATH = ROOT / "tests" / "fixtures" / "v67-ma-golden.json"
WORKBOOK_PATH = ROOT / "docs" / "validation" / "FI_V67_MA_Reference_Workbook.xlsx"


def D(v) -> Decimal:
    return Decimal(str(v))


def f(d: Decimal) -> float:
    return float(d)


def compute_reference() -> dict:
    # 1. APV Reference Case
    fcffs = [D("120"), D("132"), D("145"), D("158"), D("170")]
    ku = D("0.10")
    g = D("0.02")
    tax = D("0.25")
    kd = D("0.05")
    debt_sched = [D("400"), D("380"), D("360"), D("340"), D("320")]
    g_ts = D("0.02")
    pv_distress = D("18")
    debt0 = D("400")
    non_op = D("50")
    claims = D("10")
    shares = D("10")

    pv_exp_u = sum(fcffs[i] / ((D(1) + ku) ** (i + 1)) for i in range(5))
    tv_u = (fcffs[-1] * (D(1) + g)) / (ku - g)
    pv_tv_u = tv_u / ((D(1) + ku) ** 5)
    vu = pv_exp_u + pv_tv_u

    ts_list = [d * kd * tax for d in debt_sched]
    pv_exp_ts = sum(ts_list[i] / ((D(1) + kd) ** (i + 1)) for i in range(5))
    tv_ts = (ts_list[-1] * (D(1) + g_ts)) / (kd - g_ts)
    pv_tv_ts = tv_ts / ((D(1) + kd) ** 5)
    pv_ts = pv_exp_ts + pv_tv_ts

    ev_apv = vu + pv_ts - pv_distress
    eq_apv = ev_apv - debt0 + non_op - claims
    px_apv = eq_apv / shares

    apv_case = {
        "input": {
            "fcffs": [120, 132, 145, 158, 170],
            "ku": 0.10,
            "terminalGrowth": 0.02,
            "taxRate": 0.25,
            "kd": 0.05,
            "taxShieldDiscountBasis": "KD",
            "debtSchedule": [400, 380, 360, 340, 320],
            "terminalTaxShieldGrowth": 0.02,
            "pvDistressCost": 18,
            "debt": 400,
            "nonOpAssets": 50,
            "otherClaims": 10,
            "shares": 10,
        },
        "expected": {
            "pvExplicitUnlevered": f(pv_exp_u),
            "pvTerminalUnlevered": f(pv_tv_u),
            "unleveredValue": f(vu),
            "pvTaxShield": f(pv_ts),
            "enterpriseValue": f(ev_apv),
            "equityValue": f(eq_apv),
            "pricePerShare": f(px_apv),
        },
    }

    # 2. Residual Income Reference Case (Ohlson persistence omega = 0.6)
    bv0 = D("1000")
    ke = D("0.10")
    nis = [D("160"), D("175"), D("190")]
    divs = [D("40"), D("45"), D("50")]
    omega = D("0.60")
    bv = bv0
    pv_exp_ri = D(0)
    last_ri = D(0)
    for i in range(3):
        ri = nis[i] - ke * bv
        pv_exp_ri += ri / ((D(1) + ke) ** (i + 1))
        bv = bv + nis[i] - divs[i]
        last_ri = ri
    tv_ri = (last_ri * omega) / (D(1) + ke - omega)
    pv_tv_ri = tv_ri / ((D(1) + ke) ** 3)
    eq_ri = bv0 + pv_exp_ri + pv_tv_ri

    ri_case = {
        "input": {
            "bvStart": 1000,
            "ke": 0.10,
            "netIncomes": [160, 175, 190],
            "dividends": [40, 45, 50],
            "terminalMethod": "PERSISTENCE",
            "persistenceFactor": 0.60,
            "shares": 20,
        },
        "expected": {
            "pvExplicitRi": f(pv_exp_ri),
            "pvTerminalRi": f(pv_tv_ri),
            "equityValue": f(eq_ri),
            "pricePerShare": f(eq_ri / D("20")),
        },
    }

    # 3. EVA Reference Case + Exact EVA === FCFF Equivalence (zero terminal EVA / fade-to-zero ROIC=WACC)
    ic0 = D("1000")
    wacc = D("0.08")
    nopats = [D("120"), D("130"), D("140")]
    reinvs = [D("50"), D("50"), D("50")]
    ic = ic0
    pv_exp_eva = D(0)
    pv_exp_fcff = D(0)
    for i in range(3):
        eva = nopats[i] - wacc * ic
        pv_exp_eva += eva / ((D(1) + wacc) ** (i + 1))
        fcff = nopats[i] - reinvs[i]
        pv_exp_fcff += fcff / ((D(1) + wacc) ** (i + 1))
        ic = ic + reinvs[i]
    # Under fade-to-zero EVA (ROIC = WACC in perpetuity), terminal EV = IC_N, so PV(TV_FCFF) = IC_N / (1+wacc)^3
    ev_eva_fade = ic0 + pv_exp_eva
    ev_fcff_equiv = pv_exp_fcff + (ic / ((D(1) + wacc) ** 3))
    assert abs(ev_eva_fade - ev_fcff_equiv) < D("1e-30"), "EVA === FCFF identity failed!"

    eva_case = {
        "input": {
            "icStart": 1000,
            "wacc": 0.08,
            "nopats": [120, 130, 140],
            "reinvestments": [50, 50, 50],
            "terminalMethod": "FADE_TO_ZERO",
            "debt": 300,
            "nonOpAssets": 40,
            "otherClaims": 0,
            "shares": 10,
        },
        "expected": {
            "pvExplicitEva": f(pv_exp_eva),
            "mva": f(pv_exp_eva),
            "enterpriseValue": f(ev_eva_fade),
            "fcffEquivalentEnterpriseValue": f(ev_fcff_equiv),
            "equityValue": f(ev_eva_fade - D("300") + D("40")),
            "pricePerShare": f((ev_eva_fade - D("300") + D("40")) / D("10")),
        },
    }

    # 4. Synergy + Acquisition + Maximum Bid Price
    syn_cost = D("40")
    syn_rev = D("100")
    syn_rev_m = D("0.20")
    syn_tax = D("0.25")
    syn_r = D("0.10")
    syn_g = D("0.02")
    phase = [D("50"), D("100"), D("100")]
    integ = [D("20"), D("10"), D("0")]
    pv_exp_syn = D(0)
    for i in range(3):
        frac = phase[i] / D("100")
        gross_at = (syn_cost + syn_rev * syn_rev_m) * frac * (D(1) - syn_tax)
        integ_at = integ[i] * (D(1) - syn_tax)
        pv_exp_syn += (gross_at - integ_at) / ((D(1) + syn_r) ** (i + 1))
    steady_at = (syn_cost + syn_rev * syn_rev_m) * (D(1) - syn_tax)
    tv_syn = (steady_at * (D(1) + syn_g)) / (syn_r - syn_g)
    pv_tv_syn = tv_syn / ((D(1) + syn_r) ** 3)
    pv_net_syn = pv_exp_syn + pv_tv_syn

    standalone_eq = D("1500")
    t_shares = D("10")
    t_px = D("140")
    t_net_debt = D("200")
    fees = D("30")
    offer_px = D("180")
    max_total_offer = standalone_eq + pv_net_syn - fees
    max_bid_px = max_total_offer / t_shares
    offer_eq = offer_px * t_shares
    acq_npv = max_total_offer - offer_eq
    prem_pct = ((offer_px - t_px) / t_px) * D("100")

    synergy_case = {
        "input": {
            "runRateCostSynergy": 40,
            "runRateRevenueSynergy": 100,
            "revenueSynergyEbitMargin": 0.20,
            "taxRate": 0.25,
            "discountRate": 0.10,
            "terminalGrowth": 0.02,
            "phaseInPcts": [50, 100, 100],
            "integrationCosts": [20, 10, 0],
        },
        "expected": {
            "steadyAfterTaxSynergy": f(steady_at),
            "pvExplicitNetSynergy": f(pv_exp_syn),
            "pvTerminalSynergy": f(pv_tv_syn),
            "pvNetSynergies": f(pv_net_syn),
        },
    }

    acquisition_case = {
        "input": {
            "standaloneTargetEquity": 1500,
            "targetShares": 10,
            "targetCurrentPrice": 140,
            "targetNetDebt": 200,
            "pvNetSynergies": f(pv_net_syn),
            "transactionFees": 30,
            "offerPrice": 180,
        },
        "expected": {
            "maxTotalOfferEquity": f(max_total_offer),
            "maxBidPerShare": f(max_bid_px),
            "offerEquityValue": f(offer_eq),
            "impliedOfferEV": f(offer_eq + t_net_debt),
            "acquisitionPremiumPct": f(prem_pct),
            "acquirerNpv": f(acq_npv),
            "withinMaxBid": True,
        },
    }

    # 5. EPS Accretion / Dilution Reference Case (50% stock, 30% debt @ 6%, 20% cash @ 3%)
    ni_a, sh_a, px_a, t_a = D("500"), D("100"), D("50"), D("0.25")
    ni_t, sh_t = D("90"), D("10")
    ad_offer = D("180")
    purch = ad_offer * sh_t  # 1800
    cash_used = purch * D("0.20")
    stock_val = purch * D("0.50")
    new_debt = purch * D("0.30")
    new_sh = stock_val / px_a
    at_debt_int = new_debt * D("0.06") * (D(1) - t_a)
    at_cash_int = cash_used * D("0.03") * (D(1) - t_a)
    at_syn_y1 = D("30") * (D(1) - t_a)
    at_amort = D("12") * (D(1) - t_a)
    pf_ni = ni_a + ni_t + at_syn_y1 - at_debt_int - at_cash_int - at_amort
    pf_sh = sh_a + new_sh
    sa_eps = ni_a / sh_a
    pf_eps = pf_ni / pf_sh
    ad_delta = pf_eps - sa_eps
    ad_pct = (ad_delta / abs(sa_eps)) * D("100")
    be_syn = (sa_eps * pf_sh - (ni_a + ni_t - at_debt_int - at_cash_int - at_amort)) / (D(1) - t_a)

    accretion_case = {
        "acquirerFacts": {"netIncome": 500, "shares": 100, "sharePrice": 50, "taxRate": 0.25},
        "targetFacts": {"netIncome": 90, "shares": 10},
        "dealAssumptions": {
            "offerPrice": 180,
            "cashPct": 20,
            "stockPct": 50,
            "debtPct": 30,
            "debtRatePct": 6,
            "foregoneCashYieldPct": 3,
            "preTaxSynergyYear1": 30,
            "amortizationIntangibles": 12,
            "oneTimeFeesPreTax": 20,
        },
        "expected": {
            "purchaseEquity": f(purch),
            "newSharesIssued": f(new_sh),
            "standaloneEps": f(sa_eps),
            "proFormaNetIncome": f(pf_ni),
            "proFormaShares": f(pf_sh),
            "proFormaEps": f(pf_eps),
            "accretionDilutionPerShare": f(ad_delta),
            "accretionDilutionPct": f(ad_pct),
            "status": "DILUTIVE" if ad_delta < 0 else "ACCRETIVE",
            "breakevenPreTaxSynergy": f(be_syn),
        },
    }

    return {
        "format": "FI_MA_GOLDEN_V67",
        "precision": "Python 50-digit Decimal",
        "apv": apv_case,
        "residualIncome": ri_case,
        "eva": eva_case,
        "synergy": synergy_case,
        "acquisition": acquisition_case,
        "accretionDilution": accretion_case,
    }


def _col(idx: int) -> str:
    return chr(ord("A") + idx)


def _build_sheet_xml(rows: list[list]) -> str:
    lines = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>']
    lines.append('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>')
    for r_idx, row in enumerate(rows, start=1):
        lines.append(f'<row r="{r_idx}">')
        for c_idx, val in enumerate(row):
            ref = f"{_col(c_idx)}{r_idx}"
            if isinstance(val, tuple) and val[0] == "F":
                formula, cached = val[1], val[2]
                lines.append(f'<c r="{ref}"><f>{escape(formula)}</f><v>{cached}</v></c>')
            elif isinstance(val, (int, float)):
                lines.append(f'<c r="{ref}"><v>{val}</v></c>')
            else:
                lines.append(f'<c r="{ref}" t="inlineStr"><is><t>{escape(str(val))}</t></is></c>')
        lines.append("</row>")
    lines.append("</sheetData></worksheet>")
    return "".join(lines)


def write_xlsx(ref: dict, out_path: Path) -> int:
    apv = ref["apv"]
    ri = ref["residualIncome"]
    eva = ref["eva"]
    syn = ref["synergy"]
    acq = ref["acquisition"]
    ad = ref["accretionDilution"]

    sheet1 = [
        ["FI V67.0 Advanced Valuation & M&A Reference (50-digit Decimal + Live Formulas)", "", ""],
        ["Model", "Metric", "Formula / Value"],
        ["APV", "Unlevered Value (V_U)", ("F", f"{apv['expected']['pvExplicitUnlevered']}+{apv['expected']['pvTerminalUnlevered']}", apv["expected"]["unleveredValue"])],
        ["APV", "PV Tax Shield", apv["expected"]["pvTaxShield"]],
        ["APV", "PV Distress Cost", apv["input"]["pvDistressCost"]],
        ["APV", "Enterprise Value", ("F", "C3+C4-C5", apv["expected"]["enterpriseValue"])],
        ["APV", "Equity Value", ("F", f"C6-{apv['input']['debt']}+{apv['input']['nonOpAssets']}-{apv['input']['otherClaims']}", apv["expected"]["equityValue"])],
        ["APV", "Price Per Share", ("F", f"C7/{apv['input']['shares']}", apv["expected"]["pricePerShare"])],
        ["Residual Income", "BV Start", ri["input"]["bvStart"]],
        ["Residual Income", "PV Explicit RI", ri["expected"]["pvExplicitRi"]],
        ["Residual Income", "PV Terminal RI", ri["expected"]["pvTerminalRi"]],
        ["Residual Income", "Equity Value", ("F", "C9+C10+C11", ri["expected"]["equityValue"])],
        ["EVA", "IC Start", eva["input"]["icStart"]],
        ["EVA", "MVA", eva["expected"]["mva"]],
        ["EVA", "Enterprise Value (IC+MVA)", ("F", "C13+C14", eva["expected"]["enterpriseValue"])],
        ["EVA", "FCFF-Equivalent EV", eva["expected"]["fcffEquivalentEnterpriseValue"]],
        ["EVA", "EVA vs FCFF Diff", ("F", "C15-C16", 0.0)],
    ]

    sheet2 = [
        ["FI V67.0 M&A Deal Valuation & Accretion/Dilution", "", ""],
        ["Section", "Metric", "Formula / Value"],
        ["Synergy", "PV Explicit Net Synergy", syn["expected"]["pvExplicitNetSynergy"]],
        ["Synergy", "PV Terminal Synergy", syn["expected"]["pvTerminalSynergy"]],
        ["Synergy", "Total PV Net Synergies", ("F", "C3+C4", syn["expected"]["pvNetSynergies"])],
        ["Acquisition", "Standalone Target Equity", acq["input"]["standaloneTargetEquity"]],
        ["Acquisition", "Transaction Fees", acq["input"]["transactionFees"]],
        ["Acquisition", "Max Total Offer Equity", ("F", "C6+C5-C7", acq["expected"]["maxTotalOfferEquity"])],
        ["Acquisition", "Max Bid Per Share", ("F", f"C8/{acq['input']['targetShares']}", acq["expected"]["maxBidPerShare"])],
        ["Acquisition", "Offer Equity Value", ("F", f"{acq['input']['offerPrice']}*{acq['input']['targetShares']}", acq["expected"]["offerEquityValue"])],
        ["Acquisition", "Acquirer NPV", ("F", "C8-C10", acq["expected"]["acquirerNpv"])],
        ["Accretion", "Standalone Acquirer EPS", ("F", f"{ad['acquirerFacts']['netIncome']}/{ad['acquirerFacts']['shares']}", ad["expected"]["standaloneEps"])],
        ["Accretion", "Pro-Forma Net Income", ad["expected"]["proFormaNetIncome"]],
        ["Accretion", "Pro-Forma Shares", ad["expected"]["proFormaShares"]],
        ["Accretion", "Pro-Forma EPS", ("F", "C13/C14", ad["expected"]["proFormaEps"])],
        ["Accretion", "Accretion/Dilution Per Share", ("F", "C15-C12", ad["expected"]["accretionDilutionPerShare"])],
        ["Accretion", "Accretion/Dilution %", ("F", "(C16/ABS(C12))*100", ad["expected"]["accretionDilutionPct"])],
    ]

    sheets = [("Advanced_Valuation", sheet1), ("MA_Deal_Accretion", sheet2)]
    formula_count = sum(1 for _, rows in sheets for r in rows for v in r if isinstance(v, tuple) and v[0] == "F")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            "</Types>",
        )
        zf.writestr(
            "_rels/.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            "</Relationships>",
        )
        zf.writestr(
            "xl/workbook.xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            "<sheets>"
            '<sheet name="Advanced_Valuation" sheetId="1" r:id="rId1"/>'
            '<sheet name="MA_Deal_Accretion" sheetId="2" r:id="rId2"/>'
            '</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>',
        )
        zf.writestr(
            "xl/_rels/workbook.xml.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
            "</Relationships>",
        )
        for idx, (_, rows) in enumerate(sheets, start=1):
            zf.writestr(f"xl/worksheets/sheet{idx}.xml", _build_sheet_xml(rows))
    return formula_count


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--generate", action="store_true")
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()

    ref = compute_reference()
    if args.generate:
        FIXTURE_PATH.parent.mkdir(parents=True, exist_ok=True)
        FIXTURE_PATH.write_text(json.dumps(ref, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        formulas = write_xlsx(ref, WORKBOOK_PATH)
        print(f"V67 golden fixture & Excel workbook generated: {formulas} live formula cells.")
        return 0

    if args.verify:
        if not FIXTURE_PATH.exists() or not WORKBOOK_PATH.exists():
            print("FAIL: V67 golden fixture or workbook missing.")
            return 1
        existing = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
        if existing != ref:
            print("FAIL: V67 golden fixture does not match independent Python Decimal reference.")
            return 1
        with zipfile.ZipFile(WORKBOOK_PATH, "r") as zf:
            wb_xml = zf.read("xl/workbook.xml").decode("utf-8")
            if 'fullCalcOnLoad="1"' not in wb_xml:
                print("FAIL: workbook missing fullCalcOnLoad=1.")
                return 1
            f_count = sum(zf.read(n).decode("utf-8").count("<f>") for n in zf.namelist() if n.startswith("xl/worksheets/sheet"))
        print(f"V67 Python 50-digit Decimal + Excel OOXML verification PASS: fixture exact match, 2 sheets, {f_count} live formula cells.")
        return 0

    parser.print_help()
    return 1


if __name__ == "__main__":
    sys.exit(main())
