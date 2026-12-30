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

export const CUE_OPTIONS: { value: CueType; label: string }[] = [
  { value: 'single-chime', label: 'One chime' },
  { value: 'double-chime', label: 'Two chimes' },
  { value: 'silent', label: 'Silent' },
];
