import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';

const build = async page => {
  await page.evaluate(() => document.querySelector('.sidebar [data-target="report"]').click());
  await page.locator('#fi747Build').click();
};
test.beforeEach(async ({ page }) => {
  await page.context().route('**/*', route => route.request().url().startsWith('http://127.0.0.1:') ? route.continue() : route.abort());
  await page.goto('/');
  await page.evaluate(() => document.querySelector('#demo').click());
});

test('V74.7 report, Markdown and print share the same statements, DCF and evidence', async ({ page, browserName }) => {
  await page.evaluate(() => {
    for (const s of ['[data-target=peers]', '#peerSample', '[data-target=valuation]', '#valScenario', '#valCalc', '#scSave']) {
      document.querySelector(s).click();
    }
    window.original747 = valResult;
    const open = window.open;
    window.open = (...args) => {
      const w = open(...args);
      w.print = () => { w.didPrint = true; };
      return w;
    };
  });
  await build(page);
  const paper = page.locator('.fi747-paper');
  await expect(paper).toContainText('가상 샘플 · 실측 아님');
  await expect(paper).toContainText('자산 − 부채 − 자본 = 0 KRW');
  await expect(paper).toContainText('118.52%');
  // 9% × 75% + 4% × .75 × 25% = 7.5%. 189 × .75 + 50.4 − 75.6 − 6 = 110.55.
  await expect(paper).toContainText('WACC 7.50%');
  await expect(paper.locator('table[aria-label^="DCF"] tbody tr').first().locator('td').nth(6)).toHaveText('110.55');
  await expect(paper).toContainText('가상 비교집단 별도 예시');
  await expect(paper).toContainText('ifrs-full_Revenue');
  await expect(paper.locator('table[aria-label="저장 시나리오"] tbody tr')).toHaveCount(1);
  const cells = await page.locator('#valSensitivity td').allTextContents();
  expect(cells).toHaveLength(25);
  expect(await paper.locator('table[aria-label^="민감도"] td').allTextContents()).toEqual(cells);
  expect(await page.evaluate(() => valResult === window.original747)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const download = page.waitForEvent('download');
  await page.locator('#fi747Markdown').click();
  const md = await fs.readFile(await (await download).path(), 'utf8');
  const checksum = await paper.locator('footer').textContent();
  expect(checksum).toMatch(/[0-9a-f]{64}$/);
  expect(md).toContain(checksum);
  const plain = md.replace(/\\(.)/g, '$1').replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&');
  for (const row of await paper.locator('tr').evaluateAll(rows => rows.map(r => [...r.cells].map(c => c.textContent)))) {
    expect(plain).toContain('| ' + row.join(' | ') + ' |');
  }
  const popup = page.waitForEvent('popup');
  await page.locator('#fi747Print').click();
  const tab = await popup;
  await tab.waitForFunction(() => window.didPrint);
  expect(await tab.locator('article').textContent()).toBe(await paper.textContent());
  if (browserName === 'chromium' && !test.info().project.use.isMobile) {
    const pdf = await tab.pdf({ preferCSSPageSize: true, printBackground: true });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length).toBeGreaterThan(1);
  }
  await tab.close();
  await page.evaluate(() => document.querySelector('#val_growth').dispatchEvent(new Event('input', { bubbles:true })));
  await expect(page.locator('#fi747Print')).toBeDisabled();
  await expect(paper).toHaveCount(0);
});

test('V74.7 binds industry input and source links to the filing and excludes a changed receipt', async ({ page }) => {
  await page.evaluate(() => {
    const rows = data.map(r => ({ ...r, corp_code: '00001001', rcept_no: '20260320000101' }));
    show(rows, { ...info, name: '합성 검산', code: '00001001', source: 'Open DART 실데이터' });
    document.querySelector('[data-target=peers]').click();
  });
  await page.waitForSelector('#fi69IndustryPanel');
  await page.evaluate(() => {
    const target = { name: info.name, code: info.code, fiscalYear: 2025, fiscalEndDate: '2025-12-31',
      currency: 'KRW', accountingStandard: 'K-IFRS', fs: 'CFS', filingReceipt: data[0].rcept_no,
      source: info.source, metrics: { ebitMarginPct: 15 }, multiples: {} };
    const peers = [12, 18].map((value, i) => ({ ...target, name: '합성피어' + i, code: '0000200' + i,
      filingReceipt: '2026032000020' + i, metrics: { ebitMarginPct: value } }));
    window.fi69Industry.setTerminalState({ sector: 'SEMICONDUCTOR', target, peers });
  });
  await build(page);
  const paper = page.locator('.fi747-paper');
  await expect(paper).toContainText('V69.1 사용자 입력');
  await expect(paper.locator('a').first()).toHaveAttribute('href', /rcpNo=20260320000101$/);
  await expect(paper.locator('table[aria-label^="Peer"] tbody tr').filter({ hasText:'영업이익률' }).first().locator('td').nth(1)).toHaveText('15.00%');
  await page.evaluate(() => show(data.map(x => ({ ...x, rcept_no: '20260320000999' })), { ...info }));
  await build(page);
  await expect(paper).toContainText('동일 공시 기준의 피어·업종 분석 없음');
  await expect(paper).not.toContainText('합성피어');
});

test('V74.7 rejects mixed periods and preserves blanks, zero and stale isolation', async ({ page }) => {
  await page.evaluate(() => {
    const rows = structuredClone(data);
    rows.find(r => r.account_id === 'ifrs-full_Revenue').frmtrm_amount = '';
    rows.find(r => r.account_id === 'dart_OperatingIncomeLoss').thstrm_amount = '0';
    show(rows, { ...info, name: '<b>합성 | 검증</b>' });
  });
  await build(page);
  const paper = page.locator('.fi747-paper');
  await expect(paper.locator('h2')).toContainText('<b>합성 | 검증</b>');
  await expect(paper.locator('h2 b')).toHaveCount(0);
  const rows = paper.locator('table').first().locator('tbody tr');
  await expect(rows.nth(0).locator('td').first()).toHaveText('—');
  await expect(rows.nth(1).locator('td').nth(1)).toHaveText('0');
  await expect(paper).toContainText('미산출 또는 조건 변경');
  await page.evaluate(() => { data[0].bsns_year = '2024'; });
  await page.locator('#fi747Markdown').click();
  await expect(page.locator('#fi747Print')).toBeDisabled();
  await build(page);
  await expect(page.locator('#fi747Desk [role=status]')).toContainText('연간 자료가 필요');
  await expect(paper).toHaveCount(0);
});
