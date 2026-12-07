import { test, expect } from '@playwright/test';

test.describe('V66.0 Audit Intelligence — Unified KSA/ISA Educational Mock Audit Workflow', () => {
  test('1. Materiality (KSA/ISA 320), Assertions & RMM (KSA/ISA 315/240), and Responsive Procedures (KSA/ISA 330)', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi66Audit?.computeMateriality));

    const res = await page.evaluate(() => {
      const a = window.fi66Audit;

      // 1) Materiality (exact BigInt integer arithmetic: 100B KRW pretax * 5% = 5B OM, 75% PM = 3.75B, 5% CTT = 250M)
      const mat = a.computeMateriality({
        benchmarkType: 'PRETAX_INCOME',
        benchmarkAmount: '100000000000',
        ratePct: 5.0,
        pmRatioPct: 75,
        cttRatioPct: 5,
      });

      // Loss-making pretax income rejected with recommended alternatives
      const lossMat = a.computeMateriality({
        benchmarkType: 'PRETAX_INCOME',
        benchmarkAmount: -5000000000,
      });

      // 2) RMM Matrix with revenue presumed fraud risk (ISA 240) + analytical signals
      const rmm = a.buildRmmAssessment(
        [
          {
            id: 'RMM-1',
            account: '매출액',
            fsArea: 'TRANSACTION',
            assertions: ['OCCURRENCE', 'CUTOFF', 'ACCURACY'],
            inherentRisk: 'HIGH',
            controlRisk: 'MEDIUM',
            isRevenue: true,
          },
          {
            id: 'RMM-2',
            account: '매출채권',
            fsArea: 'BALANCE',
            assertions: ['EXISTENCE', 'ACCURACY_VALUATION_ALLOCATION'],
            inherentRisk: 'LOW',
            controlRisk: 'LOW',
          },
        ],
        { beneishMScore: -1.2, altmanZScore: 1.5, bsBalanced: true }
      );

      // Invalid assertions rejected
      const badRmm = a.buildRmmAssessment([{ account: '현금', assertions: ['NON_EXISTENT_ASSERTION'] }]);

      // 3) Responsive Procedures (ISA 330.18 substantive for all + ISA 330.21 test of details for significant risk)
      const proc = a.planProcedures(rmm);

      return { version: a.version, mat, lossMat, rmm, badRmm, proc };
    });

    expect(res.version).toBe('66.1.0');
    expect(res.mat.ok).toBe(true);
    expect(res.mat.overallMateriality).toBe('5000000000');
    expect(res.mat.performanceMateriality).toBe('3750000000');
    expect(res.mat.clearlyTrivial).toBe('250000000');

    expect(res.lossMat.ok).toBe(false);
    expect(res.lossMat.recommendedAlternatives).toContain('REVENUE');

    expect(res.rmm.ok).toBe(true);
    expect(res.rmm.significantRiskCount).toBe(1);
    expect(res.rmm.matrix[0].fraudRiskFactor).toContain('KSA/ISA 240');
    expect(res.rmm.analyticalSignals.length).toBe(2);
    expect(res.badRmm.ok).toBe(false);

    expect(res.proc.ok).toBe(true);
    expect(res.proc.mockProcedureChecklistPassed).toBe(true);
    expect(res.proc.isa330Compliant).toBeUndefined();
    expect(res.proc.procedures[0].hasTestOfDetails).toBe(true);
    expect(res.proc.procedures[1].hasSubstantive).toBe(true);
  });

  test('2. Deterministic Seeded Sampling (KSA/ISA 530), Evidence (KSA/ISA 500), BigInt Misstatements (KSA/ISA 450 + V54 separation) & Working Paper SHA-256 (KSA/ISA 230)', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi66Audit?.designSample && window.fi65Research?.verifyFilingIdentity));

    const res = await page.evaluate(async () => {
      const a = window.fi66Audit;
      const scope = 'v66_audit_test';
      localStorage.removeItem(a.storageKey(scope));

      const mat = a.computeMateriality({
        benchmarkType: 'REVENUE',
        benchmarkAmount: '100000000000',
        ratePct: 1.0,
        pmRatioPct: 75,
        cttRatioPct: 5,
      }); // OM=1B, PM=750M, CTT=50M

      // Seeded MUS sampling reproducibility
      const pop = Array.from({ length: 20 }, (_, i) => ({
        id: `TX-${i + 1}`,
        amount: i === 0 ? '900000000' : String((i + 1) * 25000000),
      }));
      const s1 = a.designSample(pop, { method: 'MONETARY_UNIT', seed: 424242, performanceMateriality: mat.performanceMateriality, sampleSize: 5 });
      const s2 = a.designSample(pop, { method: 'MONETARY_UNIT', seed: 424242, performanceMateriality: mat.performanceMateriality, sampleSize: 5 });

      // Evidence evaluation reusing V65.1 SEC filing identity (including third-party filing agent submitter CIK)
      const ev = a.evaluateEvidence(
        [
          {
            id: 'EV-1',
            rmmId: 'RMM-1',
            sourceKind: 'PRIMARY_FILING',
            description: 'SEC 10-K Revenue Footnote',
            filingReceipt: '0001193125-24-012345',
            cik: '0000320193',
            fiscalYear: '2024',
          },
          {
            id: 'EV-2',
            rmmId: 'RMM-1',
            sourceKind: 'CLIENT_INQUIRY',
            description: 'Management inquiry',
          },
        ],
        {
          meta: { source: 'SEC EDGAR 10-K', cik: '0000320193', year: '2024' },
          registry: [{ accessionNumber: '0001193125-24-012345', cik: '0000320193', fiscalYear: '2024', form: '10-K' }],
        }
      );

      // Inquiry-only warning check
      const evInquiryOnly = a.evaluateEvidence([{ sourceKind: 'CLIENT_INQUIRY', description: '질의 단독' }]);

      // Misstatements: BigInt exact math, Candidate vs Confirmed NEVER combined, CTT exclusion
      const mis = a.aggregateMisstatements(
        [
          { id: 'M1', account: '매출액', status: 'CANDIDATE', category: 'FACTUAL', amount: '600000000' },
          { id: 'M2', account: '매출채권', status: 'CONFIRMED_UNCORRECTED', category: 'FACTUAL', amount: '500000000' },
          { id: 'M3', account: '재고자산', status: 'CONFIRMED_UNCORRECTED', category: 'JUDGMENTAL', amount: '300000000' },
          { id: 'M4', account: '소액비용', status: 'CONFIRMED_UNCORRECTED', category: 'FACTUAL', amount: '10000000' }, // < CTT (50M)
          { id: 'M5', account: '수정완료', status: 'CORRECTED', category: 'FACTUAL', amount: '400000000' },
        ],
        mat
      );

      // Assemble working paper + SHA-256 hash + save/reload
      const wpRes = a.assembleWorkingPaper({
        meta: { name: '테스트 기업', code: '00126380', year: '2025', fs: 'CFS', currency: 'KRW', source: 'Open DART 실데이터', rceptNo: '20260320000100' },
        materiality: mat,
        sampling: s1,
        evidence: ev,
        misstatements: mis,
      });
      const hash1 = await a.computeWorkingPaperHash(wpRes.workingPaper);
      const hash2 = await a.computeWorkingPaperHash(wpRes.workingPaper);
      const saved = a.saveWorkingPaper('00126380::CFS::KRW', wpRes.workingPaper, scope);
      const loaded = a.getWorkingPaper('00126380::CFS::KRW', scope);

      localStorage.removeItem(a.storageKey(scope));
      return { s1, s2, ev, evInquiryOnly, mis, wpRes, hash1, hash2, saved, loaded };
    });

    expect(res.s1.ok).toBe(true);
    expect(res.s1.highValueCount).toBe(1);
    expect(res.s1.selected[0].id).toBe('TX-1');
    expect(res.s1.selected).toEqual(res.s2.selected);

    expect(res.ev.ok).toBe(true);
    expect(res.ev.verifiedCount).toBe(1);
    expect(res.ev.inquiryOnlyWarning).toBeNull();
    expect(res.evInquiryOnly.inquiryOnlyWarning).toContain('KSA/ISA 500');

    expect(res.mis.ok).toBe(true);
    expect(res.mis.candidate.absoluteSum).toBe('600000000');
    expect(res.mis.confirmedUncorrected.netSum).toBe('800000000'); // 500M + 300M; 10M < CTT excluded; 600M candidate NOT added
    expect(res.mis.excludedClearlyTrivialCount).toBe(1);
    expect(res.mis.correctedCount).toBe(1);
    expect(res.mis.combinedCandidateAndConfirmed).toBeUndefined();
    expect(res.mis.conclusion).toBe('EXCEEDS_PM_BELOW_OM'); // 800M >= 750M PM and < 1B OM

    expect(res.wpRes.ok).toBe(true);
    expect(res.wpRes.workingPaper.educationalMockAuditOnly).toBe(true);
    expect(res.wpRes.workingPaper.disclaimer).toContain('법정 외부감사');
    expect(res.hash1).toMatch(/^[a-f0-9]{64}$/);
    expect(res.hash1).toBe(res.hash2);
    expect(res.saved.ok).toBe(true);
    expect(res.loaded.id).toBe(res.wpRes.workingPaper.id);
  });

  test('3. Lazy UI mounts #fi66AuditPanel with mandatory educational disclaimer & zero overflow (320-1440px)', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi66Audit));

    // Not mounted before visiting research page
    expect(await page.locator('#fi66AuditPanel').count()).toBe(0);

    await page.evaluate(() => {
      document.querySelector('.nav-item[data-target="research"]')?.click();
    });
    await page.waitForSelector('#fi66AuditPanel');

    const panelText = await page.locator('#fi66AuditPanel').textContent();
    expect(panelText).toContain('학습·연구용 모의감사');
    expect(panelText).toContain('법정 외부감사');

    await page.locator('#fi66RunQuickMock').click();
    await expect(page.locator('#fi66QuickOut')).toContainText('모의감사 조서');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
