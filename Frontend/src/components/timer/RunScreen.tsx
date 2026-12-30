import { useEffect } from 'react';
import { Pause, Play, SkipBack, SkipForward, Volume2, VolumeX, X } from 'lucide-react';
import type { PracticeStep } from '../../types';
import type { TimerSnapshot } from '../../timer/RoutineTimer';
import { formatClock, formatDuration } from '../../utils/format';
import { estimateRoutineSeconds, estimateStepSeconds, remainingStepSeconds } from '../../utils/routineMath';
import { IconButton } from '../ui/controls';
import Ring from './Ring';
import { stepSummary } from './stepSummary';

interface Props {
  steps: PracticeStep[];
  step: PracticeStep;
  snap: TimerSnapshot;
  ticking: boolean;
  /** Keyboard shortcuts are off while a dialog is open */
  shortcuts: boolean;
  onTicking: (on: boolean) => void;
  onToggle: () => void;
  onSkip: () => void;
  /** Restart the step, or go to the one before when pressed right at its start */
  onBack: () => void;
  onClose: () => void;
}

const MAX_SEGMENTS = 24;

export default function RunScreen({ steps, step, snap, ticking, shortcuts, onTicking, onToggle, onSkip, onBack, onClose }: Props) {
  const next = steps[snap.stepIdx + 1];
  const reps = step.stepFormat === 'reps';
  const voice = step.stepFormat === 'audio-loop';
  const setRest = reps && snap.sub === 'rest';
  const tone = setRest || step.type === 'rest' ? 'rest' : 'accent';

  const left = remainingStepSeconds(step, snap);
  const totalLeft = left + estimateRoutineSeconds(steps.slice(snap.stepIdx + 1));
  const stepDone = Math.min(1, Math.max(0, 1 - left / Math.max(1, estimateStepSeconds(step))));
  // For reps the ring fills once per set; filling once per rep is too jumpy to read.
  const ring = reps && !setRest ? ((snap.rep - 1 + snap.percent / 100) / (step.reps || 12)) * 100 : snap.percent;

  useEffect(() => {
    if (!shortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('button, input')) return; // the focused control handles it
      if (e.code === 'Space') {
        e.preventDefault();
        onToggle();
      } else if (e.code === 'ArrowRight') onSkip();
      else if (e.code === 'ArrowLeft') onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let big: string;
  let caption: string;
  if (setRest) {
    big = formatClock(snap.timeLeft);
    caption = `Rest, then set ${snap.set + 1} of ${step.sets || 1}`;
  } else if (reps) {
    big = String(snap.rep);
    caption = `of ${step.reps || 12} reps${(step.sets || 1) > 1 ? `, set ${snap.set} of ${step.sets}` : ''}`;
  } else if (voice) {
    big = String(snap.rep);
    caption = `of ${step.reps || 21} loops`;
  } else {
    big = formatClock(snap.timeLeft);
    caption = snap.isPlaying ? 'left' : 'paused';
  }
  if ((reps || voice) && !snap.isPlaying) caption = 'paused';

  return (
    <div className="enter h-full min-h-[34rem] flex flex-col max-w-xl mx-auto px-5 select-none">
      <header className="pt-2 -mx-2">
        <div className="flex items-center justify-between">
          <IconButton label="End routine" onClick={onClose}>
            <X className="w-5 h-5" />
          </IconButton>
          <p className="text-[15px] text-ink-2 tabular-nums">
            Step {snap.stepIdx + 1} of {steps.length}
          </p>
          <IconButton label={ticking ? 'Turn ticking off' : 'Turn ticking on'} aria-pressed={ticking} onClick={() => onTicking(!ticking)}>
            {ticking ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
          </IconButton>
        </div>
        <div className="flex gap-1 px-2 mt-2" aria-hidden>
          {(steps.length <= MAX_SEGMENTS ? steps : [step]).map((s, i) => {
            const many = steps.length > MAX_SEGMENTS;
            const done = many ? (snap.stepIdx + stepDone) / steps.length : i < snap.stepIdx ? 1 : i === snap.stepIdx ? stepDone : 0;
            return (
              <span key={s.id} className="flex-1 h-1 rounded-full bg-line overflow-hidden">
                <span className={`block h-full rounded-full ${s.type === 'rest' ? 'bg-rest' : 'bg-accent'}`} style={{ width: `${done * 100}%` }} />
              </span>
            );
          })}
        </div>
      </header>

      <main className="flex-1 min-h-0 flex flex-col items-center justify-center gap-[clamp(1rem,4dvh,2.5rem)] py-4">
        <div className="text-center" aria-live="polite">
          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">{step.name}</h1>
          {step.description && <p className="mt-2 text-ink-2 leading-relaxed max-w-md line-clamp-3">{step.description}</p>}
        </div>
        <div className="w-[min(74vw,42dvh,21rem)] shrink-0">
          <Ring percent={ring} tone={tone}>
            <p role="timer" className={`font-medium leading-none tracking-tight tabular-nums ${big.length > 5 ? 'text-[clamp(2.75rem,8dvh,4.5rem)]' : 'text-[clamp(3.5rem,11dvh,6rem)]'} ${snap.isPlaying ? 'text-ink' : 'text-ink-3'}`}>
              {big}
            </p>
            <p className={`mt-2 text-base ${tone === 'rest' && setRest ? 'text-rest' : 'text-ink-2'}`}>{caption}</p>
          </Ring>
        </div>
      </main>

      <footer className="pad-safe-b">
        <div className="flex items-center justify-center gap-8 mb-5">
          <IconButton label={snap.stepIdx > 0 ? 'Restart step, or press twice for the step before' : 'Restart step'} onClick={onBack} className="w-14! h-14! rounded-full! bg-surface">
            <SkipBack className="w-5 h-5" />
          </IconButton>
          <button
            type="button"
            onClick={onToggle}
            aria-label={snap.isPlaying ? 'Pause' : 'Resume'}
            className="w-20 h-20 grid place-items-center rounded-full bg-accent text-accent-ink hover:bg-accent-hover transition-colors"
          >
            {snap.isPlaying ? <Pause className="w-8 h-8 fill-current" strokeWidth={0} /> : <Play className="w-8 h-8 fill-current translate-x-0.5" strokeWidth={0} />}
          </button>
          <IconButton label="Skip step" onClick={onSkip} className="w-14! h-14! rounded-full! bg-surface">
            <SkipForward className="w-5 h-5" />
          </IconButton>
        </div>
        <div className="flex items-baseline justify-between gap-4 pt-4 pb-1 border-t border-line text-[15px]">
          <p className="min-w-0 truncate text-ink-2">
            {next ? (
              <>
                Next: <span className="text-ink">{next.name}</span>, {stepSummary(next)}
              </>
            ) : (
              'Last step'
            )}
          </p>
          <p className="shrink-0 text-ink-2 tabular-nums">{formatDuration(totalLeft)} left</p>
        </div>
      </footer>
    </div>
  );
}
