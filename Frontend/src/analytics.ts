import posthog from 'posthog-js';
import type { Routine, User } from './types';
import { estimateRoutineSeconds } from './utils/routineMath';

/**
 * Product analytics (PostHog).
 *
 * Captured automatically once initialized:
 *   - $pageview / $pageleave on every route change (history API)
 *   - autocapture: every click, form submit and input change, with the element's text
 *   - session replays (inputs masked), web vitals, JS exceptions
 *
 * Captured explicitly with `track()`: routine lifecycle, timer controls, auth, etc.
 * Every call is a no-op when VITE_POSTHOG_KEY (or VITE_POSTHOG_PROJECT_TOKEN) is not set (tests, local dev).
 */

const KEY = (import.meta.env.VITE_POSTHOG_KEY || import.meta.env.VITE_POSTHOG_PROJECT_TOKEN) as string | undefined;
const HOST = (import.meta.env.VITE_POSTHOG_HOST as string | undefined) || 'https://us.i.posthog.com';

let enabled = false;

export function initAnalytics() {
  if (enabled || !KEY || typeof window === 'undefined') return;
  posthog.init(KEY, {
    api_host: HOST,
    defaults: '2025-05-24',
    person_profiles: 'identified_only',
    capture_pageview: 'history_change',
    capture_pageleave: true,
    autocapture: true,
    capture_exceptions: true,
    capture_performance: true,
    session_recording: {
      maskAllInputs: true,
    },
  });
  enabled = true;
}

export type AnalyticsEvent =
  // auth
  | 'signup_submitted'
  | 'signup_completed'
  | 'login_completed'
  | 'login_failed'
  | 'signup_failed'
  | 'google_signin_started'
  | 'password_reset_requested'
  | 'password_updated'
  | 'logged_out'
  | 'user_session_started'
  // routines
  | 'routine_create_started'
  | 'routine_edit_started'
  | 'routine_saved'
  | 'routine_deleted'
  | 'routine_customize_started'
  | 'routine_duplicated'
  | 'routine_checklist_toggled'
  | 'voice_recordings_saved'
  // timer / sessions
  | 'routine_opened'
  | 'routine_started'
  | 'routine_paused'
  | 'routine_resumed'
  | 'routine_step_skipped'
  | 'routine_reset'
  | 'routine_step_reached'
  | 'routine_finished'
  | 'routine_abandoned'
  | 'routine_completed'
  | 'ticking_sound_toggled'
  // history / profile
  | 'history_cleared'
  | 'workspace_reset'
  | 'profile_updated'
  // installable app
  | 'app_install_prompt_answered'
  | 'app_install_banner_dismissed'
  | 'app_installed'
  | 'notification_permission_answered';

export function track(event: AnalyticsEvent, properties?: Record<string, unknown>) {
  if (!enabled) return;
  posthog.capture(event, properties);
}

/** Tie this browser's events to the signed-in user. */
export function identifyUser(user: User) {
  if (!enabled || !user.id) return;
  posthog.identify(user.id, {
    email: user.email,
    name: user.name,
    is_pro: !!user.isPro,
    avatar_id: user.avatarId,
  });
}

/** Call on sign-out so the next person on this device gets a fresh identity. */
export function resetAnalytics() {
  if (!enabled) return;
  posthog.reset();
}

/** Standard properties describing a routine, attached to routine events. */
export function routineProps(routine: Routine) {
  const steps = routine.steps ?? [];
  return {
    routine_id: routine.id,
    routine_name: routine.name,
    routine_category: routine.category || undefined,
    routine_kind: routine.isPreconfigured ? 'preconfigured' : routine.templateId ? 'template_copy' : 'custom',
    template_id: routine.templateId || (routine.isPreconfigured ? routine.id : undefined),
    step_count: steps.length,
    voice_step_count: steps.filter((s) => s.stepFormat === 'audio-loop').length,
    reps_step_count: steps.filter((s) => s.stepFormat === 'reps').length,
    checklist_count: routine.checklist?.length ?? 0,
    estimated_seconds: Math.round(estimateRoutineSeconds(steps)),
    ticking_sound_enabled: routine.tickingSoundEnabled !== false,
  };
}
