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

test('V74.3 saved scenarios compare the same filing on a shared FCFF scale', async ({page}) => {
  await page.locator('#val_shares').fill('');
  const cards = page.locator('#fi743Cases section');
  for (const [type, growth] of [['base','3'],['bull','8'],['bear','0']]) {
    await page.locator('#val_growth').fill(growth);
    await page.locator('#valCalc').click();
    const expected = await page.evaluate(()=>({
      ev:vMoney(valResult.ev), flows:valResult.forecast.map(x=>vNumber(x.fcff,1))
    }));
    await page.locator('#scType').selectOption(type);
    await page.locator('#scSave').click();
    const card = cards.last();
    await expect(card.locator('strong')).toHaveText(expected.ev);
    await expect(card.locator('.fi743Bars div span:last-child')).toHaveText(expected.flows);
    await expect(card.locator('p')).toContainText('주당 —');
  }
  await expect(cards).toHaveCount(3);
  await expect(page.locator('#fi743Cases h4')).toHaveText(['기본 (Base)','낙관 (Bull)','비관 (Bear)']);
  await page.locator('#val_growth').fill('10');
  await expect(page.locator('#valOutput')).toBeHidden();
  await expect(cards).toHaveCount(3);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  page.once('dialog',d=>d.accept());
  await page.locator('#scCompare [data-sc="delete"]').first().click();
  await expect(cards).toHaveCount(2);
});

test('V74.3 chart labels fit both themes and link to keyboard-readable formulas', async ({page}) => {
  await page.locator('#val_debt').fill('180');
  await page.locator('#val_nonop').fill('0.01');
  await page.locator('#val_claims').fill('0');
  await page.locator('#valCalc').click();
  const charts=page.locator('#fiPreviewValCharts');
  await expect(charts.locator('dd').nth(4)).toHaveText('0.01 억원');
  await expect(charts.locator('dd').nth(5)).toHaveText('0 억원');
  await expect(page.locator('#valSensitivity th[scope="row"]')).toHaveCount(5);
  const original=await page.evaluate(()=>JSON.stringify(valResult));
  for (const theme of ['light','dark']) {
    if(theme==='dark') await page.locator('#fi74ThemeToggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-fi-theme',theme);
    const plots=charts.locator('.fi-preview-chart-scroll');
    await expect(plots).toHaveCount(2);
    expect(await plots.evaluateAll(nodes=>nodes.every(el=>el.scrollWidth<=el.clientWidth &&
      [...el.querySelectorAll('text')].every(t=>t.getBBox().y+t.getBBox().height<=el.clientHeight)))).toBe(true);
    for(const id of ['fi743Year1','fi743EV']) {
      await charts.locator('[aria-controls="'+id+'"]').press('Enter');
      await expect(page.locator('#'+id+'[open] summary')).toBeFocused();
    }
    expect(await page.evaluate(()=>JSON.stringify(valResult))).toBe(original);
  }
});
