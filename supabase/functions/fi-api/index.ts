/**
 * Financial Intelligence Unified Edge Function Router (Reference Source — V70.2)
 *
 * IMPORTANT:
 * - REFERENCE SOURCE ONLY — NOT deployed to production Supabase Edge Functions without
 *   explicit owner approval, live-bundle diff verification, and secret configuration.
 * - Preserves all 5 existing `fi-api` POST JSON `{ path, params }` routes used by `index.html`:
 *     - `/api/status`
 *     - `/api/search`
 *     - `/api/financials`
 *     - `/api/market`
 *     - `/api/audit-opinion`
 * - Integrates 3 authenticated read-only SEC EDGAR routes (supporting both `POST { path, params }`
 *   matching `fiCloudApi` in `index.html` and direct `GET /api/sec/*`):
 *     - `/api/sec/tickers`
 *     - `/api/sec/submissions`
 *     - `/api/sec/companyfacts`
 * - Zero paid APIs. See `docs/SEC_PRODUCTION_READINESS_V702.md` and
 *   `docs/SEC_PROXY_DEPLOYMENT_AND_ROLLBACK_V701.md` for isolated deployment & rollback.
 */

import {
  handleSecEdgarProxy,
  SecProxyEnv,
  SecProxyRuntimeOptions,
  SecRateLimiter,
  SecTtlCache,
} from './sec-edgar-proxy.ts';
import {
  AI_DISCLOSURE_BUILD_LOCK,
  AI_DISCLOSURE_SPEC,
  AiDisclosureDeps,
  AiDisclosureEnv,
  handleAiDisclosureProxy,
} from './ai-disclosure-proxy.ts';

export interface FiApiEnv extends SecProxyEnv, AiDisclosureEnv {
  DART_API_KEY?: string;
}

export type LegacyDartHandler = (
  path: string,
  params: Record<string, string>,
  req: Request,
  env: FiApiEnv,
) => Promise<Response>;

const EXISTING_DART_ROUTES = new Set([
  '/api/status',
  '/api/search',
  '/api/financials',
  '/api/market',
  '/api/audit-opinion',
]);

const SEC_ROUTES = new Set([
  '/api/sec/tickers',
  '/api/sec/submissions',
  '/api/sec/companyfacts',
]);

const AI_DISCLOSURE_ROUTES = new Set([
  '/api/ai/disclosure-analyze',
  '/api/ai/disclosure-status',
]);

function corsHeaders(origin: string | null, env: FiApiEnv): Record<string, string> {
  const allow = (env.ALLOWED_ORIGINS || 'https://gmlwo3349-bit.github.io,http://localhost:4173,http://127.0.0.1:4173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const h: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'x-fi-api-router': 'v70.2',
  };
  if (origin && allow.includes(origin)) {
    h['access-control-allow-origin'] = origin;
    h['vary'] = 'Origin';
  }
  return h;
}

/**
 * Default legacy Open DART route status/passthrough handler.
 * When integrating with the live `fi-api` deployment, pass the existing verified
 * DART handler as `legacyDartHandler` so zero DART behavior changes.
 */
async function defaultLegacyDartHandler(
  routePath: string,
  _params: Record<string, string>,
  req: Request,
  env: FiApiEnv,
): Promise<Response> {
  const origin = req.headers.get('origin');
  if (routePath === '/api/status') {
    return new Response(
      JSON.stringify({
        ok: true,
        configured: Boolean((env.DART_API_KEY || '').trim()),
        secConfigured: Boolean((env.SEC_EDGAR_USER_AGENT || '').trim()),
        routerVersion: '70.2.0',
      }),
      { status: 200, headers: corsHeaders(origin, env) },
    );
  }
  return new Response(
    JSON.stringify({
      error: 'LEGACY_DART_HANDLER_REQUIRED',
      route: routePath,
      note: 'Attach existing verified production Open DART handler before deploying fi-api.',
    }),
    { status: 501, headers: corsHeaders(origin, env) },
  );
}

/**
 * Unified `fi-api` request router supporting:
 * 1) `POST /functions/v1/fi-api` with `{ path, params }` (exact `index.html` `fiCloudApi` contract)
 * 2) `GET /functions/v1/fi-api/api/sec/*` (direct REST SEC routes)
 * 3) `OPTIONS` CORS preflight
 */
export async function handleFiApiRequest(
  req: Request,
  env: FiApiEnv,
  deps?: {
    fetchImpl?: typeof fetch;
    legacyDartHandler?: LegacyDartHandler;
    secRuntime?: SecProxyRuntimeOptions;
    secState?: { limiter?: SecRateLimiter; cache?: SecTtlCache };
    aiDisclosureDeps?: AiDisclosureDeps;
  },
): Promise<Response> {
  const origin = req.headers.get('origin');
  const fetchImpl = deps?.fetchImpl || fetch;
  const legacyHandler = deps?.legacyDartHandler || defaultLegacyDartHandler;

  if (req.method === 'OPTIONS') {
    const h = corsHeaders(origin, env);
    if (origin && !h['access-control-allow-origin']) {
      return new Response(JSON.stringify({ error: 'ORIGIN_NOT_ALLOWED' }), { status: 403, headers: h });
    }
    return new Response(null, {
      status: 204,
      headers: {
        ...(h['access-control-allow-origin'] ? { 'access-control-allow-origin': h['access-control-allow-origin'], vary: 'Origin' } : {}),
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'authorization, content-type, apikey',
        'access-control-max-age': '600',
      },
    });
  }

  const reqUrl = new URL(req.url);
  const urlPath = reqUrl.pathname.replace(/\/+$/, '');

  // Direct GET /api/sec/* -> delegate to SEC proxy
  if (req.method === 'GET' && (urlPath.endsWith('/api/sec/tickers') || urlPath.endsWith('/api/sec/submissions') || urlPath.endsWith('/api/sec/companyfacts'))) {
    return handleSecEdgarProxy(req, env, fetchImpl, deps?.secRuntime, deps?.secState);
  }

  // Standard `fiCloudApi` POST `{ path, params }` contract
  if (req.method === 'POST') {
    const body = await req.json().catch(() => null);
    const routePath = typeof body?.path === 'string' ? body.path.trim() : '';
    const params: Record<string, string> = {};
    if (body?.params && typeof body.params === 'object') {
      for (const [k, v] of Object.entries(body.params)) {
        if (v !== null && v !== undefined) params[k] = String(v);
      }
    }

    if (SEC_ROUTES.has(routePath)) {
      const qs = new URLSearchParams(params).toString();
      const syntheticUrl = `${reqUrl.origin}/functions/v1/fi-api${routePath}${qs ? '?' + qs : ''}`;
      const secReq = new Request(syntheticUrl, {
        method: 'GET',
        headers: req.headers,
      });
      return handleSecEdgarProxy(secReq, env, fetchImpl, deps?.secRuntime, deps?.secState);
    }

    if (AI_DISCLOSURE_ROUTES.has(routePath)) {
      const buildLockState = (env.AI_DISCLOSURE_BUILD_LOCK || AI_DISCLOSURE_BUILD_LOCK.defaultState).trim();
      const unlocked = buildLockState === AI_DISCLOSURE_BUILD_LOCK.unlockRequiredValue;
      if (routePath === '/api/ai/disclosure-status') {
        return new Response(
          JSON.stringify({
            ok: true,
            enabled: false,
            buildLockState,
            liveCallsBlocked: !unlocked,
            configured: Boolean(unlocked && (env.GEMINI_API_KEY || '').trim() && deps?.aiDisclosureDeps),
            defaultModel: AI_DISCLOSURE_SPEC.models.defaultModel,
            schemaVersion: AI_DISCLOSURE_SPEC.schemaVersion,
            promptVersion: AI_DISCLOSURE_SPEC.promptVersion,
            monthlyCapKrw: AI_DISCLOSURE_SPEC.budgetDefaults.monthlyCapKrw,
            verificationMode: AI_DISCLOSURE_SPEC.verificationMode,
            liveEvaluationStatus: AI_DISCLOSURE_SPEC.liveEvaluationStatus,
          }),
          { status: 200, headers: corsHeaders(origin, env) },
        );
      }
      if (!unlocked || !deps?.aiDisclosureDeps) {
        return new Response(
          JSON.stringify({
            error: !unlocked ? 'AI_DISCLOSURE_BUILD_LOCKED' : 'AI_DISCLOSURE_ADAPTER_UNCONFIGURED',
            buildLockState,
            detail: 'AI Disclosure Intelligence is disabled by default until Phase 2/3 owner approval.',
          }),
          { status: 503, headers: corsHeaders(origin, env) },
        );
      }
      const aiReq = new Request(req.url, {
        method: 'POST',
        headers: req.headers,
        body: JSON.stringify(body?.params ?? {}),
      });
      return handleAiDisclosureProxy(aiReq, env, deps.aiDisclosureDeps);
    }

    if (EXISTING_DART_ROUTES.has(routePath)) {
      return legacyHandler(routePath, params, req, env);
    }

    return new Response(
      JSON.stringify({ error: 'ROUTE_NOT_FOUND', path: routePath }),
      { status: 404, headers: corsHeaders(origin, env) },
    );
  }

  return new Response(
    JSON.stringify({ error: 'METHOD_NOT_ALLOWED', allowed: ['GET', 'POST', 'OPTIONS'] }),
    { status: 405, headers: corsHeaders(origin, env) },
  );
}
