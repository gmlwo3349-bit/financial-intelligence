import { openCompanyLookup } from './helpers/company-lookup.mjs';
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (r) => (r.request().url().startsWith('http://127.0.0.1:') ? r.continue() : r.abort()));
  await page.goto('/');
});

test('1. Lazy mounts on peers page, integrates V8 4-pillar matrix, trend, drill-down, layout, dark mode & preserves engine outputs', async ({ page }) => {
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));

  // Lazy mount: zero DOM footprint while on Overview
  expect(await page.locator('#fi746Desk').count()).toBe(0);
  expect(await page.evaluate(() => window.fi74Shell?.version)).toBe('74.6.0');

  await page.evaluate(() => {
    document.getElementById('demo').click();
    document.querySelector('.sidebar [data-target="peers"]').click();
  });
  await expect(page.locator('#fi746Desk')).toBeVisible();

  const engineBefore = await page.evaluate(() => JSON.stringify({ data, metrics, advanced: advanced(analyze(data)) }));

  // Trigger existing V8 peer sample analysis
  await page.locator('#peerSample').click();
  await expect(page.locator('#fi746Basis')).toContainText('가상/샘플 데이터');
  await expect(page.locator('#fi746Basis')).toContainText('연결 (CFS)');
  await expect(page.locator('#fi746Basis')).toContainText('KRW');

  // Verify 4 integrated pillars exist
  await expect(page.locator('#fi746Pillars')).toContainText('수익성');
  await expect(page.locator('#fi746Pillars')).toContainText('성장성');
  await expect(page.locator('#fi746Pillars')).toContainText('재무위험');
  await expect(page.locator('#fi746Pillars')).toContainText('상대가치');

  // Drill-down: Growth metric (m6) has authentic prior-year revenue trend bars
  await page.locator('#fi746MatrixWrap button[data-fi746-metric="m6"]').click();
  await expect(page.locator('#fi746Detail h3')).toHaveText('매출액 증가율');
  await expect(page.locator('#fi746Formula')).toContainText('(당기매출 − 전기매출) ÷ 전기매출');
  await expect(page.locator('#fi746Trend .fi746-trend-item')).toHaveCount(3);
  await expect(page.locator('#fi746OutlierBox')).toContainText('n=3 (< 4)');

  // Drill-down: Valuation metric (PER) excludes negative-net-income Peer C (2/3 valid, no 0 imputation)
  await page.locator('#fi746MatrixWrap button[data-fi746-metric="per"]').click();
  await expect(page.locator('#fi746Detail h3')).toHaveText('PER (연간)');
  await expect(page.locator('#fi746Detail')).toContainText('2/3 (결측 1)');
  await page.locator('#fi746Evidence summary').last().press('Enter');
  await expect(page.locator('#fi746Evidence details[open]')).toContainText('결측/음수 제외');

  // Target selector changes reference company
  await page.locator('#fi746TargetSelect').selectOption('1');
  await expect(page.locator('#fi746Detail')).toContainText('가상 제조 B');

  // PC split vs Mobile sequential stack & dark theme + 320px overflow check
  await page.locator('#fi74ThemeToggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-fi-theme', 'dark');
  const [mBox, dBox] = await Promise.all([
    page.locator('#fi746MatrixWrap').boundingBox(),
    page.locator('#fi746Detail').boundingBox(),
  ]);
  if (page.viewportSize().width >= 1024) expect(dBox.x).toBeGreaterThan(mBox.x);
  else expect(dBox.y).toBeGreaterThan(mBox.y);

  await page.setViewportSize({ width: 320, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // Engine outputs strictly unchanged
  const engineAfter = await page.evaluate(() => JSON.stringify({ data, metrics, advanced: advanced(analyze(data)) }));
  expect(engineAfter).toBe(engineBefore);
  expect(jsErrors).toEqual([]);
});

test('2. Integrates V69.1 Industry Terminal comparability exclusions, Tukey 1.5xIQR outliers, financial block & exact engine parity', async ({ page }) => {
  await page.evaluate(() => document.querySelector('.sidebar [data-target="peers"]').click());
  await page.waitForSelector('#fi69IndustryPanel');

  const engineParity = await page.evaluate(() => {
    const target = {
      name: 'Target Semi',
      code: '00126380',
      fiscalYear: 2025,
      fiscalEndDate: '2025-12-31',
      fs: 'CFS',
      currency: 'KRW',
      accountingStandard: 'K-IFRS',
      metrics: { revenueGrowthPct: 16, ebitMarginPct: 22, roicPct: 15, fcfMarginPct: 11, capexToRevenuePct: 18, netDebtToEbitda: 0.4 },
      multiples: { per: 15, pbr: 1.8, evEbitda: 9, evEbit: 12 },
    };
    const peers = [
      { name: 'Peer A', code: '00100001', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'CFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000101', metrics: { revenueGrowthPct: 10, ebitMarginPct: 15, roicPct: 11, fcfMarginPct: 8, capexToRevenuePct: 17, netDebtToEbitda: 1.1 }, multiples: { per: 12, pbr: 1.4, evEbitda: 7, evEbit: 10 } },
      { name: 'Peer B', code: '00100002', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'CFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000102', metrics: { revenueGrowthPct: 12, ebitMarginPct: 17, roicPct: 13, fcfMarginPct: 9, capexToRevenuePct: 19, netDebtToEbitda: 0.9 }, multiples: { per: 14, pbr: 1.6, evEbitda: 8, evEbit: 11 } },
      { name: 'Peer C', code: '00100003', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'CFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000103', metrics: { revenueGrowthPct: 14, ebitMarginPct: 18, roicPct: 14, fcfMarginPct: 10, capexToRevenuePct: 20, netDebtToEbitda: 0.6 }, multiples: { per: 15, pbr: 1.8, evEbitda: 9, evEbit: 12 } },
      { name: 'Peer D', code: '00100004', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'CFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000104', metrics: { revenueGrowthPct: 15, ebitMarginPct: 19, roicPct: 15, fcfMarginPct: 11, capexToRevenuePct: 21, netDebtToEbitda: 0.5 }, multiples: { per: 16, pbr: 2.0, evEbitda: 10, evEbit: 13 } },
      // Deliberate Tukey HIGH outlier on ebitMarginPct (65%) and PER (85x)
      { name: 'Peer Outlier', code: '00100005', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'CFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000105', metrics: { revenueGrowthPct: 18, ebitMarginPct: 65, roicPct: 16, fcfMarginPct: 12, capexToRevenuePct: 22, netDebtToEbitda: 0.2 }, multiples: { per: 85, pbr: 2.1, evEbitda: 11, evEbit: 14 } },
      // Excluded: target self-inclusion
      { name: 'Target Semi', code: '00126380', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'CFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000199', metrics: { ebitMarginPct: 22 } },
      // Excluded: OFS vs CFS mismatch
      { name: 'OFS Peer', code: '00100006', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'OFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000106', metrics: { ebitMarginPct: 14 } },
      // Excluded: USD vs KRW mismatch
      { name: 'USD Peer', code: '00100007', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'CFS', currency: 'USD', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000107', metrics: { ebitMarginPct: 20 } },
    ];
    window.fi69Industry.setTerminalState({ sector: 'SEMICONDUCTOR', target, peers });
    const bench = window.fi69Industry.benchmarkPeers('SEMICONDUCTOR', target, peers);
    return {
      ebitMedian: bench.kpiStats.ebitMarginPct.median,
      ebitP25: bench.kpiStats.ebitMarginPct.p25,
      ebitP75: bench.kpiStats.ebitMarginPct.p75,
      comparableCount: bench.comparability.comparableCount,
      excludedCount: bench.comparability.excludedCount,
    };
  });

  expect(engineParity.comparableCount).toBe(5);
  expect(engineParity.excludedCount).toBe(3);

  await expect(page.locator('#fi746Basis')).toContainText('포함 5 / 전체 8 (제외 3)');
  await page.locator('#fi746Basis .fi746-excl summary').click();
  await expect(page.locator('#fi746Basis .fi746-excl')).toContainText('TARGET_SELF_EXCLUDED');
  await expect(page.locator('#fi746Basis .fi746-excl')).toContainText('CONSOLIDATION_MISMATCH');
  await expect(page.locator('#fi746Basis .fi746-excl')).toContainText('CURRENCY_MISMATCH');

  // Verify Tukey outlier detection & clean median on ebitMarginPct
  await page.locator('#fi746MatrixWrap button[data-fi746-metric="ebitMarginPct"]').click();
  await expect(page.locator('#fi746OutlierBox')).toContainText('이상치 1건');
  await expect(page.locator('#fi746OutlierBox')).toContainText('Peer Outlier 65.00% (HIGH)');
  await expect(page.locator('#fi746OutlierBox')).toContainText('클린 중앙값 17.50%');
  await expect(page.locator('#fi746Detail')).toContainText(engineParity.ebitMedian.toFixed(2) + '%');

  // Switch sector to FINANCIAL_BANK -> EV/EBITDA & EV/EBIT must be blocked
  await page.locator('#fi69SectorSelect').selectOption('FINANCIAL_BANK');
  await page.locator('#fi746Pillars button[data-fi746-pillar="valuation"]').click();
  await page.locator('#fi746MatrixWrap button[data-fi746-metric="val_evEbitda"]').click();
  await expect(page.locator('#fi746Detail')).toContainText('금융·은행 업종에는 EV/EBITDA');
});

test('3. Integrates V71.2 Global Peer benchmark, honors unimplemented pillars without fabrication, and displays FX/Tukey controls', async ({ page }) => {
  await page.waitForFunction(() => Boolean(window.fi70Sec && window.fi712GlobalIndustry));

  // Activate a verified US SEC company using offline mock proxy fetcher (zero external network)
  await page.evaluate(() => {
    const submissions = {
      cik: '0000320193',
      name: 'Apple Inc.',
      tickers: ['AAPL'],
      filings: {
        recent: {
          accessionNumber: ['0000320193-25-000079'],
          filingDate: ['2025-10-31'],
          reportDate: ['2025-09-27'],
          form: ['10-K'],
        },
      },
    };
    const mk = (val) => ({
      units: {
        USD: [{
          val, fy: 2025, fp: 'FY', form: '10-K', frame: 'CY2025',
          start: '2024-09-29', end: '2025-09-27', filed: '2025-10-31',
          accn: '0000320193-25-000079',
        }],
      },
    });
    const mkInstant = (val) => ({
      units: {
        USD: [{
          val, fy: 2025, fp: 'FY', form: '10-K', frame: 'CY2025Q3I',
          end: '2025-09-27', filed: '2025-10-31',
          accn: '0000320193-25-000079',
        }],
      },
    });
    const companyfacts = {
      cik: 320193,
      entityName: 'Apple Inc.',
      facts: {
        'us-gaap': {
          RevenueFromContractWithCustomerExcludingAssessedTax: mk(416000000000),
          OperatingIncomeLoss: mk(133000000000),
          NetIncomeLoss: mk(112000000000),
          Assets: mkInstant(380000000000),
          Liabilities: mkInstant(310000000000),
          StockholdersEquity: mkInstant(70000000000),
          NetCashProvidedByUsedInOperatingActivities: mk(128000000000),
          PaymentsToAcquirePropertyPlantAndEquipment: mk(10500000000),
        },
      },
    };
    window.fi70Sec.configureProxy({
      proxyBaseUrl: 'https://example.supabase.co/functions/v1/fi-api-sec',
      accessToken: 'test-jwt',
      rateLimitMs: 0,
      fetcher: async (_url, init) => {
        const { path } = JSON.parse(init.body);
        const responses = {
          '/api/sec/tickers': { 0: { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' } },
          '/api/sec/submissions': submissions,
          '/api/sec/companyfacts': companyfacts,
        };
        return { ok: true, status: 200, json: async () => responses[path] };
      },
    });
  });

  await openCompanyLookup(page);
  await page.getByRole('button', { name: '미국 · SEC', exact: true }).click();
  await page.locator('#fi70SecQuery').fill('AAPL');
  await page.locator('#fi70SecQuery').press('Enter');
  await page.locator('.fi70-select-co[data-cik="0000320193"]').click();
  await expect(page.locator('#fi70SecResults')).toContainText('2025-09-27');

  await page.evaluate(() => document.querySelector('.sidebar [data-target="peers"]').click());
  await page.waitForSelector('#fi712GlobalIndustryPanel');

  const peerJson = JSON.stringify([
    { id: 'P1', name: 'Global Peer 1', sector: 'nonfinancial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD', fiscalYear: 2025, fiscalEndDate: '2025-09-30', filingProvenance: { rceptNo: '0000789019-25-000010' }, metrics: { rev: 100e9, op: 15e9, net: 10e9, assets: 150e9, equityTotal: 90e9, ebitda: 20e9, fcfCash: 9e9, debt: 20e9, cash: 10e9, claims: 0 }, marketCap: 120e9, marketProvenance: { source: 'NASDAQ', asOfDate: '2025-11-15' } },
    { id: 'P2', name: 'Global Peer 2', sector: 'nonfinancial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD', fiscalYear: 2025, fiscalEndDate: '2025-09-30', filingProvenance: { rceptNo: '0000789019-25-000011' }, metrics: { rev: 120e9, op: 20.4e9, net: 14e9, assets: 160e9, equityTotal: 100e9, ebitda: 25e9, fcfCash: 12e9, debt: 25e9, cash: 15e9, claims: 0 }, marketCap: 196e9, marketProvenance: { source: 'NASDAQ', asOfDate: '2025-11-15' } },
    { id: 'P3', name: 'Global Peer 3', sector: 'nonfinancial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD', fiscalYear: 2025, fiscalEndDate: '2025-09-30', filingProvenance: { rceptNo: '0000789019-25-000012' }, metrics: { rev: 140e9, op: 25.2e9, net: 17e9, assets: 170e9, equityTotal: 110e9, ebitda: 30e9, fcfCash: 15e9, debt: 30e9, cash: 20e9, claims: 0 }, marketCap: 255e9, marketProvenance: { source: 'NASDAQ', asOfDate: '2025-11-15' } },
    { id: 'P4', name: 'Global Peer Outlier', sector: 'nonfinancial', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS', currency: 'USD', fiscalYear: 2025, fiscalEndDate: '2025-09-30', filingProvenance: { rceptNo: '0000789019-25-000013' }, metrics: { rev: 110e9, op: 66e9, net: 50e9, assets: 180e9, equityTotal: 120e9, ebitda: 70e9, fcfCash: 40e9, debt: 10e9, cash: 30e9, claims: 0 }, marketCap: 3500e9, marketProvenance: { source: 'NASDAQ', asOfDate: '2025-11-15' } },
  ]);

  await page.locator('#fi712TargetMarketCap').fill('3400000000000');
  await page.locator('#fi712MarketSource').fill('NASDAQ');
  await page.locator('#fi712MarketDate').fill('2025-11-15');
  await page.locator('#fi712PeersJson').fill(peerJson);
  await page.locator('#fi712RunBtn').click();

  await expect(page.locator('#fi746Desk button[data-fi746-source="global"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#fi746Basis')).toContainText('blendedTargetPrice');
  await expect(page.locator('#fi746Basis')).toContainText('명시적 환율');

  // Unimplemented growth pillar in V71.2 must be honestly disclosed without fabricating numbers
  await page.locator('#fi746Pillars button[data-fi746-pillar="growth"]').click();
  await expect(page.locator('#fi746Desk .fi746-empty')).toContainText('미구현 산식 임의 생성 금지');

  // Switch back to all and inspect PER outlier & drill-down
  await page.locator('#fi746Pillars button[data-fi746-pillar="all"]').click();
  await page.locator('#fi746MatrixWrap button[data-fi746-metric="g_m_per"]').click();
  await expect(page.locator('#fi746OutlierBox')).toContainText('Global Peer Outlier');
  await expect(page.locator('#fi746Formula')).toContainText('blendedTargetPrice: null');
});
