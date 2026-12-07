/* V67.0 Advanced Valuation & M&A — APV, Residual Income, EVA, Synergy Valuation,
 * Acquisition Valuation, Maximum Bid Price, EPS Accretion/Dilution & Deal Sensitivity.
 * Prevents double-counting (tax shield, debt bridge, standalone vs synergy, one-time fees),
 * strictly distinguishes Filing Facts from Deal Assumptions, reuses existing V63/V64 engines
 * and authenticated Supabase sync (fi_research_workspace_v41) with zero DB/Secrets changes.
 */
(() => {
  'use strict';

  const VERSION = '67.0.0';
  const FORMAT = 'FI_MA_V67_1';
  const MAX_DEALS = 30;
  const MAX_RECOVERY = 5;
  const MAX_STORAGE_BYTES = 2_000_000;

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
    return 'local';
  }

  function storageKey(scope) {
    const sc = String(scope || currentScope()).trim().replace(/[^A-Za-z0-9._:/-]/g, '_') || 'local';
    return `fi.ma.v67.${sc}`;
  }

  function recoveryKey(scope) {
    const sc = String(scope || currentScope()).trim().replace(/[^A-Za-z0-9._:/-]/g, '_') || 'local';
    return `fi.ma.v67.recovery.${sc}`;
  }

  // ---------------------------------------------------------------------------
  // 1. Adjusted Present Value (APV) — Unlevered Value + PV(Tax Shield) - PV(Distress)
  // ---------------------------------------------------------------------------
  function computeApv(input) {
    if (!input || typeof input !== 'object') {
      return { ok: false, error: 'APV 계산 입력 객체가 필요합니다.' };
    }
    if (input.useWaccAsUnleveredRate === true) {
      return {
        ok: false,
        error: '이중계산 방지: 세후 WACC로 FCFF를 할인하면서 이자절세효과(PV_TS)를 별도 가산할 수 없습니다. 무차입 자기자본비용(ku)을 사용하세요.',
      };
    }
    const fcffs = Array.isArray(input.fcffs) ? input.fcffs : [];
    if (!fcffs.length || !fcffs.every(F)) {
      return { ok: false, error: '유효한 명시적 기간 FCFF 배열(fcffs)이 필요합니다.' };
    }

    // Unlevered cost of equity ku (direct or via CAPM / V63 Hamada unlevering)
    let ku = F(input.ku) ? input.ku : null;
    if (ku === null && F(input.rf) && F(input.erp)) {
      let betaU = F(input.betaUnlevered) ? input.betaUnlevered : null;
      if (betaU === null && F(input.betaLevered) && F(input.taxRate) && F(input.debtToEquity) && window.fi63Valuation?.betaUnleverRelever) {
        const bRes = window.fi63Valuation.betaUnleverRelever({
          betaLevered: input.betaLevered,
          taxRate: input.taxRate,
          debtToEquity: input.debtToEquity,
          targetDebtToEquity: 0,
        });
        if (bRes.ok) betaU = bRes.betaUnlevered;
      }
      if (F(betaU)) ku = input.rf + betaU * input.erp;
    }
    if (!F(ku) || ku <= 0) {
      return { ok: false, error: '양수의 무차입 자기자본비용(ku)이 필요합니다.' };
    }

    const g = F(input.terminalGrowth) ? input.terminalGrowth : 0;
    if (g < 0 || ku <= g) {
      return { ok: false, error: 'APV 영구성장률 조건(ku > g >= 0)을 만족해야 합니다.' };
    }

    const taxRate = F(input.taxRate) ? input.taxRate : 0;
    if (taxRate < 0 || taxRate >= 1) {
      return { ok: false, error: '유효한 법인세율(0 <= taxRate < 1)이 필요합니다.' };
    }

    // Step 1: Unlevered Enterprise Value V_U
    const n = fcffs.length;
    let pvExplicitUnlevered = 0;
    const explicitRows = [];
    for (let i = 0; i < n; i++) {
      const df = Math.pow(1 + ku, i + 1);
      const pv = fcffs[i] / df;
      pvExplicitUnlevered += pv;
      explicitRows.push({ year: i + 1, fcff: fcffs[i], pvUnlevered: pv });
    }
    const terminalUnlevered = (fcffs[n - 1] * (1 + g)) / (ku - g);
    const pvTerminalUnlevered = terminalUnlevered / Math.pow(1 + ku, n);
    const unleveredValue = pvExplicitUnlevered + pvTerminalUnlevered;

    // Step 2: PV of Interest Tax Shields
    const taxShieldBasis = String(input.taxShieldDiscountBasis || 'KD').toUpperCase();
    const rTs = F(input.taxShieldDiscountRate)
      ? input.taxShieldDiscountRate
      : (taxShieldBasis === 'KU' ? ku : (F(input.kd) ? input.kd : null));
    if (!F(rTs) || rTs <= 0) {
      return { ok: false, error: '이자절세효과 할인율(taxShieldDiscountRate 또는 kd)이 양수여야 합니다.' };
    }

    let pvExplicitTaxShield = 0;
    let lastTs = 0;
    if (Array.isArray(input.interestSchedule) && input.interestSchedule.length) {
      for (let i = 0; i < input.interestSchedule.length; i++) {
        if (!F(input.interestSchedule[i]) || input.interestSchedule[i] < 0) {
          return { ok: false, error: '이자비용 스케줄(interestSchedule)은 0 이상의 숫자여야 합니다.' };
        }
        const ts = input.interestSchedule[i] * taxRate;
        pvExplicitTaxShield += ts / Math.pow(1 + rTs, i + 1);
        lastTs = ts;
      }
    } else if (Array.isArray(input.debtSchedule) && input.debtSchedule.length && F(input.kd) && input.kd >= 0) {
      for (let i = 0; i < input.debtSchedule.length; i++) {
        if (!F(input.debtSchedule[i]) || input.debtSchedule[i] < 0) {
          return { ok: false, error: '차입금 스케줄(debtSchedule)은 0 이상의 숫자여야 합니다.' };
        }
        const ts = input.debtSchedule[i] * input.kd * taxRate;
        pvExplicitTaxShield += ts / Math.pow(1 + rTs, i + 1);
        lastTs = ts;
      }
    }

    let pvTerminalTaxShield = 0;
    const gTs = F(input.terminalTaxShieldGrowth) ? input.terminalTaxShieldGrowth : null;
    if (gTs !== null && lastTs > 0) {
      if (gTs < 0 || rTs <= gTs) {
        return { ok: false, error: '영구 이자절세 성장률 조건(rTs > gTs >= 0)을 만족해야 합니다.' };
      }
      const tsHorizon = Array.isArray(input.interestSchedule) && input.interestSchedule.length
        ? input.interestSchedule.length
        : (Array.isArray(input.debtSchedule) && input.debtSchedule.length ? input.debtSchedule.length : n);
      const tvTs = (lastTs * (1 + gTs)) / (rTs - gTs);
      pvTerminalTaxShield = tvTs / Math.pow(1 + rTs, tsHorizon);
    }
    const pvTaxShield = pvExplicitTaxShield + pvTerminalTaxShield;

    // Step 3: PV of Financial Distress Costs
    let pvDistressCost = 0;
    if (F(input.pvDistressCost)) {
      if (input.pvDistressCost < 0) return { ok: false, error: '재무곤경비용(pvDistressCost)은 0 이상이어야 합니다.' };
      pvDistressCost = input.pvDistressCost;
    } else if (F(input.distressProb) && F(input.distressCostPct)) {
      if (input.distressProb < 0 || input.distressProb > 1 || input.distressCostPct < 0 || input.distressCostPct > 1) {
        return { ok: false, error: '재무곤경 확률과 비용 비율은 [0, 1] 범위여야 합니다.' };
      }
      pvDistressCost = input.distressProb * input.distressCostPct * unleveredValue;
    }

    const enterpriseValue = unleveredValue + pvTaxShield - pvDistressCost;
    // Strict non-imputation on EV->Equity bridge: missing/null debt or bridge fields withhold equityValue instead of imputing 0
    const missingBridgeInputs = [];
    if (!F(input.debt)) missingBridgeInputs.push('debt');
    if (input.nonOpAssets === null || input.nonOpAssets === undefined || !F(input.nonOpAssets)) missingBridgeInputs.push('nonOpAssets');
    if (input.otherClaims === null || input.otherClaims === undefined || !F(input.otherClaims)) missingBridgeInputs.push('otherClaims');
    const bridgeComplete = missingBridgeInputs.length === 0;
    const equityValue = bridgeComplete ? (enterpriseValue - input.debt + input.nonOpAssets - input.otherClaims) : null;
    const shares = F(input.shares) && input.shares > 0 ? input.shares : null;
    const pricePerShare = bridgeComplete && shares ? equityValue / shares : null;

    return {
      ok: true,
      model: 'APV',
      tier: 'MODEL_OUTPUT_FROM_ASSUMPTIONS',
      unitMeta: {
        currency: String(input.currency || 'UNSPECIFIED').toUpperCase(),
        moneyUnit: String(input.moneyUnit || 'CONSISTENT_UNIT').toUpperCase(),
        shareUnit: String(input.shareUnit || 'CONSISTENT_UNIT').toUpperCase(),
      },
      ku,
      terminalGrowth: g,
      taxShieldDiscountRate: rTs,
      taxShieldDiscountBasis: taxShieldBasis,
      pvExplicitUnlevered,
      terminalUnlevered,
      pvTerminalUnlevered,
      unleveredValue,
      pvExplicitTaxShield,
      pvTerminalTaxShield,
      pvTaxShield,
      pvDistressCost,
      enterpriseValue,
      bridgeComplete,
      missingBridgeInputs,
      equityValue,
      shares,
      pricePerShare,
      explicitRows,
      doubleCountingGuards: {
        taxShieldNotInDiscountRate: true,
        debtBridgeAppliedOnce: true,
        noMissingBridgeImputation: true,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 2. Residual Income Model (Clean-Surplus Equity Valuation)
  // ---------------------------------------------------------------------------
  function computeResidualIncome(input) {
    if (!input || typeof input !== 'object') {
      return { ok: false, error: '잔여이익모형(RI) 입력 객체가 필요합니다.' };
    }
    const bvStart = input.bvStart;
    const ke = input.ke;
    const netIncomes = Array.isArray(input.netIncomes) ? input.netIncomes : [];
    if (!F(bvStart) || bvStart <= 0) return { ok: false, error: '기초 장부자본(bvStart)은 양수여야 합니다.' };
    if (!F(ke) || ke <= 0) return { ok: false, error: '자기자본비용(ke)은 양수여야 합니다.' };
    if (!netIncomes.length || !netIncomes.every(F)) return { ok: false, error: '유효한 순이익 예측 배열(netIncomes)이 필요합니다.' };

    const dividends = Array.isArray(input.dividends) ? input.dividends : null;
    const payoutRatio = F(input.payoutRatio) ? input.payoutRatio : 0;
    if (dividends && (dividends.length !== netIncomes.length || !dividends.every(F))) {
      return { ok: false, error: '배당금 배열(dividends)의 길이는 순이익 배열과 일치해야 합니다.' };
    }
    if (!dividends && (payoutRatio < 0 || payoutRatio > 1)) {
      return { ok: false, error: '배당성향(payoutRatio)은 [0, 1] 범위여야 합니다.' };
    }

    const n = netIncomes.length;
    let bv = bvStart;
    let pvExplicitRi = 0;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const ni = netIncomes[i];
      const div = dividends ? dividends[i] : Math.max(0, ni) * payoutRatio;
      const equityCharge = ke * bv;
      const ri = ni - equityCharge;
      const df = Math.pow(1 + ke, i + 1);
      const pvRi = ri / df;
      const bvEnd = bv + ni - div; // Clean-surplus relation
      pvExplicitRi += pvRi;
      rows.push({
        year: i + 1,
        bvStart: bv,
        netIncome: ni,
        dividend: div,
        equityCharge,
        residualIncome: ri,
        pvResidualIncome: pvRi,
        bvEnd,
      });
      bv = bvEnd;
    }

    const terminalMethod = String(input.terminalMethod || 'FADE_TO_ZERO').toUpperCase();
    const lastRi = rows[n - 1].residualIncome;
    let terminalRiValue = 0;
    if (terminalMethod === 'PERPETUAL_GROWTH') {
      const g = F(input.terminalGrowth) ? input.terminalGrowth : 0;
      if (g < 0 || ke <= g) return { ok: false, error: 'RI 영구성장 조건(ke > g >= 0)을 만족해야 합니다.' };
      terminalRiValue = (lastRi * (1 + g)) / (ke - g);
    } else if (terminalMethod === 'PERSISTENCE') {
      const omega = F(input.persistenceFactor) ? input.persistenceFactor : 0;
      if (omega < 0 || omega >= 1) return { ok: false, error: 'Ohlson 지속계수(persistenceFactor)는 [0, 1) 범위여야 합니다.' };
      terminalRiValue = (lastRi * omega) / (1 + ke - omega);
    } else if (terminalMethod !== 'FADE_TO_ZERO') {
      return { ok: false, error: `지원하지 않는 RI 영구가치 방식(${terminalMethod})입니다.` };
    }

    const pvTerminalRi = terminalRiValue / Math.pow(1 + ke, n);
    const equityValue = bvStart + pvExplicitRi + pvTerminalRi;
    const shares = F(input.shares) && input.shares > 0 ? input.shares : null;
    const pricePerShare = shares ? equityValue / shares : null;

    return {
      ok: true,
      model: 'RESIDUAL_INCOME',
      tier: 'MODEL_OUTPUT_FROM_ASSUMPTIONS',
      bvStart,
      ke,
      terminalMethod,
      pvExplicitRi,
      terminalRiValue,
      pvTerminalRi,
      equityValue,
      shares,
      pricePerShare,
      rows,
      doubleCountingGuards: {
        cleanSurplusEnforced: true,
        directEquityValuationNoDebtDoubleDeduction: true,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 3. Economic Value Added (EVA) — EV = IC_0 + MVA (Equivalence to FCFF)
  // ---------------------------------------------------------------------------
  function computeEva(input) {
    if (!input || typeof input !== 'object') {
      return { ok: false, error: 'EVA 계산 입력 객체가 필요합니다.' };
    }
    const icStart = input.icStart;
    const wacc = input.wacc;
    const nopats = Array.isArray(input.nopats) ? input.nopats : [];
    const reinvestments = Array.isArray(input.reinvestments) ? input.reinvestments : [];
    if (!F(icStart) || icStart <= 0) return { ok: false, error: '기초 투하자본(icStart)은 양수여야 합니다.' };
    if (!F(wacc) || wacc <= 0) return { ok: false, error: 'WACC는 양수여야 합니다.' };
    if (!nopats.length || !nopats.every(F)) return { ok: false, error: '유효한 NOPAT 배열(nopats)이 필요합니다.' };
    if (reinvestments.length !== nopats.length || !reinvestments.every(F)) {
      return { ok: false, error: '재투자 배열(reinvestments) 길이가 NOPAT 배열과 일치해야 합니다.' };
    }

    const n = nopats.length;
    let ic = icStart;
    let pvExplicitEva = 0;
    const rows = [];
    for (let i = 0; i < n; i++) {
      const nopat = nopats[i];
      const reinv = reinvestments[i];
      const capitalCharge = wacc * ic;
      const eva = nopat - capitalCharge;
      const roic = nopat / ic;
      const df = Math.pow(1 + wacc, i + 1);
      const pvEva = eva / df;
      const fcffImplied = nopat - reinv;
      const icEnd = ic + reinv;
      pvExplicitEva += pvEva;
      rows.push({
        year: i + 1,
        icStart: ic,
        nopat,
        reinvestment: reinv,
        roic,
        capitalCharge,
        eva,
        pvEva,
        fcffImplied,
        icEnd,
      });
      ic = icEnd;
    }

    const terminalMethod = String(input.terminalMethod || 'PERPETUAL_GROWTH').toUpperCase();
    const lastEva = rows[n - 1].eva;
    let terminalEvaValue = 0;
    if (terminalMethod === 'PERPETUAL_GROWTH') {
      const g = F(input.terminalGrowth) ? input.terminalGrowth : 0;
      if (g < 0 || wacc <= g) return { ok: false, error: 'EVA 영구성장 조건(wacc > g >= 0)을 만족해야 합니다.' };
      terminalEvaValue = (lastEva * (1 + g)) / (wacc - g);
    } else if (terminalMethod !== 'FADE_TO_ZERO') {
      return { ok: false, error: `지원하지 않는 EVA 영구가치 방식(${terminalMethod})입니다.` };
    }

    const pvTerminalEva = terminalEvaValue / Math.pow(1 + wacc, n);
    const mva = pvExplicitEva + pvTerminalEva;
    const enterpriseValue = icStart + mva;
    const missingBridgeInputs = [];
    if (!F(input.debt)) missingBridgeInputs.push('debt');
    if (input.nonOpAssets === null || input.nonOpAssets === undefined || !F(input.nonOpAssets)) missingBridgeInputs.push('nonOpAssets');
    if (input.otherClaims === null || input.otherClaims === undefined || !F(input.otherClaims)) missingBridgeInputs.push('otherClaims');
    const bridgeComplete = missingBridgeInputs.length === 0;
    const equityValue = bridgeComplete ? (enterpriseValue - input.debt + input.nonOpAssets - input.otherClaims) : null;
    const shares = F(input.shares) && input.shares > 0 ? input.shares : null;
    const pricePerShare = bridgeComplete && shares ? equityValue / shares : null;

    return {
      ok: true,
      model: 'EVA',
      tier: 'MODEL_OUTPUT_FROM_ASSUMPTIONS',
      unitMeta: {
        currency: String(input.currency || 'UNSPECIFIED').toUpperCase(),
        moneyUnit: String(input.moneyUnit || 'CONSISTENT_UNIT').toUpperCase(),
        shareUnit: String(input.shareUnit || 'CONSISTENT_UNIT').toUpperCase(),
      },
      icStart,
      wacc,
      terminalMethod,
      pvExplicitEva,
      terminalEvaValue,
      pvTerminalEva,
      mva,
      enterpriseValue,
      bridgeComplete,
      missingBridgeInputs,
      equityValue,
      shares,
      pricePerShare,
      rows,
      doubleCountingGuards: {
        icPlusMvaEqualsEnterpriseValue: true,
        debtBridgeAppliedOnce: true,
        noMissingBridgeImputation: true,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 4. Synergy Valuation (Strictly Incremental Deal Assumption)
  // ---------------------------------------------------------------------------
  function computeSynergies(input) {
    if (!input || typeof input !== 'object') {
      return { ok: false, error: '시너지 가치평가 입력 객체가 필요합니다.' };
    }
    if (input.alreadyInStandaloneForecast === true) {
      return {
        ok: false,
        error: '이중계산 방지: 시너지가 이미 단독(Standalone) 재무예측에 포함되어 있어 별도 시너지 가산이 차단되었습니다.',
      };
    }
    const taxRate = F(input.taxRate) ? input.taxRate : 0;
    const discountRate = input.discountRate;
    const terminalGrowth = F(input.terminalGrowth) ? input.terminalGrowth : 0;
    if (taxRate < 0 || taxRate >= 1) return { ok: false, error: '유효한 법인세율(0 <= taxRate < 1)이 필요합니다.' };
    if (!F(discountRate) || discountRate <= 0) return { ok: false, error: '시너지 할인율(discountRate)은 양수여야 합니다.' };
    if (terminalGrowth < 0 || discountRate <= terminalGrowth) {
      return { ok: false, error: '시너지 영구성장률 조건(discountRate > terminalGrowth >= 0)을 만족해야 합니다.' };
    }

    const phaseIn = Array.isArray(input.phaseInPcts) && input.phaseInPcts.length
      ? input.phaseInPcts
      : [25, 50, 75, 100, 100];
    if (!phaseIn.every((p) => F(p) && p >= 0 && p <= 100)) {
      return { ok: false, error: '시너지 실현률 스케줄(phaseInPcts)은 0–100% 범위여야 합니다.' };
    }

    const runRateCost = F(input.runRateCostSynergy) ? input.runRateCostSynergy : 0;
    const runRateRev = F(input.runRateRevenueSynergy) ? input.runRateRevenueSynergy : 0;
    const revSynergyMargin = F(input.revenueSynergyEbitMargin) ? input.revenueSynergyEbitMargin : 0;
    if (runRateCost < 0 || runRateRev < 0 || revSynergyMargin < 0 || revSynergyMargin > 1) {
      return { ok: false, error: '시너지 금액은 0 이상, 매출 시너지 EBIT 마진은 [0, 1] 범위여야 합니다.' };
    }

    const integrationCosts = Array.isArray(input.integrationCosts) ? input.integrationCosts : [];
    const n = phaseIn.length;
    let pvExplicitNetSynergy = 0;
    let pvIntegrationCosts = 0;
    const rows = [];

    for (let i = 0; i < n; i++) {
      const frac = phaseIn[i] / 100;
      const preTaxCostSyn = runRateCost * frac;
      const preTaxRevSynEbit = runRateRev * revSynergyMargin * frac;
      const grossPreTax = preTaxCostSyn + preTaxRevSynEbit;
      const grossAfterTax = grossPreTax * (1 - taxRate);
      const integPreTax = F(integrationCosts[i]) && integrationCosts[i] > 0 ? integrationCosts[i] : 0;
      const integAfterTax = integPreTax * (1 - taxRate);
      const netAfterTax = grossAfterTax - integAfterTax;
      const df = Math.pow(1 + discountRate, i + 1);
      pvExplicitNetSynergy += netAfterTax / df;
      pvIntegrationCosts += integAfterTax / df;
      rows.push({
        year: i + 1,
        phaseInPct: phaseIn[i],
        preTaxCostSyn,
        preTaxRevSynEbit,
        grossAfterTax,
        integAfterTax,
        netAfterTax,
        pvNetAfterTax: netAfterTax / df,
      });
    }

    const steadyAfterTaxSynergy = (runRateCost + runRateRev * revSynergyMargin) * (1 - taxRate);
    const terminalSynergyValue = (steadyAfterTaxSynergy * (1 + terminalGrowth)) / (discountRate - terminalGrowth);
    const pvTerminalSynergy = terminalSynergyValue / Math.pow(1 + discountRate, n);
    const pvNetSynergies = pvExplicitNetSynergy + pvTerminalSynergy;

    return {
      ok: true,
      tier: 'DEAL_ASSUMPTION',
      standaloneExcluded: true,
      discountRate,
      terminalGrowth,
      steadyAfterTaxSynergy,
      pvExplicitNetSynergy,
      pvIntegrationCosts,
      terminalSynergyValue,
      pvTerminalSynergy,
      pvNetSynergies,
      rows,
    };
  }

  // ---------------------------------------------------------------------------
  // 5. Acquisition Valuation & Maximum Bid Price (Zero-NPV Break-Even Offer)
  // ---------------------------------------------------------------------------
  function computeAcquisitionValuation(input) {
    if (!input || typeof input !== 'object') {
      return { ok: false, error: '인수가치평가 입력 객체가 필요합니다.' };
    }
    const standaloneEquity = input.standaloneTargetEquity;
    const targetShares = input.targetShares;
    const targetCurrentPrice = input.targetCurrentPrice;
    const offerPrice = input.offerPrice;
    if (!F(standaloneEquity) || standaloneEquity <= 0) return { ok: false, error: '대상기업 단독 지분가치(standaloneTargetEquity)는 양수여야 합니다.' };
    if (!F(targetShares) || targetShares <= 0) return { ok: false, error: '대상기업 희석주식수(targetShares)는 양수여야 합니다.' };
    if (!F(targetCurrentPrice) || targetCurrentPrice <= 0) return { ok: false, error: '대상기업 현재 주가(targetCurrentPrice)는 양수여야 합니다.' };
    if (!F(offerPrice) || offerPrice <= 0) return { ok: false, error: '인수 제안 주가(offerPrice)는 양수여야 합니다.' };

    // Unit consistency validation (e.g. equity in EOK vs price in WON without matching share unit)
    if (input.equityUnit && input.priceUnit && input.shareUnit) {
      const eqU = String(input.equityUnit).toUpperCase();
      const pxU = String(input.priceUnit).toUpperCase();
      const shU = String(input.shareUnit).toUpperCase();
      if (eqU === 'EOK' && pxU === 'WON' && shU === 'SHARES') {
        return {
          ok: false,
          error: '단위 불일치: 지분가치(EOK)와 주가(WON)×주식수(SHARES)의 단위가 일치하지 않습니다. 동일 단위로 환산 후 입력하세요.',
        };
      }
    }

    const missingInputs = [];
    const pvNetSynergies = F(input.pvNetSynergies) ? input.pvNetSynergies : 0;
    const transactionFees = F(input.transactionFees) && input.transactionFees >= 0 ? input.transactionFees : 0;
    const hasNetDebt = F(input.targetNetDebt);
    if (!hasNetDebt) missingInputs.push('targetNetDebt');

    const maxTotalOfferEquity = standaloneEquity + pvNetSynergies - transactionFees;
    const maxBidPerShare = maxTotalOfferEquity / targetShares;
    const offerEquityValue = offerPrice * targetShares;
    const impliedOfferEV = hasNetDebt ? (offerEquityValue + input.targetNetDebt) : null;
    const acquisitionPremiumPct = ((offerPrice - targetCurrentPrice) / targetCurrentPrice) * 100;
    const acquirerNpv = maxTotalOfferEquity - offerEquityValue;
    const withinMaxBid = offerPrice <= maxBidPerShare + 1e-9;
    const synergyCaptureByTargetPct = pvNetSynergies > 0
      ? ((offerEquityValue - standaloneEquity) / pvNetSynergies) * 100
      : null;

    return {
      ok: true,
      unitMeta: {
        currency: String(input.currency || 'UNSPECIFIED').toUpperCase(),
        equityUnit: String(input.equityUnit || 'CONSISTENT_UNIT').toUpperCase(),
        priceUnit: String(input.priceUnit || 'CONSISTENT_UNIT').toUpperCase(),
        shareUnit: String(input.shareUnit || 'CONSISTENT_UNIT').toUpperCase(),
      },
      marketDataProvenance: {
        priceSource: String(input.marketPriceSource || 'USER_SUPPLIED_INPUT'),
        asOfDate: String(input.marketPriceAsOfDate || 'UNSPECIFIED'),
        verifiedMarketFeed: false,
        tier: 'USER_SUPPLIED_MARKET_INPUT',
      },
      filingFacts: {
        targetShares,
        targetCurrentPrice,
        targetNetDebt: hasNetDebt ? input.targetNetDebt : null,
      },
      dealAssumptions: {
        standaloneTargetEquity: standaloneEquity,
        pvNetSynergies,
        transactionFees,
        offerPrice,
      },
      missingInputs,
      maxTotalOfferEquity,
      maxBidPerShare,
      offerEquityValue,
      impliedOfferEV,
      acquisitionPremiumPct,
      acquirerNpv,
      withinMaxBid,
      synergyCaptureByTargetPct,
      doubleCountingGuards: {
        noDebtDoubleCountInOfferEquity: true,
        synergyAddedOnceToStandalone: true,
        noMissingNetDebtImputation: true,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 6. EPS Accretion / Dilution (Normalized Pro-Forma + Breakeven Synergy)
  // ---------------------------------------------------------------------------
  function computeAccretionDilution(acquirerFacts, targetFacts, dealAssumptions) {
    if (!acquirerFacts || !targetFacts || !dealAssumptions) {
      return { ok: false, error: '인수기업 사실(acquirerFacts), 대상기업 사실(targetFacts), 딜 가정(dealAssumptions)이 모두 필요합니다.' };
    }
    const { netIncome: niA, shares: shA, sharePrice: pxA, taxRate: tA } = acquirerFacts;
    const { netIncome: niT, shares: shT } = targetFacts;
    if (!F(niA) || !F(shA) || shA <= 0 || !F(pxA) || pxA <= 0 || !F(tA) || tA < 0 || tA >= 1) {
      return { ok: false, error: '인수기업 공시 사실(netIncome, shares>0, sharePrice>0, 0<=taxRate<1)이 유효해야 합니다.' };
    }
    if (!F(niT) || !F(shT) || shT <= 0) {
      return { ok: false, error: '대상기업 공시 사실(netIncome, shares>0)이 유효해야 합니다.' };
    }
    // Cross-entity currency & unit validation
    if (acquirerFacts.currency && targetFacts.currency &&
        String(acquirerFacts.currency).trim().toUpperCase() !== String(targetFacts.currency).trim().toUpperCase()) {
      return {
        ok: false,
        error: `통화 불일치: 인수기업(${acquirerFacts.currency})과 대상기업(${targetFacts.currency})의 통화가 다릅니다. 동일 통화로 환산 후 입력하세요.`,
      };
    }
    if (acquirerFacts.moneyUnit && targetFacts.moneyUnit &&
        String(acquirerFacts.moneyUnit).trim().toUpperCase() !== String(targetFacts.moneyUnit).trim().toUpperCase()) {
      return {
        ok: false,
        error: `금액 단위 불일치: 인수기업(${acquirerFacts.moneyUnit})과 대상기업(${targetFacts.moneyUnit})의 단위가 다릅니다.`,
      };
    }

    const offerPrice = dealAssumptions.offerPrice;
    const cashPct = F(dealAssumptions.cashPct) ? dealAssumptions.cashPct : 0;
    const stockPct = F(dealAssumptions.stockPct) ? dealAssumptions.stockPct : 0;
    const debtPct = F(dealAssumptions.debtPct) ? dealAssumptions.debtPct : 0;
    if (!F(offerPrice) || offerPrice <= 0) return { ok: false, error: '제안 주가(offerPrice)는 양수여야 합니다.' };
    if (cashPct < 0 || stockPct < 0 || debtPct < 0 || Math.abs(cashPct + stockPct + debtPct - 100) > 1e-6) {
      return { ok: false, error: '자금조달 비중 합계(cashPct + stockPct + debtPct)는 정확히 100%여야 합니다.' };
    }

    const debtRatePct = F(dealAssumptions.debtRatePct) ? dealAssumptions.debtRatePct : 0;
    const foregoneCashYieldPct = F(dealAssumptions.foregoneCashYieldPct) ? dealAssumptions.foregoneCashYieldPct : 0;
    const preTaxSynergyY1 = F(dealAssumptions.preTaxSynergyYear1) ? dealAssumptions.preTaxSynergyYear1 : 0;
    const amortIntangibles = F(dealAssumptions.amortizationIntangibles) && dealAssumptions.amortizationIntangibles >= 0
      ? dealAssumptions.amortizationIntangibles
      : 0;
    const oneTimeFeesPreTax = F(dealAssumptions.oneTimeFeesPreTax) && dealAssumptions.oneTimeFeesPreTax >= 0
      ? dealAssumptions.oneTimeFeesPreTax
      : 0;

    const purchaseEquity = offerPrice * shT;
    const cashUsed = purchaseEquity * (cashPct / 100);
    const stockIssuedValue = purchaseEquity * (stockPct / 100);
    const newDebt = purchaseEquity * (debtPct / 100);
    const newSharesIssued = stockIssuedValue / pxA;

    const afterTaxNewDebtInterest = newDebt * (debtRatePct / 100) * (1 - tA);
    const afterTaxForegoneCashInterest = cashUsed * (foregoneCashYieldPct / 100) * (1 - tA);
    const afterTaxSynergyY1 = preTaxSynergyY1 * (1 - tA);
    const afterTaxAmortization = amortIntangibles * (1 - tA);
    const afterTaxOneTimeFees = oneTimeFeesPreTax * (1 - tA);

    const standaloneEps = niA / shA;
    const proFormaShares = shA + newSharesIssued;
    const proFormaNetIncome = niA + niT + afterTaxSynergyY1 - afterTaxNewDebtInterest - afterTaxForegoneCashInterest - afterTaxAmortization;
    const proFormaEps = proFormaNetIncome / proFormaShares;
    const accretionDilutionPerShare = proFormaEps - standaloneEps;
    const accretionDilutionPct = standaloneEps !== 0 ? (accretionDilutionPerShare / Math.abs(standaloneEps)) * 100 : null;
    const status = Math.abs(accretionDilutionPerShare) < 1e-9 ? 'NEUTRAL' : (accretionDilutionPerShare > 0 ? 'ACCRETIVE' : 'DILUTIVE');

    // Closed-form breakeven Year-1 pre-tax synergy for zero EPS dilution
    const requiredProFormaNi = standaloneEps * proFormaShares;
    const baseProFormaNiNoSyn = niA + niT - afterTaxNewDebtInterest - afterTaxForegoneCashInterest - afterTaxAmortization;
    const breakevenPreTaxSynergy = (requiredProFormaNi - baseProFormaNiNoSyn) / (1 - tA);

    const illustrativeNetIncomeWithOneTimeFees = proFormaNetIncome - afterTaxOneTimeFees;
    const illustrativeEpsWithOneTimeFees = illustrativeNetIncomeWithOneTimeFees / proFormaShares;

    return {
      ok: true,
      unitMeta: {
        currency: String(acquirerFacts.currency || targetFacts.currency || 'UNSPECIFIED').toUpperCase(),
        moneyUnit: String(acquirerFacts.moneyUnit || targetFacts.moneyUnit || 'CONSISTENT_UNIT').toUpperCase(),
      },
      marketDataProvenance: {
        acquirerPriceSource: String(acquirerFacts.marketPriceSource || 'USER_SUPPLIED_INPUT'),
        asOfDate: String(acquirerFacts.marketPriceAsOfDate || 'UNSPECIFIED'),
        verifiedMarketFeed: false,
        tier: 'USER_SUPPLIED_MARKET_INPUT',
      },
      filingFacts: { acquirer: { ...acquirerFacts }, target: { ...targetFacts } },
      dealAssumptions: { ...dealAssumptions },
      purchaseEquity,
      cashUsed,
      stockIssuedValue,
      newDebt,
      newSharesIssued,
      afterTaxNewDebtInterest,
      afterTaxForegoneCashInterest,
      afterTaxSynergyY1,
      afterTaxAmortization,
      standaloneEps,
      proFormaShares,
      proFormaNetIncome,
      proFormaEps,
      accretionDilutionPerShare,
      accretionDilutionPct,
      status,
      breakevenPreTaxSynergy,
      illustrativeIncludingOneTimeFees: {
        afterTaxOneTimeFees,
        proFormaNetIncome: illustrativeNetIncomeWithOneTimeFees,
        proFormaEps: illustrativeEpsWithOneTimeFees,
        accountingLimitation: '교육용 단순 일회성 거래비용 차감 예시이며 정식 K-IFRS/US GAAP Pro Forma 손익계산서(PPA·재고 스텝업·이연법인세 포함)가 아닙니다.',
      },
      doubleCountingGuards: {
        oneTimeFeesSeparatedFromNormalizedProForma: true,
        financingMixSumsTo100Pct: true,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // 7. 2D Deal Sensitivity (Offer Price x Stock/Cash Mix or Synergy Realization)
  // ---------------------------------------------------------------------------
  function computeDealSensitivity(opts) {
    if (!opts || typeof opts !== 'object') return { ok: false, error: '딜 민감도 설정 객체가 필요합니다.' };
    const offerPrices = Array.isArray(opts.offerPrices) ? opts.offerPrices : [];
    const stockPcts = Array.isArray(opts.stockPcts) ? opts.stockPcts : [];
    if (!offerPrices.length || !stockPcts.length) {
      return { ok: false, error: 'offerPrices 및 stockPcts 배열이 필요합니다.' };
    }
    const grid = [];
    for (const offerPrice of offerPrices) {
      const row = [];
      for (const stockPct of stockPcts) {
        const cashPct = Math.max(0, 100 - stockPct - (opts.debtPct || 0));
        const debtPct = 100 - stockPct - cashPct;
        const acq = computeAcquisitionValuation({
          standaloneTargetEquity: opts.standaloneTargetEquity,
          targetShares: opts.targetFacts.shares,
          targetCurrentPrice: opts.targetCurrentPrice,
          targetNetDebt: opts.targetNetDebt || 0,
          pvNetSynergies: opts.pvNetSynergies || 0,
          transactionFees: opts.transactionFees || 0,
          offerPrice,
        });
        const ad = computeAccretionDilution(opts.acquirerFacts, opts.targetFacts, {
          ...opts.baseDealAssumptions,
          offerPrice,
          stockPct,
          cashPct,
          debtPct,
        });
        row.push({
          offerPrice,
          stockPct,
          cashPct,
          debtPct,
          withinMaxBid: acq.ok ? acq.withinMaxBid : false,
          acquirerNpv: acq.ok ? acq.acquirerNpv : null,
          premiumPct: acq.ok ? acq.acquisitionPremiumPct : null,
          accretionDilutionPct: ad.ok ? ad.accretionDilutionPct : null,
          status: ad.ok ? ad.status : 'INVALID',
        });
      }
      grid.push(row);
    }
    return { ok: true, offerPrices, stockPcts, grid };
  }

  // ---------------------------------------------------------------------------
  // 8. Account-Scoped Storage, Recovery & Authenticated Cloud Sync (fi_research_workspace_v41)
  // ---------------------------------------------------------------------------
  function loadStore(scope) {
    try {
      const raw = localStorage.getItem(storageKey(scope));
      if (!raw) return { format: FORMAT, version: VERSION, deals: {} };
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.format !== FORMAT || typeof parsed.deals !== 'object' || Array.isArray(parsed.deals)) {
        return { format: FORMAT, version: VERSION, deals: {} };
      }
      return parsed;
    } catch {
      return { format: FORMAT, version: VERSION, deals: {} };
    }
  }

  function saveStoreDirect(store, scope) {
    if (!store || store.format !== FORMAT || typeof store.deals !== 'object' || Array.isArray(store.deals)) {
      return { ok: false, error: '유효하지 않은 V67 M&A 저장소 구조입니다.' };
    }
    const raw = JSON.stringify({ ...store, version: VERSION, updatedAt: new Date().toISOString() });
    if (raw.length > MAX_STORAGE_BYTES) return { ok: false, error: 'M&A 저장소 크기 한도(2MB)를 초과했습니다.' };
    const sk = storageKey(scope);
    const prev = localStorage.getItem(sk);
    try {
      localStorage.setItem(sk, raw);
      return { ok: true, key: sk, bytes: raw.length, quickChecksum: fnv1aHex(raw) };
    } catch (e) {
      if (prev !== null) {
        try { localStorage.setItem(sk, prev); } catch {}
      }
      return { ok: false, error: e?.message || 'M&A 저장소 저장 실패' };
    }
  }

  function saveDeal(dealKey, dealObj, scope) {
    const key = String(dealKey || '').trim();
    if (!key || !dealObj || typeof dealObj !== 'object') return { ok: false, error: '유효한 dealKey 및 딜 객체가 필요합니다.' };
    const store = loadStore(scope);
    if (!Object.hasOwn(store.deals, key) && Object.keys(store.deals).length >= MAX_DEALS) {
      return { ok: false, error: `M&A 딜 최대 저장 개수(${MAX_DEALS}건)를 초과했습니다.` };
    }
    store.deals[key] = { ...dealObj, updatedAt: new Date().toISOString() };
    return saveStoreDirect(store, scope);
  }

  function getDeal(dealKey, scope) {
    const store = loadStore(scope);
    return store.deals[String(dealKey || '').trim()] || null;
  }

  function saveRecoveryCheckpoint(scope, reason, storeObj) {
    const rk = recoveryKey(scope);
    try {
      const prev = JSON.parse(localStorage.getItem(rk) || '[]');
      const list = Array.isArray(prev) ? prev : [];
      const entry = {
        id: `MAREC-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        at: new Date().toISOString(),
        reason: String(reason || 'ma-sync-checkpoint'),
        scope: String(scope || currentScope()),
        store: storeObj || loadStore(scope),
      };
      const next = [entry, ...list].slice(0, MAX_RECOVERY);
      localStorage.setItem(rk, JSON.stringify(next));
      return { ok: true, checkpoint: entry, count: next.length };
    } catch (e) {
      return { ok: false, error: e?.message || 'M&A 복구 지점 저장 실패' };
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
      return { ok: false, error: '유효한 M&A 복구 지점을 찾을 수 없습니다.' };
    }
    const saved = saveStoreDirect(target.store, scope);
    if (!saved.ok) return saved;
    return { ok: true, restoredId: target.id, dealCount: Object.keys(target.store.deals || {}).length };
  }

  const maSync = {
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
  // 9. Lazy Terminal UI (Mounted ONLY on [data-page="valuation"])
  // ---------------------------------------------------------------------------
  let mounted = false;

  function ensurePanel() {
    if (mounted) return document.getElementById('fi67MaPanel');
    const host = document.querySelector('[data-page="valuation"]');
    if (!host) return null;
    mounted = true;

    const section = document.createElement('section');
    section.id = 'fi67MaPanel';
    section.className = 'fi65-panel fi67-ma-panel';
    section.setAttribute('aria-label', 'V67 Advanced Valuation & M&A');
    section.innerHTML = `
      <div class="fi65-head">
        <div>
          <h3>V67.0 Advanced Valuation &amp; M&amp;A</h3>
          <small>APV · Residual Income · EVA · 시너지 · 인수가치/최대입찰가 · EPS 증감(Accretion/Dilution) · 딜 민감도</small>
        </div>
        <div class="fi65-badges">
          <span class="fi65-pill fi65-pill-fact">공시 사실 분리</span>
          <span class="fi65-pill fi65-pill-assump">딜 가정 분리</span>
          <span class="fi65-pill fi65-pill-verified">이중계산 차단</span>
        </div>
      </div>
      <div class="fi65-card" id="fi67MaBody">
        <p class="muted">APV(세금절세 분리)·잔여이익(Clean-Surplus)·EVA(IC+MVA)·M&amp;A 시너지·최대입찰가·EPS 희석/증감 분석은 공시 원자료와 딜 가정을 분리하여 계산합니다.</p>
        <div class="fi65-actions">
          <button type="button" id="fi67RunDemoBtn">V67 M&amp;A 요약 시뮬레이션</button>
        </div>
        <div id="fi67DemoOut" class="muted" style="margin-top:8px;"></div>
      </div>
    `;
    host.appendChild(section);

    document.getElementById('fi67RunDemoBtn')?.addEventListener('click', () => {
      const out = document.getElementById('fi67DemoOut');
      const apv = computeApv({
        fcffs: [120, 130, 140],
        ku: 0.10,
        terminalGrowth: 0.02,
        taxRate: 0.25,
        kd: 0.05,
        debtSchedule: [400, 380, 360],
        terminalTaxShieldGrowth: 0.02,
        debt: 400,
        nonOpAssets: 0,
        otherClaims: 0,
        shares: 10,
      });
      const syn = computeSynergies({
        runRateCostSynergy: 20,
        taxRate: 0.25,
        discountRate: 0.10,
        terminalGrowth: 0.02,
        phaseInPcts: [50, 100, 100],
        integrationCosts: [10, 0, 0],
      });
      const acq = computeAcquisitionValuation({
        standaloneTargetEquity: apv.equityValue,
        targetShares: 10,
        targetCurrentPrice: 120,
        targetNetDebt: 400,
        pvNetSynergies: syn.pvNetSynergies,
        transactionFees: 15,
        offerPrice: 145,
      });
      if (out && apv.ok && syn.ok && acq.ok) {
        out.textContent = `APV EV ${apv.enterpriseValue.toFixed(1)} · 순시너지 PV ${syn.pvNetSynergies.toFixed(1)} · 최대입찰가 ${acq.maxBidPerShare.toFixed(2)} · 인수 NPV ${acq.acquirerNpv.toFixed(1)}`;
      }
    });

    return section;
  }

  function onPageFlush(cur) {
    if (cur !== 'valuation') return;
    ensurePanel();
  }

  window.fi67Ma = {
    version: VERSION,
    format: FORMAT,
    storageKey,
    recoveryKey,
    computeApv,
    computeResidualIncome,
    computeEva,
    computeSynergies,
    computeAcquisitionValuation,
    computeAccretionDilution,
    computeDealSensitivity,
    loadStore,
    saveStoreDirect,
    saveDeal,
    getDeal,
    sync: maSync,
    onPageFlush,
    ensurePanel,
  };
})();
