import { openCompanyLookup } from './helpers/company-lookup.mjs';
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

// Realistic multi-period SEC EDGAR dataset mimicking live AAPL companyfacts:
// - Newer Q1 FY2026 10-Q instant BS facts (2025-12-27)
// - FY2025 10-K (2025-09-27) + 10-K/A amendment + comparative FY2024 (2024-09-28)
// - Cover-page EntityCommonStockSharesOutstanding (+20 days after FY end: 2025-10-17)
// - Deprecated older tag (Revenues ending 2023-09-30)
const realisticMultiPeriodSec = {
  submissions: {
    cik: '0000320193',
    name: 'Apple Inc.',
    tickers: ['AAPL'],
    fiscalYearEnd: '0927',
    filings: {
      recent: {
        accessionNumber: [
          '0000320193-26-000007',
          '0000320193-25-000150',
          '0000320193-25-000123',
          '0000320193-24-000123',
        ],
        filingDate: ['2026-01-31', '2025-11-15', '2025-11-01', '2024-11-01'],
        acceptanceDateTime: [
          '2026-01-31T10:05:00Z',
          '2025-11-15T16:20:00Z',
          '2025-11-01T10:01:36Z',
          '2024-11-01T10:01:36Z',
        ],
        reportDate: ['2025-12-27', '2025-09-27', '2025-09-27', '2024-09-28'],
        form: ['10-Q', '10-K/A', '10-K', '10-K'],
        primaryDocument: ['aapl-20251227.htm', 'aapl-20250927a.htm', 'aapl-20250927.htm', 'aapl-20240928.htm'],
      },
    },
  },
  companyfacts: {
    cik: 320193,
    entityName: 'Apple Inc.',
    facts: {
      dei: {
        EntityCommonStockSharesOutstanding: {
          units: {
            shares: [
              { end: '2025-10-17', val: 14950000000, accn: '0000320193-25-000123', fy: 2025, fp: 'FY', form: '10-K', filed: '2025-11-01' },
              { end: '2024-10-18', val: 15116786000, accn: '0000320193-24-000123', fy: 2024, fp: 'FY', form: '10-K', filed: '2024-11-01' },
            ],
          },
        },
      },
      'us-gaap': {
        Revenues: {
          units: {
            USD: [
              // Older deprecated tag only present up to FY2023
              { start: '2022-09-25', end: '2023-09-30', val: 383285000000, accn: '0000320193-23-000106', fy: 2023, fp: 'FY', form: '10-K', filed: '2023-11-03' },
            ],
          },
        },
        RevenueFromContractWithCustomerExcludingAssessedTax: {
          units: {
            USD: [
              { start: '2023-10-01', end: '2024-09-28', val: 391035000000, accn: '0000320193-24-000123', fy: 2024, fp: 'FY', form: '10-K', filed: '2024-11-01' },
              // Comparative FY2024 inside FY2025 10-K carries fy: 2025, fp: FY!
              { start: '2023-10-01', end: '2024-09-28', val: 391035000000, accn: '0000320193-25-000123', fy: 2025, fp: 'FY', form: '10-K', filed: '2025-11-01' },
              // Original FY2025 10-K + amended 10-K/A on same reportDate 2025-09-27
              { start: '2024-09-29', end: '2025-09-27', val: 410000000000, accn: '0000320193-25-000123', fy: 2025, fp: 'FY', form: '10-K', filed: '2025-11-01' },
              { start: '2024-09-29', end: '2025-09-27', val: 412500000000, accn: '0000320193-25-000150', fy: 2025, fp: 'FY', form: '10-K/A', filed: '2025-11-15' },
              // Newer Q1 FY2026 10-Q
              { start: '2025-09-28', end: '2025-12-27', val: 128000000000, accn: '0000320193-26-000007', fy: 2026, fp: 'Q1', form: '10-Q', filed: '2026-01-31' },
            ],
          },
        },
        OperatingIncomeLoss: {
          units: {
            USD: [
              { start: '2023-10-01', end: '2024-09-28', val: 123216000000, accn: '0000320193-24-000123', fy: 2024, fp: 'FY', form: '10-K', filed: '2024-11-01' },
              { start: '2024-09-29', end: '2025-09-27', val: 130000000000, accn: '0000320193-25-000123', fy: 2025, fp: 'FY', form: '10-K', filed: '2025-11-01' },
              { start: '2025-09-28', end: '2025-12-27', val: 44000000000, accn: '0000320193-26-000007', fy: 2026, fp: 'Q1', form: '10-Q', filed: '2026-01-31' },
            ],
          },
        },
        NetIncomeLoss: {
          units: {
            USD: [
              { start: '2023-10-01', end: '2024-09-28', val: 93736000000, accn: '0000320193-24-000123', fy: 2024, fp: 'FY', form: '10-K', filed: '2024-11-01' },
              { start: '2024-09-29', end: '2025-09-27', val: 101000000000, accn: '0000320193-25-000123', fy: 2025, fp: 'FY', form: '10-K', filed: '2025-11-01' },
              { start: '2025-09-28', end: '2025-12-27', val: 37000000000, accn: '0000320193-26-000007', fy: 2026, fp: 'Q1', form: '10-Q', filed: '2026-01-31' },
            ],
          },
        },
        Assets: {
          units: {
            USD: [
              { end: '2024-09-28', val: 364980000000, accn: '0000320193-24-000123', fy: 2024, fp: 'FY', form: '10-K', filed: '2024-11-01' },
              { end: '2025-09-27', val: 380000000000, accn: '0000320193-25-000123', fy: 2025, fp: 'FY', form: '10-K', filed: '2025-11-01' },
              // Newer 10-Q instant BS fact that previously caused MIXED_FISCAL_END_DATES!
              { end: '2025-12-27', val: 395000000000, accn: '0000320193-26-000007', fy: 2026, fp: 'Q1', form: '10-Q', filed: '2026-01-31' },
            ],
          },
        },
        Liabilities: {
          units: {
            USD: [
              { end: '2024-09-28', val: 308030000000, accn: '0000320193-24-000123', fy: 2024, fp: 'FY', form: '10-K', filed: '2024-11-01' },
              { end: '2025-09-27', val: 315000000000, accn: '0000320193-25-000123', fy: 2025, fp: 'FY', form: '10-K', filed: '2025-11-01' },
              { end: '2025-12-27', val: 325000000000, accn: '0000320193-26-000007', fy: 2026, fp: 'Q1', form: '10-Q', filed: '2026-01-31' },
            ],
          },
        },
        StockholdersEquity: {
          units: {
            USD: [
              { end: '2024-09-28', val: 56950000000, accn: '0000320193-24-000123', fy: 2024, fp: 'FY', form: '10-K', filed: '2024-11-01' },
              { end: '2025-09-27', val: 65000000000, accn: '0000320193-25-000123', fy: 2025, fp: 'FY', form: '10-K', filed: '2025-11-01' },
              { end: '2025-12-27', val: 70000000000, accn: '0000320193-26-000007', fy: 2026, fp: 'Q1', form: '10-Q', filed: '2026-01-31' },
            ],
          },
        },
        NetCashProvidedByUsedInOperatingActivities: {
          units: {
            USD: [
              { start: '2023-10-01', end: '2024-09-28', val: 118254000000, accn: '0000320193-24-000123', fy: 2024, fp: 'FY', form: '10-K', filed: '2024-11-01' },
              { start: '2024-09-29', end: '2025-09-27', val: 124000000000, accn: '0000320193-25-000123', fy: 2025, fp: 'FY', form: '10-K', filed: '2025-11-01' },
              { start: '2025-09-28', end: '2025-12-27', val: 32000000000, accn: '0000320193-26-000007', fy: 2026, fp: 'Q1', form: '10-Q', filed: '2026-01-31' },
            ],
          },
        },
        PaymentsToAcquirePropertyPlantAndEquipment: {
          units: {
            USD: [
              { start: '2023-10-01', end: '2024-09-28', val: 9447000000, accn: '0000320193-24-000123', fy: 2024, fp: 'FY', form: '10-K', filed: '2024-11-01' },
              { start: '2024-09-29', end: '2025-09-27', val: 10500000000, accn: '0000320193-25-000123', fy: 2025, fp: 'FY', form: '10-K', filed: '2025-11-01' },
              { start: '2025-09-28', end: '2025-12-27', val: 3000000000, accn: '0000320193-26-000007', fy: 2026, fp: 'Q1', form: '10-Q', filed: '2026-01-31' },
            ],
          },
        },
      },
    },
  },
};

async function openPage(page, target) {
  const drawer = page.locator('#fi59DrawerToggle');
  if (await drawer.isVisible()) await drawer.click();
  await page.locator(`.nav-item[data-target="${target}"]`).click();
}

async function readDownload(page, button, testInfo, prefix = '') {
  const pending = page.waitForEvent('download');
  await page.locator(button).click();
  const download = await pending;
  const path = testInfo.outputPath(prefix + download.suggestedFilename());
  await download.saveAs(path);
  return readFile(path, 'utf8');
}

test.describe('V70.2.3 Coherent Fiscal Period Selection — Live-Shape Default, Explicit FY/Q/TTM & Fail-Closed Preservation', () => {
  test('Default UI selection on multi-year 10-K + newer 10-Q + comparatives + cover-page shares resolves coherently without MIXED_FISCAL_END_DATES', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi70Sec && window.fi701Norm));

    await page.evaluate((ds) => {
      const sec = window.fi70Sec;
      sec.clearProxyCache();
      sec.configureProxy({
        proxyBaseUrl: 'https://dsukldtcibppndhnxfta.supabase.co/functions/v1/fi-api-sec',
        accessToken: 'jwt-v7023',
        rateLimitMs: 0,
        fetcher: async (_url, init) => {
          const body = JSON.parse(init.body);
          if (body.path === '/api/sec/tickers') {
            return { ok: true, status: 200, json: async () => ({ '0': { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' } }) };
          }
          if (body.path === '/api/sec/submissions') return { ok: true, status: 200, json: async () => ds.submissions };
          if (body.path === '/api/sec/companyfacts') return { ok: true, status: 200, json: async () => ds.companyfacts };
          return { ok: false, status: 404 };
        },
      });
      sec.mountPanel();
    }, realisticMultiPeriodSec);

    await page.locator('#fi622CmdSearch').click();
    await openCompanyLookup(page);
    await page.getByRole('button', {name:'미국 · SEC',exact:true}).click();
    await page.locator('#fi70SecQuery').fill('AAPL');
    await page.locator('#fi70SecQuery').press('Enter');
    await page.locator('.fi70-select-co[data-cik="0000320193"]').click();

    await expect(page.locator('#fi70SecResults')).toContainText('Apple Inc.');
    await expect(page.locator('#fi70SecResults')).toContainText('2025-09-27');
    await expect(page.locator('#fi70SecResults')).not.toContainText('MIXED_FISCAL_END_DATES');

    const selected = await page.evaluate(() => window.fi70Sec.getSelectedCompany());
    expect(selected.normalized.ok).toBe(true);
    expect(selected.normalized.period.fiscalEndDate).toBe('2025-09-27');
    expect(selected.normalized.metrics.rev).toBe(412500000000); // 10-K/A amendment superseded original 10-K
    expect(selected.normalized.filing.isAmendment).toBe(true);
    expect(selected.normalized.metrics.assets).toBe(380000000000); // Excluded newer 10-Q 2025-12-27 assets
    expect(selected.normalized.shares.actualEnding).toBe(14950000000); // Preserved +20d cover-page shares
    expect(selected.normalized.identity.bsBalanced).toBe(true);
  });

  test('V72.1.1 SEC browser controls calculate, benchmark, download and invalidate artifacts', async ({ page }, testInfo) => {
    test.setTimeout(75_000);
    await page.clock.setFixedTime(new Date('2026-02-01T12:00:00Z'));
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html');
    await openPage(page, 'report');
    await page.locator('#fi72ExportBtn').click();
    await expect(page.locator('#fi72DownloadBtn')).toBeDisabled();
    await openPage(page, 'overview');

    await page.evaluate(({ submissions, companyfacts }) => {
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
    }, realisticMultiPeriodSec);
    await page.locator('#fi622CmdSearch').click();
    await openCompanyLookup(page);
    await page.getByRole('button', {name:'미국 · SEC',exact:true}).click();
    await page.locator('#fi70SecQuery').fill('AAPL');
    await page.locator('#fi70SecQuery').press('Enter');
    await page.locator('.fi70-select-co[data-cik="0000320193"]').click();
    await expect(page.locator('#fi70SecResults')).toContainText('2025-09-27');

    await openPage(page, 'valuation');
    const assumptions = { Growth: 6, Margin: 28, Tax: 21, Da: 3, Capex: 3, Nwc: 1,
      Rf: 4.2, Erp: 5, Beta: 1.1, Kd: 4.5, Wd: 10, Tg: 2.5, Debt: 0, Cash: 0, Claims: 0 };
    for (const [name, value] of Object.entries(assumptions)) {
      await page.locator('#fi711' + name).fill(String(value));
    }
    await page.locator('#fi711RunBtn').click();
    await expect(page.locator('#fi711PerShare')).toContainText('USD');

    await openPage(page, 'peers');
    await page.locator('#fi712PeersJson').fill(JSON.stringify([{
      id: '0000789019', name: 'Synthetic peer', sourceSystem: 'SEC_EDGAR',
      fiscalYear: 2025, fiscalEndDate: '2025-09-30', currency: 'USD', accountingStandard: 'US-GAAP',
      consolidationBasis: 'CFS', sector: 'nonfinancial',
      filingProvenance: { rceptNo: '0000789019-25-000010', filedDate: '2025-11-01', form: '10-K' },
      metrics: { rev: 250e9, op: 110e9, net: 90e9, assets: 512e9, liab: 244e9, equityTotal: 268e9 },
    }]));
    await page.locator('#fi712RunBtn').click();
    await expect(page.locator('#fi712Status')).toContainText('포함 1개');

    await openPage(page, 'report');
    await page.locator('#fi72ExportBtn').click();
    const envelope = JSON.parse(await readDownload(page, '#fi72DownloadBtn', testInfo));
    expect(envelope).toMatchObject({
      schema: 'fi_pi.research_bridge.v1', market: 'US', currency: 'USD',
      research_only: true, trading_execution_allowed: false,
    });
    expect(envelope.payload.facts.filing_availability.fiscal_end_date).toBe('2025-09-27');
    // Independent check: 9.0855% WACC, year-one FCFF 96.4722B, year-five FCFF 121.793929780512B.
    expect(envelope.payload.estimates.valuation.fcff_per_share).toBeCloseTo(110.04001311485334, 8);
    expect(envelope.payload.estimates.peer_summary.included_count).toBe(1);
    await page.locator('#fi713GenerateBtn').click();
    const report = JSON.parse(await readDownload(page, '#fi713DownloadJsonBtn', testInfo));
    expect(report.report.facts.provenance.rceptNo).toBe(envelope.payload.facts.filing_availability.receipt_no);
    expect(report.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(await readDownload(page, '#fi713DownloadHtmlBtn', testInfo)).toContain(report.sha256);

    await page.locator('#fi713AllowStale').check();
    await expect(page.locator('#fi713DownloadJsonBtn')).toBeDisabled();
    await openPage(page, 'valuation');
    await page.locator('#fi711Growth').fill('7');
    await openPage(page, 'report');
    await expect(page.locator('#fi72DownloadBtn')).toBeDisabled();
    await page.locator('#fi72ExportBtn').click();
    const refreshed = JSON.parse(await readDownload(page, '#fi72DownloadBtn', testInfo, 'refreshed-'));
    expect(refreshed.payload.estimates.valuation.fcff_per_share).toBeNull();
    await openPage(page, 'overview');
    await page.locator('#fi622CmdSearch').click();
    await page.getByRole('button', {name:'국내 · DART',exact:true}).click();
    await openCompanyLookup(page);
    await page.locator('#demo').click();
    await openPage(page, 'report');
    await expect(page.locator('#fi72DownloadBtn')).toBeDisabled();
    await page.locator('#fi72ExportBtn').click();
    await expect(page.locator('#fi72Status')).toContainText('SAMPLE_DATA_CONTAMINATION_BLOCKED');
  });

  test('Explicit FY2024, explicit Q1 FY2026 10-Q, point-in-time before 10-K/A, and TTM derivation all work coherently', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi70Sec && window.fi701Norm));

    const res = await page.evaluate((ds) => {
      const norm = window.fi701Norm;
      const fy2024 = norm.normalizeSecStatement(ds.companyfacts, ds.submissions, { fy: 2024, fp: 'FY' });
      const fy2025BeforeAmend = norm.normalizeSecStatement(ds.companyfacts, ds.submissions, {
        fy: 2025,
        fp: 'FY',
        asOfDate: '2025-11-10',
      });
      const q1_2026 = norm.normalizeSecStatement(ds.companyfacts, ds.submissions, {
        periodType: 'Q',
        fp: 'Q1',
        fiscalEndDate: '2025-12-27',
      });
      // TTM using FY2025 + Q1_2026 - Q1_2025 (synthetic coherent prior Q1 matching 2024-12-28)
      const q1_2025 = {
        ok: true,
        period: { fiscalYear: 2025, periodKind: 'Q', fiscalStartDate: '2024-09-29', fiscalEndDate: '2024-12-28' },
        filing: { rceptNo: 'acc-q125' },
        basis: { currency: 'USD', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS' },
        metrics: { rev: 120000000000, op: 40000000000, net: 34000000000, ocf: 29000000000, capexCash: 2500000000 },
      };
      const fy2025 = norm.normalizeSecStatement(ds.companyfacts, ds.submissions, { fy: 2025, fp: 'FY' });
      const ttm = norm.computeTtm(fy2025, q1_2026, q1_2025);
      return { fy2024, fy2025BeforeAmend, q1_2026, ttm };
    }, realisticMultiPeriodSec);

    expect(res.fy2024.ok).toBe(true);
    expect(res.fy2024.period.fiscalEndDate).toBe('2024-09-28');
    expect(res.fy2024.metrics.rev).toBe(391035000000);
    expect(res.fy2024.metrics.assets).toBe(364980000000);

    expect(res.fy2025BeforeAmend.ok).toBe(true);
    expect(res.fy2025BeforeAmend.metrics.rev).toBe(410000000000);
    expect(res.fy2025BeforeAmend.filing.isAmendment).toBe(false);

    expect(res.q1_2026.ok).toBe(true);
    expect(res.q1_2026.period.periodKind).toBe('Q');
    expect(res.q1_2026.period.fiscalEndDate).toBe('2025-12-27');
    expect(res.q1_2026.metrics.rev).toBe(128000000000);
    expect(res.q1_2026.metrics.assets).toBe(395000000000);

    expect(res.ttm.ok).toBe(true);
    expect(res.ttm.metrics.rev).toBe(412500000000 + 128000000000 - 120000000000);
  });

  test('Fail-closed accounting validation is preserved (raw mixed dates still fail closed) and panel renders with zero overflow', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi70Sec && window.fi701Norm));

    const out = await page.evaluate(() => {
      const mixedFacts = {
        cik: 320193,
        entityName: 'Corrupted Mixed Corp',
        facts: {
          'us-gaap': {
            Revenues: { units: { USD: [{ start: '2024-01-01', end: '2024-12-31', val: 100, accn: '0000320193-25-000001', fy: 2024, fp: 'FY', form: '10-K', filed: '2025-02-01' }] } },
            Assets: { units: { USD: [{ end: '2023-12-31', val: 500, accn: '0000320193-24-000001', fy: 2024, fp: 'FY', form: '10-K', filed: '2024-02-01' }] } },
          },
        },
      };
      window.fi70Sec.mountPanel();
      return window.fi701Norm.normalizeSecStatement(mixedFacts, null, { fy: 2024, fp: 'FY' });
    });

    expect(out.ok).toBe(false);
    expect(out.error).toBe('MIXED_FISCAL_END_DATES');
    expect(out.metrics).toBeNull();

    await page.locator('#fi622CmdSearch').click();
    await openCompanyLookup(page);
    await page.getByRole('button', {name:'미국 · SEC',exact:true}).click();
    await expect(page.locator('#fi70SecPanel')).toBeVisible();
    await expect(page.locator('#fi70SecPanel > div:first-child > div:first-child')).toContainText('(SEC EDGAR)');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });
});
