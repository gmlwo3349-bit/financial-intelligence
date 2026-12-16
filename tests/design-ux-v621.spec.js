import { openCompanyLookup } from './helpers/company-lookup.mjs';
import { test, expect } from '@playwright/test';

test.describe('V62.1 Premium Financial Terminal Design, Search UX & Mobile Accessibility', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());
  });

  test('1. V60.1 color identity, V62.1 shared tokens, English terminal labels & search combobox keyboard flow', async ({ page }) => {
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));

    await page.goto('/', { waitUntil: 'load' });
    await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box', { state: 'attached' });

    const tokens = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const sidebar = getComputedStyle(document.querySelector('.sidebar'));
      const activeNav = getComputedStyle(document.querySelector('.sidebar .nav-item[aria-current="page"]'));
      const groupLabels = [...document.querySelectorAll('.sidebar .fi59-group-head span:first-child')].map((el) => el.textContent?.trim());
      const bottomLabels = [...document.querySelectorAll('#fi59BottomNav button span')].map((el) => el.textContent?.trim());
      const q = document.getElementById('query');
      const r = document.getElementById('results');
      return {
        bg: root.getPropertyValue('--bg').trim().toLowerCase(),
        ink: root.getPropertyValue('--ink').trim().toLowerCase(),
        navy950: root.getPropertyValue('--fi-navy-950').trim().toLowerCase(),
        steel600: root.getPropertyValue('--fi-steel-600').trim().toLowerCase(),
        radiusCard: root.getPropertyValue('--fi-radius-card').trim(),
        hairline: root.getPropertyValue('--fi-hairline').trim(),
        durFast: root.getPropertyValue('--fi-dur-fast').trim(),
        durBase: root.getPropertyValue('--fi-dur-base').trim(),
        sidebarBg: sidebar.backgroundColor,
        activeBg: activeNav.backgroundColor,
        activeColor: activeNav.color,
        groupLabels,
        bottomLabels,
        kicker: document.querySelector('.topbar-kicker')?.textContent?.trim(),
        qRole: q?.getAttribute('role'),
        qAuto: q?.getAttribute('aria-autocomplete'),
        qControls: q?.getAttribute('aria-controls'),
        rRole: r?.getAttribute('role'),
      };
    });

    // V60.1 color identity & V62.1 shared tokens preserved
    expect(tokens.bg).toBe('#f0f0f0');
    expect(tokens.ink).toBe('#2c2c2c');
    expect(tokens.navy950).toBe('#292929');
    expect(tokens.steel600).toBe('#555555');
    expect(tokens.radiusCard).toBe('14px');
    expect(tokens.hairline).not.toBe('');
    expect(tokens.durFast).toBe('170ms');
    expect(tokens.durBase).toBe('210ms');
    expect(tokens.sidebarBg).toBe('rgb(255, 255, 255)');
    expect(tokens.activeBg).toBe('rgb(234, 240, 255)');
    expect(tokens.activeColor).toBe('rgb(36, 72, 204)');

    // Concise English terminal labels + Korean Ink Ledger mobile tabs preserved
    expect(tokens.kicker).toBe('FI TERMINAL · RESEARCH');
    expect(tokens.groupLabels).toEqual(['Workspace', 'Research', 'Statements', 'Time Series', 'Comparison', 'Valuation', 'Audit & Report']);
    expect(tokens.bottomLabels).toEqual(['개요', '재무', '가치평가', '검토', '전체']);

    // Combobox & listbox ARIA contracts
    expect(tokens.qRole).toBe('combobox');
    expect(tokens.qAuto).toBe('list');
    expect(tokens.qControls).toBe('results');
    expect(tokens.rRole).toBe('listbox');

    // Seed local search cache and verify ArrowDown + Enter keyboard selection & Escape/Ctrl+K
    await page.evaluate(() => {
      window.fi601Search.seedCache([
        { code: '00126380', stock: '005930', name: '삼성전자' },
        { code: '00164779', stock: '000660', name: 'SK하이닉스' },
      ]);
    });
    await openCompanyLookup(page);
    await page.fill('#query', '삼성');
    await page.waitForSelector('#results button');

    await page.press('#query', 'ArrowDown');
    const firstActive = await page.locator('#results button').first().getAttribute('aria-selected');
    expect(firstActive).toBe('true');

    await page.press('#query', 'Enter');
    await expect(page.locator('#chosen')).toHaveValue('삼성전자 (005930)');
    expect(await page.locator('#results button').count()).toBe(0);

    // Escape closes open results; Ctrl+K focuses #query even after collapsing company panel
    await openCompanyLookup(page);
    await page.fill('#query', 'SK');
    await page.waitForSelector('#results button');
    await page.press('#query', 'Escape');
    expect(await page.locator('#results button').count()).toBe(0);

    await page.click('#companyToggle');
    await expect(page.locator('#companyPanel')).toBeHidden();
    await page.keyboard.press('Control+k');
    await expect(page.locator('#companyPanel')).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('query');
    expect(jsErrors).toEqual([]);
  });

  test('2. Strict >=44px mobile touch targets across 430, 390, 320px & reduced motion', async ({ page }) => {
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));

    await page.goto('/', { waitUntil: 'load' });
    await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box', { state: 'attached' });
    await openCompanyLookup(page);
    await page.click('#demo');
    await page.waitForTimeout(80);

    for (const width of [430, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(60);

      await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="overview"]')?.click());
      await page.waitForTimeout(40);
      const ovMetrics = await page.evaluate(() => {
        const ids = ['companyToggle', 'demo', 'query'];
        const heights = ids.map((id) => ({ id, h: Math.round(document.getElementById(id)?.getBoundingClientRect().height || 0) }));
        const groupHeadH = Math.round(document.querySelector('.fi59-group-head')?.getBoundingClientRect().height || 0);
        const ovLinkH = Math.round(document.querySelector('.ov-link')?.getBoundingClientRect().height || 0);
        const cloudSumH = Math.round(document.querySelector('#fiCloudPanel > summary')?.getBoundingClientRect().height || 0);
        return {
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          heights,
          groupHeadH,
          ovLinkH,
          cloudSumH,
        };
      });

      expect(ovMetrics.overflow, `Overflow at ${width}px`).toBeLessThanOrEqual(2);
      for (const item of ovMetrics.heights) {
        expect(item.h, `#${item.id} height at ${width}px`).toBeGreaterThanOrEqual(44);
      }
      expect(ovMetrics.ovLinkH, `.ov-link height at ${width}px`).toBeGreaterThanOrEqual(44);
      expect(ovMetrics.cloudSumH, `#fiCloudPanel summary height at ${width}px`).toBeGreaterThanOrEqual(44);

      await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="valuation"]')?.click());
      await page.waitForTimeout(40);
      const valGrowthH = await page.evaluate(() => Math.round(document.getElementById('val_growth')?.getBoundingClientRect().height || 0));
      expect(valGrowthH, `#val_growth height at ${width}px`).toBeGreaterThanOrEqual(44);
    }

    // Reduced-motion media query check
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const rmDur = await page.evaluate(() => getComputedStyle(document.querySelector('button')).transitionDuration);
    expect(parseFloat(rmDur)).toBeLessThanOrEqual(0.01);
    expect(jsErrors).toEqual([]);
  });
});
