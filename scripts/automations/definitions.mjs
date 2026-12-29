// Single source of truth for the workshop automation (the weekly factory report): name, group, trigger, tools and prompt.
// Used by apply.mjs, snapshot.mjs (drift report), the snapshot writer, the canvas, and the tests.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPORT_MARKER } from '../workshop/flow.mjs';

export const API_VERSION = '2026-03-10';
// Shared automations belong to the repository, run as Copilot, and are billed to the repository owner.
// The type is fixed at creation, and an automation group cannot mix shared and personal automations.
export const AUTOMATION_TYPE = 'shared';
export const GROUP_NAME = 'Agentic SDLC workshop';
export const GROUP_DESCRIPTION = 'Automations built in the Agentic SDLC Workshop: the weekly factory report.';
export const REPORT_NAME = 'Weekly factory report';
// "auto" is the model the Automations picker saves for Copilot Fusion. Sending it on every save also replaces
// a model chosen earlier, because an update that leaves out `model` keeps the old one.
export const FUSION_MODEL = 'auto';

// "fusion" is the name in the model pickers, not a model ID: it saves as "auto" too.
export function automationModel(model) {
  return model === undefined || /^(auto|fusion|copilot-fusion)$/i.test(model) ? FUSION_MODEL : model;
}

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..', '..');
const PROMPTS_DIR = join(HERE, 'prompts');
const REPORT_TOOLS = [
  'github/list_issues',
  'github/search_issues',
  'github/issue_read',
  'github/list_pull_requests',
  'github/search_pull_requests',
  'github/pull_request_read',
  'github/actions_list',
  'github/create_issue',
];

export function renderPrompt(template, values) {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    if (!(key in values)) throw new Error(`Unknown prompt placeholder: ${match}`);
    return values[key];
  });
}

export function defaultReadPrompt(name) {
  return readFileSync(join(PROMPTS_DIR, `${name}.md`), 'utf8').replace(/\r\n/g, '\n');
}

export function reportPrompt(readPrompt = defaultReadPrompt) {
  return renderPrompt(readPrompt('report'), { marker: REPORT_MARKER });
}

export function buildReportPayload({ model, enabled = true } = {}, readPrompt) {
  return {
    name: REPORT_NAME,
    prompt: reportPrompt(readPrompt),
    enabled,
    type: AUTOMATION_TYPE,
    model: automationModel(model),
    require_actor_write_permission: true,
    tools: REPORT_TOOLS,
    triggers: { interval: { cadence: ['weekly'], day_of_week: 1, hour_utc: 7, minute_utc: 0 } },
  };
}

// The automations the workshop manages: only the weekly report. The issue analyst is an agentic workflow.
export function buildPayloads({ model, enabled = true } = {}, readPrompt) {
  return [buildReportPayload({ model, enabled }, readPrompt)];
}

export const MANAGED_NAMES = [REPORT_NAME];
