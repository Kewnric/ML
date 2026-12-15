/* JunglerOS in-game overlay: the floating panel shown over Mobile Legends.
 *
 * Globals from shared.js (sliced out of ../../index.html at build time):
 *   Icon, Icons, HERO_ROLES, RAW_HERO_DATA, TIERS, TIER_WEIGHTS, TIER_COLORS, ALL_HEROES,
 *   withAddedJunglers, loadHeroProfiles, teamNeeds, teamBonus, NEED_TEXT, objectiveRanking
 * and window.JOSVision from vision.js (recognises heroes by their picture).
 *
 * The Android side (OverlayService.kt) exposes `window.Overlay` and sends screen images
 * to `window.JOS.onFrame`. Matchup data is read from the same localStorage the main app
 * writes, so edits in the app show up here.
 */
const { useState, useEffect, useMemo, useRef } = React;
const V = window.JOSVision;

// ------------------------------------------------------------------ native bridge
const native = (fn, ...args) => {
    const b = window.Overlay;
    try {
        if (b && typeof b[fn] === 'function') return b[fn](...args);
    } catch (e) {
        console.warn('bridge', fn, e);
    }
    return undefined;
};

const bus = new EventTarget();
let lastCaptureState = { available: false, reason: 'starting' };
const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));
window.JOS = {
    onFrame: (d) => emit('frame', d),
    onCaptureState: (d) => { lastCaptureState = d || { available: false }; emit('capture', lastCaptureState); },
    onShown: () => emit('shown'),
    onKeyboardClosed: () => { if (document.activeElement) document.activeElement.blur(); },
};
function useBus(name, handler) {
    const ref = useRef(handler);
    ref.current = handler;
    useEffect(() => {
        const h = (e) => ref.current(e.detail);
        bus.addEventListener(name, h);
        return () => bus.removeEventListener(name, h);
    }, [name]);
}

// ------------------------------------------------------------------ icons not in the main app
const XIcons = {
    Scan: (p) => <Icon {...p} path={<><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" x2="17" y1="12" y2="12"/></>} />,
    Settings: (p) => <Icon {...p} path={<><circle cx="12" cy="12" r="3"/><path d="M12 1v3M12 20v3M4.22 4.22l2.12 2.12M17.66 17.66l2.12 2.12M1 12h3M20 12h3M4.22 19.78l2.12-2.12M17.66 6.34l2.12-2.12"/></>} />,
    Back: (p) => <Icon {...p} path={<path d="m15 18-6-6 6-6"/>} />,
    Camera: (p) => <Icon {...p} path={<><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></>} />,
    External: (p) => <Icon {...p} path={<><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></>} />,
    Power: (p) => <Icon {...p} path={<><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></>} />,
    X: (p) => <Icon {...p} path={<><path d="M18 6 6 18"/><path d="m6 6 12 12"/></>} />,
};

// ------------------------------------------------------------------ storage
const KEYS = {
    matchup: 'moba_matchup_data_v1',
    junglers: 'moba_jungler_list_v1',
    images: 'moba_custom_images_v1',
    settings: 'jos_overlay_settings_v2',
};
const readJSON = (key, fallback) => {
    try {
        const v = localStorage.getItem(key);
        return v ? JSON.parse(v) : fallback;
    } catch (e) {
        return fallback;
    }
};
const loadData = () => {
    const list = withAddedJunglers(readJSON(KEYS.junglers, null));
    return {
        matchupData: readJSON(KEYS.matchup, {}) || {},
        junglerList: Array.isArray(list) && list.length ? list : RAW_HERO_DATA[HERO_ROLES.JUNGLE],
        customImages: readJSON(KEYS.images, {}) || {},
    };
};
const loadSettings = () => {
    const s = readJSON(KEYS.settings, {}) || {};
    return {
        autoScan: s.autoScan !== false,
        autoLearn: s.autoLearn !== false,
        layout: { ...V.DEFAULT_LAYOUT, ...(s.layout || {}) },
        landmark: s.landmark || V.DEFAULT_LANDMARK,
    };
};

const ZONES = ['enemy', 'ban', 'ally'];
const ZONE_META = {
    enemy: { label: 'Enemy picks', short: 'Enemy', cap: 5, text: 'text-red-400', border: 'border-red-500', fill: 'bg-red-500/15', btn: 'bg-red-600' },
    ban: { label: 'Bans', short: 'Ban', cap: 10, text: 'text-amber-300', border: 'border-amber-400', fill: 'bg-amber-400/15', btn: 'bg-amber-600' },
    ally: { label: 'Your team', short: 'Ally', cap: 5, text: 'text-cyan-300', border: 'border-cyan-400', fill: 'bg-cyan-400/15', btn: 'bg-cyan-600' },
};
const GROUP_META = {
    pickE: { label: 'Enemy picks', short: 'Enemy picks', border: 'border-red-500', text: 'text-red-400' },
    banA: { label: 'Your bans', short: 'Your bans', border: 'border-sky-400', text: 'text-sky-300' },
    banE: { label: 'Enemy bans', short: 'Enemy bans', border: 'border-amber-400', text: 'text-amber-300' },
    pickA: { label: 'Your team', short: 'Your team', border: 'border-cyan-400', text: 'text-cyan-300' },
};

const ACTIVE_MS = 700; // while the draft screen is showing
const IDLE_MS = 2000; // otherwise (the app also pauses screen mirroring between these scans)
const VISIBLE_HOLD_MS = 15000;
const emptyManual = () => ({ enemy: [], ban: [], ally: [] });
const isHero = (label) => !!label && label !== V.EMPTY && label !== V.UNKNOWN;

const normKey = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

// ------------------------------------------------------------------ recommendations
// Same scoring as the Draft Lab: sum of tier weights vs each enemy, unknown matchup = B,
// plus points for covering what your team lacks (hero-profiles.json, when it has loaded).
const recommend = (draft, data, profiles = null) => {
    const enemies = draft.enemy.map((e) => e.name);
    const team = teamNeeds(draft.ally.map((a) => a.name), profiles);
    const takenBy = {};
    ZONES.forEach((z) => draft[z].forEach((e) => { takenBy[e.name] = takenBy[e.name] || z; }));
    const pool = data.junglerList.filter((n) => !takenBy[n]);
    const unavailable = data.junglerList.filter((n) => takenBy[n]).map((n) => ({ name: n, zone: takenBy[n] }));
    const blind = enemies.length === 0;
    const rows = pool.map((name) => {
        const mu = data.matchupData[name] || {};
        const fit = teamBonus(name, team, profiles);
        const meta = metaTier(name);
        if (!blind) {
            let score = 0;
            let known = 0;
            const vs = enemies.map((en) => {
                const m = mu[en];
                if (m) known++;
                const tier = m && TIER_WEIGHTS[m.tier] ? m.tier : 'B';
                score += TIER_WEIGHTS[tier];
                return { enemy: en, tier, known: !!m, note: m && m.quickNote, comment: m && m.comment };
            });
            return { name, score: score + fit.bonus + META_BONUS[meta], base: score, bonus: fit.bonus, meta, metaBonus: META_BONUS[meta], fills: fit.fills, known, vs, conf: Math.min(99, 50 + known * 5) };
        }
        // Blind pick: the current meta first, then the average tier across every ranked matchup
        // (team fit scaled to that average).
        const ranked = Object.values(mu).filter((m) => TIER_WEIGHTS[m.tier]);
        const avg = ranked.length ? ranked.reduce((acc, m) => acc + TIER_WEIGHTS[m.tier], 0) / ranked.length : 0;
        return { name, score: Math.round((avg + fit.bonus / 5 + META_BLIND[meta]) * 10) / 10, bonus: fit.bonus, meta, fills: fit.fills, known: ranked.length, vs: [], conf: null };
    });
    rows.sort((a, b) => b.score - a.score || b.known - a.known || a.name.localeCompare(b.name));
    return { rows, blind, unavailable, enemies, team, objectives: objectiveRanking(rows, enemies, profiles) };
};

const badgeText = (recs, draft, unknownEnemies, hasData, loading) => {
    const any = ZONES.some((z) => draft[z].length) || unknownEnemies > 0;
    if (!any) return '';
    if (!hasData && loading) return '';
    if (!hasData) return 'No matchups yet';
    if (!recs.rows.length) return '';
    const [a, b] = recs.rows;
    return recs.blind ? `${a.name} · meta pick` : b ? `${a.name} ${a.score} · ${b.name} ${b.score}` : `${a.name} ${a.score}`;
};

// ------------------------------------------------------------------ small UI pieces
const ROLE_STYLE = {
    [HERO_ROLES.ROAM]: 'from-sky-700 to-sky-950',
    [HERO_ROLES.GOLD]: 'from-amber-600 to-amber-950',
    [HERO_ROLES.EXP]: 'from-orange-700 to-orange-950',
    [HERO_ROLES.MID]: 'from-violet-700 to-violet-950',
    [HERO_ROLES.JUNGLE]: 'from-emerald-700 to-emerald-950',
};
const heroRole = (name) => (ALL_HEROES.find((h) => h.name === name) || {}).role;
const initials = (name) => {
    const parts = name.split(/\s+/).filter(Boolean);
    return parts.length > 1 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : name.substring(0, 2);
};

// images[name] is a list of pictures to try in order: your own, the wiki icon, one learned from the screen.
const picsFor = (images, name) => {
    const v = images && images[name];
    return Array.isArray(v) ? v : v ? [v] : [];
};

function Avatar({ name, size = 32, images, dim = false, round = false, className = '' }) {
    const pics = picsFor(images, name);
    const key = pics.join('|');
    const [failed, setFailed] = useState(0);
    useEffect(() => setFailed(0), [name, key]);
    const src = pics[failed];
    return (
        <div
            className={`relative shrink-0 ${round ? 'rounded-full' : 'rounded-lg'} overflow-hidden bg-gradient-to-br ${ROLE_STYLE[heroRole(name)] || 'from-slate-600 to-slate-800'} flex items-center justify-center font-bold text-white border border-white/10 ${dim ? 'opacity-50 grayscale' : ''} ${className}`}
            style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)) }}
        >
            {src ? <img src={src} alt={name} referrerPolicy="no-referrer" draggable={false} className="w-full h-full object-cover" onError={() => setFailed((n) => n + 1)} /> : <span>{initials(name)}</span>}
        </div>
    );
}

// How strong a jungler is in the current patch (JUNGLE_META in index.html).
const MetaChip = ({ tier }) => (tier ? (
    <span className={`shrink-0 text-[8px] font-bold px-1 rounded border ${tier === 'S' ? 'border-cyan-400/60 text-cyan-300' : tier === 'C' ? 'border-red-400/50 text-red-300' : 'border-white/20 text-gray-400'}`}>Meta {tier}</span>
) : null);

const TierChip = ({ tier, faded }) => (
    <span className={`text-[9px] font-black px-1 rounded ${TIER_COLORS[tier] || 'bg-gray-500'} text-white ${faded ? 'opacity-50' : ''}`}>{tier}</span>
);

const IconBtn = ({ onClick, title, active, children }) => (
    <button
        onClick={onClick}
        title={title}
        className={`h-7 min-w-[28px] px-1.5 rounded-md flex items-center justify-center gap-1 border transition-colors ${active ? 'bg-cyan-600/30 border-cyan-500 text-cyan-300' : 'bg-slate-800 border-white/10 text-gray-300 active:bg-slate-700'}`}
    >
        {children}
    </button>
);

const Toggle = ({ on, onChange, label, hint }) => (
    <button onClick={() => onChange(!on)} className="w-full flex items-center gap-2 text-left py-1">
        <span className={`w-8 h-4 rounded-full relative shrink-0 transition-colors ${on ? 'bg-cyan-500' : 'bg-slate-600'}`}>
            <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${on ? 'left-4' : 'left-0.5'}`} />
        </span>
        <span className="flex-1">
            <span className="block text-[11px] text-white">{label}</span>
            {hint && <span className="block text-[9px] text-gray-500 leading-tight">{hint}</span>}
        </span>
    </button>
);

const BackBtn = ({ onClick }) => (
    <button onClick={onClick} className="flex items-center gap-1 text-[10px] text-cyan-400 uppercase font-bold"><XIcons.Back size={12} /> Back</button>
);

/** One recognised slot on the draft screen, showing the picture actually on screen. */
function SlotTile({ slot, size, round, images, onTap, showName = true, quiet = false }) {
    if (!slot) return null;
    const hero = isHero(slot.label) ? slot.label : null;
    const unknown = slot.label === V.UNKNOWN;
    const pic = slot.thumb || (hero && picsFor(images, hero)[0]);
    const ring = hero || unknown ? 'border-white/30' : 'border-white/10';
    return (
        <button onClick={onTap} className="flex flex-col items-center min-w-0 active:opacity-70">
            <div className={`relative overflow-hidden ${round ? 'rounded-full' : 'rounded-lg'} border-2 ${ring} bg-slate-800/80 flex items-center justify-center ${slot.covered ? 'opacity-40' : ''}`} style={{ width: size, height: size }}>
                {(hero || unknown) && pic ? <img src={pic} alt="" referrerPolicy="no-referrer" draggable={false} className="w-full h-full object-cover" />
                    : hero ? <span className="text-white font-bold" style={{ fontSize: size * 0.34 }}>{initials(hero)}</span>
                        : <span className="text-white/15" style={{ fontSize: size * 0.4 }}>{unknown ? '' : '·'}</span>}
                {unknown && <span className={`absolute inset-0 flex items-center justify-center font-black ${quiet ? 'text-white/70 bg-black/30' : 'text-white/80 bg-black/35'}`} style={{ fontSize: size * 0.42 }}>?</span>}
            </div>
            {showName && (
                <span className={`text-[9px] mt-0.5 truncate w-full text-center ${hero ? 'text-white' : unknown ? 'text-gray-400' : 'text-gray-600'}`} style={{ maxWidth: size + 10 }}>
                    {hero || (unknown ? '?' : slot.covered ? 'hidden' : 'empty')}
                </span>
            )}
        </button>
    );
}

const ManualChips = ({ names, zone, images, onRemove }) => names.length > 0 && (
    <div className="flex flex-wrap gap-1 mt-1">
        {names.map((n) => (
            <button key={n} onClick={() => onRemove(zone, n)} className="flex items-center gap-1 rounded-md pl-0.5 pr-1 py-0.5 border border-white/15 bg-slate-800 active:bg-slate-700">
                <Avatar name={n} size={16} images={images} />
                <span className="text-[10px] text-white">{n}</span>
                <XIcons.X size={9} className="text-gray-500" />
            </button>
        ))}
    </div>
);

// ------------------------------------------------------------------ Lord & Turtle
const Pips = ({ n }) => (
    <span className="flex gap-px">{[1, 2, 3, 4, 5].map((i) => <span key={i} className={`w-1.5 h-1.5 rounded-sm ${i <= n ? 'bg-amber-400' : 'bg-white/15'}`} />)}</span>
);

/** Who secures Lord and Turtle better: your top 5 picks against the enemy's best securer. */
function ObjectiveBlock({ obj, images, onDetail }) {
    if (!obj || !obj.list.length) return null;
    const first = obj.first;
    const alts = [obj.swap, obj.reach].filter(Boolean);
    return (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-1.5">
            <div className="flex items-center justify-between">
                <span className="text-[9px] font-bold uppercase tracking-widest text-amber-300 flex items-center gap-1"><Icons.Crown size={10} /> Lord &amp; Turtle</span>
                {obj.threat && <span className="text-[9px] text-red-300 flex items-center gap-1">Theirs: {obj.threat.name} <Pips n={obj.threat.secure} /></span>}
            </div>
            <div className="mt-1 space-y-0.5">
                {obj.list.map((o) => (
                    <button key={o.name} onClick={() => onDetail(o.name)} className={`w-full flex items-center gap-1 rounded px-1 py-0.5 text-left active:bg-slate-700 ${obj.swap && obj.swap.name === o.name ? 'bg-amber-500/15' : ''}`}>
                        <span className="text-[9px] font-mono text-gray-500 w-4">{o.rank}.</span>
                        <Avatar name={o.name} size={16} images={images} />
                        <span className="text-[10px] text-white w-16 truncate">{o.name}</span>
                        <Pips n={o.secure} />
                        <span className="flex-1 text-[9px] text-gray-400 truncate">{o.how}</span>
                        {o.edge != null && <span className={`text-[9px] font-bold ${o.edge > 0 ? 'text-emerald-300' : o.edge < 0 ? 'text-red-300' : 'text-gray-400'}`}>{o.edge > 0 ? `+${o.edge}` : o.edge}</span>}
                    </button>
                ))}
            </div>
            {alts.map((alt) => (
                <button key={alt.name} onClick={() => onDetail(alt.name)} className="w-full text-left text-[10px] text-amber-200 mt-1 leading-snug">
                    <b>{alt.name}</b> (#{alt.rank}, {alt.secure}/5) secures objectives better than {first.name}{obj.threat ? (alt.secure > obj.threat.secure ? ` and beats ${obj.threat.name}` : ` and matches ${obj.threat.name}`) : ''}. Worth the swap if Lord fights decide the game.
                </button>
            ))}
            {obj.outclassed && (
                <div className="text-[10px] text-red-200 mt-1 leading-snug">No close pick out-secures {obj.threat.name}. Ward the pit, save CC for their Retribution and trade objectives elsewhere.</div>
            )}
        </div>
    );
}

// ------------------------------------------------------------------ main view
function MainView({ draft, recs, data, images, hasData, loading, slots, capture, scan, unknownEnemies, onSlot, onAdd, onRemoveManual, onDetail, onReset }) {
    const top = recs.rows[0];
    const alts = recs.rows.slice(1, 9);
    const g = (name) => slots.filter((s) => s.group === name);
    const reading = capture.available;
    const header = !recs.blind ? 'Pick this jungler' : 'Best pick in this patch';
    return (
        <div className="p-2 space-y-2 animate-fadeIn">
            {!hasData && loading ? (
                <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-2 text-[11px] font-bold text-cyan-200">Loading the starter pack…</div>
            ) : !hasData ? (
                <div className="rounded-xl border border-yellow-400/40 bg-yellow-400/10 p-2">
                    <div className="text-[12px] font-black text-yellow-200 leading-tight">No matchups in the app yet</div>
                    <div className="text-[10px] text-yellow-100/80 leading-snug mt-0.5">
                        Picks are ranked from your matchup list. Open the app and tap <b>Data Hub → Load Starter Pack</b>, restore your backup, or rank matchups in <b>Database</b>.
                    </div>
                    <button onClick={() => native('openApp')} className="mt-1.5 w-full py-1 rounded-md bg-yellow-500/80 text-slate-900 text-[10px] font-bold uppercase">Open the app</button>
                </div>
            ) : top ? (
                <button onClick={() => onDetail(top.name)} className="w-full text-left rounded-xl border border-cyan-500/40 bg-gradient-to-br from-cyan-500/15 to-transparent p-2">
                    <div className="flex items-center gap-2">
                        <Avatar name={top.name} size={42} images={images} />
                        <div className="flex-1 min-w-0">
                            <div className="text-[9px] uppercase tracking-widest text-cyan-400 flex items-center gap-1">
                                <Icons.Crown size={10} /> {header}
                            </div>
                            <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-lg font-black text-white leading-tight truncate">{top.name}</span>
                                <MetaChip tier={top.meta} />
                            </div>
                        </div>
                        <div className="text-right">
                            <div className="text-[8px] text-gray-400 uppercase">{recs.blind ? 'Rating' : 'Score'}</div>
                            <div className="font-mono font-bold text-cyan-400 text-base leading-none">{top.score}</div>
                            {top.conf != null && <div className="text-[8px] text-green-400 mt-0.5">{top.conf}% conf</div>}
                        </div>
                    </div>
                    {top.vs.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                            {top.vs.map((v) => (
                                <span key={v.enemy} className="flex items-center gap-1 bg-black/30 rounded px-1 py-0.5 text-[9px] text-gray-300">
                                    vs {v.enemy} <TierChip tier={v.tier} faded={!v.known} />
                                </span>
                            ))}
                        </div>
                    )}
                    {top.vs.filter((v) => v.note).map((v) => (
                        <div key={`n${v.enemy}`} className="text-[10px] text-yellow-300 italic mt-1 leading-tight">vs {v.enemy}: &ldquo;{v.note}&rdquo;</div>
                    ))}
                    {top.fills && top.fills.length > 0 && (
                        <div className="text-[10px] text-amber-300 mt-1 leading-tight">Team fit +{top.bonus}: brings {top.fills.join(', ')}</div>
                    )}
                    {recs.blind && <div className="text-[9px] text-gray-500 mt-1 leading-tight">No enemy picks known yet: ranked by the patch {JUNGLE_META.patch} meta, then matchups against every hero.</div>}
                </button>
            ) : (
                <div className="rounded-xl border border-white/10 p-3 text-center text-gray-500 text-[10px]">Every jungler in your roster is banned or picked.</div>
            )}

            {hasData && alts.length > 0 && (
                <div className="flex flex-wrap gap-1">
                    {alts.map((r, i) => (
                        <button key={r.name} onClick={() => onDetail(r.name)} className="flex items-center gap-1 rounded-md bg-slate-800/80 border border-white/5 pl-0.5 pr-1.5 py-0.5 active:bg-slate-700">
                            <Avatar name={r.name} size={18} images={images} />
                            <span className="text-[10px] text-white">{i + 2}. {r.name}</span>
                            {r.meta === 'S' && <span className="text-[8px] font-bold text-cyan-300">S</span>}
                            <span className="font-mono text-[10px] text-cyan-400">{r.score}</span>
                        </button>
                    ))}
                </div>
            )}

            <div>
                <div className="flex items-center justify-between mb-1">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-red-400">
                        Enemy picks
                    </span>
                    <button onClick={() => onAdd('enemy')} className="text-[9px] uppercase font-bold text-gray-400 active:text-white flex items-center gap-0.5"><Icons.Plus size={10} /> Add</button>
                </div>
                {reading ? (
                    <div className="grid grid-cols-5 gap-1">
                        {g('pickE').map((s) => <SlotTile key={s.id} slot={s} size={50} images={images} onTap={() => onSlot(s)} />)}
                    </div>
                ) : (
                    <div className="text-[10px] text-gray-500">Screen reading is off. Use <b>Add</b>, or turn it on in ⚙.</div>
                )}
                <ManualChips names={draft.manual.enemy} zone="enemy" images={images} onRemove={onRemoveManual} />
            </div>

            <div>
                <div className="flex items-center justify-between mb-1">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-amber-300">Bans</span>
                    <button onClick={() => onAdd('ban')} className="text-[9px] uppercase font-bold text-gray-400 active:text-white flex items-center gap-0.5"><Icons.Plus size={10} /> Add</button>
                </div>
                {reading && (
                    <div className="flex items-start justify-between gap-1">
                        <div className="flex gap-0.5">{g('banA').map((s) => <SlotTile key={s.id} slot={s} size={28} round images={images} onTap={() => onSlot(s)} showName={false} quiet />)}</div>
                        <div className="flex gap-0.5">{g('banE').map((s) => <SlotTile key={s.id} slot={s} size={28} round images={images} onTap={() => onSlot(s)} showName={false} quiet />)}</div>
                    </div>
                )}
                {draft.ban.length > 0 && <div className="text-[10px] text-gray-400 mt-1 leading-snug">{draft.ban.map((b) => b.name).join(', ')}</div>}
                <ManualChips names={draft.manual.ban} zone="ban" images={images} onRemove={onRemoveManual} />
            </div>

            <div>
                <div className="flex items-center justify-between mb-1">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-cyan-300">Your team</span>
                    <button onClick={() => onAdd('ally')} className="text-[9px] uppercase font-bold text-gray-400 active:text-white flex items-center gap-0.5"><Icons.Plus size={10} /> Add</button>
                </div>
                {reading && (
                    <div className="grid grid-cols-5 gap-1">
                        {g('pickA').map((s) => <SlotTile key={s.id} slot={s} size={30} images={images} onTap={() => onSlot(s)} quiet />)}
                    </div>
                )}
                <ManualChips names={draft.manual.ally} zone="ally" images={images} onRemove={onRemoveManual} />
            </div>

            {recs.team && (
                <div className="text-[10px] text-amber-300 leading-snug">Your team lacks {recs.team.needs.map((n) => NEED_TEXT[n]).join(' and ')}, so picks that bring it score higher.</div>
            )}

            {hasData && <ObjectiveBlock obj={recs.objectives} images={images} onDetail={onDetail} />}

            {recs.unavailable.length > 0 && (
                <div className="text-[9px] text-gray-500 leading-snug">
                    Skipped (taken): {recs.unavailable.map((u) => u.name).join(', ')}
                </div>
            )}

            <div className="flex gap-1 pt-1">
                <button onClick={onReset} className="flex-1 py-1.5 rounded-lg bg-slate-800 border border-white/10 text-[10px] font-bold uppercase text-gray-300 flex items-center justify-center gap-1 active:bg-slate-700">
                    <Icons.RotateCcw size={11} /> Clear
                </button>
                <button onClick={() => native('openApp')} className="flex-1 py-1.5 rounded-lg bg-slate-800 border border-white/10 text-[10px] font-bold uppercase text-gray-300 flex items-center justify-center gap-1 active:bg-slate-700">
                    <XIcons.External size={11} /> Open app
                </button>
            </div>
            <div className="text-[9px] text-gray-600 text-center">
                {!reading ? 'Manual mode' : !scan ? 'Starting…' : scan.visible ? `Reading the draft · ${scan.ms} ms` : 'Waiting for the draft screen'}
            </div>
        </div>
    );
}

// ------------------------------------------------------------------ hero picker (shared by Add and Teach)
function HeroGrid({ data, images, onPick, marks = {}, dim = null, autoFocus = false }) {
    const [query, setQuery] = useState('');
    const [role, setRole] = useState('All');
    let heroes = ALL_HEROES.filter((h) => h.name !== 'Unpicked');
    data.junglerList.forEach((n) => { if (!heroes.find((h) => h.name === n)) heroes.push({ name: n, role: HERO_ROLES.JUNGLE }); });
    if (role !== 'All') heroes = heroes.filter((h) => h.role === role || (role === HERO_ROLES.JUNGLE && data.junglerList.includes(h.name)));
    if (query) heroes = heroes.filter((h) => normKey(h.name).includes(normKey(query)));
    heroes = [...heroes].sort((a, b) => (dim ? (dim.has(a.name) ? 1 : 0) - (dim.has(b.name) ? 1 : 0) : 0) || a.name.localeCompare(b.name));
    return (
        <>
            <div className="px-2 pb-1.5 space-y-1.5">
                <div className="relative">
                    <Icons.Search size={12} className="absolute left-2 top-2 text-gray-500" />
                    <input
                        value={query}
                        autoFocus={autoFocus}
                        onChange={(e) => setQuery(e.target.value)}
                        onFocus={() => native('setKeyboard', true)}
                        onBlur={() => native('setKeyboard', false)}
                        placeholder="Search hero…"
                        className="w-full bg-slate-800 rounded-md pl-7 pr-2 py-1.5 text-[11px] text-white border border-white/10 focus:outline-none focus:border-cyan-500"
                    />
                </div>
                <div className="flex gap-1 overflow-x-auto scrollbar-hide">
                    {['All', ...Object.values(HERO_ROLES)].map((r) => (
                        <button key={r} onClick={() => setRole(r)} className={`shrink-0 text-[9px] px-2 py-0.5 rounded border ${role === r ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300' : 'border-white/10 text-gray-500'}`}>
                            {r === 'All' ? 'ALL' : r.split(' ')[0]}
                        </button>
                    ))}
                </div>
            </div>
            <div className="px-2 pb-2 grid grid-cols-5 gap-1 content-start">
                {heroes.map((h) => {
                    const mark = marks[h.name];
                    const faded = dim && dim.has(h.name);
                    return (
                        <button key={h.name} onClick={() => onPick(h.name)} className={`flex flex-col items-center rounded-lg py-1 border ${mark ? `${mark.border} ${mark.fill}` : 'border-transparent active:bg-slate-700'} ${faded ? 'opacity-35' : ''}`}>
                            <Avatar name={h.name} size={36} images={images} />
                            <span className="text-[9px] text-gray-300 mt-0.5 truncate w-full text-center px-0.5">{h.name}</span>
                            {mark && <span className={`text-[7px] uppercase font-bold ${mark.text}`}>{mark.label}</span>}
                        </button>
                    );
                })}
                {heroes.length === 0 && <div className="col-span-5 text-center text-gray-500 text-[10px] py-6">No hero matches &ldquo;{query}&rdquo;</div>}
            </div>
        </>
    );
}

function AddView({ target, setTarget, draft, data, images, onAdd, onDone }) {
    const marks = {};
    ZONES.forEach((z) => draft[z].forEach((h) => { marks[h.name] = { ...ZONE_META[z], label: ZONE_META[z].short }; }));
    return (
        <div className="animate-fadeIn">
            <div className="p-2 flex gap-1">
                {ZONES.map((z) => (
                    <button key={z} onClick={() => setTarget(z)} className={`flex-1 py-1 rounded-md text-[10px] font-bold uppercase border ${target === z ? `${ZONE_META[z].btn} border-transparent text-white` : 'bg-slate-800 border-white/10 text-gray-400'}`}>
                        {ZONE_META[z].short} {draft[z].length}/{ZONE_META[z].cap}
                    </button>
                ))}
                <button onClick={onDone} className="px-2 rounded-md bg-cyan-600 text-white text-[10px] font-bold uppercase">Done</button>
            </div>
            <HeroGrid data={data} images={images} marks={marks} onPick={(name) => onAdd(target, name)} />
        </div>
    );
}

function TeachView({ slot, data, images, suggestions, taken, progress, onTeach, onSkip, onBack }) {
    if (!slot) return null;
    const meta = GROUP_META[slot.group];
    const current = isHero(slot.label) ? slot.label : null;
    const likely = suggestions.filter((x) => x.hero !== current && !taken.has(x.hero) && x.sim > 0.3).slice(0, 5);
    return (
        <div className="animate-fadeIn">
            <div className="p-2 flex items-center gap-2">
                <BackBtn onClick={onBack} />
                <span className="flex-1 text-right text-[9px] text-gray-500">{progress}</span>
                <button onClick={onSkip} className="px-2 py-1 rounded-md bg-slate-800 border border-white/10 text-gray-300 text-[9px] font-bold uppercase">Skip</button>
            </div>
            <div className="px-2 pb-2 flex items-center gap-2">
                <div className={`shrink-0 overflow-hidden border-2 ${meta.border} ${slot.kind === 'ban' ? 'rounded-full' : 'rounded-lg'} bg-slate-800`} style={{ width: 60, height: 60 }}>
                    {slot.thumb ? <img src={slot.thumb} alt="" className="w-full h-full object-cover" /> : <span className="w-full h-full flex items-center justify-center text-gray-500">?</span>}
                </div>
                <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-black text-white leading-tight">{current ? `Not ${current}?` : 'Who is this?'}</div>
                    <div className={`text-[10px] ${meta.text}`}>{meta.label}, slot {slot.i + 1}{slot.picking ? ' · still picking' : ''}</div>
                    <div className="text-[9px] text-gray-500 leading-tight mt-0.5">
                        {slot.kind === 'ban'
                            ? 'Your answer is kept: this icon is recognised from now on.'
                            : 'Name it once: this picture is recognised from now on, and new skins are learned by themselves.'}
                    </div>
                </div>
            </div>
            {likely.length > 0 && (
                <div className="px-2 pb-2">
                    <div className="text-[9px] uppercase tracking-widest text-gray-500 mb-1">Looks like</div>
                    <div className="flex gap-1">
                        {likely.map((x) => (
                            <button key={x.hero} onClick={() => onTeach(x.hero)} className="flex-1 min-w-0 flex flex-col items-center rounded-lg py-1 border border-cyan-500/40 bg-cyan-500/10 active:bg-cyan-500/25">
                                <Avatar name={x.hero} size={32} images={images} />
                                <span className="text-[9px] text-white mt-0.5 truncate w-full text-center px-0.5">{x.hero}</span>
                            </button>
                        ))}
                    </div>
                </div>
            )}
            <div className="px-2 pb-2">
                <button onClick={() => onTeach(V.EMPTY)} className="w-full py-1.5 rounded-md bg-slate-800 border border-white/10 text-gray-300 text-[10px] font-bold uppercase">It&apos;s empty / not a hero</button>
            </div>
            <HeroGrid key={slot.id} data={data} images={images} dim={taken} onPick={(name) => onTeach(name)} />
        </div>
    );
}

// ------------------------------------------------------------------ matchup detail
function DetailView({ name, recs, data, images, profiles, onBack }) {
    const row = recs.rows.find((r) => r.name === name);
    const obj = profiles && profiles.objective[name];
    const threat = recs.objectives && recs.objectives.threat;
    const mu = data.matchupData[name] || {};
    const vs = row && row.vs.length ? row.vs : Object.entries(mu).map(([enemy, m]) => ({ enemy, tier: m.tier, known: true, note: m.quickNote, comment: m.comment }));
    return (
        <div className="p-2 space-y-2 animate-fadeIn">
            <BackBtn onClick={onBack} />
            <div className="flex items-center gap-2">
                <Avatar name={name} size={48} images={images} />
                <div>
                    <div className="text-lg font-black text-white leading-tight">{name}</div>
                    {row && <div className="text-[10px] text-gray-400">{recs.blind ? 'Rating' : 'Score'} <span className="text-cyan-400 font-mono">{row.score}</span>{row.conf != null && <> · {row.conf}% confidence</>}</div>}
                    {row && row.bonus > 0 && <div className="text-[10px] text-amber-300">Team fit +{row.bonus}: brings {row.fills.join(', ')}</div>}
                </div>
            </div>
            {profiles && (
                <div className="rounded-lg bg-amber-500/5 border border-amber-500/30 p-1.5 text-[10px]">
                    <div className="flex items-center gap-1.5"><span className="text-amber-300 font-bold uppercase tracking-wide text-[9px]">Lord &amp; Turtle</span><Pips n={obj ? obj[0] : 0} /><span className="text-gray-400">{obj ? obj[0] : 0}/5</span></div>
                    <div className="text-gray-300 mt-0.5">{obj ? obj[1] : 'No special tools for objectives'}{threat && threat.name !== name ? ` · theirs: ${threat.name} ${threat.secure}/5` : ''}</div>
                </div>
            )}
            {vs.length === 0 && <div className="text-[10px] text-gray-500">No matchups ranked for {name} yet.</div>}
            {vs.map((v) => (
                <div key={v.enemy} className="rounded-lg bg-slate-800/70 border border-white/5 p-1.5">
                    <div className="flex items-center gap-1.5">
                        <Avatar name={v.enemy} size={22} images={images} />
                        <span className="flex-1 text-[11px] text-white">vs {v.enemy}</span>
                        <TierChip tier={v.tier} faded={!v.known} />
                        {!v.known && <span className="text-[8px] text-gray-500">unranked</span>}
                    </div>
                    {v.note && <div className="text-[10px] text-yellow-300 italic mt-1">&ldquo;{v.note}&rdquo;</div>}
                    {v.comment && <div className="text-[10px] text-gray-300 mt-1 whitespace-pre-wrap leading-snug">{v.comment}</div>}
                </div>
            ))}
        </div>
    );
}

// ------------------------------------------------------------------ settings / calibration
const pct = (v) => `${(v * 100).toFixed(3)}%`;

const Slider = ({ label, value, onChange }) => (
    <label className="flex items-center gap-1.5 text-[10px] text-gray-400">
        <span className="w-11 shrink-0">{label}</span>
        <input type="range" min="0" max="1000" value={Math.round(value * 1000)} onChange={(e) => onChange(Number(e.target.value) / 1000)} className="flex-1 accent-cyan-500" />
        <span className="w-8 text-right font-mono text-gray-300">{(value * 100).toFixed(1)}</span>
    </label>
);

function SettingsView({ settings, setSettings, capture, scan, snapshot, engine, learnedCount, library, onLearned, onBack }) {
    const [editing, setEditing] = useState('pickE');
    const [confirmReset, setConfirmReset] = useState(false);
    const layout = settings.layout;
    const box = layout[editing];
    const setBox = (key, val) => setSettings((s) => {
        const b = { ...s.layout[editing], [key]: val };
        if (b.x0 > b.x1) [b.x0, b.x1] = key === 'x0' ? [b.x0, b.x0] : [b.x1, b.x1];
        if (b.y0 > b.y1) [b.y0, b.y1] = key === 'y0' ? [b.y0, b.y0] : [b.y1, b.y1];
        return { ...s, layout: { ...s.layout, [editing]: b } };
    });
    const slotRects = (g) => {
        if (!snapshot) return [];
        const out = [];
        for (let i = 0; i < 5; i++) {
            const r = V.slotRect(g, layout[g], i, snapshot.w, snapshot.h);
            out.push({ left: pct(r.x / snapshot.w), top: pct(r.y / snapshot.h), width: pct(r.w / snapshot.w), height: pct(r.h / snapshot.h) });
        }
        return out;
    };
    const useColours = () => {
        const lm = engine.sampleLandmark(layout);
        if (lm) setSettings((s) => ({ ...s, landmark: lm }));
    };

    return (
        <div className="p-2 space-y-2 animate-fadeIn">
            <BackBtn onClick={onBack} />

            <div className={`rounded-lg border p-2 text-[10px] leading-snug ${capture.available ? 'border-green-500/30 bg-green-500/10 text-green-300' : 'border-yellow-500/30 bg-yellow-500/10 text-yellow-200'}`}>
                {capture.available
                    ? <>Screen reading is <b>on</b>. {scan ? (scan.error ? scan.error : scan.visible ? `Draft screen found (${scan.lm}/8 checks), ${scan.ms} ms per read.` : `No draft screen right now (${scan.lm}/8 checks).`) : 'Waiting for the first image…'}</>
                    : <>Screen reading is <b>off</b>, so only manual input works.
                        <button onClick={() => native('requestCapture')} className="block mt-1.5 w-full py-1.5 rounded-md bg-cyan-600 text-white font-bold uppercase text-[10px]">Turn on screen reading</button></>}
            </div>

            <div className="rounded-lg bg-slate-800/60 border border-white/5 px-2 py-1">
                <Toggle on={settings.autoScan} onChange={(v) => setSettings((s) => ({ ...s, autoScan: v }))} label="Read the draft automatically" hint="About every 0.7 s on the draft screen, every 2 s otherwise." />
                <Toggle on={settings.autoLearn} onChange={(v) => setSettings((s) => ({ ...s, autoLearn: v }))} label="Learn new skins by itself" hint="When a named enemy changes skin before the game, remember the new picture for that hero." />
            </div>

            <div className="rounded-lg bg-slate-800/60 border border-white/5 px-2 py-1.5 text-[10px] leading-snug text-gray-300">
                {library
                    ? <>Knows <b className="text-white">{library.heroes}</b> heroes by sight: every ban icon and <b className="text-white">{library.pictures.toLocaleString()}</b> skin pictures from the Mobile Legends wiki ({library.made}). A skin the wiki doesn&apos;t have yet shows <b>?</b>: tap it and name it once.</>
                    : <>Built-in hero pictures aren&apos;t loaded, so heroes are known only once you name them.</>}
            </div>

            <button onClick={onLearned} className="w-full flex items-center justify-between rounded-lg bg-slate-800/60 border border-white/5 px-2 py-1.5 text-left">
                <span className="text-[11px] text-white">Learned hero pictures</span>
                <span className="text-[10px] text-cyan-300">{learnedCount} · manage ›</span>
            </button>

            <div className="text-[9px] font-bold uppercase tracking-widest text-gray-400 pt-1">Slot positions</div>
            <div className="text-[10px] text-gray-400 leading-snug">
                Already set for 20:9 phones. If tiles show the wrong part of the screen: open a draft, tap <b>Snapshot</b>, then move each group&apos;s box until the small boxes sit on the ban icons and pick portraits.
            </div>
            <button onClick={() => native('requestSnapshot')} disabled={!capture.available} className="w-full py-1.5 rounded-md bg-slate-700 border border-white/10 text-white text-[10px] font-bold uppercase flex items-center justify-center gap-1 disabled:opacity-40">
                <XIcons.Camera size={12} /> Snapshot the screen
            </button>

            <div className="relative w-full rounded-md overflow-hidden border border-white/10 bg-slate-900" style={{ aspectRatio: snapshot ? `${snapshot.w} / ${snapshot.h}` : '20 / 9' }}>
                {snapshot && <img src={snapshot.img} alt="" className="absolute inset-0 w-full h-full" />}
                {!snapshot && <div className="absolute inset-0 flex items-center justify-center text-[10px] text-gray-600">No snapshot yet</div>}
                {V.GROUP_KEYS.map((g) => slotRects(g).map((st, i) => (
                    <div key={g + i} className={`absolute border ${GROUP_META[g].border} ${g === editing ? 'border-2' : 'opacity-50'} ${V.GROUPS[g].dir === 'h' ? 'rounded-full' : ''}`} style={st} />
                )))}
            </div>

            <div className="grid grid-cols-4 gap-1">
                {V.GROUP_KEYS.map((g) => (
                    <button key={g} onClick={() => setEditing(g)} className={`py-1 rounded-md text-[9px] font-bold uppercase border ${editing === g ? `${GROUP_META[g].border} bg-white/10 text-white` : 'bg-slate-800 border-white/10 text-gray-400'}`}>{GROUP_META[g].short}</button>
                ))}
            </div>
            <div className="space-y-0.5">
                <Slider label="Left" value={box.x0} onChange={(v) => setBox('x0', v)} />
                <Slider label="Right" value={box.x1} onChange={(v) => setBox('x1', v)} />
                <Slider label="Top" value={box.y0} onChange={(v) => setBox('y0', v)} />
                <Slider label="Bottom" value={box.y1} onChange={(v) => setBox('y1', v)} />
            </div>
            <div className="flex gap-1">
                <button onClick={useColours} disabled={!snapshot} className="flex-1 py-1 rounded-md bg-slate-800 border border-white/10 text-[9px] text-gray-300 uppercase font-bold disabled:opacity-40">Remember this draft screen</button>
                <button onClick={() => setSettings((s) => ({ ...s, layout: V.DEFAULT_LAYOUT, landmark: V.DEFAULT_LANDMARK }))} className="flex-1 py-1 rounded-md bg-slate-800 border border-white/10 text-[9px] text-gray-300 uppercase font-bold">Reset positions</button>
            </div>
            <div className="text-[9px] text-gray-500 leading-snug">&ldquo;Remember this draft screen&rdquo; is only needed if the draft screen is never found (e.g. the game changed its colours): use it on a draft snapshot.</div>

            <button
                onClick={() => (confirmReset ? native('stop') : setConfirmReset(true))}
                className="w-full py-1.5 rounded-md bg-red-900/40 border border-red-500/30 text-red-300 text-[10px] font-bold uppercase flex items-center justify-center gap-1"
            >
                <XIcons.Power size={12} /> {confirmReset ? 'Tap again to stop the overlay' : 'Stop overlay'}
            </button>
            <div className="text-[9px] text-gray-600 text-center">
                Build {(window.JOS_BUILD && window.JOS_BUILD.version) || 'dev'}
                {' · '}
                <button onClick={() => native('checkForUpdates')} className="text-cyan-600 underline">check for updates</button>
            </div>
        </div>
    );
}

const summarizeRefs = (list, kindLabel) => {
    const counts = {};
    list.forEach((r) => {
        const key = r.a ? 'learned skin' : kindLabel[r.k];
        counts[key] = (counts[key] || 0) + 1;
    });
    return Object.entries(counts).map(([k, n]) => `${n} ${k}${n > 1 ? 's' : ''}`).join(' · ');
};

function LearnedView({ engine, version, onChanged, onBack }) {
    const [confirmAll, setConfirmAll] = useState(false);
    const refs = useMemo(() => engine.refs(), [engine, version]);
    const byHero = {};
    refs.forEach((r) => { (byHero[r.h] = byHero[r.h] || []).push(r); });
    const names = Object.keys(byHero).sort((a, b) => (a === V.EMPTY) - (b === V.EMPTY) || a.localeCompare(b));
    const kindLabel = { pickE: 'enemy', pickA: 'ally', ban: 'ban' };
    return (
        <div className="p-2 space-y-2 animate-fadeIn">
            <BackBtn onClick={onBack} />
            <div className="text-[10px] text-gray-400 leading-snug">Pictures you named, plus skins it learned by itself. If a hero keeps getting recognised wrong, remove its pictures here and name it again.</div>
            {names.length === 0 && <div className="text-[10px] text-gray-500 py-4 text-center">Nothing learned yet. Tap a “?” tile during a draft to name it.</div>}
            {names.map((h) => (
                <div key={h} className="flex items-center gap-2 rounded-lg bg-slate-800/70 border border-white/5 p-1">
                    <div className="flex -space-x-2">
                        {byHero[h].slice(-4).map((r, i) => (
                            <div key={i} className={`w-7 h-7 overflow-hidden border border-slate-900 bg-slate-700 ${r.k === 'ban' ? 'rounded-full' : 'rounded'}`}>
                                {r.t && <img src={r.t} alt="" className="w-full h-full object-cover" />}
                            </div>
                        ))}
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className="text-[11px] text-white truncate">{h === V.EMPTY ? 'Empty / not a hero' : h}</div>
                        <div className="text-[9px] text-gray-500">{summarizeRefs(byHero[h], kindLabel)}</div>
                    </div>
                    <button onClick={() => { engine.forget((r) => r.h === h); onChanged(); }} className="p-1.5 text-gray-400 active:text-red-400"><Icons.Trash2 size={13} /></button>
                </div>
            ))}
            {names.length > 0 && (
                <button
                    onClick={() => { if (confirmAll) { engine.forget(() => true); setConfirmAll(false); onChanged(); } else setConfirmAll(true); }}
                    className="w-full py-1.5 rounded-md bg-red-900/40 border border-red-500/30 text-red-300 text-[10px] font-bold uppercase"
                >
                    {confirmAll ? 'Tap again to forget everything' : 'Forget all pictures'}
                </button>
            )}
        </div>
    );
}

// ------------------------------------------------------------------ app
function OverlayApp() {
    const engine = useMemo(() => V.createEngine(), []);
    const [data, setData] = useState(loadData);
    const [settings, setSettings] = useState(loadSettings);
    const [manual, setManual] = useState(emptyManual);
    const [capture, setCapture] = useState(lastCaptureState);
    const [slots, setSlots] = useState(() => engine.view());
    const [scan, setScan] = useState(null);
    const [snapshot, setSnapshot] = useState(null);
    const [learnedVersion, setLearnedVersion] = useState(0);
    const [view, setView] = useState('main');
    const [addTarget, setAddTarget] = useState('enemy');
    const [teachId, setTeachId] = useState(null);
    const [detail, setDetail] = useState(null);
    const [active, setActive] = useState(false);
    const [profiles, setProfiles] = useState(null);
    const busy = useRef(false);
    const lastVisibleAt = useRef(0);
    const slotsKey = useRef('');
    const hadContent = useRef(false);

    const heroThumbs = useMemo(() => engine.heroThumbs(), [engine, learnedVersion]);
    const images = useMemo(() => {
        const out = {};
        const names = new Set([...Object.keys(HERO_ICON_PATHS), ...Object.keys(heroThumbs), ...Object.keys(data.customImages)]);
        names.forEach((n) => { out[n] = [data.customImages[n], getHeroImage(n), heroThumbs[n]].filter(Boolean); });
        return out;
    }, [heroThumbs, data.customImages]);
    const learnedCount = useMemo(() => engine.refs().length, [engine, learnedVersion]);
    // Built-in hero pictures (hero-lib.*): loaded once, shown in settings.
    const [library, setLibrary] = useState(null);
    useEffect(() => { V.loadLibrary().then(() => setLibrary(engine.library())); }, [engine]);

    const draft = useMemo(() => {
        const fromScreen = (g) => slots.filter((s) => s.group === g && isHero(s.label)).map((s) => s.label);
        const merge = (names, cap) => {
            const seen = new Set();
            return names.filter((n) => !seen.has(n) && seen.add(n)).slice(0, cap).map((name) => ({ name }));
        };
        return {
            enemy: merge([...fromScreen('pickE'), ...manual.enemy], 5),
            ban: merge([...fromScreen('banA'), ...fromScreen('banE'), ...manual.ban], 10),
            ally: merge([...fromScreen('pickA'), ...manual.ally], 5),
            manual,
        };
    }, [slots, manual]);
    const unknownEnemies = slots.filter((s) => s.group === 'pickE' && s.label === V.UNKNOWN && !s.covered).length;
    const recs = useMemo(() => recommend(draft, data, profiles), [draft, data, profiles]);
    useEffect(() => { loadHeroProfiles().then(setProfiles); }, []);
    // A fresh install has no matchups: load the bundled starter pack instead of asking the
    // player to open the app first.
    const [autoLoading, setAutoLoading] = useState(() => !hasMatchups(data.matchupData));
    const tryAutoLoad = () => {
        if (hasMatchups(loadData().matchupData)) { setAutoLoading(false); return; }
        setAutoLoading(true);
        autoLoadStarterPack().then(() => { setData(loadData()); setAutoLoading(false); });
    };
    useEffect(tryAutoLoad, []);
    const hasData = hasMatchups(data.matchupData);

    useEffect(() => { localStorage.setItem(KEYS.settings, JSON.stringify(settings)); }, [settings]);
    useEffect(() => { native('setBadge', badgeText(recs, draft, unknownEnemies, hasData, autoLoading)); }, [recs, draft, unknownEnemies, hasData, autoLoading]);
    useEffect(() => {
        native('setAutoScan', !!(settings.autoScan && capture.available), active ? ACTIVE_MS : IDLE_MS);
    }, [settings.autoScan, capture.available, active]);

    const publishSlots = () => {
        const v = engine.view();
        const key = v.map((s) => `${s.label}|${s.covered ? 1 : 0}|${s.thumb ? s.thumb.length : 0}`).join(',');
        if (key !== slotsKey.current) {
            slotsKey.current = key;
            setSlots(v);
        }
        return v;
    };

    useBus('capture', (c) => setCapture(c || { available: false }));
    useBus('shown', () => { setData(loadData()); tryAutoLoad(); });
    useEffect(() => {
        const onStorage = () => setData(loadData());
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    useBus('frame', async (frame) => {
        if (!frame || frame.error || !frame.img) {
            setScan({ t: Date.now(), error: (frame && frame.error) || 'No image', lm: 0 });
            return;
        }
        if (busy.current) return; // still working on the previous image
        busy.current = true;
        try {
            const r = await engine.process(frame, { layout: settings.layout, landmark: settings.landmark, autoLearn: settings.autoLearn });
            const now = Date.now();
            if (frame.snap) setSnapshot({ img: frame.img, w: frame.w, h: frame.h });
            setScan({ t: now, visible: r.visible, ms: r.ms, lm: r.landmark.ok });
            if (r.visible) lastVisibleAt.current = now;
            setActive(now - lastVisibleAt.current < VISIBLE_HOLD_MS);
            const v = publishSlots();
            if (r.visible) {
                // A fresh draft board (all empty) after a finished one: drop last game's manual entries.
                const emptyBans = v.filter((s) => s.kind === 'ban' && s.label === V.EMPTY).length;
                const emptyEnemy = v.filter((s) => s.group === 'pickE' && s.label === V.EMPTY).length;
                const content = v.some((s) => isHero(s.label));
                if (emptyBans >= 8 && emptyEnemy === 5 && !content && hadContent.current) {
                    setManual(emptyManual());
                    hadContent.current = false;
                }
                if (content) hadContent.current = true;
            }
        } catch (e) {
            setScan({ t: Date.now(), error: `Couldn't read the image: ${e.message}`, lm: 0 });
        } finally {
            busy.current = false;
        }
    });

    const addManual = (zone, name) => setManual((m) => {
        const next = { enemy: m.enemy.filter((n) => n !== name), ban: m.ban.filter((n) => n !== name), ally: m.ally.filter((n) => n !== name) };
        if (!m[zone].includes(name)) next[zone] = [...next[zone], name];
        return next;
    });
    const removeManual = (zone, name) => setManual((m) => ({ ...m, [zone]: m[zone].filter((n) => n !== name) }));
    const zoneOfGroup = { pickE: 'enemy', banA: 'ban', banE: 'ban', pickA: 'ally' };
    const onSlot = (slot) => {
        if (capture.available && slot.canTeach) {
            setTeachId(slot.id);
            setView('teach');
        } else {
            setAddTarget(zoneOfGroup[slot.group]);
            setView('add');
        }
    };
    // Naming: after each answer, go straight to the next unnamed slot of the same group.
    const nextUnnamed = (fromId) => {
        const v = engine.view();
        const cur = v.find((s) => s.id === fromId);
        if (!cur) return null;
        const same = v.filter((s) => s.group === cur.group);
        const order = [...same.slice(cur.i + 1), ...same.slice(0, cur.i)];
        return order.find((s) => s.label === V.UNKNOWN && !s.covered && s.canTeach) || null;
    };
    const teach = (hero) => {
        const id = teachId;
        if (id && engine.teach(id, hero)) {
            setLearnedVersion((v) => v + 1);
            publishSlots();
        }
        const next = id && nextUnnamed(id);
        if (next) setTeachId(next.id);
        else setView('main');
    };
    const skipTeach = () => {
        const next = teachId && nextUnnamed(teachId);
        if (next) setTeachId(next.id);
        else setView('main');
    };
    const teachSlot = slots.find((s) => s.id === teachId);
    const teachTaken = useMemo(() => {
        // Heroes that can't be in this slot: picked elsewhere, or banned (for picks).
        const out = new Set();
        if (!teachSlot) return out;
        slots.forEach((s) => {
            if (s.id === teachSlot.id || !isHero(s.label)) return;
            if (teachSlot.kind === 'ban' ? s.kind !== 'ban' || s.group === teachSlot.group : true) out.add(s.label);
        });
        return out;
    }, [slots, teachSlot]);
    const teachSuggestions = useMemo(() => (teachId ? engine.suggest(teachId, 8) : []), [engine, teachId, learnedVersion, view]);
    const teachProgress = (() => {
        if (!teachSlot) return '';
        const left = slots.filter((s) => s.group === teachSlot.group && s.label === V.UNKNOWN && !s.covered).length;
        return left > 1 ? `${left} left to name` : '';
    })();

    const dot = !capture.available ? 'bg-gray-500' : !settings.autoScan ? 'bg-yellow-500' : scan && scan.visible ? 'bg-green-400 animate-pulse' : 'bg-green-800';
    const label = !capture.available ? 'manual' : !settings.autoScan ? 'paused' : scan && scan.visible ? 'reading draft' : 'waiting';

    return (
        <div className="h-screen w-full flex flex-col bg-slate-950/95 text-gray-100 text-[11px] select-none">
            <div className="flex items-center gap-1.5 px-2 py-1 border-b border-white/10 bg-slate-900 shrink-0">
                <span className="font-black tracking-wider text-white text-[12px]">JUNGLER<span className="text-cyan-400">OS</span></span>
                <span className="flex items-center gap-1 text-[9px] text-gray-400 uppercase tracking-wide">
                    <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />{label}
                </span>
                <span className="flex-1" />
                <IconBtn onClick={() => (capture.available ? native('scanNow') : native('requestCapture'))} title="Read now"><XIcons.Scan size={13} /></IconBtn>
                <IconBtn onClick={() => { setAddTarget('enemy'); setView(view === 'add' ? 'main' : 'add'); }} title="Add heroes" active={view === 'add'}><Icons.Plus size={13} /></IconBtn>
                <IconBtn onClick={() => setView(view === 'settings' || view === 'learned' ? 'main' : 'settings')} title="Settings" active={view === 'settings' || view === 'learned'}><XIcons.Settings size={13} /></IconBtn>
            </div>
            <div className="flex-1 overflow-y-auto scrollbar-hide">
                {view === 'main' && (
                    <MainView
                        draft={draft}
                        recs={recs}
                        data={data}
                        images={images}
                        hasData={hasData}
                        loading={autoLoading}
                        slots={slots}
                        capture={capture}
                        scan={scan}
                        unknownEnemies={unknownEnemies}
                        onSlot={onSlot}
                        onAdd={(z) => { setAddTarget(z); setView('add'); }}
                        onRemoveManual={removeManual}
                        onDetail={(n) => { setDetail(n); setView('detail'); }}
                        onReset={() => setManual(emptyManual())}
                    />
                )}
                {view === 'add' && <AddView target={addTarget} setTarget={setAddTarget} draft={draft} data={data} images={images} onAdd={addManual} onDone={() => setView('main')} />}
                {view === 'teach' && <TeachView slot={teachSlot} data={data} images={images} suggestions={teachSuggestions} taken={teachTaken} progress={teachProgress} onTeach={teach} onSkip={skipTeach} onBack={() => setView('main')} />}
                {view === 'detail' && detail && <DetailView name={detail} recs={recs} data={data} images={images} profiles={profiles} onBack={() => setView('main')} />}
                {view === 'settings' && (
                    <SettingsView settings={settings} setSettings={setSettings} capture={capture} scan={scan} snapshot={snapshot} engine={engine} learnedCount={learnedCount} library={library} onLearned={() => setView('learned')} onBack={() => setView('main')} />
                )}
                {view === 'learned' && <LearnedView engine={engine} version={learnedVersion} onChanged={() => { setLearnedVersion((v) => v + 1); publishSlots(); }} onBack={() => setView('settings')} />}
            </div>
        </div>
    );
}

ReactDOM.createRoot(document.getElementById('root')).render(<OverlayApp />);
