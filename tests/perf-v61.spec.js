import { test, expect } from '@playwright/test';

test.describe('V61.0 No-Build Modularization, Active-Page Lazy Refresh & Report Integrity', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());
  });

  test('1. External CSS/JS load cleanly with zero body <style>, preserved CSS cascade & global APIs', async ({ page }) => {
    const failedAssets = [];
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));
    page.on('response', (res) => {
      if (/\/(styles|scripts)\//.test(res.url()) && res.status() !== 200) {
        failedAssets.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto('/', { waitUntil: 'load' });
    await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box');

    expect(failedAssets).toEqual([]);
    expect(jsErrors).toEqual([]);

    const check = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const sidebar = document.querySelector('.sidebar');
      const activeNav = document.querySelector('.sidebar .nav-item[aria-current="page"]');
      return {
        bodyStyleCount: document.body.querySelectorAll('style').length,
        hasThemeLink: Boolean(document.querySelector('head link#fiThemeCss[href*="fi-theme.css"]')),
        hasWorkspaceScript: Boolean(document.querySelector('script#fi59Workspace[src*="fi-workspace.js"][defer]')),
        hasIntegrityScript: Boolean(document.querySelector('script#fi60Integrity[src*="fi-integrity.js"][defer]')),
        apis: {
          search: typeof window.fi601Search?.search === 'function',
          validate: typeof window.fi60ValidateFiling === 'function',
          audit: typeof window.fi60Audit?.validateWorkspaceBackup === 'function',
          perf: typeof window.fi61Perf?.flushAll === 'function',
        },
        navy: root.getPropertyValue('--navy').trim(),
        bg: root.getPropertyValue('--bg').trim(),
        sidebarBg: sidebar ? getComputedStyle(sidebar).backgroundColor : '',
        activeBg: activeNav ? getComputedStyle(activeNav).backgroundColor : '',
        activeColor: activeNav ? getComputedStyle(activeNav).color : '',
      };
    });

    expect(check.bodyStyleCount).toBe(0);
    expect(check.hasThemeLink).toBe(true);
    expect(check.hasWorkspaceScript).toBe(true);
    expect(check.hasIntegrityScript).toBe(true);
    expect(check.apis).toEqual({ search: true, validate: true, audit: true, perf: true });
    expect(check.navy).toBe('#282828');
    expect(check.bg).toBe('#f0f0f0');
    expect(check.sidebarBg).toBe('rgb(41, 41, 41)');
    expect(check.activeBg).toBe('rgb(255, 255, 255)');
    expect(check.activeColor).toBe('rgb(42, 42, 42)');
  });

  test('2. Active-page lazy refresh skips hidden panels, flushes on navigation & preserves report/export', async ({ page }) => {
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));

    await page.goto('/', { waitUntil: 'load' });
    await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box');

    // Load synthetic company on overview page -> hidden panels (research, valuation, auditRisk) should be skipped
    await page.click('#demo');
    await page.waitForTimeout(80);

    const onOverview = await page.evaluate(() => ({
      stats: { ...window.fi61Perf.stats },
      kpiText: document.getElementById('fi59HeaderKpis')?.textContent || '',
      researchHasSteps: Boolean(document.querySelector('#fi59ResearchProgress .fi59-steps')),
    }));
    expect(onOverview.kpiText).toContain('매출액 (공시)');
    expect(onOverview.stats.skippedResearch).toBeGreaterThan(0);
    expect(onOverview.stats.skippedValuation).toBeGreaterThan(0);
    expect(onOverview.stats.skippedAudit).toBeGreaterThan(0);
    expect(onOverview.researchHasSteps).toBe(false);

    // Navigate to research -> lazy refresh flushes #fi59ResearchProgress immediately
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="research"]')?.click());
    await page.waitForSelector('#fi59ResearchProgress #fi59NextStepBtn');
    const resStepCount = await page.locator('#fi59ResearchProgress .fi59-step').count();
    expect(resStepCount).toBe(4);

    // Navigate to valuation -> run DCF -> waterfall & heatmap render
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="valuation"]')?.click());
    await page.evaluate(() => document.getElementById('valCalc')?.click());
    await page.waitForSelector('#fi59ValWaterfall .fi59-wf-row');
    const wfRows = await page.locator('#fi59ValWaterfall .fi59-wf-row').count();
    expect(wfRows).toBeGreaterThanOrEqual(3);

    // Navigate to report -> verify report narrative & export button readiness
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="report"]')?.click());
    await page.waitForTimeout(50);
    const reportCheck = await page.evaluate(() => {
      const panel = document.getElementById('reportPanel');
      const hasNarrative = (panel?.textContent || '').trim().length > 80;
      const htmlBtn = document.getElementById('reportHTML');
      const printBtn = document.getElementById('reportPrint');
      return {
        visible: Boolean(panel && !panel.hidden),
        hasNarrative,
        hasExportBtns: Boolean(htmlBtn && printBtn),
      };
    });
    expect(reportCheck.visible).toBe(true);
    expect(reportCheck.hasNarrative).toBe(true);
    expect(reportCheck.hasExportBtns).toBe(true);
    expect(jsErrors).toEqual([]);
  });
});
