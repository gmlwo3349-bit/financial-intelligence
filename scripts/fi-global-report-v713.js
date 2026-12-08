/* Financial Intelligence V71.3 — Global Research Report (V71.0 Financial + V71.1 Valuation + V71.2 Peer Benchmarking) */
(function () {
  'use strict';

  const VERSION = '71.3.0';
  const FORMAT = 'FI_GLOBAL_REPORT_V713';

  function F(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function isIsoDate(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  }

  function daysBetween(startIso, endIso) {
    if (!isIsoDate(startIso) || !isIsoDate(endIso)) return null;
    const ms = Date.parse(endIso) - Date.parse(startIso);
    return Number.isFinite(ms) ? Math.round(ms / 86400000) : null;
  }

  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtNum(v, d) {
    if (!F(v)) return '—';
    const dec = Number.isInteger(d) ? d : 2;
    return v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }

  function fmtMoney(v, cur) {
    if (!F(v)) return '—';
    const abs = Math.abs(v);
    const c = cur || '';
    if (c === 'KRW' && abs >= 1e8) return (v / 1e8).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + '억원 (KRW)';
    if (abs >= 1e9) return (v / 1e9).toFixed(2) + 'B ' + c;
    if (abs >= 1e6) return (v / 1e6).toFixed(2) + 'M ' + c;
    return v.toLocaleString('en-US', { maximumFractionDigits: 2 }) + (c ? ' ' + c : '');
  }

  async function sha256Hex(text) {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    return null;
  }

  // --- 1. Strict Pre-Generation Validation Gate (Stale, Incomplete, Mismatched, Sample-Contaminated) ---
  function validateReportContext(ctx, opts) {
    const options = opts || {};
    const errors = [];
    const warnings = [];
    if (!ctx || typeof ctx !== 'object') {
      return { ok: false, errors: ['INVALID_REPORT_CONTEXT'], warnings };
    }

    // Anti-sample contamination
    const finMeta = (ctx.financial && ctx.financial.meta) || {};
    const srcConcat = [ctx.source, finMeta.source, finMeta.name, ctx.entityName].filter(Boolean).join(' ');
    if (
      ctx.isSample === true ||
      finMeta.isSample === true ||
      (/가상 데이터|가상 제조기업/.test(srcConcat) && options.allowSyntheticTest !== true)
    ) {
      errors.push('SAMPLE_DATA_CONTAMINATION_BLOCKED');
    }

    // Mandatory financial provenance completeness
    const fin = ctx.financial;
    const finAnalytics = fin && fin.analytics;
    if (!fin || !fin.meta || !finAnalytics || !finAnalytics.ok || !Array.isArray(finAnalytics.annual) || !finAnalytics.annual.length) {
      errors.push('INCOMPLETE_FINANCIAL_SECTION');
    } else {
      if (!String(finMeta.name || '').trim()) errors.push('MISSING_ENTITY_NAME');
      if (!/^[A-Z]{3}$/.test(String(finMeta.currency || '').trim().toUpperCase())) errors.push('MISSING_NATIVE_CURRENCY');
      if (!String(finMeta.accountingStandard || '').trim()) errors.push('MISSING_ACCOUNTING_STANDARD');
      if (!isIsoDate(finMeta.fiscalEndDate)) errors.push('MISSING_FISCAL_END_DATE');
      if (!String(finMeta.rceptNo || '').trim()) errors.push('MISSING_FILING_RECEIPT');
      if (!isIsoDate(finMeta.filedDate)) errors.push('MISSING_FILED_DATE');
    }

    // Reference date & staleness check
    const refIso = isIsoDate(options.referenceDate)
      ? options.referenceDate
      : new Date().toISOString().slice(0, 10);
    const maxFilingAgeDays = Number.isInteger(options.maxFilingAgeDays) && options.maxFilingAgeDays > 0
      ? options.maxFilingAgeDays
      : 548;
    const maxMarketAgeDays = Number.isInteger(options.maxMarketAgeDays) && options.maxMarketAgeDays > 0
      ? options.maxMarketAgeDays
      : 90;

    let filingAgeDays = null;
    if (isIsoDate(finMeta.filedDate)) {
      filingAgeDays = daysBetween(finMeta.filedDate, refIso);
      if (filingAgeDays !== null && filingAgeDays < -2) {
        errors.push('FUTURE_FILING_DATE');
      } else if (filingAgeDays !== null && filingAgeDays > maxFilingAgeDays) {
        if (options.allowStaleWithDisclosure === true) {
          warnings.push('STALE_FILING_DISCLOSURE(' + filingAgeDays + 'd)');
        } else {
          errors.push('STALE_FILING_BLOCKED(' + filingAgeDays + 'd > ' + maxFilingAgeDays + 'd)');
        }
      }
    }

    // Cross-section consistency: V71.1 Valuation
    const finCur = String(finMeta.currency || '').trim().toUpperCase();
    const val = ctx.valuation || null;
    if (options.requireValuation === true && (!val || typeof val !== 'object')) {
      errors.push('INCOMPLETE_VALUATION_SECTION');
    }
    if (val && typeof val === 'object') {
      const valModels = ['fcff', 'fcfe', 'apv', 'eva', 'ri', 'reverseDcf', 'monteCarlo'];
      let validModelCount = 0;
      for (let i = 0; i < valModels.length; i++) {
        const m = val[valModels[i]];
        if (!m) continue;
        if (!m.ok) continue;
        validModelCount++;
        const mCur = String(m.currency || '').trim().toUpperCase();
        if (finCur && mCur && mCur !== finCur) {
          errors.push('CROSS_SECTION_CURRENCY_MISMATCH(' + valModels[i] + ':' + mCur + ' vs ' + finCur + ')');
        }
        if (m.marketProvenance && isIsoDate(m.marketProvenance.asOfDate)) {
          const mAge = daysBetween(m.marketProvenance.asOfDate, refIso);
          if (mAge !== null && mAge > maxMarketAgeDays) {
            if (options.allowStaleWithDisclosure === true) {
              warnings.push('STALE_MARKET_DATA_DISCLOSURE(' + mAge + 'd)');
            } else {
              errors.push('STALE_MARKET_DATA_BLOCKED(' + mAge + 'd > ' + maxMarketAgeDays + 'd)');
            }
          }
        }
      }
      if (options.requireValuation === true && validModelCount === 0) {
        errors.push('NO_VALID_VALUATION_MODEL');
      }
    }

    // Cross-section consistency: V71.2 Peer Benchmark
    const peers = ctx.peers || null;
    if (options.requirePeers === true && (!peers || !peers.ok)) {
      errors.push('INCOMPLETE_PEER_SECTION');
    }
    if (peers && peers.ok && peers.target) {
      const pCur = String(peers.target.currency || '').trim().toUpperCase();
      if (finCur && pCur && pCur !== finCur) {
        errors.push('CROSS_SECTION_PEER_CURRENCY_MISMATCH(' + pCur + ' vs ' + finCur + ')');
      }
      const finId = String(finMeta.cik || finMeta.code || '').trim();
      const peerTargetId = String(peers.target.id || '').trim();
      if (finId && peerTargetId && finId !== peerTargetId) {
        errors.push('CROSS_SECTION_ENTITY_MISMATCH(' + peerTargetId + ' vs ' + finId + ')');
      }
    }

    return {
      ok: errors.length === 0,
      errors,
      warnings,
      referenceDate: refIso,
      filingAgeDays,
    };
  }

  // --- 2. Earnings Quality Diagnostics (Strictly from Verified Facts, No Imputation) ---
  function computeEarningsQuality(finAnalytics, sector) {
    const valid = (finAnalytics && Array.isArray(finAnalytics.annual) ? finAnalytics.annual : []).filter((a) => a.ok);
    const latest = valid[valid.length - 1] || null;
    const prior = valid.length >= 2 ? valid[valid.length - 2] : null;
    if (!latest || !latest.metrics) {
      return { available: false, cashConversionPct: null, accrualRatioPct: null, fcfConversionPct: null, flags: ['INSUFFICIENT_DATA'] };
    }
    const m = latest.metrics;
    const comparablePrior = prior && prior.year === latest.year - 1 && prior.currency === latest.currency &&
      prior.accountingStandard === latest.accountingStandard && prior.consolidationBasis === latest.consolidationBasis;
    const avgAssets = comparablePrior && prior.metrics && F(prior.metrics.assets) && F(m.assets)
      ? (m.assets + prior.metrics.assets) / 2
      : (F(m.assets) ? m.assets : null);

    const cashConversionPct = F(m.ocf) && F(m.net) && m.net > 0 ? (m.ocf / m.net) * 100 : null;
    const accrualRatioPct = F(m.net) && F(m.ocf) && F(avgAssets) && avgAssets > 0
      ? ((m.net - m.ocf) / avgAssets) * 100
      : null;
    const fcfConversionPct = sector === 'financial'
      ? null
      : (F(m.fcfCash) && F(m.net) && m.net > 0 ? (m.fcfCash / m.net) * 100 : null);

    const flags = [];
    if (F(m.ocf) && m.ocf < 0) flags.push('NEGATIVE_OPERATING_CASH_FLOW');
    if (F(m.net) && m.net > 0 && F(m.ocf) && m.ocf < m.net) flags.push('EARNINGS_EXCEED_OCF');
    if (F(accrualRatioPct) && Math.abs(accrualRatioPct) > 10) flags.push('ELEVATED_ACCRUAL_RATIO');
    if (latest.bsBalanced === false) flags.push('BS_IDENTITY_DISCREPANCY');
    if (latest.nciStatus === 'UNKNOWN_NCI_UNRECONCILED') flags.push('UNRECONCILED_NCI');

    return {
      available: true,
      fiscalYear: latest.year,
      currency: latest.currency,
      cashConversionPct,
      accrualRatioPct,
      fcfConversionPct,
      bsBalanced: latest.bsBalanced,
      nciStatus: latest.nciStatus || null,
      flags,
    };
  }

  // --- 3. Accounting Differences & Evidence-Linked Risks ---
  function extractAccountingDifferences(finMeta, peers) {
    const diffs = [];
    if (!peers || !peers.ok) return diffs;
    const list = Array.isArray(peers.includedPeers) ? peers.includedPeers : [];
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const w = (p.comparability && p.comparability.warnings) || [];
      for (let j = 0; j < w.length; j++) {
        if (w[j].startsWith('CROSS_STANDARD_DISCLOSURE') || w[j].startsWith('FISCAL_END_OFFSET')) {
          diffs.push({
            peerId: p.peer.id,
            peerName: p.peer.name,
            peerStandard: p.peer.accountingStandard,
            targetStandard: finMeta.accountingStandard,
            peerCurrency: p.peer.currency,
            fxApplied: p.fxApplied || null,
            note: w[j],
          });
        }
      }
    }
    return diffs;
  }

  function buildEvidenceLinkedRisks(earningsQuality, val, peers, accountingDifferences, validationWarnings) {
    const risks = [];
    const add = (category, severity, code, detail, evidence) => {
      risks.push({ category, severity, code, detail, evidence });
    };

    for (let i = 0; i < (validationWarnings || []).length; i++) {
      add('DATA_FRESHNESS', 'WARN', validationWarnings[i], '데이터 최신성 또는 기준 차이를 확인하세요.', 'Pre-generation gate');
    }
    if (earningsQuality && Array.isArray(earningsQuality.flags)) {
      for (let i = 0; i < earningsQuality.flags.length; i++) {
        const fl = earningsQuality.flags[i];
        add('EARNINGS_QUALITY', fl === 'BS_IDENTITY_DISCREPANCY' ? 'HIGH' : 'MEDIUM', fl, '공시 원자료 기반 이익의 질 신호 감지(확정적 판단 아님).', 'V71.0 verified financials');
      }
    }
    if (val && val.fcff && val.fcff.ok && F(val.fcff.tvWeightPct) && val.fcff.tvWeightPct > 75) {
      add('VALUATION_SENSITIVITY', 'MEDIUM', 'HIGH_TERMINAL_VALUE_WEIGHT', '영구가치 비중이 ' + val.fcff.tvWeightPct.toFixed(1) + '%로 WACC·영구성장률 가정에 민감합니다.', 'V71.1 FCFF DCF');
    }
    if (val && val.monteCarlo && val.monteCarlo.ok && F(val.monteCarlo.invalidRatePct) && val.monteCarlo.invalidRatePct > 10) {
      add('MODEL_UNCERTAINTY', 'MEDIUM', 'ELEVATED_MC_INVALID_DRAWS', 'Monte Carlo 무효 표본 비율 ' + val.monteCarlo.invalidRatePct.toFixed(1) + '% (WACC<=g 또는 음수 지분가치).', 'V71.1 Monte Carlo');
    }
    if (peers && peers.ok) {
      if (peers.excludedCount > 0) {
        add('PEER_COMPARABILITY', 'INFO', 'PEERS_EXCLUDED_FOR_COMPARABILITY', peers.excludedCount + '개 피어가 업종·회계기준·결산일·샘플 가드에 의해 제외되었습니다.', 'V71.2 Peer Audit');
      }
      if (peers.scaleStats && peers.scaleStats.fxBlockedPeerCount > 0) {
        add('FX_PROVENANCE', 'MEDIUM', 'FX_SCALE_CONVERSION_BLOCKED', peers.scaleStats.fxBlockedPeerCount + '개 피어는 명시적 환율 미제공으로 규모 환산이 보류되었습니다.', 'V71.2 FX Guard');
      }
    }
    if (Array.isArray(accountingDifferences) && accountingDifferences.length > 0) {
      add('ACCOUNTING_COMPARABILITY', 'MEDIUM', 'CROSS_STANDARD_OR_PERIOD_OFFSET', accountingDifferences.length + '건의 회계기준(US-GAAP/K-IFRS/IFRS) 또는 결산일 차이가 포함되어 해석 시 보정이 필요합니다.', 'V71.2 Comparability Audit');
    }
    return risks;
  }

  // --- 4. Build Structured Global Research Report (Strict Fact vs Estimate Separation) ---
  async function buildGlobalReport(ctx, opts) {
    const gate = validateReportContext(ctx, opts);
    if (!gate.ok) {
      return { ok: false, errors: gate.errors, warnings: gate.warnings, report: null };
    }

    const finMeta = ctx.financial.meta;
    const finAnalytics = ctx.financial.analytics;
    const sector = String(ctx.sector || (ctx.peers && ctx.peers.target && ctx.peers.target.sector) || 'nonfinancial').toLowerCase();
    const nativeCurrency = String(finMeta.currency).trim().toUpperCase();
    const earningsQuality = computeEarningsQuality(finAnalytics, sector);

    const val = ctx.valuation || {};
    const peers = ctx.peers && ctx.peers.ok ? ctx.peers : null;
    const accountingDifferences = extractAccountingDifferences(finMeta, peers);
    const risks = buildEvidenceLinkedRisks(earningsQuality, val, peers, accountingDifferences, gate.warnings);

    // Explicitly separate VERIFIED FACTS from MODEL ESTIMATES
    const reportBody = {
      format: FORMAT,
      version: VERSION,
      generatedAt: (opts && opts.generatedAt) || new Date().toISOString(),
      referenceDate: gate.referenceDate,
      nativeCurrency,
      sector,
      disclaimer: '본 글로벌 리서치 보고서는 공개 공시 원자료와 사용자 명시 가정 기반의 학습·연구용 산출물이며, 투자 권유·목표주가 제시·법정 감사의견을 대체하지 않습니다.',
      facts: {
        tier: 'VERIFIED_DISCLOSURE_FACTS',
        provenance: {
          entityName: finMeta.name,
          ticker: finMeta.ticker || null,
          cik: finMeta.cik || null,
          corpCode: finMeta.code || null,
          sourceSystem: finMeta.sourceSystem || 'VERIFIED_FILING',
          source: finMeta.source || null,
          form: finMeta.form || null,
          rceptNo: finMeta.rceptNo,
          filedDate: finMeta.filedDate,
          acceptanceDateTime: finMeta.acceptanceDateTime || null,
          secUrl: finMeta.secUrl || null,
          accountingStandard: finMeta.accountingStandard,
          consolidationBasis: finMeta.fs || 'CFS',
          currency: nativeCurrency,
          fiscalYear: finMeta.year,
          fiscalEndDate: finMeta.fiscalEndDate,
          filingAgeDays: gate.filingAgeDays,
        },
        historicalFinancials: {
          comparableCurrency: finAnalytics.comparableCurrency,
          mixedCurrency: Boolean(finAnalytics.mixedCurrency),
          summary: finAnalytics.summary,
          annual: finAnalytics.annual,
        },
        earningsQuality,
      },
      estimates: {
        tier: 'MODEL_ESTIMATES_AND_ASSUMPTIONS',
        blendedTargetPrice: null, // Strictly prohibited
        explicitAssumptions: ctx.explicitAssumptions || null,
        valuation: {
          fcff: val.fcff && val.fcff.ok ? {
            currency: val.fcff.currency, wacc: val.fcff.wacc, ke: val.fcff.ke, terminalGrowth: val.fcff.terminalGrowth,
            ev: val.fcff.ev, equityValue: val.fcff.equityValue, perShare: val.fcff.perShare,
            tvWeightPct: val.fcff.tvWeightPct, shares: val.fcff.shares, shareBasis: val.fcff.shareBasis,
            marketPrice: val.fcff.marketPrice, upsidePct: val.fcff.upsidePct, marketProvenance: val.fcff.marketProvenance,
          } : null,
          fcfe: val.fcfe && val.fcfe.ok ? {
            currency: val.fcfe.currency, ke: val.fcfe.ke, terminalGrowth: val.fcfe.terminalGrowth,
            equityValue: val.fcfe.equityValue, perShare: val.fcfe.perShare, debtBridgeDeducted: false,
            shares: val.fcfe.shares, shareBasis: val.fcfe.shareBasis,
          } : null,
          apv: val.apv && val.apv.ok ? {
            currency: val.apv.currency, enterpriseValue: val.apv.enterpriseValue,
            equityValue: val.apv.equityValue, perShare: val.apv.perShare,
          } : null,
          eva: val.eva && val.eva.ok ? {
            currency: val.eva.currency, enterpriseValue: val.eva.enterpriseValue,
            mva: val.eva.mva, equityValue: val.eva.equityValue, perShare: val.eva.perShare,
          } : null,
          ri: val.ri && val.ri.ok ? {
            currency: val.ri.currency, equityValue: val.ri.equityValue, perShare: val.ri.perShare,
          } : null,
          reverseDcf: val.reverseDcf && val.reverseDcf.ok ? {
            currency: val.reverseDcf.currency, model: val.reverseDcf.model,
            targetPrice: val.reverseDcf.targetPrice, impliedGrowthPct: val.reverseDcf.impliedGrowthPct,
            converged: val.reverseDcf.converged, marketProvenance: val.reverseDcf.marketProvenance,
          } : null,
          monteCarlo: val.monteCarlo && val.monteCarlo.ok ? {
            currency: val.monteCarlo.currency, seed: val.monteCarlo.seed,
            totalDraws: val.monteCarlo.totalDraws, validDraws: val.monteCarlo.validDraws,
            invalidDraws: val.monteCarlo.invalidDraws, invalidReasons: val.monteCarlo.invalidReasons,
            stats: val.monteCarlo.stats,
          } : null,
        },
        sensitivity: val.fcff && val.fcff.ok ? {
          unit: val.fcff.sensitivityUnit,
          matrix: val.fcff.sensitivity,
        } : null,
        peerBenchmarking: peers ? {
          includedCount: peers.includedCount,
          excludedCount: peers.excludedCount,
          allowedMultiples: peers.allowedMultiples,
          blockedMultiples: peers.blockedMultiples,
          multipleStats: peers.multipleStats,
          ratioStats: peers.ratioStats,
          scaleStats: peers.scaleStats,
          excludedPeers: peers.excludedPeers,
        } : null,
        accountingDifferences,
        risks,
      },
      warnings: gate.warnings,
    };

    const canonicalJson = JSON.stringify(reportBody);
    const sha256 = await sha256Hex(canonicalJson);

    return {
      ok: true,
      errors: [],
      warnings: gate.warnings,
      sha256,
      report: reportBody,
    };
  }

  async function verifyGlobalReportHash(reportObj, expectedSha256) {
    if (!reportObj || !expectedSha256) return { ok: false, valid: false };
    const actual = await sha256Hex(JSON.stringify(reportObj));
    return { ok: true, valid: Boolean(actual && actual === expectedSha256), actual, expected: expectedSha256 };
  }

  // --- 5. Printable A4 HTML Renderer (XSS-Safe, Native Currency, Fact/Estimate Visual Separation) ---
  function renderGlobalReportHtml(built) {
    if (!built || !built.ok || !built.report) return '';
    const r = built.report;
    const p = r.facts.provenance;
    const eq = r.facts.earningsQuality;
    const v = r.estimates.valuation;
    const pb = r.estimates.peerBenchmarking;
    const cur = r.nativeCurrency;

    const valRows = [];
    if (v.fcff) valRows.push(['USD FCFF DCF', fmtMoney(v.fcff.ev, cur), fmtMoney(v.fcff.equityValue, cur), fmtNum(v.fcff.perShare, 2) + ' ' + cur]);
    if (v.fcfe) valRows.push(['Direct FCFE DCF (Ke)', '— (지분직접)', fmtMoney(v.fcfe.equityValue, cur), fmtNum(v.fcfe.perShare, 2) + ' ' + cur]);
    if (v.apv) valRows.push(['APV (Unlevered + TS)', fmtMoney(v.apv.enterpriseValue, cur), fmtMoney(v.apv.equityValue, cur), fmtNum(v.apv.perShare, 2) + ' ' + cur]);
    if (v.eva) valRows.push(['EVA (IC₀ + MVA)', fmtMoney(v.eva.enterpriseValue, cur), fmtMoney(v.eva.equityValue, cur), fmtNum(v.eva.perShare, 2) + ' ' + cur]);
    if (v.ri) valRows.push(['Residual Income (RI)', '— (지분직접)', fmtMoney(v.ri.equityValue, cur), fmtNum(v.ri.perShare, 2) + ' ' + cur]);
    if (v.reverseDcf) valRows.push(['Reverse DCF (내재성장률)', '목표가 ' + fmtNum(v.reverseDcf.targetPrice, 2) + ' ' + cur, '수렴: ' + (v.reverseDcf.converged ? '예' : '아니오'), fmtNum(v.reverseDcf.impliedGrowthPct, 2) + '%']);
    if (v.monteCarlo && v.monteCarlo.stats) valRows.push(['Seeded Monte Carlo (p10/p50/p90)', '유효 ' + v.monteCarlo.validDraws + '/' + v.monteCarlo.totalDraws, '무효 ' + v.monteCarlo.invalidDraws, fmtNum(v.monteCarlo.stats.p10, 2) + ' / ' + fmtNum(v.monteCarlo.stats.p50, 2) + ' / ' + fmtNum(v.monteCarlo.stats.p90, 2) + ' ' + cur]);

    return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' +
      esc(p.entityName) + ' · Global Research Report V71.3</title>' +
      '<style>@page{size:A4;margin:14mm}body{font:13px/1.6 system-ui,sans-serif;color:#1f2937;max-width:960px;margin:24px auto;padding:0 16px}' +
      'h1{font-size:22px;border-bottom:2px solid #1f2937;padding-bottom:8px;margin-bottom:8px}h2{font-size:15px;margin:20px 0 8px;break-after:avoid}' +
      '.tier{display:inline-block;padding:2px 8px;font-size:11px;font-weight:700;border:1px solid #cbd5e1;background:#f8fafc;margin-bottom:6px}' +
      '.est{background:#fffbeb;border-color:#f59e0b;color:#92400e}table{border-collapse:collapse;width:100%;font-size:12px;margin:8px 0}' +
      'th,td{border-bottom:1px solid #e5e7eb;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f3f4f6}.disclaimer{font-size:11px;color:#4b5563;background:#f9fafb;padding:8px 10px;border:1px solid #e5e7eb}</style>' +
      '</head><body>' +
      '<h1>' + esc(p.entityName) + (p.ticker ? ' (' + esc(p.ticker) + ')' : '') + ' — Global Research Report</h1>' +
      '<div class="disclaimer">' + esc(r.disclaimer) + ' · SHA-256: ' + esc(built.sha256 || 'N/A') + '</div>' +
      '<h2>1. [VERIFIED FACTS] 공시 출처 · 재무 요약 · 이익의 질</h2><span class="tier">VERIFIED_DISCLOSURE_FACTS</span>' +
      '<table><tbody>' +
      '<tr><th>원천 / 공시</th><td>' + esc(p.sourceSystem) + ' · ' + esc(p.form || '—') + ' · 접수번호 ' + esc(p.rceptNo) + ' (제출일 ' + esc(p.filedDate) + ')</td></tr>' +
      '<tr><th>회계기준 · 통화</th><td>' + esc(p.accountingStandard) + ' · ' + esc(p.consolidationBasis) + ' · 표시통화 <strong>' + esc(cur) + '</strong> (결산일 ' + esc(p.fiscalEndDate) + ')</td></tr>' +
      '<tr><th>이익의 질 (Earnings Quality)</th><td>현금전환율 ' + esc(fmtNum(eq.cashConversionPct, 1)) + '% · 발생액비율 ' + esc(fmtNum(eq.accrualRatioPct, 2)) + '% · FCF전환율 ' + esc(fmtNum(eq.fcfConversionPct, 1)) + '% · 신호: ' + esc(eq.flags.join(', ') || '특이신호 없음') + '</td></tr>' +
      '</tbody></table>' +
      '<h2>2. [MODEL ESTIMATES] 글로벌 가치평가 · 민감도 · 명시 가정</h2><span class="tier est">MODEL_ESTIMATES_AND_ASSUMPTIONS</span>' +
      (valRows.length
        ? '<table><thead><tr><th>모형</th><th>EV / 범위</th><th>지분가치 / 상태</th><th>주당가치 / 결과 (' + esc(cur) + ')</th></tr></thead><tbody>' +
          valRows.map((row) => '<tr>' + row.map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>'
        : '<p>가치평가 모형 미포함 (명시 가정 입력 후 실행).</p>') +
      '<h2>3. 글로벌 피어 벤치마킹 · 회계기준 차이 · 리스크</h2>' +
      (pb
        ? '<p>포함 피어 ' + esc(pb.includedCount) + '개 · 제외 피어 ' + esc(pb.excludedCount) + '개 · 허용 멀티플: ' + esc(pb.allowedMultiples.join(', ')) +
          (pb.blockedMultiples.length ? ' · 차단 멀티플: ' + esc(pb.blockedMultiples.join(', ')) : '') + '</p>'
        : '<p>피어 벤치마킹 미포함.</p>') +
      (r.estimates.accountingDifferences.length
        ? '<ul>' + r.estimates.accountingDifferences.map((d) => '<li>' + esc(d.peerName) + ': ' + esc(d.note) + '</li>').join('') + '</ul>'
        : '<p>크로스-스탠다드/결산일 차이 특이사항 없음.</p>') +
      (r.estimates.risks.length
        ? '<ul>' + r.estimates.risks.map((rk) => '<li><strong>[' + esc(rk.severity) + '] ' + esc(rk.code) + '</strong>: ' + esc(rk.detail) + ' (' + esc(rk.evidence) + ')</li>').join('') + '</ul>'
        : '<p>자동 탐지된 추가 위험 신호 없음(위험 부재를 의미하지 않음).</p>') +
      '</body></html>';
  }

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try { a.remove(); } catch {}
      try { URL.revokeObjectURL(url); } catch {}
    }, 1000);
  }

  function safeFileSlug(v) {
    return String(v || 'issuer').trim().replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'issuer';
  }

  let lastReportState = null;
  let revision = 0;

  function clearArtifact() {
    revision++;
    lastReportState = null;
    document.getElementById('fi713Output')?.replaceChildren();
    document.getElementById('fi713DownloadJsonBtn').disabled = true;
    document.getElementById('fi713DownloadHtmlBtn').disabled = true;
  }

  function invalidateArtifact() {
    if (!document.getElementById('fi713GlobalReportPanel')) return;
    clearArtifact();
    refreshPanelContext();
  }

  function resolveReportContext() {
    const sectorEl = document.getElementById('fi713Sector');
    const sector = sectorEl ? sectorEl.value : 'nonfinancial';
    if (window.fi71Global && typeof window.fi71Global.buildActiveContext === 'function') {
      return window.fi71Global.buildActiveContext({ sector });
    }
    return { ok: false, errors: ['GLOBAL_CONTEXT_UNAVAILABLE'], summaryLabel: '활성 기업 컨텍스트 엔진을 찾을 수 없습니다.' };
  }

  function refreshPanelContext() {
    const ctxEl = document.getElementById('fi713Context');
    const stEl = document.getElementById('fi713Status');
    if (!ctxEl || !stEl) return;

    const resolved = resolveReportContext();
    if (lastReportState && (!resolved.ok || lastReportState.contextKey !== resolved.key)) clearArtifact();

    if (resolved.ok) {
      const inc = [];
      if (resolved.valuation) inc.push('V71.1 가치평가');
      if (resolved.peers) inc.push('V71.2 피어');
      ctxEl.textContent = '활성 검증 공시: ' + resolved.summaryLabel + (inc.length ? ' · 연계: ' + inc.join(', ') : '');
      if (!lastReportState) {
        stEl.className = 'notice';
        stEl.textContent = '검증된 활성 공시 준비 완료. [글로벌 통합 보고서 생성] 버튼을 눌러 SHA-256 통합 보고서를 생성하세요.';
      }
    } else {
      ctxEl.textContent = resolved.summaryLabel || '검증된 활성 공시 없음';
      stEl.className = 'notice warn';
      stEl.textContent = '보고서 생성 대기: ' + (resolved.errors && resolved.errors.length ? resolved.errors.join(', ') : '실제 DART 또는 SEC EDGAR 공시를 먼저 조회하세요.');
    }
  }

  async function handleGenerateClick() {
    const btn = document.getElementById('fi713GenerateBtn');
    const jsonBtn = document.getElementById('fi713DownloadJsonBtn');
    const htmlBtn = document.getElementById('fi713DownloadHtmlBtn');
    const staleEl = document.getElementById('fi713AllowStale');
    const stEl = document.getElementById('fi713Status');
    const outEl = document.getElementById('fi713Output');
    if (!btn || !stEl || !outEl) return;

    clearArtifact();
    const startedAt = revision;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    const origText = btn.textContent;
    btn.textContent = '글로벌 통합 보고서 생성 중…';
    stEl.className = 'notice';
    stEl.textContent = 'V71.0 재무·V71.1 가치평가·V71.2 피어 교차 검증 및 SHA-256 보고서 생성 중…';

    try {
      const resolved = resolveReportContext();
      if (!resolved.ok) {
        lastReportState = null;
        const errs = resolved.errors && resolved.errors.length ? resolved.errors : ['NO_ACTIVE_VERIFIED_COMPANY'];
        stEl.className = 'notice warn';
        stEl.textContent = '글로벌 통합 보고서 차단: ' + errs.join(' · ');
        outEl.innerHTML =
          '<div class="notice warn" role="alert" style="margin-top:8px;"><strong>사전 검증 차단 (Fail-Closed)</strong><ul style="margin:6px 0 0 18px;padding:0;">' +
          errs.map((e) => '<li><code>' + esc(e) + '</code></li>').join('') +
          '</ul><div style="margin-top:6px;font-size:12px;">실제 DART 또는 SEC EDGAR 공시를 조회한 뒤 다시 생성하세요.</div></div>';
        return;
      }

      const allowStale = Boolean(staleEl && staleEl.checked);
      const built = await buildGlobalReport(resolved, { allowStaleWithDisclosure: allowStale });
      if (startedAt !== revision) return;
      if (!built.ok) {
        lastReportState = null;
        stEl.className = 'notice warn';
        stEl.textContent = '보고서 사전 검증 실패 (' + built.errors.length + '건): ' + built.errors.join(' · ');
        outEl.innerHTML =
          '<div class="notice warn" role="alert" style="margin-top:8px;"><strong>검증 오류 목록</strong><ul style="margin:6px 0 0 18px;padding:0;">' +
          built.errors.map((e) => '<li><code>' + esc(e) + '</code></li>').join('') +
          '</ul></div>';
        return;
      }

      const r = built.report;
      const p = r.facts.provenance;
      const html = renderGlobalReportHtml(built);
      const jsonText = JSON.stringify({ format: FORMAT, version: VERSION, sha256: built.sha256, warnings: built.warnings, report: r }, null, 2);
      const idSlug = safeFileSlug(p.ticker || p.cik || p.corpCode || p.entityName);
      const fy = p.fiscalYear || 'latest';
      lastReportState = {
        ok: true,
        built,
        html,
        jsonText,
        jsonFilename: 'FI-global-report-' + idSlug + '-FY' + fy + '.json',
        htmlFilename: 'FI-global-report-' + idSlug + '-FY' + fy + '.html',
        contextKey: resolved.key,
      };

      stEl.className = built.warnings.length ? 'notice warn' : 'notice';
      stEl.textContent = '✓ 글로벌 통합 보고서 생성 완료 (' + p.entityName + ' · ' + r.nativeCurrency + ' · SHA-256 ' + (built.sha256 ? built.sha256.slice(0, 16) + '…' : 'N/A') + ')' + (built.warnings.length ? ' · 경고 ' + built.warnings.length + '건' : '');
      if (jsonBtn) jsonBtn.disabled = false;
      if (htmlBtn) htmlBtn.disabled = false;

      const eq = r.facts.earningsQuality;
      const valKeys = Object.keys(r.estimates.valuation).filter((k) => Boolean(r.estimates.valuation[k]));
      outEl.innerHTML =
        '<div style="margin-top:8px;padding:10px;border:1px solid var(--bd,#e2e8f0);border-radius:8px;font-size:12px;overflow-wrap:anywhere;">' +
        '<div><strong>[VERIFIED FACTS]</strong> ' + esc(p.entityName) + ' · ' + esc(p.sourceSystem) + ' · ' + esc(p.accountingStandard) + ' · ' + esc(r.nativeCurrency) + ' · 접수 ' + esc(p.rceptNo) + ' (제출 ' + esc(p.filedDate) + ')</div>' +
        '<div style="margin-top:4px;"><strong>이익의 질:</strong> 현금전환율 ' + esc(fmtNum(eq.cashConversionPct, 1)) + '% · 발생액비율 ' + esc(fmtNum(eq.accrualRatioPct, 2)) + '% · 신호: ' + esc(eq.flags.join(', ') || '특이신호 없음') + '</div>' +
        '<div style="margin-top:4px;"><strong>[MODEL ESTIMATES]</strong> 포함 가치평가 모형: ' + esc(valKeys.length ? valKeys.join(', ') : '미포함') + ' · 피어 비교: ' + (r.estimates.peerBenchmarking ? ('포함 ' + r.estimates.peerBenchmarking.includedCount + '개') : '미포함') + ' · 탐지 리스크 ' + esc(r.estimates.risks.length) + '건</div>' +
        '<div style="margin-top:4px;"><strong>SHA-256:</strong> <code id="fi713Sha256">' + esc(built.sha256 || 'N/A') + '</code></div>' +
        '<details style="margin-top:8px;"><summary style="cursor:pointer;font-weight:600;">보고서 JSON 미리보기</summary>' +
        '<pre id="fi713JsonPreview" style="max-height:220px;overflow:auto;margin:6px 0 0;padding:8px;background:var(--bg2,#f8fafc);border-radius:6px;font-size:11px;white-space:pre-wrap;word-break:break-all;">' + esc(jsonText) + '</pre></details>' +
        '</div>';
    } catch (err) {
      if (startedAt !== revision) return;
      lastReportState = null;
      stEl.className = 'notice warn';
      stEl.textContent = '글로벌 보고서 생성 오류: ' + String(err && err.message || err);
    } finally {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      btn.textContent = origText;
    }
  }

  function handleDownloadJsonClick() {
    refreshPanelContext();
    const stEl = document.getElementById('fi713Status');
    if (!lastReportState || !lastReportState.ok) return;
    triggerDownload(lastReportState.jsonFilename, lastReportState.jsonText, 'application/json;charset=utf-8');
    if (stEl) {
      stEl.className = 'notice';
      stEl.textContent = '✓ 글로벌 통합 보고서 JSON 다운로드: ' + lastReportState.jsonFilename;
    }
  }

  function handleDownloadHtmlClick() {
    refreshPanelContext();
    const stEl = document.getElementById('fi713Status');
    if (!lastReportState || !lastReportState.ok) return;
    triggerDownload(lastReportState.htmlFilename, lastReportState.html, 'text/html;charset=utf-8');
    if (stEl) {
      stEl.className = 'notice';
      stEl.textContent = '✓ A4 인쇄용 HTML 보고서 다운로드: ' + lastReportState.htmlFilename;
    }
  }

  // --- 6. Lazy UI Panel Mounted on [data-page="report"] (Preserves existing V5/V68 report panels) ---
  function mountPanel() {
    const reportPage = document.getElementById('reportPanel') || document.querySelector('[data-page="report"]');
    if (!reportPage) return null;
    let box = document.getElementById('fi713GlobalReportPanel');
    if (!box) {
      box = document.createElement('section');
      box.id = 'fi713GlobalReportPanel';
      box.className = 'panel';
      box.setAttribute('aria-label', 'V71.3 Global Research Report');
      box.style.marginTop = '14px';
      box.innerHTML =
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">' +
        '<div><h3 style="margin:0;font-size:15px;">글로벌 통합 리서치 보고서 · V71.3 (V71.0 + V71.1 + V71.2)</h3>' +
        '<div id="fi713Context" style="font-size:12px;color:var(--t3,#64748b);margin-top:2px;">공시 사실(VERIFIED FACTS)과 추정(MODEL ESTIMATES)을 엄격 분리하며 기존 보고서 내보내기를 보존합니다.</div></div>' +
        '<span class="badge">V71.3</span>' +
        '</div>' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px;">' +
        '<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;min-height:44px;">업종' +
        '<select id="fi713Sector" style="min-height:44px;padding:0 10px;"><option value="nonfinancial">비금융 (Non-Financial)</option><option value="financial">금융업 (Financial)</option></select></label>' +
        '<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;min-height:44px;"><input type="checkbox" id="fi713AllowStale" style="min-width:18px;min-height:18px;">경과 공시 경고 표기 후 허용</label>' +
        '<button type="button" id="fi713GenerateBtn" class="primary" style="min-height:44px;">글로벌 통합 보고서 생성</button>' +
        '<button type="button" id="fi713DownloadJsonBtn" disabled style="min-height:44px;">JSON 다운로드</button>' +
        '<button type="button" id="fi713DownloadHtmlBtn" disabled style="min-height:44px;">A4 HTML 보고서 다운로드</button>' +
        '</div>' +
        '<div id="fi713Status" class="notice" role="status" style="margin:8px 0 0;">검증된 글로벌 공시·가치평가·피어 컨텍스트 준비 시 통합 보고서(JSON/A4 HTML·SHA-256)를 생성합니다.</div>' +
        '<div id="fi713Output" style="overflow-wrap:anywhere;"></div>';
      reportPage.appendChild(box);
      document.getElementById('fi713GenerateBtn')?.addEventListener('click', () => { handleGenerateClick(); });
      document.getElementById('fi713DownloadJsonBtn')?.addEventListener('click', () => { handleDownloadJsonClick(); });
      document.getElementById('fi713DownloadHtmlBtn')?.addEventListener('click', () => { handleDownloadHtmlClick(); });
      document.getElementById('fi713Sector').addEventListener('change', invalidateArtifact);
      document.getElementById('fi713AllowStale').addEventListener('change', invalidateArtifact);
    }
    refreshPanelContext();
    return box;
  }

  function bindLifecycle() {
    document.querySelector('.nav-item[data-target="report"]')?.addEventListener('click', () => mountPanel());
    for (const event of ['fi-global-company-loaded', 'fi-global-company-blocked', 'fi-company-changed',
      'fi-v711-valuation-updated', 'fi-v712-peers-updated']) {
      window.addEventListener(event, invalidateArtifact);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindLifecycle);
  } else {
    bindLifecycle();
  }

  window.fi713GlobalReport = {
    version: VERSION,
    format: FORMAT,
    validateReportContext,
    computeEarningsQuality,
    buildGlobalReport,
    verifyGlobalReportHash,
    renderGlobalReportHtml,
    mountPanel,
    refreshPanelContext,
  };
})();
