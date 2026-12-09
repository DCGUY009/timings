# Timings API (Backend)

A small REST API deployed as a **single Vercel Function** (`api/index.ts`).
`vercel.json` rewrites every path to that function, and `src/app.ts` routes the
request. Data lives in Supabase Postgres. Every query runs with the calling
user's own access token, so Row-Level Security protects all rows.

See [`../DEPLOYMENT.md`](../DEPLOYMENT.md) for setup on Vercel.

## Endpoints

All `/v1/*` routes except `health` need `Authorization: Bearer <supabase access token>`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/v1/health` | Liveness check |
| GET | `/v1/bootstrap` | Profile, routines (with steps and checklist), global checklist and history in one call |
| PATCH | `/v1/profile` | `{ name?, avatarId? }` |
| PUT | `/v1/routines/:id` | Create or replace a routine with its steps and checklist (transactional) |
| DELETE | `/v1/routines/:id` | Delete a routine and its recordings |
| PATCH | `/v1/routines/:id/checklist/:itemId` | `{ checked }` |
| PATCH | `/v1/checklist/:itemId` | Global checklist `{ checked }` |
| POST | `/v1/sessions` | Log a finished session (idempotent on `id`) |
| DELETE | `/v1/sessions` | Clear history |
| POST | `/v1/workspace/reset` | Delete all of the user's data and recordings |
| POST | `/v1/audio/migrate-legacy` | Move old base64 recordings into Storage, a few per call |

Errors always look like `{ "error": { "code": "...", "message": "..." } }`
with a matching HTTP status. Each response has an `x-request-id` header.

## Layout

```text
Backend/
├── api/index.ts               Vercel entry point (Web Request -> Response)
├── src/app.ts                 routing, auth, CORS, error handling
├── src/routes/handlers.ts     endpoint logic
├── src/validation.ts          zod schemas for every request body
├── src/mappers.ts             DB rows -> JSON
├── src/supabase.ts            per-request Supabase client + token verification
├── supabase/migrations/       SQL to run in the Supabase SQL editor, in order
├── scripts/dev-server.ts      local server (npm run dev)
└── test/                      vitest suite (npm test)
```

## Database

- `001_initial_schema.sql`: the original tables, triggers and RLS.
- `002_stability.sql`: per-routine step keys, template links, the Storage
  bucket for recordings, and the transactional functions `save_routine`,
  `delete_routine`, `log_session` and `reset_workspace`. It also hardens the
  sign-up trigger.

## Environment

| Variable | Required | Notes |
|---|---|---|
| `SUPABASE_URL` | yes | |
| `SUPABASE_ANON_KEY` | yes | anon / publishable key, **not** the service role key |
| `ALLOWED_ORIGINS` | no | comma separated, `*` wildcards allowed; defaults to timings.online + localhost |
