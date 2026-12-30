import { useEffect, useState } from 'react';
import type { PracticeStep } from '../types';
import { hasRecording } from '../utils/audioStorage';
import StepAudioRecorder from './recorder/StepAudioRecorder';
import { Button } from './ui/controls';
import { ConfirmDialog, Dialog } from './ui/Dialog';

interface Props {
  open: boolean;
  /** Voice steps to go through, one at a time */
  steps: PracticeStep[];
  onClose: () => void;
  onSave: (recordings: Record<string, string>, durations: Record<string, number>) => Promise<void>;
}

export default function VoiceConfigureModal({ open, steps, onClose, onSave }: Props) {
  const [index, setIndex] = useState(0);
  const [takes, setTakes] = useState<Record<string, string>>({});
  const [durations, setDurations] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (!open) return;
    setIndex(0);
    setTakes({});
    setDurations({});
    setBusy(false);
  }, [open]);

  const step = steps[index];
  if (!step) return null;

  const take = takes[step.id];
  const hasAudio = take !== undefined ? take !== '' : hasRecording(step);
  const isLast = index === steps.length - 1;
  const close = () => {
    if (saving) return;
    if (busy || Object.keys(takes).length) setConfirmDiscard(true);
    else onClose();
  };

  const forward = async () => {
    if (!isLast) return setIndex(index + 1);
    setSaving(true);
    await onSave(takes, durations).finally(() => setSaving(false));
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={close}
        title={step.name}
        footer={
          <Button variant="primary" onClick={() => void forward()} busy={saving} disabled={busy || (!hasAudio && take === undefined)}>
            {isLast ? 'Save' : 'Next recording'}
          </Button>
        }
      >
        {steps.length > 1 && (
          <p className="text-sm text-ink-3 mb-2">
            Recording {index + 1} of {steps.length}
          </p>
        )}
        <p className="leading-relaxed mb-5">
          {step.description ? `${step.description} ` : ''}
          Record it once. Timings repeats it {step.reps || 21} times for you.
        </p>
        <StepAudioRecorder
          key={step.id}
          step={step}
          audioOverride={take}
          onBusyChange={setBusy}
          onSaveAudio={(audio, length) => {
            setTakes((all) => ({ ...all, [step.id]: audio }));
            if (audio) setDurations((all) => ({ ...all, [step.id]: Math.max(1, Math.round(length)) }));
          }}
        />
      </Dialog>
      <ConfirmDialog open={confirmDiscard} title="Discard your recording?" confirm="Discard" cancel="Keep recording" danger onConfirm={onClose} onClose={() => setConfirmDiscard(false)}>
        It hasn't been saved yet.
      </ConfirmDialog>
    </>
  );
}
