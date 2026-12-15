"""Refresh the backup hero icons (src/data/wikiIcons.js) from the Mobile Legends wiki (mobile-legends.fandom.com).

The app shows the official portraits and falls back to these when one can't load; tools/hero_library.py also reads
the wiki hero numbers from them. Each hero page's portrait is named Hero<id><skin>-portrait.png; the matching
square icon is Hero<id><skin>-icon.png (sometimes a redirect to an older file). This looks both up and writes the
image paths between the HERO_ICONS markers, keyed by the hero ids in src/data/heroes.js.

    python3 tools/hero_icons.py            # rewrite src/data/wikiIcons.js
    python3 tools/hero_icons.py --check    # only report heroes without an icon
"""
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

API = 'https://mobile-legends.fandom.com/api.php'
UA = 'JunglerOS-research/1.0 (personal matchup tool)'
ROOT = Path(__file__).resolve().parent.parent
HEROES = ROOT / 'src' / 'data' / 'heroes.js'
ICONS = ROOT / 'src' / 'data' / 'wikiIcons.js'
PREFIX = 'https://static.wikia.nocookie.net/mobile-legends/images/'
# App name -> wiki page title, where they differ beyond what the wiki's redirects handle.
TITLES = {'Yi Sun-Shin': 'Yi Sun-shin', 'X.Borg': 'X.Borg', "Chang'e": "Chang'e"}


def api(**params):
    params.update(format='json', redirects=1)
    req = urllib.request.Request(API + '?' + urllib.parse.urlencode(params), headers={'User-Agent': UA})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except Exception:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)


def roster():
    """Hero id -> name, from src/data/heroes.js."""
    src = HEROES.read_text(encoding='utf-8')
    return dict(re.findall(r'\{ id: "([^"]+)", apiId: \d+, name: "([^"]+)"', src))


def main():
    id_of = {name: hero_id for hero_id, name in roster().items()}
    names = list(id_of)
    title_of = {n: TITLES.get(n, n) for n in names}
    portrait = {}
    titles = list(title_of.values())
    for i in range(0, len(titles), 40):
        data = api(action='query', titles='|'.join(titles[i:i + 40]), prop='pageimages', piprop='name')
        back = {t: t for t in titles[i:i + 40]}
        for step in data['query'].get('normalized', []) + data['query'].get('redirects', []):
            back[step['to']] = back.get(step['from'], step['from'])
        for page in data['query']['pages'].values():
            name = page.get('pageimage', '')
            if re.fullmatch(r'Hero\d+-portrait\.png', name):
                portrait[back.get(page['title'], page['title'])] = name
        time.sleep(1)
    icon_file = {t: p.replace('-portrait', '-icon') for t, p in portrait.items()}
    files = list(icon_file.values())
    url_of = {}
    for i in range(0, len(files), 40):
        data = api(action='query', titles='|'.join('File:' + f for f in files[i:i + 40]), prop='imageinfo', iiprop='url')
        # Some icons redirect to an older file (e.g. Hero771-icon.png -> Hero771-icon (2019-2026).png).
        back = {}
        for step in data['query'].get('normalized', []) + data['query'].get('redirects', []):
            back[step['to']] = back.get(step['from'], step['from'])
        for page in data['query']['pages'].values():
            info = page.get('imageinfo')
            if info:
                url_of[back.get(page['title'], page['title'])[5:]] = info[0]['url']
        time.sleep(1)
    icons, missing = {}, []
    for n in names:
        url = url_of.get(icon_file.get(title_of[n], ''), '')
        m = re.match(re.escape(PREFIX) + r'([0-9a-f]/[0-9a-f]{2}/Hero\d+-icon[^/?]*\.png)', url)
        if m:
            icons[n] = m.group(1)
        else:
            missing.append(n)
    print(f'{len(icons)} of {len(names)} heroes have an icon.' + (f' Missing: {", ".join(missing)}' if missing else ''))
    if '--check' in sys.argv:
        return
    body = ''.join(f'  {json.dumps(id_of[n])}: {json.dumps(p)},\n' for n, p in sorted(icons.items(), key=lambda x: id_of[x[0]]))
    src = ICONS.read_text(encoding='utf-8')
    start = src.index('// HERO_ICONS:START')
    end = src.index('// HERO_ICONS:END')
    ICONS.write_text(src[:start] + '// HERO_ICONS:START\nexport const WIKI_ICONS = {\n' + body + '};\n' + src[end:], encoding='utf-8')


if __name__ == '__main__':
    main()
