"""Refresh the hero icon list in index.html from the Mobile Legends wiki (mobile-legends.fandom.com).

Each hero page's portrait is named Hero<id><skin>-portrait.png; the matching square icon
is Hero<id><skin>-icon.png (sometimes a redirect to an older file). This looks both up and
writes the image paths between the HERO_ICONS markers in index.html, so the app loads icons
straight from the wiki.

    python3 tools/hero_icons.py            # rewrite index.html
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
INDEX = ROOT / 'index.html'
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
    src = INDEX.read_text(encoding='utf-8')
    block = src[src.index('const RAW_HERO_DATA'):]
    block = block[:block.index('};')]
    return list(dict.fromkeys(re.findall(r'"([^"]+)"', block)))


def main():
    names = roster()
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
    body = ',\n'.join(f'            {json.dumps(n)}: {json.dumps(p)}' for n, p in icons.items())
    src = INDEX.read_text(encoding='utf-8')
    start = src.index('// HERO_ICONS:BEGIN')
    end = src.index('// HERO_ICONS:END')
    line_start = src.rindex('\n', 0, start) + 1
    indent = src[line_start:start]
    new = f'// HERO_ICONS:BEGIN (tools/hero_icons.py writes this list)\n{indent}const HERO_ICON_PATHS = {{\n{body}\n{indent}}};\n{indent}'
    INDEX.write_text(src[:start] + new + src[end:], encoding='utf-8')


if __name__ == '__main__':
    main()
