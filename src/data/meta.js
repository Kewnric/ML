// How strong each jungler is in the current patch. Your tier lists rate matchups only, so without this a
// jungler nobody plays could top a blind pick. Compiled from December 2026 tier lists and win and ban rates
// (patch 2.2.23 to 2.2.32: MLBBDex, MLBB Hub, esports.gg, mlbb.io). Junglers not listed are B.
// Refresh with each big patch.
export const JUNGLE_META = {
  patch: '2.2.32 · December 2026',
  S: ['sun', 'hirara', 'saber', 'freya', 'ling', 'aulus', 'nolan', 'fredrinn'],
  A: ['julian', 'yi-sun-shin', 'popol-and-kupa', 'alice', 'lukas', 'barats'],
  C: ['lancelot', 'hayabusa'],
};

export const META_TIERS = ['S', 'A', 'B', 'C'];

export const metaTierOf = (heroId) => (
  JUNGLE_META.S.includes(heroId) ? 'S'
    : JUNGLE_META.A.includes(heroId) ? 'A'
      : JUNGLE_META.C.includes(heroId) ? 'C'
        : 'B'
);

// Points added to a counter pick's viability (out of 100) when meta tiers are on.
export const META_POINTS = { S: 8, A: 4, B: 0, C: -6 };

// Before the first enemy pick there's nothing to counter, so the meta counts for more.
export const META_BLIND_POINTS = { S: 15, A: 8, B: 0, C: -10 };

export const META_LABELS = { S: 'Top of the meta', A: 'Strong this patch', B: 'Average this patch', C: 'Weak this patch' };
