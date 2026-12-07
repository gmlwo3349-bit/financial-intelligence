import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'v661-audit-golden.json'), 'utf-8')
);

test.describe('V66.1 Audit Assurance — Unbiased BigInt MUS, Qualitative Materiality, No-Misleading-Compliance & Cloud Sync', () => {
  test('1. Golden Case GOLD-LARGE-KRW-MUS: unbiased BigInt MUS random start across full [1, interval] & independent cumulative verification', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi66Audit?.uniformBigIntZeroBased));

    const gold = GOLDEN.cases.find((c) => c.id === 'GOLD-LARGE-KRW-MUS');
    const res = await page.evaluate((g) => {
      const a = window.fi66Audit;
      const mat = a.computeMateriality(g.materialityInput);

      // Run 200 distinct seeds to verify unbiased uniform distribution over [1, 2T] (far above old 1e9 clamp)
      const interval = BigInt(g.expectedInterval);
      let above1e9 = 0;
      let aboveHalf = 0;
      let sumRatio = 0;
      let allInRange = true;

      for (let seed = 1; seed <= 200; seed++) {
        const s = a.designSample(g.musPopulation, {
          method: 'MONETARY_UNIT',
          seed,
          performanceMateriality: mat.performanceMateriality,
          sampleSize: g.musSampleSize,
        });
        const rs = BigInt(s.randomStart);
        if (rs < 1n || rs > interval) allInRange = false;
        if (rs > 1000000000n) above1e9++;
        if (rs > interval / 2n) aboveHalf++;
        sumRatio += Number((rs * 10000n) / interval) / 10000;
      }

      // Independent manual cumulative MUS verification on seed=777
      const sample777 = a.designSample(g.musPopulation, {
        method: 'MONETARY_UNIT',
        seed: 777,
        performanceMateriality: mat.performanceMateriality,
        sampleSize: g.musSampleSize,
      });
      const pm = BigInt(mat.performanceMateriality);
      const residual = g.musPopulation.filter((x) => BigInt(x.amount) < pm);
      let cum = 0n;
      let target = BigInt(sample777.randomStart);
      const expectedResidualIds = [];
      for (const item of residual) {
        cum += BigInt(item.amount);
        let hits = 0;
        while (target <= cum) {
          hits++;
          target += BigInt(sample777.samplingInterval);
        }
        if (hits > 0) expectedResidualIds.push({ id: item.id, hits });
      }

      return {
        mat,
        allInRange,
        above1e9,
        aboveHalf,
        meanRatio: sumRatio / 200,
        sample777,
        expectedResidualIds,
      };
    }, gold);

    expect(res.mat.ok).toBe(true);
    expect(res.mat.overallMateriality).toBe(gold.expectedMateriality.overallMateriality);
    expect(res.mat.performanceMateriality).toBe(gold.expectedMateriality.performanceMateriality);
    expect(res.mat.clearlyTrivial).toBe(gold.expectedMateriality.clearlyTrivial);

    expect(res.allInRange).toBe(true);
    expect(res.above1e9).toBeGreaterThan(190); // Virtually 100% of starts in [1, 2e12] exceed 1e9
    expect(res.aboveHalf).toBeGreaterThan(70);
    expect(res.aboveHalf).toBeLessThan(130);
    expect(res.meanRatio).toBeGreaterThan(0.38);
    expect(res.meanRatio).toBeLessThan(0.62);

    expect(res.sample777.samplingInterval).toBe(gold.expectedInterval);
    expect(res.sample777.highValueCount).toBe(1);
    const actualResidual = res.sample777.selected
      .filter((x) => x.stratum === 'MONETARY_UNIT')
      .map((x) => ({ id: x.id, hits: x.selectionHits }));
    expect(actualResidual).toEqual(res.expectedResidualIds);
  });

  test('2. Distinguishes firm-policy materiality from KSA/ISA, supports qualitative misstatements below CTT & removes misleading compliance claims', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi66Audit?.aggregateMisstatements));

    const goldQual = GOLDEN.cases.find((c) => c.id === 'GOLD-QUALITATIVE-BELOW-CTT');
    const goldCustom = GOLDEN.cases.find((c) => c.id === 'GOLD-CUSTOM-JUDGMENT-MATERIALITY');

    const res = await page.evaluate(({ gq, gc }) => {
      const a = window.fi66Audit;

      // Custom PM=40% allowed under KSA/ISA 320 with firmPolicyGuidance note
      const customMat = a.computeMateriality(gc.materialityInput);

      // Qualitative misstatement below CTT (<50M) never dismissed as trivial
      const qualMat = a.computeMateriality(gq.materialityInput);
      const mis = a.aggregateMisstatements(gq.misstatements, qualMat, {
        professionalJudgmentNote: '차입금 약정 위반 가능성으로 질적 중요성 재검토 필요',
      });

      // Procedures expose mockProcedureChecklistPassed + complianceDisclaimer, never isa330Compliant
      const rmm = a.buildRmmAssessment([
        { id: 'RMM-1', account: '매출액', fsArea: 'TRANSACTION', assertions: ['OCCURRENCE'], inherentRisk: 'HIGH', controlRisk: 'MEDIUM' },
      ]);
      const proc = a.planProcedures(rmm);

      return { customMat, mis, proc };
    }, { gq: goldQual, gc: goldCustom });

    expect(res.customMat.ok).toBe(true);
    expect(res.customMat.overallMateriality).toBe(goldCustom.expectedMateriality.overallMateriality);
    expect(res.customMat.performanceMateriality).toBe(goldCustom.expectedMateriality.performanceMateriality);
    expect(res.customMat.standardRequirements.mandatesFixedPercentages).toBe(false);
    expect(res.customMat.firmPolicyGuidance.isStatutoryRule).toBe(false);
    expect(res.customMat.firmPolicyGuidance.notes.length).toBeGreaterThanOrEqual(1);

    expect(res.mis.ok).toBe(true);
    expect(res.mis.quantitativeConclusion).toBe(goldQual.expected.quantitativeConclusion);
    expect(res.mis.hasQualitativeMateriality).toBe(true);
    expect(res.mis.overallEducationalAssessment).toBe(goldQual.expected.overallEducationalAssessment);
    expect(res.mis.excludedClearlyTrivialCount).toBe(0);
    expect(res.mis.confirmedUncorrected.netSum).toBe(goldQual.expected.confirmedUncorrectedNetSum);
    expect(res.mis.candidate.absoluteSum).toBe(goldQual.expected.candidateAbsoluteSum);
    expect(res.mis.combinedCandidateAndConfirmed).toBeUndefined();

    expect(res.proc.mockProcedureChecklistPassed).toBe(true);
    expect(res.proc.isa330Compliant).toBeUndefined();
    expect(res.proc.complianceDisclaimer).toContain('인증');
  });

  test('3. Integrates V66 audit workspace with authenticated cloud sync (fi_research_workspace_v41), recovery, owner isolation & legacy V13/V65 preservation', async ({ browser, baseURL }) => {
    const remoteDb = new Map();

    async function setupDevice(viewport, userId) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      await page.goto(baseURL || '/', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => Boolean(window.fi66Audit?.sync && window.fi65Research?.sync));

      await page.exposeFunction('__mockV661V41', async (op, arg, expectedKey, activeUid) => {
        if (!activeUid) throw new Error('인증 필요');
        if (expectedKey !== `fi.research.v13.https://mock-v661.supabase.co.${activeUid}`) {
          throw new Error('계정 불일치');
        }
        const existing = remoteDb.get(activeUid) || null;
        if (op === 'read') {
          return existing ? { revision: existing.revision, payload: existing.payload, sha256: existing.sha256 } : null;
        }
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
        window.__v661Uid = uid;
        window.fi13Account = () => (window.__v661Uid ? `https://mock-v661.supabase.co.${window.__v661Uid}` : null);
        window.fi41ResearchRequest = (op, arg, k) => window.__mockV661V41(op, arg, k, window.__v661Uid);
      }, userId);

      return { context, page };
    }

    const desktop = await setupDevice({ width: 1440, height: 900 }, 'uid-a');
    const mobile = await setupDevice({ width: 390, height: 844 }, 'uid-a');

    try {
      // Desktop saves legacy V13 + V65 + V66 working paper & pushes Rev 1
      const stepA = await desktop.page.evaluate(async () => {
        const a = window.fi66Audit;
        const r = window.fi65Research;
        const acct = window.fi13Account();
        localStorage.setItem('fi.research.v13.' + acct, JSON.stringify({
          format: 'FI_RESEARCH_V13',
          projects: { 'legacy-1': { id: 'legacy-1', meta: { name: '레거시', year: '2025' } } },
        }));

        const ck = r.makeCompanyKey({ code: '00126380', fs: 'CFS', currency: 'KRW' });
        r.upsertThesis(ck, {
          stance: 'LONG',
          summary: 'V65 리서치 보존 테스트',
          evidence: [{ sourceType: 'EARNINGS_CALL', citation: 'IR 콜', asOfDate: '2026-04-01' }],
        });

        const mat = a.computeMateriality({ benchmarkType: 'REVENUE', benchmarkAmount: '100000000000', ratePct: 1.0 });
        const wpRes = a.assembleWorkingPaper({
          meta: { name: '모의감사 대상', code: '00126380', year: '2025', fs: 'CFS', currency: 'KRW' },
          materiality: mat,
        });
        a.saveWorkingPaper(ck, wpRes.workingPaper);
        const hashDesktop = await a.computeWorkingPaperHash(wpRes.workingPaper);
        const pushed = await a.sync.pushCloudSync();
        return { ck, wpId: wpRes.workingPaper.id, hashDesktop, pushed };
      });

      expect(stepA.pushed.ok).toBe(true);
      expect(stepA.pushed.revision).toBe(1);

      // Mobile pulls Rev 1 -> verifies V66 working paper hash, V65 thesis, legacy V13 & recovery checkpoint
      const stepB = await mobile.page.evaluate(async (ck) => {
        const a = window.fi66Audit;
        const r = window.fi65Research;
        const acct = window.fi13Account();
        const pulled = await a.sync.pullCloudSync();
        const wp = a.getWorkingPaper(ck);
        const hashMobile = await a.computeWorkingPaperHash(wp);
        const thesisSummary = r.getWorkspace(ck)?.thesis?.summary;
        const legacyIds = Object.keys(JSON.parse(localStorage.getItem('fi.research.v13.' + acct) || '{}').projects || {});

        // Save recovery checkpoint, overwrite locally, then restore checkpoint
        const cp = a.sync.saveRecoveryCheckpoint(acct, 'manual-before-edit');
        const modifiedWp = { ...wp, signoff: { ...wp.signoff, status: 'REVIEWED' } };
        a.saveWorkingPaper(ck, modifiedWp);
        const beforeRestoreStatus = a.getWorkingPaper(ck)?.signoff?.status;
        const restored = a.sync.restoreRecoveryCheckpoint(cp.checkpoint.id, acct);
        const afterRestoreStatus = a.getWorkingPaper(ck)?.signoff?.status;

        // Owner isolation: switch to uid-b
        window.__v661Uid = 'uid-b';
        const uidBWp = a.getWorkingPaper(ck);
        const uidBRecs = a.sync.listRecoveryCheckpoints();

        return {
          pulled,
          wpId: wp?.id,
          hashMobile,
          thesisSummary,
          legacyIds,
          beforeRestoreStatus,
          restored,
          afterRestoreStatus,
          uidBWp,
          uidBRecsCount: uidBRecs.length,
        };
      }, stepA.ck);

      expect(stepB.pulled.ok).toBe(true);
      expect(stepB.pulled.auditCount).toBe(1);
      expect(stepB.wpId).toBe(stepA.wpId);
      expect(stepB.hashMobile).toBe(stepA.hashDesktop);
      expect(stepB.thesisSummary).toBe('V65 리서치 보존 테스트');
      expect(stepB.legacyIds).toEqual(['legacy-1']);
      expect(stepB.beforeRestoreStatus).toBe('REVIEWED');
      expect(stepB.restored.ok).toBe(true);
      expect(stepB.afterRestoreStatus).toBe('PREPARED');
      expect(stepB.uidBWp).toBeNull();
      expect(stepB.uidBRecsCount).toBe(0);
    } finally {
      await desktop.context.close();
      await mobile.context.close();
    }
  });
});
