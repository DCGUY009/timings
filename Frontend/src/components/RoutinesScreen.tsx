import { useMemo, useState } from 'react';
import { Copy, Mic, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { Routine, SessionHistoryItem } from '../types';
import { lastRunAt } from '../utils/dates';
import RoutineRow from './RoutineRow';
import { Button, Group, inputClass, Page, Section } from './ui/controls';
import { ConfirmDialog } from './ui/Dialog';
import { Menu, type MenuItem } from './ui/Menu';

interface Props {
  customRoutines: Routine[];
  preconfiguredRoutines: Routine[];
  history: SessionHistoryItem[];
  onStartRoutine: (routine: Routine) => void;
  onEditRoutine: (routine: Routine) => void;
  onDeleteRoutine: (id: string) => void;
  onCreateRoutine: () => void;
  onEditVoice: (routine: Routine) => void;
  onDuplicate: (routine: Routine) => void;
}

export default function RoutinesScreen({ customRoutines, preconfiguredRoutines, history, onStartRoutine, onEditRoutine, onDeleteRoutine, onCreateRoutine, onEditVoice, onDuplicate }: Props) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [deleting, setDeleting] = useState<Routine | null>(null);

  // Built from the routines themselves, so a category someone made up can be filtered too.
  const categories = useMemo(
    () => [...new Set([...customRoutines, ...preconfiguredRoutines].map((r) => r.category).filter(Boolean))].sort(),
    [customRoutines, preconfiguredRoutines],
  );
  const query = search.trim().toLowerCase();
  const matches = (r: Routine) =>
    (!category || r.category === category) && (!query || `${r.name} ${r.description}`.toLowerCase().includes(query));
  const filtering = Boolean(query || category);
  const mine = customRoutines.filter(matches);
  const readyMade = preconfiguredRoutines.filter(matches);

  const row = (routine: Routine) => {
    const own = !routine.isPreconfigured;
    const items: MenuItem[] = [];
    if (own) items.push({ label: 'Edit', icon: <Pencil />, onSelect: () => onEditRoutine(routine) });
    if (routine.steps.some((s) => s.stepFormat === 'audio-loop')) items.push({ label: 'Voice recordings', icon: <Mic />, onSelect: () => onEditVoice(routine) });
    items.push({ label: own ? 'Duplicate' : 'Copy and edit', icon: <Copy />, onSelect: () => onDuplicate(routine) });
    if (own) items.push({ label: 'Delete', icon: <Trash2 />, danger: true, onSelect: () => setDeleting(routine) });
    return (
      <RoutineRow
        key={routine.id}
        routine={routine}
        lastRun={lastRunAt(routine, history)}
        showDescription
        onOpen={() => onStartRoutine(routine)}
        action={<Menu label={`More for ${routine.name}`} items={items} />}
      />
    );
  };

  return (
    <Page
      title="Routines"
      actions={
        <Button variant="primary" onClick={onCreateRoutine}>
          <Plus className="w-5 h-5" /> New
        </Button>
      }
    >
      <div className="relative mb-3">
        <Search aria-hidden className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-ink-3 pointer-events-none" />
        <input type="search" aria-label="Search routines" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className={`${inputClass} pl-11`} />
      </div>
      <div role="group" aria-label="Filter by category" className="flex gap-2 overflow-x-auto -mx-5 px-5 md:mx-0 md:px-0 py-1 mb-8 [scrollbar-width:none]">
        {['', ...categories].map((c) => (
          <button key={c || 'all'} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={`min-h-10 px-4 shrink-0 rounded-full text-[15px] font-medium transition-colors ${category === c ? 'bg-ink text-bg' : 'bg-raised text-ink-2 hover:text-ink'}`}>
            {c || 'All'}
          </button>
        ))}
      </div>

      {filtering && !mine.length && !readyMade.length ? (
        <div className="py-12 text-center">
          <p className="text-ink-2 mb-4">No routines match.</p>
          <Button onClick={() => { setSearch(''); setCategory(''); }}>Clear search</Button>
        </div>
      ) : (
        <>
          {(mine.length > 0 || !filtering) && (
            <Section title="Yours">
              {mine.length ? (
                <Group>{mine.map(row)}</Group>
              ) : (
                <div className="rounded-2xl border border-line bg-surface p-6">
                  <p className="text-ink-2 mb-4">Build a routine from timed steps, reps or your own voice.</p>
                  <Button onClick={onCreateRoutine}>Make your first routine</Button>
                </div>
              )}
            </Section>
          )}
          {readyMade.length > 0 && (
            <Section title="Ready-made">
              <Group>{readyMade.map(row)}</Group>
            </Section>
          )}
        </>
      )}

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name ?? 'routine'}?`}
        confirm="Delete"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && onDeleteRoutine(deleting.id)}
      >
        Its steps, checklist and recordings will be gone for good. Your past sessions stay in Progress.
      </ConfirmDialog>
    </Page>
  );
}
