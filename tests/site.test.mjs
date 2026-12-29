import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { after, before, test } from 'node:test';
import { SITE_DIR, createSiteServer, resolveFile } from '../scripts/workshop/serve.mjs';

let server;
let base;

before(async () => {
  server = createSiteServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

test('index.html references files that exist', () => {
  const html = readFileSync(join(SITE_DIR, 'index.html'), 'utf8');
  for (const ref of [...html.matchAll(/(?:href|src)="([^"#]+)"/g)].map((m) => m[1])) {
    assert.ok(existsSync(join(SITE_DIR, ref)), `${ref} is missing from site/`);
  }
});

test('version.json is valid and has the fields the deploy workflow stamps', () => {
  const version = JSON.parse(readFileSync(join(SITE_DIR, 'version.json'), 'utf8'));
  assert.deepEqual(Object.keys(version).sort(), ['builtAt', 'run', 'sha']);
});

test('the dev server serves the page and the scripts', async () => {
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Shipboard/);
  const script = await fetch(`${base}/board.js`);
  assert.match(script.headers.get('content-type'), /javascript/);
  assert.equal((await fetch(`${base}/missing.txt`)).status, 404);
});

test('resolveFile never leaves the site folder', () => {
  for (const path of ['/../package.json', '/..%2fpackage.json', '/%2e%2e/%2e%2e/package.json', '/..\\package.json']) {
    const file = resolveFile(SITE_DIR, path);
    assert.ok(file === null || file.startsWith(SITE_DIR + sep), `${path} resolved outside site/: ${file}`);
  }
  assert.ok(resolveFile(SITE_DIR, '/style.css').startsWith(SITE_DIR));
});
