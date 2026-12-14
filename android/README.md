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
  3. **Screen capture**: pick **Entire screen**. This lets it read the draft. Choose **Manual only** if you'd rather tap heroes in yourself.
- Mobile Legends opens with a round **JG** bubble on the side.

## During a draft

- The pill next to the bubble always shows your current top pick and score, e.g. `Lancelot 18 · Aamon 15`.
- Tap the bubble for the full panel:
  - **Enemy picks / Bans / Ally picks**: filled in automatically as the game shows them ("scanned"), or tap **+ Add**.
    Tap any hero to remove a wrong read (it won't be re-added this draft).
  - **Recommended pick**: your best available jungler vs the enemy lineup, scored exactly like the Draft Lab
    (S=10 … D=1 per enemy, unranked = B). Banned or already-picked junglers are skipped. Tap it for your matchup notes.
  - **New draft** clears everything (it also clears itself when a new draft starts after a few minutes of nothing).
- **—** collapses back to the bubble, **✕** stops the overlay. Drag the bubble or the panel's top bar to move them.

## If picks aren't detected: calibrate once

The overlay finds heroes by reading their **names** on screen with on-device text recognition, then uses
*zones* to decide what is an enemy pick (right side by default), an ally pick (left) or a ban (top strip).

1. In a draft, open the panel → **⚙** → **Snapshot the screen**.
2. You'll see the screenshot with the zones drawn on it and green boxes on every hero name it read.
3. Move the **Enemy / Ban / Ally** zones with the sliders until they cover those areas. Settings are saved.

If the game shows some things only as pictures (for example, ban icons without names), those can't be read
as text: add them with **+ Add**. The "All text read" list under the snapshot shows exactly what the app sees.

## Privacy

Screen reading happens entirely on the phone (ML Kit, bundled model). No screenshots or data are uploaded.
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
