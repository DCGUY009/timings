import { useEffect, useRef } from 'react';

/**
 * While active, the browser's back button (and Android's, and the iOS swipe)
 * calls `onBack` instead of leaving the screen. Leave with
 * `navigate(..., { replace: true })` so the extra history entry goes away.
 */
export function useBackGuard(active: boolean, onBack: () => void) {
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => {
    if (!active) return;
    const push = () => window.history.pushState({ guard: true }, '', window.location.pathname);
    if (!window.history.state?.guard) push();
    const handle = () => {
      push();
      ref.current();
    };
    window.addEventListener('popstate', handle);
    return () => window.removeEventListener('popstate', handle);
  }, [active]);
}
