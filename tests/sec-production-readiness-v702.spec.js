import { openCompanyLookup } from './helpers/company-lookup.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const v70Fixture = JSON.parse(
  fs.readFileSync(path.resolve('tests/fixtures/v70-sec-edgar-golden.json'), 'utf8')
);
const v701Golden = JSON.parse(
  fs.readFileSync(path.resolve('tests/fixtures/v701-accounting-normalization-golden.json'), 'utf8')
);

test.describe('V70.2 SEC Production Readiness — Cloud Config, Session Token, Hardening & Browser Smoke', () => {
  test('Wires actual FI_CLOUD_CONFIG URL/apikey + fi-v8-auth session token + POST /functions/v1/fi-api protocol and fails closed on expired/missing token', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi70Sec));

    const res = await page.evaluate(async (fx) => {
      const sec = window.fi70Sec;
      sec.clearProxyCache();

      // Simulate loaded cloud-config.js shape (exact production keys: url, key)
      window.FI_CLOUD_CONFIG = {
        url: 'https://dsukldtcibppndhnxfta.supabase.co',
        key: 'sb_publishable_test_key_v702',
      };
      const resolvedCfg = sec.resolveCloudProxyConfig({});

      // 1) Missing session -> fail closed 401
      localStorage.removeItem('fi-v8-auth');
      const unauth = await sec.fetchViaProxy('tickers', {});

      // 2) Expired session -> fail closed 401
      localStorage.setItem('fi-v8-auth', JSON.stringify({
        access_token: 'expired-jwt',
        expires_at: Math.floor(Date.now() / 1000) - 60,
      }));
      const expired = await sec.fetchViaProxy('tickers', {});

      // 3) Valid session -> sends POST /functions/v1/fi-api with apikey + Bearer + { path, params }
      localStorage.setItem('fi-v8-auth', JSON.stringify({
        access_token: 'valid-session-jwt-v702',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      }));
      let captured = null;
      const okRes = await sec.fetchViaProxy('submissions', { cik: '320193' }, {
        rateLimitMs: 0,
        fetcher: async (url, init) => {
          captured = {
            url,
            method: init.method,
            headers: init.headers,
            body: JSON.parse(init.body),
          };
          return { ok: true, status: 200, json: async () => fx.companies.AAPL.submissions };
        },
      });

      localStorage.removeItem('fi-v8-auth');
      return { resolvedCfg, unauth, expired, okRes, captured };
    }, v70Fixture);

    expect(res.resolvedCfg.baseUrl).toBe('https://dsukldtcibppndhnxfta.supabase.co/functions/v1/fi-api-sec');
    expect(res.resolvedCfg.baseUrl).not.toContain('/functions/v1/fi-api?');
    expect(res.resolvedCfg.baseUrl.endsWith('/functions/v1/fi-api')).toBe(false);
    expect(res.resolvedCfg.apiKey).toBe('sb_publishable_test_key_v702');
    expect(res.resolvedCfg.transport).toBe('post');

    expect(res.unauth.ok).toBe(false);
    expect(res.unauth.status).toBe(401);
    expect(res.expired.ok).toBe(false);
    expect(res.expired.status).toBe(401);

    expect(res.okRes.ok).toBe(true);
    expect(res.okRes.transport).toBe('post');
    expect(res.captured.url).toBe('https://dsukldtcibppndhnxfta.supabase.co/functions/v1/fi-api-sec');
    expect(res.captured.method).toBe('POST');
    expect(res.captured.headers.apikey).toBe('sb_publishable_test_key_v702');
    expect(res.captured.headers.Authorization).toBe('Bearer valid-session-jwt-v702');
    expect(res.captured.body).toEqual({ path: '/api/sec/submissions', params: { cik: '0000320193' } });
  });

  test('V70.2 5-point hardening: mixed-period fail-closed, issuer CIK mismatch, unknown NCI handling, Q/YTD alignment & acceptance-time provenance', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi701Norm && window.fi70Sec));

    const res = await page.evaluate((g) => {
      const norm = window.fi701Norm;

      // 1) Mixed-period fail-closed validation
      const mixedFacts = {
        cik: 320193,
        entityName: 'Mixed Period Corp',
        facts: {
          'us-gaap': {
            Revenues: { units: { USD: [{ start: '2024-01-01', end: '2024-12-31', val: 100, accn: '0000320193-25-000001', fy: 2024, fp: 'FY', form: '10-K', filed: '2025-02-01' }] } },
            Assets: { units: { USD: [{ end: '2023-12-31', val: 500, accn: '0000320193-24-000001', fy: 2024, fp: 'FY', form: '10-K', filed: '2024-02-01' }] } },
          },
        },
      };
      const mixedOut = norm.normalizeSecStatement(mixedFacts, null, { fy: 2024, fp: 'FY' });

      // 2) Issuer CIK mismatch between facts & submissions
      const mismatchOut = norm.normalizeSecStatement(
        g.appleSecFy2024.companyfacts,
        { cik: '0000789019', name: 'WRONG ISSUER', filings: { recent: { accessionNumber: [], filingDate: [], reportDate: [], form: [] } } },
        { fy: 2024, fp: 'FY' }
      );

      // 3) Unknown NCI handling (Assets - Liab != equityParent with no equityTotal/NCI)
      const unknownNciFacts = {
        cik: 1234567,
        entityName: 'Unknown NCI Corp',
        facts: {
          'us-gaap': {
            Assets: { units: { USD: [{ end: '2024-12-31', val: 1000, accn: '0001234567-25-000001', fy: 2024, fp: 'FY', form: '10-K', filed: '2025-02-10' }] } },
            Liabilities: { units: { USD: [{ end: '2024-12-31', val: 600, accn: '0001234567-25-000001', fy: 2024, fp: 'FY', form: '10-K', filed: '2025-02-10' }] } },
            StockholdersEquity: { units: { USD: [{ end: '2024-12-31', val: 350, accn: '0001234567-25-000001', fy: 2024, fp: 'FY', form: '10-K', filed: '2025-02-10' }] } },
          },
        },
      };
      const unknownNciOut = norm.normalizeSecStatement(unknownNciFacts, null, { fy: 2024, fp: 'FY' });
      const appleReconciled = norm.normalizeSecStatement(g.appleSecFy2024.companyfacts, g.appleSecFy2024.submissions, { fy: 2024, fp: 'FY' });

      // 4) Quarterly/YTD alignment & TTM 1-year alignment rejection
      const mk = (fy, kind, start, end, rcept) => ({
        ok: true,
        period: { fiscalYear: fy, periodKind: kind, fiscalStartDate: start, fiscalEndDate: end },
        filing: { rceptNo: rcept },
        basis: { currency: 'USD', accountingStandard: 'US-GAAP', consolidationBasis: 'CFS' },
        metrics: { rev: 100, op: 20, net: 15, ocf: 25, capexCash: 5 },
      });
      const badQAlign = norm.computeQuarterlyFromYtd(
        mk(2025, 'Q', '2025-01-01', '2025-03-31', 'q1'),
        mk(2025, 'Q', '2024-10-01', '2024-12-31', 'q0')
      );
      const badTtmAlign = norm.computeTtm(
        mk(2024, 'FY', '2024-01-01', '2024-12-31', 'fy24'),
        mk(2025, 'YTD_Q2', '2025-01-01', '2025-06-30', 'ytd25'),
        mk(2024, 'YTD_Q2', '2024-01-01', '2024-03-31', 'ytd24_bad_date')
      );

      // 5) Acceptance-time provenance (submissions_recent vs filed_date_fallback + strictAcceptanceTimestamp)
      const fallbackNorm = norm.normalizeSecStatement(g.appleSecFy2024.companyfacts, null, {
        fy: 2024,
        fp: 'FY',
        asOfTimestamp: '2024-11-02T00:00:00Z',
      });
      const strictRejected = norm.normalizeSecStatement(g.appleSecFy2024.companyfacts, null, {
        fy: 2024,
        fp: 'FY',
        asOfTimestamp: '2024-11-02T00:00:00Z',
        strictAcceptanceTimestamp: true,
      });

      return { mixedOut, mismatchOut, unknownNciOut, appleReconciled, badQAlign, badTtmAlign, fallbackNorm, strictRejected };
    }, v701Golden);

    expect(res.mixedOut.ok).toBe(false);
    expect(res.mixedOut.error).toBe('MIXED_FISCAL_END_DATES');
    expect(res.mixedOut.metrics).toBeNull();

    expect(res.mismatchOut.ok).toBe(false);
    expect(res.mismatchOut.error).toBe('ISSUER_CIK_MISMATCH');

    expect(res.unknownNciOut.ok).toBe(true);
    expect(res.unknownNciOut.metrics.equityTotal).toBeNull();
    expect(res.unknownNciOut.identity.nciStatus).toBe('UNKNOWN_NCI_UNRECONCILED');
    expect(res.unknownNciOut.identity.bsBalanced).toBe(false);
    expect(res.unknownNciOut.identity.impliedNciGap).toBe(50);
    expect(res.unknownNciOut.flags).toContain('UNKNOWN_NCI_UNRECONCILED');

    expect(res.appleReconciled.identity.nciStatus).toBe('IMPLICIT_ZERO_BS_RECONCILED');
    expect(res.appleReconciled.filing.acceptanceDateTimeSource).toBe('submissions_recent');

    expect(res.badQAlign.ok).toBe(false);
    expect(res.badQAlign.reasons.some((r) => r.startsWith('INVALID_Q_YTD_ALIGNMENT'))).toBe(true);
    expect(res.badTtmAlign.ok).toBe(false);
    expect(res.badTtmAlign.reasons).toContain('YTD_ALIGNMENT_MISMATCH');

    expect(res.fallbackNorm.filing.acceptanceDateTimeSource).toBe('filed_date_fallback');
    expect(res.fallbackNorm.flags).toContain('ACCEPTANCE_TIMESTAMP_FALLBACK');
    expect(res.strictRejected.metrics.rev).toBeNull();
  });

  test('Authenticated browser smoke test across real SEC filings (AAPL/MSFT/GOOGL/JPM) via POST fi-api router contract with zero overflow', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi70Sec && window.fi701Norm));

    const results = await page.evaluate(async (fx) => {
      const sec = window.fi70Sec;
      sec.clearProxyCache();

      const byCik = {};
      for (const c of Object.values(fx.companies)) {
        byCik[c.cik] = c;
      }

      // Simulated unified fi-api POST router preserving DART & routing /api/sec/*
      const mockFiApiFetcher = async (_url, init) => {
        const body = JSON.parse(init.body);
        if (body.path === '/api/sec/submissions' && byCik[body.params.cik]) {
          return { ok: true, status: 200, json: async () => byCik[body.params.cik].submissions };
        }
        if (body.path === '/api/sec/companyfacts' && byCik[body.params.cik]) {
          return { ok: true, status: 200, json: async () => byCik[body.params.cik].companyfacts };
        }
        return { ok: false, status: 404 };
      };

      const summary = {};
      for (const [ticker, c] of Object.entries(fx.companies)) {
        const sel = await sec.selectCompany(c.cik, {
          proxyBaseUrl: 'https://dsukldtcibppndhnxfta.supabase.co/functions/v1/fi-api-sec',
          apiKey: 'sb_publishable_smoke_key',
          accessToken: 'smoke-jwt',
          transport: 'post',
          rateLimitMs: 0,
          fy: 2024,
          fp: 'FY',
          fetcher: mockFiApiFetcher,
        });
        summary[ticker] = {
          ok: sel.ok,
          normOk: sel.normalized && sel.normalized.ok,
          rev: sel.normalized && sel.normalized.metrics.rev,
          std: sel.normalized && sel.normalized.basis.accountingStandard,
          end: sel.normalized && sel.normalized.period.fiscalEndDate,
        };
      }
      return summary;
    }, v70Fixture);

    expect(results.AAPL).toEqual({ ok: true, normOk: true, rev: 391035000000, std: 'US-GAAP', end: '2024-09-28' });
    expect(results.MSFT).toEqual({ ok: true, normOk: true, rev: 245122000000, std: 'US-GAAP', end: '2024-06-30' });
    expect(results.GOOGL).toEqual({ ok: true, normOk: true, rev: 350018000000, std: 'US-GAAP', end: '2024-12-31' });
    expect(results.JPM).toEqual({ ok: true, normOk: true, rev: 177556000000, std: 'US-GAAP', end: '2024-12-31' });

    await page.locator('#fi622CmdSearch').click();
    await openCompanyLookup(page);
    await page.getByRole('button', {name:'미국 · SEC',exact:true}).click();
    await expect(page.locator('#fi70SecPanel')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });
});
