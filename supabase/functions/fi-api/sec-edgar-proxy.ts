/**
 * SEC EDGAR Authenticated Read-Only Server-Side Proxy (Reference Source — V70.1)
 *
 * IMPORTANT:
 * - REFERENCE SOURCE ONLY — NOT deployed to production Supabase Edge Functions without
 *   explicit owner approval and secret configuration (`SEC_EDGAR_USER_AGENT`).
 * - See `docs/SEC_PROXY_DEPLOYMENT_AND_ROLLBACK_V701.md` for operator deployment & rollback steps.
 * - Zero paid APIs: talks exclusively to official public SEC EDGAR endpoints
 *   (`www.sec.gov`, `data.sec.gov`).
 * - Strictly read-only (`GET` / `OPTIONS` only). Includes SEC fair-access rate limiting
 *   (<= 8 req/sec default), bounded TTL caching, and exponential backoff retries on
 *   transient 429/5xx responses.
 */

export interface SecProxyEnv {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SEC_EDGAR_USER_AGENT?: string;
  ALLOWED_ORIGINS?: string;
  SEC_RATE_LIMIT_RPS?: string;
}

export interface SecProxyRuntimeOptions {
  maxRequestsPerSecond?: number;
  maxRetries?: number;
  baseRetryDelayMs?: number;
  maxCacheEntries?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://gmlwo3349-bit.github.io',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const CIK_RE = /^\d{1,10}$/;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const ROUTE_TTL_MS: Record<string, number> = {
  tickers: 3600_000,      // 1 hour
  submissions: 300_000,   // 5 minutes
  companyfacts: 900_000,  // 15 minutes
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

/**
 * Per-isolate sliding-window rate limiter enforcing SEC fair-access policy
 * (default <= 8 req/s, safely below SEC's 10 req/s guideline).
 */
export class SecRateLimiter {
  private timestamps: number[] = [];
  constructor(
    private readonly maxPerSecond: number = 8,
    private readonly now: () => number = () => Date.now(),
  ) {}

  tryAcquire(): { allowed: boolean; retryAfterMs: number } {
    const t = this.now();
    const cutoff = t - 1000;
    while (this.timestamps.length && this.timestamps[0] <= cutoff) {
      this.timestamps.shift();
    }
    if (this.timestamps.length >= this.maxPerSecond) {
      const retryAfterMs = Math.max(50, 1000 - (t - this.timestamps[0]));
      return { allowed: false, retryAfterMs };
    }
    this.timestamps.push(t);
    return { allowed: true, retryAfterMs: 0 };
  }
}

interface CacheEntry {
  body: string;
  sourceUrl: string;
  expiresAt: number;
}

/**
 * Bounded per-isolate TTL cache to avoid redundant SEC EDGAR upstream calls.
 */
export class SecTtlCache {
  private map = new Map<string, CacheEntry>();
  constructor(
    private readonly maxEntries: number = 256,
    private readonly now: () => number = () => Date.now(),
  ) {}

  get(key: string): CacheEntry | null {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.map.delete(key);
      return null;
    }
    return entry;
  }

  set(key: string, body: string, sourceUrl: string, ttlMs: number): void {
    if (this.map.size >= this.maxEntries && !this.map.has(key)) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
    this.map.set(key, { body, sourceUrl, expiresAt: this.now() + ttlMs });
  }
}

const defaultRateLimiter = new SecRateLimiter(8);
const defaultCache = new SecTtlCache(256);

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
    'x-fi-sec-proxy': 'v70.1-readonly',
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

async function fetchSecWithRetry(
  targetUrl: string,
  userAgent: string,
  fetchImpl: typeof fetch,
  opts: { maxRetries: number; baseRetryDelayMs: number; sleep: (ms: number) => Promise<void> },
): Promise<{ response: Response; attempts: number }> {
  let attempt = 0;
  let lastRes: Response | null = null;
  while (attempt <= opts.maxRetries) {
    attempt++;
    const res = await fetchImpl(targetUrl, {
      method: 'GET',
      headers: {
        'User-Agent': userAgent,
        Accept: 'application/json',
      },
    });
    lastRes = res;
    if (res.ok || !RETRYABLE_STATUSES.has(res.status) || attempt > opts.maxRetries) {
      return { response: res, attempts: attempt };
    }
    const retryAfterSec = Number(res.headers.get('retry-after') || '');
    const delayMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
      ? Math.min(5000, retryAfterSec * 1000)
      : opts.baseRetryDelayMs * Math.pow(2, attempt - 1);
    await opts.sleep(delayMs);
  }
  return { response: lastRes as Response, attempts: attempt };
}

/**
 * Route handler for `/api/sec/tickers`, `/api/sec/submissions?cik=...`,
 * and `/api/sec/companyfacts?cik=...`.
 */
export async function handleSecEdgarProxy(
  req: Request,
  env: SecProxyEnv,
  fetchImpl: typeof fetch = fetch,
  runtimeOpts?: SecProxyRuntimeOptions,
  state?: { limiter?: SecRateLimiter; cache?: SecTtlCache },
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
  let cacheKey = '';

  if (path.endsWith('/api/sec/tickers')) {
    routeName = 'tickers';
    targetUrl = SEC_ENDPOINTS.tickers;
    cacheKey = 'tickers';
  } else if (path.endsWith('/api/sec/submissions')) {
    const cik10 = padCik10(url.searchParams.get('cik'));
    if (!cik10) return jsonResponse({ error: 'INVALID_CIK' }, 400, corsOrigin);
    routeName = 'submissions';
    targetUrl = SEC_ENDPOINTS.submissions(cik10);
    cacheKey = `submissions:${cik10}`;
  } else if (path.endsWith('/api/sec/companyfacts')) {
    const cik10 = padCik10(url.searchParams.get('cik'));
    if (!cik10) return jsonResponse({ error: 'INVALID_CIK' }, 400, corsOrigin);
    routeName = 'companyfacts';
    targetUrl = SEC_ENDPOINTS.companyfacts(cik10);
    cacheKey = `companyfacts:${cik10}`;
  } else {
    return jsonResponse({ error: 'NOT_FOUND' }, 404, corsOrigin);
  }

  const cache = state?.cache || defaultCache;
  const cached = cache.get(cacheKey);
  if (cached) {
    return new Response(cached.body, {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'private, max-age=300',
        'x-fi-sec-proxy': 'v70.1-readonly',
        'x-fi-sec-cache': 'HIT',
        'x-fi-sec-source': cached.sourceUrl,
        ...(corsOrigin ? { 'access-control-allow-origin': corsOrigin, vary: 'Origin' } : {}),
      },
    });
  }

  const limiter = state?.limiter || defaultRateLimiter;
  const slot = limiter.tryAcquire();
  if (!slot.allowed) {
    const retrySec = Math.max(1, Math.ceil(slot.retryAfterMs / 1000));
    return jsonResponse(
      { error: 'RATE_LIMIT_EXCEEDED', retryAfterSeconds: retrySec },
      429,
      corsOrigin,
      { 'retry-after': String(retrySec) },
    );
  }

  const sleep = runtimeOpts?.sleep || ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const { response: upstream, attempts } = await fetchSecWithRetry(targetUrl, userAgent, fetchImpl, {
    maxRetries: runtimeOpts?.maxRetries ?? 2,
    baseRetryDelayMs: runtimeOpts?.baseRetryDelayMs ?? 250,
    sleep,
  });

  if (!upstream.ok) {
    const status = upstream.status === 404 ? 404 : upstream.status === 429 ? 429 : 502;
    return jsonResponse(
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
      'x-fi-sec-proxy': 'v70.1-readonly',
      'x-fi-sec-cache': 'MISS',
      'x-fi-sec-attempts': String(attempts),
      'x-fi-sec-source': targetUrl,
      ...(corsOrigin ? { 'access-control-allow-origin': corsOrigin, vary: 'Origin' } : {}),
    },
  });
}
