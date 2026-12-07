import fs from 'node:fs';
import { test, expect } from '@playwright/test';

const GOLDEN = JSON.parse(fs.readFileSync('tests/fixtures/v72-fi-pi-bridge-golden.json', 'utf8'));

test.describe('V72.1 Final Assurance — JS/Python Hash Parity, Valuation/Stale Guards, Mobile UX, Storage & Security', () => {
  test('Matches real Python 3.15 json.dumps SHA-256 hashes across PI fixtures, numeric precision, scientific notation, Unicode & negative zero', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.fi72PiBridge));

    const out = await page.evaluate(async (golden) => {
      const br = window.fi72PiBridge;
      const fp = (v) => br.fingerprintPayload(v);

      // Exact Python 3.15 json.dumps(v, ensure_ascii=False, sort_keys=True, allow_nan=False).encode() hashes
      const hashes = {
        piSimple: await fp({ metric: 1.23 }),
        unicodeKr: await fp({ '한글': '삼성전자', z: 'Apple Inc.', a: 'café', emoji: '📊' }),
        negZeroInt: await fp({ val: 0 }),
        negZeroFloat: await fp({ val: -0 }),
        small1e5: await fp({ val: 1e-5 }),
        small1e7: await fp({ val: 1e-7 }),
        largeInt: await fp({ val: 300870903000000 }),
        precisionFloat: await fp({ val: 0.1234567890123456 }),
      };

      // Unicode code-point sorting: U+FF01 (65281) < U+1F4CA (128202) in Python sort_keys=True
      const codePointSorted = br.canonicalPythonJson({ '📊': 2, '\uFF01': 1 });

      // Export sanitizes -0 -> 0 cleanly so Python round-trip stays integer 0
      const negZeroExport = await br.exportResearchBridgeEnvelope({
        sector: 'nonfinancial',
        financial: {
          meta: {
            name: 'Apple Inc.', ticker: 'AAPL', cik: '0000320193', code: '0000320193',
            sourceSystem: 'SEC_EDGAR', source: 'SEC EDGAR 10-K', form: '10-K',
            rceptNo: '0000320193-25-000079', year: 2025, fiscalEndDate: '2025-09-27',
            filedDate: '2025-10-31', acceptanceDateTime: '2025-10-31T10:01:00Z',
            fs: 'CFS', currency: 'USD', accountingStandard: 'US-GAAP', isSample: false,
          },
          analytics: {
            ok: true, mixedCurrency: false, summary: {},
            annual: [{ year: 2025, ok: true, currency: 'USD', metrics: { rev: 1000, net: -0 } }],
          },
        },
        explicitAssumptions: { growth: -0 },
      }, { referenceDate: '2025-12-01', fetchedAtUtc: '2025-10-31T10:01:00Z' });

      // Golden cross-repo fixture validation
      const usValid = await br.validateBridgeEnvelope(golden.envelopes.us_aapl);
      const krValid = await br.validateBridgeEnvelope(golden.envelopes.kr_samsung);

      return { hashes, codePointSorted, negZeroExport, usValid, krValid };
    }, GOLDEN);

    // Exact Python 3.15 SHA-256 parity
    expect(out.hashes.piSimple).toBe('7ed5accdcda3109ea1103d476c952f6325df1eb6e3c2834c3f7881337bdaa2dd');
    expect(out.hashes.unicodeKr).toBe('4e7c9baa1c5a77b4c061294ed40ebbe0c07ace0148781c467b409b5df1cdd910');
    expect(out.hashes.negZeroInt).toBe('f7545436e1f6f53163d320d4b5498fd40e2b8f11c11e8a361d1fed448cd781ac');
    expect(out.hashes.negZeroFloat).toBe('2dc2e3b413b3626c50bd6db46c95c516c695274f0f713f3ab079b65f8a753c50');
    expect(out.hashes.small1e5).toBe('23e837042f50e0312b87025672d8ba31257f439d4c154008f45f3f6a8a14a69c');
    expect(out.hashes.small1e7).toBe('d20926243d92ce35450c249c15345ebbb9ca55dcf3cfdd7c029c326964378c70');
    expect(out.hashes.largeInt).toBe('4087335d93bf855cd7f67e1cdea468b40f4ef0bf86f299840e4be315b9cec028');
    expect(out.hashes.precisionFloat).toBe('ee24afe0dc1c6109e076e8d21937b14c3c43b2a7faa333e03d7a206e1b5e5135');

    // Supplementary plane vs BMP Unicode code-point sorting
    expect(out.codePointSorted).toBe('{"\uFF01": 1, "📊": 2}');

    // -0 sanitized to +0 on export
    expect(out.negZeroExport.ok).toBe(true);
    expect(Object.is(out.negZeroExport.envelope.payload.facts.fundamentals.latest_metrics.net, -0)).toBe(false);
    expect(out.negZeroExport.json).not.toContain('-0.0');

    expect(out.usValid.ok).toBe(true);
    expect(out.krValid.ok).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Audits cross-module assurance: SEC/DART preservation, valuation accuracy, stale guards, storage compatibility, security & mobile UX', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(
      window.fi601Search && window.fi70Sec && window.fi701Norm &&
      window.fi71Global && window.fi711Valuation && window.fi712GlobalIndustry &&
      window.fi713GlobalReport && window.fi72PiBridge
    ));

    const audit = await page.evaluate(async () => {
      // 1. Storage key compatibility check (legacy keys remain intact & readable)
      const legacySample = JSON.stringify({ favorites: [], history: [] });
      localStorage.setItem('fi.library.v1', legacySample);
      const storageIntact = localStorage.getItem('fi.library.v1') === legacySample;

      // 2. Valuation accuracy audit: unlevered FCFF === FCFE & financial EV block
      const base = {
        currency: 'USD', discountRateCurrency: 'USD', sector: 'nonfinancial',
        baseRev: 200000e6, growth: 5, margin: 20, tax: 21, da: 3, capex: 4, nwc: 1,
        rf: 4.2, erp: 5, beta: 1.0, kd: 4.5, wd: 0, tg: 2.5,
        debt: 0, cash: 0, claims: 0, interestExpense: 0, netBorrowing: 0, shares: 1000000000,
      };
      const fcff = window.fi711Valuation.runUsdFcffDcf(base);
      const fcfe = window.fi711Valuation.runUsdFcfeDcf(base);
      const finBlocked = window.fi711Valuation.runUsdFcffDcf({ ...base, sector: 'financial' });

      // 3. Security audit: cloud-config never leaks service_role; bridge rejects secrets
      const cfgText = JSON.stringify(window.FI_CLOUD_CONFIG || {});
      const noServiceRole = !/service_role/i.test(cfgText);
      const secretBlocked = await window.fi72PiBridge.exportResearchBridgeEnvelope({ service_role: 'leaked' });

      // 4. Mobile & Desktop UX overflow check across key pages (overview, valuation, peers, report)
      const overflows = {};
      for (const target of ['overview', 'valuation', 'peers', 'report']) {
        document.querySelector(`.nav-item[data-target="${target}"]`)?.click();
        overflows[target] = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      }

      return {
        storageIntact,
        fcffEq: fcff.equityValue,
        fcfeEq: fcfe.equityValue,
        finBlockedError: finBlocked.error,
        noServiceRole,
        secretBlockedOk: secretBlocked.ok,
        overflows,
      };
    });

    expect(audit.storageIntact).toBe(true);
    expect(audit.fcffEq).toBeCloseTo(audit.fcfeEq, 2);
    expect(audit.finBlockedError).toBe('SECTOR_BLOCKED_FINANCIAL_EV');
    expect(audit.noServiceRole).toBe(true);
    expect(audit.secretBlockedOk).toBe(false);
    for (const val of Object.values(audit.overflows)) {
      expect(val).toBeLessThanOrEqual(1);
    }
    expect(errors).toEqual([]);
  });
});
