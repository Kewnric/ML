import { useEffect, useState } from 'react';
import { HERO_BY_ID } from '../data/heroes.js';
import { wikiIconUrl } from '../data/wikiIcons.js';

export const heroName = (heroId) => (HERO_BY_ID[heroId] ? HERO_BY_ID[heroId].name : heroId);

// Pictures to try in order: the official portrait, then the hero's icon on the wiki.
export const heroImages = (heroId) => [HERO_BY_ID[heroId] ? HERO_BY_ID[heroId].image : null, wikiIconUrl(heroId)].filter(Boolean);

// Official portrait filling its container, the wiki icon if that can't load, and the hero's initials if neither can.
export default function HeroAvatar({ heroId, className = '' }) {
    const [failed, setFailed] = useState(0);
    const name = heroName(heroId);
    const imageSrc = heroImages(heroId)[failed];

    useEffect(() => { setFailed(0); }, [heroId]);

    return (
        <div className={`relative overflow-hidden bg-ink-4 flex items-center justify-center ${className}`}>
            {imageSrc
                // Not draggable itself, so a drag starts from the hero card around it instead of the image file.
                ? <img src={imageSrc} alt={name} draggable={false} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={() => setFailed((n) => n + 1)} />
                : <span className="label text-fg-muted">{name.substring(0, 2)}</span>}
        </div>
    );
}
