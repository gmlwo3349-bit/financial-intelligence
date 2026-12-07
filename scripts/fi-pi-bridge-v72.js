/* Financial Intelligence V72.0 — FI–PI Research Bridge (Compatible with PI fi_pi.research_bridge.v1) */
(function () {
  'use strict';

  const VERSION = '72.0.0';
  const FI_BRIDGE_SCHEMA = 'fi_pi.research_bridge.v1';
  const SCHEMA_VERSION = 1;
  const PRODUCER = 'financial-intelligence';

  const MARKET_CURRENCY = { US: 'USD', KR: 'KRW' };
  const MARKET_CALENDAR = { US: 'XNYS', KR: 'XKRX' };
  const REVISION_CLASSES = new Set(['filing_vintage', 'revised_market_data', 'synthetic_fixture']);
  const SURVIVORSHIP_STATUSES = new Set(['historical_constituents_verified', 'unverified_current_list']);

  // Exact PI FORBIDDEN_BRIDGE_KEYS + FI credential/secret defense-in-depth
  const FORBIDDEN_BRIDGE_KEYS = new Set([
    'password', 'client_secret', 'cookie_secret', 'data_key',
    'token', 'access_token', 'refresh_token',
    'account_id', 'account_no', 'email', 'sub', 'owner', 'api_key',
    'apikey', 'service_role', 'authorization', 'secret',
  ]);

  const REQUIRED_ENVELOPE_KEYS = [
    'schema',
    'version',
    'producer',
    'producer_version',
    'pack_type',
    'research_only',
    'trading_execution_allowed',
    'synthetic',
    'market',
    'currency',
    'calendar',
    'data_availability_utc',
    'provenance',
    'survivorship',
    'payload_sha256',
    'payload',
  ];

  const SHA256_RE = /^[0-9a-f]{64}$/;
  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const UTC_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|\+00:00)$/;
  const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

  function F(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function daysBetween(startIso, endIso) {
    if (!ISO_DATE_RE.test(String(startIso || '')) || !ISO_DATE_RE.test(String(endIso || ''))) return null;
    const ms = Date.parse(endIso) - Date.parse(startIso);
    return Number.isFinite(ms) ? Math.round(ms / 86400000) : null;
  }

  function normalizeUtcIso(v) {
    if (typeof v !== 'string') return null;
    const s = v.trim();
    if (!s) return null;
    if (ISO_DATE_RE.test(s)) return s + 'T00:00:00Z';
    const ms = Date.parse(s);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toISOString().replace(/\.000Z$/, 'Z');
  }

  function compareCodePoints(a, b) {
    const ca = Array.from(a);
    const cb = Array.from(b);
    const len = Math.min(ca.length, cb.length);
    for (let i = 0; i < len; i++) {
      const diff = ca[i].codePointAt(0) - cb[i].codePointAt(0);
      if (diff !== 0) return diff;
    }
    return ca.length - cb.length;
  }

  function formatPythonNumber(value) {
    if (!Number.isFinite(value)) throw new Error('NON_FINITE_NUMBER_IN_PAYLOAD');
    if (Object.is(value, -0)) return '-0.0';
    if (value === 0) return '0';
    const abs = Math.abs(value);
    let s;
    if (abs < 1e-4) {
      // Python switches to scientific notation at < 1e-4 with 2-digit exponent padding (e.g. 1e-05)
      s = value.toExponential();
    } else {
      s = String(value);
    }
    return s.replace(/e([+-])(\d)$/, 'e$10$2');
  }

  function normalizeNegativeZeroDeep(node) {
    if (typeof node === 'number') return Object.is(node, -0) ? 0 : node;
    if (Array.isArray(node)) return node.map(normalizeNegativeZeroDeep);
    if (node && typeof node === 'object') {
      const out = {};
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) {
        out[keys[i]] = normalizeNegativeZeroDeep(node[keys[i]]);
      }
      return out;
    }
    return node;
  }

  /**
   * Byte-for-byte compatible canonical JSON encoder matching PI's:
   *   json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False)
   * Uses Python default separators (", ", ": "), Unicode code-point sorted keys,
   * Python float formatting (including <1e-4 scientific notation & -0.0), and fails closed on NaN/Infinity.
   */
  function canonicalPythonJson(value) {
    if (value === null) return 'null';
    const t = typeof value;
    if (t === 'boolean') return value ? 'true' : 'false';
    if (t === 'number') return formatPythonNumber(value);
    if (t === 'string') return JSON.stringify(value);
    if (Array.isArray(value)) {
      return '[' + value.map((item) => canonicalPythonJson(item)).join(', ') + ']';
    }
    if (t === 'object') {
      const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort(compareCodePoints);
      return '{' + keys.map((k) => JSON.stringify(k) + ': ' + canonicalPythonJson(value[k])).join(', ') + '}';
    }
    throw new Error('UNSUPPORTED_JSON_TYPE:' + t);
  }

  async function sha256Hex(text) {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    throw new Error('WEB_CRYPTO_SHA256_UNAVAILABLE');
  }

  async function fingerprintPayload(payload) {
    return sha256Hex(canonicalPythonJson(payload));
  }

  // Recursive scan matching PI _scan_forbidden_keys
  function scanForbiddenKeys(node, path, hits) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) scanForbiddenKeys(node[i], path + '[' + i + ']', hits);
      return;
    }
    const keys = Object.keys(node);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const low = k.toLowerCase();
      if (FORBIDDEN_BRIDGE_KEYS.has(low)) {
        hits.push(path ? path + '.' + k : k);
      }
      scanForbiddenKeys(node[k], path ? path + '.' + k : k, hits);
    }
  }

  function inferMarket(currency, sourceSystem) {
    const cur = String(currency || '').trim().toUpperCase();
    const src = String(sourceSystem || '').trim().toUpperCase();
    if (cur === 'USD' && (!src || src === 'SEC_EDGAR' || src === 'US')) return 'US';
    if (cur === 'KRW' && (!src || src === 'DART' || src === 'KR')) return 'KR';
    return null;
  }

  /**
   * Fail-closed validator mirroring PI's validate_fi_bridge_envelope(envelope)
   * with exact 16-key check, forbidden key scan, market/currency/calendar coupling,
   * provenance validation, survivorship checks, and SHA-256 verification.
   */
  async function validateBridgeEnvelope(envelope, opts) {
    const options = opts || {};
    const errors = [];
    if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
      return { ok: false, errors: ['INVALID_ENVELOPE_OBJECT'] };
    }

    const forbiddenHits = [];
    scanForbiddenKeys(envelope, '', forbiddenHits);
    if (forbiddenHits.length) {
      errors.push('FORBIDDEN_CREDENTIAL_KEY_DETECTED:' + forbiddenHits.join(','));
    }

    const envKeys = Object.keys(envelope);
    const reqSet = new Set(REQUIRED_ENVELOPE_KEYS);
    const missingKeys = REQUIRED_ENVELOPE_KEYS.filter((k) => !(k in envelope));
    const unknownKeys = envKeys.filter((k) => !reqSet.has(k));
    if (missingKeys.length) errors.push('MISSING_ENVELOPE_KEYS:' + missingKeys.join(','));
    if (unknownKeys.length) errors.push('UNKNOWN_ENVELOPE_KEYS:' + unknownKeys.join(','));

    if (envelope.schema !== FI_BRIDGE_SCHEMA || envelope.version !== SCHEMA_VERSION) {
      errors.push('UNSUPPORTED_BRIDGE_SCHEMA_VERSION');
    }
    if (envelope.research_only !== true || envelope.trading_execution_allowed !== false) {
      errors.push('RESEARCH_ONLY_AND_NO_TRADING_VIOLATED');
    }
    if (envelope.synthetic === true && options.allowSynthetic !== true) {
      errors.push('SYNTHETIC_BRIDGE_BLOCKED');
    }

    const mkt = envelope.market;
    if (!mkt || !MARKET_CURRENCY[mkt] || envelope.currency !== MARKET_CURRENCY[mkt] || envelope.calendar !== MARKET_CALENDAR[mkt]) {
      errors.push('MARKET_CURRENCY_CALENDAR_MISMATCH');
    }

    if (typeof envelope.data_availability_utc !== 'string' || !UTC_ISO_RE.test(envelope.data_availability_utc)) {
      errors.push('INVALID_DATA_AVAILABILITY_UTC');
    }

    const sources = envelope.provenance && Array.isArray(envelope.provenance.sources) ? envelope.provenance.sources : null;
    if (!sources || !sources.length) {
      errors.push('MISSING_PROVENANCE_SOURCES');
    } else {
      for (let i = 0; i < sources.length; i++) {
        const s = sources[i];
        if (!s || typeof s !== 'object') { errors.push('INVALID_SOURCE_ENTRY_' + i); continue; }
        if (!ID_RE.test(String(s.id || ''))) errors.push('INVALID_SOURCE_ID_' + i);
        if (!String(s.name || '').trim()) errors.push('INVALID_SOURCE_NAME_' + i);
        if (!REVISION_CLASSES.has(s.revision_class)) errors.push('INVALID_REVISION_CLASS_' + i);
        if (!UTC_ISO_RE.test(String(s.fetched_at_utc || ''))) errors.push('INVALID_FETCHED_AT_' + i);
        if (!ISO_DATE_RE.test(String(s.available_on || ''))) errors.push('INVALID_AVAILABLE_ON_' + i);
        if (!SHA256_RE.test(String(s.sha256 || ''))) errors.push('INVALID_SOURCE_SHA256_' + i);
        if (!Number.isInteger(s.records) || s.records < 1) errors.push('INVALID_SOURCE_RECORDS_' + i);
      }
    }

    const surv = envelope.survivorship;
    if (
      !surv || typeof surv !== 'object' ||
      !SURVIVORSHIP_STATUSES.has(surv.status) ||
      typeof surv.complete_membership !== 'boolean' ||
      (surv.complete_membership === false && (typeof surv.warning !== 'string' || !surv.warning.trim()))
    ) {
      errors.push('INVALID_SURVIVORSHIP_BLOCK');
    }

    if (typeof envelope.payload_sha256 !== 'string' || !SHA256_RE.test(envelope.payload_sha256)) {
      errors.push('INVALID_PAYLOAD_SHA256_FORMAT');
    } else if (envelope.payload && typeof envelope.payload === 'object') {
      try {
        const actualSha = await fingerprintPayload(envelope.payload);
        if (actualSha !== envelope.payload_sha256) {
          errors.push('PAYLOAD_SHA256_MISMATCH');
        }
      } catch (err) {
        errors.push('PAYLOAD_CANONICALIZATION_FAILED:' + String(err && err.message || err));
      }
    } else {
      errors.push('MISSING_PAYLOAD');
    }

    return { ok: errors.length === 0, errors };
  }

  /**
   * Builds a PI-compatible fi_pi.research_bridge.v1 read-only JSON envelope from
   * verified FI V71.0/V71.1/V71.2/V71.3 research outputs.
   * Strictly separates facts from estimates, rejects stale/mixed/sample/credential inputs.
   */
  async function exportResearchBridgeEnvelope(ctx, opts) {
    const options = opts || {};
    const errors = [];
    if (!ctx || typeof ctx !== 'object') {
      return { ok: false, errors: ['INVALID_CONTEXT'], envelope: null };
    }

    // 1. Forbidden credential/PII key scan on raw input
    const inputForbidden = [];
    scanForbiddenKeys(ctx, '', inputForbidden);
    if (inputForbidden.length) {
      return { ok: false, errors: ['FORBIDDEN_CREDENTIAL_KEY_DETECTED:' + inputForbidden.join(',')], envelope: null };
    }

    // 2. Anti-sample / anti-synthetic gate
    const fin = ctx.financial || null;
    const meta = (fin && fin.meta) || {};
    const analytics = (fin && fin.analytics) || null;
    const srcConcat = [ctx.source, meta.source, meta.name].filter(Boolean).join(' ');
    if (ctx.isSample === true || meta.isSample === true || ctx.synthetic === true || /가상 데이터|가상 제조기업/.test(srcConcat)) {
      if (options.allowSynthetic !== true) {
        return { ok: false, errors: ['SAMPLE_OR_SYNTHETIC_DATA_BLOCKED'], envelope: null };
      }
    }

    // 3. Required verified financial fundamentals & currency/market coupling
    if (!fin || !analytics || !analytics.ok || !Array.isArray(analytics.annual) || !analytics.annual.length) {
      errors.push('INCOMPLETE_FINANCIAL_FUNDAMENTALS');
    }
    if (analytics && analytics.mixedCurrency === true) {
      errors.push('MIXED_CURRENCY_BLOCKED');
    }

    const currency = String(meta.currency || '').trim().toUpperCase();
    const market = String(options.market || inferMarket(currency, meta.sourceSystem) || '').trim().toUpperCase();
    if (!MARKET_CURRENCY[market] || currency !== MARKET_CURRENCY[market]) {
      errors.push('UNSUPPORTED_OR_MISMATCHED_MARKET_CURRENCY');
    }
    if (!String(meta.name || '').trim()) errors.push('MISSING_ISSUER_NAME');
    if (!String(meta.accountingStandard || '').trim()) errors.push('MISSING_ACCOUNTING_STANDARD');
    if (!ISO_DATE_RE.test(String(meta.fiscalEndDate || ''))) errors.push('MISSING_FISCAL_END_DATE');
    if (!String(meta.rceptNo || '').trim()) errors.push('MISSING_FILING_RECEIPT');
    if (!ISO_DATE_RE.test(String(meta.filedDate || ''))) errors.push('MISSING_FILED_DATE');

    // 4. Staleness & Point-in-Time availability checks
    const refIso = ISO_DATE_RE.test(String(options.referenceDate || ''))
      ? options.referenceDate
      : new Date().toISOString().slice(0, 10);
    const maxFilingAgeDays = Number.isInteger(options.maxFilingAgeDays) && options.maxFilingAgeDays > 0 ? options.maxFilingAgeDays : 548;
    const maxMarketAgeDays = Number.isInteger(options.maxMarketAgeDays) && options.maxMarketAgeDays > 0 ? options.maxMarketAgeDays : 90;

    if (ISO_DATE_RE.test(String(meta.filedDate || ''))) {
      const age = daysBetween(meta.filedDate, refIso);
      if (age !== null && age < -2) errors.push('FUTURE_FILING_DATE');
      if (age !== null && age > maxFilingAgeDays) errors.push('STALE_FILING_BLOCKED(' + age + 'd > ' + maxFilingAgeDays + 'd)');
    }

    // Check cross-section currency & market data staleness in valuation
    const val = ctx.valuation || {};
    const valKeys = ['fcff', 'fcfe', 'apv', 'eva', 'ri', 'reverseDcf', 'monteCarlo'];
    for (let i = 0; i < valKeys.length; i++) {
      const m = val[valKeys[i]];
      if (!m || !m.ok) continue;
      if (m.currency && String(m.currency).toUpperCase() !== currency) {
        errors.push('VALUATION_CURRENCY_MISMATCH:' + valKeys[i]);
      }
      if (m.marketProvenance && ISO_DATE_RE.test(String(m.marketProvenance.asOfDate || ''))) {
        const mAge = daysBetween(m.marketProvenance.asOfDate, refIso);
        if (mAge !== null && mAge > maxMarketAgeDays) {
          errors.push('STALE_MARKET_DATA_BLOCKED(' + mAge + 'd > ' + maxMarketAgeDays + 'd)');
        }
      }
    }

    if (errors.length) {
      return { ok: false, errors, envelope: null };
    }

    const availUtc = normalizeUtcIso(meta.acceptanceDateTime || meta.filedDate);
    const fetchedUtc = normalizeUtcIso(options.fetchedAtUtc || meta.acceptanceDateTime || (refIso + 'T00:00:00Z'));

    // Strictly separated facts vs estimates payload
    const validAnnual = analytics.annual.filter((a) => a.ok);
    const latestAnnual = validAnnual[validAnnual.length - 1];
    const factsBlock = {
      tier: 'VERIFIED_DISCLOSURE_FACTS',
      issuer: {
        name: meta.name,
        ticker: meta.ticker || null,
        cik: meta.cik || null,
        corp_code: meta.code || null,
        sector: String(ctx.sector || 'nonfinancial').toLowerCase(),
        market,
        currency,
        accounting_standard: meta.accountingStandard,
        consolidation_basis: meta.fs || 'CFS',
      },
      units: {
        monetary: currency + '_BASE_UNIT_1',
        ratios: 'PERCENT',
        shares: 'SHARES_COUNT',
      },
      filing_availability: {
        source_system: meta.sourceSystem || (market === 'US' ? 'SEC_EDGAR' : 'DART'),
        form: meta.form || null,
        receipt_no: meta.rceptNo,
        fiscal_year: Number(meta.year || meta.fiscalYear),
        fiscal_end_date: meta.fiscalEndDate,
        filed_date: meta.filedDate,
        acceptance_datetime_utc: availUtc,
      },
      fundamentals: {
        latest_metrics: latestAnnual ? latestAnnual.metrics : null,
        latest_ratios: latestAnnual ? (latestAnnual.ratios || null) : null,
        history_summary: analytics.summary || null,
        valid_years_count: validAnnual.length,
      },
    };

    const estimatesBlock = {
      tier: 'MODEL_ESTIMATES_AND_ASSUMPTIONS',
      blended_target_price: null, // Strictly prohibited
      explicit_assumptions: ctx.explicitAssumptions || null,
      valuation: {
        fcff_per_share: val.fcff && val.fcff.ok && F(val.fcff.perShare) ? val.fcff.perShare : null,
        fcfe_per_share: val.fcfe && val.fcfe.ok && F(val.fcfe.perShare) ? val.fcfe.perShare : null,
        apv_per_share: val.apv && val.apv.ok && F(val.apv.perShare) ? val.apv.perShare : null,
        eva_per_share: val.eva && val.eva.ok && F(val.eva.perShare) ? val.eva.perShare : null,
        ri_per_share: val.ri && val.ri.ok && F(val.ri.perShare) ? val.ri.perShare : null,
        reverse_dcf_implied_growth_pct: val.reverseDcf && val.reverseDcf.ok && F(val.reverseDcf.impliedGrowthPct) ? val.reverseDcf.impliedGrowthPct : null,
        monte_carlo_p50: val.monteCarlo && val.monteCarlo.ok && val.monteCarlo.stats && F(val.monteCarlo.stats.p50) ? val.monteCarlo.stats.p50 : null,
        monte_carlo_p10: val.monteCarlo && val.monteCarlo.ok && val.monteCarlo.stats && F(val.monteCarlo.stats.p10) ? val.monteCarlo.stats.p10 : null,
        monte_carlo_p90: val.monteCarlo && val.monteCarlo.ok && val.monteCarlo.stats && F(val.monteCarlo.stats.p90) ? val.monteCarlo.stats.p90 : null,
        currency,
      },
      peer_summary: ctx.peers && ctx.peers.ok ? {
        included_count: ctx.peers.includedCount,
        excluded_count: ctx.peers.excludedCount,
        allowed_multiples: ctx.peers.allowedMultiples,
        blocked_multiples: ctx.peers.blockedMultiples,
        per_median_clean: ctx.peers.multipleStats && ctx.peers.multipleStats.per ? ctx.peers.multipleStats.per.medianClean : null,
        pbr_median_clean: ctx.peers.multipleStats && ctx.peers.multipleStats.pbr ? ctx.peers.multipleStats.pbr.medianClean : null,
      } : null,
    };

    const payload = normalizeNegativeZeroDeep({
      facts: factsBlock,
      estimates: estimatesBlock,
    });

    const payloadSha256 = await fingerprintPayload(payload);
    const filingSourceSha256 = await fingerprintPayload(factsBlock.filing_availability);
    const sourceId = market === 'US' ? 'sec_edgar_filing' : 'dart_fss_filing';
    const sourceHost = market === 'US' ? 'data.sec.gov' : 'opendart.fss.or.kr';

    const envelope = {
      schema: FI_BRIDGE_SCHEMA,
      version: SCHEMA_VERSION,
      producer: PRODUCER,
      producer_version: VERSION,
      pack_type: String(options.packType || 'fi_issuer_research_v1'),
      research_only: true,
      trading_execution_allowed: false,
      synthetic: Boolean(ctx.synthetic === true),
      market,
      currency,
      calendar: MARKET_CALENDAR[market],
      data_availability_utc: availUtc,
      provenance: {
        sources: [
          {
            id: sourceId,
            name: meta.source || (market === 'US' ? 'SEC EDGAR Filing' : 'Open DART Filing'),
            revision_class: ctx.synthetic === true ? 'synthetic_fixture' : 'filing_vintage',
            fetched_at_utc: fetchedUtc,
            available_on: meta.filedDate,
            sha256: filingSourceSha256,
            records: validAnnual.length,
            url_host: sourceHost,
          },
        ],
      },
      survivorship: {
        status: 'unverified_current_list',
        complete_membership: false,
        warning: '단일 발행사 공시 기반 FI 리서치 익스포트이므로 전체 시장 역사적 구성종목 생존자 편향 제거를 주장하지 않습니다.',
      },
      payload_sha256: payloadSha256,
      payload,
    };

    const validation = await validateBridgeEnvelope(envelope, { allowSynthetic: Boolean(options.allowSynthetic) });
    if (!validation.ok) {
      return { ok: false, errors: validation.errors, envelope: null };
    }

    return {
      ok: true,
      errors: [],
      envelope,
      json: canonicalPythonJson(envelope),
    };
  }

  // --- Lazy UI Panel Mounted on [data-page="report"] ---
  function mountPanel() {
    const reportPage = document.getElementById('reportPanel') || document.querySelector('[data-page="report"]');
    if (!reportPage) return null;
    let box = document.getElementById('fi72PiBridgePanel');
    if (!box) {
      box = document.createElement('section');
      box.id = 'fi72PiBridgePanel';
      box.className = 'panel';
      box.setAttribute('aria-label', 'V72.0 FI-PI Research Bridge Export');
      box.style.marginTop = '14px';
      box.innerHTML =
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">' +
        '<div><h3 style="margin:0;font-size:15px;">FI–PI 리서치 브리지 내보내기 · V72.0 (<code>fi_pi.research_bridge.v1</code>)</h3>' +
        '<div style="font-size:12px;color:var(--t3,#64748b);margin-top:2px;">읽기 전용 JSON 익스포트 · 자동매매 금지 · 공용 DB 미사용 · 결정론적 SHA-256 검증.</div></div>' +
        '<span class="badge">V72.0</span>' +
        '</div>' +
        '<div id="fi72Status" class="notice" role="status" style="margin:8px 0 0;">Portfolio Intelligence(PI) 호환 <code>fi_pi.research_bridge.v1</code> 스키마로 검증된 리서치 JSON을 생성합니다.</div>';
      reportPage.appendChild(box);
    }
    return box;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      document.querySelector('.nav-item[data-target="report"]')?.addEventListener('click', () => mountPanel(), { once: true });
    });
  } else {
    document.querySelector('.nav-item[data-target="report"]')?.addEventListener('click', () => mountPanel(), { once: true });
  }

  window.fi72PiBridge = {
    version: VERSION,
    schema: FI_BRIDGE_SCHEMA,
    schemaVersion: SCHEMA_VERSION,
    REQUIRED_ENVELOPE_KEYS,
    FORBIDDEN_BRIDGE_KEYS: Array.from(FORBIDDEN_BRIDGE_KEYS),
    canonicalPythonJson,
    fingerprintPayload,
    validateBridgeEnvelope,
    exportResearchBridgeEnvelope,
    mountPanel,
  };
})();
