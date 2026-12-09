import { useEffect, useState } from 'react';
import type { PracticeStep } from '../types';
import { resolveStepAudio } from '../utils/audioStorage';
import { AudioRecorder } from './RoutineEditor';

interface Props {
  step: PracticeStep;
  /** Explicit audio to show instead of the step's own (e.g. an unsaved take) */
  audioOverride?: string;
  onSaveAudio: (base64: string, duration: number) => void;
}

/**
 * AudioRecorder that also shows recordings stored in Supabase Storage: they are
 * downloaded on demand and handed to the recorder as a playable blob: URL.
 */
export default function StepAudioRecorder({ step, audioOverride, onSaveAudio }: Props) {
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
    return <p className="text-xs font-mono text-on-surface-variant py-4 text-center">Loading recording...</p>;
  }

  return (
    <div className="w-full">
      {needsDownload && state === 'error' && (
        <p className="text-xs text-red-400 mb-2 text-center">
          The saved recording could not be loaded. Recording again will replace it.
        </p>
      )}
      <AudioRecorder audioData={local !== undefined ? local || undefined : resolved} onSaveAudio={onSaveAudio} />
    </div>
  );
}
