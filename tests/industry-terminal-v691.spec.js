import { test, expect } from '@playwright/test';

function samplePrimaryRows(overrides = {}) {
  const base = [
    ['BS', 'ifrs-full_Assets', '자산총계', '200000000000', '180000000000'],
    ['BS', 'ifrs-full_Liabilities', '부채총계', '80000000000', '80000000000'],
    ['BS', 'ifrs-full_Equity', '자본총계', overrides.equity ?? '120000000000', '100000000000'],
    ['IS', 'ifrs-full_Revenue', '매출액', overrides.rev ?? '150000000000', '125000000000'],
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
    corp_code: overrides.corp_code ?? '00100001',
    fs_div: overrides.fs ?? 'CFS',
    bsns_year: '2025',
    reprt_code: '11011',
    rcept_no: '20260320000100',
  }));
}

test.describe('V69.1 Industry Terminal — Strict Comparability, SVG Charts, Risk Register, Report Export & Cloud Sync', () => {
  test('1. Enforces target self-exclusion, consolidation basis (CFS/OFS), fiscal end-date gap, verified filing import & denominator validity', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi69Industry?.importPeerFromFiling));

    const validRows = samplePrimaryRows({ corp_code: '00100001', fs: 'CFS' });
    const zeroDenRows = samplePrimaryRows({ corp_code: '00100002', rev: '0', equity: '-5000000000' });

    const res = await page.evaluate(({ vr, zr }) => {
      const ind = window.fi69Industry;
      const impValid = ind.importPeerFromFiling(vr, {
        name: 'Valid Peer',
        code: '00100001',
        year: '2025',
        fiscalEndDate: '2025-12-31',
        fs: 'CFS',
        currency: 'KRW',
        accountingStandard: 'K-IFRS',
        source: 'Open DART 실데이터',
      });
      const impZeroDen = ind.importPeerFromFiling(zr, {
        name: 'Negative Equity Peer',
        code: '00100002',
        year: '2025',
        fiscalEndDate: '2025-12-31',
        fs: 'CFS',
        currency: 'KRW',
        accountingStandard: 'K-IFRS',
        source: 'Open DART 실데이터',
      });

      const target = {
        name: 'Target Semi',
        code: '00126380',
        fiscalYear: 2025,
        fiscalEndDate: '2025-12-31',
        fs: 'CFS',
        currency: 'KRW',
        accountingStandard: 'K-IFRS',
      };
      const peers = [
        impValid.peer,
        // Target self-inclusion -> MUST be excluded
        { name: 'Target Semi', code: '00126380', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'CFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000100' },
        // OFS vs CFS mismatch -> MUST be excluded
        { name: 'Separate FS Peer', code: '00100003', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'OFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000103' },
        // Fiscal end-date gap (>95 days: March 31 vs Dec 31) -> MUST be excluded
        { name: 'March FY Peer', code: '00100004', fiscalYear: 2025, fiscalEndDate: '2025-03-31', fs: 'CFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20250620000104' },
      ];

      const filtered = ind.filterComparablePeers(target, peers);
      return { impValid, impZeroDen, filtered };
    }, { vr: validRows, zr: zeroDenRows });

    expect(res.impValid.ok).toBe(true);
    expect(res.impValid.peer.verificationStatus).toBe('VERIFIED');
    expect(res.impValid.peer.metrics.ebitMarginPct).toBeCloseTo(15.0, 6);

    // Denominator <= 0 MUST return null (never Infinity or 0 imputation)
    expect(res.impZeroDen.ok).toBe(true);
    expect(res.impZeroDen.peer.metrics.ebitMarginPct).toBeNull();
    expect(res.impZeroDen.peer.metrics.roePct).toBeNull();
    expect(res.impZeroDen.peer.metrics.fcfMarginPct).toBeNull();

    expect(res.filtered.comparableCount).toBe(1);
    expect(res.filtered.excludedCount).toBe(3);
    const allReasons = res.filtered.excluded.flatMap((e) => e.reasons);
    expect(allReasons).toContain('TARGET_SELF_EXCLUDED');
    expect(allReasons.some((r) => r.startsWith('CONSOLIDATION_MISMATCH'))).toBe(true);
    expect(allReasons.some((r) => r.startsWith('FISCAL_END_DATE_GAP_EXCEEDED'))).toBe(true);
  });

  test('2. Renders KPI tables, SVG percentile chart, valuation boxplot, competitive matrix, risk register & A4 report HTML via real UI', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.fi69Industry?.setTerminalState));

    await page.evaluate(() => document.querySelector('.nav-item[data-target="peers"]')?.click());
    await page.waitForSelector('#fi69IndustryPanel');

    // Populate real comparable peers into Industry Terminal
    await page.evaluate(() => {
      window.fi69Industry.setTerminalState({
        sector: 'SEMICONDUCTOR',
        peers: [
          { name: 'Peer 1', code: '00100001', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'CFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000101', metrics: { revenueGrowthPct: 10, ebitMarginPct: 15, roicPct: 12, fcfMarginPct: 8, capexToRevenuePct: 18, netDebtToEbitda: 1.2 }, multiples: { per: 12, pbr: 1.4, evEbitda: 7, evEbit: 10 } },
          { name: 'Peer 2', code: '00100002', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'CFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000102', metrics: { revenueGrowthPct: 14, ebitMarginPct: 19, roicPct: 14, fcfMarginPct: 10, capexToRevenuePct: 20, netDebtToEbitda: 0.7 }, multiples: { per: 16, pbr: 1.9, evEbitda: 10, evEbit: 14 } },
          { name: 'Peer 3', code: '00100003', fiscalYear: 2025, fiscalEndDate: '2025-12-31', fs: 'CFS', currency: 'KRW', accountingStandard: 'K-IFRS', source: 'Open DART 실데이터', filingReceipt: '20260320000103', metrics: { revenueGrowthPct: 22, ebitMarginPct: 26, roicPct: 20, fcfMarginPct: 14, capexToRevenuePct: 23, netDebtToEbitda: 0.2 }, multiples: { per: 22, pbr: 2.5, evEbitda: 14, evEbit: 19 } },
        ],
      });
    });

    await expect(page.locator('#fi69PercentileSvg')).toBeVisible();
    await expect(page.locator('#fi69BoxplotSvg')).toBeVisible();
    await expect(page.locator('#fi69MatrixSvg')).toBeVisible();

    // Anti-fabrication guard: empty evidence rejected
    await page.fill('#fi69RiskTitle', '근거 없는 리스크');
    await page.fill('#fi69RiskEvidence', '');
    await page.click('#fi69AddRiskBtn');
    await expect(page.locator('#fi69Out')).toContainText('임의 생성 금지');

    // Valid evidence-linked risk accepted
    await page.fill('#fi69RiskTitle', '메모리 다운사이클 리스크');
    await page.fill('#fi69RiskEvidence', 'FY2025 사업보고서 사업의 내용');
    await page.click('#fi69AddRiskBtn');
    await expect(page.locator('#fi69Out')).toContainText('등록 완료');

    // Export industry report HTML
    await page.click('#fi69ExportReportBtn');
    await expect(page.locator('#fi69Out')).toContainText('산업 보고서 HTML 생성 완료');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('3. Integrates V69 industry workspace with authenticated Supabase sync (fi_research_workspace_v41) & owner isolation', async ({ browser, baseURL }) => {
    const remoteDb = new Map();

    async function setupDevice(viewport, userId) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      await page.goto(baseURL || '/', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => Boolean(window.fi69Industry?.sync && window.fi65Research?.sync));

      await page.exposeFunction('__mockV691V41', async (op, arg, expectedKey, activeUid) => {
        if (!activeUid) throw new Error('인증 필요');
        if (expectedKey !== `fi.research.v13.https://mock-v691.supabase.co.${activeUid}`) throw new Error('계정 불일치');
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
        window.__v691Uid = uid;
        window.fi13Account = () => (window.__v691Uid ? `https://mock-v691.supabase.co.${window.__v691Uid}` : null);
        window.fi41ResearchRequest = (op, arg, k) => window.__mockV691V41(op, arg, k, window.__v691Uid);
      }, userId);

      return { context, page };
    }

    const desktop = await setupDevice({ width: 1440, height: 900 }, 'uid-a');
    const mobile = await setupDevice({ width: 390, height: 844 }, 'uid-a');

    try {
      const stepA = await desktop.page.evaluate(async () => {
        const ind = window.fi69Industry;
        const acct = window.fi13Account();
        localStorage.setItem('fi.research.v13.' + acct, JSON.stringify({
          format: 'FI_RESEARCH_V13',
          projects: { 'legacy-1': { id: 'legacy-1', meta: { name: '레거시', year: '2025' } } },
        }));
        ind.saveWorkspace('SEMI-KR-2025', { sector: 'SEMICONDUCTOR', peerCount: 5 });
        const pushed = await ind.sync.pushCloudSync();
        return { pushed };
      });
      expect(stepA.pushed.ok).toBe(true);
      expect(stepA.pushed.revision).toBe(1);

      const stepB = await mobile.page.evaluate(async () => {
        const ind = window.fi69Industry;
        const acct = window.fi13Account();
        const pulled = await ind.sync.pullCloudSync();
        const ws = ind.getWorkspace('SEMI-KR-2025');
        const legacyIds = Object.keys(JSON.parse(localStorage.getItem('fi.research.v13.' + acct) || '{}').projects || {});

        // Owner isolation check
        window.__v691Uid = 'uid-b';
        const uidBWs = ind.getWorkspace('SEMI-KR-2025');
        return { pulled, ws, legacyIds, uidBWs };
      });
      expect(stepB.pulled.ok).toBe(true);
      expect(stepB.pulled.industryWorkspaceCount).toBe(1);
      expect(stepB.ws.sector).toBe('SEMICONDUCTOR');
      expect(stepB.legacyIds).toEqual(['legacy-1']);
      expect(stepB.uidBWs).toBeNull();
    } finally {
      await desktop.context.close();
      await mobile.context.close();
    }
  });
});
