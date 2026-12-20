import { openCompanyLookup } from './helpers/company-lookup.mjs';
import { test, expect } from '@playwright/test';

// All 214 static button IDs tracked in FI_V74_AGY.md Appendix B
const STATIC_BUTTON_IDS_214 = [
  // 공통 (16)
  'fiLoginBtn', 'fiCloudSync', 'fiExport', 'fiImport', 'fiLogout', 'fiRecoveryExport', 'fiRecoveryRestore',
  'fiUseRemote', 'fiKeepLocal', 'companyToggle', 'searchBtn', 'loadBtn', 'demo', 'importBtn', 'exportBtn', 'libFavorite',
  // overview (1)
  'ovFetch',
  // peers (6)
  'peerExport', 'peerSearchBtn', 'peerAddCurrent', 'peerSample', 'peerFetch', 'peerClear',
  // deep (1)
  'advExport',
  // auditRisk (29)
  'arExport', 'apExport', 'apCalc', 'apReset', 'azExport', 'azFetch', 'azPeers', 'azRefresh',
  'msLoad', 'msRun', 'msCSV', 'altLoad', 'altRun', 'altCSV', 'altMarketFetch', 'aoFetch', 'aoCSV', 'aoJSON',
  'rpStart', 'rpAdd', 'rpRun', 'rpCSV', 'rpJSON', 'wpCapture', 'wpClear', 'wpTxt', 'wpJson', 'wpHtml', 'arReset',
  // market (2)
  'mkFetch', 'mkApply',
  // valuation (7)
  'valExport', 'valScenario', 'valCalc', 'valReset', 'scJump', 'scExport', 'scSave',
  // quarter (2)
  'qExport', 'qFetch',
  // compare (4)
  'cmpSearchBtn', 'cmpLoad', 'cmpDemo', 'cmpExport',
  // trend (2)
  'trendBtn', 'trendExport',
  // research (17)
  'f41Check', 'f41Push', 'f41Pull', 'f40Save', 'f40Refresh', 'f40Export', 'f40Restore',
  'f51Refresh', 'f51FileBtn', 'f51Point', 'f51Apply', 'f13Capture', 'f13Restore', 'f13RestoreBase',
  'f13Backup', 'f13Import', 'f13Delete',
  // research / auditdash (2)
  'a46Refresh', 'a46Export',
  // research / audittrail (2)
  'a52Refresh', 'a52Export',
  // research / validation (4)
  'f42Run', 'f13AddEvidence', 'f13ImportEvidence', 'f13Test',
  // research / analysis (4)
  'f13MixCalc', 'f13NormCalc', 'f13LockTol', 'f13ExpCalc',
  // research / auditplan (2)
  'f14Save', 'f14New',
  // research / ledger (5)
  'f15Template', 'f15Sample', 'f15Test', 'f15Preview', 'f15Save',
  // research / integrity (7)
  'f16Run', 'f16Test', 'f16Export', 'f16PairSave', 'f16TBTemplate', 'f16TBSample', 'f16TBSave',
  // research / journaltest (3)
  'f17Test', 'f17Run', 'f17Export',
  // research / statisticaltest (3)
  'f18Test', 'f18Export', 'f18Run',
  // research / riskanalytics (5)
  'f19Run', 'f19Export', 'f19SaveReview', 'f19WP', 'f19Test',
  // research / sampling (4)
  'f20Preview', 'f20Save', 'f20Export', 'f20Test',
  // research / detailtest (4)
  'f21Save', 'f21WP', 'f21Export', 'f21Test',
  // research / control (5)
  'f22New', 'f22Export', 'f22WP', 'f22Save', 'f22Test',
  // research / finalaudit (7)
  'zmatSave', 'zfindingNew', 'zfindingSave', 'zdraft', 'zreviewSave', 'zauditExport', 'zdraftExport',
  // research / advancedvalue (20)
  'zhistLoad', 'zhistCalc', 'zh43Fetch', 'zh43Calc', 'zh43Apply', 'zh43Test', 'zfill', 'zlegacy',
  'zmarketCalc', 'zcalc', 'zscenario', 'zreverse', 'zrelative', 'zfinCalc', 'zs44Add', 'zs44Test',
  'zsotpCalc', 'zvalueExport', 'zvalueReport', 'ztest',
  // research / audit (2)
  'f13WPDraft', 'f13WPSave',
  // research / valuation (4)
  'f13LoadVP', 'f13DCF', 'f13Reverse', 'f13PeerCalc',
  // research / review53 (5)
  'v53Refresh', 'v53Generate', 'v53File', 'v53Verify', 'v53Save',
  // research / misstatement54 (2)
  'v54Refresh', 'v54Export',
  // research / workflow55 (6)
  'v55Refresh', 'v55All', 'v55None', 'v55Preview', 'v55Commit', 'v55WP',
  // research / sampling56 (3)
  'v56Size', 'v56Refresh', 'v56Project',
  // research / report57 (3)
  'v57Preview', 'v57Export', 'v57Test',
  // research / review50 (10)
  'x50Generate', 'x50PacketFile', 'x50Check', 'x50Save', 'x50PreviewBtn', 'x50ReportFile',
  'x50DemoBtn', 'x50DemoCSV', 'x50Truth', 'x50TestBtn',
  // research / report (4)
  'f13ReportPreview', 'f13ReportTXT', 'f13ReportHTML', 'f13ReportJSON',
  // report (7)
  'reportGenerate', 'reportCopy', 'reportText', 'reportJson', 'reportPrompt', 'reportPrint', 'reportHTML',
  // library (2)
  'libSaveSelected', 'libClear',
  // common (2)
  'csFetch', 'csExport',
];

const RESEARCH_TABS_25 = [
  'coverage', 'validation', 'analysis', 'auditdash', 'audittrail', 'review53', 'misstatement54',
  'workflow55', 'sampling56', 'report57', 'auditplan', 'ledger', 'integrity', 'journaltest',
  'statisticaltest', 'riskanalytics', 'sampling', 'detailtest', 'control', 'finalaudit',
  'advancedvalue', 'audit', 'valuation', 'review50', 'report',
];

test.describe('V74.3 Ink Ledger — Design System, Application Shell & Company Overview', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      return url.hostname === '127.0.0.1' && !url.pathname.startsWith('/api/') ? route.continue() : route.abort();
    });
  });

  test('1. Ink Ledger Light/Dark tokens, zero external font/API requests, zero new storage keys & all 14 routes / 25 research tabs / 214 static buttons preserved', async ({ page }) => {
    const errors = [];
    const externalRequests = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (req) => {
      if (!req.url().startsWith('http://127.0.0.1') && !req.url().startsWith('data:') && !req.url().startsWith('blob:')) {
        externalRequests.push(req.url());
      }
    });

    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForSelector('#fi74OvLedgerBody tr.is-selected');

    expect(STATIC_BUTTON_IDS_214.length).toBe(214);
    expect(RESEARCH_TABS_25.length).toBe(25);

    const lightCheck = await page.evaluate(({ ids, rTabs }) => {
      const cs = getComputedStyle(document.documentElement);
      const sidebarCs = getComputedStyle(document.querySelector('.sidebar'));
      const activeNavCs = getComputedStyle(document.querySelector('.sidebar .nav-item[aria-current="page"]'));
      const navTargets = [...document.querySelectorAll('.sidebar .nav-item[data-target]')].map((b) => b.dataset.target);
      const researchTabs = [...document.querySelectorAll('#fi13Panel [data-f13tab]')].map((b) => b.dataset.f13tab);
      const missingButtons = ids.filter((id) => !document.getElementById(id));
      const storageKeys = Object.keys(localStorage).filter((k) => /fi74|theme/i.test(k));
      return {
        theme: document.documentElement.dataset.fiTheme,
        bg: cs.getPropertyValue('--fi74-bg').trim().toUpperCase(),
        surface: cs.getPropertyValue('--fi74-surface').trim().toUpperCase(),
        ink: cs.getPropertyValue('--fi74-ink').trim().toUpperCase(),
        accent: cs.getPropertyValue('--fi74-accent').trim().toUpperCase(),
        accentSoft: cs.getPropertyValue('--fi74-accent-soft').trim().toUpperCase(),
        sidebarBg: sidebarCs.backgroundColor,
        activeBg: activeNavCs.backgroundColor,
        activeColor: activeNavCs.color,
        navCount: navTargets.length,
        researchTabCount: researchTabs.length,
        missingResearchTabs: rTabs.filter((t) => !researchTabs.includes(t)),
        missingButtons,
        storageKeys,
        titlePure: document.getElementById('title')?.textContent?.trim(),
        metaHasYear: /2025/.test(document.getElementById('meta')?.textContent || ''),
        v73Locked: window.fi73Disclosure?.BUILD_LOCK?.liveCallsEnabled === false,
      };
    }, { ids: STATIC_BUTTON_IDS_214, rTabs: RESEARCH_TABS_25 });

    expect(lightCheck.theme).toBe('light');
    expect(lightCheck.bg).toBe('#F4F7FC');
    expect(lightCheck.surface).toBe('#FFFFFF');
    expect(lightCheck.ink).toBe('#101B34');
    expect(lightCheck.accent).toBe('#2448CC');
    expect(lightCheck.accentSoft).toBe('#EAF0FF');
    expect(lightCheck.sidebarBg).toBe('rgb(255, 255, 255)');
    expect(lightCheck.activeBg).toBe('rgb(234, 240, 255)');
    expect(lightCheck.activeColor).toBe('rgb(36, 72, 204)');
    expect(lightCheck.navCount).toBe(14);
    expect(lightCheck.researchTabCount).toBe(25);
    expect(lightCheck.missingResearchTabs).toEqual([]);
    expect(lightCheck.missingButtons).toEqual([]);
    expect(lightCheck.storageKeys).toEqual([]);
    expect(lightCheck.titlePure).toBe('가상 제조기업 A');
    expect(lightCheck.metaHasYear).toBe(true);
    expect(lightCheck.v73Locked).toBe(true);

    // Toggle Dark mode & verify Dark Ink Ledger tokens + zero localStorage writes
    await page.click('#fi74ThemeToggle');
    const darkCheck = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      return {
        theme: document.documentElement.dataset.fiTheme,
        bg: cs.getPropertyValue('--fi74-bg').trim().toUpperCase(),
        surface: cs.getPropertyValue('--fi74-surface').trim().toUpperCase(),
        ink: cs.getPropertyValue('--fi74-ink').trim().toUpperCase(),
        pressed: document.getElementById('fi74ThemeToggle')?.getAttribute('aria-pressed'),
        storageKeys: Object.keys(localStorage).filter((k) => /fi74|theme/i.test(k)),
      };
    });
    expect(darkCheck.theme).toBe('dark');
    expect(darkCheck.bg).toBe('#0C1426');
    expect(darkCheck.surface).toBe('#111D32');
    expect(darkCheck.ink).toBe('#F3F6FF');
    expect(darkCheck.pressed).toBe('true');
    expect(darkCheck.storageKeys).toEqual([]);

    // Switch back to Light
    await page.click('#fi74ThemeToggle');
    expect(await page.evaluate(() => document.documentElement.dataset.fiTheme)).toBe('light');

    expect(externalRequests).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('V74.2 overview order, mobile sparks and capital drill-down', async ({ page }) => {
    await page.goto('/index.html');
    await openCompanyLookup(page);
    await page.click('#demo');
    const bars = page.locator('#fi742Bridge button');
    await expect(bars).toHaveCount(3);
    await expect(page.locator('#fi74OvLedgerBody svg:visible')).toHaveCount(4);
    const positions = await page.evaluate(() => ['ovPerformance','ovCharts','ovStructure','fi742Bridge']
      .map(id => document.getElementById(id).getBoundingClientRect().top));
    expect(positions).toEqual([...positions].sort((a,b) => a-b));
    const heights = await bars.locator('i').evaluateAll(nodes => nodes.map(n => parseFloat(n.style.height)));
    expect(heights[1] + heights[2]).toBeCloseTo(100, 3);
    await bars.nth(1).click();
    await expect(page.locator('#ovStructure tbody tr').nth(1).locator('button')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#fi742Bridge')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('2. Company Overview KPI sparklines, Evidence Panel, Statements Drill-down round-trip, Company-switch isolation & FDD shortcut', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForSelector('#fi74OvLedgerBody tr.is-selected');

    const isMobile = (page.viewportSize()?.width || 1440) <= 760;

    // Default active row is 영업이익 (180억원 -> 18,000,000,000 KRW) with sparklines rendered
    const initial = await page.evaluate(() => ({
      rowCount: document.querySelectorAll('#fi74OvLedgerBody tr[data-fi74-kpi-row]').length,
      sparkCount: document.querySelectorAll('#fi74OvLedgerBody svg.fi74-spark-svg').length,
      selectedKey: document.querySelector('#fi74OvLedgerBody tr.is-selected')?.dataset.fi74KpiRow,
      evTitle: document.getElementById('fi74EvTitle')?.textContent?.trim(),
      evAmt: document.getElementById('fi74EvAmount')?.textContent?.trim(),
      structTotal: document.getElementById('fi74StructTotal')?.textContent?.trim(),
      trendCharts: document.querySelectorAll('#ovCharts svg').length,
    }));
    expect(initial.rowCount).toBe(4);
    expect(initial.sparkCount).toBe(4);
    expect(initial.selectedKey).toBe('op');
    expect(initial.evTitle).toBe('영업이익');
    expect(initial.evAmt).toBe('18,000,000,000');
    expect(initial.structTotal).toContain('1,500');
    expect(initial.trendCharts).toBe(4);

    // Click 매출액 row -> partial update Evidence Panel immediately
    await page.click('#fi74OvLedgerBody tr[data-fi74-kpi-row="rev"] button');
    expect(await page.locator('#fi74EvTitle').textContent()).toBe('매출액');
    expect(await page.locator('#fi74EvAmount').textContent()).toBe('120,000,000,000');

    // Keyboard ArrowDown returns to 영업이익
    await page.press('#fi74OvLedgerBody tr[data-fi74-kpi-row="rev"] button', 'ArrowDown');
    expect(await page.locator('#fi74EvTitle').textContent()).toBe('영업이익');

    // Drill-down: 원자료 보기 -> statements IS tab + highlighted row + return bar -> 돌아가기 restores overview & selection
    await page.click(isMobile ? '#fi74MobEvRawBtn' : '#fi74EvidencePrimaryBtn');
    await page.waitForSelector('#fi74ReturnBar:not([hidden])');
    const drillState = await page.evaluate(() => ({
      activeNav: document.querySelector('.sidebar .nav-item[aria-current="page"]')?.dataset.target,
      activeTab: document.querySelector('#tabs button.active')?.dataset.tab,
      highlighted: document.querySelector('#raw tr.fi74-raw-highlight td:first-child')?.textContent?.trim(),
    }));
    expect(drillState.activeNav).toBe('statements');
    expect(drillState.activeTab).toBe('IS');
    expect(drillState.highlighted).toContain('영업이익');

    await page.click('#fi74ReturnBtn');
    await page.waitForSelector('#fi74OverviewWorkspace:not([hidden])');
    const returned = await page.evaluate(() => ({
      activeNav: document.querySelector('.sidebar .nav-item[aria-current="page"]')?.dataset.target,
      returnHidden: document.getElementById('fi74ReturnBar')?.hidden,
      selectedKey: document.querySelector('#fi74OvLedgerBody tr.is-selected')?.dataset.fi74KpiRow,
    }));
    expect(returned.activeNav).toBe('overview');
    expect(returned.returnHidden).toBe(true);
    expect(returned.selectedKey).toBe('op');

    // Company switch isolation: switching company resets stale evidence & return bar
    await page.click(isMobile ? '#fi74MobEvRawBtn' : '#fi74EvidencePrimaryBtn');
    await page.waitForSelector('#fi74ReturnBar:not([hidden])');
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('fi-company-changed', { detail: { name: '테스트 기업 B' } }));
    });
    expect(await page.evaluate(() => document.getElementById('fi74ReturnBar')?.hidden)).toBe(true);

    // Financial DD shortcut guides to report FINANCIAL_DD WITHOUT auto-generating report
    await page.evaluate(() => document.getElementById('fi74FddShortcut')?.click());
    await expect(page.locator('#fi74FddBar')).toBeVisible();
    await page.click('#fi74FddBar button[data-fdd-step="report"]');
    await page.waitForTimeout(80);
    const fddCheck = await page.evaluate(() => ({
      activeNav: document.querySelector('.sidebar .nav-item[aria-current="page"]')?.dataset.target,
      reportType: document.getElementById('fi68ReportType')?.value || null,
    }));
    expect(fddCheck.activeNav).toBe('report');
    if (fddCheck.reportType !== null) expect(fddCheck.reportType).toBe('FINANCIAL_DD');

    // Session cache, chart reuse & partial updates telemetry
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="overview"]')?.click());
    await openCompanyLookup(page);
    await page.click('#demo');
    await page.waitForTimeout(60);
    const telemetry = await page.evaluate(() => ({
      ...window.fi74Shell.stats,
      cacheSize: window.fi74Shell.cache.size(),
    }));
    expect(telemetry.cacheHits).toBeGreaterThan(0);
    expect(telemetry.partialUpdates).toBeGreaterThan(0);
    expect(telemetry.chartReuses).toBeGreaterThan(0);
    expect(telemetry.drillDowns).toBeGreaterThanOrEqual(2);
    expect(telemetry.returns).toBeGreaterThanOrEqual(1);
    expect(telemetry.cacheSize).toBeGreaterThan(0);

    expect(errors).toEqual([]);
  });

  test('V74.2.1 statement tabs honor both themes, contrast and mobile touch geometry', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/index.html');
      await expect(page.locator('html')).toHaveAttribute('data-fi-theme', theme);
      await openCompanyLookup(page);
      await page.locator('#demo').click();
      await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="statements"]').click());
      const tabs = page.locator('#tabs');
      await expect(tabs).toBeVisible();
      await expect(tabs.locator('[data-tab="BS"]')).toBeVisible();
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
        for (const id of ['BS', 'IS', 'CF']) {
          await tabs.locator('[data-tab="' + id + '"]').click();
          await expect(tabs.locator('button.active')).toHaveCount(1);
          await expect(tabs.locator('[data-tab="' + id + '"]')).toHaveClass(/active/);
          const metrics = await tabs.evaluate(root => {
            const rgb = s => s.match(/[0-9.]+/g).slice(0, 3).map(Number);
            const lum = c => rgb(c).map(x => {
              const v = x / 255;
              return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
            }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
            const contrast = (a, b) => {
              const [x,y] = [lum(a),lum(b)].sort((a,b) => b-a);
              return (x+.05)/(y+.05);
            };
            const normalize = token => {
              const node = document.createElement('span');
              node.style.color = 'var(' + token + ')';
              root.append(node);
              const color = getComputedStyle(node).color;
              node.remove();
              return color;
            };
            const base = getComputedStyle(root).backgroundColor;
            const bounds = root.getBoundingClientRect();
            return {
              base, expectedBase: normalize('--fi74-surface-subtle'),
              activeBg: normalize('--fi74-accent-soft'),
              buttons: [...root.querySelectorAll('button')].map(btn => {
                const cs = getComputedStyle(btn), r = btn.getBoundingClientRect();
                const bg = cs.backgroundColor === 'rgba(0, 0, 0, 0)' ? base : cs.backgroundColor;
                return { active: btn.classList.contains('active'), bg, contrast: contrast(cs.color,bg),
                  height: r.height, left: r.left-bounds.left, right: bounds.right-r.right };
              }),
              overflow: document.documentElement.scrollWidth - innerWidth,
            };
          });
          expect(metrics.base).toBe(metrics.expectedBase);
          expect(metrics.buttons.find(b => b.active).bg).toBe(metrics.activeBg);
          for (const btn of metrics.buttons) {
            expect(btn.contrast).toBeGreaterThanOrEqual(4.5);
            expect(btn.height).toBeGreaterThanOrEqual(44);
            expect(btn.left).toBeGreaterThanOrEqual(-1);
            expect(btn.right).toBeGreaterThanOrEqual(-1);
          }
          expect(metrics.overflow).toBeLessThanOrEqual(2);
          await expect(page.locator('#raw table tbody tr').first()).toBeVisible();
        }
      }
    }
    expect(errors).toEqual([]);
  });

  test('3. Responsive zero overflow (1440/1280/1024/768/390/320px), mobile >=44px targets & click/tab latency budgets', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForSelector('#fi74OvLedgerBody tr.is-selected');

    for (const width of [1440, 1280, 1024, 768, 390, 320]) {
      const h = width <= 760 ? 844 : 900;
      await page.setViewportSize({ width, height: h });
      await page.waitForTimeout(50);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(ov, `Overflow at ${width}px`).toBeLessThanOrEqual(2);

      if (width === 390 || width === 320) {
        const mob = await page.evaluate(() => ({
          themeH: Math.round(document.getElementById('fi74ThemeToggle')?.getBoundingClientRect().height || 0),
          searchH: Math.round(document.getElementById('fi622CmdSearch')?.getBoundingClientRect().height || 0),
          mobBtnH: Math.round(document.getElementById('fi74MobEvRawBtn')?.getBoundingClientRect().height || 0),
          inlineVisible: getComputedStyle(document.getElementById('fi74MobileEvidenceInline')).display !== 'none',
        }));
        expect(mob.themeH).toBeGreaterThanOrEqual(44);
        expect(mob.searchH).toBeGreaterThanOrEqual(44);
        expect(mob.mobBtnH).toBeGreaterThanOrEqual(44);
        expect(mob.inlineVisible).toBe(true);
      }
    }

    // Measure synchronous interaction processing latency budgets (click p75 <= 100ms, tab p75 <= 150ms)
    await page.setViewportSize({ width: 1440, height: 900 });
    const perf = await page.evaluate(() => {
      const clicks = [];
      for (const k of ['rev', 'op', 'net', 'ocf', 'op']) {
        const t = performance.now();
        document.querySelector(`#fi74OvLedgerBody tr[data-fi74-kpi-row="${k}"] button`)?.click();
        clicks.push(performance.now() - t);
      }
      const tabs = [];
      for (const r of ['statements', 'valuation', 'auditRisk', 'deep', 'report', 'overview']) {
        const t = performance.now();
        document.querySelector(`.sidebar .nav-item[data-target="${r}"]`)?.click();
        tabs.push(performance.now() - t);
      }
      const p75 = (arr) => {
        const s = [...arr].sort((a, b) => a - b);
        return s[Math.min(s.length - 1, Math.ceil(0.75 * s.length) - 1)];
      };
      return { clickP75: p75(clicks), tabP75: p75(tabs) };
    });

    expect(perf.clickP75).toBeLessThanOrEqual(100);
    expect(perf.tabP75).toBeLessThanOrEqual(150);
    expect(errors).toEqual([]);
  });
  test("handoff: same filing labels do not reuse stale amounts, exact raw row, gap and unit", async ({ page }) => {
    await page.goto("/index.html");
    const file = page.locator("#file");
    const row = (name, id, value, prior, detail = "-") => ({ sj_div: "IS", account_nm: name, account_id: id, account_detail: detail, thstrm_amount: value, frmtrm_amount: prior, currency: "USD", bsns_year: "2025", reprt_code: "11011", fs_div: "CFS" });
    const input = (op, prior) => ({ name: "검증용 기업", list: [row("매출액", "ifrs-full_Revenue", "100", "80"), row("영업이익", "wrong_Id", "999", "1", "세부"), row("영업이익", "dart_OperatingIncomeLoss", op, prior)] });
    const upload = (v, prev) => file.setInputFiles({name:"fixture.json", mimeType:"application/json", buffer:Buffer.from(JSON.stringify(input(v,prev)))});
    await upload("20", "10");
    await expect(page.locator("[data-fi74-kpi-row=op] .fi74-ledger-curr-val")).toHaveText("20");
    await upload("30", "0");
    await expect(page.locator("[data-fi74-kpi-row=op] .fi74-ledger-curr-val")).toHaveText("30");
    await expect(page.locator("[data-fi74-kpi-row=op] .fi74-ledger-prev")).toHaveText("0");
    await expect(page.locator("[data-fi74-kpi-row=net] svg path")).toHaveAttribute("d","");
    await expect(page.locator("#fi74EvSub")).toContainText("USD");
    const rawBtn = (page.viewportSize().width <= 760) ? "#fi74MobEvRawBtn" : "#fi74EvidencePrimaryBtn";
    await page.locator(rawBtn).click();
    await expect(page.locator("#raw .fi74-raw-highlight td").nth(1)).toHaveText("30");
    await page.locator("#fi74ReturnBtn").click();
    await expect(page.locator("[data-fi74-kpi-btn=op]")).toBeFocused();
    await upload("", "0");
    await expect(page.locator("[data-fi74-kpi-row=op] .fi74-ledger-curr-val")).toHaveText("—");
    await expect(page.locator("[data-fi74-kpi-row=op] svg path")).toHaveAttribute("d","");
  });

  test("handoff: system theme cycles without writes and modal owns focus", async ({ page }) => {
    await page.emulateMedia({colorScheme:"dark",reducedMotion:"reduce"});
    await page.setViewportSize({width:1024,height:800});
    await page.goto("/index.html");
    await expect(page.locator("html")).toHaveAttribute("data-fi-theme","dark");
    const theme=page.locator("#fi74ThemeToggle");
    await theme.click(); await expect(page.locator("html")).toHaveAttribute("data-fi-theme","light");
    await theme.click(); await expect(page.locator("html")).toHaveAttribute("data-fi-theme","dark");
    await theme.click(); await page.emulateMedia({colorScheme:"light"});
    await expect(page.locator("html")).toHaveAttribute("data-fi-theme","light");
    const op=page.locator("[data-fi74-kpi-btn=op]"); await op.click();
    await expect(page.getByRole("dialog",{name:"계정 근거"})).toBeVisible();
    await expect(page.locator("#fi74EvClose")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(page.locator("#fi74EvLinks button").last()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(op).toBeFocused();
    await expect(page.getByRole("dialog",{name:"계정 근거"})).toHaveCount(0);
  });
  test('handoff: ratios retain percent and source cells; duplicate accounts offer mapping, not a guessed row', async ({ page }) => {
    await page.goto('/index.html');
    const row = page.locator('#ovRatios tr[data-fi74-evidence-row="ratio:7"]');
    await row.locator('xpath=ancestor::details').locator('summary').click();
    await row.getByRole('button', { name: '영업현금흐름률' }).press('Enter');
    await expect(row.locator('td').nth(2)).toHaveText('13.33%');
    await expect(page.locator('#fi74EvAmount')).toHaveText('13.33%');
    await expect(page.locator('#fi74EvFacts')).toContainText('영업활동현금흐름 ÷ 매출액');
    await expect(row.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
    const r={sj_div:'IS',account_id:'dart_OperatingIncomeLoss',account_nm:'영업이익',thstrm_amount:'20',frmtrm_amount:'10',currency:'KRW',bsns_year:'2025',reprt_code:'11011',fs_div:'CFS'};
    await page.locator('#file').setInputFiles({name:'duplicate.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([r,{...r}]))});
    await expect(page.locator('#fi74EvFacts')).toContainText('동일 금액 중복');
    const mobile=(page.viewportSize().width<=760);
    const btn=page.locator(mobile?'#fi74MobEvRawBtn':'#fi74EvidencePrimaryBtn');
    await expect(btn).toHaveText('계정 매핑 확인');
    await btn.click();
    await expect(page.locator('#fi74ReturnBar')).toBeVisible();
    await expect(page.locator('#raw .fi74-raw-highlight')).toHaveCount(0);
  });

  test('final: 390×844 opens on four amounts, no duplicated KPI, and all lookup actions fit', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/index.html');
    await expect(page.locator('#companyPanel')).toBeHidden();
    await expect(page.locator('#companyToggle')).toHaveAttribute('aria-expanded','false');
    await expect(page.locator('#fi59HeaderKpis')).toBeHidden();
    await expect(page.locator('#fi74OvLedgerBody tr')).toHaveCount(4);
    for(const theme of ['light','dark']){
      await page.emulateMedia({colorScheme:theme,reducedMotion:'reduce'});
      await expect(page.locator('html')).toHaveAttribute('data-fi-theme',theme);
      const boxes=await page.locator('#fi74OvLedgerBody tr').evaluateAll(rows=>rows.map(r=>{
        const {top,bottom}=r.getBoundingClientRect();
        return {top,bottom};
      }));
      const navTop=(await page.locator('#fi59BottomNav').boundingBox()).y;
      for(const r of boxes){ expect(r.top).toBeGreaterThan(0);expect(r.bottom).toBeLessThanOrEqual(navTop); }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBe(0);
    }
    await page.locator('#fi622CmdSearch').click();
    await expect(page.locator('#query')).toBeFocused();
    for(const width of [390,320]){
      await page.setViewportSize({width,height:844});
      const layout=await page.locator('#companyPanel').evaluate(panel=>{
       const p=panel.getBoundingClientRect();
       return ['demo','importBtn','exportBtn','libFavorite'].map(id=>{
        const r=document.getElementById(id).getBoundingClientRect();return {left:r.left-p.left,right:p.right-r.right,height:r.height};
       });
      });
      for(const r of layout){expect(r.left).toBeGreaterThanOrEqual(0);expect(r.right).toBeGreaterThanOrEqual(0);expect(r.height).toBeGreaterThanOrEqual(44);}
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('#fi622CmdSearch')).toBeFocused();
    await expect(page.locator('#companyPanel')).toBeHidden();
  });
  test('final: account transition purges prior loaded evidence until its own input arrives', async ({ page }) => {
    await page.goto('/index.html');
    const imported = op => [{sj_div:'IS',account_id:'dart_OperatingIncomeLoss',account_nm:'영업이익',
      thstrm_amount:String(op),frmtrm_amount:'10',currency:'USD',bsns_year:'2025',reprt_code:'11011',fs_div:'CFS'}];
    const load = (op) => page.locator('#file').setInputFiles({name:'scope-test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(imported(op)))});
    const switchScope = (id) => page.evaluate(scope => {
      window.fi13Account=()=>scope;
      document.getElementById('fiCloudAccount').textContent=scope;
    }, id);
    await switchScope('fixture-A');
    await load(20);
    await expect(page.locator('#fi74EvAmount')).toHaveText('20');
    await switchScope('fixture-B');
    await expect(page.locator('#fi74OverviewWorkspace')).toBeHidden();
    expect(await page.evaluate(()=>window.fi74Shell.evidence.current())).toBeNull();
    await load(30);
    await expect(page.locator('#fi74OverviewWorkspace')).toBeVisible();
    await expect(page.locator('#fi74EvAmount')).toHaveText('30');
  });
});
