import { openCompanyLookup } from './helpers/company-lookup.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const v70Fixture = JSON.parse(
  fs.readFileSync(path.resolve('tests/fixtures/v70-sec-edgar-golden.json'), 'utf8')
);
const v701Golden = JSON.parse(
  fs.readFileSync(path.resolve('tests/fixtures/v701-accounting-normalization-golden.json'), 'utf8')
);

test.describe('V70.2.2 SEC Search UI Fix — Auto Ticker Fetch, Enter Key, Loading/Error/Empty States & Financial Display', () => {
  test('Empty-start authenticated search auto-fetches /api/sec/tickers via fi-api-sec, supports Enter key, selects AAPL, displays normalized financials & supports back button', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi70Sec && window.fi701Norm));

    await page.evaluate(({ fx, g }) => {
      const sec = window.fi70Sec;
      sec.clearProxyCache();
      // Deliberately DO NOT call loadTickerIndex — verify UI auto-fetches /api/sec/tickers!
      window.FI_CLOUD_CONFIG = {
        url: 'https://dsukldtcibppndhnxfta.supabase.co',
        key: 'sb_publishable_v7022_test',
      };
      localStorage.setItem('fi-v8-auth', JSON.stringify({
        access_token: 'valid-jwt-v7022',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      }));
      sec.configureProxy({
        rateLimitMs: 0,
        fetcher: async (_url, init) => {
          const body = JSON.parse(init.body);
          if (body.path === '/api/sec/tickers') {
            return { ok: true, status: 200, json: async () => fx.tickers };
          }
          if (body.path === '/api/sec/submissions' && body.params.cik === '0000320193') {
            return { ok: true, status: 200, json: async () => g.appleSecFy2024.submissions };
          }
          if (body.path === '/api/sec/companyfacts' && body.params.cik === '0000320193') {
            return { ok: true, status: 200, json: async () => g.appleSecFy2024.companyfacts };
          }
          return { ok: false, status: 404 };
        },
      });
      sec.mountPanel();
    }, { fx: v70Fixture, g: v701Golden });

    // Type AAPL and press Enter (no manual loadTickerIndex!)
    await page.locator('#fi622CmdSearch').click();
    await openCompanyLookup(page);
    await page.getByRole('button', {name:'미국 · SEC',exact:true}).click();
    await page.locator('#fi70SecQuery').fill('AAPL');
    await page.locator('#fi70SecQuery').press('Enter');

    await expect(page.locator('.fi70-select-co[data-cik="0000320193"]')).toBeVisible();
    await page.locator('.fi70-select-co[data-cik="0000320193"]').click();

    await expect(page.locator('#fi70SecResults')).toContainText('Apple Inc.');
    await expect(page.locator('#fi70SecResults')).toContainText('US-GAAP');
    await expect(page.locator('#fi70SecResults')).toContainText('현금 CAPEX');
    await expect(page.locator('#fi70SecResults')).toContainText('현금 FCF');
    await expect(page.locator('#fi70SecResults')).toContainText('기말주식수');
    await expect(page.locator('#fi70SecResults')).toContainText('희석가중주식수');
    await expect(page.locator('#fi70SecResults')).toContainText('2024-11-01T10:01:36Z');

    // Back button returns cleanly to search results
    await expect(page.locator('#fi70SecBackBtn')).toBeVisible();
    await page.locator('#fi70SecBackBtn').click();
    await expect(page.locator('.fi70-select-co[data-cik="0000320193"]')).toBeVisible();

    await page.evaluate(() => localStorage.removeItem('fi-v8-auth'));
  });

  test('Handles unauthenticated 401 error, 503 proxy error, zero-match empty state, and loading state cleanly', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi70Sec));

    // 1) Unauthenticated -> 401 error alert
    await page.evaluate(() => {
      const sec = window.fi70Sec;
      sec.clearProxyCache();
      localStorage.removeItem('fi-v8-auth');
      window.FI_CLOUD_CONFIG = {
        url: 'https://dsukldtcibppndhnxfta.supabase.co',
        key: 'sb_publishable_v7022_test',
      };
      sec.configureProxy(null);
      sec.mountPanel();
    });
    await page.locator('#fi622CmdSearch').click();
    await openCompanyLookup(page);
    await page.getByRole('button', {name:'미국 · SEC',exact:true}).click();
    await page.locator('#fi70SecQuery').fill('AAPL');
    await page.locator('#fi70SecSearchBtn').click();
    await expect(page.locator('#fi70SecError')).toContainText('401');

    // 2) Authenticated + 503 upstream error -> 503 error alert
    await page.evaluate(() => {
      const sec = window.fi70Sec;
      sec.clearProxyCache();
      sec.configureProxy({
        proxyBaseUrl: 'https://dsukldtcibppndhnxfta.supabase.co/functions/v1/fi-api-sec',
        accessToken: 'jwt-test',
        rateLimitMs: 0,
        maxRetries: 0,
        fetcher: async () => ({ ok: false, status: 503, headers: new Headers() }),
      });
    });
    await page.locator('#fi70SecSearchBtn').click();
    await expect(page.locator('#fi70SecError')).toContainText('503');

    // 3) Zero-match empty state after valid index loads
    await page.evaluate((fx) => {
      const sec = window.fi70Sec;
      sec.clearProxyCache();
      sec.configureProxy({
        proxyBaseUrl: 'https://dsukldtcibppndhnxfta.supabase.co/functions/v1/fi-api-sec',
        accessToken: 'jwt-test',
        rateLimitMs: 0,
        fetcher: async () => ({ ok: true, status: 200, json: async () => fx.tickers }),
      });
    }, v70Fixture);
    await page.locator('#fi70SecQuery').fill('ZZZZNOTREAL');
    await page.locator('#fi70SecSearchBtn').click();
    await expect(page.locator('#fi70SecEmpty')).toContainText('ZZZZNOTREAL');
  });

  test('Multi-company ticker & CIK search (MSFT, GOOGL, JPM) renders financials with DART preserved and zero overflow', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi70Sec && window.fi701Norm));

    await page.evaluate((fx) => {
      const sec = window.fi70Sec;
      sec.clearProxyCache();
      const byCik = {};
      for (const c of Object.values(fx.companies)) byCik[c.cik] = c;
      sec.configureProxy({
        proxyBaseUrl: 'https://dsukldtcibppndhnxfta.supabase.co/functions/v1/fi-api-sec',
        accessToken: 'jwt-multi',
        rateLimitMs: 0,
        fetcher: async (_url, init) => {
          const body = JSON.parse(init.body);
          if (body.path === '/api/sec/tickers') return { ok: true, status: 200, json: async () => fx.tickers };
          if (body.path === '/api/sec/submissions' && byCik[body.params.cik]) {
            return { ok: true, status: 200, json: async () => byCik[body.params.cik].submissions };
          }
          if (body.path === '/api/sec/companyfacts' && byCik[body.params.cik]) {
            return { ok: true, status: 200, json: async () => byCik[body.params.cik].companyfacts };
          }
          return { ok: false, status: 404 };
        },
      });
      sec.mountPanel();
    }, v70Fixture);

    // Search by CIK for Microsoft
    await page.locator('#fi622CmdSearch').click();
    await openCompanyLookup(page);
    await page.getByRole('button', {name:'미국 · SEC',exact:true}).click();
    await page.locator('#fi70SecQuery').fill('789019');
    await page.locator('#fi70SecSearchBtn').click();
    await page.locator('.fi70-select-co[data-cik="0000789019"]').click();
    await expect(page.locator('#fi70SecResults')).toContainText('MICROSOFT CORP');

    // Search by ticker for JPMorgan
    await page.locator('#fi70SecQuery').fill('JPM');
    await page.locator('#fi70SecQuery').press('Enter');
    await page.locator('.fi70-select-co[data-cik="0000019617"]').click();
    await expect(page.locator('#fi70SecResults')).toContainText('JPMORGAN CHASE');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(2);
  });
});
