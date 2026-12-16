import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import {
  AI_DISCLOSURE_BUILD_LOCK,
  AI_DISCLOSURE_SPEC,
  AccountScopedDisclosureCache,
  MonthlyBudgetLedger,
  TransactionalCasBudgetStore,
  extractVerifiedUsage,
  handleAiDisclosureProxy,
  verifyApprovalProof,
} from '../supabase/functions/fi-api/ai-disclosure-proxy.ts';
import { handleFiApiRequest } from '../supabase/functions/fi-api/index.ts';

const fixture = JSON.parse(
  fs.readFileSync(path.resolve('tests/fixtures/v73-ai-disclosure-mock.json'), 'utf8'),
);

const ALLOWED_ORIGIN = 'https://gmlwo3349-bit.github.io';
const UNLOCKED_ENV = {
  ALLOWED_ORIGINS: ALLOWED_ORIGIN,
  GEMINI_API_KEY: 'MOCK_SERVER_ONLY_PLACEHOLDER_NOT_REAL',
  AI_DISCLOSURE_BUILD_LOCK: AI_DISCLOSURE_BUILD_LOCK.unlockRequiredValue,
  AI_MONTHLY_CAP_KRW: '3000',
  AI_FX_KRW_PER_USD: '1450',
};
const VALID_PROOF = {
  approvalId: 'APR-V73-UNIT-001',
  approvedBy: 'owner-verified',
  approvedAt: '2026-12-16T03:00:00Z',
  scope: 'PHASE_2_LIVE_BRIDGE',
  budgetCapKrw: 3000,
  proofSha256: '2222222222222222222222222222222222222222222222222222222222222222',
};

const VALID_PARAMS = {
  source: 'DART',
  corpId: fixture.syntheticBundle.corpId,
  rceptNo: fixture.syntheticBundle.rceptNo,
  priorRceptNo: fixture.syntheticBundle.priorFiling.rceptNo,
  fiscalYear: '2025',
  fsDiv: 'CFS',
  targetSections: [...AI_DISCLOSURE_SPEC.allowedDomains],
  modelId: 'gemini-3.5-flash-lite',
};

function makeReq(body, token = 'jwt-a') {
  return new Request('https://mock.supabase.co/functions/v1/fi-api', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ALLOWED_ORIGIN,
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
}

const mockAuth = async (req) => {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/, '');
  if (t === 'jwt-a') return { ok: true, userId: 'uid-a' };
  if (t === 'jwt-b') return { ok: true, userId: 'uid-b' };
  if (t === 'jwt-c') return { ok: true, userId: 'uid-c' };
  return { ok: false, error: 'INVALID_JWT' };
};

test.describe('V73.0 Server Reference Proxy — Unit, Multi-Instance CAS Concurrency, Retry & Freeze Counterexamples', () => {
  test('Default-disabled BUILD_LOCK blocks all production AI calls (0 official fetches, 0 Gemini calls) and requires persistent store in liveMode', async () => {
    let fetcherCalls = 0;
    let geminiCalls = 0;
    const baseDeps = {
      verifyAuth: mockAuth,
      officialFetcher: async () => {
        fetcherCalls += 1;
        return fixture.syntheticBundle;
      },
      geminiCaller: async () => {
        geminiCalls += 1;
        return { status: 200, output_text: JSON.stringify(fixture.validModelOutput), usage: { input_tokens: 1000, output_tokens: 500, thought_tokens: 10 } };
      },
    };

    // 1) Default env (no AI_DISCLOSURE_BUILD_LOCK) -> 503 AI_DISCLOSURE_BUILD_LOCKED via proxy & fi-api router
    const defaultEnv = { ALLOWED_ORIGINS: ALLOWED_ORIGIN, GEMINI_API_KEY: 'MOCK_KEY' };
    const rLocked = await handleAiDisclosureProxy(makeReq(VALID_PARAMS), defaultEnv, baseDeps);
    expect(rLocked.status).toBe(503);
    expect((await rLocked.json()).error).toBe('AI_DISCLOSURE_BUILD_LOCKED');

    const rRouterStatus = await handleFiApiRequest(
      makeReq({ path: '/api/ai/disclosure-status', params: {} }),
      defaultEnv,
      { aiDisclosureDeps: baseDeps },
    );
    expect(rRouterStatus.status).toBe(200);
    const statusJson = await rRouterStatus.json();
    expect(statusJson.enabled).toBe(false);
    expect(statusJson.liveCallsBlocked).toBe(true);
    expect(statusJson.buildLockState).toBe('LOCKED_PHASE_1_MOCK_ONLY');

    const rRouterAnalyze = await handleFiApiRequest(
      makeReq({ path: '/api/ai/disclosure-analyze', params: VALID_PARAMS }),
      defaultEnv,
      { aiDisclosureDeps: baseDeps },
    );
    expect(rRouterAnalyze.status).toBe(503);
    expect((await rRouterAnalyze.json()).error).toBe('AI_DISCLOSURE_BUILD_LOCKED');

    // 2) Unlocked env WITHOUT valid approval proof -> 503 AI_DISCLOSURE_BUILD_LOCKED
    expect(verifyApprovalProof({ ...VALID_PROOF, budgetCapKrw: 5000 }).ok).toBe(false);
    const rNoProof = await handleAiDisclosureProxy(makeReq(VALID_PARAMS), UNLOCKED_ENV, { ...baseDeps, approvalProof: null });
    expect(rNoProof.status).toBe(503);
    expect((await rNoProof.json()).error).toBe('AI_DISCLOSURE_BUILD_LOCKED');

    // 3) liveMode=true with non-persistent ephemeral memory store -> 503 PERSISTENT_BUDGET_STORE_REQUIRED
    const ephemeralLedger = new MonthlyBudgetLedger({
      store: new TransactionalCasBudgetStore({ isPersistent: false }),
    });
    const rEphemeral = await handleAiDisclosureProxy(makeReq(VALID_PARAMS), UNLOCKED_ENV, {
      ...baseDeps,
      liveMode: true,
      approvalProof: VALID_PROOF,
      budgetLedger: ephemeralLedger,
    });
    expect(rEphemeral.status).toBe(503);
    expect((await rEphemeral.json()).error).toBe('PERSISTENT_BUDGET_STORE_REQUIRED');

    expect(fetcherCalls).toBe(0);
    expect(geminiCalls).toBe(0);
  });

  test('Multi-instance atomic CAS budget store enforces KRW cap across independent replica ledgers under concurrent race', async () => {
    const fixedNow = Date.UTC(2026, 11, 16, 4, 0, 0);
    // Shared transactional store backing TWO independent server replica ledgers
    const sharedStore = new TransactionalCasBudgetStore({ isPersistent: true });
    const replicaA = new MonthlyBudgetLedger({ monthlyCapKrw: 30, fxKrwPerUsd: 1450, store: sharedStore });
    const replicaB = new MonthlyBudgetLedger({ monthlyCapKrw: 30, fxKrwPerUsd: 1450, store: sharedStore });

    let releaseA;
    const gateA = new Promise((r) => { releaseA = r; });
    let upstreamCount = 0;

    const pA = handleAiDisclosureProxy(makeReq(VALID_PARAMS, 'jwt-a'), UNLOCKED_ENV, {
      liveMode: true,
      approvalProof: VALID_PROOF,
      verifyAuth: mockAuth,
      officialFetcher: async () => fixture.syntheticBundle,
      budgetLedger: replicaA,
      cache: new AccountScopedDisclosureCache(),
      now: () => fixedNow,
      geminiCaller: async () => {
        upstreamCount += 1;
        await gateA;
        return {
          status: 200,
          interaction_status: 'completed',
          output_text: JSON.stringify(fixture.validModelOutput),
          usage: { input_tokens: 8000, output_tokens: 1200, thought_tokens: 300 },
        };
      },
    });

    await new Promise((r) => setTimeout(r, 20));

    const rB = await handleAiDisclosureProxy(makeReq(VALID_PARAMS, 'jwt-b'), UNLOCKED_ENV, {
      liveMode: true,
      approvalProof: VALID_PROOF,
      verifyAuth: mockAuth,
      officialFetcher: async () => fixture.syntheticBundle,
      budgetLedger: replicaB,
      cache: new AccountScopedDisclosureCache(),
      now: () => fixedNow,
      geminiCaller: async () => {
        upstreamCount += 1;
        return { status: 200, output_text: JSON.stringify(fixture.validModelOutput), usage: { input_tokens: 8000, output_tokens: 1200, thought_tokens: 300 } };
      },
    });

    expect(rB.status).toBe(429);
    expect((await rB.json()).error).toBe('MONTHLY_BUDGET_EXCEEDED');

    releaseA();
    const rA = await pA;
    expect(rA.status).toBe(200);
    expect(upstreamCount).toBe(1);

    const snap = await replicaB.snapshot(fixedNow);
    expect(snap.isPersistent).toBe(true);
    expect(snap.casVersion).toBeGreaterThanOrEqual(2);
    expect(snap.spentKrw).toBeLessThanOrEqual(30);
    expect(snap.reservedUsd).toBe(0);
    expect(snap.frozen).toBe(false);
  });

  test('Pre-reserves all retry attempts and strictly forbids automatic retry unless nonBilledConfirmed=true with zero tokens', async () => {
    const fixedNow = Date.UTC(2026, 11, 16, 4, 30, 0);

    // 1) Budget only fits 1 attempt (25 KRW), NOT 2 pre-reserved attempts (~38 KRW) -> rejected BEFORE upstream call!
    const store1 = new TransactionalCasBudgetStore({ isPersistent: true });
    const ledger1 = new MonthlyBudgetLedger({ monthlyCapKrw: 25, fxKrwPerUsd: 1450, store: store1 });
    let calls1 = 0;
    const rTooTightForRetry = await handleAiDisclosureProxy(makeReq(VALID_PARAMS), UNLOCKED_ENV, {
      approvalProof: VALID_PROOF,
      maxTransientRetries: 1,
      verifyAuth: mockAuth,
      officialFetcher: async () => fixture.syntheticBundle,
      budgetLedger: ledger1,
      now: () => fixedNow,
      geminiCaller: async () => {
        calls1 += 1;
        return { status: 200, output_text: JSON.stringify(fixture.validModelOutput), usage: { input_tokens: 1000, output_tokens: 500, thought_tokens: 0 } };
      },
    });
    expect(rTooTightForRetry.status).toBe(429);
    expect((await rTooTightForRetry.json()).error).toBe('MONTHLY_BUDGET_EXCEEDED');
    expect(calls1).toBe(0);

    // 2) Upstream returns 503 WITHOUT nonBilledConfirmed=true -> ZERO auto-retry, unsettled reservation LOCKED & ledger FROZEN!
    const store2 = new TransactionalCasBudgetStore({ isPersistent: true });
    const ledger2 = new MonthlyBudgetLedger({ monthlyCapKrw: 3000, fxKrwPerUsd: 1450, store: store2 });
    let calls2 = 0;
    const rUnconfirmedErr = await handleAiDisclosureProxy(makeReq(VALID_PARAMS), UNLOCKED_ENV, {
      approvalProof: VALID_PROOF,
      maxTransientRetries: 1,
      verifyAuth: mockAuth,
      officialFetcher: async () => fixture.syntheticBundle,
      budgetLedger: ledger2,
      now: () => fixedNow,
      geminiCaller: async () => {
        calls2 += 1;
        return { status: 503, error: 'UPSTREAM_503_UNKNOWN_BILLING' }; // nonBilledConfirmed omitted!
      },
    });
    expect(rUnconfirmedErr.status).toBe(503);
    expect((await rUnconfirmedErr.json()).error).toBe('UNCONFIRMED_BILLING_FROZEN');
    expect(calls2).toBe(1); // STRICT: no auto-retry!
    const snap2 = await ledger2.snapshot(fixedNow);
    expect(snap2.frozen).toBe(true);
    expect(snap2.freezeReason).toBe('UNCONFIRMED_ERROR_BILLING');
    expect(snap2.unsettledLockedUsd).toBeGreaterThan(0);
    expect(snap2.unsettledLockedIds).toHaveLength(1);
  });

  test('Preserves unsettled reservation & freezes execution on missing usage, ambiguous thought tokens, timeout, and actual-over-cap; unfreezes ONLY via operator reconciliation', async () => {
    const fixedNow = Date.UTC(2026, 11, 16, 5, 0, 0);

    // Unit checks on extractVerifiedUsage (input + output + thought tokens)
    expect(extractVerifiedUsage(undefined)).toEqual({ ok: false, reason: 'USAGE_MISSING' });
    expect(extractVerifiedUsage({ input_tokens: 1000, output_tokens: 500 })).toEqual({
      ok: false,
      reason: 'USAGE_THOUGHT_TOKENS_MISSING',
    });
    expect(extractVerifiedUsage({ input_tokens: 1000, output_tokens: 500, total_tokens: 1800 })).toEqual({
      ok: true,
      inputTokens: 1000,
      outputTokens: 500,
      thoughtTokens: 300,
    });
    expect(extractVerifiedUsage({ input_tokens: 1000, output_tokens: 500, thought_tokens: 100, total_tokens: 1500 })).toEqual({
      ok: false,
      reason: 'USAGE_TOTAL_INCONSISTENT',
    });

    // Case A: Missing usage on HTTP 200 -> locks unsettled reservation & freezes ledger!
    const ledgerMissingUsage = new MonthlyBudgetLedger({ store: new TransactionalCasBudgetStore({ isPersistent: true }) });
    const rMissing = await handleAiDisclosureProxy(makeReq(VALID_PARAMS), UNLOCKED_ENV, {
      approvalProof: VALID_PROOF,
      verifyAuth: mockAuth,
      officialFetcher: async () => fixture.syntheticBundle,
      budgetLedger: ledgerMissingUsage,
      now: () => fixedNow,
      geminiCaller: async () => ({ status: 200, output_text: JSON.stringify(fixture.validModelOutput) }),
    });
    expect(rMissing.status).toBe(503);
    expect((await rMissing.json()).error).toBe('BUDGET_USAGE_MISSING_FROZEN');
    const snapMissing = await ledgerMissingUsage.snapshot(fixedNow);
    expect(snapMissing.frozen).toBe(true);
    expect(snapMissing.unsettledLockedUsd).toBeGreaterThan(0);

    // Subsequent request on frozen ledger immediately blocked with 503 BUDGET_LEDGER_FROZEN
    let blockedCalls = 0;
    const rFrozenNext = await handleAiDisclosureProxy(makeReq(VALID_PARAMS, 'jwt-b'), UNLOCKED_ENV, {
      approvalProof: VALID_PROOF,
      verifyAuth: mockAuth,
      officialFetcher: async () => fixture.syntheticBundle,
      budgetLedger: ledgerMissingUsage,
      now: () => fixedNow,
      geminiCaller: async () => {
        blockedCalls += 1;
        return { status: 200, output_text: JSON.stringify(fixture.validModelOutput), usage: { input_tokens: 10, output_tokens: 10, thought_tokens: 0 } };
      },
    });
    expect(rFrozenNext.status).toBe(503);
    expect((await rFrozenNext.json()).error).toBe('BUDGET_LEDGER_FROZEN');
    expect(blockedCalls).toBe(0);

    // Operator reconciliation with valid ApprovalProof settles locked reservation and unfreezes
    const lockedId = snapMissing.unsettledLockedIds[0];
    const recRes = await ledgerMissingUsage.reconcileAndUnfreeze(lockedId, 0.009, VALID_PROOF, fixedNow);
    expect(recRes.ok).toBe(true);
    expect(recRes.stillFrozen).toBe(false);
    const snapAfterRec = await ledgerMissingUsage.snapshot(fixedNow);
    expect(snapAfterRec.frozen).toBe(false);
    expect(snapAfterRec.unsettledLockedUsd).toBe(0);
    expect(snapAfterRec.spentUsd).toBeCloseTo(0.009, 6);

    // Case B: Upstream timeout/throw -> ZERO retry, locks unsettled reservation & freezes
    const ledgerTimeout = new MonthlyBudgetLedger({ store: new TransactionalCasBudgetStore({ isPersistent: true }) });
    let timeoutCalls = 0;
    const rTimeout = await handleAiDisclosureProxy(makeReq(VALID_PARAMS), UNLOCKED_ENV, {
      approvalProof: VALID_PROOF,
      maxTransientRetries: 1,
      verifyAuth: mockAuth,
      officialFetcher: async () => fixture.syntheticBundle,
      budgetLedger: ledgerTimeout,
      now: () => fixedNow,
      geminiCaller: async () => {
        timeoutCalls += 1;
        throw new Error('SOCKET_TIMEOUT_AFTER_DISPATCH');
      },
    });
    expect(rTimeout.status).toBe(504);
    expect((await rTimeout.json()).error).toBe('UPSTREAM_TIMEOUT_FROZEN');
    expect(timeoutCalls).toBe(1);
    const snapTimeout = await ledgerTimeout.snapshot(fixedNow);
    expect(snapTimeout.frozen).toBe(true);
    expect(snapTimeout.freezeReason).toBe('UPSTREAM_TIMEOUT_OR_UNKNOWN_BILLING');
    expect(snapTimeout.unsettledLockedUsd).toBeGreaterThan(0);

    // Case C: Actual billed cost (incl. excessive thought_tokens) exceeds reservation -> locks & freezes!
    const ledgerOverCap = new MonthlyBudgetLedger({ store: new TransactionalCasBudgetStore({ isPersistent: true }) });
    const rOver = await handleAiDisclosureProxy(makeReq(VALID_PARAMS), UNLOCKED_ENV, {
      approvalProof: VALID_PROOF,
      verifyAuth: mockAuth,
      officialFetcher: async () => fixture.syntheticBundle,
      budgetLedger: ledgerOverCap,
      now: () => fixedNow,
      geminiCaller: async () => ({
        status: 200,
        interaction_status: 'completed',
        output_text: JSON.stringify(fixture.validModelOutput),
        // Massive thought_tokens pushes actual cost ($0.055) over reservation (~$0.013)
        usage: { input_tokens: 10000, output_tokens: 2000, thought_tokens: 20000 },
      }),
    });
    expect(rOver.status).toBe(503);
    expect((await rOver.json()).error).toBe('BUDGET_CAP_BREACH_FROZEN');
    const snapOver = await ledgerOverCap.snapshot(fixedNow);
    expect(snapOver.frozen).toBe(true);
    expect(snapOver.freezeReason).toBe('ACTUAL_COST_EXCEEDED_RESERVATION');
    expect(snapOver.unsettledLockedUsd).toBeGreaterThanOrEqual(0.055);
  });

  test('Distinguishes unkeyed SHA-256 integrity metadata from authenticated server trust boundary', async () => {
    const ledger = new MonthlyBudgetLedger({ store: new TransactionalCasBudgetStore({ isPersistent: true }) });
    const res = await handleAiDisclosureProxy(makeReq(VALID_PARAMS), UNLOCKED_ENV, {
      approvalProof: VALID_PROOF,
      verifyAuth: mockAuth,
      officialFetcher: async () => fixture.syntheticBundle,
      budgetLedger: ledger,
      geminiCaller: async () => ({
        status: 200,
        interaction_status: 'completed',
        output_text: JSON.stringify(fixture.validModelOutput),
        usage: { input_tokens: 4000, output_tokens: 900, thought_tokens: 100 },
      }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.integrityMetadata.algorithm).toBe('UNKEYED_SHA256');
    expect(json.integrityMetadata.provesServerAuthenticity).toBe(false);
    expect(json.integrityMetadata.serverTrustBoundary).toBe('TLS_HTTPS_ORIGIN_AND_AUTHENTICATED_SUPABASE_GATEWAY_REQUIRED');
  });
});
