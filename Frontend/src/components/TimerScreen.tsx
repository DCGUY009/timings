import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PracticeStep, Routine } from '../types';
import { routineProps, track } from '../analytics';
import { pauseKeepAlive, startKeepAlive } from '../pwa/keepAlive';
import { useRoutineLiveStatus } from '../pwa/useRoutineLiveStatus';
import { useRoutineStore } from '../store/useRoutineStore';
import { useRoutineTimer } from '../timer/useRoutineTimer';
import { chimeSynthesizer } from '../utils/AudioSynthesizer';
import { hasRecording, resolveStepAudio } from '../utils/audioStorage';
import { useBackGuard } from '../utils/useBackGuard';
import FinishScreen from './timer/FinishScreen';
import RunScreen from './timer/RunScreen';
import StartScreen from './timer/StartScreen';
import { ConfirmDialog } from './ui/Dialog';
import VoiceConfigureModal from './VoiceConfigureModal';

interface TimerScreenProps {
  /** Live routine from the store: updates (e.g. new recordings) flow in automatically */
  routine: Routine;
  /** Called once, the moment the last step ends */
  onFinished: (minutes: number, completionRate: number) => void;
  onClose: () => void;
}

const EMPTY_STEP: PracticeStep = { id: 'empty-step', name: 'No steps', description: '', duration: 0, cue: 'silent', type: 'work' };

export default function TimerScreen({ routine, onFinished, onClose }: TimerScreenProps) {
  const [phase, setPhase] = useState<'setup' | 'timer'>('setup');
  const [confirmExit, setConfirmExit] = useState(false);
  const [voiceSteps, setVoiceSteps] = useState<PracticeStep[] | null>(null);
  const [startAfterVoice, setStartAfterVoice] = useState(false);
  const [ticking, setTicking] = useState(routine.tickingSoundEnabled !== false);
  const [audioSources, setAudioSources] = useState<Record<string, string>>({});
  const [isPreparing, setIsPreparing] = useState(false);

  const saveStepRecordings = useRoutineStore((s) => s.saveStepRecordings);
  const setRoutineTicking = useRoutineStore((s) => s.setRoutineTicking);
  const toggleRoutineCheck = useRoutineStore((s) => s.toggleRoutineCheck);
  const notify = useRoutineStore((s) => s.notify);
  const streakDays = useRoutineStore((s) => s.streakDays);

  const steps = useMemo(() => routine.steps ?? [], [routine.steps]);
  const onAudioError = useCallback((message: string) => notify('error', message), [notify]);
  const t = useRoutineTimer({ steps, tickingSoundEnabled: ticking, audioSources, onAudioError });
  const step = steps[t.stepIdx] ?? steps[0] ?? EMPTY_STEP;
  const minutes = Math.max(1, Math.round(t.activeMs / 60_000));

  // Start only after the loaded audio sources have been rendered into the timer hook
  const [pendingStart, setPendingStart] = useState(false);
  useEffect(() => {
    if (!pendingStart) return;
    setPendingStart(false);
    t.play();
  }, [pendingStart]);

  const restartStep = () => {
    const wasPlaying = t.isPlaying;
    t.reset();
    if (wasPlaying) t.play();
  };

  useRoutineLiveStatus({
    active: phase === 'timer',
    isPlaying: t.isPlaying,
    isFinished: t.isFinished,
    routineName: routine.name,
    stepName: step.name,
    stepIdx: t.stepIdx,
    stepCount: steps.length,
    secondsLeft: (step.stepFormat ?? 'duration') === 'duration' ? t.timeLeft : null,
    play: t.play,
    pause: t.pause,
    next: t.next,
    reset: restartStep,
  });

  // ---- leaving -------------------------------------------------------------
  const resumeOnCancel = useRef(false);
  const askToExit = () => {
    if (t.isFinished) return onClose();
    if (confirmExit) return;
    resumeOnCancel.current = t.isPlaying;
    t.pause();
    setConfirmExit(true);
  };
  useBackGuard(phase === 'timer', askToExit);

  // ---- analytics -----------------------------------------------------------
  const baseProps = () => ({ ...routineProps(routine), phase });
  const progressProps = () => ({
    step_index: t.stepIdx,
    step_name: step.name,
    step_type: step.type,
    step_format: step.stepFormat ?? 'duration',
    percent_complete: Math.round(t.percent),
    active_seconds: Math.round(t.activeMs / 1000),
  });

  // Step progression (fires for natural advances and skips alike).
  const lastTrackedStep = useRef<number | null>(null);
  useEffect(() => {
    if (phase !== 'timer' || t.isFinished || lastTrackedStep.current === t.stepIdx) return;
    lastTrackedStep.current = t.stepIdx;
    track('routine_step_reached', { ...baseProps(), ...progressProps() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, t.stepIdx, t.isFinished]);

  // Save as soon as the routine ends, so closing the app here cannot lose it.
  const reported = useRef(false);
  useEffect(() => {
    if (!t.isFinished || reported.current) return;
    reported.current = true;
    track('routine_finished', { ...baseProps(), active_seconds: Math.round(t.activeMs / 1000), steps_skipped: t.skipped });
    const rate = Math.round(((steps.length - t.skipped) / Math.max(1, steps.length)) * 100);
    if (rate > 0) onFinished(minutes, rate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.isFinished]);

  // ---- starting ------------------------------------------------------------
  /** Load every voice recording before starting, so playback never waits on the network. */
  const prepareAndStart = async (routineSteps: PracticeStep[]) => {
    chimeSynthesizer.unlock();
    startKeepAlive(); // while we still have the tap, which iOS requires
    setIsPreparing(true);
    try {
      const loops = routineSteps.filter((s) => s.stepFormat === 'audio-loop');
      const entries = await Promise.all(loops.map(async (s) => [s.id, await resolveStepAudio(s)] as const));
      const sources: Record<string, string> = {};
      for (const [id, url] of entries) if (url) sources[id] = url;
      setAudioSources(sources);
      track('routine_started', routineProps(routine));
      setPhase('timer');
      setPendingStart(true);
    } catch (e) {
      pauseKeepAlive();
      notify('error', (e as Error).message || 'Your recordings could not be loaded. Check your connection and try again.');
    } finally {
      setIsPreparing(false);
    }
  };

  const handleStart = () => {
    const missing = steps.filter((s) => s.stepFormat === 'audio-loop' && !hasRecording(s));
    if (!missing.length) return void prepareAndStart(steps);
    setStartAfterVoice(true);
    setVoiceSteps(missing);
  };

  const handleRecorded = async (recordings: Record<string, string>, durations: Record<string, number>) => {
    if (Object.keys(recordings).length) {
      try {
        await saveStepRecordings(routine, recordings, durations);
      } catch {
        return; // the store already reported the error; keep the dialog open
      }
    }
    setVoiceSteps(null);
    if (!startAfterVoice) return;
    const merged = steps.map((s) => (recordings[s.id] ? { ...s, audioData: recordings[s.id] } : s));
    if (merged.some((s) => s.stepFormat === 'audio-loop' && !hasRecording(s))) {
      notify('info', 'Record every voice step to start this routine.');
      return;
    }
    void prepareAndStart(merged);
  };

  const handleTicking = async (on: boolean) => {
    track('ticking_sound_toggled', { ...baseProps(), enabled: on });
    setTicking(on);
    try {
      await setRoutineTicking(routine, on);
    } catch {
      setTicking(!on);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-bg text-ink overflow-y-auto">
      {t.isFinished ? (
        <FinishScreen routineName={routine.name} minutes={minutes} stepCount={steps.length} skipped={t.skipped} streakDays={streakDays} onDone={onClose} />
      ) : phase === 'setup' ? (
        <StartScreen
          routine={routine}
          steps={steps}
          ticking={ticking}
          preparing={isPreparing}
          onTicking={handleTicking}
          onToggleCheck={(id) => toggleRoutineCheck(routine, id)}
          onRecord={(s) => { setStartAfterVoice(false); setVoiceSteps([s]); }}
          onStart={handleStart}
          onClose={() => { track('routine_abandoned', { ...baseProps(), ...progressProps() }); onClose(); }}
        />
      ) : (
        <RunScreen
          steps={steps}
          step={step}
          snap={t}
          ticking={ticking}
          shortcuts={!confirmExit}
          onTicking={handleTicking}
          onToggle={() => { track(t.isPlaying ? 'routine_paused' : 'routine_resumed', { ...baseProps(), ...progressProps() }); t.toggle(); }}
          onSkip={() => { track('routine_step_skipped', { ...baseProps(), ...progressProps() }); t.next(); }}
          onRestartStep={() => { track('routine_reset', { ...baseProps(), ...progressProps() }); restartStep(); }}
          onClose={askToExit}
        />
      )}

      <ConfirmDialog
        open={confirmExit}
        title="End this routine?"
        confirm="End routine"
        cancel="Keep going"
        danger
        onClose={() => {
          setConfirmExit(false);
          if (resumeOnCancel.current) t.play();
          resumeOnCancel.current = false;
        }}
        onConfirm={() => {
          resumeOnCancel.current = false;
          track('routine_abandoned', { ...baseProps(), ...progressProps() });
          onClose();
        }}
      >
        It's paused for now. If you end it, this session won't be saved.
      </ConfirmDialog>

      <VoiceConfigureModal open={!!voiceSteps} steps={voiceSteps ?? []} onClose={() => setVoiceSteps(null)} onSave={handleRecorded} />
    </div>
  );
}
