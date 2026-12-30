import { useMemo } from 'react';
import { Check, Plus } from 'lucide-react';
import type { ActiveScreen, Routine, SessionHistoryItem, User } from '../types';
import { formatDay, lastRunAt, weekTotals } from '../utils/dates';
import { formatDuration, formatMinutes, plural } from '../utils/format';
import { estimateRoutineSeconds } from '../utils/routineMath';
import InstallCard from './pwa/InstallCard';
import RoutineRow from './RoutineRow';
import { Button, Group, Page, Section } from './ui/controls';

interface Props {
  user: User | null;
  customRoutines: Routine[];
  preconfiguredRoutines: Routine[];
  history: SessionHistoryItem[];
  streakDays: number;
  onStartRoutine: (routine: Routine) => void;
  onCreateRoutine: () => void;
  onNavigate: (screen: ActiveScreen) => void;
}

const LIST_SIZE = 4;

function greeting(name: string | undefined) {
  const hour = new Date().getHours();
  const part = hour < 5 ? 'evening' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  const first = name?.trim().split(/\s+/)[0];
  return `Good ${part}${first ? `, ${first}` : ''}`;
}

export default function HomeScreen({ user, customRoutines, preconfiguredRoutines, history, streakDays, onStartRoutine, onCreateRoutine, onNavigate }: Props) {
  const week = useMemo(() => weekTotals(history), [history]);
  const weekMinutes = week.reduce((sum, d) => sum + d.minutes, 0);

  // Most recently done first; never-done routines keep their order, the person's own first.
  const ranked = useMemo(
    () =>
      [...customRoutines, ...preconfiguredRoutines]
        .map((routine) => ({ routine, lastRun: lastRunAt(routine, history) }))
        .sort((a, b) => (b.lastRun?.getTime() ?? 0) - (a.lastRun?.getTime() ?? 0)),
    [customRoutines, preconfiguredRoutines, history],
  );
  // Nothing done yet: suggest the person's own first routine, or the shortest ready-made one.
  const top =
    ranked[0]?.lastRun || customRoutines.length > 0
      ? ranked[0]
      : ranked.reduce<(typeof ranked)[number] | undefined>(
          (best, r) => (!best || estimateRoutineSeconds(r.routine.steps) < estimateRoutineSeconds(best.routine.steps) ? r : best),
          undefined,
        );
  const rest = ranked.filter((r) => r !== top);

  return (
    <Page title={greeting(user?.name)}>
      <section aria-label="This week" className="mb-10">
        <ol className="grid grid-cols-7 gap-1 max-w-md">
          {week.map((day) => (
            <li key={day.label} className="flex flex-col items-center gap-2">
              <span
                className={`w-9 h-9 grid place-items-center rounded-full ${day.sessions ? 'bg-accent text-accent-ink' : day.isToday ? 'border-2 border-ink-3' : 'bg-surface border border-line'}`}
                role="img"
                aria-label={`${day.label}: ${day.sessions ? plural(day.sessions, 'session') : 'no sessions'}`}
              >
                {day.sessions > 0 && <Check className="w-4.5 h-4.5" strokeWidth={3} />}
              </span>
              <span aria-hidden className={`text-[13px] ${day.isToday ? 'text-ink font-semibold' : 'text-ink-3'}`}>{day.label}</span>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-ink-2">
          {weekMinutes > 0 ? `${formatMinutes(weekMinutes)} this week` : 'Nothing logged this week yet'}
          {streakDays > 1 && `, and a ${streakDays}-day streak`}.
        </p>
      </section>

      {top && (
        <section aria-label={top.lastRun ? 'Continue' : 'Start here'} className="mb-10 rounded-3xl bg-surface border border-line p-6 md:p-8">
          <p className="text-[15px] text-ink-2">{top.lastRun ? `Last done: ${formatDay(top.lastRun)}` : 'Start with this one'}</p>
          <h2 className="mt-1 text-2xl md:text-[28px] leading-tight font-semibold tracking-tight">{top.routine.name}</h2>
          {top.routine.description && <p className="mt-2 text-ink-2 leading-relaxed line-clamp-2">{top.routine.description}</p>}
          <Button variant="primary" size="lg" className="mt-6 w-full sm:w-auto sm:min-w-56" onClick={() => onStartRoutine(top.routine)}>
            Open, {formatDuration(estimateRoutineSeconds(top.routine.steps))}
          </Button>
        </section>
      )}

      <InstallCard className="mb-10" />

      <Section
        title="More routines"
        aside={
          <button type="button" onClick={() => onNavigate('routines')} className="min-h-11 -my-2.5 text-[15px] font-medium text-accent hover:text-accent-hover">
            See all
          </button>
        }
      >
        <Group>
          {rest.slice(0, LIST_SIZE).map(({ routine, lastRun }) => (
            <RoutineRow key={routine.id} routine={routine} lastRun={lastRun} onOpen={() => onStartRoutine(routine)} />
          ))}
        </Group>
        <Button className="mt-2.5 w-full" size="lg" onClick={onCreateRoutine}>
          <Plus className="w-5 h-5" /> New routine
        </Button>
      </Section>
    </Page>
  );
}
