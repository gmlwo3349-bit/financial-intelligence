/* Financial Intelligence V71.1 — Global Valuation Engine (USD FCFF/FCFE DCF, APV, EVA, RI, Reverse DCF & Seeded Monte Carlo) */
(function () {
  'use strict';

  const VERSION = '71.1.0';
  const FORMAT = 'FI_GLOBAL_VALUATION_V711';
  const VALID_SECTORS = new Set(['nonfinancial', 'financial', 'mixed']);
  const VALID_SHARE_BASES = new Set(['actualEnding', 'weightedDiluted', 'weightedBasic', 'explicit']);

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

  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --- 1. Currency-Consistent Discount Rate & Cost of Capital Validation ---
  function validateDiscountRateCurrency(input) {
    const cfCur = normCur(input && (input.currency || input.cashFlowCurrency));
    const drCur = normCur(input && input.discountRateCurrency);
    if (!cfCur) {
      return { ok: false, error: 'MISSING_CASHFLOW_CURRENCY', message: '현금흐름 통화(currency)를 명시해야 합니다.' };
    }
    if (!drCur) {
      return { ok: false, error: 'MISSING_DISCOUNT_RATE_CURRENCY', message: '할인율 기준 통화(discountRateCurrency)를 명시해야 합니다.' };
    }
    if (cfCur !== drCur) {
      return {
        ok: false,
        error: 'DISCOUNT_RATE_CURRENCY_MISMATCH',
        message: '통화 불일치 차단: 현금흐름(' + cfCur + ')과 할인율(' + drCur + ')의 통화가 반드시 일치해야 합니다.',
      };
    }
    return { ok: true, currency: cfCur };
  }

  function computeCostOfCapital(input) {
    const curCheck = validateDiscountRateCurrency(input);
    if (!curCheck.ok) return curCheck;

    const rf = input.rf;
    const erp = input.erp;
    const beta = input.beta;
    const crp = input.crp !== undefined && input.crp !== null ? input.crp : 0;
    const kd = input.kd !== undefined && input.kd !== null ? input.kd : null;
    const wd = input.wd !== undefined && input.wd !== null ? input.wd : null;
    const tax = input.tax;

    if (!F(rf) || !F(erp) || !F(beta) || !F(crp)) {
      return { ok: false, error: 'MISSING_CAPM_INPUTS', message: '무위험이자율(rf), ERP, 베타(beta)를 모두 명시해야 합니다.' };
    }
    if (rf < 0 || erp < 0 || crp < 0) {
      return { ok: false, error: 'INVALID_CAPM_RANGE', message: 'rf, ERP, CRP는 0 이상이어야 합니다.' };
    }
    const ke = (rf + beta * erp + crp) / 100;
    if (!F(ke) || ke <= 0) {
      return { ok: false, error: 'NON_POSITIVE_KE', message: '자기자본비용 Ke는 0보다 커야 합니다.' };
    }

    let wacc = null;
    let kdAfterTax = null;
    let ku = null;
    if (kd !== null || wd !== null) {
      if (!F(kd) || !F(wd) || !F(tax)) {
        return { ok: false, error: 'MISSING_WACC_INPUTS', message: 'WACC 산출에는 kd, wd, tax가 모두 필요합니다.' };
      }
      if (kd < 0 || wd < 0 || wd > 100 || tax < 0 || tax > 100) {
        return { ok: false, error: 'INVALID_WACC_RANGE', message: 'kd>=0, 0<=wd<=100%, 0<=tax<=100% 범위를 확인하세요.' };
      }
      kdAfterTax = (kd / 100) * (1 - tax / 100);
      const w = wd / 100;
      wacc = ke * (1 - w) + kdAfterTax * w;
      if (!F(wacc) || wacc <= 0) {
        return { ok: false, error: 'NON_POSITIVE_WACC', message: 'WACC는 0보다 커야 합니다.' };
      }
      // Hamada unlevered beta -> Ku (only when wd < 100%)
      if (w < 1) {
        const de = w / (1 - w);
        const betaU = beta / (1 + (1 - tax / 100) * de);
        ku = (rf + betaU * erp + crp) / 100;
      }
    }

    return {
      ok: true,
      currency: curCheck.currency,
      ke,
      kdAfterTax,
      wacc,
      ku,
      crpPct: crp,
    };
  }

  // --- 2. Reliable Share Count Resolution ---
  function resolveShareCount(input) {
    const basis = input && input.shareBasis ? String(input.shareBasis) : 'actualEnding';
    if (!VALID_SHARE_BASES.has(basis)) {
      return { ok: false, error: 'INVALID_SHARE_BASIS', message: '허용되지 않은 주식수 기준(' + basis + ')입니다.' };
    }
    const sObj = input && input.sharesObj && typeof input.sharesObj === 'object' ? input.sharesObj : null;
    let count = null;
    if (F(input && input.shares) && input.shares > 0) {
      count = input.shares;
    } else if (sObj) {
      if (basis === 'actualEnding' && F(sObj.actualEnding) && sObj.actualEnding > 0) count = sObj.actualEnding;
      else if (basis === 'weightedDiluted' && F(sObj.weightedDiluted) && sObj.weightedDiluted > 0) count = sObj.weightedDiluted;
      else if (basis === 'weightedBasic' && F(sObj.weightedBasic) && sObj.weightedBasic > 0) count = sObj.weightedBasic;
    }
    if (!F(count) || count <= 0) {
      return {
        ok: false,
        error: 'MISSING_OR_INVALID_SHARE_COUNT',
        message: '유효한 양수 주식수(shares / ' + basis + ')가 필요합니다(임의 추정 금지).',
      };
    }
    return { ok: true, shares: count, shareBasis: basis };
  }

  // --- 3. Sector-Specific Valuation Suitability ---
  function validateSectorSuitability(sectorRaw, modelKind, opts) {
    const sector = String(sectorRaw || '').trim().toLowerCase();
    if (!VALID_SECTORS.has(sector)) {
      return {
        ok: false,
        error: 'MISSING_OR_INVALID_SECTOR',
        message: '업종 구분(sector: nonfinancial | financial | mixed)을 명시해야 합니다.',
      };
    }
    const evModels = new Set(['FCFF', 'APV', 'EVA']);
    if (sector === 'financial' && evModels.has(modelKind)) {
      return {
        ok: false,
        error: 'SECTOR_BLOCKED_FINANCIAL_EV',
        message: '금융업(' + modelKind + ' 차단): 차입금이 영업원재료인 금융기업에는 기업가치(EV) 모형을 적용할 수 없습니다. FCFE 또는 Residual Income(RI)을 사용하세요.',
      };
    }
    const warnings = [];
    if (sector === 'mixed' && evModels.has(modelKind)) {
      if (!(opts && opts.confirmMixedSector === true)) {
        return {
          ok: false,
          error: 'MIXED_SECTOR_CONFIRMATION_REQUIRED',
          message: '복합기업(금융부문 포함) 연결 ' + modelKind + '는 SOTP 분리가 권장됩니다. 참고 실행 시 confirmMixedSector: true를 명시하세요.',
        };
      }
      warnings.push('MIXED_SECTOR_SOTP_RECOMMENDED');
    }
    return { ok: true, sector, warnings };
  }

  // --- 4. Market-Data Provenance & Sample-Data Guard ---
  function validateMarketProvenance(input, required) {
    const mp = input && input.marketProvenance;
    const hasPrice = F(input && input.marketPrice) || F(input && input.targetPrice);
    const mustCheck = Boolean(required || hasPrice);
    if (!mustCheck) {
      return { ok: true, provided: false, provenance: null };
    }
    if (!mp || typeof mp !== 'object') {
      return {
        ok: false,
        error: 'MISSING_MARKET_PROVENANCE',
        message: '시장 주가·목표 주가 사용 시 marketProvenance({ asOfDate, source })를 반드시 명시해야 합니다.',
      };
    }
    const source = String(mp.source || '').trim();
    const asOfDate = String(mp.asOfDate || '').trim();
    if (!source || !isIsoDate(asOfDate)) {
      return {
        ok: false,
        error: 'INVALID_MARKET_PROVENANCE',
        message: 'marketProvenance.source 및 YYYY-MM-DD 형식의 asOfDate가 필요합니다.',
      };
    }
    return { ok: true, provided: true, provenance: { source, asOfDate } };
  }

  function validateAntiSampleContamination(input) {
    if (input && input.isSample === true && input.allowSyntheticTest !== true) {
      return { ok: false, error: 'SAMPLE_DATA_CONTAMINATION_BLOCKED', message: '가상 샘플 데이터로는 글로벌 가치평가를 실행할 수 없습니다.' };
    }
    const src = String((input && input.filingSource) || '').trim();
    if (/가상 데이터|가상 제조기업/.test(src) && !(input && input.allowSyntheticTest === true)) {
      return { ok: false, error: 'SAMPLE_DATA_CONTAMINATION_BLOCKED', message: '가상 샘플 출처가 감지되어 글로벌 가치평가를 차단했습니다.' };
    }
    return { ok: true };
  }

  // --- 5. Model 1: USD FCFF DCF ---
  function runUsdFcffDcf(input) {
    const anti = validateAntiSampleContamination(input);
    if (!anti.ok) return anti;
    const secCheck = validateSectorSuitability(input && input.sector, 'FCFF', input);
    if (!secCheck.ok) return secCheck;
    const coc = computeCostOfCapital(input || {});
    if (!coc.ok) return coc;
    if (!F(coc.wacc)) return { ok: false, error: 'MISSING_WACC_INPUTS', message: 'FCFF DCF에는 WACC 산출 입력(kd, wd, tax)이 필요합니다.' };
    const mpCheck = validateMarketProvenance(input, false);
    if (!mpCheck.ok) return mpCheck;

    const req = ['baseRev', 'growth', 'margin', 'tax', 'da', 'capex', 'nwc', 'tg'];
    for (let i = 0; i < req.length; i++) {
      if (!F(input[req[i]])) {
        return { ok: false, error: 'MISSING_REQUIRED_ASSUMPTION', field: req[i], message: '필수 가정(' + req[i] + ')을 명시하세요(임의 보간 금지).' };
      }
    }
    if (input.baseRev <= 0) return { ok: false, error: 'INVALID_BASE_REV', message: '기준 매출(baseRev)은 양수여야 합니다.' };
    if (input.growth <= -100 || input.margin > 100 || input.da < 0 || input.capex < 0 || input.nwc < 0 || input.tax < 0 || input.tax > 100) {
      return { ok: false, error: 'INVALID_OPERATING_ASSUMPTIONS', message: '영업 가정 경계 조건을 확인하세요.' };
    }
    const g = input.tg / 100;
    if (g < 0 || coc.wacc <= g) {
      return { ok: false, error: 'INVALID_TERMINAL_GROWTH', message: '영구성장률 조건(WACC > g >= 0)을 만족해야 합니다.' };
    }

    const horizon = Number.isInteger(input.horizon) && input.horizon >= 3 && input.horizon <= 10 ? input.horizon : 5;
    let rev = input.baseRev;
    const forecast = [];
    let pvExplicit = 0;
    for (let t = 1; t <= horizon; t++) {
      const prevRev = rev;
      rev = prevRev * (1 + input.growth / 100);
      const ebit = rev * (input.margin / 100);
      const nopat = ebit * (1 - input.tax / 100);
      const da = rev * (input.da / 100);
      const capex = rev * (input.capex / 100);
      const dNwc = (rev - prevRev) * (input.nwc / 100);
      const fcff = nopat + da - capex - dNwc;
      const pv = fcff / Math.pow(1 + coc.wacc, t);
      pvExplicit += pv;
      forecast.push({ year: t, rev, ebit, nopat, da, capex, dNwc, fcff, pv });
    }
    const lastFcff = forecast[horizon - 1].fcff;
    if (!(lastFcff >= 0)) {
      return { ok: false, error: 'NEGATIVE_TERMINAL_FCFF', message: '명시적 최종연도 FCFF가 음수이므로 Gordon 영구가치를 적용할 수 없습니다.' };
    }
    const tvUndiscounted = (lastFcff * (1 + g)) / (coc.wacc - g);
    const tvPv = tvUndiscounted / Math.pow(1 + coc.wacc, horizon);
    const ev = pvExplicit + tvPv;

    // Optional EV-to-Equity bridge (strictly explicit — never assumes 0 if omitted)
    const hasBridge = F(input.debt) && F(input.cash) && F(input.claims);
    let equityValue = null;
    let perShare = null;
    let shareInfo = null;
    if (hasBridge) {
      if (input.debt < 0 || input.cash < 0 || input.claims < 0) {
        return { ok: false, error: 'INVALID_BRIDGE_INPUTS', message: '부채·현금/비영업자산·기타청구권은 0 이상이어야 합니다.' };
      }
      equityValue = ev - input.debt + input.cash - input.claims;
      if (input.shares !== undefined || input.sharesObj) {
        shareInfo = resolveShareCount(input);
        if (!shareInfo.ok) return shareInfo;
        perShare = equityValue >= 0 ? equityValue / shareInfo.shares : null;
      }
    }

    const marketPrice = F(input.marketPrice) && input.marketPrice > 0 ? input.marketPrice : null;
    const upsidePct = perShare !== null && marketPrice !== null ? ((perShare / marketPrice) - 1) * 100 : null;

    // 5x5 WACC x g sensitivity (per-share if bridge + shares, else EV)
    const offsets = [-0.01, -0.005, 0, 0.005, 0.01];
    const sensitivity = offsets.map((dw) => {
      const r = coc.wacc + dw;
      return {
        wacc: r,
        cells: offsets.map((dg) => {
          const gg = g + dg;
          if (r <= 0 || gg < 0 || r <= gg) return { g: gg, value: null };
          const pvE = forecast.reduce((s, x) => s + x.fcff / Math.pow(1 + r, x.year), 0);
          const pvT = ((lastFcff * (1 + gg)) / (r - gg)) / Math.pow(1 + r, horizon);
          const cellEv = pvE + pvT;
          if (hasBridge && shareInfo && shareInfo.ok) {
            const cellEq = cellEv - input.debt + input.cash - input.claims;
            return { g: gg, value: cellEq >= 0 ? cellEq / shareInfo.shares : null };
          }
          return { g: gg, value: cellEv };
        }),
      };
    });

    return {
      ok: true,
      format: FORMAT,
      version: VERSION,
      model: 'USD_FCFF_DCF',
      currency: coc.currency,
      sector: secCheck.sector,
      warnings: secCheck.warnings,
      wacc: coc.wacc,
      ke: coc.ke,
      kdAfterTax: coc.kdAfterTax,
      terminalGrowth: g,
      horizon,
      forecast,
      pvExplicit,
      tvUndiscounted,
      tvPv,
      tvWeightPct: ev > 0 ? (tvPv / ev) * 100 : null,
      ev,
      bridgeApplied: hasBridge,
      equityValue,
      shares: shareInfo ? shareInfo.shares : null,
      shareBasis: shareInfo ? shareInfo.shareBasis : null,
      perShare,
      marketPrice,
      upsidePct,
      marketProvenance: mpCheck.provenance,
      sensitivityUnit: hasBridge && shareInfo && shareInfo.ok ? coc.currency + '/share' : coc.currency,
      sensitivity,
    };
  }

  // --- 6. Model 2: USD Direct FCFE DCF (Discounted strictly at Ke; zero debt bridge re-deduction) ---
  function runUsdFcfeDcf(input) {
    const anti = validateAntiSampleContamination(input);
    if (!anti.ok) return anti;
    const secCheck = validateSectorSuitability(input && input.sector, 'FCFE', input);
    if (!secCheck.ok) return secCheck;
    const coc = computeCostOfCapital(input || {});
    if (!coc.ok) return coc;
    const mpCheck = validateMarketProvenance(input, false);
    if (!mpCheck.ok) return mpCheck;

    const g = F(input && input.tg) ? input.tg / 100 : NaN;
    if (!F(g) || g < 0 || coc.ke <= g) {
      return { ok: false, error: 'INVALID_TERMINAL_GROWTH', message: 'FCFE 영구성장률 조건(Ke > g >= 0)을 만족해야 합니다.' };
    }

    const horizon = Number.isInteger(input.horizon) && input.horizon >= 3 && input.horizon <= 10 ? input.horizon : 5;
    let forecast = [];

    if (Array.isArray(input.explicitFcfes) && input.explicitFcfes.length >= 3) {
      // Direct FCFE schedule (ideal for financial institutions like JPM!)
      if (!input.explicitFcfes.every(F)) {
        return { ok: false, error: 'INVALID_EXPLICIT_FCFE', message: 'explicitFcfes는 모두 유한수여야 합니다.' };
      }
      for (let i = 0; i < input.explicitFcfes.length; i++) {
        const fcfe = input.explicitFcfes[i];
        forecast.push({ year: i + 1, fcfe, pv: fcfe / Math.pow(1 + coc.ke, i + 1) });
      }
    } else {
      const req = ['baseRev', 'growth', 'margin', 'tax', 'da', 'capex', 'nwc'];
      for (let i = 0; i < req.length; i++) {
        if (!F(input[req[i]])) {
          return { ok: false, error: 'MISSING_REQUIRED_ASSUMPTION', field: req[i], message: '필수 가정(' + req[i] + ')을 명시하세요(임의 보간 금지).' };
        }
      }
      if (!F(input.interestExpense) || input.interestExpense < 0) {
        return { ok: false, error: 'MISSING_INTEREST_EXPENSE', message: 'FCFE 산출에는 이자비용(interestExpense >= 0)을 명시해야 합니다.' };
      }
      if (!F(input.netBorrowing)) {
        return { ok: false, error: 'MISSING_NET_BORROWING', message: 'FCFE 산출에는 순차입 변동(netBorrowing, 유지 시 0)을 명시해야 합니다.' };
      }
      let rev = input.baseRev;
      for (let t = 1; t <= horizon; t++) {
        const prevRev = rev;
        rev = prevRev * (1 + input.growth / 100);
        const ebit = rev * (input.margin / 100);
        const ebt = ebit - input.interestExpense;
        const netIncome = ebt * (1 - input.tax / 100);
        const da = rev * (input.da / 100);
        const capex = rev * (input.capex / 100);
        const dNwc = (rev - prevRev) * (input.nwc / 100);
        const fcfe = netIncome + da - capex - dNwc + input.netBorrowing;
        forecast.push({ year: t, rev, ebit, netIncome, da, capex, dNwc, fcfe, pv: fcfe / Math.pow(1 + coc.ke, t) });
      }
    }

    const n = forecast.length;
    const lastFcfe = forecast[n - 1].fcfe;
    if (!(lastFcfe >= 0)) {
      return { ok: false, error: 'NEGATIVE_TERMINAL_FCFE', message: '최종연도 FCFE가 음수이므로 Gordon 영구가치를 적용할 수 없습니다.' };
    }
    const pvExplicit = forecast.reduce((s, x) => s + x.pv, 0);
    const tvUndiscounted = (lastFcfe * (1 + g)) / (coc.ke - g);
    const tvPv = tvUndiscounted / Math.pow(1 + coc.ke, n);
    // Direct Equity Value — NEVER subtract debt bridge again!
    const equityValue = pvExplicit + tvPv;

    let shareInfo = null;
    let perShare = null;
    if (input.shares !== undefined || input.sharesObj) {
      shareInfo = resolveShareCount(input);
      if (!shareInfo.ok) return shareInfo;
      perShare = equityValue >= 0 ? equityValue / shareInfo.shares : null;
    }

    const marketPrice = F(input.marketPrice) && input.marketPrice > 0 ? input.marketPrice : null;
    const upsidePct = perShare !== null && marketPrice !== null ? ((perShare / marketPrice) - 1) * 100 : null;

    return {
      ok: true,
      format: FORMAT,
      version: VERSION,
      model: 'USD_FCFE_DCF',
      currency: coc.currency,
      sector: secCheck.sector,
      ke: coc.ke,
      terminalGrowth: g,
      horizon: n,
      forecast,
      pvExplicit,
      tvUndiscounted,
      tvPv,
      equityValue,
      debtBridgeDeducted: false,
      shares: shareInfo ? shareInfo.shares : null,
      shareBasis: shareInfo ? shareInfo.shareBasis : null,
      perShare,
      marketPrice,
      upsidePct,
      marketProvenance: mpCheck.provenance,
    };
  }

  // --- 7. Model 3: USD APV (Delegates to verified V67 fi67Ma.computeApv) ---
  function runUsdApv(input) {
    const anti = validateAntiSampleContamination(input);
    if (!anti.ok) return anti;
    const secCheck = validateSectorSuitability(input && input.sector, 'APV', input);
    if (!secCheck.ok) return secCheck;
    const curCheck = validateDiscountRateCurrency(input || {});
    if (!curCheck.ok) return curCheck;
    if (!window.fi67Ma || typeof window.fi67Ma.computeApv !== 'function') {
      return { ok: false, error: 'V67_APV_ENGINE_UNAVAILABLE', message: 'fi67Ma.computeApv 엔진을 찾을 수 없습니다.' };
    }
    const shareInfo = (input.shares !== undefined || input.sharesObj) ? resolveShareCount(input) : null;
    if (shareInfo && !shareInfo.ok) return shareInfo;

    const raw = window.fi67Ma.computeApv({
      ...input,
      debt: input.debt !== undefined ? input.debt : input.debt0,
      nonOpAssets: input.nonOpAssets !== undefined ? input.nonOpAssets : (input.cash !== undefined ? input.cash : input.cash0),
      otherClaims: input.otherClaims !== undefined ? input.otherClaims : input.claims,
      currency: curCheck.currency,
      shares: shareInfo ? shareInfo.shares : undefined,
    });
    if (!raw || !raw.ok) return raw || { ok: false, error: 'APV_FAILED' };

    const eqVal = F(raw.equityValue) ? raw.equityValue : null;
    const perShare = eqVal !== null && eqVal >= 0 && shareInfo ? eqVal / shareInfo.shares : null;
    return {
      ...raw,
      format: FORMAT,
      version: VERSION,
      model: 'USD_APV',
      currency: curCheck.currency,
      sector: secCheck.sector,
      warnings: secCheck.warnings,
      shares: shareInfo ? shareInfo.shares : null,
      shareBasis: shareInfo ? shareInfo.shareBasis : null,
      perShare,
    };
  }

  // --- 8. Model 4: USD EVA (Delegates to verified V67 fi67Ma.computeEva) ---
  function runUsdEva(input) {
    const anti = validateAntiSampleContamination(input);
    if (!anti.ok) return anti;
    const secCheck = validateSectorSuitability(input && input.sector, 'EVA', input);
    if (!secCheck.ok) return secCheck;
    const curCheck = validateDiscountRateCurrency(input || {});
    if (!curCheck.ok) return curCheck;
    if (!window.fi67Ma || typeof window.fi67Ma.computeEva !== 'function') {
      return { ok: false, error: 'V67_EVA_ENGINE_UNAVAILABLE', message: 'fi67Ma.computeEva 엔진을 찾을 수 없습니다.' };
    }
    const shareInfo = (input.shares !== undefined || input.sharesObj) ? resolveShareCount(input) : null;
    if (shareInfo && !shareInfo.ok) return shareInfo;

    const raw = window.fi67Ma.computeEva({
      ...input,
      icStart: input.icStart !== undefined ? input.icStart : input.investedCapital0,
      debt: input.debt !== undefined ? input.debt : input.debt0,
      nonOpAssets: input.nonOpAssets !== undefined ? input.nonOpAssets : (input.cash !== undefined ? input.cash : input.cash0),
      otherClaims: input.otherClaims !== undefined ? input.otherClaims : input.claims,
      currency: curCheck.currency,
      shares: shareInfo ? shareInfo.shares : undefined,
    });
    if (!raw || !raw.ok) return raw || { ok: false, error: 'EVA_FAILED' };

    const eqVal = F(raw.equityValue) ? raw.equityValue : null;
    const perShare = eqVal !== null && eqVal >= 0 && shareInfo ? eqVal / shareInfo.shares : null;
    return {
      ...raw,
      format: FORMAT,
      version: VERSION,
      model: 'USD_EVA',
      currency: curCheck.currency,
      sector: secCheck.sector,
      warnings: secCheck.warnings,
      shares: shareInfo ? shareInfo.shares : null,
      shareBasis: shareInfo ? shareInfo.shareBasis : null,
      perShare,
    };
  }

  // --- 9. Model 5: USD Residual Income (Delegates to verified V67 fi67Ma.computeResidualIncome; supports financials!) ---
  function runUsdResidualIncome(input) {
    const anti = validateAntiSampleContamination(input);
    if (!anti.ok) return anti;
    const secCheck = validateSectorSuitability(input && input.sector, 'RI', input);
    if (!secCheck.ok) return secCheck;
    const curCheck = validateDiscountRateCurrency(input || {});
    if (!curCheck.ok) return curCheck;
    if (!window.fi67Ma || typeof window.fi67Ma.computeResidualIncome !== 'function') {
      return { ok: false, error: 'V67_RI_ENGINE_UNAVAILABLE', message: 'fi67Ma.computeResidualIncome 엔진을 찾을 수 없습니다.' };
    }
    const shareInfo = (input.shares !== undefined || input.sharesObj) ? resolveShareCount(input) : null;
    if (shareInfo && !shareInfo.ok) return shareInfo;

    const raw = window.fi67Ma.computeResidualIncome({
      ...input,
      bvStart: input.bvStart !== undefined ? input.bvStart : input.bookEquity0,
      currency: curCheck.currency,
      shares: shareInfo ? shareInfo.shares : undefined,
    });
    if (!raw || !raw.ok) return raw || { ok: false, error: 'RI_FAILED' };

    const eqVal = F(raw.equityValue) ? raw.equityValue : null;
    const perShare = eqVal !== null && eqVal >= 0 && shareInfo ? eqVal / shareInfo.shares : null;
    return {
      ...raw,
      format: FORMAT,
      version: VERSION,
      model: 'USD_RESIDUAL_INCOME',
      currency: curCheck.currency,
      sector: secCheck.sector,
      shares: shareInfo ? shareInfo.shares : null,
      shareBasis: shareInfo ? shareInfo.shareBasis : null,
      perShare,
    };
  }

  // --- 10. Model 6: USD Reverse DCF (Bisection solver for implied growth rate) ---
  function runUsdReverseDcf(input) {
    const anti = validateAntiSampleContamination(input);
    if (!anti.ok) return anti;
    const mpCheck = validateMarketProvenance(input, true);
    if (!mpCheck.ok) return mpCheck;
    if (!F(input && input.targetPrice) || input.targetPrice <= 0) {
      return { ok: false, error: 'INVALID_TARGET_PRICE', message: '양수의 목표/시장 주가(targetPrice)가 필요합니다.' };
    }
    const shareInfo = resolveShareCount(input);
    if (!shareInfo.ok) return shareInfo;

    const sector = String(input.sector || '').trim().toLowerCase();
    const useFcfe = sector === 'financial' || input.mode === 'FCFE';
    const loBound = F(input.lowGrowth) ? input.lowGrowth : -20;
    const hiBound = F(input.highGrowth) ? input.highGrowth : 50;
    if (hiBound <= loBound) {
      return { ok: false, error: 'INVALID_BRACKET', message: '탐색 성장률 상한(highGrowth)은 하한(lowGrowth)보다 커야 합니다.' };
    }

    const evalAt = (gPct) => {
      const p = { ...input, growth: gPct, shares: shareInfo.shares, shareBasis: shareInfo.shareBasis };
      const r = useFcfe ? runUsdFcfeDcf(p) : runUsdFcffDcf(p);
      if (!r.ok || !F(r.perShare)) return { ok: false, error: r.error || 'EVAL_FAILED', perShare: null };
      return { ok: true, perShare: r.perShare };
    };

    const rLo = evalAt(loBound);
    const rHi = evalAt(hiBound);
    if (!rLo.ok || !rHi.ok) {
      return { ok: false, error: rLo.error || rHi.error || 'BRACKET_EVAL_FAILED', message: '탐색 경계에서 유효한 주당 가치를 산출할 수 없습니다.' };
    }
    const fLo = rLo.perShare - input.targetPrice;
    const fHi = rHi.perShare - input.targetPrice;
    if (fLo * fHi > 0) {
      return {
        ok: false,
        error: 'TARGET_OUT_OF_BRACKET',
        message: '목표 주가가 탐색 구간([' + loBound + '%, ' + hiBound + '%]) 밖입니다.',
        lowPrice: rLo.perShare,
        highPrice: rHi.perShare,
      };
    }

    let a = loBound;
    let b = hiBound;
    let fa = fLo;
    let mid = (a + b) / 2;
    let fMid = 0;
    let midPrice = null;
    let iterations = 0;
    const tol = 1e-6;
    for (let i = 0; i < 80; i++) {
      iterations = i + 1;
      mid = (a + b) / 2;
      const rMid = evalAt(mid);
      if (!rMid.ok) return { ok: false, error: rMid.error || 'BISECTION_EVAL_FAILED' };
      midPrice = rMid.perShare;
      fMid = midPrice - input.targetPrice;
      if (Math.abs(fMid) <= tol * Math.max(1, input.targetPrice) || (b - a) <= 1e-7) break;
      if (fa * fMid <= 0) {
        b = mid;
      } else {
        a = mid;
        fa = fMid;
      }
    }

    return {
      ok: true,
      format: FORMAT,
      version: VERSION,
      model: useFcfe ? 'USD_REVERSE_FCFE_DCF' : 'USD_REVERSE_FCFF_DCF',
      currency: normCur(input.currency || input.cashFlowCurrency),
      sector,
      targetPrice: input.targetPrice,
      impliedGrowthPct: mid,
      impliedPrice: midPrice,
      residualError: fMid,
      iterations,
      converged: Math.abs(fMid) <= 1e-3 * Math.max(1, input.targetPrice),
      shares: shareInfo.shares,
      shareBasis: shareInfo.shareBasis,
      marketProvenance: mpCheck.provenance,
    };
  }

  // --- 11. Model 7: USD Seeded Correlated Monte Carlo (Mulberry32 + Box-Muller + Cholesky) ---
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function cholesky(mat) {
    const n = mat.length;
    const L = Array.from({ length: n }, () => Array(n).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let sum = 0;
        for (let k = 0; k < j; k++) sum += L[i][k] * L[j][k];
        if (i === j) {
          const diag = mat[i][i] - sum;
          if (!(diag > 0)) return null;
          L[i][j] = Math.sqrt(diag);
        } else {
          L[i][j] = (mat[i][j] - sum) / L[j][j];
        }
      }
    }
    return L;
  }

  function percentileR7(sorted, p) {
    if (!sorted.length) return null;
    const idx = p * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  }

  function runUsdMonteCarlo(input) {
    const anti = validateAntiSampleContamination(input);
    if (!anti.ok) return anti;
    const curCheck = validateDiscountRateCurrency(input || {});
    if (!curCheck.ok) return curCheck;
    const shareInfo = resolveShareCount(input);
    if (!shareInfo.ok) return shareInfo;

    const sector = String(input.sector || '').trim().toLowerCase();
    const useFcfe = sector === 'financial' || input.mode === 'FCFE';
    const secCheck = validateSectorSuitability(sector, useFcfe ? 'FCFE' : 'FCFF', input);
    if (!secCheck.ok) return secCheck;

    const draws = Number.isInteger(input.draws) && input.draws >= 50 && input.draws <= 5000 ? input.draws : 500;
    const seed = Number.isInteger(input.seed) ? input.seed : 20260711;
    const std = input.std || {};
    const sGrowth = F(std.growth) && std.growth >= 0 ? std.growth : 2.0;
    const sMargin = F(std.margin) && std.margin >= 0 ? std.margin : 1.5;
    const sRate = F(std.rate) && std.rate >= 0 ? std.rate : 0.75; // shifts rf (hence Ke & WACC)
    const sTg = F(std.tg) && std.tg >= 0 ? std.tg : 0.4;

    const corr = Array.isArray(input.corr) ? input.corr : [
      [1, 0.3, 0.1, 0.2],
      [0.3, 1, 0.0, 0.1],
      [0.1, 0.0, 1, 0.25],
      [0.2, 0.1, 0.25, 1],
    ];
    const L = cholesky(corr);
    if (!L) {
      return { ok: false, error: 'NON_PSD_CORRELATION_MATRIX', message: '상관행렬이 양정치(PSD) 조건을 만족하지 않습니다.' };
    }

    const rng = mulberry32(seed);
    const randNorm = () => {
      let u1 = rng();
      let u2 = rng();
      if (u1 < 1e-12) u1 = 1e-12;
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    };

    const validPrices = [];
    let invalidDraws = 0;
    const invalidReasons = {};

    for (let d = 0; d < draws; d++) {
      const z = [randNorm(), randNorm(), randNorm(), randNorm()];
      const e = [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j <= i; j++) e[i] += L[i][j] * z[j];
      }
      const sampleInput = {
        ...input,
        growth: input.growth + e[0] * sGrowth,
        margin: input.margin + e[1] * sMargin,
        rf: Math.max(0, input.rf + e[2] * sRate),
        tg: input.tg + e[3] * sTg,
        shares: shareInfo.shares,
        shareBasis: shareInfo.shareBasis,
      };
      const res = useFcfe ? runUsdFcfeDcf(sampleInput) : runUsdFcffDcf(sampleInput);
      if (res.ok && F(res.perShare)) {
        validPrices.push(res.perShare);
      } else {
        invalidDraws++;
        const code = (res && res.error) || 'NON_POSITIVE_EQUITY';
        invalidReasons[code] = (invalidReasons[code] || 0) + 1;
      }
    }

    validPrices.sort((a, b) => a - b);
    const mean = validPrices.length ? validPrices.reduce((s, x) => s + x, 0) / validPrices.length : null;
    const variance = validPrices.length > 1
      ? validPrices.reduce((s, x) => s + Math.pow(x - mean, 2), 0) / (validPrices.length - 1)
      : null;

    return {
      ok: validPrices.length > 0,
      error: validPrices.length > 0 ? null : 'ALL_DRAWS_INVALID',
      format: FORMAT,
      version: VERSION,
      model: useFcfe ? 'USD_MONTE_CARLO_FCFE' : 'USD_MONTE_CARLO_FCFF',
      currency: curCheck.currency,
      sector,
      seed,
      totalDraws: draws,
      validDraws: validPrices.length,
      invalidDraws,
      invalidRatePct: (invalidDraws / draws) * 100,
      invalidReasons,
      shares: shareInfo.shares,
      shareBasis: shareInfo.shareBasis,
      stats: validPrices.length ? {
        mean,
        stdDev: variance !== null ? Math.sqrt(variance) : 0,
        p10: percentileR7(validPrices, 0.10),
        p25: percentileR7(validPrices, 0.25),
        p50: percentileR7(validPrices, 0.50),
        p75: percentileR7(validPrices, 0.75),
        p90: percentileR7(validPrices, 0.90),
      } : null,
    };
  }

  // --- 12. Lazy UI Panel Mounted on [data-page="valuation"] ---
  function mountPanel() {
    const valPanel = document.getElementById('valPanel') || document.querySelector('[data-page="valuation"]');
    if (!valPanel) return null;
    let box = document.getElementById('fi711GlobalValPanel');
    if (!box) {
      box = document.createElement('section');
      box.id = 'fi711GlobalValPanel';
      box.className = 'panel';
      box.setAttribute('aria-label', 'V71.1 Global Valuation (USD)');
      box.style.marginTop = '14px';
      box.innerHTML =
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
        '<div><h3 style="margin:0;font-size:15px;">글로벌 가치평가 · V71.1 (USD FCFF · FCFE · APV · EVA · RI · Reverse DCF · Monte Carlo)</h3>' +
        '<div id="fi711Context" style="font-size:12px;color:var(--t3,#64748b);margin-top:2px;">SEC EDGAR 미국 공시 로드 시 활성화됩니다. 모든 가정은 명시 입력 필수(임의 보간·샘플 오염 차단).</div></div>' +
        '<span id="fi711Badge" class="badge">V71.1</span>' +
        '</div>' +
        '<div id="fi711Status" class="notice" role="status" style="margin:6px 0;">미국 SEC 공시를 조회한 뒤 통화 일치 할인율과 명시 가정을 입력해 실행하세요.</div>' +
        '<div id="fi711Output" style="font-size:12px;overflow-wrap:anywhere;"></div>';
      valPanel.appendChild(box);
    }
    refreshPanelContext();
    return box;
  }

  function refreshPanelContext() {
    const ctxEl = document.getElementById('fi711Context');
    const stEl = document.getElementById('fi711Status');
    if (!ctxEl || !stEl) return;
    const gs = window.fi71Global && typeof window.fi71Global.getActiveGlobalState === 'function'
      ? window.fi71Global.getActiveGlobalState()
      : null;
    if (gs && gs.active && gs.meta) {
      const m = gs.meta;
      const sh = gs.series && gs.series.latest && gs.series.latest.shares;
      const shText = sh && F(sh.actualEnding)
        ? ('기말주식수 ' + (sh.actualEnding / 1e9).toFixed(3) + 'B')
        : '주식수 미확인';
      ctxEl.textContent = m.name + ' · CIK ' + m.cik + ' · FY' + m.year + ' · ' + m.currency + ' · ' + (m.accountingStandard || '미확인') + ' · ' + shText;
      stEl.textContent = '활성 글로벌 공시 확인됨 (' + m.currency + '). 할인율 통화(' + m.currency + ')·업종·시장 출처(marketProvenance)를 명시하여 평가하세요.';
      stEl.className = 'notice';
    } else {
      ctxEl.textContent = 'SEC EDGAR 미국 공시 로드 시 활성화됩니다. 모든 가정은 명시 입력 필수(임의 보간·샘플 오염 차단).';
    }
  }

  window.addEventListener('fi-global-company-loaded', () => {
    mountPanel();
    refreshPanelContext();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      document.querySelector('.nav-item[data-target="valuation"]')?.addEventListener('click', () => mountPanel(), { once: true });
    });
  } else {
    document.querySelector('.nav-item[data-target="valuation"]')?.addEventListener('click', () => mountPanel(), { once: true });
  }

  window.fi711Valuation = {
    version: VERSION,
    format: FORMAT,
    validateDiscountRateCurrency,
    computeCostOfCapital,
    resolveShareCount,
    validateSectorSuitability,
    validateMarketProvenance,
    validateAntiSampleContamination,
    runUsdFcffDcf,
    runUsdFcfeDcf,
    runUsdApv,
    runUsdEva,
    runUsdResidualIncome,
    runUsdReverseDcf,
    runUsdMonteCarlo,
    mountPanel,
    refreshPanelContext,
  };
})();
