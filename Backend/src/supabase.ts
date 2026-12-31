import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnv } from './env';
import { unauthorized } from './http';

export const AUDIO_BUCKET = 'step-audio';

export interface AuthedUser {
  id: string;
  email: string;
  name: string;
}

const serverAuthOptions = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
} as const;

// Re-used across warm invocations so the JWKS used by getClaims() stays cached.
let verifier: SupabaseClient | null = null;

function getVerifier(): SupabaseClient {
  if (!verifier) {
    const { supabaseUrl, supabaseAnonKey } = getEnv();
    verifier = createClient(supabaseUrl, supabaseAnonKey, { auth: serverAuthOptions });
  }
  return verifier;
}

/**
 * Database client that acts as the signed-in user: every query carries the
 * user's own JWT, so Postgres Row-Level Security decides what it may touch.
 */
export function createUserClient(accessToken: string): SupabaseClient {
  const { supabaseUrl, supabaseAnonKey } = getEnv();
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: serverAuthOptions,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

/** Verify the access token and return who it belongs to. */
export async function authenticate(accessToken: string): Promise<AuthedUser> {
  let data: Awaited<ReturnType<SupabaseClient['auth']['getClaims']>>['data'] = null;
  let error: { message: string } | null = null;
  try {
    ({ data, error } = await getVerifier().auth.getClaims(accessToken));
  } catch (err) {
    // Malformed tokens make getClaims throw instead of returning an error.
    error = { message: err instanceof Error ? err.message : String(err) };
  }
  const claims = data?.claims;
  if (error || !claims?.sub) {
    // Logged so a misconfigured SUPABASE_URL/key is visible in Vercel/dev logs.
    console.warn(`[auth] token rejected: ${error?.message ?? 'no subject claim'}`);
    throw unauthorized('Your session has expired, please sign in again');
  }
  const email = typeof claims.email === 'string' ? claims.email : '';
  const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
  const metaName = [meta.name, meta.full_name].find((v): v is string => typeof v === 'string' && v.trim() !== '');
  return {
    id: claims.sub,
    email,
    name: metaName?.trim() || email.split('@')[0] || 'Conductor',
  };
}

/** For the few public routes: nobody is signed in. */
export const createAnonClient = () => getVerifier();
