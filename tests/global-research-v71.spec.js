import { test, expect } from '@playwright/test';

function buildMultiYearSecPayload({
  cik = '0000320193',
  entityName = 'Apple Inc.',
  ticker = 'AAPL',
  years = [
    { fy: 2022, start: '2021-09-26', end: '2022-09-24', filed: '2022-10-28', accn: '0000320193-22-000108', currency: 'USD', rev: 394328e6, cogs: 223546e6, gp: 170782e6, op: 119437e6, interest: 2931e6, net: 99803e6, assets: 352755e6, liab: 302083e6, equity: 50672e6, ca: 135405e6, cl: 153982e6, cash: 23646e6, inv: 4946e6, ltDebt: 148101e6, ocf: 122151e6, icf: -22354e6, fcf: -110749e6, capex: 10708e6, capexNonCash: 1200e6, sharesEnd: 15943425000, sharesDiluted: 16325819000 },
    { fy: 2023, start: '2022-09-25', end: '2023-09-30', filed: '2023-11-03', accn: '0000320193-23-000106', currency: 'USD', rev: 383285e6, cogs: 214137e6, gp: 169148e6, op: 114301e6, interest: 3933e6, net: 96995e6, assets: 352583e6, liab: 290437e6, equity: 62146e6, ca: 143566e6, cl: 145308e6, cash: 29965e6, inv: 6331e6, ltDebt: 145129e6, ocf: 110543e6, icf: 3705e6, fcf: -108488e6, capex: 10959e6, capexNonCash: 1100e6, sharesEnd: 15550061000, sharesDiluted: 15812547000 },
    { fy: 2024, start: '2023-10-01', end: '2024-09-28', filed: '2024-11-01', accn: '0000320193-24-000123', currency: 'USD', rev: 391035e6, cogs: 210352e6, gp: 180683e6, op: 123216e6, interest: 3900e6, net: 93736e6, assets: 364980e6, liab: 308030e6, equity: 56950e6, ca: 152987e6, cl: 176392e6, cash: 29943e6, inv: 7286e6, ltDebt: 131638e6, ocf: 118254e6, icf: 2935e6, fcf: -121983e6, capex: 9447e6, capexNonCash: 950e6, sharesEnd: 15116786000, sharesDiluted: 15408095000 },
    { fy: 2025, start: '2024-09-29', end: '2025-09-27', filed: '2025-10-31', accn: '0000320193-25-000079', currency: 'USD', rev: 416161e6, cogs: 220960e6, gp: 195201e6, op: 133050e6, interest: 3750e6, net: 112010e6, assets: 380000e6, liab: 310000e6, equity: 70000e6, ca: 160000e6, cl: 170000e6, cash: 35000e6, inv: 7500e6, ltDebt: 140000e6, ocf: 128000e6, icf: -5000e6, fcf: -115000e6, capex: 10500e6, capexNonCash: 1000e6, sharesEnd: 14800000000, sharesDiluted: 15050000000 },
  ],
  omitOptional = false,
  unreconciledNci = false,
} = {}) {
  const submissions = {
    cik,
    entityName,
    tickers: [ticker],
    filings: {
      recent: {
        accessionNumber: years.map((y) => y.accn).reverse(),
        filingDate: years.map((y) => y.filed).reverse(),
        reportDate: years.map((y) => y.end).reverse(),
        acceptanceDateTime: years.map((y) => `${y.filed}T10:01:00.000Z`).reverse(),
        form: years.map((y) => y.form || '10-K').reverse(),
      },
    },
  };

  const usGaap = {};
  const addFact = (tag, unit, entry) => {
    if (!usGaap[tag]) usGaap[tag] = { units: {} };
    if (!usGaap[tag].units[unit]) usGaap[tag].units[unit] = [];
    usGaap[tag].units[unit].push(entry);
  };

  for (const y of years) {
    const cur = y.currency || 'USD';
    const form = y.form || '10-K';
    const dur = (val) => ({ start: y.start, end: y.end, val, accn: y.accn, fy: y.fy, fp: 'FY', form, filed: y.filed });
    const inst = (val) => ({ end: y.end, val, accn: y.accn, fy: y.fy, fp: 'FY', form, filed: y.filed });

    addFact('RevenueFromContractWithCustomerExcludingAssessedTax', cur, dur(y.rev));
    addFact('OperatingIncomeLoss', cur, dur(y.op));
    addFact('NetIncomeLoss', cur, dur(y.net));
    addFact('Assets', cur, inst(y.assets));
    addFact('Liabilities', cur, inst(y.liab));
    if (unreconciledNci) {
      // Parent equity reported, total equity and NCI omitted, and Assets - Liab != Parent Equity
      addFact('StockholdersEquity', cur, inst(y.equity - 5000e6));
    } else {
      addFact('StockholdersEquity', cur, inst(y.equity));
    }
    addFact('NetCashProvidedByUsedInOperatingActivities', cur, dur(y.ocf));
    addFact('PaymentsToAcquirePropertyPlantAndEquipment', cur, dur(y.capex));
    if (y.capexNonCash !== undefined) {
      addFact('CapitalExpendituresIncurredButNotYetPaid', cur, dur(y.capexNonCash));
    }
    if (y.sharesEnd !== undefined) {
      addFact('CommonStockSharesOutstanding', 'shares', inst(y.sharesEnd));
    }
    if (y.sharesDiluted !== undefined) {
      addFact('WeightedAverageNumberOfDilutedSharesOutstanding', 'shares', dur(y.sharesDiluted));
    }
    if (!omitOptional) {
      if (y.ca !== undefined) addFact('AssetsCurrent', cur, inst(y.ca));
      if (y.cl !== undefined) addFact('LiabilitiesCurrent', cur, inst(y.cl));
      if (y.cash !== undefined) addFact('CashAndCashEquivalentsAtCarryingValue', cur, inst(y.cash));
      if (y.inv !== undefined) addFact('InventoryNet', cur, inst(y.inv));
      if (y.ltDebt !== undefined) addFact('LiabilitiesNoncurrent', cur, inst(y.ltDebt));
      if (y.cogs !== undefined) addFact('CostOfGoodsAndServicesSold', cur, dur(y.cogs));
      if (y.gp !== undefined) addFact('GrossProfit', cur, dur(y.gp));
      if (y.interest !== undefined) addFact('InterestExpense', cur, dur(y.interest));
      if (y.icf !== undefined) addFact('NetCashProvidedByUsedInInvestingActivities', cur, dur(y.icf));
      if (y.fcf !== undefined) addFact('NetCashProvidedByUsedInFinancingActivities', cur, dur(y.fcf));
    }
  }

  return {
    submissions,
    companyfacts: { cik: Number(cik), entityName, facts: { 'us-gaap': usGaap } },
  };
}

test.describe('V71.0 Global Research — US Financial Statements, Ratios & Historical Integration', () => {
  test('Integrates multi-year US 10-K financials, ratios, 5Y trend, deep analysis, Piotroski & KRW valuation guard without sample contamination', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.fi71Global && window.fi71Bridge && window.fi70Sec));

    const payload = buildMultiYearSecPayload();
    const res = await page.evaluate(async (p) => {
      // Before selection: sample company is active
      const before = window.fi71Global.verifyNoSampleContamination();

      window.fi70Sec.clearProxyCache();
      window.fi70Sec.configureProxy({
        proxyBaseUrl: 'https://fi-test.local/functions/v1/fi-api-sec',
        transport: 'post',
        accessToken: 'test-jwt-v71',
        rateLimitMs: 0,
        fetcher: async (_url, init) => {
          const body = JSON.parse(init.body);
          if (body.path === '/api/sec/submissions') {
            return { ok: true, status: 200, json: async () => p.submissions };
          }
          if (body.path === '/api/sec/companyfacts') {
            return { ok: true, status: 200, json: async () => p.companyfacts };
          }
          return { ok: false, status: 404, json: async () => ({ error: 'NOT_FOUND' }) };
        },
      });

      const sel = await window.fi70Sec.selectCompany('0000320193');
      const after = window.fi71Global.verifyNoSampleContamination();
      const state = window.fi71Bridge.getState();

      // Integrity audit on active SEC rows
      const built = window.fi71Global.buildFiEngineRowsFromSec(window.fi71Global.getActiveGlobalState().series);
      const integrity = window.fi623Integrity.validateFiling(built.rows, built.meta);

      // Piotroski F-Score on active US rows
      const pio = window.fi62Advanced.piotroski(built.rows, {
        sharesCurrent: 14800000000,
        sharesPrior: 15116786000,
      });

      // Check DOM across engines
      const dom = {
        title: document.getElementById('title')?.textContent,
        source: document.getElementById('source')?.textContent,
        meta: document.getElementById('meta')?.textContent,
        reportLinkHtml: document.getElementById('reportLink')?.innerHTML,
        badgeText: document.getElementById('fi71GlobalBadge')?.textContent,
        trendHidden: document.getElementById('trendContent')?.hidden,
        trendTableHtml: document.getElementById('trendTable')?.innerHTML,
        valInputsHidden: document.getElementById('valInputs')?.hidden,
        valSourceText: document.getElementById('valSource')?.textContent,
        dupontCheckText: document.getElementById('dupontCheck')?.textContent,
        auditNotesText: document.getElementById('auditNotes')?.textContent,
      };

      return { before, sel, after, state, integrity, pio, dom };
    }, payload);

    // 1. Sample-data contamination prevented
    expect(res.before.isSample).toBe(true);
    expect(res.before.contaminated).toBe(true);
    expect(res.after.ok).toBe(true);
    expect(res.after.contaminated).toBe(false);
    expect(res.after.isSample).toBe(false);
    expect(res.after.sampleNameInDom).toBe(false);
    expect(res.after.sourceSystem).toBe('SEC_EDGAR');
    expect(res.after.currency).toBe('USD');

    // 2. Integration succeeded across 4 annual filings (FY2022-FY2025)
    expect(res.sel.ok).toBe(true);
    expect(res.sel.integration.ok).toBe(true);
    expect(res.sel.integration.applied).toBe(true);
    expect(res.sel.integration.validYearsCount).toBe(4);
    expect(res.state.trendCount).toBe(4);
    expect(res.dom.title).toBe('Apple Inc. (AAPL)');
    expect(res.dom.source).toContain('SEC EDGAR 10-K');
    expect(res.dom.source).toContain('US-GAAP');
    expect(res.dom.meta).toContain('2025년');
    expect(res.dom.meta).toContain('USD');
    expect(res.dom.badgeText).toContain('4개년 추세');
    expect(res.dom.reportLinkHtml).toContain('https://www.sec.gov/Archives/edgar/data/320193/000032019325000079/');

    // 3. Multi-year trend & CAGR math accuracy
    expect(res.dom.trendHidden).toBe(false);
    expect(res.dom.trendTableHtml).toContain('2022년');
    expect(res.dom.trendTableHtml).toContain('2025년');
    expect(res.dom.trendTableHtml).toContain('SEC 공시 원문');
    const summary = res.sel.integration.analytics.summary;
    const expectedRevCagr = (Math.pow(416161 / 394328, 1 / 3) - 1) * 100;
    expect(summary.revCagr).toBeCloseTo(expectedRevCagr, 4);

    // 4. Ratios math accuracy (FY2025)
    const fy25 = res.sel.integration.analytics.annual.find((a) => a.year === 2025);
    const expectedRoe = (112010 / ((70000 + 56950) / 2)) * 100;
    const expectedOpMargin = (133050 / 416161) * 100;
    const expectedCurrentRatio = (160000 / 170000) * 100;
    expect(fy25.ratios.roe).toBeCloseTo(expectedRoe, 4);
    expect(fy25.ratios.opMargin).toBeCloseTo(expectedOpMargin, 4);
    expect(fy25.ratios.currentRatio).toBeCloseTo(expectedCurrentRatio, 4);

    // 5. Deep analysis (DuPont + Piotroski) & BS identity
    expect(res.dom.dupontCheckText).toContain('일치');
    expect(res.dom.auditNotesText).toContain('일치');
    expect(res.pio.available).toBe(9);

    // 6. Valuation KRW guard enforced (USD never silently treated as KRW 억원)
    expect(res.dom.valInputsHidden).toBe(true);
    expect(res.dom.valSourceText).toContain('KRW 단일 통화');

    // 7. fi623Integrity validates SEC accession numbers without false-positive INVALID_RECEIPT_FORMAT
    expect(res.integrity.ok).toBe(true);
    expect(res.integrity.invalidReceipts).toEqual([]);
    expect(res.integrity.provenance.valid).toBe(true);
    expect(res.integrity.bsBalanced).toBe(true);

    // 8. Zero horizontal overflow on desktop/mobile
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('Enforces strict currency homogeneity, NCI protection, no-imputation, Cash CAPEX isolation & fail-closed behavior', async ({ page }) => {
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.fi71Global && window.fi71Bridge && window.fi70Sec));

    const mixedCurrencyPayload = buildMultiYearSecPayload({
      years: [
        { fy: 2024, start: '2024-01-01', end: '2024-12-31', filed: '2025-02-20', accn: '0000999001-25-000010', currency: 'EUR', rev: 100000e6, op: 20000e6, net: 15000e6, assets: 200000e6, liab: 120000e6, equity: 80000e6, ocf: 22000e6, capex: 5000e6, capexNonCash: 3000e6 },
        { fy: 2025, start: '2025-01-01', end: '2025-12-31', filed: '2026-02-20', accn: '0000999001-26-000012', currency: 'USD', rev: 115000e6, op: 24000e6, net: 18000e6, assets: 220000e6, liab: 130000e6, equity: 90000e6, ocf: 26000e6, capex: 6000e6, capexNonCash: 4000e6 },
      ],
      cik: '0000999001',
      entityName: 'CrossCurrency Corp',
      ticker: 'CCX',
      omitOptional: true,
    });

    const unreconciledNciPayload = buildMultiYearSecPayload({
      cik: '0000999002',
      entityName: 'Unreconciled NCI Inc.',
      ticker: 'UNCI',
      years: [
        { fy: 2024, start: '2024-01-01', end: '2024-12-31', filed: '2025-02-20', accn: '0000999002-25-000001', currency: 'USD', rev: 100000e6, op: 20000e6, net: 15000e6, assets: 200000e6, liab: 120000e6, equity: 80000e6, ocf: 22000e6, capex: 5000e6 },
        { fy: 2025, start: '2025-01-01', end: '2025-12-31', filed: '2026-02-20', accn: '0000999002-26-000002', currency: 'USD', rev: 110000e6, op: 22000e6, net: 16000e6, assets: 210000e6, liab: 125000e6, equity: 85000e6, ocf: 24000e6, capex: 5500e6 },
      ],
      unreconciledNci: true,
      omitOptional: true,
    });

    const out = await page.evaluate(({ mixed, nci }) => {
      // 1. Cross-currency series blocks comparative frmtrm_amount & CAGR
      const sMixed = window.fi71Global.extractSecHistoricalSeries(mixed.companyfacts, mixed.submissions);
      const bMixed = window.fi71Global.buildFiEngineRowsFromSec(sMixed);
      const aMixed = window.fi71Global.computeSecRatiosAndHistory(sMixed);
      const revRow = bMixed.rows.find((r) => r.account_id === 'ifrs-full_Revenue');
      const ppeRow = bMixed.rows.find((r) => r.account_id === 'ifrs-full_PurchaseOfPropertyPlantAndEquipment');
      const caRow = bMixed.rows.find((r) => r.account_id === 'ifrs-full_CurrentAssets');

      // 2. Unreconciled NCI keeps equityTotal null -> no Equity row, ROE=null, D/E=null
      const sNci = window.fi71Global.extractSecHistoricalSeries(nci.companyfacts, nci.submissions);
      const bNci = window.fi71Global.buildFiEngineRowsFromSec(sNci);
      const aNci = window.fi71Global.computeSecRatiosAndHistory(sNci);
      const eqRow = bNci.rows.find((r) => r.account_id === 'ifrs-full_Equity');
      const fy25Nci = aNci.annual.find((a) => a.year === 2025);

      // 3. Fail-closed on invalid facts JSON (does not corrupt FI state)
      const beforeFail = window.fi71Bridge.getState();
      const failRes = window.fi71Global.integrateSecCompany(null, null);
      const afterFail = window.fi71Bridge.getState();
      const blockedState = window.fi71Global.getActiveGlobalState();

      // 4. Switching back to demo clears active SEC state (no reverse contamination)
      const applyGood = window.fi71Global.integrateSecCompany(mixed.companyfacts, mixed.submissions);
      const activeBeforeDemo = window.fi71Global.getActiveGlobalState().active;
      document.getElementById('demo')?.click();
      const activeAfterDemo = window.fi71Global.getActiveGlobalState().active;
      const afterDemoState = window.fi71Bridge.getState();

      return {
        sMixed: { ok: sMixed.ok, mixedCurrency: sMixed.mixedCurrency, comparableCurrency: sMixed.comparableCurrency },
        revRow,
        ppeRow,
        caRow: caRow || null,
        aMixedSummary: aMixed.summary,
        aMixedFy25: aMixed.annual.find((a) => a.year === 2025)?.ratios,
        eqRow: eqRow || null,
        fy25NciRatios: fy25Nci?.ratios,
        fy25NciStatus: fy25Nci?.nciStatus,
        failRes,
        blockedState: { active: blockedState.active, blocked: blockedState.blocked },
        stateUnchangedOnFail: beforeFail.info.name === afterFail.info.name,
        applyGoodOk: applyGood.ok,
        activeBeforeDemo,
        activeAfterDemo,
        afterDemoIsSample: afterDemoState.isSample,
      };
    }, { mixed: mixedCurrencyPayload, nci: unreconciledNciPayload });

    // Mixed currency blocked
    expect(out.sMixed.ok).toBe(true);
    expect(out.sMixed.mixedCurrency).toBe(true);
    expect(out.sMixed.comparableCurrency).toBeNull();
    expect(out.revRow.thstrm_amount).toBe(String(115000e6));
    expect(out.revRow.frmtrm_amount).toBe(''); // EUR prior never mixed into USD row!
    expect(out.aMixedSummary.revCagr).toBeNull();
    expect(out.aMixedFy25.revGrowth).toBeNull();

    // Cash CAPEX isolated (6000M, NOT 6000M + 4000M non-cash) & missing optional accounts not imputed
    expect(out.ppeRow.thstrm_amount).toBe(String(6000e6));
    expect(out.caRow).toBeNull();
    expect(out.aMixedFy25.currentRatio).toBeNull();

    // Unreconciled NCI never fabricated into Equity / ROE / Debt-to-Equity
    expect(out.fy25NciStatus).toBe('UNKNOWN_NCI_UNRECONCILED');
    expect(out.eqRow).toBeNull();
    expect(out.fy25NciRatios.roe).toBeNull();
    expect(out.fy25NciRatios.debtToEquity).toBeNull();

    // Fail-closed & clean demo reset
    expect(out.failRes.ok).toBe(false);
    expect(out.failRes.applied).toBe(false);
    expect(out.blockedState.blocked).toBe(true);
    expect(out.stateUnchangedOnFail).toBe(true);
    expect(out.applyGoodOk).toBe(true);
    expect(out.activeBeforeDemo).toBe(true);
    expect(out.activeAfterDemo).toBe(false);
    expect(out.afterDemoIsSample).toBe(true);
  });
});
