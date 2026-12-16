import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { test, expect } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const fixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'v64-public-filings-validation.json'), 'utf-8')
);
const TOL = fixture.meta.tolerances;

async function openApp(page) {
  await page.route('**/*.supabase.co/**', (route) => route.abort());
  await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());
  await page.goto('/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box', { state: 'attached' });
}

function expectClose(actual, expected, tol, label = '') {
  if (expected === null) {
    expect(actual, label).toBeNull();
    return;
  }
  expect(actual, `${label} should not be null`).not.toBeNull();
  expect(Number.isFinite(actual), `${label} should be finite`).toBe(true);
  expect(Math.abs(actual - expected), `${label}: actual=${actual}, expected=${expected}`).toBeLessThanOrEqual(tol);
}

function buildFilingRows(filingKey, opts = {}) {
  const f = fixture.filings[filingKey];
  const mult = f.unitMultiplier || 1;
  const curSrc = f.current_millions || f.current;
  const prevSrc = f.prior_millions || f.prior || {};
  const p2Src = f.prior2 || {};
  const rceptNo = f.rceptNo || '20250215000001';

  const scale = (v, isShares = false) => {
    if (v === undefined || v === null) return '';
    return String(isShares ? v : v * mult);
  };

  const map = [
    ['assets', 'BS', 'ifrs-full_Assets', '자산총계'],
    ['liab', 'BS', 'ifrs-full_Liabilities', '부채총계'],
    ['equity', 'BS', 'ifrs-full_Equity', '자본총계'],
    ['ca', 'BS', 'ifrs-full_CurrentAssets', '유동자산'],
    ['cl', 'BS', 'ifrs-full_CurrentLiabilities', '유동부채'],
    ['ncl', 'BS', 'ifrs-full_NoncurrentLiabilities', '비유동부채'],
    ['cash', 'BS', 'ifrs-full_CashAndCashEquivalents', '현금및현금성자산'],
    ['inv', 'BS', 'ifrs-full_Inventories', '재고자산'],
    ['ar', 'BS', 'ifrs-full_TradeReceivables', '매출채권'],
    ['ppeBs', 'BS', 'ifrs-full_PropertyPlantAndEquipment', '유형자산'],
    ['re', 'BS', 'ifrs-full_RetainedEarnings', '이익잉여금'],
    ['rev', 'IS', 'ifrs-full_Revenue', '매출액'],
    ['cogs', 'IS', 'ifrs-full_CostOfSales', '매출원가'],
    ['gp', 'IS', 'ifrs-full_GrossProfit', '매출총이익'],
    ['sga', 'IS', 'ifrs-full_SellingGeneralAndAdministrativeExpense', '판매비와관리비'],
    ['op', 'IS', 'dart_OperatingIncomeLoss', '영업이익'],
    ['net', 'IS', 'ifrs-full_ProfitLoss', '당기순이익'],
    ['interest', 'IS', 'ifrs-full_InterestExpense', '이자비용'],
    ['ocf', 'CF', 'ifrs-full_CashFlowsFromUsedInOperatingActivities', '영업활동현금흐름'],
    ['icf', 'CF', 'ifrs-full_CashFlowsFromUsedInInvestingActivities', '투자활동현금흐름'],
    ['fcf', 'CF', 'ifrs-full_CashFlowsFromUsedInFinancingActivities', '재무활동현금흐름'],
    ['ppe', 'CF', 'ifrs-full_PurchaseOfPropertyPlantAndEquipment', '유형자산의취득'],
    ['intangible', 'CF', 'ifrs-full_PurchaseOfIntangibleAssets', '무형자산의취득'],
    ['da', 'CF', 'ifrs-full_DepreciationAndAmortization', '감가상각비와무형자산상각비'],
  ];

  const rows = [];
  for (const [k, sj_div, account_id, account_nm] of map) {
    if (curSrc[k] === undefined || curSrc[k] === null) continue;
    const row = {
      sj_div,
      account_id,
      account_nm,
      account_detail: '-',
      thstrm_amount: scale(curSrc[k]),
      frmtrm_amount: scale(prevSrc[k]),
      currency: f.currency,
      bsns_year: f.bsnsYear,
      reprt_code: '11011',
      rcept_no: rceptNo,
    };
    if (k === 'assets' && p2Src.assets !== undefined) {
      row.bfefrmtrm_amount = scale(p2Src.assets);
    }
    rows.push(row);
  }

  if (opts.includeAuditExtras) {
    if (curSrc.op !== undefined) {
      rows.push({
        sj_div: 'IS',
        account_id: 'ifrs-full_EarningsBeforeInterestAndTaxes',
        account_nm: 'EBIT',
        account_detail: '-',
        thstrm_amount: scale(curSrc.op),
        frmtrm_amount: scale(prevSrc.op),
        currency: f.currency,
        bsns_year: f.bsnsYear,
        reprt_code: '11011',
        rcept_no: rceptNo,
      });
    }
    if (curSrc.ncl !== undefined) {
      rows.push({
        sj_div: 'BS',
        account_id: 'custom_NoncurrentDebt',
        account_nm: '비유동이자부채',
        account_detail: '-',
        thstrm_amount: scale(curSrc.ncl),
        frmtrm_amount: scale(prevSrc.ncl),
        currency: f.currency,
        bsns_year: f.bsnsYear,
        reprt_code: '11011',
        rcept_no: rceptNo,
      });
    }
    if (curSrc.currPortionLtDebt !== undefined) {
      rows.push({
        sj_div: 'BS',
        account_id: 'custom_CurrentPortionLtDebt',
        account_nm: '유동성장기부채',
        account_detail: '-',
        thstrm_amount: scale(curSrc.currPortionLtDebt),
        frmtrm_amount: scale(prevSrc.currPortionLtDebt),
        currency: f.currency,
        bsns_year: f.bsnsYear,
        reprt_code: '11011',
        rcept_no: rceptNo,
      });
    }
    if (curSrc.da !== undefined) {
      rows.push({
        sj_div: 'CF',
        account_id: 'ifrs-full_Depreciation',
        account_nm: '감가상각비',
        account_detail: '-',
        thstrm_amount: scale(curSrc.da),
        frmtrm_amount: scale(prevSrc.da),
        currency: f.currency,
        bsns_year: f.bsnsYear,
        reprt_code: '11011',
        rcept_no: rceptNo,
      });
    }
    if (curSrc.net !== undefined) {
      rows.push({
        sj_div: 'IS',
        account_id: 'ifrs-full_ProfitLossFromContinuingOperations',
        account_nm: '계속영업이익',
        account_detail: '-',
        thstrm_amount: scale(curSrc.net),
        frmtrm_amount: scale(prevSrc.net),
        currency: f.currency,
        bsns_year: f.bsnsYear,
        reprt_code: '11011',
        rcept_no: rceptNo,
      });
    }
  }

  return rows;
}

function readZipEntries(zipPath) {
  const buf = fs.readFileSync(zipPath);
  const eocdOffset = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocdOffset < 0) throw new Error('Invalid ZIP: EOCD not found');
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const entries = {};
  let p = cdOffset;
  while (p < cdOffset + cdSize) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const lfhOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf-8', p + 46, p + 46 + nameLen);
    const lfhNameLen = buf.readUInt16LE(lfhOffset + 26);
    const lfhExtraLen = buf.readUInt16LE(lfhOffset + 28);
    const dataStart = lfhOffset + 30 + lfhNameLen + lfhExtraLen;
    const rawData = buf.subarray(dataStart, dataStart + compSize);
    entries[name] = method === 8 ? zlib.inflateRawSync(rawData).toString('utf-8') : rawData.toString('utf-8');
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

test.describe('V64.0 Financial Model Validation — Real Public Filings & Excel/Python Reference', () => {
  test('1. Audited filings accounting identities, ratios, DuPont, non-imputation & V62.3 integrity (Samsung, Apple, MSFT, JPM)', async ({ page }) => {
    await openApp(page);

    for (const key of ['samsung', 'apple', 'microsoft', 'jpmorgan']) {
      const filing = fixture.filings[key];
      const rows = buildFilingRows(key);
      const exp = fixture.expected.accounting[key];

      const actual = await page.evaluate(({ rowsIn, meta }) => {
        const z = analyze(rowsIn);
        const adv = advanced(z);
        const integrity = window.fi623Integrity.validateFiling(rowsIn, meta);
        return {
          mixed: z.mixed,
          bsDiff: z.a.assets.v - z.a.liab.v - z.a.equity.v,
          metrics: Object.fromEntries(z.metrics.map(([name, val]) => [name, val])),
          adv,
          integrity: {
            ok: integrity.ok,
            grade: integrity.dataQuality.grade,
            filingYearDelta: integrity.freshness.filingYearDelta,
            bsDiff: integrity.consistencyChecks.bsDiff,
            issueCodes: integrity.issues.map((x) => x.code),
          },
        };
      }, { rowsIn: rows, meta: { source: 'Open DART 실데이터', fs: filing.fs, year: filing.bsnsYear } });

      expect(actual.mixed).toBe(false);
      expect(actual.bsDiff, `${key} BS A-L-E`).toBe(exp.basic.bsIdentityDiff);
      expect(actual.integrity.ok).toBe(true);
      expect(actual.integrity.bsDiff).toBe(0);
      expect(actual.integrity.filingYearDelta).toBeGreaterThanOrEqual(0);
      if (key === 'jpmorgan') {
        expect(actual.integrity.issueCodes).toContain('INCOMPLETE_CORE_ACCOUNTS');
      } else {
        expect(actual.integrity.issueCodes.filter((c) => c !== 'STALE_FILING')).toEqual([]);
      }

      for (const metricName of ['ROE', 'ROA', '영업이익률', '순이익률', '부채비율', '유동비율', '매출액 증가율', '영업현금흐름률']) {
        expectClose(actual.metrics[metricName], exp.basic[metricName], TOL.T1_RATIO_ABS, `${key}.${metricName}`);
      }
      for (const [advKey, advExp] of Object.entries(exp.advanced)) {
        const tol = advKey === 'nwc' || advKey === 'freeCash' ? TOL.T0_EXACT : TOL.T1_RATIO_ABS;
        expectClose(actual.adv[advKey], advExp, tol, `${key}.adv.${advKey}`);
      }
      if (actual.metrics.ROE !== null) {
        expectClose(actual.adv.roe, actual.metrics.ROE, TOL.T1_RATIO_ABS, `${key} DuPont identity`);
      }
    }

    // Specific non-imputation assertions on real filing gaps:
    // Samsung has no face-of-IS interest line -> coverage null; Apple/MSFT have no separate CF intangible line -> freeCash null; JPM bank -> current ratio & op margin null
    const checks = await page.evaluate(({ samRows, aaplRows, jpmRows }) => ({
      samCov: advanced(analyze(samRows)).coverage,
      aaplFcf: advanced(analyze(aaplRows)).freeCash,
      jpmCur: Object.fromEntries(analyze(jpmRows).metrics.map(([n, v]) => [n, v])),
    }), {
      samRows: buildFilingRows('samsung'),
      aaplRows: buildFilingRows('apple'),
      jpmRows: buildFilingRows('jpmorgan'),
    });
    expect(checks.samCov).toBeNull();
    expect(checks.aaplFcf).toBeNull();
    expect(checks.jpmCur['유동비율']).toBeNull();
    expect(checks.jpmCur['영업이익률']).toBeNull();
  });

  test('2. Real filings Piotroski F-Score, Altman Z/Z′/Z″ (negative RE & bank), and Beneish M-Score reconciliation', async ({ page }) => {
    await openApp(page);

    // A. Piotroski F-Score: Apple 9/9, MSFT 9/9 (real dilution F_EQ_OFFER=0), Samsung 6/6 partial (no imputation)
    const pioActual = await page.evaluate(({ aaplRows, msftRows, samRows, aaplSh, msftSh }) => ({
      apple: window.fi62Advanced.piotroski(aaplRows, { sharesCurrent: aaplSh[0], sharesPrior: aaplSh[1] }),
      msft: window.fi62Advanced.piotroski(msftRows, { sharesCurrent: msftSh[0], sharesPrior: msftSh[1] }),
      samsung: window.fi62Advanced.piotroski(samRows),
    }), {
      aaplRows: buildFilingRows('apple'),
      msftRows: buildFilingRows('microsoft'),
      samRows: buildFilingRows('samsung'),
      aaplSh: [fixture.filings.apple.current.shares, fixture.filings.apple.prior.shares],
      msftSh: [fixture.filings.microsoft.current.shares, fixture.filings.microsoft.prior.shares],
    });

    for (const [actual, exp, label] of [
      [pioActual.apple, fixture.expected.piotroski.apple9of9, 'apple9of9'],
      [pioActual.msft, fixture.expected.piotroski.microsoft9of9, 'microsoft9of9'],
      [pioActual.samsung, fixture.expected.piotroski.samsungPartial, 'samsungPartial'],
    ]) {
      expect(actual.score, `${label}.score`).toBe(exp.score);
      expect(actual.available, `${label}.available`).toBe(exp.available);
      expect(actual.missingCount, `${label}.missingCount`).toBe(exp.missingCount);
      expect(actual.complete, `${label}.complete`).toBe(exp.complete);
      for (const sig of actual.signals) {
        const sExp = exp.signals[sig.id];
        expect(sig.score, `${label}.${sig.id}`).toBe(sExp.score);
        expectClose(sig.current, sExp.current, TOL.T1_RATIO_ABS, `${label}.${sig.id}.cur`);
        expectClose(sig.prior, sExp.prior, TOL.T1_RATIO_ABS, `${label}.${sig.id}.prev`);
      }
    }
    expect(pioActual.msft.signals.find((s) => s.id === 'F_EQ_OFFER')?.score).toBe(0);

    // B. Altman Z / Z' / Z'' via UI on Samsung, Apple (real negative RE), and Microsoft (general Z'')
    await page.evaluate(() => document.querySelector('button.nav-item[data-target="auditRisk"]')?.click());

    const runAltman = async (filingKey, mode, mveOverride = null) => {
      const f = fixture.filings[filingKey];
      const rows = buildFilingRows(filingKey, { includeAuditExtras: true });
      return page.evaluate(({ rowsIn, meta, m, mveVal }) => {
        show(rowsIn, meta);
        document.getElementById('altLoad')?.click();
        const modeEl = document.getElementById('altMode');
        modeEl.value = m;
        modeEl.dispatchEvent(new Event('input'));
        if (mveVal !== null) {
          document.getElementById('alt_mve_0').value = String(mveVal);
        }
        document.getElementById('altNotes').value = 'V64 public filing validation';
        document.getElementById('altConfirm').checked = true;
        document.getElementById('altRun')?.click();
        return {
          scoreText: document.querySelector('#altSummary strong')?.textContent?.trim() || '',
          status: document.getElementById('altStatus')?.textContent || '',
          ratiosText: [...document.querySelectorAll('#altTable tbody tr')].map((tr) => tr.querySelectorAll('td')[2]?.textContent?.trim()),
        };
      }, {
        rowsIn: rows,
        meta: { name: f.name, year: Number(f.bsnsYear), fs: f.fs, source: '공시 검증 픽스처' },
        m: mode,
        mveVal: mveOverride,
      });
    };

    const samPub = await runAltman('samsung', 'public', fixture.scenarios.samsungValuation.altmanPublicMveMillions * 1e6);
    const samPriv = await runAltman('samsung', 'private');
    const aaplPub = await runAltman('apple', 'public', fixture.scenarios.appleValuation.altmanPublicMveDollars);
    const msftGen = await runAltman('microsoft', 'general');

    for (const [actual, exp, label] of [
      [samPub, fixture.expected.altman.samsungPublicZ, 'samsungPublicZ'],
      [samPriv, fixture.expected.altman.samsungPrivateZp, 'samsungPrivateZp'],
      [aaplPub, fixture.expected.altman.applePublicZ, 'applePublicZ'],
      [msftGen, fixture.expected.altman.microsoftGeneralZpp, 'microsoftGeneralZpp'],
    ]) {
      expect(actual.scoreText, `${label} score`).toBe(exp.score4dp);
      expect(actual.status, `${label} zone`).toContain(exp.zone);
      expect(actual.ratiosText, `${label} ratios`).toEqual(exp.ratios4dp);
    }

    // C. Beneish M-Score on Apple FY2024: CF mode 8/8 vs BS mode 7/8 (missing CurrentTaxLiabilities withheld)
    const aaplRowsAudit = buildFilingRows('apple', { includeAuditExtras: true });
    const benRes = await page.evaluate(({ rowsIn, f }) => {
      show(rowsIn, { name: f.name, year: Number(f.bsnsYear), fs: f.fs, source: '공시 검증 픽스처' });
      document.getElementById('msLoad')?.click();

      const runMode = (mode) => {
        document.getElementById('msMode').value = mode;
        document.getElementById('msMode').dispatchEvent(new Event('input'));
        document.getElementById('msNotes').value = 'V64 SEC 10-K Beneish validation';
        document.getElementById('msConfirm').checked = true;
        document.getElementById('msRun')?.click();
        return {
          scoreText: document.querySelector('#msSummary strong')?.textContent?.trim() || '',
          status: document.getElementById('msStatus')?.textContent || '',
          valuesText: [...document.querySelectorAll('#msTable tbody tr')].map((tr) => tr.querySelectorAll('td')[2]?.textContent?.trim()),
        };
      };
      return { cf: runMode('cf'), bs: runMode('bs') };
    }, { rowsIn: aaplRowsAudit, f: fixture.filings.apple });

    const benExp = fixture.expected.beneish.appleCf8of8;
    expect(benRes.cf.scoreText).toBe(benExp.score4dp);
    expect(benRes.cf.status).toContain('8/8 변수 계산');
    expect(benRes.cf.valuesText).toEqual(benExp.values4dp);

    expect(benRes.bs.scoreText).toBe('—');
    expect(benRes.bs.status).toContain('7/8 변수 계산');
    expect(benRes.bs.status).toContain('판정 보류');
  });

  test('3. Valuation engines (DCF/FCFF/FCFE/Hamada/Comps/Reverse/MC/Financial guard) & Excel OOXML live-formula reconciliation', async ({ page }) => {
    await openApp(page);

    const samSc = fixture.scenarios.samsungValuation;
    const aaplSc = fixture.scenarios.appleValuation;
    const samBase = {
      rev: fixture.filings.samsung.current_millions.rev * fixture.filings.samsung.unitMultiplier,
      op: fixture.filings.samsung.current_millions.op * fixture.filings.samsung.unitMultiplier,
    };
    const aaplBase = {
      rev: fixture.filings.apple.current.rev,
      op: fixture.filings.apple.current.op,
    };

    const valOut = await page.evaluate(({ samScIn, aaplScIn, samBaseIn, aaplBaseIn, techCompsIn, jpmCfg }) => {
      const samFcff = window.fi63Valuation.fcffValuation(samScIn, samBaseIn, { exitMultiple: samScIn.exitMultiple });
      const samValBase = valModel(samScIn, samBaseIn);
      const samBreakdown = window.fi62Advanced.dcfBreakdown(samValBase, samBaseIn, { name: '삼성전자' });
      const samFcfe = window.fi63Valuation.fcfeValuation(samScIn, samBaseIn, {
        interestExpense: samScIn.fcfeInterestExpense,
        netBorrowing: samScIn.fcfeNetBorrowing,
      });

      const samUnlevP = { ...samScIn, dw: 0, debt: 0, nonop: 0, claims: 0 };
      const samUnlevFcff = window.fi63Valuation.fcffValuation(samUnlevP, samBaseIn);
      const samUnlevFcfe = window.fi63Valuation.fcfeValuation(samUnlevP, samBaseIn, { interestExpense: 0, netBorrowing: 0 });
      const samRev8 = window.fi63Valuation.reverseDcf(samScIn, samBaseIn, {
        solveFor: 'growth',
        targetPrice: valModel({ ...samScIn, growth: samScIn.reverseTargetGrowthPct }, samBaseIn).price,
      });
      const samMc1 = window.fi63Valuation.monteCarlo(samScIn, samBaseIn, { iterations: 200, seed: 2026064 });
      const samMc2 = window.fi63Valuation.monteCarlo(samScIn, samBaseIn, { iterations: 200, seed: 2026064 });

      const aaplUnlevBeta = window.fi63Valuation.unleverBeta(aaplScIn.hamadaPeer);
      const aaplRelev = window.fi63Valuation.releverBeta({
        unleveredBeta: aaplUnlevBeta.unleveredBeta,
        targetDebtWeight: aaplScIn.hamadaPeer.targetDebtWeight,
        targetTaxRate: aaplScIn.hamadaPeer.targetTaxRate,
        blumeAdjust: false,
      });
      const aaplBlume = window.fi63Valuation.releverBeta({
        unleveredBeta: aaplUnlevBeta.unleveredBeta,
        targetDebtWeight: aaplScIn.hamadaPeer.targetDebtWeight,
        targetTaxRate: aaplScIn.hamadaPeer.targetTaxRate,
        blumeAdjust: true,
      });
      const aaplFcff = window.fi63Valuation.fcffValuation(aaplScIn, aaplBaseIn);
      const aaplFcfe = window.fi63Valuation.fcfeValuation(aaplScIn, aaplBaseIn, { netBorrowing: aaplScIn.fcfeNetBorrowing });
      const aaplUnlevP = { ...aaplScIn, dw: 0, debt: 0, nonop: 0, claims: 0 };
      const aaplUnlevFcff = window.fi63Valuation.fcffValuation(aaplUnlevP, aaplBaseIn);
      const aaplUnlevFcfe = window.fi63Valuation.fcfeValuation(aaplUnlevP, aaplBaseIn, { interestExpense: 0, netBorrowing: 0 });

      const comps = window.fi63Valuation.comparableValuation(techCompsIn.peers, techCompsIn.target);
      const recNonFin = window.fi63Valuation.reconcileModels({
        sector: 'nonfinancial',
        models: [
          { id: 'FCFF_DCF', name: 'FCFF DCF', valid: true, unit: '원', low: samFcff.price * 0.9, mid: samFcff.price, high: samFcff.price * 1.1 },
          { id: 'FCFE_DCF', name: 'FCFE DCF', valid: true, unit: '원', low: samFcfe.price * 0.9, mid: samFcfe.price, high: samFcfe.price * 1.1 },
        ],
        marketPrice: samScIn.price,
      });

      const jpmSuit = window.fi63Valuation.assessSectorSuitability('financial');
      const jpmRec = window.fi63Valuation.reconcileModels({
        sector: 'financial',
        models: [
          { id: 'FCFF_DCF', name: 'FCFF DCF', valid: true, unit: '원', low: 100, mid: 120, high: 140 },
          { id: 'PBR', name: 'PBR', valid: true, unit: '원', low: 550, mid: 620.5644, high: 700 },
        ],
      });
      return {
        samFcff,
        samBreakdown,
        samFcfe,
        samUnlevFcff,
        samUnlevFcfe,
        samRev8,
        samMc1,
        samMc2,
        aaplUnlevBeta,
        aaplRelev,
        aaplBlume,
        aaplFcff,
        aaplFcfe,
        aaplUnlevFcff,
        aaplUnlevFcfe,
        comps,
        recNonFin,
        jpmSuit,
        jpmRec,
      };
    }, {
      samScIn: samSc,
      aaplScIn: aaplSc,
      samBaseIn: samBase,
      aaplBaseIn: aaplBase,
      techCompsIn: fixture.scenarios.techComps,
    });

    // JPM Financial Models (PBR & DDM) via #fi13Panel UI
    const jpmFinOut = await page.evaluate((jpmCfg) => {
      document.querySelector('button.nav-item[data-target="research"]')?.click();
      document.getElementById('f13Capture')?.click();
      document.querySelector('[data-f13tab="advancedvalue"]')?.click();
      for (const cfg of [jpmCfg.pbr, jpmCfg.ddm]) {
        const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v === undefined ? '' : String(v); };
        set('zfinMethod', cfg.method);
        set('zfinBase', cfg.base);
        set('zfinKe', cfg.ke);
        set('zfinG', cfg.g);
        set('zfinMultiple', cfg.multiple);
        set('zfinSource', 'JPM FY24 검증 ' + cfg.method);
        document.getElementById('zfinCalc')?.click();
      }
      const store = JSON.parse(localStorage.getItem('fi.research.v13.local') || '{}');
      const project = Object.values(store.projects || {})[0];
      return project?.extras?.advancedValuation?.financial || [];
    }, fixture.scenarios.jpmFinancial);
    valOut.jpmPbr = jpmFinOut[0]?.equity ?? null;
    valOut.jpmDdm = jpmFinOut[1]?.equity ?? null;

    // Samsung DCF / FCFF / Exit / FCFE / Unlevered Equivalence / Reverse DCF / Seeded MC
    const samExp = fixture.expected.valuation.samsung;
    expectClose(valOut.samFcff.wacc, samExp.levered.wacc, TOL.T1_RATIO_ABS, 'sam.wacc');
    expectClose(valOut.samFcff.ke, samExp.levered.ke, TOL.T1_RATIO_ABS, 'sam.ke');
    expectClose(valOut.samFcff.ev, samExp.levered.ev, TOL.T1_VALUE_ABS, 'sam.ev');
    expectClose(valOut.samFcff.equity, samExp.levered.equity, TOL.T1_VALUE_ABS, 'sam.equity');
    expectClose(valOut.samFcff.price, samExp.levered.price, TOL.T1_VALUE_ABS, 'sam.price');
    expectClose(valOut.samBreakdown.bridgeSteps[0].value, samExp.levered.ev, TOL.T1_VALUE_ABS, 'sam.breakdown.ev');
    expectClose(valOut.samBreakdown.bridgeSteps[4].value, samExp.levered.equity, TOL.T1_VALUE_ABS, 'sam.breakdown.equity');
    expectClose(valOut.samFcff.exitValuation.ev, samExp.levered.exitValuation.ev, TOL.T1_VALUE_ABS, 'sam.exit.ev');
    expectClose(valOut.samFcff.exitValuation.price, samExp.levered.exitValuation.price, TOL.T1_VALUE_ABS, 'sam.exit.price');
    expectClose(valOut.samFcff.exitValuation.impliedPerpetualGrowth, samExp.levered.exitValuation.impliedPerpetualGrowth, TOL.T1_RATIO_ABS, 'sam.exit.impliedG');
    expectClose(valOut.samFcfe.equity, samExp.levered.fcfe.equity, TOL.T1_VALUE_ABS, 'sam.fcfe.equity');
    expectClose(valOut.samFcfe.price, samExp.levered.fcfe.price, TOL.T1_VALUE_ABS, 'sam.fcfe.price');
    expectClose(valOut.samUnlevFcff.equity, samExp.unleveredEquivalence.fcffEquity, TOL.T1_VALUE_ABS, 'sam.unlev.fcff');
    expectClose(valOut.samUnlevFcfe.equity, samExp.unleveredEquivalence.fcfeEquity, TOL.T1_VALUE_ABS, 'sam.unlev.fcfe');
    expectClose(valOut.samUnlevFcff.equity, valOut.samUnlevFcfe.equity, TOL.T1_VALUE_ABS, 'sam.unlev.equiv');
    expect(valOut.samRev8.converged).toBe(true);
    expectClose(valOut.samRev8.impliedValue, samSc.reverseTargetGrowthPct, TOL.T3_ITERATIVE, 'sam.reverseDcf.growth');
    expect(valOut.samMc1.ok).toBe(true);
    expect(valOut.samMc1.validDraws + valOut.samMc1.invalidDraws).toBe(200);
    expect(valOut.samMc1.quantiles.p50).toBe(valOut.samMc2.quantiles.p50);

    // Apple Hamada Beta + FCFF/FCFE + Unlevered Equivalence
    const aaplExp = fixture.expected.valuation.apple;
    expectClose(valOut.aaplUnlevBeta.unleveredBeta, aaplExp.hamada.unleveredBeta, TOL.T1_RATIO_ABS, 'aapl.unleveredBeta');
    expectClose(valOut.aaplRelev.leveredBeta, aaplExp.hamada.releveredBeta, TOL.T1_RATIO_ABS, 'aapl.releveredBeta');
    expectClose(valOut.aaplBlume.leveredBeta, aaplExp.hamada.blumeBeta, TOL.T1_RATIO_ABS, 'aapl.blumeBeta');
    expectClose(valOut.aaplFcff.ev, aaplExp.levered.ev, TOL.T1_VALUE_ABS, 'aapl.ev');
    expectClose(valOut.aaplFcff.equity, aaplExp.levered.equity, TOL.T1_VALUE_ABS, 'aapl.equity');
    expectClose(valOut.aaplFcfe.equity, aaplExp.levered.fcfe.equity, TOL.T1_VALUE_ABS, 'aapl.fcfe.equity');
    expectClose(valOut.aaplUnlevFcff.equity, valOut.aaplUnlevFcfe.equity, TOL.T1_VALUE_ABS, 'aapl.unlev.equiv');

    // Tech Comps + Peer Filtering + No-Averaging Reconciliation
    const tcExp = fixture.expected.valuation.techComps;
    expect(valOut.comps.globalExcluded.length).toBe(tcExp.expectedGlobalExcludedCount);
    expect(valOut.comps.multiples.EV_EBITDA.excluded.length).toBe(tcExp.expectedEvEbitdaExcludedCount);
    for (const mk of ['PER', 'PBR', 'EV_EBITDA', 'EV_EBIT']) {
      expect(valOut.comps.multiples[mk].validCount).toBe(tcExp[mk].validCount);
      expectClose(valOut.comps.multiples[mk].median, tcExp[mk].median, TOL.T1_RATIO_ABS, `comps.${mk}.median`);
      expectClose(valOut.comps.multiples[mk].impliedEquity.mid, tcExp[mk].band.mid.equity, TOL.T1_VALUE_ABS, `comps.${mk}.eq`);
      expectClose(valOut.comps.multiples[mk].impliedPrice.mid, tcExp[mk].band.mid.price, TOL.T1_VALUE_ABS, `comps.${mk}.price`);
    }
    expect(valOut.recNonFin.blendedTarget).toBeUndefined();

    // Financial Sector Guard & JPM DDM / PBR
    expect(valOut.jpmSuit.blockedModels).toEqual(expect.arrayContaining(['FCFF_DCF', 'FCFF_EXIT', 'EV_EBITDA', 'EV_EBIT']));
    expect(valOut.jpmRec.usableCount).toBe(1);
    expect(valOut.jpmRec.items[0].usable).toBe(false);
    expect(valOut.jpmRec.items[0].suitability).toContain('차단');
    expect(valOut.jpmRec.blendedTarget).toBeUndefined();
    expectClose(valOut.jpmPbr, fixture.expected.valuation.jpmFinancial.pbrEquity, TOL.T1_VALUE_ABS, 'jpm.pbr');
    expectClose(valOut.jpmDdm, fixture.expected.valuation.jpmFinancial.ddmEquity, TOL.T1_VALUE_ABS, 'jpm.ddm');

    // Direct Excel OOXML Reference Workbook (.xlsx) Verification
    const xlsxPath = path.join(rootDir, 'docs', 'validation', 'FI_V64_Reference_Workbook.xlsx');
    expect(fs.existsSync(xlsxPath)).toBe(true);
    const zipEntries = readZipEntries(xlsxPath);
    expect(zipEntries['xl/workbook.xml']).toContain('fullCalcOnLoad="1"');
    const expectedSheets = [
      '01_Filings_Data',
      '02_Ratios_DuPont',
      '03_Piotroski_Altman_Beneish',
      '04_DCF_FCFF_FCFE',
      '05_Comps_Financial',
      '06_Tolerances_Limits',
    ];
    for (const sh of expectedSheets) {
      expect(zipEntries['xl/workbook.xml']).toContain(sh);
    }
    const ws4 = zipEntries['xl/worksheets/sheet4.xml'];
    const matchVal = (cellRef) => {
      const m = ws4.match(new RegExp(`<c r="${cellRef}"><f>([^<]+)</f><v>([^<]+)</v></c>`));
      return m ? { formula: m[1], cached: Number(m[2]) } : null;
    };
    const waccCell = matchVal('B22');
    const evCell = matchVal('B30');
    const priceCell = matchVal('B31');
    const fcfeCell = matchVal('D31');
    expect(waccCell?.formula).toContain('B20');
    expectClose(waccCell?.cached ?? null, samExp.levered.wacc, TOL.T1_RATIO_ABS, 'xlsx.sheet4.wacc');
    expectClose(evCell?.cached ?? null, samExp.levered.ev, TOL.T1_VALUE_ABS, 'xlsx.sheet4.ev');
    expectClose(priceCell?.cached ?? null, samExp.levered.price, TOL.T1_VALUE_ABS, 'xlsx.sheet4.price');
    expectClose(fcfeCell?.cached ?? null, samExp.levered.fcfe.equity, TOL.T1_VALUE_ABS, 'xlsx.sheet4.fcfe');
  });
});
