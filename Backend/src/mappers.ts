/** Convert database rows (snake_case) into the API's JSON shapes (camelCase). */

export interface StepDto {
  id: string;
  name: string;
  description: string;
  duration: number;
  cue: string;
  type: string;
  stepFormat: string;
  sets: number;
  reps: number;
  repPace: number;
  audioPath: string | null;
  hasLegacyAudio: boolean;
}

export interface ChecklistItemDto {
  id: string;
  label: string;
  checked: boolean;
}

export interface RoutineDto {
  id: string;
  templateId: string | null;
  name: string;
  description: string;
  category: string;
  lastExecuted: string | null;
  tickingSoundEnabled: boolean;
  createdAt: string;
  steps: StepDto[];
  checklist: ChecklistItemDto[];
}

export interface SessionDto {
  id: string;
  routineName: string;
  timestamp: string;
  createdAt: string;
  durationMinutes: number;
  completionRate: number;
}

export interface ProfileDto {
  id: string;
  name: string;
  email: string;
  isPro: boolean;
  avatarId: string;
}

type Row = Record<string, any>;

const byPosition = (a: Row, b: Row) => (a.position ?? 0) - (b.position ?? 0);

export function toRoutineDto(row: Row, legacyAudio: Set<string> = new Set()): RoutineDto {
  return {
    id: row.id,
    templateId: row.template_id ?? null,
    name: row.name,
    description: row.description ?? '',
    category: row.category ?? '',
    lastExecuted: row.last_executed ?? null,
    tickingSoundEnabled: row.ticking_sound_enabled !== false,
    createdAt: row.created_at,
    steps: [...(row.steps ?? [])].sort(byPosition).map((s: Row) => ({
      id: s.id,
      name: s.name,
      description: s.description ?? '',
      duration: s.duration,
      cue: s.cue,
      type: s.type,
      stepFormat: s.step_format ?? 'duration',
      sets: s.sets ?? 1,
      reps: s.reps ?? 1,
      repPace: Number(s.rep_pace ?? 3),
      audioPath: s.audio_path ?? null,
      hasLegacyAudio: !s.audio_path && legacyAudio.has(`${row.id}\u0000${s.id}`),
    })),
    checklist: [...(row.checklist ?? [])].sort(byPosition).map((c: Row) => ({
      id: c.id,
      label: c.label,
      checked: !!c.checked,
    })),
  };
}

export function toSessionDto(row: Row): SessionDto {
  return {
    id: row.id,
    routineName: row.routine_name,
    timestamp: row.timestamp,
    createdAt: row.created_at,
    durationMinutes: row.duration_minutes,
    completionRate: row.completion_rate,
  };
}

export interface ReminderDto {
  routineId: string;
  routineName: string;
  days: number[];
  time: string;
  tz: string;
}

export function toReminderDto(row: Row): ReminderDto {
  return { routineId: row.routine_id, routineName: row.routine_name, days: row.days, time: String(row.at).slice(0, 5), tz: row.tz };
}

export function toProfileDto(row: Row): ProfileDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email ?? '',
    isPro: !!row.is_pro,
    avatarId: row.avatar_id ?? 'avatar-1',
  };
}

export const ROUTINE_SELECT = `
  id, template_id, name, description, category, last_executed, ticking_sound_enabled, created_at,
  steps:routine_steps(id, name, description, duration, cue, type, position, step_format, sets, reps, rep_pace, audio_path),
  checklist:routine_checklist_items(id, label, checked, position)
`;
