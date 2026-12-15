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

// Voice control. The app's WebView has no speech recognition of its own, so the page gets a SpeechRecognition that
// listens through Android's speech recognizer (SpeechBridge.kt) and behaves like the browser's: start(), stop(),
// abort(), and onstart / onresult / onerror / onend with the same kind of events. The app asks for the microphone
// permission the first time it's used.
export const nativeSpeech = () => {
    const app = bridge();
    return app && typeof app.speechStart === 'function' ? app : null;
};

const call = (handler, target, event) => {
    if (typeof handler === 'function') handler.call(target, event);
};

function installAndroidSpeech() {
    const app = nativeSpeech();
    if (!app || window.SpeechRecognition || window.webkitSpeechRecognition) return;
    let active = null;
    let nextId = 1;
    window.__josSpeech = (event) => {
        if (active && event && event.id === active.sessionId) active.handle(event);
    };

    class AndroidSpeechRecognition {
        constructor() {
            this.lang = 'en-US';
            this.continuous = false;
            this.interimResults = false;
            this.maxAlternatives = 1;
            this.onstart = null;
            this.onresult = null;
            this.onerror = null;
            this.onend = null;
            this.sessionId = 0;
            this.results = [];
        }

        start() {
            if (active && active !== this) active.abort();
            this.sessionId = nextId;
            nextId += 1;
            this.results = [];
            active = this;
            app.speechStart(this.sessionId, String(this.lang || ''), Boolean(this.interimResults), Number(this.maxAlternatives) || 1, JSON.stringify(this.hints || []));
        }

        stop() {
            if (active === this) app.speechStop(this.sessionId);
        }

        abort() {
            if (active === this) app.speechCancel(this.sessionId);
        }

        handle(event) {
            if (event.type === 'start') call(this.onstart, this, { type: 'start' });
            else if (event.type === 'result') {
                const result = (event.alternatives || []).map((alternative) => ({ transcript: alternative.transcript, confidence: alternative.confidence }));
                result.isFinal = Boolean(event.final);
                result.item = (i) => result[i];
                // A newer interim result replaces the last one; a final result ends it.
                const last = this.results.length - 1;
                const index = last >= 0 && !this.results[last].isFinal ? last : this.results.length;
                this.results[index] = result;
                const results = this.results.slice();
                results.item = (i) => results[i];
                call(this.onresult, this, { type: 'result', resultIndex: index, results });
            } else if (event.type === 'error') call(this.onerror, this, { type: 'error', error: event.error, message: '' });
            else if (event.type === 'end') {
                if (active === this) active = null;
                call(this.onend, this, { type: 'end' });
            }
        }
    }
    AndroidSpeechRecognition.native = true;
    window.SpeechRecognition = AndroidSpeechRecognition;
}
if (typeof window !== 'undefined') installAndroidSpeech();
