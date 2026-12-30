import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Plus, X } from 'lucide-react';
import type { ChecklistItem, PracticeStep, Routine } from '../types';
import { newId } from '../utils/audioStorage';
import { formatDuration, plural } from '../utils/format';
import { getDefaultCue } from '../utils/preferences';
import { estimateRoutineSeconds } from '../utils/routineMath';
import { useBackGuard } from '../utils/useBackGuard';
import StepCard, { type StepErrors } from './editor/StepCard';
import { useDragReorder } from './editor/useDragReorder';
import { Button, Field, Group, IconButton, inputClass, Section, SwitchRow, TextField } from './ui/controls';

interface Props {
  routine: Routine | null; // null means "create new"
  /** Categories already in use, offered as suggestions */
  categories: string[];
  onSave: (routine: Routine) => Promise<void>;
  /** Leave the editor (the app asks first when there are unsaved changes) */
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
}

const blankStep = (): PracticeStep => ({
  id: newId(),
  name: '',
  description: '',
  duration: 60,
  cue: getDefaultCue(),
  type: 'work',
  stepFormat: 'duration',
});

export default function RoutineEditor({ routine, categories, onSave, onCancel, onDirtyChange }: Props) {
  // The parent remounts this component for another routine, so props are read once.
  const [initial] = useState(() => ({
    name: routine?.name ?? '',
    description: routine?.description ?? '',
    category: routine?.category ?? '',
    steps: routine?.steps ?? [blankStep()],
    checklist: routine?.checklist ?? ([] as ChecklistItem[]),
    ticking: routine?.tickingSoundEnabled !== false,
  }));
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [category, setCategory] = useState(initial.category);
  const [steps, setSteps] = useState<PracticeStep[]>(initial.steps);
  const [checklist, setChecklist] = useState(initial.checklist);
  const [ticking, setTicking] = useState(initial.ticking);

  const [openStep, setOpenStep] = useState<string | null>(routine ? null : initial.steps[0]!.id);
  const [checkText, setCheckText] = useState('');
  const [nameError, setNameError] = useState('');
  const [stepErrors, setStepErrors] = useState<Record<string, StepErrors>>({});
  const [saving, setSaving] = useState(false);
  const [recorderBusy, setRecorderBusy] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  const dirty =
    name !== initial.name || description !== initial.description || category !== initial.category ||
    steps !== initial.steps || checklist !== initial.checklist || ticking !== initial.ticking || recorderBusy;

  useEffect(() => onDirtyChange(dirty), [dirty]);
  useEffect(() => () => onDirtyChange(false), []);
  useBackGuard(dirty, onCancel);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const total = useMemo(() => estimateRoutineSeconds(steps), [steps]);

  // ---- steps ---------------------------------------------------------------
  const updateStep = (id: string, patch: Partial<PracticeStep>) => {
    setSteps((all) => all.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    setStepErrors(({ [id]: _cleared, ...rest }) => rest);
  };
  const insertStep = (step: PracticeStep, at: number) => {
    setSteps((all) => [...all.slice(0, at), step, ...all.slice(at)]);
    setOpenStep(step.id);
    requestAnimationFrame(() => document.getElementById(`step-${step.id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  const moveStep = (index: number, by: -1 | 1) =>
    setSteps((all) => {
      const next = [...all];
      [next[index], next[index + by]] = [next[index + by]!, next[index]!];
      return next;
    });

  const drag = useDragReorder({
    onStart: () => setOpenStep(null),
    onDrop: (from, to) =>
      setSteps((all) => {
        const next = [...all];
        next.splice(to, 0, ...next.splice(from, 1));
        return next;
      }),
  });

  // ---- checklist -----------------------------------------------------------
  const addCheck = (e?: FormEvent) => {
    e?.preventDefault();
    const label = checkText.trim();
    if (!label) return;
    setChecklist((all) => [...all, { id: newId(), label, checked: false }]);
    setCheckText('');
  };

  // ---- save ----------------------------------------------------------------
  const save = async () => {
    const errors: Record<string, StepErrors> = {};
    for (const s of steps) {
      const problem: StepErrors = {};
      if (!s.name.trim()) problem.name = 'Give this step a name.';
      if ((s.stepFormat ?? 'duration') === 'duration' && s.duration < 1) problem.duration = 'Set a length of at least 1 second.';
      if (Object.keys(problem).length) errors[s.id] = problem;
    }
    setStepErrors(errors);
    setNameError(name.trim() ? '' : 'Give your routine a name.');
    if (!name.trim()) {
      nameInput.current?.focus();
      return;
    }
    const firstBad = steps.find((s) => errors[s.id]);
    if (firstBad) {
      setOpenStep(firstBad.id);
      requestAnimationFrame(() => document.getElementById(`step-${firstBad.id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
      return;
    }

    setSaving(true);
    try {
      const pending = checkText.trim(); // typed but not added yet
      await onSave({
        id: routine?.id || newId(),
        name: name.trim(),
        description: description.trim(),
        category: category.trim(),
        steps,
        lastExecuted: routine?.lastExecuted,
        checklist: pending ? [...checklist, { id: newId(), label: pending, checked: false }] : checklist,
        tickingSoundEnabled: ticking,
      });
    } catch {
      setSaving(false); // the store showed what went wrong; keep the edits on screen
    }
  };

  return (
    <div className="enter w-full">
      <div className="sticky top-0 z-20 bg-bg border-b border-line">
        <div className="max-w-2xl mx-auto px-3 md:px-8 h-16 flex items-center gap-2">
          <IconButton label="Back to routines" onClick={onCancel}>
            <ArrowLeft className="w-5 h-5" />
          </IconButton>
          <h1 className="flex-1 min-w-0 truncate text-lg font-semibold">{routine ? 'Edit routine' : 'New routine'}</h1>
          <Button variant="primary" onClick={() => void save()} busy={saving} disabled={recorderBusy}>
            {saving ? 'Saving' : 'Save'}
          </Button>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-5 md:px-8 pt-6 pb-24">
        <div className="space-y-5 mb-10">
          <Field label="Name" error={nameError}>
            {(a11y) => (
              <input {...a11y} ref={nameInput} value={name} maxLength={120} placeholder="Morning breathing" onChange={(e) => { setName(e.target.value); setNameError(''); }} className={inputClass} />
            )}
          </Field>
          <Field label="Description (optional)">
            {(a11y) => (
              <textarea {...a11y} rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} className={`${inputClass} resize-y`} />
            )}
          </Field>
          <div>
            <TextField label="Category (optional)" value={category} maxLength={60} placeholder="Type your own, or pick one below" onChange={(e) => setCategory(e.target.value)} />
            <div className="mt-2.5 flex flex-wrap gap-2">
              {categories.map((c) => (
                <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(category === c ? '' : c)} className={`min-h-10 px-3.5 rounded-full text-sm font-medium transition-colors ${category === c ? 'bg-ink text-bg' : 'bg-raised text-ink-2 hover:text-ink'}`}>
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>

        <Section title="Steps" aside={<p className="text-[15px] text-ink-2 tabular-nums">{plural(steps.length, 'step')}, {formatDuration(total)}</p>}>
          <ol ref={drag.list} className="relative space-y-2.5">
            {steps.map((step, i) => (
              <StepCard
                key={step.id}
                step={step}
                index={i}
                count={steps.length}
                open={openStep === step.id}
                errors={stepErrors[step.id]}
                onToggle={() => !recorderBusy && setOpenStep(openStep === step.id ? null : step.id)}
                onChange={(patch) => updateStep(step.id, patch)}
                onMove={(by) => moveStep(i, by)}
                onDragStart={steps.length > 1 && !recorderBusy ? drag.begin(i) : undefined}
                onDuplicate={() => insertStep({ ...step, id: newId() }, i + 1)}
                onDelete={() => setSteps((all) => all.filter((s) => s.id !== step.id))}
                onRecorderBusy={setRecorderBusy}
              />
            ))}
          </ol>
          <Button className="w-full mt-2.5" size="lg" disabled={recorderBusy} onClick={() => insertStep(blankStep(), steps.length)}>
            <Plus className="w-5 h-5" /> Add step
          </Button>
        </Section>

        <Section title="Before you start">
          <p className="text-ink-2 -mt-1 mb-3">Things to get ready. You can tick them off each time you open the routine.</p>
          {checklist.length > 0 && (
            <Group className="mb-3">
              {checklist.map((item) => (
                <div key={item.id} className="flex items-center gap-2 pl-4 pr-1 py-1">
                  <span className="min-w-0 flex-1">{item.label}</span>
                  <IconButton label={`Remove ${item.label}`} onClick={() => setChecklist((all) => all.filter((c) => c.id !== item.id))}>
                    <X className="w-4.5 h-4.5" />
                  </IconButton>
                </div>
              ))}
            </Group>
          )}
          <form onSubmit={addCheck} className="flex gap-2">
            <input aria-label="New item" value={checkText} maxLength={200} onChange={(e) => setCheckText(e.target.value)} placeholder="Yoga mat" className={inputClass} />
            <Button type="submit" className="min-h-12!" disabled={!checkText.trim()}>Add</Button>
          </form>
        </Section>

        <Group className="px-4">
          <SwitchRow label="Ticking sound" hint="A quiet tick every second" checked={ticking} onChange={setTicking} />
        </Group>
      </div>
    </div>
  );
}
