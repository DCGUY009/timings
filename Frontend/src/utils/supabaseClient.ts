import { createClient } from '@supabase/supabase-js';
import { Database } from '../types/database.types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
// Support VITE_SUPABASE_ANON_KEY with fallback to VITE_SUPABASE_PUBLISHABLE_KEY
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

if (!isSupabaseConfigured) {
  console.error(
    'Supabase environment variables are missing! Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY).'
  );
}

/**
 * Read auth redirect details BEFORE the client consumes and strips them from
 * the URL (it does so asynchronously right after creation).
 */
function readAuthRedirect() {
  if (typeof window === 'undefined') return { isEmailConfirmation: false, error: null as string | null };
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const error = hash.get('error_description') || query.get('error_description');
  return {
    isEmailConfirmation: hash.get('type') === 'signup' || query.get('type') === 'signup',
    error: error ? error.replace(/\+/g, ' ') : null,
  };
}

export const initialAuthRedirect = readAuthRedirect();

// Singleton so Vite HMR does not create several clients fighting over the session.
const globalForSupabase = globalThis as unknown as { __timingsSupabase?: ReturnType<typeof createClient<Database>> };

/**
 * NOTE: the default cross-tab lock is intentionally kept. The old no-op lock let
 * two tabs refresh the same refresh token at once, which Supabase rejects as
 * "already used" and signs the user out at random. The hang it was meant to work
 * around came from awaiting Supabase calls inside onAuthStateChange, which the
 * store no longer does.
 */
export const supabase =
  globalForSupabase.__timingsSupabase ??
  createClient<Database>(supabaseUrl || 'http://localhost', supabaseAnonKey || 'missing-key', {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

globalForSupabase.__timingsSupabase = supabase;
