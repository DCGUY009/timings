import { useEffect, useState } from 'react';
import { DEFAULT_ROUTINES } from '../data/defaultRoutines';
import { formatClock, formatDuration, plural } from '../utils/format';
import { estimateRoutineSeconds } from '../utils/routineMath';
import type { AuthMode } from './AuthScreen';
import InfoModal, { INFO_PAGES, type InfoPage } from './InfoModal';
import InstallCard from './pwa/InstallCard';
import Ring from './timer/Ring';
import { Button } from './ui/controls';
import Logo from './ui/Logo';

const DEMO = [
  { name: 'Breathe in', seconds: 4, rest: false },
  { name: 'Hold', seconds: 4, rest: true },
  { name: 'Breathe out', seconds: 6, rest: false },
];
const DEMO_LENGTH = DEMO.reduce((sum, s) => sum + s.seconds, 0);

/** The real timer face, running a short breathing cycle. */
function Demo() {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const id = setInterval(() => setElapsed(((Date.now() - started) / 1000) % DEMO_LENGTH), 200);
    return () => clearInterval(id);
  }, []);
  let into = elapsed;
  let index = 0;
  while (into >= DEMO[index]!.seconds && index < DEMO.length - 1) into -= DEMO[index++]!.seconds;
  const step = DEMO[index]!;
  return (
    <div className="w-[min(72vw,20rem)]" role="img" aria-label="The Timings timer running a breathing routine">
      <Ring percent={(into / step.seconds) * 100} tone={step.rest ? 'rest' : 'accent'}>
        <p className="text-7xl font-medium leading-none tracking-tight tabular-nums">{formatClock(Math.ceil(step.seconds - into))}</p>
        <p className="mt-3 text-xl text-ink-2">{step.name}</p>
      </Ring>
    </div>
  );
}

const POINTS = [
  { title: 'You hear what comes next', body: 'A soft chime ends each step, and reps are counted out loud. Leave the phone on the floor.' },
  { title: 'Time, reps or your own voice', body: 'Mix timed steps with sets and reps, or record a chant once and let it repeat.' },
  { title: 'Everywhere you practice', body: 'Your routines follow your account. Add Timings to your home screen and it opens like any other app.' },
];

export default function LandingPage({ onAuth }: { onAuth: (mode: AuthMode) => void }) {
  const [info, setInfo] = useState<InfoPage | null>(null);
  const wrap = 'w-full max-w-5xl mx-auto px-5 md:px-8';

  return (
    <div className="enter min-h-dvh">
      <header className={`${wrap} py-5 flex items-center justify-between`}>
        <p className="flex items-center gap-2.5 text-xl font-semibold tracking-tight">
          <Logo className="w-7 h-7" />
          Timings
        </p>
        <Button variant="ghost" onClick={() => onAuth('login')}>Log in</Button>
      </header>

      <main>
        <section className={`${wrap} pt-8 md:pt-20 pb-16 md:pb-28 grid md:grid-cols-[1.15fr_1fr] gap-14 items-center`}>
          <div>
            <h1 className="text-[40px] md:text-[56px] leading-[1.06] font-semibold tracking-tight">Finish your routine without watching the clock</h1>
            <p className="mt-5 text-lg md:text-xl text-ink-2 leading-relaxed max-w-lg">
              Timings leads you through breathwork, workouts and focused work with quiet sounds, step by step.
            </p>
            <Button variant="primary" size="lg" className="mt-8 w-full sm:w-auto sm:px-10" onClick={() => onAuth('signup')}>Create a free account</Button>
          </div>
          <div className="flex justify-center"><Demo /></div>
        </section>

        <div className={wrap}><InstallCard className="mb-16" /></div>

        <section className="border-t border-line">
          <div className={`${wrap} py-14 md:py-20 grid md:grid-cols-3 gap-10`}>
            {POINTS.map((p) => (
              <div key={p.title}>
                <h2 className="text-xl font-semibold">{p.title}</h2>
                <p className="mt-2.5 text-ink-2 leading-relaxed">{p.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-line">
          <div className={`${wrap} py-14 md:py-20 grid md:grid-cols-[1fr_1.6fr] gap-8 md:gap-14`}>
            <div>
              <h2 className="text-[28px] md:text-[32px] leading-tight font-semibold tracking-tight">Routines ready to use</h2>
              <p className="mt-3 text-ink-2 leading-relaxed">Use one as it is, copy it and change it, or build your own from scratch.</p>
            </div>
            <ul className="divide-y divide-line border-y border-line">
              {DEFAULT_ROUTINES.map((r) => (
                <li key={r.id} className="py-4 flex items-baseline justify-between gap-6">
                  <span className="min-w-0">
                    <span className="block text-lg font-medium">{r.name}</span>
                    <span className="block text-sm text-ink-3 mt-0.5">{r.category}, {plural(r.steps.length, 'step')}</span>
                  </span>
                  <span className="shrink-0 text-ink-2 tabular-nums">{formatDuration(estimateRoutineSeconds(r.steps))}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className={`${wrap} py-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 text-[15px] text-ink-3`}>
          <p>© {new Date().getFullYear()} Timings</p>
          <nav aria-label="Legal" className="flex gap-6">
            {INFO_PAGES.map((p) => (
              <button key={p.id} type="button" onClick={() => setInfo(p.id)} className="min-h-11 hover:text-ink transition-colors">{p.title}</button>
            ))}
          </nav>
        </div>
      </footer>
      <InfoModal page={info} onClose={() => setInfo(null)} />
    </div>
  );
}
