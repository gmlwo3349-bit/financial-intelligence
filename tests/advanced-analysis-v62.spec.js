import { openCompanyLookup } from './helpers/company-lookup.mjs';
import fs from 'node:fs';
import { test, expect } from '@playwright/test';

const fixture = JSON.parse(fs.readFileSync('tests/fixtures/v62-advanced-validation.json', 'utf8'));

test.describe('V62.0 Advanced Financial Analysis (Piotroski, Extended DCF Sensitivity, Breakdown & Scenarios)', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());
  });

  test('1. Piotroski F-Score matches independent fixtures, handles missing data without imputation & renders lazily on deep page', async ({ page }) => {
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));

    await page.goto('/', { waitUntil: 'load' });
    await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box', { state: 'attached' });

    // Lazy check: Piotroski card is NOT injected while on overview
    const beforeDeep = await page.evaluate(() => ({
      hasApi: typeof window.fi62Advanced?.piotroski === 'function',
      hasCardOnOverview: Boolean(document.getElementById('fi62PiotroskiCard')),
    }));
    expect(beforeDeep.hasApi).toBe(true);
    expect(beforeDeep.hasCardOnOverview).toBe(false);

    // Independent mathematical verification against BigInt rational fixtures
    const math = await page.evaluate((fx) => {
      const strong = window.fi62Advanced.piotroski(fx.strong9of9.rows, fx.strong9of9.opts);
      const weak = window.fi62Advanced.piotroski(fx.weak2of9.rows, fx.weak2of9.opts);
      const partial = window.fi62Advanced.piotroski(fx.partialMissingNoImpute.rows, fx.partialMissingNoImpute.opts);
      const mixedRows = fx.strong9of9.rows.map((r, i) => (i === 0 ? { ...r, currency: 'USD' } : r));
      const mixed = window.fi62Advanced.piotroski(mixedRows, fx.strong9of9.opts);
      return { strong, weak, partial, mixed };
    }, fixture.piotroski);

    // Strong 9/9
    expect(math.strong.score).toBe(9);
    expect(math.strong.available).toBe(9);
    expect(math.strong.missingCount).toBe(0);
    expect(math.strong.complete).toBe(true);
    const sigMap = Object.fromEntries(math.strong.signals.map((s) => [s.id, s]));
    expect(sigMap.F_ROA.current).toBeCloseTo(fixture.piotroski.strong9of9.expected.roaCur, 10);
    expect(sigMap.F_DROA.prior).toBeCloseTo(fixture.piotroski.strong9of9.expected.roaPrev, 10);
    expect(sigMap.F_CFO.current).toBeCloseTo(fixture.piotroski.strong9of9.expected.cfoCur, 10);
    expect(sigMap.F_DLEVER.current).toBeCloseTo(fixture.piotroski.strong9of9.expected.levCur, 10);
    expect(sigMap.F_DLEVER.prior).toBeCloseTo(fixture.piotroski.strong9of9.expected.levPrev, 10);
    expect(sigMap.F_DLIQUID.current).toBeCloseTo(fixture.piotroski.strong9of9.expected.liqCur, 10);
    expect(sigMap.F_DMARGIN.current).toBeCloseTo(fixture.piotroski.strong9of9.expected.gmCur, 10);
    expect(sigMap.F_DTURN.current).toBeCloseTo(fixture.piotroski.strong9of9.expected.turnCur, 10);

    // Weak 2/9
    expect(math.weak.score).toBe(2);
    expect(math.weak.available).toBe(9);
    expect(math.weak.signals.filter((s) => s.score === 1).map((s) => s.id)).toEqual(fixture.piotroski.weak2of9.expected.passedIds);

    // Partial missing (strict no-imputation)
    expect(math.partial.score).toBe(6);
    expect(math.partial.available).toBe(6);
    expect(math.partial.missingCount).toBe(3);
    expect(math.partial.complete).toBe(false);
    expect(math.partial.signals.filter((s) => s.score === null).map((s) => s.id)).toEqual(fixture.piotroski.partialMissingNoImpute.expected.missingIds);

    // Mixed currency guard
    expect(math.mixed.currency).toBe('MIXED');
    expect(math.mixed.warnings.length).toBeGreaterThan(0);

    // Navigate to deep page -> lazy card renders with 9 signal rows
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="deep"]')?.click());
    await page.waitForSelector('#fi62PiotroskiCard #fi62FScoreTable tbody tr');
    const rowCount = await page.locator('#fi62FScoreTable tbody tr').count();
    expect(rowCount).toBe(9);
    expect(jsErrors).toEqual([]);
  });

  test('2. Extended DCF sensitivity (margin, CAPEX, NWC), auditable breakdown & scenario attribution match exact fixtures', async ({ page }) => {
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));

    await page.goto('/', { waitUntil: 'load' });
    await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box', { state: 'attached' });

    const res = await page.evaluate((fx) => {
      const sens = window.fi62Advanced.dcfSensitivity(fx.baseParams, fx.base);
      const baseRes = valModel(fx.baseParams, fx.base);
      const breakdown = window.fi62Advanced.dcfBreakdown(baseRes, fx.base);
      const cmp = window.fi62Advanced.compareScenarios([
        { type: 'bear', label: '비관 (Bear)', params: fx.bearParams },
        { type: 'base', label: '기본 (Base)', params: fx.baseParams },
        { type: 'bull', label: '낙관 (Bull)', params: fx.bullParams },
      ], fx.base);
      return { sens, breakdown, cmp };
    }, fixture.dcfSensitivityAndScenarios);

    const exp = fixture.dcfSensitivityAndScenarios.expected;

    // Extended sensitivity grid cells
    expect(res.sens.perShare).toBe(true);
    expect(res.sens.baseEv).toBeCloseTo(exp.base.ev, 6);
    expect(res.sens.basePrice).toBeCloseTo(exp.base.price, 2);

    // margin +2%p (row idx 4) x capex -2%p (col idx 0)
    const mcHiCell = res.sens.marginCapex.rows[4].cells[0];
    expect(mcHiCell.ev).toBeCloseTo(exp.marginPlus2CapexMinus2.ev, 6);
    expect(mcHiCell.value).toBeCloseTo(exp.marginPlus2CapexMinus2.price, 2);

    // margin -2%p (row idx 0) x capex +2%p (col idx 4)
    const mcLoCell = res.sens.marginCapex.rows[0].cells[4];
    expect(mcLoCell.ev).toBeCloseTo(exp.marginMinus2CapexPlus2.ev, 6);

    // margin +1%p (row idx 3) x nwc -4%p (col idx 0)
    const mnHiCell = res.sens.marginNwc.rows[3].cells[0];
    expect(mnHiCell.ev).toBeCloseTo(exp.marginPlus1NwcMinus4.ev, 6);

    // Tornado has 5 sorted drivers with positive spreads
    expect(res.sens.tornado.length).toBe(5);
    expect(res.sens.tornado[0].spread).toBeGreaterThanOrEqual(res.sens.tornado[1].spread);

    // Auditable calculation breakdown contract
    expect(res.breakdown.format).toBe('FI_V62_AUDIT_BREAKDOWN_1');
    expect(res.breakdown.waccSteps.length).toBe(3);
    expect(res.breakdown.fcffSteps.length).toBe(5);
    expect(res.breakdown.terminalSteps.length).toBe(7);
    expect(res.breakdown.bridgeSteps.length).toBe(6);
    expect(res.breakdown.waccSteps[2].value).toBeCloseTo(exp.base.wacc, 10);

    // Scenario comparison & isolated driver attribution
    const bullCmp = res.cmp.comparisons.find((c) => c.type === 'bull');
    const bearCmp = res.cmp.comparisons.find((c) => c.type === 'bear');
    expect(bullCmp.evDelta).toBeCloseTo(exp.bullEvDelta, 5);
    expect(bearCmp.evDelta).toBeCloseTo(exp.bearEvDelta, 5);
    const attrMap = Object.fromEntries(bullCmp.attribution.map((a) => [a.id, a.evEffect]));
    expect(attrMap.growth).toBeCloseTo(exp.bullAttribution.growth, 5);
    expect(attrMap.margin).toBeCloseTo(exp.bullAttribution.margin, 5);
    expect(attrMap.capex).toBeCloseTo(exp.bullAttribution.capex, 5);
    expect(attrMap.nwc).toBeCloseTo(exp.bullAttribution.nwc, 5);
    expect(bullCmp.interactionResidual).toBeCloseTo(exp.bullInteractionResidual, 5);

    // UI verification on valuation page
    await openCompanyLookup(page);
    await page.click('#demo');
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="valuation"]')?.click());
    await page.evaluate(() => document.getElementById('valCalc')?.click());
    await page.waitForSelector('#fi62ValExtWrap #fi62SensTable tbody tr');

    // Switch extended sensitivity tabs & trigger instant 3-scenario comparison
    await page.click('[data-fi62sens="marginNwc"]');
    await expect(page.locator('#fi62SensTable thead')).toContainText('운전자본');
    await page.click('[data-fi62sens="tornado"]');
    await expect(page.locator('#fi62SensTable thead')).toContainText('변동 범위');
    await page.click('#fi62AutoCompareBtn');
    const scRows = await page.locator('#fi62ScDeltaTable tbody tr').count();
    expect(scRows).toBe(3);
    expect(jsErrors).toEqual([]);
  });
});
