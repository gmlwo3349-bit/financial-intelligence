/**
 * Standalone SEC EDGAR Edge Function (`fi-api-sec`) — Deployable Deno Entrypoint (V70.2)
 *
 * ISOLATION & SAFETY:
 * - Deployed as a SEPARATE Supabase Edge Function (`fi-api-sec`), leaving the existing
 *   production `fi-api` function and Open DART integration 100% UNCHANGED.
 * - Zero paid APIs: talks exclusively to official public SEC EDGAR endpoints
 *   (`www.sec.gov`, `data.sec.gov`).
 * - Strictly read-only (`GET` / `POST { path, params }` / `OPTIONS`).
 * - Requires authenticated Supabase user JWT, CORS origin allowlist, valid 10-digit CIK,
 *   and `SEC_EDGAR_USER_AGENT` secret (fails closed `503` if unconfigured).
 * - Built-in SEC fair-access sliding-window rate limiter (default <= 8 req/sec),
 *   bounded per-isolate TTL cache, and exponential backoff retries on transient 429/5xx.
 * - DO NOT deploy without explicit owner approval.
 */

interface SecEnv {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SEC_EDGAR_USER_AGENT?: string;
  ALLOWED_ORIGINS?: string;
  SEC_RATE_LIMIT_RPS?: string;
}

const FUNCTION_NAME = 'fi-api-sec';
const VERSION = '70.2.1';
const CIK_RE = /^\d{1,10}$/;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const DEFAULT_ALLOWED_ORIGINS = [
  'https://gmlwo3349-bit.github.io',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];
const ROUTE_TTL_MS: Record<string, number> = {
  tickers: 3_600_000,      // 1 hour
  submissions: 300_000,    // 5 minutes
  companyfacts: 900_000,   // 15 minutes
};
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

class SlidingWindowRateLimiter {
  private hits: number[] = [];
  constructor(private readonly maxRps: number = 8) {}
  tryAcquire(nowMs = Date.now()): { allowed: boolean; retryAfterMs: number } {
    const cutoff = nowMs - 1000;
    while (this.hits.length && this.hits[0] <= cutoff) this.hits.shift();
    if (this.hits.length >= this.maxRps) {
      return { allowed: false, retryAfterMs: Math.max(50, 1000 - (nowMs - this.hits[0])) };
    }
    this.hits.push(nowMs);
    return { allowed: true, retryAfterMs: 0 };
  }
}

interface CacheItem {
  body: string;
  sourceUrl: string;
  expiresAt: number;
}

class BoundedTtlCache {
  private store = new Map<string, CacheItem>();
  constructor(private readonly maxEntries: number = 256) {}
  get(key: string, nowMs = Date.now()): CacheItem | null {
    const item = this.store.get(key);
    if (!item) return null;
    if (item.expiresAt <= nowMs) {
      this.store.delete(key);
      return null;
    }
    return item;
  }
  set(key: string, body: string, sourceUrl: string, ttlMs: number, nowMs = Date.now()): void {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) this.store.delete(oldest);
    }
    this.store.set(key, { body, sourceUrl, expiresAt: nowMs + ttlMs });
  }
}

const limiter = new SlidingWindowRateLimiter(8);
const cache = new BoundedTtlCache(256);

function resolveAllowedOrigin(origin: string | null, env: SecEnv): string | null {
  if (!origin) return null;
  const custom = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allow = custom.length ? custom : DEFAULT_ALLOWED_ORIGINS;
  return allow.includes(origin) ? origin : null;
}

function jsonResp(
  body: unknown,
  status: number,
  corsOrigin: string | null,
  extra?: Record<string, string>,
): Response {
  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': status === 200 ? 'private, max-age=300' : 'no-store',
    'x-fi-sec-function': `${FUNCTION_NAME}/${VERSION}`,
    ...(extra || {}),
  };
  if (corsOrigin) {
    headers['access-control-allow-origin'] = corsOrigin;
    headers['vary'] = 'Origin';
  }
  return new Response(JSON.stringify(body), { status, headers });
}

async function verifySupabaseJwt(
  authHeader: string | null,
  env: SecEnv,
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
  if (!res.ok) return { ok: false, reason: `AUTH_REJECTED_${res.status}` };
  const user = await res.json().catch(() => null);
  if (!user || typeof user.id !== 'string') return { ok: false, reason: 'AUTH_INVALID_USER' };
  return { ok: true, userId: user.id };
}

async function fetchSecWithRetry(
  targetUrl: string,
  userAgent: string,
  fetchImpl: typeof fetch,
  rateLimiter: SlidingWindowRateLimiter,
  maxRetries = 2,
): Promise<{ response: Response; attempts: number; rateLimitedOnRetry?: boolean }> {
  let attempt = 0;
  let lastRes: Response | null = null;
  while (attempt <= maxRetries) {
    if (attempt > 0) {
      // Every retry attempt must also acquire a rate-limiter slot to respect SEC fair-access limits
      let slot = rateLimiter.tryAcquire();
      if (!slot.allowed) {
        await new Promise((r) => setTimeout(r, slot.retryAfterMs));
        slot = rateLimiter.tryAcquire();
        if (!slot.allowed) {
          return {
            response: new Response(JSON.stringify({ error: 'RATE_LIMIT_EXCEEDED_ON_RETRY' }), {
              status: 429,
              headers: { 'retry-after': String(Math.max(1, Math.ceil(slot.retryAfterMs / 1000))) },
            }),
            attempts: attempt,
            rateLimitedOnRetry: true,
          };
        }
      }
    }
    attempt++;
    const res = await fetchImpl(targetUrl, {
      method: 'GET',
      headers: { 'User-Agent': userAgent, Accept: 'application/json' },
    });
    lastRes = res;
    if (res.ok || !RETRYABLE_STATUSES.has(res.status) || attempt > maxRetries) {
      return { response: res, attempts: attempt };
    }
    const retryAfterSec = Number(res.headers.get('retry-after') || '');
    const delayMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
      ? Math.min(5000, retryAfterSec * 1000)
      : 250 * Math.pow(2, attempt - 1);
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return { response: lastRes as Response, attempts: attempt };
}

export async function handleStandaloneSecRequest(
  req: Request,
  env: SecEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const origin = req.headers.get('origin');
  const corsOrigin = resolveAllowedOrigin(origin, env);

  if (req.method === 'OPTIONS') {
    if (origin && !corsOrigin) return jsonResp({ error: 'ORIGIN_NOT_ALLOWED' }, 403, null);
    return new Response(null, {
      status: 204,
      headers: {
        ...(corsOrigin ? { 'access-control-allow-origin': corsOrigin, vary: 'Origin' } : {}),
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'authorization, content-type, apikey',
        'access-control-max-age': '600',
      },
    });
  }

  if (origin && !corsOrigin) {
    return jsonResp({ error: 'ORIGIN_NOT_ALLOWED' }, 403, null);
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResp({ error: 'METHOD_NOT_ALLOWED', allowed: ['GET', 'POST', 'OPTIONS'] }, 405, corsOrigin);
  }

  // Resolve route + params from either `POST { path, params }` or direct `GET /api/sec/*`
  let routePath = '';
  let params: Record<string, string> = {};
  const url = new URL(req.url);
  if (req.method === 'POST') {
    const body = await req.json().catch(() => null);
    routePath = typeof body?.path === 'string' ? body.path.trim() : '';
    if (body?.params && typeof body.params === 'object') {
      for (const [k, v] of Object.entries(body.params)) {
        if (v !== null && v !== undefined) params[k] = String(v);
      }
    }
  } else {
    routePath = url.pathname.replace(/\/+$/, '');
    for (const [k, v] of url.searchParams.entries()) params[k] = v;
  }

  const auth = await verifySupabaseJwt(req.headers.get('authorization'), env, fetchImpl);
  if (!auth.ok) {
    return jsonResp({ error: 'UNAUTHORIZED', reason: auth.reason }, 401, corsOrigin);
  }

  const userAgent = (env.SEC_EDGAR_USER_AGENT || '').trim();
  const uaValid = userAgent.length >= 8 && userAgent.includes('@');

  if (routePath.endsWith('/api/sec/status')) {
    return jsonResp(
      { ok: true, function: FUNCTION_NAME, version: VERSION, secConfigured: uaValid, rateLimitRps: 8 },
      200,
      corsOrigin,
    );
  }

  if (!uaValid) {
    return jsonResp({ error: 'SEC_USER_AGENT_NOT_CONFIGURED' }, 503, corsOrigin);
  }

  let routeName = '';
  let targetUrl = '';
  let cacheKey = '';

  if (routePath.endsWith('/api/sec/tickers')) {
    routeName = 'tickers';
    targetUrl = SEC_ENDPOINTS.tickers;
    cacheKey = 'tickers';
  } else if (routePath.endsWith('/api/sec/submissions')) {
    const cik10 = padCik10(params.cik);
    if (!cik10) return jsonResp({ error: 'INVALID_CIK' }, 400, corsOrigin);
    routeName = 'submissions';
    targetUrl = SEC_ENDPOINTS.submissions(cik10);
    cacheKey = `submissions:${cik10}`;
  } else if (routePath.endsWith('/api/sec/companyfacts')) {
    const cik10 = padCik10(params.cik);
    if (!cik10) return jsonResp({ error: 'INVALID_CIK' }, 400, corsOrigin);
    routeName = 'companyfacts';
    targetUrl = SEC_ENDPOINTS.companyfacts(cik10);
    cacheKey = `companyfacts:${cik10}`;
  } else {
    return jsonResp({ error: 'ROUTE_NOT_FOUND', path: routePath }, 404, corsOrigin);
  }

  const cached = cache.get(cacheKey);
  if (cached) {
    return new Response(cached.body, {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'private, max-age=300',
        'x-fi-sec-function': `${FUNCTION_NAME}/${VERSION}`,
        'x-fi-sec-cache': 'HIT',
        'x-fi-sec-source': cached.sourceUrl,
        ...(corsOrigin ? { 'access-control-allow-origin': corsOrigin, vary: 'Origin' } : {}),
      },
    });
  }

  const slot = limiter.tryAcquire();
  if (!slot.allowed) {
    const retrySec = Math.max(1, Math.ceil(slot.retryAfterMs / 1000));
    return jsonResp(
      { error: 'RATE_LIMIT_EXCEEDED', retryAfterSeconds: retrySec },
      429,
      corsOrigin,
      { 'retry-after': String(retrySec) },
    );
  }

  const { response: upstream, attempts } = await fetchSecWithRetry(targetUrl, userAgent, fetchImpl, limiter, 2);
  if (!upstream.ok) {
    const status = upstream.status === 404 ? 404 : upstream.status === 429 ? 429 : 502;
    return jsonResp(
      { error: 'SEC_UPSTREAM_ERROR', route: routeName, upstreamStatus: upstream.status, attempts },
      status,
      corsOrigin,
    );
  }

  const payload = await upstream.text();
  cache.set(cacheKey, payload, targetUrl, ROUTE_TTL_MS[routeName] || 300_000);

  return new Response(payload, {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'private, max-age=300',
      'x-fi-sec-function': `${FUNCTION_NAME}/${VERSION}`,
      'x-fi-sec-cache': 'MISS',
      'x-fi-sec-attempts': String(attempts),
      'x-fi-sec-source': targetUrl,
      ...(corsOrigin ? { 'access-control-allow-origin': corsOrigin, vary: 'Origin' } : {}),
    },
  });
}

// Deno Edge Function entrypoint (runs automatically when deployed to Supabase Edge Functions)
declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') {
  Deno.serve((req: Request) =>
    handleStandaloneSecRequest(req, {
      SUPABASE_URL: Deno.env.get('SUPABASE_URL'),
      SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
      SEC_EDGAR_USER_AGENT: Deno.env.get('SEC_EDGAR_USER_AGENT'),
      ALLOWED_ORIGINS: Deno.env.get('ALLOWED_ORIGINS'),
      SEC_RATE_LIMIT_RPS: Deno.env.get('SEC_RATE_LIMIT_RPS'),
    }),
  );
}
