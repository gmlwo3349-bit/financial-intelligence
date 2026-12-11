import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';

test('V72.2 local preview uses original FI UI and stays isolated', async ({ page, request }) => {
  const child = spawn(process.execPath, ['scripts/preview-v722.mjs'], {
    env: { ...process.env, FI_PREVIEW_PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const url = await new Promise((resolve, reject) => {
      let stdout = '';
      const timer = setTimeout(() => reject(new Error('Preview server did not start')), 10000);
      child.stdout.on('data', chunk => {
        stdout += chunk.toString();
        const match = stdout.match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) { clearTimeout(timer); resolve(match[0]); }
      });
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Preview exited: ' + code)); });
    });
    const response = await request.get(url + '/');
    expect(response.ok()).toBeTruthy();
    expect(response.headers()['content-security-policy']).toContain("connect-src 'self'");
    expect(await response.text()).toContain('id="fiV722PreviewTheme"');
    expect(await (await request.get(url + '/cloud-config.js')).text()).toBe('/* Cloud disabled in local preview. */');
    expect((await request.post(url + '/api/test')).status()).toBe(405);
    expect((await request.get(url + '/AGENTS.md')).status()).toBe(404);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url, {waitUntil: 'load'});
    await expect(page.locator('#fi59HeaderKpis .fi59-kpi-box')).toHaveCount(4);
    expect(await page.locator('.sidebar').evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(24, 24, 27)');
    await expect(page.locator('#source')).toContainText('가상');
    await expect(page.locator('#fi622CmdSearch')).toBeVisible();
    await page.locator('#fi622CmdSearch').click();
    const kr = page.getByRole('button', {name:'국내 · DART',exact:true});
    const us = page.getByRole('button', {name:'미국 · SEC',exact:true});
    await expect(kr).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#query')).toBeVisible();
    await expect(page.locator('#fi70SecQuery')).toBeHidden();
    await us.click();
    await expect(page.locator('#companyPanel #fi70SecQuery')).toBeVisible();
    await expect(page.locator('#query')).toBeHidden();
    await page.locator('#fi70SecQuery').fill('AAPL');
    await page.keyboard.press('Control+k');
    await expect(page.locator('#fi70SecQuery')).toBeFocused();
    await kr.click();
    await expect(page.locator('#query')).toBeVisible();
    await us.click();
    await expect(page.locator('#fi70SecQuery')).toHaveValue('AAPL');
    await kr.click();
    await page.locator('#demo').click();
    await expect(page.locator('#ovStructure .ov-stack')).toHaveAttribute('data-fi-preview-chart', 'donut');
    await expect(page.locator('#ovCharts svg').first()).toBeVisible();
    expect(await page.locator('#ovStructure .ov-stack').getAttribute('aria-label')).toMatch(/부채 .*%, 자본 .*%/);
    for (const target of ['overview', 'statements', 'valuation', 'auditRisk', 'research', 'report', 'compare', 'peers']) {
      await page.evaluate(t => document.querySelector('.sidebar .nav-item[data-target="' + t + '"]').click(), target);
      await expect(page.locator('.sidebar .nav-item[data-target="' + target + '"]')).toHaveAttribute('aria-current', 'page');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), target).toBeLessThanOrEqual(2);
    }
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="auditRisk"]').click());
    await expect(page.locator('#arSummary > [data-fi-preview-audit]')).toHaveCount(3);
    expect(errors).toEqual([]);
  } finally {
    child.kill();
  }
});
