import type { Routine } from '../types';
import { DEFAULT_ROUTINES } from './defaultRoutines';

/**
 * Built-in routines live in code (DEFAULT_ROUTINES). When a user records voice
 * cues or toggles the metronome on one, a personal copy is saved with
 * `templateId` pointing at the built-in id. The built-in definition always wins
 * for the step layout (so updates we ship reach everyone); the copy contributes
 * only the user's own data: recordings, metronome preference and checklist ticks.
 */

const TEMPLATE_IDS = new Set(DEFAULT_ROUTINES.map((r) => r.id));

export const isTemplateId = (id: string | null | undefined) => !!id && TEMPLATE_IDS.has(id);

/** The user's saved copy of a built-in routine, if any. */
export function findTemplateCopy(routines: Routine[], templateId: string): Routine | undefined {
  return (
    routines.find((r) => r.templateId === templateId) ??
    // rows saved before template_id existed used the template id as their own id
    routines.find((r) => r.id === templateId)
  );
}

export function isTemplateCopy(routine: Routine): boolean {
  return isTemplateId(routine.templateId) || isTemplateId(routine.id);
}

/** Routines the user created themselves (not copies of built-ins). */
export function customRoutines(routines: Routine[]): Routine[] {
  return routines.filter((r) => !isTemplateCopy(r));
}

/** Built-in routines merged with the user's personal data. Ids are the template ids. */
export function preconfiguredRoutines(
  routines: Routine[],
  templateChecks: Record<string, Record<string, boolean>> = {},
): Routine[] {
  return DEFAULT_ROUTINES.map((template) => {
    const copy = findTemplateCopy(routines, template.id);
    const ephemeral = templateChecks[template.id] ?? {};
    return {
      ...template,
      isPreconfigured: true,
      templateId: template.id,
      lastExecuted: copy?.lastExecuted,
      tickingSoundEnabled: copy ? copy.tickingSoundEnabled !== false : template.tickingSoundEnabled !== false,
      steps: template.steps.map((step) => {
        const saved = copy?.steps.find((s) => s.id === step.id);
        if (!saved) return { ...step };
        return {
          ...step,
          // a recording's own length, so time estimates are right
          duration: step.stepFormat === 'audio-loop' && saved.duration > 0 ? saved.duration : step.duration,
          audioData: saved.audioData,
          audioPath: saved.audioPath,
          hasLegacyAudio: saved.hasLegacyAudio,
          legacyAudioKey: saved.legacyAudioKey,
        };
      }),
      checklist: (template.checklist ?? []).map((item) => {
        const saved = copy?.checklist?.find((c) => c.id === item.id);
        return { ...item, checked: ephemeral[item.id] ?? saved?.checked ?? false };
      }),
    };
  });
}

/** Every routine the user can run: their own first, then the built-ins. */
export function allRoutines(
  routines: Routine[],
  templateChecks?: Record<string, Record<string, boolean>>,
): Routine[] {
  return [...customRoutines(routines), ...preconfiguredRoutines(routines, templateChecks)];
}

/** Find a routine by the id used in the UI / URL (custom id or template id). */
export function findRoutine(
  routines: Routine[],
  id: string,
  templateChecks?: Record<string, Record<string, boolean>>,
): Routine | undefined {
  return allRoutines(routines, templateChecks).find((r) => r.id === id);
}
