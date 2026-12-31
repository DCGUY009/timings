# Timings ⏱️

**Timings** is a sleek, open-source web app that helps users create, organize, and track daily routines. It pairs a Vite + React frontend with a small REST API, both hosted on Vercel, on top of Supabase for auth, data and storage.

> 🌐 **Live at [timings.online](https://timings.online)** — open it in your browser and start building routines right away.

---

## ✨ Features
- Google & email/password sign-in via Supabase Auth (with password reset)
- Duration, reps/sets and voice-loop steps, driven by a drift-free timer that keeps running in background tabs
- Voice recordings stored in Supabase Storage
- Streaks, session history and a per-routine "before you start" checklist
- Weekly and all-time totals, and routines you can drag into order
- Light and dark themes
- Installs from the browser on iPhone and Android, with optional notifications and lock screen controls
- A Wear OS app that runs routines on a Galaxy Watch, with vibration at every step ([install it](Watch/README.md))

---

## 🏗️ Architecture

| Part | Folder | Hosted on |
|---|---|---|
| Website (Vite + React + Zustand) | `Frontend/` | Vercel → `timings.online` |
| REST API (single Vercel Function) | `Backend/` | Vercel → `api.timings.online` |
| Database, Auth, Storage | `Backend/supabase/migrations/` | Supabase |
| Watch app (Kotlin + Compose for Wear OS) | `Watch/` | Installed on the watch |

The full step-by-step setup (Supabase, both Vercel projects, DNS) is in **[DEPLOYMENT.md](DEPLOYMENT.md)**.

---

## 🚀 Getting Started (for end users)
1. **Visit [timings.online](https://timings.online)** in your browser. To use it like a phone app, add it to your home screen from the browser menu.
2. **Sign in** using Google or an email/password.
3. **Create a routine**, add steps, and start the timer.
4. **Open Progress** to see your streak, minutes and past sessions.

---

## 🛠️ Development Guide (for contributors)
```bash
git clone https://github.com/DCGUY009/timings.git
cd timings

# API (http://localhost:8787)
cd Backend && cp .env.example .env     # fill in Supabase URL + anon key
npm ci && npm run dev

# Website (http://localhost:3000), in a second terminal
cd Frontend && cp .env.example .env.local   # set VITE_API_URL=http://localhost:8787
npm ci && npm run dev
```

Run `npm test` in either folder, and `npm run test:e2e` in `Frontend` for the browser tests. GitHub Actions (`.github/workflows/ci.yml`) typechecks, tests and builds everything on every push. Vercel deploys the website and the API.

---

## 📂 Repository Layout
```
timings/
├─ Backend/                 # REST API for Vercel + Supabase SQL migrations
│   ├─ api/index.ts         # Vercel Function entry
│   ├─ src/                 # routing, validation, handlers
│   └─ supabase/migrations/ # run in the Supabase SQL editor, in order
├─ Frontend/                # Vite + React app
│   ├─ src/api/             # typed API client (timeouts, retries, token refresh)
│   ├─ src/store/           # Zustand store
│   ├─ src/timer/           # wall-clock routine timer engine
│   └─ vercel.json          # SPA rewrites + caching headers
├─ Watch/                   # Wear OS app, see Watch/README.md
├─ DEPLOYMENT.md            # how to deploy on Vercel
└─ LICENSE
```

---

## 📄 License
This project is released under the **MIT License**. See the `LICENSE` file for full terms.

---

*Happy building!* 🎉
