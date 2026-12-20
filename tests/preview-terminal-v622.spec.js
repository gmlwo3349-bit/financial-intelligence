import { openCompanyLookup } from './helpers/company-lookup.mjs';
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';

test('V72.2 local preview uses original FI UI and stays isolated', async ({ page, request }, testInfo) => {
  test.setTimeout(90000);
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
    expect(await page.locator('.sidebar').evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
    await expect(page.locator('#source')).toContainText('가상');
    await expect(page.locator('#fi622CmdSearch')).toBeVisible();
    await page.locator('#fi622CmdSearch').click();
    const kr = page.getByRole('button', {name:'국내 · DART',exact:true});
    const us = page.getByRole('button', {name:'미국 · SEC',exact:true});
    await expect(kr).toHaveAttribute('aria-pressed','true');
    await openCompanyLookup(page);
    await expect(page.locator('#query')).toBeVisible();
    await expect(page.locator('#fi70SecQuery')).toBeHidden();
    await us.click();
    await expect(page.locator('#companyPanel #fi70SecQuery')).toBeVisible();
    await expect(page.locator('#query')).toBeHidden();
    await page.locator('#fi70SecQuery').fill('AAPL');
    await page.keyboard.press('Control+k');
    await expect(page.locator('#fi70SecQuery')).toBeFocused();
    await kr.click();
    await openCompanyLookup(page);
    await expect(page.locator('#query')).toBeVisible();
    await us.click();
    await expect(page.locator('#fi70SecQuery')).toHaveValue('AAPL');
    await kr.click();
    await openCompanyLookup(page);
    await page.locator('#demo').click();
    await expect(page.locator('#ovStructure .ov-stack')).toHaveAttribute('data-fi-preview-chart', 'donut');
    await expect(page.locator('#ovCharts svg').first()).toBeVisible();
    expect(await page.locator('#ovStructure .ov-stack').getAttribute('aria-label')).toMatch(/부채 .*%, 자본 .*%/);
    await expect(page.locator('#ovStructure .fi-preview-donut-center')).toContainText('총자산');
    await expect(page.locator('#ovStructure .fi-preview-donut-center')).toContainText('억원');
    const bar = await page.locator('#ovStructure .ov-stack').evaluate(el => {
      const b=el.getBoundingClientRect(), css=getComputedStyle(el);
      return {w:b.width,h:b.height,r:parseFloat(css.borderTopLeftRadius)};
    });
    expect(bar.w).toBeGreaterThan(100);
    expect(bar.h).toBeGreaterThanOrEqual(8);
    expect(bar.r).toBeGreaterThanOrEqual(4);
    // Synthetic rendered USD fixture, exercising currency presentation only (no API calls).
    await page.evaluate(() => {
      const root=document.getElementById('ovStructure');
      const stack=root.querySelector('.ov-stack');
      const fresh=stack.cloneNode(true);
      fresh.removeAttribute('data-fi-preview-chart');
      fresh.removeAttribute('data-fi-preview-center-total');
      fresh.querySelector('.fi-preview-donut-center')?.remove();
      fresh.setAttribute('aria-label','부채 40%, 자본 60%');
      fresh.children[0].style.width='40%';
      fresh.children[1].style.width='60%';
      root.querySelector('.ov-structure > small').textContent='기말 자산 구성 · USD';
      root.querySelector('.ov-structure > div[style*="font-size"]').textContent='123,456';
      stack.replaceWith(fresh);
    });
    await expect(page.locator('#ovStructure .fi-preview-donut-center')).toContainText('123,456 USD');
    await expect(page.locator('#ovStructure .fi-preview-donut-center')).not.toContainText('억원');
    await openCompanyLookup(page);
    await page.locator('#demo').click();
    await expect(page.locator('#ovStructure .fi-preview-donut-center')).toContainText('억원');
    for (const target of ['overview', 'statements', 'common', 'trend', 'quarter', 'compare', 'peers', 'deep', 'auditRisk', 'market', 'valuation', 'research', 'report', 'library']) {
      await page.evaluate(t => document.querySelector('.sidebar .nav-item[data-target="' + t + '"]').click(), target);
      await expect(page.locator('.sidebar .nav-item[data-target="' + target + '"]')).toHaveAttribute('aria-current', 'page');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), target).toBeLessThanOrEqual(2);
    }
    // Feature titles are presentation-only; retain release and compatibility metadata.
    await expect(page.locator('#fi13Panel > .trend-head h2')).toHaveText('연구 프로젝트');
    await expect(page.locator('#fi70SecPanel > div:first-child > div:first-child')).toContainText('(SEC EDGAR)');
    await expect(page.locator('.sidebar-foot')).toContainText('V74.7');
    const versionedHeadings = await page.locator('main h1,main h2,main h3,main h4,main h5,main h6,main summary').evaluateAll(els=>els.map(el=>el.textContent.replace(/\s+/g,' ').trim()).filter(label=>/\bV\d+(?:\.\d+)*(?:[–-]\d+)?\b/.test(label)));
    expect(versionedHeadings).toEqual([]);
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="auditRisk"]').click());
    await expect(page.locator('#arSummary > [data-fi-preview-audit]')).toHaveCount(3);
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="compare"]').click());
    await page.locator('#cmpDemo').click();
    await expect(page.locator('#fiPreviewCmpCharts .fi-preview-analysis-grid > section')).toHaveCount(6);
    await expect(page.locator('#fiPreviewCmpCharts')).toContainText('가상 데이터');
    expect(await page.locator('#fiPreviewCmpCharts .fi-preview-compare-row strong').allTextContents()).toEqual(await page.evaluate(() => ['rev','op','m2','m0','m1','m4'].flatMap(key => {
      const d=trendDefs.find(x=>x.key===key);
      return [cmpData.a,cmpData.b].map(row=>cmpFmt(cmpVal(row,d),d));
    })));
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="valuation"]').click());
    await page.locator('#valScenario').click();
    await page.locator('#val_debt').fill('180');
    await page.locator('#val_nonop').fill('30');
    await page.locator('#val_claims').fill('0');
    await page.locator('#valCalc').click();
    await expect(page.locator('#fiPreviewValCharts svg')).toHaveCount(2);
    const compact = await page.locator('#valSensitivity').evaluate(el => {
      const cell=el.querySelector('td');
      const css=getComputedStyle(cell);
      return {w:el.getBoundingClientRect().width,padding:css.paddingTop,scroll:getComputedStyle(el).overflowX};
    });
    expect(compact.w).toBeLessThanOrEqual(801);
    expect(compact.padding).toBe((page.viewportSize()?.width||1440)<=760?'8px':'9px');
    expect(await page.locator('#valSensitivity td').first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(12.5);
    const chartSizes=await page.locator('#fiPreviewValCharts svg').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().height));
    expect(chartSizes.every(h=>h>0&&h<=201)).toBe(true);
    const oldViewport=page.viewportSize();
    await page.setViewportSize({width:1920,height:1000});
    const aligned=await page.locator('#fiPreviewValCharts > section').evaluateAll(els=>els.map(el=>({top:el.getBoundingClientRect().top,left:el.getBoundingClientRect().left})));
    expect(aligned).toHaveLength(2);
    expect(Math.abs(aligned[0].top-aligned[1].top)).toBeLessThanOrEqual(1);
    expect(aligned[1].left).toBeGreaterThan(aligned[0].left);
    if(oldViewport)await page.setViewportSize(oldViewport);
    expect(compact.scroll).toBe('auto');
    await expect(page.locator('#valForecast tbody tr')).toHaveCount(5);
    await expect(page.locator('#fiPreviewValCharts dl dd')).toHaveCount(7);
    const expected=await page.evaluate(()=>[valResult.pv,valResult.tv,valResult.ev,-valResult.p.debt,valResult.p.nonop,-valResult.p.claims,valResult.equity].map(n=>String(n)+' 억원'));
    const actual=await page.locator('#fiPreviewValCharts dl dd').evaluateAll(els=>els.map(el=>el.title));
    expect(actual).toEqual(expected);
    await expect(page.locator('#fiPreviewValCharts dl dd').nth(5)).toHaveText('0 억원');
    if(process.env.FI_PREVIEW_SCREENSHOTS==='1')await page.screenshot({path:testInfo.outputPath('valuation.png'),fullPage:true});
    await page.locator('#val_debt').fill('181');
    await expect(page.locator('#fiPreviewValCharts')).toHaveCount(0);
    await expect(page.locator('#valOutput')).toBeHidden();
    await expect(page.locator('#valExport')).toBeDisabled();
    const initialViewport=page.viewportSize();
    for(const width of [1920,1440,1024,768,430,390,320]){
      await page.setViewportSize({width,height:900});
      for(const target of ['overview','compare','valuation','auditRisk']){
        await page.evaluate(t=>document.querySelector('.sidebar .nav-item[data-target="'+t+'"]').click(),target);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),width+'px '+target).toBeLessThanOrEqual(2);
      }
    }
    if(initialViewport)await page.setViewportSize(initialViewport);
    await page.evaluate(()=>document.querySelector('.sidebar .nav-item[data-target="overview"]').click());
    if(process.env.FI_PREVIEW_SCREENSHOTS==='1')await page.screenshot({path:testInfo.outputPath('overview.png'),fullPage:true});
    expect(errors).toEqual([]);
  } finally {
    child.kill();
  }
});
