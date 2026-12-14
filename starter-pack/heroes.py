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
    "Edith": "acc=2 tank=3 burst=1 peel=1 duel=2",
    "Floryn": "heal=3 peel=2 squishy=3 acc=1 caster=1",
    "Chip": "peel=2 tank=2 acc=1 slip=1",
    "Kalea": "heal=2 plock=2 peel=2 tank=1",
    "Lolita": "projblock=3 acc=2 plock=1 tank=2 peel=2",
    "Hilda": "tank=2 sus=2 duel=3 burst=2 invade=1",
    "Diggie": "peel=3 cleanse=3 squishy=2 plock=1 caster=1",
    # ---- gold
    "Miya": "squishy=3 burst=2 kite=1 basic=3 late=2 slip=1",
    "Bruno": "squishy=2 burst=2 basic=3 kite=1 late=1",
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
    "Popol and Kupa": "squishy=2 burst=1 vision=2 plock=2 kite=1 peel=1 basic=2 invade=1",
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
    "Masha": "tank=2 sus=2 antitank=2 duel=3 late=1 basic=2",
    "Silvanna": "plock=2 acc=1 antidash=1 burst=2 duel=2 slip=1 caster=1",
    "Yu Zhong": "sus=3 tank=2 duel=3 burst=2 acc=1 slip=1 basic=1",
    "Benedetta": "slip=3 burst=2 plock=1 duel=2 invade=1 basic=1",
    "Paquito": "burst=2 plock=2 duel=3 slip=2 invade=1",
    "Phoveus": "antidash=3 burst=2 tank=2 duel=2 sus=1",
    "Yin": "plock=3 burst=2 duel=3 invade=1 tank=1",
    "Arlott": "slip=2 plock=2 sus=2 duel=3 burst=2",
    "Cici": "slip=2 sus=2 duel=2 burst=1 acc=1 basic=2",
    "Lukas": "tank=2 sus=2 duel=3 burst=2 plock=1",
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
}

# Enemy heroes that fight at melee range (used by the drain and range rules).
_RANGED_SUPPORTS = {"Estes", "Angela", "Rafaela", "Floryn", "Diggie", "Selena", "Mathilda", "Kalea", "Chip"}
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
LOW_CONFIDENCE = {"Suyou", "Lukas", "Zetian", "Zhuxin", "Kalea", "Chip", "Nolan", "Cici", "Ixia", "Novaria", "Arlott"}


def parse(raw):
    out = {}
    for name, spec in raw.items():
        tags = {}
        for part in spec.split():
            k, v = part.split("=")
            tags[k] = int(v)
        out[name] = tags
    return out


ENEMY = parse(ENEMY_RAW)
JUNGLER = parse(JUNGLER_RAW)
