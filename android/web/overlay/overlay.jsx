/* JunglerOS in-game overlay: the floating panel shown over Mobile Legends.
 *
 * Built with Vite from the app's own modules and styles (src/): heroes, saved data (jungleros_data_v2), tier lists,
 * scoring, themes and components are the same code the app runs, so the overlay looks and ranks like the Draft
 * screen. window.JOSVision (vision.js, a plain script loaded first) recognises heroes by their picture.
 *
 * Everything on the board comes from the screen by itself: picks and bans of both teams, how many bans there are,
 * who picks first and the enemy jungler (src/lib/screenDraft.js). Tapping a slot fixes it, and teaches the picture.
 *
 * The Android side (OverlayService.kt) exposes `window.Overlay` and sends screen images to `window.JOS.onFrame`.
 * Saved data is read from the same localStorage the app writes, so edits in the app show up here.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import '../../../src/fonts.css';
import '../../../src/index.css';
import './overlay.css';
import { HERO_BY_ID, HEROES } from '../../../src/data/heroes.js';
import { JUNGLE_META } from '../../../src/data/meta.js';
import { findHeroId } from '../../../src/lib/heroIds.js';
import { filterHeroes } from '../../../src/lib/heroFilter.js';
import { DEFAULT_DRAFT_PREFERENCES, isDraftPreferences, normalizeDraftPreferences } from '../../../src/lib/draft.js';
import { STORAGE_KEYS, loadSave } from '../../../src/lib/saveData.js';
import { scoreJunglers } from '../../../src/lib/scoring.js';
import { detectBanCount, emptySlots, guessEnemyJungler, inferFirstPick, isFreshBoard, mergeSlots } from '../../../src/lib/screenDraft.js';
import { allEffectiveTiers } from '../../../src/lib/skillGroups.js';
import { hasNoRatings } from '../../../src/lib/starterPack.js';
import { createSafeStorage } from '../../../src/lib/storage.js';
import { Icon, Icons } from '../../../src/components/Icons.jsx';
import { heroImages, heroName } from '../../../src/components/HeroAvatar.jsx';
import { LaneChips, SearchField, Switch, TierChip } from '../../../src/components/ui.jsx';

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
// The panel only takes the keyboard while a text box is focused, so the game keeps its touches otherwise.
const isTextBox = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.type !== 'range';
document.addEventListener('focusin', (e) => { if (isTextBox(e.target)) native('setKeyboard', true); });
document.addEventListener('focusout', (e) => { if (isTextBox(e.target)) native('setKeyboard', false); });

const XIcons = {
    Camera: (p) => <Icon {...p} path={<><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></>} />,
    External: (p) => <Icon {...p} path={<><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></>} />,
    Power: (p) => <Icon {...p} path={<><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/></>} />,
    Back: (p) => <Icon {...p} path={<path d="m15 18-6-6 6-6"/>} />,
};

// ------------------------------------------------------------------ saved data
const SETTINGS_KEY = 'jos_overlay_settings_v2';
const readJSON = (key, fallback) => {
    try {
        const v = localStorage.getItem(key);
        return v ? JSON.parse(v) : fallback;
    } catch (e) {
        return fallback;
    }
};
// The app's saved data and draft settings, read the way the app reads them (an older save is upgraded the same way).
const loadData = () => {
    const storage = createSafeStorage(() => window.localStorage);
    let data;
    try {
        ({ data } = loadSave(storage));
    } catch (e) {
        data = { version: 2, junglers: [], matchups: {} };
    }
    const prefs = normalizeDraftPreferences(storage.read(STORAGE_KEYS.preferences, DEFAULT_DRAFT_PREFERENCES, isDraftPreferences));
    return { save: data, prefs, tiersByJungler: allEffectiveTiers(data) };
};
const loadSettings = () => {
    const s = readJSON(SETTINGS_KEY, {}) || {};
    return {
        autoScan: s.autoScan !== false,
        autoLearn: s.autoLearn !== false,
        layout: { ...V.DEFAULT_LAYOUT, ...(s.layout || {}) },
        landmark: s.landmark || V.DEFAULT_LANDMARK,
    };
};

const ALL_HERO_IDS = HEROES.map((hero) => hero.id);
const lanesOf = (id) => (HERO_BY_ID[id] ? HERO_BY_ID[id].lanes : []);
// Screen groups (vision.js) and the draft's groups (src/lib/draft.js).
const SCREEN_TO_DRAFT = { pickE: 'enemy', pickA: 'ally', banA: 'allyBans', banE: 'enemyBans' };
const DRAFT_TO_SCREEN = { enemy: 'pickE', ally: 'pickA', allyBans: 'banA', enemyBans: 'banE' };
const SLOT_NAMES = { enemy: 'Enemy pick', ally: 'Your pick', allyBans: 'Your ban', enemyBans: 'Enemy ban' };
const GROUP_NAMES = { pickE: 'Enemy picks', pickA: 'Your team', banA: 'Your bans', banE: 'Enemy bans' };
const TEAM_NAMES = { ally: 'Your team', enemy: 'Enemy' };

const ACTIVE_MS = 700; // while the draft screen is showing
const IDLE_MS = 2000; // otherwise (the app also pauses screen mirroring between these scans)
const VISIBLE_HOLD_MS = 15000;
const PICKS_SHOWN = 5;

const isHero = (label) => !!label && label !== V.EMPTY && label !== V.UNKNOWN;
const isFilled = (slot) => !slot.covered && (isHero(slot.label) || slot.label === V.UNKNOWN);

// What one look at the screen says about the draft order: picks on each side (named or not, not counting a slot
// still choosing) and which side is choosing right now.
const firstPickClue = (slots) => {
    const count = (group) => slots.filter((s) => s.group === group && isFilled(s) && !s.picking).length;
    const glowing = (group) => slots.some((s) => s.group === group && s.picking);
    if (slots.some((s) => s.kind !== 'ban' && s.covered)) return null; // part of the board is behind the panel
    return { ally: count('pickA'), enemy: count('pickE'), picking: { ally: glowing('pickA'), enemy: glowing('pickE') } };
};

const badgeText = (scoring, board, hasData) => {
    const any = Object.values(board).some((list) => list.some(Boolean));
    if (!any) return '';
    if (!hasData) return 'No matchups yet';
    const list = scoring.mode === 'waiting' ? scoring.blind : scoring.ranked;
    const [a, b] = list;
    if (!a) return '';
    return scoring.mode === 'waiting' ? `${heroName(a.id)} · blind pick` : b ? `${heroName(a.id)} ${Math.round(a.total)} · ${heroName(b.id)} ${Math.round(b.total)}` : `${heroName(a.id)} ${Math.round(a.total)}`;
};

// ------------------------------------------------------------------ small pieces
// The hero's portrait, then the wiki icon, then a picture learned from the screen (works offline), then initials.
function Avatar({ heroId, extra, className = '' }) {
    const pics = [...heroImages(heroId), extra].filter(Boolean);
    const [failed, setFailed] = useState(0);
    useEffect(() => { setFailed(0); }, [heroId, extra]);
    const src = pics[failed];
    return (
        <div className={`relative overflow-hidden bg-ink-4 flex items-center justify-center shrink-0 ${className}`}>
            {src ? <img src={src} alt={heroName(heroId)} draggable={false} referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={() => setFailed((n) => n + 1)} />
                : <span className="label text-fg-muted">{heroName(heroId).substring(0, 2)}</span>}
        </div>
    );
}

const MetaTag = ({ tier }) => (tier ? <span title={`Meta tier ${tier}`} className={`t-${tier} label text-[10px] px-1 shrink-0`}>META {tier}</span> : null);

const BackButton = ({ onClick }) => (
    <button type="button" onClick={onClick} className="btn btn-quiet !min-h-[1.75rem] !px-1.5 -ml-1"><XIcons.Back size={14} /> Back</button>
);

// ------------------------------------------------------------------ picks
function TopPicks({ scoring, hasData, enemyCount, metaOn, thumbs, onOpen }) {
    if (!hasData) {
        return (
            <div className="panel border-accent p-2.5 space-y-1.5">
                <p className="display text-lg">Nothing rated yet</p>
                <p className="text-xs text-fg-muted leading-snug">Picks are ranked from your tier lists. Open the app: it loads the starter pack by itself, or tap Settings › Load starter pack.</p>
                <button type="button" onClick={() => native('openApp')} className="btn btn-primary w-full !min-h-[2rem]">Open the app</button>
            </div>
        );
    }
    const blind = scoring.mode === 'waiting';
    const list = (blind ? scoring.blind : scoring.ranked) || [];
    const [top, ...rest] = list.slice(0, PICKS_SHOWN);
    if (!top) return <div className="panel p-3 text-center text-xs text-fg-muted">Every jungler in your roster is picked or banned.</div>;
    return (
        <div className="space-y-1">
            <button type="button" onClick={() => onOpen(top.id)} className="w-full text-left panel border-accent p-2 flex items-center gap-2 active:bg-ink-3">
                <Avatar heroId={top.id} extra={thumbs[heroName(top.id)]} className="w-12 h-12" />
                <div className="min-w-0 flex-1">
                    <div className="label text-[11px] text-accent">{blind ? 'Blind pick' : 'Top pick'}</div>
                    <div className="flex items-center gap-1.5 min-w-0">
                        <span className="display text-xl truncate">{heroName(top.id)}</span>
                        <MetaTag tier={top.meta} />
                    </div>
                    {blind ? (
                        <div className="text-[11px] text-fg-muted truncate">{top.rated ? `Tier list avg ${Math.round(top.overall)}` : 'No ratings yet'}{top.comfort ? ` · comfort ${top.comfort}` : ''}</div>
                    ) : (
                        <div className="flex gap-1 mt-0.5 overflow-hidden">
                            {top.matchups.map((m) => (
                                <span key={m.enemyId} className="flex items-center gap-0.5 shrink-0">
                                    <Avatar heroId={m.enemyId} className="w-4 h-4" />
                                    <TierChip tier={m.tier} size="sm" />
                                </span>
                            ))}
                        </div>
                    )}
                </div>
                <span className="display text-3xl shrink-0">{Math.round(top.total)}</span>
            </button>
            {rest.map((entry, i) => (
                <button key={entry.id} type="button" onClick={() => onOpen(entry.id)} className="w-full flex items-center gap-2 border border-line bg-ink-3 px-1.5 py-1 text-left active:bg-ink-4">
                    <span className="label text-fg-faint w-3 text-center shrink-0">{i + 2}</span>
                    <Avatar heroId={entry.id} extra={thumbs[heroName(entry.id)]} className="w-7 h-7" />
                    <span className="font-semibold text-sm truncate flex-1">{heroName(entry.id)}</span>
                    <MetaTag tier={entry.meta} />
                    <span className="display text-lg w-8 text-right shrink-0">{Math.round(entry.total)}</span>
                </button>
            ))}
            {blind && enemyCount === 0 && (
                <p className="text-[11px] text-fg-faint leading-snug px-0.5">No enemy picks yet: ranked on each jungler&apos;s whole tier list and your comfort{metaOn ? `, plus the meta (patch ${JUNGLE_META.patch})` : ''}.</p>
            )}
        </div>
    );
}

// Heroes on screen it couldn't name yet don't count in the picks above: an unnamed enemy isn't countered, and an
// unnamed ban or ally pick could be the very jungler at the top. One tap names the first one.
function UnnamedNote({ unnamed, banCount, onName }) {
    const enemy = unnamed.enemy.length;
    const bans = unnamed.allyBans.filter((i) => i < banCount).length + unnamed.enemyBans.filter((i) => i < banCount).length;
    const ally = unnamed.ally.length;
    if (!enemy && !bans && !ally) return null;
    const parts = [];
    if (enemy) parts.push(`${enemy} enemy pick${enemy > 1 ? 's' : ''}`);
    if (bans) parts.push(`${bans} ban${bans > 1 ? 's' : ''}`);
    if (ally) parts.push(`${ally} of your team`);
    const first = enemy ? ['enemy', unnamed.enemy[0]]
        : unnamed.allyBans.some((i) => i < banCount) ? ['allyBans', unnamed.allyBans.find((i) => i < banCount)]
            : unnamed.enemyBans.some((i) => i < banCount) ? ['enemyBans', unnamed.enemyBans.find((i) => i < banCount)]
                : ['ally', unnamed.ally[0]];
    return (
        <button type="button" onClick={() => onName(first[0], first[1])} className="w-full flex items-center gap-1.5 border border-accent bg-ink-3 px-2 py-1 text-left active:bg-ink-4">
            <span className="display text-accent text-base leading-none shrink-0">?</span>
            <span className="text-[11px] leading-snug flex-1 min-w-0">
                <span className="text-fg">Not named yet: {parts.join(', ')}.</span>{' '}
                <span className="text-fg-muted">{enemy ? 'Not countered in these picks' : 'Could be one of these picks'} until named. Tap to name.</span>
            </span>
        </button>
    );
}

// ------------------------------------------------------------------ board
// One slot: the hero it holds, or the picture on screen while it isn't named yet ("?").
function Slot({ slot, heroId, group, index, size, team, jungler, onTap, onToggleJungler, thumbs }) {
    const unknown = !heroId && slot && slot.label === V.UNKNOWN && !slot.covered;
    const glowing = slot && slot.picking;
    const isBan = group.endsWith('Bans');
    const border = heroId || unknown ? (team === 'enemy' ? 'border-enemy' : team === 'ally' ? 'border-ally' : 'border-line-strong') : 'border-dashed border-line-strong';
    return (
        <div className="min-w-0 flex flex-col items-center gap-0.5">
            <button type="button" onClick={() => onTap(group, index)} aria-label={`${SLOT_NAMES[group]} ${index + 1}: ${heroId ? heroName(heroId) : unknown ? `not named yet${slot.guess ? `, maybe ${slot.guess}` : ''}` : 'empty'}`}
                className={`relative border ${isBan ? '' : 'border-2'} ${border} bg-ink-2 overflow-hidden flex items-center justify-center ${glowing ? 'slot-active' : ''} ${slot && slot.covered ? 'opacity-40' : ''}`}
                style={{ width: size, height: size }}>
                {heroId ? (
                    <Avatar heroId={heroId} extra={(slot && slot.thumb) || thumbs[heroName(heroId)]} className={`w-full h-full ${isBan ? 'grayscale' : ''}`} />
                ) : unknown && slot.thumb ? (
                    <img src={slot.thumb} alt="" className="w-full h-full object-cover" />
                ) : isBan ? (
                    <Icons.X size={10} className="text-fg-faint" />
                ) : (
                    <span className="display text-fg-faint" style={{ fontSize: size * 0.36 }}>{index + 1}</span>
                )}
                {unknown && <span className="absolute inset-0 flex items-center justify-center display bg-black/40 text-white" style={{ fontSize: size * 0.42 }}>?</span>}
                {jungler && <span className="absolute bottom-0 inset-x-0 label text-[9px] text-center bg-accent text-accent-on">JG</span>}
            </button>
            {!isBan && (
                <span className="w-full text-center label text-[10px] normal-case tracking-normal text-fg-muted truncate" style={{ maxWidth: size + 6 }}>
                    {heroId ? heroName(heroId) : unknown ? (slot.guess ? `${slot.guess}?` : 'Tap to name') : ''}
                </span>
            )}
            {team === 'enemy' && heroId && (
                <button type="button" aria-pressed={jungler} onClick={() => onToggleJungler(heroId)} title="Their jungler: that matchup counts 1.5 times"
                    className={`label text-[9px] border px-1 ${jungler ? 'bg-accent border-accent text-accent-on' : 'border-line text-fg-faint'}`} style={{ width: size }}>JG</button>
            )}
        </div>
    );
}

function Board({ board, slots, banCount, firstPick, firstPickAuto, enemyJungler, junglerAuto, reading, onTap, onToggleJungler, onCycleFirstPick, thumbs }) {
    const screenSlot = (group, index) => slots.find((s) => s.group === DRAFT_TO_SCREEN[group] && s.i === index) || null;
    const row = (group, size, team) => (
        <div className="grid grid-cols-5 gap-1.5 justify-items-center">
            {board[group].map((heroId, index) => (
                <Slot key={index} slot={reading ? screenSlot(group, index) : null} heroId={heroId} group={group} index={index} size={size} team={team} thumbs={thumbs}
                    jungler={team === 'enemy' && heroId && heroId === enemyJungler} onTap={onTap} onToggleJungler={onToggleJungler} />
            ))}
        </div>
    );
    const bans = (group) => (
        <div className="flex gap-0.5">
            {board[group].slice(0, banCount).map((heroId, index) => (
                <Slot key={index} slot={reading ? screenSlot(group, index) : null} heroId={heroId} group={group} index={index} size={24} thumbs={thumbs} onTap={onTap} onToggleJungler={onToggleJungler} />
            ))}
        </div>
    );
    return (
        <div className="panel p-2 space-y-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                <button type="button" onClick={onCycleFirstPick} title="Tap if it's wrong" className="chip !min-h-[1.5rem] !px-1.5 !text-[11px]">
                    First pick: <span className="text-fg">{firstPick ? TEAM_NAMES[firstPick] : 'not yet'}</span>{firstPick && firstPickAuto ? ' · auto' : ''}
                </button>
                <span className="label text-[11px] text-fg-muted">{banCount} bans each</span>
                {enemyJungler && <span className="label text-[11px] text-fg-muted truncate">Their jungler: <span className="text-fg">{heroName(enemyJungler)}</span>{junglerAuto ? ' · auto' : ''}</span>}
            </div>
            <div className="space-y-1">
                <span className="tab-cut tab-cut-enemy !text-[11px] !py-0.5">Enemy</span>
                {row('enemy', 46, 'enemy')}
            </div>
            <div className="flex items-center justify-between gap-1" aria-label="Bans: yours on the left, the enemy's on the right">
                {bans('allyBans')}
                <span className="w-px self-stretch bg-line-strong" />
                {bans('enemyBans')}
            </div>
            <div className="space-y-1">
                <span className="tab-cut tab-cut-ally !text-[11px] !py-0.5">Your team</span>
                {row('ally', 38, 'ally')}
            </div>
        </div>
    );
}

// ------------------------------------------------------------------ hero picker: fix a slot, name a picture
function PickerSheet({ group, index, slot, current, taken, suggestions, canTeach, progress, onPick, onEmpty, onSkip, onClose, thumbs }) {
    const [lane, setLane] = useState('All');
    const [search, setSearch] = useState('');
    const heroes = filterHeroes(HEROES, { lane, search });
    const likely = suggestions.filter((x) => findHeroId(x.hero) && findHeroId(x.hero) !== current && !taken[findHeroId(x.hero)] && x.sim > 0.3).slice(0, 5);
    const tone = group === 'enemy' || group === 'enemyBans' ? 'tab-cut-enemy' : 'tab-cut-ally';
    return (
        <div className="fixed inset-0 z-40 bg-ink-2 flex flex-col animate-rise">
            <div className="p-2 space-y-1.5 border-b border-line">
                <div className="flex items-center gap-2">
                    <span className={`tab-cut ${tone} !text-[11px]`}>{SLOT_NAMES[group]} {index + 1}</span>
                    <span className="flex-1 text-right label text-[10px] text-fg-faint">{progress}</span>
                    {onSkip && <button type="button" onClick={onSkip} className="btn !min-h-[1.75rem] !px-2 !text-xs">Skip</button>}
                    <button type="button" onClick={onClose} aria-label="Close" className="btn btn-quiet !min-h-[1.75rem] !px-1.5"><Icons.X size={16} /></button>
                </div>
                {slot && slot.thumb && (
                    <div className="flex items-center gap-2">
                        <img src={slot.thumb} alt="" className={`w-12 h-12 object-cover border border-line-strong ${slot.kind === 'ban' ? 'rounded-full' : ''}`} />
                        <div className="min-w-0 flex-1 text-[11px] leading-snug">
                            <div className="font-semibold text-fg">{current ? `Not ${heroName(current)}?` : 'Who is this?'}</div>
                            <div className="text-fg-muted">{canTeach ? 'Name it once: this picture is known from now on.' : 'Pick the hero in this slot.'}</div>
                        </div>
                    </div>
                )}
                {likely.length > 0 && (
                    <div className="flex gap-1">
                        {likely.map((x) => (
                            <button key={x.hero} type="button" onClick={() => onPick(findHeroId(x.hero))} className="flex-1 min-w-0 border border-accent p-0.5 text-center active:bg-ink-4">
                                <Avatar heroId={findHeroId(x.hero)} extra={thumbs[x.hero]} className="w-full aspect-square" />
                                <span className="block text-[10px] truncate mt-0.5">{x.hero}</span>
                            </button>
                        ))}
                    </div>
                )}
                <SearchField value={search} onChange={setSearch} placeholder="Search hero" label="Search heroes" enterKeyHint="done" />
                <LaneChips value={lane} onChange={setLane} />
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto scroll-thin p-1.5">
                <button type="button" onClick={onEmpty} className="btn w-full !min-h-[1.75rem] !text-xs mb-1.5">{canTeach ? "It's empty / not a hero" : current ? 'Clear this slot' : 'Leave it empty'}</button>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(52px,1fr))] gap-1">
                    {heroes.map((hero) => {
                        const label = taken[hero.id];
                        return (
                            <button key={hero.id} type="button" onClick={() => onPick(hero.id)} className={`relative p-0.5 text-center ${label ? 'opacity-40' : 'active:bg-ink-4'}`}>
                                <Avatar heroId={hero.id} extra={thumbs[hero.name]} className={`w-full aspect-square ${label ? 'grayscale' : ''}`} />
                                <span className="block text-[10px] leading-tight text-fg-muted truncate mt-0.5">{hero.name}</span>
                                {label && <span className="absolute top-0.5 inset-x-0.5 label text-[9px] bg-ink text-fg">{label}</span>}
                            </button>
                        );
                    })}
                </div>
                {heroes.length === 0 && <p className="p-4 text-center text-xs text-fg-muted">No heroes match.</p>}
            </div>
        </div>
    );
}

// ------------------------------------------------------------------ one jungler's numbers
function DetailView({ heroId, scoring, data, thumbs, onBack }) {
    const blind = scoring.mode === 'waiting';
    const entry = (blind ? scoring.blind : scoring.entries).find((e) => e.id === heroId);
    const tiers = data.tiersByJungler[heroId] || {};
    const notes = data.save.matchups[heroId] || {};
    // Against the enemy picks when there are some; otherwise every hero rated for this jungler, best first.
    const rows = !blind && entry
        ? entry.matchups.map((m) => ({ enemyId: m.enemyId, tier: m.tier, note: m.quickNote, comment: m.comment }))
        : Object.entries(tiers)
            .map(([enemyId, rating]) => ({ enemyId, tier: rating.tier, note: (notes[enemyId] || {}).quickNote, comment: (notes[enemyId] || {}).comment }))
            .sort((a, b) => 'SABCD'.indexOf(a.tier) - 'SABCD'.indexOf(b.tier) || heroName(a.enemyId).localeCompare(heroName(b.enemyId)));
    const signed = (n) => `${n > 0 ? '+' : ''}${n}`;
    return (
        <div className="p-2 space-y-2 animate-fadeIn">
            <BackButton onClick={onBack} />
            <div className="panel p-2 flex items-center gap-2">
                <Avatar heroId={heroId} extra={thumbs[heroName(heroId)]} className="w-14 h-14" />
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5"><span className="display text-2xl truncate">{heroName(heroId)}</span><MetaTag tier={entry && entry.meta} /></div>
                    {entry && !blind && <div className="text-[11px] text-fg-muted">Matchups {Math.round(entry.matchupScore)} · comfort {Math.round(entry.comfortScore)}{entry.meta ? ` · meta ${signed(entry.metaPoints)}` : ''}</div>}
                    {entry && blind && <div className="text-[11px] text-fg-muted">Tier list avg {Math.round(entry.overall)} ({entry.rated} rated) · comfort {entry.comfort || '-'}{entry.meta ? ` · meta ${signed(entry.metaPoints)}` : ''}</div>}
                </div>
                {entry && <div className="text-right"><div className="label text-[10px] text-fg-faint">{blind ? 'Blind' : 'Viability'}</div><div className="display text-3xl">{Math.round(entry.total)}</div></div>}
            </div>
            {!entry && <p className="text-xs text-fg-muted">This jungler is picked or banned.</p>}
            {rows.length === 0 && <p className="text-xs text-fg-muted">No matchups rated for {heroName(heroId)} yet.</p>}
            {rows.map((row) => (
                <div key={row.enemyId} className="border border-line bg-ink-3 p-1.5">
                    <div className="flex items-center gap-1.5">
                        <Avatar heroId={row.enemyId} extra={thumbs[heroName(row.enemyId)]} className="w-6 h-6" />
                        <span className="flex-1 text-sm">vs {heroName(row.enemyId)}</span>
                        <TierChip tier={row.tier} size="sm" />
                        {!row.tier && <span className="text-[10px] text-fg-faint">unrated</span>}
                    </div>
                    {row.note && <div className="text-[11px] text-accent italic mt-1">&ldquo;{row.note}&rdquo;</div>}
                    {row.comment && <div className="text-[11px] text-fg-muted mt-1 whitespace-pre-wrap leading-snug">{row.comment}</div>}
                </div>
            ))}
        </div>
    );
}

// ------------------------------------------------------------------ settings / calibration
const pct = (v) => `${(v * 100).toFixed(3)}%`;
const BOX_TONE = { pickE: 'border-enemy', banE: 'border-enemy', pickA: 'border-ally', banA: 'border-ally' };

const Slider = ({ label, value, onChange }) => (
    <label className="flex items-center gap-1.5 text-[11px] text-fg-muted">
        <span className="w-11 shrink-0">{label}</span>
        <input type="range" min="0" max="1000" value={Math.round(value * 1000)} onChange={(e) => onChange(Number(e.target.value) / 1000)} className="flex-1" style={{ accentColor: 'var(--accent)' }} />
        <span className="w-8 text-right tabular-nums text-fg">{(value * 100).toFixed(1)}</span>
    </label>
);

function SettingsView({ settings, setSettings, capture, scan, snapshot, engine, learnedCount, library, onLearned, onBack }) {
    const [editing, setEditing] = useState('pickE');
    const [confirmStop, setConfirmStop] = useState(false);
    const layout = settings.layout;
    const box = layout[editing];
    const setBox = (key, val) => setSettings((s) => {
        engine.resetShift(editing); // moved by hand: no automatic correction on top
        const b = { ...s.layout[editing], [key]: val };
        if (b.x0 > b.x1) [b.x0, b.x1] = key === 'x0' ? [b.x0, b.x0] : [b.x1, b.x1];
        if (b.y0 > b.y1) [b.y0, b.y1] = key === 'y0' ? [b.y0, b.y0] : [b.y1, b.y1];
        return { ...s, layout: { ...s.layout, [editing]: b } };
    });
    const slotRects = (g) => {
        if (!snapshot) return [];
        return [0, 1, 2, 3, 4].map((i) => {
            const r = V.slotRect(g, layout[g], i, snapshot.w, snapshot.h);
            return { left: pct(r.x / snapshot.w), top: pct(r.y / snapshot.h), width: pct(r.w / snapshot.w), height: pct(r.h / snapshot.h) };
        });
    };
    const useColours = () => {
        const lm = engine.sampleLandmark(layout);
        if (lm) setSettings((s) => ({ ...s, landmark: lm }));
    };

    return (
        <div className="p-2 space-y-2 animate-fadeIn text-xs">
            <BackButton onClick={onBack} />
            <div className={`panel p-2 leading-snug ${capture.available ? 'border-good' : 'border-accent'}`}>
                {capture.available
                    ? <>Screen reading is <b>on</b>. {scan ? (scan.error ? scan.error : scan.visible ? `Draft screen found (${scan.lm}/8 checks), ${scan.ms} ms per read.` : `No draft screen right now (${scan.lm}/8 checks).`) : 'Waiting for the first image…'}</>
                    : <>Screen reading is <b>off</b>, so slots are filled by hand.
                        <button type="button" onClick={() => native('requestCapture')} className="btn btn-primary w-full mt-1.5 !min-h-[2rem]">Turn on screen reading</button></>}
            </div>

            <div className="panel p-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                    <div><div className="font-semibold text-fg">Read the draft automatically</div><div className="text-[11px] text-fg-muted">About every 0.7 s on the draft screen, every 2 s otherwise.</div></div>
                    <Switch label={settings.autoScan ? 'On' : 'Off'} checked={settings.autoScan} onChange={(v) => setSettings((s) => ({ ...s, autoScan: v }))} />
                </div>
                <div className="flex items-center justify-between gap-2">
                    <div><div className="font-semibold text-fg">Learn new skins by itself</div><div className="text-[11px] text-fg-muted">When a named enemy changes skin, remember the new picture.</div></div>
                    <Switch label={settings.autoLearn ? 'On' : 'Off'} checked={settings.autoLearn} onChange={(v) => setSettings((s) => ({ ...s, autoLearn: v }))} />
                </div>
            </div>

            <div className="panel p-2 leading-snug text-fg-muted">
                {library
                    ? <>Knows <b className="text-fg">{library.heroes}</b> heroes by sight: every ban icon and <b className="text-fg">{library.pictures.toLocaleString()}</b> skin pictures ({library.made}). A skin it doesn&apos;t know shows <b>?</b>: tap it and name it once.</>
                    : <>Built-in hero pictures aren&apos;t loaded, so heroes are known only once you name them.</>}
            </div>

            <button type="button" onClick={onLearned} className="panel w-full p-2 flex items-center justify-between text-left">
                <span className="font-semibold">Learned hero pictures</span>
                <span className="label text-accent">{learnedCount} · manage</span>
            </button>

            <div className="label text-fg-muted pt-1">Slot positions</div>
            <p className="text-[11px] text-fg-muted leading-snug">Already set for 20:9 phones. If slots show the wrong part of the screen: open a draft, tap Snapshot, then move each group&apos;s box until the small boxes sit on the ban icons and pick portraits.</p>
            <button type="button" onClick={() => native('requestSnapshot')} disabled={!capture.available} className="btn w-full !min-h-[2rem] disabled:opacity-40"><XIcons.Camera size={14} /> Snapshot the screen</button>
            <div className="relative w-full overflow-hidden border border-line bg-ink" style={{ aspectRatio: snapshot ? `${snapshot.w} / ${snapshot.h}` : '20 / 9' }}>
                {snapshot && <img src={snapshot.img} alt="" className="absolute inset-0 w-full h-full" />}
                {!snapshot && <div className="absolute inset-0 flex items-center justify-center text-[11px] text-fg-faint">No snapshot yet</div>}
                {V.GROUP_KEYS.map((g) => slotRects(g).map((st, i) => (
                    <div key={g + i} className={`absolute border ${BOX_TONE[g]} ${g === editing ? 'border-2' : 'opacity-50'} ${V.GROUPS[g].dir === 'h' ? 'rounded-full' : ''}`} style={st} />
                )))}
            </div>
            <div className="grid grid-cols-4 gap-1">
                {V.GROUP_KEYS.map((g) => (
                    <button key={g} type="button" aria-pressed={editing === g} onClick={() => setEditing(g)} className="chip justify-center !px-1 !text-[10px]">{GROUP_NAMES[g]}</button>
                ))}
            </div>
            <div className="space-y-0.5">
                <Slider label="Left" value={box.x0} onChange={(v) => setBox('x0', v)} />
                <Slider label="Right" value={box.x1} onChange={(v) => setBox('x1', v)} />
                <Slider label="Top" value={box.y0} onChange={(v) => setBox('y0', v)} />
                <Slider label="Bottom" value={box.y1} onChange={(v) => setBox('y1', v)} />
            </div>
            <div className="flex gap-1">
                <button type="button" onClick={useColours} disabled={!snapshot} className="btn flex-1 !min-h-[1.75rem] !text-[11px] !px-1 disabled:opacity-40">Remember this screen</button>
                <button type="button" onClick={() => { engine.resetShift(); setSettings((s) => ({ ...s, layout: V.DEFAULT_LAYOUT, landmark: V.DEFAULT_LANDMARK })); }} className="btn flex-1 !min-h-[1.75rem] !text-[11px] !px-1">Reset positions</button>
            </div>
            <p className="text-[11px] text-fg-faint leading-snug">&ldquo;Remember this screen&rdquo; is only needed if the draft screen is never found (for example the game changed its colours): use it on a draft snapshot.</p>

            <button type="button" onClick={() => (confirmStop ? native('stop') : setConfirmStop(true))} className="btn btn-danger w-full !min-h-[2rem]">
                <XIcons.Power size={14} /> {confirmStop ? 'Tap again to stop the overlay' : 'Stop overlay'}
            </button>
            <div className="text-[11px] text-fg-faint text-center">
                Build {(window.JOS_BUILD && window.JOS_BUILD.version) || 'dev'} · <button type="button" onClick={() => native('checkForUpdates')} className="underline text-accent">check for updates</button>
            </div>
        </div>
    );
}

const summarizeRefs = (list) => {
    const kindLabel = { pickE: 'enemy', pickA: 'ally', ban: 'ban' };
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
    return (
        <div className="p-2 space-y-1.5 animate-fadeIn text-xs">
            <BackButton onClick={onBack} />
            <p className="text-[11px] text-fg-muted leading-snug">Pictures you named, plus skins it learned by itself. If a hero keeps getting recognised wrong, remove its pictures here and name it again.</p>
            {names.length === 0 && <p className="text-fg-faint py-4 text-center">Nothing learned yet. Tap a &ldquo;?&rdquo; slot during a draft to name it.</p>}
            {names.map((h) => (
                <div key={h} className="flex items-center gap-2 border border-line bg-ink-3 p-1">
                    <div className="flex -space-x-2">
                        {byHero[h].slice(-4).map((r, i) => (
                            <div key={i} className={`w-7 h-7 overflow-hidden border border-ink bg-ink-4 ${r.k === 'ban' ? 'rounded-full' : ''}`}>{r.t && <img src={r.t} alt="" className="w-full h-full object-cover" />}</div>
                        ))}
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className="text-fg truncate">{h === V.EMPTY ? 'Empty / not a hero' : h}</div>
                        <div className="text-[10px] text-fg-faint">{summarizeRefs(byHero[h])}</div>
                    </div>
                    <button type="button" aria-label={`Forget ${h}`} onClick={() => { engine.forget((r) => r.h === h); onChanged(); }} className="btn btn-quiet !min-h-[1.75rem] !px-1.5"><Icons.Trash2 size={14} /></button>
                </div>
            ))}
            {names.length > 0 && (
                <button type="button" onClick={() => { if (confirmAll) { engine.forget(() => true); setConfirmAll(false); onChanged(); } else setConfirmAll(true); }} className="btn btn-danger w-full !min-h-[2rem]">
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
    const [capture, setCapture] = useState(lastCaptureState);
    const [slots, setSlots] = useState(() => engine.view());
    const [scan, setScan] = useState(null);
    const [snapshot, setSnapshot] = useState(null);
    const [learnedVersion, setLearnedVersion] = useState(0);
    const [library, setLibrary] = useState(null);
    const [active, setActive] = useState(false);
    const [view, setView] = useState('main');
    const [detailId, setDetailId] = useState(null);
    const [picker, setPicker] = useState(null); // { group, index } while fixing a slot
    // Your fixes, for slots the screen can't fill (or with screen reading off), and the draft order and enemy
    // jungler: worked out by itself unless you set them.
    const [manual, setManual] = useState(emptySlots);
    const [firstPickSeen, setFirstPickSeen] = useState(null);
    const [firstPickSet, setFirstPickSet] = useState(null);
    const [junglerSet, setJunglerSet] = useState(undefined); // undefined: guess it; null: nobody; or a hero id
    const busy = useRef(false);
    const lastVisibleAt = useRef(0);
    const slotsKey = useRef('');
    const hadContent = useRef(false);
    const reading = Boolean(capture.available);

    useEffect(() => { V.loadLibrary().then(() => setLibrary(engine.library())); }, [engine]);
    const thumbs = useMemo(() => engine.heroThumbs(), [engine, learnedVersion]);
    const learnedCount = useMemo(() => engine.refs().length, [engine, learnedVersion]);

    // The board: what the screen shows, with your fixes where it shows nothing.
    const board = useMemo(() => {
        const screen = emptySlots();
        if (reading) {
            slots.forEach((s) => {
                const id = isHero(s.label) && findHeroId(s.label);
                if (id) screen[SCREEN_TO_DRAFT[s.group]][s.i] = id;
            });
        }
        return mergeSlots(screen, manual);
    }, [slots, manual, reading]);
    // Slots with a hero on screen that isn't named yet: they still count as filled (a 4th or 5th ban that can't be
    // named still means 4 or 5 bans), but not in the scores, so the overlay says so.
    const unnamed = useMemo(() => {
        const out = { enemy: [], ally: [], allyBans: [], enemyBans: [] };
        if (reading) {
            slots.forEach((s) => {
                const group = SCREEN_TO_DRAFT[s.group];
                if (s.label === V.UNKNOWN && !s.covered && out[group] && !board[group][s.i]) out[group].push(s.i);
            });
        }
        return out;
    }, [slots, board, reading]);
    const seenBoard = useMemo(() => {
        const mark = (group) => board[group].map((id, i) => id || (unnamed[group].includes(i) ? '?' : null));
        return { ...board, allyBans: mark('allyBans'), enemyBans: mark('enemyBans') };
    }, [board, unnamed]);
    const banCount = detectBanCount(seenBoard, reading ? 0 : 1);
    const firstPick = firstPickSet || firstPickSeen;
    const guessedJungler = guessEnemyJungler(board.enemy, lanesOf);
    const enemyJungler = junglerSet === undefined ? guessedJungler : junglerSet && board.enemy.includes(junglerSet) ? junglerSet : null;

    const hasData = !hasNoRatings(data.save);
    const comfort = data.save.comfort || {};
    const scoring = useMemo(() => scoreJunglers({
        junglerIds: data.save.junglers,
        enemyIds: board.enemy.filter(Boolean),
        enemyJunglerId: enemyJungler,
        unavailableIds: [...board.ally, ...board.allyBans, ...board.enemyBans].filter(Boolean),
        tiersByJungler: data.tiersByJungler,
        matchups: data.save.matchups,
        comfort,
        comfortWeight: data.prefs.comfortWeight,
        onlyPool: data.prefs.onlyPool && Object.keys(comfort).length > 0,
        safeOnly: data.prefs.safeOnly,
        heroIds: ALL_HERO_IDS,
        useMeta: data.prefs.metaTiers,
    }), [data, board, enemyJungler]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => { document.documentElement.dataset.theme = data.prefs.theme; }, [data.prefs.theme]);
    useEffect(() => { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }, [settings]);
    useEffect(() => { native('setBadge', badgeText(scoring, board, hasData)); }, [scoring, board, hasData]);
    useEffect(() => { native('setAutoScan', !!(settings.autoScan && reading), active ? ACTIVE_MS : IDLE_MS); }, [settings.autoScan, reading, active]);

    const newDraft = () => {
        setManual(emptySlots());
        setFirstPickSeen(null);
        setFirstPickSet(null);
        setJunglerSet(undefined);
    };

    const publishSlots = () => {
        const v = engine.view();
        const key = v.map((s) => `${s.label}|${s.guess || ''}|${s.covered ? 1 : 0}|${s.picking ? 1 : 0}|${s.thumb ? s.thumb.length : 0}`).join(',');
        if (key !== slotsKey.current) {
            slotsKey.current = key;
            setSlots(v);
        }
        return v;
    };

    useBus('capture', (c) => setCapture(c || { available: false }));
    useBus('shown', () => setData(loadData()));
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
                const content = v.some((s) => isFilled(s));
                const emptyBans = v.filter((s) => s.kind === 'ban' && s.label === V.EMPTY).length;
                // A fresh draft board after a finished one: forget last game's fixes and draft order.
                if (!content && emptyBans >= 6 && hadContent.current) {
                    newDraft();
                    hadContent.current = false;
                }
                if (content) hadContent.current = true;
                const clue = firstPickClue(v);
                const seen = clue && inferFirstPick(clue);
                if (seen) setFirstPickSeen(seen);
            }
        } catch (e) {
            setScan({ t: Date.now(), error: `Couldn't read the image: ${e.message}`, lm: 0 });
        } finally {
            busy.current = false;
        }
    });

    // ---- fixing a slot
    const screenSlotOf = (group, index) => (reading ? slots.find((s) => s.group === DRAFT_TO_SCREEN[group] && s.i === index) : null) || null;
    const pickerSlot = picker && screenSlotOf(picker.group, picker.index);
    // Only a picture that's really there can be named: an empty slot is filled by hand instead.
    const canTeach = Boolean(pickerSlot && pickerSlot.canTeach && (pickerSlot.label === V.UNKNOWN || isHero(pickerSlot.label)));
    const takenLabels = useMemo(() => {
        const labels = {};
        Object.entries(board).forEach(([group, list]) => list.forEach((id, index) => {
            if (id && !(picker && picker.group === group && picker.index === index)) labels[id] = group.endsWith('Bans') ? 'Banned' : group === 'ally' ? 'Ally' : 'Enemy';
        }));
        return labels;
    }, [board, picker]);
    const suggestions = useMemo(() => (canTeach ? engine.suggest(pickerSlot.id, 8) : []), [engine, canTeach, pickerSlot && pickerSlot.id, learnedVersion]); // eslint-disable-line react-hooks/exhaustive-deps

    // After naming one picture, go straight to the next unnamed slot of the same group.
    const nextUnnamed = (group, index) => {
        const same = engine.view().filter((s) => s.group === DRAFT_TO_SCREEN[group]);
        const order = [...same.slice(index + 1), ...same.slice(0, index)];
        const next = order.find((s) => s.label === V.UNKNOWN && !s.covered && s.canTeach);
        return next ? { group, index: next.i } : null;
    };
    const unnamedLeft = picker ? slots.filter((s) => s.group === DRAFT_TO_SCREEN[picker.group] && s.label === V.UNKNOWN && !s.covered).length : 0;

    const setManualSlot = (group, index, heroId) => {
        // Typing the draft in by hand: the first pick entered also tells who picks first.
        if (!reading && heroId && !group.endsWith('Bans') && !board.ally.some(Boolean) && !board.enemy.some(Boolean)) setFirstPickSeen(group);
        setManual((current) => {
            const next = Object.fromEntries(Object.entries(current).map(([g, list]) => [g, list.map((id) => (heroId && id === heroId ? null : id))]));
            next[group][index] = heroId;
            return next;
        });
    };

    const choose = (heroId) => {
        const { group, index } = picker;
        if (canTeach) {
            if (engine.teach(pickerSlot.id, heroId ? heroName(heroId) : V.EMPTY)) setLearnedVersion((n) => n + 1);
            publishSlots();
            setManualSlot(group, index, null);
            setPicker(nextUnnamed(group, index));
            return;
        }
        setManualSlot(group, index, heroId);
        setPicker(null);
    };

    const cycleFirstPick = () => setFirstPickSet((current) => {
        const shown = current || firstPickSeen;
        return shown === 'ally' ? 'enemy' : shown === 'enemy' ? 'ally' : 'ally';
    });
    const toggleJungler = (heroId) => setJunglerSet(enemyJungler === heroId ? null : heroId);

    const dot = !reading ? 'bg-fg-faint' : !settings.autoScan ? 'bg-accent' : scan && scan.visible ? 'bg-good listen-dot' : 'bg-line-strong';
    const status = !reading ? 'Manual · tap to read screen' : !settings.autoScan ? 'Paused' : scan && scan.visible ? 'Reading draft' : 'Waiting for draft';
    const enemyCount = board.enemy.filter(Boolean).length;

    return (
        <div className="h-screen w-full flex flex-col bg-ink text-fg select-none">
            <div className="flex items-center gap-1.5 px-2 h-9 border-b border-line bg-ink-2 shrink-0">
                <span className="w-3.5 h-3.5 bg-accent pentagon shrink-0" aria-hidden="true" />
                <span className="display text-[15px] tracking-wide">Jungler<span className="text-accent">OS</span></span>
                <button type="button" onClick={() => { if (!reading) native('requestCapture'); }} className="flex items-center gap-1 label text-[10px] text-fg-muted min-w-0 truncate"><span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} />{status}</button>
                <span className="flex-1" />
                <button type="button" title="Read the screen now" aria-label="Read now" onClick={() => (reading ? native('scanNow') : native('requestCapture'))} className="btn btn-quiet !min-h-[1.75rem] !px-1.5"><Icons.Target size={15} /></button>
                <button type="button" title="Settings" aria-label="Settings" aria-pressed={view === 'settings' || view === 'learned'} onClick={() => setView(view === 'settings' || view === 'learned' ? 'main' : 'settings')} className={`btn !min-h-[1.75rem] !px-1.5 ${view === 'settings' || view === 'learned' ? 'btn-primary' : 'btn-quiet'}`}><Icons.Sliders size={15} /></button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto scroll-thin">
                {view === 'main' && (
                    <div className="p-2 space-y-2 animate-fadeIn">
                        {!reading && (
                            // Manual mode: one tap back to reading the screen by itself.
                            <div className="panel border-accent p-2 space-y-1.5">
                                <button type="button" onClick={() => native('requestCapture')} className="btn btn-primary w-full !min-h-[2.25rem]"><Icons.Target size={15} /> Read my screen automatically</button>
                                <p className="text-[11px] text-fg-muted leading-snug">Android asks to share your screen: choose <span className="text-fg">Entire screen</span>. It then fills picks and bans by itself, in the game or from a draft video (YouTube works too).</p>
                            </div>
                        )}
                        <TopPicks scoring={scoring} hasData={hasData} enemyCount={enemyCount} metaOn={data.prefs.metaTiers} thumbs={thumbs} onOpen={(id) => { setDetailId(id); setView('detail'); }} />
                        <UnnamedNote unnamed={unnamed} banCount={banCount} onName={(group, index) => setPicker({ group, index })} />
                        <Board board={board} slots={slots} banCount={banCount} firstPick={firstPick} firstPickAuto={!firstPickSet} enemyJungler={enemyJungler} junglerAuto={junglerSet === undefined}
                            reading={reading} thumbs={thumbs} onTap={(group, index) => setPicker({ group, index })} onToggleJungler={toggleJungler} onCycleFirstPick={cycleFirstPick} />
                        <div className="flex gap-1.5">
                            <button type="button" onClick={newDraft} className="btn flex-1 !min-h-[2rem]"><Icons.RotateCcw size={13} /> New draft</button>
                            <button type="button" onClick={() => native('openApp')} className="btn flex-1 !min-h-[2rem]"><XIcons.External size={13} /> Open app</button>
                        </div>
                        <p className="text-[10px] text-fg-faint text-center">{!reading ? 'Manual mode' : !scan ? 'Starting…' : scan.visible ? `Reading the draft · ${scan.ms} ms` : 'Waiting for the draft screen'}</p>
                    </div>
                )}
                {view === 'detail' && detailId && <DetailView heroId={detailId} scoring={scoring} data={data} thumbs={thumbs} onBack={() => setView('main')} />}
                {view === 'settings' && (
                    <SettingsView settings={settings} setSettings={setSettings} capture={capture} scan={scan} snapshot={snapshot} engine={engine} learnedCount={learnedCount} library={library} onLearned={() => setView('learned')} onBack={() => setView('main')} />
                )}
                {view === 'learned' && <LearnedView engine={engine} version={learnedVersion} onChanged={() => { setLearnedVersion((n) => n + 1); publishSlots(); }} onBack={() => setView('settings')} />}
            </div>
            {picker && (
                <PickerSheet key={`${picker.group}:${picker.index}`} group={picker.group} index={picker.index} slot={pickerSlot} current={board[picker.group][picker.index]} taken={takenLabels}
                    suggestions={suggestions} canTeach={canTeach} progress={canTeach && unnamedLeft > 1 ? `${unnamedLeft} left to name` : ''} thumbs={thumbs}
                    onPick={choose} onEmpty={() => choose(null)} onSkip={canTeach ? () => setPicker(nextUnnamed(picker.group, picker.index)) : null} onClose={() => setPicker(null)} />
            )}
        </div>
    );
}

ReactDOM.createRoot(document.getElementById('root')).render(<OverlayApp />);
