import type { CueType } from '../types';

const CUE_KEY = 'timings_default_cue';
const CUES: CueType[] = ['single-chime', 'double-chime', 'silent'];

/** The end sound given to new steps. Set in Settings. */
export function getDefaultCue(): CueType {
  try {
    const saved = localStorage.getItem(CUE_KEY) as CueType;
    if (CUES.includes(saved)) return saved;
  } catch {
    /* storage unavailable */
  }
  return 'single-chime';
}

export function setDefaultCue(cue: CueType) {
  try {
    localStorage.setItem(CUE_KEY, cue);
  } catch {
    /* storage unavailable */
  }
}

const SPOKEN_KEY = 'timings_spoken_counts';

/** Whether reps are counted out loud. On unless switched off in Settings. */
export function spokenCountsEnabled(): boolean {
  try {
    return localStorage.getItem(SPOKEN_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setSpokenCounts(on: boolean) {
  try {
    localStorage.setItem(SPOKEN_KEY, on ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
}

const COUNTDOWN_KEY = 'timings_countdown';
export const COUNTDOWN_OPTIONS = [
  { value: '0', label: 'Off' },
  { value: '5', label: '5 sec' },
  { value: '10', label: '10 sec' },
];

/** Seconds to get into position before the first step. */
export function getCountdown(): number {
  try {
    const saved = localStorage.getItem(COUNTDOWN_KEY);
    if (COUNTDOWN_OPTIONS.some((o) => o.value === saved)) return Number(saved);
  } catch {
    /* storage unavailable */
  }
  return 5;
}

export function setCountdown(seconds: number) {
  try {
    localStorage.setItem(COUNTDOWN_KEY, String(seconds));
  } catch {
    /* storage unavailable */
  }
}

export const CUE_OPTIONS: { value: CueType; label: string }[] = [
  { value: 'single-chime', label: 'One chime' },
  { value: 'double-chime', label: 'Two chimes' },
  { value: 'silent', label: 'Silent' },
];
