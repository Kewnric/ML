import { describe, expect, it } from 'vitest';
import { HERO_BY_ID } from '../src/data/heroes.js';
import { createDraft, detectFirstPick, setSlot } from '../src/lib/draft.js';
import { detectBanCount, emptySlots, guessEnemyJungler, inferFirstPick, isFreshBoard, mergeSlots } from '../src/lib/screenDraft.js';

const lanesOf = (id) => (HERO_BY_ID[id] ? HERO_BY_ID[id].lanes : []);

// Ranked order 1-2-2-2-2-1: which team makes each of the ten picks.
const ORDER = ['F', 'S', 'S', 'F', 'F', 'S', 'S', 'F', 'F', 'S'];
const countsAfter = (n, first) => {
    const firstCount = ORDER.slice(0, n).filter((t) => t === 'F').length;
    const secondCount = n - firstCount;
    return first === 'ally' ? { ally: firstCount, enemy: secondCount } : { ally: secondCount, enemy: firstCount };
};
const turnAfter = (n, first) => (ORDER[n] === 'F' ? first : first === 'ally' ? 'enemy' : 'ally');

describe('inferFirstPick', () => {
    for (const first of ['ally', 'enemy']) {
        it(`tells that ${first} picks first at every point of the draft`, () => {
            for (let n = 0; n < 10; n += 1) {
                const counts = countsAfter(n, first);
                const turn = turnAfter(n, first);
                expect(inferFirstPick({ ...counts, picking: { [turn]: true } })).toBe(first);
                // Without the glow, odd pick counts still give it away.
                expect(inferFirstPick(counts)).toBe(n % 2 === 1 ? first : null);
            }
        });
    }

    it("won't guess from counts that can't happen", () => {
        expect(inferFirstPick({ ally: 3, enemy: 0 })).toBeNull();
        expect(inferFirstPick({ ally: 2, enemy: 0, picking: { ally: true } })).toBeNull();
        expect(inferFirstPick({ ally: 5, enemy: 5, picking: { ally: true } })).toBeNull();
        expect(inferFirstPick({ ally: 0, enemy: 0, picking: { ally: true, enemy: true } })).toBeNull();
    });
});

describe('detectBanCount', () => {
    it('starts at 3 and grows to the most bans seen', () => {
        const slots = emptySlots();
        expect(detectBanCount(slots)).toBe(3);
        slots.enemyBans[2] = 'ling';
        expect(detectBanCount(slots)).toBe(3);
        slots.allyBans[3] = 'fanny';
        expect(detectBanCount(slots)).toBe(4);
        slots.enemyBans[4] = 'saber';
        expect(detectBanCount(slots)).toBe(5);
    });

    it('leaves room to type more bans by hand once three are in', () => {
        const slots = emptySlots();
        expect(detectBanCount(slots, 1)).toBe(3);
        slots.allyBans[2] = 'ling';
        expect(detectBanCount(slots, 1)).toBe(4);
        slots.allyBans[4] = 'fanny';
        expect(detectBanCount(slots, 1)).toBe(5);
    });
});

describe('mergeSlots', () => {
    it('keeps the screen, fills gaps with your fixes, and never shows a hero twice', () => {
        const screen = emptySlots();
        screen.enemy[0] = 'ling';
        screen.allyBans[0] = 'fanny';
        const manual = emptySlots();
        manual.enemy[0] = 'saber'; // the screen already has a hero there
        manual.enemy[1] = 'fanny'; // already banned on screen
        manual.enemy[2] = 'aulus';
        const merged = mergeSlots(screen, manual);
        expect(merged.enemy).toEqual(['ling', null, 'aulus', null, null]);
        expect(merged.allyBans[0]).toBe('fanny');
        expect(isFreshBoard(merged)).toBe(false);
        expect(isFreshBoard(emptySlots())).toBe(true);
    });
});

describe('guessEnemyJungler', () => {
    it('picks the enemy who only jungles', () => {
        const pureJungler = Object.values(HERO_BY_ID).find((h) => h.lanes.length === 1 && h.lanes[0] === 'Jungling');
        const laner = Object.values(HERO_BY_ID).find((h) => !h.lanes.includes('Jungling'));
        expect(guessEnemyJungler([laner.id, pureJungler.id, null], lanesOf)).toBe(pureJungler.id);
        expect(guessEnemyJungler([laner.id], lanesOf)).toBeNull();
        expect(guessEnemyJungler([], lanesOf)).toBeNull();
    });
});

describe('detectFirstPick (the app)', () => {
    it("sets the first pick from the draft's first hero", () => {
        const draft = createDraft({ firstPick: 'ally' });
        const next = detectFirstPick(draft, setSlot(draft, { group: 'enemy', index: 0 }, 'ling'));
        expect(next.firstPick).toBe('enemy');
        const later = detectFirstPick(next, setSlot(next, { group: 'ally', index: 0 }, 'saber'));
        expect(later.firstPick).toBe('enemy');
        const bansOnly = detectFirstPick(draft, setSlot(draft, { group: 'enemyBans', index: 0 }, 'fanny'));
        expect(bansOnly.firstPick).toBe('ally');
    });
});
