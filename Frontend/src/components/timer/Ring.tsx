import type { ReactNode } from 'react';

const R = 48;
const LENGTH = 2 * Math.PI * R;

/** Progress ring that scales to its container. */
export default function Ring({ percent, tone = 'accent', children }: { percent: number; tone?: 'accent' | 'rest'; children: ReactNode }) {
  const shown = Math.min(100, Math.max(0, percent));
  return (
    <div className="relative w-full aspect-square grid place-items-center">
      <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={R} fill="none" strokeWidth="1.75" className="stroke-line" />
        {shown > 0 && (
          <circle
            cx="50" cy="50" r={R} fill="none" strokeWidth="1.75" strokeLinecap={shown < 1 ? 'butt' : 'round'}
            strokeDasharray={LENGTH}
            strokeDashoffset={LENGTH * (1 - shown / 100)}
            className={`${tone === 'rest' ? 'stroke-rest' : 'stroke-accent'} transition-[stroke-dashoffset] duration-200 ease-linear`}
          />
        )}
      </svg>
      <div className="relative text-center px-6">{children}</div>
    </div>
  );
}
