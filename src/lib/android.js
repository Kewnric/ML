// Inside the Android app (MainActivity.kt) the page talks to the app through window.AndroidApp. Everything here
// does nothing in a normal browser.
import { useEffect, useRef } from 'react';

const bridge = () => (typeof window !== 'undefined' ? window.AndroidApp : null);

// The app object when this page runs inside the Android app (it then shows its buttons in the page's header).
export const nativeApp = () => {
    const app = bridge();
    return app && typeof app.hostButtons === 'function' ? app : null;
};

// Backup files: a WebView can't download blob: links, so the text goes to the app's "Save as" dialog instead.
// Returns false in a browser, where the normal download is used.
export const saveWithApp = (filename, text) => {
    const app = bridge();
    if (!app || typeof app.saveFile !== 'function') return false;
    app.saveFile(filename, text);
    return true;
};

// The phone's Back button. The app asks window.josBack() first; it closes the top-most open sheet or dialog
// (the one registered last at the highest level), and returns false when nothing is open, so the app goes to the
// background instead. Level 0 is for whole-screen steps such as "go back to the Draft tab".
const handlers = [];
if (typeof window !== 'undefined') {
    window.josBack = () => {
        if (!handlers.length) return false;
        const top = handlers.reduce((best, entry) => (entry.level >= best.level ? entry : best));
        return top.run() !== false;
    };
}

export function useBackHandler(active, onBack, level = 1) {
    const ref = useRef(onBack);
    ref.current = onBack;
    useEffect(() => {
        if (!active) return undefined;
        const entry = { level, run: () => ref.current() };
        handlers.push(entry);
        return () => {
            const at = handlers.indexOf(entry);
            if (at >= 0) handlers.splice(at, 1);
        };
    }, [active, level]);
}
