import { openCompanyLookup } from './helpers/company-lookup.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const fixture = JSON.parse(
  fs.readFileSync(path.resolve('tests/fixtures/v70-sec-edgar-golden.json'), 'utf8')
);

test.describe('V70.0 Global Financial Data Intelligence (SEC EDGAR) & V69.1 Fixes', () => {
  test('SEC EDGAR ticker/CIK search, Apple/Microsoft/Alphabet/JPMorgan FY2024 10-K, XBRL provenance, and 10-K/A point-in-time', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi70Sec));

    const res = await page.evaluate((fx) => {
      const api = window.fi70Sec;
      const searches = {
        aapl: api.searchTickers('AAPL', fx.tickers),
        msftCik: api.searchTickers('789019', fx.tickers),
        googlName: api.searchTickers('Alphabet', fx.tickers),
        jpm: api.searchTickers('jpm', fx.tickers),
      };

      const companies = {};
      for (const [ticker, c] of Object.entries(fx.companies)) {
        const sub = api.parseSubmissions(c.submissions);
        const parsed = api.parseCompanyFacts(c.companyfacts, { fy: 2024, fp: 'FY' });
        const rows = api.toCanonicalRows(parsed, { ticker });
        companies[ticker] = { sub, parsed, rows };
      }

      const subAmend = api.parseSubmissions(fx.amendmentScenario.submissions);
      const pitBefore = api.parseCompanyFacts(fx.amendmentScenario.companyfacts, {
        fy: 2024,
        fp: 'FY',
        asOfDate: '2025-03-01',
      });
      const pitAfter = api.parseCompanyFacts(fx.amendmentScenario.companyfacts, {
        fy: 2024,
        fp: 'FY',
        asOfDate: '2025-05-01',
      });

      return {
        version: api.version,
        searches,
        companies,
        subAmend,
        pitBefore,
        pitAfter,
      };
    }, fixture);

    expect(res.version).toBe('70.0.0');
    expect(res.searches.aapl[0].cik).toBe('0000320193');
    expect(res.searches.aapl[0].matchType).toBe('exact_ticker');
    expect(res.searches.msftCik[0].ticker).toBe('MSFT');
    expect(res.searches.msftCik[0].matchType).toBe('exact_cik');
    expect(res.searches.googlName[0].cik).toBe('0001652044');
    expect(res.searches.jpm[0].cik).toBe('0000019617');

    // Validate all 4 audited FY2024 SEC EDGAR 10-K filings
    for (const [ticker, c] of Object.entries(fixture.companies)) {
      const exp = c.expected;
      const out = res.companies[ticker];
      expect(out.sub.ok).toBe(true);
      expect(out.parsed.ok).toBe(true);
      expect(out.parsed.cik).toBe(c.cik);
      expect(out.parsed.fiscalYear).toBe(exp.fiscalYear);
      expect(out.parsed.fiscalEndDate).toBe(exp.fiscalEndDate);
      expect(out.parsed.filedDate).toBe(exp.filedDate);
      expect(out.parsed.accessionNumber).toBe(exp.accessionNumber);
      expect(out.parsed.accountingStandard).toBe('US-GAAP');
      expect(out.parsed.provenance.accountingStandardSource).toBe('xbrl_taxonomy');
      expect(out.parsed.currency).toBe('USD');

      expect(out.parsed.metrics.rev).toBe(exp.rev);
      expect(out.parsed.metrics.op).toBe(exp.op);
      expect(out.parsed.metrics.net).toBe(exp.net);
      expect(out.parsed.metrics.assets).toBe(exp.assets);
      expect(out.parsed.metrics.liab).toBe(exp.liab);
      expect(out.parsed.metrics.equity).toBe(exp.equity);
      expect(out.parsed.metrics.ocf).toBe(exp.ocf);
      expect(out.parsed.metrics.capex).toBe(exp.capex);
      expect(out.parsed.metrics.shares).toBe(exp.shares);
      expect(out.rows.length).toBeGreaterThanOrEqual(7);
      expect(out.rows.every((r) => r.xbrlTag && r.unit && r.rcept_no && r.accountingStandard === 'US-GAAP')).toBe(true);
    }

    // Microsoft uses filing agent CIK 0000950170 while issuer CIK is 0000789019
    expect(res.companies.MSFT.sub.filings[0].usesFilingAgent).toBe(true);
    expect(res.companies.MSFT.sub.filings[0].submitterCik).toBe('0000950170');
    expect(res.companies.MSFT.sub.filings[0].issuerCik).toBe('0000789019');

    // JPMorgan bank tag & no zero-imputation on op / capex
    expect(res.companies.JPM.parsed.selectedFacts.rev.tag).toBe('RevenuesNetOfInterestExpense');
    expect(res.companies.JPM.parsed.metrics.op).toBeNull();
    expect(res.companies.JPM.parsed.metrics.capex).toBeNull();

    // 10-K/A amendment linking and point-in-time asOfDate verification
    const amendFiling = res.subAmend.filings.find((f) => f.form === '10-K/A');
    expect(amendFiling.isAmendment).toBe(true);
    expect(amendFiling.amendsAccession).toBe('0009999999-25-000010');

    expect(res.pitBefore.metrics.rev).toBe(1000000000);
    expect(res.pitBefore.form).toBe('10-K');
    expect(res.pitBefore.provenance.amendmentApplied).toBe(false);
    expect(res.pitBefore.provenance.supersededFilings.length).toBe(0);

    expect(res.pitAfter.metrics.rev).toBe(985000000);
    expect(res.pitAfter.form).toBe('10-K/A');
    expect(res.pitAfter.provenance.amendmentApplied).toBe(true);
    expect(res.pitAfter.provenance.supersededFilings.length).toBe(1);
    expect(res.pitAfter.provenance.supersededFilings[0].accn).toBe('0009999999-25-000010');
  });

  test('V69.1 6-point fixes: OCF/FCF separation, no currency accounting inference, comparability/provenance guards, active target sync & HTML export', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi69Industry));

    const checks = await page.evaluate(() => {
      const api = window.fi69Industry;
      const rows = [
        { sj_div: 'IS', account_nm: '매출액', thstrm_amount: '100000000000' },
        { sj_div: 'IS', account_nm: '영업이익', thstrm_amount: '15000000000' },
        { sj_div: 'IS', account_nm: '당기순이익', thstrm_amount: '10000000000' },
        { sj_div: 'BS', account_nm: '자산총계', thstrm_amount: '200000000000' },
        { sj_div: 'BS', account_nm: '부채총계', thstrm_amount: '80000000000' },
        { sj_div: 'BS', account_nm: '자본총계', thstrm_amount: '120000000000' },
        { sj_div: 'CF', account_nm: '영업활동현금흐름', thstrm_amount: '20000000000' },
      ];

      // 1 & 2: OCF vs FCF separation AND no currency-based accountingStandard inference
      const peerNoCapexNoStd = api.importPeerFromFiling(rows, {
        name: 'Peer A',
        code: '11111111',
        fiscalYear: 2024,
        fiscalEndDate: '2024-12-31',
        currency: 'KRW',
        fs: 'CFS',
        source: 'DART 2024',
        rceptNo: '20250315000001',
      });
      const peerWithCapex = api.importPeerFromFiling(rows, {
        name: 'Peer B',
        code: '22222222',
        fiscalYear: 2024,
        fiscalEndDate: '2024-12-31',
        currency: 'USD',
        accountingStandard: 'US-GAAP',
        fs: 'CFS',
        source: 'SEC EDGAR 10-K',
        rceptNo: '0000320193-24-000123',
      }, { capex: 5000000000 });

      // 3 & 4: Comparability metadata & unverified peer guard
      const target = {
        name: 'Target',
        code: 'T001',
        fiscalYear: 2024,
        fiscalEndDate: '2024-12-31',
        currency: 'KRW',
        accountingStandard: 'K-IFRS',
        fs: 'CFS',
      };
      const peerMissingMeta = {
        name: 'Unverified Peer',
        code: 'P001',
        fiscalYear: 2024,
        currency: 'KRW',
        accountingStandard: 'K-IFRS',
        source: 'External Note',
        citation: 'Ref-1',
        verificationStatus: 'UNVERIFIED',
      };
      const cmpStrict = api.filterComparablePeers(target, [peerMissingMeta], {
        requireFiscalEndDate: true,
        requireVerifiedProvenance: true,
      });

      return {
        peerNoCapexNoStd,
        peerWithCapex,
        cmpStrict,
      };
    });

    expect(checks.peerNoCapexNoStd.ok).toBe(true);
    expect(checks.peerNoCapexNoStd.peer.metrics.ocfMarginPct).toBeCloseTo(20, 6);
    expect(checks.peerNoCapexNoStd.peer.metrics.fcfMarginPct).toBeNull();
    expect(checks.peerNoCapexNoStd.peer.accountingStandard).toBeNull();

    expect(checks.peerWithCapex.ok).toBe(true);
    expect(checks.peerWithCapex.peer.metrics.ocfMarginPct).toBeCloseTo(20, 6);
    expect(checks.peerWithCapex.peer.metrics.fcfMarginPct).toBeCloseTo(15, 6);
    expect(checks.peerWithCapex.peer.accountingStandard).toBe('US-GAAP');

    expect(checks.cmpStrict.excluded.length).toBe(1);
    const codes = checks.cmpStrict.excluded[0].reasons;
    expect(codes).toContain('MISSING_CONSOLIDATION_BASIS');
    expect(codes).toContain('MISSING_FISCAL_END_DATE');
    expect(codes.some((c) => c.startsWith('UNVERIFIED_PEER_PROVENANCE'))).toBe(true);

    // 5 & 6: Active company target sync button & HTML report download link in UI
    await page.evaluate(() => {
      document.querySelector('.nav-item[data-target="peers"]')?.click();
      if (window.fi69Industry && window.fi69Industry.onPageFlush) window.fi69Industry.onPageFlush('peers');
      window.fi69Industry.setTerminalState({
        sector: 'semiconductor',
        target: {
          name: 'Target Co',
          code: 'T001',
          fiscalYear: 2024,
          fiscalEndDate: '2024-12-31',
          currency: 'KRW',
          accountingStandard: 'K-IFRS',
          fs: 'CFS',
          metrics: { ebitMarginPct: 15, roePct: 12 },
        },
        peers: [],
      });
    });
    await expect(page.locator('#fi69SyncActiveTargetBtn')).toBeVisible();
    await page.locator('#fi69ExportReportBtn').click();
    const dlHref = await page.locator('#fi69DownloadHtmlLink').getAttribute('href');
    expect(dlHref).toMatch(/^blob:/);
  });

  test('Authenticated SEC proxy fail-closed contract, DART preservation, and lazy #fi70SecPanel zero overflow', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi70Sec));

    const proxyChecks = await page.evaluate(async (fx) => {
      const api = window.fi70Sec;
      const unauth = await api.fetchViaProxy('tickers', {}, {
        proxyBaseUrl: 'https://example.invalid',
        accessToken: null,
      });
      const badCik = await api.fetchViaProxy('submissions', { cik: 'INVALID' }, {
        proxyBaseUrl: 'https://example.invalid',
        accessToken: 'test-jwt',
      });
      let capturedReq = null;
      const okRes = await api.fetchViaProxy('submissions', { cik: '320193' }, {
        proxyBaseUrl: 'https://proxy.example.test',
        accessToken: 'test-jwt-token',
        fetcher: async (url, init) => {
          capturedReq = { url, method: init.method, auth: init.headers.Authorization };
          return {
            ok: true,
            status: 200,
            json: async () => fx.companies.AAPL.submissions,
          };
        },
      });

      api.loadTickerIndex(fx.tickers);
      const parsedAapl = api.parseCompanyFacts(fx.companies.AAPL.companyfacts, { fy: 2024, fp: 'FY' });
      api.previewParsedFacts(parsedAapl);

      return { unauth, badCik, okRes, capturedReq };
    }, fixture);

    expect(proxyChecks.unauth.ok).toBe(false);
    expect(proxyChecks.unauth.status).toBe(401);
    expect(proxyChecks.badCik.ok).toBe(false);
    expect(proxyChecks.badCik.status).toBe(400);
    expect(proxyChecks.okRes.ok).toBe(true);
    expect(proxyChecks.capturedReq.method).toBe('GET');
    expect(proxyChecks.capturedReq.url).toBe('https://proxy.example.test/api/sec/submissions?cik=0000320193');
    expect(proxyChecks.capturedReq.auth).toBe('Bearer test-jwt-token');

    // DART search remains intact alongside #fi70SecPanel
    await page.locator('#fi622CmdSearch').click();
    await openCompanyLookup(page);
    await page.getByRole('button', {name:'미국 · SEC',exact:true}).click();
    await expect(page.locator('#fi70SecPanel')).toBeVisible();
    await expect(page.locator('#fi70SecResults')).toContainText('Apple Inc.');
    await expect(page.locator('#fi70SecResults')).toContainText('US-GAAP');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });
});
