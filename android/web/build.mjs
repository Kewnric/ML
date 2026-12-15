// Builds the offline web assets that ship inside the Android APK.
//
//   ../../index.html  ->  app/src/main/assets/web/index.html + app.js   (the full JunglerOS app)
//   overlay.jsx       ->  app/src/main/assets/web/overlay.html + overlay.js (the in-game floating panel)
//
// The repo's index.html stays the single source of truth: hero data, icons and
// helpers are sliced out of its inline <script type="text/babel"> block, so the
// overlay always uses the same roster as the main app.
//
// Everything that index.html loads from a CDN (Tailwind, React, Babel) is
// replaced by local, precompiled files so the APK works offline.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import babel from '@babel/core';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const outDir = process.env.JOS_WEB_OUT || path.resolve(here, '../app/src/main/assets/web');

const fail = (msg) => {
  console.error(`\n[build-web] ERROR: ${msg}\n`);
  process.exit(1);
};

// ---------------------------------------------------------------- read source
const indexHtml = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
const inline = indexHtml.match(/<script type="text\/babel">([\s\S]*?)<\/script>/);
if (!inline) fail('index.html has no <script type="text/babel"> block.');
const appSource = inline[1];

// Shared slice: icons + hero data + utils (everything between these markers).
const START = '// --- ICONS ---';
const END = '// --- COMPONENTS ---';
const s = appSource.indexOf(START);
const e = appSource.indexOf(END);
if (s < 0 || e < 0 || e < s) {
  fail(`index.html must keep the "${START}" and "${END}" comment markers; the overlay reads the hero data between them.`);
}
const sharedSource = appSource.slice(s, e);

const compile = (code, filename) =>
  babel.transformSync(code, {
    filename,
    babelrc: false,
    configFile: false,
    presets: [[require.resolve('@babel/preset-react'), { runtime: 'classic' }]],
    sourceType: 'script',
    compact: false,
    comments: false,
  }).code;

const appJs = compile(appSource, 'app.jsx');
const sharedJs = compile(sharedSource, 'shared.jsx');
const overlayJs = compile(fs.readFileSync(path.join(here, 'overlay.jsx'), 'utf8'), 'overlay.jsx');

// Sanity check: the shared slice must evaluate and expose the roster.
try {
  const ctx = vm.createContext({ React: { createElement: () => null }, console });
  const out = vm.runInContext(`${sharedJs}\n;({ ALL_HEROES, HERO_ROLES, RAW_HERO_DATA, TIER_WEIGHTS, Icons })`, ctx);
  if (!Array.isArray(out.ALL_HEROES) || out.ALL_HEROES.length < 20) throw new Error('ALL_HEROES looks empty');
  if (!out.RAW_HERO_DATA[out.HERO_ROLES.JUNGLE]) throw new Error('No jungler list in RAW_HERO_DATA');
  console.log(`[build-web] roster: ${out.ALL_HEROES.length - 1} heroes, ${out.RAW_HERO_DATA[out.HERO_ROLES.JUNGLE].length} default junglers`);
} catch (err) {
  fail(`shared hero data did not evaluate: ${err.message}`);
}

// ---------------------------------------------------------------- write out
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const write = (name, content) => fs.writeFileSync(path.join(outDir, name), content);

write('app.js', appJs);
write('shared.js', sharedJs);
write('overlay.js', overlayJs);
write('android-shim.js', fs.readFileSync(path.join(here, 'android-shim.js'), 'utf8'));
write('vision.js', fs.readFileSync(path.join(here, 'vision.js'), 'utf8'));
// Built-in hero library for vision.js (tools/hero_library makes it from the wiki's pictures).
for (const f of ['hero-lib.json', 'hero-lib.bin']) fs.copyFileSync(path.join(here, f), path.join(outDir, f));
// Starter pack: research-based matchup tiers the Data Hub can load, plus the hero profiles behind the
// Lord & Turtle ranking and team-fit points (starter-pack/build.py makes both).
fs.mkdirSync(path.join(outDir, 'starter-pack'), { recursive: true });
for (const f of ['jungleros-starter-pack.json', 'hero-profiles.json']) {
  fs.copyFileSync(path.join(repoRoot, 'starter-pack', f), path.join(outDir, 'starter-pack', f));
}
// Build stamp, shown in the overlay's settings (CI sets GITHUB_RUN_NUMBER / GITHUB_SHA).
const buildInfo = {
  version: Number(process.env.GITHUB_RUN_NUMBER) || 0,
  commit: (process.env.GITHUB_SHA || 'local').slice(0, 7),
};
write('build.js', `window.JOS_BUILD = ${JSON.stringify(buildInfo)};\n`);
// React 18 ships UMD builds but doesn't list them in "exports", so resolve by path.
const pkgDir = (name) => path.dirname(require.resolve(`${name}/package.json`));
fs.copyFileSync(path.join(pkgDir('react'), 'umd/react.production.min.js'), path.join(outDir, 'react.production.min.js'));
fs.copyFileSync(path.join(pkgDir('react-dom'), 'umd/react-dom.production.min.js'), path.join(outDir, 'react-dom.production.min.js'));

// Main app page: same markup as index.html, CDN scripts swapped for local files.
let page = indexHtml;
page = page.replace(/<script[^>]*src="https:\/\/cdn\.tailwindcss\.com[^"]*"[^>]*><\/script>/, '<link rel="stylesheet" href="tailwind.css">');
page = page.replace(/<script[^>]*src="https:\/\/unpkg\.com\/react@[^"]*"[^>]*><\/script>/, '<script src="react.production.min.js"></script>');
page = page.replace(/<script[^>]*src="https:\/\/unpkg\.com\/react-dom@[^"]*"[^>]*><\/script>/, '<script src="react-dom.production.min.js"></script>');
page = page.replace(/<script[^>]*src="https:\/\/unpkg\.com\/@babel\/standalone[^"]*"[^>]*><\/script>/, '');
// The Tailwind CDN's inline config: the build has the same in tailwind.config.cjs.
page = page.replace(/\s*<script id="tw-config">[\s\S]*?<\/script>/, '');
page = page.replace(inline[0], () => '<script src="android-shim.js"></script>\n    <script src="app.js"></script>');
// The app is a desktop layout: render it at 1100px wide and let the WebView scale it to fit.
page = page.replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=1100">');
if (/cdn\.tailwindcss|unpkg\.com|text\/babel/.test(page)) {
  fail('index.html still references a CDN script after rewriting; update build.mjs to match its <head>.');
}
write('index.html', page);

write('overlay.html', fs.readFileSync(path.join(here, 'overlay.html'), 'utf8'));

// Tailwind: compile only the classes the two pages use.
const twBin = path.join(here, 'node_modules', '.bin', process.platform === 'win32' ? 'tailwindcss.cmd' : 'tailwindcss');
execFileSync(twBin, ['-c', path.join(here, 'tailwind.config.cjs'), '-i', path.join(here, 'tailwind.in.css'), '-o', path.join(outDir, 'tailwind.css'), '--minify'], {
  stdio: ['ignore', 'ignore', 'inherit'],
});

const files = fs.readdirSync(outDir, { recursive: true }).filter((f) => fs.statSync(path.join(outDir, f)).isFile());
const kb = files.reduce((n, f) => n + fs.statSync(path.join(outDir, f)).size, 0) / 1024;
console.log(`[build-web] wrote ${files.length} files (${kb.toFixed(0)} KB) to ${path.relative(process.cwd(), outDir) || outDir}`);
