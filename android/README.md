# JunglerOS for Android

JunglerOS as a phone app, plus a **floating overlay** for Mobile Legends drafts. The overlay reads the
pick/ban screen, fills in the enemy picks and bans for you, and shows your best jungler from your own
matchup database, without leaving the game.

## Install

1. On your phone, open this repo's **Releases** → **JunglerOS for Android (latest build)** and download `JunglerOS.apk`.
2. Open it. Android will ask you to allow installs from your browser/files app ("Install unknown apps"); allow it once.
3. Later builds install over the old one and keep your data.

## First run

- Bring your data over: on the web version open **Data Hub → Export Full Data**, then in the app use
  **Data Hub → Restore Database** and pick that file. (Or rank matchups directly in the app's **Database** tab.)
- Tap **▶ Game overlay** (bottom-right). Allow, in order:
  1. **Display over other apps** (Android settings screen; turn it on for JunglerOS, then go back).
  2. **Notifications** (keeps the overlay running; you can stop it from the notification).
  3. **Screen capture**: pick **Entire screen**. This lets it see the draft. Choose **Manual only** if you'd rather tap heroes in yourself.
- Mobile Legends opens with a round **JG** bubble under the draft timer. Drag it anywhere; it remembers where.

## During a draft

Mobile Legends shows picks and bans only as **pictures** (no hero names), so the overlay recognises the
pictures themselves: every ban icon and pick portrait sits at a fixed spot on the draft screen.

- **Teach it once.** The first time a hero shows up, its tile in the panel shows the in-game picture with a
  yellow **?** ("Tap to name"). Tap it and pick the hero. From then on that hero is recognised instantly,
  in any slot, on either team. A new skin looks different, so it may ask once more.
- The pill next to the bubble always shows your top picks, e.g. `Lancelot 18 · Aamon 15`, plus how many enemy
  picks still need naming.
- Tap the bubble for the full panel:
  - **Pick this jungler**: your best available jungler vs the enemy lineup, scored exactly like the Draft Lab
    (S=10 … D=1 per enemy, unranked = B). Banned or already-picked junglers are skipped. Tap it for your matchup notes.
  - **Enemy picks / Bans / Your team**: what's on screen right now. Tap any tile to correct it. **+ Add** adds a
    hero by hand (e.g. without screen capture).
- It reads the screen about every 0.7 s while the draft is showing and only every 2 s otherwise, with screen
  mirroring paused in between, so it stays light during the match. Nothing is read from chat.
- **—** collapses back to the bubble, **✕** stops the overlay.

## If tiles show the wrong part of the screen

The slot positions are set for 20:9 phones. On other screens: in a draft, open the panel → **⚙** →
**Snapshot the screen**, pick a group (Enemy picks, Your bans, Enemy bans, Your team) and move its box with the
sliders until the small boxes sit on the icons/portraits. **Learned hero pictures** lets you remove a hero's
pictures if it keeps being recognised wrong.

Learned pictures and slot positions are included in **Data Hub → Export Full Data**.

## Privacy

Screen reading happens entirely on the phone. No screenshots or data are uploaded.
Android shows a screen-recording indicator while it's on.

## Build it yourself

```bash
cd android/web && npm ci && npm run build   # bundles ../index.html + overlay.jsx into the app's assets
cd .. && ./gradlew assembleRelease           # needs the Android SDK (ANDROID_HOME)
```

GitHub Actions (`.github/workflows/android.yml`) does this on every push that changes `index.html` or `android/`,
and republishes the `android-latest` release.

Notes:
- `index.html` stays the source of truth. The overlay reuses its hero list, icons and tier weights (everything between
  the `// --- ICONS ---` and `// --- COMPONENTS ---` markers), so keep those markers when editing it.
- The APK is signed with `app/jungleros.keystore` (committed, password `jungleros`) so updates install over each other.
  Because the repo is public, anyone could sign an APK with it: only install builds from this repo's releases.
- Your matchup data lives inside the app. **Uninstalling deletes it**: export a backup from Data Hub first.
