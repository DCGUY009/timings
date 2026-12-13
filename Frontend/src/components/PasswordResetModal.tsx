import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { supabase } from '../utils/supabaseClient';
import { useRoutineStore } from '../store/useRoutineStore';
import { track } from '../analytics';

/** Shown after opening a password-reset link (Supabase PASSWORD_RECOVERY event). */
export default function PasswordResetModal() {
  const open = useRoutineStore((s) => s.passwordRecovery);
  const notify = useRoutineStore((s) => s.notify);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const close = () => useRoutineStore.setState({ passwordRecovery: false });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) return setError('Use at least 6 characters.');
    if (password !== confirm) return setError('The passwords do not match.');
    setSaving(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (err) return setError(err.message);
    track('password_updated');
    notify('success', 'Your password has been updated.');
    close();
  };

  const input =
    'w-full bg-surface-container-lowest border border-outline-variant/60 focus:border-primary-container rounded-xl px-4 py-3 text-sm font-mono text-on-surface outline-none';

  return (
    <div className="fixed inset-0 z-[180] flex items-center justify-center p-4 bg-[#060e20]/80 backdrop-blur-md">
      <form onSubmit={submit} className="w-full max-w-sm bg-surface-container border border-outline-variant/30 rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-3">
          <Lock className="w-5 h-5 text-primary-container" />
          <h2 className="font-sans font-bold text-lg text-on-surface">Choose a new password</h2>
        </div>
        {error && <p className="text-xs text-red-400">{error}</p>}
        <input type="password" autoComplete="new-password" placeholder="New password" value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
        <input type="password" autoComplete="new-password" placeholder="Repeat new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={input} />
        <div className="flex gap-3 justify-end">
          <button type="button" onClick={close} className="px-4 py-2 rounded-xl border border-outline-variant/45 text-xs font-semibold text-on-surface cursor-pointer">
            Later
          </button>
          <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl text-xs font-bold bg-primary-container text-on-primary-container hover:bg-white cursor-pointer disabled:opacity-60">
            {saving ? 'Saving...' : 'Update password'}
          </button>
        </div>
      </form>
    </div>
  );
}
