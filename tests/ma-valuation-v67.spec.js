import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'v67-ma-golden.json'), 'utf-8')
);

function expectClose(actual, expected, tol = 1e-9) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(expected)));
}

test.describe('V67.0 Advanced Valuation & M&A — APV, RI, EVA, Synergy, Max Bid, EPS Accretion/Dilution & Cloud Sync', () => {
  test('1. Matches Python 50-digit Decimal golden cases for APV, Residual Income, EVA (and EVA===FCFF) & enforces double-counting guards', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi67Ma?.computeApv));

    const res = await page.evaluate((g) => {
      const m = window.fi67Ma;
      const apv = m.computeApv(g.apv.input);
      const apvDoubleCount = m.computeApv({ ...g.apv.input, useWaccAsUnleveredRate: true });
      const ri = m.computeResidualIncome(g.residualIncome.input);
      const eva = m.computeEva(g.eva.input);
      return { version: m.version, apv, apvDoubleCount, ri, eva };
    }, GOLDEN);

    expect(res.version).toBe('67.0.0');
    expect(res.apv.ok).toBe(true);
    expectClose(res.apv.unleveredValue, GOLDEN.apv.expected.unleveredValue);
    expectClose(res.apv.pvTaxShield, GOLDEN.apv.expected.pvTaxShield);
    expectClose(res.apv.enterpriseValue, GOLDEN.apv.expected.enterpriseValue);
    expectClose(res.apv.equityValue, GOLDEN.apv.expected.equityValue);
    expectClose(res.apv.pricePerShare, GOLDEN.apv.expected.pricePerShare);
    expect(res.apv.doubleCountingGuards.taxShieldNotInDiscountRate).toBe(true);
    expect(res.apvDoubleCount.ok).toBe(false);

    expect(res.ri.ok).toBe(true);
    expectClose(res.ri.pvExplicitRi, GOLDEN.residualIncome.expected.pvExplicitRi);
    expectClose(res.ri.pvTerminalRi, GOLDEN.residualIncome.expected.pvTerminalRi);
    expectClose(res.ri.equityValue, GOLDEN.residualIncome.expected.equityValue);
    expectClose(res.ri.pricePerShare, GOLDEN.residualIncome.expected.pricePerShare);
    expect(res.ri.doubleCountingGuards.directEquityValuationNoDebtDoubleDeduction).toBe(true);

    expect(res.eva.ok).toBe(true);
    expectClose(res.eva.mva, GOLDEN.eva.expected.mva);
    expectClose(res.eva.enterpriseValue, GOLDEN.eva.expected.enterpriseValue);
    expectClose(res.eva.enterpriseValue, GOLDEN.eva.expected.fcffEquivalentEnterpriseValue);
    expectClose(res.eva.equityValue, GOLDEN.eva.expected.equityValue);
    expectClose(res.eva.pricePerShare, GOLDEN.eva.expected.pricePerShare);
  });

  test('2. Matches Python Decimal golden cases for Synergies, Acquisition/Max Bid, EPS Accretion/Dilution, Breakeven Synergy & 2D Deal Sensitivity', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi67Ma?.computeDealSensitivity));

    const res = await page.evaluate((g) => {
      const m = window.fi67Ma;
      const syn = m.computeSynergies(g.synergy.input);
      const synDouble = m.computeSynergies({ ...g.synergy.input, alreadyInStandaloneForecast: true });
      const acq = m.computeAcquisitionValuation(g.acquisition.input);
      const ad = m.computeAccretionDilution(
        g.accretionDilution.acquirerFacts,
        g.accretionDilution.targetFacts,
        g.accretionDilution.dealAssumptions
      );
      const adBadMix = m.computeAccretionDilution(
        g.accretionDilution.acquirerFacts,
        g.accretionDilution.targetFacts,
        { ...g.accretionDilution.dealAssumptions, cashPct: 50, stockPct: 50, debtPct: 10 }
      );
      // Verify closed-form breakeven synergy yields exact 0 EPS accretion/dilution
      const adBreakeven = m.computeAccretionDilution(
        g.accretionDilution.acquirerFacts,
        g.accretionDilution.targetFacts,
        { ...g.accretionDilution.dealAssumptions, preTaxSynergyYear1: ad.breakevenPreTaxSynergy }
      );
      const sens = m.computeDealSensitivity({
        offerPrices: [160, 180, 210],
        stockPcts: [0, 50, 100],
        debtPct: 0,
        standaloneTargetEquity: g.acquisition.input.standaloneTargetEquity,
        targetCurrentPrice: g.acquisition.input.targetCurrentPrice,
        targetNetDebt: g.acquisition.input.targetNetDebt,
        pvNetSynergies: syn.pvNetSynergies,
        transactionFees: g.acquisition.input.transactionFees,
        acquirerFacts: g.accretionDilution.acquirerFacts,
        targetFacts: g.accretionDilution.targetFacts,
        baseDealAssumptions: g.accretionDilution.dealAssumptions,
      });
      return { syn, synDouble, acq, ad, adBadMix, adBreakeven, sens };
    }, GOLDEN);

    expect(res.syn.ok).toBe(true);
    expectClose(res.syn.pvNetSynergies, GOLDEN.synergy.expected.pvNetSynergies);
    expect(res.syn.tier).toBe('DEAL_ASSUMPTION');
    expect(res.synDouble.ok).toBe(false);

    expect(res.acq.ok).toBe(true);
    expectClose(res.acq.maxTotalOfferEquity, GOLDEN.acquisition.expected.maxTotalOfferEquity);
    expectClose(res.acq.maxBidPerShare, GOLDEN.acquisition.expected.maxBidPerShare);
    expectClose(res.acq.impliedOfferEV, GOLDEN.acquisition.expected.impliedOfferEV);
    expectClose(res.acq.acquisitionPremiumPct, GOLDEN.acquisition.expected.acquisitionPremiumPct);
    expectClose(res.acq.acquirerNpv, GOLDEN.acquisition.expected.acquirerNpv);
    expect(res.acq.withinMaxBid).toBe(true);

    expect(res.ad.ok).toBe(true);
    expectClose(res.ad.standaloneEps, GOLDEN.accretionDilution.expected.standaloneEps);
    expectClose(res.ad.proFormaNetIncome, GOLDEN.accretionDilution.expected.proFormaNetIncome);
    expectClose(res.ad.proFormaEps, GOLDEN.accretionDilution.expected.proFormaEps);
    expectClose(res.ad.accretionDilutionPct, GOLDEN.accretionDilution.expected.accretionDilutionPct);
    expect(res.ad.status).toBe(GOLDEN.accretionDilution.expected.status);
    expectClose(res.ad.breakevenPreTaxSynergy, GOLDEN.accretionDilution.expected.breakevenPreTaxSynergy);
    expect(res.adBadMix.ok).toBe(false);

    expect(res.adBreakeven.ok).toBe(true);
    expect(res.adBreakeven.status).toBe('NEUTRAL');
    expect(Math.abs(res.adBreakeven.accretionDilutionPerShare)).toBeLessThan(1e-9);

    expect(res.sens.ok).toBe(true);
    expect(res.sens.grid.length).toBe(3);
    // Higher offer price strictly lowers Acquirer NPV
    expect(res.sens.grid[0][1].acquirerNpv).toBeGreaterThan(res.sens.grid[1][1].acquirerNpv);
    expect(res.sens.grid[1][1].acquirerNpv).toBeGreaterThan(res.sens.grid[2][1].acquirerNpv);
  });

  test('3. Integrates V67 M&A storage with authenticated cloud sync (preserving V13/V65/V66 & owner isolation) and lazy responsive UI', async ({ browser, baseURL }) => {
    const remoteDb = new Map();

    async function setupDevice(viewport, userId) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      await page.goto(baseURL || '/', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => Boolean(window.fi67Ma?.sync && window.fi66Audit && window.fi65Research?.sync));

      await page.exposeFunction('__mockV67V41', async (op, arg, expectedKey, activeUid) => {
        if (!activeUid) throw new Error('인증 필요');
        if (expectedKey !== `fi.research.v13.https://mock-v67.supabase.co.${activeUid}`) throw new Error('계정 불일치');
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
        window.__v67Uid = uid;
        window.fi13Account = () => (window.__v67Uid ? `https://mock-v67.supabase.co.${window.__v67Uid}` : null);
        window.fi41ResearchRequest = (op, arg, k) => window.__mockV67V41(op, arg, k, window.__v67Uid);
      }, userId);

      return { context, page };
    }

    const desktop = await setupDevice({ width: 1440, height: 900 }, 'uid-a');
    const mobile = await setupDevice({ width: 390, height: 844 }, 'uid-a');

    try {
      const stepA = await desktop.page.evaluate(async () => {
        const m = window.fi67Ma;
        const a = window.fi66Audit;
        const r = window.fi65Research;
        const acct = window.fi13Account();

        localStorage.setItem('fi.research.v13.' + acct, JSON.stringify({
          format: 'FI_RESEARCH_V13',
          projects: { 'legacy-v13': { id: 'legacy-v13', meta: { name: '레거시', year: '2025' } } },
        }));
        const ck = r.makeCompanyKey({ code: '00126380', fs: 'CFS', currency: 'KRW' });
        r.upsertThesis(ck, {
          stance: 'LONG',
          summary: 'V65 보존',
          evidence: [{ sourceType: 'EARNINGS_CALL', citation: 'IR', asOfDate: '2026-04-01' }],
        });
        const wp = a.assembleWorkingPaper({ meta: { name: 'V66 보존' } }).workingPaper;
        a.saveWorkingPaper(ck, wp);
        m.saveDeal('DEAL-ALPHA', { target: 'Target Corp', offerPrice: 180, maxBidPerShare: 193.2 });

        const pushed = await m.sync.pushCloudSync();
        return { ck, pushed };
      });

      expect(stepA.pushed.ok).toBe(true);
      expect(stepA.pushed.revision).toBe(1);

      const stepB = await mobile.page.evaluate(async (ck) => {
        const m = window.fi67Ma;
        const a = window.fi66Audit;
        const r = window.fi65Research;
        const acct = window.fi13Account();

        const pulled = await m.sync.pullCloudSync();
        const deal = m.getDeal('DEAL-ALPHA');
        const v66Wp = a.getWorkingPaper(ck);
        const v65Thesis = r.getWorkspace(ck)?.thesis?.summary;
        const v13Keys = Object.keys(JSON.parse(localStorage.getItem('fi.research.v13.' + acct) || '{}').projects || {});

        // Owner isolation check
        window.__v67Uid = 'uid-b';
        const uidBDeal = m.getDeal('DEAL-ALPHA');

        return { pulled, deal, v66Name: v66Wp?.meta?.name, v65Thesis, v13Keys, uidBDeal };
      }, stepA.ck);

      expect(stepB.pulled.ok).toBe(true);
      expect(stepB.pulled.maCount).toBe(1);
      expect(stepB.deal.offerPrice).toBe(180);
      expect(stepB.v66Name).toBe('V66 보존');
      expect(stepB.v65Thesis).toBe('V65 보존');
      expect(stepB.v13Keys).toEqual(['legacy-v13']);
      expect(stepB.uidBDeal).toBeNull();

      // Lazy UI on valuation page (mobile 390x844)
      expect(await mobile.page.locator('#fi67MaPanel').count()).toBe(0);
      await mobile.page.evaluate(() => document.querySelector('.nav-item[data-target="valuation"]')?.click());
      await mobile.page.waitForSelector('#fi67MaPanel');
      await mobile.page.locator('#fi67RunDemoBtn').click();
      await expect(mobile.page.locator('#fi67DemoOut')).toContainText('최대입찰가');
      const overflow = await mobile.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    } finally {
      await desktop.context.close();
      await mobile.context.close();
    }
  });
});
