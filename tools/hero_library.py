"""Build the overlay's built-in hero library (android/web/hero-lib.json + hero-lib.bin).

Mobile Legends shows picks and bans only as pictures. The overlay names them by comparing
small colour grids (see android/web/vision.js). This script makes those grids for every hero
from the Mobile Legends wiki (mobile-legends.fandom.com), so heroes are named without teaching:

- ban icons: the draft screen shows each hero's standard icon (Hero<id>1-icon.png);
- pick portraits: the screen shows part of the skin's portrait (Hero<id><skin>-portrait.png),
  on either side, sometimes mirrored. The part shown sits at a fixed place relative to the
  hero's face, which is found by locating the skin's round icon inside its portrait.

Steps (each reuses what the one before saved in the cache folder):

    python3 tools/hero_library.py fetch     # list and download wiki icons and portraits
    python3 tools/hero_library.py anchors   # find the face in every portrait
    python3 tools/hero_library.py build     # write android/web/hero-lib.json + .bin
    python3 tools/hero_library.py all       # all three

Needs numpy, pillow and opencv-python-headless. The cache (about 80 MB) goes to
tools/.hero-cache unless --cache says otherwise.

The geometry below was measured on real draft screenshots from a 20:9 phone (2712x1220):
right answers score 0.84-0.99 against these grids, other heroes and skins the wiki
doesn't have stay below about 0.88 with a lead under 0.05. vision.js holds the matching side
(slot windows, shifts, thresholds) and must stay in step with GEO and the feature code here.
"""
import argparse
import datetime
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

API = 'https://mobile-legends.fandom.com/api.php'
UA = 'JunglerOS-research/1.0 (personal matchup tool)'
ROOT = Path(__file__).resolve().parent.parent
HEROES = ROOT / 'src' / 'data' / 'heroes.js'
ICONS = ROOT / 'src' / 'data' / 'wikiIcons.js'
OUT = ROOT / 'android' / 'web'

# ----------------------------------------------------------------------------- features
# Same as vision.js: colour grid -> per-channel z-score (sd + 6) -> unit vector.
GRID = {'ban': (12, 12), 'pickE': (12, 14), 'pickA': (12, 14)}


def _ban_mask():
    n = GRID['ban'][0]
    c = (n - 1) / 2
    out = []
    for y in range(n):
        for x in range(n):
            in_circle = (x - c) ** 2 + (y - c) ** 2 <= (n / 2 * 0.92) ** 2
            ban_mark = y > n * 0.6 and (x > n * 0.6 or x < n * 0.4)
            out.append(in_circle and not ban_mark)
    return out


BAN_MASK = _ban_mask()


def integral(px):
    ii = np.zeros((px.shape[0] + 1, px.shape[1] + 1, 3))
    ii[1:, 1:] = px.cumsum(0).cumsum(1)
    return ii


def feature(ii, rect, kind):
    """Colour-grid feature of rect (x, y, w, h) in an integral image; cells as vision.js avgColor."""
    H, W = ii.shape[0] - 1, ii.shape[1] - 1
    gw, gh = GRID[kind]
    x, y, w, h = rect
    vals = []
    for j in range(gh):
        for i in range(gw):
            if kind == 'ban' and not BAN_MASK[j * gw + i]:
                continue
            cx, cy, cw, ch = x + i * w / gw, y + j * h / gh, w / gw, h / gh
            xa = max(0, int(np.floor(cx)))
            ya = max(0, int(np.floor(cy)))
            xb = min(W, max(xa + 1, int(np.floor(cx + cw))))
            yb = min(H, max(ya + 1, int(np.floor(cy + ch))))
            s = ii[yb, xb] - ii[ya, xb] - ii[yb, xa] + ii[ya, xa]
            vals.append(s / ((yb - ya) * (xb - xa)))
    vals = np.array(vals)
    f = ((vals - vals.mean(0)) / (vals.std(0) + 6)).reshape(-1)
    return f / (np.linalg.norm(f) or 1)


# ----------------------------------------------------------------------------- geometry
ICON = 128        # icons are compared at this size, on a dark square padded by ICON_PAD
ICON_PAD = 64
PW = 240          # portraits are compared at this width, padded by PORTRAIT_PAD
PORTRAIT_PAD = 60
# Ban icon in its slot: the slot square is the icon's width, centred a little above the middle.
BAN = dict(cx=0.5, cy=0.4375, s=1.0)
# Pick portraits. A: slot height / width on the 20:9 phone. q: centre part of the slot that is
# compared. Shown part of the portrait: width s * PW * q, centre = face + (dx, dy) as displayed.
# ux / uy / z: shifts (fractions of the slot width) and zooms vision.js tries.
GEO = {
    'pickE': dict(A=0.7887, q=0.7, s=0.575, dx=24, dy=-4,
                  ux=np.linspace(-0.067, 0.067, 7), uy=np.linspace(-0.11, 0.11, 11), z=(0.92, 1.0, 1.08)),
    'pickA': dict(A=0.9124, q=0.7, s=0.42, dx=0, dy=-6,
                  ux=np.linspace(-0.2, 0.2, 11), uy=np.linspace(-0.12, 0.12, 7), z=(0.92, 1.0, 1.08)),
}
MIRRORS = (True, False)   # the game shows some portraits mirrored, on both sides
ANCHOR_MIN = 0.6          # face-location score below this: portrait left out


def icon_pixels(path, bg=(20, 20, 30)):
    im = Image.open(path).convert('RGBA')
    if im.size != (ICON, ICON):
        im = im.resize((ICON, ICON), Image.LANCZOS)
    base = Image.new('RGBA', (ICON + 2 * ICON_PAD,) * 2, bg + (255,))
    base.alpha_composite(im, (ICON_PAD, ICON_PAD))
    return np.asarray(base.convert('RGB'), dtype=np.float64)


def portrait_pixels(path, mirror):
    im = Image.open(path).convert('RGB')
    im = im.resize((PW, max(1, round(im.height * PW / im.width))), Image.LANCZOS)
    a = np.asarray(im, dtype=np.float64)
    if mirror:
        a = a[:, ::-1]
    out = np.full((a.shape[0] + 2 * PORTRAIT_PAD, PW + 2 * PORTRAIT_PAD, 3), 25.0)
    out[PORTRAIT_PAD:PORTRAIT_PAD + a.shape[0], PORTRAIT_PAD:PORTRAIT_PAD + PW] = a
    return out


# ----------------------------------------------------------------------------- wiki
def get(url, binary=False):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read() if binary else json.load(r)
        except Exception:
            if attempt == 4:
                raise
            time.sleep(2 ** attempt)


def api(**params):
    params['format'] = 'json'
    return get(API + '?' + urllib.parse.urlencode(params))


def hero_ids():
    """App hero name -> wiki hero number, from the backup icons in src/data/wikiIcons.js (tools/hero_icons.py)."""
    names = dict(re.findall(r'\{ id: "([^"]+)", apiId: \d+, name: "([^"]+)"', HEROES.read_text(encoding='utf-8')))
    paths = dict(re.findall(r'"([^"]+)": "([^"]+)"', ICONS.read_text(encoding='utf-8')))
    return {names[hero_id]: re.search(r'/Hero(\d+)1-icon', p).group(1) for hero_id, p in paths.items() if hero_id in names}


PICTURE = re.compile(r'Hero(\d+)((?:-color\d+)?)-(icon|portrait)((?:_\([^)]*\))?)\.png')


def owner_by_name(code, by_number):
    """The wiki's file numbers: Hero<id><skin digit>, or Hero1<3-digit id><2-digit skin>."""
    if len(code) in (3, 4):
        return by_number.get(int(code[:-1]))
    if len(code) == 6 and code[0] == '1':
        return by_number.get(int(code[1:4]))
    return None   # other numbering (Magic Chess, collab extras): not draft pictures


def fetch(cache):
    ids = hero_ids()
    names = set(ids)
    by_number = {int(v): k for k, v in ids.items()}
    files = {}
    cont = {}
    while True:   # every Hero*.png icon and portrait on the wiki
        d = api(action='query', list='allimages', aiprefix='Hero', ailimit=500, **cont)
        for im in d['query']['allimages']:
            m = PICTURE.fullmatch(im['name'])
            if m:
                files[im['name']] = {'code': m.group(1), 'type': m.group(3), 'old': bool(m.group(4)), 'url': im['url'].split('?')[0]}
        if 'continue' not in d:
            break
        cont = {'aicontinue': d['continue']['aicontinue']}
        time.sleep(0.3)
    # Which hero a picture belongs to: the hero page (or its skin pages) that shows it, when
    # exactly one does; otherwise the file number. Numbers alone are ambiguous (Hero100110 is
    # Miya's skin 10, not Brody's skin 110), hence the wiki's own usage first.
    listed = {k: dict(v) for k, v in files.items()}   # every address, owner or not: an icon only finds its face
    by_lower = {n.lower(): n for n in names}           # the wiki writes "Yi Sun-shin", the app "Yi Sun-Shin"
    names_sorted = sorted(files)
    for k in range(0, len(names_sorted), 50):
        chunk = names_sorted[k:k + 50]
        params = {'titles': '|'.join('File:' + t for t in chunk), 'prop': 'fileusage', 'funamespace': '0', 'fulimit': 'max'}
        used = {}
        while True:
            d = api(action='query', **params)
            norm = {n['to']: n['from'] for n in d['query'].get('normalized', [])}
            for p in d['query']['pages'].values():
                t = norm.get(p['title'], p['title'])[5:]
                used.setdefault(t.replace(' ', '_'), set()).update(u['title'].split('/')[0] for u in p.get('fileusage', []))
            if 'continue' not in d:
                break
            params.update(d['continue'])
        for t in chunk:
            pages = sorted({by_lower[p.lower()] for p in used.get(t.replace(' ', '_'), ()) if p.lower() in by_lower})
            by_name = owner_by_name(files[t]['code'], by_number)
            if len(pages) == 1:
                files[t]['hero'] = pages[0]
            elif by_name and (not pages or by_name in pages):
                files[t]['hero'] = by_name
        time.sleep(0.3)
    for hero, hid in ids.items():   # a hero's standard icon is theirs, whichever pages show it
        if f'Hero{hid}1-icon.png' in files:
            files[f'Hero{hid}1-icon.png']['hero'] = hero
    files = {k: v for k, v in files.items() if v.get('hero')}
    # Download: every standard icon, and every current portrait with its icon (to find the face).
    want = {f'Hero{hid}1-icon.png' for hid in ids.values()}
    for fn, v in files.items():
        if v['type'] == 'portrait' and not v['old']:
            want.add(fn)
            want.add(fn.replace('-portrait', '-icon', 1))
    # Some icons are redirects to a differently named file (Hero1133-icon.png -> "Yin (M-World Yin).png"),
    # which the file list leaves out: ask for those by name.
    missing = sorted(fn for fn in want if fn not in listed)
    for k in range(0, len(missing), 50):
        q = api(action='query', titles='|'.join('File:' + t for t in missing[k:k + 50]),
                prop='imageinfo', iiprop='url', redirects=1)['query']
        asked = {}
        for n in q.get('normalized', []):
            asked.setdefault(n['to'], []).append(n['from'])
        for r in q.get('redirects', []):
            asked.setdefault(r['to'], []).extend(asked.pop(r['from'], [r['from']]))
        for p in q['pages'].values():
            if p.get('imageinfo'):
                for t in asked.get(p['title'], [p['title']]):
                    listed[t[5:].replace(' ', '_')] = {'url': p['imageinfo'][0]['url'].split('?')[0]}
        time.sleep(0.3)
    (cache / 'pictures').mkdir(parents=True, exist_ok=True)

    def dl(fn):
        path = cache / 'pictures' / fn
        if fn not in listed or (path.exists() and path.stat().st_size):
            return 0
        path.write_bytes(get(listed[fn]['url'], binary=True))
        time.sleep(0.05)
        return 1

    with ThreadPoolExecutor(4) as ex:
        n = sum(ex.map(dl, sorted(want)))
    (cache / 'files.json').write_text(json.dumps({'hero_id': ids, 'files': files}, indent=0))
    print(f'{len(files)} hero pictures listed, {n} downloaded', file=sys.stderr)


# ----------------------------------------------------------------------------- face anchors
def _locate(job):
    """Where the skin's round icon (its face) sits in the portrait: (score, cx, cy, size), PW wide."""
    import cv2
    fn, portrait_path, icon_path = job
    if not icon_path.exists():
        return fn, None
    try:
        im = Image.open(portrait_path).convert('RGB')
        im = im.resize((PW, max(1, round(im.height * PW / im.width))), Image.LANCZOS)
        P = cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2BGR).astype(np.float32)
        icon = np.asarray(Image.open(icon_path).convert('RGBA').resize((128, 128), Image.LANCZOS))
        best = (-2, 0, 0, 0)
        for sc in np.arange(0.28, 0.9, 0.02):
            d = int(round(sc * PW))
            if d < 16 or d > min(P.shape[:2]):
                continue
            ic = cv2.resize(icon, (d, d), interpolation=cv2.INTER_AREA)
            T = cv2.cvtColor(ic[:, :, :3], cv2.COLOR_RGB2BGR).astype(np.float32)
            yy, xx = np.mgrid[:d, :d]
            m = (((xx - d / 2 + 0.5) ** 2 + (yy - d / 2 + 0.5) ** 2) <= (d * 0.42) ** 2) & (ic[:, :, 3] > 200)
            mask = np.repeat(m[:, :, None], 3, 2).astype(np.float32)
            res = np.nan_to_num(cv2.matchTemplate(P, T, cv2.TM_CCOEFF_NORMED, mask=mask), nan=-2, posinf=-2, neginf=-2)
            _, mx, _, loc = cv2.minMaxLoc(res)
            if mx > best[0]:
                best = (float(mx), loc[0] + d / 2, loc[1] + d / 2, d)
        return fn, [list(best), int(P.shape[0])]
    except Exception:
        return fn, None


def anchors(cache):
    files = json.loads((cache / 'files.json').read_text())['files']
    pics = cache / 'pictures'
    jobs = [(fn, pics / fn, pics / fn.replace('-portrait', '-icon', 1))
            for fn, v in sorted(files.items()) if v['type'] == 'portrait' and not v['old'] and (pics / fn).exists()]
    with ProcessPoolExecutor(4) as ex:
        out = dict(ex.map(_locate, jobs, chunksize=8))
    (cache / 'anchors.json').write_text(json.dumps(out))
    ok = sum(1 for v in out.values() if v and v[0][0] >= ANCHOR_MIN)
    print(f'{len(out)} portraits, {ok} with the face found', file=sys.stderr)


# ----------------------------------------------------------------------------- library
def pack(F):
    """4-bit numbers (-7..7 per entry, scaled to its largest value), two per byte, low nibble first."""
    s = np.abs(F).max(1, keepdims=True)
    s[s == 0] = 1
    Q = np.clip(np.round(F / s * 7), -7, 7).astype(np.int8) + 8
    if Q.shape[1] % 2:
        Q = np.hstack([Q, np.full((Q.shape[0], 1), 8, np.int8)])
    return (Q[:, 0::2] | (Q[:, 1::2] << 4)).astype(np.uint8)


def ban_entries(cache, ids):
    F, heroes = [], []
    for hero, hid in sorted(ids.items()):
        path = cache / 'pictures' / f'Hero{hid}1-icon.png'
        if not path.exists():
            print('no standard icon for', hero, file=sys.stderr)
            continue
        w = BAN['s'] * ICON
        rect = (ICON_PAD + BAN['cx'] * ICON - w / 2, ICON_PAD + BAN['cy'] * ICON - w / 2, w, w)
        F.append(feature(integral(icon_pixels(path)), rect, 'ban'))
        heroes.append(hero)
    return np.array(F), heroes


def pick_entries(cache, files, found, kind):
    g = GEO[kind]
    F, heroes = [], []
    for fn in sorted(found):
        a = found[fn]
        v = files.get(fn)
        if not v or v['old'] or not a or a[0][0] < ANCHOR_MIN:
            continue
        (_, ax, ay, _), _ = a
        for mirror in MIRRORS:
            ii = integral(portrait_pixels(cache / 'pictures' / fn, mirror))
            axd = PW - ax if mirror else ax
            w = g['s'] * PW * g['q']
            h = w * g['A']
            rect = (PORTRAIT_PAD + axd + g['dx'] - w / 2, PORTRAIT_PAD + ay + g['dy'] - h / 2, w, h)
            F.append(feature(ii, rect, kind))
            heroes.append(v['hero'])
    return np.array(F), heroes


def build(cache, out):
    meta = json.loads((cache / 'files.json').read_text())
    ids, files = meta['hero_id'], meta['files']
    found = json.loads((cache / 'anchors.json').read_text())
    names = sorted(ids)
    index = {h: k for k, h in enumerate(names)}
    blob = bytearray()
    kinds = {}
    for kind in ('ban', 'pickE', 'pickA'):
        F, heroes = ban_entries(cache, ids) if kind == 'ban' else pick_entries(cache, files, found, kind)
        entry = {'dims': int(F.shape[1]), 'n': int(F.shape[0]), 'off': len(blob), 'hero': [index[h] for h in heroes]}
        if kind != 'ban':
            g = GEO[kind]
            entry.update({'A': g['A'], 'q': g['q'], 'ux': [round(float(v), 4) for v in g['ux']],
                          'uy': [round(float(v), 4) for v in g['uy']], 'z': list(g['z'])})
        blob += pack(F).tobytes()
        kinds[kind] = entry
        print(f'{kind}: {F.shape[0]} pictures of {len(set(heroes))} heroes', file=sys.stderr)
    info = {'v': 1, 'made': datetime.date.today().isoformat(),
            'source': 'Mobile Legends wiki (mobile-legends.fandom.com) hero icons and skin portraits',
            'heroes': names, 'kinds': kinds}
    out.mkdir(parents=True, exist_ok=True)
    (out / 'hero-lib.json').write_text(json.dumps(info, separators=(',', ':')))
    (out / 'hero-lib.bin').write_bytes(bytes(blob))
    print(f'wrote {out / "hero-lib.json"} and hero-lib.bin ({len(blob) // 1024} KB)', file=sys.stderr)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('step', choices=['fetch', 'anchors', 'build', 'all'])
    ap.add_argument('--cache', type=Path, default=ROOT / 'tools' / '.hero-cache')
    ap.add_argument('--out', type=Path, default=OUT)
    a = ap.parse_args()
    a.cache.mkdir(parents=True, exist_ok=True)
    if a.step in ('fetch', 'all'):
        fetch(a.cache)
    if a.step in ('anchors', 'all'):
        anchors(a.cache)
    if a.step in ('build', 'all'):
        build(a.cache, a.out)


if __name__ == '__main__':
    main()
