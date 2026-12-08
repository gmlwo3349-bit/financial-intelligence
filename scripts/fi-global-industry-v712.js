/* Financial Intelligence V71.2 — Global Industry & Peer Analysis (DART + SEC EDGAR Cross-Border Benchmarking) */
(function () {
  'use strict';

  const VERSION = '71.2.0';
  const FORMAT = 'FI_GLOBAL_INDUSTRY_V712';
  const VALID_SECTORS = new Set(['nonfinancial', 'financial', 'mixed']);
  const VALID_STANDARDS = new Set(['K-IFRS', 'US-GAAP', 'IFRS']);
  const VALID_FS = new Set(['CFS', 'OFS']);
  const NONFIN_MULTIPLES = ['per', 'pbr', 'evEbitda', 'evEbit', 'pFcf'];
  const FIN_MULTIPLES = ['per', 'pbr'];
  const RATIO_METRICS = ['opMargin', 'netMargin', 'roe', 'roa', 'fcfMargin'];

  function F(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function isIsoDate(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  }

  function normCur(v) {
    const s = String(v || '').trim().toUpperCase();
    return /^[A-Z]{3}$/.test(s) ? s : null;
  }

  function daysBetween(a, b) {
    if (!isIsoDate(a) || !isIsoDate(b)) return null;
    const ms = Date.parse(b) - Date.parse(a);
    return Number.isFinite(ms) ? Math.round(ms / 86400000) : null;
  }

  function percentileR7(sorted, p) {
    if (!sorted.length) return null;
    const idx = p * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  }

  function percentileRank(sorted, targetVal) {
    if (!sorted.length || !F(targetVal)) return null;
    let below = 0;
    let equal = 0;
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i] < targetVal) below++;
      else if (sorted[i] === targetVal) equal++;
    }
    return ((below + 0.5 * equal) / sorted.length) * 100;
  }

  // --- 1. Normalize DART / SEC Peer Record (Zero Fabrication, Anti-Sample) ---
  function normalizeGlobalPeer(raw, opts) {
    const options = opts || {};
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: 'INVALID_PEER_OBJECT' };
    }
    if (raw.isSample === true && options.allowSyntheticTest !== true) {
      return { ok: false, error: 'SAMPLE_DATA_CONTAMINATION_BLOCKED' };
    }
    const srcText = String(raw.source || (raw.filingProvenance && raw.filingProvenance.source) || '').trim();
    if (/가상 데이터|가상 제조기업/.test(srcText) && options.allowSyntheticTest !== true) {
      return { ok: false, error: 'SAMPLE_DATA_CONTAMINATION_BLOCKED' };
    }

    // Support direct V70.1 normalized statement wrapper (`format === 'FI_GLOBAL_NORM_V701'`)
    const isV701 = raw.format === 'FI_GLOBAL_NORM_V701' && raw.ok === true;
    const id = String(
      raw.id ||
      (isV701 && raw.entity && (raw.entity.cik || raw.entity.corpCode || raw.entity.ticker || raw.entity.name)) ||
      raw.cik || raw.corpCode || raw.ticker || raw.name || ''
    ).trim();
    if (!id) return { ok: false, error: 'MISSING_PEER_IDENTITY' };

    const name = String(raw.name || (isV701 && raw.entity && raw.entity.name) || id).trim();
    const ticker = raw.ticker || (isV701 && raw.entity && raw.entity.ticker) || null;
    const cik = raw.cik || (isV701 && raw.entity && raw.entity.cik) || null;
    const corpCode = raw.corpCode || (isV701 && raw.entity && raw.entity.corpCode) || null;
    const sourceSystem = String(raw.sourceSystem || (isV701 ? raw.sourceSystem : '') || '').trim().toUpperCase();
    const sector = String(raw.sector || options.sector || '').trim().toLowerCase();
    if (!VALID_SECTORS.has(sector)) {
      return { ok: false, error: 'MISSING_OR_INVALID_SECTOR' };
    }

    // Strict accounting standard: NEVER infer from currency!
    const accountingStandard = String(
      raw.accountingStandard || (isV701 && raw.basis && raw.basis.accountingStandard) || ''
    ).trim();
    if (!VALID_STANDARDS.has(accountingStandard)) {
      return { ok: false, error: 'MISSING_OR_INVALID_ACCOUNTING_STANDARD' };
    }

    const consolidationBasis = String(
      raw.consolidationBasis || (isV701 && raw.basis && raw.basis.consolidationBasis) || ''
    ).trim().toUpperCase();
    if (!VALID_FS.has(consolidationBasis)) {
      return { ok: false, error: 'MISSING_OR_INVALID_CONSOLIDATION_BASIS' };
    }

    const currency = normCur(raw.currency || (isV701 && raw.basis && raw.basis.currency));
    if (!currency) return { ok: false, error: 'MISSING_FINANCIAL_CURRENCY' };

    const fiscalYear = Number(raw.fiscalYear || (isV701 && raw.period && raw.period.fiscalYear));
    const fiscalEndDate = String(raw.fiscalEndDate || (isV701 && raw.period && raw.period.fiscalEndDate) || '').trim();
    const periodKind = String(raw.periodKind || (isV701 && raw.period && raw.period.periodKind) || 'FY').trim().toUpperCase();
    if (!Number.isInteger(fiscalYear) || !isIsoDate(fiscalEndDate)) {
      return { ok: false, error: 'MISSING_FISCAL_PERIOD_METADATA' };
    }

    const rceptNo = String(
      (raw.filingProvenance && raw.filingProvenance.rceptNo) ||
      (isV701 && raw.filing && raw.filing.rceptNo) ||
      raw.rceptNo || ''
    ).trim();
    if (options.requireFilingProvenance !== false && !rceptNo) {
      return { ok: false, error: 'MISSING_FILING_PROVENANCE' };
    }

    const m = raw.metrics || {};
    const numOrNull = (v) => (F(v) ? v : null);
    const metrics = {
      rev: numOrNull(m.rev),
      op: numOrNull(m.op),
      net: numOrNull(m.net),
      assets: numOrNull(m.assets),
      liab: numOrNull(m.liab),
      equityTotal: numOrNull(m.equityTotal !== undefined ? m.equityTotal : m.equity),
      ebitda: numOrNull(m.ebitda),
      ocf: numOrNull(m.ocf),
      capexCash: numOrNull(m.capexCash),
      fcfCash: numOrNull(m.fcfCash !== undefined ? m.fcfCash : (F(m.ocf) && F(m.capexCash) ? m.ocf - Math.abs(m.capexCash) : null)),
      debt: numOrNull(m.debt),
      cash: numOrNull(m.cash),
      claims: numOrNull(m.claims),
    };

    // Market data & provenance check
    const shares = F(raw.shares) && raw.shares > 0
      ? raw.shares
      : (isV701 && raw.shares && F(raw.shares.actualEnding) && raw.shares.actualEnding > 0 ? raw.shares.actualEnding : null);
    const marketPrice = F(raw.marketPrice) && raw.marketPrice > 0 ? raw.marketPrice : null;
    const marketCurrency = normCur(raw.marketCurrency || (marketPrice !== null || F(raw.marketCap) ? currency : null));
    let marketCap = F(raw.marketCap) && raw.marketCap > 0 ? raw.marketCap : null;
    if (marketCap === null && marketPrice !== null && shares !== null) {
      marketCap = marketPrice * shares;
    }

    const mp = raw.marketProvenance || null;
    const marketProvenanceValid = Boolean(
      mp && typeof mp === 'object' && String(mp.source || '').trim() && isIsoDate(String(mp.asOfDate || '').trim())
    );
    const marketCurrencyMismatch = Boolean(marketCap !== null && marketCurrency && marketCurrency !== currency);
    const hasMarketInput = marketCap !== null || marketPrice !== null;

    return {
      ok: true,
      id,
      name,
      ticker,
      cik,
      corpCode,
      sourceSystem: sourceSystem || 'VERIFIED_FILING',
      sector,
      accountingStandard,
      consolidationBasis,
      currency,
      fiscalYear,
      fiscalEndDate,
      periodKind,
      filingProvenance: {
        rceptNo: rceptNo || null,
        form: (raw.filingProvenance && raw.filingProvenance.form) || (isV701 && raw.filing && raw.filing.form) || null,
        filedDate: (raw.filingProvenance && raw.filingProvenance.filedDate) || (isV701 && raw.filing && raw.filing.filedDate) || null,
      },
      metrics,
      shares,
      marketPrice,
      marketCap: (marketProvenanceValid && !marketCurrencyMismatch) ? marketCap : null,
      rawMarketCap: marketCap,
      marketCurrency,
      marketProvenance: marketProvenanceValid ? { source: String(mp.source).trim(), asOfDate: String(mp.asOfDate).trim() } : null,
      marketExclusionReason: !hasMarketInput
        ? 'NO_MARKET_DATA'
        : (!marketProvenanceValid ? 'MISSING_MARKET_PROVENANCE' : (marketCurrencyMismatch ? 'MARKET_FINANCIAL_CURRENCY_MISMATCH' : null)),
    };
  }

  // --- 2. Explicit FX Conversion (No Silent FX Allowed) ---
  function convertPeerCurrency(peer, fxConfig) {
    if (!peer || !peer.ok) return { ok: false, error: 'INVALID_PEER' };
    const targetCurrency = normCur(fxConfig && fxConfig.targetCurrency);
    if (!targetCurrency) return { ok: false, error: 'MISSING_TARGET_CURRENCY' };
    if (peer.currency === targetCurrency) {
      return {
        ok: true,
        targetCurrency,
        fxApplied: null,
        convertedMetrics: { ...peer.metrics, marketCap: peer.marketCap },
      };
    }

    const rates = (fxConfig && fxConfig.rates) || {};
    const pairKey = peer.currency + '->' + targetCurrency;
    const entry = rates[pairKey];
    if (!entry || typeof entry !== 'object' || !F(entry.rate) || entry.rate <= 0 || !isIsoDate(entry.asOfDate) || !String(entry.source || '').trim()) {
      return {
        ok: false,
        error: 'MISSING_EXPLICIT_FX',
        pair: pairKey,
        message: '명시적 환율(' + pairKey + ', rate/asOfDate/source)이 없어 금액 환산을 차단했습니다.',
      };
    }

    const r = entry.rate;
    const scale = (v) => (F(v) ? v * r : null);
    const convertedMetrics = {};
    const keys = Object.keys(peer.metrics);
    for (let i = 0; i < keys.length; i++) {
      convertedMetrics[keys[i]] = scale(peer.metrics[keys[i]]);
    }
    convertedMetrics.marketCap = scale(peer.marketCap);

    return {
      ok: true,
      targetCurrency,
      fxApplied: {
        pair: pairKey,
        rate: r,
        asOfDate: entry.asOfDate,
        source: String(entry.source).trim(),
        basis: String(entry.basis || 'SPOT_CLOSE').toUpperCase(),
      },
      convertedMetrics,
    };
  }

  // --- 3. Sector-Specific Multiples & Native-Currency Ratios ---
  function computePeerMultiplesAndRatios(peer) {
    if (!peer || !peer.ok) return { ok: false, error: 'INVALID_PEER' };
    const m = peer.metrics;
    const mc = peer.marketCap; // already null if provenance missing or currency mismatch
    const divPos = (num, den) => (F(num) && F(den) && num > 0 && den > 0 ? num / den : null);
    const pctPos = (num, den) => (F(num) && F(den) && den > 0 ? (num / den) * 100 : null);

    const ratios = {
      opMargin: pctPos(m.op, m.rev),
      netMargin: pctPos(m.net, m.rev),
      roe: pctPos(m.net, m.equityTotal),
      roa: pctPos(m.net, m.assets),
      fcfMargin: peer.sector === 'financial' ? null : pctPos(m.fcfCash, m.rev),
    };

    const excludedMultiples = {};
    if (peer.marketExclusionReason) {
      excludedMultiples.market = peer.marketExclusionReason;
    }

    // Native-currency multiples (FX cancels cleanly!)
    const per = divPos(mc, m.net);
    if (mc !== null && per === null) excludedMultiples.per = 'NON_POSITIVE_OR_MISSING_NET_INCOME';
    const pbr = divPos(mc, m.equityTotal);
    if (mc !== null && pbr === null) excludedMultiples.pbr = 'NON_POSITIVE_OR_MISSING_EQUITY';

    let ev = null;
    let evEbitda = null;
    let evEbit = null;
    let pFcf = null;

    if (peer.sector === 'financial') {
      excludedMultiples.evEbitda = 'SECTOR_BLOCKED_FINANCIAL_EV_MULTIPLE';
      excludedMultiples.evEbit = 'SECTOR_BLOCKED_FINANCIAL_EV_MULTIPLE';
      excludedMultiples.pFcf = 'SECTOR_BLOCKED_FINANCIAL_EV_MULTIPLE';
    } else {
      const bridgeOk = mc !== null && F(m.debt) && m.debt >= 0 && F(m.cash) && m.cash >= 0 && F(m.claims) && m.claims >= 0;
      if (bridgeOk) {
        ev = mc + m.debt - m.cash + m.claims;
        evEbitda = divPos(ev, m.ebitda);
        if (evEbitda === null) excludedMultiples.evEbitda = m.ebitda === null ? 'MISSING_EBITDA' : 'NON_POSITIVE_EV_OR_EBITDA';
        evEbit = divPos(ev, m.op);
        if (evEbit === null) excludedMultiples.evEbit = m.op === null ? 'MISSING_EBIT' : 'NON_POSITIVE_EV_OR_EBIT';
      } else if (mc !== null) {
        excludedMultiples.evEbitda = 'INCOMPLETE_EV_BRIDGE';
        excludedMultiples.evEbit = 'INCOMPLETE_EV_BRIDGE';
      }
      pFcf = divPos(mc, m.fcfCash);
      if (mc !== null && pFcf === null) excludedMultiples.pFcf = 'NON_POSITIVE_OR_MISSING_FCF';
    }

    return {
      ok: true,
      currency: peer.currency,
      sector: peer.sector,
      ev,
      multiples: { per, pbr, evEbitda, evEbit, pFcf },
      ratios,
      excludedMultiples,
    };
  }

  // --- 4. Comparability Audit (Sector, Accounting Standard, Consolidation, Fiscal-Period Alignment) ---
  function auditPeerComparability(target, peer, opts) {
    const options = opts || {};
    const maxGap = Number.isInteger(options.maxFiscalEndGapDays) && options.maxFiscalEndGapDays >= 0
      ? options.maxFiscalEndGapDays
      : 95;
    const allowCrossStandard = Boolean(options.allowCrossStandard);
    const reasons = [];
    const warnings = [];

    // Self-exclusion check
    if (
      (target.id && peer.id && target.id === peer.id) ||
      (target.cik && peer.cik && target.cik === peer.cik) ||
      (target.corpCode && peer.corpCode && target.corpCode === peer.corpCode)
    ) {
      reasons.push('TARGET_SELF_EXCLUDED');
    }

    // Strict financial vs non-financial separation
    if ((target.sector === 'financial') !== (peer.sector === 'financial')) {
      reasons.push('SECTOR_MISMATCH_FINANCIAL_VS_NONFINANCIAL');
    } else if (target.sector !== peer.sector) {
      warnings.push('MIXED_SECTOR_COMPARISON_CAUTION');
    }

    // Consolidation basis alignment
    if (target.consolidationBasis !== peer.consolidationBasis) {
      reasons.push('CONSOLIDATION_MISMATCH(' + target.consolidationBasis + ' vs ' + peer.consolidationBasis + ')');
    }

    // Period kind alignment (FY vs Q/YTD blocked)
    if (target.periodKind !== peer.periodKind) {
      reasons.push('PERIOD_KIND_MISMATCH(' + target.periodKind + ' vs ' + peer.periodKind + ')');
    }

    // Fiscal end date alignment
    const gap = daysBetween(target.fiscalEndDate, peer.fiscalEndDate);
    const absGap = gap !== null ? Math.abs(gap) : null;
    if (absGap === null || absGap > maxGap) {
      reasons.push('FISCAL_END_GAP_EXCEEDED(' + (absGap === null ? 'UNKNOWN' : absGap + 'd') + ' > ' + maxGap + 'd)');
    } else if (absGap > 0) {
      warnings.push('FISCAL_END_OFFSET(' + absGap + 'd)');
    }

    // Accounting standard comparability (K-IFRS vs US-GAAP vs IFRS)
    let standardStatus = 'IDENTICAL';
    if (target.accountingStandard !== peer.accountingStandard) {
      standardStatus = 'CROSS_STANDARD';
      if (!allowCrossStandard) {
        reasons.push('ACCOUNTING_STANDARD_MISMATCH(' + target.accountingStandard + ' vs ' + peer.accountingStandard + ')');
      } else {
        warnings.push('CROSS_STANDARD_DISCLOSURE(' + target.accountingStandard + ' vs ' + peer.accountingStandard + ')');
      }
    }

    return {
      comparable: reasons.length === 0,
      reasons,
      warnings,
      standardStatus,
      fiscalEndGapDays: absGap,
    };
  }

  // --- 5. Distribution, Percentile Rankings & Tukey IQR Outlier Control ---
  function summarizeMetricDistribution(entries, targetVal) {
    const valid = entries.filter((e) => F(e.value)).sort((a, b) => a.value - b.value);
    const vals = valid.map((e) => e.value);
    if (!vals.length) {
      return {
        validCount: 0,
        outlierCount: 0,
        outliers: [],
        p10: null,
        p25: null,
        median: null,
        p75: null,
        p90: null,
        mean: null,
        medianClean: null,
        meanClean: null,
        targetValue: F(targetVal) ? targetVal : null,
        targetPercentile: null,
      };
    }

    const q1 = percentileR7(vals, 0.25);
    const median = percentileR7(vals, 0.50);
    const q3 = percentileR7(vals, 0.75);
    const mean = vals.reduce((s, x) => s + x, 0) / vals.length;

    let outliers = [];
    let cleanVals = vals;
    if (vals.length >= 4) {
      const iqr = q3 - q1;
      const loFence = q1 - 1.5 * iqr;
      const hiFence = q3 + 1.5 * iqr;
      outliers = valid
        .filter((e) => e.value < loFence || e.value > hiFence)
        .map((e) => ({
          peerId: e.peerId,
          name: e.name,
          value: e.value,
          direction: e.value < loFence ? 'LOW' : 'HIGH',
          fence: e.value < loFence ? loFence : hiFence,
        }));
      cleanVals = valid.filter((e) => e.value >= loFence && e.value <= hiFence).map((e) => e.value);
    }

    const medianClean = cleanVals.length ? percentileR7(cleanVals, 0.50) : null;
    const meanClean = cleanVals.length ? cleanVals.reduce((s, x) => s + x, 0) / cleanVals.length : null;

    return {
      validCount: vals.length,
      outlierCount: outliers.length,
      outliers,
      p10: percentileR7(vals, 0.10),
      p25: q1,
      median,
      p75: q3,
      p90: percentileR7(vals, 0.90),
      mean,
      medianClean,
      meanClean,
      targetValue: F(targetVal) ? targetVal : null,
      targetPercentile: F(targetVal) ? percentileRank(vals, targetVal) : null,
    };
  }

  // --- 6. Full Global Industry & Peer Benchmark Orchestrator ---
  function benchmarkGlobalPeers(rawTarget, rawPeers, opts) {
    const options = opts || {};
    const target = normalizeGlobalPeer(rawTarget, options);
    if (!target.ok) {
      return { ok: false, error: 'INVALID_TARGET_' + target.error, targetError: target.error };
    }
    if (!Array.isArray(rawPeers)) {
      return { ok: false, error: 'INVALID_PEERS_ARRAY' };
    }

    const targetCurrency = normCur(options.targetCurrency || target.currency);
    const targetCalc = computePeerMultiplesAndRatios(target);
    const targetFx = convertPeerCurrency(target, { targetCurrency, rates: options.fxRates });

    const includedPeers = [];
    const excludedPeers = [];

    for (let i = 0; i < rawPeers.length; i++) {
      const norm = normalizeGlobalPeer(rawPeers[i], options);
      if (!norm.ok) {
        excludedPeers.push({
          index: i,
          id: (rawPeers[i] && (rawPeers[i].id || rawPeers[i].name)) || ('peer_' + i),
          reasons: [norm.error],
        });
        continue;
      }

      const comp = auditPeerComparability(target, norm, options);
      if (!comp.comparable) {
        excludedPeers.push({
          index: i,
          id: norm.id,
          name: norm.name,
          sector: norm.sector,
          currency: norm.currency,
          accountingStandard: norm.accountingStandard,
          reasons: comp.reasons,
        });
        continue;
      }

      const calc = computePeerMultiplesAndRatios(norm);
      const fx = convertPeerCurrency(norm, { targetCurrency, rates: options.fxRates });

      includedPeers.push({
        peer: norm,
        comparability: comp,
        multiples: calc.multiples,
        ratios: calc.ratios,
        ev: calc.ev,
        excludedMultiples: calc.excludedMultiples,
        fxStatus: fx.ok ? 'CONVERTED_OR_SAME' : fx.error,
        fxApplied: fx.ok ? fx.fxApplied : null,
        convertedMetrics: fx.ok ? fx.convertedMetrics : null,
      });
    }

    const activeMultipleKeys = target.sector === 'financial' ? FIN_MULTIPLES : NONFIN_MULTIPLES;
    const multipleStats = {};
    for (let i = 0; i < activeMultipleKeys.length; i++) {
      const k = activeMultipleKeys[i];
      const entries = includedPeers.map((p) => ({ peerId: p.peer.id, name: p.peer.name, value: p.multiples[k] }));
      multipleStats[k] = summarizeMetricDistribution(entries, targetCalc.multiples[k]);
    }

    const ratioStats = {};
    for (let i = 0; i < RATIO_METRICS.length; i++) {
      const k = RATIO_METRICS[i];
      const entries = includedPeers.map((p) => ({ peerId: p.peer.id, name: p.peer.name, value: p.ratios[k] }));
      ratioStats[k] = summarizeMetricDistribution(entries, targetCalc.ratios[k]);
    }

    // Scale comparison (Revenue / MarketCap in targetCurrency ONLY for peers with valid explicit FX)
    const fxReadyPeers = includedPeers.filter((p) => p.convertedMetrics !== null);
    const scaleStats = {
      targetCurrency,
      fxConvertedPeerCount: fxReadyPeers.length,
      fxBlockedPeerCount: includedPeers.length - fxReadyPeers.length,
      rev: summarizeMetricDistribution(
        fxReadyPeers.map((p) => ({ peerId: p.peer.id, name: p.peer.name, value: p.convertedMetrics.rev })),
        targetFx.ok ? targetFx.convertedMetrics.rev : null
      ),
      marketCap: summarizeMetricDistribution(
        fxReadyPeers.map((p) => ({ peerId: p.peer.id, name: p.peer.name, value: p.convertedMetrics.marketCap })),
        targetFx.ok ? targetFx.convertedMetrics.marketCap : null
      ),
    };

    return {
      ok: true,
      format: FORMAT,
      version: VERSION,
      target: {
        id: target.id,
        name: target.name,
        ticker: target.ticker,
        sector: target.sector,
        currency: target.currency,
        accountingStandard: target.accountingStandard,
        consolidationBasis: target.consolidationBasis,
        fiscalEndDate: target.fiscalEndDate,
        multiples: targetCalc.multiples,
        ratios: targetCalc.ratios,
        excludedMultiples: targetCalc.excludedMultiples,
      },
      includedCount: includedPeers.length,
      excludedCount: excludedPeers.length,
      includedPeers,
      excludedPeers,
      allowedMultiples: activeMultipleKeys,
      blockedMultiples: target.sector === 'financial' ? ['evEbitda', 'evEbit', 'pFcf'] : [],
      multipleStats,
      ratioStats,
      scaleStats,
      blendedTargetPrice: null, // Strictly prohibited (AGENTS.md §2.2)
    };
  }

  function escHtml(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let lastPeerState = null;

  function getLastPeerState() {
    return lastPeerState ? { ...lastPeerState } : null;
  }

  function invalidatePeers() {
    lastPeerState = null;
    document.getElementById('fi712Output')?.replaceChildren();
    window.dispatchEvent(new Event('fi-v712-peers-updated'));
    refreshPanelContext();
  }

  function refreshPanelContext() {
    const ctxEl = document.getElementById('fi712Context');
    const stEl = document.getElementById('fi712Status');
    if (!ctxEl || !stEl) return;
    const resolved = window.fi71Global && typeof window.fi71Global.buildActiveContext === 'function'
      ? window.fi71Global.buildActiveContext()
      : null;
    if (resolved && resolved.ok) {
      ctxEl.textContent = '활성 기준 기업: ' + resolved.summaryLabel;
      if (!lastPeerState) {
        stEl.className = 'notice';
        stEl.textContent = '검증된 피어 JSON 배열을 입력하고 [글로벌 피어 벤치마킹 실행]을 누르세요.';
      }
    } else {
      ctxEl.textContent = (resolved && resolved.summaryLabel) || '회계기준·결산일·명시적 환율·시장 출처·금융/비금융 분리 및 Tukey 이상치 통제를 적용합니다.';
      stEl.className = 'notice warn';
      stEl.textContent = '기준 기업 대기: 실제 DART 또는 SEC EDGAR 공시를 먼저 조회하세요.';
    }
  }

  function handleRunPeersClick() {
    const btn = document.getElementById('fi712RunBtn');
    const stEl = document.getElementById('fi712Status');
    const outEl = document.getElementById('fi712Output');
    const jsonEl = document.getElementById('fi712PeersJson');
    const sectorEl = document.getElementById('fi712Sector');
    const mcapEl = document.getElementById('fi712TargetMarketCap');
    if (!btn || !stEl || !outEl) return;

    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    const origText = btn.textContent;
    btn.textContent = '피어 벤치마킹 실행 중…';

    try {
      const sector = sectorEl ? sectorEl.value : 'nonfinancial';
      const resolved = window.fi71Global && typeof window.fi71Global.buildActiveContext === 'function'
        ? window.fi71Global.buildActiveContext({ sector })
        : null;
      if (!resolved || !resolved.ok) {
        lastPeerState = null;
        const errs = (resolved && resolved.errors) || ['NO_ACTIVE_VERIFIED_COMPANY'];
        stEl.className = 'notice warn';
        stEl.textContent = '피어 벤치마킹 차단: ' + errs.join(' · ');
        outEl.innerHTML = '<div class="notice warn" role="alert" style="margin-top:6px;">기준 기업 검증 실패: <code>' + escHtml(errs.join(', ')) + '</code></div>';
        return;
      }

      const rawPeers = String((jsonEl && jsonEl.value) || '').trim();
      if (!rawPeers) {
        stEl.className = 'notice warn';
        stEl.textContent = '비교할 검증 공시 피어 JSON 배열을 입력하세요.';
        outEl.innerHTML = '<div class="notice warn" role="alert" style="margin-top:6px;">피어 목록이 비어 있습니다 (<code>EMPTY_PEER_LIST</code>).</div>';
        return;
      }

      let peerList;
      try {
        peerList = JSON.parse(rawPeers);
      } catch (e) {
        stEl.className = 'notice warn';
        stEl.textContent = '피어 JSON 파싱 실패: ' + String(e && e.message || e);
        outEl.innerHTML = '<div class="notice warn" role="alert" style="margin-top:6px;">유효한 JSON 배열을 입력하세요.</div>';
        return;
      }

      const meta = resolved.financial.meta;
      const validAnnual = (resolved.financial.analytics.annual || []).filter((a) => a.ok);
      const latest = validAnnual[validAnnual.length - 1];
      const lm = (latest && latest.metrics) || {};
      const mcapRaw = String((mcapEl && mcapEl.value) || '').trim();
      const marketCap = mcapRaw ? Number(mcapRaw) : null;

      const target = {
        id: meta.cik || meta.code || meta.name,
        name: meta.name,
        ticker: meta.ticker || null,
        cik: meta.cik,
        corpCode: meta.code,
        sourceSystem: meta.sourceSystem,
        sector,
        currency: meta.currency,
        accountingStandard: meta.accountingStandard,
        consolidationBasis: meta.fs,
        fiscalYear: meta.year,
        fiscalEndDate: meta.fiscalEndDate,
        filingProvenance: { rceptNo: meta.rceptNo, form: meta.form, filedDate: meta.filedDate },
        metrics: lm,
        source: meta.source,
        isSample: false,
        marketCap: F(marketCap) ? marketCap : null,
        marketCurrency: meta.currency,
        marketProvenance: {
          source: document.getElementById('fi712MarketSource').value,
          asOfDate: document.getElementById('fi712MarketDate').value,
        },
      };

      const res = benchmarkGlobalPeers(target, peerList);
      if (!res || !res.ok) {
        lastPeerState = null;
        stEl.className = 'notice warn';
        stEl.textContent = '피어 벤치마킹 차단: ' + ((res && (res.message || res.error)) || '비교 불가');
        outEl.innerHTML = '<div class="notice warn" role="alert" style="margin-top:6px;"><code>' + escHtml(res && res.error ? res.error : 'BENCHMARK_FAILED') + '</code></div>';
        return;
      }

      lastPeerState = {
        key: resolved.key,
        result: res,
      };
      window.dispatchEvent(new Event('fi-v712-peers-updated'));

      const perMed = res.multipleStats && res.multipleStats.per && F(res.multipleStats.per.medianClean) ? res.multipleStats.per.medianClean.toFixed(2) + 'x' : '—';
      const pbrMed = res.multipleStats && res.multipleStats.pbr && F(res.multipleStats.pbr.medianClean) ? res.multipleStats.pbr.medianClean.toFixed(2) + 'x' : '—';
      stEl.className = 'notice';
      stEl.textContent = '✓ 글로벌 피어 벤치마킹 완료 (포함 ' + res.includedCount + '개 · 제외 ' + res.excludedCount + '개) — V71.3 보고서 및 V72.0 FI–PI 브리지에 자동 연계됩니다.';
      outEl.innerHTML =
        '<div style="margin-top:8px;padding:10px;border:1px solid var(--bd,#e2e8f0);border-radius:8px;font-size:12px;">' +
        '<div><strong>포함 피어:</strong> ' + escHtml(res.includedCount) + '개 · <strong>제외 피어:</strong> ' + escHtml(res.excludedCount) + '개 · <strong>허용 멀티플:</strong> ' + escHtml(res.allowedMultiples.join(', ')) + '</div>' +
        '<div style="margin-top:4px;"><strong>클린 중앙값:</strong> PER ' + escHtml(perMed) + ' · PBR ' + escHtml(pbrMed) + ' · <strong>임의 평균 목표가:</strong> 금지(null)</div>' +
        '</div>';
    } finally {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = origText;
    }
  }

  function handleResetPeersClick() {
    for (const input of document.querySelectorAll('#fi712GlobalIndustryPanel input, #fi712PeersJson')) input.value = '';
    invalidatePeers();
  }

  // --- 7. Lazy UI Panel Mounted on [data-page="peers"] ---
  function mountPanel() {
    const peersPage = document.querySelector('[data-page="peers"]');
    if (!peersPage) return null;
    let box = document.getElementById('fi712GlobalIndustryPanel');
    if (!box) {
      box = document.createElement('section');
      box.id = 'fi712GlobalIndustryPanel';
      box.className = 'panel';
      box.setAttribute('aria-label', 'V71.2 Global Industry & Peer Analysis');
      box.style.marginTop = '14px';
      box.innerHTML =
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">' +
        '<div><h3 style="margin:0;font-size:15px;">글로벌 산업 · 피어 비교 · V71.2 (DART + SEC Cross-Border)</h3>' +
        '<div id="fi712Context" style="font-size:12px;color:var(--t3,#64748b);margin-top:2px;">회계기준·결산일·명시적 환율·시장 출처·금융/비금융 분리 및 Tukey 이상치 통제를 적용합니다.</div></div>' +
        '<span class="badge">V71.2</span>' +
        '</div>' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px;">' +
        '<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;min-height:44px;">업종<select id="fi712Sector" style="min-height:44px;padding:0 10px;"><option value="nonfinancial">비금융</option><option value="financial">금융업</option></select></label>' +
        '<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;min-height:44px;">기준 시가총액(선택)<input id="fi712TargetMarketCap" type="number" step="any" placeholder="표시통화" style="min-height:38px;width:130px;"></label>' +
        '<label>시가총액 출처<input id="fi712MarketSource" type="text"></label>' +
        '<label>시가총액 기준일<input id="fi712MarketDate" type="date"></label>' +
        '</div>' +
        '<label style="display:block;font-size:12px;margin-top:6px;">사용자 제공 피어 공시 JSON 배열' +
        '<small id="fi712PeerFields" style="display:block;">id, sector, currency, accountingStandard, consolidationBasis, fiscalYear, fiscalEndDate, filingProvenance.rceptNo, metrics 필요</small>' +
        '<textarea id="fi712PeersJson" aria-describedby="fi712PeerFields" rows="3" style="width:100%;margin-top:4px;font-family:monospace;font-size:11px;"></textarea></label>' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">' +
        '<button type="button" id="fi712RunBtn" class="primary" style="min-height:44px;">글로벌 피어 벤치마킹 실행</button>' +
        '<button type="button" id="fi712ResetBtn" style="min-height:44px;">초기화</button>' +
        '</div>' +
        '<div id="fi712Status" class="notice" role="status" style="margin:8px 0 0;">DART/SEC 검증 공시 피어를 기준으로 크로스보더 멀티플·백분위 비교를 실행할 수 있습니다.</div>' +
        '<div id="fi712Output" style="overflow-wrap:anywhere;"></div>';
      peersPage.appendChild(box);
      document.getElementById('fi712RunBtn')?.addEventListener('click', () => { handleRunPeersClick(); });
      document.getElementById('fi712ResetBtn')?.addEventListener('click', () => { handleResetPeersClick(); });
      box.addEventListener('input', invalidatePeers);
    }
    refreshPanelContext();
    return box;
  }

  function bindLifecycle() {
    document.querySelector('.nav-item[data-target="peers"]')?.addEventListener('click', () => mountPanel());
    for (const event of ['fi-global-company-loaded', 'fi-company-changed', 'fi-global-company-blocked']) {
      window.addEventListener(event, invalidatePeers);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindLifecycle);
  } else {
    bindLifecycle();
  }

  window.fi712GlobalIndustry = {
    version: VERSION,
    format: FORMAT,
    normalizeGlobalPeer,
    convertPeerCurrency,
    computePeerMultiplesAndRatios,
    auditPeerComparability,
    summarizeMetricDistribution,
    benchmarkGlobalPeers,
    mountPanel,
    refreshPanelContext,
    getLastPeerState,
  };
})();
