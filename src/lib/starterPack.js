// Starter pack: researched matchup tiers and tips for every jungler, so the draft can rank picks before you've
// rated anything (starter-pack/build.py makes it). Pack ratings are ordinary tier list ratings marked `sp`;
// editing one makes it yours (dataReducer drops the mark), and loading the pack again only refreshes the ones
// still marked. Your own ratings, direct or from a skill group, are never replaced.
import { HERO_BY_ID } from '../data/heroes.js';
import { isTier } from '../data/tiers.js';
import { findHeroId } from './heroIds.js';

export const STARTER_PACK_URL = 'starter-pack/jungleros-starter-pack.json';
// Set once the pack has been loaded by itself (or wasn't needed), so clearing your ratings later sticks.
export const STARTER_AUTO_KEY = 'jos_starter_auto_v1';

export const isStarterPack = (file) => Boolean(file) && typeof file === 'object' && file.starterPack === true && file.matchupData && typeof file.matchupData === 'object';

// The pack is keyed by hero name; this turns it into hero ids. Names that aren't heroes are listed in `unmatched`.
export function packByIds(pack) {
  const unmatched = [];
  const idFor = (name) => {
    const id = findHeroId(name);
    if (!id && !unmatched.includes(name)) unmatched.push(name);
    return id;
  };
  const matchups = {};
  Object.entries(pack.matchupData || {}).forEach(([junglerName, entries]) => {
    const junglerId = idFor(junglerName);
    if (!junglerId || !entries || typeof entries !== 'object') return;
    Object.entries(entries).forEach(([enemyName, entry]) => {
      const enemyId = idFor(enemyName);
      if (!enemyId || enemyId === junglerId || !entry || !isTier(entry.tier)) return;
      const clean = { tier: entry.tier };
      if (entry.quickNote) clean.quickNote = String(entry.quickNote);
      if (entry.comment) clean.comment = String(entry.comment);
      (matchups[junglerId] = matchups[junglerId] || {})[enemyId] = clean;
    });
  });
  const junglers = [...new Set((pack.junglerList || Object.keys(pack.matchupData || {})).map(idFor).filter(Boolean))];
  return { matchups, junglers, unmatched };
}

// Adds the pack to your data. `tiersByJungler` (allEffectiveTiers) tells which matchups you already rate, directly
// or through a skill group: those stay yours. Pack junglers missing from your roster are added.
export function mergeStarterPack(data, pack, tiersByJungler = {}) {
  const { matchups: packMatchups, junglers: packJunglers } = packByIds(pack);
  let added = 0;
  let refreshed = 0;
  let kept = 0;
  const matchups = { ...data.matchups };
  Object.entries(packMatchups).forEach(([junglerId, entries]) => {
    const mine = { ...(matchups[junglerId] || {}) };
    const effective = tiersByJungler[junglerId] || {};
    Object.entries(entries).forEach(([enemyId, entry]) => {
      const current = mine[enemyId];
      if (current && current.sp) {
        mine[enemyId] = { ...entry, sp: 1 };
        refreshed += 1;
      } else if ((current && current.tier) || effective[enemyId]) {
        kept += 1;
      } else {
        // Notes you wrote on an unrated matchup stay; the pack only brings the tier (and its tips where you have none).
        mine[enemyId] = { ...entry, ...(current || {}), tier: entry.tier, sp: 1 };
        added += 1;
      }
    });
    matchups[junglerId] = mine;
  });
  const newJunglers = packJunglers.filter((id) => HERO_BY_ID[id] && !data.junglers.includes(id));
  return {
    data: { ...data, junglers: [...data.junglers, ...newJunglers], matchups },
    added,
    refreshed,
    kept,
    newJunglers,
  };
}

// True when there's nothing rated yet (no hero tiers and no skill group tiers), so the pack can load by itself.
export const hasNoRatings = (data) =>
  !Object.values(data.matchups || {}).some((entries) => Object.values(entries).some((entry) => entry && entry.tier)) &&
  !Object.values(data.groupRatings || {}).some((ratings) => Object.keys(ratings).length > 0);

export const fetchStarterPack = async (url = STARTER_PACK_URL) => {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const pack = await response.json();
  if (!isStarterPack(pack)) throw new Error('Not a starter pack');
  return pack;
};
