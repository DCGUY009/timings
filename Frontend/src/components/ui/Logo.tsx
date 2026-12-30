/**
 * The Timings mark: one routine drawn as a ring of steps (work, rest, work).
 * Same shape as public/favicon.svg and the app icons.
 */
export default function Logo({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg viewBox="76 76 360 360" className={className} fill="none" strokeWidth="68" strokeLinecap="round" aria-hidden>
      <path className="stroke-accent" d="M309.5 120.2A146 146 0 0 1 346.9 370.3" />
      <path className="stroke-rest" d="M244.5 401.5A146 146 0 0 1 186.3 384.3" />
      <path className="stroke-accent" d="M117.5 302.3A146 146 0 0 1 202.5 120.2" />
    </svg>
  );
}
