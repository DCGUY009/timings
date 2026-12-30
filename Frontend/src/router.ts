import { useEffect, useSyncExternalStore } from 'react';
import type { ActiveScreen } from './types';

/**
 * Minimal path router. Each screen has a real URL, so refreshing or sharing a
 * link keeps you where you were (Vercel rewrites unknown paths to index.html).
 *
 *   /                     landing
 *   /auth                 sign in / sign up
 *   /dashboard, /routines, /history, /settings   (/profile is an old name for /settings)
 *   /routines/new         create (or customize a copy)
 *   /routines/:id/edit    edit
 *   /routines/:id/run     timer
 */
export interface Route {
  screen: ActiveScreen;
  routineId?: string;
}

const SIMPLE: Partial<Record<ActiveScreen, string>> = {
  landing: '/',
  auth: '/auth',
  dashboard: '/dashboard',
  routines: '/routines',
  history: '/history',
  settings: '/settings',
};

export function parsePath(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '') || '/';
  const run = /^\/routines\/([^/]+)\/run$/.exec(path);
  if (run) return { screen: 'timer', routineId: decodeURIComponent(run[1]!) };
  const edit = /^\/routines\/([^/]+)\/edit$/.exec(path);
  if (edit) return { screen: 'edit-routine', routineId: decodeURIComponent(edit[1]!) };
  if (path === '/routines/new') return { screen: 'edit-routine' };
  if (path === '/profile') return { screen: 'settings' };
  const match = (Object.entries(SIMPLE) as [ActiveScreen, string][]).find(([, p]) => p === path);
  return { screen: match ? match[0] : 'landing' };
}

export function pathFor(screen: ActiveScreen, routineId?: string): string {
  if (screen === 'timer') return routineId ? `/routines/${encodeURIComponent(routineId)}/run` : '/routines';
  if (screen === 'edit-routine') return routineId ? `/routines/${encodeURIComponent(routineId)}/edit` : '/routines/new';
  return SIMPLE[screen] ?? '/';
}

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('popstate', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
}

export function navigate(screen: ActiveScreen, routineId?: string, { replace = false } = {}) {
  const target = pathFor(screen, routineId);
  if (target !== window.location.pathname) {
    if (replace) window.history.replaceState(null, '', target);
    else window.history.pushState(null, '', target);
  }
  window.scrollTo?.(0, 0);
  emit();
}

const getPath = () => window.location.pathname;

export function useRoute(): Route {
  const pathname = useSyncExternalStore(subscribe, getPath, getPath);
  return parsePath(pathname);
}

/** Keep the document title in sync with the screen. */
export function useDocumentTitle(screen: ActiveScreen) {
  useEffect(() => {
    const titles: Record<ActiveScreen, string> = {
      landing: 'Timings',
      auth: 'Log in | Timings',
      dashboard: 'Home | Timings',
      routines: 'Routines | Timings',
      history: 'Progress | Timings',
      settings: 'Settings | Timings',
      timer: 'Timer | Timings',
      'edit-routine': 'Edit routine | Timings',
    };
    document.title = titles[screen];
  }, [screen]);
}
