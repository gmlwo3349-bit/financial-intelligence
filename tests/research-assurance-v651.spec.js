import { test, expect } from '@playwright/test';

function samplePrimaryDartRows(overrides = {}) {
  const base = [
    ['BS', 'ifrs-full_Assets', '자산총계', '200000000000', '180000000000'],
    ['BS', 'ifrs-full_Liabilities', '부채총계', '80000000000', '80000000000'],
    ['BS', 'ifrs-full_Equity', '자본총계', '120000000000', '100000000000'],
    ['BS', 'ifrs-full_CurrentAssets', '유동자산', '75000000000', '70000000000'],
    ['BS', 'ifrs-full_CurrentLiabilities', '유동부채', '30000000000', '28000000000'],
    ['BS', 'ifrs-full_CashAndCashEquivalents', '현금및현금성자산', '25000000000', '20000000000'],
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
    currency: overrides.currency ?? 'KRW',
    corp_code: overrides.corp_code ?? '00126380',
    fs_div: overrides.fs_div ?? 'CFS',
    bsns_year: overrides.bsns_year ?? '2025',
    reprt_code: '11011',
    rcept_no: overrides.rcept_no ?? '20260320000100',
  }));
}

test.describe('V65.1 Research Assurance — Filing Identity, Evidence Tiers, Forecast Integrity & Cloud Sync', () => {
  test('1. Verifies actual DART/SEC filing identity (not format alone) & separates VERIFIED/DECLARED/UNVERIFIED evidence', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi65Research?.verifyFilingIdentity && window.fi65Research?.sync));

    const dartRows = samplePrimaryDartRows({ corp_code: '00126380', bsns_year: '2025', fs_div: 'CFS', rcept_no: '20260320000100' });

    const res = await page.evaluate(async (rows) => {
      const r = window.fi65Research;
      const scope = 'v651_identity_test';
      localStorage.removeItem(r.storageKey(scope));

      // 1) Invalid calendar date in 14-digit receipt must be rejected
      const badDate = r.verifyFilingIdentity({ filingReceipt: '20261345000123' }, null);
      const fakeDigits = r.verifyFilingIdentity({ filingReceipt: '99999999999999' }, null);

      // 2) Format-valid DART receipt WITHOUT filing context -> DECLARED (never VERIFIED)
      const formatOnly = r.verifyFilingIdentity({ filingReceipt: '20260320000100', corpCode: '00126380' }, null);
      const evFormatOnly = r.validateEvidence({
        sourceType: 'PRIMARY_FILING',
        citation: 'FY2025 사업보고서 매출 주석',
        filingReceipt: '20260320000100',
        asOfDate: '2026-03-20',
      });

      // 3) Actual loaded Open DART primary filing match -> VERIFIED
      const filingCtx = {
        rows,
        meta: { source: 'Open DART 실데이터', code: '00126380', year: '2025', fs: 'CFS', rceptNo: '20260320000100' },
      };
      const dartVerified = r.verifyFilingIdentity(
        { filingReceipt: '20260320000100', corpCode: '00126380', fiscalYear: '2025', fs: 'CFS' },
        filingCtx
      );
      const evVerified = r.validateEvidence({
        sourceType: 'PRIMARY_FILING',
        citation: 'FY2025 사업보고서 연결재무제표',
        filingReceipt: '20260320000100',
        corpCode: '00126380',
        fiscalYear: '2025',
        fs: 'CFS',
        asOfDate: '2026-03-20',
      }, filingCtx);

      // 4) Mismatched entity / receipt / demo source -> UNVERIFIED
      const wrongCorp = r.verifyFilingIdentity(
        { filingReceipt: '20260320000100', corpCode: '00999999', fiscalYear: '2025', fs: 'CFS' },
        filingCtx
      );
      const wrongReceipt = r.verifyFilingIdentity(
        { filingReceipt: '20260321000999', corpCode: '00126380', fiscalYear: '2025', fs: 'CFS' },
        filingCtx
      );
      const demoSource = r.verifyFilingIdentity(
        { filingReceipt: '20260320000100', corpCode: '00126380', fiscalYear: '2025', fs: 'CFS' },
        { rows, meta: { source: '가상 데이터', code: '00126380', year: '2025', fs: 'CFS' } }
      );

      // 5) SEC Accession: third-party filing agent submitter CIK differs from issuer CIK (valid!)
      //    vs actual issuer CIK mismatch against SEC registry (rejected!)
      const secFilingAgentVerified = r.verifyFilingIdentity(
        { filingReceipt: '0001193125-24-012345', cik: '320193', fiscalYear: '2024' },
        {
          meta: { source: 'SEC EDGAR 10-K', cik: '0000320193', year: '2024' },
          registry: [{ accessionNumber: '0001193125-24-012345', cik: '0000320193', fiscalYear: '2024', form: '10-K' }],
        }
      );
      const secWrongIssuerCik = r.verifyFilingIdentity(
        { filingReceipt: '0000320193-24-000123', cik: '0000789019', fiscalYear: '2024' },
        {
          meta: { source: 'SEC EDGAR 10-K', cik: '0000320193', year: '2024' },
          registry: [{ accessionNumber: '0000320193-24-000123', cik: '0000320193', fiscalYear: '2024', form: '10-K' }],
        }
      );

      // 6) Remote DART registry verification (read-only fetcher mock)
      const remoteOk = await r.verifyFilingIdentityRemote(
        { filingReceipt: '20260320000100', corpCode: '00126380', fiscalYear: '2025' },
        {
          fetcher: async () => ({
            list: [{ rcept_no: '20260320000100', corp_code: '00126380', bsns_year: '2025', report_nm: '사업보고서 (2025.12)' }],
          }),
        }
      );
      const remoteMissing = await r.verifyFilingIdentityRemote(
        { filingReceipt: '20260320000999', corpCode: '00126380', fiscalYear: '2025' },
        { fetcher: async () => ({ list: [{ rcept_no: '20260320000100', corp_code: '00126380', bsns_year: '2025' }] }) }
      );

      // 7) Evidence tier summary across thesis (1 VERIFIED, 1 DECLARED, 1 UNVERIFIED)
      const ck = r.makeCompanyKey({ code: '00126380', fs: 'CFS', currency: 'KRW' });
      r.upsertThesis(ck, {
        stance: 'LONG',
        summary: 'V65.1 근거 등급 분리 검증',
        evidence: [
          { sourceType: 'PRIMARY_FILING', citation: '검증 공시', filingReceipt: '20260320000100', corpCode: '00126380', fiscalYear: '2025', asOfDate: '2026-03-20' },
          { sourceType: 'EARNINGS_CALL', citation: 'IR 컨퍼런스콜 가이던스', asOfDate: '2026-04-01' },
          { sourceType: 'PRIMARY_FILING', citation: '불일치 접수번호', filingReceipt: '20260321000888', corpCode: '00126380', fiscalYear: '2025', asOfDate: '2026-03-21' },
        ],
      }, scope, { name: '삼성전자', code: '00126380', year: '2025', fs: 'CFS', currency: 'KRW' }, filingCtx);

      const summary = r.summarizeEvidenceTiers(r.getWorkspace(ck, scope));
      localStorage.removeItem(r.storageKey(scope));

      return {
        version: r.version,
        badDate,
        fakeDigits,
        formatOnly,
        evFormatOnly,
        dartVerified,
        evVerified,
        wrongCorp,
        wrongReceipt,
        demoSource,
        secFilingAgentVerified,
        secWrongIssuerCik,
        remoteOk,
        remoteMissing,
        summary,
      };
    }, dartRows);

    expect(res.version).toBe('65.1.0');
    expect(res.badDate.formatValid).toBe(false);
    expect(res.badDate.verificationStatus).toBe('UNVERIFIED');
    expect(res.fakeDigits.formatValid).toBe(false);

    expect(res.formatOnly.formatValid).toBe(true);
    expect(res.formatOnly.verified).toBe(false);
    expect(res.formatOnly.verificationStatus).toBe('DECLARED');
    expect(res.evFormatOnly.ok).toBe(true);
    expect(res.evFormatOnly.evidence.verificationStatus).toBe('DECLARED');
    expect(res.evFormatOnly.evidence.verifiedIdentity).toBe(false);

    expect(res.dartVerified.verified).toBe(true);
    expect(res.dartVerified.verificationStatus).toBe('VERIFIED');
    expect(res.evVerified.evidence.verificationStatus).toBe('VERIFIED');
    expect(res.evVerified.evidence.verifiedIdentity).toBe(true);

    expect(res.wrongCorp.verified).toBe(false);
    expect(res.wrongCorp.verificationStatus).toBe('UNVERIFIED');
    expect(res.wrongReceipt.verified).toBe(false);
    expect(res.wrongReceipt.verificationStatus).toBe('UNVERIFIED');
    expect(res.demoSource.verified).toBe(false);
    expect(res.demoSource.verificationStatus).toBe('UNVERIFIED');

    expect(res.secFilingAgentVerified.verified).toBe(true);
    expect(res.secFilingAgentVerified.authority).toBe('SEC');
    expect(res.secFilingAgentVerified.checks.submitterCik10).toBe('0001193125');
    expect(res.secFilingAgentVerified.checks.submitterMatchesIssuer).toBe(false);
    expect(res.secWrongIssuerCik.verified).toBe(false);
    expect(res.secWrongIssuerCik.reasons).toContain('SEC_ENTITY_CIK_MISMATCH');

    expect(res.remoteOk.verified).toBe(true);
    expect(res.remoteOk.remoteChecked).toBe(true);
    expect(res.remoteMissing.verified).toBe(false);
    expect(res.remoteMissing.verificationStatus).toBe('UNVERIFIED');

    expect(res.summary.verified).toBe(1);
    expect(res.summary.declared).toBe(1);
    expect(res.summary.unverified).toBe(1);
    expect(res.summary.total).toBe(3);
  });

  test('2. Verifies forecast history hash-chain, valuation checksum integrity & tamper detection', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi65Research?.verifyForecastHistoryIntegrity));

    const res = await page.evaluate(() => {
      const r = window.fi65Research;
      const scope = 'v651_history_integrity';
      localStorage.removeItem(r.storageKey(scope));
      const ck = r.makeCompanyKey({ code: '00126380', fs: 'CFS', currency: 'KRW' });

      const f1 = r.recordForecastSnapshot(ck, {
        timestamp: '2026-04-01T09:00:00.000Z',
        scenarioName: 'Base',
        provenanceStatus: 'PRIMARY_FILING',
        rceptNo: '20260320000100',
        baseYear: 2025,
        baseRevenue: 1500,
        rows: [{ year: 2026, rev: 1650, ebit: 247.5, netIncome: 190, eps: 1900, fcff: 210 }],
        assumptions: { ebitMarginPct: 15 },
      }, scope);
      const f2 = r.recordForecastSnapshot(ck, {
        timestamp: '2026-05-01T09:00:00.000Z',
        scenarioName: 'Bull',
        provenanceStatus: 'PRIMARY_FILING',
        rceptNo: '20260320000100',
        baseYear: 2025,
        baseRevenue: 1500,
        rows: [{ year: 2026, rev: 1800, ebit: 288, netIncome: 220, eps: 2200, fcff: 240 }],
        assumptions: { ebitMarginPct: 16 },
      }, scope);
      r.recordValuationSnapshot(ck, {
        timestamp: '2026-05-01T09:05:00.000Z',
        scenarioName: 'Base',
        provenanceStatus: 'PRIMARY_FILING',
        rceptNo: '20260320000100',
        wacc: 0.085,
        ev: 4200,
        equity: 4000,
        price: 40000,
      }, scope);

      const cleanCheck = r.verifyForecastHistoryIntegrity(ck, scope);

      // Tamper with stored forecast revenue & valuation EV directly in localStorage
      const store = r.loadStore(scope);
      store.workspaces[ck].forecastHistory[0].rows[0].rev = 9999;
      store.workspaces[ck].valuationHistory[0].ev = 8888;
      localStorage.setItem(r.storageKey(scope), JSON.stringify(store));
      const tamperedCheck = r.verifyForecastHistoryIntegrity(ck, scope);

      localStorage.removeItem(r.storageKey(scope));
      return { f1, f2, cleanCheck, tamperedCheck };
    });

    expect(res.f1.ok).toBe(true);
    expect(res.f2.ok).toBe(true);
    expect(res.f2.snapshot.prevChecksum).toBe(res.f1.snapshot.checksum);
    expect(res.cleanCheck.ok).toBe(true);
    expect(res.cleanCheck.chainIntact).toBe(true);
    expect(res.cleanCheck.chronologicalOk).toBe(true);
    expect(res.cleanCheck.forecastCount).toBe(2);
    expect(res.cleanCheck.valuationCount).toBe(1);

    expect(res.tamperedCheck.ok).toBe(false);
    expect(res.tamperedCheck.chainIntact).toBe(false);
    expect(res.tamperedCheck.tamperedForecastIds.length).toBeGreaterThanOrEqual(1);
    expect(res.tamperedCheck.tamperedValuationIds.length).toBe(1);
  });

  test('3. Integrates V65 storage with authenticated Supabase sync (fi_research_workspace_v41): desktop↔mobile sync, CAS conflict, recovery, legacy V13 preservation & owner isolation', async ({ browser, baseURL }) => {
    // Shared stateful mock backend representing fi_research_workspace_v41 per user_id
    const remoteDb = new Map();

    async function setupDeviceContext(viewport, userId) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      await page.goto(baseURL || '/', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => Boolean(window.fi65Research?.sync));

      // Bridge authenticated Supabase fi_research_workspace_v41 requests to shared mock DB
      await page.exposeFunction('__mockV41Request', async (op, arg, expectedKey, activeUid) => {
        if (!activeUid) throw new Error('인증 세션 필요');
        const expectedPrefix = `fi.research.v13.https://mock-v651.supabase.co.${activeUid}`;
        if (expectedKey !== expectedPrefix) throw new Error('연구 계정 인증 확인 필요');

        const existing = remoteDb.get(activeUid) || null;
        if (op === 'read') {
          return existing ? { revision: existing.revision, payload: existing.payload, sha256: existing.sha256 } : null;
        }
        if (op === 'write') {
          if (arg.expected === null) {
            if (existing) return null;
            const row = { user_id: activeUid, revision: arg.revision, payload: arg.payload, sha256: arg.sha256 };
            remoteDb.set(activeUid, row);
            return { revision: row.revision, sha256: row.sha256 };
          }
          if (!existing || existing.revision !== arg.expected) return null;
          const row = { user_id: activeUid, revision: arg.revision, payload: arg.payload, sha256: arg.sha256 };
          remoteDb.set(activeUid, row);
          return { revision: row.revision, sha256: row.sha256 };
        }
        throw new Error('지원하지 않는 작업');
      });

      await page.evaluate((uid) => {
        window.__v651Uid = uid;
        window.fi13Account = () => (window.__v651Uid ? `https://mock-v651.supabase.co.${window.__v651Uid}` : null);
        window.fi41ResearchRequest = (op, arg, k) => window.__mockV41Request(op, arg, k, window.__v651Uid);
      }, userId);

      return { context, page };
    }

    const desktop = await setupDeviceContext({ width: 1440, height: 900 }, 'uid-a');
    const mobile = await setupDeviceContext({ width: 390, height: 844 }, 'uid-a');

    try {
      // Step A: Desktop uid-a creates legacy V13 project + V65 workspace & pushes Rev 1
      const stepA = await desktop.page.evaluate(async () => {
        const r = window.fi65Research;
        const acct = window.fi13Account();
        const v13Key = 'fi.research.v13.' + acct;

        // Legacy V13 project preserved alongside V65
        const legacyV13 = {
          format: 'FI_RESEARCH_V13',
          projects: {
            'legacy-proj-1': { id: 'legacy-proj-1', meta: { name: '레거시 연구기업', year: '2025' }, updated: '2026-04-01T00:00:00Z' },
          },
        };
        localStorage.setItem(v13Key, JSON.stringify(legacyV13));

        const ck = r.makeCompanyKey({ code: '00126380', fs: 'CFS', currency: 'KRW' });
        r.upsertThesis(ck, {
          stance: 'LONG',
          summary: '데스크톱 작성 V65.1 투자 논지',
          evidence: [{ sourceType: 'EARNINGS_CALL', citation: 'Q1 IR 콜', asOfDate: '2026-04-02' }],
        });
        r.recordForecastSnapshot(ck, {
          timestamp: '2026-04-02T10:00:00.000Z',
          scenarioName: 'Base',
          baseYear: 2025,
          baseRevenue: 1500,
          rows: [{ year: 2026, rev: 1650, ebit: 250, netIncome: 190, eps: 1900, fcff: 205 }],
        });
        const inspectBefore = await r.sync.inspectCloudSync();
        const pushed = await r.sync.pushCloudSync();
        return { ck, inspectBefore, pushed };
      });

      expect(stepA.inspectBefore.kind).toBe('local');
      expect(stepA.pushed.ok).toBe(true);
      expect(stepA.pushed.revision).toBe(1);

      // Step B: Mobile (390x844) uid-a pulls Rev 1 -> verifies V65 workspace, forecast integrity & legacy V13 preserved
      const stepB = await mobile.page.evaluate(async (ck) => {
        const r = window.fi65Research;
        const acct = window.fi13Account();
        const inspectMob = await r.sync.inspectCloudSync();
        const pulled = await r.sync.pullCloudSync();
        const ws = r.getWorkspace(ck);
        const integrity = r.verifyForecastHistoryIntegrity(ck);
        const v13After = JSON.parse(localStorage.getItem('fi.research.v13.' + acct) || 'null');

        // Mobile appends a 2nd forecast snapshot and pushes Rev 2
        r.recordForecastSnapshot(ck, {
          timestamp: '2026-04-05T10:00:00.000Z',
          scenarioName: 'Base-Mobile',
          baseYear: 2025,
          baseRevenue: 1500,
          rows: [{ year: 2026, rev: 1700, ebit: 260, netIncome: 200, eps: 2000, fcff: 215 }],
        });
        const pushedRev2 = await r.sync.pushCloudSync();
        return { inspectMob, pulled, ws, integrity, legacyKeys: Object.keys(v13After?.projects || {}), pushedRev2 };
      }, stepA.ck);

      expect(stepB.inspectMob.kind).toBe('remote');
      expect(stepB.pulled.ok).toBe(true);
      expect(stepB.pulled.revision).toBe(1);
      expect(stepB.ws.thesis.summary).toBe('데스크톱 작성 V65.1 투자 논지');
      expect(stepB.integrity.ok).toBe(true);
      expect(stepB.integrity.forecastCount).toBe(1);
      expect(stepB.legacyKeys).toEqual(['legacy-proj-1']);
      expect(stepB.pushedRev2.ok).toBe(true);
      expect(stepB.pushedRev2.revision).toBe(2);

      // Step C: Desktop edits locally without pulling Rev 2 -> CAS conflict detected + recovery checkpoint preserved
      const stepC = await desktop.page.evaluate(async (ck) => {
        const r = window.fi65Research;
        r.upsertThesis(ck, {
          stance: 'WATCH',
          summary: '데스크톱 충돌 수정본',
          evidence: [{ sourceType: 'USER_ESTIMATE', citation: '로컬 추정 수정', asOfDate: '2026-04-06' }],
        });
        const inspectConflict = await r.sync.inspectCloudSync();
        const blockedPush = await r.sync.pushCloudSync();
        const checkpoints = r.sync.listRecoveryCheckpoints();

        // Force-pull Rev 2 after checkpointing, then test checkpoint restore
        const forcePull = await r.sync.pullCloudSync({ forceOverwrite: true });
        const afterPullSummary = r.getWorkspace(ck)?.thesis?.summary;
        const afterPullForecastCount = r.getForecastHistory(ck).length;
        const afterPullIntegrity = r.verifyForecastHistoryIntegrity(ck);

        const restored = r.sync.restoreRecoveryCheckpoint(checkpoints[0].id);
        const afterRestoreSummary = r.getWorkspace(ck)?.thesis?.summary;

        // Owner isolation: switch to uid-b -> zero leakage from uid-a
        window.__v651Uid = 'uid-b';
        const uidBWorkspace = r.getWorkspace(ck);
        const uidBInspect = await r.sync.inspectCloudSync();
        const uidBCheckpoints = r.sync.listRecoveryCheckpoints();

        return {
          inspectConflict,
          blockedPush,
          checkpointCount: checkpoints.length,
          forcePull,
          afterPullSummary,
          afterPullForecastCount,
          afterPullIntegrity,
          restored,
          afterRestoreSummary,
          uidBWorkspace,
          uidBInspect,
          uidBCheckpointsCount: uidBCheckpoints.length,
        };
      }, stepA.ck);

      expect(stepC.inspectConflict.kind).toBe('conflict');
      expect(stepC.blockedPush.ok).toBe(false);
      expect(stepC.blockedPush.conflict).toBe(true);
      expect(stepC.checkpointCount).toBeGreaterThanOrEqual(1);
      expect(stepC.forcePull.ok).toBe(true);
      expect(stepC.afterPullSummary).toBe('데스크톱 작성 V65.1 투자 논지');
      expect(stepC.afterPullForecastCount).toBe(2);
      expect(stepC.afterPullIntegrity.ok).toBe(true);
      expect(stepC.restored.ok).toBe(true);
      expect(stepC.afterRestoreSummary).toBe('데스크톱 충돌 수정본');

      expect(stepC.uidBWorkspace).toBeNull();
      expect(stepC.uidBInspect.kind).toBe('empty');
      expect(stepC.uidBCheckpointsCount).toBe(0);

      // Step D: Mobile responsive UI check for V65.1 evidence tier pills & sync buttons
      await mobile.page.evaluate(() => {
        const btn = document.querySelector('.nav-item[data-target="research"]');
        if (btn) btn.click();
      });
      await mobile.page.waitForSelector('#fi65Panel');
      await mobile.page.locator('#fi65Panel .fi65-tab[data-fi65tab="history"]').click();
      const uiMetrics = await mobile.page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth - window.innerWidth;
        const syncBtn = document.getElementById('fi65SyncCheckBtn');
        const rect = syncBtn?.getBoundingClientRect();
        return {
          overflow,
          hasSyncBtn: Boolean(syncBtn),
          syncBtnHeight: rect ? Math.round(rect.height) : 0,
          badgesText: document.getElementById('fi65Badges')?.textContent || '',
        };
      });
      expect(uiMetrics.overflow).toBeLessThanOrEqual(1);
      expect(uiMetrics.hasSyncBtn).toBe(true);
      expect(uiMetrics.syncBtnHeight).toBeGreaterThanOrEqual(44);
      expect(uiMetrics.badgesText).toContain('VERIFIED');
      expect(uiMetrics.badgesText).toContain('DECLARED');
      expect(uiMetrics.badgesText).toContain('UNVERIFIED');
    } finally {
      await desktop.context.close();
      await mobile.context.close();
    }
  });
});
