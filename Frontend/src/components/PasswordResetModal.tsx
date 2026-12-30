import { useState, type FormEvent } from 'react';
import { track } from '../analytics';
import { useRoutineStore } from '../store/useRoutineStore';
import { supabase } from '../utils/supabaseClient';
import { Button, TextField } from './ui/controls';
import { Dialog } from './ui/Dialog';

/** Shown after opening a password-reset link (Supabase PASSWORD_RECOVERY event). */
export default function PasswordResetModal() {
  const open = useRoutineStore((s) => s.passwordRecovery);
  const notify = useRoutineStore((s) => s.notify);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const close = () => useRoutineStore.setState({ passwordRecovery: false });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 6) return setError('Use at least 6 characters.');
    setError('');
    setSaving(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (err) return setError(err.message);
    track('password_updated');
    notify('success', 'Your password has been changed.');
    close();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Choose a new password"
      plain
      footer={
        <>
          <Button onClick={close}>Not now</Button>
          <Button variant="primary" type="submit" form="new-password" busy={saving}>Save password</Button>
        </>
      }
    >
      <form id="new-password" onSubmit={submit}>
        {/* Visible while typing, so one field is enough */}
        <TextField label="New password" type="text" autoComplete="new-password" autoCapitalize="none" spellCheck={false} value={password} error={error} hint="At least 6 characters." onChange={(e) => setPassword(e.target.value)} className="ph-no-capture" />
      </form>
    </Dialog>
  );
}
