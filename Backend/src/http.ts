/** HTTP primitives shared by every route: errors, JSON responses, CORS. */

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code: string = 'error',
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new HttpError(400, message, 'bad_request', details);
export const unauthorized = (message = 'Sign in required') => new HttpError(401, message, 'unauthorized');
export const notFound = (message = 'Not found') => new HttpError(404, message, 'not_found');

export function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  });
}

export const noContent = () => new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });

const MAX_BODY_BYTES = 1_000_000;

export async function readJson(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) throw new HttpError(413, 'Request body too large', 'payload_too_large');

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new HttpError(413, 'Request body too large', 'payload_too_large');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw badRequest('Request body must be valid JSON');
  }
}

/** Turn "https://a.com, https://*.vercel.app" into matchers. */
export function parseAllowedOrigins(raw: string | undefined): RegExp[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .map((pattern) => {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*');
      return new RegExp(`^${escaped}$`, 'i');
    });
}

export function corsHeaders(origin: string | null, allowed: RegExp[]): Record<string, string> {
  const headers: Record<string, string> = { vary: 'Origin' };
  if (origin && allowed.some((re) => re.test(origin))) {
    headers['access-control-allow-origin'] = origin;
    headers['access-control-allow-methods'] = 'GET,POST,PUT,PATCH,DELETE,OPTIONS';
    headers['access-control-allow-headers'] = 'authorization,content-type,x-request-id';
    headers['access-control-expose-headers'] = 'x-request-id';
    headers['access-control-max-age'] = '86400';
  }
  return headers;
}

/** Translate a PostgREST / Postgres error into an HttpError the client can act on. */
export function fromDbError(error: { code?: string; message?: string; details?: string | null }): HttpError {
  const code = error.code ?? '';
  switch (code) {
    case '42501':
      return new HttpError(403, 'You do not have permission to change this item', 'forbidden');
    case '23505':
      return new HttpError(409, 'This item already exists', 'conflict');
    case '23503':
      return new HttpError(409, 'A related item no longer exists', 'conflict');
    case '23514':
    case '22P02':
    case '22023':
    case '23502':
      return badRequest(error.message ?? 'Invalid data');
    case 'PGRST116':
      return notFound();
    case 'PGRST202': // function or
    case 'PGRST205': // table missing: a migration has not been run
      return new HttpError(501, 'This is not available yet', 'not_available', { code, message: error.message });
    case 'PGRST301':
    case 'PGRST303':
      return unauthorized('Your session has expired, please sign in again');
    default:
      return new HttpError(502, 'The database request failed, please try again', 'upstream_error', {
        code,
        message: error.message,
      });
  }
}
