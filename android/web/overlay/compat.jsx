// What the overlay needs from the main app, built on the app's own modules (src/), so the overlay always
// has the same heroes, saved data and scoring as the app.
import { HEROES, LANES } from '../../../src/data/heroes.js';
import { heroImages } from '../../../src/components/HeroAvatar.jsx';

export const Icon = ({ path, size = 24, className = '' }) => (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>{path}</svg>
);

export const Icons = {
    Search: (p) => <Icon {...p} path={<><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></>} />,
    Crown: (p) => <Icon {...p} path={<path d="m2 4 3 12h14l3-12-6 7-4-7-4 7-6-7zm3 16h14"/>} />,
    RotateCcw: (p) => <Icon {...p} path={<><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></>} />,
    Plus: (p) => <Icon {...p} path={<><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></>} />,
};

// Lanes, under the overlay's older name.
export const HERO_ROLES = LANES;

// Every hero by name, with their lanes; `role` is the main lane (it picks the avatar colour).
export const ALL_HEROES = HEROES.map((hero) => ({ id: hero.id, name: hero.name, lanes: hero.lanes, role: hero.lanes[0] }));

export const TIER_COLORS = { S: 'bg-red-500', A: 'bg-orange-500', B: 'bg-yellow-500', C: 'bg-blue-500', D: 'bg-gray-500' };

// Pictures to try for a hero, by name: official portrait, then the wiki icon.
export const heroPictures = (name) => {
    const hero = HEROES.find((h) => h.name === name);
    return hero ? heroImages(hero.id) : [];
};
