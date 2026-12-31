import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const fromCalls: string[] = [];

// Minimal chainable stand-in for the Supabase query builder.
function query(result: { data: unknown; error: unknown; count?: number }) {
  const q: any = {};
  for (const m of ['select', 'eq', 'not', 'order', 'limit', 'update', 'delete', 'upsert', 'in', 'lt']) q[m] = () => q;
  q.maybeSingle = () => Promise.resolve(result);
  q.single = () => Promise.resolve(result);
  q.then = (res: any, rej: any) => Promise.resolve(result).then(res, rej);
  return q;
}

let tableResults: Record<string, { data: unknown; error: unknown; count?: number }> = {};

vi.mock('../src/supabase', () => ({
  AUDIO_BUCKET: 'step-audio',
  bearerToken: (req: Request) => req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || null,
  authenticate: async (token: string) => {
    if (token !== 'good-token') {
      const { unauthorized } = await import('../src/http');
      throw unauthorized('Your session has expired, please sign in again');
    }
    return { id: 'user-1', email: 'a@b.c', name: 'A' };
  },
  createAnonClient: () => ({ rpc }),
  createUserClient: () => ({
    rpc,
    from: (table: string) => {
      fromCalls.push(table);
      return query(tableResults[table] ?? { data: [], error: null });
    },
    storage: { from: () => ({ remove: vi.fn(async () => ({ error: null })), list: async () => ({ data: [], error: null }) }) },
  }),
}));

const sendNotification = vi.fn(async (..._args: unknown[]) => ({}));
vi.mock('web-push', () => ({ default: { sendNotification } }));

process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = 'anon';
process.env.ALLOWED_ORIGINS = 'https://timings.online,https://timings-*.vercel.app';

const { handleRequest } = await import('../src/app');

const call = (method: string, path: string, init: { body?: unknown; token?: string; origin?: string } = {}) =>
  handleRequest(
    new Request(`https://api.timings.online${path}`, {
      method,
      headers: {
        ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
        ...(init.origin ? { origin: init.origin } : {}),
        ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
  );

const validRoutine = {
  name: 'Morning',
  description: '',
  category: 'Focus',
  tickingSoundEnabled: true,
  steps: [{ id: 'smk-1', name: 'Breathe', description: '', duration: 60, cue: 'single-chime', type: 'work' }],
  checklist: [{ id: 'c1', label: 'Water', checked: false }],
};

beforeEach(() => {
  rpc.mockReset();
  fromCalls.length = 0;
  tableResults = {};
});

describe('routing & CORS', () => {
  it('serves health without auth, also under the /api prefix', async () => {
    for (const path of ['/v1/health', '/api/v1/health']) {
      const res = await call('GET', path);
      expect(res.status).toBe(200);
      expect((await res.json()).ok).toBe(true);
    }
  });

  it('answers preflight for allowed origins, including wildcard previews', async () => {
    const ok = await call('OPTIONS', '/v1/bootstrap', { origin: 'https://timings-git-main.vercel.app' });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://timings-git-main.vercel.app');

    const denied = await call('OPTIONS', '/v1/bootstrap', { origin: 'https://evil.example' });
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('returns 404 / 405 with JSON errors', async () => {
    expect((await call('GET', '/v1/nope')).status).toBe(404);
    const res = await call('POST', '/v1/bootstrap', { token: 'good-token' });
    expect(res.status).toBe(405);
    expect((await res.json()).error.code).toBe('method_not_allowed');
  });

  it('requires a valid bearer token', async () => {
    expect((await call('GET', '/v1/bootstrap')).status).toBe(401);
    expect((await call('GET', '/v1/bootstrap', { token: 'expired' })).status).toBe(401);
  });

  it('always sets a request id', async () => {
    const res = await call('GET', '/v1/health');
    expect(res.headers.get('x-request-id')).toBeTruthy();
  });
});

describe('PUT /v1/routines/:id', () => {
  it('saves through the transactional RPC and returns the stored routine', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    tableResults.routines = {
      data: {
        id: 'r1', template_id: null, name: 'Morning', description: '', category: 'Focus',
        last_executed: null, ticking_sound_enabled: true, created_at: '2026-01-01T00:00:00Z',
        steps: [{ id: 'smk-1', name: 'Breathe', description: '', duration: 60, cue: 'single-chime', type: 'work', position: 0, step_format: 'duration', sets: 1, reps: 1, rep_pace: 3, audio_path: null }],
        checklist: [],
      },
      error: null,
    };

    const res = await call('PUT', '/v1/routines/r1', { token: 'good-token', body: validRoutine });
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('save_routine', { p_routine: expect.objectContaining({ id: 'r1', name: 'Morning' }) });
    const body = await res.json();
    expect(body.routine.steps[0]).toMatchObject({ id: 'smk-1', stepFormat: 'duration', hasLegacyAudio: false });
  });

  it('rejects routines without steps, duplicate ids, and foreign audio paths', async () => {
    const noSteps = await call('PUT', '/v1/routines/r1', { token: 'good-token', body: { ...validRoutine, steps: [] } });
    expect(noSteps.status).toBe(400);

    const dup = await call('PUT', '/v1/routines/r1', {
      token: 'good-token',
      body: { ...validRoutine, steps: [validRoutine.steps[0], validRoutine.steps[0]] },
    });
    expect(dup.status).toBe(400);
    expect((await dup.json()).error.message).toMatch(/Duplicate step id/);

    const foreign = await call('PUT', '/v1/routines/r1', {
      token: 'good-token',
      body: { ...validRoutine, steps: [{ ...validRoutine.steps[0], audioPath: 'someone-else/x.wav' }] },
    });
    expect(foreign.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('maps RLS violations to 403', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } });
    const res = await call('PUT', '/v1/routines/r1', { token: 'good-token', body: validRoutine });
    expect(res.status).toBe(403);
  });

  it('rejects malformed JSON', async () => {
    const res = await handleRequest(
      new Request('https://api.timings.online/v1/routines/r1', {
        method: 'PUT',
        headers: { authorization: 'Bearer good-token', 'content-type': 'application/json' },
        body: '{nope',
      }),
    );
    expect(res.status).toBe(400);
  });
});

describe('POST /v1/sessions', () => {
  it('validates and forwards to log_session', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const session = {
      id: '3f1c2b9e-1111-4c4c-9a9a-123456789abc',
      routineId: 'r1',
      routineName: 'Morning',
      timestamp: 'Jun 2, 2026 • 9:00 AM',
      completedAt: '2026-06-02T09:00:00.000Z',
      durationMinutes: 21,
      completionRate: 100,
    };
    const res = await call('POST', '/v1/sessions', { token: 'good-token', body: session });
    expect(res.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith('log_session', { p_session: session });

    const bad = await call('POST', '/v1/sessions', { token: 'good-token', body: { ...session, completionRate: 300 } });
    expect(bad.status).toBe(400);
  });
});

describe('GET /v1/bootstrap', () => {
  it('works before the newer migrations are run, and passes totals on after', async () => {
    tableResults.profiles = { data: { id: 'user-1', name: 'A', email: 'a@b.c' }, error: null };
    tableResults.reminders = { data: null, error: { code: 'PGRST205', message: 'no table' } };
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'no function' } });
    const before = await (await call('GET', '/v1/bootstrap', { token: 'good-token' })).json();
    expect(before).toMatchObject({ historyTotals: null, reminders: null, history: [] });

    const totals = { sessions: 2, minutes: 20, bestStreak: 1, latestRun: null };
    tableResults.reminders = { data: [{ routine_id: 'r1', routine_name: 'S', days: [1, 3], at: '07:30:00', tz: 'Asia/Kolkata' }], error: null };
    rpc.mockResolvedValue({ data: totals, error: null });
    const after = await (await call('GET', '/v1/bootstrap?tz=Asia/Kolkata', { token: 'good-token' })).json();
    expect(rpc).toHaveBeenLastCalledWith('history_summary', { p_tz: 'Asia/Kolkata' });
    expect(after.historyTotals).toEqual(totals);
    expect(after.reminders).toEqual([{ routineId: 'r1', routineName: 'S', days: [1, 3], time: '07:30', tz: 'Asia/Kolkata' }]);

    await call('GET', '/v1/bootstrap?tz=Nowhere', { token: 'good-token' });
    expect(rpc).toHaveBeenLastCalledWith('history_summary', { p_tz: 'UTC' });
  });

  it('returns profile, routines, history and legacy audio markers', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    tableResults.profiles = { data: { id: 'user-1', name: 'A', email: 'a@b.c', is_pro: false, avatar_id: 'zen' }, error: null };
    tableResults.routines = {
      data: [
        {
          id: 'r1', template_id: 'shambhavi-mahamudra-kriya', name: 'S', description: null, category: null,
          last_executed: null, ticking_sound_enabled: false, created_at: '2026-01-01T00:00:00Z',
          steps: [
            { id: 's2', name: 'B', duration: 5, cue: 'silent', type: 'work', position: 1, step_format: 'audio-loop', sets: 1, reps: 21, rep_pace: '3.0', audio_path: null },
            { id: 's1', name: 'A', duration: 5, cue: 'silent', type: 'work', position: 0, step_format: 'duration', sets: 1, reps: 1, rep_pace: 3, audio_path: null },
          ],
          checklist: [],
        },
      ],
      error: null,
    };
    tableResults.routine_steps = { data: [{ routine_id: 'r1', id: 's2' }], error: null };
    tableResults.session_history = {
      data: [{ id: 'h1', routine_name: 'S', timestamp: 'x', created_at: '2026-01-01T00:00:00Z', duration_minutes: 3, completion_rate: 100 }],
      error: null,
    };

    const res = await call('GET', '/v1/bootstrap', { token: 'good-token' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.profile.avatarId).toBe('zen');
    expect(body.legacyAudioCount).toBe(1);
    const routine = body.routines[0];
    expect(routine.templateId).toBe('shambhavi-mahamudra-kriya');
    expect(routine.tickingSoundEnabled).toBe(false);
    expect(routine.steps.map((s: any) => s.id)).toEqual(['s1', 's2']);
    expect(routine.steps[1]).toMatchObject({ hasLegacyAudio: true, repPace: 3 });
    expect(body.history[0]).toMatchObject({ routineName: 'S', durationMinutes: 3 });
  });
});

describe('GET /v1/sessions', () => {
  it('pages through older sessions', async () => {
    const row = (i: number) => ({ id: `h${i}`, routine_name: 'S', timestamp: 'x', created_at: '2026-01-01T00:00:00Z', duration_minutes: 3, completion_rate: 100 });
    tableResults.session_history = { data: Array.from({ length: 201 }, (_, i) => row(i)), error: null };
    const page = await (await call('GET', '/v1/sessions?before=2026-02-01T00:00:00Z', { token: 'good-token' })).json();
    expect(page.sessions).toHaveLength(200);
    expect(page.hasMore).toBe(true);
    expect((await call('GET', '/v1/sessions?before=soon', { token: 'good-token' })).status).toBe(400);
  });
});

describe('DELETE /v1/account', () => {
  it('deletes the login, and says so plainly when the database is not ready', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect((await call('DELETE', '/v1/account', { token: 'good-token' })).status).toBe(204);
    expect(rpc).toHaveBeenCalledWith('delete_account');

    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'missing' } });
    expect((await call('DELETE', '/v1/account', { token: 'good-token' })).status).toBe(501);
    expect((await call('DELETE', '/v1/account')).status).toBe(401);
  });
});

describe('push', () => {
  const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } };
  const message = (over = {}) => ({ subscription, sendAt: new Date().toISOString(), kind: 'alert', title: 'Hold', body: 'Flow', url: '/', ...over });

  it('is off until configured', async () => {
    expect(await (await call('GET', '/v1/push/config')).json()).toEqual({ publicKey: null });
    expect((await call('POST', '/v1/push/send', { token: 's3cret', body: { messages: [] } })).status).toBe(503);
  });

  it('sends only with the secret, and only to real push services', async () => {
    Object.assign(process.env, { VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv', PUSH_SECRET: 's3cret' });
    expect(await (await call('GET', '/v1/push/config')).json()).toEqual({ publicKey: 'pub' });
    expect((await call('POST', '/v1/push/send', { token: 'good-token', body: { messages: [message()] } })).status).toBe(401);
    expect(sendNotification).not.toHaveBeenCalled();

    const internal = { ...subscription, endpoint: 'https://169.254.169.254/latest' };
    const soon = new Date(Date.now() + 150).toISOString();
    const started = Date.now();
    const res = await call('POST', '/v1/push/send', { token: 's3cret', body: { messages: [message({ sendAt: soon }), message({ subscription: internal })] } });
    expect(await res.json()).toEqual({ sent: 1, failed: 1 });
    expect(Date.now() - started).toBeGreaterThanOrEqual(140); // held until its time
    expect(sendNotification.mock.calls[0]![0]).toMatchObject({ endpoint: subscription.endpoint });
  });

  it('validates subscriptions, alerts and reminders', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const put = (path: string, body: unknown) => call('PUT', path, { token: 'good-token', body });
    expect((await put('/v1/push/subscription', subscription)).status).toBe(204);
    expect((await put('/v1/push/subscription', { ...subscription, endpoint: 'http://localhost/x' })).status).toBe(400);
    expect((await put('/v1/push/alerts', { endpoint: subscription.endpoint, url: '/routines/r1/run', alerts: [{ inMs: 5000, title: 'Hold', body: 'x' }] })).status).toBe(204);
    expect((await put('/v1/push/alerts', { endpoint: subscription.endpoint, url: 'https://evil.example', alerts: [] })).status).toBe(400);
    expect((await put('/v1/reminders/r1', { routineName: 'S', days: [], time: '07:30', tz: 'UTC' })).status).toBe(400);
    expect((await put('/v1/reminders/r1', { routineName: 'S', days: [1], time: '7:30', tz: 'UTC' })).status).toBe(400);
    tableResults.reminders = { data: { routine_id: 'r1', routine_name: 'S', days: [1], at: '07:30:00', tz: 'UTC' }, error: null };
    expect(await (await put('/v1/reminders/r1', { routineName: 'S', days: [1], time: '07:30', tz: 'UTC' })).json()).toMatchObject({ reminder: { time: '07:30' } });
  });
});

describe('watch sign-in', () => {
  beforeEach(() => rpc.mockReset());

  it('gives a watch a code without anyone being signed in', async () => {
    rpc.mockResolvedValue({ data: 'ABCDEFGH', error: null });
    const res = await call('POST', '/v1/watch/pairings', { body: { challenge: 'c'.repeat(43) } });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ code: 'ABCDEFGH' });
    expect(rpc).toHaveBeenCalledWith('create_watch_pairing', { p_challenge: 'c'.repeat(43) });
  });

  it('accepts a code as people type it, and says when it is unknown', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const res = await call('GET', '/v1/watch/pairings/abcd-efgh');
    expect(res.status).toBe(404);
    expect(rpc).toHaveBeenCalledWith('watch_pairing_challenge', { p_code: 'ABCDEFGH' });
  });

  it('approves once and rejects bad input before the database', async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    expect((await call('POST', '/v1/watch/pairings/ABCDEFGH/approve', { body: { authCode: 'auth-code-1' } })).status).toBe(204);
    rpc.mockClear();
    expect((await call('POST', '/v1/watch/pairings/claim', { body: { verifier: 'short' } })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('passes an email sign-in on to the watch as a refresh token', async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    const approve = await call('POST', '/v1/watch/pairings/ABCDEFGH/approve', { body: { refreshToken: 'refresh12345' } });
    expect(approve.status).toBe(204);
    expect(rpc).toHaveBeenCalledWith('approve_watch_pairing', { p_code: 'ABCDEFGH', p_auth_code: 'rt.refresh12345' });
    rpc.mockResolvedValue({ data: { status: 'approved', authCode: 'rt.refresh12345' }, error: null });
    const claim = await call('POST', '/v1/watch/pairings/claim', { body: { verifier: 'v'.repeat(43) } });
    expect(await claim.json()).toEqual({ status: 'approved', refreshToken: 'refresh12345' });
  });
});
