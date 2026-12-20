/* V75.0 · One presentation model for screen, print and Markdown. */
(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const dash = '—';
  const finite = Number.isFinite;
  const text = x => x == null || x === '' ? dash : String(x);
  const number = x => finite(x) ? x.toLocaleString('ko-KR', { maximumFractionDigits: 4 }) : dash;
  const disclaimer = '공개정보 기반 학습·연구용 보조 도구입니다. 법정 외부감사 절차, 원문 증빙 검증, 감사인의 전문적 판단과 감사의견, 투자 판단을 대체하지 않습니다.';
  const keys = ['rev', 'op', 'net', 'ocf'];
  const asRow = row => row.map(text);

  function collect() {
    const view = fi74OverviewView;
    if (!view || view.data !== data || view.info !== info || !data.length ||
        (info.source !== '가상 데이터' && view.account !== (window.fi13Account?.() ?? null))) {
      throw Error('현재 계정에서 연간 재무제표를 먼저 조회하세요.');
    }
    const r = window.fi13Build();
    const m = r.meta;
    const receipts = new Set(data.map(x => x.rcept_no).filter(Boolean));
    if (!m.currency || view.z.mixed || !m.year || !['CFS', 'OFS'].includes(m.fs) || receipts.size > 1 ||
        data.some(x => x.currency !== m.currency || (x.bsns_year && String(x.bsns_year) !== String(m.year)) ||
          (x.reprt_code && x.reprt_code !== '11011') || (x.fs_div && x.fs_div !== m.fs) ||
          (x.corp_code && x.corp_code !== m.code))) {
      throw Error('기업·사업연도·연결 구분·통화·접수번호가 일치하는 연간 자료가 필요합니다.');
    }
    const sample = m.source === '가상 데이터';
    const live = m.source === 'Open DART 실데이터' && m.receipt && /^\d{8}$/.test(m.code);
    const origin = sample ? '가상 샘플 · 실측 아님' : live ? '공시 실측' : '입력 자료 · 실측 미확인';
    const unit = m.currency === 'KRW' ? '억원' : m.currency;
    const scale = x => finite(x) ? x / (m.currency === 'KRW' ? 1e8 : 1) : null;
    const amount = x => finite(x) ? scale(x).toLocaleString('ko-KR', { maximumFractionDigits: 8 }) : dash;
    const blocks = [];
    function add(title, lines = [], heads = [], rows = [], chart = []) {
      blocks.push({ title, lines: asRow(lines), heads, rows: rows.map(asRow), chart });
    }
    const bars = (pairs, format = number) => pairs.map(([name, n]) => ({
      name, value: finite(n) ? n : null, label: format(n),
    }));
    const statementBars = pairs => bars(pairs, amount);
    const a = r.accounts;
    add('재무 요약', [origin + ' · ' + unit + ' · — 결측 또는 계산 보류', ...r.facts,
      '자산 − 부채 − 자본 = ' + number(r.balance) + ' ' + m.currency],
      ['주요 계정', '전기', '당기', '원자료 계정 ID'],
      keys.map(k => [a[k].label, amount(view.priorRecord(k).v), amount(a[k].value), a[k].account_id]),
      statementBars(keys.map(k => [a[k].label, a[k].value])));
    add('재무제표 · ' + unit, ['현재 자료의 비교 표시 금액 기준 · BS 재무상태표 / IS·CIS 손익 / CF 현금흐름'],
      ['구분', '계정', '전기', '당기', '매핑 근거'],
      Object.entries(a).map(([k, x]) => [view.z.a[k].div, x.label, amount(view.priorRecord(k).v),
        amount(x.value), [x.account_id, x.mapping].filter(Boolean).join(' · ')]));
    const trend = view.rows;
    add('연도별 추세 · ' + unit, [
      trend.length > 2 ? '동일 기준 연간 자료 · 결측 연도는 비교 보류' : '당기 재무제표에 표시된 전기와 당기 비교',
      ...(r.trend?.rows || []).map(x => x.year + ' · ' + (x.url || x.error || '접수번호 미확인'))],
      ['사업연도', ...keys.map(k => a[k].label)],
      trend.map(x => [x.year, ...keys.map(k => amount(x.vals[k]))]),
      statementBars(trend.map(x => [x.year + ' 매출액', x.vals.rev])));
    const ratios = rows => rows.map(x => [x.label, advFmt(x.value, x.unit, m.currency), x.formula]);
    const quality = ['conversion', 'accrual', 'nwc', 'freeCash', 'coverage'];
    const ratioHead = ['지표', '분석값', '산식 · 원자료 계정'];
    add('재무비율', ['재무제표 기반 파생 지표 · 평균 잔액은 기초·기말 기준'], ratioHead,
      ratios([...r.base, ...r.deep.filter(x => !quality.includes(x.key))]));

    const bound = valBase?.valid && valBase.name === m.name && valBase.year === m.year &&
      valBase.fs === m.fs && valBase.source === m.source && valBase.currency === m.currency &&
      (valBase.receipt || null) === m.receipt && (sample || live);
    const v = bound && r.valuation && JSON.stringify(valResult?.p) === JSON.stringify(vParams()) ? valResult : null;
    if (v) {
      const p = v.p;
      add('DCF · 사용자 가정 기반 추정', [
        'WACC ' + vPct(v.w.wacc) + ' · 영구성장률 ' + vPct(v.g) + ' · 금액 억원',
        'FCFF = NOPAT + 감가상각비 − CAPEX − 운전자본 증감',
        'EV = 예측기간 현재가치 ' + vMoney(v.pv) + ' + 영구가치 현재가치 ' + vMoney(v.tv) + ' = ' + vMoney(v.ev),
        '지분가치 = EV − 이자부채 ' + vMoney(p.debt) + ' + 비영업자산 ' + vMoney(p.nonop) +
          ' − 기타 청구권 ' + vMoney(p.claims) + ' = ' + vMoney(v.equity),
        '주식 수 ' + number(p.shares) + '주 · 주당 가치 ' + vWon(v.price)],
        ['연차', '매출', 'EBIT', 'NOPAT', 'D&A', 'CAPEX', 'ΔNWC', 'FCFF', '현재가치'],
        v.forecast.map(x => [x.i, ...['rev','ebit','nopat','da','capex','nwc','fcff','pv'].map(k => number(x[k]))]),
        bars(v.forecast.map(x => [x.i + '년 FCFF', x.fcff])));
      const perShare = v.bridge && p.shares > 0;
      const offsets = [-2, -1, 0, 1, 2].map(x => x * .005);
      add('민감도 · ' + (perShare ? '주당 가치 (원)' : '영업가치 (억원)'),
        ['예측 FCFF 고정 · WACC와 영구성장률 ±1%p · 0.5%p 간격 · WACC ≤ g 산출 보류'],
        ['WACC / g', ...offsets.map(j => vPct(v.g + j))], offsets.map(i => [
          vPct(v.w.wacc + i), ...offsets.map(j => {
            const result = v.valueAt(v.w.wacc + i, v.g + j);
            if (!result) return dash;
            return vNumber(perShare ? v.shareValue(result.ev - p.debt + p.nonop - p.claims) : result.ev, perShare ? 0 : 1);
          })]));
      add('평가 입력 · 추정 근거', ['Ke = Rf + β × ERP · WACC = Ke × (1 − 부채비중) + Kd × (1 − 세율) × 부채비중',
        '영구가치 = 5년 차 FCFF × (1 + g) ÷ (WACC − g)'], ['가정', '사용자 입력'],
        Object.entries(r.valuation.assumptions).map(([label, x]) => [label, number(x)]));
    } else add('DCF · 민감도', ['미산출 또는 조건 변경 · 가치평가에서 현재 자료로 다시 계산하세요.']);
    const cases = bound ? r.scenarios : [];
    add('저장 시나리오', [cases.length ? '사용자 가정 기반 추정 · EV 및 지분가치 억원, 주당 가치 원' : '현재 공시와 일치하는 저장 시나리오 없음'],
      ['시나리오', '매출 성장률', 'WACC', 'g', 'EV', '지분가치', '주당 가치', '저장 시각'],
      cases.map(x => [x.type, advFmt(x.params.growth, '%', m.currency), vPct(x.wacc), vPct(x.g),
        number(x.ev), number(x.equity), vWon(x.price), x.saved]));
    add('Audit / FDD · 이익의 질', [...r.risks.filter(x => v || !x.startsWith('DCF')), disclaimer],
      ratioHead, ratios(r.deep.filter(x => quality.includes(x.key))));
    const risks = r.audit.risk?.rr || [];
    add('예비 위험평가', [risks.length ? '사용자 설정 탐색 기준 · 추가 검토 신호는 왜곡표시 확정이 아닙니다.' : '평가 미실행 또는 자료 부족 · 위험 부재를 뜻하지 않습니다.'],
      ['항목', '분석값', '탐색 기준', '검토 상태', '후속 검토'], risks.map(x => [x.name,
        finite(x.value) ? number(x.value) + ' ' + x.unit : dash, x.threshold,
        ({ review: '추가 검토', clear: '기준 미해당' })[x.state] || '판정 보류', x.procedure]));
    for (const [name, model] of [['Beneish M-Score', r.audit.beneish], ['Altman Z-Score', r.audit.altman]]) {
      if (!model) continue;
      const basis = model.variables
        ? model.variables.filter(x => finite(x.current)).length + '/8 변수 · 탐색 기준 ' + number(model.threshold)
        : '모형 구간 ' + model.thresholds.join(' / ') + ' · ' + text(model.current.zone);
      add(name, [model.model, basis, '수동 수정 ' + model.manual.length + '건 · 근거 ' + text(model.notes),
        model.limitation], ['변수', '전기', '당기', '계수', '근거'],
        [[name, number(model.prior.score), number(model.current.score), dash, '학술 선별 지표'],
          ...(model.variables || model.rows).map(x => [x.name || x.variable, number(x.prior), number(x.current),
            number(x.coefficient ?? x.weight), x.formula || [x.currentReason, x.priorReason].filter(Boolean).join(' · ')])]);
    }
    const groups = sample || live ? window.fi74Shell.reportBenchmarks() : [];
    if (!groups.length) add('Peer / Industry 비교', ['동일 공시 기준의 피어·업종 분석 없음 · 기준 불일치 자료는 제외합니다.']);
    for (const g of groups) {
      const b = g.basis;
      add('Peer / Industry · ' + g.title, [
        sample ? '가상 비교집단 별도 예시 · 분석 기업의 실측 비교가 아닙니다.' : '사용자 선정 비교집단 · 업종 전체를 대표하지 않습니다.',
        [g.targetName, b.period, b.fs, b.currency, b.standard, g.origin].join(' · '),
        '포함 ' + b.sampleCount + ' / ' + b.totalCount,
        ...b.excluded.map(x => text(x.name) + ' 제외 · ' + (x.reasons || []).join(', '))],
        ['지표', '기준 기업', '중앙값', '유효 수', '산식'], g.rows);
      add('비교집단 출처', g.sources.flatMap(row => {
        const url = rpLink(row[2]);
        return [asRow(row).join(' · '), ...(url ? [url] : [])];
      }));
    }
    add('해석 범위와 출처', [disclaimer, ...r.limitations.filter(x => !x.startsWith('동일 기준의 비교기업') &&
      !x.startsWith('동일 기업·연도') && !x.startsWith('기업가치평가 결과'))]);
    return { title: m.name + ' · 종합 재무분석 보고서', meta: [
      'FINANCIAL INTELLIGENCE · V75.0', '기업코드 ' + text(m.code) + ' · ' + m.year + '년 · ' +
        (m.fs === 'CFS' ? '연결' : '별도') + ' (' + m.fs + ') · ' + m.currency,
      '출처 ' + text(m.source) + ' · 접수번호 ' + text(m.receipt), ...(m.url ? [m.url] : []),
      '기준일 ' + text(info.asOf || data.find(x => x.sj_div === 'BS')?.thstrm_dt) + ' · ' + origin], blocks };
  }

  function put(parent, tag, content, cls) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (content != null) n.textContent = content;
    parent.append(n);
    return n;
  }

  function draw(report) {
    const article = document.createElement('article');
    article.className = 'fi747-paper';
    put(article, 'h2', report.title);
    function paragraph(parent, line) {
      const p = put(parent, 'p');
      if (/^https:\/\/dart\.fss\.or\.kr\/dsaf001\/main\.do\?rcpNo=\d{14}$/.test(line)) {
        const link = put(p, 'a', line);
        link.href = line;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      } else p.textContent = line;
    }
    report.meta.forEach(line => paragraph(article, line));
    report.blocks.forEach((b, i) => {
      const section = put(article, 'section');
      put(section, 'h3', String(i + 1).padStart(2, '0') + '   ' + b.title);
      b.lines.forEach(line => paragraph(section, line));
      if (b.chart.length) {
        const fig = put(section, 'figure');
        fig.setAttribute('aria-label', b.title);
        const max = Math.max(...b.chart.filter(x => finite(x.value)).map(x => Math.abs(x.value)));
        for (const x of b.chart) {
          const row = put(fig, 'div');
          put(row, 'span', x.name);
          const track = put(row, 'span', null, 'fi747-axis');
          if (finite(x.value) && max) {
            const bar = put(track, 'i');
            bar.style.width = Math.abs(x.value) / max * 50 + '%';
            bar.style[x.value < 0 ? 'right' : 'left'] = '50%';
          }
          put(row, 'strong', x.label);
        }
      }
      if (!b.rows.length) return;
      const wrap = put(section, 'div', null, 'fi747-scroll');
      wrap.tabIndex = 0;
      const table = put(wrap, 'table');
      table.setAttribute('aria-label', b.title);
      const head = table.createTHead().insertRow();
      b.heads.forEach(x => { put(head, 'th', x).scope = 'col'; });
      const body = table.createTBody();
      b.rows.forEach(values => {
        const row = body.insertRow();
        values.forEach((x, j) => {
          if (j) put(row, 'td', x);
          else put(row, 'th', x).scope = 'row';
        });
      });
    });
    put(article, 'footer', 'SHA-256 · ' + report.sha256);
    return article;
  }

  function markdown(report) {
    const escape = x => String(x).replace(/[\r\n]+/g, ' ').replace(/&/g, '&amp;')
      .replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\\|*_\x60[\]~#!]/g, '\\$&');
    const row = cells => '| ' + cells.map(escape).join(' | ') + ' |';
    const out = ['# ' + escape(report.title), '', ...report.meta.map(x => '- ' + escape(x))];
    report.blocks.forEach((b, i) => {
      out.push('', '## ' + String(i + 1).padStart(2, '0') + '   ' + escape(b.title), '',
        ...b.lines.map(x => '- ' + escape(x)));
      if (b.rows.length) out.push('', row(b.heads), row(b.heads.map(() => '---')), ...b.rows.map(row));
    });
    return out.concat('', 'SHA-256 · ' + report.sha256, '').join('\n');
  }

  const panel = el('reportPanel');
  const desk = document.createElement('section');
  desk.id = 'fi747Desk';
  const tools = put(desk, 'div', null, 'fi747-tools');
  put(tools, 'h3', '재무분석 보고서');
  const button = (id, label) => {
    const b = put(tools, 'button', label);
    b.type = 'button';
    b.id = id;
    return b;
  };
  const build = button('fi747Build', '보고서 작성');
  const print = button('fi747Print', 'PDF 저장 · 인쇄');
  const save = button('fi747Markdown', 'Markdown 저장');
  const status = put(desk, 'small');
  status.setAttribute('role', 'status');
  const preview = put(desk, 'div');
  document.querySelector('[data-target="report"]').addEventListener('click', () => panel.prepend(desk), { once:true });
  let snapshot, signature, revision = 0, building = false;

  function clear(message = '현재 재무제표와 분석 결과로 보고서를 작성하세요.') {
    revision++;
    building = false;
    signature = snapshot = null;
    print.disabled = save.disabled = true;
    preview.replaceChildren();
    status.textContent = message;
  }
  clear();
  function invalidate() {
    if (!snapshot && !building) return;
    clear('자료 또는 가정이 바뀌었습니다. 보고서를 다시 작성하세요.');
  }
  for (const event of ['fi-company-changed', 'fi746-peer-render', 'fi746-industry-render', 'storage']) {
    window.addEventListener(event, invalidate);
  }
  document.addEventListener('input', e => {
    if (e.target.closest('#valInputs,#auditRisk,#peerPanel,#year,#fs')) invalidate();
  });
  function current() {
    if (!snapshot) return false;
    try {
      if (signature === JSON.stringify(collect())) return true;
    } catch { /* The active filing is no longer available. */ }
    invalidate();
    return false;
  }
  document.querySelector('[data-target="report"]')?.addEventListener('click', current);
  build.onclick = async () => {
    clear('보고서를 준비하고 있습니다.');
    building = true;
    const request = revision;
    try {
      const model = collect();
      const key = JSON.stringify(model);
      model.meta.push('생성 시각 ' + new Date().toISOString());
      const hash = await window.fi68Report.computeReportHash(model);
      if (request !== revision) return;
      if (!hash) throw Error('SHA-256을 사용할 수 있는 보안 연결이 필요합니다.');
      signature = key;
      snapshot = { ...model, sha256: hash };
      if (!current()) return;
      preview.replaceChildren(draw(snapshot));
      print.disabled = save.disabled = false;
      status.textContent = '동일한 보고서를 PDF와 Markdown으로 저장할 수 있습니다.';
    } catch (error) {
      if (request === revision) clear(error.message);
    } finally {
      if (request === revision) building = false;
    }
  };
  save.onclick = () => {
    if (current()) reportSave('FI-V75.0-' + info.year + '.md', markdown(snapshot), 'text/markdown;charset=utf-8');
  };
  print.onclick = () => {
    if (!current()) return;
    const tab = window.open('', '_blank');
    if (!tab) { status.textContent = '인쇄 창 팝업을 허용하세요.'; return; }
    tab.opener = null;
    const doc = tab.document;
    doc.documentElement.lang = 'ko';
    doc.title = snapshot.title;
    const style = doc.createElement('style');
    try {
      style.textContent = Array.from(el('fi747Style').sheet.cssRules, rule => rule.cssText).join('\n');
    } catch {
      doc.body.textContent = '인쇄 스타일을 불러오지 못했습니다.';
      return;
    }
    doc.body.append(draw(snapshot));
    doc.head.append(style);
    tab.focus();
    tab.requestAnimationFrame(() => tab.print());
  };
})();
