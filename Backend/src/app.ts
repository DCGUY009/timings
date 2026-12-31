import { randomUUID } from 'node:crypto';
import { getEnv } from './env';
import { corsHeaders, HttpError, json, unauthorized } from './http';
import { match, normalizePath, route, type Context, type Route } from './router';
import { authenticate, bearerToken, createUserClient } from './supabase';
import { pushConfig, sendPush } from './push';
import * as h from './routes/handlers';
import * as watch from './routes/watch';

export const routes: Route[] = [
  route('GET', '/', h.health, { auth: false }),
  route('GET', '/v1/health', h.health, { auth: false }),

  route('GET', '/v1/bootstrap', h.bootstrap),
  route('PATCH', '/v1/profile', h.updateProfile),

  route('PUT', '/v1/routines/:id', h.saveRoutine),
  route('DELETE', '/v1/routines/:id', h.deleteRoutine),
  route('PATCH', '/v1/routines/:id/checklist/:itemId', h.setRoutineChecklistItem),

  route('PATCH', '/v1/checklist/:itemId', h.setGlobalChecklistItem),

  route('POST', '/v1/sessions', h.logSession),
  route('GET', '/v1/sessions', h.listSessions),
  route('DELETE', '/v1/sessions', h.clearHistory),

  route('POST', '/v1/workspace/reset', h.resetWorkspace),
  route('DELETE', '/v1/account', h.deleteAccount),
  route('POST', '/v1/audio/migrate-legacy', h.migrateLegacyAudio),

  route('POST', '/v1/watch/pairings', watch.createPairing, { auth: false }),
  route('POST', '/v1/watch/pairings/claim', watch.claimPairing, { auth: false }),
  route('GET', '/v1/watch/pairings/:code', watch.getPairing, { auth: false }),
  route('POST', '/v1/watch/pairings/:code/approve', watch.approvePairing, { auth: false }),

  route('PUT', '/v1/reminders/:routineId', h.saveReminder),
  route('DELETE', '/v1/reminders/:routineId', h.deleteReminder),
  route('GET', '/v1/push/config', pushConfig, { auth: false }),
  route('PUT', '/v1/push/subscription', h.savePushSubscription),
  route('DELETE', '/v1/push/subscription', h.deletePushSubscription),
  route('PUT', '/v1/push/alerts', h.setRoutineAlerts),
  route('POST', '/v1/push/send', sendPush, { auth: false }), // checks its own secret
];

function withHeaders(response: Response, headers: Record<string, string>): Response {
  const merged = new Headers(response.headers);
  for (const [k, v] of Object.entries(headers)) merged.set(k, v);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: merged });
}

/** Single entry point for every request (Vercel function and local dev server). */
export async function handleRequest(request: Request): Promise<Response> {
  const requestId = request.headers.get('x-request-id')?.slice(0, 64) || randomUUID();
  const started = Date.now();
  const url = new URL(request.url);
  const path = normalizePath(url);
  const method = request.method.toUpperCase();

  let cors: Record<string, string> = { vary: 'Origin' };
  let response: Response;

  try {
    const env = getEnv();
    cors = corsHeaders(request.headers.get('origin'), env.allowedOrigins);

    if (method === 'OPTIONS') {
      response = new Response(null, { status: 204 });
    } else {
      const found = match(routes, method === 'HEAD' ? 'GET' : method, path);
      if (found.kind === 'not-found') throw new HttpError(404, `No route for ${method} ${path}`, 'not_found');
      if (found.kind === 'method-not-allowed') {
        throw new HttpError(405, `Method ${method} not allowed`, 'method_not_allowed', { allowed: found.allowed });
      }

      const ctx = { request, url, params: found.params, requestId } as Context;
      if (found.route.auth) {
        const token = bearerToken(request);
        if (!token) throw unauthorized();
        ctx.user = await authenticate(token);
        ctx.db = createUserClient(token);
      }
      response = await found.route.handler(ctx);
    }
  } catch (err) {
    if (err instanceof HttpError) {
      if (err.status >= 500) console.error(`[${requestId}] ${method} ${path} -> ${err.status}`, err.message, err.details);
      response = json(
        { error: { code: err.code, message: err.message, ...(err.status < 500 && err.details ? { details: err.details } : {}) } },
        err.status,
      );
    } else {
      console.error(`[${requestId}] ${method} ${path} -> unhandled`, err);
      response = json({ error: { code: 'internal', message: 'Something went wrong on our side, please try again' } }, 500);
    }
  }

  if (process.env.NODE_ENV !== 'test') {
    console.log(`[${requestId}] ${method} ${path} ${response.status} ${Date.now() - started}ms`);
  }
  return withHeaders(response, { ...cors, 'x-request-id': requestId });
}
