import { test, expect } from '@playwright/test';

test.describe('V62.2.1 Hotfix — iOS Home-Screen PWA Icons, Manifest & Mobile Navigation Drawer', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());
  });

  test('1. Unified FI branding, apple-touch-icon (180x180), PWA manifest (192/512) & relative GitHub Pages paths', async ({ page, request }) => {
    const jsErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });

    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box');

    const headMeta = await page.evaluate(() => {
      const q = (sel, attr) => document.querySelector(sel)?.getAttribute(attr) || '';
      return {
        viewport: q('meta[name="viewport"]', 'content'),
        themeColor: q('meta[name="theme-color"]', 'content'),
        appleCapable: q('meta[name="apple-mobile-web-app-capable"]', 'content'),
        mobileCapable: q('meta[name="mobile-web-app-capable"]', 'content'),
        statusBar: q('meta[name="apple-mobile-web-app-status-bar-style"]', 'content'),
        appleTitle: q('meta[name="apple-mobile-web-app-title"]', 'content'),
        manifestHref: q('link[rel="manifest"]', 'href'),
        svgIconHref: q('link[rel="icon"][type="image/svg+xml"]', 'href'),
        pngIconHref: q('link[rel="icon"][type="image/png"]', 'href'),
        appleTouchHref: q('link[rel="apple-touch-icon"]', 'href'),
        appleTouchSizes: q('link[rel="apple-touch-icon"]', 'sizes'),
      };
    });

    expect(headMeta.viewport).toContain('viewport-fit=cover');
    expect(headMeta.themeColor).toBe('#292929');
    expect(headMeta.appleCapable).toBe('yes');
    expect(headMeta.mobileCapable).toBe('yes');
    expect(headMeta.statusBar).toBe('black');
    expect(headMeta.appleTitle).toBe('FI');
    expect(headMeta.manifestHref).toBe('./manifest.webmanifest?v=63.0-brand1');
    expect(headMeta.svgIconHref).toBe('./assets/icons/fi-icon-v2.svg?v=63.0-brand1');
    expect(headMeta.pngIconHref).toBe('./assets/icons/fi-icon-v2-192.png?v=63.0-brand1');
    expect(headMeta.appleTouchHref).toBe('./assets/icons/apple-touch-icon-v2-180.png?v=63.0-brand1');
    expect(headMeta.appleTouchSizes).toBe('180x180');

    // Verify manifest JSON & relative GitHub Pages paths + cache-busting query
    const manifestRes = await request.get('/manifest.webmanifest?v=63.0-brand1');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.name).toBe('FINANCIAL INTELLIGENCE');
    expect(manifest.short_name).toBe('FI');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.display).toBe('standalone');
    expect(manifest.background_color).toBe('#292929');
    expect(manifest.theme_color).toBe('#292929');
    expect(manifest.icons.map((i) => i.sizes)).toEqual(['192x192', '512x512']);
    expect(manifest.icons.every((i) => i.src.startsWith('./assets/icons/') && i.src.includes('?v=63.0-brand1'))).toBe(true);

    // Verify all icon assets load with HTTP 200 and exact natural dimensions
    const dims = await page.evaluate(async () => {
      const loadImg = (src) => new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          const sample = (x, y) => Array.from(ctx.getImageData(
            Math.floor(x * canvas.width / 512), Math.floor(y * canvas.height / 512), 1, 1).data);
          resolve({ w: img.naturalWidth, h: img.naturalHeight,
            outer: sample(40, 256), tile: sample(128, 256),
            monogram: sample(180, 210), lowerBar: sample(265, 310),
            gap: sample(220, 310), bottom: sample(256, 375) });
        };
        img.onerror = () => reject(new Error('Failed image: ' + src));
        img.src = src;
      });
      const i180 = await loadImg('./assets/icons/apple-touch-icon-v2-180.png?v=63.0-brand1');
      const i192 = await loadImg('./assets/icons/fi-icon-v2-192.png?v=63.0-brand1');
      const i512 = await loadImg('./assets/icons/fi-icon-v2-512.png?v=63.0-brand1');
      const svgRes = await fetch('./assets/icons/fi-icon-v2.svg?v=63.0-brand1');
      const svgText = await svgRes.text();
      return { i180, i192, i512, svgStatus: svgRes.status, hasPalette: svgText.includes('#292929') && svgText.includes('#e6e6e6') && !svgText.includes('#43877c') };
    });

    expect(dims.i180).toMatchObject({ w: 180, h: 180,
      outer: [41,41,41,255], tile: [230,230,230,255],
      monogram: [41,41,41,255], lowerBar: [41,41,41,255],
      gap: [230,230,230,255], bottom: [230,230,230,255] });
    expect(dims.i192).toMatchObject({ w: 192, h: 192,
      outer: [41,41,41,255], tile: [230,230,230,255],
      monogram: [41,41,41,255], lowerBar: [41,41,41,255],
      gap: [230,230,230,255], bottom: [230,230,230,255] });
    expect(dims.i512).toMatchObject({ w: 512, h: 512,
      outer: [41,41,41,255], tile: [230,230,230,255],
      monogram: [41,41,41,255], lowerBar: [41,41,41,255],
      gap: [230,230,230,255], bottom: [230,230,230,255] });
    expect(dims.svgStatus).toBe(200);
    expect(dims.hasPalette).toBe(true);
    expect(jsErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. Mobile navigation drawer renders full width (>=240px) across 430/390/320px, switches pages & closes cleanly in standalone mode', async ({ page }) => {
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));

    await page.addInitScript(() => {
      Object.defineProperty(window.navigator, 'standalone', { get: () => true, configurable: true });
    });

    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box');

    for (const width of [430, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.locator('#fi59DrawerToggle')).toBeVisible();

      // Open drawer via topbar toggle and wait for slide-in transition
      await page.click('#fi59DrawerToggle');
      await expect.poll(
        () => page.evaluate(() => Math.round(document.querySelector('.sidebar')?.getBoundingClientRect().left ?? -999)),
        { timeout: 3000 }
      ).toBeGreaterThanOrEqual(-1);

      const openMetrics = await page.evaluate(() => {
        const sb = document.querySelector('.sidebar')?.getBoundingClientRect();
        const closeBtn = document.getElementById('fi6221DrawerClose')?.getBoundingClientRect();
        const navBtns = [...document.querySelectorAll('.sidebar .nav-item')];
        const minNavW = Math.min(...navBtns.map((b) => Math.round(b.getBoundingClientRect().width)));
        const minNavH = Math.min(...navBtns.map((b) => Math.round(b.getBoundingClientRect().height)));
        return {
          drawerOpen: document.body.classList.contains('fi59-drawer-open'),
          bodyOverflow: getComputedStyle(document.body).overflow,
          sidebarW: Math.round(sb?.width || 0),
          sidebarLeft: Math.round(sb?.left ?? -999),
          closeW: Math.round(closeBtn?.width || 0),
          closeH: Math.round(closeBtn?.height || 0),
          navCount: navBtns.length,
          minNavW,
          minNavH,
        };
      });

      expect(openMetrics.drawerOpen, `Drawer open at ${width}px`).toBe(true);
      expect(openMetrics.bodyOverflow).toBe('hidden');
      expect(openMetrics.sidebarW, `Sidebar width at ${width}px`).toBeGreaterThanOrEqual(240);
      expect(openMetrics.sidebarLeft).toBeGreaterThanOrEqual(-1);
      expect(openMetrics.closeW).toBeGreaterThanOrEqual(44);
      expect(openMetrics.closeH).toBeGreaterThanOrEqual(44);
      expect(openMetrics.navCount).toBe(14);
      expect(openMetrics.minNavW).toBeGreaterThanOrEqual(200);
      expect(openMetrics.minNavH).toBeGreaterThanOrEqual(44);

      // Clicking a nav item inside drawer navigates & closes drawer
      await page.click('.sidebar .nav-item[data-target="valuation"]');
      await expect.poll(
        () => page.evaluate(() => document.body.classList.contains('fi59-drawer-open')),
        { timeout: 2000 }
      ).toBe(false);
      await expect(page.locator('#valPanel')).toBeVisible();

      // Re-open via bottom Menu button and close via #fi6221DrawerClose
      await page.click('#fi59BottomNav button[data-fi59tab="menu"]');
      await expect.poll(
        () => page.evaluate(() => Math.round(document.querySelector('.sidebar')?.getBoundingClientRect().left ?? -999)),
        { timeout: 3000 }
      ).toBeGreaterThanOrEqual(-1);
      expect(await page.evaluate(() => document.body.classList.contains('fi59-drawer-open'))).toBe(true);
      await page.click('#fi6221DrawerClose');
      await expect.poll(
        () => page.evaluate(() => document.body.classList.contains('fi59-drawer-open')),
        { timeout: 2000 }
      ).toBe(false);
    }

    expect(jsErrors).toEqual([]);
  });
});
