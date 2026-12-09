import { describe, expect, it } from 'vitest';
import { calculateStreak, formatLastExecuted } from '../utils/dates';
import { customRoutines, findRoutine, preconfiguredRoutines } from '../data/templates';
import { DEFAULT_ROUTINES } from '../data/defaultRoutines';
import { parsePath, pathFor } from '../router';
import { estimateStepSeconds } from '../utils/routineMath';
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

describe('formatLastExecuted', () => {
  const now = new Date(2026, 5, 10, 18, 0, 0);
  it('renders ISO timestamps relative to now and keeps legacy strings', () => {
    expect(formatLastExecuted(new Date(2026, 5, 10, 9, 5).toISOString(), now)).toMatch(/^Today, 9:05/);
    expect(formatLastExecuted(new Date(2026, 5, 9, 9, 5).toISOString(), now)).toMatch(/^Yesterday/);
    expect(formatLastExecuted('Today, 9:00 AM', now)).toBe('Today, 9:00 AM');
    expect(formatLastExecuted('Never', now)).toBeNull();
    expect(formatLastExecuted(null, now)).toBeNull();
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
