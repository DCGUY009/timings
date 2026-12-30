/** Web Push: signs and sends the messages that the database says are due. */
import { timingSafeEqual } from 'node:crypto';
import webpush from 'web-push';
import { z } from 'zod';
import { HttpError, json, readJson, unauthorized } from './http';
import type { Context } from './router';
import { parse } from './validation';

interface PushEnv {
  publicKey: string;
  privateKey: string;
  subject: string;
  secret: string;
}

/** Null until every push setting is present, which switches the feature off. */
export function pushEnv(): PushEnv | null {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, PUSH_SECRET } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !PUSH_SECRET) return null;
  return {
    publicKey: VAPID_PUBLIC_KEY,
    privateKey: VAPID_PRIVATE_KEY,
    subject: VAPID_SUBJECT || 'https://timings.online',
    secret: PUSH_SECRET,
  };
}

/** Only real browser push services: this server posts to these addresses. */
const PUSH_HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/i;

export const endpointSchema = z
  .url()
  .max(1000)
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && PUSH_HOSTS.test(url.hostname);
  }, 'Unknown push service');

export const subscriptionSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

const messagesSchema = z.object({
  messages: z
    .array(
      z.object({
        subscription: z.unknown(),
        sendAt: z.iso.datetime({ offset: true }),
        kind: z.enum(['alert', 'reminder']),
        title: z.string().max(300),
        body: z.string().max(500),
        url: z.string().max(300),
      }),
    )
    .max(5000),
});

const MAX_WAIT_MS = 12_000; // the database hands messages over up to 10 s early
const PARALLEL = 50;

function hasSecret(request: Request, secret: string) {
  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const wanted = Buffer.from(`Bearer ${secret}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export function pushConfig() {
  return json({ publicKey: pushEnv()?.publicKey ?? null });
}

/** Called by the database (pg_net), never by the app. */
export async function sendPush(ctx: Context) {
  const env = pushEnv();
  if (!env) throw new HttpError(503, 'Push is not set up', 'not_configured');
  if (!hasSecret(ctx.request, env.secret)) throw unauthorized('Wrong push secret');
  const { messages } = parse(messagesSchema, await readJson(ctx.request));

  const vapidDetails = { subject: env.subject, publicKey: env.publicKey, privateKey: env.privateKey };
  const started = Date.now();
  let sent = 0;
  let failed = 0;
  const queue = [...messages].sort((a, b) => Date.parse(a.sendAt) - Date.parse(b.sendAt));
  const worker = async () => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      // One bad row must not stop the others.
      const subscription = subscriptionSchema.safeParse(m.subscription);
      if (!subscription.success) {
        failed++;
        continue;
      }
      const wait = Math.min(Date.parse(m.sendAt) - Date.now(), MAX_WAIT_MS - (Date.now() - started));
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      try {
        await webpush.sendNotification(
          subscription.data,
          JSON.stringify({ kind: m.kind, title: m.title, body: m.body, url: m.url }),
          { vapidDetails, urgency: 'high', TTL: m.kind === 'alert' ? 60 : 3600, timeout: 10_000 },
        );
        sent++;
      } catch (e) {
        failed++; // 404/410: the device is gone; the database drops it after 90 days
        console.warn(`[${ctx.requestId}] push failed`, (e as { statusCode?: number }).statusCode ?? (e as Error).message);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, worker));
  return json({ sent, failed });
}
