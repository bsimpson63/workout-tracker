# 5/3/1 Tracker

A small installable web app (PWA) for running **5/3/1 for Beginners**. No build step, no server, no account: data stays in the phone's browser storage.

## What it does

- **Program:** 3 days a week (Squat + Bench, Deadlift + Press, Bench + Squat). 5/3/1 main sets with an AMRAP last set, then First Set Last 5×5. Optional warm-ups (40/50/60%) and an optional deload week.
- **Weights:** you enter a training max (TM) per lift, like Boostcamp. Set weights are percentages of it, rounded to 2 × your smallest plate. A plate breakdown shows the plates for each side of the bar.
- **Logging:** tap a set to complete it. AMRAP sets ask for reps. Tap a completed set to fix the reps or undo it.
- **Rest timer:** starts after each set, with a separate duration per lift plus one for warm-ups. It beeps and vibrates when time is up. The screen stays on while a workout is open.
- **AMRAP sets:** shows the reps needed to beat your best estimated 1RM (Epley formula). Flags e1RM PRs and rep PRs.
- **Cycles:** the next cycle starts with the same maxes, and you can edit them first. There's no automatic progression.
- **Other screens:** history with notes and bodyweight, per-lift e1RM charts, and JSON backup/restore plus CSV export.

## Import from Boostcamp

A web app can't read boostcamp.app using your login there, so the import has two steps:

1. Run `tools/boostcamp-export.js` on https://www.boostcamp.app/history while logged in. Use the bookmarklet in Settings (drag it to a desktop browser's bookmarks bar) or paste the script into the browser console. It walks back through the history calendar and downloads `boostcamp-history.json`. The data goes from that page to your downloads folder and nowhere else.
2. In the app, go to Settings → **Import Boostcamp file…**. The workouts are merged into your history; nothing is replaced, and duplicates are skipped.

Boostcamp's calendar only shows each exercise's best set. For the 5/3/1 main lifts that's the AMRAP set, which is what PRs and the e1RM charts use. Warm-up and FSL sets aren't imported.

## Where data is stored

Everything lives in the browser's `localStorage` for this site, on this device:

- Clearing **cached images and files** is safe.
- Clearing **cookies and site data** (all sites, or this one) erases it. Uninstalling the installed app may too.
- The app asks the browser to make its storage persistent (Settings shows whether that was granted), so the browser won't evict it to free space.

Use **Export backup (JSON)** in Settings now and then. **Import backup…** restores it.

## Run locally

```bash
python3 -m http.server 8531
```

Open http://localhost:8531. Unit tests for the program math are at http://localhost:8531/tests/.

## Install on Android

Serve the folder over HTTPS (GitHub Pages, or anything behind TLS). Open it in Chrome and choose **Add to Home screen / Install app**. After that it works offline.

## Timer caveat

Web pages can't reliably play sounds while the phone is locked. The app keeps the screen awake during a workout, which is the reliable path. A background notification is available in Settings, but it's best effort. If that turns out not to be good enough, the plan is to wrap the app with Capacitor so it can use native scheduled notifications.

## Layout

- `js/program.js`: pure program logic (sets, rounding, plates, e1RM)
- `js/store.js`: state, persistence, records
- `js/timer.js`: rest timer and audio
- `js/app.js`: views and event handling
- `sw.js`: offline cache. Bump `VERSION` when you add or remove files.
- `icons/make_icons.py`: regenerates the PNG icons
