// Extension: agentic-sdlc-canvas
// Guides the Agentic SDLC Workshop with saved progress, runs the read-only doctor, follows one issue through the
// nine stages of the flow, and simulates the flow. Live data comes from the installer's own gh login, so the canvas
// works the same for everyone who opens this repository. Declarations live in extension.json.

import { fileURLToPath } from 'node:url';
import { CanvasError, createCanvas, joinSession } from '@microsoft/copilot-sdk/extension';
import manifest from './extension.json' with { type: 'json' };
import { runNodeScript } from './exec.mjs';
import { PanelError } from './panel.mjs';
import { startCanvasServer } from './server.mjs';

// The extension ships inside the workshop repository, so the scripts and lessons are two folders up.
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const servers = new Map();

function panelFor(ctx) {
  const entry = servers.get(ctx.instanceId);
  if (!entry) throw new CanvasError('canvas_not_open', 'Open the Agentic SDLC canvas first.');
  return entry.panel;
}

const [declaration] = manifest.canvases;
const asCanvasError = (error) => (error instanceof PanelError || error instanceof RangeError ? new CanvasError('invalid_request', error.message) : error);

await joinSession({
  canvases: {
    definitions: [
      createCanvas({
        ...declaration,
        actions: declaration.actions?.map((action) => ({
          ...action,
          handler: async (ctx) => {
            try {
              return await panelFor(ctx).dispatch(action.name, ctx.input ?? {});
            } catch (error) {
              throw asCanvasError(error);
            }
          },
        })),
        open: async (ctx) => {
          const input = ctx.input ?? {};
          let entry = servers.get(ctx.instanceId);
          if (!entry) {
            try {
              entry = await startCanvasServer({
                root: REPO_ROOT,
                view: input.view,
                scenario: input.scenario,
                runScript: runNodeScript(REPO_ROOT),
                sendPrompt: (prompt) => ctx.session.send({ prompt }),
                onError: (error) => ctx.session?.log?.(`Agentic SDLC canvas: ${error.message}`, { level: 'warning', ephemeral: true }),
              });
            } catch (error) {
              throw asCanvasError(error);
            }
            servers.set(ctx.instanceId, entry);
          } else {
            if (input.scenario) await entry.panel.dispatch('set_scenario', { scenario: input.scenario });
            if (input.view) await entry.panel.dispatch('show_view', { view: input.view });
          }
          return { title: declaration.displayName, url: entry.url };
        },
        onClose: async (ctx) => {
          const entry = servers.get(ctx.instanceId);
          if (entry) {
            servers.delete(ctx.instanceId);
            await entry.close();
          }
        },
      }),
    ],
  },
});
