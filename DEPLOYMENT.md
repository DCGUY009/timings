# Deploying Timings on Vercel

Timings runs as **two Vercel projects from this one repository**, plus Supabase:

```text
 Browser ──► timings.online        Vercel project "timings-frontend"   (Frontend/, static Vite app)
    │
    ├──────► api.timings.online    Vercel project "timings-api"        (Backend/, one Vercel Function)
    │              │
    │              └──► Supabase Postgres (RLS + transactional functions) and Storage
    │
    └──────► Supabase Auth (sign-in, Google OAuth) and Storage (voice recordings, direct upload)
```

Voice recordings upload straight from the browser to Supabase Storage because
Vercel Functions reject request bodies over 4.5 MB. Everything else goes
through the API.

Do the steps **in this order**. The site stays online throughout: GitHub Pages
keeps serving the old build until you switch DNS in step 5.

---

## 1. Update the database (Supabase)

1. Open the Supabase dashboard → your project → **SQL Editor** → **New query**.
2. Paste the whole of [`Backend/supabase/migrations/002_stability.sql`](Backend/supabase/migrations/002_stability.sql) and click **Run**.
   - It is safe to re-run and it works with the old site that is still live.
   - It creates the private Storage bucket `step-audio` and its access policies.
   - Existing recordings are moved into Storage automatically the next time each user opens the new site.
3. Go to **Authentication → URL Configuration**:
   - **Site URL**: `https://timings.online`
   - **Redirect URLs**: add `https://timings.online/**` and `https://www.timings.online/**`. Add `http://localhost:3000/**` too if you develop locally.

4. Run [`Backend/supabase/migrations/003_totals_and_accounts.sql`](Backend/supabase/migrations/003_totals_and_accounts.sql) the same way. It adds all-time totals, account deletion and sets with no rest between them. The site works without it; those features start working once it has run.

(New Supabase project from scratch? Run `001_initial_schema.sql` first, then `002_stability.sql` and `003_totals_and_accounts.sql`.)

## 2. Deploy the API (Backend)

1. In Vercel, click **Add New → Project** and import this GitHub repository.
2. **Root Directory**: `Backend`. **Framework Preset**: `Other`. Leave the build settings empty.
3. **Environment Variables** (Production and Preview):

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `SUPABASE_ANON_KEY` | the anon / publishable key (Supabase → Project Settings → API) |
   | `ALLOWED_ORIGINS` | `https://timings.online,https://www.timings.online,https://timings-frontend-*.vercel.app` |

   The API never needs the `service_role` key. It forwards each user's own token, so Row-Level Security still applies.
4. Click **Deploy**, then open `https://<your-api-project>.vercel.app/v1/health`. You should see `{"ok":true,...}`.
5. **Settings → Domains**: add `api.timings.online`.

## 3. Deploy the website (Frontend)

1. In Vercel, add a second project from the **same repository**.
2. **Root Directory**: `Frontend`. **Framework Preset**: `Vite` (build and output settings come from `Frontend/vercel.json`).
3. **Environment Variables**:

   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | same as `SUPABASE_URL` above |
   | `VITE_SUPABASE_ANON_KEY` | same anon / publishable key |
   | `VITE_API_URL` | `https://api.timings.online` |
   | `VITE_POSTHOG_KEY` | PostHog project API key (optional: analytics are off when unset) |
   | `VITE_POSTHOG_HOST` | `https://us.i.posthog.com` (or `https://eu.i.posthog.com` for an EU project) |

   Before the DNS switch, you can test with `VITE_API_URL=https://<your-api-project>.vercel.app`, then change it and redeploy.
4. Deploy, then open the `*.vercel.app` URL. Sign in and run a routine. (For Google sign-in to return to a preview URL, temporarily add that URL to Supabase's Redirect URLs.)
5. **Settings → Domains**: add `timings.online` and `www.timings.online`. Mark one as primary so the other redirects to it.

## 4. Point DNS at Vercel

At your domain registrar, replace the GitHub Pages records. Use the exact values that Vercel shows on each project's **Domains** page. They are usually:

| Type | Name | Value |
|---|---|---|
| A | `@` | `76.76.21.21` (remove the four GitHub `185.199.x.x` A records) |
| CNAME | `www` | `cname.vercel-dns.com` |
| CNAME | `api` | `cname.vercel-dns.com` |

Vercel issues HTTPS certificates automatically once DNS resolves. That takes from a few minutes up to an hour.

## 5. Turn off GitHub Pages

Once `https://timings.online` loads from Vercel: GitHub repo → **Settings → Pages** → set the source to **None**. You can then delete the `gh-pages` branch. The old `deploy.yml` workflow has already been replaced by `ci.yml`, which only runs tests and builds.

## 6. Reminders and alerts while the app is closed (optional)

Until all of this is done, the reminder settings stay hidden and the app only shows notifications while it is running.

1. Make a key pair and a secret on your own computer. Keep the private key and the secret out of the repository.

   ```bash
   npx web-push generate-vapid-keys
   openssl rand -hex 32
   ```
2. In Vercel, add these to the **API** project's environment variables (Production), then redeploy it:

   | Name | Value |
   |---|---|
   | `VAPID_PUBLIC_KEY` | the public key |
   | `VAPID_PRIVATE_KEY` | the private key |
   | `VAPID_SUBJECT` | `https://timings.online`, or a `mailto:` address push services can contact |
   | `PUSH_SECRET` | the output of the `openssl` command |
3. In the Supabase **SQL Editor**, store the API address and the same secret in Supabase Vault:

   ```sql
   select vault.create_secret('https://api.timings.online/v1/push/send', 'timings_push_url');
   select vault.create_secret('<the same PUSH_SECRET>', 'timings_push_secret');
   ```
4. Run [`Backend/supabase/migrations/004_push.sql`](Backend/supabase/migrations/004_push.sql). It turns on the `pg_cron` and `pg_net` extensions and starts a job that checks for due messages every 10 seconds.

To check it: open the site on a phone, allow notifications, set a reminder a few minutes ahead and close the app. On iPhone this only works once the site is added to the home screen.

If nothing arrives, look at `select * from net._http_response order by created desc limit 5;` in the SQL Editor. Replacing the key pair later is safe: each device signs up again the next time it opens the app.

---

## 7. Signing in a watch (optional)

Run [`Backend/supabase/migrations/005_watch_sign_in.sql`](Backend/supabase/migrations/005_watch_sign_in.sql) in the SQL Editor, then deploy the API and the website. The [watch app](Watch/README.md) can then sign in with Google or email through `timings.online/watch`. The redirect URL from step 1 (`https://timings.online/**`) already covers that page.

---

## After that

- Every push to `main` deploys both projects. Pull requests get preview deployments.
- `CI` (GitHub Actions) typechecks, tests and builds both projects.
- API logs: Vercel → `timings-api` project → **Logs**. Every response carries an `x-request-id` header that matches a log line.

## Local development

```bash
# API  -> http://localhost:8787
cd Backend && cp .env.example .env   # fill in SUPABASE_URL / SUPABASE_ANON_KEY
npm ci && npm run dev

# Website -> http://localhost:3000
cd Frontend && cp .env.example .env.local   # set VITE_API_URL=http://localhost:8787
npm ci && npm run dev
```

Tests: `npm test` in either folder. `npm run test:e2e` in `Frontend` runs the main flows in a real browser against a mocked API (once, before the first run: `npx playwright install chromium`).
