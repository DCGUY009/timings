import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { Routine } from '../types';
import { formatDay } from '../utils/dates';
import { formatDuration, plural } from '../utils/format';
import { estimateRoutineSeconds } from '../utils/routineMath';

interface Props {
  routine: Routine;
  lastRun: Date | null;
  onOpen: () => void;
  showDescription?: boolean;
  /** Sits beside the row, e.g. a menu */
  action?: ReactNode;
}

export default function RoutineRow({ routine, lastRun, onOpen, showDescription, action }: Props) {
  return (
    <div className="flex items-center pr-2">
      <button type="button" onClick={onOpen} className="group min-w-0 flex-1 flex items-center gap-4 pl-5 pr-3 py-4 text-left rounded-2xl">
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-medium truncate group-hover:text-accent transition-colors">{routine.name}</span>
          {showDescription && routine.description && <span className="block text-ink-2 mt-0.5 line-clamp-2">{routine.description}</span>}
          <span className="block text-sm text-ink-3 mt-1">
            {formatDuration(estimateRoutineSeconds(routine.steps))}, {plural(routine.steps.length, 'step')}
            {lastRun && `. Last done ${lowerFirst(formatDay(lastRun))}`}
          </span>
        </span>
        {!action && <ChevronRight aria-hidden className="w-5 h-5 shrink-0 text-ink-3" />}
      </button>
      {action}
    </div>
  );
}

/** "Today" reads as "today" mid-sentence, but weekdays and months keep their capital. */
const lowerFirst = (day: string) => (day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day);
