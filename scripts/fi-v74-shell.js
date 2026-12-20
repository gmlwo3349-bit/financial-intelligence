/* ==========================================================================
   FINANCIAL INTELLIGENCE V74.5 — Ink Ledger Application Shell & Overview
   Presentation & interaction shell only.
   Preserves all engines, DOM IDs, 14 routes, 25 research tabs, 214 buttons,
   auth, storage keys, Supabase sync, and V73 BUILD_LOCK (0 external calls).
   ========================================================================== */
(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const setText = (el, value) => {
    if (el && el.textContent !== value) el.textContent = value;
  };
  const setAttr = (el, key, value) => {
    if (el && el.getAttribute(key) !== value) el.setAttribute(key, value);
  };
  const setHidden = (el, value) => {
    if (el && el.hidden !== value) el.hidden = value;
  };
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const createSvg = (tag, attrs = {}) => {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  };

  // Telemetry & Session Caches (in-memory only — zero new localStorage keys)
  const stats = {
    cacheHits: 0,
    cacheMisses: 0,
    partialUpdates: 0,
    chartReuses: 0,
    lazySkips: 0,
    drillDowns: 0,
    returns: 0,
    themeSwitches: 0,
    lastClickMs: 0,
    lastTabMs: 0,
  };
  const sessionCache = new Map();
  let cachedView = null;
  let viewEpoch = 0;
  const accountScope = () => window.fi13Account?.() ?? null;
  let visibleScope = accountScope();

  function activePage() {
    return document.querySelector('.sidebar .nav-item[aria-current="page"]')?.dataset.target || 'overview';
  }

  function clickNav(target) {
    const t0 = performance.now();
    document.querySelector(`.sidebar .nav-item[data-target="${target}"]`)?.click();
    stats.lastTabMs = Math.round((performance.now() - t0) * 100) / 100;
  }

  // --------------------------------------------------------------------------
  // 1. Unified 20px Linear SVG Icons (stroke-width: 1.75)
  // --------------------------------------------------------------------------
  const ICON_PATHS = {
    overview: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    statements: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
    common: '<path d="M4 6h16M4 12h10M4 18h14"/>',
    trend: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 6-7"/>',
    quarter: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    compare: '<path d="M4 20V10h5v10M15 20V4h5v16M2 20h20"/>',
    peers: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    deep: '<circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4.5 4.5M8.5 11h5M11 8.5v5"/>',
    auditRisk: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    fdd: '<path d="m12 2 9 5-9 5-9-5 9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
    market: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
    valuation: '<path d="M6 20V14M12 20V8M18 20V4M3 20h18"/>',
    report: '<path d="M6 3h9l5 5v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M8 13h8M8 17h5"/>',
    research: '<path d="M3 7h7l2 2h9v11H3z"/><path d="M3 7V4h7l2 3"/>',
    library: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    chevRight: '<path d="m9 18 6-6-6-6"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><rect x="14" y="14" width="7" height="7" rx="1.2"/>',
  };

  function iconMarkup(name, size = 20) {
    const inner = ICON_PATHS[name] || ICON_PATHS.statements;
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  }

  function enhanceNavIcons() {
    document.querySelectorAll('.sidebar .nav-item[data-target]').forEach((btn) => {
      const target = btn.dataset.target;
      const existing = btn.querySelector('svg');
      const wrap = document.createElement('span');
      wrap.innerHTML = iconMarkup(target, 20);
      const nextSvg = wrap.firstElementChild;
      if (existing) existing.replaceWith(nextSvg);
      else btn.prepend(nextSvg);
    });
  }

  // --------------------------------------------------------------------------
  // 2. Light / Dark Theme Manager (In-Memory State — Zero New localStorage Keys)
  // --------------------------------------------------------------------------
  let currentTheme = 'light';
  let themeMode = 'system';
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const themeBtn = document.createElement('button');
  themeBtn.type = 'button';
  themeBtn.id = 'fi74ThemeToggle';
  themeBtn.className = 'fi74-icon-btn';
  const themeName = { system: '시스템 테마', dark: '다크 모드', light: '라이트 모드' };
  const systemMode = () => systemTheme.matches ? 'dark' : 'light';
  const nextTheme = () => themeMode === 'system' ? (systemTheme.matches ? 'light' : 'dark')
    : themeMode === systemMode() ? 'system' : systemMode();

  function applyTheme(next) {
    themeMode = Object.hasOwn(themeName, next) ? next : 'system';
    const mode = themeMode === 'system' ? systemMode() : themeMode;
    currentTheme = mode;
    document.documentElement.dataset.fiTheme = mode;
    document.documentElement.dataset.fiThemeMode = themeMode;
    themeBtn.setAttribute('aria-pressed', String(mode === 'dark'));
    const label = `현재 ${themeName[themeMode]} · ${themeName[nextTheme()]}로 전환`;
    themeBtn.setAttribute('aria-label', label);
    themeBtn.title = label;
    themeBtn.innerHTML = iconMarkup(mode === 'dark' ? 'sun' : 'moon', 19);
  }
  themeBtn.addEventListener('click', () => {
    const t0 = performance.now();
    stats.themeSwitches++;
    applyTheme(nextTheme());
    stats.lastClickMs = Math.round((performance.now() - t0) * 100) / 100;
  });
  systemTheme.addEventListener('change', () => applyTheme(themeMode));
  applyTheme('system');

  // --------------------------------------------------------------------------
  // 3. Topbar, Sidebar Utilities, Financial DD Shortcut & Mobile Bottom Nav
  // --------------------------------------------------------------------------
  const topbar = document.querySelector('header.topbar');
  const cmdSearchBtn = byId('fi622CmdSearch');
  const cloudTopBtn = byId('fi622CloudBtn');
  const cloudPanel = byId('fiCloudPanel');
  const mainEl = document.querySelector('main');

  if (cmdSearchBtn) {
    const lbl = cmdSearchBtn.querySelector('.fi622-cmd-label');
    if (lbl) lbl.textContent = '기업 전환';
    const kbd = cmdSearchBtn.querySelector('kbd');
    if (kbd) kbd.textContent = 'Ctrl K';
  }

  if (topbar) {
    if (cloudTopBtn && cloudTopBtn.parentNode === topbar) {
      topbar.insertBefore(themeBtn, cloudTopBtn);
    } else {
      topbar.appendChild(themeBtn);
    }
  }

  // Avoid slow WebKit smooth scroll stalls when toggling cloud panel from topbar/sidebar
  function toggleCloudPanelFast() {
    if (!cloudPanel) return;
    const t0 = performance.now();
    cloudPanel.open = !cloudPanel.open;
    cloudTopBtn?.setAttribute('aria-expanded', String(cloudPanel.open));
    sidebarAccountBtn.setAttribute('aria-expanded', String(cloudPanel.open));
    if (cloudPanel.open) {
      const r = cloudPanel.getBoundingClientRect();
      if (r.top < 0 || r.top > window.innerHeight * 0.7) {
        cloudPanel.scrollIntoView({ behavior: 'auto', block: 'nearest' });
      }
    }
    stats.lastClickMs = Math.round((performance.now() - t0) * 100) / 100;
  }

  // Sidebar footer "계정·동기화" button (matches Ink Ledger PDF Page 1)
  const sidebarFoot = document.querySelector('.sidebar .sidebar-foot');
  const sidebarAccountBtn = document.createElement('button');
  sidebarAccountBtn.type = 'button';
  sidebarAccountBtn.id = 'fi74SidebarAccountBtn';
  sidebarAccountBtn.className = 'fi74-sidebar-account';
  sidebarAccountBtn.setAttribute('aria-controls', 'fiCloudPanel');
  sidebarAccountBtn.setAttribute('aria-expanded', String(Boolean(cloudPanel?.open)));
  sidebarAccountBtn.innerHTML = `<span class="fi74-acc-text">계정·동기화</span>${iconMarkup('chevRight', 16)}`;
  sidebarAccountBtn.addEventListener('click', () => {
    document.body.classList.remove('fi59-drawer-open');
    toggleCloudPanelFast();
  });
  if (sidebarFoot) {
    sidebarFoot.prepend(sidebarAccountBtn);
    const verSpan = sidebarFoot.querySelector(':scope > span:last-child');
    if (verSpan) verSpan.textContent = 'V74.5';
  }

  function syncCloudAlertIndicators() {
    const modeText = byId('fiCloudMode')?.textContent?.trim() || '';
    const statusText = byId('fiCloudStatus')?.textContent?.trim() || '';
    const conflictVisible = Boolean(byId('fiCloudConflict') && !byId('fiCloudConflict').hidden);
    const isAlert = conflictVisible || /충돌|오류|실패/.test(modeText + ' ' + statusText);
    const labelText = conflictVisible
      ? '동기화 충돌'
      : modeText || (statusText.includes('로컬') ? '미연결 · 로컬' : '계정·동기화');

    sidebarAccountBtn.classList.toggle('is-alert', isAlert);
    const accSpan = sidebarAccountBtn.querySelector('.fi74-acc-text');
    if (accSpan) accSpan.textContent = isAlert ? `계정·동기화 (${labelText})` : '계정·동기화';

    if (cloudTopBtn) {
      cloudTopBtn.classList.toggle('is-alert', isAlert);
    }
  }

  // Financial DD Shortcut (links existing deep / statements / auditRisk / report FINANCIAL_DD)
  const fddBar = document.createElement('section');
  fddBar.id = 'fi74FddBar';
  fddBar.className = 'fi74-fdd-bar fi74-motion-fade';
  fddBar.hidden = true;
  fddBar.setAttribute('aria-label', 'Financial DD 검토 바로가기');
  fddBar.innerHTML = `
    <div class="fi74-fdd-head">
      <strong>Financial DD · 공개자료 기반 실사 검토 경로</strong>
      <button type="button" id="fi74FddClose" aria-label="Financial DD 안내 닫기">닫기</button>
    </div>
    <div class="fi74-fdd-steps">
      <button type="button" data-fdd-step="deep">1. 이익의 질 · 현금전환</button>
      <button type="button" data-fdd-step="statements">2. 운전자본 · 부채 원자료</button>
      <button type="button" data-fdd-step="auditRisk">3. F·M·Z 검토 신호</button>
      <button type="button" class="primary" data-fdd-step="report">4. 재무실사 요약 선택</button>
    </div>
    <p class="fi74-fdd-note">공개정보 기반 학습·연구용입니다. 감사의견이나 실사 결론을 제공하지 않습니다. 보고서는 보고서 화면에서 직접 생성하세요.</p>
  `;

  const fddShortcutBtn = document.createElement('button');
  fddShortcutBtn.type = 'button';
  fddShortcutBtn.id = 'fi74FddShortcut';
  fddShortcutBtn.className = 'fi74-nav-shortcut';
  fddShortcutBtn.setAttribute('aria-pressed', 'false');
  fddShortcutBtn.innerHTML = `${iconMarkup('fdd', 20)}<span>Financial DD</span>`;

  const auditNavBtn = document.querySelector('.sidebar .nav-item[data-target="auditRisk"]');
  if (auditNavBtn) auditNavBtn.after(fddShortcutBtn);

  // V74.4 — presentation only. Use the same filtered records as the audit table.
  const auditDesk = byId('fi744Audit');
  const ddDesk = document.createElement('div');
  ddDesk.id = 'fi744Fdd';
  fddBar.querySelector('.fi74-fdd-steps').after(ddDesk);

  function node(tag, text, cls) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }

  function accountLine(label, entry, currency) {
    const line = node('div', null, 'fi744-account');
    const value = Number.isFinite(entry?.v) ? nf.format(entry.v) + ' ' + (currency || '통화 미확인') : '— 결측';
    line.append(node('span', label), node('strong', value),
      node('small', [entry?.n, entry?.id, entry?.method].filter(Boolean).join(' · ')));
    return line;
  }

  function drawAudit({rows, accounts, names, states, currency}) {
    auditDesk.replaceChildren();
    if (!rows.length) {
      auditDesk.append(node('p', '현재 필터에 해당하는 검토 항목이 없습니다.'));
      return;
    }
    const list = node('div', null, 'fi744-list');
    const panel = node('section', null, 'fi744-panel');
    panel.id = 'fi744Basis';
    panel.setAttribute('aria-live', 'polite');
    function select(row, button) {
      for (const item of list.children) item.setAttribute('aria-pressed', String(item === button));
      panel.replaceChildren(node('small', '검토 근거 · ' + states[row.state] + ' · ' + info.source),
        node('h3', row.name), node('strong', row.display + '  ·  기준 ' + row.threshold),
        node('p', row.assertion), node('p', row.formula, 'fi744-formula'));
      for (const key of row.keys) {
        const group = node('details');
        group.append(node('summary', names[key] + ' · 원자료'));
        accounts[key].forEach((entry,i) => group.append(accountLine(['당기','전기','전전기'][i], entry, currency)));
        panel.append(group);
      }
      panel.append(node('p', row.why), node('small', '후속 검토 · ' + row.procedure));
    }
    for (const row of rows) {
      const button = node('button');
      button.type = 'button';
      button.dataset.state = row.state;
      button.setAttribute('aria-controls', panel.id);
      button.append(node('span', row.name), node('strong', row.display), node('small', states[row.state]));
      button.addEventListener('click', () => {
        select(row, button);
        if (matchMedia('(max-width:1023px)').matches) {
          panel.tabIndex = -1;
          panel.focus({preventScroll:true});
          panel.scrollIntoView({block:'start'});
        }
      });
      list.append(button);
    }
    const first = Math.max(0, rows.findIndex(row => row.state === 'review'));
    select(rows[first], list.children[first]);
    auditDesk.append(list, panel);
  }
  byId('arRows').addEventListener('fi744-audit', e => drawAudit(e.detail));

  function renderDD() {
    ddDesk.replaceChildren();
    if (fddBar.hidden || activePage() !== 'deep') return;
    if (!data.length || (company && (info.code !== company.code || String(info.year) !== byId('year').value || info.fs !== byId('fs').value))
        || data.some(r => !r.currency || (r.reprt_code && r.reprt_code !== '11011'))) {
      ddDesk.append(node('p', '조회 조건과 통화가 일치하는 연간 자료가 필요합니다.'));
      return;
    }
    const z = analyze(data);
    if (z.mixed) {
      ddDesk.append(node('p', '통화 혼재 · 분석 보류'));
      return;
    }
    const a = advanced(z);
    const cur = data[0].currency;
    const quality = node('section', null, 'fi744-panel');
    const capital = node('section', null, 'fi744-panel');
    quality.append(node('h3', '이익의 질 · 현금전환'), node('small', [info.name, info.year, info.source, cur, '원자료 기준'].join(' · ')));
    capital.append(node('h3', '운전자본 · 자금 조달'), node('small', '— 결측 또는 계산 보류 · 0은 실제 값'));
    const pairs = [['net','당기순이익'],['ocf','영업활동현금흐름'],['ca','유동자산'],['cl','유동부채']];
    for (const [idx,section] of [quality,capital].entries()) {
      const pair = pairs.slice(idx*2,idx*2+2);
      const max = Math.max(0,...pair.map(([k]) => Number.isFinite(z.a[k].v) ? Math.abs(z.a[k].v) : 0));
      for (const [k,label] of pair) {
        const value = z.a[k].v;
        const line = accountLine(label,z.a[k],cur);
        if (Number.isFinite(value)) {
          const track = node('div',null,'fi743Track');
          const bar = node('i');
          track.style.setProperty('--origin','50%');
          bar.style.width = (max ? Math.abs(value)/max*50 : 0) + '%';
          if (value < 0) {
            bar.style.right = '50%';
            bar.style.background = 'var(--fi74-chart-neg)';
          } else bar.style.left = '50%';
          track.append(bar);
          line.append(track);
        }
        section.append(line);
      }
    }
    for (const [key,label,unit,formula,keys] of advDefinitions) {
      if (!['conversion','accrual','nwc'].includes(key)) continue;
      const detail = node('details');
      detail.append(node('summary', label + ' · ' + advFmt(a[key],unit,cur)), node('p', formula,'fi744-formula'));
      keys.forEach(k => detail.append(accountLine(k === 'pa' ? '전기 자산총계' : labels[k], k === 'pa' ? z.pa : z.a[k], cur)));
      (key === 'nwc' ? capital : quality).append(detail);
    }
    const receipt = data.find(row => /^\d{14}$/.test(row.rcept_no || ''))?.rcept_no || '';
    const r = valResult && valBase?.valid && valBase.receipt === receipt && valBase.name === info.name && valBase.year === info.year &&
      valBase.fs === info.fs && valBase.currency === cur && valBase.source === info.source ? valResult : null;
    const ebitda = node('details');
    ebitda.append(node('summary', 'EBITDA · ' + vMoney(r?.ebitda) + ' (사용자 입력 기반)'),
      node('p','영업이익 + 감가상각비 · 가치평가 계산 결과','fi744-formula'),
      accountLine('영업이익',z.a.op,cur),node('p','입력 감가상각비 · ' + vMoney(r?.p.histda)));
    capital.append(ebitda, node('h4','순차입금 · 직접 산출 미구현'),
      node('p','이자부채 (평가 입력) · ' + vMoney(r?.p.debt)), accountLine('현금및현금성자산', z.a.cash, cur));
    ddDesk.append(quality, capital);
  }
  const ddWatch = new MutationObserver(() => { if (!fddBar.hidden) renderDD(); });
  ddWatch.observe(document.body, {attributes:true, attributeFilter:['data-fi74-page']});
  ddWatch.observe(fddBar, {attributes:true, attributeFilter:['hidden']});
  ddWatch.observe(byId('advCards'), {childList:true});
  ddWatch.observe(byId('valOutput'), {attributes:true, attributeFilter:['hidden']});

  function setFddBar(open) {
    fddBar.hidden = !open;
    fddShortcutBtn.setAttribute('aria-pressed', String(open));
  }

  fddShortcutBtn.addEventListener('click', () => {
    document.body.classList.remove('fi59-drawer-open');
    const willOpen = fddBar.hidden;
    setFddBar(willOpen);
    if (willOpen) {
      clickNav('deep');
      fddBar.querySelector('button[data-fdd-step="deep"]')?.focus();
    }
  });

  fddBar.addEventListener('click', (e) => {
    if (e.target.closest('#fi74FddClose')) {
      setFddBar(false);
      return;
    }
    const btn = e.target.closest('button[data-fdd-step]');
    if (!btn) return;
    const step = btn.dataset.fddStep;
    if (step === 'deep') {
      clickNav('deep');
    } else if (step === 'statements') {
      clickNav('statements');
      document.querySelector('#tabs button[data-tab="BS"]')?.click();
    } else if (step === 'auditRisk') {
      clickNav('auditRisk');
    } else if (step === 'report') {
      clickNav('report');
      // Select FINANCIAL_DD report type ONLY — never auto-click fi68GenBtn (FI_V74_AGY.md §5)
      requestAnimationFrame(() => {
        const sel = byId('fi68ReportType');
        if (sel) {
          sel.value = 'FINANCIAL_DD';
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          sel.focus();
        }
      });
    }
  });

  // Align Mobile Bottom Nav to Ink Ledger 5 tabs (개요 · 재무 · 가치평가 · 검토 · 전체)
  function enhanceMobileBottomNav() {
    const bottomNav = byId('fi59BottomNav');
    if (!bottomNav) return;
    const spec = [
      { key: 'overview', label: '개요', icon: 'overview', target: 'overview' },
      { key: 'statements', label: '재무', icon: 'statements', target: 'statements' },
      { key: 'valuation', label: '가치평가', icon: 'valuation', target: 'valuation' },
      { key: 'research', label: '검토', icon: 'auditRisk', target: 'auditRisk' },
      { key: 'menu', label: '전체', icon: 'grid', target: null },
    ];
    const btns = [...bottomNav.querySelectorAll('button')];
    btns.forEach((btn, idx) => {
      const s = spec[idx];
      if (!s) return;
      const span = btn.querySelector('span');
      if (span) span.textContent = s.label;
      btn.title = s.label;
      const oldSvg = btn.querySelector('svg');
      const tmp = document.createElement('span');
      tmp.innerHTML = iconMarkup(s.icon, 20);
      if (oldSvg) oldSvg.replaceWith(tmp.firstElementChild);
      if (idx === 3) {
        // Override click so '검토' separates Audit & Financial DD cleanly
        btn.addEventListener('click', (e) => {
          e.stopImmediatePropagation();
          document.body.classList.remove('fi59-drawer-open');
          clickNav('auditRisk');
          setFddBar(false);
        }, true);
      }
    });
  }

  // --------------------------------------------------------------------------
  // 4. Search Return-Focus & Escape Contract (FI_V74_AGY.md §2.1)
  // --------------------------------------------------------------------------
  const companyPanel = byId('companyPanel');
  const companyToggle = byId('companyToggle');
  let searchOpener = null;

  cmdSearchBtn?.addEventListener('click', () => {
    searchOpener = cmdSearchBtn;
  }, true);

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      if (!companyPanel?.contains(document.activeElement)) {
        searchOpener = document.activeElement;
      }
    } else if (e.key === 'Escape') {
      if (document.body.classList.contains('fi74-ev-drawer-open')) {
        e.preventDefault();
        closeEvidenceDrawer(true);
        return;
      }
      if (e.defaultPrevented) return;
      if (companyPanel && !companyPanel.hidden && companyPanel.contains(document.activeElement)) {
        const hasResults = (byId('results')?.querySelectorAll('button').length || 0) > 0;
        if (!hasResults && companyToggle) {
          e.preventDefault();
          companyToggle.click();
          if (searchOpener && typeof searchOpener.focus === 'function') {
            searchOpener.focus();
            searchOpener = null;
          }
        }
      }
    }
  });

  // --------------------------------------------------------------------------
  // 5. Return-to-Origin Navigation Bar (Drill-down round-trip & Focus Restore)
  // --------------------------------------------------------------------------
  const returnBar = document.createElement('div');
  returnBar.id = 'fi74ReturnBar';
  returnBar.className = 'fi74-return-bar fi74-motion-fade';
  returnBar.hidden = true;
  returnBar.setAttribute('role', 'region');
  returnBar.setAttribute('aria-label', '이전 분석 위치로 돌아가기');
  returnBar.innerHTML = `
    <span class="fi74-return-bar-info" id="fi74ReturnText"></span>
    <div class="fi74-return-bar-actions">
      <button type="button" class="primary" id="fi74ReturnBtn">기업 개요로 돌아가기</button>
      <button type="button" id="fi74ReturnDismiss" aria-label="돌아가기 막대 닫기">닫기</button>
    </div>
  `;

  let drillOrigin = null;

  function showReturnBar(origin) {
    drillOrigin = origin;
    const txt = byId('fi74ReturnText');
    if (txt) {
      txt.innerHTML = `<strong>${escapeHtml(origin.label)}</strong> 근거 확인 중 · ${escapeHtml(origin.companyName)} (${escapeHtml(origin.metaText)})${origin.noLink ? ' · 원자료 단일 행 미연결: 계정 매핑 및 검산을 확인하세요.' : ''}`;
    }
    returnBar.hidden = false;
  }

  function clearReturnBar() {
    drillOrigin = null;
    returnBar.hidden = true;
    document.querySelectorAll('#raw tr.fi74-raw-highlight').forEach((tr) => tr.classList.remove('fi74-raw-highlight'));
  }

  function returnToOrigin() {
    if (!drillOrigin) return;
    const orig = drillOrigin;
    stats.returns++;
    clearReturnBar();
    const filter = byId('filter');
    if (orig.rawFilter && filter && filter.value === '' && orig.view === fi74OverviewView) {
      filter.value = orig.rawFilter;
      filter.dispatchEvent(new Event('input', { bubbles: true }));
    }
    clickNav(orig.page || 'overview');
    requestAnimationFrame(() => {
      if (orig.page === 'overview' && orig.key) {
        selectOverviewItem(orig.key, { openDrawer: false, focusRow: true });
      }
      if (typeof orig.scrollY === 'number') {
        window.scrollTo({ top: orig.scrollY, behavior: 'auto' });
      }
      if (orig.focusSelector) {
        document.querySelector(orig.focusSelector)?.focus();
      }
    });
  }

  returnBar.addEventListener('click', (e) => {
    if (e.target.closest('#fi74ReturnBtn')) returnToOrigin();
    else if (e.target.closest('#fi74ReturnDismiss')) clearReturnBar();
  });

  if (mainEl) {
    const ctx = mainEl.querySelector('.company-context');
    if (ctx) {
      const cp = byId('companyPanel');
      (cp || ctx).after(returnBar, fddBar);
    } else {
      mainEl.prepend(returnBar, fddBar);
    }
  }

  // --------------------------------------------------------------------------
  // 6. Common Evidence Panel (Docked Desktop >=1280px, Drawer Tablet, Inline Mobile)
  // --------------------------------------------------------------------------
  const evBackdrop = document.createElement('div');
  evBackdrop.className = 'fi74-ev-backdrop';
  evBackdrop.id = 'fi74EvBackdrop';
  document.body.appendChild(evBackdrop);

  const evPanel = document.createElement('aside');
  evPanel.id = 'fi74EvidencePanel';
  evPanel.className = 'fi74-evidence-panel';
  evPanel.setAttribute('aria-label', '계정 근거');
  evPanel.innerHTML = `
    <div class="fi74-ev-head">
      <span class="fi74-ev-kicker" id="fi74EvKicker">계정 근거</span>
      <button type="button" class="fi74-ev-close" id="fi74EvClose" aria-label="근거 패널 닫기">${iconMarkup('close', 18)}</button>
    </div>
    <div>
      <h3 class="fi74-ev-title" id="fi74EvTitle">—</h3>
      <p class="fi74-ev-sub" id="fi74EvSub">—</p>
    </div>
    <div class="fi74-ev-figure-box">
      <span class="fi74-ev-raw-amount" id="fi74EvAmount">—</span>
      <p class="fi74-ev-source-line" id="fi74EvSource">—</p>
    </div>
    <dl class="fi74-ev-facts" id="fi74EvFacts"></dl>
    <button type="button" class="primary fi74-ev-cta" id="fi74EvidencePrimaryBtn">원자료 보기</button>
    <div class="fi74-ev-links" id="fi74EvLinks">
      <button type="button" class="fi74-drill-link" data-ev-drill="audit">
        <span>계정 매핑 및 검산</span>${iconMarkup('chevRight', 16)}
      </button>
      <button type="button" class="fi74-drill-link" data-ev-drill="trend">
        <span>증감 분석</span>${iconMarkup('chevRight', 16)}
      </button>
      <button type="button" class="fi74-drill-link" data-ev-drill="valuation">
        <span>가치평가 기준 금액</span>${iconMarkup('chevRight', 16)}
      </button>
    </div>
  `;

  let evOpener = null;
  let currentEvidence = null;
  let evidenceDismissed = false;
  const evidenceDock = matchMedia('(min-width: 1280px)');
  const background = [];
  const drawerOn = () => document.body.classList.contains('fi74-ev-drawer-open');

  function syncEvidenceVisibility() {
    const docked = evidenceDock.matches && activePage() === 'overview';
    const show = !!currentEvidence && !evidenceDismissed && (docked || drawerOn());
    setHidden(evPanel, !show);
    if (evPanel.inert === show) evPanel.inert = !show;
    byId('fi74OverviewWorkspace')?.classList.toggle('fi74-evidence-docked', show && docked && !drawerOn());
    const inline = byId('fi74MobileEvidenceInline');
    setHidden(inline, !currentEvidence || evidenceDismissed);
  }

  function openEvidenceDrawer(opener) {
    if (!currentEvidence || drawerOn()) return;
    evOpener = opener || document.activeElement;
    evidenceDismissed = false;
    document.body.classList.add('fi74-ev-drawer-open');
    evPanel.setAttribute('role', 'dialog');
    evPanel.setAttribute('aria-modal', 'true');
    syncEvidenceVisibility();
    for (let node = evPanel; node && node !== document.body; node = node.parentElement) {
      for (const sibling of node.parentElement?.children ?? []) {
        if (sibling === node || sibling === evBackdrop || !(sibling instanceof HTMLElement) || sibling.inert) continue;
        background.push(sibling);
        sibling.inert = true;
      }
    }
    byId('fi74EvClose')?.focus();
  }

  function closeEvidenceDrawer(restoreFocus = false) {
    if (!drawerOn()) return;
    const opener = evOpener;
    evOpener = null;
    document.body.classList.remove('fi74-ev-drawer-open');
    evPanel.removeAttribute('role');
    evPanel.removeAttribute('aria-modal');
    for (const el of background.splice(0)) el.inert = false;
    syncEvidenceVisibility();
    if (restoreFocus && opener?.isConnected) opener.focus();
  }

  function dismissEvidence() {
    if (drawerOn()) return closeEvidenceDrawer(true);
    const row = currentEvidence?.focusSelector;
    evidenceDismissed = true;
    syncEvidenceVisibility();
    if (row) document.querySelector(row)?.focus();
  }

  evidenceDock.addEventListener('change', () => {
    if (drawerOn()) closeEvidenceDrawer(true);
    syncEvidenceVisibility();
  });
  evPanel.addEventListener('keydown', (e) => {
    if (!drawerOn() || e.key !== 'Tab') return;
    const items = [...evPanel.querySelectorAll('button:not([disabled]):not([hidden])')].filter(x => x.getClientRects().length);
    if (!items.length) return;
    if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items.at(-1).focus(); }
    if (!e.shiftKey && document.activeElement === items.at(-1)) { e.preventDefault(); items[0].focus(); }
  });
  evBackdrop.addEventListener('click', () => closeEvidenceDrawer(true));
  byId('fi74EvClose')?.addEventListener('click', dismissEvidence);

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function drillToRawStatement(ev) {
    if (!ev?.rawRef) return drillToTarget(ev?.key?.startsWith('ratio:') ? 'ratios' : 'audit', ev);
    stats.drillDowns++;
    const ref = ev.rawRef;
    const view = fi74OverviewView;
    const origin = {
      page: activePage(), key: ev.key, label: ev.title,
      companyName: byId('title')?.textContent?.trim() || '',
      metaText: byId('meta')?.textContent?.trim() || '',
      scrollY: window.scrollY, focusSelector: ev.focusSelector || null, view,
    };
    closeEvidenceDrawer(false);
    clickNav('statements');
    requestAnimationFrame(() => {
      // A new filing may arrive before navigation has painted.
      if (!view || view !== fi74OverviewView || ev.snapshot !== getCachedOverviewSnapshot().sig || activePage() !== 'statements') return;
      const tabBtn = [...document.querySelectorAll('#tabs button[data-tab]')].find(btn => btn.dataset.tab === ref.div);
      const candidates = view.data.filter(r => r.sj_div === ref.div);
      const sameName = x => String(x ?? '').replace(/\s+/g, '') === String(ref.name).replace(/\s+/g, '');
      const matches = candidates.flatMap((r, index) => {
        const identity = ref.method.startsWith('표준 계정 ID') ? r.account_id === ref.id && sameName(r.account_nm)
          : sameName(r.account_nm) && r.account_id === ref.id;
        return identity && (!r.account_detail || r.account_detail === '-') && r.currency === ref.currency &&
          num(r.thstrm_amount) === ref.amount ? [index] : [];
      });
      if (tabBtn && matches.length === 1) {
        tabBtn.click();
        const filter = byId('filter');
        if (filter?.value) {
          origin.rawFilter = filter.value;
          filter.value = '';
          filter.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const uiRows = [...document.querySelectorAll('#raw tbody tr')];
        const row = uiRows.length === candidates.length ? uiRows[matches[0]] : null;
        if (row && sameName(row.cells[0]?.textContent)) {
          row.classList.add('fi74-raw-highlight');
          row.scrollIntoView({ behavior: 'auto', block: 'center' });
        } else origin.noLink = true;
      } else origin.noLink = true;
      if (origin.noLink) byId('audit')?.scrollIntoView({ block: 'start' });
      showReturnBar(origin);
      byId('fi74ReturnBtn')?.focus();
    });
  }

  function drillToTarget(kind, ev) {
    if (!ev) return;
    stats.drillDowns++;
    const origin = {
      page: activePage(),
      key: ev.key,
      label: ev.title,
      companyName: byId('title')?.textContent?.trim() || '',
      metaText: byId('meta')?.textContent?.trim() || '',
      scrollY: window.scrollY,
      focusSelector: ev.focusSelector || null,
    };
    const revision = fi74OverviewView;
    const scope = accountScope();
    closeEvidenceDrawer(false);
    if (kind === 'audit' || kind === 'ratios') {
      clickNav('statements');
      requestAnimationFrame(() => {
        if (revision !== fi74OverviewView || scope !== accountScope()) return;
        const auditBox = byId(kind === 'ratios' ? 'details' : 'audit');
        auditBox?.scrollIntoView({ behavior: 'auto', block: 'start' });
        showReturnBar(origin);
        byId('fi74ReturnBtn')?.focus();
      });
    } else if (kind === 'trend') {
      clickNav('trend');
      requestAnimationFrame(() => {
        if (revision !== fi74OverviewView || scope !== accountScope()) return;
        showReturnBar(origin);
        byId('fi74ReturnBtn')?.focus();
      });
    } else if (kind === 'valuation') {
      clickNav('valuation');
      requestAnimationFrame(() => {
        if (revision !== fi74OverviewView || scope !== accountScope()) return;
        showReturnBar(origin);
        byId('fi74ReturnBtn')?.focus();
      });
    }
  }

  evPanel.querySelector('#fi74EvidencePrimaryBtn')?.addEventListener('click', () => drillToRawStatement(currentEvidence));
  evPanel.querySelector('#fi74EvLinks')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-ev-drill]');
    if (btn) drillToTarget(btn.dataset.evDrill, currentEvidence);
  });

  // Partial-update Evidence Panel text nodes (zero full innerHTML teardown)
  function renderEvidencePanel(ev) {
    if (!ev) return;
    currentEvidence = ev;
    syncEvidenceVisibility();
    stats.partialUpdates++;

    setText(byId('fi74EvKicker'), ev.kicker || '계정 근거');
    setText(byId('fi74EvTitle'), ev.title || '—');
    setText(byId('fi74EvSub'), ev.subtitle || '—');
    setText(byId('fi74EvAmount'), ev.rawAmount || '—');
    setText(byId('fi74EvSource'), ev.sourceLine || '—');

    const factsEl = byId('fi74EvFacts');
    const facts = (ev.facts || []).filter(([, value]) => value);
    facts.forEach(([label, value], i) => {
      let row = factsEl.children[i];
      if (!row) {
        row = document.createElement('div');
        row.className = 'fi74-ev-fact-row';
        row.append(document.createElement('dt'), document.createElement('dd'));
        factsEl.appendChild(row);
      }
      setText(row.firstElementChild, label);
      setText(row.lastElementChild, value);
    });
    while (factsEl.children.length > facts.length) factsEl.lastElementChild.remove();

    const ctaBtn = byId('fi74EvidencePrimaryBtn');
    if (ctaBtn) {
      setText(ctaBtn, ev.rawRef ? '원자료 보기' : ev.primaryLabel === '계산 근거 보기' ? '계산 근거 보기' : '계정 매핑 확인');
    }

    // Mirror to Mobile inline card immediately (partial update)
    const mobTitle = byId('fi74MobEvTitle');
    const mobRaw = byId('fi74MobEvRaw');
    setText(mobTitle, ev.title || '—');
    const mobBtn = byId('fi74MobEvRawBtn');
    if (ctaBtn) setText(mobBtn, ctaBtn.textContent);
    if (mobRaw) {
      setText(mobRaw, `${ev.statementName || '공시 원자료'} · ${ev.rawAmount || '—'}${ev.currency ? ' ' + ev.currency : ''}`);
    }
  }

  // --------------------------------------------------------------------------
  // 7. Data Snapshot Reader with Session Cache (Read-Only from Existing FI Engine)
  // --------------------------------------------------------------------------
  const SJ_LABELS = { BS: '재무상태표', IS: '손익계산서', CIS: '포괄손익계산서', CF: '현금흐름표', SCE: '자본변동표' };
  const OV_KEYS = ['rev', 'op', 'net', 'ocf'];
  const OV_NAMES = { rev: '매출액', op: '영업이익', net: '당기순이익', ocf: '영업현금흐름' };
  const BS_KEYS = ['assets', 'liab', 'equity', 'ca', 'cl'];
  const BS_NAMES = { assets: '자산총계', liab: '부채총계', equity: '자본총계', ca: '유동자산', cl: '유동부채' };

  function getCachedOverviewSnapshot() {
    const active = typeof fi74OverviewView !== 'undefined' ? fi74OverviewView : null;
    const view = active?.account === accountScope() || active?.info.source === '가상 데이터' ? active : null;
    if (view === cachedView && sessionCache.size) {
      stats.cacheHits++;
      return sessionCache.get('current');
    }
    sessionCache.clear();
    cachedView = view;
    stats.cacheMisses++;
    const sig = ++viewEpoch;
    const valid = (v) => typeof v === 'number' && Number.isFinite(v);
    const nf = new Intl.NumberFormat('ko-KR');
    const inf = view?.info ?? {};
    const z = view?.z ?? null;
    const cur = inf.currency || '';
    const usable = Boolean(z && !z.mixed && cur);
    const scale = cur === 'KRW' ? 1e8 : 1;
    const unit = cur === 'KRW' ? '억원' : cur || '통화 미확인';
    const rawUnitLabel = cur === 'KRW' ? '원 단위 (KRW)' : cur || '통화 미확인';
    const yearNum = Number(inf.year);
    const yearOk = Number.isInteger(yearNum) && yearNum >= 1900;
    const currYearLabel = yearOk ? String(yearNum) : '당기';
    const prevYearLabel = yearOk ? String(yearNum - 1) : '전기';
    const sourceText = inf.source || byId('source')?.textContent?.trim() || '미확인';
    const isSample = sourceText.includes('가상');

    const fmtScaled = (x) => valid(x) ? ovAmountFormat.format(x / scale) : '—';
    const fmtRaw = (x) => valid(x) ? nf.format(x) : '—';
    const fmtSigned = (v, d = 2) => ovSigned(v, d);

    // The parent view already validated currency, filing scope and periods.
    const seriesByKey = Object.fromEntries(OV_KEYS.map(k => [k, (view?.rows ?? []).map(
      r => ({ year: r.year, val: valid(r.vals[k]) ? r.vals[k] : null })
    )]));
    const direct = (r) => usable && valid(r.v) && r.n && !r.method?.includes('중복')
      ? { id: r.id, name: r.n, amount: r.v, div: r.div, currency: cur, method: r.method } : null;
    const period = `${currYearLabel}${yearOk ? '년' : ''} · ${inf.fs === 'CFS' ? '연결' : inf.fs === 'OFS' ? '별도' : '구분 미확인'}`;
    const addBasis = facts => facts.push(['기간·구분', period]);

    const kpis = OV_KEYS.map((k) => {
      const rec = z?.a?.[k] || { v: null, n: '미확인', id: '', div: k === 'ocf' ? 'CF' : 'IS', method: '계정 없음' };
      const prevRec = view?.priorRecord(k) ?? { v: null };
      const currVal = usable ? rec.v : null;
      const prevVal = usable ? prevRec.v : null;
      const delta = valid(currVal) && valid(prevVal) ? currVal - prevVal : null;
      const pct = valid(delta) && prevVal > 0 ? (delta / prevVal) * 100 : null;
      let deltaText = '—';
      let tone = 'flat';
      if (valid(pct)) {
        deltaText = `${fmtSigned(pct, 2)}%`;
        tone = pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat';
      } else if (valid(delta)) {
        const prefix = prevVal < 0 && currVal > 0 ? '흑자전환 ' : prevVal === 0 ? '전기 0 · ' : '전기 음수 · ';
        deltaText = `${prefix}${fmtSigned(delta / scale, 1)}${unit}`;
        tone = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
      }

      const sjLabel = SJ_LABELS[rec.div] || rec.div || '재무제표';
      const facts = [];
      addBasis(facts);
      if (rec.id) facts.push(['표준 계정 ID', rec.id]);
      if (rec.method && rec.method !== '계정 없음') facts.push(['매핑 방식', rec.method]);
      if (valid(prevVal)) facts.push([`${prevYearLabel}년 원자료`, `${fmtRaw(prevVal)} ${cur}`.trim()]);
      if (deltaText !== '—') facts.push(['전년 대비 변동', deltaText]);
      if (!valid(currVal)) facts.push(['누락 사유', rec.n || '공시 원자료 미확인']);

      return {
        key: k,
        title: OV_NAMES[k],
        accountName: rec.n && rec.n !== '미확인' ? rec.n : OV_NAMES[k],
        sjDiv: rec.div || (k === 'ocf' ? 'CF' : 'IS'),
        statementName: sjLabel,
        prevDisplay: fmtScaled(prevVal),
        currDisplay: fmtScaled(currVal),
        deltaText,
        tone,
        series: seriesByKey[k],
        evidence: {
          key: k,
          kicker: '계정 근거',
          title: OV_NAMES[k],
          accountName: rec.n && rec.n !== '미확인' ? rec.n : OV_NAMES[k],
          sjDiv: rec.div || (k === 'ocf' ? 'CF' : 'IS'),
          statementName: sjLabel,
          subtitle: `${sjLabel} / ${rawUnitLabel}`,
          rawRef: direct(rec),
          snapshot: sig,
          rawAmount: fmtRaw(currVal),
          currency: cur,
          sourceLine: `${cur || '통화 미확인'} · ${sourceText}`,
          facts,
          primaryLabel: '원자료 보기',
          focusSelector: `#fi74OvLedgerBody tr[data-fi74-kpi-row="${k}"] button`,
        },
      };
    });

    // Balance sheet items for Structure drill-down
    const bsItems = {};
    for (const k of BS_KEYS) {
      const rec = z?.a?.[k] || { v: null, n: '미확인', id: '', div: 'BS', method: '계정 없음' };
      const prevRec = view?.priorRecord(k) ?? { v: null };
      const currVal = usable ? rec.v : null;
      const prevVal = usable ? prevRec.v : null;
      const facts = [];
      addBasis(facts);
      if (rec.id) facts.push(['표준 계정 ID', rec.id]);
      if (rec.method && rec.method !== '계정 없음') facts.push(['매핑 방식', rec.method]);
      if (valid(currVal)) facts.push(['요약 환산액', `${fmtScaled(currVal)}${unit}`]);
      if (valid(prevVal)) facts.push([`${prevYearLabel}년 원자료`, `${fmtRaw(prevVal)} ${cur}`.trim()]);
      if (!valid(currVal)) facts.push(['누락 사유', rec.n || '공시 원자료 미확인']);
      bsItems[k] = {
        key: `bs:${k}`,
        kicker: '계정 매핑',
        title: BS_NAMES[k],
        accountName: rec.n && rec.n !== '미확인' ? rec.n : BS_NAMES[k],
        sjDiv: 'BS',
        statementName: '재무상태표',
        subtitle: `재무상태표 / ${rawUnitLabel}`,
        rawRef: direct(rec),
        snapshot: sig,
        rawAmount: fmtRaw(currVal),
        currency: cur,
        sourceLine: `${cur || '통화 미확인'} · ${sourceText}`,
        facts,
        primaryLabel: '원자료 보기',
        focusSelector: `#ovStructure tr[data-fi74-evidence-row="bs:${k}"] button`,
      };
    }

    // Capital structure summary
    const asset = usable ? (z.a.assets?.v ?? null) : null;
    const liab = usable ? (z.a.liab?.v ?? null) : null;
    const equity = usable ? (z.a.equity?.v ?? null) : null;
    const structOk = [asset, liab, equity].every(valid);
    const balanced = structOk && Math.abs(asset - liab - equity) <= 1;
    const structureSummary = {
      bridge: balanced && asset > 0 && liab >= 0 && equity >= 0 && liab <= asset ? [
        ['assets', 0, 100, fmtScaled(asset)],
        ['liab', equity / asset * 100, liab / asset * 100, fmtScaled(liab)],
        ['equity', 0, equity / asset * 100, fmtScaled(equity)]
      ] : null,
      warning: !structOk ? '계정 결측' : !balanced ? '자산과 부채·자본 합계 불일치' : '표시 범위 밖의 자산·부채·자본',
      totalLabel: valid(asset) ? `총자산 ${fmtScaled(asset)}${unit}` : '총자산 —',
      liabLabel: valid(liab) && balanced && asset > 0 ? `부채 ${fmtScaled(liab)}${unit} · ${(liab / asset * 100).toFixed(1)}%` : null,
      equityLabel: valid(equity) && balanced && asset > 0 ? `자본 ${fmtScaled(equity)}${unit} · ${(equity / asset * 100).toFixed(1)}%` : null,
    };

    // Ratios evidence
    const ratios = (z?.metrics || []).map((m, idx) => {
      const val = usable && valid(m[1]) ? `${m[1].toFixed(2)}%` : '—';
      const usedFacts = [
        ['산식', m[2]],
        ...m[3].map((k) => [z.a[k]?.n || k, `${fmtRaw(z.a[k]?.v ?? null)} ${cur}`.trim()]),
      ];
      if (m[4]) usedFacts.push(['비교 기준', `${m[4]}${usable ? ' ' + cur : ''}`]);
      if (!usable || !valid(m[1])) usedFacts.push(['미표시 사유', '계정·비교금액 또는 분모 조건을 확인하세요.']);
      return {
        key: `ratio:${idx}`,
        kicker: '비율 근거',
        title: m[0],
        accountName: z.a[m[3][0]]?.n || m[0],
        sjDiv: z.a[m[3][0]]?.div || 'IS',
        statementName: '계산 근거',
        snapshot: sig,
        subtitle: `${m[2]} · ${period} · %`,
        rawAmount: val,
        currency: '',
        sourceLine: `${sourceText} · 공시 원자료 기반 산출`,
        facts: usedFacts,
        primaryLabel: '계산 근거 보기',
        focusSelector: `#ovRatios tr[data-fi74-evidence-row="ratio:${idx}"] button`,
      };
    });

    const snap = {
      sig,
      companyName: inf.name || byId('title')?.textContent?.trim() || '',
      currYearLabel,
      prevYearLabel,
      unit,
      cur,
      sourceText,
      isSample,
      verifiedSource: inf.source === 'Open DART 실데이터' || inf.sourceSystem === 'SEC_EDGAR',
      kpis,
      bsItems,
      structureSummary,
      ratios,
    };

    sessionCache.set('current', snap);
    return snap;
  }

  // --------------------------------------------------------------------------
  // 8. Chart Reuse Pool — Inline Sparklines (Zero Imputation, Per-Row Axis)
  // --------------------------------------------------------------------------
  const sparkPool = new Map();

  function getOrUpdateSparkline(key, series) {
    let entry = sparkPool.get(key);
    if (!entry) {
      const svg = createSvg('svg', {
        class: 'fi74-spark-svg',
        viewBox: '0 0 68 22',
        'aria-hidden': 'true',
      });
      const path = createSvg('path', { class: 'fi74-spark-line', d: '' });
      const dot = createSvg('circle', { class: 'fi74-spark-dot', r: '2.4', cx: '-10', cy: '-10' });
      svg.append(path, dot);
      entry = { svg, path, dot, sig: '' };
      sparkPool.set(key, entry);
    } else {
      stats.chartReuses++;
    }

    const vals = series.map((p) => (typeof p.val === 'number' && Number.isFinite(p.val) ? p.val : null));
    const sig = JSON.stringify(series);
    if (sig === entry.sig) return entry.svg;
    entry.sig = sig;

    const known = vals.filter((v) => v !== null);
    if (known.length < 2) {
      entry.path.setAttribute('d', '');
      entry.dot.setAttribute('cx', '-10');
      return entry.svg;
    }

    let lo = Math.min(...known);
    let hi = Math.max(...known);
    if (lo === hi) {
      lo -= 1;
      hi += 1;
    }
    const n = Math.max(2, vals.length);
    const xAt = (i) => 4 + (i * 60) / (n - 1);
    const yAt = (v) => 18 - ((v - lo) / (hi - lo)) * 14;

    // Never connect across missing (null) years
    let d = '';
    let lastPt = null;
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] === null) continue;
      const x = xAt(i).toFixed(1);
      const y = yAt(vals[i]).toFixed(1);
      const prevValid = i > 0 && vals[i - 1] !== null && +series[i].year === +series[i - 1].year + 1;
      d += `${prevValid ? 'L' : 'M'}${x} ${y} `;
      lastPt = { x, y };
    }

    entry.path.setAttribute('d', d.trim());
    if (lastPt) {
      entry.dot.setAttribute('cx', lastPt.x);
      entry.dot.setAttribute('cy', lastPt.y);
    }
    return entry.svg;
  }

  // --------------------------------------------------------------------------
  // 9. Company Overview Workspace Assembly (First Applied Screen)
  // --------------------------------------------------------------------------
  let ovWorkspace = null;
  let selectedKey = 'op'; // Default: 영업이익 (matches FI_V74_Ink_Ledger.pdf Page 1 & 2)
  let lastRenderedSig = '';
  let overviewDirty = true;

  function mountOverviewWorkspace() {
    const ovPerf = byId('ovPerformance');
    if (!ovPerf || byId('fi74OverviewWorkspace')) return;

    const ovTwos = [...document.querySelectorAll('main > .ov-two[data-page="overview"]')];
    const trendPanel = ovTwos[0]?.querySelector('section:first-child');
    const structPanel = ovTwos[0]?.querySelector('section:last-child');
    const ratioPanel = ovTwos[1]?.querySelector('section:first-child');
    const notesPanel = ovTwos[1]?.querySelector('section:last-child');

    ovWorkspace = document.createElement('div');
    ovWorkspace.id = 'fi74OverviewWorkspace';
    ovWorkspace.dataset.fi74Page = 'overview';

    const mainCol = document.createElement('div');
    mainCol.className = 'fi74-ov-main';

    // 1) Overview Hero Header
    const hero = document.createElement('div');
    hero.className = 'fi74-ov-hero';
    hero.innerHTML = `
      <div>
        <h2 class="fi74-ov-hero-title">기업 개요</h2>
        <p class="fi74-ov-hero-sub">연간 실적과 자본 구조</p>
      </div>
      <div class="fi74-ov-hero-actions">
        <button type="button" id="fi74OvDeepBtn">상세 분석</button>
      </div>
    `;
    hero.querySelector('#fi74OvDeepBtn')?.addEventListener('click', () => clickNav('deep'));
    mainCol.appendChild(hero);

    // 2) Reparent #ovPerformance and add Ink Ledger Interactive Table + Mobile Inline Evidence
    ovPerf.before(ovWorkspace);
    ovPerf.classList.add('fi74-ledger-ready');
    const ovHeadH2 = ovPerf.querySelector('.ov-head h2');
    if (ovHeadH2) ovHeadH2.textContent = '핵심 경영성과';

    const tableWrap = document.createElement('div');
    tableWrap.className = 'fi74-ledger-table-wrap';
    tableWrap.innerHTML = `
      <table class="fi74-ledger-table" id="fi74OvLedgerTable" aria-label="주요 경영성과 비교표">
        <thead>
          <tr>
            <th scope="col">항목</th>
            <th scope="col" class="fi74-col-spark">추이</th>
            <th scope="col" class="fi74-col-prev" id="fi74ColPrev">전기</th>
            <th scope="col" id="fi74ColCurr">당기</th>
            <th scope="col" class="fi74-col-delta">증감률</th>
          </tr>
        </thead>
        <tbody id="fi74OvLedgerBody"></tbody>
      </table>
    `;

    const mobileInline = document.createElement('div');
    mobileInline.id = 'fi74MobileEvidenceInline';
    mobileInline.className = 'fi74-mobile-evidence';
    mobileInline.innerHTML = `
      <div class="fi74-mobile-evidence-head">
        <strong id="fi74MobEvTitle">영업이익</strong>
        <span>계정 근거</span>
      </div>
      <p class="fi74-mobile-evidence-raw" id="fi74MobEvRaw">—</p>
      <div class="fi74-mobile-evidence-actions">
        <button type="button" class="primary" id="fi74MobEvRawBtn">원자료 보기</button>
        <button type="button" id="fi74MobEvMoreBtn">상세</button>
      </div>
    `;
    mobileInline.querySelector('#fi74MobEvRawBtn')?.addEventListener('click', () => drillToRawStatement(currentEvidence));
    mobileInline.querySelector('#fi74MobEvMoreBtn')?.addEventListener('click', (e) => openEvidenceDrawer(e.currentTarget));

    const ovKpisEl = byId('ovKpis');
    if (ovKpisEl) {
      ovKpisEl.after(tableWrap, mobileInline);
    }
    ovWorkspace.append(mainCol, evPanel);
    mainCol.appendChild(ovPerf);

    // Build the 4 persistent rows once (reused in place on every data/company refresh!)
    const tbody = tableWrap.querySelector('#fi74OvLedgerBody');
    for (const k of OV_KEYS) {
      const tr = document.createElement('tr');
      tr.className = 'fi74-ledger-row';
      tr.dataset.fi74KpiRow = k;

      const tdName = document.createElement('td');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fi74-ledger-btn';
      btn.dataset.fi74KpiBtn = k;
      btn.textContent = OV_NAMES[k];
      btn.setAttribute('aria-controls', 'fi74EvidencePanel');
      tdName.appendChild(btn);

      const tdSpark = document.createElement('td');
      tdSpark.className = 'fi74-spark-cell fi74-col-spark';

      const tdPrev = document.createElement('td');
      tdPrev.className = 'fi74-ledger-prev fi74-col-prev';
      tdPrev.textContent = '—';

      const tdCurr = document.createElement('td');
      tdCurr.className = 'fi74-ledger-curr';
      const currMain = document.createElement('span');
      currMain.className = 'fi74-ledger-curr-val';
      currMain.textContent = '—';
      const currSub = document.createElement('span');
      currSub.className = 'fi74-ledger-curr-subdelta';
      tdCurr.append(currMain, currSub);

      const tdDelta = document.createElement('td');
      tdDelta.className = 'fi74-ledger-delta fi74-col-delta';
      tdDelta.textContent = '—';

      tr.append(tdName, tdSpark, tdPrev, tdCurr, tdDelta);
      tbody.appendChild(tr);
    }

    // Event delegation on ledger table (single listener, arrow key navigation, instant partial update)
    tbody.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-fi74-kpi-row]');
      if (!tr) return;
      const t0 = performance.now();
      const key = tr.dataset.fi74KpiRow;
      const openDrawer = window.innerWidth >= 761 && window.innerWidth < 1280;
      selectOverviewItem(key, { openDrawer, opener: tr.querySelector('button') });
      stats.lastClickMs = Math.round((performance.now() - t0) * 100) / 100;
    });

    tbody.addEventListener('keydown', (e) => {
      const btn = e.target.closest('button[data-fi74-kpi-btn]');
      if (!btn) return;
      const idx = OV_KEYS.indexOf(btn.dataset.fi74KpiBtn);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const nextIdx = e.key === 'ArrowDown' ? (idx + 1) % OV_KEYS.length : (idx - 1 + OV_KEYS.length) % OV_KEYS.length;
        const nextKey = OV_KEYS[nextIdx];
        selectOverviewItem(nextKey, { openDrawer: false });
        tbody.querySelector(`button[data-fi74-kpi-btn="${nextKey}"]`)?.focus();
      }
    });

    // 3) Reparent Structure Panel (재무구조) right under Performance (exact PDF Page 1 order!)
    if (structPanel) {
      structPanel.classList.add('fi74-ov-structure-panel');
      const totalSpan = document.createElement('span');
      totalSpan.id = 'fi74StructTotal';
      totalSpan.className = 'fi74-struct-total-label';
      const head = structPanel.querySelector('.ov-head');
      const linkBtn = head?.querySelector('.ov-link');
      if (head) {
        if (linkBtn) head.insertBefore(totalSpan, linkBtn);
        else head.appendChild(totalSpan);
      }
      mainCol.appendChild(structPanel);

      // Delegate clicks on balance sheet rows inside #ovStructure -> Evidence Panel
      byId('ovStructure')?.addEventListener('click', (e) => {
        const tr = e.target.closest('.ov-table tbody tr');
        if (!tr) return;
        const rows = [...tr.parentElement.children];
        const idx = rows.indexOf(tr);
        const bsKey = BS_KEYS[idx];
        if (!bsKey) return;
        const t0 = performance.now();
        selectOverviewItem(`bs:${bsKey}`, { openDrawer: window.innerWidth >= 761 && window.innerWidth < 1280, opener: tr.querySelector("button") });
        stats.lastClickMs = Math.round((performance.now() - t0) * 100) / 100;
      });
    }

    // 4) Reparent Trend Panel (경영성과 추세) — kept open so #ovCharts svg is immediately visible & measurable
    if (trendPanel) {
      trendPanel.classList.add('fi74-ov-section-panel');
      ovPerf.after(trendPanel);
      trendPanel.querySelector('h2').textContent = '연간 실적 추세';
      if (structPanel) structPanel.querySelector('h2').textContent = '자본구조';
      byId('ovCharts')?.addEventListener('keydown', e => {
        if (e.target.matches('.ov-chart') && ['Enter', ' '].includes(e.key)) {
          e.preventDefault();
          e.target.click();
        }
      });
      byId('ovCharts')?.addEventListener('click', (e) => {
        const card = e.target.closest('.ov-chart');
        if (!card) return;
        const idx = [...card.parentElement.children].indexOf(card);
        const k = OV_KEYS[idx];
        if (!k) return;
        selectOverviewItem(k, { openDrawer: window.innerWidth >= 761 && window.innerWidth < 1280, opener: card });
      });
    }

    const bridge = document.createElement('section');
    bridge.id = 'fi742Bridge';
    bridge.className = 'panel ov-panel';
    bridge.innerHTML = '<div class="ov-head"><h2>순자산 워터폴</h2><small></small></div><div class="fi742-bars"></div>';
    mainCol.appendChild(bridge);

    // 5) Wrap Ratios & Notes in clean Ink Ledger disclosure sections
    function wrapDisclosure(panelEl, title, metaId, defaultOpen) {
      if (!panelEl) return;
      const det = document.createElement('details');
      det.className = 'fi74-ov-disclosure';
      if (defaultOpen) det.open = true;
      const sum = document.createElement('summary');
      sum.innerHTML = `<span>${title}</span><span class="fi74-summary-meta"><span id="${metaId}"></span>${iconMarkup('chevRight', 18)}</span>`;
      const body = document.createElement('div');
      body.className = 'fi74-ov-disclosure-body';
      panelEl.classList.remove('panel');
      panelEl.style.border = '0';
      panelEl.style.boxShadow = 'none';
      panelEl.style.padding = '12px 0 0';
      panelEl.style.margin = '0';
      body.appendChild(panelEl);
      det.append(sum, body);
      mainCol.appendChild(det);
    }

    wrapDisclosure(ratioPanel, '핵심 재무비율', 'fi74RatioMeta', false);
    wrapDisclosure(notesPanel, '주요 검토사항', 'fi74NotesMeta', false);

    byId('ovRatios')?.addEventListener('click', (e) => {
      const tr = e.target.closest('.ov-table tbody tr');
      if (!tr) return;
      const idx = [...tr.parentElement.children].indexOf(tr);
      if (idx < 0) return;
      selectOverviewItem(`ratio:${idx}`, { openDrawer: window.innerWidth >= 761 && window.innerWidth < 1280, opener: tr.querySelector("button") });
    });

    // Clean up empty legacy .ov-two wrappers
    ovTwos.forEach((w) => {
      if (!w.childElementCount) w.remove();
    });
  }

  function selectOverviewItem(key, { openDrawer = false, opener = null, focusRow = false, snapshot = null } = {}) {
    if (key !== selectedKey || openDrawer || opener) evidenceDismissed = false;
    selectedKey = key;
    const snap = snapshot || getCachedOverviewSnapshot();

    // Update row selection highlights cleanly (partial class updates only)
    document.querySelectorAll('#fi74OvLedgerBody tr[data-fi74-kpi-row]').forEach((tr) => {
      const on = tr.dataset.fi74KpiRow === key;
      tr.classList.toggle('is-selected', on);
      setAttr(tr.querySelector('button'), 'aria-pressed', String(on));
    });
    document.querySelectorAll('#ovCharts .ov-chart').forEach((card, i) => {
      card.classList.toggle('is-selected', OV_KEYS[i] === key);
      setAttr(card, 'role', 'button');
      setAttr(card, 'tabindex', '0');
      setAttr(card, 'aria-pressed', String(OV_KEYS[i] === key));
    });
    document.querySelectorAll('#fi742Bridge button').forEach(btn => {
      setAttr(btn, 'aria-pressed', String(btn.dataset.key === key));
    });
    document.querySelectorAll('#ovStructure .ov-table tbody tr').forEach((tr, i) => {
      const selected = `bs:${BS_KEYS[i]}` === key;
      tr.classList.toggle('is-selected', selected);
      setAttr(tr.querySelector('button'), 'aria-pressed', String(selected));
    });
    document.querySelectorAll('#ovRatios .ov-table tbody tr').forEach((tr, i) => {
      const selected = `ratio:${i}` === key;
      tr.classList.toggle('is-selected', selected);
      setAttr(tr.querySelector('button'), 'aria-pressed', String(selected));
    });

    let ev = null;
    if (key.startsWith('bs:')) {
      ev = snap.bsItems[key.slice(3)] || null;
    } else if (key.startsWith('ratio:')) {
      ev = snap.ratios[Number(key.slice(6))] || null;
    } else {
      ev = snap.kpis.find((x) => x.key === key)?.evidence || snap.kpis[1]?.evidence || snap.kpis[0]?.evidence;
    }

    if (ev) renderEvidencePanel(ev);
    if (openDrawer) openEvidenceDrawer(opener);
    if (focusRow && !key.includes(':')) {
      document.querySelector(`#fi74OvLedgerBody button[data-fi74-kpi-btn="${key}"]`)?.focus();
    }
  }

  function renderCapitalBridge(snap) {
    const panel = byId('fi742Bridge');
    const bars = panel.querySelector('.fi742-bars');
    const { bridge, warning } = snap.structureSummary;
    setText(panel.querySelector('small'), snap.currYearLabel + ' · ' + snap.unit);
    if (!bridge) {
      bars.textContent = '표시 보류 · ' + warning;
      return;
    }
    bars.replaceChildren(...bridge.map(([key, bottom, height, amount]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.key = 'bs:' + key;
      const track = document.createElement('span');
      const bar = document.createElement('i');
      bar.style.bottom = bottom + '%';
      bar.style.height = height + '%';
      track.append(bar);
      const value = document.createElement('strong');
      value.textContent = amount;
      btn.append(track, (key === 'liab' ? '− ' : '') + BS_NAMES[key], value);
      btn.onclick = () => {
        selectOverviewItem(btn.dataset.key, { openDrawer: innerWidth >= 761 && innerWidth < 1280, opener: btn });
        if (innerWidth <= 760) byId('fi74MobileEvidenceInline').scrollIntoView({ block: 'center' });
      };
      return btn;
    }));
  }

  function renderOverviewPartial(force = false) {
    if (!ovWorkspace) return;
    if (activePage() !== 'overview') {
      overviewDirty = true;
      stats.lazySkips++;
      return;
    }

    const snap = getCachedOverviewSnapshot();
    if (!cachedView) {
      currentEvidence = null;
      closeEvidenceDrawer(false);
      syncEvidenceVisibility();
      ovWorkspace.hidden = true;
      return;
    }
    ovWorkspace.hidden = false;
    if (!force && !overviewDirty && snap.sig === lastRenderedSig) {
      return;
    }
    overviewDirty = false;
    lastRenderedSig = snap.sig;

    // Source badge semantic tone (NEVER use verified green for sample — FI_V74_AGY.md §3)
    const sourceBadge = byId('source');
    if (sourceBadge) {
      sourceBadge.classList.toggle('fi74-source-verified', !snap.isSample && snap.verifiedSource);
    }

    // Update table headers (partial textContent updates)
    const colPrev = byId('fi74ColPrev');
    const colCurr = byId('fi74ColCurr');
    setText(colPrev, snap.prevYearLabel);
    setText(colCurr, snap.currYearLabel);

    renderCapitalBridge(snap);
    // Update the 4 persistent KPI rows in place (zero row reconstruction)
    for (const item of snap.kpis) {
      const tr = document.querySelector(`#fi74OvLedgerBody tr[data-fi74-kpi-row="${item.key}"]`);
      if (!tr) continue;
      const sparkCell = tr.querySelector('.fi74-spark-cell');
      const sparkSvg = getOrUpdateSparkline(item.key, item.series);
      const history = item.series.map(p => p.year + '년 ' + (p.val == null ? '결측' : p.val.toLocaleString('ko-KR') + snap.cur)).join(' · ');
      setAttr(tr.querySelector('button'), 'aria-description', history || '추세 자료 없음');
      setAttr(sparkCell, 'title', history);
      const chart = byId('ovCharts')?.children[OV_KEYS.indexOf(item.key)];
      if (chart) setAttr(chart, 'aria-label', item.title + ' 근거 보기 · ' + (history || '자료 없음'));
      if (sparkCell && sparkCell.firstElementChild !== sparkSvg) {
        sparkCell.replaceChildren(sparkSvg);
      }
      setText(tr.querySelector('.fi74-ledger-prev'), item.prevDisplay);
      setText(tr.querySelector('.fi74-ledger-curr-val'), item.currDisplay);
      const subDelta = tr.querySelector('.fi74-ledger-curr-subdelta');
      setText(subDelta, item.deltaText);
      setAttr(subDelta, 'class', `fi74-ledger-curr-subdelta fi74-ledger-delta is-${item.tone}`);

      const tdDelta = tr.querySelector('.fi74-ledger-delta.fi74-col-delta');
      setText(tdDelta, item.deltaText);
      setAttr(tdDelta, 'class', `fi74-ledger-delta fi74-col-delta is-${item.tone}`);
    }

    // Update Capital Structure Ink Ledger header & legend labels
    const structTotal = byId('fi74StructTotal');
    setText(structTotal, snap.structureSummary.totalLabel);

    const legendSpans = document.querySelectorAll('#ovStructure .ov-legend > span');
    if (legendSpans.length === 2 && snap.structureSummary.liabLabel && snap.structureSummary.equityLabel) {
      const dot0 = legendSpans[0].querySelector('.ov-dot');
      const dot1 = legendSpans[1].querySelector('.ov-dot');
      if (dot0 && legendSpans[0].textContent !== snap.structureSummary.liabLabel) {
        legendSpans[0].replaceChildren(dot0, document.createTextNode(snap.structureSummary.liabLabel));
      }
      if (dot1 && legendSpans[1].textContent !== snap.structureSummary.equityLabel) {
        legendSpans[1].replaceChildren(dot1, document.createTextNode(snap.structureSummary.equityLabel));
      }
    }

    // Keep real table semantics and make account/ratio selection a native button.
    for (const [section, keyAt] of [
      ['ovStructure', i => BS_KEYS[i] ? `bs:${BS_KEYS[i]}` : null],
      ['ovRatios', i => `ratio:${i}`],
    ]) {
      byId(section)?.querySelectorAll('.ov-table tbody tr').forEach((tr, i) => {
        const key = keyAt(i), label = tr.cells[0];
        if (!key || !label) return;
        if (label.querySelector('button')) return;
        tr.dataset.fi74EvidenceRow = key;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'fi74-account-select';
        button.setAttribute('aria-controls', 'fi74EvidencePanel');
        button.textContent = label.textContent;
        label.replaceChildren(button);
      });
    }

    // Update disclosure meta counts
    const ratioMeta = byId('fi74RatioMeta');
    setText(ratioMeta, `${snap.ratios.length}개 지표`);
    const notesMeta = byId('fi74NotesMeta');
    if (notesMeta) {
      const nCount = document.querySelectorAll('#ovNotes .ov-note').length;
      setText(notesMeta, `${nCount}건`);
    }

    // Bind selected evidence item
    if (selectedKey) selectOverviewItem(selectedKey, { openDrawer: false, snapshot: snap });
  }

  // --------------------------------------------------------------------------
  // 10. Lifecycle Sync: Navigation, Company Change Isolation & Observers
  // --------------------------------------------------------------------------
  function syncPageVisibility() {
    const cur = activePage();
    setAttr(document.body, 'data-fi74-page', cur);
    if (ovWorkspace) {
      ovWorkspace.hidden = cur !== 'overview';
    }
    if (cur === 'overview') {
      if (overviewDirty || !cachedView) renderOverviewPartial(true);
    } else {
      closeEvidenceDrawer(false);
    }
    syncEvidenceVisibility();
    // Keep FDD bar visible only when user navigated via FDD workflow; close on overview
    if (cur === 'overview' && !fddBar.hidden) setFddBar(false);
  }

  // Listen to all 14 nav buttons (synchronous visibility sync so no stale frame lag in WebKit)
  document.querySelectorAll('.sidebar .nav-item[data-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncPageVisibility();
    });
  });

  // Listen to overview quick links (.ov-link[data-ov-target])
  document.addEventListener('click', (e) => {
    const link = e.target.closest('.ov-link[data-ov-target]');
    if (link) syncPageVisibility();
  });

  // Company change isolation (FI_V74_AGY.md §2.4 & §5 #2): clear stale evidence & return bar!
  window.addEventListener('fi-company-changed', () => {
    clearReturnBar();
    closeEvidenceDrawer(false);
    currentEvidence = null;
    evidenceDismissed = false;
    sessionCache.clear();
    if (activePage() !== 'overview') syncEvidenceVisibility();
    selectedKey = 'op';
    overviewDirty = true;
    scheduleSync();
  });

  // Lightweight targeted observer for overview data & cloud status updates
  let pendingSync = false;
  function scheduleSync() {
    if (pendingSync) return;
    pendingSync = true;
    queueMicrotask(() => {
      pendingSync = false;
      const scope = accountScope();
      if (visibleScope !== scope) {
        visibleScope = scope;
        overviewDirty = true;
        currentEvidence = null;
        closeEvidenceDrawer(false);
        clearReturnBar();
        sessionCache.clear();
        syncEvidenceVisibility();
      }
      syncCloudAlertIndicators();
      if (cachedView !== fi74OverviewView) overviewDirty = true;
      if (overviewDirty && activePage() === 'overview') renderOverviewPartial(false);
    });
  }

  window.addEventListener('fi74-overview-ready', scheduleSync);
  const shellMo = new MutationObserver(scheduleSync);
  ['fiCloudAccount', 'fiCloudMode', 'fiCloudStatus', 'fiCloudConflict'].forEach((id) => {
    const el = byId(id);
    if (!el) return;
    const opts = id === 'fiCloudConflict'
      ? { attributes: true, attributeFilter: ['hidden'] }
      : { childList: true, characterData: true };
    shellMo.observe(el, opts);
  });

  // --------------------------------------------------------------------------
  // 11. Boot & Public Read-Only Shell API
  // --------------------------------------------------------------------------
  function boot() {
    enhanceNavIcons();
    enhanceMobileBottomNav();
    mountOverviewWorkspace();
    if (matchMedia('(max-width: 760px)').matches && companyPanel && !companyPanel.hidden) companyToggle?.click();
    syncCloudAlertIndicators();
    syncPageVisibility();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }

  window.fi74Shell = {
    version: '74.5.0',
    design: 'Ink Ledger',
    stats,
    theme: {
      get: () => currentTheme,
      set: (mode) => applyTheme(mode),
      toggle: () => applyTheme(nextTheme()),
    },
    evidence: {
      open: (ev, opener) => {
        evidenceDismissed = false;
        renderEvidencePanel(ev);
        if (window.innerWidth < 1280 || activePage() !== 'overview') {
          openEvidenceDrawer(opener);
        }
      },
      close: () => dismissEvidence(),
      selectOverviewItem: (k) => selectOverviewItem(k),
      returnToOrigin,
      current: () => currentEvidence,
    },
    cache: {
      size: () => sessionCache.size,
      clear: () => sessionCache.clear(),
    },
  };
})();
