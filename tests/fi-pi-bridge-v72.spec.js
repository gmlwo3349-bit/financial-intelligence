import fs from 'node:fs';
import { test, expect } from '@playwright/test';

const GOLDEN = JSON.parse(fs.readFileSync('tests/fixtures/v72-fi-pi-bridge-golden.json', 'utf8'));

test.describe('V72.0 FI–PI Research Bridge — fi_pi.research_bridge.v1 Cross-Repository Contract', () => {
  test('Exports deterministic US & KR fi_pi.research_bridge.v1 envelopes matching PI contract, exact 16 keys, SHA-256 & cross-repo fixtures', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.fi72PiBridge));

    const out = await page.evaluate(async (golden) => {
      const br = window.fi72PiBridge;

      // 1. Validate cross-repository golden fixtures (US AAPL + KR Samsung)
      const valUsGolden = await br.validateBridgeEnvelope(golden.envelopes.us_aapl);
      const valKrGolden = await br.validateBridgeEnvelope(golden.envelopes.kr_samsung);

      // 2. Export live US AAPL envelope and verify exact SHA-256 parity with golden
      const usExport = await br.exportResearchBridgeEnvelope({
        sector: 'nonfinancial',
        financial: {
          meta: {
            name: 'Apple Inc. (AAPL)', ticker: 'AAPL', cik: '0000320193', code: '0000320193',
            sourceSystem: 'SEC_EDGAR', source: 'SEC EDGAR 10-K (US-GAAP)', form: '10-K',
            rceptNo: '0000320193-25-000079', year: 2025, fiscalEndDate: '2025-09-27',
            filedDate: '2025-10-31', acceptanceDateTime: '2025-10-31T10:01:00Z',
            fs: 'CFS', currency: 'USD', accountingStandard: 'US-GAAP', isSample: false,
          },
          analytics: {
            ok: true, mixedCurrency: false, summary: { validYearsCount: 2 },
            annual: [
              { year: 2024, ok: true, currency: 'USD', metrics: { rev: 391035000000 } },
              {
                year: 2025, ok: true, currency: 'USD',
                metrics: { rev: 416161000000, op: 133050000000, net: 112010000000, assets: 380000000000, equityTotal: 70000000000, ocf: 128000000000, fcfCash: 117500000000 },
                ratios: { opMargin: 31.97, netMargin: 26.92 },
              },
            ],
          },
        },
        explicitAssumptions: { growth: 6, margin: 30, tax: 21, rf: 4.25, erp: 5, beta: 1.1, tg: 2.5 },
        valuation: {
          fcff: { ok: true, currency: 'USD', perShare: 182.45 },
          reverseDcf: { ok: true, currency: 'USD', impliedGrowthPct: 6.1 },
          monteCarlo: { ok: true, currency: 'USD', stats: { p10: 145.5, p50: 181.2, p90: 225.8 } },
        },
      }, { referenceDate: '2025-12-01', fetchedAtUtc: '2025-10-31T10:01:00Z' });

      // 3. Verify canonicalPythonJson matches Python default separators (", ", ": ") + sorted keys
      const canonSample = br.canonicalPythonJson({ b: 2, a: [1, '한글', null] });

      // 4. Lazy UI panel mount on report page & zero overflow
      document.querySelector('.nav-item[data-target="report"]')?.click();
      const panel = br.mountPanel();
      const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;

      return { valUsGolden, valKrGolden, usExport, canonSample, hasPanel: !!panel, overflow };
    }, GOLDEN);

    expect(out.valUsGolden.ok).toBe(true);
    expect(out.valKrGolden.ok).toBe(true);
    expect(out.usExport.ok).toBe(true);

    const env = out.usExport.envelope;
    expect(Object.keys(env).sort()).toEqual(Object.keys(GOLDEN.envelopes.us_aapl).sort());
    expect(env.schema).toBe('fi_pi.research_bridge.v1');
    expect(env.version).toBe(1);
    expect(env.producer).toBe('financial-intelligence');
    expect(env.research_only).toBe(true);
    expect(env.trading_execution_allowed).toBe(false);
    expect(env.market).toBe('US');
    expect(env.currency).toBe('USD');
    expect(env.calendar).toBe('XNYS');
    expect(env.payload.facts.tier).toBe('VERIFIED_DISCLOSURE_FACTS');
    expect(env.payload.estimates.tier).toBe('MODEL_ESTIMATES_AND_ASSUMPTIONS');
    expect(env.payload.estimates.blended_target_price).toBeNull();
    expect(env.payload_sha256).toBe(GOLDEN.envelopes.us_aapl.payload_sha256);

    // Exact Python json.dumps default separator format
    expect(out.canonSample).toBe('{"a": [1, "한글", null], "b": 2}');

    expect(out.hasPanel).toBe(true);
    expect(out.overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('Rejects forbidden credential/PII keys, stale/mixed/sample data, tampered SHA-256 & trading_execution_allowed=true', async ({ page }) => {
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.fi72PiBridge));

    const guards = await page.evaluate(async (golden) => {
      const br = window.fi72PiBridge;
      const baseCtx = {
        sector: 'nonfinancial',
        financial: {
          meta: {
            name: 'Apple Inc.', cik: '0000320193', code: '0000320193', sourceSystem: 'SEC_EDGAR',
            source: 'SEC EDGAR 10-K', form: '10-K', rceptNo: '0000320193-25-000079',
            year: 2025, fiscalEndDate: '2025-09-27', filedDate: '2025-10-31',
            acceptanceDateTime: '2025-10-31T10:01:00Z', fs: 'CFS', currency: 'USD',
            accountingStandard: 'US-GAAP', isSample: false,
          },
          analytics: { ok: true, mixedCurrency: false, summary: {}, annual: [{ year: 2025, ok: true, currency: 'USD', metrics: { rev: 100 } }] },
        },
      };

      const tamperedEnv = JSON.parse(JSON.stringify(golden.envelopes.us_aapl));
      tamperedEnv.payload.estimates.valuation.fcff_per_share = 999.99;

      const tradingEnv = JSON.parse(JSON.stringify(golden.envelopes.us_aapl));
      tradingEnv.trading_execution_allowed = true;

      const extraKeyEnv = { ...golden.envelopes.us_aapl, unexpected_key: 123 };

      return {
        // 1. Credential / PII leakage blocked
        credToken: await br.exportResearchBridgeEnvelope({ ...baseCtx, access_token: 'secret-jwt' }, { referenceDate: '2025-12-01' }),
        credEmail: await br.exportResearchBridgeEnvelope({ ...baseCtx, explicitAssumptions: { email: 'user@example.com' } }, { referenceDate: '2025-12-01' }),
        // 2. Sample data blocked
        sample: await br.exportResearchBridgeEnvelope({ ...baseCtx, isSample: true }, { referenceDate: '2025-12-01' }),
        // 3. Mixed currency blocked
        mixed: await br.exportResearchBridgeEnvelope({ ...baseCtx, financial: { ...baseCtx.financial, analytics: { ...baseCtx.financial.analytics, mixedCurrency: true } } }, { referenceDate: '2025-12-01' }),
        // 4. Stale filing blocked
        stale: await br.exportResearchBridgeEnvelope({ ...baseCtx, financial: { ...baseCtx.financial, meta: { ...baseCtx.financial.meta, filedDate: '2023-01-10' } } }, { referenceDate: '2025-12-01' }),
        // 5. Tampered SHA-256 rejected
        tampered: await br.validateBridgeEnvelope(tamperedEnv),
        // 6. trading_execution_allowed=true rejected
        trading: await br.validateBridgeEnvelope(tradingEnv),
        // 7. Unknown top-level key rejected (strict PI 16-key contract)
        extraKey: await br.validateBridgeEnvelope(extraKeyEnv),
      };
    }, GOLDEN);

    expect(guards.credToken.ok).toBe(false);
    expect(guards.credToken.errors[0]).toContain('FORBIDDEN_CREDENTIAL_KEY_DETECTED');
    expect(guards.credEmail.ok).toBe(false);
    expect(guards.credEmail.errors[0]).toContain('FORBIDDEN_CREDENTIAL_KEY_DETECTED');
    expect(guards.sample.ok).toBe(false);
    expect(guards.sample.errors).toContain('SAMPLE_OR_SYNTHETIC_DATA_BLOCKED');
    expect(guards.mixed.ok).toBe(false);
    expect(guards.mixed.errors).toContain('MIXED_CURRENCY_BLOCKED');
    expect(guards.stale.ok).toBe(false);
    expect(guards.stale.errors[0]).toContain('STALE_FILING_BLOCKED');
    expect(guards.tampered.ok).toBe(false);
    expect(guards.tampered.errors).toContain('PAYLOAD_SHA256_MISMATCH');
    expect(guards.trading.ok).toBe(false);
    expect(guards.trading.errors).toContain('RESEARCH_ONLY_AND_NO_TRADING_VIOLATED');
    expect(guards.extraKey.ok).toBe(false);
    expect(guards.extraKey.errors[0]).toContain('UNKNOWN_ENVELOPE_KEYS');
  });
});
