"""Hero mechanics used to score the JunglerOS starter pack.

Each enemy hero gets 0-3 ratings for the things that decide a jungler's matchup against it.
Each jungler gets 0-3 ratings for what it relies on. rules.py turns the pairs into tiers.

Enemy tags
  antidash  stops or punishes dashes and blinks (Minsitthar, Khufra, Phoveus)
  plock     instant or point-and-click lockdown that stops a diver mid-combo
  supp      that lockdown is suppression: it ignores control immunity and Purify
  acc       area crowd control (knock-ups, taunts, pulls, roots)
  heal      heals or saves teammates
  sus       heals or shields itself
  antiheal  cuts healing (Baxia Mark)
  shbreak   removes or absorbs shields
  burst     damage that kills a squishy hero in one rotation
  tank      durability
  squishy   how easy a kill it is for an assassin
  slip      how hard it is to pin down (dashes, blinks, untargetable windows)
  peel      protects carries from divers
  kite      slows, knock-backs and range that keep melee heroes off
  projblock blocks projectiles (Lolita)
  vision    reveals stealth or invaders
  stealth   goes invisible
  aoe       area damage that wipes summons and clones
  antitank  true or %HP damage that melts tanks
  invade    strong early aggression in the jungle
  late      weak early, strong late
  duel      1v1 strength for heroes that fight junglers head-on
  basic     relies on basic attacks
  caster    relies on skills (silence shuts it down)
  cleanse   removes crowd control from allies

Jungler-only ratings, besides the ones above: dash, prec (needs skillshots), pclick
(point-and-click skills), gap (gap-close), early (+ strong early, - needs farm), ccimm
(control immunity), proj (projectile damage), clones, cc, silence, drain (area drain that
wins melee brawls), channel (damage that crowd control interrupts), poke (damage from range
over time), melee, bladearmor,
isolate (Yin's domain), body (Hanzo's body).
"""

ENEMY_RAW = {
    # ---- roam
    "Saber": "plock=3 burst=3 squishy=2 slip=1 duel=1 invade=1 caster=1",
    "Tigreal": "acc=3 tank=3 peel=1",
    "Akai": "acc=2 plock=1 tank=3 peel=1 invade=1",
    "Franco": "plock=3 supp=1 tank=2 peel=1",
    "Rafaela": "heal=2 peel=2 squishy=3 acc=1",
    "Minotaur": "acc=3 tank=3 heal=1 peel=2",
    "Natalia": "burst=2 squishy=2 stealth=3 slip=2 plock=1 invade=1 duel=1",
    "Chou": "plock=3 tank=2 burst=2 slip=1 duel=2 basic=1",
    "Johnson": "acc=2 tank=3 peel=1",
    "Estes": "heal=3 peel=2 squishy=3 acc=1 caster=1",
    "Gatotkaca": "acc=3 tank=3 plock=1 peel=1",
    "Grock": "acc=2 tank=3 peel=1",
    "Hylos": "plock=2 tank=3 sus=1 peel=1",
    "Jawhead": "plock=3 supp=1 tank=2 burst=1 duel=1",
    "Angela": "heal=2 peel=3 squishy=3 acc=1 kite=1 caster=1",
    "Kaja": "plock=3 supp=1 tank=2 peel=2",
    "Selena": "plock=2 burst=3 vision=2 squishy=2 slip=2 caster=2",
    "Belerick": "acc=2 tank=3 peel=2",
    "Minsitthar": "antidash=3 plock=2 tank=2 acc=2 duel=2",
    "Khufra": "antidash=3 plock=2 acc=2 tank=3 peel=2",
    "Carmilla": "acc=2 tank=2 peel=1 sus=1",
    "Atlas": "acc=3 tank=3 peel=1",
    "Khaleed": "acc=2 tank=2 sus=2 duel=2 slip=1",
    "Mathilda": "peel=2 slip=2 squishy=2 burst=1 heal=1 caster=1",
    "Gloo": "acc=2 tank=3 sus=2 duel=2",
    "Marcel": "acc=3 tank=2 peel=2 plock=1 antitank=1",
    "Edith": "acc=2 tank=3 burst=1 peel=1 duel=2",
    "Floryn": "heal=3 peel=2 squishy=3 acc=1 caster=1",
    "Chip": "peel=2 tank=2 acc=1 slip=1",
    "Kalea": "heal=2 plock=2 peel=2 tank=1",
    "Lolita": "projblock=3 acc=2 plock=1 tank=2 peel=2",
    "Hilda": "tank=2 sus=2 duel=3 burst=2 invade=1",
    "Diggie": "peel=3 cleanse=3 squishy=2 plock=1 caster=1",
    # ---- gold
    "Miya": "squishy=3 burst=2 kite=1 basic=3 late=2 slip=1 stealth=2",
    "Obsidia": "squishy=2 burst=2 basic=3 slip=1 plock=1 antidash=2 kite=1 late=2",
    "Bruno": "squishy=2 burst=2 basic=3 kite=1 slip=1 late=1",
    "Clint": "squishy=2 burst=2 plock=1 kite=2 basic=2 invade=1",
    "Layla": "squishy=3 burst=2 basic=3 late=3 kite=1",
    "Moskov": "squishy=2 burst=2 basic=3 kite=2 plock=1 slip=1 late=1",
    "Karrie": "squishy=2 antitank=3 basic=3 slip=1 kite=1 late=2",
    "Irithel": "squishy=2 burst=2 basic=3 kite=2 late=1",
    "Lesley": "squishy=3 burst=2 kite=2 slip=2 stealth=1 basic=2 late=1",
    "Hanabi": "squishy=2 basic=3 burst=1 plock=1 late=2",
    "Claude": "squishy=2 burst=2 basic=3 slip=2 late=2",
    "Kimmy": "squishy=2 burst=1 kite=2 slip=1 late=1 caster=1",
    "Harith": "squishy=1 burst=2 slip=3 kite=2 sus=1 late=1 caster=2",
    "Granger": "squishy=2 burst=3 slip=1 kite=1",
    "Wanwan": "squishy=2 burst=2 slip=3 basic=3 kite=2 late=1",
    "Popol and Kupa": "squishy=2 burst=1 vision=2 plock=2 kite=1 peel=1 slip=1 basic=2 invade=1",
    "Brody": "squishy=2 burst=2 kite=2 basic=2",
    "Beatrix": "squishy=3 burst=3",
    "Natan": "squishy=3 burst=2 basic=2 late=2",
    "Melissa": "squishy=2 burst=2 kite=3 peel=3 basic=3",
    "Ixia": "squishy=2 burst=1 sus=2 kite=2 antitank=2 acc=1 basic=2 late=1",
    # ---- exp
    "Balmond": "tank=2 sus=2 burst=1 duel=2 invade=1 acc=1",
    "Alice": "tank=2 sus=3 burst=1 duel=2 acc=1 late=1 caster=2",
    "Bane": "tank=1 burst=1 acc=1 aoe=2 duel=1 squishy=1 caster=1",
    "Zilong": "slip=2 burst=2 plock=2 basic=2 duel=2 squishy=1",
    "Freya": "burst=2 sus=1 duel=2 acc=1 slip=1 basic=2",
    "Sun": "duel=2 sus=1 antitank=2 basic=2 late=1",
    "Alpha": "duel=2 sus=2 acc=2 burst=1 antitank=1 invade=1 tank=1",
    "Ruby": "sus=2 acc=2 tank=2 duel=2 plock=1 slip=1",
    "Lapu-Lapu": "sus=2 duel=3 burst=2 acc=1 tank=2 antitank=1 basic=1",
    "Argus": "duel=3 burst=2 antitank=1 basic=2",
    "Uranus": "tank=3 sus=3 duel=2 late=1",
    "Aldous": "late=3 burst=2 tank=1 plock=1 duel=2 basic=2",
    "Thamuz": "tank=2 sus=2 duel=3 aoe=1 invade=1 antitank=1 basic=1",
    "Badang": "plock=2 acc=2 burst=2 duel=2 tank=1 basic=2",
    "Guinevere": "plock=2 acc=2 burst=3 slip=2 duel=2 caster=2",
    "Esmeralda": "sus=3 shbreak=2 tank=3 duel=3 slip=1 late=1 caster=1",
    "Terizla": "tank=2 acc=2 burst=2 duel=2 sus=1",
    "X.Borg": "tank=2 sus=1 burst=2 duel=2 slip=1 antitank=1",
    "Dyrroth": "duel=3 burst=2 antitank=2 invade=2 tank=1 basic=1",
    "Masha": "tank=2 sus=2 burst=2 duel=3 plock=1 slip=1 basic=2",
    "Silvanna": "plock=2 acc=1 antidash=1 burst=2 duel=2 slip=1 caster=1",
    "Yu Zhong": "sus=3 tank=2 duel=3 burst=2 acc=1 slip=1 basic=1",
    "Benedetta": "slip=3 burst=2 plock=1 duel=2 invade=1 basic=1",
    "Paquito": "burst=2 plock=2 duel=3 slip=2 invade=1",
    "Phoveus": "antidash=3 burst=2 tank=2 duel=2 sus=1",
    "Yin": "plock=3 burst=2 duel=3 invade=1 tank=1",
    "Arlott": "slip=2 plock=2 sus=2 duel=3 burst=2",
    "Cici": "slip=2 sus=2 duel=2 burst=1 acc=1 basic=2",
    "Lukas": "tank=2 sus=2 duel=3 burst=2 plock=1",
    "Sora": "burst=2 squishy=1 slip=2 duel=2 acc=2 plock=1 tank=1",
    # ---- mid
    "Nana": "squishy=3 burst=2 plock=2 acc=1 peel=1 kite=1 aoe=1 caster=3",
    "Eudora": "squishy=3 burst=3 plock=3 caster=3",
    "Gord": "squishy=3 burst=2 plock=1 aoe=2 kite=1 caster=3",
    "Kagura": "squishy=2 burst=3 slip=2 plock=1 kite=2 aoe=1 caster=3",
    "Cyclops": "squishy=2 burst=2 plock=3 kite=2 caster=3",
    "Aurora": "squishy=3 burst=3 plock=2 acc=1 aoe=2 caster=3",
    "Odette": "squishy=3 burst=2 acc=2 aoe=3 kite=1 caster=3",
    "Zhask": "squishy=3 burst=1 aoe=2 kite=1 late=1 caster=3",
    "Pharsa": "squishy=3 burst=2 acc=1 aoe=3 kite=2 caster=3",
    "Valir": "squishy=2 burst=1 kite=3 acc=2 aoe=2 caster=3",
    "Chang'e": "squishy=3 burst=2 aoe=3 kite=2 slip=1 late=1 caster=3",
    "Vale": "squishy=3 burst=3 acc=2 aoe=3 caster=3",
    "Lunox": "squishy=2 burst=2 slip=2 antitank=1 aoe=1 late=1 caster=3",
    "Kadita": "squishy=2 burst=3 acc=2 slip=1 aoe=2 caster=3",
    "Faramis": "squishy=3 burst=1 peel=2 aoe=2 slip=1 caster=3",
    "Lylia": "squishy=3 burst=2 kite=2 slip=2 aoe=2 caster=3",
    "Cecilion": "squishy=3 burst=2 kite=2 aoe=2 late=3 acc=1 caster=3",
    "Luo Yi": "squishy=2 burst=2 acc=2 aoe=2 slip=2 caster=3",
    "Valentina": "squishy=2 burst=2 slip=1 sus=1 plock=1 kite=1 caster=3",
    "Xavier": "squishy=3 burst=2 kite=2 aoe=2 acc=1 caster=3",
    "Novaria": "squishy=3 burst=2 vision=3 kite=2 caster=3",
    "Zhuxin": "squishy=2 burst=2 acc=2 kite=2 aoe=2 caster=3",
    "Zetian": "squishy=2 burst=2 acc=2 vision=2 kite=2 aoe=2 sus=1 caster=3",
    "Vexana": "squishy=3 burst=3 plock=2 acc=1 aoe=2 caster=3",
    "Yve": "squishy=3 burst=2 kite=3 acc=2 aoe=3 antidash=1 caster=3",
    # ---- jungle
    "Karina": "burst=3 squishy=2 plock=1 slip=1 duel=2 invade=1 caster=2",
    "Alucard": "sus=3 duel=2 burst=2 slip=1 tank=1 late=1 basic=2",
    "Fanny": "burst=3 squishy=3 slip=3 late=1 duel=1",
    "Hayabusa": "burst=3 squishy=2 slip=3 duel=2 basic=1",
    "Lancelot": "burst=3 squishy=2 slip=3 duel=2 invade=1",
    "Helcurt": "burst=3 squishy=2 plock=2 slip=1 invade=1 duel=1",
    "Gusion": "burst=3 squishy=2 slip=2 duel=1 caster=2",
    "Martis": "burst=2 duel=3 invade=2 plock=1 slip=1 tank=1",
    "Leomord": "burst=2 duel=2 sus=1 tank=1 slip=1 basic=1",
    "Hanzo": "burst=2 squishy=2 late=2 duel=1 slip=1",
    "Ling": "burst=3 squishy=3 slip=3 late=2 duel=1 basic=1",
    "Baxia": "tank=3 antiheal=3 shbreak=2 acc=1 invade=2 duel=1",
    "Barats": "tank=3 plock=2 sus=1 duel=2 invade=2",
    "Aulus": "duel=3 late=2 antitank=2 burst=2 tank=1 basic=2",
    "Aamon": "burst=3 squishy=2 stealth=2 slip=2 duel=1 caster=2",
    "Julian": "burst=3 duel=2 plock=2 slip=2 sus=1 caster=2",
    "Fredrinn": "tank=3 sus=2 acc=2 duel=2 invade=1",
    "Joy": "burst=3 squishy=2 slip=3 duel=1 caster=2",
    "Nolan": "burst=3 squishy=2 slip=3 duel=1",
    "Suyou": "burst=2 squishy=1 slip=2 duel=2 sus=1",
    "Roger": "burst=2 duel=2 invade=2 kite=1 sus=1 basic=2",
    "Harley": "burst=3 squishy=2 slip=2 duel=1 caster=3",
    "Yi Sun-Shin": "burst=2 squishy=2 vision=2 kite=1 basic=2",
    "Hirara": "burst=3 squishy=2 slip=3 duel=2 invade=2 plock=1 acc=1",
}

# The mechanic behind a tag, in words, for heroes where it matters.
MECH = {
    ("Minsitthar", "antidash"): ("Ult blocks your dashes", "King's Calling stops dashes and blinks inside its area"),
    ("Khufra", "antidash"): ("Bouncing Ball stops dashes", "Bouncing Ball knocks up anyone who dashes into him"),
    ("Phoveus", "antidash"): ("Ult punishes your dashes", "his ultimate leaps onto heroes who dash near him"),
    ("Silvanna", "antidash"): ("Ult cages you in", "her ultimate cages the target inside an arena"),
    ("Yve", "antidash"): ("Ult grid traps dashers", "her ultimate grid slows and freezes divers"),
    ("Kaja", "plock"): ("Ult suppresses you", "Divine Judgment suppresses and drags you away, even through immunity"),
    ("Franco", "plock"): ("Hook into suppression", "the hook into Bloody Hunt suppression holds you in place, even through immunity"),
    ("Jawhead", "plock"): ("Ult throws you away", "his ultimate grabs and throws you, and you can't dodge it"),
    ("Saber", "plock"): ("Triple Sweep can't be dodged", "Triple Sweep is point-and-click and kills squishy divers"),
    ("Chou", "plock"): ("Kick cancels your combo", "Way of the Dragon kicks you out of your combo"),
    ("Khufra", "plock"): ("Leap stun catches you", "Tyrant's Revenge leaps onto you and stuns"),
    ("Minsitthar", "plock"): ("Spear pulls you in", "his spear pulls you in"),
    ("Eudora", "plock"): ("Point-click stun, then burst", "her point-and-click stun lets her burst you instantly"),
    ("Cyclops", "plock"): ("Ult locks you in place", "his point-and-click ultimate immobilizes you"),
    ("Hylos", "plock"): ("Point-click stun", "his point-and-click stun stops your dive"),
    ("Yin", "plock"): ("Domain traps you 1v1", "Instant Domain pulls you into a 1v1 you can't leave"),
    ("Barats", "plock"): ("Ult grabs you", "his ultimate grabs you and carries you off"),
    ("Aurora", "plock"): ("Freeze stops your dive", "her freeze stops you mid-dive"),
    ("Helcurt", "plock"): ("Silence shuts your skills", "his silence shuts off your skills"),
    ("Natalia", "plock"): ("Silence shuts your skills", "her Smoke Bomb silences you"),
    ("Selena", "plock"): ("Long-range arrow stun", "Abyssal Arrow stuns from long range"),
    ("Kalea", "plock"): ("Ult locks you down", "her single-target ultimate locks you down"),
    ("Julian", "plock"): ("Chained stun and pull", "his chain skills stun and pull"),
    ("Guinevere", "plock"): ("Knock-up combo catches you", "her combo and Violet Requiem knock you airborne again and again"),
    ("Badang", "plock"): ("Knocks you into walls", "his knock-backs stun you against walls"),
    ("Silvanna", "plock"): ("Stun and cage lock you in", "her stun and the Imperial Justice cage lock you in place"),
    ("Paquito", "plock"): ("Combo knocks you up", "his empowered combo knocks you airborne"),
    ("Zilong", "plock"): ("Spear Flip throws you", "Spear Flip throws you behind him, away from your target"),
    ("Arlott", "plock"): ("Dash stun catches you", "his dash stuns and he keeps dashing onto marked targets"),
    ("Minotaur", "peel"): ("Knock-ups guard the carry", "his knock-ups and ultimate guard his carry"),
    ("Marcel", "acc"): ("Golden Hour freezes the area", "Golden Hour stops every unit in a wide area except Marcel"),
    ("Obsidia", "antidash"): ("Ult tether locks your dashes", "her ultimate tethers you and disables your movement skills"),
    ("Gloo", "attach"): ("Ult sticks Gloo to you", "his ultimate attaches Gloo to you for up to 9 s and passes 80% of the damage he takes on to you, except turret damage"),
    ("Hirara", "plock"): ("Spin combo immobilizes you", "her Infernal Torrent combo immobilizes you for 0.8 s"),
    ("Sora", "acc"): ("Torrent pull and stuns", "his Torrent form pulls you in and Stormbind stuns repeatedly"),
    ("Tigreal", "acc"): ("Implosion pulls divers in", "Implosion pulls and stuns everyone nearby"),
    ("Atlas", "acc"): ("Fatal Links drags you in", "Fatal Links drags the whole fight into a stun"),
    ("Akai", "acc"): ("Ult spins you away", "his ultimate spins you away from your target"),
    ("Gatotkaca", "acc"): ("Ult knocks up and taunts", "his ultimate knocks up and taunts the area"),
    ("Minotaur", "acc"): ("Ult knocks the area up", "his ultimate knocks the whole area airborne"),
    ("Johnson", "acc"): ("Car crash stuns you", "his car crashes into you and stuns"),
    ("Grock", "acc"): ("Walls trap you", "his walls trap you"),
    ("Belerick", "acc"): ("Taunt pulls you onto him", "his taunt forces you to hit him"),
    ("Lolita", "acc"): ("Ult stuns the area", "her ultimate stuns the area"),
    ("Fredrinn", "acc"): ("Taunts pull you onto him", "his taunts force you to hit him"),
    ("Estes", "heal"): ("Heals the team non-stop", "he heals his whole team non-stop"),
    ("Floryn", "heal"): ("Global heal", "she heals her team across the map"),
    ("Angela", "heal"): ("Heals and saves", "she heals and her ultimate saves the target you dive"),
    ("Rafaela", "heal"): ("Heals the team", "she heals and speeds up her team"),
    ("Kalea", "heal"): ("Water zones heal", "her water zones heal allies"),
    ("Alucard", "sus"): ("Lifesteal", "his lifesteal outlasts you"),
    ("Uranus", "sus"): ("Regeneration", "his regeneration outlasts damage over time"),
    ("Esmeralda", "sus"): ("Shield and healing", "her shield and healing outlast you"),
    ("Yu Zhong", "sus"): ("Lifesteal", "his lifesteal keeps him alive"),
    ("Ruby", "sus"): ("Lifesteal", "her lifesteal keeps her alive"),
    ("Alice", "sus"): ("Drain", "her ultimate drains health"),
    ("Baxia", "antiheal"): ("Baxia Mark cuts your healing", "Baxia Mark cuts healing and shields"),
    ("Esmeralda", "shbreak"): ("Absorbs your shields", "her passive absorbs your shields"),
    ("Baxia", "shbreak"): ("Baxia Mark cuts shields", "Baxia Mark weakens your shields"),
    ("Diggie", "peel"): ("Ult saves your target", "Time Journey frees allies from control and saves them"),
    ("Angela", "peel"): ("Ult saves your target", "her ultimate attaches to the target you dive and shields it"),
    ("Melissa", "peel"): ("Pushes divers away", "Eyes on You pushes melee heroes away"),
    ("Estes", "peel"): ("Heals your target back", "his healing undoes your burst"),
    ("Kaja", "peel"): ("Drags divers off carry", "he drags divers off his carry"),
    ("Lolita", "peel"): ("Shield guards the carry", "her shield and stun guard the carry"),
    ("Mathilda", "peel"): ("Shields and carries allies", "she shields and carries allies away"),
    ("Floryn", "peel"): ("Heals your target back", "her healing undoes your burst"),
    ("Chip", "peel"): ("Shield and portal escape", "he shields allies and teleports them out"),
    ("Kalea", "peel"): ("Heals your target back", "her healing undoes your burst"),
    ("Faramis", "peel"): ("Ult revives allies", "his ultimate brings dead allies back"),
    ("Khufra", "peel"): ("Stops divers on carry", "he stops divers on his carry"),
    ("Melissa", "kite"): ("Pushes melee away", "Eyes on You pushes melee heroes away"),
    ("Valir", "kite"): ("Pushes you back", "he pushes melee heroes back and stuns them"),
    ("Yve", "kite"): ("Ult grid slows you", "her ultimate grid slows and freezes you"),
    ("Lolita", "projblock"): ("Shield blocks your shots", "her shield blocks projectiles"),
    ("Novaria", "vision"): ("Reveals you across the map", "her skills reveal heroes across the map"),
    ("Selena", "vision"): ("Traps reveal you", "her Abyssal Traps reveal invaders"),
    ("Popol and Kupa", "vision"): ("Traps reveal you", "his traps reveal and catch invaders"),
    ("Zetian", "vision"): ("Marks reveal you", "her marks reveal you"),
    ("Yi Sun-Shin", "vision"): ("Ult reveals the map", "his ultimate reveals every enemy hero"),
    ("Karrie", "antitank"): ("True damage melts tanks", "her true damage melts tanks"),
    ("Masha", "antitank"): ("%HP damage melts tanks", "her %HP damage melts tanks"),
    ("Dyrroth", "antitank"): ("Armor shred melts tanks", "his armor reduction melts tanks"),
    ("Ixia", "antitank"): ("%HP drain melts tanks", "her %HP damage drains tanks"),
    ("Sun", "antitank"): ("Clones shred armor", "his clones shred armor"),
    ("Aulus", "antitank"): ("Late stacks melt tanks", "his stacks melt tanks late"),
    ("Diggie", "cleanse"): ("Ult cleanses your CC", "Time Journey removes your crowd control"),
}

# What each tag means when no hero-specific wording exists.
DEFAULT_MECH = {
    "antidash": ("Stops dash skills", "it stops dash skills"),
    "plock": ("Locks you down instantly", "it locks you down instantly"),
    "acc": ("Area CC catches divers", "its area crowd control catches divers"),
    "heal": ("Heals the team", "it heals its team"),
    "sus": ("Heals itself in fights", "it heals itself through fights"),
    "antiheal": ("Cuts your healing", "it cuts your healing"),
    "shbreak": ("Breaks your shields", "it breaks your shields"),
    "peel": ("Protects the carry", "it protects the carry you dive"),
    "kite": ("Kites you; little gap-close", "slows and range keep melee heroes off"),
    "projblock": ("Blocks your projectiles", "it blocks projectiles"),
    "vision": ("Reveals you", "it reveals stealth"),
    "antitank": ("Shreds tanks", "its true or %HP damage melts tanks"),
    "cleanse": ("Cleanses your CC", "it removes your crowd control"),
    "attach": ("Attaches to you", "its ultimate attaches to you"),
}

JUNGLER_RAW = {
    # dash prec pclick squishy tank sus shield burst antitank gap stealth early ccimm proj clones vision duel cc
    "Balmond":       "dash=1 prec=1 tank=2 sus=2 burst=1 antitank=1 gap=1 early=2 duel=2 cc=1 drain=1 channel=1 melee=1",
    "Saber":         "dash=2 prec=1 pclick=3 squishy=2 burst=3 gap=2 early=1 duel=1 melee=1",
    "Alice":         "dash=2 prec=2 tank=2 sus=3 burst=1 antitank=1 gap=1 duel=2 cc=1 late=1 drain=3 channel=1 melee=1",
    "Alucard":       "dash=2 prec=1 squishy=1 tank=1 sus=3 burst=2 antitank=1 gap=2 early=1 duel=2 melee=1",
    "Karina":        "dash=2 pclick=2 squishy=2 burst=3 antitank=1 gap=2 early=1 duel=2 bladearmor=1 melee=1",
    "Bane":          "prec=2 squishy=1 tank=1 burst=2 early=1 proj=1 kite=1 poke=2 duel=1",
    "Fanny":         "dash=3 prec=3 pclick=1 squishy=3 burst=3 gap=3 early=-1 duel=1 melee=1",
    "Hayabusa":      "dash=3 prec=2 pclick=1 squishy=2 burst=3 gap=3 ccimm=1 duel=2 melee=1",
    "Freya":         "dash=2 prec=1 pclick=1 squishy=1 tank=1 sus=1 shield=2 burst=2 antitank=1 gap=2 early=1 duel=2 melee=1",
    "Natalia":       "dash=1 prec=1 squishy=2 burst=2 gap=2 stealth=3 early=1 duel=1 silence=1 cc=1 melee=1",
    "Sun":           "dash=1 prec=1 pclick=1 squishy=1 tank=1 sus=1 burst=1 antitank=2 gap=1 clones=2 duel=2 melee=1",
    "Alpha":         "dash=2 prec=2 squishy=1 tank=1 sus=2 burst=2 antitank=1 gap=2 early=2 duel=2 melee=1",
    "Yi Sun-Shin":   "dash=1 prec=2 squishy=2 burst=2 antitank=1 gap=1 proj=2 vision=2 kite=1 poke=1 duel=1",
    "Roger":         "dash=2 prec=1 squishy=1 tank=1 sus=1 burst=2 gap=2 early=2 proj=1 kite=1 duel=2",
    "Harley":        "dash=1 prec=2 pclick=2 squishy=2 sus=1 shield=1 burst=3 gap=2 early=1 proj=1 duel=1",
    "Lancelot":      "dash=3 prec=2 squishy=2 burst=3 gap=3 early=1 ccimm=2 duel=1 melee=1",
    "Helcurt":       "dash=2 prec=1 pclick=1 squishy=2 burst=3 gap=2 stealth=1 early=1 duel=1 silence=1 cc=1 melee=1",
    "Gusion":        "dash=3 prec=3 squishy=3 burst=3 gap=3 early=1 proj=1 duel=1",
    "Martis":        "dash=2 prec=1 pclick=2 squishy=1 tank=1 burst=2 antitank=1 gap=2 early=2 ccimm=2 duel=3 melee=1",
    "Leomord":       "dash=2 prec=2 squishy=1 tank=1 sus=1 shield=1 burst=2 antitank=1 gap=2 duel=2 melee=1",
    "Hanzo":         "prec=1 pclick=1 squishy=2 sus=1 burst=2 antitank=1 gap=2 early=-1 duel=1 body=1 melee=1",
    "Ling":          "dash=3 prec=2 squishy=3 burst=3 gap=3 early=-1 ccimm=1 duel=1 melee=1",
    "Dyrroth":       "dash=2 prec=1 squishy=1 tank=1 sus=1 burst=2 antitank=2 gap=2 early=2 duel=3 melee=1",
    "Baxia":         "dash=1 prec=1 tank=3 sus=1 gap=2 early=2 antiheal=3 duel=1 cc=1 melee=1",
    "Popol and Kupa": "prec=1 pclick=1 squishy=2 burst=1 early=1 proj=2 vision=2 kite=2 poke=1 duel=1 cc=3",
    "Barats":        "prec=1 pclick=2 tank=3 sus=1 burst=1 gap=1 early=1 duel=2 cc=2 melee=1",
    "Aulus":         "dash=1 prec=1 squishy=1 tank=1 sus=1 burst=2 antitank=2 gap=1 early=-1 duel=3 late=1 melee=1",
    "Aamon":         "dash=1 prec=1 pclick=2 squishy=2 shield=1 burst=3 gap=2 stealth=2 duel=1 melee=1",
    "Yin":           "dash=1 prec=1 pclick=2 squishy=1 tank=1 sus=1 burst=3 gap=2 early=1 duel=3 isolate=1 melee=1",
    "Julian":        "dash=2 prec=2 pclick=1 squishy=1 tank=1 sus=1 burst=3 gap=2 early=1 duel=2 cc=1 melee=1",
    "Fredrinn":      "dash=1 prec=1 tank=3 sus=2 burst=1 gap=1 early=1 duel=2 cc=2 melee=1",
    "Joy":           "dash=3 prec=2 pclick=1 squishy=2 shield=1 burst=3 gap=3 early=1 ccimm=1 duel=1 melee=1",
    "Nolan":         "dash=3 prec=2 squishy=2 burst=3 gap=3 early=1 duel=1 melee=1",
    "Suyou":         "dash=2 prec=1 pclick=1 squishy=1 tank=1 sus=1 burst=2 gap=2 early=1 duel=2 melee=1",
    "Lukas":         "dash=2 prec=1 tank=1 sus=2 burst=2 antitank=1 gap=2 early=1 duel=2 melee=1",
    # Added in version 2 of the pack.
    "Hirara":        "dash=3 prec=2 squishy=2 burst=3 gap=3 early=2 ccimm=1 duel=2 cc=1 melee=1",
    "Sora":          "dash=2 prec=1 squishy=1 tank=1 burst=2 gap=2 early=1 duel=2 cc=2 melee=1",
    "Akai":          "dash=1 prec=1 tank=3 sus=1 gap=2 early=1 duel=1 cc=3 melee=1",
    "Zilong":        "dash=2 prec=1 pclick=2 squishy=1 tank=1 sus=1 burst=2 gap=2 early=1 duel=2 cc=1 melee=1",
    "Benedetta":     "dash=3 prec=2 squishy=1 tank=1 burst=2 gap=3 early=1 duel=2 ccimm=1 cc=1 melee=1",
    "Paquito":       "dash=2 prec=1 squishy=1 tank=1 sus=1 shield=1 burst=3 gap=2 early=2 duel=3 cc=2 melee=1",
    "Thamuz":        "dash=1 prec=1 tank=2 sus=2 burst=1 antitank=1 gap=2 early=2 duel=3 melee=1",
    "Chou":          "dash=2 prec=2 pclick=2 squishy=1 tank=1 burst=2 gap=2 early=2 duel=2 ccimm=1 cc=3 melee=1",
    "X.Borg":        "dash=1 prec=1 tank=2 sus=1 shield=2 burst=2 antitank=1 gap=1 early=1 duel=2 melee=1",
    "Hilda":         "dash=1 prec=1 tank=2 sus=2 burst=2 gap=2 early=2 duel=3 cc=1 melee=1",
}

# How each jungler wins, and the words for what it relies on (used in the notes and the paper).
JUNGLER_INFO = {
    "Balmond": ("Fast clear and sustained spinning damage; Lethal Counter executes low-health targets with true damage.", "Soul Lock dash", "spin damage", ""),
    "Saber": ("Point-and-click burst: Triple Sweep deletes one squishy target that can't escape.", "Charge dash", "", "Triple Sweep"),
    "Alice": ("Durable mage diver: blinks in with Flowing Blood and drains the area with Blood Ode.", "Flowing Blood blink", "Flowing Blood orb", ""),
    "Alucard": ("Sustained fighter who lives on lifesteal and wins long brawls.", "Groundsplitter leap", "", ""),
    "Karina": ("Burst assassin with true damage; Blade Armor punishes basic attackers and kills reset her ultimate.", "ultimate blink", "", "Corrosion Scythe"),
    "Bane": ("Fast clear, poke and objective control with the shark wave.", "", "Crab Claw Cannon and shark wave", ""),
    "Fanny": ("Flies on cables to burst squishy backliners; blue-buff dependent and the highest skill ceiling.", "cables and dashes", "cable placement", "Cut Throat"),
    "Hayabusa": ("Split-pushing assassin who blinks between shadows and bursts a single target with Shadow Kill.", "shadow blinks", "Phantom Shuriken", "Shadow Kill"),
    "Freya": ("Leaping fighter who stacks Sacred Orbs and fights inside a shield.", "Leap of Faith", "", ""),
    "Natalia": ("Stealth assassin: silences and kills an isolated carry.", "", "", ""),
    "Sun": ("Split-pusher whose clones shred armor and steal life.", "", "", ""),
    "Alpha": ("Early-game fighter with true damage from Beta and a team-wide airborne ultimate.", "Rotary Impact dash and ultimate leap", "Spear of Alpha", ""),
    "Yi Sun-Shin": ("Ranged jungler with global vision from Annihilate; picks off targets from range.", "", "arrows", ""),
    "Roger": ("Early hunter who switches to wolf form to chase and execute low-health targets.", "Wolf Pounce", "Open Fire shotgun", ""),
    "Harley": ("Burst mage assassin who marks a target with Fire Escape and teleports out with the hat.", "Magical Hat teleport", "Poker Trick cards", "Fire Escape mark"),
    "Lancelot": ("Dash assassin with invulnerable frames on Thorned Rose and Phantom Execution.", "Puncture dashes", "Puncture angles", ""),
    "Helcurt": ("Silence assassin: shuts down mages and isolated carries; his ultimate darkens the enemy's vision.", "Shadow Transformation", "", "silence"),
    "Gusion": ("Magic burst assassin: daggers into Shadowblade dashes, reset by Incandescence.", "Shadowblade dashes", "Sword Spike daggers", ""),
    "Martis": ("Early-game duelist: control immunity on Mortal Coil and executes that reset on kills.", "Mortal Coil dash", "", "Decimate"),
    "Leomord": ("Fighter who rides Phantom Steed into the backline and crits low-health targets.", "Decimation Assault and the horse charge", "Momentum charge", ""),
    "Hanzo": ("Farms fast, then roams in demon form while his body waits; deadly late if left alone.", "", "", ""),
    "Ling": ("Wall-walking assassin; Tempest of Blades makes him immune to control while he cleans up.", "wall dashes", "Defiant Sword angles", ""),
    "Dyrroth": ("Early brawler whose penetration and armor shred punish fighters and tanks.", "Burst Step dash and Specter Step charge", "", ""),
    "Baxia": ("Tank jungler: Baxia Mark cuts enemy healing and shields; strong early ganks.", "rolling charge", "", ""),
    "Popol and Kupa": ("Ranged jungler with Kupa as a bodyguard; traps give vision and catch divers.", "", "traps", "Kupa's stun"),
    "Barats": ("Tank-fighter who grows with stacks and grabs one target with his ultimate.", "", "", "ultimate grab"),
    "Aulus": ("Late-game fighter whose axe stacks make him win long fights.", "charge", "", ""),
    "Aamon": ("Stealth magic assassin who bursts one target with Endless Shards.", "", "", "Endless Shards"),
    "Yin": ("Instant Domain pulls one enemy into a 1v1 where Lieyin kills it.", "", "", "Instant Domain"),
    "Julian": ("Combo fighter: skill order changes his burst and crowd control.", "sword dashes", "skill combos", ""),
    "Fredrinn": ("Tank jungler who turns damage taken into health and taunts whole teams.", "Piercing Strike", "", ""),
    "Joy": ("Rhythm assassin: dashes on the beat for shields and burst.", "rhythm dashes", "beat timing", ""),
    "Nolan": ("Dash assassin who opens rifts and slashes through them.", "rift dashes", "rift lines", ""),
    "Suyou": ("Switches between a fast mortal form and a strong immortal form; wins extended duels.", "form dashes", "", ""),
    "Lukas": ("Durable fighter; Flash Step closes the gap and his beast form outlasts duels.", "Flash Step", "", ""),
    "Hirara": ("Combo assassin with only two skills that merge into combos: Infernal Torrent immobilizes, Falling Maple strikes while untargetable.", "Meisen-e dashes", "Kaerazu fan sweeps", ""),
    "Sora": ("Switches between Thunder form for burst and Torrent form for crowd control (pull, stuns, knock-up).", "Windstride leap", "", ""),
    "Akai": ("Tank jungler: Heavy Spin pushes divers away and Thousand Pounds pins a carry to a wall.", "Thousand Pounds leap", "", ""),
    "Zilong": ("Split-push duelist: Spear Flip throws a target to his side and Supreme Warrior speeds up his attacks.", "Spear Strike", "", "Spear Flip"),
    "Benedetta": ("Dashing swordswoman: Elapsed Daytime blocks damage and counter-dashes; Alecto: Final Blow finishes fights.", "dashes", "dash angles", ""),
    "Paquito": ("Punch-combo fighter: every third skill is enhanced for stuns, knock-ups and burst.", "punch dashes", "", ""),
    "Thamuz": ("Sustained burner: his scythes and burning area melt anyone who stays close.", "scythe dash", "scythe throws", ""),
    "Chou": ("Kung-fu fighter: Jeet Kune Do knocks up, Shunpo dodges crowd control and The Way of Dragon kicks a target away.", "Jeet Kune Do dashes", "", "The Way of Dragon"),
    "X.Borg": ("Armored flamethrower: fire armor soaks damage while his flames burn the area.", "", "Fire Missiles", ""),
    "Hilda": ("Bush-fighting bruiser who wins early duels and heals from stacking marks.", "Wild Charge", "", ""),
}

# Enemy heroes that fight at melee range (used by the drain and range rules).
_RANGED_SUPPORTS = {"Estes", "Angela", "Rafaela", "Floryn", "Diggie", "Selena", "Mathilda", "Kalea", "Chip", "Marcel"}
_RANGED_JUNGLE = {"Yi Sun-Shin", "Roger", "Harley"}


def _melee_names():
    names, group = set(), None
    for line in open(__file__, encoding="utf-8"):
        line = line.strip()
        if line.startswith("# ----"):
            group = line.split()[-1]
        elif line.startswith("MECH"):
            break
        elif group and line.startswith('"'):
            name = line.split('"')[1]
            if group in ("roam", "exp", "jungle") and name not in _RANGED_SUPPORTS | _RANGED_JUNGLE:
                names.add(name)
    return names


MELEE = _melee_names()

# Newer heroes whose kits come from guide summaries rather than long play history.
LOW_CONFIDENCE = {"Suyou", "Lukas", "Zetian", "Zhuxin", "Kalea", "Chip", "Nolan", "Cici", "Ixia", "Novaria", "Arlott",
                  "Hirara", "Sora", "Obsidia", "Marcel", "Masha", "Popol and Kupa"}  # last three: 2026 reworks


def parse(raw):
    out = {}
    for name, spec in raw.items():
        tags = {}
        for part in spec.split():
            k, v = part.split("=")
            tags[k] = int(v)
        out[name] = tags
    return out


# ---- Version 2 interactions, added on top of the ratings above.
#  untarget  stealth or untargetable windows that make point-and-click skills miss or wait
#  dive      engages by dashing into your team, so counter-engage punishes it
#  channel   a key skill is a channel or charge that hard crowd control cancels
#  attach    attaches to you (Gloo's ultimate)
ENEMY_EXTRA = {
    "Lancelot": "untarget=2 dive=3", "Hayabusa": "untarget=2 dive=2", "Ling": "untarget=1 dive=3",
    "Benedetta": "untarget=2 dive=3", "Wanwan": "untarget=2", "Kadita": "untarget=1", "Lunox": "untarget=1",
    "Valentina": "untarget=1", "Miya": "untarget=2", "Lesley": "untarget=1", "Natalia": "untarget=3 dive=2",
    "Aamon": "untarget=2 dive=2", "Fanny": "dive=3", "Gusion": "dive=2", "Joy": "dive=3", "Nolan": "dive=3",
    "Hirara": "dive=3 untarget=1", "Masha": "dive=2", "Alpha": "dive=2", "Martis": "dive=2", "Paquito": "dive=3", "Chou": "dive=2",
    "Guinevere": "dive=3 channel=0", "Arlott": "dive=3", "Suyou": "dive=2", "Saber": "dive=2", "Karina": "dive=2",
    "Helcurt": "dive=2", "Julian": "dive=2", "Freya": "dive=2", "Leomord": "dive=2 channel=1",
    "Lapu-Lapu": "dive=2", "Thamuz": "dive=2", "Dyrroth": "dive=2", "Alucard": "dive=2", "Harley": "dive=2",
    "Sora": "dive=2 untarget=1", "Lukas": "dive=2", "Cici": "dive=2", "Yu Zhong": "dive=2", "Khaleed": "dive=2",
    "Silvanna": "dive=2", "Zilong": "dive=2", "Atlas": "dive=2", "Tigreal": "dive=2", "Gatotkaca": "dive=2",
    "Akai": "dive=2", "Johnson": "dive=2 channel=1", "Khufra": "dive=2", "Edith": "dive=2", "Esmeralda": "dive=2",
    "Baxia": "dive=2", "Yin": "dive=1", "Roger": "dive=1", "Balmond": "dive=1", "Barats": "dive=1",
    "Hilda": "dive=1", "Franco": "channel=2", "Gord": "channel=2", "Odette": "channel=3", "Yve": "channel=2",
    "Pharsa": "channel=2", "Alice": "channel=1", "Badang": "channel=2", "Aldous": "channel=1", "Novaria": "channel=1",
    "Gloo": "attach=3",
}

#  interrupt  instant hard crowd control that can cancel a channel or a dash
#  punish     counter-engage that turns an enemy's dash into your team against them
#  aoe        area damage that still hits heroes hiding in stealth or untargetable
JUNGLER_EXTRA = {
    "Saber": "interrupt=3", "Barats": "interrupt=3 punish=1 aoe=1", "Yin": "interrupt=3 aoe=1",
    "Popol and Kupa": "interrupt=3 punish=2 aoe=1", "Fredrinn": "interrupt=2 punish=2 aoe=2",
    "Martis": "interrupt=2 punish=1 aoe=2", "Freya": "interrupt=2 aoe=1", "Alpha": "interrupt=2 punish=1 aoe=2",
    "Baxia": "interrupt=2 punish=1 aoe=1", "Julian": "interrupt=2 aoe=2", "Helcurt": "interrupt=2 aoe=1",
    "Natalia": "interrupt=2", "Alice": "interrupt=1 aoe=3", "Lukas": "interrupt=1 punish=1 aoe=1",
    "Suyou": "interrupt=1 aoe=1", "Joy": "interrupt=1 aoe=1", "Dyrroth": "interrupt=1 aoe=2", "Roger": "interrupt=1",
    "Balmond": "aoe=3", "Bane": "aoe=2", "Aulus": "aoe=1", "Hanzo": "aoe=2", "Lancelot": "aoe=1", "Ling": "aoe=1",
    "Gusion": "aoe=1", "Harley": "aoe=1", "Karina": "aoe=2", "Nolan": "aoe=1", "Leomord": "aoe=1",
    "Yi Sun-Shin": "aoe=1", "Alucard": "aoe=1",
    "Hirara": "interrupt=1 aoe=2", "Sora": "interrupt=2 punish=1 aoe=1", "Akai": "interrupt=3 punish=3 aoe=2",
    "Zilong": "interrupt=2 punish=1", "Benedetta": "interrupt=2 punish=1 aoe=1", "Paquito": "interrupt=2 punish=1 aoe=1",
    "Thamuz": "aoe=3", "Chou": "interrupt=3 punish=2 aoe=1", "X.Borg": "interrupt=1 aoe=3", "Hilda": "interrupt=2 punish=1 aoe=1",
}

# Lord and Turtle: how well each hero takes the last hit, 0-5. Junglers are rated with
# Retribution; everyone else is rated as a steal threat without it.
OBJECTIVE = {
    "Lancelot": (5, "Thorned Rose burst while invulnerable"), "Leomord": (5, "Fully charged Momentum"),
    "Suyou": (5, "Skill burst on demand in either form"), "Ling": (5, "Wall entry, ultimate burst"),
    "Hirara": (5, "Kaerazu hits 3x; Falling Maple untargetable"), "Gusion": (4, "Dagger burst on demand"),
    "Fanny": (4, "Cable in, burst, cable out"), "Hayabusa": (4, "Shadow Kill burst, untargetable"),
    "Karina": (4, "True-damage burst"), "Aamon": (4, "Endless Shards burst"), "Saber": (4, "Triple Sweep burst"),
    "Roger": (4, "Wolf-form burst"), "Nolan": (4, "Rift slashes burst"), "Alpha": (3, "Beta's true-damage strikes"),
    "Yi Sun-Shin": (3, "Ranged burst from outside the pit"), "Julian": (3, "Combo burst"), "Joy": (3, "Rhythm burst"),
    "Harley": (3, "Card and mark burst"), "Helcurt": (3, "Burst after a silence"), "Martis": (3, "Strong early burst"),
    "Dyrroth": (3, "Penetration burst"), "Freya": (3, "Sacred Orb burst"), "Balmond": (3, "Lethal Counter finisher"),
    "Bane": (3, "Shark wave chunks the objective"), "Hanzo": (3, "Demon Feast and demon-form burst"),
    "Aulus": (3, "Heavy hits once stacked"), "Lukas": (3, "Beast-form burst"), "Sora": (3, "Thunder-form burst"),
    "Yin": (3, "Lieyin burst"), "Paquito": (3, "Enhanced punch burst"), "Benedetta": (3, "Dash burst"),
    "Sun": (2, "Clones add steady damage"), "Alucard": (2, "Sustained damage"), "Alice": (2, "Blood Ode drain"),
    "Zilong": (2, "Fast attacks in ultimate"), "Chou": (2, "Kick-combo burst"), "Thamuz": (2, "Burning area"),
    "X.Borg": (2, "Flame burst"), "Hilda": (2, "Duel burst"), "Natalia": (2, "Burst from stealth"),
    "Popol and Kupa": (2, "Kupa's bites"), "Barats": (1, "Slow without stacks"), "Baxia": (1, "Low damage"),
    "Fredrinn": (1, "Low damage"), "Akai": (1, "Low damage"),
    # steal threats without Retribution
    "Moskov": (2, "Long spear across the pit"), "Granger": (2, "Ultimate burst"), "Beatrix": (2, "Ultimate burst"),
    "Xavier": (2, "Long beam over walls"), "Novaria": (2, "Charged shot over walls"), "Cecilion": (2, "Long-range meteors"),
    "Eudora": (2, "Ultimate burst"), "Aurora": (2, "Ultimate burst"), "Kagura": (2, "Umbrella burst"),
    "Aldous": (2, "Soul Steal hit"), "Lesley": (1, ""), "Karrie": (1, ""), "Claude": (1, ""), "Brody": (1, ""),
    "Natan": (1, ""), "Layla": (1, ""), "Irithel": (1, ""), "Clint": (1, ""), "Bruno": (1, ""), "Miya": (1, ""),
    "Kimmy": (1, ""), "Harith": (1, ""), "Melissa": (1, ""), "Ixia": (1, ""), "Obsidia": (1, ""), "Vale": (1, ""),
    "Lylia": (1, ""), "Pharsa": (1, ""), "Gord": (1, ""), "Cyclops": (1, ""), "Chang'e": (1, ""), "Zhask": (1, ""),
    "Kadita": (1, ""), "Valentina": (1, ""), "Yve": (1, ""), "Odette": (1, ""), "Zhuxin": (1, ""), "Zetian": (1, ""),
    "Lunox": (1, ""), "Vexana": (1, ""), "Selena": (1, ""), "Valir": (1, ""), "Lapu-Lapu": (1, ""), "Argus": (1, ""),
    "Terizla": (1, ""), "Silvanna": (1, ""), "Yu Zhong": (1, ""), "Khaleed": (1, ""), "Masha": (1, ""),
    "Phoveus": (1, ""), "Badang": (1, ""), "Guinevere": (1, ""), "Cici": (1, ""), "Arlott": (1, ""),
}

# Heroes whose main damage is magic (team composition: an all-physical team is easy to itemize against).
MAGIC = {
    "Alice", "Gusion", "Harley", "Aamon", "Julian", "Karina", "Bane", "Vexana", "Nana", "Eudora", "Gord", "Kagura",
    "Cyclops", "Aurora", "Odette", "Zhask", "Pharsa", "Valir", "Chang'e", "Selena", "Vale", "Lunox", "Kimmy",
    "Harith", "Kadita", "Faramis", "Lylia", "Cecilion", "Luo Yi", "Valentina", "Xavier", "Novaria", "Zhuxin",
    "Zetian", "Yve", "Esmeralda", "Johnson", "Hylos", "Kaja", "Carmilla", "Mathilda", "Estes", "Angela", "Floryn",
    "Rafaela", "Diggie", "Chip", "Kalea", "Uranus",
}

ENEMY = parse(ENEMY_RAW)
JUNGLER = parse(JUNGLER_RAW)
for _table, _extra in ((ENEMY, ENEMY_EXTRA), (JUNGLER, JUNGLER_EXTRA)):
    for _name, _spec in _extra.items():
        _table[_name].update(parse({_name: _spec})[_name])
