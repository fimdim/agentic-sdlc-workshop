#!/usr/bin/env node
// Serves site/ for local development: npm start, then open http://localhost:4173. No dependencies.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { realpathSync } from 'node:fs';

export const SITE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'site');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// Maps a request path to a file inside root, or null when it would escape it.
export function resolveFile(root, urlPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(urlPath, 'http://localhost').pathname);
  } catch {
    return null;
  }
  const relative = normalize(pathname === '/' ? '/index.html' : pathname).replace(/^[\\/]+/, '');
  const file = join(root, relative);
  return file === root || file.startsWith(root + sep) ? file : null;
}

export function createSiteServer(root = SITE_DIR) {
  return createServer(async (request, response) => {
    const file = resolveFile(root, request.url ?? '/');
    if (!file) {
      response.writeHead(400).end('Bad request');
      return;
    }
    try {
      const body = await readFile(file);
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      response.end(body);
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
    }
  });
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  const port = Number(process.env.PORT ?? 4173);
  createSiteServer().listen(port, () => console.log(`Shipboard on http://localhost:${port}`));
}
