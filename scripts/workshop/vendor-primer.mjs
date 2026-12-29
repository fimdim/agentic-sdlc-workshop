#!/usr/bin/env node
// Maintainer tool: rebuilds the canvas stylesheet .github/extensions/agentic-sdlc-canvas/assets/primer.css from
// pinned Primer packages (https://primer.style/). The canvas serves the file itself: its Content-Security-Policy
// allows no CDN. Needs network access, npm and tar. Run: npm run canvas:primer

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const OUTPUT = join(ROOT, '.github', 'extensions', 'agentic-sdlc-canvas', 'assets', 'primer.css');

export const PACKAGES = {
  primitives: { name: '@primer/primitives', version: '11.10.1' },
  css: { name: '@primer/css', version: '22.3.5' },
  components: { name: '@primer/view-components', version: '0.54.0' },
};

// Design tokens: sizes, spacing, typography and motion, in the order of dist/css/primitives.css.
// viewport.css is left out: it holds @custom-media rules that browsers do not read.
const TOKEN_FILES = [
  'base/motion/motion.css',
  'base/size/size.css',
  'base/size/z-index.css',
  'base/typography/typography.css',
  'functional/motion/motion.css',
  'functional/size/border.css',
  'functional/size/breakpoints.css',
  'functional/size/radius.css',
  'functional/size/size-coarse.css',
  'functional/size/size-fine.css',
  'functional/size/size.css',
  'functional/size/z-index.css',
  'functional/spacing/space.css',
  'functional/typography/typography.css',
].map((file) => `dist/css/${file}`);
const CSS_FILES = ['base', 'buttons', 'forms', 'markdown', 'navigation', 'toasts'].map((file) => `dist/${file}.css`);
const COMPONENT_FILES = [
  'beta/border_box',
  'beta/label',
  'beta/flash',
  'beta/progress_bar',
  'beta/counter',
  'alpha/underline_nav',
].map((file) => `app/components/primer/${file}.css`);

function run(command, cwd) {
  // Every command is a fixed string built from the pinned versions above, so a shell is safe (npm is npm.cmd on Windows).
  const result = spawnSync(command, { cwd, encoding: 'utf8', shell: true });
  if (result.status !== 0) throw new Error(`${command} failed: ${(result.stderr || result.stdout || '').trim()}`);
  return result.stdout.trim();
}

// The variables of the first rule in a Primer theme file, which holds the whole theme.
export function themeBody(css) {
  const open = css.indexOf('{');
  const close = css.indexOf('}', open);
  if (open < 0 || close < 0 || !css.slice(open + 1, close).includes('--fgColor-default')) throw new Error('Unexpected Primer theme file');
  return css.slice(open + 1, close).trim();
}

const clean = (css) => css.replace(/\/\*# sourceMappingURL=.*?\*\//g, '').replace(/\/\*\*[\s\S]*?\*\/\s*/g, '').trim();

// The host sets data-color-mode on the page (light, dark or auto). Primer's own theme selectors also match on
// theme names, so they are replaced with selectors on the mode only.
export function buildStylesheet({ read, licenses }) {
  const light = themeBody(read('primitives', 'dist/css/functional/themes/light.css'));
  const dark = themeBody(read('primitives', 'dist/css/functional/themes/dark.css'));
  const versions = Object.values(PACKAGES).map((pkg) => `${pkg.name}@${pkg.version}`).join(', ');
  return [
    `/*! Primer for the Agentic SDLC Workshop canvas. Built by scripts/workshop/vendor-primer.mjs from ${versions}.`,
    ' * Do not edit by hand: change the script and run npm run canvas:primer.',
    ` *\n${licenses.split('\n').map((line) => ` * ${line}`.trimEnd()).join('\n')}\n */`,
    ...TOKEN_FILES.map((file) => clean(read('primitives', file))),
    `:root,[data-color-mode="light"]{color-scheme:light;${light}}`,
    `[data-color-mode="dark"]{color-scheme:dark;${dark}}`,
    `@media (prefers-color-scheme: dark){[data-color-mode="auto"]{color-scheme:dark;${dark}}}`,
    ...CSS_FILES.map((file) => clean(read('css', file))),
    ...COMPONENT_FILES.map((file) => clean(read('components', file))),
  ].join('\n') + '\n';
}

function licenseText(read) {
  const mit = read('css', 'LICENSE').replace(/\r/g, '').trim();
  const body = mit.slice(mit.indexOf('Permission is hereby granted'));
  const holders = Object.entries(PACKAGES).map(([key, pkg]) => {
    const text = key === 'components' ? read(key, 'LICENSE.txt') : read(key, 'LICENSE');
    const line = text.match(/Copyright[^\n]*/)?.[0] ?? 'Copyright GitHub Inc.';
    return `${pkg.name}: ${line.trim()}`;
  });
  return ['The MIT License (MIT)', '', ...holders, '', body].join('\n');
}

export function main() {
  const work = mkdtempSync(join(tmpdir(), 'primer-'));
  try {
    const dirs = {};
    for (const [key, pkg] of Object.entries(PACKAGES)) {
      const tarball = run(`npm pack ${pkg.name}@${pkg.version} --silent`, work).split('\n').pop();
      const dir = join(work, key);
      mkdirSync(dir);
      run(`tar -xzf ${tarball} -C ${key}`, work);
      dirs[key] = join(dir, 'package');
    }
    const read = (key, file) => readFileSync(join(dirs[key], file), 'utf8');
    const css = buildStylesheet({ read, licenses: licenseText(read) });
    writeFileSync(OUTPUT, css);
    console.log(`Wrote ${OUTPUT} (${Math.round(css.length / 1024)} KB).`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    main();
  } catch (error) {
    console.error(`canvas:primer: ${error.message}`);
    process.exitCode = 1;
  }
}
