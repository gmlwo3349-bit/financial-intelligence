import { test, expect } from '@playwright/test';

test.beforeEach(async ({page}) => {
  await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:') ? route.continue() : route.abort());
  await page.goto('/index.html');
  await page.evaluate(() => {
    document.getElementById('demo').click();
    document.querySelector('button.nav-item[data-target="valuation"]').click();
  });
  await page.locator('#valScenario').click();
});

test('V74.3 DCF workspace uses calculated values and invalidates without recalculating', async ({page}) => {
  await page.locator('#val_debt').fill('');
  await page.locator('#val_claims').fill('0');
  await page.locator('#valCalc').click();
  const flow = page.locator('#fi743Flow');
  await expect(flow).toBeVisible();
  await expect(page.locator('#fiPreviewValCharts [data-fi-preview-forecast] svg')).toBeVisible();
  await expect(page.locator('#valSensitivity td')).toHaveCount(25);
  await expect(page.locator('#valSensitivity td[class*="fi59-hm-"]')).not.toHaveCount(0);
  const amounts = await page.evaluate(() => {
    const result = valResult;
    window.checkResult = () => valResult === result;
    return result.forecast.map(x => vMoney(x.fcff));
  });
  await expect(flow.locator('strong')).toHaveText([/.+%/, ...amounts, /억원/, '—', '—']);
  await flow.locator('summary').nth(7).click();
  await expect(flow.locator('details[open] p')).toContainText('기타 청구권 0.0억원');
  expect(await page.evaluate(() => window.checkResult())).toBe(true);
  for (const width of [1440,1024,390,320]) {
    await page.setViewportSize({width,height:844});
    const [input, output] = await Promise.all(['#valInputs','#valOutput'].map(id=>page.locator(id).boundingBox()));
    if (width >= 1024) expect(output.x).toBeGreaterThanOrEqual(input.x + input.width - 1);
    else expect(output.y).toBeGreaterThanOrEqual(input.y + input.height - 1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.locator('#val_growth').fill('8');
  await expect(flow).toBeHidden();
  await expect(page.locator('#valExport')).toBeDisabled();
  expect(await page.evaluate(()=>valResult)).toBeNull();
});
