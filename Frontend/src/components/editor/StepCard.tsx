import type { PointerEvent } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Copy, GripVertical, Mic, Trash2 } from 'lucide-react';
import type { PracticeStep, StepFormat } from '../../types';
import { hasRecording } from '../../utils/audioStorage';
import { CUE_OPTIONS } from '../../utils/preferences';
import StepAudioRecorder from '../recorder/StepAudioRecorder';
import { stepSummary } from '../timer/stepSummary';
import { DurationField, Field, IconButton, inputClass, NumberField, Segmented, SwitchRow, TextField } from '../ui/controls';

const FORMATS: { value: StepFormat; label: string }[] = [
  { value: 'duration', label: 'Time' },
  { value: 'reps', label: 'Reps' },
  { value: 'audio-loop', label: 'My voice' },
];

const FORMAT_HINT: Record<StepFormat, string> = {
  duration: 'Runs for a set time.',
  reps: 'Counts each rep out loud, with a rest between sets.',
  'audio-loop': 'Repeats something you record, like a chant.',
};

/** `duration` means something different for each format, so switching resets it. */
function switchFormat(step: PracticeStep, format: StepFormat): Partial<PracticeStep> {
  if (format === 'reps') return { stepFormat: format, sets: 3, reps: 10, repPace: 3, duration: 30 };
  if (format === 'audio-loop') return { stepFormat: format, sets: 1, reps: 21, duration: 3 };
  return { stepFormat: format, sets: 1, reps: 1, duration: 60 };
}

export interface StepErrors {
  name?: string;
  duration?: string;
}

interface Props {
  step: PracticeStep;
  index: number;
  count: number;
  open: boolean;
  errors?: StepErrors;
  onToggle: () => void;
  onChange: (patch: Partial<PracticeStep>) => void;
  onMove: (by: -1 | 1) => void;
  /** Missing when there is nothing to reorder */
  onDragStart?: (e: PointerEvent<HTMLElement>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onRecorderBusy: (busy: boolean) => void;
}

export default function StepCard({ step, index, count, open, errors, onToggle, onChange, onMove, onDragStart, onDuplicate, onDelete, onRecorderBusy }: Props) {
  const format = step.stepFormat ?? 'duration';
  const needsVoice = format === 'audio-loop' && !hasRecording(step);

  return (
    <li id={`step-${step.id}`} className={`rounded-2xl bg-surface border scroll-mt-24 data-dragging:border-accent data-dragging:shadow-xl data-dragging:shadow-black/30 ${errors ? 'border-danger' : open ? 'border-line-strong' : 'border-line'}`}>
      <div className="flex items-center">
        {onDragStart && (
          // Pointer only: keyboard and screen reader users have the move buttons inside the card.
          <span aria-hidden title="Drag to reorder" onPointerDown={onDragStart} className="shrink-0 w-9 -mr-3 min-h-15 grid place-items-center text-ink-3 hover:text-ink touch-none cursor-grab active:cursor-grabbing">
            <GripVertical className="w-4.5 h-4.5" />
          </span>
        )}
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex-1 min-w-0 min-h-15 flex items-center gap-3.5 px-4 py-3 text-left rounded-2xl">
          <span aria-hidden className={`w-2 h-2 shrink-0 rounded-full ${step.type === 'rest' ? 'bg-rest' : 'bg-accent'}`} />
          <span className={`min-w-0 flex-1 truncate ${step.name ? 'text-ink font-medium' : 'text-ink-3'}`}>{step.name || `Step ${index + 1}`}</span>
          {needsVoice && !open && <Mic className="w-4 h-4 shrink-0 text-ink-3" aria-label="Not recorded yet" />}
          <span className="shrink-0 text-ink-2 tabular-nums">{stepSummary(step)}</span>
          <ChevronDown className={`w-5 h-5 shrink-0 text-ink-3 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      </div>

      {open && (
        <div className="px-4 pb-3 pt-1 space-y-5">
          <TextField label="Step name" value={step.name} error={errors?.name} maxLength={200} placeholder="Breathe in" onChange={(e) => onChange({ name: e.target.value })} />

          <div>
            <Segmented label="Measured by" value={format} options={FORMATS} onChange={(f) => onChange(switchFormat(step, f))} />
            <p className="mt-1.5 text-sm text-ink-3">{FORMAT_HINT[format]}</p>
          </div>

          {format === 'duration' && (
            <DurationField label="Length" value={step.duration} error={errors?.duration} onChange={(duration) => onChange({ duration })} />
          )}

          {format === 'reps' && (
            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-4">
              <NumberField label="Reps" value={step.reps || 12} onChange={(reps) => onChange({ reps })} />
              <NumberField label="Sets" value={step.sets || 1} max={100} onChange={(sets) => onChange({ sets })} />
              <NumberField label="Time per rep" unit="sec" value={step.repPace || 3} min={0.5} max={600} step={0.5} onChange={(repPace) => onChange({ repPace })} />
              {(step.sets || 1) > 1 && (
                <NumberField label="Rest after set" unit="sec" value={step.duration} min={0} max={3600} step={5} onChange={(duration) => onChange({ duration })} />
              )}
            </div>
          )}

          {format === 'audio-loop' && (
            <>
              <StepAudioRecorder
                step={step}
                onBusyChange={onRecorderBusy}
                onSaveAudio={(audioData, length) => onChange({ audioData, duration: audioData ? Math.max(1, Math.round(length)) : 3 })}
              />
              <NumberField label="Times to repeat" value={step.reps || 21} onChange={(reps) => onChange({ reps })} />
            </>
          )}

          <Segmented label="Sound at the end" value={step.cue} options={CUE_OPTIONS} onChange={(cue) => onChange({ cue })} />

          <Field label="Instructions (optional)">
            {(a11y) => (
              <textarea {...a11y} rows={2} maxLength={2000} value={step.description} onChange={(e) => onChange({ description: e.target.value })} placeholder="Shown under the step name while it runs" className={`${inputClass} resize-y`} />
            )}
          </Field>

          <div className="border-t border-line">
            <SwitchRow label="This is a rest" hint="Shown in a different color on the timer" checked={step.type === 'rest'} onChange={(rest) => onChange({ type: rest ? 'rest' : 'work' })} />
          </div>

          <div className="flex items-center gap-1 -mx-2 pt-1 border-t border-line">
            <IconButton label="Move step up" disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp className="w-5 h-5" /></IconButton>
            <IconButton label="Move step down" disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDown className="w-5 h-5" /></IconButton>
            <IconButton label="Duplicate step" onClick={onDuplicate}><Copy className="w-4.5 h-4.5" /></IconButton>
            <IconButton label={count === 1 ? 'A routine needs at least one step' : 'Delete step'} disabled={count === 1} onClick={onDelete} className="ml-auto hover:text-danger">
              <Trash2 className="w-4.5 h-4.5" />
            </IconButton>
          </div>
        </div>
      )}
    </li>
  );
}
