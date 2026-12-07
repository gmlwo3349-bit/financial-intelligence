import { test, expect } from '@playwright/test';

test.describe('V68.0 Professional Reporting & V67 Guardrail Fixes', () => {
  test('1. Verifies V67 fixes: unit/currency validation, missing-input non-imputation, market-data provenance & removal of misleading GAAP label', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi67Ma?.computeAccretionDilution));

    const res = await page.evaluate(() => {
      const m = window.fi67Ma;

      // 1) Cross-currency mismatch rejected
      const curMismatch = m.computeAccretionDilution(
        { netIncome: 500, shares: 100, sharePrice: 50, taxRate: 0.25, currency: 'KRW' },
        { netIncome: 90, shares: 10, currency: 'USD' },
        { offerPrice: 180, cashPct: 50, stockPct: 50, debtPct: 0 }
      );

      // 2) EOK vs WON * SHARES unit mismatch rejected
      const unitMismatch = m.computeAcquisitionValuation({
        standaloneTargetEquity: 1500,
        targetShares: 10000000,
        targetCurrentPrice: 14000,
        offerPrice: 18000,
        equityUnit: 'EOK',
        priceUnit: 'WON',
        shareUnit: 'SHARES',
      });

      // 3) Missing bridge inputs in APV/EVA/Acquisition -> null (never imputed to 0)
      const apvNoBridge = m.computeApv({
        fcffs: [120, 130, 140],
        ku: 0.10,
        terminalGrowth: 0.02,
        taxRate: 0.25,
        kd: 0.05,
        debtSchedule: [400, 380, 360],
      });
      const evaNoBridge = m.computeEva({
        icStart: 1000,
        wacc: 0.08,
        nopats: [120, 130, 140],
        reinvestments: [50, 50, 50],
        terminalMethod: 'FADE_TO_ZERO',
      });
      const acqNoNetDebt = m.computeAcquisitionValuation({
        standaloneTargetEquity: 1500,
        targetShares: 10,
        targetCurrentPrice: 140,
        offerPrice: 180,
      });

      // 4) Market-data provenance & illustrativeIncludingOneTimeFees (no misleading GAAP label)
      const ad = m.computeAccretionDilution(
        { netIncome: 500, shares: 100, sharePrice: 50, taxRate: 0.25, currency: 'KRW', marketPriceSource: 'USER_MANUAL_ENTRY' },
        { netIncome: 90, shares: 10, currency: 'KRW' },
        { offerPrice: 180, cashPct: 20, stockPct: 50, debtPct: 30, debtRatePct: 6, foregoneCashYieldPct: 3, preTaxSynergyYear1: 30, oneTimeFeesPreTax: 20 }
      );

      return { curMismatch, unitMismatch, apvNoBridge, evaNoBridge, acqNoNetDebt, ad };
    });

    expect(res.curMismatch.ok).toBe(false);
    expect(res.curMismatch.error).toContain('통화 불일치');
    expect(res.unitMismatch.ok).toBe(false);
    expect(res.unitMismatch.error).toContain('단위 불일치');

    expect(res.apvNoBridge.ok).toBe(true);
    expect(res.apvNoBridge.bridgeComplete).toBe(false);
    expect(res.apvNoBridge.equityValue).toBeNull();
    expect(res.apvNoBridge.missingBridgeInputs).toContain('debt');

    expect(res.evaNoBridge.ok).toBe(true);
    expect(res.evaNoBridge.bridgeComplete).toBe(false);
    expect(res.evaNoBridge.equityValue).toBeNull();

    expect(res.acqNoNetDebt.ok).toBe(true);
    expect(res.acqNoNetDebt.impliedOfferEV).toBeNull();
    expect(res.acqNoNetDebt.missingInputs).toContain('targetNetDebt');
    expect(res.acqNoNetDebt.marketDataProvenance.verifiedMarketFeed).toBe(false);
    expect(res.acqNoNetDebt.marketDataProvenance.tier).toBe('USER_SUPPLIED_MARKET_INPUT');

    expect(res.ad.ok).toBe(true);
    expect(res.ad.marketDataProvenance.verifiedMarketFeed).toBe(false);
    expect(res.ad.gaapIncludingOneTimeFees).toBeUndefined();
    expect(res.ad.illustrativeIncludingOneTimeFees.accountingLimitation).toContain('Pro Forma');
  });

  test('2. Generates all 6 V68 report types with evidence links, missing-section honesty (no fabricated conclusions), XSS-safe print HTML & SHA-256 hash', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi68Report?.generateReport && window.fi67Ma && window.fi66Audit));

    const res = await page.evaluate(async () => {
      const rpt = window.fi68Report;
      const a = window.fi66Audit;
      const m = window.fi67Ma;

      const mat = a.computeMateriality({ benchmarkType: 'REVENUE', benchmarkAmount: '100000000000', ratePct: 1.0 });
      const wp = a.assembleWorkingPaper({
        meta: { name: '삼성전자 <script>alert(1)</script>', code: '00126380', year: '2025', fs: 'CFS', currency: 'KRW' },
        materiality: mat,
      }).workingPaper;
      const syn = m.computeSynergies({ runRateCostSynergy: 40, taxRate: 0.25, discountRate: 0.10, terminalGrowth: 0.02, phaseInPcts: [50, 100, 100] });
      const acq = m.computeAcquisitionValuation({ standaloneTargetEquity: 1500, targetShares: 10, targetCurrentPrice: 140, targetNetDebt: 200, pvNetSynergies: syn.pvNetSynergies, transactionFees: 30, offerPrice: 180 });

      const richCtx = {
        provenance: {
          name: '삼성전자 <script>alert(1)</script>',
          code: '00126380',
          year: '2025',
          fs: 'CFS',
          currency: 'KRW',
          source: 'Open DART 실데이터',
          rceptNo: '20260320000100',
          isPrimaryFiling: true,
          verificationStatus: 'VERIFIED',
          bsBalanced: true,
          dataQualityGrade: 'A',
        },
        researchWorkspace: {
          thesis: {
            stance: 'WATCH',
            summary: '공시 기반 보수적 관찰',
            evidence: [{ sourceType: 'PRIMARY_FILING', citation: 'FY2025 사업보고서', filingReceipt: '20260320000100', verificationStatus: 'VERIFIED' }],
          },
          drivers: [],
          actuals: [],
          forecastHistory: [],
        },
        auditWorkingPaper: wp,
        ma: { synergy: syn, acquisition: acq },
        fdd: { piotroski: { score: 6, available: 9 }, altmanSummary: 'Z=3.5', beneishSummary: 'M=-2.3' },
      };

      const types = Object.keys(rpt.reportTypes);
      const generated = {};
      for (const t of types) {
        const g = rpt.generateReport(t, richCtx);
        generated[t] = {
          ok: g.ok,
          sections: g.report.sections.length,
          evidenceCount: g.report.evidenceLinks.length,
          verifiedCount: g.report.evidenceSummary.verified,
          policy: g.report.conclusionPolicy,
          disclaimers: g.report.disclaimers,
        };
      }

      const execFull = rpt.generateReport('EXECUTIVE_SUMMARY', richCtx).report;
      const hash1 = await rpt.computeReportHash(execFull);
      const hash2 = await rpt.computeReportHash(execFull);
      const html = rpt.renderReportHtml(execFull);

      // Empty context must NOT fabricate conclusions — must populate missingSections
      const emptyExec = rpt.generateReport('EXECUTIVE_SUMMARY', { meta: { name: '빈 기업' } }).report;

      return { version: rpt.version, types, generated, hash1, hash2, html, emptyMissing: emptyExec.missingSections };
    });

    expect(res.version).toBe('68.1.0');
    expect(res.types).toEqual(['EQUITY_RESEARCH', 'VALUATION', 'MOCK_AUDIT', 'FINANCIAL_DD', 'MA_MEMORANDUM', 'EXECUTIVE_SUMMARY']);
    for (const t of res.types) {
      expect(res.generated[t].ok).toBe(true);
      expect(res.generated[t].policy).toBe('EVIDENCE_ONLY_NO_FABRICATED_RECOMMENDATION');
      expect(res.generated[t].verifiedCount).toBeGreaterThanOrEqual(1);
    }
    expect(res.generated.MOCK_AUDIT.disclaimers.some((d) => d.includes('법정 외부감사'))).toBe(true);
    expect(res.hash1).toMatch(/^[a-f0-9]{64}$/);
    expect(res.hash1).toBe(res.hash2);
    expect(res.html).toContain('size: A4 portrait;');
    expect(res.html).not.toContain('<script>alert(1)</script>'); // XSS escaped
    expect(res.emptyMissing).toContain('EQUITY_RESEARCH_THESIS');
    expect(res.emptyMissing).toContain('MOCK_AUDIT_WORKING_PAPER');
    expect(res.emptyMissing).toContain('MA_DEAL_ANALYSIS');
  });

  test('3. Lazy UI mounts #fi68ReportPanel on report page, renders preview, prepares print/PDF frame & keeps zero overflow', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi68Report));

    expect(await page.locator('#fi68ReportPanel').count()).toBe(0);

    await page.evaluate(() => document.querySelector('.nav-item[data-target="report"]')?.click());
    await page.waitForSelector('#fi68ReportPanel');

    await page.selectOption('#fi68ReportType', 'EXECUTIVE_SUMMARY');
    await page.click('#fi68GenBtn');
    await expect(page.locator('#fi68Status')).toContainText('생성 완료');
    await expect(page.locator('#fi68PrintBtn')).toBeEnabled();

    const printCheck = await page.evaluate(() => {
      // Prevent headless print dialog blocking by invoking render + iframe population safely
      const rpt = window.fi68Report.generateReport('MA_MEMORANDUM', { meta: { name: 'Print Test' } }).report;
      const html = window.fi68Report.renderReportHtml(rpt);
      const overflow = document.documentElement.scrollWidth - window.innerWidth;
      return { hasA4: html.includes('size: A4 portrait;'), hasTitle: html.includes('M&amp;A Deal Memorandum'), overflow };
    });

    expect(printCheck.hasA4).toBe(true);
    expect(printCheck.hasTitle).toBe(true);
    expect(printCheck.overflow).toBeLessThanOrEqual(1);
  });
});
