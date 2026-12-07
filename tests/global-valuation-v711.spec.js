import { test, expect } from '@playwright/test';

test.describe('V71.1 Global Valuation — USD FCFF/FCFE DCF, APV, EVA, RI, Reverse DCF & Monte Carlo', () => {
  test('Computes USD FCFF, FCFE (with unlevered equivalence), APV, EVA, RI (JPM financial), Reverse DCF & Seeded Monte Carlo accurately', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.fi711Valuation && window.fi67Ma));

    const out = await page.evaluate(() => {
      const v = window.fi711Valuation;
      const marketProvenance = { asOfDate: '2025-11-01', source: 'NYSE/NASDAQ Official Close' };

      // 1. AAPL-like USD FCFF DCF (explicit base units = USD)
      const fcffInput = {
        currency: 'USD',
        discountRateCurrency: 'USD',
        sector: 'nonfinancial',
        baseRev: 391035e6,
        growth: 6.0,
        margin: 31.5,
        tax: 21.0,
        da: 3.0,
        capex: 2.5,
        nwc: 1.0,
        rf: 4.25,
        erp: 5.0,
        beta: 1.15,
        kd: 4.8,
        wd: 10.0,
        tg: 2.5,
        debt: 106629e6,
        cash: 65171e6,
        claims: 0,
        sharesObj: { actualEnding: 15116786000, weightedDiluted: 15408095000 },
        shareBasis: 'actualEnding',
        marketPrice: 225.0,
        marketProvenance,
      };
      const fcff = v.runUsdFcffDcf(fcffInput);

      // 2. Unlevered FCFF === FCFE mathematical identity check
      const unlevBase = {
        currency: 'USD',
        discountRateCurrency: 'USD',
        sector: 'nonfinancial',
        baseRev: 100000e6,
        growth: 5.0,
        margin: 25.0,
        tax: 21.0,
        da: 4.0,
        capex: 5.0,
        nwc: 2.0,
        rf: 4.2,
        erp: 5.0,
        beta: 1.0,
        kd: 4.5,
        wd: 0.0,
        tg: 2.5,
        debt: 0,
        cash: 0,
        claims: 0,
        interestExpense: 0,
        netBorrowing: 0,
        shares: 1000000000,
      };
      const unlevFcff = v.runUsdFcffDcf(unlevBase);
      const unlevFcfe = v.runUsdFcfeDcf(unlevBase);

      // 3. USD APV (delegated to V67 fi67Ma.computeApv) + WACC double-count block
      const apv = v.runUsdApv({
        currency: 'USD',
        discountRateCurrency: 'USD',
        sector: 'nonfinancial',
        fcffs: fcff.forecast.map((r) => r.fcff),
        ku: 0.095,
        kd: 0.048,
        taxRate: 0.21,
        terminalGrowth: 0.025,
        debtSchedule: Array(5).fill(106629e6),
        terminalDebt: 106629e6,
        debt: 106629e6,
        nonOpAssets: 65171e6,
        otherClaims: 0,
        shares: 15116786000,
      });
      const apvDoubleCount = v.runUsdApv({
        currency: 'USD',
        discountRateCurrency: 'USD',
        sector: 'nonfinancial',
        fcffs: fcff.forecast.map((r) => r.fcff),
        ku: 0.095,
        kd: 0.048,
        taxRate: 0.21,
        useWaccAsUnleveredRate: true,
      });

      // 4. USD EVA (delegated to V67 fi67Ma.computeEva)
      const eva = v.runUsdEva({
        currency: 'USD',
        discountRateCurrency: 'USD',
        sector: 'nonfinancial',
        investedCapital0: 100000e6,
        nopats: [22000e6, 23500e6, 25000e6, 26500e6, 28000e6],
        reinvestments: [4000e6, 4200e6, 4400e6, 4600e6, 4800e6],
        wacc: 0.09,
        terminalGrowth: 0.025,
        debt: 20000e6,
        nonOpAssets: 10000e6,
        otherClaims: 0,
        shares: 1000000000,
      });

      // 5. USD Residual Income for Financial Institution (JPM)
      const jpmRi = v.runUsdResidualIncome({
        currency: 'USD',
        discountRateCurrency: 'USD',
        sector: 'financial',
        bookEquity0: 344758e6,
        netIncomes: [58000e6, 60000e6, 62000e6, 64000e6, 66000e6],
        dividends: [15000e6, 16000e6, 17000e6, 18000e6, 19000e6],
        ke: 0.10,
        terminalGrowth: 0.025,
        shares: 2800000000,
      });

      // 6. USD Reverse DCF (exact round-trip recovery of growth = 6.0%)
      const revDcf = v.runUsdReverseDcf({
        ...fcffInput,
        targetPrice: fcff.perShare,
        lowGrowth: -10,
        highGrowth: 25,
      });

      // 7. USD Seeded Correlated Monte Carlo (deterministic repeatability)
      const mc1 = v.runUsdMonteCarlo({ ...fcffInput, draws: 200, seed: 20260711 });
      const mc2 = v.runUsdMonteCarlo({ ...fcffInput, draws: 200, seed: 20260711 });

      // 8. Lazy UI panel mount on valuation page
      document.querySelector('.nav-item[data-target="valuation"]')?.click();
      const panel = v.mountPanel();
      const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;

      return { fcff, unlevFcff, unlevFcfe, apv, apvDoubleCount, eva, jpmRi, revDcf, mc1, mc2, hasPanel: !!panel, overflow };
    });

    // FCFF checks
    expect(out.fcff.ok).toBe(true);
    expect(out.fcff.currency).toBe('USD');
    expect(out.fcff.shareBasis).toBe('actualEnding');
    expect(out.fcff.shares).toBe(15116786000);
    expect(out.fcff.ev).toBeGreaterThan(0);
    expect(out.fcff.perShare).toBeCloseTo(out.fcff.equityValue / 15116786000, 6);
    expect(out.fcff.sensitivity.length).toBe(5);
    expect(out.fcff.sensitivityUnit).toBe('USD/share');

    // Unlevered FCFF === FCFE identity
    expect(out.unlevFcff.ok).toBe(true);
    expect(out.unlevFcfe.ok).toBe(true);
    expect(out.unlevFcfe.debtBridgeDeducted).toBe(false);
    expect(out.unlevFcff.equityValue).toBeCloseTo(out.unlevFcfe.equityValue, 2);
    expect(out.unlevFcff.perShare).toBeCloseTo(out.unlevFcfe.perShare, 6);

    // APV + WACC double-count guard
    expect(out.apv.ok).toBe(true);
    expect(out.apv.currency).toBe('USD');
    expect(out.apv.perShare).toBeGreaterThan(0);
    expect(out.apvDoubleCount.ok).toBe(false);

    // EVA
    expect(out.eva.ok).toBe(true);
    expect(out.eva.currency).toBe('USD');
    expect(out.eva.perShare).toBeGreaterThan(0);

    // JPM Financial Residual Income
    expect(out.jpmRi.ok).toBe(true);
    expect(out.jpmRi.sector).toBe('financial');
    expect(out.jpmRi.perShare).toBeGreaterThan(0);

    // Reverse DCF exact convergence
    expect(out.revDcf.ok).toBe(true);
    expect(out.revDcf.converged).toBe(true);
    expect(out.revDcf.impliedGrowthPct).toBeCloseTo(6.0, 3);
    expect(Math.abs(out.revDcf.residualError)).toBeLessThan(1e-2);

    // Seeded Monte Carlo determinism
    expect(out.mc1.ok).toBe(true);
    expect(out.mc1.validDraws).toBeGreaterThan(150);
    expect(out.mc1.stats.p50).toBeCloseTo(out.mc2.stats.p50, 10);
    expect(out.mc1.stats.p10).toBeLessThan(out.mc1.stats.p50);
    expect(out.mc1.stats.p50).toBeLessThan(out.mc1.stats.p90);

    // UI & layout
    expect(out.hasPanel).toBe(true);
    expect(out.overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('Enforces currency-consistent discount rates, share-count integrity, sector blocks, market provenance & anti-sample guards', async ({ page }) => {
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.fi711Valuation && window.fi67Ma));

    const guards = await page.evaluate(() => {
      const v = window.fi711Valuation;
      const validBase = {
        currency: 'USD',
        discountRateCurrency: 'USD',
        sector: 'nonfinancial',
        baseRev: 100000e6,
        growth: 5,
        margin: 20,
        tax: 21,
        da: 3,
        capex: 4,
        nwc: 1,
        rf: 4.2,
        erp: 5.0,
        beta: 1.0,
        kd: 4.8,
        wd: 15,
        tg: 2.5,
        debt: 10000e6,
        cash: 5000e6,
        claims: 0,
        shares: 1000000000,
      };

      return {
        // 1. Discount rate currency mismatch (USD cash flows + KRW discount rate)
        curMismatch: v.runUsdFcffDcf({ ...validBase, discountRateCurrency: 'KRW' }),
        // 2. Missing discount rate currency
        curMissing: v.runUsdFcffDcf({ ...validBase, discountRateCurrency: undefined }),
        // 3. Invalid / missing share count
        badShares: v.runUsdFcffDcf({ ...validBase, shares: 0 }),
        // 4. Financial sector blocks FCFF, APV, EVA
        finFcff: v.runUsdFcffDcf({ ...validBase, sector: 'financial' }),
        finApv: v.runUsdApv({ currency: 'USD', discountRateCurrency: 'USD', sector: 'financial', fcffs: [1, 2, 3] }),
        finEva: v.runUsdEva({ currency: 'USD', discountRateCurrency: 'USD', sector: 'financial', investedCapital0: 100, nopats: [10], reinvestments: [2], wacc: 0.08 }),
        // 5. Mixed sector requires explicit confirmation
        mixedUnconfirmed: v.runUsdFcffDcf({ ...validBase, sector: 'mixed' }),
        mixedConfirmed: v.runUsdFcffDcf({ ...validBase, sector: 'mixed', confirmMixedSector: true }),
        // 6. Market price / Reverse DCF without marketProvenance blocked
        missingMarketProv: v.runUsdFcffDcf({ ...validBase, marketPrice: 200 }),
        missingRevProv: v.runUsdReverseDcf({ ...validBase, targetPrice: 200 }),
        // 7. Missing explicit assumption blocked (no silent default)
        missingCapex: v.runUsdFcffDcf({ ...validBase, capex: undefined }),
        // 8. Sample-data contamination blocked
        sampleFlag: v.runUsdFcffDcf({ ...validBase, isSample: true }),
        sampleSource: v.runUsdFcffDcf({ ...validBase, filingSource: '가상 데이터' }),
        // 9. Non-PSD correlation matrix blocked in Monte Carlo
        nonPsdMc: v.runUsdMonteCarlo({
          ...validBase,
          draws: 50,
          corr: [
            [1, 0.95, 0.95, 0.95],
            [0.95, 1, -0.95, 0.95],
            [0.95, -0.95, 1, 0.95],
            [0.95, 0.95, 0.95, 1],
          ],
        }),
      };
    });

    expect(guards.curMismatch.ok).toBe(false);
    expect(guards.curMismatch.error).toBe('DISCOUNT_RATE_CURRENCY_MISMATCH');
    expect(guards.curMissing.ok).toBe(false);
    expect(guards.curMissing.error).toBe('MISSING_DISCOUNT_RATE_CURRENCY');
    expect(guards.badShares.ok).toBe(false);
    expect(guards.badShares.error).toBe('MISSING_OR_INVALID_SHARE_COUNT');
    expect(guards.finFcff.ok).toBe(false);
    expect(guards.finFcff.error).toBe('SECTOR_BLOCKED_FINANCIAL_EV');
    expect(guards.finApv.ok).toBe(false);
    expect(guards.finApv.error).toBe('SECTOR_BLOCKED_FINANCIAL_EV');
    expect(guards.finEva.ok).toBe(false);
    expect(guards.finEva.error).toBe('SECTOR_BLOCKED_FINANCIAL_EV');
    expect(guards.mixedUnconfirmed.ok).toBe(false);
    expect(guards.mixedUnconfirmed.error).toBe('MIXED_SECTOR_CONFIRMATION_REQUIRED');
    expect(guards.mixedConfirmed.ok).toBe(true);
    expect(guards.mixedConfirmed.warnings).toContain('MIXED_SECTOR_SOTP_RECOMMENDED');
    expect(guards.missingMarketProv.ok).toBe(false);
    expect(guards.missingMarketProv.error).toBe('MISSING_MARKET_PROVENANCE');
    expect(guards.missingRevProv.ok).toBe(false);
    expect(guards.missingRevProv.error).toBe('MISSING_MARKET_PROVENANCE');
    expect(guards.missingCapex.ok).toBe(false);
    expect(guards.missingCapex.error).toBe('MISSING_REQUIRED_ASSUMPTION');
    expect(guards.sampleFlag.ok).toBe(false);
    expect(guards.sampleFlag.error).toBe('SAMPLE_DATA_CONTAMINATION_BLOCKED');
    expect(guards.sampleSource.ok).toBe(false);
    expect(guards.sampleSource.error).toBe('SAMPLE_DATA_CONTAMINATION_BLOCKED');
    expect(guards.nonPsdMc.ok).toBe(false);
    expect(guards.nonPsdMc.error).toBe('NON_PSD_CORRELATION_MATRIX');
  });
});
