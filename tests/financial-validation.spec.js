import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'financial-validation.json'), 'utf-8')
);

async function openApp(page) {
  await page.route('**/*.supabase.co/**', (route) => route.abort());
  await page.goto('/index.html', { waitUntil: 'networkidle' });
}

function buildSyntheticDartRows(current, prior, currency = 'KRW', overrideCurrencies = {}) {
  const map = [
    ['assets', 'BS', 'ifrs-full_Assets', '자산총계'],
    ['liab', 'BS', 'ifrs-full_Liabilities', '부채총계'],
    ['equity', 'BS', 'ifrs-full_Equity', '자본총계'],
    ['ca', 'BS', 'ifrs-full_CurrentAssets', '유동자산'],
    ['cl', 'BS', 'ifrs-full_CurrentLiabilities', '유동부채'],
    ['inv', 'BS', 'ifrs-full_Inventories', '재고자산'],
    ['cash', 'BS', 'ifrs-full_CashAndCashEquivalents', '현금및현금성자산'],
    ['rev', 'IS', 'ifrs-full_Revenue', '매출액'],
    ['op', 'IS', 'dart_OperatingIncomeLoss', '영업이익'],
    ['net', 'IS', 'ifrs-full_ProfitLoss', '당기순이익'],
    ['interest', 'IS', 'ifrs-full_InterestExpense', '이자비용'],
    ['ocf', 'CF', 'ifrs-full_CashFlowsFromUsedInOperatingActivities', '영업활동현금흐름'],
    ['icf', 'CF', 'ifrs-full_CashFlowsFromUsedInInvestingActivities', '투자활동현금흐름'],
    ['fcf', 'CF', 'ifrs-full_CashFlowsFromUsedInFinancingActivities', '재무활동현금흐름'],
    ['ppe', 'CF', 'ifrs-full_PurchaseOfPropertyPlantAndEquipment', '유형자산의취득'],
    ['intangible', 'CF', 'ifrs-full_PurchaseOfIntangibleAssets', '무형자산의취득'],
  ];
  return map
    .filter(([k]) => current[k] !== undefined && current[k] !== null)
    .map(([k, sj_div, account_id, account_nm]) => ({
      sj_div,
      account_id,
      account_nm,
      thstrm_amount: String(current[k]),
      frmtrm_amount: prior[k] !== undefined && prior[k] !== null ? String(prior[k]) : '',
      currency: overrideCurrencies[k] || currency,
      bsns_year: '2025',
      reprt_code: '11011',
      rcept_no: '20260331000001',
    }));
}

function expectClose(actual, expected, tol = 1e-6) {
  expect(actual).not.toBeNull();
  expect(Number.isFinite(actual)).toBe(true);
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tol);
}

test.describe('V58.0 Independent Financial & Accounting Validation', () => {
  test('1. Financial statement consistency, ratios, DuPont identity, mixed currency, missing/zero denominators, unit & rounding', async ({ page }) => {
    await openApp(page);
    const syn = fixture.statementsAndRatios.syntheticNormal;
    const normalRows = buildSyntheticDartRows(syn.current, syn.prior, 'KRW');

    // A. Normal balanced synthetic company
    const res = await page.evaluate((rows) => {
      const z = analyze(rows);
      const adv = advanced(z);
      return {
        mixed: z.mixed,
        assets: z.a.assets.v,
        liab: z.a.liab.v,
        equity: z.a.equity.v,
        metrics: Object.fromEntries(z.metrics.map(([name, val]) => [name, val])),
        adv,
        rounding: {
          advFmtUp: advFmt(12345678900, '금액', 'KRW'),
          advFmtDown: advFmt(12344000000, '금액', 'KRW'),
          advFmtNull: advFmt(null, '금액', 'KRW'),
          pctRound: percent(15.006),
          vNum: vNumber(1234.567, 2),
        },
      };
    }, normalRows);

    expect(res.mixed).toBe(false);
    expect(res.assets - res.liab - res.equity).toBe(syn.expectedRatios.bsIdentityDiff);

    for (const key of ['ROE', 'ROA', '영업이익률', '순이익률', '부채비율', '유동비율', '매출액 증가율', '영업현금흐름률']) {
      expectClose(res.metrics[key], syn.expectedRatios[key], 1e-9);
    }
    for (const [k, exp] of Object.entries(syn.expectedAdvanced)) {
      expectClose(res.adv[k], exp, 1e-9);
    }
    // DuPont algebraic identity check: margin * turn * mult === ROE
    expectClose(res.adv.roe, res.metrics.ROE, 1e-9);

    // Unit conversion (원 -> 억원) and rounding checks
    expect(res.rounding.advFmtUp).toBe('123.5 억원');
    expect(res.rounding.advFmtDown).toBe('123.4 억원');
    expect(res.rounding.advFmtNull).toBe('—');
    expect(res.rounding.pctRound).toBe('15.01%');
    expect(res.rounding.vNum).toBe('1,234.57');

    // B. Mixed currency MUST nullify all basic & advanced ratios
    const mixedRows = buildSyntheticDartRows(syn.current, syn.prior, 'KRW', { rev: 'USD' });
    const mixedRes = await page.evaluate((rows) => {
      const z = analyze(rows);
      return {
        mixed: z.mixed,
        metrics: z.metrics.map((m) => m[1]),
        adv: Object.values(advanced(z)),
      };
    }, mixedRows);
    expect(mixedRes.mixed).toBe(true);
    expect(mixedRes.metrics.every((v) => v === null)).toBe(true);
    expect(mixedRes.adv.every((v) => v === null)).toBe(true);

    // C. Missing accounts, zero/negative denominators, accounting range (CA < Inventory)
    const edgeCur = {
      ...syn.current,
      equity: -100e8,
      cl: 0,
      net: -50e8,
      interest: 0,
      inv: null, // missing inventory -> quick must be null (no imputation)
    };
    const edgeRows = buildSyntheticDartRows(edgeCur, { ...syn.prior, rev: 0 }, 'KRW');
    const edgeRes = await page.evaluate((rows) => {
      const z = analyze(rows);
      const adv = advanced(z);
      return {
        metrics: Object.fromEntries(z.metrics.map(([name, val]) => [name, val])),
        adv,
      };
    }, edgeRows);
    expect(edgeRes.metrics['부채비율']).toBeNull();
    expect(edgeRes.metrics['유동비율']).toBeNull();
    expect(edgeRes.metrics['매출액 증가율']).toBeNull();
    expect(edgeRes.adv.conversion).toBeNull();
    expect(edgeRes.adv.quick).toBeNull();
    expect(edgeRes.adv.cashRatio).toBeNull();
    expect(edgeRes.adv.coverage).toBeNull();
    expect(edgeRes.adv.ocfLiab).toBeNull();

    // Inventory > Current Assets must return null for quick ratio
    const badInvRows = buildSyntheticDartRows({ ...syn.current, ca: 100e8, inv: 200e8 }, syn.prior, 'KRW');
    const badInvQuick = await page.evaluate((rows) => advanced(analyze(rows)).quick, badInvRows);
    expect(badInvQuick).toBeNull();
  });

  test('2. Basic DCF, FCFF, WACC, Terminal Value, CAPEX, NWC, Bridge, Multiples, Sensitivity & Boundary guards', async ({ page }) => {
    await openApp(page);
    const { base, params, expected } = fixture.basicDcf;

    // A. Direct engine verification against independent Python Decimal fixture
    const out = await page.evaluate(({ p, b }) => {
      const r = valModel(p, b);
      const offsets = [-2, -1, 0, 1, 2];
      const sensPerShare = offsets.map((i) =>
        offsets.map((j) => {
          const v = r.valueAt(r.w.wacc + i * 0.005, r.g + j * 0.005);
          return v ? r.shareValue(v.ev - p.debt + p.nonop - p.claims) : null;
        })
      );
      const sensEv = offsets.map((i) =>
        offsets.map((j) => {
          const v = r.valueAt(r.w.wacc + i * 0.005, r.g + j * 0.005);
          return v ? v.ev : null;
        })
      );
      return {
        ke: r.w.ke, kd: r.w.kd, wacc: r.w.wacc,
        pv: r.pv, tv: r.tv, ev: r.ev,
        equity: r.equity, price: r.price, upside: r.upside,
        market: r.market, mEV: r.mEV, ebitda: r.ebitda,
        per: r.per, pbr: r.pbr, evEbitda: r.evEbitda,
        peerPER: r.peerPER, peerPBR: r.peerPBR, peerEV: r.peerEV,
        forecast: r.forecast,
        sensPerShare,
        sensEv,
      };
    }, { p: params, b: base });

    for (const k of ['ke', 'kd', 'wacc', 'pv', 'tv', 'ev', 'equity', 'price', 'upside', 'market', 'mEV', 'ebitda', 'per', 'pbr', 'evEbitda', 'peerPER', 'peerPBR', 'peerEV']) {
      expectClose(out[k], expected[k], 1e-6);
    }

    // Check every Year 1-5 forecast component (rev, ebit, nopat, da, capex, nwc, fcff, pv)
    expect(out.forecast.length).toBe(5);
    for (let idx = 0; idx < 5; idx++) {
      for (const k of ['rev', 'ebit', 'nopat', 'da', 'capex', 'nwc', 'fcff', 'pv']) {
        expectClose(out.forecast[idx][k], expected.forecast[idx][k], 1e-6);
      }
    }

    // Check all 25 sensitivity cells (both per-share 원 and EV 억원)
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) {
        expectClose(out.sensPerShare[i][j], expected.sensitivityPerShare[i][j], 1e-4);
        expectClose(out.sensEv[i][j], expected.sensitivityEv[i][j], 1e-6);
      }
    }
    // Center cell (2,2) must equal base price / EV
    expectClose(out.sensPerShare[2][2], out.price, 1e-9);
    expectClose(out.sensEv[2][2], out.ev, 1e-9);

    // B. Boundary & error rejection checks (including V58.0 Bug #1 fix: base.rev <= 0)
    const boundaryResults = await page.evaluate(({ p, b }) => {
      const throws = (fn) => {
        try { fn(); return false; } catch { return true; }
      };
      return {
        zeroRev: throws(() => valModel(p, { rev: 0, op: 0 })),
        negRevNegMargin: throws(() => valModel({ ...p, margin: -10 }, { rev: -1e11, op: 0 })),
        growthMinus100: throws(() => valModel({ ...p, growth: -100 }, b)),
        marginOver100: throws(() => valModel({ ...p, margin: 101 }, b)),
        negCapex: throws(() => valModel({ ...p, capex: -1 }, b)),
        negDa: throws(() => valModel({ ...p, da: -0.1 }, b)),
        negNwc: throws(() => valModel({ ...p, nwc: -1 }, b)),
        waccEqTg: throws(() => valModel({ ...p, tg: 8.0 }, b)),
        negYear5Fcff: throws(() => valModel({ ...p, capex: 30 }, b)),
        floatShares: throws(() => valModel({ ...p, shares: 1000.5 }, b)),
        zeroShares: throws(() => valModel({ ...p, shares: 0 }, b)),
        negDebt: throws(() => valModel({ ...p, debt: -1 }, b)),
        negEquityPriceNull: valModel({ ...p, debt: 5000 }, b).price === null,
        missingBridgeNull: (() => {
          const r = valModel({ ...p, debt: null }, b);
          return r.bridge === false && r.equity === null && r.price === null;
        })(),
      };
    }, { p: params, b: base });

    for (const [name, passed] of Object.entries(boundaryResults)) {
      expect(passed, `Boundary check failed: ${name}`).toBe(true);
    }

    // C. UI rendering of 5x5 sensitivity table & unit switch (주당 가치 원 vs 영업가치 억원)
    await page.evaluate(({ p, b }) => {
      document.querySelector('button.nav-item[data-target="valuation"]')?.click();
      valBase = { ...valBase, rev: b.rev, op: b.op, currency: 'KRW', valid: true };
      for (const [k, v] of Object.entries(p)) {
        const el = document.getElementById('val_' + k);
        if (el) el.value = v === null ? '' : String(v);
      }
      document.getElementById('valCalc')?.click();
    }, { p: params, b: base });

    await expect(page.locator('#valSensLabel')).toContainText('주당 가치 (원)');
    const centerText = (await page.locator('#valSensitivity td.center').textContent())?.trim();
    expect(centerText).toBe(Math.round(expected.price).toLocaleString('ko-KR'));

    // Clear debt -> sensitivity must switch to 영업가치 (억원)
    await page.evaluate(() => {
      document.getElementById('val_debt').value = '';
      document.getElementById('valCalc')?.click();
    });
    await expect(page.locator('#valSensLabel')).toContainText('영업가치 (억원)');
    const centerEvText = (await page.locator('#valSensitivity td.center').textContent())?.trim();
    expect(centerEvText).toBe(
      expected.ev.toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    );
  });

  test('3. Advanced DCF (ROIC Terminal Value), DDM/FCFE/PBR, SOTP, Sensitivity & QA42 Independent Recalc via UI', async ({ page }) => {
    await openApp(page);
    const { dcfInput, expectedDcf, financialCases, sotpCase } = fixture.advancedValuation;

    // Capture the synthetic filing before opening advanced valuation.
    await page.evaluate(() => {
      document.getElementById('demo').click();
      document.querySelector('button.nav-item[data-target="research"]')?.click();
    });
    await page.locator('#f13Capture').click();
    await expect(page.locator('#f13Projects')).not.toHaveValue('');
    await page.evaluate(() => {
      document.querySelector('[data-f13tab="advancedvalue"]').click();
    });

    // Populate advanced DCF inputs & varying 5-year forecast rows
    await page.evaluate((inp) => {
      const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = String(val);
      };
      set('zbase', inp.base);
      set('zvdate', '2025-12-31');
      set('zmarketDate', '2025-12-31');
      set('zsector', 'nonfinancial');
      set('zvsource', '합성 검증 시나리오');
      set('zmarketSource', '합성 자본비용 가정');
      set('zyears', String(inp.rows.length));
      set('zfg', inp.rows[0].growth);
      set('zfm', inp.rows[0].margin);
      set('zft', inp.rows[0].tax);
      set('zfd', inp.rows[0].da);
      set('zfc', inp.rows[0].capex);
      set('zfn', inp.rows[0].nwc);
      document.getElementById('zfill')?.click();

      // Fill per-year varying forecast table inputs
      for (const el of document.querySelectorAll('#zforecastInput input')) {
        const rowIdx = Number(el.dataset.zrow);
        const key = el.dataset.zfield;
        if (inp.rows[rowIdx] && key && inp.rows[rowIdx][key] !== undefined) {
          el.value = String(inp.rows[rowIdx][key]);
        }
      }

      set('zrf', inp.rf);
      set('zerp', inp.erp);
      set('zbeta', inp.beta);
      set('zkd', inp.kd);
      set('zdw', inp.dw);
      set('ztax', inp.tax);
      set('zg', inp.g);
      set('zroic', inp.roic);
      set('ztm', inp.tm);
      set('ztt', inp.tt);
      set('zdebt', inp.debt);
      set('znonop', inp.nonop);
      set('zclaims', inp.claims);
      set('zshares', inp.shares);
      set('zprice', inp.price);
      document.getElementById('zvconfirm').checked = true;
      document.getElementById('zcalc')?.click();
    }, dcfInput);

    // Read saved advancedValuation run from localStorage to verify exact floating-point agreement
    const advDcfStored = await page.evaluate(() => {
      const store = JSON.parse(localStorage.getItem('fi.research.v13.local') || '{}');
      const project = Object.values(store.projects || {})[0];
      return {
        run: project?.extras?.advancedValuation?.runs?.at(-1)?.r || null,
        sensRows: [...document.querySelectorAll('#zsensitivity tbody tr')].map((tr) =>
          [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())
        ),
      };
    });

    expect(advDcfStored.run).not.toBeNull();
    for (const k of ['ke', 'kd', 'wacc', 'reinvest', 'tRev', 'tNOPAT', 'tFCFF', 'terminal', 'pv', 'tv', 'ev', 'equity', 'price']) {
      expectClose(advDcfStored.run[k], expectedDcf[k], 1e-6);
    }
    // Sensitivity table must have 5 rows (WACC ±1%p) and 5 data columns (+ 1 row label)
    expect(advDcfStored.sensRows.length).toBe(5);

    // Run Financial models (DDM, FCFE, PBR)
    for (const fc of financialCases) {
      await page.evaluate((c) => {
        const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v === undefined ? '' : String(v); };
        set('zfinMethod', c.method);
        set('zfinBase', c.base);
        set('zfinKe', c.ke);
        set('zfinG', c.g);
        set('zfinMultiple', c.multiple);
        set('zfinSource', '합성 검증 ' + c.method);
        document.getElementById('zfinCalc')?.click();
      }, fc);
    }

    // Run SOTP model
    await page.evaluate((s) => {
      const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = String(v); };
      set('zsotp', s.csv);
      set('zparentAdjust', s.adjust);
      set('zparentClaims', s.claims);
      set('zsotpShares', s.shares);
      set('zsotpSource', '합성 SOTP 검증');
      document.getElementById('zsotpConfirm').checked = true;
      document.getElementById('zsotpCalc')?.click();
    }, sotpCase);

    // Verify stored financial & SOTP outputs + run QA42 independent verification
    const finSotpQa = await page.evaluate(() => {
      const store = JSON.parse(localStorage.getItem('fi.research.v13.local') || '{}');
      const project = Object.values(store.projects || {})[0];
      document.querySelector('[data-f13tab="validation"]')?.click();
      document.getElementById('f42Run')?.click();
      return {
        financial: project?.extras?.advancedValuation?.financial || [],
        sotp: project?.extras?.advancedValuation?.sotp?.at(-1) || null,
        qaStatus: document.getElementById('f42Status')?.textContent || '',
      };
    });

    expect(finSotpQa.financial.length).toBe(3);
    financialCases.forEach((fc, idx) => {
      expectClose(finSotpQa.financial[idx].equity, fc.expectedEquity, 1e-6);
    });
    expectClose(finSotpQa.sotp.equity, sotpCase.expectedEquity, 1e-6);
    expectClose(finSotpQa.sotp.price, sotpCase.expectedPrice, 1e-6);
    expect(finSotpQa.qaStatus).toContain('불일치 0건');
  });

  test('4. Altman Z-Score (Z, Z′, Z″), missing values, accounting range checks & Bug #2 regression (TL=0, CL>0)', async ({ page }) => {
    await openApp(page);
    const { accounts, expected } = fixture.altman;

    await page.evaluate(() => {
      document.querySelector('button.nav-item[data-target="auditRisk"]')?.click();
      document.getElementById('altLoad')?.click();
    });

    const runAltmanCase = async (mode, accOverride) => {
      return page.evaluate(({ m, acc }) => {
        document.getElementById('altMode').value = m;
        document.getElementById('altMode').dispatchEvent(new Event('input'));
        for (const [k, v] of Object.entries(acc)) {
          const el = document.getElementById('alt_' + k + '_0');
          if (el) el.value = v === null ? '' : String(v);
        }
        document.getElementById('altNotes').value = '합성 검증 케이스';
        document.getElementById('altConfirm').checked = true;
        document.getElementById('altRun')?.click();

        const summary = [...document.querySelectorAll('#altSummary strong')].map((s) => s.textContent.trim());
        const status = document.getElementById('altStatus')?.textContent || '';
        const rows = [...document.querySelectorAll('#altTable tbody tr')].map((tr) =>
          [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())
        );
        return { summary, status, rows };
      }, { m: mode, acc: accOverride });
    };

    // A. Verify all 3 models (Z, Z', Z'') against independent Python Decimal expected values
    for (const mode of ['public', 'private', 'general']) {
      const r = await runAltmanCase(mode, accounts);
      const exp = expected[mode];
      expect(r.summary[0]).toBe(exp.score.toFixed(4));
      expect(r.status).toContain(exp.zone);
      expect(r.rows.length).toBe(exp.ratios.length);
      exp.ratios.forEach((ratioVal, idx) => {
        expect(r.rows[idx][2]).toBe(ratioVal.toFixed(4));
      });
    }

    // B. Missing MVE in public Z -> X4 must be '—', score '—', '판정 보류' (no imputation)
    const missingMve = await runAltmanCase('public', { ...accounts, mve: null });
    expect(missingMve.summary[0]).toBe('—');
    expect(missingMve.rows[3][2]).toBe('—');
    expect(missingMve.status).toContain('판정 보류');
    expect(missingMve.status).toContain('4/5 변수 계산');

    // C. Accounting range violation: CA > TA -> X1 must be '—'
    const badCa = await runAltmanCase('private', { ...accounts, ca: 2500 });
    expect(badCa.summary[0]).toBe('—');
    expect(badCa.rows[0][2]).toBe('—');
    expect(badCa.status).toContain('판정 보류');

    // D. V58.0 Bug #2 regression: TL = 0 while CL = 200 (impossible CL > TL) -> X1 MUST be '—'
    const zeroTlWithCl = await runAltmanCase('private', { ...accounts, tl: 0, cl: 200 });
    expect(zeroTlWithCl.summary[0]).toBe('—');
    expect(zeroTlWithCl.rows[0][2]).toBe('—');
    expect(zeroTlWithCl.rows[3][2]).toBe('—');
    expect(zeroTlWithCl.status).toContain('판정 보류');
  });

  test('5. Beneish M-Score (bs accruals & cf variant) and missing variable guard', async ({ page }) => {
    await openApp(page);
    const { accounts, expected } = fixture.beneish;

    await page.evaluate(() => {
      document.querySelector('button.nav-item[data-target="auditRisk"]')?.click();
    });
    // Exercise the visible audit panel and verify that the filing populated the inputs.
    await page.locator('button[aria-controls="msPanel"]').click();
    await expect(page.locator('#msPanel')).toBeVisible();
    await page.locator('#msLoad').click();
    await expect(page.locator('#ms_ar_0')).toBeVisible();

    const runBeneish = async (mode, accOverride) => {
      await page.evaluate(({ m, acc }) => {
        document.getElementById('msMode').value = m;
        document.getElementById('msMode').dispatchEvent(new Event('input'));
        for (const [k, pair] of Object.entries(acc)) {
          [0, 1].forEach((idx) => {
            const el = document.getElementById(`ms_${k}_${idx}`);
            el.value = pair[idx] === null ? '' : String(pair[idx]);
          });
        }
        document.getElementById('msNotes').value = '합성 Beneish 검증';
        document.getElementById('msConfirm').checked = true;
      }, { m: mode, acc: accOverride });
      await page.locator('#msRun').click();
      await expect(page.locator('#msSummary strong').first()).toBeVisible();
      return page.evaluate(() => {
        const summary = [...document.querySelectorAll('#msSummary strong')].map((s) => s.textContent.trim());
        const status = document.getElementById('msStatus')?.textContent || '';
        const rows = [...document.querySelectorAll('#msTable tbody tr')].map((tr) =>
          [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())
        );
        return { summary, status, rows };
      });
    };

    for (const mode of ['bs', 'cf']) {
      const r = await runBeneish(mode, accounts);
      const exp = expected[mode];
      expect(r.summary[0]).toBe(exp.score.toFixed(4));
      expect(r.status).toContain('8/8 변수 계산');
      expect(r.rows.length).toBe(8);
      exp.values.forEach((v, idx) => {
        expect(r.rows[idx][2]).toBe(v.toFixed(4));
      });
    }

    // Missing current AR -> DSRI withheld, 7/8 calculated, 판정 보류
    const missingAr = await runBeneish('bs', { ...accounts, ar: [null, 140] });
    expect(missingAr.summary[0]).toBe('—');
    expect(missingAr.status).toContain('판정 보류');
    expect(missingAr.status).toContain('7/8 변수 계산');
  });
});
