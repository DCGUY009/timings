import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { PracticeStep } from '../../types';
import { chimeSynthesizer } from '../../utils/AudioSynthesizer';
import { IconButton } from '../ui/controls';
import Ring from './Ring';
import { stepSummary } from './stepSummary';

interface Props {
  seconds: number;
  firstStep: PracticeStep;
  onDone: () => void;
  onCancel: () => void;
}

/** Time to put the phone down and get into position. Tapping anywhere starts right away. */
export default function CountdownScreen({ seconds, firstStep, onDone, onCancel }: Props) {
  const [left, setLeft] = useState(seconds);
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  useEffect(() => {
    const endsAt = performance.now() + seconds * 1000;
    let last = seconds;
    chimeSynthesizer.playTick();
    const id = setInterval(() => {
      const now = Math.max(0, Math.ceil((endsAt - performance.now()) / 1000));
      if (now === last) return;
      last = now;
      setLeft(now);
      if (now > 0) chimeSynthesizer.playTick();
      else finishRef.current();
    }, 100);
    return () => clearInterval(id);
  }, [seconds]);

  return (
    <div className="enter relative h-full min-h-[34rem] flex flex-col max-w-xl mx-auto px-5 select-none">
      <button type="button" autoFocus onClick={finish} aria-label="Start now" className="absolute inset-0 cursor-pointer outline-offset-[-4px]" />
      <header className="relative pt-2 -mx-2 self-start">
        <IconButton label="Cancel" onClick={onCancel}>
          <X className="w-5 h-5" />
        </IconButton>
      </header>
      <main className="flex-1 min-h-0 flex flex-col items-center justify-center gap-[clamp(1rem,4dvh,2.5rem)] py-4 pointer-events-none">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">Get ready</h1>
        <div className="w-[min(74vw,42dvh,21rem)] shrink-0">
          <Ring percent={((seconds - left) / seconds) * 100}>
            <p role="timer" className="font-medium leading-none tracking-tight tabular-nums text-[clamp(3.5rem,11dvh,6rem)]">{left}</p>
          </Ring>
        </div>
        <p className="text-ink-2 text-center">
          First: <span className="text-ink">{firstStep.name}</span>, {stepSummary(firstStep)}
        </p>
      </main>
      <p className="pad-safe-b text-center text-ink-3 pointer-events-none">Tap anywhere to start now</p>
    </div>
  );
}
