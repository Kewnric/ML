# JunglerOS starter pack

`jungleros-starter-pack.json` ranks all 35 junglers in the app against every other hero
(4,480 matchups) from S (great pick) to D (bad pick). Each matchup has a quick note (30
characters max, the app's limit) and, unless it's an even matchup, a comment with the reasons
and a tip.

## Loading it

- **Data Hub → Load Starter Pack** (app or web). It only fills matchups you haven't ranked.
  Your own tiers, notes and comments are never touched.
- Entries it adds carry `"sp": 1`. Moving one to another tier or editing its note or comment
  removes that mark, so it becomes yours. Loading a newer pack later refreshes only entries
  that still carry the mark.
- **Data Hub → Restore Database** with this file does the same merge (it doesn't overwrite).

## How the tiers are made

Nothing here comes from win-rate statistics. Each tier is the sum of 25 scoring rules, each
one game mechanic, in `build.py`:

| Rule | What it checks |
| --- | --- |
| Dash denial | Minsitthar, Khufra, Phoveus (and Silvanna, Yve) against junglers built on dashes |
| Instant lockdown | point-and-click or instant CC against squishy divers; suppression ignores control immunity |
| Area CC | Tigreal, Atlas and other area control against divers |
| Squishy target / No escape | burst junglers against squishy heroes, more if the target has no dash or blink |
| Too tanky / Anti-tank damage | burst against tanks; true or %HP damage that keeps working |
| Hard to hit / Point-and-click / Silence / Your CC | skillshot junglers against slippery heroes, and what pins them down |
| Anti-heal / Healing cut / Shield break | Baxia Mark against healers and lifesteal; enemy Baxia against sustain junglers |
| Survives burst / Burst threat | tank junglers against burst teams; squishy junglers against burst |
| Peel / Isolation | Angela, Diggie, Estes and other savers against divers; Yin's domain gets around them |
| Kiting / Range | slows and range against melee junglers with little gap-close, and the reverse |
| Projectile block | Lolita's shield against projectile junglers |
| Vision / Reveal | Novaria, Selena, Popol and Kupa against stealth; vision against enemy stealth |
| Area damage | area damage against Sun's clones |
| Anti-tank | Karrie, Masha, Dyrroth and others against tank junglers |
| Early invade / Early pressure | early bullies against farm-dependent junglers, and early junglers against late heroes |
| Duel | 1v1 strength difference |
| Silence | Natalia and Helcurt against heroes that rely on skills |
| Blade Armor | Karina against basic attackers |
| Drain / Interrupted | Alice and Balmond against melee brawlers; crowd control that cuts their channelled damage |
| Cleanse | Diggie's ultimate against junglers that win with crowd control |
| Body exposed | heroes fast enough to reach Hanzo's body during his ultimate |
| Poke healed | Estes, Floryn, Angela and other healers against poke junglers (Bane, Yi Sun-Shin, Popol and Kupa) |

The ratings each rule reads are in `heroes.py`: 0–3 per mechanic for every enemy hero and
every jungler, with the skill names used in the notes.

Scores become tiers at S ≥ 3.0, A ≥ 1.2, B ≥ −1.2, C ≥ −3.5, otherwise D. A jungler whose
matchups are all close to even gets its spread widened (up to 1.6×) so its list still has a
top and a bottom. Each jungler has at most 16 S; its best 3 are S and its worst 3 are D when
the scores are clear enough.

Newer heroes (Suyou, Lukas, Zetian, Zhuxin, Kalea, Chip, Nolan, Cici, Ixia, Novaria, Arlott)
are rated from their published skill descriptions rather than long play history. Their
comments say so.

## Changing it

```
python3 starter-pack/build.py --check Fanny:Khufra Baxia:Estes   # tier spread, plus why for each pair
python3 starter-pack/build.py                                    # rewrite jungleros-starter-pack.json
```

Change a hero's ratings in `heroes.py` or a rule's weight in `build.py`, check, then rebuild.
Pushing the new JSON publishes it as a content update; the app picks it up without a reinstall.
