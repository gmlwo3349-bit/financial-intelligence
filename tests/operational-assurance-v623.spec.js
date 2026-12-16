import { openCompanyLookup } from './helpers/company-lookup.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf-8');
}

function sampleBalancedRows(overrides = {}) {
  const base = [
    ['BS', 'ifrs-full_Assets', '자산총계', '200000000000', '180000000000'],
    ['BS', 'ifrs-full_Liabilities', '부채총계', '80000000000', '80000000000'],
    ['BS', 'ifrs-full_Equity', '자본총계', '120000000000', '100000000000'],
    ['BS', 'ifrs-full_CurrentAssets', '유동자산', '75000000000', '70000000000'],
    ['BS', 'ifrs-full_CurrentLiabilities', '유동부채', '30000000000', '28000000000'],
    ['BS', 'ifrs-full_CashAndCashEquivalents', '현금및현금성자산', '25000000000', '20000000000'],
    ['IS', 'ifrs-full_Revenue', '매출액', '150000000000', '125000000000'],
    ['IS', 'dart_OperatingIncomeLoss', '영업이익', '22500000000', '18000000000'],
    ['IS', 'ifrs-full_ProfitLoss', '당기순이익', '16500000000', '13000000000'],
    ['CF', 'ifrs-full_CashFlowsFromUsedInOperatingActivities', '영업활동현금흐름', '19800000000', '15000000000'],
  ];
  return base.map(([sj_div, account_id, account_nm, thstrm_amount, frmtrm_amount]) => ({
    sj_div,
    account_id,
    account_nm,
    account_detail: '-',
    thstrm_amount,
    frmtrm_amount,
    currency: overrides.currency || 'KRW',
    corp_code: overrides.corp_code ?? '00126380',
    fs_div: overrides.fs_div ?? 'CFS',
    bsns_year: overrides.bsns_year ?? '2025',
    reprt_code: '11011',
    rcept_no: overrides.rcept_no ?? '20260320000100',
  }));
}

async function mountIsolatedCloudEnvironment(page, options = {}) {
  const mockSupabaseUrl = 'https://mock-assurance.supabase.co';
  const mockPublishableKey = 'sb_publishable_v623_isolated_test_key';

  // Stateful isolated mock store per user_id
  const db = options.db || {
    fi_workspace: {
      'uid-a': {
        user_id: 'uid-a',
        revision: 1,
        payload: {
          library: {
            favorites: [
              { company: { code: '00126380', stock: '005930', name: '삼성전자' }, type: 'annual', year: 2025, fs: 'CFS', at: 1764000000000 },
            ],
            history: [],
          },
          scenarios: [],
        },
        updated_at: '2026-12-04T10:00:00Z',
      },
      'uid-b': {
        user_id: 'uid-b',
        revision: 1,
        payload: { library: { favorites: [], history: [] }, scenarios: [] },
        updated_at: '2026-12-04T10:00:00Z',
      },
    },
    fi_research_workspace_v41: {},
  };

  let activeSession = options.initialSession || null;
  const apiCalls = [];

  await page.route('https://fi-test.local/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/' || pathname === '/index.html') {
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: readRepoFile('index.html') });
    }
    if (pathname === '/styles/fi-theme.css') {
      return route.fulfill({ status: 200, contentType: 'text/css; charset=utf-8', body: readRepoFile('styles/fi-theme.css') });
    }
    if (pathname === '/manifest.webmanifest') {
      return route.fulfill({ status: 200, contentType: 'application/manifest+json; charset=utf-8', body: readRepoFile('manifest.webmanifest') });
    }
    if (pathname.startsWith('/assets/icons/')) {
      const rel = pathname.slice(1);
      const ext = path.extname(rel).toLowerCase();
      const ct = ext === '.svg' ? 'image/svg+xml' : 'image/png';
      return route.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(path.join(ROOT, rel)) });
    }
    if (pathname === '/cloud-config.js') {
      return route.fulfill({
        status: 200,
        contentType: 'application/javascript; charset=utf-8',
        body: `window.FI_CLOUD_CONFIG = { url: '${mockSupabaseUrl}', key: '${mockPublishableKey}' };`,
      });
    }
    if (pathname.startsWith('/scripts/')) {
      const rel = pathname.slice(1);
      return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: readRepoFile(rel) });
    }
    return route.fulfill({ status: 404, body: 'Not found' });
  });

  // Mock @supabase/supabase-js ESM client making real intercepted fetch calls to mockSupabaseUrl
  await page.route('**/cdn.jsdelivr.net/npm/@supabase/supabase-js**', async (route) => {
    const mockEsm = `
      export function createClient(url, key) {
        const hdrs = (token) => ({
          'Content-Type': 'application/json',
          apikey: key,
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        });
        const getSess = async () => {
          const r = await fetch(url + '/auth/v1/session', { headers: hdrs() });
          return r.json();
        };
        return {
          auth: {
            async getSession() { return getSess(); },
            async signInWithPassword({ email, password }) {
              const r = await fetch(url + '/auth/v1/token?grant_type=password', {
                method: 'POST',
                headers: hdrs(),
                body: JSON.stringify({ email, password }),
              });
              return r.json();
            },
            async signOut() {
              await fetch(url + '/auth/v1/logout', { method: 'POST', headers: hdrs() });
              return { error: null };
            },
          },
          from(table) {
            const st = { table, op: 'select', eqs: {}, body: null, singleMode: 'maybe' };
            const exec = async () => {
              const { data: { session } } = await getSess();
              const r = await fetch(url + '/rest/v1/' + st.table, {
                method: 'POST',
                headers: hdrs(session?.access_token),
                body: JSON.stringify(st),
              });
              return r.json();
            };
            const q = {
              select() { return q; },
              insert(row) { st.op = 'insert'; st.body = row; return q; },
              update(row) { st.op = 'update'; st.body = row; return q; },
              eq(col, val) { st.eqs[col] = val; return q; },
              maybeSingle() { st.singleMode = 'maybe'; return exec(); },
              single() { st.singleMode = 'single'; return exec(); },
            };
            return q;
          },
        };
      }
    `;
    return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: mockEsm });
  });

  await page.route(`${mockSupabaseUrl}/**`, async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const pathname = u.pathname;
    const headers = req.headers();
    const corsHeaders = {
      'access-control-allow-origin': 'https://fi-test.local',
      'access-control-allow-headers': 'authorization,apikey,content-type',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
    };
    const jsonOk = (obj, status = 200) =>
      route.fulfill({ status, headers: corsHeaders, contentType: 'application/json', body: JSON.stringify(obj) });

    if (req.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: corsHeaders });
    }
    if (pathname === '/auth/v1/session') {
      return jsonOk({ data: { session: activeSession }, error: null });
    }
    if (pathname === '/auth/v1/token') {
      const { email } = JSON.parse(req.postData() || '{}');
      const uid = email.includes('userb') ? 'uid-b' : 'uid-a';
      activeSession = { access_token: `jwt-${uid}-valid`, user: { id: uid, email } };
      return jsonOk({ data: { session: activeSession }, error: null });
    }
    if (pathname === '/auth/v1/logout') {
      activeSession = null;
      return jsonOk({ error: null });
    }
    if (pathname.startsWith('/rest/v1/')) {
      const auth = headers.authorization || '';
      if (!activeSession || auth !== `Bearer ${activeSession.access_token}`) {
        return jsonOk({ data: null, error: { message: 'JWT 인증 필요 (401)' } }, 401);
      }
      const st = JSON.parse(req.postData() || '{}');
      const tableStore = db[st.table] || {};
      const uid = st.eqs?.user_id || st.body?.user_id;
      // Enforce cross-user RLS check in mock server
      if (uid !== activeSession.user.id) {
        return jsonOk({ data: null, error: { message: 'RLS cross-user access denied' } }, 403);
      }
      if (st.op === 'select') {
        return jsonOk({ data: tableStore[uid] || null, error: null });
      }
      if (st.op === 'insert') {
        if (tableStore[uid]) {
          return jsonOk({ data: null, error: { message: 'duplicate row' } }, 409);
        }
        tableStore[uid] = { ...st.body, user_id: uid };
        return jsonOk({ data: tableStore[uid], error: null });
      }
      if (st.op === 'update') {
        const cur = tableStore[uid];
        if (!cur || (st.eqs?.revision !== undefined && Number(cur.revision) !== Number(st.eqs.revision))) {
          return jsonOk({ data: null, error: null });
        }
        tableStore[uid] = { ...cur, ...st.body, user_id: uid };
        return jsonOk({ data: tableStore[uid], error: null });
      }
    }
    if (pathname === '/functions/v1/fi-api') {
      const auth = headers.authorization || '';
      const payload = JSON.parse(req.postData() || '{}');
      apiCalls.push({ path: payload.path, params: payload.params, auth, apikey: headers.apikey, origin: headers.origin || null });
      if (!activeSession || auth !== `Bearer ${activeSession.access_token}`) {
        return jsonOk({ error: 'JWT 만료 또는 무효 (401)' }, 401);
      }
      if (options.fiApiHandler) {
        const custom = await options.fiApiHandler(payload, route, corsHeaders);
        if (custom) return custom;
      }
      if (payload.path === '/api/status') {
        return jsonOk({ configured: true, period_reports: true });
      }
      if (payload.path === '/api/search') {
        return jsonOk({ list: [{ code: '00126380', stock: '005930', name: '삼성전자' }] });
      }
      if (payload.path === '/api/financials') {
        return jsonOk({ status: '000', list: sampleBalancedRows() });
      }
      return jsonOk({ error: 'Unknown API path' }, 404);
    }
    return route.abort();
  });

  return {
    db,
    apiCalls,
    setSession(s) { activeSession = s; },
    url: 'https://fi-test.local/index.html',
  };
}

test.describe('V62.3 Operational Assurance — Security, Isolated Integration, Data Quality & Perf', () => {
  test('V72.1.1 DART blocks missing fiscal dates and downloads an enriched verified filing', async ({ page }, testInfo) => {
    await page.clock.setFixedTime(new Date('2026-06-01T12:00:00Z'));
    let includeFiscalDate = false;
    const env = await mountIsolatedCloudEnvironment(page, {
      initialSession: { access_token: 'jwt-uid-a-valid', user: { id: 'uid-a', email: 'usera@firm.co.kr' } },
      fiApiHandler: async (payload, route, headers) => {
        if (payload.path !== '/api/financials') return false;
        const rows = sampleBalancedRows();
        rows.push({ ...rows.at(-1), account_id: 'ifrs-full_PurchaseOfPropertyPlantAndEquipment',
          account_nm: '유형자산의취득', thstrm_amount: '4800000000' });
        await route.fulfill({
          headers,
          json: {
            status: '000',
            list: includeFiscalDate ? rows.map((row) => ({ ...row, thstrm_dt: '2025.01.01 ~ 2025.12.31' })) : rows,
          },
        });
        return true;
      },
    });
    await page.goto(env.url);
    await expect(page.locator('#conn')).toHaveText('클라우드 · DART 연결');
    await openCompanyLookup(page);
    await page.locator('#query').fill('삼성전자');
    await page.locator('#searchBtn').click();
    await page.locator('#results button').first().click();
    await page.locator('#year').selectOption('2025');
    await page.locator('#loadBtn').click();
    await expect(page.locator('#source')).toHaveText('Open DART 실데이터');

    const openPage = async (target) => {
      const drawer = page.locator('#fi59DrawerToggle');
      if (await drawer.isVisible()) await drawer.click();
      await page.locator(`.nav-item[data-target="${target}"]`).click();
    };
    await openPage('report');
    await page.locator('#fi72ExportBtn').click();
    await expect(page.locator('#fi72Status')).toContainText('MISSING_FISCAL_END_DATE');
    await expect(page.locator('#fi72DownloadBtn')).toBeDisabled();
    await page.locator('#fi713GenerateBtn').click();
    await expect(page.locator('#fi713Status')).toContainText('MISSING_FISCAL_END_DATE');

    includeFiscalDate = true;
    await openPage('overview');
    await page.locator('#loadBtn').click();
    await openPage('report');
    await expect(page.locator('#fi72Context')).toContainText('20260320000100');
    await page.locator('#fi72ExportBtn').click();
    const pending = page.waitForEvent('download');
    await page.locator('#fi72DownloadBtn').click();
    const download = await pending;
    const path = testInfo.outputPath(download.suggestedFilename());
    await download.saveAs(path);
    const envelope = JSON.parse(fs.readFileSync(path, 'utf-8'));
    expect(envelope).toMatchObject({ market: 'KR', currency: 'KRW', calendar: 'XKRX' });
    expect(envelope.payload.facts.filing_availability).toMatchObject({
      source_system: 'DART', receipt_no: '20260320000100', fiscal_year: 2025, fiscal_end_date: '2025-12-31',
    });
    expect(envelope.payload.facts.fundamentals.latest_metrics.rev).toBe(150e9);
    expect(envelope.payload.facts.fundamentals.latest_metrics.fcfCash).toBe(15e9);

    await page.clock.setFixedTime(new Date('2028-03-21T12:00:00Z'));
    await page.locator('#fi72ExportBtn').click();
    await expect(page.locator('#fi72Status')).toContainText('STALE_FILING_BLOCKED');
    await expect(page.locator('#fi72DownloadBtn')).toBeDisabled();
    await page.locator('#fi713GenerateBtn').click();
    await expect(page.locator('#fi713Status')).toContainText('STALE_FILING_BLOCKED');
    await page.locator('#fi713AllowStale').check();
    await page.locator('#fi713GenerateBtn').click();
    await expect(page.locator('#fi713DownloadJsonBtn')).toBeEnabled();
    await expect(page.locator('#fi713JsonPreview')).toContainText('STALE_FILING_DISCLOSURE');
  });

  test('1. Isolated Supabase Auth, Cross-User Isolation, Persistence, Sync, CAS Conflict & Recovery', async ({ page }) => {
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));

    const env = await mountIsolatedCloudEnvironment(page);
    await page.goto(env.url, { waitUntil: 'networkidle' });

    // Cloud mode active, panel collapsed by default, login form present
    await expect(page.locator('#conn')).toHaveText('클라우드 로그인 필요');
    expect(await page.evaluate(() => document.getElementById('fiCloudPanel')?.open)).toBe(false);

    // Open cloud panel and sign in as User A
    await page.click('#fiCloudPanel > summary');
    await page.fill('#fiEmail', 'usera@firm.co.kr');
    await page.fill('#fiPassword', 'synthetic-pass-a');
    await page.click('#fiLoginBtn');

    await expect(page.locator('#conn')).toHaveText('클라우드 · DART 연결');
    await expect(page.locator('#fiCloudAccount')).toHaveText('usera@firm.co.kr');
    expect(await page.evaluate(() => window.fi13Account())).toBe('https://mock-assurance.supabase.co.uid-a');

    // Verify favorite loaded from User A's fi_workspace rev 1
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="library"]')?.click());
    await expect(page.locator('#libFavorites')).toContainText('삼성전자');

    // Verify recovery checkpoint exists only under uid-a namespace
    const keysA = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('fi.cloud.recovery.v1.')));
    expect(keysA.some((k) => k.endsWith('.uid-a'))).toBe(true);
    expect(keysA.some((k) => k.endsWith('.uid-b'))).toBe(false);

    // Simulate remote CAS revision bump (rev 1 -> rev 3) and trigger local sync conflict
    env.db.fi_workspace['uid-a'].revision = 3;
    env.db.fi_workspace['uid-a'].payload.library.favorites = [
      { company: { code: '00164779', stock: '000660', name: 'SK하이닉스' }, type: 'annual', year: 2025, fs: 'CFS', at: 1764100000000 },
    ];
    await page.evaluate(() => {
      // Trigger write through fiStorage contract via history clear or favorite toggle
      document.getElementById('libClear')?.click();
    });
    // Manually invoke sync via #fiCloudSync after dirtying via scenario save or confirm dialog
    await page.evaluate(() => {
      document.querySelector('.sidebar .nav-item[data-target="valuation"]')?.click();
      document.getElementById('demo')?.click();
    });
    await page.evaluate(() => document.getElementById('valCalc')?.click());
    await page.fill('#scMemo', 'Conflict check');
    await page.click('#scSave');
    await page.click('#fiCloudSync');

    await expect(page.locator('#fiCloudConflict')).toBeVisible();
    expect(await page.evaluate(() => window.fiCloudCanWrite)).toBe(false);

    // Resolve conflict keeping remote (rev 3: SK하이닉스)
    page.once('dialog', (d) => d.accept());
    await page.click('#fiUseRemote');
    await expect(page.locator('#fiCloudConflict')).toBeHidden();
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="library"]')?.click());
    await expect(page.locator('#libFavorites')).toContainText('SK하이닉스');
    await expect(page.locator('#libFavorites')).not.toContainText('삼성전자');

    // Wait for any in-flight sync fetch to settle before navigating (prevents WebKit navigation-abort CORS error)
    await page.waitForLoadState('networkidle');

    // Cross-user isolation: switch session to User B in the SAME browser context (shared localStorage)
    env.setSession({ access_token: 'jwt-uid-b-valid', user: { id: 'uid-b', email: 'userb@firm.co.kr' } });
    await page.goto(env.url, { waitUntil: 'networkidle' });
    await expect(page.locator('#fiCloudAccount')).toHaveText('userb@firm.co.kr');
    expect(await page.evaluate(() => window.fi13Account())).toBe('https://mock-assurance.supabase.co.uid-b');
    await page.evaluate(() => document.querySelector('.sidebar .nav-item[data-target="library"]')?.click());
    await expect(page.locator('#libFavorites')).not.toContainText('SK하이닉스');
    await expect(page.locator('#libFavorites')).not.toContainText('삼성전자');
    expect(jsErrors).toEqual([]);
  });

  test('2. Isolated DART & Edge Function (fi-api): Auth Headers, 401/403/429 Rate-Limit & Network Error Handling', async ({ page }) => {
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(e.message));

    let nextFault = null;
    const env = await mountIsolatedCloudEnvironment(page, {
      initialSession: { access_token: 'jwt-uid-a-valid', user: { id: 'uid-a', email: 'usera@firm.co.kr' } },
      fiApiHandler: async (payload, route, corsHeaders) => {
        if (payload.path === '/api/status') return false;
        if (nextFault === '401') {
          await route.fulfill({ status: 401, headers: corsHeaders, contentType: 'application/json', body: JSON.stringify({ error: 'JWT 검증 실패 (401)' }) });
          return true;
        }
        if (nextFault === '403') {
          await route.fulfill({ status: 403, headers: corsHeaders, contentType: 'application/json', body: JSON.stringify({ error: '접근 권한 거부 (403)' }) });
          return true;
        }
        if (nextFault === '429') {
          await route.fulfill({ status: 429, headers: corsHeaders, contentType: 'application/json', body: JSON.stringify({ error: '요청 한도 초과 (429 Rate Limit)' }) });
          return true;
        }
        if (nextFault === 'cors') {
          await route.fulfill({ status: 403, headers: corsHeaders, contentType: 'application/json', body: JSON.stringify({ error: 'CORS Origin 허용되지 않음 (403)' }) });
          return true;
        }
        if (nextFault === 'abort') {
          await route.abort('failed');
          return true;
        }
        return false;
      },
    });

    await page.goto(env.url, { waitUntil: 'networkidle' });
    await expect(page.locator('#conn')).toHaveText('클라우드 · DART 연결');

    // Valid DART search + financial load through /functions/v1/fi-api
    await openCompanyLookup(page);
    await page.fill('#query', '삼성전자');
    await page.click('#searchBtn');
    await page.waitForSelector('#results button');
    await page.locator('#results button').first().click();
    await page.selectOption('#year', '2025');
    await page.click('#loadBtn');

    await expect(page.locator('#title')).toHaveText('삼성전자');
    await expect(page.locator('#source')).toHaveText('Open DART 실데이터');

    const dartCalls = env.apiCalls.filter((c) => c.path === '/api/financials');
    expect(dartCalls.length).toBe(1);
    expect(dartCalls[0].auth).toBe('Bearer jwt-uid-a-valid');
    expect(dartCalls[0].apikey).toBe('sb_publishable_v623_isolated_test_key');

    // Verify 401, 403, 429, CORS denial and network failure surface cleanly without clobbering loaded entity
    for (const [fault, expectedMsg] of [
      ['401', '401'],
      ['403', '403'],
      ['429', '429'],
      ['cors', 'CORS'],
      ['abort', ''],
    ]) {
      const prevCalls = env.apiCalls.length;
      nextFault = fault;
      await page.click('#loadBtn');
      await expect.poll(() => env.apiCalls.length, { timeout: 2500 }).toBeGreaterThan(prevCalls);
      await expect.poll(async () => {
        const txt = ((await page.locator('#message').textContent()) || '').trim();
        return expectedMsg ? txt.includes(expectedMsg) : txt.length > 0;
      }, { timeout: 2500 }).toBe(true);
      await expect(page.locator('#title')).toHaveText('삼성전자');
    }
    expect(jsErrors).toEqual([]);
  });

  test('3. V62.3 Provenance, Freshness, Homogeneity, Cross-Statement Consistency & Non-Imputing Data Quality', async ({ page }) => {
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());
    await page.goto('/index.html', { waitUntil: 'load' });

    const baseRows = sampleBalancedRows();
    const res = await page.evaluate((rows) => {
      const refNow = '2026-12-05T00:00:00Z';
      const freshOk = window.fi623Integrity.validateFiling(rows, { source: 'Open DART 실데이터', fs: 'CFS', year: '2025', now: refNow });

      // Stale (>548 days old) & receipt year earlier than fiscal year
      const staleRows = rows.map((r) => ({ ...r, rcept_no: '20240315000100' }));
      const staleRes = window.fi623Integrity.validateFiling(staleRows, { source: 'Open DART 실데이터', fs: 'CFS', year: '2025', now: refNow });

      // Future receipt date
      const futureRows = rows.map((r) => ({ ...r, rcept_no: '20270315000100' }));
      const futureRes = window.fi623Integrity.validateFiling(futureRows, { source: 'Open DART 실데이터', fs: 'CFS', year: '2025', now: refNow });

      // Mixed corp_code, fs_div, bsns_year homogeneity error
      const mixedRows = rows.map((r, i) => (i === 1 ? { ...r, corp_code: '99999999', fs_div: 'OFS', bsns_year: '2024' } : r));
      const mixedRes = window.fi623Integrity.validateFiling(mixedRows, { source: 'Open DART 실데이터', fs: 'CFS', year: '2025', now: refNow });

      // Accounting bounds: CA > Assets, CL > Liab, Cash > Assets, Negative Rev
      const badBounds = rows.map((r) => {
        if (r.account_id === 'ifrs-full_CurrentAssets') return { ...r, thstrm_amount: '250000000000' };
        if (r.account_id === 'ifrs-full_CurrentLiabilities') return { ...r, thstrm_amount: '95000000000' };
        if (r.account_id === 'ifrs-full_CashAndCashEquivalents') return { ...r, thstrm_amount: '210000000000' };
        if (r.account_id === 'ifrs-full_Revenue') return { ...r, thstrm_amount: '-500000000' };
        return r;
      });
      const boundsRes = window.fi623Integrity.validateFiling(badBounds, { source: 'Open DART 실데이터', fs: 'CFS', year: '2025', now: refNow });

      return { freshOk, staleRes, futureRes, mixedRes, boundsRes };
    }, baseRows);

    expect(res.freshOk.ok).toBe(true);
    expect(res.freshOk.freshness.isStale).toBe(false);
    expect(res.freshOk.freshness.filingDate).toBe('2026-03-20');
    expect(res.freshOk.dataQuality.grade).toBe('A');
    expect(res.freshOk.dataQuality.completenessPct).toBe(100);
    expect(res.freshOk.consistencyChecks.positiveAssets).toBe(true);
    expect(res.freshOk.consistencyChecks.currentAssetsBound).toBe(true);
    expect(res.freshOk.consistencyChecks.currentLiabBound).toBe(true);

    expect(res.staleRes.freshness.isStale).toBe(true);
    expect(res.staleRes.issues.some((i) => i.code === 'STALE_FILING')).toBe(true);
    expect(res.staleRes.issues.some((i) => i.code === 'RECEIPT_YEAR_MISMATCH')).toBe(true);

    expect(res.futureRes.issues.some((i) => i.code === 'FUTURE_FILING_DATE')).toBe(true);

    expect(res.mixedRes.ok).toBe(false);
    expect(res.mixedRes.issues.some((i) => i.code === 'MIXED_CORP_CODE')).toBe(true);
    expect(res.mixedRes.issues.some((i) => i.code === 'MIXED_FS_DIV')).toBe(true);
    expect(res.mixedRes.issues.some((i) => i.code === 'MIXED_BSNS_YEAR')).toBe(true);

    expect(res.boundsRes.ok).toBe(false);
    expect(res.boundsRes.consistencyChecks.currentAssetsBound).toBe(false);
    expect(res.boundsRes.consistencyChecks.currentLiabBound).toBe(false);
    expect(res.boundsRes.consistencyChecks.cashBound).toBe(false);
    expect(res.boundsRes.consistencyChecks.nonNegativeRevenue).toBe(false);
    expect(res.boundsRes.issues.some((i) => i.code === 'CURRENT_EXCEEDS_TOTAL_ASSETS')).toBe(true);
    expect(res.boundsRes.issues.some((i) => i.code === 'CURRENT_EXCEEDS_TOTAL_LIAB')).toBe(true);
    expect(res.boundsRes.issues.some((i) => i.code === 'CASH_EXCEEDS_ASSETS')).toBe(true);
    expect(res.boundsRes.issues.some((i) => i.code === 'NEGATIVE_REVENUE')).toBe(true);
    expect(['C', 'D']).toContain(res.boundsRes.dataQuality.grade);
  });

  test('4. Desktop & Mobile Performance Profiling Guard (DCL, load, #demo, 5-page nav & V61.1 observer budget)', async ({ page }, testInfo) => {
    await page.route('**/*.supabase.co/**', (route) => route.abort());
    await page.route('**/cdn.jsdelivr.net/**', (route) => route.abort());

    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForSelector('#fi59HeaderKpis .fi59-kpi-box', { state: 'attached' });

    const perf = await page.evaluate(async () => {
      const navEntry = performance.getEntriesByType('navigation')[0];
      const dcl = navEntry ? Math.round(navEntry.domContentLoadedEventEnd) : 0;
      const load = navEntry ? Math.round(navEntry.loadEventEnd) : 0;

      const t0 = performance.now();
      document.getElementById('demo')?.click();
      await new Promise((r) => setTimeout(r, 0));
      const demoMs = Math.round(performance.now() - t0);

      const t1 = performance.now();
      for (const target of ['statements', 'valuation', 'deep', 'research', 'overview']) {
        document.querySelector(`.sidebar .nav-item[data-target="${target}"]`)?.click();
      }
      await new Promise((r) => setTimeout(r, 0));
      const nav5Ms = Math.round(performance.now() - t1);

      return {
        dcl,
        load,
        demoMs,
        nav5Ms,
        bodyStyleCount: document.body.querySelectorAll('style').length,
        forcedReflowAvoided: window.fi61Perf?.stats?.forcedReflowAvoided || 0,
        activePageTargetsOnOverview: window.fi61Perf?.stats?.activePageTargets ?? -1,
      };
    });

    console.log(`[PERF ${testInfo.project.name}]`, JSON.stringify(perf));
    expect(perf.bodyStyleCount).toBe(0);
    expect(perf.forcedReflowAvoided).toBeGreaterThanOrEqual(1);
    expect(perf.activePageTargetsOnOverview).toBe(0);
    expect(perf.dcl).toBeLessThan(2500);
    expect(perf.load).toBeLessThan(3500);
    expect(perf.demoMs).toBeLessThan(500);
    expect(perf.nav5Ms).toBeLessThan(1000);
  });
});
