import {test,expect} from '@playwright/test';

test.beforeEach(async ({page})=>{
  await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());
  await page.goto('/');
  await page.evaluate(()=>document.getElementById('demo').click());
});

test('Audit signals follow engine rows, filters, evidence and source changes',async({page})=>{
  await page.evaluate(()=>document.querySelector('.sidebar [data-target="auditRisk"]').click());
  const buttons=page.locator('#fi744Audit button');
  await expect(buttons).toHaveCount(9);
  const table=await page.locator('#arRows tbody tr').evaluateAll(rs=>rs.map(r=>r.cells[1].textContent));
  await expect(buttons.locator('strong')).toHaveText(table);
  const detail=page.locator('#fi744Basis');
  for(const theme of ['light','dark']){
    if(theme==='dark')await page.locator('#fi74ThemeToggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-fi-theme',theme);
    await buttons.nth(3).click();
    await expect(detail).toContainText('영업활동현금흐름 ÷ 당기순이익');
    await detail.locator('summary').first().press('Enter');
    await expect(detail.locator('details[open]')).toContainText('ifrs-full_ProfitLoss');
    const [list,basis]=await Promise.all([buttons.first().boundingBox(),detail.boundingBox()]);
    if(page.viewportSize().width>=1024)expect(basis.x).toBeGreaterThan(list.x);
    else expect(basis.y).toBeGreaterThan(list.y);
  }
  await page.evaluate(()=>show(data.map(r=>r.account_id===defs.ocf[1][0]?{...r,thstrm_amount:'0'}:r),{...info}));
  await expect(buttons.nth(3)).toHaveAttribute('data-state','review');
  await expect(buttons.nth(3).locator('strong')).toHaveText('0.00%');
  await page.locator('#arOnly').check();
  await expect(buttons).toHaveCount(await page.locator('#arRows tbody tr').count());
  await page.locator('#arGap').fill('');
  await expect(buttons).toHaveCount(0);
});

test('Financial DD uses existing outputs, invalidates estimates and distinguishes zero',async({page})=>{
  await page.evaluate(()=>document.querySelector('.sidebar [data-target="valuation"]').click());
  await page.locator('#valScenario').click();
  await page.locator('#val_histda').fill('0');
  await page.locator('#valCalc').click();
  const expected=await page.evaluate(()=>({value:vMoney(valResult.ebitda),result:JSON.stringify(advanced(analyze(data)))}));
  await page.evaluate(()=>document.getElementById('fi74FddShortcut').click());
  const dd=page.locator('#fi744Fdd');
  await expect(dd).toContainText('EBITDA · '+expected.value);
  await expect(dd).toContainText('118.52%');
  await expect(dd).toContainText('200 억원');
  await expect(dd).toContainText('— 결측');
  await dd.locator('summary').last().click();
  await expect(dd).toContainText('0.0억원');
  await page.locator('#fi74ThemeToggle').click();
  await expect(dd.locator('.fi743Track')).toHaveCount(4);
  expect(await page.evaluate(()=>JSON.stringify(advanced(analyze(data))))).toBe(expected.result);
  await page.setViewportSize({width:320,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.evaluate(()=>document.querySelector('.sidebar [data-target="valuation"]').click());
  await page.locator('#val_histda').fill('1');
  await page.locator('[data-fdd-step="deep"]').click();
  await expect(dd).toContainText('EBITDA · —');
});
