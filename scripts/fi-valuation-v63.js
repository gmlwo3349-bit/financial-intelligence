/* FI V63.0 — Valuation Intelligence Engine & Lazy Terminal Extensions (no-build defer module)
   Reuses global valModel / vWacc / valBase / valResult / fi623Integrity without duplicating core DCF logic.
   Enforces: FCFF/WACC & FCFE/Ke consistency, Hamada beta unlevering/relevering, strict EV-to-equity bridge,
   valid peer filtering, Reverse DCF bisection convergence, correlated seeded Monte Carlo with invalid-draw
   disclosure, sector suitability gating, zero missing-value imputation, and zero arbitrary model averaging. */
(() => {
  'use strict';

  const F = Number.isFinite;
  const escHtml = (s) => (typeof esc === 'function'
    ? esc(s)
    : String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const fmtNum = (v, d = 2) => (F(v) ? v.toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
  const fmtPct = (v, d = 2) => (F(v) ? (v * 100).toFixed(d) + '%' : '—');
  const fmtMoney = (v) => (F(v) ? v.toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '억' : '—');
  const fmtWon = (v) => (F(v) ? Math.round(v).toLocaleString('ko-KR') + '원' : '—');

  function linearQuantile(sorted, p) {
    const n = sorted.length;
    if (!n) return null;
    if (n === 1) return sorted[0];
    const idx = p * (n - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  }

  function pearsonCorrMatrix(matrixCols) {
    const k = matrixCols.length;
    const n = k ? matrixCols[0].length : 0;
    const means = matrixCols.map((col) => col.reduce((s, v) => s + v, 0) / (n || 1));
    const stds = matrixCols.map((col, i) => {
      const m = means[i];
      const ss = col.reduce((s, v) => s + (v - m) ** 2, 0);
      return Math.sqrt(ss / (n || 1));
    });
    const out = Array.from({ length: k }, () => Array(k).fill(0));
    for (let i = 0; i < k; i++) {
      for (let j = i; j < k; j++) {
        if (i === j) {
          out[i][j] = 1;
        } else if (stds[i] > 0 && stds[j] > 0 && n > 1) {
          let cov = 0;
          for (let r = 0; r < n; r++) cov += (matrixCols[i][r] - means[i]) * (matrixCols[j][r] - means[j]);
          const corr = cov / (n * stds[i] * stds[j]);
          out[i][j] = corr;
          out[j][i] = corr;
        }
      }
    }
    return out;
  }

  function mulberry32(seed) {
    let a = (Number(seed) >>> 0) || 1;
    return () => {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 1. Hamada Beta Unlevering & Relevering
  function unleverBeta({ leveredBeta, debtToEquity, taxRate }) {
    if (!F(leveredBeta)) return { ok: false, error: '유효한 레버리지 베타(leveredBeta)가 필요합니다.' };
    if (!F(debtToEquity) || debtToEquity < 0) return { ok: false, error: 'D/E 비율은 0 이상의 유한수여야 합니다.' };
    if (!F(taxRate) || taxRate < 0 || taxRate >= 100) return { ok: false, error: '유효세율은 0% 이상 100% 미만이어야 합니다.' };
    const taxDec = taxRate / 100;
    const denom = 1 + (1 - taxDec) * debtToEquity;
    const unlevered = leveredBeta / denom;
    if (!F(unlevered)) return { ok: false, error: '무레버리지 베타 계산 범위 오류' };
    return {
      ok: true,
      leveredBeta,
      debtToEquity,
      taxRate,
      unleveredBeta: unlevered,
      formula: 'Beta_U = Beta_L / (1 + (1 - T) * (D/E))',
    };
  }

  function releverBeta({ unleveredBeta, targetDebtWeight, targetTaxRate, blumeAdjust = false }) {
    if (!F(unleveredBeta)) return { ok: false, error: '유효한 무레버리지 베타(unleveredBeta)가 필요합니다.' };
    if (!F(targetDebtWeight) || targetDebtWeight < 0 || targetDebtWeight >= 100) {
      return { ok: false, error: '목표 타인자본비중(wd)은 0% 이상 100% 미만이어야 합니다 (100% 시 E=0).' };
    }
    if (!F(targetTaxRate) || targetTaxRate < 0 || targetTaxRate >= 100) {
      return { ok: false, error: '목표 세율은 0% 이상 100% 미만이어야 합니다.' };
    }
    const taxDec = targetTaxRate / 100;
    const equityWeight = 100 - targetDebtWeight;
    const targetDebtToEquity = targetDebtWeight / equityWeight;
    const rawLevered = unleveredBeta * (1 + (1 - taxDec) * targetDebtToEquity);
    const blumeOn = blumeAdjust === true;
    const levered = blumeOn ? (2 / 3) * rawLevered + (1 / 3) : rawLevered;
    return {
      ok: true,
      unleveredBeta,
      targetDebtWeight,
      targetTaxRate,
      targetDebtToEquity,
      rawLeveredBeta: rawLevered,
      blumeAdjust: blumeOn,
      leveredBeta: levered,
      formula: blumeOn
        ? 'Beta_L = (2/3) * [Beta_U * (1 + (1 - T) * D/E)] + 1/3 (Blume)'
        : 'Beta_L = Beta_U * (1 + (1 - T) * (D/E))',
    };
  }

  function peerBetaSummary(peers, targetDebtWeight, targetTaxRate, opts = {}) {
    if (!Array.isArray(peers) || !peers.length) return { ok: false, error: '피어 목록이 비어 있습니다.' };
    const seen = new Set();
    const valid = [];
    const excluded = [];
    peers.forEach((p, idx) => {
      const name = String(p?.name || `Peer-${idx + 1}`).trim();
      const key = name.toLowerCase();
      if (seen.has(key)) {
        excluded.push({ name, reason: '중복 피어 제외' });
        return;
      }
      seen.add(key);
      const u = unleverBeta({
        leveredBeta: p?.leveredBeta,
        debtToEquity: p?.debtToEquity,
        taxRate: p?.taxRate,
      });
      if (!u.ok) {
        excluded.push({ name, reason: u.error });
        return;
      }
      valid.push({ name, ...u });
    });
    if (!valid.length) return { ok: false, error: '유효한 피어 베타가 없습니다.', valid: [], excluded };
    const sorted = valid.map((v) => v.unleveredBeta).sort((a, b) => a - b);
    const medianUnlevered = linearQuantile(sorted, 0.5);
    const meanUnlevered = sorted.reduce((s, x) => s + x, 0) / sorted.length;
    const rel = releverBeta({
      unleveredBeta: medianUnlevered,
      targetDebtWeight,
      targetTaxRate,
      blumeAdjust: Boolean(opts.blumeAdjust),
    });
    if (!rel.ok) return { ok: false, error: rel.error, valid, excluded };
    return {
      ok: true,
      validCount: valid.length,
      totalCount: peers.length,
      valid,
      excluded,
      medianUnleveredBeta: medianUnlevered,
      meanUnleveredBeta: meanUnlevered,
      targetReleveredBeta: rel.leveredBeta,
      releverDetail: rel,
    };
  }

  // 2. FCFF Valuation Wrapper (Reuses existing valModel; adds optional Normalized Cash Flow & Exit Multiple TV)
  function fcffValuation(params, base, opts = {}) {
    if (typeof valModel !== 'function') return { ok: false, error: 'valModel 엔진을 찾을 수 없습니다.' };
    let baseRes;
    try {
      baseRes = valModel(params, base);
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }

    let normalized = null;
    if (opts.norm && typeof opts.norm === 'object') {
      const n = opts.norm;
      const reason = String(n.reason || '').trim();
      if (!reason) {
        normalized = { valid: false, reason: '정상화 가정 근거(reason)를 입력해야 합니다.' };
      } else {
        const revEok = base.rev / 1e8;
        let normMargin = params.margin;
        if (F(n.normMargin)) {
          normMargin = n.normMargin;
        } else if (F(n.ebitAdj)) {
          const opEok = F(base.op) ? base.op / 1e8 : (revEok * params.margin) / 100;
          normMargin = ((opEok + n.ebitAdj) / revEok) * 100;
        }
        const normCapex = F(n.maintCapexRate) ? n.maintCapexRate : params.capex;
        const normNwc = F(n.normNwcRate) ? n.normNwcRate : params.nwc;
        const normParams = { ...params, margin: normMargin, capex: normCapex, nwc: normNwc };
        try {
          const nr = valModel(normParams, base);
          normalized = {
            valid: true,
            reason,
            params: normParams,
            ev: nr.ev,
            equity: nr.equity,
            price: nr.price,
            evDeltaVsBase: nr.ev - baseRes.ev,
            equityDeltaVsBase: F(nr.equity) && F(baseRes.equity) ? nr.equity - baseRes.equity : null,
            priceDeltaVsBase: F(nr.price) && F(baseRes.price) ? nr.price - baseRes.price : null,
          };
        } catch (e) {
          normalized = { valid: false, reason: e.message || String(e) };
        }
      }
    }

    let exitValuation = null;
    if (opts.exitMultiple !== null && opts.exitMultiple !== undefined) {
      if (!F(opts.exitMultiple) || opts.exitMultiple <= 0) {
        exitValuation = { valid: false, reason: 'Exit EV/EBITDA 배수는 양수여야 합니다.' };
      } else {
        const yr5 = baseRes.forecast[4];
        const ebitda5 = yr5.ebit + yr5.da;
        if (!(ebitda5 > 0)) {
          exitValuation = { valid: false, reason: '5년 차 EBITDA가 0 이하이므로 Exit Multiple을 적용할 수 없습니다.' };
        } else {
          const tvExitUndisc = ebitda5 * opts.exitMultiple;
          const tvExitPv = tvExitUndisc / ((1 + baseRes.w.wacc) ** 5);
          const evExit = baseRes.pv + tvExitPv;
          const eqExit = baseRes.bridge ? evExit - params.debt + params.nonop - params.claims : null;
          const priceExit = baseRes.shareValue(eqExit);
          const gDen = tvExitUndisc + yr5.fcff;
          const impliedG = gDen > 0 ? (tvExitUndisc * baseRes.w.wacc - yr5.fcff) / gDen : null;
          exitValuation = {
            valid: true,
            exitMultiple: opts.exitMultiple,
            terminalEbitda: ebitda5,
            tvUndiscounted: tvExitUndisc,
            tvPv: tvExitPv,
            ev: evExit,
            equity: eqExit,
            price: priceExit,
            impliedPerpetualGrowth: F(impliedG) ? impliedG : null,
            tvSharePct: evExit > 0 ? (tvExitPv / evExit) * 100 : null,
          };
        }
      }
    }

    return {
      ok: true,
      discountBasis: 'WACC (FCFF → Enterprise Value → EV-to-Equity Bridge)',
      wacc: baseRes.w.wacc,
      ke: baseRes.w.ke,
      kdAfterTax: baseRes.w.kd,
      g: baseRes.g,
      pvExplicit: baseRes.pv,
      pvTerminal: baseRes.tv,
      ev: baseRes.ev,
      bridgeComplete: baseRes.bridge,
      equity: baseRes.equity,
      price: baseRes.price,
      forecast: baseRes.forecast,
      normalized,
      exitValuation,
      formula: 'EV = sum(FCFF_t / (1+WACC)^t) + [FCFF_5*(1+g)/(WACC-g)] / (1+WACC)^5; Equity = EV - Debt + NonOp - Claims',
    };
  }

  // 3. Direct Equity FCFE Valuation (Discounted strictly at Ke; zero debt bridge re-deduction)
  function fcfeValuation(params, base, opts = {}) {
    if (!base || !F(base.rev) || base.rev <= 0) {
      return { ok: false, error: '유효한 양수 기준 매출(base.rev)이 필요합니다.' };
    }
    const req = ['growth', 'margin', 'tax', 'da', 'capex', 'nwc', 'rf', 'erp', 'beta', 'tg'];
    if (!req.every((k) => F(params?.[k]))) {
      return { ok: false, error: 'FCFE 산출에 필요한 영업·CAPM 가정을 모두 입력하세요(결측 보간 금지).' };
    }
    if (params.growth <= -100 || params.tg < 0 || params.tg >= 100 || params.margin > 100 || params.tax < 0 || params.tax > 100 || params.da < 0 || params.capex < 0 || params.nwc < 0 || params.rf < 0 || params.erp < 0) {
      return { ok: false, error: '성장률·세율·비용비율·금리 입력 경계를 확인하세요.' };
    }
    const ke = (params.rf + params.beta * params.erp) / 100;
    const g = params.tg / 100;
    if (!F(ke) || ke <= 0 || ke <= g) {
      return { ok: false, error: '자기자본비용 Ke는 0보다 크고 영구성장률 g 이상보다 커야 합니다(Ke > g >= 0).' };
    }

    let interestSchedule;
    let interestBasis;
    if (Array.isArray(opts.interestExpense)) {
      if (opts.interestExpense.length !== 5 || !opts.interestExpense.every((x) => F(x) && x >= 0)) {
        return { ok: false, error: '이자비용 스케줄은 5개년 0 이상 숫자여야 합니다.' };
      }
      interestSchedule = opts.interestExpense.slice();
      interestBasis = '연도별 명시 입력 (5개년)';
    } else if (F(opts.interestExpense) && opts.interestExpense >= 0) {
      interestSchedule = Array(5).fill(opts.interestExpense);
      interestBasis = '연간 일정 이자비용 입력';
    } else if (params.debt === 0) {
      interestSchedule = Array(5).fill(0);
      interestBasis = '무차입(Debt = 0) 기준 이자비용 0';
    } else if (F(params.debt) && params.debt > 0 && F(params.kd) && params.kd >= 0 && opts.allowKdInterest !== false) {
      const estInt = params.debt * (params.kd / 100);
      interestSchedule = Array(5).fill(estInt);
      interestBasis = `이자부채(${fmtNum(params.debt, 1)}억) × Kd(${fmtNum(params.kd, 2)}%) 기준 추정`;
    } else {
      return { ok: false, error: '이자비용(interestExpense) 또는 차입금·조달금리(debt, kd)를 명시하세요(결측 보간 금지).' };
    }

    let netBorrowingSchedule;
    let netBorrowingBasis;
    if (Array.isArray(opts.netBorrowing)) {
      if (opts.netBorrowing.length !== 5 || !opts.netBorrowing.every(F)) {
        return { ok: false, error: '순차입 변동 스케줄은 5개년 유한수여야 합니다.' };
      }
      netBorrowingSchedule = opts.netBorrowing.slice();
      netBorrowingBasis = '연도별 명시 입력 (5개년)';
    } else if (F(opts.netBorrowing)) {
      netBorrowingSchedule = Array(5).fill(opts.netBorrowing);
      netBorrowingBasis = `연간 일정 순차입 (${opts.netBorrowing}억)`;
    } else {
      return { ok: false, error: '순차입 변동(netBorrowing)을 명시적으로 입력하세요(유지 시 0 입력, 임의 보간 금지).' };
    }

    const taxRate = params.tax / 100;
    let rev = base.rev / 1e8;
    const forecast = [];
    for (let i = 1; i <= 5; i++) {
      const prev = rev;
      rev *= 1 + params.growth / 100;
      const ebit = (rev * params.margin) / 100;
      const nopat = ebit * (1 - taxRate);
      const da = (rev * params.da) / 100;
      const capex = (rev * params.capex) / 100;
      const nwc = ((rev - prev) * params.nwc) / 100;
      const fcff = nopat + da - capex - nwc;
      const interest = interestSchedule[i - 1];
      const afterTaxInterest = interest * (1 - taxRate);
      const netBorrowing = netBorrowingSchedule[i - 1];
      const fcfe = fcff - afterTaxInterest + netBorrowing;
      const pv = fcfe / ((1 + ke) ** i);
      forecast.push({ i, rev, fcff, interest, afterTaxInterest, netBorrowing, fcfe, pv });
    }

    const terminalFcfe = forecast[4].fcfe;
    if (!(terminalFcfe >= 0)) {
      return { ok: false, error: '5년 차 FCFE가 음수입니다. 배당/자금조달 및 안정성장 가정을 재검토하세요.' };
    }

    const pvExplicit = forecast.reduce((s, x) => s + x.pv, 0);
    const tvUndiscounted = (terminalFcfe * (1 + g)) / (ke - g);
    const pvTerminal = tvUndiscounted / ((1 + ke) ** 5);
    const equity = pvExplicit + pvTerminal;
    if (!F(equity)) return { ok: false, error: 'FCFE 지분가치 계산 범위 초과' };

    const validShares = Number.isSafeInteger(params.shares) && params.shares > 0;
    const price = equity >= 0 && validShares ? (equity * 1e8) / params.shares : null;
    const upside = price !== null && F(params.price) && params.price > 0 ? price / params.price - 1 : null;

    return {
      ok: true,
      discountBasis: 'Ke (CAPM Cost of Equity → Direct Common Equity Value, No Debt Bridge Re-Deduction)',
      ke,
      g,
      evBridgeReDeducted: false,
      interestBasis,
      netBorrowingBasis,
      forecast,
      pvExplicit,
      tvUndiscounted,
      pvTerminal,
      equity,
      price,
      upside,
      formula: 'FCFE_t = FCFF_t - Interest_t*(1-T) + NetBorrowing_t; Equity = sum(FCFE_t/(1+Ke)^t) + [FCFE_5*(1+g)/(Ke-g)]/(1+Ke)^5',
    };
  }

  // 4. Comparable Multiples with Strict Peer Validation & Outlier/Negative Filtering
  function comparableValuation(peers, target = {}, opts = {}) {
    if (!Array.isArray(peers) || !peers.length) {
      return { ok: false, error: '비교기업(peers) 목록이 비어 있습니다.' };
    }
    const targetCurrency = String(target.currency || opts.currency || 'KRW').trim();
    const trimOutliers = opts.trimOutliers === true;
    const seen = new Set();
    const normalizedPeers = [];
    const globalExcluded = [];

    peers.forEach((raw, idx) => {
      const name = String(raw?.name || `Peer-${idx + 1}`).trim();
      const key = name.toLowerCase();
      if (!name) {
        globalExcluded.push({ name: `Row-${idx + 1}`, metric: 'ALL', reason: '기업명 누락' });
        return;
      }
      if (seen.has(key)) {
        globalExcluded.push({ name, metric: 'ALL', reason: '중복 비교기업 제외' });
        return;
      }
      seen.add(key);
      const cur = String(raw?.currency || targetCurrency).trim();
      if (cur !== targetCurrency) {
        globalExcluded.push({ name, metric: 'ALL', reason: `통화 불일치 (${cur} vs ${targetCurrency})` });
        return;
      }
      normalizedPeers.push({ ...raw, name, currency: cur });
    });

    const computeEv = (p) => {
      if (!F(p.marketCap) || p.marketCap <= 0) return { ok: false, reason: '시가총액 누락 또는 0 이하' };
      if (!F(p.debt) || p.debt < 0 || !F(p.nonop) || p.nonop < 0 || !F(p.claims) || p.claims < 0) {
        return { ok: false, reason: 'EV 브릿지 입력(debt/nonop/claims) 누락 또는 음수 (임의 보간 금지)' };
      }
      const ev = p.marketCap + p.debt - p.nonop + p.claims;
      if (!F(ev) || ev <= 0) return { ok: false, reason: '산출 EV 0 이하' };
      return { ok: true, ev };
    };

    const computeEbitda = (p) => {
      if (F(p.ebitda)) {
        return p.ebitda > 0 ? { ok: true, ebitda: p.ebitda } : { ok: false, reason: 'EBITDA 0 이하 (적자 제외)' };
      }
      if (F(p.ebit) && F(p.da) && p.da >= 0) {
        const val = p.ebit + p.da;
        return val > 0 ? { ok: true, ebitda: val } : { ok: false, reason: 'EBITDA 0 이하 (적자 제외)' };
      }
      return { ok: false, reason: 'EBITDA 또는 EBIT+D&A 누락 (임의 0 보간 금지)' };
    };

    const bridgeOk = ['debt', 'nonop', 'claims'].every((k) => F(target[k]) && target[k] >= 0);
    const validShares = Number.isSafeInteger(target.shares) && target.shares > 0;
    const toPrice = (eq) => (F(eq) && eq >= 0 && validShares ? (eq * 1e8) / target.shares : null);

    const specs = [
      {
        key: 'PER',
        label: 'PER (주가수익비율)',
        extract: (p) => {
          if (!F(p.marketCap) || p.marketCap <= 0) return { ok: false, reason: '시가총액 누락 또는 0 이하' };
          if (!F(p.netIncome) || p.netIncome <= 0) return { ok: false, reason: '당기순이익 누락 또는 0 이하 (적자 제외)' };
          return { ok: true, val: p.marketCap / p.netIncome };
        },
        targetMetric: F(target.netIncome) && target.netIncome > 0 ? target.netIncome : null,
        targetMode: 'EQUITY',
      },
      {
        key: 'PBR',
        label: 'PBR (주가순자산비율)',
        extract: (p) => {
          if (!F(p.marketCap) || p.marketCap <= 0) return { ok: false, reason: '시가총액 누락 또는 0 이하' };
          if (!F(p.bookEquity) || p.bookEquity <= 0) return { ok: false, reason: '자본총계 누락 또는 자본잠식(<=0)' };
          return { ok: true, val: p.marketCap / p.bookEquity };
        },
        targetMetric: F(target.bookEquity) && target.bookEquity > 0 ? target.bookEquity : null,
        targetMode: 'EQUITY',
      },
      {
        key: 'EV_EBITDA',
        label: 'EV/EBITDA',
        extract: (p) => {
          const evR = computeEv(p);
          if (!evR.ok) return evR;
          const ebR = computeEbitda(p);
          if (!ebR.ok) return ebR;
          return { ok: true, val: evR.ev / ebR.ebitda };
        },
        targetMetric: (() => {
          if (F(target.ebitda) && target.ebitda > 0) return target.ebitda;
          if (F(target.ebit) && F(target.da) && target.da >= 0 && target.ebit + target.da > 0) return target.ebit + target.da;
          return null;
        })(),
        targetMode: 'EV',
      },
      {
        key: 'EV_EBIT',
        label: 'EV/EBIT',
        extract: (p) => {
          const evR = computeEv(p);
          if (!evR.ok) return evR;
          if (!F(p.ebit) || p.ebit <= 0) return { ok: false, reason: '영업이익(EBIT) 누락 또는 0 이하 (적자 제외)' };
          return { ok: true, val: evR.ev / p.ebit };
        },
        targetMetric: F(target.ebit) && target.ebit > 0 ? target.ebit : null,
        targetMode: 'EV',
      },
    ];

    const multiples = {};
    specs.forEach((sp) => {
      let validRows = [];
      const excluded = globalExcluded.filter((e) => e.metric === 'ALL').map((e) => ({ name: e.name, reason: e.reason }));
      normalizedPeers.forEach((p) => {
        const res = sp.extract(p);
        if (!res.ok) {
          excluded.push({ name: p.name, reason: res.reason });
        } else {
          validRows.push({ name: p.name, multiple: res.val });
        }
      });

      if (trimOutliers && validRows.length >= 4) {
        const s = validRows.map((x) => x.multiple).sort((a, b) => a - b);
        const q1 = linearQuantile(s, 0.25);
        const q3 = linearQuantile(s, 0.75);
        const iqr = q3 - q1;
        const lo = q1 - 1.5 * iqr;
        const hi = q3 + 1.5 * iqr;
        const kept = [];
        validRows.forEach((r) => {
          if (r.multiple < lo || r.multiple > hi) {
            excluded.push({ name: r.name, reason: `IQR 이상치 제외 (${r.multiple.toFixed(2)}배, 허용 [${lo.toFixed(2)}, ${hi.toFixed(2)}])` });
          } else {
            kept.push(r);
          }
        });
        validRows = kept;
      }

      const sorted = validRows.map((x) => x.multiple).sort((a, b) => a - b);
      const p25 = linearQuantile(sorted, 0.25);
      const median = linearQuantile(sorted, 0.5);
      const p75 = linearQuantile(sorted, 0.75);
      const mean = sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : null;
      const min = sorted.length ? sorted[0] : null;
      const max = sorted.length ? sorted[sorted.length - 1] : null;

      let impliedEquity = null;
      let impliedPrice = null;
      let impliedStatus = '산출 불가';
      if (!sorted.length) {
        impliedStatus = '유효 비교기업 부족 (0건)';
      } else if (sp.targetMetric === null) {
        impliedStatus = '대상 기업 기초이익/자본 누락 또는 0 이하';
      } else if (sp.targetMode === 'EQUITY') {
        impliedEquity = {
          low: p25 * sp.targetMetric,
          mid: median * sp.targetMetric,
          high: p75 * sp.targetMetric,
        };
        impliedPrice = {
          low: toPrice(impliedEquity.low),
          mid: toPrice(impliedEquity.mid),
          high: toPrice(impliedEquity.high),
        };
        impliedStatus = validShares ? '산출 완료 (지분가치 직접 배수)' : '지분가치 산출 완료 (주식수 미입력)';
      } else {
        const evBand = {
          low: p25 * sp.targetMetric,
          mid: median * sp.targetMetric,
          high: p75 * sp.targetMetric,
        };
        if (!bridgeOk) {
          impliedStatus = 'EV 추정 가능 · 대상 EV→Equity 브릿지 누락으로 주당가치 보류';
        } else {
          impliedEquity = {
            low: evBand.low - target.debt + target.nonop - target.claims,
            mid: evBand.mid - target.debt + target.nonop - target.claims,
            high: evBand.high - target.debt + target.nonop - target.claims,
          };
          impliedPrice = {
            low: toPrice(impliedEquity.low),
            mid: toPrice(impliedEquity.mid),
            high: toPrice(impliedEquity.high),
          };
          impliedStatus = validShares ? '산출 완료 (EV → 지분 브릿지 적용)' : '지분가치 산출 완료 (주식수 미입력)';
        }
      }

      multiples[sp.key] = {
        key: sp.key,
        label: sp.label,
        validCount: sorted.length,
        totalCount: peers.length,
        peers: validRows,
        excluded,
        p25,
        median,
        p75,
        mean,
        min,
        max,
        targetMetric: sp.targetMetric,
        impliedEquity,
        impliedPrice,
        impliedStatus,
      };
    });

    return {
      ok: true,
      currency: targetCurrency,
      trimOutliers,
      totalPeers: peers.length,
      globalExcluded,
      multiples,
    };
  }

  // 5. Reverse DCF with Bracket Scan, Monotonicity Verification & Bisection Convergence
  function reverseDcf(params, base, opts = {}) {
    if (typeof valModel !== 'function') return { converged: false, impliedValue: null, reason: 'valModel 엔진 없음' };
    const solveFor = opts.solveFor === 'margin' ? 'margin' : 'growth';
    const targetPrice = F(opts.targetPrice) ? opts.targetPrice : params?.price;
    if (!F(targetPrice) || targetPrice <= 0) {
      return { converged: false, solveFor, impliedValue: null, reason: '양수 목표주가(targetPrice)가 필요합니다.' };
    }
    if (!Number.isSafeInteger(params?.shares) || params.shares <= 0) {
      return { converged: false, solveFor, impliedValue: null, reason: '유효한 양의 정수 발행주식수(shares)가 필요합니다.' };
    }
    if (!['debt', 'nonop', 'claims'].every((k) => F(params?.[k]) && params[k] >= 0)) {
      return { converged: false, solveFor, impliedValue: null, reason: 'EV→Equity 브릿지(debt, nonop, claims)가 모두 필요합니다.' };
    }

    const lo = F(opts.low) ? opts.low : (solveFor === 'margin' ? 0.5 : -30);
    const hi = F(opts.high) ? opts.high : (solveFor === 'margin' ? 75 : 60);
    if (!(hi > lo)) return { converged: false, solveFor, impliedValue: null, reason: '탐색 하한 < 상한 조건이 필요합니다.' };

    const evalAt = (x) => {
      try {
        const res = valModel({ ...params, [solveFor]: x }, base);
        return F(res.price) ? res.price - targetPrice : null;
      } catch {
        return null;
      }
    };

    const steps = 48;
    const samples = [];
    for (let i = 0; i <= steps; i++) {
      const x = lo + ((hi - lo) * i) / steps;
      const diff = evalAt(x);
      if (diff !== null) samples.push({ x, diff });
    }
    if (samples.length < 2) {
      return { converged: false, solveFor, targetPrice, impliedValue: null, reason: `탐색 구간 [${lo}%, ${hi}%] 내 유효한 해 구간을 찾지 못했습니다.` };
    }

    // Check monotonic sign changes across valid samples
    const signChanges = [];
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1];
      const b = samples[i];
      if (Math.abs(a.diff) <= 1e-4) {
        return {
          converged: true,
          solveFor,
          targetPrice,
          impliedValue: a.x,
          solvedPrice: a.x === lo ? a.diff + targetPrice : targetPrice + a.diff,
          residualWon: Math.abs(a.diff),
          iterations: 0,
          bracket: [lo, hi],
          monotoneChecked: true,
          formula: `valModel({...params, ${solveFor}: impliedValue}).price == targetPrice`,
        };
      }
      if (a.diff * b.diff <= 0) signChanges.push([a, b]);
    }
    if (!signChanges.length) {
      return {
        converged: false,
        solveFor,
        targetPrice,
        impliedValue: null,
        bracket: [lo, hi],
        reason: `목표 주가(${fmtWon(targetPrice)})를 끼우는 해가 탐색 구간 [${lo}%, ${hi}%]에 없습니다.`,
      };
    }
    if (signChanges.length > 1) {
      return {
        converged: false,
        solveFor,
        targetPrice,
        impliedValue: null,
        bracket: [lo, hi],
        monotoneChecked: false,
        reason: '탐색 구간 내 다중 부호 반전(비단조 구간)으로 유일해를 확정할 수 없습니다.',
      };
    }

    let [leftPt, rightPt] = signChanges[0];
    let ax = leftPt.x;
    let bx = rightPt.x;
    let fa = leftPt.diff;
    let iterations = 0;
    let mid = (ax + bx) / 2;
    let fm = evalAt(mid);

    for (let it = 1; it <= 100; it++) {
      iterations = it;
      mid = (ax + bx) / 2;
      fm = evalAt(mid);
      if (fm === null) {
        return { converged: false, solveFor, targetPrice, impliedValue: null, reason: '이분법 수렴 중 모형 경계 위반 발생' };
      }
      if (Math.abs(fm) <= 1e-4 || Math.abs(bx - ax) <= 1e-7) break;
      if (fa * fm <= 0) {
        bx = mid;
      } else {
        ax = mid;
        fa = fm;
      }
    }

    const solvedDiff = evalAt(mid);
    if (solvedDiff === null) {
      return { converged: false, solveFor, targetPrice, impliedValue: null, reason: '최종 검산 실패' };
    }
    return {
      converged: Math.abs(solvedDiff) <= 0.1,
      solveFor,
      targetPrice,
      impliedValue: mid,
      solvedPrice: targetPrice + solvedDiff,
      residualWon: Math.abs(solvedDiff),
      iterations,
      bracket: [lo, hi],
      monotoneChecked: true,
      formula: `valModel({...params, ${solveFor}: impliedValue}).price == targetPrice`,
    };
  }

  // 6. Correlated Seeded Monte Carlo Valuation with Strict Invalid-Draw Disclosure
  const DEFAULT_MC_CORR = [
    [1.0, 0.35, -0.15, 0.40],
    [0.35, 1.0, -0.15, 0.15],
    [-0.15, -0.15, 1.0, 0.20],
    [0.40, 0.15, 0.20, 1.0],
  ];

  function cholesky4(mat) {
    if (!Array.isArray(mat) || mat.length !== 4 || mat.some((r) => !Array.isArray(r) || r.length !== 4)) {
      return { ok: false, error: '상관행렬은 4×4 크기여야 합니다.' };
    }
    for (let i = 0; i < 4; i++) {
      if (!F(mat[i][i]) || Math.abs(mat[i][i] - 1) > 1e-9) {
        return { ok: false, error: '상관행렬 대각 원소는 모두 1이어야 합니다.' };
      }
      for (let j = i + 1; j < 4; j++) {
        if (!F(mat[i][j]) || !F(mat[j][i]) || Math.abs(mat[i][j] - mat[j][i]) > 1e-9 || mat[i][j] < -1 || mat[i][j] > 1) {
          return { ok: false, error: '상관행렬은 [-1, 1] 범위의 대칭 행렬이어야 합니다.' };
        }
      }
    }
    const L = Array.from({ length: 4 }, () => Array(4).fill(0));
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j <= i; j++) {
        let sum = 0;
        for (let k = 0; k < j; k++) sum += L[i][k] * L[j][k];
        if (i === j) {
          const diag = mat[i][i] - sum;
          if (!(diag > 1e-12)) {
            return { ok: false, error: '상관행렬이 양의 정치(Positive Definite)가 아닙니다.' };
          }
          L[i][j] = Math.sqrt(diag);
        } else {
          L[i][j] = (mat[i][j] - sum) / L[j][j];
        }
      }
    }
    return { ok: true, L };
  }

  function monteCarlo(params, base, opts = {}) {
    if (typeof vWacc !== 'function' || typeof valModel !== 'function') {
      return { ok: false, error: '기본 DCF 엔진(valModel/vWacc)을 찾을 수 없습니다.', quantiles: null };
    }
    if (!base || !F(base.rev) || base.rev <= 0) {
      return { ok: false, error: '유효한 양수 기준 매출이 필요합니다.', quantiles: null };
    }
    const baseW = vWacc(params);
    if (!baseW || !F(baseW.wacc) || baseW.wacc <= 0) {
      return { ok: false, error: '유효한 기준 WACC(>0) 가정이 필요합니다.', quantiles: null };
    }

    const iterations = Math.trunc(F(opts.iterations) ? opts.iterations : 1000);
    if (iterations < 100 || iterations > 5000) {
      return { ok: false, error: '시뮬레이션 반복 수(iterations)는 100~5,000 사이여야 합니다.', quantiles: null };
    }
    const seed = F(opts.seed) ? Math.trunc(opts.seed) : 6302026;
    const std = {
      growth: F(opts.std?.growth) && opts.std.growth >= 0 ? opts.std.growth : 2.5,
      margin: F(opts.std?.margin) && opts.std.margin >= 0 ? opts.std.margin : 1.5,
      waccShift: F(opts.std?.waccShift) && opts.std.waccShift >= 0 ? opts.std.waccShift : 0.75,
      tg: F(opts.std?.tg) && opts.std.tg >= 0 ? opts.std.tg : 0.4,
    };
    const corrMatrix = opts.corrMatrix || DEFAULT_MC_CORR;
    const chol = cholesky4(corrMatrix);
    if (!chol.ok) return { ok: false, error: chol.error, quantiles: null };

    const bridge = ['debt', 'nonop', 'claims'].every((k) => F(params[k]) && params[k] >= 0);
    const perShare = bridge && Number.isSafeInteger(params.shares) && params.shares > 0;

    const rng = mulberry32(seed);
    const nextStdNorm = () => {
      const u1 = Math.max(1e-12, rng());
      const u2 = rng();
      return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    };

    const drawnCols = [[], [], [], []];
    const validMetrics = [];
    const invalidReasons = {
      waccLeZero: 0,
      waccLeTg: 0,
      boundary: 0,
      negTerminalFcff: 0,
      negEquity: 0,
      other: 0,
    };

    const L = chol.L;
    const revStart = base.rev / 1e8;

    for (let k = 0; k < iterations; k++) {
      const z = [nextStdNorm(), nextStdNorm(), nextStdNorm(), nextStdNorm()];
      const x = [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j <= i; j++) x[i] += L[i][j] * z[j];
      }
      const gDraw = params.growth + x[0] * std.growth;
      const mDraw = params.margin + x[1] * std.margin;
      const wDrawPct = baseW.wacc * 100 + x[2] * std.waccShift;
      const tgDraw = params.tg + x[3] * std.tg;

      drawnCols[0].push(gDraw);
      drawnCols[1].push(mDraw);
      drawnCols[2].push(wDrawPct);
      drawnCols[3].push(tgDraw);

      // Zero silent clamping — invalid draws are strictly rejected and categorized
      if (!(wDrawPct > 0)) {
        invalidReasons.waccLeZero++;
        continue;
      }
      if (!(gDraw > -100 && mDraw <= 100 && tgDraw > -100)) {
        invalidReasons.boundary++;
        continue;
      }
      const wDec = wDrawPct / 100;
      const tgDec = tgDraw / 100;
      if (!(wDec > tgDec)) {
        invalidReasons.waccLeTg++;
        continue;
      }

      let rev = revStart;
      let pvSum = 0;
      let fcff5 = 0;
      let bad = false;
      for (let yr = 1; yr <= 5; yr++) {
        const prev = rev;
        rev *= 1 + gDraw / 100;
        const ebit = (rev * mDraw) / 100;
        const nopat = ebit * (1 - params.tax / 100);
        const da = (rev * params.da) / 100;
        const capex = (rev * params.capex) / 100;
        const nwc = ((rev - prev) * params.nwc) / 100;
        const fcff = nopat + da - capex - nwc;
        if (!F(fcff)) {
          bad = true;
          break;
        }
        pvSum += fcff / ((1 + wDec) ** yr);
        if (yr === 5) fcff5 = fcff;
      }
      if (bad) {
        invalidReasons.other++;
        continue;
      }
      if (!(fcff5 >= 0)) {
        invalidReasons.negTerminalFcff++;
        continue;
      }
      const tvPv = (fcff5 * (1 + tgDec)) / ((wDec - tgDec) * ((1 + wDec) ** 5));
      const ev = pvSum + tvPv;
      if (!F(ev)) {
        invalidReasons.other++;
        continue;
      }

      if (perShare) {
        const equity = ev - params.debt + params.nonop - params.claims;
        if (!F(equity) || equity < 0) {
          invalidReasons.negEquity++;
          continue;
        }
        const price = (equity * 1e8) / params.shares;
        if (!F(price)) {
          invalidReasons.other++;
          continue;
        }
        validMetrics.push(price);
      } else {
        validMetrics.push(ev);
      }
    }

    const validDraws = validMetrics.length;
    const invalidDraws = iterations - validDraws;
    const invalidRatePct = (invalidDraws / iterations) * 100;
    const highInvalidWarning = invalidRatePct > 20;
    const achievedCorrelations = pearsonCorrMatrix(drawnCols);

    if (!validDraws) {
      return {
        ok: true,
        seed,
        totalDraws: iterations,
        validDraws: 0,
        invalidDraws,
        invalidRatePct,
        invalidReasons,
        highInvalidWarning: true,
        perShare,
        unit: perShare ? '원 (주당 가치)' : '억원 (영업가치 EV)',
        quantiles: null,
        mean: null,
        stdDev: null,
        probAboveMarketPrice: null,
        achievedCorrelations,
        corrMatrix,
        std,
        warning: '모든 표본이 제약 조건을 위반해 유효 분포를 산출할 수 없습니다.',
      };
    }

    const sorted = validMetrics.slice().sort((a, b) => a - b);
    const mean = sorted.reduce((s, x) => s + x, 0) / validDraws;
    const variance = sorted.reduce((s, x) => s + (x - mean) ** 2, 0) / validDraws;
    const stdDev = Math.sqrt(variance);
    const quantiles = {
      p10: linearQuantile(sorted, 0.1),
      p25: linearQuantile(sorted, 0.25),
      p50: linearQuantile(sorted, 0.5),
      p75: linearQuantile(sorted, 0.75),
      p90: linearQuantile(sorted, 0.9),
    };
    const probAboveMarketPrice = perShare && F(params.price) && params.price > 0
      ? (sorted.filter((v) => v >= params.price).length / validDraws) * 100
      : null;

    return {
      ok: true,
      seed,
      totalDraws: iterations,
      validDraws,
      invalidDraws,
      invalidRatePct,
      invalidReasons,
      highInvalidWarning,
      perShare,
      unit: perShare ? '원 (주당 가치)' : '억원 (영업가치 EV)',
      quantiles,
      mean,
      stdDev,
      probAboveMarketPrice,
      achievedCorrelations,
      corrMatrix,
      std,
      warning: highInvalidWarning
        ? `무효 표본 비중(${invalidRatePct.toFixed(1)}%)이 20%를 초과합니다. 경계/변동성 가정을 재검토하세요.`
        : null,
    };
  }

  // 7. Sector-Specific Suitability Matrix
  const SECTOR_RULES = {
    nonfinancial: {
      label: '일반 제조·비금융',
      primary: ['FCFF_DCF', 'EV_EBITDA', 'EV_EBIT', 'PER', 'PBR'],
      secondary: ['FCFE_DCF', 'FCFF_EXIT', 'REVERSE_DCF', 'MONTE_CARLO'],
      blocked: ['DDM'],
      rationale: {
        DDM: '배당성향 변동이 큰 비금융 일반기업에서는 배당할인모형을 보조 참고로만 권고합니다.',
      },
      note: '영업현금흐름(FCFF DCF)과 EV/EBITDA·PER 상대가치가 핵심입니다.',
    },
    financial: {
      label: '금융업 (은행·보험·증권)',
      primary: ['PBR', 'FCFE_DCF', 'DDM'],
      secondary: ['PER', 'REVERSE_DCF'],
      blocked: ['FCFF_DCF', 'FCFF_EXIT', 'EV_EBITDA', 'EV_EBIT'],
      rationale: {
        FCFF_DCF: '금융업은 차입과 예금이 영업활동 자체이므로 영업가치 EV/FCFF 분리가 성립하지 않습니다.',
        FCFF_EXIT: '금융업에는 EV 기반 Exit Multiple을 적용하지 않습니다.',
        EV_EBITDA: '금융업에는 EV 및 EBITDA 지표가 부적합합니다.',
        EV_EBIT: '금융업에는 EV/EBIT 배수를 적용하지 않습니다.',
      },
      note: '금융업은 자본비율 기반 PBR·FCFE·DDM 지분가치 모형을 우선 사용합니다.',
    },
    mixed: {
      label: '복합기업 · 지주회사',
      primary: ['SOTP', 'PBR'],
      secondary: ['FCFF_DCF', 'EV_EBITDA', 'PER'],
      blocked: [],
      rationale: {
        FCFF_DCF: '이질적 사업부문 합산 연결 FCFF는 참고용이며 부문별 SOTP 평가를 우선 검토해야 합니다.',
      },
      note: 'SOTP 부문별 가치합산을 최우선 적용하고 연결 FCFF는 참고 범위로 유지합니다.',
    },
    high_growth: {
      label: '고성장 · 초기투자 기업',
      primary: ['FCFF_DCF', 'REVERSE_DCF', 'MONTE_CARLO'],
      secondary: ['EV_EBITDA', 'PER', 'PBR'],
      blocked: [],
      rationale: {},
      note: '초기 적자 시 PER·EV/EBITDA가 자동 제외되므로 장기 FCFF·Reverse DCF·불확실성 분포 해석이 중요합니다.',
    },
    asset_heavy: {
      label: '자산집약 · 자본지출 산업',
      primary: ['FCFF_DCF', 'EV_EBITDA', 'PBR'],
      secondary: ['FCFF_EXIT', 'EV_EBIT', 'MONTE_CARLO'],
      blocked: [],
      rationale: {},
      note: '유지 CAPEX·감가상각 정상화 가정과 자산장부가치(PBR) 정합성 검토가 핵심입니다.',
    },
  };

  function assessSectorSuitability(sector, metrics = {}) {
    const rule = SECTOR_RULES[sector] || SECTOR_RULES.nonfinancial;
    const checks = [];
    if (sector === 'high_growth' && F(metrics.ebitda) && metrics.ebitda <= 0) {
      checks.push('EBITDA 0 이하: EV/EBITDA 비교는 자동 제외 대상입니다.');
    }
    if (F(metrics.tvSharePct) && metrics.tvSharePct > 80) {
      checks.push(`영구가치 비중(${metrics.tvSharePct.toFixed(1)}%)이 80%를 초과하여 장기 가정 민감도가 높습니다.`);
    }
    return {
      sector: SECTOR_RULES[sector] ? sector : 'nonfinancial',
      label: rule.label,
      primaryModels: rule.primary.slice(),
      secondaryModels: rule.secondary.slice(),
      blockedModels: rule.blocked.slice(),
      rationale: { ...rule.rationale },
      note: rule.note,
      checks,
    };
  }

  // 8. Model Reconciliation (Strict NO Arbitrary Model Averaging)
  function reconcileModels({ sector = 'nonfinancial', models = [], marketPrice = null, currency = 'KRW', valuationDate = '', integrity = null } = {}) {
    const suit = assessSectorSuitability(sector);
    const items = models.map((m) => {
      const blocked = suit.blockedModels.includes(m.id);
      const isPrimary = suit.primaryModels.includes(m.id);
      let suitability = '참고';
      if (blocked) suitability = '부적합 (업종 차단)';
      else if (!m.valid) suitability = '산출 불가';
      else if (isPrimary) suitability = '주 모형';
      const usable = !blocked && Boolean(m.valid) && F(m.mid);
      const vsMarketPct = usable && F(marketPrice) && marketPrice > 0 ? ((m.mid / marketPrice) - 1) * 100 : null;
      return {
        ...m,
        suitability,
        suitabilityReason: suit.rationale[m.id] || m.reason || '',
        usable,
        vsMarketPct,
      };
    });

    const usablePerShare = items.filter((x) => x.usable && x.unit === '원');
    const mids = usablePerShare.map((x) => x.mid);
    const minMid = mids.length ? Math.min(...mids) : null;
    const maxMid = mids.length ? Math.max(...mids) : null;
    const spreadPct = F(minMid) && minMid > 0 && F(maxMid) ? ((maxMid - minMid) / minMid) * 100 : null;
    const divergenceNotes = [];
    if (F(spreadPct) && spreadPct >= 30) {
      divergenceNotes.push(`적합 모형 간 중심가치 괴리율 ${spreadPct.toFixed(1)}% (성장·할인율·배수 전제 차이 확인 필요)`);
    }
    if (items.some((x) => suit.blockedModels.includes(x.id) && x.valid)) {
      divergenceNotes.push(`${suit.label} 기준 부적합 모형은 대사 범위 계산에서 제외했습니다.`);
    }

    return {
      sector: suit.sector,
      sectorLabel: suit.label,
      currency,
      valuationDate,
      marketPrice: F(marketPrice) && marketPrice > 0 ? marketPrice : null,
      dataQualityGrade: integrity?.dataQuality?.grade || null,
      freshnessStatus: integrity?.freshness?.status || null,
      items,
      usableCount: usablePerShare.length,
      minMid,
      maxMid,
      spreadPct,
      divergenceNotes,
      // Explicitly omit blendedTarget — never compute arbitrary averages across models
      averagingPolicy: '이질적 평가모형 간 임의 평균(Blended Target)을 산출하지 않습니다.',
    };
  }

  // 9. Assumption Boundary & Quality Validation
  function validateAssumptions(params, base, valRes, integrity) {
    const flags = [];
    if (!params || !base) return flags;
    if (F(params.tg) && params.tg > 4) {
      flags.push({ severity: 'warn', code: 'HIGH_TERMINAL_GROWTH', message: `영구성장률(${params.tg}%)이 4%를 초과합니다. 장기 경제성장률과의 정합성을 확인하세요.` });
    }
    if (F(params.growth) && params.growth >= 10 && F(params.capex) && F(params.da) && params.capex < params.da) {
      flags.push({ severity: 'warn', code: 'LOW_REINVESTMENT', message: `고성장(${params.growth}%) 가정 대비 CAPEX(${params.capex}%)가 감가상각(${params.da}%)보다 작습니다.` });
    }
    if (valRes && valRes.w && F(params.tg) && (valRes.w.wacc * 100 - params.tg) < 1.5) {
      flags.push({ severity: 'warn', code: 'NARROW_WACC_G_SPREAD', message: 'WACC − g 스프레드가 1.5%p 미만으로 영구가치 민감도가 극도로 높습니다.' });
    }
    if (valRes && F(valRes.ev) && valRes.ev > 0 && valRes.tv / valRes.ev > 0.8) {
      flags.push({ severity: 'warn', code: 'TV_CONCENTRATION', message: `영구가치 비중(${((valRes.tv / valRes.ev) * 100).toFixed(1)}%)이 80%를 초과합니다.` });
    }
    if (!valRes?.bridge) {
      flags.push({ severity: 'info', code: 'INCOMPLETE_BRIDGE', message: 'EV→Equity 브릿지(debt/nonop/claims) 중 결측 항목이 있어 주당가치를 산출하지 않았습니다.' });
    }
    if (integrity?.dataQuality && ['C', 'D'].includes(integrity.dataQuality.grade)) {
      flags.push({ severity: 'warn', code: 'LOW_DATA_QUALITY', message: `공시 데이터 품질 등급 ${integrity.dataQuality.grade} (${integrity.issues?.length || 0}건 이슈) — 해석 주의 필요` });
    }
    if (integrity?.freshness?.isStale) {
      flags.push({ severity: 'warn', code: 'STALE_SOURCE_FILING', message: integrity.freshness.status });
    }
    return flags;
  }

  // 10. Lazy Terminal UI inside #valPanel
  let uiMounted = false;
  let activeTab = 'reconcile';
  let lastTraceJson = null;

  const DEFAULT_PEERS_CSV = [
    'Peer-Alpha,12000,1000,1500,0,1000,200,800,6000,KRW,1.05',
    'Peer-Beta,15000,2000,1000,0,1500,300,1250,7500,KRW,1.15',
    'Peer-Gamma,9000,500,1000,0,750,150,600,4500,KRW,0.95',
    'Peer-Delta-Deficit,3000,1200,100,0,-200,50,-250,1500,KRW,1.30',
  ].join('\n');

  function parsePeerCsv(text, targetCur) {
    return String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
      const cols = line.split(',').map((c) => c.trim());
      const numOrNull = (s) => (s === undefined || s === '' ? null : (F(Number(s)) ? Number(s) : null));
      return {
        name: cols[0] || '',
        marketCap: numOrNull(cols[1]),
        debt: numOrNull(cols[2]),
        nonop: numOrNull(cols[3]),
        claims: numOrNull(cols[4]),
        ebit: numOrNull(cols[5]),
        da: numOrNull(cols[6]),
        netIncome: numOrNull(cols[7]),
        bookEquity: numOrNull(cols[8]),
        currency: cols[9] || targetCur || 'KRW',
        leveredBeta: numOrNull(cols[10]),
      };
    });
  }

  function ensurePanel() {
    const valPanel = document.getElementById('valPanel');
    if (!valPanel || document.getElementById('fi63Panel')) {
      uiMounted = Boolean(document.getElementById('fi63Panel'));
      return;
    }
    const anchor = document.getElementById('valOutput') || document.getElementById('fi62ValWrap') || valPanel;
    const sec = document.createElement('section');
    sec.id = 'fi63Panel';
    sec.className = 'fi63-wrap fi62-wrap';
    sec.innerHTML = `
      <div class="fi63-head">
        <div>
          <h3>V63.0 Valuation Intelligence · 모형 대사 · 불확실성 · 추적성</h3>
          <small id="fi63Sub">기존 valModel · WACC 결과를 보존하며 FCFE(Ke), Beta, 상대가치 피어 필터, Reverse DCF, 상관 Monte Carlo를 검증합니다.</small>
        </div>
        <div class="fi63-head-actions">
          <label class="fi63-inline-lbl">업종 구분
            <select id="fi63Sector">
              <option value="nonfinancial">일반 제조·비금융</option>
              <option value="financial">금융업 (PBR·FCFE·DDM)</option>
              <option value="mixed">복합기업·지주 (SOTP 우선)</option>
              <option value="high_growth">고성장·초기투자</option>
              <option value="asset_heavy">자산집약·CAPEX</option>
            </select>
          </label>
          <span class="badge fi63-quality-badge" id="fi63QualityBadge">품질 확인 대기</span>
          <button type="button" id="fi63ExportTrace" class="primary">추적 JSON</button>
        </div>
      </div>
      <div class="fi63-warnings" id="fi63Warnings"></div>
      <div class="fi62-tabs fi63-tabs" role="tablist" aria-label="V63.0 가치평가 Intelligence">
        <button type="button" role="tab" data-fi63tab="reconcile" aria-selected="true">모형 대사 (Football Field)</button>
        <button type="button" role="tab" data-fi63tab="models" aria-selected="false">Beta · FCFE · Exit TV</button>
        <button type="button" role="tab" data-fi63tab="comps" aria-selected="false">상대가치 피어 필터</button>
        <button type="button" role="tab" data-fi63tab="stochastic" aria-selected="false">Reverse DCF · Monte Carlo</button>
      </div>
      <div id="fi63BodyReconcile" class="fi63-tab-pane"></div>
      <div id="fi63BodyModels" class="fi63-tab-pane" hidden>
        <div class="fi63-grid-inputs">
          <label>Beta 피어 레버리지 Beta<input type="number" step="any" id="fi63BetaL" value="1.15"></label>
          <label>피어 D/E 비율<input type="number" step="any" id="fi63BetaDE" value="0.5"></label>
          <label>피어 실효세율(%)<input type="number" step="any" id="fi63BetaTax" value="25"></label>
          <label><input type="checkbox" id="fi63Blume"> Blume 보정 적용</label>
          <label>FCFE 연간 이자비용(억)<input type="number" step="any" id="fi63FcfeInt" placeholder="공란 시 debt*Kd 사용"></label>
          <label>FCFE 연간 순차입(억)<input type="number" step="any" id="fi63FcfeNb" value="0"></label>
          <label>Exit EV/EBITDA 배수(배)<input type="number" step="any" id="fi63ExitMult" value="8"></label>
          <div class="fi63-btn-cell"><button type="button" id="fi63RunModels" class="primary">모형 재계산</button></div>
        </div>
        <div id="fi63ModelsOut"></div>
      </div>
      <div id="fi63BodyComps" class="fi63-tab-pane" hidden>
        <div class="fi63-peer-ctrl">
          <small>열 순서: 기업명, 시총(억), 차입금(억), 비영업자산(억), 기타청구권(억), EBIT(억), D&amp;A(억), 순이익(억), 자본(억), 통화, 레버리지베타</small>
          <div class="fi63-peer-actions">
            <label><input type="checkbox" id="fi63TrimOutliers"> Tukey IQR 이상치 제외</label>
            <button type="button" id="fi63RunComps" class="primary">피어 배수 산출</button>
          </div>
        </div>
        <textarea id="fi63PeerCsv" rows="4" aria-label="비교기업 CSV">${escHtml(DEFAULT_PEERS_CSV)}</textarea>
        <div id="fi63CompsOut"></div>
      </div>
      <div id="fi63BodyStochastic" class="fi63-tab-pane" hidden>
        <div class="fi63-grid-inputs">
          <label>Reverse DCF 목표 변수
            <select id="fi63RevVar"><option value="growth">매출 성장률 (%)</option><option value="margin">EBIT 마진 (%)</option></select>
          </label>
          <label>목표주가 (원)<input type="number" step="any" id="fi63RevTarget" placeholder="기본: 입력 주가"></label>
          <label>Monte Carlo 시드(Seed)<input type="number" id="fi63McSeed" value="6302026"></label>
          <label>표본 수 (100~5000)<input type="number" id="fi63McN" value="1000"></label>
          <div class="fi63-btn-cell"><button type="button" id="fi63RunStochastic" class="primary">역산 · 시뮬레이션 실행</button></div>
        </div>
        <div id="fi63StochasticOut"></div>
      </div>
    `;
    anchor.after(sec);

    sec.querySelectorAll('[data-fi63tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.fi63tab;
        sec.querySelectorAll('[data-fi63tab]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
        document.getElementById('fi63BodyReconcile').hidden = activeTab !== 'reconcile';
        document.getElementById('fi63BodyModels').hidden = activeTab !== 'models';
        document.getElementById('fi63BodyComps').hidden = activeTab !== 'comps';
        document.getElementById('fi63BodyStochastic').hidden = activeTab !== 'stochastic';
      });
    });

    ['fi63Sector', 'fi63RunModels', 'fi63RunComps', 'fi63RunStochastic'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener(id === 'fi63Sector' ? 'change' : 'click', renderValuationPanel);
    });

    document.getElementById('fi63ExportTrace')?.addEventListener('click', () => {
      if (!lastTraceJson) return;
      const u = URL.createObjectURL(new Blob([JSON.stringify(lastTraceJson, null, 2)], { type: 'application/json;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = u;
      a.download = 'fi-v63-valuation-trace.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 1000);
    });

    const calcBtn = document.getElementById('valCalc');
    if (calcBtn && !calcBtn.dataset.fi63Bound) {
      calcBtn.dataset.fi63Bound = '1';
      calcBtn.addEventListener('click', () => queueMicrotask(renderValuationPanel));
    }
    uiMounted = true;
  }

  function renderValuationPanel() {
    ensurePanel();
    const recEl = document.getElementById('fi63BodyReconcile');
    const modEl = document.getElementById('fi63ModelsOut');
    const compEl = document.getElementById('fi63CompsOut');
    const stEl = document.getElementById('fi63StochasticOut');
    const badgeEl = document.getElementById('fi63QualityBadge');
    const warnEl = document.getElementById('fi63Warnings');
    if (!recEl) return;

    const curData = typeof data !== 'undefined' ? data : [];
    const curInfo = typeof info === 'object' ? info : {};
    const integrity = window.fi623Integrity?.validateFiling
      ? window.fi623Integrity.validateFiling(curData, { source: curInfo.source, fs: curInfo.fs, year: curInfo.year })
      : null;

    if (badgeEl) {
      const grade = integrity?.dataQuality?.grade || 'N/A';
      badgeEl.textContent = `품질 등급 ${grade} (${integrity?.dataQuality?.completenessPct ?? 0}% · ${integrity?.freshness?.status || '미확인'})`;
    }

    const baseObj = typeof valBase === 'object' && valBase?.valid ? valBase : null;
    if (!baseObj || typeof vParams !== 'function' || typeof valModel !== 'function') {
      recEl.innerHTML = '<div class="empty">유효한 KRW 공시 로드 후 [기업가치 계산]을 실행하면 V63.0 모형 대사를 표시합니다.</div>';
      return;
    }

    const p = vParams();
    let baseValRes = null;
    try {
      baseValRes = valModel(p, baseObj);
    } catch (e) {
      baseValRes = null;
    }

    const flags = validateAssumptions(p, baseObj, baseValRes, integrity);
    if (warnEl) {
      warnEl.innerHTML = flags.length
        ? flags.map((f) => `<div class="notice ${f.severity === 'warn' ? 'warn' : ''}">${escHtml(f.message)}</div>`).join('')
        : '<div class="notice">가정 경계 및 데이터 품질 주요 경고 없음.</div>';
    }

    // Read UI inputs for secondary models
    const exitMultVal = Number(document.getElementById('fi63ExitMult')?.value);
    const fcffRes = fcffValuation(p, baseObj, { exitMultiple: F(exitMultVal) && exitMultVal > 0 ? exitMultVal : null });

    const betaL = Number(document.getElementById('fi63BetaL')?.value);
    const betaDE = Number(document.getElementById('fi63BetaDE')?.value);
    const betaTax = Number(document.getElementById('fi63BetaTax')?.value);
    const blume = Boolean(document.getElementById('fi63Blume')?.checked);
    const unlev = unleverBeta({ leveredBeta: betaL, debtToEquity: betaDE, taxRate: betaTax });
    const rel = unlev.ok && F(p.dw) && F(p.tax)
      ? releverBeta({ unleveredBeta: unlev.unleveredBeta, targetDebtWeight: p.dw, targetTaxRate: p.tax, blumeAdjust: blume })
      : { ok: false, error: unlev.error || '자본구조 가정 확인 필요' };

    const intRaw = document.getElementById('fi63FcfeInt')?.value?.trim();
    const nbRaw = document.getElementById('fi63FcfeNb')?.value?.trim();
    const fcfeRes = fcfeValuation(p, baseObj, {
      interestExpense: intRaw === '' ? undefined : Number(intRaw),
      netBorrowing: nbRaw === '' ? undefined : Number(nbRaw),
      allowKdInterest: true,
    });

    if (modEl) {
      modEl.innerHTML = `
        <div class="fi63-cards">
          <article class="metric"><span>Hamada 무레버리지 Beta</span><strong>${unlev.ok ? fmtNum(unlev.unleveredBeta, 3) : '—'}</strong><small>${escHtml(unlev.ok ? unlev.formula : unlev.error)}</small></article>
          <article class="metric"><span>목표 재레버리지 Beta${blume ? ' (Blume)' : ''}</span><strong>${rel.ok ? fmtNum(rel.leveredBeta, 3) : '—'}</strong><small>${escHtml(rel.ok ? `wd ${p.dw}% 기준 D/E ${fmtNum(rel.targetDebtToEquity, 3)}` : rel.error)}</small></article>
          <article class="metric"><span>FCFE 직접 주당가치 (Ke 할인)</span><strong>${fcfeRes.ok ? fmtWon(fcfeRes.price) : '—'}</strong><small>${escHtml(fcfeRes.ok ? `Ke ${fmtPct(fcfeRes.ke)} · 지분 ${fmtMoney(fcfeRes.equity)} · ${fcfeRes.interestBasis}` : fcfeRes.error)}</small></article>
          <article class="metric"><span>Exit EV/EBITDA 주당가치</span><strong>${fcffRes.ok && fcffRes.exitValuation?.valid ? fmtWon(fcffRes.exitValuation.price) : '—'}</strong><small>${fcffRes.ok && fcffRes.exitValuation?.valid ? `내재 g ${fmtPct(fcffRes.exitValuation.impliedPerpetualGrowth)} · TV 비중 ${fmtNum(fcffRes.exitValuation.tvSharePct, 1)}%` : escHtml(fcffRes.exitValuation?.reason || '실행 대기')}</small></article>
        </div>
      `;
    }

    const peerRows = parsePeerCsv(document.getElementById('fi63PeerCsv')?.value || '', baseObj.currency);
    const ebitEok = F(baseObj.op) ? baseObj.op / 1e8 : null;
    const ebitdaEok = ebitEok !== null && F(p.histda) && p.histda >= 0 ? ebitEok + p.histda : null;
    const compsRes = comparableValuation(peerRows, {
      currency: baseObj.currency,
      netIncome: p.earn,
      bookEquity: p.book,
      ebit: ebitEok,
      ebitda: ebitdaEok,
      debt: p.debt,
      nonop: p.nonop,
      claims: p.claims,
      shares: p.shares,
    }, { trimOutliers: Boolean(document.getElementById('fi63TrimOutliers')?.checked) });

    if (compEl && compsRes.ok) {
      const mList = Object.values(compsRes.multiples);
      compEl.innerHTML = '<table><thead><tr><th>지표</th><th>유효/전체</th><th>P25</th><th>중앙값</th><th>P75</th><th>내재 주당가치(중앙)</th><th>제외/상태</th></tr></thead><tbody>' +
        mList.map((m) => `<tr><td><strong>${escHtml(m.label)}</strong></td><td>${m.validCount}/${m.totalCount}</td><td>${fmtNum(m.p25)}</td><td><strong>${fmtNum(m.median)}</strong></td><td>${fmtNum(m.p75)}</td><td>${m.impliedPrice ? fmtWon(m.impliedPrice.mid) : '—'}</td><td><small>${escHtml(m.excluded.map((e) => `${e.name}(${e.reason})`).join('; ') || m.impliedStatus)}</small></td></tr>`).join('') +
        '</tbody></table>';
    }

    const revVar = document.getElementById('fi63RevVar')?.value === 'margin' ? 'margin' : 'growth';
    const revTargetRaw = document.getElementById('fi63RevTarget')?.value?.trim();
    const revTarget = revTargetRaw ? Number(revTargetRaw) : p.price;
    const revRes = reverseDcf(p, baseObj, { solveFor: revVar, targetPrice: revTarget });

    const mcSeed = Number(document.getElementById('fi63McSeed')?.value || 6302026);
    const mcN = Number(document.getElementById('fi63McN')?.value || 1000);
    const mcRes = monteCarlo(p, baseObj, { seed: mcSeed, iterations: mcN });

    if (stEl) {
      const fmtMc = (v) => (mcRes.perShare ? fmtWon(v) : fmtMoney(v));
      stEl.innerHTML = `
        <div class="fi63-cards">
          <article class="metric"><span>Reverse DCF (${revVar === 'margin' ? 'EBIT 마진' : '매출 성장률'})</span><strong>${revRes.converged ? fmtNum(revRes.impliedValue, 2) + '%' : '수렴 실패'}</strong><small>${escHtml(revRes.converged ? `목표 ${fmtWon(revRes.targetPrice)} · 오차 ${fmtNum(revRes.residualWon, 2)}원 (${revRes.iterations}회)` : revRes.reason)}</small></article>
          <article class="metric"><span>Monte Carlo P10 / P50 / P90</span><strong>${mcRes.ok && mcRes.quantiles ? fmtMc(mcRes.quantiles.p50) : '—'}</strong><small>${mcRes.ok && mcRes.quantiles ? `P10 ${fmtMc(mcRes.quantiles.p10)} ~ P90 ${fmtMc(mcRes.quantiles.p90)} (시드 ${mcRes.seed})` : escHtml(mcRes.error || mcRes.warning || '산출 불가')}</small></article>
          <article class="metric"><span>유효 / 무효 표본 (제약 위반)</span><strong>${mcRes.ok ? `${mcRes.validDraws} / ${mcRes.totalDraws}` : '—'}</strong><small>${mcRes.ok ? `무효 ${mcRes.invalidDraws}건 (${fmtNum(mcRes.invalidRatePct, 1)}% · WACC≤g ${mcRes.invalidReasons.waccLeTg}, 음수FCFF ${mcRes.invalidReasons.negTerminalFcff}, 음수자본 ${mcRes.invalidReasons.negEquity})` : ''}</small></article>
          <article class="metric"><span>시장주가 상회 확률</span><strong>${mcRes.ok && F(mcRes.probAboveMarketPrice) ? fmtNum(mcRes.probAboveMarketPrice, 1) + '%' : '—'}</strong><small>상관행렬 Cholesky 적용 (성장×마진 r=${DEFAULT_MC_CORR[0][1]})</small></article>
        </div>
        ${mcRes.warning ? `<div class="notice warn">${escHtml(mcRes.warning)}</div>` : ''}
      `;
    }

    // Reconcile across heterogeneous models (STRICTLY NO ARBITRARY BLENDED TARGET)
    const sector = document.getElementById('fi63Sector')?.value || 'nonfinancial';
    const compsPer = compsRes.ok ? compsRes.multiples.PER : null;
    const compsPbr = compsRes.ok ? compsRes.multiples.PBR : null;
    const compsEvEbitda = compsRes.ok ? compsRes.multiples.EV_EBITDA : null;
    const recModels = [
      {
        id: 'FCFF_DCF',
        label: 'FCFF DCF (Gordon 영구)',
        valid: fcffRes.ok && F(fcffRes.price),
        low: fcffRes.ok && F(fcffRes.price) ? fcffRes.price * 0.9 : null,
        mid: fcffRes.ok ? fcffRes.price : null,
        high: fcffRes.ok && F(fcffRes.price) ? fcffRes.price * 1.1 : null,
        unit: '원',
        reason: fcffRes.ok ? 'WACC 할인 · EV→Equity 브릿지' : fcffRes.error,
      },
      {
        id: 'FCFF_EXIT',
        label: 'FCFF DCF (Exit EV/EBITDA)',
        valid: Boolean(fcffRes.ok && fcffRes.exitValuation?.valid && F(fcffRes.exitValuation.price)),
        low: fcffRes.exitValuation?.price ?? null,
        mid: fcffRes.exitValuation?.price ?? null,
        high: fcffRes.exitValuation?.price ?? null,
        unit: '원',
        reason: fcffRes.exitValuation?.valid ? `${fcffRes.exitValuation.exitMultiple}x Exit` : (fcffRes.exitValuation?.reason || '미적용'),
      },
      {
        id: 'FCFE_DCF',
        label: 'FCFE 직접 DCF (Ke 할인)',
        valid: fcfeRes.ok && F(fcfeRes.price),
        low: fcfeRes.ok && F(fcfeRes.price) ? fcfeRes.price * 0.9 : null,
        mid: fcfeRes.ok ? fcfeRes.price : null,
        high: fcfeRes.ok && F(fcfeRes.price) ? fcfeRes.price * 1.1 : null,
        unit: '원',
        reason: fcfeRes.ok ? 'Ke 직접 할인 · 브릿지 이중차감 없음' : fcfeRes.error,
      },
      {
        id: 'EV_EBITDA',
        label: '피어 EV/EBITDA (P25~P75)',
        valid: Boolean(compsEvEbitda?.impliedPrice && F(compsEvEbitda.impliedPrice.mid)),
        low: compsEvEbitda?.impliedPrice?.low ?? null,
        mid: compsEvEbitda?.impliedPrice?.mid ?? null,
        high: compsEvEbitda?.impliedPrice?.high ?? null,
        unit: '원',
        reason: compsEvEbitda?.impliedStatus || '',
      },
      {
        id: 'PER',
        label: '피어 PER (P25~P75)',
        valid: Boolean(compsPer?.impliedPrice && F(compsPer.impliedPrice.mid)),
        low: compsPer?.impliedPrice?.low ?? null,
        mid: compsPer?.impliedPrice?.mid ?? null,
        high: compsPer?.impliedPrice?.high ?? null,
        unit: '원',
        reason: compsPer?.impliedStatus || '',
      },
      {
        id: 'PBR',
        label: '피어 PBR (P25~P75)',
        valid: Boolean(compsPbr?.impliedPrice && F(compsPbr.impliedPrice.mid)),
        low: compsPbr?.impliedPrice?.low ?? null,
        mid: compsPbr?.impliedPrice?.mid ?? null,
        high: compsPbr?.impliedPrice?.high ?? null,
        unit: '원',
        reason: compsPbr?.impliedStatus || '',
      },
      {
        id: 'MONTE_CARLO',
        label: 'Monte Carlo (P10~P90)',
        valid: Boolean(mcRes.ok && mcRes.perShare && mcRes.quantiles),
        low: mcRes.quantiles?.p10 ?? null,
        mid: mcRes.quantiles?.p50 ?? null,
        high: mcRes.quantiles?.p90 ?? null,
        unit: '원',
        reason: mcRes.ok ? `시드 ${mcRes.seed} · 유효 ${mcRes.validDraws}/${mcRes.totalDraws}` : mcRes.error,
      },
    ];

    const rec = reconcileModels({
      sector,
      models: recModels,
      marketPrice: p.price,
      currency: baseObj.currency,
      valuationDate: `${baseObj.year || ''}-12-31`,
      integrity,
    });

    const scaleMax = Math.max(1, ...(rec.items.flatMap((x) => [x.low, x.mid, x.high].filter(F))), F(p.price) ? p.price : 0) * 1.08;
    recEl.innerHTML = `
      <div class="fi63-policy-banner">${escHtml(rec.sectorLabel)} · ${escHtml(rec.averagingPolicy)}${rec.divergenceNotes.length ? ' · ' + escHtml(rec.divergenceNotes.join(' ')) : ''}</div>
      <div class="tablewrap">
        <table>
          <thead><tr><th>모형</th><th>적합성</th><th>하단 (Low)</th><th>중심 (Mid)</th><th>상단 (High)</th><th>Football Field 분포</th><th>근거 / 제한</th></tr></thead>
          <tbody>
            ${rec.items.map((x) => {
              const barHtml = x.usable && F(x.low) && F(x.high)
                ? `<div class="fi63-ff-track"><span class="fi63-ff-range" style="left:${Math.max(0, Math.min(96, (x.low / scaleMax) * 100)).toFixed(1)}%;width:${Math.max(3, ((x.high - x.low) / scaleMax) * 100).toFixed(1)}%"></span><i class="fi63-ff-mid" style="left:${Math.max(1, Math.min(98, (x.mid / scaleMax) * 100)).toFixed(1)}%"></i></div>`
                : '—';
              return `<tr><td><strong>${escHtml(x.label)}</strong></td><td><span class="badge">${escHtml(x.suitability)}</span></td><td>${fmtWon(x.low)}</td><td><strong>${fmtWon(x.mid)}</strong></td><td>${fmtWon(x.high)}</td><td>${barHtml}</td><td><small>${escHtml(x.suitabilityReason)}</small></td></tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    lastTraceJson = {
      schema: 'FI_V63_VALUATION_TRACE_1',
      generatedAt: new Date().toISOString(),
      entity: { name: baseObj.name, year: baseObj.year, fs: baseObj.fs, source: baseObj.source, receipt: baseObj.receipt, currency: baseObj.currency },
      integrity: integrity ? { grade: integrity.dataQuality.grade, completenessPct: integrity.dataQuality.completenessPct, freshness: integrity.freshness, issues: integrity.issues } : null,
      assumptions: p,
      assumptionFlags: flags,
      beta: { unlevered: unlev, relevered: rel },
      fcff: fcffRes,
      fcfe: fcfeRes,
      comparables: compsRes,
      reverseDcf: revRes,
      monteCarlo: mcRes,
      reconciliation: rec,
    };
  }

  function onPageFlush(cur) {
    if (cur === 'valuation') {
      renderValuationPanel();
    }
  }

  window.fi63Valuation = {
    version: '63.0.0',
    DEFAULT_MC_CORR,
    unleverBeta,
    releverBeta,
    peerBetaSummary,
    fcffValuation,
    fcfeValuation,
    comparableValuation,
    reverseDcf,
    monteCarlo,
    assessSectorSuitability,
    reconcileModels,
    validateAssumptions,
    onPageFlush,
    renderValuationPanel,
  };
})();
