import { Check } from 'lucide-react';
import { formatMinutes, plural } from '../../utils/format';
import { Button } from '../ui/controls';

interface Props {
  routineName: string;
  minutes: number;
  stepCount: number;
  skipped: number;
  streakDays: number;
  onDone: () => void;
}

export default function FinishScreen({ routineName, minutes, stepCount, skipped, streakDays, onDone }: Props) {
  const saved = skipped < stepCount;
  const rows = [
    ['Time', formatMinutes(minutes)],
    ['Steps done', `${stepCount - skipped} of ${stepCount}`],
    ['Streak', plural(streakDays, 'day')],
  ];
  return (
    <div className="enter min-h-full flex flex-col max-w-md mx-auto px-5">
      <main className="flex-1 flex flex-col justify-center py-10" role="status">
        <span className="w-14 h-14 grid place-items-center rounded-full bg-accent text-accent-ink mb-6">
          <Check className="w-7 h-7" strokeWidth={3} />
        </span>
        <h1 className="text-[32px] leading-tight font-semibold tracking-tight">{saved ? 'Well done' : 'Routine ended'}</h1>
        <p className="mt-2 text-lg text-ink-2">
          {saved ? `You finished ${routineName}.` : 'You skipped every step, so this session was not saved.'}
        </p>
        {saved && (
          <dl className="mt-8 divide-y divide-line border-y border-line">
            {rows.map(([label, value]) => (
              <div key={label} className="flex justify-between py-3.5">
                <dt className="text-ink-2">{label}</dt>
                <dd className="font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </main>
      <div className="pad-safe-b">
        <Button variant="primary" size="lg" className="w-full" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
