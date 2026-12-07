/* V69.0 Industry Intelligence — Sector KPIs, Peer Benchmarking, Percentile Rankings,
 * Valuation Distributions, Competitive Position, Industry Cycles, Risks & Evidence-Linked Reports.
 * Strictly enforces comparable fiscal periods, currencies, and accounting standards (K-IFRS/US-GAAP/IFRS).
 * Prevents fabricated industry data and zero-imputation of missing metrics.
 */
(() => {
  'use strict';

  const VERSION = '69.0.0';
  const FORMAT = 'FI_INDUSTRY_V69_1';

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
  const NON_ADVICE_DISCLAIMER =
    '본 산업 분석 보고서는 공시 원자료 및 출처가 명시된 피어 데이터를 기반으로 산출된 학습·연구 보조 자료이며, 투자 권유·매매 추천·신용등급을 대체하지 않습니다.';

  const F = (x) => typeof x === 'number' && Number.isFinite(x);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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
    return {
      count: n,
      min: clean[0],
      p25,
      median,
      p75,
      max: clean[n - 1],
      mean,
      iqr: p75 - p25,
    };
  }

  // ---------------------------------------------------------------------------
  // 1. Peer Comparability Filter & Anti-Fabrication Guard
  // ---------------------------------------------------------------------------
  function filterComparablePeers(target, peers, opts = {}) {
    if (!target || typeof target !== 'object') {
      return { ok: false, error: '기준 대상기업(target) 객체가 필요합니다.' };
    }
    const tYear = Number(target.fiscalYear);
    const tCur = String(target.currency || '').trim().toUpperCase();
    const tStd = String(target.accountingStandard || '').trim().toUpperCase();
    if (!Number.isInteger(tYear) || !tCur || !VALID_STANDARDS.has(tStd)) {
      return { ok: false, error: '대상기업의 비교 기준(fiscalYear, currency, accountingStandard[K-IFRS/US-GAAP/IFRS])이 필요합니다.' };
    }
    const maxYearGap = Number.isInteger(opts.maxYearGap) && opts.maxYearGap >= 0 ? opts.maxYearGap : 0;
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
      if (seen.has(code)) reasons.push('DUPLICATE_PEER');

      // Anti-fabrication guard: require non-empty source & citation/filingReceipt, block demo/synthetic
      const src = String(p.source || '').trim();
      const cite = String(p.citation || p.filingReceipt || '').trim();
      if (!src || !cite) reasons.push('MISSING_PROVENANCE_OR_CITATION');
      if (/가상|샘플|synthetic|demo|fabricated/i.test(src)) reasons.push('SYNTHETIC_OR_DEMO_DATA_BLOCKED');

      const pYear = Number(p.fiscalYear);
      const pCur = String(p.currency || '').trim().toUpperCase();
      const pStd = String(p.accountingStandard || '').trim().toUpperCase();
      if (!Number.isInteger(pYear) || Math.abs(pYear - tYear) > maxYearGap) {
        reasons.push(`PERIOD_MISMATCH(${pYear || 'NONE'} vs ${tYear})`);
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
      targetBasis: { fiscalYear: tYear, currency: tCur, accountingStandard: tStd },
      comparableCount: comparable.length,
      excludedCount: excluded.length,
      comparable,
      excluded,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. Sector KPIs, Peer Benchmarking & Percentile Rankings (Zero Imputation)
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

    return {
      ok: true,
      sector,
      comparability: filtered,
      kpiStats,
      rankings,
    };
  }

  // ---------------------------------------------------------------------------
  // 3. Valuation Distributions (PER, PBR, EV/EBITDA, EV/EBIT + Financial Block + Tukey)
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

    return {
      ok: true,
      sector,
      comparability: filtered,
      distributions,
      excludedByMultiple,
    };
  }

  // ---------------------------------------------------------------------------
  // 4. Competitive Position Assessment (Transparent Rule-Based, No Fabrication)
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

  // ---------------------------------------------------------------------------
  // 5. Industry Cycles & Evidence-Linked Risk Register (Anti-Fabrication)
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // 6. Evidence-Linked Industry Report
  // ---------------------------------------------------------------------------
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

  // ---------------------------------------------------------------------------
  // 7. Lazy Terminal UI (Mounted ONLY on [data-page="peers"])
  // ---------------------------------------------------------------------------
  let mounted = false;

  function ensurePanel() {
    if (mounted) return document.getElementById('fi69IndustryPanel');
    const host = document.querySelector('[data-page="peers"]');
    if (!host) return null;
    mounted = true;

    const section = document.createElement('section');
    section.id = 'fi69IndustryPanel';
    section.className = 'fi65-panel fi69-industry-panel';
    section.setAttribute('aria-label', 'V69 Industry Intelligence');
    section.innerHTML = `
      <div class="fi65-head">
        <div>
          <h3>V69.0 Industry Intelligence · 업종 KPI · 피어 벤치마킹 · 밸류에이션 분포</h3>
          <small>동일 회계연도 · 동일 통화 · 동일 회계기준(K-IFRS/US-GAAP/IFRS) 비교 강제 · 허위/가상 피어 차단</small>
        </div>
        <div class="fi65-badges">
          <span class="fi65-pill fi65-pill-fact">비교가능성 강제</span>
          <span class="fi65-pill fi65-pill-warn">임의 보간 금지</span>
        </div>
      </div>
      <div class="fi65-card">
        <p class="muted">피어 비교 시 결산연도·통화·회계기준 불일치 및 출처 미기재 피어는 자동 제외되며 제외 사유가 투명하게 기록됩니다.</p>
        <div class="fi65-actions">
          <button type="button" id="fi69SectorSummaryBtn">지원 업종 KPI 체계 확인</button>
        </div>
        <div id="fi69Out" class="muted" style="margin-top:8px;"></div>
      </div>
    `;
    host.appendChild(section);

    document.getElementById('fi69SectorSummaryBtn')?.addEventListener('click', () => {
      const out = document.getElementById('fi69Out');
      if (out) {
        out.textContent = Object.values(SECTORS).map((s) => `${s.label} (${s.kpis.join(', ')})`).join(' | ');
      }
    });

    return section;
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
    percentileR7,
    summarizeDistribution,
    filterComparablePeers,
    benchmarkPeers,
    computeValuationDistributions,
    assessCompetitivePosition,
    assessIndustryCycleAndRisks,
    generateIndustryReport,
    onPageFlush,
    ensurePanel,
  };
})();
