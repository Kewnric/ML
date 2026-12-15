// Drag and drop by touch. The app's drag and drop uses the browser's own drag events, which phones (and the
// Android app's WebView) don't send for a finger. Here a long press on anything draggable starts the same drag:
// the hero follows your finger, lists scroll when you hold near their edge, and lifting your finger drops it.
// A quick tap still taps, and a swipe still scrolls.
const HOLD_MS = 300;
const MOVE_TOLERANCE = 10;
const EDGE = 48;
const MAX_SCROLL_STEP = 14;

let installed = false;

const isTouchScreen = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches;

function fire(target, type, drag, x, y) {
    if (!target) return null;
    const event = new DragEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, dataTransfer: drag.data });
    target.dispatchEvent(event);
    return event;
}

// The nearest ancestor that scrolls vertically or sideways, for holding near its edge.
function scrollerAt(el) {
    for (let node = el; node && node !== document.body; node = node.parentElement) {
        const style = getComputedStyle(node);
        const y = /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1;
        const x = /(auto|scroll)/.test(style.overflowX) && node.scrollWidth > node.clientWidth + 1;
        if (x || y) return { node, x, y };
    }
    return null;
}

function makeGhost(source, x, y) {
    const rect = source.getBoundingClientRect();
    const ghost = source.cloneNode(true);
    ghost.removeAttribute('id');
    Object.assign(ghost.style, {
        position: 'fixed',
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        margin: '0',
        zIndex: '9999',
        pointerEvents: 'none',
        opacity: '0.85',
        transform: 'scale(1.08)',
        boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        transition: 'none',
    });
    document.body.appendChild(ghost);
    return { el: ghost, dx: x - rect.left, dy: y - rect.top };
}

export function installTouchDrag() {
    if (installed || !isTouchScreen() || typeof DataTransfer === 'undefined') return;
    installed = true;
    let pending = null; // { source, x, y, timer }
    let drag = null; // { source, data, ghost, over, accepted, x, y, frame }

    const cancelPending = () => {
        if (pending) clearTimeout(pending.timer);
        pending = null;
    };

    const autoScroll = () => {
        if (!drag) return;
        const el = document.elementFromPoint(drag.x, drag.y);
        const box = el && scrollerAt(el);
        if (box) {
            const r = box.node.getBoundingClientRect();
            const step = (distance) => Math.ceil(MAX_SCROLL_STEP * (1 - distance / EDGE));
            if (box.y && drag.y < r.top + EDGE) box.node.scrollTop -= step(drag.y - r.top);
            else if (box.y && drag.y > r.bottom - EDGE) box.node.scrollTop += step(r.bottom - drag.y);
            if (box.x && drag.x < r.left + EDGE) box.node.scrollLeft -= step(drag.x - r.left);
            else if (box.x && drag.x > r.right - EDGE) box.node.scrollLeft += step(r.right - drag.x);
        }
        drag.frame = requestAnimationFrame(autoScroll);
    };

    const moveTo = (x, y) => {
        drag.x = x;
        drag.y = y;
        drag.ghost.el.style.left = `${x - drag.ghost.dx}px`;
        drag.ghost.el.style.top = `${y - drag.ghost.dy}px`;
        const el = document.elementFromPoint(x, y);
        if (el !== drag.over) {
            if (drag.over) fire(drag.over, 'dragleave', drag, x, y);
            if (el) fire(el, 'dragenter', drag, x, y);
            drag.over = el;
        }
        const over = fire(el, 'dragover', drag, x, y);
        drag.accepted = Boolean(over && over.defaultPrevented);
    };

    const start = () => {
        const { source, x, y } = pending;
        pending = null;
        const data = new DataTransfer();
        drag = { source, data, ghost: null, over: null, accepted: false, x, y, frame: 0 };
        const begin = fire(source, 'dragstart', drag, x, y);
        if (begin && begin.defaultPrevented) {
            drag = null;
            return;
        }
        drag.ghost = makeGhost(source, x, y);
        if (navigator.vibrate) navigator.vibrate(12);
        moveTo(x, y);
        drag.frame = requestAnimationFrame(autoScroll);
    };

    const finish = (drop) => {
        const current = drag;
        drag = null;
        cancelAnimationFrame(current.frame);
        current.ghost.el.remove();
        if (drop && current.accepted && current.over) fire(current.over, 'drop', current, current.x, current.y);
        else if (current.over) fire(current.over, 'dragleave', current, current.x, current.y);
        fire(current.source, 'dragend', current, current.x, current.y);
    };

    document.addEventListener('touchstart', (e) => {
        if (drag || e.touches.length !== 1) { cancelPending(); return; }
        const source = e.target instanceof Element ? e.target.closest('[draggable="true"]') : null;
        if (!source) return;
        const t = e.touches[0];
        pending = { source, x: t.clientX, y: t.clientY, timer: setTimeout(start, HOLD_MS) };
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
        const t = e.touches[0];
        if (pending && (Math.abs(t.clientX - pending.x) > MOVE_TOLERANCE || Math.abs(t.clientY - pending.y) > MOVE_TOLERANCE)) cancelPending();
        if (!drag) return;
        e.preventDefault(); // no scrolling while a hero is held
        moveTo(t.clientX, t.clientY);
    }, { passive: false });

    document.addEventListener('touchend', (e) => {
        cancelPending();
        if (!drag) return;
        e.preventDefault(); // the lifted finger isn't also a tap
        finish(true);
    }, { passive: false });

    document.addEventListener('touchcancel', () => {
        cancelPending();
        if (drag) finish(false);
    });

    // The phone's own long-press menu and any drag it starts by itself would fight the one above.
    document.addEventListener('contextmenu', (e) => {
        if (e.target instanceof Element && e.target.closest('[draggable="true"]')) e.preventDefault();
    });
    document.addEventListener('dragstart', (e) => {
        if (e.isTrusted && isTouchScreen()) {
            e.preventDefault();
            e.stopPropagation();
        }
    }, true);
}
