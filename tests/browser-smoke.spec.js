import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test.describe('PC & Mobile Browser Smoke, Layout & Safety Checks', () => {
  test('All 14 pages and research sub-tabs render with zero JS errors and zero horizontal overflow', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];
    let supabaseRequests = 0;

    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    await page.route('**/*.supabase.co/**', (route) => {
      supabaseRequests++;
      return route.abort();
    });

    await page.goto('/index.html', { waitUntil: 'networkidle' });
    await expect(page).toHaveTitle('FINANCIAL INTELLIGENCE · V72.1.1');

    // Navigate through all 14 top-level pages
    const targets = await page.evaluate(() =>
      [...document.querySelectorAll('button.nav-item[data-target]')].map((b) => b.dataset.target)
    );
    expect(targets.length).toBe(14);

    const overflows = [];
    for (const target of targets) {
      await page.evaluate((k) => {
        document.querySelector(`button.nav-item[data-target="${k}"]`)?.click();
      }, target);

      const dims = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }));
      if (dims.scrollW > dims.clientW + 2) {
        overflows.push({ target, ...dims });
      }
    }

    // Navigate through all research sub-tabs
    await page.evaluate(() => {
      document.querySelector('button.nav-item[data-target="research"]')?.click();
    });
    const subTabs = await page.evaluate(() =>
      [...document.querySelectorAll('#fi13Panel [data-f13tab]')].map((b) => b.dataset.f13tab)
    );
    expect(subTabs.length).toBeGreaterThanOrEqual(10);

    for (const tab of subTabs) {
      await page.evaluate((k) => {
        document.querySelector(`#fi13Panel [data-f13tab="${k}"]`)?.click();
      }, tab);
    }

    // Verify local-mode isolation (no production Supabase calls)
    expect(supabaseRequests).toBe(0);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(overflows).toEqual([]);
  });

  test('cloud-config.js only exposes publishable/anon key and never service_role', async () => {
    const cfgPath = path.resolve(__dirname, '..', 'cloud-config.js');
    const content = fs.readFileSync(cfgPath, 'utf-8');
    expect(content).toContain('window.FI_CLOUD_CONFIG');
    expect(content).not.toMatch(/service_role|sb_secret_/i);
    expect(content).toMatch(/sb_publishable_|anon/);
  });
});
