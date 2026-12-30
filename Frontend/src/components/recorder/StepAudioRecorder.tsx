import { useEffect, useState } from 'react';
import type { PracticeStep } from '../../types';
import { resolveStepAudio } from '../../utils/audioStorage';
import { Spinner } from '../ui/controls';
import AudioRecorder from './AudioRecorder';

interface Props {
  step: PracticeStep;
  /** Explicit audio to show instead of the step's own (e.g. an unsaved take) */
  audioOverride?: string;
  onSaveAudio: (base64: string, duration: number) => void;
  onBusyChange?: (busy: boolean) => void;
}

/**
 * AudioRecorder that also shows recordings stored in Supabase Storage: they are
 * downloaded on demand and handed to the recorder as a playable blob: URL.
 */
export default function StepAudioRecorder({ step, audioOverride, onSaveAudio, onBusyChange }: Props) {
  const local = audioOverride !== undefined ? audioOverride : step.audioData;
  const [resolved, setResolved] = useState<string | undefined>(undefined);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');

  const needsDownload = local === undefined && Boolean(step.audioPath || step.hasLegacyAudio);

  useEffect(() => {
    if (!needsDownload) return;
    let cancelled = false;
    setState('loading');
    resolveStepAudio(step)
      .then((url) => {
        if (cancelled) return;
        setResolved(url ?? undefined);
        setState('idle');
      })
      .catch(() => !cancelled && setState('error'));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsDownload, step.audioPath, step.hasLegacyAudio, step.id]);

  if (needsDownload && state === 'loading') {
    return (
      <p className="flex items-center gap-2.5 py-3 text-ink-2">
        <Spinner /> Loading your recording
      </p>
    );
  }

  return (
    <div className="w-full">
      {needsDownload && state === 'error' && (
        <p className="text-sm text-danger mb-3">Your saved recording could not be loaded. Recording again will replace it.</p>
      )}
      <AudioRecorder audioData={local !== undefined ? local || undefined : resolved} onSaveAudio={onSaveAudio} onBusyChange={onBusyChange} />
    </div>
  );
}
