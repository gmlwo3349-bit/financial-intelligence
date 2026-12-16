import { openCompanyLookup } from './helpers/company-lookup.mjs';
import { test, expect } from '@playwright/test';

test.describe('V62.2 Prototype A — Professional Financial Terminal UX', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());
  });

  test('1. Tokens, SVG favicon, collapsed cloud & auth preservation, charts, modals & keyboard UX', async ({ page }) => {
    const jsErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });

    await page.goto('/', { waitUntil: 'load' });
    await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box', { state: 'attached' });

    const check = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const sidebar = getComputedStyle(document.querySelector('.sidebar'));
      const activeNav = getComputedStyle(document.querySelector('.sidebar .nav-item[aria-current="page"]'));
      const favicon = document.querySelector('head link[rel="icon"]');
      const cloudPanel = document.getElementById('fiCloudPanel');
      const chartSvg = document.querySelector('#ovCharts svg')?.getBoundingClientRect();
      return {
        bg: root.getPropertyValue('--bg').trim().toLowerCase(),
        ink: root.getPropertyValue('--ink').trim().toLowerCase(),
        navy950: root.getPropertyValue('--fi-navy-950').trim().toLowerCase(),
        steel600: root.getPropertyValue('--fi-steel-600').trim().toLowerCase(),
        radiusCard: root.getPropertyValue('--fi-radius-card').trim(),
        sidebarBg: sidebar.backgroundColor,
        activeBg: activeNav.backgroundColor,
        activeColor: activeNav.color,
        faviconHref: favicon?.getAttribute('href') || '',
        cloudOpen: Boolean(cloudPanel?.open),
        hasCmdSearch: Boolean(document.getElementById('fi622CmdSearch')),
        hasCloudBtn: Boolean(document.getElementById('fi622CloudBtn')),
        authControls: ['fiLogin', 'fiEmail', 'fiPassword', 'fiExport', 'fiImport'].every((id) => Boolean(document.getElementById(id))),
        chartW: Math.round(chartSvg?.width || 0),
        chartH: Math.round(chartSvg?.height || 0),
      };
    });

    expect(check.bg).toBe('#f0f0f0');
    expect(check.ink).toBe('#2c2c2c');
    expect(check.navy950).toBe('#292929');
    expect(check.steel600).toBe('#555555');
    expect(check.radiusCard).toBe('14px');
    expect(check.sidebarBg).toBe('rgb(255, 255, 255)');
    expect(check.activeBg).toBe('rgb(234, 240, 255)');
    expect(check.activeColor).toBe('rgb(36, 72, 204)');
    expect(check.faviconHref).toContain('fi-icon-v2.svg');
    expect(check.cloudOpen).toBe(false);
    expect(check.hasCmdSearch).toBe(true);
    expect(check.hasCloudBtn).toBe(true);
    expect(check.authControls).toBe(true);
    expect(check.chartW).toBeGreaterThan(0);
    expect(check.chartH).toBeGreaterThan(0);

    // Cloud toggle opens & closes #fiCloudPanel cleanly (topbar button on desktop, summary on mobile)
    const isMobileVp = (page.viewportSize()?.width || 1440) <= 760;
    const cloudTrigger = isMobileVp ? '#fiCloudPanel > summary' : '#fi622CloudBtn';
    await page.click(cloudTrigger);
    expect(await page.evaluate(() => document.getElementById('fiCloudPanel')?.open)).toBe(true);
    await page.click(cloudTrigger);
    expect(await page.evaluate(() => document.getElementById('fiCloudPanel')?.open)).toBe(false);

    // Topbar command search button & Ctrl+K open collapsed #companyPanel & focus #query
    await openCompanyLookup(page);
    await page.click('#companyToggle');
    await expect(page.locator('#companyPanel')).toBeHidden();
    await page.click('#fi622CmdSearch');
    await expect(page.locator('#companyPanel')).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('query');

    await page.click('#companyToggle');
    await expect(page.locator('#companyPanel')).toBeHidden();
    await page.keyboard.press('Control+k');
    await expect(page.locator('#companyPanel')).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('query');

    // Above-the-fold firstContentTop & table check on statements sub-page
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="statements"]')?.click());
    await page.waitForTimeout(60);
    const deskStmt = await page.evaluate(() => ({
      top: Math.round(document.querySelector('main [data-page]:not([hidden])')?.getBoundingClientRect().top || 999),
      tableCount: document.querySelectorAll('main [data-page]:not([hidden]) .tablewrap table').length,
    }));
    if (!isMobileVp) expect(deskStmt.top).toBeLessThanOrEqual(280);
    expect(deskStmt.tableCount).toBeGreaterThanOrEqual(1);

    expect(jsErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. 6-viewport zero overflow (1440/1024/768/430/390/320px), mobile nav, topbar non-overlap & >=44px targets', async ({ page }) => {
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));

    await page.goto('/', { waitUntil: 'load' });
    await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box', { state: 'attached' });
    await openCompanyLookup(page);
    await page.click('#demo');
    await page.waitForTimeout(80);

    for (const width of [1440, 1024, 768, 430, 390, 320]) {
      const isMobile = width <= 760;
      await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
      await page.waitForTimeout(60);

      for (const target of ['overview', 'statements', 'valuation', 'deep', 'auditRisk', 'research']) {
        await page.evaluate((t) => document.querySelector(`.sidebar .nav-item[data-target="${t}"]`)?.click(), target);
        await page.waitForTimeout(40);
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(ov, `Overflow at ${width}px on ${target}`).toBeLessThanOrEqual(2);
      }

      if (width === 390 || width === 320) {
        await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="statements"]')?.click());
        await expect(page.locator('#fi59SubBar')).toBeVisible();
        const mobChecks = await page.evaluate(() => {
          const firstTop = Math.round(document.querySelector('main [data-page]:not([hidden])')?.getBoundingClientRect().top || 999);
          const links = [...document.querySelectorAll('main [data-page]:not([hidden]) a')].filter((a) => getComputedStyle(a).display !== 'none');
          const minLinkH = links.length ? Math.min(...links.map((a) => Math.round(a.getBoundingClientRect().height))) : 44;
          const tl = document.querySelector('.topbar-left')?.getBoundingClientRect();
          const cs = document.getElementById('fi622CmdSearch')?.getBoundingClientRect();
          const connEl = document.getElementById('conn');
          const cn = connEl?.getBoundingClientRect();
          const connVisible = Boolean(connEl && getComputedStyle(connEl).display !== 'none');
          const topbarNoOverlap = Boolean(tl && cs && tl.right <= cs.left + 1 && (!connVisible || cs.right <= cn.left + 1));
          const subbarVisible = !document.getElementById('fi59SubBar')?.hidden;
          const bottomBtns = document.querySelectorAll('#fi59BottomNav button').length;
          return { firstTop, minLinkH, topbarNoOverlap, subbarVisible, bottomBtns };
        });
        expect(mobChecks.topbarNoOverlap, `Topbar overlap at ${width}px`).toBe(true);
        expect(mobChecks.minLinkH).toBeGreaterThanOrEqual(44);
        expect(mobChecks.subbarVisible).toBe(true);
        expect(mobChecks.bottomBtns).toBe(5);

        if (width === 390) {
          expect(mobChecks.firstTop).toBeLessThanOrEqual(385);
          // Mobile drawer open & Escape close
          await page.click('#fi59DrawerToggle');
          expect(await page.evaluate(() => document.body.classList.contains('fi59-drawer-open'))).toBe(true);
          await page.keyboard.press('Escape');
          expect(await page.evaluate(() => document.body.classList.contains('fi59-drawer-open'))).toBe(false);

          await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="auditRisk"]')?.click());
          await page.waitForTimeout(40);
          const arMinLink = await page.evaluate(() => {
            const det = document.querySelector('#auditRiskPanel details.ar-guide');
            if (det) det.open = true;
            const links = [...document.querySelectorAll('main [data-page]:not([hidden]) a')].filter((a) => {
              const r = a.getBoundingClientRect();
              return getComputedStyle(a).display !== 'none' && r.width > 0;
            });
            return links.length ? Math.min(...links.map((a) => Math.round(a.getBoundingClientRect().height))) : 44;
          });
          expect(arMinLink).toBeGreaterThanOrEqual(44);
        }
      }
    }

    expect(jsErrors).toEqual([]);
  });
});
