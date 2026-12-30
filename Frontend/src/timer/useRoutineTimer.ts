import { useCallback, useEffect, useRef, useState } from 'react';
import type { PracticeStep } from '../types';
import { chimeSynthesizer } from '../utils/AudioSynthesizer';
import { spokenCountsEnabled } from '../utils/preferences';
import { silentWav } from '../pwa/keepAlive';
import { RoutineTimer, type TimerSnapshot } from './RoutineTimer';

const TICK_MS = 200;

/**
 * Ticks from a Web Worker when possible: browsers throttle main-thread timers
 * in background tabs to once a minute, which used to freeze the routine.
 */
function startTicker(onTick: () => void): () => void {
  try {
    const src = 'let t=null;onmessage=e=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}';
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = onTick;
    worker.postMessage(TICK_MS);
    return () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };
  } catch {
    const id = setInterval(onTick, TICK_MS);
    return () => clearInterval(id);
  }
}

const speakNumber = (num: number) => {
  if (!spokenCountsEnabled() || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(String(num));
    utterance.rate = 1.15;
    utterance.volume = chimeSynthesizer.getVolume();
    window.speechSynthesis.speak(utterance);
  } catch {
    /* speech is optional */
  }
};

const playCue = (step: PracticeStep) => {
  if (step.cue === 'single-chime') chimeSynthesizer.playSingleChime();
  else if (step.cue === 'double-chime') chimeSynthesizer.playDoubleChime();
};

interface Options {
  steps: PracticeStep[];
  tickingSoundEnabled: boolean;
  /** Playable URL per step id for audio-loop steps */
  audioSources: Record<string, string>;
  onAudioError?: (message: string) => void;
}

export function useRoutineTimer({ steps, tickingSoundEnabled, audioSources, onAudioError }: Options) {
  const tickingRef = useRef(tickingSoundEnabled);
  tickingRef.current = tickingSoundEnabled;
  const sourcesRef = useRef(audioSources);
  sourcesRef.current = audioSources;
  const onAudioErrorRef = useRef(onAudioError);
  onAudioErrorRef.current = onAudioError;

  const timerRef = useRef<RoutineTimer | null>(null);
  if (!timerRef.current) {
    timerRef.current = new RoutineTimer(steps, {
      onCue: playCue,
      onRep: (rep, newSet) => {
        chimeSynthesizer.playBeep(newSet ? 1000 : 800, newSet ? 0.15 : 0.08);
        speakNumber(rep);
      },
      onSecond: (step) => {
        if (tickingRef.current && step.stepFormat !== 'audio-loop') chimeSynthesizer.playTick();
      },
      onFinish: () => chimeSynthesizer.playDoubleChime(),
    });
  }
  const timer = timerRef.current;

  useEffect(() => {
    timer.updateSteps(steps);
  }, [timer, steps]);

  const [snap, setSnap] = useState<TimerSnapshot>(() => timer.snapshot(performance.now()));
  const refresh = useCallback(() => setSnap(timer.snapshot(performance.now())), [timer]);

  // ---- audio-loop playback ------------------------------------------------
  // One player for the whole routine: iPhones only let an element play later,
  // without a tap, if that same element was first played from a tap.
  const audioRef = useRef<HTMLAudioElement | null>(null);
  /** Step whose recording is loaded in the player */
  const audioStepRef = useRef<string | null>(null);

  const stopAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
    }
    audioStepRef.current = null;
  }, []);

  /** Call from the tap that starts the routine. */
  const unlockAudio = useCallback(() => {
    chimeSynthesizer.unlock();
    try {
      const audio = (audioRef.current ??= new Audio());
      const url = URL.createObjectURL(silentWav(0.1));
      audio.src = url;
      audio
        .play()
        ?.catch(() => undefined)
        .finally(() => URL.revokeObjectURL(url));
    } catch {
      /* the routine still works, voice steps may ask for a tap */
    }
  }, []);

  const syncAudio = useCallback(() => {
    const step = timer.currentStep;
    const s = timer.snapshot(performance.now());
    if (!step || step.stepFormat !== 'audio-loop' || !s.isPlaying) {
      if (step?.stepFormat === 'audio-loop' && step.id === audioStepRef.current) audioRef.current?.pause();
      else stopAudio();
      return;
    }
    const src = sourcesRef.current[step.id];
    if (!src) {
      onAudioErrorRef.current?.(`"${step.name}" has no voice recording yet. Skipping it.`);
      timer.next(performance.now());
      refresh();
      syncAudio();
      return;
    }
    const audio = (audioRef.current ??= new Audio());
    if (audioStepRef.current !== step.id) {
      stopAudio();
      audioStepRef.current = step.id;
      audio.src = src;
      audio.onended = () => {
        const again = timer.audioLoopEnded(performance.now());
        if (again) {
          audio.currentTime = 0;
          audio.play().catch(() => undefined);
        }
        refresh();
        if (!again) syncAudio();
      };
      audio.onerror = () => {
        onAudioErrorRef.current?.(`The recording for "${step.name}" could not be played. Skipping it.`);
        timer.next(performance.now());
        refresh();
        syncAudio();
      };
    }
    audio.play().catch((e: Error) => {
      if (e.name !== 'AbortError') onAudioErrorRef.current?.('Tap play to allow audio playback.');
    });
  }, [timer, refresh, stopAudio]);

  // ---- ticking --------------------------------------------------------------
  useEffect(() => {
    if (!snap.isPlaying) return;
    let lastStep = timer.snapshot(performance.now()).stepIdx;
    const onTick = () => {
      const now = performance.now();
      timer.tick(now);
      const s = timer.snapshot(now);
      setSnap(s);
      if (s.stepIdx !== lastStep || !s.isPlaying) {
        lastStep = s.stepIdx;
        syncAudio();
      }
    };
    const stop = startTicker(onTick);
    const onVisible = () => document.visibilityState === 'visible' && onTick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [snap.isPlaying, timer, syncAudio]);

  // ---- keep the screen awake while running -------------------------------
  useEffect(() => {
    if (!snap.isPlaying || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
        if (cancelled) lock.release().catch(() => undefined);
      } catch {
        /* not allowed (battery saver, iframe...) */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && (!lock || lock.released)) void acquire();
    };
    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release().catch(() => undefined);
    };
  }, [snap.isPlaying]);

  // ---- cleanup on unmount ---------------------------------------------------
  useEffect(
    () => () => {
      stopAudio();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    },
    [stopAudio],
  );

  // ---- controls ----------------------------------------------------------------
  const act = useCallback(
    (fn: (now: number) => void) => {
      chimeSynthesizer.unlock(); // user gesture: allow audio on iOS/Safari
      fn(performance.now());
      refresh();
      syncAudio();
    },
    [refresh, syncAudio],
  );

  return {
    ...snap,
    currentStep: timer.currentStep,
    unlockAudio,
    play: () => act((n) => timer.play(n)),
    pause: () => act((n) => timer.pause(n)),
    toggle: () => act((n) => timer.toggle(n)),
    next: () => act((n) => timer.next(n)),
    back: () =>
      act((n) => {
        timer.back(n);
        stopAudio();
      }),
  };
}
