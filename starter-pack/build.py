"""Build the JunglerOS starter pack: a tier for every jungler against every enemy hero.

    python3 starter-pack/build.py          writes starter-pack/jungleros-starter-pack.json
    python3 starter-pack/build.py --check  prints the tier spread and some known matchups

Each rule below is one game mechanic. It compares what the enemy hero brings (heroes.py,
ENEMY) with what the jungler relies on (JUNGLER) and adds or removes points. The total
decides the tier; the biggest rules become the note shown in the app.
"""
import json
import os
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from heroes import DEFAULT_MECH, ENEMY, JUNGLER, JUNGLER_INFO, LOW_CONFIDENCE, MAGIC, MECH, MELEE, OBJECTIVE  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "jungleros-starter-pack.json")
PROFILES = os.path.join(HERE, "hero-profiles.json")
PACK_VERSION = 2

# Points needed for each tier (the app scores S=10 A=7 B=5 C=3 D=1).
CUTS = [("S", 3.0), ("A", 1.2), ("B", -1.2), ("C", -3.5)]  # below the last cut: D


def tier_of(score):
    for t, cut in CUTS:
        if score >= cut:
            return t
    return "D"


def mech(e, tag):
    return MECH.get((e, tag)) or DEFAULT_MECH[tag]


def cap(s):
    return s[:1].upper() + s[1:]


NOTE_MAX = 30  # the app's quick-note limit


def short_or(text, fallback):
    return text if len(text) <= NOTE_MAX else fallback


class Reason:
    def __init__(self, rule, points, short, long, tip=""):
        self.rule = rule
        self.points = points
        self.short = cap(short)
        self.long = cap(long)
        self.tip = tip


def reasons(j, e):
    J = JUNGLER[j]
    E = ENEMY[e]
    g = lambda d, k: d.get(k, 0)  # noqa: E731
    _, jdash, jprec, jpclick = JUNGLER_INFO[j]
    jdash = jdash or "dashes"
    jprec = jprec or "skillshots"
    pcname = jpclick
    jpclick = jpclick or "point-and-click skills"
    out = []

    def add(rule, pts, short, long, tip=""):
        if abs(pts) >= 0.05:
            out.append(Reason(rule, round(pts, 2), short, long, tip))

    # 1. Dash denial
    if g(J, "dash") and g(E, "antidash"):
        ms, ml = mech(e, "antidash")
        add("Dash denial", -0.6 * J["dash"] * E["antidash"],
            f"{ms}",
            f"{e}: {ml}. {j} relies on {jdash}, so the engage stops working.",
            f"Engage only after {e} has used it, or pick a jungler without dashes.")

    # 2. Instant lockdown on a diver
    vuln_base = g(J, "squishy") + (1 if g(J, "dash") >= 2 else 0)
    if g(E, "plock"):
        vuln = min(3, vuln_base - (0 if g(E, "supp") else g(J, "ccimm")))
        if vuln > 0:
            ms, ml = mech(e, "plock")
            through = " (Purify can't remove it)" if g(E, "supp") else ""
            add("Instant lockdown", -0.45 * E["plock"] * vuln,
                ms,
                f"{e}: {ml}{through}. {j} dies once caught.",
                f"Dive only after {e}'s lockdown is used.")

    # 3. Area crowd control
    if g(E, "acc") >= 2:
        vuln = vuln_base - g(J, "ccimm")
        if vuln > 0:
            ms, ml = mech(e, "acc")
            add("Area CC", -0.25 * E["acc"] * vuln,
                ms,
                f"{e}: {ml}. {j} can't afford to be caught inside it.",
                f"Let {e} use the crowd control on someone else, then go in.")

    # 4. Squishy target
    if g(J, "burst") >= 2 and g(E, "squishy"):
        add("Squishy target", 0.35 * J["burst"] * E["squishy"],
            "Squishy: one combo kills",
            f"{e} is squishy, and {j}'s burst kills them in one rotation.")

    # 4b. Immobile target: no escape once you reach it
    if g(J, "burst") >= 2 and g(E, "squishy") >= 2 and not g(E, "slip"):
        add("No escape", 0.3 * g(J, "gap") + 0.15 * g(J, "prec"),
            "No escape once you reach it",
            f"{e} has no dash or blink, so once {j} reaches them there's no way out.")

    # 5. Tanks
    if g(E, "tank") >= 2:
        short_of = max(0, g(J, "burst") - g(J, "antitank"))
        if g(J, "burst") >= 2 and g(J, "tank") < 2 and short_of:
            add("Too tanky", -0.2 * short_of * (E["tank"] - 1),
                "Too tanky; hit their carry",
                f"{e} is too durable for {j}'s burst; the fight is won on their damage dealers instead.",
                f"Ignore {e} and flank the backline.")
        if g(J, "antitank"):
            add("Anti-tank damage", 0.3 * J["antitank"] * E["tank"],
                "Your damage holds vs tanks",
                f"{j}'s damage keeps working against a durable hero like {e}.")

    # 6. Slippery targets
    if g(E, "slip"):
        if g(J, "prec"):
            add("Hard to hit", -0.3 * J["prec"] * E["slip"],
                "Too slippery for skillshots",
                f"{e} is hard to pin down, and {j} needs {jprec} to land.",
                f"Wait for {e} to use the escape before you commit.")
        if g(J, "pclick"):
            add("Point-and-click", 0.35 * J["pclick"] * E["slip"],
                short_or(f"{jpclick} can't be dodged", "Point-click: can't be dodged"),
                f"{cap(pcname)} is point-and-click, so {e}'s mobility doesn't save them." if pcname
                else f"{j}'s point-and-click skills ignore {e}'s mobility.")
        if g(J, "silence"):
            add("Silence", 0.3 * E["slip"],
                "silence stops their escape",
                f"{j}'s silence stops {e} from using its escape skills.")
        if g(J, "cc") and E["slip"] >= 2:
            add("Your CC", 0.25 * J["cc"] * E["slip"],
                "your CC pins them down",
                f"{j}'s crowd control holds {e} in place.")

    # 7. Healing, anti-heal and shields
    if g(J, "antiheal") and max(g(E, "heal"), g(E, "sus")):
        add("Anti-heal", 0.4 * J["antiheal"] * max(g(E, "heal"), g(E, "sus")),
            "Baxia Mark cuts their healing",
            f"{e} wins with healing, and Baxia Mark cuts healing and shields.")
    if g(E, "antiheal") and g(J, "sus"):
        ms, ml = mech(e, "antiheal")
        add("Healing cut", -0.4 * J["sus"] * E["antiheal"],
            ms,
            f"{e}: {ml}. {j} needs healing to win fights.",
            "Fight when Baxia is elsewhere; don't trade long.")
    if g(E, "shbreak") and g(J, "shield"):
        ms, ml = mech(e, "shbreak")
        add("Shield break", -0.6 * J["shield"] * E["shbreak"],
            f"{ms}",
            f"{e}: {ml}, and {j} relies on shields.")
    if max(g(E, "heal"), g(E, "sus")) >= 2 and not g(J, "antiheal"):
        ms, ml = mech(e, "heal" if g(E, "heal") >= g(E, "sus") else "sus")
        # No points: a reminder in the comment.
        out.append(Reason("Healing", 0.0, short_or(f"{ms}: buy anti-heal", "Buy anti-heal"),
                          f"{e}: {ml}.",
                          "Buy anti-heal (Dominance Ice, Sea Halberd or Necklace of Durance)."))

    # 8. Burst vs durability
    if g(E, "burst"):
        if g(J, "tank") >= 2:
            add("Survives burst", 0.2 * J["tank"] * E["burst"],
                "you survive their burst",
                f"{j} is durable enough to absorb {e}'s burst.")
        elif g(J, "squishy") >= 2 and E["burst"] >= 2:
            add("Burst threat", -0.12 * J["squishy"] * E["burst"],
                "can burst you first",
                f"{e} can kill {j} first if it gets the opening.",
                "Fight from fog so you strike first.")

    # 9. Peel
    if g(E, "peel"):
        ms, ml = mech(e, "peel")
        if g(J, "isolate"):
            add("Isolation", 0.4 * E["peel"],
                "Domain cuts off their peel",
                f"{e} protects carries, but Instant Domain pulls the target away from {e}.")
        elif g(J, "burst") >= 2 and g(J, "tank") < 2 and (g(J, "melee") or g(J, "gap") >= 2):
            add("Peel", -0.4 * J["burst"] * E["peel"],
                ms,
                f"{e}: {ml}, so {j}'s dive often fails to kill.",
                f"Bait {e}'s save skill, or kill {e} first.")

    # 10. Kiting
    if g(E, "kite") and g(J, "melee") and g(J, "gap") < 3:
        ms, ml = mech(e, "kite")
        add("Kiting", -0.3 * (3 - J["gap"]) * E["kite"],
            short_or(f"{ms}; little gap-close", ms),
            f"{e}: {ml}, and {j} has little to close the gap.",
            f"Reach {e} from fog or after a teammate's crowd control.")

    # 11. Projectile block
    if g(E, "projblock") and g(J, "proj"):
        ms, ml = mech(e, "projblock")
        add("Projectile block", -0.5 * J["proj"] * E["projblock"],
            f"{ms}",
            f"{e}: {ml}, and {j}'s damage is projectiles.",
            f"Shoot around {e}, or wait for the shield to drop.")

    # 12. Vision vs stealth
    if g(E, "vision") and g(J, "stealth"):
        ms, ml = mech(e, "vision")
        add("Vision", -0.55 * J["stealth"] * E["vision"],
            f"{ms}",
            f"{e}: {ml}, so {j}'s stealth stops protecting the approach.",
            f"Approach from the side {e} hasn't covered.")
    if g(J, "vision") and g(E, "stealth"):
        add("Reveal", 0.4 * J["vision"] * E["stealth"],
            "You reveal their stealth",
            f"{j} reveals {e}'s stealth.")

    # 13. Area damage vs clones and summons
    if g(J, "clones") and g(E, "aoe"):
        add("Area damage", -0.4 * J["clones"] * E["aoe"],
            "area damage wipes your clones" if j == "Sun" else "area damage hits Kupa and you",
            f"{e}'s area damage hits everything {j} brings at once.")

    # 14. Anti-tank damage vs your durability
    if g(J, "tank") >= 2 and g(E, "antitank"):
        ms, ml = mech(e, "antitank")
        add("Anti-tank", -0.35 * J["tank"] * E["antitank"],
            ms,
            f"{e}: {ml}, and {j}'s plan is to be durable.",
            f"Make {e} spend damage on your frontline teammates, not you.")

    # 15. Early game
    if g(J, "early") < 0 and g(E, "invade"):
        add("Early invade", -0.4 * (-J["early"]) * E["invade"],
            "invades you before you scale",
            f"{e} is strong early and {j} needs time to come online.",
            "Ward your jungle entrances and farm away from them.")
    if g(J, "early") >= 2 and g(E, "late"):
        add("Early pressure", 0.35 * E["late"],
            "Weak early: invade them",
            f"{e} is weak before items, and {j} is strongest early.")

    # 16. 1v1
    if g(E, "duel") and g(J, "duel") and J["duel"] != E["duel"]:
        diff = J["duel"] - E["duel"]
        add("Duel", 0.35 * diff,
            "You win the 1v1" if diff > 0 else "You lose the 1v1",
            f"{j} {'out-duels' if diff > 0 else 'loses a straight 1v1 to'} {e}.")

    # 17. Karina's Blade Armor vs basic attacks
    if g(J, "bladearmor") and g(E, "basic"):
        add("Blade Armor", 0.5 * E["basic"],
            "Blade Armor reflects attacks",
            f"{e} relies on basic attacks, which Blade Armor reflects.")

    # 18. Silence vs skill-based heroes
    if g(J, "silence") and g(E, "caster"):
        add("Silence", 0.4 * E["caster"],
            "silence shuts their skills",
            f"{e} relies on skills, and {j}'s silence shuts them off.")

    # 19. Cleanse vs your crowd control
    if g(J, "cc") and g(E, "cleanse"):
        ms, ml = mech(e, "cleanse")
        add("Cleanse", -0.35 * J["cc"] * E["cleanse"],
            f"{ms}",
            f"{e}: {ml}, so {j}'s crowd control is undone.")

    # 21. Area drain vs melee brawlers
    if g(J, "drain") and e in MELEE and not g(E, "antiheal"):
        add("Drain", 0.35 * J["drain"],
            "your drain wins close brawls",
            f"{e} has to fight at close range, inside {j}'s area drain.")

    # 22. Channelled damage vs crowd control
    if g(J, "channel") and max(g(E, "plock"), g(E, "acc")) >= 2:
        add("Interrupted", -0.3 * max(E.get("plock", 0), E.get("acc", 0)),
            "CC cuts your channel",
            f"{e}'s crowd control interrupts {j}'s channelled damage.",
            f"Start the channel after {e}'s crowd control is used.")

    # 23. Range and slows vs melee heroes without mobility
    if g(J, "kite") and not g(J, "melee") and e in MELEE and g(E, "slip") <= 1:
        add("Range", 0.3 * J["kite"] * (2 - g(E, "slip")),
            "Kite them; they can't reach",
            f"{e} is melee with little mobility, and {j}'s range and slows keep it off.")

    # 24. Healing undoes poke
    if g(J, "poke") and g(E, "heal") >= 2:
        ms, ml = mech(e, "heal")
        add("Poke healed", -0.3 * J["poke"] * E["heal"],
            "Healing undoes your poke",
            f"{e}: {ml}, which undoes {j}'s damage from range.",
            f"Poke when {e} is away or the heal is on cooldown; buy anti-heal.")

    # 25. Stealth and untargetable windows vs point-and-click and area skills
    hide = max(g(E, "stealth"), g(E, "untarget"))
    if hide:
        if g(J, "pclick"):
            add("Hidden", -0.3 * J["pclick"] * hide,
                "Dodges your targeted skills",
                f"{e} goes stealthed or untargetable, so {j}'s point-and-click skills miss or have to wait.",
                f"Hold {jpclick} until {e} is visible and targetable again.")
        if g(J, "aoe"):
            add("Area vs hidden", 0.25 * J["aoe"] * hide,
                "Area skills hit them hidden",
                f"{j}'s area damage still hits {e} while it is stealthed or untargetable.")

    # 26. Gloo's ultimate attaches to you
    if g(E, "attach"):
        ms, ml = mech(e, "attach")
        if g(J, "dash") >= 2 or g(J, "gap") >= 3:
            add("Drag to turret", 0.4 * E["attach"],
                "Drag Gloo under your turret",
                f"{e}: {ml}. {j}'s {jdash} can carry him under your turret, where he takes the damage.")
        if g(J, "tank") + g(J, "sus") >= 3:
            add("Out-sustain", 0.35 * E["attach"],
                "Out-sustain Gloo's ult",
                f"{e}: {ml}. {j} is durable enough to outlast it and fight back.")
        elif g(J, "squishy") >= 2 and g(J, "dash") < 2:
            add("Attached", -0.4 * E["attach"], ms,
                f"{e}: {ml}, and {j} can neither escape nor outlast it.",
                "Keep Purify, or stay near a teammate who can peel.")

    # 27. Cancel a channel
    if g(J, "interrupt") and g(E, "channel"):
        add("Cancel", 0.35 * J["interrupt"] * E["channel"],
            "You can cancel their channel",
            f"{e}'s key skill is a channel or charge, and {j}'s instant crowd control cancels it.")

    # 28. Punish divers
    if g(J, "punish") and g(E, "dive"):
        add("Punish dive", 0.35 * J["punish"] * E["dive"],
            "Punish their dash in",
            f"{e} has to dash into your team, and {j}'s counter-engage turns that dive against it.")

    # 20. Hanzo's body
    if g(J, "body") and g(E, "slip") >= 3 and g(E, "burst") >= 3:
        add("Body exposed", -1.0,
            "Finds your body in ult",
            f"{e} is fast enough to reach Hanzo's body while he roams in demon form.",
            "Ult only when your body is safe behind your team.")

    return out


def raw_score(j, e):
    return round(sum(r.points for r in reasons(j, e)), 2)


def stretch_for(j):
    """Each jungler's list is ranked on its own: a jungler whose matchups are all close to
    even gets its spread widened (up to 1.6x) around its own average, so its list still has
    a top and a bottom. The order never changes."""
    vals = [raw_score(j, e) for e in ENEMY if e != j]
    mean = sum(vals) / len(vals)
    sd = (sum((v - mean) ** 2 for v in vals) / len(vals)) ** 0.5
    k = min(1.6, max(1.0, SPREAD / sd)) if sd else 1.0
    return mean, k


SPREAD = 1.8
_STRETCH = {}


def score_of(j, e):
    if j not in _STRETCH:
        _STRETCH[j] = stretch_for(j)
    mean, k = _STRETCH[j]
    rs = reasons(j, e)
    raw = sum(r.points for r in rs)
    return round(mean + k * (raw - mean), 2), rs


# Per-jungler limits, so one jungler's list isn't half S or empty at the top.
MAX_S = 16      # at most this many S per jungler; the rest of the S scores become A
MIN_S = 3       # the best 3 become S if they score at least MIN_S_SCORE
MIN_S_SCORE = 2.0
MIN_D = 3       # the worst 3 become D if they score at most MIN_D_SCORE
MIN_D_SCORE = -2.5


def tiers_for(j):
    """Tier every enemy for jungler j: the cut-offs, then the per-jungler limits."""
    scored = sorted(((score_of(j, e)[0], e) for e in ENEMY if e != j), reverse=True)
    tiers = {e: tier_of(s) for s, e in scored}
    s_list = [e for s, e in scored if tiers[e] == "S"]
    for e in s_list[MAX_S:]:
        tiers[e] = "A"
    for s, e in scored[:MIN_S]:
        if s >= MIN_S_SCORE:
            tiers[e] = "S"
    for s, e in scored[-MIN_D:]:
        if s <= MIN_D_SCORE:
            tiers[e] = "D"
    return tiers, {e: s for s, e in scored}


def matchup(j, e, tier=None):
    score, rs = score_of(j, e)
    if tier is None:
        tier = tiers_for(j)[0][e]
    scored = [r for r in rs if r.points]
    if tier in ("S", "A"):
        lead = sorted([r for r in scored if r.points > 0], key=lambda r: -r.points)
    elif tier in ("C", "D"):
        lead = sorted([r for r in scored if r.points < 0], key=lambda r: r.points)
    else:
        lead = sorted([r for r in scored if abs(r.points) >= 1.2], key=lambda r: -abs(r.points))
    entry = {"tier": tier}
    if lead:
        entry["quickNote"] = lead[0].short
    if tier == "B" and not lead:
        return entry, score, rs  # an even matchup: nothing worth a comment
    top = [r for r in sorted(scored, key=lambda r: -abs(r.points)) if abs(r.points) >= 0.5][:2]
    parts = [r.long for r in top]
    if tier in ("C", "D") or lead[0].points < 0:
        tips = [r.tip for r in sorted(rs, key=lambda r: r.points) if r.tip and r.points < 0]
        if tips:
            parts.append("Tip: " + tips[0])
    if e in LOW_CONFIDENCE or j in LOW_CONFIDENCE:
        parts.append("Newer hero: check it in your games.")
    if parts:
        entry["comment"] = " ".join(parts)
    return entry, score, rs


def build():
    junglers = list(JUNGLER)
    data = {}
    scores = {}
    for j in junglers:
        data[j] = {}
        tiers, _ = tiers_for(j)
        for e in ENEMY:
            if e == j:
                continue
            entry, score, _ = matchup(j, e, tiers[e])
            data[j][e] = entry
            scores[(j, e)] = score
    return junglers, data, scores


def main():
    junglers, data, scores = build()
    missing = [j for j in junglers if j not in JUNGLER_INFO]
    assert not missing, missing
    pack = {
        "app": "JunglerOS",
        "starterPack": True,
        "version": PACK_VERSION,
        "createdAt": "2026-12-14",
        "note": "Starter matchups for every jungler in the app. Loading it fills only matchups you haven't ranked.",
        "junglerList": junglers,
        "matchupData": data,
    }
    if "--check" in sys.argv:
        dist = Counter(m["tier"] for d in data.values() for m in d.values())
        total = sum(dist.values())
        print("matchups:", total, {t: f"{dist[t]} ({dist[t] * 100 / total:.0f}%)" for t in "SABCD"})
        for pair in [a.split(":") for a in sys.argv[2:]]:
            j, e = pair
            entry, score, rs = matchup(j, e)
            raw = sum(r.points for r in rs)
            print(f"{j:>12} vs {e:<12} {entry['tier']} {score:+.2f} (raw {raw:+.2f})  {entry.get('quickNote', '')}")
            for r in sorted(rs, key=lambda r: -abs(r.points)):
                if r.points:
                    print(f"{'':>30}{r.points:+.2f} {r.rule}")
        return
    with open(OUT, "w") as f:
        json.dump(pack, f, ensure_ascii=False, separators=(",", ":"))
    print("wrote", OUT, os.path.getsize(OUT), "bytes")
    with open(PROFILES, "w") as f:
        json.dump(profiles(junglers), f, ensure_ascii=False, separators=(",", ":"))
    print("wrote", PROFILES, os.path.getsize(PROFILES), "bytes")


def damage(t):
    """0-3: how much damage the hero brings to a team fight. Burst counts as it is; steady
    damage (basic-attack carries, tank shredders, duelists, kiting casters) counts as 2."""
    steady = 2 if (t.get("basic", 0) >= 3 or t.get("antitank", 0) >= 2 or t.get("duel", 0) >= 3
                   or (t.get("caster", 0) >= 2 and t.get("aoe", 0) >= 2)
                   or (t.get("kite", 0) >= 2 and t.get("squishy", 0) >= 2)) else 1 if t.get("duel", 0) >= 2 else 0
    extra = 1 if t.get("antitank", 0) >= 2 or t.get("late", 0) >= 3 else 0
    return min(3, max(t.get("burst", 0), steady) + extra)


def profiles(junglers):
    """Static facts the app reads beside the matchup tiers: Lord/Turtle securing, and
    frontline / damage / magic for team-composition advice.
    hero: [front 0-3, damage 0-3, magic 0/1] as the hero usually plays;
    jungler: the same for the hero played in the jungle."""
    return {
        "app": "JunglerOS",
        "version": PACK_VERSION,
        "objective": {h: [v[0], v[1]] for h, v in OBJECTIVE.items() if v[0] > 0},
        "hero": {h: [t.get("tank", 0), damage(t), 1 if h in MAGIC else 0] for h, t in ENEMY.items()},
        "jungler": {j: [JUNGLER[j].get("tank", 0), damage(JUNGLER[j]), 1 if j in MAGIC else 0] for j in junglers},
        "junglerList": junglers,
    }


if __name__ == "__main__":
    main()
