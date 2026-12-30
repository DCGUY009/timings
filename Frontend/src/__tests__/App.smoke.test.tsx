// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let authCallback: ((event: string, session: any) => void) | null = null;
let currentSession: any = null;

vi.mock('../utils/supabaseClient', () => ({
  isSupabaseConfigured: true,
  initialAuthRedirect: { isEmailConfirmation: false, error: null },
  supabase: {
    auth: {
      onAuthStateChange: (cb: any) => {
        authCallback = cb;
        setTimeout(() => cb('INITIAL_SESSION', currentSession), 0);
        return { data: { subscription: { unsubscribe() {} } } };
      },
      getSession: async () => ({ data: { session: currentSession } }),
      refreshSession: async () => ({ data: { session: currentSession }, error: null }),
      signOut: async () => ({ error: null }),
    },
    storage: { from: () => ({}) },
    from: () => ({}),
  },
}));

const flush = async (ms = 50) => {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
};

/** Screens are loaded on demand, so wait for the text instead of a fixed time. */
const see = (el: HTMLElement, text: RegExp) =>
  vi.waitFor(async () => {
    await flush(20);
    expect(el.textContent).toMatch(text);
  }, 3000);

async function renderApp() {
  vi.resetModules();
  const { default: App } = await import('../App');
  const el = document.createElement('div');
  document.body.innerHTML = '';
  document.body.appendChild(el);
  await act(async () => {
    createRoot(el).render(<App />);
  });
  await flush();
  return el;
}

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  (window as any).scrollTo = () => {};
  (window as any).matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  (globalThis as any).IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});

describe('App smoke test', () => {
  it('shows the landing page when signed out, and the auth screen on /auth', async () => {
    currentSession = null;
    const el = await renderApp();
    expect(el.textContent).toMatch(/Timings/);
    await act(async () => {
      window.history.pushState(null, '', '/auth');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await see(el, /Log in/);
  });

  it('loads the workspace through the API and lands on the dashboard', async () => {
    currentSession = { access_token: 'tok', user: { id: 'u1', email: 'a@b.c', user_metadata: { name: 'Ann' } } };
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (!/\/v1\/bootstrap(\?|$)/.test(url)) return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
      return new Response(
        JSON.stringify({
          profile: { id: 'u1', name: 'Ann', email: 'a@b.c', isPro: false, avatarId: 'zen' },
          routines: [
            {
              id: 'r1', templateId: null, name: 'My Flow', description: '', category: 'Focus', lastExecuted: null,
              tickingSoundEnabled: true, createdAt: '2026-01-01T00:00:00Z',
              steps: [{ id: 's1', name: 'Breathe', description: '', duration: 60, cue: 'single-chime', type: 'work', stepFormat: 'duration', sets: 1, reps: 1, repPace: 3, audioPath: null, hasLegacyAudio: false }],
              checklist: [{ id: 'c1', label: 'Mat ready', checked: true }],
            },
          ],
          checklist: [],
          history: [],
          legacyAudioCount: 0,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    window.history.replaceState(null, '', '/routines/r1/run');
    const el = await renderApp();
    await see(el, /Steps/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ headers: { authorization: 'Bearer tok' } });
    // deep link survives the load: the timer setup for r1 is shown
    expect(window.location.pathname).toBe('/routines/r1/run');
    expect(el.textContent).toMatch(/Steps/);
    expect(el.textContent).toMatch(/My Flow/);

    await act(async () => {
      window.history.pushState(null, '', '/dashboard');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await flush();
    expect(el.textContent).toMatch(/My Flow/);
    expect(el.textContent).toMatch(/Shambhavi/);
    void authCallback;

    // finishing saves right away, resets the checklist and records skipped steps
    const { useRoutineStore } = await import('../store/useRoutineStore');
    const store = useRoutineStore.getState();
    await act(async () => {
      await store.completeSession(store.routines[0]!, 12, 50);
    });
    expect(useRoutineStore.getState().history[0]).toMatchObject({ routineName: 'My Flow', durationMinutes: 12, completionRate: 50 });
    expect(useRoutineStore.getState().routines[0]!.checklist![0]!.checked).toBe(false);
    expect(fetchMock.mock.calls.some(([url]) => /checklist\/c1$/.test(url))).toBe(true);
  });
});
