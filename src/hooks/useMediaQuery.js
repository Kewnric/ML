import { useEffect, useState } from 'react';

const matches = (query) => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;

// True while the media query matches, updated when the window turns or resizes.
export function useMediaQuery(query) {
    const [on, setOn] = useState(() => matches(query));
    useEffect(() => {
        if (typeof window.matchMedia !== 'function') return undefined;
        const list = window.matchMedia(query);
        const update = () => setOn(list.matches);
        update();
        list.addEventListener('change', update);
        return () => list.removeEventListener('change', update);
    }, [query]);
    return on;
}

// A phone turned sideways: the same screens as Tailwind's `short:` (tailwind.config.js).
export const SHORT_LANDSCAPE = '(orientation: landscape) and (max-height: 520px)';
