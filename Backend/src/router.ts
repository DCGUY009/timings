import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthedUser } from './supabase';

export interface Context {
  request: Request;
  url: URL;
  params: Record<string, string>;
  requestId: string;
  /** Present on authenticated routes */
  user: AuthedUser;
  /** Database client acting as `user` (RLS enforced) */
  db: SupabaseClient;
}

export type Handler = (ctx: Context) => Promise<Response> | Response;

export interface Route {
  method: string;
  pattern: RegExp;
  keys: string[];
  handler: Handler;
  auth: boolean;
}

/** Compile "/v1/routines/:id" into a matcher. */
export function route(method: string, path: string, handler: Handler, opts: { auth?: boolean } = {}): Route {
  const keys: string[] = [];
  const source = path
    .split('/')
    .map((part) => {
      if (part.startsWith(':')) {
        keys.push(part.slice(1));
        return '([^/]+)';
      }
      return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { method, pattern: new RegExp(`^${source}/?$`), keys, handler, auth: opts.auth ?? true };
}

export type MatchResult =
  | { kind: 'match'; route: Route; params: Record<string, string> }
  | { kind: 'method-not-allowed'; allowed: string[] }
  | { kind: 'not-found' };

export function match(routes: Route[], method: string, path: string): MatchResult {
  const allowed: string[] = [];
  for (const r of routes) {
    const m = r.pattern.exec(path);
    if (!m) continue;
    if (r.method !== method) {
      allowed.push(r.method);
      continue;
    }
    const params: Record<string, string> = {};
    r.keys.forEach((key, i) => {
      params[key] = decodeURIComponent(m[i + 1] ?? '');
    });
    return { kind: 'match', route: r, params };
  }
  return allowed.length ? { kind: 'method-not-allowed', allowed } : { kind: 'not-found' };
}

/**
 * Vercel rewrites every path to /api; the original path is preserved in the
 * request URL. Strip an optional "/api" prefix so both
 * https://api.timings.online/v1/... and https://<app>/api/v1/... work.
 */
export function normalizePath(url: URL): string {
  let path = url.pathname.replace(/\/{2,}/g, '/');
  if (path === '/api' || path.startsWith('/api/')) path = path.slice(4) || '/';
  return path;
}
