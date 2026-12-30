/**
 * A looping silent track. While it plays, phones treat the page as a media
 * player: it gets lock screen / notification shade controls and is far less
 * likely to be suspended in the background. It does pause other apps' music,
 * so it can be switched off in Settings.
 */
const PREF_KEY = 'timings_lockscreen_controls';
const SECONDS = 10; // Android ignores media shorter than 5 seconds
const RATE = 8000;

export function lockScreenControlsEnabled() {
  try {
    const saved = localStorage.getItem(PREF_KEY);
    if (saved !== null) return saved === '1';
  } catch {
    /* storage unavailable */
  }
  // on by default on phones and tablets only
  return typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
}

export function setLockScreenControls(on: boolean) {
  try {
    localStorage.setItem(PREF_KEY, on ? '1' : '0');
  } catch {
    /* storage unavailable */
  }
}

export function silentWav(seconds = SECONDS): Blob {
  const samples = Math.round(seconds * RATE);
  const view = new DataView(new ArrayBuffer(44 + samples));
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true); // 8 bit: 128 is silence
  text(36, 'data');
  view.setUint32(40, samples, true);
  new Uint8Array(view.buffer, 44).fill(128);
  return new Blob([view], { type: 'audio/wav' });
}

let audio: HTMLAudioElement | null = null;

/** Safe to call repeatedly. The first call must come from a tap (iOS). */
export function startKeepAlive() {
  if (!lockScreenControlsEnabled()) return;
  try {
    if (!audio) {
      audio = new Audio(URL.createObjectURL(silentWav()));
      audio.loop = true;
    }
    // lets chimes play even with the iPhone ring switch on silent
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    audio.play()?.catch(() => undefined);
  } catch {
    /* optional */
  }
}

export function pauseKeepAlive() {
  try {
    audio?.pause();
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'auto';
  } catch {
    /* optional */
  }
}
