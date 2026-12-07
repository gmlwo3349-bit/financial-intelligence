/**
 * SEC EDGAR Authenticated Read-Only Server-Side Proxy (Reference Source — V70.0)
 *
 * IMPORTANT:
 * - REFERENCE SOURCE ONLY — NOT deployed to production Supabase Edge Functions without
 *   explicit owner approval and secret configuration (`SEC_EDGAR_USER_AGENT`).
 * - Zero paid APIs: talks exclusively to official public SEC EDGAR endpoints
 *   (`www.sec.gov`, `data.sec.gov`).
 * - Strictly read-only (`GET` / `OPTIONS` only). Fails closed when unauthenticated,
 *   when `SEC_EDGAR_USER_AGENT` is missing, or when CIK format is invalid.
 */

export interface SecProxyEnv {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SEC_EDGAR_USER_AGENT?: string;
  ALLOWED_ORIGINS?: string;
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://gmlwo3349-bit.github.io',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const CIK_RE = /^\d{1,10}$/;
const SEC_ENDPOINTS = {
  tickers: 'https://www.sec.gov/files/company_tickers.json',
  submissions: (cik10: string) => `https://data.sec.gov/submissions/CIK${cik10}.json`,
  companyfacts: (cik10: string) => `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik10}.json`,
};

export function padCik10(raw: string | null | undefined): string | null {
  const s = String(raw || '').trim();
  if (!CIK_RE.test(s)) return null;
  return s.padStart(10, '0');
}

function resolveAllowedOrigin(origin: string | null, env: SecProxyEnv): string | null {
  if (!origin) return null;
  const allow = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const list = allow.length ? allow : DEFAULT_ALLOWED_ORIGINS;
  return list.includes(origin) ? origin : null;
}

function jsonResponse(body: unknown, status: number, corsOrigin: string | null, extraHeaders?: Record<string, string>): Response {
  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': status === 200 ? 'private, max-age=300' : 'no-store',
    'x-fi-sec-proxy': 'v70.0-readonly',
    ...(extraHeaders || {}),
  };
  if (corsOrigin) {
    headers['access-control-allow-origin'] = corsOrigin;
    headers['vary'] = 'Origin';
  }
  return new Response(JSON.stringify(body), { status, headers });
}

async function verifySupabaseJwt(
  authHeader: string | null,
  env: SecProxyEnv,
  fetchImpl: typeof fetch,
): Promise<{ ok: boolean; userId?: string; reason?: string }> {
  if (!authHeader || !/^Bearer\s+\S+$/i.test(authHeader.trim())) {
    return { ok: false, reason: 'MISSING_BEARER_TOKEN' };
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return { ok: false, reason: 'AUTH_CONFIG_MISSING' };
  }
  const res = await fetchImpl(`${env.SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/user`, {
    method: 'GET',
    headers: {
      Authorization: authHeader.trim(),
      apikey: env.SUPABASE_ANON_KEY,
    },
  });
  if (!res.ok) {
    return { ok: false, reason: `AUTH_REJECTED_${res.status}` };
  }
  const user = await res.json().catch(() => null);
  if (!user || typeof user.id !== 'string') {
    return { ok: false, reason: 'AUTH_INVALID_USER' };
  }
  return { ok: true, userId: user.id };
}

/**
 * Route handler for `/api/sec/tickers`, `/api/sec/submissions?cik=...`,
 * and `/api/sec/companyfacts?cik=...`.
 */
export async function handleSecEdgarProxy(
  req: Request,
  env: SecProxyEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const origin = req.headers.get('origin');
  const corsOrigin = resolveAllowedOrigin(origin, env);

  if (req.method === 'OPTIONS') {
    if (origin && !corsOrigin) {
      return jsonResponse({ error: 'ORIGIN_NOT_ALLOWED' }, 403, null);
    }
    return new Response(null, {
      status: 204,
      headers: {
        ...(corsOrigin ? { 'access-control-allow-origin': corsOrigin, vary: 'Origin' } : {}),
        'access-control-allow-methods': 'GET, OPTIONS',
        'access-control-allow-headers': 'authorization, content-type, apikey',
        'access-control-max-age': '600',
      },
    });
  }

  if (req.method !== 'GET') {
    return jsonResponse({ error: 'METHOD_NOT_ALLOWED', allowed: ['GET'] }, 405, corsOrigin);
  }

  if (origin && !corsOrigin) {
    return jsonResponse({ error: 'ORIGIN_NOT_ALLOWED' }, 403, null);
  }

  const userAgent = (env.SEC_EDGAR_USER_AGENT || '').trim();
  if (!userAgent || userAgent.length < 8 || !userAgent.includes('@')) {
    // SEC fair-access policy requires descriptive User-Agent with contact email.
    return jsonResponse({ error: 'SEC_USER_AGENT_NOT_CONFIGURED' }, 503, corsOrigin);
  }

  const auth = await verifySupabaseJwt(req.headers.get('authorization'), env, fetchImpl);
  if (!auth.ok) {
    return jsonResponse({ error: 'UNAUTHORIZED', reason: auth.reason }, 401, corsOrigin);
  }

  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '');
  let targetUrl: string | null = null;
  let routeName = '';

  if (path.endsWith('/api/sec/tickers')) {
    routeName = 'tickers';
    targetUrl = SEC_ENDPOINTS.tickers;
  } else if (path.endsWith('/api/sec/submissions')) {
    const cik10 = padCik10(url.searchParams.get('cik'));
    if (!cik10) return jsonResponse({ error: 'INVALID_CIK' }, 400, corsOrigin);
    routeName = 'submissions';
    targetUrl = SEC_ENDPOINTS.submissions(cik10);
  } else if (path.endsWith('/api/sec/companyfacts')) {
    const cik10 = padCik10(url.searchParams.get('cik'));
    if (!cik10) return jsonResponse({ error: 'INVALID_CIK' }, 400, corsOrigin);
    routeName = 'companyfacts';
    targetUrl = SEC_ENDPOINTS.companyfacts(cik10);
  } else {
    return jsonResponse({ error: 'NOT_FOUND' }, 404, corsOrigin);
  }

  const upstream = await fetchImpl(targetUrl, {
    method: 'GET',
    headers: {
      'User-Agent': userAgent,
      Accept: 'application/json',
    },
  });

  if (!upstream.ok) {
    return jsonResponse(
      { error: 'SEC_UPSTREAM_ERROR', route: routeName, upstreamStatus: upstream.status },
      upstream.status === 404 ? 404 : 502,
      corsOrigin,
    );
  }

  const payload = await upstream.text();
  return new Response(payload, {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'private, max-age=300',
      'x-fi-sec-proxy': 'v70.0-readonly',
      'x-fi-sec-source': targetUrl,
      ...(corsOrigin ? { 'access-control-allow-origin': corsOrigin, vary: 'Origin' } : {}),
    },
  });
}
