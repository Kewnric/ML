# JunglerOS for Android

JunglerOS as a phone app, plus a **floating overlay** for Mobile Legends drafts. The overlay reads the
pick/ban screen, fills in the enemy picks and bans for you, and shows your best jungler from your own
matchup database, without leaving the game.

## Install

1. On your phone, open this repo's **Releases** → **JunglerOS for Android (latest build)** and download `JunglerOS.apk`.
2. Open it. Android will ask you to allow installs from your browser/files app ("Install unknown apps"); allow it once.
3. That's the only time you need the APK file: from then on the app updates itself (see **Updates**).

## First run

- Bring your data over: on the web version open **Data Hub → Export Full Data**, then in the app use
  **Data Hub → Restore Database** and pick that file. (Or rank matchups directly in the app's **Database** tab.)
- On a fresh install with no matchups, the starter pack loads by itself the first time the app or the overlay
  opens: research-based tiers for all 45 junglers (see `starter-pack/README.md`).
- Only some matchups ranked? **Data Hub → Load Starter Pack** fills every matchup you haven't ranked. Your own
  rankings are kept.
- Tap **▶ Game overlay** (top-right, in the header). Allow, in order:
  1. **Display over other apps** (Android settings screen; turn it on for JunglerOS, then go back).
  2. **Notifications** (keeps the overlay running; you can stop it from the notification).
  3. **Screen capture**: pick **Entire screen**. This lets it see the draft. Choose **Manual only** if you'd rather tap heroes in yourself.
- Mobile Legends opens with a round **JG** bubble under the draft timer. Drag it anywhere; it remembers where.

## During a draft

Mobile Legends shows picks and bans only as **pictures** (no hero names), so the overlay recognises the
pictures themselves: every ban icon and pick portrait sits at a fixed spot on the draft screen.

- **Built in.** The overlay ships with a picture library made from the Mobile Legends wiki: every hero's ban
  icon and about 1,170 skin pictures. Picks and bans are named automatically from the first draft, with no
  teaching. A guess is only shown when it's clearly better than every other hero; otherwise the tile stays
  **?**. ⚙ shows how many heroes and skin pictures the library knows.
- **Only when it can't tell.** A skin the wiki doesn't have a picture of yet shows a yellow **?**. Tap it and
  pick the hero (the **Looks like** row suggests close matches). From then on that picture is recognised
  instantly, in any slot.
- **Skins.** Once a pick is locked in (its slot stops glowing), changing skin before the game keeps the hero's
  name, and the overlay learns the new enemy skin by itself, so next time it's recognised straight away.
  Swapped heroes keep their names too. A slot that's still glowing is only a preview, so its name isn't kept.
  (Turn the learning off in ⚙ if you prefer; **Learned hero pictures** lets you remove wrong ones.)
- Ban icons always show the standard picture, so the library recognises every banned hero. Empty
  slots, including bans a player skipped, are recognised too.
- The pill next to the bubble always shows your top picks, e.g. `Lancelot 18 · Aamon 15`, plus how many enemy
  picks are still **?**.
- Tap the bubble for the full panel:
  - **Pick this jungler**: your best available jungler vs the enemy lineup, scored exactly like the Draft Lab
    (S=10 … D=1 per enemy, unranked = B). Banned or already-picked junglers are skipped. Tap it for your matchup notes.
    Once 2 or more teammates are in, junglers that bring what your team lacks (frontline, damage, magic damage)
    get extra points, shown as **Team fit**.
  - **Lord & Turtle**: how well your top 5 picks secure objectives with Retribution and their skills, against
    the enemy's best securer, with a swap suggestion when another close pick secures better.
  - **Enemy picks / Bans / Your team**: what's on screen right now. Tap any tile to correct it. **+ Add** adds a
    hero by hand (e.g. without screen capture).
- It reads the screen about every 0.7 s while the draft is showing and only every 2 s otherwise, with screen
  mirroring paused in between, so it stays light during the match. Nothing is read from chat.
- **—** collapses back to the bubble, **✕** stops the overlay.

The starter pack loads by itself when there are no matchups at all. If the panel still says **No matchups in the
app yet** (you cleared your database after that), open the app and use **Data Hub → Load Starter Pack**, or
**Data Hub → Restore Database** with the backup you exported from the web version (or rank matchups in **Database**).

Empty slots are read as empty, not as heroes: the red "choosing" silhouette of an enemy who hasn't hovered a hero
yet, and the "?" circle of a player who couldn't or didn't ban. They aren't counted in "to name".

## If tiles show the wrong part of the screen

The slot positions are set for 20:9 phones. On other screens: in a draft, open the panel → **⚙** →
**Snapshot the screen**, pick a group (Enemy picks, Your bans, Enemy bans, Your team) and move its box with the
sliders until the small boxes sit on the icons/portraits. **Learned hero pictures** lets you remove a hero's
pictures if it keeps being recognised wrong.

Learned pictures and slot positions are included in **Data Hub → Export Full Data**.

## Meta

Matchup tiers rate game mechanics only, so picks also count how strong each jungler is in the current
patch (`JUNGLE_META` in `index.html`, compiled from December 2026 tier lists for patch 2.2.32):
S-tier junglers get +4 on a counter-pick score, A +2, C −3. With no enemy pick known, the meta leads
and the average matchup tier breaks ties. Each pick shows its meta tier.

## Screen and pictures

- The app is landscape-only and uses the whole screen (swipe from an edge to see the status bar). On a
  short screen the layout is compact: in the Draft Lab, the enemy lineup and your team sit side by side
  so the recommendation shows without scrolling.
- Hero icons load from the Mobile Legends wiki (`tools/hero_icons.py` refreshes the list in `index.html`).
  The pages send no referrer (`<meta name="referrer" content="no-referrer">`): the wiki refuses its
  pictures to other sites that identify themselves, which is why icons were blank in the app before.
  Without internet they show the hero's initials, and the overlay falls back to pictures it learned
  from the screen.
- The overlay's picture library (`android/web/hero-lib.json` + `hero-lib.bin`, about 1.2 MB) ships with each
  web update, so recognition works offline. `tools/hero_library.py fetch|anchors|build` rebuilds it from
  the wiki when new heroes or skins come out; `fetch` downloads into `tools/.hero-cache/` (not committed).

## Touch controls

- **Drag on a touch screen**: hold a hero for a moment until it lifts under your finger, then move it.
  Lists scroll by themselves when you hold it near their top or bottom edge. A quick swipe still
  scrolls. Works in the Draft Lab (pool to slot, slot to slot, slot back to the pool to remove it) and
  in **Database** (unranked pool to a tier, tier to tier, tier back to the pool to unrank).
- **Database**: tap any hero for its menu: pick a tier (S–D), add a quick tip or tactics note, or unrank
  it. Tapping a tier letter turns on quick-rank mode: every hero you tap in the pool gets that tier.
- **Draft Lab**: a yellow dot on a "vs" chip means it has a quick tip; tap the chip to read it.
- **Assets**: tap a hero to use your own picture; × puts the standard one back.
- **Back button** closes the open pop-up, then returns to the Draft Lab, then sends the app to the
  background (it no longer closes it). The draft you entered is kept even if Android closes the app.
- No double-tap zoom or tap delay (pinch zoom still works), no text selection when you hold a hero,
  and hover effects only apply with a mouse, so a tap doesn't leave a tooltip stuck on the screen.

## Updates

The app updates itself from this repo's **android-latest** release, which the build publishes on every push:

- **Content updates install by themselves.** Almost everything lives in the app's pages (`index.html`, the
  overlay, the hero recogniser). When the app opens it checks (at most once an hour) and downloads the
  newer pages in the background (about 200 KB). A bar at the top offers **Apply**; otherwise they're used
  the next time the app or the overlay panel opens. Nothing is reinstalled.
- **App updates take one tap.** When the Android part itself changed (Kotlin code, manifest, Gradle), the
  bar says *App update 1.0.N is ready* and the **⟳** button gets a red dot. Tap **Update**: the app
  downloads the new APK and Android asks you to confirm. The first time, Android also asks you to allow
  JunglerOS to **install unknown apps**. After installing, a notification takes you back in.
- **⟳** (top-right, next to *Game overlay*) checks right away and applies what it finds in the same tap; if there's
  nothing new it shows which app and content build you have. In the overlay: **Settings → check for updates**.
- If a content update ever breaks the app, **press and hold ⟳** to go back to the pages inside the APK.
  The next check downloads the latest again.

Your matchups, learned hero pictures and overlay settings are kept through both kinds of update.
Downloads are checked against the SHA-256 in `version.json` before anything is used, and Android only
installs an APK signed with the same key as the installed app.

## Privacy

Screen reading happens entirely on the phone. No screenshots or data are uploaded.
Android shows a screen-recording indicator while it's on.
The only network use is the update check: it downloads `version.json` (and new files) from this repo's GitHub
release and sends nothing about you or your data.

## Build it yourself

```bash
cd android/web && npm ci && npm run build   # bundles ../index.html + overlay.jsx into the app's assets
cd .. && ./gradlew assembleRelease           # needs the Android SDK (ANDROID_HOME)
```

GitHub Actions (`.github/workflows/android.yml`) does this on every push that changes `index.html` or `android/`,
and republishes the `android-latest` release, together with the files installed apps update from
(`version.json`, `web-<build>.zip`, `JunglerOS-<build>.apk`). An APK update is only offered when files under
`android/` outside `android/web/` change; bump `nativeApi` in `app/build.gradle.kts` when the pages start
needing something new from the Android side, so older apps wait for the APK instead of taking the pages.

Notes:
- `index.html` stays the source of truth. The overlay reuses its hero list, icons and tier weights (everything between
  the `// --- ICONS ---` and `// --- COMPONENTS ---` markers), so keep those markers when editing it.
- The APK is signed with `app/jungleros.keystore` (committed, password `jungleros`) so updates install over each other.
  Because the repo is public, anyone could sign an APK with it: only install builds from this repo's releases.
- Your matchup data lives inside the app. **Uninstalling deletes it**: export a backup from Data Hub first.
