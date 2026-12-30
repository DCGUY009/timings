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
