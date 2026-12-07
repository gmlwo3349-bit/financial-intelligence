/* Financial Intelligence V70.0 — Global Financial Data Intelligence (SEC EDGAR) */
(function () {
  'use strict';

  const VERSION = '70.0.0';
  const FORMAT = 'FI_SEC_V70_1';
  const STORAGE_KEY = 'fi.sec.v70.state.v1';

  const DEFAULT_FORMS = ['10-K', '10-K/A', '10-Q', '10-Q/A', '20-F', '20-F/A'];
  const ANNUAL_FORMS = new Set(['10-K', '10-K/A', '20-F', '20-F/A']);
  const QUARTERLY_FORMS = new Set(['10-Q', '10-Q/A']);
  const PROXY_ROUTES = {
    tickers: '/api/sec/tickers',
    submissions: '/api/sec/submissions',
    companyfacts: '/api/sec/companyfacts',
  };

  // Canonical financial metric tag candidates (ordered by GAAP/IFRS specificity).
  // Original XBRL taxonomy, tag, unit, accn, filed, and form are always preserved.
  const CANONICAL_TAG_MAP = {
    rev: {
      label: '매출액 / 총영업수익 (Revenue)',
      sj_div: 'IS',
      kind: 'duration',
      unitKind: 'currency',
      tags: [
        'RevenueFromContractWithCustomerExcludingAssessedTax',
        'RevenuesNetOfInterestExpense',
        'Revenues',
        'SalesRevenueNet',
        'RevenueFromContractWithCustomerIncludingAssessedTax',
        'InterestAndDividendIncomeOperating',
        'Revenue',
      ],
    },
    op: {
      label: '영업이익 (Operating Income)',
      sj_div: 'IS',
      kind: 'duration',
      unitKind: 'currency',
      tags: ['OperatingIncomeLoss', 'ProfitLossFromOperatingActivities'],
    },
    net: {
      label: '당기순이익 (Net Income)',
      sj_div: 'IS',
      kind: 'duration',
      unitKind: 'currency',
      tags: ['NetIncomeLoss', 'ProfitLoss'],
    },
    assets: {
      label: '자산총계 (Total Assets)',
      sj_div: 'BS',
      kind: 'instant',
      unitKind: 'currency',
      tags: ['Assets'],
    },
    liab: {
      label: '부채총계 (Total Liabilities)',
      sj_div: 'BS',
      kind: 'instant',
      unitKind: 'currency',
      tags: ['Liabilities'],
    },
    equity: {
      label: '자본총계 (Stockholders Equity)',
      sj_div: 'BS',
      kind: 'instant',
      unitKind: 'currency',
      tags: [
        'StockholdersEquity',
        'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',
        'Equity',
      ],
    },
    equityParent: {
      label: '지배주주 자본 (Parent Stockholders Equity)',
      sj_div: 'BS',
      kind: 'instant',
      unitKind: 'currency',
      tags: ['StockholdersEquity'],
    },
    equityNci: {
      label: '비지배지분 (Noncontrolling Interest)',
      sj_div: 'BS',
      kind: 'instant',
      unitKind: 'currency',
      tags: ['MinorityInterest', 'NoncontrollingInterest'],
    },
    equityTotal: {
      label: '총자본 (Total Equity Including NCI)',
      sj_div: 'BS',
      kind: 'instant',
      unitKind: 'currency',
      tags: [
        'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',
        'Equity',
      ],
    },
    ocf: {
      label: '영업활동현금흐름 (Operating Cash Flow)',
      sj_div: 'CF',
      kind: 'duration',
      unitKind: 'currency',
      tags: ['NetCashProvidedByUsedInOperatingActivities', 'CashFlowsFromUsedInOperatingActivities'],
    },
    capex: {
      label: '현금 자본적지출 (Cash CAPEX)',
      sj_div: 'CF',
      kind: 'duration',
      unitKind: 'currency',
      tags: [
        'PaymentsToAcquirePropertyPlantAndEquipment',
        'PaymentsToAcquireProductiveAssets',
      ],
    },
    capexNonCash: {
      label: '비현금 자본적지출 (Non-Cash CAPEX)',
      sj_div: 'CF',
      kind: 'duration',
      unitKind: 'currency',
      tags: ['CapitalExpendituresIncurredButNotYetPaid'],
    },
    shares: {
      label: '보통주 주식수 (Common Shares)',
      sj_div: 'BS',
      kind: 'any',
      unitKind: 'shares',
      tags: [
        'CommonStockSharesOutstanding',
        'EntityCommonStockSharesOutstanding',
        'WeightedAverageNumberOfDilutedSharesOutstanding',
        'WeightedAverageNumberOfSharesOutstandingBasic',
      ],
    },
    sharesActualEnding: {
      label: '기말 발행보통주식수 (Actual Ending Shares)',
      sj_div: 'BS',
      kind: 'instant',
      unitKind: 'shares',
      tags: ['CommonStockSharesOutstanding', 'EntityCommonStockSharesOutstanding'],
    },
    sharesWeightedBasic: {
      label: '기본 가중평균주식수 (Weighted Avg Basic Shares)',
      sj_div: 'IS',
      kind: 'duration',
      unitKind: 'shares',
      tags: ['WeightedAverageNumberOfSharesOutstandingBasic'],
    },
    sharesWeightedDiluted: {
      label: '희석 가중평균주식수 (Weighted Avg Diluted Shares)',
      sj_div: 'IS',
      kind: 'duration',
      unitKind: 'shares',
      tags: ['WeightedAverageNumberOfDilutedSharesOutstanding'],
    },
    ca: {
      label: '유동자산 (Current Assets)',
      sj_div: 'BS',
      kind: 'instant',
      unitKind: 'currency',
      tags: ['AssetsCurrent', 'CurrentAssets'],
    },
    cl: {
      label: '유동부채 (Current Liabilities)',
      sj_div: 'BS',
      kind: 'instant',
      unitKind: 'currency',
      tags: ['LiabilitiesCurrent', 'CurrentLiabilities'],
    },
    cash: {
      label: '현금및현금성자산 (Cash & Equivalents)',
      sj_div: 'BS',
      kind: 'instant',
      unitKind: 'currency',
      tags: [
        'CashAndCashEquivalentsAtCarryingValue',
        'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents',
        'CashAndCashEquivalents',
      ],
    },
    inv: {
      label: '재고자산 (Inventories)',
      sj_div: 'BS',
      kind: 'instant',
      unitKind: 'currency',
      tags: ['InventoryNet', 'InventoryFinishedGoods', 'Inventories'],
    },
    ltDebt: {
      label: '비유동부채 (Noncurrent Liabilities)',
      sj_div: 'BS',
      kind: 'instant',
      unitKind: 'currency',
      tags: ['LiabilitiesNoncurrent', 'NoncurrentLiabilities', 'LongTermDebtNoncurrent', 'LongTermDebt'],
    },
    cogs: {
      label: '매출원가 (Cost of Revenue)',
      sj_div: 'IS',
      kind: 'duration',
      unitKind: 'currency',
      tags: ['CostOfGoodsAndServicesSold', 'CostOfRevenue', 'CostOfGoodsSold', 'CostOfSales'],
    },
    grossProfit: {
      label: '매출총이익 (Gross Profit)',
      sj_div: 'IS',
      kind: 'duration',
      unitKind: 'currency',
      tags: ['GrossProfit'],
    },
    interest: {
      label: '이자비용 (Interest Expense)',
      sj_div: 'IS',
      kind: 'duration',
      unitKind: 'currency',
      tags: ['InterestExpense', 'InterestExpenseDebt', 'FinanceCosts'],
    },
    icf: {
      label: '투자활동현금흐름 (Investing Cash Flow)',
      sj_div: 'CF',
      kind: 'duration',
      unitKind: 'currency',
      tags: ['NetCashProvidedByUsedInInvestingActivities', 'CashFlowsFromUsedInInvestingActivities'],
    },
    fcf: {
      label: '재무활동현금흐름 (Financing Cash Flow)',
      sj_div: 'CF',
      kind: 'duration',
      unitKind: 'currency',
      tags: ['NetCashProvidedByUsedInFinancingActivities', 'CashFlowsFromUsedInFinancingActivities'],
    },
  };

  function padCik10(raw) {
    if (raw === null || raw === undefined) return null;
    const s = String(raw).trim().replace(/^CIK/i, '');
    if (!/^\d{1,10}$/.test(s)) return null;
    return s.padStart(10, '0');
  }

  function normalizeAccn(raw) {
    const s = String(raw || '').trim();
    if (/^\d{10}-\d{2}-\d{6}$/.test(s)) return s;
    if (/^\d{18}$/.test(s)) return s.slice(0, 10) + '-' + s.slice(10, 12) + '-' + s.slice(12);
    return s || null;
  }

  function isIsoDate(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  }

  function isIsoTimestamp(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v);
  }

  function compareAcceptanceOrFiled(a, b) {
    const tsA = a.acceptanceDateTime || (a.filed ? a.filed + 'T00:00:00Z' : '');
    const tsB = b.acceptanceDateTime || (b.filed ? b.filed + 'T00:00:00Z' : '');
    const cmp = tsB.localeCompare(tsA);
    if (cmp !== 0) return cmp;
    return (b.isAmendment ? 1 : 0) - (a.isAmendment ? 1 : 0);
  }

  function isAmendmentForm(form) {
    return typeof form === 'string' && /\/A$/i.test(form.trim());
  }

  function baseFormName(form) {
    return String(form || '').trim().replace(/\/A$/i, '');
  }

  /**
   * Accounting standard MUST be derived strictly from XBRL taxonomy namespace,
   * never inferred from reporting currency (e.g., USD can be IFRS for 20-F filers).
   */
  function deriveAccountingStandardFromTaxonomy(taxonomy) {
    const t = String(taxonomy || '').trim().toLowerCase();
    if (t === 'us-gaap') return 'US-GAAP';
    if (t === 'ifrs-full' || t === 'ifrs') return 'IFRS';
    return null;
  }

  function extractCurrencyFromUnit(unit) {
    const u = String(unit || '').trim();
    if (/^[A-Z]{3}$/.test(u)) return u;
    return null;
  }

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function normalizeTickerIndex(tickerIndex) {
    if (!tickerIndex) return [];
    const list = Array.isArray(tickerIndex) ? tickerIndex : Object.values(tickerIndex);
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item || typeof item !== 'object') continue;
      const cik = padCik10(item.cik_str !== undefined ? item.cik_str : item.cik);
      const ticker = String(item.ticker || '').trim().toUpperCase();
      const title = String(item.title || item.name || '').trim();
      if (!cik) continue;
      out.push({ cik, ticker, title });
    }
    return out;
  }

  function searchTickers(query, tickerIndex, opts) {
    const options = opts || {};
    const limit = Math.max(1, Math.min(100, Number(options.limit) || 20));
    const qRaw = String(query || '').trim();
    const rows = normalizeTickerIndex(tickerIndex);
    if (!qRaw) return rows.slice(0, limit).map((r) => ({ ...r, matchType: 'list' }));

    const qUpper = qRaw.toUpperCase();
    const qCik = padCik10(qRaw);
    const scored = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      let score = 0;
      let matchType = '';
      if (r.ticker && r.ticker === qUpper) {
        score = 100;
        matchType = 'exact_ticker';
      } else if (qCik && r.cik === qCik) {
        score = 95;
        matchType = 'exact_cik';
      } else if (r.ticker && r.ticker.startsWith(qUpper)) {
        score = 80;
        matchType = 'prefix_ticker';
      } else if (r.title && r.title.toUpperCase().includes(qUpper)) {
        score = 60;
        matchType = 'title_contains';
      } else if (r.ticker && r.ticker.includes(qUpper)) {
        score = 50;
        matchType = 'ticker_contains';
      }
      if (score > 0) {
        scored.push({ ...r, matchType, _score: score });
      }
    }

    scored.sort((a, b) => b._score - a._score || a.ticker.localeCompare(b.ticker) || a.cik.localeCompare(b.cik));
    return scored.slice(0, limit).map(({ _score, ...rest }) => rest);
  }

  function parseSubmissions(subJson, opts) {
    const options = opts || {};
    const allowedForms = new Set(options.forms || DEFAULT_FORMS);
    const asOfDate = isIsoDate(options.asOfDate) ? options.asOfDate : null;
    if (!subJson || typeof subJson !== 'object') {
      return { ok: false, error: 'INVALID_SUBMISSIONS_JSON', filings: [] };
    }

    const issuerCik = padCik10(subJson.cik);
    const recent = subJson.filings && subJson.filings.recent ? subJson.filings.recent : null;
    if (!issuerCik || !recent || !Array.isArray(recent.accessionNumber)) {
      return { ok: false, error: 'MISSING_RECENT_FILINGS', cik: issuerCik, filings: [] };
    }

    const len = recent.accessionNumber.length;
    const asOfTimestamp = isIsoTimestamp(options.asOfTimestamp) ? options.asOfTimestamp : null;
    const filings = [];
    for (let i = 0; i < len; i++) {
      const form = String((recent.form && recent.form[i]) || '').trim();
      if (allowedForms.size && !allowedForms.has(form)) continue;
      const filingDate = (recent.filingDate && recent.filingDate[i]) || null;
      const acceptanceDateTime = (recent.acceptanceDateTime && recent.acceptanceDateTime[i]) || null;
      if (asOfTimestamp) {
        const effTs = isIsoTimestamp(acceptanceDateTime) ? acceptanceDateTime : (isIsoDate(filingDate) ? filingDate + 'T23:59:59Z' : null);
        if (!effTs || effTs > asOfTimestamp) continue;
      } else if (asOfDate && isIsoDate(filingDate) && filingDate > asOfDate) {
        continue;
      }

      const accn = normalizeAccn(recent.accessionNumber[i]);
      const reportDate = (recent.reportDate && recent.reportDate[i]) || null;
      const submitterCik = accn ? accn.split('-')[0] : null;
      const isAmendment = isAmendmentForm(form);
      const baseForm = baseFormName(form);

      filings.push({
        accessionNumber: accn,
        form,
        baseForm,
        isAmendment,
        filingDate,
        acceptanceDateTime: isIsoTimestamp(acceptanceDateTime) ? acceptanceDateTime : null,
        reportDate,
        fiscalYear: isIsoDate(reportDate) ? Number(reportDate.slice(0, 4)) : null,
        primaryDocument: (recent.primaryDocument && recent.primaryDocument[i]) || null,
        submitterCik,
        issuerCik,
        usesFilingAgent: Boolean(submitterCik && submitterCik !== issuerCik),
        amendsAccession: null,
        supersededBy: [],
      });
    }

    // Link amendments (10-K/A, 10-Q/A, 20-F/A) to earlier filings sharing (baseForm, reportDate)
    for (let i = 0; i < filings.length; i++) {
      const f = filings[i];
      if (!f.isAmendment || !f.reportDate) continue;
      const earlier = filings
        .filter((o) => o.accessionNumber !== f.accessionNumber && o.baseForm === f.baseForm && o.reportDate === f.reportDate && o.filingDate && f.filingDate && o.filingDate <= f.filingDate)
        .sort((a, b) => String(b.filingDate).localeCompare(String(a.filingDate)));
      if (earlier.length) {
        f.amendsAccession = earlier[0].accessionNumber;
        for (let j = 0; j < earlier.length; j++) {
          earlier[j].supersededBy.push(f.accessionNumber);
        }
      }
    }

    filings.sort((a, b) => String(b.filingDate || '').localeCompare(String(a.filingDate || '')));

    return {
      ok: true,
      cik: issuerCik,
      entityName: subJson.name || null,
      tickers: Array.isArray(subJson.tickers) ? subJson.tickers.slice() : [],
      sic: subJson.sic || null,
      sicDescription: subJson.sicDescription || null,
      fiscalYearEnd: subJson.fiscalYearEnd || null,
      asOfDate,
      filings,
    };
  }

  function flattenCompanyFacts(factsJson) {
    const out = [];
    if (!factsJson || typeof factsJson !== 'object' || !factsJson.facts) return out;
    const taxonomies = Object.keys(factsJson.facts);
    for (let t = 0; t < taxonomies.length; t++) {
      const taxonomy = taxonomies[t];
      const tagMap = factsJson.facts[taxonomy];
      if (!tagMap || typeof tagMap !== 'object') continue;
      const tags = Object.keys(tagMap);
      for (let g = 0; g < tags.length; g++) {
        const tag = tags[g];
        const tagObj = tagMap[tag];
        if (!tagObj || !tagObj.units || typeof tagObj.units !== 'object') continue;
        const units = Object.keys(tagObj.units);
        for (let u = 0; u < units.length; u++) {
          const unit = units[u];
          const entries = tagObj.units[unit];
          if (!Array.isArray(entries)) continue;
          for (let i = 0; i < entries.length; i++) {
            const e = entries[i];
            if (!e || !isFiniteNum(e.val)) continue;
            const form = String(e.form || '').trim();
            out.push({
              taxonomy,
              tag,
              label: tagObj.label || tag,
              unit,
              currency: extractCurrencyFromUnit(unit),
              accountingStandard: deriveAccountingStandardFromTaxonomy(taxonomy),
              val: e.val,
              start: e.start || null,
              end: e.end || null,
              fy: e.fy !== undefined && e.fy !== null ? Number(e.fy) : null,
              fp: e.fp || null,
              form,
              baseForm: baseFormName(form),
              isAmendment: isAmendmentForm(form),
              accn: normalizeAccn(e.accn),
              filed: e.filed || null,
              frame: e.frame || null,
            });
          }
        }
      }
    }
    return out;
  }

  function isFullYearDuration(fact) {
    if (!isIsoDate(fact.start) || !isIsoDate(fact.end)) return true;
    const ms = Date.parse(fact.end) - Date.parse(fact.start);
    const days = ms / 86400000;
    return days >= 300 && days <= 400;
  }

  function isQuarterDuration(fact) {
    if (!isIsoDate(fact.start) || !isIsoDate(fact.end)) return true;
    const ms = Date.parse(fact.end) - Date.parse(fact.start);
    const days = ms / 86400000;
    return days >= 65 && days <= 115;
  }

  const ANNUAL_FORM_LIST = ['10-K', '10-K/A', '20-F', '20-F/A'];
  const QUARTERLY_FORM_LIST = ['10-Q', '10-Q/A'];

  /**
   * Selects a single coherent fiscal period (`fiscalEndDate`, `forms`, `fp`, `fy`, `accessionNumber`)
   * from point-in-time `submissionsJson` and `factsJson` BEFORE normalization, preventing
   * cross-filing / 10-Q-vs-10-K / comparative-period mixing without bypassing validation.
   */
  function resolveCoherentFiscalPeriod(factsJson, submissionsJson, opts) {
    const options = opts || {};
    const wantFp = options.fp ? String(options.fp).toUpperCase() : (options.periodType === 'Q' ? 'Q' : 'FY');
    const isQuarterly = options.periodType === 'Q' || /^Q[1-4]$/i.test(wantFp);
    const defaultForms = options.forms || (isQuarterly ? QUARTERLY_FORM_LIST : ANNUAL_FORM_LIST);
    const targetFy = options.fy !== undefined && options.fy !== null ? Number(options.fy) : null;

    if (isIsoDate(options.fiscalEndDate)) {
      return {
        ok: true,
        fiscalEndDate: options.fiscalEndDate,
        fiscalYear: targetFy !== null ? targetFy : Number(options.fiscalEndDate.slice(0, 4)),
        fp: wantFp,
        forms: defaultForms,
        source: 'explicit_fiscal_end_date',
      };
    }

    const allFacts = flattenCompanyFacts(factsJson);
    const pitFacts = filterFactsPointInTime(allFacts, {
      forms: defaultForms,
      asOfDate: options.asOfDate,
      asOfTimestamp: options.asOfTimestamp,
      strictAcceptanceTimestamp: options.strictAcceptanceTimestamp,
      acceptanceMap: options.acceptanceMap,
    });

    // Build set of end dates that actually have coherent primary facts (flow + balance sheet or primary revenue/assets)
    const endCoverage = new Map();
    const flowTags = new Set([].concat(CANONICAL_TAG_MAP.rev.tags, CANONICAL_TAG_MAP.net.tags, CANONICAL_TAG_MAP.ocf.tags));
    const bsTags = new Set([].concat(CANONICAL_TAG_MAP.assets.tags, CANONICAL_TAG_MAP.liab.tags, CANONICAL_TAG_MAP.equityParent.tags, CANONICAL_TAG_MAP.equityTotal.tags));

    for (let i = 0; i < pitFacts.length; i++) {
      const f = pitFacts[i];
      if (!isIsoDate(f.end)) continue;
      if (isQuarterly) {
        if (flowTags.has(f.tag) && !isQuarterDuration(f)) continue;
      } else {
        if (flowTags.has(f.tag) && !isFullYearDuration(f)) continue;
      }
      let cov = endCoverage.get(f.end);
      if (!cov) {
        cov = { flow: 0, bs: 0, total: 0 };
        endCoverage.set(f.end, cov);
      }
      if (flowTags.has(f.tag)) cov.flow++;
      if (bsTags.has(f.tag)) cov.bs++;
      cov.total++;
    }

    // 1) Prefer authoritative `reportDate` from point-in-time `submissionsJson` matching requested form/FY
    if (submissionsJson) {
      const subParsed = parseSubmissions(submissionsJson, {
        forms: defaultForms,
        asOfDate: options.asOfDate,
        asOfTimestamp: options.asOfTimestamp,
      });
      if (subParsed && subParsed.ok && Array.isArray(subParsed.filings) && subParsed.filings.length) {
        const candidates = subParsed.filings.filter((fl) => {
          if (!isIsoDate(fl.reportDate)) return false;
          if (targetFy !== null && fl.fiscalYear !== targetFy) return false;
          return true;
        });
        // Prefer latest filing whose reportDate has both flow & BS facts, then any facts, then latest filing reportDate
        const bestBoth = candidates.find((fl) => {
          const c = endCoverage.get(fl.reportDate);
          return c && c.flow > 0 && c.bs > 0;
        });
        const bestAny = bestBoth || candidates.find((fl) => {
          const c = endCoverage.get(fl.reportDate);
          return c && c.total > 0;
        }) || candidates[0];
        if (bestAny) {
          return {
            ok: true,
            fiscalEndDate: bestAny.reportDate,
            fiscalYear: bestAny.fiscalYear,
            fp: wantFp,
            forms: defaultForms,
            accessionNumber: bestAny.accessionNumber,
            form: bestAny.form,
            source: 'submissions_report_date',
          };
        }
      }
    }

    // 2) Fallback: derive latest coherent end date from factsJson itself
    const endDates = Array.from(endCoverage.keys())
      .filter((d) => targetFy === null || Number(d.slice(0, 4)) === targetFy)
      .sort((a, b) => b.localeCompare(a));
    const bestFactEnd = endDates.find((d) => {
      const c = endCoverage.get(d);
      return c && c.flow > 0 && c.bs > 0;
    }) || endDates[0] || null;

    if (!bestFactEnd) {
      return { ok: false, error: 'NO_COHERENT_FISCAL_PERIOD', fiscalEndDate: null, forms: defaultForms };
    }
    return {
      ok: true,
      fiscalEndDate: bestFactEnd,
      fiscalYear: Number(bestFactEnd.slice(0, 4)),
      fp: wantFp,
      forms: defaultForms,
      source: 'companyfacts_latest_coherent',
    };
  }

  function filterFactsPointInTime(allFacts, opts) {
    const options = opts || {};
    const targetFp = options.fp ? String(options.fp).toUpperCase() : null;
    const isQuarterly = options.periodType === 'Q' || (targetFp && /^Q[1-4]$/i.test(targetFp));
    const defaultForms = targetFp === 'FY' && !options.forms ? ANNUAL_FORM_LIST : DEFAULT_FORMS;
    const allowedForms = new Set(options.forms || defaultForms);
    const asOfDate = isIsoDate(options.asOfDate) ? options.asOfDate : null;
    const asOfTimestamp = isIsoTimestamp(options.asOfTimestamp) ? options.asOfTimestamp : null;
    const strictAcceptanceTimestamp = options.strictAcceptanceTimestamp === true;
    const acceptanceMap = (options.acceptanceMap && typeof options.acceptanceMap === 'object') ? options.acceptanceMap : null;
    const targetFy = options.fy !== undefined && options.fy !== null ? Number(options.fy) : null;
    const targetEnd = isIsoDate(options.fiscalEndDate) ? options.fiscalEndDate : null;
    const targetEndMs = targetEnd ? Date.parse(targetEnd) : NaN;

    return allFacts.filter((f) => {
      if (allowedForms.size && !allowedForms.has(f.form)) return false;
      const fromMap = (acceptanceMap && f.accn && isIsoTimestamp(acceptanceMap[f.accn])) ? acceptanceMap[f.accn] : null;
      const embedded = isIsoTimestamp(f.acceptanceDateTime) ? f.acceptanceDateTime : null;
      if (fromMap) {
        f.acceptanceDateTime = fromMap;
        f.acceptanceDateTimeSource = 'submissions_recent';
      } else if (embedded) {
        f.acceptanceDateTimeSource = 'fact_embedded';
      } else if (isIsoDate(f.filed)) {
        f.acceptanceDateTimeSource = 'filed_date_fallback';
      } else {
        f.acceptanceDateTimeSource = 'unavailable';
      }
      if (asOfTimestamp) {
        if (fromMap || embedded) {
          if ((fromMap || embedded) > asOfTimestamp) return false;
        } else {
          if (strictAcceptanceTimestamp) return false;
          const effTs = isIsoDate(f.filed) ? f.filed + 'T23:59:59Z' : null;
          if (!effTs || effTs > asOfTimestamp) return false;
        }
      } else if (asOfDate) {
        if (!isIsoDate(f.filed) || f.filed > asOfDate) return false;
      }
      if (targetEnd) {
        // Cover-page EntityCommonStockSharesOutstanding is typically reported 10-40 days after FY end
        if (f.tag === 'EntityCommonStockSharesOutstanding' && isIsoDate(f.end) && Number.isFinite(targetEndMs)) {
          const diffDays = (Date.parse(f.end) - targetEndMs) / 86400000;
          if (diffDays < 0 || diffDays > 45) return false;
        } else if (f.end && f.end !== targetEnd) {
          return false;
        }
      } else {
        if (targetFy !== null && f.fy !== null && f.fy !== targetFy) return false;
        if (targetFp && !isQuarterly && f.fp && String(f.fp).toUpperCase() !== targetFp) return false;
        if (isQuarterly && targetFp && /^Q[1-4]$/i.test(targetFp) && f.fp && String(f.fp).toUpperCase() !== targetFp) return false;
      }
      return true;
    });
  }

  /**
   * Resolves a single canonical metric with point-in-time (`acceptanceDateTime` / `filed <= asOfDate`)
   * and amendment superseding (latest acceptance timestamp / filed date wins, recording `supersededFilings`).
   */
  function resolveMetricFact(filteredFacts, metricKey, spec, opts) {
    const options = opts || {};
    const periodType = options.periodType || 'FY';
    const wantQuarterly = periodType === 'Q' || (options.fp && /^Q[1-4]$/i.test(options.fp));

    for (let t = 0; t < spec.tags.length; t++) {
      const tag = spec.tags[t];
      const candidates = filteredFacts.filter((f) => {
        if (f.tag !== tag) return false;
        if (spec.unitKind === 'shares' && f.unit !== 'shares') return false;
        if (spec.unitKind === 'currency' && !f.currency) return false;
        if (spec.kind === 'duration') {
          if (wantQuarterly) {
            if (!QUARTERLY_FORMS.has(f.form) && !isQuarterDuration(f)) return false;
          } else {
            if (ANNUAL_FORMS.has(f.form) && !isFullYearDuration(f)) return false;
          }
        }
        return true;
      });

      if (!candidates.length) continue;

      // Group by period end date; pick the latest period end if fiscalEndDate wasn't pinned
      const latestEnd = candidates
        .map((c) => c.end || '')
        .sort((a, b) => b.localeCompare(a))[0];

      const samePeriod = candidates.filter((c) => (c.end || '') === latestEnd);
      // Sort by acceptanceDateTime (if present) or filed descending; on tie, prefer amendment form
      samePeriod.sort(compareAcceptanceOrFiled);

      const winner = samePeriod[0];
      const superseded = samePeriod.slice(1).map((s) => ({
        metric: metricKey,
        tag: s.tag,
        accn: s.accn,
        form: s.form,
        filed: s.filed,
        val: s.val,
        supersededByAccn: winner.accn,
        supersededByForm: winner.form,
        supersededByFiled: winner.filed,
      }));

      return { winner, superseded };
    }
    return { winner: null, superseded: [] };
  }

  function parseCompanyFacts(factsJson, opts) {
    const options = opts || {};
    if (!factsJson || typeof factsJson !== 'object' || !factsJson.facts) {
      return { ok: false, error: 'INVALID_COMPANYFACTS_JSON' };
    }

    const cik = padCik10(factsJson.cik);
    const entityName = factsJson.entityName || null;
    const asOfDate = isIsoDate(options.asOfDate) ? options.asOfDate : null;
    const allFacts = flattenCompanyFacts(factsJson);
    const filtered = filterFactsPointInTime(allFacts, options);

    const metrics = {};
    const selectedFacts = {};
    const supersededFilings = [];
    const currencies = new Set();
    const standards = new Set();
    const formsSeen = new Set();
    let latestEndDate = options.fiscalEndDate || null;
    let latestFiledDate = null;
    let primaryAccn = null;
    let primaryForm = null;

    const metricKeys = Object.keys(CANONICAL_TAG_MAP);
    for (let i = 0; i < metricKeys.length; i++) {
      const k = metricKeys[i];
      const { winner, superseded } = resolveMetricFact(filtered, k, CANONICAL_TAG_MAP[k], options);
      if (superseded.length) supersededFilings.push.apply(supersededFilings, superseded);
      if (winner) {
        metrics[k] = winner.val;
        selectedFacts[k] = winner;
        if (winner.currency) currencies.add(winner.currency);
        if (winner.accountingStandard) standards.add(winner.accountingStandard);
        if (winner.form) formsSeen.add(winner.form);
        const isCoverShare = k === 'shares' || k === 'sharesActualEnding';
        if (!options.fiscalEndDate && !isCoverShare && winner.end && (!latestEndDate || winner.end > latestEndDate)) {
          latestEndDate = winner.end;
        }
        if (winner.filed && (!latestFiledDate || winner.filed > latestFiledDate)) {
          latestFiledDate = winner.filed;
          primaryAccn = winner.accn;
          primaryForm = winner.form;
        }
      } else {
        metrics[k] = null;
      }
    }

    const currency = currencies.size === 1 ? Array.from(currencies)[0] : null;
    // Strictly derived from XBRL taxonomy namespace (never currency)
    const accountingStandard = standards.size === 1 ? Array.from(standards)[0] : null;

    return {
      ok: true,
      format: FORMAT,
      version: VERSION,
      cik,
      entityName,
      fiscalYear: options.fy !== undefined && options.fy !== null
        ? Number(options.fy)
        : ((selectedFacts.rev && selectedFacts.rev.fy) || (selectedFacts.assets && selectedFacts.assets.fy) || (isIsoDate(latestEndDate) ? Number(latestEndDate.slice(0, 4)) : null)),
      fiscalPeriod: options.fp || (selectedFacts.rev && selectedFacts.rev.fp) || (selectedFacts.assets && selectedFacts.assets.fp) || null,
      fiscalEndDate: latestEndDate,
      filedDate: latestFiledDate,
      accessionNumber: primaryAccn,
      form: primaryForm,
      currency,
      accountingStandard,
      metrics,
      selectedFacts,
      originalFacts: filtered,
      provenance: {
        source: 'SEC EDGAR CompanyFacts',
        cik,
        entityName,
        asOfDate,
        asOfTimestamp: isIsoTimestamp(options.asOfTimestamp) ? options.asOfTimestamp : null,
        formsIncluded: Array.from(formsSeen),
        amendmentApplied: Object.values(selectedFacts).some((f) => f && f.isAmendment),
        supersededFilings,
        totalOriginalFacts: allFacts.length,
        pointInTimeFacts: filtered.length,
        acceptanceTimestampFallbackCount: Object.values(selectedFacts).filter((f) => f && f.acceptanceDateTimeSource === 'filed_date_fallback').length,
        accountingStandardSource: accountingStandard ? 'xbrl_taxonomy' : 'unavailable',
      },
    };
  }

  function toCanonicalRows(parsed, meta) {
    if (!parsed || !parsed.ok || !parsed.selectedFacts) return [];
    const extra = meta || {};
    const rows = [];
    const keys = Object.keys(CANONICAL_TAG_MAP);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const fact = parsed.selectedFacts[k];
      if (!fact) continue;
      const spec = CANONICAL_TAG_MAP[k];
      rows.push({
        sj_div: spec.sj_div,
        account_id: fact.taxonomy + ':' + fact.tag,
        account_nm: spec.label,
        thstrm_amount: String(fact.val),
        currency: fact.currency || parsed.currency || null,
        unit: fact.unit,
        cik: parsed.cik,
        ticker: extra.ticker || null,
        corp_name: extra.entityName || parsed.entityName || null,
        bsns_year: String(parsed.fiscalYear || (fact.fy || '')),
        fiscalEndDate: fact.end || parsed.fiscalEndDate || null,
        fiscalStartDate: fact.start || null,
        filedDate: fact.filed || null,
        rcept_no: fact.accn || null,
        form: fact.form || null,
        isAmendment: Boolean(fact.isAmendment),
        xbrlTag: fact.tag,
        taxonomy: fact.taxonomy,
        accountingStandard: fact.accountingStandard || parsed.accountingStandard || null,
        source: 'SEC EDGAR ' + (fact.form || 'Filing'),
        provenanceTier: 'verified',
      });
    }
    return rows;
  }

  // --- Client-side SEC fair-access rate limiter, TTL cache & retry ---
  const PROXY_CACHE_TTL = { tickers: 3600000, submissions: 300000, companyfacts: 900000 };
  const RETRYABLE_HTTP = new Set([429, 500, 502, 503, 504]);
  const proxyCache = new Map();
  let lastProxyReqAt = 0;

  function clearProxyCache() {
    proxyCache.clear();
    lastProxyReqAt = 0;
  }

  function resolveCloudProxyConfig(options) {
    const cfg = (typeof window !== 'undefined' && window.FI_CLOUD_CONFIG) || null;
    let baseUrl = '';
    let transport = options.transport || null;
    if (options.proxyBaseUrl) {
      baseUrl = String(options.proxyBaseUrl).replace(/\/+$/, '');
      if (!transport) transport = /\/functions\/v1\/fi-api(?:-sec)?$/i.test(baseUrl) ? 'post' : 'get';
    } else if (cfg && typeof cfg.secApiBaseUrl === 'string' && cfg.secApiBaseUrl.trim()) {
      baseUrl = cfg.secApiBaseUrl.trim().replace(/\/+$/, '');
      if (!transport) transport = /\/functions\/v1\/fi-api(?:-sec)?$/i.test(baseUrl) ? 'post' : 'get';
    } else if (cfg && typeof cfg.apiBaseUrl === 'string' && cfg.apiBaseUrl.trim()) {
      baseUrl = cfg.apiBaseUrl.trim().replace(/\/+$/, '');
      if (!transport) transport = /\/functions\/v1\/fi-api(?:-sec)?$/i.test(baseUrl) ? 'post' : 'get';
    } else if (cfg && typeof cfg.url === 'string' && cfg.url.trim()) {
      // Dedicated standalone SEC Edge Function (`fi-api-sec`), leaving production `fi-api` & DART untouched
      baseUrl = cfg.url.trim().replace(/\/+$/, '') + '/functions/v1/fi-api-sec';
      if (!transport) transport = 'post';
    }
    const apiKey = options.apiKey || (cfg && typeof cfg.key === 'string' ? cfg.key.trim() : '') || null;
    return { baseUrl, apiKey, transport: transport || 'get' };
  }

  async function resolveSessionToken(options) {
    if (options && Object.prototype.hasOwnProperty.call(options, 'accessToken')) {
      return options.accessToken || null;
    }
    if (typeof window !== 'undefined' && window.fiCloudApi && typeof window.fiCloudApi.getAccessToken === 'function') {
      const t = await window.fiCloudApi.getAccessToken();
      if (t) return t;
    }
    // Read-only lookup of the active Supabase Auth session stored by index.html (`storageKey: 'fi-v8-auth'`)
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('fi-v8-auth');
        if (raw) {
          const parsed = JSON.parse(raw);
          const session = parsed && (parsed.currentSession || parsed);
          const tok = session && typeof session.access_token === 'string' ? session.access_token.trim() : '';
          const exp = session && Number(session.expires_at);
          if (tok && (!Number.isFinite(exp) || exp * 1000 > Date.now() + 5000)) {
            return tok;
          }
        }
      }
    } catch (_) {
      // Fail closed on unreadable storage
    }
    return null;
  }

  /**
   * Read-only authenticated client to the server-side SEC EDGAR proxy with
   * actual `FI_CLOUD_CONFIG` & Supabase session token wiring, rate limiting (<= 8 req/sec),
   * bounded TTL caching, and retries on 429/5xx.
   * Fails closed when unauthenticated, proxy base is unavailable, or endpoint is invalid.
   */
  async function fetchViaProxy(endpoint, params, opts) {
    const options = opts || {};
    const route = PROXY_ROUTES[endpoint];
    if (!route) {
      return { ok: false, status: 400, error: 'UNSUPPORTED_SEC_ENDPOINT' };
    }

    const { baseUrl, apiKey, transport } = resolveCloudProxyConfig(options);
    if (!baseUrl) {
      return { ok: false, status: 503, error: 'SEC_PROXY_NOT_CONFIGURED' };
    }

    const token = await resolveSessionToken(options);
    if (!token) {
      return { ok: false, status: 401, error: 'AUTHENTICATION_REQUIRED' };
    }

    const reqParams = {};
    const qs = new URLSearchParams();
    if (endpoint === 'submissions' || endpoint === 'companyfacts') {
      const cik10 = padCik10(params && params.cik);
      if (!cik10) return { ok: false, status: 400, error: 'INVALID_CIK' };
      qs.set('cik', cik10);
      reqParams.cik = cik10;
    }

    const isPost = transport === 'post';
    const url = isPost ? baseUrl : (baseUrl + route + (qs.toString() ? '?' + qs.toString() : ''));
    const cacheKey = isPost ? (baseUrl + '::' + route + '?' + qs.toString()) : url;
    const nowFn = typeof options.now === 'function' ? options.now : () => Date.now();
    const sleepFn = typeof options.sleep === 'function'
      ? options.sleep
      : (ms) => new Promise((r) => setTimeout(r, ms));

    if (!options.bypassCache) {
      const hit = proxyCache.get(cacheKey);
      if (hit && hit.expiresAt > nowFn()) {
        return { ok: true, status: 200, url, data: hit.data, cached: true, attempts: 0, transport };
      }
      if (hit) proxyCache.delete(cacheKey);
    }

    // SEC fair-access client pacing (default 125ms => <= 8 req/sec), enforced on every attempt including retries
    const minIntervalMs = isFiniteNum(options.rateLimitMs) && options.rateLimitMs >= 0 ? options.rateLimitMs : 125;

    const maxRetries = Number.isInteger(options.maxRetries) && options.maxRetries >= 0 ? options.maxRetries : 2;
    const baseRetryMs = isFiniteNum(options.retryDelayMs) && options.retryDelayMs >= 0 ? options.retryDelayMs : 150;
    const fetcher = typeof options.fetcher === 'function' ? options.fetcher : window.fetch.bind(window);

    const headers = {
      Authorization: 'Bearer ' + token,
      Accept: 'application/json',
    };
    if (apiKey) headers.apikey = apiKey;
    if (isPost) headers['Content-Type'] = 'application/json';

    let attempt = 0;
    while (attempt <= maxRetries) {
      if (minIntervalMs > 0 && lastProxyReqAt > 0) {
        const waitMs = minIntervalMs - (nowFn() - lastProxyReqAt);
        if (waitMs > 0) await sleepFn(waitMs);
      }
      attempt++;
      lastProxyReqAt = nowFn();
      try {
        const res = await fetcher(url, isPost
          ? { method: 'POST', headers, body: JSON.stringify({ path: route, params: reqParams }) }
          : { method: 'GET', headers }
        );
        if (res && res.ok) {
          const data = await res.json();
          if (!options.bypassCache) {
            if (proxyCache.size >= 128) {
              const oldestKey = proxyCache.keys().next().value;
              if (oldestKey !== undefined) proxyCache.delete(oldestKey);
            }
            const ttlMs = isFiniteNum(options.cacheTtlMs) ? options.cacheTtlMs : (PROXY_CACHE_TTL[endpoint] || 300000);
            proxyCache.set(cacheKey, { data, expiresAt: nowFn() + ttlMs });
          }
          return { ok: true, status: res.status, url, data, cached: false, attempts: attempt, transport };
        }
        const status = res ? res.status : 0;
        if (!RETRYABLE_HTTP.has(status) || attempt > maxRetries) {
          return { ok: false, status, error: 'SEC_PROXY_REQUEST_FAILED', attempts: attempt, transport };
        }
        const retryHdr = res && res.headers && typeof res.headers.get === 'function'
          ? Number(res.headers.get('retry-after') || '')
          : NaN;
        const delayMs = Number.isFinite(retryHdr) && retryHdr > 0
          ? Math.min(3000, retryHdr * 1000)
          : baseRetryMs * Math.pow(2, attempt - 1);
        await sleepFn(delayMs);
      } catch (err) {
        if (attempt > maxRetries) {
          return { ok: false, status: 0, error: 'SEC_PROXY_NETWORK_ERROR', detail: String(err && err.message || err), attempts: attempt, transport };
        }
        await sleepFn(baseRetryMs * Math.pow(2, attempt - 1));
      }
    }
    return { ok: false, status: 0, error: 'SEC_PROXY_REQUEST_FAILED', attempts: attempt, transport };
  }

  // --- Lightweight lazy UI panel mounted on [data-page="overview"] ---
  const uiState = {
    tickerIndex: [],
    tickerIndexPromise: null,
    lastQuery: '',
    hasSearched: false,
    lastSearch: [],
    lastParsed: null,
    lastNormalized: null,
    lastIntegration: null,
    lastStatus: '',
    lastError: '',
    loading: false,
    loadingMessage: '',
    searchSeq: 0,
    selectSeq: 0,
    proxyConfig: null,
  };

  function esc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtMoney(v, unit) {
    if (!isFiniteNum(v)) return '—';
    const abs = Math.abs(v);
    if (unit === 'shares') return (v / 1e9).toFixed(3) + 'B sh';
    if (abs >= 1e9) return (v / 1e9).toFixed(2) + 'B ' + (unit || '');
    if (abs >= 1e6) return (v / 1e6).toFixed(2) + 'M ' + (unit || '');
    return v.toLocaleString('en-US') + (unit ? ' ' + unit : '');
  }

  function formatProxyError(res, stage) {
    if (!res) return stage + ' 오류 (응답 없음)';
    if (res.status === 401 || res.error === 'AUTHENTICATION_REQUIRED') {
      return '클라우드 로그인 후 SEC 검색을 이용하세요. (401 인증 필요)';
    }
    if (res.status === 429) {
      return 'SEC 요청 한도 초과(429) — 잠시 후 다시 시도하세요.';
    }
    if (res.status === 503) {
      return 'SEC 프록시가 아직 구성되지 않았습니다. (503)';
    }
    return stage + ' 오류 (' + (res.status || 0) + ' · ' + (res.error || 'UNKNOWN') + ')';
  }

  async function ensureTickerIndex(opts) {
    if (uiState.tickerIndex.length > 0) {
      return { ok: true, count: uiState.tickerIndex.length, source: 'memory' };
    }
    if (uiState.tickerIndexPromise) {
      return uiState.tickerIndexPromise;
    }
    const options = { ...(uiState.proxyConfig || {}), ...(opts || {}) };
    uiState.tickerIndexPromise = (async () => {
      const res = await fetchViaProxy('tickers', {}, options);
      if (!res.ok) {
        return { ok: false, status: res.status, error: res.error };
      }
      uiState.tickerIndex = normalizeTickerIndex(res.data);
      return { ok: true, count: uiState.tickerIndex.length, cached: Boolean(res.cached), source: 'proxy' };
    })();
    try {
      return await uiState.tickerIndexPromise;
    } finally {
      uiState.tickerIndexPromise = null;
    }
  }

  async function runSearch(queryRaw, opts) {
    const q = String(queryRaw !== undefined ? queryRaw : uiState.lastQuery || '').trim();
    const seq = ++uiState.searchSeq;
    uiState.lastQuery = q;
    uiState.hasSearched = true;
    uiState.lastParsed = null;
    uiState.lastNormalized = null;
    uiState.lastError = '';
    uiState.lastStatus = '';

    const panel = mountPanel();
    if (!q) {
      uiState.loading = false;
      uiState.loadingMessage = '';
      uiState.lastSearch = [];
      uiState.lastError = 'Ticker, CIK 또는 영문 기업명을 입력하세요. (예: AAPL, 0000320193, Microsoft)';
      if (panel) renderPanelBody(panel);
      return { ok: false, error: 'EMPTY_QUERY', results: [] };
    }

    if (uiState.tickerIndex.length === 0) {
      uiState.loading = true;
      uiState.loadingMessage = 'SEC 상장기업 인덱스 조회 중...';
      if (panel) renderPanelBody(panel);
    }

    const idxRes = await ensureTickerIndex(opts);
    if (seq !== uiState.searchSeq) {
      return { ok: false, stale: true, results: [] };
    }

    uiState.loading = false;
    uiState.loadingMessage = '';

    if (!idxRes.ok) {
      uiState.lastSearch = [];
      uiState.lastError = formatProxyError(idxRes, 'SEC 기업 인덱스 조회');
      if (panel) renderPanelBody(panel);
      return { ok: false, status: idxRes.status, error: idxRes.error, results: [] };
    }

    const matches = searchTickers(q, uiState.tickerIndex, { limit: 12 });
    uiState.lastSearch = matches;
    uiState.lastStatus = matches.length
      ? 'SEC 상장기업 ' + matches.length + '건 검색됨 (전체 인덱스 ' + uiState.tickerIndex.length.toLocaleString('en-US') + '개)'
      : '';
    if (panel) renderPanelBody(panel);
    return { ok: true, results: matches, indexCount: uiState.tickerIndex.length };
  }

  async function selectCompany(cikRaw, opts) {
    const options = { ...(uiState.proxyConfig || {}), ...(opts || {}) };
    const cik10 = padCik10(cikRaw);
    if (!cik10) return { ok: false, error: 'INVALID_CIK' };

    const seq = ++uiState.selectSeq;
    uiState.loading = true;
    uiState.loadingMessage = 'SEC 공시(Submissions · CompanyFacts) 조회 및 회계 정규화 중... (CIK ' + cik10 + ')';
    uiState.lastError = '';
    const panelStart = mountPanel();
    if (panelStart) renderPanelBody(panelStart);

    const subRes = await fetchViaProxy('submissions', { cik: cik10 }, options);
    if (seq !== uiState.selectSeq) return { ok: false, stale: true };
    if (!subRes.ok) {
      uiState.loading = false;
      uiState.loadingMessage = '';
      uiState.lastError = formatProxyError(subRes, 'SEC Submissions 조회');
      uiState.lastStatus = uiState.lastError;
      const panel = mountPanel();
      if (panel) renderPanelBody(panel);
      return subRes;
    }

    const factsRes = await fetchViaProxy('companyfacts', { cik: cik10 }, options);
    if (seq !== uiState.selectSeq) return { ok: false, stale: true };
    if (!factsRes.ok) {
      uiState.loading = false;
      uiState.loadingMessage = '';
      uiState.lastError = formatProxyError(factsRes, 'SEC CompanyFacts 조회');
      uiState.lastStatus = uiState.lastError;
      const panel = mountPanel();
      if (panel) renderPanelBody(panel);
      return factsRes;
    }

    const coherent = resolveCoherentFiscalPeriod(factsRes.data, subRes.data, {
      asOfDate: options.asOfDate,
      asOfTimestamp: options.asOfTimestamp,
      fy: options.fy,
      fp: options.fp || 'FY',
      periodType: options.periodType,
      fiscalEndDate: options.fiscalEndDate,
      forms: options.forms,
    });
    const effectiveOpts = {
      asOfDate: options.asOfDate,
      asOfTimestamp: options.asOfTimestamp,
      fy: coherent.ok ? coherent.fiscalYear : options.fy,
      fp: options.fp || 'FY',
      periodType: options.periodType,
      fiscalEndDate: coherent.ok ? coherent.fiscalEndDate : options.fiscalEndDate,
      forms: coherent.ok ? coherent.forms : options.forms,
    };

    const parsed = parseCompanyFacts(factsRes.data, effectiveOpts);
    const normalized = (window.fi701Norm && typeof window.fi701Norm.normalizeSecStatement === 'function')
      ? window.fi701Norm.normalizeSecStatement(factsRes.data, subRes.data, effectiveOpts)
      : null;

    uiState.loading = false;
    uiState.loadingMessage = '';
    uiState.lastParsed = parsed;
    uiState.lastNormalized = normalized;
    uiState.lastIntegration = null;
    uiState.lastError = (normalized && !normalized.ok) ? ('회계 정규화 검증 차단: ' + normalized.error) : '';
    if (normalized && normalized.ok && options.applyToFi !== false && window.fi71Global && typeof window.fi71Global.integrateSecCompany === 'function') {
      uiState.lastIntegration = window.fi71Global.integrateSecCompany(factsRes.data, subRes.data, {
        ...effectiveOpts,
        ticker: options.ticker || (normalized.entity && normalized.entity.ticker) || null,
        parsed,
        normalized,
      });
    } else if (normalized && !normalized.ok && window.fi71Global && typeof window.fi71Global.markBlocked === 'function') {
      window.fi71Global.markBlocked({ cik: cik10, error: normalized.error });
    }
    uiState.lastStatus = 'SEC 프록시 조회 완료 (캐시: ' + (factsRes.cached ? 'HIT' : 'MISS') + ')';
    const panel = mountPanel();
    if (panel) renderPanelBody(panel);
    return { ok: true, cik: cik10, parsed, normalized, integration: uiState.lastIntegration, cached: Boolean(factsRes.cached) };
  }

  function configureProxy(cfg) {
    uiState.proxyConfig = cfg || null;
  }

  function getSelectedCompany() {
    return { parsed: uiState.lastParsed, normalized: uiState.lastNormalized };
  }

  function renderPanelBody(panel) {
    const resultsEl = panel.querySelector('#fi70SecResults');
    const searchBtn = panel.querySelector('#fi70SecSearchBtn');
    if (searchBtn) searchBtn.disabled = Boolean(uiState.loading);
    if (!resultsEl) return;

    if (uiState.loading) {
      resultsEl.innerHTML =
        '<div id="fi70SecLoading" role="status" aria-live="polite" style="padding:8px 10px;border-radius:6px;background:rgba(148,163,184,.12);font-size:12px;color:var(--t2,#334155);">' +
        '⏳ ' + esc(uiState.loadingMessage || 'SEC 데이터 조회 중...') +
        '</div>';
      return;
    }

    if (uiState.lastParsed && uiState.lastParsed.ok) {
      const p = uiState.lastParsed;
      const m = p.metrics;
      const norm = uiState.lastNormalized && uiState.lastNormalized.ok ? uiState.lastNormalized : null;
      resultsEl.innerHTML =
        '<div style="font-size:12px;line-height:1.5;overflow-wrap:anywhere;">' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;">' +
        '<div><strong>' + esc(p.entityName || p.cik) + '</strong> (CIK ' + esc(p.cik) + ') · ' +
        esc(p.form || 'SEC') + ' · FY ' + esc(p.fiscalYear) + ' (결산일 ' + esc(p.fiscalEndDate || '—') + ') · ' +
        '회계기준: <strong>' + esc(p.accountingStandard || '미확인') + '</strong> · 통화: ' + esc(p.currency || '—') +
        (p.provenance.asOfDate ? ' · Point-in-Time ≤ ' + esc(p.provenance.asOfDate) : '') +
        (p.provenance.amendmentApplied ? ' · <span style="color:#b45309;font-weight:600;">정정공시 반영</span>' : '') + '</div>' +
        (uiState.lastSearch.length ? '<button id="fi70SecBackBtn" type="button" class="btn" style="padding:3px 8px;font-size:11px;">검색 결과로</button>' : '') +
        '</div>' +
        (uiState.lastError ? '<div id="fi70SecError" role="alert" style="margin-top:6px;padding:6px 8px;border-radius:6px;background:rgba(220,38,38,.1);color:#b91c1c;font-size:11px;">' + esc(uiState.lastError) + '</div>' : '') +
        (uiState.lastIntegration && uiState.lastIntegration.ok ? '<div id="fi71GlobalBadge" role="status" style="margin-top:6px;padding:6px 8px;border-radius:6px;background:rgba(22,163,74,.1);color:#166534;font-size:11px;">✓ FI 전체 엔진 반영 완료 (개요·재무제표·비율·' + esc(uiState.lastIntegration.validYearsCount) + '개년 추세·심층분석 · 통화: ' + esc(uiState.lastIntegration.currency || '—') + ' · 기준: ' + esc(uiState.lastIntegration.accountingStandard || '미확인') + ')</div>' : '') +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px;margin-top:8px;">' +
        '<div>매출: <b>' + esc(fmtMoney(m.rev, p.currency)) + '</b></div>' +
        '<div>영업이익: <b>' + esc(fmtMoney(m.op, p.currency)) + '</b></div>' +
        '<div>순이익: <b>' + esc(fmtMoney(m.net, p.currency)) + '</b></div>' +
        '<div>자산총계: <b>' + esc(fmtMoney(m.assets, p.currency)) + '</b></div>' +
        '<div>지배/총자본: <b>' + esc(fmtMoney(norm ? norm.metrics.equityTotal : m.equity, p.currency)) + '</b></div>' +
        '<div>영업현금흐름: <b>' + esc(fmtMoney(m.ocf, p.currency)) + '</b></div>' +
        (norm ? '<div>현금 CAPEX: <b>' + esc(fmtMoney(norm.metrics.capexCash, p.currency)) + '</b></div>' : '') +
        (norm ? '<div>현금 FCF: <b>' + esc(fmtMoney(norm.metrics.fcfCash, p.currency)) + '</b></div>' : '') +
        (norm ? '<div>기말주식수: <b>' + esc(fmtMoney(norm.shares.actualEnding, 'shares')) + '</b></div>' : '') +
        (norm && norm.shares.weightedDiluted ? '<div>희석가중주식수: <b>' + esc(fmtMoney(norm.shares.weightedDiluted, 'shares')) + '</b></div>' : '') +
        '</div>' +
        '<div style="margin-top:6px;font-size:11px;color:var(--t3,#64748b);">접수번호: ' + esc(p.accessionNumber || '—') +
        ' · 제출일: ' + esc(p.filedDate || '—') +
        (norm && norm.filing.acceptanceDateTime ? ' · 접수시각: ' + esc(norm.filing.acceptanceDateTime) : '') +
        ' · 원본 XBRL 팩트 ' + esc(p.provenance.pointInTimeFacts) + '건' +
        (uiState.lastStatus ? ' · ' + esc(uiState.lastStatus) : '') + '</div>' +
        '</div>';
      const backBtn = resultsEl.querySelector('#fi70SecBackBtn');
      if (backBtn) {
        backBtn.addEventListener('click', () => {
          uiState.lastParsed = null;
          uiState.lastNormalized = null;
          uiState.lastError = '';
          renderPanelBody(panel);
        });
      }
      return;
    }

    if (uiState.lastError) {
      resultsEl.innerHTML =
        '<div id="fi70SecError" role="alert" style="padding:8px 10px;border-radius:6px;background:rgba(220,38,38,.08);color:#b91c1c;font-size:12px;">' +
        esc(uiState.lastError) +
        '</div>';
      return;
    }

    if (uiState.lastSearch.length) {
      resultsEl.innerHTML = uiState.lastSearch.slice(0, 8).map((r) =>
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 0;border-bottom:1px solid var(--bd,rgba(148,163,184,.2));font-size:12px;">' +
        '<span style="overflow-wrap:anywhere;"><strong>' + esc(r.ticker || '—') + '</strong> · CIK ' + esc(r.cik) + ' · ' + esc(r.title) + '</span>' +
        '<button type="button" class="btn fi70-select-co" data-cik="' + esc(r.cik) + '" data-ticker="' + esc(r.ticker || '') + '" style="padding:3px 8px;font-size:11px;flex-shrink:0;">선택</button>' +
        '</div>'
      ).join('') + (uiState.lastStatus ? '<div style="margin-top:6px;font-size:11px;color:var(--t3,#64748b);">' + esc(uiState.lastStatus) + '</div>' : '');
      resultsEl.querySelectorAll('.fi70-select-co').forEach((el) => {
        el.addEventListener('click', () => {
          const asOfInput = panel.querySelector('#fi70SecAsOf');
          const asOfVal = asOfInput ? asOfInput.value.trim() : '';
          selectCompany(el.getAttribute('data-cik'), isIsoDate(asOfVal) ? { asOfDate: asOfVal } : {});
        });
      });
      return;
    }

    if (uiState.hasSearched && uiState.lastQuery) {
      resultsEl.innerHTML =
        '<div id="fi70SecEmpty" style="padding:8px 10px;border-radius:6px;background:rgba(148,163,184,.1);font-size:12px;color:var(--t2,#475569);">' +
        '"' + esc(uiState.lastQuery) + '"에 일치하는 SEC 상장기업이 없습니다. Ticker(예: AAPL, MSFT, GOOGL, JPM) 또는 10자리 CIK로 검색하세요.' +
        '</div>';
      return;
    }

    resultsEl.innerHTML = '<div style="font-size:12px;color:var(--t3,#64748b);">' +
      (uiState.lastStatus ? esc(uiState.lastStatus) + ' · ' : '') +
      'DART 국내 공시 검색과 병행하여 SEC EDGAR 글로벌 기업(Ticker/CIK)·10-K/10-Q·원본 XBRL 팩트·회계 정규화·Point-in-Time 시점을 검증합니다. (유료 API 미사용, 인증 프록시 읽기 전용)</div>';
  }

  function mountPanel() {
    if (typeof document === 'undefined') return null;
    let panel = document.getElementById('fi70SecPanel');
    if (panel) {
      renderPanelBody(panel);
      return panel;
    }
    const host = document.querySelector('[data-page="overview"]');
    if (!host) return null;

    panel = document.createElement('section');
    panel.id = 'fi70SecPanel';
    panel.className = 'card';
    panel.style.cssText = 'margin-top:12px;padding:14px;max-width:100%;box-sizing:border-box;overflow-x:hidden;';
    panel.innerHTML =
      '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
      '<div style="font-weight:700;font-size:14px;">🌐 글로벌 재무데이터 & 회계 정규화 (SEC EDGAR · V70.2.3)</div>' +
      '<span style="font-size:11px;color:var(--t3,#64748b);">10-K/10-Q · XBRL · Point-in-Time · 정규화</span>' +
      '</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">' +
      '<input id="fi70SecQuery" type="text" placeholder="Ticker 또는 CIK (예: AAPL, 0000320193)" style="flex:1 1 180px;min-width:0;padding:6px 8px;border:1px solid var(--bd,#cbd5e1);border-radius:6px;font-size:12px;" />' +
      '<input id="fi70SecAsOf" type="text" placeholder="기준일 YYYY-MM-DD (선택)" style="flex:0 1 150px;min-width:0;padding:6px 8px;border:1px solid var(--bd,#cbd5e1);border-radius:6px;font-size:12px;" />' +
      '<button id="fi70SecSearchBtn" type="button" class="btn" style="padding:6px 10px;font-size:12px;">SEC 검색</button>' +
      '</div>' +
      '<div id="fi70SecResults"></div>';

    host.appendChild(panel);
    const btn = panel.querySelector('#fi70SecSearchBtn');
    const qInput = panel.querySelector('#fi70SecQuery');
    const asOfInput = panel.querySelector('#fi70SecAsOf');
    const triggerSearch = () => {
      runSearch(qInput ? qInput.value : '');
    };
    if (btn && qInput) {
      btn.addEventListener('click', triggerSearch);
      qInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          triggerSearch();
        }
      });
    }
    if (asOfInput) {
      asOfInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          triggerSearch();
        }
      });
    }
    renderPanelBody(panel);
    return panel;
  }

  function onPageFlush(pageName) {
    if (pageName === 'overview') mountPanel();
  }

  function loadTickerIndex(index) {
    uiState.tickerIndex = normalizeTickerIndex(index);
    return uiState.tickerIndex.length;
  }

  function previewParsedFacts(parsed) {
    uiState.lastParsed = parsed;
    const panel = mountPanel();
    if (panel) renderPanelBody(panel);
    return parsed;
  }

  window.fi70Sec = {
    version: VERSION,
    format: FORMAT,
    storageKey: STORAGE_KEY,
    canonicalTagMap: CANONICAL_TAG_MAP,
    padCik10,
    normalizeAccn,
    isAmendmentForm,
    baseFormName,
    deriveAccountingStandardFromTaxonomy,
    searchTickers,
    parseSubmissions,
    flattenCompanyFacts,
    parseCompanyFacts,
    resolveCoherentFiscalPeriod,
    selectPointInTimeFacts: parseCompanyFacts,
    toCanonicalRows,
    fetchViaProxy,
    resolveCloudProxyConfig,
    resolveSessionToken,
    clearProxyCache,
    configureProxy,
    ensureTickerIndex,
    runSearch,
    selectCompany,
    getSelectedCompany,
    loadTickerIndex,
    previewParsedFacts,
    mountPanel,
    onPageFlush,
  };
})();
