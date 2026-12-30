import type { PracticeStep } from '../types';

/**
 * Wall-clock driven routine timer.
 *
 * Every timed phase has an absolute deadline (`endsAt`). `tick(now)` may be
 * called at any rate (and late, e.g. when a background tab is throttled); it
 * advances through every phase whose deadline has passed, so the timer never
 * drifts and never "stalls" the way a counter decremented by setInterval does.
 * Side effects (chimes, counting) are reported through callbacks and are
 * fired exactly once per transition.
 */

export type SubPhase = 'work' | 'rest';

export interface TimerSnapshot {
  stepIdx: number;
  set: number;
  /** Rep number for 'reps' steps, loop number for 'audio-loop' steps */
  rep: number;
  sub: SubPhase;
  /** Whole seconds left in the current timed phase */
  timeLeft: number;
  /** 0..100 progress of the current phase (or loops for audio-loop steps) */
  percent: number;
  isPlaying: boolean;
  isFinished: boolean;
  /** Milliseconds spent playing so far */
  activeMs: number;
  /** Steps left early with next(), minus any the person went back and finished */
  skipped: number;
  /** Steps finished in full so far */
  completed: number;
  /** Goes up on every skip, restart or step back: planned times are off from here */
  jumps: number;
}

export interface TimerCallbacks {
  /** A step (or a set of a reps step) completed: play its cue sound */
  onCue?: (step: PracticeStep) => void;
  /** A rep began (rep >= 1). `newSet` is true for the first rep of sets 2+ */
  onRep?: (rep: number, newSet: boolean) => void;
  /** Whole-second boundary crossed while a timed phase is running */
  onSecond?: (step: PracticeStep) => void;
  /** Moved to another step (automatically or by skip/prev) */
  onStepChange?: (stepIdx: number) => void;
  onFinish?: () => void;
}

const MAX_TRANSITIONS_PER_TICK = 10_000;
/** Like a music player: "back" this early in a step means the step before it. */
const BACK_WINDOW_MS = 2_000;

export class RoutineTimer {
  private stepIdx = 0;
  private set = 1;
  private rep = 1;
  private sub: SubPhase = 'work';
  private phaseMs = 0;
  private remainingMs = 0;
  private endsAt: number | null = null;
  private playing = false;
  private finished = false;
  private lastSecond = -1;
  private activeMs = 0;
  private skipped = new Set<number>();
  /** `activeMs` when the current step began (or was restarted) */
  private stepStartedMs = 0;
  private jumps = 0;
  private playingSince: number | null = null;
  /** First rep of a reps step is announced when playback actually starts */
  private pendingRepAnnounce = false;

  constructor(
    private steps: PracticeStep[],
    private callbacks: TimerCallbacks = {},
  ) {
    this.enterStep(0, false);
  }

  /** Replace step data (e.g. a recording was added) without resetting progress. */
  updateSteps(steps: PracticeStep[]) {
    this.steps = steps;
  }

  get currentStep(): PracticeStep | undefined {
    return this.steps[this.stepIdx];
  }

  private isTimed(step = this.currentStep) {
    return !!step && step.stepFormat !== 'audio-loop';
  }

  private enterStep(idx: number, announce: boolean) {
    this.stepIdx = idx;
    this.set = 1;
    this.rep = 1;
    this.sub = 'work';
    this.lastSecond = -1;
    const step = this.steps[idx];
    if (!step) {
      this.phaseMs = 0;
    } else if (step.stepFormat === 'reps') {
      this.phaseMs = (step.repPace || 3) * 1000;
      this.pendingRepAnnounce = true;
    } else if (step.stepFormat === 'audio-loop') {
      this.phaseMs = 0;
    } else {
      this.phaseMs = Math.max(0, step.duration) * 1000;
    }
    this.remainingMs = this.phaseMs;
    this.endsAt = null;
    if (announce) this.callbacks.onStepChange?.(idx);
  }

  private beginPhase(startAt: number) {
    this.remainingMs = this.phaseMs;
    this.endsAt = this.playing && this.isTimed() ? startAt + this.phaseMs : null;
  }

  private flushRepAnnounce() {
    if (this.playing && this.pendingRepAnnounce && this.currentStep?.stepFormat === 'reps') {
      this.pendingRepAnnounce = false;
      this.callbacks.onRep?.(this.rep, this.set > 1);
    }
  }

  private goToStep(idx: number, at: number) {
    this.accumulate(at);
    this.stepStartedMs = this.activeMs;
    if (idx >= this.steps.length) {
      this.finish(at);
      return;
    }
    this.enterStep(idx, true);
    this.beginPhase(at);
    this.flushRepAnnounce();
  }

  private finish(at: number) {
    this.playing = false;
    this.accumulate(at);
    this.finished = true;
    this.endsAt = null;
    this.remainingMs = 0;
    this.callbacks.onFinish?.();
  }

  private accumulate(now: number) {
    if (this.playingSince !== null) {
      this.activeMs += Math.max(0, now - this.playingSince);
      this.playingSince = this.playing ? now : null;
    }
  }

  /** The current timed phase ended at `at`; move to the next one. */
  private completePhase(at: number) {
    const step = this.currentStep;
    if (!step) return this.finish(at);

    if (step.stepFormat === 'reps') {
      const reps = step.reps || 12;
      const sets = step.sets || 1;
      if (this.sub === 'work') {
        if (this.rep < reps) {
          this.rep += 1;
          this.phaseMs = (step.repPace || 3) * 1000;
          this.beginPhase(at);
          this.callbacks.onRep?.(this.rep, false);
          return;
        }
        if (this.set < sets) {
          this.callbacks.onCue?.(step);
          const restMs = Math.max(0, step.duration || 0) * 1000;
          if (restMs > 0) {
            this.sub = 'rest';
            this.phaseMs = restMs;
            this.beginPhase(at);
            return;
          }
        } else {
          return this.completeStep(at);
        }
      }
      // rest finished, or there is none -> next set
      this.set += 1;
      this.rep = 1;
      this.sub = 'work';
      this.phaseMs = (step.repPace || 3) * 1000;
      this.beginPhase(at);
      this.callbacks.onRep?.(1, true);
      return;
    }

    this.completeStep(at);
  }

  private completeStep(at: number) {
    if (this.currentStep) this.callbacks.onCue?.(this.currentStep);
    this.skipped.delete(this.stepIdx);
    this.goToStep(this.stepIdx + 1, at);
  }

  tick(now: number) {
    if (!this.playing || this.finished) return;
    let guard = 0;
    while (this.playing && this.endsAt !== null && now >= this.endsAt && guard++ < MAX_TRANSITIONS_PER_TICK) {
      this.completePhase(this.endsAt);
    }
    if (this.playing && this.endsAt !== null && this.currentStep) {
      const second = Math.ceil((this.endsAt - now) / 1000);
      if (this.lastSecond !== -1 && second < this.lastSecond) this.callbacks.onSecond?.(this.currentStep);
      this.lastSecond = second;
    }
  }

  play(now: number) {
    if (this.playing || this.finished || !this.steps.length) return;
    this.playing = true;
    this.playingSince = now;
    if (this.isTimed()) this.endsAt = now + this.remainingMs;
    this.lastSecond = -1;
    this.flushRepAnnounce();
    // A zero-length phase completes immediately
    this.tick(now);
  }

  pause(now: number) {
    if (!this.playing) return;
    this.tick(now);
    if (!this.playing) return;
    this.accumulate(now);
    if (this.endsAt !== null) this.remainingMs = Math.max(0, this.endsAt - now);
    this.endsAt = null;
    this.playing = false;
    this.playingSince = null;
  }

  toggle(now: number) {
    if (this.playing) this.pause(now);
    else this.play(now);
  }

  /** Skip to the next step (no cue for the skipped step). */
  next(now: number) {
    if (this.finished) return;
    this.skipped.add(this.stepIdx);
    this.jumps += 1;
    this.goToStep(this.stepIdx + 1, now);
  }

  /** Restart the current step and pause. */
  reset(now: number) {
    if (this.finished) return;
    this.pause(now);
    this.stepStartedMs = this.activeMs;
    this.enterStep(this.stepIdx, false);
  }

  /** Restart the current step, or go to the one before if this one has only just begun. Keeps playing. */
  back(now: number) {
    if (this.finished) return;
    this.tick(now);
    if (this.finished) return;
    this.accumulate(now);
    this.jumps += 1;
    const justBegan = this.activeMs - this.stepStartedMs < BACK_WINDOW_MS;
    this.goToStep(justBegan && this.stepIdx > 0 ? this.stepIdx - 1 : this.stepIdx, now);
  }

  /** An audio loop finished playing (audio-loop steps only). Returns true if another loop should play. */
  audioLoopEnded(now: number): boolean {
    const step = this.currentStep;
    if (!this.playing || !step || step.stepFormat !== 'audio-loop') return false;
    if (this.rep < (step.reps || 21)) {
      this.rep += 1;
      return true;
    }
    this.completeStep(now);
    return false;
  }

  snapshot(now: number): TimerSnapshot {
    const step = this.currentStep;
    const remaining = this.endsAt !== null ? Math.max(0, this.endsAt - now) : this.remainingMs;
    let percent = 0;
    if (this.finished) percent = 100;
    else if (step?.stepFormat === 'audio-loop') percent = ((this.rep - 1) / (step.reps || 21)) * 100;
    else if (this.phaseMs > 0) percent = ((this.phaseMs - remaining) / this.phaseMs) * 100;
    const active = this.activeMs + (this.playingSince !== null ? Math.max(0, now - this.playingSince) : 0);
    return {
      stepIdx: this.stepIdx,
      set: this.set,
      rep: this.rep,
      sub: this.sub,
      timeLeft: Math.ceil(remaining / 1000),
      percent: Math.min(100, Math.max(0, percent)),
      isPlaying: this.playing,
      isFinished: this.finished,
      activeMs: active,
      skipped: this.skipped.size,
      jumps: this.jumps,
      completed: [...Array(this.finished ? this.steps.length : this.stepIdx).keys()].filter((i) => !this.skipped.has(i)).length,
    };
  }
}
