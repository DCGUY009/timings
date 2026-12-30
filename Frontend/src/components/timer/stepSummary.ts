import type { PracticeStep } from '../../types';
import { formatClock, plural } from '../../utils/format';

/** One short line describing what a step asks for. */
export function stepSummary(step: PracticeStep): string {
  if (step.stepFormat === 'reps') {
    const reps = plural(step.reps || 12, 'rep');
    return (step.sets || 1) > 1 ? `${step.sets} × ${reps}` : reps;
  }
  if (step.stepFormat === 'audio-loop') return plural(step.reps || 21, 'loop');
  return formatClock(step.duration);
}
