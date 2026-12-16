import { openCompanyLookup } from './helpers/company-lookup.mjs';
import { test, expect } from '@playwright/test';

function samplePrimaryRows() {
  const base = [
    ['BS', 'ifrs-full_Assets', '자산총계', '200000000000', '180000000000'],
    ['BS', 'ifrs-full_Liabilities', '부채총계', '80000000000', '80000000000'],
    ['BS', 'ifrs-full_Equity', '자본총계', '120000000000', '100000000000'],
    ['BS', 'ifrs-full_CurrentAssets', '유동자산', '75000000000', '70000000000'],
    ['BS', 'ifrs-full_CurrentLiabilities', '유동부채', '30000000000', '28000000000'],
    ['IS', 'ifrs-full_Revenue', '매출액', '150000000000', '125000000000'],
    ['IS', 'dart_OperatingIncomeLoss', '영업이익', '22500000000', '18000000000'],
    ['IS', 'ifrs-full_ProfitLoss', '당기순이익', '16500000000', '13000000000'],
    ['CF', 'ifrs-full_CashFlowsFromUsedInOperatingActivities', '영업활동현금흐름', '19800000000', '15000000000'],
  ];
  return base.map(([sj_div, account_id, account_nm, thstrm_amount, frmtrm_amount]) => ({
    sj_div,
    account_id,
    account_nm,
    account_detail: '-',
    thstrm_amount,
    frmtrm_amount,
    currency: 'KRW',
    corp_code: '00126380',
    fs_div: 'CFS',
    bsns_year: '2025',
    reprt_code: '11011',
    rcept_no: '20260320000100',
  }));
}

test.describe('V68.1 Reporting Assurance — Live Context Integration, Consistency Guards, 6-Type UI E2E & SHA-256 Snapshots', () => {
  test('1. Connects gatherLiveContext to actual Valuation, M&A, FDD, Research & Audit outputs and quarantines company/period/currency mismatches', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi68Report?.gatherLiveContext && window.fi67Ma && window.fi66Audit && window.fi65Research && window.fi62Advanced));

    const rows = samplePrimaryRows();
    const res = await page.evaluate((rws) => {
      const rpt = window.fi68Report;
      const r65 = window.fi65Research;
      const a66 = window.fi66Audit;
      const m67 = window.fi67Ma;
      const scope = 'v681_live_ctx';

      localStorage.removeItem(r65.storageKey(scope));
      localStorage.removeItem(a66.storageKey(scope));
      localStorage.removeItem(m67.storageKey(scope));

      const meta = { name: '삼성전자', code: '00126380', year: '2025', fs: 'CFS', currency: 'KRW', source: 'Open DART 실데이터' };
      const ck = r65.makeCompanyKey(meta);

      // Populate live V65 thesis + valuation snapshot
      r65.upsertThesis(ck, {
        stance: 'LONG',
        summary: 'V68.1 실엔진 통합 논지',
        evidence: [{ sourceType: 'PRIMARY_FILING', citation: 'FY2025 사업보고서', filingReceipt: '20260320000100', corpCode: '00126380', fiscalYear: '2025', asOfDate: '2026-03-20' }],
      }, scope, meta, { rows: rws, meta });
      r65.recordValuationSnapshot(ck, {
        scenarioName: 'Base',
        provenanceStatus: 'PRIMARY_FILING',
        rceptNo: '20260320000100',
        wacc: 0.085,
        ev: 4200,
        equity: 4000,
        price: 80000,
      }, scope, meta);

      // Populate live V66 working paper
      const mat = a66.computeMateriality({ benchmarkType: 'REVENUE', benchmarkAmount: '150000000000', ratePct: 1.0 });
      const wp = a66.assembleWorkingPaper({ meta, materiality: mat }).workingPaper;
      a66.saveWorkingPaper(ck, wp, scope);

      // Populate 1 matching KRW M&A deal + 1 mismatched USD deal for another company (must be quarantined!)
      m67.saveDeal('DEAL-MISMATCH', { target: 'Foreign Co', targetCode: '00999999', currency: 'USD', offerPrice: 200 }, scope);
      m67.saveDeal('DEAL-MATCH', { target: '삼성전자', targetCode: '00126380', year: '2025', currency: 'KRW', offerPrice: 85000, maxBidPerShare: 92000 }, scope);

      const liveCtx = rpt.gatherLiveContext({ rows: rws, info: meta, scope });
      const execRpt = rpt.generateReport('EXECUTIVE_SUMMARY', liveCtx).report;

      localStorage.removeItem(r65.storageKey(scope));
      localStorage.removeItem(a66.storageKey(scope));
      localStorage.removeItem(m67.storageKey(scope));

      return {
        hasValuation: Boolean(liveCtx.valuation?.latestSnapshot),
        hasMa: Boolean(liveCtx.ma?.savedDeal),
        maDealKey: liveCtx.ma?.savedDeal?.dealKey || null,
        hasFddPiotroski: Boolean(liveCtx.fdd?.piotroski),
        piotroskiAvailable: liveCtx.fdd?.piotroski?.available ?? 0,
        consistencyOk: liveCtx.consistencyChecks.ok,
        mismatches: liveCtx.consistencyChecks.mismatches,
        quarantined: liveCtx.consistencyChecks.quarantined,
        missingSections: execRpt.missingSections,
        verifiedEvCount: execRpt.evidenceSummary.verified,
      };
    }, rows);

    expect(res.hasValuation).toBe(true);
    expect(res.hasMa).toBe(true);
    expect(res.maDealKey).toBe('DEAL-MATCH');
    expect(res.hasFddPiotroski).toBe(true);
    expect(res.piotroskiAvailable).toBeGreaterThanOrEqual(4);
    expect(res.consistencyOk).toBe(false); // Mismatched USD/other-company deal flagged & quarantined
    expect(res.quarantined).toContain('MA_MISMATCHED_DEAL');
    expect(res.mismatches.some((m) => m.includes('DEAL-MISMATCH'))).toBe(true);
    expect(res.missingSections).toEqual([]);
    expect(res.verifiedEvCount).toBeGreaterThanOrEqual(2);
  });

  test('2. Verifies all 6 report types end-to-end through real #fi68ReportPanel UI workflow with zero JS errors & zero overflow', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi68Report));

    // Load sample data and navigate to report page
    await openCompanyLookup(page);
    await page.click('#demo');
    await page.evaluate(() => document.querySelector('.nav-item[data-target="report"]')?.click());
    await page.waitForSelector('#fi68ReportPanel');

    const reportTypes = ['EQUITY_RESEARCH', 'VALUATION', 'MOCK_AUDIT', 'FINANCIAL_DD', 'MA_MEMORANDUM', 'EXECUTIVE_SUMMARY'];
    for (const t of reportTypes) {
      await page.selectOption('#fi68ReportType', t);
      await page.click('#fi68GenBtn');
      await expect(page.locator('#fi68Status')).toContainText('생성 완료');
      await expect(page.locator('#fi68Preview .fi65-card').first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `Overflow on ${t}`).toBeLessThanOrEqual(1);
    }

    expect(errors).toEqual([]);
  });

  test('3. Report snapshot history, SHA-256 tamper detection, A4 PDF pagination & Korean typography', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi68Report?.saveReportSnapshot));

    const res = await page.evaluate(async () => {
      const rpt = window.fi68Report;
      const scope = 'v681_snap_test';
      localStorage.removeItem(rpt.storageKey(scope));

      const r = rpt.generateReport('MOCK_AUDIT', {
        provenance: {
          name: '한국전자',
          code: '00126380',
          year: '2025',
          fs: 'CFS',
          currency: 'KRW',
          source: 'Open DART 실데이터',
          rceptNo: '20260320000100',
          isPrimaryFiling: true,
          verificationStatus: 'VERIFIED',
        },
      }).report;

      const saved = await rpt.saveReportSnapshot(r, scope);
      const hist = rpt.getReportHistory(scope);
      const validCheck = await rpt.verifyReportSnapshot(hist[0]);

      // Tamper with stored snapshot report title directly in localStorage
      const store = JSON.parse(localStorage.getItem(rpt.storageKey(scope)));
      store.snapshots[0].report.meta.name = '위변조된 기업명';
      localStorage.setItem(rpt.storageKey(scope), JSON.stringify(store));
      const tamperedHist = rpt.getReportHistory(scope);
      const tamperCheck = await rpt.verifyReportSnapshot(tamperedHist[0]);

      const html = rpt.renderReportHtml(r);
      localStorage.removeItem(rpt.storageKey(scope));

      return { saved, histCount: hist.length, validCheck, tamperCheck, html };
    });

    expect(res.saved.ok).toBe(true);
    expect(res.histCount).toBe(1);
    expect(res.validCheck.ok).toBe(true);
    expect(res.validCheck.tampered).toBe(false);
    expect(res.validCheck.expectedSha256).toMatch(/^[a-f0-9]{64}$/);

    expect(res.tamperCheck.ok).toBe(false);
    expect(res.tamperCheck.tampered).toBe(true);

    // A4 PDF pagination & Korean typography checks
    expect(res.html).toContain('size: A4 portrait;');
    expect(res.html).toContain('counter(page)');
    expect(res.html).toContain('table-header-group');
    expect(res.html).toContain('break-after: avoid');
    expect(res.html).toContain('Pretendard');
    expect(res.html).toContain('word-break: keep-all');
    expect(res.html).toContain('DART');
  });
});
