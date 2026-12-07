import { test, expect } from '@playwright/test';

test.describe('V71.2 Global Industry & Peer Analysis — DART/SEC Cross-Border Benchmarking', () => {
  test('Benchmarks DART (KRW/K-IFRS) + SEC (USD/US-GAAP) non-financial peers with explicit FX, fiscal alignment, Tukey outlier control & percentile ranks', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.fi712GlobalIndustry));

    const out = await page.evaluate(() => {
      const gi = window.fi712GlobalIndustry;
      const mp = { asOfDate: '2025-03-31', source: 'KRX/NASDAQ Official Close' };

      const targetSamsung = {
        id: '00126380',
        corpCode: '00126380',
        name: '삼성전자',
        ticker: '005930',
        sourceSystem: 'DART',
        sector: 'nonfinancial',
        accountingStandard: 'K-IFRS',
        consolidationBasis: 'CFS',
        currency: 'KRW',
        fiscalYear: 2024,
        fiscalEndDate: '2024-12-31',
        filingProvenance: { rceptNo: '20250311001085', form: '11011', filedDate: '2025-03-11' },
        metrics: { rev: 300e12, op: 32e12, net: 34e12, assets: 514e12, liab: 112e12, equityTotal: 402e12, ebitda: 70e12, ocf: 72e12, capexCash: 53e12, debt: 18e12, cash: 112e12, claims: 10e12 },
        marketCap: 350e12,
        marketProvenance: mp,
      };

      const peers = [
        // Self duplicate -> MUST be auto-excluded
        { ...targetSamsung },
        // AAPL (USD, US-GAAP, 2024-09-28 -> 94d gap <= 95d)
        {
          id: '0000320193', cik: '0000320193', name: 'Apple Inc.', ticker: 'AAPL', sourceSystem: 'SEC_EDGAR',
          sector: 'nonfinancial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD',
          fiscalYear: 2024, fiscalEndDate: '2024-09-28',
          filingProvenance: { rceptNo: '0000320193-24-000123', form: '10-K', filedDate: '2024-11-01' },
          metrics: { rev: 391035e6, op: 123216e6, net: 93736e6, assets: 364980e6, liab: 308030e6, equityTotal: 56950e6, ebitda: 134661e6, ocf: 118254e6, capexCash: 9447e6, debt: 106629e6, cash: 65171e6, claims: 0 },
          marketCap: 3400000e6, marketProvenance: mp,
        },
        // MSFT (USD, US-GAAP, 2024-12-31 synthetic aligned)
        {
          id: '0000789019', cik: '0000789019', name: 'Microsoft Corp.', ticker: 'MSFT', sourceSystem: 'SEC_EDGAR',
          sector: 'nonfinancial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD',
          fiscalYear: 2024, fiscalEndDate: '2024-12-31',
          filingProvenance: { rceptNo: '0000789019-25-000010', form: '10-K', filedDate: '2025-01-30' },
          metrics: { rev: 250000e6, op: 110000e6, net: 90000e6, assets: 512000e6, liab: 244000e6, equityTotal: 268000e6, ebitda: 132000e6, ocf: 118000e6, capexCash: 44000e6, debt: 45000e6, cash: 75000e6, claims: 0 },
          marketCap: 3100000e6, marketProvenance: mp,
        },
        // GOOGL (USD, US-GAAP)
        {
          id: '0001652044', cik: '0001652044', name: 'Alphabet Inc.', ticker: 'GOOGL', sourceSystem: 'SEC_EDGAR',
          sector: 'nonfinancial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD',
          fiscalYear: 2024, fiscalEndDate: '2024-12-31',
          filingProvenance: { rceptNo: '0001652044-25-000014', form: '10-K', filedDate: '2025-02-05' },
          metrics: { rev: 350018e6, op: 112390e6, net: 100118e6, assets: 450256e6, liab: 125172e6, equityTotal: 325084e6, ebitda: 127000e6, ocf: 125299e6, capexCash: 52535e6, debt: 13000e6, cash: 95000e6, claims: 0 },
          marketCap: 2100000e6, marketProvenance: mp,
        },
        // Extreme outlier non-financial peer (PER = 250x) -> Tukey outlier detector MUST flag it
        {
          id: '0009990001', cik: '0009990001', name: 'HyperVal Tech', ticker: 'HYPR', sourceSystem: 'SEC_EDGAR',
          sector: 'nonfinancial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD',
          fiscalYear: 2024, fiscalEndDate: '2024-12-31',
          filingProvenance: { rceptNo: '0009990001-25-000001', form: '10-K', filedDate: '2025-02-15' },
          metrics: { rev: 10000e6, op: 500e6, net: 200e6, assets: 15000e6, liab: 5000e6, equityTotal: 10000e6, ebitda: 800e6, ocf: 600e6, capexCash: 300e6, debt: 1000e6, cash: 2000e6, claims: 0 },
          marketCap: 50000e6, marketProvenance: mp,
        },
        // Financial peer (JPM) -> MUST be excluded from non-financial benchmark
        {
          id: '0000019617', cik: '0000019617', name: 'JPMorgan Chase', ticker: 'JPM', sourceSystem: 'SEC_EDGAR',
          sector: 'financial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD',
          fiscalYear: 2024, fiscalEndDate: '2024-12-31',
          filingProvenance: { rceptNo: '0000019617-25-000010', form: '10-K', filedDate: '2025-02-14' },
          metrics: { rev: 177556e6, op: 72000e6, net: 58471e6, assets: 4002814e6, liab: 3658056e6, equityTotal: 344758e6 },
          marketCap: 680000e6, marketProvenance: mp,
        },
      ];

      // A. Without allowCrossStandard -> US-GAAP peers excluded against K-IFRS target
      const strictStd = gi.benchmarkGlobalPeers(targetSamsung, peers, { allowCrossStandard: false });

      // B. With allowCrossStandard + explicit FX (KRW->USD)
      const crossBorder = gi.benchmarkGlobalPeers(targetSamsung, peers, {
        allowCrossStandard: true,
        targetCurrency: 'USD',
        fxRates: {
          'KRW->USD': { rate: 1 / 1400, asOfDate: '2025-03-31', source: 'BOK/Fed H.10 Official Close', basis: 'SPOT_CLOSE' },
        },
      });

      // C. Without explicit FX -> scaleStats blocks KRW target conversion (no silent FX!)
      const noFx = gi.benchmarkGlobalPeers(targetSamsung, peers, {
        allowCrossStandard: true,
        targetCurrency: 'KRW',
      });

      // Mount UI panel on peers page & verify zero overflow
      document.querySelector('.nav-item[data-target="peers"]')?.click();
      const panel = gi.mountPanel();
      const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;

      return { strictStd, crossBorder, noFx, hasPanel: !!panel, overflow };
    });

    // Strict standard mode excludes US-GAAP peers
    expect(out.strictStd.ok).toBe(true);
    expect(out.strictStd.includedCount).toBe(0);
    expect(out.strictStd.excludedCount).toBe(6);

    // Cross-border mode includes 4 US-GAAP non-financial peers, excludes self & JPM financial
    expect(out.crossBorder.ok).toBe(true);
    expect(out.crossBorder.includedCount).toBe(4);
    expect(out.crossBorder.excludedCount).toBe(2);
    expect(out.crossBorder.excludedPeers.some((e) => e.reasons.includes('TARGET_SELF_EXCLUDED'))).toBe(true);
    expect(out.crossBorder.excludedPeers.some((e) => e.reasons.includes('SECTOR_MISMATCH_FINANCIAL_VS_NONFINANCIAL'))).toBe(true);
    expect(out.crossBorder.blendedTargetPrice).toBeNull();

    // Cross-standard disclosure warning attached
    expect(out.crossBorder.includedPeers[0].comparability.warnings.some((w) => w.startsWith('CROSS_STANDARD_DISCLOSURE'))).toBe(true);

    // Tukey outlier detection flags HyperVal Tech (PER = 250x) while keeping raw vs clean median transparent
    const perStats = out.crossBorder.multipleStats.per;
    expect(perStats.validCount).toBe(4);
    expect(perStats.outlierCount).toBe(1);
    expect(perStats.outliers[0].peerId).toBe('0009990001');
    expect(perStats.outliers[0].direction).toBe('HIGH');
    expect(perStats.medianClean).toBeLessThan(perStats.mean);
    expect(perStats.targetPercentile).toBe(0); // Samsung PER (~10.3x) < all 4 US tech peers

    // Explicit FX scale conversion works in crossBorder, blocked in noFx
    expect(out.crossBorder.scaleStats.fxConvertedPeerCount).toBe(4);
    expect(out.crossBorder.scaleStats.fxBlockedPeerCount).toBe(0);
    expect(out.noFx.scaleStats.fxBlockedPeerCount).toBe(4);

    // UI & layout
    expect(out.hasPanel).toBe(true);
    expect(out.overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('Enforces financial-sector EV blocking, fiscal-gap cutoff, missing market provenance, missing bridge non-imputation & sample blocking', async ({ page }) => {
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.fi712GlobalIndustry));

    const res = await page.evaluate(() => {
      const gi = window.fi712GlobalIndustry;
      const mp = { asOfDate: '2025-03-31', source: 'NYSE Official Close' };

      const jpm = {
        id: '0000019617', cik: '0000019617', name: 'JPMorgan Chase', ticker: 'JPM', sourceSystem: 'SEC_EDGAR',
        sector: 'financial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD',
        fiscalYear: 2024, fiscalEndDate: '2024-12-31',
        filingProvenance: { rceptNo: '0000019617-25-000010', form: '10-K', filedDate: '2025-02-14' },
        metrics: { rev: 177556e6, op: 72000e6, net: 58471e6, assets: 4002814e6, liab: 3658056e6, equityTotal: 344758e6 },
        marketCap: 680000e6, marketProvenance: mp,
      };

      const peers = [
        // Valid financial peer (Bank of America)
        {
          id: '0000070858', cik: '0000070858', name: 'Bank of America', ticker: 'BAC', sourceSystem: 'SEC_EDGAR',
          sector: 'financial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD',
          fiscalYear: 2024, fiscalEndDate: '2024-12-31',
          filingProvenance: { rceptNo: '0000070858-25-000010', form: '10-K', filedDate: '2025-02-20' },
          metrics: { rev: 101000e6, op: 30000e6, net: 27000e6, assets: 3260000e6, liab: 2965000e6, equityTotal: 295000e6 },
          marketCap: 330000e6, marketProvenance: mp,
        },
        // Stale fiscal end date (2023-12-31 -> 366d gap > 95d) -> excluded
        {
          id: '0000831001', cik: '0000831001', name: 'Stale Bank', ticker: 'STLB', sourceSystem: 'SEC_EDGAR',
          sector: 'financial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD',
          fiscalYear: 2023, fiscalEndDate: '2023-12-31',
          filingProvenance: { rceptNo: '0000831001-24-000001', form: '10-K', filedDate: '2024-02-20' },
          metrics: { rev: 50000e6, net: 10000e6, assets: 1000000e6, equityTotal: 100000e6 },
          marketCap: 120000e6, marketProvenance: mp,
        },
        // Missing marketProvenance -> included for ratios, market multiples null + reason
        {
          id: '0000072971', cik: '0000072971', name: 'Wells Fargo', ticker: 'WFC', sourceSystem: 'SEC_EDGAR',
          sector: 'financial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD',
          fiscalYear: 2024, fiscalEndDate: '2024-12-31',
          filingProvenance: { rceptNo: '0000072971-25-000010', form: '10-K', filedDate: '2025-02-21' },
          metrics: { rev: 82000e6, net: 19700e6, assets: 1930000e6, equityTotal: 185000e6 },
          marketCap: 240000e6, // NO marketProvenance!
        },
        // Sample data -> blocked
        {
          id: 'SAMPLE-1', name: '가상 제조기업 A', source: '가상 데이터', isSample: true,
          sector: 'financial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD',
          fiscalYear: 2024, fiscalEndDate: '2024-12-31',
          filingProvenance: { rceptNo: '0000000000-25-000001' },
          metrics: { rev: 1000, net: 100, assets: 10000, equityTotal: 1000 },
        },
      ];

      const finBench = gi.benchmarkGlobalPeers(jpm, peers);
      const wfcEntry = finBench.includedPeers.find((p) => p.peer.id === '0000072971');

      // Non-financial peer missing EV bridge (cash omitted) -> EV/EBITDA must be null (no 0 imputation!)
      const incompleteBridge = gi.computePeerMultiplesAndRatios(gi.normalizeGlobalPeer({
        id: 'NO-BRIDGE', name: 'NoBridge Corp', sector: 'nonfinancial',
        accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD',
        fiscalYear: 2024, fiscalEndDate: '2024-12-31',
        filingProvenance: { rceptNo: '0001111111-25-000001' },
        metrics: { rev: 10000, op: 2000, net: 1500, equityTotal: 5000, ebitda: 2500, debt: 1000 },
        marketCap: 20000, marketProvenance: mp,
      }));

      return { finBench, wfcEntry, incompleteBridge };
    });

    // Financial benchmark blocks EV multiples and allows only PER & PBR
    expect(res.finBench.ok).toBe(true);
    expect(res.finBench.allowedMultiples).toEqual(['per', 'pbr']);
    expect(res.finBench.blockedMultiples).toEqual(['evEbitda', 'evEbit', 'pFcf']);
    expect(res.finBench.target.multiples.evEbitda).toBeNull();
    expect(res.finBench.target.excludedMultiples.evEbitda).toBe('SECTOR_BLOCKED_FINANCIAL_EV_MULTIPLE');

    // Stale fiscal date & sample data excluded
    expect(res.finBench.excludedPeers.some((e) => e.id === '0000831001' && e.reasons[0].startsWith('FISCAL_END_GAP_EXCEEDED'))).toBe(true);
    expect(res.finBench.excludedPeers.some((e) => e.id === 'SAMPLE-1' && e.reasons.includes('SAMPLE_DATA_CONTAMINATION_BLOCKED'))).toBe(true);

    // Missing marketProvenance nulls market multiples while keeping filing ratios intact
    expect(res.wfcEntry.multiples.per).toBeNull();
    expect(res.wfcEntry.multiples.pbr).toBeNull();
    expect(res.wfcEntry.excludedMultiples.market).toBe('MISSING_MARKET_PROVENANCE');
    expect(res.wfcEntry.ratios.roe).toBeGreaterThan(0);

    // Incomplete EV bridge blocks EV/EBITDA without imputing 0
    expect(res.incompleteBridge.ev).toBeNull();
    expect(res.incompleteBridge.multiples.evEbitda).toBeNull();
    expect(res.incompleteBridge.excludedMultiples.evEbitda).toBe('INCOMPLETE_EV_BRIDGE');
  });
});
