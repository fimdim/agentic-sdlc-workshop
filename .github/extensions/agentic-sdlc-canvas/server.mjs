// Loopback HTTP server for one canvas panel: static assets, state, lessons, server-sent events and one action endpoint.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PanelError, createPanel } from './panel.mjs';

const ASSETS = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/markdown.js', ['markdown.js', 'text/javascript; charset=utf-8']],
  ['/primer.css', ['primer.css', 'text/css; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
]);
const ASSET_DIR = new URL('./assets/', import.meta.url);
const MAX_BODY_BYTES = 4096;
// Chat handoffs and pinning are only available from the page.
const PAGE_ACTIONS = new Set(['show_view', 'set_optional', 'select_lesson', 'resume', 'mark_step', 'run_doctor', 'refresh_flow', 'pin_issue', 'open_in_app', 'set_scenario', 'playback', 'ask']);

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  let size = 0;
  let body = '';
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= MAX_BODY_BYTES) body += chunk.toString('utf8');
  }
  if (size > MAX_BODY_BYTES) throw new RangeError('Request is too large');
  if (!body.trim()) return {};
  try {
    return JSON.parse(body);
  } catch {
    throw new TypeError('Request must be valid JSON');
  }
}

// run: an async runner for the doctor and tracker scripts ({ code, stdout, stderr }); tests pass a fake one.
export async function startCanvasServer({ root, view, scenario, runScript, sendPrompt, onError = () => {} } = {}) {
  const clients = new Set();
  const broadcast = (event, data) => {
    const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of clients) client.write(message);
  };
  const panel = createPanel({ root, view, scenario, runScript, sendPrompt, onChange: broadcast });

  let origin;
  let host;
  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'");
    if (request.headers.host !== host) {
      sendJson(response, 403, { error: 'Host not allowed' });
      return;
    }
    let url;
    try {
      url = new URL(request.url ?? '/', origin);
    } catch {
      sendJson(response, 400, { error: 'Invalid request URL' });
      return;
    }
    const route = url.pathname;

    if (request.method === 'GET' && ASSETS.has(route)) {
      const [name, contentType] = ASSETS.get(route);
      try {
        const content = await readFile(fileURLToPath(new URL(name, ASSET_DIR)));
        response.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
        response.end(content);
      } catch (error) {
        onError(error);
        sendJson(response, 500, { error: 'Could not load the canvas.' });
      }
      return;
    }
    if (request.method === 'GET' && route === '/state') {
      sendJson(response, 200, { ...panel.state(), simulation: panel.controller.snapshot() });
      return;
    }
    if (request.method === 'GET' && route === '/lesson') {
      try {
        sendJson(response, 200, panel.lesson(url.searchParams.get('id') ?? ''));
      } catch (error) {
        sendJson(response, error instanceof PanelError ? 404 : 500, { error: error.message });
      }
      return;
    }
    if (request.method === 'GET' && route === '/doc-lesson') {
      const id = panel.lessonForDoc(url.searchParams.get('path') ?? '');
      sendJson(response, id ? 200 : 404, id ? { id } : { error: 'Not a workshop lesson' });
      return;
    }
    if (request.method === 'GET' && route === '/events') {
      response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      clients.add(response);
      response.write(`event: state\ndata: ${JSON.stringify(panel.state())}\n\n`);
      response.write(`event: simulation\ndata: ${JSON.stringify(panel.controller.snapshot())}\n\n`);
      request.on('close', () => clients.delete(response));
      return;
    }
    if (request.method === 'POST' && route === '/action') {
      if (request.headers.origin !== origin) {
        sendJson(response, 403, { error: 'Origin not allowed' });
        return;
      }
      if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) {
        sendJson(response, 415, { error: 'Expected application/json' });
        return;
      }
      try {
        const { action, input } = await readJson(request);
        if (!PAGE_ACTIONS.has(action)) throw new RangeError(`Unknown action: ${action}`);
        sendJson(response, 200, (await panel.dispatch(action, input ?? {})) ?? {});
      } catch (error) {
        if (error instanceof TypeError || error instanceof RangeError || error instanceof PanelError) {
          sendJson(response, 400, { error: error.message });
        } else {
          onError(error);
          sendJson(response, 500, { error: 'Could not update the canvas.' });
        }
      }
      return;
    }
    sendJson(response, 404, { error: 'Not found' });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  server.on('error', onError);
  host = `127.0.0.1:${server.address().port}`;
  origin = `http://${host}`;

  return {
    url: `${origin}/`,
    panel,
    async close() {
      panel.dispose();
      for (const client of clients) client.end();
      server.closeAllConnections?.();
      await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    },
  };
}
