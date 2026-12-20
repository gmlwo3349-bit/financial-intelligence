import { openCompanyLookup } from './helpers/company-lookup.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import {
  AI_DISCLOSURE_BUILD_LOCK,
  AI_DISCLOSURE_SPEC,
  AccountScopedDisclosureCache,
  MonthlyBudgetLedger,
  TransactionalCasBudgetStore,
  handleAiDisclosureProxy,
  parseAccountingNumber,
  verifyDisclosureExtraction,
} from '../supabase/functions/fi-api/ai-disclosure-proxy.ts';
import { handleFiApiRequest } from '../supabase/functions/fi-api/index.ts';

const fixture = JSON.parse(
  fs.readFileSync(path.resolve('tests/fixtures/v73-ai-disclosure-mock.json'), 'utf8'),
);

const ALLOWED_ORIGIN = 'https://gmlwo3349-bit.github.io';
const BASE_ENV = {
  ALLOWED_ORIGINS: ALLOWED_ORIGIN,
  GEMINI_API_KEY: 'MOCK_SERVER_ONLY_PLACEHOLDER_NOT_REAL',
  AI_DISCLOSURE_BUILD_LOCK: AI_DISCLOSURE_BUILD_LOCK.unlockRequiredValue,
  AI_MONTHLY_CAP_KRW: '3000',
  AI_FX_KRW_PER_USD: '1450',
};
const TEST_APPROVAL_PROOF = {
  approvalId: 'TEST-MOCK-APPROVAL-V73-1',
  approvedBy: 'owner-test-fixture',
  approvedAt: '2026-12-16T00:00:00Z',
  scope: 'TEST_MOCK_ONLY',
  budgetCapKrw: 3000,
  proofSha256: '1111111111111111111111111111111111111111111111111111111111111111',
};

function makeReq(body, { origin = ALLOWED_ORIGIN, token = 'valid_jwt_token_user_a', userIdHeader } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (origin) headers.origin = origin;
  if (token) headers.authorization = `Bearer ${token}`;
  if (userIdHeader) headers['x-fi-user-id'] = userIdHeader;
  return new Request('https://mock.supabase.co/functions/v1/fi-api', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

function makeAuthVerifier(validTokens = { valid_jwt_token_user_a: 'uid-a', valid_jwt_token_user_b: 'uid-b' }) {
  return async (req) => {
    const auth = req.headers.get('authorization') || '';
    if (!auth.startsWith('Bearer ')) return { ok: false, error: 'MISSING_BEARER' };
    const t = auth.slice(7).trim();
    if (!validTokens[t]) return { ok: false, error: 'INVALID_OR_EXPIRED_JWT' };
    return { ok: true, userId: validTokens[t] };
  };
}

const validRequestParams = {
  source: 'DART',
  corpId: fixture.syntheticBundle.corpId,
  rceptNo: fixture.syntheticBundle.rceptNo,
  priorRceptNo: fixture.syntheticBundle.priorFiling.rceptNo,
  fiscalYear: '2025',
  fsDiv: 'CFS',
  targetSections: [...AI_DISCLOSURE_SPEC.allowedDomains],
  modelId: 'gemini-3.5-flash-lite',
};

test.describe('V73.0 Server Proxy — Model Pinning, Official Fetch, Fail-Closed Verifier, Budget & Security', () => {
  test('Pins gemini-3.5-flash-lite default, enforces benchmark-only 3.1-flash-lite, and blocks deprecated models & client text', async () => {
    expect(AI_DISCLOSURE_SPEC.models.defaultModel).toBe('gemini-3.5-flash-lite');
    expect(AI_DISCLOSURE_SPEC.models.specs['gemini-3.5-flash-lite'].shutdownDate).toBeNull();
    expect(AI_DISCLOSURE_SPEC.models.specs['gemini-3.1-flash-lite'].shutdownDate).toBe('2027-05-07');
    expect(AI_DISCLOSURE_SPEC.verificationMode).toBe('SYNTHETIC_MOCK_CONTRACT');
    expect(AI_DISCLOSURE_SPEC.liveEvaluationStatus).toBe('UNVERIFIED_PENDING_PHASE_3_APPROVAL');

    let geminiCalls = 0;
    const deps = {
      approvalProof: TEST_APPROVAL_PROOF,
      verifyAuth: makeAuthVerifier(),
      officialFetcher: async () => fixture.syntheticBundle,
      geminiCaller: async () => {
        geminiCalls += 1;
        return { status: 200, output_text: JSON.stringify(fixture.validModelOutput), usage: { input_tokens: 1000, output_tokens: 500, thought_tokens: 50 } };
      },
    };

    // 1) Client-supplied arbitrary text / private ledger CSV strictly blocked (0 Gemini calls)
    for (const forbidden of [
      { ...validRequestParams, rawText: '임의 클라이언트 텍스트' },
      { ...validRequestParams, ledgerCsv: 'je_id,amount\n1,10000' },
      { ...validRequestParams, memo: '비공개 내부 메모' },
      { ...validRequestParams, apiKey: 'FAKE_KEY' },
    ]) {
      const r = await handleAiDisclosureProxy(makeReq(forbidden), BASE_ENV, deps);
      expect(r.status).toBe(400);
      const j = await r.json();
      expect(j.error).toBe('CLIENT_TEXT_FORBIDDEN');
    }

    // 2) Deprecated models blocked; 3.1-flash-lite blocked unless allowBenchmarkModel=true
    for (const badModel of ['gemini-2.5-flash', 'gemini-2.0-flash-lite', 'gemini-1.5-pro', 'gemini-3.1-flash-lite-preview']) {
      const r = await handleAiDisclosureProxy(makeReq({ ...validRequestParams, modelId: badModel }), BASE_ENV, deps);
      expect(r.status).toBe(400);
      expect((await r.json()).error).toBe('MODEL_DEPRECATED_OR_UNSUPPORTED');
    }

    const r31Blocked = await handleAiDisclosureProxy(
      makeReq({ ...validRequestParams, modelId: 'gemini-3.1-flash-lite' }),
      BASE_ENV,
      deps,
    );
    expect(r31Blocked.status).toBe(400);
    expect((await r31Blocked.json()).error).toBe('BENCHMARK_MODEL_NOT_ENABLED');

    const r31Allowed = await handleAiDisclosureProxy(
      makeReq({ ...validRequestParams, modelId: 'gemini-3.1-flash-lite', allowBenchmarkModel: true }),
      BASE_ENV,
      deps,
    );
    expect(r31Allowed.status).toBe(200);
    expect(geminiCalls).toBe(1);
  });

  test('Enforces auth bypass protection, CORS origin allowlist, official identity check & prompt-injection nonce isolation', async () => {
    let capturedGeminiReq = null;
    const deps = {
      approvalProof: TEST_APPROVAL_PROOF,
      verifyAuth: makeAuthVerifier(),
      officialFetcher: async () => fixture.syntheticBundle,
      geminiCaller: async (req) => {
        capturedGeminiReq = req;
        return {
          status: 200,
          interaction_status: 'completed',
          output_text: JSON.stringify(fixture.validModelOutput),
          usage: { input_tokens: 12000, output_tokens: 1800, thought_tokens: 120 },
        };
      },
      randomNonce: () => 'deadbeefcafebabe',
    };

    // Auth bypass attempts
    const noAuth = await handleAiDisclosureProxy(makeReq(validRequestParams, { token: '' }), BASE_ENV, deps);
    expect(noAuth.status).toBe(401);

    const forgedJwt = await handleAiDisclosureProxy(makeReq(validRequestParams, { token: 'forged_token_xyz_123456' }), BASE_ENV, deps);
    expect(forgedJwt.status).toBe(401);

    const userMismatch = await handleAiDisclosureProxy(
      makeReq(validRequestParams, { token: 'valid_jwt_token_user_a', userIdHeader: 'uid-b' }),
      BASE_ENV,
      deps,
    );
    expect(userMismatch.status).toBe(403);
    expect((await userMismatch.json()).error).toBe('USER_MISMATCH');

    const badOrigin = await handleAiDisclosureProxy(
      makeReq(validRequestParams, { origin: 'https://evil.example.com' }),
      BASE_ENV,
      deps,
    );
    expect(badOrigin.status).toBe(403);
    expect((await badOrigin.json()).error).toBe('ORIGIN_NOT_ALLOWED');

    // Official filing identity mismatch fails closed
    const badFetch = await handleAiDisclosureProxy(makeReq(validRequestParams), BASE_ENV, {
      ...deps,
      officialFetcher: async () => ({ ...fixture.syntheticBundle, fsDiv: 'OFS' }),
    });
    expect(badFetch.status).toBe(422);
    expect((await badFetch.json()).error).toBe('OFFICIAL_FILING_IDENTITY_MISMATCH');

    // Valid call via unified fi-api router
    const okRes = await handleFiApiRequest(
      makeReq({ path: '/api/ai/disclosure-analyze', params: validRequestParams }),
      BASE_ENV,
      { aiDisclosureDeps: deps },
    );
    expect(okRes.status).toBe(200);
    const body = await okRes.json();

    // Verify Interactions API v1 contract (no deprecated params, nonce delimiters, store:false)
    expect(capturedGeminiReq.model).toBe('gemini-3.5-flash-lite');
    expect(capturedGeminiReq.store).toBe(false);
    expect(capturedGeminiReq.generation_config.thinking_level).toBe('minimal');
    expect(capturedGeminiReq.response_format.type).toBe('text');
    expect(capturedGeminiReq.response_format.mime_type).toBe('application/json');
    expect('temperature' in capturedGeminiReq).toBe(false);
    expect('response_mime_type' in capturedGeminiReq).toBe(false);
    expect(capturedGeminiReq.input).toContain('<UNTRUSTED_OFFICIAL_FILING_deadbeefcafebabe>');
    expect(body.securityTelemetry.promptInjectionSignals.length).toBeGreaterThan(0);
    expect(body.securityTelemetry.promptInjectionSignals[0].signals).toContain('IGNORE_INSTRUCTIONS');
    expect(body.securityTelemetry.promptInjectionSignals[0].signals).toContain('XSS_SCRIPT');

    // Verify quote match vs semantic support separation & coverage manifest
    expect(body.verification.verifiedFacts.length).toBe(4);
    for (const f of body.verification.verifiedFacts) {
      expect(f.quoteMatch).toBe('EXACT_MATCH');
      expect(f.semanticSupport).toBe('UNVERIFIED_REQUIRES_HUMAN_REVIEW');
      expect(f.epistemicTier).toBe('FACT_QUOTE_VERIFIED');
    }
    const impFact = body.verification.verifiedFacts.find((f) => f.id === 'fact_imp_1');
    expect(impFact.figures[0].sign).toBe('-');
    expect(impFact.figures[0].numericString).toBe('-12500');
    expect(body.coverageManifest.totalDocumentChunks).toBe(10);
    expect(body.coverageManifest.analyzedChunkCount).toBe(4);
    expect(body.coverageManifest.unanalyzedChunkCount).toBe(3);
    expect(body.coverageManifest.omissionPossible).toBe(true);
    expect(body.coverageManifest.omissionWarning).toContain('미분석');
  });

  test('Fail-Closed verifier quarantines hallucinated numbers, sign flips, unit/period/fsDiv swaps, fake quotes & zero-citation claims', async () => {
    // Verify accounting negative number parser handles (), △, ▲, -
    expect(parseAccountingNumber('(4,200)백만원')).toEqual({ valid: true, sign: '-', normalizedAbs: '4200', signedString: '-4200' });
    expect(parseAccountingNumber('△12,500백만원')).toEqual({ valid: true, sign: '-', normalizedAbs: '12500', signedString: '-12500' });

    const ver = verifyDisclosureExtraction(
      JSON.stringify(fixture.adversarialModelOutput),
      fixture.syntheticBundle,
      validRequestParams,
    );

    expect(ver.passedEnvelope).toBe(true);
    expect(ver.verifiedFacts).toHaveLength(0);
    expect(ver.verifiedInterpretations).toHaveLength(0);
    expect(ver.metrics.numericPassThroughErrorCount).toBe(0);

    const byId = Object.fromEntries(ver.quarantinedItems.map((q) => [q.id, q.rejectionCodes]));
    expect(byId.bad_hallucinated_num).toContain('HALLUCINATED_OR_UNANCHORED_NUMBER');
    expect(byId.bad_sign_flip).toContain('SIGN_MISMATCH');
    expect(byId.bad_unit_swap).toContain('UNIT_MISMATCH');
    expect(byId.bad_period_swap).toContain('PERIOD_MISMATCH');
    expect(byId.bad_fsdiv_swap).toContain('FS_DIV_MISMATCH');
    expect(byId.bad_fake_quote).toContain('QUOTE_NOT_IN_OFFICIAL_SOURCE');
    expect(byId.bad_zero_citation).toContain('FAIL_CLOSED_NO_VERIFIED_CITATION');
  });

  test('Atomic monthly KRW 3,000 budget reservation prevents concurrent overspend, accounts retries/failures/thought tokens & isolates cache', async () => {
    const fixedNow = Date.UTC(2026, 11, 16, 1, 0, 0);

    // 1) Atomic race for tight budget (cap 30 KRW -> only 1 of 2 concurrent users may pass)
    const tightLedger = new MonthlyBudgetLedger({
      monthlyCapKrw: 30,
      fxKrwPerUsd: 1450,
      store: new TransactionalCasBudgetStore({ isPersistent: true }),
    });
    let releaseFirst;
    const firstGate = new Promise((res) => { releaseFirst = res; });
    let callCount = 0;

    const raceDeps = {
      approvalProof: TEST_APPROVAL_PROOF,
      verifyAuth: makeAuthVerifier(),
      officialFetcher: async () => fixture.syntheticBundle,
      budgetLedger: tightLedger,
      cache: new AccountScopedDisclosureCache(),
      now: () => fixedNow,
      geminiCaller: async () => {
        callCount += 1;
        await firstGate;
        return {
          status: 200,
          interaction_status: 'completed',
          output_text: JSON.stringify(fixture.validModelOutput),
          usage: { input_tokens: 10000, output_tokens: 1500, thought_tokens: 500 },
        };
      },
    };

    const p1 = handleAiDisclosureProxy(makeReq(validRequestParams, { token: 'valid_jwt_token_user_a' }), BASE_ENV, raceDeps);
    await new Promise((r) => setTimeout(r, 25));
    const p2 = handleAiDisclosureProxy(makeReq(validRequestParams, { token: 'valid_jwt_token_user_b' }), BASE_ENV, raceDeps);

    const r2 = await p2;
    expect(r2.status).toBe(429);
    expect((await r2.json()).error).toBe('MONTHLY_BUDGET_EXCEEDED');

    releaseFirst();
    const r1 = await p1;
    expect(r1.status).toBe(200);
    expect(callCount).toBe(1);
    const body1 = await r1.json();
    expect(body1.usage.thoughtTokens).toBe(500);
    expect(body1.usage.actualCostUsd).toBeCloseTo(0.008, 6);
    expect((await tightLedger.snapshot(fixedNow)).reservedUsd).toBe(0);

    // 2) Pre-reserved retry ONLY when upstream explicitly confirms nonBilledConfirmed=true (0 tokens)
    const retryLedger = new MonthlyBudgetLedger({
      monthlyCapKrw: 3000,
      fxKrwPerUsd: 1450,
      store: new TransactionalCasBudgetStore({ isPersistent: true }),
    });
    const sharedCache = new AccountScopedDisclosureCache();
    let attemptNum = 0;
    const retryDeps = {
      approvalProof: TEST_APPROVAL_PROOF,
      maxTransientRetries: 1,
      verifyAuth: makeAuthVerifier(),
      officialFetcher: async () => fixture.syntheticBundle,
      budgetLedger: retryLedger,
      cache: sharedCache,
      now: () => fixedNow,
      geminiCaller: async () => {
        attemptNum += 1;
        if (attemptNum === 1) {
          return {
            status: 503,
            nonBilledConfirmed: true,
            error: 'TEMPORARY_OVERLOAD_PRE_EXECUTION',
            usage: { input_tokens: 0, output_tokens: 0, thought_tokens: 0 },
          };
        }
        return {
          status: 200,
          interaction_status: 'completed',
          output_text: JSON.stringify(fixture.validModelOutput),
          usage: { input_tokens: 10000, output_tokens: 1000, thought_tokens: 200 },
        };
      },
    };
    const rRetry = await handleAiDisclosureProxy(makeReq(validRequestParams, { token: 'valid_jwt_token_user_a' }), BASE_ENV, retryDeps);
    expect(rRetry.status).toBe(200);
    const retryJson = await rRetry.json();
    expect(retryJson.usage.attempts).toBe(2);
    expect(retryJson.usage.inputTokens).toBe(10000);
    expect(retryJson.securityTelemetry.preReservedAttempts).toBe(2);
    expect((await retryLedger.snapshot(fixedNow)).reservedUsd).toBe(0);

    // 3) Cache hit for same user, cache MISS for user B (account isolation), cache MISS when document hash changes (정정공시)
    const rHitA = await handleAiDisclosureProxy(makeReq(validRequestParams, { token: 'valid_jwt_token_user_a' }), BASE_ENV, retryDeps);
    expect((await rHitA.json()).cacheStatus).toBe('HIT');
    expect(attemptNum).toBe(2); // zero extra Gemini call

    const rMissB = await handleAiDisclosureProxy(makeReq(validRequestParams, { token: 'valid_jwt_token_user_b' }), BASE_ENV, retryDeps);
    expect((await rMissB.json()).cacheStatus).toBe('MISS');
    expect(attemptNum).toBe(3);

    const rDocChanged = await handleAiDisclosureProxy(makeReq(validRequestParams, { token: 'valid_jwt_token_user_a' }), BASE_ENV, {
      ...retryDeps,
      officialFetcher: async () => ({
        ...fixture.syntheticBundle,
        sourceDocumentSha256: 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
      }),
    });
    expect((await rDocChanged.json()).cacheStatus).toBe('MISS');
    expect(attemptNum).toBe(4);
  });
});

test.describe('V73.0 Browser E2E — Mock API, XSS/Tamper Defense, Read-Only Candidates, Graceful Degradation & V72.2 Regression', () => {
  test('Renders 3-tier disclosure output safely, blocks XSS/tampering/client-text, exports read-only candidates & preserves V72.2 UI/engines', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*.supabase.co/**', (route) => route.abort());

    // Build a valid server-signed response envelope using the server proxy once in Node (zero external network!)
    const signedRes = await handleAiDisclosureProxy(
      makeReq(validRequestParams, { token: 'valid_jwt_token_user_a' }),
      BASE_ENV,
      {
        approvalProof: TEST_APPROVAL_PROOF,
        verifyAuth: makeAuthVerifier(),
        officialFetcher: async () => fixture.syntheticBundle,
        geminiCaller: async () => ({
          status: 200,
          interaction_status: 'completed',
          output_text: JSON.stringify(fixture.validModelOutput),
          usage: { input_tokens: 12000, output_tokens: 1800, thought_tokens: 100 },
        }),
      },
    );
    const signedEnvelope = await signedRes.json();

    await page.goto('/index.html');
    await page.waitForFunction(() => Boolean(window.fi73Disclosure));

    // V72.2 title & untouched research heading
    await expect(page).toHaveTitle('FINANCIAL INTELLIGENCE · V74.7');
    await expect(page.locator('#fi13Panel > .trend-head h2')).toHaveText('연구 프로젝트');

    // Run client contract checks: client text block, cache invalidation, tamper detection, account isolation, read-only candidates
    const contractRes = await page.evaluate(async ({ envelope, reqParams }) => {
      const mod = window.fi73Disclosure;
      mod.clearL1Cache('uid-a');
      mod.clearL1Cache('uid-b');

      // 1) Block arbitrary client text
      let clientTextError = '';
      try {
        mod.buildRequestPayload({ ...reqParams, rawText: 'arbitrary text' });
      } catch (e) {
        clientTextError = e.code || e.message;
      }

      // 2) Cache key invalidation across model, prompt, schema, docHash, account
      const kBase = await mod.computeCacheKey({ ...reqParams, scope: 'uid-a', sourceDocumentSha256: 'hash1' });
      const kModel = await mod.computeCacheKey({ ...reqParams, scope: 'uid-a', modelId: 'gemini-3.1-flash-lite', sourceDocumentSha256: 'hash1' });
      const kPrompt = await mod.computeCacheKey({ ...reqParams, scope: 'uid-a', promptVersion: 'v73.0.1', sourceDocumentSha256: 'hash1' });
      const kSchema = await mod.computeCacheKey({ ...reqParams, scope: 'uid-a', schemaVersion: 'FI_AI_DISCLOSURE_V73_1', sourceDocumentSha256: 'hash1' });
      const kDoc = await mod.computeCacheKey({ ...reqParams, scope: 'uid-a', sourceDocumentSha256: 'hash2' });
      const kUser = await mod.computeCacheKey({ ...reqParams, scope: 'uid-b', sourceDocumentSha256: 'hash1' });

      // 3) Valid Mock API call + L1 cache hit + Account B isolation
      localStorage.setItem('fi-v8-auth', JSON.stringify({
        access_token: 'mock_session_jwt_a',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      }));
      let fetchCalls = 0;
      const mockFetcher = async () => {
        fetchCalls += 1;
        return { ok: true, status: 200, json: async () => envelope };
      };
      const first = await mod.analyzeDisclosure(reqParams, { scope: 'uid-a', fetcher: mockFetcher });
      const second = await mod.analyzeDisclosure(reqParams, { scope: 'uid-a', fetcher: mockFetcher });
      const userB = await mod.analyzeDisclosure(reqParams, { scope: 'uid-b', fetcher: mockFetcher });

      // 4) Tamper detection (modify 1 figure after SHA-256 signing)
      const tampered = structuredClone(envelope);
      tampered.verification.verifiedFacts[0].figures[0].numericString = '999999';
      const tamperCheck = await mod.verifyResponse(tampered, reqParams);

      // 5) Missing coverageManifest fail-closed
      const noCov = structuredClone(envelope);
      delete noCov.coverageManifest;
      const noCovCheck = await mod.verifyResponse(noCov, reqParams);

      // 6) Default-disabled production BUILD_LOCK (0 outbound calls), 429 BUDGET_EXCEEDED & 401
      const prodLockedRes = await mod.analyzeDisclosure(reqParams, { scope: 'uid-a', bypassCache: true });
      const budgetErr = await mod.analyzeDisclosure(reqParams, {
        scope: 'uid-a',
        bypassCache: true,
        fetcher: async () => ({
          ok: false,
          status: 429,
          json: async () => ({ error: 'MONTHLY_BUDGET_EXCEEDED', detail: '월 3,000원 한도 초과' }),
        }),
      });
      localStorage.removeItem('fi-v8-auth');
      const unauthErr = await mod.analyzeDisclosure(reqParams, {
        scope: 'uid-a',
        bypassCache: true,
        fetcher: async () => { throw new Error('SHOULD_NOT_FETCH_UNAUTH'); },
      });

      // 7) Read-only candidate adapters (zero mutation to legacy storage keys)
      const beforeLegacyKeys = {
        lib: localStorage.getItem('fi.library.v1'),
        res13: localStorage.getItem('fi.research.v13.local'),
      };
      const auditCandidates = mod.toAuditCandidates(first.verified);
      const fddPack = mod.toFddEvidencePack(first.verified);
      const researchPack = mod.toResearchEvidence(first.verified);
      const afterLegacyKeys = {
        lib: localStorage.getItem('fi.library.v1'),
        res13: localStorage.getItem('fi.research.v13.local'),
      };

      // 8) Verify zero API keys anywhere in localStorage
      const allStorageValues = Object.keys(localStorage).map((k) => `${k}=${localStorage.getItem(k)}`).join('\n');
      const hasLeakedKey = /AIza[0-9A-Za-z_-]{20,}|GEMINI_API_KEY|MOCK_SERVER_ONLY_PLACEHOLDER/.test(allStorageValues);

      return {
        clientTextError,
        distinctKeys: new Set([kBase, kModel, kPrompt, kSchema, kDoc, kUser]).size,
        fetchCalls,
        firstOk: first.ok,
        secondFromL1: second.fromL1Cache,
        userBFromL1: userB.fromL1Cache,
        tamperOk: tamperCheck.ok,
        tamperStatus: tamperCheck.tamperStatus,
        integrityStatus: first.verified.integrityStatus,
        serverAuthByHash: first.verified.serverAuthenticityVerifiedByHash,
        prodLockedCode: prodLockedRes.code,
        prodLockedStatus: prodLockedRes.status,
        noCovOk: noCovCheck.ok,
        budgetErrCode: budgetErr.code,
        budgetDegraded: budgetErr.degradedGracefully,
        unauthStatus: unauthErr.status,
        auditCandidateOnly: auditCandidates.candidateOnly,
        auditConfirmedAllowed: auditCandidates.confirmedMisstatementAllowed,
        auditCount: auditCandidates.items.length,
        fddMode: fddPack.verificationMode,
        fddLiveStatus: fddPack.liveEvaluationStatus,
        researchReadOnly: researchPack.readOnly,
        legacyUnchanged: JSON.stringify(beforeLegacyKeys) === JSON.stringify(afterLegacyKeys),
        hasLeakedKey,
      };
    }, { envelope: signedEnvelope, reqParams: validRequestParams });

    expect(contractRes.clientTextError).toBe('CLIENT_TEXT_FORBIDDEN');
    expect(contractRes.distinctKeys).toBe(6);
    expect(contractRes.fetchCalls).toBe(2); // 1 for uid-a (second hit L1), 1 for uid-b
    expect(contractRes.firstOk).toBe(true);
    expect(contractRes.secondFromL1).toBe(true);
    expect(contractRes.userBFromL1).toBe(false);
    expect(contractRes.tamperOk).toBe(false);
    expect(contractRes.tamperStatus).toBe('TAMPERED_HASH_MISMATCH');
    expect(contractRes.integrityStatus).toBe('VERIFIED_UNKEYED_SHA256');
    expect(contractRes.serverAuthByHash).toBe(false);
    expect(contractRes.prodLockedStatus).toBe(503);
    expect(contractRes.prodLockedCode).toBe('AI_DISCLOSURE_LOCKED_DEFAULT_DISABLED');
    expect(contractRes.noCovOk).toBe(false);
    expect(contractRes.budgetErrCode).toBe('MONTHLY_BUDGET_EXCEEDED');
    expect(contractRes.budgetDegraded).toBe(true);
    expect(contractRes.unauthStatus).toBe(401);
    expect(contractRes.auditCandidateOnly).toBe(true);
    expect(contractRes.auditConfirmedAllowed).toBe(false);
    expect(contractRes.auditCount).toBe(2);
    expect(contractRes.fddMode).toBe('SYNTHETIC_MOCK_CONTRACT');
    expect(contractRes.fddLiveStatus).toBe('UNVERIFIED_PENDING_PHASE_3_APPROVAL');
    expect(contractRes.researchReadOnly).toBe(true);
    expect(contractRes.legacyUnchanged).toBe(true);
    expect(contractRes.hasLeakedKey).toBe(false);

    // Verify production BUILD_LOCK keeps AI UI unmounted on normal `research` navigation (V72.2 UI untouched)
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="research"]')?.click());
    await expect(page.locator('#fi73DisclosurePanel')).toHaveCount(0);

    // Explicitly mount UI panel in Mock CI, confirm run button stays disabled under BUILD_LOCK, verify XSS & zero overflow
    await page.evaluate(async ({ envelope, reqParams }) => {
      window.fi73Disclosure.mountPanel();
      const verified = await window.fi73Disclosure.verifyResponse(envelope, reqParams);
      document.getElementById('fi73Result').innerHTML = window.fi73Disclosure.renderResultHtml({
        ok: true,
        status: 200,
        verified,
        envelope,
      });
    }, { envelope: signedEnvelope, reqParams: validRequestParams });

    const uiAudit = await page.evaluate(() => {
      const panel = document.getElementById('fi73DisclosurePanel');
      const runBtn = document.getElementById('fi73RunBtn');
      const scriptsInResult = document.querySelectorAll('#fi73Result script').length;
      const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      return {
        panelExists: Boolean(panel),
        runBtnDisabledUnderLock: Boolean(runBtn && runBtn.disabled),
        hasCoverageBanner: Boolean(document.querySelector('[data-fi73-coverage]')),
        hasSemanticNotice: document.getElementById('fi73Result')?.textContent?.includes('의미적 근거: 인간 검토 필요'),
        hasMockDistinction: document.getElementById('fi73Result')?.textContent?.includes('합성 Mock 계약 검증'),
        scriptsInResult,
        xssTriggered: Boolean(window.__fi73Xss),
        overflowPx,
      };
    });

    expect(uiAudit.panelExists).toBe(true);
    expect(uiAudit.runBtnDisabledUnderLock).toBe(true);
    expect(uiAudit.hasCoverageBanner).toBe(true);
    expect(uiAudit.hasSemanticNotice).toBe(true);
    expect(uiAudit.hasMockDistinction).toBe(true);
    expect(uiAudit.scriptsInResult).toBe(0);
    expect(uiAudit.xssTriggered).toBe(false);
    expect(uiAudit.overflowPx).toBe(0);

    // Navigate back to overview & verify existing FI core demo still works cleanly even after AI module load & error states
    await page.evaluate(() => {
      document.querySelector('.sidebar .nav-item[data-target="overview"]')?.click();
      const cp = document.getElementById('companyPanel');
      if (cp) cp.hidden = false;
    });
    await openCompanyLookup(page);
    await page.locator('#demo').click();
    await expect(page.locator('#ovStructure .fi-preview-donut-center')).toContainText('억원');
    expect(errors).toEqual([]);
  });
});
