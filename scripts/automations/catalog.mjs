#!/usr/bin/env node
// The automation catalog: which triggers (and their fields) and which tools the automations API offers.
// catalog.json is a snapshot so specs can be validated offline. `npm run automations:catalog` refreshes it (read-only).

import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createGh, defaultRunner, resolveRepo } from './github.mjs';
import { API_VERSION } from './definitions.mjs';

export const CATALOG_PATH = join(dirname(fileURLToPath(import.meta.url)), 'catalog.json');
// Trigger options that are not catalog fields: the API accepts them on every label and event trigger.
const TRIGGER_OPTIONS = new Set(['allow_copilot_triggers']);
const TYPES = new Set(['shared', 'personal']);

export function loadCatalog(path = CATALOG_PATH) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function compactCatalog(triggers, tools) {
  if (!Array.isArray(triggers) || !Array.isArray(tools?.tool_groups)) {
    throw new Error('Unexpected catalog response. The automations API may have changed; catalog.json was not written.');
  }
  const seen = new Map();
  for (const group of tools.tool_groups) {
    for (const tool of group.tools ?? []) {
      if (!seen.has(tool.id)) seen.set(tool.id, { id: tool.id, scope: tool.scope, group: group.id, title: tool.title });
    }
  }
  return {
    api_version: API_VERSION,
    note: 'Snapshot of GET /agents/repos/{owner}/{repo}/automations/available-triggers and available-tools. Refresh with: npm run automations:catalog',
    triggers: triggers.map((trigger) => ({
      id: trigger.id,
      title: trigger.title,
      fields: (trigger.fields ?? []).map((field) => {
        const entry = { id: field.id, required: Boolean(field.required) };
        const values = field.schema?.enum ?? field.schema?.items?.enum;
        if (values) entry.enum = values;
        return entry;
      }),
    })),
    tools: [...seen.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };
}

// Returns a list of problems; an empty list means the definition only uses triggers, fields, and tools the API offers.
export function validateDefinition(definition, catalog = loadCatalog()) {
  const problems = [];
  const name = definition?.name ?? '(unnamed)';
  if (typeof definition?.name !== 'string' || !definition.name.trim()) problems.push('name is missing');
  if (!TYPES.has(definition?.type)) problems.push(`type must be shared or personal, not ${definition?.type}`);
  const tools = definition?.tools ?? [];
  if (!Array.isArray(tools) || tools.length === 0) problems.push('tools must list at least one tool');
  const knownTools = new Set(catalog.tools.map((tool) => tool.id));
  for (const tool of Array.isArray(tools) ? tools : []) {
    if (!knownTools.has(tool)) problems.push(`unknown tool ${tool}`);
  }
  const triggers = definition?.triggers ?? {};
  if (Object.keys(triggers).length === 0) problems.push('triggers must define at least one trigger');
  for (const [type, config] of Object.entries(triggers)) {
    const trigger = catalog.triggers.find((t) => t.id === type);
    if (!trigger) {
      problems.push(`unknown trigger ${type}`);
      continue;
    }
    const fields = new Map(trigger.fields.map((field) => [field.id, field]));
    for (const field of trigger.fields) {
      if (field.required && config?.[field.id] === undefined) problems.push(`${type} needs ${field.id}`);
    }
    for (const [key, value] of Object.entries(config ?? {})) {
      if (TRIGGER_OPTIONS.has(key)) continue;
      const field = fields.get(key);
      if (!field) {
        problems.push(`${type} has unknown field ${key}`);
        continue;
      }
      if (field.enum) {
        const values = Array.isArray(value) ? value : [value];
        for (const v of values) if (!field.enum.includes(v)) problems.push(`${type}.${key} does not allow ${JSON.stringify(v)}`);
      }
    }
  }
  return problems.map((problem) => `${name}: ${problem}`);
}

export function refreshCatalog(argv, deps = {}) {
  const log = deps.log ?? console.log;
  const repoIndex = argv.indexOf('--repo');
  const options = repoIndex >= 0 ? { repo: argv[repoIndex + 1] } : {};
  const gh = createGh(deps.runner ?? defaultRunner);
  gh.call(['auth', 'status', '--active']);
  const repo = resolveRepo(gh, options);
  const triggers = gh.api('GET', `/agents/repos/${repo}/automations/available-triggers`);
  const tools = gh.api('GET', `/agents/repos/${repo}/automations/available-tools`);
  const catalog = compactCatalog(triggers, tools);
  (deps.write ?? ((text) => writeFileSync(CATALOG_PATH, text)))(`${JSON.stringify(catalog, null, 2)}\n`);
  log(`Wrote ${catalog.triggers.length} triggers and ${catalog.tools.length} tools from ${repo} to scripts/automations/catalog.json.`);
  return catalog;
}

const isEntryPoint =
  import.meta.main ?? Boolean(process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url);

if (isEntryPoint) {
  try {
    if (process.argv.includes('--help') || process.argv.includes('-h')) {
      console.log('Usage: npm run automations:catalog [-- --repo owner/name]\nReads the available triggers and tools (GET only) and rewrites scripts/automations/catalog.json.');
    } else {
      refreshCatalog(process.argv.slice(2));
    }
  } catch (error) {
    console.error(`automations catalog: ${error.message}`);
    process.exitCode = 1;
  }
}
