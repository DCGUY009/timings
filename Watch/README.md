# Timings for Wear OS

Runs your routines on the watch itself: it vibrates at every step, keeps going while the screen is off, and works without the phone nearby. It uses the same account, API and database as the website, and needs no server changes.

Works on Wear OS 3 and later: Galaxy Watch4 and newer. The Galaxy Watch3 and earlier run Tizen and cannot install it.

## Install it on a Galaxy Watch

You need a Mac or PC on the **same Wi-Fi** as the watch, with [Android Studio](https://developer.android.com/studio) or the Android command line tools, and Java 17 or newer.

1. On the watch: **Settings → About watch → Software information**, and tap **Software version** seven times. This turns on Developer options.
2. **Settings → Developer options**: turn on **ADB debugging**, then **Wireless debugging**.
3. In **Wireless debugging**, tap **Pair new device**. The watch shows a code and an address. On the computer:

   ```bash
   adb pair 192.168.1.20:37123      # the address under the code; then type the code
   ```
4. Go back one screen. The main Wireless debugging page shows a **different port**. Connect to that one:

   ```bash
   adb connect 192.168.1.20:41234
   ```
5. Build and install:

   ```bash
   cd Watch
   ./gradlew installRelease
   ```

Timings is now in the watch's app list. Turn Wireless debugging off again afterwards, because it uses battery. To update, repeat steps 4 and 5.

If a phone or an emulator is connected too, `installRelease` installs on all of them. Pick one with `adb -s 192.168.1.20:41234 install -r app/build/outputs/apk/release/app-release.apk`.

## Signing in

The built-in routines work without an account. Sign in to get your own routines and recordings, and to save sessions to your streak.

On the watch, tap **Get a code**. Open [timings.online/watch](https://timings.online/watch) on any phone or computer, enter the code, and sign in with Google or with your email and password. The code lasts 10 minutes, and Google's part has to be finished within 5. Passwords are never typed on the watch: Play Store rules forbid it.

The watch gets a session of its own, so signing out on one device does not sign out the other. This needs `005_watch_sign_in.sql` run in Supabase, and the API and website deployed (see [DEPLOYMENT.md](../DEPLOYMENT.md)).

## Settings for the build

The build takes the Supabase address and public key from `Frontend/.env.local`. To set them another way, use environment variables or `Watch/local.properties`:

| Name | Default |
|---|---|
| `SUPABASE_URL` | `VITE_SUPABASE_URL` from `Frontend/.env.local` |
| `SUPABASE_ANON_KEY` | `VITE_SUPABASE_ANON_KEY` from `Frontend/.env.local` |
| `TIMINGS_API_URL` | `https://api.timings.online` |

Without the Supabase values the app still builds, but hides signing in. Debug builds (`./gradlew installDebug`) may also use plain `http://` addresses, such as an API on your own computer.

## How it differs from the website

- **It vibrates.** One pulse at the end of a step, two for a double chime, a short tap for each rep. Chimes play too, unless the watch is on silent or you turn them off.
- **Voice steps without a recording** wait for you: tap ✓ when done. Record on the website and the watch downloads it.
- **No ticking and no spoken counts.**
- **Progress is a short version**: this week, all-time totals and the latest five sessions. It works offline, from what was last synced. Earlier weeks and milestones are on the website.
- Routines, recordings and reminders are edited on the website.

## The code

| | |
|---|---|
| `timer/RoutineTimer.kt` | The website's timer, in Kotlin. Change both together; the tests mirror each other. |
| `timer/RoutineRunner.kt` | Runs a routine: vibration, chimes, recordings, staying awake |
| `timer/TimerService.kt` | Keeps it going in the background and puts it on the watch face |
| `data/` | Signing in, syncing, and sessions waiting for a connection |
| `ui/` | The screens |
| `assets/routines.json` | The built-in routines, written by a website test. After changing `defaultRoutines.ts`, run `npx vitest run -u` in `Frontend/`. |

`./gradlew testDebugUnitTest` runs the tests.

## Building for the Play Store

`./gradlew bundleRelease` writes `app/build/outputs/bundle/release/app-release.aab`. It is signed with the upload key named in `Watch/keystore.properties` (not in git):

```
storeFile=/path/to/upload.jks
password=...
```

The key alias is `upload`. Back up both files. Raise `versionCode` in `app/build.gradle.kts` for every upload.

Without `keystore.properties` the release build is signed with your computer's debug key, which is enough for your own watch. A watch only updates an app signed with the same key, so uninstall it before switching.
