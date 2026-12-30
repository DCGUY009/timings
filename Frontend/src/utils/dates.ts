import type { Routine, SessionHistoryItem } from '../types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * When a session happened. `createdAt` is an unambiguous ISO timestamp; rows
 * without one only have display text ("Jun 2, 2026 • 9:00 AM"), read as a local day.
 */
export function sessionDate(item: SessionHistoryItem): Date | null {
  if (item.createdAt) {
    const d = new Date(item.createdAt);
    if (!isNaN(d.getTime())) return d;
  }
  const match = item.timestamp.split('•')[0]!.trim().match(/^([A-Za-z]{3})\s+(\d{1,2}),\s*(\d{4})$/);
  const month = match ? MONTHS.indexOf(match[1]!) : -1;
  return match && month >= 0 ? new Date(Number(match[3]), month, Number(match[2])) : null;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Local midnights (as numbers) of every day with at least one session. */
const practiceDays = (history: SessionHistoryItem[]) =>
  new Set(history.map(sessionDate).filter((d): d is Date => d !== null).map((d) => startOfDay(d).getTime()));

const runEndingAt = (days: Set<number>, last: Date) => {
  let length = 0;
  while (days.has(addDays(last, -length).getTime())) length++;
  return length;
};

/** Consecutive days practiced, ending today or (not yet broken) yesterday. */
export function calculateStreak(history: SessionHistoryItem[], now: Date = new Date()): number {
  const days = practiceDays(history ?? []);
  const today = startOfDay(now);
  return runEndingAt(days, today) || runEndingAt(days, addDays(today, -1));
}

/** The longest streak ever reached. */
export function bestStreak(history: SessionHistoryItem[]): number {
  const days = practiceDays(history);
  return Math.max(0, ...[...days].map((day) => runEndingAt(days, new Date(day))));
}

export interface DayTotal {
  date: Date;
  label: string;
  minutes: number;
  sessions: number;
  isToday: boolean;
}

/** Monday to Sunday of the current week. */
export function weekTotals(history: SessionHistoryItem[], now: Date = new Date()): DayTotal[] {
  const today = startOfDay(now);
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => {
    const date = addDays(monday, i);
    const items = history.filter((h) => {
      const d = sessionDate(h);
      return d && startOfDay(d).getTime() === date.getTime();
    });
    return {
      date,
      label,
      minutes: items.reduce((sum, h) => sum + h.durationMinutes, 0),
      sessions: items.length,
      isToday: date.getTime() === today.getTime(),
    };
  });
}

/**
 * When a routine was last finished. History is checked first: built-in routines
 * have no saved "last run", and old rows stored text like "Today, 9:00 AM" that
 * went on saying "Today" forever.
 */
export function lastRunAt(routine: Routine, history: SessionHistoryItem[]): Date | null {
  const times = history
    .filter((h) => h.routineName === routine.name)
    .map((h) => sessionDate(h)?.getTime() ?? 0);
  if (/^\d{4}-\d{2}-\d{2}T/.test(routine.lastExecuted ?? '')) times.push(new Date(routine.lastExecuted!).getTime() || 0);
  const latest = Math.max(0, ...times);
  return latest ? new Date(latest) : null;
}

/** "Today", "Yesterday", "Tuesday", "Jun 2" or "Jun 2, 2025" */
export function formatDay(d: Date, now: Date = new Date()): string {
  const days = Math.round((startOfDay(now).getTime() - startOfDay(d).getTime()) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return d.toLocaleDateString('en-US', { weekday: 'long' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

export const formatTimeOfDay = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** Display string stored alongside each session, e.g. "Jun 2, 2026 • 9:00 AM". */
export function sessionDisplayTimestamp(d: Date = new Date()): string {
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} • ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}
