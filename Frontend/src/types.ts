export type CueType = 'single-chime' | 'double-chime' | 'silent';
export type StepType = 'work' | 'rest' | 'interval' | 'flow';

export type StepFormat = 'duration' | 'reps' | 'audio-loop';

export interface PracticeStep {
  id: string;
  name: string;
  description: string;
  duration: number; // in seconds
  cue: CueType;
  type: StepType;
  stepFormat?: StepFormat;
  sets?: number;
  reps?: number;
  repPace?: number;
  /**
   * In-memory audio for this step: a freshly recorded `data:` URL (uploaded on
   * save), a `blob:` URL resolved from storage, or '' meaning "recording removed".
   */
  audioData?: string;
  /** Path of the recording in the Supabase Storage bucket `step-audio`. */
  audioPath?: string | null;
  /** Recording still lives in the old base64 column (migrated in background). */
  hasLegacyAudio?: boolean;
  /** Where to read legacy audio from (the owning routine row in the DB). */
  legacyAudioKey?: { routineId: string; stepId: string };
}

export interface Routine {
  id: string;
  name: string;
  description: string;
  category: string;
  steps: PracticeStep[];
  lastExecuted?: string; // string representing time elapsed, e.g. "Today, 9:00 AM" or null
  checklist?: ChecklistItem[];
  tickingSoundEnabled?: boolean;
  isPreconfigured?: boolean; // true for built-in example routines shown to all users
  /** For a user's saved copy of a built-in routine: the built-in routine's id. */
  templateId?: string | null;
  createdAt?: string;
}

export interface SessionHistoryItem {
  id: string;
  routineName: string;
  timestamp: string; // human-readable display string e.g. "Jun 2, 2026 • 9:00 AM"
  createdAt?: string; // ISO 8601 UTC timestamp for accurate date calculations
  durationMinutes: number;
  completionRate: number; // percentage
}

/** Totals over all sessions ever, worked out by the server (the app only holds the newest ones). */
export interface HistoryTotals {
  sessions: number;
  minutes: number;
  bestStreak: number;
  /** The most recent unbroken run of days, as local dates (YYYY-MM-DD) */
  latestRun: { start: string; end: string } | null;
}

export interface Reminder {
  routineId: string;
  routineName: string;
  /** 1 = Monday ... 7 = Sunday */
  days: number[];
  /** Local time, "07:30" */
  time: string;
  tz: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  checked: boolean;
}

export interface User {
  id?: string;
  email: string;
  name: string;
  isPro?: boolean;
  avatarId?: string;
}

export type ActiveScreen = 'landing' | 'auth' | 'dashboard' | 'routines' | 'history' | 'settings' | 'timer' | 'edit-routine';
