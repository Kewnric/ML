/* JunglerOS in-game overlay: the floating panel shown over Mobile Legends.
 *
 * Globals from shared.js (sliced out of ../../index.html at build time):
 *   Icon, Icons, HERO_ROLES, RAW_HERO_DATA, TIERS, TIER_WEIGHTS, TIER_COLORS, ALL_HEROES
 *
 * The Android side (OverlayService.kt) exposes `window.Overlay` and calls back into
 * `window.JOS.*` with OCR results from the screen. Matchup data is read from the same
 * localStorage the main app writes, so edits in the app show up here.
 */
const { useState, useEffect, useMemo, useRef } = React;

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
    onScan: (d) => emit('scan', d),
    onSnapshot: (d) => emit('snapshot', d),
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
    X: (p) => <Icon {...p} path={<><path d="M18 6 6 18"/><path d="m6 6 12 12"/></>} />,
    Back: (p) => <Icon {...p} path={<path d="m15 18-6-6 6-6"/>} />,
    Camera: (p) => <Icon {...p} path={<><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></>} />,
    External: (p) => <Icon {...p} path={<><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></>} />,
    Power: (p) => <Icon {...p} path={<><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></>} />,
};

// ------------------------------------------------------------------ storage
const KEYS = {
    matchup: 'moba_matchup_data_v1',
    junglers: 'moba_jungler_list_v1',
    images: 'moba_custom_images_v1',
    settings: 'jos_overlay_settings_v1',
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
    const list = readJSON(KEYS.junglers, null);
    return {
        matchupData: readJSON(KEYS.matchup, {}) || {},
        junglerList: Array.isArray(list) && list.length ? list : RAW_HERO_DATA[HERO_ROLES.JUNGLE],
        customImages: readJSON(KEYS.images, {}) || {},
    };
};

// ------------------------------------------------------------------ zones & settings
const ZONES = ['enemy', 'ban', 'ally'];
const ZONE_META = {
    enemy: { label: 'Enemy picks', short: 'Enemy', cap: 5, text: 'text-red-400', border: 'border-red-500', fill: 'bg-red-500/15', btn: 'bg-red-600' },
    ban: { label: 'Bans', short: 'Ban', cap: 10, text: 'text-amber-300', border: 'border-amber-400', fill: 'bg-amber-400/15', btn: 'bg-amber-600' },
    ally: { label: 'Ally picks', short: 'Ally', cap: 5, text: 'text-cyan-300', border: 'border-cyan-400', fill: 'bg-cyan-400/15', btn: 'bg-cyan-600' },
};
// Fractions of the screen (landscape). Ally team on the left, enemy on the right, bans along the top.
const DEFAULT_ZONES = {
    ban: { x0: 0, y0: 0, x1: 1, y1: 0.14 },
    ally: { x0: 0, y0: 0.14, x1: 0.27, y1: 1 },
    enemy: { x0: 0.73, y0: 0.14, x1: 1, y1: 1 },
};
const DEFAULT_SETTINGS = { zones: DEFAULT_ZONES, autoScan: true, autoReset: true, intervalMs: 1200 };
const IDLE_MS = 4000; // scan interval while no draft is on screen
const DONE_MS = 8000; // scan interval once 5 enemy picks are known (during the match)
const ACTIVE_WINDOW_MS = 45000; // stay in fast mode this long after the last detection
const AUTO_RESET_GAP_MS = 180000; // a detection after this much silence = a new draft

const loadSettings = () => {
    const s = readJSON(KEYS.settings, {}) || {};
    return { ...DEFAULT_SETTINGS, ...s, zones: { ...DEFAULT_ZONES, ...(s.zones || {}) } };
};
const emptyManual = () => ({ enemy: [], ban: [], ally: [] });
const emptyAuto = () => ({ enemy: {}, ban: {}, ally: {} });

// ------------------------------------------------------------------ hero name matching (OCR text -> hero)
const normKey = (s) => String(s || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    // common OCR digit/letter swaps (no hero name contains digits)
    .replace(/0/g, 'o').replace(/1/g, 'l').replace(/5/g, 's').replace(/8/g, 'b')
    .replace(/[^a-z]/g, '');

const buildHeroIndex = (extraNames) => {
    const names = new Set(ALL_HEROES.filter((h) => h.name !== 'Unpicked').map((h) => h.name));
    (extraNames || []).forEach((n) => names.add(n));
    const byKey = new Map();
    const list = [];
    names.forEach((name) => {
        const key = normKey(name);
        if (key.length < 2) return;
        byKey.set(key, name);
        list.push({ name, key });
        // "Popol and Kupa" is often shown as "Popol & Kupa" / "Popol Kupa"
        if (/ and /i.test(name)) {
            const alt = normKey(name.replace(/ and /i, ' '));
            byKey.set(alt, name);
            list.push({ name, key: alt });
        }
    });
    return { byKey, list };
};

const levenshtein = (a, b, max) => {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        let rowMin = i;
        for (let j = 1; j <= b.length; j++) {
            const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            cur.push(v);
            if (v < rowMin) rowMin = v;
        }
        if (rowMin > max) return max + 1;
        prev = cur;
    }
    return prev[b.length];
};
// Short names must match exactly; longer names tolerate 1-2 OCR mistakes.
const allowedDistance = (len) => (len <= 4 ? 0 : len <= 7 ? 1 : 2);

const matchHero = (text, index) => {
    const k = normKey(text);
    if (k.length < 3) return null;
    const exact = index.byKey.get(k);
    if (exact) return { name: exact, exact: true };
    let best = null;
    let bestD = 99;
    let tie = false;
    for (const { key, name } of index.list) {
        const max = allowedDistance(key.length);
        if (max === 0) continue;
        const d = levenshtein(k, key, max);
        if (d > max) continue;
        if (d < bestD) { best = name; bestD = d; tie = false; }
        else if (d === bestD && name !== best) tie = true;
    }
    return best && !tie ? { name: best, exact: false } : null;
};

const inRect = (cx, cy, r) => cx >= r.x0 && cx <= r.x1 && cy >= r.y0 && cy <= r.y1;
const zoneOf = (cx, cy, zones) => ['ban', 'enemy', 'ally'].find((z) => zones[z] && inRect(cx, cy, zones[z])) || null;
const inExcluded = (cx, cy, excl) => (excl || []).some(([x0, y0, x1, y1]) => cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1);
const unionBox = (ws) => [
    Math.min(...ws.map((w) => w.b[0])), Math.min(...ws.map((w) => w.b[1])),
    Math.max(...ws.map((w) => w.b[2])), Math.max(...ws.map((w) => w.b[3])),
];

// scan = { lines: [{ t, b:[x0,y0,x1,y1], w:[{ t, b }] }], excl: [[x0,y0,x1,y1]] } (all 0..1)
// Returns every hero name found, with the zone it sits in (null = outside all zones).
const detectHeroes = (scan, zones, index) => {
    const found = [];
    for (const line of (scan && scan.lines) || []) {
        const words = line.w && line.w.length ? line.w : [{ t: line.t, b: line.b }];
        const tryText = (text, b) => {
            const cx = (b[0] + b[2]) / 2;
            const cy = (b[1] + b[3]) / 2;
            if (inExcluded(cx, cy, scan.excl)) return false;
            const m = matchHero(text, index);
            if (!m) return false;
            found.push({ ...m, zone: zoneOf(cx, cy, zones), text, b });
            return true;
        };
        if (tryText(line.t, line.b)) continue;
        // Longest word runs first, so "Yi Sun-Shin" never also counts as "Sun".
        const used = new Array(words.length).fill(false);
        for (let n = Math.min(3, words.length); n >= 1; n--) {
            for (let i = 0; i + n <= words.length; i++) {
                if (used.slice(i, i + n).some(Boolean)) continue;
                const run = words.slice(i, i + n);
                if (tryText(run.map((w) => w.t).join(' '), unionBox(run))) {
                    for (let j = i; j < i + n; j++) used[j] = true;
                }
            }
        }
    }
    return found;
};

// ------------------------------------------------------------------ draft state -> lists
// auto[zone][name] = { n: times seen, exact }. A fuzzy (non-exact) read must be seen twice.
const composeDraft = (manual, auto, suppressed) => {
    const manualNames = new Set(ZONES.flatMap((z) => manual[z]));
    const best = {};
    ZONES.forEach((z) => {
        Object.entries(auto[z]).forEach(([name, s]) => {
            if (manualNames.has(name) || suppressed.includes(name)) return;
            if (!(s.exact || s.n >= 2)) return;
            if (!best[name] || s.n > best[name].n) best[name] = { zone: z, n: s.n };
        });
    });
    const out = {};
    ZONES.forEach((z) => {
        const autos = Object.entries(best)
            .filter(([, v]) => v.zone === z)
            .sort((a, b) => b[1].n - a[1].n)
            .map(([name, v]) => ({ name, src: 'auto', n: v.n }));
        out[z] = [...manual[z].map((name) => ({ name, src: 'manual' })), ...autos].slice(0, ZONE_META[z].cap);
    });
    return out;
};

// Same scoring as the Draft Lab: sum of tier weights vs each enemy, unknown matchup = B.
const recommend = (draft, data) => {
    const enemies = draft.enemy.map((e) => e.name);
    const takenBy = {};
    ZONES.forEach((z) => draft[z].forEach((e) => { takenBy[e.name] = z; }));
    const pool = data.junglerList.filter((n) => !takenBy[n]);
    const unavailable = data.junglerList.filter((n) => takenBy[n]).map((n) => ({ name: n, zone: takenBy[n] }));
    const blind = enemies.length === 0;
    const rows = pool.map((name) => {
        const mu = data.matchupData[name] || {};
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
            return { name, score, known, vs, conf: Math.min(99, 50 + known * 5) };
        }
        // Blind pick: average tier across every ranked matchup.
        const ranked = Object.values(mu).filter((m) => TIER_WEIGHTS[m.tier]);
        const avg = ranked.length ? ranked.reduce((acc, m) => acc + TIER_WEIGHTS[m.tier], 0) / ranked.length : 0;
        return { name, score: Math.round(avg * 10) / 10, known: ranked.length, vs: [], conf: null };
    });
    rows.sort((a, b) => b.score - a.score || b.known - a.known || a.name.localeCompare(b.name));
    return { rows, blind, unavailable, enemies };
};

const badgeText = (recs, draft) => {
    const any = ZONES.some((z) => draft[z].length);
    if (!any || !recs.rows.length) return '';
    const [a, b] = recs.rows;
    if (recs.blind) return `${a.name} · blind`;
    return b ? `${a.name} ${a.score} · ${b.name} ${b.score}` : `${a.name} ${a.score}`;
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

function Avatar({ name, size = 32, images, dim = false, className = '' }) {
    const [err, setErr] = useState(false);
    useEffect(() => setErr(false), [name]);
    const custom = images && images[name];
    return (
        <div
            className={`relative shrink-0 rounded-lg overflow-hidden bg-gradient-to-br ${ROLE_STYLE[heroRole(name)] || 'from-slate-600 to-slate-800'} flex items-center justify-center font-bold text-white border border-white/10 ${dim ? 'opacity-40 grayscale' : ''} ${className}`}
            style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)) }}
        >
            {custom && !err ? <img src={custom} alt={name} className="w-full h-full object-cover" onError={() => setErr(true)} /> : <span>{initials(name)}</span>}
        </div>
    );
}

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

const SectionTitle = ({ zone, count, onAdd }) => (
    <div className="flex items-center justify-between mb-1">
        <span className={`text-[9px] font-bold uppercase tracking-widest ${ZONE_META[zone].text}`}>
            {ZONE_META[zone].label} <span className="text-gray-500">{count}/{ZONE_META[zone].cap}</span>
        </span>
        <button onClick={onAdd} className="text-[9px] uppercase font-bold text-gray-400 active:text-white flex items-center gap-0.5">
            <Icons.Plus size={10} /> Add
        </button>
    </div>
);

// ------------------------------------------------------------------ main view
function MainView({ draft, recs, data, hasData, onRemove, onAdd, onDetail, onReset }) {
    const top = recs.rows[0];
    const alts = recs.rows.slice(1, 6);
    return (
        <div className="p-2 space-y-2 animate-fadeIn">
            <div>
                <SectionTitle zone="enemy" count={draft.enemy.length} onAdd={() => onAdd('enemy')} />
                <div className="grid grid-cols-5 gap-1">
                    {[0, 1, 2, 3, 4].map((i) => {
                        const h = draft.enemy[i];
                        return h ? (
                            <button key={h.name} onClick={() => onRemove('enemy', h)} className="flex flex-col items-center rounded-lg bg-red-500/10 border border-red-500/40 py-1 active:bg-red-500/30">
                                <Avatar name={h.name} size={34} images={data.customImages} />
                                <span className="text-[9px] text-white mt-0.5 truncate w-full text-center px-0.5">{h.name}</span>
                                <span className="text-[7px] uppercase text-gray-500">{h.src === 'auto' ? 'scanned' : 'manual'}</span>
                            </button>
                        ) : (
                            <button key={`e${i}`} onClick={() => onAdd('enemy')} className="h-[62px] rounded-lg border border-dashed border-white/10 text-white/20 text-xl active:bg-white/5">+</button>
                        );
                    })}
                </div>
            </div>

            {['ban', 'ally'].map((z) => (
                <div key={z}>
                    <SectionTitle zone={z} count={draft[z].length} onAdd={() => onAdd(z)} />
                    <div className="flex flex-wrap gap-1 min-h-[26px]">
                        {draft[z].length === 0 && <span className="text-[10px] text-gray-600 italic py-1">none yet</span>}
                        {draft[z].map((h) => (
                            <button key={h.name} onClick={() => onRemove(z, h)} className={`flex items-center gap-1 rounded-md pl-0.5 pr-1.5 py-0.5 border ${ZONE_META[z].border} border-opacity-40 bg-slate-800 active:bg-slate-700`}>
                                <Avatar name={h.name} size={20} images={data.customImages} dim={z === 'ban'} />
                                <span className={`text-[10px] ${z === 'ban' ? 'line-through text-gray-400' : 'text-white'}`}>{h.name}</span>
                            </button>
                        ))}
                    </div>
                </div>
            ))}

            {!hasData && (
                <div className="text-[10px] text-yellow-300 bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-2 leading-snug">
                    No matchup data yet: every jungler scores the same. Rank matchups in the app&apos;s <b>Database</b> tab, or restore your backup in <b>Data Hub</b>.
                </div>
            )}

            {top ? (
                <button onClick={() => onDetail(top.name)} className="w-full text-left rounded-xl border border-cyan-500/40 bg-gradient-to-br from-cyan-500/15 to-transparent p-2">
                    <div className="flex items-center gap-2">
                        <Avatar name={top.name} size={44} images={data.customImages} />
                        <div className="flex-1 min-w-0">
                            <div className="text-[9px] uppercase tracking-widest text-cyan-400 flex items-center gap-1">
                                <Icons.Crown size={10} /> {recs.blind ? 'Best blind pick' : 'Recommended pick'}
                            </div>
                            <div className="text-lg font-black text-white leading-tight truncate">{top.name}</div>
                        </div>
                        <div className="text-right">
                            <div className="text-[8px] text-gray-400 uppercase">{recs.blind ? 'Avg tier' : 'Score'}</div>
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
                </button>
            ) : (
                <div className="rounded-xl border border-white/10 p-3 text-center text-gray-500 text-[10px]">Every jungler in your roster is banned or picked.</div>
            )}

            {alts.length > 0 && (
                <div>
                    <div className="text-[9px] font-bold uppercase tracking-widest text-gray-400 mb-1">Alternatives</div>
                    <div className="space-y-1">
                        {alts.map((r, i) => (
                            <button key={r.name} onClick={() => onDetail(r.name)} className="w-full flex items-center gap-2 rounded-lg bg-slate-800/70 border border-white/5 px-1.5 py-1 active:bg-slate-700">
                                <span className="text-[9px] text-gray-500 w-3">{i + 2}</span>
                                <Avatar name={r.name} size={22} images={data.customImages} />
                                <span className="flex-1 text-left text-[11px] text-white truncate">{r.name}</span>
                                <span className="flex gap-0.5">{r.vs.map((v) => <TierChip key={v.enemy} tier={v.tier} faded={!v.known} />)}</span>
                                <span className="font-mono text-[11px] text-cyan-400 w-7 text-right">{r.score}</span>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {recs.unavailable.length > 0 && (
                <div className="text-[9px] text-gray-500 leading-snug">
                    Unavailable: {recs.unavailable.map((u) => `${u.name} (${ZONE_META[u.zone].short.toLowerCase()})`).join(', ')}
                </div>
            )}

            <div className="flex gap-1 pt-1">
                <button onClick={onReset} className="flex-1 py-1.5 rounded-lg bg-slate-800 border border-white/10 text-[10px] font-bold uppercase text-gray-300 flex items-center justify-center gap-1 active:bg-slate-700">
                    <Icons.RotateCcw size={11} /> New draft
                </button>
                <button onClick={() => native('openApp')} className="flex-1 py-1.5 rounded-lg bg-slate-800 border border-white/10 text-[10px] font-bold uppercase text-gray-300 flex items-center justify-center gap-1 active:bg-slate-700">
                    <XIcons.External size={11} /> Open app
                </button>
            </div>
            <div className="text-[9px] text-gray-600 text-center">Tap a hero to remove it · tap a pick for matchup notes</div>
        </div>
    );
}

// ------------------------------------------------------------------ add heroes by tapping
function AddView({ target, setTarget, draft, data, onAdd, onDone }) {
    const [query, setQuery] = useState('');
    const [role, setRole] = useState('All');
    const placed = {};
    ZONES.forEach((z) => draft[z].forEach((h) => { placed[h.name] = z; }));
    let heroes = ALL_HEROES.filter((h) => h.name !== 'Unpicked');
    data.junglerList.forEach((n) => { if (!heroes.find((h) => h.name === n)) heroes.push({ name: n, role: HERO_ROLES.JUNGLE }); });
    if (role !== 'All') heroes = heroes.filter((h) => h.role === role || (role === HERO_ROLES.JUNGLE && data.junglerList.includes(h.name)));
    if (query) heroes = heroes.filter((h) => normKey(h.name).includes(normKey(query)));
    heroes = [...heroes].sort((a, b) => a.name.localeCompare(b.name));

    return (
        <div className="flex flex-col h-full animate-fadeIn">
            <div className="p-2 space-y-1.5 border-b border-white/10 bg-slate-900/80">
                <div className="flex gap-1">
                    {ZONES.map((z) => (
                        <button key={z} onClick={() => setTarget(z)} className={`flex-1 py-1 rounded-md text-[10px] font-bold uppercase border ${target === z ? `${ZONE_META[z].btn} border-transparent text-white` : 'bg-slate-800 border-white/10 text-gray-400'}`}>
                            {ZONE_META[z].short} {draft[z].length}/{ZONE_META[z].cap}
                        </button>
                    ))}
                    <button onClick={onDone} className="px-2 rounded-md bg-cyan-600 text-white text-[10px] font-bold uppercase">Done</button>
                </div>
                <div className="relative">
                    <Icons.Search size={12} className="absolute left-2 top-2 text-gray-500" />
                    <input
                        value={query}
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
            <div className="flex-1 overflow-y-auto scrollbar-hide p-2 grid grid-cols-5 gap-1 content-start">
                {heroes.map((h) => {
                    const z = placed[h.name];
                    return (
                        <button key={h.name} onClick={() => onAdd(target, h.name)} className={`flex flex-col items-center rounded-lg py-1 border ${z ? `${ZONE_META[z].border} ${ZONE_META[z].fill}` : 'border-transparent active:bg-slate-700'}`}>
                            <Avatar name={h.name} size={36} images={data.customImages} />
                            <span className="text-[9px] text-gray-300 mt-0.5 truncate w-full text-center px-0.5">{h.name}</span>
                            {z && <span className={`text-[7px] uppercase font-bold ${ZONE_META[z].text}`}>{ZONE_META[z].short}</span>}
                        </button>
                    );
                })}
                {heroes.length === 0 && <div className="col-span-5 text-center text-gray-500 text-[10px] py-6">No hero matches &ldquo;{query}&rdquo;</div>}
            </div>
        </div>
    );
}

// ------------------------------------------------------------------ matchup detail
function DetailView({ name, recs, data, onBack }) {
    const row = recs.rows.find((r) => r.name === name);
    const mu = data.matchupData[name] || {};
    const vs = row && row.vs.length ? row.vs : Object.entries(mu).map(([enemy, m]) => ({ enemy, tier: m.tier, known: true, note: m.quickNote, comment: m.comment }));
    return (
        <div className="p-2 space-y-2 animate-fadeIn">
            <button onClick={onBack} className="flex items-center gap-1 text-[10px] text-cyan-400 uppercase font-bold"><XIcons.Back size={12} /> Back</button>
            <div className="flex items-center gap-2">
                <Avatar name={name} size={48} images={data.customImages} />
                <div>
                    <div className="text-lg font-black text-white leading-tight">{name}</div>
                    {row && <div className="text-[10px] text-gray-400">{recs.blind ? 'Avg tier' : 'Score'} <span className="text-cyan-400 font-mono">{row.score}</span>{row.conf != null && <> · {row.conf}% confidence</>}</div>}
                </div>
            </div>
            {vs.length === 0 && <div className="text-[10px] text-gray-500">No matchups ranked for {name} yet.</div>}
            {vs.map((v) => (
                <div key={v.enemy} className="rounded-lg bg-slate-800/70 border border-white/5 p-1.5">
                    <div className="flex items-center gap-1.5">
                        <Avatar name={v.enemy} size={22} images={data.customImages} />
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

// ------------------------------------------------------------------ calibration / settings
const pct = (v) => `${(v * 100).toFixed(2)}%`;
const zoneStyle = (r) => ({ left: pct(r.x0), top: pct(r.y0), width: pct(r.x1 - r.x0), height: pct(r.y1 - r.y0) });
const boxStyle = (b) => ({ left: pct(b[0]), top: pct(b[1]), width: pct(b[2] - b[0]), height: pct(b[3] - b[1]) });

const Slider = ({ label, value, onChange }) => (
    <label className="flex items-center gap-1.5 text-[10px] text-gray-400">
        <span className="w-11 shrink-0">{label}</span>
        <input type="range" min="0" max="100" value={Math.round(value * 100)} onChange={(e) => onChange(Number(e.target.value) / 100)} className="flex-1 accent-cyan-500" />
        <span className="w-6 text-right font-mono text-gray-300">{Math.round(value * 100)}</span>
    </label>
);

function CalibrateView({ settings, setSettings, capture, snapshot, heroIndex, lastScan, onBack }) {
    const zones = settings.zones;
    const [editing, setEditing] = useState('enemy');
    const found = useMemo(() => (snapshot ? detectHeroes(snapshot, zones, heroIndex) : []), [snapshot, zones, heroIndex]);
    const setZone = (z, key, val) => setSettings((s) => {
        const r = { ...s.zones[z], [key]: val };
        if (key === 'x0' && r.x0 > r.x1) r.x1 = r.x0;
        if (key === 'x1' && r.x1 < r.x0) r.x0 = r.x1;
        if (key === 'y0' && r.y0 > r.y1) r.y1 = r.y0;
        if (key === 'y1' && r.y1 < r.y0) r.y0 = r.y1;
        return { ...s, zones: { ...s.zones, [z]: r } };
    });
    const swapSides = () => setSettings((s) => ({ ...s, zones: { ...s.zones, ally: s.zones.enemy, enemy: s.zones.ally } }));
    const resetZones = () => setSettings((s) => ({ ...s, zones: DEFAULT_ZONES }));
    const z = zones[editing];

    return (
        <div className="p-2 space-y-2 animate-fadeIn">
            <button onClick={onBack} className="flex items-center gap-1 text-[10px] text-cyan-400 uppercase font-bold"><XIcons.Back size={12} /> Back</button>

            <div className={`rounded-lg border p-2 text-[10px] leading-snug ${capture.available ? 'border-green-500/30 bg-green-500/10 text-green-300' : 'border-yellow-500/30 bg-yellow-500/10 text-yellow-200'}`}>
                {capture.available
                    ? <>Screen reading is <b>on</b>. {lastScan && lastScan.t ? `Last scan ${Math.max(0, Math.round((Date.now() - lastScan.t) / 1000))}s ago: ${lastScan.error ? lastScan.error : `${lastScan.lines} text lines, ${lastScan.matched} hero names`}.` : 'Waiting for the first scan…'}</>
                    : <>Screen reading is <b>off</b>, so only manual input works.
                        <button onClick={() => native('requestCapture')} className="block mt-1.5 w-full py-1.5 rounded-md bg-cyan-600 text-white font-bold uppercase text-[10px]">Turn on screen reading</button></>}
            </div>

            <div className="rounded-lg bg-slate-800/60 border border-white/5 px-2 py-1">
                <Toggle on={settings.autoScan} onChange={(v) => setSettings((s) => ({ ...s, autoScan: v }))} label="Auto-scan the draft" hint="Reads the screen every ~1s during a draft, slower otherwise." />
                <Toggle on={settings.autoReset} onChange={(v) => setSettings((s) => ({ ...s, autoReset: v }))} label="Auto-clear for a new draft" hint="Starts a fresh draft when heroes show up after 3+ minutes of nothing." />
            </div>

            <div className="text-[9px] font-bold uppercase tracking-widest text-gray-400">Detection zones</div>
            <div className="text-[10px] text-gray-400 leading-snug">
                Open a draft in game, tap <b>Snapshot</b>, then move the boxes over where the game shows the enemy picks, your team&apos;s picks and the bans. Green boxes are hero names that were read.
            </div>
            <button onClick={() => native('requestSnapshot')} disabled={!capture.available} className="w-full py-1.5 rounded-md bg-slate-700 border border-white/10 text-white text-[10px] font-bold uppercase flex items-center justify-center gap-1 disabled:opacity-40">
                <XIcons.Camera size={12} /> Snapshot the screen
            </button>

            <div className="relative w-full rounded-md overflow-hidden border border-white/10 bg-slate-900" style={{ aspectRatio: snapshot ? `${snapshot.w} / ${snapshot.h}` : '20 / 9' }}>
                {snapshot && snapshot.img && <img src={snapshot.img} alt="" className="absolute inset-0 w-full h-full" />}
                {ZONES.map((k) => (
                    <div key={k} className={`absolute border-2 ${ZONE_META[k].border} ${ZONE_META[k].fill} ${editing === k ? '' : 'opacity-50'}`} style={zoneStyle(zones[k])}>
                        <span className={`absolute left-0.5 top-0 text-[8px] font-bold uppercase ${ZONE_META[k].text}`}>{ZONE_META[k].short}</span>
                    </div>
                ))}
                {snapshot && snapshot.lines.map((l, i) => <div key={i} className="absolute border border-white/30" style={boxStyle(l.b)} />)}
                {found.map((f, i) => <div key={`f${i}`} className={`absolute border-2 ${f.zone ? 'border-green-400' : 'border-gray-400'}`} style={boxStyle(f.b)} />)}
            </div>

            <div className="flex gap-1">
                {ZONES.map((k) => (
                    <button key={k} onClick={() => setEditing(k)} className={`flex-1 py-1 rounded-md text-[10px] font-bold uppercase border ${editing === k ? `${ZONE_META[k].btn} border-transparent text-white` : 'bg-slate-800 border-white/10 text-gray-400'}`}>{ZONE_META[k].short}</button>
                ))}
            </div>
            <div className="space-y-0.5">
                <Slider label="Left" value={z.x0} onChange={(v) => setZone(editing, 'x0', v)} />
                <Slider label="Right" value={z.x1} onChange={(v) => setZone(editing, 'x1', v)} />
                <Slider label="Top" value={z.y0} onChange={(v) => setZone(editing, 'y0', v)} />
                <Slider label="Bottom" value={z.y1} onChange={(v) => setZone(editing, 'y1', v)} />
            </div>
            <div className="flex gap-1">
                <button onClick={swapSides} className="flex-1 py-1 rounded-md bg-slate-800 border border-white/10 text-[10px] text-gray-300 uppercase font-bold">Swap ally/enemy</button>
                <button onClick={resetZones} className="flex-1 py-1 rounded-md bg-slate-800 border border-white/10 text-[10px] text-gray-300 uppercase font-bold">Reset zones</button>
            </div>

            {snapshot && (
                <div className="space-y-1">
                    <div className="text-[9px] font-bold uppercase tracking-widest text-gray-400">Heroes read in snapshot ({found.length})</div>
                    {found.length === 0 && <div className="text-[10px] text-gray-500">No hero names found in the text on screen.</div>}
                    <div className="flex flex-wrap gap-1">
                        {found.map((f, i) => (
                            <span key={i} className={`text-[10px] px-1.5 py-0.5 rounded border ${f.zone ? `${ZONE_META[f.zone].border} ${ZONE_META[f.zone].text}` : 'border-white/10 text-gray-500'}`}>
                                {f.name}{f.exact ? '' : '≈'} · {f.zone ? ZONE_META[f.zone].short : 'no zone'}
                            </span>
                        ))}
                    </div>
                    <details className="text-[10px] text-gray-400">
                        <summary className="uppercase text-[9px] font-bold tracking-widest">All text read ({snapshot.lines.length} lines)</summary>
                        <div className="mt-1 max-h-40 overflow-y-auto font-mono text-[9px] leading-snug bg-black/30 rounded p-1">
                            {snapshot.lines.map((l, i) => <div key={i}>{l.t}</div>)}
                        </div>
                    </details>
                </div>
            )}

            <button onClick={() => native('stop')} className="w-full py-1.5 rounded-md bg-red-900/40 border border-red-500/30 text-red-300 text-[10px] font-bold uppercase flex items-center justify-center gap-1">
                <XIcons.Power size={12} /> Stop overlay
            </button>
        </div>
    );
}

// ------------------------------------------------------------------ app
function OverlayApp() {
    const [data, setData] = useState(loadData);
    const [settings, setSettings] = useState(loadSettings);
    const [manual, setManual] = useState(emptyManual);
    const [auto, setAuto] = useState(emptyAuto);
    const [suppressed, setSuppressed] = useState([]);
    const [capture, setCapture] = useState(lastCaptureState);
    const [lastScan, setLastScan] = useState(null);
    const [snapshot, setSnapshot] = useState(null);
    const [view, setView] = useState('main');
    const [addTarget, setAddTarget] = useState('enemy');
    const [detail, setDetail] = useState(null);
    const [mode, setMode] = useState('idle'); // active | idle | done
    const lastDetectAt = useRef(0);
    const doneAt = useRef(0);

    const heroIndex = useMemo(() => buildHeroIndex(data.junglerList), [data.junglerList]);
    const draft = useMemo(() => composeDraft(manual, auto, suppressed), [manual, auto, suppressed]);
    const recs = useMemo(() => recommend(draft, data), [draft, data]);
    const hasData = Object.keys(data.matchupData).length > 0;

    useEffect(() => { localStorage.setItem(KEYS.settings, JSON.stringify(settings)); }, [settings]);
    useEffect(() => { native('setBadge', badgeText(recs, draft)); }, [recs, draft]);

    const modeFor = (enemyCount, now) => {
        if (enemyCount >= 5) return 'done';
        return lastDetectAt.current && now - lastDetectAt.current < ACTIVE_WINDOW_MS ? 'active' : 'idle';
    };
    useEffect(() => {
        const m = modeFor(draft.enemy.length, Date.now());
        if (m === 'done' && mode !== 'done') doneAt.current = Date.now();
        setMode(m);
    }, [draft.enemy.length]);
    useEffect(() => {
        const interval = mode === 'active' ? settings.intervalMs : mode === 'done' ? DONE_MS : IDLE_MS;
        native('setAutoScan', !!(settings.autoScan && capture.available), interval);
    }, [settings.autoScan, settings.intervalMs, mode, capture.available]);

    const resetDraft = () => {
        setManual(emptyManual());
        setAuto(emptyAuto());
        setSuppressed([]);
        lastDetectAt.current = 0;
        doneAt.current = 0;
        setMode('idle');
    };

    useBus('capture', (c) => setCapture(c || { available: false }));
    useBus('shown', () => setData(loadData()));
    useBus('snapshot', (snap) => setSnapshot(snap && snap.lines ? snap : null));
    useEffect(() => {
        const onStorage = () => setData(loadData());
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
    }, []);

    useBus('scan', (scan) => {
        const now = Date.now();
        if (!scan || scan.error || !Array.isArray(scan.lines)) {
            setLastScan({ t: now, error: (scan && scan.error) || 'scan failed' });
            return;
        }
        // one vote per hero per zone per scan
        const seen = new Map();
        detectHeroes(scan, settings.zones, heroIndex).forEach((f) => {
            if (!f.zone) return;
            const key = `${f.zone}:${f.name}`;
            const prev = seen.get(key);
            if (!prev || (f.exact && !prev.exact)) seen.set(key, f);
        });
        const found = [...seen.values()];
        setLastScan({ t: now, lines: scan.lines.length, matched: found.length });
        if (!found.length) {
            setMode((m) => (m === 'active' && now - lastDetectAt.current >= ACTIVE_WINDOW_MS ? 'idle' : m));
            return;
        }

        let baseAuto = auto;
        let baseManual = manual;
        let baseSuppressed = suppressed;
        const gapSinceLast = lastDetectAt.current ? now - lastDetectAt.current : 0;
        const freshDraft = settings.autoReset && (
            (mode === 'done' && now - doneAt.current > AUTO_RESET_GAP_MS) ||
            (mode !== 'done' && gapSinceLast > AUTO_RESET_GAP_MS)
        );
        if (freshDraft) {
            baseAuto = emptyAuto();
            baseManual = emptyManual();
            baseSuppressed = [];
            setManual(baseManual);
            setSuppressed(baseSuppressed);
            doneAt.current = 0;
        } else if (mode === 'done') {
            return; // draft is complete: ignore stray names during the match
        }

        lastDetectAt.current = now;
        const next = { enemy: { ...baseAuto.enemy }, ban: { ...baseAuto.ban }, ally: { ...baseAuto.ally } };
        found.forEach((f) => {
            const prev = next[f.zone][f.name] || { n: 0, exact: false };
            next[f.zone][f.name] = { n: prev.n + 1, exact: prev.exact || f.exact };
        });
        setAuto(next);
        const enemyCount = composeDraft(baseManual, next, baseSuppressed).enemy.length;
        setMode(enemyCount >= 5 ? 'done' : 'active');
        if (enemyCount >= 5) doneAt.current = now;
    });

    const addHero = (zone, name) => {
        setManual((m) => {
            const next = { enemy: m.enemy.filter((n) => n !== name), ban: m.ban.filter((n) => n !== name), ally: m.ally.filter((n) => n !== name) };
            if (!m[zone].includes(name)) next[zone] = [...next[zone], name];
            return next;
        });
        setSuppressed((s) => s.filter((n) => n !== name));
    };
    const removeHero = (zone, h) => {
        if (h.src === 'manual') setManual((m) => ({ ...m, [zone]: m[zone].filter((n) => n !== h.name) }));
        else setSuppressed((s) => (s.includes(h.name) ? s : [...s, h.name]));
    };

    const scanLabel = !capture.available ? 'manual' : !settings.autoScan ? 'paused' : mode === 'active' ? 'reading draft' : mode === 'done' ? 'draft done' : 'watching';
    const dot = !capture.available ? 'bg-gray-500' : !settings.autoScan ? 'bg-yellow-500' : mode === 'active' ? 'bg-green-400 animate-pulse' : 'bg-green-700';

    return (
        <div className="h-screen w-full flex flex-col bg-slate-950/95 text-gray-100 text-[11px] select-none">
            <div className="flex items-center gap-1.5 px-2 py-1 border-b border-white/10 bg-slate-900 shrink-0">
                <span className="font-black tracking-wider text-white text-[12px]">JUNGLER<span className="text-cyan-400">OS</span></span>
                <span className="flex items-center gap-1 text-[9px] text-gray-400 uppercase tracking-wide">
                    <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />{scanLabel}
                </span>
                <span className="flex-1" />
                <IconBtn onClick={() => (capture.available ? native('scanNow') : native('requestCapture'))} title="Scan now"><XIcons.Scan size={13} /></IconBtn>
                <IconBtn onClick={() => { setAddTarget('enemy'); setView(view === 'add' ? 'main' : 'add'); }} title="Add heroes" active={view === 'add'}><Icons.Plus size={13} /></IconBtn>
                <IconBtn onClick={() => setView(view === 'calibrate' ? 'main' : 'calibrate')} title="Settings" active={view === 'calibrate'}><XIcons.Settings size={13} /></IconBtn>
            </div>
            <div className="flex-1 overflow-y-auto scrollbar-hide">
                {view === 'main' && (
                    <MainView
                        draft={draft}
                        recs={recs}
                        data={data}
                        hasData={hasData}
                        onRemove={removeHero}
                        onAdd={(z) => { setAddTarget(z); setView('add'); }}
                        onDetail={(n) => { setDetail(n); setView('detail'); }}
                        onReset={resetDraft}
                    />
                )}
                {view === 'add' && <AddView target={addTarget} setTarget={setAddTarget} draft={draft} data={data} onAdd={addHero} onDone={() => setView('main')} />}
                {view === 'detail' && detail && <DetailView name={detail} recs={recs} data={data} onBack={() => setView('main')} />}
                {view === 'calibrate' && (
                    <CalibrateView settings={settings} setSettings={setSettings} capture={capture} snapshot={snapshot} heroIndex={heroIndex} lastScan={lastScan} onBack={() => setView('main')} />
                )}
            </div>
        </div>
    );
}

ReactDOM.createRoot(document.getElementById('root')).render(<OverlayApp />);
