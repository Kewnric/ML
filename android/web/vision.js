/* JunglerOS draft-screen recognition.
 *
 * Mobile Legends shows picks and bans only as pictures (no hero names), so the overlay
 * recognizes heroes by their picture: every ban icon and pick portrait sits at a fixed
 * place on the draft screen ("slots"). Each slot is cropped from the screen image,
 * reduced to a small colour grid, and compared with pictures the player has taught it
 * ("this one is Ling"). Taught pictures are kept in localStorage, so every hero only has
 * to be named once per look (skin).
 *
 * Built-in library (hero-lib.json + hero-lib.bin, made by tools/hero_library): the same colour
 * grids taken from the Mobile Legends wiki, for every hero's ban icon and every skin portrait,
 * cropped the way the draft screen shows them. Heroes are named from it without teaching; what
 * the player teaches still comes first. Portraits are matched over a few small shifts and zooms,
 * because each skin's portrait sits a little differently in its slot.
 *
 * Skins: once a pick is locked in, a new picture in the same slot (the player changed skin
 * before the game) keeps the hero's name, and enemy pictures are learned for that hero
 * automatically, so the next time that skin shows up it's recognised straight away.
 *
 * Plain JS (no JSX) so it can be tested on its own. Exposes window.JOSVision.
 */
(function () {
    'use strict';

    const REFS_KEY = 'jos_vision_refs_v1';
    // How far this phone's captures sit from the layout, per ban row, learned from the bans it recognises.
    const SHIFT_KEY = 'jos_vision_shift_v1';
    const MAX_SHIFT = 0.02; // of the screen
    const EMPTY = '__empty__';
    const UNKNOWN = '__unknown__';

    // Slot groups. Ban rows are 5 round icons side by side; pick columns are 5 portraits stacked.
    const GROUPS = {
        pickE: { kind: 'pickE', dir: 'v', label: 'Enemy picks' },
        banA: { kind: 'ban', dir: 'h', label: 'Your team’s bans' },
        banE: { kind: 'ban', dir: 'h', label: 'Enemy bans' },
        pickA: { kind: 'pickA', dir: 'v', label: 'Your team’s picks' },
    };
    const GROUP_KEYS = Object.keys(GROUPS);
    const SLOTS_PER_GROUP = 5;

    // Measured on a 20:9 phone (2712x1220); positions are fractions of the screen.
    // banA/banE: the box spans the 5 icon cells; icon diameter = box height.
    // pickA/pickE: the box spans the portrait column across all 5 rows.
    const DEFAULT_LAYOUT = {
        banA: { x0: 0.0535, y0: 0.0016, x1: 0.2813, y1: 0.0738 },
        banE: { x0: 0.7172, y0: 0.0016, x1: 0.945, y1: 0.0738 },
        pickA: { x0: 0.0749, y0: 0.1164, x1: 0.1276, y1: 0.9139 },
        pickE: { x0: 0.8831, y0: 0.1164, x1: 0.9495, y1: 0.9139 },
    };
    // Background colour between the ban icons: navy on your side, maroon on the enemy side.
    // Used to tell whether the draft screen is showing at all.
    const DEFAULT_LANDMARK = { left: [14, 45, 75], right: [56, 13, 37] };
    const LANDMARK_TOLERANCE = 45;

    const GRID = { ban: [12, 12], pickE: [12, 14], pickA: [12, 14] };
    // A slot whose picture has two nearly flat colour channels is a placeholder, not a hero:
    // the red "choosing" silhouette, the red or blue "?" of a player who couldn't ban, dark empty rows.
    // Measured on real draft screens: placeholders 3-11, hero pictures and rank badges 30 or more.
    const FLAT_EMPTY = 16;
    // Same picture scores ~0.93-1.0, different heroes stay below ~0.75.
    const THRESHOLD = {
        ban: { sim: 0.8, margin: 0.06 },
        pickE: { sim: 0.82, margin: 0.06 },
        pickA: { sim: 0.82, margin: 0.06 },
    };
    const MAX_REFS_PER_KIND = 400;
    // Two crops of the same slot count as the same picture at or above this similarity
    // (the "picking" glow alone drops it to ~0.93; another skin or hero is far lower).
    const SAME_PICTURE = 0.9;

    // A slot that is still picking glows: red beside enemy portraits, light blue on your side.
    // Until the glow goes, its picture is only a preview of what the player is looking at.
    // Strips are offsets (fractions of the screen width) from the pick column's edge.
    const GLOW = {
        pickE: [{ from: 'x1', dx0: 0.0055, dx1: 0.0455, test: (c) => c[0] >= 90 && c[0] - c[1] >= 45 }],
        pickA: [
            // This strip is also darker while the player hasn't picked yet: that row is empty.
            { from: 'x0', dx0: -0.0699, dx1: -0.0499, test: (c) => c[1] >= 65 && c[2] >= 95, empty: (c) => c[0] <= 13 && c[2] <= 74 },
            { from: 'x1', dx0: 0.0074, dx1: 0.0324, test: (c) => c[1] >= 72 && c[2] >= 108 },
        ],
    };
    // Only carry a name over to a new picture if the slot was in view just before (not a new game).
    const KEEP_NAME_GAP_MS = 90000;
    const GLOW_HOLD_FRAMES = 3; // the glow pulses: count a slot as picking for a few reads after it was seen
    // Learn new skins on their own for these groups (the enemy picks are what the advice needs).
    const AUTO_LEARN = { pickE: true, pickA: false };

    // Circle inside the ban icon, minus the bottom corners where the "banned" mark sits
    // (bottom-right on your side, bottom-left on the enemy side).
    const BAN_MASK = (() => {
        const n = GRID.ban[0];
        const c = (n - 1) / 2;
        const m = [];
        for (let y = 0; y < n; y++) {
            for (let x = 0; x < n; x++) {
                const inCircle = (x - c) ** 2 + (y - c) ** 2 <= (n / 2 * 0.92) ** 2;
                const banMark = y > n * 0.6 && (x > n * 0.6 || x < n * 0.4);
                m.push(inCircle && !banMark);
            }
        }
        return m;
    })();

    // ------------------------------------------------------------------ geometry
    function slotRect(group, box, i, W, H) {
        const g = GROUPS[group];
        if (g.dir === 'h') {
            const cw = (box.x1 - box.x0) / SLOTS_PER_GROUP;
            const cx = (box.x0 + (i + 0.5) * cw) * W;
            const cy = ((box.y0 + box.y1) / 2) * H;
            const side = Math.max(4, Math.min(cw * W, (box.y1 - box.y0) * H));
            return { x: cx - side / 2, y: cy - side / 2, w: side, h: side };
        }
        const ch = (box.y1 - box.y0) / SLOTS_PER_GROUP;
        const top = box.y0 + i * ch;
        // Skip the player-name strip at the bottom of each row (and the badges at the top on your side).
        const [a, b] = g.kind === 'pickA' ? [0.1, 0.77] : [0.04, 0.77];
        return { x: box.x0 * W, y: (top + ch * a) * H, w: Math.max(4, (box.x1 - box.x0) * W), h: Math.max(4, ch * (b - a) * H) };
    }

    /** Strips beside a pick row where the "picking" glow shows, in pixels. */
    function glowRects(group, box, i, W, H) {
        const strips = GLOW[group];
        if (!strips) return [];
        const ch = (box.y1 - box.y0) / SLOTS_PER_GROUP;
        const top = box.y0 + i * ch;
        return strips.map((st) => {
            const edge = box[st.from];
            const x0 = Math.max(0, edge + st.dx0);
            const x1 = Math.min(1, edge + st.dx1);
            return { st, x: x0 * W, y: (top + ch * 0.2) * H, w: Math.max(2, (x1 - x0) * W), h: Math.max(2, ch * 0.5 * H) };
        });
    }

    const overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

    // ------------------------------------------------------------------ features
    function avgColor(px, W, H, x, y, w, h) {
        const xa = Math.max(0, Math.floor(x));
        const ya = Math.max(0, Math.floor(y));
        const xb = Math.min(W, Math.max(xa + 1, Math.floor(x + w)));
        const yb = Math.min(H, Math.max(ya + 1, Math.floor(y + h)));
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let yy = ya; yy < yb; yy++) {
            let o = (yy * W + xa) * 4;
            for (let xx = xa; xx < xb; xx++, o += 4) {
                r += px[o];
                g += px[o + 1];
                b += px[o + 2];
                n++;
            }
        }
        return n ? [r / n, g / n, b / n] : [0, 0, 0];
    }

    // Colour grid -> per-channel z-score -> unit vector. Dot product of two = similarity (-1..1).
    // Normalising per channel makes it tolerant to the red "selecting" glow and brightness changes.
    function feature(px, W, H, r, kind) {
        const [gw, gh] = GRID[kind];
        const mask = kind === 'ban' ? BAN_MASK : null;
        const vals = [];
        for (let j = 0; j < gh; j++) {
            for (let i = 0; i < gw; i++) {
                if (mask && !mask[j * gw + i]) continue;
                const c = avgColor(px, W, H, r.x + (i * r.w) / gw, r.y + (j * r.h) / gh, r.w / gw, r.h / gh);
                vals.push(c[0], c[1], c[2]);
            }
        }
        const k = vals.length / 3;
        const mean = [0, 0, 0];
        const sd = [0, 0, 0];
        for (let t = 0; t < vals.length; t++) mean[t % 3] += vals[t] / k;
        for (let t = 0; t < vals.length; t++) sd[t % 3] += (vals[t] - mean[t % 3]) ** 2 / k;
        for (let c = 0; c < 3; c++) sd[c] = Math.sqrt(sd[c]);
        const flat2 = sd.slice().sort((a, b) => a - b)[1]; // the second flattest channel
        const f = new Float32Array(vals.length);
        let norm = 0;
        for (let t = 0; t < vals.length; t++) {
            const v = (vals[t] - mean[t % 3]) / (sd[t % 3] + 6);
            f[t] = v;
            norm += v * v;
        }
        norm = Math.sqrt(norm) || 1;
        for (let t = 0; t < f.length; t++) f[t] /= norm;
        return { f, spread: (sd[0] + sd[1] + sd[2]) / 3, flat2 };
    }

    const dot = (a, b) => {
        let s = 0;
        for (let i = 0; i < a.length; i++) s += a[i] * b[i];
        return s;
    };

    // ------------------------------------------------------------------ built-in library
    // Accepting a library match: portraits are searched over shifts, so they need a clear lead
    // over the next hero (measured on real draft screens: right answers 0.84-0.99 with a lead of
    // 0.1 or more; unknown skins at most 0.88 with a lead under 0.05).
    // Ban icons are the standard picture, so a big lead is enough even when a live capture (scaled, JPEG, a pixel
    // off) brings the score down a little: right answers on live captures measured 0.81-0.86 with leads of 0.15-0.35.
    const LIB_OK = {
        ban: (sim, margin) => (sim >= 0.86 && margin >= 0.1) || (sim >= 0.76 && margin >= 0.22),
        pick: (sim, margin) => (sim >= 0.83 && margin >= 0.08) || (sim >= 0.75 && margin >= 0.15),
    };
    const LIB_SHORTLIST = 40; // portraits checked at every shift after a first pass at a few
    const LIB_PICKS_PER_READ = 3; // portrait searches per screen read (~0.1 s each); the rest wait a read
    // A portrait still unknown is searched again a few times (one read can miss: an animation, the glow, badges).
    const LIB_RETRIES = 8;
    const LIB_RETRY_GAP = 2; // reads between two searches of the same picture
    // Two searches agreeing on the same hero, each clearly ahead, also name it.
    const LIB_AGREE = (sim, margin) => sim >= 0.74 && margin >= 0.1;
    const BAN_VOTES = 5; // answers remembered per ban slot
    // Where each try of a pick portrait is searched: the slot as laid out first, then where this group's portraits were
    // found before, then a little to each side of that (of the slot's width).
    const PICK_TRIES = [null, [0, 0], [0.07, 0], [-0.07, 0], [0, 0.07], [0, -0.07], [0.12, 0], [-0.12, 0]];
    const PICK_LEARN_SIM = 0.9; // only a close match says where portraits are
    let LIB = null;
    let libLoading = null;

    /** Loads the library once (base: folder of hero-lib.json). Resolves to null if it's missing. */
    function loadLibrary(base) {
        if (libLoading) return libLoading;
        const dir = base === undefined ? '' : base;
        libLoading = (async () => {
            try {
                const [info, buf] = await Promise.all([
                    fetch(dir + 'hero-lib.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))),
                    fetch(dir + 'hero-lib.bin').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))),
                ]);
                const bytes = new Uint8Array(buf);
                const kinds = {};
                Object.entries(info.kinds).forEach(([k, e]) => {
                    const half = Math.ceil(e.dims / 2);
                    const data = new Int8Array(e.n * e.dims);
                    const inv = new Float32Array(e.n);
                    for (let j = 0; j < e.n; j++) {
                        let n2 = 0;
                        for (let d = 0; d < e.dims; d++) {
                            const b = bytes[e.off + j * half + (d >> 1)];
                            const v = ((d & 1 ? b >> 4 : b) & 15) - 8;
                            data[j * e.dims + d] = v;
                            n2 += v * v;
                        }
                        inv[j] = 1 / (Math.sqrt(n2) || 1);
                    }
                    kinds[k] = { ...e, data, inv, hero: Int16Array.from(e.hero) };
                });
                LIB = { heroes: info.heroes, kinds, made: info.made };
            } catch (e) {
                LIB = null; // offline copy without the library: teaching still works
            }
            return LIB;
        })();
        return libLoading;
    }

    // Similarity of a feature to library entry j.
    function libDot(L, f, j) {
        const q = L.data;
        const o = j * L.dims;
        let s = 0;
        for (let d = 0; d < L.dims; d++) s += f[d] * q[o + d];
        return s * L.inv[j];
    }

    // Best and second-best hero from per-entry similarities.
    function libRank(L, sims, entries) {
        const per = new Map();
        entries.forEach((j, k) => {
            const h = L.hero[j];
            const v = sims[k];
            if (!per.has(h) || v > per.get(h)) per.set(h, v);
        });
        const ranked = [...per.entries()].sort((a, b) => b[1] - a[1]);
        return ranked.map(([h, v]) => ({ hero: LIB.heroes[h], sim: v }));
    }

    /** Ban icons: one standard picture per hero, compared straight. */
    function libBan(f) {
        const L = LIB && LIB.kinds.ban;
        if (!L || f.length !== L.dims) return null;
        const all = Array.from({ length: L.n }, (_, j) => j);
        const top = libRank(L, all.map((j) => libDot(L, f, j)), all);
        if (!top.length) return null;
        const sim = top[0].sim;
        const margin = sim - (top[1] ? top[1].sim : 0);
        return { label: top[0].hero, sim, margin, ok: LIB_OK.ban(sim, margin), top: top.slice(0, 6) };
    }

    // Ban icons, searched around their spot too. A capture only a few pixels off from the screenshots the layout was
    // measured on (another phone, the notch, rounding, a video) drops an icon's match from ~0.9 to ~0.6, which
    // missed every ban. A few windows against every icon first, then every window against the closest few.
    const BAN_SHIFTS = [-0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15]; // of the icon's size
    const BAN_ZOOMS = [0.94, 1, 1.06];
    const BAN_SHORTLIST = 8;
    function libBanNear(px, W, H, r) {
        const L = LIB && LIB.kinds.ban;
        if (!L || !r) return null;
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        const wins = [];
        const where = [];
        const coarse = [];
        BAN_ZOOMS.forEach((z) => {
            BAN_SHIFTS.forEach((sx, xi) => {
                BAN_SHIFTS.forEach((sy, yi) => {
                    const w = r.w * z;
                    const h = r.h * z;
                    const f = feature(px, W, H, { x: cx + sx * r.w - w / 2, y: cy + sy * r.h - h / 2, w, h }, 'ban').f;
                    if (f.length !== L.dims) return;
                    if (z === 1 && xi % 2 === 1 && yi % 2 === 1) coarse.push(f);
                    wins.push(f);
                    where.push({ dx: (sx * r.w) / W, dy: (sy * r.h) / H });
                });
            });
        });
        if (!coarse.length) return null;
        const first = new Float32Array(L.n);
        for (let j = 0; j < L.n; j++) {
            let best = -2;
            for (const f of coarse) best = Math.max(best, libDot(L, f, j));
            first[j] = best;
        }
        const order = Array.from({ length: L.n }, (_, j) => j).sort((a, b) => first[b] - first[a]);
        const short = order.slice(0, BAN_SHORTLIST);
        const bestAt = new Map();
        const sims = short.map((j) => {
            let best = -2;
            wins.forEach((f, w) => {
                const v = libDot(L, f, j);
                if (v > best) {
                    best = v;
                    bestAt.set(j, w);
                }
            });
            return best;
        });
        const top = libRank(L, sims, short);
        if (!top.length) return null;
        let second = top[1] ? top[1].sim : -2;
        for (const j of order.slice(BAN_SHORTLIST)) {
            if (first[j] <= second) break;
            if (LIB.heroes[L.hero[j]] !== top[0].hero) second = first[j];
        }
        const sim = top[0].sim;
        // Where the winning icon matched best (screen fractions from the expected spot).
        let win = -1;
        short.forEach((j, k) => {
            if (LIB.heroes[L.hero[j]] === top[0].hero && (win < 0 || sims[k] > sims[win])) win = k;
        });
        const wAt = win >= 0 ? bestAt.get(short[win]) : undefined;
        const at = wAt !== undefined ? where[wAt] : null;
        // Its lead is measured on that window: with every window allowed, some other icon always finds a crop that
        // looks a bit like it somewhere (which halved the lead of right answers), but not on the icon's own spot.
        let rival = -2;
        if (wAt !== undefined) {
            for (let j = 0; j < L.n; j++) {
                if (LIB.heroes[L.hero[j]] !== top[0].hero) rival = Math.max(rival, libDot(L, wins[wAt], j));
            }
        }
        const margin = wAt !== undefined ? sim - rival : sim - second;
        return { label: top[0].hero, sim, margin, ok: LIB_OK.ban(sim, margin), top: top.slice(0, 6), at, spread: sim - second };
    }

    /** Pick portraits: the centre of the slot at small shifts and zooms, against every skin. */
    function libPick(px, W, H, r, kind) {
        const L = LIB && LIB.kinds[kind];
        if (!L) return null;
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        const wins = [];
        const where = [];
        const coarse = [];
        L.z.forEach((z, zi) => {
            const ww = L.q * r.w * z;
            const hh = ww * L.A;
            L.ux.forEach((ux, xi) => {
                L.uy.forEach((uy, yi) => {
                    const win = { x: cx + ux * r.w - ww / 2, y: cy + uy * r.w - hh / 2, w: ww, h: hh };
                    const f = feature(px, W, H, win, kind).f;
                    if (zi === (L.z.length >> 1) && xi % 2 === 0 && yi % 2 === 0) coarse.push(f);
                    wins.push(f);
                    where.push({ dx: (ux * r.w) / W, dy: (uy * r.w) / H });
                });
            });
        });
        // First pass: a few windows against every skin; then every window against the closest few.
        const first = new Float32Array(L.n);
        for (let j = 0; j < L.n; j++) {
            let best = -2;
            for (const f of coarse) best = Math.max(best, libDot(L, f, j));
            first[j] = best;
        }
        const order = Array.from({ length: L.n }, (_, j) => j).sort((a, b) => first[b] - first[a]);
        const short = order.slice(0, LIB_SHORTLIST);
        const bestAt = new Map();
        const sims = short.map((j) => {
            let best = -2;
            wins.forEach((f, w) => {
                const v = libDot(L, f, j);
                if (v > best) {
                    best = v;
                    bestAt.set(j, w);
                }
            });
            return best;
        });
        const top = libRank(L, sims, short);
        if (!top.length) return null;
        // The runner-up can also be a hero that only made the first pass.
        let second = top[1] ? top[1].sim : -2;
        for (const j of order.slice(LIB_SHORTLIST)) {
            if (first[j] <= second) break;
            if (LIB.heroes[L.hero[j]] !== top[0].hero) second = first[j];
        }
        const sim = top[0].sim;
        const margin = sim - second;
        // Where the winning picture matched best (screen fractions from the centre of r).
        let win = -1;
        short.forEach((j, k) => {
            if (LIB.heroes[L.hero[j]] === top[0].hero && (win < 0 || sims[k] > sims[win])) win = k;
        });
        const at = win >= 0 && bestAt.has(short[win]) ? where[bestAt.get(short[win])] : null;
        return { label: top[0].hero, sim, margin, ok: LIB_OK.pick(sim, margin), top: top.slice(0, 6), at };
    }

    // ------------------------------------------------------------------ compact storage
    const toB64 = (bytes) => {
        let s = '';
        for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
        return btoa(s);
    };
    const fromB64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

    function quantize(f) {
        let max = 0;
        for (let i = 0; i < f.length; i++) max = Math.max(max, Math.abs(f[i]));
        const s = max || 1;
        const q = new Int8Array(f.length);
        for (let i = 0; i < f.length; i++) q[i] = Math.round((f[i] / s) * 127);
        return { q: toB64(new Uint8Array(q.buffer)), s: Math.round(s * 1e5) / 1e5 };
    }
    function dequantize(q, s) {
        const bytes = fromB64(q);
        const f = new Float32Array(bytes.length);
        let n = 0;
        for (let i = 0; i < bytes.length; i++) {
            const v = (((bytes[i] << 24) >> 24) * s) / 127;
            f[i] = v;
            n += v * v;
        }
        n = Math.sqrt(n) || 1;
        for (let i = 0; i < f.length; i++) f[i] /= n;
        return f;
    }

    // Built-in pictures of empty slots ("?" ban circles, empty/"selecting" enemy rows), taken
    // from real draft screens, so empty slots are never mistaken for unknown heroes.
    const SEEDS = [/* SEEDS:BEGIN (generated from real draft screens) */
        { k: 'ban', h: EMPTY, s: 0.25248, q: 'MFtZKTw9Ag8M/AQAFSQfOlJRFERJ2fj/6ero9+nh/ufc9enm5enw+g4bOVNS3PDw5+3q9u/r9unm8urg7+3j7/Do5evm4fgF+AIB9O7l9e7q/vT1QS8tPkA9HyEp7O319vLs8PPw6evq9O3k7+nlKhwVHhET6/cNdm1/9/QQ9fDz8+3l5uni9O3k9e7q9+/u8ur1GyEyQUFL7O779PDu+fHr6u3n9O3k8+3o8urp+fD6T05Z5vL46vDm8e/l9u3tA/gBGh8v3+zrCPTzEAUK7ujo++LN9d7W9uXf' },
        { k: 'ban', h: EMPTY, s: 0.22658, q: 'Wkh/RzhcHQIgE/YOIRksUlpzPEtY9O376+rx5Ozl4erg8u7h8OnqDgMWWWty6vzw3/rv3+vp7Onr9O/y2+zt4fHs6e/p9O/rDBEJ4vHx5e3y+erxOSQpTTQ4Nysx4uju3/js4u7j7fLj3PD24+zyEhIOKyIZA9zbcjY4Afbx2/Lp4u328/rp5PD54e/y5vDq+OPjIv76Zko+8+zm3/Lr4+z29f3s6Or44PDy2fTo+u/qclpLDP3y6ebf4+3r4O/2APPxRyEd6Ozf8/T8DxQQ2Ony3/DU2u/S2u/U' },
        { k: 'pickE', h: EMPTY, s: 0.13425, q: '9xVUARJTAB9M7gcl6fsZ/xQ3HSpaKidbLiNPMSNLMSE+MiQ96QZC6AQr0PD/wN/pvdjjv9bd5OX9CggqEQQjFwIbGAQbHg0b5AEl1fIAud3bsdDIsNLJrs3DucfB6/P+9vcB/fX5BPj/D/4EHgoj19zlt8vOvNXRvd7VucnHrcS01drb6u/x8u7r/fD0DPf+Wjc2DwgFzNPXwtjLr865t9PEqsnCy9zZ4/L47e/0+/L1DfsBICksDwL/CAX319/UutLDu9zQtNjLyuTg5/X58fLy/fz2DwUC8gcR2+/k9O7vBQ8C4evVzebSyujFytvN7Pz3+Pj1Bfz3FwUD1wcLv+ff0uXq8PrrDiAH/gXr9g3h3+HXAAgEBgP6Gf74OBQJzQMJvNvZxOPb1ebZ+PnoFSMMEw73HxEESjYmUS0fUi8iWyISzgQKx+ztxeTc0Onf3+rb+PLkFh8KSTMeRyYnUjQpXk8lUCMP1/sL1fL8zNvf1+Lh2+3i5/Pf++7iYlI2YjQqUSYJVysTUxYX7P4I4fr11O7i4ero6/Hp8vfs+fbuNRn/a1M5bkQ3XCEVXhkTExAl+PLz8evp9erxAPf6B/f5Ff76NxcNZTIue0NBek1GeDc46eD+7vL0AAAOA/oFDQIIEAQEKBMJNBQXUywieEQ8fD84fzw7' },
        { k: 'pickE', h: EMPTY, s: 0.18417, q: '2Ak86BIzOxQjThgGHgfrFBQIBhss6hQt5xQe6Rgk4B453hw36wcwJAoufxf/OvzXBejB+ezJCAr59xcW4g0Z4Q8a2Bkd2Bkd5wEYTAMTV+zUHejMHvvcDOzH9OrO+w8M3Qsi2Rgm5Bkf5Bkf6vkKPwwCN9vRahj8fCoLTxXx/ODJ+v4D4QIm0xAl7Bkj7Bkj9QMUIQHzMvjfXw7zOt/NWBL0FOfWB/r+9QEc5BIg5BAb6BQfChorEAbxFvXaGPbUCejGOQbmJu7fGQH8BQ8P7A4N5BAb6BQf/Q8vA/nr9uneD+neKOfgRw3/D+XZBwPt+BMO3hYg7Bkj7BkjCB06/fHk9uneDebcPP/0Lu3lDeLX//jk+RQP4Rok5xMe7Rok9wgp/fHl9uneC+TZN/juJuTeCt7U/fbj9hEN5iAp7Rok4w4a6QhB+vsD9OnaDtfcIN/mEtnd/eTc/f3z7wgD3hcJ1AHz4w4V3wBB+PwK9OnaBdXYJvb3C9nd++be/v735fz4yv7x3AcD4w0o2Pg67e//9uzc9+LZ+OLbAN3aAe3k+Pfx2e3s0QX83ggZ5go53f4w4+Hw7+fi+uXS8dfGB/Xi/PXh5+vi5wcK2w0Z4xgt4xA46zw75uLs5eDqFvrrGPbmDwfx6uvX7vrq5P4K7Acu7CM77CM7' },
        { k: 'pickE', h: EMPTY, s: 0.16846, q: 'x/061AUuGRgYNQ/+Dfvk/vzt7gD7xfvsvPXbxObXy+DS1djT0RM6EhAsdC0KNu7h+ujR6OTE9fLe5/vxzd/gytvdxNPWydrc5hcrPBocSPfiFta4C+K8/NWs5Miw5uzjw9PWwtHUwtHUz+Hh5v0NPf34KdHEZPzcfwvpRPLI7MOf6enay97fxtbY0eTk0eTj+gwnIvb7M+7mWgPbF9aqRADa9eHI9fPk0/33zfIGyfICyfIBAylHFfz9IPHiJPTPEd2+PwXkBwPhDgHz3gsC2QET2QUR1AAM+zZbCw4DDuvbBvzhGvDjPBLz9/nXIPr15hUK2AES2AQP1QENADxj+wEDBPrmBwbuMw8DIf7n+PDQBfPq7Q4U0wQN3fz+4QECBkJq+wQOAwHtBgHvMAUCD/Dm/PTeBAL58QcZ3hYV6QH66QH6Az5mEB4jDQ32CQTyKf37Du7t/fTsDQwM9Q0d3hUV/BkN8w0D8ShfEB0tCAfvD//tLgj+DefxBfIBDA0X9goc6A8X+hES9QoN6hpkAwsyBwX2Bwf7CQoCD/oAEP0IAgwU/xAi/xAi/xAi/xAi9xxO+/8qDQQcCw8f/wMWHA0aGwoTCxccDSEwEig1Eic0CBsr8wcx8fAhAu0tOAsSOAQEOxYZEf4JAQkRCBkpFys3GzA8ESQy' },
        { k: 'pickE', h: EMPTY, s: 0.18839, q: '2Rxn9BRXKiRHPzQ1FyYeAhsy/xZH8BE44hgt3g8k5AMP5AMP5RtqIx9Jejc9Ow0QFvj4//L7EgsdDhQw8ww06Qkq3gsP3AgN/BhgSDBSXxAYOfwGNvL+EPnw/Pf1ERwq8hAt5RQo5iIc3BYTBxtTRBozM/3qcyoZfywcVh0CBOzfBhIT7gsa4RQY4BsW2xQRBA8/MwINJATeSh39H+bQTxTzFfPV8gTw4/360Pz4zP390gQCBBAvHvb5FerxHvXqCN/UKQfoFPjOBfzh6fD51PMI0O7r1PTv8/4SBvLv++Tl9uTTDODVLwLmB+fB/vbV5e/rx+TuzOrnzOrn8QUF9O7r9O7r8P3fJf/uJeTVBOO+8efB4/HZzOzl0/Pu0O7r8RIH7fzm+vPNCPTMH//ZCurI/+3F+u/W6PPu1/jw3PXw3vjyBCwn8wj2EA7kDuvPHvveAunN+OfKAPbk6PPz2fnz3fPv4vr08hAm+w4JBPrsFvHsJwH7DfTsAvXpA/vz7fr34gT73vXw5P328Q0t+AQVAvb1BPTxBPXy/+/s//Xv/Pz39fz74/b14vb86f8C7w0q9QAbCv//E/z6C+3wDfz3+PXu6/nw+PT4+Pf97/8T7/8T5wMj7fYTAvX3Jvf+KvT/G/799fLs7v30AP4AAgMH9AYY9AYY' },
        { k: 'pickE', h: EMPTY, s: 0.19236, q: '2xc96RweNBQnTRMNJwL2GQ3+CRMS8AMZ2wgY1R4g3iAq2xQ69AU4IBMVdRkHPfnkD+PLAuXQCf32/QkV2wgY1R4g2hsm3hg99/saOxILRvvUJ+7HI/XMDeS/AubSBgsC5QcQ2x8m1Ccr1yJC9PoFMBUBKO3KZxHjfyT1ThDgBObGAwT16wcK1BMg0S4v0ylFAAUPIwn3Mv/XXQXsOdTGSg3nC/DOAP/x7AgL2xsnzios0SdDExYiFPvsIfLUGe3XC+DMLAHhFvbbCQj49BIO2xkh1Ccu1yNAAQUaDuvmCOPfCOPfJOzrSgcGEeDeCf3u8A783hYa7Bs86BY4BQkeBN7bCOPfCOPfMv35IurpB+Pe+/fs8xEO4hsr6xkx6Rcw9vgPANrXCOPfEe7oM/76Herp++vf9wH09Awi5h866BYa3woR7/8w8fP/9+zkDOTZHO7iDubZ+Ozj9AQN4wsm5REp5QEB7w0L5vkw7/cK9PDmBeLeIwD5COTZ+uzk+gMP6/YQ5vEJ8QoJ9xIQ4PIp6/IG+PXq8+Lk9uTp+9/a/O/m9/wC6+z18vn+8QsK/hsX3PQe6fLz7/Li/enz8dXoAfHu8erj4+Xo+wT/+gYB+BMR+xcT2+4C5+zg5uzfEfz5Fvv6A/333dzZ7/X08v4E+gkN+xcT+xcT' },
    /* SEEDS:END */];

    // ------------------------------------------------------------------ engine
    function createEngine(storage) {
        const store = storage || window.localStorage;
        // How far off this phone's captures are from the layout, per group (screen fractions): one set for the game
        // itself ("full") and one for videos inside black bars ("crop"). Bans move their row's boxes; picks only move
        // where their portrait is searched (their pictures are also compared with each other from read to read).
        let shift = { full: {}, crop: {} };
        try {
            const saved = JSON.parse(store.getItem(SHIFT_KEY) || '{}');
            if (saved && typeof saved === 'object') shift = { full: { ...(saved.full || {}) }, crop: { ...(saved.crop || {}) } };
        } catch (e) {
            shift = { full: {}, crop: {} };
        }
        const clampShift = (v) => Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, Number(v) || 0));
        const shiftOf = (src, g) => {
            const sh = (shift[src] || {})[g];
            return { dx: clampShift(sh && sh.dx), dy: clampShift(sh && sh.dy) };
        };
        const shifted = (layout, src) => {
            const out = { ...layout };
            ['banA', 'banE'].forEach((g) => {
                const b = layout[g];
                const { dx, dy } = shiftOf(src, g);
                if (b && (dx || dy)) out[g] = { x0: b.x0 + dx, x1: b.x1 + dx, y0: b.y0 + dy, y1: b.y1 + dy };
            });
            return out;
        };
        // Pictures found a little off their spot move their group halfway there (so one odd read can't throw it).
        let shiftSaved = 0;
        function learnShift(src, group, at, absolute) {
            if (!at || !shift[src]) return;
            const cur = shiftOf(src, group);
            if (absolute) at = { dx: at.dx - cur.dx, dy: at.dy - cur.dy };
            shift[src] = { ...shift[src], [group]: { dx: clampShift(cur.dx + at.dx / 2), dy: clampShift(cur.dy + at.dy / 2) } };
            if (Date.now() - shiftSaved > 5000) {
                shiftSaved = Date.now();
                try { store.setItem(SHIFT_KEY, JSON.stringify(shift)); } catch (e) { /* not kept */ }
            }
        }
        const seeds = SEEDS.map((r) => ({ ...r, seed: true, f: dequantize(r.q, r.s) }));
        let refs = [];
        try {
            const saved = JSON.parse(store.getItem(REFS_KEY) || '[]');
            refs = (Array.isArray(saved) ? saved : []).filter((r) => r && r.q && r.k && r.h).map((r) => ({ ...r, f: dequantize(r.q, r.s) }));
        } catch (e) {
            refs = [];
        }

        const slots = {};
        GROUP_KEYS.forEach((g) => {
            for (let i = 0; i < SLOTS_PER_GROUP; i++) {
                slots[g + i] = {
                    id: g + i, group: g, i, kind: GROUPS[g].kind, label: null, sim: 0, cand: null, candN: 0, feat: null, thumb: null, thumbFeat: null, covered: false, rect: null,
                    // picks only: the picture the current name belongs to, a new picture waiting to settle,
                    // the hero named while the pick was locked, the "picking" glow, and a skin to learn
                    stableF: null, prevStable: null, pendF: null, pendN: 0, settled: null, skin: false,
                    glowAt: -99, glowKnown: false, selecting: false, learn: null, seenAt: 0,
                };
            }
        });

        let canvas = null;
        let cropCanvas = null;
        let thumbCanvas = null;
        let lastFrame = null; // { bmp, W, H } kept for thumbnails / teaching
        let frameNo = 0; // draft-screen reads so far
        let autoLearn = true;
        let libBudget = 0; // portrait searches left in this read
        let wasVisible = false; // the last read was the draft screen
        let nearSearch = false; // look for bans around their spot in this read (not on every other screen: it's slow)

        const allRefs = (kind) => seeds.filter((r) => r.k === kind).concat(refs.filter((r) => r.k === kind));

        function bestMatch(f, kind) {
            const perLabel = new Map();
            for (const r of allRefs(kind)) {
                if (r.f.length !== f.length) continue;
                const s = dot(f, r.f);
                const prev = perLabel.get(r.h);
                if (prev === undefined || s > prev) perLabel.set(r.h, s);
            }
            let label = null;
            let sim = -2;
            let second = -2;
            perLabel.forEach((s, h) => {
                if (s > sim) {
                    second = sim;
                    sim = s;
                    label = h;
                } else if (s > second) {
                    second = s;
                }
            });
            return { label, sim, margin: sim - second };
        }

        function save() {
            const plain = refs.map(({ f, ...r }) => r);
            try {
                store.setItem(REFS_KEY, JSON.stringify(plain));
            } catch (e) {
                // Storage full: drop the oldest thumbnails, keep the recognition data.
                plain.slice(0, Math.floor(plain.length / 2)).forEach((r) => { delete r.t; });
                try { store.setItem(REFS_KEY, JSON.stringify(plain)); } catch (e2) { /* give up silently */ }
            }
        }

        function makeThumb(rect) {
            if (!lastFrame) return null;
            const th = 48;
            const tw = Math.max(24, Math.round((rect.w / rect.h) * th));
            thumbCanvas = thumbCanvas || document.createElement('canvas');
            thumbCanvas.width = tw;
            thumbCanvas.height = th;
            const ctx = thumbCanvas.getContext('2d');
            ctx.drawImage(lastFrame.bmp, rect.x, rect.y, rect.w, rect.h, 0, 0, tw, th);
            return thumbCanvas.toDataURL('image/jpeg', 0.8);
        }

        // The colour between the ban icons. A row can sit a few pixels off (another phone, a video), and the gaps are
        // narrow, so each row is also tried a little to either side (the whole row at once).
        const LANDMARK_SLIDE = [0, -0.06, 0.06, -0.12, 0.12]; // of a ban cell's width
        function checkLandmark(px, W, H, layout, colours) {
            let ok = 0;
            let total = 0;
            [['banA', colours.left], ['banE', colours.right]].forEach(([g, want]) => {
                const box = layout[g];
                const cw = (box.x1 - box.x0) / SLOTS_PER_GROUP;
                const cy = ((box.y0 + box.y1) / 2) * H;
                let best = 0;
                LANDMARK_SLIDE.forEach((sl) => {
                    let n = 0;
                    for (let i = 1; i < SLOTS_PER_GROUP; i++) {
                        const cx = (box.x0 + (i + sl) * cw) * W;
                        const c = avgColor(px, W, H, cx - 2, cy - 3, 4, 6);
                        if (Math.hypot(c[0] - want[0], c[1] - want[1], c[2] - want[2]) < LANDMARK_TOLERANCE) n++;
                    }
                    best = Math.max(best, n);
                });
                ok += best;
                total += SLOTS_PER_GROUP - 1;
            });
            return { ok, total, visible: ok >= 5 };
        }

        function sampleLandmark(layout) {
            if (!lastFrame || !lastFrame.px) return null;
            const { px, W, H } = lastFrame;
            const side = (g) => {
                const box = layout[g];
                const cw = (box.x1 - box.x0) / SLOTS_PER_GROUP;
                const cy = ((box.y0 + box.y1) / 2) * H;
                const cs = [];
                for (let i = 1; i < SLOTS_PER_GROUP; i++) cs.push(avgColor(px, W, H, (box.x0 + i * cw) * W - 2, cy - 3, 4, 6));
                return [0, 1, 2].map((c) => Math.round(cs.reduce((a, v) => a + v[c], 0) / cs.length));
            };
            return { left: side('banA'), right: side('banE') };
        }

        function refreshThumb(slot, f) {
            const stale = !slot.thumbFeat || dot(slot.thumbFeat, f) < 0.97;
            if (slot.label && slot.label !== EMPTY && (!slot.thumb || stale)) {
                slot.thumb = makeThumb(slot.rect);
                slot.thumbFeat = f;
            }
        }

        function setLabel(slot, label, skin) {
            if (slot.label !== label) slot.thumb = null; // refreshed right after
            slot.label = label;
            slot.skin = !!skin;
        }

        const isHeroLabel = (l) => !!l && l !== EMPTY && l !== UNKNOWN;
        // A sure answer: close enough to a taught or built-in empty picture, or accepted by the library's own rules.
        const sure = (res, kind) => !!res.label && (res.lib || (res.sim >= THRESHOLD[kind].sim && res.margin >= THRESHOLD[kind].margin));

        /** Is `hero` named in another pick slot? (A hero can only be picked once per game.) */
        function pickedElsewhere(slot, hero) {
            return Object.values(slots).some((o) => o !== slot && o.kind !== 'ban' && o.label === hero);
        }

        /** Ban icons: always the hero's standard picture, so plain recognition (2 reads in a row). */
        // Live captures differ a little from read to read, so one read can fall short of naming an icon. A ban is
        // named by the latest answer given at least twice in the last few reads, and once named it keeps its name
        // while its picture stays the same (a ban icon doesn't change once it's in).
        function updateBan(slot, f, res) {
            const id = sure(res, slot.kind) ? res.label : UNKNOWN;
            slot.votes = [...(slot.votes || []), id].slice(-BAN_VOTES);
            const count = (v) => slot.votes.filter((x) => x === v).length;
            let next = null;
            if (id !== UNKNOWN && res.sim >= 0.95) next = id;
            else {
                for (let k = slot.votes.length - 1; k >= 0 && !next; k--) {
                    if (slot.votes[k] !== UNKNOWN && count(slot.votes[k]) >= 2) next = slot.votes[k];
                }
                const keepName = isHeroLabel(slot.label) && slot.namedF && dot(slot.namedF, f) >= SAME_PICTURE;
                if (!next && count(UNKNOWN) >= 3 && !keepName) next = UNKNOWN;
            }
            if (next && slot.label !== next) {
                setLabel(slot, next, false);
                slot.namedF = f;
            }
            if (slot.label === id) slot.sim = res.sim;
            slot.feat = f;
            refreshThumb(slot, f);
        }

        /** Searches the library for a pick slot's picture, and names it on a sure answer or two agreeing ones. */
        function lookUpPick(slot) {
            const lr = libLookup(slot);
            if (!lr) return false;
            if (lr.ok && lr.at && lr.sim >= PICK_LEARN_SIM) learnShift(slot.src, slot.group, lr.at, true);
            if (!lr.ok && LIB_AGREE(lr.sim, lr.margin)) {
                slot.agree = slot.agree && slot.agree.hero === lr.label ? { hero: lr.label, n: slot.agree.n + 1 } : { hero: lr.label, n: 1 };
            }
            const agreed = slot.agree && slot.agree.hero === lr.label && slot.agree.n >= 2;
            if (!lr.ok && !agreed) return false;
            setLabel(slot, lr.label, false);
            slot.sim = lr.sim;
            return true;
        }

        // Time to search this picture (again)? A new picture always; the same unknown one a few more times.
        function libDue(slot, f) {
            if (!(slot.libF && dot(slot.libF, f) >= SAME_PICTURE)) return true;
            return (slot.libTries || 0) < LIB_RETRIES && frameNo - (slot.libAt || 0) >= LIB_RETRY_GAP;
        }

        /**
         * Pick portraits. A name stays with its picture; when the picture changes it is
         * recognised again, and if it's unknown:
         *  - it was just in another slot of the same team (players swapped): take that name;
         *  - the pick was locked (no glow) and named: same hero, new skin. Keep the name and,
         *    once the picture holds still, learn it for that hero.
         */
        function updatePick(slot, f, res, prev) {
            const t = THRESHOLD[slot.kind];
            const rec = res.label && res.sim >= t.sim && res.margin >= t.margin ? res.label : UNKNOWN;
            const selecting = frameNo - slot.glowAt <= GLOW_HOLD_FRAMES;
            const now = Date.now();
            const continuous = now - slot.seenAt < KEEP_NAME_GAP_MS;
            slot.seenAt = now;
            slot.feat = f;
            slot.selecting = selecting;
            // "Empty" is checked again on every read and never kept just because the picture looks
            // the same: a row can read as empty for a moment (its background lights up a beat after
            // the pick), and the hero picture must then take over.
            const keepEmpty = slot.label !== EMPTY || rec === EMPTY;
            if (slot.stableF && dot(slot.stableF, f) >= SAME_PICTURE && keepEmpty) {
                slot.pendF = null;
                slot.pendN = 0;
                if (rec !== UNKNOWN && rec !== slot.label) {
                    // Recognised as someone else now (taught or learned since): 2 reads in a row, or sure.
                    if (rec === slot.cand) slot.candN++;
                    else {
                        slot.cand = rec;
                        slot.candN = 1;
                    }
                    if (slot.candN >= 2 || res.sim >= 0.95) {
                        setLabel(slot, rec, false);
                        slot.learn = null;
                    }
                } else {
                    slot.cand = null;
                    slot.candN = 0;
                }
                if (slot.label === UNKNOWN && libBudget > 0 && libDue(slot, f)) {
                    libBudget--;
                    lookUpPick(slot);
                }
                if (slot.learn) {
                    const { hero } = slot.learn;
                    if (slot.label === hero && !selecting && slot.glowKnown && autoLearn && !pickedElsewhere(slot, hero)) addRef(slot, hero, true);
                    slot.learn = null;
                }
            } else {
                if (slot.pendF && dot(slot.pendF, f) >= SAME_PICTURE) slot.pendN++;
                else {
                    slot.pendF = f;
                    slot.pendN = 1;
                }
                if (slot.pendN >= 2 || (rec !== UNKNOWN && res.sim >= 0.95)) commitPicture(slot, f, rec, selecting, prev, continuous);
            }
            if (slot.label === rec) slot.sim = res.sim;
            if (!isHeroLabel(slot.label)) {
                if (slot.label === EMPTY) slot.settled = null;
            } else if (!selecting) {
                slot.settled = slot.label;
            }
            refreshThumb(slot, f);
        }

        /** Library match for a slot's current picture (kept on the slot for suggestions). */
        function libLookup(slot, px, W, H) {
            if (!LIB || !slot.feat) return null;
            const frame = px ? { px, W, H } : lastFrame;
            // How many times this same picture was searched, and when (for searching an unknown one again).
            const same = slot.libF && dot(slot.libF, slot.feat) >= SAME_PICTURE;
            slot.libTries = (same ? slot.libTries || 0 : 0) + 1;
            slot.libAt = frameNo;
            let lr = null;
            if (slot.kind === 'ban') {
                lr = libBan(slot.feat);
                if (!(lr && lr.ok) && nearSearch && frame && frame.px) {
                    // Not at the exact spot: look around it (once per picture: a placed ban doesn't change).
                    const kept = slot.banNear && dot(slot.banNear.f, slot.feat) >= 0.95 ? slot.banNear.lr : undefined;
                    // (A kept answer doesn't vote on where the row is again: it was measured from before.)
                    const near = kept !== undefined ? kept && { ...kept, at: null } : libBanNear(frame.px, frame.W, frame.H, slot.rect);
                    if (kept === undefined) slot.banNear = { f: slot.feat, lr: near };
                    if (near && (!lr || near.sim > lr.sim)) lr = near;
                }
            } else if (frame && frame.px && slot.rect) {
                // Each new try of the same picture looks somewhere else (the capture can be a few pixels off).
                const sh = shiftOf(slot.src, slot.group);
                const tries = Math.abs(sh.dx) + Math.abs(sh.dy) < 0.001 ? PICK_TRIES.filter((t, k) => k !== 1) : PICK_TRIES;
                const t = tries[(slot.libTries - 1) % tries.length];
                const r = slot.rect;
                const bx = t ? sh.dx + (t[0] * r.w) / frame.W : 0;
                const by = t ? sh.dy + (t[1] * r.w) / frame.H : 0;
                lr = libPick(frame.px, frame.W, frame.H, { x: r.x + bx * frame.W, y: r.y + by * frame.H, w: r.w, h: r.h }, slot.kind);
                // (Where it was found, from the slot as laid out.)
                if (lr && lr.at) lr.at = { dx: lr.at.dx + bx, dy: lr.at.dy + by };
            }
            slot.libTop = lr ? lr.top : null;
            // The closest answer any try of this picture gave (tries look a little to the sides, most of them off).
            if (!same || !slot.libBest || (lr && lr.sim >= slot.libBest.sim)) slot.libBest = lr ? { top: lr.top, sim: lr.sim } : null;
            slot.libF = slot.feat;
            return lr;
        }

        function commitPicture(slot, f, rec, selecting, prev, continuous) {
            const before = { f: slot.stableF, label: slot.label, skin: slot.skin };
            slot.prevStable = before.f ? before : slot.prevStable;
            slot.stableF = f;
            slot.pendF = null;
            slot.pendN = 0;
            slot.cand = null;
            slot.candN = 0;
            slot.learn = null;
            if (rec !== UNKNOWN) {
                setLabel(slot, rec, false);
                return;
            }
            // The built-in library knows every skin on the wiki.
            slot.agree = null;
            if (libBudget > 0) {
                libBudget--;
                if (lookUpPick(slot)) return;
            }
            // Swapped in from a teammate's slot?
            for (const o of (continuous ? Object.values(slots) : [])) {
                if (o === slot || o.group !== slot.group) continue;
                // Only a named hero moves between rows; an empty picture never does.
                const seen = [prev[o.id], o.prevStable].filter((p) => p && p.f && p.label !== EMPTY);
                const hit = seen.find((p) => dot(p.f, f) >= SAME_PICTURE);
                if (hit) {
                    setLabel(slot, hit.label || UNKNOWN, hit.skin);
                    return;
                }
            }
            // Same player, new look: keep the name if the pick was locked when it was named.
            if (continuous && isHeroLabel(before.label) && slot.settled === before.label && !selecting && !pickedElsewhere(slot, before.label)) {
                setLabel(slot, before.label, true);
                if (AUTO_LEARN[slot.kind]) slot.learn = { hero: before.label };
                return;
            }
            setLabel(slot, UNKNOWN, false);
        }

        function addRef(slot, hero, auto) {
            const { q, s } = quantize(slot.feat);
            const thumb = slot.thumb || (slot.rect ? makeThumb(slot.rect) : null);
            const ref = { k: slot.kind, h: hero, q, s, t: thumb, at: Date.now(), f: dequantize(q, s) };
            if (auto) ref.a = 1;
            // A newer answer for the same picture replaces older ones that disagree.
            refs = refs.filter((r) => !(r.k === slot.kind && r.h !== hero && r.f.length === slot.feat.length && dot(r.f, slot.feat) >= 0.95));
            refs.push(ref);
            const ofKind = refs.filter((r) => r.k === slot.kind);
            if (ofKind.length > MAX_REFS_PER_KIND) {
                // Drop the oldest, automatic ones first.
                const order = ofKind.slice().sort((a, b) => (b.a ? 1 : 0) - (a.a ? 1 : 0) || a.at - b.at);
                const drop = new Set(order.slice(0, ofKind.length - MAX_REFS_PER_KIND));
                refs = refs.filter((r) => !drop.has(r));
            }
            save();
            return thumb;
        }

        /** Reads every slot of one picture of the screen (nothing is remembered yet). */
        function readBoard(px, W, H, measured, colours, excl, src) {
            const layout = shifted(measured, src);
            const landmark = checkLandmark(px, W, H, layout, colours);
            nearSearch = landmark.visible || wasVisible;
            const results = [];
            const glows = {};
            const shiftVotes = [];
            let strong = 0;
            let heroes = 0;
            GROUP_KEYS.forEach((g) => {
                for (let i = 0; i < SLOTS_PER_GROUP; i++) {
                    const slot = slots[g + i];
                    const r = slotRect(g, layout[g], i, W, H);
                    slot.rect = r;
                    slot.src = src;
                    slot.covered = excl.some((e) => overlaps(e, [r.x / W, r.y / H, (r.x + r.w) / W, (r.y + r.h) / H]));
                    if (slot.covered) continue;
                    const { f, spread, flat2 } = feature(px, W, H, r, slot.kind);
                    let emptyRow = false;
                    if (slot.kind !== 'ban') {
                        let glow = false;
                        let known = false;
                        glowRects(g, layout[g], i, W, H).forEach((gr) => {
                            if (excl.some((e) => overlaps(e, [gr.x / W, gr.y / H, (gr.x + gr.w) / W, (gr.y + gr.h) / H]))) return;
                            known = true;
                            const c = avgColor(px, W, H, gr.x, gr.y, gr.w, gr.h);
                            if (gr.st.test(c)) glow = true;
                            if (gr.st.empty && gr.st.empty(c)) emptyRow = true;
                        });
                        glows[slot.id] = { glow, known };
                    }
                    // A flat, featureless or single-colour crop can't be a hero picture.
                    let res = spread < 3 || flat2 < FLAT_EMPTY || emptyRow ? { label: EMPTY, sim: 1, margin: 1 } : bestMatch(f, slot.kind);
                    // (Not when it is sure the slot is empty; the built-in empty pictures alone don't count.)
                    if (slot.kind === 'ban' && !sure(res, slot.kind)) {
                        slot.feat = f;
                        const lr = libLookup(slot, px, W, H);
                        if (lr && lr.ok) {
                            res = { label: lr.label, sim: lr.sim, margin: lr.margin, lib: true };
                            if (lr.at && lr.label !== EMPTY) shiftVotes.push({ g, at: lr.at });
                        }
                    }
                    if (sure(res, slot.kind)) {
                        strong++;
                        if (res.label !== EMPTY) heroes++;
                    }
                    results.push({ slot, f, res });
                }
            });
            // The draft screen: its colours where the bans are, or at least three heroes recognised for sure. (Empty
            // slots alone don't count: any dark or plain screen, like a black loading screen, looks "empty".)
            const visible = landmark.visible || heroes >= 3;
            // Bans found off their spot move their row, once it's clearly the draft screen.
            if (visible) {
                ['banA', 'banE'].forEach((g) => {
                    const votes = shiftVotes.filter((v) => v.g === g).map((v) => v.at);
                    if (!votes.length) return;
                    const mid = (list) => list.slice().sort((a, b) => a - b)[list.length >> 1];
                    learnShift(src, g, { dx: mid(votes.map((v) => v.dx)), dy: mid(votes.map((v) => v.dy)) });
                });
            }
            return { landmark, results, glows, strong, visible };
        }

        // A video of the draft screen (YouTube, a screen recording) sits inside black bars: at the sides on a wide
        // phone, or above and below. Returns the picture inside them, or null when there are no bars.
        function contentBox(px, W, H) {
            const dark = (x, y) => {
                const o = (y * W + x) * 4;
                return px[o] + px[o + 1] + px[o + 2] < 60;
            };
            const steps = 48;
            const colDark = (x) => {
                for (let k = 0; k < steps; k++) if (!dark(x, Math.min(H - 1, Math.floor(((k + 0.5) / steps) * H)))) return false;
                return true;
            };
            const rowDark = (y, x0, x1) => {
                for (let k = 0; k < steps; k++) if (!dark(Math.min(x1 - 1, x0 + Math.floor(((k + 0.5) / steps) * (x1 - x0))), y)) return false;
                return true;
            };
            let left = 0;
            let right = W - 1;
            while (left < W * 0.35 && colDark(left)) left += 2;
            while (right > W * 0.65 && colDark(right)) right -= 2;
            let top = 0;
            let bottom = H - 1;
            while (top < H * 0.35 && rowDark(top, left, right)) top += 2;
            while (bottom > H * 0.65 && rowDark(bottom, left, right)) bottom -= 2;
            const w = right - left + 1;
            const h = bottom - top + 1;
            if (w > W * 0.97 && h > H * 0.97) return null; // no bars
            if (w < W * 0.3 || h < H * 0.3 || w / h < 1.3) return null; // not a landscape picture
            return { x: left, y: top, w, h };
        }

        /** frame: { img: dataURL, excl: [[x0,y0,x1,y1]] }; returns { visible, strong, landmark, ms } */
        async function process(frame, opts) {
            const t0 = performance.now();
            if (!libLoading) loadLibrary(opts && opts.libBase);
            await libLoading;
            const layout = { ...DEFAULT_LAYOUT, ...((opts && opts.layout) || {}) };
            const colours = (opts && opts.landmark) || DEFAULT_LANDMARK;
            const blob = await (await fetch(frame.img)).blob();
            const bmp = await createImageBitmap(blob);
            const W = bmp.width;
            const H = bmp.height;
            canvas = canvas || document.createElement('canvas');
            if (canvas.width !== W || canvas.height !== H) {
                canvas.width = W;
                canvas.height = H;
            }
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(bmp, 0, 0);
            const px = ctx.getImageData(0, 0, W, H).data;
            if (lastFrame && lastFrame.bmp && lastFrame.bmp.close) lastFrame.bmp.close();
            lastFrame = { bmp, px, W, H };

            const excl = frame.excl || [];
            if (opts && opts.autoLearn !== undefined) autoLearn = !!opts.autoLearn;
            let pass = readBoard(px, W, H, layout, colours, excl, 'full');
            // Not the draft screen as it is: maybe a video of one (YouTube, a recording) with black bars around it.
            // Read the picture inside the bars instead.
            if (!pass.visible) {
                const box = contentBox(px, W, H);
                if (box) {
                    const cbmp = await createImageBitmap(bmp, box.x, box.y, box.w, box.h);
                    cropCanvas = cropCanvas || document.createElement('canvas');
                    cropCanvas.width = box.w;
                    cropCanvas.height = box.h;
                    const cctx = cropCanvas.getContext('2d', { willReadFrequently: true });
                    cctx.drawImage(cbmp, 0, 0);
                    const cpx = cctx.getImageData(0, 0, box.w, box.h).data;
                    const cexcl = excl.map(([a, b, c, d]) => [(a * W - box.x) / box.w, (b * H - box.y) / box.h, (c * W - box.x) / box.w, (d * H - box.y) / box.h]);
                    const inner = readBoard(cpx, box.w, box.h, layout, colours, cexcl, 'crop');
                    if (inner.visible) {
                        pass = inner;
                        bmp.close && bmp.close();
                        lastFrame = { bmp: cbmp, px: cpx, W: box.w, H: box.h, crop: box };
                    } else if (cbmp.close) cbmp.close();
                }
            }
            const { landmark, results, glows, strong, visible } = pass;
            wasVisible = visible;
            if (visible) {
                frameNo++;
                libBudget = LIB_PICKS_PER_READ;
                // Where every picture was before this read (to spot players swapping heroes).
                const prev = {};
                Object.values(slots).forEach((o) => { prev[o.id] = { f: o.stableF, label: o.label, skin: o.skin }; });
                results.forEach(({ slot, f, res }) => {
                    if (slot.kind === 'ban') return updateBan(slot, f, res);
                    const gl = glows[slot.id];
                    slot.glowKnown = !!(gl && gl.known);
                    if (gl && gl.glow) slot.glowAt = frameNo;
                    return updatePick(slot, f, res, prev);
                });
            }
            return { visible, strong, landmark, ms: Math.round(performance.now() - t0) };
        }

        /** Remember the picture currently in a slot as `hero` (or EMPTY). */
        function teach(slotId, hero) {
            const slot = slots[slotId];
            if (!slot || !slot.feat) return false;
            const thumb = addRef(slot, hero, false);
            slot.label = hero;
            slot.skin = false;
            slot.cand = hero;
            slot.candN = 2;
            slot.sim = 1;
            slot.thumb = thumb;
            slot.thumbFeat = slot.feat;
            slot.learn = null;
            slot.votes = [hero, hero];
            slot.namedF = slot.feat;
            if (slot.kind !== 'ban') {
                slot.stableF = slot.feat;
                slot.pendF = null;
                slot.pendN = 0;
                if (hero === EMPTY) slot.settled = null;
                else if (!slot.selecting) slot.settled = hero;
            }
            return true;
        }

        /** Heroes whose taught pictures look most like this slot (best first), for naming it quickly. */
        function suggest(slotId, n) {
            const slot = slots[slotId];
            if (!slot || !slot.feat) return [];
            const kinds = slot.kind === 'ban' ? ['ban'] : ['pickE', 'pickA'];
            const best = new Map();
            // The library's closest heroes first (worked out now if this picture wasn't looked up yet).
            const fresh = slot.libBest && slot.libF && dot(slot.libF, slot.feat) >= SAME_PICTURE;
            const top = fresh ? slot.libBest.top : (libLookup(slot) || {}).top;
            (top || []).forEach(({ hero, sim }) => best.set(hero, sim));
            kinds.forEach((k) => {
                const penalty = k === slot.kind ? 0 : 0.05; // the other side's portraits are cropped a bit differently
                allRefs(k).forEach((r) => {
                    if (r.h === EMPTY || r.h === UNKNOWN || r.f.length !== slot.feat.length) return;
                    const sim = dot(slot.feat, r.f) - penalty;
                    if (!best.has(r.h) || sim > best.get(r.h)) best.set(r.h, sim);
                });
            });
            return [...best.entries()].sort((a, b) => b[1] - a[1]).slice(0, n || 6).map(([hero, sim]) => ({ hero, sim }));
        }

        function forget(pred) {
            const before = refs.length;
            refs = refs.filter((r) => !pred(r));
            if (refs.length !== before) save();
            GROUP_KEYS.forEach((g) => {
                for (let i = 0; i < SLOTS_PER_GROUP; i++) {
                    const s = slots[g + i];
                    s.cand = null;
                    s.candN = 0;
                    // Look at every picture afresh.
                    s.stableF = null;
                    s.prevStable = null;
                    s.settled = null;
                    s.learn = null;
                    s.votes = [];
                    s.agree = null;
                    s.libF = null;
                }
            });
            return before - refs.length;
        }

        // For a picture it can't name for sure: the library's best guess, when it is a fair bit ahead of the next hero
        // and not already named in another slot (a hero is picked or banned once a game).
        const GUESS_SIM = 0.72;
        const GUESS_LEAD = 0.04;
        function guessFor(s) {
            const fresh = s.libBest && s.libF && s.feat && dot(s.libF, s.feat) >= SAME_PICTURE;
            if (!fresh) return null;
            const named = new Set(Object.values(slots).filter((o) => o !== s && isHeroLabel(o.label)).map((o) => o.label));
            const top = s.libBest.top.filter((t) => !named.has(t.hero));
            if (!top[0] || top[0].sim < GUESS_SIM) return null;
            return !top[1] || top[0].sim - top[1].sim >= GUESS_LEAD ? top[0].hero : null;
        }

        function view() {
            return GROUP_KEYS.flatMap((g) => {
                const out = [];
                for (let i = 0; i < SLOTS_PER_GROUP; i++) {
                    const s = slots[g + i];
                    const guess = s.label === UNKNOWN ? guessFor(s) : null;
                    out.push({ id: s.id, group: g, i, kind: s.kind, label: s.label, sim: s.sim, thumb: s.thumb, covered: s.covered, canTeach: !!s.feat, skin: !!s.skin, picking: !!s.selecting, guess });
                }
                return out;
            });
        }

        /** Latest taught picture per hero (used as avatars). Prefers portraits over ban icons. */
        function heroThumbs() {
            const out = {};
            const rank = { pickE: 3, pickA: 2, ban: 1 };
            refs.forEach((r) => {
                if (!r.t || r.h === EMPTY) return;
                const cur = out[r.h];
                if (!cur || rank[r.k] >= cur.rank) out[r.h] = { t: r.t, rank: rank[r.k] };
            });
            return Object.fromEntries(Object.entries(out).map(([h, v]) => [h, v.t]));
        }

        return {
            process,
            teach,
            suggest,
            forget,
            view,
            heroThumbs,
            sampleLandmark,
            refs: () => refs.map(({ f, ...r }) => r),
            slotRect,
            // Forget where icons were found (one group, or all): positions set by hand start from where they're set.
            resetShift: (group) => {
                shift = group ? { full: { ...shift.full, [group]: undefined }, crop: { ...shift.crop, [group]: undefined } } : { full: {}, crop: {} };
                try { store.setItem(SHIFT_KEY, JSON.stringify(shift)); } catch (e) { /* not kept */ }
            },
            // pictures: skin portraits (each is kept as-is and mirrored, hence / 2)
            library: () => (LIB ? { made: LIB.made, heroes: LIB.heroes.length, pictures: LIB.kinds.pickE ? LIB.kinds.pickE.n / 2 : 0 } : null),
        };
    }

    window.JOSVision = { createEngine, loadLibrary, _lib: { get: () => LIB, libPick, libBan, libBanNear, feature }, GROUPS, GROUP_KEYS, DEFAULT_LAYOUT, DEFAULT_LANDMARK, EMPTY, UNKNOWN, slotRect, REFS_KEY };
})();
