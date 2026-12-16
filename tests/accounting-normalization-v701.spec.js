import { openCompanyLookup } from './helpers/company-lookup.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const golden = JSON.parse(
  fs.readFileSync(path.resolve('tests/fixtures/v701-accounting-normalization-golden.json'), 'utf8')
);
const v70Fixture = JSON.parse(
  fs.readFileSync(path.resolve('tests/fixtures/v70-sec-edgar-golden.json'), 'utf8')
);

test.describe('V70.1 Global Accounting Normalization & Connected SEC Proxy Workflow', () => {
  test('Normalizes Samsung DART K-IFRS & Apple SEC US-GAAP: units, equity/NCI, actual vs weighted shares, cash vs non-cash CAPEX & cross-filing audit', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi701Norm && window.fi70Sec));

    const res = await page.evaluate((g) => {
      const norm = window.fi701Norm;
      const samsung = norm.normalizeDartStatement(g.samsungDartFy2025.rows, g.samsungDartFy2025.meta);
      const apple = norm.normalizeSecStatement(
        g.appleSecFy2024.companyfacts,
        g.appleSecFy2024.submissions,
        { fy: 2024, fp: 'FY' }
      );
      const cross = norm.checkCrossFilingConsistency(samsung, apple);
      return { version: norm.version, samsung, apple, cross };
    }, golden);

    expect(res.version).toBe('70.1.0');

    // Samsung DART FY2025 K-IFRS (millions KRW -> base KRW)
    const sExp = golden.samsungDartFy2025.expected;
    expect(res.samsung.ok).toBe(true);
    expect(res.samsung.basis.currency).toBe('KRW');
    expect(res.samsung.basis.accountingStandard).toBe('K-IFRS');
    expect(res.samsung.basis.originalUnitScale).toBe(1000000);
    expect(res.samsung.metrics.assets).toBe(sExp.assets);
    expect(res.samsung.metrics.liab).toBe(sExp.liab);
    expect(res.samsung.metrics.equityTotal).toBe(sExp.equityTotal);
    expect(res.samsung.metrics.equityParent).toBe(sExp.equityParent);
    expect(res.samsung.metrics.equityNci).toBe(sExp.equityNci);
    expect(res.samsung.metrics.netParent).toBe(sExp.netParent);
    expect(res.samsung.metrics.netNci).toBe(sExp.netNci);
    expect(res.samsung.metrics.capexCash).toBe(sExp.capexCash);
    expect(res.samsung.metrics.fcfCash).toBe(sExp.fcfCash);
    expect(res.samsung.identity.bsBalanced).toBe(true);
    expect(res.samsung.identity.equitySplitBalanced).toBe(true);

    // Apple SEC FY2024 US-GAAP: acceptance timestamp, cash vs non-cash CAPEX, actual vs weighted shares
    const aExp = golden.appleSecFy2024.expected;
    expect(res.apple.ok).toBe(true);
    expect(res.apple.basis.currency).toBe('USD');
    expect(res.apple.basis.accountingStandard).toBe('US-GAAP');
    expect(res.apple.filing.acceptanceDateTime).toBe(aExp.acceptanceDateTime);
    expect(res.apple.metrics.capexCash).toBe(aExp.capexCash);
    expect(res.apple.metrics.capexNonCash).toBe(aExp.capexNonCash);
    expect(res.apple.metrics.fcfCash).toBe(aExp.fcfCash);
    expect(res.apple.shares.actualEnding).toBe(aExp.sharesActualEnding);
    expect(res.apple.shares.weightedBasic).toBe(aExp.sharesWeightedBasic);
    expect(res.apple.shares.weightedDiluted).toBe(aExp.sharesWeightedDiluted);
    expect(res.apple.identity.bsBalanced).toBe(true);

    // Cross-filing audit flags currency/standard/date differences without implicit FX conversion
    expect(res.cross.comparable).toBe(false);
    expect(res.cross.diffs).toContain('CURRENCY_DIFF(KRW vs USD)');
    expect(res.cross.diffs).toContain('STANDARD_DIFF(K-IFRS vs US-GAAP)');
  });

  test('Quarterly vs YTD vs TTM derivation, basis-mismatch guards, and intra-day acceptanceDateTime point-in-time ordering', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi701Norm && window.fi70Sec));

    const res = await page.evaluate((g) => {
      const norm = window.fi701Norm;
      const q = g.quarterlyYtdTtmCase;
      const mk = (fy, kind, start, end, rcept, metrics, cur = 'USD', std = 'US-GAAP') => ({
        ok: true,
        period: { fiscalYear: fy, periodKind: kind, fiscalStartDate: start, fiscalEndDate: end },
        filing: { rceptNo: rcept },
        basis: { currency: cur, accountingStandard: std, consolidationBasis: 'CFS' },
        metrics,
      });

      const fy24 = mk(2024, 'FY', '2023-10-01', '2024-09-28', 'acc-fy24', q.fy2024);
      const ytd24 = mk(2024, 'YTD_Q2', '2023-10-01', '2024-03-30', 'acc-ytd24', q.ytdQ2_2024);
      const q1_25 = mk(2025, 'Q', '2024-09-29', '2024-12-28', 'acc-q125', q.q1_2025);
      const ytd25 = mk(2025, 'YTD_Q2', '2024-09-29', '2025-03-29', 'acc-ytd25', q.ytdQ2_2025);
      const badCur = mk(2025, 'YTD_Q2', '2024-09-29', '2025-03-29', 'acc-bad', q.ytdQ2_2025, 'EUR', 'IFRS');

      const q2Derived = norm.computeQuarterlyFromYtd(ytd25, q1_25);
      const ttmDerived = norm.computeTtm(fy24, ytd25, ytd24);
      const ttmRejected = norm.computeTtm(fy24, badCur, ytd24);

      const classes = {
        q: norm.classifyDurationPeriod('2024-09-29', '2024-12-28').kind,
        ytd2: norm.classifyDurationPeriod('2024-09-29', '2025-03-29').kind,
        ytd3: norm.classifyDurationPeriod('2024-09-29', '2025-06-28').kind,
        fy: norm.classifyDurationPeriod('2023-10-01', '2024-09-28').kind,
      };

      // Intra-day same-date amendment distinguished strictly by acceptanceDateTime
      const intradaySubs = {
        cik: '0009999999',
        name: 'INTRADAY TEST CORP',
        tickers: ['IDTC'],
        filings: {
          recent: {
            accessionNumber: ['0009999999-25-000002', '0009999999-25-000001'],
            filingDate: ['2025-02-20', '2025-02-20'],
            acceptanceDateTime: ['2025-02-20T18:30:00Z', '2025-02-20T14:00:00Z'],
            reportDate: ['2024-12-31', '2024-12-31'],
            form: ['10-K/A', '10-K'],
            primaryDocument: ['a.htm', 'o.htm'],
          },
        },
      };
      const intradayFacts = {
        cik: 9999999,
        entityName: 'INTRADAY TEST CORP',
        facts: {
          'us-gaap': {
            Revenues: {
              units: {
                USD: [
                  { start: '2024-01-01', end: '2024-12-31', val: 500000000, accn: '0009999999-25-000001', fy: 2024, fp: 'FY', form: '10-K', filed: '2025-02-20' },
                  { start: '2024-01-01', end: '2024-12-31', val: 492000000, accn: '0009999999-25-000002', fy: 2024, fp: 'FY', form: '10-K/A', filed: '2025-02-20' },
                ],
              },
            },
          },
        },
      };
      const beforeAmendTs = norm.normalizeSecStatement(intradayFacts, intradaySubs, {
        fy: 2024,
        fp: 'FY',
        asOfTimestamp: '2025-02-20T16:00:00Z',
      });
      const afterAmendTs = norm.normalizeSecStatement(intradayFacts, intradaySubs, {
        fy: 2024,
        fp: 'FY',
        asOfTimestamp: '2025-02-20T19:00:00Z',
      });

      return { classes, q2Derived, ttmDerived, ttmRejected, beforeAmendTs, afterAmendTs };
    }, golden);

    expect(res.classes).toEqual({ q: 'Q', ytd2: 'YTD_Q2', ytd3: 'YTD_Q3', fy: 'FY' });
    expect(res.q2Derived.ok).toBe(true);
    expect(res.q2Derived.metrics).toEqual(golden.quarterlyYtdTtmCase.expectedQ2_2025);
    expect(res.ttmDerived.ok).toBe(true);
    expect(res.ttmDerived.metrics).toEqual(golden.quarterlyYtdTtmCase.expectedTtmQ2_2025);
    expect(res.ttmRejected.ok).toBe(false);
    expect(res.ttmRejected.metrics).toBeNull();

    expect(res.beforeAmendTs.metrics.rev).toBe(500000000);
    expect(res.beforeAmendTs.filing.isAmendment).toBe(false);
    expect(res.afterAmendTs.metrics.rev).toBe(492000000);
    expect(res.afterAmendTs.filing.isAmendment).toBe(true);
    expect(res.afterAmendTs.filing.acceptanceDateTime).toBe('2025-02-20T18:30:00Z');
  });

  test('SEC proxy rate limiting, TTL caching, 429/503 retries, and connected search -> select -> normalized UI workflow', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi70Sec && window.fi701Norm));

    const proxyStats = await page.evaluate(async ({ g, fx }) => {
      const sec = window.fi70Sec;
      sec.clearProxyCache();

      // 1) Retry on transient 429 + 503, then succeed on 3rd attempt
      let callCount = 0;
      const sleepLog = [];
      const retryRes = await sec.fetchViaProxy('submissions', { cik: '320193' }, {
        proxyBaseUrl: 'https://proxy.example.test',
        accessToken: 'jwt-test',
        rateLimitMs: 0,
        retryDelayMs: 5,
        maxRetries: 2,
        sleep: async (ms) => { sleepLog.push(ms); },
        fetcher: async () => {
          callCount++;
          if (callCount === 1) return { ok: false, status: 429, headers: new Headers({ 'retry-after': '1' }) };
          if (callCount === 2) return { ok: false, status: 503, headers: new Headers() };
          return { ok: true, status: 200, json: async () => g.appleSecFy2024.submissions };
        },
      });

      // 2) Second identical call hits TTL cache without calling fetcher
      let cacheFetcherCalls = 0;
      const cacheRes = await sec.fetchViaProxy('submissions', { cik: '320193' }, {
        proxyBaseUrl: 'https://proxy.example.test',
        accessToken: 'jwt-test',
        fetcher: async () => {
          cacheFetcherCalls++;
          return { ok: true, status: 200, json: async () => g.appleSecFy2024.submissions };
        },
      });

      // 3) Wire connected UI search -> company selection -> proxy fetch -> normalized display
      sec.loadTickerIndex(fx.tickers);
      sec.configureProxy({
        proxyBaseUrl: 'https://proxy.example.test',
        accessToken: 'jwt-test',
        rateLimitMs: 0,
        fetcher: async (url) => {
          if (url.includes('/api/sec/submissions')) {
            return { ok: true, status: 200, json: async () => g.appleSecFy2024.submissions };
          }
          if (url.includes('/api/sec/companyfacts')) {
            return { ok: true, status: 200, json: async () => g.appleSecFy2024.companyfacts };
          }
          return { ok: false, status: 404 };
        },
      });
      sec.mountPanel();

      return { callCount, sleepLog, retryRes, cacheRes, cacheFetcherCalls };
    }, { g: golden, fx: v70Fixture });

    expect(proxyStats.callCount).toBe(3);
    expect(proxyStats.sleepLog.length).toBe(2);
    expect(proxyStats.retryRes.ok).toBe(true);
    expect(proxyStats.retryRes.cached).toBe(false);
    expect(proxyStats.retryRes.attempts).toBe(3);
    expect(proxyStats.cacheRes.ok).toBe(true);
    expect(proxyStats.cacheRes.cached).toBe(true);
    expect(proxyStats.cacheFetcherCalls).toBe(0);

    // Connected UI workflow: type AAPL -> search -> click select button -> normalized metrics render
    await page.locator('#fi622CmdSearch').click();
    await openCompanyLookup(page);
    await page.getByRole('button', {name:'미국 · SEC',exact:true}).click();
    await page.locator('#fi70SecQuery').fill('AAPL');
    await page.locator('#fi70SecSearchBtn').click();
    await expect(page.locator('.fi70-select-co[data-cik="0000320193"]')).toBeVisible();
    await page.locator('.fi70-select-co[data-cik="0000320193"]').click();

    await expect(page.locator('#fi70SecResults')).toContainText('Apple Inc.');
    await expect(page.locator('#fi70SecResults')).toContainText('현금 CAPEX');
    await expect(page.locator('#fi70SecResults')).toContainText('기말주식수');
    await expect(page.locator('#fi70SecResults')).toContainText('2024-11-01T10:01:36Z');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });
});
