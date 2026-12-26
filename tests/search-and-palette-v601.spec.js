import { openCompanyLookup } from './helpers/company-lookup.mjs';
import { test, expect } from '@playwright/test';

async function openApp(page) {
  await page.route('**/*.supabase.co/**', (route) => route.abort());
  await page.goto('/index.html', { waitUntil: 'networkidle' });
}

test.describe('V60.1 V58 Palette Restoration, Optimized Company Search & Transitions', () => {
  test('1. Restores V58 charcoal/neutral palette while preserving V59 7-group layout and Apple-inspired transitions', async ({ page }) => {
    await openApp(page);

    // Network inactivity can precede the deferred workspace initialization.
    await page.waitForFunction(() => typeof window.fi61Perf?.flushAll === 'function');
    const style = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const sidebar = getComputedStyle(document.querySelector('.sidebar'));
      const activeNav = getComputedStyle(document.querySelector('.sidebar .nav-item[aria-current="page"]'));
      return {
        bg: root.getPropertyValue('--bg').trim().toLowerCase(),
        line: root.getPropertyValue('--line').trim().toLowerCase(),
        ink: root.getPropertyValue('--ink').trim().toLowerCase(),
        navy: root.getPropertyValue('--fi-navy-950').trim().toLowerCase(),
        accent: root.getPropertyValue('--fi-steel-600').trim().toLowerCase(),
        durFast: root.getPropertyValue('--fi-dur-fast').trim(),
        durBase: root.getPropertyValue('--fi-dur-base').trim(),
        ease: root.getPropertyValue('--fi-ease').trim(),
        sidebarBg: sidebar.backgroundColor,
        activeBg: activeNav.backgroundColor,
        groupCount: document.querySelectorAll('.sidebar .fi59-group').length,
        navCount: document.querySelectorAll('.sidebar .nav-item[data-target]').length,
      };
    });

    expect(style.bg).toBe('#f0f0f0');
    expect(style.line).toBe('#dcdcdc');
    expect(style.ink).toBe('#2c2c2c');
    expect(style.navy).toBe('#292929');
    expect(style.accent).toBe('#555555');
    expect(style.durFast).toBe('170ms');
    expect(style.durBase).toBe('210ms');
    expect(style.ease).toContain('cubic-bezier');
    expect(style.sidebarBg).toBe('rgb(255, 255, 255)');
    expect(style.activeBg).toBe('rgb(234, 240, 255)');
    expect(style.groupCount).toBe(7);
    expect(style.navCount).toBe(14);
  });

  test('2. Exact-match ranking, <100ms cached search, debounce, stale-response protection & separation from financial loading', async ({ page }) => {
    let searchCalls = 0;
    let financialCalls = 0;

    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.route('**/api/financials**', (route) => {
      financialCalls++;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: '000', list: [] }) });
    });
    await page.route('**/api/search**', async (route) => {
      searchCalls++;
      const url = new URL(route.request().url());
      const q = url.searchParams.get('q') || '';
      if (q === '느린검색') {
        await new Promise((r) => setTimeout(r, 260));
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ list: [{ code: '99999999', stock: '999999', name: '느린구식기업' }] }),
        });
      }
      if (q === '빠른검색') {
        await new Promise((r) => setTimeout(r, 30));
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ list: [{ code: '11111111', stock: '111111', name: '빠른최신기업' }] }),
        });
      }
      await new Promise((r) => setTimeout(r, 120));
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          list: [
            { code: '00126381', stock: '005935', name: '삼성전자우' },
            { code: '00126382', stock: '009150', name: '삼성전기' },
            { code: '00126380', stock: '005930', name: '삼성전자' },
          ],
        }),
      });
    });

    await page.goto('/index.html', { waitUntil: 'networkidle' });
    await page.evaluate(() => { ready = true; });

    // A. First remote search -> exact match '삼성전자' must rank #1 ahead of '삼성전자우'
    await openCompanyLookup(page);
    await page.fill('#query', '삼성전자');
    await page.click('#searchBtn');
    await expect(page.locator('#results button').first()).toHaveText('삼성전자 · 005930');
    const callsAfterFirst = searchCalls;
    expect(callsAfterFirst).toBe(1);

    // B. Cached repeat search -> 0 additional API calls and < 100ms
    const cachedMetrics = await page.evaluate(async () => {
      const t0 = performance.now();
      await window.fi601Search.search('삼성전자', { remote: true });
      const elapsed = performance.now() - t0;
      return { elapsed, stats: window.fi601Search.stats() };
    });
    expect(searchCalls).toBe(callsAfterFirst);
    expect(cachedMetrics.stats.source).toBe('cache');
    expect(cachedMetrics.elapsed).toBeLessThan(100);

    // C. Selecting a search result updates #chosen but NEVER triggers /api/financials
    await page.locator('#results button').first().click();
    await expect(page.locator('#chosen')).toHaveValue('삼성전자 (005930)');
    expect(financialCalls).toBe(0);

    // D. Exact stock code ranking from local cache (< 100ms, 0 remote calls)
    const stockRank = await page.evaluate(async () => {
      const t0 = performance.now();
      const hits = await window.fi601Search.search('005935', { remote: false });
      return { elapsed: performance.now() - t0, first: hits[0]?.name, stock: hits[0]?.stock };
    });
    expect(stockRank.first).toBe('삼성전자우');
    expect(stockRank.stock).toBe('005935');
    expect(stockRank.elapsed).toBeLessThan(100);

    // E. Stale-response protection: slow earlier search MUST NOT overwrite faster newer search
    await page.evaluate(() => {
      window.fi601Search.search('느린검색', { remote: true });
      setTimeout(() => window.fi601Search.search('빠른검색', { remote: true }), 20);
    });
    await expect(page.locator('#results button').first()).toHaveText('빠른최신기업 · 111111');
    // Wait until slow response finishes and verify it did NOT overwrite results
    await page.waitForTimeout(320);
    await expect(page.locator('#results button').first()).toHaveText('빠른최신기업 · 111111');
  });
});
