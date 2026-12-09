import { parseAllowedOrigins } from './http';

export interface Env {
  supabaseUrl: string;
  supabaseAnonKey: string;
  allowedOrigins: RegExp[];
}

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_ANON_KEY environment variables');
  }

  cached = {
    supabaseUrl,
    supabaseAnonKey,
    allowedOrigins: parseAllowedOrigins(
      process.env.ALLOWED_ORIGINS ??
        'https://timings.online,https://www.timings.online,http://localhost:3000,http://localhost:4173',
    ),
  };
  return cached;
}

/** Test hook */
export function resetEnvCache() {
  cached = null;
}
