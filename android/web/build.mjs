// Builds the offline web assets that ship inside the Android APK (and in each content update).
//
//   src/ (the JunglerOS app)        ->  index.html: one self-contained file, the same one as the repo's index.html
//   overlay/ (in-game panel)        ->  overlay.html + overlay-assets/ (the app's styles and components)
//   vision.js, hero-lib.*           ->  as they are (picture recognition and its built-in hero library)
//   starter-pack/*.json             ->  starter-pack/ (loaded by the app on a fresh install, and from Settings)
//
// Both pages are built with Vite from the same modules, so the overlay always has the app's heroes, saved data
// and scoring. Run from anywhere: node android/web/build.mjs (needs `npm ci` at the repo root).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const outDir = process.env.JOS_WEB_OUT || path.resolve(here, '../app/src/main/assets/web');

const fail = (msg) => {
    console.error(`\n[build-web] ERROR: ${msg}\n`);
    process.exit(1);
};

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// ---------------------------------------------------------------- the app
const appOut = path.join(outDir, '.app');
await build({
    configFile: path.join(repoRoot, 'vite.config.js'),
    root: path.join(repoRoot, 'src'),
    logLevel: 'warn',
    build: { outDir: appOut, emptyOutDir: true },
});
const appHtml = fs.readFileSync(path.join(appOut, 'index.html'), 'utf8');
fs.rmSync(appOut, { recursive: true, force: true });
if (!appHtml.includes('<div id="root">')) fail('the app build has no #root element.');
fs.writeFileSync(path.join(outDir, 'index.html'), appHtml);

// ---------------------------------------------------------------- the overlay
// The app's Tailwind setup (colours, themes, the landscape screen), looking at the overlay's files too.
const appTailwind = (await import(pathToFileURL(path.join(repoRoot, 'tailwind.config.js')).href)).default;
const overlayTailwind = { ...appTailwind, content: [path.join(here, 'overlay/*.{html,jsx,js}'), path.join(repoRoot, 'src/**/*.{js,jsx}')] };
await build({
    configFile: false,
    root: path.join(here, 'overlay'),
    base: './',
    logLevel: 'warn',
    plugins: [react()],
    css: { postcss: { plugins: [tailwindcss(overlayTailwind), autoprefixer()] } },
    build: {
        outDir,
        emptyOutDir: false,
        assetsDir: 'overlay-assets',
        rollupOptions: { input: path.join(here, 'overlay', 'overlay.html') },
    },
});
if (!fs.existsSync(path.join(outDir, 'overlay.html'))) fail('the overlay build wrote no overlay.html.');

// ---------------------------------------------------------------- files used as they are
const copy = (from, to = path.basename(from)) => {
    fs.mkdirSync(path.dirname(path.join(outDir, to)), { recursive: true });
    fs.copyFileSync(from, path.join(outDir, to));
};
copy(path.join(here, 'vision.js'));
// Built-in hero library for vision.js (tools/hero_library.py makes it from the wiki's pictures).
copy(path.join(here, 'hero-lib.json'));
copy(path.join(here, 'hero-lib.bin'));
// Starter pack: researched matchup tiers (starter-pack/build.py makes it).
copy(path.join(repoRoot, 'starter-pack', 'jungleros-starter-pack.json'), 'starter-pack/jungleros-starter-pack.json');
// Build stamp, shown in the overlay's settings (CI sets GITHUB_RUN_NUMBER / GITHUB_SHA).
const buildInfo = {
    version: Number(process.env.GITHUB_RUN_NUMBER) || 0,
    commit: (process.env.GITHUB_SHA || 'local').slice(0, 7),
};
fs.writeFileSync(path.join(outDir, 'build.js'), `window.JOS_BUILD = ${JSON.stringify(buildInfo)};\n`);

const files = fs.readdirSync(outDir, { recursive: true }).filter((f) => fs.statSync(path.join(outDir, f)).isFile());
const kb = files.reduce((n, f) => n + fs.statSync(path.join(outDir, f)).size, 0) / 1024;
console.log(`[build-web] wrote ${files.length} files (${kb.toFixed(0)} KB) to ${path.relative(process.cwd(), outDir) || outDir}`);
