/* V73.0 AI Disclosure Intelligence — Phase 1 Client Module & Independent Fail-Closed Verifier
 *
 * STRICT GUARANTEES:
 * - Zero API keys in browser / GitHub Pages / PWA / localStorage.
 * - Strictly blocks client-supplied arbitrary text / private memos / ledger CSVs (`CLIENT_TEXT_FORBIDDEN`);
 *   official filings are fetched and verified server-side only.
 * - Distinguishes verbatim/normalized quote match from semantic support (`UNVERIFIED_REQUIRES_HUMAN_REVIEW`).
 * - Verifies all 5 accounting dimensions: amount, unit, sign (incl. `()`/`△`/`▲`), period, CFS/OFS.
 * - Requires coverageManifest with unanalyzed chunks & omission warning on every result.
 * - Read-only candidate integration with existing Research (V65), Audit (V66), and Reporting (V68).
 * - Preserves all V57–V72.2 financial engines, localStorage keys, auth, sync, and V72.2 design system.
 * - Explicitly separates Synthetic Mock Contract Verification from Unverified Live AI Accuracy Evaluation.
 */
(() => {
  'use strict';

  const VERSION = '73.0.1';
  const ADAPTER_VERSION = '73.0.1';
  const PROMPT_VERSION = 'v73.0.0';
  const SCHEMA_VERSION = 'FI_AI_DISCLOSURE_V73_0';
  const MAX_CACHE_ENTRIES = 20;
  const MAX_CACHE_BYTES = 1_500_000;

  const BUILD_LOCK = Object.freeze({
    state: 'LOCKED_PHASE_1_MOCK_ONLY',
    liveCallsEnabled: false,
    reason: 'Phase 1 default-disabled production lock. Real Gemini / live bridge calls require Phase 2/3 owner approval.',
  });

  const SPEC = Object.freeze({
    version: VERSION,
    adapterVersion: ADAPTER_VERSION,
    promptVersion: PROMPT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    buildLock: BUILD_LOCK,
    integrityTrustBoundary: Object.freeze({
      algorithm: 'UNKEYED_SHA256',
      scope: 'CORRUPTION_AND_LOCAL_STORAGE_TAMPER_DETECTION_ONLY',
      provesServerAuthenticity: false,
      serverTrustBoundary: 'TLS_HTTPS_ORIGIN_AND_AUTHENTICATED_SUPABASE_GATEWAY_REQUIRED',
    }),
    verificationMode: 'SYNTHETIC_MOCK_CONTRACT',
    liveEvaluationStatus: 'UNVERIFIED_PENDING_PHASE_3_APPROVAL',
    defaultModel: 'gemini-3.5-flash-lite',
    benchmarkOnlyModels: Object.freeze(['gemini-3.1-flash-lite']),
    modelSpecs: Object.freeze({
      'gemini-3.5-flash-lite': Object.freeze({
        releaseDate: '2026-07-21',
        shutdownDate: null,
        pricePer1MInputUsd: 0.30,
        pricePer1MOutputUsd: 2.50,
        defaultThinkingLevel: 'minimal',
      }),
      'gemini-3.1-flash-lite': Object.freeze({
        releaseDate: '2026-05-07',
        shutdownDate: '2027-05-07',
        pricePer1MInputUsd: 0.25,
        pricePer1MOutputUsd: 1.50,
        defaultThinkingLevel: 'minimal',
      }),
    }),
    budget: Object.freeze({
      monthlyCapKrw: 3000,
      fxKrwPerUsd: 1450,
      maxInputTokens: 24_000,
      maxOutputTokens: 4_096,
      maxThinkingTokens: 1_024,
      maxPerRequestCostUsd: 0.02,
    }),
    domains: Object.freeze([
      'ACCOUNTING_POLICY',
      'REVENUE_RECOGNITION',
      'IMPAIRMENT',
      'CONTINGENCIES_PROVISIONS',
      'COMMITMENTS_GUARANTEES',
      'RELATED_PARTY',
      'KAM',
    ]),
    domainLabels: Object.freeze({
      ACCOUNTING_POLICY: '회계정책',
      REVENUE_RECOGNITION: '수익인식',
      IMPAIRMENT: '자산손상',
      CONTINGENCIES_PROVISIONS: '우발부채·충당부채',
      COMMITMENTS_GUARANTEES: '약정·담보·보증',
      RELATED_PARTY: '특수관계자',
      KAM: '핵심감사사항 (KAM)',
    }),
    allowedUnits: Object.freeze([
      '원',
      '천원',
      '백만원',
      '억원',
      '조원',
      'USD',
      'USD_THOUSANDS',
      'USD_MILLIONS',
      'USD_BILLIONS',
      '%',
      '배',
      '주',
      '건',
    ]),
    allowedAssertions: Object.freeze([
      'OCCURRENCE',
      'COMPLETENESS',
      'ACCURACY',
      'CUTOFF',
      'CLASSIFICATION',
      'PRESENTATION',
      'EXISTENCE',
      'RIGHTS_OBLIGATIONS',
      'ACCURACY_VALUATION_ALLOCATION',
    ]),
  });

  const FORBIDDEN_CLIENT_KEYS = new Set([
    'rawText',
    'raw_text',
    'text',
    'disclosureText',
    'disclosure_text',
    'documentText',
    'document_text',
    'notesText',
    'notes_text',
    'chunks',
    'memo',
    'ledgerCsv',
    'ledger_csv',
    'prompt',
    'systemInstruction',
    'system_instruction',
    'apiKey',
    'api_key',
    'geminiApiKey',
    'gemini_api_key',
    'temperature',
    'top_p',
    'top_k',
    'response_mime_type',
  ]);

  const DOMAIN_SET = new Set(SPEC.domains);
  const UNIT_SET = new Set(SPEC.allowedUnits);
  const ASSERTION_SET = new Set(SPEC.allowedAssertions);
  const DART_CORP_RE = /^\d{8}$/;
  const DART_RCP_RE = /^\d{14}$/;
  const SEC_CIK_RE = /^\d{1,10}$/;
  const SEC_ACCN_RE = /^\d{10}-\d{2}-\d{6}$/;
  const YEAR_RE = /^20\d{2}$/;

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function safeHttpsUrl(url) {
    try {
      const u = new URL(String(url || ''));
      return u.protocol === 'https:' ? u.href : '';
    } catch {
      return '';
    }
  }

  function canonicalJson(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
    const entries = Object.keys(value)
      .sort()
      .map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k]));
    return '{' + entries.join(',') + '}';
  }

  async function sha256Hex(raw) {
    if (!globalThis.crypto?.subtle) return null;
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(raw)));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function normalizeWhitespace(s) {
    return String(s ?? '')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t\u00A0]+/g, ' ')
      .replace(/\n+/g, ' ')
      .trim();
  }

  function parseAccountingNumber(rawText) {
    const s = String(rawText ?? '').trim();
    if (!s) return { valid: false, sign: '+', normalizedAbs: '', signedString: '' };
    let sign = '+';
    let body = s.replace(/(조원|억원|백만원|천원|원|USD|%|배|주|건)\s*$/i, '').trim();
    if (/^\(.+\)$/.test(body)) {
      sign = '-';
      body = body.slice(1, -1).trim();
    } else if (/^[△▲\-−]/.test(body)) {
      sign = '-';
      body = body.slice(1).trim();
    } else if (/^\+/.test(body)) {
      sign = '+';
      body = body.slice(1).trim();
    }
    body = body.replace(/,/g, '');
    if (!/^\d+(\.\d+)?$/.test(body)) return { valid: false, sign: '+', normalizedAbs: '', signedString: '' };
    const [intRaw, decRaw = ''] = body.split('.');
    const intNorm = intRaw.replace(/^0+(?=\d)/, '');
    const decNorm = decRaw.replace(/0+$/, '');
    const normalizedAbs = decNorm ? `${intNorm}.${decNorm}` : intNorm;
    if (normalizedAbs === '0') sign = '+';
    return { valid: true, sign, normalizedAbs, signedString: sign === '-' ? `-${normalizedAbs}` : normalizedAbs };
  }

  function currentScope(explicitScope) {
    if (explicitScope && typeof explicitScope === 'string' && explicitScope.trim()) {
      return explicitScope.trim();
    }
    if (typeof window.fiCloudAccountScope === 'string' && window.fiCloudAccountScope.trim()) {
      return window.fiCloudAccountScope.trim();
    }
    if (typeof window.fi13Account === 'function') {
      const a = window.fi13Account();
      if (a && typeof a === 'string' && a.trim()) return a.trim();
    }
    return 'local';
  }

  function cacheStorageKey(scope) {
    const sc = String(currentScope(scope)).replace(/[^A-Za-z0-9._:/-]/g, '_') || 'local';
    return `fi.ai.disclosure.v73.${sc}`;
  }

  // ---------------------------------------------------------------------------
  // 1. Strict Request Builder (Blocks Arbitrary Client Text / Private Data)
  // ---------------------------------------------------------------------------
  function buildRequestPayload(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('INVALID_REQUEST_INPUT: Object required.');
    }
    for (const key of Object.keys(input)) {
      if (FORBIDDEN_CLIENT_KEYS.has(key)) {
        const err = new Error(`CLIENT_TEXT_FORBIDDEN: Client-supplied field "${key}" is prohibited.`);
        err.code = 'CLIENT_TEXT_FORBIDDEN';
        throw err;
      }
    }

    const source = String(input.source || 'DART').trim().toUpperCase();
    if (source !== 'DART' && source !== 'SEC') {
      throw new Error('INVALID_SOURCE: Only official DART or SEC filings are supported.');
    }

    let corpId = String(input.corpId || '').trim();
    const rceptNo = String(input.rceptNo || '').trim();
    const priorRceptNo = input.priorRceptNo ? String(input.priorRceptNo).trim() : null;
    const fiscalYear = String(input.fiscalYear || '').trim();
    const fsDiv = String(input.fsDiv || 'CFS').trim().toUpperCase();

    if (source === 'DART') {
      if (!DART_CORP_RE.test(corpId)) throw new Error('INVALID_CORP_CODE: DART corpId must be 8 digits.');
      if (!DART_RCP_RE.test(rceptNo)) throw new Error('INVALID_RCEPT_NO: DART rceptNo must be 14 digits.');
      if (priorRceptNo && (!DART_RCP_RE.test(priorRceptNo) || priorRceptNo === rceptNo)) {
        throw new Error('INVALID_PRIOR_RCEPT_NO: Invalid priorRceptNo.');
      }
    } else {
      if (!SEC_CIK_RE.test(corpId)) throw new Error('INVALID_CIK: SEC CIK must be 1-10 digits.');
      corpId = corpId.padStart(10, '0');
      if (!SEC_ACCN_RE.test(rceptNo)) throw new Error('INVALID_ACCESSION_NO: Invalid SEC accessionNumber.');
      if (priorRceptNo && (!SEC_ACCN_RE.test(priorRceptNo) || priorRceptNo === rceptNo)) {
        throw new Error('INVALID_PRIOR_ACCESSION_NO: Invalid priorAccessionNumber.');
      }
    }

    if (!YEAR_RE.test(fiscalYear) || Number(fiscalYear) < 2015 || Number(fiscalYear) > 2035) {
      throw new Error('INVALID_FISCAL_YEAR: fiscalYear must be YYYY (2015+).');
    }
    if (fsDiv !== 'CFS' && fsDiv !== 'OFS') {
      throw new Error('INVALID_FS_DIV: fsDiv must be CFS or OFS.');
    }

    const rawSections = Array.isArray(input.targetSections) && input.targetSections.length
      ? input.targetSections
      : [...SPEC.domains];
    const targetSections = [];
    for (const s of rawSections) {
      const norm = String(s || '').trim().toUpperCase();
      if (!DOMAIN_SET.has(norm)) throw new Error(`INVALID_TARGET_SECTION: ${norm}`);
      if (!targetSections.includes(norm)) targetSections.push(norm);
    }

    const modelId = String(input.modelId || SPEC.defaultModel).trim();
    const allowBenchmarkModel = input.allowBenchmarkModel === true;
    if (modelId !== SPEC.defaultModel) {
      if (!SPEC.benchmarkOnlyModels.includes(modelId)) {
        const err = new Error(`MODEL_DEPRECATED_OR_UNSUPPORTED: ${modelId}`);
        err.code = 'MODEL_DEPRECATED_OR_UNSUPPORTED';
        throw err;
      }
      if (!allowBenchmarkModel) {
        const err = new Error(`BENCHMARK_MODEL_NOT_ENABLED: ${modelId} requires allowBenchmarkModel=true.`);
        err.code = 'BENCHMARK_MODEL_NOT_ENABLED';
        throw err;
      }
    }

    return {
      source,
      corpId,
      rceptNo,
      priorRceptNo,
      fiscalYear,
      fsDiv,
      targetSections,
      modelId,
      allowBenchmarkModel,
    };
  }

  async function computeCacheKey(params) {
    return sha256Hex(
      canonicalJson({
        scope: currentScope(params.scope),
        adapterVersion: params.adapterVersion || ADAPTER_VERSION,
        modelId: params.modelId || SPEC.defaultModel,
        promptVersion: params.promptVersion || PROMPT_VERSION,
        schemaVersion: params.schemaVersion || SCHEMA_VERSION,
        source: params.source,
        corpId: params.corpId,
        rceptNo: params.rceptNo,
        priorRceptNo: params.priorRceptNo || null,
        fsDiv: params.fsDiv,
        targetSections: [...(params.targetSections || SPEC.domains)].sort(),
        sourceDocumentSha256: params.sourceDocumentSha256 || '',
        priorDocumentSha256: params.priorDocumentSha256 || null,
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // 2. Account-Isolated L1 Cache (Zero Mutation to Legacy Keys)
  // ---------------------------------------------------------------------------
  function readL1Cache(scope) {
    try {
      const raw = localStorage.getItem(cacheStorageKey(scope));
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeL1Cache(scope, mapObj) {
    try {
      const entries = Object.entries(mapObj).slice(-MAX_CACHE_ENTRIES);
      const compact = Object.fromEntries(entries);
      const serialized = JSON.stringify(compact);
      if (serialized.length > MAX_CACHE_BYTES) return false;
      localStorage.setItem(cacheStorageKey(scope), serialized);
      return true;
    } catch {
      return false;
    }
  }

  function clearL1Cache(scope) {
    try {
      localStorage.removeItem(cacheStorageKey(scope));
    } catch {
      // ignore storage errors
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Independent Client-Side Fail-Closed Verifier (Tamper + 5D Accounting)
  // ---------------------------------------------------------------------------
  async function verifyResponse(envelope, expectedRequest) {
    const rejections = [];
    if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
      return {
        ok: false,
        tamperStatus: 'INVALID_ENVELOPE',
        rejections: [{ itemType: 'ENVELOPE', id: 'root', codes: ['INVALID_ENVELOPE'] }],
        verifiedFacts: [],
        verifiedInterpretations: [],
        verifiedYoyChanges: [],
        unverifiedOrMissing: [],
        coverageManifest: null,
      };
    }

    // 1) Unkeyed SHA-256 Integrity Check (Corruption / Local-Storage Tamper Detection ONLY — NOT Server Authentication!)
    let integrityStatus = 'UNVERIFIED_NO_SUBTLE';
    if (globalThis.crypto?.subtle) {
      const coreCopy = { ...envelope };
      const claimedHash = coreCopy.responseSha256;
      delete coreCopy.responseSha256;
      delete coreCopy.cacheStatus;
      delete coreCopy.budget;
      delete coreCopy.clientVerification;
      const computedHash = await sha256Hex(canonicalJson(coreCopy));
      if (!claimedHash || computedHash !== claimedHash) {
        integrityStatus = 'INTEGRITY_HASH_MISMATCH';
        rejections.push({ itemType: 'ENVELOPE', id: 'responseSha256', codes: ['RESPONSE_INTEGRITY_MISMATCH'] });
        return {
          ok: false,
          integrityStatus,
          tamperStatus: 'TAMPERED_HASH_MISMATCH',
          serverAuthenticityVerifiedByHash: false,
          trustBoundary: SPEC.integrityTrustBoundary,
          rejections,
          verifiedFacts: [],
          verifiedInterpretations: [],
          verifiedYoyChanges: [],
          unverifiedOrMissing: [],
          coverageManifest: null,
        };
      }
      integrityStatus = 'VERIFIED_UNKEYED_SHA256';
    }

    // 2) Mandatory Coverage Manifest Verification
    const cov = envelope.coverageManifest;
    if (
      !cov ||
      typeof cov !== 'object' ||
      !Number.isInteger(cov.totalDocumentChunks) ||
      !Array.isArray(cov.analyzedChunkIds) ||
      !Array.isArray(cov.unanalyzedChunks) ||
      typeof cov.omissionWarning !== 'string' ||
      !cov.omissionWarning.trim()
    ) {
      rejections.push({ itemType: 'ENVELOPE', id: 'coverageManifest', codes: ['COVERAGE_MANIFEST_MISSING'] });
      return {
        ok: false,
        integrityStatus,
        tamperStatus: integrityStatus === 'VERIFIED_UNKEYED_SHA256' ? 'VERIFIED_SHA256' : integrityStatus,
        serverAuthenticityVerifiedByHash: false,
        trustBoundary: SPEC.integrityTrustBoundary,
        rejections,
        verifiedFacts: [],
        verifiedInterpretations: [],
        verifiedYoyChanges: [],
        unverifiedOrMissing: [],
        coverageManifest: null,
      };
    }

    // 3) Filing Identity Echo-Lock
    const id = envelope.filingIdentity || {};
    const echoCodes = [];
    if (envelope.schemaVersion !== SCHEMA_VERSION) echoCodes.push('SCHEMA_VERSION_MISMATCH');
    if (expectedRequest) {
      if (id.source !== expectedRequest.source) echoCodes.push('SOURCE_MISMATCH');
      if (id.corpId !== expectedRequest.corpId) echoCodes.push('CORP_ID_MISMATCH');
      if (id.rceptNo !== expectedRequest.rceptNo) echoCodes.push('RCEPT_NO_MISMATCH');
      if (String(id.fiscalYear || '') !== String(expectedRequest.fiscalYear)) echoCodes.push('FISCAL_YEAR_MISMATCH');
      if (id.fsDiv !== expectedRequest.fsDiv) echoCodes.push('FS_DIV_MISMATCH');
    }
    if (echoCodes.length > 0) {
      rejections.push({ itemType: 'ENVELOPE', id: 'filingIdentity', codes: echoCodes });
      return {
        ok: false,
        integrityStatus,
        tamperStatus: integrityStatus === 'VERIFIED_UNKEYED_SHA256' ? 'VERIFIED_SHA256' : integrityStatus,
        serverAuthenticityVerifiedByHash: false,
        trustBoundary: SPEC.integrityTrustBoundary,
        rejections,
        verifiedFacts: [],
        verifiedInterpretations: [],
        verifiedYoyChanges: [],
        unverifiedOrMissing: [],
        coverageManifest: cov,
      };
    }

    // 4) Independent Quote + 5D Accounting Re-Verification against Official Source Excerpts
    const excerpts = Array.isArray(envelope.officialSourceExcerpts) ? envelope.officialSourceExcerpts : [];
    const chunkMap = new Map(excerpts.map((c) => [c.chunkId, c]));
    const serverVer = envelope.verification || {};
    const rawFacts = Array.isArray(serverVer.verifiedFacts) ? serverVer.verifiedFacts : [];
    const verifiedFacts = [];
    const verifiedIds = new Set();

    for (const f of rawFacts) {
      const codes = [];
      const chunk = chunkMap.get(f?.chunkId);
      if (!chunk) codes.push('MISSING_OFFICIAL_CHUNK');
      if (!DOMAIN_SET.has(f?.category)) codes.push('INVALID_CATEGORY');

      const exactQuote = String(f?.exactQuote || '').trim();
      let quoteMatch = 'MISMATCH';
      if (!exactQuote) {
        codes.push('EMPTY_QUOTE');
      } else if (chunk) {
        if (String(chunk.text || '').includes(exactQuote)) {
          quoteMatch = 'EXACT_MATCH';
        } else if (normalizeWhitespace(chunk.text).includes(normalizeWhitespace(exactQuote))) {
          quoteMatch = 'NORMALIZED_MATCH';
        } else {
          codes.push('QUOTE_NOT_IN_OFFICIAL_SOURCE');
        }
      }

      if (chunk && f.fsDiv !== chunk.fsDiv) codes.push('FS_DIV_MISMATCH');
      if (f.fsDiv !== id.fsDiv) codes.push('IDENTITY_FS_DIV_MISMATCH');
      if (chunk && f.currency !== chunk.currency) codes.push('CURRENCY_MISMATCH');
      if (chunk && f.period !== chunk.period && f.period !== id.fiscalYear && f.period !== id.asOfDate) {
        codes.push('PERIOD_MISMATCH');
      }

      const figures = Array.isArray(f?.figures) ? f.figures : [];
      for (const fig of figures) {
        const rawText = String(fig?.rawText || '').trim();
        const numStr = String(fig?.numericString || '').trim();
        const sign = String(fig?.sign || '').trim();
        const unit = String(fig?.unit || '').trim();
        if (!rawText || !exactQuote.includes(rawText)) {
          codes.push('HALLUCINATED_OR_UNANCHORED_NUMBER');
          continue;
        }
        const pRaw = parseAccountingNumber(rawText);
        const pNum = parseAccountingNumber(numStr);
        if (!pRaw.valid || !pNum.valid || pRaw.normalizedAbs !== pNum.normalizedAbs) {
          codes.push('NUMERIC_VALUE_MISMATCH');
        }
        if (pRaw.sign !== sign || pNum.sign !== sign) {
          codes.push('SIGN_MISMATCH');
        }
        if (!UNIT_SET.has(unit) || (!exactQuote.includes(unit) && chunk?.declaredUnit !== unit)) {
          codes.push('UNIT_MISMATCH');
        }
        if (chunk && fig.period !== chunk.period && fig.period !== id.fiscalYear && fig.period !== id.asOfDate) {
          codes.push('FIGURE_PERIOD_MISMATCH');
        }
      }

      if (codes.length > 0 || quoteMatch === 'MISMATCH') {
        rejections.push({ itemType: 'FACT', id: String(f?.id || 'unknown'), codes: [...new Set(codes)] });
        continue;
      }

      verifiedIds.add(f.id);
      verifiedFacts.push({
        ...f,
        epistemicTier: 'FACT_QUOTE_VERIFIED',
        quoteMatch,
        semanticSupport: 'UNVERIFIED_REQUIRES_HUMAN_REVIEW',
      });
    }

    const rawInterps = Array.isArray(serverVer.verifiedInterpretations) ? serverVer.verifiedInterpretations : [];
    const verifiedInterpretations = [];
    for (const it of rawInterps) {
      const linked = Array.isArray(it?.linkedFactIds) ? it.linkedFactIds.filter((fid) => verifiedIds.has(fid)) : [];
      const assertions = Array.isArray(it?.auditRiskCandidate?.assertions)
        ? it.auditRiskCandidate.assertions.filter((a) => ASSERTION_SET.has(a))
        : [];
      if (linked.length === 0 || assertions.length === 0) {
        rejections.push({
          itemType: 'INTERPRETATION',
          id: String(it?.id || 'unknown'),
          codes: [linked.length === 0 ? 'FAIL_CLOSED_NO_VERIFIED_CITATION' : 'INVALID_AUDIT_ASSERTIONS'],
        });
        continue;
      }
      verifiedInterpretations.push({
        ...it,
        linkedFactIds: linked,
        epistemicTier: 'AI_INTERPRETATION_UNVERIFIED',
        semanticSupport: 'UNVERIFIED_REQUIRES_HUMAN_REVIEW',
        candidateOnly: true,
        confirmedMisstatement: false,
      });
    }

    const rawYoy = Array.isArray(serverVer.verifiedYoyChanges) ? serverVer.verifiedYoyChanges : [];
    const verifiedYoyChanges = rawYoy.filter((y) => {
      if (y?.changeType === 'UNAVAILABLE_PRIOR_PERIOD') return true;
      const linked = Array.isArray(y?.linkedFactIds) ? y.linkedFactIds.filter((fid) => verifiedIds.has(fid)) : [];
      if (linked.length === 0) {
        rejections.push({ itemType: 'YOY_CHANGE', id: String(y?.category || 'yoy'), codes: ['YOY_NO_VERIFIED_CITATION'] });
        return false;
      }
      return true;
    });

    const serverQuarantined = Array.isArray(serverVer.quarantinedItems) ? serverVer.quarantinedItems : [];
    const unverifiedOrMissing = Array.isArray(serverVer.unverifiedOrMissing) ? serverVer.unverifiedOrMissing : [];

    return {
      ok: serverVer.passedEnvelope !== false,
      integrityStatus,
      tamperStatus: integrityStatus === 'VERIFIED_UNKEYED_SHA256' ? 'VERIFIED_SHA256' : integrityStatus,
      serverAuthenticityVerifiedByHash: false,
      trustBoundary: SPEC.integrityTrustBoundary,
      rejections: [...serverQuarantined, ...rejections],
      verifiedFacts,
      verifiedInterpretations,
      verifiedYoyChanges,
      unverifiedOrMissing,
      coverageManifest: cov,
      filingIdentity: id,
      usage: envelope.usage || null,
      budget: envelope.budget || null,
      cacheStatus: envelope.cacheStatus || 'UNKNOWN',
      verificationMode: envelope.verificationMode || SPEC.verificationMode,
      liveEvaluationStatus: envelope.liveEvaluationStatus || SPEC.liveEvaluationStatus,
      securityTelemetry: envelope.securityTelemetry || null,
      responseSha256: envelope.responseSha256 || null,
    };
  }

  // ---------------------------------------------------------------------------
  // 4. Auth & Transport Adapter (fi-api / fi-dart-bridge gateway / Mock)
  // ---------------------------------------------------------------------------
  function resolveEndpointConfig(overrides = {}) {
    const cfg = window.FI_CLOUD_CONFIG || {};
    const baseUrl =
      overrides.endpointUrl ||
      (cfg.url ? `${String(cfg.url).replace(/\/$/, '')}/functions/v1/fi-api` : '');
    const apiKey = overrides.apiKey || cfg.key || '';
    return {
      endpointUrl: baseUrl,
      apiKey,
      routePath: overrides.routePath || '/api/ai/disclosure-analyze',
    };
  }

  async function resolveAuthToken(overrides = {}) {
    if (typeof overrides.accessToken === 'string') return overrides.accessToken.trim();
    if (window.fiCloudApi && typeof window.fiCloudApi.getAccessToken === 'function') {
      const t = await window.fiCloudApi.getAccessToken();
      if (t) return String(t).trim();
    }
    try {
      const raw = localStorage.getItem('fi-v8-auth');
      if (!raw) return '';
      const session = JSON.parse(raw);
      const token = String(session?.access_token || '').trim();
      const exp = Number(session?.expires_at || 0);
      if (!token) return '';
      if (exp > 0 && exp <= Math.floor(Date.now() / 1000)) return '';
      return token;
    } catch {
      return '';
    }
  }

  async function analyzeDisclosure(input, options = {}) {
    // 0) DEFAULT-DISABLED PRODUCTION BUILD_LOCK: Zero live network calls permitted in production
    //    unless an explicit test mock `fetcher` is injected.
    if (!BUILD_LOCK.liveCallsEnabled && typeof options.fetcher !== 'function') {
      return {
        ok: false,
        status: 503,
        code: 'AI_DISCLOSURE_LOCKED_DEFAULT_DISABLED',
        buildLockState: BUILD_LOCK.state,
        detail: '운영 환경 기본 비활성화(BUILD_LOCK): Phase 2/3 승인 전 외부 AI 호출이 차단되어 있습니다. 기존 FI 기능은 정상 작동합니다.',
        degradedGracefully: true,
      };
    }

    let payload;
    try {
      payload = buildRequestPayload(input);
    } catch (e) {
      return { ok: false, status: 400, code: e.code || 'INVALID_REQUEST', detail: e.message, degradedGracefully: true };
    }

    const scope = currentScope(options.scope);
    const l1Key = await computeCacheKey({ ...payload, scope, sourceDocumentSha256: options.sourceDocumentSha256 || '' });

    // Check L1 account-isolated cache unless forced refresh
    if (!options.bypassCache && l1Key) {
      const map = readL1Cache(scope);
      const hit = map[l1Key];
      if (hit && hit.envelope) {
        const verifiedHit = await verifyResponse(hit.envelope, payload);
        if (verifiedHit.ok && verifiedHit.tamperStatus !== 'TAMPERED_HASH_MISMATCH') {
          return {
            ok: true,
            status: 200,
            fromL1Cache: true,
            cacheKey: l1Key,
            verified: { ...verifiedHit, cacheStatus: 'CLIENT_L1_HIT' },
            envelope: hit.envelope,
          };
        }
      }
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false && !options.fetcher) {
      return {
        ok: false,
        status: 0,
        code: 'OFFLINE_GRACEFUL_DEGRADE',
        detail: '오프라인 상태입니다. 기존 FI 재무·가치평가·감사 기능은 정상 동작합니다.',
        degradedGracefully: true,
      };
    }

    const token = await resolveAuthToken(options);
    if (!token) {
      return {
        ok: false,
        status: 401,
        code: 'UNAUTHORIZED_SESSION_REQUIRED',
        detail: '유효한 로그인 세션이 필요합니다. 기존 FI 기능은 영향 없이 사용 가능합니다.',
        degradedGracefully: true,
      };
    }

    const endpoint = resolveEndpointConfig(options);
    if (!endpoint.endpointUrl && !options.fetcher) {
      return {
        ok: false,
        status: 503,
        code: 'AI_ENDPOINT_UNCONFIGURED',
        detail: 'AI 공시 분석 서버 엔드포인트가 미설정 상태입니다. 기존 FI 기능은 정상 동작합니다.',
        degradedGracefully: true,
      };
    }

    const fetchImpl = options.fetcher || fetch;
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
    if (endpoint.apiKey) headers.apikey = endpoint.apiKey;
    if (options.userId) headers['x-fi-user-id'] = String(options.userId);

    const requestBody = JSON.stringify({
      path: endpoint.routePath,
      params: payload,
    });

    try {
      const res = await fetchImpl(endpoint.endpointUrl || '/api/ai/disclosure-analyze', {
        method: 'POST',
        headers,
        body: requestBody,
      });
      let json = null;
      try {
        json = await res.json();
      } catch {
        return {
          ok: false,
          status: res.status || 502,
          code: 'INVALID_SERVER_JSON',
          detail: '서버 응답 JSON 파싱 실패. 기존 FI 기능은 정상 동작합니다.',
          degradedGracefully: true,
        };
      }
      if (!res.ok || json?.error) {
        return {
          ok: false,
          status: res.status || 502,
          code: json?.error || `HTTP_${res.status}`,
          detail: json?.detail || 'AI 공시 분석 요청이 거절되었거나 한도에 도달했습니다.',
          budget: json?.budget || null,
          degradedGracefully: true,
        };
      }

      const verified = await verifyResponse(json, payload);
      if (!verified.ok || verified.tamperStatus === 'TAMPERED_HASH_MISMATCH') {
        return {
          ok: false,
          status: 422,
          code: verified.tamperStatus === 'TAMPERED_HASH_MISMATCH' ? 'RESPONSE_TAMPERED' : 'FAIL_CLOSED_VERIFICATION_FAILED',
          detail: '응답 무결성 또는 공시 신원 검증에 실패하여 Fail-Closed 차단되었습니다.',
          verified,
          degradedGracefully: true,
        };
      }

      if (l1Key && !options.skipL1Write) {
        const map = readL1Cache(scope);
        map[l1Key] = {
          savedAt: new Date().toISOString(),
          modelId: payload.modelId,
          promptVersion: PROMPT_VERSION,
          schemaVersion: SCHEMA_VERSION,
          sourceDocumentSha256: json.filingIdentity?.sourceDocumentSha256 || '',
          envelope: json,
        };
        writeL1Cache(scope, map);
      }

      return {
        ok: true,
        status: 200,
        fromL1Cache: false,
        cacheKey: l1Key,
        verified,
        envelope: json,
      };
    } catch (e) {
      return {
        ok: false,
        status: 0,
        code: 'NETWORK_OR_TIMEOUT_ERROR',
        detail: (e?.message || String(e)) + ' · 기존 FI 기능은 정상 동작합니다.',
        degradedGracefully: true,
      };
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Read-Only Candidate Adapters (Audit V66 / Financial DD & Report V68 / Research V65)
  // ---------------------------------------------------------------------------
  function toAuditCandidates(verified) {
    if (!verified || !verified.ok) return { candidateOnly: true, items: [], disclaimer: '유효한 검증 결과 없음' };
    const factMap = new Map((verified.verifiedFacts || []).map((f) => [f.id, f]));
    const items = (verified.verifiedInterpretations || []).map((it) => {
      const r = it.auditRiskCandidate || {};
      const evidenceFacts = (it.linkedFactIds || []).map((fid) => factMap.get(fid)).filter(Boolean);
      return {
        candidateId: `v73_rmm_${it.id}`,
        origin: 'AI_DISCLOSURE_CANDIDATE',
        candidateOnly: true,
        confirmedMisstatement: false, // STRICT: AI never writes confirmed misstatements into v54Model
        epistemicTier: 'AI_INTERPRETATION_UNVERIFIED',
        semanticSupport: 'UNVERIFIED_REQUIRES_HUMAN_REVIEW',
        category: it.category,
        riskTitle: r.riskTitle || it.summary,
        ksaIsaRef: r.ksaIsaRef || 'KSA/ISA 315',
        assertions: Array.isArray(r.assertions) ? [...r.assertions] : [],
        severity: r.severity || 'MEDIUM',
        suggestedProcedure: r.suggestedProcedure || '',
        filingIdentity: {
          source: verified.filingIdentity?.source,
          corpId: verified.filingIdentity?.corpId,
          rceptNo: verified.filingIdentity?.rceptNo,
          fiscalYear: verified.filingIdentity?.fiscalYear,
          fsDiv: verified.filingIdentity?.fsDiv,
          currency: verified.filingIdentity?.currency,
        },
        linkedQuotes: evidenceFacts.map((f) => ({
          factId: f.id,
          noteNumber: f.noteNumber,
          sectionTitle: f.sectionTitle,
          exactQuote: f.exactQuote,
          quoteMatch: f.quoteMatch,
          figures: f.figures,
        })),
      };
    });

    return {
      format: 'FI_V73_AUDIT_CANDIDATES_READONLY',
      candidateOnly: true,
      confirmedMisstatementAllowed: false,
      verificationMode: verified.verificationMode,
      liveEvaluationStatus: verified.liveEvaluationStatus,
      coverageManifest: verified.coverageManifest,
      items,
      disclaimer:
        '본 항목은 공개 공시 기반 AI 감사위험 후보(읽기 전용)이며, 원문 의미 검토·법정 외부감사 절차·감사인의 전문적 판단·확정 왜곡표시 및 감사의견을 대체하지 않습니다.',
    };
  }

  function toFddEvidencePack(verified) {
    if (!verified || !verified.ok) return { readOnly: true, sections: [], disclaimer: '유효한 검증 결과 없음' };
    return {
      format: 'FI_V73_FDD_REPORT_CANDIDATES_READONLY',
      readOnly: true,
      verificationMode: verified.verificationMode,
      liveEvaluationStatus: verified.liveEvaluationStatus,
      filingIdentity: verified.filingIdentity,
      coverageManifest: verified.coverageManifest,
      factsQuoteVerified: (verified.verifiedFacts || []).map((f) => ({
        id: f.id,
        category: f.category,
        categoryLabel: SPEC.domainLabels[f.category] || f.category,
        noteNumber: f.noteNumber,
        sectionTitle: f.sectionTitle,
        exactQuote: f.exactQuote,
        quoteMatch: f.quoteMatch,
        semanticSupport: f.semanticSupport,
        figures: f.figures,
        epistemicTier: 'FACT_QUOTE_VERIFIED',
      })),
      aiInterpretationsUnverified: (verified.verifiedInterpretations || []).map((it) => ({
        id: it.id,
        category: it.category,
        summary: it.summary,
        fddEvidencePrompt: it.fddEvidencePrompt,
        linkedFactIds: it.linkedFactIds,
        epistemicTier: 'AI_INTERPRETATION_UNVERIFIED',
      })),
      yoyChanges: verified.verifiedYoyChanges || [],
      unverifiedOrMissing: verified.unverifiedOrMissing || [],
      quarantinedCount: (verified.rejections || []).length,
      disclaimer:
        '인용 일치는 원문 문자열 존재 확인이며 의미적 근거 충족(판단 적정성)을 자동으로 보장하지 않습니다. 미분석 청크 존재 시 누락 가능성이 있으며 투자 권유·법정 감사 의견을 대체하지 않습니다.',
    };
  }

  function toResearchEvidence(verified) {
    const fdd = toFddEvidencePack(verified);
    return {
      format: 'FI_V73_RESEARCH_CANDIDATES_READONLY',
      readOnly: true,
      evidenceTier: 'DECLARED_AI_CANDIDATE_QUOTE_VERIFIED',
      filingIdentity: fdd.filingIdentity,
      coverageManifest: fdd.coverageManifest,
      facts: fdd.factsQuoteVerified,
      interpretations: fdd.aiInterpretationsUnverified,
      unverifiedOrMissing: fdd.unverifiedOrMissing,
    };
  }

  // ---------------------------------------------------------------------------
  // 6. Lazy-Mounted UI Panel (Inside #fi13Panel — Preserves V72.2 Design System)
  // ---------------------------------------------------------------------------
  let lastVerifiedState = null;

  function renderResultHtml(result) {
    if (!result) return '<p class="muted">공식 공시 식별자(DART 접수번호 또는 SEC Accession Number)로 분석을 실행하세요. 클라이언트 임의 텍스트는 전송되지 않습니다.</p>';
    if (!result.ok) {
      return (
        `<div class="notice error" role="alert">` +
        `<strong>AI 공시 분석 차단/중단 (${esc(result.code)})</strong><br>` +
        `${esc(result.detail || '')}<br>` +
        `<small>기존 FI 재무분석·가치평가·모의감사·보고서·동기화 기능은 정상 작동합니다.</small>` +
        `</div>`
      );
    }

    const v = result.verified;
    const cov = v.coverageManifest || {};
    const id = v.filingIdentity || {};
    const safeUrl = safeHttpsUrl(id.sourceUrl);
    const factsHtml = (v.verifiedFacts || []).length
      ? (v.verifiedFacts || [])
          .map(
            (f) =>
              `<div class="fi73-item fi73-item-fact">` +
              `<div class="fi73-item-head">` +
              `<span class="fi65-pill fi65-pill-verified">사실 · 인용 일치 (${esc(f.quoteMatch)})</span>` +
              `<span class="fi65-pill fi65-pill-warn">의미적 근거: 인간 검토 필요</span>` +
              `<span class="fi65-pill">${esc(SPEC.domainLabels[f.category] || f.category)}</span>` +
              `<span class="muted">${esc(f.noteNumber)} · ${esc(f.sectionTitle)} · ${esc(f.period)} · ${esc(f.fsDiv)}</span>` +
              `</div>` +
              `<blockquote class="fi73-quote">${esc(f.exactQuote)}</blockquote>` +
              ((f.figures || []).length
                ? `<div class="fi73-figs">${f.figures
                    .map(
                      (fg) =>
                        `<span class="fi65-pill fi65-pill-fact">${esc(fg.label)}: ${esc(fg.rawText)} (${esc(fg.numericString)} ${esc(fg.unit)}, ${esc(fg.currency)}, ${esc(fg.period)})</span>`,
                    )
                    .join(' ')}</div>`
                : '') +
              `</div>`,
          )
          .join('')
      : '<p class="muted">검증 통과 사실 없음</p>';

    const interpsHtml = (v.verifiedInterpretations || []).length
      ? (v.verifiedInterpretations || [])
          .map((it) => {
            const r = it.auditRiskCandidate || {};
            return (
              `<div class="fi73-item fi73-item-ai">` +
              `<div class="fi73-item-head">` +
              `<span class="fi65-pill fi65-pill-declared">AI 해석 · 미검증 후보</span>` +
              `<span class="fi65-pill">${esc(r.ksaIsaRef || 'KSA/ISA 315')}</span>` +
              `<span class="fi65-pill">주장: ${esc((r.assertions || []).join(', '))}</span>` +
              `<span class="muted">근거 Fact: ${esc((it.linkedFactIds || []).join(', '))}</span>` +
              `</div>` +
              `<p><strong>${esc(r.riskTitle || '')}</strong> — ${esc(it.summary || '')}</p>` +
              `<small class="muted">권고 절차(후보): ${esc(r.suggestedProcedure || '')} | FDD 확인점: ${esc(it.fddEvidencePrompt || '')}</small>` +
              `</div>`
            );
          })
          .join('')
      : '<p class="muted">검증 통과 AI 해석 후보 없음</p>';

    const missingHtml = [
      ...(v.unverifiedOrMissing || []).map(
        (m) => `<li><strong>[미확인] ${esc(SPEC.domainLabels[m.category] || m.category)}</strong> (${esc(m.reasonCode)}): ${esc(m.detail)}</li>`,
      ),
      ...(v.rejections || []).map(
        (q) =>
          `<li><strong>[Fail-Closed 격리 · ${esc(q.itemType)}:${esc(q.id)}]</strong> ${esc((q.rejectionCodes || q.codes || []).join(', '))}</li>`,
      ),
    ].join('');

    return (
      `<div class="fi73-meta-bar">` +
      `<span class="fi65-pill fi65-pill-warn">${esc(v.verificationMode === 'SYNTHETIC_MOCK_CONTRACT' ? '합성 Mock 계약 검증' : v.verificationMode)}</span>` +
      `<span class="fi65-pill">실제 AI 정확도 평가: 미수행(Phase 3 대기)</span>` +
      `<span class="fi65-pill">모델: ${esc(result.envelope?.modelId || SPEC.defaultModel)}</span>` +
      `<span class="fi65-pill">캐시: ${esc(v.cacheStatus)}</span>` +
      `<span class="fi65-pill">무결성(비키 해시): ${esc(v.integrityStatus || v.tamperStatus)} · 서버 인증은 TLS/JWT 경계</span>` +
      `</div>` +
      `<div class="notice warn" data-fi73-coverage>` +
      `<strong>공시 분석 범위 (${esc(cov.analyzedChunkCount)}/${esc(cov.totalDocumentChunks)} 청크 · ${esc(cov.coverageRatioPct)}%)</strong> — ${esc(cov.omissionWarning)}` +
      (safeUrl ? ` <a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">공식 공시 원문</a>` : '') +
      `</div>` +
      `<div class="fi73-section"><h4>1. 추출 사실 (원문 인용 일치 · 의미적 근거는 인간 검토 필요)</h4>${factsHtml}</div>` +
      `<div class="fi73-section"><h4>2. AI 해석 · 감사위험 후보 (KSA/ISA 315 · 읽기 전용 후보)</h4>${interpsHtml}</div>` +
      `<div class="fi73-section"><h4>3. 미확인 · 미분석 · Fail-Closed 격리 항목 (${esc((v.unverifiedOrMissing || []).length + (v.rejections || []).length)}건)</h4>` +
      (missingHtml ? `<ul class="fi73-list">${missingHtml}</ul>` : '<p class="muted">격리 또는 누락 기록 없음</p>') +
      `</div>`
    );
  }

  function mountPanel() {
    const host = document.getElementById('fi13Panel');
    if (!host || document.getElementById('fi73DisclosurePanel')) return false;

    const wrap = document.createElement('section');
    wrap.id = 'fi73DisclosurePanel';
    wrap.className = 'fi65-panel fi73-panel';
    wrap.setAttribute('aria-label', 'AI Disclosure Intelligence');
    wrap.innerHTML =
      `<div class="fi65-head">` +
      `<div><h3>AI 공시 분석 (AI Disclosure Intelligence)</h3>` +
      `<small class="muted">공식 공시 원문 서버 취득 전용 · 클라이언트 임의 텍스트 차단 · 월 3,000원 예산 상한 · 읽기 전용 후보 연계</small></div>` +
      `<div class="fi65-badges">` +
      `<span class="fi65-pill">기본 모델: ${esc(SPEC.defaultModel)}</span>` +
      `<span class="fi65-pill fi65-pill-warn">운영 기본 비활성화 (BUILD_LOCK · 외부 AI 호출 차단)</span>` +
      `</div>` +
      `</div>` +
      `<div class="fi65-grid fi73-form">` +
      `<label>공시 출처<select id="fi73Source"><option value="DART">DART (국내)</option><option value="SEC">SEC EDGAR (미국)</option></select></label>` +
      `<label>기업코드 / CIK<input id="fi73CorpId" type="text" placeholder="예: 00401731 또는 0000320193" value="00126380"/></label>` +
      `<label>공시 접수번호 / Accession<input id="fi73RceptNo" type="text" placeholder="14자리 또는 0000000000-00-000000" value="20260310000123"/></label>` +
      `<label>전기 공시번호 (선택)<input id="fi73PriorRceptNo" type="text" placeholder="전기 대비 Diff 시 입력"/></label>` +
      `<label>사업연도<input id="fi73Year" type="text" value="2025"/></label>` +
      `<label>재무제표 구분<select id="fi73FsDiv"><option value="CFS">CFS (연결)</option><option value="OFS">OFS (별도)</option></select></label>` +
      `</div>` +
      `<div class="fi65-actions">` +
      `<button type="button" id="fi73RunBtn" class="primary"${BUILD_LOCK.liveCallsEnabled ? '' : ' disabled aria-disabled="true" title="운영 기본 비활성화 (BUILD_LOCK)"'}>공식 공시 AI 분석 (${BUILD_LOCK.liveCallsEnabled ? '인증' : '운영 비활성화 · BUILD_LOCK'})</button>` +
      `<button type="button" id="fi73ExportAuditBtn" disabled>감사위험 후보 JSON 미리보기 (읽기 전용)</button>` +
      `<button type="button" id="fi73ExportFddBtn" disabled>FDD·보고서 근거 JSON 미리보기 (읽기 전용)</button>` +
      `</div>` +
      `<div id="fi73Result" class="fi73-result">${renderResultHtml(null)}</div>` +
      `<pre id="fi73CandidatePreview" class="fi73-preview" hidden></pre>`;

    host.append(wrap);

    const runBtn = document.getElementById('fi73RunBtn');
    const auditBtn = document.getElementById('fi73ExportAuditBtn');
    const fddBtn = document.getElementById('fi73ExportFddBtn');
    const outEl = document.getElementById('fi73Result');
    const preEl = document.getElementById('fi73CandidatePreview');

    runBtn?.addEventListener('click', async () => {
      runBtn.disabled = true;
      if (preEl) preEl.hidden = true;
      try {
        const res = await analyzeDisclosure({
          source: document.getElementById('fi73Source')?.value || 'DART',
          corpId: document.getElementById('fi73CorpId')?.value || '',
          rceptNo: document.getElementById('fi73RceptNo')?.value || '',
          priorRceptNo: document.getElementById('fi73PriorRceptNo')?.value?.trim() || null,
          fiscalYear: document.getElementById('fi73Year')?.value || '2025',
          fsDiv: document.getElementById('fi73FsDiv')?.value || 'CFS',
          targetSections: [...SPEC.domains],
          modelId: SPEC.defaultModel,
        });
        lastVerifiedState = res.ok ? res.verified : null;
        if (outEl) outEl.innerHTML = renderResultHtml(res);
        if (auditBtn) auditBtn.disabled = !lastVerifiedState;
        if (fddBtn) fddBtn.disabled = !lastVerifiedState;
      } finally {
        runBtn.disabled = false;
      }
    });

    auditBtn?.addEventListener('click', () => {
      if (!lastVerifiedState || !preEl) return;
      preEl.textContent = JSON.stringify(toAuditCandidates(lastVerifiedState), null, 2);
      preEl.hidden = false;
    });

    fddBtn?.addEventListener('click', () => {
      if (!lastVerifiedState || !preEl) return;
      preEl.textContent = JSON.stringify(toFddEvidencePack(lastVerifiedState), null, 2);
      preEl.hidden = false;
    });

    return true;
  }

  // Production BUILD_LOCK: Do NOT auto-mount AI UI on live `research` navigation while locked.
  // Preserves V72.2 production UI 100% unchanged; explicit `mountPanel()` remains available for Mock CI only.
  document.addEventListener('click', (ev) => {
    if (!BUILD_LOCK.liveCallsEnabled) return;
    const btn = ev.target?.closest?.('.nav-item[data-target="research"], [data-target="research"]');
    if (btn) queueMicrotask(mountPanel);
  });

  window.fi73Disclosure = Object.freeze({
    SPEC,
    BUILD_LOCK,
    buildRequestPayload,
    computeCacheKey,
    parseAccountingNumber,
    verifyResponse,
    analyzeDisclosure,
    toAuditCandidates,
    toFddEvidencePack,
    toResearchEvidence,
    cacheStorageKey,
    clearL1Cache,
    mountPanel,
    renderResultHtml,
  });
})();
