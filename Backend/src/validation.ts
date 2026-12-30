import { z } from 'zod';
import { badRequest } from './http';

/** Ids are client generated (uuid) or legacy ("step-lx3k-abc12", "smk-1"). */
export const idSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_.:-]+$/, 'Invalid id');

const trimmed = (max: number) => z.string().trim().max(max);

export const stepSchema = z.object({
  id: idSchema,
  name: trimmed(200).min(1, 'Every step needs a name'),
  description: trimmed(2000).default(''),
  duration: z.number().finite().min(0).max(86_400),
  cue: z.enum(['single-chime', 'double-chime', 'silent']),
  type: z.enum(['work', 'rest', 'interval', 'flow']),
  stepFormat: z.enum(['duration', 'reps', 'audio-loop']).default('duration'),
  sets: z.number().finite().min(1).max(100).default(1),
  reps: z.number().finite().min(1).max(1000).default(1),
  repPace: z.number().finite().gt(0).max(600).default(3),
  audioPath: z.string().max(512).nullish(),
  keepLegacyAudio: z.boolean().optional(),
});

export const checklistItemSchema = z.object({
  id: idSchema,
  label: trimmed(200).min(1),
  checked: z.boolean().default(false),
});

export const routineSchema = z
  .object({
    templateId: idSchema.nullish(),
    name: trimmed(120).min(1, 'Routine name is required'),
    description: trimmed(2000).default(''),
    category: trimmed(60).default(''),
    lastExecuted: z.string().max(64).nullish(),
    tickingSoundEnabled: z.boolean().default(true),
    steps: z.array(stepSchema).min(1, 'A routine must contain at least one step').max(200),
    checklist: z.array(checklistItemSchema).max(100).default([]),
  })
  .superRefine((routine, ctx) => {
    const dupe = (ids: string[]) => ids.find((id, i) => ids.indexOf(id) !== i);
    const dupStep = dupe(routine.steps.map((s) => s.id));
    if (dupStep) ctx.addIssue({ code: 'custom', message: `Duplicate step id "${dupStep}"`, path: ['steps'] });
    const dupItem = dupe(routine.checklist.map((c) => c.id));
    if (dupItem) ctx.addIssue({ code: 'custom', message: `Duplicate checklist id "${dupItem}"`, path: ['checklist'] });
  });

export const profilePatchSchema = z
  .object({
    name: trimmed(80).min(1).optional(),
    avatarId: z.string().max(40).regex(/^[A-Za-z0-9_-]+$/).optional(),
  })
  .refine((p) => p.name !== undefined || p.avatarId !== undefined, 'Nothing to update');

export const checkedPatchSchema = z.object({ checked: z.boolean() });

export const sessionSchema = z.object({
  id: idSchema,
  routineId: idSchema.nullish(),
  routineName: trimmed(200).min(1),
  timestamp: z.string().max(64),
  completedAt: z.iso.datetime({ offset: true }),
  durationMinutes: z.number().int().min(0).max(24 * 60),
  completionRate: z.number().int().min(0).max(100),
});

const validTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
export const timeZoneSchema = z.string().min(1).max(64).refine(validTimeZone, 'Unknown time zone');

export const alertsSchema = z.object({
  endpoint: z.string().min(1).max(1000),
  url: z.string().max(300).regex(/^\/(?!\/)/, 'Must be a path on this site').default('/'),
  alerts: z
    .array(z.object({ inMs: z.number().int().min(0).max(24 * 3_600_000), title: trimmed(300).min(1), body: trimmed(500) }))
    .max(200),
});

export const reminderSchema = z.object({
  routineName: trimmed(120).min(1),
  /** 1 = Monday ... 7 = Sunday */
  days: z.array(z.number().int().min(1).max(7)).min(1, 'Choose at least one day').max(7).transform((d) => [...new Set(d)].sort()),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must look like 07:30'),
  tz: timeZoneSchema,
});

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const first = result.error.issues[0];
    const where = first?.path.length ? ` (${first.path.join('.')})` : '';
    throw badRequest(`${first?.message ?? 'Invalid request'}${where}`, z.flattenError(result.error));
  }
  return result.data;
}

export type RoutineInput = z.output<typeof routineSchema>;
export type SessionInput = z.output<typeof sessionSchema>;
