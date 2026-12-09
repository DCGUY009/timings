import type { PracticeStep } from '../types';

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

export const estimateRoutineMinutes = (steps: PracticeStep[]) =>
  Math.max(1, Math.round(estimateRoutineSeconds(steps) / 60));
