import { randomUUID } from 'node:crypto';
import type { Context } from '../router';
import { AUDIO_BUCKET } from '../supabase';
import { badRequest, fromDbError, json, noContent, notFound, readJson } from '../http';
import { ROUTINE_SELECT, toProfileDto, toReminderDto, toRoutineDto, toSessionDto } from '../mappers';
import { subscriptionSchema } from '../push';
import {
  alertsSchema,
  checkedPatchSchema,
  idSchema,
  parse,
  profilePatchSchema,
  reminderSchema,
  routineSchema,
  sessionSchema,
  timeZoneSchema,
} from '../validation';

const HISTORY_LIMIT = 1000;
const HISTORY_PAGE = 200;

function unwrap<T>(res: { data: T; error: any }): T {
  if (res.error) throw fromDbError(res.error);
  return res.data;
}

/** Best effort: never fail a request because storage cleanup failed. */
async function removeAudio(ctx: Context, paths: (string | null | undefined)[]) {
  const own = paths.filter((p): p is string => !!p && p.startsWith(`${ctx.user.id}/`));
  if (!own.length) return;
  const { error } = await ctx.db.storage.from(AUDIO_BUCKET).remove(own);
  if (error) console.warn(`[${ctx.requestId}] audio cleanup failed`, error.message);
}

async function loadRoutine(ctx: Context, id: string) {
  const [routineRes, legacyRes] = await Promise.all([
    ctx.db.from('routines').select(ROUTINE_SELECT).eq('id', id).maybeSingle(),
    ctx.db.from('routine_steps').select('routine_id, id').eq('routine_id', id).not('audio_base64', 'is', null),
  ]);
  const row = unwrap(routineRes);
  if (!row) throw notFound('Routine not found');
  const legacy = new Set((unwrap(legacyRes) ?? []).map((r: any) => `${r.routine_id}\u0000${r.id}`));
  return toRoutineDto(row, legacy);
}

// ---------------------------------------------------------------------------

export function health() {
  return json({ ok: true, service: 'timings-api', time: new Date().toISOString() });
}

/** Everything the app needs after sign-in, in one round trip. */
export async function bootstrap(ctx: Context) {
  const { db, user } = ctx;
  const tz = timeZoneSchema.safeParse(ctx.url.searchParams.get('tz'));

  const [profileRes, routinesRes, legacyRes, checklistRes, historyRes, totalsRes, remindersRes] = await Promise.all([
    db.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    db.from('routines').select(ROUTINE_SELECT).eq('user_id', user.id).order('created_at', { ascending: true }),
    db.from('routine_steps').select('routine_id, id').not('audio_base64', 'is', null),
    db.from('global_checklist_items').select('id, label, checked').eq('user_id', user.id).order('position'),
    db
      .from('session_history')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(HISTORY_LIMIT),
    db.rpc('history_summary', { p_tz: tz.success ? tz.data : 'UTC' }),
    db.from('reminders').select('*').eq('user_id', user.id),
  ]);

  let profile = unwrap(profileRes);
  if (!profile) {
    // The signup trigger normally creates this; heal accounts where it did not run.
    profile = unwrap(
      await db
        .from('profiles')
        .upsert({ id: user.id, name: user.name, email: user.email }, { onConflict: 'id', ignoreDuplicates: false })
        .select('*')
        .single(),
    );
  }

  const legacyRows = unwrap(legacyRes) ?? [];
  const legacy = new Set(legacyRows.map((r: any) => `${r.routine_id}\u0000${r.id}`));

  return json({
    profile: toProfileDto(profile),
    routines: (unwrap(routinesRes) ?? []).map((r: any) => toRoutineDto(r, legacy)),
    checklist: unwrap(checklistRes) ?? [],
    history: (unwrap(historyRes) ?? []).map(toSessionDto),
    // Null (not an error) until migrations 003 and 004 have been run.
    historyTotals: totalsRes.error ? null : totalsRes.data ?? null,
    reminders: remindersRes.error ? null : (remindersRes.data ?? []).map(toReminderDto),
    legacyAudioCount: legacyRows.length,
  });
}

export async function updateProfile(ctx: Context) {
  const patch = parse(profilePatchSchema, await readJson(ctx.request));
  const update: Record<string, string> = {};
  if (patch.name !== undefined) update.name = patch.name;
  if (patch.avatarId !== undefined) update.avatar_id = patch.avatarId;

  const row = unwrap(await ctx.db.from('profiles').update(update).eq('id', ctx.user.id).select('*').maybeSingle());
  if (!row) throw notFound('Profile not found');
  return json({ profile: toProfileDto(row) });
}

export async function saveRoutine(ctx: Context) {
  const id = parse(idSchema, ctx.params.id);
  const input = parse(routineSchema, await readJson(ctx.request));

  for (const step of input.steps) {
    if (step.audioPath && !step.audioPath.startsWith(`${ctx.user.id}/`)) {
      throw badRequest(`Step "${step.name}" references audio that does not belong to you`);
    }
  }

  const orphaned = unwrap(await ctx.db.rpc('save_routine', { p_routine: { ...input, id } })) as
    | { orphaned_audio_path: string }[]
    | null;

  await removeAudio(ctx, (orphaned ?? []).map((r) => r.orphaned_audio_path));
  return json({ routine: await loadRoutine(ctx, id) });
}

export async function deleteRoutine(ctx: Context) {
  const id = parse(idSchema, ctx.params.id);
  const orphaned = unwrap(await ctx.db.rpc('delete_routine', { p_id: id })) as { orphaned_audio_path: string }[] | null;
  await removeAudio(ctx, (orphaned ?? []).map((r) => r.orphaned_audio_path));
  return noContent();
}

export async function setRoutineChecklistItem(ctx: Context) {
  const routineId = parse(idSchema, ctx.params.id);
  const itemId = parse(idSchema, ctx.params.itemId);
  const { checked } = parse(checkedPatchSchema, await readJson(ctx.request));

  const rows = unwrap(
    await ctx.db
      .from('routine_checklist_items')
      .update({ checked })
      .eq('routine_id', routineId)
      .eq('id', itemId)
      .select('id, label, checked'),
  );
  if (!rows?.length) throw notFound('Checklist item not found');
  return json({ item: rows[0] });
}

export async function setGlobalChecklistItem(ctx: Context) {
  const itemId = parse(idSchema, ctx.params.itemId);
  const { checked } = parse(checkedPatchSchema, await readJson(ctx.request));
  const rows = unwrap(
    await ctx.db
      .from('global_checklist_items')
      .update({ checked })
      .eq('user_id', ctx.user.id)
      .eq('id', itemId)
      .select('id, label, checked'),
  );
  if (!rows?.length) throw notFound('Checklist item not found');
  return json({ item: rows[0] });
}

export async function logSession(ctx: Context) {
  const session = parse(sessionSchema, await readJson(ctx.request));
  unwrap(await ctx.db.rpc('log_session', { p_session: session }));
  return json({ ok: true }, 201);
}

/** One page of sessions older than `before`, newest first. */
export async function listSessions(ctx: Context) {
  const before = ctx.url.searchParams.get('before') ?? '';
  if (isNaN(Date.parse(before))) throw badRequest('"before" must be a date and time');
  const rows =
    unwrap(
      await ctx.db
        .from('session_history')
        .select('*')
        .eq('user_id', ctx.user.id)
        .lt('created_at', before)
        .order('created_at', { ascending: false })
        .limit(HISTORY_PAGE + 1), // one extra tells us whether there is another page
    ) ?? [];
  return json({ sessions: rows.slice(0, HISTORY_PAGE).map(toSessionDto), hasMore: rows.length > HISTORY_PAGE });
}

export async function clearHistory(ctx: Context) {
  unwrap(await ctx.db.from('session_history').delete().eq('user_id', ctx.user.id));
  return noContent();
}

export async function resetWorkspace(ctx: Context) {
  unwrap(await ctx.db.rpc('reset_workspace'));

  await removeAllAudio(ctx);
  return noContent();
}

/** Remove every recording in the user's storage folder (paged). */
async function removeAllAudio(ctx: Context) {
  const folder = ctx.user.id;
  for (let round = 0; round < 20; round++) {
    const { data, error } = await ctx.db.storage.from(AUDIO_BUCKET).list(folder, { limit: 100 });
    if (error || !data?.length) break;
    await removeAudio(ctx, data.map((f) => `${folder}/${f.name}`));
    if (data.length < 100) break;
  }
}

/** Deletes the login; the database removes everything that belongs to it. */
export async function deleteAccount(ctx: Context) {
  unwrap(await ctx.db.rpc('delete_account'));
  // Files last: if the login could not be deleted, nothing has been lost. The
  // caller's token stays valid for this, storage only looks at the folder name.
  await removeAllAudio(ctx).catch((e) => console.warn(`[${ctx.requestId}] audio cleanup failed`, e));
  return noContent();
}

// ---------------------------------------------------------------------------
// Notifications

export async function savePushSubscription(ctx: Context) {
  const { endpoint, keys } = parse(subscriptionSchema, await readJson(ctx.request));
  unwrap(await ctx.db.rpc('save_push_subscription', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth }));
  return noContent();
}

export async function deletePushSubscription(ctx: Context) {
  const { endpoint } = parse(alertsSchema.pick({ endpoint: true }), await readJson(ctx.request));
  unwrap(await ctx.db.from('push_subscriptions').delete().eq('user_id', ctx.user.id).eq('endpoint', endpoint));
  return noContent();
}

/** Replace the waiting step alerts of one device; an empty list cancels them. */
export async function setRoutineAlerts(ctx: Context) {
  const { endpoint, url, alerts } = parse(alertsSchema, await readJson(ctx.request));
  unwrap(await ctx.db.rpc('set_routine_alerts', { p_endpoint: endpoint, p_url: url, p_alerts: alerts }));
  return noContent();
}

export async function saveReminder(ctx: Context) {
  const routineId = parse(idSchema, ctx.params.routineId);
  const { routineName, days, time, tz } = parse(reminderSchema, await readJson(ctx.request));
  const row = unwrap(
    await ctx.db
      .from('reminders')
      .upsert({ user_id: ctx.user.id, routine_id: routineId, routine_name: routineName, days, at: time, tz }, { onConflict: 'user_id,routine_id' })
      .select('*')
      .single(),
  );
  return json({ reminder: toReminderDto(row) });
}

export async function deleteReminder(ctx: Context) {
  const routineId = parse(idSchema, ctx.params.routineId);
  unwrap(await ctx.db.from('reminders').delete().eq('user_id', ctx.user.id).eq('routine_id', routineId));
  return noContent();
}

/**
 * Older recordings were stored as base64 text inside routine_steps. Move a few
 * of them per call into Storage; the client calls this until remaining === 0.
 */
export async function migrateLegacyAudio(ctx: Context) {
  const BATCH = 3;
  const rows = unwrap(
    await ctx.db
      .from('routine_steps')
      .select('routine_id, id, audio_base64')
      .not('audio_base64', 'is', null)
      .limit(BATCH),
  ) as { routine_id: string; id: string; audio_base64: string }[] | null;

  let migrated = 0;
  for (const row of rows ?? []) {
    const match = /^data:([^;,]+)?(?:;[^,]*)?;base64,(.*)$/s.exec(row.audio_base64);
    if (!match) {
      // Unreadable value: drop it so the client stops waiting for it.
      unwrap(
        await ctx.db
          .from('routine_steps')
          .update({ audio_base64: null })
          .eq('routine_id', row.routine_id)
          .eq('id', row.id),
      );
      continue;
    }
    const contentType = match[1] || 'audio/wav';
    const ext = contentType.includes('webm') ? 'webm' : contentType.includes('ogg') ? 'ogg' : 'wav';
    const path = `${ctx.user.id}/${randomUUID()}.${ext}`;
    const bytes = Buffer.from(match[2] ?? '', 'base64');

    const upload = await ctx.db.storage.from(AUDIO_BUCKET).upload(path, bytes, { contentType, upsert: false });
    if (upload.error) {
      console.error(`[${ctx.requestId}] legacy audio upload failed`, upload.error.message);
      break;
    }
    const updated = unwrap(
      await ctx.db
        .from('routine_steps')
        .update({ audio_path: path, audio_base64: null })
        .eq('routine_id', row.routine_id)
        .eq('id', row.id)
        .not('audio_base64', 'is', null)
        .select('id'),
    );
    if (!updated?.length) await removeAudio(ctx, [path]); // step changed meanwhile
    else migrated++;
  }

  const { count } = await ctx.db
    .from('routine_steps')
    .select('id', { count: 'exact', head: true })
    .not('audio_base64', 'is', null);

  return json({ migrated, remaining: count ?? 0 });
}
