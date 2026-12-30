import { describe, expect, it } from 'vitest';
import { bestStreak, calculateStreak, formatDay, lastRunAt, weekTotals } from '../utils/dates';
import { formatClock, formatDuration } from '../utils/format';
import { customRoutines, findRoutine, preconfiguredRoutines } from '../data/templates';
import { DEFAULT_ROUTINES } from '../data/defaultRoutines';
import { parsePath, pathFor } from '../router';
import { estimateStepSeconds, remainingStepSeconds } from '../utils/routineMath';
import type { Routine } from '../types';

describe('calculateStreak', () => {
  const at = (iso: string) => ({ id: iso, routineName: 'x', timestamp: '', createdAt: iso, durationMinutes: 1, completionRate: 100 });
  const now = new Date(2026, 5, 10, 12, 0, 0);
  const day = (d: number) => new Date(2026, 5, d, 9, 0, 0).toISOString();

  it('counts consecutive days ending today or yesterday', () => {
    expect(calculateStreak([at(day(10)), at(day(9)), at(day(8)), at(day(6))], now)).toBe(3);
    expect(calculateStreak([at(day(9)), at(day(8))], now)).toBe(2);
    expect(calculateStreak([at(day(7))], now)).toBe(0);
    expect(calculateStreak([], now)).toBe(0);
  });
});

describe('progress', () => {
  const now = new Date(2026, 5, 10, 18, 0, 0); // a Wednesday
  const session = (d: Date, durationMinutes = 10, routineName = 'x') => ({ id: d.toISOString(), routineName, timestamp: '', createdAt: d.toISOString(), durationMinutes, completionRate: 100 });

  it('remembers the best streak after it is broken', () => {
    const history = [1, 2, 3, 4, 5, 8].map((d) => session(new Date(2026, 5, d, 9)));
    expect(bestStreak(history)).toBe(5);
    expect(calculateStreak(history, now)).toBe(0);
    expect(bestStreak([])).toBe(0);
  });

  it('totals minutes per day for the current Monday to Sunday week only', () => {
    const history = [session(new Date(2026, 5, 7, 9), 99), session(new Date(2026, 5, 8, 0, 5), 10), session(new Date(2026, 5, 10, 9), 7), session(new Date(2026, 5, 10, 17), 8)];
    const week = weekTotals(history, now);
    expect(week.map((d) => d.minutes)).toEqual([10, 0, 15, 0, 0, 0, 0]);
    expect(week.findIndex((d) => d.isToday)).toBe(2);
  });

  it('finds the last run of built-ins from history and ignores stale display text', () => {
    const routine: Routine = { id: 'r', name: 'Flow', description: '', category: '', steps: [], lastExecuted: 'Today, 9:00 AM' };
    expect(lastRunAt(routine, [])).toBeNull();
    const ran = new Date(2026, 5, 9, 9);
    expect(lastRunAt(routine, [session(ran, 5, 'Flow'), session(now, 5, 'Other')])).toEqual(ran);
  });

  it('names days relative to now', () => {
    expect(formatDay(new Date(2026, 5, 10, 1), now)).toBe('Today');
    expect(formatDay(new Date(2026, 5, 9, 23), now)).toBe('Yesterday');
    expect(formatDay(new Date(2026, 5, 6), now)).toBe('Saturday');
    expect(formatDay(new Date(2025, 5, 2), now)).toBe('Jun 2, 2025');
  });

  it('formats lengths', () => {
    expect([45, 120, 3900].map(formatClock)).toEqual(['0:45', '2:00', '1:05:00']);
    expect([45, 1770, 5100, 3600].map(formatDuration)).toEqual(['45 sec', '30 min', '1 hr 25 min', '1 hr']);
  });
});

describe('templates', () => {
  const template = DEFAULT_ROUTINES[0]!;
  const loopStep = template.steps.find((s) => s.stepFormat === 'audio-loop')!;

  const copy: Routine = {
    id: 'uuid-copy',
    templateId: template.id,
    name: template.name,
    description: '',
    category: '',
    tickingSoundEnabled: false,
    steps: [{ ...template.steps[0]!, name: 'stale old step layout' }, { ...loopStep, audioPath: 'u/1.wav' }],
    checklist: (template.checklist ?? []).map((c, i) => ({ ...c, checked: i === 0 })),
  };
  const mine: Routine = { id: 'mine', name: 'Mine', description: '', category: 'Focus', steps: [] };

  it('separates custom routines from template copies', () => {
    expect(customRoutines([copy, mine]).map((r) => r.id)).toEqual(['mine']);
    // legacy copy that used the template id as its own id
    expect(customRoutines([{ ...copy, id: template.id, templateId: null }, mine]).map((r) => r.id)).toEqual(['mine']);
  });

  it('keeps the shipped step layout but overlays the user data', () => {
    const merged = preconfiguredRoutines([copy, mine]).find((r) => r.id === template.id)!;
    expect(merged.isPreconfigured).toBe(true);
    expect(merged.steps.map((s) => s.name)).toEqual(template.steps.map((s) => s.name));
    expect(merged.steps.find((s) => s.id === loopStep.id)?.audioPath).toBe('u/1.wav');
    expect(merged.tickingSoundEnabled).toBe(false);
    if (merged.checklist?.length) expect(merged.checklist[0]!.checked).toBe(true);
  });

  it('applies session-only checklist ticks for built-ins without a copy', () => {
    const t = DEFAULT_ROUTINES.find((r) => r.checklist?.length)!;
    const item = t.checklist![0]!;
    const merged = preconfiguredRoutines([], { [t.id]: { [item.id]: true } }).find((r) => r.id === t.id)!;
    expect(merged.checklist![0]!.checked).toBe(true);
    // the shipped definition is never mutated
    expect(item.checked).toBe(false);
  });

  it('finds routines by UI id', () => {
    expect(findRoutine([mine], 'mine')?.name).toBe('Mine');
    expect(findRoutine([mine], template.id)?.isPreconfigured).toBe(true);
    expect(findRoutine([mine], 'nope')).toBeUndefined();
  });
});

describe('router', () => {
  it('round-trips screens and routine ids', () => {
    expect(parsePath('/')).toEqual({ screen: 'landing' });
    expect(parsePath('/dashboard/')).toEqual({ screen: 'dashboard' });
    expect(parsePath('/routines/new')).toEqual({ screen: 'edit-routine' });
    expect(parsePath(pathFor('timer', 'a b'))).toEqual({ screen: 'timer', routineId: 'a b' });
    expect(parsePath(pathFor('edit-routine', 'r1'))).toEqual({ screen: 'edit-routine', routineId: 'r1' });
    expect(parsePath('/profile')).toEqual({ screen: 'settings' }); // old password-reset links
    expect(parsePath('/something-else')).toEqual({ screen: 'landing' });
  });
});

describe('estimateStepSeconds', () => {
  const base = { id: 's', name: '', description: '', cue: 'silent' as const, type: 'work' as const };
  it('handles every step format', () => {
    expect(estimateStepSeconds({ ...base, duration: 90 })).toBe(90);
    expect(estimateStepSeconds({ ...base, stepFormat: 'reps', sets: 3, reps: 10, repPace: 2, duration: 30 })).toBe(120);
    expect(estimateStepSeconds({ ...base, stepFormat: 'audio-loop', reps: 21, duration: 4 })).toBe(84);
  });
});

describe('remainingStepSeconds', () => {
  const reps = { id: 's', name: '', description: '', cue: 'silent' as const, type: 'work' as const, stepFormat: 'reps' as const, sets: 2, reps: 3, repPace: 2, duration: 5 };
  it('starts at the full estimate and accounts for later sets and rests', () => {
    expect(remainingStepSeconds(reps, { set: 1, rep: 1, sub: 'work', timeLeft: 2 })).toBe(estimateStepSeconds(reps));
    expect(remainingStepSeconds(reps, { set: 1, rep: 3, sub: 'rest', timeLeft: 4 })).toBe(10);
    expect(remainingStepSeconds(reps, { set: 2, rep: 3, sub: 'work', timeLeft: 1 })).toBe(1);
  });
});
