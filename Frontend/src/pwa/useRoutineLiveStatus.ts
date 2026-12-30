import { useEffect, useRef } from 'react';
import { pauseKeepAlive, startKeepAlive } from './keepAlive';
import { api, type RoutineAlert } from '../api/client';
import { usePushStore } from './push';
import { closeRoutineNotification, showRoutineNotification } from './notifications';

interface LiveStatus {
  /** The timer screen is running a routine (playing or paused) */
  active: boolean;
  isPlaying: boolean;
  isFinished: boolean;
  routineName: string;
  stepName: string;
  stepIdx: number;
  stepCount: number;
  /** Goes up when a step is skipped, restarted or returned to */
  jumps: number;
  /** Seconds left in the step, for timed steps only */
  secondsLeft: number | null;
  /** Step changes still to come, as of now */
  upcoming: () => RoutineAlert[];
  play: () => void;
  pause: () => void;
  next: () => void;
  back: () => void;
}

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Mirrors the running routine outside the app: lock screen controls, notification, vibration. */
export function useRoutineLiveStatus(status: LiveStatus) {
  const ref = useRef(status);
  ref.current = status;
  const { active, isPlaying, isFinished, routineName, stepName, stepIdx, stepCount, jumps } = status;
  const running = active && !isFinished;

  // ---- silent track + lock screen buttons --------------------------------
  useEffect(() => {
    if (!running) return;
    if (isPlaying) startKeepAlive();
    else pauseKeepAlive();
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [running, isPlaying]);

  useEffect(() => {
    if (!running || !('mediaSession' in navigator)) return;
    const actions: [MediaSessionAction, () => void][] = [
      ['play', () => ref.current.play()],
      ['pause', () => ref.current.pause()],
      ['nexttrack', () => ref.current.next()],
      ['previoustrack', () => ref.current.back()],
    ];
    const set = (action: MediaSessionAction, handler: (() => void) | null) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        /* action not supported here */
      }
    };
    actions.forEach(([action, handler]) => set(action, handler));
    return () => {
      actions.forEach(([action]) => set(action, null));
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
    };
  }, [running]);

  useEffect(() => {
    if (!running || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: stepName,
      artist: `Step ${stepIdx + 1} of ${stepCount}`,
      album: routineName,
      artwork: [{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
    });
  }, [running, routineName, stepName, stepIdx, stepCount]);

  // ---- notification while the app is in the background --------------------
  const lastStep = useRef(stepIdx);
  useEffect(() => {
    const stepChanged = lastStep.current !== stepIdx;
    lastStep.current = stepIdx;
    if (stepChanged && running && isPlaying) navigator.vibrate?.(200);
    if (!active) return;

    // With push, the server announces the steps, even if the phone suspends this page.
    const show = (wantsAlert: boolean) => {
      const alert = wantsAlert && !usePushStore.getState().endpoint;
      if (document.visibilityState !== 'hidden') return void closeRoutineNotification();
      const s = ref.current;
      if (s.isFinished) return void showRoutineNotification('Practice complete', s.routineName, { alert });
      const state = !s.isPlaying ? 'Paused' : s.secondsLeft ? `ends ${clock(Date.now() + s.secondsLeft * 1000)}` : 'Running';
      void showRoutineNotification(s.stepName, `${s.routineName} · Step ${s.stepIdx + 1}/${s.stepCount} · ${state}`, { alert });
    };
    show(stepChanged || isFinished);
    const onVisibility = () => show(false);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [active, running, isPlaying, isFinished, stepIdx]);

  // ---- step alerts from the server, only while the app is out of sight -----
  useEffect(() => {
    if (!running || !isPlaying) return;
    let scheduled = false;
    const sync = () => {
      const { endpoint } = usePushStore.getState();
      const hidden = document.visibilityState === 'hidden';
      if (!endpoint || (!hidden && !scheduled)) return;
      scheduled = hidden;
      void api.setRoutineAlerts(endpoint, window.location.pathname, hidden ? ref.current.upcoming() : []).catch(() => undefined);
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      const { endpoint } = usePushStore.getState();
      // Paused, skipped or left: the times are no longer right.
      if (scheduled && endpoint) void api.setRoutineAlerts(endpoint, window.location.pathname, []).catch(() => undefined);
    };
  }, [running, isPlaying, jumps]);

  useEffect(
    () => () => {
      pauseKeepAlive();
      void closeRoutineNotification();
    },
    [],
  );

  useEffect(() => {
    if (isFinished) pauseKeepAlive();
  }, [isFinished]);
}
