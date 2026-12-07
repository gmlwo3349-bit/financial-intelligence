import { test, expect } from '@playwright/test';

test.describe('V71.3 Global Research Report — Integrated V71.0 + V71.1 + V71.2 Fact/Estimate Report', () => {
  test('Builds verified USD global report integrating V71.0 financials, V71.1 valuation, V71.2 peers, earnings quality, risks, SHA-256 & A4 HTML while preserving existing reports', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.fi711Valuation && window.fi712GlobalIndustry && window.fi713GlobalReport));

    const out = await page.evaluate(async () => {
      const val = window.fi711Valuation;
      const ind = window.fi712GlobalIndustry;
      const rep = window.fi713GlobalReport;
      const mp = { asOfDate: '2025-11-15', source: 'NASDAQ Official Close' };

      // 1. V71.0-shape financial context (AAPL USD, US-GAAP)
      const financial = {
        meta: {
          name: 'Apple Inc. (AAPL)',
          ticker: 'AAPL',
          cik: '0000320193',
          code: '0000320193',
          sourceSystem: 'SEC_EDGAR',
          source: 'SEC EDGAR 10-K (US-GAAP)',
          form: '10-K',
          rceptNo: '0000320193-25-000079',
          filedDate: '2025-10-31',
          fiscalYear: 2025,
          year: 2025,
          fiscalEndDate: '2025-09-27',
          fs: 'CFS',
          currency: 'USD',
          accountingStandard: 'US-GAAP',
          isSample: false,
        },
        analytics: {
          ok: true,
          comparableCurrency: 'USD',
          mixedCurrency: false,
          summary: { yearsCount: 2, validYearsCount: 2, earliestYear: 2024, latestYear: 2025, revCagr: 6.42, opCagr: 7.98, netCagr: 19.49 },
          annual: [
            { year: 2024, ok: true, currency: 'USD', metrics: { rev: 391035e6, op: 123216e6, net: 93736e6, assets: 364980e6, equityTotal: 56950e6, ocf: 118254e6, fcfCash: 108807e6 }, bsBalanced: true, nciStatus: 'IMPLICIT_ZERO_BS_RECONCILED' },
            { year: 2025, ok: true, currency: 'USD', metrics: { rev: 416161e6, op: 133050e6, net: 112010e6, assets: 380000e6, equityTotal: 70000e6, ocf: 128000e6, fcfCash: 117500e6 }, bsBalanced: true, nciStatus: 'IMPLICIT_ZERO_BS_RECONCILED' },
          ],
        },
      };

      // 2. V71.1 valuation outputs (USD)
      const fcffInput = {
        currency: 'USD', discountRateCurrency: 'USD', sector: 'nonfinancial',
        baseRev: 416161e6, growth: 6.0, margin: 31.5, tax: 21.0, da: 3.0, capex: 2.5, nwc: 1.0,
        rf: 4.25, erp: 5.0, beta: 1.15, kd: 4.8, wd: 10.0, tg: 2.5,
        debt: 106629e6, cash: 65171e6, claims: 0, shares: 14800000000, shareBasis: 'actualEnding',
        marketPrice: 230.0, marketProvenance: mp,
      };
      const fcff = val.runUsdFcffDcf(fcffInput);
      const reverseDcf = val.runUsdReverseDcf({ ...fcffInput, targetPrice: fcff.perShare, lowGrowth: -10, highGrowth: 25 });
      const monteCarlo = val.runUsdMonteCarlo({ ...fcffInput, draws: 100, seed: 20260713 });

      // 3. V71.2 cross-border peer benchmark (AAPL target vs MSFT US-GAAP + Samsung K-IFRS)
      const targetPeer = {
        id: '0000320193', cik: '0000320193', name: 'Apple Inc.', ticker: 'AAPL', sourceSystem: 'SEC_EDGAR',
        sector: 'nonfinancial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD',
        fiscalYear: 2025, fiscalEndDate: '2025-09-27',
        filingProvenance: { rceptNo: '0000320193-25-000079', form: '10-K', filedDate: '2025-10-31' },
        metrics: { rev: 416161e6, op: 133050e6, net: 112010e6, assets: 380000e6, liab: 310000e6, equityTotal: 70000e6, ebitda: 145000e6, ocf: 128000e6, capexCash: 10500e6, debt: 106629e6, cash: 65171e6, claims: 0 },
        marketCap: 3404000e6, marketProvenance: mp,
      };
      const peers = ind.benchmarkGlobalPeers(targetPeer, [
        {
          id: '00126380', corpCode: '00126380', name: '삼성전자', ticker: '005930', sourceSystem: 'DART',
          sector: 'nonfinancial', accountingStandard: 'K-IFRS', consolidationBasis: 'CFS', currency: 'KRW',
          fiscalYear: 2025, fiscalEndDate: '2025-12-31',
          filingProvenance: { rceptNo: '20260311001085', form: '11011', filedDate: '2026-03-11' },
          metrics: { rev: 300e12, op: 32e12, net: 34e12, assets: 514e12, liab: 112e12, equityTotal: 402e12, ebitda: 70e12, ocf: 72e12, capexCash: 53e12, debt: 18e12, cash: 112e12, claims: 10e12 },
          marketCap: 350e12, marketProvenance: mp,
        },
      ], {
        allowCrossStandard: true,
        maxFiscalEndGapDays: 100,
        targetCurrency: 'USD',
        fxRates: { 'KRW->USD': { rate: 1 / 1400, asOfDate: '2025-11-15', source: 'BOK/Fed Official Close' } },
      });

      const built = await rep.buildGlobalReport({
        sector: 'nonfinancial',
        financial,
        explicitAssumptions: fcffInput,
        valuation: { fcff, reverseDcf, monteCarlo },
        peers,
      }, { referenceDate: '2025-12-01', requireValuation: true, requirePeers: true });

      const hashCheck = await rep.verifyGlobalReportHash(built.report, built.sha256);
      const tampered = { ...built.report, nativeCurrency: 'KRW' };
      const tamperCheck = await rep.verifyGlobalReportHash(tampered, built.sha256);
      const html = rep.renderGlobalReportHtml(built);

      // Verify existing report page & V71.3 lazy panel coexist with zero overflow
      document.querySelector('.nav-item[data-target="report"]')?.click();
      const panel = rep.mountPanel();
      const hasLegacyReportBtn = Boolean(document.getElementById('reportGenerate'));
      const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;

      return { built, hashCheck, tamperCheck, html, hasPanel: !!panel, hasLegacyReportBtn, overflow };
    });

    expect(out.built.ok).toBe(true);
    expect(out.built.report.nativeCurrency).toBe('USD');
    expect(out.built.report.facts.tier).toBe('VERIFIED_DISCLOSURE_FACTS');
    expect(out.built.report.estimates.tier).toBe('MODEL_ESTIMATES_AND_ASSUMPTIONS');
    expect(out.built.report.estimates.blendedTargetPrice).toBeNull();
    expect(out.built.report.facts.earningsQuality.cashConversionPct).toBeCloseTo((128000 / 112010) * 100, 2);
    expect(out.built.report.estimates.sensitivity.unit).toBe('USD/share');
    expect(out.built.report.estimates.accountingDifferences.length).toBeGreaterThan(0);
    expect(out.built.report.estimates.risks.length).toBeGreaterThan(0);

    // SHA-256 verification & tamper detection
    expect(out.built.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(out.hashCheck.valid).toBe(true);
    expect(out.tamperCheck.valid).toBe(false);

    // Printable A4 HTML contains clear Fact/Estimate separation & native currency
    expect(out.html).toContain('VERIFIED_DISCLOSURE_FACTS');
    expect(out.html).toContain('MODEL_ESTIMATES_AND_ASSUMPTIONS');
    expect(out.html).toContain('USD');
    expect(out.html).toContain('0000320193-25-000079');

    // Existing report UI preserved & zero overflow
    expect(out.hasPanel).toBe(true);
    expect(out.hasLegacyReportBtn).toBe(true);
    expect(out.overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('Blocks stale filings, stale market data, incomplete sections, cross-section currency/entity mismatches & sample contamination', async ({ page }) => {
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.fi713GlobalReport));

    const guards = await page.evaluate(async () => {
      const rep = window.fi713GlobalReport;
      const baseFin = {
        meta: {
          name: 'Apple Inc.', cik: '0000320193', code: '0000320193',
          currency: 'USD', accountingStandard: 'US-GAAP', fiscalYear: 2025,
          fiscalEndDate: '2025-09-27', rceptNo: '0000320193-25-000079', filedDate: '2025-10-31',
          source: 'SEC EDGAR 10-K', isSample: false,
        },
        analytics: {
          ok: true, comparableCurrency: 'USD', mixedCurrency: false, summary: {},
          annual: [{ year: 2025, ok: true, currency: 'USD', metrics: { rev: 100, net: 20, assets: 200, ocf: 25, fcfCash: 20 } }],
        },
      };

      return {
        // 1. Sample-contaminated report blocked
        sample: await rep.buildGlobalReport({ financial: { ...baseFin, meta: { ...baseFin.meta, isSample: true, source: '가상 데이터' } } }, { referenceDate: '2025-12-01' }),
        // 2. Stale filing (> 548 days old) blocked
        staleFiling: await rep.buildGlobalReport({ financial: { ...baseFin, meta: { ...baseFin.meta, filedDate: '2023-01-15' } } }, { referenceDate: '2025-12-01' }),
        // 3. Stale market data (> 90 days old) blocked
        staleMarket: await rep.buildGlobalReport({
          financial: baseFin,
          valuation: { fcff: { ok: true, currency: 'USD', marketProvenance: { asOfDate: '2025-05-01', source: 'NASDAQ' } } },
        }, { referenceDate: '2025-12-01' }),
        // 4. Incomplete required valuation section blocked
        incompleteVal: await rep.buildGlobalReport({ financial: baseFin }, { referenceDate: '2025-12-01', requireValuation: true }),
        // 5. Cross-section currency mismatch (USD financials + KRW valuation) blocked
        curMismatch: await rep.buildGlobalReport({
          financial: baseFin,
          valuation: { fcff: { ok: true, currency: 'KRW' } },
        }, { referenceDate: '2025-12-01' }),
        // 6. Cross-section entity mismatch (AAPL financials + MSFT peer target) blocked
        entityMismatch: await rep.buildGlobalReport({
          financial: baseFin,
          peers: { ok: true, target: { id: '0000789019', currency: 'USD' } },
        }, { referenceDate: '2025-12-01' }),
      };
    });

    expect(guards.sample.ok).toBe(false);
    expect(guards.sample.errors).toContain('SAMPLE_DATA_CONTAMINATION_BLOCKED');
    expect(guards.staleFiling.ok).toBe(false);
    expect(guards.staleFiling.errors.some((e) => e.startsWith('STALE_FILING_BLOCKED'))).toBe(true);
    expect(guards.staleMarket.ok).toBe(false);
    expect(guards.staleMarket.errors.some((e) => e.startsWith('STALE_MARKET_DATA_BLOCKED'))).toBe(true);
    expect(guards.incompleteVal.ok).toBe(false);
    expect(guards.incompleteVal.errors).toContain('INCOMPLETE_VALUATION_SECTION');
    expect(guards.curMismatch.ok).toBe(false);
    expect(guards.curMismatch.errors.some((e) => e.startsWith('CROSS_SECTION_CURRENCY_MISMATCH'))).toBe(true);
    expect(guards.entityMismatch.ok).toBe(false);
    expect(guards.entityMismatch.errors.some((e) => e.startsWith('CROSS_SECTION_ENTITY_MISMATCH'))).toBe(true);
  });
});
