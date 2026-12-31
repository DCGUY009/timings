/**
 * Signing a watch in with a code (see migration 005). Nobody is signed in yet,
 * so these routes are public; the database functions decide what is allowed.
 */
import { z } from 'zod';
import { fromDbError, json, noContent, notFound, readJson } from '../http';
import type { Context } from '../router';
import { createAnonClient } from '../supabase';
import { parse } from '../validation';

const base64url = z.string().regex(/^[A-Za-z0-9_-]+$/);
const challengeSchema = z.object({ challenge: base64url.length(43) });
const verifierSchema = z.object({ verifier: base64url.min(43).max(128) });
/** Google sign-in leaves an auth code; email sign-in leaves the refresh token of a new session. */
const approveSchema = z.union([
  z.object({ authCode: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/) }),
  z.object({ refreshToken: z.string().regex(/^[A-Za-z0-9_.-]{8,512}$/) }),
]);
/** Marks a refresh token in the column that otherwise holds an auth code (which has no dot). */
const REFRESH = 'rt.';
/** Typed by a person: case, spaces and dashes do not matter. */
const codeSchema = z
  .string()
  .transform((c) => c.replace(/[\s-]/g, '').toUpperCase())
  .pipe(z.string().regex(/^[A-Z2-9]{8}$/, 'The code has 8 letters and numbers'));

const gone = () => notFound('That code is wrong or has expired. Get a new one on the watch.');

async function call<T>(fn: string, args: Record<string, string>): Promise<T> {
  const { data, error } = await createAnonClient().rpc(fn, args);
  if (error) throw fromDbError(error);
  return data as T;
}

export async function createPairing(ctx: Context) {
  const { challenge } = parse(challengeSchema, await readJson(ctx.request));
  return json({ code: await call<string>('create_watch_pairing', { p_challenge: challenge }) }, 201);
}

export async function getPairing(ctx: Context) {
  const challenge = await call<string | null>('watch_pairing_challenge', { p_code: parse(codeSchema, ctx.params.code) });
  if (!challenge) throw gone();
  return json({ challenge });
}

export async function approvePairing(ctx: Context) {
  const code = parse(codeSchema, ctx.params.code);
  const body = parse(approveSchema, await readJson(ctx.request));
  const secret = 'authCode' in body ? body.authCode : REFRESH + body.refreshToken;
  if (!(await call<boolean>('approve_watch_pairing', { p_code: code, p_auth_code: secret }))) throw gone();
  return noContent();
}

export async function claimPairing(ctx: Context) {
  const { verifier } = parse(verifierSchema, await readJson(ctx.request));
  const claim = await call<{ status: string; authCode?: string }>('claim_watch_pairing', { p_verifier: verifier });
  if (!claim.authCode?.startsWith(REFRESH)) return json(claim);
  return json({ status: claim.status, refreshToken: claim.authCode.slice(REFRESH.length) });
}
