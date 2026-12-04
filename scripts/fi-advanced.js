/* FI V62.0 — Advanced Financial Analysis: Piotroski F-Score, Extended DCF Sensitivity,
   Auditable Calculation Breakdowns & Scenario Comparisons (no-build defer module) */
(() => {
  'use strict';

  const F = Number.isFinite;
  const escHtml = (s) => (typeof esc === 'function'
    ? esc(s)
    : String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const normStr = (s) => String(s ?? '').replace(/\s/g, '');
  const parseNum = (v) => {
    if (typeof num === 'function') return num(v);
    if (v === null || v === undefined) return null;
    const s = String(v).trim().replace(/,/g, '').replace(/^\((.+)\)$/, '-$1');
    return /^-?\d+(\.\d+)?$/.test(s) && F(Number(s)) ? Number(s) : null;
  };
  const fmtNum = (v, d = 2) => (F(v) ? v.toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
  const fmtPct = (v, d = 2) => (F(v) ? (v * 100).toFixed(d) + '%' : '—');
  const fmtMoney = (v) => (F(v) ? v.toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '억' : '—');
  const fmtWon = (v) => (F(v) ? Math.round(v).toLocaleString('ko-KR') + '원' : '—');

  // Extra account definitions for Piotroski F-Score (never mutates core defs)
  const extraDefs = {
    cogs: ['IS', ['ifrs-full_CostOfSales', 'ifrs_CostOfSales'], ['매출원가']],
    grossProfit: ['IS', ['ifrs-full_GrossProfit', 'ifrs_GrossProfit'], ['매출총이익', '매출총이익(손실)']],
    ltDebt: ['BS', ['ifrs-full_NoncurrentLiabilities', 'ifrs_NoncurrentLiabilities'], ['비유동부채', '장기부채']],
  };

  function pickAccount(rows, key, field = 'thstrm_amount') {
    if (!Array.isArray(rows) || !rows.length) return { v: null, id: '', n: '자료 없음', method: '미조회' };
    if (typeof defs === 'object' && defs[key] && typeof pickFrom === 'function') {
      return pickFrom(rows, key, field);
    }
    const spec = extraDefs[key];
    if (!spec) return { v: null, id: '', n: '미정의', method: '미정의' };
    const [sj, ids, names] = spec;
    const normNames = names.map(normStr);
    for (const div of sj === 'IS' ? ['IS', 'CIS'] : [sj]) {
      const scope = rows.filter((r) => r.sj_div === div && (!r.account_detail || r.account_detail === '-'));
      let hits = scope.filter((r) => ids.includes(r.account_id));
      let method = '표준 계정 ID';
      if (!hits.length) {
        hits = scope.filter((r) => normNames.includes(normStr(r.account_nm)));
        method = '계정명 일치';
      }
      if (!hits.length) continue;
      if (hits.some((r) => parseNum(r[field]) === null)) {
        return { v: null, id: hits.map((r) => r.account_id).join(', '), n: '금액 누락', method };
      }
      const vals = hits.map((r) => parseNum(r[field]));
      if (new Set(vals).size !== 1) {
        return { v: null, id: hits.map((r) => r.account_id).join(', '), n: '중복 계정 확인 필요', method };
      }
      return { v: vals[0], id: hits[0].account_id || '', n: hits[0].account_nm || key, method: method + (hits.length > 1 ? ' · 동일 금액 중복' : '') };
    }
    return { v: null, id: '', n: '계정 없음', method: '계정 없음' };
  }

  function resolveGrossProfit(rows, field) {
    const direct = pickAccount(rows, 'grossProfit', field);
    if (F(direct.v)) return direct;
    const rev = pickAccount(rows, 'rev', field);
    const cogs = pickAccount(rows, 'cogs', field);
    if (F(rev.v) && F(cogs.v)) {
      return { v: rev.v - cogs.v, id: `${rev.id || 'rev'}-${cogs.id || 'cogs'}`, n: '매출액 − 매출원가 (파생)', method: '파생 계산 (매출액 − 매출원가)' };
    }
    return { v: null, id: '', n: '매출총이익/매출원가 누락', method: '결측 (보간 안 함)' };
  }

  /**
   * 1. Piotroski F-Score (9 academic binary signals, strict no-imputation)
   * @param {Array} rows - Raw DART / synthetic financial statement rows
   * @param {Object} [opts] - Optional verified user inputs:
   *   { sharesCurrent, sharesPrior, priorBeginAssets, ltDebtCurrent, ltDebtPrior }
   */
  function piotroski(rows, opts = {}) {
    const warnings = [];
    const safeRows = Array.isArray(rows) ? rows : [];
    const currencies = [...new Set(safeRows.filter((r) => ['BS', 'IS', 'CIS', 'CF'].includes(r.sj_div)).map((r) => r.currency).filter(Boolean))];
    const mixedCurrency = currencies.length > 1;
    if (mixedCurrency) warnings.push(`복수 통화 감지 (${currencies.join(', ')}) — 비율 비교 보류`);

    const get = (k, f) => pickAccount(safeRows, k, f);
    const cur = {
      assets: get('assets', 'thstrm_amount'),
      liab: get('liab', 'thstrm_amount'),
      ca: get('ca', 'thstrm_amount'),
      cl: get('cl', 'thstrm_amount'),
      rev: get('rev', 'thstrm_amount'),
      net: get('net', 'thstrm_amount'),
      ocf: get('ocf', 'thstrm_amount'),
      gp: resolveGrossProfit(safeRows, 'thstrm_amount'),
      ltDebt: F(opts.ltDebtCurrent)
        ? { v: opts.ltDebtCurrent, id: 'manual', n: '비유동부채 (사용자 입력)', method: '사용자 수동 입력' }
        : get('ltDebt', 'thstrm_amount'),
    };
    const prev = {
      assets: get('assets', 'frmtrm_amount'),
      liab: get('liab', 'frmtrm_amount'),
      ca: get('ca', 'frmtrm_amount'),
      cl: get('cl', 'frmtrm_amount'),
      rev: get('rev', 'frmtrm_amount'),
      net: get('net', 'frmtrm_amount'),
      gp: resolveGrossProfit(safeRows, 'frmtrm_amount'),
      ltDebt: F(opts.ltDebtPrior)
        ? { v: opts.ltDebtPrior, id: 'manual', n: '전기 비유동부채 (사용자 입력)', method: '사용자 수동 입력' }
        : get('ltDebt', 'frmtrm_amount'),
    };
    const prev2Assets = F(opts.priorBeginAssets)
      ? { v: opts.priorBeginAssets, id: 'manual', n: '전기초 자산총계 (사용자 입력)', method: '사용자 수동 입력' }
      : get('assets', 'bfefrmtrm_amount');

    const sharesCur = F(opts.sharesCurrent) && opts.sharesCurrent > 0 ? opts.sharesCurrent : null;
    const sharesPrev = F(opts.sharesPrior) && opts.sharesPrior > 0 ? opts.sharesPrior : null;

    // Basic accounting range checks (AGENTS.md §2.1)
    if (F(cur.assets.v) && cur.assets.v <= 0) warnings.push('당기 자산총계가 0 이하입니다.');
    if (F(prev.assets.v) && prev.assets.v <= 0) warnings.push('전기 자산총계가 0 이하입니다.');
    if (F(cur.ca.v) && F(cur.assets.v) && cur.ca.v > cur.assets.v) warnings.push('회계 경계 경고: 당기 유동자산 > 자산총계');
    if (F(cur.cl.v) && F(cur.liab.v) && cur.liab.v > 0 && cur.cl.v > cur.liab.v) warnings.push('회계 경계 경고: 당기 유동부채 > 부채총계');
    if (F(cur.ltDebt.v) && cur.ltDebt.v < 0) warnings.push('회계 경계 경고: 당기 비유동부채 음수');
    if (F(prev.ltDebt.v) && prev.ltDebt.v < 0) warnings.push('회계 경계 경고: 전기 비유동부채 음수');

    const blocked = mixedCurrency || !safeRows.length;
    const div = (a, b) => (F(a) && F(b) && b > 0 ? a / b : null);

    const roaCur = blocked ? null : div(cur.net.v, prev.assets.v);
    const roaPrev = blocked ? null : div(prev.net.v, prev2Assets.v);
    const cfoCur = blocked ? null : div(cur.ocf.v, prev.assets.v);
    const levCur = blocked || (F(cur.ltDebt.v) && cur.ltDebt.v < 0) ? null : div(cur.ltDebt.v, cur.assets.v);
    const levPrev = blocked || (F(prev.ltDebt.v) && prev.ltDebt.v < 0) ? null : div(prev.ltDebt.v, prev.assets.v);
    const liqCur = blocked ? null : div(cur.ca.v, cur.cl.v);
    const liqPrev = blocked ? null : div(prev.ca.v, prev.cl.v);
    const gmCur = blocked ? null : div(cur.gp.v, cur.rev.v);
    const gmPrev = blocked ? null : div(prev.gp.v, prev.rev.v);
    const turnCur = blocked ? null : div(cur.rev.v, prev.assets.v);
    const turnPrev = blocked ? null : div(prev.rev.v, prev2Assets.v);

    const sig = (id, group, label, formula, curVal, prevVal, evalFn, missingReason, provenance, unit = 'ratio') => {
      const res = evalFn();
      const score = res === null ? null : (res ? 1 : 0);
      const delta = F(curVal) && F(prevVal) ? curVal - prevVal : null;
      return {
        id, group, label, formula, unit,
        current: curVal, prior: prevVal, delta, score,
        status: score === null ? '결측 (보간 안 함)' : (score === 1 ? '충족 (+1)' : '미충족 (0)'),
        reason: score === null ? missingReason : '',
        provenance,
      };
    };

    const signals = [
      sig('F_ROA', '수익성', '1. 당기 ROA > 0', '당기순이익 / 전기말 자산총계 > 0',
        roaCur, null, () => (roaCur === null ? null : roaCur > 0),
        blocked ? '복수 통화 또는 원자료 없음' : '당기순이익 또는 전기말 자산총계(양수) 누락',
        `${cur.net.method} / ${prev.assets.method}`),

      sig('F_CFO', '수익성', '2. 영업현금흐름(CFO) > 0', '영업활동현금흐름 / 전기말 자산총계 > 0',
        cfoCur, null, () => (cfoCur === null ? null : cfoCur > 0),
        blocked ? '복수 통화 또는 원자료 없음' : '영업활동현금흐름 또는 전기말 자산총계(양수) 누락',
        `${cur.ocf.method} / ${prev.assets.method}`),

      sig('F_DROA', '수익성', '3. ROA 개선 (ΔROA > 0)', '당기 ROA > 전기 ROA (전기순이익 / 전전기말 자산)',
        roaCur, roaPrev, () => (roaCur === null || roaPrev === null ? null : roaCur > roaPrev),
        blocked ? '복수 통화 또는 원자료 없음' : '전기순이익 또는 전기초(전전기말) 자산총계 누락',
        `${cur.net.method} / ${prev2Assets.method}`),

      sig('F_ACCRUAL', '수익성', '4. 이익의 질 (CFO > ROA)', '영업활동현금흐름 > 당기순이익 (발생액 음수)',
        cfoCur, roaCur, () => (cfoCur === null || roaCur === null ? null : cfoCur > roaCur),
        blocked ? '복수 통화 또는 원자료 없음' : '영업현금흐름·당기순이익 또는 전기말 자산 누락',
        `${cur.ocf.method} vs ${cur.net.method}`),

      sig('F_DLEVER', '레버리지·유동성', '5. 장기부채비율 하락 (ΔLEVER < 0)', '(당기 비유동부채/당기자산) < (전기 비유동부채/전기자산)',
        levCur, levPrev, () => (levCur === null || levPrev === null ? null : levCur < levPrev),
        blocked ? '복수 통화 또는 원자료 없음' : '당기/전기 비유동부채 또는 자산총계 누락',
        `${cur.ltDebt.method} / ${prev.ltDebt.method}`),

      sig('F_DLIQUID', '레버리지·유동성', '6. 유동비율 상승 (ΔLIQUID > 0)', '(당기 유동자산/유동부채) > (전기 유동자산/유동부채)',
        liqCur, liqPrev, () => (liqCur === null || liqPrev === null ? null : liqCur > liqPrev),
        blocked ? '복수 통화 또는 원자료 없음' : '당기/전기 유동자산 또는 양수 유동부채 누락',
        `${cur.ca.method} / ${cur.cl.method}`, 'multiple'),

      sig('F_EQ_OFFER', '레버리지·유동성', '7. 신주 미발행 (EQ_OFFER)', '당기 발행주식수 ≤ 전기 발행주식수 (사용자 확인 입력)',
        sharesCur, sharesPrev, () => (sharesCur === null || sharesPrev === null ? null : sharesCur <= sharesPrev),
        '당기/전기 발행주식수 미입력 (공시 원문 확인 후 입력 필요)',
        sharesCur !== null && sharesPrev !== null ? '사용자 수동 입력 (추정/확인)' : '미입력', 'shares'),

      sig('F_DMARGIN', '영업효율성', '8. 매출총이익률 상승 (ΔMARGIN > 0)', '(당기 매출총이익/매출) > (전기 매출총이익/매출)',
        gmCur, gmPrev, () => (gmCur === null || gmPrev === null ? null : gmCur > gmPrev),
        blocked ? '복수 통화 또는 원자료 없음' : '당기/전기 매출총이익(또는 매출원가) 및 양수 매출액 누락',
        `${cur.gp.method} / ${prev.gp.method}`),

      sig('F_DTURN', '영업효율성', '9. 총자산회전율 상승 (ΔTURN > 0)', '(당기 매출/전기말 자산) > (전기 매출/전전기말 자산)',
        turnCur, turnPrev, () => (turnCur === null || turnPrev === null ? null : turnCur > turnPrev),
        blocked ? '복수 통화 또는 원자료 없음' : '당기/전기 매출액 또는 전기초(전전기말) 자산총계 누락',
        `${cur.rev.method} / ${prev2Assets.method}`, 'multiple'),
    ];

    const available = signals.filter((s) => s.score !== null).length;
    const missingCount = 9 - available;
    const score = available > 0 ? signals.reduce((acc, s) => acc + (s.score || 0), 0) : null;
    const complete = available === 9;
    let band = '산출 불가';
    if (complete) {
      band = score >= 7 ? '강함 (7–9점 · 재무건전성 개선 신호)' : score >= 4 ? '중립 (4–6점)' : '약함 (0–3점 · 재무건전성 약화 신호)';
    } else if (available > 0) {
      band = `부분 산출 (${score}/${available}점 · 결측 ${missingCount}개 보간 안 함)`;
    }

    return {
      score,
      available,
      missingCount,
      total: 9,
      complete,
      band,
      currency: currencies.length === 1 ? currencies[0] : (mixedCurrency ? 'MIXED' : 'UNKNOWN'),
      warnings,
      signals,
      manualCount: [opts.sharesCurrent, opts.sharesPrior, opts.priorBeginAssets, opts.ltDebtCurrent, opts.ltDebtPrior].filter(F).length,
      limit: '일반 비금융기업용 학술 선별 지표(Piotroski 2000)이며, 결측 항목은 0점으로 보간하지 않습니다. 투자 권유·신용등급·감사의견을 대체하지 않습니다.',
    };
  }

  /**
   * 2. Extended DCF Sensitivity (Margins, CAPEX, Working Capital + 1-Way Tornado)
   * Reuses global valModel(p, base) directly.
   */
  function dcfSensitivity(params, base, opts = {}) {
    if (typeof valModel !== 'function') throw Error('valModel 엔진이 로드되지 않았습니다.');
    const baseRes = valModel(params, base);
    const perShare = Boolean(baseRes.bridge && F(params.shares) && params.shares > 0);
    const metricVal = (r) => (perShare ? r.price : r.ev);
    const baseMetric = metricVal(baseRes);

    const evalOverride = (patch) => {
      try {
        const nextP = { ...params, ...patch };
        const r = valModel(nextP, base);
        const v = metricVal(r);
        return F(v) ? { value: v, ev: r.ev, equity: r.equity, price: r.price, wacc: r.w.wacc } : null;
      } catch {
        return null;
      }
    };

    const buildGrid = (rowKey, rowLabel, rowOffsets, colKey, colLabel, colOffsets) => {
      const rowVals = rowOffsets.map((d) => +(params[rowKey] + d).toFixed(4));
      const colVals = colOffsets.map((d) => +(params[colKey] + d).toFixed(4));
      const rows = rowVals.map((rv, ri) => ({
        axisVal: rv,
        offset: rowOffsets[ri],
        cells: colVals.map((cv, ci) => {
          const hit = evalOverride({ [rowKey]: rv, [colKey]: cv });
          return {
            rowVal: rv,
            colVal: cv,
            isBase: rowOffsets[ri] === 0 && colOffsets[ci] === 0,
            value: hit ? hit.value : null,
            ev: hit ? hit.ev : null,
            deltaPct: hit && F(baseMetric) && baseMetric !== 0 ? (hit.value - baseMetric) / Math.abs(baseMetric) : null,
          };
        }),
      }));
      return { rowKey, rowLabel, colKey, colLabel, rowVals, colVals, rows, unit: perShare ? '원 (주당 가치)' : '억원 (영업가치 EV)', perShare };
    };

    const marginStep = F(opts.marginStep) ? opts.marginStep : 1;
    const capexStep = F(opts.capexStep) ? opts.capexStep : 1;
    const nwcStep = F(opts.nwcStep) ? opts.nwcStep : 2;
    const offsets5 = [-2, -1, 0, 1, 2];

    const marginCapex = buildGrid(
      'margin', 'EBIT 마진 (%)', offsets5.map((k) => k * marginStep),
      'capex', 'CAPEX 비율 (%)', offsets5.map((k) => k * capexStep)
    );
    const marginNwc = buildGrid(
      'margin', 'EBIT 마진 (%)', offsets5.map((k) => k * marginStep),
      'nwc', '운전자본 비율 (%)', offsets5.map((k) => k * nwcStep)
    );

    const tornadoSpecs = [
      { key: 'margin', label: 'EBIT 마진', delta: marginStep, unit: '%p' },
      { key: 'capex', label: 'CAPEX 비율', delta: capexStep, unit: '%p' },
      { key: 'nwc', label: '운전자본 비율 (ΔNWC)', delta: nwcStep, unit: '%p' },
      { key: 'growth', label: '연 매출 성장률', delta: 1, unit: '%p' },
      { key: 'tg', label: '영구성장률 (g)', delta: 0.5, unit: '%p' },
    ];
    const tornado = tornadoSpecs.map((s) => {
      const lowHit = evalOverride({ [s.key]: +(params[s.key] - s.delta).toFixed(4) });
      const highHit = evalOverride({ [s.key]: +(params[s.key] + s.delta).toFixed(4) });
      const lowVal = lowHit ? lowHit.value : null;
      const highVal = highHit ? highHit.value : null;
      const spread = F(lowVal) && F(highVal) ? Math.abs(highVal - lowVal) : null;
      return {
        ...s,
        baseParam: params[s.key],
        lowParam: +(params[s.key] - s.delta).toFixed(4),
        highParam: +(params[s.key] + s.delta).toFixed(4),
        lowValue: lowVal,
        highValue: highVal,
        deltaLow: F(lowVal) && F(baseMetric) ? lowVal - baseMetric : null,
        deltaHigh: F(highVal) && F(baseMetric) ? highVal - baseMetric : null,
        spread,
      };
    }).sort((a, b) => (b.spread ?? -1) - (a.spread ?? -1));

    return {
      perShare,
      unit: perShare ? '원 (주당 가치)' : '억원 (영업가치 EV)',
      baseMetric,
      baseEv: baseRes.ev,
      baseEquity: baseRes.equity,
      basePrice: baseRes.price,
      marginCapex,
      marginNwc,
      tornado,
    };
  }

  /**
   * 3. Auditable DCF Calculation Breakdown (step-by-step formula trace + metadata)
   */
  function dcfBreakdown(result, base, meta = {}) {
    if (!result || !result.p || !result.w) throw Error('유효한 DCF 계산 결과가 필요합니다.');
    const { p, w, g, forecast } = result;
    const rev0 = base && F(base.rev) ? base.rev / 1e8 : null;
    const terminalFcff = forecast[4].fcff;
    const tvUndiscounted = terminalFcff * (1 + g) / (w.wacc - g);
    const df5 = 1 / ((1 + w.wacc) ** 5);

    return {
      format: 'FI_V62_AUDIT_BREAKDOWN_1',
      generatedAt: new Date().toISOString(),
      meta: {
        name: meta.name || base?.name || '미확인',
        code: meta.code || null,
        year: meta.year || base?.year || null,
        fs: meta.fs || base?.fs || null,
        currency: meta.currency || base?.currency || 'KRW',
        source: meta.source || base?.source || '미확인',
        receipt: meta.receipt || base?.receipt || null,
      },
      waccSteps: [
        { step: '자기자본비용 (Ke)', formula: `${p.rf}% + ${p.beta} × ${p.erp}%`, value: w.ke, display: fmtPct(w.ke) },
        { step: '세후 타인자본비용 (Kd,after)', formula: `${p.kd}% × (1 − ${p.tax}%)`, value: w.kd, display: fmtPct(w.kd) },
        { step: '가중평균자본비용 (WACC)', formula: `Ke×(1−${p.dw}%) + Kd,after×${p.dw}%`, value: w.wacc, display: fmtPct(w.wacc) },
      ],
      fcffSteps: forecast.map((x) => ({
        year: x.i,
        rev: x.rev,
        ebit: x.ebit,
        nopat: x.nopat,
        da: x.da,
        capex: x.capex,
        nwc: x.nwc,
        fcff: x.fcff,
        discountFactor: 1 / ((1 + w.wacc) ** x.i),
        pv: x.pv,
      })),
      terminalSteps: [
        { step: '기준 매출 (Year 0)', formula: '공시 매출액 / 1e8', value: rev0, display: fmtMoney(rev0) },
        { step: '명시적 기간 FCFF 현재가치 합계', formula: 'Σ PV(FCFF_1..5)', value: result.pv, display: fmtMoney(result.pv) },
        { step: '5년 차 FCFF', formula: 'NOPAT_5 + D&A_5 − CAPEX_5 − ΔNWC_5', value: terminalFcff, display: fmtMoney(terminalFcff) },
        { step: '할인 전 영구가치 (TV_5)', formula: `FCFF_5 × (1 + ${p.tg}%) / (WACC − ${p.tg}%)`, value: tvUndiscounted, display: fmtMoney(tvUndiscounted) },
        { step: '5년 차 할인계수', formula: '1 / (1 + WACC)^5', value: df5, display: df5.toFixed(6) },
        { step: '영구가치 현재가치 (PV of TV)', formula: 'TV_5 × DF_5', value: result.tv, display: fmtMoney(result.tv) },
        { step: '영구가치 비중 (TV / EV)', formula: 'PV(TV) / EV', value: result.ev > 0 ? result.tv / result.ev : null, display: result.ev > 0 ? fmtPct(result.tv / result.ev) : '—' },
      ],
      bridgeSteps: [
        { step: '영업가치 (EV)', formula: 'PV(FCFF) + PV(TV)', value: result.ev, display: fmtMoney(result.ev) },
        { step: '(−) 이자부채', formula: '사용자 입력', value: result.bridge ? -p.debt : null, display: result.bridge ? fmtMoney(-p.debt) : '—' },
        { step: '(+) 비영업자산', formula: '사용자 입력', value: result.bridge ? p.nonop : null, display: result.bridge ? fmtMoney(p.nonop) : '—' },
        { step: '(−) 기타 청구권', formula: '사용자 입력', value: result.bridge ? -p.claims : null, display: result.bridge ? fmtMoney(-p.claims) : '—' },
        { step: '보통주 지분가치 (Equity)', formula: 'EV − Debt + NonOp − Claims', value: result.equity, display: fmtMoney(result.equity) },
        { step: 'DCF 주당 가치', formula: F(p.shares) ? `Equity × 1e8 / ${p.shares.toLocaleString('ko-KR')}주` : '주식 수 미입력', value: result.price, display: fmtWon(result.price) },
      ],
    };
  }

  /**
   * 4. Auditable Scenario Comparison with Delta vs Base & Isolated Driver Attribution
   * @param {Array<{type:string, label?:string, params:Object, memo?:string}>} scenarios
   * @param {Object} base - { rev, op, ... }
   */
  function compareScenarios(scenarios, base) {
    if (typeof valModel !== 'function') throw Error('valModel 엔진이 로드되지 않았습니다.');
    if (!Array.isArray(scenarios) || !scenarios.length) return { items: [], baseType: null, comparisons: [] };

    const evaluated = scenarios.map((sc) => {
      const m = valModel(sc.params, base);
      return {
        type: sc.type || 'custom',
        label: sc.label || sc.type || '시나리오',
        memo: sc.memo || '',
        params: sc.params,
        ev: m.ev,
        equity: m.equity,
        price: m.price,
        wacc: m.w.wacc,
        tvShare: m.ev > 0 ? m.tv / m.ev : null,
        fcff5: m.forecast[4].fcff,
      };
    });

    const anchor = evaluated.find((x) => x.type === 'base' || x.label.includes('Base')) || evaluated[0];
    const safeEvalEv = (p) => {
      try { return valModel(p, base).ev; } catch { return null; }
    };

    const driverGroups = [
      { id: 'growth', label: '매출 성장률 효과', keys: ['growth'] },
      { id: 'margin', label: 'EBIT 마진 효과', keys: ['margin'] },
      { id: 'capex', label: 'CAPEX 비율 효과', keys: ['capex'] },
      { id: 'nwc', label: '운전자본 비율 효과', keys: ['nwc'] },
      { id: 'discount', label: '할인율·영구성장 효과', keys: ['rf', 'erp', 'beta', 'kd', 'dw', 'tax', 'tg', 'da'] },
    ];

    const comparisons = evaluated.map((item) => {
      const evDelta = item.ev - anchor.ev;
      const evDeltaPct = anchor.ev !== 0 ? evDelta / Math.abs(anchor.ev) : null;
      const eqDelta = F(item.equity) && F(anchor.equity) ? item.equity - anchor.equity : null;
      const priceDelta = F(item.price) && F(anchor.price) ? item.price - anchor.price : null;
      const priceDeltaPct = F(priceDelta) && F(anchor.price) && anchor.price !== 0 ? priceDelta / Math.abs(anchor.price) : null;

      let attribution = [];
      let residual = 0;
      if (item !== anchor) {
        let sumAttr = 0;
        attribution = driverGroups.map((dg) => {
          const changed = dg.keys.some((k) => item.params[k] !== anchor.params[k]);
          if (!changed) return { id: dg.id, label: dg.label, evEffect: 0 };
          const patch = {};
          for (const k of dg.keys) patch[k] = item.params[k];
          const nextEv = safeEvalEv({ ...anchor.params, ...patch });
          const eff = F(nextEv) ? nextEv - anchor.ev : null;
          if (F(eff)) sumAttr += eff;
          return { id: dg.id, label: dg.label, evEffect: eff };
        });
        residual = attribution.every((a) => F(a.evEffect)) ? evDelta - sumAttr : null;
      }

      return {
        ...item,
        isBase: item === anchor,
        evDelta,
        evDeltaPct,
        eqDelta,
        priceDelta,
        priceDeltaPct,
        attribution,
        interactionResidual: residual,
      };
    });

    return { baseType: anchor.type, baseLabel: anchor.label, items: evaluated, comparisons };
  }

  // ==================== Active-Page Lazy UI Integration ====================
  let lastDeepSig = '';
  let lastValSig = '';
  let activeSensTab = 'marginCapex';

  function renderPiotroskiPanel() {
    const panel = document.getElementById('advancedPanel');
    if (!panel || panel.hidden) return;
    let card = document.getElementById('fi62PiotroskiCard');
    if (!card) {
      card = document.createElement('div');
      card.id = 'fi62PiotroskiCard';
      card.className = 'fi62-card';
      card.innerHTML = `
        <div class="fi62-head">
          <div>
            <h3>Piotroski F-Score (9개 재무건전성 신호)</h3>
            <small class="muted">Piotroski (2000) 기준 · 결측 항목은 0점으로 보간하지 않고 제외 표시합니다.</small>
          </div>
          <span class="fi59-pill fi59-pill-confirmed" id="fi62FScoreBadge">—</span>
        </div>
        <div class="fi62-inputs">
          <label>당기 발행주식수 (주, 선택)<input id="fi62SharesCur" type="number" min="1" step="1" placeholder="공시 원문 확인 후 입력"></label>
          <label>전기 발행주식수 (주, 선택)<input id="fi62SharesPrev" type="number" min="1" step="1" placeholder="EQ_OFFER 산출용"></label>
          <label>전기초(전전기말) 자산총계 (원, 선택)<input id="fi62Prev2Assets" type="number" min="1" step="1" placeholder="원자료 누락 시 입력"></label>
          <button type="button" id="fi62FScoreRecalc">F-Score 재계산</button>
        </div>
        <div class="notice" id="fi62FScoreSummary"></div>
        <div class="tablewrap" id="fi62FScoreTable"></div>
        <p class="muted"><small id="fi62FScoreLimit"></small></p>`;
      const notesH3 = panel.querySelector('#advNotes')?.previousElementSibling;
      if (notesH3) notesH3.before(card); else panel.appendChild(card);
      document.getElementById('fi62FScoreRecalc')?.addEventListener('click', () => { lastDeepSig = ''; renderPiotroskiPanel(); });
    }

    const opts = {
      sharesCurrent: parseNum(document.getElementById('fi62SharesCur')?.value),
      sharesPrior: parseNum(document.getElementById('fi62SharesPrev')?.value),
      priorBeginAssets: parseNum(document.getElementById('fi62Prev2Assets')?.value),
    };
    const rows = typeof data !== 'undefined' && Array.isArray(data) ? data : [];
    const sig = `${rows.length}|${info?.name || ''}|${info?.year || ''}|${info?.fs || ''}|${opts.sharesCurrent}|${opts.sharesPrior}|${opts.priorBeginAssets}`;
    if (sig === lastDeepSig) return;
    lastDeepSig = sig;

    const res = piotroski(rows, opts);
    const badge = document.getElementById('fi62FScoreBadge');
    if (badge) {
      badge.textContent = res.score === null ? '산출 불가' : `${res.score} / ${res.available}점 (총 9항목)`;
      badge.className = 'fi59-pill ' + (res.complete ? (res.score >= 7 ? 'fi59-pill-confirmed' : res.score <= 3 ? 'fi59-pill-risk' : 'fi59-pill-estimated') : 'fi59-pill-missing');
    }
    const sumEl = document.getElementById('fi62FScoreSummary');
    if (sumEl) {
      const warnTxt = res.warnings.length ? ` · 경고: ${res.warnings.join(' / ')}` : '';
      const manTxt = res.manualCount ? ` · 사용자 입력 ${res.manualCount}건 포함` : '';
      sumEl.textContent = `판정 참고: ${res.band}${manTxt}${warnTxt}`;
      sumEl.className = 'notice' + (res.warnings.length ? ' error' : '');
    }
    const fmtVal = (v, unit) => {
      if (!F(v)) return '—';
      if (unit === 'ratio') return fmtPct(v, 2);
      if (unit === 'multiple') return fmtNum(v, 2) + '배';
      if (unit === 'shares') return Math.round(v).toLocaleString('ko-KR') + '주';
      return fmtNum(v, 2);
    };
    const tbl = document.getElementById('fi62FScoreTable');
    if (tbl) {
      tbl.innerHTML = '<table><thead><tr><th>구분</th><th>신호</th><th>당기</th><th>전기</th><th>점수</th><th>상태 / 누락 사유</th><th>출처·매핑</th></tr></thead><tbody>' +
        res.signals.map((s) => `<tr><td>${escHtml(s.group)}</td><td><strong>${escHtml(s.label)}</strong><br><small class="muted">${escHtml(s.formula)}</small></td><td>${escHtml(fmtVal(s.current, s.unit))}</td><td>${escHtml(fmtVal(s.prior, s.unit))}</td><td><strong>${s.score === null ? '—' : s.score}</strong></td><td>${escHtml(s.status)}${s.reason ? '<br><small class="muted">' + escHtml(s.reason) + '</small>' : ''}</td><td><small>${escHtml(s.provenance)}</small></td></tr>`).join('') +
        '</tbody></table>';
    }
    const limEl = document.getElementById('fi62FScoreLimit');
    if (limEl) limEl.textContent = res.limit;
  }

  function renderValuationExtensions() {
    const valOut = document.getElementById('valOutput');
    if (!valOut || valOut.hidden || typeof valResult !== 'object' || !valResult || typeof valBase !== 'object' || !valBase) return;
    const scList = typeof window.fiReportScenarios === 'function' ? window.fiReportScenarios() : [];
    const sig = `${valResult.ev}|${valResult.price}|${valResult.w.wacc}|${activeSensTab}|${scList.length}|${scList.map((s) => s.saved).join(',')}`;
    if (sig === lastValSig) return;
    lastValSig = sig;

    let extWrap = document.getElementById('fi62ValExtWrap');
    if (!extWrap) {
      extWrap = document.createElement('div');
      extWrap.id = 'fi62ValExtWrap';
      extWrap.className = 'fi62-val-ext';
      extWrap.innerHTML = `
        <div class="val-block fi62-card" id="fi62SensBlock">
          <div class="fi62-head">
            <div>
              <h3>영업가정 확장 민감도 (EBIT 마진 · CAPEX · 운전자본)</h3>
              <small class="muted" id="fi62SensSub"></small>
            </div>
            <div class="fi62-tabs" role="tablist" aria-label="확장 민감도 보기">
              <button type="button" data-fi62sens="marginCapex" aria-selected="true">마진 × CAPEX</button>
              <button type="button" data-fi62sens="marginNwc" aria-selected="false">마진 × 운전자본</button>
              <button type="button" data-fi62sens="tornado" aria-selected="false">요인별 영향도</button>
            </div>
          </div>
          <div class="tablewrap val-sens" id="fi62SensTable"></div>
        </div>
        <div class="val-block fi62-card" id="fi62AuditBlock">
          <div class="fi62-head">
            <div>
              <h3>감사 추적 가능 계산 분해 (WACC · FCFF · EV 브릿지)</h3>
              <small class="muted">동일 입력에서 100% 재현 가능한 단계별 수식·중간값 기록</small>
            </div>
            <button type="button" id="fi62ExportAuditJson">계산 분해 JSON</button>
          </div>
          <details open id="fi62BreakdownDetails">
            <summary>단계별 수식 및 중간값 보기</summary>
            <div class="tablewrap" id="fi62BreakdownTable"></div>
          </details>
        </div>
        <div class="val-block fi62-card" id="fi62ScDeltaBlock">
          <div class="fi62-head">
            <div>
              <h3>시나리오 차이 및 요인 분해 (Base 대비 Δ)</h3>
              <small class="muted" id="fi62ScDeltaSub"></small>
            </div>
            <button type="button" id="fi62AutoCompareBtn">기본·낙관·비관 즉시 비교</button>
          </div>
          <div class="tablewrap" id="fi62ScDeltaTable"></div>
        </div>`;
      valOut.appendChild(extWrap);

      extWrap.querySelectorAll('[data-fi62sens]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeSensTab = btn.dataset.fi62sens;
          extWrap.querySelectorAll('[data-fi62sens]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
          lastValSig = '';
          renderValuationExtensions();
        });
      });

      document.getElementById('fi62ExportAuditJson')?.addEventListener('click', () => {
        if (!valResult || !valBase) return;
        const payload = {
          breakdown: dcfBreakdown(valResult, valBase, typeof info === 'object' ? info : {}),
          sensitivity: dcfSensitivity(valResult.p, valBase),
        };
        if (typeof reportSave === 'function') {
          reportSave(`FI-v62-dcf-audit-${valBase.year || 'base'}.json`, JSON.stringify(payload, null, 2), 'application/json');
        }
      });

      document.getElementById('fi62AutoCompareBtn')?.addEventListener('click', () => {
        if (!valResult || !valBase) return;
        const p = valResult.p;
        const syntheticSet = [
          { type: 'bear', label: '비관 (Bear · 예시)', params: { ...p, growth: Math.max(-50, p.growth - 2), margin: p.margin - 2, capex: p.capex + 1, nwc: p.nwc + 2 }, memo: '성장률 −2%p, 마진 −2%p, CAPEX +1%p, 운전자본 +2%p' },
          { type: 'base', label: '기본 (Base · 현재)', params: { ...p }, memo: '현재 입력 가정' },
          { type: 'bull', label: '낙관 (Bull · 예시)', params: { ...p, growth: p.growth + 2, margin: Math.min(100, p.margin + 2), capex: Math.max(0, p.capex - 1), nwc: Math.max(0, p.nwc - 2) }, memo: '성장률 +2%p, 마진 +2%p, CAPEX −1%p, 운전자본 −2%p' },
        ];
        renderScenarioDeltaTable(compareScenarios(syntheticSet, valBase), '현재 입력 기준 가상 3시나리오 비교 (localStorage 미저장 · 투자 전망 아님)');
      });
    }

    // 1. Render Extended DCF Sensitivity
    const sens = dcfSensitivity(valResult.p, valBase);
    const sensSub = document.getElementById('fi62SensSub');
    const sensTbl = document.getElementById('fi62SensTable');
    if (sensSub) sensSub.textContent = `단위: ${sens.unit} · 기본값 ${sens.perShare ? fmtWon(sens.baseMetric) : fmtMoney(sens.baseMetric)} · 기존 valModel 재사용`;

    if (sensTbl) {
      if (activeSensTab === 'tornado') {
        sensTbl.innerHTML = '<table><thead><tr><th>가정 변수</th><th>변동 폭</th><th>하향 시 결과</th><th>상향 시 결과</th><th>변동 범위 (Spread)</th></tr></thead><tbody>' +
          sens.tornado.map((t) => {
            const fmtV = (v) => (sens.perShare ? fmtWon(v) : fmtMoney(v));
            return `<tr><td><strong>${escHtml(t.label)}</strong> (${t.baseParam}%)</td><td>±${t.delta}${t.unit}</td><td>${escHtml(fmtV(t.lowValue))}</td><td>${escHtml(fmtV(t.highValue))}</td><td><strong>${escHtml(fmtV(t.spread))}</strong></td></tr>`;
          }).join('') +
          '</tbody></table>';
      } else {
        const g = activeSensTab === 'marginNwc' ? sens.marginNwc : sens.marginCapex;
        const fmtCell = (v) => (F(v) ? (g.perShare ? Math.round(v).toLocaleString('ko-KR') : fmtNum(v, 1)) : '—');
        const cellCls = (c) => {
          if (c.isBase) return 'center';
          if (c.value === null) return 'na fi59-hm-na';
          if (!F(c.deltaPct)) return '';
          if (c.deltaPct >= 0.12) return 'fi59-hm-high';
          if (c.deltaPct > 0.01) return 'fi59-hm-up';
          if (c.deltaPct <= -0.12) return 'fi59-hm-low';
          if (c.deltaPct < -0.01) return 'fi59-hm-down';
          return '';
        };
        sensTbl.innerHTML = `<table><thead><tr><th>${escHtml(g.rowLabel)} / ${escHtml(g.colLabel)}</th>` +
          g.colVals.map((cv) => `<th>${cv}%</th>`).join('') +
          '</tr></thead><tbody>' +
          g.rows.map((row) => `<tr><th>${row.axisVal}%</th>` + row.cells.map((c) => `<td class="${cellCls(c)}">${escHtml(fmtCell(c.value))}</td>`).join('') + '</tr>').join('') +
          '</tbody></table>';
      }
    }

    // 2. Render Auditable Calculation Breakdown
    const bd = dcfBreakdown(valResult, valBase, typeof info === 'object' ? info : {});
    const bdTbl = document.getElementById('fi62BreakdownTable');
    if (bdTbl) {
      const allRows = [
        ...bd.waccSteps.map((s) => ['자본비용', s.step, s.formula, s.display]),
        ...bd.terminalSteps.map((s) => ['영구가치·할인', s.step, s.formula, s.display]),
        ...bd.bridgeSteps.map((s) => ['지분가치 브릿지', s.step, s.formula, s.display]),
      ];
      bdTbl.innerHTML = '<table><thead><tr><th>단계</th><th>항목</th><th>계산 수식 / 기준</th><th>산출값</th></tr></thead><tbody>' +
        allRows.map((r) => `<tr><td>${escHtml(r[0])}</td><td><strong>${escHtml(r[1])}</strong></td><td><code>${escHtml(r[2])}</code></td><td><strong>${escHtml(r[3])}</strong></td></tr>`).join('') +
        '</tbody></table>';
    }

    // 3. Render Scenario Delta Comparison from saved scenarios (or prompt)
    if (scList.length >= 2) {
      const mapped = scList.map((s) => ({
        type: s.type.includes('Base') ? 'base' : s.type.includes('Bull') ? 'bull' : 'bear',
        label: s.type,
        params: s.params,
        memo: s.memo,
      }));
      renderScenarioDeltaTable(compareScenarios(mapped, valBase), '저장된 시나리오(fi.valuation.scenarios.v1) 기준 Base 대비 차이 및 요인 분해');
    } else {
      const sub = document.getElementById('fi62ScDeltaSub');
      const tbl = document.getElementById('fi62ScDeltaTable');
      if (sub) sub.textContent = '2개 이상 시나리오를 저장하거나 우측 [기본·낙관·비관 즉시 비교]를 눌러 요인 분해를 확인하세요.';
      if (tbl) tbl.innerHTML = '<div class="empty">저장된 비교 시나리오가 2개 미만입니다.</div>';
    }
  }

  function renderScenarioDeltaTable(cmp, subtitle) {
    const sub = document.getElementById('fi62ScDeltaSub');
    const tbl = document.getElementById('fi62ScDeltaTable');
    if (sub) sub.textContent = subtitle;
    if (!tbl || !cmp.comparisons.length) return;
    const signedMoney = (v) => (F(v) ? (v > 0 ? '+' : '') + fmtMoney(v) : '—');
    const signedWon = (v) => (F(v) ? (v > 0 ? '+' : '') + fmtWon(v) : '—');
    tbl.innerHTML = '<table><thead><tr><th>시나리오</th><th>EV (억원)</th><th>EV Δ vs Base</th><th>주당 가치</th><th>주당 Δ vs Base</th><th>주요 요인 분해 (EV 억원)</th></tr></thead><tbody>' +
      cmp.comparisons.map((c) => {
        const attrTxt = c.isBase
          ? '기준 시나리오 (Base)'
          : c.attribution.filter((a) => F(a.evEffect) && Math.abs(a.evEffect) >= 0.05).map((a) => `${a.label} ${signedMoney(a.evEffect)}`).join(' · ') +
            (F(c.interactionResidual) && Math.abs(c.interactionResidual) >= 0.05 ? ` · 상호작용 ${signedMoney(c.interactionResidual)}` : '');
        return `<tr><td><strong>${escHtml(c.label)}</strong></td><td>${escHtml(fmtMoney(c.ev))}</td><td>${c.isBase ? '기준' : escHtml(`${signedMoney(c.evDelta)} (${fmtPct(c.evDeltaPct, 1)})`)}</td><td>${escHtml(fmtWon(c.price))}</td><td>${c.isBase ? '기준' : escHtml(signedWon(c.priceDelta))}</td><td><small>${escHtml(attrTxt || '변동 없음')}</small></td></tr>`;
      }).join('') +
      '</tbody></table>';
  }

  function onPageFlush(cur) {
    if (cur === 'deep') renderPiotroskiPanel();
    else if (cur === 'valuation') renderValuationExtensions();
  }

  window.fi62Advanced = {
    version: '62.0',
    piotroski,
    dcfSensitivity,
    dcfBreakdown,
    compareScenarios,
    onPageFlush,
    renderPiotroskiPanel,
    renderValuationExtensions,
  };
})();
