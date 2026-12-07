import { test, expect } from '@playwright/test';

async function openApp(page) {
  await page.route('**/*.supabase.co/**', (route) => route.abort());
  await page.goto('/index.html', { waitUntil: 'networkidle' });
}

function sampleBalancedRows(overrides = {}) {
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
    currency: overrides.currency || 'KRW',
    bsns_year: '2025',
    reprt_code: '11011',
    rcept_no: overrides.rcept_no ?? '20260320000100',
  }));
}

test.describe('V60.0 Data Integrity, Security, Backup & Recovery', () => {
  test('1. Filing completeness, units/currency, duplicates, BS identity, provenance & filing revisions', async ({ page }) => {
    await openApp(page);
    await page.waitForFunction(() => typeof window.fi60ValidateFiling === 'function');

    const normalRows = sampleBalancedRows();
    const res = await page.evaluate((rows) => {
      const ok = window.fi60ValidateFiling(rows, { source: 'Open DART 실데이터', fs: 'CFS', year: '2025' });

      // Missing core account (drop OCF)
      const missingOcf = window.fi60ValidateFiling(rows.filter((r) => r.sj_div !== 'CF'), { source: '가상 데이터', fs: 'CFS', year: '2025' });

      // Mixed currency + malformed amount
      const badUnit = rows.map((r, i) => (i === 0 ? { ...r, currency: 'USD', thstrm_amount: 'NOT_A_NUM' } : r));
      const badUnitRes = window.fi60ValidateFiling(badUnit, { source: '가상 데이터', fs: 'CFS', year: '2025' });

      // Duplicate account row
      const dupRows = [...rows, { ...rows[0] }];
      const dupRes = window.fi60ValidateFiling(dupRows, { source: '가상 데이터', fs: 'CFS', year: '2025' });

      // BS identity mismatch (Assets != Liab + Equity)
      const badBs = rows.map((r) => (r.account_id === 'ifrs-full_Assets' ? { ...r, thstrm_amount: '210000000000' } : r));
      const badBsRes = window.fi60ValidateFiling(badBs, { source: '가상 데이터', fs: 'CFS', year: '2025' });

      // Mixed filing revisions (original + correction rcept_no)
      const revRows = rows.map((r, i) => (i === 5 ? { ...r, rcept_no: '20260415000999' } : r));
      const revRes = window.fi60ValidateFiling(revRows, { source: 'Open DART 실데이터', fs: 'CFS', year: '2025' });

      // Real DART missing receipt provenance check
      const noRcpRows = rows.map((r) => ({ ...r, rcept_no: '' }));
      const noRcpRes = window.fi60ValidateFiling(noRcpRows, { source: 'Open DART 실데이터', fs: 'CFS', year: '2025' });

      return { ok, missingOcf, badUnitRes, dupRes, badBsRes, revRes, noRcpRes };
    }, normalRows);

    expect(res.ok.ok).toBe(true);
    expect(res.ok.bsBalanced).toBe(true);
    expect(res.ok.missingCore).toEqual([]);
    expect(res.ok.duplicates).toEqual([]);
    expect(res.ok.mixedRevisions).toBe(false);
    expect(res.ok.provenance.valid).toBe(true);

    expect(res.missingOcf.missingCore).toContain('ocf');
    expect(res.missingOcf.issues.some((i) => i.code === 'INCOMPLETE_CORE_ACCOUNTS')).toBe(true);

    expect(res.badUnitRes.ok).toBe(false);
    expect(res.badUnitRes.mixedCurrency).toBe(true);
    expect(res.badUnitRes.malformedAmounts).toBe(1);

    expect(res.dupRes.duplicates.length).toBe(1);
    expect(res.dupRes.issues.some((i) => i.code === 'DUPLICATE_ACCOUNTS')).toBe(true);

    expect(res.badBsRes.ok).toBe(false);
    expect(res.badBsRes.bsBalanced).toBe(false);
    expect(res.badBsRes.bsDiff).toBe(10000000000);

    expect(res.revRes.mixedRevisions).toBe(true);
    expect(res.revRes.latestReceipt).toBe('20260415000999');
    expect(res.revRes.issues.some((i) => i.code === 'MIXED_FILING_REVISIONS')).toBe(true);

    expect(res.noRcpRes.provenance.valid).toBe(false);
    expect(res.noRcpRes.issues.some((i) => i.code === 'MISSING_DART_RECEIPT')).toBe(true);
  });

  test('2. FI_WORKSPACE_V1 backup compatibility (with UTF-8 BOM), corrupted rejection & atomic rollback on write failure', async ({ page }) => {
    await openApp(page);

    const validWorkspace = {
      format: 'FI_WORKSPACE_V1',
      exported_at: '2026-12-04T00:00:00.000Z',
      library: {
        favorites: [
          {
            company: { code: '00126380', stock: '005930', name: '합성 테스트 기업' },
            type: 'annual',
            year: 2025,
            fs: 'CFS',
            at: 1760000000000,
          },
        ],
        history: [],
      },
      scenarios: [],
    };

    // Accept dialog for restore confirmation
    page.on('dialog', (d) => d.accept());

    // A. Valid FI_WORKSPACE_V1 with leading UTF-8 BOM restores cleanly
    await page.locator('#fiBackupFile').setInputFiles({
      name: 'workspace-bom.json',
      mimeType: 'application/json',
      buffer: Buffer.from('\uFEFF' + JSON.stringify(validWorkspace), 'utf-8'),
    });
    await expect(page.locator('#fiCloudStatus')).toContainText('백업 복원 완료');

    const storedAfterValid = await page.evaluate(() => ({
      lib: JSON.parse(localStorage.getItem('fi.library.v1') || '{}'),
      sc: JSON.parse(localStorage.getItem('fi.valuation.scenarios.v1') || '[]'),
    }));
    expect(storedAfterValid.lib.favorites.length).toBe(1);
    expect(storedAfterValid.lib.favorites[0].company.name).toBe('합성 테스트 기업');

    // B. Corrupted JSON & invalid schema must be rejected and MUST preserve existing localStorage
    await page.locator('#fiBackupFile').setInputFiles({
      name: 'corrupted.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{bad json', 'utf-8'),
    });
    const afterCorrupt = await page.evaluate(() => JSON.parse(localStorage.getItem('fi.library.v1') || '{}'));
    expect(afterCorrupt.favorites.length).toBe(1);

    await page.locator('#fiBackupFile').setInputFiles({
      name: 'invalid-entry.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({
        format: 'FI_WORKSPACE_V1',
        library: { favorites: [{ company: { code: 'BAD', stock: '0', name: '' } }], history: [] },
        scenarios: [],
      }), 'utf-8'),
    });
    await expect(page.locator('#fiCloudStatus')).toContainText('원본을 보존하고 복원을 중단');
    const afterInvalid = await page.evaluate(() => JSON.parse(localStorage.getItem('fi.library.v1') || '{}'));
    expect(afterInvalid.favorites.length).toBe(1);

    // C. Atomic rollback when second localStorage.setItem fails (simulated QuotaExceededError)
    const rollbackCheck = await page.evaluate(async () => {
      const origSet = Storage.prototype.setItem;
      const beforeLib = localStorage.getItem('fi.library.v1');
      const beforeSc = localStorage.getItem('fi.valuation.scenarios.v1');
      let calls = 0;
      Storage.prototype.setItem = function (k, v) {
        if (k === 'fi.valuation.scenarios.v1' && calls === 0) {
          calls++;
          throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        }
        return origSet.call(this, k, v);
      };
      try {
        const dt = new DataTransfer();
        const nextWs = {
          format: 'FI_WORKSPACE_V1',
          library: { favorites: [], history: [] },
          scenarios: [],
        };
        dt.items.add(new File([JSON.stringify(nextWs)], 'quota-test.json', { type: 'application/json' }));
        const input = document.getElementById('fiBackupFile');
        input.files = dt.files;
        input.dispatchEvent(new Event('change'));
        await new Promise((r) => setTimeout(r, 80));
        return {
          status: document.getElementById('fiCloudStatus')?.textContent || '',
          libPreserved: localStorage.getItem('fi.library.v1') === beforeLib,
          scPreserved: localStorage.getItem('fi.valuation.scenarios.v1') === beforeSc,
        };
      } finally {
        Storage.prototype.setItem = origSet;
      }
    });
    expect(rollbackCheck.status).toContain('원본 복원됨');
    expect(rollbackCheck.libPreserved).toBe(true);
    expect(rollbackCheck.scPreserved).toBe(true);
  });

  test('3. FI_RESEARCH_V13 backup compatibility (BOM), corrupted data rejection, revision conflict & offline isolation', async ({ page }) => {
    await openApp(page);

    // Capture a synthetic research project
    await page.evaluate(() => {
      document.querySelector('button.nav-item[data-target="research"]')?.click();
      document.getElementById('f13Capture')?.click();
    });
    await expect(page.locator('#f13Status')).toContainText('저장 완료');

    const capturedRaw = await page.evaluate(() => localStorage.getItem('fi.research.v13.local') || '');
    expect(capturedRaw).toContain('FI_RESEARCH_V13');

    // A. Validate backup with read-only fi60Audit helper
    const auditRes = await page.evaluate((raw) => ({
      validRes: window.fi60Audit.validateResearchBackup('\uFEFF' + raw),
      badRes: window.fi60Audit.validateResearchBackup('{"format":"WRONG","projects":{}}'),
      corruptRes: window.fi60Audit.validateResearchBackup('{corrupt'),
    }), capturedRaw);
    expect(auditRes.validRes.ok).toBe(true);
    expect(auditRes.validRes.projectCount).toBe(1);
    expect(auditRes.badRes.ok).toBe(false);
    expect(auditRes.corruptRes.ok).toBe(false);

    // B. Conflicting revision of same research ID must be blocked without overwriting existing project
    const conflictingJson = (() => {
      const obj = JSON.parse(capturedRaw);
      const id = Object.keys(obj.projects)[0];
      obj.projects[id].updated = '2099-01-01T00:00:00.000Z';
      return JSON.stringify(obj);
    })();
    await page.locator('#f13File').setInputFiles({
      name: 'conflict-research.json',
      mimeType: 'application/json',
      buffer: Buffer.from('\uFEFF' + conflictingJson, 'utf-8'),
    });
    await expect(page.locator('#f13Status')).toContainText('같은 연구의 다른 버전이 이미 존재');
    const afterConflict = await page.evaluate(() => localStorage.getItem('fi.research.v13.local'));
    expect(afterConflict).toBe(capturedRaw);

    // C. Clear storage and restore valid FI_RESEARCH_V13 with UTF-8 BOM cleanly
    await page.evaluate(() => localStorage.removeItem('fi.research.v13.local'));
    await page.locator('#f13File').setInputFiles({
      name: 'restore-bom-research.json',
      mimeType: 'application/json',
      buffer: Buffer.from('\uFEFF' + capturedRaw, 'utf-8'),
    });
    await expect(page.locator('#f13Status')).toContainText('연구 백업 병합 완료');
    const afterRestore = await page.evaluate(() => localStorage.getItem('fi.research.v13.local'));
    expect(Object.keys(JSON.parse(afterRestore || '{}').projects || {}).length).toBe(1);

    // D. V41 sync conflict classification & offline guard verification
    const syncAndOffline = await page.evaluate(async () => {
      const fi41AllPass = window.fi41Test().every((x) => x.startsWith('PASS '));
      // Simulate offline and verify fi41ResearchRequest fails cleanly
      const origDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
      let offlineErr = '';
      try {
        await window.fi41ResearchRequest('read', null, 'fi.research.v13.local');
      } catch (e) {
        offlineErr = e.message || String(e);
      } finally {
        if (origDesc) Object.defineProperty(Navigator.prototype, 'onLine', origDesc);
        else delete navigator.onLine;
      }
      return { fi41AllPass, offlineErr };
    });
    expect(syncAndOffline.fi41AllPass).toBe(true);
    expect(syncAndOffline.offlineErr).toContain('오프라인');
  });
});
