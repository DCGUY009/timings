import { useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { track } from '../analytics';
import { supabase } from '../utils/supabaseClient';
import { Button, Field, IconButton, inputClass, TextField } from './ui/controls';
import Logo from './ui/Logo';

export type AuthMode = 'login' | 'signup';

interface Props {
  initialMode: AuthMode;
  onBack: () => void;
}

const friendlyError = (message: string) => {
  if (/invalid login credentials/i.test(message)) return 'That email and password do not match.';
  if (/email not confirmed/i.test(message)) return 'Confirm your email first. Look for our link in your inbox.';
  if (/already registered/i.test(message)) return 'You already have an account with this email. Log in instead.';
  if (/failed to fetch|network/i.test(message)) return 'You seem to be offline. Check your connection and try again.';
  return message;
};

export default function AuthScreen({ initialMode, onBack }: Props) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'email' | 'google' | 'reset' | null>(null);
  const [sent, setSent] = useState<'verify' | 'reset' | null>(null);
  const signup = mode === 'signup';

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setSent(null);
  };

  /** Runs one auth call; stays busy on success because the app moves on by itself. */
  const run = async (kind: 'email' | 'google' | 'reset', task: () => Promise<{ message: string } | null | 'sent'>) => {
    setError('');
    setBusy(kind);
    try {
      const problem = await task();
      if (problem === null) return;
      if (problem !== 'sent') setError(friendlyError(problem.message));
    } catch (e) {
      setError(friendlyError((e as Error)?.message || 'Something went wrong. Please try again.'));
    }
    setBusy(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run('email', async () => {
      const address = email.trim();
      if (!signup) {
        const { error: err } = await supabase.auth.signInWithPassword({ email: address, password });
        if (err) {
          track('login_failed', { method: 'email', error: err.message });
          return err;
        }
        track('login_completed', { method: 'email' });
        return null;
      }
      track('signup_submitted', { method: 'email' });
      const { data, error: err } = await supabase.auth.signUp({
        email: address,
        password,
        options: { data: { name: name.trim() }, emailRedirectTo: window.location.origin },
      });
      if (err) {
        track('signup_failed', { method: 'email', error: err.message });
        return err;
      }
      track('signup_completed', { method: 'email', needs_email_confirmation: !data.session });
      if (data.session) return null;
      setSent('verify');
      return 'sent';
    });
  };

  const google = () =>
    void run('google', async () => {
      track('google_signin_started');
      const { error: err } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
      return err;
    });

  const forgot = () => {
    if (!email.trim()) return setError('Type your email address first, then choose "Forgot password?" again.');
    void run('reset', async () => {
      const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/settings` });
      if (err) return err;
      track('password_reset_requested');
      setSent('reset');
      return 'sent';
    });
  };

  return (
    <div className="enter min-h-dvh flex flex-col px-5">
      <header className="py-5 max-w-sm w-full mx-auto">
        <button type="button" onClick={onBack} className="flex items-center gap-2.5 min-h-11 text-xl font-semibold tracking-tight">
          <Logo className="w-7 h-7" />
          Timings
        </button>
      </header>

      <main className="flex-1 w-full max-w-sm mx-auto pt-6 md:pt-[10vh] pb-12">
        {sent ? (
          <>
            <h1 className="text-[28px] leading-tight font-semibold tracking-tight mb-3">Check your email</h1>
            {sent === 'reset' ? (
              <p className="text-ink-2 leading-relaxed mb-8">
                We sent a link to <strong className="font-semibold text-ink break-all">{email.trim()}</strong>. Open it to choose a new password.
              </p>
            ) : (
              // Supabase answers the same way for a taken email (and sends nothing), so cover both without saying which.
              <div className="text-ink-2 leading-relaxed space-y-4 mb-8">
                <p>
                  If <strong className="font-semibold text-ink break-all">{email.trim()}</strong> is new here, a link is on its way. Open it to finish creating your account, and check your spam folder.
                </p>
                <p>Used this email before, maybe with Google? Then no link is sent. Log in instead, or reset your password there.</p>
              </div>
            )}
            <Button size="lg" className="w-full" onClick={() => switchMode('login')}>Back to log in</Button>
          </>
        ) : (
          <>
            <h1 className="text-[28px] leading-tight font-semibold tracking-tight mb-7">{signup ? 'Create your account' : 'Log in'}</h1>

            <Button size="lg" className="w-full" busy={busy === 'google'} disabled={!!busy} onClick={google}>
              {busy !== 'google' && <GoogleLogo />} Continue with Google
            </Button>
            <div className="flex items-center gap-4 my-6 text-sm text-ink-3 before:flex-1 before:h-px before:bg-line after:flex-1 after:h-px after:bg-line">or</div>

            <form onSubmit={submit} className="space-y-5">
              {signup && <TextField label="Name" name="name" required maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}
              <TextField label="Email" name="email" type="email" required autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Field
                label="Password"
                hint={signup ? 'At least 6 characters.' : undefined}
                aside={!signup && (
                  <button type="button" onClick={forgot} disabled={!!busy} className="min-h-11 -my-3 text-sm font-medium text-accent hover:text-accent-hover">
                    {busy === 'reset' ? 'Sending link' : 'Forgot password?'}
                  </button>
                )}
              >
                {(a11y) => (
                  <div className="relative">
                    <input {...a11y} name="password" type={showPassword ? 'text' : 'password'} required minLength={signup ? 6 : undefined} autoComplete={signup ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputClass} pr-12 ph-no-capture`} />
                    <IconButton label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)} className="absolute right-0.5 top-0.5">
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </IconButton>
                  </div>
                )}
              </Field>
              {error && <p role="alert" className="text-danger">{error}</p>}
              <Button type="submit" variant="primary" size="lg" className="w-full" busy={busy === 'email'} disabled={!!busy}>
                {signup ? 'Create account' : 'Log in'}
              </Button>
            </form>

            <p className="mt-6 text-center text-ink-2">
              {signup ? 'Already have an account?' : 'New to Timings?'}{' '}
              <button type="button" onClick={() => switchMode(signup ? 'login' : 'signup')} className="min-h-11 font-medium text-accent hover:text-accent-hover">
                {signup ? 'Log in' : 'Create an account'}
              </button>
            </p>
          </>
        )}
      </main>
    </div>
  );
}

function GoogleLogo() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
