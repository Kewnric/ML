// The in-game overlay reads the draft from the screen. This turns what it read into a draft: the hero in each slot,
// how many bans each team has, who picks first, and which enemy is their jungler. Nobody has to tell it any of that.
// Plain functions, so they can be tested without a screen.
import { LANES } from '../data/heroes.js';
import { TEAM_SIZE } from './draft.js';

export const DRAFT_GROUPS = ['enemy', 'ally', 'allyBans', 'enemyBans'];
export const MIN_BANS = 3;
export const MAX_BANS = 5;

export const emptySlots = () => ({
    enemy: Array(TEAM_SIZE).fill(null),
    ally: Array(TEAM_SIZE).fill(null),
    allyBans: Array(MAX_BANS).fill(null),
    enemyBans: Array(MAX_BANS).fill(null),
});

// What the screen shows, with your own fixes where the screen has nothing: the screen wins, and a hero only ever
// fills one slot (the first one found, picks before bans).
export function mergeSlots(screen, manual) {
    const merged = emptySlots();
    const used = new Set();
    for (const source of [screen, manual]) {
        for (const group of DRAFT_GROUPS) {
            (source[group] || []).forEach((heroId, index) => {
                if (!heroId || merged[group][index] || used.has(heroId) || index >= merged[group].length) return;
                merged[group][index] = heroId;
                used.add(heroId);
            });
        }
    }
    return merged;
}

const lastFilled = (slots) => {
    for (let index = slots.length - 1; index >= 0; index -= 1) if (slots[index]) return index + 1;
    return 0;
};

// The draft screen doesn't say how many bans there are (3, 4 or 5 a team, by rank), so it's the most seen in either
// team: 3 at first, then 4 or 5 once a fourth or fifth ban appears. `room` adds empty slots to type into by hand.
export function detectBanCount(slots, room = 0) {
    const seen = Math.max(lastFilled(slots.allyBans), lastFilled(slots.enemyBans));
    return Math.min(MAX_BANS, Math.max(MIN_BANS, seen + (seen >= MIN_BANS ? room : 0)));
}

const other = (team) => (team === 'ally' ? 'enemy' : 'ally');

// Who picks first, from one look at the screen. Ranked picks go 1-2-2-2-2-1, so:
// - nothing picked yet: the side whose slot is glowing ("picking") goes first;
// - an odd number of picks: after 1, 5 or 9 the first team has one more, after 3 or 7 one fewer;
// - an even number: the glowing side tells whose turn it is (after 4 or 8 picks that's the first team again).
// `ally` and `enemy` count picks on screen, including heroes it can't name yet; `picking` says which side glows.
// Null when this look can't tell.
export function inferFirstPick({ ally, enemy, picking = {} }) {
    const total = ally + enemy;
    const glowing = picking.ally && !picking.enemy ? 'ally' : picking.enemy && !picking.ally ? 'enemy' : null;
    if (total >= 2 * TEAM_SIZE) return null;
    if (total % 2 === 1) {
        if (Math.abs(ally - enemy) !== 1) return null;
        const more = ally > enemy ? 'ally' : 'enemy';
        return total % 4 === 1 ? more : other(more);
    }
    if (ally !== enemy || !glowing) return null;
    return total % 4 === 0 ? glowing : other(glowing);
}

// The first enemy pick who only ever jungles is their jungler; failing that, the only one who can jungle at all.
// Marking a jungler yourself always wins over this guess.
export function guessEnemyJungler(enemyIds, lanesOf) {
    const picked = enemyIds.filter(Boolean);
    const onlyJungle = picked.filter((id) => {
        const lanes = lanesOf(id);
        return lanes.length === 1 && lanes[0] === LANES.JUNGLE;
    });
    if (onlyJungle.length) return onlyJungle[0];
    const canJungle = picked.filter((id) => lanesOf(id).includes(LANES.JUNGLE));
    return canJungle.length === 1 ? canJungle[0] : null;
}

// True for a draft screen with nothing on it yet: the start of a new draft.
export const isFreshBoard = (slots) => DRAFT_GROUPS.every((group) => slots[group].every((heroId) => !heroId));
