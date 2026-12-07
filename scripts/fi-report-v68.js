/* V68.0 Professional Reporting — Evidence-Linked Institutional Report Generator
 * Generates 6 structured report types from existing validated engines (V62–V67):
 *   1. EQUITY_RESEARCH (Equity Research Report)
 *   2. VALUATION (Valuation Report)
 *   3. MOCK_AUDIT (Educational Mock Audit Report)
 *   4. FINANCIAL_DD (Financial Due Diligence Summary)
 *   5. MA_MEMORANDUM (M&A Deal Memorandum)
 *   6. EXECUTIVE_SUMMARY (Unified Executive Summary)
 *
 * Strictly enforces NO FABRICATED DATA and NO FABRICATED CONCLUSIONS:
 *   - Pulls figures directly from existing engines or marks missing inputs explicitly.
 *   - Separates Filing Facts, User Assumptions, and Model Outputs.
 *   - Preserves mandatory educational mock audit & non-investment-advice disclaimers.
 *   - Supports clean A4 print / PDF export and SHA-256 report integrity hashing.
 */
(() => {
  'use strict';

  const VERSION = '68.0.0';
  const FORMAT = 'FI_REPORT_V68_1';

  const REPORT_TYPES = Object.freeze({
    EQUITY_RESEARCH: { id: 'EQUITY_RESEARCH', title: 'Equity Research Report (기업 리서치 보고서)' },
    VALUATION: { id: 'VALUATION', title: 'Valuation Report (가치평가 보고서)' },
    MOCK_AUDIT: { id: 'MOCK_AUDIT', title: 'Educational Mock Audit Report (교육용 모의감사 보고서)' },
    FINANCIAL_DD: { id: 'FINANCIAL_DD', title: 'Financial Due Diligence Summary (재무실사 요약 보고서)' },
    MA_MEMORANDUM: { id: 'MA_MEMORANDUM', title: 'M&A Deal Memorandum (인수합병 검토 메모랜덤)' },
    EXECUTIVE_SUMMARY: { id: 'EXECUTIVE_SUMMARY', title: 'Executive Summary (통합 요약 보고서)' },
  });

  const NON_ADVICE_DISCLAIMER =
    '본 보고서는 공개 공시 원자료 및 사용자 입력 가정을 기반으로 생성된 학습·연구·분석 보조 문서이며, 투자 권유·매매 추천·신용등급·법정 감사 의견을 대체하지 않습니다.';
  const MOCK_AUDIT_DISCLAIMER =
    '모의감사·위험평가·감사조서 섹션은 공개정보 기반 학습·연구용 보조 도구이며, 법정 외부감사 절차·원문 증빙 검증·감사인의 전문적 판단 및 감사의견을 대체하지 않습니다.';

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

  async function sha256Hex(raw) {
    if (!globalThis.crypto?.subtle) return null;
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(raw)));
    return Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');
  }

  function fmt(v, digits = 2) {
    if (!F(v)) return '미산출 (Not Computed)';
    return v.toLocaleString('ko-KR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  function collectEvidenceLinks(ctx) {
    const links = [];
    const prov = ctx.provenance;
    if (prov) {
      links.push({
        id: 'PROV-PRIMARY',
        tier: prov.verificationStatus || (prov.isPrimaryFiling ? 'VERIFIED' : 'UNVERIFIED'),
        sourceType: 'PRIMARY_FILING',
        citation: `${prov.name || '미확인'} (${prov.source || '미확인'} · ${prov.year || '—'} · ${prov.fs || '—'})`,
        filingReceipt: prov.rceptNo || null,
      });
    }
    const ws = ctx.researchWorkspace;
    if (ws?.thesis?.evidence?.length) {
      ws.thesis.evidence.forEach((ev, idx) => {
        links.push({
          id: `THESIS-EV-${idx + 1}`,
          tier: ev.verificationStatus || 'DECLARED',
          sourceType: ev.sourceType || 'USER_ESTIMATE',
          citation: ev.citation || '출처 미기재',
          filingReceipt: ev.filingReceipt || null,
        });
      });
    }
    if (ctx.auditWorkingPaper?.evidence?.items?.length) {
      ctx.auditWorkingPaper.evidence.items.forEach((ev, idx) => {
        links.push({
          id: ev.id || `AUDIT-EV-${idx + 1}`,
          tier: ev.verificationStatus || 'DECLARED',
          sourceType: ev.sourceKind || 'CLIENT_INQUIRY',
          citation: ev.description || '증거 설명 없음',
          filingReceipt: ev.filingReceipt || null,
        });
      });
    }
    return links;
  }

  function buildSections(reportType, ctx, missingSections) {
    const sections = [];
    const prov = ctx.provenance || null;
    const ws = ctx.researchWorkspace || null;
    const val = ctx.valuation || null;
    const ma = ctx.ma || null;
    const audit = ctx.auditWorkingPaper || null;
    const fdd = ctx.fdd || null;

    // Common Provenance & Fact/Assumption Boundary Section
    sections.push({
      id: 'PROVENANCE',
      heading: '1. 공시 출처 및 사실·가정 경계 (Filing Provenance & Boundaries)',
      tier: prov?.isPrimaryFiling ? 'FACT_PRIMARY_FILING' : 'UNVERIFIED_OR_DEMO',
      rows: [
        ['기업명 / 코드', `${prov?.name || ctx.meta?.name || '미확인'} (${prov?.code || ctx.meta?.code || '—'})`],
        ['사업연도 / 구분 / 통화', `${prov?.year || ctx.meta?.year || '—'} / ${prov?.fs || ctx.meta?.fs || '—'} / ${prov?.currency || ctx.meta?.currency || '—'}`],
        ['공시 출처 / 접수번호', `${prov?.source || ctx.meta?.source || '미확인'} / ${prov?.rceptNo || ctx.meta?.rceptNo || '미확인'}`],
        ['신원 검증 등급', prov?.verificationStatus || (prov?.isPrimaryFiling ? 'VERIFIED' : 'UNVERIFIED')],
        ['재무상태표 항등식 / 품질등급', `${prov?.bsBalanced === true ? '일치' : (prov?.bsBalanced === false ? '불일치' : '미확인')} / ${prov?.dataQualityGrade || '—'}`],
      ],
    });

    if (reportType === 'EQUITY_RESEARCH' || reportType === 'EXECUTIVE_SUMMARY') {
      if (ws?.thesis) {
        const tiers = window.fi65Research?.summarizeEvidenceTiers ? window.fi65Research.summarizeEvidenceTiers(ws) : null;
        sections.push({
          id: 'EQUITY_RESEARCH',
          heading: '리서치 논지 및 근거 등급 (Investment Thesis — User Assumption)',
          tier: 'USER_ASSUMPTION',
          rows: [
            ['사용자 관점 (투자권유 아님)', ws.thesis.stance || '—'],
            ['핵심 논지 요약', ws.thesis.summary || '—'],
            ['근거 등급 집계', tiers ? `VERIFIED ${tiers.verified} · DECLARED ${tiers.declared} · UNVERIFIED ${tiers.unverified}` : '미집계'],
            ['등록 드라이버 / 실적 대사', `드라이버 ${(ws.drivers || []).length}건 · 실적 ${(ws.actuals || []).length}건 · 예측이력 ${(ws.forecastHistory || []).length}건`],
          ],
        });
      } else {
        missingSections.push('EQUITY_RESEARCH_THESIS');
        sections.push({
          id: 'EQUITY_RESEARCH',
          heading: '리서치 논지 및 근거 등급',
          tier: 'MISSING_DATA',
          rows: [['상태', '미산출 / 입력 필요 (저장된 V65 투자 논지가 없습니다. 임의 결론을 생성하지 않습니다.)']],
        });
      }
    }

    if (reportType === 'VALUATION' || reportType === 'EXECUTIVE_SUMMARY') {
      if (val || ma?.apv || ma?.residualIncome || ma?.eva) {
        const rows = [];
        if (val?.fcff) rows.push(['FCFF DCF (V63/V64)', `EV ${fmt(val.fcff.ev)} · 지분가치 ${fmt(val.fcff.equity)} · 주당가치 ${fmt(val.fcff.price, 0)}`]);
        if (val?.fcfe) rows.push(['FCFE DCF (V63/V64)', `지분가치 ${fmt(val.fcfe.equity)} · 주당가치 ${fmt(val.fcfe.price, 0)}`]);
        if (ma?.apv?.ok) rows.push(['APV (V67)', `EV ${fmt(ma.apv.enterpriseValue)} · 지분가치 ${fmt(ma.apv.equityValue)} · PV(절세) ${fmt(ma.apv.pvTaxShield)}`]);
        if (ma?.residualIncome?.ok) rows.push(['Residual Income (V67)', `지분가치 ${fmt(ma.residualIncome.equityValue)} · 주당가치 ${fmt(ma.residualIncome.pricePerShare)}`]);
        if (ma?.eva?.ok) rows.push(['EVA (V67)', `EV(IC+MVA) ${fmt(ma.eva.enterpriseValue)} · MVA ${fmt(ma.eva.mva)}`]);
        rows.push(['모형 대사 원칙', '이질적 모형 간 임의 평균(Blended Target)을 생성하지 않으며 각 모형별 가정·범위를 독립 제시합니다.']);
        sections.push({
          id: 'VALUATION',
          heading: '가치평가 모형 결과 (Valuation Summary — Model Output)',
          tier: 'MODEL_OUTPUT_FROM_ASSUMPTIONS',
          rows,
        });
      } else {
        missingSections.push('VALUATION_MODELS');
        sections.push({
          id: 'VALUATION',
          heading: '가치평가 모형 결과',
          tier: 'MISSING_DATA',
          rows: [['상태', '미산출 / 입력 필요 (실행된 가치평가 모형 결과가 없습니다.)']],
        });
      }
    }

    if (reportType === 'MOCK_AUDIT' || reportType === 'EXECUTIVE_SUMMARY') {
      if (audit) {
        const mat = audit.materiality;
        const mis = audit.misstatements;
        sections.push({
          id: 'MOCK_AUDIT',
          heading: '교육용 모의감사 요약 (Educational Mock Audit — KSA/ISA Reference)',
          tier: 'EDUCATIONAL_MOCK_AUDIT',
          rows: [
            ['감사조서 ID / 서명 상태', `${audit.id || '—'} / ${audit.signoff?.status || 'PREPARED'}`],
            ['중요성 (KSA/ISA 320)', mat?.ok ? `OM ${mat.overallMateriality} · PM ${mat.performanceMateriality} · CTT ${mat.clearlyTrivial}` : '미산출'],
            ['위험평가 (KSA/ISA 315/240)', audit.rmm?.ok ? `평가항목 ${audit.rmm.totalRisks}건 · 유의적 위험 ${audit.rmm.significantRiskCount}건` : '미산출'],
            ['왜곡표시 분리 (KSA/ISA 450/V54)', mis?.ok ? `후보 절대합 ${mis.candidate.absoluteSum} (별도) | 확정 미수정 순합 ${mis.confirmedUncorrected.netSum} | 판정: ${mis.overallEducationalAssessment || mis.conclusion}` : '미산출'],
            ['필수 면책 고지', MOCK_AUDIT_DISCLAIMER],
          ],
        });
      } else {
        missingSections.push('MOCK_AUDIT_WORKING_PAPER');
        sections.push({
          id: 'MOCK_AUDIT',
          heading: '교육용 모의감사 요약',
          tier: 'MISSING_DATA',
          rows: [
            ['상태', '미산출 / 입력 필요 (저장된 V66 모의감사 조서가 없습니다.)'],
            ['필수 면책 고지', MOCK_AUDIT_DISCLAIMER],
          ],
        });
      }
    }

    if (reportType === 'FINANCIAL_DD' || reportType === 'EXECUTIVE_SUMMARY') {
      if (fdd || prov) {
        const pio = fdd?.piotroski;
        sections.push({
          id: 'FINANCIAL_DD',
          heading: '재무실사 요약 (Financial Due Diligence — Quality & Risk Signals)',
          tier: 'ANALYTICAL_SIGNAL',
          rows: [
            ['공시 정합성 / BS 균형', `${prov?.bsBalanced === true ? '균형 일치' : (prov?.bsBalanced === false ? '불일치 경고' : '미확인')} · 품질등급 ${prov?.dataQualityGrade || '—'}`],
            ['Piotroski F-Score (비보간)', pio ? `${pio.score} / ${pio.available} (결측 ${9 - pio.available}개 비보간)` : '미산출'],
            ['Altman Z / Beneish M 신호', `${fdd?.altmanSummary || '미산출'} | ${fdd?.beneishSummary || '미산출'} (참고 신호, 확정 판정 아님)`],
            ['핵심 FDD 점검 메모', fdd?.notes || '원자료 공시·현금흐름 전환율·부채약정·운전자본 변동에 대한 추가 실사 필요'],
          ],
        });
      } else {
        missingSections.push('FINANCIAL_DD_SIGNALS');
      }
    }

    if (reportType === 'MA_MEMORANDUM' || reportType === 'EXECUTIVE_SUMMARY') {
      if (ma?.acquisition?.ok || ma?.accretionDilution?.ok || ma?.synergy?.ok) {
        const rows = [];
        if (ma.synergy?.ok) rows.push(['순시너지 현재가치 (Deal Assumption)', `${fmt(ma.synergy.pvNetSynergies)} (단독 예측 이중계산 차단)`]);
        if (ma.acquisition?.ok) {
          rows.push(['최대입찰가 / 제안가', `최대입찰가 ${fmt(ma.acquisition.maxBidPerShare)} vs 제안가 ${fmt(ma.acquisition.dealAssumptions.offerPrice)} (${ma.acquisition.withinMaxBid ? '최대입찰가 이내' : '최대입찰가 초과'})`]);
          rows.push(['인수기업 NPV / 프리미엄', `NPV ${fmt(ma.acquisition.acquirerNpv)} · 프리미엄 ${fmt(ma.acquisition.acquisitionPremiumPct)}%`]);
          rows.push(['시장주가 출처 등급', `${ma.acquisition.marketDataProvenance?.priceSource || 'USER_SUPPLIED_INPUT'} (실시간 시세 아님)`]);
        }
        if (ma.accretionDilution?.ok) {
          rows.push(['정규화 Pro-Forma EPS 증감', `${fmt(ma.accretionDilution.accretionDilutionPct)}% (${ma.accretionDilution.status}) · 손익분기 Y1 세전시너지 ${fmt(ma.accretionDilution.breakevenPreTaxSynergy)}`]);
        }
        sections.push({
          id: 'MA_MEMORANDUM',
          heading: 'M&A 검토 메모랜덤 (Deal Valuation & Accretion/Dilution — Deal Assumptions)',
          tier: 'DEAL_ASSUMPTION',
          rows,
        });
      } else {
        missingSections.push('MA_DEAL_ANALYSIS');
        sections.push({
          id: 'MA_MEMORANDUM',
          heading: 'M&A 검토 메모랜덤',
          tier: 'MISSING_DATA',
          rows: [['상태', '미산출 / 입력 필요 (실행된 V67 M&A 시너지·인수가치·EPS 증감 결과가 없습니다.)']],
        });
      }
    }

    return sections;
  }

  function generateReport(reportType, ctx = {}) {
    const typeKey = String(reportType || '').trim().toUpperCase();
    const spec = REPORT_TYPES[typeKey];
    if (!spec) {
      return { ok: false, error: `지원하지 않는 보고서 유형(${reportType})입니다.` };
    }
    const safeCtx = ctx && typeof ctx === 'object' ? ctx : {};
    const missingSections = [];
    const sections = buildSections(typeKey, safeCtx, missingSections);
    const evidenceLinks = collectEvidenceLinks(safeCtx);
    const generatedAt = String(safeCtx.generatedAt || new Date().toISOString());

    const disclaimers = [NON_ADVICE_DISCLAIMER];
    if (typeKey === 'MOCK_AUDIT' || typeKey === 'EXECUTIVE_SUMMARY') {
      disclaimers.push(MOCK_AUDIT_DISCLAIMER);
    }

    const core = {
      format: FORMAT,
      version: VERSION,
      reportType: typeKey,
      title: spec.title,
      generatedAt,
      conclusionPolicy: 'EVIDENCE_ONLY_NO_FABRICATED_RECOMMENDATION',
      meta: {
        name: safeCtx.provenance?.name || safeCtx.meta?.name || '미확인 기업',
        code: safeCtx.provenance?.code || safeCtx.meta?.code || null,
        year: safeCtx.provenance?.year || safeCtx.meta?.year || null,
        fs: safeCtx.provenance?.fs || safeCtx.meta?.fs || null,
        currency: safeCtx.provenance?.currency || safeCtx.meta?.currency || null,
        rceptNo: safeCtx.provenance?.rceptNo || safeCtx.meta?.rceptNo || null,
      },
      evidenceSummary: {
        total: evidenceLinks.length,
        verified: evidenceLinks.filter((e) => e.tier === 'VERIFIED').length,
        declared: evidenceLinks.filter((e) => e.tier === 'DECLARED').length,
        unverified: evidenceLinks.filter((e) => e.tier !== 'VERIFIED' && e.tier !== 'DECLARED').length,
      },
      evidenceLinks,
      missingSections,
      sections,
      disclaimers,
    };

    const quickChecksum = fnv1aHex(JSON.stringify(core));
    return {
      ok: true,
      report: {
        id: `RPT-${typeKey}-${Date.now()}-${quickChecksum}`,
        ...core,
        quickChecksum,
      },
    };
  }

  async function computeReportHash(report) {
    if (!report || typeof report !== 'object') return null;
    const { id: _id, quickChecksum: _q, sha256: _s, ...core } = report;
    return sha256Hex(JSON.stringify(core));
  }

  function renderReportHtml(report) {
    if (!report || report.format !== FORMAT) return '';
    const sectionHtml = (report.sections || []).map((sec) => `
      <section class="fi68-sec">
        <h2>${esc(sec.heading)} <span class="fi68-tier">${esc(sec.tier)}</span></h2>
        <table>
          <tbody>
            ${(sec.rows || []).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}
          </tbody>
        </table>
      </section>
    `).join('');

    const evHtml = (report.evidenceLinks || []).length
      ? `<table><thead><tr><th>ID</th><th>등급</th><th>유형</th><th>출처</th><th>공시번호</th></tr></thead><tbody>${report.evidenceLinks.map((e) => `<tr><td>${esc(e.id)}</td><td>${esc(e.tier)}</td><td>${esc(e.sourceType)}</td><td>${esc(e.citation)}</td><td>${esc(e.filingReceipt || '—')}</td></tr>`).join('')}</tbody></table>`
      : '<p class="muted">연결된 근거가 없습니다.</p>';

    return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8"/>
<title>${esc(report.title)} · ${esc(report.meta?.name || '')} · FINANCIAL INTELLIGENCE V68.0</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font: 12.5px/1.55 system-ui, -apple-system, "Malgun Gothic", sans-serif; color: #1f1f1f; margin: 0; padding: 20px; background: #fff; }
  .fi68-head { border-bottom: 2px solid #292929; padding-bottom: 10px; margin-bottom: 14px; }
  .fi68-head h1 { margin: 0 0 4px; font-size: 18px; }
  .fi68-meta { color: #555; font-size: 11.5px; }
  .fi68-sec { margin: 14px 0; break-inside: avoid; }
  .fi68-sec h2 { font-size: 14px; margin: 0 0 6px; border-left: 3px solid #292929; padding-left: 8px; }
  .fi68-tier { font-size: 10px; font-weight: 700; padding: 2px 6px; border: 1px solid #ccc; border-radius: 3px; margin-left: 6px; color: #444; }
  table { width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 12px; font-variant-numeric: tabular-nums; }
  th, td { border: 1px solid #dcdcdc; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f5f5f5; width: 28%; color: #333; }
  .fi68-disc { margin-top: 16px; padding: 10px 12px; background: #fafafa; border: 1px solid #d4d4d4; font-size: 11px; color: #444; break-inside: avoid; }
</style>
</head>
<body>
  <header class="fi68-head">
    <h1>${esc(report.title)}</h1>
    <div class="fi68-meta">FINANCIAL INTELLIGENCE · V68.0 | 기업: ${esc(report.meta?.name || '미확인')} | 생성시각: ${esc(report.generatedAt)} | 보고서 ID: ${esc(report.id)} | 근거: VERIFIED ${report.evidenceSummary?.verified ?? 0} / DECLARED ${report.evidenceSummary?.declared ?? 0} / UNVERIFIED ${report.evidenceSummary?.unverified ?? 0}</div>
  </header>
  ${sectionHtml}
  <section class="fi68-sec">
    <h2>근거 추적표 (Evidence Trail)</h2>
    ${evHtml}
  </section>
  <footer class="fi68-disc">
    ${(report.disclaimers || []).map((d) => `<p>${esc(d)}</p>`).join('')}
  </footer>
</body>
</html>`;
  }

  function exportPrintPdf(report) {
    const html = renderReportHtml(report);
    if (!html) return { ok: false, error: '인쇄할 유효한 V68 보고서가 필요합니다.' };
    // Render into hidden print iframe so main DOM stays clean and browser Save-as-PDF works reliably
    const oldFrame = document.getElementById('fi68PrintFrame');
    if (oldFrame) oldFrame.remove();
    const iframe = document.createElement('iframe');
    iframe.id = 'fi68PrintFrame';
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) return { ok: false, error: '인쇄 프레임을 초기화할 수 없습니다.' };
    doc.open();
    doc.write(html);
    doc.close();
    if (typeof iframe.contentWindow?.print === 'function') {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    }
    return { ok: true, bytes: html.length, reportId: report.id };
  }

  // ---------------------------------------------------------------------------
  // Lazy Terminal UI (Mounted ONLY on [data-page="report"])
  // ---------------------------------------------------------------------------
  let mounted = false;
  let lastGenerated = null;

  function gatherLiveContext() {
    const rows = typeof data !== 'undefined' && Array.isArray(data) ? data : [];
    const curInfo = typeof info !== 'undefined' && info ? info : {};
    const prov = window.fi65Research?.verifyProvenance ? window.fi65Research.verifyProvenance(rows, curInfo) : null;
    const ck = window.fi65Research?.makeCompanyKey ? window.fi65Research.makeCompanyKey(prov || curInfo) : 'default';
    const researchWorkspace = window.fi65Research?.getWorkspace ? window.fi65Research.getWorkspace(ck) : null;
    const auditWorkingPaper = window.fi66Audit?.getWorkingPaper ? window.fi66Audit.getWorkingPaper(ck) : null;
    return { provenance: prov, researchWorkspace, auditWorkingPaper, meta: curInfo };
  }

  function ensurePanel() {
    if (mounted) return document.getElementById('fi68ReportPanel');
    const host = document.querySelector('[data-page="report"]');
    if (!host) return null;
    mounted = true;

    const section = document.createElement('section');
    section.id = 'fi68ReportPanel';
    section.className = 'fi65-panel fi68-report-panel';
    section.setAttribute('aria-label', 'V68 Professional Reporting');
    section.innerHTML = `
      <div class="fi65-head">
        <div>
          <h3>V68.0 Professional Reporting · 근거 연결 전문 보고서</h3>
          <small>Equity Research · Valuation · Mock Audit · Financial DD · M&amp;A Memorandum · Executive Summary (인쇄/PDF 출력)</small>
        </div>
        <div class="fi65-badges">
          <span class="fi65-pill fi65-pill-fact">근거 추적 포함</span>
          <span class="fi65-pill fi65-pill-warn">임의 결론 금지</span>
        </div>
      </div>
      <div class="fi65-card">
        <div class="fi65-grid">
          <label>보고서 유형
            <select id="fi68ReportType">
              ${Object.values(REPORT_TYPES).map((t) => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}
            </select>
          </label>
        </div>
        <div class="fi65-actions">
          <button type="button" class="primary" id="fi68GenBtn">보고서 생성</button>
          <button type="button" id="fi68PrintBtn" disabled>인쇄 / PDF 저장</button>
        </div>
        <div id="fi68Status" class="notice" role="status">기존 검증 엔진의 실측 결과만 반영하며 결측 항목은 미산출로 표기합니다.</div>
        <div id="fi68Preview" class="fi68-preview"></div>
      </div>
    `;
    host.appendChild(section);

    document.getElementById('fi68GenBtn')?.addEventListener('click', () => {
      const sel = document.getElementById('fi68ReportType')?.value || 'EXECUTIVE_SUMMARY';
      const res = generateReport(sel, gatherLiveContext());
      const st = document.getElementById('fi68Status');
      const pv = document.getElementById('fi68Preview');
      const pBtn = document.getElementById('fi68PrintBtn');
      if (res.ok) {
        lastGenerated = res.report;
        if (pBtn) pBtn.disabled = false;
        if (st) st.textContent = `${res.report.title} 생성 완료 (${res.report.id}) · 미산출 섹션 ${res.report.missingSections.length}건`;
        if (pv) {
          pv.innerHTML = res.report.sections.map((s) => `
            <div class="fi65-card">
              <h4>${esc(s.heading)} <span class="fi65-tag-assump">${esc(s.tier)}</span></h4>
              <div class="tablewrap"><table><tbody>${s.rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table></div>
            </div>
          `).join('');
        }
      } else if (st) {
        st.textContent = res.error;
      }
    });

    document.getElementById('fi68PrintBtn')?.addEventListener('click', () => {
      if (!lastGenerated) return;
      exportPrintPdf(lastGenerated);
    });

    return section;
  }

  function onPageFlush(cur) {
    if (cur !== 'report') return;
    ensurePanel();
  }

  window.fi68Report = {
    version: VERSION,
    format: FORMAT,
    reportTypes: REPORT_TYPES,
    disclaimers: { nonAdvice: NON_ADVICE_DISCLAIMER, mockAudit: MOCK_AUDIT_DISCLAIMER },
    generateReport,
    computeReportHash,
    renderReportHtml,
    exportPrintPdf,
    onPageFlush,
    ensurePanel,
  };
})();
