# JunglerOS for Android

JunglerOS (the app in `src/`, see the main README) as a phone app, plus a **floating overlay** for Mobile Legends
drafts. The overlay reads the pick/ban screen, fills in the enemy picks and bans for you, and shows your best
jungler from your own tier lists, without leaving the game.

## Install

1. On your phone, open this repo's **Releases** → **JunglerOS for Android (latest build)** and download `JunglerOS.apk`.
2. Open it. Android will ask you to allow installs from your browser/files app ("Install unknown apps"); allow it once.
3. That's the only time you need the APK file: from then on the app updates itself (see **Updates**).

## First run

- Bring your data over: on the web version open **Settings → Export backup**, then in the app use
  **Settings → Restore backup** and pick that file. Data from the older version of this app (the Draft Lab and
  Database screens) is upgraded by itself the first time the new version opens.
- On a fresh install with nothing rated, the starter pack loads by itself the first time the app opens:
  research-based tiers and tips for 45 junglers against every hero (see `starter-pack/README.md`).
- Only some matchups rated? **Settings → Load starter pack** fills every matchup you haven't rated. Your own
  ratings, direct or from a skill group, are kept.
- Tap **▶ Game overlay** (the glowing button at the top right). Allow, in order:
  1. **Display over other apps** (Android settings screen; turn it on for JunglerOS, then go back).
  2. **Notifications** (keeps the overlay running; you can stop it from the notification).
  3. **Share your screen** (Android's own *Start recording or casting?* prompt): tap **Start**. That's the only
     screen-sharing question: reading the draft is always on. Android asks it each time screen sharing starts (no
     app can have it remembered); while the overlay keeps sharing, tapping **▶ Game overlay** again asks nothing.
     Tap **Cancel** to fill in heroes by hand instead.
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
- The pill next to the bubble always shows your top picks, e.g. `Aulus 69 · Popol and Kupa 68`, plus how many enemy
  picks are still **?**.
- Tap the bubble for the full panel. It looks like the app (same fonts, colours and theme) and puts your picks
  first, so you never scroll to see them:
  - **Top pick** and the next four: your best available junglers vs the enemy lineup, with the same viability
    score as the app's Draft screen (your tier lists and comfort, plus the meta when meta tiers are on). Banned or
    already-picked junglers are skipped. Tap one for every matchup's tier, tip and note, and how the score adds up.
  - **Blind pick**: before the first enemy pick, junglers are ranked on their whole tier list, your comfort and
    the meta.
  - **The board** under them: enemy picks, both teams' bans and your team, as read from the screen. Tap any slot
    to correct it or name a **?** picture; with screen reading off, tap slots to fill them by hand.
- **Manual mode** (screen reading off, for example after you said no to screen sharing): tap **Read my screen
  automatically** at the top of the panel. Android asks to share your screen: choose **Entire screen**.
- **Not only in the game.** It reads whatever is on screen, so a draft in a **YouTube video** or a screen recording
  works too (good for trying it out). A video with black bars around it is read inside the bars. The video should
  show the whole draft screen, as recorded on a wide phone.
- **Nothing to set up per draft.** The overlay works out by itself:
  - **how many bans** each team has (3, 4 or 5, by rank): it shows 3 and grows to 4 or 5 when a fourth or fifth
    ban appears;
  - **who picks first**: from which side is choosing when picks start, or, if you open the overlay midway, from
    how many picks each team has (picks go 1-2-2-2-2-1). Tap **First pick** if it's ever wrong;
  - **their jungler**: the enemy pick who only jungles (or the only one who can), whose matchup counts 1.5 times.
    Tap **JG** under another enemy to change it;
  - **a new draft**: when the draft screen is empty again, last game's fixes are forgotten.
- It reads the screen about every 0.7 s while the draft is showing and only every 2 s otherwise, with screen
  mirroring paused in between, so it stays light during the match. Nothing is read from chat.
- **—** collapses back to the bubble, **✕** stops the overlay.

The starter pack loads by itself when nothing is rated at all. If the panel still says **Nothing rated in the app
yet** (you cleared your tier lists after that), open the app and use **Settings → Load starter pack**, or
**Settings → Restore backup** with the backup you exported from the web version (or rate matchups in **Tier lists**).

Empty slots are read as empty, not as heroes: the red "choosing" silhouette of an enemy who hasn't hovered a hero
yet, and the "?" circle of a player who couldn't or didn't ban. They aren't counted in "to name".

A hero it can't name for sure shows as **?** with its best guess under it (for example **Nana?**). It isn't
counted until it's named, and a note under the top picks says how many are left (enemy picks aren't countered yet;
a ban or teammate could be one of the suggested junglers). Tap the note or the slot to name it: the guess is the
first suggestion.

Live captures are often a few pixels off from where a screenshot puts the icons (the phone, the notch, a video).
The overlay looks for each icon around its spot and moves its boxes to where it finds them. It keeps that for
the next draft, with one setting for the game and one for videos.

## If tiles show the wrong part of the screen

The slot positions are set for 20:9 phones. On other screens: in a draft, open the panel → **⚙** →
**Snapshot the screen**, pick a group (Enemy picks, Your bans, Enemy bans, Your team) and move its box with the
sliders until the small boxes sit on the icons/portraits. **Learned hero pictures** lets you remove a hero's
pictures if it keeps being recognised wrong.

Learned pictures and slot positions are kept in the overlay's own storage on the phone (they survive updates).

## Meta

Tier lists rate matchups only, so picks also count how strong each jungler is in the current patch
(`src/data/meta.js`, compiled from December 2026 tier lists for patch 2.2.32): on a counter pick S-tier junglers
get +8 out of 100, A +4, C −6; for a blind pick S +15, A +8, C −10. The app's stat sheet shows it as a line of the
math, and **Settings → Meta tiers** turns it off.

## Screen and pictures

- The app turns with your phone, portrait or landscape (it follows the phone's auto-rotate). **Settings → Screen
  rotation** can keep it in **Landscape** or **Portrait** instead. It uses the whole screen, edge to edge: it runs under the camera hole (punch hole
  or notch) instead of leaving a strip beside it, and the overlay's bubble and panel can sit there too. Swipe from
  an edge to see the status bar. On a phone held sideways the menu becomes a rail on the left (**▶ Game overlay** and **⟳** stay at the top right), notices take one
  line, and the draft board is compact and scrolls away, so your options show on the first screen.
- Links to other sites (a hero wiki, GitHub) open in your browser.
- Hero portraits load from Moonton's site. If one can't load, the hero's icon from the Mobile Legends wiki is used
  instead (`src/data/wikiIcons.js`, refreshed by `tools/hero_icons.py`). The pages send no referrer
  (`<meta name="referrer" content="no-referrer">`), because the wiki refuses its pictures to sites that identify
  themselves. Without internet they show the hero's initials, and the overlay falls back to pictures it learned
  from the screen.
- The overlay's picture library (`android/web/hero-lib.json` + `hero-lib.bin`, about 1.2 MB) ships with each
  web update, so recognition works offline. `tools/hero_library.py fetch|anchors|build` rebuilds it from
  the wiki when new heroes or skins come out; `fetch` downloads into `tools/.hero-cache/` (not committed).

## Touch controls

- **Drag on a touch screen**: hold a hero for a moment until it lifts under your finger, then move it.
  Lists scroll by themselves when you hold it near their edge. A quick tap still taps and a swipe still
  scrolls. This works everywhere the app has drag and drop: the hero list to a draft slot, slot to slot,
  a slot back onto the hero list to remove it, and in **Tier lists** heroes and skill groups onto a tier.
- Everything also works by tapping: tap a draft slot and then a hero, tap a hero in a tier list for its
  tier, tip and notes, or tap a tier letter to rate heroes quickly.
- **Back button** closes the open sheet or dialog, then returns to the Draft tab, then sends the app to the
  background (it doesn't close it). The draft you entered is kept even if Android closes the app.
- No tap delay, no text selection when you hold a hero, and hover effects only apply with a mouse, so a tap
  doesn't leave anything stuck on the screen.

## Voice control

Turn on **Voice** on the Draft screen (or in **Settings → Voice and mic**) and say hero names to fill slots.

- **The first time**, Android asks *Allow JunglerOS to record audio?*: choose **While using the app**. That's the
  only permission voice needs.
- **If you tapped Don't allow** twice, Android stops asking. The app then offers **Open settings**: tap
  **Permissions → Microphone → Allow only while using the app**, come back and turn Voice on again.
- It listens with your phone's own speech recognizer (**Speech Services by Google**, part of the Google app), so
  that needs to be installed and turned on. Without internet it works only if the language is downloaded for
  offline use (Google app → Settings → Voice → Offline speech recognition).
- It stops listening while the app is in the background and picks up again when you come back. Game voice chat,
  calls or a recorder can hold the microphone; voice then says the mic is busy.
- Voice is for the app. The in-game overlay doesn't need it: it reads the draft from the screen by itself.

## Updates

The app updates itself from this repo's **android-latest** release, which the build publishes on every push:

- **Content updates install by themselves.** Almost everything lives in the app's pages (the app, the
  overlay, the hero recogniser and its picture library, the starter pack). When the app opens it checks (at most
  once an hour) and downloads the newer pages in the background (about 1.5 MB). A bar at the top offers
  **Apply**; otherwise they're used the next time the app or the overlay panel opens. Nothing is reinstalled.
- **App updates take one tap.** When the Android part itself changed (Kotlin code, manifest, Gradle), the
  bar says *App update 1.0.N is ready* and the **⟳** button gets a red dot. Tap **Update**: the app
  downloads the new APK and Android asks you to confirm. The first time, Android also asks you to allow
  JunglerOS to **install unknown apps**. After installing, a notification takes you back in.
- **Play Protect.** JunglerOS isn't from the Play Store, so Google Play Protect may stop an app install with
  *Scan app* / *Install without scanning*. Either is fine: **Scan app** checks it and then installs, or tap
  **More details → Install anyway**. It only happens for app updates, which are rare: almost every update is a
  content update, which installs nothing and never asks.
- **⟳** (top right, next to **▶ Game overlay**) checks right away and applies what it finds in the same tap; if there's
  nothing new it shows which app and content build you have. In the overlay: **Settings → check for updates**.
- **If an app update can't download or install**, the app offers **Download in browser** (a notification does
  too, when Android's installer gives up): download `JunglerOS.apk` and open it. It installs over the app and keeps
  your data.
- **Settings → App updates** has **Check for updates**, **Copy download link** (the same download, to paste in
  your browser)
  and **Use the built-in pages**, in case a content update ever breaks the app. The next check downloads the
  latest again.

Your tier lists, history, learned hero pictures and overlay settings are kept through both kinds of update.
Downloads are checked against the SHA-256 in `version.json` before anything is used, and Android only
installs an APK signed with the same key as the installed app.

## Privacy

Screen reading happens entirely on the phone. No screenshots or data are uploaded.
Voice control sends what you say to your phone's speech recognizer (Google's), the same as voice typing; the app
gets back only the words.
Android shows a screen-recording indicator while it's on.
The only network use is the update check: it downloads `version.json` (and new files) from this repo's GitHub
release and sends nothing about you or your data.

## Build it yourself

```bash
npm ci                            # at the repo root
node android/web/build.mjs        # builds the app (src/) and the overlay into the APK's assets
cd android && ./gradlew assembleRelease   # needs the Android SDK (ANDROID_HOME)
```

GitHub Actions (`.github/workflows/android.yml`) does this on every push that changes the app (`src/`), the starter
pack or `android/`, and republishes the `android-latest` release, together with the files installed apps update
from (`version.json`, `web-<build>.zip`, `JunglerOS-<build>.apk`). An APK update is only offered when files under
`android/` outside `android/web/` change; bump `nativeApi` in `app/build.gradle.kts` when the pages start
needing something new from the Android side, so older apps wait for the APK instead of taking the pages.

Notes:
- `src/` is the source of truth. The overlay (`android/web/overlay/`) imports the app's own modules (heroes, saved
  data, tier lists, scoring), so it always ranks exactly like the Draft screen.
- The APK is signed with `app/jungleros.keystore` (committed, password `jungleros`) so updates install over each other.
  Because the repo is public, anyone could sign an APK with it: only install builds from this repo's releases.
- Your data lives inside the app. **Uninstalling deletes it**: export a backup from Settings first.
