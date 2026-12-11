import { test, expect } from '@playwright/test';

async function openTerminal(page) {
  await page.route('**/*.supabase.co/**', (route) => route.abort());
  await page.goto('/index.html', { waitUntil: 'networkidle' });
  await page.waitForSelector('.sidebar .fi59-group');
}

test.describe('V59.0 Premium Financial Research Terminal UI/UX', () => {
  test('Design tokens, 7-group navigation (14 pages preserved), unified KPI header, and provenance badges', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    await openTerminal(page);

    const ui = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      const groups = [...document.querySelectorAll('.sidebar .fi59-group')];
      const navItems = [...document.querySelectorAll('.sidebar .nav-item[data-target]')];
      const kpis = [...document.querySelectorAll('#fi59HeaderKpis .fi59-kpi-box')];
      return {
        navy: cs.getPropertyValue('--fi-navy-950').trim().toLowerCase(),
        steel: cs.getPropertyValue('--fi-steel-600').trim().toLowerCase(),
        sage: cs.getPropertyValue('--fi-sage-600').trim().toLowerCase(),
        cloud: cs.getPropertyValue('--fi-cloud-50').trim().toLowerCase(),
        durBase: cs.getPropertyValue('--fi-dur-base').trim(),
        fontSans: cs.getPropertyValue('--fi-font-sans').trim(),
        groupCount: groups.length,
        navCount: navItems.length,
        kpiCount: kpis.length,
        syncText: document.getElementById('fi59SyncBadge')?.textContent?.trim() || '',
        legendCount: document.querySelectorAll('.fi59-legend-row .fi59-pill').length,
      };
    });

    expect(ui.navy).toBe('#292929');
    expect(ui.steel).toBe('#555555');
    expect(ui.sage).toBe('#43877c');
    expect(ui.cloud).toBe('#f0f0f0');
    expect(ui.durBase).toBe('210ms');
    expect(ui.fontSans).toContain('Pretendard');
    expect(ui.fontSans).toContain('Inter');
    expect(ui.groupCount).toBe(7);
    expect(ui.navCount).toBe(14);
    expect(ui.kpiCount).toBe(4);
    expect(ui.syncText).toContain('로컬');
    expect(ui.legendCount).toBe(3);
    expect(errors).toEqual([]);
  });

  test('State preservation across page switches, DCF waterfall, sensitivity heatmap, and research progress bar', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    await openTerminal(page);

    // 1. Go to valuation, enter custom growth assumption, run DCF
    await page.evaluate(() => {
      document.querySelector('button.nav-item[data-target="valuation"]')?.click();
      document.getElementById('val_growth').value = '12.5';
      document.getElementById('valCalc')?.click();
    });
    await expect(page.locator('#fiPreviewValCharts [data-fi-preview-bridge] svg')).toBeVisible();

    // Verify DCF waterfall & sensitivity heatmap rendered cleanly without altering numeric text
    const valVisuals = await page.evaluate(() => {
      const wfRows = document.querySelectorAll('#fi59ValWaterfall .fi59-wf-row').length;
      const hmCells = document.querySelectorAll('#valSensitivity td.fi59-hm-high, #valSensitivity td.fi59-hm-up, #valSensitivity td.fi59-hm-down, #valSensitivity td.fi59-hm-low').length;
      const center = document.querySelector('#valSensitivity td.center')?.textContent?.trim() || '';
      return { wfRows, hmCells, center };
    });
    expect(valVisuals.wfRows).toBeGreaterThanOrEqual(3);
    expect(valVisuals.hmCells).toBeGreaterThan(0);
    expect(valVisuals.center).not.toBe('');

    // 2. Switch to research -> capture project -> switch to statements -> return to valuation
    await page.evaluate(() => {
      document.querySelector('button.nav-item[data-target="research"]')?.click();
      document.getElementById('f13Capture')?.click();
    });
    await expect(page.locator('#fi59ResearchProgress .fi59-step.done').first()).toBeVisible();

    await page.evaluate(() => {
      document.querySelector('button.nav-item[data-target="statements"]')?.click();
      document.querySelector('button.nav-item[data-target="valuation"]')?.click();
    });

    // Verify input value & calculated DCF output are preserved after round-trip page switch
    const preserved = await page.evaluate(() => ({
      growth: document.getElementById('val_growth')?.value,
      outputHidden: document.getElementById('valOutput')?.hidden,
      wfPresent: !!document.getElementById('fi59ValWaterfall'),
    }));
    expect(preserved.growth).toBe('12.5');
    expect(preserved.outputHidden).toBe(false);
    expect(preserved.wfPresent).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Responsive multi-viewport check (1440, 1024, 430, 390, 320px), mobile touch targets >= 44px, and reduced-motion', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

    await openTerminal(page);

    for (const width of [1440, 1024, 430, 390, 320]) {
      const isMobile = width <= 760;
      await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
      await page.waitForTimeout(80);

      // Navigate across representative pages & verify zero horizontal overflow
      for (const target of ['overview', 'statements', 'valuation', 'auditRisk', 'research']) {
        await page.evaluate((t) => document.querySelector(`button.nav-item[data-target="${t}"]`)?.click(), target);
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(ov, `Overflow at ${width}px on ${target}`).toBeLessThanOrEqual(2);
      }

      if (isMobile) {
        // Mobile app navigation & touch target >= 44px checks
        const mobileChecks = await page.evaluate(() => {
          const bottomBtns = [...document.querySelectorAll('#fi59BottomNav button')];
          const drawerBtn = document.getElementById('fi59DrawerToggle');
          const subBarVisible = !document.getElementById('fi59SubBar')?.hidden;
          const minBottomH = Math.min(...bottomBtns.map((b) => Math.round(b.getBoundingClientRect().height)));
          const drawerRect = drawerBtn?.getBoundingClientRect();
          // Open drawer and measure nav-item touch height
          drawerBtn?.click();
          const navHeights = [...document.querySelectorAll('.sidebar .nav-item')].map((b) => Math.round(b.getBoundingClientRect().height));
          const drawerOpen = document.body.classList.contains('fi59-drawer-open');
          drawerBtn?.click();
          return {
            bottomCount: bottomBtns.length,
            minBottomH,
            drawerH: Math.round(drawerRect?.height || 0),
            drawerW: Math.round(drawerRect?.width || 0),
            minNavH: Math.min(...navHeights),
            drawerOpen,
            subBarVisible,
          };
        });
        expect(mobileChecks.bottomCount).toBe(5);
        expect(mobileChecks.minBottomH).toBeGreaterThanOrEqual(44);
        expect(mobileChecks.drawerH).toBeGreaterThanOrEqual(44);
        expect(mobileChecks.drawerW).toBeGreaterThanOrEqual(44);
        expect(mobileChecks.minNavH).toBeGreaterThanOrEqual(44);
        expect(mobileChecks.drawerOpen).toBe(true);
      }
    }

    // Reduced-motion compliance check
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reducedDuration = await page.evaluate(() => {
      const btn = document.querySelector('button.primary');
      return getComputedStyle(btn).transitionDuration;
    });
    expect(reducedDuration === '0.01ms' || reducedDuration === '0s' || parseFloat(reducedDuration) <= 0.001).toBe(true);
    expect(errors).toEqual([]);
  });
});
