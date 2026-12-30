import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';
import { initialAuthRedirect, isSupabaseConfigured, supabase } from '../utils/supabaseClient';
import { api, ApiError, timeZone, type RoutinePayload, type SessionInput } from '../api/client';
import { newId, recordingAsDataUrl, uploadRecording } from '../utils/audioStorage';
import { calculateStreak, sessionDisplayTimestamp } from '../utils/dates';
import { findTemplateCopy, isTemplateCopy } from '../data/templates';
import { identifyUser, resetAnalytics, routineProps, track } from '../analytics';
import { dropPush, syncPush } from '../pwa/push';
import type { ChecklistItem, HistoryTotals, Reminder, Routine, SessionHistoryItem, User } from '../types';

export { calculateStreak } from '../utils/dates';

export type LoadStatus = 'booting' | 'signed-out' | 'loading' | 'ready' | 'error';

export interface Notice {
  id: number;
  kind: 'error' | 'success' | 'info';
  message: string;
}

interface RoutineState {
  status: LoadStatus;
  loadError: string | null;
  user: User | null;
  routines: Routine[];
  checklist: ChecklistItem[];
  /** The newest sessions; older ones are loaded on request */
  history: SessionHistoryItem[];
  /** All-time totals from the server */
  totals: HistoryTotals | null;
  hasOlderSessions: boolean;
  loadingOlder: boolean;
  streakDays: number;
  /** Null when the server cannot send reminders */
  reminders: Reminder[] | null;
  /** Routine being edited (draft) */
  activeRoutine: Routine | null;
  /** Checklist ticks on built-in routines the user has no saved copy of (session only). */
  templateChecks: Record<string, Record<string, boolean>>;
  showEmailConfirmedAlert: boolean;
  /** Opened a password-reset link: ask for a new password */
  passwordRecovery: boolean;
  notices: Notice[];

  initialize: () => void;
  reload: () => Promise<void>;
  notify: (kind: Notice['kind'], message: string) => void;
  dismissNotice: (id: number) => void;
  setActiveRoutine: (routine: Routine | null) => void;

  saveRoutine: (routine: Routine) => Promise<Routine>;
  deleteRoutine: (id: string) => Promise<void>;
  toggleRoutineCheck: (routine: Routine, itemId: string) => Promise<void>;
  toggleGlobalCheck: (itemId: string) => Promise<void>;
  setRoutineTicking: (routine: Routine, enabled: boolean) => Promise<void>;
  /** `durations`: length in seconds of each new recording */
  saveStepRecordings: (routine: Routine, recordings: Record<string, string>, durations?: Record<string, number>) => Promise<Routine>;
  createCustomCopy: (routine: Routine) => Promise<Routine>;
  completeSession: (routine: Routine, durationMinutes: number, completionRate?: number) => Promise<void>;
  saveReminder: (reminder: Omit<Reminder, 'tz'>) => Promise<void>;
  deleteReminder: (routineId: string) => Promise<void>;
  loadOlderSessions: () => Promise<void>;
  /** Deletes the login and everything stored with it. */
  deleteAccount: () => Promise<void>;
  clearHistory: () => Promise<void>;
  resetWorkspace: () => Promise<void>;
  updateProfile: (patch: { name?: string; avatarId?: string }) => Promise<void>;
  logout: () => Promise<void>;
}

// ---------------------------------------------------------------------------
// Module level bookkeeping (not UI state)

let initialized = false;
let loadedUserId: string | null = null;
let loadSeq = 0;
let noticeSeq = 0;
let migratingAudio = false;

/** Saves of the same routine run one after another, never interleaved. */
const saveQueues = new Map<string, Promise<unknown>>();
function serialize<T>(key: string, task: () => Promise<T>): Promise<T> {
  const prev = saveQueues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  saveQueues.set(key, next);
  next.finally(() => {
    if (saveQueues.get(key) === next) saveQueues.delete(key);
  });
  return next;
}

// Sessions that could not be sent (offline) are kept and re-sent on next load.
const pendingKey = (userId: string) => `timings_pending_sessions_${userId}`;
function readPending(userId: string): SessionInput[] {
  try {
    return JSON.parse(localStorage.getItem(pendingKey(userId)) || '[]');
  } catch {
    return [];
  }
}
function writePending(userId: string, items: SessionInput[]) {
  if (items.length) localStorage.setItem(pendingKey(userId), JSON.stringify(items));
  else localStorage.removeItem(pendingKey(userId));
}

async function flushPendingSessions(userId: string) {
  const pending = readPending(userId);
  if (!pending.length) return;
  const remaining: SessionInput[] = [];
  for (const session of pending) {
    try {
      await api.logSession(session);
    } catch (e) {
      if (e instanceof ApiError && e.isTransient) remaining.push(session);
    }
  }
  writePending(userId, remaining);
}

function clearLocalData() {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('timings_') || key.startsWith('audio_loop_')) localStorage.removeItem(key);
  }
}

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

const emptyData = {
  routines: [] as Routine[],
  checklist: [] as ChecklistItem[],
  history: [] as SessionHistoryItem[],
  totals: null as HistoryTotals | null,
  hasOlderSessions: false,
  loadingOlder: false,
  streakDays: 0,
  reminders: null as Reminder[] | null,
  activeRoutine: null,
  templateChecks: {},
};

// ---------------------------------------------------------------------------

export const useRoutineStore = create<RoutineState>((set, get) => {
  const upsertLocal = (saved: Routine) =>
    set((s) => ({
      routines: s.routines.some((r) => r.id === saved.id)
        ? s.routines.map((r) => (r.id === saved.id ? saved : r))
        : [...s.routines, saved],
    }));

  async function loadData(userId: string, { silent = false } = {}) {
    const seq = ++loadSeq;
    if (!silent) set({ status: 'loading', loadError: null });
    try {
      await flushPendingSessions(userId);
      const data = await api.bootstrap();
      if (seq !== loadSeq || loadedUserId !== userId) return;

      set((s) => ({
        status: 'ready',
        loadError: null,
        user: {
          ...(s.user ?? { email: data.profile.email }),
          id: userId,
          name: data.profile.name,
          email: s.user?.email || data.profile.email,
          isPro: data.profile.isPro,
          avatarId: data.profile.avatarId,
        },
        routines: data.routines,
        checklist: data.checklist,
        history: data.history,
        totals: data.historyTotals ?? null,
        hasOlderSessions: (data.historyTotals?.sessions ?? 0) > data.history.length,
        streakDays: calculateStreak(data.history, new Date(), data.historyTotals?.latestRun),
        reminders: data.reminders ?? null,
      }));
      const loaded = get().user;
      if (loaded) identifyUser(loaded);

      if (data.reminders) {
        void syncPush();
        // Travelling: 7:00 should mean 7:00 where the person is now.
        for (const r of data.reminders) if (r.tz !== timeZone()) void get().saveReminder(r).catch(() => undefined);
      }

      if (data.legacyAudioCount > 0) void migrateLegacyAudio(userId);
    } catch (e) {
      if (seq !== loadSeq) return;
      if (e instanceof ApiError && e.status === 401) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
        // Never bounce the user back silently: say why sign-in did not stick.
        get().notify('error', `Signed out: the server rejected your session (${e.message}). Please sign in again.`);
        return;
      }
      if (silent) return;
      set({ status: 'error', loadError: errorMessage(e) });
    }
  }

  /** Move old base64 recordings into Storage, a few at a time, in the background. */
  async function migrateLegacyAudio(userId: string) {
    if (migratingAudio) return;
    migratingAudio = true;
    try {
      for (let i = 0; i < 100; i++) {
        const { migrated, remaining } = await api.migrateLegacyAudio();
        if (remaining === 0 || migrated === 0) break;
      }
      if (loadedUserId === userId) await loadData(userId, { silent: true });
    } catch (e) {
      console.warn('[audio] legacy migration paused:', errorMessage(e));
    } finally {
      migratingAudio = false;
    }
  }

  async function onAuthChange(event: string, session: Session | null) {
    if (event === 'PASSWORD_RECOVERY') set({ passwordRecovery: true });
    if (!session?.user) {
      if (loadedUserId) resetAnalytics();
      loadedUserId = null;
      loadSeq++;
      set({ ...emptyData, user: null, status: 'signed-out', loadError: null });
      return;
    }

    const u = session.user;
    const basics: User = {
      id: u.id,
      email: u.email ?? '',
      name: (u.user_metadata?.name as string) || (u.user_metadata?.full_name as string) || (u.email ?? '').split('@')[0],
    };

    if (u.id !== loadedUserId) {
      loadedUserId = u.id;
      set({ ...emptyData, user: basics });
      await loadData(u.id);
      track('user_session_started', {
        auth_event: event,
        provider: (u.app_metadata?.provider as string) || 'email',
        account_created_at: u.created_at,
      });
      if (initialAuthRedirect.isEmailConfirmation && event !== 'SIGNED_OUT') {
        initialAuthRedirect.isEmailConfirmation = false;
        set({ showEmailConfirmedAlert: true });
      }
    } else if (event === 'USER_UPDATED') {
      set((s) => ({ user: s.user ? { ...s.user, email: basics.email } : basics }));
    }
    // TOKEN_REFRESHED / repeated SIGNED_IN on tab focus: nothing to reload.
  }

  /** Turn a UI routine into the payload the API stores, uploading new recordings. */
  async function toPayload(routine: Routine, userId: string): Promise<RoutinePayload> {
    const steps = await Promise.all(
      routine.steps.map(async (step) => {
        const { audioData, legacyAudioKey, hasLegacyAudio, ...rest } = step;
        let audioPath = step.audioPath ?? null;
        let keepLegacyAudio = false;
        if (audioData && audioData.startsWith('data:')) {
          audioPath = await uploadRecording(userId, audioData);
        } else if (audioData === '') {
          audioPath = null;
        } else if (!audioPath && hasLegacyAudio) {
          keepLegacyAudio = true;
        }
        return {
          ...rest,
          // for reps this is the rest between sets, which may be none
          duration: Math.max(step.stepFormat === 'reps' ? 0 : 1, Math.round(step.duration || 0)),
          sets: Math.max(1, Math.round(step.sets || 1)),
          reps: Math.max(1, Math.round(step.reps || 1)),
          repPace: step.repPace && step.repPace > 0 ? step.repPace : 3,
          audioPath,
          keepLegacyAudio,
        };
      }),
    );
    return {
      templateId: routine.templateId ?? null,
      name: routine.name,
      description: routine.description ?? '',
      category: routine.category ?? '',
      lastExecuted: routine.lastExecuted && routine.lastExecuted !== 'Never' ? routine.lastExecuted : null,
      tickingSoundEnabled: routine.tickingSoundEnabled !== false,
      steps,
      checklist: (routine.checklist ?? []).map(({ id, label, checked }) => ({ id, label, checked })),
    };
  }

  return {
    status: 'booting',
    loadError: null,
    user: null,
    ...emptyData,
    showEmailConfirmedAlert: false,
    passwordRecovery: false,
    notices: [],

    initialize: () => {
      if (initialized) return; // React StrictMode mounts effects twice in development
      initialized = true;

      if (!isSupabaseConfigured) {
        set({ status: 'error', loadError: 'The app is missing its Supabase configuration.' });
        return;
      }
      if (initialAuthRedirect.error) {
        setTimeout(() => get().notify('error', initialAuthRedirect.error!), 0);
      }

      // Never await Supabase calls inside this callback: supabase-js holds its
      // auth lock while running it, so awaiting other calls there can deadlock.
      supabase.auth.onAuthStateChange((event, session) => {
        setTimeout(() => void onAuthChange(event, session), 0);
      });

      // Safety net: if the auth client never reports back, do not spin forever.
      setTimeout(() => {
        if (get().status === 'booting') {
          set({ status: 'error', loadError: 'Could not reach the sign-in service. Check your connection.' });
        }
      }, 15_000);
    },

    reload: async () => {
      if (loadedUserId) await loadData(loadedUserId);
      else window.location.reload();
    },

    notify: (kind, message) => {
      const id = ++noticeSeq;
      set((s) => ({ notices: [...s.notices.filter((n) => n.message !== message), { id, kind, message }].slice(-4) }));
      setTimeout(() => get().dismissNotice(id), kind === 'error' ? 8000 : 4000);
    },
    dismissNotice: (id) => set((s) => ({ notices: s.notices.filter((n) => n.id !== id) })),

    setActiveRoutine: (routine) => set({ activeRoutine: routine }),

    saveRoutine: async (routine) => {
      const user = get().user;
      if (!user?.id) throw new Error('Please sign in again');
      const templateId = routine.isPreconfigured ? routine.templateId || routine.id : routine.templateId ?? null;

      return serialize(templateId ?? routine.id, async () => {
        try {
          // Built-in routine: save into the user's personal copy (create on first save).
          const id = templateId ? findTemplateCopy(get().routines, templateId)?.id ?? newId() : routine.id || newId();
          const isNew = !get().routines.some((r) => r.id === id);
          const payload = await toPayload({ ...routine, templateId }, user.id!);
          const saved = await api.saveRoutine(id, payload);
          upsertLocal(saved);
          track('routine_saved', { ...routineProps(saved), is_new: isNew });
          if (templateId) {
            set((s) => {
              const { [templateId]: _cleared, ...rest } = s.templateChecks;
              return { templateChecks: rest };
            });
          }
          return saved;
        } catch (e) {
          get().notify('error', `Could not save "${routine.name}": ${errorMessage(e)}`);
          throw e;
        }
      });
    },

    deleteRoutine: async (id) => {
      const before = get().routines;
      const deleted = before.find((r) => r.id === id);
      const { reminders } = get();
      set({ routines: before.filter((r) => r.id !== id), reminders: reminders && reminders.filter((r) => r.routineId !== id) });
      try {
        await serialize(id, () => api.deleteRoutine(id));
        track('routine_deleted', deleted ? routineProps(deleted) : { routine_id: id });
      } catch (e) {
        set({ routines: before, reminders });
        get().notify('error', `Could not delete routine: ${errorMessage(e)}`);
      }
    },

    toggleRoutineCheck: async (routine, itemId) => {
      const target = routine.isPreconfigured
        ? findTemplateCopy(get().routines, routine.templateId || routine.id)
        : get().routines.find((r) => r.id === routine.id);

      const label = routine.checklist?.find((c) => c.id === itemId)?.label;
      const wasChecked = routine.checklist?.find((c) => c.id === itemId)?.checked ?? false;
      track('routine_checklist_toggled', { ...routineProps(routine), item_id: itemId, item_label: label, checked: !wasChecked });

      if (!target) {
        // Built-in routine without a saved copy: keep ticks for this session only.
        const key = routine.templateId || routine.id;
        const current = wasChecked;
        set((s) => ({ templateChecks: { ...s.templateChecks, [key]: { ...s.templateChecks[key], [itemId]: !current } } }));
        return;
      }

      const item = target.checklist?.find((c) => c.id === itemId);
      if (!item) return;
      const checked = !item.checked;
      const apply = (value: boolean) =>
        set((s) => ({
          routines: s.routines.map((r) =>
            r.id === target.id
              ? { ...r, checklist: (r.checklist ?? []).map((c) => (c.id === itemId ? { ...c, checked: value } : c)) }
              : r,
          ),
        }));
      apply(checked);
      try {
        await api.setRoutineChecklistItem(target.id, itemId, checked);
      } catch (e) {
        apply(!checked);
        get().notify('error', `Could not update checklist: ${errorMessage(e)}`);
      }
    },

    toggleGlobalCheck: async (itemId) => {
      const item = get().checklist.find((c) => c.id === itemId);
      if (!item) return;
      const apply = (value: boolean) =>
        set((s) => ({ checklist: s.checklist.map((c) => (c.id === itemId ? { ...c, checked: value } : c)) }));
      apply(!item.checked);
      try {
        await api.setChecklistItem(itemId, !item.checked);
      } catch (e) {
        apply(item.checked);
        get().notify('error', `Could not update checklist: ${errorMessage(e)}`);
      }
    },

    setRoutineTicking: async (routine, enabled) => {
      await get().saveRoutine({ ...routine, tickingSoundEnabled: enabled });
    },

    saveStepRecordings: async (routine, recordings, durations = {}) => {
      const updated: Routine = {
        ...routine,
        steps: routine.steps.map((s) => 
          recordings[s.id] !== undefined
            ? { ...s, audioData: recordings[s.id], duration: durations[s.id] ?? s.duration }
            : s,
        ),
      };
      const saved = await get().saveRoutine(updated);
      track('voice_recordings_saved', { ...routineProps(saved), recordings_count: Object.keys(recordings).length });
      return saved;
    },

    createCustomCopy: async (routine) => {
      // Copy recordings as data so the new routine owns its own files.
      const steps = await Promise.all(
        routine.steps.map(async (step) => {
          const audioData = await recordingAsDataUrl(step).catch(() => undefined);
          return {
            ...step,
            id: newId(),
            audioData,
            audioPath: null,
            hasLegacyAudio: false,
            legacyAudioKey: undefined,
          };
        }),
      );
      return {
        ...routine,
        id: newId(),
        templateId: null,
        isPreconfigured: false,
        lastExecuted: undefined,
        name: `${routine.name} copy`.slice(0, 120),
        steps,
        checklist: (routine.checklist ?? []).map((item) => ({ ...item, id: newId(), checked: false })),
      };
    },

    completeSession: async (routine, durationMinutes, completionRate = 100) => {
      const user = get().user;
      if (!user?.id) return;
      const now = new Date();
      const dbRoutine = routine.isPreconfigured
        ? findTemplateCopy(get().routines, routine.templateId || routine.id)
        : get().routines.find((r) => r.id === routine.id);

      const session: SessionInput = {
        id: newId(),
        routineId: dbRoutine?.id ?? null,
        routineName: routine.name,
        timestamp: sessionDisplayTimestamp(now),
        completedAt: now.toISOString(),
        durationMinutes: Math.max(0, Math.round(durationMinutes)),
        completionRate,
      };
      const item: SessionHistoryItem = {
        id: session.id,
        routineName: session.routineName,
        timestamp: session.timestamp,
        createdAt: session.completedAt,
        durationMinutes: session.durationMinutes,
        completionRate: session.completionRate,
      };

      set((s) => {
        const history = [item, ...s.history];
        return {
          history,
          totals: s.totals && { ...s.totals, sessions: s.totals.sessions + 1, minutes: s.totals.minutes + item.durationMinutes },
          streakDays: calculateStreak(history, now, s.totals?.latestRun),
          routines: dbRoutine
            ? s.routines.map((r) =>
                r.id === dbRoutine.id
                  ? {
                      ...r,
                      lastExecuted: session.completedAt,
                      checklist: r.checklist?.map((c) => ({ ...c, checked: false })),
                    }
                  : r,
              )
            : s.routines,
          templateChecks: { ...s.templateChecks, [routine.templateId || routine.id]: {} },
        };
      });
      // The checklist is for getting ready, so it starts fresh next time.
      for (const c of dbRoutine?.checklist ?? []) {
        if (c.checked) void api.setRoutineChecklistItem(dbRoutine!.id, c.id, false).catch(() => undefined);
      }

      track('routine_completed', {
        ...routineProps(routine),
        duration_minutes: session.durationMinutes,
        completion_rate: session.completionRate,
        streak_days: get().streakDays,
        total_sessions: get().totals?.sessions ?? get().history.length,
      });

      try {
        await api.logSession(session);
      } catch (e) {
        if (e instanceof ApiError && e.isTransient) {
          writePending(user.id, [...readPending(user.id), session]);
          get().notify('info', 'You are offline. This session will be saved when you reconnect.');
        } else {
          get().notify('error', `Could not save this session: ${errorMessage(e)}`);
        }
      }
    },

    saveReminder: async (reminder) => {
      try {
        const { reminder: saved } = await api.saveReminder({ ...reminder, tz: timeZone() });
        set((s) => ({ reminders: [...(s.reminders ?? []).filter((r) => r.routineId !== saved.routineId), saved] }));
      } catch (e) {
        get().notify('error', `Could not save the reminder: ${errorMessage(e)}`);
        throw e;
      }
    },

    deleteReminder: async (routineId) => {
      try {
        await api.deleteReminder(routineId);
        set((s) => ({ reminders: s.reminders && s.reminders.filter((r) => r.routineId !== routineId) }));
      } catch (e) {
        get().notify('error', `Could not remove the reminder: ${errorMessage(e)}`);
        throw e;
      }
    },

    loadOlderSessions: async () => {
      const { history, hasOlderSessions, loadingOlder } = get();
      const oldest = history[history.length - 1]?.createdAt;
      if (!hasOlderSessions || loadingOlder || !oldest) return;
      set({ loadingOlder: true });
      try {
        const page = await api.olderSessions(oldest);
        set((s) => {
          const known = new Set(s.history.map((h) => h.id));
          return { history: [...s.history, ...page.sessions.filter((h) => !known.has(h.id))], hasOlderSessions: page.hasMore };
        });
      } catch (e) {
        get().notify('error', `Could not load older sessions: ${errorMessage(e)}`);
      } finally {
        set({ loadingOlder: false });
      }
    },

    deleteAccount: async () => {
      try {
        await api.deleteAccount();
      } catch (e) {
        get().notify('error', `Could not delete your account: ${errorMessage(e)}`);
        throw e;
      }
      track('account_deleted');
      clearLocalData();
      // The login no longer exists on the server, so only this device needs signing out.
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      resetAnalytics();
      loadedUserId = null;
      loadSeq++;
      set({ ...emptyData, user: null, status: 'signed-out' });
      get().notify('success', 'Your account has been deleted.');
    },

    clearHistory: async () => {
      const { history, totals, hasOlderSessions, streakDays } = get();
      set({ history: [], totals: null, hasOlderSessions: false, streakDays: 0 });
      try {
        await api.clearHistory();
        track('history_cleared', { sessions_cleared: totals?.sessions ?? history.length });
      } catch (e) {
        set({ history, totals, hasOlderSessions, streakDays });
        get().notify('error', `Could not clear history: ${errorMessage(e)}`);
      }
    },

    resetWorkspace: async () => {
      try {
        await api.resetWorkspace();
        track('workspace_reset');
        set((s) => ({ ...emptyData, reminders: s.reminders && [] }));
        clearLocalData();
        get().notify('success', 'Your data has been deleted.');
      } catch (e) {
        get().notify('error', `Could not delete your data: ${errorMessage(e)}`);
        throw e;
      }
    },

    updateProfile: async (patch) => {
      const before = get().user;
      if (!before) return;
      set({ user: { ...before, ...patch } });
      try {
        const { profile } = await api.updateProfile(patch);
        track('profile_updated', { fields: Object.keys(patch) });
        set((s) => ({ user: s.user ? { ...s.user, name: profile.name, avatarId: profile.avatarId } : s.user }));
      } catch (e) {
        set({ user: before });
        get().notify('error', `Could not update profile: ${errorMessage(e)}`);
        throw e;
      }
    },

    logout: async () => {
      track('logged_out');
      await dropPush();
      resetAnalytics();
      const { error } = await supabase.auth.signOut();
      if (error) await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      loadedUserId = null;
      loadSeq++;
      set({ ...emptyData, user: null, status: 'signed-out' });
    },
  };
});

/** Exposed for components that need to know whether a routine is a user-owned row. */
export const isUserRoutine = (routine: Routine) => !routine.isPreconfigured && !isTemplateCopy(routine);
