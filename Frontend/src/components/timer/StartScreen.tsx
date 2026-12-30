import { Check, Mic, X } from 'lucide-react';
import type { PracticeStep, Routine } from '../../types';
import { hasRecording } from '../../utils/audioStorage';
import { formatDuration, plural } from '../../utils/format';
import { estimateRoutineSeconds } from '../../utils/routineMath';
import { Button, Group, IconButton, Section, SwitchRow } from '../ui/controls';
import NotificationPrompt from '../pwa/NotificationPrompt';
import ReminderRow from '../pwa/ReminderRow';
import { stepSummary } from './stepSummary';

interface Props {
  routine: Routine;
  steps: PracticeStep[];
  ticking: boolean;
  preparing: boolean;
  onTicking: (on: boolean) => void;
  onToggleCheck: (itemId: string) => void;
  onRecord: (step: PracticeStep) => void;
  onStart: () => void;
  onClose: () => void;
}

export default function StartScreen({ routine, steps, ticking, preparing, onTicking, onToggleCheck, onRecord, onStart, onClose }: Props) {
  const checklist = routine.checklist ?? [];
  const missing = steps.filter((s) => s.stepFormat === 'audio-loop' && !hasRecording(s)).length;

  return (
    <div className="enter min-h-full flex flex-col">
      <div className="sticky top-0 z-10 bg-bg">
        <div className="max-w-xl mx-auto px-3 py-2 flex justify-end">
          <IconButton label="Close" onClick={onClose}>
            <X className="w-5 h-5" />
          </IconButton>
        </div>
      </div>

      <main className="flex-1 w-full max-w-xl mx-auto px-5 pb-8">
        <h1 className="text-[28px] md:text-[32px] leading-tight font-semibold tracking-tight">{routine.name}</h1>
        <p className="mt-2 text-ink-2">
          {formatDuration(estimateRoutineSeconds(steps))}, {plural(steps.length, 'step')}
        </p>
        {routine.description && <p className="mt-3 text-ink-2 leading-relaxed">{routine.description}</p>}

        <div className="mt-8">
          {checklist.length > 0 && (
            <Section title="Before you start">
              <Group>
                {checklist.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="checkbox"
                    aria-checked={item.checked}
                    onClick={() => onToggleCheck(item.id)}
                    className="w-full min-h-13 flex items-center gap-3.5 px-4 py-3 text-left"
                  >
                    <span className={`w-6 h-6 shrink-0 grid place-items-center rounded-full border-2 transition-colors ${item.checked ? 'bg-accent border-accent text-accent-ink' : 'border-line-strong'}`}>
                      {item.checked && <Check className="w-3.5 h-3.5" strokeWidth={3.5} />}
                    </span>
                    <span className={item.checked ? 'text-ink-3' : 'text-ink'}>{item.label}</span>
                  </button>
                ))}
              </Group>
            </Section>
          )}

          <Section title="Steps">
            <Group>
              {steps.map((step) => {
                const voice = step.stepFormat === 'audio-loop';
                const needsVoice = voice && !hasRecording(step);
                return (
                  <div key={step.id} className="flex items-start gap-3.5 px-4 py-3.5">
                    <span aria-hidden className={`w-2 h-2 mt-2 shrink-0 rounded-full ${step.type === 'rest' ? 'bg-rest' : 'bg-accent'}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-ink">{step.name}</p>
                      {step.description && <p className="text-sm text-ink-3 mt-0.5">{step.description}</p>}
                      {voice && (
                        <button type="button" onClick={() => onRecord(step)} className="mt-1 min-h-11 inline-flex items-center gap-2 text-[15px] font-medium text-accent hover:text-accent-hover">
                          <Mic className="w-4 h-4" />
                          {needsVoice ? 'Record your voice' : 'Change recording'}
                        </button>
                      )}
                    </div>
                    <span className="shrink-0 text-ink-2 tabular-nums">{stepSummary(step)}</span>
                  </div>
                );
              })}
            </Group>
          </Section>

          <Group className="px-4">
            <SwitchRow label="Ticking sound" hint="A quiet tick every second" checked={ticking} onChange={onTicking} />
            <NotificationPrompt />
            <ReminderRow routine={routine} />
          </Group>
        </div>
      </main>

      <div className="sticky bottom-0 bg-bg border-t border-line">
        <div className="pad-safe-b max-w-xl mx-auto px-5 pt-3">
          <Button variant="primary" size="lg" className="w-full" onClick={onStart} busy={preparing} disabled={!steps.length}>
            {preparing ? 'Getting your recordings' : missing ? 'Record and start' : 'Start'}
          </Button>
        </div>
      </div>
    </div>
  );
}
