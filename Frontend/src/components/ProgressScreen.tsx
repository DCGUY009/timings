import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import type { HistoryTotals, SessionHistoryItem } from '../types';
import { allTimeTotals, formatDay, formatTimeOfDay, sessionDate, weekLabel, weekStart, weekTotals } from '../utils/dates';
import { formatMinutes, plural } from '../utils/format';
import { Button, Group, IconButton, Page, Section } from './ui/controls';

interface Props {
  history: SessionHistoryItem[];
  totals: HistoryTotals | null;
  /** Sessions exist that are not in `history` yet */
  hasOlder: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  streakDays: number;
  ownRoutines: number;
  onBrowse: () => void;
}

const PAGE_SIZE = 20;

export default function ProgressScreen({ history, totals, hasOlder, loadingOlder, onLoadOlder, streakDays, ownRoutines, onBrowse }: Props) {
  const [shown, setShown] = useState(PAGE_SIZE);
  const [weeksBack, setWeeksBack] = useState(0);
  const week = useMemo(() => weekTotals(history, new Date(), weeksBack), [history, weeksBack]);
  const all = useMemo(() => allTimeTotals(history, totals), [history, totals]);

  const oldest = history.length ? sessionDate(history[history.length - 1]!) : null;
  const weekLoaded = !hasOlder || !oldest || oldest < week[0]!.date;
  const canGoBack = hasOlder || (!!oldest && weekStart(oldest) < week[0]!.date);
  // Browsing past what is loaded fetches the next page. Not re-run after a failure, which would retry forever.
  useEffect(() => {
    if (!weekLoaded) onLoadOlder();
  }, [weeksBack, weekLoaded, history.length]);

  const weekMinutes = week.reduce((sum, d) => sum + d.minutes, 0);
  const peak = Math.max(1, ...week.map((d) => d.minutes));

  const milestones = [
    { label: 'Finish your first session', done: history.length > 0 },
    { label: 'Practice 5 days in a row', done: all.bestStreak >= 5 },
    { label: 'Reach 100 minutes', done: all.minutes >= 100 },
    { label: 'Make your own routine', done: ownRoutines > 0 },
  ];

  if (!history.length) {
    return (
      <Page title="Progress">
        <div className="rounded-3xl bg-surface border border-line p-6 md:p-8">
          <h2 className="text-xl font-semibold">Your sessions will show up here</h2>
          <p className="mt-2 mb-6 text-ink-2 leading-relaxed">Finish a routine to see your minutes, streak and past sessions.</p>
          <Button variant="primary" size="lg" onClick={onBrowse}>Choose a routine</Button>
        </div>
      </Page>
    );
  }

  const stats = [
    ['Current streak', plural(streakDays, 'day')],
    ['Best streak', plural(all.bestStreak, 'day')],
    ['Sessions', all.sessions.toLocaleString('en-US')],
    ['Total time', formatMinutes(all.minutes)],
  ];

  return (
    <Page title="Progress">
      <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-6 mb-12">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[15px] text-ink-2">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tracking-tight">{value}</dd>
          </div>
        ))}
      </dl>

      <Section
        title={weekLabel(weeksBack)}
        aside={
          <div className="flex items-center gap-1 -my-2.5 -mr-2">
            <p aria-live="polite" className="text-[15px] text-ink-2 mr-1">{weekLoaded ? formatMinutes(weekMinutes) : 'Loading'}</p>
            <IconButton label="Previous week" disabled={!canGoBack} onClick={() => setWeeksBack(weeksBack + 1)}><ChevronLeft className="w-5 h-5" /></IconButton>
            <IconButton label="Next week" disabled={weeksBack === 0} onClick={() => setWeeksBack(weeksBack - 1)}><ChevronRight className="w-5 h-5" /></IconButton>
          </div>
        }
      >
        <ol className="grid grid-cols-7 gap-2 md:gap-4 rounded-2xl bg-surface border border-line px-3 md:px-6 pt-5 pb-4">
          {week.map((day) => (
            <li key={day.label} title={`${day.label}: ${formatMinutes(day.minutes)}, ${plural(day.sessions, 'session')}`} className="flex flex-col items-center">
              <div className="h-36 w-full flex flex-col items-center justify-end border-b border-line-strong">
                {day.minutes > 0 && (
                  <>
                    <span className="text-[13px] text-ink-2 mb-1 tabular-nums">
                      {day.minutes}<span className="sr-only"> minutes</span>
                    </span>
                    <span className="w-full max-w-6 rounded-t bg-accent" style={{ height: `${Math.max(3, (day.minutes / peak) * 80)}%` }} />
                  </>
                )}
              </div>
              <span className={`mt-2 text-[13px] ${day.isToday ? 'text-ink font-semibold' : 'text-ink-3'}`}>{day.label}</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-sm text-ink-3">Minutes per day</p>
      </Section>

      <Section title="Sessions">
        <Group>
          {history.slice(0, shown).map((item) => {
            const date = sessionDate(item);
            return (
              <div key={item.id} className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <p className="font-medium truncate">{item.routineName}</p>
                  <p className="text-sm text-ink-3 mt-0.5">
                    {date ? formatDay(date) : item.timestamp}
                    {date && item.createdAt && `, ${formatTimeOfDay(date)}`}
                    {item.completionRate < 100 && `. ${item.completionRate}% of steps`}
                  </p>
                </div>
                <p className="shrink-0 text-ink-2 tabular-nums">{formatMinutes(item.durationMinutes)}</p>
              </div>
            );
          })}
        </Group>
        {(history.length > shown || hasOlder) && (
          <Button
            className="mt-2.5 w-full"
            size="lg"
            busy={loadingOlder}
            onClick={() => {
              setShown(shown + PAGE_SIZE);
              if (hasOlder && shown + PAGE_SIZE >= history.length) onLoadOlder();
            }}
          >
            Show more
          </Button>
        )}
      </Section>

      <Section title="Milestones">
        <Group>
          {milestones.map((m) => (
            <div key={m.label} className="flex items-center gap-3.5 px-5 py-4">
              <span className={`w-6 h-6 shrink-0 grid place-items-center rounded-full ${m.done ? 'bg-accent text-accent-ink' : 'border-2 border-line-strong'}`}>
                {m.done && <Check className="w-3.5 h-3.5" strokeWidth={3.5} />}
              </span>
              <span className={m.done ? 'text-ink' : 'text-ink-2'}>{m.label}</span>
              <span className="sr-only">{m.done ? '(done)' : '(not yet)'}</span>
            </div>
          ))}
        </Group>
      </Section>
    </Page>
  );
}
