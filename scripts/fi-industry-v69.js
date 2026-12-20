/* V69.1 Industry Terminal — Target/Peer Selection, Verified Filing Imports, KPI Tables,
 * Percentile Charts, Valuation Boxplots, Competitive-Position Matrix, Risk Register,
 * Evidence-Linked Industry Report Export & Authenticated Cloud Sync (fi_research_workspace_v41).
 * Enforces fiscal dates, consolidation basis (CFS/OFS), provenance, target self-exclusion & denominator validity.
 */
(() => {
  'use strict';

  const VERSION = '69.1.0';
  const FORMAT = 'FI_INDUSTRY_V69_1';
  const MAX_WORKSPACES = 25;
  const MAX_STORAGE_BYTES = 2_000_000;

  const SECTORS = Object.freeze({
    SEMICONDUCTOR: {
      id: 'SEMICONDUCTOR',
      label: '반도체 (Semiconductor)',
      kpis: ['revenueGrowthPct', 'ebitMarginPct', 'roicPct', 'fcfMarginPct', 'capexToRevenuePct', 'netDebtToEbitda'],
      isFinancial: false,
    },
    SOFTWARE_SAAS: {
      id: 'SOFTWARE_SAAS',
      label: '소프트웨어·SaaS (Software / SaaS)',
      kpis: ['revenueGrowthPct', 'ebitMarginPct', 'fcfMarginPct', 'ruleOf40', 'roicPct', 'netDebtToEbitda'],
      isFinancial: false,
    },
    INDUSTRIAL_MFG: {
      id: 'INDUSTRIAL_MFG',
      label: '산업재·제조 (Industrial / Manufacturing)',
      kpis: ['revenueGrowthPct', 'ebitMarginPct', 'roicPct', 'roePct', 'fcfMarginPct', 'netDebtToEbitda'],
      isFinancial: false,
    },
    CONSUMER_RETAIL: {
      id: 'CONSUMER_RETAIL',
      label: '소비재·유통 (Consumer / Retail)',
      kpis: ['revenueGrowthPct', 'ebitMarginPct', 'roicPct', 'roePct', 'fcfMarginPct', 'netDebtToEbitda'],
      isFinancial: false,
    },
    FINANCIAL_BANK: {
      id: 'FINANCIAL_BANK',
      label: '금융·은행 (Financial / Bank)',
      kpis: ['revenueGrowthPct', 'roePct', 'nimPct', 'cet1Pct'],
      isFinancial: true,
    },
    GENERAL: {
      id: 'GENERAL',
      label: '일반 비금융 (General Non-Financial)',
      kpis: ['revenueGrowthPct', 'ebitMarginPct', 'roicPct', 'roePct', 'fcfMarginPct', 'netDebtToEbitda'],
      isFinancial: false,
    },
  });

  const LOWER_IS_BETTER = new Set(['netDebtToEbitda']);
  const VALID_STANDARDS = new Set(['K-IFRS', 'US-GAAP', 'IFRS']);
  const VALID_FS = new Set(['CFS', 'OFS']);
  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const NON_ADVICE_DISCLAIMER =
    '본 산업 분석 보고서는 공시 원자료 및 출처가 명시된 피어 데이터를 기반으로 산출된 학습·연구 보조 자료이며, 투자 권유·매매 추천·신용등급을 대체하지 않습니다.';

  const F = (x) => typeof x === 'number' && Number.isFinite(x);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function currentScope() {
    if (typeof window.fiCloudAccountScope === 'string' && window.fiCloudAccountScope.trim()) {
      return window.fiCloudAccountScope.trim();
    }
    if (typeof window.fi13Account === 'function') {
      const acct = window.fi13Account();
      if (acct && typeof acct === 'string' && acct.trim()) return acct.trim();
    }
    return 'local';
  }

  function storageKey(scope) {
    const sc = String(scope || currentScope()).trim().replace(/[^A-Za-z0-9._:/-]/g, '_') || 'local';
    return `fi.industry.v69.${sc}`;
  }

  function daysBetweenIso(d1, d2) {
    if (!ISO_DATE_RE.test(String(d1 || '')) || !ISO_DATE_RE.test(String(d2 || ''))) return null;
    const t1 = Date.parse(d1 + 'T00:00:00Z');
    const t2 = Date.parse(d2 + 'T00:00:00Z');
    if (!Number.isFinite(t1) || !Number.isFinite(t2)) return null;
    return Math.abs(t1 - t2) / 86400000;
  }

  // R-7 linear interpolation percentile (matches Excel PERCENTILE.INC & NumPy default)
  function percentileR7(sorted, p) {
    const n = sorted.length;
    if (n === 0) return null;
    if (n === 1) return sorted[0];
    const h = (n - 1) * p;
    const lo = Math.floor(h);
    const hi = Math.ceil(h);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
  }

  function summarizeDistribution(values) {
    const clean = values.filter(F).sort((a, b) => a - b);
    const n = clean.length;
    if (!n) {
      return { count: 0, min: null, p25: null, median: null, p75: null, max: null, mean: null, iqr: null };
    }
    const p25 = percentileR7(clean, 0.25);
    const median = percentileR7(clean, 0.5);
    const p75 = percentileR7(clean, 0.75);
    const mean = clean.reduce((s, x) => s + x, 0) / n;
    return { count: n, min: clean[0], p25, median, p75, max: clean[n - 1], mean, iqr: p75 - p25 };
  }

  // ---------------------------------------------------------------------------
  // 1. Verified Filing Import & Strict Denominator Validity (V69.1)
  // ---------------------------------------------------------------------------
  function safeRatioPct(num, den) {
    if (!F(num) || !F(den) || den <= 0) return null;
    return (num / den) * 100;
  }

  function importPeerFromFiling(rows, meta = {}, marketOverrides = {}) {
    if (!Array.isArray(rows) || !rows.length) {
      return { ok: false, error: '유효한 공시 재무제표 원자료(rows)가 필요합니다.' };
    }
    const prov = window.fi65Research?.verifyProvenance
      ? window.fi65Research.verifyProvenance(rows, meta)
      : null;
    const analyzed = typeof analyze === 'function' ? analyze(rows) : null;
    const rev = analyzed?.a?.rev?.v ?? null;
    const prevRev = analyzed?.a?.rev?.p ?? null;
    const op = analyzed?.a?.op?.v ?? null;
    const net = analyzed?.a?.net?.v ?? null;
    const eq = analyzed?.a?.equity?.v ?? null;
    const ocf = analyzed?.a?.ocf?.v ?? null;

    // Strict denominator validity & NO OCF-as-FCF confusion:
    // ocfMarginPct = OCF / Revenue; fcfMarginPct computed ONLY when CAPEX is actually supplied (never substitutes OCF for FCF)
    const capexRaw = F(marketOverrides.capex) ? Math.abs(marketOverrides.capex) : null;
    const fcfRaw = F(ocf) && F(capexRaw) ? ocf - capexRaw : null;
    const revenueGrowthPct = F(rev) && F(prevRev) && prevRev > 0 ? ((rev - prevRev) / prevRev) * 100 : null;
    const ebitMarginPct = safeRatioPct(op, rev);
    const roePct = safeRatioPct(net, eq);
    const ocfMarginPct = safeRatioPct(ocf, rev);
    const fcfMarginPct = safeRatioPct(fcfRaw, rev);

    const fs = String(meta.fs || prov?.fs || '').trim().toUpperCase();
    const currency = String(meta.currency || prov?.currency || '').trim().toUpperCase();
    // Never infer accountingStandard from currency (e.g. foreign 20-F issuers report USD under IFRS, not US-GAAP)
    const rawStd = String(meta.accountingStandard || '').trim().toUpperCase();
    const accountingStandard = VALID_STANDARDS.has(rawStd) ? rawStd : null;
    const fiscalYear = Number(meta.year || meta.fiscalYear || prov?.year);

    const peer = {
      name: String(meta.name || prov?.name || '미확인 기업').trim(),
      code: String(meta.code || prov?.code || '').trim() || null,
      fiscalYear: Number.isInteger(fiscalYear) ? fiscalYear : null,
      fiscalEndDate: ISO_DATE_RE.test(String(meta.fiscalEndDate || '')) ? String(meta.fiscalEndDate) : null,
      fs: VALID_FS.has(fs) ? fs : null,
      currency: currency || null,
      accountingStandard,
      source: String(meta.source || prov?.source || '').trim(),
      filingReceipt: meta.rceptNo || prov?.rceptNo || null,
      citation: meta.citation || (prov?.rceptNo ? `${prov.source} (${prov.rceptNo})` : ''),
      verificationStatus: prov?.verificationStatus || 'UNVERIFIED',
      metrics: {
        revenueGrowthPct,
        ebitMarginPct,
        roePct,
        ocfMarginPct,
        fcfMarginPct,
        roicPct: F(marketOverrides.roicPct) ? marketOverrides.roicPct : null,
        capexToRevenuePct: F(marketOverrides.capexToRevenuePct) ? marketOverrides.capexToRevenuePct : null,
        netDebtToEbitda: F(marketOverrides.netDebtToEbitda) ? marketOverrides.netDebtToEbitda : null,
      },
      multiples: {
        per: F(marketOverrides.per) && marketOverrides.per > 0 ? marketOverrides.per : null,
        pbr: F(marketOverrides.pbr) && marketOverrides.pbr > 0 ? marketOverrides.pbr : null,
        evEbitda: F(marketOverrides.evEbitda) && marketOverrides.evEbitda > 0 ? marketOverrides.evEbitda : null,
        evEbit: F(marketOverrides.evEbit) && marketOverrides.evEbit > 0 ? marketOverrides.evEbit : null,
      },
    };

    return { ok: true, peer, provenance: prov };
  }

  // ---------------------------------------------------------------------------
  // 2. Peer Comparability Filter (Period, Fiscal Date, Consolidation, Provenance, Target Self-Exclusion)
  // ---------------------------------------------------------------------------
  function filterComparablePeers(target, peers, opts = {}) {
    if (!target || typeof target !== 'object') {
      return { ok: false, error: '기준 대상기업(target) 객체가 필요합니다.' };
    }
    const tYear = Number(target.fiscalYear);
    const tCur = String(target.currency || '').trim().toUpperCase();
    const tStd = String(target.accountingStandard || '').trim().toUpperCase();
    const tFs = String(target.fs || target.consolidationBasis || '').trim().toUpperCase();
    const tEndDate = ISO_DATE_RE.test(String(target.fiscalEndDate || '')) ? String(target.fiscalEndDate) : null;
    const tCode = String(target.code || '').trim().toUpperCase();
    const tName = String(target.name || '').trim().toLowerCase();

    if (!Number.isInteger(tYear) || !tCur || !VALID_STANDARDS.has(tStd)) {
      return { ok: false, error: '대상기업의 비교 기준(fiscalYear, currency, accountingStandard[K-IFRS/US-GAAP/IFRS])이 필요합니다.' };
    }
    const maxYearGap = Number.isInteger(opts.maxYearGap) && opts.maxYearGap >= 0 ? opts.maxYearGap : 0;
    const maxFiscalDateGapDays = Number.isInteger(opts.maxFiscalDateGapDays) && opts.maxFiscalDateGapDays >= 0 ? opts.maxFiscalDateGapDays : 95;
    const allowMixedStandards = opts.allowMixedStandards === true;
    const list = Array.isArray(peers) ? peers : [];
    const seen = new Set();
    const comparable = [];
    const excluded = [];

    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const reasons = [];
      if (!p || typeof p !== 'object') {
        excluded.push({ index: i, name: '미확인', reasons: ['INVALID_PEER_OBJECT'] });
        continue;
      }
      const name = String(p.name || '').trim() || `Peer-${i + 1}`;
      const code = String(p.code || name).trim().toUpperCase();

      // Target self-exclusion: never double-count target inside its own peer group
      if ((tCode && code === tCode) || (tName && name.toLowerCase() === tName)) {
        reasons.push('TARGET_SELF_EXCLUDED');
      }
      if (seen.has(code)) reasons.push('DUPLICATE_PEER');

      // Anti-fabrication guard: require non-empty source & citation/filingReceipt, block demo/synthetic
      const src = String(p.source || '').trim();
      const cite = String(p.citation || p.filingReceipt || '').trim();
      if (!src || !cite) reasons.push('MISSING_PROVENANCE_OR_CITATION');
      if (/가상|샘플|synthetic|demo|fabricated/i.test(src)) reasons.push('SYNTHETIC_OR_DEMO_DATA_BLOCKED');

      const pYear = Number(p.fiscalYear);
      const pCur = String(p.currency || '').trim().toUpperCase();
      const pStd = String(p.accountingStandard || '').trim().toUpperCase();
      const pFs = String(p.fs || p.consolidationBasis || '').trim().toUpperCase();
      const pEndDate = ISO_DATE_RE.test(String(p.fiscalEndDate || '')) ? String(p.fiscalEndDate) : null;

      if (!Number.isInteger(pYear) || Math.abs(pYear - tYear) > maxYearGap) {
        reasons.push(`PERIOD_MISMATCH(${pYear || 'NONE'} vs ${tYear})`);
      }
      if (tEndDate && pEndDate) {
        const gapDays = daysBetweenIso(tEndDate, pEndDate);
        if (gapDays !== null && gapDays > maxFiscalDateGapDays) {
          reasons.push(`FISCAL_END_DATE_GAP_EXCEEDED(${Math.round(gapDays)}d > ${maxFiscalDateGapDays}d)`);
        }
      } else if (opts.requireFiscalEndDate === true && tEndDate && !pEndDate) {
        reasons.push('MISSING_FISCAL_END_DATE');
      }
      if (VALID_FS.has(tFs)) {
        if (!pFs) reasons.push('MISSING_CONSOLIDATION_BASIS');
        else if (pFs !== tFs) reasons.push(`CONSOLIDATION_MISMATCH(${pFs} vs ${tFs})`);
      }
      if (opts.requireVerifiedProvenance === true && p.verificationStatus !== 'VERIFIED') {
        reasons.push(`UNVERIFIED_PEER_PROVENANCE(${p.verificationStatus || 'NONE'})`);
      }
      if (!pCur || pCur !== tCur) {
        reasons.push(`CURRENCY_MISMATCH(${pCur || 'NONE'} vs ${tCur})`);
      }
      if (!VALID_STANDARDS.has(pStd) || (!allowMixedStandards && pStd !== tStd)) {
        reasons.push(`ACCOUNTING_STANDARD_MISMATCH(${pStd || 'NONE'} vs ${tStd})`);
      }

      if (reasons.length) {
        excluded.push({ code, name, reasons });
      } else {
        seen.add(code);
        comparable.push(p);
      }
    }

    return {
      ok: true,
      targetBasis: { fiscalYear: tYear, fiscalEndDate: tEndDate, fs: VALID_FS.has(tFs) ? tFs : null, currency: tCur, accountingStandard: tStd },
      comparableCount: comparable.length,
      excludedCount: excluded.length,
      comparable,
      excluded,
    };
  }

  // ---------------------------------------------------------------------------
  // 3. Sector KPIs, Peer Benchmarking & Percentile Rankings
  // ---------------------------------------------------------------------------
  function benchmarkPeers(sectorId, target, peers, opts = {}) {
    const sectorKey = String(sectorId || 'GENERAL').trim().toUpperCase();
    const sector = SECTORS[sectorKey] || SECTORS.GENERAL;
    const filtered = filterComparablePeers(target, peers, opts);
    if (!filtered.ok) return filtered;

    const kpiStats = {};
    const rankings = {};
    const peerList = filtered.comparable;
    const tMetrics = target.metrics && typeof target.metrics === 'object' ? target.metrics : {};

    for (const kpi of sector.kpis) {
      const vals = [];
      let missingCount = 0;
      for (const p of peerList) {
        const v = p.metrics?.[kpi];
        if (F(v)) vals.push(v);
        else missingCount++;
      }
      const dist = summarizeDistribution(vals);
      kpiStats[kpi] = { ...dist, missingCount, lowerIsBetter: LOWER_IS_BETTER.has(kpi) };

      const tv = tMetrics[kpi];
      if (F(tv) && vals.length >= 2) {
        const lowerBetter = LOWER_IS_BETTER.has(kpi);
        let betterThan = 0;
        let equalTo = 0;
        for (const pv of vals) {
          if (Math.abs(tv - pv) <= 1e-12) equalTo++;
          else if (lowerBetter ? tv < pv : tv > pv) betterThan++;
        }
        const percentile = ((betterThan + 0.5 * equalTo) / vals.length) * 100;
        const quartile =
          percentile >= 75 ? 'Q1_TOP' : (percentile >= 50 ? 'Q2_UPPER_MID' : (percentile >= 25 ? 'Q3_LOWER_MID' : 'Q4_BOTTOM'));
        rankings[kpi] = {
          targetValue: tv,
          peerMedian: dist.median,
          spreadVsMedian: tv - dist.median,
          percentile,
          quartile,
          sampleSize: vals.length,
        };
      } else {
        rankings[kpi] = {
          targetValue: F(tv) ? tv : null,
          peerMedian: dist.median,
          spreadVsMedian: null,
          percentile: null,
          quartile: 'INSUFFICIENT_DATA',
          sampleSize: vals.length,
        };
      }
    }

    return { ok: true, sector, comparability: filtered, kpiStats, rankings };
  }

  // ---------------------------------------------------------------------------
  // 4. Valuation Distributions (PER, PBR, EV/EBITDA, EV/EBIT + Financial Block + Tukey)
  // ---------------------------------------------------------------------------
  function computeValuationDistributions(sectorId, target, peers, opts = {}) {
    const sectorKey = String(sectorId || 'GENERAL').trim().toUpperCase();
    const sector = SECTORS[sectorKey] || SECTORS.GENERAL;
    const filtered = filterComparablePeers(target, peers, opts);
    if (!filtered.ok) return filtered;

    const applyTukey = opts.applyTukeyOutlierFilter === true;
    const multiples = ['per', 'pbr', 'evEbitda', 'evEbit'];
    const distributions = {};
    const excludedByMultiple = {};

    for (const mk of multiples) {
      if (sector.isFinancial && (mk === 'evEbitda' || mk === 'evEbit')) {
        distributions[mk] = {
          blockedBySector: true,
          reason: '금융·은행 업종에는 EV/EBITDA 및 EV/EBIT 배수를 적용하지 않습니다(PBR/PER/DDM/FCFE 우선).',
          count: 0,
          median: null,
        };
        excludedByMultiple[mk] = [];
        continue;
      }

      const validEntries = [];
      const excl = [];
      for (const p of filtered.comparable) {
        const v = p.multiples?.[mk];
        if (!F(v) || v <= 0) {
          excl.push({ code: p.code || p.name, name: p.name, reason: v === null || v === undefined ? 'MISSING_MULTIPLE' : 'NON_POSITIVE_DENOMINATOR_OR_MULTIPLE' });
        } else {
          validEntries.push({ code: p.code || p.name, name: p.name, value: v });
        }
      }

      let finalEntries = validEntries;
      if (applyTukey && validEntries.length >= 4) {
        const preDist = summarizeDistribution(validEntries.map((e) => e.value));
        const lo = preDist.p25 - 1.5 * preDist.iqr;
        const hi = preDist.p75 + 1.5 * preDist.iqr;
        finalEntries = [];
        for (const e of validEntries) {
          if (e.value < lo || e.value > hi) {
            excl.push({ code: e.code, name: e.name, reason: `TUKEY_OUTLIER(${e.value.toFixed(2)} outside [${lo.toFixed(2)}, ${hi.toFixed(2)}])` });
          } else {
            finalEntries.push(e);
          }
        }
      }

      distributions[mk] = {
        blockedBySector: false,
        ...summarizeDistribution(finalEntries.map((e) => e.value)),
        tukeyApplied: applyTukey,
      };
      excludedByMultiple[mk] = excl;
    }

    return { ok: true, sector, comparability: filtered, distributions, excludedByMultiple };
  }

  // ---------------------------------------------------------------------------
  // 5. Competitive Position, Cycles, Risks & Report HTML Export
  // ---------------------------------------------------------------------------
  function assessCompetitivePosition(benchmarkRes) {
    if (!benchmarkRes?.ok) return { ok: false, error: '유효한 피어 벤치마킹 결과가 필요합니다.' };
    const r = benchmarkRes.rankings || {};
    const profKey = benchmarkRes.sector?.isFinancial ? 'roePct' : (F(r.ebitMarginPct?.percentile) ? 'ebitMarginPct' : 'roicPct');
    const profPct = r[profKey]?.percentile ?? null;
    const growthPct = r.revenueGrowthPct?.percentile ?? null;

    if (!F(profPct) || !F(growthPct)) {
      return {
        ok: true,
        quadrant: 'INSUFFICIENT_DATA',
        profitabilityMetric: profKey,
        profitabilityPercentile: profPct,
        growthPercentile: growthPct,
        summary: '수익성 또는 성장성 비교 데이터가 부족하여 경쟁 지위를 임의로 판정하지 않습니다.',
      };
    }

    let quadrant = 'LAGGARD';
    if (profPct >= 50 && growthPct >= 50) quadrant = 'LEADER';
    else if (profPct < 50 && growthPct >= 50) quadrant = 'HIGH_GROWTH_CHALLENGER';
    else if (profPct >= 50 && growthPct < 50) quadrant = 'MATURE_CASH_COW';

    return {
      ok: true,
      quadrant,
      profitabilityMetric: profKey,
      profitabilityPercentile: profPct,
      growthPercentile: growthPct,
      summary: `피어 중위 대비 수익성(${profKey} ${profPct.toFixed(1)}%ile) 및 성장성(매출성장률 ${growthPct.toFixed(1)}%ile) 기준 ${quadrant} 구간 (교육·분석 참고용).`,
    };
  }

  function assessIndustryCycleAndRisks(benchmarkRes, cycleInput = {}, riskItems = []) {
    const revMed = benchmarkRes?.kpiStats?.revenueGrowthPct?.median ?? null;
    const marginMed = benchmarkRes?.kpiStats?.ebitMarginPct?.median ?? null;
    const capexMed = F(cycleInput.capexToRevenuePct)
      ? cycleInput.capexToRevenuePct
      : (benchmarkRes?.kpiStats?.capexToRevenuePct?.median ?? null);

    let phase = 'UNASSESSED_MISSING_DATA';
    if (F(revMed)) {
      if (revMed >= 10 && (!F(capexMed) || capexMed < 25)) phase = 'EXPANSION';
      else if (revMed >= 5 && F(capexMed) && capexMed >= 25) phase = 'PEAK_OVERINVESTMENT';
      else if (revMed < 0) phase = 'CONTRACTION';
      else phase = 'TROUGH_RECOVERY';
    }

    const validRisks = [];
    const rejectedRisks = [];
    for (let i = 0; i < (Array.isArray(riskItems) ? riskItems.length : 0); i++) {
      const it = riskItems[i];
      const cite = String(it?.evidence || it?.citation || '').trim();
      const title = String(it?.title || '').trim();
      if (!title || !cite) {
        rejectedRisks.push({ index: i, reason: 'MISSING_TITLE_OR_EVIDENCE_CITATION' });
        continue;
      }
      validRisks.push({
        id: String(it.id || `INDRISK-${i + 1}`),
        category: String(it.category || 'CYCLICALITY').toUpperCase(),
        severity: ['LOW', 'MEDIUM', 'HIGH'].includes(String(it.severity || '').toUpperCase())
          ? String(it.severity).toUpperCase()
          : 'MEDIUM',
        title,
        evidence: cite,
      });
    }

    return {
      ok: true,
      cyclePhase: phase,
      indicators: { medianRevGrowthPct: revMed, medianEbitMarginPct: marginMed, capexToRevenuePct: capexMed },
      risks: validRisks,
      rejectedRisks,
    };
  }

  function generateIndustryReport(sectorId, target, peers, opts = {}) {
    const bench = benchmarkPeers(sectorId, target, peers, opts);
    if (!bench.ok) return bench;
    const valDist = computeValuationDistributions(sectorId, target, peers, opts);
    const comp = assessCompetitivePosition(bench);
    const cycleRisks = assessIndustryCycleAndRisks(bench, opts.cycleInput || {}, opts.riskItems || []);

    const report = {
      format: 'FI_INDUSTRY_REPORT_V69_1',
      version: VERSION,
      generatedAt: String(opts.generatedAt || new Date().toISOString()),
      sector: bench.sector,
      target: {
        name: target.name,
        code: target.code || null,
        fiscalYear: target.fiscalYear,
        fiscalEndDate: target.fiscalEndDate || null,
        fs: target.fs || target.consolidationBasis || null,
        currency: target.currency,
        accountingStandard: target.accountingStandard,
      },
      comparability: {
        comparableCount: bench.comparability.comparableCount,
        excludedCount: bench.comparability.excludedCount,
        excluded: bench.comparability.excluded,
      },
      kpiStats: bench.kpiStats,
      rankings: bench.rankings,
      valuationDistributions: valDist.distributions,
      competitivePosition: comp,
      cycleAndRisks: cycleRisks,
      evidenceLinks: bench.comparability.comparable.map((p) => ({
        code: p.code || p.name,
        name: p.name,
        source: p.source,
        citation: p.citation || p.filingReceipt,
        fiscalYear: p.fiscalYear,
        currency: p.currency,
        accountingStandard: p.accountingStandard,
      })),
      disclaimer: NON_ADVICE_DISCLAIMER,
    };
    return { ok: true, report };
  }

  function renderIndustryReportHtml(report) {
    if (!report || report.format !== 'FI_INDUSTRY_REPORT_V69_1') return '';
    const kpiRows = Object.entries(report.kpiStats || {}).map(([k, s]) => {
      const rk = report.rankings?.[k];
      return `<tr><td>${esc(k)}</td><td>${F(s.median) ? s.median.toFixed(2) : '—'}</td><td>${F(rk?.targetValue) ? rk.targetValue.toFixed(2) : '—'}</td><td>${F(rk?.percentile) ? rk.percentile.toFixed(1) + '%' : '—'}</td><td>${esc(rk?.quartile || '—')}</td></tr>`;
    }).join('');
    const riskRows = (report.cycleAndRisks?.risks || []).map((r) => `<tr><td>${esc(r.category)}</td><td>${esc(r.severity)}</td><td>${esc(r.title)}</td><td>${esc(r.evidence)}</td></tr>`).join('');
    return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"/><title>Industry Report · ${esc(report.target?.name || '')} · FINANCIAL INTELLIGENCE V69.1</title><style>@page{size:A4 portrait;margin:16mm 14mm;}body{font-family:"Pretendard","Noto Sans KR","Malgun Gothic",sans-serif;font-size:12px;color:#1f1f1f;word-break:keep-all;}table{width:100%;border-collapse:collapse;margin:8px 0;font-variant-numeric:tabular-nums;}th,td{border:1px solid #d4d4d4;padding:6px 8px;text-align:left;}th{background:#f5f5f5;}</style></head><body><h1>Industry Intelligence Report (${esc(report.sector?.label || '')})</h1><p>대상: ${esc(report.target?.name || '')} | FY${esc(report.target?.fiscalYear || '')} | ${esc(report.target?.currency || '')} | ${esc(report.target?.accountingStandard || '')} | 비교 피어 ${report.comparability?.comparableCount ?? 0}개 (제외 ${report.comparability?.excludedCount ?? 0}개)</p><h2>KPI 벤치마킹</h2><table><thead><tr><th>KPI</th><th>피어 중위</th><th>대상기업</th><th>백분위</th><th>사분위</th></tr></thead><tbody>${kpiRows}</tbody></table><h2>경쟁 지위 &amp; 사이클</h2><p>${esc(report.competitivePosition?.summary || '')} · 사이클 국면: ${esc(report.cycleAndRisks?.cyclePhase || '')}</p><h2>근거 연결 산업 리스크</h2><table><thead><tr><th>분류</th><th>심각도</th><th>리스크</th><th>출처 근거</th></tr></thead><tbody>${riskRows || '<tr><td colspan="4">등록된 리스크 없음</td></tr>'}</tbody></table><p style="margin-top:14px;font-size:11px;color:#555;">${esc(report.disclaimer)}</p></body></html>`;
  }

  // ---------------------------------------------------------------------------
  // 6. Account-Scoped Storage & Authenticated Cloud Sync (fi_research_workspace_v41)
  // ---------------------------------------------------------------------------
  function loadStore(scope) {
    try {
      const raw = localStorage.getItem(storageKey(scope));
      if (!raw) return { format: FORMAT, version: VERSION, workspaces: {} };
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.format !== FORMAT || typeof parsed.workspaces !== 'object' || Array.isArray(parsed.workspaces)) {
        return { format: FORMAT, version: VERSION, workspaces: {} };
      }
      return parsed;
    } catch {
      return { format: FORMAT, version: VERSION, workspaces: {} };
    }
  }

  function saveStoreDirect(store, scope) {
    if (!store || store.format !== FORMAT || typeof store.workspaces !== 'object' || Array.isArray(store.workspaces)) {
      return { ok: false, error: '유효하지 않은 V69 산업 저장소 구조입니다.' };
    }
    const raw = JSON.stringify({ ...store, version: VERSION, updatedAt: new Date().toISOString() });
    if (raw.length > MAX_STORAGE_BYTES) return { ok: false, error: '산업 저장소 크기 한도(2MB)를 초과했습니다.' };
    const sk = storageKey(scope);
    const prev = localStorage.getItem(sk);
    try {
      localStorage.setItem(sk, raw);
      return { ok: true, key: sk, bytes: raw.length };
    } catch (e) {
      if (prev !== null) {
        try { localStorage.setItem(sk, prev); } catch {}
      }
      return { ok: false, error: e?.message || '산업 저장소 저장 실패' };
    }
  }

  function saveWorkspace(key, dataObj, scope) {
    const k = String(key || '').trim();
    if (!k || !dataObj || typeof dataObj !== 'object') return { ok: false, error: '유효한 key 및 데이터 객체가 필요합니다.' };
    const store = loadStore(scope);
    if (!Object.hasOwn(store.workspaces, k) && Object.keys(store.workspaces).length >= MAX_WORKSPACES) {
      return { ok: false, error: `산업 워크스페이스 최대 개수(${MAX_WORKSPACES}건)를 초과했습니다.` };
    }
    store.workspaces[k] = { ...dataObj, updatedAt: new Date().toISOString() };
    return saveStoreDirect(store, scope);
  }

  function getWorkspace(key, scope) {
    return loadStore(scope).workspaces[String(key || '').trim()] || null;
  }

  const industrySync = {
    async inspectCloudSync() {
      if (!window.fi65Research?.sync?.inspectCloudSync) throw Error('인증 클라우드 동기화 모듈(V65.1)이 로드되지 않았습니다.');
      return window.fi65Research.sync.inspectCloudSync();
    },
    async pushCloudSync(opts) {
      if (!window.fi65Research?.sync?.pushCloudSync) throw Error('인증 클라우드 동기화 모듈(V65.1)이 로드되지 않았습니다.');
      return window.fi65Research.sync.pushCloudSync(opts);
    },
    async pullCloudSync(opts) {
      if (!window.fi65Research?.sync?.pullCloudSync) throw Error('인증 클라우드 동기화 모듈(V65.1)이 로드되지 않았습니다.');
      return window.fi65Research.sync.pullCloudSync(opts);
    },
  };

  // ---------------------------------------------------------------------------
  // 7. Interactive SVG Charts & Lazy Industry Terminal UI ([data-page="peers"])
  // ---------------------------------------------------------------------------
  function renderPercentileSvg(rankings) {
    const entries = Object.entries(rankings || {}).filter(([, r]) => F(r?.percentile));
    if (!entries.length) return '<p class="muted">백분위 차트를 표시할 비교 데이터가 없습니다.</p>';
    const rowH = 26;
    const h = entries.length * rowH + 16;
    const bars = entries.map(([k, r], i) => {
      const y = i * rowH + 10;
      const w = Math.max(2, Math.round((r.percentile / 100) * 180));
      return `<text x="4" y="${y + 13}" font-size="11" fill="#333">${esc(k)}</text><rect x="132" y="${y + 3}" width="180" height="12" fill="#ececec" rx="2"/><rect x="132" y="${y + 3}" width="${w}" height="12" fill="#43877c" rx="2"/><text x="318" y="${y + 13}" font-size="11" fill="#292929">${r.percentile.toFixed(0)}%</text>`;
    }).join('');
    return `<svg id="fi69PercentileSvg" viewBox="0 0 365 ${h}" style="width:100%;max-width:520px;height:auto;" role="img" aria-label="KPI Percentile Rankings">${bars}</svg>`;
  }

  function renderBoxplotSvg(distributions) {
    const items = Object.entries(distributions || {}).filter(([, d]) => d && !d.blockedBySector && F(d.min) && F(d.max) && d.max > d.min);
    if (!items.length) return '<p class="muted">밸류에이션 박스플롯을 표시할 유효 배수 데이터가 없습니다.</p>';
    const rowH = 28;
    const h = items.length * rowH + 16;
    const rows = items.map(([k, d], i) => {
      const y = i * rowH + 12;
      const span = d.max - d.min || 1;
      const sx = (v) => 95 + Math.round(((v - d.min) / span) * 190);
      const xMin = sx(d.min), xP25 = sx(d.p25), xMed = sx(d.median), xP75 = sx(d.p75), xMax = sx(d.max);
      return `<text x="4" y="${y + 11}" font-size="11" fill="#333">${esc(k.toUpperCase())}</text><line x1="${xMin}" y1="${y + 7}" x2="${xMax}" y2="${y + 7}" stroke="#777" stroke-width="1.5"/><rect x="${xP25}" y="${y + 1}" width="${Math.max(3, xP75 - xP25)}" height="12" fill="#d9e7e4" stroke="#43877c"/><line x1="${xMed}" y1="${y}" x2="${xMed}" y2="${y + 14}" stroke="#292929" stroke-width="2"/><text x="292" y="${y + 11}" font-size="10.5" fill="#444">${d.median.toFixed(1)}x</text>`;
    }).join('');
    return `<svg id="fi69BoxplotSvg" viewBox="0 0 355 ${h}" style="width:100%;max-width:520px;height:auto;" role="img" aria-label="Valuation Multiple Boxplots">${rows}</svg>`;
  }

  function renderMatrixSvg(comp) {
    const px = F(comp?.growthPercentile) ? 30 + (comp.growthPercentile / 100) * 160 : 110;
    const py = F(comp?.profitabilityPercentile) ? 140 - (comp.profitabilityPercentile / 100) * 110 : 85;
    return `<svg id="fi69MatrixSvg" viewBox="0 0 230 165" style="width:100%;max-width:260px;height:auto;" role="img" aria-label="Competitive Position Matrix"><rect x="30" y="20" width="160" height="120" fill="#fafafa" stroke="#d4d4d4"/><line x1="110" y1="20" x2="110" y2="140" stroke="#bbb" stroke-dasharray="3,3"/><line x1="30" y1="80" x2="190" y2="80" stroke="#bbb" stroke-dasharray="3,3"/><text x="115" y="34" font-size="9" fill="#2c5f56">LEADER</text><text x="34" y="34" font-size="9" fill="#555">CASH COW</text><text x="115" y="135" font-size="9" fill="#555">CHALLENGER</text><text x="34" y="135" font-size="9" fill="#888">LAGGARD</text><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5" fill="#292929"/><text x="72" y="156" font-size="9.5" fill="#444">Growth %ile →</text></svg>`;
  }

  let mounted = false;
  let uiState = {
    sector: 'SEMICONDUCTOR',
    target: {
      name: '대상기업',
      code: '00126380',
      fiscalYear: 2025,
      fiscalEndDate: '2025-12-31',
      fs: 'CFS',
      currency: 'KRW',
      accountingStandard: 'K-IFRS',
      metrics: { revenueGrowthPct: 16, ebitMarginPct: 21, roicPct: 15, fcfMarginPct: 11, capexToRevenuePct: 19, netDebtToEbitda: 0.4 },
    },
    peers: [],
    risks: [],
    lastReport: null,
  };

  let cancelTerminalPreview = null;
  function renderTerminalBody(initial = false) {
    cancelTerminalPreview?.();
    const body = document.getElementById('fi69TerminalBody');
    if (!body) return;
    const rptRes = generateIndustryReport(uiState.sector, uiState.target, uiState.peers, { riskItems: uiState.risks });
    if (!rptRes.ok) {
      body.innerHTML = `<p class="notice error">${esc(rptRes.error)}</p>`;
      return;
    }
    const rpt = rptRes.report;
    uiState.lastReport = rpt;
    window.dispatchEvent(new CustomEvent('fi746-industry-render', {
      detail: { report: rpt, sector: uiState.sector, target: uiState.target, peers: uiState.peers },
    }));
    // Keep the report and export ready immediately. Only defer the initial
    // empty cohort's tables and charts, below both peer workspaces.
    if (initial && !uiState.peers.length && window.IntersectionObserver) {
      const section = document.getElementById('fi69IndustryPanel');
      function cancel() {
        observer.disconnect();
        cancelTerminalPreview = null;
        window.removeEventListener('beforeprint', reveal);
        section.removeEventListener('focusin', reveal);
      }
      function reveal() {
        if (cancelTerminalPreview !== cancel) return;
        cancel();
        renderTerminalReport(body, rpt);
      }
      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) reveal();
      }, { rootMargin: '400px' });
      cancelTerminalPreview = cancel;
      section.addEventListener('focusin', reveal);
      window.addEventListener('beforeprint', reveal);
      observer.observe(body);
      return;
    }
    renderTerminalReport(body, rpt);
  }

  function renderTerminalReport(body, rpt) {
    const kpiRows = Object.entries(rpt.kpiStats).map(([k, s]) => {
      const rk = rpt.rankings[k];
      return `<tr><td>${esc(k)}</td><td>${F(s.p25) ? s.p25.toFixed(1) : '—'}</td><td>${F(s.median) ? s.median.toFixed(1) : '—'}</td><td>${F(s.p75) ? s.p75.toFixed(1) : '—'}</td><td>${F(rk?.targetValue) ? rk.targetValue.toFixed(1) : '—'}</td><td>${F(rk?.percentile) ? rk.percentile.toFixed(0) + '%' : '—'}</td><td>${s.missingCount}</td></tr>`;
    }).join('');
    body.innerHTML = `
      <p class="muted">타깃: ${esc(rpt.target.name)} (FY${esc(rpt.target.fiscalYear)} · ${esc(rpt.target.fs || '—')} · ${esc(rpt.target.currency)} · ${esc(rpt.target.accountingStandard)}) · 비교 피어 ${rpt.comparability.comparableCount}개 · 제외 ${rpt.comparability.excludedCount}개</p>
      <div class="tablewrap"><table><thead><tr><th>KPI</th><th>P25</th><th>중위</th><th>P75</th><th>타깃</th><th>백분위</th><th>결측</th></tr></thead><tbody>${kpiRows}</tbody></table></div>
      <div class="fi65-grid" style="margin-top:10px;">
        <div class="fi65-card"><h4>백분위 차트</h4>${renderPercentileSvg(rpt.rankings)}</div>
        <div class="fi65-card"><h4>밸류에이션 박스플롯</h4>${renderBoxplotSvg(rpt.valuationDistributions)}</div>
      </div>
      <div class="fi65-card"><h4>경쟁 지위 매트릭스 · ${esc(rpt.competitivePosition.quadrant)}</h4>${renderMatrixSvg(rpt.competitivePosition)}<p class="muted">${esc(rpt.competitivePosition.summary)}</p></div>
      <div class="fi65-card"><h4>근거 연결 리스크 레지스터 (${rpt.cycleAndRisks.risks.length}건)</h4><p class="muted">${rpt.cycleAndRisks.risks.length ? rpt.cycleAndRisks.risks.map((x) => `[${esc(x.severity)}] ${esc(x.title)} (${esc(x.evidence)})`).join(' | ') : '등록된 리스크 없음'}</p></div>
    `;
  }

  function ensurePanel() {
    if (mounted) return document.getElementById('fi69IndustryPanel');
    const host = document.querySelector('[data-page="peers"]');
    if (!host) return null;
    mounted = true;

    const section = document.createElement('section');
    section.id = 'fi69IndustryPanel';
    section.className = 'fi65-panel fi69-industry-panel';
    section.setAttribute('aria-label', 'V69.1 Industry Terminal');
    section.innerHTML = `
      <div class="fi65-head">
        <div>
          <h3>V69.1 Industry Terminal · 피어 벤치마킹 · 밸류에이션 박스플롯 · 경쟁 지위</h3>
          <small>동일 결산일·연결/별도·통화·회계기준 강제 · 타깃 자가 제외 · 분모 유효성 · 근거 연결 리스크 &amp; 보고서</small>
        </div>
        <div class="fi65-badges">
          <span class="fi65-pill fi65-pill-fact">비교가능성 강제</span>
          <span class="fi65-pill fi65-pill-verified">타깃 자가 제외</span>
        </div>
      </div>
      <div class="fi65-card">
        <div class="fi65-grid">
          <label>업종 선택
            <select id="fi69SectorSelect">${Object.values(SECTORS).map((s) => `<option value="${s.id}">${esc(s.label)}</option>`).join('')}</select>
          </label>
          <label>리스크 제목 (근거 필수)
            <input id="fi69RiskTitle" type="text" placeholder="예: 메모리 공급과잉 위험"/>
          </label>
          <label>리스크 출처 근거 (필수)
            <input id="fi69RiskEvidence" type="text" placeholder="예: FY2025 사업보고서 위험요소 주석"/>
          </label>
        </div>
        <div class="fi65-actions">
          <button type="button" id="fi69SyncActiveTargetBtn">현재 공시 타깃 반영</button>
          <button type="button" id="fi69SectorSummaryBtn">업종 KPI 체계</button>
          <button type="button" id="fi69AddRiskBtn">근거 리스크 추가</button>
          <button type="button" id="fi69ExportReportBtn">산업 보고서 HTML 생성</button>
        </div>
        <div id="fi69Out" class="notice" role="status">피어 데이터를 추가하면 KPI 표·백분위 차트·박스플롯·경쟁 매트릭스가 갱신됩니다.</div>
        <div id="fi69ExportLinks" class="muted" style="margin:6px 0;"></div>
        <div id="fi69TerminalBody"></div>
      </div>
    `;
    host.appendChild(section);

    document.getElementById('fi69SectorSelect')?.addEventListener('change', (e) => {
      uiState.sector = e.target.value;
      renderTerminalBody();
    });
    document.getElementById('fi69SyncActiveTargetBtn')?.addEventListener('click', () => {
      const rows = typeof data !== 'undefined' && Array.isArray(data) ? data : [];
      const curInfo = typeof info !== 'undefined' && info ? info : {};
      const out = document.getElementById('fi69Out');
      const imp = importPeerFromFiling(rows, { ...curInfo, accountingStandard: curInfo.accountingStandard || 'K-IFRS' });
      if (!imp.ok) {
        if (out) { out.className = 'notice error'; out.textContent = imp.error; }
        return;
      }
      uiState.target = imp.peer;
      if (out) { out.className = 'notice'; out.textContent = `활성 공시 타깃 반영 완료: ${imp.peer.name} (FY${imp.peer.fiscalYear || '—'} · ${imp.peer.fs || '—'} · ${imp.peer.currency || '—'})`; }
      renderTerminalBody();
    });
    document.getElementById('fi69SectorSummaryBtn')?.addEventListener('click', () => {
      const out = document.getElementById('fi69Out');
      if (out) out.textContent = Object.values(SECTORS).map((s) => `${s.label} (${s.kpis.join(', ')})`).join(' | ');
    });
    document.getElementById('fi69AddRiskBtn')?.addEventListener('click', () => {
      const title = document.getElementById('fi69RiskTitle')?.value?.trim() || '';
      const evidence = document.getElementById('fi69RiskEvidence')?.value?.trim() || '';
      const out = document.getElementById('fi69Out');
      if (!title || !evidence) {
        if (out) { out.className = 'notice error'; out.textContent = '리스크 제목과 출처 근거(evidence)를 모두 입력해야 합니다(임의 생성 금지).'; }
        return;
      }
      uiState.risks.push({ category: 'CYCLICALITY', severity: 'MEDIUM', title, evidence });
      if (out) { out.className = 'notice'; out.textContent = `근거 리스크 등록 완료 (${uiState.risks.length}건)`; }
      renderTerminalBody();
    });
    document.getElementById('fi69ExportReportBtn')?.addEventListener('click', () => {
      renderTerminalBody();
      const html = renderIndustryReportHtml(uiState.lastReport);
      const out = document.getElementById('fi69Out');
      const linksEl = document.getElementById('fi69ExportLinks');
      if (html && linksEl) {
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        linksEl.innerHTML = `<a id="fi69DownloadHtmlLink" href="${url}" download="FI_INDUSTRY_REPORT_${esc(uiState.target?.code || 'EXPORT')}.html">산업 보고서 HTML 다운로드 (${html.length} bytes)</a>`;
      }
      if (out) { out.className = 'notice'; out.textContent = `산업 보고서 HTML 생성 완료 (${html.length} bytes · A4 인쇄 지원)`; }
    });

    renderTerminalBody(true);
    return section;
  }

  function setTerminalState(next) {
    if (next && typeof next === 'object') {
      if (next.sector) uiState.sector = next.sector;
      if (next.target) uiState.target = next.target;
      if (Array.isArray(next.peers)) uiState.peers = next.peers;
      if (Array.isArray(next.risks)) uiState.risks = next.risks;
    }
    if (mounted) renderTerminalBody();
  }

  function onPageFlush(cur) {
    if (cur !== 'peers') return;
    ensurePanel();
  }

  window.fi69Industry = {
    version: VERSION,
    format: FORMAT,
    sectors: SECTORS,
    disclaimer: NON_ADVICE_DISCLAIMER,
    storageKey,
    percentileR7,
    summarizeDistribution,
    importPeerFromFiling,
    filterComparablePeers,
    benchmarkPeers,
    computeValuationDistributions,
    assessCompetitivePosition,
    assessIndustryCycleAndRisks,
    generateIndustryReport,
    renderIndustryReportHtml,
    loadStore,
    saveStoreDirect,
    saveWorkspace,
    getWorkspace,
    sync: industrySync,
    setTerminalState,
    onPageFlush,
    ensurePanel,
  };
})();
