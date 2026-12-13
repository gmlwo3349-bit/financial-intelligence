import fs from 'node:fs';
import { test, expect } from '@playwright/test';

const fixture = JSON.parse(fs.readFileSync('tests/fixtures/v701-accounting-normalization-golden.json','utf8'));
test.beforeEach(async ({page}) => {
  await page.route('**/*', route => /^https?:\/\/(localhost|127\.0\.0\.1):/.test(route.request().url()) ? route.continue() : route.abort());
  await page.goto('/index.html');
});

test('flat perpetuities, levered equity and report reconciliation', async ({page}) => {
  const r = await page.evaluate(async ({companyfacts, submissions}) => {
    const v = window.fi711Valuation, rep = window.fi713GlobalReport, global = window.fi71Global;
    const facts = companyfacts.facts['us-gaap'];
    facts.RevenueFromContractWithCustomerExcludingAssessedTax.units.USD[0].val = 1000;
    facts.OperatingIncomeLoss.units.USD[0].val = 200;
    const sec = window.fi701Norm.normalizeSecStatement(companyfacts, submissions, {fy:2024, fp:'FY'});
    const analytics = global.computeSecRatiosAndHistory(global.extractSecHistoricalSeries(companyfacts, submissions));
    const p = {currency:'USD', discountRateCurrency:'USD', sector:'nonfinancial', baseRev:sec.metrics.rev,
      growth:0, margin:20, tax:20, da:2, capex:4, nwc:5, rf:4, erp:6, beta:1, kd:5, wd:50,
      tg:0, debt:200, cash:30, claims:10, shares:10, interestExpense:10, netBorrowing:0,
      marketProvenance:{source:'Synthetic close', asOfDate:'2024-11-02'}};
    const common = {currency:'USD', discountRateCurrency:'USD', sector:p.sector, terminalGrowth:0,
      debt:200, nonOpAssets:30, otherClaims:10, shares:10};
    const fcff = v.runUsdFcffDcf(p), fcfe = v.runUsdFcfeDcf(p);
    const apv = v.runUsdApv({...common, fcffs:[140,140,140], ku:.1, kd:.05, taxRate:.2,
      debtSchedule:[200,200,200], terminalTaxShieldGrowth:0});
    const eva = v.runUsdEva({...common, investedCapital0:500, nopats:[140,140,140], reinvestments:[0,0,0], wacc:.07});
    const reverse = v.runUsdReverseDcf({...p, targetPrice:182});
    const meta = {name:'Synthetic', currency:'USD', accountingStandard:'US-GAAP', fiscalEndDate:'2024-09-28',
      filedDate:'2024-11-01', rceptNo:'0000320193-24-000123', fiscalYear:2024, fs:'CFS'};
    const built = await rep.buildGlobalReport({sector:p.sector, financial:{meta,analytics}, explicitAssumptions:p,
      valuation:{fcff,fcfe,apv,eva}}, {referenceDate:'2024-11-03', requireValuation:true});
    return {rev:p.baseRev, op:sec.metrics.op, annual:analytics.annual?.at(-1)?.metrics.rev,
      values:[fcff,fcfe,apv,eva].map(x=>x.perShare ?? x.error), residual:reverse.residualError, reverse:reverse.impliedGrowthPct,
      reported:built.report?.facts.historicalFinancials.annual.at(-1).metrics.rev,
      models:built.report?.estimates.valuation, errors:built.errors,
      blocked:[{tg:7.01},{margin:null},{growth:-100},{discountRateCurrency:'KRW'}].map(x=>v.runUsdFcffDcf({...p,...x}).ok)};
  }, fixture.appleSecFy2024);
  // FCFF = 200*.8+20-40 = 140, WACC = 7%, bridge = -180.
  // FCFE = 140-8, Ke = 10%. APV = 140/.1+2/.05. EVA = 500+105/.07.
  expect([r.rev,r.op,r.annual,r.reported], JSON.stringify({...r,models:undefined})).toEqual([1000,200,1000,1000]);
  for (const [i,key] of ['fcff','fcfe','apv','eva'].entries()) {
    expect(r.values[i]).toBeCloseTo([182,132,126,182][i],8);
    expect(r.models[key].perShare).toBe(r.values[i]);
  }
  expect(Math.abs(r.residual)).toBeLessThanOrEqual(182e-6);
  expect(r.reverse).toBeCloseTo(0,4);
  expect(r.blocked).toEqual([false,false,false,false]);
});

test('DART separate statements in thousands and non-BMP bridge keys', async ({page}) => {
  const r = await page.evaluate(async ({rows,meta,envelope}) => {
    rows[0].thstrm_amount = '1234';
    const s = window.fi701Norm.normalizeDartStatement(rows,{...meta,fs:'OFS',unitMultiplier:1000});

    envelope.payload.extra = 1;
    const tampered = await window.fi72PiBridge.validateBridgeEnvelope(envelope);
    return [s.metrics.rev,s.basis.consolidationBasis,s.period.fiscalYear,
      await window.fi72PiBridge.fingerprintPayload({'\u{10000}':1,'\ue000':2}),tampered.errors];
  }, {...fixture.samsungDartFy2025,
    envelope:JSON.parse(fs.readFileSync("tests/fixtures/v72-fi-pi-bridge-golden.json","utf8")).envelopes.us_aapl});
  expect(r[4].join()).toMatch(/HASH|SHA256/);
  expect(r.slice(0,3)).toEqual([1234000,'OFS',2025]);
  // Python hashlib.sha256 of json.dumps(sort_keys=True, ensure_ascii=False), UTF-8.
  expect(r[3]).toBe('9a3d6fbc26ec34df394709a8de2ef32fee3704d7bca31f80c6018461c755d27f');
});

test('missing DART year must stay unknown', async ({page}) => {
  const year = await page.evaluate(({rows,meta}) =>
    window.fi701Norm.normalizeDartStatement(rows,{...meta,fiscalYear:null}).period.fiscalYear,
    fixture.samsungDartFy2025);
  expect([null,0]).toContain(year);
  test.fail(true, 'Known V70.1 defect: Number(null) becomes fiscal year zero');
  expect(year).toBeNull();
});
