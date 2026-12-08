/* Financial Intelligence V71.0 — Global Research Integration (US SEC EDGAR -> FI Core Engines) */
(function () {
  'use strict';

  const VERSION = '71.0.0';
  const FORMAT = 'FI_GLOBAL_RESEARCH_V71';
  const ANNUAL_FORMS = ['10-K', '10-K/A', '20-F', '20-F/A'];
  const ANNUAL_FORM_SET = new Set(ANNUAL_FORMS);

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function isIsoDate(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  }

  function buildSecFilingUrl(cikRaw, accnRaw) {
    const cik10 = window.fi70Sec && typeof window.fi70Sec.padCik10 === 'function'
      ? window.fi70Sec.padCik10(cikRaw)
      : null;
    const accn = window.fi70Sec && typeof window.fi70Sec.normalizeAccn === 'function'
      ? window.fi70Sec.normalizeAccn(accnRaw)
      : null;
    if (!cik10 || !accn || !/^\d{10}-\d{2}-\d{6}$/.test(accn)) return null;
    const cikNum = String(Number(cik10));
    const accnNoDash = accn.replace(/-/g, '');
    return 'https://www.sec.gov/Archives/edgar/data/' + cikNum + '/' + accnNoDash + '/';
  }

  // Canonical mapping from SEC parsed/normalized keys -> FI core engine row IDs.
  // Preserves exact original XBRL tag & taxonomy in row metadata; never imputes missing values.
  const FI_ROW_SPECS = [
    { key: 'assets', sj_div: 'BS', account_id: 'ifrs-full_Assets', label: '자산총계', source: 'norm' },
    { key: 'liab', sj_div: 'BS', account_id: 'ifrs-full_Liabilities', label: '부채총계', source: 'norm' },
    // Strict NCI guard: use normalized equityTotal ONLY (never silently substitute equityParent when NCI is unreconciled)
    { key: 'equityTotal', sj_div: 'BS', account_id: 'ifrs-full_Equity', label: '자본총계', source: 'norm' },
    { key: 'ca', sj_div: 'BS', account_id: 'ifrs-full_CurrentAssets', label: '유동자산', source: 'parsed' },
    { key: 'cl', sj_div: 'BS', account_id: 'ifrs-full_CurrentLiabilities', label: '유동부채', source: 'parsed' },
    { key: 'cash', sj_div: 'BS', account_id: 'ifrs-full_CashAndCashEquivalents', label: '현금및현금성자산', source: 'parsed' },
    { key: 'inv', sj_div: 'BS', account_id: 'ifrs-full_Inventories', label: '재고자산', source: 'parsed' },
    { key: 'ltDebt', sj_div: 'BS', account_id: 'ifrs-full_NoncurrentLiabilities', label: '비유동부채', source: 'parsed' },
    { key: 'rev', sj_div: 'IS', account_id: 'ifrs-full_Revenue', label: '매출액', source: 'norm' },
    { key: 'cogs', sj_div: 'IS', account_id: 'ifrs-full_CostOfSales', label: '매출원가', source: 'parsed' },
    { key: 'grossProfit', sj_div: 'IS', account_id: 'ifrs-full_GrossProfit', label: '매출총이익', source: 'parsed' },
    { key: 'op', sj_div: 'IS', account_id: 'ifrs-full_ProfitLossFromOperatingActivities', label: '영업이익', source: 'norm' },
    { key: 'interest', sj_div: 'IS', account_id: 'ifrs-full_InterestExpense', label: '이자비용', source: 'parsed' },
    { key: 'net', sj_div: 'IS', account_id: 'ifrs-full_ProfitLoss', label: '당기순이익', source: 'norm' },
    { key: 'ocf', sj_div: 'CF', account_id: 'ifrs-full_CashFlowsFromUsedInOperatingActivities', label: '영업활동현금흐름', source: 'norm' },
    { key: 'icf', sj_div: 'CF', account_id: 'ifrs-full_CashFlowsFromUsedInInvestingActivities', label: '투자활동현금흐름', source: 'parsed' },
    { key: 'fcf', sj_div: 'CF', account_id: 'ifrs-full_CashFlowsFromUsedInFinancingActivities', label: '재무활동현금흐름', source: 'parsed' },
    // Strict Cash CAPEX only (never non-cash capex)
    { key: 'capexCash', sj_div: 'CF', account_id: 'ifrs-full_PurchaseOfPropertyPlantAndEquipment', label: '유형자산 취득 현금유출 (Cash CAPEX)', source: 'norm', factKey: 'capex' },
  ];

  function readPeriodValue(entry, spec) {
    if (!entry || !entry.ok) return null;
    if (spec.source === 'norm') {
      const m = entry.normalized && entry.normalized.metrics;
      const v = m ? m[spec.key] : null;
      return isFiniteNum(v) ? v : null;
    }
    const pm = entry.parsed && entry.parsed.metrics;
    const v = pm ? pm[spec.key] : null;
    return isFiniteNum(v) ? v : null;
  }

  function readSelectedFact(entry, spec) {
    const sf = entry && entry.parsed && entry.parsed.selectedFacts;
    if (!sf) return null;
    const k = spec.factKey || spec.key;
    if (sf[k]) return sf[k];
    if (spec.key === 'equityTotal') return sf.equityTotal || sf.equity || sf.equityParent || null;
    return null;
  }

  /**
   * Discovers coherent annual fiscal end dates from SEC submissions (preferred) or CompanyFacts fallback,
   * strictly respecting Point-in-Time (asOfDate / asOfTimestamp) and deduplicating amendments per reportDate.
   */
  function discoverAnnualPeriods(factsJson, submissionsJson, opts) {
    const options = opts || {};
    const maxYears = Number.isInteger(options.maxYears) && options.maxYears > 0 ? Math.min(options.maxYears, 10) : 5;
    const anchorEndDate = isIsoDate(options.fiscalEndDate) ? options.fiscalEndDate : null;
    const byEndDate = new Map();

    if (submissionsJson && window.fi70Sec && typeof window.fi70Sec.parseSubmissions === 'function') {
      const sub = window.fi70Sec.parseSubmissions(submissionsJson, {
        asOfDate: options.asOfDate,
        asOfTimestamp: options.asOfTimestamp,
      });
      if (sub && sub.ok && Array.isArray(sub.filings)) {
        for (let i = 0; i < sub.filings.length; i++) {
          const f = sub.filings[i];
          if (!ANNUAL_FORM_SET.has(f.form)) continue;
          if (!isIsoDate(f.reportDate)) continue;
          if (anchorEndDate && f.reportDate > anchorEndDate) continue;
          const prev = byEndDate.get(f.reportDate);
          if (!prev) {
            byEndDate.set(f.reportDate, {
              fiscalEndDate: f.reportDate,
              fiscalYear: Number(f.reportDate.slice(0, 4)),
              form: f.form,
              filedDate: f.filingDate,
              acceptanceDateTime: f.acceptanceDateTime || null,
            });
          } else {
            const prevTs = prev.acceptanceDateTime || (prev.filedDate ? prev.filedDate + 'T00:00:00Z' : '');
            const curTs = f.acceptanceDateTime || (f.filingDate ? f.filingDate + 'T00:00:00Z' : '');
            if (curTs > prevTs || (curTs === prevTs && f.isAmendment && !/\/A$/i.test(prev.form || ''))) {
              byEndDate.set(f.reportDate, {
                fiscalEndDate: f.reportDate,
                fiscalYear: Number(f.reportDate.slice(0, 4)),
                form: f.form,
                filedDate: f.filingDate,
                acceptanceDateTime: f.acceptanceDateTime || null,
              });
            }
          }
        }
      }
    }

    // Fallback: also discover annual report dates from CompanyFacts (e.g., older comparative years or when submissionsJson has fewer filings)
    if (factsJson && window.fi70Sec && typeof window.fi70Sec.flattenCompanyFacts === 'function') {
      const flat = window.fi70Sec.flattenCompanyFacts(factsJson);
      if (flat && flat.ok && Array.isArray(flat.facts)) {
        const coreRevTags = new Set(window.fi70Sec.canonicalTagMap.rev.tags.concat(window.fi70Sec.canonicalTagMap.assets.tags));
        for (let i = 0; i < flat.facts.length; i++) {
          const fact = flat.facts[i];
          if (!ANNUAL_FORM_SET.has(fact.form)) continue;
          if (!coreRevTags.has(fact.tag)) continue;
          if (!isIsoDate(fact.end)) continue;
          if (anchorEndDate && fact.end > anchorEndDate) continue;
          if (options.asOfDate && fact.filed && fact.filed > options.asOfDate) continue;
          // For duration facts (rev), require full-year duration (300..400 days) so comparative quarters never leak in
          if (fact.start) {
            const days = Math.round((Date.parse(fact.end) - Date.parse(fact.start)) / 86400000);
            if (!Number.isFinite(days) || days < 300 || days > 400) continue;
          }
          if (!byEndDate.has(fact.end)) {
            byEndDate.set(fact.end, {
              fiscalEndDate: fact.end,
              fiscalYear: Number(fact.end.slice(0, 4)),
              form: fact.form,
              filedDate: fact.filed || null,
              acceptanceDateTime: null,
            });
          }
        }
      }
    }

    const sorted = Array.from(byEndDate.values()).sort((a, b) => a.fiscalEndDate.localeCompare(b.fiscalEndDate));
    return sorted.slice(-maxYears);
  }

  /**
   * Extracts a multi-year normalized SEC historical series (up to 5 fiscal years) with strict
   * accounting, currency homogeneity, and Point-in-Time provenance controls.
   */
  function extractSecHistoricalSeries(factsJson, submissionsJson, opts) {
    const options = opts || {};
    if (!window.fi70Sec || !window.fi701Norm) {
      return { ok: false, error: 'SEC_OR_NORM_ENGINE_UNAVAILABLE', years: [] };
    }
    if (!factsJson || typeof factsJson !== 'object') {
      return { ok: false, error: 'INVALID_FACTS_JSON', years: [] };
    }

    const periods = discoverAnnualPeriods(factsJson, submissionsJson, options);
    if (!periods.length) {
      return { ok: false, error: 'NO_ANNUAL_PERIODS_FOUND', years: [] };
    }

    const years = [];
    for (let i = 0; i < periods.length; i++) {
      const p = periods[i];
      const periodOpts = {
        asOfDate: options.asOfDate,
        asOfTimestamp: options.asOfTimestamp,
        fiscalEndDate: p.fiscalEndDate,
        fy: p.fiscalYear,
        fp: 'FY',
        forms: ANNUAL_FORMS,
        ticker: options.ticker,
        autoSelectCoherentPeriod: false,
      };
      const normalized = window.fi701Norm.normalizeSecStatement(factsJson, submissionsJson, periodOpts);
      const parsed = window.fi70Sec.parseCompanyFacts(factsJson, periodOpts);
      if (!normalized || !normalized.ok || !parsed || !parsed.ok) {
        years.push({
          year: p.fiscalYear,
          fiscalEndDate: p.fiscalEndDate,
          ok: false,
          error: (normalized && normalized.error) || (parsed && parsed.error) || 'NORMALIZATION_FAILED',
          normalized: normalized || null,
          parsed: parsed || null,
          currency: null,
          accountingStandard: null,
          form: p.form || null,
          rceptNo: null,
          filedDate: p.filedDate || null,
          acceptanceDateTime: p.acceptanceDateTime || null,
          isAmendment: false,
          secUrl: null,
          nciStatus: null,
          bsBalanced: null,
          bsGap: null,
        });
        continue;
      }

      const cik10 = normalized.entity.cik;
      const rceptNo = normalized.filing.rceptNo;
      years.push({
        year: normalized.period.fiscalYear || p.fiscalYear,
        fiscalEndDate: normalized.period.fiscalEndDate || p.fiscalEndDate,
        ok: true,
        error: null,
        normalized,
        parsed,
        currency: normalized.basis.currency,
        accountingStandard: normalized.basis.accountingStandard,
        consolidationBasis: normalized.basis.consolidationBasis || 'CFS',
        form: normalized.filing.form,
        rceptNo,
        filedDate: normalized.filing.filedDate,
        acceptanceDateTime: normalized.filing.acceptanceDateTime,
        isAmendment: Boolean(normalized.filing.isAmendment),
        secUrl: buildSecFilingUrl(cik10, rceptNo),
        nciStatus: normalized.identity ? normalized.identity.nciStatus : null,
        bsBalanced: normalized.identity ? normalized.identity.bsBalanced : null,
        bsGap: normalized.identity ? normalized.identity.bsGap : null,
        shares: normalized.shares || null,
      });
    }

    const validYears = years.filter((y) => y.ok);
    const latest = validYears.length ? validYears[validYears.length - 1] : null;
    const currencies = Array.from(new Set(validYears.map((y) => y.currency).filter(Boolean)));
    const standards = Array.from(new Set(validYears.map((y) => y.accountingStandard).filter(Boolean)));

    return {
      ok: Boolean(latest),
      error: latest ? null : ((years[years.length - 1] && years[years.length - 1].error) || 'NO_VALID_NORMALIZED_YEAR'),
      format: FORMAT,
      version: VERSION,
      entity: latest ? { ...latest.normalized.entity } : null,
      latest,
      years,
      validYearsCount: validYears.length,
      currencies,
      comparableCurrency: currencies.length === 1 ? currencies[0] : null,
      mixedCurrency: currencies.length > 1,
      standards,
      mixedStandard: standards.length > 1,
    };
  }

  /**
   * Builds canonical FI engine rows (당기/전기/전전기) for a single target year entry
   * with optional prior/prior2 entries. Comparative values are ONLY populated when currency
   * and accounting standard strictly match and fiscal years are consecutive.
   */
  function buildYearFiRows(curEntry, prevEntry, prev2Entry) {
    if (!curEntry || !curEntry.ok || !curEntry.currency) return [];
    const curCur = curEntry.currency;
    const curStd = curEntry.accountingStandard;
    const prevOk = Boolean(
      prevEntry && prevEntry.ok &&
      prevEntry.currency === curCur &&
      prevEntry.accountingStandard === curStd &&
      Number(curEntry.year) - Number(prevEntry.year) === 1
    );
    const prev2Ok = Boolean(
      prevOk && prev2Entry && prev2Entry.ok &&
      prev2Entry.currency === curCur &&
      prev2Entry.accountingStandard === curStd &&
      Number(prevEntry.year) - Number(prev2Entry.year) === 1
    );

    const entity = curEntry.normalized.entity || {};
    const rows = [];
    for (let i = 0; i < FI_ROW_SPECS.length; i++) {
      const spec = FI_ROW_SPECS[i];
      const v0 = readPeriodValue(curEntry, spec);
      const v1 = prevOk ? readPeriodValue(prevEntry, spec) : null;
      const v2 = prev2Ok ? readPeriodValue(prev2Entry, spec) : null;
      if (v0 === null && v1 === null && v2 === null) continue;
      const fact = readSelectedFact(curEntry, spec);
      const tagSuffix = fact && fact.taxonomy && fact.tag ? ' (' + fact.taxonomy + ':' + fact.tag + ')' : '';
      rows.push({
        sj_div: spec.sj_div,
        account_id: spec.account_id,
        account_nm: spec.label + tagSuffix,
        account_detail: '-',
        thstrm_amount: v0 !== null ? String(v0) : '',
        frmtrm_amount: v1 !== null ? String(v1) : '',
        bfefrmtrm_amount: v2 !== null ? String(v2) : '',
        currency: curCur,
        bsns_year: String(curEntry.year),
        corp_code: entity.cik || '',
        fs_div: 'CFS',
        rcept_no: curEntry.rceptNo || '',
        cik: entity.cik || '',
        ticker: entity.ticker || null,
        form: curEntry.form || null,
        fiscalEndDate: curEntry.fiscalEndDate || null,
        filedDate: curEntry.filedDate || null,
        acceptanceDateTime: curEntry.acceptanceDateTime || null,
        accountingStandard: curStd || null,
        xbrlTag: fact ? fact.tag : null,
        taxonomy: fact ? fact.taxonomy : null,
        provenanceTier: 'verified',
      });
    }
    return rows;
  }

  /**
   * Converts a multi-year SEC historical series into FI-compatible statement rows,
   * metadata, and 5-year trendRows. Fails closed on invalid/missing currency or empty rows.
   */
  function buildFiEngineRowsFromSec(series) {
    if (!series || !series.ok || !series.latest) {
      return { ok: false, error: (series && series.error) || 'INVALID_SEC_SERIES' };
    }
    const latest = series.latest;
    if (!latest.currency) {
      return { ok: false, error: 'MISSING_REPORTING_CURRENCY' };
    }

    const validYears = series.years.filter((y) => y.ok);
    const latestIdx = validYears.length - 1;
    const prevEntry = latestIdx >= 1 ? validYears[latestIdx - 1] : null;
    const prev2Entry = latestIdx >= 2 ? validYears[latestIdx - 2] : null;
    const rows = buildYearFiRows(latest, prevEntry, prev2Entry);
    if (!rows.length) {
      return { ok: false, error: 'EMPTY_CANONICAL_ROWS' };
    }

    const entity = latest.normalized.entity || {};
    const tickerPart = entity.ticker ? entity.ticker + ' · ' : '';
    const displayName = (entity.name || ('CIK ' + entity.cik)) + (entity.ticker ? ' (' + entity.ticker + ')' : '');
    const meta = {
      name: displayName,
      entityName: entity.name || null,
      year: latest.year,
      fs: 'CFS',
      code: entity.cik,
      cik: entity.cik,
      ticker: entity.ticker || null,
      currency: latest.currency,
      accountingStandard: latest.accountingStandard,
      fiscalEndDate: latest.fiscalEndDate,
      form: latest.form,
      rceptNo: latest.rceptNo,
      filedDate: latest.filedDate,
      acceptanceDateTime: latest.acceptanceDateTime,
      isAmendment: latest.isAmendment,
      secUrl: latest.secUrl,
      nciStatus: latest.nciStatus,
      bsBalanced: latest.bsBalanced,
      sourceSystem: 'SEC_EDGAR',
      source: 'SEC EDGAR ' + (latest.form || '10-K') + ' (' + (latest.accountingStandard || '미확인') + ')',
      provenanceTier: 'verified',
      isSample: false,
      displayChosen: (entity.name || entity.cik) + ' (' + tickerPart + 'CIK ' + entity.cik + ')',
    };

    const analyzeFn = (window.fi71Bridge && typeof window.fi71Bridge.analyzeRows === 'function')
      ? window.fi71Bridge.analyzeRows
      : (typeof window.analyze === 'function' ? window.analyze : null);

    const trendRows = [];
    for (let i = 0; i < series.years.length; i++) {
      const y = series.years[i];
      if (!y.ok) {
        trendRows.push({
          year: y.year,
          fiscalEndDate: y.fiscalEndDate,
          error: y.error || '회계 정규화 실패',
          currency: '',
          receipt: '',
          secUrl: null,
        });
        continue;
      }
      const prevY = i >= 1 && series.years[i - 1].ok ? series.years[i - 1] : null;
      const prev2Y = i >= 2 && series.years[i - 2].ok ? series.years[i - 2] : null;
      const yRows = buildYearFiRows(y, prevY, prev2Y);
      trendRows.push({
        year: y.year,
        fiscalEndDate: y.fiscalEndDate,
        raw: yRows,
        analysis: analyzeFn ? analyzeFn(yRows) : null,
        currency: y.currency || '',
        accountingStandard: y.accountingStandard || null,
        receipt: y.rceptNo || '',
        secUrl: y.secUrl || null,
        form: y.form || null,
        filedDate: y.filedDate || null,
        isAmendment: y.isAmendment,
      });
    }

    const trendMeta = {
      name: displayName,
      code: entity.cik,
      end: latest.year,
      fs: 'CFS',
      sourceSystem: 'SEC_EDGAR',
      accountingStandard: latest.accountingStandard,
      currencies: series.currencies,
    };

    return {
      ok: true,
      rows,
      meta,
      trendRows,
      trendMeta,
    };
  }

  /**
   * Computes deterministic US financial ratios & multi-year historical analytics
   * with strict no-imputation, strict denominator > 0, and strict currency homogeneity guards.
   */
  function computeSecRatiosAndHistory(series) {
    if (!series || !series.ok) {
      return { ok: false, error: (series && series.error) || 'INVALID_SEC_SERIES', annual: [], summary: null };
    }
    const pct = (a, b) => (isFiniteNum(a) && isFiniteNum(b) && b > 0 ? (a / b) * 100 : null);
    const avg = (a, b) => (isFiniteNum(a) && isFiniteNum(b) ? (a + b) / 2 : null);
    const cagr = (startVal, endVal, nYears) => {
      if (!isFiniteNum(startVal) || !isFiniteNum(endVal) || startVal <= 0 || endVal <= 0 || !Number.isInteger(nYears) || nYears < 1) {
        return null;
      }
      return (Math.pow(endVal / startVal, 1 / nYears) - 1) * 100;
    };

    const annual = [];
    for (let i = 0; i < series.years.length; i++) {
      const cur = series.years[i];
      if (!cur.ok) {
        annual.push({
          year: cur.year,
          fiscalEndDate: cur.fiscalEndDate,
          ok: false,
          error: cur.error,
          ratios: null,
        });
        continue;
      }
      const prev = i >= 1 && series.years[i - 1].ok ? series.years[i - 1] : null;
      const sameBasis = Boolean(
        prev &&
        prev.currency === cur.currency &&
        prev.accountingStandard === cur.accountingStandard &&
        Number(cur.year) - Number(prev.year) === 1
      );
      const m = cur.normalized.metrics;
      const pm = cur.parsed.metrics;
      const prevM = sameBasis ? prev.normalized.metrics : null;

      const avgEquity = prevM ? avg(m.equityTotal, prevM.equityTotal) : null;
      const avgAssets = prevM ? avg(m.assets, prevM.assets) : null;

      annual.push({
        year: cur.year,
        fiscalEndDate: cur.fiscalEndDate,
        ok: true,
        currency: cur.currency,
        accountingStandard: cur.accountingStandard,
        form: cur.form,
        rceptNo: cur.rceptNo,
        filedDate: cur.filedDate,
        acceptanceDateTime: cur.acceptanceDateTime,
        isAmendment: cur.isAmendment,
        nciStatus: cur.nciStatus,
        bsBalanced: cur.bsBalanced,
        metrics: {
          rev: m.rev,
          op: m.op,
          net: m.net,
          assets: m.assets,
          liab: m.liab,
          equityTotal: m.equityTotal,
          equityParent: m.equityParent,
          equityNci: m.equityNci,
          ocf: m.ocf,
          capexCash: m.capexCash,
          fcfCash: m.fcfCash,
          ca: isFiniteNum(pm.ca) ? pm.ca : null,
          cl: isFiniteNum(pm.cl) ? pm.cl : null,
          grossProfit: isFiniteNum(pm.grossProfit)
            ? pm.grossProfit
            : (isFiniteNum(m.rev) && isFiniteNum(pm.cogs) ? m.rev - pm.cogs : null),
        },
        ratios: {
          roe: pct(m.net, avgEquity),
          roa: pct(m.net, avgAssets),
          opMargin: pct(m.op, m.rev),
          netMargin: pct(m.net, m.rev),
          grossMargin: pct(
            isFiniteNum(pm.grossProfit)
              ? pm.grossProfit
              : (isFiniteNum(m.rev) && isFiniteNum(pm.cogs) ? m.rev - pm.cogs : null),
            m.rev
          ),
          ocfMargin: pct(m.ocf, m.rev),
          fcfMargin: pct(m.fcfCash, m.rev),
          debtToEquity: pct(m.liab, m.equityTotal),
          currentRatio: pct(pm.ca, pm.cl),
          cashConversion: pct(m.ocf, m.net),
          revGrowth: prevM && isFiniteNum(m.rev) && isFiniteNum(prevM.rev) ? pct(m.rev - prevM.rev, prevM.rev) : null,
          netGrowth: prevM && isFiniteNum(m.net) && isFiniteNum(prevM.net) ? pct(m.net - prevM.net, prevM.net) : null,
        },
      });
    }

    const validAnnual = annual.filter((a) => a.ok);
    const first = validAnnual[0] || null;
    const last = validAnnual[validAnnual.length - 1] || null;
    const span = (first && last && !series.mixedCurrency && !series.mixedStandard)
      ? (Number(last.year) - Number(first.year))
      : 0;

    return {
      ok: true,
      format: FORMAT,
      version: VERSION,
      entity: series.entity,
      comparableCurrency: series.comparableCurrency,
      mixedCurrency: series.mixedCurrency,
      mixedStandard: series.mixedStandard,
      annual,
      summary: {
        yearsCount: series.years.length,
        validYearsCount: validAnnual.length,
        earliestYear: first ? first.year : null,
        latestYear: last ? last.year : null,
        revCagr: span >= 1 ? cagr(first.metrics.rev, last.metrics.rev, span) : null,
        opCagr: span >= 1 ? cagr(first.metrics.op, last.metrics.op, span) : null,
        netCagr: span >= 1 ? cagr(first.metrics.net, last.metrics.net, span) : null,
      },
    };
  }

  let activeState = {
    active: false,
    blocked: false,
    blockedError: null,
    series: null,
    analytics: null,
    meta: null,
    updatedAt: null,
  };

  function markBlocked(detail) {
    activeState = {
      active: false,
      blocked: true,
      blockedError: (detail && detail.error) || 'BLOCKED',
      series: null,
      analytics: null,
      meta: null,
      updatedAt: new Date().toISOString(),
    };
    window.dispatchEvent(new Event('fi-global-company-blocked'));
  }

  function clearActiveGlobalState() {
    activeState = {
      active: false,
      blocked: false,
      blockedError: null,
      series: null,
      analytics: null,
      meta: null,
      updatedAt: null,
    };
  }

  /**
   * Integrates a verified SEC EDGAR company's multi-year financials, ratios, and historical
   * analysis into ALL existing FI engines while preventing sample-data contamination.
   */
  function integrateSecCompany(factsJson, submissionsJson, opts) {
    const options = opts || {};
    const series = extractSecHistoricalSeries(factsJson, submissionsJson, options);
    if (!series.ok) {
      markBlocked({ error: series.error });
      return { ok: false, error: series.error, applied: false };
    }

    const built = buildFiEngineRowsFromSec(series);
    if (!built.ok) {
      markBlocked({ error: built.error });
      return { ok: false, error: built.error, applied: false };
    }

    const analytics = computeSecRatiosAndHistory(series);
    const earliest = analytics.summary ? analytics.summary.earliestYear : built.meta.year;
    const latest = analytics.summary ? analytics.summary.latestYear : built.meta.year;
    const okCount = series.validYearsCount;
    const totalCount = series.years.length;
    const curLabel = series.comparableCurrency || (series.mixedCurrency ? '복수 통화(비교 차단)' : built.meta.currency);
    const trendMessage = built.meta.name + ' · ' + earliest + '~' + latest + '년 · SEC EDGAR (' +
      (built.meta.accountingStandard || '미확인') + ' · ' + curLabel + ') · ' + okCount + '/' + totalCount + '개년 반영 완료' +
      (series.mixedCurrency ? ' — 연도 간 통화 불일치로 금액 비교가 제한됩니다.' : '');

    let applied = false;
    if (window.fi71Bridge && typeof window.fi71Bridge.applyGlobalCompany === 'function') {
      window.fi71Bridge.applyGlobalCompany({
        rows: built.rows,
        meta: built.meta,
        trendRows: built.trendRows,
        trendMeta: built.trendMeta,
        trendMessage,
        trendWarn: okCount < totalCount || series.mixedCurrency,
      });
      applied = true;
    }

    activeState = {
      active: applied,
      blocked: false,
      blockedError: null,
      series,
      analytics,
      meta: built.meta,
      updatedAt: new Date().toISOString(),
    };

    if (applied && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('fi-global-company-loaded', {
        detail: {
          version: VERSION,
          meta: built.meta,
          validYearsCount: okCount,
          totalYearsCount: totalCount,
          comparableCurrency: series.comparableCurrency,
          mixedCurrency: series.mixedCurrency,
        },
      }));
    }

    return {
      ok: true,
      applied,
      cik: built.meta.cik,
      ticker: built.meta.ticker,
      name: built.meta.name,
      year: built.meta.year,
      currency: built.meta.currency,
      accountingStandard: built.meta.accountingStandard,
      validYearsCount: okCount,
      totalYearsCount: totalCount,
      mixedCurrency: series.mixedCurrency,
      meta: built.meta,
      analytics,
    };
  }

  function getActiveGlobalState() {
    return { ...activeState };
  }

  function parseIsoDateFromPeriod(periodDates) {
    if (!Array.isArray(periodDates)) return null;
    const dates = new Set(periodDates.map((period) =>
      String(period).match(/\d{4}[.\-/]\d{2}[.\-/]\d{2}/g)?.at(-1)?.replace(/[./]/g, '-')
    ).filter(Boolean));
    return dates.size === 1 ? dates.values().next().value : null;
  }

  function filingKey(meta, sector) {
    return JSON.stringify([meta.sourceSystem, meta.cik || meta.code, meta.year, meta.fs, meta.currency, meta.rceptNo, sector]);
  }

  function buildActiveContext(opts) {
    const options = opts || {};
    const sector = String(options.sector || 'nonfinancial').toLowerCase();

    const attachMatchingModules = (key) => {
      let valuation = null;
      let explicitAssumptions = null;
      let peers = null;
      const valState = window.fi711Valuation && typeof window.fi711Valuation.getLastValuationState === 'function'
        ? window.fi711Valuation.getLastValuationState()
        : null;
      if (valState && valState.key === key) {
        valuation = valState.valuation || null;
        explicitAssumptions = valState.explicitAssumptions || null;
      }
      const peerState = window.fi712GlobalIndustry && typeof window.fi712GlobalIndustry.getLastPeerState === 'function'
        ? window.fi712GlobalIndustry.getLastPeerState()
        : null;
      if (peerState && peerState.key === key) {
        peers = peerState.result;
      }
      return { key, valuation, explicitAssumptions, peers };
    };

    // 1. Active verified US SEC EDGAR company
    if (activeState.active && activeState.meta && activeState.analytics) {
      const m = activeState.meta;
      const extras = attachMatchingModules(filingKey(m, sector));
      return {
        ok: true,
        sourceKind: 'SEC_EDGAR',
        isSample: false,
        sector,
        financial: {
          meta: { ...m, isSample: false },
          analytics: activeState.analytics,
        },
        ...extras,
        summaryLabel: m.name + (m.ticker ? ' (' + m.ticker + ')' : '') + ' · FY' + m.year + ' · ' + m.currency + ' · ' + (m.accountingStandard || '미확인') + ' · 접수 ' + (m.rceptNo || '—'),
      };
    }

    // 2. Fallback to active FI workspace company (Open DART or Sample)
    const br = window.fi71Bridge && typeof window.fi71Bridge.getActiveAnalysis === 'function'
      ? window.fi71Bridge.getActiveAnalysis()
      : null;
    if (!br || !br.info || !br.analysis) {
      return {
        ok: false,
        sourceKind: 'NONE',
        isSample: false,
        errors: ['NO_ACTIVE_VERIFIED_COMPANY'],
        summaryLabel: '활성 공시 없음 — 상단에서 DART 또는 SEC EDGAR 공시를 먼저 조회하세요.',
      };
    }

    const info = br.info;
    if (br.isSample || info.source === '가상 데이터' || /가상 데이터|가상 제조기업/.test(String(info.name || '') + ' ' + String(info.source || ''))) {
      return {
        ok: false,
        sourceKind: 'SAMPLE',
        isSample: true,
        errors: ['SAMPLE_DATA_CONTAMINATION_BLOCKED'],
        financial: { meta: { ...info, isSample: true }, analytics: null },
        summaryLabel: (info.name || '가상 제조기업') + ' · 가상 데이터 (샘플 오염 차단 — 실제 DART/SEC 공시 조회 필요)',
      };
    }

    if (!br.dartLoaded) {
      return {
        ok: false,
        sourceKind: 'UNVERIFIED_JSON',
        isSample: false,
        errors: ['UNVERIFIED_SOURCE_BLOCKED'],
        summaryLabel: (info.name || '사용자 JSON') + ' · 출처 미검증 (실제 DART/SEC 공시 조회 필요)',
      };
    }

    // Verified Open DART company
    const currencies = Array.isArray(br.currencies) ? br.currencies.filter(Boolean) : [];
    const mixedCurrency = currencies.length > 1 || Boolean(br.analysis && br.analysis.mixed);
    const currency = currencies.length === 1 ? String(currencies[0]).trim().toUpperCase() : String(info.currency || '').trim().toUpperCase();
    const receipt = br.receipt || info.rceptNo || '';
    const filedDate = /^\d{4}-\d{2}-\d{2}$/.test(String(info.filedDate || ''))
      ? info.filedDate
      : (/^\d{14}$/.test(String(receipt)) ? receipt.slice(0, 4) + '-' + receipt.slice(4, 6) + '-' + receipt.slice(6, 8) : null);
    const fiscalEndDate = /^\d{4}-\d{2}-\d{2}$/.test(String(info.fiscalEndDate || ''))
      ? info.fiscalEndDate
      : parseIsoDateFromPeriod(br.periodDates);
    const yearNum = Number(info.year);
    if (!br.dartRowsMatch || !/^\d{8}$/.test(String(info.code)) || !/^\d{14}$/.test(String(receipt)) ||
      !Number.isInteger(yearNum) || !['CFS', 'OFS'].includes(info.fs) || !currency || mixedCurrency) {
      return { ok: false, errors: [mixedCurrency ? 'MIXED_CURRENCY_BLOCKED' : 'INCOMPLETE_DART_PROVENANCE'],
        summaryLabel: '활성 DART 공시의 기업코드·사업연도·연결 구분·통화·접수번호를 확인하세요.' };
    }
    if (!fiscalEndDate) {
      return { ok: false, errors: ['MISSING_FISCAL_END_DATE'],
        summaryLabel: '활성 DART 응답에 검증된 결산일이 없습니다. SEC EDGAR 공시는 결산일을 포함합니다.' };
    }

    const a = br.analysis && br.analysis.a ? br.analysis.a : null;
    const gv = (k) => (a && a[k] && typeof a[k].v === 'number' && Number.isFinite(a[k].v) ? a[k].v : null);
    const rev = gv('rev'), op = gv('op'), net = gv('net'), assets = gv('assets'), liab = gv('liab'), equityTotal = gv('equity'), ocf = gv('ocf'), ca = gv('ca'), cl = gv('cl');
    const ppe = gv('ppe');
    const capexCash = ppe === null ? null : Math.abs(ppe);
    const fcfCash = ocf === null || capexCash === null ? null : ocf - capexCash;
    const metrics = { rev, op, net, assets, liab, equityTotal, ocf, ca, cl, capexCash, fcfCash };
    const ratios = {
      opMargin: rev > 0 && op !== null ? (op / rev) * 100 : null,
      netMargin: rev > 0 && net !== null ? (net / rev) * 100 : null,
      roe: equityTotal > 0 && net !== null ? (net / equityTotal) * 100 : null,
      roa: assets > 0 && net !== null ? (net / assets) * 100 : null,
      debtRatio: equityTotal > 0 && liab !== null ? (liab / equityTotal) * 100 : null,
      currentRatio: cl > 0 && ca !== null ? (ca / cl) * 100 : null,
    };

    const annual = [];
    if (br.trendMeta?.code === info.code && br.trendMeta.fs === info.fs && Number(br.trendMeta.end) === yearNum) {
      for (let i = 0; i < br.trendRows.length; i++) {
        const tr = br.trendRows[i];
        if (!tr || Number(tr.year) >= yearNum || tr.currency !== currency || !tr.analysis || tr.analysis.mixed || !tr.analysis.a) continue;
        const ta = tr.analysis.a;
        const tv = (k) => (ta[k] && typeof ta[k].v === 'number' && Number.isFinite(ta[k].v) ? ta[k].v : null);
        annual.push({
          year: Number(tr.year),
          ok: true,
          currency: String(tr.currency || currency).toUpperCase(),
          metrics: { rev: tv('rev'), op: tv('op'), net: tv('net'), assets: tv('assets'), liab: tv('liab'), equityTotal: tv('equity'), ocf: tv('ocf') },
          ratios: null,
        });
      }
    }
    if (!annual.some((row) => row.year === yearNum) && a) {
      annual.push({ year: yearNum, ok: true, currency, metrics, ratios });
    }
    annual.sort((x, y) => x.year - y.year);

    const meta = {
      name: info.name || null,
      ticker: info.stock || info.ticker || null,
      cik: null,
      code: info.code || null,
      sourceSystem: 'DART',
      source: info.source || 'Open DART 실데이터',
      form: '11011',
      rceptNo: receipt || null,
      year: yearNum || null,
      fiscalEndDate: fiscalEndDate || null,
      filedDate: filedDate || null,
      acceptanceDateTime: null,
      fs: info.fs || 'CFS',
      currency: currency || null,
      accountingStandard: info.accountingStandard || br.accountingStandard,
      isSample: false,
    };

    const analytics = {
      ok: annual.length > 0 && !mixedCurrency,
      comparableCurrency: mixedCurrency ? null : currency,
      mixedCurrency,
      summary: {
        earliestYear: annual.length ? annual[0].year : yearNum,
        latestYear: annual.length ? annual[annual.length - 1].year : yearNum,
        validYearsCount: annual.length,
      },
      annual,
    };

    const extras = attachMatchingModules(filingKey(meta, sector));
    return {
      ok: true,
      sourceKind: 'DART',
      isSample: false,
      sector,
      financial: { meta, analytics },
      ...extras,
      summaryLabel: (meta.name || '기업') + (meta.code ? ' (' + meta.code + ')' : '') + ' · FY' + (meta.year || '—') + ' · ' + (meta.currency || '—') + ' · ' + meta.accountingStandard + ' · 접수 ' + (meta.rceptNo || '미확인'),
    };
  }

  /**
   * Audit helper proving no sample-data contamination exists in active FI engines.
   */
  function verifyNoSampleContamination() {
    const st = window.fi71Bridge && typeof window.fi71Bridge.getState === 'function'
      ? window.fi71Bridge.getState()
      : null;
    if (!st) return { ok: false, reason: 'BRIDGE_UNAVAILABLE' };
    const titleEl = document.getElementById('title');
    const sourceEl = document.getElementById('source');
    const titleText = titleEl ? titleEl.textContent : '';
    const sourceText = sourceEl ? sourceEl.textContent : '';
    const sampleNameInDom = /가상 제조기업|가상 데이터/.test(titleText + ' ' + sourceText);
    const contaminated = Boolean(
      st.isSample ||
      sampleNameInDom ||
      (st.info && st.info.sourceSystem === 'SEC_EDGAR' && st.currencies.includes('KRW') && st.info.currency !== 'KRW')
    );
    return {
      ok: !contaminated,
      contaminated,
      isSample: Boolean(st.isSample),
      sampleNameInDom,
      sourceSystem: (st.info && st.info.sourceSystem) || null,
      currency: (st.info && st.info.currency) || null,
      rowCount: st.dataCount,
      trendCount: st.trendCount,
    };
  }

  window.fi71Global = {
    version: VERSION,
    format: FORMAT,
    buildSecFilingUrl,
    discoverAnnualPeriods,
    extractSecHistoricalSeries,
    buildFiEngineRowsFromSec,
    computeSecRatiosAndHistory,
    integrateSecCompany,
    markBlocked,
    clearActiveGlobalState,
    getActiveGlobalState,
    buildActiveContext,
    filingKey,
    verifyNoSampleContamination,
  };
})();
