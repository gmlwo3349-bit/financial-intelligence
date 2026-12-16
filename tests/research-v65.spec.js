import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const v64Fixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'v64-public-filings-validation.json'), 'utf-8')
);

async function openApp(page) {
  await page.route('**/*.supabase.co/**', (route) => route.abort());
  await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box', { state: 'attached' });
}

function samsungPrimaryRows() {
  const f = v64Fixture.filings.samsung;
  const c = f.current_millions;
  const p = f.prior_millions;
  const m = f.unitMultiplier;
  const pairs = [
    ['BS', 'ifrs-full_Assets', '자산총계', c.assets, p.assets],
    ['BS', 'ifrs-full_Liabilities', '부채총계', c.liab, p.liab],
    ['BS', 'ifrs-full_Equity', '자본총계', c.equity, p.equity],
    ['BS', 'ifrs-full_CurrentAssets', '유동자산', c.ca, p.ca],
    ['BS', 'ifrs-full_CurrentLiabilities', '유동부채', c.cl, p.cl],
    ['IS', 'ifrs-full_Revenue', '매출액', c.rev, p.rev],
    ['IS', 'dart_OperatingIncomeLoss', '영업이익', c.op, p.op],
    ['IS', 'ifrs-full_ProfitLoss', '당기순이익', c.net, p.net],
    ['CF', 'ifrs-full_CashFlowsFromUsedInOperatingActivities', '영업활동현금흐름', c.ocf, p.ocf],
  ];
  return pairs.map(([sj_div, account_id, account_nm, curV, prevV]) => ({
    sj_div,
    account_id,
    account_nm,
    account_detail: '-',
    thstrm_amount: String(curV * m),
    frmtrm_amount: String(prevV * m),
    currency: 'KRW',
    bsns_year: f.bsnsYear,
    reprt_code: '11011',
    rcept_no: f.rceptNo,
  }));
}

test.describe('V65.0 Research Intelligence — Workspace, Thesis, Drivers, Scenarios, FvA & Valuation History', () => {
  test('1. Primary filing provenance, anti-fabrication guards, thesis persistence, account isolation & BOM backup', async ({ page }) => {
    await openApp(page);
    const samRows = samsungPrimaryRows();

    const res = await page.evaluate((rows) => {
      const api = window.fi65Research;
      localStorage.setItem('fi.library.v1', JSON.stringify({ favorites: [], history: [] }));

      const demoProv = api.verifyProvenance(rows, { name: '가상 제조기업 A', year: '2025', fs: 'CFS', source: '가상 데이터' });
      const primaryProv = api.verifyProvenance(rows, { name: '삼성전자', code: '00126380', year: '2025', fs: 'CFS', source: 'Open DART 실데이터' });
      const noReceiptProv = api.verifyProvenance(
        rows.map((r) => ({ ...r, rcept_no: '' })),
        { name: '삼성전자', code: '00126380', year: '2025', fs: 'CFS', source: 'Open DART 실데이터' }
      );

      const badNoCitation = api.validateEvidence({ sourceType: 'USER_ESTIMATE', citation: '', asOfDate: '2026-12-07' });
      const badPrimaryNoRcp = api.validateEvidence({ sourceType: 'PRIMARY_FILING', citation: 'FY25 사업보고서', asOfDate: '2026-12-07', filingReceipt: 'INVALID' });
      const goodPrimary = api.validateEvidence({ sourceType: 'PRIMARY_FILING', citation: 'FY25 감사보고서', asOfDate: '2026-02-12', filingReceipt: '20260212000001' });

      const key = api.makeCompanyKey({ code: '00126380', fs: 'CFS', currency: 'KRW' });
      const rejectNoEv = api.upsertThesis(key, { stance: 'LONG', summary: '근거 없는 주장', evidence: [] }, 'userA');
      const savedA = api.upsertThesis(key, {
        stance: 'LONG',
        summary: 'HBM 수요 확대 및 DS 마진 회복 중심의 현금흐름 개선',
        bullCase: 'AI 서버 메모리 단가 상승',
        bearCase: '파운드리 가동률 둔화',
        catalysts: ['HBM3E 출하 확대'],
        keyRisks: ['환율 변동', 'CAPEX 부담'],
        invalidationTriggers: ['DS 영업이익률 5% 하회'],
        evidence: [{ sourceType: 'PRIMARY_FILING', citation: 'FY25 연결 포괄손익계산서', filingReceipt: '20260212000001', asOfDate: '2026-02-12' }],
      }, 'userA', { name: '삼성전자', code: '00126380', year: '2025', fs: 'CFS', currency: 'KRW', provenanceStatus: primaryProv.status, rceptNo: primaryProv.rceptNo });

      const wsA = api.getWorkspace(key, 'userA');
      const wsB = api.getWorkspace(key, 'userB');

      const exported = api.exportWorkspaceJson('userA');
      const importedB = api.importWorkspaceJson('\uFEFF' + exported, 'userB');
      const wsBAfter = api.getWorkspace(key, 'userB');
      const tampered = api.importWorkspaceJson(exported.replace('HBM 수요', '변조된 논지'), 'userC');
      const badJson = api.importWorkspaceJson('{not-json', 'userC');

      return {
        demoProv,
        primaryProv,
        noReceiptProv,
        badNoCitation,
        badPrimaryNoRcp,
        goodPrimary,
        rejectNoEv,
        savedA,
        wsA,
        wsB,
        importedB,
        wsBAfter,
        tampered,
        badJson,
        libPreserved: localStorage.getItem('fi.library.v1'),
      };
    }, samRows);

    expect(res.demoProv.status).toBe('NON_PRIMARY_DEMO');
    expect(res.demoProv.isPrimaryFiling).toBe(false);
    expect(res.primaryProv.status).toBe('PRIMARY_FILING');
    expect(res.primaryProv.isPrimaryFiling).toBe(true);
    expect(res.primaryProv.rceptNo).toBe('20260212000001');
    expect(res.primaryProv.bsBalanced).toBe(true);
    expect(res.noReceiptProv.status).toBe('UNVERIFIED');

    expect(res.badNoCitation.ok).toBe(false);
    expect(res.badPrimaryNoRcp.ok).toBe(false);
    expect(res.goodPrimary.ok).toBe(true);
    expect(res.goodPrimary.evidence.tier).toBe('FACT_PRIMARY_FILING');
    expect(res.rejectNoEv.ok).toBe(false);
    expect(res.savedA.ok).toBe(true);
    expect(res.wsA.thesis.tier).toBe('USER_ASSUMPTION');
    expect(res.wsA.thesis.stance).toBe('LONG');
    expect(res.wsB).toBeNull();
    expect(res.importedB.ok).toBe(true);
    expect(res.wsBAfter.thesis.summary).toContain('HBM');
    expect(res.tampered.ok).toBe(false);
    expect(res.badJson.ok).toBe(false);
    expect(res.libPreserved).toBe(JSON.stringify({ favorites: [], history: [] }));
  });

  test('2. Evidence-linked revenue drivers, 5Y earnings forecast, V64-validated scenario reuse & financial sector block', async ({ page }) => {
    await openApp(page);
    const samSc = v64Fixture.scenarios.samsungValuation;
    const samExp = v64Fixture.expected.valuation.samsung.levered;
    const samBaseRevRaw = v64Fixture.filings.samsung.current_millions.rev * v64Fixture.filings.samsung.unitMultiplier;
    const samBaseOpRaw = v64Fixture.filings.samsung.current_millions.op * v64Fixture.filings.samsung.unitMultiplier;

    const res = await page.evaluate(({ sc, baseRevRaw, baseOpRaw }) => {
      const api = window.fi65Research;
      const auditedBaseEok = baseRevRaw / 1e8;

      // Reject driver without citation
      const badDrv = api.buildDriverForecast([{
        name: 'Unverified Segment',
        baseRevenue: 1000000,
        growthRates: [5, 5, 5, 5, 5],
        evidence: { sourceType: 'USER_ESTIMATE', citation: '', asOfDate: '2026-12-07' },
      }], auditedBaseEok);

      // Two evidence-linked drivers summing to ~90% of audited Samsung FY25 revenue (leaving explicit unallocated residual)
      const drivers = [
        {
          id: 'ds',
          name: 'DS (반도체)',
          category: 'SEGMENT_GROWTH',
          baseRevenue: 1_500_000,
          growthRates: [8, 7, 6, 5, 5],
          evidence: { sourceType: 'PRIMARY_FILING', citation: 'FY25 주석 30 부문별 공시', filingReceipt: '20260212000001', asOfDate: '2026-02-12' },
        },
        {
          id: 'dx',
          name: 'DX (모바일·가전)',
          category: 'SEGMENT_GROWTH',
          baseRevenue: 1_500_000,
          growthRates: [4, 4, 4, 3, 3],
          evidence: { sourceType: 'PRIMARY_FILING', citation: 'FY25 주석 30 부문별 공시', filingReceipt: '20260212000001', asOfDate: '2026-02-12' },
        },
      ];
      const drvRes = api.buildDriverForecast(drivers, auditedBaseEok);
      const earnRes = api.buildEarningsForecast(drvRes, {
        baseYear: 2025,
        ebitMarginPct: sc.margin,
        taxRatePct: sc.tax,
        daRatePct: sc.da,
        capexRatePct: sc.capex,
        nwcRatePct: sc.nwc,
        interestExpense: sc.fcfeInterestExpense,
        shares: sc.shares,
      });
      const earnNoShares = api.buildEarningsForecast(drvRes, {
        baseYear: 2025,
        ebitMarginPct: sc.margin,
        taxRatePct: sc.tax,
        daRatePct: sc.da,
        capexRatePct: sc.capex,
        nwcRatePct: sc.nwc,
      });

      const baseObj = { rev: baseRevRaw, op: baseOpRaw };
      const baseSc = api.evaluateScenario({
        name: 'Base',
        sector: 'nonfinancial',
        params: sc,
        exitMultiple: sc.exitMultiple,
        interestExpense: sc.fcfeInterestExpense,
        netBorrowing: sc.fcfeNetBorrowing,
      }, baseObj);

      const cmp = api.compareScenarios([
        { name: 'Bear', sector: 'nonfinancial', params: { ...sc, growth: 3.0, margin: 11.0 } },
        { name: 'Base', sector: 'nonfinancial', params: sc, exitMultiple: sc.exitMultiple },
        { name: 'Bull', sector: 'nonfinancial', params: { ...sc, growth: 9.0, margin: 15.0 } },
      ], baseObj);

      const bankBlocked = api.evaluateScenario({ name: 'JPM Bank', sector: 'financial', params: sc }, baseObj);

      return { badDrv, drvRes, earnRes, earnNoShares, baseSc, cmp, bankBlocked };
    }, { sc: samSc, baseRevRaw: samBaseRevRaw, baseOpRaw: samBaseOpRaw });

    expect(res.badDrv.ok).toBe(false);
    expect(res.drvRes.ok).toBe(true);
    expect(res.drvRes.driverBaseSum).toBe(3_000_000);
    expect(Math.abs(res.drvRes.unallocatedResidual - (samBaseRevRaw / 1e8 - 3_000_000))).toBeLessThanOrEqual(1e-6);
    expect(res.drvRes.yearlyTotals[0]).toBeCloseTo(1_500_000 * 1.08 + 1_500_000 * 1.04, 6);

    expect(res.earnRes.ok).toBe(true);
    expect(res.earnRes.rows.length).toBe(5);
    expect(res.earnRes.rows[0].year).toBe(2026);
    expect(res.earnRes.rows[0].eps).toBeGreaterThan(0);
    expect(res.earnNoShares.rows[0].eps).toBeNull(); // no imputation when shares missing

    // Exact parity with V64 50-digit Decimal Samsung levered valuation!
    expect(res.baseSc.ok).toBe(true);
    expect(Math.abs(res.baseSc.wacc - samExp.wacc)).toBeLessThanOrEqual(1e-9);
    expect(Math.abs(res.baseSc.ev - samExp.ev)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(res.baseSc.equity - samExp.equity)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(res.baseSc.price - samExp.price)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(res.baseSc.fcfe.price - samExp.fcfe.price)).toBeLessThanOrEqual(1e-6);
    expect(res.baseSc.blendedTarget).toBeUndefined();

    // Bull > Base > Bear ordering & no arbitrary blendedTarget
    expect(res.cmp.ok).toBe(true);
    expect(res.cmp.blendedTarget).toBeUndefined();
    const bear = res.cmp.rows.find((r) => r.name === 'Bear');
    const base = res.cmp.rows.find((r) => r.name === 'Base');
    const bull = res.cmp.rows.find((r) => r.name === 'Bull');
    expect(bull.price).toBeGreaterThan(base.price);
    expect(base.price).toBeGreaterThan(bear.price);

    // Financial sector strictly blocked from FCFF DCF
    expect(res.bankBlocked.ok).toBe(false);
    expect(res.bankBlocked.blockedBySector).toBe(true);
    expect(res.bankBlocked.recommendedModels).toEqual(expect.arrayContaining(['PBR', 'FCFE_DCF', 'DDM']));
  });

  test('3. Forecast-vs-Actual variance/MAE/MAPE/bias, valuation history diff & lazy responsive UI (320-1440px)', async ({ page }) => {
    const jsErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    await openApp(page);

    // Verify lazy mount: #fi65Panel MUST NOT exist on initial overview page
    expect(await page.locator('#fi65Panel').count()).toBe(0);

    const apiChecks = await page.evaluate(() => {
      const api = window.fi65Research;
      const key = '00126380::CFS::KRW';
      const forecastRows = [
        { year: 2026, rev: 3500000, ebit: 450000, netIncome: 400000, eps: 6700, fcff: 250000 },
        { year: 2027, rev: 3700000, ebit: 480000, netIncome: 430000, eps: 7200, fcff: 270000 },
      ];
      // Reject actual without receipt or sourceNote
      const badActual = api.recordActual(key, { year: 2026, actualRev: 3600000 }, 'fvaScope');
      api.recordActual(key, { year: 2026, actualRev: 3675000, actualEbit: 441000, actualNetIncome: null, filingReceipt: '20270315000001' }, 'fvaScope');
      api.recordActual(key, { year: 2027, actualRev: 3626000, actualEbit: 482400, actualNetIncome: 430000, filingReceipt: '20280315000001' }, 'fvaScope');

      const ws = api.getWorkspace(key, 'fvaScope');
      const fva = api.computeForecastVsActual(forecastRows, ws.actuals);

      const s1 = api.recordValuationSnapshot(key, {
        scenarioName: 'Base',
        provenanceStatus: 'PRIMARY_FILING',
        rceptNo: '20260212000001',
        wacc: 0.085,
        ke: 0.09,
        ev: 4200000,
        equity: 5000000,
        price: 83755,
        assumptionsSummary: { growth: 6.0, margin: 13.0, tg: 2.0 },
      }, 'fvaScope');
      const s2 = api.recordValuationSnapshot(key, {
        scenarioName: 'Base',
        provenanceStatus: 'PRIMARY_FILING',
        rceptNo: '20260212000001',
        wacc: 0.080,
        ke: 0.085,
        ev: 4600000,
        equity: 5400000,
        price: 90455,
        assumptionsSummary: { growth: 6.0, margin: 14.0, tg: 2.0 },
      }, 'fvaScope');
      const hist = api.getValuationHistory(key, 'fvaScope');
      const diff = api.diffValuationSnapshots(s1.snapshot, s2.snapshot);

      return { badActual, fva, histLen: hist.length, diff };
    });

    expect(apiChecks.badActual.ok).toBe(false);
    expect(apiChecks.fva.matchedPeriods).toBe(2);
    // 2026 rev: (3675000 - 3500000)/3500000 = +5.0% BEAT; 2027 rev: (3626000 - 3700000)/3700000 = -2.0% MISS
    expect(apiChecks.fva.periods[0].metrics.rev.direction).toBe('BEAT');
    expect(apiChecks.fva.periods[0].metrics.rev.variancePct).toBeCloseTo(5.0, 6);
    expect(apiChecks.fva.periods[0].metrics.netIncome.direction).toBe('MISSING'); // null non-imputation
    expect(apiChecks.fva.periods[1].metrics.rev.direction).toBe('MISS');
    expect(apiChecks.fva.periods[1].metrics.ebit.direction).toBe('INLINE'); // +0.5% within +/-1%
    expect(apiChecks.fva.summary.rev.mapePct).toBeCloseTo(3.5, 6);
    expect(apiChecks.fva.summary.rev.biasPct).toBeCloseTo(1.5, 6);
    expect(apiChecks.fva.summary.rev.hitRate5Pct).toBeCloseTo(100.0, 6);

    expect(apiChecks.histLen).toBe(2);
    expect(apiChecks.diff.ok).toBe(true);
    expect(apiChecks.diff.evDelta).toBe(400000);
    expect(apiChecks.diff.waccDeltaBps).toBeCloseTo(-50, 6);
    expect(apiChecks.diff.assumptionsChanged).toEqual([{ key: 'margin', from: 13.0, to: 14.0 }]);

    // Navigate to research page -> #fi65Panel mounts lazily, switches all 5 tabs, saves thesis & stays overflow-free
    await page.evaluate(() => document.querySelector('button.nav-item[data-target="research"]')?.click());
    await expect(page.locator('#fi65Panel')).toBeVisible();

    for (const tab of ['drivers', 'scenarios', 'fva', 'history', 'thesis']) {
      await page.click(`#fi65Panel .fi65-tab[data-fi65tab="${tab}"]`);
      await expect(page.locator(`#fi65Panel .fi65-tab[data-fi65tab="${tab}"]`)).toHaveAttribute('aria-selected', 'true');
    }

    for (const width of [1440, 1024, 430, 390, 320]) {
      await page.setViewportSize({ width, height: width <= 760 ? 844 : 900 });
      await page.waitForTimeout(40);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(ov, `V65 overflow at ${width}px`).toBeLessThanOrEqual(2);
    }

    expect(jsErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
