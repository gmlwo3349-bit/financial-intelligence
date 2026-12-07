/* V65.0 Research Intelligence — Company Research Workspace, Evidence-Linked Drivers,
 * Earnings Forecasts, Scenario Management, Forecast-vs-Actual Tracking & Valuation History.
 * Reuses V64-validated engines (valModel, fi623Integrity, fi63Valuation).
 * Zero mutations to existing localStorage keys or Supabase tables.
 */
(() => {
  'use strict';

  const VERSION = '65.0.0';
  const FORMAT = 'FI_RESEARCH_V65_1';
  const MAX_IMPORT_BYTES = 2_000_000;
  const MAX_HISTORY = 50;
  const MAX_WORKSPACES = 40;
  const VALID_STANCES = ['LONG', 'NEUTRAL', 'SHORT', 'WATCH'];
  const VALID_SOURCE_TYPES = ['PRIMARY_FILING', 'EARNINGS_CALL', 'INDUSTRY_REPORT', 'USER_ESTIMATE'];
  const VALID_CATEGORIES = ['SEGMENT_GROWTH', 'VOLUME_PRICE', 'ARPU_USERS'];
  const DART_RCP_RE = /^\d{14}$/;
  const SEC_ACCN_RE = /^\d{10}-\d{2}-\d{6}$/;
  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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
    const accEl = document.getElementById('fiCloudAccount');
    const txt = accEl?.textContent?.trim() || '';
    if (typeof fiCloudMode !== 'undefined' && fiCloudMode && txt && txt !== '로컬' && txt !== '미로그인') {
      return 'cloud_' + fnv1aHex(txt);
    }
    return 'local';
  }

  function storageKey(scope) {
    const sc = String(scope || currentScope()).trim().replace(/[^A-Za-z0-9._-]/g, '_') || 'local';
    return `fi.research.v65.${sc}`;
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
  // 1. Primary Filing Provenance & Anti-Fabrication Guards
  // ---------------------------------------------------------------------------
  function validateEvidence(ev) {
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
    if (sourceType === 'PRIMARY_FILING') {
      if (!DART_RCP_RE.test(filingReceipt) && !SEC_ACCN_RE.test(filingReceipt)) {
        return {
          ok: false,
          error: 'PRIMARY_FILING 근거는 14자리 DART 접수번호 또는 SEC Accession(0000000000-00-000000)이 필수입니다.',
        };
      }
    }
    return {
      ok: true,
      evidence: {
        sourceType,
        citation,
        filingReceipt: filingReceipt || null,
        asOfDate,
        tier: sourceType === 'PRIMARY_FILING' ? 'FACT_PRIMARY_FILING' : 'USER_EVIDENCE',
      },
    };
  }

  function verifyProvenance(rows, meta = {}) {
    const safeRows = Array.isArray(rows) ? rows : [];
    const source = String(meta.source || '').trim();
    const fs = String(meta.fs || '').trim();
    const year = String(meta.year || '').trim();
    const code = String(meta.code || '').trim();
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

    const rceptNo = integrity?.latestReceipt || safeRows.find((r) => DART_RCP_RE.test(String(r?.rcept_no || '')))?.rcept_no || null;
    const isDemo = source === '가상 데이터' || /가상|샘플|synthetic|demo/i.test(source);
    const hasValidReceipt = Boolean(rceptNo && (DART_RCP_RE.test(String(rceptNo)) || SEC_ACCN_RE.test(String(rceptNo))));
    const bsBalanced = integrity ? integrity.bsBalanced : null;
    const mixedCurrency = integrity ? integrity.mixedCurrency : false;

    let status = 'UNVERIFIED';
    if (isDemo) {
      status = 'NON_PRIMARY_DEMO';
      warnings.push('현재 적재 데이터는 가상/샘플 자료입니다. 실제 공시 사실로 간주할 수 없습니다.');
    } else if (
      source === 'Open DART 실데이터' &&
      hasValidReceipt &&
      !mixedCurrency &&
      ['CFS', 'OFS'].includes(fs) &&
      /^\d{4}$/.test(year) &&
      (integrity ? integrity.ok : true)
    ) {
      status = 'PRIMARY_FILING';
    } else {
      status = 'UNVERIFIED';
      if (!hasValidReceipt) warnings.push('공시 접수번호(rcept_no / Accession)가 미확인되어 원문 출처 검증이 불가합니다.');
      if (mixedCurrency) warnings.push('복수 통화가 혼재되어 있어 재무 수치 비교 및 가치평가를 보류해야 합니다.');
      if (integrity && !integrity.ok) warnings.push('공시 무결성 점검에서 오류가 탐지되었습니다.');
    }

    return {
      status,
      isPrimaryFiling: status === 'PRIMARY_FILING',
      tier: status === 'PRIMARY_FILING' ? 'FACT_PRIMARY_FILING' : (status === 'NON_PRIMARY_DEMO' ? 'FACT_SYNTHETIC_DEMO' : 'UNVERIFIED_SOURCE'),
      name,
      code: code || null,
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

  function upsertThesis(companyKey, thesisInput, scope, meta = {}) {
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
      const vr = validateEvidence(ev);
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
  function recordActual(companyKey, actualInput, scope, meta = {}) {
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
    if (filingReceipt && !DART_RCP_RE.test(filingReceipt) && !SEC_ACCN_RE.test(filingReceipt)) {
      return { ok: false, error: '접수번호 형식이 올바르지 않습니다(14자리 DART 또는 SEC Accession).' };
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

    const entry = {
      year,
      periodType: actualInput.periodType === 'QUARTERLY' ? 'QUARTERLY' : 'ANNUAL',
      tier: filingReceipt ? 'FACT_PRIMARY_FILING' : 'USER_REPORTED_ACTUAL',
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
      ? `공시 원자료 검증됨 (${prov.rceptNo})`
      : (prov.status === 'NON_PRIMARY_DEMO' ? '가상/샘플 데이터 (실공시 아님)' : '출처 미검증');

    badgesEl.innerHTML = `
      <span class="fi65-pill ${provClass}">${esc(provText)}</span>
      <span class="fi65-pill fi65-pill-assump">가정 분리 모드</span>
      <span class="fi65-pill">${esc(prov.name)} · ${esc(prov.currency || '—')}</span>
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
        });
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
          <h4>가치평가 변경 이력 (Valuation History · 최대 ${MAX_HISTORY}건)</h4>
          <div class="fi65-actions">
            <button type="button" id="fi65ExportBtn">V65 JSON 내보내기</button>
          </div>
          <div class="tablewrap">
            <table>
              <thead><tr><th>시각</th><th>시나리오</th><th>출처 상태</th><th>WACC</th><th>EV(억)</th><th>지분가치(억)</th><th>주당가치</th></tr></thead>
              <tbody>${hist.length ? hist.map((h) => `<tr><td>${esc(String(h.timestamp).slice(0, 19))}</td><td>${esc(h.scenarioName)}</td><td>${esc(h.provenanceStatus)}</td><td>${fmtPct(F(h.wacc) ? h.wacc * 100 : null, 2)}</td><td>${fmtNum(h.ev, 1)}</td><td>${fmtNum(h.equity, 1)}</td><td>${fmtNum(h.price, 0)}</td></tr>`).join('') : '<tr><td colspan="7">기록된 가치평가 스냅샷이 없습니다.</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      `;
      document.getElementById('fi65ExportBtn')?.addEventListener('click', () => {
        const json = exportWorkspaceJson();
        const stEl = document.getElementById('fi65Status');
        if (stEl) {
          stEl.className = 'notice';
          stEl.textContent = `V65 백업 직렬화 완료 (${json.length} bytes · ${FORMAT})`;
        }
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
    makeCompanyKey,
    validateEvidence,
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
    recordValuationSnapshot,
    getValuationHistory,
    diffValuationSnapshots,
    onPageFlush,
    renderPanel,
  };
})();
