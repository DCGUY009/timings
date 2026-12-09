import { supabase } from './supabaseClient';
import type { PracticeStep } from '../types';

/**
 * Voice recordings live in the private Supabase Storage bucket `step-audio`
 * under `<user id>/<uuid>.<ext>`. Uploads go straight from the browser to
 * Storage (Vercel functions cap request bodies at 4.5 MB); the API only stores
 * the path. Storage policies only allow a user to touch their own folder.
 */
export const AUDIO_BUCKET = 'step-audio';

const urlCache = new Map<string, string>(); // storage path or legacy key -> playable URL
const inflight = new Map<string, Promise<string | null>>();

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64 = ''] = dataUrl.split(',', 2);
  const mime = /^data:([^;,]+)/.exec(header ?? '')?.[1] || 'audio/wav';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function uploadRecording(userId: string, dataUrl: string): Promise<string> {
  const blob = dataUrlToBlob(dataUrl);
  const ext = blob.type.includes('webm') ? 'webm' : blob.type.includes('ogg') ? 'ogg' : 'wav';
  const path = `${userId}/${newId()}.${ext}`;
  const { error } = await supabase.storage.from(AUDIO_BUCKET).upload(path, blob, {
    contentType: blob.type,
    upsert: false,
  });
  if (error) throw new Error(`Uploading the recording failed: ${error.message}`);
  urlCache.set(path, dataUrl);
  return path;
}

function once(key: string, load: () => Promise<string | null>): Promise<string | null> {
  const cached = urlCache.get(key);
  if (cached) return Promise.resolve(cached);
  const pending = inflight.get(key);
  if (pending) return pending;
  const p = load()
    .then((url) => {
      if (url) urlCache.set(key, url);
      return url;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** A URL an <audio> element can play for this step, or null if it has no recording. */
export function resolveStepAudio(step: PracticeStep): Promise<string | null> {
  if (step.audioData === '') return Promise.resolve(null); // removed in the editor
  if (step.audioData) return Promise.resolve(step.audioData);

  if (step.audioPath) {
    const path = step.audioPath;
    return once(path, async () => {
      const { data, error } = await supabase.storage.from(AUDIO_BUCKET).download(path);
      if (error || !data) throw new Error(`Could not load the recording for "${step.name}"`);
      return URL.createObjectURL(data);
    });
  }

  if (step.hasLegacyAudio && step.legacyAudioKey) {
    const { routineId, stepId } = step.legacyAudioKey;
    return once(`legacy:${routineId}:${stepId}`, async () => {
      const { data, error } = await supabase
        .from('routine_steps')
        .select('audio_base64')
        .eq('routine_id', routineId)
        .eq('id', stepId)
        .maybeSingle();
      if (error) throw new Error(`Could not load the recording for "${step.name}"`);
      return data?.audio_base64 ?? null;
    });
  }

  return Promise.resolve(null);
}

export function hasRecording(step: PracticeStep): boolean {
  if (step.audioData === '') return false;
  return Boolean(step.audioData || step.audioPath || step.hasLegacyAudio);
}

/** Read any recording into a standalone data: URL (used when copying a routine). */
export async function recordingAsDataUrl(step: PracticeStep): Promise<string | undefined> {
  const url = await resolveStepAudio(step);
  if (!url) return undefined;
  if (url.startsWith('data:')) return url;
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
