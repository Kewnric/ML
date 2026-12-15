import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HERO_BY_ID } from '../src/data/heroes.js';
import { JUNGLE_META, META_BLIND_POINTS, META_POINTS, metaTierOf } from '../src/data/meta.js';
import { WIKI_ICONS, wikiIconUrl } from '../src/data/wikiIcons.js';
import { dataReducer } from '../src/lib/dataReducer.js';
import { emptyData } from '../src/lib/saveData.js';
import { blindRanking, DEFAULT_COMFORT_WEIGHT, scoreJunglers } from '../src/lib/scoring.js';
import { allEffectiveTiers } from '../src/lib/skillGroups.js';
import { hasNoRatings, isStarterPack, mergeStarterPack, packByIds } from '../src/lib/starterPack.js';

const PACK = JSON.parse(fs.readFileSync(new URL('../starter-pack/jungleros-starter-pack.json', import.meta.url), 'utf8'));

const mine = (entries) => Object.fromEntries(Object.entries(entries).map(([heroId, tier]) => [heroId, { tier, source: 'hero' }]));

test('every meta jungler and backup icon is a real hero', () => {
  ['S', 'A', 'C'].forEach((tier) => JUNGLE_META[tier].forEach((id) => assert.ok(HERO_BY_ID[id], `${id} in meta ${tier}`)));
  Object.keys(WIKI_ICONS).forEach((id) => assert.ok(HERO_BY_ID[id], `${id} in wikiIcons`));
  assert.equal(Object.keys(WIKI_ICONS).length, Object.keys(HERO_BY_ID).length);
  assert.match(wikiIconUrl('ling'), /^https:\/\/static\.wikia\.nocookie\.net\/mobile-legends\/images\/[0-9a-f]\/[0-9a-f]{2}\/Hero\d+-icon/);
  assert.equal(metaTierOf('sun'), 'S');
  assert.equal(metaTierOf('lancelot'), 'C');
  assert.equal(metaTierOf('karina'), 'B');
});

test('the starter pack maps to hero ids with nothing left over', () => {
  assert.ok(isStarterPack(PACK));
  const { matchups, junglers, unmatched } = packByIds(PACK);
  assert.deepEqual(unmatched, []);
  assert.equal(junglers.length, 45);
  const count = Object.values(matchups).reduce((n, entries) => n + Object.keys(entries).length, 0);
  assert.equal(count, 5940);
  assert.ok(matchups.balmond.saber.tier);
});

test('a fresh install takes the whole pack and the pack junglers join the roster', () => {
  const data = emptyData();
  assert.ok(hasNoRatings(data));
  const merged = mergeStarterPack(data, PACK, allEffectiveTiers(data));
  assert.equal(merged.added, 5940);
  assert.equal(merged.kept, 0);
  assert.ok(merged.data.junglers.includes('hilda'));
  assert.ok(merged.data.junglers.includes('sora'));
  assert.equal(merged.data.matchups.balmond.saber.sp, 1);
  assert.ok(!hasNoRatings(merged.data));
});

test('loading the pack again keeps your own ratings and refreshes only untouched pack ones', () => {
  const first = mergeStarterPack(emptyData(), PACK, {}).data;
  // You change one pack rating: it becomes yours.
  const edited = dataReducer(first, { type: 'setTier', junglerId: 'balmond', enemyId: 'saber', tier: 'D' });
  assert.equal(edited.matchups.balmond.saber.tier, 'D');
  assert.equal(edited.matchups.balmond.saber.sp, undefined);
  const again = mergeStarterPack(edited, PACK, allEffectiveTiers(edited));
  assert.equal(again.data.matchups.balmond.saber.tier, 'D');
  assert.equal(again.kept, 1);
  assert.equal(again.refreshed, 5939);
  assert.equal(again.added, 0);
});

test('a matchup rated through a skill group is not replaced by the pack', () => {
  const data = emptyData();
  const tiers = { balmond: { saber: { tier: 'S', source: 'group' } } };
  const merged = mergeStarterPack(data, PACK, tiers);
  assert.equal(merged.data.matchups.balmond.saber, undefined);
  assert.equal(merged.kept, 1);
});

test('meta tiers add points to a counter pick only when turned on', () => {
  const base = { junglerIds: ['sun', 'lancelot', 'karina'], enemyIds: ['tigreal'], tiersByJungler: {}, comfortWeight: DEFAULT_COMFORT_WEIGHT, heroIds: ['tigreal'] };
  const off = Object.fromEntries(scoreJunglers(base).ranked.map((e) => [e.id, e]));
  const on = Object.fromEntries(scoreJunglers({ ...base, useMeta: true }).ranked.map((e) => [e.id, e]));
  assert.equal(off.sun.total, 50);
  assert.equal(off.sun.meta, null);
  assert.equal(on.sun.total, 50 + META_POINTS.S);
  assert.equal(on.lancelot.total, 50 + META_POINTS.C);
  assert.equal(on.karina.total, 50);
  assert.equal(scoreJunglers({ ...base, useMeta: true }).top.id, 'sun');
});

test('blind pick ranks on the whole tier list, comfort and the meta, skipping taken junglers', () => {
  const tiersByJungler = { karina: mine({ tigreal: 'S', miya: 'S' }), sun: mine({ tigreal: 'C' }) };
  const result = scoreJunglers({ junglerIds: ['sun', 'karina', 'ling'], enemyIds: [], unavailableIds: ['ling'], tiersByJungler, useMeta: true });
  assert.equal(result.mode, 'waiting');
  assert.deepEqual(result.ranked, []);
  const byId = Object.fromEntries(result.blind.map((e) => [e.id, e]));
  assert.equal(byId.ling, undefined);
  assert.equal(byId.karina.overall, 100);
  assert.equal(byId.karina.total, 100 * 0.7 + 50 * 0.3);
  assert.equal(byId.sun.total, 25 * 0.7 + 50 * 0.3 + META_BLIND_POINTS.S);
  const noMeta = blindRanking({ junglerIds: ['sun'], tiersByJungler: {} });
  assert.equal(noMeta[0].total, 50);
  assert.equal(noMeta[0].meta, null);
});
