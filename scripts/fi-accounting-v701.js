/* Financial Intelligence V70.1 — Global Accounting Normalization (DART + SEC EDGAR) */
(function () {
  'use strict';

  const VERSION = '70.1.0';
  const FORMAT = 'FI_GLOBAL_NORM_V701';
  const VALID_STANDARDS = new Set(['K-IFRS', 'US-GAAP', 'IFRS']);
  const VALID_FS = new Set(['CFS', 'OFS']);

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function isIsoDate(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  }

  function isIsoTimestamp(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v);
  }

  function parseNumeric(v) {
    if (isFiniteNum(v)) return v;
    if (typeof v !== 'string') return null;
    const cleaned = v.replace(/,/g, '').trim();
    if (!cleaned || cleaned === '-' || cleaned === '—') return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }

  function daysBetween(startIso, endIso) {
    if (!isIsoDate(startIso) || !isIsoDate(endIso)) return null;
    const ms = Date.parse(endIso) - Date.parse(startIso);
    if (!Number.isFinite(ms)) return null;
    return Math.round(ms / 86400000);
  }

  /**
   * Classifies an accounting period strictly from start/end duration days so
   * standalone quarterly facts are never confused with 6M/9M YTD or FY facts.
   */
  function classifyDurationPeriod(startIso, endIso, form, fp) {
    if (!startIso && isIsoDate(endIso)) return { kind: 'INSTANT', days: 0 };
    const d = daysBetween(startIso, endIso);
    if (d === null || d < 0) return { kind: 'UNKNOWN', days: null };
    if (d >= 65 && d <= 115) return { kind: 'Q', days: d };
    if (d >= 165 && d <= 205) return { kind: 'YTD_Q2', days: d };
    if (d >= 255 && d <= 295) return { kind: 'YTD_Q3', days: d };
    if (d >= 300 && d <= 400) return { kind: 'FY', days: d };
    return { kind: 'IRREGULAR', days: d, form: form || null, fp: fp || null };
  }

  /**
   * Normalizes monetary values to single base currency units (unitScale = 1)
   * while preserving rawVal, rawUnit, unitScale, and currency.
   * Never performs implicit FX conversion.
   */
  function normalizeUnitAmount(rawVal, unit, unitScale) {
    const n = parseNumeric(rawVal);
    if (n === null) {
      return { value: null, rawVal: rawVal ?? null, rawUnit: unit || null, unitScale: null, currency: null };
    }
    const scale = isFiniteNum(unitScale) && unitScale > 0 ? unitScale : 1;
    const u = String(unit || '').trim();
    const currency = /^[A-Z]{3}$/.test(u) ? u : null;
    return {
      value: n * scale,
      rawVal: n,
      rawUnit: u || null,
      unitScale: scale,
      currency,
    };
  }

  function matchAccount(rows, sjDivs, patterns, excludePatterns) {
    if (!Array.isArray(rows)) return null;
    const divs = Array.isArray(sjDivs) ? new Set(sjDivs) : null;
    for (let p = 0; p < patterns.length; p++) {
      const re = patterns[p];
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        if (!r || typeof r !== 'object') continue;
        if (divs && r.sj_div && !divs.has(String(r.sj_div).toUpperCase())) continue;
        const nm = String(r.account_nm || r.account_id || '').trim();
        if (!nm) continue;
        if (excludePatterns && excludePatterns.some((ex) => ex.test(nm))) continue;
        if (re.test(nm)) {
          const val = parseNumeric(r.thstrm_amount);
          if (val !== null) return { val, row: r };
        }
      }
    }
    return null;
  }

  function evaluateBalanceSheetIdentity(assets, liab, equityTotal, equityParent, equityNci) {
    const flags = [];
    let bsGap = null;
    let bsBalanced = null;
    if (isFiniteNum(assets) && isFiniteNum(liab) && isFiniteNum(equityTotal)) {
      bsGap = assets - (liab + equityTotal);
      const tol = Math.max(1, Math.abs(assets) * 1e-6);
      bsBalanced = Math.abs(bsGap) <= tol;
      if (!bsBalanced) flags.push('BS_IDENTITY_DISCREPANCY');
    }

    let equitySplitGap = null;
    let equitySplitBalanced = null;
    if (isFiniteNum(equityTotal) && isFiniteNum(equityParent) && isFiniteNum(equityNci)) {
      equitySplitGap = equityTotal - (equityParent + equityNci);
      const tolEq = Math.max(1, Math.abs(equityTotal) * 1e-6);
      equitySplitBalanced = Math.abs(equitySplitGap) <= tolEq;
      if (!equitySplitBalanced) flags.push('EQUITY_NCI_SPLIT_DISCREPANCY');
    }

    return { bsBalanced, bsGap, equitySplitBalanced, equitySplitGap, flags };
  }

  /**
   * Normalizes DART (K-IFRS) financial statement rows into the V70.1 Global Canonical Schema.
   * Explicitly separates Parent Equity vs NCI vs Total Equity, Actual Ending vs Weighted Shares,
   * and Cash CAPEX vs Non-Cash CAPEX. Zero imputation on missing values.
   */
  function normalizeDartStatement(rows, meta) {
    const m = meta || {};
    const year = typeof m.fiscalYear === 'string' && /^\d+$/.test(m.fiscalYear.trim())
      ? Number(m.fiscalYear) : m.fiscalYear;
    const scale = isFiniteNum(m.unitScale) && m.unitScale > 0
      ? m.unitScale
      : (isFiniteNum(m.unitMultiplier) && m.unitMultiplier > 0 ? m.unitMultiplier : 1);
    const currency = typeof m.currency === 'string' && /^[A-Z]{3}$/.test(m.currency.trim().toUpperCase())
      ? m.currency.trim().toUpperCase()
      : null;
    const accountingStandard = VALID_STANDARDS.has(String(m.accountingStandard || '').toUpperCase())
      ? String(m.accountingStandard).toUpperCase()
      : null;
    const fs = VALID_FS.has(String(m.fs || '').toUpperCase()) ? String(m.fs).toUpperCase() : null;

    const pick = (divs, pats, ex) => {
      const hit = matchAccount(rows, divs, pats, ex);
      return hit ? hit.val * scale : null;
    };

    const rev = pick(['IS', 'CIS'], [/^매출액$/, /^수익\(매출액\)$/, /영업수익/, /매출액/], [/원가/, /총이익/]);
    const op = pick(['IS', 'CIS'], [/^영업이익$/, /영업이익\(손실\)/, /영업이익/], [/률|비율/]);
    const net = pick(['IS', 'CIS'], [/^당기순이익$/, /^당기순이익\(손실\)$/, /^연결당기순이익/], [/지배/, /비지배/, /주당/]);
    const netParent = pick(['IS', 'CIS'], [/지배기업.*소유주.*당기순이익/, /지배기업.*귀속.*순이익/, /지배기업소유주순이익/]);
    const netNci = pick(['IS', 'CIS'], [/비지배지분.*순이익/, /비지배지분순이익/]);

    const assets = pick(['BS'], [/^자산총계$/]);
    const liab = pick(['BS'], [/^부채총계$/]);
    const equityTotal = pick(['BS'], [/^자본총계$/]);
    const equityParent = pick(['BS'], [/지배기업.*소유주.*자본/, /지배기업소유주지분/, /지배주주지분/]);
    const equityNci = pick(['BS'], [/^비지배지분$/, /비지배지분자본/]);

    const ocf = pick(['CF'], [/영업활동.*현금흐름/, /영업활동으로 인한 현금흐름/]);
    const capexRaw = pick(['CF'], [/유형자산의\s*취득/, /유형자산\s*취득/], [/처분/]);
    // Cash CAPEX stored as positive cash outflow magnitude for consistent FCF = OCF - CAPEX
    const capexCash = capexRaw !== null ? Math.abs(capexRaw) : null;
    const capexNonCash = isFiniteNum(m.capexNonCash) ? Math.abs(m.capexNonCash * scale) : null;
    const fcfCash = (isFiniteNum(ocf) && isFiniteNum(capexCash)) ? ocf - capexCash : null;

    const sharesActualEnding = isFiniteNum(m.sharesActualEnding) && m.sharesActualEnding > 0 ? m.sharesActualEnding : null;
    const sharesWeightedBasic = isFiniteNum(m.sharesWeightedBasic) && m.sharesWeightedBasic > 0 ? m.sharesWeightedBasic : null;
    const sharesWeightedDiluted = isFiniteNum(m.sharesWeightedDiluted) && m.sharesWeightedDiluted > 0 ? m.sharesWeightedDiluted : null;

    const periodInfo = classifyDurationPeriod(m.fiscalStartDate, m.fiscalEndDate, m.form, m.fp);
    const identity = evaluateBalanceSheetIdentity(assets, liab, equityTotal, equityParent, equityNci);
    const flags = identity.flags.slice();
    if (!accountingStandard) flags.push('ACCOUNTING_STANDARD_UNSPECIFIED');
    if (!fs) flags.push('CONSOLIDATION_BASIS_UNSPECIFIED');
    if (!currency) flags.push('CURRENCY_UNSPECIFIED');

    return {
      ok: true,
      format: FORMAT,
      version: VERSION,
      sourceSystem: 'DART',
      entity: {
        name: m.name || null,
        corpCode: m.corpCode || null,
        ticker: m.ticker || null,
      },
      period: {
        fiscalYear: validFiscalYear(year) ? year : null,
        fp: m.fp || (periodInfo.kind === 'FY' ? 'FY' : null),
        periodKind: m.periodKind || periodInfo.kind,
        durationDays: periodInfo.days,
        fiscalStartDate: isIsoDate(m.fiscalStartDate) ? m.fiscalStartDate : null,
        fiscalEndDate: isIsoDate(m.fiscalEndDate) ? m.fiscalEndDate : null,
      },
      filing: {
        rceptNo: m.rceptNo || null,
        form: m.form || null,
        isAmendment: Boolean(m.isAmendment),
        filedDate: isIsoDate(m.filedDate) ? m.filedDate : null,
        acceptanceDateTime: isIsoTimestamp(m.acceptanceDateTime) ? m.acceptanceDateTime : null,
      },
      basis: {
        currency,
        baseUnit: '1',
        originalUnitScale: scale,
        accountingStandard,
        consolidationBasis: fs,
      },
      metrics: {
        rev,
        op,
        net,
        netParent,
        netNci,
        assets,
        liab,
        equityTotal,
        equityParent,
        equityNci,
        ocf,
        capexCash,
        capexNonCash,
        fcfCash,
      },
      shares: {
        actualEnding: sharesActualEnding,
        weightedBasic: sharesWeightedBasic,
        weightedDiluted: sharesWeightedDiluted,
      },
      identity,
      flags,
    };
  }

  /**
   * Normalizes SEC EDGAR Company Facts + Submissions into the exact same V70.1 Global
   * Canonical Schema with acceptance-timestamp point-in-time enforcement, strict
   * period consistency, Equity/NCI separation, Actual vs Weighted Shares, and Cash CAPEX.
   */
  function normalizeSecStatement(factsJson, submissionsJson, opts) {
    if (!window.fi70Sec) {
      return { ok: false, error: 'FI70_SEC_ENGINE_UNAVAILABLE' };
    }
    const options = opts || {};
    const factsCik = factsJson ? window.fi70Sec.padCik10(factsJson.cik) : null;
    const subCik = submissionsJson ? window.fi70Sec.padCik10(submissionsJson.cik) : null;
    if (submissionsJson && (!factsCik || !subCik || factsCik !== subCik)) {
      return {
        ok: false,
        error: 'ISSUER_CIK_MISMATCH',
        factsCik,
        submissionsCik: subCik,
        metrics: null,
        flags: ['ISSUER_CIK_MISMATCH'],
      };
    }

    const subParsed = submissionsJson ? window.fi70Sec.parseSubmissions(submissionsJson, {
      asOfDate: options.asOfDate,
      asOfTimestamp: options.asOfTimestamp,
    }) : null;

    const acceptanceMap = {};
    if (subParsed && subParsed.ok && Array.isArray(subParsed.filings)) {
      for (let i = 0; i < subParsed.filings.length; i++) {
        const f = subParsed.filings[i];
        if (f.accessionNumber && f.acceptanceDateTime) {
          acceptanceMap[f.accessionNumber] = f.acceptanceDateTime;
        }
      }
    }

    let effectiveOpts = { ...options, acceptanceMap };
    if (submissionsJson && !options.fiscalEndDate && options.autoSelectCoherentPeriod !== false && typeof window.fi70Sec.resolveCoherentFiscalPeriod === 'function') {
      const coherent = window.fi70Sec.resolveCoherentFiscalPeriod(factsJson, submissionsJson, effectiveOpts);
      if (coherent && coherent.ok && coherent.fiscalEndDate) {
        effectiveOpts = {
          ...effectiveOpts,
          fiscalEndDate: coherent.fiscalEndDate,
          forms: options.forms || coherent.forms,
          fy: options.fy !== undefined ? options.fy : coherent.fiscalYear,
        };
      }
    }

    const parsed = window.fi70Sec.parseCompanyFacts(factsJson, effectiveOpts);
    if (!parsed || !parsed.ok) return { ok: false, error: parsed ? parsed.error : 'PARSE_FAILED' };

    const m = parsed.metrics;
    const sf = parsed.selectedFacts || {};
    const flags = [];

    // Fail-closed validation on mixed fiscal end dates across primary facts
    const endDates = new Set();
    const checkKeys = ['rev', 'op', 'net', 'assets', 'liab', 'equityParent', 'equityTotal', 'ocf'];
    for (let i = 0; i < checkKeys.length; i++) {
      const f = sf[checkKeys[i]];
      if (f && f.end) endDates.add(f.end);
    }
    if (endDates.size > 1) {
      return {
        ok: false,
        error: 'MIXED_FISCAL_END_DATES',
        mixedEndDates: Array.from(endDates).sort(),
        metrics: null,
        flags: ['MIXED_FISCAL_END_DATES'],
      };
    }

    const equityParent = isFiniteNum(m.equityParent) ? m.equityParent : null;
    const equityNci = isFiniteNum(m.equityNci) ? m.equityNci : null;
    let equityTotal = isFiniteNum(m.equityTotal) ? m.equityTotal : null;
    let nciStatus = 'UNKNOWN_NOT_REPORTED';
    let impliedNciGap = null;

    if (equityTotal !== null) {
      nciStatus = equityNci !== null ? 'EXPLICIT_REPORTED' : 'TOTAL_EQUITY_EXPLICIT';
    } else if (equityParent !== null && equityNci !== null) {
      equityTotal = equityParent + equityNci;
      nciStatus = 'EXPLICIT_PARENT_PLUS_NCI';
    } else if (equityParent !== null && equityNci === null) {
      // Do NOT silently equate equityTotal = equityParent if BS does not reconcile!
      if (isFiniteNum(m.assets) && isFiniteNum(m.liab)) {
        const gap = m.assets - m.liab - equityParent;
        const tol = Math.max(1, Math.abs(m.assets) * 1e-6);
        if (Math.abs(gap) <= tol) {
          equityTotal = equityParent;
          nciStatus = 'IMPLICIT_ZERO_BS_RECONCILED';
        } else {
          equityTotal = null;
          impliedNciGap = gap;
          nciStatus = 'UNKNOWN_NCI_UNRECONCILED';
          flags.push('UNKNOWN_NCI_UNRECONCILED');
        }
      } else {
        equityTotal = null;
        nciStatus = 'UNKNOWN_NOT_REPORTED';
        flags.push('UNKNOWN_NCI_NOT_REPORTED');
      }
    }

    const capexCash = isFiniteNum(m.capex) ? Math.abs(m.capex) : null;
    const capexNonCash = isFiniteNum(m.capexNonCash) ? Math.abs(m.capexNonCash) : null;
    const fcfCash = (isFiniteNum(m.ocf) && isFiniteNum(capexCash)) ? m.ocf - capexCash : null;

    const durationFact = sf.rev || sf.net || sf.ocf || null;
    const startIso = durationFact ? durationFact.start : null;
    const endIso = parsed.fiscalEndDate || (durationFact ? durationFact.end : null);
    const periodInfo = classifyDurationPeriod(startIso, endIso, parsed.form, parsed.fiscalPeriod);

    const identity = evaluateBalanceSheetIdentity(m.assets, m.liab, equityTotal, equityParent, equityNci);
    if (nciStatus === 'UNKNOWN_NCI_UNRECONCILED') {
      identity.bsBalanced = false;
      identity.impliedNciGap = impliedNciGap;
    }
    identity.nciStatus = nciStatus;
    flags.push.apply(flags, identity.flags);
    if (parsed.provenance.amendmentApplied) flags.push('AMENDMENT_SUPERSEDED_ORIGINAL');

    const primaryAccn = parsed.accessionNumber;
    const primaryFact = sf.rev || sf.assets || sf.net || null;
    const primaryAcceptance = (primaryAccn && acceptanceMap[primaryAccn]) ||
      (primaryFact && primaryFact.acceptanceDateTime) ||
      null;
    const acceptanceDateTimeSource = (primaryAccn && acceptanceMap[primaryAccn])
      ? 'submissions_recent'
      : ((primaryFact && primaryFact.acceptanceDateTimeSource) || (parsed.filedDate ? 'filed_date_fallback' : 'unavailable'));
    if (options.asOfTimestamp && parsed.provenance.acceptanceTimestampFallbackCount > 0) {
      flags.push('ACCEPTANCE_TIMESTAMP_FALLBACK');
    }

    return {
      ok: true,
      format: FORMAT,
      version: VERSION,
      sourceSystem: 'SEC_EDGAR',
      entity: {
        name: parsed.entityName || (subParsed && subParsed.entityName) || null,
        cik: parsed.cik,
        ticker: (subParsed && subParsed.tickers && subParsed.tickers[0]) || options.ticker || null,
      },
      period: {
        fiscalYear: parsed.fiscalYear,
        fp: parsed.fiscalPeriod,
        periodKind: periodInfo.kind,
        durationDays: periodInfo.days,
        fiscalStartDate: startIso,
        fiscalEndDate: endIso,
      },
      filing: {
        rceptNo: primaryAccn,
        form: parsed.form,
        isAmendment: Boolean(parsed.provenance.amendmentApplied),
        filedDate: parsed.filedDate,
        acceptanceDateTime: primaryAcceptance,
        acceptanceDateTimeSource,
        supersededFilings: parsed.provenance.supersededFilings || [],
      },
      basis: {
        currency: parsed.currency,
        baseUnit: '1',
        originalUnitScale: 1,
        accountingStandard: parsed.accountingStandard,
        consolidationBasis: 'CFS', // SEC 10-K/10-Q primary statements are consolidated
      },
      metrics: {
        rev: m.rev,
        op: m.op,
        net: m.net,
        netParent: isFiniteNum(m.net) ? m.net : null,
        netNci: null,
        assets: m.assets,
        liab: m.liab,
        equityTotal,
        equityParent,
        equityNci,
        ocf: m.ocf,
        capexCash,
        capexNonCash,
        fcfCash,
      },
      shares: {
        actualEnding: isFiniteNum(m.sharesActualEnding) ? m.sharesActualEnding : null,
        weightedBasic: isFiniteNum(m.sharesWeightedBasic) ? m.sharesWeightedBasic : null,
        weightedDiluted: isFiniteNum(m.sharesWeightedDiluted) ? m.sharesWeightedDiluted : null,
      },
      identity,
      flags,
      provenance: parsed.provenance,
    };
  }

  function validFiscalYear(year) {
    return Number.isSafeInteger(year) && year > 0;
  }

  function checkFlowBasisPair(a, b, label) {
    const reasons = [];
    if (!a || !b || !a.ok || !b.ok) return ['INVALID_STATEMENT'];
    if (!a.basis.currency || a.basis.currency !== b.basis.currency) {
      reasons.push(`CURRENCY_MISMATCH_${label}`);
    }
    if (!a.basis.accountingStandard || a.basis.accountingStandard !== b.basis.accountingStandard) {
      reasons.push(`ACCOUNTING_STANDARD_MISMATCH_${label}`);
    }
    if (a.basis.consolidationBasis && b.basis.consolidationBasis && a.basis.consolidationBasis !== b.basis.consolidationBasis) {
      reasons.push(`CONSOLIDATION_MISMATCH_${label}`);
    }
    return reasons;
  }

  /**
   * Derives standalone quarterly flow metrics from YTD minus prior YTD (or FY minus 9M YTD).
   * Enforces identical fiscalYear, fiscalStartDate, currency, accountingStandard, and consolidationBasis.
   */
  function computeQuarterlyFromYtd(ytdCurrent, priorPeriod) {
    const reasons = checkFlowBasisPair(ytdCurrent, priorPeriod, 'Q_YTD');
    const curKind = ytdCurrent && ytdCurrent.period ? ytdCurrent.period.periodKind : null;
    const prevKind = priorPeriod && priorPeriod.period ? priorPeriod.period.periodKind : null;
    const validAlignment =
      (curKind === 'YTD_Q2' && prevKind === 'Q') ||
      (curKind === 'YTD_Q3' && prevKind === 'YTD_Q2') ||
      (curKind === 'FY' && prevKind === 'YTD_Q3');
    if (!validAlignment) {
      reasons.push(`INVALID_Q_YTD_ALIGNMENT(${curKind || 'NONE'} - ${prevKind || 'NONE'})`);
    }
    if (![ytdCurrent, priorPeriod].every(s => validFiscalYear(s.period.fiscalYear))) {
      reasons.push('MISSING_FISCAL_YEAR');
    } else if (ytdCurrent.period.fiscalYear !== priorPeriod.period.fiscalYear) {
      reasons.push('FISCAL_YEAR_MISMATCH');
    }
    if (ytdCurrent.period.fiscalStartDate && priorPeriod.period.fiscalStartDate &&
        ytdCurrent.period.fiscalStartDate !== priorPeriod.period.fiscalStartDate) {
      reasons.push('FISCAL_START_DATE_MISMATCH');
    }
    const gap = daysBetween(priorPeriod.period.fiscalEndDate, ytdCurrent.period.fiscalEndDate);
    if (gap === null || gap < 65 || gap > 115) {
      reasons.push('NON_QUARTERLY_INTERVAL');
    }
    if (reasons.length) return { ok: false, reasons, metrics: null };

    const flowKeys = ['rev', 'op', 'net', 'ocf', 'capexCash'];
    const metrics = {};
    for (let i = 0; i < flowKeys.length; i++) {
      const k = flowKeys[i];
      const vCur = ytdCurrent.metrics[k];
      const vPrev = priorPeriod.metrics[k];
      metrics[k] = (isFiniteNum(vCur) && isFiniteNum(vPrev)) ? vCur - vPrev : null;
    }
    metrics.fcfCash = (isFiniteNum(metrics.ocf) && isFiniteNum(metrics.capexCash))
      ? metrics.ocf - metrics.capexCash
      : null;

    return {
      ok: true,
      periodKind: 'Q_DERIVED',
      fiscalYear: ytdCurrent.period.fiscalYear,
      derivedStartDateAfter: priorPeriod.period.fiscalEndDate,
      fiscalEndDate: ytdCurrent.period.fiscalEndDate,
      durationDays: gap,
      basis: { ...ytdCurrent.basis },
      metrics,
    };
  }

  /**
   * Computes Trailing Twelve Months (TTM) = FY_prior + YTD_current - YTD_prior.
   * Enforces exact basis alignment and consecutive fiscal years (FY_prior + 1 == YTD_current).
   */
  function computeTtm(fyPrior, ytdCurrent, ytdPrior) {
    const reasons = []
      .concat(checkFlowBasisPair(fyPrior, ytdCurrent, 'FY_YTD'))
      .concat(checkFlowBasisPair(ytdCurrent, ytdPrior, 'YTD_YTD'));

    if (fyPrior.period.periodKind !== 'FY') reasons.push('PRIOR_NOT_FULL_YEAR');
    const validYtdKinds = new Set(['Q', 'YTD_Q2', 'YTD_Q3']);
    if (!validYtdKinds.has(ytdCurrent.period.periodKind) || ytdCurrent.period.periodKind !== ytdPrior.period.periodKind) {
      reasons.push('YTD_PERIOD_KIND_MISMATCH');
    }
    if (![fyPrior, ytdCurrent, ytdPrior].every(s => validFiscalYear(s.period.fiscalYear))) {
      reasons.push('MISSING_FISCAL_YEAR');
    } else {
      if (ytdCurrent.period.fiscalYear !== fyPrior.period.fiscalYear + 1) reasons.push('NON_CONSECUTIVE_FISCAL_YEAR');
      if (ytdPrior.period.fiscalYear !== fyPrior.period.fiscalYear) reasons.push('YTD_PRIOR_FISCAL_YEAR_MISMATCH');
    }
    const yoyGap = daysBetween(ytdPrior.period.fiscalEndDate, ytdCurrent.period.fiscalEndDate);
    if (yoyGap === null || yoyGap < 350 || yoyGap > 380) {
      reasons.push('YTD_ALIGNMENT_MISMATCH');
    }

    if (reasons.length) return { ok: false, reasons, metrics: null };

    const flowKeys = ['rev', 'op', 'net', 'ocf', 'capexCash'];
    const metrics = {};
    for (let i = 0; i < flowKeys.length; i++) {
      const k = flowKeys[i];
      const vFy = fyPrior.metrics[k];
      const vCur = ytdCurrent.metrics[k];
      const vPr = ytdPrior.metrics[k];
      metrics[k] = (isFiniteNum(vFy) && isFiniteNum(vCur) && isFiniteNum(vPr))
        ? vFy + vCur - vPr
        : null;
    }
    metrics.fcfCash = (isFiniteNum(metrics.ocf) && isFiniteNum(metrics.capexCash))
      ? metrics.ocf - metrics.capexCash
      : null;

    return {
      ok: true,
      periodKind: 'TTM',
      fiscalEndDate: ytdCurrent.period.fiscalEndDate,
      basis: { ...ytdCurrent.basis },
      components: {
        fyPrior: fyPrior.filing.rceptNo,
        ytdCurrent: ytdCurrent.filing.rceptNo,
        ytdPrior: ytdPrior.filing.rceptNo,
      },
      metrics,
    };
  }

  /**
   * Cross-filing comparability audit between two normalized statements (e.g., DART vs SEC).
   * Explicitly highlights currency, accounting standard, consolidation basis, and fiscal-end differences.
   */
  function checkCrossFilingConsistency(normA, normB) {
    const diffs = [];
    if (!normA || !normB || !normA.ok || !normB.ok) {
      return { comparable: false, diffs: ['INVALID_STATEMENT_INPUT'] };
    }
    if (![normA, normB].every(s => validFiscalYear(s.period.fiscalYear))) {
      diffs.push('MISSING_FISCAL_YEAR');
    }
    if (normA.basis.currency !== normB.basis.currency) {
      diffs.push(`CURRENCY_DIFF(${normA.basis.currency || 'NONE'} vs ${normB.basis.currency || 'NONE'})`);
    }
    if (normA.basis.accountingStandard !== normB.basis.accountingStandard) {
      diffs.push(`STANDARD_DIFF(${normA.basis.accountingStandard || 'NONE'} vs ${normB.basis.accountingStandard || 'NONE'})`);
    }
    if (normA.basis.consolidationBasis !== normB.basis.consolidationBasis) {
      diffs.push(`CONSOLIDATION_DIFF(${normA.basis.consolidationBasis || 'NONE'} vs ${normB.basis.consolidationBasis || 'NONE'})`);
    }
    const endGap = daysBetween(normA.period.fiscalEndDate, normB.period.fiscalEndDate);
    if (endGap !== null && Math.abs(endGap) > 95) {
      diffs.push(`FISCAL_END_GAP(${Math.abs(endGap)}d)`);
    }
    return {
      comparable: diffs.length === 0,
      diffs,
      fiscalEndGapDays: endGap !== null ? Math.abs(endGap) : null,
    };
  }

  window.fi701Norm = {
    version: VERSION,
    format: FORMAT,
    classifyDurationPeriod,
    normalizeUnitAmount,
    normalizeDartStatement,
    normalizeSecStatement,
    computeQuarterlyFromYtd,
    computeTtm,
    checkCrossFilingConsistency,
  };
})();
