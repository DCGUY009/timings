// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WatchSignIn from '../components/WatchSignIn';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
// in the document: a form that is not cannot be submitted
const el = document.body.appendChild(document.createElement('div'));
const show = async (node: React.ReactNode) => {
  root = createRoot(el);
  await act(async () => root.render(node));
};
const reply = (status: number, body: unknown) => new Response(body === null ? null : JSON.stringify(body), { status });

afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('WatchSignIn', () => {
  it('sends the person to Google with the challenge of the watch', async () => {
    window.history.replaceState(null, '', '/watch');
    const fetch = vi.fn(async (_url: string) => reply(200, { challenge: 'c'.repeat(43) }));
    vi.stubGlobal('fetch', fetch);
    const leave = vi.fn();
    await show(<WatchSignIn leave={leave} />);
    const input = el.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'abcd-efgh');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => el.querySelector('button')!.click());
    await vi.waitFor(() => expect(leave).toHaveBeenCalled());
    expect(fetch.mock.calls[0]![0]).toContain('/v1/watch/pairings/ABCDEFGH');
    const url = new URL(leave.mock.calls[0]![0], 'https://x.test');
    expect(url.searchParams.get('code_challenge')).toBe('c'.repeat(43));
    expect(url.searchParams.get('redirect_to')).toBe(`${window.location.origin}/watch`);
  });

  it('hands the sign-in to the watch on return', async () => {
    sessionStorage.setItem('timings_watch_code', 'ABCDEFGH');
    window.history.replaceState(null, '', '/watch?code=auth-code-123');
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => reply(204, null));
    vi.stubGlobal('fetch', fetch);
    await show(<WatchSignIn />);
    await vi.waitFor(() => expect(el.textContent).toContain('Your watch is signing in'));
    expect(fetch.mock.calls[0]![0]).toContain('/ABCDEFGH/approve');
    expect(JSON.parse(String(fetch.mock.calls[0]![1]!.body))).toEqual({ authCode: 'auth-code-123' });
    expect(window.location.search).toBe('');
  });

  it('signs the watch in with email and password without signing this browser in', async () => {
    window.history.replaceState(null, '', '/watch');
    const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.includes('grant_type=password')) return reply(200, { refresh_token: 'refresh12345' });
      return url.endsWith('/approve') ? reply(204, null) : reply(200, { challenge: 'c'.repeat(43) });
    });
    vi.stubGlobal('fetch', fetch);
    await show(<WatchSignIn />);
    const type = (id: string, value: string) =>
      act(async () => {
        const input = el.querySelector(`#${id}`)!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    await type('watch-code', 'abcdefgh');
    await type('watch-email', 'a@b.test');
    await type('watch-password', 'secret123');
    await act(async () => [...el.querySelectorAll('button')].find((b) => b.textContent === 'Sign in with email')!.click());
    await vi.waitFor(() => expect(el.textContent).toContain('Your watch is signing in'));
    expect(JSON.parse(String(fetch.mock.calls.at(-1)![1]!.body))).toEqual({ refreshToken: 'refresh12345' });
    expect(Object.keys(localStorage)).toEqual([]);
  });
});
