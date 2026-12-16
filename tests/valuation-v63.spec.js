import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'v63-valuation-golden.json'), 'utf-8')
);

async function openApp(page) {
  await page.route('**/*.supabase.co/**', (route) => route.abort());
  await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box', { state: 'attached' });
  await page.waitForFunction(() => typeof window.fi63Valuation?.fcffValuation === 'function');
}

test.describe('V63.0 Valuation Intelligence — Golden Benchmarks, Edge Guards, UI & Filing-Year Logic', () => {
  test('1. Independent Decimal golden benchmarks: Beta Hamada/Blume, FCFF/WACC vs FCFE/Ke consistency, Unlevered equivalence & Comparables filters', async ({ page }) => {
    await openApp(page);

    const out = await page.evaluate((fx) => {
      const api = window.fi63Valuation;

      // Beta Hamada + Blume + invalid guards
      const betaU = api.unleverBeta({
        leveredBeta: fx.beta.leveredBeta,
        debtToEquity: fx.beta.debtToEquity,
        taxRate: fx.beta.taxRate,
      });
      const betaR = api.releverBeta({
        unleveredBeta: betaU.unleveredBeta,
        targetDebtWeight: fx.beta.targetDebtWeight,
        targetTaxRate: fx.beta.targetTaxRate,
        blumeAdjust: false,
      });
      const betaB = api.releverBeta({
        unleveredBeta: betaU.unleveredBeta,
        targetDebtWeight: fx.beta.targetDebtWeight,
        targetTaxRate: fx.beta.targetTaxRate,
        blumeAdjust: true,
      });
      const badBeta100 = api.releverBeta({
        unleveredBeta: 1.0,
        targetDebtWeight: 100,
        targetTaxRate: 25,
      });

      // FCFF/WACC + Exit Multiple + Incomplete Bridge guard
      const fcff = api.fcffValuation(fx.params, fx.base, { exitMultiple: fx.fcff.exitMultiple });
      const fcffNoBridge = api.fcffValuation({ ...fx.params, debt: null }, fx.base, {});

      // FCFE/Ke Unlevered Equivalence (dw=0, debt=0, nonop=0, claims=0, interest=0, nb=0)
      const unlevParams = { ...fx.params, dw: 0, debt: 0, nonop: 0, claims: 0 };
      const fcffUnlev = api.fcffValuation(unlevParams, fx.base, {});
      const fcfeUnlev = api.fcfeValuation(unlevParams, fx.base, { interestExpense: 0, netBorrowing: 0 });

      // Levered FCFE + Missing netBorrowing/interest guard (no imputation)
      const fcfeLev = api.fcfeValuation(fx.params, fx.base, {
        interestExpense: fx.fcfe.levered.interestExpense,
        netBorrowing: fx.fcfe.levered.netBorrowing,
      });
      const fcfeMissingNb = api.fcfeValuation(fx.params, fx.base, { interestExpense: 9 });
      const fcfeMissingInt = api.fcfeValuation({ ...fx.params, debt: 200, kd: null }, fx.base, { netBorrowing: 0 });

      // Comparables with valid filters, deficits, missing bridge, missing DA, duplicate, currency mismatch
      const peers = [
        { name: 'P1', marketCap: 12000, debt: 1000, nonop: 1500, claims: 0, ebit: 1000, da: 200, netIncome: 800, bookEquity: 6000, currency: 'KRW' },
        { name: 'P2', marketCap: 15000, debt: 2000, nonop: 1000, claims: 0, ebit: 1500, da: 300, netIncome: 1250, bookEquity: 7500, currency: 'KRW' },
        { name: 'P3', marketCap: 9000, debt: 500, nonop: 1000, claims: 0, ebit: 750, da: 150, netIncome: 600, bookEquity: 4500, currency: 'KRW' },
        { name: 'P4_Deficit', marketCap: 3000, debt: 1200, nonop: 100, claims: 0, ebit: -200, da: 50, netIncome: -250, bookEquity: 1500, currency: 'KRW' },
        { name: 'P5_MissingBridge', marketCap: 18000, debt: 500, nonop: 100, claims: null, ebit: 1200, da: null, netIncome: 1000, bookEquity: 7200, currency: 'KRW' },
        { name: 'P1', marketCap: 99999, debt: 0, nonop: 0, claims: 0, ebit: 100, da: 10, netIncome: 100, bookEquity: 100, currency: 'KRW' },
        { name: 'P_USD', marketCap: 1000, debt: 0, nonop: 0, claims: 0, ebit: 100, da: 20, netIncome: 80, bookEquity: 500, currency: 'USD' },
      ];
      const comps = api.comparableValuation(peers, fx.comparables.target);
      const compsTargetNoBridge = api.comparableValuation(peers, { ...fx.comparables.target, claims: null });

      return {
        betaU, betaR, betaB, badBeta100,
        fcff, fcffNoBridge, fcffUnlev, fcfeUnlev,
        fcfeLev, fcfeMissingNb, fcfeMissingInt,
        comps, compsTargetNoBridge,
      };
    }, fixture);

    expect(out.betaU.ok).toBe(true);
    expect(Math.abs(out.betaU.unleveredBeta - fixture.beta.expectedUnlevered)).toBeLessThan(1e-9);
    expect(Math.abs(out.betaR.leveredBeta - fixture.beta.expectedRelevered)).toBeLessThan(1e-9);
    expect(Math.abs(out.betaB.leveredBeta - fixture.beta.expectedBlume)).toBeLessThan(1e-9);
    expect(out.badBeta100.ok).toBe(false);

    expect(out.fcff.ok).toBe(true);
    expect(Math.abs(out.fcff.wacc - fixture.fcff.expectedWacc)).toBeLessThan(1e-9);
    expect(Math.abs(out.fcff.ev - fixture.fcff.expectedEv)).toBeLessThan(1e-6);
    expect(Math.abs(out.fcff.equity - fixture.fcff.expectedEquity)).toBeLessThan(1e-6);
    expect(Math.abs(out.fcff.price - fixture.fcff.expectedPrice)).toBeLessThan(1e-4);
    expect(out.fcff.exitValuation.valid).toBe(true);
    expect(Math.abs(out.fcff.exitValuation.ev - fixture.fcff.expectedExitEv)).toBeLessThan(1e-6);
    expect(Math.abs(out.fcff.exitValuation.price - fixture.fcff.expectedExitPrice)).toBeLessThan(1e-4);
    expect(Math.abs(out.fcff.exitValuation.impliedPerpetualGrowth - fixture.fcff.expectedImpliedG)).toBeLessThan(1e-9);
    expect(out.fcffNoBridge.equity).toBeNull();
    expect(out.fcffNoBridge.price).toBeNull();

    // Unlevered FCFF === FCFE exact equivalence
    expect(out.fcfeUnlev.ok).toBe(true);
    expect(out.fcfeUnlev.evBridgeReDeducted).toBe(false);
    expect(Math.abs(out.fcfeUnlev.equity - fixture.fcfe.unleveredEquivalence.expectedEquity)).toBeLessThan(1e-6);
    expect(Math.abs(out.fcfeUnlev.equity - out.fcffUnlev.equity)).toBeLessThan(1e-9);
    expect(Math.abs(out.fcfeUnlev.price - out.fcffUnlev.price)).toBeLessThan(1e-7);

    // Levered FCFE discounted at Ke without EV bridge double-deduction
    expect(out.fcfeLev.ok).toBe(true);
    expect(Math.abs(out.fcfeLev.ke - fixture.fcfe.levered.expectedKe)).toBeLessThan(1e-9);
    expect(Math.abs(out.fcfeLev.equity - fixture.fcfe.levered.expectedEquity)).toBeLessThan(1e-6);
    expect(Math.abs(out.fcfeLev.price - fixture.fcfe.levered.expectedPrice)).toBeLessThan(1e-4);
    expect(out.fcfeMissingNb.ok).toBe(false);
    expect(out.fcfeMissingInt.ok).toBe(false);

    // Comparables valid filtering & EV bridge safety
    expect(out.comps.ok).toBe(true);
    expect(out.comps.multiples.PER.validCount).toBe(4); // P1, P2, P3, P5_MissingBridge (duplicate/USD/deficit excluded)
    expect(out.comps.multiples.EV_EBITDA.validCount).toBe(3); // P1, P2, P3 (P4_Deficit & P5_MissingBridge excluded)
    expect(out.comps.multiples.EV_EBIT.validCount).toBe(3);
    expect(out.comps.multiples.PBR.validCount).toBe(5);
    expect(Math.abs(out.comps.multiples.PER.median - fixture.comparables.expectedPerMedian)).toBeLessThan(1e-9);
    expect(Math.abs(out.comps.multiples.PER.impliedPrice.mid - fixture.comparables.expectedPerPriceMid)).toBeLessThan(1e-6);
    expect(Math.abs(out.comps.multiples.EV_EBITDA.median - fixture.comparables.expectedEvEbitdaMedian)).toBeLessThan(1e-9);
    expect(Math.abs(out.comps.multiples.EV_EBITDA.impliedPrice.mid - fixture.comparables.expectedEvEbitdaPriceMid)).toBeLessThan(1e-5);
    expect(out.compsTargetNoBridge.multiples.EV_EBITDA.impliedPrice).toBeNull();
    expect(out.compsTargetNoBridge.multiples.PER.impliedPrice).not.toBeNull();
  });

  test('2. Reverse DCF convergence, Correlated Seeded Monte Carlo (Cholesky + invalid disclosure), Sector Suitability, No-Averaging Reconciliation & Legitimate Filing-Year Logic', async ({ page }) => {
    await openApp(page);

    const out = await page.evaluate((fx) => {
      const api = window.fi63Valuation;
      const intg = window.fi623Integrity;

      // Reverse DCF: recover growth = 9% and margin = 15%
      const revGrowth = api.reverseDcf(fx.params, fx.base, {
        solveFor: 'growth',
        targetPrice: fx.reverseDcf.targetPriceForGrowth9,
      });
      const revMargin = api.reverseDcf(fx.params, fx.base, {
        solveFor: 'margin',
        targetPrice: fx.fcff.expectedPrice,
      });
      const revOutOfRange = api.reverseDcf(fx.params, fx.base, {
        solveFor: 'growth',
        targetPrice: 99999999,
      });

      // Monte Carlo determinism, correlation fidelity, invalid-draw disclosure, non-PSD guard
      const mc1 = api.monteCarlo(fx.params, fx.base, { seed: 6302026, iterations: 1000 });
      const mc2 = api.monteCarlo(fx.params, fx.base, { seed: 6302026, iterations: 1000 });
      const mcStressed = api.monteCarlo(fx.params, fx.base, {
        seed: 777,
        iterations: 1000,
        std: { growth: 6, margin: 4, waccShift: 4, tg: 3 },
      });
      const nonPsd = api.monteCarlo(fx.params, fx.base, {
        seed: 1,
        iterations: 200,
        corrMatrix: [
          [1, 0.9, 0.9, 0],
          [0.9, 1, -0.9, 0],
          [0.9, -0.9, 1, 0],
          [0, 0, 0, 1],
        ],
      });

      // Sector suitability & No-averaging reconciliation
      const suitFin = api.assessSectorSuitability('financial');
      const recFin = api.reconcileModels({
        sector: 'financial',
        marketPrice: fx.params.price,
        models: [
          { id: 'FCFF_DCF', label: 'FCFF DCF', valid: true, low: 15000, mid: 17000, high: 19000, unit: '원' },
          { id: 'PBR', label: 'PBR', valid: true, low: 13000, mid: 15000, high: 17000, unit: '원' },
        ],
      });

      // Legitimate filing-year differences vs abnormal early receipt
      const mkRows = (rcp) => ([
        { sj_div: 'BS', account_id: 'ifrs-full_Assets', account_nm: '자산총계', thstrm_amount: '100', currency: 'KRW', corp_code: '00126380', fs_div: 'CFS', bsns_year: '2025', rcept_no: rcp },
        { sj_div: 'BS', account_id: 'ifrs-full_Liabilities', account_nm: '부채총계', thstrm_amount: '40', currency: 'KRW', corp_code: '00126380', fs_div: 'CFS', bsns_year: '2025', rcept_no: rcp },
        { sj_div: 'BS', account_id: 'ifrs-full_Equity', account_nm: '자본총계', thstrm_amount: '60', currency: 'KRW', corp_code: '00126380', fs_div: 'CFS', bsns_year: '2025', rcept_no: rcp },
      ]);
      const fy0 = intg.validateFiling(mkRows('20251114000100'), { source: 'Open DART 실데이터', fs: 'CFS', year: '2025', now: '2026-04-01T00:00:00Z' });
      const fy1 = intg.validateFiling(mkRows('20260320000100'), { source: 'Open DART 실데이터', fs: 'CFS', year: '2025', now: '2026-04-01T00:00:00Z' });
      const fy2 = intg.validateFiling(mkRows('20270210000100'), { source: 'Open DART 실데이터', fs: 'CFS', year: '2025', now: '2027-03-01T00:00:00Z' });
      const fyNeg = intg.validateFiling(mkRows('20240320000100'), { source: 'Open DART 실데이터', fs: 'CFS', year: '2025', now: '2026-04-01T00:00:00Z' });

      return { revGrowth, revMargin, revOutOfRange, mc1, mc2, mcStressed, nonPsd, suitFin, recFin, fy0, fy1, fy2, fyNeg };
    }, fixture);

    // Reverse DCF
    expect(out.revGrowth.converged).toBe(true);
    expect(Math.abs(out.revGrowth.impliedValue - 9)).toBeLessThan(1e-4);
    expect(out.revGrowth.residualWon).toBeLessThan(1e-3);
    expect(out.revMargin.converged).toBe(true);
    expect(Math.abs(out.revMargin.impliedValue - 15)).toBeLessThan(1e-4);
    expect(out.revOutOfRange.converged).toBe(false);
    expect(out.revOutOfRange.impliedValue).toBeNull();

    // Correlated Seeded Monte Carlo
    expect(out.mc1.ok).toBe(true);
    expect(out.mc1.quantiles).toEqual(out.mc2.quantiles);
    expect(out.mc1.achievedCorrelations[0][1]).toBeGreaterThan(0.2); // Target +0.35 (stochastic finite N=1000)
    expect(out.mc1.achievedCorrelations[0][2]).toBeLessThan(0.0);    // Target -0.15
    expect(out.mc1.quantiles.p10).toBeLessThan(out.mc1.quantiles.p50);
    expect(out.mc1.quantiles.p50).toBeLessThan(out.mc1.quantiles.p90);
    expect(out.mcStressed.invalidDraws).toBeGreaterThan(0);
    expect(out.mcStressed.validDraws + out.mcStressed.invalidDraws).toBe(1000);
    expect(out.nonPsd.ok).toBe(false);

    // Sector suitability & strictly NO arbitrary model averaging
    expect(out.suitFin.blockedModels).toContain('FCFF_DCF');
    expect(out.suitFin.blockedModels).toContain('EV_EBITDA');
    expect(out.recFin.usableCount).toBe(1); // Only PBR kept for financial sector reconciliation
    expect('blendedTarget' in out.recFin).toBe(false);
    expect(out.recFin.averagingPolicy).toContain('임의 평균');

    // Legitimate filing-year differences vs mismatch warning
    expect(out.fy0.freshness.filingYearDelta).toBe(0);
    expect(out.fy0.issues.some((i) => i.code === 'RECEIPT_YEAR_MISMATCH')).toBe(false);
    expect(out.fy1.freshness.filingYearDelta).toBe(1);
    expect(out.fy1.issues.some((i) => i.code === 'RECEIPT_YEAR_MISMATCH')).toBe(false);
    expect(out.fy2.freshness.filingYearDelta).toBe(2);
    expect(out.fy2.issues.some((i) => i.code === 'RECEIPT_YEAR_MISMATCH')).toBe(false);
    expect(out.fyNeg.freshness.filingYearDelta).toBe(-1);
    expect(out.fyNeg.issues.some((i) => i.code === 'RECEIPT_YEAR_MISMATCH')).toBe(true);
  });

  test('3. V63.0 UI renders lazily on valuation page, switches all 4 tabs & keeps zero horizontal overflow across 320-1440px', async ({ page }) => {
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));
    await openApp(page);

    // Not mounted while still on overview
    expect(await page.evaluate(() => Boolean(document.getElementById('fi63Panel')))).toBe(false);

    // Navigate to valuation and calculate demo scenario
    await page.evaluate(() => {
      document.querySelector('.sidebar .nav-item[data-target="valuation"]')?.click();
      document.getElementById('valCalc')?.click();
    });
    await expect(page.locator('#fi63Panel')).toBeVisible();
    await expect(page.locator('#fi63BodyReconcile')).toContainText('임의 평균');

    // Switch through all 4 V63 tabs cleanly
    for (const tab of ['models', 'comps', 'stochastic', 'reconcile']) {
      await page.click(`[data-fi63tab="${tab}"]`);
      await expect(page.locator(`[data-fi63tab="${tab}"]`)).toHaveAttribute('aria-selected', 'true');
    }

    // Zero horizontal overflow across 390px and 1440px viewports
    for (const w of [1440, 390, 320]) {
      await page.setViewportSize({ width: w, height: 844 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `Overflow at ${w}px`).toBeLessThanOrEqual(2);
    }

    expect(jsErrors).toEqual([]);
  });
});
