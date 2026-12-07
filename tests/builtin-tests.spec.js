import { test, expect } from '@playwright/test';

async function prepareOfflinePage(page) {
  await page.route('**/*.supabase.co/**', (route) => route.abort());
  await page.goto('/index.html', { waitUntil: 'networkidle' });
}

test.describe('V70.2.2 Built-in Test Suites & Version Checks', () => {
  test('f13Test (11/11), x50RunAll (231/231 across 17 modules), v57Tests (9/9), and V70.2.2 version markers', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`CONSOLE_ERROR: ${m.text()}`);
    });

    await prepareOfflinePage(page);

    // 1. Version markers in DOM
    await expect(page).toHaveTitle('FINANCIAL INTELLIGENCE · V70.2.2');
    await expect(page.locator('.sidebar-foot')).toContainText('V70.2.2');
    await expect(page.locator('#fi13Panel .trend-head h2')).toContainText('V70.2.2');

    // 2. Capture synthetic demo project into local research storage so v57Tests & report have an active project
    await page.evaluate(() => {
      document.querySelector('button.nav-item[data-target="research"]')?.click();
      document.getElementById('f13Capture')?.click();
    });
    await expect(page.locator('#f13Status')).toContainText('저장 완료');

    // 3. Run f13Test (tests())
    await page.evaluate(() => document.getElementById('f13Test')?.click());
    const f13Text = (await page.locator('#f13Tests').textContent()) || '';
    const f13Lines = f13Text.split('\n').filter((l) => l.startsWith('PASS ') || l.startsWith('FAIL '));
    expect(f13Lines.length).toBe(11);
    expect(f13Lines.filter((l) => l.startsWith('FAIL '))).toEqual([]);

    // 4. Run x50RunAll (17 modules, 231 assertions)
    await page.evaluate(() => document.getElementById('x50TestBtn')?.click());
    const x50Status = (await page.locator('#x50TestStatus').textContent()) || '';
    expect(x50Status).toContain('실행 231 / 통과 231 / 실패 0');
    const x50Results = await page.evaluate(() =>
      [...document.querySelectorAll('#x50TestOut tbody tr')].map((tr) =>
        [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())
      )
    );
    expect(x50Results.length).toBe(231);
    const x50Fails = x50Results.filter(([, result]) => !result.startsWith('PASS'));
    expect(x50Fails).toEqual([]);

    // Verify all 17 modules are represented
    const modules = new Set(x50Results.map(([group]) => group));
    expect(modules.size).toBe(17);

    // 5. Run v57Tests (9 assertions) via UI button and exposed window.fi57Test()
    await page.evaluate(() => document.getElementById('v57Test')?.click());
    const v57UiOut = (await page.locator('#v57TestOut').textContent()) || '';
    const v57Lines = v57UiOut.split('\n').filter((l) => l.startsWith('PASS ') || l.startsWith('FAIL '));
    expect(v57Lines.length).toBe(9);
    expect(v57Lines.filter((l) => l.startsWith('FAIL '))).toEqual([]);

    const globalTests = await page.evaluate(() => ({
      fi41: window.fi41Test(),
      fi42: window.fi42Test(),
      fi57: window.fi57Test(),
    }));
    expect(globalTests.fi41.every((x) => x.startsWith('PASS '))).toBe(true);
    expect(globalTests.fi42.every((x) => x.startsWith('PASS '))).toBe(true);
    expect(globalTests.fi57.every((x) => x.startsWith('PASS '))).toBe(true);

    // 6. Verify report exports carry V61.0 label
    await page.evaluate(() => {
      document.getElementById('f13ReportPreview')?.click();
      document.getElementById('x50PreviewBtn')?.click();
    });
    const txtPreview = (await page.locator('#f13ReportOut').textContent()) || '';
    expect(txtPreview).toContain('FINANCIAL INTELLIGENCE V70.2.2');
    const htmlPreview = (await page.locator('#x50Preview').textContent()) || '';
    expect(htmlPreview).toContain('FINANCIAL INTELLIGENCE · V70.2.2 / 학습용');

    expect(errors).toEqual([]);
  });
});
