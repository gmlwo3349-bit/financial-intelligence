/* V65.1 Research Assurance — Company Research Workspace, Actual DART/SEC Filing Identity Verification,
 * VERIFIED/DECLARED/UNVERIFIED Evidence Separation, Forecast History Integrity Chain,
 * Authenticated Supabase Sync Integration (fi_research_workspace_v41), & Valuation History.
 * Reuses V64-validated engines (valModel, fi623Integrity, fi63Valuation) and existing V41 sync layer.
 * Zero DB schema changes, zero Secrets changes, zero mutations to legacy V13/V41/V57-V64 data.
 */
(() => {
  'use strict';

  const VERSION = '65.1.0';
  const FORMAT = 'FI_RESEARCH_V65_1';
  const MAX_IMPORT_BYTES = 2_000_000;
  const MAX_ENVELOPE_BYTES = 3_500_000;
  const MAX_HISTORY = 50;
  const MAX_RECOVERY = 5;
  const MAX_WORKSPACES = 40;
  const VALID_STANCES = ['LONG', 'NEUTRAL', 'SHORT', 'WATCH'];
  const VALID_SOURCE_TYPES = ['PRIMARY_FILING', 'EARNINGS_CALL', 'INDUSTRY_REPORT', 'USER_ESTIMATE'];
  const VALID_CATEGORIES = ['SEGMENT_GROWTH', 'VOLUME_PRICE', 'ARPU_USERS'];
  const DART_RCP_RE = /^\d{14}$/;
  const DART_CORP_RE = /^\d{8}$/;
  const SEC_ACCN_RE = /^\d{10}-\d{2}-\d{6}$/;
  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const SHA256_RE = /^[a-f0-9]{64}$/;

  const F = (x) => typeof x === 'number' && Number.isFinite(x);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function fnv1aHex(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return ('00000000' + (h >>> 0).toString(16)).slice(-8);
  }

  function currentScope() {
    if (typeof window.fiCloudAccountScope === 'string' && window.fiCloudAccountScope.trim()) {
      return window.fiCloudAccountScope.trim();
    }
    if (typeof window.fi13Account === 'function') {
      const acct = window.fi13Account();
      if (acct && typeof acct === 'string' && acct.trim()) return acct.trim();
    }
    const accEl = document.getElementById('fiCloudAccount');
    const txt = accEl?.textContent?.trim() || '';
    if (typeof fiCloudMode !== 'undefined' && fiCloudMode && txt && txt !== '로컬' && txt !== '미로그인') {
      return 'cloud_' + fnv1aHex(txt);
    }
    return 'local';
  }

  function storageKey(scope) {
    const sc = String(scope || currentScope()).trim().replace(/[^A-Za-z0-9._:/-]/g, '_') || 'local';
    return `fi.research.v65.${sc}`;
  }

  function recoveryKey(scope) {
    const sc = String(scope || currentScope()).trim().replace(/[^A-Za-z0-9._:/-]/g, '_') || 'local';
    return `fi.research.v65.recovery.${sc}`;
  }

  function isValidDartReceipt(rcp) {
    const s = String(rcp || '').trim();
    if (!DART_RCP_RE.test(s)) return false;
    const y = Number(s.slice(0, 4));
    const m = Number(s.slice(4, 6));
    const d = Number(s.slice(6, 8));
    if (y < 1999 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function parseSecAccession(accn) {
    const s = String(accn || '').trim();
    if (!SEC_ACCN_RE.test(s)) return null;
    const [cik10, yyStr, seq] = s.split('-');
    return { cik10, yy: Number(yyStr), seq };
  }

  function padCik10(cik) {
    const digits = String(cik || '').replace(/\D/g, '');
    if (!digits || digits.length > 10) return null;
    return digits.padStart(10, '0');
  }

  function isDemoSourceText(src) {
    const s = String(src || '').trim();
    return s === '가상 데이터' || /가상|샘플|synthetic|demo/i.test(s);
  }

  function isSecSourceText(src) {
    return /SEC\s*(EDGAR|10-K|10-Q|20-F|Filing)/i.test(String(src || '').trim());
  }

  async function sha256Hex(raw) {
    if (!globalThis.crypto?.subtle) return null;
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(raw)));
    return Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');
  }

  function fmtNum(x, digits = 2) {
    if (!F(x)) return '—';
    return x.toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  function fmtPct(x, digits = 2) {
    if (!F(x)) return '—';
    return `${x.toFixed(digits)}%`;
  }

  // ---------------------------------------------------------------------------
  // 1. Primary Filing Provenance, Actual DART/SEC Identity Verification & 3-Tier Evidence
  // ---------------------------------------------------------------------------
  function verifyFilingIdentity(claim, context = null) {
    const c = claim && typeof claim === 'object' ? claim : {};
    const receipt = String(c.filingReceipt || c.rceptNo || c.accessionNumber || '').trim();
    const isDart = isValidDartReceipt(receipt);
    const secParsed = parseSecAccession(receipt);
    const formatValid = isDart || Boolean(secParsed);
    const authority = isDart ? 'DART' : (secParsed ? 'SEC' : 'UNKNOWN');
    const reasons = [];

    const checks = {
      format: formatValid,
      calendarDate: isDart ? true : (secParsed ? true : false),
      nonDemoSource: true,
      receiptMatch: false,
      entityMatch: false,
      periodMatch: false,
      fsMatch: true,
      integrityOk: false,
      submitterCik10: secParsed ? secParsed.cik10 : null,
      submitterMatchesIssuer: secParsed && c.cik ? padCik10(c.cik) === secParsed.cik10 : null,
    };

    if (!formatValid) {
      reasons.push('INVALID_RECEIPT_FORMAT_OR_DATE');
      return {
        ok: false,
        verified: false,
        verificationStatus: 'UNVERIFIED',
        authority,
        formatValid: false,
        identityMatched: false,
        checks,
        reasons,
      };
    }

    // Note: In SEC EDGAR accession numbers (SSSSSSSSSS-YY-NNNNNN), the 10-digit prefix is the
    // *submitter* (often a third-party filing agent/printer), NOT always the registrant/issuer CIK.
    // Therefore submitter !== issuer CIK is recorded informatively and NEVER treated as a mismatch
    // by itself; actual issuer CIK must be verified against the filing record or SEC registry.
    if (secParsed && c.cik && !padCik10(c.cik)) {
      reasons.push('INVALID_SEC_CIK_FORMAT');
      return {
        ok: true,
        verified: false,
        verificationStatus: 'UNVERIFIED',
        authority,
        formatValid: true,
        identityMatched: false,
        checks,
        reasons,
      };
    }

    if (!context || typeof context !== 'object') {
      reasons.push('FORMAT_ONLY_NO_FILING_CONTEXT');
      if (secParsed && checks.submitterMatchesIssuer === false) {
        reasons.push('SEC_SUBMITTER_DIFFERS_FROM_ISSUER_CIK');
      }
      return {
        ok: true,
        verified: false,
        verificationStatus: 'DECLARED',
        authority,
        formatValid: true,
        identityMatched: false,
        checks,
        reasons,
      };
    }

    const ctxMeta = context.meta && typeof context.meta === 'object' ? context.meta : {};
    const ctxRows = Array.isArray(context.rows) ? context.rows : [];
    const ctxRegistry = Array.isArray(context.registry) ? context.registry : [];
    const srcText = String(ctxMeta.source || c.source || '').trim();

    if (isDemoSourceText(srcText)) {
      checks.nonDemoSource = false;
      reasons.push('DEMO_OR_SYNTHETIC_SOURCE');
      return {
        ok: true,
        verified: false,
        verificationStatus: 'UNVERIFIED',
        authority,
        formatValid: true,
        identityMatched: false,
        checks,
        reasons,
      };
    }

    // Path A: Registry list verification (e.g., Open DART /api/dart/list or SEC submissions list)
    if (ctxRegistry.length > 0) {
      const match = ctxRegistry.find((item) => {
        const ir = String(item?.rcept_no || item?.accessionNumber || item?.filingReceipt || '').trim();
        return ir === receipt;
      });
      if (!match) {
        reasons.push('RECEIPT_NOT_FOUND_IN_REGISTRY');
        return {
          ok: true,
          verified: false,
          verificationStatus: 'UNVERIFIED',
          authority,
          formatValid: true,
          identityMatched: false,
          checks,
          reasons,
        };
      }
      checks.receiptMatch = true;
      const regCorp = String(match.corp_code || '').trim();
      const regCik = padCik10(match.cik || (secParsed ? secParsed.cik10 : ''));
      const claimCorp = String(c.corpCode || ctxMeta.code || '').trim();
      const claimCik = padCik10(c.cik || ctxMeta.cik || '');

      if (authority === 'DART') {
        checks.entityMatch = Boolean(regCorp && DART_CORP_RE.test(regCorp) && (!claimCorp || claimCorp === regCorp));
        if (!checks.entityMatch) reasons.push('DART_CORP_CODE_MISMATCH');
      } else {
        // Match against actual issuer CIK in SEC registry (submitter prefix may be a filing agent)
        const regIssuerCik = padCik10(match.cik || '');
        checks.submitterMatchesIssuer = regIssuerCik ? regIssuerCik === secParsed.cik10 : null;
        checks.entityMatch = Boolean(regIssuerCik && (!claimCik || claimCik === regIssuerCik));
        if (!checks.entityMatch) reasons.push('SEC_ENTITY_CIK_MISMATCH');
      }

      const regYear = String(match.bsns_year || match.fiscalYear || '').trim();
      const claimYear = String(c.fiscalYear || ctxMeta.year || '').trim();
      checks.periodMatch = !claimYear || !regYear ? Boolean(regYear || claimYear) : regYear === claimYear;
      if (!checks.periodMatch) reasons.push('FISCAL_YEAR_MISMATCH');
      checks.integrityOk = true;

      const verified = checks.receiptMatch && checks.entityMatch && checks.periodMatch;
      return {
        ok: true,
        verified,
        verificationStatus: verified ? 'VERIFIED' : 'UNVERIFIED',
        authority,
        formatValid: true,
        identityMatched: verified,
        checks,
        reasons,
        matchedRecord: {
          rceptNo: receipt,
          corpCode: regCorp || null,
          cik: regCik || null,
          fiscalYear: regYear || null,
          reportName: match.report_nm || match.form || null,
        },
      };
    }

    // Path B: Loaded primary filing rows verification
    if (!ctxRows.length) {
      reasons.push('NO_LOADED_FILING_ROWS');
      return {
        ok: true,
        verified: false,
        verificationStatus: 'DECLARED',
        authority,
        formatValid: true,
        identityMatched: false,
        checks,
        reasons,
      };
    }

    const rowReceipts = new Set(
      ctxRows
        .map((r) => String(r?.rcept_no || r?.accessionNumber || '').trim())
        .filter(Boolean)
    );
    if (ctxMeta.rceptNo) rowReceipts.add(String(ctxMeta.rceptNo).trim());
    checks.receiptMatch = rowReceipts.has(receipt);
    if (!checks.receiptMatch) reasons.push('RECEIPT_MISMATCH_WITH_LOADED_FILING');

    const rowCorpCodes = new Set(
      ctxRows.map((r) => String(r?.corp_code || '').trim()).filter((x) => DART_CORP_RE.test(x))
    );
    const metaCorp = String(ctxMeta.code || '').trim();
    const claimCorp = String(c.corpCode || metaCorp || '').trim();

    if (authority === 'DART') {
      const isPrimaryDartSource = srcText === 'Open DART 실데이터';
      if (!isPrimaryDartSource) {
        checks.nonDemoSource = false;
        reasons.push('NON_PRIMARY_DART_SOURCE');
      }
      const loadedCorp = rowCorpCodes.size === 1 ? [...rowCorpCodes][0] : (DART_CORP_RE.test(metaCorp) ? metaCorp : null);
      checks.entityMatch = Boolean(loadedCorp && DART_CORP_RE.test(loadedCorp) && (!claimCorp || claimCorp === loadedCorp));
      if (!checks.entityMatch) reasons.push('DART_CORP_CODE_UNVERIFIED_OR_MISMATCH');

      const rowYears = new Set(ctxRows.map((r) => String(r?.bsns_year || '').trim()).filter((y) => /^\d{4}$/.test(y)));
      const loadedYear = rowYears.size === 1 ? [...rowYears][0] : String(ctxMeta.year || '').trim();
      const claimYear = String(c.fiscalYear || loadedYear || '').trim();
      const rcpYear = Number(receipt.slice(0, 4));
      const fyNum = Number(loadedYear);
      checks.periodMatch = Boolean(
        /^\d{4}$/.test(loadedYear) &&
        (!claimYear || claimYear === loadedYear) &&
        Number.isFinite(fyNum) &&
        rcpYear >= fyNum
      );
      if (!checks.periodMatch) reasons.push('DART_FISCAL_YEAR_MISMATCH');

      const loadedFs = String(ctxMeta.fs || ctxRows.find((r) => r?.fs_div)?.fs_div || '').trim().toUpperCase();
      const claimFs = String(c.fs || loadedFs || '').trim().toUpperCase();
      checks.fsMatch = ['CFS', 'OFS'].includes(loadedFs) && (!claimFs || claimFs === loadedFs);
      if (!checks.fsMatch) reasons.push('DART_FS_DIV_MISMATCH');
    } else {
      const isPrimarySecSource = isSecSourceText(srcText);
      if (!isPrimarySecSource) {
        checks.nonDemoSource = false;
        reasons.push('NON_PRIMARY_SEC_SOURCE');
      }
      const loadedCik = padCik10(ctxMeta.cik || ctxRows.find((r) => r?.cik)?.cik || '');
      const claimCik = padCik10(c.cik || loadedCik || '');
      checks.submitterMatchesIssuer = loadedCik ? loadedCik === secParsed.cik10 : null;
      checks.entityMatch = Boolean(loadedCik && (!claimCik || claimCik === loadedCik));
      if (!checks.entityMatch) reasons.push('SEC_ENTITY_CIK_MISMATCH');

      const loadedYear = String(ctxMeta.year || ctxRows.find((r) => r?.bsns_year)?.bsns_year || '').trim();
      const claimYear = String(c.fiscalYear || loadedYear || '').trim();
      checks.periodMatch = Boolean(/^\d{4}$/.test(loadedYear) && (!claimYear || claimYear === loadedYear));
      if (!checks.periodMatch) reasons.push('SEC_FISCAL_YEAR_MISMATCH');
    }

    const integrity = window.fi623Integrity?.validateFiling
      ? window.fi623Integrity.validateFiling(ctxRows, {
          source: srcText,
          fs: ctxMeta.fs || 'CFS',
          year: ctxMeta.year || '',
        })
      : null;
    checks.integrityOk = integrity ? Boolean(integrity.ok && !integrity.mixedCurrency && integrity.bsBalanced !== false) : true;
    if (!checks.integrityOk) reasons.push('FILING_INTEGRITY_FAILED');

    const verified =
      checks.format &&
      checks.nonDemoSource &&
      checks.receiptMatch &&
      checks.entityMatch &&
      checks.periodMatch &&
      checks.fsMatch &&
      checks.integrityOk;

    return {
      ok: true,
      verified,
      verificationStatus: verified ? 'VERIFIED' : 'UNVERIFIED',
      authority,
      formatValid: true,
      identityMatched: verified,
      checks,
      reasons,
    };
  }

  async function verifyFilingIdentityRemote(claim, opts = {}) {
    const c = claim && typeof claim === 'object' ? claim : {};
    const receipt = String(c.filingReceipt || c.rceptNo || '').trim();
    if (!isValidDartReceipt(receipt)) {
      return {
        ...verifyFilingIdentity(c, null),
        remoteChecked: false,
      };
    }
    const corpCode = String(c.corpCode || '').trim();
    if (!DART_CORP_RE.test(corpCode)) {
      return {
        ok: false,
        verified: false,
        verificationStatus: 'DECLARED',
        authority: 'DART',
        formatValid: true,
        identityMatched: false,
        remoteChecked: false,
        reasons: ['MISSING_CORP_CODE_FOR_REMOTE_CHECK'],
      };
    }
    const fetcher = typeof opts.fetcher === 'function'
      ? opts.fetcher
      : (typeof fiCloudApi === 'function' ? fiCloudApi : null);
    if (!fetcher || !navigator.onLine) {
      return {
        ok: true,
        verified: false,
        verificationStatus: 'DECLARED',
        authority: 'DART',
        formatValid: true,
        identityMatched: false,
        remoteChecked: false,
        reasons: ['REMOTE_VERIFICATION_UNAVAILABLE'],
      };
    }
    try {
      const bgnDe = `${Number(receipt.slice(0, 4)) - 1}0101`;
      const endDe = `${receipt.slice(0, 4)}1231`;
      const res = await fetcher(`/api/dart/list?corp_code=${encodeURIComponent(corpCode)}&bgn_de=${bgnDe}&end_de=${endDe}`);
      const list = Array.isArray(res?.list) ? res.list : (Array.isArray(res) ? res : []);
      const verifiedRes = verifyFilingIdentity(c, { registry: list, meta: { source: 'Open DART 실데이터', code: corpCode } });
      return { ...verifiedRes, remoteChecked: true };
    } catch (e) {
      return {
        ok: false,
        verified: false,
        verificationStatus: 'DECLARED',
        authority: 'DART',
        formatValid: true,
        identityMatched: false,
        remoteChecked: false,
        reasons: ['REMOTE_CHECK_ERROR', String(e?.message || e)],
      };
    }
  }

  function validateEvidence(ev, filingContext = null) {
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
      return { ok: false, error: '근거(evidence) 객체가 필요합니다.' };
    }
    const sourceType = String(ev.sourceType || '').trim();
    if (!VALID_SOURCE_TYPES.includes(sourceType)) {
      return { ok: false, error: `허용되지 않은 근거 유형(${sourceType || '빈 값'})입니다.` };
    }
    const citation = String(ev.citation || '').trim();
    if (!citation || citation.length > 500) {
      return { ok: false, error: '근거 출처 설명(citation)을 1~500자 이내로 입력해야 합니다(임의 생성 금지).' };
    }
    const asOfDate = String(ev.asOfDate || '').trim();
    if (!ISO_DATE_RE.test(asOfDate)) {
      return { ok: false, error: '근거 기준일(asOfDate)은 YYYY-MM-DD 형식이어야 합니다.' };
    }
    const filingReceipt = String(ev.filingReceipt || '').trim();
    let identityCheck = null;
    let verificationStatus = 'DECLARED';

    if (sourceType === 'PRIMARY_FILING') {
      if (!isValidDartReceipt(filingReceipt) && !parseSecAccession(filingReceipt)) {
        return {
          ok: false,
          error: 'PRIMARY_FILING 근거는 유효한 날짜의 14자리 DART 접수번호 또는 SEC Accession(0000000000-00-000000)이 필수입니다.',
        };
      }
      identityCheck = verifyFilingIdentity(
        {
          filingReceipt,
          corpCode: ev.corpCode || filingContext?.meta?.code || null,
          cik: ev.cik || filingContext?.meta?.cik || null,
          fiscalYear: ev.fiscalYear || filingContext?.meta?.year || null,
          fs: ev.fs || filingContext?.meta?.fs || null,
          source: ev.source || filingContext?.meta?.source || null,
        },
        filingContext
      );
      verificationStatus = identityCheck.verificationStatus;
    } else {
      verificationStatus = 'DECLARED';
    }

    return {
      ok: true,
      evidence: {
        sourceType,
        citation,
        filingReceipt: filingReceipt || null,
        corpCode: ev.corpCode ? String(ev.corpCode).trim() : null,
        cik: ev.cik ? padCik10(ev.cik) : null,
        fiscalYear: ev.fiscalYear ? String(ev.fiscalYear).trim() : null,
        asOfDate,
        tier: sourceType === 'PRIMARY_FILING' ? 'FACT_PRIMARY_FILING' : 'USER_EVIDENCE',
        verificationStatus,
        verifiedIdentity: verificationStatus === 'VERIFIED',
        identityReasons: identityCheck ? identityCheck.reasons : ['USER_DECLARED_NON_FILING'],
      },
    };
  }

  function summarizeEvidenceTiers(ws) {
    const counts = { verified: 0, declared: 0, unverified: 0, total: 0 };
    if (!ws || typeof ws !== 'object') return counts;
    const tally = (status) => {
      counts.total++;
      if (status === 'VERIFIED') counts.verified++;
      else if (status === 'DECLARED') counts.declared++;
      else counts.unverified++;
    };
    if (Array.isArray(ws.thesis?.evidence)) {
      for (const ev of ws.thesis.evidence) tally(ev?.verificationStatus || 'DECLARED');
    }
    if (Array.isArray(ws.drivers)) {
      for (const d of ws.drivers) tally(d?.evidence?.verificationStatus || 'UNVERIFIED');
    }
    if (Array.isArray(ws.actuals)) {
      for (const a of ws.actuals) tally(a?.verificationStatus || (a?.filingReceipt ? 'DECLARED' : 'UNVERIFIED'));
    }
    return counts;
  }

  function verifyProvenance(rows, meta = {}) {
    const safeRows = Array.isArray(rows) ? rows : [];
    const source = String(meta.source || '').trim();
    const fs = String(meta.fs || '').trim();
    const year = String(meta.year || '').trim();
    const code = String(meta.code || '').trim();
    const cik = padCik10(meta.cik || '');
    const name = String(meta.name || '').trim() || '미확인 기업';
    const warnings = [];

    const integrity = window.fi623Integrity?.validateFiling
      ? window.fi623Integrity.validateFiling(safeRows, { source, fs, year })
      : null;

    const analyzed = typeof analyze === 'function' && safeRows.length ? analyze(safeRows) : null;
    const revRaw = analyzed?.a?.rev?.v ?? null;
    const opRaw = analyzed?.a?.op?.v ?? null;
    const netRaw = analyzed?.a?.net?.v ?? null;
    const eqRaw = analyzed?.a?.equity?.v ?? null;
    const currency = integrity?.currencies?.length === 1
      ? integrity.currencies[0]
      : (safeRows.find((r) => r?.currency)?.currency || String(meta.currency || '').trim() || null);

    const rceptNo =
      integrity?.latestReceipt ||
      safeRows.find((r) => isValidDartReceipt(r?.rcept_no) || parseSecAccession(r?.rcept_no || r?.accessionNumber))?.rcept_no ||
      safeRows.find((r) => parseSecAccession(r?.accessionNumber))?.accessionNumber ||
      (meta.rceptNo ? String(meta.rceptNo).trim() : null);

    const isDemo = isDemoSourceText(source);
    const identityCheck = rceptNo
      ? verifyFilingIdentity(
          { filingReceipt: rceptNo, corpCode: code, cik, fiscalYear: year, fs, source },
          { rows: safeRows, meta: { source, code, cik, year, fs, rceptNo } }
        )
      : null;
    const bsBalanced = integrity ? integrity.bsBalanced : null;
    const mixedCurrency = integrity ? integrity.mixedCurrency : false;

    let status = 'UNVERIFIED';
    let verificationStatus = 'UNVERIFIED';
    if (isDemo) {
      status = 'NON_PRIMARY_DEMO';
      verificationStatus = 'UNVERIFIED';
      warnings.push('현재 적재 데이터는 가상/샘플 자료입니다. 실제 공시 사실로 간주할 수 없습니다.');
    } else if (identityCheck?.verified && !mixedCurrency) {
      status = 'PRIMARY_FILING';
      verificationStatus = 'VERIFIED';
    } else {
      status = 'UNVERIFIED';
      verificationStatus = identityCheck?.formatValid && !safeRows.length ? 'DECLARED' : 'UNVERIFIED';
      if (!rceptNo || !identityCheck?.formatValid) {
        warnings.push('공시 접수번호(rcept_no / Accession)가 미확인되어 원문 출처 검증이 불가합니다.');
      } else if (identityCheck && !identityCheck.verified) {
        warnings.push(`공시 신원 검증 미통과(${identityCheck.reasons.join(', ')}). 접수번호 형식만으로 1차 공시 검증을 인정하지 않습니다.`);
      }
      if (mixedCurrency) warnings.push('복수 통화가 혼재되어 있어 재무 수치 비교 및 가치평가를 보류해야 합니다.');
      if (integrity && !integrity.ok) warnings.push('공시 무결성 점검에서 오류가 탐지되었습니다.');
    }

    return {
      status,
      verificationStatus,
      isPrimaryFiling: status === 'PRIMARY_FILING',
      identityVerified: Boolean(identityCheck?.verified),
      identityChecks: identityCheck?.checks || null,
      identityReasons: identityCheck?.reasons || [],
      tier: status === 'PRIMARY_FILING' ? 'FACT_PRIMARY_FILING' : (status === 'NON_PRIMARY_DEMO' ? 'FACT_SYNTHETIC_DEMO' : 'UNVERIFIED_SOURCE'),
      name,
      code: code || null,
      cik,
      year: year || null,
      fs: fs || null,
      currency,
      source: source || '미확인',
      rceptNo,
      bsBalanced,
      dataQualityGrade: integrity?.dataQuality?.grade || null,
      filingYearDelta: integrity?.freshness?.filingYearDelta ?? null,
      baseRevRaw: revRaw,
      baseOpRaw: opRaw,
      baseNetRaw: netRaw,
      baseEquityRaw: eqRaw,
      baseRevEok: F(revRaw) ? revRaw / 1e8 : null,
      baseOpEok: F(opRaw) ? opRaw / 1e8 : null,
      warnings,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. Account-Scoped Research Workspace Storage & Investment Thesis
  // ---------------------------------------------------------------------------
  function emptyStore() {
    return {
      format: FORMAT,
      version: VERSION,
      updatedAt: new Date().toISOString(),
      workspaces: {},
    };
  }

  function loadStore(scope) {
    try {
      const raw = localStorage.getItem(storageKey(scope));
      if (!raw) return emptyStore();
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.format !== FORMAT || typeof parsed.workspaces !== 'object' || Array.isArray(parsed.workspaces)) {
        return emptyStore();
      }
      return parsed;
    } catch {
      return emptyStore();
    }
  }

  function saveStore(store, scope) {
    if (!store || store.format !== FORMAT || typeof store.workspaces !== 'object' || Array.isArray(store.workspaces)) {
      return { ok: false, error: '유효하지 않은 V65 연구 저장소 구조입니다.' };
    }
    const keys = Object.keys(store.workspaces);
    if (keys.length > MAX_WORKSPACES) {
      return { ok: false, error: `연구 워크스페이스 최대 개수(${MAX_WORKSPACES}개)를 초과했습니다.` };
    }
    const next = { ...store, updatedAt: new Date().toISOString() };
    const serialized = JSON.stringify(next);
    if (serialized.length > MAX_IMPORT_BYTES) {
      return { ok: false, error: '저장소 크기 한도(2MB)를 초과했습니다.' };
    }
    const k = storageKey(scope);
    const prevRaw = localStorage.getItem(k);
    try {
      localStorage.setItem(k, serialized);
      return { ok: true, key: k, bytes: serialized.length, checksum: fnv1aHex(serialized) };
    } catch (e) {
      if (prevRaw !== null) {
        try { localStorage.setItem(k, prevRaw); } catch {}
      }
      return { ok: false, error: e?.message || '로컬 저장 실패' };
    }
  }

  function makeCompanyKey(meta = {}) {
    const id = String(meta.code || meta.name || 'default').trim().toLowerCase().replace(/\s+/g, '_');
    const fs = String(meta.fs || 'CFS').trim().toUpperCase();
    const cur = String(meta.currency || 'KRW').trim().toUpperCase();
    return `${id}::${fs}::${cur}`;
  }

  function ensureWorkspaceObj(store, companyKey, meta = {}) {
    const key = String(companyKey || '').trim();
    if (!key) throw Error('companyKey가 필요합니다.');
    if (!store.workspaces[key]) {
      store.workspaces[key] = {
        companyKey: key,
        meta: {
          name: String(meta.name || key),
          code: meta.code || null,
          year: meta.year || null,
          fs: meta.fs || 'CFS',
          currency: meta.currency || 'KRW',
          provenanceStatus: meta.provenanceStatus || 'UNVERIFIED',
          rceptNo: meta.rceptNo || null,
          dataQualityGrade: meta.dataQualityGrade || null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        thesis: null,
        drivers: [],
        scenarios: [],
        actuals: [],
        forecastHistory: [],
        valuationHistory: [],
      };
    } else if (meta && Object.keys(meta).length) {
      store.workspaces[key].meta = {
        ...store.workspaces[key].meta,
        ...meta,
        updatedAt: new Date().toISOString(),
      };
    }
    return store.workspaces[key];
  }

  function getWorkspace(companyKey, scope) {
    const store = loadStore(scope);
    return store.workspaces[companyKey] || null;
  }

  function upsertWorkspace(companyKey, meta = {}, scope) {
    const store = loadStore(scope);
    const ws = ensureWorkspaceObj(store, companyKey, meta);
    const saved = saveStore(store, scope);
    if (!saved.ok) return saved;
    return { ok: true, workspace: ws, checksum: saved.checksum };
  }

  function upsertThesis(companyKey, thesisInput, scope, meta = {}, filingContext = null) {
    if (!thesisInput || typeof thesisInput !== 'object') {
      return { ok: false, error: '투자 논지(thesis) 객체가 필요합니다.' };
    }
    const stance = String(thesisInput.stance || '').trim().toUpperCase();
    if (!VALID_STANCES.includes(stance)) {
      return { ok: false, error: `투자 관점(stance)은 ${VALID_STANCES.join('/')} 중 하나여야 합니다.` };
    }
    const summary = String(thesisInput.summary || '').trim();
    if (!summary || summary.length > 2000) {
      return { ok: false, error: '핵심 투자 논지 요약(summary)을 1~2000자 이내로 입력하세요.' };
    }
    const rawEvidence = Array.isArray(thesisInput.evidence) ? thesisInput.evidence : [];
    if (!rawEvidence.length) {
      return { ok: false, error: '투자 논지에는 최소 1건 이상의 검증된 근거(evidence)를 연결해야 합니다.' };
    }
    const cleanEvidence = [];
    for (const ev of rawEvidence) {
      const vr = validateEvidence(ev, filingContext);
      if (!vr.ok) return { ok: false, error: `논지 근거 검증 실패: ${vr.error}` };
      cleanEvidence.push(vr.evidence);
    }

    const cleanList = (arr) =>
      (Array.isArray(arr) ? arr : [])
        .map((x) => String(x || '').trim())
        .filter(Boolean)
        .slice(0, 15);

    const thesis = {
      tier: 'USER_ASSUMPTION',
      stance,
      summary,
      bullCase: String(thesisInput.bullCase || '').trim().slice(0, 1500),
      bearCase: String(thesisInput.bearCase || '').trim().slice(0, 1500),
      catalysts: cleanList(thesisInput.catalysts),
      keyRisks: cleanList(thesisInput.keyRisks),
      invalidationTriggers: cleanList(thesisInput.invalidationTriggers),
      evidence: cleanEvidence,
      updatedAt: new Date().toISOString(),
    };

    const store = loadStore(scope);
    const ws = ensureWorkspaceObj(store, companyKey, meta);
    ws.thesis = thesis;
    ws.meta.updatedAt = thesis.updatedAt;
    const saved = saveStore(store, scope);
    if (!saved.ok) return saved;
    return { ok: true, thesis, workspace: ws };
  }

  function exportWorkspaceJson(scope) {
    const store = loadStore(scope);
    const body = JSON.stringify(store.workspaces);
    const payload = {
      format: FORMAT,
      version: VERSION,
      exportedAt: new Date().toISOString(),
      checksum: fnv1aHex(body),
      workspaces: store.workspaces,
    };
    return JSON.stringify(payload, null, 2);
  }

  function importWorkspaceJson(rawText, scope) {
    const text = String(rawText ?? '').replace(/^\uFEFF/, '');
    if (!text.trim()) return { ok: false, error: '빈 백업 파일입니다.' };
    if (text.length > MAX_IMPORT_BYTES) return { ok: false, error: 'V65 연구 백업 크기 한도(2MB) 초과' };
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, error: 'JSON 구문 오류' };
    }
    if (!parsed || parsed.format !== FORMAT || typeof parsed.workspaces !== 'object' || Array.isArray(parsed.workspaces)) {
      return { ok: false, error: `${FORMAT} 형식이 아닙니다.` };
    }
    const expectedSum = fnv1aHex(JSON.stringify(parsed.workspaces));
    if (parsed.checksum && parsed.checksum !== expectedSum) {
      return { ok: false, error: '백업 무결성 체크섬 불일치(변조 또는 손상 의심)' };
    }
    const keys = Object.keys(parsed.workspaces);
    if (keys.length > MAX_WORKSPACES) {
      return { ok: false, error: `워크스페이스 한도(${MAX_WORKSPACES}개) 초과` };
    }
    for (const k of keys) {
      const ws = parsed.workspaces[k];
      if (!ws || typeof ws !== 'object' || ws.companyKey !== k || !ws.meta) {
        return { ok: false, error: `손상된 워크스페이스 항목: ${k}` };
      }
    }
    const nextStore = {
      format: FORMAT,
      version: VERSION,
      updatedAt: new Date().toISOString(),
      workspaces: parsed.workspaces,
    };
    const saved = saveStore(nextStore, scope);
    if (!saved.ok) return saved;
    return { ok: true, count: keys.length, checksum: expectedSum };
  }

  // ---------------------------------------------------------------------------
  // 3. Evidence-Linked Revenue Drivers & 5-Year Earnings Forecast
  // ---------------------------------------------------------------------------
  function buildDriverForecast(drivers, auditedBaseRevEok = null) {
    if (!Array.isArray(drivers) || !drivers.length) {
      return { ok: false, error: '최소 1개 이상의 근거 연결 매출 드라이버가 필요합니다.' };
    }
    const cleaned = [];
    const yearlyTotals = [0, 0, 0, 0, 0];
    let driverBaseSum = 0;

    for (let idx = 0; idx < drivers.length; idx++) {
      const d = drivers[idx];
      const name = String(d?.name || '').trim();
      if (!name) return { ok: false, error: `${idx + 1}번째 드라이버 명칭이 비어 있습니다.` };
      const category = VALID_CATEGORIES.includes(d?.category) ? d.category : 'SEGMENT_GROWTH';
      if (!F(d?.baseRevenue) || d.baseRevenue <= 0) {
        return { ok: false, error: `드라이버 "${name}"의 기준 매출(baseRevenue)은 양수여야 합니다.` };
      }
      if (!Array.isArray(d?.growthRates) || d.growthRates.length !== 5 || !d.growthRates.every((g) => F(g) && g > -100 && g <= 500)) {
        return { ok: false, error: `드라이버 "${name}"의 5개년 성장률(-100% 초과 ~ 500% 이하)을 모두 입력하세요.` };
      }
      const evCheck = validateEvidence(d.evidence);
      if (!evCheck.ok) {
        return { ok: false, error: `드라이버 "${name}" 근거 오류: ${evCheck.error}` };
      }

      let prev = d.baseRevenue;
      const revByYear = [];
      for (let y = 0; y < 5; y++) {
        const next = prev * (1 + d.growthRates[y] / 100);
        revByYear.push(next);
        yearlyTotals[y] += next;
        prev = next;
      }
      driverBaseSum += d.baseRevenue;
      cleaned.push({
        id: String(d.id || `drv-${idx + 1}`),
        name,
        category,
        tier: 'USER_ASSUMPTION',
        baseRevenue: d.baseRevenue,
        growthRates: d.growthRates.slice(),
        revByYear,
        unitNote: String(d.unitNote || '억원').trim(),
        evidence: evCheck.evidence,
      });
    }

    const effectiveGrowthPct = [];
    for (let y = 0; y < 5; y++) {
      const prevTot = y === 0 ? driverBaseSum : yearlyTotals[y - 1];
      effectiveGrowthPct.push(prevTot > 0 ? ((yearlyTotals[y] - prevTot) / prevTot) * 100 : null);
    }
    const cagr5Pct = driverBaseSum > 0 && yearlyTotals[4] > 0
      ? (Math.pow(yearlyTotals[4] / driverBaseSum, 1 / 5) - 1) * 100
      : null;

    const hasAudited = F(auditedBaseRevEok) && auditedBaseRevEok > 0;
    const unallocatedResidual = hasAudited ? auditedBaseRevEok - driverBaseSum : null;
    const coveragePct = hasAudited ? (driverBaseSum / auditedBaseRevEok) * 100 : null;

    return {
      ok: true,
      tier: 'USER_ASSUMPTION',
      driverCount: cleaned.length,
      drivers: cleaned,
      driverBaseSum,
      auditedBaseRevEok: hasAudited ? auditedBaseRevEok : null,
      unallocatedResidual,
      coveragePct,
      yearlyTotals,
      effectiveGrowthPct,
      cagr5Pct,
    };
  }

  function buildEarningsForecast(driverRes, opAssumptions = {}) {
    if (!driverRes || !driverRes.ok || !Array.isArray(driverRes.yearlyTotals) || driverRes.yearlyTotals.length !== 5) {
      return { ok: false, error: '유효한 드라이버 매출 예측 결과(buildDriverForecast)가 필요합니다.' };
    }
    const req = ['ebitMarginPct', 'taxRatePct', 'daRatePct', 'capexRatePct', 'nwcRatePct'];
    if (!req.every((k) => F(opAssumptions[k]))) {
      return { ok: false, error: '영업마진·세율·D&A·CAPEX·운전자본 가정(결측 보간 금지)을 모두 입력하세요.' };
    }
    const { ebitMarginPct, taxRatePct, daRatePct, capexRatePct, nwcRatePct } = opAssumptions;
    if (ebitMarginPct > 100 || taxRatePct < 0 || taxRatePct > 100 || daRatePct < 0 || capexRatePct < 0 || nwcRatePct < 0) {
      return { ok: false, error: '영업 가정 경계 조건을 확인하세요 (세율 0~100%, 마진<=100%, 비용비율>=0).' };
    }
    const interestAnnual = F(opAssumptions.interestExpense) && opAssumptions.interestExpense >= 0 ? opAssumptions.interestExpense : 0;
    const validShares = Number.isSafeInteger(opAssumptions.shares) && opAssumptions.shares > 0;
    const baseYear = Number.isInteger(opAssumptions.baseYear) ? opAssumptions.baseYear : 2025;
    const taxDec = taxRatePct / 100;

    const rows = [];
    let prevRev = driverRes.driverBaseSum;
    for (let i = 0; i < 5; i++) {
      const rev = driverRes.yearlyTotals[i];
      const revGrowthPct = prevRev > 0 ? ((rev - prevRev) / prevRev) * 100 : null;
      const ebit = (rev * ebitMarginPct) / 100;
      const da = (rev * daRatePct) / 100;
      const ebitda = ebit + da;
      const nopat = ebit * (1 - taxDec);
      const ebt = ebit - interestAnnual;
      const netIncome = ebt * (1 - taxDec);
      const eps = validShares ? (netIncome * 1e8) / opAssumptions.shares : null;
      const capex = (rev * capexRatePct) / 100;
      const nwc = ((rev - prevRev) * nwcRatePct) / 100;
      const fcff = nopat + da - capex - nwc;
      rows.push({
        year: baseYear + i + 1,
        index: i + 1,
        rev,
        revGrowthPct,
        ebit,
        ebitda,
        nopat,
        interestExpense: interestAnnual,
        netIncome,
        eps,
        da,
        capex,
        nwc,
        fcff,
      });
      prevRev = rev;
    }

    return {
      ok: true,
      tier: 'USER_ASSUMPTION',
      baseYear,
      baseRevenue: driverRes.driverBaseSum,
      cagr5Pct: driverRes.cagr5Pct,
      shares: validShares ? opAssumptions.shares : null,
      rows,
    };
  }

  // ---------------------------------------------------------------------------
  // 4. Scenario Management Reusing V64-Validated Engines
  // ---------------------------------------------------------------------------
  function evaluateScenario(scenario, base, opts = {}) {
    if (!scenario || typeof scenario !== 'object') {
      return { ok: false, error: '시나리오 설정 객체가 필요합니다.' };
    }
    const name = String(scenario.name || 'Base').trim();
    const sector = String(scenario.sector || opts.sector || 'nonfinancial').trim();
    if (!window.fi63Valuation) {
      return { ok: false, error: 'V63/V64 검증 가치평가 엔진(window.fi63Valuation)을 찾을 수 없습니다.' };
    }

    const suitability = window.fi63Valuation.assessSectorSuitability(sector);
    if (suitability.blockedModels.includes('FCFF_DCF')) {
      return {
        ok: false,
        name,
        sector,
        blockedBySector: true,
        recommendedModels: suitability.primaryModels,
        error: `${suitability.label}: FCFF DCF 모형은 업종 부적합으로 차단되었습니다(${suitability.primaryModels.join(', ')} 사용).`,
      };
    }

    const params = scenario.params || {};
    const fcff = window.fi63Valuation.fcffValuation(params, base, {
      exitMultiple: scenario.exitMultiple ?? null,
    });
    if (!fcff.ok) {
      return { ok: false, name, sector, error: fcff.error };
    }

    let fcfe = null;
    if (F(scenario.netBorrowing)) {
      const rFcfe = window.fi63Valuation.fcfeValuation(params, base, {
        interestExpense: scenario.interestExpense,
        netBorrowing: scenario.netBorrowing,
      });
      if (rFcfe.ok) fcfe = rFcfe;
    }

    const models = [
      { id: 'FCFF_DCF', name: `${name} FCFF DCF`, valid: F(fcff.price), unit: '원', low: fcff.price, mid: fcff.price, high: fcff.price },
    ];
    if (fcff.exitValuation?.valid && F(fcff.exitValuation.price)) {
      models.push({
        id: 'FCFF_EXIT',
        name: `${name} Exit EV/EBITDA`,
        valid: true,
        unit: '원',
        low: fcff.exitValuation.price,
        mid: fcff.exitValuation.price,
        high: fcff.exitValuation.price,
      });
    }
    if (fcfe && F(fcfe.price)) {
      models.push({ id: 'FCFE_DCF', name: `${name} FCFE DCF`, valid: true, unit: '원', low: fcfe.price, mid: fcfe.price, high: fcfe.price });
    }

    const reconciliation = window.fi63Valuation.reconcileModels({
      sector,
      models,
      marketPrice: params.price ?? null,
      currency: opts.currency || 'KRW',
    });

    return {
      ok: true,
      tier: 'MODEL_OUTPUT',
      name,
      sector,
      params: { ...params },
      wacc: fcff.wacc,
      ke: fcff.ke,
      ev: fcff.ev,
      equity: fcff.equity,
      price: fcff.price,
      upsidePct: F(fcff.price) && F(params.price) && params.price > 0 ? ((fcff.price / params.price) - 1) * 100 : null,
      exitValuation: fcff.exitValuation,
      fcfe,
      forecast: fcff.forecast,
      reconciliation,
      blendedTarget: undefined, // Strictly preserve no-arbitrary-averaging policy
    };
  }

  function compareScenarios(scenarios, base, opts = {}) {
    if (!Array.isArray(scenarios) || !scenarios.length) {
      return { ok: false, error: '비교할 시나리오 목록이 비어 있습니다.' };
    }
    const results = scenarios.map((sc) => evaluateScenario(sc, base, opts));
    const baseRes = results.find((r) => r.ok && /base/i.test(r.name)) || results.find((r) => r.ok) || null;

    const rows = results.map((r) => {
      if (!r.ok) {
        return { name: r.name, ok: false, blockedBySector: Boolean(r.blockedBySector), error: r.error };
      }
      const evDelta = baseRes ? r.ev - baseRes.ev : null;
      const equityDelta = baseRes && F(r.equity) && F(baseRes.equity) ? r.equity - baseRes.equity : null;
      const priceDelta = baseRes && F(r.price) && F(baseRes.price) ? r.price - baseRes.price : null;
      const priceDeltaPct = baseRes && F(r.price) && F(baseRes.price) && baseRes.price > 0
        ? ((r.price - baseRes.price) / baseRes.price) * 100
        : null;
      return {
        name: r.name,
        ok: true,
        wacc: r.wacc,
        ev: r.ev,
        equity: r.equity,
        price: r.price,
        upsidePct: r.upsidePct,
        exitPrice: r.exitValuation?.valid ? r.exitValuation.price : null,
        evDelta,
        equityDelta,
        priceDelta,
        priceDeltaPct,
      };
    });

    return {
      ok: true,
      baseScenario: baseRes ? baseRes.name : null,
      rows,
      averagingPolicy: '시나리오별 개별 결과를 독립 제시하며 임의 평균(Blended Target)을 생성하지 않습니다.',
      blendedTarget: undefined,
    };
  }

  // ---------------------------------------------------------------------------
  // 5. Forecast-vs-Actual Tracking (Strict Non-Imputation)
  // ---------------------------------------------------------------------------
  function recordActual(companyKey, actualInput, scope, meta = {}, filingContext = null) {
    if (!actualInput || typeof actualInput !== 'object') {
      return { ok: false, error: '실적(actual) 입력 객체가 필요합니다.' };
    }
    const year = Number(actualInput.year);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return { ok: false, error: '유효한 실적 연도(YYYY)가 필요합니다.' };
    }
    const filingReceipt = String(actualInput.filingReceipt || '').trim();
    const sourceNote = String(actualInput.sourceNote || '').trim();
    if (!filingReceipt && !sourceNote) {
      return { ok: false, error: '실적 기록에는 공시 접수번호(filingReceipt) 또는 출처 메모(sourceNote)가 필수입니다.' };
    }
    if (filingReceipt && !isValidDartReceipt(filingReceipt) && !parseSecAccession(filingReceipt)) {
      return { ok: false, error: '접수번호 형식이 올바르지 않습니다(유효 날짜 14자리 DART 또는 SEC Accession).' };
    }
    const optNum = (v) => (v === null || v === undefined || v === '' ? null : (F(Number(v)) ? Number(v) : NaN));
    const actualRev = optNum(actualInput.actualRev);
    const actualEbit = optNum(actualInput.actualEbit);
    const actualNetIncome = optNum(actualInput.actualNetIncome);
    const actualEps = optNum(actualInput.actualEps);
    const actualFcff = optNum(actualInput.actualFcff);
    if ([actualRev, actualEbit, actualNetIncome, actualEps, actualFcff].some((x) => Number.isNaN(x))) {
      return { ok: false, error: '실적 금액에 유효하지 않은 숫자가 포함되어 있습니다.' };
    }
    if ([actualRev, actualEbit, actualNetIncome, actualEps, actualFcff].every((x) => x === null)) {
      return { ok: false, error: '최소 1개 이상의 실제 실적 수치(매출/EBIT/순이익/EPS/FCFF)를 입력하세요.' };
    }

    let verificationStatus = 'DECLARED';
    let identityReasons = ['USER_DECLARED_ACTUAL'];
    if (filingReceipt) {
      const idCheck = verifyFilingIdentity(
        {
          filingReceipt,
          corpCode: actualInput.corpCode || meta.code || null,
          cik: actualInput.cik || meta.cik || null,
          fiscalYear: String(year),
          fs: actualInput.fs || meta.fs || null,
          source: actualInput.source || meta.source || null,
        },
        filingContext
      );
      verificationStatus = idCheck.verificationStatus;
      identityReasons = idCheck.reasons;
    }

    const entry = {
      year,
      periodType: actualInput.periodType === 'QUARTERLY' ? 'QUARTERLY' : 'ANNUAL',
      tier: filingReceipt ? 'FACT_PRIMARY_FILING' : 'USER_REPORTED_ACTUAL',
      verificationStatus,
      verifiedIdentity: verificationStatus === 'VERIFIED',
      identityReasons,
      actualRev,
      actualEbit,
      actualNetIncome,
      actualEps,
      actualFcff,
      filingReceipt: filingReceipt || null,
      sourceNote: sourceNote || null,
      recordedAt: new Date().toISOString(),
    };

    const store = loadStore(scope);
    const ws = ensureWorkspaceObj(store, companyKey, meta);
    ws.actuals = ws.actuals.filter((a) => !(a.year === year && a.periodType === entry.periodType));
    ws.actuals.push(entry);
    ws.actuals.sort((a, b) => a.year - b.year);
    ws.meta.updatedAt = entry.recordedAt;
    const saved = saveStore(store, scope);
    if (!saved.ok) return saved;
    return { ok: true, actual: entry, actuals: ws.actuals };
  }

  function computeForecastVsActual(forecastRows, actuals) {
    const fRows = Array.isArray(forecastRows) ? forecastRows : [];
    const aRows = Array.isArray(actuals) ? actuals : [];
    const byYear = new Map(aRows.map((a) => [Number(a.year), a]));
    const metricKeys = [
      ['rev', 'actualRev', '매출액'],
      ['ebit', 'actualEbit', '영업이익'],
      ['netIncome', 'actualNetIncome', '당기순이익'],
      ['eps', 'actualEps', 'EPS'],
      ['fcff', 'actualFcff', 'FCFF'],
    ];

    const periods = [];
    const statsByMetric = {};
    for (const [fk] of metricKeys) {
      statsByMetric[fk] = { absErrors: [], absPctErrors: [], signedPctErrors: [], hits5Pct: 0, matched: 0 };
    }

    for (const f of fRows) {
      const yr = Number(f.year);
      const act = byYear.get(yr);
      if (!act) continue;
      const metrics = {};
      for (const [fk, ak] of metricKeys) {
        const fVal = F(f[fk]) ? f[fk] : null;
        const aVal = F(act[ak]) ? act[ak] : null;
        if (fVal === null || aVal === null) {
          metrics[fk] = { forecast: fVal, actual: aVal, variance: null, variancePct: null, direction: 'MISSING' };
          continue;
        }
        const variance = aVal - fVal;
        const variancePct = fVal !== 0 ? (variance / Math.abs(fVal)) * 100 : null;
        const direction = variancePct === null
          ? 'UNSCALED'
          : (Math.abs(variancePct) <= 1.0 ? 'INLINE' : (variance > 0 ? 'BEAT' : 'MISS'));
        metrics[fk] = { forecast: fVal, actual: aVal, variance, variancePct, direction };

        const st = statsByMetric[fk];
        st.matched++;
        st.absErrors.push(Math.abs(variance));
        if (variancePct !== null) {
          st.absPctErrors.push(Math.abs(variancePct));
          st.signedPctErrors.push(variancePct);
          if (Math.abs(variancePct) <= 5.0) st.hits5Pct++;
        }
      }
      periods.push({
        year: yr,
        filingReceipt: act.filingReceipt || null,
        tier: act.tier,
        metrics,
      });
    }

    const avgArr = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null);
    const summary = {};
    for (const [fk] of metricKeys) {
      const st = statsByMetric[fk];
      summary[fk] = {
        matched: st.matched,
        mae: avgArr(st.absErrors),
        mapePct: avgArr(st.absPctErrors),
        biasPct: avgArr(st.signedPctErrors),
        hitRate5Pct: st.absPctErrors.length ? (st.hits5Pct / st.absPctErrors.length) * 100 : null,
      };
    }

    return {
      ok: true,
      matchedPeriods: periods.length,
      periods,
      summary,
    };
  }

  // ---------------------------------------------------------------------------
  // 6. Valuation History & Snapshot Audit Diff
  // ---------------------------------------------------------------------------
  function recordValuationSnapshot(companyKey, snapInput, scope, meta = {}) {
    if (!snapInput || typeof snapInput !== 'object') {
      return { ok: false, error: '가치평가 스냅샷 입력이 필요합니다.' };
    }
    if (!F(snapInput.ev) || !F(snapInput.wacc)) {
      return { ok: false, error: '유효한 EV 및 WACC가 포함된 계산 결과만 이력에 기록할 수 있습니다.' };
    }
    const timestamp = String(snapInput.timestamp || new Date().toISOString());
    const core = {
      scenarioName: String(snapInput.scenarioName || 'Base').trim(),
      provenanceStatus: String(snapInput.provenanceStatus || meta.provenanceStatus || 'UNVERIFIED'),
      rceptNo: snapInput.rceptNo || meta.rceptNo || null,
      sector: String(snapInput.sector || 'nonfinancial'),
      wacc: snapInput.wacc,
      ke: F(snapInput.ke) ? snapInput.ke : null,
      ev: snapInput.ev,
      equity: F(snapInput.equity) ? snapInput.equity : null,
      price: F(snapInput.price) ? snapInput.price : null,
      marketPrice: F(snapInput.marketPrice) ? snapInput.marketPrice : null,
      upsidePct: F(snapInput.upsidePct) ? snapInput.upsidePct : null,
      exitPrice: F(snapInput.exitPrice) ? snapInput.exitPrice : null,
      assumptionsSummary: snapInput.assumptionsSummary && typeof snapInput.assumptionsSummary === 'object'
        ? { ...snapInput.assumptionsSummary }
        : {},
    };
    const snapshot = {
      id: `VAL-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp,
      companyKey,
      ...core,
      checksum: fnv1aHex(JSON.stringify(core)),
    };

    const store = loadStore(scope);
    const ws = ensureWorkspaceObj(store, companyKey, meta);
    ws.valuationHistory = [snapshot, ...(ws.valuationHistory || [])].slice(0, MAX_HISTORY);
    ws.meta.updatedAt = timestamp;
    const saved = saveStore(store, scope);
    if (!saved.ok) return saved;
    return { ok: true, snapshot, history: ws.valuationHistory };
  }

  function getValuationHistory(companyKey, scope) {
    const ws = getWorkspace(companyKey, scope);
    return ws?.valuationHistory ? ws.valuationHistory.slice() : [];
  }

  function diffValuationSnapshots(prevSnap, nextSnap) {
    if (!prevSnap || !nextSnap) return { ok: false, error: '비교할 두 개의 가치평가 스냅샷이 필요합니다.' };
    const evDelta = F(nextSnap.ev) && F(prevSnap.ev) ? nextSnap.ev - prevSnap.ev : null;
    const equityDelta = F(nextSnap.equity) && F(prevSnap.equity) ? nextSnap.equity - prevSnap.equity : null;
    const priceDelta = F(nextSnap.price) && F(prevSnap.price) ? nextSnap.price - prevSnap.price : null;
    const priceDeltaPct = F(priceDelta) && F(prevSnap.price) && prevSnap.price > 0
      ? (priceDelta / prevSnap.price) * 100
      : null;
    const waccDeltaBps = F(nextSnap.wacc) && F(prevSnap.wacc) ? (nextSnap.wacc - prevSnap.wacc) * 10000 : null;

    const prevA = prevSnap.assumptionsSummary || {};
    const nextA = nextSnap.assumptionsSummary || {};
    const allKeys = [...new Set([...Object.keys(prevA), ...Object.keys(nextA)])];
    const assumptionsChanged = [];
    for (const k of allKeys) {
      if (prevA[k] !== nextA[k]) {
        assumptionsChanged.push({ key: k, from: prevA[k] ?? null, to: nextA[k] ?? null });
      }
    }

    return {
      ok: true,
      fromId: prevSnap.id,
      toId: nextSnap.id,
      evDelta,
      equityDelta,
      priceDelta,
      priceDeltaPct,
      waccDeltaBps,
      assumptionsChanged,
    };
  }

  // ---------------------------------------------------------------------------
  // 6B. Forecast History Hash-Chain & Integrity Verification (V65.1)
  // ---------------------------------------------------------------------------
  function forecastSnapshotCore(snap) {
    return {
      timestamp: String(snap.timestamp || ''),
      companyKey: String(snap.companyKey || ''),
      scenarioName: String(snap.scenarioName || 'Base').trim(),
      provenanceStatus: String(snap.provenanceStatus || 'UNVERIFIED'),
      rceptNo: snap.rceptNo || null,
      baseYear: Number(snap.baseYear),
      baseRevenue: F(snap.baseRevenue) ? snap.baseRevenue : null,
      rows: Array.isArray(snap.rows) ? snap.rows.map((r) => ({
        year: Number(r.year),
        rev: F(r.rev) ? r.rev : null,
        ebit: F(r.ebit) ? r.ebit : null,
        netIncome: F(r.netIncome) ? r.netIncome : null,
        eps: F(r.eps) ? r.eps : null,
        fcff: F(r.fcff) ? r.fcff : null,
      })) : [],
      assumptions: snap.assumptions && typeof snap.assumptions === 'object' ? { ...snap.assumptions } : {},
      prevChecksum: String(snap.prevChecksum || 'GENESIS'),
    };
  }

  function recordForecastSnapshot(companyKey, forecastInput, scope, meta = {}) {
    if (!forecastInput || typeof forecastInput !== 'object' || !Array.isArray(forecastInput.rows) || !forecastInput.rows.length) {
      return { ok: false, error: '유효한 5개년 실적 예측 rows가 포함된 스냅샷이 필요합니다.' };
    }
    const baseYear = Number(forecastInput.baseYear);
    if (!Number.isInteger(baseYear) || baseYear < 2000 || baseYear > 2100) {
      return { ok: false, error: '유효한 기준연도(baseYear)가 필요합니다.' };
    }
    const store = loadStore(scope);
    const ws = ensureWorkspaceObj(store, companyKey, meta);
    if (!Array.isArray(ws.forecastHistory)) ws.forecastHistory = [];
    const prev = ws.forecastHistory.length ? ws.forecastHistory[ws.forecastHistory.length - 1] : null;
    const prevChecksum = prev ? String(prev.checksum || 'GENESIS') : 'GENESIS';
    const timestamp = String(forecastInput.timestamp || new Date().toISOString());

    const core = forecastSnapshotCore({
      timestamp,
      companyKey,
      scenarioName: forecastInput.scenarioName || 'Base',
      provenanceStatus: forecastInput.provenanceStatus || meta.provenanceStatus || ws.meta?.provenanceStatus || 'UNVERIFIED',
      rceptNo: forecastInput.rceptNo || meta.rceptNo || ws.meta?.rceptNo || null,
      baseYear,
      baseRevenue: forecastInput.baseRevenue ?? null,
      rows: forecastInput.rows,
      assumptions: forecastInput.assumptions || {},
      prevChecksum,
    });
    const checksum = fnv1aHex(JSON.stringify(core));
    const snapshot = {
      id: `FCST-${Date.now()}-${ws.forecastHistory.length + 1}`,
      ...core,
      evidenceSummary: summarizeEvidenceTiers(ws),
      checksum,
    };

    ws.forecastHistory = [...ws.forecastHistory, snapshot].slice(-MAX_HISTORY);
    ws.meta.updatedAt = timestamp;
    const saved = saveStore(store, scope);
    if (!saved.ok) return saved;
    return { ok: true, snapshot, history: ws.forecastHistory };
  }

  function getForecastHistory(companyKey, scope) {
    const ws = getWorkspace(companyKey, scope);
    return Array.isArray(ws?.forecastHistory) ? ws.forecastHistory.slice() : [];
  }

  function verifyForecastHistoryIntegrity(companyKey, scope) {
    const ws = getWorkspace(companyKey, scope);
    if (!ws) {
      return {
        ok: true,
        companyKey,
        forecastCount: 0,
        valuationCount: 0,
        actualCount: 0,
        chainIntact: true,
        chronologicalOk: true,
        tamperedForecastIds: [],
        tamperedValuationIds: [],
        issues: [],
      };
    }

    const fHist = Array.isArray(ws.forecastHistory) ? ws.forecastHistory : [];
    const vHist = Array.isArray(ws.valuationHistory) ? ws.valuationHistory : [];
    const acts = Array.isArray(ws.actuals) ? ws.actuals : [];
    const issues = [];
    const tamperedForecastIds = [];
    const tamperedValuationIds = [];
    let chainIntact = true;
    let chronologicalOk = true;

    for (let i = 0; i < fHist.length; i++) {
      const snap = fHist[i];
      const expectedPrev = i === 0 ? 'GENESIS' : String(fHist[i - 1].checksum || '');
      if (snap.prevChecksum !== expectedPrev) {
        chainIntact = false;
        tamperedForecastIds.push(snap.id || `index:${i}`);
        issues.push(`예측 이력 체인 단절(${snap.id || i}): prevChecksum 불일치`);
      }
      const recomputed = fnv1aHex(JSON.stringify(forecastSnapshotCore(snap)));
      if (snap.checksum !== recomputed) {
        chainIntact = false;
        if (!tamperedForecastIds.includes(snap.id || `index:${i}`)) tamperedForecastIds.push(snap.id || `index:${i}`);
        issues.push(`예측 이력 변조 감지(${snap.id || i}): checksum 불일치`);
      }
      if (i > 0) {
        const tPrev = Date.parse(fHist[i - 1].timestamp);
        const tCur = Date.parse(snap.timestamp);
        if (Number.isFinite(tPrev) && Number.isFinite(tCur) && tCur < tPrev) {
          chronologicalOk = false;
          issues.push(`예측 이력 시간 역전(${snap.id || i})`);
        }
      }
    }

    for (let i = 0; i < vHist.length; i++) {
      const h = vHist[i];
      const core = {
        scenarioName: String(h.scenarioName || 'Base').trim(),
        provenanceStatus: String(h.provenanceStatus || 'UNVERIFIED'),
        rceptNo: h.rceptNo || null,
        sector: String(h.sector || 'nonfinancial'),
        wacc: h.wacc,
        ke: F(h.ke) ? h.ke : null,
        ev: h.ev,
        equity: F(h.equity) ? h.equity : null,
        price: F(h.price) ? h.price : null,
        marketPrice: F(h.marketPrice) ? h.marketPrice : null,
        upsidePct: F(h.upsidePct) ? h.upsidePct : null,
        exitPrice: F(h.exitPrice) ? h.exitPrice : null,
        assumptionsSummary: h.assumptionsSummary && typeof h.assumptionsSummary === 'object' ? { ...h.assumptionsSummary } : {},
      };
      const recomputed = fnv1aHex(JSON.stringify(core));
      if (h.checksum !== recomputed) {
        tamperedValuationIds.push(h.id || `val:${i}`);
        issues.push(`가치평가 이력 변조 감지(${h.id || i}): checksum 불일치`);
      }
    }

    for (const a of acts) {
      if (a.verificationStatus === 'VERIFIED' && (!a.filingReceipt || (!isValidDartReceipt(a.filingReceipt) && !parseSecAccession(a.filingReceipt)))) {
        issues.push(`실적(${a.year})이 유효 공시번호 없이 VERIFIED로 표기됨`);
      }
    }

    return {
      ok: issues.length === 0,
      companyKey,
      forecastCount: fHist.length,
      valuationCount: vHist.length,
      actualCount: acts.length,
      chainIntact,
      chronologicalOk,
      tamperedForecastIds,
      tamperedValuationIds,
      issues,
    };
  }

  // ---------------------------------------------------------------------------
  // 6C. Authenticated Supabase Sync Integration (fi_research_workspace_v41)
  //     Preserves Owner Isolation, Revisions (CAS), Recovery & Legacy V13 Data
  // ---------------------------------------------------------------------------
  function saveRecoveryCheckpoint(scope, reason, dataObj) {
    const rk = recoveryKey(scope);
    try {
      const prev = JSON.parse(localStorage.getItem(rk) || '[]');
      const list = Array.isArray(prev) ? prev : [];
      const entry = {
        id: `REC-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        at: new Date().toISOString(),
        reason: String(reason || 'sync-checkpoint'),
        scope: String(scope || currentScope()),
        v65Store: dataObj?.v65Store || loadStore(scope),
        v13Raw: dataObj?.v13Raw ?? null,
        revision: Number.isSafeInteger(dataObj?.revision) ? dataObj.revision : null,
      };
      const next = [entry, ...list].slice(0, MAX_RECOVERY);
      localStorage.setItem(rk, JSON.stringify(next));
      return { ok: true, checkpoint: entry, count: next.length };
    } catch (e) {
      return { ok: false, error: e?.message || '복구 지점 저장 실패' };
    }
  }

  function listRecoveryCheckpoints(scope) {
    try {
      const raw = localStorage.getItem(recoveryKey(scope));
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function restoreRecoveryCheckpoint(checkpointId, scope) {
    const list = listRecoveryCheckpoints(scope);
    const target = list.find((c) => c.id === checkpointId);
    if (!target || !target.v65Store || target.v65Store.format !== FORMAT) {
      return { ok: false, error: '유효한 복구 지점을 찾을 수 없습니다.' };
    }
    const saved = saveStore(target.v65Store, scope);
    if (!saved.ok) return saved;
    return { ok: true, restoredId: target.id, workspaceCount: Object.keys(target.v65Store.workspaces || {}).length };
  }

  function packEnvelope(v13Raw, v65Store, v66Store = null, v67Store = null, v68Store = null, v69Store = null) {
    let baseObj;
    if (v13Raw && typeof v13Raw === 'string') {
      baseObj = JSON.parse(v13Raw);
      if (!baseObj || typeof baseObj !== 'object' || baseObj.format !== 'FI_RESEARCH_V13' || !baseObj.projects || typeof baseObj.projects !== 'object') {
        throw Error('기존 V13 연구 저장소 형식이 손상되었습니다.');
      }
    } else {
      baseObj = { format: 'FI_RESEARCH_V13', projects: {} };
    }
    if (!v65Store || v65Store.format !== FORMAT || typeof v65Store.workspaces !== 'object' || Array.isArray(v65Store.workspaces)) {
      throw Error('유효하지 않은 V65 연구 저장소입니다.');
    }
    const packed = { ...baseObj, v65Research: v65Store };
    if (v66Store && typeof v66Store === 'object' && v66Store.format === 'FI_AUDIT_V66_1' && typeof v66Store.engagements === 'object' && !Array.isArray(v66Store.engagements)) {
      packed.v66Audit = v66Store;
    }
    if (v67Store && typeof v67Store === 'object' && v67Store.format === 'FI_MA_V67_1' && typeof v67Store.deals === 'object' && !Array.isArray(v67Store.deals)) {
      packed.v67Ma = v67Store;
    }
    if (v68Store && typeof v68Store === 'object' && v68Store.format === 'FI_REPORT_V68_1' && Array.isArray(v68Store.snapshots)) {
      packed.v68Reports = v68Store;
    }
    if (v69Store && typeof v69Store === 'object' && v69Store.format === 'FI_INDUSTRY_V69_1' && typeof v69Store.workspaces === 'object' && !Array.isArray(v69Store.workspaces)) {
      packed.v69Industry = v69Store;
    }
    const serialized = JSON.stringify(packed);
    if (serialized.length > MAX_ENVELOPE_BYTES) {
      throw Error('통합 연구 동기화 크기 한도(3.5MB)를 초과했습니다.');
    }
    return serialized;
  }

  function unpackEnvelope(payloadStr) {
    if (typeof payloadStr !== 'string') throw Error('클라우드 연구 페이로드 형식이 올바르지 않습니다.');
    const obj = JSON.parse(payloadStr);
    if (!obj || typeof obj !== 'object' || obj.format !== 'FI_RESEARCH_V13' || !obj.projects || typeof obj.projects !== 'object' || Array.isArray(obj.projects)) {
      throw Error('지원하지 않는 클라우드 연구 페이로드입니다.');
    }
    let v65Store = null;
    if (Object.hasOwn(obj, 'v65Research') && obj.v65Research !== null) {
      const v65 = obj.v65Research;
      if (!v65 || typeof v65 !== 'object' || v65.format !== FORMAT || typeof v65.workspaces !== 'object' || Array.isArray(v65.workspaces)) {
        throw Error('클라우드 V65 연구 데이터 구조가 손상되었습니다.');
      }
      v65Store = v65;
    }
    let v66Store = null;
    if (Object.hasOwn(obj, 'v66Audit') && obj.v66Audit !== null) {
      const v66 = obj.v66Audit;
      if (!v66 || typeof v66 !== 'object' || v66.format !== 'FI_AUDIT_V66_1' || typeof v66.engagements !== 'object' || Array.isArray(v66.engagements)) {
        throw Error('클라우드 V66 모의감사 데이터 구조가 손상되었습니다.');
      }
      v66Store = v66;
    }
    let v67Store = null;
    if (Object.hasOwn(obj, 'v67Ma') && obj.v67Ma !== null) {
      const v67 = obj.v67Ma;
      if (!v67 || typeof v67 !== 'object' || v67.format !== 'FI_MA_V67_1' || typeof v67.deals !== 'object' || Array.isArray(v67.deals)) {
        throw Error('클라우드 V67 M&A 데이터 구조가 손상되었습니다.');
      }
      v67Store = v67;
    }
    let v68Store = null;
    if (Object.hasOwn(obj, 'v68Reports') && obj.v68Reports !== null) {
      const v68 = obj.v68Reports;
      if (!v68 || typeof v68 !== 'object' || v68.format !== 'FI_REPORT_V68_1' || !Array.isArray(v68.snapshots)) {
        throw Error('클라우드 V68 보고서 스냅샷 구조가 손상되었습니다.');
      }
      v68Store = v68;
    }
    let v69Store = null;
    if (Object.hasOwn(obj, 'v69Industry') && obj.v69Industry !== null) {
      const v69 = obj.v69Industry;
      if (!v69 || typeof v69 !== 'object' || v69.format !== 'FI_INDUSTRY_V69_1' || typeof v69.workspaces !== 'object' || Array.isArray(v69.workspaces)) {
        throw Error('클라우드 V69 산업 데이터 구조가 손상되었습니다.');
      }
      v69Store = v69;
    }
    return { v13Obj: obj, v65Store, v66Store, v67Store, v68Store, v69Store };
  }

  function classifySync(localHash, remoteRow, baseMeta) {
    if (localHash === null && !remoteRow) return 'empty';
    if (!remoteRow) return baseMeta ? 'missing' : 'local';
    if (localHash === remoteRow.sha256) return 'equal';
    if (localHash === null) return baseMeta ? 'conflict' : 'remote';
    if (!baseMeta) return 'conflict';
    if (remoteRow.revision < baseMeta.revision || (remoteRow.revision === baseMeta.revision && remoteRow.sha256 !== baseMeta.sha256)) {
      return 'conflict';
    }
    if (localHash === baseMeta.sha256 && remoteRow.sha256 !== baseMeta.sha256) return 'remote';
    if (remoteRow.sha256 === baseMeta.sha256 && localHash !== baseMeta.sha256) return 'local';
    return 'conflict';
  }

  function getSyncContext() {
    if (!navigator.onLine) {
      throw Error('오프라인 상태입니다. 네트워크 복구 후 동기화를 실행하세요.');
    }
    const account = typeof window.fi13Account === 'function' ? window.fi13Account() : null;
    if (!account || typeof window.fi41ResearchRequest !== 'function') {
      throw Error('인증된 클라우드 로그인 세션이 필요합니다.');
    }
    const v13Key = 'fi.research.v13.' + account;
    const syncMetaKey = 'fi.research.sync.v41.' + v13Key;
    return { account, v13Key, v65Key: storageKey(account), syncMetaKey };
  }

  function readSyncBase(syncMetaKey) {
    try {
      const x = JSON.parse(localStorage.getItem(syncMetaKey) || 'null');
      return x && Number.isSafeInteger(x.revision) && x.revision > 0 && SHA256_RE.test(x.sha256) ? x : null;
    } catch {
      return null;
    }
  }

  function writeSyncBase(syncMetaKey, revObj) {
    localStorage.setItem(syncMetaKey, JSON.stringify({ revision: revObj.revision, sha256: revObj.sha256 }));
  }

  async function readRemoteEnvelope(ctx) {
    const row = await window.fi41ResearchRequest('read', null, ctx.v13Key);
    if ((typeof window.fi13Account === 'function' ? window.fi13Account() : null) !== ctx.account) {
      throw Error('동기화 중 계정이 변경되어 작업을 중단했습니다.');
    }
    if (!row) return null;
    if (!Number.isSafeInteger(row.revision) || row.revision <= 0 || typeof row.payload !== 'string' || !SHA256_RE.test(row.sha256)) {
      throw Error('서버 연구 동기화 레코드 형식이 올바르지 않습니다.');
    }
    const actualHash = await sha256Hex(row.payload);
    if (!actualHash || actualHash !== row.sha256) {
      throw Error('클라우드 연구 SHA-256 무결성 불일치');
    }
    const unpacked = unpackEnvelope(row.payload);
    return { ...row, unpacked };
  }

  async function inspectCloudSync() {
    const ctx = getSyncContext();
    const v13Raw = localStorage.getItem(ctx.v13Key);
    const v65Raw = localStorage.getItem(ctx.v65Key);
    const v66Key = window.fi66Audit?.storageKey ? window.fi66Audit.storageKey(ctx.account) : null;
    const v66Raw = v66Key ? localStorage.getItem(v66Key) : null;
    const v66Store = v66Raw !== null && window.fi66Audit?.loadStore ? window.fi66Audit.loadStore(ctx.account) : null;
    const v67Key = window.fi67Ma?.storageKey ? window.fi67Ma.storageKey(ctx.account) : null;
    const v67Raw = v67Key ? localStorage.getItem(v67Key) : null;
    const v67Store = v67Raw !== null && window.fi67Ma?.loadStore ? window.fi67Ma.loadStore(ctx.account) : null;
    const v68Key = window.fi68Report?.storageKey ? window.fi68Report.storageKey(ctx.account) : null;
    const v68Raw = v68Key ? localStorage.getItem(v68Key) : null;
    const v68Store = v68Raw !== null && window.fi68Report?.loadSnapshotStore ? window.fi68Report.loadSnapshotStore(ctx.account) : null;
    const v69Key = window.fi69Industry?.storageKey ? window.fi69Industry.storageKey(ctx.account) : null;
    const v69Raw = v69Key ? localStorage.getItem(v69Key) : null;
    const v69Store = v69Raw !== null && window.fi69Industry?.loadStore ? window.fi69Industry.loadStore(ctx.account) : null;
    const hasLocal = v13Raw !== null || v65Raw !== null || v66Raw !== null || v67Raw !== null || v68Raw !== null || v69Raw !== null;
    const packedLocal = hasLocal ? packEnvelope(v13Raw, loadStore(ctx.account), v66Store, v67Store, v68Store, v69Store) : null;
    const localHash = packedLocal !== null ? await sha256Hex(packedLocal) : null;
    if (hasLocal && !localHash) throw Error('SHA-256 미지원 환경에서는 동기화를 실행하지 않습니다.');

    const remoteRow = await readRemoteEnvelope(ctx);
    const baseMeta = readSyncBase(ctx.syncMetaKey);
    const kind = classifySync(localHash, remoteRow, baseMeta);
    if (kind === 'equal' && remoteRow) writeSyncBase(ctx.syncMetaKey, remoteRow);

    return {
      ok: true,
      account: ctx.account,
      kind,
      localHash,
      localWorkspaceCount: Object.keys(loadStore(ctx.account).workspaces || {}).length,
      localAuditCount: Object.keys(v66Store?.engagements || {}).length,
      localMaCount: Object.keys(v67Store?.deals || {}).length,
      remoteRevision: remoteRow?.revision ?? null,
      remoteSha256: remoteRow?.sha256 ?? null,
      remoteWorkspaceCount: Object.keys(remoteRow?.unpacked?.v65Store?.workspaces || {}).length,
      remoteAuditCount: Object.keys(remoteRow?.unpacked?.v66Store?.engagements || {}).length,
      remoteMaCount: Object.keys(remoteRow?.unpacked?.v67Store?.deals || {}).length,
      legacyProjectCount: Object.keys(remoteRow?.unpacked?.v13Obj?.projects || {}).length,
      baseRevision: baseMeta?.revision ?? null,
    };
  }

  async function pushCloudSync(opts = {}) {
    const ctx = getSyncContext();
    const v13Raw = localStorage.getItem(ctx.v13Key);
    const v65Store = loadStore(ctx.account);
    const v66Key = window.fi66Audit?.storageKey ? window.fi66Audit.storageKey(ctx.account) : null;
    const v66Raw = v66Key ? localStorage.getItem(v66Key) : null;
    const v66Store = v66Raw !== null && window.fi66Audit?.loadStore ? window.fi66Audit.loadStore(ctx.account) : null;
    const v67Key = window.fi67Ma?.storageKey ? window.fi67Ma.storageKey(ctx.account) : null;
    const v67Raw = v67Key ? localStorage.getItem(v67Key) : null;
    const v67Store = v67Raw !== null && window.fi67Ma?.loadStore ? window.fi67Ma.loadStore(ctx.account) : null;
    const v68Key = window.fi68Report?.storageKey ? window.fi68Report.storageKey(ctx.account) : null;
    const v68Raw = v68Key ? localStorage.getItem(v68Key) : null;
    const v68Store = v68Raw !== null && window.fi68Report?.loadSnapshotStore ? window.fi68Report.loadSnapshotStore(ctx.account) : null;
    const v69Key = window.fi69Industry?.storageKey ? window.fi69Industry.storageKey(ctx.account) : null;
    const v69Raw = v69Key ? localStorage.getItem(v69Key) : null;
    const v69Store = v69Raw !== null && window.fi69Industry?.loadStore ? window.fi69Industry.loadStore(ctx.account) : null;
    const packedLocal = packEnvelope(v13Raw, v65Store, v66Store, v67Store, v68Store, v69Store);
    const localHash = await sha256Hex(packedLocal);
    if (!localHash) throw Error('SHA-256 미지원 환경에서는 동기화를 실행하지 않습니다.');

    const remoteRow = await readRemoteEnvelope(ctx);
    const baseMeta = readSyncBase(ctx.syncMetaKey);
    const kind = classifySync(localHash, remoteRow, baseMeta);
    if (kind === 'equal') {
      if (remoteRow) writeSyncBase(ctx.syncMetaKey, remoteRow);
      return { ok: true, status: 'equal', revision: remoteRow?.revision ?? null, sha256: localHash };
    }
    if ((kind === 'conflict' || kind === 'remote' || kind === 'missing') && !opts.forceOverwrite) {
      saveRecoveryCheckpoint(ctx.account, `sync-push-blocked-${kind}`, {
        v65Store,
        v13Raw,
        revision: remoteRow?.revision ?? null,
      });
      if (v66Store && window.fi66Audit?.sync?.saveRecoveryCheckpoint) {
        window.fi66Audit.sync.saveRecoveryCheckpoint(ctx.account, `sync-push-blocked-${kind}`, v66Store);
      }
      if (v67Store && window.fi67Ma?.sync?.saveRecoveryCheckpoint) {
        window.fi67Ma.sync.saveRecoveryCheckpoint(ctx.account, `sync-push-blocked-${kind}`, v67Store);
      }
      return {
        ok: false,
        status: kind,
        conflict: kind === 'conflict',
        remoteRevision: remoteRow?.revision ?? null,
        error: `클라우드 동기화 충돌 또는 원격 변경(${kind}) 감지: 자동 덮어쓰기를 차단하고 복구 지점을 저장했습니다.`,
      };
    }

    const cp = saveRecoveryCheckpoint(ctx.account, 'pre-cloud-push', {
      v65Store,
      v13Raw,
      revision: remoteRow?.revision ?? 0,
    });
    if (!cp.ok) throw Error('전송 전 복구 지점 저장 실패: ' + cp.error);
    if (v66Store && window.fi66Audit?.sync?.saveRecoveryCheckpoint) {
      window.fi66Audit.sync.saveRecoveryCheckpoint(ctx.account, 'pre-cloud-push', v66Store);
    }
    if (v67Store && window.fi67Ma?.sync?.saveRecoveryCheckpoint) {
      window.fi67Ma.sync.saveRecoveryCheckpoint(ctx.account, 'pre-cloud-push', v67Store);
    }

    const nextRev = (remoteRow?.revision || 0) + 1;
    const out = await window.fi41ResearchRequest(
      'write',
      { expected: remoteRow?.revision ?? null, revision: nextRev, payload: packedLocal, sha256: localHash },
      ctx.v13Key
    );
    if ((typeof window.fi13Account === 'function' ? window.fi13Account() : null) !== ctx.account) {
      throw Error('전송 중 계정이 변경되었습니다.');
    }
    if (!out || out.revision !== nextRev || out.sha256 !== localHash) {
      throw Error('클라우드 버전 충돌(CAS) 또는 저장 결과 미확인');
    }

    // Mirror packed envelope to local V13 key & sync meta so legacy V41 panel stays consistent
    localStorage.setItem(ctx.v13Key, packedLocal);
    writeSyncBase(ctx.syncMetaKey, out);
    return {
      ok: true,
      status: 'pushed',
      revision: out.revision,
      sha256: out.sha256,
      checkpointId: cp.checkpoint.id,
    };
  }

  async function pullCloudSync(opts = {}) {
    const ctx = getSyncContext();
    const remoteRow = await readRemoteEnvelope(ctx);
    if (!remoteRow) {
      return { ok: false, status: 'empty', error: '클라우드에 저장된 연구 데이터가 없습니다.' };
    }
    const v13Raw = localStorage.getItem(ctx.v13Key);
    const prevV65Raw = localStorage.getItem(ctx.v65Key);
    const v66Key = window.fi66Audit?.storageKey ? window.fi66Audit.storageKey(ctx.account) : null;
    const prevV66Raw = v66Key ? localStorage.getItem(v66Key) : null;
    const v67Key = window.fi67Ma?.storageKey ? window.fi67Ma.storageKey(ctx.account) : null;
    const prevV67Raw = v67Key ? localStorage.getItem(v67Key) : null;
    const v68Key = window.fi68Report?.storageKey ? window.fi68Report.storageKey(ctx.account) : null;
    const prevV68Raw = v68Key ? localStorage.getItem(v68Key) : null;
    const v69Key = window.fi69Industry?.storageKey ? window.fi69Industry.storageKey(ctx.account) : null;
    const prevV69Raw = v69Key ? localStorage.getItem(v69Key) : null;
    const localV65 = loadStore(ctx.account);
    const localV66 = prevV66Raw !== null && window.fi66Audit?.loadStore ? window.fi66Audit.loadStore(ctx.account) : null;
    const localV67 = prevV67Raw !== null && window.fi67Ma?.loadStore ? window.fi67Ma.loadStore(ctx.account) : null;
    const localV68 = prevV68Raw !== null && window.fi68Report?.loadSnapshotStore ? window.fi68Report.loadSnapshotStore(ctx.account) : null;
    const localV69 = prevV69Raw !== null && window.fi69Industry?.loadStore ? window.fi69Industry.loadStore(ctx.account) : null;
    const packedLocal = (v13Raw !== null || prevV65Raw !== null || prevV66Raw !== null || prevV67Raw !== null || prevV68Raw !== null || prevV69Raw !== null)
      ? packEnvelope(v13Raw, localV65, localV66, localV67, localV68, localV69)
      : null;
    const localHash = packedLocal !== null ? await sha256Hex(packedLocal) : null;
    const baseMeta = readSyncBase(ctx.syncMetaKey);
    const kind = classifySync(localHash, remoteRow, baseMeta);

    if (kind === 'conflict' && !opts.forceOverwrite) {
      saveRecoveryCheckpoint(ctx.account, 'sync-pull-conflict', {
        v65Store: localV65,
        v13Raw,
        revision: remoteRow.revision,
      });
      if (localV66 && window.fi66Audit?.sync?.saveRecoveryCheckpoint) {
        window.fi66Audit.sync.saveRecoveryCheckpoint(ctx.account, 'sync-pull-conflict', localV66);
      }
      if (localV67 && window.fi67Ma?.sync?.saveRecoveryCheckpoint) {
        window.fi67Ma.sync.saveRecoveryCheckpoint(ctx.account, 'sync-pull-conflict', localV67);
      }
      return {
        ok: false,
        status: 'conflict',
        conflict: true,
        remoteRevision: remoteRow.revision,
        error: '로컬과 클라우드 양쪽이 변경되었습니다. 자동 병합하지 않으며 복구 지점을 보존했습니다.',
      };
    }

    const cp = saveRecoveryCheckpoint(ctx.account, 'pre-cloud-pull', {
      v65Store: localV65,
      v13Raw,
      revision: remoteRow.revision,
    });
    if (!cp.ok) throw Error('수신 전 복구 지점 저장 실패: ' + cp.error);
    if (localV66 && window.fi66Audit?.sync?.saveRecoveryCheckpoint) {
      window.fi66Audit.sync.saveRecoveryCheckpoint(ctx.account, 'pre-cloud-pull', localV66);
    }
    if (localV67 && window.fi67Ma?.sync?.saveRecoveryCheckpoint) {
      window.fi67Ma.sync.saveRecoveryCheckpoint(ctx.account, 'pre-cloud-pull', localV67);
    }

    try {
      localStorage.setItem(ctx.v13Key, remoteRow.payload);
      if (remoteRow.unpacked.v65Store) {
        const saved = saveStore(remoteRow.unpacked.v65Store, ctx.account);
        if (!saved.ok) throw Error(saved.error);
      }
      if (remoteRow.unpacked.v66Store && window.fi66Audit?.saveStoreDirect) {
        const savedAudit = window.fi66Audit.saveStoreDirect(remoteRow.unpacked.v66Store, ctx.account);
        if (!savedAudit.ok) throw Error(savedAudit.error);
      }
      if (remoteRow.unpacked.v67Store && window.fi67Ma?.saveStoreDirect) {
        const savedMa = window.fi67Ma.saveStoreDirect(remoteRow.unpacked.v67Store, ctx.account);
        if (!savedMa.ok) throw Error(savedMa.error);
      }
      if (remoteRow.unpacked.v68Store && window.fi68Report?.saveSnapshotStoreDirect) {
        const savedRpt = window.fi68Report.saveSnapshotStoreDirect(remoteRow.unpacked.v68Store, ctx.account);
        if (!savedRpt.ok) throw Error(savedRpt.error);
      }
      if (remoteRow.unpacked.v69Store && window.fi69Industry?.saveStoreDirect) {
        const savedInd = window.fi69Industry.saveStoreDirect(remoteRow.unpacked.v69Store, ctx.account);
        if (!savedInd.ok) throw Error(savedInd.error);
      }
      writeSyncBase(ctx.syncMetaKey, remoteRow);
    } catch (e) {
      try {
        if (v13Raw === null) localStorage.removeItem(ctx.v13Key);
        else localStorage.setItem(ctx.v13Key, v13Raw);
        if (prevV65Raw === null) localStorage.removeItem(ctx.v65Key);
        else localStorage.setItem(ctx.v65Key, prevV65Raw);
        if (v66Key) {
          if (prevV66Raw === null) localStorage.removeItem(v66Key);
          else localStorage.setItem(v66Key, prevV66Raw);
        }
        if (v67Key) {
          if (prevV67Raw === null) localStorage.removeItem(v67Key);
          else localStorage.setItem(v67Key, prevV67Raw);
        }
        if (v68Key) {
          if (prevV68Raw === null) localStorage.removeItem(v68Key);
          else localStorage.setItem(v68Key, prevV68Raw);
        }
        if (v69Key) {
          if (prevV69Raw === null) localStorage.removeItem(v69Key);
          else localStorage.setItem(v69Key, prevV69Raw);
        }
      } catch {}
      throw Error('클라우드 연구 적용 실패(원본 복원됨): ' + (e?.message || String(e)));
    }

    return {
      ok: true,
      status: 'pulled',
      revision: remoteRow.revision,
      sha256: remoteRow.sha256,
      workspaceCount: Object.keys(remoteRow.unpacked.v65Store?.workspaces || {}).length,
      auditCount: Object.keys(remoteRow.unpacked.v66Store?.engagements || {}).length,
      maCount: Object.keys(remoteRow.unpacked.v67Store?.deals || {}).length,
      reportSnapshotCount: (remoteRow.unpacked.v68Store?.snapshots || []).length,
      industryWorkspaceCount: Object.keys(remoteRow.unpacked.v69Store?.workspaces || {}).length,
      legacyProjectCount: Object.keys(remoteRow.unpacked.v13Obj.projects || {}).length,
      checkpointId: cp.checkpoint.id,
    };
  }

  // ---------------------------------------------------------------------------
  // 7. Lazy Terminal UI (Mounted ONLY on [data-page="research"])
  // ---------------------------------------------------------------------------
  let mounted = false;
  let activeTab = 'thesis';

  function getLiveContext() {
    const rows = typeof data !== 'undefined' && Array.isArray(data) ? data : [];
    const curInfo = typeof info !== 'undefined' && info ? info : {};
    const prov = verifyProvenance(rows, curInfo);
    const companyKey = makeCompanyKey(prov);
    return { rows, info: curInfo, prov, companyKey };
  }

  function ensurePanel() {
    if (mounted) return document.getElementById('fi65Panel');
    const host = document.getElementById('fi13Panel');
    if (!host) return null;
    mounted = true;

    const section = document.createElement('section');
    section.id = 'fi65Panel';
    section.className = 'fi65-panel';
    section.setAttribute('aria-label', 'V65 Research Intelligence Workspace');
    section.innerHTML = `
      <div class="fi65-head">
        <div>
          <h3>V65 Research Intelligence · 기업 리서치 워크스페이스</h3>
          <small id="fi65Subtitle">공시 출처 검증 · 투자 논지 · 근거 연결 드라이버 · 시나리오 · 실적 대사 · 가치평가 이력</small>
        </div>
        <div class="fi65-badges" id="fi65Badges"></div>
      </div>
      <div class="fi65-tabs" role="tablist" aria-label="V65 리서치 기능 탭">
        <button type="button" role="tab" class="fi65-tab active" data-fi65tab="thesis" aria-selected="true">투자 논지 &amp; 출처</button>
        <button type="button" role="tab" class="fi65-tab" data-fi65tab="drivers" aria-selected="false">매출 드라이버 &amp; 실적 예측</button>
        <button type="button" role="tab" class="fi65-tab" data-fi65tab="scenarios" aria-selected="false">시나리오 관리</button>
        <button type="button" role="tab" class="fi65-tab" data-fi65tab="fva" aria-selected="false">예측 vs 실적</button>
        <button type="button" role="tab" class="fi65-tab" data-fi65tab="history" aria-selected="false">가치평가 이력</button>
      </div>
      <div id="fi65Status" class="notice" role="status">공시 사실(Fact)과 사용자 가정(Assumption)을 엄격히 분리하여 기록합니다.</div>
      <div class="fi65-body" id="fi65Body"></div>
    `;
    host.appendChild(section);

    section.querySelectorAll('.fi65-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.fi65tab || 'thesis';
        section.querySelectorAll('.fi65-tab').forEach((b) => {
          const on = b.dataset.fi65tab === activeTab;
          b.classList.toggle('active', on);
          b.setAttribute('aria-selected', String(on));
        });
        renderPanel();
      });
    });

    return section;
  }

  function renderPanel() {
    const panel = ensurePanel();
    if (!panel) return;
    const { prov, companyKey } = getLiveContext();
    const ws = getWorkspace(companyKey);
    const badgesEl = document.getElementById('fi65Badges');
    const bodyEl = document.getElementById('fi65Body');
    if (!badgesEl || !bodyEl) return;

    const provClass = prov.isPrimaryFiling ? 'fi65-pill-fact' : 'fi65-pill-warn';
    const provText = prov.isPrimaryFiling
      ? `공시 신원 검증됨 (${prov.rceptNo})`
      : (prov.status === 'NON_PRIMARY_DEMO' ? '가상/샘플 데이터 (실공시 아님)' : '출처 미검증');
    const evTiers = summarizeEvidenceTiers(ws);
    const histCheck = verifyForecastHistoryIntegrity(companyKey);

    badgesEl.innerHTML = `
      <span class="fi65-pill ${provClass}">${esc(provText)}</span>
      <span class="fi65-pill fi65-pill-verified">VERIFIED ${evTiers.verified}</span>
      <span class="fi65-pill fi65-pill-declared">DECLARED ${evTiers.declared}</span>
      <span class="fi65-pill ${evTiers.unverified > 0 ? 'fi65-pill-warn' : ''}">UNVERIFIED ${evTiers.unverified}</span>
      <span class="fi65-pill ${histCheck.ok ? 'fi65-pill-fact' : 'fi65-pill-warn'}">${histCheck.ok ? '이력 무결성 정상' : '이력 변조 경고'}</span>
    `;

    if (activeTab === 'thesis') {
      const th = ws?.thesis;
      bodyEl.innerHTML = `
        <div class="fi65-card">
          <h4>1. 공시 출처 무결성 요약 <span class="fi65-tag-fact">Fact</span></h4>
          <p class="muted">기업: ${esc(prov.name)} | 연도: ${esc(prov.year || '—')} | 구분: ${esc(prov.fs || '—')} | 통화: ${esc(prov.currency || '—')} | 기준 매출: ${fmtNum(prov.baseRevEok, 1)}억원 | 품질등급: ${esc(prov.dataQualityGrade || '—')}</p>
          ${prov.warnings.length ? `<p class="notice warn">${esc(prov.warnings.join(' · '))}</p>` : ''}
        </div>
        <div class="fi65-card">
          <h4>2. 투자 논지 (Investment Thesis) <span class="fi65-tag-assump">Assumption</span></h4>
          <div class="fi65-grid">
            <label>관점 (Stance)
              <select id="fi65Stance">${VALID_STANCES.map((s) => `<option value="${s}" ${th?.stance === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
            </label>
            <label>근거 유형
              <select id="fi65EvType">${VALID_SOURCE_TYPES.map((s) => `<option value="${s}">${s}</option>`).join('')}</select>
            </label>
            <label>근거 출처 (필수)
              <input id="fi65EvCite" type="text" placeholder="예: 2025 사업보고서 부문 매출 주석" value="${esc(th?.evidence?.[0]?.citation || '')}">
            </label>
            <label>공시 접수번호 (PRIMARY_FILING 필수)
              <input id="fi65EvRcp" type="text" placeholder="14자리 DART 또는 SEC Accession" value="${esc(th?.evidence?.[0]?.filingReceipt || prov.rceptNo || '')}">
            </label>
          </div>
          <label class="fi65-wide">핵심 투자 논지 요약
            <textarea id="fi65Summary" rows="2" placeholder="근거에 기반한 투자 논지 및 핵심 변수">${esc(th?.summary || '')}</textarea>
          </label>
          <div class="fi65-actions">
            <button type="button" class="primary" id="fi65SaveThesis">논지 저장</button>
          </div>
        </div>
      `;
      document.getElementById('fi65SaveThesis')?.addEventListener('click', () => {
        const live = getLiveContext();
        const res = upsertThesis(companyKey, {
          stance: document.getElementById('fi65Stance')?.value,
          summary: document.getElementById('fi65Summary')?.value,
          evidence: [{
            sourceType: document.getElementById('fi65EvType')?.value,
            citation: document.getElementById('fi65EvCite')?.value,
            filingReceipt: document.getElementById('fi65EvRcp')?.value,
            asOfDate: new Date().toISOString().slice(0, 10),
          }],
        }, undefined, {
          name: prov.name,
          code: prov.code,
          year: prov.year,
          fs: prov.fs,
          currency: prov.currency,
          provenanceStatus: prov.status,
          rceptNo: prov.rceptNo,
          dataQualityGrade: prov.dataQualityGrade,
        }, { rows: live.rows, meta: live.info });
        const stEl = document.getElementById('fi65Status');
        if (stEl) {
          stEl.className = res.ok ? 'notice' : 'notice error';
          stEl.textContent = res.ok ? `투자 논지 저장 완료 (${res.thesis.stance})` : res.error;
        }
        if (res.ok) renderPanel();
      });
    } else if (activeTab === 'drivers') {
      const drvs = ws?.drivers || [];
      bodyEl.innerHTML = `
        <div class="fi65-card">
          <h4>근거 연결 매출 드라이버 &amp; 5개년 실적 예측 <span class="fi65-tag-assump">Assumption</span></h4>
          <p class="muted">기준 공시 매출: ${fmtNum(prov.baseRevEok, 1)}억원 · 저장 드라이버: ${drvs.length}건 · 모든 드라이버에 출처 근거가 필수이며 미배분 잔차는 원자료에서 임의 제거하지 않습니다.</p>
          <div class="tablewrap">
            <table>
              <thead><tr><th>드라이버</th><th>기준매출(억)</th><th>Y1~Y5 성장률(%)</th><th>근거 유형</th><th>출처</th></tr></thead>
              <tbody>${drvs.length ? drvs.map((d) => `<tr><td>${esc(d.name)}</td><td>${fmtNum(d.baseRevenue, 1)}</td><td>${esc((d.growthRates || []).join(', '))}</td><td>${esc(d.evidence?.sourceType || '—')}</td><td>${esc(d.evidence?.citation || '—')}</td></tr>`).join('') : '<tr><td colspan="5">등록된 매출 드라이버가 없습니다 (API 또는 리서치 입력으로 추가).</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      `;
    } else if (activeTab === 'scenarios') {
      const scs = ws?.scenarios || [];
      bodyEl.innerHTML = `
        <div class="fi65-card">
          <h4>시나리오 관리 (V64 검증 엔진 재사용 · 임의 평균 금지) <span class="fi65-tag-assump">Assumption</span></h4>
          <p class="muted">기존 V64 검증 가치평가 엔진(valModel · fi63Valuation)을 그대로 호출하며 금융업(financial)은 FCFF를 자동 차단합니다. 저장 시나리오: ${scs.length}건.</p>
        </div>
      `;
    } else if (activeTab === 'fva') {
      const acts = ws?.actuals || [];
      bodyEl.innerHTML = `
        <div class="fi65-card">
          <h4>예측 vs 실적 추적 (Forecast-vs-Actual) <span class="fi65-tag-fact">Fact vs Assumption</span></h4>
          <p class="muted">기록된 실제 공시 실적: ${acts.length}건 · 결측 실적은 0으로 보간하지 않고 MISSING으로 보존합니다.</p>
          <div class="tablewrap">
            <table>
              <thead><tr><th>연도</th><th>매출(실적)</th><th>EBIT(실적)</th><th>순이익(실적)</th><th>접수번호 / 출처</th></tr></thead>
              <tbody>${acts.length ? acts.map((a) => `<tr><td>${esc(a.year)}</td><td>${fmtNum(a.actualRev, 1)}</td><td>${fmtNum(a.actualEbit, 1)}</td><td>${fmtNum(a.actualNetIncome, 1)}</td><td>${esc(a.filingReceipt || a.sourceNote || '—')}</td></tr>`).join('') : '<tr><td colspan="5">기록된 실적 데이터가 없습니다.</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      `;
    } else {
      const hist = ws?.valuationHistory || [];
      bodyEl.innerHTML = `
        <div class="fi65-card">
          <h4>가치평가·예측 이력 &amp; 클라우드 동기화 (최대 ${MAX_HISTORY}건)</h4>
          <div class="fi65-actions">
            <button type="button" id="fi65SyncCheckBtn">동기화 조회</button>
            <button type="button" id="fi65SyncPushBtn">클라우드 저장</button>
            <button type="button" id="fi65SyncPullBtn">클라우드 불러오기</button>
            <button type="button" id="fi65ExportBtn">V65 JSON 내보내기</button>
          </div>
          <p class="muted">예측 이력: ${(ws?.forecastHistory || []).length}건 · 가치평가 이력: ${hist.length}건 · 무결성: ${histCheck.ok ? 'PASS' : 'FAIL (' + esc(histCheck.issues.join('; ')) + ')'} · 복구 지점: ${listRecoveryCheckpoints().length}건</p>
          <div class="tablewrap">
            <table>
              <thead><tr><th>시각</th><th>시나리오</th><th>출처 상태</th><th>WACC</th><th>EV(억)</th><th>지분가치(억)</th><th>주당가치</th></tr></thead>
              <tbody>${hist.length ? hist.map((h) => `<tr><td>${esc(String(h.timestamp).slice(0, 19))}</td><td>${esc(h.scenarioName)}</td><td>${esc(h.provenanceStatus)}</td><td>${fmtPct(F(h.wacc) ? h.wacc * 100 : null, 2)}</td><td>${fmtNum(h.ev, 1)}</td><td>${fmtNum(h.equity, 1)}</td><td>${fmtNum(h.price, 0)}</td></tr>`).join('') : '<tr><td colspan="7">기록된 가치평가 스냅샷이 없습니다.</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      `;
      const setSyncStatus = (msg, err = false) => {
        const stEl = document.getElementById('fi65Status');
        if (stEl) {
          stEl.className = err ? 'notice error' : 'notice';
          stEl.textContent = msg;
        }
      };
      document.getElementById('fi65SyncCheckBtn')?.addEventListener('click', async () => {
        try {
          const r = await inspectCloudSync();
          setSyncStatus(`동기화 상태: ${r.kind} · 원격 Rev ${r.remoteRevision ?? '—'} · V65 ${r.localWorkspaceCount}/${r.remoteWorkspaceCount}개`);
        } catch (e) { setSyncStatus(e?.message || String(e), true); }
      });
      document.getElementById('fi65SyncPushBtn')?.addEventListener('click', async () => {
        try {
          const r = await pushCloudSync();
          setSyncStatus(r.ok ? `클라우드 저장 완료 · Rev ${r.revision}` : r.error, !r.ok);
          if (r.ok) renderPanel();
        } catch (e) { setSyncStatus(e?.message || String(e), true); }
      });
      document.getElementById('fi65SyncPullBtn')?.addEventListener('click', async () => {
        try {
          const r = await pullCloudSync();
          setSyncStatus(r.ok ? `클라우드 불러오기 완료 · Rev ${r.revision} (V65 ${r.workspaceCount}개)` : r.error, !r.ok);
          if (r.ok) renderPanel();
        } catch (e) { setSyncStatus(e?.message || String(e), true); }
      });
      document.getElementById('fi65ExportBtn')?.addEventListener('click', () => {
        const json = exportWorkspaceJson();
        setSyncStatus(`V65 백업 직렬화 완료 (${json.length} bytes · ${FORMAT})`);
      });
    }
  }

  function onPageFlush(cur) {
    if (cur !== 'research') return;
    renderPanel();
  }

  window.fi65Research = {
    version: VERSION,
    format: FORMAT,
    storageKey,
    recoveryKey,
    makeCompanyKey,
    verifyFilingIdentity,
    verifyFilingIdentityRemote,
    validateEvidence,
    summarizeEvidenceTiers,
    verifyProvenance,
    loadStore,
    saveStore,
    getWorkspace,
    upsertWorkspace,
    upsertThesis,
    exportWorkspaceJson,
    importWorkspaceJson,
    buildDriverForecast,
    buildEarningsForecast,
    evaluateScenario,
    compareScenarios,
    recordActual,
    computeForecastVsActual,
    recordForecastSnapshot,
    getForecastHistory,
    verifyForecastHistoryIntegrity,
    recordValuationSnapshot,
    getValuationHistory,
    diffValuationSnapshots,
    sync: {
      packEnvelope,
      unpackEnvelope,
      classifySync,
      inspectCloudSync,
      pushCloudSync,
      pullCloudSync,
      saveRecoveryCheckpoint,
      listRecoveryCheckpoints,
      restoreRecoveryCheckpoint,
    },
    onPageFlush,
    renderPanel,
  };
})();
