import { useState } from 'react';
import type { Routine } from '../../types';
import { routineProps, track } from '../../analytics';
import { requestNotifications } from '../../pwa/notifications';
import { syncPush, usePushStore } from '../../pwa/push';
import { useRoutineStore } from '../../store/useRoutineStore';
import { describeDays, formatTime } from '../../utils/reminders';
import { Button, Field, inputClass } from '../ui/controls';
import { Dialog } from '../ui/Dialog';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

/** Hidden unless the server can send reminders and this browser can show them. */
export default function ReminderRow({ routine }: { routine: Routine }) {
  const available = usePushStore((s) => s.available);
  const reminders = useRoutineStore((s) => s.reminders);
  const reminder = reminders?.find((r) => r.routineId === routine.id);
  const { saveReminder, deleteReminder, notify } = useRoutineStore.getState();

  const [open, setOpen] = useState(false);
  const [days, setDays] = useState(EVERY_DAY);
  const [time, setTime] = useState('07:00');
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);

  if (!available || !reminders) return null;

  const show = () => {
    setDays(reminder?.days ?? EVERY_DAY);
    setTime(reminder?.time ?? '07:00');
    setOpen(true);
  };

  const save = async () => {
    setBusy('save');
    try {
      const permission = await requestNotifications(); // answers at once if already allowed
      if (permission !== 'granted' || !(await syncPush())) {
        notify('error', 'Reminders need notifications. Allow them for Timings in your browser or phone settings.');
        return;
      }
      await saveReminder({ routineId: routine.id, routineName: routine.name, days, time });
      track('reminder_saved', { ...routineProps(routine), days: days.length });
      setOpen(false);
    } catch {
      /* the store already said what went wrong */
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy('remove');
    try {
      await deleteReminder(routine.id);
      track('reminder_removed', routineProps(routine));
      setOpen(false);
    } catch {
      /* the store already said what went wrong */
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div>
        <p>Reminder</p>
        <p className="text-sm text-ink-3 mt-0.5">{reminder ? `${describeDays(reminder.days)} at ${formatTime(reminder.time)}` : 'Get a nudge on the days you choose'}</p>
      </div>
      <Button onClick={show}>{reminder ? 'Change' : 'Set'}</Button>

      <Dialog open={open} title="Remind me" onClose={() => !busy && setOpen(false)}>
        <fieldset className="mb-5">
          <legend className="text-sm font-medium text-ink mb-1.5">Days</legend>
          <div className="grid grid-cols-7 gap-1">
            {DAYS.map((label, i) => {
              const day = i + 1;
              const on = days.includes(day);
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setDays(on ? days.filter((d) => d !== day) : [...days, day].sort())}
                  className={`min-h-11 rounded-xl text-sm font-medium transition-colors ${on ? 'bg-accent text-accent-ink' : 'bg-raised text-ink-2 hover:text-ink'}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </fieldset>
        <Field label="Time">
          {(a11y) => <input {...a11y} type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} />}
        </Field>
        <div className="mt-6 flex flex-col gap-2.5">
          <Button variant="primary" size="lg" busy={busy === 'save'} disabled={!!busy || !days.length || !time} onClick={() => void save()}>
            {days.length ? 'Save reminder' : 'Choose at least one day'}
          </Button>
          {reminder && (
            <Button size="lg" variant="ghost" className="text-danger!" busy={busy === 'remove'} disabled={!!busy} onClick={() => void remove()}>
              Remove reminder
            </Button>
          )}
        </div>
      </Dialog>
    </div>
  );
}
