/* V66.0 Audit Intelligence — Unified Educational Mock Audit Workflow
 * Integrates Materiality (KSA/ISA 320), Assertions & RMM (KSA/ISA 315 Revised 2019 & 240),
 * Responsive Audit Procedures (KSA/ISA 330), Deterministic Seeded Sampling (KSA/ISA 530),
 * Audit Evidence Evaluation (KSA/ISA 500 + V65.1 Filing Identity), BigInt Misstatement
 * Aggregation with V54 Candidate/Confirmed Separation (KSA/ISA 450), and Working Papers (KSA/ISA 230).
 *
 * STRICT EDUCATIONAL MOCK AUDIT ONLY — Does NOT substitute for statutory external audit,
 * original source voucher inspection, auditor professional judgment, or an audit opinion.
 * Preserves all existing V57–V65.1 engines, localStorage keys, UI, and Supabase tables/Secrets.
 */
(() => {
  'use strict';

  const VERSION = '66.1.0';
  const FORMAT = 'FI_AUDIT_V66_1';
  const MAX_ENGAGEMENTS = 30;
  const MAX_RECOVERY = 5;
  const MAX_STORAGE_BYTES = 2_000_000;

  const EDUCATIONAL_DISCLAIMER =
    '본 모의감사·위험평가·감사조서는 공개정보 기반 학습·연구용 보조 도구이며, 법정 외부감사 절차·원문 증빙 검증·감사인의 전문적 판단·감사의견 및 투자 판단을 대체하지 않습니다.';

  const COMPLIANCE_DISCLAIMER =
    '본 체크리스트 결과는 교육용 모의감사 절차 확인이며, KSA/ISA 기준 준수 인증이나 법정 외부감사 요건 충족을 의미하지 않습니다.';

  const KSA_ISA_STANDARDS = Object.freeze({
    DOCUMENTATION: 'KSA/ISA 230 (감사기준서 제230호 · 감사문서)',
    FRAUD: 'KSA/ISA 240 (감사기준서 제240호 · 부정 관련 감사인의 책임)',
    RMM: 'KSA/ISA 315 Revised 2019 (감사기준서 제315호 · 중요왜곡표시위험의 식별과 평가)',
    MATERIALITY: 'KSA/ISA 320 (감사기준서 제320호 · 감사의 계획수립과 수행에 있어서의 중요성)',
    RESPONSES: 'KSA/ISA 330 (감사기준서 제330호 · 평가된 위험에 대한 감사인의 대응)',
    MISSTATEMENTS: 'KSA/ISA 450 (감사기준서 제450호 · 감사 중 식별된 왜곡표시의 평가)',
    EVIDENCE: 'KSA/ISA 500 (감사기준서 제500호 · 감사증거)',
    SAMPLING: 'KSA/ISA 530 (감사기준서 제530호 · 표본감사)',
  });

  // ISA 315 (Revised 2019) A190 standard assertion categories
  const ASSERTIONS_TRANSACTIONS = Object.freeze([
    'OCCURRENCE',
    'COMPLETENESS',
    'ACCURACY',
    'CUTOFF',
    'CLASSIFICATION',
    'PRESENTATION',
  ]);
  const ASSERTIONS_BALANCES = Object.freeze([
    'EXISTENCE',
    'RIGHTS_OBLIGATIONS',
    'COMPLETENESS',
    'ACCURACY_VALUATION_ALLOCATION',
    'CLASSIFICATION',
    'PRESENTATION',
  ]);
  const ALL_ASSERTIONS = new Set([...ASSERTIONS_TRANSACTIONS, ...ASSERTIONS_BALANCES]);

  const BENCHMARK_RATES = Object.freeze({
    PRETAX_INCOME: { label: '법인세차감전순이익 (Profit Before Tax)', defaultPct: 5.0, minPct: 3.0, maxPct: 10.0 },
    REVENUE: { label: '매출액 (Total Revenue)', defaultPct: 1.0, minPct: 0.5, maxPct: 2.0 },
    TOTAL_ASSETS: { label: '자산총계 (Total Assets)', defaultPct: 1.0, minPct: 0.5, maxPct: 2.0 },
    EQUITY: { label: '자본총계 (Total Equity)', defaultPct: 2.0, minPct: 1.0, maxPct: 5.0 },
  });

  const RISK_LEVELS = Object.freeze(['LOW', 'MEDIUM', 'HIGH']);
  const EVIDENCE_RELIABILITY = Object.freeze({
    EXTERNAL_CONFIRMATION: { rank: 4, label: '외부 조회서/직접 확인 (최고 신뢰성)' },
    PRIMARY_FILING: { rank: 3, label: '1차 공시 원자료 (DART/SEC)' },
    INTERNAL_RECALCULATED: { rank: 2, label: '감사인 독립 재계산/재수행' },
    CLIENT_INQUIRY: { rank: 1, label: '경영진 질의/내부 문서 (단독 충분성 제한)' },
  });

  const F = (x) => typeof x === 'number' && Number.isFinite(x);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // NOTE: FNV-1a 32-bit is a fast synchronous non-cryptographic checksum for accidental corruption
  // detection only. Cryptographic integrity for working paper export uses SHA-256 (crypto.subtle.digest).
  function fnv1aHex(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return ('00000000' + (h >>> 0).toString(16)).slice(-8);
  }

  async function sha256Hex(raw) {
    if (!globalThis.crypto?.subtle) return null;
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(raw)));
    return Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');
  }

  function mulberry32(seed) {
    let a = Number(seed) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function nextUint32(rng) {
    return (Math.floor(rng() * 4294967296) >>> 0);
  }

  // Unbiased rejection-sampled uniform BigInt in [0n, bound - 1n] for arbitrarily large BigInt bounds.
  // Eliminates modulo bias and 1e9 clamping bias in MUS random-start selection (KSA/ISA 530).
  function uniformBigIntZeroBased(bound, rng) {
    if (typeof bound !== 'bigint' || bound <= 0n) throw Error('uniformBigInt bound must be positive BigInt');
    if (bound === 1n) return 0n;
    const maxVal = bound - 1n;
    const bits = maxVal.toString(2).length;
    const chunks = Math.ceil(bits / 32);
    const topBits = bits % 32 || 32;
    const topMask = topBits === 32 ? 0xffffffffn : (1n << BigInt(topBits)) - 1n;
    for (let attempt = 0; attempt < 1024; attempt++) {
      let val = 0n;
      for (let i = 0; i < chunks; i++) {
        let w = BigInt(nextUint32(rng));
        if (i === 0) w &= topMask;
        val = (val << 32n) | w;
      }
      if (val < bound) return val;
    }
    throw Error('uniformBigInt rejection sampling exceeded safety limit');
  }

  function toBigIntAmount(val) {
    if (typeof val === 'bigint') return val;
    if (typeof val === 'string' && /^-?\d+$/.test(val.trim())) return BigInt(val.trim());
    if (F(val)) return BigInt(Math.round(val));
    return null;
  }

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
    return `fi.audit.v66.${sc}`;
  }

  function recoveryKey(scope) {
    const sc = String(scope || currentScope()).trim().replace(/[^A-Za-z0-9._:/-]/g, '_') || 'local';
    return `fi.audit.v66.recovery.${sc}`;
  }

  // ---------------------------------------------------------------------------
  // 1. Materiality Engine (KSA/ISA 320 — Distinguishes Standard Requirements vs Firm-Policy Guidance)
  // ---------------------------------------------------------------------------
  function computeMateriality(input) {
    if (!input || typeof input !== 'object') {
      return { ok: false, error: '중요성 계산 입력 객체가 필요합니다.' };
    }
    const benchmarkType = String(input.benchmarkType || 'PRETAX_INCOME').trim().toUpperCase();
    const spec = BENCHMARK_RATES[benchmarkType];
    if (!spec) {
      return { ok: false, error: `지원하지 않는 중요성 기준(${benchmarkType})입니다.` };
    }
    const benchmarkAmount = toBigIntAmount(input.benchmarkAmount);
    if (benchmarkAmount === null || benchmarkAmount <= 0n) {
      return {
        ok: false,
        recommendedAlternatives: ['REVENUE', 'TOTAL_ASSETS', 'EQUITY'].filter((k) => k !== benchmarkType),
        error: `${spec.label} 기준 금액은 양수여야 합니다(적자·결측 시 매출액/자산총계/자본총계 기준 전환 권고, KSA/ISA 320).`,
      };
    }

    const ratePct = F(input.ratePct) ? input.ratePct : spec.defaultPct;
    if (ratePct <= 0 || ratePct > 100) {
      return { ok: false, error: '중요성 적용 비율(ratePct)은 0% 초과 100% 이하여야 합니다.' };
    }
    const pmRatioPct = F(input.pmRatioPct) ? input.pmRatioPct : 75;
    if (pmRatioPct <= 0 || pmRatioPct >= 100) {
      return { ok: false, error: '수행중요성(PM) 비율은 전체중요성(OM)의 0% 초과 100% 미만이어야 합니다(KSA/ISA 320: PM < OM).' };
    }
    const cttRatioPct = F(input.cttRatioPct) ? input.cttRatioPct : 5;
    if (cttRatioPct <= 0 || cttRatioPct >= pmRatioPct) {
      return { ok: false, error: '명백히 사소한 기준(CTT) 비율은 0% 초과 PM 비율 미만이어야 합니다(KSA/ISA 450: CTT < PM).' };
    }

    // Exact integer arithmetic via basis points (1% = 100 bps, 0.01% = 1 bp)
    const rateBps = BigInt(Math.round(ratePct * 100));
    const pmBps = BigInt(Math.round(pmRatioPct * 100));
    const cttBps = BigInt(Math.round(cttRatioPct * 100));

    const overallMateriality = (benchmarkAmount * rateBps) / 10000n;
    const performanceMateriality = (overallMateriality * pmBps) / 10000n;
    const clearlyTrivial = (overallMateriality * cttBps) / 10000n;

    if (!(clearlyTrivial > 0n && clearlyTrivial < performanceMateriality && performanceMateriality < overallMateriality)) {
      return { ok: false, error: '산출된 중요성 계층(0 < CTT < PM < OM)이 성립하지 않습니다.' };
    }

    // Distinguish illustrative firm-policy heuristics from KSA/ISA statutory requirements
    const policyGuidanceNotes = [];
    if (ratePct < spec.minPct || ratePct > spec.maxPct) {
      policyGuidanceNotes.push(`벤치마크 적용 비율(${ratePct}%)이 예시 법인 정책 범위(${spec.minPct}%–${spec.maxPct}%) 외입니다(KSA/ISA 320은 고정 비율을 규정하지 않으며 전문가 판단 근거 문서화가 필요합니다).`);
    }
    if (pmRatioPct < 50 || pmRatioPct > 85) {
      policyGuidanceNotes.push(`수행중요성 비율(${pmRatioPct}%)이 예시 법인 정책 범위(50%–85%) 외입니다(KSA/ISA 320은 PM < OM 및 위험 반영 판단을 요구합니다).`);
    }
    if (cttRatioPct > 5) {
      policyGuidanceNotes.push(`명백히 사소한 기준 비율(${cttRatioPct}%)이 예시 법인 정책 관행(3%–5%)을 초과합니다(KSA/ISA 450 판단 근거 필요).`);
    }

    return {
      ok: true,
      standard: KSA_ISA_STANDARDS.MATERIALITY,
      standardRequirements: {
        source: 'KSA/ISA 320 & 450',
        mandatesFixedPercentages: false,
        rules: ['양수의 적정 기준 선정', '0 < CTT < PM < OM 계층 유지', '전문가 판단 근거 문서화'],
      },
      firmPolicyGuidance: {
        isStatutoryRule: false,
        illustrativeBenchmarkRangePct: [spec.minPct, spec.maxPct],
        illustrativePmRangePct: [50, 85],
        illustrativeCttRangePct: [3, 5],
        notes: policyGuidanceNotes,
      },
      benchmarkType,
      benchmarkLabel: spec.label,
      benchmarkAmount: benchmarkAmount.toString(),
      ratePct,
      pmRatioPct,
      cttRatioPct,
      overallMateriality: overallMateriality.toString(),
      performanceMateriality: performanceMateriality.toString(),
      clearlyTrivial: clearlyTrivial.toString(),
      rationale: String(input.rationale || `${spec.label} 기준 ${ratePct}% 적용 (교육용 모의감사 전문가 판단)`).trim(),
      warnings: policyGuidanceNotes,
      disclaimer: EDUCATIONAL_DISCLAIMER,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. Assertions & RMM Matrix (KSA/ISA 315 Revised 2019 & KSA/ISA 240)
  // ---------------------------------------------------------------------------
  function combineRmm(inherentRisk, controlRisk) {
    const score = { LOW: 1, MEDIUM: 2, HIGH: 3 };
    const ir = score[inherentRisk] || 2;
    const cr = score[controlRisk] || 2;
    const prod = ir * cr;
    if (prod >= 6 || ir === 3) return 'HIGH';
    if (prod >= 3) return 'MEDIUM';
    return 'LOW';
  }

  function buildRmmAssessment(items, indicators = {}) {
    if (!Array.isArray(items) || !items.length) {
      return { ok: false, error: '위험평가 대상 계정/거래 항목이 최소 1개 이상 필요합니다.' };
    }
    const matrix = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || typeof it !== 'object') return { ok: false, error: `${i + 1}번째 RMM 항목이 유효하지 않습니다.` };
      const account = String(it.account || '').trim();
      if (!account) return { ok: false, error: `${i + 1}번째 RMM 항목의 계정명(account)이 비어 있습니다.` };
      const fsArea = it.fsArea === 'BALANCE' ? 'BALANCE' : 'TRANSACTION';
      const assertions = (Array.isArray(it.assertions) ? it.assertions : [])
        .map((a) => String(a || '').trim().toUpperCase())
        .filter((a) => ALL_ASSERTIONS.has(a));
      if (!assertions.length) {
        return { ok: false, error: `'${account}' 항목에 유효한 KSA/ISA 315 경영진 주장(assertions)이 필요합니다.` };
      }
      const inherentRisk = RISK_LEVELS.includes(String(it.inherentRisk || '').toUpperCase())
        ? String(it.inherentRisk).toUpperCase()
        : 'MEDIUM';
      const controlRisk = RISK_LEVELS.includes(String(it.controlRisk || '').toUpperCase())
        ? String(it.controlRisk).toUpperCase()
        : 'MEDIUM';
      const combinedRmm = combineRmm(inherentRisk, controlRisk);
      const isRevenuePresumedFraud = Boolean(
        it.isRevenue === true ||
        (fsArea === 'TRANSACTION' && /^(매출액|영업수익|매출|수익|revenue|sales)\b/i.test(account) && !/채권|원가|receivable|cost/i.test(account))
      );
      const significantRisk = Boolean(it.significantRisk || isRevenuePresumedFraud || (inherentRisk === 'HIGH' && controlRisk === 'HIGH'));

      matrix.push({
        id: String(it.id || `RMM-${i + 1}`),
        account,
        fsArea,
        assertions,
        inherentRisk,
        controlRisk,
        combinedRmm,
        significantRisk,
        fraudRiskFactor: isRevenuePresumedFraud
          ? 'KSA/ISA 240 수익인식 부정위험 추정 (반증 근거 없는 한 유의적 위험)'
          : (it.fraudRiskFactor ? String(it.fraudRiskFactor).trim() : null),
        rationale: String(it.rationale || '').trim() || '공개정보 기반 교육용 위험평가',
      });
    }

    // Optional integration of existing analytical risk indicators (educational signals only)
    const analyticalSignals = [];
    if (F(indicators.beneishMScore) && indicators.beneishMScore > -1.78) {
      analyticalSignals.push(`Beneish M-Score(${indicators.beneishMScore.toFixed(2)} > -1.78): 추가 검토 신호 (확정 분식 판정 아님)`);
    }
    if (F(indicators.altmanZScore) && indicators.altmanZScore < 1.81) {
      analyticalSignals.push(`Altman Z-Score(${indicators.altmanZScore.toFixed(2)} < 1.81): 계속기업·재무건전성 추가 검토 신호`);
    }
    if (indicators.bsBalanced === false) {
      analyticalSignals.push('재무상태표 항등식 불일치(fi623Integrity): 공시 원자료 정합성 우선 확인 필요');
    }

    return {
      ok: true,
      standard: KSA_ISA_STANDARDS.RMM,
      totalRisks: matrix.length,
      significantRiskCount: matrix.filter((r) => r.significantRisk).length,
      highRmmCount: matrix.filter((r) => r.combinedRmm === 'HIGH').length,
      analyticalSignals,
      matrix,
      disclaimer: EDUCATIONAL_DISCLAIMER,
    };
  }

  // ---------------------------------------------------------------------------
  // 3. Responsive Audit Procedures (KSA/ISA 330)
  // ---------------------------------------------------------------------------
  function planProcedures(rmmResult) {
    if (!rmmResult?.ok || !Array.isArray(rmmResult.matrix) || !rmmResult.matrix.length) {
      return { ok: false, error: '유효한 RMM 평가 결과가 필요합니다.' };
    }
    const procedures = [];
    for (const r of rmmResult.matrix) {
      const steps = [];
      // ISA 330.8: Test of controls when relying on operating effectiveness (CR !== HIGH)
      if (r.controlRisk !== 'HIGH') {
        steps.push({
          type: 'TEST_OF_CONTROLS',
          timing: 'INTERIM_AND_ROLLFORWARD',
          description: `${r.account} 관련 주요 내부통제 설계 및 운영효과성 모의 점검`,
        });
      }
      // ISA 330.18: Substantive procedures required for every material class/balance
      steps.push({
        type: 'SUBSTANTIVE_ANALYTICAL',
        timing: 'YEAR_END',
        description: `${r.account} 전기 대비 추세·비율 분석 및 기대치 대사 (${r.assertions.join(', ')})`,
      });
      // ISA 330.21: Test of details specifically required for Significant Risks
      if (r.significantRisk || r.combinedRmm !== 'LOW') {
        steps.push({
          type: 'TEST_OF_DETAILS',
          timing: 'YEAR_END',
          mandatoryForSignificantRisk: r.significantRisk,
          description: `${r.account} 표본 세부테스트(원천 전표·외부증빙 대사 시뮬레이션, ${r.assertions.join(', ')})`,
        });
      }

      procedures.push({
        rmmId: r.id,
        account: r.account,
        combinedRmm: r.combinedRmm,
        significantRisk: r.significantRisk,
        assertions: r.assertions,
        hasSubstantive: steps.some((s) => s.type === 'SUBSTANTIVE_ANALYTICAL' || s.type === 'TEST_OF_DETAILS'),
        hasTestOfDetails: steps.some((s) => s.type === 'TEST_OF_DETAILS'),
        steps,
      });
    }

    return {
      ok: true,
      standard: KSA_ISA_STANDARDS.RESPONSES,
      procedureCount: procedures.length,
      mockProcedureChecklistPassed: procedures.every((p) => p.hasSubstantive && (!p.significantRisk || p.hasTestOfDetails)),
      complianceDisclaimer: COMPLIANCE_DISCLAIMER,
      procedures,
    };
  }

  // ---------------------------------------------------------------------------
  // 4. Deterministic Seeded Audit Sampling (KSA/ISA 530)
  // ---------------------------------------------------------------------------
  function designSample(population, opts = {}) {
    if (!Array.isArray(population) || !population.length) {
      return { ok: false, error: '표본 선정 대상 모집단(population)이 비어 있습니다.' };
    }
    const method = String(opts.method || 'MONETARY_UNIT').trim().toUpperCase();
    if (!['MONETARY_UNIT', 'STRATIFIED_RANDOM'].includes(method)) {
      return { ok: false, error: `지원하지 않는 표본 선정 방식(${method})입니다.` };
    }
    const seed = Number.isInteger(opts.seed) ? opts.seed : 20260660;
    const pm = toBigIntAmount(opts.performanceMateriality ?? 0n);
    if (pm === null || pm < 0n) {
      return { ok: false, error: '유효한 수행중요성(performanceMateriality)이 필요합니다.' };
    }

    const normalized = population.map((item, idx) => {
      const amt = toBigIntAmount(item?.amount);
      if (amt === null) throw Error(`${idx + 1}번째 모집단 항목의 금액이 유효하지 않습니다.`);
      const absAmt = amt < 0n ? -amt : amt;
      return {
        id: String(item?.id || `ITEM-${idx + 1}`),
        amount: amt,
        absAmount: absAmt,
        meta: item?.meta || null,
      };
    });

    const totalPopAbs = normalized.reduce((s, x) => s + x.absAmount, 0n);
    const highValue = pm > 0n ? normalized.filter((x) => x.absAmount >= pm) : [];
    const residual = pm > 0n ? normalized.filter((x) => x.absAmount < pm) : normalized.slice();
    const targetSampleSize = Math.max(
      1,
      Math.min(residual.length, Number.isInteger(opts.sampleSize) && opts.sampleSize > 0 ? opts.sampleSize : Math.min(25, residual.length))
    );

    const rng = mulberry32(seed);
    const sampledResidual = [];
    let samplingInterval = null;
    let randomStart = null;
    const hitCounts = new Map();

    if (residual.length > 0) {
      if (method === 'MONETARY_UNIT') {
        const resTotal = residual.reduce((s, x) => s + x.absAmount, 0n);
        if (resTotal > 0n) {
          const interval = resTotal / BigInt(targetSampleSize) || 1n;
          samplingInterval = interval.toString();
          // Exact unbiased uniform random start in [1n, interval] for arbitrarily large BigInt intervals
          const start = uniformBigIntZeroBased(interval, rng) + 1n;
          randomStart = start.toString();
          let cum = 0n;
          let nextTarget = start;
          for (const item of residual) {
            cum += item.absAmount;
            let hits = 0;
            while (nextTarget <= cum) {
              hits++;
              nextTarget += interval;
            }
            if (hits > 0) {
              hitCounts.set(item.id, hits);
              sampledResidual.push(item);
            }
          }
        }
      } else {
        // Deterministic Fisher-Yates seeded shuffle on residual stratum
        const pool = residual.slice();
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        sampledResidual.push(...pool.slice(0, targetSampleSize));
      }
    }

    const selected = [
      ...highValue.map((x) => ({ id: x.id, amount: x.amount.toString(), stratum: 'HIGH_VALUE_100PCT', selectionHits: 1 })),
      ...sampledResidual.map((x) => ({ id: x.id, amount: x.amount.toString(), stratum: method, selectionHits: hitCounts.get(x.id) || 1 })),
    ];
    const selectedAbs = [...highValue, ...sampledResidual].reduce((s, x) => s + x.absAmount, 0n);
    const coveragePct = totalPopAbs > 0n ? Number((selectedAbs * 10000n) / totalPopAbs) / 100 : 0;

    return {
      ok: true,
      standard: KSA_ISA_STANDARDS.SAMPLING,
      method,
      seed,
      populationCount: normalized.length,
      populationAbsTotal: totalPopAbs.toString(),
      highValueCount: highValue.length,
      sampledResidualCount: sampledResidual.length,
      selectedCount: selected.length,
      samplingInterval,
      randomStart,
      coveragePct,
      selected,
    };
  }

  // ---------------------------------------------------------------------------
  // 5. Audit Evidence Evaluation (KSA/ISA 500 + V65.1 Filing Identity Reuse)
  // ---------------------------------------------------------------------------
  function evaluateEvidence(evList, filingContext = null) {
    if (!Array.isArray(evList) || !evList.length) {
      return { ok: false, error: '평가할 감사증거 목록이 필요합니다.' };
    }
    const evaluated = [];
    for (let i = 0; i < evList.length; i++) {
      const ev = evList[i];
      if (!ev || typeof ev !== 'object') return { ok: false, error: `${i + 1}번째 증거 항목이 유효하지 않습니다.` };
      const sourceKind = String(ev.sourceKind || 'CLIENT_INQUIRY').trim().toUpperCase();
      const relSpec = EVIDENCE_RELIABILITY[sourceKind];
      if (!relSpec) return { ok: false, error: `지원하지 않는 감사증거 유형(${sourceKind})입니다.` };
      const description = String(ev.description || '').trim();
      if (!description) return { ok: false, error: `${i + 1}번째 감사증거 설명이 필요합니다.` };

      let filingIdentity = null;
      let verificationStatus = sourceKind === 'EXTERNAL_CONFIRMATION' ? 'DECLARED' : 'DECLARED';
      if (ev.filingReceipt && window.fi65Research?.verifyFilingIdentity) {
        filingIdentity = window.fi65Research.verifyFilingIdentity(
          {
            filingReceipt: ev.filingReceipt,
            corpCode: ev.corpCode || filingContext?.meta?.code || null,
            cik: ev.cik || filingContext?.meta?.cik || null,
            fiscalYear: ev.fiscalYear || filingContext?.meta?.year || null,
            fs: ev.fs || filingContext?.meta?.fs || null,
            source: ev.source || filingContext?.meta?.source || null,
          },
          filingContext
        );
        verificationStatus = filingIdentity.verificationStatus;
      }

      evaluated.push({
        id: String(ev.id || `EV-${i + 1}`),
        rmmId: ev.rmmId ? String(ev.rmmId) : null,
        sourceKind,
        reliabilityRank: relSpec.rank,
        reliabilityLabel: relSpec.label,
        description,
        filingReceipt: ev.filingReceipt ? String(ev.filingReceipt).trim() : null,
        verificationStatus,
        filingIdentity,
        corroborationRequired: relSpec.rank <= 1,
      });
    }

    const inquiryOnly = evaluated.every((e) => e.reliabilityRank <= 1);
    return {
      ok: true,
      standard: KSA_ISA_STANDARDS.EVIDENCE,
      count: evaluated.length,
      verifiedCount: evaluated.filter((e) => e.verificationStatus === 'VERIFIED').length,
      declaredCount: evaluated.filter((e) => e.verificationStatus === 'DECLARED').length,
      unverifiedCount: evaluated.filter((e) => e.verificationStatus === 'UNVERIFIED').length,
      inquiryOnlyWarning: inquiryOnly
        ? '질의(Inquiry) 단독으로는 KSA/ISA 500 충분하고 적합한 감사증거가 될 수 없습니다.'
        : null,
      items: evaluated,
    };
  }

  // ---------------------------------------------------------------------------
  // 6. Misstatement Aggregation (KSA/ISA 450 + BigInt + V54 Separation + Qualitative Judgment)
  // ---------------------------------------------------------------------------
  function aggregateMisstatements(items, materiality, judgmentOpts = {}) {
    if (!Array.isArray(items)) {
      return { ok: false, error: '왜곡표시 목록 배열이 필요합니다.' };
    }
    const om = toBigIntAmount(materiality?.overallMateriality);
    const pm = toBigIntAmount(materiality?.performanceMateriality);
    const ctt = toBigIntAmount(materiality?.clearlyTrivial ?? 0n);
    if (om === null || om <= 0n || pm === null || pm <= 0n || ctt === null || ctt < 0n) {
      return { ok: false, error: '유효한 중요성 기준(OM/PM/CTT)이 필요합니다.' };
    }

    let candidateAbsSum = 0n;
    let candidateCount = 0;

    let confirmedFactualNet = 0n;
    let confirmedJudgmentalNet = 0n;
    let confirmedProjectedNet = 0n;
    let confirmedUncorrectedNet = 0n;
    let confirmedUncorrectedAbs = 0n;
    let confirmedUncorrectedCount = 0;
    let correctedCount = 0;
    let trivialCount = 0;
    const qualitativeFlags = [];

    const classified = [];
    for (let i = 0; i < items.length; i++) {
      const m = items[i];
      if (!m || typeof m !== 'object') return { ok: false, error: `${i + 1}번째 왜곡표시 항목이 유효하지 않습니다.` };
      const amt = toBigIntAmount(m.amount);
      if (amt === null) return { ok: false, error: `${i + 1}번째 왜곡표시 금액이 유효하지 않습니다.` };
      const absAmt = amt < 0n ? -amt : amt;
      const status = String(m.status || 'CANDIDATE').trim().toUpperCase();
      const category = String(m.category || 'FACTUAL').trim().toUpperCase();
      if (!['CANDIDATE', 'CONFIRMED_UNCORRECTED', 'CORRECTED'].includes(status)) {
        return { ok: false, error: `허용되지 않은 왜곡표시 상태(${status})입니다.` };
      }
      if (!['FACTUAL', 'JUDGMENTAL', 'PROJECTED'].includes(category)) {
        return { ok: false, error: `허용되지 않은 KSA/ISA 450 왜곡표시 유형(${category})입니다.` };
      }

      const qualitativeFactors = (Array.isArray(m.qualitativeFactors) ? m.qualitativeFactors : [])
        .map((x) => String(x || '').trim())
        .filter(Boolean);
      const qualitativeMaterial = Boolean(m.qualitativeMaterial || qualitativeFactors.length > 0);
      // KSA/ISA 450.A16: Items with qualitative significance are NEVER silently dismissed as clearly trivial
      const clearlyTrivial = absAmt < ctt && !qualitativeMaterial;

      const row = {
        id: String(m.id || `MS-${i + 1}`),
        account: String(m.account || '미지정'),
        status,
        category,
        amount: amt.toString(),
        absAmount: absAmt.toString(),
        clearlyTrivial,
        qualitativeMaterial,
        qualitativeFactors,
        qualitativeRationale: String(m.qualitativeRationale || '').trim() || null,
        description: String(m.description || '').trim(),
      };
      classified.push(row);

      if (status === 'CANDIDATE') {
        candidateAbsSum += absAmt;
        candidateCount++;
        continue;
      }
      if (status === 'CORRECTED') {
        correctedCount++;
        continue;
      }
      if (qualitativeMaterial) {
        qualitativeFlags.push({
          id: row.id,
          account: row.account,
          amount: row.amount,
          factors: qualitativeFactors,
          rationale: row.qualitativeRationale,
        });
      }
      if (clearlyTrivial) {
        trivialCount++;
        continue;
      }

      confirmedUncorrectedCount++;
      confirmedUncorrectedNet += amt;
      confirmedUncorrectedAbs += absAmt;
      if (category === 'FACTUAL') confirmedFactualNet += amt;
      else if (category === 'JUDGMENTAL') confirmedJudgmentalNet += amt;
      else confirmedProjectedNet += amt;
    }

    const absNetConfirmed = confirmedUncorrectedNet < 0n ? -confirmedUncorrectedNet : confirmedUncorrectedNet;
    let quantitativeConclusion = 'BELOW_PM';
    if (absNetConfirmed >= om || confirmedUncorrectedAbs >= om) {
      quantitativeConclusion = 'EXCEEDS_OM_MATERIAL';
    } else if (absNetConfirmed >= pm || confirmedUncorrectedAbs >= pm) {
      quantitativeConclusion = 'EXCEEDS_PM_BELOW_OM';
    }

    const hasQualitativeMateriality = qualitativeFlags.length > 0;
    const overallEducationalAssessment =
      quantitativeConclusion === 'EXCEEDS_OM_MATERIAL'
        ? 'EXCEEDS_OM_MATERIAL'
        : (hasQualitativeMateriality ? 'QUALITATIVELY_MATERIAL_REVIEW_REQUIRED' : quantitativeConclusion);

    return {
      ok: true,
      standard: KSA_ISA_STANDARDS.MISSTATEMENTS,
      separationPolicy: 'V54/AGENTS.md §2.5 원칙: 후보(CANDIDATE) 금액과 확정 미수정(CONFIRMED_UNCORRECTED) 금액은 절대 합산하지 않습니다.',
      candidate: {
        count: candidateCount,
        absoluteSum: candidateAbsSum.toString(),
        note: '중복 가능 등록 후보 단순합 — 확정 미수정 집계와 합산 금지',
      },
      confirmedUncorrected: {
        count: confirmedUncorrectedCount,
        netSum: confirmedUncorrectedNet.toString(),
        absoluteSum: confirmedUncorrectedAbs.toString(),
        byCategory: {
          FACTUAL: confirmedFactualNet.toString(),
          JUDGMENTAL: confirmedJudgmentalNet.toString(),
          PROJECTED: confirmedProjectedNet.toString(),
        },
      },
      correctedCount,
      excludedClearlyTrivialCount: trivialCount,
      combinedCandidateAndConfirmed: undefined, // Strictly prohibited
      thresholds: {
        overallMateriality: om.toString(),
        performanceMateriality: pm.toString(),
        clearlyTrivial: ctt.toString(),
      },
      conclusion: quantitativeConclusion,
      quantitativeConclusion,
      hasQualitativeMateriality,
      qualitativeFlags,
      overallEducationalAssessment,
      professionalJudgmentNote: String(judgmentOpts?.professionalJudgmentNote || '').trim() || '양적 기준과 질적 특성(부채약정·손익전환·부정·특수관계자 등)을 함께 평가하는 전문가 판단이 필수입니다(KSA/ISA 450.11).',
      items: classified,
      disclaimer: EDUCATIONAL_DISCLAIMER,
    };
  }

  // ---------------------------------------------------------------------------
  // 7. Working Paper Assembly, SHA-256 Hash & Account-Scoped Storage (KSA/ISA 230)
  // ---------------------------------------------------------------------------
  function assembleWorkingPaper(engagement) {
    if (!engagement || typeof engagement !== 'object') {
      return { ok: false, error: '감사조서 생성을 위한 engagement 객체가 필요합니다.' };
    }
    const meta = engagement.meta && typeof engagement.meta === 'object' ? engagement.meta : {};
    const companyName = String(meta.name || '').trim();
    if (!companyName) return { ok: false, error: '기업명(meta.name)이 필요합니다.' };

    const timestamp = String(engagement.assembledAt || new Date().toISOString());
    const core = {
      format: FORMAT,
      version: VERSION,
      standard: KSA_ISA_STANDARDS.DOCUMENTATION,
      educationalMockAuditOnly: true,
      disclaimer: EDUCATIONAL_DISCLAIMER,
      assembledAt: timestamp,
      meta: {
        name: companyName,
        code: meta.code || null,
        year: meta.year || null,
        fs: meta.fs || 'CFS',
        currency: meta.currency || 'KRW',
        source: meta.source || '미확인',
        rceptNo: meta.rceptNo || null,
        provenanceStatus: meta.provenanceStatus || 'UNVERIFIED',
      },
      materiality: engagement.materiality || null,
      rmm: engagement.rmm || null,
      procedures: engagement.procedures || null,
      sampling: engagement.sampling || null,
      evidence: engagement.evidence || null,
      misstatements: engagement.misstatements || null,
      signoff: {
        preparer: String(engagement.signoff?.preparer || '학습자(모의감사 작성자)'),
        reviewer: String(engagement.signoff?.reviewer || '미검토 (교육용)'),
        status: engagement.signoff?.status === 'REVIEWED' ? 'REVIEWED' : 'PREPARED',
      },
    };

    const serialized = JSON.stringify(core);
    const quickChecksum = fnv1aHex(serialized);
    return {
      ok: true,
      workingPaper: {
        id: `WP-${Date.now()}-${quickChecksum}`,
        ...core,
        quickChecksum,
        checksumNote: 'quickChecksum(FNV-1a 32-bit)은 우발적 손상 탐지용이며, 암호학적 무결성은 computeWorkingPaperHash(SHA-256)를 사용합니다.',
      },
    };
  }

  async function computeWorkingPaperHash(wp) {
    if (!wp || typeof wp !== 'object') return null;
    const { quickChecksum: _q, sha256: _s, id: _i, checksumNote: _n, ...core } = wp;
    return sha256Hex(JSON.stringify(core));
  }

  function loadStore(scope) {
    try {
      const raw = localStorage.getItem(storageKey(scope));
      if (!raw) return { format: FORMAT, version: VERSION, engagements: {} };
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.format !== FORMAT || typeof parsed.engagements !== 'object' || Array.isArray(parsed.engagements)) {
        return { format: FORMAT, version: VERSION, engagements: {} };
      }
      return parsed;
    } catch {
      return { format: FORMAT, version: VERSION, engagements: {} };
    }
  }

  function saveWorkingPaper(companyKey, wp, scope) {
    const key = String(companyKey || '').trim();
    if (!key || !wp || wp.format !== FORMAT) {
      return { ok: false, error: '유효한 companyKey 및 FI_AUDIT_V66_1 감사조서가 필요합니다.' };
    }
    const store = loadStore(scope);
    if (!Object.hasOwn(store.engagements, key) && Object.keys(store.engagements).length >= MAX_ENGAGEMENTS) {
      return { ok: false, error: `모의감사 조서 최대 저장 개수(${MAX_ENGAGEMENTS}건)를 초과했습니다.` };
    }
    store.engagements[key] = wp;
    store.updatedAt = new Date().toISOString();
    const raw = JSON.stringify(store);
    if (raw.length > MAX_STORAGE_BYTES) {
      return { ok: false, error: '모의감사 저장소 크기 한도(2MB)를 초과했습니다.' };
    }
    const sk = storageKey(scope);
    const prev = localStorage.getItem(sk);
    try {
      localStorage.setItem(sk, raw);
      return { ok: true, key: sk, bytes: raw.length, quickChecksum: fnv1aHex(raw) };
    } catch (e) {
      if (prev !== null) {
        try { localStorage.setItem(sk, prev); } catch {}
      }
      return { ok: false, error: e?.message || '모의감사 조서 저장 실패' };
    }
  }

  function getWorkingPaper(companyKey, scope) {
    const store = loadStore(scope);
    return store.engagements[String(companyKey || '').trim()] || null;
  }

  // ---------------------------------------------------------------------------
  // 7B. Owner-Isolated Recovery & Authenticated Cloud Sync (fi_research_workspace_v41)
  // ---------------------------------------------------------------------------
  function saveStoreDirect(store, scope) {
    if (!store || store.format !== FORMAT || typeof store.engagements !== 'object' || Array.isArray(store.engagements)) {
      return { ok: false, error: '유효하지 않은 V66 모의감사 저장소 구조입니다.' };
    }
    const raw = JSON.stringify({ ...store, version: VERSION, updatedAt: new Date().toISOString() });
    if (raw.length > MAX_STORAGE_BYTES) {
      return { ok: false, error: '모의감사 저장소 크기 한도(2MB)를 초과했습니다.' };
    }
    const sk = storageKey(scope);
    const prev = localStorage.getItem(sk);
    try {
      localStorage.setItem(sk, raw);
      return { ok: true, key: sk, bytes: raw.length, quickChecksum: fnv1aHex(raw) };
    } catch (e) {
      if (prev !== null) {
        try { localStorage.setItem(sk, prev); } catch {}
      }
      return { ok: false, error: e?.message || '모의감사 저장소 저장 실패' };
    }
  }

  function saveRecoveryCheckpoint(scope, reason, storeObj) {
    const rk = recoveryKey(scope);
    try {
      const prev = JSON.parse(localStorage.getItem(rk) || '[]');
      const list = Array.isArray(prev) ? prev : [];
      const entry = {
        id: `AUDREC-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        at: new Date().toISOString(),
        reason: String(reason || 'audit-sync-checkpoint'),
        scope: String(scope || currentScope()),
        store: storeObj || loadStore(scope),
      };
      const next = [entry, ...list].slice(0, MAX_RECOVERY);
      localStorage.setItem(rk, JSON.stringify(next));
      return { ok: true, checkpoint: entry, count: next.length };
    } catch (e) {
      return { ok: false, error: e?.message || '모의감사 복구 지점 저장 실패' };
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
    if (!target || !target.store || target.store.format !== FORMAT) {
      return { ok: false, error: '유효한 모의감사 복구 지점을 찾을 수 없습니다.' };
    }
    const saved = saveStoreDirect(target.store, scope);
    if (!saved.ok) return saved;
    return { ok: true, restoredId: target.id, engagementCount: Object.keys(target.store.engagements || {}).length };
  }

  const auditSync = {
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
    saveRecoveryCheckpoint,
    listRecoveryCheckpoints,
    restoreRecoveryCheckpoint,
  };

  // ---------------------------------------------------------------------------
  // 8. Lazy Terminal UI (Mounted ONLY on research / auditRisk pages)
  // ---------------------------------------------------------------------------
  let mounted = false;

  function ensurePanel() {
    if (mounted) return document.getElementById('fi66AuditPanel');
    const host = document.getElementById('fi13Panel');
    if (!host) return null;
    mounted = true;

    const section = document.createElement('section');
    section.id = 'fi66AuditPanel';
    section.className = 'fi65-panel fi66-audit-panel';
    section.setAttribute('aria-label', 'V66 Audit Intelligence — Educational Mock Audit');
    section.innerHTML = `
      <div class="fi65-head">
        <div>
          <h3>V66 Audit Intelligence · 통합 모의감사 워크플로 (KSA/ISA)</h3>
          <small>중요성(320) → 주장·RMM(315/240) → 감사절차(330) → 표본(530) → 증거(500) → 왜곡표시(450) → 조서(230)</small>
        </div>
        <div class="fi65-badges" id="fi66Badges">
          <span class="fi65-pill fi65-pill-warn">학습·연구용 모의감사 전용</span>
          <span class="fi65-pill fi65-pill-declared">KSA/ISA 기준 연계</span>
        </div>
      </div>
      <div class="notice warn" role="note">${esc(EDUCATIONAL_DISCLAIMER)}</div>
      <div class="fi65-card" id="fi66SummaryCard"></div>
    `;
    host.appendChild(section);
    return section;
  }

  function renderPanel() {
    const panel = ensurePanel();
    if (!panel) return;
    const card = document.getElementById('fi66SummaryCard');
    if (!card) return;
    const rows = typeof data !== 'undefined' && Array.isArray(data) ? data : [];
    const curInfo = typeof info !== 'undefined' && info ? info : {};
    const prov = window.fi65Research?.verifyProvenance ? window.fi65Research.verifyProvenance(rows, curInfo) : null;
    const ck = window.fi65Research?.makeCompanyKey ? window.fi65Research.makeCompanyKey(prov || curInfo) : 'default';
    const savedWp = getWorkingPaper(ck);

    card.innerHTML = `
      <h4>모의감사 진행 요약 <span class="fi65-tag-assump">Mock Audit</span></h4>
      <p class="muted">대상: ${esc(prov?.name || curInfo.name || '미선택')} · 출처: ${esc(prov?.status || 'UNVERIFIED')} · 저장된 V66 감사조서: ${savedWp ? esc(savedWp.id) + ' (' + esc(savedWp.signoff?.status || 'PREPARED') + ')' : '없음'}</p>
      <div class="fi65-actions">
        <button type="button" id="fi66RunQuickMock">KSA/ISA 모의감사 요약 생성</button>
      </div>
      <div id="fi66QuickOut" class="muted" style="margin-top:8px;"></div>
    `;

    document.getElementById('fi66RunQuickMock')?.addEventListener('click', () => {
      const out = document.getElementById('fi66QuickOut');
      const revRaw = prov?.baseRevRaw && prov.baseRevRaw > 0 ? prov.baseRevRaw : 100000000000;
      const mat = computeMateriality({ benchmarkType: 'REVENUE', benchmarkAmount: Math.round(revRaw), ratePct: 1.0, pmRatioPct: 75, cttRatioPct: 5 });
      const rmm = buildRmmAssessment([
        { id: 'RMM-REV', account: '매출액', fsArea: 'TRANSACTION', assertions: ['OCCURRENCE', 'CUTOFF'], inherentRisk: 'HIGH', controlRisk: 'MEDIUM', isRevenue: true },
        { id: 'RMM-AR', account: '매출채권', fsArea: 'BALANCE', assertions: ['EXISTENCE', 'ACCURACY_VALUATION_ALLOCATION'], inherentRisk: 'MEDIUM', controlRisk: 'MEDIUM' },
      ], { bsBalanced: prov?.bsBalanced });
      const proc = planProcedures(rmm);
      const mis = aggregateMisstatements([], mat);
      const wpRes = assembleWorkingPaper({
        meta: {
          name: prov?.name || curInfo.name || '모의감사 대상기업',
          code: prov?.code || null,
          year: prov?.year || null,
          fs: prov?.fs || 'CFS',
          currency: prov?.currency || 'KRW',
          source: prov?.source || '미확인',
          rceptNo: prov?.rceptNo || null,
          provenanceStatus: prov?.status || 'UNVERIFIED',
        },
        materiality: mat,
        rmm,
        procedures: proc,
        misstatements: mis,
      });
      if (wpRes.ok) {
        saveWorkingPaper(ck, wpRes.workingPaper);
        if (out) {
          out.textContent = `모의감사 조서(${wpRes.workingPaper.id}) 생성 완료 · OM ${Number(mat.overallMateriality).toLocaleString('ko-KR')} · PM ${Number(mat.performanceMateriality).toLocaleString('ko-KR')} · 유의적 위험 ${rmm.significantRiskCount}건 · 절차 체크리스트: ${proc.mockProcedureChecklistPassed ? '확인됨(교육용)' : '검토 필요'}`;
        }
      }
    });
  }

  function onPageFlush(cur) {
    if (cur !== 'research') return;
    renderPanel();
  }

  window.fi66Audit = {
    version: VERSION,
    format: FORMAT,
    standards: KSA_ISA_STANDARDS,
    disclaimer: EDUCATIONAL_DISCLAIMER,
    complianceDisclaimer: COMPLIANCE_DISCLAIMER,
    assertions: { transactions: ASSERTIONS_TRANSACTIONS, balances: ASSERTIONS_BALANCES },
    storageKey,
    recoveryKey,
    uniformBigIntZeroBased,
    computeMateriality,
    buildRmmAssessment,
    planProcedures,
    designSample,
    evaluateEvidence,
    aggregateMisstatements,
    assembleWorkingPaper,
    computeWorkingPaperHash,
    loadStore,
    saveStoreDirect,
    saveWorkingPaper,
    getWorkingPaper,
    sync: auditSync,
    onPageFlush,
    renderPanel,
  };
})();
