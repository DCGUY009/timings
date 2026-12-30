import { supabase } from '../utils/supabaseClient';
import type { ChecklistItem, HistoryTotals, PracticeStep, Reminder, Routine, SessionHistoryItem } from '../types';

/**
 * Base URL of the Timings API (the separate Backend/ Vercel project),
 * e.g. https://api.timings.online. Without a value, same-origin /api is used.
 */
const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');

const TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 3;

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string = 'error',
  ) {
    super(message);
  }
  /** Network failure, timeout or server hiccup: worth retrying later. */
  get isTransient() {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500;
  }
}

export const timeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function accessToken(forceRefresh = false): Promise<string> {
  if (forceRefresh) {
    const { data, error } = await supabase.auth.refreshSession();
    if (error || !data.session) throw new ApiError('Your session has expired, please sign in again', 401, 'unauthorized');
    return data.session.access_token;
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError('Please sign in again', 401, 'unauthorized');
  return token;
}

async function request<T>(method: string, path: string, body?: unknown, { keepalive = false } = {}): Promise<T> {
  let lastError: ApiError | null = null;
  let refreshed = false;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const token = await accessToken(refreshed);
      const res = await fetch(`${API_URL}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
        keepalive, // lets it finish while the phone is putting the page to sleep
      });

      if (res.status === 204) return undefined as T;
      const payload = await res.json().catch(() => null);

      if (res.ok) return payload as T;

      const err = new ApiError(
        payload?.error?.message || `Request failed (${res.status})`,
        res.status,
        payload?.error?.code,
      );
      // Expired access token: refresh once and retry immediately.
      if (res.status === 401 && !refreshed) {
        refreshed = true;
        lastError = err;
        attempt--; // does not count as a retry
        continue;
      }
      if (!err.isTransient) throw err;
      lastError = err;
    } catch (e) {
      if (e instanceof ApiError) {
        if (!e.isTransient) throw e;
        lastError = e;
      } else {
        const aborted = (e as Error)?.name === 'AbortError';
        lastError = new ApiError(
          aborted ? 'The server took too long to respond' : 'Network error, check your connection',
          0,
          aborted ? 'timeout' : 'network',
        );
      }
    } finally {
      clearTimeout(timer);
    }
    if (attempt < MAX_ATTEMPTS) await sleep(400 * 2 ** (attempt - 1) + Math.random() * 200);
  }
  throw lastError ?? new ApiError('Request failed', 0);
}

// ---------------------------------------------------------------------------
// DTOs (mirror Backend/src/mappers.ts)

export interface ProfileDto {
  id: string;
  name: string;
  email: string;
  isPro: boolean;
  avatarId: string;
}

export interface BootstrapDto {
  profile: ProfileDto;
  routines: Routine[];
  checklist: ChecklistItem[];
  history: SessionHistoryItem[];
  /** Missing until the database has the history_summary function */
  historyTotals?: HistoryTotals | null;
  /** Null until the server can send reminders */
  reminders?: Reminder[] | null;
  legacyAudioCount: number;
}

export interface RoutineAlert {
  inMs: number;
  title: string;
  body: string;
}

export interface SessionInput {
  id: string;
  routineId?: string | null;
  routineName: string;
  timestamp: string;
  completedAt: string;
  durationMinutes: number;
  completionRate: number;
}

/** Attach where legacy (base64) audio lives so the client can read it if needed. */
function withLegacyKeys(routine: Routine): Routine {
  return {
    ...routine,
    steps: routine.steps.map((s: PracticeStep) =>
      s.hasLegacyAudio ? { ...s, legacyAudioKey: { routineId: routine.id, stepId: s.id } } : s,
    ),
  };
}

type RoutinePayload = Omit<Routine, 'id' | 'isPreconfigured' | 'createdAt' | 'steps'> & {
  steps: (Omit<PracticeStep, 'audioData' | 'legacyAudioKey' | 'hasLegacyAudio'> & { keepLegacyAudio?: boolean })[];
};

export const api = {
  async bootstrap(): Promise<BootstrapDto> {
    const data = await request<BootstrapDto>('GET', `/v1/bootstrap?tz=${encodeURIComponent(timeZone())}`);
    return { ...data, routines: data.routines.map(withLegacyKeys) };
  },
  updateProfile: (patch: { name?: string; avatarId?: string }) =>
    request<{ profile: ProfileDto }>('PATCH', '/v1/profile', patch),

  async saveRoutine(id: string, routine: RoutinePayload): Promise<Routine> {
    const { routine: saved } = await request<{ routine: Routine }>(
      'PUT',
      `/v1/routines/${encodeURIComponent(id)}`,
      routine,
    );
    return withLegacyKeys(saved);
  },
  deleteRoutine: (id: string) => request<void>('DELETE', `/v1/routines/${encodeURIComponent(id)}`),
  setRoutineChecklistItem: (routineId: string, itemId: string, checked: boolean) =>
    request('PATCH', `/v1/routines/${encodeURIComponent(routineId)}/checklist/${encodeURIComponent(itemId)}`, {
      checked,
    }),
  setChecklistItem: (itemId: string, checked: boolean) =>
    request('PATCH', `/v1/checklist/${encodeURIComponent(itemId)}`, { checked }),

  logSession: (session: SessionInput) => request<{ ok: true }>('POST', '/v1/sessions', session),
  /** One page of sessions older than `before`, newest first. */
  olderSessions: (before: string) =>
    request<{ sessions: SessionHistoryItem[]; hasMore: boolean }>('GET', `/v1/sessions?before=${encodeURIComponent(before)}`),
  clearHistory: () => request<void>('DELETE', '/v1/sessions'),
  saveReminder: ({ routineId, ...reminder }: Reminder) =>
    request<{ reminder: Reminder }>('PUT', `/v1/reminders/${encodeURIComponent(routineId)}`, reminder),
  deleteReminder: (routineId: string) => request<void>('DELETE', `/v1/reminders/${encodeURIComponent(routineId)}`),

  pushConfig: () => request<{ publicKey: string | null }>('GET', '/v1/push/config'),
  savePushSubscription: (subscription: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    request<void>('PUT', '/v1/push/subscription', subscription),
  deletePushSubscription: (endpoint: string) => request<void>('DELETE', '/v1/push/subscription', { endpoint }),
  /** Replaces the waiting step alerts of this device; an empty list cancels them. */
  setRoutineAlerts: (endpoint: string, url: string, alerts: RoutineAlert[]) =>
    request<void>('PUT', '/v1/push/alerts', { endpoint, url, alerts }, { keepalive: true }),

  deleteAccount: () => request<void>('DELETE', '/v1/account'),
  resetWorkspace: () => request<void>('POST', '/v1/workspace/reset'),
  migrateLegacyAudio: () => request<{ migrated: number; remaining: number }>('POST', '/v1/audio/migrate-legacy'),
};

export type { RoutinePayload };
