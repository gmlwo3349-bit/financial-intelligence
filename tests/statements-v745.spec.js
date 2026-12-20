import {test,expect} from '@playwright/test';

test.beforeEach(async ({page})=>{
  await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')?r.continue():r.abort());
  await page.goto('/');
  await page.evaluate(()=>{
    document.getElementById('demo').click();
    document.querySelector('.sidebar [data-target="statements"]').click();
  });
});

test('raw statement to account, horizontal and vertical views, CF boundaries',async({page})=>{
  const panel=page.locator('#fi745Account');
  const sheet=page.locator('#csSheet');
  const mode=page.locator('#csMode');
  const snapshot=()=>page.evaluate(()=>JSON.stringify({data,metrics,advanced:advanced(analyze(data))}));
  const original=await snapshot();
  await page.locator('#tabs [data-tab="IS"]').click();
  await page.locator('#raw .fi745-link').nth(1).click();
  await expect(sheet).toHaveValue('IS');
  await expect(panel.locator('h3')).toHaveText('영업이익');
  await expect(panel.locator('.fi745-step strong')).toHaveText(['15,000,000,000','18,000,000,000']);
  await mode.selectOption('change');
  await expect(panel.locator('.fi745-step strong')).toHaveText(['0.00','20.00']);
  await mode.selectOption('size');
  await expect(panel.locator('.fi745-step strong')).toHaveText(['13.64','15.00']);
  await panel.locator('summary').last().press('Enter');
  await expect(panel.locator('details[open]')).toContainText('18000000000');
  await expect(panel.locator('details[open]')).toContainText('120,000,000,000 KRW');
  await sheet.selectOption('CF');
  await expect(mode).toHaveValue('amount');
  await expect(mode.locator('[value=size]')).toBeDisabled();
  await expect(panel.locator('.fi745-step strong')).toHaveText(['14,000,000,000','16,000,000,000']);
  await sheet.selectOption('BS');
  await mode.selectOption('size');
  await page.locator('#csTable button').nth(1).click();
  await expect(panel.locator('.fi745-step strong').last()).toHaveText('40.00');
  await page.locator('#fi74ThemeToggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-fi-theme','dark');
  const [a,b]=await Promise.all([page.locator('#csTable').boundingBox(),panel.boundingBox()]);
  if(page.viewportSize().width>=1024)expect(b.x).toBeGreaterThan(a.x);
  else expect(b.y).toBeGreaterThan(a.y);
  await page.setViewportSize({width:320,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await snapshot()).toBe(original);
});

test('source changes preserve zero, withhold invalid comparisons and clear stale evidence',async({page})=>{
  await page.evaluate(()=>{
    document.querySelector('.sidebar [data-target="common"]').click();
    show(data.map((r,i)=>i===1?{...r,thstrm_amount:'0',frmtrm_amount:''}:r),{...info});
  });
  const panel=page.locator('#fi745Account');
  await page.locator('#csFilter').fill('부채총계');
  await page.locator('#csMode').selectOption('amount');
  await expect(panel.locator('.fi745-step strong')).toHaveText(['—','0']);
  await expect(panel.locator('.fi743Track i')).toHaveCount(0);
  await page.locator('#csMode').selectOption('change');
  await expect(panel.locator('.fi745-step strong')).toHaveText(['—','—']);
  await page.evaluate(()=>show(data.map((r,i)=>i===1?{...r,currency:'USD'}:r),{...info}));
  await page.locator('#csMode').selectOption('amount');
  await expect(panel.locator('.fi745-step strong')).toHaveText(['—','—']);
  await page.evaluate(()=>show(data.map(r=>({...r,fs_div:'OFS'})),{...info}));
  await expect(panel).toBeEmpty();
  await expect(page.locator('#csExport')).toBeDisabled();
});
test('large statement drill-down retains row identity and rejects mixed units or periods',async({page})=>{
  await page.evaluate(()=>{
    const items=Array.from({length:300},(_,i)=>({...data[0],account_id:'line_'+i,account_nm:'검증 계정 '+i,thstrm_amount:String(i)}));
    show([...data,...items],{...info});
    document.querySelector('.sidebar [data-target="common"]').click();
  });
  await page.locator('#csMode').selectOption('amount');
  const link=page.locator('#csTable button').last();
  await link.click();
  await expect(page.locator('#fi745Account h3')).toHaveText('검증 계정 299');
  await expect(page.locator('#fi745Account .fi745-step strong').last()).toHaveText('299');
  expect(await page.locator('#csTable').evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
  for(const patch of [{unit:'USD'},{bsns_year:'2023',unit:'KRW'}]){
    await page.evaluate(p=>show(data.map((r,i)=>i===0?{...r,...p}:r),{...info}),patch);
    await expect(page.locator('#fi745Account')).toBeEmpty();
    await expect(page.locator('#csExport')).toBeDisabled();
  }
});
