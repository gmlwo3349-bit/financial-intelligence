import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'v69-industry-golden.json'), 'utf-8')
);

function expectClose(actual, expected, tol = 1e-9) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(expected)));
}

test.describe('V69.0 Industry Intelligence & V68.1 Reporting Assurance Fixes', () => {
  test('1. Matches Python 50-digit Decimal golden fixture for peer comparability, R-7 percentiles, valuation distributions, financial EV block, competitive position & cycles/risks', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi69Industry?.generateIndustryReport));

    const res = await page.evaluate((g) => {
      const ind = window.fi69Industry;
      const bench = ind.benchmarkPeers(g.sector, g.target, g.peers);
      const valDistRaw = ind.computeValuationDistributions(g.sector, g.target, g.peers, { applyTukeyOutlierFilter: false });
      const valDist = ind.computeValuationDistributions(g.sector, g.target, g.peers, { applyTukeyOutlierFilter: true });
      const bankVal = ind.computeValuationDistributions('FINANCIAL_BANK', g.target, g.peers);
      const comp = ind.assessCompetitivePosition(bench);
      const cyc = ind.assessIndustryCycleAndRisks(
        bench,
        {},
        [
          { category: 'CYCLICALITY', severity: 'HIGH', title: '메모리 업황 변동성', evidence: 'FY2025 사업보고서 위험요소 주석' },
          { category: 'DISRUPTION', severity: 'HIGH', title: '근거 없는 리스크', evidence: '' }, // Must be rejected
        ]
      );
      const rpt = ind.generateIndustryReport(g.sector, g.target, g.peers, {
        riskItems: [{ category: 'CYCLICALITY', severity: 'HIGH', title: '메모리 업황 변동성', evidence: 'FY2025 사업보고서' }],
      });
      return { version: ind.version, bench, valDistRaw, valDist, bankVal, comp, cyc, rpt };
    }, GOLDEN);

    expect(res.version).toBe('69.1.0');
    expect(res.bench.ok).toBe(true);
    expect(res.bench.comparability.comparableCount).toBe(GOLDEN.expected.comparableCount);
    expect(res.bench.comparability.excludedCount).toBe(GOLDEN.expected.excludedCount);

    expectClose(res.bench.kpiStats.revenueGrowthPct.p25, GOLDEN.expected.revGrowth.p25);
    expectClose(res.bench.kpiStats.revenueGrowthPct.median, GOLDEN.expected.revGrowth.median);
    expectClose(res.bench.kpiStats.revenueGrowthPct.p75, GOLDEN.expected.revGrowth.p75);
    expectClose(res.bench.rankings.revenueGrowthPct.percentile, GOLDEN.expected.revGrowth.targetPercentile);
    expectClose(res.bench.kpiStats.ebitMarginPct.median, GOLDEN.expected.ebitMargin.median);
    expectClose(res.bench.rankings.ebitMarginPct.percentile, GOLDEN.expected.ebitMargin.targetPercentile);
    expectClose(res.bench.rankings.netDebtToEbitda.percentile, GOLDEN.expected.netDebtToEbitda.targetPercentile);
    expect(res.bench.kpiStats.fcfMarginPct.missingCount).toBe(GOLDEN.expected.fcfMissingCount);

    expect(res.valDistRaw.distributions.per.count).toBe(GOLDEN.expected.perValidCount);
    expect(res.valDist.distributions.per.count).toBe(3); // PER=60 also excluded as Tukey outlier (>49.875)
    expect(res.valDist.distributions.evEbitda.count).toBe(GOLDEN.expected.evEbitdaTukey.count);
    expectClose(res.valDist.distributions.evEbitda.median, GOLDEN.expected.evEbitdaTukey.median);
    expect(res.bankVal.distributions.evEbitda.blockedBySector).toBe(true);
    expect(res.bankVal.distributions.evEbit.blockedBySector).toBe(true);

    expect(res.comp.quadrant).toBe(GOLDEN.expected.competitiveQuadrant);
    expect(res.cyc.cyclePhase).toBe(GOLDEN.expected.cyclePhase);
    expect(res.cyc.risks.length).toBe(1);
    expect(res.cyc.rejectedRisks.length).toBe(1);
    expect(res.rpt.ok).toBe(true);
    expect(res.rpt.report.evidenceLinks.length).toBe(5);
  });

  test('2. Verifies V68.1 fixes: stale DOM evidence blocked, missing provenance metadata tracked, non-December fiscal dates preserved & report snapshot cloud sync', async ({ browser, baseURL }) => {
    const remoteDb = new Map();

    async function setupDevice(viewport, userId) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      await page.goto(baseURL || '/', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => Boolean(window.fi68Report?.sync && window.fi65Research?.sync));

      await page.exposeFunction('__mockV69V41', async (op, arg, expectedKey, activeUid) => {
        if (!activeUid) throw new Error('인증 필요');
        if (expectedKey !== `fi.research.v13.https://mock-v69.supabase.co.${activeUid}`) throw new Error('계정 불일치');
        const existing = remoteDb.get(activeUid) || null;
        if (op === 'read') return existing ? { revision: existing.revision, payload: existing.payload, sha256: existing.sha256 } : null;
        if (op === 'write') {
          if (arg.expected === null && existing) return null;
          if (arg.expected !== null && (!existing || existing.revision !== arg.expected)) return null;
          const row = { user_id: activeUid, revision: arg.revision, payload: arg.payload, sha256: arg.sha256 };
          remoteDb.set(activeUid, row);
          return { revision: row.revision, sha256: row.sha256 };
        }
        throw new Error('지원하지 않는 작업');
      });

      await page.evaluate((uid) => {
        window.__v69Uid = uid;
        window.fi13Account = () => (window.__v69Uid ? `https://mock-v69.supabase.co.${window.__v69Uid}` : null);
        window.fi41ResearchRequest = (op, arg, k) => window.__mockV69V41(op, arg, k, window.__v69Uid);
      }, userId);

      return { context, page };
    }

    const desktop = await setupDevice({ width: 1440, height: 900 }, 'uid-a');
    const mobile = await setupDevice({ width: 390, height: 844 }, 'uid-a');

    try {
      const stepA = await desktop.page.evaluate(async () => {
        const rpt = window.fi68Report;

        // 1) Stale DOM guard: pollute #altOut & #msStatus with old company text, then gatherLiveContext for overridden company
        const altEl = document.getElementById('altOut');
        if (altEl) altEl.textContent = 'STALE OLD COMPANY Z=9.99';
        const liveCtx = rpt.gatherLiveContext({
          rows: [],
          info: { name: 'Apple Inc.', code: '0000320193', year: '2024', fs: 'CFS', currency: 'USD', source: 'SEC EDGAR 10-K' },
        });

        // 2) Fiscal date non-fabrication + missing provenance metadata tracking
        const rptNoEndDate = rpt.generateReport('EXECUTIVE_SUMMARY', {
          provenance: { name: 'Apple Inc.', year: '2024', source: 'SEC EDGAR 10-K', rceptNo: null },
        }).report;
        const rptWithEndDate = rpt.generateReport('EXECUTIVE_SUMMARY', {
          provenance: { name: 'Apple Inc.', year: '2024', fiscalEndDate: '2024-09-28', source: 'SEC EDGAR 10-K', rceptNo: '0000320193-24-000123', isPrimaryFiling: true, verificationStatus: 'VERIFIED' },
        }).report;

        // 3) Save report snapshot & push to authenticated Supabase fi_research_workspace_v41
        const saved = await rpt.saveReportSnapshot(rptWithEndDate);
        const pushed = await rpt.sync.pushCloudSync();

        return {
          domBound: liveCtx.fdd?.domSignalsBoundToActiveFiling,
          altmanSummary: liveCtx.fdd?.altmanSummary,
          noEndAsOf: rptNoEndDate.evidenceLinks[0].asOfDate,
          noEndMissing: rptNoEndDate.evidenceLinks[0].missingProvenanceFields,
          withEndAsOf: rptWithEndDate.evidenceLinks[0].asOfDate,
          savedOk: saved.ok,
          snapId: saved.snapshot.id,
          pushed,
        };
      });

      expect(stepA.domBound).toBe(false);
      expect(stepA.altmanSummary).not.toContain('STALE OLD COMPANY');
      expect(stepA.noEndAsOf).toBeNull(); // Never fabricates 2024-12-31
      expect(stepA.noEndMissing).toContain('fiscalEndDate');
      expect(stepA.noEndMissing).toContain('rceptNo');
      expect(stepA.withEndAsOf).toBe('2024-09-28');
      expect(stepA.savedOk).toBe(true);
      expect(stepA.pushed.ok).toBe(true);

      // Mobile pulls report snapshot & verifies SHA-256 integrity
      const stepB = await mobile.page.evaluate(async () => {
        const rpt = window.fi68Report;
        const pulled = await rpt.sync.pullCloudSync();
        const hist = rpt.getReportHistory();
        const verified = hist.length ? await rpt.verifyReportSnapshot(hist[0]) : null;
        return { pulled, histCount: hist.length, snapId: hist[0]?.id, verified };
      });

      expect(stepB.pulled.ok).toBe(true);
      expect(stepB.pulled.reportSnapshotCount).toBe(1);
      expect(stepB.histCount).toBe(1);
      expect(stepB.snapId).toBe(stepA.snapId);
      expect(stepB.verified.ok).toBe(true);
      expect(stepB.verified.tampered).toBe(false);
    } finally {
      await desktop.context.close();
      await mobile.context.close();
    }
  });

  test('3. Lazy UI mounts #fi69IndustryPanel on peers page & maintains zero horizontal overflow', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    // Before deferred scripts run the matching script ID also resolves on window.
    await page.waitForFunction(() => typeof window.fi69Industry?.onPageFlush === 'function');

    expect(await page.locator('#fi69IndustryPanel').count()).toBe(0);
    await page.evaluate(() => document.querySelector('.nav-item[data-target="peers"]')?.click());
    await page.waitForSelector('#fi69IndustryPanel');

    await page.click('#fi69SectorSummaryBtn');
    await expect(page.locator('#fi69Out')).toContainText('반도체');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);

    // Navigate after parsing, before deferred listeners attach. No second click.
    await page.addInitScript(() => {
      document.addEventListener('readystatechange', () => {
        if (document.readyState === 'interactive') {
          document.querySelector('.sidebar .nav-item[data-target="peers"]').click();
        }
      });
    });
    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('.sidebar .nav-item[data-target="peers"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#fi69IndustryPanel')).toBeVisible();
  });
});
