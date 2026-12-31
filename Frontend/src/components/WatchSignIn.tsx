import { useEffect, useRef, useState } from 'react';
import { Button } from './ui/controls';

/**
 * timings.online/watch: signs a watch in. The person types the code from the
 * watch, signs in with Google, and the watch collects the result. This page
 * does not touch the browser's own sign-in.
 */
const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const CODE_KEY = 'timings_watch_code';

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_URL}/v1/watch/pairings/${path}`, {
    ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
  }).catch(() => {
    throw new Error('Network error, check your connection.');
  });
  const payload = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(payload?.error?.message || 'Something went wrong, please try again.');
  return payload as T;
}

const clean = (value: string) => value.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 8);

export default function WatchSignIn({ leave = (url: string) => window.location.assign(url) }) {
  const [code, setCode] = useState('');
  const [state, setState] = useState<'form' | 'busy' | 'done'>('form');
  const [error, setError] = useState('');
  const returned = useRef(false);

  // Back from Google: hand the result to the watch.
  useEffect(() => {
    if (returned.current) return;
    returned.current = true;
    const params = new URLSearchParams(window.location.search);
    const authCode = params.get('code');
    const failed = params.get('error_description');
    const pairing = sessionStorage.getItem(CODE_KEY);
    if (!authCode && !failed) return;
    window.history.replaceState(null, '', '/watch');
    sessionStorage.removeItem(CODE_KEY);
    if (failed || !authCode || !pairing) {
      setError(failed || 'Please enter the code again.');
      return;
    }
    setState('busy');
    api(`${pairing}/approve`, { authCode }).then(
      () => setState('done'),
      (e: Error) => {
        setError(e.message);
        setState('form');
      },
    );
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 8) return setError('The code has 8 letters and numbers.');
    setError('');
    setState('busy');
    try {
      const { challenge } = await api<{ challenge: string }>(code);
      sessionStorage.setItem(CODE_KEY, code);
      const query = new URLSearchParams({
        provider: 'google',
        redirect_to: `${window.location.origin}/watch`,
        code_challenge: challenge,
        code_challenge_method: 's256',
        prompt: 'select_account',
      });
      leave(`${SUPABASE_URL}/auth/v1/authorize?${query}`);
    } catch (err) {
      setError((err as Error).message);
      setState('form');
    }
  };

  return (
    <main className="enter min-h-dvh flex flex-col justify-center max-w-sm mx-auto px-6 py-10">
      {state === 'done' ? (
        <div role="status">
          <h1 className="text-[28px] font-semibold tracking-tight">Your watch is signing in</h1>
          <p className="mt-2 text-ink-2 leading-relaxed">Look at your watch. You can close this page.</p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <h1 className="text-[28px] font-semibold tracking-tight">Sign in your watch</h1>
          <p className="mt-2 text-ink-2 leading-relaxed">
            Enter the code shown on your watch. Never enter a code someone sent you: it would give them your account.
          </p>
          <label htmlFor="watch-code" className="block mt-6 mb-2 text-sm font-medium">
            Code
          </label>
          <input
            id="watch-code"
            value={code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code}
            onChange={(e) => setCode(clean(e.target.value))}
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="w-full h-14 px-4 rounded-2xl bg-surface border border-line-strong text-2xl tracking-widest text-center uppercase"
          />
          {error && (
            <p role="alert" className="mt-3 text-danger">
              {error}
            </p>
          )}
          <Button variant="primary" size="lg" className="w-full mt-5" type="submit" busy={state === 'busy'}>
            Continue with Google
          </Button>
        </form>
      )}
    </main>
  );
}
