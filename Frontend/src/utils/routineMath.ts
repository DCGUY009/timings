import type { PracticeStep } from '../types';
import type { TimerSnapshot } from '../timer/RoutineTimer';

/** Estimated seconds a step takes, for every step format. */
export function estimateStepSeconds(step: PracticeStep): number {
  if (step.stepFormat === 'reps') {
    const sets = step.sets || 1;
    const reps = step.reps || 12;
    const pace = step.repPace || 3;
    const rest = step.duration || 0; // rest between sets is stored in `duration`
    return Math.round(sets * reps * pace + (sets - 1) * rest);
  }
  if (step.stepFormat === 'audio-loop') {
    // `duration` holds the length of one recorded loop (estimate 3s if unknown)
    const loop = step.duration && step.duration > 0 ? step.duration : 3;
    return Math.round((step.reps || 21) * loop);
  }
  return step.duration || 0;
}

export const estimateRoutineSeconds = (steps: PracticeStep[]) =>
  steps.reduce((sum, s) => sum + estimateStepSeconds(s), 0);

/** How much of the routine was really done, 0 to 100. Skipped steps do not count; the current step counts in part. */
export function completionPercent(steps: PracticeStep[], at: Pick<TimerSnapshot, 'stepIdx' | 'set' | 'rep' | 'sub' | 'timeLeft' | 'completed' | 'isFinished'>): number {
  const step = steps[at.stepIdx];
  const partial = at.isFinished || !step ? 0 : 1 - remainingStepSeconds(step, at) / Math.max(1, estimateStepSeconds(step));
  const done = at.completed + Math.min(1, Math.max(0, partial));
  return Math.round((done / Math.max(1, steps.length)) * 100);
}

/**
 * What to announce, and when, if the app falls asleep now. Stops at a voice
 * step: nobody knows exactly how long that takes, and its sound keeps the app awake.
 */
export function upcomingAlerts(routineName: string, steps: PracticeStep[], at: Pick<TimerSnapshot, 'stepIdx' | 'set' | 'rep' | 'sub' | 'timeLeft'>) {
  const alerts: { inMs: number; title: string; body: string }[] = [];
  let seconds = 0;
  for (let i = at.stepIdx; i < steps.length; i++) {
    const step = steps[i]!;
    if (step.stepFormat === 'audio-loop') break;
    seconds += i === at.stepIdx ? remainingStepSeconds(step, at) : estimateStepSeconds(step);
    const next = steps[i + 1];
    alerts.push({
      inMs: Math.round(seconds * 1000),
      title: next ? next.name : 'Practice complete',
      body: next ? `${routineName}, step ${i + 2} of ${steps.length}` : routineName,
    });
  }
  return alerts.filter((a) => a.inMs <= 24 * 3_600_000).slice(0, 200);
}

/** Seconds left in the step being played. */
export function remainingStepSeconds(step: PracticeStep, at: Pick<TimerSnapshot, 'set' | 'rep' | 'sub' | 'timeLeft'>): number {
  if (step.stepFormat === 'audio-loop') {
    return ((step.reps || 21) - at.rep + 1) * (step.duration > 0 ? step.duration : 3);
  }
  if (step.stepFormat === 'reps') {
    const setSeconds = (step.reps || 12) * (step.repPace || 3);
    const setsAfter = (step.sets || 1) - at.set;
    const rest = step.duration || 0;
    if (at.sub === 'rest') return at.timeLeft + setsAfter * setSeconds + Math.max(0, setsAfter - 1) * rest;
    return at.timeLeft + ((step.reps || 12) - at.rep) * (step.repPace || 3) + setsAfter * (setSeconds + rest);
  }
  return at.timeLeft;
}
